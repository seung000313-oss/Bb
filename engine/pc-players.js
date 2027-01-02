// 시그니처 나인 PC판 3D 엔진 — 선수 모델(VRM) 불러오기·포즈·동작(Mixamo FBX)
// 사용: engine/models/players.json의 models에 체형별 VRM 파일 이름(slim·normal·sturdy·heavy)을 적으면 켜진다. 파일이 하나도 없으면 기본 선수(도형 조합)를 그린다.
// 체형: 선수키우기와 같은 buildBand(0 마름·1 보통·2 건장·3 뚱뚱)로 모델을 고르고(pickKind), 없는 체형은 가까운 모델에 뼈 굵기 보정(bulk)을 더해 대신 그린다.
// 키: 게임이 쓰는 heightBand 배율(drawRig와 같은 값)로 모델 전체 크기를 맞춘다.
// 포즈: 게임이 계산한 2D 관절 점(drawRig의 J)을 3D 점으로 옮긴 뒤, 각 뼈가 다음 관절을 향하도록 돌린다(동작 파일이 없을 때).
// 동작: players.json motions에 Mixamo FBX를 적으면 three-vrm 예제(MIT)와 같은 방식으로 VRM 뼈대에 옮겨 쓴다. Blender 작업은 필요 없다.
// v12.2: 투구·타격·주루는 동작 자료(FBX)를 쓰고 공 놓기·맞히기 순간을 게임 시점에 맞춘다. 번트·포구·수비 자세는 게임 자세(J)를 따른다.
//   J에는 2D 화면 좌표뿐이라, 인게임 근접 메시(assets/close-mesh.js)와 같은 깊이 값을 더하고 팔꿈치·무릎은 사람 관절처럼 한쪽으로만 꺾는다.
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from './vendor/three-vrm.module.min.js';

const BASE = new URL('./models/', import.meta.url);
let maxNear = 6;
let quality='normal', warmTimer=null;       // 가까운 선수 몇 명까지 VRM으로 그릴지(투수·타자·포수를 먼저, 남는 자리는 주자·공 잡는 야수)
const NEAR_M = 34;
export function lodPolicy(q,mobile){
 return q==='high'?{count:18,range:Infinity,mainRange:Infinity}:q==='low'?{count:mobile?2:3,range:mobile?13:19,mainRange:26}:{count:mobile?4:6,range:mobile?26:NEAR_M,mainRange:NEAR_M};
}
export function setQuality(q){q=['low','normal','high'].includes(q)?q:'normal';if(q===quality)return;quality=q;maxNear=lodPolicy(q,lite).count;if(state==='ready')scheduleWarm(0);}
function scheduleWarm(ms=1200){if(warmTimer!==null)clearTimeout(warmTimer);warmTimer=setTimeout(()=>{warmTimer=null;prewarm()},ms);}
        // 카메라에서 이 거리(m) 안의 선수만 VRM
const KINDS = ['normal', 'slim', 'sturdy', 'heavy'];   // buildBand 0 마름=slim, 1 보통=normal, 2 건장=sturdy, 3 뚱뚱=heavy
let state = 'idle', sceneRef = null, cfg = null, frame = 0, others = 0, last = 0, motionSrc = null;
const bufs = {}, pools = { normal: [], slim: [], sturdy: [], heavy: [] }, pending = {};

// 체형 고르기: 선수키우기와 같은 buildBand 4구간을 그대로 쓴다. 자료가 없으면 포수·지명타자는 건장, 나머지는 보통.
const BAND_KIND = ['slim', 'normal', 'sturdy', 'heavy'];
export function pickKind(who) {
  const b = Number.isInteger(who && who.buildBand) && who.buildBand >= 0 && who.buildBand < 4 ? who.buildBand : null;
  if (b != null) return BAND_KIND[b];
  const pos = String((who && (who.pos || who.regPos)) || '');
  return /포수|^C$|지명타자|^DH$/.test(pos) ? 'sturdy' : 'normal';
}
// 굵기 보정(뼈 길이는 그대로, 굵기만): 1 = 모델 그대로. 체형 파일이 없어 다른 모델로 대신 그릴 때만 SUB[원하는 체형][대신 쓴 체형]을 곱한다.
// players.json bulk에 체형별 배율({"sturdy": {"upperArm": 1.05}})을 적으면 모든 선수에 더한다.
const SUB = {
  slim: { normal: { upperArm: 0.93, lowerArm: 0.94, upperLeg: 0.94, chest: 0.94, upperChest: 0.94 } },
  sturdy: { normal: { upperArm: 1.12, lowerArm: 1.07, upperLeg: 1.07, chest: 1.05, upperChest: 1.05 } },
  heavy: { sturdy: { spine: 1.1, chest: 1.05, upperLeg: 1.05 }, normal: { upperArm: 1.12, lowerArm: 1.08, upperLeg: 1.12, lowerLeg: 1.05, spine: 1.14, chest: 1.1, upperChest: 1.08 } },
};
const FALLBACK = { slim: ['normal', 'sturdy'], normal: ['sturdy', 'slim'], sturdy: ['normal', 'heavy'], heavy: ['sturdy', 'normal'] };
// 야구선수 체형(v12.2): VRoid 기본 골격은 다리가 길고 어깨·골반이 좁고 팔다리가 가늘다.
// FRAME은 불러올 때 한 번 관절 위치를 옮긴다(leg·arm·torso 길이 배율, shoulder·pelvis는 한쪽 너비를 더하는 m). BUILD는 굵기 배율.
const FRAME = {
  slim: { leg: 0.97, arm: 1.14, torso: 1.05, shoulder: 0.05, pelvis: 0.012, head: 1.12, hand: 1.08 },
  normal: { leg: 0.97, arm: 1.12, torso: 1.06, shoulder: 0.042, pelvis: 0.015, head: 1.12, hand: 1.12 },
  sturdy: { leg: 0.97, arm: 1.16, torso: 1.06, shoulder: 0.052, pelvis: 0.019, head: 1.02, hand: 1.14 },
  heavy: { leg: 0.95, arm: 1.05, torso: 1.04, shoulder: 0.045, pelvis: 0.024, head: 0.85, hand: 1.08 },
};
const BUILD = {
  slim: { neck: 1.4, shoulder: 1.28, upperArm: 1.42, lowerArm: 1.3, upperChest: 1.2, chest: 1.16, spine: 1.06, hips: 1.06, upperLeg: 1.14, lowerLeg: 1.1 },
  normal: { neck: 1.55, shoulder: 1.38, upperArm: 1.6, lowerArm: 1.42, upperChest: 1.3, chest: 1.25, spine: 1.12, hips: 1.1, upperLeg: 1.2, lowerLeg: 1.14 },
  sturdy: { neck: 1.65, shoulder: 1.45, upperArm: 1.7, lowerArm: 1.5, upperChest: 1.38, chest: 1.34, spine: 1.22, hips: 1.16, upperLeg: 1.26, lowerLeg: 1.14 },
  heavy: { neck: 1.6, shoulder: 1.38, upperArm: 1.6, lowerArm: 1.42, upperChest: 1.34, chest: 1.38, spine: 1.42, hips: 1.28, upperLeg: 1.28, lowerLeg: 1.12 },
};
function reframe(vrm, F) {
  const h = vrm.humanoid, S = ['left', 'right'], at = {}, q = new THREE.Quaternion();
  vrm.scene.updateMatrixWorld(true);
  const pos = n => at[n] || (at[n] = h.getRawBoneNode(n)?.getWorldPosition(new THREE.Vector3()));
  const len = (a, b) => pos(a) && pos(b) ? pos(b).clone().sub(pos(a)) : new THREE.Vector3(), mv = {};
  let drop = 0;
  for (const s of S) {
    const th = len(s + 'UpperLeg', s + 'LowerLeg'), sh = len(s + 'LowerLeg', s + 'Foot'), ua = len(s + 'UpperArm', s + 'LowerArm'), fa = len(s + 'LowerArm', s + 'Hand'), out = Math.sign(ua.x) || 1;
    mv[s + 'LowerLeg'] = th.clone().multiplyScalar(F.leg - 1); mv[s + 'Foot'] = sh.clone().multiplyScalar(F.leg - 1); drop = -(th.y + sh.y) * (1 - F.leg);
    mv[s + 'LowerArm'] = ua.clone().multiplyScalar(F.arm - 1); mv[s + 'Hand'] = fa.clone().multiplyScalar(F.arm - 1);
    mv[s + 'UpperArm'] = new THREE.Vector3(out * F.shoulder, 0, 0); mv[s + 'UpperLeg'] = new THREE.Vector3(out * F.pelvis, 0, 0);
  }
  for (const [a, b] of [['spine', 'chest'], ['chest', 'upperChest'], ['upperChest', 'neck']]) mv[b] = len(a, b).multiplyScalar(F.torso - 1);
  mv.hips = new THREE.Vector3(0, -drop, 0);
  for (const get of ['getRawBoneNode', 'getNormalizedBoneNode']) for (const [n, d] of Object.entries(mv)) { const b = h[get](n); if (b && b.parent) b.position.add(d.clone().applyQuaternion(b.parent.getWorldQuaternion(q).invert())) }
  h.getRawBoneNode('head')?.scale.setScalar(F.head); for (const s of S) h.getRawBoneNode(s + 'Hand')?.scale.setScalar(F.hand);
  vrm.scene.updateMatrixWorld(true);
}
const BULK_CHILD = { hips: 'spine', neck: 'head', shoulder: 'UpperArm', upperArm: 'LowerArm', lowerArm: 'Hand', upperLeg: 'LowerLeg', lowerLeg: 'Foot', spine: 'chest', chest: 'upperChest', upperChest: 'neck' };
function bulkOf(kind, got) {
  const out = { ...(BUILD[got] || {}) }, add = t => { for (const [k, v] of Object.entries(t || {})) out[k] = (out[k] || 1) * v };
  add(cfg && cfg.bulk && cfg.bulk[kind]); if (got !== kind) add(SUB[kind] && SUB[kind][got]);
  for (const k of Object.keys(out)) out[k] = Math.max(0.8, Math.min(1.8, +out[k] || 1));
  return out;
}

const CHAIN = [['leftUpperArm', 'leftLowerArm'], ['leftLowerArm', 'leftHand'], ['rightUpperArm', 'rightLowerArm'], ['rightLowerArm', 'rightHand'],
  ['leftUpperLeg', 'leftLowerLeg'], ['leftLowerLeg', 'leftFoot'], ['rightUpperLeg', 'rightLowerLeg'], ['rightLowerLeg', 'rightFoot'], ['neck', 'head']];
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), m4 = new THREE.Matrix4();

export const status = () => state;
// 동작은 게임 시계로 잰다. 화면 갱신 시각과 게임 시각을 섞으면 걸음 속도가 프레임마다 흔들려 떨린다
let clock = null; export const setClock = t => { clock = t }; const nowS = () => clock == null ? performance.now() / 1000 : clock;

const okName = n => typeof n === 'string' && /^(lite\/)?[\w-]+\.vrm$/i.test(n);
let lite = false; export const setLite = v => { lite = !!v; maxNear = lodPolicy(quality,lite).count };   // 모바일은 4명까지, 외곽선 없이
export function boot(scene) {
  if (state !== 'idle') return;
  sceneRef = scene; state = 'loading';
  fetch(new URL('players.json?v=11', BASE)).then(r => r.ok ? r.json() : null).then(async c => {
    const models = c && (lite && c.mobile || c.models || (c.model ? { normal: c.model } : null));
    const list = models ? KINDS.filter(k => models[k] != null) : [];
    if (!list.length) { state = 'none'; return }
    if (list.some(k => !okName(models[k]))) { console.warn('[3D] players.json models 이름이 올바르지 않습니다'); state = 'none'; return }
    cfg = { ...c, models };
    await Promise.all(list.map(async k => { const r = await fetch(new URL(models[k], BASE)); if (r.ok) bufs[k] = await r.arrayBuffer() }));
    const firstKind = KINDS.find(k => bufs[k]); if (!firstKind) { state = 'none'; return }
    const first = await makeInst(firstKind); if (!first) { state = 'none'; return }
    pools[firstKind].push(first); motionSrc = first.vrm; state = 'ready';
    for (const k of KINDS) if (bufs[k] && k !== firstKind) { pending[k] = true; makeInst(k).then(i => { if (i) pools[k].push(i) }).finally(() => { pending[k] = false }) }   // 체형마다 하나씩 미리(가까운 선수가 도형으로 보이는 틈 줄이기)
    scheduleWarm(2500);
    for (const [name, m] of Object.entries(c.motions || {})) loadMotion(name, m).catch(e => console.warn('[3D] 동작 불러오기 실패', name, e));
  }).catch(e => { console.warn('[3D] 선수 모델 불러오기 실패, 기본 선수로 그립니다', e); state = 'none' });
}
const haveKind = k => bufs[k] ? k : (FALLBACK[k] || []).find(x => bufs[x]) || KINDS.find(x => bufs[x]);

// 나머지 자리도 한 명씩 틈을 두고 미리 채운다(주루·홈런 장면에서 가까운 선수가 잠깐 도형으로 보이지 않게)
async function prewarm() {
  if (state !== 'ready') return; const total = KINDS.reduce((n, k) => n + pools[k].length, 0), k = KINDS.filter(k => bufs[k]).sort((a, b) => pools[a].length - pools[b].length)[0];
  if (!k || total + Object.values(pending).filter(Boolean).length >= maxNear + 2) return;
  if (!Object.values(pending).some(Boolean)) { pending[k] = true; try { const i = await makeInst(k); if (i) pools[k].push(i); else return } catch (e) { return } finally { pending[k] = false } }
  scheduleWarm();
}
async function makeInst(kind) {
  const loader = new GLTFLoader(); loader.register(p => new VRMLoaderPlugin(p));
  const gltf = await loader.parseAsync(bufs[kind].slice(0), BASE.href);
  const vrm = gltf.userData.vrm; if (!vrm || !vrm.humanoid) return null;
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  if (VRMUtils.combineSkeletons) VRMUtils.combineSkeletons(gltf.scene);
  VRMUtils.rotateVRM0(vrm);                       // VRM 0.x는 -Z를 보고 있어 +Z로 돌린다
  vrm.scene.traverse(o => { if (o.isMesh) { o.castShadow = !lite; o.frustumCulled = false; if (lite) for (const m of [].concat(o.material)) if (m.isOutline) m.visible = false } });
  const root = new THREE.Group(); root.add(vrm.scene); root.visible = false; sceneRef.add(root);
  const I0 = {};
  // 유니폼 재질 분류(VRoid 기본 이름: ..._Tops_..., ..._Bottoms_..., ..._Shoes_...)
  const mats = { tops: [], bottoms: [], shoes: [], socks: [], skin: [], hair: [] };
  vrm.scene.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material)) { const n = (m.name || '').toLowerCase(); const k = /tops|shirt|jersey|uniform/.test(n) ? 'tops' : /onepiece.*cloth_02/.test(n) ? 'socks' : /bottoms|pants|onepiece/.test(n) ? 'bottoms' : /shoes/.test(n) ? 'shoes' : /_skin/.test(n) ? 'skin' : /hair/.test(n) ? 'hair' : null; if (k && !mats[k].includes(m)) { mats[k].push(m); m.userData.base = m.color ? m.color.clone() : null } } });
  // 신발: 야구화(검정·흰 줄·징) 그림으로, 발목 체크무늬 단은 무늬 없는 양말색으로, 머리카락은 모자 아래로 숨긴다
  const cl = cleatTex(); for (const m of mats.shoes) { m.map = cl; if ('shadeMultiplyTexture' in m) m.shadeMultiplyTexture = cl; if (m.color) m.color.set(0xffffff); m.needsUpdate = true }
  I0.suit = paintSuit(vrm, mats);
  for (const m of [...mats.tops, ...mats.bottoms, ...mats.socks]) if ('shadingToonyFactor' in m) { m.shadingToonyFactor = 0.35; m.shadingShiftFactor = -0.15 }   // 옷 주름 그늘이 조각나 보이지 않게 부드럽게
  for (const m of mats.socks) { m.map = null; if ('shadeMultiplyTexture' in m) m.shadeMultiplyTexture = null; m.needsUpdate = true }
  for (const m of mats.hair) m.visible = false;
  const h = vrm.humanoid, nb = n => h.getNormalizedBoneNode(n);
  reframe(vrm, FRAME[kind]);
  vrm.update(0); vrm.scene.updateMatrixWorld(true);
  const wpos = n => { const b = nb(n); return b ? b.getWorldPosition(new THREE.Vector3()) : null };
  const rest = {}; for (const [a, b] of CHAIN) { const pa = wpos(a), pb = wpos(b); if (pa && pb) rest[a] = pb.sub(pa).normalize() }
  const q0 = vrm.scene.getWorldQuaternion(new THREE.Quaternion()), q0i = q0.clone().invert();
  const footY = (wpos('leftFoot') || new THREE.Vector3(0, 0.12, 0)).y, toeY = (wpos('leftToes') || new THREE.Vector3(0, 0.03, 0)).y, restHips = nb('hips').position.clone();
  const fat = BUILD[kind] || {};   // 광선은 굵기 보정 전 표면을 재므로 장비 거리에 같은 배율을 곱한다
  // 등번호 판(뒷면): VRM 0.x는 원래 -Z를 보므로 등은 +Z, 1.0은 반대
  const chest = h.getRawBoneNode('upperChest') || h.getRawBoneNode('chest') || h.getRawBoneNode('spine');
  const back = vrm.meta && vrm.meta.metaVersion === '0' ? 1 : -1;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.17), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  // 등 표면까지 거리: 가슴 뼈 뒤쪽 1m에서 앞으로 광선을 쏴 처음 닿는 곳(체형마다 다름)
  const ray = new THREE.Raycaster(), cw = chest ? chest.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1.2, 0), bz = 0.13;
  let backD = bz;
  // 머리카락은 빼고 몸·옷·얼굴만 맞춘다(긴 머리가 등을 덮어도 판이 옷 위에 붙게)
  const solid = []; vrm.scene.traverse(o => { if (o.isMesh && ![].concat(o.material).some(m => /hair/i.test(m.name || ''))) solid.push(o) });
  const faceOnly = solid.filter(o => [].concat(o.material).some(m => /face|body|_skin/i.test(m.name || '')));
  { const from = cw.clone().add(new THREE.Vector3(0, 0.02, back * 1)); ray.set(from, new THREE.Vector3(0, 0, -back)); const hit = ray.intersectObjects(solid, false)[0]; if (hit) backD = Math.max(0.06, Math.min(0.3, 1 - hit.distance)) * (fat.upperChest || 1) + 0.012 }
  // 뼈의 원래 축이 모델마다 달라, 월드 기준 위치·방향을 정한 뒤 뼈 좌표로 옮겨 붙인다
  const pin = (bone, obj, wp, wq) => { bone.add(obj); obj.scale.divideScalar(bone.getWorldScale(new THREE.Vector3()).x); bone.updateMatrixWorld(true); obj.position.copy(bone.worldToLocal(wp.clone())); obj.quaternion.copy(bone.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq)) };
  plate.visible = false; if (chest) pin(chest, plate, cw.clone().add(new THREE.Vector3(0, 0.02, backD * back)), q0.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), back < 0 ? Math.PI : 0)));
  // 머리 크기(머리카락 제외): 위·옆·앞에서 광선을 쏴 두개골 표면을 찾는다
  const headB = h.getRawBoneNode('head'), hw = headB ? headB.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 1.4, 0), fz = -back;
  const hitAt = (from, dir) => { ray.set(from, dir); const t = ray.intersectObjects(faceOnly.length ? faceOnly : solid, false)[0]; return t ? t.point : null };
  const hitAll = (from, dir) => { ray.set(from, dir); const t = ray.intersectObjects(solid, false)[0]; return t ? t.point : null };
  const topP = hitAt(hw.clone().add(new THREE.Vector3(0, 1, 0)), new THREE.Vector3(0, -1, 0));
  const skullTop = topP ? topP.y : hw.y + 0.17, midY = hw.y + (skullTop - hw.y) * 0.45;
  const sideP = hitAt(new THREE.Vector3(hw.x + 1, midY, hw.z), new THREE.Vector3(-1, 0, 0)), frontP = hitAt(new THREE.Vector3(hw.x, midY, hw.z + fz), new THREE.Vector3(0, 0, -fz)), backP = hitAt(new THREE.Vector3(hw.x, midY, hw.z - fz), new THREE.Vector3(0, 0, fz));
  const hx = sideP ? Math.abs(sideP.x - hw.x) : 0.085, hzF = frontP ? Math.abs(frontP.z - hw.z) : 0.09, hzB = backP ? Math.abs(backP.z - hw.z) : 0.09;
  const hz = (hzF + hzB) / 2, hcz = hw.z + fz * (hzF - hzB) / 2;
  const headY = skullTop + 0.02;   // 모자까지 포함한 실제 키
  // 머리 장비는 모델 원본 좌표에서 잰 두개골·눈·귀 위치에 맞춰 만들고, 머리 뼈 배율만큼 줄여 붙인다
  const gear = makeGear({ ...I0.suit.head, fz });
  if (headB) for (const g of [gear.cap, gear.helmet, gear.mask, gear.drape, gear.specs]) { pin(headB, g, hw, q0.clone()); g.scale.multiplyScalar(FRAME[kind].head) }
  const chB = h.getRawBoneNode('chest') || chest;
  if (chB) { const c = cw.clone(); ray.set(c.clone().add(new THREE.Vector3(0, -0.05, fz)), new THREE.Vector3(0, 0, -fz)); const t = ray.intersectObjects(solid, false)[0]; const fd = (t ? 1 - t.distance : 0.12) * (fat.chest || 1); pin(chB, gear.chest, c.add(new THREE.Vector3(0, -0.07, fz * (fd + 0.01))), q0.clone()) }
  for (const sn of ['left', 'right']) {
    const lb = h.getRawBoneNode(sn + 'LowerLeg'), fb = h.getRawBoneNode(sn + 'Foot'); if (!lb || !fb) continue;
    const kp = lb.getWorldPosition(new THREE.Vector3()), ap = fb.getWorldPosition(new THREE.Vector3()), mid = kp.clone().lerp(ap, 0.45).add(new THREE.Vector3(0, 0, fz * 0.035));
    pin(lb, gear.shin[sn], mid, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), kp.clone().sub(ap).normalize()));
    const len = kp.distanceTo(ap); gear.shin[sn].userData.tube.scale.y = len * 0.82; gear.shin[sn].userData.kc.position.y = len * 0.47;
  }
  // 벨트: 상의 밑단을 덮는다. 허리 표면을 옆·앞·뒤에서 재서 타원으로 두른다
  const hipB = h.getRawBoneNode('hips'), sp = wpos('spine');
  if (hipB && sp) {
    const y = sp.y - 0.045, X = hitAt(new THREE.Vector3(1, y, sp.z), new THREE.Vector3(-1, 0, 0)), Zf = hitAll(new THREE.Vector3(0, y, sp.z + 1), new THREE.Vector3(0, 0, -1)), Zb = hitAll(new THREE.Vector3(0, y, sp.z - 1), new THREE.Vector3(0, 0, 1));
    const k = (fat.hips || 1) * 1.05, a = (X ? Math.min(0.24, Math.abs(X.x)) : 0.15) * k, zf = Zf ? Zf.z : 0.1, zb = Zb ? Zb.z : -0.1;
    gear.belt.scale.set(a, 1, Math.max(0.06, (zf - zb) / 2) * k); pin(hipB, gear.belt, new THREE.Vector3(0, y, (zf + zb) / 2), q0.clone()); gear.belt.visible = true;
  }
  const glove = {}; for (const sn of ['left', 'right']) { const g = glove[sn] = makeGlove(sn === 'left' ? 1 : -1, FRAME[kind].hand), hd = h.getRawBoneNode(sn + 'Hand'); if (hd) pin(hd, g, hd.getWorldPosition(new THREE.Vector3()), q0.clone()) }
  const bat = new THREE.Mesh(BAT_GEO, new THREE.MeshToonMaterial({ color: 0xb98447 })); bat.visible = false; bat.castShadow = true; sceneRef.add(bat);
  const I = { kind, vrm, root, mats, rest, q0, q0i, headY, footY, toeY, restHips, key: '', mixer: new THREE.AnimationMixer(vrm.scene), action: null, plate, cap: gear.cap, gear, glove, bat, suit: I0.suit, tint: '', seen: -1, bulkKey: '', bulk: [] };
  hookBulk(I);
  sceneRef.remove(root);
  return I;
}

// 굵기 보정: 스키닝 행렬에만 '뼈 축에 수직인 방향 배율'을 곱한다. 자식 뼈(팔꿈치 아래 등)는 영향을 받지 않아 길이·관절 위치가 그대로다.
function hookBulk(I) {
  const skels = new Set(); I.vrm.scene.traverse(o => { if (o.isSkinnedMesh && o.skeleton) skels.add(o.skeleton) });
  I.skels = [...skels];
  for (const sk of I.skels) {
    const orig = sk.update.bind(sk);
    sk.update = function () {
      orig();
      for (const e of I.bulk) { const i = e.idx.get(sk); if (i == null) continue; m4.multiplyMatrices(sk.bones[i].matrixWorld, e.X).toArray(sk.boneMatrices, i * 16) }
      if (sk.boneTexture) sk.boneTexture.needsUpdate = true;
    };
  }
}
function setBulk(I, bulk) {
  const key = JSON.stringify(bulk); if (key === I.bulkKey) return; I.bulkKey = key; I.bulk = [];
  const h = I.vrm.humanoid, raw = n => h.getRawBoneNode(n), c = new THREE.Vector3(), d = new THREE.Vector3(), a = new THREE.Vector3(), inv = new THREE.Matrix4();
  for (const [part, k] of Object.entries(bulk)) {
    if (Math.abs(k - 1) < 1e-3) continue;
    const names = /^((upper|lower)(Arm|Leg)|shoulder)$/.test(part) ? ['left' + part[0].toUpperCase() + part.slice(1), 'right' + part[0].toUpperCase() + part.slice(1)] : [part];
    for (const n of names) {
      const bone = raw(n), cn = BULK_CHILD[part], child = cn && raw(/^[A-Z]/.test(cn) ? n.replace(/((Upper|Lower)(Arm|Leg)|Shoulder)$/, '') + cn : cn) || (cn === 'upperChest' ? raw('neck') : null);
      if (!bone || !child) continue;
      const e = { idx: new Map(), X: new THREE.Matrix4() };
      for (const sk of I.skels) { const i = sk.bones.indexOf(bone), j = sk.bones.indexOf(child); if (i < 0 || j < 0) continue;
        c.setFromMatrixPosition(inv.copy(sk.boneInverses[i]).invert()); d.setFromMatrixPosition(inv.copy(sk.boneInverses[j]).invert());
        a.subVectors(d, c); if (a.lengthSq() < 1e-10) continue; a.normalize();
        // M = T(c)·(I + (k-1)(I - a·aᵀ))·T(-c), X = boneInverse·M
        const f = k - 1, M = new THREE.Matrix4().set(
          1 + f * (1 - a.x * a.x), -f * a.x * a.y, -f * a.x * a.z, 0,
          -f * a.y * a.x, 1 + f * (1 - a.y * a.y), -f * a.y * a.z, 0,
          -f * a.z * a.x, -f * a.z * a.y, 1 + f * (1 - a.z * a.z), 0, 0, 0, 0, 1);
        const T = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z), Ti = new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z);
        e.X.copy(sk.boneInverses[i]).multiply(T).multiply(M).multiply(Ti); e.idx.set(sk, i);
      }
      if (e.idx.size) I.bulk.push(e);
    }
  }
}

// 동작 자료(tools/mixamo-convert.html이 Mixamo FBX에서 만든 JSON) → 이 VRM의 정규화 뼈 동작(three-vrm 예제 loadMixamoAnimation과 같은 방식, MIT)
// 자료는 뼈 이름(hips, leftUpperArm …)별 회전과 엉덩이 위치라 모델마다 다시 만든다. 왼손잡이는 좌우를 뒤집은 동작을 따로 만든다.
const SWAP = n => n.startsWith('left') ? 'right' + n.slice(4) : n.startsWith('right') ? 'left' + n.slice(5) : n;
const okMotion = f => typeof f === 'string' && /^motions\/[\w-]+\.json$/.test(f);
async function loadMotion(name, m) {
  if (!m || !okMotion(m.file)) return;
  const r = await fetch(new URL(m.file, BASE)); if (!r.ok) return;
  const d = await r.json(); if (!d || !d.tracks || !(d.duration > 0) || !(d.hipsH > 0)) return;
  if (name === 'slide' && d.tracks.hips && d.tracks.hips.pt) d.tracks.hips.pt.forEach((t, i) => { const u = t / d.duration; d.tracks.hips.p[i * 3 + 2] -= 140 * soft(u / 0.36) * (1 - soft((u - 0.5) / 0.4)) });   // 엉덩이가 아니라 뻗은 발이 베이스에 닿게 한다
  data[name] = { d, joints: null, info: { mark: +m.mark || (d.marks && d.marks.right) || 0.5, start: +m.start || 0, end: m.end != null ? +m.end : 1, hipsH: +m.hipsH || 0, loop: !!m.loop } };
}
const data = {};
// 헤드퍼스트 슬라이딩: 받아 둔 자료가 없어 열 가지 자세로 만든다. 방향은 [왼쪽, 위, 앞], 엉덩이는 [높이, 앞](cm), 몸통은 앞으로 숙인 각도
// 순서: 달리다 뛰어듦(0~.42, .42에 손이 베이스에 닿음) → 엎드려 있음 → 무릎·한 발을 짚고 일어남
const DIVE = [
  { t: 0, hip: [93, 0], b: 18, n: 8, ua: [[.35, -.8, -.5], [-.35, -.6, .7]], fa: [[.1, -.3, .95], [-.05, .3, .95]], ul: [[.05, -.75, .66], [-.05, -.95, -.3]], ll: [[0, -.98, -.2], [0, -.35, -.94]] },
  { t: .09, hip: [82, 2], b: 48, n: 25, ua: [[.35, -.45, .8], [-.35, -.35, .85]], fa: [[0, -.1, 1], [0, 0, 1]], ul: [[.08, -.85, .5], [-.08, -.6, -.8]], ll: [[0, -.8, -.6], [0, -.1, -1]] },
  { t: .18, hip: [50, -14], b: 80, n: 40, ua: [[.3, .02, 1], [-.3, .05, 1]], fa: [[.05, -.1, 1], [-.05, -.05, 1]], ul: [[.12, -.3, -1], [-.12, -.12, -1]], ll: [[.05, -.1, -1], [-.05, .15, -1]] },
  { t: .26, hip: [21, -38], b: 80, n: 45, ua: [[.35, -.12, 1], [-.35, -.1, 1]], fa: [[.05, -.16, 1], [-.05, -.14, 1]], ul: [[.16, -.06, -1], [-.16, -.04, -1]], ll: [[.08, .18, -1], [-.08, .3, -1]] },
  { t: .42, hip: [16, -80], b: 83, n: 48, ua: [[.38, -.1, 1], [-.38, -.1, 1]], fa: [[.05, -.18, 1], [-.05, -.18, 1]], ul: [[.18, -.03, -1], [-.18, -.03, -1]], ll: [[.1, .1, -1], [-.1, .16, -1]] },
  { t: .54, hip: [16, -80], b: 82, n: 40, ua: [[.4, -.12, 1], [-.5, -.12, .85]], fa: [[.05, -.18, 1], [.05, -.2, 1]], ul: [[.18, -.03, -1], [-.18, -.03, -1]], ll: [[.1, .02, -1], [-.1, .02, -1]] },
  { t: .68, hip: [46, -66], b: 66, n: 35, ua: [[.35, -.75, .55], [-.35, -.75, .55]], fa: [[-.05, -.95, .3], [.05, -.95, .3]], ul: [[.12, -.95, .3], [-.12, -1, .1]], ll: [[.03, -.12, -1], [-.03, -.12, -1]] },
  { t: .81, hip: [58, -44], b: 38, n: 12, ua: [[.3, -.8, .5], [-.3, -.95, .1]], fa: [[-.1, -.7, .7], [.05, -.9, .4]], ul: [[.12, -.3, .95], [-.12, -.98, -.2]], ll: [[0, -1, -.05], [-.03, -.35, -.94]] },
  { t: .91, hip: [79, -16], b: 20, n: 5, ua: [[.25, -.95, .15], [-.25, -.95, .1]], fa: [[.05, -.9, .4], [-.05, -.9, .4]], ul: [[.1, -.8, .6], [-.1, -.95, -.1]], ll: [[0, -.95, -.35], [0, -.8, -.6]] },
  { t: 1, hip: [94, 0], b: 2, n: 0, ua: [[.22, -1, 0], [-.22, -1, 0]], fa: [[.1, -.97, .2], [-.1, -.97, .2]], ul: [[.08, -1, .03], [-.08, -1, .03]], ll: [[.02, -1, -.03], [-.02, -1, -.03]] },
];
function makeDive() {
  const dur = 1.533, X = new THREE.Vector3(1, 0, 0), V = a => new THREE.Vector3(...a).normalize(), turn = d => new THREE.Quaternion().setFromAxisAngle(X, d * Math.PI / 180), tracks = { hips: { pt: [], p: [], t: [], q: [] } };
  const put = (n, t, q) => { const k = tracks[n] || (tracks[n] = { t: [], q: [] }), l = k.q.length; if (l && k.q[l - 4] * q.x + k.q[l - 3] * q.y + k.q[l - 2] * q.z + k.q[l - 1] * q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); k.t.push(t); k.q.push(q.x, q.y, q.z, q.w) };
  for (const f of DIVE) {
    const t = f.t * dur; tracks.hips.pt.push(t); tracks.hips.p.push(0, f.hip[0], f.hip[1]); put('hips', t, turn(f.b));
    const bow = -f.n * 0.3; put('chest', t, turn(bow)); put('neck', t, turn(-f.n * 0.55)); put('head', t, turn(-f.n * 0.6));
    // 팔다리: 부모를 따라 돈 뼈를 정한 방향으로 가장 짧게 돌린다
    [['left', 0, 1], ['right', 1, -1]].forEach(([s, i, sd]) => {
      for (const [a, b, da, db, rest, par] of [['UpperArm', 'LowerArm', f.ua[i], f.fa[i], [sd, 0, 0], f.b + bow], ['UpperLeg', 'LowerLeg', f.ul[i], f.ll[i], [0, -1, 0], f.b]]) {
        const p = turn(par), r = new THREE.Vector3(...rest), w = new THREE.Quaternion().setFromUnitVectors(r.clone().applyQuaternion(p), V(da)).multiply(p), w2 = new THREE.Quaternion().setFromUnitVectors(r.clone().applyQuaternion(w), V(db)).multiply(w);
        put(s + a, t, p.clone().invert().multiply(w)); put(s + b, t, w.clone().invert().multiply(w2));
      }
      put(s + 'Foot', t, turn(f.t > 0.12 && f.t < 0.75 ? 55 : 0));   // 엎드리면 발끝을 뒤로 편다
    });
  }
  data.dive = { d: { name: 'dive', duration: dur, hipsH: 94.5, tracks }, joints: null, info: { mark: 0.5, start: 0, end: 1, hipsH: 0, loop: false, low: 0 } };
}
makeDive();
// 초당 30장 자료를 직선으로 이으면 장마다 속도가 꺾여 손발이 떨린다. 앞뒤 장까지 보고 곡선으로 이어 네 배 촘촘하게 만든다
function dense(t, v, n) {
  const c = t.length, m = 4, T = [], V = []; if (c < 4) return [t, v];
  const loop = Array.from({ length: n }, (_, k) => Math.abs(Math.abs(v[k]) - Math.abs(v[(c - 1) * n + k]))).every(d => d < 0.02), at = i => i < 0 ? (loop ? c - 1 + i : 0) : i >= c ? (loop ? i - c + 1 : c - 1) : i;
  for (let i = 0; i < c - 1; i++) {
    const P = [i - 1, i, i + 1, i + 2].map(j => Array.from({ length: n }, (_, k) => v[at(j) * n + k]));
    if (n === 4) for (const j of [0, 2, 3]) { const b = j === 3 ? P[2] : P[1]; if (P[j].reduce((x, y, k) => x + y * b[k], 0) < 0) P[j] = P[j].map(x => -x) }
    for (let j = 0; j < m; j++) { const f = j / m, o = P[1].map((b, k) => { const a = P[0][k], d = P[2][k], e = P[3][k]; return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a))) }); if (n === 4) { const l = Math.hypot(...o) || 1; for (let k = 0; k < 4; k++) o[k] /= l } T.push(t[i] + (t[i + 1] - t[i]) * f); V.push(...o) }
  }
  T.push(t[c - 1]); for (let k = 0; k < n; k++) V.push(v[(c - 1) * n + k]); return [T, V];
}
function clipFor(I, name, mirror) {
  const key = name + (mirror ? '_L' : ''), cache = I.clips || (I.clips = {}); if (cache[key]) return cache[key];
  const src = data[name]; if (!src) return null;
  const vrm = I.vrm, h = vrm.humanoid, v0 = vrm.meta && vrm.meta.metaVersion === '0', tracks = [];
  const hipsN = h.getNormalizedBoneNode('hips'); if (!hipsN) return null;
  const scale = I.restHips.y / (src.info.hipsH || src.d.hipsH);
  for (const [bone, t] of Object.entries(src.d.tracks)) {
    const node = h.getNormalizedBoneNode(mirror ? SWAP(bone) : bone); if (!node) continue;
    if (t.q && t.t) {
      const v = t.q.slice(); for (let i = 0; i < v.length; i += 4) { if (mirror) { v[i + 1] = -v[i + 1]; v[i + 2] = -v[i + 2] } if (v0) { v[i] = -v[i]; v[i + 2] = -v[i + 2] } }
      tracks.push(new THREE.QuaternionKeyframeTrack(node.name + '.quaternion', ...dense(t.t, v, 4)));
    }
    if (t.p && t.pt && bone === 'hips') {
      const v = t.p.map((x, i) => { let y = x * scale; if (i % 3 === 1) y += 0; if (mirror && i % 3 === 0) y = -y; if (v0 && i % 3 !== 1) y = -y; return y });
      tracks.push(new THREE.VectorKeyframeTrack(node.name + '.position', ...dense(t.pt, v, 3)));
    }
  }
  return cache[key] = { clip: new THREE.AnimationClip(key, src.d.duration, tracks), info: src.info, low: src.info.low };
}
// ctx.motion: { name, seg: 'rel'(공 놓기·맞히기 기준 초) | 'pre'(시작~공 놓기·맞히기) | 'post'(그 뒤~끝) | 'loop'(반복, t는 바퀴 수) | 'clock'(반복, t는 초), t, mirror }
function clipTime(c, m) {
  const { mark, start, end } = c.info, dur = c.clip.duration, t = +m.t || 0, cl = x => Math.max(0, Math.min(1, x)), fr = x => x - Math.floor(x);
  const r = m.seg === 'rel' ? Math.max(start, Math.min(end, mark + t / dur)) : m.seg === 'pre' ? start + cl(t) * (mark - start) : m.seg === 'post' ? mark + cl(t) * (end - mark)
    : m.seg === 'loop' ? start + fr(t) * (end - start) : m.seg === 'clock' ? start + fr(t / (dur * (end - start))) * (end - start) : start + cl(t) * (end - start);
  return r * dur;
}
export const motions = () => Object.keys(data);
// 모델 자리가 없는 선수(먼 야수·주자)도 같은 동작 자료로 움직이게, 자료의 관절 위치를 모델에서 한 번 뽑아 둔다.
// 좌표는 [왼쪽 +, 위 +, 앞 +], 키를 1로 맞춘 값. 자료나 모델이 없으면 null
const JB = { hip: 'hips', neck: 'neck', head: 'head', shL: 'leftUpperArm', elL: 'leftLowerArm', haL: 'leftHand', shR: 'rightUpperArm', elR: 'rightLowerArm', haR: 'rightHand', knL: 'leftLowerLeg', ftL: 'leftFoot', knR: 'rightLowerLeg', ftR: 'rightFoot' };
// 동작 전체에서 가장 낮은 발 높이(키 1 기준). 자료와 모델의 다리 길이가 달라 생기는 뜸을 이만큼 내린다
const footLow = (I, sc) => { let d = Infinity; for (const s of ['left', 'right']) for (const [n, r] of [['Foot', I.footY], ['Toes', I.toeY]]) { const b = I.vrm.humanoid.getNormalizedBoneNode(s + n); if (b) d = Math.min(d, b.getWorldPosition(v1).y - I.root.position.y - r * sc) } return d };
function clipLow(I, clip, sc) {
  if (clip.low == null) { let d = Infinity; for (let i = 0; i < 24; i++) { I.action.time = clip.clip.duration * i / 24; I.mixer.update(0); I.root.updateMatrixWorld(true); d = Math.min(d, footLow(I, sc)) } clip.low = Number.isFinite(d) ? d / sc : 0 }
  return clip.low * sc;
}
function bake(name) {
  const src = data[name], I = KINDS.flatMap(k => pools[k]).find(i => i.seen !== frame); if (!src || !I) return null;   // 이번 프레임에 그린 모델은 건드리지 않는다
  const c = clipFor(I, name, false); if (!c) return null;
  const n = Math.max(24, Math.ceil(c.clip.duration * 30)), out = [], h = I.vrm.humanoid, sc = 1 / I.headY;
  I.mixer.stopAllAction(); restPose(I); I.root.position.set(0, 0, 0); I.root.quaternion.identity(); I.root.scale.setScalar(sc);
  const act = I.mixer.clipAction(c.clip); act.play();
  for (let i = 0; i <= n; i++) {
    act.time = Math.min(c.clip.duration - 1e-4, c.clip.duration * i / n); I.mixer.update(0); I.root.updateMatrixWorld(true);
    const J = { low: footLow(I, sc) }; for (const [k, b] of Object.entries(JB)) { const o = h.getNormalizedBoneNode(b); if (o) J[k] = o.getWorldPosition(new THREE.Vector3()).toArray() }
    out.push(J);
  }
  const low = src.info.low ?? Math.min(...out.map(J => J.low)); for (const J of out) { delete J.low; for (const k in J) J[k][1] -= low }
  I.mixer.stopAllAction(); I.action = I.act2 = null; I.raw = I.prev = I.fade = null; restPose(I);
  return src.joints = out;
}
export function jointsAt(m) {
  const src = m && data[m.name]; if (!src) return null;
  const S = src.joints || bake(m.name); if (!S) return null;
  const x = clipTime({ clip: { duration: src.d.duration }, info: src.info }, m) / src.d.duration * (S.length - 1), i = Math.min(S.length - 2, Math.floor(x)), u = x - i, out = {}, n = S.length - 1, loop = m.seg === 'loop' && n > 3, P = S[i ? i - 1 : loop ? n - 1 : 0], N = S[i + 2 <= n ? i + 2 : loop ? 1 : n];
  for (const k in S[0]) { const kk = m.mirror ? k.replace(/[LR]$/, c => c === 'L' ? 'R' : 'L') : k, a = S[i][kk], b = S[i + 1][kk], p = P[kk], q = N[kk]; out[k] = a.map((v, j) => (v + 0.5 * u * (b[j] - p[j] + u * (2 * p[j] - 5 * v + 4 * b[j] - q[j] + u * (3 * (v - b[j]) + q[j] - p[j])))) * (m.mirror && j === 0 ? -1 : 1)) }
  const o2 = m.mix && m.mix.w > 0 ? jointsAt({ ...m.mix, seg: 'loop', mirror: m.mirror }) : null; if (o2) for (const k in out) if (o2[k]) out[k] = out[k].map((v, j) => v + (o2[k][j] - v) * m.mix.w);
  return out;
}
// 모션 매칭: 지금 두 발의 자리와 움직임에 가장 가까운 걸음(0~1)을 자료에서 찾는다. f = { L, R: 발 자리, vL, vR: 초당 움직임 }, [왼쪽, 위, 앞] 키 1 기준
export function matchPhase(name, f, mirror, cps) {
  let best = null, bc = Infinity; const n = 40, at = i => jointsAt({ name, seg: 'loop', t: i / n, mirror });
  for (let i = 0; i < n; i++) {
    const a = at(i), b = a && at(i + 1); if (!a || !a.ftL) return null; let c = 0;
    for (const s of ['L', 'R']) for (let j = 0; j < 3; j++) { const p = a['ft' + s][j], v = (b['ft' + s][j] - p) * n * cps, w = j === 1 ? 1.5 : 1; c += w * (p - f[s][j]) ** 2 + (f['v' + s] ? 0.012 * w * (v - f['v' + s][j]) ** 2 : 0) }
    if (c < bc) { bc = c; best = i / n }
  }
  return best;
}
// 전력 질주를 조깅의 같은 걸음에 맞추는 차이(왼발이 닿는 때를 일치시킨다)
let sync = null;
export function syncPhase() {
  if (sync != null) return sync; const n = 40, A = [], B = []; for (let i = 0; i < n; i++) { const a = jointsAt({ name: 'run_jog', seg: 'loop', t: i / n }), b = jointsAt({ name: 'run_sprint', seg: 'loop', t: i / n }); if (!a || !b) return 0; A.push(a); B.push(b) }
  let bc = Infinity; for (let o = 0; o < n; o++) { let c = 0; for (let i = 0; i < n; i++) for (const k of ['ftL', 'ftR', 'knL', 'knR', 'haL', 'haR']) for (let j = 0; j < 3; j++) c += (A[i][k][j] - B[(i + o) % n][k][j]) ** 2; if (c < bc) { bc = c; sync = o / n } }
  return sync;
}

export function beginFrame() { others = 0; frame++ }
export function endFrame() {
  const now = nowS(), dt = last ? Math.max(0, Math.min(0.1, now - last)) : 0; last = now;
  for (const k of KINDS) for (const I of pools[k]) { if (I.seen !== frame) { I.root.visible = false; I.bat.visible = false; I.prev = I.pmS = null; if(I.root.parent===sceneRef)sceneRef.remove(I.root) } else I.vrm.update(dt) }
}
// 한 선수는 화면에 있는 동안 같은 모델을 끝까지 쓴다. 모델을 프레임마다 다시 고르면 체형이 번갈아 바뀌어 떨려 보인다
const all = () => KINDS.flatMap(k => pools[k]);
// Aggregate render diagnostics only; no player identity or saved data.
export const renderStats = () => ({state, pooled:all().length, active:all().filter(i=>i.seen===frame&&i.root.visible).length, defenders:all().filter(i=>i.seen===frame&&i.root.visible&&/^(F|CD)/.test(i.key||'')).length});
export const holding = key => all().some(i => i.key === key && i.seen >= frame - 1);
function grab(kind, key, main) {
  const got = haveKind(kind); if (!got) return null;
  const take = I => { if (I.key !== key) { I.key = key; I.prev = I.fade = I.pmS = I.swap = I.swapL = I.planted = null } return I };
  const mine = all().find(i => i.key === key && i.seen === frame - 1) || pools[got].find(i => i.key === key && i.seen < frame); if (mine) return take(mine);
  const idle = pools[got].find(i => i.seen < frame - 1); if (idle) return take(idle);
  const total = all().length;
  if (!Object.values(pending).some(Boolean) && total + Object.values(pending).filter(Boolean).length < maxNear + 2 && pools[got].length < maxNear) { pending[got] = true; makeInst(got).then(i => { if (i) pools[got].push(i) }).finally(() => { pending[got] = false }) }
  // 이 체형을 불러오는 동안은 쉬고 있는 다른 체형으로 그린다. 투수·타자·포수만 다른 선수의 모델을 넘겨받을 수 있다
  for (const k of [...(FALLBACK[got] || []), ...KINDS]) { const o = pools[k].find(i => i.seen < frame - 1); if (o) return take(o) }
  const o = (main||quality==='high') && all().find(i => i.seen < frame && !/^(bat|pitch|C)$/.test(i.key)); return o ? take(o) : null;
}

// 몸이 옆으로 돌면 좌우 팔다리의 점이 겹친다. 확실히(6cm) 넘어갔을 때만 좌우를 바꿔, 팔다리가 번갈아 뒤집히지 않게 한다
const sideOf = (was, d) => was == null ? d > 0 : was ? d > -0.06 : d > 0.06;
function setWorldQ(bone, qw) { bone.parent.getWorldQuaternion(q1); bone.quaternion.copy(q1.invert().multiply(qw)); bone.updateMatrixWorld(true) }
function aim(I, name, d) {
  const bone = I.vrm.humanoid.getNormalizedBoneNode(name), r = I.rest[name]; if (!bone || !r || d.lengthSq() < 1e-8) return;
  bone.parent.getWorldQuaternion(q2);                               // 부모를 따라 돈 뒤(비틀림 유지)
  v1.copy(r).applyQuaternion(I.q0i).applyQuaternion(q2);            // 지금 뼈가 가리키는 방향
  q3.setFromUnitVectors(v1, v2.copy(d).normalize()).multiply(q2);   // 목표 방향까지 최소 회전
  setWorldQ(bone, q3);
}

// ctx: { J, u, o, P(관절→3D 점), camR, camD, base, fwd(선수가 보는 방향, 없으면 null), dist, scale(키 m, heightBand 반영), who(선수 자료), plate(등번호 텍스처 또는 null), motion }
export function tryRig(ctx) {
  // 투수·타자·포수는 늘 모델로 그린다. 나머지는 자리가 남을 때만(엔진이 주자·공 잡는 야수부터 넘긴다)
  const main = /^(bat|pitch|C)$/.test(ctx.pose || ctx.key || '') || !!ctx.o?.mitt;
  const lod=lodPolicy(quality,lite);
  if (state !== 'ready' || ctx.dist > (main?lod.mainRange:lod.range) + (holding(ctx.key) ? 3 : 0) || !main && others >= maxNear - 1) return false;
  const J = ctx.J, s1 = J.shB || J.shT, s2 = J.shF || J.shG; if (!s1 || !s2 || !J.hip || !J.head) return false;
  const kind = pickKind(ctx.who), I = grab(kind, ctx.key || ctx.pose || '', main); if (!I) return false;
  if (!main) others++; I.seen = frame;
  // A pooled hidden VRM can have hundreds of bones/meshes. Keep the prefab
  // alive but detach it between uses so scene matrix traversal visits only actors.
  if(I.root.parent!==sceneRef)sceneRef.add(I.root);
  setBulk(I, bulkOf(kind, I.kind));
  const P0 = ctx.P, h = I.vrm.humanoid, nb = n => h.getNormalizedBoneNode(n);
  // 2D 관절 → 3D: 인게임 근접 메시와 같은 깊이(G·F 쪽 팔다리가 카메라 쪽)
  const DT = J.shB ? DEPTH_BAT : DEPTH;   // 타자(B·F 관절)는 옆으로 선 몸: 뒤쪽 어깨·다리가 포수(카메라) 쪽
  const P = (q, extra) => { if (!q) return P0(q); let z = 0; for (const k in J) if (J[k] === q) { z = DT[k] || 0; break } return P0(q, -z * ctx.scale + (extra || 0)) };
  I.root.visible = true;
  tint(I, ctx.u || {}, (ctx.o && ctx.o.look) || null);
  { const G = I.gear, catcher = !!(ctx.o && ctx.o.mitt), plateUmp = !!(ctx.o && ctx.o.umpire && ctx.o.mask), batter = ctx.pose === 'bat', helm = batter || !!ctx.runSid, Lb = ctx.pm ? ctx.pm.hand === 'L' : batter ? (ctx.o && ctx.o.facing) < 0 : ctx.who && ctx.who.hand === 'L', look = ctx.o && ctx.o.look || {};
    G.cap.visible = !catcher && !helm; G.helmet.visible = catcher || helm; G.mask.visible = catcher || plateUmp; G.chest.visible = catcher || plateUmp; G.shin.left.visible = G.shin.right.visible = catcher;
    G.shell.none.visible = catcher; G.shell.left.visible = helm && !catcher && !Lb; G.shell.right.visible = helm && !catcher && Lb; G.helmBrim.visible = !catcher;
    G.drape.visible = !!look.len && look.len !== 'short' && look.style !== 'shaved'; if (G.drape.visible) { G.drape.userData.long.visible = look.len === 'long'; G.drape.userData.curly.visible = look.style === 'curly' }
    G.specs.visible = !!look.glasses;
    for (const g of Object.values(I.glove)) { g.userData.field.visible = !catcher; g.userData.mitt.visible = catcher }
    I.suit.mode(batter ? 1 : 0, catcher) }
  const sc = ctx.scale / I.headY; I.root.scale.setScalar(sc); I.root.quaternion.identity();
  // 몸통 방향: 위 = 엉덩이→어깨 중간, 옆 = 어깨선, 앞 = 둘의 외적(선수가 보는 쪽으로 맞춤)
  const hip = P(J.hip), A = P(s1), B = P(s2), mid = A.clone().add(B).multiplyScalar(0.5);
  const up = mid.clone().sub(hip).normalize(), side = B.clone().sub(A); side.addScaledVector(up, -side.dot(up)); if (side.lengthSq() < 1e-6) side.copy(ctx.camR); side.normalize();
  if (J.shB && ctx.fwd) { side.crossVectors(up, ctx.fwd); side.addScaledVector(up, -side.dot(up)).normalize() }   // 타자: 가슴이 홈플레이트 쪽
  else if (ctx.runner && ctx.fwd) side.set(0, 1, 0).cross(ctx.fwd).normalize();   // 주자: 어깨선은 달리는 방향에 직각(누운 슬라이딩에도 같게)
  const fwd = new THREE.Vector3().crossVectors(side, up), want = ctx.fwd || v3.copy(ctx.camD).negate();
  if (fwd.dot(want) < 0) { side.negate(); fwd.negate() }
  const upO = new THREE.Vector3().crossVectors(fwd, side);
  const qBody = new THREE.Quaternion().setFromRotationMatrix(m4.makeBasis(side, upO, fwd));
  if (ctx.pm) { I.planted=null; if(ctx.pm.live)I.pmS=null;else blendPM(I, ctx); poseJoints(I, ctx, sc); return finish(I, ctx) }
  const clip = ctx.motion && clipFor(I, ctx.motion.name, !!ctx.motion.mirror);
  if (clip) {   // 동작 자료: 발 위치에 세우고 보는 방향만 맞춘 뒤 게임이 정한 시점의 자세를 쓴다
    I.root.position.copy(ctx.base); const yaw = Math.atan2(want.x, want.z); I.root.quaternion.setFromAxisAngle(v1.set(0, 1, 0), yaw);
    const M2 = ctx.motion.mix, clip2 = M2 && clipFor(I, M2.name, !!ctx.motion.mirror);
    if (!I.action || I.action.getClip() !== clip.clip) { I.mixer.stopAllAction(); I.act2 = null; I.action = I.mixer.clipAction(clip.clip); I.action.setEffectiveWeight(1).play(); I.raw = null; clipLow(I, clip, sc) }
    if (clip2 && (!I.act2 || I.act2.getClip() !== clip2.clip)) { I.mixer.stopAllAction(); const a = I.action; I.action = I.mixer.clipAction(clip2.clip); I.action.setEffectiveWeight(1).play(); clipLow(I, clip2, sc); I.act2 = I.action; I.action = a; a.play(); I.raw = null }
    if (I.act2) { const w = clip2 ? M2.w : 0; I.action.setEffectiveWeight(1 - w); I.act2.setEffectiveWeight(w); if (clip2) I.act2.time = clipTime(clip2, { ...M2, seg: 'loop' }) }   // 조깅과 전력 질주를 같은 걸음에 맞춰 속도만큼 섞는다
    // 믹서는 값이 그대로면 뼈에 다시 쓰지 않는다. 직전 프레임의 보정(이어 붙이기·IK)이 남지 않게 자료 자세를 먼저 되돌린다
    const NB = bonesOf(I), hipsB = nb('hips'); if (I.raw) { NB.forEach((b, i) => b.quaternion.copy(I.raw.q[i])); hipsB.position.copy(I.raw.p) }
    I.action.time = clipTime(clip, ctx.motion); I.mixer.update(0);
    I.raw = I.raw || { q: NB.map(() => new THREE.Quaternion()), p: new THREE.Vector3() }; NB.forEach((b, i) => I.raw.q[i].copy(b.quaternion)); I.raw.p.copy(hipsB.position);
    I.root.updateMatrixWorld(true);
    I.root.position.y -= clip2 ? clipLow(I, clip, sc) * (1 - M2.w) + clipLow(I, clip2, sc) * M2.w : clipLow(I, clip, sc); leanBy(I, ctx); I.root.updateMatrixWorld(true);
    crossfade(I, ctx.motion);
    ground(I, sc, false);
    plantFeet(I,ctx,sc);
    // 글러브(던지지 않는 손)
    const L = !!ctx.motion.mirror, gl = ctx.o && (ctx.o.mitt || ctx.motion.glove);
    I.glove.left.visible = !!gl && !L; I.glove.right.visible = !!gl && L;
    I.bat.visible = false;
  } else {
    I.planted=null;
    if (I.action) { I.mixer.stopAllAction(); I.action = I.act2 = null; I.raw = null; if (main) I.prev = I.fade = null; restPose(I) }
    I.root.quaternion.setFromAxisAngle(v1.set(0, 1, 0), main ? 0 : Math.atan2(want.x, want.z));
    // 엉덩이를 관절 점에 맞춘다
    I.root.position.set(0, 0, 0); I.root.updateMatrixWorld(true);
    const hb = nb('hips'); hb.position.copy(I.restHips);
    I.root.updateMatrixWorld(true);
    const hw = hb.getWorldPosition(v2); I.root.position.copy(hip).sub(hw); I.root.updateMatrixWorld(true);
    setWorldQ(hb, q3.copy(qBody).multiply(I.q0));
    for (const n of ['spine', 'chest', 'upperChest', 'neck', 'head']) { const b = nb(n); if (b) b.quaternion.identity() }
    I.root.updateMatrixWorld(true);
    // 팔·다리: 어깨(엉덩이) 점이 가까운 쪽 VRM 팔다리에 붙이고, 팔꿈치는 앞으로·무릎은 뒤로만 꺾는다
    // 팔: VRM 어깨에서 게임이 정한 손 위치로 두 마디 IK(팔꿈치는 게임의 팔꿈치 쪽으로), 꺾임은 hinge가 앞쪽으로만
    const Rs = I.vrm.scene.getWorldQuaternion(new THREE.Quaternion());
    let gloveHand = null, grip = null; const tgt = {};
    if (J.ha && !J.haT) {   // 타자: 두 손이 배트를 함께 잡는다(아래 손=오른손잡이의 왼손)
      const Lh = (ctx.o && ctx.o.facing) < 0, bd = new THREE.Vector3().addScaledVector(ctx.camR, Math.cos(J.bat || 0) * ((ctx.o && ctx.o.facing) || 1)); bd.y = Math.sin(J.bat || 0); bd.normalize();
      if (ctx.pose === 'bat') { bd.z -= 0.55 * Math.max(0, bd.y); bd.normalize() }   // 대기·준비 자세: 배트 끝이 머리 뒤(포수 쪽)로 눕는다
      const g = P(J.ha), lo = Lh ? 'right' : 'left', hi = Lh ? 'left' : 'right';
      tgt[lo] = [g.clone(), P(J.elF || J.elB)]; tgt[hi] = [g.clone().addScaledVector(bd, 0.045 * ctx.scale), P(J.elB || J.elF)];
      grip = { bd, lo, hi, want: { [lo]: tgt[lo][0].clone(), [hi]: tgt[hi][0].clone() }, L: Lh };
    } else {
      const arms = [[J.shG, J.elG, J.haG, 'glove'], [J.shT, J.elT, J.haT]];
      const lsh = (nb('leftUpperArm') || hb).getWorldPosition(new THREE.Vector3());
      let [l, r] = arms; if (I.swap = sideOf(I.swap, P(l[0]).distanceTo(lsh) - P(r[0]).distanceTo(lsh))) [l, r] = [r, l];
      for (const [arm, sn] of [[l, 'left'], [r, 'right']]) if (arm[1] && arm[2]) { tgt[sn] = [P(arm[2]), P(arm[1])]; if (arm[3] === 'glove' && !ctx.runSid && !ctx.o?.umpire) gloveHand = sn }
      if (ctx.o && ctx.o.mitt) gloveHand = 'left';
    }
    for (const sn of ['left', 'right']) if (tgt[sn]) ik2(I, sn, tgt[sn][0], tgt[sn][1], fwd, Rs);
    if (grip) {   // 두 손: 주먹을 쥐고(bat_idle 손가락) 손바닥이 배트를 감싸게, 쥔 곳이 배트 선 위에 오도록 한 번 더 맞춘다
      for (let it = 0; it < 2; it++) {
        for (const sn of [grip.lo, grip.hi]) fist(I, sn, grip.bd, grip.L);
        if (it) break;
        for (const sn of [grip.lo, grip.hi]) { const d = grip.want[sn].clone().sub(gripPt(I, sn)); tgt[sn][0].add(d); ik2(I, sn, tgt[sn][0], tgt[sn][1], fwd, Rs) }
      }
    } else for (const sn of ['left', 'right']) curl(I, sn, sn === gloveHand ? 0 : 0.35, false);
    if (gloveHand && ctx.o && ctx.o.mitt) { const F = nb(gloveHand + 'Hand').getWorldPosition(new THREE.Vector3()).sub(nb(gloveHand + 'LowerArm').getWorldPosition(new THREE.Vector3())).normalize().multiplyScalar(0.4); F.y += 0.8; setWorldQ(nb(gloveHand + 'Hand'), handQ(gloveHand, F.normalize(), fwd).multiply(I.q0)); I.root.updateMatrixWorld(true) }   // 포수 미트는 투수에게 안쪽을 보인다
    // 다리: 무릎이 옆(왼쪽) 방향으로 더 나간 쪽이 왼다리
    const legs = [[J.knB || J.knT, J.ftB || J.ftT], [J.knF || J.knG, J.ftF || J.ftG]].filter(l => l[0] && l[1]);
    if (legs.length === 2 && (I.swapL = sideOf(I.swapL, P(legs[1][0]).dot(side) - P(legs[0][0]).dot(side)))) legs.reverse();
    legs.forEach(([kn, ft], i) => { const sn = i === 0 ? 'left' : 'right', K = P(kn), F = P(ft); hinge(I, sn + 'UpperLeg', sn + 'LowerLeg', K.clone().sub(hip), F.clone().sub(K), v1.set(0, 0, -1), v2.copy(fwd).negate(), Rs) });
    for (const sn of ['left', 'right']) { const f = nb(sn + 'Foot'); if (f) setWorldQ(f, q3.setFromAxisAngle(v1.set(0, 1, 0), Math.atan2(fwd.x, fwd.z) + (sn === 'left' ? 0.25 : -0.25)).multiply(I.q0)) }
    if (J.neck) aim(I, 'neck', P(J.head).sub(P(J.neck)));
    if (J.shB) { const hd = nb('head'); if (hd) { I.root.updateMatrixWorld(true); const yaw = Math.atan2(ctx.camD.x, ctx.camD.z); setWorldQ(hd, q3.setFromAxisAngle(v1.set(0, 1, 0), yaw).multiply(q2.setFromAxisAngle(v2.set(1, 0, 0), 0.12)).multiply(I.q0)) } }   // 타자 고개는 투수 쪽
    // 발이 땅 밑으로 들어가면 들어 올린다
    I.root.updateMatrixWorld(true);
    let low = Infinity; for (const sn of ['leftFoot', 'rightFoot']) { const f = nb(sn); if (f) low = Math.min(low, f.getWorldPosition(v1).y) }
    if (low < 0.07) { I.root.position.y += 0.07 - low; I.root.updateMatrixWorld(true) }
    if (!main) {   // 달리기·송구 자료와 이어 붙일 수 있게 자리는 루트에, 엉덩이 높이는 뼈에 나눠 둔다
      const W = hb.getWorldPosition(new THREE.Vector3()); I.root.position.copy(ctx.base); I.root.updateMatrixWorld(true); hb.position.copy(hb.parent.worldToLocal(W)); I.root.updateMatrixWorld(true);
      leanBy(I, ctx); crossfade(I, { name: (ctx.jkey || 'J') + (I.swap ? 'a' : '') + (I.swapL ? 'l' : ''), seg: 'J', t: 0 }); ground(I, sc, false);
    }
    // Officials keep the eyes and mask trained on their bag throughout the call and sidestep.
    // Apply after any pose crossfade, which must not make the head look in the movement direction.
    if(ctx.o?.umpire && ctx.fwd){const hd=nb('head');if(hd){const yaw=Math.atan2(ctx.fwd.x,ctx.fwd.z);setWorldQ(hd,q3.setFromAxisAngle(v1.set(0,1,0),yaw).multiply(q2.setFromAxisAngle(v2.set(1,0,0),.12)).multiply(I.q0));I.root.updateMatrixWorld(true)}}
    // 글러브·배트(세계 좌표에 따로 둔다)
    I.glove.left.visible = gloveHand === 'left'; I.glove.right.visible = gloveHand === 'right';
    I.bat.visible = false;
    if (J.bat != null && J.ha && (ctx.pose === 'bat' || (ctx.o && ctx.o.bat))) {   // 배트: 두 손 사이를 잡고 게임이 정한 각도로
      const dir = new THREE.Vector3().addScaledVector(ctx.camR, Math.cos(J.bat) * (ctx.o.facing || 1)); dir.y = Math.sin(J.bat); dir.normalize();
      const g = grip ? gripPt(I, grip.lo).add(gripPt(I, grip.hi)).multiplyScalar(0.5) : nb('leftHand').getWorldPosition(new THREE.Vector3()).add(nb('rightHand').getWorldPosition(v1)).multiplyScalar(0.5);
      if (grip) dir.copy(grip.bd);
      I.bat.position.copy(g).addScaledVector(dir, grip ? -0.1 : -0.07); I.bat.quaternion.setFromUnitVectors(v1.set(0, 1, 0), dir); I.bat.scale.setScalar(ctx.scale / 1.85); I.bat.visible = true;
    }
  }
  return finish(I, ctx);
}
// Keep low cleats at their last world-space contact during the loaded stance.
 // The correction is bounded, decays on lift, and never changes player/ball position.
function plantFeet(I,ctx,sc){
 const m=ctx.motion, now=nowS();
 if(!m||/slide|dive/.test(m.name)||!ctx.base){I.planted=null;return;}
 const h=I.vrm.humanoid,at=n=>h.getNormalizedBoneNode(n).getWorldPosition(new THREE.Vector3());
 const prev=I.planted,dt=prev?now-prev.at:0;
 const valid=prev&&dt>0&&dt<.14&&ctx.base.distanceTo(prev.base)<.95;
 const next={at:now,base:ctx.base.clone(),feet:{}};
 for(const s of ['left','right']){
  const n=s+'Foot',p=at(n),clearance=p.y-I.footY*sc-ctx.base.y,old=valid?prev.feet[s]:null;
  const contact=clearance<.045*ctx.scale && (!old||Math.abs(p.y-old.raw.y)<.075);
  let anchor=contact&&old?.contact?old.anchor.clone():p.clone();
  const d=anchor.clone().sub(p); d.y=0;
  if(d.length()>.23*ctx.scale){anchor=p.clone();d.set(0,0,0);}
  const w=contact?1-ramp(clearance,0,.045*ctx.scale):0;
  if(w>.01&&d.lengthSq()>1e-6){
   const target=p.clone().addScaledVector(d,w);
   target.y=Math.max(target.y,I.footY*sc+ctx.base.y);
   ik3(I,s+'UpperLeg',s+'LowerLeg',n,target,at(s+'LowerLeg'),new THREE.Vector3(0,0,-1));
  }
  next.feet[s]={contact,anchor,raw:p};
 }
 I.planted=next;
}
function finish(I, ctx) {   // 글러브 낀 손의 손가락은 숨기고(글러브 가죽을 뚫지 않게), 등번호를 붙인다
  for (const s of ['left', 'right']) { const on = I.glove[s].visible; if (I['gl' + s] !== on) { I['gl' + s] = on; for (const f of FING) I.vrm.humanoid.getRawBoneNode(s + f + segs(f)[0])?.scale.setScalar(on ? 0.05 : 1) } }
  if(ctx.hold){
    const sn=I.glove.left.visible?'left':I.glove.right.visible?'right':null;
    const cue=ctx.hold.catchCue,h=I.vrm.humanoid,nb=n=>h.getNormalizedBoneNode(n),at=n=>nb(n).getWorldPosition(new THREE.Vector3());
    const grip=()=>{const d=sn==='left'?1:-1,q=nb(sn+'Hand').getWorldQuaternion(new THREE.Quaternion()).multiply(I.q0i);return at(sn+'Hand').add(new THREE.Vector3(d*.115,-.038,.012).multiplyScalar(ctx.scale/1.85).applyQuaternion(q))};
    if(sn){
      if(cue?.target&&cue.reach>0&&ctx.fwd){
        let delta=cue.target.clone().sub(grip());if(delta.length()>.24)delta.setLength(.24);
        const T=at(sn+'Hand').addScaledVector(delta,cue.reach);
        ik3(I,sn+'UpperArm',sn+'LowerArm',sn+'Hand',T,at(sn+'LowerArm'),new THREE.Vector3(0,0,-1));
        I.root.updateMatrixWorld(true);
      }
      ctx.hold.glove.copy(grip());
      const throwing=sn==='left'?'right':'left',wrist=at(throwing+'Hand');
      // Aim at the inside of the curled hand, not the forearm/wrist joint.
      const finger=nb(throwing+'MiddleProximal');
      ctx.hold.hand.copy(wrist);
      if(finger)ctx.hold.hand.addScaledVector(finger.getWorldPosition(new THREE.Vector3()).sub(wrist).clampLength(0,.094*ctx.scale/1.85),.88);
    }
  }
  if (ctx.feet) for (const [k, s] of [['L', 'left'], ['R', 'right']]) { const f = I.vrm.humanoid.getNormalizedBoneNode(s + 'Foot'); if (f) f.getWorldPosition(ctx.feet[k]) }   // 다음 동작을 고를 때 견줄 발 자리
  if (ctx.plate) { I.plate.material.map = ctx.plate; I.plate.material.needsUpdate = I.plate.userData.tex !== ctx.plate; I.plate.userData.tex = ctx.plate; I.plate.visible = true } else I.plate.visible = false;
  return true;
}
// 뼈 회전만 처음으로 돌린다(three-vrm의 resetNormalizedPose는 reframe으로 바꾼 뼈 길이까지 되돌린다)
function restPose(I) { for (const b of bonesOf(I)) b.quaternion.identity(); I.vrm.humanoid.getNormalizedBoneNode('hips').position.copy(I.restHips) }

// 투수·타자: 2D 선수와 같은 관절 좌표(index.html fmFrame)를 그대로 따른다. 고유 폼·팔 각도·공 놓는 순간·맞히는 순간이 2D와 같다.
// ctx.pm = { J: 관절 이름 → 3D 점, hand, batter, look: 얼굴이 향할 방향 }
function poseJoints(I, ctx, sc) {
  const h = I.vrm.humanoid, nb = n => h.getNormalizedBoneNode(n), J = ctx.pm.J, V = () => new THREE.Vector3(), at = n => nb(n).getWorldPosition(V()), S = ['left', 'right'], K = { left: 'L', right: 'R' };
  if (I.action) { I.mixer.stopAllAction(); I.action = I.act2 = null } I.raw = I.prev = I.fade = null;
  restPose(I); I.root.position.set(0, 0, 0); I.root.quaternion.identity(); I.root.updateMatrixWorld(true);
  const pel = J.hipL.clone().add(J.hipR).multiplyScalar(0.5), mid = J.shL.clone().add(J.shR).multiplyScalar(0.5), up = mid.clone().sub(pel).normalize(), Y = new THREE.Vector3(0, 1, 0);
  const frame = (l, u) => { const x = l.clone().addScaledVector(u, -l.dot(u)).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, u, V().crossVectors(x, u))) };
  const qH = frame(J.hipL.clone().sub(J.hipR), up.clone().multiplyScalar(0.55).addScaledVector(Y, 0.45).normalize()), qC = frame(J.shL.clone().sub(J.shR), up), chestF = new THREE.Vector3(0, 0, 1).applyQuaternion(qC);
  const put = (n, q) => { const b = nb(n); if (b) setWorldQ(b, q.clone().multiply(I.q0)) };
  put('hips', qH); I.root.updateMatrixWorld(true);
  I.root.position.add(pel.clone().sub(at('leftUpperLeg').add(at('rightUpperLeg')).multiplyScalar(0.5))); I.root.updateMatrixWorld(true);
  // 발목 목표: 신발 높이 차이만큼 올린다. 땅을 디딘 다리가 닿지 않으면 골반을 낮춘다
  const an = {}, unit = ctx.scale; for (const s of S) { an[s] = J['an' + K[s]].clone(); an[s].y += I.footY * sc - 0.057 * unit }
  const leg = at('leftUpperLeg').distanceTo(at('leftLowerLeg')) + at('leftLowerLeg').distanceTo(at('leftFoot'));
  for (let i = 0; i < 8; i++) { let ex = 0; for (const s of S) if (an[s].y < 0.13 * unit) ex = Math.max(ex, at(s + 'UpperLeg').distanceTo(an[s]) - leg * 0.995); if (ex < 1e-3) break; I.root.position.y -= ex * 1.1; I.root.updateMatrixWorld(true) }
  const q = new THREE.Quaternion(); for (const [n, k] of [['spine', 0.4], ['chest', 0.8], ['upperChest', 1]]) put(n, q.slerpQuaternions(qH, qC, k));
  I.root.updateMatrixWorld(true);
  for (const s of S) {
    ik3(I, s + 'UpperLeg', s + 'LowerLeg', s + 'Foot', an[s], J['kn' + K[s]], new THREE.Vector3(0, 0, -1));
    const v = J['toe' + K[s]].clone().sub(J['an' + K[s]]), yaw = Math.atan2(v.x, v.z), e = Math.asin(Math.max(-1, Math.min(1, v.y / (v.length() || 1)))) + 0.31, lift = ramp(J['an' + K[s]].y / unit, 0.062, 0.1);
    put(s + 'Foot', q.setFromAxisAngle(Y, yaw).multiply(new THREE.Quaternion().setFromAxisAngle(v1.set(1, 0, 0), -Math.max(-1.1, Math.min(0.6, e)) * lift)));
  }
  // 고개: 2D와 같은 규칙(가슴이 돌아가도 목이 돌아가는 만큼만 앞을 본다)
  aim(I, 'neck', J.head.clone().sub(J.neck));
  { const a0 = Math.atan2(ctx.pm.look.x, ctx.pm.look.z), rel = Math.atan2(chestF.x, chestF.z) - a0, g = ctx.pm.batter ? [0, 0, 1] : gazeOf([Math.sin(rel), 0, Math.cos(rel)]), a = a0 + Math.atan2(g[0], g[2]), f = new THREE.Vector3(Math.sin(a), -0.1, Math.cos(a)), hu = Y.clone().multiplyScalar(0.62).addScaledVector(up, 0.38).normalize(); put('head', frame(V().crossVectors(hu, f), hu).multiply(q.setFromAxisAngle(v1.set(1, 0, 0), 0.06))) }
  I.root.updateMatrixWorld(true);
  const fwdA = new THREE.Vector3(0, 0, 1), T = {}; for (const s of S) { T[s] = J['ha' + K[s]].clone(); ik3(I, s + 'UpperArm', s + 'LowerArm', s + 'Hand', T[s], J['el' + K[s]], fwdA) }
  I.glove.left.visible = I.glove.right.visible = false; I.bat.visible = false;
  if (ctx.pm.batter) {   // 두 손이 배트 선을 쥔다. 팔이 조금 모자라면 배트를 손 쪽으로 옮겨 손에서 떨어지지 않게 한다
    const dir = J.batT.clone().sub(J.batK).normalize(), L = ctx.pm.hand === 'L', off = V();
    for (let it = 0; it < 4; it++) for (const s of S) {
      fist(I, s, dir, L); T[s].add(J['ha' + K[s]].clone().sub(gripPt(I, s)));
      const sh = at(s + 'UpperArm'), d = T[s].clone().sub(sh), m = at(s + 'LowerArm').distanceTo(sh) + at(s + 'LowerArm').distanceTo(at(s + 'Hand')); if (d.length() > m) T[s].copy(sh).add(d.setLength(m));
      ik3(I, s + 'UpperArm', s + 'LowerArm', s + 'Hand', T[s], J['el' + K[s]], fwdA);
    }
    for (const s of S) { fist(I, s, dir, L); off.addScaledVector(gripPt(I, s).sub(J['ha' + K[s]]), 0.5) } off.addScaledVector(dir, -off.dot(dir));
    I.bat.position.copy(J.batK).add(off); I.bat.quaternion.setFromUnitVectors(v1.set(0, 1, 0), dir); I.bat.scale.setScalar(ctx.scale / 1.85); I.bat.visible = true;
  } else {
    // 글러브: 두 손을 모은 동안은 손가락을 세우고 안쪽이 공 쥔 손을 보게, 벌린 뒤에는 앞(홈)을 보게 한다
    const L = ctx.pm.hand === 'L', gl = L ? 'right' : 'left', th = L ? 'left' : 'right', set0 = 1 - ramp(J.haL.distanceTo(J.haR) / unit, 0.06, 0.36), sdt = nowS() - (I.setAt ?? -9);
    I.set=sdt>=0&&sdt<.3?I.set+(set0-I.set)*(1-Math.exp(-sdt*14)):set0;
    const set=I.set*(1-ramp(ctx.pm.t??-.9,-.22,-.09)); I.setAt=nowS();
    const Fa = at(gl + 'Hand').sub(at(gl + 'LowerArm')).normalize(), side = at(th + 'UpperArm').sub(at(gl + 'UpperArm')).normalize();
    const Q1 = handQ(gl, Fa.clone().multiplyScalar(0.45).addScaledVector(Y, 0.75).normalize(), side.clone().multiplyScalar(0.75).addScaledVector(chestF, -0.65)), Q2 = handQ(gl, Fa, ctx.pm.look.clone().addScaledVector(chestF, 0.6).addScaledVector(side, 0.35));
    put(gl + 'Hand', Q2.slerp(Q1, set)); curl(I, gl, 0.15, false); curl(I, th, 0.55 - 0.3 * ramp(ctx.pm.t || 0, 0, 0.12), false);
    if (set > 0.01) {   // 두 손을 모은 동안 공 쥔 손은 글러브 안에 있다
      const m = nb(gl + 'Hand').getWorldQuaternion(new THREE.Quaternion()).multiply(I.q0i), k = gl === 'left' ? 1 : -1, pocket = at(gl + 'Hand').add(new THREE.Vector3(k * 0.115, -0.045, 0.02).multiplyScalar(unit / 1.85).applyQuaternion(m)), dir = pocket.clone().sub(J['el' + K[th]]).normalize();
      ik3(I, th + 'UpperArm', th + 'LowerArm', th + 'Hand', T[th].clone().lerp(pocket.addScaledVector(dir, -0.085 * unit / 1.85), set), J['el' + K[th]], fwdA); curl(I, th, 0.55, false);
    }
    I.glove[gl].visible = true;
  }
  ground(I, sc, false);
}
// 손을 손가락 방향 F, 손바닥 방향 N으로 돌리는 회전(T 자세: 손가락 바깥 x, 손바닥 아래)
function handQ(sn, F, N) {
  const n = N.clone().addScaledVector(F, -N.dot(F)); if (n.lengthSq() < 1e-4) n.set(0, -1, 0).addScaledVector(F, F.y); n.normalize();
  const a = new THREE.Vector3(sn === 'left' ? 1 : -1, 0, 0), b = new THREE.Vector3(0, -1, 0);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(F, n, new THREE.Vector3().crossVectors(F, n)).multiply(new THREE.Matrix4().makeBasis(a, b, new THREE.Vector3().crossVectors(a, b)).transpose()));
}
const gazeOf = c => globalThis.CloseMesh && globalThis.CloseMesh.gaze ? globalThis.CloseMesh.gaze(c) : [0, 0, 1];
// 두 마디 IK. 꺾이는 쪽은 pole(팔꿈치·무릎의 게임 좌표)이 정한다
function ik3(I, U, Lw, E, T, pole, restB) {
  const nb = n => I.vrm.humanoid.getNormalizedBoneNode(n).getWorldPosition(new THREE.Vector3()), S = nb(U), K = nb(Lw), L1 = S.distanceTo(K), L2 = K.distanceTo(nb(E)), u = T.clone().sub(S);
  const d = Math.min(Math.max(u.length(), Math.abs(L1 - L2) + 1e-3), (L1 + L2) * 0.998); u.normalize();
  const pp = pole.clone().sub(S); pp.addScaledVector(u, -pp.dot(u)); if (pp.lengthSq() < 1e-8) pp.set(0, -1, 0).addScaledVector(u, u.y); pp.normalize();
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), k = u.clone().multiplyScalar(a).addScaledVector(pp, Math.sqrt(Math.max(0, L1 * L1 - a * a)));
  hinge(I, U, Lw, k, u.multiplyScalar(d).sub(k), restB, pp.negate(), I.vrm.scene.getWorldQuaternion(new THREE.Quaternion()));
  I.root.updateMatrixWorld(true);
}

// 동작이 바뀌거나 시점이 건너뛰면 직전 자세와의 차이를 남겨 두었다가 서서히 없앤다(새 동작은 멈추지 않고 계속 흐른다).
// 체중이 먼저 옮겨 가도록 골반·다리 차이를 먼저 없애고, 몸통, 팔 순서로 따라온다
const FADE = [0.24, 0.32, 0.4], bonesOf = I => I.bones || (I.bones = Object.keys(I.vrm.humanoid.humanBones).filter(n => I.vrm.humanoid.getNormalizedBoneNode(n)).map(n => { const b = I.vrm.humanoid.getNormalizedBoneNode(n); b.userData.lag = /Leg|Foot|Toes|hips/.test(n) ? 0 : /spine|hest|neck|head/.test(n) ? 1 : 2; return b }));
export const soft = k => { k = Math.max(0, Math.min(1, k)); return k * k * k * (k * (k * 6 - 15) + 10) };
function crossfade(I, m) {
  const h = I.vrm.humanoid, now = nowS(), N = bonesOf(I), hips = h.getNormalizedBoneNode('hips');
  const jump = m.seg === 'rel' && I.lastM && I.lastM.seg === 'rel' && (m.t < I.lastM.t - 0.2 || m.t > I.lastM.t + 0.6), cut = I.prev && I.lastM && (I.lastM.name !== m.name || jump);
  I.lastM = { name: m.name, seg: m.seg, t: m.t };
  // Finish the blend by the actual release even on a quick double play.
  if (cut) I.fade = { at: now, duration:m.name==='throw'&&m.seg==='rel'?Math.max(0,-m.t):Infinity, q: N.map((b, i) => I.prev.q[i].clone().multiply(q1.copy(b.quaternion).invert())), p: I.prev.p.clone().sub(hips.position) };
  if (I.fade) {
    const t = now - I.fade.at; if (t < 0 || t >= Math.min(FADE[2],I.fade.duration)) I.fade = null;
    else { const w = FADE.map(d => 1 - soft(t / Math.min(d,I.fade.duration))); N.forEach((b, i) => { b.quaternion.premultiply(q1.identity().slerp(I.fade.q[i], w[b.userData.lag])) }); hips.position.addScaledVector(I.fade.p, w[0]); I.root.updateMatrixWorld(true) }
  }
  const P = I.prev || { q: N.map(() => new THREE.Quaternion()), p: new THREE.Vector3() };
  N.forEach((b, i) => P.q[i].copy(b.quaternion)); P.p.copy(hips.position); I.prev = P;
}
// 속도가 바뀌거나 방향을 트는 만큼 몸을 기울인다(출발은 앞으로, 정지는 뒤로, 회전은 안쪽으로). 발은 제자리에 둔다
function leanBy(I, ctx) {
  const l = ctx.lean; if (!l || l.lengthSq() < 1e-6) return;
  q1.setFromAxisAngle(v1.set(l.z, 0, -l.x).normalize(), Math.atan(l.length())); I.root.quaternion.premultiply(q1); I.root.updateMatrixWorld(true);
}
// 투수·타자: 투구 뒤 준비 자세로 돌아가거나 다음 동작으로 건너뛸 때, 골반이 먼저 옮겨 가고 두 발은 번갈아 들어 딛는다
const PM_LAG = { pel: [0, 0.75], hipL: [0, 0.75], hipR: [0, 0.75], knL: [0, 0.85], knR: [0, 0.85], neck: [0.08, 0.9], head: [0.08, 0.9], shL: [0.08, 0.9], shR: [0.08, 0.9] }, PM_FADE = 0.62;
function blendPM(I, ctx) {
  const pm = ctx.pm, now = nowS(), M = I.pmS, J = pm.J, t = pm.t || 0, dt = M ? now - M.at : 0, live = M && M.who === ctx.who && dt >= 0 && dt < 0.3;
  let off = live ? M.off : null, t0 = live ? M.t0 : 0, first = live ? M.first : 'L';
  if (live && (t < M.t - 0.12 - 2.5 * dt || t > M.t + 0.3 + 2.5 * dt)) {
    off = {}; for (const k in J) if (M.out[k]) off[k] = M.out[k].clone().sub(J[k]); t0 = now;
    first = off.anL && off.anR && off.anR.lengthSq() > off.anL.lengthSq() ? 'R' : 'L';
  }
  if (off) {
    const u = (now - t0) / PM_FADE; if (u >= 1) off = null;
    else for (const k in J) {
      const d = off[k]; if (!d) continue; const foot = /^(an|toe)/.test(k), W = foot ? (k.endsWith(first) ? [0, 0.52] : [0.4, 0.95]) : PM_LAG[k] || [0.12, 1], x = (u - W[0]) / (W[1] - W[0]);
      J[k].addScaledVector(d, 1 - soft(x)); if (foot && x > 0 && x < 1) J[k].y += Math.sin(Math.PI * x) * Math.min(0.12, 0.35 * Math.hypot(d.x, d.z));
    }
  }
  const out = live ? M.out : {}; for (const k in J) (out[k] || (out[k] = new THREE.Vector3())).copy(J[k]);
  I.pmS = { who: ctx.who, at: now, t, off, t0, first, out };
  shiftWeight(ctx);
}
// 발을 든 만큼 반대쪽(디딘) 발 위로 골반을 옮긴다. 손과 배트 자리는 그대로여서 맞히는 순간은 달라지지 않는다
function shiftWeight(ctx) {
  const J = ctx.pm.J, u = ctx.scale, g = ctx.base ? ctx.base.y : 0, up = p => ramp((p.y - g) / u, 0.062, 0.12), l = up(J.anL), r = up(J.anR), w = (ctx.pm.batter ? 0.40 : 0.22) * (r - l);
  if (Math.abs(w) < 1e-3) return;
  const d = v2.copy(J.anL).sub(J.anR).setY(0).multiplyScalar(0.5 * w), m = 0.09 * u; if (d.length() > m) d.setLength(m);
  for (const [k, f] of [['pel', 1], ['hipL', 1], ['hipR', 1], ['knL', 0.5], ['knR', 0.5], ['neck', 0.55], ['shL', 0.55], ['shR', 0.55], ['head', 0.45]]) if (J[k]) J[k].addScaledVector(d, f);
}
// 신발 바닥을 땅에 맞춘다. stick이면 뜬 발도 내리고, 아니면(주루) 묻힌 발만 올린다
function ground(I, sc, stick) {
  const h = I.vrm.humanoid; let d = Infinity;
  for (const s of ['left', 'right']) for (const [n, r] of [['Foot', I.footY], ['Toes', I.toeY]]) { const b = h.getNormalizedBoneNode(s + n); if (b) d = Math.min(d, b.getWorldPosition(v1).y - r * sc) }
  if (Number.isFinite(d) && (stick || d < 0)) { I.root.position.y -= d; I.root.updateMatrixWorld(true) }
}
const ramp = (x, a, b) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k) };
// 손: 배트를 쥔 주먹. 손가락은 bat_idle 동작 자료의 쥔 모양(없으면 고정 각도), 손등 방향은 아래팔을 따라 배트에 직각, 엄지는 배트 끝 쪽
const FING = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'], FSEG = { Thumb: ['Metacarpal', 'Proximal', 'Distal'] };
const segs = f => FSEG[f] || ['Proximal', 'Intermediate', 'Distal'];
function gripQ(I, sn, L) {   // bat_idle 첫 프레임의 이 손가락 회전(정규화 뼈 기준)
  const key = 'grip' + (L ? 'L' : ''), c = I[key] || (I[key] = {}); if (c[sn]) return c[sn];
  const src = data.bat_idle, out = {}, v0 = I.vrm.meta && I.vrm.meta.metaVersion === '0';
  for (const f of FING) for (const sg of segs(f)) {
    const bn = sn + f + sg, t = src && src.d.tracks[L ? SWAP(bn) : bn]; if (!t || !t.q) continue;
    const q = new THREE.Quaternion(t.q[0], t.q[1], t.q[2], t.q[3]); if (L) { q.y = -q.y; q.z = -q.z } if (v0) { q.x = -q.x; q.z = -q.z } out[bn] = q;
  }
  return c[sn] = out;
}
function curl(I, sn, k, full, L) {
  const h = I.vrm.humanoid, G = full ? gripQ(I, sn, L) : null, s = sn === 'left' ? -1 : 1;
  for (const f of FING) segs(f).forEach((sg, i) => {
    const b = h.getNormalizedBoneNode(sn + f + sg); if (!b) return;
    if (G && G[sn + f + sg]) b.quaternion.copy(G[sn + f + sg]);
    else if (f === 'Thumb') b.quaternion.setFromAxisAngle(v1.set(1, 0, 0), -0.35 * k);
    else b.quaternion.setFromAxisAngle(v1.set(0, 0, 1), s * k * (i === 0 ? 1.1 : i === 1 ? 1.4 : 0.9));
  });
  I.root.updateMatrixWorld(true);
}
function fist(I, sn, bd, L) {
  const h = I.vrm.humanoid, Hd = h.getNormalizedBoneNode(sn + 'Hand'), Lw = h.getNormalizedBoneNode(sn + 'LowerArm'), M = h.getNormalizedBoneNode(sn + 'MiddleProximal'), T = h.getNormalizedBoneNode(sn + 'ThumbMetacarpal') || h.getNormalizedBoneNode(sn + 'ThumbProximal');
  if (!Hd || !Lw || !M || !T) return;
  const H = Hd.getWorldPosition(new THREE.Vector3()), qi = Hd.getWorldQuaternion(new THREE.Quaternion()).invert();
  const fl = M.getWorldPosition(new THREE.Vector3()).sub(H).applyQuaternion(qi).normalize(), tl = T.getWorldPosition(new THREE.Vector3()).sub(H).applyQuaternion(qi);
  tl.addScaledVector(fl, -tl.dot(fl)).normalize();
  const fa = H.clone().sub(Lw.getWorldPosition(new THREE.Vector3())).normalize(), hw = fa.addScaledVector(bd, -fa.dot(bd)); if (hw.lengthSq() < 1e-6) return; hw.normalize();
  const tw = bd.clone().addScaledVector(hw, -bd.dot(hw)).normalize();
  const Bl = new THREE.Matrix4().makeBasis(fl, tl, new THREE.Vector3().crossVectors(fl, tl)), Bw = new THREE.Matrix4().makeBasis(hw, tw, new THREE.Vector3().crossVectors(hw, tw));
  const Q = new THREE.Quaternion().setFromRotationMatrix(Bw.multiply(Bl.transpose()));
  setWorldQ(Hd, Q); curl(I, sn, 1, true, L);
}
function gripPt(I, sn) {   // 쥔 곳: 가운뎃손가락 첫 마디와 끝 마디 사이(배트가 지나가는 자리)
  const h = I.vrm.humanoid, a = h.getNormalizedBoneNode(sn + 'MiddleProximal'), b = h.getNormalizedBoneNode(sn + 'MiddleDistal') || a;
  return a.getWorldPosition(new THREE.Vector3()).add(b.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
}
// 두 마디 IK: 어깨→손 목표까지 팔 길이를 지키며 팔꿈치를 pole 쪽에 둔다
function ik2(I, sn, T, pole, fwd, Rs) {
  const h = I.vrm.humanoid, nb = n => h.getNormalizedBoneNode(n), U = nb(sn + 'UpperArm'), Lw = nb(sn + 'LowerArm'), Hd = nb(sn + 'Hand'); if (!U || !Lw || !Hd) return;
  const S = U.getWorldPosition(new THREE.Vector3()), E0 = Lw.getWorldPosition(new THREE.Vector3()), H0 = Hd.getWorldPosition(new THREE.Vector3());
  const L1 = S.distanceTo(E0), L2 = E0.distanceTo(H0), to = T.clone().sub(S); let d = to.length(); if (d < 1e-4) return; const u = to.divideScalar(d);
  d = Math.min(Math.max(d, Math.abs(L1 - L2) + 1e-3), L1 + L2 - 1e-3);
  const pp = pole.clone().sub(S); pp.addScaledVector(u, -pp.dot(u));
  // 팔이 거의 펴져 팔꿈치 방향이 흐릿하면 몸 뒤쪽을 섞는다(좌우로 뒤집히며 튀지 않게)
  { const w = 0.09 - pp.length(); if (w > 0) { const n = fwd.clone().negate().setY(-0.35); n.addScaledVector(u, -n.dot(u)); if (n.lengthSq() > 1e-4) pp.addScaledVector(n.normalize(), w * 1.4) } }
  if (pp.lengthSq() < 1e-8) pp.set(0, -1, 0).addScaledVector(u, -u.y); pp.normalize();
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const E = S.clone().addScaledVector(u, a).addScaledVector(pp, hh), Hn = S.clone().addScaledVector(u, d);
  hinge(I, sn + 'UpperArm', sn + 'LowerArm', E.clone().sub(S), Hn.sub(E), new THREE.Vector3(0, 0, 1), fwd, Rs);
}

// 인게임 근접 메시(assets/close-mesh.js)의 관절 깊이(키 대비). +는 카메라 쪽
const DEPTH_BAT = { ftB: 0.1, ftF: -0.11, knB: 0.08, knF: -0.09, hip: 0, shB: 0.08, shF: -0.08, elB: 0.12, elF: -0.02, ha: 0.05, neck: 0, head: 0 };
const DEPTH = { ftT: -0.012, ftB: -0.012, ftG: 0.05, ftF: 0.05, knT: -0.015, knB: -0.015, knG: 0.064, knF: 0.064, hip: 0.024,
  shT: -0.012, shB: -0.012, shG: 0.038, shF: 0.038, elT: 0.005, elB: 0.005, elG: 0.077, elF: 0.077, haT: 0.012, haG: 0.128, ha: 0.07, head: 0.065, neck: 0.043 };
// 두 마디 팔다리를 사람 관절처럼: 굽는 방향(b)을 위 마디의 비틀림으로 만들고, 반대로 꺾이면(과신전) 굽힘을 뒤집는다.
// restB: 쉬는 자세에서 굽는 쪽(모델 좌표, 팔은 앞 +Z·다리는 뒤 -Z), natB: 지금 몸 기준 자연스러운 굽힘 쪽(월드)
const hb1 = new THREE.Vector3(), hb2 = new THREE.Vector3(), hb3 = new THREE.Vector3(), hm1 = new THREE.Matrix4(), hm2 = new THREE.Matrix4(), hq = new THREE.Quaternion();
function hinge(I, upName, loName, uDir, dDir, restB, natB, Rs) {
  const up = I.vrm.humanoid.getNormalizedBoneNode(upName), lo = I.vrm.humanoid.getNormalizedBoneNode(loName), r = I.rest[upName];
  if (!up || !lo || !r || uDir.lengthSq() < 1e-8 || dDir.lengthSq() < 1e-8) return;
  const u = uDir.clone().normalize(); let d = dDir.clone().normalize();
  const nat = natB.clone().addScaledVector(u, -natB.dot(u)); if (nat.lengthSq() < 1e-6) nat.set(0, 1, 0).addScaledVector(u, -u.y); nat.normalize();
  let b = d.clone().addScaledVector(u, -d.dot(u));
  if (b.lengthSq() < 0.0025) b.copy(nat); else { b.normalize(); if (b.dot(nat) < -0.15) { const c = d.dot(u), sn = Math.sqrt(Math.max(0, 1 - c * c)); b.addScaledVector(nat, -b.dot(nat)); if (b.lengthSq() < 0.01) b.copy(nat); b.normalize(); d.copy(u).multiplyScalar(c).addScaledVector(b, sn) } }   // 반대로 꺾임 → 뒤로 꺾인 성분만 빼고 옆으로
  const a0 = hb1.copy(r).applyQuaternion(I.q0i).applyQuaternion(Rs), b0 = hb2.copy(restB).applyQuaternion(Rs); b0.addScaledVector(a0, -b0.dot(a0)).normalize();
  hm1.makeBasis(a0, b0, hb3.crossVectors(a0, b0));
  const n = new THREE.Vector3().crossVectors(u, b);
  hm2.makeBasis(u, b, n); const Q = new THREE.Quaternion().setFromRotationMatrix(hm2.multiply(hm1.clone().transpose()));
  setWorldQ(up, hq.copy(Q).multiply(Rs));
  const b2 = new THREE.Vector3().crossVectors(n, d).normalize();
  hm2.makeBasis(d, b2, n); const Q2 = new THREE.Quaternion().setFromRotationMatrix(hm2.multiply(hm1.clone().transpose()));
  setWorldQ(lo, hq.copy(Q2).multiply(Rs));
}
// 배트(인게임 모양): 노브 → 가는 손잡이 → 굵은 통, 길이 0.86m(키 1.85m 기준). 원점이 노브
const BAT_GEO = new THREE.LatheGeometry([[0, 0], [0.024, 0], [0.026, 0.01], [0.015, 0.022], [0.012, 0.05], [0.013, 0.3], [0.018, 0.45], [0.03, 0.6], [0.034, 0.7], [0.034, 0.83], [0.028, 0.855], [0, 0.86]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
let cleat = null;
function cleatTex() {
  if (cleat) return cleat;
  cleat = new THREE.TextureLoader().load(new URL('tex/cleats.png', BASE).href); cleat.flipY = false; cleat.colorSpace = THREE.SRGBColorSpace; return cleat;
}
// ===== 유니폼·얼굴 칠하기 =====
// 2D 선수(assets/close-mesh.js)와 같은 외형을 모델 재질에 직접 칠한다. 위치는 뼈를 움직이기 전 좌표(vB)로 정하므로 어떤 자세에서도 옷에 붙어 있다.
const BEARD = { mustache: 1, stubble: 2, short: 3, full: 4, goatee: 5 };
const CUTS = 10;
function paintSuit(vrm, mats) {
  const h = vrm.humanoid; vrm.scene.updateMatrixWorld(true);
  const at = n => h.getRawBoneNode(n).getWorldPosition(new THREE.Vector3()), each = (list, f) => vrm.scene.traverse(o => {
    if (!o.isMesh) return; const g = o.geometry, ms = [].concat(o.material); if (!ms.some(m => list.includes(m))) return;
    const p = g.attributes.position, ix = g.index, run = (a, n) => { for (let i = a; i < a + n; i++) { const k = ix ? ix.getX(i) : i; f(p.getX(k), p.getY(k), p.getZ(k)) } };
    if (Array.isArray(o.material)) { for (const gr of g.groups) if (list.includes(o.material[gr.materialIndex])) run(gr.start, gr.count) } else run(0, ix ? ix.count : p.count) });
  const ua = at('leftUpperArm'), la = at('leftLowerArm'), ha = at('leftHand'), kn = at('leftLowerLeg'), an = at('leftFoot'), hd = at('head'), nk = at('neck'), eye = h.getRawBoneNode('leftEye') ? at('leftEye') : hd.clone().add(new THREE.Vector3(0.02, 0.06, 0.02));
  // 소매 끝, 다리 단면(가운데와 반지름), 머리 크기를 정점에서 잰다
  let sleeve = 0; each(mats.tops, x => { sleeve = Math.max(sleeve, Math.abs(x)) });
  const y0 = an.y - 0.02, dy = (at('leftUpperLeg').y - y0) / (CUTS - 1), box = Array.from({ length: CUTS }, () => [9, -9, 9, -9]);
  each(mats.bottoms, (x, y, z) => { const i = Math.round((y - y0) / dy); if (x < 0.002 || i < 0 || i >= CUTS) return; const b = box[i]; b[0] = Math.min(b[0], x); b[1] = Math.max(b[1], x); b[2] = Math.min(b[2], z); b[3] = Math.max(b[3], z) });
  const cuts = box.map(b => b[0] > 8 ? null : new THREE.Vector4((b[0] + b[1]) / 2, (b[2] + b[3]) / 2, (b[1] - b[0]) / 2, (b[3] - b[2]) / 2)); for (let i = CUTS - 2; i >= 0; i--) cuts[i] = cuts[i] || cuts[i + 1]; for (let i = 1; i < CUTS; i++) cuts[i] = cuts[i] || cuts[i - 1] || new THREE.Vector4(0.09, 0, 0.07, 0.07);
  for (let i = CUTS - 2; i >= 0; i--) if (cuts[i].z < cuts[i + 1].z * 0.8 || cuts[i].w < cuts[i + 1].w * 0.7) cuts[i] = cuts[i + 1];   // 바지 밑단 조각만 걸린 단면은 위 단면을 쓴다
  // 어느 쪽 다리에 붙은 정점인지(다리가 굵은 체형은 가운데 선을 넘는다)
  { const L = new Set(['leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'leftToes'].map(n => h.getRawBoneNode(n))), R = new Set(['rightUpperLeg', 'rightLowerLeg', 'rightFoot', 'rightToes'].map(n => h.getRawBoneNode(n)));
    vrm.scene.traverse(o => { if (!o.isSkinnedMesh || o.geometry.attributes.aLeg || ![].concat(o.material).some(m => mats.bottoms.includes(m) || mats.socks.includes(m))) return; const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight, px = o.geometry.attributes.position, a = new Float32Array(si.count);
      for (let i = 0; i < si.count; i++) { let w = 0; for (let k = 0; k < 4; k++) { const b = o.skeleton.bones[si.getComponent(i, k)]; w += (L.has(b) ? 1 : R.has(b) ? -1 : 0) * sw.getComponent(i, k) } a[i] = Math.abs(w) > 0.05 ? Math.sign(w) : Math.sign(px.getX(i)) || 1 } o.geometry.setAttribute('aLeg', new THREE.BufferAttribute(a, 1)) }) }
  let top = 0, chin = 9, front = -9; const pts = []; each(mats.skin, (x, y, z) => { if (y > hd.y - 0.09 && Math.abs(x) < 0.2) { pts.push([x, y, z]); top = Math.max(top, y) } });
  const face = []; vrm.scene.traverse(o => { if (o.isMesh && [].concat(o.material).some(m => /_Face_.*SKIN/i.test(m.name || ''))) face.push(...[].concat(o.material).filter(m => /_Face_.*SKIN/i.test(m.name || ''))) });
  each(face, (x, y, z) => { if (Math.abs(x) < 0.012 && z > eye.z - 0.005) { chin = Math.min(chin, y); front = Math.max(front, z) } }); if (chin > 8) chin = hd.y - 0.04;
  // 모자가 닿는 높이(눈썹 위)의 둘레. 귀는 그보다 낮아 섞이지 않는다
  const E = eye.y - chin, band = eye.y + E * 0.50, B = [9, -9, 9, -9]; for (const [x, y, z] of pts) if (Math.abs(y - band) < 0.022) { B[0] = Math.min(B[0], x); B[1] = Math.max(B[1], x); B[2] = Math.min(B[2], z); B[3] = Math.max(B[3], z) }
  const head = { o: hd, eye: eye.y - hd.y, chin: chin - hd.y, E, top: top - hd.y, rx: (B[1] - B[0]) / 2, rz: (B[3] - B[2]) / 2, cz: (B[3] + B[2]) / 2 - hd.z, front: front - hd.z, ex: Math.abs(eye.x) };
  const C = () => ({ value: new THREE.Color() }), N = v => ({ value: v }), sock = an.y + (kn.y - an.y) * 0.50;
  const U = { ...OUT, uPants: C(), uSlv: C(), uSlvA: N(0), uJersey: C(), uTrim: C(), uSock: C(), uPin: C(), uPinA: N(0), uCuff: C(), uCuffA: N(0), uStripe: C(), uStripeA: N(0), uHair: C(), uChin: C(), uBeard: N(0), uHairA: N(1), uBat: N(0), uLip: C(),
    uArm: N(new THREE.Vector4(ua.x, la.x, sleeve, ha.x)), uArmY: N(ua.y), uLeg: N(new THREE.Vector4(sock, y0, dy, an.y)), uCut: { value: cuts }, uNeck: N(nk.y), uCol: N(new THREE.Vector2(nk.y + 0.03, 0.28)),
    uHead: N(new THREE.Vector4(hd.z + head.cz, eye.y, chin, head.rx)), uHd2: N(new THREE.Vector4(head.rz, front, band, E)) };
  const COL = 'float nk=vB.y-uCol.x-uCol.y*min(vB.z,.03)+1.7*max(vB.z-.03,0.); if(abs(vB.x)<uArm.x*.75&&nk>0.) discard;\n';   // 셔츠 깃을 잘라 둥근 목 유니폼으로
  const DECL = 'varying vec3 vB;\nuniform vec3 uJersey,uPants,uSlv,uTrim,uSock,uPin,uCuff,uStripe,uHair,uChin,uLip; uniform float uSlvA,uPinA,uCuffA,uStripeA,uBeard,uHairA,uBat,uArmY,uNeck; uniform vec2 uCol; uniform vec4 uArm,uLeg,uHead,uHd2; uniform vec4 uCut[' + CUTS + '];\nvec4 legCut(float y){ float t=clamp((y-uLeg.y)/uLeg.z,0.,' + (CUTS - 1.001) + '); int i=int(t); return mix(uCut[i],uCut[i+1],fract(t)); }\n';
  // 양말: 무릎 아래 절반은 바지통을 종아리 굵기로 조이고 양말색으로 칠한다
  const VERT = 'vB = position;\n#ifdef SUIT_LEG\n { float k=1.-smoothstep(uLeg.x-.012,uLeg.x+.012,vB.y); vec4 c=legCut(vB.y); float s=aLeg, r=mix(.038,.052,smoothstep(uLeg.w,uLeg.x,vB.y)); vec2 o=vec2(s*c.x,c.y); transformed.xz=mix(transformed.xz,o+(transformed.xz-o)*min(vec2(1.),vec2(r,r*1.12)/c.zw),k); }\n#endif\n';
  const FRAG = `vec4 suit = vec4(0.); { float ax=abs(vB.x), aa=length(fwidth(vB))*.7+1e-5;
  #define LN(d,w) (1.-smoothstep((w)-aa,(w)+aa,(d)))
  #ifdef SUIT_TOP
    bool arm=ax>uArm.x+.03; float g=arm?atan(vB.y-uArmY,vB.z)*.055:atan(vB.x,vB.z)*.125;
    vec3 base=arm?mix(uJersey,uSlv,uSlvA):uJersey;
    suit=vec4(uPin,uPinA*.8*LN(abs(fract(g/.024)-.5)*.024,.0014));
    if(!arm&&vB.z>0.){ suit=mix(suit,vec4(uTrim,1.),LN(abs(vB.x-.004),.0055)); }
    if(ax<uArm.x*.75) suit=mix(suit,vec4(uTrim,1.),smoothstep(-.009-aa,-.009+aa,nk)*(1.-smoothstep(.025,.04,vB.z)));
    suit=mix(suit,vec4(uCuff,1.),uCuffA*smoothstep(uArm.z-.068-aa,uArm.z-.068+aa,ax));
  #endif
  #ifdef SUIT_LEG
    vec3 base=uPants; vec4 c=legCut(vB.y);
    if(ax>c.x) suit=vec4(uStripe,uStripeA*LN(abs(vB.z-c.y),.010));
    suit=mix(suit,vec4(uSock,1.),1.-smoothstep(uLeg.x-aa,uLeg.x+aa,vB.y));
  #endif
  #ifndef SUIT_SKIN
    suit=vec4(mix(base,suit.rgb,suit.a),1.);
  #endif
  #ifdef SUIT_SKIN
    float y=vB.y,E=uHd2.w; vec3 q=vec3(vB.x,y,vB.z-uHead.x);
    if(uBat>.5&&ax>uArm.x+.05){ float e=uArm.y+(uArm.w-uArm.y)*.14; suit=vec4(uTrim,1.-smoothstep(e-aa,e+aa,ax)); suit=mix(suit,vec4(.86,.86,.86,1.),smoothstep(uArm.w-.02-aa,uArm.w-.02+aa,ax)); }
    if(y<uLeg.x) suit=vec4(uSock,1.);
    if(ax<uArm.x*.95&&y>uHead.z-E*.35){
      float az=abs(atan(q.x,q.z)); bool ear=ax>uHead.w*1.03&&y<uHd2.z-E*.18;
      // 머리: 귀 뒤와 뒤통수, 귀 앞 구레나룻. 이마 쪽은 모자가 덮는다
      float line=mix(uHead.y-E*.55,uHead.y+E*.05,1.-smoothstep(1.7,2.2,az)); float hr=smoothstep(line-aa*2.,line+aa*2.,y)*smoothstep(1.62,1.66,az);
      hr=max(hr,smoothstep(1.30,1.36,az)*smoothstep(uHead.y-E*.12,uHead.y-E*.02,y)); hr=max(hr,smoothstep(uHd2.z+E*.06,uHd2.z+E*.12,y));
      if(!ear) suit=vec4(uHair,uHairA*hr);
      #ifdef SUIT_FACE
      if(uBeard>.5&&q.z>0.){
        float lipY=uHead.z+E*.36, t=smoothstep(E*.30,E*.95,ax), up=mix(lipY-E*.13,uHead.y-E*.10,t); if(uBeard>3.5&&uBeard<4.5) up=mix(lipY-E*.09,uHead.y-E*.02,smoothstep(E*.20,E*.80,ax));
        float soft=uBeard<2.5?E*.10:E*.035, jaw=1.-smoothstep(up-soft,up+soft,y), mus=(1.-smoothstep(E*.27,E*.33,ax))*smoothstep(lipY+E*.05,lipY+E*.09,y+ax*.25)*(1.-smoothstep(lipY+E*.18,lipY+E*.23,y+ax*.25));
        float b=uBeard<1.5?mus:uBeard>4.5?max(mus,(1.-smoothstep(E*.20,E*.26,ax))*(1.-smoothstep(lipY-E*.17,lipY-E*.12,y))):max(jaw,mus); if(!ear) suit=mix(suit,vec4(uChin,1.),b*(uBeard>1.5&&uBeard<2.5?.42:.88));
      }
      #endif
    }
  #endif
  }
  `;
  const patch = (list, tag) => { const def = tag.split(' ')[0], head0 = tag.split(' ').map(t => '#define ' + t + '\n').join(''); for (const m of list) {
    const old = m.onBeforeCompile, key = m.customProgramCacheKey; if (!m.uniforms || !old) continue;
    m.onBeforeCompile = (s, r) => { old.call(m, s, r); Object.assign(s.uniforms, U);
      s.vertexShader = head0 + (def === 'SUIT_LEG' ? 'attribute float aLeg;\n' : '') + s.vertexShader.replace('void main() {', DECL + 'void main() {').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT);
      if (def === 'SUIT_TOP') s.fragmentShader = s.fragmentShader.replace('void main() {', (m.isOutline ? DECL : '') + 'void main() {\n' + COL);
      if (!m.isOutline) s.fragmentShader = head0 + s.fragmentShader.replace('void main() {', DECL + 'void main() {').replace('// #include <color_fragment>', FRAG + (def === 'SUIT_SKIN' ? 'gCloth=suit; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.),suit.a);' : `{ float f=1.;
  #ifdef USE_MAP
    f=.35+.65*dot(sampledDiffuseColor.rgb,vec3(.333));
  #endif
    gCloth=vec4(suit.rgb*f,1.); diffuseColor.rgb=vec3(1.); }`)).replace('material.shadingShift = shadingShiftFactor;', 'material.shadeColor=mix(material.shadeColor,vec3(.6),suit.a); material.shadingShift = shadingShiftFactor;').replace('void postCorrection() {', CLOTH + 'void postCorrection() {').replace('#include <tonemapping_fragment>', CLOTH_END) };
    m.customProgramCacheKey = () => key.call(m) + '|' + tag; m.needsUpdate = true;
  } };
  patch(mats.tops, 'SUIT_TOP'); patch([...mats.bottoms, ...mats.socks], 'SUIT_LEG'); patch(mats.skin.filter(m => !face.includes(m)), 'SUIT_SKIN'); patch(face, 'SUIT_SKIN SUIT_FACE');
  return { head, mode: (v, gear) => { U.uBat.value = v; U.uSlvA.value = gear ? 1 : 0 }, set(u, look) {
    const c = (k, hex) => U[k].value.set(hex), L = look || {}, trim = u.trim || '#1d3557';
    c('uJersey', u.jersey || '#f4f1ea'); c('uPants', u.pants || '#eceae4'); c('uSlv', u.sleeve || trim); c('uTrim', trim); c('uSock', u.sock || trim); c('uHair', L.hair || '#211b17'); c('uChin', L.beard === 'stubble' && L.beardC || L.chin || L.hair || '#211b17');
    for (const [k, v] of [['uPin', u.kit2026 ? u.pin : null], ['uCuff', u.cuff], ['uStripe', u.sideStripe]]) { U[k + 'A'].value = v ? 1 : 0; if (v) c(k, v) }
    U.uBeard.value = BEARD[L.beard] || 0; U.uHairA.value = L.style === 'shaved' ? 0 : 1;
  } };
}

// ===== 천 색 =====
// 유니폼·모자 색은 2D와 같아야 한다. 조명에서는 밝기만 얻어 2D와 같은 폭의 명암으로 바꾸고, 색은 원래 값을 쓴다.
// PC는 화면 전체에 색보정과 ACES 톤매핑이 걸리므로 pc-three.js의 flatColor처럼 거꾸로 계산해 넣는다(모바일은 그대로 출력).
const OUT = { uOut: { value: new THREE.Vector4(1, 1, 1, 1) }, uFlat: { value: 0 } };   // 노출, 채도, 대비, 기준 밝기
export function setOutput({ exposure, sat, con, light, flat }) { OUT.uOut.value.set(exposure, sat, con, light); OUT.uFlat.value = flat ? 1 : 0 }
const CLOTH = `uniform vec4 uOut; uniform float uFlat; vec4 gCloth=vec4(0.); float gGloss=0.;
float acesInv(float y){ y=clamp(y,0.,.94); float a=1.-.983729*y,b=.0245786-.432951*y,k=-.000090537-.238081*y; return (-b+sqrt(max(0.,b*b-4.*a*k)))/(2.*a); }
vec3 clothOut(float light){
  float l=light/uOut.w, s=mix(.66,1.03,smoothstep(.30,1.,l)); vec3 c=gCloth.rgb*pow(s,2.2); c=mix(c,vec3(1.),gGloss*smoothstep(.95,1.7,l));
  if(uFlat>.5) return min(c,vec3(1.));
  c=inverse(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602))*min(c,vec3(.78));
  c=inverse(mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777))*vec3(acesInv(c.r),acesInv(c.g),acesInv(c.b))*.6/uOut.x;
  c=(c-.18)/uOut.z+.18; float g=dot(c,vec3(.2126,.7152,.0722)); return vec3(g)+(c-g)/uOut.y;
}
`;
const LUM = 'vec3(.2126,.7152,.0722)', CLOTH_END = `float gL=dot(gl_FragColor.rgb,${LUM});\n#include <tonemapping_fragment>\ngl_FragColor.rgb=mix(gl_FragColor.rgb,clothOut(gL),gCloth.a);\n`;
function clothMat(m, gloss) {   // 모자·헬멧·챙
  m.onBeforeCompile = s => { Object.assign(s.uniforms, OUT);
    s.fragmentShader = CLOTH + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\ngCloth=vec4(diffuseColor.rgb,1.); gGloss=${gloss ? '.75' : '0.'}; diffuseColor.rgb=vec3(1.);`).replace('#include <tonemapping_fragment>', CLOTH_END) };
  m.customProgramCacheKey = () => 'cloth' + (gloss ? 1 : 0); return m;
}

// ===== 장비 =====
// 머리 장비 좌표: 머리 뼈가 원점, 앞 = +z(VRM 0.x는 turn으로 돌림). 둘레는 paintSuit가 잰 두개골 크기를 따른다
function gridGeo(nu, nv, f, closeU) {   // f(u,v)→[x,y,z], 0..1 격자 곡면
  const P = [], T = [], I = [], row = nu + 1; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); P.push(p[0], p[1], p[2]); T.push(i / nu, j / nv) }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * row + i, b = a + 1, c = a + row, d = c + 1; I.push(a, b, d, a, d, c) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); g.computeVertexNormals();
  if (closeU) { const n = g.attributes.normal; for (let j = 0; j <= nv; j++) { const a = j * row, b = a + nu; v1.fromBufferAttribute(n, a).add(v2.fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, v1.x, v1.y, v1.z); n.setXYZ(b, v1.x, v1.y, v1.z) } }
  return g;
}
let seams = null;
function seamTex() {   // 모자: 여섯 조각 봉제선, 바람구멍, 테두리 박음질
  if (seams) return seams; const cv = document.createElement('canvas'); cv.width = 768; cv.height = 256; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 768, 256);
  for (let i = 0; i <= 6; i++) { const x = i * 128; g.fillStyle = 'rgba(0,0,0,.34)'; g.fillRect(x - 1.5, 0, 3, 256); g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x - 8, 0, 2, 256); g.fillRect(x + 6, 0, 2, 256); if (i < 6) { g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.ellipse(x + 64, 92, 4, 6, 0, 0, 7); g.fill() } }
  g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 236, 768, 2);
  seams = new THREE.CanvasTexture(cv); seams.colorSpace = THREE.SRGBColorSpace; seams.wrapS = THREE.RepeatWrapping; seams.anisotropy = 4; return seams;
}
const mixN = (a, b, t) => a + (b - a) * t, stepN = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k) };
function makeGear({ rx, rz, cz, eye, chin, E, top, front, ex, fz }) {
  const toon = (c, o) => new THREE.MeshToonMaterial({ color: c, side: THREE.DoubleSide, ...o }), turn = fz > 0 ? 0 : Math.PI;
  const capMat = clothMat(toon(0x1d2a4a, { map: seamTex() })), brimMat = clothMat(toon(0x1d2a4a)), underMat = clothMat(toon(0x1d2a4a)), helmetMat = clothMat(new THREE.MeshPhongMaterial({ color: 0x1d2a4a, specular: 0x55585e, shininess: 70, side: THREE.DoubleSide }), true), pad = new THREE.MeshToonMaterial({ color: 0x2f4256 }), hairMat = toon(0x1c1613), specMat = toon(0x20242a);
  const shadow = o => { o.traverse(m => { if (m.isMesh) m.castShadow = true }); o.visible = false; return o }, TAU = Math.PI * 2, D = Math.PI / 180;
  const add = (g, geo, mat) => { const m = new THREE.Mesh(geo, mat); g.add(m); return m };
  // 둥근 껍데기: az 0이 앞. rim(az) 높이에서 꼭대기까지, 허리(eq) 아래로는 살짝 오므린다
  const shellAt = (S, az, y) => { const k = y > S.eq ? Math.pow(Math.max(0, 1 - Math.pow((y - S.eq) / (S.top - S.eq), S.n)), 1 / S.n) : 1 - 0.9 * Math.pow((S.eq - y) / E, 2) * 0.35, c = Math.cos(az), f = c > 0 ? 1 + S.front * c * c * Math.min(1, Math.max(0, (y - S.eq) / (S.top - S.eq)) * 2.2) * (1 - Math.max(0, (y - S.eq) / (S.top - S.eq))) : 1; return [Math.sin(az) * S.rx * k, y, S.cz + c * S.rz * k * f] };
  const shell = S => gridGeo(48, 15, (u, v) => { const az = u * TAU, r = S.rim(az); if (v === 0) { const p = shellAt(S, az, r); return [p[0] * 0.95, r + 0.001, S.cz + (p[2] - S.cz) * 0.95] } const w = (v * 15 - 1) / 14; return shellAt(S, az, r + (S.top - r) * Math.sin(w * Math.PI / 2)) }, true);
  // 챙: 껍데기 앞 테두리에서 앞으로 뻗고 양옆이 아래로 휜다. 위아래 두 겹에 가장자리를 둘렀다
  const visor = (S, half, len, bend, drop) => { const at = (u, t, th) => { const s = u * 2 - 1, az = s * half * D, r = S.rim(az), p = shellAt(S, az, r + 0.002), e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), 2.6)), 0.75) * len * t; return [p[0] * (1 + 0.06 * t * (1 - Math.abs(s))), p[1] - bend * s * s * Math.min(1, e / len * 1.8) - drop * t * t - th, p[2] + e - 0.004 * (1 - t)] };
    const g = new THREE.Group(), T = 0.0035; add(g, gridGeo(28, 6, (u, v) => at(u, v, 0)), brimMat); add(g, gridGeo(28, 6, (u, v) => at(u, v, T)), underMat); add(g, gridGeo(28, 1, (u, v) => at(u, 1, T * v)), brimMat); return g };
  const brow = eye + E * 0.46;
  // 모자: 이마 앞이 서 있는 야구모자. 뒤로 갈수록 조금 내려간다
  const cs = { rx: rx * 1.13, rz: rz * 1.11, cz, top: top + E * 0.13, eq: brow + E * 0.08, n: 2.2, front: 0.10, rim: az => brow - E * 0.06 - E * 0.16 * (1 - Math.cos(az)) / 2 };
  const cap = new THREE.Group(); add(cap, shell(cs), capMat); cap.add(visor(cs, 72, E * 0.66, E * 0.13, E * 0.10));
  { const b = add(cap, new THREE.SphereGeometry(0.0075, 10, 6), brimMat); b.scale.y = 0.6; b.position.set(0, cs.top, cz) }
  // 헬멧: 더 크고 매끈한 껍데기. 귀덮개는 투수 쪽 귀 하나(주자도 같다), 포수는 없다
  const helmet = new THREE.Group(), shells = {}, base = az => brow - E * 0.02 - E * 0.42 * stepN(1.75, 2.5, Math.abs(az)), wrap = az => az > Math.PI ? az - TAU : az;
  const hs = (sd) => ({ rx: rx * 1.23, rz: rz * 1.20, cz: cz - 0.003, top: top + E * 0.24, eq: brow - E * 0.05, n: 2.15, front: 0.03, rim: a => { const az = wrap(a); return base(az) - (sd ? E * 0.80 * stepN(0.98, 1.28, az * sd) * (1 - stepN(1.95, 2.45, az * sd)) : 0) } });
  for (const [k, sd] of [['none', 0], ['left', 1], ['right', -1]]) {
    const g = shells[k] = new THREE.Group(), S = hs(sd); add(g, shell(S), helmetMat); helmet.add(g);
    if (sd) { const y = eye - E * 0.02, p = shellAt(S, sd * 1.58, y), q = add(g, new THREE.CircleGeometry(E * 0.115, 16), toon(0x0d0f12)); q.position.set(p[0] + sd * 0.0015, p[1], p[2]); q.rotation.y = sd * Math.PI / 2 }
    for (const [a, w] of [[0.35, 1], [-0.35, 1]]) { const p = shellAt(S, a, S.top - E * 0.16), v = add(g, new THREE.SphereGeometry(0.006, 8, 6), toon(0x0d0f12)); v.position.set(p[0], p[1], p[2]); v.scale.set(0.7 * w, 0.35, 1.3) }
  }
  const helmBrim = visor(hs(0), 62, E * 0.40, E * 0.10, E * 0.06); helmBrim.traverse(m => { if (m.isMesh) m.material = helmetMat }); helmet.add(helmBrim);
  // 모자 밖으로 내려오는 뒷머리(중간·긴 머리·곱슬)
  const drape = new THREE.Group(), dl = new THREE.Group(), dc = new THREE.Group();
  const fall = (len, w) => gridGeo(20, 9, (u, v) => { const az = Math.PI + (u - 0.5) * w, y = eye + E * 0.22 - v * len, k = 1.05 + 0.03 * Math.sin(v * 3) - 0.10 * v * v, e = Math.sin(u * 28) * 0.0022 * v; return [Math.sin(az) * rx * k * (1 - 0.22 * v), y - 0.012 * Math.abs(Math.sin(u * 17)) * (v > 0.95 ? 1 : 0), cz + Math.cos(az) * (rz * k + e) - 0.010 * v] });
  add(drape, fall(E * 1.35, 2.7), hairMat); add(dl, fall(E * 2.15, 2.4), hairMat);
  for (let i = 0; i < 26; i++) { const u = i / 25 - 0.5, r = i % 3, az = Math.PI + u * 2.7, m = add(dc, new THREE.SphereGeometry(E * (0.15 + 0.03 * (i % 2)), 8, 6), hairMat); m.position.set(Math.sin(az) * rx * 1.04, eye - E * (0.15 + 0.33 * r), cz + Math.cos(az) * rz * 1.02) }
  drape.add(dl, dc); drape.userData.long = dl; drape.userData.curly = dc;
  // 안경: 테 두 개, 코걸이, 다리
  const specs = new THREE.Group(), gx = Math.max(ex * 1.55, rx * 0.40), gz = front - E * 0.02;
  for (const s of [-1, 1]) { const t = add(specs, new THREE.TorusGeometry(E * 0.24, 0.0022, 6, 24), specMat); t.position.set(s * gx, eye, gz - 0.012); t.scale.set(1.18, 0.88, 1); t.rotation.y = s * 0.28;
    const a = new THREE.Vector3(s * (gx + E * 0.27), eye + E * 0.05, gz - 0.022), b = new THREE.Vector3(s * rx * 1.04, eye + E * 0.05, cz + 0.004), l = add(specs, new THREE.CylinderGeometry(0.002, 0.002, a.distanceTo(b), 5), specMat); l.position.copy(a).lerp(b, 0.5); l.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()) }
  { const l = add(specs, new THREE.CylinderGeometry(0.002, 0.002, gx * 2 - E * 0.52, 5), specMat); l.rotation.z = Math.PI / 2; l.position.set(0, eye + E * 0.03, gz - 0.004) }
  // 포수 마스크: 얼굴 앞 반원통(창살 무늬, 사이는 비침)
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const g = cv.getContext('2d'); g.strokeStyle = '#151a20'; g.lineWidth = 16;
  for (const y of [8, 38, 66, 94, 120]) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke() } for (const x of [8, 46, 82, 120]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 128); g.stroke() }
  const grid = new THREE.CanvasTexture(cv); grid.colorSpace = THREE.SRGBColorSpace; grid.generateMipmaps = false; grid.minFilter = THREE.LinearFilter;   // 멀리서도 창살이 사라지지 않게
  const mask = new THREE.Group(), cage = add(mask, new THREE.CylinderGeometry(1, 0.9, 1, 18, 1, true, -Math.PI * 0.42, Math.PI * 0.84), new THREE.MeshBasicMaterial({ map: grid, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }));
  cage.scale.set(rx * 1.2, brow - chin + E * 0.25, rz * 1.3); cage.position.set(0, (brow + chin) / 2 - E * 0.05, cz);
  for (const m of [cap, helmet, drape, specs, mask]) { const inner = m.children.slice(), w = new THREE.Group(); w.rotation.y = turn; w.add(...inner); m.add(w) }
  // 가슴 보호대: 앞쪽 반구를 납작하게
  const chest = new THREE.Group(), armor = new THREE.Group(); chest.add(armor); armor.rotation.y=turn;
  const plate=add(armor,new THREE.SphereGeometry(1,32,24,0,Math.PI,0,Math.PI),pad); plate.scale.set(.17,.25,.07);
  const seam=toon(0x303841); for(let i=0;i<5;i++){const y=.16-i*.075,w=.145-(i>2?(i-2)*.013:0), panel=add(armor,new THREE.SphereGeometry(1,24,12),i%2?seam:pad);panel.position.set(0,y,.025);panel.scale.set(w,.035,.047);}
  for(const sign of [-1,1]){const shoulder=add(armor,new THREE.SphereGeometry(1,16,10),pad);shoulder.position.set(sign*.145,.145,.005);shoulder.scale.set(.065,.09,.045);const strap=add(armor,new THREE.BoxGeometry(.027,.18,.013),seam);strap.position.set(sign*.11,.10,-.018);strap.rotation.z=sign*.17;}
  // 정강이 보호대: 앞이 둥근 통과 무릎 덮개(길이는 붙일 때 맞춤)
  const shin = {}; for (const sn of ['left', 'right']) { const gS = new THREE.Group(), tube = add(gS, new THREE.CylinderGeometry(0.072, 0.06, 1, 12), pad), kc = add(gS, new THREE.SphereGeometry(0.075, 12, 8), pad); kc.position.y = 0.5; kc.scale.set(1, 0.9, 0.8); gS.userData.tube = tube; gS.userData.kc = kc; shin[sn] = shadow(gS) }
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.042, 28, 1, true), toon(0x16181c)); shadow(belt);
  const hidden = o => { shadow(o); return o };
  return { belt, hairMat, capMat, brimMat, underMat, helmetMat, specMat, cap: hidden(cap), helmet: hidden(helmet), shell: shells, helmBrim, mask: hidden(mask), drape: hidden(drape), specs: hidden(specs), chest: hidden(chest), shin };
}

// 글러브: T 자세 기준(손가락 바깥 x, 손바닥 아래 -y, 엄지 앞 +z)으로 만들어 손 뼈에 붙인다.
// 손가락 네 개와 엄지가 손바닥 쪽으로 휘고, 사이를 안쪽 가죽과 그물(웹)이 잇는다. 색은 2D 글러브와 같다
const GLOVE_MAT = new THREE.MeshStandardMaterial({ color: 0xb8783c, roughness: 0.55, side: THREE.DoubleSide }), GLOVE_IN = new THREE.MeshStandardMaterial({ color: 0x6e4522, roughness: 0.8, side: THREE.DoubleSide }), LACE = new THREE.MeshToonMaterial({ color: 0xc99a5c });
function makeGlove(d) {
  const g = new THREE.Group(), field = new THREE.Group(), mitt = new THREE.Group(), P = (x, y, z) => new THREE.Vector3(d * x, y, z);
  const put = (to, geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; to.add(m); return m };
  const el = (to, x, y, z, a, b, c, mat = GLOVE_MAT, r = 0) => { const m = put(to, new THREE.SphereGeometry(1, 16, 12), mat); m.position.copy(P(x, y, z)); m.scale.set(a, b, c); m.rotation.y = d * r; return m };
  // 굵기가 변하는 납작한 손가락
  const stall = (to, c, r0, r1, flat) => { const n = 12, F = [], up = new THREE.Vector3(0, 1, 0); for (let i = 0; i <= n; i++) { const t = i / n, p = c.getPoint(t), tg = c.getTangent(t), s = new THREE.Vector3().crossVectors(tg, up).normalize(), u = new THREE.Vector3().crossVectors(s, tg); F.push([p, s, u, mixN(r0, r1, t) * (t > 0.8 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.8) / 0.2, 2))) : 1)]) }
    put(to, gridGeo(12, n, (a, v) => { const [p, s, u, r] = F[Math.round(v * n)], w = a * Math.PI * 2; return [p.x + s.x * Math.cos(w) * r + u.x * Math.sin(w) * r * flat, p.y + s.y * Math.cos(w) * r + u.y * Math.sin(w) * r * flat, p.z + s.z * Math.cos(w) * r + u.z * Math.sin(w) * r * flat] }, true), GLOVE_MAT) };
  const Q = (a, b, c) => new THREE.QuadraticBezierCurve3(P(...a), P(...b), P(...c));
  const fing = [Q([0.045, 0.006, -0.052], [0.155, 0.022, -0.088], [0.205, -0.078, -0.076]), Q([0.055, 0.010, -0.026], [0.178, 0.030, -0.044], [0.236, -0.074, -0.036]), Q([0.055, 0.012, 0.002], [0.188, 0.032, 0.002], [0.248, -0.070, 0.008]), Q([0.055, 0.010, 0.030], [0.178, 0.028, 0.048], [0.236, -0.068, 0.054])], thumb = Q([0.015, 0.000, 0.046], [0.085, 0.004, 0.124], [0.172, -0.086, 0.120]);
  fing.forEach((c, i) => stall(field, c, 0.0235, 0.0185, 0.95)); stall(field, thumb, 0.031, 0.021, 0.95);
  el(field, 0.046, 0.004, -0.004, 0.062, 0.034, 0.064); el(field, 0.030, -0.016, 0.044, 0.040, 0.024, 0.026); el(field, 0.034, -0.014, -0.050, 0.040, 0.022, 0.020);
  // 안쪽: 새끼손가락에서 엄지까지 이어지는 오목한 가죽
  const rail = [...fing, thumb], inAt = (u, v) => { const k = u * 4, i = Math.min(3, Math.floor(k)), f = k - i, a = rail[i].getPoint(v * 0.94), b = rail[i + 1].getPoint(v * 0.94), p = a.lerp(b, f), sag = Math.sin(u * Math.PI) * Math.sin(Math.min(1, v * 1.05) * Math.PI) * 0.016; return [p.x, p.y - 0.0165 + sag * (i === 3 ? 0.4 : 1), p.z] };
  put(field, gridGeo(20, 10, inAt), GLOVE_IN);
  // 그물: 검지와 엄지 사이 가죽띠
  const strip = (a, b, w, mat = GLOVE_MAT) => put(field, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([a, a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, -0.004, 0)), b]), 8, w, 6), mat);
  for (const t of [0.60, 0.72, 0.84, 0.96]) strip(fing[3].getPoint(t), thumb.getPoint(Math.min(1, t)), t > 0.9 ? 0.0085 : 0.0052);
  for (const f of [0.33, 0.66]) strip(fing[3].getPoint(0.58).lerp(thumb.getPoint(0.58), f), fing[3].getPoint(0.96).lerp(thumb.getPoint(0.96), f), 0.0052);
  for (let i = 0; i < 3; i++) { const a = fing[i].getPoint(0.82), b = fing[i + 1].getPoint(0.82); a.y += 0.010; b.y += 0.010; strip(a, b, 0.0024, LACE) }
  // 손목 쪽: 끈과 도톰한 테두리
  const cuffG = put(field, new THREE.TorusGeometry(0.036, 0.0095, 8, 20), GLOVE_MAT); cuffG.position.copy(P(0.002, 0, -0.002)); cuffG.rotation.y = Math.PI / 2; cuffG.scale.set(1.35, 0.85, 1.5);
  const strap = put(field, new THREE.TorusGeometry(0.038, 0.0045, 6, 20), LACE); strap.position.copy(P(0.024, 0.002, -0.002)); strap.rotation.y = Math.PI / 2; strap.scale.set(1.42, 0.74, 1.6);
  // 포수 미트: 둥근 테두리와 움푹한 가운데
  el(mitt, 0.10, 0.004, 0.012, 0.118, 0.034, 0.112); const rim = put(mitt, new THREE.TorusGeometry(0.092, 0.024, 10, 26), GLOVE_MAT); rim.position.copy(P(0.105, -0.014, 0.012)); rim.rotation.x = Math.PI / 2; rim.scale.set(1.08, 1, 1);
  el(mitt, 0.105, -0.022, 0.012, 0.080, 0.014, 0.076, GLOVE_IN); el(mitt, 0.115, -0.014, 0.112, 0.060, 0.026, 0.026, GLOVE_MAT, -0.5);
  g.add(field, mitt); g.userData.field = field; g.userData.mitt = mitt; g.visible = false; return g;
}

function tint(I, u, look) {
  const L = look || {}, key = [u.jersey, u.pants, u.cap, u.trim, u.sock, u.brim, u.cuff, u.sideStripe, u.sleeve, u.kit2026 && u.pin, L.skin, L.hair, L.beard, L.beardC, L.chin, L.style, L.glasses].join('|'); if (key === I.tint) return; I.tint = key;
  const set = (list, hex) => { if (!hex) return; const c = new THREE.Color(hex).multiplyScalar(0.86); for (const m of list) { if (m.color) m.color.copy(c); if (m.shadeColorFactor) m.shadeColorFactor.copy(c).multiplyScalar(0.62) } };
  // 피부: 모델 그림의 평균 살색을 빼고 선수 피부색을 넣는다. 구장 조명이 밝아 0.6배로 낮춰야 2D와 비슷하게 보인다
  const skin = new THREE.Color(L.skin || '#e2ae88'), k = new THREE.Color(skin.r / 0.95, skin.g / 0.80, skin.b / 0.70).multiplyScalar(0.6);
  for (const m of I.mats.skin) { if (m.color && m.userData.base) m.color.copy(m.userData.base).multiply(k); if (m.shadeColorFactor) m.shadeColorFactor.copy(skin).multiplyScalar(0.40) }
  set(I.mats.tops, u.jersey); set(I.mats.bottoms, u.pants); set(I.mats.socks, u.pants || '#e8e8e8');
  const G = I.gear, cc = u.cap || u.trim || '#1d2a4a', bc = u.brim || cc; G.capMat.color.set(cc); G.helmetMat.color.set(cc); G.brimMat.color.set(bc); G.underMat.color.set(bc).multiplyScalar(0.55); G.hairMat.color.set(L.hair || '#211b17'); if (L.glasses) G.specMat.color.set(L.glasses);
  I.suit.set(u, look);
}

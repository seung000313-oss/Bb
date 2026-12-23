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
let maxNear = 4;       // 가까운 선수 몇 명까지 VRM으로 그릴지(투수·타자·포수 + 1)
const NEAR_M = 34;        // 카메라에서 이 거리(m) 안의 선수만 VRM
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
  slim: { leg: 0.95, arm: 1.05, torso: 1.05, shoulder: 0.05, pelvis: 0.012, head: 0.96, hand: 1.08 },
  normal: { leg: 0.94, arm: 1.03, torso: 1.06, shoulder: 0.042, pelvis: 0.015, head: 0.94, hand: 1.12 },
  sturdy: { leg: 0.93, arm: 1.08, torso: 1.06, shoulder: 0.052, pelvis: 0.019, head: 0.93, hand: 1.14 },
  heavy: { leg: 0.92, arm: 1.0, torso: 1.04, shoulder: 0.045, pelvis: 0.024, head: 0.85, hand: 1.08 },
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

const okName = n => typeof n === 'string' && /^(lite\/)?[\w-]+\.vrm$/i.test(n);
let lite = false; export const setLite = v => { lite = !!v; maxNear = lite ? 3 : 4 };   // 모바일: 투수·타자·포수와 아주 가까운 선수만 모델로, 외곽선 없이
export function boot(scene) {
  if (state !== 'idle') return;
  sceneRef = scene; state = 'loading';
  fetch(new URL('players.json?v=10', BASE)).then(r => r.ok ? r.json() : null).then(async c => {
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
    for (const [name, m] of Object.entries(c.motions || {})) loadMotion(name, m).catch(e => console.warn('[3D] 동작 불러오기 실패', name, e));
  }).catch(e => { console.warn('[3D] 선수 모델 불러오기 실패, 기본 선수로 그립니다', e); state = 'none' });
}
const haveKind = k => bufs[k] ? k : (FALLBACK[k] || []).find(x => bufs[x]) || KINDS.find(x => bufs[x]);

async function makeInst(kind) {
  const loader = new GLTFLoader(); loader.register(p => new VRMLoaderPlugin(p));
  const gltf = await loader.parseAsync(bufs[kind].slice(0), BASE.href);
  const vrm = gltf.userData.vrm; if (!vrm || !vrm.humanoid) return null;
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  if (VRMUtils.combineSkeletons) VRMUtils.combineSkeletons(gltf.scene);
  VRMUtils.rotateVRM0(vrm);                       // VRM 0.x는 -Z를 보고 있어 +Z로 돌린다
  vrm.scene.traverse(o => { if (o.isMesh) { o.castShadow = !lite; o.frustumCulled = false; if (lite) for (const m of [].concat(o.material)) if (m.isOutline) m.visible = false } });
  const root = new THREE.Group(); root.add(vrm.scene); root.visible = false; sceneRef.add(root);
  // 유니폼 재질 분류(VRoid 기본 이름: ..._Tops_..., ..._Bottoms_..., ..._Shoes_...)
  const mats = { tops: [], bottoms: [], shoes: [], socks: [], skin: [], hair: [] };
  vrm.scene.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material)) { const n = (m.name || '').toLowerCase(); const k = /tops|shirt|jersey|uniform/.test(n) ? 'tops' : /onepiece.*cloth_02/.test(n) ? 'socks' : /bottoms|pants|onepiece/.test(n) ? 'bottoms' : /shoes/.test(n) ? 'shoes' : /_skin/.test(n) ? 'skin' : /hair/.test(n) ? 'hair' : null; if (k && !mats[k].includes(m)) { mats[k].push(m); m.userData.base = m.color ? m.color.clone() : null } } });
  // 신발: 야구화(검정·흰 줄·징) 그림으로, 발목 체크무늬 단은 무늬 없는 양말색으로, 머리카락은 모자 아래로 숨긴다
  const cl = cleatTex(); for (const m of mats.shoes) { m.map = cl; if ('shadeMultiplyTexture' in m) m.shadeMultiplyTexture = cl; if (m.color) m.color.set(0xffffff); m.needsUpdate = true }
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
  const gear = makeGear({ hx, hz, fz, back });
  if (headB) {
    // 모자·헬멧: 두개골보다 조금 크게, 꼭대기가 머리에 닿게(띄우지 않음)
    const cy = skullTop + 0.012 - hx * 1.12 * 0.92, hc = new THREE.Vector3(hw.x, cy, hcz);
    pin(headB, gear.cap, hc, q0.clone()); pin(headB, gear.helmet, hc, q0.clone()); pin(headB, gear.mask, hc, q0.clone());
  }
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
  const glove = {}; for (const sn of ['left', 'right']) { const g = glove[sn] = makeGlove(sn === 'left' ? 1 : -1), hd = h.getRawBoneNode(sn + 'Hand'); if (hd) pin(hd, g, hd.getWorldPosition(new THREE.Vector3()), q0.clone()) }
  const bat = new THREE.Mesh(BAT_GEO, new THREE.MeshToonMaterial({ color: 0xb98447 })); bat.visible = false; bat.castShadow = true; sceneRef.add(bat);
  const I = { kind, vrm, root, mats, rest, q0, q0i, headY, footY, toeY, restHips, key: '', mixer: new THREE.AnimationMixer(vrm.scene), action: null, plate, cap: gear.cap, gear, glove, bat, tint: '', seen: -1, bulkKey: '', bulk: [] };
  hookBulk(I);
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
  data[name] = { d, info: { mark: +m.mark || (d.marks && d.marks.right) || 0.5, start: +m.start || 0, end: m.end != null ? +m.end : 1, hipsH: +m.hipsH || 0, loop: !!m.loop } };
}
const data = {};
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
      tracks.push(new THREE.QuaternionKeyframeTrack(node.name + '.quaternion', t.t, v));
    }
    if (t.p && t.pt && bone === 'hips') {
      const v = t.p.map((x, i) => { let y = x * scale; if (i % 3 === 1) y += 0; if (mirror && i % 3 === 0) y = -y; if (v0 && i % 3 !== 1) y = -y; return y });
      tracks.push(new THREE.VectorKeyframeTrack(node.name + '.position', t.pt, v));
    }
  }
  return cache[key] = { clip: new THREE.AnimationClip(key, src.d.duration, tracks), info: src.info };
}
// ctx.motion: { name, seg: 'rel'(공 놓기·맞히기 기준 초) | 'pre'(시작~공 놓기·맞히기) | 'post'(그 뒤~끝) | 'loop'(반복, t는 바퀴 수) | 'clock'(반복, t는 초), t, mirror }
function clipTime(c, m) {
  const { mark, start, end } = c.info, dur = c.clip.duration, t = +m.t || 0, cl = x => Math.max(0, Math.min(1, x)), fr = x => x - Math.floor(x);
  const r = m.seg === 'rel' ? Math.max(start, Math.min(end, mark + t / dur)) : m.seg === 'pre' ? start + cl(t) * (mark - start) : m.seg === 'post' ? mark + cl(t) * (end - mark)
    : m.seg === 'loop' ? start + fr(t) * (end - start) : m.seg === 'clock' ? start + fr(t / (dur * (end - start))) * (end - start) : start + cl(t) * (end - start);
  return r * dur;
}
export const motions = () => Object.keys(data);

export function beginFrame() { others = 0; frame++ }
export function endFrame() {
  const now = performance.now() / 1000, dt = last ? Math.min(0.1, now - last) : 0; last = now;
  for (const k of KINDS) for (const I of pools[k]) { if (I.seen !== frame) { I.root.visible = false; I.bat.visible = false; I.prev = null } else I.vrm.update(dt) }
}
function grab(kind, key) {
  const got = haveKind(kind); if (!got) return null;
  const free = pools[got].filter(i => i.seen !== frame), I = free.find(i => i.key === key) || free.find(i => i.seen !== frame - 1) || free[0];   // 같은 선수는 같은 모델을 이어 쓴다(동작 이어 붙이기)
  if (I) { if (I.key !== key) { I.key = key; I.prev = null; I.fade = null } return I }
  const total = KINDS.reduce((n, k) => n + pools[k].length, 0);
  if (!pending[got] && total < maxNear * 2 && pools[got].length < maxNear) { pending[got] = true; makeInst(got).then(i => { if (i) pools[got].push(i) }).finally(() => { pending[got] = false }) }
  // 이 체형을 불러오는 동안은 쉬고 있는 다른 체형으로 그린다
  for (const k of [...(FALLBACK[got] || []), ...KINDS]) { const o = pools[k].find(i => i.seen < frame - 1); if (o) { o.key = key; o.prev = null; o.fade = null; return o } }
  return null;
}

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
  // 투수·타자·포수는 늘 모델로 그린다. 나머지는 자리(모바일 1명·PC 2명)가 남을 때만(먼 선수부터 그려서, 안 그러면 내야수가 타자 자리를 차지한다)
  const main = /^(bat|pitch|C)$/.test(ctx.pose || ctx.key || '');
  if (state !== 'ready' || ctx.dist > (lite && !main ? 18 : NEAR_M) || !main && others >= maxNear - 2) return false;
  const J = ctx.J, s1 = J.shB || J.shT, s2 = J.shF || J.shG; if (!s1 || !s2 || !J.hip || !J.head) return false;
  const kind = pickKind(ctx.who), I = grab(kind, ctx.key || ctx.pose || ''); if (!I) return false;
  if (!main) others++; I.seen = frame;
  setBulk(I, bulkOf(kind, I.kind));
  const P0 = ctx.P, h = I.vrm.humanoid, nb = n => h.getNormalizedBoneNode(n);
  // 2D 관절 → 3D: 인게임 근접 메시와 같은 깊이(G·F 쪽 팔다리가 카메라 쪽)
  const DT = J.shB ? DEPTH_BAT : DEPTH;   // 타자(B·F 관절)는 옆으로 선 몸: 뒤쪽 어깨·다리가 포수(카메라) 쪽
  const P = (q, extra) => { if (!q) return P0(q); let z = 0; for (const k in J) if (J[k] === q) { z = DT[k] || 0; break } return P0(q, -z * ctx.scale + (extra || 0)) };
  I.root.visible = true;
  tint(I, ctx.u || {}, (ctx.o && ctx.o.look) || null);
  { const G = I.gear, catcher = !!(ctx.o && ctx.o.mitt), batter = ctx.pose === 'bat', Lb = batter && (ctx.o && ctx.o.facing) < 0;
    G.cap.visible = !catcher && !batter; G.helmet.visible = catcher || batter; G.mask.visible = catcher; G.chest.visible = catcher; G.shin.left.visible = G.shin.right.visible = catcher;
    G.brim.visible = batter; G.flap.left.visible = batter && !Lb; G.flap.right.visible = batter && Lb;
    G.helmetMat.color.copy(G.capMat.color) }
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
  const clip = ctx.motion && clipFor(I, ctx.motion.name, !!ctx.motion.mirror);
  if (clip) {   // 동작 자료: 발 위치에 세우고 보는 방향만 맞춘 뒤 게임이 정한 시점의 자세를 쓴다
    I.root.position.copy(ctx.base); const yaw = Math.atan2(want.x, want.z); I.root.quaternion.setFromAxisAngle(v1.set(0, 1, 0), yaw);
    if (!I.action || I.action.getClip() !== clip.clip) { I.mixer.stopAllAction(); I.action = I.mixer.clipAction(clip.clip); I.action.play(); I.raw = null }
    // 믹서는 값이 그대로면 뼈에 다시 쓰지 않는다. 직전 프레임의 보정(이어 붙이기·IK)이 남지 않게 자료 자세를 먼저 되돌린다
    const NB = bonesOf(I), hipsB = nb('hips'); if (I.raw) { NB.forEach((b, i) => b.quaternion.copy(I.raw.q[i])); hipsB.position.copy(I.raw.p) }
    I.action.time = clipTime(clip, ctx.motion); I.mixer.update(0);
    I.raw = I.raw || { q: NB.map(() => new THREE.Quaternion()), p: new THREE.Vector3() }; NB.forEach((b, i) => I.raw.q[i].copy(b.quaternion)); I.raw.p.copy(hipsB.position);
    I.root.updateMatrixWorld(true);
    crossfade(I, ctx.motion);
    if (ctx.motion.name === 'pitch') pitchArm(I, ctx.motion, want, !!ctx.motion.mirror);
    ground(I, sc, /^(pitch|bat|swing)/.test(ctx.motion.name));
    // 글러브(던지지 않는 손)·배트(오른손잡이 기준 오른손, 왼손잡이는 왼손; 주먹의 엄지 쪽으로 뻗음)
    const L = !!ctx.motion.mirror, gl = ctx.o && (ctx.o.mitt || ctx.motion.glove);
    I.glove.left.visible = !!gl && !L; I.glove.right.visible = !!gl && L;
    I.bat.visible = false;
    if (ctx.motion.bat) {
      // 동작 자료에는 배트가 없다. 배트 방향은 위 손(주먹의 엄지 쪽)이 정하고, 아래 손은 손잡이를 쥐도록 팔을 다시 맞춘다
      const top = L ? 'left' : 'right', bot = L ? 'right' : 'left', dir = new THREE.Vector3(0, 0, 1).applyQuaternion(nb(top + 'Hand').getWorldQuaternion(q1)).normalize();
      curl(I, top, 1, true, L);
      const g = gripPt(I, top), T = g.clone().addScaledVector(dir, -0.085 * sc), Rs = I.vrm.scene.getWorldQuaternion(new THREE.Quaternion());
      const cf = chestFwd(I), pole = nb(bot + 'LowerArm').getWorldPosition(new THREE.Vector3()), tw = T.clone().add(nb(bot + 'Hand').getWorldPosition(new THREE.Vector3())).sub(gripPt(I, bot));
      for (let it = 0; it < 3; it++) { ik2(I, bot, tw, pole, cf, Rs); fist(I, bot, dir, L); tw.add(T).sub(gripPt(I, bot)) }
      I.bat.position.copy(g).addScaledVector(dir, -0.15 * sc); I.bat.scale.setScalar(ctx.scale / 1.85); I.bat.quaternion.setFromUnitVectors(v1.set(0, 1, 0), dir); I.bat.visible = true;
    }
  } else {
    if (I.action) { I.mixer.stopAllAction(); I.action = null; I.raw = I.prev = I.fade = null; h.resetNormalizedPose() }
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
      let [l, r] = arms; if (P(l[0]).distanceTo(lsh) > P(r[0]).distanceTo(lsh)) [l, r] = [r, l];
      for (const [arm, sn] of [[l, 'left'], [r, 'right']]) if (arm[1] && arm[2]) { tgt[sn] = [P(arm[2]), P(arm[1])]; if (arm[3] === 'glove' && !ctx.runSid) gloveHand = sn }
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
    // 다리: 무릎이 옆(왼쪽) 방향으로 더 나간 쪽이 왼다리
    const legs = [[J.knB || J.knT, J.ftB || J.ftT], [J.knF || J.knG, J.ftF || J.ftG]].filter(l => l[0] && l[1]);
    if (legs.length === 2 && P(legs[0][0]).dot(side) < P(legs[1][0]).dot(side)) legs.reverse();
    legs.forEach(([kn, ft], i) => { const sn = i === 0 ? 'left' : 'right', K = P(kn), F = P(ft); hinge(I, sn + 'UpperLeg', sn + 'LowerLeg', K.clone().sub(hip), F.clone().sub(K), v1.set(0, 0, -1), v2.copy(fwd).negate(), Rs) });
    for (const sn of ['left', 'right']) { const f = nb(sn + 'Foot'); if (f) setWorldQ(f, q3.setFromAxisAngle(v1.set(0, 1, 0), Math.atan2(fwd.x, fwd.z) + (sn === 'left' ? 0.25 : -0.25)).multiply(I.q0)) }
    if (J.neck) aim(I, 'neck', P(J.head).sub(P(J.neck)));
    if (J.shB) { const hd = nb('head'); if (hd) { I.root.updateMatrixWorld(true); const yaw = Math.atan2(ctx.camD.x, ctx.camD.z); setWorldQ(hd, q3.setFromAxisAngle(v1.set(0, 1, 0), yaw).multiply(q2.setFromAxisAngle(v2.set(1, 0, 0), 0.12)).multiply(I.q0)) } }   // 타자 고개는 투수 쪽
    // 발이 땅 밑으로 들어가면 들어 올린다
    I.root.updateMatrixWorld(true);
    let low = Infinity; for (const sn of ['leftFoot', 'rightFoot']) { const f = nb(sn); if (f) low = Math.min(low, f.getWorldPosition(v1).y) }
    if (low < 0.07) { I.root.position.y += 0.07 - low; I.root.updateMatrixWorld(true) }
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
  // 등번호
  if (ctx.plate) { I.plate.material.map = ctx.plate; I.plate.material.needsUpdate = I.plate.userData.tex !== ctx.plate; I.plate.userData.tex = ctx.plate; I.plate.visible = true } else I.plate.visible = false;
  return true;
}

// 동작이 바뀌거나 시점이 건너뛰면 직전 자세에서 0.3초 동안 이어 붙인다
const FADE = 0.3;
const bonesOf = I => I.bones || (I.bones = Object.keys(I.vrm.humanoid.humanBones).map(n => I.vrm.humanoid.getNormalizedBoneNode(n)).filter(Boolean));
function crossfade(I, m) {
  const h = I.vrm.humanoid, now = performance.now() / 1000, N = bonesOf(I), hips = h.getNormalizedBoneNode('hips');
  const jump = m.seg === 'rel' && I.lastM && I.lastM.seg === 'rel' && (m.t < I.lastM.t - 0.2 || m.t > I.lastM.t + 0.6 && !/^swing/.test(m.name));   // 스윙은 0.07초 만에 맞히므로 느린 기기에서 크게 건너뛰어도 섞지 않는다
  if (I.prev && I.lastM && (I.lastM.name !== m.name || jump)) I.fade = { from: I.prev, at: now };
  if (/^swing/.test(m.name) && m.t > -0.25) I.fade = null;
  I.lastM = { name: m.name, seg: m.seg, t: m.t };
  if (I.fade) {
    const k = Math.min(1, (now - I.fade.at) / FADE), w = k * k * (3 - 2 * k);
    if (k >= 1) I.fade = null;
    else { N.forEach((b, i) => { q1.copy(I.fade.from.q[i]); b.quaternion.copy(q1.slerp(b.quaternion, w)) }); hips.position.lerpVectors(I.fade.from.p, v1.copy(hips.position), w); I.root.updateMatrixWorld(true) }
  }
  const P = I.prev && (!I.fade || I.prev !== I.fade.from) ? I.prev : { q: N.map(() => new THREE.Quaternion()), p: new THREE.Vector3() };
  N.forEach((b, i) => P.q[i].copy(b.quaternion)); P.p.copy(hips.position); I.prev = P;
}
// 신발 바닥을 땅에 맞춘다. stick이면 뜬 발도 내리고, 아니면(주루) 묻힌 발만 올린다
function ground(I, sc, stick) {
  const h = I.vrm.humanoid; let d = Infinity;
  for (const s of ['left', 'right']) for (const [n, r] of [['Foot', I.footY], ['Toes', I.toeY]]) { const b = h.getNormalizedBoneNode(s + n); if (b) d = Math.min(d, b.getWorldPosition(v1).y - r * sc) }
  if (Number.isFinite(d) && (stick || d < 0)) { I.root.position.y -= d; I.root.updateMatrixWorld(true) }
}
// 투구 보정: 세트 자세에서는 두 손을 가슴 앞에 모으고, 스리쿼터·사이드암·언더핸드는 공을 놓는 구간에서 몸통과 팔을 던지는 손 쪽으로 눕힌다(자료는 오버핸드 하나뿐)
const SLOT = { over: [0, 0], three: [6, 16], side: [20, 32], under: [48, 44] };
function chestFwd(I) {
  const h = I.vrm.humanoid, a = h.getNormalizedBoneNode('leftUpperArm').getWorldPosition(new THREE.Vector3()), b = h.getNormalizedBoneNode('rightUpperArm').getWorldPosition(new THREE.Vector3());
  return a.sub(b).setY(0).normalize().cross(v1.set(0, 1, 0)).normalize();
}
const ramp = (x, a, b) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k) };
function pitchArm(I, m, fwd, L) {
  const h = I.vrm.humanoid, nb = n => h.getNormalizedBoneNode(n), t = +m.t || 0, thr = L ? 'left' : 'right', glv = L ? 'right' : 'left';
  const set = 1 - ramp(t, -0.62, -0.36);
  if (set > 0) {
    const c = (nb('upperChest') || nb('chest')).getWorldPosition(new THREE.Vector3()), a = nb('leftUpperArm').getWorldPosition(new THREE.Vector3()), b = nb('rightUpperArm').getWorldPosition(new THREE.Vector3());
    const chestF = chestFwd(I), Rs = I.vrm.scene.getWorldQuaternion(new THREE.Quaternion());
    c.addScaledVector(chestF, 0.25).y -= 0.1;
    for (const [sn, dy] of [[glv, 0.02], [thr, -0.02]]) {
      const H = nb(sn + 'Hand').getWorldPosition(new THREE.Vector3()), S = sn === 'left' ? a : b, T = c.clone().addScaledVector(S.clone().sub(sn === 'left' ? b : a).normalize(), 0.05); T.y += dy;
      const pole = S.clone().addScaledVector(S.clone().sub(sn === 'left' ? b : a).normalize(), 0.18); pole.y -= 0.35;
      ik2(I, sn, H.lerp(T, set), pole.lerp(nb(sn + 'LowerArm').getWorldPosition(new THREE.Vector3()), 1 - set), chestF, Rs);
    }
  }
  const [lean, drop] = SLOT[m.arm] || SLOT.over, w0 = ramp(t, -0.34, -0.08), w = w0 * (1 - ramp(t, 0.1, 0.42)), wa = w0 * (1 - ramp(t, -0.01, 0.1));
  if (!lean && !drop || w <= 0) return;
  const ax = fwd.clone().setY(0).normalize(), sgn = L ? -1 : 1, turn = (n, deg, w) => { const b = nb(n); if (!b) return; b.getWorldQuaternion(q2); setWorldQ(b, q3.setFromAxisAngle(ax, sgn * deg * w * Math.PI / 180).multiply(q2)) };
  turn('spine', lean * 0.5, w); turn('chest', lean * 0.5, w); turn('neck', -lean * 0.8, w); turn(thr + 'UpperArm', drop, wa);
}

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
  const pp = pole.clone().sub(S); pp.addScaledVector(u, -pp.dot(u)); if (pp.lengthSq() < 1e-8) pp.set(0, -1, 0).addScaledVector(u, -u.y); pp.normalize();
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
// 장비: 모자·헬멧(귀덮개)·포수 마스크·가슴 보호대·정강이 보호대. 머리 장비는 머리 중심 기준 모델 좌표(앞 = fz)
function makeGear({ hx, hz, fz }) {
  const capMat = new THREE.MeshToonMaterial({ color: 0x1d2a4a }), helmetMat = new THREE.MeshToonMaterial({ color: 0x1d2a4a }), pad = new THREE.MeshToonMaterial({ color: 0x2f4256 }), dark = new THREE.MeshToonMaterial({ color: 0x15191d });
  const rx = hx * 1.12, rz = hz * 1.1, ry = rx * 0.92, turn = fz > 0 ? 0 : Math.PI;
  const shadow = o => { o.traverse(m => { if (m.isMesh) m.castShadow = true }); o.visible = false; return o };
  const dome = (mat, k, cut) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * cut), mat); m.scale.set(rx * k, ry * k, rz * k); return m };
  const brimOf = (mat, len) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.008, 20, 1, false, -Math.PI / 2, Math.PI), mat); m.scale.set(rx * 0.95, 1, rz * len); m.position.set(0, -ry * 0.15, rz * 0.55); m.rotation.x = 0.12; return m };
  const cap = new THREE.Group(); cap.add(dome(capMat, 1, 0.57), brimOf(capMat, 0.95)); cap.rotation.y = turn;
  const helmet = new THREE.Group(), brim = brimOf(helmetMat, 0.6); brim.position.y = -ry * 0.25; helmet.add(dome(helmetMat, 1.12, 0.62), brim);
  const flap = {}; for (const [sn, sx] of [['left', 1], ['right', -1]]) { const f = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10, 0, Math.PI, 0, Math.PI), helmetMat); f.scale.set(0.02, ry * 0.5, rz * 0.62); f.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2; f.position.set(sx * rx * 1.02, -ry * 0.62, rz * 0.12); helmet.add(f); flap[sn] = f }
  helmet.rotation.y = turn;
  // 포수 마스크: 얼굴 앞 반원통(창살 무늬, 사이는 비침)과 테두리
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const g = cv.getContext('2d'); g.strokeStyle = '#151a20'; g.lineWidth = 16;
  for (const y of [8, 38, 66, 94, 120]) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke() } for (const x of [8, 46, 82, 120]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 128); g.stroke() }
  const grid = new THREE.CanvasTexture(cv); grid.colorSpace = THREE.SRGBColorSpace; grid.generateMipmaps = false; grid.minFilter = THREE.LinearFilter;   // 멀리서도 창살이 사라지지 않게
  const mask = new THREE.Group();
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(1, 0.9, 1, 18, 1, true, -Math.PI * 0.42, Math.PI * 0.84), new THREE.MeshBasicMaterial({ map: grid, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }));
  cage.scale.set(rx * 1.12, ry * 1.55, rz * 1.18); cage.position.y = -ry * 0.55; mask.add(cage);
  mask.rotation.y = turn;
  // 가슴 보호대: 앞쪽 반구를 납작하게
  const chest = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14, 0, Math.PI, 0, Math.PI), pad); chest.scale.set(0.17, 0.25, 0.07); chest.rotation.y = fz > 0 ? 0 : Math.PI;
  // 정강이 보호대: 앞이 둥근 통과 무릎 덮개(길이는 붙일 때 맞춤)
  const shin = {}; for (const sn of ['left', 'right']) { const gS = new THREE.Group(); const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.06, 1, 12), pad); gS.add(tube); const kc = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), pad); kc.position.y = 0.5; kc.scale.set(1, 0.9, 0.8); gS.add(kc); gS.userData.tube = tube; gS.userData.kc = kc; shin[sn] = shadow(gS) }
  // 모자·헬멧 아래로 보이는 옆·뒷머리(모델 머리카락은 모자를 뚫어서 숨긴다)
  const hairMat = new THREE.MeshToonMaterial({ color: 0x1c1613, side: THREE.DoubleSide });
  for (const g of [cap, helmet]) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 8, Math.PI * 0.92, Math.PI * 1.16, Math.PI * 0.45, Math.PI * 0.25), hairMat); m.scale.set(rx * 0.97, ry * 1.12, rz * 0.98); g.add(m) }
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.042, 28, 1, true), new THREE.MeshToonMaterial({ color: 0x16181c, side: THREE.DoubleSide })); shadow(belt);
  return { belt, hairMat, cap: shadow(cap), helmet: shadow(helmet), brim, flap, mask: shadow(mask), chest: shadow(chest), shin, capMat, helmetMat };
}

// 글러브: T 자세 기준(손가락 바깥 x, 손바닥 아래 -y, 엄지 앞 +z)으로 만들어 손 뼈에 붙인다
const GLOVE_MAT = new THREE.MeshToonMaterial({ color: 0x7a4722 }), GLOVE_IN = new THREE.MeshToonMaterial({ color: 0x55300f });
function makeGlove(d) {
  const g = new THREE.Group(), el = (x, y, z, a, b, c, r = 0, mat = GLOVE_MAT) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), mat); m.position.set(d * x, y, z); m.scale.set(a, b, c); m.rotation.y = d * r; m.castShadow = true; g.add(m) };
  el(0.075, 0, 0, 0.085, 0.045, 0.078); el(0.085, -0.03, 0.005, 0.062, 0.022, 0.056, 0, GLOVE_IN);
  for (let i = 0; i < 4; i++) el(0.165 - Math.abs(i - 1.2) * 0.008, -0.012, 0.035 - i * 0.032, 0.066, 0.026, 0.021, -(0.2 - i * 0.14));
  el(0.095, -0.012, 0.088, 0.066, 0.027, 0.025, -0.62); el(0.148, -0.016, 0.075, 0.042, 0.014, 0.036, -0.5, GLOVE_IN);
  g.visible = false; return g;
}

function tint(I, u, look) {
  const key = [u.jersey, u.pants, u.cap || u.trim, look && look.skin, look && look.hair].join('|'); if (key === I.tint) return; I.tint = key;
  const set = (list, hex) => { if (!hex) return; const c = new THREE.Color(hex); for (const m of list) { if (m.color) m.color.copy(c); if (m.shadeColorFactor) m.shadeColorFactor.copy(c).multiplyScalar(0.62) } };
  // 피부·머리: 모델 텍스처 색에 선수 외형 색 비율을 곱한다(기본 피부 #f0c79c 기준)
  const ratio = (list, hex, ref) => { if (!hex) return; const c = new THREE.Color(hex), r0 = new THREE.Color(ref); const k = new THREE.Color(Math.min(1.15, c.r / r0.r), Math.min(1.15, c.g / r0.g), Math.min(1.15, c.b / r0.b));
    for (const m of list) if (m.color && m.userData.base) m.color.copy(m.userData.base).multiply(k) };
  set(I.mats.tops, u.jersey); set(I.mats.bottoms, u.pants); 
  ratio(I.mats.skin, look && look.skin, '#f0c79c'); if (look && look.hair) I.gear.hairMat.color.set(look.hair); if (look && look.skin) for (const m of I.mats.skin) if (m.shadeColorFactor) m.shadeColorFactor.set(look.skin).multiplyScalar(0.72);
  const cc = u.cap || u.trim || '#1d2a4a'; I.gear.capMat.color.set(cc);
  for (const m of I.mats.socks) if (m.color) { m.color.set(u.pants || '#e8e8e8').multiplyScalar(0.8); if (m.shadeColorFactor) m.shadeColorFactor.copy(m.color).multiplyScalar(0.6) }
}

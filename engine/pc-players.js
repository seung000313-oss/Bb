// 시그니처 나인 PC판 3D 엔진 — 선수 모델(VRM) 불러오기·포즈·동작(Mixamo FBX)
// 사용: engine/models/players.json의 models에 체형별 VRM 파일 이름(slim·normal·sturdy·heavy)을 적으면 켜진다. 파일이 하나도 없으면 기본 선수(도형 조합)를 그린다.
// 체형: 선수키우기와 같은 buildBand(0 마름·1 보통·2 건장·3 뚱뚱)로 모델을 고르고(pickKind), 없는 체형은 가까운 모델에 뼈 굵기 보정(bulk)을 더해 대신 그린다.
// 키: 게임이 쓰는 heightBand 배율(drawRig와 같은 값)로 모델 전체 크기를 맞춘다.
// 포즈: 게임이 계산한 2D 관절 점(drawRig의 J)을 3D 점으로 옮긴 뒤, 각 뼈가 다음 관절을 향하도록 돌린다(동작 파일이 없을 때).
// 동작: players.json motions에 Mixamo FBX를 적으면 three-vrm 예제(MIT)와 같은 방식으로 VRM 뼈대에 옮겨 쓴다. Blender 작업은 필요 없다.
// 주의: VRM 파일을 받기 전이라 이 파일의 VRM 경로는 아직 실제 모델로 확인하지 못했다.
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from './vendor/three-vrm.module.min.js';

const BASE = new URL('./models/', import.meta.url);
const MAX_NEAR = 4;       // 가까운 선수 몇 명까지 VRM으로 그릴지(투수·타자·포수 + 1)
const NEAR_M = 34;        // 카메라에서 이 거리(m) 안의 선수만 VRM
const KINDS = ['normal', 'slim', 'sturdy', 'heavy'];   // buildBand 0 마름=slim, 1 보통=normal, 2 건장=sturdy, 3 뚱뚱=heavy
let state = 'idle', sceneRef = null, cfg = null, frame = 0, used = 0, last = 0, motionSrc = null;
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
const BULK_CHILD = { upperArm: 'LowerArm', lowerArm: 'Hand', upperLeg: 'LowerLeg', lowerLeg: 'Foot', spine: 'chest', chest: 'upperChest', upperChest: 'neck' };
function bulkOf(kind, got) {
  const out = {}, add = t => { for (const [k, v] of Object.entries(t || {})) out[k] = (out[k] || 1) * v };
  add(cfg && cfg.bulk && cfg.bulk[kind]); if (got !== kind) add(SUB[kind] && SUB[kind][got]);
  for (const k of Object.keys(out)) out[k] = Math.max(0.8, Math.min(1.35, +out[k] || 1));
  return out;
}

const CHAIN = [['leftUpperArm', 'leftLowerArm'], ['leftLowerArm', 'leftHand'], ['rightUpperArm', 'rightLowerArm'], ['rightLowerArm', 'rightHand'],
  ['leftUpperLeg', 'leftLowerLeg'], ['leftLowerLeg', 'leftFoot'], ['rightUpperLeg', 'rightLowerLeg'], ['rightLowerLeg', 'rightFoot'], ['neck', 'head']];
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), m4 = new THREE.Matrix4();

export const status = () => state;

const okName = n => typeof n === 'string' && /^[\w.-]+\.vrm$/i.test(n);
export function boot(scene) {
  if (state !== 'idle') return;
  sceneRef = scene; state = 'loading';
  fetch(new URL('players.json', BASE)).then(r => r.ok ? r.json() : null).then(async c => {
    const models = c && (c.models || (c.model ? { normal: c.model } : null));
    const list = models ? KINDS.filter(k => models[k] != null) : [];
    if (!list.length) { state = 'none'; return }
    if (list.some(k => !okName(models[k]))) { console.warn('[3D] players.json models 이름이 올바르지 않습니다'); state = 'none'; return }
    cfg = { ...c, models };
    await Promise.all(list.map(async k => { const r = await fetch(new URL(models[k], BASE)); if (r.ok) bufs[k] = await r.arrayBuffer() }));
    const firstKind = KINDS.find(k => bufs[k]); if (!firstKind) { state = 'none'; return }
    const first = await makeInst(firstKind); if (!first) { state = 'none'; return }
    pools[firstKind].push(first); motionSrc = first.vrm; state = 'ready';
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
  vrm.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false } });
  const root = new THREE.Group(); root.add(vrm.scene); root.visible = false; sceneRef.add(root);
  // 유니폼 재질 분류(VRoid 기본 이름: ..._Tops_..., ..._Bottoms_..., ..._Shoes_...)
  const mats = { tops: [], bottoms: [], shoes: [], skin: [], hair: [] };
  vrm.scene.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material)) { const n = (m.name || '').toLowerCase(); const k = /tops|shirt|jersey|uniform/.test(n) ? 'tops' : /bottoms|pants|onepiece/.test(n) ? 'bottoms' : /shoes/.test(n) ? 'shoes' : /_skin/.test(n) ? 'skin' : /hair/.test(n) ? 'hair' : null; if (k && !mats[k].includes(m)) { mats[k].push(m); m.userData.base = m.color ? m.color.clone() : null } } });
  const h = vrm.humanoid, nb = n => h.getNormalizedBoneNode(n);
  vrm.update(0); vrm.scene.updateMatrixWorld(true);
  const wpos = n => { const b = nb(n); return b ? b.getWorldPosition(new THREE.Vector3()) : null };
  const rest = {}; for (const [a, b] of CHAIN) { const pa = wpos(a), pb = wpos(b); if (pa && pb) rest[a] = pb.sub(pa).normalize() }
  const q0 = vrm.scene.getWorldQuaternion(new THREE.Quaternion()), q0i = q0.clone().invert();
  const headY = (wpos('head') || new THREE.Vector3(0, 1.4, 0)).y + 0.1;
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
  { const from = cw.clone().add(new THREE.Vector3(0, 0.02, back * 1)); ray.set(from, new THREE.Vector3(0, 0, -back)); const hit = ray.intersectObjects(solid, false)[0]; if (hit) backD = Math.max(0.06, Math.min(0.3, 1 - hit.distance)) + 0.012 }
  // 뼈의 원래 축이 모델마다 달라, 월드 기준 위치·방향을 정한 뒤 뼈 좌표로 옮겨 붙인다
  const pin = (bone, obj, wp, wq) => { bone.add(obj); bone.updateMatrixWorld(true); obj.position.copy(bone.worldToLocal(wp.clone())); obj.quaternion.copy(bone.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wq)) };
  plate.visible = false; if (chest) pin(chest, plate, cw.clone().add(new THREE.Vector3(0, 0.02, backD * back)), q0.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), back < 0 ? Math.PI : 0)));
  // 모자(헬멧): 머리 위 표면을 광선으로 찾아 반구와 챙을 씌운다
  const headB = h.getRawBoneNode('head'), hw = headB ? headB.getWorldPosition(new THREE.Vector3()) : null;
  const cap = new THREE.Group(); cap.visible = false;
  if (headB) {
    ray.set(hw.clone().add(new THREE.Vector3(0, 1, 0)), new THREE.Vector3(0, -1, 0)); const hit = ray.intersectObjects(faceOnly.length ? faceOnly : solid, false)[0];
    const top = hit ? hit.point.y - hw.y : 0.2, r = Math.max(0.095, Math.min(0.135, top * 0.62)), fz = -back;
    const capMat = new THREE.MeshToonMaterial({ color: 0x1d2a4a });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), capMat); dome.scale.set(1.04, 0.95, 1.1);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r * 0.95, 0.008, 22, 1, false, 0, Math.PI), capMat); brim.rotation.y = fz > 0 ? -Math.PI / 2 : Math.PI / 2; brim.position.set(0, 0.002, fz * r * 0.55);
    dome.castShadow = brim.castShadow = true; cap.add(dome, brim); cap.userData.mat = capMat;
    pin(headB, cap, hw.clone().add(new THREE.Vector3(0, top - r * 0.82, fz * 0.006)), q0.clone());
  }
  const glove = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: 0x5a3417, roughness: 0.8 })); glove.visible = false; glove.castShadow = true; root.add(glove);
  const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.018, 0.84, 10), new THREE.MeshStandardMaterial({ color: 0xc99a5a, roughness: 0.5 })); bat.visible = false; bat.castShadow = true; sceneRef.add(bat);
  const I = { kind, vrm, root, mats, rest, q0, q0i, headY, mixer: new THREE.AnimationMixer(vrm.scene), action: null, plate, cap, glove, bat, tint: '', seen: -1, bulkKey: '', bulk: [] };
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
    const names = /^(upper|lower)(Arm|Leg)$/.test(part) ? ['left' + part[0].toUpperCase() + part.slice(1), 'right' + part[0].toUpperCase() + part.slice(1)] : [part];
    for (const n of names) {
      const bone = raw(n), cn = BULK_CHILD[part], child = cn && raw(/^[A-Z]/.test(cn) ? n.replace(/(Upper|Lower)(Arm|Leg)$/, '') + cn : cn) || (cn === 'upperChest' ? raw('neck') : null);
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
  data[name] = { d, info: { mark: +m.mark || (d.marks && d.marks.right) || 0.5, start: +m.start || 0, end: m.end != null ? +m.end : 1, loop: !!m.loop } };
}
const data = {};
function clipFor(I, name, mirror) {
  const key = name + (mirror ? '_L' : ''), cache = I.clips || (I.clips = {}); if (cache[key]) return cache[key];
  const src = data[name]; if (!src) return null;
  const vrm = I.vrm, h = vrm.humanoid, v0 = vrm.meta && vrm.meta.metaVersion === '0', tracks = [];
  const hipsN = h.getNormalizedBoneNode('hips'); if (!hipsN) return null;
  const restHipsY = h.normalizedRestPose && h.normalizedRestPose.hips && h.normalizedRestPose.hips.position ? h.normalizedRestPose.hips.position[1] : hipsN.position.y;
  const scale = restHipsY / src.d.hipsH;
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
// ctx.motion: { name, seg: 'pre'(시작~공 놓기·맞히기) | 'post'(그 뒤~끝) | 'loop'(반복, t는 바퀴 수) | 'clock'(반복, t는 초), t, mirror }
function clipTime(c, m) {
  const { mark, start, end } = c.info, dur = c.clip.duration, t = +m.t || 0, cl = x => Math.max(0, Math.min(1, x)), fr = x => x - Math.floor(x);
  const r = m.seg === 'pre' ? start + cl(t) * (mark - start) : m.seg === 'post' ? mark + cl(t) * (end - mark)
    : m.seg === 'loop' ? start + fr(t) * (end - start) : m.seg === 'clock' ? start + fr(t / (dur * (end - start))) * (end - start) : start + cl(t) * (end - start);
  return r * dur;
}
export const motions = () => Object.keys(data);

export function beginFrame() { used = 0; frame++ }
export function endFrame() {
  const now = performance.now() / 1000, dt = last ? Math.min(0.1, now - last) : 0; last = now;
  for (const k of KINDS) for (const I of pools[k]) { if (I.seen !== frame) { I.root.visible = false; I.bat.visible = false; I.glove.visible = false } else I.vrm.update(dt) }
}
function grab(kind) {
  const got = haveKind(kind); if (!got) return null;
  const I = pools[got].find(i => i.seen !== frame);
  if (I) return I;
  const total = KINDS.reduce((n, k) => n + pools[k].length, 0);
  if (!pending[got] && total < MAX_NEAR * 2 && pools[got].length < MAX_NEAR) { pending[got] = true; makeInst(got).then(i => { if (i) pools[got].push(i) }).finally(() => { pending[got] = false }) }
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
  if (state !== 'ready' || ctx.dist > NEAR_M || used >= MAX_NEAR) return false;
  const J = ctx.J, s1 = J.shB || J.shT, s2 = J.shF || J.shG; if (!s1 || !s2 || !J.hip || !J.head) return false;
  const kind = pickKind(ctx.who), I = grab(kind); if (!I) return false;
  used++; I.seen = frame;
  setBulk(I, bulkOf(kind, I.kind));
  const P = ctx.P, h = I.vrm.humanoid, nb = n => h.getNormalizedBoneNode(n);
  I.root.visible = true;
  tint(I, ctx.u || {}, (ctx.o && ctx.o.look) || null); I.cap.visible = true;
  const sc = ctx.scale / I.headY; I.root.scale.setScalar(sc); I.root.quaternion.identity();
  // 몸통 방향: 위 = 엉덩이→어깨 중간, 옆 = 어깨선, 앞 = 둘의 외적(선수가 보는 쪽으로 맞춤)
  const hip = P(J.hip), A = P(s1), B = P(s2), mid = A.clone().add(B).multiplyScalar(0.5);
  const up = mid.clone().sub(hip).normalize(), side = B.clone().sub(A); side.addScaledVector(up, -side.dot(up)); if (side.lengthSq() < 1e-6) side.copy(ctx.camR); side.normalize();
  const fwd = new THREE.Vector3().crossVectors(side, up), want = ctx.fwd || v3.copy(ctx.camD).negate();
  if (fwd.dot(want) < 0) { side.negate(); fwd.negate() }
  const upO = new THREE.Vector3().crossVectors(fwd, side);
  const qBody = new THREE.Quaternion().setFromRotationMatrix(m4.makeBasis(side, upO, fwd));
  const clip = ctx.motion && clipFor(I, ctx.motion.name, !!ctx.motion.mirror);
  if (clip) {   // 동작 자료: 발 위치에 세우고 보는 방향만 맞춘 뒤 게임이 정한 시점의 자세를 쓴다
    I.root.position.copy(ctx.base); const yaw = Math.atan2(want.x, want.z); I.root.quaternion.setFromAxisAngle(v1.set(0, 1, 0), yaw);
    if (!I.action || I.action.getClip() !== clip.clip) { I.mixer.stopAllAction(); I.action = I.mixer.clipAction(clip.clip); I.action.play() }
    I.action.time = clipTime(clip, ctx.motion); I.mixer.update(0);
    I.root.updateMatrixWorld(true);
    { let low = Infinity; for (const sn of ['leftFoot', 'rightFoot']) { const f = nb(sn); if (f) low = Math.min(low, f.getWorldPosition(v1).y) }   // 발이 땅에 묻히지 않게
      if (low < 0.06) { I.root.position.y += 0.06 - low; I.root.updateMatrixWorld(true) } }
    // 글러브(던지지 않는 손)·배트(오른손잡이 기준 오른손, 왼손잡이는 왼손; 주먹의 엄지 쪽으로 뻗음)
    const L = !!ctx.motion.mirror, gl = ctx.o && (ctx.o.mitt || ctx.motion.glove);
    I.glove.visible = !!gl;
    if (gl) { const hn = nb(L ? 'rightHand' : 'leftHand'); I.root.worldToLocal(hn.getWorldPosition(v1)); I.glove.position.copy(v1); I.glove.scale.set(0.07, 0.085, 0.05).divideScalar(sc) }
    I.bat.visible = false;
    if (ctx.motion.bat) {
      const top = nb(L ? 'leftHand' : 'rightHand'), bot = nb(L ? 'rightHand' : 'leftHand');
      const pt = top.getWorldPosition(new THREE.Vector3()), pb = bot.getWorldPosition(new THREE.Vector3()), grip = pt.clone().add(pb).multiplyScalar(0.5);
      top.getWorldQuaternion(q1); const dir = v2.set(0, 0, L ? -1 : 1).applyQuaternion(q1).normalize();
      I.bat.position.copy(grip).addScaledVector(dir, 0.3 * 1.85 - 0.05); I.bat.quaternion.setFromUnitVectors(v1.set(0, 1, 0), dir); I.bat.visible = true;
    }
  } else {
    if (I.action) { I.mixer.stopAllAction(); I.action = null; h.resetNormalizedPose() }
    // 엉덩이를 관절 점에 맞춘다
    I.root.position.set(0, 0, 0); I.root.updateMatrixWorld(true);
    const hb = nb('hips'); hb.position.copy(h.normalizedRestPose.hips ? v1.fromArray(h.normalizedRestPose.hips.position) : hb.position);
    I.root.updateMatrixWorld(true);
    const hw = hb.getWorldPosition(v2); I.root.position.copy(hip).sub(hw); I.root.updateMatrixWorld(true);
    setWorldQ(hb, q3.copy(qBody).multiply(I.q0));
    for (const n of ['spine', 'chest', 'upperChest', 'neck', 'head']) { const b = nb(n); if (b) b.quaternion.identity() }
    I.root.updateMatrixWorld(true);
    // 팔: 어깨 점이 가까운 쪽 VRM 팔에 붙인다
    const arms = [];
    if (J.shB) arms.push([J.shB, J.elB, J.ha]); if (J.shF) arms.push([J.shF, J.elF, J.ha]);
    if (!J.shB && !J.shF) { arms.push([J.shG, J.elG, J.haG, 'glove']); arms.push([J.shT, J.elT, J.haT]) }
    const lsh = (nb('leftUpperArm') || hb).getWorldPosition(new THREE.Vector3());
    const a0 = arms[0], a1 = arms[1]; let left = a0, right = a1;
    if (a0 && a1 && P(a0[0]).distanceTo(lsh) > P(a1[0]).distanceTo(lsh)) { left = a1; right = a0 }
    let gloveHand = null;
    for (const [arm, sideName] of [[left, 'left'], [right, 'right']]) {
      if (!arm || !arm[0] || !arm[1] || !arm[2]) continue;
      const S0 = P(arm[0]), E = P(arm[1]), H = P(arm[2]);
      aim(I, sideName + 'UpperArm', E.clone().sub(S0)); aim(I, sideName + 'LowerArm', H.clone().sub(E));
      if (arm[3] === 'glove' || (ctx.o && ctx.o.mitt && sideName === 'left')) gloveHand = sideName;
    }
    // 다리: 무릎이 옆(왼쪽) 방향으로 더 나간 쪽이 왼다리
    const legs = [[J.knB || J.knT, J.ftB || J.ftT], [J.knF || J.knG, J.ftF || J.ftG]].filter(l => l[0] && l[1]);
    if (legs.length === 2 && P(legs[0][0]).dot(side) < P(legs[1][0]).dot(side)) legs.reverse();
    legs.forEach(([kn, ft], i) => { const sn = i === 0 ? 'left' : 'right', K = P(kn), F = P(ft); aim(I, sn + 'UpperLeg', K.clone().sub(hip)); aim(I, sn + 'LowerLeg', F.clone().sub(K)) });
    for (const sn of ['left', 'right']) { const f = nb(sn + 'Foot'); if (f) setWorldQ(f, q3.setFromAxisAngle(v1.set(0, 1, 0), Math.atan2(fwd.x, fwd.z)).multiply(I.q0)) }
    if (J.neck) aim(I, 'neck', P(J.head).sub(P(J.neck)));
    // 발이 땅 밑으로 들어가면 들어 올린다
    I.root.updateMatrixWorld(true);
    let low = Infinity; for (const sn of ['leftFoot', 'rightFoot']) { const f = nb(sn); if (f) low = Math.min(low, f.getWorldPosition(v1).y) }
    if (low < 0.07) { I.root.position.y += 0.07 - low; I.root.updateMatrixWorld(true) }
    // 글러브·배트(세계 좌표에 따로 둔다)
    I.glove.visible = !!gloveHand;
    if (gloveHand) { const hn = nb(gloveHand + 'Hand'); I.root.worldToLocal(hn.getWorldPosition(v1)); I.glove.position.copy(v1); I.glove.scale.set(0.07, 0.085, 0.05).divideScalar(sc) }
    I.bat.visible = false;
    if (J.bat != null && ctx.o && ctx.o.bat && J.ha) {
      const H = P(J.ha, -0.04), dir = new THREE.Vector3().addScaledVector(ctx.camR, Math.cos(J.bat) * (ctx.o.facing || 1)); dir.y = Math.sin(J.bat); dir.normalize();
      I.bat.position.copy(H).addScaledVector(dir, 0.3 * 1.85); I.bat.quaternion.setFromUnitVectors(v1.set(0, 1, 0), dir); I.bat.visible = true;
    }
  }
  // 등번호
  if (ctx.plate) { I.plate.material.map = ctx.plate; I.plate.material.needsUpdate = I.plate.userData.tex !== ctx.plate; I.plate.userData.tex = ctx.plate; I.plate.visible = true } else I.plate.visible = false;
  return true;
}

function tint(I, u, look) {
  const key = [u.jersey, u.pants, u.cap || u.trim, look && look.skin, look && look.hair].join('|'); if (key === I.tint) return; I.tint = key;
  const set = (list, hex) => { if (!hex) return; const c = new THREE.Color(hex); for (const m of list) { if (m.color) m.color.copy(c); if (m.shadeColorFactor) m.shadeColorFactor.copy(c).multiplyScalar(0.62) } };
  // 피부·머리: 모델 텍스처 색에 선수 외형 색 비율을 곱한다(기본 피부 #f0c79c 기준)
  const ratio = (list, hex, ref) => { if (!hex) return; const c = new THREE.Color(hex), r0 = new THREE.Color(ref); const k = new THREE.Color(Math.min(1.15, c.r / r0.r), Math.min(1.15, c.g / r0.g), Math.min(1.15, c.b / r0.b));
    for (const m of list) if (m.color && m.userData.base) m.color.copy(m.userData.base).multiply(k) };
  set(I.mats.tops, u.jersey); set(I.mats.bottoms, u.pants); set(I.mats.shoes, '#151515');
  ratio(I.mats.skin, look && look.skin, '#f0c79c'); ratio(I.mats.hair, look && look.hair, '#6b4a32');
  if (I.cap.userData.mat) I.cap.userData.mat.color.set(u.cap || u.trim || '#1d2a4a');
}

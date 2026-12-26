// 시그니처 나인 PC판 3D 엔진(Three.js) — 시험 브랜치 pc-engine-three
// 역할: index.html의 게임 로직(판정·스탯·선수키우기·카메라 계산)은 그대로 두고, 한 프레임에 그릴 것만 받아 WebGL로 그린다.
// 받는 것: begin(카메라·구장) → rig(선수 관절 포즈)·ball(공) 여러 번 → end()에서 한 번에 렌더.
// 좌표: 게임 세계는 미터 단위, y 위, 홈플레이트 원점, z는 중견수 쪽, 화면 오른쪽이 +x인 왼손 좌표계라 Three.js로 옮길 때 x를 뒤집는다.
// 설정에서 켜거나 끈다. 처음에는 일반 주소에서 2D, PC 전용 입구에서 3D가 기본이다.
// 휴대폰·태블릿(LITE)은 같은 장면을 가볍게 그린다: 화면 효과·실시간 그림자·외곽선을 빼고, 기기 속도에 맞춰 해상도를 낮춘다.
import * as THREE from './vendor/three.module.js';
import { MToonMaterial } from './vendor/three-vrm.module.min.js';
import { EffectComposer } from './vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from './vendor/addons/postprocessing/ShaderPass.js';
import { OutputPass } from './vendor/addons/postprocessing/OutputPass.js';
import * as Players from './pc-players.js?v=15';

const KEY = 'n9_render_3d';
const supportMedia = window.matchMedia('(min-width:900px) and (hover:hover) and (pointer:fine)');
const LITE = !supportMedia.matches;
const S = 1.85;                       // 2D 포즈 단위 1.0 = 선수 키 1.85m (drawRig와 같은 기준)
const BALL_R = 0.0366;

const PC_EDITION = (() => { try { return new URLSearchParams(location.search).get('pc') === '1' } catch (e) { return false } })();
function wanted() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === '1' || saved === '0') return saved === '1';
  } catch (e) {}
  const engine = new URLSearchParams(location.search).get('engine');
  return engine !== '2d' && (PC_EDITION && !LITE || engine === 'three');
}
function announce() { window.dispatchEvent(new Event('n9renderchange')) }
function ensureReady() {
  if (!E.supported() || !E.on || E.failed || E.ready) return;
  try { E.ready = !!init(); E.failed = !E.ready }
  catch (e) { E.failed = true; hide(); console.warn('[3D] 초기화 실패, 2D로 돌아갑니다', e) }
}
if (PC_EDITION) document.title = document.title.replace(/^시그니처 나인/, '시그니처 나인 PC판');

const E = {
  ready: false, on: false, failed: false,
  stats() { return renderer && { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, tex: renderer.info.memory.textures, step, dpr: renderer.getPixelRatio() } },
  figures: true,   // 3D 선수(v12.2부터 켬). index.html의 N9E3.figures와 같은 값이어야 한다
  enabled() { return this.ready && this.on && !this.failed },
  begin, rig, ball, end, hide, clearCamera,
  lite: LITE,
  supported() { return typeof window.WebGL2RenderingContext === 'function' },
  setEnabled(v) {
    if (v && (!this.supported() || this.failed)) return false;
    this.on = !!v;
    if (v) ensureReady(); else hide();
    if (v && !this.enabled()) this.on = false;
    try { localStorage.setItem(KEY, this.on ? '1' : '0') } catch (e) {}
    announce();
    return this.enabled();
  },
};
window.N9Engine3D = E;

let composer, bloomPass, gradePass, skyMesh, fillLight, renderer, scene, camera, glCanvas, badge, stadium = null, stadiumKey = '', sunLight, hemi, fieldGroup;
let frameOpen = false, rigUsed = 0, ballUsed = 0, indoorRoof = null;
const rigPool = [], ballPool = [];
const matCache = new Map();
const tmpM = new THREE.Matrix4(), vA = new THREE.Vector3(), vB = new THREE.Vector3(), vX = new THREE.Vector3(), vY = new THREE.Vector3(), vZ = new THREE.Vector3();
const camR = new THREE.Vector3(1, 0, 0), camD = new THREE.Vector3(0, 0, 1);

// 게임 좌표 → Three 좌표
const G = (x, y, z, out) => (out || new THREE.Vector3()).set(-x, y, z);

function mat(color, opt) {
  const k = color + (opt ? JSON.stringify(opt) : '');
  let m = matCache.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial(Object.assign({ color: new THREE.Color(color || '#cccccc'), roughness: 0.72, metalness: 0.02 }, opt || {}));
    matCache.set(k, m);
  }
  return m;
}

// 선수용 셀 셰이딩(MToon): 밝은 면·그림자 면 두 단계 + 가장자리 빛 + 외곽선
const toonCache = new Map(); let outlineMat = null;
const SHADE_TINT = new THREE.Color(0x46508c);
function toon(color, opt) {
  const k = color + (opt ? JSON.stringify(opt) : '');
  let m = toonCache.get(k); if (m) return m;
  const c = new THREE.Color(color || '#cccccc');
  m = new MToonMaterial({ color: c, shadeColorFactor: c.clone().multiplyScalar(0.6).lerp(SHADE_TINT, 0.14), shadingToonyFactor: 0.88, shadingShiftFactor: -0.05,
    parametricRimColorFactor: new THREE.Color(0xffffff).multiplyScalar(0.32), parametricRimFresnelPowerFactor: 4.2, parametricRimLiftFactor: 0.04, rimLightingMixFactor: 0.5, ...(opt || {}) });
  toonCache.set(k, m); return m;
}
function outline() {
  if (!outlineMat) { outlineMat = new MToonMaterial({ color: new THREE.Color(0x1c1824), outlineWidthMode: 'screenCoordinates', outlineWidthFactor: 0.0032, outlineColorFactor: new THREE.Color(0x1c1824), outlineLightingMixFactor: 0.4 }); outlineMat.isOutline = true; outlineMat.side = THREE.BackSide }
  return outlineMat;
}
// 등번호 텍스처(선수 자료에 번호가 없으면 이름으로 정한 임시 번호)
const numCache = new Map();
function numberOf(who) {
  if (!who) return 0;
  const n = who.num ?? who.no ?? who.back; if (n != null && +n >= 0 && +n < 100) return +n;
  const nm = String(who.name || who.nm || ''); if (!nm) return 0;
  let hsh = 7; for (const ch of nm) hsh = (hsh * 31 + ch.charCodeAt(0)) >>> 0; return 1 + hsh % 99;
}
function numberTex(n, ink) {
  const k = n + ink; let t = numCache.get(k); if (t) return t;
  t = canvasTex(128, 110, (g, w, h) => { g.clearRect(0, 0, w, h); g.font = '800 92px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(String(n), w / 2, h / 2 + 4); g.fillStyle = ink; g.fillText(String(n), w / 2, h / 2 + 4) });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; numCache.set(k, t); return t;
}

// 하늘(위·지평선·아래 세 색 그라데이션) — 안개 색은 지평선 색과 같게
function makeSky() {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, glow: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 hor; uniform vec3 bot; uniform float glow; varying vec3 vP; void main(){ float y = vP.y; vec3 c = y > 0.0 ? mix(hor, top, pow(clamp(y*2.4,0.0,1.0),0.8)) : mix(hor, bot, clamp(-y*4.0,0.0,1.0)); c += hor * glow * exp(-abs(y)*14.0); gl_FragColor = vec4(c,1.0);\n#include <colorspace_fragment>\n}' });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), m); s.frustumCulled = false; s.renderOrder = -10; return s;
}
// 색보정: 채도·대비 살짝, 따뜻한 밝은 부분, 가장자리 어둡게(비네트)
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, sat: { value: 1.12 }, con: { value: 1.05 }, warm: { value: 0.03 }, vig: { value: 0.22 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; uniform float sat, con, warm, vig; varying vec2 vUv; void main(){ vec4 t = texture2D(tDiffuse, vUv); vec3 c = t.rgb; float l = dot(c, vec3(0.2126,0.7152,0.0722)); c = mix(vec3(l), c, sat); c = (c - 0.18) * con + 0.18; c += vec3(warm, warm*0.4, -warm*0.6) * smoothstep(0.2, 1.2, l); float d = distance(vUv, vec2(0.5)); c *= 1.0 - vig * smoothstep(0.35, 0.85, d); gl_FragColor = vec4(max(c, min(t.rgb, 0.0)), t.a); }'
};

function init() {
  const cv = document.getElementById('cv');
  const stage = document.getElementById('stage');
  if (!cv || !stage) return false;
  glCanvas = document.createElement('canvas');
  glCanvas.id = 'cv3d';
  glCanvas.setAttribute('aria-hidden', 'true');
  glCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:-1;display:none;pointer-events:none';
  try {
    renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: LITE, alpha: false, powerPreference: 'high-performance' });
  } catch (e) { console.warn('[3D] WebGL을 열 수 없어 2D로 둡니다', e); E.failed = true; return false }
  stage.insertBefore(glCanvas, cv);
  stage.style.isolation = 'isolate';           // 3D 캔버스를 2D 캔버스·HUD 아래에 두기 위한 쌓임 맥락
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !LITE;
  renderer.shadowMap.type = THREE.PCFShadowMap;   // r187에서 PCFSoft는 없어져 반지름(radius)으로 부드럽게
  glCanvas.addEventListener('webglcontextlost', e => { e.preventDefault(); E.failed = true; hide(); announce() });
  glCanvas.addEventListener('webglcontextrestored', () => { E.failed = false; announce() });   // 휴대폰은 앱을 오가면 그래픽 자원을 회수했다가 돌려준다

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, 0.25, 2000);
  hemi = new THREE.HemisphereLight(0xbfd4ff, 0x2c3b24, 0.7);
  scene.add(hemi);
  sunLight = new THREE.DirectionalLight(0xffffff, 2.4);
  sunLight.castShadow = !LITE;
  sunLight.shadow.mapSize.set(4096, 4096); sunLight.shadow.radius = 3;
  const sc = sunLight.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 400;
  sunLight.shadow.bias = -0.0004; sunLight.shadow.normalBias = 0.02;
  scene.add(sunLight); scene.add(sunLight.target);
  fillLight = new THREE.DirectionalLight(0xdfe6ff, 0.9); fillLight.position.set(-20, 60, 140); scene.add(fillLight);   // 반대편 보조광(그림자 없음): 역광 쪽 관중석·벽이 까맣게 죽지 않게
  fieldGroup = new THREE.Group(); scene.add(fieldGroup);
  skyMesh = makeSky(); scene.add(skyMesh);
  // 화면 효과: 렌더 → 블룸(조명·공·전광판만 은은하게 번짐) → 색보정 → 톤매핑·sRGB 출력
  if (!LITE) {
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(2, 2) });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new DepthPass());
  bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 0.92); composer.addPass(bloomPass);
  gradePass = new ShaderPass(GradeShader); composer.addPass(gradePass);
  composer.addPass(new OutputPass());
  }
  Players.setLite(LITE);
  if (E.figures) Players.boot(scene);   // 끄면 선수 모델(PC 약 50MB, 모바일 약 2.6MB)을 내려받지 않는다

  badge = document.createElement('div');
  badge.textContent = PC_EDITION ? '시그니처 나인 PC판 · 시험판' : '3D 엔진 시험판';
  badge.style.cssText = 'position:absolute;left:50%;top:30px;transform:translateX(-50%);z-index:5;font:600 11px sans-serif;color:#ffe066;background:rgba(0,0,0,.45);padding:3px 7px;border-radius:6px;pointer-events:none;display:none';
  if (!LITE) stage.appendChild(badge);
  return true;
}

// ---------- 깊이로 만드는 틈 음영·윤곽(PC) ----------
// 화면의 깊이만 보고 가까운 면이 막아선 틈·접합부를 어둡게(AO), 앞뒤가 크게 벌어진 경계의 뒤쪽을 살짝 어둡게 해 형태를 떼어 놓는다. 하늘에는 넣지 않는다
class DepthPass extends ShaderPass {
  constructor() {
    super({ uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, inv: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, scale: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse, tDepth; uniform mat4 inv; uniform vec2 px; uniform float scale;
vec3 at(vec2 u){ u = clamp(u, px * .5, 1. - px * .5); vec4 p = inv * vec4(vec3(u, texture2D(tDepth, u).r) * 2. - 1., 1.); return p.xyz / p.w; }
vec3 nearer(vec3 a, vec3 b){ if (dot(a, a) < 1e-12) return b; if (dot(b, b) < 1e-12) return a; return abs(a.z) < abs(b.z) ? a : b; }
void main(){
  vec4 c = texture2D(tDiffuse, vUv); gl_FragColor = c; if (texture2D(tDepth, vUv).r > .99999) return;
  vec3 p = at(vUv); float z = -p.z; if (z > 420.) return;
  vec2 X = vec2(px.x, 0.), Y = vec2(0., px.y); vec3 r = at(vUv + X), l = at(vUv - X), t = at(vUv + Y), b = at(vUv - Y);
  vec3 n = cross(nearer(r - p, p - l), nearer(t - p, p - b)); n = dot(n, n) > 0. ? normalize(n) : vec3(0., 0., 1.); if (n.z < 0.) n = -n;
  float R = mix(.55, 1.6, smoothstep(10., 90., z)), rad = clamp(R * scale / z, 2.5, 46.), sum = 0.;
  for (int i = 0; i < 16; i++) { float a = float(i) * 2.39996, q = sqrt((float(i) + .5) / 16.); vec3 v = at(vUv + vec2(cos(a), sin(a)) * q * rad * px) - p; float d = dot(v, v); sum += max(0., dot(v, n) - .02 - z * .0016) / (d + .06) * R * (1. - smoothstep(R * R * .6, R * R * 2.5, d)); }
  float ao = 1. - min(.5, sum / 16. * .95) * (1. - smoothstep(160., 400., z));
  float gap = max(max(r.z, l.z), max(t.z, b.z)) - p.z, rim = smoothstep(.02, .07, gap / z) * step(1.2, gap) * .3;   // 앞에 선 물체 바로 뒤쪽
  gl_FragColor.rgb = c.rgb * ao * (1. - rim);
}` });
  }
  render(r, write, read, ...rest) { const u = this.uniforms; u.tDepth.value = read.depthTexture; u.inv.value.copy(camera.projectionMatrixInverse); u.px.value.set(1 / read.width, 1 / read.height); u.scale.value = camera.projectionMatrix.elements[5] * read.height / 2; super.render(r, write, read, ...rest) }
}

// ---------- 구장 ----------
function canvasTex(w, h, paint, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = LITE ? 2 : 8;
  if (rep) t.repeat.set(rep[0], rep[1]);
  return t;
}
function rand(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

function grassTex() {
  return canvasTex(512, 512, (g, w, h) => {
    const r = rand(11);
    // 잔디 깎은 무늬: 굵은 줄 2개(타일 하나 6m → 줄 3m) + 직각 방향 옅은 체크 + 잔디 잎 점
    for (let i = 0; i < 2; i++) { g.fillStyle = i % 2 ? '#3d8838' : '#4c9c44'; g.fillRect(0, i * h / 2, w, h / 2) }
    g.fillStyle = 'rgba(255,255,255,.045)'; g.fillRect(0, 0, w / 2, h);
    for (let i = 0; i < 14000; i++) { g.fillStyle = `rgba(${20 + r() * 40},${70 + r() * 70},${20 + r() * 30},${0.12 + r() * 0.2})`; g.fillRect(r() * w, r() * h, 1, 1 + r() * 3) }
  });
}
function fadeTex(t, amount) {   // 2D의 흑백 톤(채도를 빼고 살짝 누렇게)
  const c = t.image, g = c.getContext('2d'); g.globalCompositeOperation = 'saturation'; g.fillStyle = `rgba(128,128,128,${amount})`; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'color'; g.fillStyle = 'rgba(150,120,80,.18)'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; t.needsUpdate = true;
}
function dirtTex() {
  return canvasTex(256, 256, (g, w, h) => {
    const r = rand(5); g.fillStyle = '#b8794a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6000; i++) { const v = r(); g.fillStyle = `rgba(${120 + v * 80},${70 + v * 50},${40 + v * 30},${0.25 + r() * 0.3})`; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2) }
  });
}
function crowdTex(colors) {
  const q = LITE ? 1 : 2; return canvasTex(512 * q, 256 * q, (g, w, h) => {
    g.scale(q, q); w /= q; h /= q; const r = rand(23); g.fillStyle = colors[0] || '#33405c'; g.fillRect(0, 0, w, h);
    const rows = 16, rh = h / rows;
    for (let y = 0; y < rows; y++) {
      g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, y * rh, w, rh * 0.3);
      g.fillStyle = colors[y % colors.length] || '#33405c'; g.fillRect(0, y * rh + rh * 0.55, w, rh * 0.45);
      for (let x = 0; x < w; x += 5 + r() * 3) {
        if (r() < 0.22) continue;
        const shirt = ['#cfd3d8', '#a8483f', '#3f5a9a', '#c9a640', '#2a2d33', '#4e8a55', '#e6e6e6', '#6b4f8f'][Math.floor(r() * 8)];
        g.globalAlpha = 0.7 + r() * 0.3; g.fillStyle = shirt; g.fillRect(x, y * rh + rh * 0.35, 4, rh * 0.45); g.globalAlpha = 1;
        g.fillStyle = 'rgba(0,0,0,.26)'; g.fillRect(x + 3, y * rh + rh * 0.35, 1.2, rh * 0.45); g.fillRect(x, y * rh + rh * 0.72, 4, rh * 0.08);   // 사람마다 한쪽 그늘과 앞줄에 가린 그늘
        g.fillStyle = ['#f1c9a0', '#d9a57a', '#8d5a3b', '#e9bd94'][Math.floor(r() * 4)]; g.beginPath(); g.arc(x + 2, y * rh + rh * 0.27, 2, 0, 7); g.fill();
      }
    }
  });
}

function fenceTex(base) {   // 광고판 사이 패드 이음매, 위쪽 햇빛 받는 모서리, 바닥 쪽 틈 음영까지 그린다. 40m가 한 장
  const words = ['PLAY BALL', 'SIGNATURE', 'HOME RUN', 'NINE', 'STRIKE', 'DIAMOND'], q = LITE ? 1 : 2;
  return canvasTex(1024 * q, 128 * q, (g, w, h) => {
    g.scale(q, q); w /= q; h /= q; g.fillStyle = base; g.fillRect(0, 0, w, h);
    const cols = ['rgba(255,255,255,.10)', 'rgba(0,0,0,.18)', 'rgba(255,224,102,.14)', 'rgba(120,180,255,.12)'];
    for (let i = 0; i < 4; i++) {
      const x = i * w / 4, a = x + 6, b = w / 4 - 12; g.fillStyle = cols[i]; g.fillRect(a, 14, b, h - 28);
      g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(a, 14, b, 2); g.fillRect(a, 14, 1.5, h - 28); g.fillStyle = 'rgba(0,0,0,.34)'; g.fillRect(a, h - 16, b, 2.5); g.fillRect(a + b - 1.5, 14, 2, h - 28);   // 판 테두리의 깎인 모서리
      g.font = '700 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillText(words[i % words.length], x + w / 8 + 1.5, h / 2 + 4); g.fillStyle = 'rgba(255,255,255,.68)'; g.fillText(words[i % words.length], x + w / 8, h / 2 + 2);
    }
    for (let i = 0; i < 16; i++) { const x = i * w / 16; g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x - 1, 0, 2, h); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 1, 0, 1.5, h) }   // 2.5m 폭 패드 이음매
    const r = rand(31); for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.07)'; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1) }
    g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(0, 0, w, 4);
    const low = g.createLinearGradient(0, h, 0, h * 0.62); low.addColorStop(0, 'rgba(0,0,0,.5)'); low.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = low; g.fillRect(0, h * 0.62, w, h * 0.38);
  });
}
let board = null;
function drawBoard(b) {
  if (!board) return; const key = (b.t || '') + '|' + (b.s || ''); if (key === board.key) return; board.key = key;
  const g = board.c.getContext('2d'), w = board.c.width, h = board.c.height;
  g.fillStyle = '#05070b'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,.035)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  g.strokeStyle = '#ffd34d'; g.lineWidth = 6; g.strokeRect(14, 14, w - 28, h - 28);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#ffd34d'; g.font = '800 64px sans-serif'; g.fillText(b.t || 'SIGNATURE NINE', w / 2, 90, w - 80);
  g.fillStyle = '#ffffff'; g.font = '800 86px sans-serif'; g.fillText(b.s || '', w / 2, 240, w - 80);
  const lamp = (x, y, on, c) => { g.fillStyle = on ? c : '#1d222b'; g.beginPath(); g.arc(x, y, 16, 0, 7); g.fill() };
  ['B', 'S', 'O'].forEach((k, i) => { g.fillStyle = '#9aa4b2'; g.font = '700 40px sans-serif'; g.fillText(k, 250 + i * 220, 370); for (let j = 0; j < (k === 'B' ? 3 : 2); j++) lamp(295 + i * 220 + j * 42, 370, false, '#3ad16b') });
  if (board.tex) board.tex.needsUpdate = true;
}

// 반지름 표(0.5도 간격 181개, -45~45도) → 각도의 펜스 거리
function sampler(arr, def) { return th => { if (!arr || !arr.length) return def; const f = Math.max(0, Math.min(arr.length - 1, (th + 45) * 2)), i = Math.min(arr.length - 2, Math.floor(f)), t = f - i; return arr[i] + (arr[i + 1] - arr[i]) * t } }
const D2R = Math.PI / 180;
const polar = (r, th) => [r * Math.sin(th * D2R), r * Math.cos(th * D2R)];   // 게임 x,z

function flatShape(pts) {   // 게임 (x,z) 점 → 바닥 평면 도형
  const s = new THREE.Shape(); pts.forEach((p, i) => { const X = -p[0], Y = -p[1]; i ? s.lineTo(X, Y) : s.moveTo(X, Y) }); return s;
}
function flatMesh(pts, material, y, holes) {
  const sh = flatShape(pts);
  if (holes) holes.forEach(h => sh.holes.push(flatShape(h)));
  const g = new THREE.ShapeGeometry(sh, 2);
  g.rotateX(-Math.PI / 2);   // shape (X,Y) → (X,0,-Y) = 게임 (-x→X, z)
  const uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 6, pos.getZ(i) / 6);
  const m = new THREE.Mesh(g, material); m.position.y = y; m.receiveShadow = true; return m;
}

// Generated textures belong to one stadium; don't put them in the shared material cache.
const stadiumResources = new Set();
function parkTextureMaterial(texture, options, basic = false) {
  const Material = basic ? THREE.MeshBasicMaterial : THREE.MeshStandardMaterial;
  const material = new Material({ ...(basic ? {} : { roughness: 0.72, metalness: 0.02 }), map: texture, ...options });
  stadiumResources.add(material); stadiumResources.add(texture);
  return material;
}

function buildStadium(park) {
  if (stadium) {
    stadium.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose() });
    stadiumResources.forEach(r => r.dispose());
    stadiumResources.clear();
    fieldGroup.remove(stadium);
  }
  stadium = new THREE.Group();
  const th = park.th || {};
  const R = sampler(park.r, 110), Hh = sampler(park.h, 2.6);
  const sky = th.sky || 'night';
  const night = sky === 'night' || sky === 'dome', dusk = sky === 'dusk' || sky === 'sunset';
  const SK = night ? [0x02040c, 0x1b2440, 0x0a0f1a, 0.55] : dusk ? [0x23305c, 0xf0a070, 0x3a3550, 0.35] : [0x3d7fd6, 0xcfe4f5, 0x8fbbe6, 0.12];
  const U = skyMesh.material.uniforms; U.top.value.set(SK[0]); U.hor.value.set(SK[1]); U.bot.value.set(SK[2]); U.glow.value = SK[3];
  scene.background = null;
  renderer.toneMappingExposure = night ? 1.0 : 1.08;
  if (park.sky) {   // 하늘은 2D와 같은 색
    const c = park.sky.map(v => cssColor(v, renderer.toneMappingExposure, +th.mono || 0)[0]);
    U.top.value.copy(c[0]); U.hor.value.copy(c[1]).lerp(c[2], 0.08); U.bot.value.copy(c[1]); U.glow.value = 0;
  }
  scene.fog = new THREE.Fog(park.sky ? U.hor.value.clone() : SK[1], 220, 900);
  if (bloomPass) { bloomPass.strength = night ? 0.14 : 0.04;   // 옮겨 온 간판·전광판이 하얗게 번지지 않을 만큼만
    bloomPass.threshold = night ? 1.05 : 1.1;
  gradePass.uniforms.warm.value = night ? 0.015 : dusk ? 0.05 : 0.03 }
  hemi.color.set(night ? 0x9fb4e0 : 0xdfeaff); hemi.groundColor.set(0x2b3a22); hemi.intensity = night ? 0.8 : 0.9; fillLight.intensity = night ? 1.1 : 0.7;
  sunLight.color.set(night ? 0xfff4e0 : dusk ? 0xffe2c4 : 0xffffff); sunLight.intensity = night ? 2.6 : 3.0;
  if (night) sunLight.position.set(-30, 110, -60); else sunLight.position.set(-80, 120, 20);
  sunLight.target.position.set(0, 0, 40);
  const station = !!park.station, exposure = renderer.toneMappingExposure, indoor = sky === 'dome' || sky === 'roof';
  flatGround = station;
  if (gradePass) { const u = gradePass.uniforms; u.sat.value = station ? 1 : 1.12; u.con.value = station ? 1 : 1.05; if (station) { u.warm.value = 0; bloomPass.strength = night && th.bloom !== 0 ? 0.04 : 0 } }
  Players.setOutput({ exposure, sat: gradePass ? gradePass.uniforms.sat.value : 1, con: gradePass ? gradePass.uniforms.con.value : 1, flat: LITE, light: (sunLight.intensity + fillLight.intensity * 0.4 + hemi.intensity * 0.6) / Math.PI });   // 유니폼 색을 2D와 맞추는 기준
  surfaceU.uSun.value.copy(sunLight.position).normalize(); surfaceU.uHaze.value.copy(U.hor.value); surfaceU.uFar.value = station ? 0 : 0.18;
  const { root: built, boards } = buildStructures(park, exposure); stadium.add(built);

  const gTex = grassTex(), dTex = dirtTex(), mono = +th.mono || 0;
  if (mono) [gTex, dTex].forEach(t => fadeTex(t, mono));   // 흑백 사진 톤 구장
  const dirtTone = new THREE.Color(1, 1, 1); if (park.dirt) { const a = new THREE.Color(park.dirt), b = new THREE.Color('#b8794a'); dirtTone.setRGB(a.r / b.r, a.g / b.g, a.b / b.b).multiplyScalar(0.8) }   // 흙 그림의 평균색을 나눠 구장 고유 흙색으로
  // 바닥 면은 거의 같은 높이라 깊이로 가리면 끊겨 보인다: 정한 순서대로 덮어 그린다(구조물보다 먼저)
  const paint = m => { m.depthFunc = THREE.AlwaysDepth; return m };
  let step = 0; const field = m => { m.renderOrder = -9 + 0.1 * step++; stadium.add(m) };
  const gRel = LITE ? null : reliefTex(gTex, 2.4), dRel = reliefTex(dTex, 2.2), dirtBump = { normalMap: dRel, normalScale: new THREE.Vector2(0.8, 0.8) };
  const grass = paint(parkTextureMaterial(gTex, { roughness: 0.92, ...(gRel ? { normalMap: gRel, normalScale: new THREE.Vector2(0.55, 0.55) } : null) }));
  const dirt = paint(parkTextureMaterial(dTex, { roughness: 0.95, color: dirtTone, ...dirtBump })), trackDirt = paint(parkTextureMaterial(dTex, { roughness: 0.95, ...dirtBump })), moundDirt = parkTextureMaterial(dTex, { roughness: 0.95, ...dirtBump, color: park.dirt ? dirtTone.clone().multiplyScalar(1.6) : dirtTone });
  const chalk = mat('#f4f4ef', { roughness: 0.6 });

  // 바깥 바닥(파울 지역 잔디)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ color: cssColor(park.far || '#123623', exposure, mono)[0], toneMapped: false }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.4; ground.renderOrder = -9.5; ground.receiveShadow = true; stadium.add(ground);

  const k = 19.4, e = 1.6;
  if (!station) {   // 우주정거장의 검은 바닥과 네온 선은 2D에서 옮긴 것을 쓴다
  // 파울 지역 잔디와 담장을 따라 도는 흙길(홈 뒤까지)
  const wall = park.wall || [], foul = wall.map(([a, d]) => polar(d + 0.6, a));
  if (wall.length) {
    field(flatMesh([[0, 0.5], ...foul], grass, -0.004));
    field(flatMesh([...wall.map(([a, d]) => polar(d, a)), ...wall.slice().reverse().map(([a, d]) => polar(Math.max(4, d - (a <= 85 || a >= 275 ? 4.6 : 3.2)), a))], trackDirt, 0.004));
  }
  // 페어 지역 잔디(줄무늬)
  const fair = [[0, 0]]; for (let a = -45; a <= 45; a += 1) fair.push(polar(R(a), a));
  field(flatMesh(fair, grass, 0.0));
  // 워닝 트랙
  const track = []; for (let a = -45; a <= 45; a += 1) track.push(polar(R(a), a)); for (let a = 45; a >= -45; a -= 1) track.push(polar(R(a) - 4.6, a));
  field(flatMesh(track, trackDirt, 0.006));
  // 내야 흙: 마운드 중심 반지름 29m 원과 파울선 사이
  const inf = [[0, 0]]; for (let a = -45; a <= 45; a += 1.5) { const s = Math.sin(a * D2R), c = Math.cos(a * D2R), d = 18.4 * c + Math.sqrt(29 * 29 - (18.4 * s) ** 2); inf.push(polar(d, a)) }
  field(flatMesh(inf, dirt, 0.008));
  // 내야 잔디(베이스 안쪽)
  if (!park.dirt) field(flatMesh([[0, e * 1.6], [k - e, k], [0, 2 * k - e * 1.3], [-(k - e), k]], grass, 0.012));
  // 홈 주변 흙
  const homeC = []; for (let a = 0; a < 360; a += 10) homeC.push([Math.sin(a * D2R) * 4.0, Math.cos(a * D2R) * 4.0]);
  field(flatMesh(homeC, dirt, 0.014));
  }
  // 마운드
  const turf = th.turf;   // 스페셜 구장: 마운드 색과 투수판 색이 구장마다 다르고, 무한성은 네모난 단이다
  const mound = new THREE.Mesh(turf && turf.square ? new THREE.CylinderGeometry(2.1, 3.4, 0.25, 4) : new THREE.CylinderGeometry(1.0, 2.74, 0.25, 40), station ? new THREE.MeshBasicMaterial({ color: flatColor(new THREE.Color(turf ? turf.mound : '#120a1a'), exposure), toneMapped: false }) : moundDirt);
  G(0, 0.125, 18.4, mound.position); mound.receiveShadow = true; stadium.add(mound);
  const rubber = new THREE.Mesh(softBox(0.61, 0.03, 0.15, 0.008), turf ? mat(turf.rubber, { roughness: 0.9 }) : chalk); G(0, 0.26, 18.4, rubber.position); stadium.add(rubber);
  if (!station) {
  // 베이스·홈플레이트
  [[k, k], [0, 2 * k], [-k, k]].forEach(([x, z]) => { const b = new THREE.Mesh(softBox(0.38, 0.08, 0.38, 0.022), chalk); G(x, 0.04, z, b.position); b.rotation.y = Math.PI / 4; b.castShadow = true; stadium.add(b) });
  const chalkFlat = paint(new THREE.MeshStandardMaterial({ color: '#f4f4ef', roughness: 0.6 })); stadiumResources.add(chalkFlat);
  // 파울선·타석
  const line = (a, b, w) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), nx = -dz / L * w / 2, nz = dx / L * w / 2; field(flatMesh([[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]], chalkFlat, 0.018)) };
  line([0, 0], polar(R(-45), -45), 0.08); line([0, 0], polar(R(45), 45), 0.08);
  [-1, 1].forEach(sd => { const x0 = sd * 0.35, x1 = sd * 1.57; line([x0, -0.9], [x1, -0.9], 0.07); line([x1, -0.9], [x1, 0.9], 0.07); line([x1, 0.9], [x0, 0.9], 0.07); line([x0, 0.9], [x0, -0.9], 0.07) });
  field(flatMesh([[-0.216, 0.216], [0.216, 0.216], [0.216, 0], [0, -0.216], [-0.216, 0]], chalkFlat, 0.02));

  }
  // 펜스
  const fence = new THREE.BufferGeometry(), fp = [], fi = [];
  const fuv = []; let flen = 0, prevF = null;
  let n = 0; for (let a = -45; a <= 45; a += 0.5) { const [x, z] = polar(R(a), a), h = (th.special || []).includes('screen') && Hh(a) > 5 ? 3 : Hh(a); if (prevF) flen += Math.hypot(x - prevF[0], z - prevF[1]); prevF = [x, z]; fp.push(-x, 0, z, -x, h, z); fuv.push(flen / 40, 0, flen / 40, 1); if (n) fi.push(2 * n - 2, 2 * n - 1, 2 * n, 2 * n - 1, 2 * n + 1, 2 * n); n++ }
  fence.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fence.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2)); fence.setIndex(fi); fence.computeVertexNormals();
  const fenceMap = fenceTex(th.fence || '#1f5f43'); if (mono) fadeTex(fenceMap, mono);
  const fm = new THREE.Mesh(fence, parkTextureMaterial(fenceMap, { side: THREE.DoubleSide }, true)); fm.castShadow = true; fm.receiveShadow = true; if (!station) stadium.add(fm);
  const padPts = []; for (let a = -45; a <= 45; a += 0.5) { const [x, z] = polar(R(a), a); padPts.push(new THREE.Vector3(-x, Hh(a) + 0.06, z)) }
  if (!turf) stadium.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(padPts), 180, 0.08, 5, false), mat(th.pad || '#ffe066', { emissive: new THREE.Color(th.pad || '#ffe066'), emissiveIntensity: 0.25 })));
  // 폴
  [-45, 45].forEach(a => { const [x, z] = polar(R(a), a), p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 22, 8), mat(th.pole || '#ffe066', { emissive: new THREE.Color(th.pole || '#ffe066'), emissiveIntensity: 0.3 })); G(x, 11, z, p.position); stadium.add(p) });

  // 홈 뒤 백네트(그물 무늬, 반투명)와 기둥
  const netTex = canvasTex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(30,30,30,.55)'; g.lineWidth = 2; for (let i = 0; i <= w; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke() } }, [40, 3]);
  const netG = new THREE.BufferGeometry(), np = [], nu = [], ni = []; let nn = 0;
  for (let a = 150; a <= 210; a += 3) { const [x, z] = polar(18.6, a); np.push(-x, 0, z, -x, 9, z); nu.push((a - 150) / 60, 0, (a - 150) / 60, 1); if (nn) ni.push(2 * nn - 2, 2 * nn, 2 * nn - 1, 2 * nn - 1, 2 * nn, 2 * nn + 1); nn++ }
  netG.setAttribute('position', new THREE.Float32BufferAttribute(np, 3)); netG.setAttribute('uv', new THREE.Float32BufferAttribute(nu, 2)); netG.setIndex(ni);
  stadium.add(new THREE.Mesh(netG, parkTextureMaterial(netTex, { transparent: true, side: THREE.DoubleSide, depthWrite: false }, true)));
  for (let a = 150; a <= 210; a += 20) { const [x, z] = polar(18.6, a), pl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 9, 6), mat('#30343a')); G(x, 4.5, z, pl.position); stadium.add(pl) }

  // 더그아웃(1·3루 파울 지역, 지붕+어두운 안쪽)
  [-1, 1].forEach(sd => {
    // 내야 관중석 앞 담장에 붙인다: 담장 위 두 점을 잡아 그 선에 나란히
    const L = 22, W0 = park.wall || [], at = t => { const u = sd > 0 ? t : 360 - t, w = W0.reduce((m, v) => Math.abs(v[0] - u) < Math.abs(m[0] - u) ? v : m, W0[0] || [u, 30]); return polar(w[1], u) };
    let t = 60; while (t < 130 && Math.hypot(...at(t)) > 34) t += 4.5;
    const [px, pz] = at(t - 9), [qx, qz] = at(t + 9), cx0 = (px + qx) / 2, cz0 = (pz + qz) / 2; let ix = qz - pz, iz = px - qx; const il = Math.hypot(ix, iz) || 1; ix /= il; iz /= il; if (ix * -cx0 + iz * (15 - cz0) < 0) { ix = -ix; iz = -iz }
    const g = new THREE.Group(); G(cx0 + ix * 2.6, 0, cz0 + iz * 2.6, g.position); g.rotation.y = Math.atan2(-ix, iz);
    // Local +Z faces the diamond on both baselines after rotation.
    const trim = mat(th.fence || '#1f5f43', { roughness: 0.6 });
    const concrete = mat('#454b50', { roughness: 0.95 });
    const interior = mat('#20252b', { roughness: 0.95 });
    const metal = mat('#9ca6ad', { metalness: 0.42, roughness: 0.48 });
    parkBoxes(g, [
      [0, 0.65, -1.46, L, 1.72, 0.24], [-L / 2, 0.65, 0, 0.24, 1.72, 3.1],
      [L / 2, 0.65, 0, 0.24, 1.72, 3.1], [0, 0.16, -0.88, L - 0.7, 0.25, 0.62],
    ], interior, 0.03);
    parkBoxes(g, [[0, 0.04, 0, L + 0.3, 0.12, 3.48], [0, 0.17, 1.62, L, 0.2, 0.3]], concrete, 0.04);
    parkBoxes(g, [[0, 1.62, 0, L + 0.5, 0.26, 3.65], [0, 1.48, 1.78, L + 0.5, 0.22, 0.16]], trim, 0.05);
    const hardware = [];
    for (const x of [-10.4, -5.2, -1.2, 1.2, 5.2, 10.4]) hardware.push([x, 0.83, 1.5, 0.08, 1.58, 0.08]);
    hardware.push([-5.7, 0.82, 1.5, 8.9, 0.08, 0.08], [5.7, 0.82, 1.5, 8.9, 0.08, 0.08]);
    parkBoxes(g, hardware, metal);
    stadium.add(g);
  });
  // 접지 음영: 담장 밑, 마운드 둘레, 베이스 밑의 틈을 어둡게(그림자가 없는 모바일에서도 바닥에 붙어 보이게)
  if (!station) {
    const P = [], C = [], I = [], strip = (pts, deep, a) => { pts.forEach(([x, z, nx, nz], i) => { const k = P.length / 3; P.push(-x, 0.022, z, -(x + nx * deep * 0.3), 0.022, z + nz * deep * 0.3, -(x + nx * deep), 0.022, z + nz * deep); for (const v of [a, a * 0.45, 0]) C.push(0, 0, 0, v); if (i) I.push(k - 3, k, k - 2, k - 2, k, k + 1, k - 2, k + 1, k - 1, k - 1, k + 1, k + 2) }) };
    const rim = []; for (let a = -45; a <= 45; a += 1) { const [x, z] = polar(R(a), a), d = Math.hypot(x, z) || 1; rim.push([x, z, -x / d, -z / d]) } strip(rim, 1.7, 0.5);
    strip((park.wall || []).filter(([, d]) => d > 2).map(([a, d]) => { const [x, z] = polar(d, a); return [x, z, -x / d, -z / d] }), 1.5, 0.45);
    const ring = (x, z, r, deep, a, n = 28) => { const o = []; for (let i = 0; i <= n; i++) { const t = i / n * Math.PI * 2, c = Math.cos(t), q = Math.sin(t); o.push([x + c * r, z + q * r, c, q]) } strip(o, deep, a) };
    ring(0, 18.4, 2.7, 0.5, 0.16); for (const [x, z] of [[k, k], [0, 2 * k], [-k, k]]) ring(x, z, 0.2, 0.22, 0.4, 16);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); geo.setIndex(I);
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, depthFunc: THREE.AlwaysDepth, side: THREE.DoubleSide, toneMapped: false }); stadiumResources.add(m);
    const o = new THREE.Mesh(geo, m); field(o); o.material.transparent = false; o.material.blending = THREE.CustomBlending; o.material.blendSrc = THREE.SrcAlphaFactor; o.material.blendDst = THREE.OneMinusSrcAlphaFactor;
  }
  // The scoreboard uses the established park's alignment (centre, left, right, or twin).
  {
    const positions = th.board === 'twin' ? [-30, 30] : [{ left: -24, right: 24, rc: 12 }[th.board] || 0];
    board = { c: document.createElement('canvas'), key: '' }; board.c.width = 1024; board.c.height = 452;
    board.tex = new THREE.CanvasTexture(board.c); board.tex.colorSpace = THREE.SRGBColorSpace; board.tex.anisotropy = 8;
    const faceMaterial = parkTextureMaterial(board.tex, { toneMapped: false, side: THREE.DoubleSide, fog: false }, true);
    const overMaterial = faceMaterial.clone(); overMaterial.depthFunc = THREE.AlwaysDepth; stadiumResources.add(overMaterial);
    drawBoard({ t: park.title || '', s: '' });
    for (const q of boards) {   // 2D와 같은 자리의 전광판 화면
      const g = new THREE.BufferGeometry(); const lift = v => { const d = Math.hypot(v[0], v[2]) || 1; return [-v[0] * (1 - 0.9 / d), v[1], v[2] * (1 - 0.9 / d)] };
      g.setAttribute('position', new THREE.Float32BufferAttribute(q.flatMap(lift), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
      const screen = new THREE.Mesh(g, overMaterial); screen.renderOrder = -4; stadium.add(screen);   // 2D처럼 구조물 위에 그린다(선수·공보다는 먼저)
    }
    if (!boards.length) for (const angle of positions) {
      const d = R(angle) + 26, bw = positions.length > 1 ? 26 : THREE.MathUtils.clamp((th.boardW || 9) * 3.78, 28, 50);
      const bh = THREE.MathUtils.clamp(th.boardH || 15, 12, 18), y = 22 + bh / 2;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), faceMaterial);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(bw + 1.6, bh + 1.6, 1.2), mat('#1b1f27', { roughness: 0.7 }));
      const g = new THREE.Group(), [x, z] = polar(d, angle);
      G(x, 0, z, g.position); g.rotation.y = Math.PI - angle * D2R;
      frame.position.set(0, y, 0); face.position.set(0, y, 0.62);
      g.add(frame, face);
      const structure = [[0, 20.5, -1, bw, 1.1, 2.2], [0, 12, -1, bw * 0.68, 0.65, 1.1]];
      const panels = [];
      for (const x of [-bw * 0.34, bw * 0.34]) {
        structure.push([x, 11, -0.5, 2.1, 22, 2.35], [x, 0.7, -0.5, 4.1, 1.4, 4.1]);
      }
      const panelW = bw / 7;
      for (let i = -3; i <= 3; i++) panels.push([i * panelW, y, -0.73, panelW - 0.3, bh - 1.2, 0.2]);
      parkBoxes(g, structure, mat('#343d47', { roughness: 0.75 }));
      parkBoxes(g, panels, mat('#434c55', { roughness: 0.86 }));
      stadium.add(g);
    }
  }
  // 뒤에서도 판넬, 프레임과 개별 등기구가 이어지는 조명탑.
  if (!indoor && !(park.items || []).length) for (const a of [-60, -25, 25, 60]) {
    const d = R(THREE.MathUtils.clamp(a, -45, 45)) + 30, [x, z] = polar(d, a);
    const g = new THREE.Group(); G(x, 0, z, g.position); g.lookAt(0, 0, 45);
    const steel = mat('#59636f', { roughness: 0.66, metalness: 0.3 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.83, 48, 10), steel);
    pole.position.y = 24; g.add(pole);
    parkBoxes(g, [[0, 0.75, 0, 3, 1.5, 3], [0, 48.5, 0, 9, 3.25, 0.46], [0, 46.57, 0.24, 9.4, 0.24, 1.8]], steel);
    const lampFaces = [];
    for (let a = -4; a <= 4; a++) for (const y of [47.3, 48.5, 49.7]) lampFaces.push([a, y, 0.31, 0.77, 0.76, 0.22]);
    parkBoxes(g, lampFaces, mat('#e7e3d8', { emissive: new THREE.Color('#fff1cd'), emissiveIntensity: night ? 1.8 : 0.16 }));
    stadium.add(g);
  }
  indoorRoof = stadium.getObjectByName('indoor-roof') || null;
  fieldGroup.add(stadium);
  blockers(stadium);
}

// ---------- 2D 구장에서 받아 적은 구조물 ----------
// index.html의 n9E3Capture가 넘긴 면·선·글자를 재질별로 합쳐 그린다. 색은 2D와 같아야 하므로 조명을 받지 않는다.
const EYE = new THREE.Vector3(0, 5, -10), DOWN = new THREE.Vector3(0, -1, 0), roofRay = new THREE.Raycaster();
// PC는 화면 전체에 ACES 톤매핑이 걸린다. 미리 거꾸로 계산해 두면 화면에는 2D 색이 그대로 나온다(three.js ACESFilmicToneMapping의 역함수)
const ACES_IN = new THREE.Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777).invert();
const ACES_OUT = new THREE.Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602).invert();
function flatColor(c, exposure) {
  if (LITE) return c;
  const v = new THREE.Vector3(c.r, c.g, c.b).clampScalar(0, 0.9).applyMatrix3(ACES_OUT);
  const inv = y => { y = THREE.MathUtils.clamp(y, 0, 0.94); const a = 1 - 0.983729 * y, b = 0.0245786 - 0.432951 * y, k = -0.000090537 - 0.238081 * y; return (-b + Math.sqrt(Math.max(0, b * b - 4 * a * k))) / (2 * a) };
  v.set(inv(v.x), inv(v.y), inv(v.z)).applyMatrix3(ACES_IN).multiplyScalar(0.6 / exposure);
  return c.setRGB(v.x, v.y, v.z);   // 진한 청록·보라는 음수 성분이 있어야 톤매핑 뒤에도 하얘지지 않는다
}
function cssColor(text, exposure, mono) {
  const m = /^rgba?\(([^)]+)\)/.exec(text), c = new THREE.Color(); let a = 1;
  if (m) { const n = m[1].split(',').map(Number); c.setRGB(n[0] / 255, n[1] / 255, n[2] / 255, THREE.SRGBColorSpace); if (n.length > 3) a = n[3] } else c.set(text);
  if (mono) { const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722; c.lerp(new THREE.Color(l * 1.04, l, l * 0.93), mono) }
  return [flatColor(c, exposure), a];
}
// 다각형 → 삼각형: 바닥은 (x,z), 구장을 두르는 긴 띠는 (각도,높이), 나머지는 자기 평면에 펴서 나눈다
function cutFace(p) {
  if (p.length === 3) return [[0, 1, 2]];
  let nx = 0, ny = 0, nz = 0, a0 = 1e9, a1 = -1e9;
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); const t = Math.atan2(a[0], a[2]); a0 = Math.min(a0, t); a1 = Math.max(a1, t) });
  if (p.length === 4) return [[0, 1, 2], [0, 2, 3]];
  // 아래 줄과 위 줄을 이은 띠(관중석·담장·지붕 처마)는 짝끼리 잇는다
  const h = p.length / 2;
  if (h % 1 === 0 && h > 2) { let far = 0, step = 0; for (let i = 0; i < h; i++) { const a = p[i], b = p[p.length - 1 - i]; far = Math.max(far, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); if (i) step += Math.hypot(a[0] - p[i - 1][0], a[2] - p[i - 1][2]) }
    if (far < step * 0.9) { const o = []; for (let i = 0; i < h - 1; i++) { const u = p.length - 1 - i; o.push([i, i + 1, u - 1], [i, u - 1, u]) } o.strip = true; return o } }
  const L = Math.hypot(nx, ny, nz) || 1;
  const flat = Math.abs(ny) / L > 0.7 ? a => new THREE.Vector2(a[0], a[2]) : a1 - a0 > 0.35 && a1 - a0 < 3.6 ? a => new THREE.Vector2(Math.atan2(a[0], a[2]) * 150, a[1])
    : (() => { const l = Math.hypot(nx, nz) || 1; return a => new THREE.Vector2((a[0] * nz - a[2] * nx) / l, a[1]) })();
  const v = p.map(flat); const cw = THREE.ShapeUtils.isClockWise(v), idx = p.map((_, i) => i); if (cw) { v.reverse(); idx.reverse() }
  return THREE.ShapeUtils.triangulateShape(v, []).map(t => t.map(i => idx[i]));
}
// ---------- 구조물 표면 ----------
// 2D에서 옮긴 색은 그대로 두고, 그 위에 재질(벽돌·나무·금속·콘크리트·유리·수풀·눈·돌·담장 패드)의 요철과 모서리·틈 음영을 셰이더로 얹는다.
// 무늬는 실제 미터 단위이고 한 칸이 화면에서 너무 작아지면 평균색으로 사라져, 멀리서 지글거리지 않는다
const K = { flat: 0, brick: 1, wood: 2, metal: 3, concrete: 4, glass: 5, leaf: 6, snow: 7, rock: 8, pad: 9 };
const WOODEN = ['christmas-village', 'infinity-castle', 'giant-desk'], STONY = ['dino-jungle', 'pyramid-desert', 'sea-temple', 'sky-island', 'lava-crater'];
const HSL = {}, kindTone = new THREE.Color();
function kindOf(park, it, line, d) {
  const id = String(park.key || '').split(':')[0], wood = WOODEN.includes(id), stone = STONY.includes(id);
  const m = /^rgba?\(([^)]+)\)/.exec(it.c); if (m) { const n = m[1].split(',').map(Number); kindTone.setRGB(n[0] / 255, n[1] / 255, n[2] / 255, THREE.SRGBColorSpace) } else kindTone.set(it.c);
  kindTone.getHSL(HSL, THREE.SRGBColorSpace); const h = HSL.h * 360, c = HSL.s, l = HSL.l;
  if (id === 'infinity-castle' && l > 0.5) return K.flat;                          // 불 켜진 창호지
  if (/^(rearwall|fence|wall)$/.test(it.m)) return wood ? K.wood : stone ? K.rock : K.pad;
  if (l > 0.84 && c < 0.75) return id === 'christmas-village' && d < 260 ? K.snow : it.m === 'bowl' && !line ? K.concrete : K.flat;
  if (c > 0.6 && l > 0.48) return K.flat;                                           // 불빛·네온·해
  if (it.m === 'bowl') return wood && h < 50 ? K.wood : line ? K.metal : K.concrete;
  if (h > 75 && h < 172 && c > 0.12 && l < 0.62) return K.leaf;
  if (h > 5 && h < 48 && c > 0.17) return wood ? K.wood : stone || h > 24 || l > 0.56 || d > 300 ? K.rock : K.brick;
  if (stone) return K.rock;
  if (d > (it.m === 'solid' ? 190 : 300)) return it.m === 'solid' ? K.rock : K.concrete;   // 먼 산·언덕
  if (id === 'christmas-village') return K.snow;                                   // 선물 상자는 매끈한 종이
  if (h > 170 && h < 250 && c > 0.22 && l > 0.3) return K.glass;
  return line || l < 0.3 || id === 'moon-base' || it.m === 'roof' ? K.metal : K.concrete;
}
const SURFACE_V = 'attribute vec3 aU, aN; attribute vec4 aE, aC; varying vec3 vU, vN, vW; varying vec4 vE, vC;\n', SURFACE_F = `
varying vec3 vU, vN, vW; varying vec4 vE, vC;
uniform vec3 uSun, uHaze; uniform float uFar;
float h2(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y) * 2. - 1.; }
float seam(vec2 p, vec2 cell, float w){ vec2 f = abs(fract(p / cell) - .5) * cell, d = cell * .5 - f; return -1. + smoothstep(0., w, min(d.x, d.y)); }
float seen(float cell, float px){ return 1. - smoothstep(.18, .55, px / cell); }
float relief(int k, vec2 p, float px){
  if (k == 1) { float r = floor(p.y / .42); vec2 q = vec2(p.x + .55 * mod(r, 2.), p.y); return seam(q, vec2(1.1, .42), .09) * seen(.42, px) + .35 * (h2(vec2(floor(q.x / 1.1), r)) * 2. - 1.) * seen(1.1, px); }
  if (k == 2) { float r = floor(p.y / .55); return seam(vec2(p.x + 2.3 * h2(vec2(r, 3.)), p.y), vec2(4.6, .55), .07) * .8 * seen(.55, px) + .4 * n2(vec2(p.x * .7 + r * 7., p.y * 9.)) * seen(.2, px) + .25 * (h2(vec2(r, 9.)) * 2. - 1.) * seen(.9, px); }
  if (k == 3) return seam(p, vec2(3.2, 1.6), .06) * .7 * seen(.8, px) + .12 * n2(vec2(p.x * .5, p.y * 22.)) * seen(.1, px);
  if (k == 4) return seam(p, vec2(5., 2.5), .08) * .6 * seen(1.1, px) + .3 * n2(p * .8) * seen(1.2, px) + .2 * n2(p * 5.) * seen(.25, px);
  if (k == 6) return .8 * n2(p * .9) * seen(1.3, px) + .6 * n2(p * 2.7) * seen(.45, px);
  if (k == 7) return .5 * n2(p * .7) * seen(1.6, px) + .2 * n2(p * 4.) * seen(.3, px);
  if (k == 8) return .6 * n2(p * .45) * seen(2.2, px) + .5 * n2(p * 1.7) * seen(.7, px) + .3 * n2(p * 6.) * seen(.2, px);
  if (k == 9) { float x = abs(fract(p.x / 3.) - .5) * 3.; return -smoothstep(1.36, 1.5, x) * seen(.5, px) + .12 * n2(p * 9.) * seen(.12, px); }
  return 0.;
}
vec3 surface(vec3 c){
  int k = int(vU.z + .5); if (k == 0) return c;
  vec3 n = normalize(vN + vec3(0., 0., 1e-6)), V = cameraPosition - vW; float dist = length(V); V /= dist; float face = dot(n, V) < 0. ? -1. : 1.;
  float px = max(max(length(dFdx(vU.xy)), length(dFdy(vU.xy))), 1e-4);
  vec3 T = abs(n.y) > .98 ? vec3(1, 0, 0) : normalize(cross(vec3(0, 1, 0), n)), B = cross(n, T);
  // 빛이 오는 쪽과 반대쪽의 높이 차이 = 요철의 음영
  vec2 to = vec2(dot(uSun, T), max(.35, dot(uSun, B))); to = normalize(to) * max(.05, px * .7);
  float h = relief(k, vU.xy, px), e = h - relief(k, vU.xy + to, px), deep = k == 6 || k == 8 ? .2 : .15;
  float s = 1. + .1 * h + deep * clamp(e, -1., 1.) + .07 * (dot(n * face, uSun) - .3);
  // 모서리: 빛을 받는 모서리는 깎인 면처럼 밝게, 다른 면과 맞닿은 안쪽 구석은 어둡게
  float d = min(min(vE.x, vE.y), min(vE.z, vE.w)), q = min(min(vC.x, vC.y), min(vC.z, vC.w)), px3 = length(fwidth(vW)), w = clamp(px3 * .8, .07, .35);
  s += (k == 6 || k == 7 ? .1 : .24) * (1. - smoothstep(w * .5, w * 1.4, d)) * (1. - smoothstep(.35, 1.6, px3));
  s *= 1. - .3 * exp(-q / .55) * (1. - smoothstep(.5, 2., px3));
  if (abs(n.y) < .7) s *= 1. - .34 * exp(-max(vW.y, 0.) / .8);
  c *= s;
#ifndef LITE_SURFACE
  vec3 H = reflect(-V, n * face);
  if (k == 3) c += vec3(.075) * pow(max(dot(H, uSun), 0.), 10.) + c * .16 * pow(1. - abs(dot(n, V)), 3.);
#endif
  if (k == 5) { vec3 g = reflect(-V, n * face); c = c * (.86 + .3 * smoothstep(-.1, .6, g.y)) + vec3(.05, .06, .07) * smoothstep(.45, .5, fract(vU.x * .09 + vU.y * .13)) * smoothstep(.75, .7, fract(vU.x * .09 + vU.y * .13)); }
  return mix(c, uHaze, uFar * smoothstep(170., 650., dist));
}
`;
const surfaceU = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uHaze: { value: new THREE.Color() }, uFar: { value: 0 } };
function surfaced(m) {
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, surfaceU);
    sh.vertexShader = SURFACE_V + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvU = aU; vE = aE; vC = aC; vN = aN; vW = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = (LITE ? '#define LITE_SURFACE\n' : '') + SURFACE_F + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = surface(diffuseColor.rgb);');
  };
  m.customProgramCacheKey = () => 'surface' + LITE; return m;
}
// 요철 그림(노멀 맵): 색 그림의 밝기를 높이로 보고 만든다. 밉맵이 있어 멀어지면 저절로 평평해진다
function reliefTex(t, power) {
  const c = t.image, w = c.width, h = c.height, a = c.getContext('2d').getImageData(0, 0, w, h).data, o = document.createElement('canvas'); o.width = w; o.height = h;
  const g = o.getContext('2d'), out = g.createImageData(w, h), H = (x, y) => { const i = (((y + h) % h) * w + (x + w) % w) * 4; return (a[i] * 0.3 + a[i + 1] * 0.6 + a[i + 2] * 0.1) / 255 };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = (H(x - 1, y) - H(x + 1, y)) * power, dy = (H(x, y + 1) - H(x, y - 1)) * power, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4; out.data[i] = (dx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255 }
  g.putImageData(out, 0, 0); const n = new THREE.CanvasTexture(o); n.wrapS = n.wrapT = THREE.RepeatWrapping; n.anisotropy = t.anisotropy; stadiumResources.add(n); return n;
}
// 모서리를 깎은 상자(베이스·더그아웃)
function softBox(w, h, d, b) {
  b = Math.min(b, w * 0.3, h * 0.3, d * 0.3); const s = new THREE.Shape(), x = w / 2 - b, y = h / 2 - b; s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: LITE ? 1 : 2, steps: 1 }).translate(0, 0, -(d / 2 - b));
}
function buildStructures(park, exposure) {
  const items = park.items || [], groups = new Map(), root = new THREE.Group(), roof = new THREE.Group(); roof.name = 'indoor-roof';
  const mono = (park.th || {}).mono || 0, fenceColor = (park.th || {}).fence, boards = [], texts = [];
  const bag = (key) => { if (!groups.has(key)) groups.set(key, { pos: [], col: [], uv: [], idx: [], u: [], e: [], c3: [], n: [] }); return groups.get(key) };
  const vert = (g, x, y, z, c, a) => { g.pos.push(-x, y, z); g.col.push(c.r, c.g, c.b, a) };
  // 겹친 면 가리기: 2D는 나중에 그린 것이 이기지만 3D는 깊이로 가린다. 같은 칸(각도·거리·높이)에 이미 그린 것이 있으면 한 겹씩 앞으로 당긴다
  const layers = new Map(), layerOf = p => {
    let a0 = 1e9, a1 = -1e9, d0 = 1e9, d1 = -1e9, y0 = 1e9, y1 = -1e9; for (const v of p) { const a = Math.atan2(v[0], v[2]) * 57.3, d = Math.hypot(v[0], v[2]); a0 = Math.min(a0, a); a1 = Math.max(a1, a); d0 = Math.min(d0, d); d1 = Math.max(d1, d); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]) }
    let top = 0; const keys = [], fl = x => Math.floor(x);
    for (let a = fl(a0 / 2); a <= fl(a1 / 2); a++) for (let d = fl(d0 / 6); d <= Math.min(fl(d1 / 6), fl(d0 / 6) + 9); d++) for (let y = fl(y0 / 3); y <= Math.min(fl(y1 / 3), fl(y0 / 3) + 9); y++) { const k = (a + 200) * 1e6 + d * 1e3 + y + 9; keys.push(k); top = Math.max(top, layers.get(k) || 0) }
    top = Math.min(top + 1, 40); for (const k of keys) layers.set(k, top); return top;
  };
  // 이웃한 면 찾기: 같은 변을 쓰는 면끼리 이어진 면인지(이음새 없음), 안쪽 구석인지(틈 음영), 바깥 모서리인지(깎인 모서리) 가린다
  const edges = new Map(), q5 = v => Math.round(v * 12), at = v => q5(v[0]) + ',' + q5(v[1]) + ',' + q5(v[2]), edge = (a, b) => { const x = at(a), y = at(b); return x < y ? x + '|' + y : y + '|' + x };
  const plane = p => { let x = 0, y = 0, z = 0; const m = [0, 0, 0]; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); for (let k = 0; k < 3; k++) m[k] += a[k] / p.length }); const l = Math.hypot(x, y, z) || 1, s = (EYE.x - m[0]) * x + (EYE.y - m[1]) * y + (EYE.z - m[2]) * z < 0 ? -1 / l : 1 / l; return { n: [x * s, y * s, z * s], m, area: l / 2 } };
  const solidFace = it => it.t === 'f' && it.m !== 'ground' && it.m !== 'fieldMarks' && it.m !== 'coach' && !/^rgba/.test(it.c) && (it.a ?? 1) >= 1;
  for (const it of items) if (solidFace(it)) { it.q = plane(it.p); it.p.forEach((a, i) => { const k = edge(a, it.p[(i + 1) % it.p.length]); if (!edges.has(k)) edges.set(k, []); edges.get(k).push(it) }) }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // 삼각형 하나: 자리·색·재질 무늬 좌표(m)·바깥 모서리까지의 거리·구석까지의 거리
  const FAR3 = [99, 99, 99, 99], tri = (g, P, c, a, kind, n, uv, ed, co) => { for (let i = 0; i < 3; i++) { const v = P[i]; vert(g, ...v, c, a); g.u.push(uv[i][0], uv[i][1], kind); g.n.push(-n[i][0], n[i][1], n[i][2]); g.e.push(...(ed ? ed[i] : FAR3)); g.c3.push(...(co ? co[i] : FAR3)); g.idx.push(g.pos.length / 3 - 1) } };
  const spread = (n, scale) => { const f = Math.abs(n[1]) > 0.98 ? [1, 0, 0] : [n[2], 0, -n[0]], l = Math.hypot(...f), T = f.map(v => v / l), B = cross3(n, T); return v => [dot3(v, T) / scale, dot3(v, B) / scale] };
  const quad = (g, A, B, C, D, c, kind, scale) => { let n = cross3(sub(B, A), sub(C, A)); const l = Math.hypot(...n); if (l < 1e-6) return; n = n.map(v => v / l); const s = spread(n, scale), N = [n, n, n]; tri(g, [A, B, C], c, 1, kind, N, [A, B, C].map(s)); tri(g, [A, C, D], c, 1, kind, N, [A, C, D].map(s)) };
  items.forEach((it, order) => {
    if (it.t === 'b') { boards.push(it.p); return }
    const ground = it.m === 'ground', flat = Array.isArray(it.p[0]) && it.p.every(v => v[1] < 0.12);
    if (it.t === 's') { if (it.m !== 'ground') texts.push(it); return }
    if (ground && !park.station) return;                                        // 일반 구장의 잔디·흙은 3D 것을 쓴다
    if (it.m === 'rearwall' && !park.station && /^rgba/.test(it.c)) return;     // 백네트는 3D에 있다
    if (it.m === 'fence' && !park.station && it.c === fenceColor) return;       // 담장 본체도 3D 것(광고판)을 쓰고, 색이 다른 구간만 덧붙인다
    if (it.p.length === 4 && Math.abs(it.p[0][0]) === 600 && flat) return;      // 2D의 먼 바닥
    const [c, a0] = cssColor(it.c, exposure, mono), a1 = a0 * (it.a ?? 1), a = park.station ? Math.pow(a1, 2.2) : a1; if (a1 < 0.02) return;   // 검은 바닥 위 반투명 빛: 2D의 밝기에 맞춘다
    const isRoof = it.m === 'roof', floor = flat && (ground || it.m === 'coach' || it.m === 'fieldMarks');
    // 겹친 면은 나중에 그린 것이 이긴다: 순서대로 아주 조금씩 관전 쪽으로 당긴다
    const low = flat && !floor, level = floor || low || it.m === 'solid' ? 0 : layerOf(it.p)   /* solid: 겹치는 면의 간격을 구장 파일이 실제로 띄워 둔 것 */;
    const near = v => { if (low && (it.m === 'back' || it.m === 'rear')) return [v[0], -0.3 + 0.25 * order / items.length, v[2]]; if (floor) return [v[0], 0.03, v[2]]; const dx = v[0], dy = v[1] - EYE.y, dz = v[2] - EYE.z, d = Math.hypot(dx, dy, dz) || 1, pull = 0.02 + level * (0.004 + d * d * 6e-7); return [v[0] - dx / d * pull, v[1] - dy / d * pull + (flat ? 0.02 : 0), v[2] - dz / d * pull] };
    if (it.t === 'f') {
      const p = it.p.map(near), n = p.length, h = n / 2;
      let seat = false; if (it.m === 'bowl' && a === 1 && h % 1 === 0 && h >= 2) { const lo = p[0], up = p[n - 1]; seat = up[1] - lo[1] > 1.8 && Math.hypot(up[0] - lo[0], up[2] - lo[2]) > 3.5 }
      const g = bag(floor ? 'floor' : seat ? 'seat' + it.c : (isRoof ? 'roof' : 'solid') + (a < 1 ? 'A' : '')), k = g.pos.length / 3;
      if (seat) { g.c = it.c; let u = 0; const run = [0]; for (let i = 1; i < h; i++) { u += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]); run.push(u) }
        const base = (Math.atan2(p[0][0], p[0][2]) * 7) % 1, deep = Math.hypot(p[n - 1][0] - p[0][0], p[n - 1][1] - p[0][1], p[n - 1][2] - p[0][2]) / 9;
        p.forEach((v, i) => { vert(g, ...v, c, 1); const top = i >= h; g.uv.push(base + run[top ? n - 1 - i : i] / 14, top ? deep : 0) });
      } else if (!it.q || floor) {
        const far = Math.hypot(p[0][0], p[0][2]), q = it.q || plane(p), s = spread(q.n, Math.max(1, far / 130)), kind = floor || a < 1 ? 0 : kindOf(park, it, false, far);
        for (const t of cutFace(p)) tri(g, t.map(i => p[i]), c, a, kind, [q.n, q.n, q.n], t.map(i => s(p[i]))); return;
      } else {
        const q = it.q, far = Math.hypot(q.m[0], q.m[2]), scale = Math.max(1, far / 130), kind = q.m[1] > 75 && far > 200 && !/roof|bowl/.test(it.m) && HSL.l > 0.7 ? 0 : kindOf(park, it, false, far), cut = cutFace(p);
        // 휘어진 띠는 꼭짓점마다 방향을 고르게 섞는다
        const N = p.map(() => [0, 0, 0]); for (const t of cut) { let m = cross3(sub(p[t[1]], p[t[0]]), sub(p[t[2]], p[t[0]])); if (dot3(m, q.n) < 0) m = m.map(v => -v); for (const i of t) for (let j = 0; j < 3; j++) N[i][j] += m[j] } for (const m of N) { const l = Math.hypot(...m) || 1; for (let j = 0; j < 3; j++) m[j] /= l }
        const plain = spread(q.n, scale); let uv = p.map(plain); if (cut.strip) { let u = 0; const run = [0]; for (let i = 1; i < h; i++) { u += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]); run.push(u) } if (Math.abs(q.n[1]) < 0.9 && u > 30) uv = p.map((v, i) => [run[i >= h ? n - 1 - i : i] / scale, v[1] / Math.max(0.3, Math.sqrt(1 - q.n[1] ** 2)) / scale]) }
        const side = p.map((_, i) => { const A = it.p[i], B = it.p[(i + 1) % n]; let out = 1; for (const o of edges.get(edge(A, B)) || []) { if (o === it) continue; const turn = dot3(o.q.n, q.n); if (turn > 0.93) { out = o.c === it.c ? 0 : Math.min(out, 0.5); continue } const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2]; if (dot3(sub(o.q.m, mid), q.n) > 0.05) return -1; out = Math.min(out, 1) }
          if (out === 1) { let w = cross3(sub(B, A), q.n); if (dot3(w, sub(A, q.m)) < 0) w = w.map(v => -v); if (w[1] / (Math.hypot(...w) || 1) < -0.5) return -1 } return out });   // 1 밝은 모서리, -1 어두운 구석·아랫변, 0·0.5 이어진 면
        if (kind) for (const t of cut) {
          // 네모와 띠의 한 칸은 네 변을, 그 밖의 도형은 삼각형에 닿은 변만 잰다(네모를 나눈 대각선이 드러나지 않게)
          const T3 = t.map(i => p[i]), ed = [[99, 99, 99, 99], [99, 99, 99, 99], [99, 99, 99, 99]], co = [[99, 99, 99, 99], [99, 99, 99, 99], [99, 99, 99, 99]], lo = Math.min(...t), strip = n > 4 && cut.strip;
          const list = n === 4 ? [0, 1, 2, 3] : strip ? [lo, n - 2 - lo, ...(lo === 0 ? [n - 1] : []), ...(lo === h - 2 ? [h - 1] : [])] : [0, 1, 2].map(j => { const x = t[j], y = t[(j + 1) % 3]; return (x + 1) % n === y ? x : (y + 1) % n === x ? y : -1 }).filter(i => i >= 0);
          list.forEach((i, j) => { if (j > 3 || side[i] === 0 || side[i] === 0.5) return; const A = p[i], D = sub(p[(i + 1) % n], A), L = Math.hypot(...D); if (L < 1e-4) return; const to = side[i] > 0 ? ed : co; for (let k = 0; k < 3; k++) to[k][j] = Math.hypot(...cross3(sub(T3[k], A), D)) / L });
          tri(g, T3, c, a, kind, t.map(i => N[i]), t.map(i => uv[i]), ed, co);
        } else for (const t of cut) tri(g, t.map(i => p[i]), c, a, 0, t.map(i => N[i]), t.map(i => uv[i]));
        // 종이처럼 얇은 면에 두께를 준다: 이웃이 없는 가장자리에서 뒤쪽으로 접는다
        if (kind && it.m !== 'bowl' && far < 260 && q.area > 2.5 && n <= 40) { const back = q.n.map(v => -v * (it.m === 'roof' ? 0.5 : 0.4)), dark = c.clone().multiplyScalar(0.7); for (let i = 0; i < n; i++) { const A = p[i], B = p[(i + 1) % n]; if ((edges.get(edge(it.p[i], it.p[(i + 1) % n])) || []).length > 1 || Math.hypot(...sub(B, A)) < 0.4) continue; const add = v => [v[0] + back[0], v[1] + back[1], v[2] + back[2]]; quad(g, A, B, add(B), add(A), dark, kind, scale) } }
        return;
      }
      for (const t of cutFace(p)) g.idx.push(k + t[0], k + t[1], k + t[2]);
      return;
    }
    if (it.m === 'bowl' && it.w < 1) return;   // 좌석 줄은 관중 그림이 대신한다
    const g = bag(floor ? 'floor' : (isRoof ? 'roof' : 'solid') + (a < 1 ? 'A' : '')), p = it.p.map(near), dir = new THREE.Vector3(), eye = new THREE.Vector3(), wide = new THREE.Vector3();
    for (let i = 1; i < p.length; i++) {
      const A = p[i - 1], B = p[i]; dir.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); if (dir.lengthSq() < 1e-6) continue;
      const F = [];
      for (const v of [A, B]) {
        eye.set(v[0] - EYE.x, v[1] - EYE.y, v[2] - EYE.z); const dist = eye.length();
        const w = it.t === 'r' ? it.w : Math.max(floor ? it.w * 0.008 : 0.05, (floor ? 2.6 : 1) * it.w * Math.min(dist, 320) / 1050);   // 화면 굵기 선: 홈에서 볼 때 2D와 같은 굵기
        if (floor) eye.set(0, 1, 0); wide.crossVectors(dir, eye).normalize().multiplyScalar(w / 2);
        F.push([v[0] + wide.x, v[1] + wide.y, v[2] + wide.z], [v[0] - wide.x, v[1] - wide.y, v[2] - wide.z]);
      }
      const [a0, a1, b0, b1] = F, far = Math.hypot(A[0], A[2]), beam = !floor && !flat && a === 1 && far < 300, kind = beam ? kindOf(park, it, true, far) : 0, n = eye.set(EYE.x - A[0], EYE.y - A[1], EYE.z - A[2]).normalize().toArray(), w = Math.hypot(...sub(a0, a1)), L = dir.length(), N = [n, n, n];
      const E1 = kind && w > 0.3 ? [[0, w, 99, 99], [w, 0, 99, 99], [0, w, 99, 99]] : null, E2 = E1 && [[w, 0, 99, 99], [w, 0, 99, 99], [0, w, 99, 99]];
      tri(g, [a0, a1, b0], c, a, kind, N, [[0, w], [0, 0], [L, w]], E1); tri(g, [a1, b1, b0], c, a, kind, N, [[0, 0], [L, 0], [L, w]], E2);
      if (it.t === 'r' && beam && w > 0.12) {   // 실제 굵기가 있는 선은 네모난 보·기둥으로
        const deep = Math.min(w, 1.2), add = v => [v[0] - n[0] * deep, v[1] - n[1] * deep, v[2] - n[2] * deep], dim = c.clone().multiplyScalar(0.72);
        quad(g, a0, b0, add(b0), add(a0), dim, kind, 1); quad(g, a1, b1, add(b1), add(a1), dim, kind, 1); quad(g, a0, a1, add(a1), add(a0), dim, kind, 1); quad(g, b0, b1, add(b1), add(b0), dim, kind, 1);
      }
    }
  });
  const own = m => { stadiumResources.add(m); return m };
  for (const [key, g] of groups) {
    if (!g.idx.length) continue;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3)); geo.setIndex(g.idx);
    const opt = { side: THREE.DoubleSide, fog: false, toneMapped: false }; let m;
    if (g.c) {
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
      const c = new THREE.Color(...['r', 'g', 'b'].map(k => cssColor(g.c, exposure, mono)[0][k])), base = new THREE.Color(g.c), dark = base.clone().multiplyScalar(0.8);
      const lum = Math.max(0.35, Math.min(1, (c.r + c.g + c.b) / Math.max(0.02, base.r + base.g + base.b)));
      const crowd = crowdTex(['#' + base.getHexString(), '#' + dark.getHexString()]); if (mono) fadeTex(crowd, mono);
      m = parkTextureMaterial(crowd, { ...opt, color: new THREE.Color(lum, lum, lum) }, true);
      if (mono) m.color.multiplyScalar(0.85); if (park.station) m.color.multiplyScalar(park.th.turf ? 0.75 : 0.45);   // 2D의 어두운 회색 좌석
    } else {
      geo.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 4));
      const see = key === 'floor' || key.endsWith('A');
      m = own(new THREE.MeshBasicMaterial({ ...opt, vertexColors: true, transparent: see, depthWrite: !see, forceSinglePass: key === 'floor' }));
      if (!see) { surfaced(m); for (const [name, list, size] of [['aU', g.u, 3], ['aE', g.e, 4], ['aC', g.c3, 4], ['aN', g.n, 3]]) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, size)) }
    }
    const mesh = new THREE.Mesh(geo, m); mesh.renderOrder = key === 'floor' ? -2 : key.endsWith('A') ? -1 : -5;
    (key.startsWith('roof') ? roof : root).add(mesh);
  }
  for (const it of texts) {
    const w = 512, h = 96, t = canvasTex(w, h, g => { g.clearRect(0, 0, w, h); g.font = '700 70px "Black Han Sans", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 9; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(it.s, w / 2, h / 2, w - 20); g.fillStyle = it.c; g.fillText(it.s, w / 2, h / 2, w - 20) });
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    const high = it.h * 1.35, m = new THREE.Mesh(new THREE.PlaneGeometry(high * w / h, high), parkTextureMaterial(t, { alphaTest: 0.4, side: THREE.DoubleSide, fog: false, toneMapped: false, depthFunc: THREE.AlwaysDepth }, true)); m.renderOrder = -4;
    const d = Math.hypot(it.p[0], it.p[2]) || 1; m.position.set(-it.p[0] * (1 - 0.9 / d), it.p[1], it.p[2] * (1 - 0.9 / d)); m.lookAt(0, it.p[1], 0); root.add(m);
  }
  if (roof.children.length) { root.add(roof) }
  return { root, boards };
}

// Stadium-only batching. An instanced mesh owns its geometry and instance buffer.
function parkBoxes(group, boxes, material, soft) {
  if (!boxes.length) return;
  if (soft) { for (const [x, y, z, w, h, d, yaw = 0] of boxes) { const m = new THREE.Mesh(softBox(w, h, d, soft), material); m.position.set(x, y, z); m.rotation.y = yaw; m.castShadow = m.receiveShadow = true; group.add(m) } return }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, boxes.length);
  const matrix = new THREE.Matrix4();
  boxes.forEach(([x, y, z, w, h, d, yaw = 0], i) => {
    matrix.makeRotationY(yaw).scale(new THREE.Vector3(w, h, d)).setPosition(x, y, z);
    mesh.setMatrixAt(i, matrix);
  });
  mesh.computeBoundingSphere();
  group.add(mesh);
}

// ---------- 선수 ----------
const UNIT_CYL = new THREE.CylinderGeometry(0.82, 1, 1, 16, 1, false);   // 위(b쪽)가 조금 가는 팔다리
const TORSO_GEO = new THREE.CylinderGeometry(1.12, 0.84, 1, 20, 1, false);   // 가슴이 넓고 허리가 좁은 몸통
const UNIT_SPH = new THREE.SphereGeometry(1, 18, 12);
const CAP_GEO = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const BRIM_GEO = new THREE.CylinderGeometry(1, 1, 0.12, 14, 1, false, -Math.PI / 2, Math.PI);
const RING_GEO = new THREE.RingGeometry(0.42, 0.55, 32).rotateX(-Math.PI / 2);

function makeRig() {
  const grp = new THREE.Group(); grp.matrixAutoUpdate = false;
  const parts = [];
  if (LITE) return liteRig(grp);
  const add = (geo) => {
    const m = new THREE.Mesh(geo, toon('#cccccc')); m.matrixAutoUpdate = false; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; grp.add(m); parts.push(m);
    const ol = new THREE.Mesh(geo, outline()); ol.matrixAutoUpdate = false; ol.frustumCulled = false; m.add(ol);   // 외곽선(부모와 같은 변환, 부모가 숨으면 같이 숨음)
    return m;
  };
  for (let i = 0; i < 28; i++) add(UNIT_CYL);
  for (let i = 0; i < 26; i++) add(UNIT_SPH);
  const cap = add(CAP_GEO), brim = add(BRIM_GEO), torso = add(TORSO_GEO);
  const ring = new THREE.Mesh(RING_GEO, new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.85, depthWrite: false })); ring.matrixAutoUpdate = false; grp.add(ring);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, color: 0xd8d8d8, polygonOffset: true, polygonOffsetFactor: -2 })); plate.matrixAutoUpdate = false; plate.frustumCulled = false; grp.add(plate);
  scene.add(grp);
  return { grp, cyl: parts.slice(0, 28), sph: parts.slice(28, 54), cap, brim, torso, ring, plate, ci: 0, si: 0 };
}

// 모바일의 먼 선수: 부품을 하나씩 그리지 않고 모양별로 모아 한 번에 그린다(선수 13명도 그리기 호출 5번)
const batches = [], tmpC = new THREE.Color();
function batch(geo, n) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, diffuseColor.rgb, 0.5);\n#include <opaque_fragment>') };   // 그늘에서도 유니폼 색이 회색으로 죽지 않게
  const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; m.setColorAt(0, tmpC.set(0xffffff)); scene.add(m); batches.push(m); return m;
}
let liteB = null, blob = null;
function liteRig(grp) {
  if (!liteB) liteB = { cyl: batch(UNIT_CYL, 420), sph: batch(UNIT_SPH, 390), cap: batch(CAP_GEO, 16), brim: batch(BRIM_GEO, 16), torso: batch(TORSO_GEO, 16) };
  const part = to => ({ to, matrix: new THREE.Matrix4(), material: null, visible: false }), many = (to, n) => Array.from({ length: n }, () => part(to));
  const ring = new THREE.Mesh(RING_GEO, new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.85, depthWrite: false })); ring.matrixAutoUpdate = false; grp.add(ring); scene.add(grp);
  const R = { grp, cyl: many(liteB.cyl, 28), sph: many(liteB.sph, 26), cap: part(liteB.cap), brim: part(liteB.brim), torso: part(liteB.torso), ring, plate: { matrix: new THREE.Matrix4(), material: {}, userData: {}, visible: false }, ci: 0, si: 0 };
  R.parts = [...R.cyl, ...R.sph, R.cap, R.brim, R.torso]; return R;
}
function liteFlush() {
  for (const b of batches) if (b !== blob) b.count = 0;
  for (let i = 0; i < rigUsed; i++) for (const p of rigPool[i].parts) if (p.visible && p.to.count < p.to.instanceMatrix.count) { const k = p.to.count++; p.to.setMatrixAt(k, p.matrix); p.to.setColorAt(k, p.material.color) }
  for (const b of batches) { b.visible = b.count > 0; if (b.visible) { b.instanceMatrix.needsUpdate = true; if (b.instanceColor) b.instanceColor.needsUpdate = true } }
}
// 모바일 그림자: 발밑의 둥근 그림자
let flatGround = false;   // 스페셜 구장 바닥은 2D 색 그대로라 실시간 그림자를 받지 못한다
function blobShadow(p, r) {
  if (!LITE && !flatGround) return;
  if (!blob) { blob = batch(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), 24); blob.material = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }) }
  if (blob.count < 24) { tmpM.makeScale(r, 1, r * 0.7); tmpM.setPosition(p.x, p.y + 0.02, p.z); blob.setMatrixAt(blob.count++, tmpM) }
}
// 모바일 해상도: 1.5배에서 시작해, 1초 평균이 33ms(초당 30장)보다 느리면 한 단계씩 낮춘다
const STEPS = [1.5, 1.25, 1, 0.8]; let step = 0, paceT = 0, paceN = 0, paceSum = 0;
function pace() {
  const now = performance.now(), d = now - paceT; paceT = now; if (d > 250) return;   // 화면을 가렸다 돌아온 틈은 세지 않는다
  paceSum += d; if (++paceN < 45) return;
  if (paceSum / paceN > 33 && step < STEPS.length - 1) { step++; lastD = 0 }
  paceN = 0; paceSum = 0;
}

function segInto(m, a, b, r, rz, material, ax) {   // ax: 넓은 쪽 방향(없으면 화면 가로)
  vY.subVectors(b, a); const L = vY.length(); if (L < 1e-4) { m.visible = false; return }
  vY.divideScalar(L);
  vX.copy(ax || camR); vX.addScaledVector(vY, -vX.dot(vY)); if (vX.lengthSq() < 1e-6) vX.set(0, 0, 1); vX.normalize();
  vZ.crossVectors(vX, vY);
  tmpM.makeBasis(vX.multiplyScalar(r), vY.multiplyScalar(L), vZ.multiplyScalar(rz == null ? r : rz));
  tmpM.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  m.matrix.copy(tmpM); m.material = material; m.visible = true;
}
function ellInto(m, a, b, r, ry, material) {   // a→b 방향으로 길쭉한 타원체(신발·글러브)
  vY.subVectors(b, a); const L = vY.length(); if (L < 1e-4) { m.visible = false; return } vY.divideScalar(L);
  vX.set(0, 1, 0); vX.addScaledVector(vY, -vX.dot(vY)); if (vX.lengthSq() < 1e-6) vX.set(1, 0, 0); vX.normalize(); vZ.crossVectors(vY, vX);
  tmpM.makeBasis(vY.multiplyScalar(L / 2), vX.multiplyScalar(ry), vZ.multiplyScalar(r)); tmpM.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  m.matrix.copy(tmpM); m.material = material; m.visible = true;
}
function sphInto(m, p, r, material, sy) {
  tmpM.makeScale(r, r * (sy || 1), r); tmpM.setPosition(p.x, p.y, p.z); m.matrix.copy(tmpM); m.material = material; m.visible = true;
}

// 이동: 실제로 움직인 방향·속도·거리로 동작 자료를 고르고 걸음을 맞춘다. 한 바퀴(두 걸음)에 나아가는 거리는 속도에 비례한다.
// 시계는 게임 시각을 쓴다. 자리는 게임 시각으로 계산되므로 화면 갱신 시각으로 나누면 속도가 흔들려 걸음이 떨린다
const RUN_ON = 1.5, runPrev = new Map(), v3t = new THREE.Vector3(), v3u = new THREE.Vector3(), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
let clock = 0;
function moveOf(sid, base) {
  const m = runPrev.get(sid), dt = m ? clock - m.at : 0, d = m ? v3t.copy(base).sub(m.p).setY(0).length() : 0;
  if (!m || dt < 0 || dt > 0.6 || d > 4) { const n = { p: base.clone(), d: null, v: 0, vel: new THREE.Vector3(), acc: new THREE.Vector3(), lean: new THREE.Vector3(), w: 0, ph: 0, at: clock, dt: 0, yaw: null, on: false, fresh: true, run: false, f: null, j: null, cut: 0 }; runPrev.set(sid, n); return n }
  m.dt = dt;
  if (dt > 1e-4) {
    v3t.divideScalar(dt); if (v3t.lengthSq() > 121) v3t.setLength(11);
    const first = m.fresh, was = v3u.copy(m.vel); m.vel.lerp(v3t, first ? 1 : 1 - Math.exp(-dt * 13)); m.fresh = false; m.v = m.vel.length();
    m.acc.lerp(first ? was.set(0, 0, 0) : was.subVectors(m.vel, was).divideScalar(dt), 1 - Math.exp(-dt * 9));
    if (m.v > 0.35) m.d = (m.d || new THREE.Vector3()).copy(m.vel).divideScalar(m.v);
    m.on = m.v > (m.on ? RUN_ON * 0.6 : RUN_ON);
    const w = THREE.MathUtils.smoothstep(m.v, 3.8, 6.4) * (/^HR/.test(sid) ? THREE.MathUtils.smoothstep(m.v, 6.5, 8) : 1); m.w = first ? w : m.w + (w - m.w) * (1 - Math.exp(-dt * 6));
    m.ph += d / Math.min(4.6, Math.max(1.5, 0.9 + 0.47 * m.v));
    v3u.copy(m.acc).multiplyScalar(0.03); if (v3u.length() > 0.2) v3u.setLength(0.2); m.lean.lerp(v3u, 1 - Math.exp(-dt * 7));   // 기울기(탄젠트): 가속도에 비례, 최대 약 11도
    m.p.copy(base); m.at = clock;
  }
  if (runPrev.size > 40) for (const [k, v] of runPrev) if (clock - v.at > 3) runPrev.delete(k);
  return m;
}
// 게임이 준 자세가 한 프레임에 크게 바뀌면(준비 → 출발, 포구 → 송구) 새 동작으로 보고 이어 붙인다
function poseCut(m, J) {
  let far = 0; if (m.j) for (const k in J) if (Array.isArray(J[k]) && m.j[k]) far = Math.max(far, Math.hypot(J[k][0] - m.j[k][0], J[k][1] - m.j[k][1]));
  m.j = Object.fromEntries(Object.entries(J).filter(e => Array.isArray(e[1])).map(([k, v]) => [k, v.slice()])); if (far > 0.1) m.cut++; return m.cut;
}
// 몸은 한 번에 뒤돌지 않고 돌아선다(반 바퀴에 약 0.3초)
function faceTo(m, fwd) {
  const y = Math.atan2(fwd.x, fwd.z); if (m.yaw == null || m.dt > 0.3) m.yaw = y;
  else { const e = wrap(y - m.yaw), s = e * (1 - Math.exp(-m.dt * 15)), cap = 13 * m.dt; m.yaw = wrap(m.yaw + Math.max(-cap, Math.min(cap, s))) }
  return fwd.set(Math.sin(m.yaw), 0, Math.cos(m.yaw));
}
// 모션 매칭에 쓸 발 자리와 속도를 남긴다(몸 기준 [왼쪽, 위, 앞], 키 1)
function keepFeet(m, L, R, base, fwd, k) {
  const loc = p => { const x = p.x - base.x, z = p.z - base.z; return [(x * fwd.z - z * fwd.x) / k, (p.y - base.y) / k, (x * fwd.x + z * fwd.z) / k] }, a = loc(L), b = loc(R), f = m.f, dt = f ? clock - f.at : 0;
  const v = (n, o) => dt > 1e-4 && dt < 0.2 ? n.map((x, i) => (x - o[i]) / dt) : null; if (f && dt <= 1e-4) return;
  m.f = { at: clock, L: a, R: b, vL: f && v(a, f.L), vR: f && v(b, f.R) };
}
// 선수는 모았다가 프레임 끝에 그린다. 모델 자리는 투수·타자·포수, 주자, 공을 쫓는 야수, 가까운 순으로 준다
let rigQueue = [];
function rig(cur, J, u, o) {
  if (!frameOpen || !J) return;
  const wp = cur.wp, sid = cur.sid || ''; playersAt.push([-wp[0], wp[2]]); const main = /^(bat|pitch)$/.test(cur.pose || '') || (!sid && (cur.mask || (o && o.mask)));
  rigQueue.push({ cur, J, u, o, k: main ? -1e6 : camera.position.distanceTo(G(wp[0], 1, wp[2], vA)) - (/^(R|HR)/.test(sid) ? 14 : 0) - (o && o.glow ? 12 : 0) - (cur.motion ? 8 : 0) - (sid && Players.holding(sid) ? 4 : 0) });
}
let holds = [], balls = [], heldK = 0, ballPrev = null; const heldOff = new THREE.Vector3();   // 공을 쥔 야수의 글러브·던지는 손 자리
function flushRigs() { const q = rigQueue; rigQueue = []; q.sort((a, b) => a.k - b.k); for (const r of q) drawPlayer(r.cur, r.J, r.u, r.o); flushBalls() }
// 야수 몸 앞에 멈춘 공은 글러브(던지기 직전에는 던지는 손) 안에 둔다. 날아오고 떠나는 공은 그대로 둔다
function flushBalls() {
  const list = balls, H = holds; balls = []; holds = []; const now = clock * 1000;
  if (!list.length) { ballPrev = null; heldK = 0; return }
  const b = list[0], dt = ballPrev ? (now - ballPrev.at) / 1000 : 0, still = ballPrev && dt > 0 && dt < 0.3 && b.p.distanceTo(ballPrev.p) / dt < 2.2; let near = null, nd = 1.7;
  for (const h of H) { const d = Math.hypot(h.base.x - b.p.x, h.base.z - b.p.z); if (d < nd && b.p.y > 0.25 && b.p.y < 2.6) { nd = d; near = h } }
  ballPrev = { p: b.p.clone(), at: now };
  heldK = near && still ? Math.min(1, heldK + dt * 12) : Math.max(0, heldK - dt * 8);
  if (near && still) { const q = near.throwing ? near.hand : near.glove; if (q.y > -50) heldOff.copy(q).sub(b.p); else heldOff.set(0, 0, 0) }
  if (heldK > 0) b.p.addScaledVector(heldOff, heldK);   // 손을 떠난 뒤에는 벌어진 만큼을 잠깐 동안 줄인다
  for (const x of list) putBall(x.p, x.scale, x.trail);
}
const jBlend = new Map();   // 도형 선수: 자세가 바뀌면 0.2초 동안 이어 붙인다
function drawPlayer(cur, J, u, o) {
  o = o || {}; u = u || {};
  const f = o.facing || 1, body = cur.body || {}, bw = body.w || 1, bh = body.h || 1;
  const wp = cur.wp, base = G(wp[0], wp[1] || 0, wp[2], vA.clone());
  // 선수가 보는 방향(등번호·VRM 몸 방향): 타자는 홈플레이트 쪽, 포수는 외야 쪽, 나머지는 홈 쪽. 달리는 선수는 정하지 않음
  let fwd = null; const runner = cur.pose === 'run' || /^(R|HR)/.test(cur.sid || ''), mv = cur.sid ? moveOf(cur.sid, base) : null, lying = !!cur.lying;
  if (cur.pose === 'bat') fwd = new THREE.Vector3(wp[0] > 0 ? 1 : -1, 0, 0);
  else if (cur.face) { fwd = new THREE.Vector3(-cur.face[0], 0, cur.face[1]); if (fwd.lengthSq() < 1e-4) fwd = null; else fwd.normalize() }
  else if ((cur.mask || o.mask) && !(mv && mv.on)) fwd = new THREE.Vector3(0, 0, 1);
  else if (!runner) { fwd = new THREE.Vector3(wp[0], 0, -wp[2]); if (fwd.lengthSq() < 1e-4) fwd = null; else fwd.normalize() }
  if (mv && mv.fresh && runner && (cur.pose === 'run' || cur.hint)) return;   // 장면이 바뀐 첫 프레임: 달리는 방향을 아직 모른다
  if (mv && (cur.motion && cur.motion.seg !== 'loop' || lying)) { if (mv.d && !cur.face && runner) fwd = mv.d.clone() }   // 슬라이딩·송구: 자료 시점은 게임이 정한다
  else if (mv && mv.on && mv.d) {
    fwd = mv.d.clone(); const mirror = !runner && !!cur.who && cur.who.hand === 'L';
    if (!mv.run && mv.f) { const q = Players.matchPhase(mv.w > 0.5 ? 'run_sprint' : 'run_jog', mv.f, mirror, mv.v / Math.max(1.5, 0.9 + 0.47 * mv.v)); if (q != null) mv.ph = q - (mv.w > 0.5 ? Players.syncPhase() : 0) }   // 지금 발 자리에 맞는 걸음부터 달린다
    mv.run = true; cur.motion = { name: 'run_jog', seg: 'loop', t: mv.ph, mix: { name: 'run_sprint', t: mv.ph + Players.syncPhase(), w: mv.w }, mirror, glove: !runner };
  }
  else if (mv) { cur.motion = null; if (runner && !fwd) { fwd = v3t.set(wp[0], 0, 18.4 - wp[2]).clone(); if (fwd.lengthSq() < 0.5) fwd.set(0, 0, 1); fwd.normalize() } }   // 멈춘 주자는 투수 쪽을 본다
  if (mv && !(cur.motion && cur.motion.mix)) mv.run = false;
  if (mv && fwd) faceTo(mv, fwd);
  const backSeen = fwd && fwd.dot(camD) > 0.35 && cur.pose !== 'bat';
  const plateTex = backSeen && cur.who ? numberTex(numberOf(cur.who), u.cap || u.trim || '#1d2a4a') : null;
  // 주자: 눕거나 달리는 자세는 게임 관절의 앞뒤(x)를 달리는 방향에 두고, 서 있는 자세는 x를 몸의 좌우에 둔다
  const rAx = runner && fwd ? fwd : null, ahead = rAx && (lying || mv && mv.on), rSd = rAx ? (ahead ? camD.clone().addScaledVector(rAx, -camD.dot(rAx)).setY(0) : new THREE.Vector3(rAx.z, 0, -rAx.x)) : null;
  if (rSd) { if (rSd.lengthSq() < 1e-4) rSd.set(-rAx.z, 0, rAx.x); rSd.normalize() }
  const P = rAx && ahead ? (q, depth) => { const p = base.clone(); if (!q) return p; p.addScaledVector(rAx, q[0] * S * bw); p.y += q[1] * S * bh; if (depth) p.addScaledVector(rSd, depth); return p }
    : rAx ? (q, depth) => { const p = base.clone(); if (!q) return p; p.addScaledVector(rSd, q[0] * S * bw); p.y += q[1] * S * bh; if (depth) p.addScaledVector(rAx, -depth * 0.25); return p }
    : (q, depth) => { const p = base.clone(); if (!q) return p; p.addScaledVector(camR, q[0] * S * f * bw); p.y += q[1] * S * bh; if (depth) p.addScaledVector(camD, depth); return p };
  let hold = null; if (!runner && cur.pose !== 'bat') holds.push(hold = { base, glove: new THREE.Vector3(0, -99, 0), hand: new THREE.Vector3(0, -99, 0), throwing: !!cur.motion && cur.motion.name === 'throw' && cur.motion.t < 0 });
  if (runner && mv && !mv.on && !cur.motion && !lying && J.haT && cur.pose !== 'stand') J = { ...J, elT: [-0.15, 0.6], haT: [-0.16, 0.44], elG: [0.15, 0.6], haG: [0.16, 0.44] };   // 멈춘 주자는 팔을 내린다
  const pose = 'J' + f + (mv ? '#' + poseCut(mv, J) : '');
  let pm = null;   // 투수·타자: 게임의 3차원 관절(신장 1.85m 기준)을 선수 키에 맞춰 넘긴다
  if (cur.pm) { const Q = {}; for (const [k, p] of Object.entries(cur.pm.J)) { const g = cur.pm.map(p); Q[k] = G(g[0], g[1], g[2]).sub(base).multiplyScalar(bh).add(base) }
    pm = { J: Q, hand: cur.pm.hand, batter: !!cur.pm.batter, t: cur.pm.t, look: new THREE.Vector3(0, 0, cur.pm.face) } }
  { const L = pm && pm.J.anL, Rr = pm && pm.J.anR; blobShadow(L && Rr ? vB.set((L.x + Rr.x) / 2, base.y, (L.z + Rr.z) / 2) : base, 0.42 * bw) }   // 두 발 가운데
  const feet = mv && fwd ? { L: new THREE.Vector3(), R: new THREE.Vector3() } : null, lean = mv && !lying && !(cur.motion && cur.motion.name === 'slide') ? mv.lean : null;
  if (Players.status() === 'ready' && Players.tryRig({ feet, lean, jkey: pose, pm, J, u, o, P, camR, camD, base, fwd, dist: camera.position.distanceTo(base), scale: S * bh, who: cur.who, pose: cur.pose, key: cur.sid || cur.pose || (cur.mask || o.mask ? 'C' : ''), runner: !!rAx, runSid: runner, plate: plateTex, motion: cur.motion, hold })) { if (feet) keepFeet(mv, feet.L, feet.R, base, fwd, S * bh); return }
  drawShape(cur, J, u, o, { mv, lean, pose, P, base, fwd, f, bw, bh, plateTex, hold });
}
function drawShape(cur, J, u, o, { mv, lean, pose, P, base, fwd, f, bw, bh, plateTex, hold }) {
  let R = rigPool[rigUsed]; if (!R) R = rigPool[rigUsed] = makeRig();
  rigUsed++;
  R.grp.visible = true; R.ci = 0; R.si = 0;
  const LK = o.look || {}, skin = toon(LK.skin || '#f0c79c'), skinD = toon(LK.skinD || LK.skin || '#e2b48a');
  const jersey = toon(u.jersey || '#f2f2f2'), pants = toon(u.pants || '#e6e6e6'), sock = toon(u.sock || u.trim || '#1d1d1d'), sleeve = toon(u.sleeve || u.jersey || '#f2f2f2');
  const belt = toon('#1a1a1a'), capM = toon(u.cap || u.trim || '#1d1d1d'), shoe = toon('#151515'), mitt = toon('#5a3417'), batM = toon('#c99a5a');
  // 2D 포즈 관절 → 카메라와 마주 보는 세로 평면 위 3D 점(위의 P: 앞·뒤 팔다리는 깊이를 조금 나눔)
  const nextC = () => R.cyl[R.ci++], nextS = () => R.sph[R.si++];
  const seg = (a, b, wd, m, rz) => segInto(nextC(), a, b, wd * S * 0.5 * bw, rz, m);
  const ball = (p, r, m, sy) => sphInto(nextS(), p, r, m, sy);

  // 관절 점: 동작 자료가 있으면 자료의 3차원 관절, 없으면 게임의 2D 관절
  const M3 = cur.motion && fwd ? Players.jointsAt(cur.motion) : null, solid = fwd && cur.pose !== 'bat', K = {};
  const front = solid ? fwd.clone() : camR.clone().multiplyScalar(f), side = solid ? new THREE.Vector3(fwd.z, 0, -fwd.x) : camR.clone();
  if (M3) {
    const g = cur.motion.mirror ? 'R' : 'L', t = g === 'L' ? 'R' : 'L', at = q => base.clone().addScaledVector(side, q[0] * S * bw).addScaledVector(front, q[2] * S * bw).setY(base.y + q[1] * S * bh);
    for (const [k, n] of [['hip', 'hip'], ['neck', 'neck'], ['head', 'head'], ['shT', 'sh' + t], ['elT', 'el' + t], ['haT', 'ha' + t], ['shG', 'sh' + g], ['elG', 'el' + g], ['haG', 'ha' + g], ['knT', 'kn' + t], ['ftT', 'ft' + t], ['knG', 'kn' + g], ['ftG', 'ft' + g]]) if (M3[n]) K[k] = at(M3[n]);
    K.head.y += 0.03 * S;   // 자료의 머리 점은 목 끝이라 머리 가운데로 올린다
    for (const [k, sd] of [['hT', t === 'L' ? 1 : -1], ['hG', g === 'L' ? 1 : -1]]) K[k] = K.hip.clone().addScaledVector(side, sd * 0.09 * bw);
  } else {
    const ds = { ftT: 0.07, knT: 0.07, ftG: -0.07, knG: -0.07, shG: 0.09, elG: 0.09, haG: 0.09, shT: -0.09, elT: -0.09, haT: -0.09, shB: 0.09, elB: 0.09, shF: -0.09, elF: -0.09, ftB: 0.07, knB: 0.07, ftF: -0.07, knF: -0.07 };
    for (const k in J) if (Array.isArray(J[k])) K[k] = P(J[k], ds[k] || 0);
    K.hT = P(J.hip, 0.042); K.hG = P(J.hip, -0.042);
  }
  if (lean) for (const k in K) K[k].addScaledVector(lean, K[k].y - base.y);   // 무게중심: 출발·정지·회전에 몸을 싣는다
  if (cur.sid) {   // 자세가 바뀌는 순간(출발·정지·송구·슬라이딩)을 이어 붙인다: 다리·골반이 먼저, 팔이 나중에 새 동작에 닿는다
    const key = M3 ? cur.motion.name : pose, L = jBlend.get(cur.sid), B = L && clock >= L.at && clock - L.at < 0.25 ? L : { key, off: null, t: 0, k: null };
    if (B.key !== key) { if (B.k) { B.off = {}; for (const k in K) if (B.k[k]) B.off[k] = B.k[k].clone().sub(K[k]).add(base) } B.t = clock; B.key = key }
    if (B.off) { const t = clock - B.t; if (t >= 0.38) B.off = null; else for (const k in K) if (B.off[k]) K[k].addScaledVector(B.off[k], 1 - Players.soft(t / (/^(ft|kn|hip|hT|hG)/.test(k) ? 0.24 : /^(ha|el)/.test(k) ? 0.38 : 0.31))) }
    B.k = Object.fromEntries(Object.entries(K).map(([k, v]) => [k, v.clone().sub(base)])); B.at = clock; jBlend.set(cur.sid, B);
    if (jBlend.size > 40) for (const [k, v] of jBlend) if (clock - v.at > 3) jBlend.delete(k);
  }
  if (mv && fwd) { const a = K.ftT || K.ftB, b = K.ftG || K.ftF; if (a && b) { const l = v3u.subVectors(a, b).dot(v3t.set(fwd.z, 0, -fwd.x)) > 0, ml = M3 ? !!cur.motion.mirror : l; keepFeet(mv, ml ? a : b, ml ? b : a, base, fwd, S * bh) } }
  if (hold && K.haG && K.haT) { hold.glove.copy(K.haG); hold.hand.copy(K.haT) }
  const legs = [[K.hT, K.knB || K.knT, K.ftB || K.ftT], [K.hG, K.knF || K.knG, K.ftF || K.ftG]];
  const hip = K.hip;
  for (const [H, Kn, F] of legs) {
    if (!Kn || !F) continue;
    const M = Kn.clone().lerp(F, 0.45);
    seg(H, Kn, 0.105, pants); seg(Kn, M, 0.088, pants); seg(M, F, 0.072, sock);
    ball(Kn, 0.088 * S * 0.5 * bw, pants);
    F.y = Math.max(F.y, 0.06);
    // 발끝: 뒤로 찬 발은 정강이에 직각으로 떨어진다
    const shin = F.clone().sub(Kn).normalize(), td = M3 ? front.clone().addScaledVector(shin, -front.dot(shin)) : front.clone(); if (td.lengthSq() < 0.05) td.set(0, 1, 0); td.normalize();
    const heel = F.clone().addScaledVector(td, -0.05 * bw), toe = F.clone().addScaledVector(td, 0.16 * bw); if (!M3) heel.y = toe.y = Math.max(0.05, F.y - 0.01); else { heel.y = Math.max(0.05, heel.y); toe.y = Math.max(0.05, toe.y) }
    ellInto(nextS(), heel, toe, 0.05 * bw, 0.045, shoe);
  }
  // 몸통
  const s1 = K.shB || K.shT, s2 = K.shF || K.shG;
  if (s1 && s2) {
    const M = s1.clone().add(s2).multiplyScalar(0.5), wide = M3 ? s1.clone().sub(s2) : side;
    const tw = (J.shF ? 0.076 : 0.09) * S * bw;
    const chest = hip.clone().lerp(M, 1.04);
    segInto(R.torso, hip.clone().lerp(M, 0.08), chest, tw * 0.92, tw * 0.62, jersey, wide);
    ball(chest, tw * 1.0, jersey, 0.42);
    ball(hip, tw * 0.86, pants, 0.55);
    const bl = hip.clone().lerp(M, 0.06), bh2 = hip.clone().lerp(M, 0.13);
    segInto(nextC(), bl, bh2, tw * 0.9, tw * 0.6, belt, wide);
    // 등번호(등이 카메라 쪽일 때만): 몸통 위쪽 가운데, 카메라 쪽으로 살짝 띄운 판
    if (plateTex) {
      const c = hip.clone().lerp(M, 0.68).addScaledVector(camD, -tw * 0.66), pw = tw * 1.25;
      vX.copy(camR); vY.set(0, 1, 0); vZ.copy(camD).negate();
      tmpM.makeBasis(vX.multiplyScalar(pw), vY.multiplyScalar(pw * 0.86), vZ); tmpM.setPosition(c.x, c.y, c.z);
      R.plate.matrix.copy(tmpM); R.plate.material.map = plateTex; R.plate.material.needsUpdate = R.plate.userData.t !== plateTex; R.plate.userData.t = plateTex; R.plate.visible = true;
    } else R.plate.visible = false;
    // 목·머리
    const nk = K.neck || M.clone().setY(M.y + 0.03 * S), hd = K.head;
    seg(chest, nk, 0.06, skinD);
    const hr = 0.072 * S * bh;
    ball(hd, hr * 0.92, skin, 1.12);
    for (const sd of [-1, 1]) ball(hd.clone().addScaledVector(side, sd * hr * 0.9).setY(hd.y - hr * 0.05), hr * 0.22, skinD, 1.3);   // 귀
    // 모자·헬멧(카메라 반대쪽으로 챙)
    const hm = (o.helmet ? toon(u.helmet || u.cap || '#1d1d1d', { parametricRimColorFactor: new THREE.Color(0xffffff).multiplyScalar(0.55) }) : capM);
    if (!o.mask) {
      tmpM.makeScale(hr * 1.06, hr * 0.95, hr * 1.06); tmpM.setPosition(hd.x, hd.y + hr * 0.12, hd.z); R.cap.matrix.copy(tmpM); R.cap.material = hm; R.cap.visible = true;
      const bf = hd.clone().addScaledVector(front, hr * 0.9); bf.y = hd.y + hr * 0.18;
      tmpM.makeScale(hr * 0.75, hr * 0.5, hr * 0.75); tmpM.setPosition(bf.x, bf.y, bf.z); R.brim.matrix.copy(tmpM); R.brim.material = hm; R.brim.visible = true;
      if (o.helmet) for (const sd of [-1, 1]) ball(hd.clone().addScaledVector(side, sd * hr * 0.8).setY(hd.y - hr * 0.1), hr * 0.42, hm, 1.2);   // 귀 덮개
    } else { R.cap.visible = false; R.brim.visible = false; ball(hd, hr * 1.05, toon('#2a2a2a'), 1.1) }
    // 팔
    const arm = (A, B, C, glove) => {
      if (!A || !B || !C) return;
      const SL = A.clone().lerp(B, 0.62);
      seg(A, SL, 0.078, sleeve); seg(SL, B, 0.06, skin); seg(B, C, 0.052, skin);
      ball(A, 0.082 * S * 0.5 * bw, sleeve); ball(B, 0.05 * S * 0.5 * bw, skin);
      if (glove) { const tip = C.clone().addScaledVector(B.clone().sub(C).normalize(), -(o.mitt ? 0.11 : 0.08) * S); ellInto(nextS(), C, tip, (o.mitt ? 0.06 : 0.045) * S * bw, (o.mitt ? 0.07 : 0.05) * S * bw, mitt) }
      else ball(C, 0.032 * S * bw, skin, 1.15);
    };
    if (K.shB) arm(K.shB, K.elB, K.ha, false);
    if (K.shF) arm(K.shF, K.elF, K.ha, false);
    else { arm(K.shG, K.elG, K.haG, !/^(R|HR)/.test(cur.sid || '')); arm(K.shT, K.elT, K.haT, false) }   // 주자는 글러브를 끼지 않는다
    // 배트
    if (J.bat != null && o.bat && J.ha) {
      const H = P(J.ha, -0.04), dir = new THREE.Vector3().addScaledVector(camR, Math.cos(J.bat) * f); dir.y = Math.sin(J.bat); dir.normalize();
      const knob = H.clone().addScaledVector(dir, -0.05 * S), mid = H.clone().addScaledVector(dir, 0.18 * S), tip = H.clone().addScaledVector(dir, 0.5 * S);
      seg(knob, mid, 0.022, batM); seg(mid, tip, 0.036, batM);
    }
  } else { ball(K.head || P([0, 0.89]), 0.13, skin) }
  // 하이라이트 원(타구를 쫓는 야수)
  if (o.glow) { tmpM.makeTranslation(base.x, 0.03, base.z); R.ring.matrix.copy(tmpM); R.ring.visible = true } else R.ring.visible = false;
  for (let i = R.ci; i < R.cyl.length; i++) R.cyl[i].visible = false;
  for (let i = R.si; i < R.sph.length; i++) R.sph[i].visible = false;
  if (!s1 || !s2) { R.cap.visible = false; R.brim.visible = false; R.torso.visible = false; R.plate.visible = false }
  R.grp.updateMatrixWorld(true);
}

const ballEdge = new THREE.MeshBasicMaterial({ color: 0x10131a, side: THREE.BackSide });
// 공: 2D와 같이 화면에서 최소 크기를 지킨다. 먼 공은 실제 크기로 그리면 1픽셀보다 작아 사라져 보인다.
// 땅에 묻히지 않게 반지름만큼 올리고, 글러브나 몸에 닿은 공이 가려지지 않게 카메라 쪽으로 조금 당겨 그린다(보이는 자리는 같다)
const BALL_PX = 2.7;
function ball(p, scale, trail) {
  if (!frameOpen || !(p && Number.isFinite(p[0] + p[1] + p[2])) || p[1] < -50) return;
  balls.push({ p: G(p[0], p[1], p[2]), scale, trail });
}
let trailMesh = null;
function putTrail(pts, r) {   // 날아가는 공의 꼬리(가까운 순서)
  if (!trailMesh) { trailMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }), 8); trailMesh.frustumCulled = false; scene.add(trailMesh) }
  trailMesh.count = 0; if (pts) for (const [i, p] of pts.slice(0, 8).entries()) { const k = r * (1 - (i + 1) / 9), q = G(p[0], Math.max(p[1], k), p[2], vA); tmpM.makeScale(k, k, k); tmpM.setPosition(q.x, q.y, q.z); trailMesh.setMatrixAt(trailMesh.count++, tmpM) }
  trailMesh.instanceMatrix.needsUpdate = true;
}
function putBall(pos, scale, trail) {
  let m = ballPool[ballUsed];
  if (!m) { const g = new THREE.SphereGeometry(1, 16, 12); m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.5 })); m.castShadow = true; const e = new THREE.Mesh(g, ballEdge); m.add(e); m.userData.edge = e; scene.add(m); ballPool[ballUsed] = m }
  ballUsed++;
  m.position.copy(pos); if (ballUsed === 1) { lastBall.copy(m.position); lastBallAt = 1 }
  const d = Math.max(0.3, camera.position.distanceTo(m.position)), px = d * 2 * Math.tan(camera.fov * D2R / 2) / (lastH || 800);   // 화면 1픽셀에 해당하는 길이(m)
  const r = Math.max(BALL_R * Math.max(1, (scale || 2) * 0.7), BALL_PX * px * (cineCam.on && cineCam.k === 'hr' ? 1.5 : 1));
  m.position.y = Math.max(m.position.y, r);
  blobShadow(vA.set(m.position.x, 0, m.position.z), Math.max(r * 0.9, 0.09 + Math.min(0.2, m.position.y * 0.01)));
  const pull = Math.min(d * 0.25, scale > 2.5 ? 0.55 : 0), k = (d - pull) / d;
  m.position.lerp(camera.position, 1 - k); m.scale.setScalar(r * k); m.userData.edge.scale.setScalar(1 + Math.min(0.35, 0.8 * px / r)); m.visible = true;
  if (trail) putTrail(heldK > 0 ? null : trail, r);
}

// ---------- 카메라 충돌 ----------
// 구장 구조물의 삼각형을 4m 칸에 나눠 담아 두고, 카메라가 벽·관중석·간판 속에 들어가거나 볼 곳을 가리면 가까운 빈자리로 옮긴다.
// 지붕은 카메라가 위로 나가면 숨기므로 빼고, 아주 작은 면(0.2㎡ 미만)과 가는 기둥·난간은 지나쳐도 되게 둔다
const CELL = 4; let camGrid = null, camFix = null; const playersAt = [];
function blockers(root) {
  const cells = new Map(), T = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isMesh || o.material.transparent || o.renderOrder < -8 || o.parent.name === 'indoor-roof' || /Cylinder|Tube/.test(o.geometry.type)) return; const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count;
    for (let e = 0; e < (o.isInstancedMesh ? o.count : 1); e++) for (let i = 0; i < n; i += 3) {
      if (o.isInstancedMesh) o.getMatrixAt(e, tmpM), tmpM.premultiply(o.matrixWorld); else tmpM.copy(o.matrixWorld);
      a.fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(tmpM); b.fromBufferAttribute(P, I ? I.getX(i + 1) : i + 1).applyMatrix4(tmpM); c.fromBufferAttribute(P, I ? I.getX(i + 2) : i + 2).applyMatrix4(tmpM);
      if (vX.subVectors(b, a).cross(vY.subVectors(c, a)).lengthSq() < 0.16 || Math.max(a.y, b.y, c.y) < 0.6) continue;
      const k = T.length / 9; T.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      const f = v => Math.floor(v / CELL), x0 = f(Math.min(a.x, b.x, c.x)), x1 = f(Math.max(a.x, b.x, c.x)), z0 = f(Math.min(a.z, b.z, c.z)), z1 = f(Math.max(a.z, b.z, c.z)); if ((x1 - x0) * (z1 - z0) > 4000) continue;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const q = x * 4096 + z; if (!cells.has(q)) cells.set(q, []); cells.get(q).push(k) }
    }
  });
  camGrid = { cells, T: new Float32Array(T) }; camFix = null;
}
// 선분이 처음 닿는 곳(0~1). 닿지 않으면 1
function blockAt(ax, ay, az, bx, by, bz) {
  if (!camGrid) return 1; const { cells, T } = camGrid, dx = bx - ax, dy = by - ay, dz = bz - az, n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / (CELL * 0.5))), seen = new Set(); let best = 1, last = null;
  for (let i = 0; i <= n; i++) {
    if (i / n > best + 0.6 / n) break; const q = Math.floor((ax + dx * i / n) / CELL) * 4096 + Math.floor((az + dz * i / n) / CELL); if (q === last) continue; last = q;
    for (const k of cells.get(q) || []) {
      if (seen.has(k)) continue; seen.add(k); const o = k * 9, x = T[o], y = T[o + 1], z = T[o + 2], ex = T[o + 3] - x, ey = T[o + 4] - y, ez = T[o + 5] - z, fx = T[o + 6] - x, fy = T[o + 7] - y, fz = T[o + 8] - z;
      const px = dy * fz - dz * fy, py = dz * fx - dx * fz, pz = dx * fy - dy * fx, det = ex * px + ey * py + ez * pz; if (Math.abs(det) < 1e-9) continue;
      const sx = ax - x, sy = ay - y, sz = az - z, u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue;
      const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) continue;
      const t = (fx * qx + fy * qy + fz * qz) / det; if (t > 0 && t < best) best = t;
    }
  }
  return best;
}
const TIGHT = 1.3, AROUND = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
function camClear(p, t) {   // 카메라 둘레 1.3m가 비어 있고, 볼 곳까지의 길 앞쪽 72%에 막힌 것이 없는가
  if (p[1] < 0.4) return false;
  for (const [x, y, z] of AROUND) if (blockAt(p[0], p[1], p[2], p[0] + x * TIGHT, p[1] + y * TIGHT, p[2] + z * TIGHT) < 1) return false;
  if (p[1] < 2.6) for (const q of playersAt) if (Math.hypot(q[0] - p[0], q[1] - p[2]) < TIGHT) return false;
  return blockAt(p[0], p[1], p[2], t[0], Math.max(1.1, t[1]), t[2]) >= 0.72;   // 담장 바로 앞이나 너머를 볼 때는 볼 곳 가까이의 벽을 막힌 것으로 치지 않는다
}
// 게임 좌표의 카메라 자리 p, 볼 곳 t → 막히지 않은 자리. 한 번 정한 이동은 막힐 때까지 지키고, 바뀔 때는 부드럽게 옮긴다
function clearCamera(p, t, scene) {
  if (!camGrid || !p.concat(t).every(Number.isFinite)) return p;
  const T = [-t[0], t[1], t[2]], P = [-p[0], p[1], p[2]], dt = camFix ? Math.max(0, Math.min(0.1, clock - camFix.at)) : 0, cut = !camFix || camFix.scene !== scene;
  const F = camFix = cut ? { scene, at: clock, want: [0, 0, 0, 1], now: [0, 0, 0, 1], free: 0 } : camFix; F.at = clock;
  const put = w => [T[0] + (P[0] - T[0]) * w[3] + w[0], T[1] + (P[1] - T[1]) * w[3] + w[1], T[2] + (P[2] - T[2]) * w[3] + w[2]], home = camClear(P, T);
  F.free = home ? F.free + dt : 0;
  if (home && (cut || F.free > 0.5)) F.want = [0, 0, 0, 1];
  else if (!home && !camClear(put(F.want), T)) {
    // 가까운 순서: 볼 곳 쪽으로 당기기, 위로 올리기, 옆으로 비키기를 섞어 가장 조금 움직이는 빈자리
    const L = Math.hypot(P[0] - T[0], P[2] - T[2]) || 1, sx = -(P[2] - T[2]) / L, sz = (P[0] - T[0]) / L; let best = null, bc = Infinity;
    for (const z of [1, 0.92, 0.84, 0.76, 0.68, 0.6, 0.5, 0.4]) for (const y of [0, 2, 4, 7, 11, 16, -2, -5]) for (const x of [0, 3, -3, 7, -7, 12, -12]) {
      const c = (1 - z) * L * 0.8 + Math.abs(y) * 1.1 + Math.abs(x) * 0.9; if (c >= bc) continue; const w = [sx * x, y, sz * x, z]; if (camClear(put(w), T)) { bc = c; best = w }
    }
    if (best) F.want = best;
  }
  const k = cut ? 1 : 1 - Math.exp(-dt * 7); for (let i = 0; i < 4; i++) F.now[i] += (F.want[i] - F.now[i]) * k;
  let q = put(F.now); if (!cut && !camClear(q, T) && camClear(put(F.want), T)) { F.now = F.want.slice(); q = put(F.now) }   // 옮겨 가는 길이 막히면 화면을 바로 넘긴다
  return [-q[0], q[1], q[2]];
}

// ---------- 시네마틱(3D 전용) ----------
// 홈런: 홈 옆 낮은 자리에서 망원으로 날아가는 공을 쫓는다. 삼진: 투수를 앞쪽 비스듬히 잡고 천천히 다가간다.
const cineCam = { on: false, p: new THREE.Vector3(), t: new THREE.Vector3(), last: 0, k: '' };
const lastBall = new THREE.Vector3(); let lastBallAt = 0;
function cineCamera(c) {
  const now = clock, dt = Math.min(0.1, Math.max(0, now - (cineCam.last || now))); cineCam.last = now;
  const u = Math.min(1, Math.max(0, +c.u || 0)), P = vX, T = vY; let fov = 36;
  if (c.k === 'hr') {
    const b = lastBallAt ? lastBall : G(0, 1, 0, vZ);
    G((c.side || 1) * 16, 2.4, 7, P);   // 파울 지역(베이스 라인 옆) 낮은 자리에서 비스듬히(중견수 뒤 전광판이 공을 가리지 않게) 망원으로 공을 쫓는다(중계 홈런 화면)
    T.copy(b); T.y *= 0.55; const d = Math.max(8, P.distanceTo(b)); fov = Math.min(55, Math.max(26, 2 * Math.atan(34 / d) / D2R));   // 공과 그 아래 외야·담장이 함께 보이게
  } else if (c.k === 'k') {
    const e = u * u * (3 - 2 * u), a = -0.55 + 0.3 * e, r = 6.2 - 1.5 * e;
    G(Math.sin(a) * r, 1.95, 18.4 - Math.cos(a) * r, P); G(0, 1.72, 18.4, T); fov = 30;
  } else { cineCam.on = false; return }
  { const q = clearCamera([-P.x, P.y, P.z], [-T.x, T.y, T.z], 'cine' + c.k); G(q[0], q[1], q[2], P) }
  if (!cineCam.on || cineCam.k !== c.k) { cineCam.p.copy(P); cineCam.t.copy(T); cineCam.on = true; cineCam.k = c.k }
  else { cineCam.p.lerp(P, 1 - Math.exp(-dt * 4)); cineCam.t.lerp(T, 1 - Math.exp(-dt * 9)) }
  camera.position.copy(cineCam.p); camera.up.set(0, 1, 0); camera.lookAt(cineCam.t);
  camera.fov = fov; camera.clearViewOffset(); camera.updateProjectionMatrix();
}

// ---------- 프레임 ----------
let lastW = 0, lastH = 0, lastD = 0;
function begin(s) {
  if (!renderer) return;
  if (glCanvas.style.display === 'none') { glCanvas.style.display = 'block'; paceT = 0; badge.style.display = 'block' }
  const { W, H, cam } = s, DPR = LITE ? Math.min(s.DPR, STEPS[step]) : s.DPR;
  if (W !== lastW || H !== lastH || DPR !== lastD) { renderer.setPixelRatio(DPR); renderer.setSize(W, H, false); if (composer) { composer.setPixelRatio(DPR); composer.setSize(W, H) } lastW = W; lastH = H; lastD = DPR }
  clock = Number.isFinite(s.now) ? s.now : performance.now() / 1000; Players.setClock(clock);
  const pk = s.park || {};
  if (pk.key !== stadiumKey) { stadiumKey = pk.key; buildStadium(pk) }
  if (s.board) drawBoard(s.board);
  // 카메라: 2D 투영(초점거리 fl 픽셀, 화면 중심 높이 cy)과 똑같이 맞춘다
  G(cam.p[0], cam.p[1], cam.p[2], camera.position);
  camera.up.set(-cam.u[0], cam.u[1], cam.u[2]);
  camera.lookAt(-(cam.p[0] + cam.f[0]), cam.p[1] + cam.f[1], cam.p[2] + cam.f[2]);
  camera.fov = 2 * Math.atan(H / 2 / cam.fl) / D2R;
  camera.aspect = W / H;
  camera.setViewOffset(W, H, 0, H * (0.5 - (cam.cy || 0.5)), W, H);
  camera.updateProjectionMatrix();
  camR.set(-cam.r[0], 0, cam.r[2]).normalize();
  camD.set(-cam.f[0], 0, cam.f[2]); if (camD.lengthSq() < 1e-6) camD.set(0, 0, 1); camD.normalize();
  if (s.cine) cineCamera(s.cine); else cineCam.on = false;   // 홈런·삼진: 3D 카메라만 바꾸고 선수 자세 기준(camR·camD)은 게임 카메라를 그대로 쓴다
  // Pull only the roof out of raised in-play shots; spectator/exterior views retain it.
  if (indoorRoof) { indoorRoof.visible = true; if (s.fieldCamera && camera.position.y > 18) { roofRay.set(camera.position, DOWN); indoorRoof.updateMatrixWorld(); indoorRoof.visible = !roofRay.intersectObject(indoorRoof, true).length } }   // 카메라가 지붕 위로 나가면 지붕을 감춘다
  skyMesh.position.copy(camera.position);
  frameOpen = true; rigQueue = []; holds = []; balls = []; rigUsed = 0; ballUsed = 0; playersAt.length = 0; if (blob) blob.count = 0; Players.beginFrame();
}
function end() {
  if (!frameOpen) return;
  flushRigs();
  frameOpen = false;
  for (let i = rigUsed; i < rigPool.length; i++) rigPool[i].grp.visible = false;
  for (let i = ballUsed; i < ballPool.length; i++) ballPool[i].visible = false;
  if (!ballUsed) { lastBallAt = 0; if (trailMesh) trailMesh.count = 0 }   // 이번 프레임에 공이 없으면 시네마틱은 홈을 본다
  Players.endFrame();
  if (LITE) { liteFlush(); pace() }
  try { if (composer) composer.render(); else renderer.render(scene, camera) } catch (e) { console.error('[3D] 렌더 실패, 2D로 돌아갑니다', e); E.failed = true; hide(); announce() }
}
function hide() { frameOpen = false; rigQueue = []; if (glCanvas) glCanvas.style.display = 'none'; if (badge) badge.style.display = 'none' }

E.on = wanted();
ensureReady();

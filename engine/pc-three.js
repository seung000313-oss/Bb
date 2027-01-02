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
import { Pass, FullScreenQuad } from './vendor/addons/postprocessing/Pass.js';
import { ShaderPass } from './vendor/addons/postprocessing/ShaderPass.js';
import { OutputPass } from './vendor/addons/postprocessing/OutputPass.js';
import * as Players from './pc-players.js?v=14.5';
import {localHologramContext,renderHologram} from './hologram-view.js';

const KEY = 'n9_render_3d';
const HOLOGRAM=typeof localHologramContext==='function'&&localHologramContext();
const hologramActive=()=>HOLOGRAM&&window.N9Hologram?.active()===true;
const supportMedia = window.matchMedia('(min-width:900px) and (hover:hover) and (pointer:fine)');
const LITE = !supportMedia.matches;
const S = 1.85;                       // 2D 포즈 단위 1.0 = 선수 키 1.85m (drawRig와 같은 기준)
const BALL_R = 0.0366;
// 실제 구장의 설계 좌표는 그대로 보존하고 곡선·텍스처·픽셀 해상도만 조절.
let quality = 'normal';
const QA = () => ({low:{curve:.7,tex:1,aniso:2,arc:1.5},normal:{curve:1,tex:LITE?1:2,aniso:LITE?2:8,arc:1},high:{curve:LITE?1.5:2,tex:2,aniso:16,arc:.25}}[quality]);
function graphicsQuality(){const q=window.N9Graphics?.().quality;return ['low','normal','high'].includes(q)?q:'normal'}
// High refresh: preserve full player/park meshes and materials. Remove duplicate
// supersampling and reduce only the offscreen effect resolution, not game/UI DPI.
let fastRefresh=false, fieldMotion=false, hrFlight=false, lastShadow=NaN, targetFps=60;
const REFRESH_SCALE=[1,.9,.8,.72,.64];let refreshStep=0,pressure=0,relief=0,perfFrames=0,timerGL=null,timerExt=null,timerPending=null;
function n9FrameBudget(s,fast=fastRefresh){const base=Math.min(s.DPR,quality==='normal'&&LITE?STEPS[step]:quality==='low'?1:quality==='high'&&LITE?2.25:3);
 const pxBudget=targetFps===120?2200000:2800000;
 const native=fast?Math.min(base,Math.max(1,(window.devicePixelRatio||1)),Math.sqrt(pxBudget/Math.max(1,s.W*s.H))):base;
 return quality==='high'?native*REFRESH_SCALE[refreshStep]:native
}
function n9AdjustRefresh(ms){
 // Hysteresis using actual GPU or CPU frame work; a 60Hz monitor alone cannot
 // reduce resolution when the displayed target is 120.
 if(!Number.isFinite(ms)||ms<0)return false;
 const old=refreshStep,frameMs=1000/targetFps;
 if(ms>frameMs*.86){pressure++;relief=0;if(pressure>=3){refreshStep=Math.min(REFRESH_SCALE.length-1,refreshStep+1);pressure=0}}
 else if(ms<frameMs*.42){relief++;pressure=0;if(relief>=15){refreshStep=Math.max(0,refreshStep-1);relief=0}}
 else{pressure=0;relief=0}
 return old!==refreshStep
}
function resetRefresh(){
 refreshStep=0;pressure=relief=perfFrames=0;
 if(timerPending&&timerGL){timerGL.deleteQuery(timerPending);timerPending=null}
}
function perfBegin(){
 if(quality!=='high')return null;
 perfFrames++;
 if(!timerGL){timerGL=renderer.getContext();timerExt=timerGL.getExtension('EXT_disjoint_timer_query_webgl2')}
 if(timerExt&&timerPending&&timerGL.getQueryParameter(timerPending,timerGL.QUERY_RESULT_AVAILABLE)){
   if(!timerGL.getParameter(timerExt.GPU_DISJOINT_EXT)&&n9AdjustRefresh(timerGL.getQueryParameter(timerPending,timerGL.QUERY_RESULT)/1e6))lastD=0;
   timerGL.deleteQuery(timerPending);timerPending=null;
 }
 if(!timerExt||timerPending||perfFrames<18||perfFrames%8)return null;
 const q=timerGL.createQuery();if(!q)return null;timerGL.beginQuery(timerExt.TIME_ELAPSED_EXT,q);return q
}
function perfEnd(q,elapsed){
 if(q){timerGL.endQuery(timerExt.TIME_ELAPSED_EXT);timerPending=q}
 else if(quality==='high'&&!timerExt&&perfFrames>=18&&!(perfFrames%8)&&n9AdjustRefresh(elapsed))lastD=0;
}
function renderDpr(s){return n9FrameBudget(s)}
function configureRefresh(on,fps=targetFps){
 if(on===fastRefresh&&fps===targetFps)return;
 fastRefresh=on;targetFps=fps;resetRefresh();lastD=0;lastShadow=NaN;
 if(!composer)return;
 // 2K or 3K shadow textures retain 7.6cm / 5.1cm field-space texels.
 const shadowSize=on?(fps===30?3072:2048):3072;
 if(sunLight.shadow.mapSize.x!==shadowSize){sunLight.shadow.map?.dispose();sunLight.shadow.map=null;sunLight.shadow.mapSize.set(shadowSize,shadowSize)}
 // FXAA is already the final pass, so redundant MSAA is disabled in the
 // optimized forward pipeline at 30/60/120. High meshes remain unchanged.
 for(const rt of [composer.renderTarget1,composer.renderTarget2]){const samples=on?0:2;if(rt.samples!==samples){rt.samples=samples;rt.dispose()}}
}

const PC_EDITION = (() => { try { return new URLSearchParams(location.search).get('pc') === '1' } catch (e) { return false } })();
function wanted() {
  if(HOLOGRAM)return true;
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
  stats() { return renderer && { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, tex: renderer.info.memory.textures, step, dpr: renderer.getPixelRatio(), players:Players.renderStats(), procedural:rigUsed,fastRefresh,refreshStep,msaa:composer?.renderTarget1.samples??0,shadowUpdates,shadowSize:sunLight?.shadow.mapSize.x,sceneMs:lastSceneMs,batchParts:pcBatchParts,batchDraws:pcBatchDraws,culled:culledRigs,crowdFull:crowdFull/2,crowdFar:crowdFar/2 } },
  figures: true,   // 3D 선수(v12.2부터 켬). index.html의 N9E3.figures와 같은 값이어야 한다
  enabled() { return this.ready && this.on && !this.failed },
  begin, rig, ball, end, hide, clearCamera,
  // Career uses the SAME WebGL renderer and context. Copy before its buffer is presented.
  renderInto(spec, target, submit) {
    if (!this.enabled() || !target || typeof target.drawImage !== 'function' || typeof submit !== 'function') return false;
    try {
      begin(spec); if (!frameOpen) return false;
      submit(this);
      if (!end()) return false;
      target.drawImage(glCanvas, 0, 0, spec.W, spec.H);
      return true;
    } catch (e) { hide(); console.warn('[3D] 수비 화면 렌더 실패, 2D 유지', e); return false }
  },
  lite: LITE,
  supported() { return typeof window.WebGL2RenderingContext === 'function' },
  setEnabled(v) {
    if (v && (!this.supported() || this.failed)) return false;
    this.on = !!v;
    if (v) ensureReady(); else hide();
    if (v && !this.enabled()) this.on = false;
    try { if(!HOLOGRAM)localStorage.setItem(KEY, this.on ? '1' : '0') } catch (e) {}
    announce();
    return this.enabled();
  },
};
window.N9Engine3D = E;

let composer, bloomPass, gradePass, beamPass, finishPass, skyMesh, fillLight, renderer, scene, camera, glCanvas, stadium = null, stadiumKey = '', sunLight, hemi, fieldGroup;
let shadowUpdates=0,lastSceneMs=0;
let flatLook = false, frameOpen = false, rigUsed = 0, ballUsed = 0, indoorRoof = null;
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
// 톤매핑 전 보정: 채도·대비·따뜻한 밝은 부분(유니폼 색은 이 값을 거꾸로 계산해 맞춘다). 영화 색과 비네팅은 FinishShader에서 한다
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, sat: { value: 1.12 }, con: { value: 1.05 }, warm: { value: 0.03 }, vig: { value: 0 } },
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
  glCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:-1;display:none;pointer-events:none' + (LITE ? ';filter:contrast(1.05) saturate(1.08)' : '');   // 모바일의 영화 색은 화면 합성 단계에서 한 번에
  try {
    renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: LITE, alpha: false, powerPreference: 'high-performance' });
  } catch (e) { console.warn('[3D] WebGL을 열 수 없어 2D로 둡니다', e); E.failed = true; return false }
  stage.insertBefore(glCanvas, cv);
  stage.style.isolation = 'isolate';           // 3D 캔버스를 2D 캔버스·HUD 아래에 두기 위한 쌓임 맥락
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.info.autoReset=false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = !LITE;
  renderer.shadowMap.type = THREE.PCFShadowMap;   // r187에서 PCFSoft는 없어져 반지름(radius)으로 부드럽게
  glCanvas.addEventListener('webglcontextlost', e => { e.preventDefault(); E.failed = true; hide(); announce() });
  glCanvas.addEventListener('webglcontextrestored', () => { E.failed = false; timerPending=null;timerGL=timerExt=null;resetRefresh();lastShadow=NaN;stadiumKey = ''; /* 구워 둔 그림자·하늘은 사라졌으므로 구장을 다시 만든다 */ announce() });   // 휴대폰은 앱을 오가면 그래픽 자원을 회수했다가 돌려준다

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, 0.25, 2000);
  hemi = new THREE.HemisphereLight(0xbfd4ff, 0x2c3b24, 0.7);
  scene.add(hemi);
  sunLight = new THREE.DirectionalLight(0xffffff, 2.4);
  sunLight.castShadow = !LITE;
  sunLight.shadow.mapSize.set(3072, 3072); sunLight.shadow.radius = 4;   // PCF: 이웃 칸을 여러 번 재어 경계를 부드럽게
  const sc = sunLight.shadow.camera; sc.left = -78; sc.right = 78; sc.top = 78; sc.bottom = -78; sc.near = 20; sc.far = 480;
  sunLight.shadow.bias = -0.0004; sunLight.shadow.normalBias = 0.02;
  scene.add(sunLight); scene.add(sunLight.target);
  fillLight = new THREE.DirectionalLight(0xdfe6ff, 0.9); fillLight.position.set(-20, 60, 140); scene.add(fillLight);   // 반대편 보조광(그림자 없음): 역광 쪽 관중석·벽이 까맣게 죽지 않게
  fieldGroup = new THREE.Group(); scene.add(fieldGroup);
  skyMesh = makeSky(); scene.add(skyMesh);
  // 화면 효과: 렌더 → 틈 음영·모션 블러 → 빛줄기 → 블룸(조명·공·전광판만 은은하게 번짐) → 색보정 → 톤매핑·sRGB 출력 → 마감(FXAA·영화 색·비네팅·그레인)
  if (!LITE) {
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 2, depthTexture: new THREE.DepthTexture(2, 2) });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new DepthPass());
  beamPass = new BeamPass(); composer.addPass(beamPass);
  bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 0.92); const bloomSize=bloomPass.setSize.bind(bloomPass);bloomPass.setSize=(w,h)=>bloomSize(fastRefresh?Math.max(2,w>>1):w,fastRefresh?Math.max(2,h>>1):h);composer.addPass(bloomPass);
  gradePass = new ShaderPass(GradeShader); composer.addPass(gradePass);
  composer.addPass(new OutputPass());
  finishPass = new ShaderPass(FinishShader); composer.addPass(finishPass);
  }
  Players.setLite(LITE);
  if (E.figures) Players.boot(scene);   // 끄면 선수 모델(PC 약 50MB, 모바일 약 2.6MB)을 내려받지 않는다

  return true;
}

// ---------- 깊이를 쓰는 화면 효과(PC) ----------
// 틈 음영·윤곽: 가까운 면이 막아선 틈·접합부를 어둡게(AO), 앞뒤가 크게 벌어진 경계의 뒤쪽을 살짝 어둡게 해 형태를 떼어 놓는다. 하늘에는 넣지 않는다.
// 모션 블러: 깊이로 되짚은 실제 자리가 지난 프레임 화면의 어디였는지 구해 그 방향으로 흐린다. 카메라가 움직일 때만 걸리고 선수·공은 흐리지 않는다
let sceneDepth = null;
const calmMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
class DepthPass extends ShaderPass {
  constructor() {
    super({ uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, inv: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, scale: { value: 1 }, toPrev: { value: new THREE.Matrix4() }, toWorld: { value: new THREE.Matrix4() }, blur: { value: 0 }, taps: { value: 16 }, keep: { value: Array.from({ length: 16 }, () => new THREE.Vector3(0, -999, 0)) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse, tDepth; uniform mat4 inv, toPrev, toWorld; uniform vec2 px; uniform float scale, blur; uniform int taps; uniform vec3 keep[16];
vec3 at(vec2 u){ u = clamp(u, px * .5, 1. - px * .5); vec4 p = inv * vec4(vec3(u, texture2D(tDepth, u).r) * 2. - 1., 1.); return p.xyz / p.w; }
vec3 nearer(vec3 a, vec3 b){ if (dot(a, a) < 1e-12) return b; if (dot(b, b) < 1e-12) return a; return abs(a.z) < abs(b.z) ? a : b; }
vec3 moved(vec3 c, float depth){
  vec4 q = toPrev * vec4(vec3(vUv, depth) * 2. - 1., 1.); vec2 v = (vUv - (q.xy / q.w * .5 + .5)) * blur; float len = length(v / px); if (len < 1. || q.w <= 0.) return c;
  vec4 w = toWorld * vec4(at(vUv), 1.); for (int i = 0; i < 16; i++) { vec3 d = w.xyz - keep[i]; if (dot(d.xz, d.xz) < 2.2 && d.y > .04 && d.y < 2.9) return c; }
  v *= min(1., 26. / len); vec3 s = c; float n = 1., j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
  for (int i = 0; i < 8; i++) { vec2 u = vUv + v * ((float(i) + .5 + j) / 8. - .5); s += texture2D(tDiffuse, clamp(u, px, 1. - px)).rgb; n += 1.; }
  return s / n;
}
void main(){
  vec4 c = texture2D(tDiffuse, vUv); float depth = texture2D(tDepth, vUv).r; if (blur > 0.) c.rgb = moved(c.rgb, depth); gl_FragColor = c; if (depth > .99999) return;
  vec3 p = at(vUv); float z = -p.z; if (z > 420.) return;
  vec2 X = vec2(px.x, 0.), Y = vec2(0., px.y); vec3 r = at(vUv + X), l = at(vUv - X), t = at(vUv + Y), b = at(vUv - Y);
  vec3 n = cross(nearer(r - p, p - l), nearer(t - p, p - b)); n = dot(n, n) > 0. ? normalize(n) : vec3(0., 0., 1.); if (n.z < 0.) n = -n;
  float R = mix(.55, 1.6, smoothstep(10., 90., z)), rad = clamp(R * scale / z, 2.5, 46.), sum = 0.;
  for (int i = 0; i < 16; i++) { if(i>=taps)break; float a = float(i) * 2.39996, q = sqrt((float(i) + .5) / float(taps)); vec3 v = at(vUv + vec2(cos(a), sin(a)) * q * rad * px) - p; float d = dot(v, v); sum += max(0., dot(v, n) - .02 - z * .0016) / (d + .06) * R * (1. - smoothstep(R * R * .6, R * R * 2.5, d)); }
  float ao = 1. - min(.5, sum / float(taps) * .95) * (1. - smoothstep(160., 400., z));
  float gap = max(max(r.z, l.z), max(t.z, b.z)) - p.z, rim = smoothstep(.02, .07, gap / z) * step(1.2, gap) * .3;   // 앞에 선 물체 바로 뒤쪽
  gl_FragColor.rgb = c.rgb * ao * (1. - rim);
}` });
    this.now = new THREE.Matrix4(); this.last = null; this.eye = new THREE.Vector3(); this.look = new THREE.Vector3(); this.at = 0;
  }
  render(r, write, read, ...rest) {
    const u = this.uniforms; sceneDepth = u.tDepth.value = read.depthTexture; u.inv.value.copy(camera.projectionMatrixInverse); u.px.value.set(1 / read.width, 1 / read.height); u.scale.value = camera.projectionMatrix.elements[5] * read.height / 2;
    // 화면이 바뀐 순간(먼 거리 이동·큰 회전)과 멈춘 카메라에는 걸지 않는다. 초당 장 수가 달라도 흐림 길이는 약 1/110초 분량이다
    this.now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); camera.getWorldDirection(vZ); const dt = clock - this.at, jump = !this.last || dt <= 0 || dt > 0.12 || this.eye.distanceTo(camera.position) > 120 * dt + 0.5 || this.look.dot(vZ) < 0.985;
    u.taps.value=fastRefresh?8:16;u.blur.value = jump || calmMotion || fieldMotion || fastRefresh ? 0 : Math.min(1, 0.009 / dt); if (u.blur.value) u.toPrev.value.copy(this.now).invert().premultiply(this.last);
    u.toWorld.value.copy(camera.matrixWorld); u.keep.value.forEach((v, i) => { const p = playersAt[i]; p ? v.set(-p[0], 0, p[1]) : v.set(0, -999, 0) }); if (lastBallAt) u.keep.value[15].copy(lastBall).setY(lastBall.y - 1.2);
    if (dt) { this.last = (this.last || new THREE.Matrix4()).copy(this.now); this.eye.copy(camera.position); this.look.copy(vZ); this.at = clock }
    super.render(r, write, read, ...rest);
  }
}
// 빛줄기: 조명탑에서 나온 빛이 옅은 안개를 지나며 보이는 모양. 눈에서 나간 시선이 빛의 원뿔을 지나는 만큼 더하고, 앞에 선 물체의 깊이에서 멈춘다. 절반 해상도로 계산한다
const LAMPS = 6, BEAM = 0.44;   // 한 번에 계산하는 조명탑 수, 원뿔 반각(라디안)
const beamU = { lamp: { value: Array.from({ length: LAMPS }, () => new THREE.Vector3()) }, aim: { value: Array.from({ length: LAMPS }, () => new THREE.Vector3(0, -1, 0)) }, count: { value: 0 }, power: { value: 0 }, tint: { value: new THREE.Color(1, 0.94, 0.8) }, time: { value: 0 } };
class BeamPass extends Pass {
  constructor() {
    super(); this.needsSwap = false; this.half = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
    const vertexShader = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
    this.fog = new THREE.ShaderMaterial({ vertexShader, depthTest: false, depthWrite: false, uniforms: { ...beamU, tDepth: { value: null }, inv: { value: new THREE.Matrix4() }, cam: { value: new THREE.Matrix4() }, taps: { value: 12 } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 inv, cam; uniform vec3 lamp[${LAMPS}], aim[${LAMPS}], tint; uniform int count, taps; uniform float power, time;
float h3(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
void main(){
  vec4 q = inv * vec4(vec3(vUv, texture2D(tDepth, vUv).r) * 2. - 1., 1.); vec3 o = cam[3].xyz, e = (cam * vec4(q.xyz / q.w, 1.)).xyz - o; float far = min(length(e), 600.); e = normalize(e);
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), sum = 0.;
  for (int i = 0; i < ${LAMPS}; i++) { if (i >= count) break;
    vec3 L = lamp[i], A = aim[i], m = o - L; float b = dot(m, e), c = dot(m, m) - 105. * 105., d = b * b - c; if (d <= 0.) continue; d = sqrt(d);
    float t0 = max(0., -b - d), t1 = min(far, -b + d); if (t1 <= t0) continue; float dt = (t1 - t0) / float(taps);
    vec3 S = normalize(cross(A, vec3(0., 1., 0.))), U = cross(S, A);
    for (int k = 0; k < 12; k++) { if(k>=taps)break; vec3 p = o + e * (t0 + (float(k) + jit) * dt), v = p - L; float r = length(v); v /= max(r, .01); float ca = dot(v, A), in1 = smoothstep(${Math.cos(BEAM).toFixed(4)}, ${Math.cos(BEAM * 0.55).toFixed(4)}, ca); if (in1 <= 0.) continue;
      vec2 g = vec2(dot(v, S), dot(v, U)) / max(ca, .1); float rays = .1 + 1.5 * smoothstep(.42, .78, n3(vec3(g * 12., float(i) * 7.)));   // 등이 여러 개라 빛이 여러 갈래로 나뉜다
      sum += in1 * rays * (.55 + .9 * n3(p * .045 + vec3(time * .05, 0., time * .03))) * (1. - smoothstep(35., 105., r)) * smoothstep(2., 22., length(p - o)) / (7. + r * r * .02) * dt; }
  }
  gl_FragColor = vec4(tint * sum * power, 1.);
}` });
    this.mix = new THREE.ShaderMaterial({ vertexShader, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { t: { value: this.half.texture }, px: { value: new THREE.Vector2() } },
      fragmentShader: 'varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(t, vUv + vec2(x, y) * px * 1.3).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); gl_FragColor = vec4(c / 16., 1.); }' });
    this.quad = new FullScreenQuad(this.fog);
  }
  setSize(w, h) { const shift=fastRefresh?2:1,a = Math.max(1, w >> shift), b = Math.max(1, h >> shift); this.half.setSize(a, b); this.mix.uniforms.px.value.set(1 / a, 1 / b) }
  render(r, write, read) {
    if (!sceneDepth) return; const u = this.fog.uniforms; u.taps.value=fastRefresh?6:12;u.tDepth.value = sceneDepth; u.inv.value.copy(camera.projectionMatrixInverse); u.cam.value.copy(camera.matrixWorld); u.time.value = clock % 1000;
    r.setRenderTarget(this.half); this.quad.material = this.fog; this.quad.render(r); const auto = r.autoClear; r.autoClear = false; r.setRenderTarget(read); this.quad.material = this.mix; this.quad.render(r); r.autoClear = auto;
  }
}
// 마감: 톤매핑이 끝난 화면에 계단 지우기(FXAA) → 영화 색(명암 곡선·그늘은 푸르게 밝은 곳은 따뜻하게·형광빛 초록 누르기) → 비네팅 → 필름 그레인(초당 24장)
const FinishShader = {
  uniforms: { tDiffuse: { value: null }, px: { value: new THREE.Vector2(1, 1) }, look: { value: 1 }, vig: { value: 0.3 }, grain: { value: 0.022 }, frame: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec2 px; uniform float look, vig, grain, frame;
const vec3 W = vec3(.299, .587, .114);
vec3 tap(vec2 o){ return clamp(texture2D(tDiffuse, vUv + o * px).rgb, 0., 1.); }
vec3 fxaa(){
  vec3 m = tap(vec2(0.)); float a = dot(tap(vec2(-1., -1.)), W), b = dot(tap(vec2(1., -1.)), W), c = dot(tap(vec2(-1., 1.)), W), d = dot(tap(vec2(1., 1.)), W), e = dot(m, W);
  vec4 o = vec4(dot(tap(vec2(0., -1.)), W), dot(tap(vec2(0., 1.)), W), dot(tap(vec2(-1., 0.)), W), dot(tap(vec2(1., 0.)), W)); float lo = min(e, min(min(o.x, o.y), min(o.z, o.w))), hi = max(e, max(max(o.x, o.y), max(o.z, o.w)));   // 위아래·양옆으로 맞닿은 경계만 다듬는다(점처럼 작은 불빛이 X자로 번지지 않게)
  if (hi - lo < max(.045, hi * .11)) return m;
  // Do not blur an isolated, opaque bright pixel into the background (a far
  // baseball or a physically small stadium light). Normal edges retain FXAA.
  if(e>.88&&max(max(o.x,o.y),max(o.z,o.w))<e-.23)return m;
  vec2 g = vec2(-((a + b) - (c + d)), (a + c) - (b + d)); g = clamp(g / (min(abs(g.x), abs(g.y)) + max((a + b + c + d) * .03125, .0078)), -6., 6.);
  vec3 p = .5 * (tap(g * -.1667) + tap(g * .1667)), q = p * .5 + .25 * (tap(g * -.5) + tap(g * .5)); float l = dot(q, W); return mix(m, l < lo || l > hi ? p : q, .7);
}
float rnd(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 film(vec3 c){
  float l = dot(c, W), g = max(0., c.g - max(c.r, c.b)); c += vec3(.16, -.13, .02) * g;
  c = mix(c, c * c * (3. - 2. * c), .26); float s = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); l = dot(c, W); c = mix(vec3(l), c, 1.1 - .16 * s);
  return c + vec3(-.012, .002, .02) * (1. - l) * (1. - l) + vec3(.022, .009, -.02) * l * l;
}
void main(){
  vec3 c = fxaa(); c = mix(c, film(c), look); vec2 d = (vUv - .5) * vec2(1., .92); c *= 1. - vig * smoothstep(.3, .8, length(d));
  float n = rnd(gl_FragCoord.xy + frame * vec2(37.2, 17.9)) + rnd(gl_FragCoord.xy + frame * vec2(11.7, 53.1) + 19.) - 1.; c += n * grain * (1. - .55 * dot(c, W));
  gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
}`
};

// ---------- 구장 ----------
function canvasTex(w, h, paint, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(QA().aniso,renderer?.capabilities.getMaxAnisotropy()||1);
  if (rep) t.repeat.set(rep[0], rep[1]);
  return t;
}
function rand(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

// PBR 질감 한 벌: 색 그림과 값 그림을 함께 그린다. 값 그림은 R=높이(노멀 맵으로 바꾼다), G=거칠기, B=금속성이다
function pbr(w, h, paint, power) {
  const q = QA().tex, W = w * q, H = h * q, col = canvasTex(W, H, () => {}), dat = document.createElement('canvas'); dat.width = W; dat.height = H; const a = col.image.getContext('2d'), b = dat.getContext('2d', { willReadFrequently: true });
  a.scale(q, q); b.scale(q, q); paint(a, b, w, h, (y, r, m = 0, k = 1) => `rgba(${y * 255 | 0},${r * 255 | 0},${m * 255 | 0},${k})`);
  const orm = new THREE.CanvasTexture(dat); orm.wrapS = orm.wrapT = THREE.RepeatWrapping; orm.anisotropy = col.anisotropy; stadiumResources.add(orm);
  return { map: col, normalMap: reliefTex(orm, power * q, true), roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 };
}
function grassTex() {   // 타일 하나 6m: 깎은 줄 2개(3m), 잎, 눌린 자국. 줄마다 잎이 누운 방향이 달라 거칠기도 다르다
  return pbr(512, 512, (g, d, w, h, v) => {
    const r = rand(11);
    for (let i = 0; i < 2; i++) { g.fillStyle = i ? '#3d8438' : '#4d9843'; g.fillRect(0, i * h / 2, w, h / 2); d.fillStyle = v(0.42, i ? 0.93 : 0.72); d.fillRect(0, i * h / 2, w, h / 2) }
    g.fillStyle = 'rgba(255,255,255,.045)'; g.fillRect(0, 0, w / 2, h);
    for (let i = 0; i < (LITE ? 9000 : 26000); i++) {
      const x = r() * w, y = r() * h, l = 2 + r() * 5, t = (y < h / 2 ? 0.5 : -0.5) + (r() - 0.5) * 1.6, X = x + Math.sin(t) * l, Y = y + Math.cos(t) * l, up = r(), rough = (y < h / 2 ? 0.7 : 0.9) + (r() - 0.5) * 0.12;
      g.strokeStyle = `rgba(${24 + up * 70},${74 + up * 100},${20 + up * 36},${0.16 + r() * 0.3})`; d.strokeStyle = v(0.2 + up * 0.8, rough, 0, 0.75); for (const k of [g, d]) { k.lineWidth = 0.8 + r() * 0.5; k.beginPath(); k.moveTo(x, y); k.lineTo(X, Y); k.stroke() }
    }
    for (let i = 0; i < 26; i++) { const x = r() * w, y = r() * h, a = 2 + r() * 5, t = r() * 3; g.fillStyle = `rgba(96,84,44,${0.1 + r() * 0.16})`; d.fillStyle = v(0.12, 0.98, 0, 0.5); for (const k of [g, d]) { k.beginPath(); k.ellipse(x, y, a, a * 0.45, t, 0, 7); k.fill() } }   // 파인 잔디
  }, 1.5);
}
function fadeTex(t, amount) {   // 2D의 흑백 톤(채도를 빼고 살짝 누렇게)
  const c = t.image, g = c.getContext('2d'); g.globalCompositeOperation = 'saturation'; g.fillStyle = `rgba(128,128,128,${amount})`; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'color'; g.fillStyle = 'rgba(150,120,80,.18)'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over'; t.needsUpdate = true;
}
function dirtTex() {   // 고른 결(갈퀴 자국), 스파이크 자국, 잔돌, 물기가 남은 얼룩(덜 거칠다)
  return pbr(LITE ? 256 : 512, LITE ? 256 : 512, (g, d, w, h, v) => {
    const r = rand(5), S = w / 256; g.fillStyle = '#b8794a'; g.fillRect(0, 0, w, h); d.fillStyle = v(0.5, 0.94); d.fillRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) { const x = r() * w, y = r() * h, a = (10 + r() * 22) * S, o = g.createRadialGradient(x, y, 0, x, y, a); o.addColorStop(0, 'rgba(92,52,28,.22)'); o.addColorStop(1, 'rgba(92,52,28,0)'); g.fillStyle = o; g.fillRect(0, 0, w, h); const p = d.createRadialGradient(x, y, 0, x, y, a); p.addColorStop(0, v(0.46, 0.76, 0, 0.6)); p.addColorStop(1, v(0.5, 0.94, 0, 0)); d.fillStyle = p; d.fillRect(0, 0, w, h) }
    for (let y = 0; y < h; y += 4 * S) { d.strokeStyle = v(0.34, 0.96, 0, 0.55); g.strokeStyle = 'rgba(96,56,30,.10)'; for (const k of [g, d]) { k.lineWidth = 1.4 * S; k.beginPath(); for (let x = 0; x <= w; x += 8) k.lineTo(x, y + Math.sin(x / w * Math.PI * 4 + y * 0.05) * 1.4 * S); k.stroke() } }
    for (let i = 0; i < 6000 * S; i++) { const t = r(), x = r() * w, y = r() * h, a = 0.6 + r() * 1.6; g.fillStyle = `rgba(${120 + t * 80},${70 + t * 50},${40 + t * 30},${0.25 + r() * 0.3})`; g.fillRect(x, y, a, a); d.fillStyle = v(0.25 + t * 0.6, 0.86 + t * 0.12, 0, 0.7); d.fillRect(x, y, a, a) }
    for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * h, t = r() * 6.3; for (let n = 0; n < 6; n++) { const u = x + Math.cos(t) * (n % 3 - 1) * 3 * S - Math.sin(t) * (n > 2 ? 2 : -2) * S, q = y + Math.sin(t) * (n % 3 - 1) * 3 * S + Math.cos(t) * (n > 2 ? 2 : -2) * S; g.fillStyle = 'rgba(70,38,20,.35)'; d.fillStyle = v(0.06, 0.98); for (const k of [g, d]) { k.beginPath(); k.arc(u, q, 0.8 * S, 0, 7); k.fill() } } }   // 스파이크 자국
    for (let i = 0; i < 160 * S; i++) { const x = r() * w, y = r() * h, a = (0.35 + r() * 0.6) * S; g.fillStyle = `rgba(${176 + r() * 40},${150 + r() * 40},${115 + r() * 40},.8)`; d.fillStyle = v(0.95, 0.7); for (const k of [g, d]) { k.beginPath(); k.arc(x, y, a, 0, 7); k.fill() } }
  }, 2.4);
}
// 잔디·흙 질감은 구장이 바뀌어도 같다. 한 번 만들어 계속 쓴다(흑백 구장은 색을 고치므로 따로 만든다)
const keptSets = new Map();
function kept(name, mono, make) { if (mono) return make(); const key=quality+":"+name; let v = keptSets.get(key); if (!v) { keptSets.set(key, v = make()); for (const t of [v.map, v.normalMap, v.roughnessMap]) t.kept = true } return v }
// 넓은 얼룩: 6m 타일이 되풀이돼 보이지 않게 실제 자리로 닳은 곳·젖은 곳을 섞는다
const GROUND_NOISE = 'varying vec2 vG; float gh(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }\nfloat gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }\n';
function worn(m, turf, track = false) {
  const terrainQuality = quality, terrainLite = LITE;
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'varying vec2 vG;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(position, 1.)).xz + 700.;');
    sh.fragmentShader = GROUND_NOISE + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + (terrainLite ? 'float wA = gn(vG * .16), wB = .5;\n' : 'float wA = gn(vG * .09) * .6 + gn(vG * .31) * .4, wB = gn(vG * 1.3);\n') + (turf ? 'float wear = smoothstep(.6, .85, wA * .8 + wB * .2); diffuseColor.rgb *= .9 + .2 * wA; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.32, 1.04, .8), wear * .55);' : 'float wear = smoothstep(.52, .8, wA); diffuseColor.rgb *= (.92 + .16 * wB) * (1. - .16 * wear);'))
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (terrainQuality === 'low' ? '' : 'float footprint = max(length(dFdx(vG)),length(dFdy(vG))); float detailFade = 1.-smoothstep(.025,.12,footprint); float micro = gn(vG * ' + (turf ? 'vec2(25.,42.)' : 'vec2(38.,38.)') + '); diffuseColor.rgb *= 1. + (micro-.5)*detailFade*' + (turf ? '.19' : track ? '.25' : '.16') + ';'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (wA - .5) * .1' + (turf ? ' + wear * .1' : ' - wear * .1') + ', .3, 1.);');
  };
  m.customProgramCacheKey = () => 'worn14:' + terrainQuality + ':' + terrainLite + ':' + !!turf + ':' + track; return m;
}
function crowdTex(colors, wear) {
  const q = QA().tex; return canvasTex(512 * q, 256 * q, (g, w, h) => {
    g.scale(q, q); w /= q; h /= q; const r = rand(23); g.fillStyle = colors[0] || '#33405c'; g.fillRect(0, 0, w, h);
    const rows = 16, rh = h / rows;
    for (let y = 0; y < rows; y++) {
      g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, y * rh, w, rh * 0.3);
      g.fillStyle = colors[y % colors.length] || '#33405c'; g.fillRect(0, y * rh + rh * 0.55, w, rh * 0.45);
      for (let x = 0; x < w; x += 5 + r() * 3) {
        if (r() < 0.22) continue;
        const shirt = (wear || SHIRTS)[Math.floor(r() * (wear || SHIRTS).length)];
        g.globalAlpha = 0.7 + r() * 0.3; g.fillStyle = shirt; g.fillRect(x, y * rh + rh * 0.35, 4, rh * 0.45); g.globalAlpha = 1;
        g.fillStyle = 'rgba(0,0,0,.26)'; g.fillRect(x + 3, y * rh + rh * 0.35, 1.2, rh * 0.45); g.fillRect(x, y * rh + rh * 0.72, 4, rh * 0.08);   // 사람마다 한쪽 그늘과 앞줄에 가린 그늘
        g.fillStyle = (wear || SKINS)[Math.floor(r() * (wear || SKINS).length)]; g.beginPath(); g.arc(x + 2, y * rh + rh * 0.27, 2, 0, 7); g.fill();
      }
    }
  });
}

function fenceTex(base) {   // 40m가 한 장: 광고판, 2.5m 패드 이음매, 위쪽 금속 레일과 볼트, 긁힌 자국(칠이 벗겨져 금속이 드러난 곳), 공 자국, 흙 튄 자국, 녹물
  const words = ['PLAY BALL', 'SIGNATURE', 'HOME RUN', 'NINE', 'STRIKE', 'DIAMOND'];
  return pbr(LITE ? 1024 : 1536, LITE ? 128 : 192, (g, d, W, H, v) => {
    const k0 = H / 128, w = W / k0, h = 128, r = rand(31), both = [g, d]; both.forEach(k => k.scale(k0, k0)); g.fillStyle = base; g.fillRect(0, 0, w, h); d.fillStyle = v(0.55, 0.62); d.fillRect(0, 0, w, h);
    const cols = ['rgba(255,255,255,.10)', 'rgba(0,0,0,.18)', 'rgba(255,224,102,.14)', 'rgba(120,180,255,.12)'];
    for (let i = 0; i < 4; i++) {
      const x = i * w / 4, a = x + 6, b = w / 4 - 12; g.fillStyle = cols[i]; g.fillRect(a, 16, b, h - 30); d.fillStyle = v(0.72, 0.42); d.fillRect(a, 16, b, h - 30);   // 판은 튀어나오고 매끈하다
      g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(a, 16, b, 2); g.fillRect(a, 16, 1.5, h - 30); g.fillStyle = 'rgba(0,0,0,.34)'; g.fillRect(a, h - 16, b, 2.5); g.fillRect(a + b - 1.5, 16, 2, h - 30);
      g.font = '700 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillText(words[i % words.length], x + w / 8 + 1.5, h / 2 + 4); g.fillStyle = 'rgba(255,255,255,.68)'; g.fillText(words[i % words.length], x + w / 8, h / 2 + 2);
      for (const [px, py] of [[a + 5, 22], [a + b - 5, 22], [a + 5, h - 21], [a + b - 5, h - 21]]) { g.fillStyle = 'rgba(210,214,218,.85)'; d.fillStyle = v(0.98, 0.3, 1); for (const k of both) { k.beginPath(); k.arc(px, py, 1.7, 0, 7); k.fill() } }
    }
    for (let i = 0; i < 16; i++) { const x = i * w / 16; g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x - 1, 0, 2, h); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 1, 0, 1.5, h); d.fillStyle = v(0.06, 0.9); d.fillRect(x - 1.2, 0, 2.4, h) }
    for (let i = 0; i < 2600; i++) { const x = r() * w, y = r() * h, a = 1 + r() * 2; g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.07)'; g.fillRect(x, y, a, 1); d.fillStyle = v(0.4 + r() * 0.35, 0.4 + r() * 0.4, 0, 0.3); d.fillRect(x, y, a, 1) }
    for (let i = 0; i < 150; i++) {   // 긁힌 자국: 깊은 것은 밑의 금속이 드러난다
      const x = r() * w, y = 18 + r() * (h - 26), l = 4 + r() * r() * 46, t = (r() - 0.5) * 1.1, deep = r() < 0.3, p = [x + Math.cos(t) * l, y + Math.sin(t) * l * 0.7], c = [x + (p[0] - x) * 0.5, y + (p[1] - y) * 0.5 + (r() - 0.5) * 6];
      g.strokeStyle = deep ? `rgba(196,200,204,${0.45 + r() * 0.35})` : `rgba(235,235,230,${0.1 + r() * 0.2})`; d.strokeStyle = deep ? v(0.08, 0.32, 0.9) : v(0.35, 0.75); for (const k of both) { k.lineWidth = deep ? 0.9 + r() * 0.7 : 0.6; k.beginPath(); k.moveTo(x, y); k.quadraticCurveTo(...c, ...p); k.stroke() }
    }
    for (let i = 0; i < 26; i++) {   // 공이 맞은 자국: 눌린 자리와 흙 묻은 테
      const x = r() * w, y = 26 + r() * (h - 44), a = 2.4 + r() * 1.4; g.fillStyle = 'rgba(214,196,166,.22)'; g.strokeStyle = 'rgba(70,52,34,.4)'; g.lineWidth = 0.9; d.fillStyle = v(0.2, 0.85); for (const k of both) { k.beginPath(); k.ellipse(x, y, a, a * 0.9, 0, 0, 7); k.fill() } g.beginPath(); g.arc(x, y, a, r() * 6, r() * 6 + 3); g.stroke();
    }
    g.fillStyle = '#9aa1a6'; g.fillRect(0, 0, w, 5); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 0, w, 1.4); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, 5, w, 2); d.fillStyle = v(1, 0.3, 1); d.fillRect(0, 0, w, 5); d.fillStyle = v(0.1, 0.9); d.fillRect(0, 5, w, 1.6);   // 금속 레일
    for (let i = 0; i < 40; i++) { const x = r() * w, l = 8 + r() * 34, o = g.createLinearGradient(0, 6, 0, 6 + l); o.addColorStop(0, `rgba(104,62,34,${0.1 + r() * 0.2})`); o.addColorStop(1, 'rgba(104,62,34,0)'); g.fillStyle = o; g.fillRect(x, 6, 1 + r() * 2, l) }
    const low = g.createLinearGradient(0, h, 0, h * 0.62); low.addColorStop(0, 'rgba(26,18,10,.55)'); low.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = low; g.fillRect(0, h * 0.62, w, h * 0.38);
    for (let i = 0; i < 420; i++) { const x = r() * w, y = h - r() * r() * 40, a = 0.6 + r() * 1.8; g.fillStyle = `rgba(150,104,66,${0.2 + r() * 0.35})`; d.fillStyle = v(0.7, 0.97, 0, 0.7); for (const k of both) { k.beginPath(); k.arc(x, y, a, 0, 7); k.fill() } }
  }, 1.6);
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

// 해: 이닝이 갈수록 홈 뒤쪽으로 돌며 낮아져 그림자가 길어지고 방향이 바뀐다. 밤에는 조명, 입체 모델 구장은 모델의 그림자와 같은 방향이다
let sunMode = null, sunT = null, sunAt = 0, dayNow = 0; const sunDir = new THREE.Vector3(0, 1, 0);
function moveSun(day) {
  if (!sunMode) return; const to = Math.max(0, Math.min(1.1, +day || 0)); if (sunT !== null && (Math.abs(to - sunT) < 1e-4 || sunMode === 'lamp' || sunMode === 'fixed')) return;
  sunT = sunT === null ? to : sunT + (to - sunT) * (1 - Math.exp(-Math.max(0, Math.min(0.2, clock - sunAt)) * 0.8)); sunAt = clock;
  if (sunMode === 'fixed') sunDir.copy(formU.uKey.value); else if (sunMode === 'lamp') sunDir.set(-30, 110, -60).normalize();
  else { const late = sunMode === 'dusk', a = (-104 - 44 * sunT) * D2R, e = (late ? 48 - 21 * sunT : 62 - 34 * sunT) * D2R; sunDir.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)) }
  sunLight.target.position.set(0, 0, 42); sunLight.position.copy(sunDir).multiplyScalar(240).add(sunLight.target.position); surfaceU.uSun.value.copy(sunDir);
}
// 금속에 비치는 하늘: 지금 하늘을 한 번 찍어 거칠기별로 흐려 둔다
function skyLight(park, exposure) {
  const p = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), sky = skyMesh.clone(), g = new THREE.Mesh(new THREE.CircleGeometry(900, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3f7a3a })); sky.position.set(0, 0, 0); g.position.y = -3; s.add(sky, g);
  const rt = p.fromScene(s, 0, 0.5, 2000); p.dispose(); g.geometry.dispose(); g.material.dispose(); stadiumResources.add(rt); return rt.texture;
}

// Generated textures belong to one stadium; don't put them in the shared material cache.
const stadiumResources = new Set();
function parkTextureMaterial(texture, options, basic = false) {
  const Material = basic ? THREE.MeshBasicMaterial : THREE.MeshStandardMaterial;
  const material = new Material({ ...(basic ? {} : { roughness: 0.72, metalness: 0.02 }), map: texture, ...options });
  stadiumResources.add(material); stadiumResources.add(texture);
  return material;
}

// 더그아웃의 콘크리트 골재·브러시드 강철. 양쪽 팀이 같은 텍스처를 공유한다.
function fixtureSurface(steel, env) {
  const set = kept(steel ? 'brushed' : 'aggregate', false, () => pbr(128,128,(g,d,w,h,v) => {
    const r = rand(steel ? 821 : 97);
    g.fillStyle = steel ? '#9ca6ad' : '#454b50'; g.fillRect(0,0,w,h);
    d.fillStyle = v(.5,steel?.44:.93,steel?.65:0); d.fillRect(0,0,w,h);
    for(let i=0; i<(steel?260:1100); i++){
      const x=r()*w, y=r()*h, size=steel?4+r()*32:.4+r()*1.6, shade=r();
      g.fillStyle = shade>.55?'rgba(255,255,255,.055)':'rgba(8,12,18,.14)';
      d.fillStyle = v(.35+shade*.3,steel?.35+.17*shade:.84+.16*shade,steel?.7:0);
      for(const a of [g,d]) a.fillRect(x,y,size,steel?.5:size);
    }
  },steel?.42:.85));
  return parkTextureMaterial(set.map, { ...set, envMap:steel?env:null, envMapIntensity:.45 });
}
let batterEye = null, iceMirror = null;
function addBatterEye(eye) {
  const texture = canvasTex(256, 96, eye.paint);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  const m = parkTextureMaterial(texture, { transparent:true, depthWrite:false, toneMapped:false, fog:false }, true);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(eye.w, eye.h), m);
  pane.rotation.y = Math.PI;
  pane.position.set(0, eye.h / 2, eye.z);
  pane.name = 'batter-eye';
  pane.renderOrder = -.8;
  stadium.add(pane);
  return pane;
}

// 얼음 구장의 정적인 산·수목·물결만 평면에 반사. 타석 앵글이 유지되는 동안
// 한 번 구운 그림을 쓴다. 선수, 공, 전광판, 후처리는 재렌더하지 않는다.
function createIceMirror(built, radius) {
  const map = new THREE.WebGLRenderTarget(384, 192);
  const proxy = new THREE.Scene(), plain = new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.DoubleSide, toneMapped:false });
  built.traverse(o => {
    if (o.name !== 'forms') return;
    const flipped = new THREE.Mesh(o.geometry, plain);
    flipped.scale.y = -1;
    flipped.position.y = .06;
    proxy.add(flipped);
  });
  const fan = [[0,0]];
  for (let a=-45; a<=45; a+=1) fan.push(polar(radius(a)-.25, a));
  const m = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, toneMapped:false, side:THREE.DoubleSide, forceSinglePass:true,
    uniforms:{ imageMap:{value:map.texture} },
    vertexShader:`varying vec4 clip; varying vec3 wp;
      void main(){wp=(modelMatrix*vec4(position,1.)).xyz;clip=projectionMatrix*viewMatrix*vec4(wp,1.);gl_Position=clip;}`,
    fragmentShader:`varying vec4 clip; varying vec3 wp; uniform sampler2D imageMap;
      void main(){
        vec2 uv=.5+.5*clip.xy/clip.w;
        uv.y+=.0018*sin(wp.z*3.+wp.x*.8);
        vec4 refl=texture2D(imageMap,uv);
        float edge=1.-abs(normalize(cameraPosition-wp).y);
        gl_FragColor=vec4(refl.rgb*vec3(.71,.88,1.),refl.a*.16*edge*edge*smoothstep(4.,11.,wp.z));
        #include <colorspace_fragment>
      }`
  });
  const sheet = flatMesh(fan, m, .036);
  sheet.renderOrder = -1.8;
  stadium.add(sheet);
  for(const item of [m,plain,map]) stadiumResources.add(item);
  let projection = null;
  return active => {
    sheet.visible = active;
    if(!active || projection?.equals(camera.projectionMatrix)) return;
    const old = renderer.getRenderTarget(), oldColor = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
    try {
      renderer.setRenderTarget(map); renderer.setClearColor(0x000000,0); renderer.clear();
      renderer.render(proxy,camera); projection = camera.projectionMatrix.clone();
    } finally { renderer.setRenderTarget(old); renderer.setClearColor(oldColor,alpha) }
  };
}
function buildStadium(park) {
  fanLods=[];crowdFull=crowdFar=0;
  if (stadium) {
    const geos=new Set();stadium.traverse(o => { if (o.geometry) geos.add(o.geometry); if (o.isInstancedMesh) o.dispose() });for(const g of geos)if(!stadiumResources.has(g))g.dispose();
    stadiumResources.forEach(r => r.kept || r.dispose());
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
  if (bloomPass) { bloomPass.strength = sky === 'dome' ? 0.05 : night ? 0.14 : 0.04;   // 옮겨 온 간판·전광판이 하얗게 번지지 않을 만큼만
    bloomPass.threshold = night ? 1.05 : 1.1;
  gradePass.uniforms.warm.value = night ? 0.015 : dusk ? 0.05 : 0.03 }
  hemi.color.set(night ? 0x9fb4e0 : 0xdfeaff); hemi.groundColor.set(0x2b3a22); hemi.intensity = night ? 0.8 : 0.9; fillLight.intensity = night ? 1.1 : 0.7;
  sunLight.color.set(night ? 0xfff4e0 : dusk ? 0xffe2c4 : 0xffffff); sunLight.intensity = night ? 2.6 : 3.0;
  sunMode = null;
  flatLook = !!park.station;   // 2D 색을 그대로 옮긴 구장은 영화 색을 절반만
  const station = !!park.station, exposure = renderer.toneMappingExposure, indoor = sky === 'dome' || sky === 'roof';
  if (gradePass) { const u = gradePass.uniforms; u.sat.value = station ? 1 : 1.12; u.con.value = station ? 1 : 1.05; if (station) { u.warm.value = 0; bloomPass.strength = night && th.bloom !== 0 ? 0.04 : 0 } }
  Players.setOutput({ exposure, sat: gradePass ? gradePass.uniforms.sat.value : 1, con: gradePass ? gradePass.uniforms.con.value : 1, flat: LITE, light: (sunLight.intensity + fillLight.intensity * 0.4 + hemi.intensity * 0.6) / Math.PI });   // 유니폼 색을 2D와 맞추는 기준
  surfaceU.uHaze.value.copy(U.hor.value); surfaceU.uFar.value = station ? 0 : 0.18;
  const { root: built, boards } = buildStructures(park, exposure); stadium.add(built);
  batterEye = park.eye ? addBatterEye(park.eye) : null;
  iceMirror = !LITE && quality !== 'low' && String(park.key).startsWith('frozen-river:') ? createIceMirror(built, R) : null;
  sunMode = built.getObjectByName('forms') ? 'fixed' : night || station ? 'lamp' : dusk ? 'dusk' : 'day'; sunT = null; moveSun(dayNow);
  if (sunMode === 'day' || sunMode === 'dusk') built.traverse(o => { if (o.isMesh && !o.material.transparent && o.renderOrder === -5 && !indoor) o.castShadow = true });   // 관중석·지붕 그림자가 이닝이 갈수록 그라운드로 넘어온다
  if (station && !LITE) { const s = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.34, depthWrite: false, fog: false, toneMapped: false })); s.position.set(0, 0.045, 80); s.renderOrder = -1.5; s.receiveShadow = true; stadiumResources.add(s.material); stadium.add(s) }   // 2D 색 바닥에도 실시간 그림자

  const gSet = kept('grass', +th.mono, grassTex), dSet = kept('dirt', +th.mono, dirtTex), gTex = gSet.map, dTex = dSet.map, mono = +th.mono || 0;
  if (mono) [gTex, dTex].forEach(t => fadeTex(t, mono));   // 흑백 사진 톤 구장
  const dirtTone = new THREE.Color(1, 1, 1); if (park.dirt) { const a = new THREE.Color(park.dirt), b = new THREE.Color('#b8794a'); dirtTone.setRGB(a.r / b.r, a.g / b.g, a.b / b.b).multiplyScalar(0.8) }   // 흙 그림의 평균색을 나눠 구장 고유 흙색으로
  // 바닥 면은 거의 같은 높이라 깊이로 가리면 끊겨 보인다: 정한 순서대로 덮어 그린다(구조물보다 먼저)
  const paint = m => { m.depthFunc = THREE.AlwaysDepth; return m };
  let step = 0; const field = m => { m.renderOrder = -9 + 0.1 * step++; stadium.add(m) };
  // 모바일은 화면을 가장 많이 덮는 바닥을 가볍게: 흙은 색+노멀, 잔디는 색만. 담장은 PC와 같이 네 장을 모두 쓴다
  const soil = { ...(LITE ? { normalMap: dSet.normalMap, roughness: 0.93 } : dSet), normalScale: new THREE.Vector2(0.75, 0.75) }, ground3 = (t, o, turf) => worn(parkTextureMaterial(t, o), turf);
  const grass = paint(ground3(gTex, LITE && quality !== 'high' ? { roughness: 0.88 } : { ...gSet, normalScale: new THREE.Vector2(0.42, 0.55) }, true));
  const dirt = paint(ground3(dTex, { ...soil, color: dirtTone })), trackDirt = paint(worn(parkTextureMaterial(dTex, { ...soil, color: new THREE.Color(String(park.key).startsWith('oracle:') ? '#937f68' : '#d9ae87'), roughness: 0.99, normalScale: new THREE.Vector2(.42,.42) }), false, true)), moundDirt = parkTextureMaterial(dTex, { ...soil, color: park.dirt ? dirtTone.clone().multiplyScalar(1.6) : dirtTone });
  const chalk = mat('#f4f4ef', { roughness: 0.6 });

  // 바깥 바닥(파울 지역 잔디)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), new THREE.MeshBasicMaterial({ color: cssColor(park.far || '#123623', exposure, mono)[0], toneMapped: false }));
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
  const fair = [[0, 0]]; for (let a = -45; a <= 45; a += QA().arc) fair.push(polar(R(a), a));
  field(flatMesh(fair, grass, 0.0));
  // 워닝 트랙
  const track = []; for (let a = -45; a <= 45; a += QA().arc) track.push(polar(R(a), a)); for (let a = 45; a >= -45; a -= QA().arc) track.push(polar(R(a) - 4.6, a));
  field(flatMesh(track, trackDirt, 0.006));
  // 내야 흙: 마운드 중심 반지름 29m 원과 파울선 사이
  const inf = [[0, 0]]; for (let a = -45; a <= 45; a += quality==="high"?.5:1.5) { const s = Math.sin(a * D2R), c = Math.cos(a * D2R), d = 18.4 * c + Math.sqrt(29 * 29 - (18.4 * s) ** 2); inf.push(polar(d, a)) }
  field(flatMesh(inf, dirt, 0.008));
  // 내야 잔디(베이스 안쪽)
  if (!park.dirt) field(flatMesh([[0, e * 1.6], [k - e, k], [0, 2 * k - e * 1.3], [-(k - e), k]], grass, 0.012));
  // 홈 주변 흙
  const homeC = []; for (let a = 0; a < 360; a += quality === 'high' ? 3 : 8) homeC.push([Math.sin(a * D2R) * 4.0, Math.cos(a * D2R) * 4.0]);
  field(flatMesh(homeC, dirt, 0.014));
  }
  // 마운드
  const turf = th.turf;   // 스페셜 구장: 마운드 색과 투수판 색이 구장마다 다르고, 무한성은 네모난 단이다
  const moundGeo = turf && turf.square ? new THREE.CylinderGeometry(2.1, 3.4, 0.25, 4) : station ? new THREE.CylinderGeometry(1.0, 2.74, 0.25, 40) : new THREE.LatheGeometry([[2.74,-.125],[2.68,-.115],[2.32,-.08],[1.75,.015],[1.18,.10],[1.0,.125],[0,.125]].map(([r,y])=>new THREE.Vector2(r,y)), quality === 'high' ? 96 : quality === 'normal' ? 64 : 32);
  if (!station) { const pos = moundGeo.attributes.position, uv = moundGeo.attributes.uv; for(let i=0;i<uv.count;i++) uv.setXY(i,pos.getX(i)/6,(pos.getZ(i)+18.4)/6); uv.needsUpdate=true; }
  const mound = new THREE.Mesh(moundGeo, station ? new THREE.MeshBasicMaterial({ color: flatColor(new THREE.Color(turf ? turf.mound : '#090a0c'), exposure), toneMapped: false }) : moundDirt);
  G(0, 0.125, 18.4, mound.position); mound.receiveShadow = true; stadium.add(mound);
  if (station && !LITE) { const m = new THREE.ShadowMaterial({ opacity: 0.34, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), o = new THREE.Mesh(mound.geometry, m); o.position.copy(mound.position); o.renderOrder = -1.4; o.receiveShadow = true; stadiumResources.add(m); stadium.add(o) }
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
  const fuv = []; let flen = 0;
  // The playable fence is built from the exact same height steps and
  // radial endpoints that the 2D director/physical boundary use. No sloped
  // triangles across a tall-wall transition; preserve material/UV continuity.
  const profile=park.fenceProfile?.length?park.fenceProfile:Array.from({length:180},(_,i)=>{
    const a=-45+i*.5,b=a+.5;return {a,b,h:Hh((a+b)/2),ra:R(a),rb:R(b)};
  });
  for(const seg of profile){
    const {a,b,h,ra,rb}=seg,[x,z]=polar(ra,a),[X,Z]=polar(rb,b),k=fp.length/3;
    const hf=(th.special||[]).includes('screen')&&h>5?3:h;
    const len=Math.hypot(X-x,Z-z);
    fp.push(-x,0,z,-x,hf,z,-X,0,Z,-X,hf,Z);
    fuv.push(flen/40,0,flen/40,1,(flen+len)/40,0,(flen+len)/40,1);
    fi.push(k,k+1,k+2,k+1,k+3,k+2);flen+=len;
  }
  fence.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fence.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2)); fence.setIndex(fi); fence.computeVertexNormals();
  const fSet = fenceTex(th.fence || '#1f5f43'), fenceMap = fSet.map; if (mono) fadeTex(fenceMap, mono);
  // 금속이 비칠 주변(하늘)을 한 번 구워 쓴다. 그늘에서도 광고판 색이 읽히게 제 색을 조금 스스로 낸다
  const fm = new THREE.Mesh(fence, parkTextureMaterial(fenceMap, { ...fSet, side: THREE.DoubleSide, normalScale: new THREE.Vector2(0.9, 0.9), envMap: station ? null : skyLight(park, exposure), envMapIntensity: night ? 0.5 : 0.8, emissive: new THREE.Color(1, 1, 1), emissiveMap: fenceMap, emissiveIntensity: 0.3 })); fm.castShadow = true; fm.receiveShadow = true; if (!station) stadium.add(fm);
  // Subtle top cap follows the true stepped top rather than smoothing
  // over the corners. A single mesh, no per-segment draw calls.
  const capP=[],capI=[],capR=.075;
  const capLine=(a,b)=>{
    const d=new THREE.Vector3().subVectors(b,a),n=d.length();if(n<1e-7)return;
    d.multiplyScalar(1/n);const ref=Math.abs(d.y)>.95?new THREE.Vector3(1,0,0):new THREE.Vector3(0,1,0),
      u=new THREE.Vector3().crossVectors(d,ref).normalize(),v=new THREE.Vector3().crossVectors(d,u),base=capP.length/3,N=6;
    for(const p of [a,b])for(let i=0;i<N;i++){const t=i/N*Math.PI*2,q=p.clone().addScaledVector(u,capR*Math.cos(t)).addScaledVector(v,capR*Math.sin(t));capP.push(q.x,q.y,q.z)}
    for(let i=0;i<N;i++){const j=(i+1)%N;capI.push(base+i,base+j,base+N+i,base+j,base+N+j,base+N+i)}
  };
  let prevPad=null;for(const {a,b,h,ra,rb} of profile){
    const [x,z]=polar(ra,a),[X,Z]=polar(rb,b),A=new THREE.Vector3(-x,h+.045,z),B=new THREE.Vector3(-X,h+.045,Z);
    if(prevPad)capLine(prevPad,A);capLine(A,B);prevPad=B;
  }
  if(!turf&&!station&&capP.length){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(capP,3));g.setIndex(capI);g.computeVertexNormals();stadium.add(new THREE.Mesh(g,mat(th.pad||'#ffe066',{emissive:new THREE.Color(th.pad||'#ffe066'),emissiveIntensity:.25})))}
  // 폴
  if (!th.ownPole) [-45, 45].forEach(a => { const [x, z] = polar(R(a), a), p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 22, 8), mat(th.pole || '#ffe066', { emissive: new THREE.Color(th.pole || '#ffe066'), emissiveIntensity: 0.3 })); G(x, 11, z, p.position); stadium.add(p) });

  // 홈 뒤 백네트(그물 무늬, 반투명)와 기둥
  const netTex = canvasTex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(30,30,30,.55)'; g.lineWidth = 2; for (let i = 0; i <= w; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke() } }, [40, 3]);
  const netG = new THREE.BufferGeometry(), np = [], nu = [], ni = []; let nn = 0;
  for (let a = 150; a <= 210; a += 3) { const [x, z] = polar(18.6, a); np.push(-x, 0, z, -x, 9, z); nu.push((a - 150) / 60, 0, (a - 150) / 60, 1); if (nn) ni.push(2 * nn - 2, 2 * nn, 2 * nn - 1, 2 * nn - 1, 2 * nn, 2 * nn + 1); nn++ }
  netG.setAttribute('position', new THREE.Float32BufferAttribute(np, 3)); netG.setAttribute('uv', new THREE.Float32BufferAttribute(nu, 2)); netG.setIndex(ni);
  stadium.add(new THREE.Mesh(netG, parkTextureMaterial(netTex, { transparent: true, side: THREE.DoubleSide, depthWrite: false }, true)));
  for (let a = 150; a <= 210; a += 20) { const [x, z] = polar(18.6, a), pl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 9, 6), mat('#30343a')); G(x, 4.5, z, pl.position); stadium.add(pl) }

  // 더그아웃(1·3루 파울 지역, 지붕+어두운 안쪽)
  const detailed = !!park.eye && !station && !LITE && quality !== 'low';
  const concrete = detailed ? fixtureSurface(false) : mat('#454b50', { roughness: 0.95 });
  const metal = detailed ? fixtureSurface(true,fm.material.envMap) : mat('#9ca6ad', { metalness: 0.42, roughness: 0.48 });
  [-1, 1].forEach(sd => {
    // 내야 관중석 앞 담장에 붙인다: 담장 위 두 점을 잡아 그 선에 나란히
    const L = 22, W0 = park.wall || [], at = t => { const u = sd > 0 ? t : 360 - t, w = W0.reduce((m, v) => Math.abs(v[0] - u) < Math.abs(m[0] - u) ? v : m, W0[0] || [u, 30]); return polar(w[1], u) };
    let t = 60; while (t < 130 && Math.hypot(...at(t)) > 34) t += 4.5;
    const [px, pz] = at(t - 9), [qx, qz] = at(t + 9), cx0 = (px + qx) / 2, cz0 = (pz + qz) / 2; let ix = qz - pz, iz = px - qx; const il = Math.hypot(ix, iz) || 1; ix /= il; iz /= il; if (ix * -cx0 + iz * (15 - cz0) < 0) { ix = -ix; iz = -iz }
    const g = new THREE.Group(); G(cx0 + ix * 2.6, 0, cz0 + iz * 2.6, g.position); g.rotation.y = Math.atan2(-ix, iz);
    // Local +Z faces the diamond on both baselines after rotation.
    const trim = mat(th.fence || '#1f5f43', { roughness: 0.6 });
    const interior = mat('#20252b', { roughness: 0.95 });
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
    const rim = []; for (let a = -45; a <= 45; a += QA().arc) { const [x, z] = polar(R(a), a), d = Math.hypot(x, z) || 1; rim.push([x, z, -x / d, -z / d]) } strip(rim, 1.7, 0.5);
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
      const frame = new THREE.Mesh(softBox(bw + 1.6, bh + 1.6, 1.2, quality === 'high' ? .14 : .07), mat('#1b1f27', { roughness: 0.7 }));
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
  const lit = !indoor && !station && (night || dusk), heads = lit ? lampHeads(park.items || []) : [], around = station || indoor ? null : outskirts(park, R);   // 2D에 조명탑이 없는 야외 구장은 관중석 뒤에 세운다
  if (lit && !heads.length || !indoor && !(park.items || []).length) for (const a of [-60, -25, 25, 60]) {
    const d = around && (park.items || []).length ? around.edge(a) + 7 : R(THREE.MathUtils.clamp(a, -45, 45)) + 30, [x, z] = polar(d, a); if (lit) heads.push([-x, 48.5, z]);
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
  lightBeams(heads, night ? 1 : 0.6, exposure);
  if (around) buildCity(park, around, night ? 2 : dusk ? 1 : 0, exposure);
  indoorRoof = stadium.getObjectByName('indoor-roof') || null;
  fieldGroup.add(stadium);
  blockers(stadium);
  // Bake static transforms once; only camera and animated players update each frame.
  stadium.updateMatrixWorld(true);stadium.traverse(o=>{o.matrixAutoUpdate=false;o.matrixWorldAutoUpdate=false});
  lastShadow=NaN;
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
function reliefTex(t, power, red) {   // red: 값 그림의 R만 높이로 쓴다
  const c = t.image, w = c.width, h = c.height, a = c.getContext('2d').getImageData(0, 0, w, h).data, o = document.createElement('canvas'); o.width = w; o.height = h;
  const g = o.getContext('2d'), out = g.createImageData(w, h), H = (x, y) => { const i = (((y + h) % h) * w + (x + w) % w) * 4; return (red ? a[i] : a[i] * 0.3 + a[i + 1] * 0.6 + a[i + 2] * 0.1) / 255 };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = (H(x - 1, y) - H(x + 1, y)) * power, dy = (H(x, y + 1) - H(x, y - 1)) * power, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4; out.data[i] = (dx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255 }
  g.putImageData(out, 0, 0); const n = new THREE.CanvasTexture(o); n.wrapS = n.wrapT = THREE.RepeatWrapping; n.anisotropy = t.anisotropy; stadiumResources.add(n); return n;
}
// 모서리를 깎은 상자(베이스·더그아웃)
function softBox(w, h, d, b) {
  b = Math.min(b, w * 0.3, h * 0.3, d * 0.3); const s = new THREE.Shape(), x = w / 2 - b, y = h / 2 - b; s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: quality === 'high' ? 3 : LITE ? 1 : 2, steps: 1 }).translate(0, 0, -(d / 2 - b));
}
// ---------- 스페셜 구장 입체 모델 ----------
// 스페셜 구장 8곳의 2D 풍경·담장은 홈을 바라보는 평면 그림이다. 3D에서는 그 그림을 쓰지 않고 같은 자리·같은 색의 입체 모델을 만든다.
// 빛은 한쪽에서 오고, 그림자는 구장을 만들 때 한 번만 구워 둔다(모바일에서도 쓴다). 모델은 구장마다 한 덩어리로 합쳐 한 번에 그린다
const F = { glow: 0, brick: 1, wood: 2, metal: 3, stone: 4, glass: 5, leaf: 6, snow: 7, rock: 8, bark: 10, paint: 11, skin: 12, marble: 13, cloud: 14, sand: 15, earth: 16 };
const seg = n => Math.max(5, Math.round(n * (LITE ? 0.6 : 1)*QA().curve)), v3 = (x, y, z) => new THREE.Vector3(x, y, z), mixv = (a, b, t) => a + (b - a) * t, step01 = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) };
const hash1 = x => { const v = Math.sin(x * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v) }, hash3 = (x, y, z) => hash1(x + y * 57.3 + z * 131.9);
function noise3(x, y, z) { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), m = mixv, h = (i, j, k) => hash3(X + i, Y + j, Z + k); return m(m(m(h(0, 0, 0), h(1, 0, 0), u), m(h(0, 1, 0), h(1, 1, 0), u), v), m(m(h(0, 0, 1), h(1, 0, 1), u), m(h(0, 1, 1), h(1, 1, 1), u), v), w) * 2 - 1 }
const tone = (c, k) => { const n = parseInt(c.slice(1), 16), f = s => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * k))).toString(16).padStart(2, '0'); return '#' + f(16) + f(8) + f(0) }, blend = (a, b, t) => { const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16), f = s => Math.round(mixv((p >> s) & 255, (q >> s) & 255, t)).toString(16).padStart(2, '0'); return '#' + f(16) + f(8) + f(0) };
const flatten = g => { const o = g.index ? g.toNonIndexed() : g; o.computeVertexNormals(); return o };
const S3 = {   // 도형: 바닥이 y=0, 앞면이 +z(홈 쪽)
  box: (w, h, d, b = 0.12) => (b ? softBox(w, h, d, b) : new THREE.BoxGeometry(w, h, d)).translate(0, h / 2, 0),
  cyl: (r0, r1, h, n = 16, rows = 1) => new THREE.CylinderGeometry(r1, r0, h, seg(n), rows).translate(0, h / 2, 0),
  prism: (r0, r1, h, n = 6) => flatten(new THREE.CylinderGeometry(r1, r0, h, n, 1).translate(0, h / 2, 0)),
  lathe: (p, n = 24) => new THREE.LatheGeometry(p.map(q => new THREE.Vector2(q[0], q[1])), seg(n)),
  ball: (a, b = a, c = a, n = 14) => new THREE.SphereGeometry(1, seg(n), seg(n * 0.7)).scale(a, b, c),
  torus: (R, r, n = 24, m = 8, arc = Math.PI * 2) => new THREE.TorusGeometry(R, r, seg(m), seg(n), arc),
  lump(a, b, c, amp = 0.2, id = 1, n = 14, f = 1.6) { const g = new THREE.SphereGeometry(1, seg(n), seg(n * 0.7)), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 1 + amp * noise3(x * f + id * 7.3, y * f + id * 3.1, z * f); P.setXYZ(i, x * k * a, y * k * b, z * k * c) } g.computeVertexNormals(); return g },
  rock(a, b, c, id = 1, fine = 1) { const g = new THREE.IcosahedronGeometry(1, fine), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 1 + 0.34 * noise3(x * 1.9 + id * 5.1, y * 1.9 + id, z * 1.9); P.setXYZ(i, x * k * a, y * k * b, z * k * c) } return flatten(g) },
  ext(p, d, b = 0, holes) { const s = new THREE.Shape(p.map(q => new THREE.Vector2(q[0], q[1]))); for (const h of holes || []) s.holes.push(new THREE.Path(h.map(q => new THREE.Vector2(q[0], q[1])))); return new THREE.ExtrudeGeometry(s, { depth: Math.max(0.01, d - 2 * b), bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: LITE ? 1 : 2, steps: 1 }).translate(0, 0, -d + b) },
  // 굵기가 변하는 곡선 관: 줄기·가지·동물 몸통. rad는 숫자, 함수(t) 또는 [세로, 가로]를 주는 함수
  tube(pts, rad, n = 12, m = 10, sheet) {   // sheet: 폭포·용암처럼 x축으로 넓게 퍼진 물줄기
    const C = new THREE.CatmullRomCurve3(pts.map(p => v3(...p))), N = seg(n), M = seg(m), pos = [], idx = [], T = v3(0, 0, 0), U = v3(0, 0, 0), W = v3(0, 0, 1);
    for (let i = 0; i <= N; i++) { const t = i / N, c = C.getPoint(t); C.getTangent(t, T); if (sheet) W.set(1, 0, 0); else if (Math.abs(T.z) > 0.96) W.set(1, 0, 0); else W.set(0, 0, 1); U.crossVectors(W, T).normalize(); const B = v3(0, 0, 0).crossVectors(T, U).normalize(), r = typeof rad === 'function' ? rad(t) : rad, [a, b] = Array.isArray(r) ? r : [r, r];
      for (let j = 0; j <= M; j++) { const q = j / M * Math.PI * 2, x = Math.cos(q) * a, y = Math.sin(q) * b; pos.push(c.x + U.x * x + B.x * y, c.y + U.y * x + B.y * y, c.z + U.z * x + B.z * y); if (i && j) { const k = i * (M + 1) + j; idx.push(k - M - 2, k - 1, k, k - M - 2, k, k - M - 1) } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g },
  // 가운데가 접힌 잎: 뿌리에서 +y로 올라가다 z 쪽으로 휜다
  leaf(L, w, bend = 0.6, n = 6, fold = 0.25) { const pos = [], idx = [], N = seg(n); for (let i = 0; i <= N; i++) { const t = i / N, a = t * bend * 1.7, y = L * (bend ? Math.sin(a) / (bend * 1.7) : t), z = L * (bend ? (1 - Math.cos(a)) / (bend * 1.7) : 0), q = w * Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.06)) ** 0.8; for (const s of [-1, 0, 1]) pos.push(s * q, y + Math.abs(s) * q * fold * Math.sin(a), z - Math.abs(s) * q * fold * Math.cos(a)); if (i) for (const s of [0, 1]) { const k = i * 3 + s; idx.push(k - 3, k - 2, k + 1, k - 3, k + 1, k) } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g },
};
function forge(park, exposure) {
  const pos = [], nor = [], col = [], uvk = [], cache = new Map(), id = String(park.key || '').split(':')[0], P = (globalThis.NineSpecialParks || []).find(s => s.has(id))?.stadium, K0 = P.knots, A = v3(0, 0, 0), N = v3(0, 0, 0), nm = new THREE.Matrix3(), TM = new THREE.Matrix4(), RM = new THREE.Matrix4();
  const tint = c => { let v = cache.get(c); if (!v) cache.set(c, v = cssColor(c, exposure, 0)[0]); return v };
  const push = (g, M, c, kind) => {
    const G0 = g.attributes.position, G1 = g.attributes.normal, I = g.index, n = I ? I.count : G0.count, fn = typeof c === 'function'; nm.getNormalMatrix(M); let q = fn ? null : tint(c);
    for (let i = 0; i < n; i++) { const k = I ? I.getX(i) : i; A.fromBufferAttribute(G0, k); N.fromBufferAttribute(G1, k); const x = A.x, y = A.y, z = A.z, ax = Math.abs(N.x), ay = Math.abs(N.y), az = Math.abs(N.z); if (fn) q = tint(c(x, y, z, N.x, N.y, N.z));
      if (ay > 0.7) uvk.push(x, z, kind); else if (ax > az) uvk.push(z, y, kind); else uvk.push(x, y, kind);
      A.applyMatrix4(M); N.applyMatrix3(nm).normalize(); pos.push(A.x, A.y, A.z); nor.push(N.x, N.y, N.z); col.push(q.r, q.g, q.b) }
    g.dispose() };
  const spot = M => { const f = (g, c, kind = F.paint, x = 0, y = 0, z = 0, o = {}) => { TM.makeTranslation(x, y, z); if (o.rx || o.ry || o.rz) TM.multiply(RM.makeRotationFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ'))); if (o.s) TM.multiply(RM.makeScale(...(Array.isArray(o.s) ? o.s : [o.s, o.s, o.s]))); push(g, TM.clone().premultiply(M), c, kind); return f };
    f.sub = (x, y, z, ry = 0, s = 1, rz = 0, rx = 0) => spot(M.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'))).multiply(new THREE.Matrix4().makeScale(s, s, s))); return f };
  // 홈에서 거리 r, 각도 a인 자리. +x는 홈에서 볼 때 오른쪽, +z는 홈 쪽
  const at = (r, a, y = 0, ry = 0) => { const s = Math.sin(a * D2R), c = Math.cos(a * D2R), M = new THREE.Matrix4().makeBasis(v3(-c, 0, -s), v3(0, 1, 0), v3(s, 0, -c)).setPosition(-r * s, y, r * c); if (ry) M.multiply(new THREE.Matrix4().makeRotationY(ry)); return spot(M) };
  const gp = (r, a) => v3(-r * Math.sin(a * D2R), 0, r * Math.cos(a * D2R)), walls = [];
  for (let i = 0; i < K0.length - 1; i++) { const a = K0[i], b = K0[i + 1]; if (b[0] - a[0] < 0.1) continue; const p = gp(a[1], a[0]), q = gp(b[1], b[0]), L = p.distanceTo(q), X = q.clone().sub(p).divideScalar(L), Z = v3(0, 0, 0).crossVectors(X, v3(0, 1, 0)); const f = spot(new THREE.Matrix4().makeBasis(X, v3(0, 1, 0), Z).setPosition(p)); f.L = L; f.h = a[2]; f.a0 = a[0]; f.a1 = b[0]; f.i = i; f.d = a[1]; walls.push(f) }
  const edge = a => { a = ((a + 180) % 360 + 360) % 360 - 180; const b = Math.abs(a); if (b <= 45) { let i = 0; while (i < K0.length - 2 && a > K0[i + 1][0]) i++; const u = K0[i], v = K0[i + 1]; return mixv(u[1], v[1], Math.max(0, Math.min(1, (a - u[0]) / (v[0] - u[0])))) } const w = park.wall || [], t = (a + 360) % 360; let m = 20, g = 9; for (const [u, d] of w) if (Math.abs(u - t) < g) { g = Math.abs(u - t); m = d } return Math.max(18, m) };
  // 담장 밖 땅: 높이 h(담장에서의 거리, 각도, 거리)와 색을 주면 이어진 지형을 만든다
  const land = (far, h, c, kind, rows = 16, cols = 90) => { const na = seg(cols), nr = seg(rows), g = new THREE.BufferGeometry(), p = [], ix = []; for (let j = 0; j <= na; j++) { const a = -180 + 360 * j / na, e = edge(a) + (Math.abs(a) < 47 ? 2.2 : 1.2); for (let i = 0; i <= nr; i++) { const r = mixv(e, far, (i / nr) ** 1.7), q = gp(r, a); p.push(q.x, h(r - e, a, r) - 0.12, q.z); if (i && j) { const k = j * (nr + 1) + i; ix.push(k - nr - 2, k - nr - 1, k, k - nr - 2, k, k - 1) } } } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); const N2 = g.attributes.normal; if (N2.getY(Math.floor(N2.count / 2)) < 0) { for (let i = 0; i < N2.array.length; i++) N2.array[i] *= -1 } push(g, new THREE.Matrix4(), c, kind) };
  return { at, walls, land, edge, P, spot, out: { pos, nor, col, uvk } };
}
const PATTERN = SURFACE_F.slice(SURFACE_F.indexOf('float h2('), SURFACE_F.indexOf('vec3 surface('));
const FORM_F = `varying vec3 vU, vN, vW; uniform vec3 uKey, uLit, uDim, uRim, uHaze; uniform float uFar; uniform highp sampler2D uMap; uniform mat4 uCast; uniform vec2 uTexel;
` + PATTERN + `
float h3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0, 1);
  return mix(mix(mix(h3(i), h3(i + e.yxx), f.x), mix(h3(i + e.xyx), h3(i + e.yyx), f.x), f.y), mix(mix(h3(i + e.xxy), h3(i + e.yxy), f.x), mix(h3(i + e.xyy), h3(i + e.yyy), f.x), f.y), f.z) * 2. - 1.; }
float fine(vec3 p, float w, float px){ float s = seen(w, px); return s > .01 ? n3(p) * s : 0.; }
float shadowed(vec3 w, vec3 n){ vec3 q = (uCast * vec4(w + n * .7, 1.)).xyz * .5 + .5; if (any(lessThan(q, vec3(0.))) || any(greaterThan(q, vec3(1.)))) return 1.;
  vec2 t = uTexel * 1.1; q.z -= .0011; float s = step(q.z, texture2D(uMap, q.xy + t * vec2(-.4, -1.2)).r) + step(q.z, texture2D(uMap, q.xy + t * vec2(1.2, -.4)).r) + step(q.z, texture2D(uMap, q.xy + t * vec2(.4, 1.2)).r) + step(q.z, texture2D(uMap, q.xy + t * vec2(-1.2, .4)).r);
  return s * .25; }
vec3 form(vec3 c){
  int k = int(vU.z + .5); vec3 V = cameraPosition - vW; float dist = length(V); V /= dist; float haze = uFar * smoothstep(130., 620., dist);
  if (k == 0) return mix(c, uHaze, haze * .5);
  vec3 n = normalize(vN); float px = max(length(fwidth(vW)), 1e-4), h = 0., m = 0.;
  if (k == 1 || k == 2 || k == 3 || k == 4) { h = relief(k, vU.xy, px); m = h * .1; h *= .06; }
  else if (k == 6) { h = fine(vW * .9, 1.4, px) * .3 + fine(vW * 2.6, .5, px) * .14; m = h * .5; }
  else if (k == 7) { h = fine(vW * .6, 2., px) * .12; }
  else if (k == 8) { float a = n3(vW * vec3(.35, .7, .35)); h = a * .5 * seen(2.6, px) + fine(vW * 1.6, .8, px) * .22 + fine(vW * 5., .25, px) * .05; m = h * .3; }
  else if (k == 10) { vec3 q = vW * vec3(2.4, .35, 2.4); h = fine(q, .7, px) * .16 + fine(q * 2.7, .25, px) * .06; m = h * 1.1; }
  else if (k == 12) { h = fine(vW * 2.2, .6, px) * .07; m = n3(vW * .45) * .09 + h * .6; }
  else if (k == 13) { h = fine(vW * 1.2, 1., px) * .05; m = n3(vW * vec3(.5, 1.6, .5)) * .06 * seen(1.2, px); }
  else if (k == 15) { h = sin(vW.x * .5 + vW.z * .9 + 3. * n3(vW * .06)) * .12 * seen(3., px); m = n3(vW * .08) * .05; }
  if (k == 16) { vec3 q = normalize(vN); float g = n3(q * 1.9 + 9.) + .5 * n3(q * 4.6 + 3.) + .22 * n3(q * 11.), w = n3(q * vec3(1.7, 4.6, 1.7) + 30.) + .5 * n3(q * vec3(6., 11., 6.) + 8.) + .25 * n3(q * 21.);
    c = mix(c * .8, c * vec3(1.3, 1.75, 1.35), smoothstep(-.1, .16, g)); c = mix(c, vec3(.07, .24, .08), smoothstep(.16, .2, g)); c = mix(c, vec3(.4, .3, .12), smoothstep(.42, .62, g)); c = mix(c, vec3(.75, .82, .9), max(smoothstep(.84, .9, abs(q.y)), smoothstep(.24, .5, w))); }
  if (h != 0.) { vec3 dx = dFdx(vW), dy = dFdy(vW), r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1); vec3 b = abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); if (dot(b, b) > 0.) n = normalize(b); }
  float lit = clamp(dot(n, uKey) * .85 + .15, 0., 1.) * (dot(vN, uKey) > -.05 ? shadowed(vW, normalize(vN)) : 1.), up = n.y * .5 + .5;
  if (k == 14) lit = .35 + .65 * lit;
  vec3 light = mix(uDim * (.72 + .5 * up), uLit, lit);
  float low = 1. - .35 * exp(-max(vW.y, 0.) / 1.1) * step(abs(vN.y), .7);
  vec3 o = c * (1. + m) * light * low;
  o += (c * .5 + .04) * uRim * pow(1. - clamp(dot(normalize(vN), V), 0., 1.), 3.) * (.35 + .65 * up);
  if (k == 3 || k == 5) { float g = pow(max(dot(reflect(-V, n), uKey), 0.), k == 5 ? 60. : 22.); o += uLit * g * (k == 5 ? .35 : .22); }
  return mix(o, uHaze, haze);
}
`;
const formU = { uKey: { value: v3(0, 1, 0) }, uLit: { value: v3(1, 1, 1) }, uDim: { value: v3(0.4, 0.4, 0.5) }, uRim: { value: v3(1, 1, 1) }, uHaze: { value: new THREE.Color() }, uFar: { value: 0 }, uMap: { value: null }, uCast: { value: new THREE.Matrix4() }, uTexel: { value: new THREE.Vector2(1 / 2048, 1 / 2048) } };
function formed(m, floor) {   // floor: 바닥은 그림자만 받는다
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, formU);
    sh.vertexShader = (floor ? 'varying vec3 vU, vN, vW;\n' : 'attribute vec3 aU, aN; varying vec3 vU, vN, vW;\n') + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvU = ' + (floor ? 'vec3(0.)' : 'aU') + '; vN = ' + (floor ? 'vec3(0., 1., 0.)' : 'aN') + '; vW = (modelMatrix * vec4(position, 1.)).xyz;');
    sh.fragmentShader = FORM_F + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + (floor ? 'diffuseColor.rgb *= mix(.62, 1., shadowed(vW, vec3(0., 1., 0.)));' : 'diffuseColor.rgb = form(diffuseColor.rgb);'));
  };
  m.customProgramCacheKey = () => 'form' + !!floor; return m;
}
function bakeCast(mesh) {   // 빛 쪽에서 한 번 내려다본 깊이를 그림자로 쓴다
  const size = 2048, rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), cam = new THREE.OrthographicCamera(-215, 215, 215, -215, 10, 900), s = new THREE.Scene(), old = renderer.getRenderTarget(), parent = mesh.parent, plain = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
  cam.position.set(0, 10, 105).addScaledVector(formU.uKey.value, 450); cam.lookAt(0, 10, 105); cam.updateMatrixWorld(); s.overrideMaterial = plain; s.add(mesh);
  try { renderer.setRenderTarget(rt); renderer.clear(); renderer.render(s, cam) } finally { renderer.setRenderTarget(old); s.remove(mesh); if (parent) parent.add(mesh); plain.dispose() }
  formU.uMap.value = rt.depthTexture; formU.uCast.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); stadiumResources.add(rt.depthTexture); stadiumResources.add(rt);
}
// 구장별 빛: key는 빛이 오는 쪽(게임 좌표), lit·dim은 밝은 면·그늘의 색, far는 먼 곳이 하늘색에 섞이는 정도
const LOOKS = {
  'sea-temple': { key: [-0.55, 0.75, -0.42], lit: [1.25, 1.3, 1.22], dim: [0.2, 0.36, 0.44], rim: [0.3, 0.8, 0.9], far: 0.62, haze: '#0c4a62' },
  'sky-island': { key: [-0.62, 0.58, -0.5], lit: [1.22, 1.14, 1], dim: [0.42, 0.5, 0.68], rim: [0.9, 0.85, 0.7], far: 0.45, haze: '#cfe2f4' },
  'moon-base': { key: [-0.72, 0.5, -0.48], lit: [1.35, 1.32, 1.25], dim: [0.12, 0.14, 0.2], rim: [0.25, 0.4, 0.65], far: 0 },
  'giant-desk': { key: [-0.62, 0.66, -0.42], lit: [1.2, 1.12, 0.98], dim: [0.42, 0.38, 0.38], rim: [0.5, 0.45, 0.35], far: 0.12, haze: '#c9b797' },
  'christmas-village': { key: [-0.6, 0.62, -0.5], lit: [1.15, 1.12, 1.08], dim: [0.26, 0.34, 0.56], rim: [0.45, 0.6, 0.95], far: 0.5, haze: '#5f80b0' },
  'lava-crater': { key: [-0.5, 0.55, -0.66], lit: [1.3, 1.12, 0.98], dim: [0.44, 0.2, 0.16], rim: [1.5, 0.5, 0.18], far: 0.4, haze: '#7a2c1c' },
  'pyramid-desert': { key: [-0.7, 0.5, -0.5], lit: [1.24, 1.1, 0.88], dim: [0.42, 0.33, 0.42], rim: [1, 0.6, 0.35], far: 0.5, haze: '#e6a878' },
  'cyber-grid': { key: [-0.5, 0.8, -0.3], lit: [1, 1, 1], dim: [0.6, 0.6, 0.6], rim: [0, 0, 0], far: 0.3, haze: '#06253a' },
  'block-park': { key: [-0.55, 0.7, -0.46], lit: [1.22, 1.18, 1.1], dim: [0.36, 0.4, 0.52], rim: [0.3, 0.34, 0.42], far: 0.3, haze: '#2c5690' },
  'frozen-river': { key: [-0.58, 0.56, -0.58], lit: [1.14, 1.08, 1.02], dim: [0.42, 0.5, 0.62], rim: [0.55, 0.65, 0.72], far: 0.55, haze: '#c3ced6' },
  'dino-jungle': { key: [-0.58, 0.68, -0.44], lit: [1.24, 1.2, 1], dim: [0.24, 0.38, 0.36], rim: [0.6, 0.75, 0.5], far: 0.4, haze: '#a5d6c0' },
};
const circle = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * Math.PI * 2, i));
const starPts = (n, R, r) => circle(n * 2, (t, i) => [Math.sin(t) * (i % 2 ? r : R), Math.cos(t) * (i % 2 ? r : R)]);
const roundRect = (w, h, r, n = 4) => [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([x, y, q]) => Array.from({ length: n + 1 }, (_, i) => { const t = (q + i / n) * Math.PI / 2; return [x * (w / 2 - r) + Math.cos(t) * r, y * (h / 2 - r) + Math.sin(t) * r] }));
// 산: 높이가 다른 봉우리를 능선 하나로 잇는다. cap은 눈·불빛이 덮는 높이 비율
function range(B, r, h, c, id, kind = F.rock, cap = null, deep = 46) { const n = seg(150), m = 5, p = [], ix = [], top = j => { const a = j / n * 40; return h * (0.42 + 0.5 * Math.abs(noise3(a * 0.55, id * 3.3, 1)) + 0.34 * noise3(a * 1.7, id, 5)) }; for (let j = 0; j <= n; j++) { const a = -180 + 360 * j / n, H = top(j % n); for (let i = 0; i <= m; i++) { const t = i / m, R = r + deep * (t - 0.5) * 2 + 9 * noise3(j * 0.6 % 90, i, id), y = H * (1 - Math.abs(t - 0.55) / 0.55) ** 0.9 * (i && i < m ? 1 + 0.16 * noise3(j * 0.9, i * 3, id) : 1); p.push(-R * Math.sin(a * D2R), Math.max(-2, y - (i ? 0 : 3)), R * Math.cos(a * D2R)); if (i && j) { const k = j * (m + 1) + i; ix.push(k - m - 2, k - m - 1, k, k - m - 2, k, k - 1) } } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const q = flatten(g), N = q.attributes.normal.array; let up = 0; for (let i = 1; i < N.length; i += 3) up += N[i]; if (up < 0) for (let i = 0; i < N.length; i++) N[i] *= -1; B.spot(new THREE.Matrix4())(q, cap ? (x, y) => y > h * cap[1] + 5 * noise3(x * 0.08, y * 0.1, 2) ? cap[0] : c : c, kind) }
const BAG_AT = [[27.44, 45], [38.8, 0], [27.44, -45]];   // 1·2·3루 [거리, 방향]
const PARK_MODELS = {
  'sea-temple'(B) {
    const ST = '#a9c3b6', { at } = B;
    B.land(520, (d, a, r) => step01(8, 60, d) * (3 + 3 * noise3(a * 0.16, r * 0.03, 1)) + step01(120, 380, d) * 26 * (0.5 + 0.5 * noise3(a * 0.09, 4, 2)), (x, y) => y > 9 ? '#12495a' : '#2c6d72', F.sand);
    range(B, 330, 62, '#175a6e', 3); range(B, 450, 100, '#0f4458', 8);
    const flute = (r, h, n = 14) => { const g = new THREE.CylinderGeometry(r * 0.84, r, h, LITE ? n * 2 : n * 4, 3).translate(0, h / 2, 0), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), y = P.getY(i) / h, k = (1 - 0.075 * (0.5 + 0.5 * Math.cos(Math.atan2(z, x) * n))) * (1 + 0.05 * Math.sin(y * Math.PI)); P.setX(i, x * k); P.setZ(i, z * k) } g.computeVertexNormals(); return g };
    const column = (T, x, z, r, h, full) => { T(S3.box(r * 2.7, 0.9, r * 2.7, 0.15), tone(ST, 0.92), F.marble, x, 0, z); T(S3.lathe([[r * 1.25, 0], [r * 1.32, 0.35], [r * 1.22, 0.8], [r * 1.02, 1.1]], 24), ST, F.marble, x, 0.9, z); T(flute(r, h - 4.6), ST, F.marble, x, 1.9, z); if (full) { T(S3.lathe([[r * 0.86, 0], [r * 0.9, 0.3], [r * 1.02, 0.6], [r * 1.36, 1.4], [r * 1.4, 1.7]], 24), tone(ST, 1.05), F.marble, x, h - 2.7, z); T(S3.box(r * 3, 1, r * 3, 0.14), tone(ST, 1.08), F.marble, x, h - 1, z) } };
    // 신전: 앞 8개·옆 6줄 기둥이 실제 깊이로 서 있고, 안쪽 방과 박공지붕이 뒤로 이어진다
    { const T = at(141, 0), D = 62; for (let i = 0; i < 4; i++) T(S3.box(112 - i * 6, 1.8, D + 26 - i * 6, 0.2), tone(ST, 0.78 + 0.07 * i), F.marble, 0, i * 1.8, -D / 2 + 1);
      const U = T.sub(0, 7.2, 0); for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) if (!j || i === 0 || i === 7) column(U, (i - 3.5) * 11.6, -j * 11.4, 2.5, 29, true);
      U(S3.box(58, 29, 44, 0.3), '#2c6470', F.marble, 0, 0, -32); U(S3.box(15, 21, 1.4, 0.2), tone(ST, 0.8), F.marble, 0, 0, -9.8); U(S3.box(11, 18, 1.5, 0.1), '#0b2f3c', F.paint, 0, 0, -9.3); for (const s of [-1, 1]) { U(S3.box(9, 12, 0.6, 0.1), '#d8c98e', F.glow, s * 19, 9, -9.9); for (const q of [-3, 0, 3]) U(S3.box(0.7, 12, 0.5, 0), '#2c6470', F.paint, s * 19 + q, 9, -9.4) }
      const E = U.sub(0, 29, 0); E(S3.box(92, 3.2, D + 8, 0.2), tone(ST, 0.95), F.marble, 0, 0, -D / 2 + 2); E(S3.box(90, 3.4, D + 6, 0.12), tone(ST, 0.8), F.marble, 0, 3.2, -D / 2 + 2); E(S3.box(98, 1.6, D + 14, 0.3), tone(ST, 1.06), F.marble, 0, 6.6, -D / 2 + 2);
      for (let i = 0; i < 23; i++) for (const q of [-0.75, 0, 0.75]) E(S3.box(0.55, 3, 0.6, 0.08), ST, F.marble, -44 + i * 4 + q, 3.3, 5.3);
      E(S3.ext([[-49, 0], [49, 0], [0, 17.5]], 2.4, 0.3), tone(ST, 1.04), F.marble, 0, 8.2, 5.6); E(S3.ext([[-39, 0], [39, 0], [0, 13.6]], D + 8, 0), tone(ST, 0.66), F.marble, 0, 9.4, 3.9); E(S3.ext([[-43, 1.6], [43, 1.6], [0, 15.4]], 0.6, 0.1, [[[-36, 2.8], [36, 2.8], [0, 13.6]]]), tone(ST, 1.1), F.marble, 0, 8.2, 6.4);
      for (const s of [-1, 1]) E(S3.box(53, 1.3, D + 14, 0.25), '#5f8f92', F.marble, s * 25, 17, -D / 2 + 2, { rz: -s * 0.343 }); E(S3.ball(2.6), '#ffffff', F.glow, 0, 13.4, 6.4); E(S3.torus(4.4, 0.8, 30), '#e8d9a0', F.metal, 0, 13.4, 6.4); for (const x of [-49, 0, 49]) E(S3.lathe([[1.6, 0], [2, 0.8], [0.9, 1.6], [1.8, 3.6], [0.1, 6]], 14), '#e8d9a0', F.metal, x, x ? 8.4 : 25.2, 4) }
    // 부러진 기둥, 쓰러진 기둥 토막
    [[-52, 140, 30], [-43, 146, 17], [-35, 138, 38], [-28.5, 152, 22], [28.5, 152, 34], [35, 138, 15], [43, 146, 40], [52, 140, 24], [-96, 70, 26], [104, 66, 32], [150, 60, 28], [-150, 60, 20]].forEach(([a, r, h], i) => { const T = at(r, a, 0, i); column(T, 0, 0, 2.7, h, false); T(S3.rock(2.5, 2.2, 2.5, i + 2, 1), tone(ST, 0.9), F.marble, 0, h - 2.8, 0); if (i % 2) for (let k = 0; k < 3; k++) T(S3.cyl(2.5, 2.4, 3.6, 22), tone(ST, 0.86), F.marble, 7 + k * 4.4, 2.6, 4 + k * 1.7, { rz: Math.PI / 2, ry: 0.4 * k }) });
    // 산호·해초·바위
    const coral = (T, h, c, id) => { for (let i = 0; i < 7; i++) { const t = i * 0.9 + id, q = 0.5 + 0.5 * hash1(id + i), x = Math.cos(t), z = Math.sin(t), l = h * (0.65 + 0.4 * q), R = l * 0.42; T(S3.tube([[0, 0, 0], [x * R * 0.35, l * 0.35, z * R * 0.35], [x * R * 0.6, l * 0.7, z * R * 0.6], [x * R, l, z * R]], u => h * 0.075 * (1 - u * 0.55), 7, 8), c, F.skin); for (const [u, s] of [[0.45, 1], [0.68, -1]]) { const px = x * R * u, py = l * u, pz = z * R * u; T(S3.tube([[px, py, pz], [px + z * s * l * 0.12, py + l * 0.16, pz - x * s * l * 0.12], [px + z * s * l * 0.15, py + l * 0.36, pz - x * s * l * 0.15]], v => h * 0.05 * (1 - v * 0.5), 5, 7), tone(c, 1.12), F.skin) } } };
    [[-48, 13, '#e8756a'], [-39, 10, '#f0a35c'], [-31, 14, '#d66aa0'], [-23, 9, '#e8756a'], [23, 12, '#d66aa0'], [31, 10, '#f0a35c'], [39, 14, '#e8756a'], [48, 11, '#d66aa0'], [-100, 11, '#e8756a'], [110, 12, '#f0a35c'], [180, 10, '#d66aa0']].forEach(([a, h, c], i) => { const T = at(Math.abs(a) > 60 ? 62 : 124, a); coral(T, h, c, i); T(S3.lump(h * 0.34, h * 0.24, h * 0.34, 0.12, i, 14, 5), tone(c, 0.82), F.skin, h * 0.75, 0.6, 2); for (let k = 0; k < 3; k++) T(S3.lathe([[0.7, 0], [1, 1.5], [1.15, 3.4], [0.9, 3.9], [0.6, 3], [0.5, 1]], 12), blend(c, '#ffe9a8', 0.45), F.skin, -h * 0.6 - k * 1.7, 0, 1 + k % 2 * 1.4, { s: 0.8 + 0.4 * hash1(i + k) }) });
    for (let i = 0; i < 40; i++) { const a = -180 + i * 9 + 5 * hash1(i), r = B.edge(a) + (Math.abs(a) < 46 ? 14 : 26) + 16 * hash1(i + 0.5), T = at(r, a, 0, i); if (Math.abs(a) < 22) continue; T(S3.rock(2 + 3 * hash1(i + 0.2), 1.6 + 2 * hash1(i + 0.7), 2 + 2 * hash1(i + 0.9), i), '#4b7f82', F.rock); for (let k = 0; k < 3; k++) T(S3.leaf(9 + 9 * hash1(i * 3 + k), 0.7, 0.28 * (hash1(i + k) - 0.3), 7, 0.4), k % 2 ? '#2f8a6a' : '#3fa07a', F.skin, k * 1.6 - 2, 0, 2.5, { ry: k + i }) }
    // 고래: 배가 밝은 유선형 몸, 가슴지느러미, 수평 꼬리
    const whale = (r, a, y, s, d) => { const T = at(r, a, y, d > 0 ? 0.45 : Math.PI - 0.45).sub(0, 0, 0, 0, s), fin = (p, x, yy, z, o) => T(S3.ext(p, 0.9, 0.25), '#164a66', F.skin, x, yy, z, o); T(S3.tube([[-27, 2.4, 0], [-19, 1.6, 0], [-10, 0.8, 0], [0, 0.4, 0], [10, 0.6, 0], [17, 0.8, 0], [21, 1, 0]], t => { const k = Math.max(0.05, Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94) ** 1.5)) ** 0.62; return [5.6 * k, 5.2 * k] }, 26, 22), (x, yy, z, nx, ny) => ny < -0.35 && x > -10 ? '#a9cfd2' : '#1b5a78', F.skin); for (let k = 0; k < 6; k++) T(S3.tube([[2 + k * 0.3, -4.9 + 0.12 * k * k * 0.4, (k - 2.5) * 1.3], [10, -4.5, (k - 2.5) * 1.35], [17.5, -2.2, (k - 2.5) * 0.9]], 0.13, 8, 5), '#5f94a2', F.paint);
      for (const q of [-1, 1]) { fin([[0, 0], [4, 0.6], [2, -8], [-3, -11], [-3.4, -6]], 7, -2.4, q * 4.4, { rx: -q * 0.9 }); fin([[0, 0], [3, 1], [-1, 9], [-6, 11], [-3, 5]], -26, 2.6, 0, { rx: q * Math.PI / 2 }); T(S3.ball(0.45), '#e8f6f2', F.glow, 14.6, 0.6, q * 4) } fin([[0, 0], [4, 0], [-1.4, 3]], -11, 4.4, 0.4) };
    whale(250, -33, 84, 1.6, 1); whale(268, 41, 62, 1.05, -1); whale(220, 150, 70, 1.3, 1);
    // 물고기 떼
    for (let k = 0; k < 7; k++) { const a = [-58, -17, 13, 28, 55, -42, 170][k], y = [46, 88, 97, 72, 64, 34, 50][k], c = ['#ffd27a', '#ff9d7a', '#cfeee8'][k % 3], d = k % 2 ? 1 : -1; for (let i = 0; i < 12; i++) { const s = 1.1 + 0.6 * hash1(i + k), T = at(205 + hash1(k * 9 + i) * 24, a + (hash1(k + i * 1.3) - 0.5) * 13, y + (hash1(k * 3 + i) - 0.5) * 15, d > 0 ? 0.3 : Math.PI - 0.3).sub(0, 0, 0, 0, s); T(S3.ball(1.7, 0.85, 0.5, 10), (x, yy) => yy < -0.25 ? '#fff4d8' : x > -0.2 && x < 0.35 ? tone(c, 0.7) : c, F.skin); T(S3.ext([[-1.4, 0], [-2.8, 0.95], [-2.3, 0], [-2.8, -0.95]], 0.2), tone(c, 0.8), F.skin, 0, 0, 0.1); T(S3.ext([[-0.6, 0.6], [0.7, 0.7], [-0.7, 1.5]], 0.16), tone(c, 0.8), F.skin, 0, 0, 0.08) } }
    for (const [a, y, r] of [[-25, 58, 196], [22, 46, 190], [64, 50, 170], [-70, 62, 160], [-34, 40, 178], [160, 44, 120]]) { const T = at(r, a, y); T(S3.lathe([[0.02, 6], [2.6, 5.5], [4.8, 3.8], [6.2, 1.4], [6.5, 0], [5.9, 0.3], [4.6, 2.4], [0.02, 3.6]], 22), (x, yy) => yy > 4.4 ? '#f6dcef' : '#e3b7de', F.glass); for (let i = 0; i < 9; i++) { const t = i * 0.698, x = Math.cos(t) * 4.4, z = Math.sin(t) * 4.4; T(S3.tube([[x, 0.6, z], [x * 1.1 + 0.8, -5, z * 1.1], [x * 0.9 - 0.8, -10, z], [x + 0.5, -15 - 3 * hash1(i), z]], u => 0.28 * (1 - u * 0.7), 9, 5), '#c79ad0', F.skin) } for (let i = 0; i < 3; i++) T(S3.tube([[i - 1, 2, 0], [i - 1.6, -3, 1], [i - 0.6, -8, 0]], u => 0.9 * (1 - u * 0.8), 8, 6), '#f6dcef', F.skin) }
    for (const w of B.walls) { w(S3.box(w.L + 0.2, w.h - 0.35, 1.6, 0.06), w.i % 2 ? '#2b717d' : '#26656f', F.stone, w.L / 2, 0, -0.8); w(S3.box(w.L + 0.24, 0.5, 2.1, 0.14), '#e8d9a0', F.marble, w.L / 2, w.h - 0.45, -0.85); w(S3.box(w.L + 0.2, 0.6, 1.9, 0.12), '#174650', F.stone, w.L / 2, 0, -0.75); w(S3.tube(Array.from({ length: 9 }, (_, i) => [i / 8 * w.L, 1.5 + 0.3 * Math.sin(i * Math.PI / 2), 0.04]), 0.09, 16, 5), '#8fd3cb', F.paint); w(S3.torus(0.46, 0.12, 14, 6), '#e8d9a0', F.metal, 0, 2.35, 0.08); w(S3.ball(0.34, 0.34, 0.34, 10), '#fffaf0', F.glass, 0, 2.35, 0.12) }
  },
  'sky-island'(B) {
    const { at } = B, ROCK = '#8d7f78', IV = '#efe6d2';
    const cloud = (r, a, y, s, c = '#ffffff', id = r) => { const T = at(r, a, y, id); [[-1.5, 0.1, 0.1, 1], [1.5, 0.05, 0.2, 1.1], [-0.6, 0.45, 0, 1.15], [0.7, 0.5, -0.2, 1.05], [0, 0.05, 0.7, 1.3], [0.2, 0, -0.9, 1.1], [2.5, -0.1, 0, 0.6], [-2.4, -0.05, 0.1, 0.65]].forEach(([x, v, z, w], i) => T(S3.lump(w * s, w * s * 0.66, w * s * 0.9, 0.14, id + i, 14, 2.2), c, F.cloud, x * s, v * s, z * s)) };
    B.land(300, d => -9 * step01(3, 40, d) - 30 * step01(40, 170, d), '#eef3fa', F.cloud, 8, 60);
    for (let i = 0; i < 44; i++) cloud(420 + 50 * hash1(i), -180 + i * 8.2, -8 + 12 * hash1(i + 0.3), 20 + 13 * hash1(i + 0.6), i % 3 ? '#ffffff' : '#ffeede', i);
    for (let i = 0; i < 40; i++) cloud(205 + 60 * hash1(i + 0.1), -180 + i * 9, -11 + 5 * hash1(i + 0.7), 11 + 7 * hash1(i + 0.9), i % 4 ? '#ffffff' : '#ffe9dc', i + 50);
    [[380, 20, 120, 20], [400, -62, 96, 17], [390, 56, 104, 22], [380, -8, 150, 16], [360, 150, 110, 20], [380, -140, 126, 18]].forEach(q => cloud(...q));
    const tree = (T, x, y, z, s, c, id) => { T(S3.tube([[x, y, z], [x + 0.15 * s, y + 1.2 * s, z], [x, y + 2.4 * s, z]], t => s * 0.24 * (1.2 - t * 0.5), 6, 8), '#7a5b45', F.bark); [[0, 2.9, 0, 1.25], [0.9, 2.5, 0.3, 0.9], [-0.9, 2.6, -0.2, 0.95], [0.1, 2.5, 0.95, 0.85], [0, 3.7, -0.1, 0.8]].forEach(([u, v, w, q], i) => T(S3.lump(q * s, q * s * 0.85, q * s, 0.2, id + i, 11, 2.4), tone(c, 0.93 + 0.05 * i), F.leaf, x + u * s, y + v * s, z + w * s)) };
    const temple = (T, x, y, z, s) => { const U = T.sub(x, y, z, 0.35, s); U(S3.box(9, 0.7, 6, 0.1), IV, F.marble); for (const i of [-1.5, -0.5, 0.5, 1.5]) for (const k of [-1, 1]) U(S3.cyl(0.5, 0.42, 4.2, 12), IV, F.marble, i * 2.4, 0.7, k * 2.1); U(S3.box(9, 0.8, 6, 0.1), IV, F.marble, 0, 4.9, 0); U(S3.ext([[-4.9, 0], [4.9, 0], [0, 2.2]], 6.6, 0.1), '#ffd98a', F.marble, 0, 5.7, 3.3) };
    // 떠 있는 섬: 아래로 뾰족한 바위, 풀밭, 나무, 물이 앞으로 휘어 떨어지는 폭포
    const island = (r, a, y, s, fall, id) => { const T = at(r, a, y, id * 0.4).sub(0, 0, 0, 0, s), n = seg(26), g = new THREE.CylinderGeometry(1, 0.02, 1, n, 7), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), v = P.getY(i) + 0.5, z = P.getZ(i), t = Math.atan2(z, x), R = Math.hypot(x, z) > 0.001 ? 1 : 0, q = 10.5 * (0.12 + 0.88 * v ** 0.8) * (1 + 0.24 * noise3(Math.cos(t) * 1.6 + id * 3, v * 3, Math.sin(t) * 1.6)); P.setXYZ(i, Math.cos(t) * q * R * (v < 0.01 ? 0.1 : 1), (v - 1) * 16 * (1 + 0.12 * noise3(t, id, 1)) * (v > 0.99 ? 0 : 1), Math.sin(t) * q * 0.8 * R * (v < 0.01 ? 0.1 : 1)) } T(flatten(g), (x, yy) => yy > -1.3 ? '#a08a6c' : tone(ROCK, 0.92 + 0.16 * noise3(x * 0.4, yy * 0.8, id)), F.rock); T(S3.lump(10.6, 1.5, 8.6, 0.12, id, 26, 2.4), '#6fb08c', F.leaf, 0, 0.1, 0);
      [[-6, 0, 1], [-3.4, -3, 1.3], [5.4, -1, 1.2], [7.2, 2.4, 0.8], [-7.6, 3, 0.7]].forEach(([x, z, k], i) => tree(T, x, 0.9, z, k, i % 2 ? '#f0b7c6' : '#8cc79f', id * 9 + i)); for (let i = 0; i < 6; i++) T(S3.rock(0.9, 0.8, 0.9, i + id), ROCK, F.rock, 8 * Math.cos(i * 1.1), 0.9, 6.6 * Math.sin(i * 1.1));
      if (fall) { T(S3.tube([[0, 1.1, 4], [0, 1.2, 7.4], [0, 0, 9.4], [0, -8, 10.4], [0, -20, 10.8], [0, -30, 11]], t => [0.3 + 0.35 * t, 1.7 + 1.1 * t], 14, 10, true), '#d8f0fb', F.glass); T(S3.lump(3.6, 2, 3, 0.3, id, 12), '#ffffff', F.cloud, 0, -30, 11) } else temple(T, 1.4, 1.2, -1, 0.8) };
    island(330, -46, 66, 3, 1, 1); island(300, 37, 72, 2.5, 1, 2); island(350, -14, 86, 1.8, 0, 3); island(340, 14, 56, 1.6, 1, 4); island(320, 68, 60, 2.6, 0, 5); island(320, -76, 54, 2.4, 0, 6); island(300, 140, 60, 2.6, 1, 7); island(320, -150, 74, 2.2, 0, 8);
    // 구장도 떠 있는 섬: 담장 밖은 바위 절벽
    for (let i = 0; i < 60; i++) { const a = -180 + i * 6, k = Math.abs(a) < 48; if (!k && Math.abs(a) < 86) continue; const r = B.edge(a), T = at(r + (k ? 6 : 9) + 3 * hash1(i), a, 0, i * 1.7); T(S3.rock(5.6, 2.6 + 2.6 * hash1(i + 0.4), 4.2, i), tone(ROCK, 0.9 + 0.25 * hash1(i + 0.8)), F.rock, 0, -0.8, 0); if (i % 3 === 0) T(S3.lump(2.4, 1.1, 2.2, 0.2, i, 10), '#6fb08c', F.leaf, 1, 1.9, 0) }
    // 옛 문: 배흘림 기둥 둘과 쐐기돌을 쌓은 아치
    const column = (T, r, h, cap) => { T(S3.box(r * 3, 1.4, r * 3, 0.2), tone(IV, 0.9), F.marble); T(S3.lathe([[r * 1.3, 0], [r * 1.36, 0.6], [r * 1.05, 1.6]], 24), IV, F.marble, 0, 1.4, 0); T(S3.lathe([[r, 0], [r * 1.03, h * 0.3], [r * 0.96, h * 0.65], [r * 0.84, h]], 24), IV, F.marble, 0, 2, 0); for (const y of [0.33, 0.66]) T(S3.torus(r * 1, 0.22, 24, 6), '#cfc0a0', F.marble, 0, h * y + 2, 0, { rx: Math.PI / 2 }); if (cap) { T(S3.lathe([[r * 0.86, 0], [r * 1, 0.6], [r * 1.5, 2.4]], 24), tone(IV, 1.03), F.marble, 0, h + 2, 0); T(S3.box(r * 3.4, 1.8, r * 3.4, 0.25), '#f2e9d5', F.marble, 0, h + 4.4, 0) } else T(S3.rock(r * 0.86, r * 0.7, r * 0.86, h), tone(IV, 0.95), F.marble, 0, h + 1.8, 0) };
    for (const s of [-1, 1]) { const T = at(147, 0).sub(s * 31, 0, 0); column(T, 4, 43, true); T(S3.lathe([[1.6, 0], [2.2, 0.6], [1, 1.4], [2.1, 3.4], [0.05, 9]], 16), '#ffd257', F.metal, s * 5.6, 49.2, 0); [21, 30, 39].forEach((a, i) => column(at(147, s * a), 2.2, [30, 21, 12][i], false)); [100, 125, 160].forEach((a, i) => column(at(58, s * a), 2.2, [22, 28, 16][i], i === 1)) }
    { const T = at(147, 0, 49.2); for (let i = 0; i < 15; i++) { const t0 = Math.PI * (i + 0.04) / 15, t1 = Math.PI * (i + 0.96) / 15, q = (R, t) => [-Math.cos(t) * R, Math.sin(t) * R * 0.52]; T(S3.ext([q(27.5, t0), q(27.5, t1), q(35.5, t1), q(35.5, t0)], i === 7 ? 9.4 : 7, 0.25), i % 2 ? '#e8dec8' : '#d6cab0', F.marble, 0, 0, i === 7 ? 4.7 : 3.5) } T(S3.ext(starPts(8, 3.4, 1.5), 1.4, 0.3), '#ffd257', F.metal, 0, 16.4, 6) }
    for (let i = 0; i < 10; i++) { const T = at(230, -40 + i * 9 + hash1(i) * 5, 92 + hash1(i + 0.4) * 22, i); T(S3.ball(0.5, 0.4, 1.3, 8), '#f8fbff', F.skin); for (const s of [-1, 1]) T(S3.ext([[0, -0.4], [s * 1.8, 0.1], [s * 3.6, -0.2], [s * 1.8, 0.6], [0, 0.5]], 0.14), '#dce8f4', F.skin, 0, 0, 0, { rx: 1.2, rz: s * 0.4 }) }
    for (const w of B.walls) { const n = Math.max(2, Math.round(w.L / 3.2)); w(S3.box(w.L + 0.2, 0.3, 1.5, 0.05), '#cbbd9d', F.marble, w.L / 2, 0, -0.75); w(S3.box(w.L + 0.2, 0.28, 1.5, 0.08), '#f4ecd9', F.marble, w.L / 2, w.h - 0.28, -0.75); w(S3.box(w.L, 0.9, 0.7, 0), '#b9ab8c', F.marble, w.L / 2, 0.1, -0.9); w(S3.box(w.L + 0.2, 0.12, 0.16, 0), '#ffd98a', F.metal, w.L / 2, w.h - 0.2, 0.02); for (let i = 0; i <= n * 3; i++) w(S3.lathe([[0.12, 0], [0.24, 0.12], [0.26, 0.3], [0.11, 0.52], [0.18, 0.62]], 8), IV, F.marble, i / n / 3 * w.L, 0.3, -0.3);
      for (const t of [0, 0.5]) { w(S3.box(1.5, 3, 1.5, 0.1), IV, F.marble, t * w.L, 0, -1.2); w(S3.box(1.9, 0.35, 1.9, 0.08), '#f4ecd9', F.marble, t * w.L, 3, -1.2); w(S3.ball(0.8), '#ffd257', F.metal, t * w.L, 4, -1.2) } }
  },
  'moon-base'(B) {
    const { at } = B, HULL = '#c3cbd8';
    const pits = Array.from({ length: 34 }, (_, i) => { const a = -180 + i * 10.6 + 6 * hash1(i), r = B.edge(a) + 34 + 150 * hash1(i + 0.4) ** 1.3; return [-r * Math.sin(a * D2R), r * Math.cos(a * D2R), 7 + 17 * hash1(i + 0.7)] });
    B.land(420, (d, a, r) => { const x = -r * Math.sin(a * D2R), z = r * Math.cos(a * D2R); let y = step01(10, 70, d) * (2.2 * noise3(x * 0.03, z * 0.03, 1) + 1) + step01(90, 330, d) * 12 * (0.6 + noise3(x * 0.012, z * 0.012, 4)); for (const [u, v, w] of pits) { const q = Math.hypot(x - u, z - v) / w; if (q < 1.6) y += w * 0.24 * (q < 1 ? q * q * 1.5 - 1 : 0.5 * (1 - step01(1, 1.6, q))) } return y }, '#85888f', F.rock, 40, 200);
    range(B, 350, 46, '#8b8e96', 4); range(B, 460, 84, '#6d7078', 9);
    // 지구: 대륙·구름은 셰이더에서 칠한다(F.earth). 밤인 쪽은 빛이 닿지 않아 어둡다
    { const T = at(600, 17, 178); T(new THREE.SphereGeometry(60, 64, 44), '#2468b8', F.earth); T(S3.torus(60.6, 0.9, 80, 6), '#7fc0ff', F.glow, 0, 0, 8) }
    // 거주 돔: 삼각 유리판과 뼈대, 에어록 통로
    const dome = (r, a, R) => { const T = at(r, a, 0, a * 0.1), g = new THREE.IcosahedronGeometry(R, 2), P = g.attributes.position, p = [], c = []; for (let i = 0; i < P.count; i += 3) { const y = Math.max(P.getY(i), P.getY(i + 1), P.getY(i + 2)); if (y < R * 0.05) continue; const cx = (P.getX(i) + P.getX(i + 1) + P.getX(i + 2)) / 3, cy = (P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3, cz = (P.getZ(i) + P.getZ(i + 1) + P.getZ(i + 2)) / 3, lit = hash1(i + r + a) < 0.3; const q = new THREE.BufferGeometry(), V = [0, 1, 2].map(k => [P.getX(i + k), P.getY(i + k), P.getZ(i + k)]), S = V.map(v => [mixv(cx, v[0], 0.9) * 0.985, mixv(cy, v[1], 0.9) * 0.985, mixv(cz, v[2], 0.9) * 0.985]); q.setAttribute('position', new THREE.Float32BufferAttribute(S.flat(), 3)); T(flatten(q), lit ? '#ffd98a' : '#4d6890', lit ? F.glow : F.glass); for (let k = 0; k < 3; k++) { const A = V[k], D = V[(k + 1) % 3], C = S[(k + 1) % 3], E = S[k]; const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute([...A, ...D, ...C, ...A, ...C, ...E], 3)); T(flatten(b), HULL, F.metal) } } g.dispose();
      T(S3.cyl(R * 1.06, R * 1.02, R * 0.12, 40), '#8f98a8', F.metal); T(S3.cyl(R * 0.2, R * 0.2, R * 0.62, 20), HULL, F.metal, 0, R * 0.2, R * 0.92, { rx: Math.PI / 2 }); T(S3.torus(R * 0.21, R * 0.035, 24, 8), '#ff9d3c', F.metal, 0, R * 0.2, R * 1.54); T(S3.ball(R * 0.17, R * 0.17, 0.3), '#ffd98a', F.glow, 0, R * 0.2, R * 1.5); T(S3.cyl(0.25, 0.12, R * 0.5, 6), HULL, F.metal, 0, R * 0.99, 0); T(S3.ball(0.6), '#ff5a3c', F.glow, 0, R * 1.5, 0) };
    [[-47, 200, 22], [-33, 208, 14], [31, 204, 20], [47, 196, 16], [60, 184, 13], [-100, 110, 16], [120, 104, 18], [175, 96, 14]].forEach(q => dome(q[1], q[0], q[2]));
    // 로켓: 곡선 동체, 날개 넷, 보조 추진체, 노즐과 발사탑
    { const T = at(208, 8), body = '#e8ecf4', red = '#ff7a3c'; T(S3.cyl(15, 13.5, 3, 40), '#6b7587', F.stone); const U = T.sub(0, 7, 0, 0.3); U(S3.lathe([[0.02, 0], [5.2, 0.2], [6, 6], [6.3, 18], [6.2, 34], [5.6, 46], [4.4, 56], [2.6, 64], [0.9, 69.4], [0.02, 71]], 36), (x, y) => y > 52 || y > 18 && y < 20.4 || y > 30 && y < 32.4 ? red : body, F.metal); U(S3.lathe([[2.4, 0], [3.6, -2.6], [4.4, -4], [4, -4], [2, -0.4]], 26), '#4a5160', F.metal);
      for (let k = 0; k < 4; k++) { const W = U.sub(0, 0, 0, k * Math.PI / 2 + 0.4); W(S3.ext([[5.4, 3], [13.6, -6], [13.6, -1], [9.4, 12], [5.4, 19]], 1.1, 0.25), red, F.metal, 0, 0, 0.5); const Z = W.sub(5.9, 0, 5.9); Z(S3.lathe([[0.02, -2], [1.7, -1.8], [2, 2], [2, 16], [1.2, 20], [0.02, 22.6]], 18), HULL, F.metal); Z(S3.lathe([[0.9, -1.8], [1.6, -4.2]], 14), '#4a5160', F.metal) }
      for (const y of [44, 37]) { U(S3.torus(1.9, 0.45, 24, 8), '#9aa3b4', F.metal, 0, y, y > 40 ? 5.7 : 6.1); U(S3.ball(1.7, 1.7, 0.6), '#8fd8ff', F.glow, 0, y, y > 40 ? 5.6 : 6) }
      const K2 = T.sub(17, 0, -4), H = 72, bar = (x0, y0, z0, x1, y1, z1, w = 0.4) => { const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0); K2(S3.box(w, L, w, 0), '#9aa3b4', F.metal, x0, y0, z0, Math.abs(z1 - z0) > Math.abs(x1 - x0) ? { rx: Math.atan2(z1 - z0, y1 - y0) } : { rz: -Math.atan2(x1 - x0, y1 - y0) }) }; for (const x of [-3.4, 3.4]) for (const z of [-3.4, 3.4]) bar(x, 0, z, x, H, z, 0.8); for (let i = 0; i < 9; i++) { const y = i * 8, d = i % 2 ? 1 : -1; for (const q of [-3.4, 3.4]) { bar(-3.4 * d, y, q, 3.4 * d, y + 8, q); bar(q, y, -3.4 * d, q, y + 8, 3.4 * d) } K2(S3.box(7.6, 0.4, 7.6, 0), '#7a8396', F.metal, 0, y + 7.8, 0) } for (const y of [30, 54]) K2(S3.box(9, 2.4, 2.6, 0.2), '#7a8396', F.metal, -7, y, 1); K2(S3.ball(1), '#ff5a3c', F.glow, 0, H + 2, 0) }
    // 태양 전지판: 기울어진 틀, 받침, 셀
    for (const a of [-60, -24, 20, 38, 100, -130]) { const T = at(Math.abs(a) > 60 ? 84 : 172, a, 0, 0.25); T(S3.cyl(1, 0.6, 9, 12), '#8c94a4', F.metal); T(S3.ball(0.9), '#8c94a4', F.metal, 0, 9, 0); const U = T.sub(0, 10.6, 0, 0, 1, 0, -0.55); U(S3.box(30, 0.6, 0.6, 0.1), '#8c94a4', F.metal, 0, 0, -0.5); for (let i = 0; i < 4; i++) { const x = -11.6 + i * 7.7; U(S3.box(7.2, 9, 0.4, 0.1), HULL, F.metal, x, -4.5, 0); for (let p = 0; p < 3; p++) for (let q = 0; q < 4; q++) U(S3.box(2.1, 1.95, 0.12, 0), (p + q + i) % 2 ? '#234a86' : '#2f62a8', F.glass, x - 2.25 + p * 2.25, -4.3 + q * 2.15, 0.24) } }
    for (const a of [-52, -8, 14, 52]) { const T = at(170, a); for (const x of [-1.4, 1.4]) for (const z of [-1.4, 1.4]) T(S3.box(0.4, 42, 0.4, 0), '#8c94a4', F.metal, x, 0, z); for (let i = 0; i < 7; i++) for (const z of [-1.4, 1.4]) T(S3.box(0.25, 6.6, 0.25, 0), '#6f7787', F.metal, i % 2 ? 1.4 : -1.4, i * 6, z, { rz: i % 2 ? 0.44 : -0.44 }); T(S3.box(15, 7.6, 1.4, 0.2), '#3b4352', F.metal, 0, 42, 0, { rx: 0.18 }); for (let i = 0; i < 8; i++) { const x = -5.2 + i % 4 * 3.45, y = 44 + (i > 3 ? 3.2 : 0); T(S3.lathe([[0.9, -0.6], [1.45, 0.5], [1.3, 0.5]], 14), HULL, F.metal, x, y, 0.9, { rx: Math.PI / 2 }); T(S3.ball(1.2, 1.2, 0.4), '#f4fbff', F.glow, x, y, 1.2) } }
    // 탐사차와 착륙선
    for (const [r, a, y] of [[163, -38, 0.7], [160, 27, 2.6]]) { const T = at(r, a, 0.4, y).sub(0, 0, 0, 0, 1.7); T(S3.box(6, 0.7, 3, 0.15), HULL, F.metal, 0, 1.2, 0); T(S3.box(2.4, 1.7, 2.6, 0.4), '#f0f3f8', F.metal, 1, 1.9, 0); T(S3.box(1.9, 0.9, 2.7, 0.2), '#3f86c0', F.glass, 1.3, 2.4, 0); for (const x of [-2.2, 0, 2.2]) for (const z of [-1.8, 1.8]) { T(S3.torus(0.7, 0.28, 18, 8), '#3a404c', F.paint, x, 0.95, z); T(S3.cyl(0.3, 0.3, 0.6, 8), '#ff9d3c', F.metal, x, 0.95, z - 0.3, { rx: Math.PI / 2 }) } T(S3.lathe([[0.02, 0], [1, 0.3], [1.5, 0.9]], 18), HULL, F.metal, -2, 3.6, 0, { rx: 0.7 }); T(S3.cyl(0.1, 0.1, 1.8, 6), HULL, F.metal, -2, 1.9, 0) }
    { const T = at(176, -28).sub(0, 0.5, 0, 0.5, 1.5); T(S3.prism(4, 4, 2.6, 8), '#d9a94a', F.metal, 0, 3.4, 0); T(S3.prism(3.2, 2.4, 3.6, 8), HULL, F.metal, 0, 6, 0); T(S3.ball(0.9, 0.9, 0.4), '#8fd8ff', F.glass, 0, 7.8, 2.8); T(S3.lathe([[0.8, 0], [1.6, -1.6]], 14), '#4a5160', F.metal, 0, 3.4, 0); for (let k = 0; k < 4; k++) { const U = T.sub(0, 0, 0, k * Math.PI / 2); U(S3.box(0.35, 6, 0.35, 0), HULL, F.metal, 5.9, 0, 0, { rz: 0.45 }); U(S3.cyl(1, 0.9, 0.3, 12), '#d9a94a', F.metal, 5.9, 0, 0) } }
    for (let i = 0; i < 70; i++) { const a = -180 + i * 5.1, s = 0.8 + 2.6 * hash1(i + 0.4) ** 2, T = at(B.edge(a) + 9 + 40 * hash1(i), a, 0, i); T(S3.rock(s * 1.3, s, s * 1.2, i), tone('#8b8e96', 0.85 + 0.3 * hash1(i + 0.6)), F.rock) }
    for (const w of B.walls) { const n = Math.round(w.L / 5); w(S3.box(w.L + 0.3, w.h, 1.1, 0.05), '#4a5262', F.metal, w.L / 2, 0, -0.75); for (let i = 0; i < n; i++) { const x = (i + 0.5) / n * w.L; w(S3.box(w.L / n * 0.92, 1.5, 0.36, 0.13), i % 4 === 1 ? '#2c5f86' : tone('#8d97a8', 0.94 + 0.12 * hash1(i + w.i * 7)), i % 4 === 1 ? F.glass : F.metal, x, 0.72, -0.18); w(S3.box(0.5, w.h + 0.15, 1.6, 0.12), '#69728a', F.metal, i / n * w.L, 0, -0.75) } for (let i = 0; i < n * 2; i++) { const L = w.L / n / 2; w(S3.ext([[0, 0], [L * 0.5, 0], [L * 0.8, 0.5], [L * 0.3, 0.5]], 0.1), '#ff9d3c', F.paint, i * L, 0.1, 0.02) } w(S3.box(w.L + 0.3, 0.24, 0.24, 0), '#8fe4ff', F.glow, w.L / 2, 2.3, -0.1); w(S3.box(w.L + 0.3, 0.16, 1.7, 0.04), '#ff9d3c', F.metal, w.L / 2, w.h - 0.1, -0.7) }
  },
  'giant-desk'(B) {
    const { at } = B, LEAD = '#3b3d42', W = '#a9744a';
    B.land(455, () => 0, '#8b5e3a', F.wood, 4, 60);
    // 방: 줄무늬 벽지, 걸레받이, 창문, 책장
    for (let i = 0; i < 45; i++) at(462, i * 8)(S3.box(65, 236, 3, 0), i % 2 ? '#cdbd9f' : '#c4b393', F.paint, 0, -1, 0);
    for (let i = 0; i < 45; i++) at(459, i * 8)(S3.box(66, 15, 4, 0.8), '#e9dfc9', F.wood, 0, -1, 0);
    { const T = at(440, -44, 52), w = 154, h = 138; T(S3.ext([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]], 16, 1, [[[-w / 2 + 9, 8], [w / 2 - 9, 8], [w / 2 - 9, h - 8], [-w / 2 + 9, h - 8]]]), '#f7f2e6', F.wood, 0, 0, 8); T(S3.box(w - 16, h - 16, 1, 0), '#bfe0f3', F.glow, 0, 8, -10); for (const [u, v, s] of [[-30, 74, 15], [-14, 80, 18], [6, 74, 14], [38, 46, 12], [50, 50, 14]]) T(S3.ball(s, s * 0.5, 2), '#f4fafe', F.glow, u, v, -8); T(S3.box(5, h - 12, 6, 0.6), '#f7f2e6', F.wood, 0, 6, 0); T(S3.box(w - 12, 5, 6, 0.6), '#f7f2e6', F.wood, 0, h / 2 - 2, 0); T(S3.box(w + 16, 5, 28, 1), '#fbf7ee', F.wood, 0, -5, 8);
      for (const s of [-1, 1]) { const n = seg(56), p = []; for (let i = 0; i <= n; i++) p.push([i / n * 40, Math.sin(i / n * Math.PI * 9) * 2.6]); const g = S3.ext([...p, ...p.slice().reverse().map(([x, y]) => [x, y - 1.4])], h + 18); T(g, '#b8574a', F.paint, s > 0 ? 58 : -98, h + 12, 16, { rx: Math.PI / 2 }); g.dispose() } T(S3.cyl(2, 2, w + 60, 14), '#8a6a48', F.metal, w / 2 + 30, h + 14, 16, { rz: Math.PI / 2 }) }
    { const T = at(432, 56, 0); for (const x of [-76, 76]) T(S3.box(6, 190, 36, 0.8), '#7a4f30', F.wood, x, 0, -10); T(S3.box(150, 190, 2, 0), '#5a3820', F.wood, 0, 0, -27); for (let j = 0; j < 5; j++) { T(S3.box(150, 5, 36, 0.6), '#7a4f30', F.wood, 0, j * 46 + 1, -10); if (j < 4) { let x = -71; for (let i = 0; x < 62; i++) { const w = 5 + 6 * hash1(i + j * 13), h = 26 + 13 * hash1(i * 3 + j), c = ['#a8433a', '#2f6a7c', '#d9a441', '#5a7a4c', '#6d4f82', '#c9b89a'][Math.floor(hash1(i * 3 + j) * 6)], lean = hash1(i + j * 5) > 0.86 ? 0.14 : 0; T(S3.box(w - 0.6, h, 22, 0.7), c, F.paint, x + w / 2, j * 46 + 6, -4, { rz: -lean }); T(S3.box(w - 0.4, 1.4, 0.5, 0), tone(c, 1.45), F.paint, x + w / 2, j * 46 + 6 + h * 0.78, 7.1, { rz: -lean }); x += w + (lean ? 4 : 0) } } } }
    // 모니터·받침, 키보드(자판 하나하나)
    { const T = at(174, 0); T(S3.ext(roundRect(104, 61, 3.4), 6, 1), '#23262d', F.paint, 0, 47, 0); T(S3.ext(roundRect(80, 44, 4), 7, 1.6), '#30343d', F.paint, 0, 47, -5); T(S3.box(97, 54, 0.4, 0), '#14304f', F.glow, 0, 20, 0.2); for (let i = 0; i < 7; i++) T(S3.box(12 + 20 * hash1(i), 0.9, 0.3, 0), ['#7fd1a8', '#f2c14e', '#8fb8ea'][i % 3], F.glow, -40 + (12 + 20 * hash1(i)) / 2, 70 - i * 1.7, 0.5); T(S3.tube([[0, 1, -9], [0, 14, -12], [0, 34, -11]], () => [2.4, 8], 10, 14), '#4a4f5a', F.metal); T(S3.ext(roundRect(44, 26, 8), 1.6, 0.5), '#3a3e47', F.metal, 0, 1.6, -9, { rx: -Math.PI / 2 }) }
    { const T = at(148, 0, 0).sub(0, 0, 0, 0, 1, 0, 0.07); T(S3.ext(roundRect(88, 24, 3), 3, 0.7), '#4b505b', F.paint, 0, 3.4, -10, { rx: -Math.PI / 2 }); for (let j = 0; j < 4; j++) for (let i = 0; i < 16; i++) { if (j === 0 && i > 3 && i < 11) { if (i === 4) T(S3.box(35, 1.7, 4, 0.5), '#e4e6ec', F.paint, -41 + 7 * 5.2 + 2, 3.1, -1.6); continue } T(S3.box(4.5, 1.7, 4.2, 0.5), i === 3 && j === 2 ? '#f2c14e' : j === 3 ? '#aab0bd' : '#d8dbe2', F.paint, -39 + i * 5.2, 3.1, -1.6 - j * 5.2) } }
    // 스탠드: 받침, 마디 있는 팔, 원뿔 갓과 전구
    { const T = at(190, -31), G2 = '#3d757b'; T(S3.lathe([[22, 0], [22, 2.4], [20, 4], [6, 5.4], [3, 8], [0.02, 8]], 40), '#2f5d62', F.metal); for (const z of [-2, 2]) { T(S3.tube([[0, 7, z], [-8, 33, z], [-16, 58, z]], 1.3, 6, 10), G2, F.metal); T(S3.tube([[-16, 58, z], [3, 78, z], [22, 98, z]], 1.3, 6, 10), G2, F.metal) } T(S3.cyl(4.4, 4.4, 8, 20), '#f2c14e', F.metal, -16, 58, -4, { rx: Math.PI / 2 }); T(S3.tube([[-13, 50, 0], [0, 72, 0]], t => 1.6 + 0.4 * Math.sin(t * 90), 60, 8), '#c9ced6', F.metal); const U = T.sub(24, 99, 0, 0, 1, 0.55, 0.3); U(S3.ball(4), '#f2c14e', F.metal); U(S3.lathe([[3.4, 1], [6, 0], [9, -5], [19, -22], [19.8, -23], [18.6, -22.4], [8, -4], [0.1, -2]], 36), (x, y, z, nx, ny) => ny < -0.25 ? '#fff0b8' : G2, F.metal); U(S3.ball(6.4, 7.5, 6.4), '#fff6d2', F.glow, 0, -17, 0) }
    // 연필꽂이: 속이 빈 통과 깎은 육각 연필
    const pencil = (T, x, z, h, c, rx, rz) => { const U = T.sub(x, 4, z, 0, 1, rz, rx); U(S3.prism(2.7, 2.7, h - 12), c, F.paint); U(S3.lathe([[2.7, 0], [0.9, 7]], 18), '#ecd3a4', F.wood, 0, h - 12, 0); U(S3.lathe([[0.9, 0], [0.02, 2.6]], 12), LEAD, F.paint, 0, h - 5, 0) };
    { const T = at(182, -52); T(S3.lathe([[0.02, 0], [17, 0], [17.4, 1], [17.4, 35], [17, 36], [15.8, 36], [15.6, 34], [15.6, 3], [0.02, 3]], 40), '#59708c', F.metal); for (const y of [7, 29]) T(S3.torus(17.5, 0.6, 40, 6), '#7f95b0', F.metal, 0, y, 0, { rx: Math.PI / 2 }); [[-8, 4, 62, '#f2c14e', 0.05, 0.1], [-3, -6, 74, '#d9534f', -0.08, 0.02], [4, 5, 66, '#4f86c6', 0.08, -0.08], [9, -3, 58, '#5fa870', -0.03, -0.14]].forEach(q => pencil(T, ...q)); for (const [x, z, r] of [[-1, 3, 0.02], [2, -4, -0.05]]) T(S3.box(4.6, 62, 0.8, 0.2), '#c9ced6', F.metal, x, 4, z, { rz: r, ry: 0.5 }) }
    { const T = at(186, 54); T(S3.lathe([[0.02, 0], [13, 0], [17, 22], [18.4, 22.4], [18.8, 28], [17.4, 28.4], [16.4, 25], [0.02, 25]], 40), (x, y) => y > 22.2 ? '#d98360' : '#c26e4a', F.paint); T(S3.lathe([[13.5, 0], [19, 0.4], [20, 3], [18.6, 3], [17, 1.6]], 40), '#a85a3a', F.paint); T(S3.ball(15.6, 1.4, 15.6), '#5a3d2a', F.rock, 0, 25, 0); for (let i = 0; i < 15; i++) { const o = i % 3; T(S3.leaf(30 + 13 * hash1(i) - o * 5, 5.4 - o * 0.6, 0.35 + 0.28 * o, 9, 0.5), (x) => Math.abs(x) < 0.3 ? '#a5cf9a' : i % 2 ? '#4f8a5b' : '#64a36c', F.skin, Math.cos(i * 2.4) * 2, 25, Math.sin(i * 2.4) * 2, { ry: i * 2.4 }) } }
    // 파울 지역의 물건: 지우개, 클립, 압정, 주사위
    for (const [a, r, c] of [[-64, 124, '#e36f8a'], [63, 126, '#6fb0d8'], [130, 74, '#8fce86']]) at(r, a, 0, 0.35)(S3.ext([[-13, 0], [11, 0], [14, 9], [-10, 9]], 18, 1.4), c, F.paint, 0, 0, 9);
    for (const [r, a, k] of [[96, -112, 0.4], [92, 112, 2], [160, -20.5, 0.9], [158, 23, 2.2]]) at(r, a, 0.9, k)(S3.tube([[0, 0, 0], [0, 0, 12], [2.6, 0, 14.6], [5.2, 0, 12], [5.2, 0, -5], [2, 0, -8.4], [-1.6, 0, -5], [-1.6, 0, 14], [2.6, 0, 18.4], [7, 0, 14], [7, 0, 0]], 0.55, 60, 8), '#c9ced6', F.metal);
    for (const [r, a, c] of [[150, -39, '#e0564a'], [154, 41, '#4f86c6'], [100, 160, '#f2c14e'], [84, -150, '#5fa870']]) at(r, a, 0)(S3.lathe([[5, 0], [5.4, 0.6], [4.6, 1.8], [2.2, 3], [1.9, 7], [3.6, 8.6], [3.7, 9.6], [0.02, 10]], 24), c, F.paint);
    { const T = at(98, 178, 7, 0.6); T(S3.box(14, 14, 14, 1.8), '#f4f1ea', F.paint, 0, -7, 0); for (const [x, y] of [[-3.6, 3.6], [3.6, -3.6], [0, 0]]) T(S3.ball(1.4, 1.4, 0.4, 10), '#c0392b', F.paint, x, y, 7) }
    // 담장: 자, 지우개, 연필, 책 더미, 머그잔, 메모지
    const mug = [];
    for (const w of B.walls) {
      const a = (w.a0 + w.a1) / 2, h = w.h, L = w.L;
      if (a < -25) { w(S3.ext([[0, 0], [2.6, 0], [2.6, h - 0.5], [0.7, h], [0, h - 0.25]], L, 0), '#dcae66', F.wood, 0, 0, 0, { ry: -Math.PI / 2 }); w(S3.box(L, 0.18, 0.5, 0), '#f4d79a', F.metal, L / 2, h - 0.2, -0.2); const n = 60; for (let i = 0; i <= n; i++) w(S3.box(i % 10 ? 0.12 : 0.2, i % 10 ? i % 5 ? 0.6 : 0.95 : 1.4, 0.1, 0), '#5b3a1c', F.paint, 0.2 + i / n * (L - 0.4), h - 0.3 - (i % 10 ? i % 5 ? 0.6 : 0.95 : 1.4), 0.03) }
      else if (a < -10) { w(S3.box(L * 0.36, h, 11, 1), '#f3efe8', F.paint, L * 0.82, 0, -5.5); w(S3.box(L * 0.7, h + 0.3, 11.5, 0.5), '#3f6fb0', F.paint, L * 0.35, 0, -5.6); for (const y of [1.4, 5.4]) w(S3.box(L * 0.7, 0.75, 0.2, 0), '#ffffff', F.paint, L * 0.35, y, 0.18); w(S3.lump(1.6, 0.4, 1.2, 0.3, 3, 10), '#d9d4ca', F.paint, L * 0.95, 0.2, 1) }
      else if (a < 12) { const R = h / 2, hex = (r0, r1, l) => S3.prism(r0, r1, l), T = w.sub(0, R * 0.97, -R * 0.9, 0, 1, -Math.PI / 2); T(hex(R, R, L * 0.8), '#f2b632', F.paint, 0, L * 0.08, 0); T(S3.cyl(R * 0.96, R * 0.96, L * 0.05, 24), '#c9ced6', F.metal, 0, L * 0.035, 0); for (const y of [0.042, 0.055, 0.07]) T(S3.torus(R * 0.97, 0.1, 24, 6), '#9aa0aa', F.metal, 0, L * y, 0, { rx: Math.PI / 2 }); T(S3.lathe([[0.02, -0.4], [R * 0.7, -0.2], [R * 0.92, 0.6], [R * 0.92, L * 0.035]], 24), '#e58aa0', F.paint); T(S3.lathe([[R * 0.98, 0], [R * 0.32, L * 0.09]], 24), '#ecd3a4', F.wood, 0, L * 0.88, 0); T(S3.lathe([[R * 0.32, 0], [0.05, L * 0.032]], 16), LEAD, F.metal, 0, L * 0.968, 0); w(S3.box(L * 0.2, h * 0.7, 1.4, 0.2), '#c9a878', F.wood, L * 0.9, 0, -4) }
      else if (a < 25.3) { let y = 0; for (const [q, c, o, k] of [[3.4, '#a8433a', 0, 0], [2.5, '#2f6a7c', 0.9, -0.03], [3.3, '#d9a441', 0.2, 0.025], [2.8, '#5a7a4c', 0.5, -0.015]]) { const T = w.sub(L / 2 + o * 0.6, y, -7.4, k), Z = 14; T(S3.box(L - 0.4 - o, 0.36, Z, 0.12), c, F.paint); T(S3.box(L - 0.4 - o, 0.36, Z, 0.12), c, F.paint, 0, q - 0.36, 0); T(S3.box(L - 1.4 - o, q - 0.7, Z - 1.2, 0), '#f3ead2', F.wood, 0, 0.35, -0.3); T(S3.ext(roundRect(L - 0.4 - o, q, 0.3), 0.7, 0.2), c, F.paint, 0, q / 2, Z / 2 + 0.05); for (const t of [-0.38, -0.3, 0.28]) T(S3.box(0.5, q, 0.16, 0), tone(c, 1.35), F.metal, t * L, 0, Z / 2 + 0.1); T(S3.box(L * 0.28, q * 0.3, 0.14, 0), tone(c, 1.5), F.paint, 0, q * 0.36, Z / 2 + 0.08); y += q } }
      else if (a < 36.7) mug.push(w);
      else { for (let i = 0; i < 10; i++) w(S3.box(L - 0.4 + 0.3 * hash1(i), h / 10 - 0.03, 10, 0), i % 2 ? '#f2e27a' : '#e2cf62', F.paint, L / 2 + 0.25 * (hash1(i + 3) - 0.5), i * h / 10, -5.05 - 0.2 * hash1(i + 7)); w(S3.leaf(9, L * 0.42, 0.45, 8, 0), '#fbf0a0', F.paint, L / 2, h, -9.6, { rx: 1.35 }) }
    }
    if (mug.length) { const T = B.spot(new THREE.Matrix4().makeTranslation(-119 * Math.sin(31 * D2R), 0, 119 * Math.cos(31 * D2R)).multiply(new THREE.Matrix4().makeRotationY(-31 * D2R + Math.PI))); T(S3.lathe([[0.02, 0], [10.6, 0], [11.4, 0.5], [12, 1.8], [12, 9.4], [11.8, 10], [11.2, 10.1], [10.8, 9.6], [10.8, 1.5], [0.02, 1.4]], 64), (x, y) => y > 3.9 && y < 6.1 ? '#f4e3c4' : y > 9.5 ? '#fff6e6' : '#e06d4c', F.glass); T(S3.cyl(10.8, 10.8, 0.3, 48), '#4a2c1a', F.glass, 0, 8.6, 0); T(S3.torus(3.6, 0.95, 28, 12, Math.PI * 1.2), '#e06d4c', F.glass, 11.4, 5, 0, { rz: -Math.PI * 0.6 }); for (const o of [-3, 2]) T(S3.tube(Array.from({ length: 9 }, (_, i) => [o + Math.sin(i * 0.9) * 1.3, 9 + i * 1.6, 0]), t => 0.75 * Math.sin(Math.PI * Math.min(0.97, t + 0.05)), 16, 7), '#efe6d6', F.cloud) }
  },
  'christmas-village'(B) {
    const { at } = B, SNOW = '#e2ebf3', LAMP = ['#ffd76a', '#ff6b6b', '#7fe0a0', '#7fc4ff'];
    B.land(520, (d, a, r) => step01(6, 40, d) * (2 + 2.4 * noise3(a * 0.14, r * 0.03, 2)) + step01(90, 330, d) * 26 * (0.55 + 0.5 * noise3(a * 0.07, 7, 1)), SNOW, F.snow, 20, 120);
    range(B, 400, 70, '#7e97b8', 7, F.rock, [SNOW, 0.34]); range(B, 500, 112, '#5f7da6', 3, F.rock, [SNOW, 0.42]);
    // 전나무: 층마다 처진 가지 끝에 눈이 얹힌다
    const pine = (T, h, c, id, n = 5, rich) => { T(S3.cyl(h * 0.045, h * 0.03, h * 0.3, 10), '#5f4030', F.bark); for (let i = 0; i < n; i++) { const u = i / n, y = h * (0.12 + u * 0.78), R = h * 0.3 * (1 - u * 0.86), H = h * (0.34 - u * 0.12), m = seg(rich ? 26 : 14), g = new THREE.ConeGeometry(1, 1, m * 2, 3, true), P = g.attributes.position; for (let k = 0; k < P.count; k++) { const x = P.getX(k), v = P.getY(k) + 0.5, z = P.getZ(k), t = Math.atan2(z, x), j = Math.round((t / Math.PI + 1) * m), q = (1 - v) ** 1.25 * R * (j % 2 ? 1 : 0.8) * (1 + 0.1 * hash1(j % (m * 2) + i * 9 + id)); P.setXYZ(k, Math.cos(t) * q, v * H - (1 - v) ** 3 * H * (j % 2 ? 0.2 : 0.06), Math.sin(t) * q) } T(flatten(g), (x, yy, z, nx, ny) => { const q = Math.hypot(x, z) / R; return ny > 0.12 && q > 0.52 + 0.22 * noise3(x * 1.3 + id, yy, z * 1.3) && !(rich && q < 0.9) && !(rich && hash1(Math.round(x + z) + i) < 0.55) ? SNOW : tone(c, 0.86 + 0.22 * u + 0.1 * hash1(Math.round(x * 9) + id)) }, F.leaf, 0, y, 0, { ry: i * 0.5 }) } };
    for (let i = 0; i < 76; i++) { const a = -180 + i * 4.75 + 2 * hash1(i), k = Math.abs(a) < 88, r = (k ? 218 : 96) + i % 3 * 14; pine(at(r, a, k ? 2 : 0, i), 18 + 14 * hash1(i + 0.4), i % 2 ? '#1f5442' : '#2b6b50', i, 4) }
    // 큰 트리: 장식 줄이 나무를 감아 오른다
    { const T = at(168, 0), H = 92; pine(T, H, '#1f5f45', 5, 7, true); const cone = (y, t) => { const R = H * 0.3 * (1 - (y / H - 0.1) * 1.0) * 0.96; return [Math.cos(t) * R, y, Math.sin(t) * R] }; T(S3.tube(Array.from({ length: 90 }, (_, i) => cone(13 + i * 0.8, i * 0.42)), 0.42, 260, 5), '#f6d27a', F.metal); for (let i = 0; i < 96; i++) { const p = cone(12 + i * 0.76, i * 2.4); T(S3.ball(1.25 + 0.5 * hash1(i), undefined, undefined, 10), LAMP[i % 4], i % 3 ? F.glow : F.glass, p[0] * 1.03, p[1] - 0.8, p[2] * 1.03) } T(S3.ext(starPts(5, 8.4, 3.5), 2.6, 1.1), '#ffd257', F.glow, 0, H + 4.5, 1.3); T(S3.ext(starPts(5, 5, 2), 0.6), '#fff3b8', F.glow, 0, H + 4.5, 1.9);
      for (let i = 0; i < 12; i++) { const t = i * 0.524, c = ['#c8353f', '#2f7fc4', '#e8a92e', '#7a4fb0'][i % 4], U = T.sub(Math.cos(t) * 20, 0, Math.sin(t) * 16, i * 1.3), s = 4 + 3 * hash1(i); U(S3.box(s, s * 0.8, s, 0.2), c, F.paint); U(S3.box(s * 0.16, s * 0.82, s * 1.02, 0), '#fff1dc', F.paint); U(S3.box(s * 1.02, s * 0.82, s * 0.16, 0), '#fff1dc', F.paint) } }
    // 통나무집: 겹친 통나무 벽, 두꺼운 눈 지붕, 굴뚝, 안으로 들어간 창
    const cabin = (r, a, w, h, c, id) => { const T = at(r, a, 0, (hash1(id) - 0.5) * 0.7), D = w * 0.72, n = Math.round(h / 1.5), lh = h / n, rise = w * 0.48; T(S3.box(w - 1, h, D - 1, 0), tone(c, 0.75), F.wood); for (let i = 0; i < n; i++) { const o = i % 2 ? 0.9 : 0.2; for (const z of [-D / 2, D / 2]) T(S3.cyl(lh * 0.54, lh * 0.54, w + 1 + o, 8), tone(c, 0.92 + 0.16 * hash1(i + id)), F.bark, -(w + 1 + o) / 2, (i + 0.5) * lh, z, { rz: -Math.PI / 2 }); for (const x of [-w / 2, w / 2]) T(S3.cyl(lh * 0.54, lh * 0.54, D + 2 - o, 8), tone(c, 0.88 + 0.16 * hash1(i * 3 + id)), F.bark, x, (i + 0.5) * lh, -(D + 2 - o) / 2, { rx: Math.PI / 2 }) }
      T(S3.ext([[-w / 2, 0], [w / 2, 0], [0, rise]], D), tone(c, 0.95), F.wood, 0, h, D / 2); const sl = Math.hypot(w / 2, rise) + 2.6, an = Math.atan2(rise, w / 2); for (const s of [-1, 1]) { const U = T.sub(0, h + rise, 0, 0, 1, -s * an); U(S3.box(sl, 0.7, D + 4, 0.1), '#5a3826', F.wood, s * sl / 2, -0.7, 0); U(S3.box(sl + 0.6, w * 0.085, D + 5, w * 0.035), SNOW, F.snow, s * (sl + 0.6) / 2, 0, 0); for (let i = 0; i < 6; i++) U(S3.lathe([[0.3, 0], [0.02, -1.2 - 1.6 * hash1(i + id)]], 6), '#d8ecf8', F.glass, s * sl, 0, (i / 5 - 0.5) * D) }
      T(S3.box(w * 0.15, w * 0.62, w * 0.15, 0.1), '#8a5a45', F.brick, w * 0.27, h, -D * 0.12); T(S3.box(w * 0.2, w * 0.06, w * 0.2, 0.2), SNOW, F.snow, w * 0.27, h + w * 0.62, -D * 0.12); for (let i = 0; i < 4; i++) T(S3.lump(1.1 + i * 0.6, 1 + i * 0.5, 1.1 + i * 0.6, 0.2, i + id, 9), '#c9d6e6', F.cloud, w * 0.27 + i * 1.4, h + w * 0.78 + i * 2.6, -D * 0.12);
      T(S3.box(w * 0.22, h * 0.62, 0.7, 0.1), '#6b3a28', F.wood, 0, 0, D / 2 + 0.7); T(S3.box(w * 0.28, 0.6, 2.4, 0.15), SNOW, F.snow, 0, 0, D / 2 + 1.6); T(S3.torus(w * 0.055, w * 0.018, 18, 7), '#3f9a5f', F.leaf, 0, h * 0.44, D / 2 + 1.3); for (const u of [-0.31, 0.31]) { const x = w * u; T(S3.box(w * 0.19, h * 0.42, 0.4, 0), '#ffd98a', F.glow, x, h * 0.3, D / 2 + 0.72); for (const q of [-1, 1]) { T(S3.box(0.5, h * 0.46, 0.8, 0.08), '#7a4630', F.wood, x + q * w * 0.098, h * 0.28, D / 2 + 1); T(S3.box(w * 0.075, h * 0.44, 0.4, 0.08), '#a8323a', F.wood, x + q * w * 0.15, h * 0.29, D / 2 + 0.9) } T(S3.box(0.4, h * 0.42, 0.3, 0), '#7a4630', F.wood, x, h * 0.3, D / 2 + 1.05); T(S3.box(w * 0.19, 0.4, 0.3, 0), '#7a4630', F.wood, x, h * 0.5, D / 2 + 1.05); T(S3.box(w * 0.24, 0.6, 1.6, 0.15), SNOW, F.snow, x, h * 0.26, D / 2 + 1.2) } for (let i = 0; i < 9; i++) T(S3.ball(0.5, undefined, undefined, 7), LAMP[i % 4], F.glow, w * ((i + 0.5) / 9 - 0.5), h * 0.93 - 0.5 * Math.sin(i * 1.6) ** 2, D / 2 + 1.2) };
    [[-66, 168, 26, 13, '#a9674a'], [-49, 168, 22, 12, '#b8784f'], [-16.5, 178, 20, 11, '#9c5a42'], [15.5, 180, 21, 12, '#b8784f'], [27, 170, 26, 14, '#a9674a'], [42, 166, 20, 11, '#9c5a42'], [58, 168, 26, 14, '#b8784f'], [120, 76, 22, 12, '#a9674a'], [-128, 76, 24, 13, '#9c5a42'], [178, 70, 22, 12, '#b8784f']].forEach(([a, r, w, h, c], i) => cabin(r, a, w, h, c, i));
    const snowman = (r, a, s) => { const T = at(r, a, 0, 0.15).sub(0, 0, 0, 0, s); for (const [y, q] of [[2.2, 2.6], [5.6, 1.95], [8.3, 1.4]]) T(S3.lump(q, q * 0.94, q, 0.05, y, 20), SNOW, F.snow, 0, y, 0); T(S3.cyl(1.9, 1.9, 0.3, 26), '#23303f', F.paint, 0, 9.3, 0, { rz: 0.08 }); T(S3.lathe([[1.15, 0], [1.2, 2], [1.05, 2.15], [0.02, 2.15]], 24), '#23303f', F.paint, 0, 9.5, 0, { rz: 0.08 }); T(S3.cyl(1.2, 1.2, 0.45, 24), '#c8353f', F.paint, 0, 9.6, 0, { rz: 0.08 }); T(S3.lathe([[0.3, 0], [0.02, 1.9]], 10), '#ff8a3c', F.paint, 0, 8.3, 1.2, { rx: Math.PI / 2 }); for (const u of [-0.5, 0.5]) T(S3.ball(0.19), '#23303f', F.paint, u, 8.8, 1.25); for (let i = 0; i < 5; i++) T(S3.ball(0.11), '#23303f', F.paint, (i - 2) * 0.28, 7.72 + 0.07 * (i - 2) ** 2, 1.27); for (const y of [4.8, 5.7, 6.5]) T(S3.ball(0.2), '#23303f', F.paint, 0, y, y < 5 ? 1.8 : y < 6 ? 1.92 : 1.75); T(S3.torus(1.35, 0.42, 28, 10), '#d8343a', F.paint, 0, 7.1, 0, { rx: Math.PI / 2 }); T(S3.box(0.8, 2.6, 0.35, 0.12), '#d8343a', F.paint, 0.9, 4.7, 1.8, { rz: 0.12 }); for (const u of [-1, 1]) { T(S3.tube([[u * 1.6, 5.8, 0], [u * 2.8, 6.7, 0.3], [u * 4, 7.8, 0.2]], 0.14, 6, 6), '#6b4a35', F.bark); T(S3.tube([[u * 3.3, 7.1, 0.3], [u * 3.5, 8, 0.5]], 0.09, 3, 5), '#6b4a35', F.bark) } }; snowman(140, -38, 1.7); snowman(138, 36, 1.4);
    // 폴대: 줄무늬가 감겨 오르는 지팡이 사탕. 곧은 부분이 26m
    for (const s of [-1, 1]) { const T = at(B.edge(s * 45) + 0.2, s * 45), H = 25.8, R = 3.5, L = H + Math.PI * R, r = 0.58, n = LITE ? 130 : 240, m = 12, p = [], ix = [], u = []; for (let i = 0; i <= n; i++) { const d = i / n * L, k = d < H ? 0 : (d - H) / R, x = d < H ? 0 : s * (R - Math.cos(k) * R), y = d < H ? d : H + Math.sin(k) * R, nx = Math.cos(k), ny = -Math.sin(k) * s; for (let j = 0; j <= m; j++) { const q = (j / m - d / 2.6) * Math.PI * 2, e = i === n ? 0.02 : r; p.push(x + (d < H ? 1 : nx) * Math.cos(q) * e, y + (d < H ? 0 : ny) * Math.cos(q) * e, Math.sin(q) * e); u.push(d, q); if (i && j) { const z = i * (m + 1) + j; ix.push(z - m - 2, z - 1, z, z - m - 2, z, z - m - 1) } } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); const N = g.attributes.normal; if (N.getX(0) < 0) for (let i = 0; i < N.array.length; i++) N.array[i] *= -1; const stripe = []; for (const w of [0, 1]) { const I2 = []; for (let t = 0; t < ix.length; t += 6) { if ((t / 6 % m < m / 2 ? 0 : 1) === w) I2.push(...ix.slice(t, t + 6)) } const q = g.clone(); q.setIndex(I2); stripe.push(q) } T(stripe[0], '#e0333c', F.paint); T(stripe[1], '#f4f6f8', F.paint); T(S3.lump(2.4, 0.9, 2, 0.15, 3, 14), SNOW, F.snow, 0, 0, -1.6); g.dispose() }
    { const M2 = at(560, 33, 158); for (const [q, c] of [[37, '#e9d9a6'], [34, '#fff6d6']]) M2(S3.ball(q, q, 3, 40), c, F.glow, 0, 0, q === 34 ? 1.4 : 0); const K2 = '#26314f', T = M2.sub(-6, 0, 8, 0, 1, 0.13); T(S3.ext([[-9, -2], [8, -2], [11, 4], [8, 4], [5, 1], [-7, 1], [-11, 6]], 4, 0.4), K2, F.glow); T(S3.ball(3.2, 4.6, 2.4), K2, F.glow, -2, 4, -2); T(S3.ball(1.7), K2, F.glow, -1.4, 9.4, -2); for (let i = 0; i < 4; i++) { const U = T.sub(20 + i * 10, 2 + (i % 2), -2); U(S3.ball(4, 1.9, 1.5), K2, F.glow); U(S3.tube([[3, 1, 0], [5, 4, 0], [6.6, 5, 0]], 0.9, 5, 6), K2, F.glow); for (const x of [-3, -2, 2.4, 3.2]) U(S3.tube([[x, -1, 0], [x + 0.8, -3.4, 0], [x - 0.6, -5.4, 0]], 0.36, 4, 5), K2, F.glow); for (const s of [-1, 1]) U(S3.tube([[5.4, 5.6, 0], [5.2, 8.4, s], [6.8, 10, s * 1.6]], 0.26, 4, 5), K2, F.glow) } }
    for (let i = 0; i < 110; i++) at(130 + 250 * hash1(i + 0.2), -180 + 360 * hash1(i + 0.5), 14 + 130 * hash1(i + 0.8))(new THREE.OctahedronGeometry(0.4 + 0.5 * hash1(i)), '#ffffff', F.glow);
    // 담장: 방향·색·높이가 제각각인 선물 상자. 뚜껑, 십자 리본, 고리 매듭
    const gifts = B.P.gifts; let gi = 0;
    for (const w of B.walls) { const { L, h } = w; if (w.a0 > -16.5 && w.a0 < 0) { for (let j = 0; j < 36; j++) { const x = (j + 0.5) / 36 * L, q = L / 36; w(S3.ext([[-q * 0.47, 0], [q * 0.47, 0], [q * 0.47, h - 0.4], [0, h - 0.05], [-q * 0.47, h - 0.4]], 0.5, 0.08), tone('#8a5638', 0.88 + 0.22 * hash1(j)), F.wood, x, 0, 0.02); w(S3.lump(q * 0.5, 0.17, 0.4, 0.2, j, 8), SNOW, F.snow, x, h - 0.12, -0.25) } for (const y of [0.55, 1.7]) w(S3.box(L, 0.3, 0.4, 0.06), '#6b412a', F.wood, L / 2, y, -0.6); w(S3.tube(Array.from({ length: 49 }, (_, j) => [j / 48 * L, 1.75 + 0.4 * Math.cos(j * Math.PI / 3), 0.16]), 0.13, 150, 6), '#2c5d45', F.leaf); for (let j = 0; j < 48; j++) w(S3.ball(0.27, undefined, undefined, 8), LAMP[j % 4], F.glow, (j + 0.5) / 48 * L, 1.6 + 0.4 * Math.cos((j + 0.5) * Math.PI / 3), 0.24); continue }
      const [, , , , , c, k] = gifts[gi], D = 7 + 3 * hash1(gi + 0.3), dot = gi % 3, U = w.sub(L / 2, 0, -D / 2); gi++; U(S3.box(L - 0.1, h - 0.5, D, 0.18), c, F.paint); U(S3.box(L + 0.35, 1, D + 0.35, 0.18), tone(c, 1.16), F.paint, 0, h - 1, -0.02);
      if (dot === 1) for (let i = 0; i < 14; i++) U(S3.ball(0.36, 0.36, 0.09, 8), tone(c, 1.4), F.paint, (hash1(i + gi) - 0.5) * L * 0.92, 0.5 + hash1(i * 3 + gi) * (h - 2), D / 2); if (dot === 2) for (let i = 0; i < 9; i++) U(S3.box(0.32, h - 1.1, 0.1, 0), tone(c, 1.32), F.paint, (i / 8 - 0.5) * L * 0.9, 0.05, D / 2 + 0.02);
      const rib = 1.15; U(S3.box(rib, h + 0.06, D + 0.5, 0.06), k, F.paint); U(S3.box(L + 0.5, rib * 0.8, D + 0.5, 0.06), tone(k, 0.95), F.paint, 0, h * 0.4, 0); U(S3.box(L + 0.45, 0.1, rib, 0), k, F.paint, 0, h, 0);
      const Y = U.sub(0, h, D * 0.24, 0.5 * (hash1(gi) - 0.5), 1.15); for (const q of [-1, 1]) { Y(S3.torus(1.05, 0.34, 22, 8), k, F.paint, q * 1.25, 0.75, 0, { rz: q * 0.35, s: [1.25, 0.72, 1.6] }); Y(S3.ext([[0, 0], [q * 2.4, -0.1], [q * 2.9, 0.5], [q * 2.2, 0.75], [q * 2.5, 1.2]], 0.16), tone(k, 0.84), F.paint, 0, 0.1, 1, { rx: -1.2 }) } Y(S3.ball(0.55, 0.5, 0.6), tone(k, 1.1), F.paint, 0, 0.6, 0) }
  },
  'lava-crater'(B) {
    const { at } = B, HOT = ['#c93a17', '#ff7a1f', '#ffd15a'], BAS = '#4b4147', hot = (x, y, z) => HOT[Math.max(0, Math.min(2, Math.floor(1.4 + 1.6 * noise3(x * 0.35, y * 0.12, z * 0.35))))];
    B.land(500, (d, a, r) => step01(8, 60, d) * (3 + 4 * noise3(a * 0.2, r * 0.04, 1)) + step01(110, 330, d) * 24 * (0.6 + noise3(a * 0.1, r * 0.01, 3)), (x, y) => y < 0.9 && noise3(x * 0.05, 3, y) > 0.35 ? HOT[1] : '#33282b', F.rock, 26, 130);
    range(B, 300, 62, '#3a2c31', 5, F.rock, null, 30); range(B, 430, 96, '#3a1c1f', 9);
    // 큰 화산: 골이 팬 원뿔, 터진 분화구, 골을 따라 흐르는 용암
    { const T = at(430, -13), n = seg(90), g = new THREE.CylinderGeometry(1, 1, 1, n, 14, true), P = g.attributes.position, prof = (v, t) => mixv(178, 31, v ** 0.58) * (1 + (0.1 * noise3(Math.cos(t) * 5, v * 2, Math.sin(t) * 5) + 0.05 * Math.sin(t * 17)) * (1 - v * 0.6)); for (let i = 0; i < P.count; i++) { const t = Math.atan2(P.getZ(i), P.getX(i)), v = P.getY(i) + 0.5, r = prof(v, t); P.setXYZ(i, Math.cos(t) * r, v * 150 + (v > 0.99 ? 6 * noise3(Math.cos(t) * 3, 2, Math.sin(t) * 3) : 0), Math.sin(t) * r) } T(flatten(g), (x, y) => y > 138 ? '#5a3230' : '#3a2a30', F.rock); T(S3.cyl(29, 29, 2, 40), HOT[2], F.glow, 0, 143, 0);
      const flow = (t0, w, id) => { const pts = Array.from({ length: 13 }, (_, i) => { const v = 1 - i / 12 * 0.8, t = t0 + 0.16 * Math.sin(i * 1.1 + id) + 0.1 * noise3(i * 0.7, id, 0), r = prof(v, t) + 0.6; return [Math.cos(t) * r, v * 150 + 1, Math.sin(t) * r] }); T(S3.tube(pts, u => [w * 0.35, w * (0.8 + 0.5 * u + 0.25 * Math.sin(u * 23 + id))], 40, 10, true), HOT[0], F.glow); T(S3.tube(pts.map(q => [q[0] * 1.004, q[1] + 0.5, q[2] * 1.012 + 0.7]), u => [w * 0.35, w * (0.42 + 0.3 * u + 0.1 * Math.sin(u * 31))], 40, 10, true), HOT[1], F.glow); T(S3.tube(pts.map(q => [q[0] * 1.006, q[1] + 1, q[2] * 1.02 + 1.4]), u => [w * 0.3, w * (0.16 + 0.08 * Math.sin(u * 19))], 40, 8, true), HOT[2], F.glow) }; flow(1.95, 8, 1); flow(1.15, 6.4, 2); flow(1.55, 5, 5); flow(2.6, 6, 7);
      for (let i = 0; i < 46; i++) { const t = (hash1(i) - 0.5) * 2.2, L = 14 + 50 * hash1(i + 0.5); T(S3.rock(1 + 2 * hash1(i + 0.2), 1.4 + 2.6 * hash1(i + 0.4), 1.2, i), HOT[1 + i % 2], F.glow, Math.sin(t) * L, 154 + Math.cos(t) * L * 0.9, 12 * (hash1(i + 0.9) - 0.5)) } for (let i = 0; i < 16; i++) T(S3.lump(20 + i * 4.2, 14 + i * 2.6, 18 + i * 3, 0.24, i, 16, 2.4), i < 3 ? '#9a4630' : tone('#7a5454', 1.1 - 0.02 * i), F.cloud, -i * 9 + 14 * Math.sin(i * 1.7), 176 + i * 13, -10 - i * 2) }
    // 절벽과 용암 폭포
    for (const [a, r, w, h] of [[-74, 200, 60, 58], [-50, 214, 50, 44], [31, 222, 56, 50], [52, 214, 54, 62], [78, 200, 60, 56], [150, 130, 70, 50], [-140, 130, 70, 56]]) { const T = at(r, a); for (let i = 0; i < 15; i++) { const x = (i / 14 - 0.5) * w * 1.15, q = 1 - Math.abs(i - 7) / 11, k = h * q * (0.82 + 0.3 * hash1(i + a)); T(S3.prism(w * 0.075, w * 0.066, k, 6), tone('#3a2d32', 0.9 + 0.3 * hash1(i * 3 + a)), F.rock, x, 0, -5 - 7 * hash1(i + a * 2), { ry: i }); T(S3.prism(w * 0.055, w * 0.05, k * (0.35 + 0.35 * hash1(i + 4)), 6), tone('#463840', 0.95 + 0.2 * hash1(i)), F.rock, x + 1, 0, 4 + 4 * hash1(i + 9), { ry: i * 2 }) } T(S3.tube([[0, h * 0.84, -4], [0, h * 0.86, 6], [0.5, h * 0.78, 10.6], [-0.6, h * 0.5, 11.4], [0.6, h * 0.2, 11.6], [0, 0, 12.4]], u => [1.2, w * (0.045 + 0.03 * u + 0.008 * Math.sin(u * 30))], 22, 14, true), hot, F.glow); T(S3.lump(w * 0.16, 0.8, 6, 0.2, a, 16), hot, F.glow, 0, 0.3, 15) }
    // 육각 현무암 기둥 무리
    for (let i = 0; i < 46; i++) { const a = -180 + i * 7.9 + 2 * hash1(i), k = Math.abs(a) < 88, r = k ? 158 + 22 * hash1(i) : B.edge(a) + 24, T = at(r, a, 0, i), H = (10 + 22 * hash1(i + 0.6)) * (Math.abs(a) < 14 ? 0.42 : 1); for (let j = 0; j < 9; j++) { const t = j * 2.4, d = 2.3 * Math.sqrt(j) * 1.2; T(S3.prism(2.5, 2.4, H * (1 - 0.075 * j) * (0.75 + 0.35 * hash1(i * 9 + j)), 6), (x, y, z, nx, ny) => ny > 0.8 ? '#75646b' : tone(BAS, 0.86 + 0.24 * hash1(i + j * 3)), F.rock, Math.cos(t) * d, 0, Math.sin(t) * d) } if (i % 4 === 0) T(S3.lump(4.6, 0.5, 3.4, 0.25, i, 14), hot, F.glow, 4, 0.2, 5) }
    for (let i = 0; i < 90; i++) at(140 + 180 * hash1(i + 0.2), -180 + 360 * hash1(i + 0.5), 8 + 100 * hash1(i + 0.8))(new THREE.OctahedronGeometry(0.35 + 0.5 * hash1(i)), HOT[1 + i % 2], F.glow);
    // 담장: 높이가 조금씩 다른 육각 돌기둥과 틈의 용암
    for (const w of B.walls) { const q = 1.86, n = Math.round(w.L / q), s = w.L / n; w(S3.box(w.L + 0.3, w.h * 0.93, 1, 0), HOT[0], F.glow, w.L / 2, 0, -1.5); w(S3.box(w.L + 0.3, w.h * 0.6, 2.2, 0), '#2a2429', F.rock, w.L / 2, 0, -3); for (let i = 0; i < n; i++) for (const b of [0, 1]) { const H = w.h + 0.1 - (b ? -0.9 * hash1(i * 7 + w.i) : 0.42 * hash1(i * 3 + w.i * 11)), R = s * 0.565; w(S3.prism(R, R * 0.97, H, 6), (x, y, z, nx, ny) => ny > 0.8 ? '#7d6a71' : tone('#5a5057', 0.84 + 0.28 * hash1(i * 5 + w.i + b)), F.rock, (i + 0.5 + b * 0.5) * s, 0, -R * 0.88 - b * 1.55, { ry: 0 }) } for (let i = 0; i < n; i++) if (hash1(i * 5 + w.i) < 0.3) w(S3.tube([[i * s, 0, 0.02], [i * s + 0.12, w.h * 0.3, -0.05], [i * s - 0.06, w.h * 0.72, -0.08]], u => 0.2 * (1 - u * 0.7), 6, 6), HOT[1 + i % 2], F.glow) }
  },
  'pyramid-desert'(B) {
    const { at } = B, ST = '#cfa768', TEAL = '#2fa7a0';
    B.land(560, (d, a, r) => { const x = r * Math.sin(a * D2R), z = r * Math.cos(a * D2R), rid = Math.abs(noise3(x * 0.012 + 3, z * 0.018, 2)); return step01(8, 60, d) * (1.5 + 2.4 * noise3(x * 0.04, z * 0.05, 1)) + step01(70, 330, d) * (26 * (1 - rid) ** 2.2 * (0.7 + 0.4 * noise3(x * 0.007, z * 0.007, 6))) }, (x, y) => y > 15 ? '#d9b071' : '#cc9f5e', F.sand, 44, 210);
    range(B, 520, 30, '#c4945a', 6, F.sand);
    // 층마다 뒤로 물러나는 계단 피라미드. 모서리가 홈을 보게 돌려 두 면이 보인다
    const pyramid = (r, a, w, h, ry, id) => { const T = at(r, a, -1, ry), n = LITE ? 16 : 24, W = w * 1.5; for (let i = 0; i < n - 2; i++) { const s = W * (1 - i / n); T(S3.box(s, h / n + 0.05, s, LITE || r > 380 ? 0 : 0.35), tone(ST, 0.93 + 0.13 * hash1(i + id)), F.stone, 0, i * h / n, 0); if (i % 3 === 0 && !LITE) for (let k = 0; k < 10; k++) for (const q of [0, 1]) { const x = (hash1(i * 31 + k + q * 7 + id) - 0.5) * s * 0.9, b = h / n * 0.85; T(S3.box(b * 1.5, b, b, 0), tone(ST, 0.86 + 0.24 * hash1(k + i)), F.rock, q ? s / 2 : x, (i) * h / n + 0.1, q ? x : s / 2) } } T(S3.prism(W * 2 / n * 0.72, 0.02, h * 2.4 / n, 4), '#ffe9a8', F.metal, 0, h * (n - 2) / n, 0, { ry: Math.PI / 4 }); T(S3.box(9, 11, 5, 0.4), tone(ST, 0.85), F.rock, 0, 0, W / 2); T(S3.box(5, 8, 5.4, 0), '#3a2a20', F.paint, 0, 0, W / 2) };
    pyramid(400, -27, 118, 122, 0.62, 1); pyramid(350, 12, 92, 96, 0.55, 2); pyramid(320, 45, 60, 60, 0.7, 3); pyramid(330, 130, 100, 100, 0.6, 4); pyramid(330, -120, 80, 84, 0.7, 5);
    // 오벨리스크: 네모 단, 점점 가늘어지는 몸, 금빛 뿔, 새긴 무늬
    const obelisk = (T, h, w, pole) => { T(S3.box(w * 3.2, h * 0.025, w * 3.2, 0.12), tone(ST, 0.8), F.rock); T(S3.box(w * 2.6, h * 0.045, w * 2.6, 0.12), tone(ST, 0.92), F.rock, 0, h * 0.025, 0); const y0 = h * 0.07, H = h - y0, q = Math.SQRT2; T(S3.prism(w * q, w * 0.68 * q, H, 4), pole ? '#d8b270' : ST, F.rock, 0, y0, 0, { ry: Math.PI / 4 }); T(S3.prism(w * 0.74 * q, 0.02, w * 1.7, 4), '#ffd257', F.metal, 0, h, 0, { ry: Math.PI / 4 }); for (let k = 0; k < 4; k++) { const U = T.sub(0, 0, 0, k * Math.PI / 2), z = y => w * (1 - 0.32 * (y - y0) / H); for (let i = 0; i < 9; i++) { const y = h * (0.12 + i * 0.094), s = z(y), d = [[[-0.3, 0], [0.3, 0], [0, 0.9]], [[-0.34, 0], [0.34, 0], [0.34, 0.28], [-0.34, 0.28]], circle(8, t => [Math.cos(t) * 0.32, 0.3 + Math.sin(t) * 0.32]), [[-0.34, 0], [-0.1, 0], [-0.1, 0.5], [0.34, 0.5], [0.34, 0.75], [-0.34, 0.75]]][(i + k) % 4]; U(S3.ext(d.map(([x, v]) => [x * s * 1.5, v * s * 1.6]), 0.22), '#7a5230', F.paint, 0, y, s + 0.06) } if (pole) for (const x of [-1, 1]) for (let i = 0; i < 6; i++) { const y = y0 + H * i / 6, s = z(y + H / 12); U(S3.box(0.16, H / 6 + 0.02, 0.14, 0), TEAL, F.glass, x * s * 0.8, y, s + 0.03) } } };
    for (const [a, h] of [[-9.5, 44], [9.5, 44], [-24, 34], [31, 34], [-58, 38], [60, 38], [-150, 30], [150, 30]]) obelisk(at(Math.abs(a) > 90 ? 66 : 176, a), h, h * 0.075); for (const s of [-1, 1]) obelisk(at(B.edge(s * 45) + 1.2, s * 45), 25.4, 1.05, true);
    // 엎드린 사자 몸 석상(특정 유적을 본뜨지 않음)
    { const T = at(222, -40, 3, -0.75).sub(0, 0, 0, 0, 1.15); T(S3.box(72, 3, 30, 0.6), tone(ST, 0.8), F.rock, 0, 0, 0); const U = T.sub(0, 3, 0); U(S3.tube([[-31, 6, 0], [-24, 9, 0], [-8, 9.5, 0], [6, 11, 0], [12, 12, 0]], t => [7.2 - 1.2 * Math.sin(t * 3.1) + 0.5, 8.4 - 1.6 * Math.sin(t * 3.1)], 18, 18), tone(ST, 0.92), F.rock); for (const z of [-7, 7]) { U(S3.ball(9, 8, 5), tone(ST, 0.9), F.rock, -21, 7, z); U(S3.ball(6, 6, 3.6), tone(ST, 0.96), F.rock, 6, 6, z * 0.86); U(S3.tube([[4, 3.2, z], [18, 2.6, z], [32, 2.4, z]], t => [2.8 - 0.4 * t, 3], 10, 12), tone(ST, 1), F.rock); for (const q of [-1.4, 0, 1.4]) U(S3.ball(2.2, 1.6, 0.9), tone(ST, 1.02), F.rock, 33, 1.6, z + q) } U(S3.tube([[-30, 5, 6], [-34, 3, 12], [-22, 1.6, 16]], 1.2, 12, 8), tone(ST, 0.86), F.rock); U(S3.tube([[9, 9, 0], [12, 17, 0], [13.4, 24, 0]], t => [7 - 2.4 * t, 7 - 2 * t], 8, 16), ST, F.rock);
      const Hd = U.sub(14.5, 28, 0, Math.PI / 2); Hd(S3.ball(5, 6.4, 5.2), tone(ST, 1.08), F.rock); Hd(S3.ext([[-5.6, 6.4], [5.6, 6.4], [10.4, -7], [9, -12], [-9, -12], [-10.4, -7]], 8, 1), (x, y) => Math.floor(y * 0.8 + 40) % 2 ? '#2f8f96' : '#d8b04a', F.rock, 0, 0, 2.6); Hd(S3.box(11.4, 2.2, 10.4, 0.6), '#d8b04a', F.metal, 0, 4.2, 0); Hd(S3.ext([[-0.9, -1.6], [0.9, -1.6], [0.4, 1.4], [-0.4, 1.4]], 1.6, 0.3), tone(ST, 1.02), F.rock, 0, 0, 6); for (const x of [-2, 2]) Hd(S3.ball(0.95, 0.5, 0.5), '#4a3424', F.paint, x, 1.6, 4.6); Hd(S3.box(3, 0.5, 0.6, 0.1), '#8a6038', F.paint, 0, -3.1, 4.6); Hd(S3.lathe([[1.1, 0], [0.8, -4.4], [0.02, -4.8]], 12), '#d8b04a', F.metal, 0, -5.4, 3.4) }
    // 야자수: 마디진 줄기와 휘어 처진 잎
    const palm = (r, a, h, l, id) => { const T = at(r, a, 0, id), top = [l * h * 0.17, h, 0]; T(S3.tube([[0, 0, 0], [l * h * 0.02, h * 0.35, 0], [l * h * 0.08, h * 0.7, 0], top], t => (0.85 - 0.35 * t + (t < 0.06 ? 0.4 : 0)) * (1 + 0.1 * Math.sin(t * h * 5)), LITE ? 18 : 44, 9), '#8a6038', F.bark); for (let i = 0; i < 12; i++) { const L = h * (0.42 + 0.08 * hash1(i + id)), q = i % 2; T(S3.leaf(L, h * 0.045, 1.02 + 0.22 * hash1(i + id * 2), 9, 0.9), q ? '#4d8a4a' : '#3b7440', F.skin, ...top, { ry: i * 0.5236, rx: 0.25 + q * 0.3 }) } for (let i = 0; i < 5; i++) T(S3.ball(0.75), '#a5682f', F.skin, top[0] + Math.cos(i * 1.26) * 1.1, h - 1.1, Math.sin(i * 1.26) * 1.1) };
    [[41, 22, -1], [46.5, 27, 1], [51, 24, -1], [55, 30, 1], [66, 24, 1], [-39, 24, 1], [-66, 28, -1], [-73, 24, 1], [73, 28, -1], [100, 22, 1], [110, 27, -1], [-100, 25, -1], [-112, 21, 1], [172, 24, 1], [-172, 28, -1]].forEach(([a, h, l], i) => palm(Math.abs(a) > 90 ? 56 + i : 160 + 7 * hash1(i), a, h, l, i));
    for (let i = 0; i < 5; i++) { const T = at(238 + 5 * hash1(i), -8 + i * 4, 3, 0.2).sub(0, 0, 0, 0, 1.5), c = tone('#8a6038', 0.9 + 0.2 * hash1(i)); T(S3.tube([[-5, 5.4, 0], [-3, 6, 0], [0, 6.2, 0], [3, 6, 0], [4.6, 5.6, 0]], t => 1.7 * Math.sin(Math.PI * (0.12 + t * 0.76)) + 0.3, 12, 12), c, F.skin); for (const x of [-1.8, 1.7]) T(S3.lump(1.4, 1.7, 1.1, 0.08, i, 12), c, F.skin, x, 7.6, 0); T(S3.tube([[4.2, 5.8, 0], [6, 5.4, 0], [7, 7.6, 0], [7.3, 10, 0]], t => 0.9 - 0.35 * t, 10, 9), c, F.skin); T(S3.ball(1.35, 0.7, 0.62), c, F.skin, 8.1, 10.2, 0); for (const z of [-0.4, 0.4]) T(S3.ball(0.15, 0.4, 0.12), c, F.skin, 7.3, 10.9, z); [[-3.6, -0.8, 0.3], [-3.2, 0.8, -0.4], [3.2, -0.8, -0.3], [3.5, 0.8, 0.4]].forEach(([x, z, s]) => T(S3.tube([[x, 5.4, z], [x + s * 0.4, 2.8, z], [x + s, 0, z]], t => 0.62 - 0.36 * Math.min(1, t * 1.5), 7, 8), c, F.skin)); T(S3.box(2.6, 0.5, 2.8, 0.15), i % 2 ? '#b8574a' : TEAL, F.paint, 0, 7.4, 0); T(S3.tube([[-5.2, 6, 0], [-6, 4.6, 0], [-5.9, 3.4, 0]], 0.16, 5, 5), c, F.skin) }
    for (let i = 0; i < 60; i++) { const a = -180 + i * 6 + 3 * hash1(i), s = 1.6 + 2.8 * hash1(i + 0.4); at(B.edge(a) + 12 + 22 * hash1(i + 0.8), a, 0, i)(S3.rock(s * 1.2, s * 0.8, s, i), tone('#b98f56', 0.86 + 0.24 * hash1(i + 0.7)), F.rock) }
    for (const [a, h] of [[-20, 9], [-16, 14], [17, 11], [21, 16], [25, 7]]) { const T = at(150, a); for (let i = 0; i < Math.floor(h / 3); i++) T(S3.cyl(2, 1.9, 2.9, 20), tone(ST, 0.9 + 0.15 * hash1(i + a)), F.rock, 0.2 * (hash1(i) - 0.5), i * 3, 0, { ry: i }) }   // 무너진 신전 기둥
    // 담장: 돌 하나하나를 어긋나게 쌓고 위에 청록 띠와 갓돌
    for (const w of B.walls) { const { L, h } = w, rows = Math.max(2, Math.round(h / 1.2)), n = Math.round(L / 2.6), H = (h - 0.62) / rows; w(S3.box(L + 0.2, h - 0.4, 4.6, 0), '#8f6b3e', F.rock, L / 2, 0, -2.6); for (let j = 0; j < rows; j++) for (let i = 0; i <= n; i++) { const o = j % 2 * 0.5, a = Math.max(0, (i - o) / n), b = Math.min(1, (i + 1 - o) / n); if (b - a < 0.03 || a >= 1) continue; const id = i * 3 + j * 7 + w.i; w(S3.box((b - a) * L - 0.07, H - 0.06, 1, LITE ? 0 : 0.09), tone(ST, 0.86 + 0.22 * hash1(id)), F.rock, (a + b) / 2 * L, j * H, -0.42 - 0.1 * hash1(id + 5)) } w(S3.box(L + 0.24, 0.42, 5.2, 0.1), '#e2c081', F.rock, L / 2, h - 0.42, -2.5); w(S3.box(L + 0.2, 0.36, 0.3, 0.05), TEAL, F.glass, L / 2, h - 0.8, 0);
      const m = Math.round(L / 7); if (h > 4) for (let i = 0; i < m; i++) { const s = [[[-1, 0], [1, 0], [0, 2.2]], [[-1, 0.4], [1, 0.4], [1, 1.6], [-1, 1.6]], [[-1, 0], [0, 0.6], [1, 0], [0.5, 1.2], [1, 2.2], [-1, 2.2], [-0.5, 1.2]]][(i + w.i) % 3]; w(S3.ext(s.map(([u, v]) => [u * 0.75, v]), 0.2), '#7a4f2c', F.paint, (i + 0.5) / m * L, h * 0.36, 0.14) } }
  },
  'dino-jungle'(B) {
    const { at } = B, BONE = '#efe4c8';
    B.land(520, (d, a, r) => step01(8, 60, d) * (2 + 2.5 * noise3(a * 0.18, r * 0.04, 1)) + step01(100, 330, d) * 34 * (0.5 + 0.6 * noise3(a * 0.08, r * 0.008, 3)), (x, y) => y > 6 ? '#3a7446' : '#4c8a48', F.leaf, 24, 120);
    range(B, 390, 84, '#5f9a80', 8, F.leaf); range(B, 490, 130, '#7fb3a0', 2, F.rock);
    const crown = (T, h, list, c, id) => list.forEach(([u, v, z, q], i) => T(S3.lump(q * h, q * h * 0.62, q * h * 0.94, 0.24, id * 3 + i, 14, 2.6), tone(c, 0.84 + 0.055 * i), F.leaf, u * h, v * h, z * h));
    const tree = (r, a, h, id) => { const T = at(r, a, 0, id * 1.3); T(S3.tube([[0, 0, 0], [h * 0.02, h * 0.3, 0], [-h * 0.02, h * 0.62, 0.02 * h], [0, h * 0.86, 0]], t => h * (0.052 - 0.022 * t), 9, 10), '#6a4a30', F.bark); for (let i = 0; i < 5; i++) { const t = i * 1.257 + id, x = Math.cos(t), z = Math.sin(t); T(S3.tube([[x * h * 0.02, h * 0.17, z * h * 0.02], [x * h * 0.06, h * 0.05, z * h * 0.06], [x * h * 0.14, -0.4, z * h * 0.14]], u => h * (0.026 - 0.012 * u), 5, 6), '#5f412a', F.bark); if (i < 3) T(S3.tube([[0, h * 0.56, 0], [x * h * 0.12, h * 0.68, z * h * 0.12], [x * h * 0.24, h * 0.75, z * h * 0.24]], u => h * (0.02 - 0.01 * u), 5, 6), '#6a4a30', F.bark) } crown(T, h, [[-0.25, 0.74, 0.1, 0.23], [0.26, 0.76, 0, 0.24], [0.02, 0.73, 0.24, 0.22], [0, 0.78, -0.22, 0.24], [-0.1, 0.92, 0.04, 0.23], [0.13, 0.95, 0.04, 0.2]], id % 2 ? '#3a7a48' : '#2f6a42', id); for (const u of [-0.24, 0.12, 0.3]) T(S3.tube([[u * h, h * 0.66, h * 0.2], [u * h + 0.5, h * 0.5, h * 0.21], [u * h - 0.2, h * 0.34, h * 0.2]], 0.16, 6, 5), '#5f9a52', F.skin) };
    for (let i = 0; i < 58; i++) { const a = -180 + i * 6.2 + 2 * hash1(i), k = Math.abs(a) < 88; tree(k ? 216 + i % 4 * 9 : 78 + i % 3 * 12, a, (Math.abs(a) < 16 ? 22 : 32) + 15 * hash1(i + 0.4), i) }
    [-84, -73, -62, -51, -40, -31, 37, 46.5, 55, 64, 73, 82].forEach((a, i) => tree(166, a, 24 + 9 * hash1(i + 0.7), i + 60));
    for (let i = 0; i < 70; i++) { const a = -180 + i * 5.15, k = Math.abs(a) < 47, T = at(B.edge(a) + (k ? 13 : 20) + 11 * hash1(i), a, 0, i), s = 3.6 + 3.6 * hash1(i + 0.6); for (let j = 0; j < 8; j++) T(S3.leaf(s * (0.9 + 0.3 * hash1(i + j)), s * 0.17, 0.72 + 0.3 * hash1(j + i * 3), 6, 0.6), tone(i % 3 ? '#3f8a4a' : '#6aa545', 0.86 + 0.05 * (j % 4)), F.skin, 0, 0, 0, { ry: j * 0.785 }) }
    // 폭포: 층진 절벽에서 앞으로 쏟아진다
    { const T = at(392, 29); for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) T(S3.rock(13, 16, 13, i + j * 9, 1), tone(i % 3 ? '#5a7a62' : '#6f8a70', 0.86 + 0.24 * hash1(i + j * 5)), F.rock, (i - 4) * 14 * (1 - j * 0.09), j * 24 + 6, -8 - 5 * hash1(i + j) - (Math.abs(i - 4) < 1 ? 5 : 0) - j * 2); T(S3.tube([[0, 95, -16], [0, 97, -2], [0, 91, 7], [0, 60, 10], [0, 26, 11], [0, 0, 13]], t => [1.4, 10 + 5 * t], 18, 26, true), (x, y) => noise3(x * 0.5, y * 0.03, 2) > 0 ? '#f4fbfd' : '#b9dfea', F.cloud); for (let i = 0; i < 9; i++) T(S3.lump(9, 6, 7, 0.24, i, 12), '#eef9f8', F.cloud, (i - 4) * 6, 1 + 3 * hash1(i), 15) }
    // 목긴공룡: 꼬리에서 머리까지 이어진 몸
    const longneck = (r, a, s, d, c, ry) => { const T = at(r, a, 0, d > 0 ? ry : Math.PI - ry).sub(0, 0, 0, 0, s), sk = (x, y, z, nx, ny) => ny < -0.45 ? blend(c, '#f0e8c8', 0.45) : ny > 0.5 && noise3(x * 0.5, y, z * 0.7) > 0.12 ? tone(c, 0.78) : c; T(S3.tube([[-33, 2, 3], [-24, 5, 1.5], [-14, 10.4, 0], [-6, 13, 0], [2, 13.4, 0], [8, 14.6, 0], [13, 19.5, 0], [16, 26, 0], [18.4, 32, 0], [21, 35.6, 0]], t => { const b = Math.exp(-(((t - 0.45) / 0.15) ** 2)); return [0.35 + 2.2 * Math.min(1, t * 2.4) * (1 - 0.42 * step01(0.6, 1, t)) + 4.3 * b, 0.35 + 1.9 * Math.min(1, t * 2.4) * (1 - 0.42 * step01(0.6, 1, t)) + 4 * b] }, 44, 18), sk, F.skin); T(S3.ball(3, 1.6, 1.5), sk, F.skin, 23, 36, 0, { rz: -0.14 }); T(S3.ball(1.6, 1.1, 1.2), sk, F.skin, 21.6, 37, 0); for (const z of [-1, 1]) T(S3.ball(0.36), '#20261d', F.glass, 22.6, 37.1, z * 1.15); [[-8, 3.4, -1], [-6.6, -3.4, 1], [5.6, 3.2, 1], [4.4, -3.2, -1]].forEach(([x, z, q]) => { T(S3.tube([[x, 11, z], [x + q * 0.6, 6, z * 1.1], [x + q * 0.9, 0, z * 1.1]], t => 2.5 - 1.1 * Math.min(1, t * 1.6) + (t > 0.9 ? 0.35 : 0), 9, 12), sk, F.skin); for (const u of [-0.7, 0, 0.7]) T(S3.ball(0.45), BONE, F.skin, x + q * 0.9 + 1.4, 0.4, z * 1.1 + u) }) };
    longneck(290, -29, 2.3, 1, '#6f9a8a', 0.4); longneck(300, 49, 1.9, -1, '#8a9a5c', 0.5); longneck(170, 150, 1.7, 1, '#7f9a72', 0.3);
    // 육식공룡: 벌린 턱과 이빨, 굵은 뒷다리, 짧은 앞발. 고개를 구장 쪽으로 돌렸다
    { const c = '#8a5a3a', T = at(172, 25.5, 2.6, Math.PI + 0.75).sub(0, 0, 0, 0, 1.55), sk = (x, y, z, nx, ny) => ny < -0.35 ? '#c79a6c' : Math.sin(x * 1.5 + 2 * noise3(x * 0.4, y * 0.4, z * 0.4)) > 0.62 && ny > 0.05 ? tone(c, 0.68) : c; T(S3.tube([[-24, 14, -3], [-17, 13, -1.2], [-9, 12.6, 0], [-2, 13.6, 0], [3, 16.4, 0], [6.4, 20, 0], [8.6, 23.4, 0]], t => { const b = Math.exp(-(((t - 0.58) / 0.2) ** 2)); return [0.25 + 1.9 * Math.min(1, t * 1.9) + 2.7 * b, 0.25 + 1.6 * Math.min(1, t * 1.9) + 2.3 * b] }, 32, 18), sk, F.skin);
      const Hd = T.sub(9.4, 24.4, 0, 0, 1, -0.08); Hd(S3.ext([[-3, -1.6], [0, -2.6], [9.6, -1.5], [10.6, 0.2], [9.4, 2], [4.4, 3], [2.2, 4], [-1.6, 3.6]], 5.2, 1.2), sk, F.skin, 0, 0, 2.6); Hd(S3.ext([[-2.4, -1.4], [1.6, -3.2], [9, -5], [9.6, -4], [2, -1.6], [-1, 0]], 4.2, 0.6), tone(c, 0.9), F.skin, 0, -1, 2.1, { rz: -0.16 }); Hd(S3.box(8, 1.2, 3, 0.4), '#8a2f34', F.skin, 4.4, -4.1, 0, { rz: -0.32 }); for (let i = 0; i < 8; i++) for (const z of [-2, 2]) { const h = 0.9 + 0.7 * hash1(i + z); Hd(S3.lathe([[0.3, 0], [0.02, -h]], 6), '#fff8e8', F.paint, 2.2 + i * 1.02, -1.9 + i * 0.08, z); Hd(S3.lathe([[0.26, 0], [0.02, h * 0.8]], 6), '#fff8e8', F.paint, 2.4 + i * 0.92, -3.9 - i * 0.3, z * 0.82) } for (const z of [-1, 1]) { Hd(S3.ball(0.75), '#ffd23f', F.glow, 2.2, 2.2, z * 2.35); Hd(S3.ball(0.24, 0.6, 0.3), '#20160f', F.paint, 2.3, 2.2, z * 3.02); Hd(S3.ball(1.6, 0.5, 0.7), tone(c, 0.7), F.skin, 2, 3.1, z * 2.2); Hd(S3.ball(0.3), '#3a2418', F.paint, 9.6, 1.1, z * 1.2) }
      for (const z of [-1, 1]) { T(S3.tube([[-3, 13, z * 3.4], [1.4, 8.4, z * 4.4], [-1.6, 4.4, z * 4.4], [0.4, 0.9, z * 4.4]], t => [3.4 - 2.6 * Math.min(1, t * 1.35), 2.5 - 1.7 * Math.min(1, t * 1.35)], 14, 13), sk, F.skin); for (const u of [-0.9, 0, 0.9]) { T(S3.tube([[0, 0.8, z * 4.4 + u * 0.6], [2, 0.7, z * 4.4 + u * 1.4], [3.4, 0.35, z * 4.4 + u * 1.9]], t => 0.62 - 0.25 * t, 5, 7), sk, F.skin); T(S3.lathe([[0.3, 0], [0.02, 1.1]], 7), BONE, F.paint, 3.4, 0.4, z * 4.4 + u * 1.9, { rz: -1.8 }) } T(S3.tube([[5.4, 16.4, z * 2.8], [7.6, 14.2, z * 3.3], [9.4, 14.6, z * 3]], t => 0.8 - 0.4 * t, 6, 8), sk, F.skin); for (const u of [-0.3, 0.3]) T(S3.lathe([[0.18, 0], [0.02, 0.9]], 6), BONE, F.paint, 9.4, 14.5, z * 3 + u, { rz: -2 }) } for (let i = 0; i < 12; i++) { const t = i / 11, x = mixv(-19, 7, t), y = t < 0.5 ? mixv(14.6, 17.4, t * 2) : mixv(17.4, 24.6, t * 2 - 1); T(S3.lathe([[0.6, -0.8], [0.02, 1.5]], 5), tone(c, 0.55), F.skin, x, y, 0, { rz: 0.3, s: [1.2, 1, 0.5] }) } }
    const wing = (r, a, y, s, d) => { const T = at(r, a, y, d * 0.4).sub(0, 0, 0, 0, s); T(S3.tube([[-4, -0.6, 0], [0, 0, 0], [3, 0.8, 0]], t => 1.1 * Math.sin(Math.PI * (0.1 + t * 0.8)), 8, 9), '#8a6a5a', F.skin); T(S3.lathe([[0.9, 0], [0.5, 2], [0.02, 5]], 9), '#6f5246', F.skin, 3, 1, 0, { rz: -1.5 }); T(S3.lathe([[0.7, 0], [0.02, 3.4]], 7), '#c2643f', F.skin, 3.2, 1.4, 0, { rz: 1.1 }); for (const q of [-1, 1]) { T(S3.ext([[-2.4, 0], [2, 0], [2.6, 7], [0.6, 14.5], [-0.6, 9], [-2, 6], [-2.2, 3]], 0.22), '#a07a66', F.skin, 0, 0.5, q * 0.6, { rx: q * 1.15 }); T(S3.tube([[1.8, 0.5, q * 0.6], [2.6, 3.4, q * 7], [0.7, 6.4, q * 13.8]], 0.3, 8, 6), '#6f5246', F.skin) } }; wing(400, -36, 126, 2.2, 1); wing(380, 6, 150, 1.7, -1); wing(410, 50, 136, 2.4, -1); wing(260, 170, 110, 1.8, 1);
    for (const [a, s] of [[-40.5, 1], [-14, 1.1], [-3, 0.9]]) { const T = at(129, a).sub(0, 0, 0, 0, s); for (let i = 0; i < 14; i++) { const t = i * 0.449; T(S3.tube([[Math.cos(t) * 5, 0.4, Math.sin(t) * 3.4], [Math.cos(t + 0.6) * 5.2, 0.9 + 0.3 * hash1(i), Math.sin(t + 0.6) * 3.6], [Math.cos(t + 1.1) * 5, 0.5, Math.sin(t + 1.1) * 3.4]], 0.28, 5, 5), i % 2 ? '#8a6a40' : '#6b4f30', F.bark) } for (let i = 0; i < 3; i++) T(S3.lathe([[0.02, 0], [1.1, 0.5], [1.5, 1.6], [1.1, 3], [0.02, 3.9]], 18), (x, y, z) => noise3(x * 1.8 + i * 5, y * 1.8, z * 1.8) > 0.3 ? '#9a8a5c' : '#f0ead2', F.skin, (i - 1) * 2.8, 0.2, i % 2 ? 0.8 : -0.4, { rz: (i - 1) * -0.16 }) }
    // 담장: 통나무 울타리, 쓰러진 나무, 이끼 낀 바위, 공룡 갈비뼈
    for (const w of B.walls) { const { L, h } = w, a = (w.a0 + w.a1) / 2;
      if (a < -22) { const n = 44, q = L / n; for (let i = 0; i < n; i++) { const H = h - 0.6 - 0.25 * hash1(i), r = q * 0.52, x = (i + 0.5) * q; w(S3.cyl(r * 1.06, r, H, 9), tone('#8a6038', 0.82 + 0.3 * hash1(i * 3)), F.bark, x, 0, -r); w(S3.lathe([[r, 0], [0.02, 0.75]], 9), '#c9a06a', F.wood, x, H, -r) } for (const y of [0.9, 2.3]) { w(S3.cyl(0.17, 0.17, L, 8), '#c9a868', F.bark, L, y, 0.1, { rz: Math.PI / 2 }); for (let i = 0; i < n; i += 4) w(S3.torus(0.22, 0.07, 10, 5), '#e2cb94', F.bark, (i + 0.5) * q, y, 0.1, { ry: Math.PI / 2 }) } }
      else if (a < 5 && a > -20) { const R = h / 2, T = w.sub(0, R, -R, 0, 1, -Math.PI / 2), g = new THREE.CylinderGeometry(R * 0.94, R, L, seg(34), seg(60)).translate(0, L / 2, 0), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), y = P.getY(i), t = Math.atan2(z, x), k = Math.hypot(x, z) < 0.1 ? 1 : 1 - 0.05 * Math.abs(Math.sin(t * 9 + noise3(y * 0.2, t, 1) * 2)) + 0.02 * noise3(x * 2, y * 0.5, z * 2); P.setX(i, x * k); P.setZ(i, z * k) } g.computeVertexNormals(); T(g, (x, y, z, nx) => x < -R * 0.55 && noise3(x, y * 0.35, z) > -0.15 ? '#5f9a45' : '#7a5434', F.bark); T(S3.cyl(R * 0.9, R * 0.9, 0.3, 30), '#c79a62', F.wood, 0, L - 0.1, 0); for (const r of [0.3, 0.55, 0.78]) T(S3.torus(R * r, 0.05, 24, 5), '#8f6438', F.wood, 0, L + 0.22, 0, { rx: Math.PI / 2 }); [0.13, 0.41, 0.77].forEach((t, i) => w(S3.tube([[t * L, h * 0.8, -R], [t * L + 0.6, h + 1.6, -R - 0.6], [t * L + 2, h + 3.6 + i, -R - 1]], u => 0.62 - 0.3 * u, 7, 9), '#6a4a30', F.bark)); for (let i = 0; i < 26; i++) { const x = hash1(i + 0.3) * L; if (i % 2) w(S3.lump(1.2 + hash1(i), 0.32, 1, 0.3, i, 9), '#5f9a45', F.leaf, x, h - 0.12, -R * 0.8); else for (let j = 0; j < 3; j++) w(S3.lathe([[0.1, 0], [0.12, 0.5], [0.42, 0.55], [0.3, 0.8], [0.02, 0.9]], 10), ['#d9763c', '#e8c68a', '#c94f3c'][i % 3], F.skin, x + j * 0.5, h - 0.15, -R * 0.75 + j * 0.3, { s: 0.45 + 0.35 * hash1(i + j) }) } }
      else if (a < 27) { const n = 11, q = L / n; w(S3.box(L, h - 0.8, 3, 0), '#4a5240', F.rock, L / 2, 0, -2.6); for (let j = 0; j < 4; j++) for (let i = 0; i <= n; i++) { const o = j % 2 * 0.5, x = Math.max(q * 0.42, Math.min(L - q * 0.42, (i + 0.5 - o) * q)), id = i * 3 + j * 5; w(S3.lump(q * 0.56, 0.78, 1.15, 0.14, id, 13, 1.8), (px, y, z, nx, ny) => ny > 0.55 && noise3(px * 2 + id, y, z * 2) > -0.2 ? '#5f9a45' : tone('#8a917c', 0.82 + 0.28 * hash1(id)), F.rock, x, 0.62 + j * 1.22, -1.05) } for (let i = 0; i < 9; i++) { const x = (i + 0.5) / 9 * L, l = 1.4 + 2 * hash1(i); w(S3.tube([[x, h - 0.1, -0.6], [x + 0.2, h - 0.2, 0.05], [x + 0.1, h - l, 0.12]], 0.12, 7, 5), '#4a853c', F.skin); for (let j = 0; j < 4; j++) w(S3.leaf(0.7, 0.24, 0.5, 3), '#5f9a45', F.skin, x + 0.15, h - 0.3 - l * j / 4, 0.12, { ry: j * 2, rx: 0.9 }) } w(S3.lump(L * 0.5, 0.36, 1.7, 0.12, 4, 24, 6), '#5f9a45', F.leaf, L / 2, h - 0.34, -1.9) }
      else { const n = 11; w(S3.box(L, h - 1.4, 0.8, 0), '#31442c', F.leaf, L / 2, 0, -3.2); for (let i = 0; i < 40; i++) w(S3.leaf(2.4 + 2.4 * hash1(i), 0.5, 0.4, 5, 0.5), i % 2 ? '#3f7a40' : '#54924a', F.skin, hash1(i + 0.2) * L, hash1(i + 0.7) * h * 0.45, -2.6, { ry: i, rx: 0.3 }); for (let i = 0; i < n; i++) { const x = (i + 0.5) / n * L; w(S3.tube([[x, h - 0.7, -1.5], [x, h * 0.86, -0.5], [x + 0.25, h * 0.55, -0.2], [x + 0.1, h * 0.22, -0.3], [x - 0.3, 0, -1]], t => [0.4 - 0.12 * t, 0.36 - 0.1 * t], 16, 10), tone(BONE, 0.9 + 0.13 * hash1(i)), F.skin) } for (let i = 0; i < 17; i++) { const x = (i + 0.5) / 17 * L; w(S3.cyl(0.62, 0.62, L / 17 * 0.82, 14), tone(BONE, i % 2 ? 0.94 : 1.02), F.skin, x + L / 34 * 0.82, h - 0.65, -1.4, { rz: Math.PI / 2 }); w(S3.lathe([[0.34, 0], [0.16, 1.4], [0.02, 1.7]], 8), tone(BONE, 0.96), F.skin, x, h - 0.3, -1.6, { rx: -0.25 }); w(S3.torus(0.6, 0.14, 14, 6), BONE, F.skin, x + L / 40, h - 0.65, -1.4, { ry: Math.PI / 2 }) } } }
  },
  'cyber-grid'(B) {
    const { at } = B, CY = '#35e6e0', HI = '#c9ffff', DIM = '#14707c', g0 = F.glow;
    B.land(520, () => -0.1, '#031019', g0, 6, 60);
    // 땅의 격자: 담장 밖까지 이어진다
    for (let i = 0; i < 9; i++) for (let a = -180; a < 180; a += 7.5) { const r = a => Math.max(B.edge(a) + 6, 110) + i * (13 + i * 3), p = [a, a + 7.5].map(q => [r(q) * Math.sin(q * D2R), r(q) * Math.cos(q * D2R)]), L = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]), m = Math.atan2((p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2) / D2R; at(Math.hypot((p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2), m)(S3.box(L, 0.05, 0.22 + i * 0.06, 0), tone('#0f5a66', 1 - i * 0.06), g0) }
    for (let a = -180; a < 180; a += 7.5) { const r = Math.max(B.edge(a) + 6, 110); at(r + 110, a)(S3.box(0.3, 0.05, 220, 0), '#0c4854', g0) }
    const edges = (T, w, h, d, c, t) => { for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) T(S3.box(t, h, t, 0), c, g0, x, 0, z); for (const y of [0, h - t]) { for (const z of [-d / 2, d / 2]) T(S3.box(w, t, t, 0), c, g0, 0, y, z); for (const x of [-w / 2, w / 2]) T(S3.box(t, t, d, 0), c, g0, x, y, 0) } };
    // 빛 테두리를 두른 자료 탑
    for (let i = 0; i < 52; i++) { const a = -180 + i * 6.95, w = 12 + 12 * hash1(i + 0.1), h = 20 + 62 * hash1(i + 0.6), r = (Math.abs(a) < 90 ? 250 : 130) + 60 * hash1(i + 0.8); if (Math.abs(a) < 8) continue; const T = at(r, a, 0, hash1(i) - 0.5); T(S3.box(w, h, w, 0), (x, y) => blend('#041c2a', '#0a3c4c', y / h), g0); edges(T, w + 0.3, h, w + 0.3, i % 3 ? '#1f9aa6' : CY, 0.42); for (let k = 1; k < 5; k++) for (const s of [0, 1]) T(S3.box(s ? 0.24 : w + 0.4, 0.24, s ? w + 0.4 : 0.24, 0), DIM, g0, s ? w / 2 : 0, h * k / 5, s ? 0 : w / 2); for (let k = 0; k < 14; k++) T(S3.box(w * 0.09, 1.5, 0.2, 0), hash1(i + k) < 0.4 ? HI : CY, g0, (Math.floor(hash1(i * 3 + k) * 7) - 3) * w * 0.13, h * (0.06 + 0.86 * hash1(i * 5 + k)), w / 2 + 0.25) }
    // 관중석: 층마다 빛 띠, 청록 실루엣 관중
    const ring = (r0, a, b, y, h, d, c, kind) => { const p = gp2(r0, a), q = gp2(r0, b), L = Math.hypot(q[0] - p[0], q[1] - p[1]), x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2; at(Math.hypot(x, z), Math.atan2(x, z) / D2R, y)(S3.box(L + 0.3, h, d, 0), c, kind, 0, 0, -d / 2) }, gp2 = (r, a) => [r(a) * Math.sin(a * D2R), r(a) * Math.cos(a * D2R)];
    for (let k = 0; k < 5; k++) for (const s of [-1, 1]) { const r = a => B.edge(a) + 9 + k * 6, y = 4.5 + k * 2.6; for (let i = 0; i < 14; i++) { const a = s * (9 + i * 41 / 14), b = s * (9 + (i + 1) * 41 / 14); ring(r, a, b, 0, y, 6.3, tone('#0a2c40', 0.8 + k * 0.1), g0); ring(r, a, b, y - 0.5, 0.34, 0.01, k % 2 ? CY : HI, g0); ring(q => r(q) - 0.06, a, b, y - 0.5, 0.34, 0.2, k % 2 ? CY : HI, g0) }
      const n = LITE ? 34 : 78; for (let i = 0; i < n; i++) { const a = s * (9.6 + 39.8 * (i + 0.7 * hash1(i + k)) / n), T = at(r(a) + 1.4 + 3.6 * hash1(i * 3 + k), a, y, hash1(i) - 0.5), c = tone(CY, 0.3 + 0.7 * hash1(i * 3 + k * 7)); T(S3.cyl(0.42, 0.3, 1.05, 7), (x, v) => blend('#06222e', c, 0.35 + 0.5 * v), g0); T(S3.ball(0.27, 0.31, 0.27, 7), c, g0, 0, 1.36, 0); if (hash1(i + k * 5) < 0.2) for (const u of [-1, 1]) T(S3.box(0.13, 0.9, 0.13, 0), c, g0, u * 0.42, 0.95, 0, { rz: -u * 0.35 }) } }
    // 속이 비치는 격자벽: 유리면은 움직이는 층(live)이 그린다
    for (const w of B.walls) { const { L, h } = w; for (let i = 0; i < 4; i++) w(S3.box(i ? 0.05 : 0.1, h, 0.05, 0), i ? '#1fa3ac' : CY, g0, i * L / 4, 0, 0); for (let j = 1; j < 4; j++) w(S3.box(L, 0.05, 0.05, 0), '#1fa3ac', g0, L / 2, h * j / 4, 0); w(S3.box(L, 0.1, 0.16, 0), CY, g0, L / 2, 0, 0); w(S3.box(L + 0.05, 0.16, 0.2, 0), HI, g0, L / 2, h - 0.08, 0) }
    // 폴대: 격자 기둥. 안팎으로 흐르는 숫자는 live
    for (const s of [-1, 1]) { const T = at(97, s * 45); edges(T, 1.8, 26.4, 1.8, HI, 0.11); for (let i = 1; i < 12; i++) for (const z of [-0.9, 0.9]) { T(S3.box(1.8, 0.05, 0.05, 0), '#1fa3ac', g0, 0, i * 2.2, z); T(S3.box(0.05, 0.05, 1.8, 0), '#1fa3ac', g0, z, i * 2.2, 0) } T(S3.torus(1.9, 0.07, 40, 6), CY, g0, 0, 0.1, 0, { rx: Math.PI / 2 }); T(S3.torus(1.5, 0.05, 40, 6), CY, g0, 0, 26.6, 0, { rx: Math.PI / 2 }) }
    // 베이스(선으로만 그린 네모 상자)도 live가 그린다
  },
  'block-park'(B) {
    const { at } = B, COL = ['#d8362c', '#f2c12e', '#2a62b8', '#2f9a48', '#eeeeea', '#ee8a2a'], GR = '#9aa1a9', GRASS = '#3c9a3c', pl = F.paint;
    B.land(480, () => -0.05, '#2f7d37', F.glow, 6, 60);
    const stud = (T, x, y, z, r, c, n = 10) => T(S3.cyl(r, r, r * 0.62, LITE ? n * 0.8 : n), c, pl, x, y, z);
    // 블록: 모서리를 살짝 깎은 상자와 윗면 돌기
    const brick = (T, x, y, z, w, h, d, c, p = 1.6, top = true) => { T(S3.box(w - 0.04, h - 0.03, d - 0.04, LITE ? 0 : Math.min(0.09, h * 0.1)), c, pl, x, y, z); if (top) { const nx = Math.max(1, Math.round(w / p)), nz = Math.max(1, Math.round(d / p)); for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) stud(T, x + (i + 0.5 - nx / 2) * w / nx, y + h - 0.03, z + (k + 0.5 - nz / 2) * d / nz, Math.min(w / nx, d / nz) * 0.3, tone(c, 1.05)) } };
    // 담장 밖 바닥판의 돌기
    for (let i = 0; i < (LITE ? 500 : 1500); i++) { const a = -180 + 360 * ((i * 0.618034) % 1), r = B.edge(a) + 6 + 100 * ((i * 0.3247) % 1); at(r, a)(S3.cyl(1.05, 1.05, 0.45, 10), tone(GRASS, 0.86), pl) }
    // 블록 도시, 나무, 구름
    for (let i = 0; i < 50; i++) { const a = -180 + i * 7.25, far = Math.abs(a) < 90, w = 11 + 8 * hash1(i + 0.2), n = 3 + Math.floor(8 * hash1(i + 0.5)), r = (far ? 236 : 128) + 44 * hash1(i + 0.9), T = at(r, a, 0, (hash1(i) - 0.5) * 0.9); if (Math.abs(a) < 7) continue; for (let j = 0; j < n; j++) { const q = j > n - 2 ? 0.66 : 1, c = tone(COL[Math.floor(hash1(i + j * 0.37) * 6)], 0.92); brick(T, 0, j * 5, 0, w * q, 5, w * 0.8 * q, c, w / 4, j > n - 3); for (const u of [-0.28, 0, 0.28]) T(S3.box(w * 0.14 * q, 2.4, 0.3, 0), '#a5def0', F.glass, u * w * q, j * 5 + 1.2, w * 0.4 * q) } }
    for (let i = 0; i < 44; i++) { const a = -180 + i * 8.2, far = Math.abs(a) < 92; if (Math.abs(a) < 13) continue; const T = at(far ? 190 : 92, a, 0, hash1(i)); brick(T, 0, 0, 0, 2.4, 5, 2.4, '#7a4f2c', 1.2, false); for (let j = 0; j < 4; j++) brick(T, 0, 5 + j * 3.4, 0, 11 - j * 2.6, 3.4, 11 - j * 2.6, j % 2 ? '#2f8a42' : '#37994c', 2.2) }
    for (const [a, y, s, r] of [[-58, 150, 1.3, 420], [-24, 176, 1.6, 440], [22, 160, 1.2, 400], [54, 176, 1.5, 430], [130, 130, 1.3, 300], [-140, 140, 1.5, 310]]) { const T = at(r, a, y); for (const [u, v, w, h] of [[0, 0, 44, 10], [-6, 10, 26, 9], [9, -8, 30, 8]]) brick(T, u * s * 0.75, v * s * 0.75, 0, w * s * 0.75, h * s * 0.75, 14 * s, '#e9eff6', 5) }
    // 블록 인형: 네모 머리, 사다리꼴 몸
    const doll = (T, s, i) => { const c = COL[Math.floor(hash1(i) * 6)], k = ['#f0c79a', '#d99a6a', '#8d5c3c', '#f5d6b0'][Math.floor(hash1(i + 0.4) * 4)]; T(S3.prism(0.62 * s, 0.44 * s, 0.95 * s, 4), c, pl, 0, 0.25 * s, 0, { ry: Math.PI / 4 }); T(S3.box(0.5 * s, 0.48 * s, 0.46 * s, LITE ? 0 : 0.08), k, pl, 0, 1.2 * s, 0); T(S3.box(0.56 * s, 0.24 * s, 0.52 * s, 0), COL[Math.floor(hash1(i + 0.7) * 6)], pl, 0, 1.58 * s, 0); const up = hash1(i + 0.9) < 0.25; for (const u of [-1, 1]) T(S3.box(0.17 * s, 0.7 * s, 0.2 * s, 0), tone(c, 0.9), pl, u * 0.5 * s, (up ? 0.95 : 0.4) * s, 0.06 * s, { rz: u * (up ? -0.3 : 0.18) }) };
    for (const s of [-1, 1]) {
      for (let k = 0; k < 5; k++) { const n = 12, y = 5 + k * 2.5; for (let i = 0; i < n; i++) { const a = s * (10 + 40 * (i + 0.5) / n), r = B.edge(a) + 12 + k * 5, L = r * 40 / n * D2R; const T = at(r + 2.5, a); T(S3.box(L + 0.3, y - 0.7, 5, 0), '#8b929b', pl); brick(T, 0, y - 0.7, 1.9, L, 0.9, 1.2, COL[[0, 1, 2, 1, 0][k]], 1.3); T(S3.box(L + 0.2, 0.25, 4.9, 0), '#a4abb3', pl, 0, y - 0.72, 0) } const m = LITE ? 30 : 62; for (let i = 0; i < m; i++) { const a = s * (10.6 + 39 * (i + 0.3 * hash1(i + k)) / m); doll(at(B.edge(a) + 15 + k * 5, a, y - 0.45, (hash1(i + k) - 0.5) * 0.7), 1.25, i + k * 131 + s * 9) } }
      for (let i = 0; i < 9; i++) { const a = s * (11 + i * 4.7), T = at(B.edge(a) + 40, a); for (let j = 0; j < 5; j++) brick(T, 0, j * 5.2, 0, 2.8, 5.2, 2.8, j % 2 ? '#2a62b8' : '#2f6cc6', 1.4, false) }
      for (let j = 0; j < 12; j++) { const a = s * (10 + 3.6 * (j + 0.5)), r = B.edge(a) + 37; brick(at(r, a), 0, 26, 0, r * 3.6 * D2R + 0.4, 2.4, 11, COL[j % 2], 2) }
    }
    // 담장: 어긋나게 쌓은 회색 블록 성벽, 성가퀴, 창문과 문. 성탑은 앞으로 나와 있다
    B.walls.forEach((w, k) => { const { L, h } = w, tower = h > 6, body = h - 1.1, n = Math.round(L / 2.5), D = tower ? 5 : 3, c = tower ? '#858c95' : GR, rows = Math.round(body / 0.78), rh = body / rows, u = L / n, U = w.sub(0, 0, -D / 2);
      U(S3.box(L, body - 0.02, D - 0.24, 0), tone(c, 0.7), pl, L / 2, 0, 0);
      for (let j = 0; j < rows; j++) for (let i = 0; i <= n; i++) { const a = Math.max(0, i - j % 2 * 0.5) * u, b = Math.min(n, i + 1 - j % 2 * 0.5) * u; if (b - a > 0.1) U(S3.box(b - a - 0.05, rh - 0.045, D, LITE ? 0 : 0.06), tone(c, 0.9 + 0.18 * hash1(i * 3 + j * 7 + k * 5)), pl, (a + b) / 2, j * rh, 0) }
      for (let i = 0; i < n; i++) { const hi = i % 2 === 0; if (hi) U(S3.box(u - 0.05, 0.94, 1.1, LITE ? 0 : 0.07), tone(c, 1.06), pl, (i + 0.5) * u, body, D / 2 - 0.55); for (const e of [0.25, 0.75]) stud(U, (i + e) * u, hi ? body + 0.93 : body - 0.02, D / 2 - 0.55, 0.28, tone(c, 1.14)); if (!LITE) for (const e of [0.25, 0.75]) stud(U, (i + e) * u, body - 0.02, D / 2 - 1.7, 0.28, tone(c, 1.1)) }
      const pane = (x, y, ww, hh, rim) => { w(S3.box(ww + 0.5, hh + 0.5, 0.4, 0.06), rim, pl, x, y - 0.25, 0.1); w(S3.box(ww, hh, 0.1, 0), '#8fdcf2', F.glass, x, y, 0.3); w(S3.box(0.13, hh, 0.16, 0), '#ffffff', pl, x, y, 0.32); w(S3.box(ww, 0.13, 0.16, 0), '#ffffff', pl, x, y + hh / 2, 0.32) };
      if (tower) { w(S3.box(L + 0.3, 0.55, 0.5, 0.06), '#d8362c', pl, L / 2, body - 0.55, 0.1); for (const e of [0.25, 0.5, 0.75]) pane(L * e, 2.5, 1.8, 2.2, '#5b626b'); const T = w.sub(L / 2, body, -D / 2 - 0.6); for (let j = 0; j < 3; j++) brick(T, 0, j * 1.6, 0, 4.6 - j * 1.4, 1.6, 2.4 - j * 0.4, j % 2 ? '#f2c12e' : '#d8362c', 1) }
      else { const m = Math.round(L / 8.4); for (let i = 0; i < m; i++) { const x = (i + 0.5) / m * L; if (i % 3 === 1) { w(S3.box(3.2, 2.9, 0.4, 0.06), '#5b626b', pl, x, 0, 0.1); w(S3.box(2.5, 2.5, 0.3, 0.05), '#8a5630', F.wood, x, 0, 0.25); w(S3.box(0.07, 2.5, 0.1, 0), '#4a2b14', pl, x, 0, 0.42); for (const y of [0.5, 1.8]) w(S3.box(2.5, 0.16, 0.12, 0), '#3b2413', pl, x, y, 0.42); for (const q of [-0.25, 0.25]) w(S3.ball(0.1), '#f2c12e', F.metal, x + q, 1.2, 0.46) } else pane(x, 1.2, 1.6, 1.5, i % 2 ? '#f2c12e' : '#d8362c') } } });
    // 폴대: 빨강·노랑 원통 블록과 깃발
    for (const s of [-1, 1]) { const T = at(95.8, s * 45); for (let i = 0; i < 14; i++) { const c = i % 2 ? '#f2c12e' : '#d8362c'; T(S3.lathe([[0.95, 0], [1.05, 0.08], [1.05, 1.66], [0.95, 1.74], [0.66, 1.74], [0.66, 1.84], [0.02, 1.86]], 26), c, pl, 0, i * 1.86, 0) } T(S3.cyl(0.11, 0.11, 5.4, 10), '#e9edf1', F.metal, 0, 26, 0); T(S3.ball(0.24), '#f2c12e', F.metal, 0, 31.4, 0);
      const p = [], ix = [], n = 12; for (let i = 0; i <= n; i++) { const u = i / n * 4.6, z = 0.34 * Math.sin(u * 1.7) * u / 3; p.push(s * u, 28.5 - 0.05 * u, z, s * u, 30.9 - 0.05 * u, z); if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k, k - 1, k + 1) } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); T(g, s < 0 ? '#d8362c' : '#f2c12e', pl) }
    // 베이스: 돌기 4개짜리 흰 납작 블록
    for (const [r, a] of BAG_AT) { const T = at(r, a, 0.01, Math.PI / 4 + a * D2R); T(S3.box(1, 0.15, 1, 0.03), '#fbfcfd', pl); for (const x of [-0.25, 0.25]) for (const z of [-0.25, 0.25]) T(S3.cyl(0.155, 0.155, 0.065, 22), '#ffffff', pl, x, 0.145, z) }
  },
  'frozen-river'(B) {
    const { at } = B, SNOW = '#e6eef3', WD = '#6e4c31', hill = a => 2.6 + 3.4 * Math.max(0, Math.cos(Math.min(45, Math.abs(a)) * 2 * D2R)) ** 1.3, CREST = [[-33, 1], [-19.5, 1], [-5, 1], [9, 1], [23.5, -1], [36, -1]], swell = a => 0.9 + 0.16 * Math.max(...CREST.map(([c, d]) => { const t = (a - c) * d; return Math.max(0, t > 0 ? 1 - t / 2 : 1 + t / 8) })) ** 2;
    B.land(560, (d, a, r) => step01(7, 30, d) * (1.4 + 1.8 * noise3(a * 0.16, r * 0.03, 2)) + step01(90, 340, d) * 24 * (0.55 + 0.5 * noise3(a * 0.07, 3, 1)), SNOW, F.snow, 20, 120);
    range(B, 410, 66, '#9fb2bf', 9, F.rock, [SNOW, 0.4]); range(B, 510, 104, '#8ea3b4', 4, F.rock, ['#dfe8ee', 0.36]);
    // 눈 덮인 침엽수와 단풍 든 나무
    const pine = (T, h, c, id, n = 5) => { T(S3.cyl(h * 0.045, h * 0.028, h * 0.3, 8), '#4e3a2b', F.bark); for (let i = 0; i < n; i++) { const y = h * (0.12 + i / n * 0.78), R = h * 0.27 * (1 - i / n * 0.86), H = h * (0.34 - i / n * 0.12), m = seg(12), g = new THREE.ConeGeometry(1, 1, m * 2, 3, true), P = g.attributes.position; for (let k = 0; k < P.count; k++) { const x = P.getX(k), v = P.getY(k) + 0.5, z = P.getZ(k), j = Math.round((Math.atan2(z, x) / Math.PI + 1) * m), q = (1 - v) ** 1.25 * R * (j % 2 ? 1 : 0.78), l = Math.hypot(x, z) || 1; P.setXYZ(k, x / l * q, y + v * H - (1 - v) ** 2 * h * 0.045 * (j % 2 ? 1.5 : 0.6), z / l * q) } g.computeVertexNormals(); T(g, (x, yy, z) => { const v = (yy - y) / H; return noise3(x * 0.9 + id, yy * 1.3, z * 0.9) + v * 0.5 > 0.05 ? SNOW : tone(c, 0.9) }, F.leaf) } };
    for (let i = 0; i < 96; i++) { const a = -180 + i * 3.75 + 1.8 * hash1(i), far = Math.abs(a) < 88, r = (far ? 222 : 92) + i % 4 * 12; pine(at(r, a, far ? 2 : 0, i), 20 + 14 * hash1(i + 0.4), i % 2 ? '#2f5148' : '#3b6156', i, 4) }
    for (const [a, r, h] of [[-63, 184, 30], [-50, 178, 26], [-36, 192, 22], [35, 190, 24], [49, 180, 28], [62, 186, 31], [118, 74, 24], [-122, 74, 26]]) { const T = at(r, a, 1), c = Math.abs(a) % 2 ? '#c9622e' : '#b84a28'; T(S3.tube([[0, 0, 0], [0.3, h * 0.2, 0], [-0.3, h * 0.42, 0], [0, h * 0.62, 0]], t => h * 0.04 * (1.3 - t), 10, 9), '#57402f', F.bark); for (const [x, y, z] of [[-0.26, 0.56, 0.05], [0.25, 0.6, -0.06], [0.05, 0.52, 0.2]]) T(S3.tube([[0, h * 0.36, 0], [x * h * 0.5, h * y * 0.86, z * h * 0.5], [x * h, h * y, z * h]], t => h * 0.018 * (1.2 - t), 6, 6), '#57402f', F.bark); for (let i = 0; i < 9; i++) { const t = i * 2.4, q = i ? 0.24 : 0; T(S3.lump(h * 0.17, h * 0.13, h * 0.17, 0.35, i + a, 12, 2.6), (x, y, z) => noise3(x * 2, y * 2, z * 2) > 0.5 ? '#e0933c' : tone(c, 0.9 + 0.22 * hash1(i + a)), F.leaf, Math.cos(t) * q * h, h * (0.66 + 0.13 * hash1(i * 3 + a) + (i ? 0 : 0.14)), Math.sin(t) * q * h) } T(S3.lump(h * 0.14, h * 0.035, h * 0.13, 0.2, a, 12), SNOW, F.snow, 0, h * 0.94, 0) }
    // 강가 눈 둑과 관중, 눈 얹힌 난간
    const coat = (T, s, i) => { const c = ['#4a3a30', '#6b3a2e', '#2f4658', '#55604a', '#7a5a3c', '#3a3f48'][Math.floor(hash1(i) * 6)], k = ['#a8402f', '#33566b', '#8a7a5a'][i % 3]; T(S3.lathe([[0.42, 0], [0.46, 0.3], [0.42, 0.9], [0.2, 1.1], [0.02, 1.12]].map(v => [v[0] * s, v[1] * s]), 9), c, F.skin); T(S3.ball(0.2 * s, 0.24 * s, 0.21 * s, 9), '#dcae8a', F.skin, 0, 1.28 * s, 0.03 * s); T(S3.ball(0.24 * s, 0.17 * s, 0.25 * s, 9), k, F.leaf, 0, 1.43 * s, 0); T(S3.cyl(0.23 * s, 0.25 * s, 0.14 * s, 9), k, F.leaf, 0, 1.05 * s, 0) };
    for (const s of [-1, 1]) { for (let k = 0; k < 4; k++) { const y = 4.6 + k * 2.6, n = 12; for (let i = 0; i < n; i++) { const a = s * (13 + 38 * (i + 0.5) / n), r = B.edge(a) + 12 + k * 7, L = r * 38 / n * D2R; at(r + 3.5, a)(S3.box(L + 0.8, y, 7.4, 0.7), SNOW, F.snow) } const m = LITE ? 26 : 56; for (let i = 0; i < m; i++) { const a = s * (13.5 + 37 * (i + 0.5 * hash1(i + k)) / m); coat(at(B.edge(a) + 14 + k * 7 + 2.6 * hash1(i * 3 + k), a, y - 0.1, (hash1(i) - 0.5) * 0.8), 1.35, i + k * 91 + (s > 0 ? 500 : 0)) } }
      for (let i = 0; i < 19; i++) { const a = s * (13 + i * 2.1), T = at(B.edge(a) + 11.2, a, 0); T(S3.cyl(0.36, 0.32, 6.9, 9), WD, F.bark); T(S3.lump(0.5, 0.3, 0.5, 0.15, i, 10), SNOW, F.snow, 0, 6.95, 0); if (i < 18) { const r = B.edge(a + s * 1.05) + 11.2, L = r * 2.1 * D2R + 0.5, U = at(r, a + s * 1.05); for (const y of [5.3, 6.2]) { U(S3.cyl(0.2, 0.2, L, 8), tone(WD, 1.1), F.bark, -L / 2, y, 0, { rz: -Math.PI / 2 }); U(S3.box(L, 0.16, 0.34, 0.07), SNOW, F.snow, 0, y + 0.15, 0) } } } }
    // 펜스: 솟구치다 그대로 언 물결. 앞면은 안으로 패고 물마루는 필드 쪽으로 말린다
    { const N = LITE ? 200 : 400, M = LITE ? 12 : 18, p = [], ix = [], R = B.edge, H = a => hill(a) * swell(a); for (let i = 0; i <= N; i++) { const a = -45 + 90 * i / N, h = H(a), pk = (swell(a) - 0.9) / 0.16; for (let j = 0; j <= M; j++) { const v = j / M, f = v < 0.8 ? v / 0.8 : 1, e = v < 0.8 ? 0 : (v - 0.8) / 0.2, lip = 0.5 + 0.9 * pk, wob = 0.22 * noise3(a * 1.7, v * 3, 1) + 0.12 * Math.sin(a * 5 + v * 7), o = v < 0.8 ? -0.1 - 1.3 * Math.sin(f * 2.5) + 1.7 * f ** 4 + wob : mixv(0.85 + wob, -3.4, e) + Math.sin(e * Math.PI) * lip, y = v < 0.8 ? h * f * 0.94 : h * (0.94 + 0.06 * Math.sin(e * Math.PI)) - h * 0.5 * e * e, r = R(a) - o, A = a * D2R; p.push(-r * Math.sin(A), y + (j > 2 ? 0.16 * noise3(a * 2.3, j, 7) : 0), r * Math.cos(A)); if (i && j) { const k = i * (M + 1) + j; ix.push(k - M - 2, k - 1, k, k - M - 2, k, k - M - 1) } } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); { const q = g.attributes.normal, i = Math.floor(N / 2) * (M + 1) + 5; if (q.getZ(i) > 0) for (let k = 0; k < q.array.length; k++) q.array[k] *= -1 }
      const W = B.spot(new THREE.Matrix4()); W(g, (x, y, z) => { const a = Math.atan2(-x, z) / D2R, t = y / H(a) + 0.13 * noise3(a * 1.6 + y * 0.5, y * 0.35, 3) + 0.05 * Math.sin(a * 9 + y * 1.4); return t < 0.35 ? blend('#1f5f7a', '#2f86a0', Math.max(0, t / 0.35)) : t < 0.8 ? blend('#2f86a0', '#8fd6de', (t - 0.35) / 0.45) : blend('#8fd6de', '#f6fcfe', Math.min(1, (t - 0.8) / 0.14)) }, F.paint);
      // 물마루의 거품과 고드름
      for (let i = 0; i < (LITE ? 150 : 330); i++) { const a = -44.8 + 89.6 * (i + hash1(i)) / (LITE ? 150 : 330), h = H(a), s = 0.22 + 0.34 * hash1(i + 0.3); at(R(a) - 0.7 - 0.7 * hash1(i + 0.6), a, h * 0.94 + 0.25 * hash1(i + 0.2), i)(S3.lump(s * 1.5, s * 0.8, s, 0.3, i, 7), '#f8fcfe', F.snow); if (i % 2) at(R(a) - 1.05, a, h * 0.9)(S3.lathe([[0.13, 0], [0.09, -0.4], [0.01, -0.7 - 1.1 * hash1(i)]], 6), '#d3ecf5', F.glass) }
      for (const [c, d] of CREST) { const h = hill(c), T = at(R(c) - 0.5, c), q = h * 0.5; T(S3.tube([[-2.1 * q * d, h * 0.86, -0.9], [-1.1 * q * d, h * 0.99, -0.5], [-0.1 * q * d, h * 1.13, 0], [0.7 * q * d, h * 1.14, 0.5], [1.2 * q * d, h * 1.0, 0.9], [1.25 * q * d, h * 0.86, 1]], t => [0.95 * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.12)) + 0.1, h * 0.13 * (1 - t * 0.75) + 0.08], 30, 10), (x, y) => y > h * 1.06 ? '#f6fcfe' : blend('#6fc3d0', '#dff3f6', Math.max(0, Math.min(1, y / h * 2.4 - 1.5))), F.glass); for (let i = 0; i < 9; i++) T(S3.lathe([[0.12, 0], [0.01, -0.6 - 0.9 * hash1(i + c)]], 6), '#e2f4f8', F.glass, (-0.3 + i * 0.18) * q * d, h * 1.0, 0.7); for (let i = 0; i < 12; i++) T(S3.lump(0.3 + 0.24 * hash1(i), 0.2, 0.26, 0.3, i + c, 7), '#ffffff', F.snow, (-1.2 + i * 0.19) * q * d, h * (1.03 + 0.16 * Math.sin(i / 12 * 3)), 0.5 + 0.4 * hash1(i * 3)) } }
    for (let i = 0; i < 70; i++) { const a = -44 + 88 * hash1(i + 0.4); at(B.edge(a) - 0.9 - 1.2 * hash1(i), a, -0.1)(S3.lump(1.4 + 1.3 * hash1(i + 0.2), 0.3, 0.7, 0.3, i, 9), SNOW, F.snow) }
    // 나룻배: 들린 뱃머리와 널판, 돛대(폴대)와 접은 돛, 고드름, 등불
    for (const s of [-1, 1]) { const M = at(97, s * 45), T = at(100.4, s * 45, 0.2, 0).sub(0, 0, 0, 0, 1, -s * 0.05), n = 22, m = 10, p = [], ix = []; for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, x = t * 8, w = 2.5 * (1 - Math.abs(t) ** 2.6) + 0.05, top = 3.6 + 2.4 * t * t; for (let j = 0; j <= m; j++) { const q = (j / m - 0.5) * Math.PI; p.push(s * x, top - (top + 0.4 - 1.8 * t * t) * Math.cos(q) ** 0.7, Math.sin(q) * w); if (i && j) { const k = i * (m + 1) + j; ix.push(k - m - 2, k - m - 1, k, k - m - 2, k, k - 1) } } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); T(g, (x, y) => Math.floor(y * 1.5 + 0.1 * x * x * 0.2) % 2 ? tone(WD, 0.86) : tone(WD, 1.08), F.wood); for (const z of [-1, 1]) { const P2 = Array.from({ length: 13 }, (_, i) => { const t = i / 6 - 1; return [s * t * 8, 3.6 + 2.4 * t * t, z * (2.5 * (1 - Math.abs(t) ** 2.6) + 0.05)] }); T(S3.tube(P2, 0.2, 26, 7), tone(WD, 0.72), F.wood); T(S3.tube(P2.map(v => [v[0], v[1] + 0.22, v[2]]), [0.17, 0.3], 26, 7), SNOW, F.snow) } T(S3.box(11, 0.2, 3.4, 0.05), tone(WD, 0.9), F.wood, 0, 3.1, 0); T(S3.lump(4.6, 0.5, 1.4, 0.2, 3, 14), SNOW, F.snow, 0, 3.3, 0);
      for (let i = 0; i < 20; i++) { const t = -0.9 + i * 0.09; T(S3.lathe([[0.12, 0], [0.01, -0.5 - 1.1 * hash1(i + s)]], 6), '#d3ecf5', F.glass, s * t * 8, 3.5 + 2.4 * t * t, 2.55 * (1 - Math.abs(t) ** 2.6) + 0.1) }
      M(S3.cyl(0.36, 0.19, 27.2, 14), WD, F.bark); M(S3.ball(0.3), '#c79a4a', F.metal, 0, 27.3, 0); M(S3.cyl(0.2, 0.2, 9.4, 10), WD, F.bark, -4.7, 20.8, 0.3, { rz: -Math.PI / 2 }); M(S3.box(9.2, 0.22, 0.44, 0.09), SNOW, F.snow, 0, 20.95, 0.3); M(S3.tube(Array.from({ length: 19 }, (_, i) => [-4.3 + i * 0.478, 20.2 - 0.16 * (i % 2), 0.45]), t => 0.42 + 0.07 * Math.sin(t * 56), 60, 9), '#cfc4ae', F.skin); for (let i = 0; i < 15; i++) M(S3.lathe([[0.13, 0], [0.01, -0.7 - 1.4 * hash1(i * 2 + s)]], 6), '#d3ecf5', F.glass, -4.2 + i * 0.6, 19.8, 0.45);
      for (const [x, y, z] of [[-7.6, 5.6, -3], [7.6, 5.6, -3], [-3, 3.9, -1], [3, 3.9, -1]]) M(S3.tube([[0, 25.8, 0], [x / 2, (25.8 + y) / 2, z / 2], [x, y, z]], 0.06, 8, 5), '#4b3a2c', F.bark);
      const U = M.sub(s * 3, 10, 0.5, 0.4); U(S3.cyl(0.05, 0.05, 7, 6), '#3b2c20', F.metal, 0, 3.6, 0); U(S3.box(2, 0.3, 2, 0.06), '#3b2c20', F.metal); U(S3.box(1.45, 2.2, 1.45, 0.05), '#ffc45e', F.glow, 0, 0.3, 0); U(S3.box(0.7, 1.5, 1.5, 0.05), '#fff2cf', F.glow, 0, 0.6, 0); U(S3.box(1.5, 1.5, 0.7, 0.05), '#fff2cf', F.glow, 0, 0.6, 0); for (const x of [-0.78, 0.78]) for (const z of [-0.78, 0.78]) U(S3.box(0.14, 2.3, 0.14, 0), '#3b2c20', F.metal, x, 0.28, z); U(S3.prism(1.6, 0.12, 1.1, 4), '#3b2c20', F.metal, 0, 2.5, 0, { ry: Math.PI / 4 }); U(S3.lump(0.95, 0.2, 0.95, 0.15, 2, 10), SNOW, F.snow, 0, 3, 0) }
    for (let i = 0; i < 100; i++) at(128 + 220 * hash1(i + 0.2), -180 + 360 * hash1(i + 0.5), 12 + 100 * hash1(i + 0.8))(new THREE.OctahedronGeometry(0.3 + 0.4 * hash1(i)), '#ffffff', F.glow);
    // 베이스: 얼음낚시 구멍을 덮은 나무 뚜껑. 눈 테두리, 가로대, 쇠고리
    BAG_AT.forEach(([r, a], b) => { const T = at(r, a, 0.01, 0.3 + b); T(S3.cyl(1.04, 1.04, 0.05, 30), '#12384c', F.glow); for (let i = 0; i < 26; i++) { const t = i / 26 * Math.PI * 2, q = 1.12 + 0.1 * hash1(i + b * 9); T(S3.lump(0.24 + 0.1 * hash1(i * 2 + b), 0.07, 0.19, 0.25, i + b, 8), SNOW, F.snow, Math.cos(t) * q, 0.02, Math.sin(t) * q, { ry: -t + 1.57 }) } for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.345, l = Math.sqrt(0.9 * 0.9 - Math.min(0.72, x * x)) * 2 * 0.98; T(S3.box(0.32, 0.09, l, 0.02), tone('#9a6c42', 0.9 + 0.2 * hash1(i + b)), F.wood, x, 0.045, 0) } for (const z of [-0.38, 0.38]) T(S3.box(1.44, 0.045, 0.13, 0.015), tone(WD, 0.95), F.wood, 0, 0.135, z); T(S3.torus(0.15, 0.028, 20, 7), '#e0b04a', F.metal, 0, 0.19, 0, { rx: 1.1 }) });
  },
};
// 구장 모델을 한 덩어리로 만들고 그림자를 굽는다
// 아주 먼 하늘 그림(해·구름·별·오로라)만 평면 그대로 쓴다
const SKY_FLAT = (park, it) => { const id = String(park.key || '').split(':')[0], d = Math.hypot(...(Array.isArray(it.p[0]) ? it.p[0] : it.p)); return id === 'moon-base' ? d > 690 : id === 'christmas-village' ? d > 655 : id !== 'lava-crater' && d > 545 };
function buildForms(park, exposure) {
  const id = String(park.key || '').split(':')[0], make = PARK_MODELS[id]; if (!make || !(globalThis.NineSpecialParks || []).some(s => s.has(id))) return null;
  const B = forge(park, exposure), L = LOOKS[id]; make(B); const { pos, nor, col, uvk } = B.out;
  formU.uKey.value.set(-L.key[0], L.key[1], L.key[2]).normalize(); formU.uLit.value.set(...L.lit); formU.uDim.value.set(...L.dim); formU.uRim.value.set(...L.rim); formU.uFar.value = L.far; formU.uHaze.value.copy(cssColor(L.haze || '#000000', exposure, 0)[0]);
  const m = formed(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: false })); stadiumResources.add(m);
  // 방향별 12조각. 화면 밖 조각은 그리지 않는다
  const N = 12, tris = pos.length / 9, slot = new Uint8Array(tris), size = new Uint32Array(N), all = new THREE.Group();
  for (let i = 0; i < tris; i++) { const k = i * 9, x = pos[k] + pos[k + 3] + pos[k + 6], z = pos[k + 2] + pos[k + 5] + pos[k + 8] - 180; size[slot[i] = Math.floor((Math.atan2(x, z) / Math.PI / 2 + 0.5) * N) % N]++ }
  for (let q = 0; q < N; q++) { if (!size[q]) continue; const geo = new THREE.BufferGeometry();
    for (const [n, a] of [['position', pos], ['aN', nor], ['color', col], ['aU', uvk]]) { const o = new Float32Array(size[q] * 9); for (let i = 0, w = 0; i < tris; i++) if (slot[i] === q) for (let j = i * 9, e = j + 9; j < e; j++) o[w++] = a[j]; geo.setAttribute(n, new THREE.BufferAttribute(o, 3)) }
    const mesh = new THREE.Mesh(geo, m); mesh.name = 'forms'; mesh.renderOrder = -5; all.add(mesh) }
  bakeCast(all); return all;
}

function buildStructures(park, exposure) {
  const people = [], items = park.items || [], groups = new Map(), root = new THREE.Group(), roof = new THREE.Group(); roof.name = 'indoor-roof';
  const mono = (park.th || {}).mono || 0, fenceColor = (park.th || {}).fence, boards = [], texts = [];
  const bag = (key) => { if (!groups.has(key)) groups.set(key, { pos: [], col: [], uv: [], idx: [], u: [], e: [], c3: [], n: [] }); return groups.get(key) };
  const vert = (g, x, y, z, c, a) => { g.pos.push(-x, y, z); g.col.push(c.r, c.g, c.b, a) };
  // 겹친 면 가리기: 2D는 나중에 그린 것이 이기지만 3D는 깊이로 가린다. 같은 칸(각도·거리·높이)에 이미 그린 것이 있으면 한 겹씩 앞으로 당긴다
  const forms = buildForms(park, exposure); if (forms) root.add(forms);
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
  const drawn = it => forms && it.m === 'solid' && it.t !== 'b' && !SKY_FLAT(park, it);   // 입체 모델이 대신하는 평면 그림
  for (const it of items) if (!drawn(it) && solidFace(it)) { it.q = plane(it.p); it.p.forEach((a, i) => { const k = edge(a, it.p[(i + 1) % it.p.length]); if (!edges.has(k)) edges.set(k, []); edges.get(k).push(it) }) }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // 삼각형 하나: 자리·색·재질 무늬 좌표(m)·바깥 모서리까지의 거리·구석까지의 거리
  const FAR3 = [99, 99, 99, 99], tri = (g, P, c, a, kind, n, uv, ed, co) => { for (let i = 0; i < 3; i++) { const v = P[i]; vert(g, ...v, c, a); g.u.push(uv[i][0], uv[i][1], kind); g.n.push(-n[i][0], n[i][1], n[i][2]); g.e.push(...(ed ? ed[i] : FAR3)); g.c3.push(...(co ? co[i] : FAR3)); g.idx.push(g.pos.length / 3 - 1) } };
  const spread = (n, scale) => { const f = Math.abs(n[1]) > 0.98 ? [1, 0, 0] : [n[2], 0, -n[0]], l = Math.hypot(...f), T = f.map(v => v / l), B = cross3(n, T); return v => [dot3(v, T) / scale, dot3(v, B) / scale] };
  const quad = (g, A, B, C, D, c, kind, scale) => { let n = cross3(sub(B, A), sub(C, A)); const l = Math.hypot(...n); if (l < 1e-6) return; n = n.map(v => v / l); const s = spread(n, scale), N = [n, n, n]; tri(g, [A, B, C], c, 1, kind, N, [A, B, C].map(s)); tri(g, [A, C, D], c, 1, kind, N, [A, C, D].map(s)) };
  items.forEach((it, order) => {
    if (drawn(it)) return;
    if (it.t === 'b') { boards.push(it.p); return }
    const ground = it.m === 'ground', flat = Array.isArray(it.p[0]) && it.p.every(v => v[1] < 0.12);
    if (it.t === 's') { if (it.m !== 'ground') texts.push(it); return }
    if (ground && !park.station) return;                                        // 일반 구장의 잔디·흙은 3D 것을 쓴다
    if (it.m === 'rearwall' && !park.station && /^rgba/.test(it.c)) return;     // 백네트는 3D에 있다
    if (it.m === 'fence-edge' && !park.station) return; // native shared-profile cap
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
        for (let i = 0; i < h - 1; i++) people.push([p[i], p[i + 1], p[n - 2 - i], p[n - 1 - i]]);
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
      const crowd = crowdTex(['#' + base.getHexString(), '#' + dark.getHexString()], park.th.crowd); if (mono) fadeTex(crowd, mono);
      m = parkTextureMaterial(crowd, { ...opt, color: new THREE.Color(lum, lum, lum) }, true);
      if (mono) m.color.multiplyScalar(0.85); if (park.station) m.color.multiplyScalar(park.th.turf ? 0.75 : 0.45);   // 2D의 어두운 회색 좌석
    } else {
      geo.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 4));
      const see = key === 'floor' || key.endsWith('A');
      m = own(new THREE.MeshBasicMaterial({ ...opt, vertexColors: true, transparent: see, depthWrite: !see, forceSinglePass: key === 'floor' })); if (forms && key === 'floor') formed(m, true);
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
  if (people.length) fans(root, people, exposure, mono, park.station ? 0.55 : 0.72, park.th.crowd, !!park.eye);
  if (roof.children.length) { root.add(roof) }
  return { root, boards };
}

// ---------- 인스턴싱: 복사본으로 채우는 관중과 구장 밖 ----------
// 같은 모양은 한 번만 만들고 자리·크기·색만 바꿔 수천 개를 그린다. 방향별로 나눠 화면 밖 묶음은 그리지 않는다. 카메라 충돌에는 넣지 않는다(이름 copies)
function copies(root, geo, material, list, parts = 6, extra) {   // list: [Matrix4, Color, 덧붙임]
  const box = Array.from({ length: parts }, () => []); for (const q of list) { const e = q[0].elements; box[Math.floor((Math.atan2(e[12], e[14] - 40) / Math.PI / 2 + 0.5) * parts) % parts].push(q) }
  const made=[];for (const L of box) { if (!L.length) continue; const g = extra ? geo.clone() : geo, m = new THREE.InstancedMesh(g, material, L.length); L.forEach((q, i) => { m.setMatrixAt(i, q[0]); m.setColorAt(i, q[1]) }); if (extra) g.setAttribute(extra, new THREE.InstancedBufferAttribute(new Float32Array(L.flatMap(q => q[2])), 2)); m.name = 'copies'; m.computeBoundingSphere(); root.add(m);made.push(m) }return made
}
function painted(parts) {   // [도형, 밝기 또는 [r,g,b]] 여러 개 → 꼭짓점 색이 든 한 도형
  const pos = [], nor = [], col = []; for (const [g0, c] of parts) { const g = g0.index ? g0.toNonIndexed() : g0, P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); const v = typeof c === 'function' ? c(P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i)) : c; col.push(...(Array.isArray(v) ? v : [v, v, v])) } g0.dispose(); if (g !== g0) g.dispose() }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return o;
}
let fanLods=[];let crowdFull=0,crowdFar=0;
function updateFanLods(){
 crowdFull=crowdFar=0;
 const focal=camera.projectionMatrix.elements[5]*lastH/2;
 for(const f of fanLods){
  // Every spectator remains in the scene. Only sub-pixel silhouettes use
  // low-poly geometry; near and zoomed-in spectators retain the full mesh.
  const d=Math.max(1,camera.position.distanceTo(f.mesh.boundingSphere.center)-Math.min(f.mesh.boundingSphere.radius,22)),px=focal*.82/d;
  const far=f.far?px<10:px<7.5;
  if(far!==f.far){f.mesh.geometry=far?f.low:f.high;f.far=far}
  if(far)crowdFar+=f.mesh.count;else crowdFull+=f.mesh.count;
 }
}
const SHIRTS = ['#cfd3d8', '#a8483f', '#3f5a9a', '#c9a640', '#2a2d33', '#4e8a55', '#e6e6e6', '#6b4f8f'], SKINS = ['#f1c9a0', '#d9a57a', '#8d5a3b', '#e9bd94'];
function fans(root, quads, exposure, mono, lum, wear, seats) {   // 그림 관중 위에 앉힌 입체 관중. 그라운드에 가까운 줄일수록 많이 앉힌다
  const r = rand(77), max = LITE ? 900 : 5200, own = m => { stadiumResources.add(m); return m }, spots = []; let sum = 0;
  for (const [a, b, c, d] of quads) { const w = Math.hypot(b[0] - a[0], b[2] - a[2]), deep = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), near = Math.hypot((a[0] + b[0]) / 2, (a[2] + b[2]) / 2 - 40), k = w * deep * Math.min(1, (90 / Math.max(60, near)) ** 2) * (a[1] < 14 ? 1 : 0.35); if (k > 0.1) { sum += k; spots.push([a, b, c, d, k, deep]) } }
  const body = [], head = [], C = c => { const v = cssColor(c, exposure, mono)[0]; return v.multiplyScalar(lum) }, sc = (wear || SHIRTS).map(C), kc = (wear || SKINS).map(C), at = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  for (const [a, b, c, d, k, deep] of spots) { let n = k / sum * max; n = Math.floor(n) + (r() < n % 1 ? 1 : 0); const rows = Math.max(1, Math.floor(deep / 0.8));
    for (let i = 0; i < n; i++) { const u = r(), v = (Math.floor(r() * rows) + 0.5) / rows, p = at(at(a, b, u), at(d, c, u), v), yaw = Math.atan2(p[0], 40 - p[2]) + (r() - 0.5) * 0.5, s = 0.92 + r() * 0.2, M = new THREE.Matrix4().makeRotationY(yaw).scale(vA.set(s, s, s)).setPosition(-p[0], p[1] + (r() < 0.12 ? 0.35 : 0.05), p[2]); body.push([M, sc[Math.floor(r() * sc.length)]]); head.push([M, kc[Math.floor(r() * kc.length)]]) } }
  const m = own(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false })), shade = (x, y, z, X, Y) => Y > 0.5 ? 1.08 : 0.72 + 0.28 * Math.max(0, y) + X * 0.1;
  // 가까운 좌석 등받이는 몸통 인스턴스에 합쳐 추가 드로우콜 없이 함께 컬링한다.
  const bodies=n=>{
    const parts = [[new THREE.CylinderGeometry(0.23, 0.19, 0.62,n,1,true).translate(0, 0.31, 0), shade], [new THREE.BoxGeometry(0.42, 0.16, 0.42).translate(0, 0.08, 0.22), 0.5]];
    if(seats && n>4 && quality==='high') parts.push([new THREE.BoxGeometry(.48,.38,.065).rotateX(-.13).translate(0,.23,-.21),.35]);
    return painted(parts);
  };
  const headShade=(x,y)=>.75+(y-.65)*1.2;
  const hiB=bodies(LITE?4:6),hiH=painted([[new THREE.SphereGeometry(.13,LITE?4:6,LITE?3:4).translate(0,.78,0),headShade]]);
  for(const [hi,instances,lo] of [[hiB,body,LITE?null:bodies(4)],[hiH,head,LITE?null:painted([[new THREE.OctahedronGeometry(.13,0).translate(0,.78,0),headShade]])]]){
   const meshes=copies(root,hi,m,instances,LITE?8:20);
   if(lo){stadiumResources.add(hi);stadiumResources.add(lo);for(const mesh of meshes)fanLods.push({mesh,high:hi,low:lo,far:false})}
  }
}
// 조명탑 등 자리: 2D 조명탑의 등(#f6eec9)을 탑별로 묶는다
function lampHeads(items) {
  const out = []; for (const it of items) if (it.t === 'f' && it.c === '#f6eec9' && it.p.every(v => v[1] > 20)) { const c = [0, 1, 2].map(i => it.p.reduce((s, v) => s + v[i], 0) / it.p.length), h = out.find(q => Math.hypot(q.x - c[0], q.z - c[2]) < 11); h ? (h.x += (c[0] - h.x) / ++h.n, h.y += (c[1] - h.y) / h.n, h.z += (c[2] - h.z) / h.n) : out.push({ x: c[0], y: c[1], z: c[2], n: 1 }) }
  return out.map(q => [-q.x, q.y, q.z]);
}
function lightBeams(heads, power, exposure) {
  beamU.count.value = 0; beamU.power.value = 0; if (!heads.length) return;
  const L = heads.slice().sort((a, b) => b[2] - a[2]).slice(0, LAMPS), aim = p => vA.set(p[0] * 0.18, 0, 42 + (p[2] - 42) * 0.2).sub(vB.set(...p)).normalize();   // 외야 쪽 탑부터
  L.forEach((p, i) => { beamU.lamp.value[i].set(...p); beamU.aim.value[i].copy(aim(p)) }); beamU.count.value = L.length; beamU.power.value = power * 0.1 * Math.sqrt(4 / Math.min(4, L.length));
  if (LITE) {   // 모바일: 깊이 계산 없이 부채꼴 빛살 그림을 조명탑마다 붙인다
    const t = canvasTex(256, 256, (g, w, h) => { const r = rand(9), c = w / 2, y = h * 0.3; g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'lighter'; const fan = (a, b, L, k) => { const o = g.createRadialGradient(c, y, 2, c, y, L); o.addColorStop(0, `rgba(255,240,205,${k})`); o.addColorStop(0.35, `rgba(255,240,205,${k * 0.4})`); o.addColorStop(1, 'rgba(255,240,205,0)'); g.fillStyle = o; g.beginPath(); g.moveTo(c, y); g.arc(c, y, L, a, b); g.fill() };
      fan(0, 7, 42, 0.5); fan(0.35, 2.8, 126, 0.16); for (let i = 0; i < 26; i++) { const a = 0.2 + r() * 2.75, d = 0.02 + r() * 0.07; fan(a - d, a + d, 84 + r() * 42, 0.13 + r() * 0.13) } });
    const m = new THREE.SpriteMaterial({ map: t, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, toneMapped: false, opacity: 0.75 * power }); stadiumResources.add(t); stadiumResources.add(m);
    for (const p of L) { const s = new THREE.Sprite(m); s.center.set(0.5, 0.7); s.scale.set(62, 62, 1); s.position.set(p[0] * 0.985, p[1], p[2] * 0.985); s.renderOrder = 3; stadium.add(s) }
  }
}
// 구장 바깥 자리: 방향(2도)마다 관중석이 끝나는 거리와 2D 배경이 서 있는 거리, 이미 차 있는 칸
function outskirts(park, R) {
  const N = 180, E = new Float32Array(N).fill(60), B = new Float32Array(N), used = new Set(), bin = a => ((Math.round(a / 2) % N) + N) % N, cell = (x, z) => Math.round(x / 10) * 4096 + Math.round(z / 10);
  for (let a = -45; a <= 45; a++) E[bin(a)] = Math.max(E[bin(a)], R(a) + 8);
  for (const it of park.items || []) { if (!Array.isArray(it.p[0]) || it.m === 'ground' || it.m === 'coach') continue; const flat = it.p.every(v => v[1] < 0.5), D = it.p.map(v => Math.hypot(v[0], v[2])); if (flat && Math.max(...D) > 560 || /^rgba/.test(it.c)) continue;
    it.p.forEach((v, i) => { const w = it.p[(i + 1) % it.p.length], n = Math.min(80, Math.ceil(Math.hypot(w[0] - v[0], w[2] - v[2]) / 5) || 1); for (let k = 0; k <= n; k++) { const x = v[0] + (w[0] - v[0]) * k / n, z = v[2] + (w[2] - v[2]) * k / n, d = Math.hypot(x, z), b = bin(Math.atan2(x, z) * 57.2958); if (!/back|rear$/.test(it.m) && d < 215) E[b] = Math.max(E[b], d); else if (!flat) B[b] = Math.max(B[b], d); if (d > 90) used.add(cell(x, z)) } }) }
  const S = E.map((_, i) => { let m = 0; for (let k = -3; k <= 3; k++) m = Math.max(m, E[(i + k + N) % N]); return m }), T = S.map((_, i) => { let m = 0; for (let k = -4; k <= 4; k++) m += S[(i + k + N) % N]; return Math.max(m / 9, E[i] + 2) });
  return { edge: a => T[bin(a)], back: a => B[bin(a)], free: (x, z, r) => { for (let i = -r; i <= r; i += 10) for (let j = -r; j <= r; j += 10) if (used.has(cell(x + i, z + j))) return false; return true } };
}
const SIGNS = [['SIGNATURE', '#c43a34', '#fff3df'], ['PLAY BALL', '#1f5fa8', '#ffe066'], ['HOTEL', '#223', '#ff7ab0'], ['COFFEE', '#6b4226', '#ffe9c4'], ['PARKING', '#1d4fa0', '#ffffff'], ['DINER', '#0f6b5c', '#ffd98a'], ['NINE MART', '#e0912a', '#2a1a08'], ['TICKETS', '#5b2f86', '#f2e6ff']];
function buildCity(park, where, dark, exposure) {   // dark: 0 낮, 1 해 질 녘, 2 밤
  const r = rand(4177 + String(park.key || '').length * 31), mono = +(park.th || {}).mono || 0, root = new THREE.Group(), own = m => { stadiumResources.add(m); return m }, few = LITE ? 0.3 : 1, C = c => { const v = new THREE.Color(c); if (mono) { const l = v.r * 0.21 + v.g * 0.72 + v.b * 0.07; v.lerp(new THREE.Color(l, l, l * 0.93), mono) } return v };
  const boxes = [], cars = [], lots = [], posts = [], glows = [], signs = [], put = (x, y, z, w, h, d, yaw = 0) => new THREE.Matrix4().makeRotationY(yaw).scale(vA.set(w, h, d)).setPosition(-x, y, z), deg = (x, z) => Math.atan2(x, z) * 57.2958, G0 = 0;   // 2D 배경의 평평한 바닥(높이 -0.3~-0.05)보다 위
  const walls = ['#b9b2a4', '#8f8b86', '#a7694d', '#c9c2b2', '#7d8894', '#93796a', '#d6cfc0', '#6d7f8c', '#a89a7c'].map(C), paintJobs = ['#e8e9ea', '#1c1e22', '#8d949b', '#b3282a', '#2c4f8a', '#c7cace', '#3c4046', '#d9d2bf', '#4d6b58'].map(C), white = new THREE.Color(1, 1, 1), warm = new THREE.Color(1, 0.8, 0.5);
  const lampAt = (x, z, yaw) => { posts.push([put(x, G0, z, 1, 1, 1, yaw), white]); if (dark) glows.push([put(x, G0, z, 1, 1, 1, yaw), warm]) };
  // 주차장: 구장을 두르는 두 줄. 한 칸에 차 네 줄, 사이에 가로등
  for (let row = 0; row < 2; row++) for (let a = 0; a < 360;) {
    const d = where.edge(a) + 34 + row * 44, w = 56, turn = (w + 9) / d * 57.3; a += turn; if (a > 360 + turn * 0.1) break; const x = Math.sin(a * D2R) * d, z = Math.cos(a * D2R) * d, yaw = -a * D2R; if (d - 20 < Math.max(where.edge(a - 7), where.edge(a + 7)) + 6 || !where.free(x, z, 20) || r() > 0.94) continue;
    lots.push([put(x, G0 + 0.1, z, w, 1, 34, yaw), white]); const ux = Math.cos(a * D2R), uz = -Math.sin(a * D2R), vx = Math.sin(a * D2R), vz = Math.cos(a * D2R);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 20; i++) { if (r() > 0.78 * few) continue; const u = (i - 9.5) * 2.7 + (r() - 0.5) * 0.3, v = [-12.6, -5, 5, 12.6][j] + (r() - 0.5) * 0.5, s = 0.94 + r() * 0.16, tall = r() < 0.3 ? 1.22 : 1; cars.push([put(x + ux * u + vx * v, G0 + 0.12, z + uz * u + vz * v, s, s * tall, s, yaw + (r() < 0.5 ? Math.PI : 0)), paintJobs[Math.floor(r() * 9)]]) }
    for (const u of [-28, 28]) lampAt(x + ux * u, z + uz * u, yaw + (u > 0 ? Math.PI / 2 : -Math.PI / 2));
  }
  // 시가지: 40m 칸, 네 칸마다 길. 외야 쪽 먼 곳에 높은 건물을 모은다. 2D 배경(산·건물)이 있는 방향은 그 뒤에만 세운다
  const step = LITE ? 52 : 40;
  for (let gx = -14; gx <= 14; gx++) for (let gz = -13; gz <= 16; gz++) {
    const road = Math.abs(gx) % 4 === 2 || gz % 4 === 0, x = gx * step + (r() - 0.5) * 8, z = gz * step + (r() - 0.5) * 8, d = Math.hypot(x, z), a = deg(x, z), edge = where.edge(a), k1 = r(), k2 = r(), k3 = r(), front = Math.abs(a) < 65; if (d < edge + 125 || d > 640) continue;
    if (road) { const X = gx * step, Z = gz * step; if (where.free(X, Z, 10)) { const along = gz % 4 === 0; lots.push([put(X, G0 + 0.06, Z, 13, 1, step, along ? Math.PI / 2 : 0), new THREE.Color(0.8, 0.8, 0.8)]); for (const s of LITE ? [1] : [-1, 1]) lampAt(X + (along ? s * 10 : s * 7.5), Z + (along ? s * 7.5 : s * 10), along ? 0 : Math.PI / 2); if (k1 < 0.7) for (let i = 0; i < 3 * few; i++) { const t = (r() - 0.5) * 34, s = r() < 0.5 ? 3 : -3; cars.push([put(X + (along ? t : s), G0 + 0.12, Z + (along ? s : t), 1, 1, 1, along ? Math.PI / 2 : 0), paintJobs[Math.floor(r() * 9)]]) } } continue }
    const behind = where.back(a), low = behind > d; if (behind && Math.abs(behind - d) < 30 || !where.free(x, z, 20)) continue;
    const core = front ? step01(250, 420, d) : 0.12, h = low ? 5 + k1 * 5 : 9 + k1 * 16 + core * (18 + 62 * k2 * k2), w = 15 + k3 * 13, e = 14 + k2 * 13, yaw = (Math.round(k3 * 3) * Math.PI) / 2 + (r() - 0.5) * 0.06, c = walls[Math.floor(k1 * 97) % 9];
    boxes.push([put(x, G0, z, w, h, e, yaw), c]); if (h > 18) boxes.push([put(x, G0, z, w + 4, 5 + k2 * 4, e + 4, yaw), walls[Math.floor(k2 * 97) % 9]]); if (h > 40) boxes.push([put(x, h - 1, z, w * 0.62, 6 + k3 * 9, e * 0.62, yaw), c]);
    if (!low) for (let i = 0; i < (LITE ? 1 : 3); i++) boxes.push([put(x + (r() - 0.5) * w * 0.6, h - 0.6, z + (r() - 0.5) * e * 0.6, 2 + r() * 3, 1.6 + r() * 2.4, 2 + r() * 3, yaw), walls[1]]);   // 옥상 설비
    if (k2 > 0.45 && !low) { const n = Math.floor(r() * 8), W = 11 + k3 * 5, face = -a * D2R, tall = W * 0.3; signs.push([put(x - Math.sin(a * D2R) * 2, h + tall * 0.5 + 0.8, z - Math.cos(a * D2R) * 2, W, tall, 1, face), white, [n % 4 / 4, (n >> 2) / 2]]); posts.push([put(x, h - 7.4, z, 1.2, 1, 1.2, face), white]) }
    if (k3 > 0.6) { const n = Math.floor(r() * 8), q = d - Math.max(w, e) * 0.5 - 1.6; signs.push([put(Math.sin(a * D2R) * q, 4.6, Math.cos(a * D2R) * q, 9, 2.7, 1, -a * D2R), white, [n % 4 / 4, (n >> 2) / 2]]) }
  }
  const day = [0.9, 0.42, 0.13][dark], tint = [white, new THREE.Color(0.95, 0.82, 1), new THREE.Color(0.7, 0.8, 1.25)][dark], base = o => own(new THREE.MeshLambertMaterial({ color: tint.clone().multiplyScalar(day), ...o }));
  // 건물: 상자 하나에 창을 셰이더로 넣는다. 3.4m마다 한 층, 밤에는 셋 중 하나가 켜진다
  const wall = base({}); wall.onBeforeCompile = sh => {
    sh.vertexShader = 'varying vec3 vB, vF; varying float vS;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvec3 bs = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vB = position * bs; vF = normal; vS = fract(instanceMatrix[3].x * .137 + instanceMatrix[3].z * .731);\n#endif');
    sh.fragmentShader = 'varying vec3 vB, vF; varying float vS;\nfloat bh(vec2 p){ p = fract(p * vec2(.1031, .1130) + vS); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 wu = vec2(abs(vF.x) > .5 ? vB.z : vB.x, vB.y) / vec2(2.6 + vS, 3.4), wf = abs(fract(wu) - .5); float wpx = max(length(fwidth(wu)), 1e-4), win = abs(vF.y) > .5 || vB.y < .8 ? 0. : (1. - smoothstep(.32 - wpx, .32 + wpx, wf.x)) * (1. - smoothstep(.3 - wpx, .3 + wpx, wf.y)), on = step(${dark === 2 ? '.62' : '.72'}, bh(floor(wu)));
      win = mix(win, .38, smoothstep(.35, 1., wpx)); on = mix(on, .32, smoothstep(.5, 1.3, wpx)); diffuseColor.rgb = mix(diffuseColor.rgb * (.94 + .12 * bh(floor(wu.yy))), vec3(.16, .2, .25) * diffuse * 1.6, win);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += mix(vec3(1., .72, .38), vec3(.8, .9, 1.), step(.75, bh(floor(wu) + 7.))) * win * on * ${['0.', '.38', '.6'][dark]};`) }; wall.customProgramCacheKey = () => 'city' + dark;
  copies(root, new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), wall, boxes);
  const dull = base({ vertexColors: true }), bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), cab = bx(1.56, 0.56, 2.3, 0, 1.16, -0.15); { const p = cab.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 1.2) p.setXYZ(i, p.getX(i) * 0.84, p.getY(i), p.getZ(i) * 0.7 - 0.05); cab.computeVertexNormals() }
  const wheel = (x, z) => [LITE ? bx(0.24, 0.6, 0.6, x, 0.3, z) : new THREE.CylinderGeometry(0.32, 0.32, 0.24, 7).rotateZ(Math.PI / 2).translate(x, 0.32, z), 0.035];
  copies(root, painted([[bx(1.8, 0.56, 4.4, 0, 0.62, 0), 1], [cab, (x, y, z, X, Y) => Y > 0.5 ? 0.95 : 0.06], wheel(-0.86, 1.35), wheel(0.86, 1.35), wheel(-0.86, -1.35), wheel(0.86, -1.35), [bx(1.5, 0.14, 0.06, 0, 0.72, 2.21), 0.9], [bx(1.5, 0.12, 0.06, 0, 0.74, -2.21), [0.7, 0.05, 0.04]]]), dull, cars);
  copies(root, painted([[new THREE.CylinderGeometry(0.09, 0.15, 8.4, 5, 1, true).translate(0, 4.2, 0), 0.3], [bx(0.1, 0.1, 2.1, 0, 8.35, 0.95), 0.3], [bx(0.36, 0.14, 0.8, 0, 8.3, 2.1), 0.5]]), dull, posts);
  // 바닥: 주차 칸 줄이 그어진 아스팔트. 길은 같은 그림의 줄 없는 쪽을 쓴다
  const tar = canvasTex(512, 320, (g, w, h) => { const q = rand(3); g.fillStyle = '#4b4e52'; g.fillRect(0, 0, w, h); for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${q() < 0.5 ? '255,255,255' : '0,0,0'},.05)`; g.fillRect(q() * w, q() * h, 2, 2) } g.fillStyle = 'rgba(235,235,228,.8)'; for (const y of [8, 78, 172, 242]) for (let i = 0; i <= 20; i++) g.fillRect(9 + i * 24.7 - 0.7, y, 1.6, 70); g.fillRect(9, 78, 494, 1.6); g.fillRect(9, 242, 494, 1.6) }); stadiumResources.add(tar);
  copies(root, new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), base({ map: tar }), lots.filter(q => q[1] === white)); copies(root, new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), base({ color: new THREE.Color('#4b4e52').multiply(tint).multiplyScalar(day) }), lots.filter(q => q[1] !== white));
  if (glows.length) { const pool = new THREE.CircleGeometry(7, 14).rotateX(-Math.PI / 2).translate(0, 0.16, 2), k = dark === 2 ? 1 : 0.5; copies(root, painted([[pool, (x, y, z) => Math.hypot(x, z - 2) < 1 ? 0.34 * k : 0], [bx(0.5, 0.12, 0.9, 0, 8.2, 2.1), 2.2 * k]]), own(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })), glows) }
  // 간판: 가상의 가게 이름 8가지를 한 장에 그려 자리마다 다른 칸을 쓴다
  const sheet = canvasTex(1024, 320, (g, w, h) => SIGNS.forEach(([t, bg, ink], i) => { const x = i % 4 * 256, y = (1 - (i >> 2)) * 160; g.fillStyle = bg; g.fillRect(x, y, 256, 160); g.strokeStyle = ink; g.lineWidth = 6; g.strokeRect(x + 10, y + 10, 236, 140); g.fillStyle = ink; g.font = '800 58px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + 128, y + 84, 212) }));
  if (mono) fadeTex(sheet, mono); stadiumResources.add(sheet); const ad = own(new THREE.MeshBasicMaterial({ map: sheet, side: THREE.DoubleSide, color: new THREE.Color(1, 1, 1).multiplyScalar([0.75, 0.62, 0.85][dark]) })); ad.onBeforeCompile = sh => { sh.vertexShader = 'attribute vec2 aCell;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2(position.x < 0. ? 1. : 0., uv.y) * vec2(.25, .5) + aCell;') }; ad.customProgramCacheKey = () => 'ad';
  copies(root, new THREE.PlaneGeometry(1, 1).rotateY(Math.PI), ad, signs, 6, 'aCell');
  E.copies = { boxes: boxes.length, cars: cars.length, posts: posts.length, signs: signs.length }; stadium.add(root);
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
  // Same geometry and materials as the old per-part meshes, but all matching
  // opaque parts are instanced once. A separate shared geometry outline batch
  // preserves the silhouette. Shadow casters use the exact same matrices.
  const add = geo => {const p={geo,matrix:new THREE.Matrix4(),material:null,visible:false};parts.push(p);return p};
  for (let i = 0; i < 28; i++) add(UNIT_CYL);
  for (let i = 0; i < 26; i++) add(UNIT_SPH);
  const cap = add(CAP_GEO), brim = add(BRIM_GEO), torso = add(TORSO_GEO);
  const ring = new THREE.Mesh(RING_GEO, new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.85, depthWrite: false })); ring.matrixAutoUpdate = false; grp.add(ring);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, color: 0xd8d8d8, polygonOffset: true, polygonOffsetFactor: -2 })); plate.matrixAutoUpdate = false; plate.frustumCulled = false; grp.add(plate);
  scene.add(grp);
  return { grp, parts,cyl: parts.slice(0, 28), sph: parts.slice(28, 54), cap, brim, torso, ring, plate, ci: 0, si: 0 };
}

// PC fallback batching: keep 100% of the submitted part transforms/appearance.
// Cache by geometry and material; grow only when the required capacity exceeds
// the existing buffer. Idle batches are retired so many uniforms don't leak.
const pcBatches=new Map();let pcBatchFrame=0,pcBatchParts=0,pcBatchDraws=0;
function pcBatchMesh(key,geo,material,count,shadow){
 let rec=pcBatches.get(key);
 if(!rec||rec.mesh.instanceMatrix.count<count){
  if(rec){scene.remove(rec.mesh);rec.mesh.dispose()}
  const size=2**Math.ceil(Math.log2(Math.max(4,count))),mesh=new THREE.InstancedMesh(geo,material,size);
  mesh.count=0;mesh.frustumCulled=false;mesh.castShadow=shadow;mesh.receiveShadow=shadow;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(mesh);rec={mesh,last:pcBatchFrame};pcBatches.set(key,rec)
 }
 return rec
}
// MToon screen-coordinate extrusion assumes an individual mesh model-view matrix.
// Instanced outlines use a bounded local-space shell instead, avoiding near-camera
// vertex explosion while keeping matching opaque geometry in batches.
let pcOutlineMat=null;const pcOutlineScale=new THREE.Vector3(1.025,1.025,1.025);
function pcOutline(){return pcOutlineMat||(pcOutlineMat=new THREE.MeshBasicMaterial({color:0x272735,side:THREE.BackSide,depthWrite:true}))}
function pcFlush(){
 pcBatchFrame++;pcBatchParts=pcBatchDraws=0;const groups=new Map();
 const add=(p,m,shadow)=>{const k=p.geo.uuid+'|'+m.uuid;let g=groups.get(k);if(!g){g={geo:p.geo,material:m,list:[],shadow};groups.set(k,g)}g.list.push(p.matrix)};
 for(let i=0;i<rigUsed;i++)for(const p of rigPool[i].parts)if(p.visible&&p.material){pcBatchParts++;add(p,p.material,true);add(p,pcOutline(),false)}
 for(const [k,g] of groups){const rec=pcBatchMesh(k,g.geo,g.material,g.list.length,g.shadow),mesh=rec.mesh;
  mesh.count=g.list.length;mesh.visible=true;rec.last=pcBatchFrame;
  g.list.forEach((m,i)=>mesh.setMatrixAt(i,g.shadow?m:tmpM.copy(m).scale(pcOutlineScale)));mesh.instanceMatrix.needsUpdate=true;pcBatchDraws++;
 }
 for(const [k,rec] of pcBatches)if(rec.last!==pcBatchFrame){
  rec.mesh.visible=false;rec.mesh.count=0;
  if(pcBatchFrame-rec.last>240){scene.remove(rec.mesh);rec.mesh.dispose();pcBatches.delete(k)}
 }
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
function blobShadow(p, r) {
  if (!LITE) return;
  if (!blob) { blob = batch(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), 24); blob.material = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }) }
  if (blob.count < 24) { const n = Math.hypot(sunDir.x, sunDir.z) || 1, k = Math.min(1.1, n / Math.max(0.3, sunDir.y)), ux = -sunDir.x / n, uz = -sunDir.z / n, L = r * (0.75 + 0.6 * k); tmpM.set(ux * L, 0, -uz * r * 0.75, p.x + ux * (L - r * 0.75), 0, 1, 0, p.y + 0.02, uz * L, 0, ux * r * 0.75, p.z + uz * (L - r * 0.75), 0, 0, 0, 1);   /* 해 반대쪽으로 길게 */ blob.setMatrixAt(blob.count++, tmpM) }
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
let rigQueue = [],culledRigs=0;
const playerFrustum=new THREE.Frustum(),playerSphere=new THREE.Sphere(new THREE.Vector3(),4.5),viewProj=new THREE.Matrix4();
function rig(cur, J, u, o) {
  if (!frameOpen || !J) return;
  const wp = cur.wp, sid = cur.sid || ''; if (!(o && o.umpire)) playersAt.push([-wp[0], wp[2]]); const main = /^(bat|pitch)$/.test(cur.pose || '') || !!(o && o.mitt);
  const defender= /^F|^CD/.test(sid)&&!o?.umpire&&!/^R/.test(sid);
  if(!main&&!cur.pm&&!cur.motion&&!o?.catchCue&&!o?.glow&&!/^R|^HR/.test(sid)){playerSphere.center.copy(G(wp[0],(wp[1]||0)+.9,wp[2],vA));if(!playerFrustum.intersectsSphere(playerSphere)){culledRigs++;if(sid&&!o?.umpire)moveOf(sid,G(wp[0],wp[1]||0,wp[2],vA));return}}
  rigQueue.push({ cur, J, u, o, k: main ? -1e6 : (quality==='high'&&defender?-1000:0) + camera.position.distanceTo(G(wp[0], 1, wp[2], vA)) - (/^(R|HR)/.test(sid) ? 14 : 0) - (o && o.glow ? 12 : 0) - (cur.motion ? 8 : 0) - (sid && Players.holding(sid) ? 4 : 0) });
}
let holds=[],balls=[],heldK=0;
function flushRigs(){const q=rigQueue;rigQueue=[];q.sort((a,b)=>a.k-b.k);for(const r of q)drawPlayer(r.cur,r.J,r.u,r.o);flushBalls()}
function flushBalls(){
 const list=balls,H=holds;balls=[];holds=[];heldK=0;
 for(const b of list){
  heldK=0;
  const cue=b.cue,h=cue&&H.find(x=>x.sid===cue.sid);
  if(h&&cue.w>0){let p=h[cue.hand];if(cue.transfer!=null&&h.glove.y>-50&&h.hand.y>-50)p=h.glove.clone().lerp(h.hand,cue.transfer);
   if(p&&p.y>-50){
    // Keep the simulated travel even in the first frame after release.
    // Blending the entire ball into a stationary hand used to stall short tosses.
    if(cue.origin)b.p.addScaledVector(vA.copy(p).sub(G(...cue.origin,vB)),cue.w);
    else b.p.lerp(p,cue.w);
    heldK=cue.w
   }}
  putBall(b.p,b.scale,b.trail);
 }
}
const jBlend = new Map();   // 도형 선수: 자세가 바뀌면 0.2초 동안 이어 붙인다
function drawPlayer(cur, J, u, o) {
  o = o || {}; u = u || {};
  const f = o.facing || 1, body = cur.body || {}, bw = body.w || 1, bh = body.h || 1;
  const wp = cur.wp, base = G(wp[0], wp[1] || 0, wp[2], vA.clone());
  // 선수가 보는 방향(등번호·VRM 몸 방향): 타자는 홈플레이트 쪽, 포수는 외야 쪽, 나머지는 홈 쪽. 달리는 선수는 정하지 않음
  let fwd = null; const runner = cur.pose === 'run' || /^(R|HR)/.test(cur.sid || ''), mv = cur.sid && !o.umpire ? moveOf(cur.sid, base) : null, lying = !!cur.lying;
  if (cur.pose === 'bat') fwd = new THREE.Vector3(wp[0] > 0 ? 1 : -1, 0, 0);
  else if (cur.face) { fwd = new THREE.Vector3(-cur.face[0], 0, cur.face[1]); if (fwd.lengthSq() < 1e-4) fwd = null; else fwd.normalize() }
  else if ((cur.mask || o.mask) && !(mv && mv.on)) fwd = new THREE.Vector3(0, 0, 1);
  else if (!runner) { fwd = new THREE.Vector3(wp[0], 0, -wp[2]); if (fwd.lengthSq() < 1e-4) fwd = null; else fwd.normalize() }
  if (mv && mv.fresh && runner && !fwd) { fwd=new THREE.Vector3(wp[0],0,18.4-wp[2]).normalize(); if(fwd.lengthSq()<.1)fwd.set(0,0,1) };   // 장면이 바뀐 첫 프레임: 달리는 방향을 아직 모른다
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
  const fieldAxis=(o.umpire || o.mitt || (!runner&&/^F|^CD/.test(cur.sid||'')))&&fwd;
  const P = fieldAxis ? (q, depth) => { const p=base.clone(); if(!q)return p; p.addScaledVector(new THREE.Vector3(fwd.z,0,-fwd.x), q[0]*S*bw); p.y+=q[1]*S*bh; if(depth)p.addScaledVector(fwd, -depth*.22); return p } : rAx && ahead ? (q, depth) => { const p = base.clone(); if (!q) return p; p.addScaledVector(rAx, q[0] * S * bw); p.y += q[1] * S * bh; if (depth) p.addScaledVector(rSd, depth); return p }
    : rAx ? (q, depth) => { const p = base.clone(); if (!q) return p; p.addScaledVector(rSd, q[0] * S * bw); p.y += q[1] * S * bh; if (depth) p.addScaledVector(rAx, -depth * 0.25); return p }
    : (q, depth) => { const p = base.clone(); if (!q) return p; p.addScaledVector(camR, q[0] * S * f * bw); p.y += q[1] * S * bh; if (depth) p.addScaledVector(camD, depth); return p };
  let hold = null; if (!runner && cur.pose !== 'bat' && !o.umpire) holds.push(hold = { base,sid:cur.sid,catchCue:o.catchCue?{...o.catchCue,target:o.catchCue.target?G(...o.catchCue.target):null}:null, glove: new THREE.Vector3(0, -99, 0), hand: new THREE.Vector3(0, -99, 0), throwing: !!cur.motion && cur.motion.name === 'throw' && cur.motion.t < 0 });
  if (runner && mv && !mv.on && !cur.motion && !lying && J.haT && cur.pose !== 'stand') J = { ...J, elT: [-0.15, 0.6], haT: [-0.16, 0.44], elG: [0.15, 0.6], haG: [0.16, 0.44] };   // 멈춘 주자는 팔을 내린다
  const pose = 'J' + f + (mv ? '#' + poseCut(mv, J) : '');
  let pm = null;   // 투수·타자: 게임의 3차원 관절(신장 1.85m 기준)을 선수 키에 맞춰 넘긴다
  if (cur.pm) { const Q = {};
    if(hold&&cur.pose==='pitch')hold.sid='@mound';
    const tracked=hologramActive()&&cur.who?window.N9Hologram?.livePose?.(cur.pose,cur.who,cur.pm.J,cur.pm.hand):null;
    for (const [k, p] of Object.entries(tracked||cur.pm.J)) { const g = cur.pm.map(p); Q[k] = G(g[0], g[1], g[2]).sub(base).multiplyScalar(bh).add(base) }
    pm = { J: Q, hand: cur.pm.hand, batter: !!cur.pm.batter, t: cur.pm.t, live:!!tracked, look: new THREE.Vector3(0, 0, cur.pm.face) } }
  { const L = pm && pm.J.anL, Rr = pm && pm.J.anR; blobShadow(L && Rr ? vB.set((L.x + Rr.x) / 2, base.y, (L.z + Rr.z) / 2) : base, 0.42 * bw) }   // 두 발 가운데
  const feet = mv && fwd ? { L: new THREE.Vector3(), R: new THREE.Vector3() } : null, lean = mv && !lying && !(cur.motion && /^(slide|dive)$/.test(cur.motion.name)) ? mv.lean : null;
  if (Players.status() === 'ready' && Players.tryRig({ feet, lean, jkey: pose, pm, J, u, o, P, camR, camD, base, fwd, dist: camera.position.distanceTo(base), scale: S * bh, who: cur.who, pose: cur.pose, key: cur.sid || cur.pose || (cur.mask || o.mask ? 'C' : ''), runner: !!rAx, runSid: runner, plate: plateTex, motion: cur.motion, hold })) { if (feet) keepFeet(mv, feet.L, feet.R, base, fwd, S * bh); return }
  drawShape(cur, J, u, o, { mv, lean, pose, P, base, fwd, f, bw, bh, plateTex, hold, pm });
}
function drawShape(cur, J, u, o, { mv, lean, pose, P, base, fwd, f, bw, bh, plateTex, hold, pm }) {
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
  if (pm?.live) {
    const q=pm.J,g=pm.hand==='L'?'R':'L',t=g==='L'?'R':'L';
    for(const [k,n] of [['hip','pel'],['neck','neck'],['head','head'],['hT','hip'+t],['hG','hip'+g],['knT','kn'+t],['knG','kn'+g],['ftT','an'+t],['ftG','an'+g],['shT','sh'+t],['shG','sh'+g],['elT','el'+t],['elG','el'+g],['haT','ha'+t],['haG','ha'+g]])K[k]=q[n]?.clone();
  } else if (M3) {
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
  if (hold && K.haG && K.haT) {
    const cue=hold.catchCue;
    if(cue?.target&&cue.reach&&K.shG&&K.elG){const v=cue.target.clone().sub(K.haG);
      if(v.length()>.24)v.setLength(.24);v.multiplyScalar(cue.reach);
      K.haG.add(v);K.elG.addScaledVector(v,.45);
    }
    hold.glove.copy(K.haG).addScaledVector(K.haG.clone().sub(K.elG).normalize(),.04*S);
    hold.hand.copy(K.haT);
  }
  const legs = [[K.hT, K.knB || K.knT, K.ftB || K.ftT], [K.hG, K.knF || K.knG, K.ftF || K.ftG]];
  const hip = K.hip;
  for (const [H, Kn, F] of legs) {
    if (!Kn || !F) continue;
    const M = Kn.clone().lerp(F, 0.45);
    seg(H, Kn, 0.105, pants); seg(Kn, M, 0.088, pants); seg(M, F, 0.072, sock);
    ball(Kn, 0.088 * S * 0.5 * bw, pants);
    if(o.mitt){const off=front.clone().multiplyScalar(.045);seg(Kn.clone().add(off),F.clone().add(off),.102,toon('#20252b'),.06);ball(Kn.clone().add(off),.057*S*bw,toon('#343b45'),.72);}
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
    if(o.mitt||o.umpire&&o.mask){const A=hip.clone().lerp(M,.17).addScaledVector(front,tw*.63),B=M.clone().addScaledVector(front,tw*.63);segInto(nextC(),A,B,tw*.91,tw*.28,toon('#252b34'),side);for(let i=1;i<4;i++){const q=A.clone().lerp(B,i/4);ball(q,tw*.82,toon('#343a43'),.13)}}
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
    else { arm(K.shG, K.elG, K.haG, !(pm?.live&&pm.batter) && !o.umpire && !/^(R|HR)/.test(cur.sid || '')); arm(K.shT, K.elT, K.haT, false) }   // 주자는 글러브를 끼지 않는다
    // 배트
    if(pm?.live&&pm.batter&&pm.J.batK&&pm.J.batT){
      const a=pm.J.batK,b=pm.J.batT,mid=a.clone().lerp(b,.40);seg(a,mid,.022,batM);seg(mid,b,.036,batM);
    } else if (J.bat != null && o.bat && J.ha) {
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
// Preserve spherical shading nearby, but a tiny far ball must not darken into
// the background when it occupies only one or two pixels of the HDR buffer.
const farBallMaterial = new THREE.MeshBasicMaterial({color:new THREE.Color(1.8,1.8,1.8),toneMapped:false,fog:false,transparent:false,opacity:1,depthWrite:true});
// 공: 2D와 같이 화면에서 최소 크기를 지킨다. 먼 공은 실제 크기로 그리면 1픽셀보다 작아 사라져 보인다.
// 땅에 묻히지 않게 반지름만큼 올리고, 글러브나 몸에 닿은 공이 가려지지 않게 카메라 쪽으로 조금 당겨 그린다(보이는 자리는 같다)
const BALL_PX = 1.05;
// Physical body/contact remains 36.6mm. A far ball must cover >1 CSS pixel
// rather than fading into a subpixel dot after tonemapping/upscaling. The
// positional center and actual ground collision stay at the regulation radius.
function n9VisualBallRadius(px){return Math.max(BALL_R*1.12,Math.min(.20,BALL_PX*px))}
function ball(p, scale, trail,cue) {
  if (!frameOpen || !(p && Number.isFinite(p[0] + p[1] + p[2])) || p[1] < -50) return;
  balls.push({p:G(p[0],p[1],p[2]),scale,trail,cue});
}
// One camera-facing strip over the last 43 ms of real trajectory samples.
// Reuse its vertices. Stop at a discontinuity, hand-off, cut or camera change.
let trailMesh=null;
const trailPoints=Array.from({length:7},()=>new THREE.Vector3());
function putTrail(head,pts,r){
  if(!pts?.length||calmMotion||heldK>0)return;
  const n=Math.min(pts.length,quality==='low'?3:6);
  trailPoints[0].copy(head);
  for(let i=1;i<=n;i++){
    const p=pts[i-1],v=G(p[0],Math.max(p[1],BALL_R),p[2],trailPoints[i]);
    if(!(v.distanceToSquared(trailPoints[i-1])<1.45))return;
  }
  if(trailPoints[n].distanceToSquared(head)<r*r*2.25)return;
  if(!trailMesh){
    const geo=new THREE.BufferGeometry(),idx=[];
    for(let k=0;k<12;k+=2)idx.push(k,k+1,k+2,k+2,k+1,k+3);
    geo.setIndex(idx);
    geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(42),3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color',new THREE.BufferAttribute(new Float32Array(56),4).setUsage(THREE.DynamicDrawUsage));
    trailMesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,fog:false}));
    trailMesh.frustumCulled=false;scene.add(trailMesh);
  }
  const geo=trailMesh.geometry,{position,color}=geo.attributes;
  for(let i=0;i<=n;i++){
    const p=trailPoints[i],fade=1-i/n;
    vX.subVectors(trailPoints[Math.min(n,i+1)],trailPoints[Math.max(0,i-1)]);
    vY.subVectors(camera.position,p);
    vZ.crossVectors(vY,vX).normalize().multiplyScalar(r*(.08+.5*fade));
    for(let j=0;j<2;j++){
      const k=2*i+j,s=j?1:-1;
      position.setXYZ(k,p.x+s*vZ.x,p.y+s*vZ.y,p.z+s*vZ.z);
      color.setXYZW(k,.86,.94,1,.31*fade*fade);
    }
  }
  geo.setDrawRange(0,n*6);position.needsUpdate=color.needsUpdate=true;trailMesh.visible=true;
}
function putBall(pos, scale, trail) {
  let m = ballPool[ballUsed];
  if (!m) { const g = new THREE.SphereGeometry(1, 16, 12); m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.42, transparent:false,opacity:1,depthWrite:true,fog:false })); m.castShadow = true; m.userData.nearMat=m.material; const e = new THREE.Mesh(g, ballEdge); m.add(e); m.userData.edge = e; scene.add(m); ballPool[ballUsed] = m }
  ballUsed++;
  m.position.copy(pos); if (ballUsed === 1) { lastBall.copy(m.position); lastBallAt = 1 }
  const d = Math.max(0.3, camera.position.distanceTo(m.position)), px = d * 2 * Math.tan(camera.fov * D2R / 2) / (lastH || 800);   // 화면 1픽셀에 해당하는 길이(m)
  const hr = hrFlight || (cineCam.on && cineCam.k === "hr");
  const renderPx=px/Math.min(1,lastD||1);
  const trackingR=Math.min(.255,renderPx*1.58);
  const freeR = hr ? Math.max(BALL_R*1.12,trackingR) : Math.max(n9VisualBallRadius(renderPx),trail?trackingR:0);
  // Keep a thin, dark seam around the bright center in long field shots.
  const r=THREE.MathUtils.lerp(freeR,BALL_R,heldK);
  m.material=r/renderPx<3.1&&heldK<.55?farBallMaterial:m.userData.nearMat;
  if(m.material===m.userData.nearMat)m.material.emissiveIntensity=hr?.68:.58;
  m.position.y = Math.max(m.position.y, BALL_R);
  blobShadow(vA.set(m.position.x, 0, m.position.z), Math.max(r*.85,.04));
  m.scale.setScalar(r);
  m.userData.edge.scale.setScalar(1+Math.min(.23,.52*renderPx/r));
  m.userData.edge.visible=heldK<.55&&r/px>.9;m.visible=true;
  if(trail)putTrail(m.position,trail,r);
}

// ---------- 카메라 충돌 ----------
// 구장 구조물의 삼각형을 4m 칸에 나눠 담아 두고, 카메라가 벽·관중석·간판 속에 들어가거나 볼 곳을 가리면 가까운 빈자리로 옮긴다.
// 지붕은 카메라가 위로 나가면 숨기므로 빼고, 아주 작은 면(0.2㎡ 미만)과 가는 기둥·난간은 지나쳐도 되게 둔다
const CELL = 4; let camGrid = null, camFix = null; const playersAt = [];
function blockers(root) {
  const cells = new Map(), T = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isMesh || o.name === 'copies' || o.material.transparent || o.renderOrder < -8 || o.parent.name === 'indoor-roof' || /Cylinder|Tube/.test(o.geometry.type)) return; const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count;
    for (let e = 0; e < (o.isInstancedMesh ? o.count : 1); e++) for (let i = 0; i < n; i += 3) {
      if (o.isInstancedMesh) o.getMatrixAt(e, tmpM), tmpM.premultiply(o.matrixWorld); else tmpM.copy(o.matrixWorld);
      a.fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(tmpM); b.fromBufferAttribute(P, I ? I.getX(i + 1) : i + 1).applyMatrix4(tmpM); c.fromBufferAttribute(P, I ? I.getX(i + 2) : i + 2).applyMatrix4(tmpM);
      if (vX.subVectors(b, a).cross(vY.subVectors(c, a)).lengthSq() < (o.name === 'forms' ? 0.02 : 0.16) || Math.max(a.y, b.y, c.y) < 0.6) continue;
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
    const e=calmMotion?0:u*u*(3-2*u),a=-.55+.18*e,r=6.2-.78*e;
    G(Math.sin(a) * r, 1.95, 18.4 - Math.cos(a) * r, P); G(0, 1.72, 18.4, T); fov = 30;
  } else { cineCam.on = false; return }
  { const q = clearCamera([-P.x, P.y, P.z], [-T.x, T.y, T.z], 'cine' + c.k); G(q[0], q[1], q[2], P) }
  if (!cineCam.on || cineCam.k !== c.k) { cineCam.p.copy(P); cineCam.t.copy(T); cineCam.on = true; cineCam.k = c.k }
  else { cineCam.p.lerp(P, 1 - Math.exp(-dt * 4)); cineCam.t.lerp(T, 1 - Math.exp(-dt * 9)) }
  camera.position.copy(cineCam.p); camera.up.set(0, 1, 0); camera.lookAt(cineCam.t);
  camera.fov = fov; camera.clearViewOffset(); camera.updateProjectionMatrix();
}

// ---------- 프레임 ----------
let lastW = 0, lastH = 0, lastD = 0,frameStartMs=0;
// 구장의 움직이는 그림(베이스 점등·흐르는 숫자·펜스 번쩍임): 2D와 같은 도형을 매 프레임 받아 띄운다
let liveMesh = null; const liveTint = new Map();
function drawLive(fx) {
  const on = !!(fx && fx.room && fx.room.live); if (liveMesh) liveMesh.visible = on; if (!on) return;
  if (!liveMesh) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18000), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(24000), 4).setUsage(THREE.DynamicDrawUsage)); liveMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false, toneMapped: false })); liveMesh.frustumCulled = false; liveMesh.renderOrder = -0.9; scene.add(liveMesh) }
  let P = liveMesh.geometry.attributes.position, C = liveMesh.geometry.attributes.color, n = 0; const key = renderer.toneMappingExposure;
  const put = (v, c, a) => { P.array[n * 3] = -v[0]; P.array[n * 3 + 1] = v[1]; P.array[n * 3 + 2] = v[2]; C.array[n * 4] = c.r; C.array[n * 4 + 1] = c.g; C.array[n * 4 + 2] = c.b; C.array[n * 4 + 3] = a; n++ };
  fx.room.live({ poly(p, col, a = 1) { let c = liveTint.get(col + key); if (!c) liveTint.set(col + key, c = cssColor(col, key, 0)[0]);
    if ((n + p.length * 3) * 3 > P.array.length) { const g = liveMesh.geometry, grow = (o, k) => { const b = new Float32Array(o.array.length * 2); b.set(o.array); return new THREE.BufferAttribute(b, k).setUsage(THREE.DynamicDrawUsage) }; P = grow(P, 3); C = grow(C, 4); g.dispose(); g.setAttribute('position', P); g.setAttribute('color', C) }
    for (let i = 1; i < p.length - 1; i++) { put(p[0], c, a); put(p[i], c, a); put(p[i + 1], c, a) } } }, fx);
  for (const [o, k] of [[P, 3], [C, 4]]) { o.clearUpdateRanges(); o.addUpdateRange(0, n * k); o.needsUpdate = true } liveMesh.geometry.setDrawRange(0, n);
}
function begin(s) {
  if (!renderer) return;
  frameStartMs=performance.now();
  if (glCanvas.style.display === 'none') { glCanvas.style.display = 'block'; paceT = 0 }
  const q=graphicsQuality(); Players.setQuality(q);
  if(q!==quality){for(const v of keptSets.values())for(const t of new Set([v.map,v.normalMap,v.roughnessMap])){if(t){t.kept=false;t.dispose()}}keptSets.clear();quality=q;resetRefresh();stadiumKey='';step=0;paceN=0;paceT=0;paceSum=0;lastD=0}
  configureRefresh(!LITE&&(q==='high'||(window.N9Graphics?.().fps||60)===120),(window.N9Graphics?.().fps||60));fieldMotion=!!s.fieldCamera;hrFlight=!!s.hrFlight;
  const { W, H, cam } = s, DPR = renderDpr(s);
  const shadowOn=!hologramActive()&&!LITE&&quality!=='low';
  renderer.shadowMap.enabled=shadowOn;sunLight.castShadow=shadowOn;
  if (W !== lastW || H !== lastH || DPR !== lastD) { renderer.setPixelRatio(DPR); renderer.setSize(W, H, false); if (composer) { composer.setPixelRatio(DPR); composer.setSize(W, H) } lastW = W; lastH = H; lastD = DPR }
  clock = Number.isFinite(s.now) ? s.now : performance.now() / 1000; Players.setClock(clock);
  const pk = s.park || {};
  if (pk.key !== stadiumKey) { stadiumKey = pk.key; dayNow = +s.day || 0; buildStadium(pk) }
  moveSun(s.day); if (s.board) drawBoard(s.board); drawLive(s.fx);
  // Shadow maps are independent of the main camera and expensive to regenerate.
  // Use 30 Hz moving shadows in the optimized pipeline, immediately refreshing on rebuild.
  renderer.shadowMap.autoUpdate=!fastRefresh;
  if(shadowOn&&(!fastRefresh||!Number.isFinite(lastShadow)||clock<lastShadow||clock-lastShadow>=1/30-1e-5)){renderer.shadowMap.needsUpdate=true;lastShadow=clock;shadowUpdates++}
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
  const atPlate = !s.cine && !s.fieldCamera && cam.p[2] < 0 && cam.p[1] < 2 && cam.f[2] > .99;
  if (batterEye) batterEye.visible = atPlate;
  if (iceMirror) iceMirror(atPlate && cam.p[2] === -2.6);
  camera.updateMatrixWorld(true);updateFanLods();viewProj.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);playerFrustum.setFromProjectionMatrix(viewProj);culledRigs=0;
  frameOpen = true; rigQueue = []; holds = []; balls = []; rigUsed = 0; ballUsed = 0; playersAt.length = 0; if (blob) blob.count = 0; Players.beginFrame();
}
function end() {
  if (!frameOpen) return;
  if(trailMesh)trailMesh.visible=false;
  flushRigs();
  frameOpen = false;
  for (let i = rigUsed; i < rigPool.length; i++) rigPool[i].grp.visible = false;
  for (let i = ballUsed; i < ballPool.length; i++) ballPool[i].visible = false;
  if (!ballUsed) lastBallAt = 0;   // 이번 프레임에 공이 없으면 시네마틱은 홈을 본다
  Players.endFrame();
  if (LITE) { liteFlush(); if(quality==='normal'&&(window.N9Graphics?.().fps||60)>30)pace() } else pcFlush();
  if (composer) { const f = finishPass.uniforms; f.px.value.set(1 / (lastW * lastD || 1), 1 / (lastH * lastD || 1)); f.frame.value = calmMotion ? 0 : Math.floor(performance.now() / 1000 * 24) % 997; f.look.value = flatLook ? 0.5 : 1; beamPass.enabled = quality!=='low' && beamU.count.value > 0; bloomPass.enabled=quality!=='low' }
  try { const started=performance.now(),q=perfBegin();renderer.info.reset();try{if(hologramActive())renderHologram(renderer,scene,camera,{sky:skyMesh,stadium,field:fieldGroup,balls:ballPool,trail:trailMesh});else if (composer) composer.render(); else renderer.render(scene, camera)}finally{lastSceneMs=performance.now()-started;perfEnd(q,performance.now()-frameStartMs)}return true } catch (e) { console.error('[3D] 렌더 실패, 2D로 돌아갑니다', e); E.failed = true; hide(); announce(); return false }
}
function hide() { frameOpen = false; rigQueue = []; if (glCanvas) glCanvas.style.display = 'none' }

E.on = wanted();
ensureReady();
if(HOLOGRAM){const bridge=document.createElement('script');bridge.src=new URL('/Bb/assets/hologram-bridge.js',location.origin).href;document.head.append(bridge);}

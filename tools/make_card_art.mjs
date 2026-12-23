// 스페셜 카드 그림을 게임 속 선수 모델로 만든다. 선수 사진과 구단 로고는 쓰지 않는다.
// 사용: node tools/make_card_art.mjs [배너ID ...]   (없으면 전부)
// 필요: signature-sports에서 npm install(playwright-core), 설치된 Chrome. 글꼴은 Google Fonts에서 받는다.
// 선수는 3D판의 공용 모델(engine), 유니폼 색은 폼 스튜디오(studio/forms), 카드 틀·특성 배지는 카드 스튜디오(studio/card-render.js)의 코드를 그대로 쓴다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const { chromium } = createRequire(path.join(ROOT, 'signature-sports/package.json'))('playwright-core');
const json = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json' };
const HOOK = 'requestAnimationFrame(refTick);';

const server = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (p === '/figure.html') { r.writeHead(200, { 'content-type': TYPES['.html'] }); return r.end(FIGURE); }
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  if (p !== '/studio/forms/index.html') return fs.createReadStream(f).pipe(r);
  const html = fs.readFileSync(f, 'utf8'); if (!html.includes(HOOK)) throw Error('폼 스튜디오에서 연결할 자리를 찾지 못했다');
  r.end(html.replace(HOOK, `${HOOK}globalThis.__ev=s=>eval(s);`));   // 화면 안쪽 함수를 이 도구에서만 쓴다
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });

// 3D 선수만 투명 배경에 그리는 화면. engine/pc-players.js를 게임과 같은 방법으로 부른다
const FIGURE = `<!doctype html><meta charset="utf-8"><script type="module">
import * as THREE from '/engine/vendor/three.module.js';
import * as Players from '/engine/pc-players.js';
const N = 2000, r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
r.setSize(N, N); r.setClearColor(0, 0);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, 1, 0.1, 50), sun = new THREE.DirectionalLight(0xffffff, 2.0);
scene.add(new THREE.HemisphereLight(0xe8ecff, 0x5c5a60, 0.5), sun, sun.target);
Players.boot(scene);
window.ready = () => Players.status() === 'none' ? Promise.reject(Error('선수 모델을 불러오지 못했다')) : Players.status() === 'ready' && Players.motions().length;
const J = { shT: [-0.1, 0.8], shG: [0.1, 0.8], hip: [0, 0.5], neck: [0, 0.85], head: [0, 0.95] };
let n = 0;
window.draw = ({ a, kit, look, left, band }) => {
  if (!Players.motions().includes(a.motion)) throw Error('없는 동작: ' + a.motion);
  const yaw = left ? -a.yaw : a.yaw, at = new THREE.Vector3(Math.sin(yaw) * 7, 1.2, Math.cos(yaw) * 7), run = /^(run|slide)/.test(a.motion), bat = /^(bat|swing)/.test(a.motion);
  cam.position.copy(at); cam.lookAt(0, 1, 0); cam.updateMatrixWorld(); sun.position.set(at.x - at.z * 0.45, 5, at.z + at.x * 0.45);
  Players.beginFrame();
  const ok = Players.tryRig({ J, u: kit, o: { look, facing: left ? -1 : 1 }, P: (q) => new THREE.Vector3((q ? q[0] : 0) * 1.85, (q ? q[1] : 0) * 1.85, 0), camR: new THREE.Vector3(1, 0, 0), camD: new THREE.Vector3(0, 1.2, 0).sub(at).normalize(), base: new THREE.Vector3(), fwd: new THREE.Vector3(0, 0, 1), dist: 6, scale: 1.85, who: { buildBand: band }, pose: bat || a.helmet ? 'bat' : 'pitch', key: 'card' + ++n, motion: { name: a.motion, seg: run ? 'loop' : 'rel', t: a.t, arm: a.arm, mirror: left, bat, glove: !run && !bat } });
  Players.endFrame(); if (!ok) throw Error('선수를 그리지 못했다');
  r.render(scene, cam); return r.domElement.toDataURL('image/png');
};
</script>`;

// 폼 스튜디오 화면 안에서 실행: 게임과 같은 유니폼 색·피부색·손잡이·체형을 찾는다
function lookOf(name, a) {
  const c = CARDS.find((x) => x.spKey === name && x.t === (a.type || x.t)); if (!c) throw Error('폼 스튜디오에 카드가 없다: ' + name);
  pick(c);
  const k = { ...standardKit(a.kit, a.kit, 'home') }, tint = (l) => l.find((v) => v && !/^#[ef]/i.test(v));
  if (a.side === 'color') { const t = tint([k.trim, k.cap]); if (t) k.jersey = t; }
  const p = n9SharedAppearance(name, c.team, null).palette;
  const warm = '#' + [1, 0.84, 0.7].map((m, i) => Math.round(parseInt(p.base.slice(1 + i * 2, 3 + i * 2), 16) * m).toString(16).padStart(2, '0')).join('');   // 크게 그리면 피부가 하얗게 떠서 조금 진하게
  return { kit: k, look: { skin: warm, hair: p.hair }, left: a.hand ? a.hand === 'L' : hand() === 'L', band: c.buildBand, color: tint([k.cap, k.jersey, k.trim]) || '#22343a' };
}
// 카드 스튜디오 화면 안에서 실행: 틀·숫자·배지·명판을 그린다
async function drawCard({ c, a, fig, pos, old }) {
  const B = 240, badge = document.createElement('canvas'); badge.width = badge.height = B;
  const x = badge.getContext('2d'); x.beginPath(); x.arc(B / 2, B / 2, B / 2 - 8, 0, 7); x.fillStyle = fig.color; x.fill(); x.lineWidth = 9; x.strokeStyle = '#e2bd5c'; x.stroke();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `900 ${a.badge.length > 2 ? 78 : 92}px "Noto Sans KR"`; x.fillText(a.badge, B / 2, B / 2 + 6);
  const traits = [];
  for (const n of new Set(c.player.traits.map((v) => old[v] || v))) {   // 게임처럼 바뀐 이름으로, 겹치면 하나만
    const t = TRAIT(n); if (!t) throw Error('없는 특성: ' + n); traits.push({ name: n, unique: !!t.unique, img: await symImage(t.sym) }); }
  const cv = document.createElement('canvas');
  await CardRender.renderCard(cv, { design: a.design || 'base', ovr: c.ovr, pos, name: c.name.replace(/^'\d\d\s*/, ''), team: c.team, player: await loadUrl(fig.png), logo: badge, traits, adjust: { scale: a.zoom || 100, dx: a.dx || 0, dy: a.dy || 0 }, seed: 7 });
  return cv.toDataURL('image/jpeg', 0.86);
}

try {
  const art = json('Banner/art.json').cards, ids = process.argv.slice(2).length ? process.argv.slice(2) : json('Banner/index.json').banners.map((b) => b.id);
  const forms = await browser.newPage(), studio = await browser.newPage(), figure = await browser.newPage();
  const old = Function(`return ${fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/const N9_OLD_TRAIT=(\{[^}]*\})/)[1]}`)();
  await forms.goto(url + 'studio/forms/'); await studio.goto(url + 'studio/'); await figure.goto(url + 'figure.html');
  await figure.waitForFunction(() => globalThis.ready && ready(), null, { timeout: 90000 }); await figure.waitForLoadState('networkidle');
  for (const f of ['assets/pixface.js', 'assets/card-looks.js']) await forms.addScriptTag({ url: url + f });
  await forms.waitForFunction(() => globalThis.__ev && __ev('CARDS.length'));
  await studio.addStyleTag({ url: 'https://fonts.googleapis.com/css2?family=Bitter:wght@800;900&family=Noto+Sans+KR:wght@500;900&display=block' });
  await studio.waitForFunction(() => DATA.traits.length && Object.keys(HEX).length);
  for (const id of ids) {
    const spec = fs.existsSync(path.join(ROOT, `Banner/${id}/spec.json`)) ? json(`Banner/${id}/spec.json`) : null;
    for (const c of json(`Banner/${id}/banner.json`).cards.filter((v) => v.special && v.img)) {
      const a = art[c.name]; if (!a) throw Error('Banner/art.json에 설정이 없다: ' + c.name);
      const pos = c.pos_label || spec?.special.find((v) => v.name === c.name)?.pos_label || c.player.pos || c.player.role;
      const fig = await forms.evaluate(`__ev(${JSON.stringify(`(${lookOf})(${JSON.stringify(c.name)},${JSON.stringify(a)})`)})`);
      fig.png = await figure.evaluate((v) => draw(v), { a, ...fig, band: fig.band ?? c.player.buildBand });
      await studio.evaluate(([t]) => Promise.all(['900 54px "Noto Sans KR"', '500 34px "Noto Sans KR"', '900 100px Bitter'].map((f) => document.fonts.load(f, t))), [c.name + c.team + a.badge + '0123456789']);
      const jpg = await studio.evaluate(drawCard, { c, a, fig, pos, old });
      fs.writeFileSync(path.join(ROOT, `Banner/${id}/${c.img}`), Buffer.from(jpg.split(',')[1], 'base64'));
      console.log(`Banner/${id}/${c.img} · ${c.name}`);
    }
  }
} finally { await browser.close(); server.close(); }

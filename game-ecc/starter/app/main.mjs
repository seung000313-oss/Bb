import { createMatch, goals, winnerOf, turnOf, shootTurn, saveTurn, peekCpuKick } from '../core/match.mjs';
import { flightTime } from '../core/physics.mjs';
import { applyResult } from '../core/save.mjs';
import { GAME_NAME } from './config.mjs';
import { load, store } from './store.mjs';
import { createRenderer } from './render.mjs';
import { setSound, sfx, unlock } from './audio.mjs';

const $ = (id) => document.getElementById(id);
const json = (p) => fetch(p).then((r) => { if (!r.ok) throw Error(`${p} ${r.status}`); return r.json(); });
const [balance, opponents] = await Promise.all([json('data/balance.json'), json('data/opponents.json')]);
const data = { balance, opponents }, F = balance.feel;
const limits = { opponents: opponents.length, maxRounds: balance.rules.maxRounds };
const view = createRenderer($('stage'), balance);
const query = new URLSearchParams(location.search);
const pace = Math.min(8, Math.max(1, Number(query.get('pace')) || 1)); // 자동 검사용 배속
const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;

let save = load(limits), match = null, turn = null;
let time = 0, last = 0;
setSound(save.settings.sound);

// 화면 단계는 이 함수로만 바꾼다. 단계마다 받을 입력이 하나라서 버튼이 겹치지 않는다.
function phase(name, hint = '') { document.body.dataset.phase = name; $('hint').textContent = hint; $('gauge').hidden = name !== 'gauge'; }
const now = () => document.body.dataset.phase;
const persist = (m = match) => { if (!store({ ...save, match: m }, limits)) $('hint').textContent = '이 기기에 저장할 수 없습니다. 창을 닫으면 기록이 사라집니다.'; };

// 화면이 바뀐 직후의 누름은 받지 않는다. 연타의 두 번째 누름이 다음 화면의 선택이 되지 않게 한다.
let quiet = 0;
const hold = () => { quiet = performance.now() + 280 / pace; };
const early = () => performance.now() < quiet;

function panel(title, text, buttons) {
  hold();
  const el = $('panel'), list = document.createElement('div');
  const h = document.createElement('h1'), p = document.createElement('p');
  h.textContent = title; p.textContent = text; list.className = 'list';
  for (const b of buttons) {
    const x = document.createElement('button'), n = document.createElement('span');
    n.textContent = b.label; x.append(n);
    if (b.note) { const s = document.createElement('small'); s.textContent = b.note; x.append(s); }
    if (b.main) x.className = 'main';
    x.disabled = !!b.off; x.dataset.act = b.id;
    x.onclick = () => { if (early()) return; unlock(); sfx('tap'); b.run(); };
    list.append(x);
  }
  el.replaceChildren(h, p, list); el.hidden = false; el.scrollTop = 0;
}

function title() {
  phase('title'); $('hud').hidden = true; turn = null; match = null;
  const go = save.match;
  panel(GAME_NAME, `${save.wins}승 ${save.losses}패 · 최고 ${save.best}연승`, [
    ...(go ? [{ id: 'resume', main: true, label: `이어서 하기 · ${opponents[go.opp].name}`, run: () => start(go) }] : []),
    ...opponents.map((o, i) => ({
      id: `opp${i}`, label: o.name, off: i > save.unlocked, main: !go && i === save.unlocked,
      note: i > save.unlocked ? '잠김' : `상대 ${i + 1}`,
      run: () => start(createMatch({ seed: Number(query.get('seed')) || crypto.getRandomValues(new Uint32Array(1))[0], opp: i })),
    })),
    { id: 'settings', label: '설정', run: settings },
  ]);
}

function settings() {
  const flip = (k) => () => { save.settings[k] = !save.settings[k]; setSound(save.settings.sound); unlock(); persistKeep(); settings(); };
  panel('설정', '바꾸면 바로 저장됩니다.', [
    { id: 'sound', label: '소리', note: save.settings.sound ? '켜짐' : '꺼짐', run: flip('sound') },
    { id: 'calm', label: '화면 흔들림', note: save.settings.calm ? '꺼짐' : '켜짐', run: flip('calm') },
    { id: 'back', main: true, label: '돌아가기', run: title },
  ]);
}
const persistKeep = () => store(save, limits); // 진행 중인 경기(save.match)를 그대로 둔다

function start(m) {
  match = m; save.match = m; $('panel').hidden = true; $('hud').hidden = false;
  $('oppName').textContent = opponents[m.opp].name;
  const [lo, hi] = balance.kick.sweet;
  $('sweet').style.cssText = `left:${lo * 100}%;width:${(hi - lo) * 100}%`;
  persist(); nextTurn();
}

function hud() {
  $('score').textContent = `${goals(match.me)} : ${goals(match.cpu)}`;
  for (const [id, log] of [['meDots', match.me], ['cpuDots', match.cpu]]) {
    const R = balance.rules.rounds, from = Math.max(0, log.length - R);
    $(id).replaceChildren(...Array.from({ length: R }, (_, i) => {
      const d = document.createElement('i'), o = log[from + i];
      if (o) d.className = o === 'goal' ? 'goal' : 'no';
      return d;
    }));
  }
}

function nextTurn() {
  hud(); $('call').className = '';
  const w = winnerOf(match, balance.rules);
  if (w) return finish(w);
  if (turnOf(match) === 'me') {
    turn = { mine: false, aim: { x: 0, y: 1.2 }, t: 0 };
    hold(); phase('aim', '골대에서 노릴 곳을 누르세요');
  } else {
    const kick = peekCpuKick(match, data);
    turn = { mine: true, wait: F.runup, kickNext: kick, t: 0, tEnd: flightTime(kick, balance) };
    phase('ready', '공이 오는 곳을 눌러 막으세요');
  }
}

// 결과가 정해진 순간 저장한다. 화면에 보이기 전에 나갔다 와도 무를 수 없다.
function settle(result) { turn.result = result; persist(result.state); }

function press(point) {
  if (early()) return;
  unlock();
  if (now() === 'aim') { if (point) turn.aim = clampAim(point); turn.g = 0; hold(); phase('gauge', '초록 칸에서 한 번 더 누르세요'); sfx('tap'); return; }
  if (now() === 'gauge') {
    const r = shootTurn(match, { ...turn.aim, gauge: gaugeValue() }, data);
    turn = { mine: false, kick: r.kick, dive: r.dive, t: 0, tEnd: flightTime(r.kick, balance) };
    settle(r); phase('fly'); sfx('kick'); return;
  }
  if (now() === 'defend' && !turn.result && turn.t < turn.tEnd) { turn.dive = { ...clampAim(point ?? turn.aim ?? { x: 0, y: 1 }), t: turn.t }; settle(saveTurn(match, turn.dive, data)); }
}
// 공이 날아오는 것을 보고 나가면 막지 않은 것으로 정한다
addEventListener('pagehide', () => { if (turn && now() === 'defend' && !turn.result) settle(saveTurn(match, null, data)); });
const clampAim = (p) => ({ x: Math.min(4, Math.max(-4, p.x)), y: Math.min(2.8, Math.max(0.15, p.y)) });
const gaugeValue = () => { const g = turn.g % 2; return g < 1 ? g : 2 - g; };

function land() {
  if (!turn.result) settle(saveTurn(match, null, data));
  const o = turn.result.outcome;
  turn.outcome = o; match = turn.result.state; save.match = match;
  hud();
  $('call').textContent = { goal: '골!', save: '선방!', post: '골대!', miss: '빗나감' }[o];
  $('call').className = 'on'; sfx(o);
}

function finish(w) {
  save = applyResult({ ...save, match }, w, limits); match = null; turn = null; persistKeep();
  phase('result');
  panel(w === 'me' ? '승리' : w === 'cpu' ? '패배' : '무승부', `${$('score').textContent} · 지금 ${save.streak}연승`, [
    { id: 'home', main: true, label: '계속', run: title },
  ]);
}

function frame(ms) {
  // 시계는 여기 하나뿐이다. 멈췄다 돌아와도 0.05초만 흐른다.
  const dt = Math.min(0.05, Math.max(0, (ms - last) / 1000)) * pace; last = ms; time += dt;
  if (turn) {
    if (now() === 'gauge') { turn.g += dt * F.gaugeSpeed; $('needle').style.left = `${gaugeValue() * 100}%`; }
    if (now() === 'ready' && (turn.wait -= dt) <= 0) { turn.kick = turn.kickNext; phase('defend', '지금 막으세요'); sfx('kick'); }
    if (turn.kick) {
      const flying = turn.t < turn.tEnd;
      turn.t += dt * (flying ? F.timeScale : 1);
      if (flying && turn.t >= turn.tEnd) { turn.t = turn.tEnd; land(); }
      else if (!flying && turn.t > turn.tEnd + F.afterKick) nextTurn();
    }
  }
  view.draw({
    time, color: opponents[(match ?? save.match)?.opp ?? save.unlocked].color, calm: save.settings.calm || reduced,
    ...(turn ? { kick: turn.kick, dive: turn.dive, t: turn.t, tEnd: turn.tEnd, outcome: turn.outcome, mine: turn.mine, aim: now() === 'aim' || now() === 'gauge' ? turn.aim : turn.mine && turn.kick && !turn.dive ? turn.aim : null } : {}),
  });
  requestAnimationFrame(frame);
}

$('stage').addEventListener('pointerdown', (e) => { if (e.isPrimary && e.button === 0) press(view.toGoal(e.clientX, e.clientY)); });
addEventListener('keydown', (e) => {
  if (!turn || e.repeat && e.code === 'Space') return;
  const d = { ArrowLeft: [-0.3, 0], ArrowRight: [0.3, 0], ArrowUp: [0, 0.2], ArrowDown: [0, -0.2] }[e.code];
  if (d && ['aim', 'ready', 'defend'].includes(now())) { const a = turn.aim ?? { x: 0, y: 1 }; turn.aim = clampAim({ x: a.x + d[0], y: a.y + d[1] }); e.preventDefault(); }
  if (e.code === 'Space') { e.preventDefault(); press(null); }
});

title();
requestAnimationFrame((ms) => { last = ms; frame(ms); });
// 서비스 워커는 빌드본에서만 켠다. 개발 중에 옛 파일이 남지 않는다.
if (document.documentElement.dataset.build && 'serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  const reg = await navigator.serviceWorker.register('sw.js');
  // 새 버전은 첫 화면에서만 바꾼다. 경기 중에 파일이 섞이지 않는다.
  setInterval(() => { if (reg.waiting && now() === 'title') reg.waiting.postMessage('activate'); }, 1000);
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); });
}

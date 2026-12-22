// 승부처 진행: 공격권을 차례로 열고, 끝난 결과를 넘기고, 다음을 연다. 시계는 frame 하나뿐이다.
import { createPlay, DT, step } from '../../core/five/play.mjs';
import { diffOf, makePlay, sideOf, verdict } from '../../core/five/clutch.mjs';
import { ambience, muteFor, sfx } from '../audio.mjs';
import { BAND, HAIR, SKIN } from '../face.mjs';
import { farHex } from '../ui.mjs';
import { createCamera } from './camera.mjs';
import { createInput } from './input.mjs';
import { kitOf } from './people.mjs';
import { createScene } from './scene.mjs';

const $ = (id) => document.getElementById(id);
export const GRADE = { perfect: '완벽한 타이밍', good: '좋은 타이밍', ok: '조금', bad: '많이' };
/** 결과의 이유를 한 줄로 만든다. 숫자는 판정에 쓴 값이다. */
export function reasonOf(o) {
  if (!o) return '';
  if (o.kind === 'strip') return '수비 손에 공이 걸렸다. 더 떨어져서 제쳐라'; if (o.kind === 'intercept') return '패스 길에 수비가 있었다'; if (o.kind === 'clock') return '시간이 끝났다'; if (o.kind === 'steal') return '공을 빼앗았다';
  const g = GRADE[o.grade] + (o.grade === 'ok' || o.grade === 'bad' ? (o.early ? ' 빨랐다' : ' 늦었다') : '');
  return `${g} · 수비 ${o.gap > 5 ? '없음' : `${o.gap.toFixed(1)}m`} · 확률 ${Math.round(o.p * 100)}%`;
}
const short = (t) => (t.name.length > 3 && innerWidth < 480 ? t.id : t.name); // 점수판에는 긴 이름 대신 약칭
const CALL = { off: { make: ['성공', 'good'], miss: ['빗나갔다', 'bad'], block: ['막혔다', 'bad'], strip: ['뺏겼다', 'bad'], intercept: ['끊겼다', 'bad'], clock: ['시간 끝', 'bad'] }, def: { make: ['실점', 'bad'], miss: ['막아 냈다', 'good'], block: ['블록!', 'good'], steal: ['가로챘다', 'good'], clock: ['시간 끝', 'good'], strip: ['뺏었다', 'good'], intercept: ['끊었다', 'good'] } };

export function createCourt({ data, pace }) {
  const cv = $('stage'), g = cv.getContext('2d', { alpha: false }), pad = $('pad'), cam = createCamera(), T = data.tuning, input = createInput(cv, pad, tap);
  let run = null, scene = null, dpr = 1, last = 0, acc = 0, raf = 0, slow = 1, hintT = 0;
  const frames = []; // 최근 프레임 시간(검사용)

  function resize() {
    const w = innerWidth, h = innerHeight; dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const wide = w > h; cam.fit(w, h, wide ? 58 : 104, wide ? 14 : Math.min(190, h * 0.23)); scene?.arena.buildStands(w, h, dpr);
  }
  function kits(us, them) {
    const a = us.kit[0]; let b = them.kit[0], bt = them.kit[1]; if (farHex(a, b) < 130) { b = farHex(a, '#f4f5f7') > 130 ? '#f4f5f7' : '#20262e'; bt = them.kit[0]; }
    const skin = (p) => SKIN[1 + ((p.name.length * 7 + (p.no || 0)) % 3)]; const make = (p, c, t) => kitOf(c, t, p.look ? SKIN[p.look.skin] : skin(p), p.look, BAND, HAIR), memo = new Map();
    return (s) => (p) => { if (!memo.has(p)) memo.set(p, (s.side === 'off') === (p.team === 0) ? make(p, a, us.kit[1]) : make(p, b, bt)); return memo.get(p); };
  }
  /** o: { game, squad, us, them, base, taught, settings, commit(out) → 다음 game, done(game), exit() } */
  function open(o) {
    run = { ...o, state: 'intro', s: null, wait: 0, kits: kits(o.us, o.them), teach: !o.taught }; scene = createScene(cam, T.court, o.us.kit[0]);
    document.body.classList.toggle('left', !!o.settings.left); $('court').hidden = false; $('usName').textContent = short(o.us); $('themName').textContent = short(o.them); $('usName').style.setProperty('--c', o.us.kit[0]); $('themName').style.setProperty('--c', farHex(o.us.kit[0], o.them.kit[0]) < 130 ? '#f4f5f7' : o.them.kit[0]);
    resize(); next(); last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); ambience(0.05);
  }
  function close() { cancelAnimationFrame(raf); raf = 0; run = null; scene = null; input.live = false; $('court').hidden = true; $('pause').hidden = true; ambience(0); }
  function next() {
    const r = run, s = r.s = makePlay(r.game, r.squad, data); r.state = 'intro'; r.wait = 0; acc = 0; slow = 1; r.shown = false; input.clear(); input.st.touched = false; input.live = true; scene.reset(s, { kits: r.kits(s) }); scene.draw(g, s, 0, { calm: true });
    document.body.dataset.phase = 'court'; document.body.dataset.play = s.side; hud();
    const off = s.side === 'off'; pad.querySelector('[data-pad=a]').textContent = off ? '슛' : '점프'; pad.querySelector('[data-pad=b]').textContent = off ? '제치기' : '뺏기';
    const n = r.game.log.length, P = T.play; $('sceneNo').textContent = n >= P.possessions ? '연장' : `${off ? '공격' : '수비'} ${Math.floor(n / 2) + 1} / ${P.possessions / 2}`; if (r.who) $('sceneNo').textContent += ` · ${r.who}`; $('sceneName').textContent = s.scene.label; $('sceneText').textContent = s.scene.text; $('banner').hidden = false; $('call').hidden = true;
    hint(!r.teach ? '' : off ? '끌어서 이동, 슛은 눌렀다가 초록에서 떼기' : '앞을 막아서고, 공이 올라가면 점프');
  }
  const hint = (t) => { $('hint').textContent = t; hintT = 0; };
  function hud() {
    const r = run, log = r.game.log, f = (side) => log.filter((x) => x.side === side).reduce((v, x) => v + x.pts, 0), P = T.play;
    $('usScore').textContent = r.base + Math.max(0, r.game.diff) + f('off'); $('themScore').textContent = r.base + Math.max(0, -r.game.diff) + f('def');
    // 연장에서는 이번 연장의 두 번만 보여 준다
    const n = log.length, over = n >= P.possessions && !(n === P.possessions && r.state === 'after'), from = over ? P.possessions + Math.floor((n - P.possessions - (r.state === 'after' ? 1 : 0)) / P.overtime) * P.overtime : 0;
    $('pips').replaceChildren(...Array.from({ length: over ? P.overtime : P.possessions }, (_, k) => { const i = from + k, e = document.createElement('i'), x = log[i]; e.className = `${i % 2 ? 'def' : 'off'} ${x ? ((x.pts > 0) === (x.side === 'off') ? 'good' : 'bad') : i === log.length ? 'now' : ''}`; return e; }));
    $('clock').textContent = r.s ? Math.ceil(r.s.clock) : '';
  }
  function tap(x, y) {
    const r = run; if (!r || r.state !== 'play' || r.s.side !== 'off') return; let best = null, bd = 54;
    for (const t of scene.targets(r.s)) { const d = Math.min(Math.hypot(t.x - x, t.y - y), Math.hypot(t.bx - x, t.by - y)); if (d < bd) { bd = d; best = t; } }
    if (best) input.st.pass = best.i;
  }
  let bounce = false;
  function events(s, calm) {
    for (const e of s.events) {
      scene.on(e.type, s, calm); const ours = s.side === 'off';
      if (e.type === 'cross') sfx('cross'); else if (e.type === 'ankle') { if (ours) flash('제쳤다'); } else if (e.type === 'bite') { if (ours) flash('속았다'); } else if (e.type === 'pass') sfx('pass'); else if (e.type === 'catch') { sfx('catch'); } else if (e.type === 'gather') { sfx('squeak'); if (!ours && run.teach) hint('지금 점프'); }
      else if (e.type === 'release') { sfx(e.grade === 'perfect' && ours && s.shot.by === 0 ? 'perfect' : 'release'); const n = run.game.log.length; run.after = run.commit(s.result); if (!calm && n >= T.play.possessions - 2 && s.shot.made) slow = 0.6; } else if (e.type === 'end') ended(s);
    }
    if (s.phase === 'live' && s.holder === 0) { const up = Math.abs(Math.cos(s.t * 7.5)) < 0.16; if (up && !bounce) sfx('dribble'); bounce = up; }
  }
  function flash(t) { $('call').className = 'small'; $('call').textContent = t; $('call').hidden = false; run.flash = 0.7; }
  function ended(s) { // 슛은 손을 떠난 순간 이미 저장했다. 연출 중에 꺼도 이어지고, 결과를 보고 되돌릴 수 없다.
    const r = run, o = s.out, off = s.side === 'off', [t, c] = CALL[s.side][o.kind]; r.state = 'after'; input.live = false; slow = 1;
    sfx(o.kind === 'make' ? (off ? 'make' : 'foeMake') : o.kind === 'miss' ? (off ? 'miss' : 'stop') : o.kind === 'block' ? 'block' : o.kind === 'clock' ? 'buzzer' : off ? 'lost' : 'steal');
    r.game = r.after || r.commit(o); r.after = null; hud(); $('call').className = c; $('call').textContent = o.kind === 'make' ? (off ? `${o.pts}점!` : `${o.pts}점 실점`) : t; $('call').hidden = false; r.flash = 9; $('banner').hidden = true;
    hint(reasonOf(o)); r.wait = pace > 1 ? 0.4 : T.play.dead;
  }
  function frame(ms) {
    raf = requestAnimationFrame(frame); const r = run; if (!r) return;
    const real = last ? (ms - last) / 1000 : 0; last = ms; if (real > 0) { frames.push(real * 1000); if (frames.length > 600) frames.shift(); }
    if (r.paused) return;
    const dt = Math.min(0.05, Math.max(0, real)) * pace, s = r.s, calm = r.settings.calm;
    if (r.flash > 0 && r.state !== 'after' && (r.flash -= dt) <= 0) $('call').hidden = true;
    if (r.state === 'intro') { r.wait += dt; if (r.wait > 0.35 && (input.st.touched || (r.wait > 2.2 && !r.teach))) { r.state = 'play'; $('banner').hidden = true; } } // 첫 판은 손을 댈 때까지 기다린다
    if (r.state === 'play' || r.state === 'after') {
      acc = Math.min(acc + dt * slow, 0.25);
      while (acc >= DT && run === r) { acc -= DT; step(s, r.state === 'play' ? input.take(s.side) : {}); events(s, calm);  }
    }
    if (run !== r) return;
    $('clock').textContent = Math.ceil(s.clock); $('clock').classList.toggle('hot', s.clock < 3); document.body.dataset.play = r.state === 'after' ? 'after' : `${s.side}-${s.phase}`;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); scene.draw(g, s, r.state === 'intro' ? 0 : dt * slow, { calm, showMeter: true }); if (r.state === 'intro') s.events.length = 0; stick();
    if (r.state === 'after' && (r.wait -= dt) <= 0) { if (verdict(r.game, T.play)) { const { done, game } = r; close(); sfx(diffOf(game) > 0 ? 'win' : 'loss'); done(game); } else { r.teach = r.teach && r.game.log.length < 4; next(); } }
  }
  function stick() { const p = input.st.stick; if (!p || run.state === 'after') return; g.globalAlpha = 0.5; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(p.x, p.y, input.R, 0, 7); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(p.cx, p.cy, 19, 0, 7); g.fill(); g.globalAlpha = 1; }
  function pause(v) { if (!run) return; run.paused = v; input.live = !v && run.state !== 'after'; $('pause').hidden = !v; last = 0; muteFor(v); input.clear(); if (v) $('pauseGo').focus(); }
  $('pauseBtn').onclick = () => pause(true); $('pauseGo').onclick = () => pause(false); $('pauseOut').onclick = () => { muteFor(false); const { exit } = run; close(); exit(); };
  addEventListener('resize', () => { if (run) { resize(); if (run.s) { g.setTransform(dpr, 0, 0, dpr, 0, 0); scene.draw(g, run.s, 0, { calm: true, showMeter: true }); } } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (run) pause(true); else muteFor(true); } else if (!run) muteFor(false); });
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && run) pause(!run.paused); });
  return { open, close, frames, state: () => run, cam, sideOf, createPlay };
}

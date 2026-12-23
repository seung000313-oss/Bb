// 축구장 진행: 선수 키우기의 승부처, 일반 경기, 승부차기가 같은 고리를 쓴다.
import { DT, step, stepPen } from '../../core/eleven/match.mjs';
import { diffOf, makePlay, stepPlay, verdict } from '../../core/eleven/clutch.mjs';
import { commitPen, open as openGame, openPen, penScore, scoreOf, snap } from '../../core/eleven/game.mjs';
import { clamp, LEN } from '../../core/eleven/pitch.mjs';
import { sfx } from '../audio.mjs';
import { GRADE } from '../court/game.mjs';
import { dress } from '../play/kits.mjs';
import { createCamera } from './camera.mjs';
import { createScene } from './scene.mjs';

const NEXT = { corner: ['코너킥', '상대 코너킥'], throw: ['우리 스로인', '상대 스로인'], goalkick: ['골킥', '상대 골킥'], free: ['상대 오프사이드', '오프사이드'] };
/** 슛의 이유를 한 줄로 만든다. 숫자는 판정에 쓴 값이다. */
export function shotReason(o) {
  if (!o?.grade) return ''; const g = GRADE[o.grade] + (o.grade === 'ok' || o.grade === 'bad' ? (o.early ? ' 빨랐다' : ' 늦었다') : ''); return `${g}, 압박\u00a0${o.press > 0.6 ? '강함' : o.press > 0.2 ? '약함' : '없음'}, 골\u00a0확률\u00a0${Math.max(1, Math.round(o.xg * 100))}%`;
}
const WHY = { lost: '공을 뺏겼다', out: '공이 나갔다', offside: '받은 동료가 오프사이드였다', clock: '시간이 끝났다' }, DEF = { lost: '공을 되찾았다', out: '밖으로 몰아냈다', offside: '상대가 오프사이드였다', clock: '시간을 다 썼다', save: '골키퍼가 막았다', wide: '슛이 빗나갔다', block: '몸으로 막았다' };
const CALL = { off: { goal: ['골!', 'good'], wide: ['빗나갔다', 'bad'], save: ['막혔다', 'bad'], block: ['걸렸다', 'bad'], lost: ['뺏겼다', 'bad'], out: ['아웃', 'bad'], offside: ['오프사이드', 'bad'], clock: ['시간 끝', 'bad'] }, def: { goal: ['실점', 'bad'], wide: ['넘겼다', 'good'], save: ['선방', 'good'], block: ['막았다', 'good'], lost: ['뺏었다', 'good'], out: ['걷어 냈다', 'good'], offside: ['오프사이드', 'good'], clock: ['버텼다', 'good'] } };

export function createPitch(stage, data) {
  const { g, input, pace } = stage, cam = createCamera(), T = data.tuning; let run = null, scene = null;
  const driver = {
    leave,
    resize(w, h) { cam.fit(w, h); }, redraw() { if (run?.s) scene.draw(g, run.s, 0, look(true)); }, takes: () => run && run.state !== 'after',
    tap(x, y) { if (run?.state !== 'play') return; let best = null, bd = 46; for (const t of scene.targets(run.s)) { const d = Math.hypot(t.x - x, t.y - y); if (d < bd) { bd = d; best = t; } } if (best) run.to = best.i; }, frame,
  };
  const look = (calm = stage.calm) => ({ calm, aim: input.aim(), tag: run.mode !== 'clutch', map: run.mode === 'pens' ? null : cam.c.tall ? [14, 82, 62] : [14, 66, 52] });
  /** o: { mode 'clutch'|'match', game, us, them, taught, settings, exit(), done(game), commit(…) → 다음 game, squad·base 또는 pack } */
  function open(o) {
    run = { ...o, state: 'intro', s: null, wait: 0, teach: !o.taught, first: true }; const gk = (c, ink) => ({ main: c, short: c, sock: c, ink });
    const kits = dress(o.us, o.them, (p) => p.team, (p, k) => (p.slot ? { sock: k.main, short: k.trim } : p.team ? gk('#e6c229', '#14181d') : gk('#3a3f46', '#ffffff'))); scene = createScene(cam, T, kits);
    stage.open(driver, { ...o, sport: 'eleven', note: o.mode === 'clutch' ? '나가면 이 장면은 처음부터 다시 합니다. 끝난 장면은 그대로 남습니다.' : '나가도 기록이 남습니다. 이어 하면 지금 자리에서 다시 시작합니다.' }); next();
  }
  function next() {
    const r = run, m = r.game; Object.assign(r, { state: 'intro', wait: 0, acc: 0, slow: 1, to: -1, from: m }); if (r.mode !== 'clutch') r.mode = m.phase === 'pens' ? 'pens' : 'match';
    const s = r.s = r.mode === 'clutch' ? makePlay(m, r.squad, data) : r.mode === 'pens' ? openPen(m, r.pack) : openGame(m, r.pack); input.clear(); input.st.touched = false; input.live = true; scene.reset(s); stage.begin(); scene.draw(g, s, 0, look(true)); document.body.dataset.phase = 'court'; stage.call(''); buttons(); hud();
    if (r.mode === 'clutch') { const n = m.log.length, P = T.play, off = s.side === 'off'; stage.banner((n >= P.possessions ? '연장' : `${off ? '공격' : '수비'} ${Math.floor(n / 2) + 1} / ${P.possessions / 2}`) + (r.who ? ` · ${r.who}` : ''), s.scene.label, s.scene.text); } else if (r.mode === 'pens') { const us = s.p[s.pen.by].team === 0; stage.banner('승부차기', us ? '우리가 찬다' : '막아라', us ? '좌우로 끌어 방향을 정하고, 슛을 눌렀다가 초록에서 뗀다' : '차기 전에 좌우로 끌어 몸을 던질 쪽을 고른다'); } else stage.banner(m.part ? '후반' : '전반', m.turn ? '이어서' : '킥오프', '위쪽 골문으로 공격한다');
    stage.hint(!r.teach || r.mode === 'pens' ? '' : s.side === 'def' ? '골문 쪽을 막다가, 가까워지면 뺏기' : '끌어서 이동. 흰 고리가 패스 받을 동료다');
  }
  /** 공을 누가 가졌는지에 따라 단추의 뜻이 바뀐다 */
  function buttons() { const r = run, s = r.s, b = s.ball, t = b.owner >= 0 ? s.p[b.owner].team : s.p[b.last].team; if (r.mode === 'pens') return stage.pads(s.p[s.pen.by].team ? '' : '슛'); if (t === 0) { if (b.owner === s.me || r.mode === 'match') stage.pads('슛', '패스', '제치기'); else stage.pads('', '달라기'); } else stage.pads('뺏기', r.mode === 'match' ? '바꾸기' : ''); }
  function hud() {
    const r = run, m = r.game, s = r.s; if (r.mode === 'clutch') {
      const log = m.log, f = (side) => log.filter((x) => x.side === side).reduce((v, x) => v + x.pts, 0), P = T.play, n = log.length, after = r.state === 'after' ? 1 : 0; stage.score(r.base + Math.max(0, m.diff) + f('off'), r.base + Math.max(0, -m.diff) + f('def')); stage.clock(Math.ceil(s.clock), s.clock < 4);
      const over = n >= P.possessions && !(n === P.possessions && after), from = over ? P.possessions + Math.floor((n - P.possessions - after) / P.overtime) * P.overtime : 0; stage.pips(Array.from({ length: over ? P.overtime : P.possessions }, (_, k) => { const i = from + k, x = log[i]; return `${i % 2 ? 'def' : 'off'} ${x ? ((x.pts > 0) === (x.side === 'off') ? 'good' : 'bad') : i === n ? 'now' : ''}`; })); return;
    }
    if (r.mode === 'pens') { const { s: a } = penScore(m), [x, y] = scoreOf(m); stage.score(x, y); stage.clock(`${a[0]} : ${a[1]}`); stage.pips([], '승부차기'); return; }
    const [x, y] = scoreOf(r.from); stage.score(x + s.stat[0].goals, y + s.stat[1].goals); const min = m.part * 45 + (1 - s.clock / (m.len * 60)) * 45; stage.clock(`${Math.min((m.part + 1) * 45, Math.floor(min))}′`, s.clock < 10); const p = m.part ? '후반' : '전반'; if (r.part !== p) { r.part = p; stage.pips([], p); }
  }
  /** 화면을 떠날 때 부른다. 날아가던 슛은 결과까지 정하고, 경기는 지금 자리에서 이어지게 저장한다. stay면 앱이 잠깐 가려진 것이다. */
  function leave(stay) {
    const r = run, s = r?.s; if (!s || r.state !== 'play') return; const fly = s.ball.kind === 'shot' && !s.out && s.phase !== 'dead'; if (fly && stay) return;
    if (r.mode === 'match') { for (let i = 0; i < 300 && s.phase === 'live' && s.ball.kind === 'shot'; i++) step(s, null); const b = s.ball, t = s.p[b.owner >= 0 ? b.owner : b.last].team; r.game = r.commit(snap(r.from, s.phase === 'live' ? { ...s, next: { kind: 'free', team: t, x: clamp(b.x, -32, 32), y: clamp(b.y, 8, LEN - 8) } } : s)); return; }
    if (fly) { for (let i = 0; i < 600 && !s.out; i++) r.mode === 'pens' ? stepPen(s, null) : stepPlay(s, null); if (s.out) r.game = r.commit(r.mode === 'pens' ? commitPen(r.game, s.out.goal) : s.out); }
  }
  function save() { run.game = run.commit(snap(run.from, run.s)); } // 공이 멈출 때마다 저장한다
  function events(s, calm) {
    const r = run; for (const e of s.events) {
      scene.on(e, s, calm); const by = e.by >= 0 ? s.p[e.by] : null, ours = by?.team === 0;
      if (e.type === 'pass') sfx('kick'); else if (e.type === 'touch') { if (ours) sfx('trap'); } else if (e.type === 'shot') { sfx(e.grade === 'perfect' && e.by === s.me ? 'perfect' : 'shoot'); if (e.by === s.me && ours) { r.why = shotReason(s.shot); if (r.mode === 'pens') r.why = r.why.split(',')[0]; /* 골 확률은 필드 슛의 값이라 승부차기에서는 숨긴다 */ r.whyT = 3; stage.hint(r.why); } }
      else if (e.type === 'skill') sfx('cross'); else if (e.type === 'beat') { if (e.by === s.me && ours) stage.call('제쳤다'); } else if (e.type === 'tackle') { sfx('tackle'); if (e.by === s.me && ours) stage.call('뺏었다'); else if (e.on === s.me && !ours) stage.call('뺏겼다'); } else if (e.type === 'save') { sfx(ours ? 'stop' : 'save'); if (r.mode === 'match') stage.call(ours ? '선방!' : '막혔다'); } else if (e.type === 'block') sfx('tackle'); else if (e.type === 'wide') { sfx(ours ? 'groan' : 'stop'); }
      else if (e.type === 'whistle') { sfx('whistle'); if (r.mode === 'match') { stage.call(NEXT[e.kind][e.team], 'small', 0.9); save(); } } else if (e.type === 'goal') { sfx(e.team ? 'foeMake' : 'goal'); if (r.mode === 'match') { save(); const p = s.p[e.by], h = e.help >= 0 ? `, 도움 ${s.p[e.help].name}` : ''; stage.call(e.team ? '실점' : '골!', e.team ? 'bad' : 'good', 2.3); stage.hint(`${p.name}${h}`); r.whyT = 2.4; } if (!calm && r.mode !== 'pens') r.slow = 0.6; }
      else if (e.type === 'end' && r.mode === 'match') part();
    }
  }
  function part() { const r = run; if (r.state === 'after') return; r.state = 'after'; input.live = false; save(); sfx('whistle2'); hud(); const m = r.game; stage.call(m.phase === 'break' ? '전반 끝' : m.phase === 'pens' ? '승부차기' : '경기 끝', 'small', 9); r.wait = pace > 1 ? 0.4 : 1.5; }
  function ended(s) { // 장면 하나가 끝났다
    const r = run, o = s.out; r.state = 'after'; input.live = false; r.slow = 1; stage.banner(); if (r.mode === 'pens') { const us = s.p[s.pen.by].team === 0; r.game = r.commit(commitPen(r.game, o.goal)); hud(); sfx(o.goal ? (us ? 'goal' : 'foeMake') : us ? 'groan' : 'stop'); stage.call(o.goal ? (us ? '골!' : '실점') : o.kind === 'save' ? (us ? '막혔다' : '막았다!') : '빗나갔다', o.goal === us ? 'good' : 'bad', 9); r.wait = pace > 1 ? 0.4 : 1.5; return; }
    const off = s.side === 'off', [t, c] = CALL[s.side][o.kind]; r.game = r.commit(o); hud(); if (o.kind !== 'goal') sfx(c === 'good' ? 'stop' : 'groan'); stage.call(t, c, 9); stage.hint(off ? (o.mine && o.grade ? shotReason(o) : WHY[o.kind] || `${s.p[o.by].name}의 슛`) : o.stop && o.kind === 'lost' ? '네가 끊었다' : DEF[o.kind] || `${s.p[11 + o.by]?.name ?? '상대'}에게 골을 내줬다`); r.wait = pace > 1 ? 0.4 : T.play.dead;
  }
  const feed = () => { const i = input.take(), to = run.to; run.to = -1; return { mx: i.mx, my: i.my, a: i.a, b: i.b, c: i.c, to, sw: i.b && run.mode === 'match' && run.s.p[run.s.ball.owner >= 0 ? run.s.ball.owner : run.s.ball.last].team === 1 }; };
  function frame(dt) {
    const r = run, s = r.s, calm = stage.calm; if (r.state === 'intro') { r.wait += dt; const quick = r.mode === 'pens' && r.game.pens.length > 1; if (r.wait > 0.35 && (quick ? r.wait > 0.7 : input.st.touched || (r.wait > 2 && !r.teach))) { r.state = 'play'; stage.banner(); } }
    if (r.state !== 'intro') {
      if (r.slow < 1) r.slow = Math.min(1, r.slow + dt * 0.35); r.acc = Math.min(r.acc + dt * r.slow, 0.25);
      while (r.acc >= DT) {
        r.acc -= DT; const live = r.state === 'play'; if (r.mode === 'clutch') { stepPlay(s, live ? feed() : null); events(s, calm); if (s.out && live) ended(s); } else if (r.mode === 'pens') { stepPen(s, live ? feed() : null); events(s, calm); if (s.out && live) ended(s); } else if (live) { step(s, feed()); events(s, calm); if (s.phase === 'over') part(); }
      }
      if (r.state === 'play') { buttons(); if (r.whyT > 0 && (r.whyT -= dt) <= 0) stage.hint(''); else if (r.teach && r.mode === 'match' && !(r.whyT > 0)) { const k = s.p[s.ball.owner >= 0 ? s.ball.owner : s.ball.last].team; r.told ??= []; if (!r.told[k]) { r.told[k] = true; stage.hint(k ? '공 가까이 붙어서 뺏기' : '흰 고리가 패스 받을 동료, 슛은 초록에서 떼기'); r.whyT = 5; } } }
    }
    hud(); document.body.dataset.play = r.state === 'after' ? 'after' : r.mode === 'pens' ? `pen-${s.p[s.pen.by].team ? 'def' : 'off'}` : `${(s.side ? s.side === 'def' : s.p[s.ball.owner >= 0 ? s.ball.owner : s.ball.last].team) ? 'def' : 'off'}-${s.charge?.by === s.me ? 'gather' : s.phase}`;
    stage.begin(); scene.draw(g, s, r.state === 'intro' ? 0 : dt * r.slow, look()); stage.stick();
    if (r.state === 'after' && (r.wait -= dt) <= 0) {
      const over = r.mode === 'clutch' ? verdict(r.game, T.play) : r.game.phase !== 'pens'; if (!over) { r.teach = r.teach && r.mode === 'clutch' && r.game.log.length < 4; return next(); }
      const { done, game, mode } = r; run = null; scene = null; stage.close(); if (mode === 'clutch') { const d = diffOf(game); sfx(d > 0 ? 'win' : 'loss'); } done(game);
    }
  }
  return { open, cam, state: () => run };
}

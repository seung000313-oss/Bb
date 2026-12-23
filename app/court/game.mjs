// 농구 코트 진행: 공격권을 차례로 열고, 끝난 결과를 넘기고, 다음을 연다. 승부처와 일반 경기가 같은 고리를 쓴다.
import { DT, step } from '../../core/five/play.mjs';
import { diffOf, makePlay, verdict } from '../../core/five/clutch.mjs';
import { commit as commitGame, open as openGame, partName } from '../../core/five/game.mjs';
import { sfx } from '../audio.mjs';
import { dress } from '../play/kits.mjs';
import { createCamera } from './camera.mjs';
import { createScene } from './scene.mjs';

export const GRADE = { perfect: '완벽한 타이밍', good: '좋은 타이밍', ok: '조금', bad: '많이' };
/** 결과의 이유를 한 줄로 만든다. 숫자는 판정에 쓴 값이다. */
export function reasonOf(o) {
  if (!o) return '';
  if (o.kind === 'strip') return '수비 손에 공이 걸렸다. 더 떨어져서 제쳐라'; if (o.kind === 'intercept') return '패스 길에 수비가 있었다'; if (o.kind === 'clock') return '시간이 끝났다'; if (o.kind === 'steal') return '공을 빼앗았다';
  const g = GRADE[o.grade] + (o.grade === 'ok' || o.grade === 'bad' ? (o.early ? ' 빨랐다' : ' 늦었다') : '');
  return `${g}, 수비 ${o.gap > 5 ? '없음' : `${o.gap.toFixed(1)}m`}, 확률 ${Math.round(o.p * 100)}%`;
}
export const clockText = (sec) => { const v = Math.ceil(Math.max(0, sec)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
const CALL = { off: { make: ['성공', 'good'], miss: ['빗나갔다', 'bad'], block: ['막혔다', 'bad'], strip: ['뺏겼다', 'bad'], intercept: ['끊겼다', 'bad'], clock: ['시간 끝', 'bad'] }, def: { make: ['실점', 'bad'], miss: ['막아 냈다', 'good'], block: ['블록!', 'good'], steal: ['가로챘다', 'good'], clock: ['시간 끝', 'good'], strip: ['뺏었다', 'good'], intercept: ['끊었다', 'good'] } };

export function createCourt(stage, data) {
  const { g, input, pace } = stage, cam = createCamera(), T = data.tuning; let run = null, scene = null, bounce = false;
  const driver = {
    resize(w, h, dpr) { const wide = w > h; cam.fit(w, h, wide ? 58 : 104, wide ? 14 : Math.min(190, h * 0.23)); scene?.arena.buildStands(w, h, dpr); },
    redraw() { if (run?.s) scene.draw(g, run.s, 0, { calm: true, showMeter: true, tag: run.team }); },
    takes: () => run && run.state !== 'after',
    tap(x, y) {
      if (run?.state !== 'play' || run.s.side !== 'off') return; let best = null, bd = 54;
      for (const t of scene.targets(run.s)) { const d = Math.min(Math.hypot(t.x - x, t.y - y), Math.hypot(t.bx - x, t.by - y)); if (d < bd) { bd = d; best = t; } } if (best) input.st.pass = best.i;
    },
    frame,
  };
  /** o: { game, us, them, taught, settings, exit(), done(game), commit(out, used) → 다음 game, squad·base(승부처) 또는 pack(일반 경기) } */
  function open(o) {
    run = { ...o, team: !!o.pack, state: 'intro', s: null, wait: 0, teach: !o.taught, first: true }; scene = createScene(cam, T.court, o.us.kit[0]);
    stage.open(driver, { ...o, sport: 'five', note: '나가면 이 공격권은 처음부터 다시 합니다. 이미 던진 슛은 그대로 남습니다.' }); next();
  }
  function next() {
    const r = run, s = r.s = r.team ? openGame(r.game, r.pack) : makePlay(r.game, r.squad, data), off = s.side === 'off'; Object.assign(r, { state: 'intro', wait: 0, acc: 0, slow: 1, after: null }); input.clear(); input.st.touched = false; input.live = true;
    scene.reset(s, { kits: dress(r.us, r.them, (p) => (off === (p.team === 0) ? 0 : 1)) }); stage.begin(); scene.draw(g, s, 0, { calm: true, tag: r.team }); document.body.dataset.phase = 'court'; document.body.dataset.play = s.side; hud();
    stage.pads(off ? '슛' : '점프', off ? '제치기' : '뺏기'); stage.call('');
    if (r.team) { stage.banner(r.first && partName(r.game), r.first && (off ? '우리 공격' : '상대 공격'), off ? '공을 받은 선수를 바로 움직인다' : '공을 가진 상대 앞을 막는다'); if (!r.first) stage.call(r.game.again ? (off ? '리바운드! 한 번 더' : '상대 리바운드') : off ? '공격' : '수비', 'small', 0.9); } else {
      const n = r.game.log.length, P = T.play; stage.banner((n >= P.possessions ? '연장' : `${off ? '공격' : '수비'} ${Math.floor(n / 2) + 1} / ${P.possessions / 2}`) + (r.who ? ` · ${r.who}` : ''), s.scene.label, s.scene.text);
    }
    stage.hint(!r.teach ? '' : off ? '끌어서 이동, 슛은 눌렀다가 초록에서 떼기' : '앞을 막아서고, 공이 올라가면 점프');
  }
  function hud() {
    const r = run, m = r.game, P = T.play; if (r.team) { stage.score(...m.score); stage.pips([], partName(m)); clock(); return; }
    const log = m.log, f = (side) => log.filter((x) => x.side === side).reduce((v, x) => v + x.pts, 0); stage.score(r.base + Math.max(0, m.diff) + f('off'), r.base + Math.max(0, -m.diff) + f('def')); clock();
    // 연장에서는 이번 연장의 두 번만 보여 준다
    const n = log.length, over = n >= P.possessions && !(n === P.possessions && r.state === 'after'), from = over ? P.possessions + Math.floor((n - P.possessions - (r.state === 'after' ? 1 : 0)) / P.overtime) * P.overtime : 0;
    stage.pips(Array.from({ length: over ? P.overtime : P.possessions }, (_, k) => { const i = from + k, x = log[i]; return `${i % 2 ? 'def' : 'off'} ${x ? ((x.pts > 0) === (x.side === 'off') ? 'good' : 'bad') : i === n ? 'now' : ''}`; }));
  }
  function clock() { const r = run, s = r.s; if (!r.team) return stage.clock(Math.ceil(s.clock), s.clock < 3); const left = r.state === 'after' ? r.game.phase === 'play' ? r.game.left : 0 : r.game.left - s.t; stage.clock(clockText(left), left < 10); }
  const used = (s) => s.t + (s.phase === 'flight' ? s.shot.flight.T : 0);
  function events(s, calm) {
    const r = run, ours = s.side === 'off';
    for (const e of s.events) {
      scene.on(e.type, s, calm);
      if (e.type === 'cross') sfx('cross'); else if (e.type === 'ankle') { if (ours) stage.call('제쳤다'); } else if (e.type === 'bite') { if (ours) stage.call('속았다'); } else if (e.type === 'pass') sfx('pass'); else if (e.type === 'catch') sfx('catch'); else if (e.type === 'gather') { sfx('squeak'); if (!ours && r.teach) stage.hint('지금 점프'); }
      else if (e.type === 'release') { sfx(e.grade === 'perfect' && ours && s.shot.by === 0 ? 'perfect' : 'release'); r.after = r.commit(s.result, used(s)); if (!calm && s.shot.made && last(r)) r.slow = 0.6; } else if (e.type === 'end') ended(s);
    }
    if (s.phase === 'live' && s.holder === 0) { const up = Math.abs(Math.cos(s.t * 7.5)) < 0.16; if (up && !bounce) sfx('dribble'); bounce = up; }
  }
  const last = (r) => (r.team ? r.after.phase !== 'play' : r.game.log.length >= T.play.possessions - 2); // 마지막 슛은 천천히 본다
  function ended(s) { // 슛은 손을 떠난 순간 이미 저장했다. 연출 중에 꺼도 이어지고, 결과를 보고 되돌릴 수 없다.
    const r = run, o = s.out, off = s.side === 'off', [t, c] = CALL[s.side][o.kind]; r.state = 'after'; input.live = false; r.slow = 1;
    sfx(o.kind === 'make' ? (off ? 'make' : 'foeMake') : o.kind === 'miss' ? (off ? 'miss' : 'stop') : o.kind === 'block' ? 'block' : o.kind === 'clock' ? 'buzzer' : off ? 'lost' : 'steal');
    r.game = r.after || r.commit(o, used(s)); hud(); stage.call(o.kind === 'make' ? (off ? `${o.pts}점!` : `${o.pts}점 실점`) : t, c, 9); stage.banner(); r.first = false;
    if (r.team && r.game.phase !== 'play') { stage.hint(r.game.phase === 'over' ? '경기 끝' : `${partName({ part: r.game.part - 1 })} 끝`); sfx('buzzer'); } else stage.hint(reasonOf(o)); r.wait = pace > 1 ? 0.4 : r.team ? (o.pts ? 1.15 : 0.95) : T.play.dead;
  }
  function frame(dt) {
    const r = run, s = r.s, calm = stage.calm; if (r.state === 'intro') { r.wait += dt; const quick = r.team && !r.first; if (r.wait > (quick ? 0.25 : 0.35) && (quick || input.st.touched || (r.wait > 2.2 && !r.teach))) { r.state = 'play'; stage.banner(); } } // 첫 판은 손을 댈 때까지 기다린다
    if (r.state === 'play' || r.state === 'after') {
      r.acc = Math.min(r.acc + dt * r.slow, 0.25);
      while (r.acc >= DT) { r.acc -= DT; const i = r.state === 'play' ? input.take() : {}; step(s, s.side === 'off' ? { mx: i.mx, my: i.my, shoot: i.a, move: i.b, pass: i.pass } : { mx: i.mx, my: i.my, jump: i.a, steal: i.b }); events(s, calm); }
    }
    clock(); document.body.dataset.play = r.state === 'after' ? 'after' : `${s.side}-${s.phase}`;
    stage.begin(); scene.draw(g, s, r.state === 'intro' ? 0 : dt * r.slow, { calm, showMeter: true, tag: r.team }); if (r.state === 'intro') s.events.length = 0; stage.stick();
    if (r.state === 'after' && (r.wait -= dt) <= 0) {
      const over = r.team ? r.game.phase !== 'play' : verdict(r.game, T.play); if (!over) { r.teach = r.teach && (r.team ? r.game.turn : r.game.log.length) < 4; return next(); }
      const { done, game } = r; run = null; scene = null; stage.close(); if (game.phase !== 'break') sfx((game.score ? game.score[0] - game.score[1] : diffOf(game)) > 0 ? 'win' : 'loss'); done(game);
    }
  }
  return { open, cam, state: () => run };
}

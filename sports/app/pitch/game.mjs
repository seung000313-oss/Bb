// 축구장 진행: 선수 키우기의 승부처, 일반 경기, 승부차기가 같은 고리를 쓴다.
import { DT, step, stepPen } from '../../core/eleven/match.mjs';
import { diffOf, makePlay, stepPlay, verdict, sideAt } from '../../core/eleven/clutch.mjs';
import { commitPen, open as openGame, openPen, penScore, scoreOf, snap } from '../../core/eleven/game.mjs';
import { clamp, LEN } from '../../core/eleven/pitch.mjs';
import { sfx } from '../audio.mjs';
import { worldAim } from '../play/input.mjs';
import { dress } from '../play/kits.mjs';
import { createCamera } from './camera.mjs';
import { createScene } from './scene.mjs';

const NEXT = { corner: ['코너킥', '상대 코너킥'], throw: ['우리 스로인', '상대 스로인'], goalkick: ['골킥', '상대 골킥'], free: ['우리 프리킥', '상대 프리킥'], penalty:['우리 페널티킥','상대 페널티킥'] };
const CALL = { off: { corner:['코너킥 획득','good'],penalty:['페널티킥 획득','good'],clear:['공격 종료','bad'],pass:['패스 성공','good'],goal: ['골!', 'good'], wide: ['빗나갔다', 'bad'], save: ['막혔다', 'bad'], block: ['걸렸다', 'bad'], lost: ['뺏겼다', 'bad'], out: ['아웃', 'bad'], offside: ['오프사이드', 'bad'], clock: ['시간 끝', 'bad'] }, def: { corner:['상대 코너킥','bad'],penalty:['페널티킥 허용','bad'],clear:['걷어 냈다','good'],goal: ['실점', 'bad'], wide: ['넘겼다', 'good'], save: ['선방', 'good'], block: ['막았다', 'good'], lost: ['뺏었다', 'good'], out: ['걷어 냈다', 'good'], offside: ['오프사이드', 'good'], clock: ['시간 끝', 'bad'] } };

export function createPitch(stage, data) {
  const { g, input, pace } = stage, cam = createCamera(), T = data.tuning; let run = null, scene = null;
  const driver = {
    leave,
    resize(w, h) { cam.fit(w,h);cam.c.quality=stage.quality; }, redraw() { if (run?.s) scene.draw(g, run.s, 0, look(true)); }, takes: () => run && run.state !== 'after',
    tap(x, y) { if (run?.state !== 'play') return; let best = null, bd = 46; for (const t of scene.targets(run.s)) { const d = Math.hypot(t.x - x, t.y - y); if (d < bd) { bd = d; best = t; } } if (best) run.to = best.i; }, frame,
  };
  const look = (calm = stage.calm) => {const a=worldAim(cam,...input.aim());return ({ calm, aim: [a.mx,a.my], tag: run.mode !== 'clutch', map: run.mode==='pens'||!stage.showMap?null : cam.c.tall ? [14, 82, 62] : [14, 66, 52] });};
  /** o: { mode 'clutch'|'match', game, us, them, taught, settings, exit(), done(game), commit(…) → 다음 game, squad·base 또는 pack } */
  function open(o) {
    run = { ...o, state: 'intro', s: null, wait: 0, teach: !o.taught, first: true }; const gk = (c, ink) => ({ main: c, short: c, sock: c, ink });
    const kits = dress(o.us, o.them, (p) => p.team, (p, k) => (p.slot ? { sock: k.main, short: k.trim } : p.team ? gk('#e6c229', '#14181d') : gk('#3a3f46', '#ffffff'))); scene = createScene(cam, T, kits);
    stage.open(driver, { ...o, sport: 'eleven', note: o.note ?? (o.mode === 'clutch' ? '나가면 이 장면은 처음부터 다시 합니다. 끝난 장면은 그대로 남습니다.' : '나가도 기록이 남습니다. 이어 하면 지금 자리에서 다시 시작합니다.') }); next();
  }
  function next() {
    const r = run, m = r.game; Object.assign(r, { state: 'intro', wait: 0, acc: 0, slow: 1, to: -1, from: m }); if (r.mode !== 'clutch') r.mode = m.phase === 'pens' ? 'pens' : 'match';
    const s = r.s = r.mode === 'clutch' ? makePlay(m, r.squad, data) : r.mode === 'pens' ? openPen(m, r.pack) : openGame(m, r.pack); input.clear(); input.st.touched = false; input.live = true; document.body.dataset.play = s.p[s.ball.owner >= 0 ? s.ball.owner : s.ball.last].team ? 'def-live':'off-live'; scene.reset(s); stage.begin(); cam.c.quality=stage.quality; scene.draw(g, s, 0, look(true)); document.body.dataset.phase = 'court'; stage.call(''); buttons(); hud();
    if (r.mode === 'clutch') { const n = m.log.length, P = T.play, off = s.side === 'off'; stage.banner((n >= P.possessions ? '연장' : `${off ? '공격' : '수비'} ${Array.from({length:n+1},(_,i)=>sideAt(m,i)).filter(v=>v===s.side).length} / ${Array.from({length:P.possessions},(_,i)=>sideAt(m,i)).filter(v=>v===s.side).length}`) + (r.who ? ` / ${r.who}` : ''), s.scene?.label||(s.task==='pass'?'패스':s.task==='shoot'?'슈팅':'수비'),''); } else if (r.mode === 'pens') { const us = s.p[s.pen.by].team === 0; stage.banner('승부차기', us ? '우리 슛' : '상대 슛',''); } else stage.banner(m.part ? '후반' : '전반', m.turn ? '경기 재개' : '킥오프','');
  }
  /** 공을 누가 가졌는지에 따라 단추의 뜻이 바뀐다 */
  function buttons() { const r = run, s = r.s, b = s.ball, t = b.owner >= 0 ? s.p[b.owner].team : s.p[b.last].team; if (r.mode === 'pens') return stage.pads(s.p[s.pen.by].team ? '' : '슛'); if(t===0&&(s.set?.kind==='goalkick'||b.handHeld))return stage.pads('',b.handHeld?'던지기':'골킥','',''); if (t === 0) { if (b.owner === s.me || r.mode === 'match') stage.pads('슛','패스','개인기','질주'); else stage.pads('', '달라기','','질주'); } else if(r.mode==='clutch'&&s.p[s.me].slot===0)stage.pads('','','선방 준비','전진');else stage.pads('슬라이딩 태클',r.mode==='match'?'전환':'','몸싸움','질주'); }
  function hud() {
    const r = run, m = r.game, s = r.s; if (r.mode === 'clutch') {
      const log = m.log, f = (side) => log.filter((x) => x.side === side).reduce((v, x) => v + x.pts, 0), P = T.play, n = log.length, after = r.state === 'after' ? 1 : 0; stage.score(r.base + Math.max(0, m.diff) + f('off'), r.base + Math.max(0, -m.diff) + f('def')); stage.clock(Math.ceil(s.clock), s.clock < 4);
      const over = n >= P.possessions && !(n === P.possessions && after), from = over ? P.possessions + Math.floor((n - P.possessions - after) / P.overtime) * P.overtime : 0; stage.pips(Array.from({ length: over ? P.overtime : P.possessions }, (_, k) => { const i = from + k, x = log[i]; return `${sideAt(m,i)} ${x ? ((x.taskSuccess??((x.pts > 0) === (x.side === 'off'))) ? 'good' : 'bad') : i === n ? 'now' : ''}`; })); return;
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
      if (e.type === 'pass') sfx('kick'); else if (e.type === 'touch') { if (ours) sfx('trap'); } else if (e.type === 'shot') { sfx(e.grade === 'perfect' && e.by === s.me ? 'perfect' : 'shoot'); }
      else if (e.type === 'skill') { sfx('cross'); if(ours&&e.by===s.me)stage.call(({stepover:'스텝오버',marseille:'마르세유턴',cruyff:'크루이프턴',phantom:'팬텀',knockon:'치고 달리기',flickLob:'로빙 플릭',scissors:'시저스'})[e.kind]||'개인기','small',0.7); } else if (e.type === 'tackle') { sfx('tackle'); if (e.by === s.me && ours) stage.call('뺏었다'); else if (e.on === s.me && !ours) stage.call('뺏겼다'); } else if (e.type === 'save') { sfx(ours ? 'stop' : 'save'); if (r.mode === 'match') stage.call(ours ? '선방!' : '막혔다'); } else if (e.type === 'block') sfx('tackle'); else if (e.type === 'wide') { sfx(ours ? 'groan' : 'stop'); }
      else if(e.type==='foul'){sfx('whistle');stage.call(e.penalty?'페널티킥':'파울','small',0.9);} else if(e.type==='handball'){stage.call('핸드볼','small',0.9);} else if(e.type==='wallBlock'){sfx('tackle');stage.call('수비벽에 막힘','small',0.8);} else if(e.type==='card'){stage.call(e.card==='yellow'?'경고':'퇴장','small',1.2);} else if(e.type==='advantage'){stage.call('어드밴티지','small',0.7);} else if(e.type==='gkCatch'){stage.call('캐치','small',0.6);} else if(e.type==='gkPunch'){stage.call('펀칭','small',0.6);} else if (e.type === 'whistle') { sfx('whistle'); if (r.mode === 'match') { const label=(e.reason==='offside'?['상대 오프사이드','오프사이드']:(NEXT[e.kind]||['우리 프리킥','상대 프리킥']))[e.team]; stage.call(e.reason==='handball'?'핸드볼 · '+label:label,'small',0.9); save(); } } else if (e.type === 'goal') { sfx(e.team ? 'foeMake' : 'goal'); if (r.mode === 'match') { save(); stage.call(e.team ? '실점' : '골!', e.team ? 'bad' : 'good', 2.3); } if (!calm && r.mode !== 'pens') r.slow = 0.6; }
      else if(e.type==='goalKickReset'){scene.reset(s);input.clear();stage.call('골킥','small',.8);}
      else if (e.type === 'end' && r.mode === 'match') part();
    }
  }
  function part() { const r = run; if (r.state === 'after') return; r.state = 'after'; input.live = false; save(); sfx('whistle2'); hud(); const m = r.game; stage.call(m.phase === 'break' ? '전반 끝' : m.phase === 'pens' ? '승부차기' : '경기 끝', 'small', 9); r.wait = pace > 1 ? 0.4 : 1.5; }
  function ended(s) { // 장면 하나가 끝났다
    const r = run, o = s.out; r.state = 'after'; input.live = false; r.slow = 1; stage.banner(); if (r.mode === 'pens') { const us = s.p[s.pen.by].team === 0; r.game = r.commit(commitPen(r.game, o.goal)); hud(); sfx(o.goal ? (us ? 'goal' : 'foeMake') : us ? 'groan' : 'stop'); stage.call(o.goal ? (us ? '골!' : '실점') : o.kind === 'save' ? (us ? '막혔다' : '막았다!') : '빗나갔다', o.goal === us ? 'good' : 'bad', 9); r.wait = pace > 1 ? 0.4 : 1.5; return; }
    const off = s.side === 'off', [t,original] = CALL[s.side][o.kind],c=typeof o.taskSuccess==='boolean'?(o.taskSuccess?'good':'bad'):original; r.game = r.commit(o); hud(); if (o.kind !== 'goal') sfx(c === 'good' ? 'stop' : 'groan'); stage.call(t, c, 9); r.wait = pace > 1 ? 0.4 : T.play.dead;
  }
  const feed = () => { const i = input.take(), to = run.to; run.to = -1; return { ...worldAim(cam,i.mx,i.my), a: i.a, b: i.b, c:i.c,cHeld:i.cHeld, sprint:i.sprint, skill:i.skill, passStyle:i.passStyle, shotStyle:i.shotStyle, keeperRush:i.keeperRush,helpPress:i.helpPress,jockey:i.jockey,standingTackle:i.standingTackle,switchDir:i.switchDir,to, sw: (i.b||i.switch) && run.mode === 'match' && run.s.p[run.s.ball.owner >= 0 ? run.s.ball.owner : run.s.ball.last].team === 1 }; };
  function frame(dt) {
    const r = run, s = r.s, calm = stage.calm; if (r.state === 'intro') { input.aim();r.wait += dt; const quick = r.mode === 'pens' && r.game.pens.length > 1; if (r.wait > 0.35 && (quick ? r.wait > 0.7 : input.st.touched || (r.wait > 2 && !r.teach))) { r.state = 'play'; stage.banner(); } }
    if (r.state !== 'intro') {
      if (r.slow < 1) r.slow = Math.min(1, r.slow + dt * 0.35); r.acc = Math.min(r.acc + dt * r.slow, 0.25);
      while (r.acc >= DT) {
        r.acc -= DT; const live = r.state === 'play'; if (r.mode === 'clutch') { stepPlay(s, live ? feed() : null); events(s, calm); if (s.out && live) ended(s); } else if (r.mode === 'pens') { stepPen(s, live ? feed() : null); events(s, calm); if (s.out && live) ended(s); } else if (live) { step(s, feed()); events(s, calm); if (s.phase === 'over') part(); }
      }
      if (r.state === 'play') buttons();
    }
    hud(); document.body.dataset.play = r.state === 'after' ? 'after' : r.mode === 'pens' ? `pen-${s.p[s.pen.by].team ? 'def' : 'off'}` : `${s.p[s.ball.owner >= 0 ? s.ball.owner : s.ball.last].team ? 'def' : 'off'}-${s.charge?.by === s.me ? 'gather' : s.phase}`;
    stage.begin(); cam.c.quality=stage.quality; scene.draw(g, s, r.state === 'intro' ? 0 : dt * r.slow, look()); stage.stick();
    if (r.state === 'after' && (r.wait -= dt) <= 0) {
      const over = r.mode === 'clutch' ? verdict(r.game, T.play) : r.game.phase !== 'pens'; if (!over) { r.teach = r.teach && r.mode === 'clutch' && r.game.log.length < 4; return next(); }
      const { done, game, mode } = r; run = null; scene = null; stage.close(); if (mode === 'clutch') { const d = diffOf(game); sfx(d > 0 ? 'win' : 'loss'); } done(game);
    }
  }
  return { open, cam, state: () => run };
}

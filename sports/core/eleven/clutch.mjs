// 축구 승부처. 공격과 수비를 번갈아 하고 끝난 장면의 결과만 저장한다. 농구 clutch.mjs와 같은 모양의 함수를 준다.
import { makeRng } from '../rng.mjs';
import { clamp, far } from './pitch.mjs';
import { createMatch, DT, place, step } from './match.mjs';
import { BOTS, botInput, newMind } from './bot.mjs';

export const createClutch = ({ seed, diff, scenes, playoff = false }) => ({ seed: seed >>> 0, diff, scenes: [...scenes], playoff, log: [] });
export const sideOf = (c) => (c.log.length % 2 ? 'def' : 'off');
export const diffOf = (c) => c.log.reduce((v, r) => v + (r.side === 'off' ? r.pts : -r.pts), c.diff);
export function verdict(c, P) {
  const n = c.log.length, d = diffOf(c);
  if (n < P.possessions) { const left = P.possessions - n, ours = Math.floor((left + (n % 2 ? 0 : 1)) / 2), theirs = left - ours; return d > theirs * P.best ? 'win' : -d > ours * P.best ? 'loss' : null; }
  if ((n - P.possessions) % P.overtime) return d < 0 ? 'loss' : d > P.best ? 'win' : null;
  if (d) return d > 0 ? 'win' : 'loss';
  return n >= P.possessions + P.overtime * P.maxOvertimes ? 'tie' : null;
}
/** squad: { me, slot, mates[10], foes[11], eff }. 내 선수는 자기 자리(slot)에 선다. */
export function makePlay(c, squad, data) {
  const n = c.log.length, side = sideOf(c), T = data.tuning, list = data.moments.scenes.filter((x) => x.side === side), scene = list.find((x) => x.id === c.scenes[n % c.scenes.length]) || list[(c.seed + n * 7) % list.length];
  const us = [...squad.mates]; us.splice(squad.slot, 0, squad.me); const lv = T.levels.mate;
  const s = createMatch({ squads: [us, squad.foes], mode: 'clutch', levels: [lv, lv], kickoff: side === 'off' ? 0 : 1, clock: scene.clock ?? T.play.clock, seed: makeRng((c.seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0).next() * 2 ** 32, star: squad.slot, eff: squad.eff, energy: 0.6 }, T);
  s.scene = scene; s.side = side; s.out = null; s.lost = 0; setScene(s, scene, side); return s;
}
function setScene(s, scene, side) {
  const room = side === 'off' ? 5.2 : 3.6; // 시작할 때 상대와의 거리
  const [x, y] = scene.ball, me = s.p[s.star], put = (p, q) => Object.assign(p, { x: q[0], y: q[1], vx: 0, vy: 0 });
  place(s, { kind: 'free', team: side === 'off' ? 0 : 1, x, y }); s.fresh = false; for (const p of s.p) if (p.id !== s.ball.owner) put(p, [p.go.x, p.go.y]);
  for (const [i, a, b] of scene.put || []) if (i !== s.star) put(s.p[i], [a, b]);
  const h = side === 'off' ? me : s.p[s.ball.owner].slot ? s.p[s.ball.owner] : s.p[20];
  if (side === 'def') put(me, scene.me); else if (s.ball.owner !== me.id) put(s.p[s.ball.owner], [clamp(x + 9, -30, 30), y + 6]);
  put(h, [x, y]); s.ball.owner = s.ball.last = h.id; h.dir = { x: 0, y: h.team ? 1 : -1 };
  for (const p of s.p) if (p !== h && far(p, h) < room && p !== me) { const d = far(p, h) || 1; p.x = clamp(h.x + ((p.x - h.x) / d) * room + 0.01, -32, 32); p.y = h.y + ((p.y - h.y || (p.team ? -1 : 1)) / d) * room; }
  // The selected moment is a concrete action, not a full free-roam possession.
  s.task=side==='def'?'defend':['counter','build','through','wing','left'].includes(scene.id)||me.slot===0?'pass':'shoot';
  if(s.task==='shoot'){
    const lane=x<0?-1:1; put(me,[lane*clamp(Math.abs(x)*.28,2,5),13+(scene.id==='edge'?3:0)]);
    for(const p of s.p)if(p!==me&&p.slot){if(p.team===1&&p.y<me.y+5)put(p,[clamp(p.x,-30,30),me.y+6+Math.abs(p.x)*.12]);else if(p.team===0&&far(p,me)<6)put(p,[clamp(p.x+(p.x>0?8:-8),-30,30),me.y+6]);}
    put(s.p[11],[-lane*1.6,1.0]);
  } else if(s.task==='pass'){
    const lane=x<0?-1:1;if(me.slot===0)put(me,[0,98]);else put(me,[clamp(x*.55,-12,12),clamp(y,26,54)]);
    const mates=s.p.filter(q=>q.team===0&&q!==me&&q.slot).sort((a,b)=>far(a,me)-far(b,me));
    const target=mates[0];put(target,[clamp(me.x-lane*4,-28,28),me.y-10]);s.taskTarget=target.id;
    for(const p of s.p)if(p.team===1&&p.slot&&Math.abs(p.x-target.x)<8&&p.y>target.y-6&&p.y<me.y+4)put(p,[clamp(target.x+lane*(10+Math.abs(p.x)*.1),-32,32),p.y]);
  } else{
    const lane=x<0?-1:1;
    if(me.slot===0){put(me,[clamp(x*.13,-2,2),102]);put(h,[clamp(x*.3,-3,3),92]);}
    else {put(me,[x+lane*.3,y+1.65]); put(h,[x,y]);me.dir={x:0,y:-1};}
    h.dir={x:0,y:1};
    for(const p of s.p)if(p.team===0&&p!==me&&p.slot&&far(p,h)<7)put(p,[clamp(h.x+lane*9,-32,32),h.y-5]);
  }
  s.ball.x=h.x;s.ball.y=h.y;s.ball.owner=s.ball.last=h.id;
  s.clock=s.task==='shoot'?6:s.task==='pass'?6:7;s.startClock=s.clock;s.duration=s.clock;
  s.set = null; s.tick = 0; s.mind = { t: .8, plan: null }; s.me = s.star; s.start = s.stat.map(() => 0);
}
/** 한 간격. 장면이 끝나는 조건을 함께 본다. */
export function stepPlay(s, inp, dt = DT) {
  if (s.out) { if (s.phase === 'dead') { s.dead = 9; step(s, inp, dt); } else { s.ending = (s.ending || 0) + dt; if (s.phase === 'live' && s.ball.owner < 0) step(s, null, dt); else s.events.length = 0; } return s; }
  const atk = s.side === 'off' ? 0 : 1; if (s.shot && !s.shot.done) s.lastShot = s.shot; step(s, inp, dt); if (s.shot) s.lastShot = s.shot;
  const g = s.log[0], b = s.ball, h = b.owner >= 0 ? s.p[b.owner] : null; s.lost = h && h.team !== atk ? s.lost + dt : 0;
  const S = s.lastShot, end = (kind, pts = 0, by = S?.by ?? s.star) => { s.out = { pts, kind, by: by % 11, mine: by === s.star, assist: !!g && g.help === s.star, xg: S ? +S.xg.toFixed(3) : 0, grade: S?.grade || null, early: !!S?.early, press: S ? +S.press.toFixed(2) : 0, stop: s.stopBy === s.star, taskSuccess: s.task==='pass'?kind==='pass':s.task==='shoot'?kind==='goal'&&by===s.star:s.stopBy===s.star }; s.events.push({ type: 'over', kind }); };
  for (const e of s.events) if (['win','tackle','block','clear','save','gkCatch','gkPunch'].includes(e.type) && s.p[e.by].team !== atk) if(s.stopBy!==s.star||e.by===s.star)s.stopBy=e.by;
  if(s.task==='pass'&&s.lastPass?.from===s.star&&h&&h.team===0&&h.id!==s.star)end('pass',0,s.star);
  else if(s.task==='defend'&&s.events.some(e=>e.type==='save'&&e.by===s.star))end('save',0,s.star);
  else if(s.task==='defend'&&h?.id===s.star&&s.stopBy===s.star)end('lost',0,s.star);
  else if(s.task==='shoot'&&S?.by===s.star&&S.done&&!S.goal)end(S.blocked?'block':S.save?'save':'wide',0,s.star);
  else if (g) end('goal', 1, g.by); else if (s.phase === 'dead') end(S?.blocked ? 'block' : S && !S.done ? 'wide' : s.next.kind === 'free' ? 'offside' : 'out');
  else if (h && !h.slot && h.team !== atk && S) end('save'); else if (s.lost > s.T.play.lost || (h && !h.slot && h.team !== atk)) end(s.lostKind || 'lost'); else if (s.phase === 'over' || (s.clock <= 0 && b.kind !== 'shot')) end('clock');
  return s;
}
export function commit(c, out, side = sideOf(c)) { const { pts, kind, mine, assist, stop, taskSuccess } = out; return { ...c, log: [...c.log, { side, pts, kind, mine: !!mine, assist: !!assist, stop: !!stop,...(typeof taskSuccess==='boolean'?{taskSuccess}:{}), shot: ['goal', 'wide', 'save', 'block'].includes(kind) }] }; }
export function autoPossession(c, squad, data, bot, rng, only = null) { const s = makePlay(c, squad, data), m = newMind(); for (let i = 0; i < 2400 && !s.out; i++) stepPlay(s, botInput(s, bot, rng, m, DT, only??(s.task==='pass'?'pass':s.task==='shoot'?'shoot':null))); return s.out ?? { pts: 0, kind: 'clock' }; }
export function autoClutch(c, squad, data, skill = 'normal', rng = makeRng(c.seed ^ 0x51f15e), only = null) { while (!verdict(c, data.tuning.play)) c = commit(c, autoPossession(c, squad, data, BOTS[skill] ?? skill, rng, only)); return c; }
export const KINDS = ['pass','goal', 'wide', 'save', 'block', 'lost', 'out', 'offside', 'clock'];
export function cleanClutch(v, data) {
  const ids = data.moments.scenes.map((s) => s.id), int = (x, a, b) => Number.isInteger(x) && x >= a && x <= b, need = (ok) => { if (!ok) throw Error('승부처 형식'); }, P = data.tuning.play;
  need(v && int(v.seed, 0, 0xffffffff) && int(v.diff, -5, 5) && typeof v.playoff === 'boolean' && Array.isArray(v.scenes) && v.scenes.length <= 24 && v.scenes.every((s) => ids.includes(s)) && Array.isArray(v.log) && v.log.length <= P.possessions + P.overtime * P.maxOvertimes);
  const log = v.log.map((r, i) => { need(r && r.side === (i % 2 ? 'def' : 'off') && KINDS.includes(r.kind) && ['mine', 'assist', 'stop', 'shot'].every((k) => typeof r[k] === 'boolean') && r.pts === (r.kind === 'goal' ? 1 : 0)); return { side: r.side, pts: r.pts, kind: r.kind, mine: r.mine, assist: r.assist, stop: r.stop,...(typeof r.taskSuccess==='boolean'?{taskSuccess:r.taskSuccess}:{}), shot: ['goal', 'wide', 'save', 'block'].includes(r.kind) }; });
  return { seed: v.seed, diff: v.diff, scenes: [...v.scenes], playoff: v.playoff, log };
}
export function boxOf(c) {
  const b = { goal: 0, assist: 0, shots: 0, stops: 0, win: 0 };
  for (const r of c.log) if (r.side === 'off') { if (r.mine && r.shot) b.shots++; if (r.mine && r.pts) b.goal++; if (r.assist) b.assist++; } else { if (!r.pts) b.stops++; if (r.stop) b.win++; }
  return b;
}

// 축구 엔진. 고정 간격으로 step을 부르면 같은 시드와 입력에서 항상 같은 결과가 나온다.
// 상태는 빠르게 돌리려고 제자리에서 바꾼다. 저장은 바깥(game.mjs, clutch.mjs)이 맡는다.
import { makeRng } from '../rng.mjs';
import { ahead, clamp, far, goalOf, hyp, LEN, maxSpeed, offsideLine, SLOT_POS, slotAt, toY, WID } from './pitch.mjs';
import { decide, meet, plan, threat } from './ai.mjs';
import { aerial, chance, doPass, E, gradeOf, kick, meter, moveBall, passOutlook, pressure, say, shoot } from './ball.mjs';

export const DT = 1 / 60;
const newStat = () => ({ goals: 0, shots: 0, on: 0, xg: 0, pass: 0, passOk: 0, hold: 0, won: 0, corner: 0, save: 0, off: 0 });
const actor = (id, w, stat) => ({
  id, team: id > 10 ? 1 : 0, slot: id % 11, name: w.name, no: w.no ?? 0, look: w.look, h: w.h || 180, r: stat ? Object.fromEntries(Object.entries(w.r).map(([k, v]) => [k, clamp(v + stat, 20, 99)])) : w.r,
  x: 0, y: 0, vx: 0, vy: 0, dir: { x: 0, y: id > 10 ? 1 : -1 }, go: { x: 0, y: 0, v: 0 }, stun: 0, cool: 0, again: 0, reach: 0, burst: 0, bx: 0, by: 0, dive: null, slide: 0, tried: -1, g: 0, a: 0, sh: 0, tk: 0, sv: 0,
});
/**
 * squads: [우리 11명, 상대 11명]. mode 'match'는 조작 선수가 자동으로 바뀌고, 'clutch'는 star 한 명만 조작한다.
 * levels: [우리 동료, 상대]의 실력. kickoff: 먼저 차는 팀.
 */
export function createMatch({ squads, mode = 'match', levels, kickoff = 0, clock, seed, star = -1, eff = {}, energy = 0 }, T) {
  const s = {
    T, mode, lv: levels, rng: makeRng(seed), t: 0, clock, phase: 'live', p: [], star, eff, me: star >= 0 ? star : 9, energy, events: [], tick: 0,
    ball: { x: 0, y: LEN / 2, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, last: 0, kind: 'loose', t: 0, flight: 0, to: -1, off: [], air: false },
    chase: [-1, -1], meetT: [9, 9], line: [40, 40], stat: [newStat(), newStat()], from: -1, shot: null, charge: null, mind: { t: 0, plan: null }, set: null, fresh: false, dead: 0, next: null, skillN: 0, held: 0, pen: null, log: [], call: false,
  };
  squads.forEach((q, t) => q.forEach((w, i) => s.p.push(actor(t * 11 + i, w, levels[t].stat))));
  place(s, { kind: 'kickoff', team: kickoff, x: 0, y: LEN / 2 });
  return s;
}
/** 멈춘 공을 다시 찰 자리로 모두 옮긴다. */
export function place(s, n) {
  const b = s.ball, first = n.kind === 'kickoff';
  for (const p of s.p) {
    const q = first ? slotAt(p.team, p.slot, { x: 0, y: LEN / 2 }, false) : null;
    if (first) { p.x = q.x; p.y = p.slot ? toY(p.team, Math.max(54, ahead(p.team, q.y) * 0.72 + 22)) : toY(p.team, 101); p.vx = p.vy = 0; p.dir = { x: 0, y: p.team ? 1 : -1 }; }
    p.stun = p.burst = p.slide = p.again = 0; p.dive = null;
  }
  Object.assign(b, { x: n.x, y: n.y, z: 0, vx: 0, vy: 0, vz: 0, kind: 'loose', to: -1, off: [], air: false }); s.shot = null; s.charge = null;
  const pick = n.kind === 'goalkick' ? 0 : first ? 9 : n.kind === 'corner' ? (n.x * (n.team ? -1 : 1) < 0 ? 8 : 10) : null;
  let who = pick == null ? null : s.p[n.team * 11 + pick];
  if (!who) for (const p of s.p) if (p.team === n.team && p.slot && (!who || far(p, n) < far(who, n))) who = p;
  if (s.mode === 'match' && n.team === 0 && who.slot) s.me = who.id;
  Object.assign(who, { x: n.x, y: n.y, vx: 0, vy: 0 }); b.owner = b.last = who.id; const g = goalOf(n.team), l = far(who, g) || 1; who.dir = n.kind === 'throw' ? { x: -Math.sign(n.x), y: 0 } : { x: (g.x - who.x) / l, y: (g.y - who.y) / l };
  for (const p of s.p) if (p.team !== n.team && far(p, n) < 6.5) { const d = far(p, n) || 1, ux = d > 0.5 ? (p.x - n.x) / d : 0, uy = d > 0.5 ? (p.y - n.y) / d : n.team ? 1 : -1; p.x = clamp(n.x + ux * 6.5, -WID, WID); p.y = clamp(n.y + uy * 6.5, 1, LEN - 1); p.vx = p.vy = 0; }
  s.set = { kind: n.kind, team: n.team, until: s.t + (n.kind === 'corner' ? 4 : 1.4), by: who.id }; s.fresh = n.kind !== 'free' && !first; s.mind = { t: n.kind === 'corner' ? 1 : 0.7, plan: null }; s.phase = 'live'; s.next = null; s.held = 0;
  for (const t of [0, 1]) s.line[t] = offsideLine(s, t); plan(s);
}
const stop = (s, next, wait = s.T.match.restart) => { s.phase = 'dead'; s.dead = wait; s.next = next; s.charge = null; if (next.kind !== 'kickoff') say(s, 'whistle', { kind: next.kind, team: next.team }); };
const own = (s) => (s.ball.owner >= 0 ? s.p[s.ball.owner] : null);

function drive(p, tx, ty, acc, dt) {
  const dx = tx - p.vx, dy = ty - p.vy, d = hyp(dx, dy), f = d > acc * dt ? (acc * dt) / d : 1;
  p.vx += dx * f; p.vy += dy * f; p.x = clamp(p.x + p.vx * dt, -WID - 1.5, WID + 1.5); p.y = clamp(p.y + p.vy * dt, -1.5, LEN + 1.5);
  const v = hyp(p.vx, p.vy); if (v > 0.5) { const k = Math.min(1, dt * 14), x = p.dir.x + (p.vx / v - p.dir.x) * k, y = p.dir.y + (p.vy / v - p.dir.y) * k, l = hyp(x, y) || 1; p.dir = { x: x / l, y: y / l }; }
}
const seek = (p, x, y, max, acc, dt) => { const dx = x - p.x, dy = y - p.y, d = hyp(dx, dy), f = Math.min(1, d / 0.9) / Math.max(d, 1e-6); drive(p, dx * f * max, dy * f * max, acc, dt); };

function take(s, p, clean = true) { // 공을 잡는다
  const b = s.ball, was = s.p[b.last], T = s.T;
  if (b.off.includes(p.id) && was.team === p.team) { s.stat[p.team].off++; b.off = []; return stop(s, { kind: 'free', team: 1 - p.team, x: p.x, y: clamp(p.y, 6, LEN - 6) }); }
  if (was.team === p.team && was !== p && ['pass', 'lob', 'cross'].includes(b.kind)) { s.stat[p.team].passOk++; s.lastPass = { from: was.id, to: p.id, t: s.t }; }
  if (was.team !== p.team) { s.stat[p.team].won++; if (p.slot) p.tk++; s.lastPass = null; say(s, 'win', { by: p.id }); }
  Object.assign(b, { owner: p.id, last: p.id, z: 0, vx: 0, vy: 0, vz: 0, off: [], to: -1, air: false, kind: 'held' }); s.charge = null; s.shot = null; s.held = 0; s.skillN = 0;
  s.mind = { t: (p.slot ? 0.16 : 0.9) * s.lv[p.team].think * s.rng.range(0.7, 1.3), plan: null }; if (clean) say(s, 'touch', { by: p.id });
  if (s.mode === 'match' && p.team === 0 && p.slot) s.me = p.id;
}
/** 뺏기 한 번. 뒤에서 들어가거나 상대가 막 제친 직후면 잘 안 된다. */
export function tackleOdds(s, d, a) {
  const K = s.T.tackle, away = (a.dir.x * (d.x - a.x) + a.dir.y * (d.y - a.y)) / (far(a, d) || 1);
  return clamp((K.base + (d.r.defend - a.r.dribble) * K.per - (away < -0.3 ? K.behind : 0) - (a.burst > 0 ? K.burst : 0) + (s.charge?.by === a.id ? 0.12 : 0) + E(s, d, 'steal') + (d.id === s.star ? s.T.play.grip : 0) - E(s, a, 'keep')) * s.lv[d.team].tackle, 0.04, 0.85);
}
function tackle(s, d, lunge) {
  const a = own(s), K = s.T.tackle; d.reach = K.cool; if (lunge) d.slide = 0.3;
  if (!a || a.team === d.team || far(a, d) > (lunge ? K.lunge : K.range) || !a.slot || (s.set && s.t < s.set.until - 0.4 && s.set.by === a.id)) { if (lunge) d.stun = K.lungeStun * 0.6; return; }
  if (s.rng.chance(tackleOdds(s, d, a))) {
    say(s, 'tackle', { by: d.id, on: a.id }); a.stun = 0.35;
    if (s.rng.chance(K.clean)) take(s, d); else { const t = Math.atan2(d.dir.y, d.dir.x) + s.rng.range(-1, 1), v = s.rng.range(4, 9); s.ball.last = d.id; kick(s, a, Math.cos(t) * v, Math.sin(t) * v, 0, 'loose'); s.ball.last = d.id; d.again = 0; }
  } else { d.stun = lunge ? K.lungeStun : K.stun * 0.6; say(s, 'miss', { by: d.id }); }
}
function skill(s, p, x, y) { // 제치기: 짧게 치고 나가고, 가까운 수비가 균형을 잃는다
  const K = s.T.skill; if (p.cool > 0) return; p.cool = K.cool * (1 - E(s, p, 'quick')); p.burst = K.time; const l = hyp(x, y); p.bx = l > 0.2 ? x / l : p.dir.x; p.by = l > 0.2 ? y / l : p.dir.y;
  let near = null; for (const q of s.p) if (q.team !== p.team && q.slot && far(p, q) < K.range && (!near || far(p, q) < far(p, near))) near = q;
  say(s, 'skill', { by: p.id }); if (!near) return;
  if (s.rng.chance(clamp((K.stun + (p.r.dribble - near.r.defend) * K.per + E(s, p, 'skill')) * K.repeat ** s.skillN, 0.08, 0.9))) { near.stun = Math.max(near.stun, 0.62); say(s, 'beat', { by: p.id, on: near.id }); } else near.reach = 0;
  s.skillN++;
}
function beginShot(s, p) { if (!s.charge) { s.charge = { by: p.id, t: 0, ...meter(s, p) }; say(s, 'charge', { by: p.id }); } }
function letGo(s, p, err, aim) { const c = s.charge; s.charge = null; shoot(s, p, gradeOf(err, c.half, s.T.shot), aim); s.shot.early = err < 0; }

/** 컴퓨터가 공을 가졌을 때 */
function drivenByAi(s, p, dt) {
  const lv = s.lv[p.team], c = s.charge;
  if (c && c.by === p.id) { c.err ??= s.rng.normal(0, lv.timing); c.t += dt; if (c.t >= c.ideal + c.err) letGo(s, p, c.err, null); return [0.35, null]; }
  if ((s.mind.t -= dt) <= 0) {
    s.mind.t = s.T.ai.think * lv.think * s.rng.range(0.7, 1.3); const d = decide(s, p, lv, s.rng);
    if (!p.slot && d.kind !== 'pass') { const q = s.p.filter((x) => x.team === p.team && x.slot).map((x) => ({ x, o: passOutlook(s, p, x) })).sort((m, n) => n.o.p - m.o.p)[0]; doPass(s, p, q.x, q.o); return [0, null]; }
    if (d.kind === 'shoot') beginShot(s, p); else if (d.kind === 'pass') doPass(s, p, s.p[d.to], d.o); else if (d.kind === 'cross') doPass(s, p, s.p[d.to], undefined, true); else if (d.skill) skill(s, p, d.x, d.y);
    s.mind.plan = d;
  }
  return [1, s.mind.plan?.kind === 'run' ? s.mind.plan : null];
}
/** 발밑으로 줄지 앞 공간으로 줄지, 이어질 확률과 자리의 가치로 정한다. */
export function bestPass(s, p, q) {
  let best = null; for (const space of q.slot >= 6 && ahead(p.team, p.y) < 78 ? [0, 9] : [0]) { const o = passOutlook(s, p, q, space), v = o.p * (0.05 + threat(p.team, o.to.x, o.to.y)); if (!best || v > best.v) best = { v, o }; } return best.o;
}
/** 사람이 누른 '패스'가 갈 곳. 끄는 방향에 가깝고 잘 이어질 동료. 화면에도 같은 동료를 표시한다. */
export function passTarget(s, p, mx = 0, my = 0) {
  const l = hyp(mx, my), ux = l > 0.25 ? mx / l : p.dir.x, uy = l > 0.25 ? my / l : p.dir.y; let best = null;
  for (const q of s.p) {
    if (q.team !== p.team || q === p || !q.slot) continue; const d = far(p, q); if (d < 3 || d > 46) continue;
    const c = ((q.x - p.x) * ux + (q.y - p.y) * uy) / d; if (c < 0.35) continue; const o = bestPass(s, p, q), v = c * 1.5 + o.p * 0.7 - d * 0.008 - (ahead(p.team, q.y) < s.line[p.team] - 0.25 ? 0.7 : 0);
    if (!best || v > best.v) best = { v, q, o };
  }
  return best;
}
const isOff = (s, q) => ahead(q.team, q.y) < s.line[q.team] - 0.25 && !s.fresh;
export { isOff, chance, passOutlook, pressure, decide, meet, own as holder };

function user(s, p, inp, dt) { // 조작 선수. 반환값은 [속도 배율, 방향]
  const T = s.T, has = s.ball.owner === p.id, stick = hyp(inp.mx || 0, inp.my || 0) > 0.12;
  if (!has) {
    if (own(s)?.team !== p.team && inp.a && p.reach <= 0 && p.stun <= 0) tackle(s, p, true);
    s.call = own(s)?.team === p.team && !!inp.b; return stick && s.ball.to !== p.id ? [1, { x: inp.mx, y: inp.my }] : null;
  }
  const c = s.charge;
  if (c) { c.t += dt; if (!inp.a || c.t >= c.end) letGo(s, p, c.t - c.ideal, Math.abs(inp.mx || 0) > 0.3 ? Math.sign(inp.mx) : null); return [T.move.charge * 0.6, stick ? { x: inp.mx, y: inp.my } : null]; }
  if (inp.to >= 0 && inp.to !== p.id && s.p[inp.to]?.team === p.team) { const q = s.p[inp.to]; doPass(s, p, q, bestPass(s, p, q), cornerKick(s) || crossing(p, q)); return [0, null]; }
  if (inp.b) { const o = passTarget(s, p, inp.mx, inp.my) || passTarget(s, p, 0, p.team ? 1 : -1); if (o) { doPass(s, p, o.q, o.o, cornerKick(s) || crossing(p, o.q)); return [0, null]; } }
  if (inp.a && !cornerKick(s)) { beginShot(s, p); return [T.move.charge, null]; }
  if (inp.c) skill(s, p, inp.mx || 0, inp.my || 0);
  return [1, stick ? { x: inp.mx, y: inp.my } : null];
}
const cornerKick = (s) => s.set?.kind === 'corner' && s.ball.owner === s.set.by && s.held < 6 && hyp(s.ball.x, 0) > 28;
const crossing = (p, q) => Math.abs(p.x) > 14 && ahead(p.team, p.y) < 26 && Math.abs(q.x) < 10 && ahead(p.team, q.y) < 17;

/** inp: {mx,my 이동, a 슛(누르고 떼기)·뺏기, b 패스·달라고 하기, c 제치기, to 누른 동료 번호, sw 선수 바꾸기}. null이면 컴퓨터가 대신한다. */
export function step(s, inp, dt = DT) {
  const T = s.T, b = s.ball; s.events.length = 0;
  if (s.phase === 'over') return s;
  s.t += dt;
  if (s.phase === 'dead') { s.dead -= dt; for (const p of s.p) { if (p.dive) dive(s, p, dt); else drive(p, p.vx * 0.9, p.vy * 0.9, 9, dt); } moveBall(s, dt); if (b.kind === 'shot' && s.shot?.goal) net(s); if (s.dead <= 0) { if (s.clock <= 0 || s.mode === 'clutch') s.phase = 'over'; else place(s, s.next); } return s; }
  s.clock = Math.max(0, s.clock - dt);
  if (--s.tick <= 0) { s.tick = 6; for (const t of [0, 1]) s.line[t] = offsideLine(s, t); plan(s); if (s.mode === 'match') choose(s); }
  if (s.fresh && (b.owner < 0 || s.held > 3)) s.fresh = false;
  if (s.mode === 'match' && inp?.sw) swap(s);
  const h = own(s), me = inp ? s.p[s.me] : null; if (h) { s.stat[h.team].hold += dt; s.held += dt; }
  for (const p of s.p) {
    p.stun = Math.max(0, p.stun - dt); p.cool = Math.max(0, p.cool - dt); p.again = Math.max(0, p.again - dt); p.reach = Math.max(0, p.reach - dt); p.slide = Math.max(0, p.slide - dt);
    if (p.dive) { dive(s, p, dt); continue; }
    const lv = s.lv[p.team], tired = 1 - T.move.tired * s.energy * (1.45 - p.r.power / 100), max = maxSpeed(p, T) * (p.team ? lv.speed : 1) * tired * (1 + E(s, p, 'speed')) * (p.stun > 0 ? 0.14 : 1), has = b.owner === p.id;
    let r = p === me ? user(s, p, inp, dt) : has ? drivenByAi(s, p, dt) : null;
    if (s.phase !== 'live') return s;
    if (p.burst > 0) { p.burst -= dt; drive(p, p.bx * max * T.skill.boost, p.by * max * T.skill.boost, 40, dt); continue; }
    if (r) { const m = max * r[0] * (b.owner === p.id ? T.move.ball + (p.r.dribble - 75) * 0.002 : 1), q = r[1], l = q ? Math.max(1, hyp(q.x, q.y)) : 1; q ? drive(p, (q.x / l) * m, (q.y / l) * m, T.move.accel, dt) : drive(p, 0, 0, T.move.accel * 0.8, dt); } else seek(p, p.go.x, p.go.y, max * p.go.v, T.move.accel, dt);
  }
  bodies(s);
  const a = own(s);
  if (a) { // 컴퓨터 수비의 뺏기. 공이 발에서 멀어지는 순간을 노린다
    b.x = a.x + a.dir.x * (0.55 + 0.25 * touchOut(s)); b.y = a.y + a.dir.y * (0.55 + 0.25 * touchOut(s)); b.z = 0;
    for (const d of s.p) if (d.team !== a.team && d.slot && d !== me && d.reach <= 0 && d.stun <= 0 && far(a, d) < T.tackle.range) { d.reach = T.ai.tackleEvery * s.rng.range(0.6, 1.4) / s.lv[d.team].tackle; if (s.rng.chance(0.55)) { tackle(s, d, false); break; } }
    if (own(s) && a.slot === 0) b.z = 0.9;
    if (s.ball.owner >= 0 && (Math.abs(b.x) > WID + 0.4 || b.y < -0.4 || b.y > LEN + 0.4)) { b.owner = -1; b.kind = 'loose'; b.last = a.id; }
  } else { moveBall(s, dt); loose(s); }
  if (s.phase === 'live') lines(s);
  if (s.phase === 'live' && s.clock <= 0 && b.kind !== 'shot') { s.phase = 'over'; say(s, 'end'); }
  return s;
}
/** 승부차기 한 번. 차는 쪽이 우리면 슛을, 상대면 골키퍼가 뛸 방향을 고른다. */
export function setPen(s, kicker, guard) {
  for (const p of s.p) Object.assign(p, { x: (p.slot - 5) * 2.2, y: p.team ? 56 : 50, vx: 0, vy: 0, dive: null });
  const k = s.p[kicker], g = s.p[guard], top = k.team === 0; Object.assign(k, { x: 0, y: top ? 12.2 : LEN - 12.2, dir: { x: 0, y: top ? -1 : 1 } }); Object.assign(g, { x: 0, y: top ? 0.4 : LEN - 0.4, dir: { x: 0, y: top ? 1 : -1 } });
  Object.assign(s.ball, { x: 0, y: top ? 11 : LEN - 11, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, last: k.id, kind: 'spot' }); s.mode = 'pen'; s.me = top ? k.id : g.id; s.pen = { by: k.id, guess: 0, wait: s.rng.range(1.1, 1.9), aim: s.rng.chance(0.5) ? 1 : -1, end: 0 }; s.set = null; s.charge = null; s.clock = 30;
}
export function stepPen(s, inp, dt = DT) {
  s.events.length = 0; s.t += dt; const P = s.pen, k = s.p[P.by], b = s.ball; if (s.out) { P.end += dt; for (const p of s.p) if (p.dive) dive(s, p, dt); moveBall(s, dt); if (s.shot?.goal) net(s); return s; }
  if (b.kind === 'spot') {
    if (k.team === 0) {
      if (!s.charge && inp?.a) beginShot(s, k); else if (s.charge) { const c = s.charge; c.t += dt; if (!inp?.a || c.t >= c.end) { P.guess = s.rng.chance(0.12) ? 0 : s.rng.chance(0.5) ? 1 : -1; k.dir = { x: 0, y: -1 }; letGo(s, k, c.t - c.ideal, Math.abs(inp?.mx || 0) > 0.3 ? Math.sign(inp.mx) : s.rng.chance(0.5) ? 0.35 : -0.35); } }
    } else if ((P.wait -= dt) <= 0) { P.guess = Math.abs(inp?.mx || 0) > 0.3 ? Math.sign(inp.mx) : 0; shoot(s, k, s.rng.chance(0.7) ? 'good' : 'ok', P.aim * (s.rng.chance(0.15) ? 0.2 : 1)); }
    return s;
  }
  for (const p of s.p) if (p.dive) dive(s, p, dt); moveBall(s, dt); const was = s.shot; if (b.kind === 'shot') { s.clock = 30; lines(s); }
  if (was.goal || was.wide || was.done || b.kind !== 'shot' || s.phase === 'dead') { s.phase = 'live'; s.out = { goal: !!was.goal, kind: was.goal ? 'goal' : was.save ? 'save' : 'wide' }; }
  return s;
}
export const touchOut = (s) => Math.max(0, Math.sin(s.t * 9)); // 공을 치고 나가는 박자
function dive(s, p, dt) { const d = p.dive; d.t += dt; if (d.t > d.wait) { const left = Math.max(dt, d.end - d.t), v = clamp((d.x - p.x) / left, -9, 9); p.x += v * dt; p.vx = v; p.vy = 0; } if (d.t > d.end + 0.55) p.dive = null; }
function bodies(s) { // 서로 겹치지 않게 민다
  const r = s.T.move.body; for (let i = 0; i < 22; i++) for (let j = i + 1; j < 22; j++) { const a = s.p[i], c = s.p[j], dx = a.x - c.x, dy = a.y - c.y; if (dx > r || dx < -r || dy > r || dy < -r) continue; const d = hyp(dx, dy); if (d >= r || d < 1e-6) continue; const k = (r - d) / d / 2, w = a.id === s.ball.owner ? 1.4 : c.id === s.ball.owner ? 0.6 : 1; a.x += dx * k * w; a.y += dy * k * w; c.x -= dx * k * (2 - w); c.y -= dy * k * (2 - w); }
}
function loose(s) { // 흐르는 공에 누가 닿는지
  const b = s.ball, T = s.T, v = hyp(b.vx, b.vy), last = s.p[b.last];
  if (b.air && b.vz < 0 && b.z < T.ball.head && b.z > 1.1 && b.contest !== b.flight) {
    const w = aerial(s); if (w) { b.contest = b.flight; return header(s, w); }
  }
  for (const p of s.p) {
    const d = far(p, b); if (d > 1.6 || p.again > 0 || p.stun > 0.3 || p.tried === b.flight) continue;
    if (b.kind === 'shot') { // 몸으로 막기. 골키퍼는 lines에서 처리한다
      if (p.team === last.team || !p.slot || d > T.shot.blockWide || b.z > 1.9 || !s.shot) continue; p.tried = b.flight;
      if (s.rng.chance(T.shot.block + E(s, p, 'wall'))) { const t = s.rng.range(0, 6.28); say(s, 'block', { by: p.id }); s.shot.blocked = true; s.stat[last.team].on -= s.shot.on ? 1 : 0; const q = s.p.find((x) => x.dive); if (q) q.dive = null; kick(s, p, Math.cos(t) * 5, Math.sin(t) * 5, 2, 'loose'); p.again = 0.2; return; }
      continue;
    }
    if (b.z > (p.slot ? 1.2 : T.ball.head) || d > (p.slot ? T.ball.reach : inBox(p) ? T.ball.gkReach : 0.6)) continue;
    const pal = p.team === last.team, hit = clamp(b.to === p.id ? T.touch.mate + (p.r.dribble - 75) * 0.003 : pal || b.kind === 'loose' ? 0.92 : T.touch.base + (p.r.defend - 72) * T.touch.per - (v - 12) * T.touch.fast + E(s, p, 'read'), 0.06, 0.99);
    if (!p.slot || s.rng.chance(hit)) return take(s, p); p.tried = b.flight; if (b.to === p.id) { b.vx *= 0.45; b.vy *= 0.45; b.kind = 'loose'; } // 받다가 흘렸다
  }
}
const inBox = (p) => Math.abs(p.x) < 20 && (p.team ? p.y < 16.5 : p.y > LEN - 16.5);
function header(s, p) {
  if (!p.slot) return take(s, p); const g = goalOf(p.team), d = far(p, g), b = s.ball;
  if (b.off.includes(p.id)) return take(s, p);
  if (d < 13) { const c = chance(s, p, 'ok', true); if (c > 0.03) { p.x = b.x - 0.2; if (s.p[b.last].team === p.team) { s.stat[p.team].passOk++; s.lastPass = { from: b.last, to: p.id, t: s.t }; } return shoot(s, p, s.rng.chance(0.5) ? 'good' : 'ok', null, true); } }
  if (ahead(1 - p.team, p.y) < 24) { const x = s.rng.range(-1, 1); kick(s, p, x * 9, (p.team ? 1 : -1) * 12, 5, 'loose', 1.8); return say(s, 'clear', { by: p.id }); } // 걷어 낸다
  take(s, p);
}
function net(s) { // 골이 된 공은 그물 안에 머문다
  const b = s.ball, P = s.T.pitch, back = b.y < LEN / 2 ? -1.7 : LEN + 1.7, side = P.goalHalf - 0.12, roof = P.goalH - 0.12;
  if (b.y < LEN / 2 ? b.y < back : b.y > back) { b.y = back; b.vx *= 0.2; b.vy = 0; }
  if (Math.abs(b.x) > side) { b.x = Math.sign(b.x) * side; b.vx = 0; }
  if (b.z > roof) { b.z = roof; b.vz = Math.min(0, b.vz); }
}
function lines(s) {
  const b = s.ball, P = s.T.pitch, S = s.shot;
  if (b.kind === 'shot' && (!S || s.t - S.t0 > S.t + 0.7)) b.kind = 'loose';
  if (b.kind === 'shot' && S) {
    const gk = s.p[S.team ? 0 : 11], top = S.team === 0, reach = top ? b.y <= Math.max(0.35, gk.y - 0.3) : b.y >= Math.min(LEN - 0.35, gk.y + 0.3);
    if (S.save && reach) {
      const hold = s.rng.chance(s.T.keeper.hold - Math.max(0, hyp(b.vx, b.vy) - 22) * 0.03); s.stat[gk.team].save++; gk.sv++; gk.x = b.x; say(s, 'save', { by: gk.id, hold }); S.done = true;
      if (hold) { gk.dive = null; take(s, gk, false); s.mind.t = 1.1; } else { const out = Math.sign(b.x - 0.01) || 1; kick(s, gk, out * s.rng.range(6, 11), (top ? 1 : -1) * s.rng.range(-12, 7), 2.5, 'loose', Math.max(0, b.z)); gk.again = 0.7; } return;
    }
    if ((b.y < 0 || b.y > LEN) && Math.abs(b.x) < P.goalHalf && b.z < P.goalH && (b.y < 0) === top) return goal(s, S);
    if ((b.y < 0 || b.y > LEN) && !S.wide) { S.wide = true; say(s, 'wide', { by: S.by }); }
  }
  const t = s.p[b.last].team;
  if (Math.abs(b.x) > WID + 0.12) return stop(s, { kind: 'throw', team: 1 - t, x: Math.sign(b.x) * (WID - 0.2), y: clamp(b.y, 1, LEN - 1) });
  if (b.y < -0.12 || b.y > LEN + 0.12) {
    const atk = b.y < 0 ? 0 : 1; if (t === atk) stop(s, { kind: 'goalkick', team: 1 - atk, x: Math.sign(b.x || 1) * 6, y: toY(atk, 6) });
    else { s.stat[atk].corner++; stop(s, { kind: 'corner', team: atk, x: Math.sign(b.x || 1) * (WID - 0.4), y: toY(atk, 0.4) }); }
  }
}
function goal(s, S) {
  const p = s.p[S.by], L = s.lastPass, help = L && L.to === p.id && s.t - L.t < 9 && L.from !== p.id ? L.from : -1; S.goal = S.done = true; p.g++; if (help >= 0) s.p[help].a++; s.stat[S.team].goals++;
  s.log.push({ team: S.team, by: p.id, help, left: s.clock }); say(s, 'goal', { by: p.id, help, team: S.team }); stop(s, { kind: 'kickoff', team: 1 - S.team, x: 0, y: LEN / 2 }, s.T.match.goalWait);
}
/** 수비할 때 조작 선수를 공에 가까운 선수로 자동으로 바꾼다. 자주 튀지 않게 확실히 나을 때만. */
function choose(s) {
  const b = s.ball, h = own(s); if (h?.team === 0) return; if (b.owner < 0 && b.to >= 0 && s.p[b.to].team === 0 && s.p[b.to].slot) { s.me = b.to; return; }
  const g = goalOf(1), cost = (p) => (h ? far(p, h) + (far(p, g) > far(h, g) + 1 ? 4 : 0) : meet(s, p).t * 7) + (p.stun > 0.2 ? 4 : 0); let best = s.p[s.me], v = cost(best) - (h ? 3.5 : 2.5);
  if (s.hold > s.t) return; for (const p of s.p) if (p.team === 0 && p.slot) { const c = cost(p); if (c < v) { v = c; best = p; } } s.me = best.id;
}
function swap(s) { // 버튼으로 바꾸기: 공에 가까운 순서로 다음 선수
  const h = own(s); if (h?.team === 0) return; const at = h || s.ball, l = s.p.filter((p) => p.team === 0 && p.slot).sort((a, c) => far(a, at) - far(c, at)); s.me = (l[0].id === s.me ? l[1] : l[0]).id; s.hold = s.t + 1.6; say(s, 'switch', { to: s.me });
}
export const seatPos = (i) => SLOT_POS[i];

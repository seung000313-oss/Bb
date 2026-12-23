// 공의 움직임, 패스, 슛, 골키퍼. 화면은 여기서 정한 위치를 그대로 그린다.
import { ahead, clamp, far, goalOf, hyp, lane, maxSpeed } from './pitch.mjs';

const G = 9.8, sig = (v) => 1 / (1 + Math.exp(-v));
export const E = (s, p, k) => (p.id === s.star ? s.eff[k] || 0 : 0);
export const say = (s, type, extra) => s.events.push({ type, ...extra });
/** 땅볼이 t초 뒤에 간 거리와, 거리 d까지 걸리는 시간 */
export const rolled = (v, t, k) => (v / k) * (1 - Math.exp(-k * t));
export const rollTime = (v, d, k) => { const q = 1 - (d * k) / v; return q > 0.05 ? -Math.log(q) / k : 9; };
export const passSpeed = (d, T) => clamp(T.pass.base + T.pass.per * d, T.pass.min, T.pass.max);

export function moveBall(s, dt) {
  const b = s.ball, T = s.T.ball;
  if (b.owner >= 0) return;
  b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt;
  if (b.z > 0 || b.vz > 0) {
    b.z += b.vz * dt; b.vz -= G * dt;
    if (b.z <= 0) { b.z = 0; if (b.vz < -1.6) { b.vz = -b.vz * T.bounce; b.vx *= T.grass; b.vy *= T.grass; } else b.vz = 0; }
  } else { const k = Math.exp(-T.ground * dt); b.vx *= k; b.vy *= k; }
}
/** 공을 놓아준다. kind: pass, lob, cross, shot, loose */
export function kick(s, p, vx, vy, vz, kind, z = 0) {
  Object.assign(s.ball, { x: p.x + p.dir.x * 0.5, y: p.y + p.dir.y * 0.5, z, vx, vy, vz, owner: -1, last: p.id, kind, t: 0, flight: s.ball.flight + 1, to: -1, off: [], air: kind === 'lob' || kind === 'cross' });
  p.again = s.T.touch.again; s.charge = null; s.skillN = 0;
}
/** 지금 p가 받는 압박 0~1 */
export function pressure(s, p) {
  let m = 9; for (const q of s.p) if (q.team !== p.team && q.stun <= 0) m = Math.min(m, far(p, q));
  return clamp((s.T.shot.pressRange - m) / (s.T.shot.pressRange - 0.7), 0, 1);
}

/** 패스가 이어질 확률과 도착점. space는 앞 공간으로 찔러 주는 거리. AI, 봇, 화면 표시가 같이 쓴다. */
export function passOutlook(s, a, b, space = 0) {
  const T = s.T, g = goalOf(a.team), gl = Math.max(1, far(b, g)), v0 = far(a, b);
  const t0 = v0 / 15, bx = clamp(b.x + b.vx * t0 * 0.8 + ((g.x - b.x) / gl) * space * 0.35, -32.5, 32.5), by = clamp(b.y + b.vy * t0 * 0.8 + ((g.y - b.y) / gl) * space, 2, 103), to = { x: bx, y: by };
  const d = Math.max(1, far(a, to)), v = passSpeed(d, T), fly = rollTime(v, d, T.ball.ground);
  let low = 1, near = 99;
  for (const q of s.p) {
    if (q.team === a.team) continue;
    const l = lane(q, a, to), tq = rollTime(v, d * l.k, T.ball.ground), run = Math.max(0, tq - 0.25) * maxSpeed(q, T) * 0.62 + 0.75;
    if (l.k > 0.06) low = Math.min(low, sig((l.d - run) * 1.9 + 0.7));
    near = Math.min(near, far(q, to) / maxSpeed(q, T));
  }
  const mine = far(b, to) / maxSpeed(b, T), race = sig((near - Math.max(mine, fly * 0.6)) * 3.2 + 1.4);
  const lob = d > T.pass.lobFrom && low < 0.5, base = lob ? Math.max(low, 0.52 - (d - 20) * 0.007) : low;
  const p = clamp(base * race * (0.9 + (a.r.pass - 75) * 0.004 + E(s, a, 'vision')) * (1 - pressure(s, a) * 0.12), 0.03, 0.98);
  return { p, to, d, v, lob, space };
}
export function doPass(s, a, b, o = passOutlook(s, a, b), cross = false) {
  const T = s.T, P = T.pass, sd = Math.max(0.012, P.sd - (a.r.pass - 60) * P.per75 - E(s, a, 'vision') * 0.1) * (1 + pressure(s, a) * 0.6), ang = Math.atan2(o.to.y - a.y, o.to.x - a.x) + s.rng.normal(0, sd * 0.55);
  const lob = cross || o.lob, off = s.p.filter((q) => q.team === a.team && q.id !== a.id && ahead(a.team, q.y) < s.line[a.team] - 0.25 && !s.fresh).map((q) => q.id);
  a.dir = { x: Math.cos(ang), y: Math.sin(ang) };
  if (lob) { const t = clamp(o.d / 17, 0.75, 1.9), v = (o.d * s.rng.normal(1, sd * 0.7)) / t; kick(s, a, Math.cos(ang) * v, Math.sin(ang) * v, (G * t) / 2 + (cross ? 1.6 : 0.3) / t, cross ? 'cross' : 'lob'); } else { const v = o.v * s.rng.normal(1, sd * 0.5); kick(s, a, Math.cos(ang) * v, Math.sin(ang) * v, 0, 'pass'); }
  Object.assign(s.ball, { to: b.id, off, aim: o.to }); s.stat[a.team].pass++; s.from = a.id; say(s, 'pass', { by: a.id, to: b.id, cross, lob });
}

/** 슛 버튼을 떼야 하는 시각과 초록 구간. 멀수록 오래 누른다. */
export function meter(s, p) {
  const S = s.T.shot, d = far(p, goalOf(p.team));
  return { ideal: clamp(S.idealBase + d * S.idealPer, S.idealMin, S.idealMax), half: (S.half + (p.r.shot - 70) * S.halfPer) * (1 + E(s, p, 'green')) * (1 - pressure(s, p) * 0.3), end: S.idealMax + 0.22 };
}
export const gradeOf = (err, half, S) => { const e = Math.abs(err); return e <= half ? 'perfect' : e <= half * S.good ? 'good' : e <= half * S.ok ? 'ok' : 'bad'; };
const spread = (s, p, grade, head) => {
  const S = s.T.shot, skill = head ? (p.r.shot + p.r.power) / 2 : p.r.shot;
  return Math.max(S.sdMin, S.sd - (skill - 65) * S.sdPer) * S.grade[grade] * (1 + pressure(s, p) * S.press * (1 - E(s, p, 'cool'))) * (1 + (hyp(p.vx, p.vy) / 8) * S.moving) * (head ? 1.5 : 1) * (s.star < 0 || p.team ? 1 : p.id === s.star ? s.T.play.focus : s.T.play.nerve); // 승부처: 나는 집중하고 동료는 조금 떤다
};
const keeperOf = (s, team) => s.p[team ? 0 : 11]; // team이 상대할 골키퍼
/** 골키퍼가 그 지점을 막을 확률 */
function saveChance(s, gk, x, z, t, soft = 0) {
  const K = s.T.keeper, reach = K.reach + Math.max(0, t - K.react) * (K.dive + (gk.r.defend - 70) * K.divePer);
  return clamp(sig((reach - Math.abs(x - gk.x)) * K.soft) - Math.max(0, z - 1.5) * 0.22 - soft, K.min, K.max);
}
/** 지금 때리면 골이 될 확률의 어림값. AI, 봇, 화면이 같이 쓴다. */
export function chance(s, p, grade = 'good', head = false) {
  const g = goalOf(p.team), d = Math.max(2, far(p, g)), gk = keeperOf(s, p.team), P = s.T.pitch, side = gk.x > 0 ? -1 : 1, aim = side * P.goalHalf * s.T.shot.corner;
  const view = Math.abs(g.y - p.y) / d, sd = spread(s, p, grade, head) * d / Math.max(0.35, view), on = clamp(1 / (1 + (sd / (P.goalHalf - Math.abs(aim) + 0.35)) ** 1.6), 0.03, 0.97);
  const v = head ? 13 : s.T.shot.speedMin + 9 + p.r.shot * 0.06, save = saveChance(s, gk, aim, 0.9, d / v);
  let clear = 1;
  for (const q of s.p) if (q.team !== p.team && q !== gk) { const l = lane(q, p, g); if (l.d < 0.9 && l.k > 0.02 && l.k * d < s.T.shot.blockDepth + 3) clear *= 1 - s.T.shot.block; }
  return clamp(on * (1 - save) * clear, 0.002, 0.95);
}
/** 슛. aim은 -1~1(골문 왼쪽~오른쪽)이나 null. 막힐지는 공이 손에 닿을 때가 아니라 떠날 때 정해, 골키퍼의 몸이 그 결과대로 움직인다. */
export function shoot(s, p, grade, aim = null, head = false) {
  const T = s.T, S = T.shot, P = T.pitch, g = goalOf(p.team), gk = keeperOf(s, p.team), d = Math.max(1, far(p, g)), xg = chance(s, p, grade, head), press = pressure(s, p);
  const side = aim ?? (gk.x > 0.15 ? -1 : gk.x < -0.15 ? 1 : p.x > 0 ? -1 : 1), tx = side * P.goalHalf * S.corner, sd = spread(s, p, grade, head);
  const ang = Math.atan2(g.y - p.y, tx - p.x) + s.rng.normal(0, sd), v = (head ? 12 : S.speedMin + S.speedPer * clamp(0.45 + d * 0.012 + (p.r.shot - 70) * 0.004, 0.4, 1)) * (1 + E(s, p, 'power'));
  const run = Math.abs(g.y - p.y) / Math.max(0.2, Math.abs(Math.sin(ang))), t = run / v, z0 = head ? 1.9 : 0.1, zt = Math.max(0.12, s.rng.normal(head ? 0.8 : 0.95, 0.35 + sd * d * 0.28)), vz = (zt - z0 + 0.5 * G * t * t) / t;
  p.dir = { x: Math.cos(ang), y: Math.sin(ang) };
  kick(s, p, Math.cos(ang) * v, Math.sin(ang) * v, vz, 'shot', z0);
  const cx = s.ball.x + Math.cos(ang) * v * t, on = Math.abs(cx) < P.goalHalf && zt < P.goalH;
  const save = on && s.rng.chance(s.pen ? (Math.abs(cx - s.pen.guess * 2.3) < 1.7 ? s.T.keeper.guess : 0.04) : saveChance(s, gk, cx, zt, t, E(s, p, 'finish') * (d < 17 ? 1 : 0.4)));
  s.shot = { by: p.id, team: p.team, xg, on, save, cx, zt, t, grade, press, d, head, t0: s.t };
  gk.dive = { x: save ? cx : on ? cx * 0.62 + gk.x * 0.38 : gk.x + clamp(cx - gk.x, -2.2, 2.2) * 0.7, z: Math.min(2.2, zt), t: 0, wait: T.keeper.react, end: Math.max(T.keeper.react + 0.08, t) };
  if (s.pen && !save) gk.dive.x = s.pen.guess * 2.4;
  const st = s.stat[p.team]; st.shots++; st.xg += xg; p.sh++; if (on) { st.on++; }
  say(s, 'shot', { by: p.id, grade, on });
}
/** 날아온 공을 다툰다. 가장 좋은 자리에서 높이 뜨는 선수가 이긴다. */
export function aerial(s) {
  const b = s.ball, near = s.p.filter((p) => p.stun <= 0 && p.again <= 0 && far(p, b) < (p.slot ? 1.7 : 2.8)); if (!near.length) return null;
  let best = null, v = -1e9;
  for (const p of near) { const q = p.slot ? p.r.power * 0.35 + p.h * 0.28 + E(s, p, 'head') * 40 : p.r.defend * 0.55 + 28, n = q - far(p, b) * 9 + s.rng.normal(0, 8); if (n > v) { v = n; best = p; } }
  return best;
}

// 한 장면을 그린다. 위치는 모두 판정 상태(core/five/play.mjs)에서 읽는다.
import { ballPos, jumpHeight, me, passOutlook } from '../../core/five/play.mjs';
import { drawBall, createArena } from './arena.mjs';
import { drawPerson, movePose, newPose, shadow } from './people.mjs';
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ACCENT = '#f2641e';

/** 인물을 키워 그린 만큼 손에 든 공도 들어 올린다. 림에 닿는 순간에는 판정 위치와 같다. */
function handBall(s, size) {
  const b = ballPos(s), S = s.shot; if (!S || (s.phase !== 'gather' && s.phase !== 'flight') || S.blocked) return b;
  const k = s.phase === 'gather' ? clamp(S.t / S.ideal, 0, 1) ** 2 : 1 - clamp(S.t / S.flight.T, 0, 1);
  return { ...b, z: b.z + (size - 1) * 2.1 * k };
}
export function createScene(cam, court, ourColor) {
  const arena = createArena(cam, court, ourColor);
  let poses = new Map(), spin = 0, swish = 0, hype = 0, time = 0, pops = [], ready = null, last = null;
  const reset = (s, kits) => { poses = new Map(); for (const a of [...s.off, ...s.def]) poses.set(a, newPose(a)); last = kits; swish = 0; pops = []; ready = null; cam.c.zoom = 1; };
  const holderOf = (s) => (s.holder >= 0 ? s.off[s.holder] : s.shot && s.phase !== 'live' ? s.off[s.shot.by] : null);

  function pose(s, a, ball) { // 지금 해야 할 자세
    const T = s.T, h = holderOf(s), offence = a.team === 0, gather = s.phase === 'gather' && s.shot.by === a.id && offence, shooter = s.phase === 'flight' && s.shot.by === a.id && offence;
    const face = (x, y) => Math.atan2(y - a.y, x - a.x), w = { ang: 0, lift: 0, up: 0, low: 0, lean: 0, joy: 0, fast: false }, v = Math.hypot(a.vx, a.vy), over = s.phase === 'dead' ? s.out : null;
    if (offence) {
      w.ang = a === h && s.phase === 'live' && v > 1.2 ? Math.atan2(a.vy, a.vx) : a === h || shooter ? face(0, T.court.hoopY) : v > 1 ? Math.atan2(a.vy, a.vx) : face(ball.x, ball.y);
      if (gather) { const k = clamp(s.shot.t / s.shot.ideal, 0, 1.6); w.low = k < 0.35 ? 0.9 : 0; w.lift = k < 0.35 ? 0 : 0.34 * Math.sin(Math.min(1, (k - 0.35) / 0.65) * Math.PI * 0.5); w.fast = true; }
      if (shooter) { w.lift = Math.max(0, 0.34 - s.shot.t * 1.1); w.up = s.shot.t < 0.45 ? 1 : 0; w.fast = true; }
      if (a === h && s.phase === 'live') w.low = a.burst > 0 ? 1 : 0.45;
    } else {
      const man = a.id === 0 || s.helper === a.id ? s.off[0] : s.off[a.id];
      w.ang = v > 3.2 && s.phase !== 'gather' ? Math.atan2(a.vy, a.vx) : man === h ? face(man.x, man.y) : face((man.x + ball.x) / 2, (man.y + ball.y) / 2);
      w.low = man === h && s.phase !== 'flight' ? 0.9 : 0.35; if (a.stun > 0.15) { w.low = 1.3; }
      if (a.jump >= 0) { w.lift = jumpHeight(a, T); w.up = 1; w.low = 0; w.fast = true; }
    }
    if (over && s.deadT > 0.12) { const won = over.pts > 0 === offence; w.joy = won && (over.by === a.id || a.id % 2 === 0 || !offence) ? 1 : 0; if (!won) w.low = 0.3; }
    return w;
  }

  function update(s, dt, calm) {
    time += dt; const b = ballPos(s), v = last?.ball ? Math.hypot(b.x - last.ball.x, b.y - last.ball.y) : 0; last = { ...last, ball: b };
    spin += s.phase === 'flight' ? dt * -9 : v * 2.2;
    for (const a of [...s.off, ...s.def]) movePose(poses.get(a), a, pose(s, a, b), dt);
    swish = Math.max(0, swish - dt * 2.6); hype += ((s.phase === 'dead' && s.out.pts > 0 === (s.side === 'off') ? 1 : s.phase === 'flight' ? 0.25 : 0) - hype) * (1 - Math.exp(-dt * 5));
    pops = pops.filter((p) => (p.t += dt) < p.life);
    const c = cam.c, close = s.phase === 'gather' || s.phase === 'flight' || (s.phase === 'dead' && s.deadT < 1), goal = calm ? 1 : close ? (c.size > 1.3 ? 1.1 : 1.16) : 1, who = holderOf(s) || me(s);
    if (c.zoom < 1.001) { c.zx = c.w / 2 + (cam.at(who.x, who.y, 0)[0] - c.w / 2) * 2; c.zy = cam.at(0, 1.6, 2)[1]; } // 던지는 선수가 화면 밖으로 밀리지 않는 점을 기준으로 다가간다
    c.zoom += (goal - c.zoom) * (1 - Math.exp(-dt * (close ? 3.2 : 7))); if (Math.abs(c.zoom - 1) < 0.002) c.zoom = 1;
    c.shake = calm ? 0 : c.shake * Math.exp(-dt * 9) * -1; if (Math.abs(c.shake) < 0.3) c.shake = 0;
  }
  const pop = (x, y, z, kind) => pops.push({ x, y, z, kind, t: 0, life: 0.7 });
  function on(type, s, calm) {
    if (type === 'make') { swish = 1; pop(0, 1.6, 2.7, 'make'); if (!calm) cam.c.shake = 5; }
    if (type === 'block' && !calm) cam.c.shake = 9;
    if (type === 'release' && s.shot.grade === 'perfect') pop(s.off[s.shot.by].x, s.off[s.shot.by].y, 2.6, 'spark');
  }

  function targets(s) { // 패스할 수 있는 동료의 화면 위치
    if (s.side !== 'off' || s.phase !== 'live') return [];
    return [1, 2, 3, 4].map((i) => { const a = s.off[i], q = cam.at(a.x, a.y, (a.h / 100) * cam.c.size + 0.35), f = cam.at(a.x, a.y, 1); return { i, x: q[0], y: q[1], bx: f[0], by: f[1], u: q[2], open: passOutlook(s, i).open }; });
  }

  function draw(g, s, dt, { calm, showMeter }) {
    update(s, dt, calm);
    const b = handBall(s, cam.c.size), mine = me(s), h = holderOf(s), T = s.T, clock = s.clock;
    arena.crowd(g, time, calm ? 0 : hype); arena.floor(g);
    for (const a of [...s.off, ...s.def]) shadow(g, cam, a.x, a.y, 0.36 * cam.c.size, poses.get(a).lift);
    shadow(g, cam, b.x, b.y, 0.14 * cam.c.size, b.z);
    arena.path(g, arena.ring(mine.x, mine.y, 0.52 * cam.c.size), 0.1, ACCENT); // 내 선수
    const list = [{ y: -1.2, f: () => arena.hoopBack(g, clock) }, { y: arena.hoopY + 0.3, f: () => arena.hoopFront(g, swish) }];
    for (const a of [...s.off, ...s.def]) {
      const has = a === h && ['live', 'gather', 'caught'].includes(s.phase), fake = has && s.ai?.fakeT > 0;
      list.push({ y: a.y, f: () => drawPerson(g, cam, a, poses.get(a), last.kits(a), { hold: has ? [b.x, b.y, b.z] : null, both: has && (s.phase !== 'live' || fake), guard: a.team === 1 }) });
    }
    const ballY = h && s.phase !== 'flight' ? h.y + (Math.sin(poses.get(h).ang) > 0 ? 0.05 : -0.02) : b.y; // 등을 돌린 선수의 공은 몸 뒤에 가린다
    list.push({ y: ballY, f: () => drawBall(g, cam, b, spin) });
    list.sort((p, q) => p.y - q.y).forEach((p) => p.f());
    for (const p of pops) { // 짧은 반응
      const q = cam.at(p.x, p.y, p.z), k = p.t / p.life, n = p.kind === 'make' ? 12 : 8; g.strokeStyle = p.kind === 'make' ? '#fff' : '#58d08a'; g.globalAlpha = 1 - k; g.lineWidth = 3; g.beginPath();
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU, r0 = q[2] * (0.35 + k * 0.7), r1 = r0 + q[2] * 0.3 * (1 - k); g.moveTo(q[0] + Math.cos(a) * r0, q[1] + Math.sin(a) * r0); g.lineTo(q[0] + Math.cos(a) * r1, q[1] + Math.sin(a) * r1); } g.stroke(); g.globalAlpha = 1;
    }
    for (const t of targets(s)) { // 빈 동료는 꽉 찬 화살표, 막힌 동료는 빈 고리
      const r = Math.max(7, t.u * 0.27), y = t.y - r - 2 + (t.open && !calm ? Math.sin(time * 8) * 2 : 0);
      if (t.open) { g.fillStyle = '#1e9e5a'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(t.x - r, y - r * 0.9); g.lineTo(t.x + r, y - r * 0.9); g.lineTo(t.x, y + r * 0.8); g.closePath(); g.fill(); g.stroke(); } else { g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.beginPath(); g.arc(t.x, y - 1, r * 0.42, 0, TAU); g.stroke(); }
    }
    const top = cam.at(mine.x, mine.y, (mine.h / 100) * cam.c.size + 0.3 + poses.get(mine).lift);
    if (!['gather', 'flight', 'dead'].includes(s.phase)) { g.fillStyle = ACCENT; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(top[0] - 7, top[1] - 12); g.lineTo(top[0] + 7, top[1] - 12); g.lineTo(top[0], top[1] - 3); g.closePath(); g.stroke(); g.fill(); }
    if (showMeter && s.phase === 'gather' && s.shot.by === 0 && s.side === 'off') meter(g, s, mine);
  }
  function meter(g, s, a) { // 막대가 초록에 닿을 때 손을 뗀다. 초록 폭은 판정값 그대로다.
    const c = cam.c, q = cam.at(a.x, a.y, 1.3), H = Math.min(150, c.h * 0.32), W = 18, x = q[0] + (q[0] > c.w * 0.62 ? -1 : 1) * Math.max(38, q[2] * 1.25) - W / 2, y = clamp(q[1] - H / 2, 90, c.h - H - 20), S = s.shot, to = (t) => y + H - clamp(t / S.end, 0, 1) * H, good = S.half * s.T.shot.good;
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - 4, y - 4, W + 8, H + 8, 7); g.fill(); g.fillStyle = '#2a2f37'; g.fillRect(x, y, W, H);
    g.fillStyle = '#e9c04a'; g.fillRect(x, to(S.ideal + good), W, to(S.ideal - good) - to(S.ideal + good));
    g.fillStyle = '#25b468'; const gh = Math.max(4, to(S.ideal - S.half) - to(S.ideal + S.half)); g.fillRect(x, to(S.ideal) - gh / 2, W, gh);
    const n = to(S.t); g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x, n, W, y + H - n); g.fillStyle = '#fff'; g.strokeStyle = '#14181d'; g.lineWidth = 1.5; g.beginPath(); g.rect(x - 6, n - 2.5, W + 12, 5); g.fill(); g.stroke();
  }
  return { reset, draw, on, targets, arena };
}

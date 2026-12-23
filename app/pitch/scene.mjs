// 축구 한 장면을 그린다. 위치는 모두 판정 상태(core/eleven/match.mjs)에서 읽는다.
import { passTarget } from '../../core/eleven/match.mjs';
import { far, hyp } from '../../core/eleven/pitch.mjs';
import { drawPerson, movePose, newPose, shadow } from '../court/people.mjs';
import { name } from '../court/scene.mjs';
import { drawMark, drawMeter } from '../play/stage.mjs';
import { VIEW } from './camera.mjs';
import { createField, drawBall } from './field.mjs';
const TAU = Math.PI * 2, ACCENT = '#f2641e', LEN = 105;

export function createScene(cam, T, kits) {
  const field = createField(cam, T.pitch, kits.colors); let poses = new Map(), spin = 0, hype = 0, time = 0, kicks = new Map(), pops = [], bulge = 0, target = null;
  const reset = (s) => { poses = new Map(s.p.map((p) => [p, newPose(p)])); kicks = new Map(); pops = []; bulge = 0; const [x, y] = focus(s); cam.follow(x, y, 0); };
  /** 카메라가 볼 곳: 공보다 조금 앞 */
  function focus(s) { const b = s.ball, h = b.owner >= 0 ? s.p[b.owner].team : s.p[b.last].team; if (s.mode === 'pen') return [0, s.p[s.pen.by].team ? 97 : 9]; return [b.x * 0.92, b.y + (h ? 4.5 : -6)]; }
  function pose(s, p) {
    const b = s.ball, v = hyp(p.vx, p.vy), w = { ang: v > 0.9 ? Math.atan2(p.vy, p.vx) : b.owner === p.id ? Math.atan2(p.dir.y, p.dir.x) : Math.atan2(b.y - p.y, b.x - p.x), low: 0.12, fast: b.owner === p.id };
    const k = kicks.get(p.id); if (k != null) { w.kick = k < 0.1 ? -0.7 : 1; w.fast = true; w.ang = Math.atan2(p.dir.y, p.dir.x); } if (s.charge?.by === p.id) { w.kick = -0.75; w.low = 0.4; w.ang = Math.atan2(p.dir.y, p.dir.x); }
    if (p.slide > 0) { w.slip = 0.95; w.kick = 0.9; w.fast = true; } else if (p.stun > 0.25) w.low = 1.4; else if (p.burst > 0) w.low = 0.8;
    if (!p.slot && !p.dive) { w.low = far(p, b) < 26 ? 0.7 : 0.25; if (b.owner === p.id) w.up = 0.45; }
    if (p.dive && p.dive.t > p.dive.wait * 0.7) { const d = p.dive.x - p.x, u = Math.min(1, Math.abs(p.dive.x - (p.dive.from ??= p.x)) / 1.4), R = -Math.sin(w.ang = p.team ? Math.PI / 2 : -Math.PI / 2), side = Math.sign((Math.abs(d) > 0.05 ? d : p.dive.x - p.dive.from) || 1); w.up = 1; w.roll = side * Math.sign(R || 1) * 1.25 * u; w.lift = p.dive.z * 0.35 * u; w.fast = true; }
    const g = s.phase === 'dead' && s.log.length && s.next?.kind === 'kickoff' ? s.log.at(-1) : s.out?.goal ? { team: s.shot?.team ?? 0, by: s.pen?.by } : null; if (g && p.team === g.team && (p.id === g.by || p.id % 3 === 0)) w.joy = 1; return w;
  }
  function on(e, s, calm) {
    if (['pass', 'shot', 'clear'].includes(e.type)) kicks.set(e.by, 0); if (e.type === 'goal') { bulge = 1; hype = 1; pops.push({ x: s.ball.x, y: s.ball.y, z: 1.2, t: 0, life: 0.8 }); if (!calm) cam.c.shake = 7; }
    if (e.type === 'save' || e.type === 'block') { if (!calm) cam.c.shake = 5; pops.push({ x: s.ball.x, y: s.ball.y, z: 1, t: 0, life: 0.4 }); } if (e.type === 'shot' && e.grade === 'perfect') pops.push({ x: s.p[e.by].x, y: s.p[e.by].y, z: 0.4, t: 0, life: 0.5, ok: true });
  }
  function update(s, dt, calm, view) {
    time += dt; const b = s.ball, sp = b.owner >= 0 ? hyp(s.p[b.owner].vx, s.p[b.owner].vy) : hyp(b.vx, b.vy); spin += sp * dt * 2.4; for (const p of s.p) movePose(poses.get(p), p, pose(s, p), dt);
    for (const [k, v] of kicks) v + dt > 0.32 ? kicks.delete(k) : kicks.set(k, v + dt); pops = pops.filter((p) => (p.t += dt) < p.life); bulge *= Math.exp(-dt * 2); const near = s.ball.kind === 'shot' ? 0.4 : 0; hype += ((s.phase === 'dead' && s.next?.kind === 'kickoff' ? 1 : near) - hype) * (1 - Math.exp(-dt * 4));
    const [x, y] = focus(s); if (dt) cam.follow(x, y, dt, view); cam.c.shake = calm || Math.abs(cam.c.shake) < 0.3 ? 0 : -cam.c.shake * Math.exp(-dt * 9);
  }
  const targets = (s) => { const me = s.p[s.me]; return s.ball.owner !== me.id ? [] : s.p.filter((q) => q.team === 0 && q !== me && q.slot).map((q) => { const f = cam.at(q.x, q.y, 0.9); return { i: q.id, x: f[0], y: f[1] }; }); };
  /** o: { calm, aim:[mx,my], tag 이름 표시, map 전체 지도 자리 } */
  function draw(g, s, dt, o) {
    const pen = s.mode === 'pen', C = cam.c; update(s, dt, o.calm, pen ? (C.tall ? 17 : 34) : C.tall ? VIEW : Math.min(2.2, Math.max(1.2, C.w / C.h)) * 23); const b = s.ball, me = s.p[s.me], size = C.size;
    field.ground(g); field.stands(g, o.calm ? 0 : hype, time);
    target = !pen && b.owner === me.id && s.phase === 'live' && !s.charge ? passTarget(s, me, o.aim[0], o.aim[1]) : null;
    const [t, bot] = cam.span(), show = s.p.filter((p) => p.y > t - 3 && p.y < bot + 3 && (() => { const q = cam.at(p.x, p.y); return q[0] > -60 && q[0] < C.w + 60; })());
    for (const p of show) shadow(g, cam, p.x, p.y, 0.34 * size, poses.get(p).lift);
    ring(g, me, ACCENT, 0.12); if (target) { const q = target.q, a = cam.at(me.x, me.y), z = cam.at(target.o.to.x, target.o.to.y); ring(g, q, '#ffffff', 0.1); g.setLineDash([7, 7]); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(z[0], z[1]); g.stroke(); g.setLineDash([]); }
    shadow(g, cam, b.x, b.y, 0.13 * size, b.z);
    const list = show.map((p) => ({ y: p.y, f: () => drawPerson(g, cam, p, poses.get(p), kits(p), { hold: !p.slot && b.owner === p.id ? [b.x, b.y, 1] : null, both: true }) })); list.push({ y: 0.01, f: () => field.goal(g, true, s.p[b.last].team === 0 ? bulge : 0) }, { y: LEN + 0.6, f: () => field.goal(g, false, s.p[b.last].team ? bulge : 0) }, { y: b.y + (b.owner >= 0 ? (s.p[b.owner].dir.y > 0 ? 0.25 : -0.25) : 0), f: () => drawBall(g, cam, b, spin) });
    if (field.seen(0, 1) || field.seen(LEN, 1)) list.push({ y: 0.02, f: () => field.flags(g) }); list.sort((p, q) => p.y - q.y).forEach((p) => p.f());
    for (const p of pops) { const q = cam.at(p.x, p.y, p.z), k = p.t / p.life; g.strokeStyle = p.ok ? '#8ff0b4' : '#fff'; g.globalAlpha = 1 - k; g.lineWidth = 3; g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, r0 = q[2] * (0.5 + k), r1 = r0 + q[2] * 0.5 * (1 - k); g.moveTo(q[0] + Math.cos(a) * r0, q[1] + Math.sin(a) * r0); g.lineTo(q[0] + Math.cos(a) * r1, q[1] + Math.sin(a) * r1); } g.stroke(); g.globalAlpha = 1; }
    const top = cam.at(me.x, me.y, (me.h / 100) * size + 0.35); if (s.phase === 'live' && !s.out && !(pen && b.kind !== 'spot')) { drawMark(g, top[0], top[1]); if (o.tag && !outside(top)) name(g, me.name, top[0], top[1] - 14); }
    const c = s.charge; if (c?.by === me.id) { drawMeter(g, cam, cam.at(me.x, me.y, 1.1), c, T.shot.good); if (Math.abs(o.aim[0]) > 0.3) aim(g, Math.sign(o.aim[0]) * T.pitch.goalHalf * T.shot.corner); }
    if (pen && s.p[s.pen.by].team && b.kind === 'spot' && Math.abs(o.aim[0]) > 0.3) { const q = cam.at(me.x + Math.sign(o.aim[0]) * 2.4, me.y, 1); arrow(g, q[0], q[1], Math.sign(o.aim[0])); }
    if (o.map) map(g, s, o.map); if (!pen && b.owner !== me.id) edge(g, me); if (target) edge(g, target.q, '#ffffff');
  }
  const arrow = (g, x, y, d, c = ACCENT) => { g.fillStyle = c; g.strokeStyle = c === ACCENT ? '#fff' : '#12161b'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - d * 9, y - 11); g.lineTo(x + d * 10, y); g.lineTo(x - d * 9, y + 11); g.closePath(); g.fill(); g.stroke(); };
  const ring = (g, p, c, w) => { const q = cam.at(p.x, p.y), r = 0.55 * cam.c.size * q[2]; g.strokeStyle = c; g.lineWidth = Math.max(2, w * q[2]); g.beginPath(); g.ellipse(q[0], q[1], r, r * cam.c.sin * 0.8, 0, 0, TAU); g.stroke(); };
  const aim = (g, x) => { const q = cam.at(x, 0, 1); if (q[1] < 60) return; g.strokeStyle = ACCENT; g.lineWidth = 3; g.beginPath(); g.arc(q[0], q[1], Math.max(8, q[2] * 0.5), 0, TAU); g.moveTo(q[0] - 4, q[1]); g.lineTo(q[0] + 4, q[1]); g.moveTo(q[0], q[1] - 4); g.lineTo(q[0], q[1] + 4); g.stroke(); };
  const outside = (q) => q[0] <= 4 || q[0] >= cam.c.w - 4 || q[1] <= 70 || q[1] >= cam.c.h;
  function edge(g, p, c) { const q = cam.at(p.x, p.y, 1), C = cam.c; if (!outside(q)) return; const x = Math.min(C.w - 16, Math.max(16, q[0])), y = Math.min(C.h - 16, Math.max(84, q[1])), a = Math.atan2(q[1] - y, q[0] - x); g.save(); g.translate(x, y); g.rotate(a); arrow(g, 0, 0, 1, c); g.restore(); name(g, p.name, x + (x < C.w / 2 ? 12 : -12), y < 110 ? y + 30 : y - 18); } // 내 선수나 패스 받을 동료가 화면 밖이면 가장자리에 방향을 그린다
  function map(g, s, [x, y, w]) { const k = w / 68, h = LEN * k; g.fillStyle = 'rgba(18,22,27,.72)'; g.fillRect(x - 3, y - 3, w + 6, h + 6); g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1; g.strokeRect(x, y, w, h); g.beginPath(); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.stroke(); for (const t of [0, 1]) g.strokeRect(x + w / 2 - 20 * k, t ? y + h - 16.5 * k : y, 40 * k, 16.5 * k);
    for (const p of s.p) { g.fillStyle = p.id === s.me ? ACCENT : p.team ? '#ffffff' : kits.colors[0]; g.strokeStyle = p.id === s.me || !p.team ? '#fff' : '#14181d'; g.beginPath(); g.arc(x + (p.x + 34) * k, y + p.y * k, p.id === s.me ? 3.4 : 2.4, 0, TAU); g.fill(); g.stroke(); } g.fillStyle = '#ffe14a'; g.beginPath(); g.arc(x + (s.ball.x + 34) * k, y + s.ball.y * k, 2.2, 0, TAU); g.fill(); }
  return { reset, draw, on, targets };
}

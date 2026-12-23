// 관절이 있는 인물. 관절 위치를 코트 좌표(m)로 구한 뒤 카메라로 옮겨 그린다. 공을 든 손은 판정이 준 공 위치에 닿는다.
import { inkOn } from '../ui.mjs';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k, TAU = Math.PI * 2;
export const newPose = (a) => ({ ang: Math.atan2(a.dir.y, a.dir.x), step: a.id * 1.7, run: 0, lift: 0, up: 0, low: 0, lean: 0, joy: 0, kick: 0, roll: 0, slip: 0 });

/** 움직임을 부드럽게 잇는다. 상태는 화면에만 있고 판정으로 돌아가지 않는다. */
export function movePose(o, a, want, dt) {
  const v = Math.hypot(a.vx, a.vy), k = (r) => 1 - Math.exp(-dt * r);
  let d = want.ang - o.ang; d = ((d + Math.PI * 3) % TAU) - Math.PI; o.ang += d * k(want.fast ? 16 : 9);
  o.run += (clamp(v / 5, 0, 1) - o.run) * k(12); o.step += (v * dt) / 0.36; // 발은 간 거리만큼만 구른다
  for (const n of ['lift', 'up', 'low', 'lean', 'joy', 'kick', 'roll', 'slip']) o[n] += ((want[n] || 0) - o[n]) * k(n === 'lift' || n === 'kick' ? 26 : n === 'joy' ? 7 : 14);
}

function bend(a, b, len, pole) { // 두 마디 관절. 가운데 관절이 pole 쪽으로 꺾인다
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], d = Math.min(Math.hypot(dx, dy, dz), len * 2 - 1e-3) || 1e-3, q = Math.sqrt(Math.max(0, len * len - (d * d) / 4));
  return [(a[0] + b[0]) / 2 + pole[0] * q, (a[1] + b[1]) / 2 + pole[1] * q, (a[2] + b[2]) / 2 + pole[2] * q];
}
const reach = (a, b, max) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (d <= max) return b; const k = max / d; return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; };

/** hold: 손이 닿을 공 위치 [x,y,z] 또는 null, both: 두 손으로 잡는지 */
export function drawPerson(g, cam, a, o, kit, { hold = null, both = false, guard = false } = {}) {
  const H = (a.h / 100) * cam.c.size, F = [Math.cos(o.ang), Math.sin(o.ang)], R = [-F[1], F[0]], low = o.low * 0.09 * H, z0 = o.lift;
  // roll은 옆으로 쓰러지는 각, slip은 뒤로 누우며 미끄러지는 각
  const cr = Math.cos(o.roll), sr = Math.sin(o.roll), cs = Math.cos(o.slip), ss = Math.sin(o.slip), flat = o.roll || o.slip;
  const at = (r, f, z) => { if (flat) { [r, z] = [r * cr + z * sr, Math.max(0.08, z * cr - r * sr)]; [f, z] = [f * cs - z * ss, Math.max(0.08, z * cs + f * ss)]; } return [a.x + R[0] * r + F[0] * f, a.y + R[1] * r + F[1] * f, z + z0]; }, P = (p) => cam.at(p[0], p[1], p[2]);
  const bob = Math.abs(Math.sin(o.step)) * 0.025 * H * o.run, hipZ = 0.485 * H - low + bob, lean = (0.05 + o.run * 0.09 + o.low * 0.1) * H, sh = 0.82 * H - low * 1.25 + bob, W = guard ? 1.25 : 1;
  const legs = [-1, 1].map((s) => {
    const ph = o.step + (s > 0 ? Math.PI : 0), hip = at(s * 0.05 * H, 0, hipZ), wide = (0.07 + o.low * 0.07) * W;
    const swing = s > 0 ? o.kick : 0, f = (lerp((o.low * 0.03 + 0.01) * s, Math.sin(ph) * 0.2, o.run) * (1 - Math.abs(swing)) + swing * 0.34) * H, z = Math.max(0, Math.cos(ph)) * 0.13 * H * o.run * (1 - Math.abs(swing)) + Math.max(0, swing) * 0.2 * H + (z0 > 0.08 ? 0.03 * H : 0);
    const foot = reach(hip, at(s * wide * H, f, 0.035 * H + z), 0.485 * H);
    return { hip, knee: bend(hip, foot, 0.245 * H, [F[0], F[1], 0.1]), foot, toe: [foot[0] + F[0] * 0.085 * H, foot[1] + F[1] * 0.085 * H, foot[2] - 0.012 * H] };
  });
  const arms = [-1, 1].map((s) => {
    const S = at(s * 0.105 * H, lean, sh); let t;
    const swing = Math.sin(o.step + (s > 0 ? 0 : Math.PI)) * 0.15 * o.run;
    t = at(s * lerp(0.17, guard ? 0.32 : 0.2, o.low) * H, lean + (0.05 + swing + o.low * 0.12) * H, lerp(0.5, 0.6, Math.max(o.run, o.low)) * H - low);
    if (o.up > 0.02) { const u = at(s * 0.09 * H, lean + 0.08 * H, 1.2 * H); t = t.map((v, i) => lerp(v, u[i], o.up)); }
    if (o.joy > 0.02) { const u = at(s * 0.17 * H, 0.02 * H, 1.12 * H); t = t.map((v, i) => lerp(v, u[i], o.joy)); }
    if (hold) {
      const side = R[0] * (hold[0] - a.x) + R[1] * (hold[1] - a.y) >= 0 ? 1 : -1;
      if (both) t = [hold[0] + R[0] * s * 0.11, hold[1] + R[1] * s * 0.11, hold[2] - 0.03];
      else if (s === side) t = [hold[0], hold[1], Math.max(hold[2] + 0.13, 0.42 * H)];
    }
    t = reach(S, t, 0.345 * H);
    return { S, elbow: bend(S, t, 0.175 * H, [R[0] * s * 0.7 - F[0] * 0.5, R[1] * s * 0.7 - F[1] * 0.5, -0.5]), t };
  });
  const px = P(at(0, 0, hipZ))[2], line = (pts, w, c) => { g.strokeStyle = c; g.lineWidth = w * H * px; g.beginPath(); pts.forEach((p, i) => { const q = P(p); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke(); };
  g.lineCap = g.lineJoin = 'round';
  const leg = (l) => { line([l.hip, l.knee, l.foot], 0.062, kit.skin); if (kit.sock) line([l.knee.map((v, i) => lerp(v, l.foot[i], 0.22)), l.foot], 0.07, kit.sock); const k = 0.62, m = l.hip.map((v, i) => lerp(v, l.knee[i], k)); line([l.hip, m], 0.095, kit.short); line([l.foot, l.toe], 0.052, kit.shoe); };
  const arm = (m) => { line([m.S, m.elbow, m.t], 0.046, kit.skin); line([m.S, m.S.map((v, i) => lerp(v, m.elbow[i], 0.3))], 0.062, kit.main); };
  const mean = (m) => (m.S[1] + m.t[1]) / 2 - a.y, back = F[1] < 0;
  const torso = () => {
    const q = [arms[0].S, arms[1].S, at(0.075 * H, 0.01 * H, hipZ), at(-0.075 * H, 0.01 * H, hipZ)].map(P);
    g.fillStyle = g.strokeStyle = kit.main; g.lineWidth = 0.1 * H * px; g.beginPath(); q.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill(); g.stroke();
    const w = Math.abs(q[1][0] - q[0][0]), mx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, my = lerp((q[0][1] + q[1][1]) / 2, (q[2][1] + q[3][1]) / 2, 0.5);
    if (w > 0.13 * H * px) { g.fillStyle = kit.ink; g.font = `${Math.max(7, 0.19 * H * px)}px BHS, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(a.no, mx, my + 1); }
  };
  const headAt = at(0, lean + 0.02 * H, 0.945 * H - low * 1.3 + bob), q = P(headAt), r = 0.078 * H * q[2];
  const head = () => {
    line([at(0, lean, sh), headAt], 0.055, kit.skin);
    g.fillStyle = kit.skin; g.beginPath(); g.arc(q[0], q[1], r, 0, TAU); g.fill();
    if (a.look?.hair !== 0) { g.fillStyle = kit.hair; g.beginPath(); if (back) g.arc(q[0], q[1] - r * 0.08, r * 1.05, Math.PI * 0.86, Math.PI * 2.14); else g.arc(q[0], q[1] - r * 0.1, r * 1.04, Math.PI * 1.06, Math.PI * 1.94); g.closePath(); g.fill(); if (a.look && [3, 4].includes(a.look.hair)) { g.beginPath(); g.arc(q[0], q[1] - r * 0.4, r * 1.12, Math.PI * 0.95, Math.PI * 2.05); g.fill(); } }
    if (kit.band) { g.strokeStyle = kit.band; g.lineWidth = r * 0.34; g.beginPath(); g.moveTo(q[0] - r * 0.92, q[1] - r * 0.22); g.lineTo(q[0] + r * 0.92, q[1] - r * 0.22); g.stroke(); }
    if (F[1] > 0.25) { g.fillStyle = '#1b1410'; for (const s of [-1, 1]) { g.beginPath(); g.arc(q[0] + (s * 0.36 + F[0] * 0.3) * r, q[1] + r * 0.18, Math.max(0.7, r * 0.12), 0, TAU); g.fill(); } }
  };
  const far = arms.filter((m) => mean(m) < 0.02), near = arms.filter((m) => !far.includes(m));
  far.forEach(arm); [...legs].sort((m, n) => m.foot[1] - n.foot[1]).forEach(leg); torso();
  if (back) { head(); near.forEach(arm); } else { near.forEach(arm); head(); }
}
export function shadow(g, cam, x, y, r, lift = 0) {
  const q = cam.at(x, y, 0.01), k = 1 / (1 + lift * 0.7);
  g.fillStyle = `rgba(40,20,8,${0.3 * k})`; g.beginPath(); g.ellipse(q[0], q[1], r * q[2] * k, r * q[2] * 0.5 * k, 0, 0, TAU); g.fill();
}
/** 두 팀이 입을 색. 색이 비슷하면 상대는 흰색이나 어두운 색을 입는다. */
export function kitOf(main, trim, skin, look, bands, hairs) {
  return { main, short: main, ink: inkOn(main), trim, skin, hair: look ? hairs[look.color] : '#1d1511', shoe: '#f4f6f8', band: look?.band ? bands[look.band] : null };
}

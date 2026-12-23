// 잔디, 선, 골대, 관중. 선 위치는 판정 숫자(tuning.pitch)에서 가져온다.
import { mixHex } from '../ui.mjs';
const TAU = Math.PI * 2, GRASS = ['#3f8f4c', '#38853f'], LINE = '#f2f7ee', LEN = 105;
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
export function createField(cam, P, colors) {
  const W = P.halfWidth, clip = [0, LEN];
  const path = (g, pts, w = 0.12, c = LINE) => { g.strokeStyle = c; g.lineJoin = 'round'; g.lineWidth = Math.max(1.3, w * cam.at(0, cam.c.ty)[2]); g.beginPath(); pts.forEach((p, i) => { const q = cam.at(p[0], p[1], p[2] || 0); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke(); };
  const poly = (g, pts, fill) => { g.fillStyle = fill; g.beginPath(); pts.forEach((p, i) => { const q = cam.at(p[0], p[1], p[2] || 0); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.closePath(); g.fill(); };
  const line = (g, x0, y0, x1, y1) => { const a = Math.max(clip[0], Math.min(y0, y1)), b = Math.min(clip[1], Math.max(y0, y1)); if (a > b) return; x0 === x1 ? path(g, [[x0, a], [x0, b]]) : path(g, [[x0, y0], [x1, y1]]); };
  const seen = (y, r = 0) => y > clip[0] - r && y < clip[1] + r;
  const arc = (g, x, y, r, a = 0, b = TAU) => { if (seen(y, r) && y + r < clip[1] + 6) path(g, seq(30, (k) => [x + Math.cos(a + (b - a) * k) * r, y + Math.sin(a + (b - a) * k) * r])); };
  function ground(g) {
    const [t, b] = cam.span(); clip[0] = Math.max(0, t); clip[1] = Math.min(LEN, b); g.fillStyle = '#2c6b3a'; g.fillRect(0, 0, cam.c.w, cam.c.h);
    for (let i = Math.floor(Math.max(-6, t) / 7); i * 7 < Math.min(LEN + 6, b); i++) poly(g, [[-W - 5, Math.max(t, i * 7)], [W + 5, Math.max(t, i * 7)], [W + 5, Math.min(b, i * 7 + 7)], [-W - 5, Math.min(b, i * 7 + 7)]], GRASS[Math.abs(i) % 2]);
    line(g, -W, 0, -W, LEN); line(g, W, 0, W, LEN); if (seen(LEN / 2)) line(g, -W, LEN / 2, W, LEN / 2); arc(g, 0, LEN / 2, P.circle); if (seen(LEN / 2)) dot(g, 0, LEN / 2);
    for (const s of [0, 1]) {
      const y = (d) => (s ? LEN - d : d); if (seen(y(0))) line(g, -W, y(0), W, y(0));
      for (const [h, d] of [[P.boxHalf, P.boxDepth], [P.sixHalf, P.sixDepth]]) { line(g, -h, y(0), -h, y(d)); line(g, h, y(0), h, y(d)); if (seen(y(d))) line(g, -h, y(d), h, y(d)); }
      if (seen(y(P.spot))) dot(g, 0, y(P.spot)); const a = Math.asin((P.boxDepth - P.spot) / P.circle); s ? arc(g, 0, y(P.spot), P.circle, -Math.PI + a, -a) : arc(g, 0, y(P.spot), P.circle, a, Math.PI - a);
      for (const x of [-W, W]) if (seen(y(0))) path(g, seq(8, (k) => [x - Math.sign(x) * Math.cos((k * Math.PI) / 2), y(Math.sin((k * Math.PI) / 2))]), 0.1);
    }
  }
  const dot = (g, x, y) => { const q = cam.at(x, y); g.fillStyle = LINE; g.beginPath(); g.ellipse(q[0], q[1], 0.16 * q[2], 0.11 * q[2], 0, 0, TAU); g.fill(); };
  // 관중은 줄마다 한 번 그린 띠를 늘여 쓴다. 카메라가 좌우로 기울지 않아 한 줄의 배율이 같다.
  const dice = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
  const U = 26, strips = [0, 1, 2].map((n) => strip(n, 100, U)), blocks = [0, 1, 2, 3].map((n) => side(n));
  function crowd(g, rnd, x, y, u) { if (rnd() < 0.13) return; const c = rnd() < 0.5 ? colors[rnd() < 0.8 ? 0 : 1] : ['#e6e2d8', '#59636f', '#b9ab93', '#3b4450', '#8a94a1'][Math.floor(rnd() * 5)]; g.fillStyle = mixHex(c, '#1d2229', 0.38); g.fillRect(x - u * 0.27, y - u * 0.36, u * 0.54, u * 0.5); g.fillStyle = mixHex(['#d9a984', '#b07a52', '#74482f'][Math.floor(rnd() * 3)], '#1d2229', 0.3); g.beginPath(); g.arc(x, y - u * 0.52, u * 0.18, 0, TAU); g.fill(); }
  function strip(n, wide, u) { const cv = document.createElement('canvas'); cv.width = wide * u; cv.height = u * 1.25; const g = cv.getContext('2d'), r = dice(91 + n * 77); g.fillStyle = n % 2 ? '#252b34' : '#2a313b'; g.fillRect(0, u * 0.45, cv.width, u); for (let x = u * 0.4; x < cv.width; x += u * 0.76) crowd(g, r, x, u * 1.1, u); return cv; }
  function side(n) { const u = 20, cv = document.createElement('canvas'); cv.width = 14 * u; cv.height = 11 * u; const g = cv.getContext('2d'), r = dice(7 + n * 31); for (let i = 13; i >= 0; i--) { const x = i * u + u / 2, y = cv.height - i * u * 0.72; g.fillStyle = i % 2 ? '#252b34' : '#2a313b'; g.fillRect(x - u / 2, y - u * 0.3, u, u * 3); crowd(g, r, x, y - u * 0.1, u); } return cv; }
  function stands(g, hype, time) {
    const [t, b] = cam.span();
    if (t < -4) { for (let r = 13; r >= 0; r--) { const y = -7 - r * 0.95, z = 0.9 + r * 0.72, q = cam.at(-50, y, z), k = q[2], up = hype > 0.02 ? Math.max(0, Math.sin(time * 9 + r * 1.7)) * 0.3 * hype * k : 0; if (y < t - 14 || q[1] < -k * 2) continue; const s = strips[r % 3]; g.drawImage(s, q[0], q[1] - k * 1.1 - up, 100 * k, k * 1.25); g.fillStyle = r % 2 ? '#252b34' : '#2a313b'; g.fillRect(0, q[1] - up, cam.c.w, k * 1.1 + up); }
      board(g, -40, 40, -6); }
    for (const x of [-1, 1]) {
      const edge = cam.at(x * 40, cam.c.ty)[0]; if (x < 0 ? cam.at(x * 38, t)[0] < -20 && edge < -20 : cam.at(x * 38, t)[0] > cam.c.w + 20 && edge > cam.c.w + 20) continue;
      for (let y = Math.max(-6, Math.floor(t)); y < Math.min(LEN + 8, b + 6); y += 1.05) { const q = cam.at(x * 40.5, y, 0.8), k = q[2], w = 14 * k, h = 11 * k; if (q[1] - h > cam.c.h) break; g.save(); g.translate(q[0], q[1]); g.scale(x, 1); g.drawImage(blocks[((Math.floor(y / 1.05) % 4) + 4) % 4], 0, -h, w, h); g.restore(); }
      const a = Math.max(t, -6), z = Math.min(b, LEN + 6); poly(g, [[x * 39.6, a, 0], [x * 39.6, z, 0], [x * 39.6, z, 0.9], [x * 39.6, a, 0.9]], '#12161b'); for (let y = Math.ceil(a / 12) * 12; y < z; y += 12) poly(g, [[x * 39.6, Math.max(a, y), 0.08], [x * 39.6, Math.min(z, y + 9), 0.08], [x * 39.6, Math.min(z, y + 9), 0.84], [x * 39.6, Math.max(a, y), 0.84]], colors[Math.abs(y / 12) % 2]);
    }
  }
  function board(g, x0, x1, y) { poly(g, [[x0, y, 0], [x1, y, 0], [x1, y, 0.95], [x0, y, 0.95]], '#12161b'); for (let i = -4; i < 4; i++) poly(g, [[i * 10 + 0.4, y, 0.08], [i * 10 + 9.6, y, 0.08], [i * 10 + 9.6, y, 0.88], [i * 10 + 0.4, y, 0.88]], colors[Math.abs(i) % 2]); }
  /** 골대. top이면 우리가 공격하는 골문. bulge는 그물이 밀린 정도 */
  function goal(g, top, bulge = 0) {
    const y = top ? 0 : LEN, back = (top ? -1 : 1) * (1.9 + bulge * 0.5), H = P.goalH, G = P.goalHalf, net = 'rgba(255,255,255,.42)'; if (!seen(y, 3)) return;
    g.fillStyle = 'rgba(12,24,16,.28)'; poly(g, [[-G, y], [G, y], [G, y + back], [-G, y + back]], 'rgba(12,24,16,.28)'); const px = cam.at(0, y)[2]; g.strokeStyle = net; g.lineWidth = Math.max(0.6, px * 0.02); g.beginPath();
    const seg = (a, b) => { const p = cam.at(...a), q = cam.at(...b); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); }, n = px > 22 ? 18 : 11, zb = H * 0.62;
    for (let i = 0; i <= n; i++) { const x = -G + (2 * G * i) / n; seg([x, y, H], [x, y + back * 0.55, H]); seg([x, y + back * 0.55, H], [x, y + back, 0]); } for (let i = 1; i <= 5; i++) { const k = i / 6, d = back * (0.55 + 0.45 * k), z = H * (1 - k); seg([-G, y + d, z], [G, y + d, z]); for (const x of [-G, G]) seg([x, y, z], [x, y + d, z]); }
    seg([-G, y + back * 0.3, H], [G, y + back * 0.3, H]); for (const x of [-G, G]) seg([x, y + back * 0.5, 0], [x, y + back * 0.5, zb]); g.stroke();
    path(g, [[-G, y, 0], [-G, y, H], [G, y, H], [G, y, 0]], 0.16, '#ffffff');
  }
  function flags(g) { for (const y of [0, LEN]) for (const x of [-W, W]) if (seen(y, 1)) { path(g, [[x, y, 0], [x, y, 1.5]], 0.06, '#f4f5f7'); poly(g, [[x, y, 1.5], [x - Math.sign(x) * 0.6, y, 1.3], [x, y, 1.05]], '#f2641e'); } }
  return { ground, stands, goal, flags, path, poly, seen };
}
export function drawBall(g, cam, b, spin) {
  const q = cam.at(b.x, b.y, b.z + 0.13), r = Math.max(4.2, 0.15 * cam.c.size * q[2]); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(q[0], q[1], r, 0, TAU); g.fill(); g.strokeStyle = '#14181d'; g.lineWidth = Math.max(0.9, r * 0.14); g.stroke();
  g.fillStyle = '#14181d'; for (let i = 0; i < 3; i++) { const a = spin + (i * TAU) / 3; g.beginPath(); g.arc(q[0] + Math.cos(a) * r * 0.55, q[1] + Math.sin(a) * r * 0.55, r * 0.24, 0, TAU); g.fill(); }
}

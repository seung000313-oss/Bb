// 코트 바닥, 림, 관중. 선 위치는 판정 숫자(tuning.court)에서 가져온다.
import { mixHex } from '../ui.mjs';
const TAU = Math.PI * 2, WOOD = '#dfae74', WOOD2 = '#d6a369', LINE = '#fffaf0';
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));

export function createArena(cam, C, color) {
  const dark = mixHex(color, '#14181d', 0.35);
  const poly = (g, pts, fill) => { g.fillStyle = fill; g.beginPath(); pts.forEach((p, i) => { const q = cam.at(p[0], p[1], p[2] || 0); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.closePath(); g.fill(); };
  const path = (g, pts, w, c) => { g.strokeStyle = c; g.lineCap = 'butt'; g.lineJoin = 'round'; g.lineWidth = Math.max(1.2, w * cam.at(0, 5)[2]); g.beginPath(); pts.forEach((p, i) => { const q = cam.at(p[0], p[1], p[2] || 0); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke(); };
  const W = C.halfWidth, L = 14, side = Math.sqrt(C.arc ** 2 - C.corner ** 2), from = Math.asin(side / C.arc);
  const arc = seq(40, (k) => { const a = from + (Math.PI - 2 * from) * k; return [Math.cos(a) * C.arc, C.hoopY + Math.sin(a) * C.arc]; });
  const three = [[C.corner, 0], ...arc, [-C.corner, 0]], ring = (x, y, r, a = 0, b = TAU, z = 0) => seq(28, (k) => [x + Math.cos(a + (b - a) * k) * r, y + Math.sin(a + (b - a) * k) * r, z]);
  function floor(g) {
    poly(g, [[-30, -2.6], [30, -2.6], [30, 24], [-30, 24]], '#2a2f37'); // 코트 바깥 바닥
    poly(g, [[-W - 1.5, -1.5], [W + 1.5, -1.5], [W + 1.5, L + 7], [-W - 1.5, L + 7]], dark);
    poly(g, [[-W, 0], [W, 0], [W, L + 7], [-W, L + 7]], WOOD);
    g.globalAlpha = 0.55; for (let i = 0; i < 25; i += 2) { const x = -W + (i * W * 2) / 25; poly(g, [[x, 0], [x + (W * 2) / 25, 0], [x + (W * 2) / 25, L + 7], [x, L + 7]], WOOD2); } g.globalAlpha = 1;
    poly(g, [[-2.45, 0], [2.45, 0], [2.45, 5.8], [-2.45, 5.8]], color);
    path(g, [[-W, L + 7], [-W, 0], [W, 0], [W, L + 7]], 0.07, LINE);
    path(g, [[-2.45, 0], [-2.45, 5.8], [2.45, 5.8], [2.45, 0]], 0.06, LINE); path(g, ring(0, 5.8, 1.8, 0, Math.PI), 0.06, LINE); path(g, ring(0, C.hoopY, 1.25, 0, Math.PI), 0.05, LINE);
    path(g, three, 0.08, LINE); path(g, [[-W, L], [W, L]], 0.07, LINE); path(g, ring(0, L, 1.8), 0.07, LINE);
  }
  // 관중석은 한 번 그려 두고 옮겨 쓴다
  let stands = null;
  function buildStands(w, h, dpr) {
    const cv = document.createElement('canvas'); cv.width = w * dpr; cv.height = h * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr);
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    g.fillStyle = '#1d2229'; g.fillRect(0, 0, w, h);
    const people = [], rows = 26;
    for (let r = rows - 1; r >= 0; r--) {
      const y = -3.6 - r * 0.95, z = 0.5 + r * 0.72, a = cam.at(-40, y, z), b = cam.at(40, y, z), u = a[2];
      if (a[1] < -40) continue;
      g.fillStyle = r % 2 ? '#242a33' : '#29303a'; g.fillRect(0, a[1], w, u * 1.4);
      for (let x = a[0] + (r % 2) * u * 0.35; x < b[0]; x += u * 0.74) {
        if (x < -10 || x > w + 10 || rnd() < 0.12 || Math.abs(((x - w / 2) / u) % 13) > 12.2) continue;
        const near = 1 - r / rows, c = rnd() < 0.42 ? color : ['#e8e2d6', '#5b6675', '#c5b49a', '#39424f', '#8b96a5'][Math.floor(rnd() * 5)];
        people.push([x, a[1] - u * 0.05, u, mixHex(c, '#1d2229', 0.62 - near * 0.34), mixHex(['#d9a984', '#b07a52', '#74482f'][Math.floor(rnd() * 3)], '#1d2229', 0.5 - near * 0.3), rnd() * TAU]);
      }
    }
    // 앉아 있을 때는 관중까지 그려 둔 그림 한 장만 쓴다
    const full = document.createElement('canvas'); full.width = cv.width; full.height = cv.height; const q = full.getContext('2d'); q.drawImage(cv, 0, 0); q.scale(dpr, dpr); for (const p of people) body(q, p, 0);
    stands = { cv, full, people, w, h };
  }
  const body = (g, [x, y, u, c, s], up) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y - up, u * 0.27, u * 0.36, 0, Math.PI, TAU); g.fill(); g.fillRect(x - u * 0.27, y - up - 0.5, u * 0.54, u * 0.4 + up); g.fillStyle = s; g.beginPath(); g.arc(x, y - u * 0.46 - up, u * 0.17, 0, TAU); g.fill(); };
  function crowd(g, time, hype) {
    const c = cam.c; g.save(); g.translate(c.zx, c.zy + c.shake); g.scale(c.zoom, c.zoom); g.translate(-c.zx, -c.zy);
    g.drawImage(hype > 0.02 ? stands.cv : stands.full, 0, 0, stands.w, stands.h);
    if (hype > 0.02) for (const p of stands.people) body(g, p, Math.max(0, Math.sin(time * 9 + p[5])) * p[2] * 0.4 * hype);
    g.restore();
    // 광고판
    const board = (x0, x1, c0) => { poly(g, [[x0, -2.6, 0], [x1, -2.6, 0], [x1, -2.6, 0.85], [x0, -2.6, 0.85]], c0); };
    board(-30, 30, '#12161b'); for (let i = -4; i < 5; i++) board(i * 6.4 - 2.9, i * 6.4 + 2.9, i % 2 ? dark : color);
  }
  const B = C.hoopY - 0.38, rim = 0.23;
  function hoopBack(g, clock) {
    poly(g, [[-0.16, -1.1, 0], [0.16, -1.1, 0], [0.16, -1.1, 3.2], [-0.16, -1.1, 3.2]], '#3b434e'); path(g, [[0, -1.1, 3.1], [0, B - 0.05, 3.35]], 0.16, '#3b434e');
    poly(g, [[-0.92, B, 2.9], [0.92, B, 2.9], [0.92, B, 3.97], [-0.92, B, 3.97]], 'rgba(238,244,250,.9)'); path(g, [[-0.92, B, 2.9], [0.92, B, 2.9], [0.92, B, 3.97], [-0.92, B, 3.97], [-0.92, B, 2.9]], 0.07, color);
    path(g, [[-0.3, B, 3.08], [0.3, B, 3.08], [0.3, B, 3.53], [-0.3, B, 3.53], [-0.3, B, 3.08]], 0.045, '#d8442f');
    if (clock != null) { // 공격 시간은 백보드 위 시계에 뜬다
      poly(g, [[-0.42, B, 4.05], [0.42, B, 4.05], [0.42, B, 4.62], [-0.42, B, 4.62]], '#12161b'); const q = cam.at(0, B, 4.32);
      g.fillStyle = clock < 3 ? '#ff6a4a' : '#ffd27a'; g.font = `${0.5 * q[2]}px BHS, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(Math.ceil(clock), q[0], q[1] + 1);
    }
    path(g, ring(0, C.hoopY, rim, Math.PI, TAU, C.rimH), 0.05, '#c9471d');
  }
  function hoopFront(g, swish) {
    const n = 9, bot = seq(n, (k) => { const a = k * Math.PI; return [Math.cos(a) * rim * (0.55 + swish * 0.35), C.hoopY + Math.sin(a) * rim * 0.55, C.rimH - 0.46 + swish * 0.14]; }), top = seq(n, (k) => [Math.cos(k * Math.PI) * rim, C.hoopY + Math.sin(k * Math.PI) * rim, C.rimH]);
    for (let i = 0; i < n; i++) { path(g, [top[i], bot[Math.min(n - 1, i + 1)]], 0.012, 'rgba(255,255,255,.85)'); path(g, [top[i], bot[Math.max(0, i - 1)]], 0.012, 'rgba(255,255,255,.85)'); }
    path(g, bot, 0.012, 'rgba(255,255,255,.85)'); path(g, ring(0, C.hoopY, rim, 0, Math.PI, C.rimH), 0.055, '#f2641e');
  }
  return { floor, buildStands, crowd, hoopBack, hoopFront, ring, path, hoopY: C.hoopY };
}
export function drawBall(g, cam, b, spin) {
  const q = cam.at(b.x, b.y, b.z), r = Math.max(4, 0.13 * cam.c.size * q[2]);
  g.fillStyle = '#e8702a'; g.beginPath(); g.arc(q[0], q[1], r, 0, TAU); g.fill();
  g.strokeStyle = '#5c260d'; g.lineWidth = Math.max(0.8, r * 0.13); g.stroke();
  g.save(); g.translate(q[0], q[1]); g.rotate(spin); g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.moveTo(r * 0.35, -r * 0.93); g.quadraticCurveTo(-r * 0.25, 0, r * 0.35, r * 0.93); g.stroke(); g.restore();
}

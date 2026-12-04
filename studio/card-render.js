/* 시그니처 나인 카드 렌더러 — 727×982 캔버스에 스페셜/일반 카드를 그린다.
   renderCard(canvas, opts) 하나만 밖에서 쓴다. 모든 그림은 캔버스로 직접 그리며 외부 이미지에 기대지 않는다. */
(function (g) {
  'use strict';
  const W = 727, H = 982;

  // ---------- 공통 도구 ----------
  function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  let NOISE = null;
  function noise() {
    if (NOISE) return NOISE;
    const c = cv(256, 256), x = c.getContext('2d'), d = x.createImageData(256, 256), r = rng(9);
    for (let i = 0; i < d.data.length; i += 4) { const v = 110 + r() * 60 | 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    x.putImageData(d, 0, 0); return (NOISE = c);
  }
  function radial(ctx, x, y, r0, r1, stops) {
    const gr = ctx.createRadialGradient(x, y, r0, x, y, r1);
    stops.forEach(([o, c]) => gr.addColorStop(o, c)); return gr;
  }
  function linear(ctx, x0, y0, x1, y1, stops) {
    const gr = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([o, c]) => gr.addColorStop(o, c)); return gr;
  }

  // ---------- 디자인 ----------
  const PAL = {
    gold:   { dk: '#3f2b0c', md: '#9c7425', lt: '#e2bd5c', hi: '#fff2b0' },
    bronze: { dk: '#35200d', md: '#8a5a2b', lt: '#c88a4a', hi: '#f5cf98' },
    dbronze:{ dk: '#24140a', md: '#6e4320', lt: '#b07a40', hi: '#e8bf88' }
  };
  const DESIGNS = {
    base: { name: '일반', frame: 'gold', line: '#ffd36a', inset: ['#c2321e', '#6b130b'], glow: '#ffb347', rim: '#ffd27a', plate: ['#2a1c12', '#120c08'] },
    A: { name: 'A 메시', frame: 'dbronze', line: '#ff6a2a', inset: ['#ff7a3a', '#8a2010'], glow: '#ff6a2a', rim: '#ffb070', plate: ['#2e1a10', '#140a06'] },
    B: { name: 'B 뎀벨레', frame: 'bronze', line: '#ff9a2a', inset: ['#ffa03c', '#a8400e'], glow: '#ff9630', rim: '#ffc070', plate: ['#2e1f14', '#140c08'] },
    C: { name: 'C 라이스', frame: 'bronze', line: '#ff5a2a', inset: ['#ff6a3a', '#901c0c'], glow: '#ff7040', rim: '#ffc890', plate: ['#2e1a12', '#140a06'] },
    D: { name: 'D 야말', frame: 'gold', line: '#ffd36a', inset: ['#ffd04a', '#8c6a12'], glow: '#ffd23c', rim: '#fff0a8', plate: ['#1c1810', '#0a0806'], green: '#3cd25a' }
  };

  function bgBase(ctx, r) {
    ctx.fillStyle = '#060404'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = radial(ctx, W * 0.55, H * 0.36, 10, W * 0.9, [[0, 'rgba(120,40,10,.55)'], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(0, 0, W, H);
    // 금색 와이어프레임 구체
    ctx.save(); ctx.translate(W * 0.7, H * 0.33); ctx.strokeStyle = 'rgba(255,200,90,.45)'; ctx.lineWidth = 1.2;
    const R = W * 0.27;
    for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.ellipse(0, 0, R * Math.abs(Math.cos(i * Math.PI / 9)) + 0.5, R, 0, 0, Math.PI * 2); ctx.stroke(); }
    for (let i = 1; i < 8; i++) { const y = -R + i * R / 4; const rr = Math.sqrt(Math.max(0, R * R - y * y)); ctx.beginPath(); ctx.ellipse(0, y, rr, rr * 0.18, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
    // 대각선 궤도 링
    ctx.save(); ctx.translate(W * 0.5, H * 0.42); ctx.rotate(-0.5); ctx.globalCompositeOperation = 'lighter';
    [[W * 0.62, 70, 7], [W * 0.5, 54, 4], [W * 0.74, 92, 3], [W * 0.42, 40, 2.5]].forEach(([rx, ry, lw], i) => {
      ctx.shadowColor = '#ff7a20'; ctx.shadowBlur = 18;
      ctx.strokeStyle = linear(ctx, -rx, 0, rx, 0, [[0, 'rgba(200,30,10,.0)'], [0.25, '#e0301a'], [0.55, '#ff8a20'], [0.8, '#ffd46a'], [1, 'rgba(255,220,120,0)']]);
      ctx.lineWidth = lw; ctx.beginPath(); ctx.ellipse(0, i * 6, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    });
    ctx.restore();
    // 오른쪽 아래 금빛 광원
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = radial(ctx, W * 0.86, H * 0.76, 0, W * 0.38, [[0, 'rgba(255,220,120,.85)'], [0.3, 'rgba(255,160,40,.35)'], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(0, 0, W, H);
    ctx.restore();
    sparks(ctx, r, 120, ['#ffd27a', '#ff8a30']);
  }

  function bgMessi(ctx, r) {
    ctx.fillStyle = radial(ctx, W * 0.55, H * 0.36, 20, W * 1.0, [[0, '#ef5a24'], [0.35, '#b8300f'], [0.7, '#6a1606'], [1, '#2a0804']]); ctx.fillRect(0, 0, W, H);
    // 금색 동심원 시계판
    ctx.save(); ctx.translate(W * 0.55, H * 0.37); ctx.rotate(-0.12);
    ctx.shadowColor = 'rgba(255,190,80,.6)'; ctx.shadowBlur = 8;
    const rings = [70, 110, 150, 190, 235, 285, 335];
    rings.forEach((R, i) => { ctx.strokeStyle = `rgba(255,${200 - i * 8},${110 - i * 8},${0.55 - i * 0.04})`; ctx.lineWidth = i % 2 ? 1.5 : 3; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.stroke(); });
    // 눈금
    for (let k = 0; k < 120; k++) {
      const a = k * Math.PI / 60, L = k % 10 === 0 ? 26 : k % 5 === 0 ? 16 : 8, R0 = 285;
      ctx.strokeStyle = 'rgba(255,214,130,.6)'; ctx.lineWidth = k % 10 === 0 ? 3 : 1.4;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * (R0 - L), Math.sin(a) * (R0 - L)); ctx.lineTo(Math.cos(a) * R0, Math.sin(a) * R0); ctx.stroke();
    }
    for (let k = 0; k < 60; k++) { const a = k * Math.PI / 30; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 190, Math.sin(a) * 190); ctx.lineTo(Math.cos(a) * (k % 5 ? 200 : 214), Math.sin(a) * (k % 5 ? 200 : 214)); ctx.stroke(); }
    // 기하학 각인: 12각 별, 마름모
    ctx.strokeStyle = 'rgba(255,200,110,.45)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); for (let k = 0; k <= 24; k++) { const a = k * Math.PI / 12, R = k % 2 ? 105 : 148; ctx[k ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R); } ctx.stroke();
    for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(240, 0); ctx.lineTo(258, -9); ctx.lineTo(276, 0); ctx.lineTo(258, 9); ctx.closePath(); ctx.stroke(); ctx.restore(); }
    ctx.beginPath(); ctx.arc(0, 0, 360, -0.4, 1.2); ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,190,100,.35)'; ctx.stroke();
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = radial(ctx, W * 0.55, H * 0.33, 0, W * 0.5, [[0, 'rgba(255,120,60,.45)'], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(0, 0, W, H);
    ctx.restore();
    sparks(ctx, r, 60, ['#ffcf8a', '#ff7a3a']);
  }

  function gearPath(ctx, R, n) {
    ctx.beginPath();
    for (let i = 0; i < n * 4; i++) { const a = i * Math.PI * 2 / (n * 4), rr = R + ((i % 4) === 1 || (i % 4) === 2 ? R * 0.13 : 0); ctx[i ? 'lineTo' : 'moveTo'](rr * Math.cos(a), rr * Math.sin(a)); }
    ctx.closePath();
  }
  function bgDembele(ctx, r) {
    const cx = W * 0.6, cy = H * 0.34;
    ctx.fillStyle = radial(ctx, cx, cy, 0, W * 1.05, [[0, '#ffc45a'], [0.15, '#ff8a1e'], [0.42, '#c84208'], [0.75, '#601804'], [1, '#220802']]); ctx.fillRect(0, 0, W, H);
    // 방사형 빛줄기
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(cx, cy);
    for (let i = 0; i < 46; i++) {
      const a = r() * Math.PI * 2, w = 0.008 + r() * 0.04, L = W * (0.6 + r() * 0.7);
      ctx.fillStyle = radial(ctx, 0, 0, 0, L, [[0, `rgba(255,190,90,${0.35 + r() * 0.35})`], [1, 'rgba(255,120,20,0)']]);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a - w) * L, Math.sin(a - w) * L); ctx.lineTo(Math.cos(a + w) * L, Math.sin(a + w) * L); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // 톱니바퀴
    const gears = [[40, 700, 250, 22, 0.35], [690, 90, 190, 18, 0.35], [600, 520, 120, 14, 0.7], [170, 440, 85, 11, 0.7], [300, 150, 70, 10, 0.7], [660, 800, 100, 13, 0.7], [520, 250, 42, 9, 1], [110, 600, 50, 10, 1], [470, 700, 38, 8, 1], [640, 380, 55, 10, 1], [250, 300, 32, 8, 1]];
    gears.forEach(([x, y, R, n, s]) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(-0.55); ctx.scale(1, 0.6); ctx.rotate(r() * 2);
      ctx.globalAlpha = s; ctx.fillStyle = 'rgba(255,130,30,.22)'; gearPath(ctx, R, n); ctx.fill();
      ctx.shadowColor = '#ff8a20'; ctx.shadowBlur = 10; ctx.strokeStyle = '#ffd78a'; ctx.lineWidth = 2.2 / 0.8; ctx.stroke();
      [0.72, 0.3].forEach(k => { ctx.beginPath(); ctx.arc(0, 0, R * k, 0, Math.PI * 2); ctx.stroke(); });
      for (let j = 0; j < 6; j++) { const a = j * Math.PI / 3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3); ctx.lineTo(Math.cos(a) * R * 0.72, Math.sin(a) * R * 0.72); ctx.lineWidth = R * 0.08; ctx.strokeStyle = 'rgba(255,170,70,.55)'; ctx.stroke(); }
      for (let j = 0; j < 8; j++) { const a = j * Math.PI / 4 + 0.2; ctx.fillStyle = '#ffe2a0'; ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86, 2.6, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    });
    // 회로 조각
    ctx.save(); ctx.strokeStyle = '#ffdc82'; ctx.fillStyle = '#ffdc82'; ctx.lineWidth = 1.6; ctx.shadowColor = '#ff8a20'; ctx.shadowBlur = 8; ctx.lineJoin = 'round';
    const dirs = [[1, -1], [1, 0], [0, -1]];
    for (let i = 0; i < 34; i++) {
      const t = r(); let x = -40 + t * 820 + (r() - 0.5) * 240, y = 860 - t * 820 + (r() - 0.5) * 280;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.moveTo(x, y);
      for (let k = 0, m = 2 + (r() * 3 | 0); k < m; k++) { const [dx, dy] = dirs[r() * 3 | 0], L = 20 + r() * 50, nn = Math.hypot(dx, dy); x += dx / nn * L; y += dy / nn * L; ctx.lineTo(x, y); }
      ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = radial(ctx, cx, cy, 0, W * 0.3, [[0, 'rgba(255,200,110,.6)'], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(0, 0, W, H); ctx.restore();
    sparks(ctx, r, 110, ['#fff0b0', '#ff9a30']);
  }

  function bgRice(ctx, r) {
    const cx = W * 0.55, cy = H * 0.4;
    ctx.fillStyle = radial(ctx, cx, cy, 0, W * 1.0, [[0, '#a8280e'], [0.45, '#5e1206'], [1, '#1a0402']]); ctx.fillRect(0, 0, W, H);
    // 거대한 입체 금속 글자 조각(읽히지 않게 잘라서 비스듬히)
    ctx.save(); ctx.translate(W * 0.62, H * 0.46); ctx.rotate(-0.22); ctx.transform(1, 0, -0.35, 1, 0, 0);
    ctx.font = '900 420px Bitter, "Noto Serif", Georgia, serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    ctx.beginPath(); ctx.rect(-330, -240, 250, 520); ctx.rect(-40, -300, 230, 330); ctx.rect(120, 40, 260, 300); ctx.clip();
    for (let d = 14; d > 0; d -= 2) { ctx.fillStyle = `rgba(${60 + d * 4},${24 + d * 2},10,.9)`; ctx.fillText('RJW', d, d); }
    ctx.fillStyle = linear(ctx, 0, -220, 0, 220, [[0, '#f8d8a0'], [0.35, '#b07a46'], [0.6, '#6a3e20'], [1, '#d8a060']]); ctx.globalAlpha = 0.78; ctx.fillText('RJW', 0, 0);
    ctx.restore();
    // 소용돌이 광선 띠
    ctx.save(); ctx.translate(cx, cy); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const R = 150 + i * 42, a0 = -2.6 + i * 0.5, a1 = a0 + 2.2 + r();
      ctx.save(); ctx.rotate(0.35); ctx.scale(1, 0.55);
      ctx.shadowColor = '#ff6a20'; ctx.shadowBlur = 22;
      ctx.strokeStyle = linear(ctx, -R, 0, R, 0, [[0, 'rgba(255,40,20,0)'], [0.3, 'rgba(255,60,20,.7)'], [0.6, 'rgba(255,150,40,.85)'], [1, 'rgba(255,230,120,.2)']]);
      ctx.lineWidth = 10 + r() * 16; ctx.beginPath(); ctx.arc(0, 0, R, a0, a1); ctx.stroke(); ctx.restore();
    }
    ctx.restore();
    // 금빛 섬광
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    [[W * 0.28, H * 0.3, 140], [W * 0.82, H * 0.52, 120], [W * 0.62, H * 0.18, 90]].forEach(([x, y, R]) => {
      ctx.fillStyle = radial(ctx, x, y, 0, R, [[0, 'rgba(255,236,170,.9)'], [0.25, 'rgba(255,170,60,.45)'], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(x - R, y - R, 2 * R, 2 * R);
      ctx.fillStyle = 'rgba(255,245,210,.85)'; ctx.beginPath(); ctx.moveTo(x - R * 0.9, y); ctx.lineTo(x, y - 3); ctx.lineTo(x + R * 0.9, y); ctx.lineTo(x, y + 3); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, y - R * 0.6); ctx.lineTo(x + 2.5, y); ctx.lineTo(x, y + R * 0.6); ctx.lineTo(x - 2.5, y); ctx.fill();
    });
    ctx.restore();
    sparks(ctx, r, 80, ['#ffe0a0', '#ff6a30']);
  }

  function bgYamal(ctx, r) {
    ctx.fillStyle = '#050505'; ctx.fillRect(0, 0, W, H);
    // 반투명 회색 대형 야구공
    const bx = W * 0.58, by = H * 0.4, R = W * 0.46;
    ctx.save(); ctx.globalAlpha = 0.6;
    ctx.fillStyle = radial(ctx, bx - R * 0.3, by - R * 0.35, R * 0.1, R * 1.15, [[0, '#d8d4cc'], [0.5, '#8a8680'], [1, '#2a2826']]);
    ctx.beginPath(); ctx.arc(bx, by, R, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.42; ctx.strokeStyle = '#c0302a'; ctx.lineWidth = 3;
    [[-1, 0.62], [1, 0.62]].forEach(([s]) => {
      ctx.beginPath(); ctx.ellipse(bx + s * R * 1.05, by, R * 0.62, R * 0.98, 0, s < 0 ? -0.95 : Math.PI - 0.95, s < 0 ? 0.95 : Math.PI + 0.95); ctx.stroke();
      for (let k = -6; k <= 6; k++) {
        const a = (s < 0 ? 0 : Math.PI) + k * 0.15, ex = bx + s * R * 1.05 + R * 0.62 * Math.cos(a), ey = by + R * 0.98 * Math.sin(a);
        ctx.beginPath(); ctx.moveTo(ex - 9, ey - 5 * s); ctx.lineTo(ex + 9, ey + 5 * s); ctx.stroke();
      }
    });
    ctx.restore();
    // 노란 빛망울
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    [[0.47, 0.08, 105, .95], [0.75, 0.1, 50, .8], [0.92, 0.17, 55, .85], [0.06, 0.33, 42, .7], [0.94, 0.78, 95, .9], [0.1, 0.62, 60, .5], [0.66, 0.6, 30, .5], [0.28, 0.9, 70, .45], [0.98, 0.45, 40, .6]].forEach(([x, y, R, a]) => {
      ctx.fillStyle = radial(ctx, x * W, y * H, 0, R, [[0, `rgba(255,214,40,${a})`], [0.72, `rgba(255,190,20,${a * 0.85})`], [1, 'rgba(255,170,0,0)']]);
      ctx.beginPath(); ctx.arc(x * W, y * H, R, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
  }

  function sparks(ctx, r, n, [c1, c2]) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const x = 20 + r() * (W - 40), y = 20 + r() * (H - 60), s = 0.8 + r() * 2.2;
      ctx.shadowColor = c2; ctx.shadowBlur = 8; ctx.fillStyle = c1; ctx.globalAlpha = 0.4 + r() * 0.6;
      ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  const BG = { base: bgBase, A: bgMessi, B: bgDembele, C: bgRice, D: bgYamal };

  function finishBg(ctx) {
    ctx.fillStyle = linear(ctx, 0, H * 0.57, 0, H, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.55)']]); ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = radial(ctx, W / 2, H * 0.42, W * 0.45, W * 0.95, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.45)']]); ctx.fillRect(0, 0, W, H);
  }

  // ---------- 선수 ----------
  function alphaBox(img) {
    const s = Math.min(1, 400 / Math.max(img.width, img.height)), w = Math.max(1, img.width * s | 0), h = Math.max(1, img.height * s | 0);
    const c = cv(w, h), x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data; let t = h, b = -1, l = w, rr = -1;
    for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) if (d[(y * w + i) * 4 + 3] > 40) { if (y < t) t = y; if (y > b) b = y; if (i < l) l = i; if (i > rr) rr = i; }
    if (b < 0) return { x: 0, y: 0, w: img.width, h: img.height };
    return { x: l / s, y: t / s, w: (rr - l + 1) / s, h: (b - t + 1) / s };
  }
  function playerLayer(img, d, adj) {
    const L = cv(W, H), x = L.getContext('2d');
    if (!img) return { L, box: null };
    const bx = alphaBox(img);
    const full = bx.h / bx.w > 1.55;            // 전신 사진이면 하반신을 명판 뒤로 더 내림
    let sc = (full ? 1.24 * H : 0.78 * H) / bx.h;
    sc *= (adj.scale || 100) / 100;
    const dw = img.width * sc, dh = img.height * sc;
    const ox = W * 0.56 - (bx.x + bx.w / 2) * sc + (adj.dx || 0) * W / 100;
    const oy = H * 0.10 - bx.y * sc + (adj.dy || 0) * H / 100;
    x.drawImage(img, ox, oy, dw, dh);
    // 따뜻한 톤
    const T = cv(W, H), tx = T.getContext('2d'); tx.drawImage(L, 0, 0); tx.globalCompositeOperation = 'source-in'; tx.fillStyle = d.rim; tx.fillRect(0, 0, W, H);
    x.save(); x.globalCompositeOperation = 'soft-light'; x.globalAlpha = 0.35; x.drawImage(T, 0, 0); x.restore();
    // 림 라이트(뒤쪽 빛이 위·오른쪽 가장자리에 닿게)
    const Rm = cv(W, H), rx = Rm.getContext('2d'); rx.drawImage(T, 0, 0); rx.globalCompositeOperation = 'destination-out'; rx.drawImage(L, -4, 4);
    x.save(); x.globalCompositeOperation = 'source-atop'; x.shadowColor = d.rim; x.shadowBlur = 5; x.globalAlpha = 0.6; x.drawImage(Rm, 0, 0); x.restore();
    const Rl = cv(W, H), lx = Rl.getContext('2d'); lx.drawImage(T, 0, 0); lx.globalCompositeOperation = 'destination-out'; lx.drawImage(L, 3, 2);
    x.save(); x.globalCompositeOperation = 'source-atop'; x.globalAlpha = 0.25; x.drawImage(Rl, 0, 0); x.restore();
    return { L, T, box: { x: ox + bx.x * sc, y: oy + bx.y * sc, w: bx.w * sc, h: bx.h * sc } };
  }

  // ---------- 프레임 ----------
  const s = 16, tm = 13, tc = 26, bb = 14, GS = 96, PT = 788, PL0 = 168, PR0 = W - 168, PLb = 148, PRb = W - 148;
  function pOpening(c) { c.beginPath(); c.roundRect ? c.roundRect(s, tm, W - 2 * s, H - tm - bb, 10) : c.rect(s, tm, W - 2 * s, H - tm - bb); }
  function pFrame(c) { c.beginPath(); c.rect(0, 0, W, H); if (c.roundRect) c.roundRect(s, tm, W - 2 * s, H - tm - bb, 10); else c.rect(s, tm, W - 2 * s, H - tm - bb); }
  function pLedges(c) {
    c.beginPath();
    c.moveTo(s, tm - 1); c.lineTo(150, tm - 1); c.lineTo(166, tc); c.lineTo(s, tc); c.closePath();
    c.moveTo(W - s, tm - 1); c.lineTo(W - 150, tm - 1); c.lineTo(W - 166, tc); c.lineTo(W - s, tc); c.closePath();
  }
  function pGussets(c, inset) {
    const i = inset || 0; c.beginPath();
    [1, -1].forEach(sg => {
      const X = v => sg > 0 ? v : W - v;
      const A = [s + i * 0.6, tc + i * 0.6], B = [s + GS - i * 2.2, tc + i * 0.6], C = [s + i * 0.6, tc + GS - i * 2.2], K = [s + GS * 0.42, tc + GS * 0.42];
      c.moveTo(X(A[0]), A[1]); c.lineTo(X(B[0]), B[1]); c.quadraticCurveTo(X(K[0]), K[1], X(C[0]), C[1]); c.closePath();
    });
  }
  function pPlate(c, inset) {
    const i = inset || 0, rad = 24 - i * 0.5; c.beginPath();
    c.moveTo(PLb + i, H + 2); c.lineTo(PLb + i, 932); c.lineTo(PL0 + i, PT + rad);
    c.arcTo(PL0 + i, PT + i, PL0 + rad, PT + i, rad); c.lineTo(PR0 - rad, PT + i); c.arcTo(PR0 - i, PT + i, PR0 - i, PT + rad, rad);
    c.lineTo(PRb - i, 932); c.lineTo(PRb - i, H + 2); c.closePath();
  }
  function pSkirt(c) {
    c.beginPath();
    c.moveTo(PLb + 4, 928); c.lineTo(s, 948); c.lineTo(s, H); c.lineTo(PLb + 4, H); c.closePath();
    c.moveTo(PRb - 4, 928); c.lineTo(W - s, 948); c.lineTo(W - s, H); c.lineTo(PRb - 4, H); c.closePath();
  }
  const FINS = [[[93, 940], [121, 850], [152, 842]], [[58, 946], [86, 884], [112, 880]]];
  function pWing(c) {
    c.beginPath();
    [1, -1].forEach(sg => { const X = v => sg > 0 ? v : W - v; const pts = [[58, 946], [86, 884], [112, 880], [121, 850], [152, 842], [PLb + 2, 932]]; pts.forEach(([x, y], k) => c[k ? 'lineTo' : 'moveTo'](X(x), y)); c.closePath(); });
  }
  function pFins(c) {
    c.beginPath();
    FINS.forEach(f => [1, -1].forEach(sg => { f.forEach(([x, y], k) => c[k ? 'lineTo' : 'moveTo'](sg > 0 ? x : W - x, y)); }));
  }

  function metal(ctx, pathFn, P, opt) {
    opt = opt || {};
    ctx.save();
    if (opt.shadow) { ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = opt.shadow; ctx.shadowOffsetY = 2; }
    pathFn(ctx);
    ctx.fillStyle = linear(ctx, 0, opt.y0 || 0, opt.x1 || 140, opt.y1 || H, [[0, P.hi], [0.08, P.lt], [0.22, P.md], [0.38, P.lt], [0.52, P.hi], [0.62, P.lt], [0.8, P.md], [0.92, P.dk], [1, P.md]]);
    ctx.fill(opt.rule || 'nonzero');
    ctx.restore();
    ctx.save(); pathFn(ctx); ctx.clip(opt.rule || 'nonzero');
    ctx.globalAlpha = 0.1; ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = ctx.createPattern(noise(), 'repeat'); ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    // 경사면: 위·왼쪽 밝게, 아래·오른쪽 어둡게
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,245,210,.55)'; ctx.translate(1.2, 1.2); pathFn(ctx); ctx.stroke();
    ctx.translate(-2.4, -2.4); ctx.strokeStyle = 'rgba(20,10,0,.55)'; pathFn(ctx); ctx.stroke();
    ctx.restore();
    ctx.save(); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(15,8,2,.85)'; pathFn(ctx); ctx.stroke(); ctx.restore();
  }

  function drawFrame(ctx, d) {
    const P = PAL[d.frame];
    // 명판 날개 안쪽 어두운 판
    ctx.save(); pWing(ctx); ctx.fillStyle = 'rgba(20,12,6,.92)'; ctx.fill(); ctx.restore();
    // 안쪽 테(빛나는 선)
    ctx.save(); ctx.shadowColor = d.line; ctx.shadowBlur = 14; ctx.strokeStyle = d.line; ctx.lineWidth = 7;
    pOpening(ctx); ctx.stroke(); pGussets(ctx); ctx.stroke(); pLedges(ctx); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.strokeStyle = 'rgba(255,240,200,.9)'; ctx.lineWidth = 2.2; pOpening(ctx); ctx.stroke(); ctx.restore();
    // 바깥 테
    metal(ctx, pFrame, P, { rule: 'evenodd', shadow: 8, x1: W * 0.3 });
    ctx.save(); ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 2; if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(7, 6, W - 14, H - 13, 6); ctx.stroke(); } ctx.restore();
    if (d.green) { ctx.save(); ctx.strokeStyle = d.green; ctx.lineWidth = 4; ctx.shadowColor = d.green; ctx.shadowBlur = 6; ctx.strokeRect(2, 2, W - 4, H - 4); ctx.restore(); }
    metal(ctx, pLedges, P, { shadow: 3 });
    // 모서리 장식
    metal(ctx, c => pGussets(c), P, { shadow: 4 });
    ctx.save(); pGussets(ctx, 7); ctx.fillStyle = linear(ctx, 0, tc, 0, tc + GS, [[0, d.inset[0]], [1, d.inset[1]]]); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
    // 하단 치마·날개 레일
    metal(ctx, pSkirt, P, { shadow: 4, y0: 920, y1: H });
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 4; ctx.lineWidth = 7; ctx.strokeStyle = P.md; pFins(ctx); ctx.stroke();
    ctx.shadowBlur = 0; ctx.lineWidth = 3; ctx.strokeStyle = P.hi; pFins(ctx); ctx.stroke(); ctx.restore();
    // 명판
    metal(ctx, c => pPlate(c), P, { shadow: 10, y0: PT, y1: H });
    ctx.save(); pPlate(ctx, 8); ctx.fillStyle = linear(ctx, 0, PT, 0, H, [[0, d.plate[0]], [1, d.plate[1]]]); ctx.fill(); ctx.clip();
    ctx.globalAlpha = 0.08; ctx.fillStyle = ctx.createPattern(noise(), 'repeat'); ctx.fillRect(0, PT, W, H - PT); ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 8; pPlate(ctx, 8); ctx.stroke();
    ctx.restore();
  }

  // ---------- 글자 ----------
  const NUMFONT = '"Bitter", "Noto Serif", Georgia, serif';
  const KRFONT = '"Noto Sans KR", "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const ROUND = '0689OQDCGS325B', STEM = '147ITLJ/', MID = 'AHPRKMNUVWXYEFZ';
  function stencil(txt, target) {
    const F = 220, c = cv(Math.max(10, txt.length * F), F * 1.4), x = c.getContext('2d');
    x.font = `900 ${F}px ${NUMFONT}`; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff';
    const base = F * 1.1; let px = 10;
    const boxes = [];
    for (const ch of txt) {
      const m = x.measureText(ch); x.fillText(ch, px, base);
      boxes.push({ ch, x0: px - (m.actualBoundingBoxLeft || 0), x1: px + (m.actualBoundingBoxRight || m.width), y0: base - (m.actualBoundingBoxAscent || F * 0.72), y1: base + (m.actualBoundingBoxDescent || 0) });
      px += m.width;
    }
    x.globalCompositeOperation = 'destination-out';
    boxes.forEach(b => {
      const w = b.x1 - b.x0, h = b.y1 - b.y0, gp = Math.max(6, h * 0.055), ch = b.ch.toUpperCase(), mx = (b.x0 + b.x1) / 2;
      if (ROUND.includes(ch)) { x.fillRect(mx - gp / 2, b.y0 - 6, gp, h * 0.2 + 6); x.fillRect(mx - gp / 2, b.y1 - h * 0.2, gp, h * 0.2 + 6); }
      else if (STEM.includes(ch)) { x.fillRect(b.x0 + w * 0.2, b.y0 + h * 0.78, w * 0.6, gp); }
      else if (MID.includes(ch)) { x.fillRect(b.x0 - 4, b.y0 + h * 0.5 - gp / 2, w * 0.32, gp); }
    });
    // 실제 글자 범위로 자르기
    let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9; boxes.forEach(b => { minx = Math.min(minx, b.x0); maxx = Math.max(maxx, b.x1); miny = Math.min(miny, b.y0); maxy = Math.max(maxy, b.y1); });
    const gw = maxx - minx, gh = maxy - miny;
    let k = target.w ? target.w / gw : target.h / gh; if (target.maxW && gw * k > target.maxW) k = target.maxW / gw;
    const o = cv(Math.ceil(gw * k) + 2, Math.ceil(gh * k) + 2); o.getContext('2d').drawImage(c, minx, miny, gw, gh, 1, 1, gw * k, gh * k);
    return o;
  }
  function drawTitle(ctx, m, x, y) {
    const o = cv(m.width + 12, m.height + 12), ox = o.getContext('2d');
    for (let a = 0; a < 16; a++) { const r = 2.6; ox.drawImage(m, 6 + Math.cos(a * Math.PI / 8) * r, 6 + Math.sin(a * Math.PI / 8) * r); }
    ox.globalCompositeOperation = 'source-in'; ox.fillStyle = '#0a0604'; ox.fillRect(0, 0, o.width, o.height);
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 8; ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 4; ctx.drawImage(o, x - 6, y - 6); ctx.restore();
    const f = cv(m.width, m.height), fx = f.getContext('2d'); fx.drawImage(m, 0, 0); fx.globalCompositeOperation = 'source-in';
    fx.fillStyle = linear(fx, 0, 0, 0, m.height, [[0, '#ffffff'], [1, '#e9e6e0']]); fx.fillRect(0, 0, m.width, m.height);
    ctx.drawImage(f, x, y);
  }

  // ---------- 특성 배지 ----------
  function hexPath(c, cx, cy, w) {
    const R = w / Math.sqrt(3); c.beginPath();
    for (let k = 0; k < 6; k++) { const a = Math.PI / 2 + k * Math.PI / 3; c[k ? 'lineTo' : 'moveTo'](cx + R * Math.cos(a), cy + R * Math.sin(a)); }
    c.closePath(); return R;
  }
  function drawBadge(ctx, cx, cy, w, unique, symImg) {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 8; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 4;
    const R = hexPath(ctx, cx, cy, w);
    const gold = linear(ctx, cx - w * 0.2, cy - R, cx + w * 0.15, cy + R, [[0, '#fff2b0'], [0.45, '#e2bd5c'], [1, '#9c7425']]);
    ctx.fillStyle = unique ? '#0d0d0f' : gold; ctx.fill(); ctx.restore();
    ctx.save(); hexPath(ctx, cx, cy, w); ctx.lineJoin = 'round';
    if (unique) { ctx.strokeStyle = gold; ctx.lineWidth = w * 0.065; ctx.stroke(); hexPath(ctx, cx, cy, w * 0.8); ctx.strokeStyle = 'rgba(226,189,92,.45)'; ctx.lineWidth = 1.4; ctx.stroke(); }
    else { ctx.strokeStyle = '#4d3a10'; ctx.lineWidth = w * 0.055; ctx.stroke(); hexPath(ctx, cx, cy, w * 0.82); ctx.strokeStyle = 'rgba(255,248,210,.55)'; ctx.lineWidth = 1.8; ctx.stroke(); }
    ctx.restore();
    if (symImg) { const k = w / 90; ctx.drawImage(symImg, cx - 50 * k, cy - 55 * k, 100 * k, 110 * k); }
    if (!unique) { ctx.save(); hexPath(ctx, cx, cy, w * 0.86); ctx.clip(); ctx.fillStyle = linear(ctx, 0, cy - w * 0.6, 0, cy, [[0, 'rgba(255,255,255,.16)'], [1, 'rgba(255,255,255,0)']]); ctx.fillRect(cx - w, cy - w, 2 * w, w); ctx.restore(); }
  }

  // 특성 배지 위치(개수에 따라 크기를 줄여 명판 위에 맞춤) — 등록 때 배지만 다시 그릴 때도 같은 값을 씀
  function badgeLayout(n) {
    let w = n >= 3 ? W * 0.12 : W * 0.14;
    const hh = () => 2 * w / Math.sqrt(3), gap = 8, top = H * 0.49, maxB = PT - 10;
    while (top + n * hh() + (n - 1) * gap > maxB && w > 50) w -= 2;
    return Array.from({ length: n }, (_, i) => ({ cx: 95, cy: top + hh() / 2 + i * (hh() + gap), w }));
  }

  // ---------- 본체 ----------
  function textMask(txt, font, size, maxW) {
    const c = cv(10, 10), x = c.getContext('2d'); x.font = `${font.replace('$', size)}`;
    let m = x.measureText(txt);
    if (maxW && m.width > maxW) { size = Math.floor(size * maxW / m.width); x.font = font.replace('$', size); m = x.measureText(txt); }
    const asc = m.actualBoundingBoxAscent || size * 0.8, des = m.actualBoundingBoxDescent || size * 0.2;
    const o = cv(Math.ceil(m.width) + 8, Math.ceil(asc + des) + 8), ox = o.getContext('2d');
    ox.font = font.replace('$', size); ox.fillStyle = '#fff'; ox.fillText(txt, 4, 4 + asc);
    return { c: o, size };
  }

  async function renderCard(canvas, o) {
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d'), d = DESIGNS[o.design] || DESIGNS.base, r = rng(o.seed || 7);
    ctx.clearRect(0, 0, W, H);
    (BG[o.design] || BG.base)(ctx, r); finishBg(ctx);
    // 선수
    const pl = playerLayer(o.player, d, o.adjust || {});
    if (o.player) {
      ctx.save(); ctx.shadowColor = d.glow; ctx.shadowBlur = 30; ctx.shadowOffsetX = 4000; ctx.globalAlpha = 0.45; ctx.drawImage(pl.T, -4000, 0); ctx.restore();   // 실루엣은 화면 밖에, 빛(그림자)만 선수 뒤에
      ctx.drawImage(pl.L, 0, 0);
    }
    drawFrame(ctx, d);
    // 능력치 숫자·포지션
    const NX = 27, NY = 40;
    const num = stencil(String(o.ovr || ''), { w: W * 0.25, maxW: W * 0.3 });
    if (o.ovr !== '' && o.ovr != null) drawTitle(ctx, num, NX + (W * 0.25 - num.width) / 2, NY);
    const pos = String(o.pos || '').toUpperCase();
    let posBottom = NY + num.height;
    if (pos) {
      const pm = stencil(pos, { h: num.height * 0.47, maxW: W * 0.32 });
      const px = Math.max(24, NX + W * 0.125 - pm.width / 2), py = NY + num.height + 12;
      drawTitle(ctx, pm, px, py); posBottom = py + pm.height;
    }
    // 팀 로고
    if (o.logo) {
      let lw = W * 0.19, lh = o.logo.height * lw / o.logo.width; if (lh > H * 0.15) { lh = H * 0.15; lw = o.logo.width * lh / o.logo.height; }
      const lx = 30 + (W * 0.19 - lw) / 2, ly = posBottom + 30;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 8; ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 4; ctx.drawImage(o.logo, lx, ly, lw, lh); ctx.restore();
    }
    // 특성 배지
    const tr = (o.traits || []).filter(t => t && t.name);
    if (tr.length) badgeLayout(tr.length).forEach((b, i) => drawBadge(ctx, b.cx, b.cy, b.w, tr[i].unique, tr[i].img));
    // 명판 글자
    if (o.name) {
      const nm = textMask(o.name, `900 $px ${KRFONT}`, 54, 2 * (W / 2 - PL0) - 36);
      const f = cv(nm.c.width, nm.c.height), fx = f.getContext('2d'); fx.drawImage(nm.c, 0, 0); fx.globalCompositeOperation = 'source-in';
      fx.fillStyle = linear(fx, 0, 0, 0, f.height, [[0, '#fff3c0'], [0.5, '#f0c46a'], [1, '#c9831e']]); fx.fillRect(0, 0, f.width, f.height);
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 3; ctx.drawImage(f, W / 2 - f.width / 2, 852 - f.height / 2); ctx.restore();
    }
    if (o.team) {
      const tmm = textMask(o.team, `500 $px ${KRFONT}`, 34, 2 * (W / 2 - PL0) - 30);
      const f = cv(tmm.c.width, tmm.c.height), fx = f.getContext('2d'); fx.drawImage(tmm.c, 0, 0); fx.globalCompositeOperation = 'source-in'; fx.fillStyle = '#f0d496'; fx.fillRect(0, 0, f.width, f.height);
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 2; ctx.drawImage(f, W / 2 - f.width / 2, 922 - f.height / 2); ctx.restore();
    }
    return { box: pl.box };
  }

  g.CardRender = { W, H, DESIGNS, renderCard, alphaBox, badgeLayout, drawBadge };
})(window);

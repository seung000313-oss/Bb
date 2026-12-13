/* 선수 키우기 그림 (가명판) — 저장소 안에서 코드로 그리는 도트·SVG만 쓴다(외부 이미지 없음).
   portrait(doc, look, tuning, opts) : 16×16 도트 프로필(피부·머리 모양·머리색·수염·눈) → svg 요소
   opts: { size, color(유니폼 색), number, mood: 'happy'|'sad'|undefined }
   scene(doc, kind, look, tuning, opts) : 상황 그림(64×32 SVG). 배경·소품 + 가운데 도트 선수(표정). kind는 SCENES 키.
   SVG를 못 만드는 환경(간이 DOM)에서는 span 하나를 돌려준다. 글자는 textContent로만 넣는다. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerUI = root.CareerUI || {}; root.CareerUI.art = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  function hex(v, d) { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d; }
  function shade(c, k) {
    var n = parseInt(c.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    var f = function (x) { return Math.max(0, Math.min(255, Math.round(x * k))); };
    return '#' + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1);
  }

  // 픽셀 목록 [x, y, 색 키]
  function pixels(look, tuning, mood) {
    var L = tuning.look, px = [], put = function (x, y, c) { px.push([x, y, c]); };
    var rect = function (x0, y0, x1, y1, c) { for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) put(x, y, c); };
    // 유니폼·목·얼굴·귀
    rect(2, 14, 13, 15, 'shirt'); rect(6, 14, 9, 14, 'collar');
    rect(6, 13, 9, 13, 'skinD');
    rect(4, 4, 11, 12, 'skin'); rect(5, 12, 10, 12, 'skin');
    put(3, 7, 'skin'); put(3, 8, 'skinD'); put(12, 7, 'skin'); put(12, 8, 'skinD');
    var hair = (L.hair[look.hair] || L.hair[0]).id, beard = (L.beard[look.beard] || L.beard[0]).id, eyes = (L.eyes[look.eyes] || L.eyes[0]).id;
    if (hair === 'short') { rect(4, 2, 11, 3, 'hair'); put(4, 4, 'hair'); put(11, 4, 'hair'); rect(5, 1, 10, 1, 'hair'); }
    else if (hair === 'buzz') { rect(4, 3, 11, 3, 'hairL'); rect(5, 2, 10, 2, 'hairL'); }
    else if (hair === 'side') { rect(4, 2, 11, 3, 'hair'); rect(4, 4, 7, 4, 'hair'); rect(5, 1, 10, 1, 'hair'); put(11, 4, 'hair'); }
    else if (hair === 'long') { rect(4, 2, 11, 3, 'hair'); rect(5, 1, 10, 1, 'hair'); rect(3, 3, 3, 10, 'hair'); rect(12, 3, 12, 10, 'hair'); put(4, 4, 'hair'); put(11, 4, 'hair'); }
    // 눈썹·눈·입
    rect(5, 6, 6, 6, 'hair'); rect(9, 6, 10, 6, 'hair');
    if (eyes === 'dot') { put(6, 7, 'eye'); put(9, 7, 'eye'); }
    else if (eyes === 'line') { rect(5, 7, 6, 7, 'eye'); rect(9, 7, 10, 7, 'eye'); }
    else { rect(5, 7, 6, 8, 'eye'); rect(9, 7, 10, 8, 'eye'); put(5, 7, 'white'); put(9, 7, 'white'); }
    put(7, 9, 'skinD');
    rect(7, 10, 8, 10, 'mouth');
    if (mood === 'happy') { rect(6, 10, 9, 10, 'mouth'); put(5, 9, 'mouth'); put(10, 9, 'mouth'); }
    else if (mood === 'sad') { put(6, 11, 'mouth'); put(9, 11, 'mouth'); }
    if (beard === 'stubble') { [[5, 11], [7, 11], [9, 11], [6, 12], [8, 12], [10, 11], [4, 10], [11, 10]].forEach(function (p) { put(p[0], p[1], 'hairL'); }); }
    else if (beard === 'mustache') rect(6, 9, 9, 9, 'hair');
    else if (beard === 'goatee') { rect(7, 11, 8, 12, 'hair'); rect(6, 9, 9, 9, 'hair'); }
    else if (beard === 'full') { rect(4, 9, 11, 12, 'hair'); rect(7, 10, 8, 10, 'mouth'); put(7, 9, 'hair'); put(8, 9, 'hair'); }
    return px;
  }

  function palette(look, tuning, color) {
    var L = tuning.look, skin = hex(L.skin[look.skin], '#e0b48c'), hair = hex(L.hairColor[look.hairColor], '#222222'), shirt = hex(color, '#2f7df6');
    return { skin: skin, skinD: shade(skin, 0.82), hair: hair, hairL: shade(hair, 1.35), eye: '#111111', white: '#ffffff', mouth: shade(skin, 0.62), shirt: shirt, collar: shade(shirt, 0.7) };
  }

  function portrait(doc, look, tuning, opts) {
    opts = opts || {};
    var size = opts.size || 96, pal = palette(look || {}, tuning, opts.color);
    if (typeof doc.createElementNS !== 'function') {
      var s = doc.createElement('span'); s.className = 'portrait'; s.setAttribute('data-art', 'portrait'); return s;
    }
    var svg = doc.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', String(size)); svg.setAttribute('height', String(size));
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('class', 'portrait');
    svg.setAttribute('data-art', 'portrait');
    var bg = doc.createElementNS(NS, 'rect');
    bg.setAttribute('width', '16'); bg.setAttribute('height', '16'); bg.setAttribute('rx', '2'); bg.setAttribute('fill', '#0b2a2e');
    svg.appendChild(bg);
    pixels(look || {}, tuning, opts.mood).forEach(function (p) {
      var r = doc.createElementNS(NS, 'rect');
      r.setAttribute('x', String(p[0])); r.setAttribute('y', String(p[1])); r.setAttribute('width', '1'); r.setAttribute('height', '1');
      r.setAttribute('fill', pal[p[2]]);
      svg.appendChild(r);
    });
    if (opts.number != null) {
      var t = doc.createElementNS(NS, 'text');
      t.setAttribute('x', '8'); t.setAttribute('y', '15.6'); t.setAttribute('text-anchor', 'middle'); t.setAttribute('font-size', '2.4');
      t.setAttribute('fill', '#ffffff'); t.setAttribute('font-weight', '700');
      t.textContent = String(opts.number);
      svg.appendChild(t);
    }
    return svg;
  }

  // ---- 상황 그림 ----
  // 각 장면: 배경 두 색(위·아래) + 소품 도형 목록 [모양, ...값]. 좌표는 64×32 기준. 선수 도트는 가운데(24~39, 16~31).
  var R = function (x, y, w, h, c) { return ['rect', x, y, w, h, c]; };
  var Ci = function (x, y, r, c) { return ['circle', x, y, r, c]; };
  function confetti(n, seed, cols) {
    var out = [], v = seed;
    for (var i = 0; i < n; i++) { v = (v * 9301 + 49297) % 233280; var x = v % 64; v = (v * 9301 + 49297) % 233280; var y = v % 14; out.push(R(x, y, 1, 1, cols[i % cols.length])); }
    return out;
  }
  function rain(n) { var out = []; for (var i = 0; i < n; i++) out.push(R((i * 7) % 64, (i * 5) % 18, 0.4, 3, '#9ec9ff')); return out; }
  function trophy(x, y) { return [R(x, y, 6, 4, '#ffd23f'), R(x + 2, y + 4, 2, 3, '#e0a800'), R(x + 1, y + 7, 4, 1, '#8a5a00'), R(x - 1, y + 1, 1, 2, '#ffd23f'), R(x + 6, y + 1, 1, 2, '#ffd23f')]; }
  function stands(c) { var out = []; for (var i = 0; i < 16; i++) out.push(R(i * 4, 10 + (i % 2), 3, 2, c)); return out; }
  var SCENES = {
    champ: { sky: ['#2b1d00', '#6b4b00'], ground: '#2f7d3a', props: function () { return stands('#c79a2a').concat(confetti(40, 7, ['#ffd23f', '#ff4d4d', '#4da3ff', '#3ddc84', '#ffffff']), trophy(46, 15), trophy(12, 15)); } },
    top: { sky: ['#071a3a', '#1b3f7a'], ground: '#2f7d3a', props: function () { return stands('#7fa3d6').concat([Ci(10, 6, 3, '#ffd23f'), Ci(54, 5, 3, '#ff6b6b'), Ci(32, 3, 2, '#7fe0ff')], confetti(20, 3, ['#ffd23f', '#ffffff'])); } },
    fall: { sky: ['#3a1a05', '#8a3d10'], ground: '#3d7a35', props: function () { return stands('#d68a3a').concat([R(4, 2, 1, 8, '#cccccc'), R(2, 1, 5, 2, '#fff6c0'), R(59, 2, 1, 8, '#cccccc'), R(57, 1, 5, 2, '#fff6c0')], confetti(8, 5, ['#ffb347'])); } },
    mid: { sky: ['#1d2a3a', '#4a5a6a'], ground: '#3a6e36', props: function () { return stands('#55697a').concat([Ci(52, 6, 4, '#c9d3dc'), Ci(56, 6, 3, '#c9d3dc')]); } },
    low: { sky: ['#20262c', '#3a4148'], ground: '#355f33', props: function () { return stands('#3f4a52').concat([Ci(12, 5, 5, '#6b737a'), Ci(18, 5, 4, '#6b737a'), Ci(48, 6, 5, '#6b737a')]); } },
    last: { sky: ['#101418', '#262c33'], ground: '#2c4f2b', props: function () { return stands('#2e3740').concat([Ci(14, 4, 6, '#4a5158'), Ci(46, 4, 6, '#4a5158')], rain(40)); } }
  };

  function scene(doc, kind, look, tuning, opts) {
    opts = opts || {};
    var sc = SCENES[kind] || SCENES.mid;
    if (typeof doc.createElementNS !== 'function') {
      var s = doc.createElement('span'); s.className = 'scene'; s.setAttribute('data-art', 'scene-' + (SCENES[kind] ? kind : 'mid')); return s;
    }
    var mk = function (tag, a) { var e = doc.createElementNS(NS, tag); Object.keys(a).forEach(function (k) { e.setAttribute(k, String(a[k])); }); return e; };
    var svg = mk('svg', { viewBox: '0 0 64 32', width: '100%', 'shape-rendering': 'crispEdges', class: 'scene scene-' + (SCENES[kind] ? kind : 'mid'), 'data-art': 'scene-' + (SCENES[kind] ? kind : 'mid') });
    svg.appendChild(mk('rect', { x: 0, y: 0, width: 64, height: 9, fill: sc.sky[0] }));
    svg.appendChild(mk('rect', { x: 0, y: 9, width: 64, height: 7, fill: sc.sky[1] }));
    svg.appendChild(mk('rect', { x: 0, y: 16, width: 64, height: 16, fill: sc.ground }));
    sc.props().forEach(function (p) {
      svg.appendChild(p[0] === 'circle' ? mk('circle', { cx: p[1], cy: p[2], r: p[3], fill: p[4] }) : mk('rect', { x: p[1], y: p[2], width: p[3], height: p[4], fill: p[5] }));
    });
    var pal = palette(look || {}, tuning, opts.color), g = mk('g', { transform: 'translate(24 16)', class: 'scene-me' });
    pixels(look || {}, tuning, opts.mood).forEach(function (p) { g.appendChild(mk('rect', { x: p[0], y: p[1], width: 1, height: 1, fill: pal[p[2]] })); });
    svg.appendChild(g);
    return svg;
  }

  return { portrait: portrait, scene: scene, SCENES: SCENES, pixels: pixels, palette: palette, NS: NS };
});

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
    last: { sky: ['#101418', '#262c33'], ground: '#2c4f2b', props: function () { return stands('#2e3740').concat([Ci(14, 4, 6, '#4a5158'), Ci(46, 4, 6, '#4a5158')], rain(40)); } },
    // ---- 이벤트 장면 ----
    train: { sky: ['#3a2f28', '#5a4a3a'], ground: '#6b5440', props: function () { return [R(2, 18, 16, 1, '#a0a0a0'), R(1, 16, 2, 5, '#333333'), R(17, 16, 2, 5, '#333333'), R(46, 10, 14, 1, '#7a6a5a'), R(47, 11, 1, 10, '#7a6a5a'), R(58, 11, 1, 10, '#7a6a5a'), R(49, 13, 2, 3, '#444444'), R(53, 13, 2, 3, '#444444'), Ci(8, 5, 3, '#f2f2f2'), R(8, 3, 0.5, 2.5, '#222222'), R(8, 5, 2, 0.5, '#222222'), R(41, 17, 1, 2, '#9ec9ff'), R(22, 18, 1, 2, '#9ec9ff')]; } },
    rest: { sky: ['#0b1030', '#1a2250'], ground: '#3b2f4a', props: function () { return confetti(14, 3, ['#fff6c0']).concat([Ci(52, 5, 3, '#fff6c0'), Ci(53.5, 4, 2.4, '#0b1030'), R(42, 21, 20, 6, '#c9d3dc'), R(42, 19, 6, 3, '#ffffff'), R(42, 27, 1, 4, '#5a4a3a'), R(61, 27, 1, 4, '#5a4a3a'), R(6, 6, 3, 1, '#9fd0d5'), R(8, 7, 1, 1, '#9fd0d5'), R(6, 8, 3, 1, '#9fd0d5'), R(12, 3, 2, 1, '#9fd0d5'), R(13, 4, 1, 1, '#9fd0d5'), R(12, 5, 2, 1, '#9fd0d5')]); } },
    injury: { sky: ['#dfe8ee', '#c4d2db'], ground: '#9aa9b3', props: function () { return [R(6, 4, 7, 2, '#e03131'), R(8.5, 1.5, 2, 7, '#e03131'), R(44, 18, 16, 8, '#ffffff'), R(44, 17, 16, 1, '#e9ecef'), R(46, 26, 1, 5, '#868e96'), R(57, 26, 1, 5, '#868e96'), R(50, 6, 8, 5, '#74c0fc'), R(52, 4, 4, 2, '#e9ecef'), R(4, 22, 8, 4, '#a5d8ff'), R(5, 21, 6, 1, '#d0ebff')]; } },
    fans: { sky: ['#0d1b2a', '#1b3a5a'], ground: '#2f7d3a', props: function () {
      var out = [];
      for (var i = 0; i < 20; i++) out.push(Ci(2 + i * 3.2, 11 + (i % 2), 1.3, ['#ffd23f', '#ff6b6b', '#74c0fc', '#ffffff', '#b197fc'][i % 5]));
      return out.concat([R(4, 2, 14, 5, '#ffffff'), R(5, 3, 12, 3, '#ff6b6b'), R(46, 3, 3, 2, '#ff6b6b'), R(48, 2, 2, 2, '#ff6b6b'), R(45, 2, 2, 2, '#ff6b6b'), R(54, 5, 2, 2, '#ff8787'), R(53, 4, 1, 1, '#ff8787'), R(56, 4, 1, 1, '#ff8787')]);
    } },
    media: { sky: ['#1b1b24', '#2c2c3a'], ground: '#2a2a33', props: function () { return [Ci(8, 6, 3, '#ffffff'), Ci(56, 4, 2, '#ffffff'), Ci(46, 8, 1.5, '#fff6c0'), R(4, 14, 10, 7, '#495057'), R(13, 16, 3, 3, '#343a40'), Ci(9, 17.5, 2, '#212529'), R(8, 21, 2, 10, '#495057'), R(44, 14, 1, 10, '#adb5bd'), R(43, 13, 3, 2, '#212529'), R(50, 15, 1, 9, '#adb5bd'), R(49, 14, 3, 2, '#c92a2a'), R(20, 22, 2, 1, '#adb5bd'), R(19, 21, 2, 2, '#212529')]; } },
    wedding: { sky: ['#ffe3ef', '#ffd0e3'], ground: '#f6f0f3', props: function () { return [R(18, 6, 2, 26, '#ffffff'), R(44, 6, 2, 26, '#ffffff'), R(18, 4, 28, 2, '#ffffff'), Ci(19, 8, 1.6, '#ff8fab'), Ci(45, 8, 1.6, '#ff8fab'), Ci(32, 4, 1.6, '#ff8fab'), Ci(25, 5, 1.2, '#ffc2d1'), Ci(39, 5, 1.2, '#ffc2d1'), R(6, 5, 3, 2, '#ff6b9a'), R(8, 4, 2, 2, '#ff6b9a'), R(5, 4, 2, 2, '#ff6b9a'), R(54, 7, 3, 2, '#ff6b9a'), R(56, 6, 2, 2, '#ff6b9a'), R(53, 6, 2, 2, '#ff6b9a')].concat(confetti(16, 11, ['#ffffff', '#ffc2d1'])); } },
    baby: { sky: ['#e8f6ff', '#d0ecff'], ground: '#f3efe6', props: function () { return [R(44, 18, 16, 8, '#ffe8a3'), R(44, 16, 1, 14, '#c9a86a'), R(59, 16, 1, 14, '#c9a86a'), R(46, 16, 1, 10, '#c9a86a'), R(50, 16, 1, 10, '#c9a86a'), R(54, 16, 1, 10, '#c9a86a'), R(51, 2, 1, 6, '#adb5bd'), R(46, 7, 12, 1, '#adb5bd'), Ci(46, 9, 1.4, '#ffd23f'), Ci(52, 10, 1.4, '#74c0fc'), Ci(58, 9, 1.4, '#ff8fab'), R(6, 20, 3, 6, '#ffffff'), R(6.5, 18, 2, 2, '#ffc078')]; } },
    scandal: { sky: ['#1a1014', '#33161e'], ground: '#2a1d22', props: function () { return [R(4, 6, 12, 20, '#212529'), R(5, 8, 10, 15, '#f1f3f5'), R(9, 10, 2, 7, '#e03131'), R(9, 19, 2, 2, '#e03131'), R(48, 2, 4, 1, '#ffd43b'), R(47, 3, 3, 3, '#ffd43b'), R(49, 6, 4, 1, '#ffd43b'), R(50, 7, 2, 4, '#ffd43b'), R(52, 14, 6, 4, '#495057'), R(55, 12, 6, 4, '#495057')]; } },
    scout: { sky: ['#7fc4ff', '#bfe3ff'], ground: '#4caf50', props: function () { return [Ci(10, 5, 3, '#fff3bf'), R(48, 14, 6, 10, '#343a40'), Ci(51, 12, 2, '#e0b48c'), R(54, 16, 3, 2, '#212529'), R(44, 16, 4, 5, '#ffffff'), R(4, 14, 5, 9, '#495057'), Ci(6.5, 12, 2, '#c69c6d'), R(8, 15, 3, 4, '#ffffff'), R(0, 16, 64, 1, '#ffffff')]; } },
    position: { sky: ['#8ccfff', '#c5e8ff'], ground: '#4caf50', props: function () { return [R(6, 24, 3, 3, '#ffffff'), R(55, 24, 3, 3, '#ffffff'), R(30, 17, 4, 2, '#ffffff'), R(8, 18, 48, 1, '#d9a066'), Ci(50, 8, 4, '#8b5a2b'), Ci(50, 8, 2.5, '#a0522d'), R(47, 4, 2, 4, '#8b5a2b'), R(51, 3, 2, 4, '#8b5a2b'), Ci(10, 7, 1.6, '#ffffff'), R(9.5, 6, 1, 0.4, '#e03131')]; } },
    bullpen: { sky: ['#3a2a4a', '#6a4a6a'], ground: '#3d7a35', props: function () { return [R(0, 12, 64, 4, '#2b8a3e'), R(0, 11, 64, 1, '#ffd43b'), Ci(12, 24, 6, '#b5651d'), R(9, 22, 6, 1, '#ffffff'), R(48, 14, 8, 10, '#495057'), R(50, 16, 4, 3, '#212529'), R(51, 19, 2, 3, '#e03131'), Ci(56, 4, 2, '#fff6c0')]; } },
    pitch: { sky: ['#122b3a', '#1f4a5e'], ground: '#2f7d3a', props: function () { return [Ci(10, 9, 5, '#ffffff'), R(7, 6, 0.6, 7, '#e03131'), R(13, 6, 0.6, 7, '#e03131'), R(46, 4, 2, 2, '#ffd43b'), R(49, 6, 2, 2, '#ffd43b'), R(51, 9, 2, 2, '#ffd43b'), R(52, 12, 2, 2, '#ffd43b'), R(52, 15, 2, 2, '#ffd43b'), Ci(52, 19, 2, '#ffffff')]; } },
    plane: { sky: ['#4dabf7', '#a5d8ff'], ground: '#868e96', props: function () { return [Ci(8, 5, 3, '#ffffff'), Ci(11, 5, 2.5, '#ffffff'), Ci(56, 8, 2.5, '#ffffff'), R(42, 3, 16, 3, '#f8f9fa'), R(56, 2, 3, 2, '#f8f9fa'), R(47, 0, 3, 3, '#dee2e6'), R(47, 6, 3, 3, '#dee2e6'), R(43, 4, 12, 1, '#4dabf7'), R(0, 22, 64, 1, '#ffffff'), R(8, 24, 6, 6, '#e67700'), R(10, 23, 2, 1, '#343a40')]; } },
    home: { sky: ['#ffa94d', '#ffd8a8'], ground: '#3d7a35', props: function () { return stands('#c2410c').concat([Ci(32, 9, 5, '#fff3bf'), R(6, 22, 6, 7, '#1971c2'), R(8, 21, 2, 1, '#343a40'), R(50, 3, 1, 10, '#adb5bd'), R(51, 3, 8, 5, '#ffffff'), Ci(55, 5.5, 1.5, '#e03131')]); } },
    award: { sky: ['#140b24', '#2b1a4a'], ground: '#3a2a5a', props: function () { return [R(30, 0, 4, 16, '#fff6c0'), R(26, 16, 12, 1, '#fff6c0')].concat(trophy(48, 14), confetti(18, 5, ['#ffd23f', '#ffffff'])); } },
    study: { sky: ['#1c2733', '#2d3e50'], ground: '#3b3b46', props: function () { return [R(42, 4, 20, 12, '#212529'), R(43, 5, 18, 10, '#1864ab'), R(45, 12, 2, 2, '#69db7c'), R(48, 10, 2, 4, '#69db7c'), R(51, 8, 2, 6, '#69db7c'), R(54, 6, 2, 8, '#ffd43b'), R(57, 9, 2, 5, '#69db7c'), R(4, 20, 14, 2, '#8b5a2b'), R(6, 17, 6, 3, '#f1f3f5')]; } },
    charity: { sky: ['#fff4e6', '#ffe8cc'], ground: '#94d82d', props: function () { return [R(6, 20, 4, 7, '#ff8787'), Ci(8, 18.5, 2, '#e0b48c'), R(52, 20, 4, 7, '#74c0fc'), Ci(54, 18.5, 2, '#c69c6d'), R(30, 3, 2, 2, '#ff6b6b'), R(33, 3, 2, 2, '#ff6b6b'), R(30, 5, 5, 2, '#ff6b6b'), R(31, 7, 3, 1, '#ff6b6b'), R(4, 4, 16, 4, '#ffffff'), R(5, 5, 14, 2, '#ffa94d')]; } },
    bat: { sky: ['#0b1d2e', '#173a55'], ground: '#2f7d3a', props: function () { return stands('#4a6a8a').concat([R(42, 16, 2, 12, '#c08040'), R(43, 13, 1, 3, '#c08040'), Ci(12, 14, 1.6, '#ffffff'), R(13, 13.8, 6, 0.4, '#ffffff'), R(28, 28, 8, 2, '#ffffff'), Ci(6, 3, 2, '#fff6c0'), Ci(58, 3, 2, '#fff6c0')]); } },
    contract: { sky: ['#212529', '#343a40'], ground: '#5c3d2e', props: function () { return [R(18, 14, 28, 10, '#f8f9fa'), R(20, 16, 18, 1, '#adb5bd'), R(20, 18, 14, 1, '#adb5bd'), R(20, 20, 10, 1, '#adb5bd'), R(36, 21, 8, 1, '#1c7ed6'), R(44, 10, 2, 12, '#ffd43b'), R(44, 22, 2, 1, '#343a40'), Ci(10, 6, 2, '#fff6c0'), Ci(54, 6, 2, '#fff6c0')].concat(confetti(14, 3, ['#ffd23f', '#ffffff'])); } },
    trade: { sky: ['#e7f5ff', '#d0ebff'], ground: '#868e96', props: function () { return [R(6, 16, 12, 10, '#1971c2'), R(8, 14, 8, 2, '#1971c2'), R(46, 16, 12, 10, '#e03131'), R(48, 14, 8, 2, '#e03131'), R(24, 18, 14, 2, '#343a40'), R(36, 16, 2, 2, '#343a40'), R(36, 20, 2, 2, '#343a40'), R(26, 23, 14, 2, '#343a40'), R(26, 21, 2, 2, '#343a40'), R(26, 25, 2, 2, '#343a40')]; } },
    mound: { sky: ['#0b1d2e', '#173a55'], ground: '#2f7d3a', props: function () { return stands('#4a6a8a').concat([Ci(32, 30, 12, '#b5651d'), R(28, 28, 8, 1, '#ffffff'), Ci(48, 18, 1.6, '#ffffff'), R(50, 17.8, 6, 0.4, '#ffffff'), R(6, 20, 8, 1, '#ffffff'), Ci(6, 3, 2, '#fff6c0'), Ci(58, 3, 2, '#fff6c0')]); } }
  };
  // 이벤트에 그림이 지정되지 않았을 때: 직접 플레이는 타석·마운드, 나머지는 보통 장면
  function eventArt(ev, role) {
    if (ev && typeof ev.art === 'string' && SCENES[ev.art]) return ev.art;
    if (ev && ev.kind === 'play') return ev.when && ev.when.role === 'P' ? 'mound' : ev.when && ev.when.role === 'B' ? 'bat' : (role === 'P' ? 'mound' : 'bat');
    return 'mid';
  }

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

  return { portrait: portrait, scene: scene, eventArt: eventArt, SCENES: SCENES, pixels: pixels, palette: palette, NS: NS };
});

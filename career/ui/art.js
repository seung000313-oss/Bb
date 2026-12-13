/* 선수 키우기 그림 (가명판) — 저장소 안에서 코드로 그리는 도트·SVG만 쓴다(외부 이미지 없음).
   portrait(doc, look, tuning, opts) : 16×16 도트 프로필(피부·머리 모양·머리색·수염·눈) → svg 요소
   opts: { size, color(유니폼 색), number }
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
  function pixels(look, tuning) {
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
    pixels(look || {}, tuning).forEach(function (p) {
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

  return { portrait: portrait, pixels: pixels, palette: palette, NS: NS };
});

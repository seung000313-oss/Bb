/* 선수 키우기 그림 (본게임 실명판 전용)
   - 얼굴: 본게임 노멀카드 도트 얼굴(assets/pixface.js pfDraw, 32×32)을 그대로 쓴다. 고른 부위(피부·얼굴형·눈·눈썹·코·입·머리 길이·머리색·수염)를 넘긴다.
   - 장면: 이벤트마다 핵심 소품 1~2개만 간결하게 그린다(128×64). 왼쪽에 내 선수 얼굴, 오른쪽에 소품.
   CareerUI.realArt.create({ base, faceDraw?, uniOf?, clubs }) → { portrait, scene, eventArt, traitsOf }
   글자는 넣지 않는다(그림만). */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerUI = root.CareerUI || {}; root.CareerUI.realArt = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  // 본게임 노멀카드 외형 값(pixface.js pfTraits와 같은 이름). 선수키우기 tuning.look 순서와 맞춘다.
  var PARTS = [
    ['skin', '피부색', [['y', '보통 피부'], ['w', '밝은 피부'], ['h', '구릿빛 피부'], ['b', '어두운 피부']]],
    ['face', '얼굴형', [['std', '보통 얼굴'], ['narrow', '갸름한 얼굴'], ['wide', '넓은 얼굴']]],
    ['eye', '눈', [['dot', '점눈'], ['line', '실눈'], ['spark', '반짝이는 눈']]],
    ['brow', '눈썹', [['thin', '얇은 눈썹'], ['thick', '굵은 눈썹']]],
    ['nose', '코', [['small', '작은 코'], ['long', '긴 코'], ['wide', '넓은 코']]],
    ['mouth', '입', [['flat', '다문 입'], ['wide', '큰 입'], ['smile', '웃는 입']]],
    ['hairLen', '머리 길이', [['short', '짧은 머리'], ['medium', '보통 머리'], ['long', '긴 머리']]],
    ['hair', '머리색', [['black', '검은색'], ['dark', '흑갈색'], ['brown', '갈색'], ['light', '밝은 갈색'], ['blond', '금발'], ['red', '적갈색'], ['gray', '회색']]],
    ['beard', '수염', [['none', '없음'], ['stubble', '수염 자국'], ['mustache', '콧수염'], ['short', '짧은 수염'], ['full', '덥수룩한 수염']]]
  ];
  // tuning.look(선택지 목록)과 app 화면의 부위 목록
  function lookTuning() {
    var out = { _note: '본게임 노멀카드 도트 얼굴 부위(pixface.js)' };
    PARTS.forEach(function (p) { out[p[0]] = p[2].map(function (x) { return { id: x[0], label: x[1] }; }); });
    return out;
  }
  function lookParts() { return PARTS.map(function (p) { return [p[0], p[1]]; }); }
  function traitsOf(look) {
    var l = look && typeof look === 'object' ? look : {}, t = {};
    PARTS.forEach(function (p) {
      var i = typeof l[p[0]] === 'number' && l[p[0]] >= 0 && l[p[0]] < p[2].length ? Math.floor(l[p[0]]) : 0;
      t[p[0]] = p[2][i][0];
    });
    return t;
  }
  // 외형 표(PF_LOOKS) 한 줄: 경기 화면의 카드 얼굴·선수 모습에 쓴다
  function lookRow(name, team, look) {
    var t = traitsOf(look);
    return { n: name, t: team, s: t.skin, b: t.beard, h: t.hair, l: t.hairLen, f: t.face, e: t.eye, w: t.brow, o: t.nose, m: t.mouth };
  }

  function create(o) {
    o = o || {};
    var base = o.base || null;
    var draw = o.faceDraw || (typeof root.pfDraw === 'function' ? root.pfDraw : null);
    var clubByColor = Object.create(null),clubById=Object.create(null);
    (o.clubs||[]).forEach(function(c){if(c&&c.id)clubById[c.id]=c;if(c&&c.color)clubByColor[String(c.color).toLowerCase()]=c.short||c.name;});
    function teamOf(color) { return color ? clubByColor[String(color).toLowerCase()] || '' : ''; }

    function grid(look, opts) {
      if (!draw) return null;
      var t = traitsOf(look);
      if (opts && opts.mood === 'happy') t.mouth = 'smile';
      if (opts && opts.mood === 'sad') t.mouth = 'flat';
      if (opts && opts.mood === 'widget-sad') t.mouth = 'frown';
      if (opts && opts.mood === 'widget-neutral') t.mouth = 'flat';
      var club=opts&&clubById[opts.teamId],kit=club&&typeof o.kit==='function'?o.kit(club):null;
      try {return draw('',club?(club.key||club.name):teamOf(opts&&opts.color),t,kit);} catch(e){return null;}
    }
    function mk(doc, tag, a) { var e = doc.createElementNS(NS, tag); Object.keys(a).forEach(function (k) { e.setAttribute(k, String(a[k])); }); return e; }
    // 32×32 칸을 가로로 이어진 같은 색끼리 묶어 사각형으로
    function paint(doc, parent, G, dx, dy) {
      for (var y = 0; y < 32; y++) {
        var x = 0;
        while (x < 32) {
          var c = G[y][x];
          if (!c) { x++; continue; }
          var x0 = x; while (x < 32 && G[y][x] === c) x++;
          parent.appendChild(mk(doc, 'rect', { x: dx + x0, y: dy + y, width: x - x0, height: 1, fill: c }));
        }
      }
    }

    function portrait(doc, look, tuning, opts) {
      opts = opts || {};
      var G = grid(look, opts);
      if (!G || typeof doc.createElementNS !== 'function') {
        if (base) return base.portrait(doc, look, tuning, opts);
        var s = doc.createElement('span'); s.className = 'portrait'; s.setAttribute('data-art', 'portrait'); return s;
      }
      var size = opts.size || 96;
      var svg = mk(doc, 'svg', { viewBox: '0 0 32 32', width: size, height: size, 'shape-rendering': 'crispEdges', class: 'portrait pixface', 'data-art': 'portrait' });
      svg.appendChild(mk(doc, 'rect', { width: 32, height: 32, rx: 3, fill: '#0b2a2e' }));
      paint(doc, svg, G, 0, 0);
      return svg;
    }

    // ---- 장면: [배경 위, 배경 아래(땅), 소품 그리기] ----
    var R = function (x, y, w, h, c) { return ['rect', { x: x, y: y, width: w, height: h, fill: c }]; };
    var C = function (x, y, r, c) { return ['circle', { cx: x, cy: y, r: r, fill: c }]; };
    var P = function (pts, c) { return ['polygon', { points: pts, fill: c }]; };
    var L = function (x1, y1, x2, y2, c, w) { return ['line', { x1: x1, y1: y1, x2: x2, y2: y2, stroke: c, 'stroke-width': w || 2 }]; };
    var NIGHT = ['#0d1b2a', '#2f6e3a'], DAY = ['#7cc4f5', '#4c9a4f'], ROOM = ['#3b4252', '#5b4a3a'], WHITE = ['#e9eef2', '#c9d3da'];
    var ball = function (x, y, r) { return [C(x, y, r, '#ffffff'), ['path', { d: 'M' + (x - r * 0.5) + ' ' + (y - r * 0.8) + 'q' + (r * 0.4) + ' ' + (r * 0.8) + ' 0 ' + (r * 1.6), stroke: '#d63a3a', fill: 'none', 'stroke-width': 0.8 }], ['path', { d: 'M' + (x + r * 0.5) + ' ' + (y - r * 0.8) + 'q' + (-r * 0.4) + ' ' + (r * 0.8) + ' 0 ' + (r * 1.6), stroke: '#d63a3a', fill: 'none', 'stroke-width': 0.8 }]]; };
    var trophy = function (x, y, k) { k = k || 1; return [P((x - 9 * k) + ',' + y + ' ' + (x + 9 * k) + ',' + y + ' ' + (x + 6 * k) + ',' + (y + 12 * k) + ' ' + (x - 6 * k) + ',' + (y + 12 * k), '#ffd23f'), R(x - 1.5 * k, y + 12 * k, 3 * k, 5 * k, '#e0a800'), R(x - 6 * k, y + 17 * k, 12 * k, 3 * k, '#8a5a00')]; };
    var flag = function (x, y, c) { return [R(x, y, 1.5, 22, '#d0d0d0'), P((x + 1.5) + ',' + y + ' ' + (x + 17) + ',' + (y + 5) + ' ' + (x + 1.5) + ',' + (y + 10), c)]; };
    var person = function (x, y, c) { return [C(x, y, 3, '#e0b48c'), R(x - 3.5, y + 3, 7, 9, c)]; };
    var crowd = function (y, cols) { var out = []; for (var i = 0; i < 9; i++) out.push(C(54 + i * 8, y + (i % 2), 3.2, cols[i % cols.length])); return out; };
    var SC = {
      bat: { bg: NIGHT, draw: function () { return [P('86,56 96,56 96,60 91,63 86,60', '#ffffff'), L(102, 30, 120, 52, '#c08040', 4)].concat(ball(70, 26, 3)); } },
      mound: { bg: NIGHT, draw: function () { return [['ellipse', { cx: 92, cy: 56, rx: 26, ry: 6, fill: '#b5651d' }], R(86, 53, 12, 2, '#ffffff')].concat(ball(108, 30, 3)); } },
      champ: { bg: ['#2b1d00', '#2f7d3a'], draw: function () { return trophy(92, 18, 1.4).concat([R(66, 10, 3, 3, '#ff4d4d'), R(116, 14, 3, 3, '#4da3ff'), R(74, 30, 3, 3, '#3ddc84'), R(110, 6, 3, 3, '#ffffff')]); } },
      top: { bg: NIGHT, draw: function () { return flag(88, 18, '#ffd23f').concat([C(112, 12, 3, '#ffd23f')]); } },
      fall: { bg: ['#3a1a05', '#3d7a35'], draw: function () { return flag(88, 18, '#ff9f43').concat([R(110, 10, 1.5, 30, '#cccccc'), R(106, 8, 10, 4, '#fff6c0')]); } },
      mid: { bg: ['#1d2a3a', '#3a6e36'], draw: function () { return flag(88, 18, '#8899aa'); } },
      low: { bg: ['#20262c', '#355f33'], draw: function () { return [C(86, 14, 8, '#6b737a'), C(98, 12, 9, '#6b737a'), C(108, 15, 7, '#6b737a')]; } },
      last: { bg: ['#101418', '#2c4f2b'], draw: function () { var out = [C(86, 12, 8, '#4a5158'), C(98, 10, 9, '#4a5158'), C(108, 13, 7, '#4a5158')]; for (var i = 0; i < 7; i++) out.push(L(82 + i * 5, 24, 80 + i * 5, 32, '#9ec9ff', 1)); return out; } },
      train: { bg: NIGHT, draw: function () { return [R(78, 40, 32, 3, '#adb5bd'), R(74, 34, 5, 15, '#343a40'), R(109, 34, 5, 15, '#343a40'), C(112, 10, 4, '#fff6c0')]; } },
      rest: { bg: ['#0b1030', '#3b2f4a'], draw: function () { return [R(76, 40, 40, 10, '#c9d3dc'), R(76, 36, 12, 6, '#ffffff'), R(76, 50, 2, 6, '#5a4a3a'), R(114, 50, 2, 6, '#5a4a3a'), C(110, 12, 5, '#fff6c0'), C(113, 10, 4, '#0b1030')]; } },
      injury: { bg: WHITE, draw: function () { return [R(86, 14, 22, 7, '#e03131'), R(93.5, 6.5, 7, 22, '#e03131'), R(80, 42, 34, 8, '#ffffff'), R(80, 50, 2, 6, '#868e96'), R(112, 50, 2, 6, '#868e96')]; } },
      wrist: { bg: WHITE, draw: function () { return [R(80, 30, 34, 10, '#e0b48c'), R(92, 29, 10, 12, '#ffffff'), R(94, 29, 1, 12, '#ced4da'), R(98, 29, 1, 12, '#ced4da'), R(114, 28, 8, 14, '#e0b48c')]; } },
      elbow: { bg: WHITE, draw: function () { return [P('76,46 92,34 96,38 80,50', '#e0b48c'), P('92,34 106,18 110,22 96,38', '#e0b48c'), C(94, 36, 5, 'none'), ['circle', { cx: 94, cy: 36, r: 6, fill: 'none', stroke: '#e03131', 'stroke-width': 1.6 }]].concat(ball(110, 16, 3)); } },
      autograph: { bg: DAY, draw: function () { return crowd(18, ['#1971c2', '#e03131', '#ffd43b']).concat([R(64, 40, 58, 4, '#8b5a2b'), R(66, 44, 2, 12, '#5a3d22'), R(118, 44, 2, 12, '#5a3d22'), L(100, 30, 108, 38, '#222222', 1.5)], ball(88, 36, 3)); } },
      tournament: { bg: DAY, draw: function () { return [L(70, 14, 80, 14, '#ffffff'), L(70, 26, 80, 26, '#ffffff'), L(80, 14, 80, 26, '#ffffff'), L(80, 20, 92, 20, '#ffffff'), L(70, 34, 80, 34, '#ffffff'), L(70, 46, 80, 46, '#ffffff'), L(80, 34, 80, 46, '#ffffff'), L(80, 40, 92, 40, '#ffffff'), L(92, 20, 92, 40, '#ffffff'), L(92, 30, 102, 30, '#ffffff')].concat(trophy(112, 22, 0.8)); } },
      interview: { bg: ['#1b1b24', '#2a2a33'], draw: function () { return [R(76, 22, 16, 11, '#495057'), C(84, 27.5, 4, '#212529'), R(92, 25, 5, 5, '#343a40'), R(83, 33, 2, 20, '#495057'), R(108, 20, 2, 22, '#adb5bd'), C(109, 18, 3.5, '#212529')]; } },
      news: { bg: ROOM, draw: function () { return [R(74, 10, 40, 36, '#f1f3f5'), R(78, 14, 32, 5, '#212529'), R(78, 22, 14, 10, '#adb5bd'), R(95, 22, 15, 2, '#868e96'), R(95, 26, 15, 2, '#868e96'), R(95, 30, 15, 2, '#868e96'), R(78, 36, 32, 2, '#868e96'), P('116,28 124,28 120,36', '#e03131')]; } },
      brawl: { bg: NIGHT, draw: function () { var out = []; [70, 78, 86].forEach(function (x, i) { out = out.concat(person(x, 24 + i % 2 * 2, '#1971c2')); }); [100, 108, 116].forEach(function (x, i) { out = out.concat(person(x, 24 + i % 2 * 2, '#e03131')); }); return out; } },
      sns: { bg: ['#1a1014', '#2a1d22'], draw: function () { return [R(82, 6, 24, 44, '#212529'), R(84, 10, 20, 34, '#f1f3f5'), R(86, 13, 14, 4, '#ffc9c9'), R(88, 20, 14, 4, '#ffc9c9'), R(86, 27, 14, 4, '#ffc9c9'), R(88, 34, 14, 4, '#ffc9c9'), C(112, 12, 5, '#e03131'), R(111, 8, 2, 5, '#ffffff'), R(111, 14.5, 2, 2, '#ffffff')]; } },
      study: { bg: ROOM, draw: function () { return [R(74, 10, 42, 28, '#212529'), R(76, 12, 38, 24, '#1864ab'), ['rect', { x: 89, y: 16, width: 12, height: 15, fill: 'none', stroke: '#ffffff', 'stroke-width': 1 }], L(93, 16, 93, 31, '#ffffff', 0.5), L(97, 16, 97, 31, '#ffffff', 0.5), L(89, 21, 101, 21, '#ffffff', 0.5), L(89, 26, 101, 26, '#ffffff', 0.5), C(95, 23.5, 1.6, '#ffd43b'), R(92, 38, 6, 6, '#495057'), R(84, 44, 22, 2, '#495057')]; } },
      position: { bg: DAY, draw: function () { return [P('96,20 116,40 96,60 76,40', '#c4935a'), R(94.5, 18.5, 3, 3, '#ffffff'), R(114.5, 38.5, 3, 3, '#ffd43b'), R(74.5, 38.5, 3, 3, '#ffffff'), C(96, 40, 3, '#b5651d'), C(116, 22, 6, '#8b5a2b'), C(116, 22, 3.5, '#a0522d')]; } },
      role: { bg: NIGHT, draw: function () { return [R(76, 10, 40, 34, '#2b3a2e'), R(78, 12, 36, 30, '#3d5a40'), R(82, 16, 12, 4, '#ffffff'), R(82, 24, 12, 4, '#ffffff'), R(82, 32, 12, 4, '#ffd43b'), P('100,22 110,22 110,19 115,24 110,29 110,26 100,26', '#ffd43b')]; } },
      pitch: { bg: NIGHT, draw: function () { return [['path', { d: 'M70 16 Q100 10 112 40', stroke: '#ffd43b', fill: 'none', 'stroke-width': 1.6, 'stroke-dasharray': '3 2' }]].concat(ball(112, 42, 5)); } },
      wedding: { bg: ['#ffe3ef', '#f6f0f3'], draw: function () { return [['circle', { cx: 90, cy: 30, r: 9, fill: 'none', stroke: '#ffd23f', 'stroke-width': 3 }], ['circle', { cx: 104, cy: 30, r: 9, fill: 'none', stroke: '#ffd23f', 'stroke-width': 3 }], P('104,17 107,21 104,24 101,21', '#a5d8ff')]; } },
      baby: { bg: ['#e8f6ff', '#f3efe6'], draw: function () { return [R(76, 34, 40, 12, '#ffe8a3'), R(76, 26, 2, 26, '#c9a86a'), R(114, 26, 2, 26, '#c9a86a'), R(84, 26, 1.5, 8, '#c9a86a'), R(94, 26, 1.5, 8, '#c9a86a'), R(104, 26, 1.5, 8, '#c9a86a'), C(96, 30, 5, '#f1cda5')]; } },
      charity: { bg: DAY, draw: function () { return person(80, 30, '#ff8787').concat(person(96, 32, '#74c0fc'), person(112, 30, '#69db7c'), [P('96,8 100,4 104,8 96,16 88,8 92,4', '#ff6b9a')]); } },
      plane: { bg: ['#4dabf7', '#868e96'], draw: function () { return [R(74, 22, 44, 7, '#f8f9fa'), P('118,22 124,25.5 118,29', '#f8f9fa'), P('92,22 100,22 92,8 88,8', '#dee2e6'), P('92,29 100,29 92,43 88,43', '#dee2e6'), R(76, 18, 4, 4, '#dee2e6')]; } },
      us: { bg: ['#4dabf7', '#868e96'], draw: function () { var out = [R(80, 10, 34, 20, '#ffffff')]; for (var i = 0; i < 4; i++) out.push(R(80, 10 + i * 5, 34, 2.5, '#e03131')); out.push(R(80, 10, 13, 10, '#1c3faa')); out.push(R(78, 10, 2, 42, '#adb5bd')); return out; } },
      jp: { bg: ['#4dabf7', '#868e96'], draw: function () { return [R(80, 10, 34, 22, '#ffffff'), C(97, 21, 6, '#e03131'), R(78, 10, 2, 42, '#adb5bd')]; } },
      abroad: { bg: ROOM, draw: function () { return [R(72, 10, 24, 14, '#f1f3f5'), P('78,24 84,24 78,29', '#f1f3f5'), R(82, 14, 3, 6, '#495057'), R(98, 26, 24, 14, '#f1f3f5'), P('112,40 118,40 118,45', '#f1f3f5'), R(104, 32, 2, 2, '#495057'), R(109, 32, 2, 2, '#495057'), R(114, 32, 2, 2, '#495057')]; } },
      home: { bg: ['#ffa94d', '#3d7a35'], draw: function () { return [P('80,28 96,14 112,28', '#c2410c'), R(83, 28, 26, 22, '#f8f0e3'), R(93, 38, 6, 12, '#8b5a2b'), R(86, 32, 5, 5, '#74c0fc'), R(101, 32, 5, 5, '#74c0fc')]; } },
      award: { bg: ['#140b24', '#3a2a5a'], draw: function () { return trophy(96, 12, 1.2).concat([R(80, 42, 32, 10, '#adb5bd'), R(78, 52, 36, 4, '#868e96')]); } },
      scout: { bg: DAY, draw: function () { return [R(76, 20, 14, 8, '#343a40'), R(86, 28, 4, 10, '#343a40'), C(77, 24, 3, '#e03131'), R(100, 14, 18, 26, '#8b5a2b'), R(102, 18, 14, 20, '#ffffff'), R(104, 21, 10, 1.5, '#868e96'), R(104, 25, 10, 1.5, '#868e96'), R(104, 29, 7, 1.5, '#868e96'), R(106, 12, 6, 4, '#adb5bd')]; } },
      transfer: { bg: DAY, draw: function () { return [R(76, 24, 22, 24, '#ced4da'), P('74,24 87,14 100,24', '#868e96'), R(84, 38, 6, 10, '#495057'), R(80, 28, 4, 4, '#74c0fc'), R(90, 28, 4, 4, '#74c0fc'), P('104,30 114,30 114,26 122,33 114,40 114,36 104,36', '#ffd43b')]; } },
      growth: { bg: ROOM, draw: function () { var out = [R(92, 6, 10, 48, '#f1e3c6')]; for (var i = 0; i < 8; i++) out.push(R(92, 8 + i * 6, i % 2 ? 4 : 7, 1, '#5a4a3a')); out.push(P('108,30 116,22 124,30', '#69db7c')); out.push(R(114, 30, 4, 14, '#69db7c')); return out; } },
      contract: { bg: ROOM, draw: function () { return [R(74, 12, 30, 38, '#f8f9fa'), R(78, 17, 22, 2, '#adb5bd'), R(78, 22, 18, 2, '#adb5bd'), R(78, 27, 20, 2, '#adb5bd'), R(78, 40, 12, 1.5, '#212529'), L(104, 30, 118, 44, '#1c3faa', 3), P('103,29 101,27 105,31', '#ffd43b')]; } },
      trade: { bg: ['#e7f5ff', '#868e96'], draw: function (col) { return [C(82, 26, 9, col || '#1971c2'), R(73, 26, 18, 4, col || '#1971c2'), C(112, 26, 9, '#495057'), R(103, 26, 18, 4, '#495057'), P('90,14 102,14 102,10 108,16 102,22 102,18 90,18', '#ffd43b'), P('104,40 92,40 92,44 86,38 92,32 92,36 104,36', '#ffd43b')]; } }
    };
    var BY_ID = {
      injury_minor: 'injury', injury_major: 'injury', hs_injury: 'wrist', elbow_pain: 'elbow',
      hs_scout: 'scout', hs_tournament: 'tournament', hs_award: 'award', train_hard: 'train', hs_coach: 'train', rest_request: 'rest', hs_slump: 'growth',
      fan_meeting: 'autograph', media_interview: 'interview', media_criticism: 'news', bench_clear: 'brawl', sns_controversy: 'sns', video_study: 'study',
      position_add: 'position', position_change: 'position', role_change: 'role', new_pitch: 'pitch', marriage: 'wedding', baby: 'baby', charity: 'charity',
      abroad_us: 'us', abroad_jp: 'jp', abroad_adapt: 'abroad', abroad_return: 'home', hs_offer: 'transfer', fa_market: 'contract', trade: 'trade'
    };
    function eventArt(ev, role) {
      if (ev && typeof ev.id === 'string' && BY_ID[ev.id]) return BY_ID[ev.id];
      if (ev && ev.kind === 'play') return ev.when && ev.when.role === 'P' ? 'mound' : ev.when && ev.when.role === 'B' ? 'bat' : (role === 'P' ? 'mound' : 'bat');
      if (ev && typeof ev.art === 'string' && SC[ev.art]) return ev.art;
      return 'mid';
    }
    function scene(doc, kind, look, tuning, opts) {
      opts = opts || {};
      var key = SC[kind] ? kind : 'mid', sc = SC[key];
      if (typeof doc.createElementNS !== 'function') {
        var s = doc.createElement('span'); s.className = 'scene'; s.setAttribute('data-art', 'scene-' + key); return s;
      }
      var svg = mk(doc, 'svg', { viewBox: '0 0 128 64', width: '100%', 'shape-rendering': 'geometricPrecision', class: 'scene scene-' + key, 'data-art': 'scene-' + key });
      svg.appendChild(mk(doc, 'rect', { x: 0, y: 0, width: 128, height: 48, fill: sc.bg[0] }));
      svg.appendChild(mk(doc, 'rect', { x: 0, y: 48, width: 128, height: 16, fill: sc.bg[1] }));
      sc.draw(opts.color).forEach(function (p) { svg.appendChild(mk(doc, p[0], p[1])); });
      var G = grid(look, opts);
      if (G) {
        var g = mk(doc, 'g', { class: 'scene-me', 'shape-rendering': 'crispEdges', transform: 'translate(8 18) scale(1.4)' });
        paint(doc, g, G, 0, 0);
        if (opts.mood === 'sad') g.appendChild(mk(doc, 'rect', { x: 20, y: 16, width: 1, height: 2, fill: '#74c0fc' }));
        svg.appendChild(g);
      }
      return svg;
    }
    return { portrait: portrait, hallRelief: root.CareerUI && root.CareerUI.hallRelief, scene: scene, eventArt: eventArt, traitsOf: traitsOf, SCENES: SC, BY_ID: BY_ID };
  }

  return { create: create, PARTS: PARTS, lookTuning: lookTuning, lookParts: lookParts, traitsOf: traitsOf, lookRow: lookRow };
});

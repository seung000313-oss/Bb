/* 선수 키우기 직접 플레이 화면 (가명판) — 대타·중요 타석·위기 이닝·마무리 같은 플레이 이벤트를 직접 한다.
   본게임 화면 구성(볼카운트·주자·스트라이크 존·SWING!·투구·구종 동그라미 버튼)과 버튼 모양은 빌드 때 본게임 CSS를 가져와 쓴다.
   공 판정은 엔진 live(): 타자는 공이 날아오는 동안 SWING! 타이밍(본게임과 같은 비행 시간 식 17.2/(구속/3.6), 체감 보정 1.4배),
   투수는 구종과 존 칸(5×5)을 고르고 투구. 언제든 '자동 진행'으로 끝까지 맡길 수 있다.
   CareerUI.play.mount(container, { doc, live, tuning, now?, raf?, art?, onDone(outcome) })
   글자는 textContent로만 넣는다. */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerUI = root.CareerUI || {}; root.CareerUI.play = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var RES = { '1B': '안타', '2B': '2루타', '3B': '3루타', HR: '홈런', OUT: '아웃', BB: '볼넷', K: '삼진', HBP: '몸에 맞는 공' };
  var KIND = { ball: '볼', strike: '스트라이크', whiff: '헛스윙', foul: '파울' };
  var OUTCOME = {
    walkoff_hr: '끝내기 홈런!!', walkoff_hit: '끝내기 안타!!', hr: '홈런!', xbh: '적시 2·3루타!', hit_rbi: '적시타!', hit: '안타', walk: '볼넷', out: '범타', gidp: '병살타', sac: '희생타!', none: '실책 출루',
    escape: '무실점으로 막았다!', one_run: '1점만 내줬다', run: '여러 점을 내줬다', grand_slam: '만루 홈런을 맞았다',
    save: '세이브 성공!', blown: '동점·역전 허용',
    perfect: '퍼펙트게임!!', nohit: '노히트노런!!', sho: '완봉승!', cg: '완투승!', pulled: '9회 도중 교체'
  };

  function mount(box, o) {
    var doc = o.doc, L = o.live, T = o.tuning, E = (T.engine && T.engine.live) || {};
    var SLOW = E.slow || 1.4, GRACE = E.grace || 0.25;
    var now = o.now || (root.performance && root.performance.now ? function () { return root.performance.now(); } : function () { return Date.now(); });
    var raf = o.raf || root.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    var svgOk = typeof doc.createElementNS === 'function';
    var sel = L.pitches.length ? L.pitches[0].id : null, aim = null, flying = null, msg = '', finished = false;

    function el(tag, text, cls) { var e = doc.createElement(tag); if (text != null) e.textContent = String(text); if (cls) e.className = cls; return e; }
    function add(p, c) { p.appendChild(c); return c; }
    function button(p, label, act, fn, cls) {
      var b = add(p, el('button', label, cls || 'btn'));
      b.setAttribute('type', 'button'); b.setAttribute('data-act', act);
      b.addEventListener('click', fn);
      return b;
    }
    function svg(tag, attrs, parent) {
      var e = doc.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (k) { e.setAttribute(k, String(attrs[k])); });
      if (parent) parent.appendChild(e);
      return e;
    }
    function clear() { while (box.firstChild) box.removeChild(box.firstChild); }

    // 존 좌표(엔진: x −0.6~0.6, y 0.1~1.4) → 그림 좌표(0~100)
    var Z = L.zone;
    function gx(x) { return 50 + x / 0.6 * 42; }
    function gy(y) { return 92 - (y - 0.1) / 1.3 * 84; }

    function board() {
      var b = add(box, el('div', null, 'board live-board'));
      var cnt = add(b, el('div', null, 'count'));
      [['B', 'b', 3, L.balls], ['S', 's', 2, L.strikes], ['O', 'o', 2, L.outs]].forEach(function (r) {
        var line = add(cnt, el('div', r[0]));
        for (var i = 0; i < r[2]; i++) add(line, el('i', null, 'dot ' + r[1] + (i < r[3] ? ' on' : '')));
      });
      var bases = add(b, el('div', null, 'bases'));
      var on = L.bases();
      [[2, 'left:14px;top:0'], [1, 'left:27px;top:12px'], [3, 'left:1px;top:12px']].forEach(function (x) {
        var i = add(bases, el('i', null, on[x[0] - 1] ? 'on' : ''));
        i.setAttribute('style', x[1]);
      });
      var info = add(b, el('div', null, 'live-info'));
      add(info, el('b', L.side === 'B' ? '타석' : '마운드'));
      if (L.side === 'P') add(info, el('span', ' 실점 ' + L.runs + (L.lead > 0 ? ' · 리드 ' + L.lead + '점' : '')));
      // 선발 상황: 앞 이닝까지 내가 던진 기록(완투 도전은 8회까지, 6회 위기는 5회까지 + 지금 주자)
      if (L.side === 'P' && L.pre) add(info, el('span', ' · ' + (L.pre.outs / 3) + '회까지 ' + L.pre.h + '피안타 ' + L.pre.r + '실점 ' + (L.pre.bb + L.pre.hbp) + '사사구 · 투구 수 ' + L.pre.pc));
      var bt = L.batter && L.batter();
      if (L.side === 'P' && bt && bt.name) add(info, el('span', ' · 타자 ' + bt.name));
    }

    function zone() {
      var wrap = add(box, el('div', null, 'live-zone'));
      if (!svgOk) { var f = add(wrap, el('div', null, 'live-ball')); flying && (flying.node = f); return wrap; }
      var s = svg('svg', { viewBox: '0 0 100 100', width: '100%', class: 'zone-svg' }, wrap);
      svg('rect', { x: 0, y: 0, width: 100, height: 100, fill: '#0b2a2e', rx: 4 }, s);
      svg('rect', { x: gx(-Z.x), y: gy(Z.high), width: gx(Z.x) - gx(-Z.x), height: gy(Z.low) - gy(Z.high), fill: 'none', stroke: '#ffffff', 'stroke-width': 0.8 }, s);
      for (var i = 1; i < 3; i++) {
        var xx = gx(-Z.x) + (gx(Z.x) - gx(-Z.x)) * i / 3, yy = gy(Z.high) + (gy(Z.low) - gy(Z.high)) * i / 3;
        svg('line', { x1: xx, y1: gy(Z.high), x2: xx, y2: gy(Z.low), stroke: 'rgba(255,255,255,.25)', 'stroke-width': 0.4 }, s);
        svg('line', { x1: gx(-Z.x), y1: yy, x2: gx(Z.x), y2: yy, stroke: 'rgba(255,255,255,.25)', 'stroke-width': 0.4 }, s);
      }
      svg('polygon', { points: '42,97 58,97 60,94 50,91 40,94', fill: '#eeeeee' }, s);
      if (L.side === 'P') {
        // 조준 칸 5×5
        for (var r = 0; r < 5; r++) for (var c = 0; c < 5; c++) (function (r, c) {
          var ax = -0.42 + c * 0.21, ay = 1.3 - r * 0.24;
          var cell = svg('rect', { x: gx(ax) - 8, y: gy(ay) - 8, width: 16, height: 16, fill: aim && aim.r === r && aim.c === c ? 'rgba(255,210,63,.45)' : 'rgba(255,255,255,0)', stroke: 'rgba(255,255,255,.08)', 'stroke-width': 0.3, 'data-act': 'aim-' + r + '-' + c }, s);
          cell.addEventListener('click', function () { if (!busy()) { aim = { r: r, c: c, x: ax, y: ay }; draw(); } });
        })(r, c);
      }
      var last = L.last && L.last.pitch;
      if (last && !flying) svg('circle', { cx: gx(last.x), cy: gy(last.y), r: 3.2, fill: last.zone ? '#ffd23f' : '#9aa4a8', stroke: '#000', 'stroke-width': 0.5 }, s);
      if (flying) flying.node = svg('circle', { cx: 50, cy: 20, r: 1, fill: '#ffffff', stroke: '#000', 'stroke-width': 0.4 }, s);
      return wrap;
    }

    function busy() { return !!flying || finished; }

    function lastText() {
      var l = L.last;
      if (!l) return L.side === 'B' ? '공을 기다리세요. 공이 들어오는 순간 SWING!' : '구종과 코스를 골라 던지세요.';
      var p = l.pitch, head = p ? p.label + ' ' + p.velo + 'km/h · ' : '';
      if (l.kind === 'inplay') return head + (RES[l.res] || l.res);
      var t = head + (KIND[l.kind] || l.kind);
      if (l.pa && l.res && (l.res === 'BB' || l.res === 'K')) t += ' → ' + RES[l.res];
      return t;
    }

    function draw() {
      clear();
      board();
      zone();
      add(box, el('p', msg || lastText(), 'live-msg'));
      if (L.done) {
        var out = add(box, el('p', (L.outcome === 'gidp' && L.tp ? '삼중살타!' : OUTCOME[L.outcome]) || L.outcome, 'big-result'));
        out.setAttribute('data-outcome', L.outcome);
        var c = add(box, el('div', null, 'ctrl'));
        button(c, '결과 확인', 'play-done', function () { if (!finished) { finished = true; o.onDone(L.outcome); } }, 'btn gold');
        return;
      }
      var ctrl = add(box, el('div', null, 'ctrl'));
      if (L.side === 'B') {
        button(ctrl, '다음 공', 'next-pitch', nextPitch, 'btn gray sm').disabled = !!flying;
        var sw = button(ctrl, 'SWING!', 'swing', swing, 'btn');
        sw.setAttribute('id', 'btnSwing');
        sw.disabled = !flying;
      } else {
        var pb = add(ctrl, el('div', null, 'pbtns'));
        L.pitches.forEach(function (p) {
          var b = button(pb, p.label.slice(0, 2), 'pt-' + p.id, function () { if (!busy()) { sel = p.id; draw(); } }, p.id === sel ? 'on' : '');
          var grade=/^[SABC]$/.test(p.grade)?p.grade:'B', ink={S:'#b884fa',A:'#ff6269',B:'#f7cd57',C:'#9ca5ae'}[grade];
          b.setAttribute('data-pitch-grade',grade);
          b.setAttribute('aria-label',p.label+' '+grade+'등급'+(Number.isFinite(p.u)?' 구사율 '+p.u+'%':''));
          b.setAttribute('style','border-color:'+ink+';box-shadow:'+(p.id===sel?'0 0 0 2px '+ink:'none')+';background:'+(p.id===sel?ink:'rgba(10,20,30,.7)')+';color:'+(p.id===sel?'#111':ink));
          b.title=p.label+' '+grade+'등급';add(b, el('small',p.label));
        });
        var tb = button(ctrl, '투구', 'throw', throwIt, 'btn');
        tb.setAttribute('id', 'btnPitch');
        if (aim) tb.className = 'btn ready';
      }
      button(box, '자동 진행', 'play-auto', function () { if (busy()) return; L.auto(); msg = ''; draw(); }, 'btn gray sm');
    }

    // ---- 타격: 공이 날아오는 동안 SWING! ----
    function nextPitch() {
      if (busy() || L.done) return;
      var p = L.next();
      if (!p) return;
      msg = '';
      flying = { p: p, t0: now(), dur: p.D * SLOW * 1000 };
      draw();
      tick();
    }
    function tick() {
      if (!flying) return;
      var f = flying, k = (now() - f.t0) / f.dur;
      if (f.node) {
        var x = 50 + (gx(f.p.x) - 50) * Math.min(1, k), y = 20 + (gy(f.p.y) - 20) * Math.min(1, k), r = 1 + 2.4 * Math.min(1, k) * Math.min(1, k);
        if (svgOk) { f.node.setAttribute('cx', x.toFixed(2)); f.node.setAttribute('cy', y.toFixed(2)); f.node.setAttribute('r', r.toFixed(2)); }
        else if (f.node.style) { f.node.style.left = x + '%'; f.node.style.top = y + '%'; }
      }
      if (k * f.dur > f.dur + GRACE * 1000) { flying = null; L.take(); draw(); return; }
      raf(tick);
    }
    function swing() {
      if (!flying) return;
      var f = flying; flying = null;
      var dt = ((now() - f.t0) - f.dur) / 1000 / SLOW; // +는 늦음(초)
      L.swing(dt);
      msg = '';
      if (L.last && L.last.kind !== 'inplay') msg = lastText() + (dt < -0.05 ? ' (빨랐다)' : dt > 0.05 ? ' (늦었다)' : '');
      draw();
    }

    // ---- 투구: 구종 + 조준 칸 ----
    function throwIt() {
      if (busy() || L.done) return;
      L.pitch(sel, aim ? { x: aim.x, y: aim.y } : null);
      msg = '';
      draw();
    }

    draw();
    return { draw: draw, live: L };
  }

  return { mount: mount };
});

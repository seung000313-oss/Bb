/* 선수 키우기 직접 플레이 (본게임 실명판 전용) — 본게임 경기 화면을 그대로 쓴다.
   대타·만루 타석·구원·마무리 같은 플레이 이벤트가 오면 본게임 '경기' 모드(A팀=내 팀, B팀=컴퓨터)로
   실제 구단 선수단을 불러 그 상황(이닝·점수·아웃·주자)을 맞춰 놓고, 내 선수가 타석(또는 마운드)에 선다.
   타자는 그 타석이 끝나면, 투수는 이닝이 끝나거나(만루 구원·한 이닝) 리드를 넘기면(마무리) 결과를 돌려준다.
   경기 기록은 본게임 누적 기록실에 남기지 않는다(드래프트 경기 처리, 이어하기 저장도 지움).
   CareerUI.realPlay.create({ host, clubs, parkIds, lookRow, base }) → { mount(box, opts) }
   host: 본게임과 잇는 함수 묶음(assets/career.js 묶음이 만든다). 본게임이 없으면 base(가명판 직접 플레이 화면)로 대신한다. */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerUI = root.CareerUI || {}; root.CareerUI.realPlay = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var PITCH_NAME = { '너클': '너클볼' };

  function create(o) {
    var H = o.host, clubs = o.clubs || [], parkIds = o.parkIds || {}, rand = o.random || Math.random;
    var cur = null, tearing = false, hooked = false;

    function shortOf(id) { for (var i = 0; i < clubs.length; i++) if (clubs[i].id === id) return clubs[i].short; return null; }
    function copyRoster(r) {
      return { lineup: r.lineup.slice(0, 9).map(function (x) { return Object.assign({}, x); }), bench: (r.bench || []).map(function (x) { return Object.assign({}, x); }), pitchers: (r.pitchers || []).map(function (x) { return Object.assign({}, x); }) };
    }
    function okRoster(r) { return r && Array.isArray(r.lineup) && r.lineup.filter(Boolean).length >= 9 && Array.isArray(r.pitchers) && r.pitchers.length >= 1; }
    function rowOf(state, side, tuning) {
      var p = state.player, s = p.stats || {};
      if (side === 'B') {
        var pos = p.position || 'DH';
        return { name: p.name, pos: pos, hand: 'R', contact: Math.round(s.contact || 50), power: Math.round(s.power || 50), nat: (p.positions && p.positions.length ? p.positions : [pos]).slice() };
      }
      var list = (tuning.pitches && tuning.pitches.list) || [], velo = Math.round(s.velo || 140);
      var ars = (p.pitches || []).filter(function (x) { return x && !x.off; }).map(function (x) {
        var info = list.filter(function (q) { return q.id === x.id; })[0];
        if (!info) return null;
        return { n: PITCH_NAME[info.label] || info.label, v: Math.max(80, velo + (info.dv || 0)), u: Math.max(1, Math.round(x.lv || 50)) };
      }).filter(Boolean);
      if (!ars.length) ars = [{ n: '포심', v: velo, u: 60 }];
      return { name: p.name, hand: 'R', arm: 'over', velo: velo, control: Math.round(s.control || 50), stuff: Math.round(s.stuff || 50), stamina: Math.round(s.stamina || 70), role: p.prole || 'RP', arsenal: ars };
    }
    function validOutcome(ev, k) {
      var has = function (x) { return ev && ev.outcomes && Object.prototype.hasOwnProperty.call(ev.outcomes, x); };
      if (k && has(k)) return k;
      if (k === 'gidp' && has('out')) return 'out';
      if (k === 'grand_slam' && has('run')) return 'run';
      return undefined;   // 없으면 자동 결과
    }

    function outcomeB() {
      var b = cur.me, s = (b && b.st) || {}, g = H.getG();
      if (s.hr > 0) return 'hr';
      if (s.h > 0) return 'hit';
      if ((s.bb || 0) + (s.hbp || 0) > 0) return 'walk';
      if (g && g.outs - cur.outs0 >= 2) return 'gidp';
      return 'out';
    }
    function outcomeP() {
      var runs = H.tot(cur.opp) - cur.runs0;
      var untilLead = !(cur.type === 'relief' && cur.loaded) && cur.type !== 'inning';
      if (!untilLead) {
        if (cur.loaded && cur.slam) return 'grand_slam';
        return runs === 0 ? 'escape' : runs === 1 ? 'one_run' : 'run';
      }
      return runs >= cur.lead ? 'blown' : 'save';
    }
    function conclude(k) {
      if (!cur || cur.done) return;
      cur.done = true; cur.result = k;
      var g = H.getG(); if (g) g.halt = true;
      H.later(function () { finish(k); }, 1800);   // 결과 장면을 잠깐 보여 준 뒤 돌아간다
    }
    function finish(k) {
      if (!cur) return;
      var c = cur; cur = null;
      tearing = true;
      try {
        if (c.bar && c.bar.parentNode) c.bar.parentNode.removeChild(c.bar);
        var g = H.getG(); if (g) { g.over = true; g.halt = true; }
        H.clearLive();
        H.looks(c.look, false);
        H.setMode(c.prevMode);
        H.showStart();
      } catch (e) { /* 화면 정리 실패는 결과 반영을 막지 않는다 */ }
      tearing = false;
      H.showCareer(true);
      c.onDone(k == null ? undefined : validOutcome(c.ev, k));
    }
    function hook() {
      if (hooked) return;
      hooked = true;
      H.hook('nextBatter', function (orig) {
        return function () {
          if (!cur || cur.done) return orig.apply(this, arguments);
          if (cur.side === 'B') { conclude(outcomeB()); return; }
          var r = orig.apply(this, arguments), now = H.tot(cur.opp);
          if (now - cur.last >= 4) cur.slam = true;
          cur.last = now;
          var untilLead = !(cur.type === 'relief' && cur.loaded) && cur.type !== 'inning';
          if (untilLead && now - cur.runs0 >= cur.lead) conclude('blown');
          return r;
        };
      });
      H.hook('endHalf', function (orig) {
        return function () { if (!cur) return orig.apply(this, arguments); if (!cur.done) conclude(cur.side === 'B' ? outcomeB() : outcomeP()); };
      });
      H.hook('endGame', function (orig) {
        return function () { if (!cur) return orig.apply(this, arguments); if (!cur.done) conclude(cur.side === 'B' ? outcomeB() : outcomeP()); };
      });
      H.hook('showStart', function (orig) {
        return function () { if (cur && !tearing) { finish(null); return; } return orig.apply(this, arguments); };
      });
    }

    function launch(opts) {
      var state = opts.state, ev = opts.event, lv = opts.live, T = opts.tuning, m = (ev && ev.moment) || {};
      var side = lv.side === 'P' ? 'P' : 'B', p = state.player, hs = state.stage === 'hs', abroad = !!p.abroad;
      var myShort = !hs && !abroad ? shortOf(p.teamId) : null, oppShort = null;
      if (myShort) {
        var others = clubs.filter(function (c) { return c.short !== myShort; });
        oppShort = others.length ? others[Math.floor(rand() * others.length)].short : null;
      }
      var myR = myShort ? H.roster(myShort) : null, opR = oppShort ? H.roster(oppShort) : null, names;
      if (okRoster(myR) && okRoster(opR)) names = [myShort, oppShort];
      else { myR = H.gen(11 + Math.floor(rand() * 900)); opR = H.gen(13 + Math.floor(rand() * 900)); names = hs ? ['내 학교', '상대 학교'] : ['소속 구단', '상대 구단']; }
      myR = copyRoster(myR); opR = copyRoster(opR);
      var meRow = rowOf(state, side, T), slot = Math.floor(rand() * 9);
      if (side === 'B') myR.lineup[slot] = meRow;
      else myR.pitchers = [meRow].concat(myR.pitchers.filter(function (x) { return x.name !== meRow.name; }));
      var parkId = myShort ? parkIds[p.teamId] : null;
      var look = o.lookRow ? o.lookRow(p.name, names[0], p.look) : null;

      var c = { side: side, type: lv.type || m.type || null, lead: Math.max(1, lv.lead || 1), ev: ev, onDone: opts.onDone, prevMode: H.getMode(), look: look, done: false, slam: false };
      var bases = typeof lv.bases === 'function' ? lv.bases() : [false, false, false];
      c.loaded = bases[0] && bases[1] && bases[2];
      hook();
      H.setMode('game');
      H.looks(look, true);
      var draft = { names: names, rosters: [myR, opR], game: { first: 1, innings: 9, park: parkId || undefined }, synchronized: true };
      var ok = false;
      try { H.closeModal(); ok = H.startGame(draft); } catch (e) { ok = false; }
      var g = H.getG();
      if (!ok || !g) { H.looks(look, false); H.setMode(c.prevMode); return false; }

      // 상황 맞추기: 내 팀=홈(A팀). 타자는 말 공격, 투수는 초 수비.
      var inning = Math.max(1, Math.min(9, m.inning || 7)), half = side === 'B' ? 1 : 0;
      var diff = side === 'B' ? (typeof m.scoreDiff === 'number' ? m.scoreDiff : 0) : c.lead;
      var mine = 2 + Math.max(0, diff), theirs = 2 + Math.max(0, -diff);
      g.inning = inning; g.half = half; g.outs = Math.max(0, Math.min(2, lv.outs || 0)); g.balls = 0; g.strikes = 0;
      g.away.ls = []; for (var i = 0; i < inning; i++) g.away.ls.push(i === 0 ? theirs : 0);
      g.home.ls = []; for (var j = 0; j < inning - 1 + half; j++) g.home.ls.push(j === 0 ? mine : 0);
      var bt = side === 'B' ? g.home : g.away, ft = side === 'B' ? g.away : g.home;
      bt.idx = side === 'B' ? slot : Math.floor(rand() * 9);
      var n = bt.lineup.length;
      g.bases = [0, 1, 2].map(function (k) { return bases[k] ? { b: bt.lineup[(bt.idx - 3 + k + n * 2) % n], p: ft.pitcher } : null; });
      var batter = bt.lineup[bt.idx]; try { batter.curHand = H.decideHand(batter); } catch (e) { }
      c.me = side === 'B' ? batter : g.home.pitcher;
      c.opp = g.away; c.outs0 = g.outs; c.runs0 = H.tot(g.away); c.last = c.runs0;
      H.refresh();
      c.bar = H.bar(ev ? ev.title : '선수키우기', function () { if (cur && !cur.done) { cur.done = true; finish(null); } });
      cur = c;
      H.showCareer(false);
      return true;
    }

    function mount(box, opts) {
      var doc = opts.doc;
      var fallback = function () { if (o.base) o.base.mount(box, opts); else opts.onDone(undefined); };
      if (!H || !H.ready() || !opts.state || !opts.live) return fallback();
      var card = doc.createElement('p'); card.className = 'muted'; card.textContent = '본게임 경기 화면에서 진행 중이에요.';
      box.appendChild(card);
      if (!launch(opts)) { while (box.firstChild) box.removeChild(box.firstChild); fallback(); }
    }

    return { mount: mount, active: function () { return !!cur; }, finish: finish };
  }

  return { create: create };
});

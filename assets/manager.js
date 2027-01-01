/* 시그니처 나인 감독모드 묶음 — 자동 생성(tools/build_manager.py). 직접 고치지 말고 manager/ 를 고친 뒤 다시 빌드한다. */
(function (window) {
if (window.ManagerMode) return;
var page = window, globalThis = {};   // 선수키우기 묶음의 전역 이름과 겹치지 않게 이 안에서만 쓴다
globalThis.SignatureStatProfile = window.SignatureStatProfile;
/* 선수 키우기 core — 시드 고정 난수 (DOM·실명 참조 없음)
   같은 시드면 같은 결과. state()/fromState()로 저장·복원한다. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.rng = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 문자열·숫자 시드 → 32비트 정수 (FNV-1a + 섞기)
  function hashSeed(seed) {
    var s = String(seed), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return h >>> 0;
  }

  function fromState(state) {
    if (!state || typeof state.s !== 'number' || !Number.isFinite(state.s)) throw new TypeError('rng state');
    var a = state.s >>> 0;
    var spare = null;
    function next() { // mulberry32
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    var api = {
      next: next,
      // lo~hi 정수(양끝 포함)
      int: function (lo, hi) {
        lo = Math.ceil(lo); hi = Math.floor(hi);
        if (!(hi >= lo)) throw new RangeError('int range');
        return lo + Math.floor(next() * (hi - lo + 1));
      },
      chance: function (p) { return next() < p; },
      pick: function (arr) {
        if (!arr || !arr.length) throw new RangeError('pick empty');
        return arr[Math.floor(next() * arr.length)];
      },
      // weights: 숫자 배열 → 인덱스
      weighted: function (weights) {
        var sum = 0, i;
        for (i = 0; i < weights.length; i++) if (weights[i] > 0) sum += weights[i];
        if (!(sum > 0)) throw new RangeError('weights');
        var r = next() * sum;
        for (i = 0; i < weights.length; i++) {
          if (weights[i] > 0) { r -= weights[i]; if (r < 0) return i; }
        }
        for (i = weights.length - 1; i >= 0; i--) if (weights[i] > 0) return i;
        return 0;
      },
      normal: function (mean, sd) { // Box-Muller
        var z;
        if (spare !== null) { z = spare; spare = null; }
        else {
          var u = 0, v = 0;
          while (u === 0) u = next();
          v = next();
          var m = Math.sqrt(-2 * Math.log(u));
          z = m * Math.cos(2 * Math.PI * v);
          spare = m * Math.sin(2 * Math.PI * v);
        }
        return (mean || 0) + (sd === undefined ? 1 : sd) * z;
      },
      poisson: function (lambda) {
        if (!(lambda > 0)) return 0;
        var L = Math.exp(-lambda), k = 0, p = 1;
        do { k++; p *= next(); } while (p > L && k < 1000);
        return k - 1;
      },
      shuffle: function (arr) {
        var a2 = arr.slice();
        for (var i = a2.length - 1; i > 0; i--) {
          var j = Math.floor(next() * (i + 1)), t = a2[i]; a2[i] = a2[j]; a2[j] = t;
        }
        return a2;
      },
      // 같은 시드에서 갈라진 독립 흐름(예: 'league', 'events')
      fork: function (label) { return fromState({ s: hashSeed(a + ':' + label) }); },
      state: function () { return { s: a >>> 0 }; }
    };
    return api;
  }

  function createRng(seed) { return fromState({ s: hashSeed(seed === undefined ? 0 : seed) }); }

  return { createRng: createRng, fromState: fromState, hashSeed: hashSeed };
});;
/* 선수 키우기 core — 리그 일정·순위표·빠른 시뮬·가을야구 (DOM·실명 참조 없음)
   구단은 어댑터가 준 id로만 다룬다. 가을야구 형식은 기존 가을야구 모드(assets/postseason.js)의
   PS_FMT·psBuild·psRecord 규칙을 화면 없이 옮긴 것이다. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.league = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ---------- 일정 ---------- */
  // 원형 라운드로빈. 하루에 모든 팀이 한 경기씩. games = (팀 수-1)의 배수면 상대별 경기 수가 같다.
  // 반환: [[{home, away}, ...], ...] (날짜별)
  function makeSchedule(rng, teamIds, games) {
    var ids = teamIds.slice();
    if (ids.length < 2) throw new RangeError('need 2+ teams');
    var bye = null;
    if (ids.length % 2) { bye = {}; ids.push(bye); }
    var n = ids.length, rounds = n - 1, cycles = Math.ceil(games / rounds), days = [];
    for (var c = 0; c < cycles; c++) {
      var order = ids.slice(), cycleDays = [];
      for (var r = 0; r < rounds; r++) {
        var day = [];
        for (var i = 0; i < n / 2; i++) {
          var a = order[i], b = order[n - 1 - i];
          if (a === bye || b === bye) continue;
          var flip = (r + i + c) % 2 === 1;
          day.push(flip ? { home: b, away: a } : { home: a, away: b });
        }
        cycleDays.push(day);
        order.splice(1, 0, order.pop()); // 첫 팀 고정 회전
      }
      days = days.concat(rng ? rng.shuffle(cycleDays) : cycleDays);
    }
    // 홀수 팀이면 경기 수가 팀마다 games를 넘지 않게 자른다
    var count = {};
    teamIds.forEach(function (t) { count[t] = 0; });
    return days.map(function (day) {
      return day.filter(function (g) {
        if (count[g.home] >= games || count[g.away] >= games) return false;
        count[g.home]++; count[g.away]++;
        return true;
      });
    }).filter(function (day) { return day.length; });
  }

  /* ---------- 순위표 ---------- */
  // 승률 = 승/(승+패) (무승부 제외), 경기차 = ((1위 승-팀 승)+(팀 패-1위 패))/2
  function winPct(w, l) { return w + l > 0 ? w / (w + l) : 0; }
  function gamesBehind(top, row) { return ((top.w - row.w) + (row.l - top.l)) / 2; }

  // results: [{home, away, hs, as}] → [{rank, team, g, w, d, l, pct, gb}]
  function standings(teamIds, results) {
    var map = {};
    teamIds.forEach(function (t) { map[t] = { team: t, g: 0, w: 0, d: 0, l: 0 }; });
    (results || []).forEach(function (r) {
      var h = map[r.home], a = map[r.away];
      if (!h || !a) return;
      h.g++; a.g++;
      if (r.hs > r.as) { h.w++; a.l++; } else if (r.as > r.hs) { a.w++; h.l++; } else { h.d++; a.d++; }
    });
    var rows = teamIds.map(function (t) { var x = map[t]; x.pct = winPct(x.w, x.l); return x; });
    rows.sort(function (x, y) { return (y.pct - x.pct) || (y.w - x.w) || (x.l - y.l); });
    var top = rows[0];
    rows.forEach(function (x, i) {
      x.gb = gamesBehind(top, x);
      x.rank = i > 0 && x.pct === rows[i - 1].pct ? rows[i - 1].rank : i + 1;
    });
    return rows;
  }

  // v10 미국 리그 순위: 지구(리그+지구)별로 순위·게임차를 다시 매긴다(최하 5위). rows는 standings() 결과(전체 순서),
  // meta: { 팀 id: { league, div } }. 리그는 meta에 처음 나온 순서, 지구는 동·중·서 순. 가을야구 대진(bracketBuild)은 전체 순서를 그대로 쓴다.
  var DIV_ORDER = ['E', 'C', 'W'];
  function divisionStandings(rows, meta) {
    var groups = {}, order = [], lgs = [];
    Object.keys(meta || {}).forEach(function (id) { var l = meta[id].league || ''; if (lgs.indexOf(l) < 0) lgs.push(l); });
    (rows || []).forEach(function (r) {
      var m = (meta && meta[r.team]) || {}, key = (m.league || '') + '|' + (m.div || '');
      if (!groups[key]) { groups[key] = []; order.push({ key: key, league: m.league || '', div: m.div || '' }); }
      groups[key].push(r);
    });
    order.sort(function (a, b) { return (lgs.indexOf(a.league) - lgs.indexOf(b.league)) || (DIV_ORDER.indexOf(a.div) - DIV_ORDER.indexOf(b.div)); });
    var out = [];
    order.forEach(function (g) {
      var list = groups[g.key], top = list[0], prev = null;
      list.forEach(function (x, i) {
        var y = Object.assign({}, x, { league: g.league, div: g.div, gb: gamesBehind(top, x) });
        y.rank = i > 0 && x.pct === list[i - 1].pct ? prev.rank : i + 1;
        prev = y; out.push(y);
      });
    });
    return out;
  }

  /* ---------- 빠른 시뮬(내 선수가 없는 경기) ---------- */
  // strength: { bat, pit } (어댑터가 팀 전력으로 계산해 넘김). 포아송 득점, 연장 후 동점이면 무승부.
  function quickSim(rng, home, away, tuning, opts) {
    var s = tuning.sim, inn = (opts && opts.innings) || 9, N = inn / 9;
    function lam(bat, pit, isHome) {
      return Math.max(s.minLambda, s.baseRuns * N * Math.pow(bat / s.pivot, s.batExp) *
        Math.pow(s.pivot / (pit || s.pivot), s.pitExp) * (isHome ? s.homeAdv : 1));
    }
    var la = lam(away.bat, home.pit, false), lh = lam(home.bat, away.pit, true);
    // 경기마다 타선 컨디션·투수 난조로 득점이 크게 갈린다. 평균은 그대로 두고 흩어짐만 늘린다(로그정규, spread=0이면 없음).
    var sp = s.spread || 0;
    function day() { return sp ? Math.exp(sp * rng.normal(0, 1) - sp * sp / 2) : 1; }
    var as = rng.poisson(la * day()), hs = rng.poisson(lh * day()), xi = 0;
    while (as === hs && xi < s.extraInnings) {
      xi++;
      var mul = xi >= s.extraInnings ? s.tieBreakMul : 1;
      as += rng.poisson(la / 9 * mul); hs += rng.poisson(lh / 9 * mul);
    }
    return { hs: hs, as: as, innings: inn + xi };
  }

  /* ---------- 출장 기회 ---------- */
  // 감독 신뢰·종합 능력치로 선발 출장 확률
  function startChance(ovr, managerTrust, chanceMod, tuning) {
    var p = tuning.playing;
    var x = p.base + p.perOvr * (ovr - p.ovrPivot) + p.perTrust * (managerTrust - p.trustPivot) + (chanceMod || 0) / 100;
    return Math.max(p.min, Math.min(p.max, x));
  }

  /* ---------- 가을야구 ---------- */
  // 와일드카드: 4위가 1승 안고 시작(최대 2경기) / 준PO·PO: 5판 3선승 / KS: 7판 4선승
  var PS_FORMAT = {
    WC: { need: { hi: 1, lo: 2, max: 2 }, home: function () { return true; } },
    SPO: { need: { hi: 3, lo: 3, max: 5 }, home: function (n) { return [1, 2, 5].indexOf(n) >= 0; } },
    PO: { need: { hi: 3, lo: 3, max: 5 }, home: function (n) { return [1, 2, 5].indexOf(n) >= 0; } },
    KS: { need: { hi: 4, lo: 4, max: 7 }, home: function (n) { return [1, 2, 6, 7].indexOf(n) >= 0; } }
  };
  var PS_STAGES = ['WC', 'SPO', 'PO', 'KS'];

  // seeds: 1위부터 순서대로 팀 id (2~5팀)
  function postseasonBuild(seeds) {
    var n = seeds.length;
    if (n < 2 || n > 5) throw new RangeError('postseason needs 2~5 teams');
    var ks = n >= 5 ? ['WC', 'SPO', 'PO', 'KS'] : n === 4 ? ['SPO', 'PO', 'KS'] : n === 3 ? ['PO', 'KS'] : ['KS'];
    var hiSeed = { WC: 3, SPO: 2, PO: 1, KS: 0 };
    var firstLo = { WC: 4, SPO: 3, PO: 2, KS: 1 };
    return {
      seeds: seeds.slice(),
      series: ks.map(function (k, j) {
        return { k: k, hi: hiSeed[k], lo: j === 0 ? firstLo[k] : null, w: [0, 0], games: [], done: false, winner: null };
      }),
      champ: null
    };
  }

  function postseasonCurrent(ps) {
    if (ps.fmt) return genericCurrent(ps);
    for (var i = 0; i < ps.series.length; i++) if (!ps.series[i].done) return ps.series[i];
    return null;
  }

  // 다음 경기: { k, n(차전), home, away } (팀 id). 끝났으면 null
  function postseasonNext(ps) {
    if (ps.fmt) return genericNext(ps);
    var s = postseasonCurrent(ps);
    if (!s || s.lo == null) return null;
    var n = s.games.length + 1, hiHome = PS_FORMAT[s.k].home(n);
    var hi = ps.seeds[s.hi], lo = ps.seeds[s.lo];
    return { k: s.k, n: n, home: hiHome ? hi : lo, away: hiHome ? lo : hi };
  }

  // result: { hs, as } (다음 경기 기준 홈·원정 점수). 무승부는 상위 시드 승으로 친다(기존 규칙).
  function postseasonRecord(ps, result) {
    if (ps.fmt) return genericRecord(ps, result);
    var g = postseasonNext(ps);
    if (!g) throw new Error('postseason finished');
    var s = postseasonCurrent(ps), need = PS_FORMAT[s.k].need;
    var hiId = ps.seeds[s.hi];
    var winnerId = result.hs > result.as ? g.home : result.as > result.hs ? g.away : hiId;
    s.games.push({ n: g.n, home: g.home, away: g.away, hs: result.hs, as: result.as });
    s.w[winnerId === hiId ? 0 : 1]++;
    if (s.w[0] >= need.hi || s.w[1] >= need.lo || s.games.length >= need.max) {
      s.done = true;
      s.winner = (s.w[0] >= need.hi || (s.games.length >= need.max && s.w[0] >= s.w[1])) ? s.hi : s.lo;
      var j = ps.series.indexOf(s), nx = ps.series[j + 1];
      if (nx) nx.lo = s.winner;
      else ps.champ = ps.seeds[s.winner];
    }
    return ps;
  }

  /* ---------- 해외 리그 가을야구(미국·일본) ----------
     나무위키 'MLB 포스트시즌'·'일본시리즈'·'클라이맥스 시리즈' 문서 기준(2026-12 확인).
     미국: 리그마다 지구 1위 3팀(시드 1~3, 승률순)+와일드카드 3팀(시드 4~6). 와일드카드 시리즈(3판 2선승, 상위 시드 홈 전 경기:
       3v6·4v5) → 디비전 시리즈(5판 3선승, 2-2-1: 1v(4·5 승자)·2v(3·6 승자)) → 리그 챔피언십(7판 4선승, 2-3-2) → 월드시리즈(7판 4선승, 승률 높은 팀 홈 1·2·6·7).
     일본: 리그마다 3위까지. 클라이맥스 1스테이지(2위 홈 3판 2선승, 동률이면 2위 진출) → 2스테이지(1위가 1승 안고, 1위 홈 최대 6경기 4선승,
       동률이면 1위 진출) → 일본시리즈(7판 4선승).
     무승부는 기존 규칙처럼 상위 팀 승으로 친다(단순화, 추정). 정규시즌 승률이 같으면 순위표 순서. */
  var EXTRA_FORMAT = {
    WCS: { need: { hi: 2, lo: 2, max: 3 }, home: function () { return true; }, ev: 'WC' },
    DS: { need: { hi: 3, lo: 3, max: 5 }, home: function (n) { return [1, 2, 5].indexOf(n) >= 0; }, ev: 'SPO' },
    LCS: { need: { hi: 4, lo: 4, max: 7 }, home: function (n) { return [1, 2, 6, 7].indexOf(n) >= 0; }, ev: 'PO' },
    WS: { need: { hi: 4, lo: 4, max: 7 }, home: function (n) { return [1, 2, 6, 7].indexOf(n) >= 0; }, ev: 'KS' },
    CS1: { need: { hi: 2, lo: 2, max: 3 }, home: function () { return true; }, ev: 'WC' },
    CS2: { need: { hi: 4, lo: 4, max: 6 }, home: function () { return true; }, ev: 'PO', start: [1, 0] },
    JS: { need: { hi: 4, lo: 4, max: 7 }, home: function (n) { return [1, 2, 6, 7].indexOf(n) >= 0; }, ev: 'KS' }
  };
  Object.keys(EXTRA_FORMAT).forEach(function (k) { PS_FORMAT[k] = EXTRA_FORMAT[k]; });
  var EXTRA_STAGES = Object.keys(EXTRA_FORMAT);
  // 이벤트 표(가을야구 단계 WC·SPO·PO·KS)에 쓰는 단계 키
  function eventStage(k) { return EXTRA_FORMAT[k] ? EXTRA_FORMAT[k].ev : k; }

  // rows: standings() 결과, meta: { 팀 id: { league, div } }. fmt 'mlb' | 'npb'
  function bracketBuild(fmt, rows, meta) {
    var seeds = [], series = [];
    var byLg = {};
    rows.forEach(function (r, i) { var m = meta[r.team] || {}; (byLg[m.league] = byLg[m.league] || []).push({ team: r.team, pct: r.pct, at: i, div: m.div || '' }); });
    var lgs = Object.keys(byLg).sort();
    if (lgs.length !== 2) throw new RangeError('two leagues needed');
    function seedOf(team, lg, n) { seeds.push({ team: team.team, lg: lg, seed: n, at: team.at }); return seeds.length - 1; }
    function ser(k, a, b, rule, src) { var f = EXTRA_FORMAT[k]; series.push({ k: k, a: a, b: b, src: src || [null, null], rule: rule, w: (f.start || [0, 0]).slice(), games: [], done: false, winner: null, hi: null, lo: null }); return series.length - 1; }
    var S = lgs.map(function (lg) {
      var list = byLg[lg];
      if (fmt !== 'mlb') return list.slice(0, 3).map(function (t, i) { return seedOf(t, lg, i + 1); });
      var divs = {}, leaders = [];
      list.forEach(function (t) { if (!divs[t.div]) { divs[t.div] = t; leaders.push(t); } });
      var rest = list.filter(function (t) { return leaders.indexOf(t) < 0; }).slice(0, 3);
      return leaders.concat(rest).map(function (t, i) { return seedOf(t, lg, i + 1); });
    });
    var last;
    if (fmt === 'mlb') {
      var wc = S.map(function (s) { return [ser('WCS', s[2], s[5], 'seed'), ser('WCS', s[3], s[4], 'seed')]; });
      var ds = S.map(function (s, i) { return [ser('DS', s[0], null, 'seed', [null, wc[i][1]]), ser('DS', s[1], null, 'seed', [null, wc[i][0]])]; });
      last = ds.map(function (d) { return ser('LCS', null, null, 'seed', [d[0], d[1]]); });
    } else {
      var c1 = S.map(function (s) { return ser('CS1', s[1], s[2], 'seed'); });
      last = S.map(function (s, i) { return ser('CS2', s[0], null, 'seed', [null, c1[i]]); });
    }
    ser(fmt === 'mlb' ? 'WS' : 'JS', null, null, 'pct', [last[0], last[1]]);   // 두 리그 우승팀 결승(승률 높은 팀이 홈 먼저)
    var ps = { fmt: fmt, seeds: seeds, series: series, champ: null };
    series.forEach(function (s) { fixSides(ps, s); });
    return ps;
  }
  function fixSides(ps, s) {
    if (s.a == null || s.b == null) return;
    var A = ps.seeds[s.a], B = ps.seeds[s.b];
    var aHi = s.rule === 'pct' ? A.at <= B.at : A.seed <= B.seed;
    s.hi = aHi ? s.a : s.b; s.lo = aHi ? s.b : s.a;
  }
  function genericCurrent(ps) {
    for (var i = 0; i < ps.series.length; i++) if (!ps.series[i].done && ps.series[i].hi != null) return ps.series[i];
    return null;
  }
  function genericNext(ps) {
    var s = genericCurrent(ps);
    if (!s) return null;
    var n = s.games.length + 1, hiHome = EXTRA_FORMAT[s.k].home(n);
    var hi = ps.seeds[s.hi].team, lo = ps.seeds[s.lo].team;
    return { k: s.k, n: n, home: hiHome ? hi : lo, away: hiHome ? lo : hi };
  }
  function genericRecord(ps, result) {
    var g = genericNext(ps);
    if (!g) throw new Error('postseason finished');
    var s = genericCurrent(ps), need = EXTRA_FORMAT[s.k].need, hiId = ps.seeds[s.hi].team;
    var winnerId = result.hs > result.as ? g.home : result.as > result.hs ? g.away : hiId;
    s.games.push({ n: g.n, home: g.home, away: g.away, hs: result.hs, as: result.as });
    s.w[winnerId === hiId ? 0 : 1]++;
    if (s.w[0] >= need.hi || s.w[1] >= need.lo || s.games.length >= need.max) {
      s.done = true;
      s.winner = (s.w[0] >= need.hi || (s.games.length >= need.max && s.w[0] >= s.w[1])) ? s.hi : s.lo;
      var j = ps.series.indexOf(s), fed = false;
      ps.series.forEach(function (t) {
        [0, 1].forEach(function (k) { if (t.src[k] === j) { if (k === 0) t.a = s.winner; else t.b = s.winner; fixSides(ps, t); fed = true; } });
      });
      if (!fed) ps.champ = ps.seeds[s.winner].team;
    }
    return ps;
  }
  // 가을야구에 나간 팀 id 목록(형식 공통)
  function postseasonTeams(ps) { return ps.fmt ? ps.seeds.map(function (x) { return x.team; }) : ps.seeds.slice(); }

  // 남은 가을야구를 simFn(home, away) → {hs, as}로 끝까지 진행
  function postseasonRun(ps, simFn) {
    var guard = 0, g;
    while ((g = postseasonNext(ps)) && guard++ < 80) postseasonRecord(ps, simFn(g.home, g.away, g));
    return ps;
  }

  return {
    makeSchedule: makeSchedule, standings: standings, divisionStandings: divisionStandings, winPct: winPct, gamesBehind: gamesBehind,
    quickSim: quickSim, startChance: startChance,
    PS_FORMAT: PS_FORMAT, PS_STAGES: PS_STAGES, EXTRA_STAGES: EXTRA_STAGES, eventStage: eventStage, bracketBuild: bracketBuild, postseasonTeams: postseasonTeams,
    postseasonBuild: postseasonBuild, postseasonCurrent: postseasonCurrent,
    postseasonNext: postseasonNext, postseasonRecord: postseasonRecord, postseasonRun: postseasonRun
  };
});;
/* 선수 키우기 core — 저장값 직렬화·검증 (DOM·실명 참조 없음)
   localStorage 등에서 읽은 값은 믿지 않는다: 크기·깊이·배열 길이·문자열 길이 상한,
   __proto__/constructor/prototype 키 거부, 프로토타입 없는 객체(Object.create(null))로 다시 만든다. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.save = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var BAD_KEYS = ['__proto__', 'constructor', 'prototype'];
  function isBadKey(k) { return BAD_KEYS.indexOf(k) >= 0; }

  function byteLength(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str).length;
    return unescape(encodeURIComponent(str)).length;
  }

  // 값을 상한 안에서 깨끗하게 복사. 위반하면 throw.
  function clean(value, lim, depth) {
    if (depth > lim.maxDepth) throw new Error('too deep');
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number') { if (!Number.isFinite(value)) throw new Error('bad number'); return value; }
    if (typeof value === 'string') { if (value.length > lim.maxString) throw new Error('string too long'); return value; }
    if (Array.isArray(value)) {
      if (value.length > lim.maxArray) throw new Error('array too long');
      return value.map(function (v) { return clean(v, lim, depth + 1); });
    }
    if (typeof value === 'object') {
      var keys = Object.keys(value);
      if (keys.length > lim.maxKeys) throw new Error('too many keys');
      var out = Object.create(null);
      keys.forEach(function (k) {
        if (isBadKey(k)) throw new Error('forbidden key');
        if (k.length > 64) throw new Error('key too long');
        out[k] = clean(value[k], lim, depth + 1);
      });
      return out;
    }
    throw new Error('bad type');
  }

  // 저장 문자열 → { ok, value | error }
  function parse(str, tuning) {
    var lim = tuning.save;
    try {
      if (typeof str !== 'string') throw new Error('not a string');
      if (byteLength(str) > lim.maxBytes) throw new Error('too large');
      var raw = JSON.parse(str, function (k, v) { if (isBadKey(k)) throw new Error('forbidden key'); return v; });
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('not an object');
      var value = clean(raw, lim, 0);
      if (value.v !== 2) throw new Error('unsupported version'); // v1(1단계 저장)은 새로 시작
      return { ok: true, value: value };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  // 저장 객체 → 문자열. 같은 검사를 거쳐 상한을 넘으면 throw.
  function serialize(obj, tuning) {
    var value = clean(obj, tuning.save, 0);
    var str = JSON.stringify(value);
    if (byteLength(str) > tuning.save.maxBytes) throw new Error('too large');
    return str;
  }

  return { parse: parse, serialize: serialize, clean: clean, BAD_KEYS: BAD_KEYS.slice() };
});;
/* Independent, offline sports newsroom. Only typed completed results enter this engine. */
(function(root,factory){
  var api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SignatureMatchNews=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function hash(s){var h=2166136261;for(var c of String(s)){h^=c.codePointAt(0);h=Math.imul(h,16777619);}return h>>>0;}
  function pick(a,k){return a[hash(k)%a.length];}
  function str(s){return typeof s==='string'?s.replace(/[\x00-\x1f\x7f<>·｜]/g,' ').trim().slice(0,100):'';}
  function integer(n){return Number.isInteger(n)&&n>=0&&n<=250;}
  function story(r,sport,seed,team){
    if(!r||!r.id||!integer(r.hs)||!integer(r.as)||!str(r.home)||!str(r.away)||r.home===r.away)return null;
    var h=str(r.home),a=str(r.away),hs=r.hs,as=r.as,score=h+' '+hs+'-'+as+' '+a,
      winner=hs===as?(r.winner!=null&&r.winner===r.homeId?h:r.winner!=null&&r.winner===r.awayId?a:null):hs>as?h:a,
      loser=winner===h?a:h,margin=Math.abs(hs-as),close=margin<=(sport==='five'?4:1),large=margin>=(sport==='five'?15:sport==='eleven'?3:5),
      shut=sport!=='five'&&Math.min(hs,as)===0&&margin>0,own=str(team),key=[seed,r.id,sport].join('|'),date=str(r.date),label=str(r.label),
      verdict=!winner?'draw':own===loser?'loss':'win',term=sport==='five'?'점':sport==='eleven'?'골':'점',
      tail=!winner?'무승부':hs===as?'승부 결정':close?margin+term+' 차 승리':large?'큰 점수 차 승리':margin+term+' 차 승리';
    var headline=winner?pick([winner+', '+loser+'전 '+tail,winner+' '+tail+' ('+Math.max(hs,as)+'-'+Math.min(hs,as)+')',h+'와 '+a+'의 맞대결, '+winner+' 승리'],key+'headline'):pick([h+'와 '+a+', '+hs+'-'+as+' 무승부',h+'와 '+a+' 승부 못 가렸다'],key+'headline');
    var lead=score+'. '+(winner?winner+'의 승리로 기록됐다.':'양 팀은 승패를 가리지 못했다.');
    var detail=hs===as&&winner?'동점 스코어 이후 승자가 결정된 경기다.':!winner?'최종 점수는 동점이다.':shut?(sport==='eleven'?loser+'는 득점 없이 경기를 마쳤다.':loser+'는 무득점에 그쳤다.'):'최종 점수 차는 '+margin+term+'이다.';
    var pool=verdict==='draw'?['비겼네','둘 다 다음 경기에서 이겨야지','승부 못 가린건 아쉽다','결과 보니 아깝네','그래도 진 건 아니네','다음 경기 보자']:verdict==='loss'?['하 이건 아쉽네','다음엔 좀 이기자','점수 보니까 답답하다','오늘은 그냥 기록만 보고 자야겠다','다음 경기 준비 잘했으면','상대팀이 이긴 건 인정해야지']:['와 이겼네','이런 날은 기분 좋다','다음 경기에서도 이겨보자','오늘 결과는 만족함','수고했다 다들','이 맛에 경기 챙겨보지'];
    if(close&&margin>0)pool=pool.concat([margin+term+' 차면 끝까지 긴장됐겠다','점수 차 진짜 적네']);
    else if(large)pool=pool.concat(verdict==='loss'?['이 정도 차이는 좀 아프다','점수 차가 너무 크네']:['점수 차 ㄷㄷ','이 정도 차이로 이기네']);
    if(shut)pool=pool.concat(verdict==='loss'?['득점 하나도 못한 건 아쉽네']:['상대 무득점으로 끝났네']);
    var resultLabel=winner?winner+' '+(hs===as?hs+'-'+as+' 승자 결정':Math.max(hs,as)+'-'+Math.min(hs,as)+' 승리'):h+' '+hs+'-'+as+' '+a+' 무승부';
    var talkTitle=verdict==='draw'?pick([resultLabel+' 아쉽네',resultLabel+' 다음 경기 보자',score+' 비겼구나',resultLabel+' 결과 봄?'],key+'t'):verdict==='loss'?pick([resultLabel+' 하...',resultLabel+' 너무 아쉽다',resultLabel+' 다음 경기 잡자',resultLabel+' 점수 차 뭐냐',resultLabel+' 오늘은 여기까지',resultLabel+' 이걸 지네'],key+'t'):pick([resultLabel+' ㅋㅋ',resultLabel+' 잘했다',resultLabel+' 좋다',resultLabel+' 결과 봤냐',resultLabel+' 다음도 가보자',resultLabel+' 오늘은 기분 좋다'],key+'t');
    var body=score+'\n'+(verdict==='draw'?'다음 경기에서는 승부 났으면 좋겠다':verdict==='loss'?(large?'점수 차가 너무 큰데 다음 경기엔 달라졌으면':'아쉽다 다음 경기는 잡자'):(close?'점수 차 보고 놀랐네':'오늘 결과는 좋네'));
    var used=new Set(),comments=[],n=4+hash(key+'count')%5;
    var replies=verdict==='loss'?['ㅇㅇ 다음 경기 봐야지','결과는 아쉽지','그건 인정']:verdict==='draw'?['그러게 아쉽다','ㅇㅇ 다음 경기 보자','진 건 아니니까']:['ㄹㅇ','다음에도 이겼으면','ㅇㅈ'];
    for(var i=0;i<n;i++){
      var id=r.id+'-c'+i;
      if(i>1&&hash(key+'sticker'+i)%7===0){comments.push({id:id,author:'ㅇㅇ',text:'',sticker:pick(['frog','duck','potato','snail','think'],key+i),virtual:true});continue;}
      var available=pool.filter(function(x){return !used.has(x)&&!body.includes(x)&&!talkTitle.includes(x);});
      if(!available.length)break;
      var t=pick(available,key+i);used.add(t);
      comments.push({id:id,author:pick(['ㅇㅇ','오늘도직관','원정팬','경기다봄','무명'],key+'a'+i),text:t,virtual:true,stance:verdict,likes:hash(key+'l'+i)%19,replies:i===1?[{id:id+'-r',author:'ㅇㅇ',text:pick(replies,key+'r'),virtual:true,replies:[]}]:[]});
    }
    return {id:str(r.id),home:h,away:a,homeId:r.homeId,awayId:r.awayId,score:score,date:date,label:label,verdict:verdict,headline:headline,lead:lead,detail:detail,talkTitle:talkTitle,body:body,comments:comments,views:40+hash(key+'views')%1800,likes:hash(key+'likes')%95};
  }
  function build(rows,sport,seed,team,limit){
    var out=[],seen=new Set();
    for(var r of (Array.isArray(rows)?rows:[]).slice(-250).reverse()){
      var x=story(r,sport,seed,team);if(!x||seen.has(x.id))continue;seen.add(x.id);out.push(x);if(out.length>=Math.min(60,limit||30))break;
    }
    return out;
  }
  return {build:build,story:story};
});;
/* Read-only career news derived from this save's roster snapshots and career records. */
(function (root, factory) {
  'use strict';
  var api=factory(typeof module==='object'&&module.exports?require('./match-news.js'):root.SignatureMatchNews);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else {root.CareerCore=root.CareerCore||{};root.CareerCore.news=api;}
})(typeof globalThis!=='undefined'?globalThis:this,function(matchNews){
  'use strict';
  function name(p){return p && typeof p.name==='string'?p.name.replace(/^'?\d{2,4}\s+/,'').trim():'';}
  function rows(snapshot){return snapshot?(snapshot.players||[]).concat(snapshot.prospects||[]):[];}
  function names(clubs){
    var map=new Map();(clubs||[]).forEach(function(c){if(c&&c.id)map.set(c.id,c.name||c.short||c.id);});
    return function(id){return map.get(id)||'';};
  }
  function quality(p){
    if(!p)return 0;
    var stat=p.isP?((+p.control||0)*.5+(+p.stuff||0)*.5):((+p.contact||0)*.55+(+p.power||0)*.45);
    return Math.max(0,Math.min(99,Math.round(stat)));
  }
  function build(opt){
    var current=opt.current,prev=opt.previous,year=opt.year,state=opt.state||{},p=state.player||{},no=opt.seasonNo,records=opt.records||{}, out=[], seen=new Set();
    var oldMap=new Map(rows(prev).map(function(q){return [q.id,q];}));
    var newMap=new Map(rows(current).map(function(q){return [q.id,q];}));
    var club=names((opt.teams||[]).concat(current?current.clubs||[]:[])),oldClub=names((opt.teams||[]).concat(prev?prev.clubs||[]:[]));
    function add(id,category,label,title,body,priority,source,subject){
      if(seen.has(id)||!title)return;seen.add(id);
      out.push({id:id,category:category,label:label,title:title,body:body,priority:priority,source:source,playerId:subject&&subject.id||null,playerName:subject&&subject.name||null,teamIds:subject&&subject.teams||[]});
    }
    function subject(id,n){return {id:id,name:n,teams:Array.from(new Set(Array.prototype.slice.call(arguments,2).filter(Boolean)))};}
    function desc(q){return q?(q.isP?'투수':'야수')+(q.isP&&q.role==='SP'?' · 선발':q.isP&&q.role==='RP'?' · 구원':q.pos?' · '+({C:'포수','1B':'1루수','2B':'2루수','3B':'3루수',SS:'유격수',LF:'좌익수',CF:'중견수',RF:'우익수',DH:'지명타자'}[q.pos]||''):''):'';}
    if(current&&Number.isInteger(year)&&current.season===year){
      if(year<=2026&&prev&&prev.season===year-1){
        // Only a shared official identity is enough for an inter-season roster comparison.
        // Absence in a finite DB is never interpreted as retirement, or first appearance as rookie.
        (current.players||[]).forEach(function(q){
          var old=oldMap.get(q.id);
          if(!old||!/^k\d+-[pb]$/.test(q.id)||old.club===q.club)return;
          var from=oldClub(old.club),to=club(q.club),n=name(q);if(!from||!to||!n)return;
          add('hist-'+q.id,'move','소속 변경',n+' · '+from+' → '+to,desc(q),80+quality(q),'전년 대비 본게임 명단',subject(q.id,n,old.club,q.club));
        });
        (current.clubs||[]).forEach(function(c){
          if(!(prev.clubs||[]).some(function(old){return old.id===c.id;}))
            add('club-'+c.id,'player','리그 소식',c.name+' 리그 명단 합류',year+'시즌 본게임 구단 구성',155,'본게임 구단 명단',subject(null,null,c.id));
        });
      } else if(year>=2027&&current.timeline){
        var t=current.timeline,src='가상 시즌 진행';
        // Foreign player transactions are explicit; do not turn ordinary roster absences into news.
        (t.foreignTransactions||[]).filter(function(m){return m.year===year;}).forEach(function(m){
          var q=newMap.get(m.id)||oldMap.get(m.id),n=name(q)||m.name,to=club(m.to),from=oldClub(m.from),cat=m.category==='asia'?'아시아쿼터':'외국인';
          if(typeof n!=='string'||!n)return;
          if(m.kind==='signed'&&to){
            add('move-'+m.id,'move',cat+' 영입',n+' · '+to,desc(q),155+quality(q),src,subject(m.id,n,m.from,m.to));
          }else if(m.kind==='transferred'&&from&&to&&m.from!==m.to){
            add('move-'+m.id,'move',cat+' 이적',n+' · '+from+' → '+to,desc(q),155+quality(q),src,subject(m.id,n,m.from,m.to));
          }else if(m.kind==='released'&&from){
            add('leave-'+m.id,'player',cat+' 계약 종료',n+' · '+from,desc(q),110+quality(q),src,subject(m.id,n,m.from));
          }
        });
        (t.moves||[]).filter(function(m){return m.year===year;}).forEach(function(m){
          var q=newMap.get(m.id)||oldMap.get(m.id),n=name(q)||m.name,to=club(m.to),from=oldClub(m.from);
          if(!n||!to||m.from===m.to)return;
          var routeLabels={fa:'FA 이적',faCompensation:'보상선수',trade:'트레이드',secondDraft:'2차 드래프트'},label=routeLabels[m.route]||(m.from?'이적':'입단');
          var routeDetail=m.route==='fa'&&m.grade?'FA '+m.grade+'등급':m.route==='secondDraft'&&m.round?m.round+'라운드 지명':'';
          add('move-'+m.id,'move',label,n+' · '+(from?from+' → ':'')+to,[desc(q),routeDetail].filter(Boolean).join(' · '),m.fixed?260+quality(q):80+quality(q),m.fixed?'2027 확정 시나리오':src,subject(m.id,n,m.from,m.to));
        });
        (t.retirements||[]).filter(function(m){return m.year===year;}).forEach(function(m){
          var q=oldMap.get(m.id)||newMap.get(m.id),n=name(q);if(!n)return;
          var label=m.reason==='retired'?'은퇴':m.reason==='developmentRelease'?'육성 방출':'방출';
          add('leave-'+m.id,'player',label,n+' '+label,(oldClub(q.club)||club(q.club))+' · '+desc(q),m.reason==='retired'?50+quality(q):10+quality(q),src,subject(m.id,n,q.club));
        });
        (t.promotions||[]).filter(function(m){return m.year===year;}).forEach(function(m){
          var q=newMap.get(m.id)||oldMap.get(m.id),n=name(q);if(!n||!club(m.team))return;
          // A promotion log can coexist with a later club change; only retained first-team players are newsworthy.
          if(!(current.players||[]).some(function(x){return x.id===m.id&&x.club===m.team;}))return;
          add('promote-'+m.id,'player','1군 승격',club(m.team)+' '+n+' 1군 합류',desc(q)+(q.draftRound?' · '+q.draftRound+'라운드 지명':''),60+quality(q),src,subject(m.id,n,m.team));
        });
        if(year===2027)(t.officialDraft||[]).forEach(function(m){
          var q=newMap.get(m.id),n=name(q)||m.name,to=club(m.team);if(!n||!to)return;
          add('draft-'+m.id,'draft',m.returningPro?'복귀 지명':'신인 지명',to+' '+n, m.round+'라운드 · 전체 '+m.pick+'순위'+(m.returningPro?' · 경력 선수':' · 신인 지명 명단'),m.returningPro?180:110-3*m.round,'2027 지명 데이터',subject(m.id,n,m.team));
        });
        if(year>=2028)rows(current).filter(function(q){return q.source==='fictionalDraft'&&q.enteredYear===year;}).forEach(function(q){
          add('draft-'+q.id,'draft','신인 지명',club(q.club)+' '+name(q),(q.draftRound?q.draftRound+'라운드 · ':'')+desc(q),65+(9-(q.draftRound||7))*3,src,subject(q.id,name(q),q.club));
        });
      }
    }
    var labels={draft:'프로 입단',fa:'FA 이적',trade:'트레이드',return:'국내 복귀',abroad:'해외 진출'};
    var history=(p.history||[]).filter(function(h){return h&&h.season<=no;});
    history.forEach(function(h,i){
      if(h.season!==no||!labels[h.how])return;
      var to=club(h.team)||(h.league==='us'?'MLB':h.league==='jp'?'NPB':'');
      if(!to)return;
      var before=i>0?club(history[i-1].team):'';
      add('own-move-'+i,'own',labels[h.how],(p.name||'내 선수')+' · '+(before&&before!==to?before+' → ':'')+to,labels[h.how],310,'내 커리어',subject('me',p.name,i>0?history[i-1].team:null,h.team));
    });
    (state.records||[]).forEach(function(r){
      // The preceding season's confirmed honors become off-season headlines.
      var complete=state.seasonNo===no&&state.timelineComplete&&r.season===no;
      if(r.season!==no-1&&!complete)return;
      var notes=typeof records.rowNote==='function'?[records.rowNote(r,'reg'),records.rowNote(r,'post')].filter(Boolean):[];
      if(r.champ)notes.unshift('팀 우승');
      if(!notes.length)return;
      add('own-award-'+r.season,'own','시즌 결산',(p.name||'내 선수')+' · '+(r.year?r.year+'시즌':r.season+'번째 시즌')+' 수상·기록',notes.join(' / '),320,'내 커리어',subject('me',p.name,r.team));
    });
    return out.sort(function(a,b){return b.priority-a.priority||a.id.localeCompare(b.id);});
  }
  var CATEGORIES=['move','player','draft','own'];
  function validId(v){return typeof v==='string'&&v.length>0&&v.length<=96&&!/[\x00-\x1f]/.test(v)&&!['__proto__','constructor','prototype'].includes(v);}
  function clean(v){
    v=v&&typeof v==='object'?v:{};
    var seen=new Set(),players=[];
    (Array.isArray(v.players)?v.players:[]).slice(0,40).forEach(function(p){
      if(!Array.isArray(p)||!validId(p[0])||seen.has(p[0])||typeof p[1]!=='string')return;
      seen.add(p[0]);players.push([p[0],p[1].slice(0,60)]);
    });
    var teams=Array.from(new Set((Array.isArray(v.teams)?v.teams:[]).filter(validId))).slice(0,40);
    var cats=Array.isArray(v.categories)?CATEGORIES.filter(function(c){return v.categories.includes(c);}):CATEGORIES.slice();
    return {mode:['all','following','unread'].includes(v.mode)?v.mode:'following',ownTeam:v.ownTeam!==false,ownPlayer:v.ownPlayer!==false,
      teams:teams,players:players,categories:cats,read:Array.from(new Set((Array.isArray(v.read)?v.read:[]).filter(validId))).slice(-120)};
  }
  function interest(n,p,ownTeam){
    return p.categories.includes(n.category)&&(p.ownPlayer&&n.category==='own'||p.players.some(function(x){return x[0]===n.playerId;})||
      (n.teamIds||[]).some(function(id){return p.teams.includes(id)||p.ownTeam&&id===ownTeam;}));
  }
  function readKey(no,n){return no+':'+n.id;}
  function select(notices,p,ownTeam,no,mode,category){
    return notices.filter(function(n){return (!category||category==='all'||n.category===category)&&
      (mode==='all'||interest(n,p,ownTeam))&&(mode!=='unread'||!p.read.includes(readKey(no,n)));});
  }
  function choices(snapshot,notices){
    var map=new Map();
    rows(snapshot).forEach(function(p){if(validId(p.id)&&name(p))map.set(p.id,{id:p.id,name:name(p),club:p.club});});
    (notices||[]).forEach(function(n){if(validId(n.playerId)&&n.playerId!=='me'&&n.playerName&&!map.has(n.playerId))map.set(n.playerId,{id:n.playerId,name:n.playerName,club:n.teamIds[n.teamIds.length-1]});});
    return Array.from(map.values()).sort(function(a,b){return a.name.localeCompare(b.name,'ko')||a.id.localeCompare(b.id);});
  }
  // ---- 주요 소식(기사)·커뮤니티(게시글) ----
  // 둘 다 이 세이브의 기록과 이적 내역으로만 만든다. 같은 세이브·시즌이면 항상 같은 글이 나오고 세이브에는 저장하지 않는다.
  // 실제 선수에게 말을 지어 붙이지 않는다: 인터뷰는 내 선수만, 다른 선수의 소문은 게임에서 실제로 일어난 이적만 다룬다.
  function josa(word,pair){
    var p=pair.split('/'),w=String(word).replace(/\([^()]*\)$/,'').replace(/[)\]'"\s]+$/,''),c=w.charCodeAt(w.length-1),jong=0;
    if(c>=0xac00&&c<=0xd7a3)jong=(c-0xac00)%28;
    else if(/[0-9]$/.test(w))jong={0:21,1:8,3:16,6:1,7:8,8:8}[w.slice(-1)]||0;
    else if(/[lmnr]$/i.test(w))jong=/[lr]$/i.test(w)?8:16;
    if(p[0]==='으로')return jong&&jong!==8?p[0]:p[1];
    return jong?p[0]:p[1];
  }
  // {n} 값, {n:이/가} 값+조사. 값 안의 중괄호는 다시 풀지 않는다.
  function fill(text,v){
    return text.replace(/\{([a-zA-Z0-9]+)(?::([^}]+))?\}/g,function(all,k,pair){
      if(!Object.prototype.hasOwnProperty.call(v,k))return all;
      var s=String(v[k]);return pair?s+josa(s,pair):s;
    });
  }
  function n0(v){return typeof v==='number'&&Number.isFinite(v)?v:0;}
  function rate3(v){return Number.isFinite(v)?v.toFixed(3).replace(/^0/,''):'-';}
  function sideOf(role,row){
    if(role!=='TW')return role==='P'?'P':'B';
    return n0(row.pit&&row.pit.eraPlus)>n0(row.bat&&row.bat.wrcPlus)?'P':'B';
  }
  // 성적 요약. row는 시즌 기록 한 줄 또는 { bat, pit } 진행 중 합계
  function season(role,row,R){
    var side=sideOf(role,row),raw=row[side==='P'?'pit':'bat']||{},s=Object.assign({},raw,side==='P'?R.pitcherRates(raw):R.batterRates(raw)),plus=side==='P'?raw.eraPlus:raw.wrcPlus;
    var enough=side==='P'?n0(raw.outs)>=120:n0(raw.pa)>=150,tier='few';
    if(!Number.isFinite(plus))plus=side==='P'?(s.era?430/s.era:100):(n0(s.ops)-.74)*140+100;   // 시즌 중에는 간이 계산으로 흐름만 본다
    if(enough)tier=plus>=150?'great':plus>=115?'good':plus>=88||(side==='P'?s.era<3.5:s.avg>=.3)?'mid':'bad';
    var line=side==='P'?'평균자책점 '+(s.era==null?'-':s.era.toFixed(2))+', '+n0(raw.w)+'승 '+n0(raw.l)+'패'+(raw.sv>=5?' '+raw.sv+'세이브':raw.hld>=5?' '+raw.hld+'홀드':'')+', 탈삼진 '+n0(raw.so)+'개':
      '타율 '+rate3(s.avg)+', '+n0(raw.hr)+'홈런, '+n0(raw.rbi)+'타점, OPS '+rate3(s.ops);
    var short=side==='P'?'ERA '+(s.era==null?'-':s.era.toFixed(2))+' '+n0(raw.w)+'승'+(raw.sv>=5?' '+raw.sv+'세':raw.hld>=5?' '+raw.hld+'홀':''):rate3(s.avg)+' '+n0(raw.hr)+'홈런';
    var keys=side==='P'?['g','w','l','sv','hld','ip','so','era','whip']:['g','h','hr','rbi','sb','avg','obp','slg','ops'];
    return {side:side,tier:tier,games:n0(raw.g),line:line,short:short,plus:Math.round(plus),
      table:keys.filter(function(k){return s[k]!=null;}).map(function(k){return [R.label(k,side),R.format(k,s[k])];})};
  }
  var MARKS=[['bat','hr','홈런',[100,200,300,400,500,600]],['bat','h','안타',[500,1000,1500,2000,2500,3000]],['bat','sb','도루',[100,200,300,400]],
    ['pit','w','승',[50,100,150,200]],['pit','so','탈삼진',[500,1000,1500,2000]],['pit','sv','세이브',[100,200,300,400]],['pit','hld','홀드',[100,200,300]]];
  function sum(rows,a,k){return rows.reduce(function(n,r){return n+n0(r[a]&&r[a][k]);},0);}
  // 기사와 게시글이 함께 쓰는 사실 묶음
  function facts(o){
    var st=o.state,p=st.player,no=o.seasonNo,rows=st.records||[],at=function(n){return rows.find(function(r){return r.season===n;})||null;};
    var done=at(no),wrap=done||(o.latest?at(no-1):null),before=rows.filter(function(r){return wrap&&r.season<wrap.season;}),hist=(p.history||[]).filter(function(h){return h&&h.season<=no;});
    var how=hist.filter(function(h){return h.season===no;}).slice(-1)[0],prior=hist.filter(function(h){return h.season<no;}).slice(-1)[0],here=hist.slice(-1)[0];
    var f={name:p.name||'내 선수',role:p.role,no:no,year:o.year,done:!!done,wrap:wrap,last:at(no-1),how:how&&how.how,from:prior?o.teamName(prior.team):'',team:here?o.teamName(here.team):'',teamId:here&&here.team,league:here&&here.league,
      salary:done?done.salary:o.latest?p.salary:null,contract:!done&&o.latest?p.contract:null,marks:[]};
    f.lastPay=f.last&&f.last.salary;
    if(wrap){
      f.sum=season(p.role,wrap,o.records);f.wrapYear=o.year==null?null:o.year-(no-wrap.season);f.wrapTeam=wrap.teamLabel||o.teamName(wrap.team);
      f.titles=(wrap.titles||[]).map(function(t){return o.records.titleLabel(t);}).filter(Boolean);
      // '신인왕 · 아메리칸리그' → '신인왕(아메리칸리그)', 국내 상은 상 이름만
      f.honors=o.records.honorLabels(wrap).map(function(h){var i=h.lastIndexOf(' · ');return i<0?h:wrap.league?h.slice(0,i)+'('+h.slice(i+3)+')':h.slice(0,i);});
      MARKS.forEach(function(m){
        var a=sum(before,m[0],m[1]),b=a+n0(wrap[m[0]]&&wrap[m[0]][m[1]]),hit=m[3].filter(function(x){return a<x&&b>=x;}).pop();
        if(hit)f.marks.push({n:hit,label:m[2],total:b});
      });
    }
    if(f.last&&o.records)f.prev=season(p.role,f.last,o.records);
    if(o.live&&!done){f.live=season(p.role,o.live,o.records);if(f.live.games<10)f.live=null;}
    return f;
  }
  function dateText(year,month){return year==null?'':year+'년 '+month+'월';}
  function baseArticles(o){
    var f=facts(o),out=[],R=o.records,cap=function(y,no){return y==null?no+'번째 시즌':y+'시즌';},money=o.money;
    function rng(k){return o.rng([o.cid,'article',o.seasonNo,k].join('|'));}
    function add(id,section,pri,date,title,sub,paras,extra){out.push(Object.assign({id:id,section:section,priority:pri,date:date,title:title,sub:sub,paras:paras.filter(Boolean)},extra||{}));}
    var v={n:f.name,t:f.team,from:f.from};
    if(f.wrap){
      var s=f.sum,y=cap(f.wrapYear,f.wrap.season),d=dateText(f.wrapYear,11),w=Object.assign({},v,{wt:f.wrapTeam,y:y,line:s.line,rank:f.wrap.rank||0,g:s.games});
      var mvp=(f.wrap.honors||[]).some(function(h){return /^mvp:/.test(h);}),top=f.titles[0];
      var title=mvp?'{n}, '+y+' 최우수선수 선정':f.titles.length>1?'{n}, {top} 포함 '+f.titles.length+'관왕':top?'{n}, {top} 차지':
        s.tier==='great'?'{n}, {wt} '+(s.side==='P'?'마운드':'타선')+' 이끌었다… {short}':s.tier==='good'?'제 몫 해낸 {n}, {short:으로/로} 시즌 마감':s.tier==='mid'?'{n}, {short}… 무난했던 한 해':s.tier==='bad'?'{n}의 힘겨웠던 '+y+', {short}':'{n}, '+s.games+'경기 출전으로 시즌 마감';
      w.top=top||'';w.short=s.short;
      add('own-wrap-'+f.wrap.season,'내 선수',400,d,fill(title,w),fill(f.titles.length||f.honors.length?f.titles.concat(f.honors).slice(0,3).join(', '):'{wt} '+(w.rank?w.rank+'위':'')+' · {g}경기 출전',w),[
        fill('{wt} {n:이/가} {y}을 {line}'+(josa(s.line,'으로/로'))+' 마쳤다. 정규시즌 {g}경기에 나섰다.',w),
        f.titles.length?fill('{n:은/는} ',w)+f.titles.join(', ')+' 타이틀을 가져갔다.'+(f.honors.length?' 시상식에서는 '+f.honors.join(', ')+josa(f.honors[f.honors.length-1],'을/를')+' 받았다.':''):f.honors.length?'시즌 뒤 시상식에서 '+f.honors.join(', ')+josa(f.honors[f.honors.length-1],'을/를')+' 받았다.':'',
        f.wrap.champ?fill('소속팀은 정상에 올랐다. {n:은/는} 우승 반지를 손에 넣었다.',w):w.rank?fill('소속팀 {wt:은/는} 정규시즌 {rank}위로 일정을 끝냈다.',w):'',
        ''],{own:true,table:{title:y+' 기록',rows:s.table}});
      if(f.wrap.champ)add('own-champ-'+f.wrap.season,'내 선수',390,d,fill('{wt}, '+y+' 우승… {n}도 함께 웃었다',w),y+' 최종 우승',[fill('{wt:이/가} '+y+' 정상에 올랐다. 정규시즌 순위는 {rank}위였다.',w),fill('{n:은/는} 정규시즌 {g}경기에서 {line:을/를} 남겼다.',w),(function(){var ps=f.wrap.post||{},z=s.side==='P'?ps.pit:ps.bat;if(!z||!z.g)return '';return '가을야구 성적은 '+season(s.side,ps,R).line+'였다.';})()],{own:true});
      f.marks.slice(0,2).forEach(function(m,i){add('own-mark-'+f.wrap.season+'-'+i,'내 선수',380-i,d,fill('{n}, 프로 통산 '+m.n+m.label+' 돌파',w),'통산 '+m.total+m.label,[fill('{n:이/가} '+y+' 프로 통산 '+m.n+m.label+josa(m.label,'을/를')+' 넘어섰다. 시즌을 마친 시점의 통산 기록은 '+m.total+m.label+josa(m.label,'이다/다')+'.',w),fill('데뷔 '+f.wrap.season+'번째 시즌, '+f.wrap.age+'세에 세운 기록이다.',w)],{own:true});});
    }
    var winter=dateText(o.year==null?null:o.year-1,12),HOW={fa:'FA 계약',trade:'트레이드',return:'국내 복귀',abroad:'해외 진출',draft:'신인 입단'};
    var pay=n0(f.salary)>0?money(f.salary):'';
    if(HOW[f.how]&&f.team){
      var t={fa:'{n}, FA로 {t} 간다',trade:'{n}, 트레이드로 {t} 유니폼 입는다',return:'{n}, 국내로 돌아온다… 행선지는 {t}',abroad:'{n}, {t} 입단… 해외 무대 도전',draft:'신인 {n}, {t}에서 프로 첫발'}[f.how];
      if(f.how==='fa'&&f.from===f.team)t='{n}, {t}에 남는다… FA 계약 체결';
      add('own-move-news','내 선수',395,winter,fill(t,v),HOW[f.how]+(pay?' · 연봉 '+pay:''),[
        fill(f.how==='draft'?'{t:이/가} 신인 {n:과/와} 계약하고 선수단 등록을 마쳤다.':f.from&&f.from!==f.team?'{n:이/가} {from:을/를} 떠나 {t:으로/로} 옮긴다. 이동 방식은 '+HOW[f.how]+josa(HOW[f.how],'이다/다')+'.':'{n:이/가} {t:과/와} 계약했다.',v),
        pay?'이번 시즌 연봉은 '+pay+(josa(pay,'이다/다'))+'.'+(f.contract&&f.contract.years>1?' 계약 기간은 '+f.contract.years+'년이다.':''):'',
        f.prev&&f.how!=='draft'?fill('{n:은/는} 직전 시즌 '+f.prev.games+'경기에서 '+f.prev.line+josa(f.prev.line,'을/를')+' 기록했다.',v):'',
        ''],{own:true});
    }else if(pay&&n0(f.lastPay)>0&&f.salary!==f.lastPay){
      var up=f.salary>f.lastPay,pct=Math.round(Math.abs(f.salary/f.lastPay-1)*100);
      if(pct>=5)add('own-pay','내 선수',330,winter,fill('{n}, 연봉 '+pay+'에 도장… '+(up?pct+'% 인상':pct+'% 삭감'),v),'종전 '+money(f.lastPay),[fill('{n:이/가} {t:과/와} 새 시즌 연봉 '+pay+'에 합의했다. 종전 '+money(f.lastPay)+'에서 '+pct+'% '+(up?'올랐다.':'깎였다.'),v),f.prev?fill('{n:은/는} 직전 시즌 '+f.prev.games+'경기에서 '+f.prev.line+josa(f.prev.line,'을/를')+' 남겼다.',v):''],{own:true});
    }
    if(f.live){
      var L=o.live,rec=L.w!=null?L.w+'승 '+(L.d?L.d+'무 ':'')+L.l+'패':'';
      add('own-live','내 선수',410,o.year==null?'시즌 중':o.year+'시즌 진행 중',fill({great:'{n}, 멈출 줄 모르는 상승세… {short}',good:'{n}, 꾸준한 활약 이어 간다',mid:'{n}, {short}… 반등 계기 찾는다',bad:'{n} 부진 길어진다… {short}',few:'{n}, {g}경기 출전… 자리 잡기 도전'}[f.live.tier],Object.assign({short:f.live.short,g:f.live.games},v)),fill('{t}',v)+(L.rank?' 현재 '+L.rank+'위':''),[
        fill('{t} {n:이/가} 이번 시즌 '+f.live.games+'경기에서 '+f.live.line+josa(f.live.line,'을/를')+' 기록하고 있다.',v),
        f.prev&&f.prev.side===f.live.side?'지난 시즌 최종 성적은 '+f.prev.line+'였다.':'',rec?fill('{t:은/는} '+rec+(L.rank?'로 '+L.rank+'위에 올라 있다.':'를 기록 중이다.'),v):''],{own:true,table:{title:'이번 시즌 기록',rows:f.live.table}});
    }
    var ld=o.leaders;
    if(ld&&ld.items.length){
      var a=ld.items[0],ly=cap(ld.year,ld.season);
      add('leaders-'+ld.season,'리그',300,dateText(ld.year,10),a.name+', '+a.label+' '+a.text+josa(a.text,'으로/로')+' 1위… '+ly+' 개인 기록 결산',ld.league,[
        ly+' 정규시즌 개인 기록이 확정됐다. '+a.label+' 1위는 '+a.text+josa(a.text,'을/를')+' 기록한 '+a.name+'('+a.team+')'+josa(a.name,'이다/다')+'.',
        ld.items.slice(1).filter(function(x){return x.side==='B'&&x.side===a.side;}).map(function(x){return x.label+'에서는 '+x.name+'('+x.team+')'+josa(x.name,'이/가')+' '+x.text+josa(x.text,'으로/로')+' 가장 앞섰다.';}).join(' '),
        ld.items.filter(function(x){return x.side==='P';}).map(function(x){return x.label+' 1위는 '+x.name+'('+x.team+', '+x.text+')'+josa(x.name,'이다/다')+'.';}).join(' ')],
        {ids:ld.items.map(function(x){return x.ids||[];}).reduce(function(x,y){return x.concat(y);},[]),table:{title:'부문별 1위',rows:ld.items.map(function(x){return [x.label,x.name+' '+x.text];})}});
    }
    var moves=o.notices.filter(function(n){return n.category==='move';}),star=function(n){return o.follow&&o.follow(n.playerId);};
    var src=dateText(o.year==null?null:o.year-1,12);
    moves.slice().sort(function(a,b){return star(b)-star(a)||b.priority-a.priority;}).slice(0,3).forEach(function(n,i){
      var from=n.teamIds.length>1?o.teamName(n.teamIds[0]):'',to=o.teamName(n.teamIds[n.teamIds.length-1]),x={n:n.playerName,from:from,to:to,d:n.body||'선수'};if(!to||!n.playerName)return;
      add('move-'+n.id,'이적',280-i,src,fill(from?rng('mv'+i).pick(['{n}, {to:으로/로} 이적','{to}, {from} 출신 {n} 영입','{n}, {from} 떠나 {to} 간다']):'{to}, {n} 영입',x),n.label+(n.body?' · '+n.body:''),[
        fill(from?'{n:이/가} {from:을/를} 떠나 {to:으로/로} 옮긴다.':'{to:이/가} {n:과/와} 계약했다.',x)+(n.body?(/^투수/.test(n.body)?' 보직은 ':' 포지션은 ')+n.body.replace(/^(야수|투수) · /,'')+josa(n.body,'이다/다')+'.':''),
        (function(){var also=moves.filter(function(m){return m!==n&&m.playerName&&m.teamIds[m.teamIds.length-1]===n.teamIds[n.teamIds.length-1];}).slice(0,3).map(function(m){return m.playerName;});return also.length?fill('{to:은/는} 이번 비시즌에 ',x)+also.join(', ')+josa(also[also.length-1],'도/도')+' 데려왔다.':'';})()],{ids:[n.playerId]});
    });
    function group(label,test,id,title,lead,pri,month){
      var xs=o.notices.filter(test);if(!xs.length)return;var h=xs[0];
      add(id,label,pri,dateText(o.year==null?null:o.year-1,month),fill(title,{n:h.playerName||h.title,c:xs.length-1}).replace(/ 외 0명/,''),lead+' '+xs.length+'명',[
        lead+' 명단에 '+xs.length+'명이 올랐다. '+xs.slice(0,8).map(function(n){return n.playerName+'('+o.teamName(n.teamIds[n.teamIds.length-1])+')';}).join(', ')+(xs.length>8?' 등이다.':josa(xs[Math.min(7,xs.length-1)].playerName,'이다/다')+'.')],{ids:xs.map(function(n){return n.playerId;})});
    }
    group('리그',function(n){return n.label==='은퇴'&&n.playerName;},'retire','{n} 외 {c}명, 현역 생활 마감','은퇴 선수',270,11);
    group('지명',function(n){return n.category==='draft'&&n.playerName;},'draft','신인 지명 완료… {n} 외 {c}명 새 식구','신인 지명',260,9);
    return out.sort(function(a,b){return b.priority-a.priority||a.id.localeCompare(b.id);});
  }

  // ---- 커뮤니티 ---- 게시판 네 곳은 게임 속 가상 게시판이다. 국내 커뮤니티의 글 형식(짧은 글, 말머리, 익명 번호, 한 줄 제목)만 참고했다.
  var BOARDS={sns:'한줄톡',forum:'야구포럼',fan:'응원방',gall:'야구갤',fm:'스포츠톡'};
  var NICKS={sns:['직관일기','외야석주민','야구보는고양이','볼배합연구소','퇴근후야구','연장전전문','3루응원단','비오면취소'],forum:['풀카운트','백투백','초구스윙','불펜포비아','희생번트','도루저지율','만루홈런','벤치클리어'],
    fan:['무명의 팬'],gall:['ㅇㅇ','야붕이','갤러','벤치멤버']};
  // 댓글: 게시판 말투 × 분위기
  var SAY={
    sns:{up:['이 선수 진짜 잘한다','올해 직관 가면 이 선수만 봄','유니폼 마킹 정했다','기록 보고 두 번 확인함','{t} 팬들 부럽다'],down:['조금만 더 기다려 보자','기록이 아쉬워서 걱정','쉬게 해 줘야 하는 거 아닌가','내년엔 달라지겠지','응원은 계속함'],meh:['딱 이 정도가 평균 아닌가','무난무난','이 페이스면 나쁘지 않음','더 보여 줄 게 있을 듯'],
      rumor:['출처 있어?','이런 거 믿었다가 여러 번 당함','진짜면 난리 나겠다','구단 발표 나올 때까지 안 믿음'],off:['이 얘기만 계속 보게 되네','새 유니폼 사진 기다리는 중','~잘 가고 잘 지내자','발표 뜨자마자 알림 폭탄'],sign:['도장 찍었구나','이제 야구만 하면 된다','금액 보고 고개 끄덕임','올해도 잘 부탁해'],hit:['결국 옮겼네','이적 결과가 나왔구나','새 팀에서 잘했으면'],miss:['역시 소문은 소문','그때 믿은 사람 나야']},
    forum:{up:['이 정도면 리그에서 손꼽히는 수준이죠','세부 지표 봐도 거품이 아님','연봉값 하고도 남습니다','기복이 적은 게 마음에 듭니다','꾸준한 게 제일 무섭다','{s:이면/면} 말 다 했지'],down:['지금 기록만 보면 반등 여부는 더 봐야겠네요','타격폼이든 투구폼이든 손볼 때가 된 듯','표본 더 봐야 하지만 지금은 별로네요','2군에서 조정하고 오는 게 낫지 않나','그래도 대안이 없잖음'],meh:['평균은 하는데 확 치고 나가는 맛이 없음','이 정도 선수도 막상 없으면 아쉽습니다','한 단계만 올라가면 되는데','연봉 생각하면 딱 맞는 듯'],
      rumor:['원문 링크 없으면 거르세요','조건만 보면 말은 되는데','~{t}에서 놔줄 리가 없음','~보상 선수까지 계산하면 안 맞음','작년에도 똑같은 글 봤습니다'],off:['드디어 떴네','{t} 입장에서는 필요한 포지션 채웠네요','조건 괜찮게 했다','이러면 라인업 다시 짜야겠네','~떠난 팀 팬인데 가서 잘했으면'],sign:['구단이랑 선수 둘 다 납득할 금액 같습니다','빨리 끝내서 다행이네요','옵션 내용도 궁금합니다','이제 성적으로 증명할 차례'],hit:['이적 결과가 나왔네요.','새 팀에서의 기용이 궁금합니다.','두 팀 라인업이 달라지겠네요.'],miss:['틀렸으면 글은 남겨 두세요','당시엔 그럴듯했음']},
    fan:{up:['우리 {n} 너무 잘해ㅠㅠ','오늘도 {n} 보고 힘냄','진짜 복덩이야','야구 잘하는 게 제일 멋있다','하 다치지만 마라','{n} 응원가 하루 종일 부름'],down:['나는 믿어 기다릴 수 있음','올해 좀 아쉽지만 응원해ㅠㅠ','다음 경기 기대할래','한 번만 터지면 될 것 같은데','아프면 쉬어 제발'],meh:['잔잔하게 잘하고 있음','난 이런 선수도 좋더라','후반기에 더 좋아질 듯','조용히 응원 중'],
      rumor:['아 이런 글 심장에 안 좋아','확실한 거 아니면 안 볼래','제발 남아 줘ㅠㅠ','오피셜 뜰 때까지 없는 일임'],off:['환영해!!','~가서도 아프지 말고','새 응원가 빨리 듣고 싶다','새 유니폼도 잘 어울리길','첫 경기 직관 갈래'],sign:['계약했다!! 고생했어','올해도 같이 가자','캠프 사진 빨리 보고 싶다','든든하다'],hit:['헐 진짜 옮겼어','새 팀에서도 잘하길'],miss:['아니라서 다행이다','휴 놀랐잖아']},
    gall:{up:['ㄹㅇ 잘하긴 함','까던 애들 어디 갔냐','이건 인정','{s} ㄷㄷ','국대 가자','이대로 꾸준하게 해주면 좋겠다'],down:['숨 막힌다 진짜','언제까지 봐줘야 되냐','다음 경기부터 뭐가 바뀌는지 보자','거품 빠지는 중','그래도 쟤 빼면 누구 쓰냐','내년에도 이러면 답 없음'],meh:['그냥 그럼','잘하는 날엔 잘함','딱 중간','뭐라 할 정도는 아님 ㅋㅋ'],
      rumor:['응 안 믿어','가정이니까 더 지켜봐야지','근데 진짜면 대박','이적이 확정된건 아니지','오피셜 나오기 전까진 모름'],off:['ㅊㅋㅊㅋ','떴다 떴어','단장 일하네','~보낸 팀은 뭐 하냐 ㅋㅋ','~가서 잘해라','즉전감이냐?'],sign:['연봉 올랐네 다음 시즌 잘하자','밥값 해라','다음 시즌 기대도 높아지겠네','도장 찍었으면 됐다'],hit:['결국 이적했네','다음시즌 어떻게 쓰려나','이적은 확정이구나'],miss:['결국 이적 안했네','다른 팀으로 갈 가능성도 있나']}
  };
  // [게시판, 제목, 본문]
  var POSTS={
    ownMove:[['sns','{n} {t} 오피셜 떴다','알림 보고 잠 깼다. {from} 유니폼 더는 못 본다니 이상함.'],['forum','[오피셜] {n}, {t} 이적 확정','{how} 형식입니다. 연봉은 {pay}. 직전 시즌은 {s}였습니다.\n라인업 어떻게 바뀔지 의견 부탁합니다.'],['fan','{t}) {n} 온다!!!!','드디어 오피셜 떴어ㅠㅠ 등번호 뭐 달지 궁금해.'],['gall','{n} {t} 확정 ㅋㅋㅋ','{from} 애들 지금 표정 궁금하다']],
    ownStay:[['forum','[오피셜] {n} FA 잔류','{t:과/와} 계약했습니다. 연봉은 {pay}입니다.'],['fan','{t}) {n} 남는대ㅠㅠㅠ','오피셜 봤어? 나 진짜 울 뻔했잖아.'],['gall','{n} 잔류 떴다','결국 남기로 했네 ㅋㅋ']],
    ownDraft:[['forum','[오피셜] {t} 신인 {n} 입단','계약 마쳤고 연봉은 {pay}입니다. 고교 때 보신 분들 평가 궁금합니다.'],['fan','{t}) 신인 {n} 환영해','애기 왔다ㅠㅠ 천천히 커도 되니까 아프지만 마.'],['gall','{t} 신인 {n} 어떰?','고교야구 보는 놈들 와서 설명 좀']],
    ownPay:[['forum','[오피셜] {n} 연봉 {pay} 계약','종전 {old}에서 {pct}% {dir}. 직전 시즌 성적은 {s}.'],['sns','{n} 연봉 {pay} 계약 완료','작년 성적 생각하면 {feel}'],['gall','{n} 연봉 {pay} 떴다','종전 {old}. {feel}']],
    honor:[['sns','{n} {aw} 축하합니다','수상 기록 보고 소리 질렀다.'],['forum','[오피셜] {n}, {aw}','{y} 성적 {s}. 받을 만했다고 봅니다.'],['fan','{t}) {n} {aw}!!!','수상 기록 보니 기쁘다ㅠㅠ'],['gall','{n} {aw} 이견 있냐','없으면 개념글']],
    champ:[['fan','{t}) 우리 우승했다ㅠㅠㅠ','{n} 우승 기록을 보니 나도 기쁘다. 내년에도 가자.'],['gall','{t} 우승 ㅋㅋㅋㅋ','{n} 반지 하나 추가요'],['sns','{t} 우승!!!!','이 맛에 야구 본다.']],
    move:[['forum','[오피셜] {p}, {to} 이적','{fromtext}{d}입니다. 자리 경쟁이 어떻게 될까요?'],['sns','{p} {to} 간다','{to} 이번 겨울에 바쁘네.'],['gall','{p} {to} 오피셜','{to} 전력 어떻게 되는 거임?'],['fan','{to}) {p} 환영합니다','우리 팀 와서 좋은 기억만 만들자.']],
    rumorMine:[['sns','{n} {d} 가면 어때?','{d} 가면 라인업 어떻게 되려나. 어디까지나 내 상상임.'],['forum','{n:이/가} {d}에 간다고 가정하면','{d}에서 뛰는 모습을 가정해 봤습니다.\n직전 시즌 {s:이면/면} 관심 가질 만하긴 합니다.'],['gall','{n} {d} 가면 어떨거같냐','만약 간다면 어떻게 될까. 내 생각임.'],['fan','{t}) {n} 다른 팀 가면 어떡하지','만약 {d} 가는 날이 오면 너무 아쉬울 듯ㅠㅠ']],
    rumorAbroad:[['forum','[찌라시] {n}, 해외 진출 가능할까','해외 진출을 가정하면 어느 리그가 어울릴까요?'],['sns','{n} 해외 도전한다고 가정하면','어느 팀에서 뛰는 게 어울릴까'],['gall','{n} 해외 나간다 vs 남는다','난 간다에 한 표']],
    rumorTrue:[['forum','{n}, {t}행 다시 돌아보면','이적 결과를 보니 그쪽이 필요했던 자리 같네요.'],['gall','{n} {t} 이적 다시 봐도 신기함','옮긴다더니 정말 갔네'],['sns','{n} 결국 {t} 유니폼 입네','결국 그 팀에서 뛰게 됐네']],
    rumorOther:[['forum','{p}, {to:으로/로} 옮긴 일','새 팀에서 기용하는 모습을 보고 싶네요.'],['gall','{p} {to} 간 거 어떰','옮긴 팀에서 잘할지 궁금함'],['sns','{p} {to} 가는 거 신기하지 않냐','이적했다니 다음 시즌 궁금해']],
    great:[['forum','[평가] {n} {y} 성적 정리','{line}.\n리그 평균보다 확실히 위에 있는 선수입니다. 이 성적을 몇 년 더 이어 가느냐가 관건이겠네요.'],['gall','{n} 이제 리그 톱 아니냐','{s} 찍었는데 반박 받는다'],['sns','{n} {s}','숫자만 봐도 배부르다.'],['fan','{t}) {n} 진짜 자랑스러워','{s:이/가} 말이 돼? 우리 팀에 있어 줘서 고마워.']],
    good:[['forum','[평가] {n} 정도면 믿고 쓰는 선수 아닌가요','{line}. 눈에 확 띄지는 않아도 빠지면 바로 티 나는 유형이라고 봅니다.'],['gall','{n} 은근 잘함','{s:이면/면} 어느 팀 가도 주전이지'],['fan','{t}) {n} 올해 칭찬 좀 해 주자','{s}. 묵묵히 제 할 일 다 했어.']],
    mid:[['forum','[평가] {n}, 기대치에 비하면 어떤가요','{line}. 나쁘지는 않은데 한 단계 더 올라갈 줄 알았습니다.'],['gall','{n} 평가 갈리네','{s} 난 그냥 평범하다고 봄'],['sns','{n} 응원하는데 올해는 좀 아쉽다','{s}. 내년엔 다를 거라 믿음.']],
    bad:[['forum','[평가] {n} 부진 원인이 뭘까요','{line}. 다음 시즌에는 반등할 수 있을지 궁금합니다.'],['gall','{n} 계속 써야 되냐','{s} 이거 맞음?'],['fan','{t}) {n} 힘내','기록만으로 단정 말고 여기서라도 응원하자. 다시 잘할 거야.']],
    few:[['forum','[평가] {n} 기회를 더 줘야 할까요','{g}경기 {s}. 이걸로 판단하기엔 표본이 작습니다.'],['fan','{t}) {n} 더 보고 싶다','{g}경기는 너무 적잖아ㅠㅠ'],['gall','{n} 왜 안 씀?','감독 생각이 궁금하네']],
    payHigh:[['gall','{n} 연봉 {pay} 맞냐','직전 시즌 {s:인데/인데} 계산기 두드려 봐라'],['forum','[평가] {n} 연봉 {pay}, 적정한가요','직전 시즌 {line}. 이름값이 많이 들어간 금액으로 보입니다.']],
    payLow:[['gall','{n} 연봉 {pay} 실화냐 ㅋㅋ','{s} 찍은 선수를 저 값에 쓰네. 단장 절해라'],['forum','[평가] 리그에서 제일 남는 장사, {n}','직전 시즌 {line}. 연봉은 {pay}입니다. 구단이 웃고 있을 듯합니다.']],
    vet:[['forum','[평가] {age}세 {n}, 언제까지 볼 수 있을까','프로 {yrs}번째 시즌입니다. 통산 {career}. 이 나이에 이만큼 뛰는 선수는 많지 않습니다.'],['fan','{t}) {n} 오래오래 뛰어 줘','벌써 {yrs}년 차래. 통산 {career}까지 왔어ㅠㅠ'],['gall','{n} 은퇴하면 영구 결번 줘야 됨?','통산 {career}. 투표 ㄱㄱ']],
    watch:[['forum','[평가] {ly} {p} 어떻게 보셨나요','{to} {p}, {line}. 다른 팀 팬들 의견도 궁금합니다.'],['fan','{to}) {p} 한 해 기록 모아 봤어','{tx}. 내년에도 건강하게만 뛰자.'],['sns','{p} {ly} {tx}','기록표에서 눈길 가는 선수.']],
    lead:[['forum','[평가] {ly} {lb} 1위 {p}','{to} {p}, {tx}로 {lb} 1위 했습니다. 기록 보고 놀랐네요.'],['gall','{p} {lb} {tx} ㄷㄷ','{ly} 1위 인정한다'],['sns','{p} {lb} 1위','{tx}. 다른 팀 선수지만 박수.']]
  };
  function baseCommunity(o){
    var f=facts(o),out=[],teams=o.clubs.filter(function(c){return c.id!==f.teamId;});
    var next=(o.state.player.history||[]).filter(function(h){return h&&h.season===f.no+1;})[0],settled=!o.latest;
    // 게시판에서는 구단을 줄여 부른다(두산 베어스 → 두산). 해외 구단은 도시 이름이 겹쳐 그대로 둔다.
    var told=new Set(),home={};o.clubs.forEach(function(c){home[c.name]=String(c.name).startsWith('테스트 ')?String(c.name).slice(4):String(c.name).split(' ')[0];});
    function nickTeam(t){return Object.prototype.hasOwnProperty.call(home,t)?home[t]:t;}
    var base={n:f.name,t:f.team||'우리 팀',from:f.from||'전 소속팀'};
    function add(id,type,kind,mood,v,extra){
      var r=o.rng([o.cid,'post',f.no,id].join('|')),fresh=POSTS[kind].filter(function(x){return !told.has(x);}),tpl=r.pick(fresh.length?fresh:POSTS[kind]),b=tpl[0],vals=Object.assign({},base,v),used=new Set(),names=new Set(),post;
      told.add(tpl);
      ['t','from','to','d'].forEach(function(k){if(vals[k])vals[k]=nickTeam(vals[k]);});
      post=Object.assign({id:id,type:type,board:b,boardName:BOARDS[b],
        author:nick(b,r,1),title:fill(tpl[1],vals),body:fill(tpl[2],vals),feedTopic:({ownMove:'ownMove',ownStay:'ownMove',ownDraft:'ownDraft',ownPay:'ownContract',payHigh:'ownContract',payLow:'ownContract',honor:'honor',champ:'champion',great:'ownSeason',good:'ownSeason',mid:'ownSeason',bad:'ownSeason',few:'ownSeason',vet:'milestone',move:'transfer',lead:'leader',watch:'record'})[kind]||kind,feedSubject:vals.n||vals.p,comments:[]},extra||{});
      post.stance=({up:'celebrate',down:'concern',off:'support',sign:'analysis',rumor:'question',meh:'analysis'})[mood[0]]||inferStance(post.title+' '+post.body);var main=SAY[b][mood[0]],side=SAY[b][mood[1]||mood[0]],c=r.int(3,6);
      if(kind==='rumorTrue'||kind==='rumorOther'){post.stance='analysis';main=b==='forum'?['옮긴 건 확정이고 이후 기용만 보면 되겠네요.','두 팀 라인업 변화가 궁금합니다.','기존 팀이 빈자리를 어떻게 메울지가 중요하겠죠.']:['ㅇㅇ 옮겼더라','이제 새팀 라인업 어케될지 궁금','가서 잘해라','유니폼 바뀌면 실감나겠네'];side=main;}
      if(kind==='champ'||kind==='honor'){post.stance='celebrate';main=MOOD_GENERIC.celebrate[b]||main;side=main;}

      for(var i=0;i<c;i++){
        var pool=(r.chance(.72)?main:side).filter(function(x){return !used.has(x);});if(!pool.length)break;
        var line=r.pick(pool);if(line.indexOf('{s')>=0&&!vals.s)continue;used.add(line);
        if(line[0]==='~'){if(vals.nofrom)continue;line=line.slice(1);}
        for(var who=nick(b,r,i+2),z=0;z<6&&names.has(who);z++)who=nick(b,r,i+2);
        names.add(who);
        var replying=post.comments.length>0&&r.chance(.22),previous=replying?post.comments[post.comments.length-1]:null;post.comments.push({author:who,text:previous?(post.stance==='celebrate'?r.pick(MOOD_GENERIC.celebrate[b]):parentReply(previous,b,r)):fill(line,vals),up:r.int(0,b==='fan'?0:90),reply:replying});
      }
      if(post.verdict==='hit'||post.verdict==='miss')post.comments.push({author:nick(b,r,post.comments.length+2),text:r.pick(SAY[b][post.verdict]),up:r.int(3,60),late:true});
      post.comments=post.comments.map(function(c){return r.chance(b==='gall'?.19:b==='forum'?.055:.12)?Object.assign({},c,{text:'',sticker:sticker(r),reaction:'sticker'}):c;});post.views=r.int(900,48000);post.up=b==='fan'?0:r.int(8,Math.max(20,Math.round(post.views/60)));out.push(post);
    }
    function nick(b,r,i){
      if(b==='fan')return i===1?'무명의 팬':(i-1)+'. 무명의 팬';
      var x=r.pick(NICKS[b]);return b==='gall'&&x==='ㅇㅇ'?'ㅇㅇ':x;
    }
    var how={fa:'FA',trade:'트레이드',return:'국내 복귀',abroad:'해외 진출'}[f.how],pay=n0(f.salary)>0?o.money(f.salary):'비공개',ps=f.prev?f.prev.short:'첫 시즌';
    var moved=how&&f.team&&f.from!==f.team;
    if(moved)add('own-move','official','ownMove',['off','up'],{how:how,pay:pay,s:ps},{own:true});
    else if(how&&f.team)add('own-stay','official','ownStay',['sign','up'],{pay:pay},{own:true});
    else if(f.how==='draft'&&f.team)add('own-draft','official','ownDraft',['off','meh'],{pay:pay,nofrom:true},{own:true});
    else if(n0(f.salary)>0&&n0(f.lastPay)>0){
      var pct=Math.round(Math.abs(f.salary/f.lastPay-1)*100),up=f.salary>f.lastPay;
      if(pct>=5)add('own-pay','official','ownPay',['sign'],{pay:pay,old:o.money(f.lastPay),pct:pct,dir:up?'인상':'삭감',s:ps,feel:up?'오를 만했지':'좀 짠데'},{own:true});
    }
    if(f.wrap){
      var y=f.wrapYear==null?'지난 시즌':f.wrapYear+'시즌',aw=f.titles.concat(f.honors)[0];
      if(aw)add('own-honor','official','honor',['up'],{aw:aw.replace(/ · .*$/,''),y:y,s:f.sum.short,t:f.wrapTeam},{own:true});
      if(f.wrap.champ)add('own-champ','official','champ',['up'],{t:f.wrapTeam},{own:true});
    }
    // 찌라시: 내 선수 소문은 세이브 정보만으로 정한 가짜일 수도 있다. 다음 시즌이 되면 맞았는지 표시한다.
    if(moved)add('rumor-true','rumor','rumorTrue',['rumor'],{},{own:true,verdict:'hit'});
    var rr=o.rng([o.cid,'rumor',f.no].join('|')),target=teams.length?rr.pick(teams):null,strong=f.prev&&(f.prev.tier==='great'||f.prev.tier==='good');
    if(target&&f.no>1)add('rumor-team','rumor','rumorMine',['rumor'],{d:target.name,s:ps},{own:true,verdict:!settled?'open':next&&next.team===target.id?'hit':'miss'});
    if(strong&&!f.league)add('rumor-abroad','rumor','rumorAbroad',['rumor','up'],{},{own:true,verdict:!settled?'open':next&&next.how==='abroad'?'hit':'miss'});
    var star=function(n){return o.follow&&o.follow(n.playerId);},moves=o.notices.filter(function(n){return n.category==='move'&&n.playerName&&n.teamIds.length&&o.teamName(n.teamIds[n.teamIds.length-1]);}).sort(function(a,b){return star(b)-star(a)||b.priority-a.priority;});
    moves.slice(0,4).forEach(function(n,i){
      var fr=n.teamIds.length>1?o.teamName(n.teamIds[0]):'',v={p:n.playerName,to:o.teamName(n.teamIds[n.teamIds.length-1]),fromtext:fr?nickTeam(fr)+' 출신 ':'',d:n.body?n.body.split(' · ').pop():'선수'};
      v.t=v.to;v.n=n.playerName;v.nofrom=!fr;
      add('move-'+n.id,'official','move',['off'],v,{ids:[n.playerId]});
      if(i<2)add('rumor-'+n.id,'rumor','rumorOther',['rumor'],Object.assign({},v,{t:fr||v.to}),{ids:[n.playerId],verdict:'hit'});
    });
    // 선수 평가: 내 선수 위주
    var now=f.live||f.sum;
    if(now){
      var mood={great:['up','meh'],good:['up','meh'],mid:['meh','up'],bad:['down','meh'],few:['meh','up']}[now.tier],ny=f.live?(o.year==null?'올 시즌':o.year+'시즌'):f.wrapYear==null?'지난 시즌':f.wrapYear+'시즌';
      var val={s:now.short,line:now.line,y:ny,g:now.games,t:f.live?base.t:f.wrapTeam};
      add('rate-a-'+(f.live?'live':'wrap'),'review',now.tier,mood,val,{own:true});
      add('rate-b-'+(f.live?'live':'wrap'),'review',now.tier,mood,val,{own:true});
      if(f.live&&f.sum)add('rate-last','review',f.sum.tier,{great:['up'],good:['up','meh'],mid:['meh'],bad:['down','up'],few:['meh']}[f.sum.tier],{s:f.sum.short,line:f.sum.line,y:f.wrapYear==null?'지난 시즌':f.wrapYear+'시즌',g:f.sum.games,t:f.wrapTeam},{own:true});
    }
    if(f.prev&&n0(f.salary)>0&&f.prev.tier!=='few'){
      if(f.salary>=50000&&(f.prev.tier==='mid'||f.prev.tier==='bad'))add('pay-high','review','payHigh',['down','meh'],{pay:pay,s:ps,line:f.prev.line},{own:true});
      if(f.salary<=30000&&strong)add('pay-low','review','payLow',['up'],{pay:pay,s:ps,line:f.prev.line},{own:true});
    }
    var rows=(o.state.records||[]).filter(function(r){return r.season<=f.no;});
    if(rows.length>=8){
      var a=rows[rows.length-1],pit=f.role==='P',sv=sum(rows,'pit','sv');
      add('vet','review','vet',['up','meh'],{age:n0(a.age)+(a.season<f.no?f.no-a.season:0),yrs:f.no,career:pit?sum(rows,'pit','w')+'승'+(sv>=30?' '+sv+'세이브':'')+' '+sum(rows,'pit','so')+'탈삼진':sum(rows,'bat','h')+'안타 '+sum(rows,'bat','hr')+'홈런'},{own:true});
    }
    var ld=o.leaders;
    if(ld)ld.items.filter(function(x){return !x.me;}).slice(0,2).forEach(function(x,i){add('lead-'+x.key,'review','lead',['up'],{p:x.name,to:x.team,t:x.team,n:x.name,lb:x.label,tx:x.text,s:x.text,ly:ld.year==null?'지난 시즌':ld.year+'시즌'},{ids:x.ids||[]});});
    (o.watch||[]).slice(0,3).forEach(function(x,i){
      add('watch-'+x.id,'review','watch',x.plus>=115?['up']:['meh','up'],{p:x.name,to:x.team,t:x.team,n:x.name,tx:x.short,s:x.short,line:x.line,ly:x.year==null?'지난 시즌':x.year+'시즌'},{ids:x.ids});
    });
    // 한 종류가 몰리지 않게 섞되, 내 선수 글과 관심 선수 글을 앞쪽에 둔다
    var mix=o.rng([o.cid,'order',f.no].join('|'));
    out.forEach(function(x){x.star=!!(o.follow&&(x.ids||[]).some(o.follow));x.order=mix.next()+(x.own||x.star?0:.55);});
    return out.sort(function(a,b){return a.order-b.order;});
  }
  // The edition is composed only from saved game facts. Editorial angles never assert an
  // injury, statement, real-world event, rumor source, or precise outcome not in the record.
  var TOPICS={
    transfer:['이적 분석','이적 후 보직 경쟁은 어떻게 달라질까?','전 소속팀과 새 소속팀 모두에 필요한 점은?','이적 결과와 다음 시즌 기여는 분리해 볼 필요가 있다.','새 소속팀에서 기회가 늘어날지는 경기 기록으로 확인할 수 있다.'],
    foreign:['외국인 계약','외국인 구성에서 어느 역할을 맡을까?','남은 등록 자리와 보직의 조화가 관건이다.','계약 사실만으로 성적을 단정하기 어렵다.','같은 보직의 다른 선수들과 출전 기록을 비교해 볼 만하다.'],
    asia:['아시아쿼터','쿼터 구성이 선수단 운영에 어떤 선택지를 줄까?','등록 자원과 실제 경기 기여를 나눠 보는 것이 중요하다.','보직 경쟁 결과는 아직 확정되지 않았다.','후속 선수단 구성을 지켜볼 만하다.'],
    release:['계약 종료','선수단의 빈자리를 어떤 방식으로 채울까?','기록에 없는 계약 종료 사유는 추측하지 않는 편이 낫다.','다음 등록 명단에서 대체 선수 여부를 확인할 수 있다.','계약 종료 전후의 팀 구성을 나누어 볼 만하다.'],
    retire:['은퇴','한 선수의 마지막 시즌을 어떻게 기억할까?','통산 기록이 있다면 정규와 포스트시즌을 구분해 보자.','선수단 세대교체에 어떤 영향을 줄지 궁금하다.','은퇴 후 거취는 저장된 기록에 없으므로 단정하지 않는다.'],
    draft:['신인 지명','즉시전력과 장기 육성 중 어느 쪽에 가까울까?','지명 순위와 첫해 성적은 같지 않다는 점을 기억할 만하다.','등록 이후 출전 기회가 관건이다.','포지션별 기존 전력과 비교해 육성 방향을 생각해 보자.'],
    promotion:['1군 승격','승격 뒤 첫 출전 기회가 어떻게 주어질까?','1군 등록 자체와 기록상의 활약은 구별해야 한다.','수비 포지션 및 보직 경쟁이 관찰 포인트다.','첫 경기보다 여러 경기의 기록을 함께 보는 편이 좋다.'],
    club:['리그 구단 구성','참가 구단 변화를 반영하면 일정 해석이 어떻게 달라질까?','시즌마다 구단 수와 구성의 차이를 고려해야 한다.','과거 시즌과 순위를 직접 비교할 때 참가 범위를 먼저 확인하자.','후속 시즌 명단도 별도로 확인할 만하다.'],
    pitcher:['투수 명단','구종이나 구위 외에 보직 적합성은 어떻게 판단할까?','선발과 구원에서 요구되는 역할은 서로 다르다.','게임 설정 능력과 시즌 실제 성적은 같지 않다.','투구 이닝, 볼넷, 탈삼진 등 결과가 쌓이면 평가를 보완할 수 있다.'],
    hitter:['야수 명단','타격 능력과 수비 포지션의 조합을 어떻게 볼까?','라인업에서 어떤 타순이나 역할이 어울릴지 토론할 만하다.','게임 내 능력치만으로 시즌 기록을 예상하면 오차가 생길 수 있다.','출루와 장타, 수비 보직을 각각 확인해 보자.'],
    prospect:['육성 명단','첫해 기대보다 장기적인 경험 축적이 중요할까?','현재 육성 명단과 1군 등판 여부는 구분해야 한다.','강점 하나를 다듬을지 여러 약점을 보완할지 궁금하다.','승격 기록이 생기면 그때 평가를 갱신하는 편이 좋다.'],
    depth:['선수단 뎁스','등록 인원과 실제 포지션별 대체 자원은 다를 수 있다.','투수와 야수 배분을 보직 경쟁 관점에서 살펴볼 만하다.','특정 포지션이 부족하다는 판단에는 명단과 실제 기용을 함께 봐야 한다.','다음 이적과 승격으로 구성이 바뀔지 지켜보자.'],
    standings:['순위표','승패와 승률을 함께 보면 팀의 위치를 더 정확히 이해할 수 있다.','시즌 중 순위는 남은 일정에 따라 달라질 수 있다.','경기 수 차이를 고려하지 않은 단순 순위 비교는 주의할 만하다.','정규시즌 순위와 포스트시즌 결과는 서로 다르다.'],
    leader:['개인 타이틀','부문별 1위가 다른 지표에서도 우위인지 확인할 만하다.','이 기록의 가치와 팀 성적은 별도로 해석할 필요가 있다.','규정타석·이닝 조건이 지표 비교에 어떤 영향을 주는지 보자.','부문별 기록을 한 지표로 통합하지 말고 나누어 평가해 보자.'],
    statPitch:['투구 기록','평균자책점과 승패의 차이를 어떻게 평가할까?','이닝과 탈삼진의 관계를 함께 볼 만하다.','선발·구원 등 보직에 따라 같은 기록의 의미도 달라진다.','시즌 종료 전에는 현재 기록을 최종 성적으로 보지 않도록 하자.'],
    statBat:['타격 기록','타율과 OPS 중 어느 지표를 더 중요하게 볼까?','장타와 출루의 조합이 타선의 역할을 보여 줄 수 있다.','타점과 득점은 팀의 타선 구성에도 영향을 받는다.','규정타석과 경기 수에 따라 평가가 달라질 수 있다.'],
    ownSeason:['내 선수 시즌 결산','이번 시즌과 앞선 시즌에서 달라진 기록은 무엇일까?','팀 성적과 개인 성적을 구분해 볼 만하다.','다음 시즌에는 어떤 부분을 먼저 보완할까?','통산 기록과 한 시즌 기록을 나누어 바라보자.'],
    ownLive:['내 선수 시즌 중간 점검','현재 기록을 최종 성적처럼 보지 않는 것이 중요하다.','남은 경기에서 출전 기회가 늘어나면 어떤 지표가 달라질까?','직전 시즌과 비교할 때 아직 경기 수 차이가 있는지 살펴보자.','상승세와 일시적인 기복을 구분하려면 더 많은 경기가 필요하다.'],
    ownContract:['계약·연봉','연봉과 직전 성적을 함께 보자.','계약 기간이 저장된 경우에만 장기 약속을 판단할 수 있다.','연봉과 성적 기대를 동일한 기준으로 볼 필요가 있다.','향후 계약 여부나 보상 대상은 아직 확인되지 않았다.'],
    honor:['시즌 시상','후보 평가 기준과 실제 수상 기록을 구분해 보자.','개인 타이틀과 팀 성적을 묶어 평가하지 않는 것도 한 방법이다.','다음 시즌에도 같은 지표가 유지될지는 미지수다.','수상 기준이 다른 리그의 상은 직접 비교하기 어렵다.'],
    champion:['우승 결산','정규시즌 순위와 우승 결과가 같은 의미는 아니다.','포스트시즌 성적이 있다면 정규 기록과 나누어 살펴보자.','다음 시즌에도 같은 선수단이 유지될지는 단정할 수 없다.','우승 기록에서 개인 기여는 별도 경기 기록으로 확인해 보자.'],
    milestone:['통산 기록','장기 누적 기록과 한 시즌 최고치를 서로 구분하자.','같은 수치라도 출전 경기와 커리어 길이에 따라 의미가 달라질 수 있다.','앞선 시즌과 누적 기록을 대조해 실제 기준 통과를 확인할 만하다.','다음 기록까지 남은 경기나 기간은 추정일 수밖에 없다.'],
    ownMove:['내 선수 소속 변화','이적 직전 기록과 새 팀의 상황을 비교해 볼 만하다.','같은 보직이라도 타순과 기용 방식에 따라 기회가 달라질 수 있다.','이동 기록만으로 구단의 의도를 단정하지 않는 편이 좋다.','새 시즌이 진행되면 실제 출전 기록에서 변화를 확인할 수 있다.'],
    ownDraft:['프로 데뷔','신인이 시즌 초 얻을 수 있는 경험은 어떤 것일까?','능력치와 실제 1군 성적은 별개의 결과다.','포지션과 보직 선택에 따라 성장 기회가 달라질 수 있다.','첫 시즌은 기록이 충분히 쌓인 뒤 평가하는 편이 좋다.']
  };
  function safe(s,limit){return typeof s==='string'?s.replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'').trim().slice(0,limit||200):'';}
  function uniq(xs){return Array.from(new Set((xs||[]).filter(Boolean)));}
  function topicFor(n){var l=n.label||'';return l.indexOf('은퇴')>=0?'retire':l.indexOf('방출')>=0||l.indexOf('종료')>=0?'release':l.indexOf('아시아')>=0?'asia':l.indexOf('외국인')>=0?'foreign':n.category==='draft'?'draft':l.indexOf('승격')>=0?'promotion':n.category==='own'?(l.indexOf('결산')>=0?'ownSeason':l.indexOf('입단')>=0?'ownDraft':'ownMove'):n.category==='move'?'transfer':'club';}
  function factCatalog(o){
    var f=facts(o),out=[],seen=new Set(),snap=o.snapshot||o.current||null,clubs=o.clubs||[],year=o.year==null?o.seasonNo+'번째 시즌':o.year+'시즌';
    function teamNames(ids,names){return uniq((ids||[]).map(function(id){return o.teamName(id)||id;}).concat(names||[]));}
    function put(k,topic,subject,evidence,ids,teamIds,extra){
      subject=safe(subject,100);evidence=safe(evidence,420);if(!subject||!evidence||!TOPICS[topic]||seen.has(k))return;
      seen.add(k);var x=Object.assign({key:k,topic:topic,subject:subject,evidence:evidence,ids:uniq(ids),teamIds:uniq(teamIds),teamNames:teamNames(teamIds),source:'이 세이브의 게임 기록',year:year,own:false,priority:20},extra||{});out.push(x);
    }
    (o.notices||[]).forEach(function(n){var topic=topicFor(n),rivals=[],player=snap&&(snap.players||[]).find(function(p){return p.id===n.playerId;});
      if(player&&['transfer','foreign','asia','promotion','draft'].includes(topic)&&player.club===n.teamIds[n.teamIds.length-1])rivals=(snap.players||[]).filter(function(p){return p.id!==player.id&&p.club===player.club&&p.isP===player.isP&&(player.isP?player.role&&p.role===player.role:player.pos&&p.pos===player.pos)&&name(p);}).sort(function(a,b){return quality(b)-quality(a);}).slice(0,2).map(name);
      put('notice-'+n.id,topic,n.playerName||n.title,[n.title,n.body].filter(Boolean).join(' · '),[n.playerId],n.teamIds,{source:n.source||'게임 명단',own:n.category==='own',priority:n.priority||40,notice:n,rivals:rivals});});
    if(f.wrap){put('own-wrap','ownSeason',f.name,f.wrapTeam+' · '+f.sum.line,['me'],[f.wrap.team],{teamNames:[f.wrapTeam],own:true,priority:390,details:f.sum.table,recordLine:f.sum.line});if(f.wrap.champ)put('own-champ','champion',f.wrapTeam,f.wrapTeam+' 시즌 우승 · '+f.name+' '+f.sum.line,['me'],[f.wrap.team],{own:true,priority:400,playerName:f.name,recordLine:f.sum.line});f.titles.concat(f.honors).forEach(function(a,i){put('own-honor-'+i,'honor',f.name,a+' · '+f.sum.line,['me'],[f.wrap.team],{own:true,priority:380,honor:a,recordLine:f.sum.line});});f.marks.forEach(function(m,i){put('own-mark-'+i,'milestone',f.name,'통산 '+m.n+' '+m.label+' 돌파 · 누적 '+m.total,['me'],[f.wrap.team],{own:true,priority:375,mark:m});});}
    if(f.live)put('own-live','ownLive',f.name,f.team+' · '+f.live.games+'경기 · '+f.live.line,['me'],[f.teamId],{own:true,priority:410,details:f.live.table,recordLine:f.live.line,games:f.live.games});
    if(n0(f.salary)>0)put('own-pay','ownContract',f.name,'연봉 '+o.money(f.salary)+(n0(f.lastPay)>0?' · 이전 '+o.money(f.lastPay):'')+(f.contract&&n0(f.contract.years)>0?' · 계약 '+f.contract.years+'년':''),['me'],[f.teamId],{own:true,priority:340,pay:o.money(f.salary),lastPay:n0(f.lastPay)>0?o.money(f.lastPay):'',years:f.contract&&n0(f.contract.years)>0?f.contract.years:0,hasPrior:!!f.prev,contractRookie:f.how==='draft'&&!f.prev,priorLine:f.prev?f.prev.line:''});
    if(f.how&&f.team)put('own-move',f.how==='draft'?'ownDraft':'ownMove',f.name,[f.from,f.team].filter(Boolean).join(' → '),['me'],[f.teamId],{own:true,priority:360,from:f.from,to:f.team});
    var allStats=(o.leaguePlayers||[]).concat(o.watch||[]);allStats.forEach(function(x,i){if(!x||x.me||!x.name||!x.line)return;var teamId=x.teamId||(clubs.find(function(c){return c.name===x.team||c.id===x.team;})||{}).id;put('stats-'+(x.id||x.name)+'-'+(x.side||''),x.side==='P'||/^평균자책점/.test(x.line)?'statPitch':'statBat',x.name,x.line,x.ids||[x.id],[teamId],{teamNames:teamNames([teamId],[x.team]),priority:60+(o.follow&&(x.ids||[x.id]).some(o.follow)?100:0),details:x.table});});
    if(o.leaders)(o.leaders.items||[]).forEach(function(x){put('leader-'+x.key,'leader',x.name,x.team+' · '+x.label+' '+x.text+' · 1위',x.me?['me']:x.ids,[(clubs.find(function(c){return c.name===x.team;})||{}).id],{teamNames:[x.team],own:!!x.me,priority:160,leader:x});});
    if(snap){
      var ps=(snap.players||[]),pros=(snap.prospects||[]),seenRoster=new Set(),posLabels={C:'포수', '1B':'1루수','2B':'2루수','3B':'3루수',SS:'유격수',LF:'좌익수',CF:'중견수',RF:'우익수',DH:'지명타자'};
      ps.concat(pros).forEach(function(q){if(!q||!validId(q.id)||seenRoster.has(q.id)||!name(q))return;seenRoster.add(q.id);var development=pros.indexOf(q)>=0&&ps.indexOf(q)<0,role=q.isP?(q.role==='SP'?'선발투수':q.role==='RP'?'구원투수':'투수'):(posLabels[q.pos]||'야수'),team=o.teamName(q.club)||q.club||'',e=[team,development?'육성 명단':'시즌 선수단 명단',role];if(Number.isFinite(q.age))e.push(q.age+'세');var stats=q.isP?[[q.control,'제구'],[q.stuff,'구위']]:[[q.contact,'컨택'],[q.power,'파워']];stats.forEach(function(s){if(Number.isFinite(s[0]))e.push('게임 능력치 '+s[1]+' '+Math.round(s[0]));});put('roster-'+q.id,development?'prospect':q.isP?'pitcher':'hitter',name(q),e.filter(Boolean).join(' · '),[q.id],[q.club],{source:'선택 시즌 게임 명단 · 능력치는 게임 설정',priority:q.club===f.teamId?85:30,roster:{team:team,role:role,age:q.age,stats:stats}});});
      clubs.forEach(function(c){var mine=ps.filter(function(q){return q.club===c.id;}),young=pros.filter(function(q){return q.club===c.id;});if(!mine.length&&!young.length)return;var pitching=mine.filter(function(q){return q.isP;}).length;put('depth-'+c.id,'depth',c.name,'등록 명단 '+mine.length+'명 · 투수 '+pitching+'명 · 야수 '+(mine.length-pitching)+'명 · 육성 '+young.length+'명',[],[c.id],{source:'게임 선수단 명단',priority:c.id===f.teamId?180:65,depth:{players:mine.length,pitchers:pitching,prospects:young.length}});});
    }
    (o.liveTeamRows||[]).forEach(function(t,i){var id=t.teamId||t.team||t.id,label=o.teamName(id)||t.name;if(!label||!Number.isFinite(t.w)||!Number.isFinite(t.l)||t.w+t.l<=0)return;put('standings-'+id,'standings',label,(Number.isInteger(t.rank)&&t.rank>0?t.rank+'위 · ':'')+t.w+'승 '+(n0(t.d)?t.d+'무 ':'')+t.l+'패',[],[id],{priority:id===f.teamId?200:90,source:'세이브 리그 순위표',standings:t});});
    return out;
  }
  // Short, independent utterances based on the public Korean sports-board register.
  // Each topic has its own questions and responses. Never concatenate keywords or suffix a reaction icon.
  var TALK={
    transfer:['{n} 이적했네','{n} 새 팀에서 어떻게 쓰려나','{n} 이적 어떻게 봄?','새 팀에서 자리 잡으면 좋겠다','보낸 팀 입장에서는 대체 선수 찾는 게 먼저겠네','이제 새 팀 라인업 짜는 재미가 있겠다','일단 한 시즌은 봐야지'],
    foreign:['{n} 외인으로 왔네','{n:은/는} 어떤 유형임?','{n} 영입 괜찮아 보임?','외인은 적응하는 게 중요해서','이제 외인 자리 다 찼나?','로테이션에 잘 맞으면 좋겠다','기대 반 걱정 반임'],
    asia:['{n} 아쿼로 들어오네','{n} 보직 어떻게 될까','{n} 아시아쿼터 영입 어때?','아쿼 한 자리도 꽤 중요하지','팀 사정에 맞게 잘 썼으면','기용하는 거 봐야 알 듯','이러면 남은 외인 구성 어떡하지'],
    release:['{n} 결국 계약 끝났구나','{n} 빠지면 다음은 누구 쓰지','{n} 자리 누가 메움?','아 다음 시즌엔 못 보겠네','다른 데서 기회 있으면 좋겠다','팀은 다시 선수 알아봐야겠구나','일단 사유는 모르니까'],
    retire:['{n} 은퇴했구나','{n}도 이제 은퇴네','{n} 마지막 시즌이라니','그동안 고생했네','은퇴라는 말은 항상 아쉽다','통산 성적 다시 찾아봐야지','이젠 다음 세대가 해줘야지'],
    draft:['{n} 지명됐네','{n} 올해 신인 어떰?','{n} 처음 보는 선수인데','일단 2군에서 차근차근 키우자','신인 때부터 기대 너무 높게 잡지 말고','경기 뛰는 거 빨리 보고 싶다','어린 선수는 몇 년 기다려야 알지'],
    promotion:['{n} 1군 올라왔다','{n} 콜업 됐구나','{n} 이번에 기회 좀 받을까','이왕 올렸으면 한 번 써 보자','첫 경기부터 부담 주지 말자','2군에서 하던 대로만 하면','이제 누가 빠질지 궁금함'],
    club:['{n} 리그 구성 봤냐','{n} 이번 시즌 팀 구성 어떰','{n} 일정 좀 달라지겠네','이러면 순위 경쟁도 달라지겠다','일정부터 봐야 할 듯','팀 수 다르면 경기 수도 다르지','새 시즌 빨리 시작했으면'],
    pitcher:['{n} 보직 어떻게 가져가려나','{n} 마운드에서 어떨 것 같음?','{n} 투구 궁금하다','선발이면 이닝 먹어주는 게 중요함','불펜이면 연투 관리 잘해야지','난 볼넷 적은 투수가 좋더라','결국 제구가 되느냐지'],
    hitter:['{n} 타순 어디가 좋을까','{n} 주전으로 쓸 만해 보임?','{n} 수비도 궁금함','출루해주는 타자가 앞에 있어야지','장타 하나 있으면 타선 숨통 트이긴 함','수비까지 생각하면 또 다르지','난 일단 몇 타석 더 보고 싶음'],
    prospect:['{n} 좀 키워볼 만하지 않냐','{n} 몇 년 뒤가 기대된다','{n} 육성 어떻게 했으면 좋겠음?','2군에서 꾸준히 경기 뛰는 게 먼저지','성장 한 번 붙으면 모르니까','급하게 올리지 않았으면','지켜볼 이름 하나 늘었네'],
    depth:['{n} 선수단 봤는데','{n} 뎁스 괜찮은 편임?','{n} 백업까지 보면 어떰','주전 하나 빠져도 버틸 수 있어야지','인원수 많다고 뎁스 좋은 건 아님','불펜 쪽은 특히 여유 있어야 함','포지션별로 보면 또 다를 걸'],
    standings:['{n} 지금 순위 봤어?','{n} 올해 어디까지 갈까','{n} 남은 일정이 관건이겠네','아직 경기 남았잖아','승률 차이부터 봐야지','연승 좀 하면 순위 금방 바뀜','가을야구 가려면 꾸준해야지'],
    leader:['{n} 이번 부문 1위네','{n} 기록 순위 ㄷㄷ','{n} 이 페이스면 대단한데','한 부문에서 1위 하는 게 쉬운 일이 아니지','그 선수 잘하는 건 인정','규정 채웠는지도 같이 보면 좋겠다','다른 지표도 좋은지 궁금함'],
    statPitch:['{n} 올해 투구 어땠음?','{n} 성적 놓고 보면','{n} 이 정도면 어떤 투수임?','승수보다 이닝이랑 방어율 보고 싶음','팀이 점수 못 내면 승수 안 나오잖아','삼진 잘 잡는 것도 중요하지','볼넷까지 같이 보면 좀 다를 듯'],
    statBat:['{n} 올해 타격 성적 보고 가라','{n} 성적 어떻게 평가함?','{n} 타율 말고 OPS도 봐야 하지 않냐','타율만 보면 좀 아쉬울 수도','출루랑 장타 둘 다 봐야지','타점은 앞에 주자 있는 것도 중요함','주전으로 얼마나 뛰었는지 궁금'],
    ownSeason:['{n} 시즌 끝났네','{n} 올해 성적 어땠어?','{n} 내년엔 어떨까','한 해 뛰느라 고생했다','올해 잘된 점은 내년에 유지했으면','다음 시즌도 잘 부탁한다','팀 성적이랑 개인 성적은 별개긴 해'],
    ownLive:['{n} 중간 성적 좀 보셈','{n} 올해 페이스 어떰','{n} 시즌 끝나면 성적 어느 정도일까','아직 시즌 안 끝났잖아','남은 경기 보자','지금 페이스 꾸준히 가면 좋겠다','여름 지나면 또 모르지'],
    ownContract:['{n} 연봉 나왔네','{n} 이 계약 어떻게 봄?','{n} 몸값이 이 정도구나','작년 성적 생각하면 이해됨','돈 받은 만큼 잘하자','몇 년 계약인지도 중요하지','연봉 협상 끝났으면 이제 야구만 하면 되네'],
    honor:['{n} 상 받았네','{n} 수상 축하한다','{n} 시상식에서 이름 불렸네','와 축하한다','받은 상만큼 다음 시즌도 잘했으면','잘했다 진짜','다른 후보도 아쉽지만 축하할 일이지'],
    champion:['{n} 우승했다','{n} 결국 정상까지 갔네','{n} 팬들 좋겠다','와 야구팬 하는 맛 나겠다','우승은 진짜 한번 할 때 즐겨야 함','내년 일은 내년에 걱정하자','선수들 고생했다'],
    milestone:['{n} 통산 기록 또 세웠네','{n} 꾸준히 뛰긴 했구나','{n} 이 기록 언제 채웠대','오래 뛰고 꾸준해야 가능한 거잖아','통산 기록은 볼 때마다 새삼 대단함','다치지 말고 더 뛰자','언젠가 은퇴해도 기록은 남지'],
    ownMove:['{n} 유니폼 바뀌겠네','{n} 새 소속팀 어떰','{n} 팀 바꼈구나','새 팀 가서 자리 잘 잡았으면','다음 시즌 라인업 궁금하다','전에 있던 팀 팬들은 아쉽겠네','가서 잘해라'],
    ownDraft:['{n:이/가} 프로에 왔네','{n} 이제 신인으로 시작하는구나','{n} 첫 시즌 좀 기대된다','천천히 키우자','첫 시즌부터 무리 안 했으면','프로는 또 다르니까','응원부터 하고 볼래']
  };
  var STICKERS=['shock','ok','laugh','sigh','cheer','cry','facepalm','hush','think','hmm','nope','clap','sleep','rage','shrug','awkward','watch','wait','question','salute','popcorn','bread','frog','duck','cat','fish','potato','rock','chair','plant','ufo','snail'];
  var GENERIC={
    gall:['ㅇㅇ','ㄹㅇ','글쎄','난 아닌거같음','ㅋㅋㅋㅋ','이게 맞지','일단 좀 보자','반박 못하겠네','뭐 그럴수도 있지','ㄴㄴ 그건 좀','애매하네','난 반대임'],
    fan:['나도 그렇게 생각해','맞아!!!','아 너무 궁금해ㅠㅠ','나만 그런 줄 알았어','일단 기다려 보려고','아닌 것 같기도 하고','진짜 잘됐으면 좋겠다','헐','ㅋㅋㅋㅋㅋ','그건 좀 다른 얘기 아냐?'],
    forum:['저도 비슷하게 봅니다.','조금 더 지켜보고 싶네요.','전 생각이 조금 다릅니다.','다른 의견도 일리는 있죠.','그 부분은 동감합니다.','일리가 있네요.','저라면 그렇게 생각하지는 않을 것 같습니다.','그렇군요.','그건 좀 아닌 것 같네요.','아직 판단이 이르긴 합니다.'],
    sns:['나도 이 생각했음','오 그렇구나','헐','ㄹㅇㅋㅋ','이건 좀 의외','난 잘 모르겠어','오히려 좋은데','ㅇㅇ','그렇긴 해','다시 보니까 이해됨'],
    fm:['ㅇㅇ 나도','ㄹㅇ','ㅋㅋㅋ','그건 모르지','난 괜찮다고 봄','다른 선수랑 비교해보면 또 다르지','이건 좀 다른데','글쎄요','이러면 좀 궁금하긴 함','그치 그건 맞음']
  };
  var REPLIES={gall:['ㄴㄴ','그래서 하는 말임','ㅇㅇ 그건 맞음','그 말이 아니지','뭐 그럴수도','ㅋㅋ'],fan:['맞아 나도!','헐 그렇구나','아 그 얘기였구나','나도 그런 생각 했어','그건 아니지 않아?'],forum:['그 점은 인정합니다.','저는 조금 다르게 생각합니다.','그렇게 볼 수도 있겠네요.','아, 그 말씀이군요.','그 부분이 핵심인 듯합니다.'],sns:['ㅇㅇ 그니까','그 얘기임','아 그렇네','나도 ㅋㅋ','아니 그건 좀'],fm:['ㅇㅇ 맞음','그게 문제지','아 그 얘기구나','난 조금 다르게 봄','ㅋㅋㅋㅋ']};
  function sentence(s){return safe(s,700).replace(/[·｜]/g,',').replace(/게임 능력치 /g,'').replace(/시즌 선수단 명단/g,'등록 선수').replace(/이 세이브의 게임 기록/g,'').replace(/\s+,/g,',').replace(/\s{2,}/g,' ').replace(/,\s*,/g,',').replace(/[,.\s]+$/,'');}
  function evidenceText(f){return sentence(f.evidence).replace(/\s*→\s*/g,'에서 ').replace(/, 이전 /g,' (종전 ').replace(/\(종전 ([^,]+)(,|$)/g,'(종전 $1)$2');}
  // Write whole utterances, not a formal sentence with a casual suffix. A board is
  // a distribution of styles, not a persona shared by every poster.
  var NATIVE={
    transfer:['입단하고 나면 그 포지션에서 누구랑 경쟁할지가 제일 궁금함','옮긴 다음에 어느 자리에 쓰는지 보면 얼추 팀 생각도 알 수 있겠지','저는 이번 이동 자체보다는 새 팀에서 어떤 경쟁을 할지가 더 궁금합니다.','아 다음 시즌 유니폼 바뀌는 거 아직 안 익숙할 것 같아'],
    foreign:['외인은 시즌 초까진 진짜 모르겠더라 작년에 좋았어도 적응 못하면 힘들고','남은 외인 자리까지 어떻게 채우는지 봐야 될 듯','외국인 선수 한 명이 차지하는 비중이 커서, 초반에는 성적보다 적응을 좀 더 여유 있게 봤으면 합니다.','제발 올해 외인은 중간에 바꾸는 일 없이 끝까지 갔으면'],
    asia:['아쿼로 메우려는 자리가 어딘지를 봐야지','용병이랑 아쿼는 별개라 남은 자리도 궁금함','아시아쿼터 선수에게 당장 외국인 에이스급 성적을 요구할 필요는 없다고 봅니다.','이번엔 아쿼까지 명단 같이 보니까 재밌네'],
    release:['빠진 자리에 또 누가 들어올지가 문제임','다른 팀에서 다시 뛸 기회가 있었으면 좋겠다','계약이 끝났으니 이제 다른 자원을 어떻게 활용하는지 봐야겠죠.','그래도 우리 팀에서 뛴 시간이 있으니까 그냥 아쉽네'],
    retire:['아직 뛰던 모습 기억나는데 벌써 은퇴라니','막상 최종 기록 보면 새삼 오래 뛰었네 싶을 것 같다','선수를 오래 보다 보면 성적과 관계없이 기억에 남는 순간들이 있죠. 은퇴에는 박수를 보내고 싶습니다.','이름 보니까 갑자기 예전 시즌 생각남ㅠㅠ'],
    draft:['첫해부터 주전 기대하면 안됨 2군에서 자리부터 잡아야지','지명은 축하하고 일단 경기 나오는 거 기다리는 중','신인은 한 해 성적보다는 기회를 얼마나 꾸준하게 얻는지가 중요해 보입니다.','신인 발표 볼때가 제일 설레 일단 모두 잘 크길'],
    promotion:['올려놓고 벤치에만 두는 것보단 타석이든 이닝이든 좀 줬으면','처음 올라온 날부터 너무 큰 거 기대는 하지 말자','승격 직후 몇 경기로 판단하기보다 가능한 범위에서 출전 기회를 계속 주면 좋겠습니다.','드디어 올라왔네 너무 긴장하지 말고 잘했으면ㅠ'],
    club:['팀 구성부터 달라지면 일정 짜는 것도 일이겠네','올해는 다른 팀이랑 하는 야구도 더 신경쓰일듯','구단 수가 달라지면 단순 경기 수 비교보다는 승률을 보는 편이 맞겠습니다.','개막 언제 오냐'],
    pitcher:['볼이 빠른 것만 갖고 선발시키면 안되고 볼넷이랑 이닝 봐야 함','구위만 받쳐주면 짧게 막는 역할도 생각해 볼 만하지','제구는 좋지만 이닝 소화가 안 되는 유형도 있고, 반대로 이닝은 먹어도 볼넷이 많은 유형도 있어서 보직은 조금 더 보고 싶네요.','투수는 제발 아프지만 말길'],
    hitter:['타선에 같은 스타일만 모아두면 답답한 날이 너무 많더라','수비에서 빠지는 날 지명으로 돌릴 수 있나도 궁금함','공격 성적만으로는 주전을 논하기 어렵고, 같은 포지션에 누가 있는지도 중요하죠.','타선에서 자기 역할만 잘해도 너무 좋지'],
    prospect:['저 나이엔 잘한다 못한다 바로 갈라치기 좀 안했으면','퓨처스에서 몇 시즌 꾸준히 볼 수 있는 선수였으면 함','지금 보여주는 능력보다 앞으로 부족한 부분을 얼마나 채울 수 있는지가 중요하다고 생각합니다.','쑥쑥 커라 진짜'],
    depth:['선수 수는 많은데 한 자리 백업이 없으면 막상 시즌 중에 빡셈','선발 5명만 갖고 시즌 못나가고 야수도 주전만 뛰는거 아니잖음','인원은 충분해 보여도 포지션마다 대체 선수가 고르게 있는지가 관건입니다.','올해는 부상 시즌만 아니었으면 좋겠다'],
    standings:['아직 위아래 다 움직일 수 있지 한 시리즈에 승패 몇 경기씩 바뀌는데','여기서 연패만 안하면 그래도 해볼만할듯','남은 경기에서 연속으로 위닝시리즈를 가져갈 수 있을지가 더 중요해 보입니다.','순위표 자꾸 들어가보는 사람 나밖에 없냐'],
    leader:['이런 기록은 다른 선수들 숫자 같이 놓고 보면 얼마나 잘한 건지 체감됨','1위 하나 찍는 게 당연한 게 아니잖음','해당 부문 선두라는 점은 인정하고, 종합적인 기여도는 다른 기록을 함께 보는 게 맞겠죠.','이름 또 제일 위에 있어 좋다'],
    statPitch:['승수는 진짜 팀빨도 있어서 못박고 평가하기 싫음. 이닝이랑 삼진 볼넷도 같이 보면 좋겠고','평자 낮다고 다 에이스는 아니고 던진 이닝이 몇이냐가 중요하지','선발이라면 이닝, 불펜이라면 기용 상황에 더 비중을 둡니다. 평균자책점이 비슷해도 의미가 다를 수 있어요.','이닝도 같이 보고싶다 볼넷 몇개나 됐는지도'],
    statBat:['똑같이 3할 쳐도 장타 출루 다르면 타선에서 하는 역할이 다르긴 해','타율도 중요한데 볼넷 얻어주는 거 무시 못함','타격 성적을 볼 때 저는 OPS와 출루율을 조금 더 우선합니다. 타점은 팀 상황도 영향을 많이 받으니까요.','타석 들어설때마다 기대되는 타자가 됐으면 좋겠어'],
    ownSeason:['올해도 길었다 기록 정리해놓고 비시즌엔 좀 쉬자','한 시즌 기준으로 잘된 부분이랑 아쉬운 부분은 나눠 봐야 됨','시즌 성적과 팀 순위가 반드시 같이 움직이는 건 아니라 개인의 활약은 별도로 봤으면 합니다.','아 야구 이제 끝났다는게 갑자기 실감남ㅠ'],
    ownLive:['지금 페이스 그대로 오래 갈지가 문제지 성적은 시즌 말에 봐야함','남은 경기에서 성적이 또 달라질 수 있으니까','현재 성적도 의미는 있지만 남은 타석 또는 이닝을 생각하면 조금 더 추이를 지켜보고 싶습니다.','요즘처럼 경기 기록 하나씩 모아가는거 보는게 좋다'],
    ownContract:['연봉 오르면 기대치도 높아져서 결국 야구로 보여줘야지','구단 입장에서도 총액보다 기간 따라 부담 차이 클텐데','연봉만 따로 보면 판단이 어렵습니다. 직전 성적과 남은 계약 기간을 같이 보고 싶네요.','협상 끝났다는 소식이 제일 반가워 이제 야구하자'],
    honor:['상이야 여러 기준이 있고 일단 받은 선수 축하하는 게 맞지','개인상 받은 건 충분히 기뻐해도 됨','다른 후보에 대한 의견과 실제 수상자에 대한 축하는 구분하고 싶습니다.','이름 불리는 거 상상만 해도 좋다'],
    champion:['이 시즌은 그냥 실컷 즐기는거다 내년 걱정은 나중에','진짜 우승 시즌 지나면 가끔 순위표만 다시 찾아보게 됨','정규시즌부터 가을야구까지 결과가 잘 이어졌네요. 선수들이 고생했습니다.','다시 봐도 우리팀이 우승이라니ㅠㅠ'],
    milestone:['잘하는 시즌 한두번으로 찍을 수 있는 기록이 아니잖음','이제 다음 기록은 어디까지 갈지 궁금하다','누적 기록은 재능뿐만 아니라 선수 생활을 오래 유지하는 능력도 반영한다고 봅니다.','오래 봐온 팬들은 더 기분 좋겠다'],
    ownMove:['새 팀에서 기존이랑 똑같은 역할일지는 모르겠는데 자리 잘 잡았으면','이적하고 나서 첫 시즌 라인업 짜는거 궁금함','이전 팀에서의 역할과 새 팀에서의 역할은 달라질 수 있어 적응 기간을 주는 게 좋겠습니다.','새 유니폼 볼때까지 뭔가 실감 안날 것 같아'],
    ownDraft:['이제 진짜 프로 시작이네 첫해만 보고 판단하진 말자','잘하는 신인도 처음엔 적응할 시간 필요한거지','프로 입단 자체가 시작점이니 올해는 출전 기회를 충분히 얻었으면 합니다.','첫 시즌 너무 기대돼ㅠ']
  };
  var FORMAL_TITLES={
    transfer:['이적 관련해서 의견 궁금합니다','새 소속팀에서의 기용'],foreign:['외국인 영입에 대한 생각','외국인 구성 어떻게 보세요?'],asia:['아시아쿼터 선택은 괜찮아 보이나요?','아시아쿼터 기용 방향'],release:['계약 종료 이후 선수단 구성','대체 자원은 어떻게 되나요?'],retire:['은퇴 소식이 아쉽네요','지금까지 성적이 궁금합니다'],draft:['신인 지명 어떻게 보셨나요?','육성 방향에 대한 생각'],promotion:['콜업 후 기회가 얼마나 있을까요?','1군에서 어떤 역할을 맡을지'],club:['올해 리그 구성은 어떤가요?','시즌 일정에 대한 생각'],pitcher:['보직에 대한 의견 궁금합니다','이 투수 기용 어떻게 보세요?'],hitter:['라인업에서 어디가 좋을까요?','타격 외에 수비는 어떻게 보시나요?'],prospect:['장기적으로 기대할 만할까요?','육성 방향이 궁금합니다'],depth:['주전과 백업 구성이 어떤가요?','선수단 구성에 대한 생각'],standings:['현재 순위 어떻게 보시나요?','남은 일정이 중요하겠네요'],leader:['부문별 1위 기록','다른 기록도 함께 보셨나요?'],statPitch:['투구 성적에 대한 의견','이닝과 승패를 어떻게 평가하시나요?'],statBat:['타격 성적 어떻게 보세요?','출루율도 궁금합니다'],ownSeason:['올해 성적 총평','다음 시즌의 기대치'],ownLive:['시즌 중간 기록에 대한 의견','올해 남은 경기 기대합니다'],ownContract:['연봉 적정한가요?','계약 조건에 대한 의견'],honor:['수상 축하합니다','수상 결과 어떻게 보셨나요?'],champion:['우승 정말 축하합니다','시즌을 마치며'],milestone:['통산 기록 축하합니다','꾸준함이 인상적이네요'],ownMove:['이적 후 기용이 궁금합니다','새 팀에서는 어떤 역할일까요?'],ownDraft:['프로 입단 축하합니다','신인의 첫 시즌 기대합니다']
  };
  function boardTitle(f,board,i,r){
    var n=f.subject,t=f.teamNames&&f.teamNames[0]||'',line=fill(TALK[f.topic][i],{n:n}),alt;
    var data=f.recordLine||f.evidence||'',hr=data.match(/(\d+)홈런/),ops=data.match(/OPS\s+(\.?\d+(?:\.\d+)?)/),avg=data.match(/타율\s+(\.?\d+(?:\.\d+)?)/),era=data.match(/평균자책점\s+(\d+(?:\.\d+)?)/);
    if(r.chance(.66)&&['statBat','statPitch','ownSeason','ownLive'].includes(f.topic)){
      if(hr&&ops){var h=hr[1],v=ops[1];alt=board==='forum'?[n+' '+h+'홈런에 OPS '+v+' 정도면 주전감 아닌가요?',n+' OPS '+v+' 기록이 눈에 띄네요',n+' 타율과 장타를 어떻게 보세요?'][i]:board==='fan'?[n+' 홈런이 벌써 '+h+'개였음?',n+' OPS '+v+'구나',n+' '+h+'홈런까지 왔네'][i]:[n+' '+h+'홈런에 OPS '+v+'인데 타순 더 올릴만하지 않냐',n+' 생각보다 홈런이 '+h+'개나 되네',n+' OPS '+v+'이면 쓸만하지않음?'][i];}
      else if(era){var e=era[1];alt=board==='forum'?[n+' 평균자책점 '+e+'인데 이닝은 얼마나 되나요?',n+' 방어율 '+e+' 기록을 어떻게 보십니까?',n+' 선발과 구원 중 보직이 궁금합니다'][i]:[n+' 평자 '+e+'면 어느정도로 봄?',n+' 방어율 '+e+'인데 이닝까지 보면 어떠려나',n+' 승수보다 방어율 '+e+'에 눈가는데'][i];}
      else if(avg)alt=n+' 타율 '+avg[1]+(board==='forum'?'이면 출루율도 궁금하네요':'인데 출루율도 보고싶음');
    }else if(f.roster&&r.chance(.65)){
      var g=f.roster,stats=g.stats.filter(function(x){return Number.isFinite(x[0]);}),st=stats[i%Math.max(1,stats.length)],v=st&&Math.round(st[0]);
      if(Number.isFinite(g.age)&&i===2)alt=n+' '+g.age+'살 '+g.role+(board==='forum'?'이면 어떤 역할이 좋을까요?':'인데 어떨거같냐');
      else if(st&&i===1)alt=n+' '+st[1]+' '+v+(board==='forum'?'이면 어느 정도로 보시나요?':v>=85?'이면 기대해도 되는거아님?':v<65?' 좀 더 키울 수 있으려나':'인데 어떻게 평가함?');
      else alt=n+' '+g.role+(board==='forum'?'로 쓰는 방향이 맞을까요?':' 자리 경쟁 할만함?');
    }
    if(board==='forum')return r.chance(.33)?conversationalTitle(f,board,r)||alt||n+' '+FORMAL_TITLES[f.topic][i%2]:alt||n+' '+FORMAL_TITLES[f.topic][i%2];
    if(alt)line=alt;
    if(f.honor&&r.chance(.50))line=n+' '+f.honor+(r.chance(.5)?' 받았다!!!':' 축하한다');
    else if(f.mark&&r.chance(.6))line=n+' 벌써 통산 '+f.mark.n+f.mark.label+'임?';
    else if(f.standings&&r.chance(.52))line=n+' 지금 '+f.standings.rank+'위네';
    else if(f.pay&&r.chance(.6))line=n+' 연봉 '+f.pay+(r.chance(.45)?' 나왔구나':' 이정도면 어떰');
    else if(f.leader&&r.chance(.5))line=n+' '+f.leader.label+' 1위 ㄷㄷ';
    else if(f.roster&&f.roster.age&&f.topic==='prospect'&&r.chance(.55))line=n+' 아직 '+f.roster.age+'살이구나';
    else if(['transfer','ownMove','ownDraft','draft','promotion'].includes(f.topic)&&r.chance(.24)){
      var dest=f.teamNames[f.teamNames.length-1]||f.to;if(dest)line=n+' '+dest+(f.topic==='promotion'?' 1군 왔다':f.topic==='ownDraft'||f.topic==='draft'?' 신인이라네':' 가는거네');
    }
    if(r.chance(.34)){var opened=conversationalTitle(f,board,r);if(opened)line=opened;}
    if(board==='fan'&&t){var tag=t.startsWith('테스트 ')?t.slice(4):t.split(' ')[0];return tag+') '+(n===t?line.replace(n,'우리팀'):line).replace(/어떰\??$/,'어때?').replace(/뭐임\??$/,'뭐야?').replace(/보셈$/,'봐봐');}
    if(board==='fm'&&r.chance(.16)&&/어떰\??$/.test(line))return line.replace(/어떰\??$/,'어케 봄?');
    return line;
  }
  function conversationalTitle(f,board,r){
    var n=f.subject,t=f.teamNames[f.teamNames.length-1]||'',g=f.roster,data=f.recordLine||f.evidence||'',b=data.match(/(\d+)홈런/),a=data.match(/타율\s+(\.?\d+(?:\.\d+)?)/),e=data.match(/평균자책점\s+(\d+(?:\.\d+)?)/),v=data.match(/OPS\s+(\.?\d+(?:\.\d+)?)/),form=board==='forum',fan=board==='fan';
    if(f.topic==='ownContract'&&f.pay){
      if(f.contractRookie)return form?'신인 '+n+' 연봉 '+f.pay+'으로 시작이네요':r.pick(['신인 첫 연봉 '+f.pay+'라네 '+n,'드디어 프로 연봉 받는 '+n,'첫해 '+f.pay+'이구나 '+n]);
      return form?'연봉 '+f.pay+'의 '+n+', 어떻게 보시나요?':r.pick(['아 '+n+' 연봉 떴네','연봉 '+f.pay+'이면 '+n+' 이정도는 괜찮지않나',fan?'연봉봤어? '+n+' 올해도 잘하자':'연봉 공개된 '+n+' 금액 이거 맞음?']);
    }
    if(f.standings&&Number.isInteger(f.standings.rank)&&f.standings.rank>0)return form?'순위표 보니 '+n+'은 '+f.standings.rank+'위군요':r.pick(['아니 '+n+' 지금 '+f.standings.rank+'위였음?','순위표 보다가 '+n+' 승패 다시봄',fan?'우리 '+f.standings.rank+'위구나 '+n:'아직 '+n+' 순위 어떻게될지 모르지']);
    if(f.topic==='statBat'||f.topic==='ownLive'||f.topic==='ownSeason'){
      if(b&&v)return form?'홈런 '+b[1]+'개에 OPS '+v[1]+', '+n+'은 타순 어디가 나을까요?':r.pick(['홈런 '+b[1]+'개였네 '+n+' 타선 어디가 맞냐',fan?'나 '+n+' 홈런이 이렇게 많은줄 몰랐어':'OPS '+v[1]+' 찍은 '+n+' 좀 괜찮지않냐','근데 '+n+' 타율만큼 장타도 봐야함']);
      if(e)return form?'방어율 '+e[1]+'인 '+n+', 이닝 소화는 어떤가요?':r.pick(['평자 '+e[1]+'이면 '+n+' 성적 이닝도 봐야지','승수 말고 '+n+' 방어율부터 보게 됨']);
    }
    if(f.topic==='statPitch'&&e)return form?'평균자책점 '+e[1]+'인 '+n+', 기용을 어떻게 보셨나요?':r.pick(['평자 '+e[1]+'이면 '+n+' 어느 정도임','근데 승수보다 '+n+'이 먹은 이닝이 궁금함']);
    if(f.topic==='transfer'||f.topic==='ownMove')return form?'새 팀에서 '+n+'의 역할이 궁금합니다':r.pick(['근데 '+n+' 가면 '+t+'에서 누구랑 경쟁함?',fan?'아 이제 '+n+' 새 유니폼 보게 되는구나':'새 팀에서 '+n+' 바로 주전 가능?']);
    if(f.topic==='draft'||f.topic==='ownDraft')return form?'새로 들어온 신인 '+n+'은 어디서 기회를 얻을까요?':r.pick(['신인 '+n+' 처음 들어왔는데 잘 크면 좋겠다','올해 '+n+' 얼마나 볼수있으려나']);
    if(f.topic==='promotion')return form?'이번 콜업에서 '+n+'에게 기회를 줬으면 합니다':r.pick(['이왕 1군 올린거 '+n+' 좀 써봤으면','콜업 명단에 '+n+' 있네']);
    if(f.topic==='pitcher'&&g)return form?g.role+' '+n+'의 기용에 대해':r.pick(['우리 팀 아니라도 '+n+' 보직은 궁금하네','근데 '+g.role+'이면 '+n+' 어떤 야구할까']);
    if(f.topic==='hitter'&&g)return form?g.role+' 자리의 '+n+', 어떻게 평가하십니까?':r.pick(['쟁쟁한 '+g.role+' 자리에서 '+n+' 얼마나 뛸까','수비 포지션 놓고 보면 '+n+' 어떰']);
    if(f.topic==='prospect'&&g&&Number.isFinite(g.age))return form?'유망주 '+n+'의 장기 육성에 대해':r.pick(['아직 '+g.age+'살인 '+n+' 기다리면 되는거 아니냐','몇 년 지켜보고 싶은 '+n]);
    if(f.honor)return form?f.honor+' 수상한 '+n+' 축하합니다':r.pick([f.honor+' '+n+' 받았구나','올해 '+f.honor+' 수상자가 '+n+josa(n,'이라니/라니')]);
    if(f.mark)return form?'통산 '+f.mark.n+f.mark.label+'을 쌓은 '+n+'의 기록':r.pick(['벌써 '+f.mark.n+f.mark.label+' 채운 '+n,'통산 기록 보다가 새삼 놀란 '+n]);
    if(f.topic==='retire')return form?'은퇴 선수 명단에서 '+n+' 이름을 보니 아쉽습니다':r.pick(['은퇴 명단에 '+n+' 있네...','아 '+n+' 은퇴라니']);
    if(f.topic==='release')return form?'계약 종료된 '+n+'의 빈자리는 어떻게 채울까요?':r.pick(['빠지는 '+n+' 자리 대체 누가하려나','이번에 계약 끝난 '+n+' 아쉽다']);
    return '';
  }
  function localOpinions(f){
    if(f.topic==='ownContract'&&f.contractRookie)return ['신인 첫 계약이니까 당장 연봉으로 왈가왈부할 때는 아닌듯','프로에서 자리잡으면 다음 협상 때 더 받을 수 있겠지','신인의 첫 연봉이군요. 앞으로 실전 경험을 쌓으면서 성장했으면 합니다.','처음 받는 프로 연봉이라니 내 일도 아닌데 괜히 좋네'];
    if(f.topic==='ownContract'&&!f.lastPay)return ['처음 보는 연봉 조건이라 일단 성적을 봐야할듯','금액 자체보다 기회가 얼마나 있느냐가 궁금함','이전 연봉을 모르니 단순히 이번 금액만으로 평가하기는 어렵겠습니다.','계약 마쳤으면 이제 야구하자'];
    if(f.topic==='pitcher'&&f.roster&&f.roster.role==='RP')return ['불펜이면 승수보다 등판할 때 주자 잘 묶어두는 게 먼저 아닌가','연투 얼마나 버티는지도 중요한 보직이라','구원투수는 선발과 달리 짧은 이닝에서 위기를 막는 능력도 중요하죠.','불펜 많이 쓰지말고 관리도 잘해줬으면'];
    return NATIVE[f.topic];
  }
  function bodyStyle(f,board,r,kind){
    var native=localOpinions(f),fact=factProse(f,false),formal=factProse(f,true),choice=r.next(),subject=f.subject;
    // For short/social posts the title already carries the fact, so a reaction alone is normal.
    if(board==='forum'){if(choice<.42)return formal+'\n\n'+native[2];if(choice<.75)return formal;return native[2];}
    if(choice<.10&&kind===0)return '';
    if(choice<.35)return board==='fan'?native[3]:native[r.int(0,1)];
    if(choice<.59)return fact;
    if(choice<.80)return fact+'\n'+(board==='fan'?native[3]:native[r.int(0,1)]);
    // A minority of posts are longer and opinion-led; do not mechanically add fact lines.
    return (board==='fan'?native[3]:native[0])+'\n'+native[1];
  }
  function parentReply(parent,board,r,f){
    var text=parent.text||'',formal=board==='forum',answers=null;
    // Respond to the point the preceding person actually made; questions are not a
    // catch-all branch for every sentence ending in '?'.
    if(/연봉|돈|금액|계약|총액/.test(text))answers=formal?['금액만으로 판단하기보다 계약 조건과 기회를 같이 보는 게 맞겠죠.','첫 시즌이라면 성적을 기다려야 한다고 생각합니다.','저는 계약 기간이 길수록 구단의 위험도 커진다고 봅니다.']:['돈은 돈이고 야구는 일단 해봐야지','그 금액에 기회까지 주면 선수한테는 괜찮지 않을까','가격 얘기도 좋은데 난 몇 년 계약인지가 더 중요하다고 봄'];
    else if(/구위|제구|볼넷/.test(text))answers=formal?['제구가 안 되면 주자 쌓이고 한꺼번에 실점할 수 있어서 저도 구위만 보고 평가하진 않습니다.','구위가 괜찮아도 볼넷 많으면 선발로 길게 쓰기 어려울 수 있죠.','반대로 구위가 떨어지면 제구만 좋아서는 버티기 어렵다고 생각합니다.']:['구위도 구윈데 제구 먼저 안잡히면 선발은 빡세지','ㄴㄴ 볼넷 줄이는것도 중요하지만 맞아나가는 공도 봐야됨','카운트 유리하게 잡는게 먼저라 제구는 무시 못함'];
    else if(/이닝|승수|평자|삼진|방어율|선발|불펜/.test(text))answers=formal?['선발이 6이닝을 막는 것과 불펜이 한 이닝 막는 건 다르게 평가해야 한다고 생각합니다.','승패에 타선 영향도 있으니 이닝과 실점까지 함께 비교해야죠.','불펜이라면 등판하는 점수 차이와 주자 상황도 중요하겠네요.']:['ㅇㅇ 선발은 이닝 몇개 막는지가 진짜 중요하지','근데 불펜이면 위기에서 막아내는게 먼저잖아','승수만 놓고 에이스 정하긴 좀 그렇지 타선도 봐야지'];
    else if(/타율|장타|출루|타점|홈런|OPS/.test(text))answers=formal?['타점은 앞선 타자들의 출루에도 영향을 받으니 개인 타격 능력과는 나눠 보는 편입니다.','OPS가 높으면 타순을 조정할 근거는 되지만, 볼넷과 삼진 비율도 함께 보고 싶네요.','저는 타율 비중을 아주 작게 보지는 않습니다. 같은 OPS라도 타선 안에서 역할이 달라질 수 있으니까요.']:['ㄹㅇ 출루도 중요한데 둘 다 안되면 쓸데가 없긴 함','홈런 하나로 경기 분위기 확 바뀌는데 장타 무시할 순 없지','타점은 앞타자가 얼마나 나가주냐 따라 다른거 아님?','타율만 보고는 답 안나온다는거지 타율 안중요하단건 아님'];
    else if(/자원|자리|백업|포지션|타순|명단|라인업|보직|경쟁/.test(text))answers=formal?['다른 포지션에서 교체할 자원까지 고려해야겠네요.','주전만이 아니라 백업까지 누가 있는지 봐야 판단할 수 있을 듯합니다.','경쟁 선수가 있다면 무조건 자리를 보장할 필요는 없다고 봅니다.']:['ㄹㅇ 근데 주전 하나 빠지면 백업 누가하냐가 문제지','기존 주전 두고 바로 자리주는건 좀 아닌듯 경기에서 보여줘야함','감독이 어떤 식으로 쓰느냐에 따라 다르긴 하지'];
    else if(/은퇴|마지막|오래 뛰|고생|아쉽/.test(text))answers=formal?['그동안 뛰어 준 것만으로도 고마울 일이죠.','이제 이름 보기 어려워진다고 생각하니 아쉽네요.']:['그러니까 시간 너무 빠름','아 은퇴가 실감 안나네','고생했어 진짜'];
    else if(/축하|ㅠ|좋겠다|기대|잘했으면/.test(text))answers=formal?['기대만큼 좋은 시즌 보내길 바랍니다.','같은 생각입니다. 선수는 건강한 게 제일 우선이죠.']:['제발ㅠㅠ','진짜 잘됐으면','나도 그렇게 생각해','ㅇㅇ 다치지나 말길'];
    else if(/아직|기다|봐야|모르|어렵/.test(text))answers=formal?['결론을 내리기에는 이른 것 같지만 지금까지 보여준 부분은 평가할 수 있겠죠.','조금 더 지켜보자는 의견에 동의합니다.']:['ㅇㅇ 기다렸다가 보자','지금아예 판단하지 말자는 건 좀 아니긴함','나는 나중 성적이랑 비교해볼래'];
    else if(/\?|궁금|누가|어느|왜|언제|어떰|어때/.test(text))answers=formal?['그 부분은 저도 궁금합니다.','지금으로서는 더 지켜봐야 할 것 같네요.']:['나도 이거 궁금했는데','ㅇㅇ 아직 모르지','그게 제일 궁금함'];
    else answers=REPLIES[board]||REPLIES.gall;
    if(f&&f.rivals&&f.rivals.length&&/누구|자리|경쟁/.test(text))answers=formal?[f.rivals.join(', ')+'도 같은 포지션인 만큼 경쟁할 가능성이 있다고 봅니다.']:[f.rivals.join(', ')+'도 같은 자리잖아 그 선수들이랑 경쟁할듯'];
    if(f&&f.contractRookie&&/연봉|돈|금액|계약/.test(text))answers=formal?['신인이라 연봉을 놓고 지난 시즌과 비교할 수는 없겠죠.','첫해에는 실제 기회부터 얻는 게 중요해 보입니다.']:['신인한테 금액으로 부담 줄 필요없지','ㄹㅇ 첫해는 뛰는게 먼저임','잘하면 다음 계약때 받으면 되는거고'];
    return r.pick(answers);
  }
  function virtualNick(board,r,i){if(board==='fan')return i?i+'. 무명':'무명';if(board==='gall')return r.chance(.72)?'ㅇㅇ':r.pick(NICKS.gall);var heads=board==='sns'?['야구봄','9회말_직관','공놀이일기','외야에서','경기끝나면','야구하는날','선수응원계','파울라인']:board==='forum'?['주말야구','외야계단','가을만기다림','직관기록','변화구','경기끝까지','야구한팬','노히트','봄가을']:['백넷','시즌권','불펜관리좀','오늘도야구','투수교체','공보러옴','만루잔루','외야석','삼진주세요','좋은공'];return r.pick(heads)+(r.chance(.42)?(board==='sns'?'_':'')+r.int(1,99):'');}
  function sticker(r){return r.pick(STICKERS);}

  function topicalReplies(f){
    var n=f.subject,g=f.roster, t=f.teamNames[f.teamNames.length-1]||'',q=f.notice,s=f.standings,w=f.depth,l=f.leader,a=[];
    if(g){
      if(Number.isFinite(g.age))a.push(g.age<24?g.age+'살이면 아직 더 클 수 있지':g.age+'살이면 경험도 좀 있다고 봐야겠다');
      var st=g.stats.filter(function(x){return Number.isFinite(x[0]);});
      st.forEach(function(x){var v=Math.round(x[0]);a.push(x[1]+' '+v+'이면 '+(v>=85?'기대해 볼 만하지 않나':v<65?'좀 더 키워야겠는데':'경기에서 실제로 어떨지 궁금함'));});
      if(g.role==='선발투수')a.push(n+' 선발로 몇 이닝 먹어줄지가 궁금하다');
      else if(g.role==='구원투수')a.push(n+'은 필승조 경쟁부터 봐야겠네');
      else a.push(n+josa(n,'이/가')+' '+g.role+' 들어가면 백업을 누구로 쓸지 궁금하다');
    }
    if(q&&t&&['transfer','foreign','asia','promotion','draft','ownDraft'].includes(f.topic)){if(f.rivals&&f.rivals.length){var list=f.rivals.join(', ');a.push('같은 자리엔 '+list+'도 있으니 바로 주전 준다는 보장은 없지','기존에 '+list+'도 있는 자리라 '+n+josa(n,'이/가')+' 들어오면 경쟁 붙을 것 같은데');}else a.push(t+'에서 '+n+josa(n,'이/가')+' 얼마나 뛸지는 실제 기용하는 걸 봐야 알겠네');}
    if(q&&q.teamIds.length>1&&f.teamNames[0]!==t)a.push(f.teamNames[0]+' 입장에선 누가 그 자리 들어가냐가 중요할 듯');
    if(s){var diff=s.w-s.l;a.push(diff===0?'딱 5할이네':diff>0?'승패 마진 +'+diff+'이면 남은 일정도 중요하겠네':'승패 차이 '+Math.abs(diff)+'경기부터 줄여야겠다');if(s.rank)a.push(s.rank+'위면 아직 순위 변동 가능하겠지');}
    if(w)a.push('투수 '+w.pitchers+'명 중에서 실제 필승조 몇 명일까','육성 '+w.prospects+'명이면 그중 1군에 얼마나 올라오려나');
    if(l)a.push(l.label+' '+l.text+'는 다른 시즌이랑 비교해 보고 싶네');
    if(f.honor)a.push(f.honor+' 받은 건 축하할 일이지');
    if(f.mark)a.push('벌써 '+f.mark.total+f.mark.label+'까지 갔구나');
    if(f.pay){if(f.contractRookie)a.push('첫 연봉 '+f.pay+'이라고 성적부터 재촉할 필요는 없지');else if(f.lastPay)a.push('종전 '+f.lastPay+'에서 '+f.pay+'면 기대치도 같이 달라질 듯');else a.push('이번 연봉 '+f.pay+'인 건 알겠는데 앞으로 기회가 얼마나 있을까');}
    if(f.games)a.push('아직 '+f.games+'경기니까 끝까지 두고 봐야지');
    if(f.topic==='statBat'||f.topic==='statPitch'||f.recordLine){
      var data=f.recordLine||f.evidence, m=data.match(/타율\s+(\.?\d+(?:\.\d+)?)/), z=data.match(/(\d+)홈런/), e=data.match(/평균자책점\s+(\d+(?:\.\d+)?)/);
      if(m)a.push('타율 '+m[1]+'만 갖고 타격 괜찮다 별로다 단정하기는 그렇고 볼넷이랑 장타도 봐야할듯');
      if(z)a.push(Number(z[1])>=20?z[1]+'홈런이면 장타는 한 번 봐줄만 하지 않음? 타순 좀 다르게 줘봤으면 좋겠는데':'홈런 '+z[1]+'개인데 타석 수까지 같이 보고 평가하면 좋을 듯');
      if(e)a.push('평자 '+e[1]+'라고 다 같은 투수가 아니라 얼마나 많은 이닝을 저 정도로 막았는지까지 봐야 된다고 봄');
      var ops=data.match(/OPS\s+(\.?\d+(?:\.\d+)?)/);if(ops)a.push('OPS '+ops[1]+'네. 난 타율보단 출루랑 장타를 같이 보고 타순을 올릴지 정하는 쪽이 좋더라');
    }
    return a;
  }

  function inferStance(text,topic){
    text=String(text||'');
    if(/축하|우승했|우승함|받았네|받았다|달성|돌파|넘었|고생|성공|잘했다|기쁘|정상까지|꾸준함이/.test(text)||['honor','champion','milestone'].includes(topic))return 'celebrate';
    if(/은퇴|아쉽|계약 끝|계약 종료|부진|별로|어려울|무리|부담|불안|걱정|방출/.test(text)||['retire','release'].includes(topic))return 'concern';
    if(/[?？]|궁금|어떰|어때|어케|어떻게|어느|누가|하냐|맞냐|할까|나을까|인지/.test(text))return 'question';
    if(/기대|응원|좋겠|잘했으면|잘 크|잘됐|다치지|반갑/.test(text)||['ownDraft','draft','promotion'].includes(topic))return 'support';
    return 'analysis';
  }
  var MOOD_GENERIC={
    celebrate:{gall:['ㅊㅋ','와 ㄷㄷ','잘했다','크으','ㅇㅈ','고생했네','와 이건 인정'],fan:['너무 좋다ㅠㅠ','축하해!!!','고생했어 진짜','우리 진짜 잘했다','행복하다','와 너무 좋네'],fm:['오 ㄷㄷ','축하함','이건 인정','대단하다 진짜','고생했음','ㅋㅋ 잘했네'],forum:['축하드립니다.','정말 잘했습니다.','좋은 기록이네요.','꾸준히 잘해줘서 고맙네요.','박수 보냅니다.'],sns:['와','ㅊㅋㅊㅋ','진짜 멋있다','기쁜 소식ㅠ','ㄷㄷ','고생했어']},
    concern:{gall:['아쉽네','하...','좀 더 봐야지','걱정되네','이건 아깝지','그동안 고생했다'],fan:['아 너무 아쉽다','제발 잘 해결됐으면','ㅠㅠ','우리팀 어떡하냐','잘 됐으면 좋겠어','아이고ㅠ'],fm:['아쉽긴하다','흠','그래도 좀 보자','그건 아쉽지','아 이건 좀','다음이 중요하겠네'],forum:['아쉽네요.','걱정되는 부분도 있습니다.','다음 시즌을 조금 더 지켜보겠습니다.','그 점은 공감합니다.','다른 대안도 봐야겠네요.'],sns:['아쉽다ㅠ','아...','잘 풀렸으면','좀 기다려볼래','하','그동안 고생했어']},
    question:{gall:['ㅇㅇ 나도 궁금','글쎄','아직 모름','어떻게 될려나','더 봐야되지않냐','난 좀 다르게 봄'],fan:['나도 궁금했어','헐 그러게','어떻게 될까','나도 같이 볼래','그건 좀 다른 것 같아'],fm:['ㅇㅇ 궁금했음','그건 모르지','어케 되려나','글쎄','난 좀 다르게 봄'],forum:['저도 그 부분이 궁금합니다.','기존 상황을 같이 봐야겠네요.','저는 조금 다르게 생각합니다.','지켜봐야 알 듯합니다.'],sns:['나도 궁금했음','어케 될지 궁금','잘 모르겠어','더 봐야 할듯','오 그건 그렇네']},
    support:{gall:['잘해라','기대한다','일단 응원함','천천히 크자','ㅇㅇ 좀 보자'],fan:['잘했으면 좋겠어','파이팅ㅠㅠ','응원해','건강하자','천천히 크면 되지','나도 기대중'],fm:['응원한다','파이팅','기대된다','좋다','조금씩 기회 주자'],forum:['응원합니다.','좋은 시즌 되기를 바랍니다.','차근차근 성장했으면 합니다.','기회가 많이 주어졌으면 좋겠네요.'],sns:['응원함','잘하자','파이팅','건강하기만','기대중!']},
    analysis:GENERIC
  };
  function stancePool(pool,stance){
    function accepts(s){var tone=inferStance(s);if(stance==='celebrate')return tone==='celebrate'||tone==='support';if(stance==='concern')return tone==='concern'||tone==='analysis'||tone==='support';if(stance==='support')return ['support','celebrate','question','analysis'].includes(tone);if(stance==='question')return tone!=='celebrate';return true;}
    var preferred=pool.filter(accepts);return preferred.length||stance==='celebrate'?preferred:pool;
  }
  function generatedComments(o,f,post,r){
    var board=post.board,stance=post.stance||inferStance(post.title+' '+post.body,f.topic),factsPool=topicalReplies(f),rawPool=TALK[f.topic].slice(3).filter(function(x){return !(f.topic==='ownContract'&&(!f.lastPay||f.contractRookie)&&/작년|올랐|인상|깎/.test(x));}).concat(factsPool,localOpinions(f).filter(function(_,j){return board==='forum'?j===2:j!==2;})),generic=f.topic==='retire'?(board==='forum'?['그동안 고생하셨습니다.','시간 참 빠르네요.','오래 뛰어 주셔서 감사합니다.']:['아쉽다 진짜','고생했어','벌써 은퇴라니','그동안 수고했어','ㅠㅠ']):MOOD_GENERIC[stance][board]||GENERIC[board]||GENERIC.gall,pool=stancePool(rawPool,stance).concat(generic),n=r.chance(.12)?r.int(1,2):r.chance(.58)?r.int(3,7):r.int(8,13),out=[],used=new Set(String(post.body||'').split('\n'));post.stance=stance;
    for(var i=0;i<n;i++){
      var roots=out.filter(function(c){return !c.replyTo&&!c.sticker;}),parent=roots.length&&r.chance(.23)?r.pick(roots):null,replyTo=parent?parent.id:null,isSticker=i>0||stance==='celebrate'||stance==='support'?r.chance(board==='forum'?.055:board==='gall'?.19:.12):false, text='',icon=null,phrase=0,kind;
      if(isSticker){icon=sticker(r);kind='sticker';}
      else {
        var options=parent?uniq(stance==='celebrate'&&!/\?|궁금|아쉽/.test(parent.text||'')?generic:[parentReply(parent,board,r,f),parentReply(parent,board,r,f),parentReply(parent,board,r,f)]):(i===0&&['question','analysis','concern'].includes(stance)?(factsPool.length&&r.chance(.55)?stancePool(factsPool,stance):stancePool(rawPool,stance)):r.chance(.77)?(factsPool.length&&stance!=='celebrate'&&r.chance(.29)?stancePool(factsPool,stance):pool):generic);if(i===0&&f.rivals&&f.rivals.length&&/누구|경쟁/.test(post.title))options=[f.rivals.join(', ')+'도 같은 자리라 같이 경쟁할듯'].concat(options);var choices=options.filter(function(s){return !used.has(s)&&!(board==='forum'&&String(post.body).includes(s.slice(0,-1)))&&!String(post.body).includes(s)&&!String(post.title).includes(s);});if(!choices.length&&!parent)choices=generic.filter(function(s){return !used.has(s);});if(!choices.length)continue;
        text=r.pick(choices);used.add(text);phrase=options.indexOf(text);kind=parent?'reply':rawPool.includes(text)?'topic':'reaction';
        if(board==='forum'&&kind==='topic'){text=text.replace(/임$/,'입니다.').replace(/함$/,'하죠.').replace(/지$/,'죠.').replace(/네$/,'네요.').replace(/잖아$/,'잖아요.').replace(/듯$/,'듯합니다.').replace(/봐야지$/,'봐야죠.');}
      }
      out.push({id:post.id+'-c'+i,author:virtualNick(board,r,i+1),text:text,sticker:icon,up:board==='fan'?0:r.int(0,85),reaction:kind,stance:icon?'sticker':generic.includes(text)?stance:inferStance(text),phrase:phrase,contextKind:icon?'sticker':kind==='topic'?'topic':'none',reply:!!replyTo,replyTo:replyTo,virtual:true});
    }return out;
  }
  function titleKey(x){return [x.title,x.body||'',(x.paras||[]).join('\n')].join('\u001f');}
  function headline(f,i){var n=f.subject, e=evidenceText(f);if(f.honor)return i?n+', '+f.honor+'에 이름 올려':n+', '+f.honor+' 수상';if(f.mark)return i?n+', 통산 '+f.mark.n+f.mark.label+' 달성':n+', 통산 '+f.mark.n+f.mark.label+' 돌파';var map={transfer:[n+' 이적 확정',n+', 새 소속팀에서 출발'],foreign:[n+' 외국인 선수 계약',n+', 새 시즌 외인 구성에 합류'],asia:[n+' 아시아쿼터 합류',n+', 아시아쿼터로 새 출발'],release:[n+' 계약 종료',n+', 소속팀과 결별'],retire:[n+' 은퇴',n+', 선수 생활 마무리'],draft:[n+' 신인 지명',n+', 프로 무대 도전'],promotion:[n+' 1군 승격',n+', 1군 명단 합류'],club:[n+' 시즌 구단 구성',n+', 새 시즌 준비'],pitcher:[n+' 투수 명단 합류',n+' 시즌 투수진 구성'],hitter:[n+' 시즌 등록',n+' 새 시즌 야수진'],prospect:[n+' 육성 명단 등록',n+' 성장 계획'],depth:[n+' 새 시즌 선수단',n+' 선수단 구성 살펴보니'],standings:[n+' 시즌 순위',n+' 현재 승패 현황'],leader:[n+' 부문 선두',n+', 개인 기록에서 두각'],statPitch:[n+' 시즌 투구 성적',n+' 마운드 성적표'],statBat:[n+' 시즌 타격 성적',n+' 한 해 타격 기록'],ownSeason:[n+' 시즌 마무리',n+' 한 해 성적표'],ownLive:[n+' 시즌 중간 성적',n+' 현재까지 성적은'],ownContract:[n+' 연봉 공개',n+' 새 시즌 계약 조건'],honor:[n+' 시즌 시상 결과',n+', 수상의 영예'],champion:[n+' 정상에 올랐다',n+' 우승의 기쁨'],milestone:[n+' 통산 기록 경신',n+', 통산 기록 새 이정표'],ownMove:[n+' 소속팀 변경',n+', 새 팀 출발'],ownDraft:[n+' 프로 입단',n+', 프로 무대 첫발']};return map[f.topic][i%2];}

  function factProse(f,formal){
    var n=f.subject,t=f.teamNames[0]||'',to=f.teamNames[f.teamNames.length-1]||'',line=sentence(f.evidence),q=f.notice,g=f.roster, s=f.standings, w=f.depth, l=f.leader;
    function stmt(a,b){return formal?n+josa(n,'은/는')+' '+a+'.':b||a;}
    if(q){
      if(f.topic==='transfer'||f.topic==='foreign'||f.topic==='asia'){
        var cat=f.topic==='foreign'?'외국인 선수 ':f.topic==='asia'?'아시아쿼터 ':'';
        if(q.teamIds.length>1)return formal?n+josa(n,'이/가')+' '+t+'에서 '+to+josa(to,'으로/로')+' 옮긴다.':to+' 간대'+(q.body?' ('+sentence(q.body)+')':'');
        return formal?to+josa(to,'이/가')+' '+cat+n+josa(n,'을/를')+' 영입했다.':to+' 영입 명단에 있네'+(q.body?' ('+sentence(q.body)+')':'');
      }
      if(f.topic==='ownDraft')return formal?n+josa(n,'이/가')+' '+to+'에 입단했다.':to+'에 신인 들어왔네';
      if(f.topic==='ownMove')return formal?n+josa(n,'이/가')+' '+(t!==to?t+'에서 ':'')+to+(t===to?'에 남는다.':josa(to,'으로/로')+' 옮긴다.'):(t!==to?t+'에서 '+to+'로 옮겼네':to+'에 남는구나');
      if(f.topic==='ownSeason')return formal?n+'의 시즌 수상 및 기록: '+sentence(q.body)+'.':sentence(q.body);
      if(f.topic==='promotion')return formal?to+josa(to,'이/가')+' '+n+josa(n,'을/를')+' 1군에 등록했다.':to+' 1군에 올라왔네';
      if(f.topic==='draft')return formal?to+josa(to,'이/가')+' 신인 '+n+josa(n,'을/를')+' 지명했다.':to+'에서 지명했네';
      if(f.topic==='retire')return stmt((t?t+' 소속으로 ':'')+'선수 생활을 마쳤다','은퇴했네');
      if(f.topic==='release')return stmt((t?t+'에서 ':'')+'계약이 종료됐다',(t?t+'에서 ':'')+'계약 끝났대');
      if(f.topic==='club')return formal?sentence(q.title)+'.':sentence(q.title);
      // Actual own notice has award or debut facts in title and body; retain both as clean facts.
      return formal?sentence(q.title)+'. '+sentence(q.body)+'.':sentence(q.title)+'\n'+sentence(q.body);
    }
    if(g){
      var age=Number.isFinite(g.age)?g.age+'세 ':'',st=g.stats.filter(function(a){return Number.isFinite(a[0]);}).map(function(a){return a[1]+' '+Math.round(a[0]);}).join(', ');
      return formal?n+josa(n,'은/는')+' '+g.team+'의 '+age+g.role+josa(g.role,'이다/다')+'.'+(st?' 능력치는 '+st+josa(st,'이다/다')+'.':''):g.team+' '+age+g.role+(st?'인데 '+st:'');
    }
    if(s){var record=s.w+'승 '+(s.d?s.d+'무 ':'')+s.l+'패', rank=Number.isInteger(s.rank)&&s.rank>0?s.rank+'위':'';return formal?n+josa(n,'은/는')+' '+record+'로 '+(rank?rank+'에 올라 있다.':'시즌을 치르고 있다.'):'지금 '+record+(rank?'로 '+rank:'');}
    if(w)return formal?n+' 등록 선수는 '+w.players+'명이다. 투수 '+w.pitchers+'명, 야수 '+(w.players-w.pitchers)+'명이며 육성 명단에는 '+w.prospects+'명이 있다.':'명단에 투수 '+w.pitchers+'명 야수 '+(w.players-w.pitchers)+'명이고 육성 '+w.prospects+'명 있네';
    if(l)return formal?n+josa(n,'이/가')+' '+l.label+' '+l.text+'로 해당 부문 선두에 올랐다.':l.label+' '+l.text+'로 1위함';
    if(f.mark)return formal?n+josa(n,'이/가')+' 통산 '+f.mark.n+f.mark.label+josa(f.mark.label,'을/를')+' 돌파했다. 현재 누적 기록은 '+f.mark.total+f.mark.label+josa(f.mark.label,'이다/다')+'.':'통산 '+f.mark.n+f.mark.label+' 넘었고 지금 '+f.mark.total+f.mark.label+'임';
    if(f.honor)return formal?n+josa(n,'이/가')+' '+f.honor+josa(f.honor,'을/를')+' 수상했다. 시즌 성적은 '+f.recordLine+josa(f.recordLine,'이다/다')+'.':f.honor+' 받았네\n'+f.recordLine;
    if(f.pay)return formal?n+'의 이번 시즌 연봉은 '+f.pay+josa(f.pay,'이다/다')+'.'+(f.lastPay?' 종전 연봉은 '+f.lastPay+'였다.':'')+(f.years?' 계약 기간은 '+f.years+'년이다.':''):'연봉 '+f.pay+(f.lastPay?' (작년 '+f.lastPay+')':'')+(f.years?', '+f.years+'년 계약':'');
    if(f.to)return formal?n+josa(n,'이/가')+' '+(f.from&&f.from!==f.to?f.from+'에서 ':'')+f.to+(f.topic==='ownDraft'?'에 입단했다.':f.from===f.to?'에 남는다.':josa(f.to,'으로/로')+' 옮긴다.'):(f.from&&f.from!==f.to?f.from+'에서 ':'')+f.to+(f.topic==='ownDraft'?'에서 프로 생활 시작이네':f.from===f.to?'에 남는구나':'로 옮겼네');
    if(f.topic==='champion')return formal?n+josa(n,'이/가')+' 시즌 우승을 차지했다.'+(f.playerName?' '+f.playerName+'의 정규시즌 성적은 '+f.recordLine+josa(f.recordLine,'이다/다')+'.':''):'우승함'+(f.playerName?'\n'+f.playerName+' 성적 '+f.recordLine:'');
    if(f.recordLine)return formal?n+josa(n,'은/는')+' '+t+'에서 '+(f.games?f.games+'경기에 나서 ':'')+f.recordLine+josa(f.recordLine,'을/를')+' 기록했다.':(f.games?f.games+'경기 ':'')+f.recordLine;
    if(f.topic==='statBat'||f.topic==='statPitch')return formal?n+josa(n,'은/는')+' '+line+josa(line,'을/를')+' 기록했다.':line;
    return line;
  }

  function newArticles(o,list,catalog){
    var seen=new Set(list.map(titleKey)),ids=new Set(list.map(function(x){return x.id;}));
    catalog.forEach(function(f){
      var major=f.own||f.key.indexOf('notice-')===0||['leader','depth','standings'].includes(f.topic),n=major?2:1;
      for(var i=0;i<n;i++){
        var key='story-'+f.key+'-'+i, paras=[factProse(f,true)];
        if(i&&f.details&&f.details.length)paras.push('주요 세부 성적은 아래 기록표에서 볼 수 있다.');
        var item={id:key,section:f.own?'내 선수':['transfer','foreign','asia','ownMove'].includes(f.topic)?'이적':['draft','ownDraft','prospect'].includes(f.topic)?'지명':'리그',priority:(f.priority||20)-i*3-30,date:f.year,title:headline(f,i),sub:f.teamNames.join(', '),paras:paras,own:!!f.own,ids:f.ids,teamIds:f.teamIds,teamNames:f.teamNames,subject:f.subject,source:f.source,evidence:f.evidence,templateType:f.topic,articleForm:i?'후속':'단신',angle:i+1,lens:'topic',structure:i,virtual:true};
        if(f.details&&f.details.length)item.table={title:'시즌 기록',rows:f.details.map(function(r){return r.slice();})};
        var signature=titleKey(item);if(!ids.has(key)&&!seen.has(signature)){ids.add(key);seen.add(signature);list.push(item);}
      }
    });return list.sort(function(a,b){return b.priority-a.priority||a.id.localeCompare(b.id);});
  }
  function newThreads(o,list,catalog){
    var seen=new Set(list.map(titleKey)),ids=new Set(list.map(function(x){return x.id;}));
    catalog.forEach(function(f){
      var major=f.own||f.key.indexOf('notice-')===0||['leader','depth','standings'].includes(f.topic),n=major?3:2,forms=[0,1,2];
      for(var i=0;i<n;i++){
        var r=o.rng([o.cid,o.seasonNo,'new-thread',f.key,i].join('|')),fi=r.pick(forms),board=r.pick(Object.keys(BOARDS)),key='talk-'+f.key+'-'+i;forms=forms.filter(function(x){return x!==fi;});
        var title=boardTitle(f,board,fi,r),body=bodyStyle(f,board,r,fi),angle=r.int(0,3);
        var type=f.key.indexOf('notice-')===0?'official':'review',post={id:key,category:type,type:type,board:board,boardName:BOARDS[board],author:virtualNick(board,r,0),title:title,body:body,comments:[],own:!!f.own,ids:f.ids,teamIds:f.teamIds,teamNames:f.teamNames,subject:f.subject,source:f.source,evidence:f.evidence,templateType:f.topic,factKey:f.key,threadType:'topic-'+fi,angle:angle+1,voice:-1,virtual:true,views:r.int(28,f.priority>140?22000:6200),up:0};
        post.comments=generatedComments(o,f,post,r);post.up=board==='fan'?0:r.int(0,Math.max(1,Math.round(post.views/25)));post.star=!!(o.follow&&f.ids.some(o.follow));post.order=r.next()+(post.own||post.star?0:major?.65:1.7);
        var signature=titleKey(post);if(!ids.has(key)&&!seen.has(signature)){ids.add(key);seen.add(signature);list.push(post);}
      }
    });return variedFeed(list);
  }
  function variedFeed(list){
    function shape(x){var s=x.title||'';if(x.subject&&x.subject!==x.title)s=s.split(x.subject).join('{선수}');return s.replace(/^[^)]{1,12}\)\s*/,'').replace(/[\d.]+/g,'#').replace(/\s+/g,' ').trim();}
    var pending=list.slice().sort(function(a,b){return a.order-b.order||a.id.localeCompare(b.id);}).map(function(x){
      var topic=x.feedTopic||x.templateType||x.type,subject=x.own?'me':x.subject||x.feedSubject||(x.ids||[]).join('|')||x.title;
      return {item:x,shape:shape(x),topic:topic,fact:subject+'|'+topic,exact:x.factKey||null};
    }),out=[],recent=[],shapes=new Map(),topics=new Map(),facts=new Map();
    function incr(map,k,n){var v=(map.get(k)||0)+n;if(v)map.set(k,v);else map.delete(k);}
    while(pending.length){
      var pick=0,score=-Infinity,first=pending[0].item,window=Math.min(pending.length,40),maxOrder=first.order+.8,last=recent[recent.length-1];
      for(var i=0;i<window;i++){var x=pending[i];if(x.item.order>maxOrder)break;
        // Same fact (even another title/board) is more distracting than a similar title.
        var sameFact=last&&(x.fact===last.fact||(x.exact&&x.exact===last.exact)),v=(sameFact?-100:0)+(facts.has(x.fact)?-8:0)+(last&&x.topic===last.topic?-5:0)+(shapes.has(x.shape)?-3:0)+((topics.get(x.topic)||0)>=3?-1:0);
        if(v>score){pick=i;score=v;}if(v===0)break;
      }
      var chosen=pending.splice(pick,1)[0];out.push(chosen.item);recent.push(chosen);incr(shapes,chosen.shape,1);incr(topics,chosen.topic,1);incr(facts,chosen.fact,1);
      if(recent.length>12){var old=recent.shift();incr(shapes,old.shape,-1);incr(topics,old.topic,-1);incr(facts,old.fact,-1);}
    }return out;
  }
  function normalized(s){return String(s==null?'':s).normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g,' ').trim();}
  function searchable(x){return normalized([x.title,x.sub,x.body,x.evidence,x.section,x.boardName,x.subject,x.source,x.templateType,x.articleForm,x.threadType,x.author,(x.ids||[]).join(' '),(x.teamIds||[]).join(' '),(x.teamNames||[]).join(' '),(x.paras||[]).join(' '),(x.table&&x.table.rows||[]).map(function(r){return r.join(' ');}).join(' '),(x.comments||[]).map(function(c){return [c.author,c.text,c.reaction,c.emoji].join(' ');}).join(' ')].join(' '));}
  function metadata(o,x){
    var ids=uniq((x.ids||[]).concat(x.own?['me']:[])),teamIds=uniq(x.teamIds||[]),teamNames=uniq(x.teamNames||[]),text=normalized([x.title,x.body,x.sub,(x.paras||[]).join(' ')].join(' '));
    if(x.templateType===undefined)(o.notices||[]).forEach(function(n){if((n.playerId&&ids.includes(n.playerId))||(n.playerName&&text.includes(normalized(n.playerName)))){ids=uniq(ids.concat(n.playerId?[n.playerId]:[]));teamIds=uniq(teamIds.concat(n.teamIds||[]));}});
    if(x.templateType===undefined)(o.clubs||[]).forEach(function(c){var name=normalized(c.name);if(name&&text.includes(name))teamIds.push(c.id);});
    if(x.own&&!teamIds.length){var h=(o.state.player.history||[]).filter(function(h){return h.season<=o.seasonNo;}).slice(-1)[0];if(h&&h.team)teamIds.push(h.team);}
    x.ids=uniq(ids);x.teamIds=uniq(teamIds);x.teamNames=uniq(teamNames.concat(x.teamIds.map(function(id){return o.teamName(id)||id;})));x.virtual=true;x.source=x.source||'게임 기록 기반 가상 기사·게시물';x.subject=x.subject||x.title;x.templateType=x.templateType||'legacy';x.author=x.author||'스포츠 데스크';
    if(x.comments){x.comments=x.comments.map(function(c,i){return Object.assign({},c,{id:c.id||x.id+'-c'+i,replyTo:c.replyTo||(c.reply&&i>0?x.id+'-c'+(i-1):null),reaction:c.reaction||'legacy',stance:c.sticker?'sticker':c.stance||inferStance(c.text),virtual:true});});}
    ['title','body','sub','author'].forEach(function(k){if(typeof x[k]==='string')x[k]=x[k].replace(/[·｜]/g,',').replace(/ +,/g,',');});if(x.paras)x.paras=x.paras.map(function(p){return p.replace(/[·｜]/g,',').replace(/ +,/g,',');});if(x.comments)x.comments=x.comments.map(function(c){return Object.assign({},c,{text:c.sticker?'':String(c.text||'').replace(/[·｜]/g,',').replace(/ +,/g,','),emoji:undefined});});if(x.comments){
      // Compare rendered strings, after register conversion and punctuation cleanup.
      // Keep first occurrence, preserve IDs and redirect a reply to the surviving parent.
      var longKey=function(t){return String(t||'').trim().replace(/[.!?]+$/,'');},seenLong=new Map(),aliases=new Map(),postLines=new Set(String((x.title||'')+'\n'+(x.body||'')).split('\n').map(longKey));
      x.comments=x.comments.filter(function(c){if(c.sticker)return true;var k=longKey(c.text);if(k.length<12)return true;if(postLines.has(k)){aliases.set(c.id,null);return false;}if(seenLong.has(k)){aliases.set(c.id,seenLong.get(k));return false;}seenLong.set(k,c.id);return true;});
      var kept=new Set(x.comments.map(function(c){return c.id;}));x.comments.forEach(function(c){if(c.replyTo&&aliases.has(c.replyTo))c.replyTo=aliases.get(c.replyTo);if(!c.replyTo||c.replyTo===c.id||!kept.has(c.replyTo)){c.replyTo=null;c.reply=false;}});
    }x.searchText=searchable(x);return x;
  }
  function matchStories(o,talk){
    if(!matchNews)return [];
    return matchNews.build(o.matchResults,'nine',o.cid,o.matchTeam,24).map(function(r,i){
      var x={id:'match-'+r.id,title:talk?r.talkTitle:r.headline,subject:r.home,teamIds:[r.homeId,r.awayId],teamNames:[r.home,r.away],date:r.date||o.year+'시즌',source:'게임 경기 기록',evidence:r.score,virtual:true,templateType:'recentResult',section:'경기 결과',priority:290,order:-10-i};
      if(talk){x.type='result';x.threadType='watch';x.board=r.verdict==='loss'?'gall':'fan';x.boardName=BOARDS[x.board];x.author='ㅇㅇ';x.body=r.body;x.views=r.views;x.up=r.likes;x.comments=r.comments.flatMap(function(c){return [Object.assign({},c,{replies:undefined})].concat((c.replies||[]).map(function(q){return Object.assign({},q,{replyTo:c.id});}));});}else{x.paras=[r.lead,r.detail];}
      return metadata(o,x);
    });
  }
  function articles(o){var list=newArticles(o,baseArticles(o),factCatalog(o));return matchStories(o,false).concat(list.map(function(x){return metadata(o,x);}));}
  function community(o){var list=newThreads(o,baseCommunity(o),factCatalog(o));return matchStories(o,true).concat(list.map(function(x){return metadata(o,x);}));}
  function search(items,query){var tokens=normalized(safe(query,150)).split(' ').filter(Boolean);if(!tokens.length)return (items||[]).slice();return (items||[]).filter(function(x){var a=x.searchText||searchable(x),compact=a.replace(/\s/g,'');return tokens.every(function(t){return a.includes(t)||compact.includes(t);});});}
  // Manager mode reuses the exact board register, per-topic comments and image-only stickers.
  // Its facts come from its own save, not an invented career player.
  function managerFeed(o,talk){
    var catalog=factCatalog(o).filter(function(f){return !f.own&&f.topic.indexOf('own')!==0;});
    return (talk?newThreads(o,[],catalog):newArticles(o,[],catalog)).map(function(x){return metadata(o,x);});
  }
  function diversity(){return {topics:Object.keys(TALK).length,boards:Object.keys(BOARDS).length,threadForms:3,articleForms:2,topicUtterances:Object.values(TALK).reduce(function(n,x){return n+x.length;},0),stickers:STICKERS.length,replyTemplates:Object.values(REPLIES).reduce(function(n,x){return n+x.length;},0)};}

  return {matchStories:matchStories,managerFeed:managerFeed,search:search,diversity:diversity,articles:articles,community:community,season:season,josa:josa,BOARDS:BOARDS,build:build,clean:clean,interest:interest,readKey:readKey,select:select,choices:choices};
});;
/* Career stat extension, independent of legacy OVR and trait calculations. */
(function(root){
  var keys=['acceleration','fieldReaction','catching','throwPower','fieldRange','tempo','pickoff','mental'];
  var hab=['contact','power','speed','acceleration','fieldReaction','catching','throwPower','fieldRange'];
  var pit=['control','stuff','velo','stamina','fieldReaction','tempo','pickoff','mental'];
  var labels={contact:'컨택',power:'파워',speed:'주력',acceleration:'순발력',fieldReaction:'수비 반응',catching:'포구력',throwPower:'송구력',fieldRange:'수비 범위',control:'제구',stuff:'구위',velo:'구속',stamina:'체력',tempo:'완급조절',pickoff:'견제',mental:'멘탈'};
  function finite(n){return Number.isFinite(n);}
  function cap(n){return Math.round(Math.min(99,Math.max(0,n))*10)/10;}
  function flat(p){return Object.assign({},p,p&&p.stats||{},{pos:p&&(p.position||p.pos),isP:p&&(p.isP===true||p.role==='P'||p.role==='SP'||p.role==='RP')});}
  function derive(p){
    var q=flat(p), api=root.SignatureStatProfile, v=api&&api.profile?api.profile(q):{};
    if(p.role==='TW'&&api&&api.profile&&!p.statProfile){var pv=api.profile(Object.assign({},q,{isP:true,role:'P'}));v=Object.assign({},v,{tempo:pv.tempo,pickoff:pv.pickoff,mental:pv.mental,fieldReaction:((v.fieldReaction||70)+(pv.fieldReaction||70))/2});}
    if(v&&v.stats)v=v.stats;
    var o={};keys.forEach(function(k){o[k]=cap(v&&finite(v[k])?v[k]:70);});
    // Career-generated players have no historic scouting measurements: initialize from
    // their actual current legacy ratings rather than giving a high school player veteran stats.
    if(p.stats&&!p.dbId&&!p.statProfile&&['P','B','TW'].includes(p.role)){
      function blend(k,legacy,w){return cap(o[k]*(1-w)+(finite(q[legacy])?q[legacy]:70)*w);}
      if(p.role!=='P'){o.acceleration=blend('acceleration','speed',.75);o.fieldReaction=blend('fieldReaction','contact',.6);o.catching=blend('catching','contact',.6);o.throwPower=blend('throwPower','power',.6);o.fieldRange=blend('fieldRange','speed',.65);}
      if(p.role!=='B'){if(p.role==='P')o.fieldReaction=blend('fieldReaction','control',.6);o.tempo=blend('tempo','control',.6);o.pickoff=blend('pickoff','control',.6);o.mental=blend('mental','stuff',.6);}
    }
    return o;
  }
  function ensure(p,saved){
    var old=saved&&saved.v===1&&saved.stats?saved.stats:null, v=derive(p),api=root.SignatureStatProfile, q=flat(p), normalized=api&&api.normalize?api.normalize(q):null, source={};
    keys.forEach(function(k){if(old&&finite(old[k]))v[k]=cap(old[k]);source[k]=old&&saved.source&&['neutral','generated','trained','position-prior','existing-rating','kbo-season-proxy','manual'].includes(saved.source[k])?saved.source[k]:(p.stats&&!p.dbId?'generated':normalized&&normalized.source[k]||'neutral');});
    p.statProfile={v:1,stats:v,source:source};
    if(p.role!=='B'&&p.isP!==false){var x=p.stamina; p.stamina=finite(x)?cap(x):70;}
    return p;
  }
  function value(p,k){
    if(!p)return null;
    if(keys.indexOf(k)>=0){
      if(p.statProfile&&p.statProfile.v===1&&finite(p.statProfile.stats&&p.statProfile.stats[k]))return cap(p.statProfile.stats[k]);
      return derive(p)[k];
    }
    if(p.stats&&finite(p.stats[k]))return p.stats[k];
    if(finite(p[k]))return p[k];
    return k==='stamina'&&(p.role==='P'||p.role==='TW')?70:null;
  }
  function advance(before,after){
    var prev=ensure(Object.assign({},before),before.statProfile), v=Object.assign({},prev.statProfile.stats), b=before.stats||{},a=after.stats||{};
    function d(k){return finite(a[k])&&finite(b[k])?a[k]-b[k]:0;}
    var speed=d('speed'), contact=d('contact'), power=d('power'), control=d('control'), stuff=d('stuff');
    var changes={acceleration:speed*.8,fieldReaction:(before.role==='P'?control*.45:contact*.3+speed*.3),catching:contact*.55,throwPower:power*.55,fieldRange:speed*.45+contact*.2,tempo:control*.35+stuff*.25,pickoff:control*.5,mental:control*.35+stuff*.25};
    keys.forEach(function(k){v[k]=cap(v[k]+changes[k]);});
    after.statProfile={v:1,stats:v,source:Object.fromEntries(keys.map(function(k){return [k,v[k]!==prev.statProfile.stats[k]?'trained':prev.statProfile.source[k]];}))};
    if(after.role!=='B')after.stamina=cap((finite(prev.stamina)?prev.stamina:70)+control*.12+stuff*.22);
    return after;
  }
  function score(k,v){return k==='velo'?Math.max(20,Math.min(99,Math.round(20+(Math.round(v)-130)*79/30))):v;}
  function color(v){return v>=90?'#76e4c9':v>=80?'#80d27b':v>=70?'#f0d26a':v>=60?'#f3a064':'#ff7777';}
  function role(p){return p.role==='TW'?'TW':p.isP||['P','SP','RP'].includes(p.role)?'P':'B';}
  function list(p,side){return side==='P'?pit:hab;}
  function bars(parent,p,lookup){
    var doc=parent.ownerDocument, ui=root.N9StatUI, group=role(p), active=group==='P'?'P':'B';
    if(ui&&ui.mount)ui.mount(parent);
    var wrap=doc.createElement('div');wrap.className='n9-career-stat-wrap';parent.appendChild(wrap);
    var area=doc.createElement('div');area.className='n9-stat-grid';area.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px 15px';
    var tabs=null;
    function draw(side){
      active=side;if(area.replaceChildren)area.replaceChildren();else while(area.firstChild)area.removeChild(area.firstChild);
      list(p,side).forEach(function(k){
        var v=lookup?lookup(k):value(p,k),sc=finite(v)?score(k,v):null;
        if(ui&&ui.appendRow){ui.appendRow(area,labels[k],finite(v)?Math.round(v):null,{unit:k==='velo'?'km/h':'',score:sc});return;}
        var cell=doc.createElement('div');cell.style.cssText='min-width:0';cell.setAttribute('data-stat',k);
        var row=doc.createElement('div');row.style.cssText='display:flex;justify-content:space-between;gap:5px;font-size:12px;align-items:center';
        var label=doc.createElement('span');label.textContent=labels[k];row.appendChild(label);
        var n=doc.createElement('b');n.textContent=finite(v)?Math.round(v)+(k==='velo'?' km/h':''):'—';if(finite(sc))n.style.color=color(sc);row.appendChild(n);cell.appendChild(row);
        var rail=doc.createElement('div');rail.style.cssText='height:5px;background:#6f7e8c58;border-radius:5px;margin-top:4px;overflow:hidden';var fill=doc.createElement('div');fill.style.cssText='height:100%;width:'+(finite(sc)?Math.max(0,Math.min(100,sc)):0)+'%;background:'+color(sc)+';border-radius:5px';rail.appendChild(fill);cell.appendChild(rail);area.appendChild(cell);
      });
      if(tabs)Array.from(tabs.children).forEach(function(x){x.setAttribute('aria-selected',String(x.getAttribute('data-side')===side));if(x.classList)x.classList.toggle('on',x.getAttribute('data-side')===side);});
    }
    if(group==='TW'){tabs=doc.createElement('div');tabs.className='row';tabs.setAttribute('role','tablist');[['B','야수'],['P','투수']].forEach(function(t){var b=doc.createElement('button');b.type='button';b.className='btn ghost';b.setAttribute('data-side',t[0]);b.textContent=t[1];b.setAttribute('role','tab');b.addEventListener('click',function(){draw(t[0]);});tabs.appendChild(b);});wrap.appendChild(tabs);}
    wrap.appendChild(area);draw(active);return wrap;
  }
  root.N9CareerStat={derive:derive,keys:keys,labels:labels,list:list,flat:flat,value:value,ensure:ensure,advance:advance,score:score,color:color,bars:bars,role:role};
})(globalThis);;
/* 선수 키우기 경기 엔진 연결 (DOM·실명 참조 없음)
   실명판 엔진 함수(타구 판정 bipJudge·기록 계산 bVals/pVals/lgOf)는 이 파일에 복사하지 않는다.
   빌드 때 tools/alias_engine.py가 index.html에서 꺼내 real 객체로 넘긴다.
   이 파일은 그 함수에 투구·스윙·주자 진루·경기 진행을 이어 붙인다.
   투구·스윙 식은 실명판 컴퓨터 투구(aimSD)·컴퓨터 타격(aiPlan)·스윙 판정(doSwing)을 따랐다.
   특성(고유 기술 이름) 처리는 하지 않는다. 키우기 선수 기술은 어댑터가 능력치 보정으로 넘긴다.

   만들기: CareerEngine.create({ real, tuning, league, parkFor? })
     parkFor: 선택. 구장 자료가 없는 구단의 홈구장(구단 id, 내 선수) → 구장 자료 또는 null(실명판 해외 구단)
     real   : { BAL, bipJudge, bVals, pVals, lgOf, enginePark, setLG, LG_KBO }
     tuning : tuning.json (engine·pitches·twoWay 절의 숫자를 쓴다)
     league : alias-league.json (구단·선수 능력치·구장 크기)
   돌려주는 것:
     simGame(home, away, ctx)  내 선수 팀 경기면 한 경기를 끝까지 돌린 결과, 아니면 null(어댑터가 간이 계산)
     playMoment(ctx)           이벤트 상황 하나를 자동으로 돌려 결과 키
     live(ctx)                 이벤트 상황 하나를 공 하나씩 직접 플레이하는 진행 객체(화면 play.js가 쓴다)
     newSeason()               시즌 누적(리그 환경·내 선수 팀별 정규시즌·가을야구) 초기화
     seasonLine()              내 선수 시즌 기록 { bat, pit, pitches, post, parts } (+ wRC+·WAR·ERA+·FIP)
     addMoment(line, opts)     이벤트 상황(직접 플레이·자동 결과)의 기록 한 줄을 시즌 기록에 더한다(opts: post, team, maxG)
     exportSeason()/importSeason(obj)  시즌 중간 저장·복원(복원 값은 숫자만 골라 확인)
   ctx: { rng, player?, playerStats?, playerTeam?, playing?, gameNo?, post?, rest?, hs?, event? }
   내 선수 보직(player.prole)은 tuning.engine.roles의 등판 조건을 따른다(선발 순번, 불펜 이닝·점수 차). */
if (typeof module === 'object' && module.exports && !globalThis.N9CareerStat) require('../core/stat-profile.js');
if (typeof module === 'object' && module.exports && !globalThis.SignatureStatProfile) { require('../../assets/stat-profile.js'); require('../../assets/stat-profile-registry.js'); }
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CareerEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var has = function (o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); };
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function num(v, d) { return typeof v === 'number' && Number.isFinite(v) ? v : d; }

  var BAT_KEYS = ['g', 'pa', 'ab', 'h', 'd2', 'd3', 'hr', 'rbi', 'r', 'sb', 'cs', 'bb', 'hbp', 'sf', 'sh', 'so', 'gidp'];
  var PIT_KEYS = ['g', 'gs', 'outs', 'w', 'l', 'sv', 'hld', 'bs', 'svo', 'er', 'r', 'so', 'bb', 'hbp', 'h', 'hr', 'pc', 'tbf', 'cg', 'sho', 'nh', 'pg'];
  function zero(keys) { var o = {}; keys.forEach(function (k) { o[k] = 0; }); return o; }
  function emptyBat() { return zero(BAT_KEYS); }
  function emptyPit() { return zero(PIT_KEYS); }
  function addInto(dst, src) { Object.keys(src).forEach(function (k) { if (typeof src[k] === 'number') dst[k] = (dst[k] || 0) + src[k]; }); }
  function addPitches(dst, src) {
    Object.keys(src || {}).forEach(function (id) {
      var d = dst[id] || (dst[id] = { n: 0, v: 0 });
      d.n += src[id].n; d.v += src[id].v;
    });
  }
  function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  function create(opts) {
    opts = opts || {};
    var real = opts.real, tuning = opts.tuning, league = opts.league;
    if (!real || typeof real.bipJudge !== 'function' || !real.BAL) throw new TypeError('engine: real');
    if (!tuning || !tuning.engine) throw new TypeError('engine: tuning.engine');
    if (!league || !Array.isArray(league.clubs)) throw new TypeError('engine: league');
    var E = tuning.engine, BAL = real.BAL, defSpeed = num(tuning.adapter && tuning.adapter.defaultSpeed, 50);
    var PT = tuning.pitches || { list: [{ id: 'ff', label: '포심', dv: 0 }], firstShare: 1.6, stuffPerLv: 0 };
    var PINFO = Object.create(null);
    PT.list.forEach(function (x) { PINFO[x.id] = x; });

    var parkById = Object.create(null), rosterById = Object.create(null), playerById = Object.create(null);
    league.clubs.forEach(function (c) { parkById[c.id] = c.park || null; rosterById[c.id] = []; });
    // v10 구장이 없는 구단의 홈구장(실명판 해외 구단): opts.parkFor(구단 id, 내 선수) → 구장 자료 또는 null
    function parkOf(id, ctx) {
      if (parkById[id]) return parkById[id];
      if (typeof opts.parkFor !== 'function' || !ctx || !ctx.player) return null;
      try { return opts.parkFor(id, ctx.player) || null; } catch (e) { return null; }
    }
    league.players.forEach(function (p) { if (has(rosterById, p.club)) { rosterById[p.club].push(p); playerById[p.id] = p; } });

    function batVal(p) { return num(p.contact, 40) * 0.45 + num(p.power, 40) * 0.4 + num(p.speed, defSpeed) * 0.15; }
    function pitVal(p) { return num(p.control, 40) * 0.5 + num(p.stuff, 40) * 0.5; }
    function byDesc(fn) { return function (a, b) { return fn(b) - fn(a); }; }

    // 구단 기본 라인업·투수진(같은 구단은 매번 같은 구성)
    var staff = Object.create(null);
    league.clubs.forEach(function (c) {
      var r = rosterById[c.id];
      var bats = r.filter(function (p) { return !p.isP; }).sort(byDesc(batVal)).slice(0, E.lineup);
      var sp = r.filter(function (p) { return p.isP && p.role === 'SP'; }).sort(byDesc(pitVal)).slice(0, E.rotation);
      var rp = r.filter(function (p) { return p.isP && p.role !== 'SP'; }).sort(byDesc(pitVal)).slice(0, E.bullpen);
      if (!sp.length) sp = r.filter(function (p) { return p.isP; }).slice(0, E.rotation);
      if (!rp.length) rp = sp.slice();
      var arms = r.filter(function (p) { return p.isP && p.role !== 'SP'; }).sort(byDesc(pitVal));
      staff[c.id] = { bats: bats, sp: sp, rp: rp, arms: arms.length ? arms : rp,
        bench: r.filter(function (p) { return !p.isP; }).sort(byDesc(batVal)).slice(E.lineup, 16),
        // 임시 선발: 6번째 이후 선발 자원. 모자라면 9번째 이후 구원투수를 쓴다.
        spare: r.filter(function (p) { return p.isP && p.role === 'SP' && sp.indexOf(p) < 0; }).sort(byDesc(pitVal)).slice(0, 4) };
      // 임시 선발을 맡는 구원투수는 불펜에서 빼서 두 보직의 이닝이 한 명에게 겹치지 않게 한다.
      if (staff[c.id].spare.length < 4 && arms.length > 8) staff[c.id].spare = staff[c.id].spare.concat(arms.splice(8, 4 - staff[c.id].spare.length));
    });
    // 리그 선수의 부상·2군 공백: 시즌 씨앗과 선수 id로 정해지는 한 번의 결장 기간. 난수 흐름은 건드리지 않는다.
    //  실제 규정타석 타자는 시즌마다 평균 52명, 규정이닝 투수는 20명뿐이라 주전이 전 경기를 뛰면 최다 기록이 부풀려진다.
    var rotOf = Object.create(null), closerOf = Object.create(null);
    Object.keys(staff).forEach(function (id) { staff[id].sp.forEach(function (p, i) { rotOf[p.id] = i; }); if (staff[id].arms[0].role !== 'SP') closerOf[staff[id].arms[0].id] = true; });
    function absent(p, key, gameNo) {
      var A = E.absence; if (!A || key == null) return false;
      // 선발은 순번이 뒤로 갈수록 부상·2군행이 잦고 길다(rotShare·rotLen, 1선발부터)
      var rot = p.isP && A.rotShare ? num(rotOf[p.id], -1) : -1;
      var share = rot >= 0 ? A.rotShare[rot] : closerOf[p.id] ? num(A.closerShare, A.pitShare) : p.isP ? A.pitShare : A.batShare, h = hashStr('out:' + key + ':' + p.id);
      if ((h % 1000) / 1000 >= share) return false;
      var from = hashStr('from:' + key + ':' + p.id) % 130, len = (A.min + hashStr('len:' + key + ':' + p.id) % (A.max - A.min + 1)) * (rot >= 0 ? A.rotLen[rot] : 1);
      return gameNo >= from && gameNo < from + len;
    }
    function fit(list, key, gameNo, need) {
      var ok = list.filter(function (p) { return !absent(p, key, gameNo); });
      return ok.length >= need ? ok : list;
    }
    // 정규시즌 투수 분업: 구원투수를 능력 순으로 마무리·셋업·필승조·추격조·롱릴리프·패전조에 배치한다.
    //  자리를 비운 투수의 보직은 다음 투수가 이어받고, 연투를 피하려고 하루 avail 비율만 대기한다(난수 흐름은 건드리지 않음).
    var PEN = E.pen || { size: 8, avail: 1, reliefOuts: 3, longOuts: 6, order: {} };
    function penFor(box, key, gameNo, starter) {
      if (key == null) return box.rp.map(function (p) { return { p: p, slot: null }; });
      var on = box.arms.filter(function (p) { return p !== starter && !absent(p, key, gameNo); });
      if (on.length < 7) on = box.arms.filter(function (p) { return p !== starter; });   // 명단이 얇은 구단(해외 등)은 결장 없이 나눠 맡아 한 명에게 몰리지 않게
      on = on.slice(0, PEN.size);
      var thin = on.length < PEN.size && on.length > 3;   // 투수가 모자란 구단은 추격조 이하 보직을 날마다 돌려 맡는다
      var pen = on.map(function (p, i) {
        return { p: p, slot: thin && i >= 3 ? 3 + (i - 3 + gameNo) % (on.length - 3) : i === 3 || i === 4 ? 3 + (i - 3 + gameNo) % 2 : i,   // 추격조 둘은 번갈아 먼저 나간다
          tired: hashStr('pen:' + key + ':' + p.id + ':' + gameNo) % 100 >= (i === 0 ? num(PEN.closerAvail, PEN.avail) : i <= 2 ? num(PEN.setupAvail, PEN.avail) : PEN.avail) * 100 };
      });
      // 2군을 오가는 마지막 투수: 가끔 올라와 점수 차가 큰 경기를 맡는다(보직 8)
      [2, 3].forEach(function (k) {
        var up = box.spare[k];
        if (up && up !== starter && !absent(up, key, gameNo) && hashStr('up:' + key + ':' + up.id + ':' + gameNo) % 100 < num(PEN.callUp, 0) * 100) pen.push({ p: up, slot: 8, tired: false });
      });
      return pen;
    }
    // 상황(이닝, 수비 팀 리드)에 맞는 보직 순서
    function penSpot(inning, lead) {
      if (lead >= 1 && lead <= 3) return inning >= E.innings ? 'save' : inning >= 8 ? 'setup' : inning >= 6 ? 'win' : 'long';
      if (inning >= E.innings && lead === 0) return 'tie';
      if (inning <= 5) return 'long';
      return lead >= -3 && lead <= 0 ? 'chase' : 'mop';
    }
    // 대기 투수 중에서 하나를 골라 목록에서 뺀다. 보직이 없는 목록(가을야구·이벤트)은 앞에서부터 쓴다.
    function pickArm(pen, inning, lead) {
      if (!pen.length) return null;
      if (pen[0].slot == null) return pen.shift();
      var order = PEN.order[penSpot(inning, lead)] || [], best = 0, bestAt = Infinity;
      pen.forEach(function (x, i) {
        var at = order.indexOf(x.slot); if (at < 0) at = 50 + x.slot;
        if (x.tired) at += 100;
        if (at < bestAt) { bestAt = at; best = i; }
      });
      return pen.splice(best, 1)[0];
    }
    function closerReady(pen, inning, lead) {
      return inning >= E.innings && lead >= 1 && lead <= 3 && pen.some(function (x) { return x.slot === 0 && !x.tired; });
    }
    // 등판 하나의 아웃 수: 5회 이전에 나온 투수만 길게 던진다.
    function reliefOuts(inning, lead) { return inning <= 5 ? PEN.longOuts : lead != null && Math.abs(lead) > 3 ? num(PEN.mopOuts, PEN.reliefOuts) : PEN.reliefOuts; }
    // 선발 순번별 가감(1선발은 더 길게, 5선발은 짧게)
    function byRot(list, p) { return list && p && rotOf[p.id] != null ? num(list[rotOf[p.id]], 0) : 0; }
    // mineEvery: 내 선수가 선발 순번을 맡는 간격. 그 차례를 뺀 나머지 경기를 팀 선발이 차례로 나눈다(1선발이 한 번도 못 나오던 문제).
    function starterFor(box, key, gameNo, mineEvery) {
      var g = gameNo || 0, sp = box.sp, own = mineEvery > 1 ? g % mineEvery === 0 : false;
      if (key == null) return sp[g % sp.length];
      if (mineEvery > 1) {
        if (own) return box.spare[Math.floor(g / mineEvery) % Math.max(1, Math.min(3, box.spare.length))] || sp[sp.length - 1];   // 내 선수가 쉬는 날의 임시 선발
        g -= Math.floor(g / mineEvery) + 1;
        if (mineEvery === sp.length) sp = sp.slice(0, -1);
      }
      var p = sp[g % sp.length];
      if (!absent(p, key, gameNo || 0)) return p;
      // 빠진 선발마다 서로 다른 임시 선발이 그 자리를 맡는다. 임시 선발이 모자라면 결장 없이 던진다(한 명에게 이닝이 몰리지 않게).
      var out = sp.filter(function (x) { return absent(x, key, gameNo || 0); }).indexOf(p);
      if (!box.spare[out]) return p;
      var turn = Math.min(2, box.spare.length);
      return out >= turn ? box.spare[out] : box.spare[(out + Math.floor((gameNo || 0) / 30)) % turn];   // 한 달마다 임시 선발 순서를 바꿔 나눠 맡는다
    }

    // 리그 선수 구종: 기본 구종 + 구위에 따라 몇 개 더(선수 id로 고정)
    function leaguePitches(p) {
      var L = E.leaguePitches || { base: ['ff'], extra: [], per: 99 };
      var st = num(p.stuff, 50), out = L.base.filter(function (id) { return PINFO[id]; }).map(function (id) { return { id: id, lv: st }; });
      var extra = Math.min(L.extra.length, Math.floor(st / L.per)), h = hashStr(String(p.id));
      for (var i = 0; i < extra; i++) {
        var id = L.extra[(h + i * 7) % L.extra.length];
        if (PINFO[id] && !out.some(function (x) { return x.id === id; })) out.push({ id: id, lv: st - 5 });
      }
      return out;
    }

    function batterOf(p, me) {
      var shared=globalThis.SignatureStatProfile, model=!me&&shared?.careerRunningOf(p), legacy=num(p.speed,defSpeed);
      var exact=model?Object.assign({},p,{dbId:p.rankCardKey||p.dbId}):p;
      var out={ id: p.id, pos:p.pos||p.position||'DH', me: !!me, contact: num(p.contact, 40), power: num(p.power, 40), speed:model?shared.movementSpeed(p,legacy,model):legacy, statProfile:p.statProfile||{v:1,stats:globalThis.N9CareerStat.derive(exact)} };
      if(model)out.runningModel=model;
      return out;
    }
    function pitcherOf(p, me, pitches) {
      var list = (pitches || leaguePitches(p)).filter(function (x) { return x && !x.off && PINFO[x.id]; });
      if (!list.length) list = [{ id: PT.list[0].id, lv: num(p.stuff, 50) }];
      return { id: p.id, me: !!me, control: num(p.control, 40), stuff: num(p.stuff, 40), velo: clamp(num(p.velo, 140), 110, 170), stamina:num(p.stamina,70),pc: 0, outs: 0, pitches: list, log: Object.create(null), statProfile:p.statProfile||{v:1,stats:globalThis.N9CareerStat.derive(p)} };
    }
    function meBatter(s, player) {
      var b=batterOf({ id: 'me', contact: s.contact, power: s.power, speed: s.speed,pos:player&&player.position,statProfile:player&&player.statProfile },true);
      b.gearSteal=clamp(num(player&&player.careerGear&&player.careerGear.steal,0),0,.10);
      return b;
    }
    function mePitcher(s, player) { return pitcherOf({ id: 'me', control: s.control, stuff: s.stuff, velo: s.velo,stamina:Number.isFinite(s.stamina)?s.stamina:player&&player.stamina,statProfile:player&&player.statProfile }, true, player && player.pitches); }

    // ---- 공 하나 (컴퓨터·직접 플레이 공통) ----
    function gauss(rng) { return rng.normal(0, 1); }
    function inZone(x, y) { return Math.abs(x) <= E.zoneX && y >= E.zoneLow && y <= E.zoneHigh; }
    function nearZone(x, y) { return Math.abs(x) <= 0.38 && y >= 0.29 && y <= 1.21; }
    function aimSd(pit) {
      var fat = Math.max(0, pit.pc - E.fatigueFrom) / 100*(1-(num(pit.stamina,70)-70)*.003);
      var tempo=globalThis.N9CareerStat.value(pit,'tempo');
      return 0.03 + Math.max(0, 100 - pit.control) * 0.0021 + fat * 0.05*(1-(tempo-70)*.002);
    }
    function timingWindow(c, S) { return BAL.win * (0.10 + c * 0.0012) * Math.max(0.2, 1.1 - S * 0.002); }

    // 구종 고르기: 포심 가중치 firstShare, 구종 능력(lv)이 높을수록 자주, 2스트라이크면 변화구를 조금 더
    function selectPitch(rng, pit, strikes) {
      var w = pit.pitches.map(function (x) {
        var info = PINFO[x.id], v = (x.id === 'ff' ? num(PT.firstShare, 1.5) : 1) * Math.pow(Math.max(20, num(x.lv, 50)) / 60, 2);
        if (strikes >= 2 && info.brk) v *= 1.3;
        return v;
      });
      return pit.pitches[rng.weighted(w)];
    }

    // 조준점(컴퓨터): 볼카운트에 따라 존 안/밖
    function aiAim(rng, balls, strikes, around) {
      var zoneAim = clamp(E.zoneAim + E.zoneAimBall * balls - E.zoneAimStrike * strikes - (around || 0), 0.2, 0.95);
      if (rng.chance(zoneAim)) return { x: (rng.next() * 2 - 1) * E.zoneX * 0.85, y: E.zoneLow + rng.next() * (E.zoneHigh - E.zoneLow) };
      var side = rng.chance(0.5) ? 1 : -1;
      return { x: side * (E.zoneX + rng.next() * 0.16), y: 0.3 + rng.next() * 0.95 };
    }

    // 실제 공: 조준점 + 제구 흩어짐, 구종 구속·변화구 여부·구위 보정
    function throwPitch(rng, pit, pick, aim) {
      pit.pc++;
      var fat = Math.max(0, pit.pc - E.fatigueFrom) / 100*(1-(num(pit.stamina,70)-70)*.003), sd = aimSd(pit), info = PINFO[pick.id];
      var x = aim.x + gauss(rng) * sd, y = aim.y + gauss(rng) * sd;
      var velo = Math.round(pit.velo + num(info.dv, 0) - fat * 3);
      var S = clamp(pit.stuff + (num(pick.lv, 60) - 60) * num(PT.stuffPerLv, 0), 1, 120);
      if (pit.me) { var l = pit.log[pick.id] || (pit.log[pick.id] = { n: 0, v: 0 }); l.n++; l.v += velo; }
      return { id: pick.id, label: info.label, x: x, y: y, ax: aim.x, ay: aim.y, velo: velo, brk: !!info.brk, S: S, zone: inZone(x, y), near: nearZone(x, y), D: 17.2 / (velo / 3.6) };
    }

    // 자동으로 진행하는 타석에서만 쓰는 타자 능력치. knee를 넘는 몫은 keep만큼, low에 못 미치는 몫은 keepLow만큼만 반영해
    //  최고 능력치도 실제 최고 기록 부근에 머물고, 하위 타선도 실제 리그 평균만큼 친다.
    //  직접 플레이(live)는 원래 능력치를 그대로 쓴다.
    var AU = E.auto || {};
    function bend(v, k) { return !k ? v : k.top && v > k.top ? Math.min(num(k.max, 999), bend(k.top, k) + (v - k.top) * k.keepTop) : v > k.knee ? k.knee + (v - k.knee) * k.keep : v < k.low ? k.low - (k.low - v) * k.keepLow : v; }
    // 구위: 좋은 투수(from 이상)는 맞혀 잡는 힘을 gain만큼 더 쳐 준다.
    function stuffGain(v) { var k = AU.stuff; return k && k.from ? Math.min(num(k.gainMax, 0), Math.max(0, v - k.from) * num(k.gain, 0)) : 0; }
    function autoStuff(v) { return bend(v, AU.stuff) + stuffGain(v) - Math.max(0, v - 95) * num(AU.stuff && AU.stuff.taper, 0); }
    function autoBat(bat) {
      return Object.assign({}, bat, { contact: bend(clamp(bat.contact, 1, 140), AU.contact), power: bend(bat.power, AU.power) });
    }
    // 강타자와는 승부를 피하고(볼넷 증가), 제구가 아주 좋은 투수는 존을 더 자주 노린다.
    function autoAim(rng, bat, pit, balls, strikes) {
      return aiAim(rng, balls, strikes, Math.max(0, bat.power - num(AU.aroundFrom, 999)) * num(AU.around, 0) - Math.min(num(AU.zoneMax, 1), Math.max(0, pit.control - num(AU.zoneFrom, 999)) * num(AU.zone, 0)));
    }
    // 컴퓨터 타자의 스윙 여부
    function aiSwings(rng, bat, p, balls, strikes) {
      var three = balls >= 3 && strikes < 2;
      var ps = p.zone ? (0.8 + 0.08 * strikes - (three ? 0.22 : 0) - (balls === 0 && strikes === 0 ? 0.05 : 0))
        : p.near ? (0.34 + 0.16 * strikes - clamp(bat.contact, 1, 120) * 0.001) : 0.08;
      return rng.chance(clamp(ps, 0, 0.97));
    }
    // 컴퓨터 타자의 타이밍 오차(초, +는 늦음)
    function aiTiming(rng, bat, p) {
      var c = clamp(bat.contact, 1, 120), w = timingWindow(c, p.S);
      return gauss(rng) * w * (E.aiSd + (p.S - c) * E.aiSdK) * (1 + (p.velo - 140) * 0.006);
    }

    // 스윙 결과: dt(초). 반환 { kind: 'inplay'|'foul'|'whiff', res, how, type, q }
    function swingAt(rng, bat, p, dt, auto) {
      var c = clamp(bat.contact, 1, 120), w = timingWindow(c, p.S), ad = Math.abs(dt), wF = w * BAL.wF;
      if (dt <= 0.2 && ad < w && (p.zone || (p.near && rng.chance(0.7)))) {
        var q = 1 - ad / w;
        if (!p.zone) q *= 0.7;
        if (rng.chance(0.05 - q * 0.08)) return { kind: 'foul', q: q };
        var K = Object.assign({}, BAL, { pv: p.velo, carry: 1, spK: (bat.speed - 55 + (globalThis.N9CareerStat.value(bat,'acceleration')-70)*.10) / 45, ifQ: {}, gcCF: 0, gcLF: 0, gcRF: 0 });
        if (auto) { var rg = num(AU.range, 1) * Math.exp(-num(AU.day, 0) * num(auto.form, 0)); K.rangeIF = BAL.rangeIF * rg; K.ofRangeLD = BAL.ofRangeLD * rg; K.ofRangeFB = BAL.ofRangeFB * rg; }
        if(auto&&auto.def){
          var defenders=auto.def.lineup||[], ns=globalThis.N9CareerStat, at=function(k){return k==='P'?auto.def.pitcher:defenders.find(function(x){return x.pos===k;});};
          function v(k,key){var row=at(k);return row?ns.value(row,key):70;}
          K.fRate=function(k){return 1+(v(k,'fieldRange')-70)*.0018+(v(k,'fieldReaction')-70)*.0012+(v(k,'acceleration')-70)*.001;};
          K.armAt=function(k,base){return base*(1+(v(k,'throwPower')-70)*.002);};
          K.reactionAt=function(k,base){return Math.max(.02,base*(1-(v(k,'fieldReaction')-70)*.003));};
          K.catchAt=function(k,margin){return margin+(v(k,'catching')-70)*.025;};
        }
        var h = real.bipJudge(q, num(bat.power, 40) / 100, c / 100, (auto ? autoStuff(p.S) : p.S) / 100, K, function () { return rng.next(); }, function () { return gauss(rng); });
        return { kind: 'inplay', res: h.res, how: h.how, type: h.type, fielder: h.fielder, q: q, h: h };
      }
      if (dt <= 0.2 && ad < wF && p.near) {
        var x = (ad - w) / (wF - w);
        var pf = clamp(BAL.fcB - BAL.fcX * x + (c - 60) * BAL.fcC - (p.S - 60) * BAL.fcS - (p.brk ? BAL.fcBrk : 0), 0.05, 0.95);
        if (rng.chance(auto ? pf * num(AU.foul, 1) : pf)) return { kind: 'foul' };
      }
      return { kind: 'whiff' };
    }

    // 한 타석(컴퓨터끼리). 직접 플레이는 live()가 같은 함수를 공 하나씩 부른다.
    //  pit.trace(배열)를 주면 공마다 { id, x, y, v, k(B 볼·S 루킹·W 헛스윙·F 파울·X 타격·H 사구), dt, h(타구) }를 남긴다. 난수와 결과는 달라지지 않는다.
    function plateAppearance(rng, bat, pit, form, def) {
      var balls = 0, strikes = 0, tr = pit.trace;
      function note(p, k, dt, h) { if (tr) tr.push({ id: p.id, x: p.x, y: p.y, v: p.velo, k: k, dt: dt || 0, h: h || null }); }
      bat = autoBat(bat);
      if (form) { bat.contact = Math.max(20, bat.contact + form * num(AU.dayContact, 0)); bat.power = Math.max(20, bat.power + form * num(AU.dayPower, 0)); }
      var hbpP = E.hbpBase + Math.max(0, 70 - pit.control) * E.hbpPerCtl;
      if (rng.chance(hbpP)) { pit.pc += 1 + rng.int(0, 3); return { res: 'HBP' }; }
      for (var n = 0; n < 20; n++) {
        var p = throwPitch(rng, pit, selectPitch(rng, pit, strikes), autoAim(rng, bat, pit, balls, strikes));
        if (!aiSwings(rng, bat, p, balls, strikes)) {
          note(p, p.zone ? 'S' : 'B');
          if (p.zone) { strikes++; if (strikes >= 3) return { res: 'K', looking: true }; }
          else { balls++; if (balls >= 4) return { res: 'BB' }; }
          continue;
        }
        var dt = aiTiming(rng, bat, p) * num(AU.sd, 1) * (1 + stuffGain(p.S) * num(AU.sdGain, 0)), r = swingAt(rng, bat, p, dt, { form: form || 0,def:def });
        note(p, r.kind === 'inplay' ? 'X' : r.kind === 'foul' ? 'F' : 'W', dt, r.h);
        if (r.kind === 'inplay') return { res: r.res, how: r.how, type: r.type, fielder: r.fielder };
        if (r.kind === 'foul') { if (strikes < 2) strikes++; continue; }
        strikes++;
        if (strikes >= 3) return { res: 'K' };
      }
      return { res: 'OUT', how: 'GO', type: 'gb' };
    }

    // ---- 주자 진루 (밸런스 숫자는 tuning.engine.run) ----
    function advance(rng, st, ev, batter) {
      var R = E.run, B = st.bases, runs = [], outs = 0, dp = false, tp = false, sf = false;
      var spd = function (r) { return r ? (r.speed - 55 + (globalThis.N9CareerStat.value(r,'acceleration')-70)*.10) / 45 : 0; };
      function score(r) { if (r) runs.push(r); }
      var res = ev.res;
      if (res === 'BB' || res === 'HBP') {
        if (B[0]) { if (B[1]) { if (B[2]) score(B[2]); B[2] = B[1]; } B[1] = B[0]; }
        B[0] = batter;
      } else if (res === 'HR') {
        score(B[2]); score(B[1]); score(B[0]); score(batter); B[0] = B[1] = B[2] = null;
      } else if (res === '3B') {
        score(B[2]); score(B[1]); score(B[0]); B[0] = B[1] = null; B[2] = batter;
      } else if (res === '2B') {
        score(B[2]); score(B[1]); var r1 = B[0]; B[0] = B[1] = B[2] = null;
        if (r1) { if (rng.chance(clamp(R.firstHomeOn2B + spd(r1) * R.speedK, 0.05, 0.95))) score(r1); else B[2] = r1; }
        B[1] = batter;
      } else if (res === '1B') {
        score(B[2]); var a2 = B[1], a1 = B[0]; B[0] = B[1] = B[2] = null;
        if (a2) { if (rng.chance(clamp(R.secondHomeOn1B + spd(a2) * R.speedK, 0.05, 0.95))) score(a2); else B[2] = a2; }
        if (a1) { if (!B[2] && rng.chance(clamp(R.firstThirdOn1B + spd(a1) * R.speedK, 0.02, 0.9))) B[2] = a1; else B[1] = a1; }
        B[0] = batter;
      } else if (res === 'K') {
        outs = 1;
      } else {
        outs = 1;
        var ground = ev.type === 'gb' || ev.how === 'GO' || ev.how === 'GB';
        if (ground) {
          // v10 수비 판정: 만루면 홈 포스부터(되면 포수 1루 송구 병살), 1·2루 병살은 3루를 직접 찍고 2루·1루로도 던짐,
          //  무사 1·2루 이상 병살은 내야 사령관이 있다고 보고 R.triple(0.33%)로 삼중살
          var hf = R.homeForce == null ? 0.8 : R.homeForce, tri = R.triple == null ? 0.0033 : R.triple;
          if (B[0] && B[1] && B[2] && st.outs < 2 && rng.chance(hf)) {
            outs = 1; B[2] = B[1]; B[1] = B[0]; B[0] = batter;
            if (rng.chance(clamp((R.homeDP == null ? 0.45 : R.homeDP) - spd(batter) * R.speedK, 0.05, 0.9))) {
              dp = true; outs = 2; B[0] = null;
              if (st.outs === 0 && rng.chance(tri)) { outs = 3; tp = true; B[0] = B[1] = B[2] = null; }
            }
          } else if (B[0] && st.outs < 2 && rng.chance(clamp(R.dp - spd(batter) * R.speedK, 0.05, 0.9))) {
            dp = true; outs = 2;
            if (st.outs === 0 && B[1] && rng.chance(tri)) { outs = 3; tp = true; B[0] = B[1] = B[2] = null; }
            else if (B[1] && !B[2] && rng.chance(R.thirdDP == null ? 0.25 : R.thirdDP)) {   // 3루를 찍고 2루(타자 1루) 또는 1루(1루 주자 2루)
              if (rng.chance(0.65)) { B[1] = null; B[0] = batter; } else { B[1] = B[0]; B[0] = null; }
            } else {
              B[0] = null;
              if (st.outs === 0) { if (B[2]) score(B[2]); B[2] = B[1]; B[1] = null; }
            }
          } else if (st.outs < 2) {
            if (B[2] && rng.chance(R.thirdHomeOnGround)) { score(B[2]); B[2] = null; }
            if (B[1] && !B[2]) { B[2] = B[1]; B[1] = null; }
            if (B[0] && !B[1]) { B[1] = B[0]; B[0] = null; }
          }
        } else if (ev.how !== 'IF' && st.outs < 2) {
          if (B[2] && rng.chance(clamp(R.sacFly + spd(B[2]) * R.speedK, 0.05, 0.95))) { score(B[2]); B[2] = null; sf = true; }
          if (B[1] && !B[2] && rng.chance(R.tagSecond)) { B[2] = B[1]; B[1] = null; }
        }
      }
      return { runs: runs, outs: outs, dp: dp, tp: tp, sf: sf };
    }

    // ---- 기록 ----
    var season = null;
    function emptyPart(team) { return { team: team || null, bat: emptyBat(), pit: emptyPit(), pitches: {} }; }
    // 몇몇 로스터 ID는 버전마다 재사용될 수 있으므로 다른 선수에게 예전 기록을 붙이지 않는다.
    var rankRoster = hashStr(JSON.stringify(Object.keys(playerById).sort().map(function (id) {
      var p = playerById[id]; return [id, p.club, p.name, p.isP];
    })));
    var RANK_BAT_V1 = ['g','pa','ab','h','d2','d3','hr','rbi','sb','bb','hbp','sf'];
    var RANK_PIT_V1 = ['g','outs','er','h','bb','so'];
    var RANK_BAT = RANK_BAT_V1.concat('so');
    var RANK_PIT = RANK_PIT_V1.concat('r','w','l','hld','sv');
    // 순위표 전용 등판 기록. 승패와 세이브 판정에만 쓰고 경기·내 선수 기록은 바꾸지 않는다.
    function rankTrack(g, side, pitcher, bases) {
      var m=g.rankMeta||(g.rankMeta={stints:[[],[]],win:[null,null],loss:[null,null]});
      var list=m.stints[side], last=list[list.length-1], lead=g.score[side]-g.score[1-side];
      if(last&&last.id===pitcher.id)return;
      if(last)last.exit=lead;
      var occupied=(bases[0]?1:0)+(bases[1]?1:0)+(bases[2]?1:0);
      list.push({id:pitcher.id,save:!!last&&lead>0&&(lead<=3||lead<=occupied+2),tight:lead<=occupied+2,lost:false,exit:null});
    }
    function rankSwing(g,before,off,charge) {
      var m=g.rankMeta;
      if(!m)return;
      var def=1-off, seen=m.stints[def], cur=seen[seen.length-1];
      if(cur&&g.score[off]>=g.score[def])cur.lost=true;
      if(before===off||leader(g)!==off)return;
      var can=m.stints[off], last=can[can.length-1], tm=g.teams[off];
      m.win[off]=last?last.id:(tm.starter||tm.start).id;
      m.loss[def]=charge||(cur&&cur.id);
    }
    function rankDecisions(g) {
      var out=Object.create(null), side=leader(g), m=g.rankMeta;
      if(side<0||!m)return out;
      function give(id,k) { if(id&&g.plines[id])(out[id]||(out[id]={}))[k]=1; }
      var pen=m.stints[side], first=pen[0], last=pen[pen.length-1], win=m.win[side];
      if(first&&first.id===win&&g.plines[win].outs<E.winOuts&&pen.length>1) {
        var best=pen.slice(1).filter(function(x){return g.plines[x.id]&&g.plines[x.id].outs>0;});
        best.sort(function(a,b){
          var A=g.plines[a.id], B=g.plines[b.id];
          return (B.outs-3*B.er)-(A.outs-3*A.er);
        });
        win=(best[0]||pen[1]).id;
      }
      give(win,'w');give(m.loss[1-side],'l');
      pen.slice(1).forEach(function(x) {
        var line=g.plines[x.id];
        if(!line||!line.outs||x.id===win||x.lost)return;
        if(x===last&&(x.save&&(x.tight||line.outs>=3)||line.outs>=9))   // 3점 차 세이브는 1이닝 이상 던져야 한다
         give(x.id,'sv');
        else if(x!==last&&x.save&&x.exit>0)give(x.id,'hld');
      });
      return out;
    }
    function emptyRanking() { return { games: 0, teams: Object.create(null), bat: Object.create(null), pit: Object.create(null) }; }
    var ranking = null;
    function newSeason() { season = { env: { bat: emptyBat(), pit: emptyPit() }, parts: [], post: emptyPart(null) }; ranking = emptyRanking(); }
    // 상세 시뮬의 통계와 점수 전용 경기 재현은 서로 다른 저장소에 기록한다.
    function rankCollect(home, away, g) { collectRankBox(ranking,home,away,g); }
    function collectRankBox(dst,home,away,g) {
      dst.games++;
      [home,away].forEach(function (k) { dst.teams[k]=(dst.teams[k]||0)+1; });
      var decisions=rankDecisions(g);
      function take(lines, dst, keys, pitch) {
        Object.keys(lines).forEach(function (id) {
          if (id !== 'me' && !has(playerById, id)) return;
          var raw = lines[id], row = dst[id] || (dst[id] = zero(keys));
          keys.forEach(function (k) { if(dst===ranking&&ranking.legacy&&!(pitch?RANK_PIT_V1:RANK_BAT_V1).includes(k))return; row[k] += k === 'g' ? 1 : pitch&&['w','l','hld','sv'].includes(k) ? num(decisions[id]&&decisions[id][k],0) : num(raw[k], 0); });
        });
      }
      take(g.lines,dst.bat,RANK_BAT);
      take(g.plines,dst.pit,RANK_PIT,true);
    }
    // Reconstruct box scores for the *recorded* regular-season scoreboards only.
    // This has its own RNG, ledger, and score-constrained inning transitions;
    // nothing here can reroll a winner or add to a career save.
    var rankLineup = Object.create(null), rankReplay = null;
    // Replayed NPC lines only. League baselines reflect the 2024–26 official stat tables,
    // not the current season score generator or stored real-game records.
    var RANK_ENV = {
      dom: { contact:.136, hr:.0445, power:.00130, powerElite:.0017, walk:.060, k:.183, stuff:75, control:72, steal:2.75 },
      jp:  { contact:.105, hr:.028, power:.00072, powerElite:.00090, walk:.050, k:.198, stuff:85, control:82, steal:3 },
      us:  { contact:.106, hr:.046, power:.00126, powerElite:.00155, walk:.055, k:.222, stuff:85, control:82, steal:2.7 }
    };
    function rankEnv(id) { return id.charAt(0)==='j'?RANK_ENV.jp:id.charAt(0)==='u'?RANK_ENV.us:RANK_ENV.dom; }
    var rankBatters=Object.create(null);
    function rankRunner(p) {
      if(Number.isFinite(p.speed))return batterOf(p);
      // Legacy domestic cards omit run speed. Estimate only inside replay, using role,
      // body of known player ratings and stable spread, not inventing roster attributes.
      var pos=p.pos||'', spread=(hashStr('run:'+p.id)%25)-12;
      var score=/^(CF|SS|2B)$/.test(pos)?70:/^(LF|RF|OF|3B)$/.test(pos)?60:48;
      return batterOf(Object.assign({},p,{speed:clamp(score+spread+(score>=70&&p.power<48?4:0),34,90)}));
    }
    league.clubs.forEach(function (c) {
      rankLineup[c.id] = rosterById[c.id].filter(function (p) { return !p.isP; }).sort(byDesc(batVal)).slice(0, 16);
    });
    league.players.forEach(function(p) { if(!p.isP)rankBatters[p.id]=rankRunner(p); });
    function rankRng(seed) {
      var n = hashStr(seed);
      function next() {
        n = n + 0x6d2b79f5 | 0;
        var t = Math.imul(n ^ n >>> 15, n | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
      }
      return {next:next,chance:function (v) { return next()<v; }, int:function(a,b) { return a+Math.floor(next()*(b-a+1)); }};
    }
    function rankTeam(id, games, rng, key) {
      var RK=E.rank||{};
      var ranked = fit(rankLineup[id] || [], key, games, 9), box = staff[id];
      if (ranked.length < 9 || !box || !box.sp.length) return null;
      var lineup=ranked.slice(0,9), bench=ranked.slice(9), vac=[];
      for (var i=0;i<lineup.length;i++) {
        if (bench.length && rng.chance(i<5 ? .02 + (hashStr('rest:'+lineup[i].id)%8)*num(RK.restSpread,.011) : .12 + (hashStr('rest:'+lineup[i].id)%10)*.013)) vac.push(i);
      }
      if (vac.length>2) vac.length=2;
      var shelf=bench.slice();
      for (var j=0;j<vac.length&&shelf.length;j++) {
        // Give the best reserve most of the starts without making starters play 144/144.
        var get=Math.min(shelf.length-1,Math.floor(rng.next()*rng.next()*shelf.length));
        lineup[vac[j]]=shelf.splice(get,1)[0];
      }
      var rotation=box.sp, start=starterFor(box,key,games);
      var pen=penFor(box,key,games,start);
      var env=rankEnv(id);
      return { lineup:lineup.map(function(p){return rankBatters[p.id];}), idx:0, start:start, current:start, pen:pen, env:env,
        startLimit: clamp(Math.round(num(RK.startBase,16)+(pitVal(start)-env.stuff)*num(RK.startPer,.22)+(num(start.stamina,66)-66)*num(RK.startStamina,.10)+byRot(RK.startByRot,start)+rng.int(-5,4)),10,num(RK.startMax,23)), reliefLimit:3,
        nPitch:0, nOuts:0, nRuns:0 };
    }
    function splitRankRuns(rng, runs, frames, def) {
      var a=Array(frames).fill(0), last=-1, weights=[], total=0;
      // The scoreboard remains fixed. Choose which pitching workloads contain those runs:
      // top starters sustain scoreless innings more often; weaker staffs absorb more rallies.
      var bend=clamp((pitVal(def.start)-def.env.stuff)*.052,-.47,.53);
      var predicted=Math.round(def.startLimit/3);
      for(var j=0;j<frames;j++) {
        var w=j<predicted ? 1-bend+Math.max(0,j-3)*.08 : 1+bend*1.6;
        total+=w;weights.push(total);
      }
      for (var i=0;i<runs;i++) {
        var slot=last;
        if(!(last>=0&&a[last]<5&&rng.chance(.47))) {
          var x=rng.next()*total;slot=0;while(slot+1<frames&&x>=weights[slot])slot++;
        }
        a[slot]++; last=slot;
      }
      return a;
    }
    function rankPA(rng, b, p, wear, env, room, occupied) {
      var x=rng.next(), c=b.contact-66, pow=b.power-65, ctl=num(p.control,env.control)-env.control, stuff=num(p.stuff,env.stuff)-env.stuff;
      var bb=clamp(env.walk+c*.00035-ctl*.001+wear*.001, .033,.135);
      var one=clamp(env.contact+c*(c>0?num((E.rank||{}).highContact,.00181):.00181)-Math.max(0,pow-10)*num((E.rank||{}).sluggerSingles,0)-stuff*.00070+wear*.0012,.065,.266);
      var two=clamp(.047+pow*.00056+c*.00032,.018,.096);
      var three=clamp(.003+(b.speed-52)*.00013,.001,.011);
      var hr=clamp(env.hr+pow*env.power+Math.max(0,b.power-82)*env.powerElite-stuff*.00040+wear*.0008,.003,.163);
      if(room>occupied)hr*=occupied?1.42:1.87;
      var k=clamp(env.k-c*.00145+stuff*.0045+Math.max(0,stuff-7)*.0013-wear*.0011,.080,.365);
      if((x-=bb)<0)return {res:'BB'};
      if((x-=.008)<0)return {res:'HBP'};
      if((x-=one)<0)return {res:'1B'};
      if((x-=two)<0)return {res:'2B'};
      if((x-=three)<0)return {res:'3B'};
      if((x-=hr)<0)return {res:'HR'};
      if((x-=k)<0)return {res:'K'};
      return rng.chance(.59)?{res:'OUT',how:'GO',type:'gb'}:{res:'OUT',how:'FO',type:'fb'};
    }
    function rankFallback(rng, st, b, remaining) {
      // Only used when bounded random sampling cannot enter a legal score state.
      // A baseball sequence, not manufactured walk/strikeout totals.
      if(remaining<=0)return rng.chance(.23)?{res:'K'}:{res:'OUT',how:'IF',type:'fb'};
      if(st.bases[2])return {res:remaining===1&&st.bases[1]?'BB':'1B'};
      if(st.bases[1]&&!st.bases[0])return rng.chance(.68)?{res:'2B'}:{res:'BB'};
      if(!st.bases.some(Boolean)&&b.power>=72&&rng.chance(.60))return {res:'HR'};
      return {res:'BB'};
    }
    function rankHalf(rng, g, side, target, walkoff, inning) {
      var off=g.teams[side], def=g.teams[1-side];
      function relieve() {
        def.current=pickArm(def.pen,inning,g.score[1-side]-g.score[side]).p;
        def.nPitch=0;def.nOuts=0;def.nRuns=0;def.reliefLimit=reliefOuts(inning,g.score[1-side]-g.score[side]);
      }
      if(def.current!==def.start&&def.pen.length&&def.nOuts>=def.reliefLimit||closerReady(def.pen,inning,g.score[1-side]-g.score[side]))relieve();
      var st={outs:0,bases:[null,null,null]}, runs=0, took=0;
      while(st.outs<3 && !(walkoff && runs>=target)) {
        var p=def.current, first=p===def.start;
        // Rotate eligible starters and relievers; earlier arms keep their plate outcomes.
        if(def.pen.length && (first ? def.nOuts>=def.startLimit || def.nPitch>=101 || def.nRuns>=6 : def.nOuts>=def.reliefLimit || def.nPitch>=32)) {
          relieve();p=def.current;
        }
        rankTrack(g,1-side,p,st.bases);
        var remaining=target-runs, b=off.lineup[off.idx%9], ev, a, trial, tries=0;
        took++;
        // Follow rating-weighted PAs where legal. Never exceed the published team total,
        // and never permit the third out to erase an already-recorded run.
        var occupied=Number(!!st.bases[0])+Number(!!st.bases[1])+Number(!!st.bases[2]);
        for(;tries<8 && took<=22;tries++) {
          ev=rankPA(rng,b,p,Math.max(0,(def.nPitch-65)/5),off.env,remaining,occupied);
          trial={outs:st.outs,bases:st.bases.slice()};a=advance(rng,trial,ev,b);
          if(a.runs.length>remaining || st.outs+a.outs>=3 && a.runs.length!==remaining)continue;
          if(remaining>0 && st.outs===2 && !a.runs.length && st.bases.some(Boolean) &&
             rng.chance(ev.res==='BB'||ev.res==='HBP'?.72:.40))continue;
          break;
        }
        if(tries===8||took>22) {
          ev=rankFallback(rng,st,b,remaining);
          trial={outs:st.outs,bases:st.bases.slice()};a=advance(rng,trial,ev,b);
        }
        off.idx++;st.bases=trial.bases;st.outs+=a.outs;
        var bl=g.lines[b.id]||(g.lines[b.id]=emptyBat()), pl=g.plines[p.id]||(g.plines[p.id]=emptyPit());
        recBat(bl,ev,a);recPit(pl,ev,a);
        a.runs.forEach(function(r) {
          var owner=g.lines[r.id]||(g.lines[r.id]=emptyBat());owner.r++;
          var pitcher=r.id!==b.id && st.onCharge && st.onCharge[r.id];
          if(pitcher&&pitcher!==p.id) {
            var inherited=g.plines[pitcher];if(inherited){inherited.r++;inherited.er++;pl.r--;pl.er--;}
          }
        });
        if(st.bases.indexOf(b)>=0) { if(!st.onCharge)st.onCharge=Object.create(null); st.onCharge[b.id]=p.id; }
        if(!a.outs && st.bases[0] && !st.bases[1] && st.outs<2 &&
           rng.chance(Math.min(.8,stealRateFor(st.bases[0])*off.env.steal))) {
          var r0=st.bases[0], line=g.lines[r0.id];
          if(rng.chance(stealSafeFor(r0,p,def))) {
            line.sb++; st.bases[1]=r0;st.bases[0]=null;
          } else if(st.outs<2) {
            line.cs++;st.bases[0]=null;st.outs++;pl.outs++;def.nOuts++;
          }
        }
        a.runs.forEach(function(r) {
          var before=leader(g);g.score[side]++;
          var charge=(r.id!==b.id&&st.onCharge&&st.onCharge[r.id])||p.id;
          rankSwing(g,before,side,charge);
        });
        runs+=a.runs.length;def.nRuns+=a.runs.length;def.nOuts+=a.outs;
        def.nPitch+=ev.res==='BB'||ev.res==='K' ? rng.int(4,6) : rng.int(1,5);
      }
      return runs;
    }
    function rankBox(home,away,hs,as,seq,counts,seed) {
      var rng=rankRng(seed+'|'+seq+'|'+home+'|'+away+'|'+hs+'|'+as);
      var at=rankTeam(away,counts[away]||0,rng,seed), ht=rankTeam(home,counts[home]||0,rng,seed);
      if(!at||!ht) return null;
      var g={teams:[at,ht],lines:Object.create(null),plines:Object.create(null),score:[0,0]};
      var frames=hs>as ? 8 : 9;
      var road=splitRankRuns(rng,as,9,ht), host=splitRankRuns(rng,hs,frames,at);
      var walkoff=hs===as+1 && rng.chance(num((E.rank||{}).walkoff,.20));
      if(walkoff) {
        var last=7;while(last>0&&!host[last])last--;
        if(host[last]>0){host[last]--;host[8]=1;frames=9;}
        else walkoff=false;
      }
      var earned=[0,0];
      for(var i=0;i<9;i++) {
        earned[0]+=rankHalf(rng,g,0,road[i],false,i+1);
        if(i<frames)earned[1]+=rankHalf(rng,g,1,host[i]||0,walkoff&&i===8,i+1);
      }
      return earned[0]===as&&earned[1]===hs ? g : null;
    }
    function validRankResult(row, teams) {
      return Array.isArray(row)&&row.length===4&&row.every(Number.isInteger)&&row[0]!==row[1]&&
        row[2]>=0&&row[2]<=99&&row[3]>=0&&row[3]<=99&&has(staff,teams[row[0]])&&has(staff,teams[row[1]]);
    }
    function detailedOwn(o) {
      if(!o.stableOwn||!ranking.games||ranking.legacy||!has(staff,o.own))return null;
      var want=Object.create(null), played=0, teams=o.teams, own=o.own;
      o.results.forEach(function(row) {
        if(!validRankResult(row,teams))return;
        var h=teams[row[0]],a=teams[row[1]];
        if(h!==own&&a!==own)return;
        played++; want[h]=(want[h]||0)+1;want[a]=(want[a]||0)+1;
      });
      if(played!==ranking.games||teams.some(function(k){return (want[k]||0)!==(ranking.teams[k]||0);}))return null;
      // Coverage counters alone aren't sufficient if old rows were dropped on import.
      var bx=Object.create(null),px=Object.create(null);
      Object.keys(ranking.bat).forEach(function(k){var p=playerById[k];if(p)bx[p.club]=(bx[p.club]||0)+ranking.bat[k].g;});
      Object.keys(ranking.pit).forEach(function(k){var p=playerById[k];if(p)px[p.club]=(px[p.club]||0)+ranking.pit[k].g;});
      bx[own]=(bx[own]||0)+(ranking.bat.me?ranking.bat.me.g:0);
      px[own]=(px[own]||0)+(ranking.pit.me?ranking.pit.me.g:0);
      if(teams.some(function(k){var n=want[k]||0;return n&&((bx[k]||0)<n*9||(px[k]||0)<n);}))return null;
      return own;
    }
    function replayRanks(o, detailOwn) {
      var list=o.results, teams=o.teams, seed=String(o.seed), key=seed+'|'+teams.join('|')+'|'+(detailOwn||'');
      var r=rankReplay;
      if(!r || r.key!==key || list.length<r.keys.length || r.keys.some(function(row,i) { return row!==JSON.stringify(list[i]); }))
        r=rankReplay={key:key,keys:[],counts:Object.create(null),data:emptyRanking()};
      var dst=r.data;
      for(var i=r.keys.length;i<list.length;i++) {
        var row=list[i];r.keys.push(JSON.stringify(row));
        if(!validRankResult(row,teams))continue;
        var h=teams[row[0]],a=teams[row[1]];
        if(h!==detailOwn&&a!==detailOwn){
          var g=rankBox(h,a,row[2],row[3],i,r.counts,seed);
          if(g)collectRankBox(dst,h,a,g);
        }
        [h,a].forEach(function(k){r.counts[k]=(r.counts[k]||0)+1;});
      }
      return dst;
    }
    function joinRankTables(full,partial) {
      var out=emptyRanking();
      out.games=full.games+partial.games;
      [full,partial].forEach(function(src){
        Object.keys(src.teams).forEach(function(k){out.teams[k]=(out.teams[k]||0)+src.teams[k];});
        ['bat','pit'].forEach(function(type){
          Object.keys(src[type]).forEach(function(id){
            if(id==='me')return;
            var dest=out[type][id]||(out[type][id]={});
            addInto(dest,src[type][id]);
          });
        });
      });
      return out;
    }
    function seasonRanks(o) {
      var reconstruct = o && Array.isArray(o.results) && Array.isArray(o.teams);
      var detailOwn=reconstruct?detailedOwn(o):null;
      var replay=reconstruct?replayRanks(o,detailOwn):null;
      var from = reconstruct ? (detailOwn?joinRankTables(replay,ranking):replay) : ranking;
      function rows(src,keys,type) {
        var output=Object.keys(src).map(function (id) {
          var p=playerById[id];
          return { id:id, name:p?p.name:null, team:p?p.club:null, stats:Object.assign({},src[id]) };
        });
        if (reconstruct) {
          var me=zero(keys);
          season.parts.forEach(function (part) { keys.forEach(function (key) { me[key]+=num(part[type][key],0); }); });
          if(me.g)output.push({id:'me',name:null,team:o.own,stats:me});
        }
        return output;
      }
      var out={ games:from.games, teams:Object.assign({},from.teams),
        bat:rows(from.bat,RANK_BAT,'bat'), pit:rows(from.pit,RANK_PIT,'pit') };
      if(reconstruct){out.source='score-replay';out.reconstructed=replay.games;out.detailed=detailOwn?ranking.games:0;}
      return rankAdvanced(out,true);
    }
    // 순위표의 wRC+·WAR·ERA+. 내 선수를 뺀 리그 합계로 환경을 잡으므로 저장한 지난 시즌 순위표에서도 같은 값이 나온다.
    // withMe가 아니면 내 선수 줄은 저장된 값을 그대로 둔다.
    function rankAdvanced(out,withMe) {
      var bat=emptyBat(),pit=emptyPit();
      out.bat.forEach(function(row){if(row.id!=='me')addInto(bat,row.stats);});
      out.pit.forEach(function(row){if(row.id!=='me')addInto(pit,row.stats);});
      if(!withMe&&!pit.r)pit.r=pit.er;   // 압축해 둔 순위표에는 실점이 없다. 순위표 집계에서는 실점과 자책점이 같다
      var ab=upperBat(bat),ap=Object.assign(upperPit(pit),{K:pit.so});
      var env=real.lgOf({bat:{all:ab},pit:{all:ap}});
      // 내 선수의 기존 시즌 기록과 같은 기준을 유지한다. 나머지는 순위표에 집계된 리그 환경을 사용한다.
      var mine=real.lgOf({bat:{all:upperBat(season.env.bat)},pit:{all:upperPit(season.env.pit)}});
      out.bat.forEach(function(row) {
        if(row.id==='me'&&!withMe)return;
        var b=row.stats,w=real.wobaOf(upperBat(b)),ref=row.id==='me'?mine:env;
        if(b.pa>0&&Number.isFinite(w)) {
          var raa=(w-ref.woba)/1.2;
          row.stats.wrcPlus=finite((raa/ref.rpa+1)*100,0);
          row.stats.war=finite((raa*b.pa+20*b.pa/600)/10,2);
        }
      });
      out.pit.forEach(function(row) {
        if(row.id==='me'&&!withMe)return;
        var p=row.stats,ref=row.id==='me'?mine:env;
        if(p.outs>0) {
          var era=p.er*27/p.outs;
          p.eraPlus=finite(era>0?Math.min(999,ref.era/era*100):999,0);
          p.war=finite((ref.era*1.25-era)*p.outs/270,2);
        }
      });
      return out;
    }
    newSeason();
    function partFor(team) {
      var last = season.parts[season.parts.length - 1];
      if (!last || last.team !== team) { last = emptyPart(team); season.parts.push(last); }
      return last;
    }

    function isHit(res) { return res === '1B' || res === '2B' || res === '3B' || res === 'HR'; }
    function recBat(line, ev, adv) {
      line.pa++;
      if (ev.res === 'BB') line.bb++;
      else if (ev.res === 'HBP') line.hbp++;
      else if (adv.sf) line.sf++;
      else {
        line.ab++;
        if (ev.res === 'K') line.so++;
        if (isHit(ev.res)) line.h++;
        if (ev.res === '2B') line.d2++;
        if (ev.res === '3B') line.d3++;
        if (ev.res === 'HR') line.hr++;
      }
      if (adv.dp) line.gidp++;
      line.rbi += adv.dp ? 0 : adv.runs.length;
    }
    function recPit(line, ev, adv) {
      line.tbf++;
      // 이벤트 상황에서 이미 나가 있던 주자(inh)의 득점은 앞 투수 몫이라 이 투수 실점에 넣지 않는다(일반 경기 주자는 inh가 없다)
      var own = adv.runs.filter(function (x) { return !(x && x.inh); }).length;
      line.outs += adv.outs; line.r += own; line.er += own;
      if (ev.res === 'K') line.so++;
      if (ev.res === 'BB') line.bb++;
      if (ev.res === 'HBP') line.hbp++;
      if (isHit(ev.res)) line.h++;
      if (ev.res === 'HR') line.hr++;
    }

    // ---- 내 선수 불펜 등판 ----
    function inRange(v, r) { return Array.isArray(r) && v >= r[0] && v <= r[1]; }
    function reliefReady(g, def, side) {
      var mr = def.meRelief;
      if (!mr || mr.used || def.pitcher.me) return false;
      var spec = mr.spec, lead = g.score[side] - g.score[1 - side];
      if (spec.afterShelled && def.pitcher === def.starter && def.starterRuns >= E.starterHook && g.inning <= 6) return true;
      return inRange(g.inning, spec.inn) && inRange(lead, spec.lead);
    }
    function bringIn(g, def, side, p) {
      def.pitcher = p; p.pc = 0; p.outs = 0; def.cameIn = g.inning;
      def.used.push(p);
      if (p.me && def.meRelief) { def.meRelief.used = true; g.meIn = { side: side, lead: g.score[side] - g.score[1 - side], blown: false }; }
    }
    function nextPen(g, def, side) {
      var x = pickArm(def.pen, g.inning || 1, g.score ? g.score[side] - g.score[1 - side] : 0);
      return x && x.p;
    }
    function maybeChangePitcher(rng, g, def, defSide, st, opts) {
      if (opts.noChange) return;
      var p = def.pitcher;
      // 내 선수 불펜 등판: 이닝 시작(아웃 0, 주자 없음)에 보직 조건이 맞으면
      if (g.score && st.outs === 0 && !st.bases[0] && !st.bases[1] && !st.bases[2] && reliefReady(g, def, defSide)) {
        bringIn(g, def, defSide, def.meRelief.pit); return;
      }
      if (p.me && p.limit) {
        if (p.outs >= p.limit.outs || p.pc >= p.limit.pc) { var n = nextPen(g, def, defSide); if (n) bringIn(g, def, defSide, n); }
        return;
      }
      // 보직이 있는 정규시즌: 이닝이 시작될 때 구원투수를 바꾸고, 세이브 상황에는 마무리를 올린다.
      if (def.staffed && g.score && !p.me && st.outs === 0 && !st.bases.some(Boolean) &&
          (p !== def.starter && (p.outs >= reliefOuts(def.cameIn, g.score[0] - g.score[1]) || def.cameIn > 5 && p.outs >= (Math.abs(g.score[0] - g.score[1]) > 3 ? num(PEN.mopOuts, 2) : num(PEN.freshOuts, 2))) || closerReady(def.pen, g.inning, g.score[defSide] - g.score[1 - defSide]))) {
        var fresh = nextPen(g, def, defSide); if (fresh) bringIn(g, def, defSide, fresh);
        return;
      }
      if (p === def.starter) {
        var tired = p.pc >= (p.me ? E.starterPitches + E.mePitchBonus : def.staffed ? num(AU.starterPitches, E.starterPitches) + num(p.rotAdj, 0) : E.starterPitches);
        var shelled = def.starterRuns >= E.starterHook;
        if (tired || shelled) { var nx = nextPen(g, def, defSide); if (nx) bringIn(g, def, defSide, nx); }
      } else if (p.pc >= (def.staffed ? num(PEN.pitches, E.relieverPitches) : E.relieverPitches)) { var nr = nextPen(g, def, defSide); if (nr) bringIn(g, def, defSide, nr); }
    }

    // 승·패 후보: 리드가 바뀌는 순간 앞선 팀의 현재 투수가 승 후보, 상대 투수가 패 후보
    function leader(g) { return g.score[0] > g.score[1] ? 0 : g.score[1] > g.score[0] ? 1 : -1; }
    function checkLead(g, before, offSide) {
      var now = leader(g);
      if (now === before) return;
      if (now === offSide) { g.winCand[offSide] = g.teams[offSide].pitcher; g.lossCand[1 - offSide] = g.teams[1 - offSide].pitcher; }
      var mi = g.meIn;
      if (mi && mi.side === 1 - offSide && g.teams[1 - offSide].pitcher.me && mi.lead > 0 && g.score[mi.side] <= g.score[offSide]) mi.blown = true;
    }

    // 기록 전용: 기존 타구/주루 결과와 난수 흐름에는 영향을 주지 않는다.
    var AWARD_FIELDERS = ['P','C','1B','2B','3B','SS','LF','CF','RF'];
    function ownField(g, def, k) {
      if (!g.field || !AWARD_FIELDERS.includes(k)) return null;
      if (k === 'P' ? !def.pitcher.me : def.myPosition !== k) return null;
      return g.field[k] || (g.field[k] = { inn: 0, n: 0, out: 0 });
    }
    // ---- 한 이닝 절반 ----
    function halfInning(rng, g, side, opts) {
      opts = opts || {};
      var off = g.teams[side], def = g.teams[1 - side];
      var st = { outs: opts.outs || 0, bases: (opts.bases || [null, null, null]).slice() };
      var runs = 0, guard = 0, events = [], entered = [];
      while (st.outs < 3 && guard++ < 40) {
        if (opts.walkoffNeed != null && runs >= opts.walkoffNeed) break;
        maybeChangePitcher(rng, g, def, 1 - side, st, opts);
        if (g.field && def.myPosition && !entered.includes(def.myPosition)) {
          var fPos = ownField(g, def, def.myPosition);
          if (fPos) { fPos.inn++; entered.push(def.myPosition); }
        }
        if (g.field && !entered.includes('P') && def.pitcher.me) { ownField(g, def, 'P').inn++; entered.push('P'); }
        var pit = def.pitcher, bat = off.lineup[off.idx % off.lineup.length];
        off.idx++;
        if(g.trackRanks)rankTrack(g,1-side,pit,st.bases);
        stealTry(rng, st, def, g);
        if (st.outs >= 3) break;
        var before = g.score ? leader(g) : 0;
        // 9회 이후 1~3점 차를 지키는 리그 투수의 부담: 실제 블론세이브만큼 뒤집히게 타선 기복에 더한다(내 투수 제외).
        var hold = def.staffed && g.score && !pit.me && g.inning >= E.innings && inRange(g.score[1 - side] - g.score[side], [1, 3]);
        var highPressure=g.score&&g.inning>=7&&Math.abs(g.score[0]-g.score[1])<=3&&(st.bases[1]||st.bases[2]);
        var pitForPA=highPressure?Object.assign({},pit,{control:pit.control+(globalThis.N9CareerStat.value(pit,'mental')-70)*.04}):pit;
        // Preserve mutable pitch/record counters in the real pitcher object.
        var origCtl=pit.control;if(highPressure)pit.control=pitForPA.control;
        var ev;try{ev=plateAppearance(rng, bat, pit, num(off.form, 0) + (hold ? num(AU.clutch, 0) : 0),def);}finally{pit.control=origCtl;}
        var adv = advance(rng, st, ev, bat);
        if (g.field && ['GO','IF','FO','LO','IFH','OFHIT'].includes(ev.how)) {
          var field = ownField(g, def, ev.fielder);
          if (field) { field.n++; if (adv.outs > 0 && ev.res === 'OUT') field.out++; }
        }
        st.outs += adv.outs; pit.outs += adv.outs;
        runs += adv.runs.length;
        events.push({ res: ev.res, dp: adv.dp, runs: adv.runs.length });
        var bl = g.lines[bat.id] || (g.lines[bat.id] = emptyBat());
        recBat(bl, ev, adv);
        adv.runs.forEach(function (r) { var rl = g.lines[r.id] || (g.lines[r.id] = emptyBat()); rl.r++; });
        var pl = g.plines[pit.id] || (g.plines[pit.id] = emptyPit());
        recPit(pl, ev, adv);
        def.allowed += adv.runs.length;
        if (pit === def.starter) def.starterRuns += adv.runs.length;
        if (g.score) { g.score[side] += adv.runs.length; checkLead(g, before, side); if(g.trackRanks)rankSwing(g,before,side,pit.id); }
      }
      return { runs: runs, events: events, outs: st.outs };
    }

    // 도루 시도와 성공: 주력에 따라 완만하게 늘고 아주 빠른 선수는 상한(maxTry·maxSafe) 부근에 머문다.
    function stealRate(v) { var S = E.steal; return clamp(S.floor + Math.pow(Math.max(0, v - S.from) / 50, S.curve) * S.tryPer, 0, S.maxTry); }
    function stealSafe(v) { var S = E.steal; return clamp(S.base + (v - S.from) * S.per, 0.5, S.maxSafe); }
    function stealRateFor(r){var a=globalThis.N9CareerStat.value(r,'acceleration');return clamp(stealRate(r.speed)*(1+((Number.isFinite(a)?a:70)-70)*.008)*(r.runningModel?.attempt||1),0,E.steal.maxTry);}
    function stealSafeFor(r,p,def){var ns=globalThis.N9CareerStat,catcher=(def&&def.lineup||[]).find(function(x){return x.pos==='C'}),a=num(ns.value(r,'acceleration'),70),pick=num(ns.value(p,'pickoff'),70),arm=num(ns.value(catcher,'throwPower'),70);return clamp(stealSafe(r.speed)+(r.gearSteal||0)+(a-70)*.0016-(pick-70)*.0012-(arm-70)*.0014+(r.runningModel?.bonus||0),.3,r.gearSteal?.98:.95);}
    function stealTry(rng, st, def, g) {
      var B = st.bases, r = B[0];
      if (!r || B[1] || st.outs >= 2 || !rng.chance(stealRateFor(r))) return;
      var rl = g.lines[r.id] || (g.lines[r.id] = emptyBat());
      var catcher = ownField(g, def, 'C');
      if (catcher) catcher.n++;
      if (rng.chance(stealSafeFor(r,def.pitcher,def))) { rl.sb++; B[1] = r; B[0] = null; }
      else {
        if (catcher) catcher.out++;
        rl.cs++; B[0] = null; st.outs++; def.pitcher.outs++;
        var pl = g.plines[def.pitcher.id] || (g.plines[def.pitcher.id] = emptyPit()); pl.outs++;
      }
    }

    // ---- 팀 구성 (내 선수 넣기) ----
    // 오늘 내 선수가 하는 일: bat(타석), start(선발), relief(불펜 대기 보직)
    function todayJob(ctx) {
      var pl = ctx.player, role = pl.role, gameNo = num(ctx.gameNo, 0), job = { bat: false, start: false, relief: null, spec: null };
      if (role === 'B' || role === 'TW') job.bat = true;
      if (role === 'TW') { job.start = gameNo % num(tuning.twoWay && tuning.twoWay.startEvery, 6) === 0; return job; }
      if (role !== 'P') return job;
      var spec = (E.roles && E.roles[pl.prole]) || (E.roles && E.roles.SP) || { start: true, every: 5 };
      if (spec.start && gameNo % Math.max(1, ctx.post ? spec.every - 1 : spec.every) === 0) { job.start = true; job.spec = spec; return job; }
      if (spec.inn && num(ctx.rest, 0) < num(E.maxStraight, 3)) job.relief = spec;
      return job;
    }
    function startEvery(pl) {
      if (pl.role === 'TW') return num(tuning.twoWay && tuning.twoWay.startEvery, 6);
      var spec = pl.role === 'P' && E.roles && (E.roles[pl.prole] || E.roles.SP);
      return spec && spec.start ? num(spec.every, 5) : 0;
    }
    function today(ctx) { return ctx && ctx.player && ctx.playing ? todayJob(ctx) : null; }

    function teamFor(id, ctx, gameNo) {
      var s = staff[id], meHere = ctx && ctx.player && ctx.playerTeam === id && ctx.playing;
      var mine = meHere ? (ctx.playerStats || ctx.player.stats || {}) : null, job = meHere ? todayJob(ctx) : {};
      var key = ctx && !ctx.post ? ctx.seasonKey : null;
      var lineup = fit(s.bats.concat(s.bench), key, gameNo || 0, E.lineup).slice(0, E.lineup).map(function (p) { return key == null ? batterOf(p) : rankRunner(p); });
      if (job.bat) {
        lineup.sort(function (a, b) { return batVal(b) - batVal(a); });
        lineup.pop();
        var me = meBatter(mine,ctx.player);
        var at = 0; while (at < lineup.length && batVal(lineup[at]) > batVal(me)) at++;
        lineup.splice(Math.min(at, E.lineup - 1), 0, me);
      }
      var every = ctx && ctx.player && ctx.playerTeam === id ? startEvery(ctx.player) : 0;
      var start = job.start ? null : starterFor(s, key, gameNo, every);
      var starter = job.start ? mePitcher(mine, ctx.player) : pitcherOf(start);
      // 내 선수가 선발진에 들어가면 동료 선발의 순번이 한 칸씩 밀린다
      if (start && AU.starterByRot) starter.rotAdj = every === s.sp.length && rotOf[start.id] != null ? num(AU.starterByRot[Math.min(4, rotOf[start.id] + 1)], 0) : byRot(AU.starterByRot, start);
      if (job.start && job.spec && job.spec.outs) starter.limit = { outs: job.spec.outs, pc: job.spec.pc || 99 };
      var t = { id: id, lineup: lineup, idx: 0, starter: starter, pitcher: starter, pen: penFor(s, key, gameNo || 0, start).map(function (x) { return { p: pitcherOf(x.p), slot: x.slot, tired: x.tired }; }), staffed: key != null, allowed: 0, starterRuns: 0, used: [starter], meRelief: null };
      // 정규시즌 경기별 타선 기복: 안타가 몰리는 날과 막히는 날(표준점수). 컨택·파워와 수비 범위에 반영한다. 시즌 씨앗으로 정해지고 난수 흐름은 건드리지 않는다.
      if (key != null && AU.day) { var u = 0; for (var q = 0; q < 6; q++) u += hashStr('day' + q + ':' + key + ':' + id + ':' + (gameNo || 0)) % 1000 / 1000; t.form = (u - 3) * Math.SQRT2; }
      // 한국시리즈 1위 보정: 내 선수를 뺀 동료·상대 능력치만 옮긴다(내 능력치는 그대로)
      if (ctx && ctx.edge && ctx.edge.engine) {
        var shift = ctx.edge.team === id ? ctx.edge.engine : -ctx.edge.engine;
        t.lineup.forEach(function (b) { if (!b.me) { b.contact += shift; b.power += shift; } });
        [starter].concat(t.pen.map(function (x) { return x.p; })).forEach(function (p) { if (!p.me) { p.control += shift; p.stuff += shift; } });
      }
      if (job.bat && ctx.player.position !== 'P' && AWARD_FIELDERS.includes(ctx.player.position)) t.myPosition = ctx.player.position;
      if (job.relief) {
        var mp = mePitcher(mine, ctx.player);
        mp.limit = { outs: job.relief.outs || 3, pc: job.relief.pc || 35 };
        t.meRelief = { pit: mp, spec: job.relief, used: false };
      }
      return t;
    }

    // ---- 한 경기 ----
    function playGame(rng, home, away, ctx) {
      real.enginePark(parkOf(home, ctx));
      var gameNo = num(ctx && ctx.gameNo, 0);
      var g = {
        teams: ctx && ctx.seasonKey != null && !ctx.post
          ? [teamFor(away, ctx, home === ctx.playerTeam ? num(ctx.oppGameNo, gameNo + 2) : gameNo), teamFor(home, ctx, home === ctx.playerTeam ? gameNo : num(ctx.oppGameNo, gameNo + 2))]   // 두 팀 모두 자기 팀 경기 순번으로 선발을 정한다
          : [teamFor(away, ctx, gameNo), teamFor(home, ctx, gameNo + 2)], lines: Object.create(null), plines: Object.create(null),
        trackRanks: !(ctx && ctx.post), score: [0, 0], inning: 1, winCand: [null, null], lossCand: [null, null], meIn: null, field: ctx && ctx.playing && !ctx.post ? Object.create(null) : null
      };
      g.winCand = [g.teams[0].starter, g.teams[1].starter];
      var maxInn = E.innings + E.extraInnings, inning = 1;
      for (; inning <= maxInn; inning++) {
        g.inning = inning;
        halfInning(rng, g, 0);
        if (inning >= E.innings && g.score[1] > g.score[0]) break;
        var need = inning >= E.innings ? g.score[0] - g.score[1] + 1 : null;
        halfInning(rng, g, 1, { walkoffNeed: need });
        if (inning >= E.innings && g.score[0] !== g.score[1]) break;
      }
      var score = g.score, res = { hs: score[1], as: score[0], innings: Math.min(inning, maxInn) };
      if (!(ctx && ctx.post)) {
        rankCollect(home, away, g);
        // 리그 환경 누적(두 팀 모두 같은 엔진으로 뛴 정규시즌 경기)
        Object.keys(g.lines).forEach(function (k) { addInto(season.env.bat, g.lines[k]); });
        Object.keys(g.plines).forEach(function (k) { addInto(season.env.pit, g.plines[k]); });
      }
      if (!(ctx && ctx.playing && ctx.playerTeam)) return res;
      var mySide = ctx.playerTeam === home ? 1 : 0, myTeam = g.teams[mySide];
      var won = score[mySide] > score[1 - mySide], lost = score[mySide] < score[1 - mySide];
      var dst = ctx.post ? season.post : partFor(ctx.playerTeam);
      res.me = { pitched: false };
      if (g.field && Object.keys(g.field).length) res.me.field = g.field;
      if (g.lines.me) { var bl = g.lines.me; bl.g = 1; addInto(dst.bat, bl); res.me.bat = bl; }
      if (g.plines.me) {
        var pl = g.plines.me, mp = myTeam.used.filter(function (p) { return p.me; })[0];
        pl.g = 1; res.me.pitched = true;
        if (myTeam.starter.me) { pl.gs = 1; if (myTeam.used.length === 1) { pl.cg = 1; if (score[1 - mySide] === 0) pl.sho = 1; } }
        // 노히트노런: 혼자 9이닝 이상 던지고 안타·실점 0 / 퍼펙트게임: 거기에 볼넷·몸에 맞는 공·실책 출루도 0(상대 타자 수 = 잡은 아웃 수)
        if (pl.cg && pl.outs >= 27 && pl.h === 0 && pl.r === 0) { pl.nh = 1; if (pl.bb + pl.hbp === 0 && pl.tbf <= pl.outs) pl.pg = 1; }
        // 승: 마지막으로 앞서기 시작한 순간 투수(선발이 아웃 15개를 못 채웠으면 다음 투수), 패: 그때 상대 쪽 투수
        var wc = g.winCand[mySide];
        if (won && wc && wc === myTeam.starter && wc.outs < E.winOuts) wc = myTeam.used[1] || null;
        if (won && wc && wc.me) pl.w = 1;
        if (lost && g.lossCand[mySide] && g.lossCand[mySide].me) pl.l = 1;
        if (g.meIn) {
          var lead0 = g.meIn.lead, finished = myTeam.pitcher.me, save = lead0 >= 1 && lead0 <= 3;
          if (save) pl.svo = 1;
          if (save && g.meIn.blown) pl.bs = 1;
          else if (save && finished && won) pl.sv = 1;
          else if (save && !finished && mp.outs >= 1) pl.hld = 1;
        }
        pl.pc = mp ? mp.pc : 0;
        addInto(dst.pit, pl);
        if (mp) addPitches(dst.pitches, mp.log);
        res.me.pit = pl;
      }
      return res;
    }

    function simGame(home, away, ctx) {
      if (!ctx || !ctx.rng) throw new TypeError('engine: ctx.rng');
      var t = ctx.playerTeam;
      if (!t || (t !== home && t !== away) || !has(staff, home) || !has(staff, away)) return null;
      return playGame(ctx.rng, home, away, ctx);
    }

    // ---- 이벤트 상황 ----
    // Event prelude. Replay a bounded number of real plate appearances using the same
    // pitch/advance rules as the season sim, but never touch its season accumulator.
    // Teams supplied by the caller are the actual native-game lineup and pitching staff.
    function eventHistory(rng, source, o) {
      var innings = clamp(o.inning | 0, 2, 9), half = o.half ? 1 : 0;
      var mine = o.mine === 1 ? 1 : 0, batting = o.side === 'B', actor = o.actorId;
      var preKinds = Array.isArray(o.cyclePre) ? o.cyclePre.slice(0, 3) : [];
      var pByName = Object.create(null);
      PT.list.forEach(function (p) { pByName[p.label === '너클' ? '너클볼' : p.label] = p.id; });
      if (!rng || !Array.isArray(source) || source.length !== 2 || source.some(function (t) { return !t || t.lineup.length !== 9 || !t.pitcher; })) return null;
      var frameCount = (innings - 1) * 2 + half;
      var endBoards = (o.targetBoard || []);
      var exactDiff = Number.isFinite(o.scoreDiff);
      var want = o.bases.map(Boolean).map(Number).join('');
      var partial = { '000': [], '100': ['1B'], '010': ['2B'], '001': ['3B'], '110': ['1B','BB'], '101': ['3B','BB'], '011': ['1B','2B'], '111': ['1B','BB','BB'] }[want];
      var toPlay = Array.from({ length: clamp(o.outs | 0, 0, 2) }, function () { return 'K'; }).concat(partial);
      function startData() {
        var teams = source.map(function (t) {
          var all = [t.pitcher].concat(t.bullpen || []);
          var arms = all.filter(function (p) { return !o.incomingId || p.id !== o.incomingId; }).map(function (p) {
            var ars = (p.arsenal || []).map(function (q) { return { id: pByName[q.n], lv: q.u || 60 }; });
            var data = pitcherOf(p, false, ars);
            data.role = p.role; data.stamina = num(p.stamina, 60);
            return data;
          });
          if (!arms.length) return null;
          // Use bullpen arms before another rotation starter.
          var pen = arms.slice(1).sort(function (a, b) { return (a.role === 'SP') - (b.role === 'SP'); });
          return { lineup: t.lineup.map(function (b) { return batterOf(Object.assign({}, b, { speed: num(b.careerSpeed, num(b.speed, num(b.speed0, 50))) })); }),
            starter: arms[0], pitcher: arms[0], pen: pen, used: [arms[0]], idx: 0, ls: [], hits: 0, starterRuns: 0 };
        });
        if (teams.some(function (t) { return !t; })) return null;
        return { teams: teams, score: [0, 0], bats: Object.create(null), pits: Object.create(null), paLog: Object.create(null), frames:[] };
      }
      var LABELS = { 'K':'삼진', 'BB':'볼넷', 'HBP':'사구', '1B':'안타', '2B':'2루타', '3B':'3루타', 'HR':'홈런' };
      function one(g, off, state, forced, guardPerfect, wantedBases, noExtras) {
        var t = g.teams[off], d = g.teams[1 - off];
        var p = d.pitcher, b = t.lineup[t.idx % 9], code = forced;
        // In a no-hit attempt, no prior PA may turn into a hit. Perfect bids may not allow a runner either.
        var ev, before = p.pc;
        if (code) {
          // These preconditioned PAs model the set piece (e.g. inherited loaded bases).
          // Simulate their pitch workload without repeatedly running batted-ball physics.
          var low = code==='K' ? 3 : code==='BB' ? 4 : 1;
          var count = low + rng.int(0,code==='K'||code==='BB' ? 3 : 5);
          for (var pn=0;pn<count;pn++) {
            var strikes=Math.min(2,pn), balls=Math.min(3,Math.max(0,pn-2));
            throwPitch(rng,p,selectPitch(rng,p,strikes),aiAim(rng,balls,strikes));
          }
          ev={res:code,how:code==='OUT' ? (noExtras ? 'IF' : 'FO') : null,type:code==='OUT' ? 'fb' : null};
        } else {
          for (var tries = 0; tries < (guardPerfect ? 3 : 1); tries++) {
            p.pc = before;
            ev = plateAppearance(rng,b,p);
            if (!guardPerfect || !isHit(ev.res) && (guardPerfect!=='perfect' || ev.res==='OUT' || ev.res==='K')) break;
          }
        }
        if (guardPerfect && (isHit(ev.res) || guardPerfect === 'perfect' && ev.res !== 'K' && ev.res !== 'OUT'))
          ev = { res: 'OUT', how: 'FO', type: 'fb' };
        var b0 = state.bases.slice(), adv = advance(rng, state, ev, b), tries2;
        if (noExtras && adv.runs.length && ev.res === 'OUT') {
          state.bases = b0.slice();
          ev = {res:'OUT',how:'IF',type:'fb'};
          adv = advance(rng,state,ev,b);
        }
        if (wantedBases) {
          for (tries2 = 0; tries2 < 5 && state.bases.map(Boolean).map(Number).join('') !== wantedBases; tries2++) {
            state.bases = b0.slice(); adv = advance(rng, state, ev, b);
          }
          // Double into the alley: a first-base runner stops at third for this set piece.
          if (state.bases.map(Boolean).map(Number).join('') !== wantedBases && wantedBases === '011' && b0[0]) {
            state.bases = [null,b,b0[0]]; adv = { runs: [], outs: 0, dp:false, tp:false,sf:false };
          }
        }
        t.idx++;
        state.outs += adv.outs; p.outs += adv.outs;
        var bl = g.bats[b.id] || (g.bats[b.id] = emptyBat());
        var pl = g.pits[p.id] || (g.pits[p.id] = emptyPit());
        bl.g = 1;
        recBat(bl, ev, adv); recPit(pl, ev, adv);
        // Keep responsibility for inherited runners when a pitcher changes mid-frame.
        pl.r -= adv.runs.length; pl.er -= adv.runs.length;
        adv.runs.forEach(function (r) {
          var own = state.origins[r.id] || p, prev = g.pits[own.id] || (g.pits[own.id] = emptyPit());
          prev.r++; prev.er++;
          var rr = g.bats[r.id] || (g.bats[r.id] = emptyBat()); rr.r++;
          delete state.origins[r.id];
        });
        if (state.bases.indexOf(b) >= 0) state.origins[b.id] = p;
        if (isHit(ev.res)) t.hits++;
        g.score[off] += adv.runs.length;
        t.ls[t.ls.length - 1] += adv.runs.length;
        if (p === d.starter) d.starterRuns += adv.runs.length;
        var lang = LABELS[ev.res] || (adv.dp ? '병살' : adv.sf ? '희생플라이' : ev.how === 'GO' ? '땅볼' : '뜬공');
        (g.paLog[b.id] || (g.paLog[b.id] = [])).push(lang);
      }
      function pitching(g, defense, state) {
        var d = g.teams[defense], p = d.pitcher, start = p === d.starter;
        if (!d.pen.length || o.keepStarter && defense === mine) return;
        var threshold = start ? clamp(Math.round(E.starterPitches * (0.74 + p.stamina / 220)), 68, 125) : E.relieverPitches;
        // Permit a stranding-the-runners swap in the middle of an inning; prefer a fresh inning.
        if (p.pc >= threshold && (state.outs === 0 && !state.bases.some(Boolean) || p.pc >= threshold + 9) || start && d.starterRuns >= E.starterHook) {
          d.pitcher = d.pen.shift(); d.used.push(d.pitcher);
        }
      }
      function cyclePlan(slot) {
        // Conditioning the lineup through 6/8 is easier and faster than searching for
        // an exact tie, batting-order position and 2/3 unique hits all at once.
        var total = preKinds.length * 9 + slot, frames = innings - 1;
        var extra = total - frames * 3, at = 0, done = 0, result = [];
        for (var j=0;j<frames;j++) {
          var reach = Math.ceil(extra / (frames-j)), len = 3+reach;
          var own = Array.from({length:len}, function (_,i) { return (at+i)%9===slot ? i : -1; }).filter(function (i) { return i>=0; });
          if (!reach && own.length) { reach=1; len++; }
          var tags = Array.from({length:len}, function () { return null; });
          if (own.length) { tags[own[0]]=preKinds[done++]; reach--; }
          var filled=0;
          for(var i=0;i<len&&filled<reach;i++)if(tags[i]===null){tags[i]='BB';filled++;}
          at+=len; extra-=len-3;
          result.push(tags.map(function (x) { return x || (rng.chance(.42)?'K':'OUT'); }));
        }
        return at===total && done===preKinds.length ? result : null;
      }
      function play(scripted, cycleScript) {
        var g = startData(); if (!g) return null;
        var ownLine = g.teams[mine].lineup, pinchSide = batting && !o.pinch && !!actor;
        var actorSlot = ownLine.findIndex(function (b) { return b.id === actor; });
        var plan = cycleScript && cyclePlan(actorSlot);
        if (cycleScript && !plan) return null;
        var priorKinds = preKinds.slice(), state;
        for (var frame = 0; frame <= frameCount; frame++) {
          var side = frame % 2, defense = 1 - side, t = g.teams[side], last = frame === frameCount;
          state = { outs: 0, bases: [null, null, null], origins: Object.create(null) };
          t.ls.push(0);
          if (last) {
            toPlay.forEach(function (res, i) {
              one(g, side, state, res, null, i === toPlay.length - 1 ? want : null);
            });
            break;
          }
          if (plan && side === mine) {
            plan[t.ls.length-1].forEach(function (res) {
              pitching(g, defense, state);
              if (t.lineup[t.idx%9].id===actor && isHit(res)) priorKinds.shift();
              one(g,side,state,res,null,null);
            });
          }
          var cap = 0, protect = defense === mine && o.keepStarter ? o.bid : null;
          var finishScript = scripted;
          var need = finishScript && typeof endBoards[side]?.[t.ls.length - 1] === 'number' ? endBoards[side][t.ls.length - 1] : null;
          if (plan && side !== mine) need = frame===frameCount-1 ? Math.max(0,g.score[mine]-g.score[side]-(o.scoreDiff||0)) : 0;
          while (state.outs < 3 && cap++ < 33) {
            pitching(g, defense, state);
            var b = t.lineup[t.idx % 9];
            var wanted = null;
            if (need !== null) {
              // Fallback maintains exact inning scores only by recording scoring PAs.
              if (t.ls[t.ls.length - 1] < need) wanted = 'HR';
              else if (state.outs === 0 && !state.bases.some(Boolean) && rng.chance(.63)) wanted = 'BB';
              else wanted = rng.chance(.35) ? 'K' : 'OUT';
            }
            if (side === mine && b.id === actor && priorKinds.length) {
              // In a constrained score replay, a possible prior HR needs one scoring run.
              if (need === null || priorKinds[0] !== 'HR' || t.ls[t.ls.length - 1] < need) wanted = priorKinds.shift();
            } else if (side === mine && b.id === actor && preKinds.length) {
              wanted = rng.chance(.45) ? 'K' : 'OUT';
            }
            if (protect === 'nohit' && !g.score[side] && frame === (defense === 1 ? 0 : 1) && cap === 1) wanted = 'BB';
            if (protect === 'cg' && (need===null || need===0) && frame === (defense === 1 ? 0 : 1) && cap === 1) wanted = '1B';
            one(g, side, state, wanted, protect === 'nohit' || protect === 'perfect' ? protect : null, null, need!==null && t.ls[t.ls.length-1]>=need);
          }
          g.frames.push({ n:1+Math.floor(frame/2),side:side,r:t.ls[t.ls.length-1],h:t.hits,
            bb:t.lineup.reduce(function (v,b) { var line=g.bats[b.id];return v+(line ? line.bb+line.hbp : 0); },0) });
        }
        var cur = g.teams[half].idx % 9, meUp = pinchSide && !o.running ? cur === actorSlot : !pinchSide || state.bases[0]?.id === actor;
        g.match = meUp && !priorKinds.length;
        g.actorSlot = actorSlot;
        g.cur = cur; g.state = state;
        return g;
      }
      // Two histories at most: one natural replay and a conditioned replay only
      // when the score needs to match a scripted situation. Cycle is conditioned once.
      var best = preKinds.length ? play(true,true) : play(false,false);
      if (!best) return null;
      if (!preKinds.length && (exactDiff && best.score[mine] - best.score[1 - mine] !== o.scoreDiff ||
          half && innings===9 && best.score[1]>best.score[0])) {
        var scriptedBest = play(true,false);
        if (scriptedBest && (!exactDiff || scriptedBest.score[mine] - scriptedBest.score[1-mine]===o.scoreDiff)) best=scriptedBest;
      }
      var matchTeam = best.teams[half];
      function exchange(idA, idB) {
        if (idA === idB || idA == null || idB == null) return;
        [best.bats,best.paLog,best.state.origins].forEach(function (x) { var v=x[idA]; x[idA]=x[idB]; x[idB]=v; });
        best.state.bases = best.state.bases.map(function (b) {
          return !b ? null : b.id===idA ? matchTeam.lineup.find(function (p) { return p.id===idB; }) : b.id===idB ? matchTeam.lineup.find(function (p) { return p.id===idA; }) : b;
        });
      }
      if (batting && !o.pinch && !best.match && !preKinds.length && matchTeam.lineup.some(function (b) { return b.id === actor; })) {
        var target = o.running ? best.state.bases[0] : matchTeam.lineup[best.cur];
        if (target) { exchange(target.id, actor); best.swap = [target.id, actor]; }
      }
      var who = best.teams.map(function (t) {
        return { ls: t.ls, hits:t.hits, idx:t.idx % 9, pitcher:t.pitcher.id,
          used:t.used.map(function (p) { var st=best.pits[p.id] || emptyPit(); return { id:p.id, pc:p.pc, stats:st }; }) };
      });
      return { teams:who, batting:best.bats, log:best.paLog, frames:best.frames, outs:best.state.outs,
        bases:best.state.bases.map(function (b) { return b ? { id:b.id, pitcher:best.state.origins[b.id]?.id || best.teams[1 - half].pitcher.id } : null; }),
        cycleReady: !preKinds.length || best.match, swap:best.swap||null };
    }

    function opponentOf(ctx) {
      var ids = Object.keys(staff).filter(function (id) { return id !== ctx.playerTeam; });
      return ids[ctx.rng.int(0, ids.length - 1)];
    }
    function momentSide(ctx) {
      var role = ctx.player && ctx.player.role, m = (ctx.event && ctx.event.moment) || {};
      if (role === 'TW') return m.side === 'P' || m.side === 'B' ? m.side : (m.type === 'relief' || m.type === 'save' || m.type === 'strikeout' ? 'P' : 'B');
      return role === 'P' ? 'P' : 'B';
    }
    // 주자 배치: 'none'·'first'·'second'·'third'·'first_second'·'first_third'·'second_third'·'loaded', 'any'(8가지 중 무작위), 또는 그 이름들의 배열(하나를 고름)
    var BASES = { none: [0, 0, 0], first: [1, 0, 0], second: [0, 1, 0], third: [0, 0, 1], first_second: [1, 1, 0], first_third: [1, 0, 1], second_third: [0, 1, 1], loaded: [1, 1, 1] };
    var ANY = ['none', 'none', 'first', 'first', 'second', 'third', 'first_second', 'first_third', 'second_third', 'loaded'];
    function basesOf(rng, spec) {
      var k = spec === 'any' ? ANY[rng.int(0, ANY.length - 1)] : Array.isArray(spec) && spec.length ? spec[rng.int(0, spec.length - 1)] : spec;
      if (k === 'any') k = ANY[rng.int(0, ANY.length - 1)];
      var b = has(BASES, k) ? BASES[k] : BASES.none;
      return [!!b[0], !!b[1], !!b[2]];
    }
    // 상황 준비: 직접 플레이와 자동 플레이가 같은 출발점을 쓴다
    function setupMoment(ctx) {
      var rng = ctx.rng, m = (ctx.event && ctx.event.moment) || {}, me = ctx.playerStats || (ctx.player && ctx.player.stats) || {};
      var opp = ctx.quickOpponent && has(staff, ctx.quickOpponent) ? ctx.quickOpponent : opponentOf(ctx);
      // 기존 상대 추첨까지의 난수 순서는 유지하고, 실제 경기와 같은 대진·구장을 사용한다.
      var fixture = ctx.fixture && has(staff, ctx.fixture.opponent) ? ctx.fixture : null;
      if (fixture) opp = fixture.opponent;
      real.enginePark(ctx.playerTeam ? parkOf(fixture ? fixture.home : ctx.playerTeam, ctx) : null);
      var scale = ctx.hs ? num(tuning.hs && tuning.hs.oppScale, 0.8) : 1;
      var outs = Array.isArray(m.outs) ? rng.int(m.outs[0], m.outs[1]) : num(m.outs, 0);
      var starter = isStart(m) && momentSide(ctx) === 'P';
      // 선발 상황(6회 위기·9회 완투 도전)의 주자는 내 선수가 내보낸 주자라 실점이 내 몫(inh 없음)
      var dummy = function (sp) { var d = batterOf({ id: 'r', contact: 50, power: 50, speed: sp }); d.inh = !starter; return d; };
      var side = momentSide(ctx), on = basesOf(rng, m.bases);
      var bases = on.map(function (x, i) { return x ? dummy(i === 0 ? 50 : 55) : null; }), loaded = on[0] && on[1] && on[2];
      var o = { m: m, side: side, isAway: !!fixture && fixture.away === ctx.playerTeam, loaded: loaded, opp: opp, lead: Math.max(1, num(m.scoreDiff, 1)), on: on.filter(Boolean).length, outs0: outs };
      if (starter) {
        o.starter = true;
        o.lead = m.type === 'complete' ? rng.int(1, 4) : rng.int(0, 3);   // 내 팀 리드(완투 도전은 앞선 상황, 6회 위기는 동점~3점 차)
        o.pre = preStart(rng, me, m, on);
      }
      if (side === 'B') {
        var rp = staff[opp].rp;
        o.pit = pitcherOf(rp[rng.int(0, rp.length - 1)]);
        o.pit.control *= scale; o.pit.stuff *= scale;
        o.bat = meBatter(me,ctx.player);
      } else {
        o.lineup = staff[opp].bats.map(function (p) { var b = batterOf(p); b.contact *= scale; b.power *= scale; return b; });
        o.idx = rng.int(0, 8);
        o.pit = mePitcher(me, ctx.player);
        if (o.pre) o.pit.pc = o.pre.pc;   // 앞 이닝 투구 수만큼 지친 상태로
      }
      o.st = { outs: outs, bases: bases };
      return o;
    }
    // v10 안타 반응 단계: 안타 < 적시타 < 적시 2·3루타 < 홈런 < 끝내기 안타 < 끝내기 홈런
    //  끝내기: 9회 이후 상황(이벤트 inning ≥ 9, scoreDiff = 내 팀 점수 차)에서 이번 타석 득점으로 앞서면
    function batOutcome(r, adv, o) {
      var m = (o && o.m) || {}, n = adv && adv.runs ? adv.runs.length : 0;
      var wo = !(o && o.isAway) && num(m.inning, 0) >= 9 && typeof m.scoreDiff === 'number' && m.scoreDiff + n > 0;
      if (r.res === 'HR') return wo ? 'walkoff_hr' : 'hr';
      if (isHit(r.res)) return wo ? 'walkoff_hit' : (r.res === '2B' || r.res === '3B') ? 'xbh' : n > 0 ? 'hit_rbi' : 'hit';
      // v10 안타가 아니어도 경기를 끝낸 타점(끝내기 밀어내기·희생플라이·땅볼 타점)은 적시타와 같은 반응. 병살 타점은 제외
      if (wo && n > 0 && !(adv && adv.dp)) return 'hit_rbi';
      if (r.res === 'BB' || r.res === 'HBP') return 'walk';
      if (adv && adv.dp) return 'gidp';
      if (adv && (adv.sf || (adv.runs && adv.runs.length))) return 'sac';   // 희생플라이·타점 난 범타는 희생타(병살 타점만 제외)
      return 'out';
    }
    // ---- 선발 투수 상황(보직 '클래식 선발') ----
    //  start_jam: 6회 주자 있는 위기(앞 5이닝은 내가 던진 것으로 만든다), complete: 9회 완투 도전(앞 8이닝, 도전 종류 bid:
    //  'cg' 완투·완봉, 'nohit' 8회까지 노히트, 'perfect' 8회까지 퍼펙트). 앞 이닝 기록은 능력치로 만든 추정 줄(pre).
    function isStart(m) { return !!m && (m.type === 'start_jam' || m.type === 'complete'); }
    function preStart(rng, me, m, onBase) {
      var ctl = num(me.control, 50), stf = num(me.stuff, 50), q = (ctl + stf) / 2;
      var inn = m.type === 'complete' ? 8 : 5, bid = m.type === 'complete' ? (m.bid || 'cg') : null;
      var pre = emptyPit(), pois = function (l) { return rng.poisson(Math.max(0.02, l)); };
      pre.outs = inn * 3;
      if (bid !== 'perfect') {
        pre.bb = Math.min(bid === 'nohit' ? 3 : 6, pois(inn * (0.42 - (ctl - 50) * 0.004)));
        pre.hbp = rng.chance(0.12) ? 1 : 0;
      }
      if (!bid || bid === 'cg') {
        pre.h = pois(inn * (1.0 - (q - 50) * 0.008));
        pre.hr = Math.min(pre.h, pois(inn * (0.11 - (stf - 50) * 0.0012)));
        pre.r = Math.min(pre.h + pre.bb + pre.hbp, Math.max(pre.hr, pois(inn * (0.42 - (q - 50) * 0.005))));
        if (bid === 'cg') pre.r = Math.min(pre.r, rng.chance(0.5) ? 0 : 2);   // 완투 도전은 8회까지 0~2실점
        pre.er = pre.r;
      }
      if (bid === 'cg') pre.h = Math.max(1, pre.h);   // 완투 도전은 안타를 맞은 경기(노히트는 따로 도전)
      if (bid === 'nohit' && pre.bb + pre.hbp === 0) pre.bb = 1;   // 노히트 도전은 주자를 내보낸 경기(퍼펙트는 따로 도전)
      pre.so = pois(inn * (0.55 + (stf - 50) * 0.012));
      // 6회 위기: 지금 나가 있는 주자도 내가 내보낸 주자(안타 60%, 그 밖엔 볼넷)
      for (var i = 0; i < onBase.length; i++) if (onBase[i]) { if (rng.chance(0.6)) pre.h++; else pre.bb++; }
      pre.tbf = pre.outs + pre.h + pre.bb + pre.hbp;
      pre.pc = Math.round(pre.outs * 2.8 + (pre.h + pre.bb + pre.hbp) * 3.2 + pre.so * 1.0 + rng.normal(0, 4));
      pre.so = Math.min(pre.so, pre.outs);
      return pre;
    }
    // 앞 이닝(pre)과 이번 이닝 기록을 합친 선발 한 줄과 결과 키
    function startLine(o, inn, runs, slam) {
      var t = emptyPit();
      addInto(t, o.pre); addInto(t, inn || {});
      t.g = 1; t.gs = 1;
      var k;
      if (o.m.type === 'start_jam') k = o.loaded && slam ? 'grand_slam' : runs === 0 ? 'escape' : runs === 1 ? 'one_run' : 'run';
      else if (runs >= o.lead) k = 'blown';
      else if (num(inn && inn.outs, 0) + o.outs0 < 3) k = 'pulled';
      else {
        t.cg = 1; t.w = 1;
        if (t.r === 0) t.sho = 1;
        if (t.h === 0 && t.r === 0 && t.outs >= 27) { t.nh = 1; if (t.bb + t.hbp === 0 && t.tbf <= t.outs) t.pg = 1; }
        k = t.pg ? 'perfect' : t.nh ? 'nohit' : t.sho ? 'sho' : 'cg';
      }
      return { line: t, outcome: k };
    }
    // 만루 구원·한 이닝 막기·6회 위기는 실점 수로, 리드 지키기(마무리·완투 도전)는 리드를 넘겼는지로 결과 키를 정한다
    function untilLead(o) { return !(o.m.type === 'relief' && o.loaded) && o.m.type !== 'inning' && o.m.type !== 'start_jam'; }
    function pitOutcome(o, runs, slam, inn) {
      if (o.starter) return startLine(o, inn, runs, slam).outcome;
      if (!untilLead(o)) {
        if (o.loaded && slam) return 'grand_slam';
        return runs === 0 ? 'escape' : runs === 1 ? 'one_run' : 'run';
      }
      return runs >= o.lead ? 'blown' : 'save';
    }
    // ---- 이벤트 상황 기록(직접 플레이·자동 결과 모두): 시즌 기록에 더할 한 줄 ----
    //  타자: 그 타석 한 번(타석·타수·안타·2루타·3루타·홈런·타점·득점·볼넷·삼진·병살…)
    //  투수: 등판 1경기 + 아웃·피안타·실점(이미 나가 있던 주자 득점 제외)·탈삼진·투구 수 + 세이브·홀드·블론
    //  세이브 상황: 리드 1~3점, 또는 동점 주자가 누상·타석·대기 타석. 리드를 지키고 아웃 1개 이상이면
    //  9회 이후 경기를 끝냈을 때 세이브, 그 밖엔 홀드. 리드를 잃으면 블론(세이브 기회 포함). 승·패는 경기 결과가 없어 넣지 않는다.
    function momentBat(r, adv, bat) {
      var line = emptyBat();
      recBat(line, r, adv);
      if (adv.runs.indexOf(bat) >= 0) line.r++;
      line.g = 1;
      return line;
    }
    function decide(line, lead, on, runs, outs, endGame) {
      if (!(lead > 0 && (lead <= 3 || lead <= on + 2))) return line;
      if (runs >= lead) { line.bs = 1; line.svo = 1; }
      else if (outs >= 1) { if (endGame) { line.sv = 1; line.svo = 1; } else line.hld = 1; }
      return line;
    }
    function momentPit(o, src, pit, runs, outs, slam) {
      if (o.starter) {
        var sl = startLine(o, src, runs, slam).line;
        sl.pc = num(pit && pit.pc, 0);   // 앞 이닝 투구 수에서 이어 센 값
        sl.pitches = copyLog(pit && pit.log);
        return sl;
      }
      var line = emptyPit();
      addInto(line, src || {});
      line.g = 1; line.pc = num(pit && pit.pc, 0);
      // 9회 이후 리드를 지키고 3아웃을 채우면 경기 끝(마무리)
      var endGame = num(o.m.inning, 0) >= 9 && o.outs0 + outs >= 3;
      decide(line, o.lead, o.on, runs, outs, endGame);
      line.pitches = copyLog(pit && pit.log);
      return line;
    }
    function copyLog(log) { var out = {}; Object.keys(log || {}).forEach(function (id) { out[id] = { n: log[id].n, v: log[id].v }; }); return out; }
    function emit(ctx, line) { if (ctx && typeof ctx.onLine === 'function') { try { ctx.onLine(line); } catch (e) { /* 기록 실패가 결과를 막지 않는다 */ } } }

    function titleLine(ctx, o, line, runs) {
      if (ctx.event && ctx.event.quickTitle) {
        var other = o.pre ? o.pre.r : 2;
        line.titleScore = o.side === 'B'
          ? { us: other + runs, them: other }
          : { us: other + o.lead, them: other + runs };
      }
      return line;
    }

    function playMoment(ctx) {
      var rng = ctx.rng, o = setupMoment(ctx);
      if (o.m.type === 'baserun' && o.side === 'B') {
        // 자동 결과도 주루만. 기존 2루 도루 기본식과 같이 주력이 높을수록 성공한다.
        var sp = clamp(num(o.bat.speed, 50), 1, 120);
        var chance = clamp(0.60 + 0.20 * (sp - 55) / 45, 0.30, 0.90);
        var safe = rng.next() < chance;
        emit(ctx, { side: 'B', runner: true, bat: { sb: safe ? 1 : 0, cs: safe ? 0 : 1 } });
        return safe ? 'steal_safe' : 'steal_out';
      }
      if (o.m.type === 'cycle' && o.side === 'B') {
        var line = emptyBat(), hits = Object.create(null);
        var kinds = ['1B', '2B', '3B', 'HR'], provided = Array.isArray(o.m.cyclePre) ? o.m.cyclePre : [];
        var pre = kinds.filter(function (hit) { return provided.indexOf(hit) >= 0; });
        if (pre.length !== 2 && pre.length !== 3) pre = kinds.slice(0, 2);
        pre.forEach(function (hit) { hits[hit] = true; });
        // 이전 안타는 이벤트 시작 조건이며 시즌 기록에는 이번에 진행한 타석만 적립한다.
        for (var i = pre.length; i < 4; i++) {
          var pa = plateAppearance(rng, o.bat, o.pit), a = advance(rng, { outs: 0, bases: [null, null, null] }, pa, o.bat);
          recBat(line, pa, a);
          if (a.runs.indexOf(o.bat) >= 0) line.r++;
          if (isHit(pa.res)) hits[pa.res] = true;
        }
        line.g = 1;
        emit(ctx, { side: 'B', bat: line });
        return Object.keys(hits).length === 4 ? 'cycle_complete' : 'cycle_missed';
      }
      if (o.side === 'B') {
        var r = plateAppearance(rng, o.bat, o.pit), adv = advance(rng, o.st, r, o.bat);
        emit(ctx, titleLine(ctx, o, { side: 'B', bat: momentBat(r, adv, o.bat) }, adv.runs.length));
        return batOutcome(r, adv, o);
      }
      var g = {
        teams: [{ lineup: o.lineup, idx: o.idx }, { pitcher: o.pit, pen: [], starter: null, used: [o.pit], allowed: 0, starterRuns: 0 }],
        lines: Object.create(null), plines: Object.create(null), score: null
      };
      var half = halfInning(rng, g, 0, { outs: o.st.outs, bases: o.st.bases, noChange: true });
      var slam = half.events.some(function (e) { return e.res === 'HR' && e.runs === 4; });
      emit(ctx, titleLine(ctx, o, { side: 'P', pit: momentPit(o, g.plines[o.pit.id], o.pit, half.runs, half.outs - o.outs0, slam) }, half.runs));
      return pitOutcome(o, half.runs, slam, g.plines[o.pit.id]);
    }

    // 직접 플레이 진행 객체.
    //  타자: next()로 컴퓨터 투수의 공을 받고 swing(dt초, +는 늦음) 또는 take().
    //  투수: pitch(구종 id, {x, y} 조준점)를 부르면 컴퓨터 타자가 대응한다.
    //  끝나면 done=true, outcome에 이벤트 결과 키. auto()는 남은 부분을 자동으로 끝낸다(화면 없을 때·건너뛰기).
    function live(ctx) {
      var rng = ctx.rng, o = setupMoment(ctx), cur = null, mb = emptyBat(), mpl = emptyPit();
      var S = { side: o.side, balls: 0, strikes: 0, outs: o.st.outs, runs: 0, slam: false, done: false, outcome: null, last: null, log: [], lead: o.lead, type: o.m.type || null, post: ctx.post === true };
      if (o.pre) { S.pre = JSON.parse(JSON.stringify(o.pre)); S.bid = o.m.type === 'complete' ? (o.m.bid || 'cg') : null; }
      S.bases = function () { return o.st.bases.map(function (b) { return !!b; }); };
      S.pitches = o.pit.pitches.map(function (x) { return { id: x.id, label: PINFO[x.id].label, dv: num(PINFO[x.id].dv, 0), brk: !!PINFO[x.id].brk }; });
      S.velo = o.pit.velo;
      S.batter = function () { return o.side === 'P' ? o.lineup[o.idx % o.lineup.length] : o.bat; };
      S.zone = { x: E.zoneX, low: E.zoneLow, high: E.zoneHigh };
      S.window = function (p) { return timingWindow(clamp(o.bat ? o.bat.contact : 50, 1, 120), p.S); };
      S.foulWindow = function (p) { return S.window(p) * BAL.wF; };
      S.aimSd = function () { return aimSd(o.pit); };
      function finishPA(r) {
        var adv = advance(rng, o.st, r, S.batter());
        o.st.outs += adv.outs; S.outs = o.st.outs;
        S.runs += adv.runs.length;
        if (r.res === 'HR' && adv.runs.length === 4) S.slam = true;
        S.log.push({ res: r.res, runs: adv.runs.length, dp: adv.dp, tp: adv.tp });
        if (adv.tp) S.tp = true;   // v10 삼중살(결과 키는 gidp 그대로, 문구만 바꿈)
        if (o.side === 'B') { recBat(mb, r, adv); if (adv.runs.indexOf(o.bat) >= 0) mb.r++; }
        else recPit(mpl, r, adv);
        S.balls = 0; S.strikes = 0;
        if (o.side === 'B') { S.done = true; S.outcome = batOutcome(r, adv, o); return; }
        o.idx++;
        if (o.st.outs >= 3 || (untilLead(o) && S.runs >= o.lead)) { S.done = true; S.outcome = pitOutcome(o, S.runs, S.slam, mpl); }
      }
      function counted(kind) {
        var p = cur; cur = null;
        if (kind === 'ball') { S.balls++; if (S.balls >= 4) finishPA({ res: 'BB' }); }
        else if (kind === 'strike' || kind === 'whiff') { S.strikes++; if (S.strikes >= 3) finishPA({ res: 'K' }); }
        else if (kind === 'foul') { if (S.strikes < 2) S.strikes++; }
        S.last = { kind: kind, pitch: p, res: S.log.length ? S.log[S.log.length - 1].res : null, pa: S.balls === 0 && S.strikes === 0 };
        return S.last;
      }
      function inplay(r) { var p = cur; cur = null; finishPA({ res: r.res, how: r.how, type: r.type }); S.last = { kind: 'inplay', res: r.res, pitch: p, q: r.q, pa: true }; return S.last; }
      S.next = function () {
        if (S.done || o.side !== 'B') return null;
        cur = throwPitch(rng, o.pit, selectPitch(rng, o.pit, S.strikes), aiAim(rng, S.balls, S.strikes));
        return cur;
      };
      S.take = function () { return cur ? counted(cur.zone ? 'strike' : 'ball') : null; };
      S.swing = function (dt) {
        if (!cur) return null;
        var r = swingAt(rng, o.bat, cur, num(dt, 1));
        return r.kind === 'inplay' ? inplay(r) : counted(r.kind);
      };
      S.pitch = function (pitchId, aim) {
        if (S.done || o.side !== 'P') return null;
        var pick = o.pit.pitches.filter(function (x) { return x.id === pitchId; })[0] || o.pit.pitches[0];
        var a = aim && typeof aim.x === 'number' && typeof aim.y === 'number' && Number.isFinite(aim.x) && Number.isFinite(aim.y)
          ? { x: clamp(aim.x, -0.6, 0.6), y: clamp(aim.y, 0.1, 1.4) } : aiAim(rng, S.balls, S.strikes);
        cur = throwPitch(rng, o.pit, pick, a);
        var bat = S.batter();
        if (!aiSwings(rng, bat, cur, S.balls, S.strikes)) return counted(cur.zone ? 'strike' : 'ball');
        var r = swingAt(rng, bat, cur, aiTiming(rng, bat, cur));
        return r.kind === 'inplay' ? inplay(r) : counted(r.kind);
      };
      // 이 상황에서 낸 기록(시즌 기록에 더할 한 줄). 끝나기 전이면 null
      S.line = function () {
        if (!S.done) return null;
        if (o.side === 'B') { var b = Object.assign({}, mb); b.g = 1; return titleLine(ctx, o, { side: 'B', bat: b }, S.runs); }
        return titleLine(ctx, o, { side: 'P', pit: momentPit(o, mpl, o.pit, S.runs, S.outs - o.outs0, S.slam) }, S.runs);
      };
      S.auto = function () {
        var guard = 0;
        while (!S.done && guard++ < 300) {
          if (o.side === 'B') {
            var p = S.next(); if (!p) break;
            if (aiSwings(rng, o.bat, p, S.balls, S.strikes)) S.swing(aiTiming(rng, o.bat, p)); else S.take();
          } else S.pitch(selectPitch(rng, o.pit, S.strikes).id, null);
        }
        if (!S.done) { S.done = true; S.outcome = o.side === 'B' ? 'out' : pitOutcome(o, S.runs, S.slam, mpl); }
        return S.outcome;
      };
      return S;
    }

    // ---- 시즌 성적 (기록실 계산 함수 그대로) ----
    function upperBat(l) {
      return { PA: l.pa, AB: l.ab, H: l.h, D2: l.d2, D3: l.d3, HR: l.hr, BB: l.bb, HBP: l.hbp, SF: l.sf, R: l.r, SB: l.sb, CS: l.cs, RBI: l.rbi, SO: l.so };
    }
    function upperPit(l) { return { OUT: l.outs, ER: l.er, R: l.r, H: l.h, BB: l.bb, SO: l.so, HR: l.hr, HBP: l.hbp, W: l.w, L: l.l, SV: l.sv, G: l.g, GS: l.gs }; }
    function finite(v, d) { return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * Math.pow(10, d)) / Math.pow(10, d) : null; }

    // FIP = (13HR + 3(BB+HBP) − 2K) / IP + 상수, 상수 = 리그 ERA − 리그 (13HR + 3(BB+HBP) − 2K) / IP
    function fipConst(env) {
      var ip = env.outs / 3;
      if (!ip) return 3.1;
      return env.er * 9 / ip - (13 * env.hr + 3 * (env.bb + env.hbp) - 2 * env.so) / ip;
    }
    function batAdv(b) {
      var out = Object.assign({}, b);
      if (b.pa > 0) { var v = real.bVals(upperBat(b)); out.wrcPlus = finite(v.WRCP, 0); out.war = finite(v.WAR, 2); }
      return out;
    }
    function pitAdv(p, cst) {
      var o = Object.assign({}, p);
      if (p.outs > 0) {
        var pv = real.pVals(upperPit(p)), ip = p.outs / 3;
        o.eraPlus = finite(pv.ERAP, 0); o.war = finite(pv.WAR, 2);
        o.fip = finite((13 * p.hr + 3 * (p.bb + p.hbp) - 2 * p.so) / ip + cst, 2);
      }
      return o;
    }
    function copyPitches(src) { return JSON.parse(JSON.stringify(src || {})); }

    function seasonLine() {
      var env = { bat: { all: upperBat(season.env.bat) }, pit: { all: upperPit(season.env.pit) } };
      real.setLG(real.lgOf(env));
      var cst = fipConst(season.env.pit);
      var bat = emptyBat(), pit = emptyPit(), pitches = {};
      season.parts.forEach(function (pt) { addInto(bat, pt.bat); addInto(pit, pt.pit); addPitches(pitches, pt.pitches); });
      return {
        bat: batAdv(bat), pit: pitAdv(pit, cst), pitches: pitches, fipConst: finite(cst, 2),
        post: { bat: batAdv(season.post.bat), pit: pitAdv(season.post.pit, cst), pitches: copyPitches(season.post.pitches) },
        parts: season.parts.map(function (pt) { return { team: pt.team, bat: batAdv(pt.bat), pit: pitAdv(pt.pit, cst), pitches: copyPitches(pt.pitches) }; })
      };
    }

    function envTotals() { return JSON.parse(JSON.stringify(season.env)); }

    // 이벤트 상황 기록을 시즌 기록에 더한다(정규시즌은 소속 팀 칸, 가을야구는 post).
    //  line: { bat?, pit?(pitches 포함 가능) } — 화면(본게임 경기 화면)에서 온 값일 수 있으므로 숫자 칸만 골라 범위를 확인한다.
    //  opts: { post, team, maxG } — 경기 수(g)는 그 시즌 팀 경기 수(maxG)를 넘지 않게 더한다.
    var MOMENT_MAX = 60;
    function momentNums(src, tmpl) {
      var out = {};
      Object.keys(tmpl).forEach(function (k) {
        var v = src && typeof src === 'object' && has(src, k) ? src[k] : 0;
        out[k] = typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(MOMENT_MAX * (k === 'pc' || k === 'tbf' ? 5 : 1), Math.floor(v)) : 0;
      });
      return out;
    }
    function addMoment(line, opts) {
      if (!line || typeof line !== 'object' || !season) return false;
      opts = opts || {};
      var dst = opts.post ? season.post : (typeof opts.team === 'string' && has(staff, opts.team) ? partFor(opts.team) : null);
      if (!dst) return false;
      var maxG = typeof opts.maxG === 'number' && Number.isFinite(opts.maxG) ? opts.maxG : Infinity;
      function gOf(side) {
        var list = opts.post ? [season.post] : season.parts;
        return list.reduce(function (s, pt) { return s + num(pt[side].g, 0); }, 0);
      }
      var done = false;
      if (line.bat && typeof line.bat === 'object') {
        var b = momentNums(line.bat, emptyBat());
        if (line.runner === true && !b.pa) {
          // 이미 진행 중인 경기의 주루. 타석·타수·출장 경기 수는 올리지 않는다.
          ['sb', 'cs', 'r'].forEach(function (k) { var v = Math.min(1, b[k]); if (v) { dst.bat[k] += v; done = true; } });
        } else if (b.pa > 0) {
          b.g = b.g > 0 && gOf('bat') < maxG ? 1 : 0;
          addInto(dst.bat, b); done = true;
        }
      }
      if (line.pit && typeof line.pit === 'object') {
        var p = momentNums(line.pit, emptyPit());
        if (p.tbf > 0 || p.outs > 0) {
          p.g = gOf('pit') < maxG ? 1 : 0;
          // 선발 상황(6회 위기·완투 도전)만 선발·완투·완봉·노히트노런·퍼펙트·승을 1까지(서로 맞게), 패는 넣지 않는다
          ['gs', 'cg', 'sho', 'nh', 'pg', 'w', 'sv', 'hld', 'bs', 'svo'].forEach(function (k) { p[k] = Math.min(1, p[k]); });
          p.l = 0;
          if (p.outs < 15) p.gs = 0;   // 선발 줄은 앞 5이닝 이상을 담는다(구원 상황 값에 선발이 섞이지 않게)
          if (!p.gs || p.outs < 27) { p.cg = 0; }
          if (!p.cg) { p.sho = 0; p.nh = 0; p.w = p.gs ? 0 : p.w; }
          if (p.gs) { p.w = p.cg; p.sv = 0; p.hld = 0; p.bs = 0; p.svo = 0; } else p.w = 0;
          if (p.sho && p.r > 0) p.sho = 0;
          if (p.nh && (p.h > 0 || p.r > 0)) p.nh = 0;
          if (!p.nh || p.bb + p.hbp > 0 || p.tbf > p.outs) p.pg = 0;
          addInto(dst.pit, p);
          addPitches(dst.pitches, pickPitches(line.pit.pitches));
          done = true;
        }
      }
      return done;
    }

    // 시즌 중간 저장·복원. 복원 값은 저장소에서 온 것이므로 숫자 칸만 골라 범위를 확인한다.
    function exportSeason() {
      var snapshot = JSON.parse(JSON.stringify(season));
      if (ranking.games) {
        function packed(src, keys) {
          return Object.keys(src).map(function (id) { return [id].concat(keys.map(function (k) { return src[id][k]; })); });
        }
        snapshot.ranks = { v: ranking.legacy?1:2, roster: rankRoster, games: ranking.games, teams: Object.assign({}, ranking.teams),
          bat: packed(ranking.bat,ranking.legacy?RANK_BAT_V1:RANK_BAT), pit: packed(ranking.pit,ranking.legacy?RANK_PIT_V1:RANK_PIT) };
      }
      return snapshot;
    }
    function importRanks(snapshot) {
      ranking = emptyRanking();
      if (!snapshot || (snapshot.v !== 1 && snapshot.v !== 2) || snapshot.roster !== rankRoster || !Number.isInteger(snapshot.games) || snapshot.games < 1 || snapshot.games > 1000) return;
      ranking.games = snapshot.games;ranking.legacy=snapshot.v===1;
      Object.keys(staff).forEach(function (id) {
        var n = snapshot.teams && snapshot.teams[id];
        if (Number.isInteger(n) && n >= 1 && n <= ranking.games) ranking.teams[id] = n;
      });
      function unpack(rows, target, keys, pitcher) {
        if (!Array.isArray(rows)) return;
        rows.slice(0, league.players.length + 1).forEach(function (row) {
          if (!Array.isArray(row) || row.length !== keys.length + 1) return;
          var id = row[0], p = playerById[id];
          if (typeof id !== 'string' || !(id === 'me' || p && p.isP === pitcher) || has(target, id)) return;
          if (!Number.isInteger(row[1]) || row[1] < 1 || row[1] > (id === 'me' ? ranking.games : ranking.teams[p.club] || 0)) return;
          if (row.slice(2).some(function (v) { return !Number.isInteger(v) || v < 0 || v > row[1] * 180; })) return;
          var b = {};
          keys.forEach(function (k, i) { b[k] = row[i + 1]; });
          target[id] = b;
        });
      }
      unpack(snapshot.bat, ranking.bat, ranking.legacy?RANK_BAT_V1:RANK_BAT, false);
      unpack(snapshot.pit, ranking.pit, ranking.legacy?RANK_PIT_V1:RANK_PIT, true);
    }
    function pickNums(src, tmpl) {
      var out = {};
      Object.keys(tmpl).forEach(function (k) {
        var v = src && typeof src === 'object' && has(src, k) ? src[k] : 0;
        out[k] = typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e7 ? Math.floor(v) : 0;
      });
      return out;
    }
    function pickPitches(src) {
      var out = {};
      if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
      Object.keys(src).slice(0, 12).forEach(function (id) {
        if (PINFO[id] && src[id] && typeof src[id] === 'object') out[id] = pickNums(src[id], { n: 0, v: 0 });
      });
      return out;
    }
    function pickPart(src, team) {
      var s = src && typeof src === 'object' ? src : {};
      return { team: team, bat: pickNums(s.bat, emptyBat()), pit: pickNums(s.pit, emptyPit()), pitches: pickPitches(s.pitches) };
    }
    function importSeason(obj) {
      var o = obj && typeof obj === 'object' ? obj : {}, env = o.env && typeof o.env === 'object' ? o.env : {};
      var parts = (Array.isArray(o.parts) ? o.parts.slice(0, 6) : [])
        .filter(function (p) { return p && typeof p.team === 'string' && has(staff, p.team); })
        .map(function (p) { return pickPart(p, p.team); });
      season = { env: { bat: pickNums(env.bat, emptyBat()), pit: pickNums(env.pit, emptyPit()) }, parts: parts, post: pickPart(o.post, null) };
      importRanks(o.ranks);
    }

    return {
      simGame: simGame, eventHistory: eventHistory, playMoment: playMoment, live: live, today: today, newSeason: newSeason, seasonLine: seasonLine, seasonRanks: seasonRanks, rankAdvanced: function(board){return rankAdvanced(board,false);}, envTotals: envTotals, addMoment: addMoment,
      exportSeason: exportSeason, importSeason: importSeason, plateAppearance: plateAppearance, advance: advance
    };
  }

  return { create: create, BAT_KEYS: BAT_KEYS, PIT_KEYS: PIT_KEYS };
});;
/* Manager detailed ratings: legacy OVR and potential remain unchanged. */
var ManagerStat = (function(){
  const B=['acceleration','fieldReaction','catching','throwPower','fieldRange'], P=['fieldReaction','tempo','pickoff','mental'];
  const keys=p=>p.isP?P:B, legal=(p,k)=>keys(p).includes(k);
  const clamp=n=>Math.max(20,Math.min(99,Math.round(n)));
  if(typeof module==='object'&&module.exports&&!(typeof window!=='undefined'?window:globalThis).SignatureStatProfile){
    require('../../assets/stat-profile.js');require('../../assets/stat-profile-registry.js');
  }
  const shared=()=>typeof window!=='undefined'?window.SignatureStatProfile:globalThis.SignatureStatProfile;
  function raw(p,k){return p&&p.statProfile&&p.statProfile.v===1&&Number.isFinite(p.statProfile.stats?.[k])?clamp(p.statProfile.stats[k]):null;}
  function value(p,k){const v=raw(p,k);return v!==null?v:shared()?.value(p,k)??70;}
  function ensure(p,original){if(!p)return;const current=p.statProfile, src=original&&original.statProfile;
    const revision=original?.rankCardKey?3:2;
    const rebase=!!src&&src.v===1&&current?.modelRevision!==revision;
    if(keys(p).every(k=>raw(p,k)!==null)&&!rebase)return;
    const stats={}, source={}, init=shared()?.initial(p)||{stats:{},source:{}};
    keys(p).forEach(k=>{const keep=raw(p,k), initialSources=['neutral','position-prior','existing-rating','kbo-season-proxy','catalog'],refresh=rebase&&initialSources.includes(current?.source?.[k])&&Number.isFinite(src.stats?.[k]),own=refresh?null:keep, old=own===null&&src&&src.v===1&&Number.isFinite(src.stats?.[k])?clamp(src.stats[k]):null;let estimate=init.stats[k]??value(p,k);const generated=!original&&(/^(n|draft|foreign|gen|f_)/i.test(p.id||'')||p.foreignGenerated||p.generatedReserve);if(generated && own===null && old===null&&!shared()){let h=2166136261;for(const ch of (p.id||p.name||'')+'|'+k){h=Math.imul(h^ch.charCodeAt(0),16777619)}estimate+=((h>>>0)%13)-6;}stats[k]=own??old??clamp(estimate);source[k]=own!==null?String(current.source?.[k]||'saved').slice(0,40):old!==null?String(src.source?.[k]||'catalog').slice(0,40):generated?'generated':(init.source[k]||'neutral');});
    p.statProfile={v:1,stats,source,modelRevision:src?revision:(current?.modelRevision===3?3:2)};if(src?.seasonRef)p.statProfile.seasonRef=src.seasonRef.slice(0,3);
  }
  function save(x,p){if(!x||x.v!==1||!x.stats||typeof x.stats!=='object')return;const stats={},source={};keys(p).forEach(k=>{if(Number.isFinite(x.stats[k])){stats[k]=clamp(x.stats[k]);source[k]=String(x.source?.[k]||'saved').slice(0,40);}});p.statProfile={v:1,stats,source};if(x.modelRevision===2||x.modelRevision===3)p.statProfile.modelRevision=x.modelRevision;if(Array.isArray(x.seasonRef)&&x.seasonRef.length===3&&typeof x.seasonRef[0]==='string'&&Number.isInteger(x.seasonRef[1])&&typeof x.seasonRef[2]==='string')p.statProfile.seasonRef=x.seasonRef.slice(0,3);}
  function set(p,k,v){ensure(p);p.statProfile.stats[k]=clamp(v);p.statProfile.source[k]='trained';}
  function grow(p,d){ensure(p);keys(p).forEach(k=>{const physical=['acceleration','fieldRange','throwPower'].includes(k), adjustment=d<0&&physical?1.0:d<0?0.45:0.55;if(Math.abs(d*adjustment)>=.5)set(p,k,value(p,k)+d*adjustment);});}
  return {keys,legal,value,ensure,set,save,grow};
})();
/* 감독모드 core — 선수 능력·가치·연봉·성장·신인 생성. DOM·실명 참조 없음, 숫자는 모두 tuning에서 읽는다. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.ManagerCore = root.ManagerCore || {}; root.ManagerCore.players = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const POS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
  const FIELD = POS.slice(0, 8);
  const PITCH_NAMES = Object.freeze({"ff":"포심","ft":"투심","si":"싱커","fc":"커터","sl":"슬라이더","cu":"커브","ch":"체인지업","fs":"스플리터","fk":"포크","kn":"너클볼","sw":"스위퍼","kc":"너클커브","cc":"서클체인지","sv":"슬러브","pm":"팜볼","sc":"스크루볼","sh":"슈트","gy":"자이로볼","vs":"종슬라이더","ki":"킥체인지업","fr":"프리즈비 슬라이더","up":"업슛","cs":"CS싱커","ct":"CS슬라이더","yp":"YP체인지업","mt":"MS투심","mw":"MS스위퍼"});
  const pitchName = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(PITCH_NAMES,id) ? PITCH_NAMES[id] : '';
  function interp(pts, x) {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = pts[i - 1], [c, d] = pts[i]; return b + (d - b) * (x - a) / (c - a); }
    return pts[pts.length - 1][1];
  }
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h ^ h >>> 15) >>> 0) / 4294967296; };

  function ovr(T, p) {
    const O = T.ovr;
    if (!p.isP) return O.B[0] * p.contact + O.B[1] * p.power + O.B[2] * p.speed;
    const v = clamp((p.velo - O.veloLo) / (O.veloHi - O.veloLo), 0, 1) * 79 + 20;
    return interp(O.pCurve, O.P[0] * p.control + O.P[1] * p.stuff + O.P[2] * v);
  }
  // 수비 자리와 맞지 않는 정도(0 = 제자리, 4 = 처음 서는 자리)
  // 실제 기록 기반 다중 포지션. 출전 경험은 없던 자리의 수비 페널티를 줄인다.
  // 50이닝은 숙련 기준(게임 내 설정), 포지션 사용 자격 제한은 아니다.
  const familiar = (p, pos) => p.pos === pos || (!p.isP && FIELD.includes(pos) && ((Array.isArray(p.positions) && p.positions.includes(pos)) || (Array.isArray(p.trainedPositions) && p.trainedPositions.includes(pos))));
  function misfit(T, p, pos) {
    if (pos === 'DH' || p.pos === pos) return 0;
    // Completed position training grants full familiarity; historical experience alone may retain a penalty.
    if (!p.isP && FIELD.includes(pos) && Array.isArray(p.trainedPositions) && p.trainedPositions.includes(pos)) return 0;
    const f = T.fit[p.pos], defaultPenalty = f && f[pos] !== undefined ? f[pos] : pos === 'C' ? T.fit.otherC : T.fit.other;
    if (!familiar(p, pos)) return defaultPenalty;
    const outs = p.fieldGames && p.fieldGames[pos] && p.fieldGames[pos].outs;
    const games = p.fieldGames && p.fieldGames[pos] && p.fieldGames[pos].games;
    const experience = Number.isFinite(outs) ? outs >= 150 ? 0.15 : outs >= 30 ? 0.6 : 1.35 : Number.isFinite(games) ? games >= 20 ? 0.4 : games >= 5 ? 0.85 : 1.35 : (p.trainedPositions || []).includes(pos) ? 0.7 : 0.85;
    return Math.min(defaultPenalty, experience);
  }
  const isStar = (T, p) => ovr(T, p) >= 70;

  // 시장에서 한 해에 받을 금액. 자유계약 전(보류권) 선수는 control 배율.
  function market(T, p, year) {
    const o = ovr(T, p), up = Math.max(0, p.pot - o) * (p.age <= 25 ? 0.12 : 0);
    const age = p.age <= 32 ? 1 : clamp(1 - (p.age - 32) * 0.07, 0.4, 1);
    return round(T, interp(T.money.curve, o + up) * age);
  }
  function round(T, v) { return Math.max(T.money.min, Math.round(v / 100) * 100); }
  const service = (p) => Number.isFinite(p.service) ? p.service : Math.max(0, p.age - (p.isP ? 20 : 21));
  const freeAgent = (T, p) => !p.foreignCategory && (p.faCount ? service(p) - (p.lastFAService || 0) >= 4 : service(p) >= (p.college ? 7 : T.money.controlYears));
  function yearly(T, p) {   // 보류권 선수의 재계약 금액: 시장가의 절반에서 연차가 쌓일수록 시장가로
    const k = freeAgent(T, p) ? 1 : clamp(T.money.control + service(p) / T.money.controlYears * 0.35, 0.4, 0.9);
    return round(T, market(T, p) * k);
  }
  const maxYears = (T, p) => T.money.years.find((r) => p.age <= r[0])[1];

  // 트레이드 가치: 종합 능력, 나이와 잠재력, 계약의 이득
  function value(T, p) {
    const V = T.value, o = ovr(T, p), w = interp(V.potWeight, p.age), eff = o * (1 - w) + Math.max(o, p.pot) * w;
    let v = Math.pow(Math.max(0, eff - V.base), V.pow) * V.scale * interp(V.age, p.age);
    v += clamp((market(T, p) - p.sal) * Math.max(1, Math.min(3, p.yr)) * V.surplus, -v * 0.6 - 3, v * 0.6 + 2);
    if (p.inj && p.inj.d > 30) v *= V.injured;
    return Math.max(0.2, v);
  }
  // 여러 명을 묶으면 뒤쪽 선수의 가치는 덜 쳐 준다(보통 선수 셋으로 스타 한 명을 데려올 수 없게)
  function bundle(T, vals) { return vals.slice().sort((a, b) => b - a).reduce((s, v, i) => s + v * (T.value.bundle[i] || 0), 0); }

  function shift(T, p, d) {   // 종합 능력이 d만큼 움직이도록 세부 능력치를 옮긴다
    if (p.isP) {
      const o = ovr(T, p), q = Object.assign({}, p, { control: p.control + 2, stuff: p.stuff + 2 }), per = Math.max(0.35, (ovr(T, q) - o) / 2), k = d / per;
      p.control = clamp(Math.round(p.control + k), 20, 99); p.stuff = clamp(Math.round(p.stuff + k), 20, 99);
      p.velo = clamp(Math.round((p.velo + d * 0.12) * 10) / 10, 120, 163);
    } else {
      p.contact = clamp(Math.round(p.contact + d * 1.05), 20, 99); p.power = clamp(Math.round(p.power + d * 1.05), 20, 99);
      p.speed = clamp(Math.round(p.speed + (d < 0 ? d * 1.1 : d * 0.3)), 20, 99);
    }
  }
  // 시즌 끝 성장·노쇠. played는 0(출전 없음)~1(주전)
  function grow(T, rng, p, played) {
    const G = T.growth, o = ovr(T, p), gap = Math.max(0, p.pot - o);
    const up = gap * interp(G.rate, p.age) * (1 - G.play + 2 * G.play * played), d = up - interp(G.drop, p.age) + rng.normal(0, G.sd);
    shift(T, p, d); ManagerStat.grow(p,d); p.age++;
    if (p.age >= 27) p.pot = Math.max(Math.round(ovr(T, p)), Math.round(p.pot - 1.5));
    return ovr(T, p) - o;
  }
  function retires(T, rng, p) {
    const pr = interp(T.growth.retire, p.age) * (ovr(T, p) >= 66 ? 0.35 : 1);
    return p.age >= 34 && (rng.chance(pr) || ovr(T, p) < T.growth.retireOvr) || p.age >= 44;
  }
  function rookie(T, rng, id, used) {
    const D = T.draft, N = T.names, isP = rng.chance(0.52), college = rng.chance(D.college);
    let name = '';
    for (let i = 0; i < 40 && (!name || used.has(name)); i++) name = rng.pick(N.last) + rng.pick(N.a) + rng.pick(N.b);
    used.add(name);
    const p = { id, name, club: '', isP, hand: rng.chance(isP ? 0.28 : 0.42) ? 'L' : 'R', age: college ? 23 : 19, college, service: 0, sal: T.money.min, yr: 3, lv: 2, fat: 0 };
    const target = clamp(rng.normal(D.ovr[0], D.ovr[1]) + (college ? 4 : 0), 32, 62);
    if (isP) {
      Object.assign(p, { role: rng.chance(0.6) ? 'SP' : 'RP', pos: 'P', control: 55, stuff: 55, velo: clamp(Math.round(rng.normal(144, 4)), 134, 157), stamina: 50 });
      p.stamina = p.role === 'SP' ? 80 : 45;
      p.ars = ['ff', 'sl'].concat(rng.chance(0.6) ? [rng.pick(['ch', 'cu', 'fk', 'fc'])] : []);
      const w = Math.round(rng.normal(0, 6)); p.control += w; p.stuff -= w;
    } else {
      p.pos = rng.pick(['C', '1B', '2B', '3B', 'SS', 'SS', 'LF', 'CF', 'CF', 'RF', '2B']);
      const w = Math.round(rng.normal(0, 7));
      Object.assign(p, { contact: 45 + w, power: 45 - w, speed: clamp(Math.round(rng.normal({ C: 38, '1B': 40, SS: 62, CF: 68, '2B': 58 }[p.pos] || 52, 9)), 25, 92) });
    }
    for (let i = 0; i < 4; i++) shift(T, p, target - ovr(T, p));
    p.pot = Math.round(clamp(rng.normal(D.pot[0], D.pot[1]), ovr(T, p) + 2, D.potMax));
    ManagerStat.ensure(p);return p;
  }
  // Official 2027 picks: factual identity, club, school and pick; all unobserved game ratings are modeled.
  function officialRookie(T,rng,row) {
    const star=row.star||{},isVet=row.returningPro===true, college=/대(?:학교)?$/.test(row.school||'')&&!isVet;
    const pos=star.position||(row.position==='P'?(rng.chance(.50)?'SP':'RP'):row.position==='IF'?rng.pick(['1B','2B','3B','SS']):row.position==='OF'?rng.pick(['LF','CF','RF']):row.position);
    const isP=pos==='SP'||pos==='RP',bias=clamp(9-row.round,-4,8),base=46+bias+rng.int(-5,6);
    const p={id:'draft27_'+row.pick,name:row.name,club:row.club,isP,hand:star.hand|| (rng.chance(isP?.28:.42)?'L':'R'),
      age:Number.isInteger(row.age)?row.age:college?22:19,college,service:0,sal:T.money.min,yr:3,lv:2,fat:0,openingFixed:1,
      draftYear:2027,draftRound:row.round,draftPick:row.pick,draftClub:row.club,draftSchool:row.school||'',returningPro:isVet};
    if(isP)Object.assign(p,{pos:'P',role:pos,control:clamp(base+rng.int(-5,6),34,80),stuff:clamp(base+rng.int(-5,6),34,80),velo:rng.int(136,151)+(bias>4?1:0),stamina:pos==='SP'?rng.int(66,82):rng.int(42,60),ars:['ff','sl','ch']});
    else Object.assign(p,{pos,positions:[pos],contact:clamp(base+rng.int(-5,6),34,80),power:clamp(base+rng.int(-8,9),31,82),speed:clamp(54+(['SS','CF','2B'].includes(pos)?9:0)+rng.int(-12,15),32,90)});
    if(isVet){p.yr=1;if(isP){p.control=Math.max(62,p.control+12);p.stuff=Math.max(62,p.stuff+12);}else{p.contact=Math.max(63,p.contact+12);p.power=Math.max(67,p.power+15);}}
    for(const [k,v] of Object.entries(star.ratings||row.ratings||{}))if(Object.hasOwn(p,k)&&Number.isFinite(v)&&['contact','power','speed','control','stuff','stamina','velo'].includes(k))p[k]=clamp(Math.round(v),20,k==='velo'?160:99);
    p.pot=isVet?Math.round(ovr(T,p)):Math.max(Math.ceil(ovr(T,p)),star.potential||clamp(base+rng.int(11,27)+(bias>4?rng.int(0,6):0),55,96));
    ManagerStat.ensure(p);return p;
  }
  // Fictional overseas candidates: choose the registered surname explicitly, never infer it by whitespace.
  // Japanese surnames precede the given name; Western names follow it. IDs identify players independently.
  const OVERSEAS_NAMES = {
    US: [['잭','조던','브랜던','크리스','루크','타일러','코디','라이언','닉','제이크'],['밀러','콜린스','브룩스','리드','워커','하워드','그린','윌슨','파커','스콧','헤이스','모건','베넷','로웰','카터']],
    DO: [['카를로스','루이스','호세','미겔','안드레스','하비에르','마누엘','라파엘'],['델가도','산토스','모랄레스','카브레라','로사리오','멘도사','페냐','로하스','메디나','소토','바르가스','아리아스']],
    JP: [['하야토','료','코지','타쿠미','유우키','렌','마사토','케이타'],['나카무라','이시카와','마츠다','하라다','스즈키','야마모토','후지모토','타카하시','이노우에','모리타','카토','사사키']],
    TW: [['젠하오','웨이팅','이항','쥔하오','즈웨이','이룽'],['린','천','리','왕','황','장','우','쉬','뤄']],
    AU: [['잭','리암','샘','조시','윌','애런','벤','네이선'],['클라크','스미스','오코너','리처즈','테일러','킹','캠벨','힐','머피','켈리']]
  };
  function foreignCandidate(T,rng,id,category,isP,year) {
    const nation = rng.pick(category === 'asia' ? ['JP','JP','JP','TW','AU'] : ['US','US','US','DO']);
    const [first,last] = OVERSEAS_NAMES[nation], given=rng.pick(first), surname=rng.pick(last);
    const p=rookie(T,rng,id,new Set());
    if (p.isP !== isP) {
      p.isP=isP;
      if(isP){['contact','power','speed'].forEach(k=>delete p[k]);Object.assign(p,{pos:'P',role:'SP',control:75,stuff:79,velo:150,stamina:82,ars:['ff','sl','ch','cu']});}
      else{['control','stuff','velo','stamina','ars','role'].forEach(k=>delete p[k]);Object.assign(p,{pos:rng.pick(['1B','LF','CF','RF','3B']),contact:69,power:72,speed:58});}
    }
    if(isP){p.role=category==='asia'&&rng.chance(.45)?'RP':'SP';p.stamina=p.role==='SP'?80:45;p.ars=['ff','sl',rng.pick(['ch','cu','fs','fk','fc'])];p.velo=clamp(Math.round(rng.normal(category==='asia'?146:150,3)),138,159);p.control=72;p.stuff=76;}else{p.pos=rng.pick(['1B','LF','CF','RF','3B','2B']);p.contact=68;p.power=category==='asia'?65:73;p.speed=clamp(rng.int(43,78),30,90);}
    const target=clamp(rng.normal(category==='asia'?64:73,5),52,87);
    for(let j=0;j<4;j++)shift(T,p,target-ovr(T,p));
    Object.assign(p,{name:surname,fullName:['JP','TW'].includes(nation)?surname+' '+given:given+' '+surname,foreignCategory:category,foreignNation:nation,foreignStatus:'candidate',foreignStartYear:year,foreignYears:0,foreignGenerated:true,age:rng.int(24,34),service:0,college:false,club:'',pot:Math.min(95,Math.round(ovr(T,p)+rng.int(0,6))),yr:0});
    if(category==='asia')p.asiaLeague=nation==='AU'?'ABL':nation==='TW'?'CPBL':'NPB';
    p.foreignUSD=Math.round(clamp((ovr(T,p)-(category==='asia'?45:50))* (category==='asia'?8500:28500),category==='asia'?80000:350000,category==='asia'?200000:1000000)/10000)*10000;
    p.sal=Math.round(p.foreignUSD*.14/100)*100; // game fixed conversion: KRW 1,400/USD; no live FX claim.
    delete p.statProfile;ManagerStat.ensure(p);return p;
  }
  return { POS, FIELD, pitchName, clamp, interp, hash, ovr, misfit, familiar, isStar, market, yearly, freeAgent, service, maxYears, value, bundle, round, grow, retires, rookie, officialRookie, foreignCandidate, shift, statProfile:ManagerStat };
});;
/* 감독모드 core — 타순·로테이션·불펜 편성, 피로, 부상. DOM·실명 참조 없음. */
(function (root, factory) {
  'use strict';
  const api = factory(typeof module === 'object' && module.exports ? require('./players.js') : root.ManagerCore.players);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ManagerCore.squad = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (P) {
  'use strict';
  const { clamp, interp, ovr, misfit, FIELD } = P;
  const fit = (p) => !p.inj && !(p.role === undefined && p.isP);
  const ready = (p) => !p.inj && !p.foreignReturnDay && p.lv === 1;

  // 오늘 실제로 낼 수 있는 능력: 피로와 조기 복귀를 뺀 값
  function eff(T, p) {
    const F = T.fatigue, e = p.soft ? T.injury.early.loss : 0;
    if (p.isP) { const k = Math.max(0, p.fat - F.pit.free) * F.pit.loss + e; return { control: Math.max(15, p.control - k), stuff: Math.max(15, p.stuff - k), velo: p.velo - k * 0.08 }; }
    const k = Math.max(0, p.fat - F.bat.free) * F.bat.loss + e;
    return { contact: Math.max(15, p.contact - k), power: Math.max(15, p.power - k), speed: Math.max(20, p.speed - k * 0.7) };
  }
  const batScore = (T, p) => { const e = eff(T, p); return 0.46 * e.contact + 0.44 * e.power + 0.1 * e.speed; };
  const armScore = (T, p) => { const e = eff(T, p); return 0.5 * e.control + 0.5 * e.stuff; };
  // 추천 시 등록/훈련 포지션과 피로를 함께 평가한다. 낯선 포지션은 주전 공백·피로 시만 허용한다.
  function slotScore(T, p, pos, rest = true) {
    const B = T.fatigue.bat, weight = T.defense.weight[pos], unknown = pos !== 'DH' && !P.familiar(p, pos);
    const fatigue = rest ? Math.max(0, p.fat - B.tired) * (B.coachRest ?? 1.4) + Math.max(0, p.fat - (B.coachSevereFrom ?? 72)) * (B.coachSevere ?? 3.5) + (p.pain ? (B.coachPain ?? 22) : 0) : 0;
    return batScore(T, p) - misfit(T, p, pos) * weight * T.defense.ovr + (pos==='DH'?0:((P.statProfile.value(p,'fieldRange')-70)*.035+(P.statProfile.value(p,'fieldReaction')-70)*.025)*weight)
      - (unknown ? T.defense.coachUnfamiliar ?? 70 : 0) - fatigue * (pos === 'DH' ? 0.5 : 1);
  }
  // 모든 배치 합을 최대화한다. 직사각형 Hungarian 배정, 입력 순서로 동률 해소.
  function assignField(T, bats, slots, rest) {
    const n = slots.length;
    if (!n || !bats.length) return {};
    const cols = bats.slice();
    while (cols.length < n) cols.push(null);
    const m = cols.length, cost = slots.map(q => cols.map(player => player ? -slotScore(T, player, q, rest) : 10000));
    const u = new Float64Array(n + 1), v = new Float64Array(m + 1), owner = new Int32Array(m + 1), way = new Int32Array(m + 1);
    for (let i = 1; i <= n; i++) {
      owner[0] = i;
      let j0 = 0;
      const min = new Float64Array(m + 1).fill(Infinity), used = new Uint8Array(m + 1);
      do {
        used[j0] = 1;
        const row = owner[j0];
        let delta = Infinity, j1 = 0;
        for (let j = 1; j <= m; j++) if (!used[j]) {
          const cur = cost[row - 1][j - 1] - u[row] - v[j];
          if (cur < min[j]) { min[j] = cur; way[j] = j0; }
          if (min[j] < delta) { delta = min[j]; j1 = j; }
        }
        for (let j = 0; j <= m; j++) {
          if (used[j]) { u[owner[j]] += delta; v[j] -= delta; }
          else min[j] -= delta;
        }
        j0 = j1;
      } while (owner[j0]);
      do { const j1 = way[j0]; owner[j0] = owner[j1]; j0 = j1; } while (j0);
    }
    const at = {};
    for (let j = 1; j <= m; j++) if (owner[j] && cols[j - 1]) at[slots[owner[j] - 1]] = cols[j - 1];
    return at;
  }
  function autoLine(T, bats, rest) {
    const order = ['C', 'SS', 'CF', '2B', '3B', 'RF', 'LF', '1B', 'DH'];
    const at = assignField(T, bats, order, rest);
    const byId = new Map(bats.map(p => [p.id, p]));
    return batOrder(T, order.filter(q => at[q]).map(q => ({ id: at[q].id, pos: q })), id => byId.get(id));
  }
  function batOrder(T, line, get) {
    const rows = line.map((x) => ({ x, e: eff(T, get(x.id)), s: batScore(T, get(x.id)) })).sort((a, b) => b.s - a.s);
    if (rows.length < 5) return rows.map((r) => r.x);
    const top = rows.slice(0, 6), lead = top.slice(1).sort((a, b) => b.e.contact * 0.6 + b.e.speed * 0.4 - a.e.contact * 0.6 - a.e.speed * 0.4)[0];
    const rest = rows.filter((r) => r !== lead), four = rest.slice(0, 3).sort((a, b) => b.e.power - a.e.power)[0], r2 = rest.filter((r) => r !== four);
    return [lead, r2[1], r2[0], four].concat(r2.slice(2)).map((r) => r.x);
  }
  // 사용자가 짠 타순에서 못 뛰는 자리만 채운다
  function patchLine(T, line, bats, rest) {
    const ok = new Map(bats.map((p) => [p.id, p])), used = new Set(), pos = new Set();
    const keep = (line || []).slice(0, 9).map((x) => { const good = x && ok.has(x.id) && !used.has(x.id) && P.POS.includes(x.pos) && !pos.has(x.pos); if (good) { used.add(x.id); pos.add(x.pos); } return good ? { id: x.id, pos: x.pos } : null; });
    while (keep.length < 9) keep.push(null);
    if (keep.every((x) => !x)) return autoLine(T, bats, rest);
    const free = P.POS.filter((q) => !pos.has(q)), gaps = [];
    keep.forEach((x, i) => {
      if (x || !free.length) return;
      const want = line && line[i] && free.includes(line[i].pos) ? line[i].pos : free[0];
      gaps.push({ i, pos: want }); free.splice(free.indexOf(want), 1);
    });
    const at = assignField(T, bats.filter(p => !used.has(p.id)), gaps.map(g => g.pos), rest);
    gaps.forEach(g => { if (at[g.pos]) keep[g.i] = { id: at[g.pos].id, pos: g.pos }; });
    return keep.filter(Boolean);
  }
  function autoStaff(T, arms) {
    const by = arms.slice().sort((a, b) => P.ovr(T, b) - P.ovr(T, a)), sp = by.filter((p) => p.role === 'SP');
    const rot = sp.slice(0, 5); by.filter((p) => p.role !== 'SP').sort((a, b) => b.stamina - a.stamina || P.ovr(T, b) - P.ovr(T, a)).forEach((p) => { if (rot.length < 5) rot.push(p); });
    const pen = by.filter((p) => !rot.includes(p)).sort((a, b) => (a.role === 'SP') - (b.role === 'SP'));
    return { rot: rot.map((p) => p.id), cl: pen[0] ? pen[0].id : null, su: pen.slice(1, 3).map((p) => p.id) };
  }
  // 1군 30명 고르기: 선발 6, 불펜 7, 야수 17(포수 2명 이상)
  function pickActive(T, all) {
    const ok = all.filter((p) => !p.inj && !p.foreignReturnDay && !(p.lock > 0 && p.lv === 2)), by = (a, b) => ovr(T, b) - ovr(T, a), out = new Set(), add = (l, n) => l.slice().sort(by).filter((p) => !out.has(p)).slice(0, n).forEach((p) => out.add(p));
    const R = T.roster, arms = ok.filter((p) => p.isP), bats = ok.filter((p) => !p.isP);
    add(arms.filter((p) => p.role === 'SP'), 6); add(arms.filter((p) => p.role !== 'SP'), R.arms - 6); add(arms, Math.max(0, R.arms - out.size));
    const n = R.active - out.size;
    add(bats.filter((p) => P.familiar(p, 'C')), 2); add(bats.filter((p) => ['SS', '2B', '3B'].some((pos) => P.familiar(p, pos))), 5); add(bats.filter((p) => ['CF', 'LF', 'RF'].some((pos) => P.familiar(p, pos))), 4);
    add(bats, Math.max(0, R.active - R.arms - (out.size - (R.active - n))));
    return out;
  }
  // 자리를 못 채우는 상태를 검사한다(이적·2군 이동 전에 확인)
  function shortage(T, all) {
    const ok = all.filter((p) => !p.inj), R = T.roster;
    if (all.length < R.min) return '보유 선수가 ' + R.min + '명보다 적어져요';
    if (ok.filter((p) => p.isP).length < R.minArms) return '던질 수 있는 투수가 ' + R.minArms + '명보다 적어져요';
    if (ok.filter((p) => !p.isP).length < R.minBats) return '뛸 수 있는 야수가 ' + R.minBats + '명보다 적어져요';
    if (!ok.some((p) => P.familiar(p, 'C'))) return '뛸 수 있는 포수가 없어져요';
    return '';
  }

  // ---- 피로와 부상 ----
  function hazard(T, p, sp) {
    const I = T.injury;
    return (p.isP ? (sp ? I.sp : I.pit) : I.bat) * (1 + Math.pow(p.fat / 60, 2) * I.fat) * (1 + Math.max(0, p.age - I.ageFrom) * I.age) * (p.pain ? I.painMul : 1) * (p.soft ? I.earlyMul : 1);
  }
  function hurt(T, rng, p) {
    const I = T.injury, k = I.kinds.filter((x) => x.t === 'A' || x.t === (p.isP ? 'P' : 'B')), x = k[rng.weighted(k.map((y) => y.w))];
    const d = rng.int(x.d[0], x.d[1]);
    p.inj = { n: x.n, d, m: d }; p.pain = 0; p.soft = 0; p.lv = 2; p.lock = 0;
    if (d >= I.scar) P.shift(T, p, -rng.int(1, 3));
    return p.inj;
  }
  function tire(T, p, pos, pc, sp) {
    const F = T.fatigue, old = Math.max(0, p.age - F.bat.ageFrom);
    const add = p.isP ? (sp ? pc * F.pit.spPer : F.pit.rpBase + pc * F.pit.rpPer) : (F.bat.play[pos] || 0) + (pos === 'DH' ? 0 : old * F.bat.age);
    p.fat = clamp(Math.round((p.fat + add) * 10) / 10, 0, 100);
  }
  // 경기 뒤 하루가 지난다. off=휴식일
  function recover(T, p, off, days) {
    const F = T.fatigue, n = days || 1;
    for (let i = 0; i < n; i++) p.fat = Math.max(0, Math.round((p.isP ? p.fat - F.pit.rest : p.fat - F.bat.rest - p.fat * F.bat.restPct - (off ? F.bat.dayOff : 0)) * 10) / 10);
    if (p.pain) p.pain = Math.max(0, p.pain - n);
    if (p.lock) p.lock = Math.max(0, p.lock - n);
    if (p.soft) p.soft = Math.max(0, p.soft - n);
    if (p.inj) { p.inj.d -= n; if (p.inj.d <= 0) { delete p.inj; p.fat = 0; return true; } }
    return false;
  }
  function canEarly(T, p) { const E = T.injury.early; return !!p.inj && p.inj.d <= E.maxDays && p.inj.d <= Math.max(3, p.inj.m * E.share); }
  const pitchLimit = (T, p, sp) => { const L = T.limit[sp ? 'SP' : 'RP']; return L[0] + p.stamina * L[1]; };
  return { fit, ready, eff, batScore, armScore, slotScore, autoLine, batOrder, patchLine, autoStaff, pickActive, shortage, hazard, hurt, tire, recover, canEarly, pitchLimit, interp, FIELD };
});;
/* 감독모드 core — 타석 단위 경기 진행. 상태(m)는 JSON 그대로 저장할 수 있다.
   타석 판정과 주자 이동은 engine.plateAppearance / engine.advance(career/engine/sim.js)가 하고, 여기서는 교체·기록·승패만 다룬다.
   난수는 타석 번호마다 새로 만들므로 저장하고 다시 열어도 결과가 바뀌지 않는다. */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./players.js') : root.ManagerCore.players, node ? require('./squad.js') : root.ManagerCore.squad);
  if (node) module.exports = api; else root.ManagerCore.match = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (P, S) {
  'use strict';
  const { clamp } = P;
  const inc = (o, k, n) => { if (n) o[k] = (o[k] || 0) + n; };
  const isHit = (r) => r === '1B' || r === '2B' || r === '3B' || r === 'HR';

  // teams: [{club, line, sp, cl, su, bench:[ids], pen:[ids]}] 원정, 홈 순서
  function create(o) {
    return { v: 1, seed: o.seed, n: 0, post: !!o.post, inn: 1, half: 0, outs: 0, bases: [null, null, null], score: [0, 0], runs: [[], []], hits: [0, 0], err: [0, 0], eo: 0, done: false, wc: null, lc: null,
      t: o.teams.map((t) => ({ club: t.club, line: t.line.map((x) => ({ id: x.id, pos: x.pos })), i: 0, p: t.sp, sp: t.sp, cl: t.cl, su: t.su.slice(), bench: t.bench.slice(), out: [], pen: t.pen.slice(), arms: [{ id: t.sp, lead: 0, inn: 1 }], pc: { [t.sp]: 0 }, spR: 0, tired: null })),
      b: {}, q: {}, last: null, log: [] };
  }
  function make(cx) {   // cx: {T, get(id), engine, rng, park(clubId)}
    const { T, get, engine } = cx, PN = cx.pitches || {};
    const box = (o, id) => o[id] || (o[id] = {});
    const lead = (m, s) => m.score[s] - m.score[1 - s];
    function arsenal(p) { const l = (p.ars || []).filter((x) => P.pitchName(x) && (PN[x] || !cx.pitches)); return (l.length ? l : ['ff', 'sl']).map((id) => ({ id, lv: p.stuff })); }
    // 리그 주전 평균에서 떨어진 정도를 넓혀, 선수 능력 차이가 한 시즌 승수에 드러나게 한다
    const wide = (k, v) => clamp(T.gap[k] + (v - T.gap[k]) * ((k==='control'||k==='stuff')&&v<T.gap[k]?(T.gap.pitchBelow??T.gap.k):T.gap.k) + (k === 'contact' || k === 'power' ? T.gap.bat : 0), 12, 112);
    // The DB evidence floor is supplemental movement, not legacy OVR.
    // Retain speed gains/aging relative to the stock value and apply the
    // same fatigue/early-return deduction as ordinary movement.
    function runnerSpeed(p,e=S.eff(T,p)){
      return globalThis.SignatureStatProfile?.movementSpeed(p,e.speed)||e.speed;
    }
    function batter(id) { const p = get(id), e = S.eff(T, p); return { id, contact: wide('contact', e.contact), power: wide('power', e.power), speed: runnerSpeed(p,e),statProfile:p.statProfile }; }
    function pitcher(m, t) {
      const p = get(t.p), e = S.eff(T, p), sp = t.p === t.sp, pc = t.pc[t.p] || 0, over = Math.max(0, pc - S.pitchLimit(T, p, sp)), k = over * T.limit.tired * (1-(P.statProfile.value(p,'tempo')-70)*.003), pressure=m.inn>=7&&Math.abs(m.score[0]-m.score[1])<=2&&m.bases.some(Boolean)?(P.statProfile.value(p,'mental')-70)*.04:0;
      return { id: t.p, control: Math.max(12, wide('control', e.control) - k + pressure), stuff: Math.max(12, wide('stuff', e.stuff) - k), velo: clamp(e.velo - over * 0.04, 110, 170), pc: 40 + over, outs: 0, pitches: arsenal(p),stamina:p.stamina,statProfile:p.statProfile };
    }
    const over = (m, s) => { const t = m.t[s], p = get(t.p); return (t.pc[t.p] || 0) - S.pitchLimit(T, p, t.p === t.sp); };
    const freshPen = (t) => t.pen.filter((id) => get(id).fat < T.fatigue.pit.rpReady && !get(id).pain);

    function swapPitcher(m, s, id) {
      const t = m.t[s], i = t.pen.indexOf(id);
      if (m.done || i < 0) return false;
      t.pen.splice(i, 1); t.p = id; t.pc[id] = 0; t.arms.push({ id, lead: lead(m, s), inn: m.inn, on: m.bases.filter(Boolean).length });
      m.log.push({ i: m.inn, h: m.half, k: 'sub', s, x: 'P', id }); if(m.log.length>60)m.log.splice(0,m.log.length-60); return true;
    }
    // 타순 slot의 선수를 벤치 선수로 바꾼다. 주자로 나가 있으면 대주자가 된다.
    function swapBat(m, s, slot, id) {
      const t = m.t[s], i = t.bench.indexOf(id), x = t.line[slot];
      if (m.done || i < 0 || !x) return false;
      const run = m.half === s ? m.bases.findIndex((b) => b && b.id === x.id) : -1, up = m.half === s && t.i % 9 === slot;
      t.bench.splice(i, 1); t.out.push([x.id, x.pos]); m.log.push({ i: m.inn, h: m.half, k: 'sub', s, x: run >= 0 ? 'R' : up ? 'H' : 'F', id, o: x.id }); if(m.log.length>60)m.log.splice(0,m.log.length-60);
      if (run >= 0) m.bases[run] = Object.assign({}, m.bases[run], { id, speed: runnerSpeed(get(id)) });
      t.line[slot] = { id, pos: x.pos };
      // 공격 중 교체된 선수는 다음 수비 이닝 전까지 수비 미출장 상태다.
      if (m.half === s) t.line[slot].offField = true;
      return true;
    }
    function movePos(m, s, a, b) { const l = m.t[s].line; if (m.done || !l[a] || !l[b]) return false; [l[a].pos, l[b].pos] = [l[b].pos, l[a].pos]; return true; }

    // 경기 중 변경안: 타순은 잠금, 수비 위치만 교환한다. 원본은 검증 성공까지 변경하지 않는다.
    function previewPlan(m, s, plan) {
      if (!m || m.done || (s !== 0 && s !== 1) || m.half === s || !plan || !Array.isArray(plan.line)) return { ok: false, error: '수비 교체가 가능한 타석 사이에 다시 시도하세요.' };
      const t = m.t[s], line = plan.line, positions = t.line.map(x => x.pos);
      if (line.length !== t.line.length || line.some(x => !x || typeof x.id !== 'string' || typeof x.pos !== 'string') || new Set(line.map(x => x.id)).size !== line.length || new Set(line.map(x => x.pos)).size !== line.length || line.some(x => !positions.includes(x.pos))) return { ok: false, error: '선수와 수비 위치는 중복될 수 없어요.' };
      if (line.some((x, i) => x.id !== t.line[i].id && (!t.bench.includes(x.id) || !get(x.id) || get(x.id).isP || get(x.id).inj))) return { ok: false, error: '교체된 선수는 다시 출전할 수 없어요.' };
      const p = plan.pitcher;
      if (p !== t.p && (!t.pen.includes(p) || !get(p) || !get(p).isP || get(p).inj)) return { ok: false, error: '현재 불펜에서 교체 가능한 투수를 고르세요.' };
      const next = JSON.parse(JSON.stringify(m));
      if (p !== t.p && !swapPitcher(next, s, p)) return { ok: false, error: '투수 교체를 진행할 수 없어요.' };
      for (let i = 0; i < line.length; i++) {
        if (line[i].id !== t.line[i].id && !swapBat(next, s, i, line[i].id)) return { ok: false, error: '야수 교체를 진행할 수 없어요.' };
        next.t[s].line[i].pos = line[i].pos;
      }
      // 포지션만 바꾼 것은 타순이나 방출 기록에 영향을 주지 않는다.
      return { ok: true, value: next };
    }
    function applyPlan(m, s, plan) {
      const r = previewPlan(m, s, plan);
      if (r.ok) Object.assign(m, r.value);
      return r;
    }

    // 지금 상황에서 코치가 권하는 구원 투수
    function relief(m, s) {
      const t = m.t[s], L = lead(m, s), pool = freshPen(t), all = pool.length ? pool : t.pen.slice().sort((a, b) => get(a).fat - get(b).fat).slice(0, 2);
      if (!all.length) return null;
      const sc = (id) => S.armScore(T, get(id)) - get(id).fat * 0.12, best = (l) => l.slice().sort((a, b) => sc(b) - sc(a))[0], has = (id) => all.includes(id);
      if (m.inn >= 9 && L >= 0 && L <= 3 && has(t.cl)) return t.cl;
      const mid = all.filter((id) => id !== t.cl), rest = mid.filter((id) => !t.su.includes(id));
      if (!mid.length) return all[0];
      if (m.inn >= 7 && L >= 0 && L <= 3) { const su = t.su.filter(has); if (su.length) return best(su); return best(mid); }
      if (!rest.length) return best(mid);
      if (Math.abs(L) >= 5 || m.inn <= 5) return rest.slice().sort((a, b) => get(b).stamina - get(a).stamina || sc(a) - sc(b))[0];
      return best(rest);
    }
    // 바꿔야 하는 이유(없으면 '')
    function hookReason(m, s) {
      const t = m.t[s], p = get(t.p), pc = t.pc[t.p] || 0, sp = t.p === t.sp, clean = m.outs === 0 && !m.bases.some(Boolean), L = lead(m, s);
      if (!t.pen.length) return '';
      if (p.pain && pc > 0) return '통증';
      if (sp) {
        if (t.spR >= T.limit.runs) return '실점이 많음';
        if (pc >= Math.min(T.limit.hook + 8, S.pitchLimit(T, p, true) + 12)) return '투구 수가 많음';
        if (clean && pc >= Math.min(T.limit.hook - 8, S.pitchLimit(T, p, true) - 2) && m.inn >= 6) return '투구 수가 많음';
        if (m.inn >= 9 && clean && L >= 1 && L <= 3 && pc > 70 && t.pen.includes(t.cl) && get(t.cl).fat < T.fatigue.pit.rpReady) return '마무리 상황';
        return '';
      }
      const me = t.arms[t.arms.length - 1], q = m.q[t.p] || {};
      if (over(m, s) >= 6) return '한계 투구 수를 넘김';
      if (clean && m.inn >= 9 && L >= 1 && L <= 3 && t.p !== t.cl && t.pen.includes(t.cl) && get(t.cl).fat < T.fatigue.pit.rpReady) return '마무리 상황';
      if (clean && (q.outs || 0) >= 3 && me.inn < m.inn && m.inn >= 6 && Math.abs(L) <= 4 && t.p !== t.cl) return '맡은 이닝을 마침';
      if (over(m, s) >= -3 && clean) return '투구 수가 많음';
      return '';
    }
    // 코치의 대타 추천: 7회 이후 지고 있거나 동점일 때
    function pinch(m, s) {
      const t = m.t[s], slot = t.i % 9, x = t.line[slot];
      if (m.inn < 7 || lead(m, s) > 0 || lead(m, s) < -4 || !t.bench.length) return null;
      const opp = get(m.t[1 - s].p), sc = (id) => S.slotScore(T, get(id), 'DH', true) + plat(get(id), opp);
      // 대타의 당장 타격 능력에는 아직 서지 않은 수비 위치를 감점하지 않는다.
      const c = t.bench.filter((id) => !get(id).pain).sort((a, b) => sc(b) - sc(a) || P.misfit(T,get(a),x.pos)-P.misfit(T,get(b),x.pos))[0];
      return c && sc(c) > sc(x.id) + 5 ? c : null;
    }
    function plat(b, p) { const L = T.platoon; return b.hand === 'S' ? L.switch : b.hand === p.hand ? L.same : L.opp; }
    function coach(m, s) {   // 컴퓨터 감독(위임 포함)이 타석 전에 하는 일
      const def = m.half === s ? null : hookReason(m, s);
      if (def) { const r = relief(m, s); if (r) swapPitcher(m, s, r); }
      if (m.half === s) { const h = pinch(m, s); if (h) swapBat(m, s, m.t[s].i % 9, h); }
    }
    function defense(m, s) {   // 수비 구멍: 자리에 맞지 않는 정도의 합
      return m.t[s].line.reduce((a, x) => a + P.misfit(T,get(x.id),x.pos)*T.defense.weight[x.pos],0);
    }

    function checkLead(m, before, s) {
      const now = Math.sign(m.score[s] - m.score[1 - s]);
      if (now === before) return;
      if (now > 0) { m.wc = { s, id: m.t[s].p }; m.lc = { s: 1 - s, id: m.last && m.last.charge || m.t[1 - s].p }; }
      else if (now === 0) { m.wc = null; m.lc = null; }
    }
    // 아웃이 될 타구를 놓칠 확률: 타구 종류와 그 야수의 수비 자리 어긋남으로 정한다
    function errChance(m, d, r) {
      const X = T.error, x = r.fielder === 'P' ? null : m.t[d].line.find((l) => l.pos === r.fielder);
      const p=x?get(x.id):get(m.t[d].p), handling=x?P.statProfile.value(p,'catching'):70;
      return !r.fielder || r.great ? 0 : Math.min(X.max, (r.how === 'GO' ? X.ground : X.air) * (1 + (x ? P.misfit(T, p, x.pos) * X.misfit : 0))*(1-(handling-70)*.007));
    }
    // 수비수가 기본 위치에서 타구까지 움직인 거리 ÷ 제때 갈 수 있는 거리. 1을 넘으면 몸을 던져야 닿는 공
    function reach(h) {
      const W = T.watch, f = W.spot[h.fielder]; if (!f || !h.T) return 0; const a = h.th * Math.PI / 180;
      if (h.type === 'gb') return Math.abs(Math.sin(a - Math.atan2(f[0], f[1]))) * Math.hypot(f[0], f[1]) / W.side;
      return Math.hypot(Math.sin(a) * h.dist - f[0], Math.cos(a) * h.dist - f[1]) / Math.max(1, (W.spot[h.fielder][1] > 50 ? W.runOut : W.runIn) * (h.T - 0.3));
    }
    // 보여 줄 만한 장면인가: crit(승부처) · key(득점, 실책, 호수비, 병살, 도루 실패) · ''
    function highlight(b, ev, m) {
      const H = T.watch, s = ev.h, was = b.score[s] - b.score[1 - s], now = m.score[s] - m.score[1 - s], turn = Math.sign(was) !== Math.sign(now), risp = !!(b.bases[1] || b.bases[2]);
      if (ev.walk || ev.runs && turn && (ev.i >= H.turnFrom || ev.runs >= H.bigRuns)) return 'crit';
      if (ev.i >= H.lateFrom && Math.abs(was) <= H.close && (ev.runs || risp && ev.end || ev.end && ev.dp || ev.res === 'E' && risp)) return 'crit';
      return ev.steal?.double || ev.runs || ev.res === 'E' || ev.great || ev.dp || ev.tp || ev.steal && !ev.steal.ok ? 'key' : '';
    }
    // 한 타석. order: null | 'bunt' | 'walk' | 'doubleSteal13'. 돌려주는 값은 화면이 그대로 보여 준다.
    // out(빈 객체)을 주면 인게임 화면이 그대로 재생할 자료를 담는다: 타석 전 상태, 공 목록, 타석 뒤 주자
    function step(m, order, out) {
      if (m.done) return null;
      const s = m.half, d = 1 - s, off = m.t[s], def = m.t[d], rng = cx.rng(m.seed + ':' + (m.n++));
      engine.park(m.t[1].club);
      const slot = off.i % 9, id = off.line[slot].id, bp = get(id), pp = get(def.p), before = Math.sign(m.score[s] - m.score[d]);
      const ev = { i: m.inn, h: s, k: 'pa', id, p: def.p, res: '', how: '', f: '', runs: 0, outs0: m.outs, on: m.bases.map((b) => (b ? b.id : null)) };
      const was = { inn: m.inn, half: s, outs: m.outs, bases: m.bases.slice(), score: m.score.slice() }, trace = []; if (out) Object.assign(out, { was, trace, ev, pc: def.pc[def.p] || 0 });
      // 도루
      const r1 = m.bases[0], St = T.steal;
      if (order === 'doubleSteal13' && r1 && !m.bases[1] && m.bases[2] && m.outs < 3) {
        // 1루 주자는 2루로, 포수의 2루 송구를 이용해 3루 주자가 홈 쇄도.
        // 홈 송구와 태그에서 승부가 나며, 독립적인 도루·득점 기록은 PA와 분리한다.
        const r3 = m.bases[2], safe = rng.chance(clamp(.36 + (r3.speed - 50) * .006 + (r1.speed - 50) * .002, .12, .78));
        m.bases = [null, r1, null]; inc(box(m.b,r1.id),'sb',1);
        ev.steal = { id:r1.id, ok:true, homeId:r3.id, homeOk:safe, double:true };
        if (safe) {
          inc(box(m.b,r3.id),'sb',1); inc(box(m.b,r3.id),'r',1);
          const charge=r3.pid||def.p;
          if(!r3.ue && m.outs+(m.eo||0)<3)inc(box(m.q,charge),'er',1);
          if(charge===def.sp)def.spR++;
          m.score[s]++; m.runs[s][m.inn-1]=(m.runs[s][m.inn-1]||0)+1; m.last={charge}; checkLead(m,before,s);
          if(s===1&&m.inn>=9&&m.score[1]>m.score[0]){def.pc[def.p]=(def.pc[def.p]||0)+1;ev.res='DS';ev.by=[];ev.sc=m.score.slice();if(out)out.bases=m.bases.slice();return close(m,ev,was);}
        } else {
          inc(box(m.b,r3.id),'cs',1);m.outs++;inc(box(m.q,def.p),'outs',1);
          if(m.outs>=3){def.pc[def.p]=(def.pc[def.p]||0)+1;ev.res='CS';ev.by=[];if(out)out.bases=m.bases.slice();return close(m,ev,was);}
        }
      } else if (!order && r1 && !m.bases[1] && m.outs < 2 && rng.chance(clamp((St.floor + Math.pow(Math.max(0, r1.speed - St.from) / 50, St.curve) * St.tryPer)*(1+(P.statProfile.value(get(r1.id),'acceleration')-70)*.008)*(get(r1.id).runningModel?.attempt||1), 0, St.maxTry))) {
        const catcher=def.line.find(v=>v.pos==='C'), arm=catcher?P.statProfile.value(get(catcher.id),'throwPower'):70;
        const good = rng.chance(clamp(St.base + (r1.speed - St.from) * St.per + (P.statProfile.value(get(r1.id),'acceleration')-70)*.0016-(P.statProfile.value(pp,'pickoff')-70)*.0012-(arm-70)*.0014+(get(r1.id).runningModel?.bonus||0), 0.5, St.maxSafe));
        inc(box(m.b, r1.id), good ? 'sb' : 'cs', 1); ev.steal = { id: r1.id, ok: good };
        if (good) { m.bases[1] = r1; m.bases[0] = null; }
        else { m.bases[0] = null; m.outs++; inc(box(m.q, def.p), 'outs', 1); if (m.outs >= 3) { ev.res = 'CS'; if (out) out.bases = m.bases.slice(); return close(m, ev, was); } }
      }
      const st = { outs: m.outs, bases:m.bases.map(b=>b?Object.assign({},b,{statProfile:get(b.id).statProfile}):null) }, bat = batter(id), pit = pitcher(m, def), pc0 = pit.pc; pit.trace = trace;
      let r, adv;
      const mod = plat(bp, pp) + (s === 1 ? T.homeEdge / 2 : -T.homeEdge / 2);
      bat.contact += mod; bat.power += mod; bat.pid = def.p;
      if (order === 'walk') { r = { res: 'BB', ibb: true }; pit.pc++; adv = engine.advance(rng, st, r, bat); }
      else if (order === 'bunt' && m.outs < 2 && m.bases.some(Boolean)) {
        pit.pc += rng.int(1, 3); const u = rng.next(), hit = clamp(T.bunt.hit + Math.max(0, bat.speed - 60) * T.bunt.speed + (P.statProfile.value(bp,'acceleration')-70)*.0006,0,T.bunt.ok);
        if (u < hit) { r = { res: '1B', how: 'BUNT', type: 'gb', fielder: '3B' }; adv = engine.advance(rng, st, { res: 'BB' }, bat); }
        else if (u < T.bunt.ok) {
          r = { res: 'SH', how: 'BUNT', type: 'gb', fielder: 'P' }; const B = st.bases, runs = B[2] ? [B[2]] : [];
          st.bases = [null, B[0], B[1]]; adv = { runs, outs: 1 };
        } else { r = { res: 'OUT', how: 'BUNTX', type: 'gb', fielder: 'C' }; const i = st.bases[2] ? 2 : st.bases[1] ? 1 : 0; st.bases[i] = null; for (let k = i; k > 0; k--) if (!st.bases[k]) { st.bases[k] = st.bases[k - 1]; st.bases[k - 1] = null; } st.bases[0] = bat; adv = { runs: [], outs: 1 }; }
      } else { r = engine.plateAppearance(rng, bat, pit, defense(m, d) * T.defense.k + dayForm(m, s),{pitcher:pp,lineup:def.line.filter(x=>x.pos!=='DH').map(x=>Object.assign({},get(x.id),{pos:x.pos}))}); const hit = trace.length ? trace[trace.length - 1].h : null; if (hit && r.res === 'OUT' && (hit.great || reach(hit) > T.watch.dive)) r.great = true;
        if (r.res === 'OUT' && rng.chance(errChance(m, d, r))) {   // 실책: 타자는 1루, 주자는 한 베이스씩
          r = Object.assign({}, r, { res: 'E' }); const B = st.bases; adv = { runs: B[2] ? [B[2]] : [], outs: 0 }; bat.ue = true; st.bases = [bat, B[0], B[1]]; m.err[d]++;
        } else adv = engine.advance(rng, st, r, bat); }
      off.i++; def.pc[def.p] = (def.pc[def.p] || 0) + Math.max(1, pit.pc - pc0);
      // 진루 함수가 돌려준 주자 객체에서 필요한 값만 남긴다
      m.bases = st.bases.map((b) => (b ? Object.assign({ id: b.id, speed: b.speed, pid: b.pid }, b.ue ? { ue: true } : null) : null));
      const L = box(m.b, id), Q = box(m.q, def.p), runs = adv.runs.length;
      inc(L, 'pa', 1); inc(Q, 'tbf', 1); inc(Q, 'outs', adv.outs);
      if (r.res === 'BB') { inc(L, 'bb', 1); inc(Q, 'bb', 1); } else if (r.res === 'HBP') { inc(L, 'hbp', 1); inc(Q, 'hbp', 1); }
      else if (adv.sf) inc(L, 'sf', 1); else if (r.res === 'SH') inc(L, 'sh', 1);
      else { inc(L, 'ab', 1); if (r.res === 'K') { inc(L, 'so', 1); inc(Q, 'so', 1); } if (isHit(r.res)) { inc(L, 'h', 1); inc(Q, 'h', 1); m.hits[s]++; } inc(L, 'd2', +(r.res === '2B')); inc(L, 'd3', +(r.res === '3B')); if (r.res === 'HR') { inc(L, 'hr', 1); inc(Q, 'hr', 1); } }
      if (adv.dp) inc(L, 'gidp', 1); else if (r.res !== 'E') inc(L, 'rbi', runs);
      const lost = m.outs + (m.eo || 0) >= 3; if (r.res === 'E') m.eo = (m.eo || 0) + 1;   // 실책이 없었으면 이미 끝났을 이닝이면 비자책
      let charge = def.p, goAheadCharge=null; const leadBeforeRuns=m.score[s]-m.score[d];
      adv.runs.forEach((x,i) => { inc(box(m.b, x.id), 'r', 1); const o = x.pid || def.p; if (!x.ue && !lost && r.res !== 'E') inc(box(m.q, o), 'er', 1); if (o === def.sp) def.spR++; charge = o; if(leadBeforeRuns<=0&&leadBeforeRuns+i+1===1)goAheadCharge=o; });
      m.outs += adv.outs; m.score[s] += runs; m.runs[s][m.inn - 1] = (m.runs[s][m.inn - 1] || 0) + runs;
      m.last = { charge:goAheadCharge||charge }; checkLead(m, ev.steal?.double && ev.steal.homeOk ? Math.sign(m.score[s] - runs - m.score[d]) : before, s);
      if(trace.length){const last=trace.at(-1);if(P.pitchName(last.id)){ev.pitch=last.id;ev.pitchVelo=last.v;}}
      Object.assign(ev, { looking: r.res === 'K' && (r.looking===true || trace.at(-1)?.k === 'S'), so: Q.so || 0, res: r.res, how: r.how || '', f: r.fielder || '', dist: Math.round(r.dist || 0), type: r.type || '', runs, dp: !!adv.dp, tp: !!adv.tp, sf: !!adv.sf, ibb: !!r.ibb, by: adv.runs.map((x) => x.id), sc: m.score.slice(), great: !!r.great }); if (out) out.bases = m.bases.slice();
      return close(m, ev, was);
    }
    // 경기마다 타선이 잘 맞는 날과 막히는 날(표준점수)
    function dayForm(m, s) { let u = 0; for (let q = 0; q < 6; q++) u += P.hash('day' + q + ':' + m.seed + ':' + s); return (u - 3) * Math.SQRT2 * T.clutch; }
    function close(m, ev, was) {
      if (m.runs[m.half][m.inn - 1] === undefined) m.runs[m.half][m.inn - 1] = 0;
      const max = m.post ? T.season.postMax : 9 + T.season.extra;
      if (m.half === 1 && m.inn >= 9 && m.score[1] > m.score[0]) { m.done = true; ev.walk = true; }
      else if (m.outs >= 3) {
        ev.end = true; m.outs = 0; m.eo = 0; m.bases = [null, null, null];
        if (m.half === 0) { if (m.inn >= 9 && m.score[1] > m.score[0]) m.done = true; else m.half = 1; }
        else if (m.inn >= 9 && m.score[0] !== m.score[1] || m.inn >= max) m.done = true;
        else { m.half = 0; m.inn++; }
      }
      // 새 수비 이닝이 실제 시작되면 그 팀의 대타·대주자 면제를 해제한다.
      if (!m.done && m.half !== was.half) m.t[1 - m.half].line.forEach(x => { delete x.offField; });
      ev.done = m.done; ev.hl = highlight(was, ev, m); m.log.push(ev);
      if (m.log.length > 60) m.log.splice(0, m.log.length - 60);
      if (m.done) decide(m);
      return ev;
    }
    function decide(m) {
      const w = m.score[1] > m.score[0] ? 1 : m.score[0] > m.score[1] ? 0 : -1;
      m.t.forEach((t) => { inc(box(m.q, t.sp), 'gs', 1); t.arms.forEach((a) => inc(box(m.q, a.id), 'g', 1)); });
      if (w < 0) { m.dec = { tie: true }; return; }
      const t = m.t[w], out = (id) => (m.q[id] || {}).outs || 0; let win = m.wc && m.wc.s === w ? m.wc.id : t.p;
      if (win === t.sp && out(t.sp) < 15 && t.arms.length > 1) win = t.arms.slice(1).sort((a, b) => out(b.id) - out(a.id))[0].id;
      const loss = m.lc && m.lc.s === 1 - w ? m.lc.id : m.t[1 - w].p, dec = { w: win, l: loss };
      const last = t.arms[t.arms.length - 1];
      if (last.id !== win && t.arms.length > 1 && last.lead > 0 && (last.lead <= 3 && out(last.id) >= 3 || last.lead <= (last.on || 0) + 2 || out(last.id) >= 9)) dec.sv = last.id;
      dec.hld = t.arms.slice(1, -1).filter((a, i) => a.id !== win && a.lead > 0 && a.lead <= 3 && out(a.id) > 0 && t.arms[i + 2].lead > 0).map((a) => a.id);
      inc(box(m.q, win), 'w', 1); inc(box(m.q, loss), 'l', 1); if (dec.sv) inc(box(m.q, dec.sv), 'sv', 1); dec.hld.forEach((id) => inc(box(m.q, id), 'hld', 1));
      m.dec = dec;
    }
    // 중계를 멈출 만한 상황인가(사용자 팀 s 기준)
    function moment(m, s) {
      if (m.done) return '';
      const L = m.score[s] - m.score[1 - s], risp = !!(m.bases[1] || m.bases[2]);
      if (m.half !== s) {
        const h = hookReason(m, s); if (h) return '투수 교체를 생각할 때: ' + h;
        if (m.inn >= 7 && Math.abs(L) <= 2 && risp) return '실점 위기';
      } else {
        const h = pinch(m, s); if (h) return '대타를 낼 만한 상황';
        if (m.inn >= 7 && L <= 0 && L >= -3 && risp) return '득점 기회';
      }
      return '';
    }
    function auto(m, side) { let g = 0; while (!m.done && g++ < 2000) { coach(m, 0); coach(m, 1); step(m); } return m; }
    return { step, coach, auto, runnerSpeed, swapPitcher, swapBat, movePos, previewPlan, applyPlan, relief, hookReason, pinch, plat, defense, moment, over, freshPen };
  }
  return { create, make, isHit };
});;
/* 감독모드 core — 리그 진행, 이적시장, 신인 지명, 구단 신뢰. 상태(w)는 JSON 그대로 저장한다. DOM·실명 참조 없음.
   난수는 동작마다 seed와 순번으로 새로 만든다. 저장 뒤 다시 열어 같은 동작을 하면 같은 결과가 나온다. */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports, C = node ? null : root.ManagerCore;
  const api = node ? factory(require('./players.js'), require('./squad.js'), require('./match.js')) : factory(C.players, C.squad, C.match);
  if (node) module.exports = api; else C.world = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (P, S, M) {
  'use strict';
  const { clamp, interp, ovr, value } = P;
  const DAY = 86400000, STAGE = { WC: '와일드카드', SPO: '준플레이오프', PO: '플레이오프', KS: '한국시리즈' };
  const GROUP = { P: null, C: 'C', '1B': 'IF', '2B': 'IF', '3B': 'IF', SS: 'IF', LF: 'OF', CF: 'OF', RF: 'OF', DH: 'OF' }, DEPTH = { C: 2, IF: 6, OF: 5, SP: 6, RP: 8 };
  const groupOf = (p) => (p.isP ? p.role : GROUP[p.pos] || 'IF');


  // 2027 KBO schedule structure (official notice 12278): opening 2, 43 three-game
  // series, one 4-game series after the six-day All-Star break, then 9 makeup
  // games. This is a generated fictional fixture list, not the published matchups.
  const SERIES_FORMAT = 1, JAMSIL = ['c01','c02'], HOME_2027 = ['c02','c06','c07','c08','c10'];
  function seriesOpenDay(y) {
    if(y===2027)return Date.UTC(y,2,20);
    const d=new Date(Date.UTC(y,2,28));while(d.getUTCDay()!==6)d.setUTCDate(d.getUTCDate()-1);return d.getTime();
  }
  function nextSeriesDay(t){return t+DAY*(new Date(t).getUTCDay()===1?1:0);}
  function seriesCalendar(y){
    const slots=[],dates=[],meta=[];let t=seriesOpenDay(y),breakIndex=-1;
    for(let s=0;s<45;s++){
      const d=new Date(t);let n=s===0?2:3;
      // The first Friday in the July 7-13 window naturally follows a Thursday.
      if(s&&breakIndex<0&&d.getUTCMonth()===6&&d.getUTCDate()>=7&&d.getUTCDate()<=13&&d.getUTCDay()===5){breakIndex=s;t+=6*DAY;n=4;}
      slots.push(n);
      for(let j=0;j<n;j++){dates.push(t+j*DAY);meta.push({length:n,game:j+1,makeup:false});}
      t=nextSeriesDay(t+n*DAY);
    }
    for(let j=0;j<9;j++){dates.push(t);meta.push({length:1,game:1,makeup:true});t=nextSeriesDay(t+DAY);}
    if(breakIndex<0||dates.length!==144)throw Error('invalid series calendar');
    return {slots,breakIndex,dates,meta,next:t};
  }
  // Exactly nine perfect matchings of the 45 distinct opponent pairs.
  function matchupRounds(rng,ids){
    const a=rng.shuffle(ids),rounds=[];
    for(let r=0;r<9;r++){rounds.push(Array.from({length:5},(_,i)=>[a[i],a[9-i]]));a.splice(1,0,a.pop());}
    return rounds;
  }
  // Each team holds the better home split (9-7) against 4 or 5 opponents.
  // One Jamsil host per slate; fix complementary LG/Doosan orientations first,
  // then match the remaining edges to exact per-team home-majority quotas.
  function majorityHomes(rng,ids,rounds,y){
    const high=new Set(HOME_2027.every(id=>ids.includes(id))?HOME_2027:ids.slice(0,5));
    const quota=new Map(ids.map(id=>[id,4+Number(high.has(id)===(y%2===1))]));
    const shares=JAMSIL.every(id=>ids.includes(id)),cross=shares?rounds.map((r,i)=>({i,a:r.findIndex(p=>p.includes(JAMSIL[0])),b:r.findIndex(p=>p.includes(JAMSIL[1]))})).filter(q=>q.a!==q.b):[];
    const patterns=shares?rng.shuffle(Array.from({length:1<<cross.length},(_,i)=>i).filter(n=>{let k=0;for(;n;n>>=1)k+=n&1;return k===4;})):[0];
    for(const mask of patterns){
      const left=new Map(quota),oriented=rounds.map(r=>r.map(()=>null)),edges=[];
      const set=(r,i,h)=>{oriented[r][i]=h;left.set(h,left.get(h)-1);};
      if(shares){
        rounds.forEach((r,i)=>{const j=r.findIndex(p=>p.includes(JAMSIL[0])&&p.includes(JAMSIL[1]));if(j>=0)set(i,j,quota.get(JAMSIL[0])===5?JAMSIL[0]:JAMSIL[1]);});
        cross.forEach((q,j)=>{const homeA=!!(mask&(1<<j)),a=rounds[q.i][q.a],b=rounds[q.i][q.b];set(q.i,q.a,homeA?JAMSIL[0]:a.find(x=>x!==JAMSIL[0]));set(q.i,q.b,homeA?b.find(x=>x!==JAMSIL[1]):JAMSIL[1]);});
      }
      if([...left.values()].some(n=>n<0))continue;
      rounds.forEach((r,ri)=>r.forEach((p,pi)=>{if(oriented[ri][pi]===null)edges.push({ri,pi,p});}));
      const slots=[];for(const [id,n] of left)for(let i=0;i<n;i++)slots.push(id);
      if(slots.length!==edges.length)continue;
      const used=slots.map(()=>-1);
      function assign(e,seen){
        for(let i=0;i<slots.length;i++){if(seen.has(i)||!edges[e].p.includes(slots[i]))continue;seen.add(i);
          if(used[i]<0||assign(used[i],seen)){used[i]=e;return true;}
        }return false;
      }
      if(edges.every((_,i)=>assign(i,new Set()))){used.forEach((e,i)=>{const x=edges[e];oriented[x.ri][x.pi]=slots[i];});return oriented;}
    }
    throw Error('unbalanced series home schedule');
  }
  function makeSeriesSchedule(rng,ids,y){
    if(ids.length!==10)throw RangeError('series schedule requires 10 clubs');
    const cal=seriesCalendar(y),rounds=matchupRounds(rng,ids),major=majorityHomes(rng,ids,rounds,y),breakCycle=Math.floor(cal.breakIndex/9),breakSlot=cal.breakIndex%9;
    const pairDay=(r,flip)=>rounds[r].map((p,i)=>{const home=flip?p.find(x=>x!==major[r][i]):major[r][i];return [home,p.find(x=>x!==home)];});
    function draw(){
      const sequence=[],fullCycles=Array.from({length:9},(_,r)=>{
        if(r===0)return new Set([0,breakCycle,rng.pick([1,2,3,4].filter(c=>c!==breakCycle))]);
        return new Set(rng.shuffle([0,1,2,3,4]).slice(0,3));
      });
      for(let c=0;c<5;c++){
        const pinned=c===0?0:c===breakCycle?breakSlot:-1,prev=sequence.at(-1)?.round;
        let list=rng.shuffle(Array.from({length:9},(_,i)=>i));if(pinned>=0){const p=list.indexOf(0);[list[p],list[pinned]]=[list[pinned],list[p]];}
        if(list[0]===prev){const p=list.findIndex((_,i)=>i>0&&i!==pinned);[list[0],list[p]]=[list[p],list[0]];}
        list.forEach(r=>sequence.push({round:r,flip:!fullCycles[r].has(c)}));
      }
      let remain=rng.shuffle(Array.from({length:9},(_,i)=>i));if(remain[0]===sequence.at(-1).round)[remain[0],remain[1]]=[remain[1],remain[0]];
      remain.forEach(r=>sequence.push({round:r,flip:true}));
      return sequence;
    }
    const pack=rounds.map((_,r)=>[pairDay(r,false),pairDay(r,true)]),teamIndex=new Map(ids.map((id,i)=>[id,i]));
    const numeric=pack.map(r=>r.map(d=>d.map(([h,a])=>[teamIndex.get(h),teamIndex.get(a)])));
    function cost(sequence){
      let total=0;const streak=new Int16Array(10);
      for(let i=0;i<sequence.length;i++){const s=sequence[i],n=cal.slots[i]||1;
        for(const [h,a] of numeric[s.round][Number(s.flip)]){
          let H=Math.max(0,streak[h]),A=Math.max(0,-streak[a]);
          for(let j=1;j<=n;j++){const x=H+j,z=A+j;total+=Math.max(0,x-6)**2+Math.max(0,z-6)**2+5*(Math.max(0,x-9)**3+Math.max(0,z-9)**3);}
          streak[h]=H+n;streak[a]=-(A+n);
        }
      }
      return total;
    }
    const dupAt=(q,i)=>i>0&&q[i-1].round===q[i].round||i+1<q.length&&q[i+1].round===q[i].round;
    let best=null,bestCost=Infinity,current=null,currentCost=Infinity;
    for(let n=0;n<12;n++){const q=draw(),c=cost(q);if(c<bestCost){best=q;bestCost=c;}if(c===0)break;}
    current=best.map(s=>({...s}));currentCost=bestCost;
    // Search only reversible fixture-order/venue changes, not gameplay. Each
    // move preserves an intact series, its matching, and season totals.
    for(let n=0;n<640&&bestCost>0;n++){
      let i,j,flipMove=rng.chance(.3);
      if(flipMove){
        i=rng.int(0,44);if(i===0||i===cal.breakIndex)continue;
        const options=current.map((s,k)=>k).filter(k=>k<45&&k!==0&&k!==cal.breakIndex&&current[k].round===current[i].round&&current[k].flip!==current[i].flip);
        if(!options.length)continue;j=rng.pick(options);
        current[i].flip=!current[i].flip;current[j].flip=!current[j].flip;
      }else{
        const x=rng.int(0,5),low=x*9;i=rng.int(low,low+8);j=rng.int(low,low+8);
        if(i===j||i===0||j===0||i===cal.breakIndex||j===cal.breakIndex)continue;
        [current[i],current[j]]=[current[j],current[i]];
        if(dupAt(current,i)||dupAt(current,j)){[current[i],current[j]]=[current[j],current[i]];continue;}
      }
      const c=cost(current),temp=60*(1-n/640)+.5;
      if(c<=currentCost||rng.chance(Math.exp((currentCost-c)/temp))){
        currentCost=c;if(c<bestCost){best=current.map(s=>({...s}));bestCost=c;}
      }else if(flipMove){current[i].flip=!current[i].flip;current[j].flip=!current[j].flip;}else [current[i],current[j]]=[current[j],current[i]];
    }
    const days=best.flatMap((s,i)=>Array.from({length:cal.slots[i]||1},()=>pack[s.round][Number(s.flip)].map(p=>p.slice())));
    return {days,dates:cal.dates,meta:cal.meta};
  }

  // o: { tuning, league(순위·일정·가을야구 규칙), rng(createRng), engine, park(clubId), data:{clubs,players}, pitches }
  function make(o) {
    const T = o.tuning, L = o.league, mk = o.rng, ids = o.data.clubs.map((c) => c.id);
    let W = null; const schedCache = {};
    const rngOf = (w, tag) => mk(w.seed + '|' + tag + '|' + (w.n = (w.n || 0) + 1));
    const get = (id) => W.players[id];
    const engine = { plateAppearance: o.engine.plateAppearance, advance: o.engine.advance, park: o.park || (() => {}) };
    const mx = M.make({ T, get, engine, rng: mk, pitches: o.pitches });
    const enriched = new WeakSet(), pitchEnriched = new WeakSet(), originals = new Map(o.data.players.map((p) => [p.id, p]));
    const use = (w) => {
      W = w;
      for (const p of Object.values(w.players)) {
        const d0 = originals.get(p.id);
        // Stable original manager ID + card identity. A trade changes club,
        // not its source. An old save without rankCardKey can be matched only
        // against the exact same ID/name/role, never a player-name lookup.
        const d = d0&&d0.name===p.name&&d0.isP===p.isP&&(!p.rankCardKey||p.rankCardKey===d0.rankCardKey)&&!p.foreignGenerated&&!p.generatedReserve?d0:null;
        if(d?.rankCardKey)p.rankCardKey=d.rankCardKey;
        // Restore stock repertoire by the stable source identity, including traded and legacy-save pitchers.
        if(d?.isP&&!pitchEnriched.has(p)){p.ars=d.ars.slice();pitchEnriched.add(p);}
        P.statProfile.ensure(p,d);
        if(d?.runningModel&&!p.isP)p.runningModel={...d.runningModel};
        else if(p.runningModel)delete p.runningModel;
        if(d && d.foreignCategory && !p.foreignCategory) { p.foreignCategory=d.foreignCategory;p.foreignStatus=d.foreignStatus;p.foreignStartYear=d.foreignStartYear;p.foreignYears=Math.max(1,w.year-d.foreignStartYear);p.foreignUSD=Math.round(clamp(ovr(T,p)*14000-300000,100000,d.foreignCategory==='asia'?200000:1500000)/10000)*10000;delete p.fa; }
        if(!p.foreignCategory&&!Number.isFinite(p.service))p.service=Math.max(0,p.age-21);
        if (!enriched.has(p) && !p.isP) {
          // 실측 출전 기록과 훈련으로 익힌 자리는 출처를 구분한다. 저장 후 다시 열어도 함께 유지한다.
          const trained = (p.trainedPositions || []).filter((x) => P.FIELD.includes(x) && x !== p.pos);
          p.positions = [...new Set([p.pos].concat(d && !d.isP && d.name === p.name ? d.positions || [] : [], trained))];
          if (d && !d.isP && d.name === p.name && d.fieldGames) p.fieldGames = JSON.parse(JSON.stringify(d.fieldGames));
          p.positionSources = Object.assign({}, d && !d.isP && d.name === p.name ? d.positionSources : {});
          trained.forEach((x) => { if (!p.positionSources[x]) p.positionSources[x] = '감독모드 포지션 훈련'; });
          enriched.add(p);
        }
      }
      if(!w.foreignRules&&w.phase==='market'&&Object.keys(w.clubs).length===ids.length){
        // Existing saves treated overseas cards as domestic FA. Remove only
        // those stale offers, preserving legitimate domestic negotiations.
        if(w.fa){for(const id of Object.keys(w.fa.mine||{}))if(isForeign(w.players[id]))delete w.fa.mine[id];for(const id of Object.keys(w.fa.bids||{}))if(isForeign(w.players[id]))delete w.fa.bids[id];}
        foreignMarketOpen(w);
      }
      if(w.phase==='market'&&w.fa)for(const p of Object.values(w.players))if(p.fa&&!p.club&&!isForeign(p)&&p.from){if(!['A','B','C'].includes(p.faGrade))p.faGrade=faGrade(w,p);if(!Number.isFinite(p.faOldSalary))p.faOldSalary=p.sal;}
      return w;
    };
    const list = (w, c) => Object.values(w.players).filter((p) => p.club === c);
    const isGone = (w, id) => !w.players[id];

    // ---- 돈 ----
    const cap = (y) => { const c = T.money.cap; let v = c[y]; if (v) return v; const last = Math.max(...Object.keys(c).map(Number)); v = c[last]; for (let i = last; i < y; i++) v *= T.money.capGrow; return Math.round(y < last ? c[Math.min(...Object.keys(c).map(Number))] : v); };
    // KBO competition-balance payroll: 40 highest domestic non-rookie salaries.
    // The game models annual salary only, not individual real bonuses/signing amounts.
    const rookieThisYear=(w,p)=>!p.returningPro&&(p.draftYear===w.year||new RegExp('^n'+w.year+'_').test(p.id||''));
    const capRows=(w,rows)=>rows.filter(p=>!isForeign(p)&&!rookieThisYear(w,p)).sort((a,b)=>b.sal-a.sal||String(a.id).localeCompare(String(b.id))).slice(0,40);
    const capSum=(w,rows)=>capRows(w,rows).reduce((n,p)=>n+p.sal,0);
    const payroll=(w,c)=>capSum(w,list(w,c));
    const limit=(w,c)=>Math.min(w.clubs[c].budget,cap(w.year));
    const reserved=(w)=>(w.fa?Object.values(w.fa.mine).reduce((s,b)=>s+b.s,0):0);
    const proposals=(w,c,except)=>c===w.me&&w.fa?Object.entries(w.fa.mine).filter(([id])=>id!==except).map(([id,b])=>({...w.players[id],sal:b.s})):[];
    const projected=(w,c,extra=[],removed=[],except=null,withBids=true)=>capSum(w,list(w,c).filter(p=>!removed.includes(p.id)).concat(extra,withBids?proposals(w,c,except):[]));
    const room=(w,c)=>limit(w,c)-projected(w,c);
    const fits=(w,c,p,s,withBids=false)=>projected(w,c,[{...p,sal:s}],[],p.id,withBids)<=limit(w,c);
    const bidDelta=(w,p,s)=>projected(w,w.me,[{...p,sal:s}],[],p.id,true)-projected(w,w.me,[],[],p.id,true);
    const bidFits=(w,p,s)=>fits(w,w.me,p,s,true);
    const capInfo=(w,c)=>({count:capRows(w,list(w,c)).length,players:capRows(w,list(w,c)).map(p=>p.id),total:payroll(w,c),domestic:list(w,c).filter(p=>!isForeign(p)).reduce((n,p)=>n+p.sal,0),dead:w.clubs[c].dead||0,budget:limit(w,c),leagueCap:cap(w.year),projected:projected(w,c),room:room(w,c)});

    const power = (w, c) => {
      const all = list(w, c).filter((p) => !p.inj || p.inj.d < 40), by = (f) => all.filter(f).map((p) => ovr(T, p)).sort((a, b) => b - a), avg = (a, n) => { const x = a.slice(0, n); return x.length ? x.reduce((s, v) => s + v, 0) / x.length : 30; };
      return avg(by((p) => !p.isP), 9) * 0.5 + avg(by((p) => p.isP && p.role === 'SP'), 5) * 0.32 + avg(by((p) => p.isP && p.role !== 'SP'), 6) * 0.18;
    };
    const powerRank = (w) => ids.slice().sort((a, b) => power(w, b) - power(w, a));

    // ---- 새 게임 ----
    function create(me, seed) {
      const w = { v: 1, seed: String(seed), n: 0, year: T.startYear, phase: 'market', day: 0, seriesSchedule: SERIES_FORMAT, me, clubs: {}, players: {}, mail: [], trust: T.board.start, hist: [], champs: [], nid: 1, offers: [], talks: {}, auto: { line: true, roster: true }, moves: [] };
      w.foreignRefreshLimit=false; // existing unrestricted market remains the default
      w.scoutLevel='full';
      use(w); const rng = rngOf(w, 'new');
      o.data.players.forEach((d) => {
        if(d.scenarioOnly&&w.year<d.scenarioOnly)return;
        const p = JSON.parse(JSON.stringify(d)), h = P.hash(d.id + ':' + seed), cur = ovr(T, p);
        P.statProfile.ensure(p,d);
        p.pot = Math.round(clamp(cur + (p.age <= 28 ? Math.max(1, (29 - p.age) * (0.7 + h * 1.5)) : 0), cur, 95));
        p.lv = 1; p.fat = 0; p.yr = 1 + Math.floor(P.hash('yr' + d.id + seed) * 3.2);
        p.sal = P.round(T, P.yearly(T, p) * (0.8 + P.hash('sal' + d.id) * 0.35));
        if(p.openingClub&&w.year>=2027){p.club=p.openingClub;p.openingFixed=1;delete p.openingClub;}
        if(isForeign(p)){p.foreignUSD=Math.round(clamp(cur*14000-300000,100000,p.foreignCategory==='asia'?200000:1500000)/10000)*10000;p.foreignYears=Math.max(1,w.year-p.foreignStartYear);p.yr=0;p.sal=Math.round(p.foreignUSD*.14/100)*100;}
        else p.service=Math.max(0,p.age-21);
        delete p.scenarioOnly;w.players[p.id] = p;
      });
      ids.forEach((id) => { w.clubs[id] = { id, w: 0, l: 0, d: 0, rs: 0, ra: 0, ri: 0, rot: [], cl: null, su: [], line: [], form: [], dead: 0, budget: 0, bump: 1 }; });
      // The start screen is the 2027 offseason, so the completed real draft is already assigned.
      // Do not retroactively alter existing career saves; later drafts continue using generated players.
      if(w.year===2027)for(const row of (o.data.draft2027||[])){
        const p=P.officialRookie(T,mk(w.seed+'|official-draft-2027|'+row.pick),row);
        if(w.players[p.id]||!ids.includes(p.club))throw new Error('2027 draft identity');
        w.players[p.id]=p;
      }
      // The source DB contains major-league cards only. In the fictional
      // 2027+ career add a modest farm/reserve group, never label them real
      // 2026 registrations. This gives the actual 35-man protection rule a
      // viable pool, instead of lowering the legal protection count.
      if(w.year>=2027)seedReserves(w,rng,true);
      ids.forEach((id) => { const k = cap(w.year) * T.money.startMax / payroll(w, id); if (k < 1) list(w, id).filter(p=>!isForeign(p)).forEach((p) => { p.sal = P.round(T, p.sal * k); }); });   // 상한에 걸린 구단도 첫 해에 움직일 돈이 있게 한다
      ids.forEach((id) => { const s = payroll(w, id); w.clubs[id].budget = Math.min(cap(w.year),Math.round(clamp(s * T.money.budgetOver, T.money.budgetMin, cap(w.year)) / 1000) * 1000); });
      const openingGrades=faGrades(w,false);
      ids.forEach((id) => list(w, id).filter((p) => P.freeAgent(T, p) && !p.openingFixed && p.yr === 1 && ovr(T, p) >= T.fa.marketMin && P.hash('fa' + p.id + seed) < 0.32).slice(0, 2).forEach((p) => leave(w, p,openingGrades.get(p.id))));
      openMarket(w, rng);
      ids.forEach((id) => { arrange(w, id); staff(w, id); w.clubs[id].line = autoLine(w, id); });
      if(w.year===2027&&(o.data.draft2027||[]).length){const signed=list(w,w.me).filter(p=>p.draftYear===2027);note(w,'rookie','2027 신인 지명 명단',signed.map(p=>p.name+'('+p.draftRound+'R)').join(', '));}
      note(w, 'goal', '감독 취임', '스토브리그 5일 동안 FA, 외국인 계약, 트레이드로 전력을 보강하세요. 협상이 끝나면 시즌이 열려요.');
      return w;
    }
    function note(w, k, t, b, x) { w.mail.unshift(Object.assign({ id: w.nid++, y: w.year, d: dateText(w), k, t, b }, x || {})); if (w.mail.length > 40) w.mail.length = 40; }
    const push = (w, text) => { w.moves.unshift({ y: w.year, d: dateText(w), t: text }); if (w.moves.length > 60) w.moves.length = 60; };

    // ---- 달력 ----
    // A missing format marker is deliberately legacy: even a day-0 live match
    // may already have been saved against the old deterministic schedule.
    function fixture(w) {
      const oldKey=w.seed+':'+w.year,series=w.seriesSchedule===SERIES_FORMAT&&ids.length===10&&T.season.games===144,key=oldKey+(series?':series1':':legacy');
      if(!schedCache[key])schedCache[key]=series?makeSeriesSchedule(mk('sched'+oldKey+':series1'),ids,w.year):{days:L.makeSchedule(mk('sched'+oldKey),ids,T.season.games).map(d=>d.map(g=>[g.home,g.away]))};
      return schedCache[key];
    }
    function sched(w){return fixture(w).days;}
    function seasonDateAt(w,i){const f=fixture(w);return f.dates?f.dates[i]??dateAt(w.year,i,SERIES_FORMAT):dateAt(w.year,i);}
    function seriesInfo(w,i=w.day){const m=fixture(w).meta?.[i];return m?{seriesLength:m.length,seriesGame:m.game,seriesMakeup:m.makeup}:{};}
    function openDay(y) { const d = new Date(Date.UTC(y, 2, 28)); while (d.getUTCDay() !== 6) d.setUTCDate(d.getUTCDate() - 1); return d.getTime(); }
    // 경기일 i의 날짜: 화~일 6연전, 월요일 휴식, 7월 중순 올스타 휴식기 5일
    function dateAt(y, i, format) { if(format===SERIES_FORMAT){const c=seriesCalendar(y);if(i<c.dates.length)return c.dates[i];let t=c.next;for(let j=c.dates.length;j<i;j++)t=nextSeriesDay(t+DAY);return t;} let t = openDay(y), k = 0; for (; k < i; k++) { t += DAY; if (new Date(t).getUTCDay() === 1) t += DAY; const d = new Date(t); if (d.getUTCMonth() === 6 && d.getUTCDate() >= 10 && d.getUTCDate() <= 14) t += DAY * (15 - d.getUTCDate()); if (new Date(t).getUTCDay() === 1) t += DAY; } return t; }
    function dateText(w) { if (w.phase === 'market') return '스토브리그'; if (w.phase === 'draft') return '신인 지명'; if (w.phase === 'post') return '가을야구'; if (w.phase !== 'season') return '시즌 종료'; const d = new Date(seasonDateAt(w, Math.min(w.day, sched(w).length - 1))); return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일'; }
    const mmdd = (t) => { const d = new Date(t); return String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };
    const canTrade = (w) => w.phase === 'market' || w.phase === 'season' && mmdd(seasonDateAt(w, w.day)) <= T.season.deadline;
    const games = (w) => (w.phase === 'season' ? sched(w)[w.day] || [] : []);
    function mine(w) {
      if (w.phase === 'season') { const g = games(w).find((x) => x.includes(w.me)); return g ? { h: g[0], a: g[1], opp: g[0] === w.me ? g[1] : g[0], home: g[0] === w.me, ...seriesInfo(w) } : null; }
      if (w.phase === 'post') { const g = L.postseasonNext(w.post); return g && (g.home === w.me || g.away === w.me) ? { h: g.home, a: g.away, opp: g.home === w.me ? g.away : g.home, home: g.home === w.me, k: g.k, n: g.n } : null; }
      return null;
    }

    // ---- 편성 ----
    const bats = (w, c) => list(w, c).filter((p) => !p.isP && S.ready(p)), arms = (w, c) => list(w, c).filter((p) => p.isP && S.ready(p));
    const autoLine = (w, c) => S.autoLine(T, bats(w, c), true);
    function arrange(w, c) { const on = S.pickActive(T, list(w, c)); list(w, c).forEach((p) => { p.lv = on.has(p) ? 1 : 2; }); }
    function staff(w, c) { Object.assign(w.clubs[c], S.autoStaff(T, arms(w, c))); }
    function fill(w, c) {   // 1군에 빠진 자리가 있으면 2군에서 채운다. 올린 선수를 돌려준다.
      const up = [], R = T.roster, all = list(w, c), on = () => all.filter(S.ready), need = () => { const a = on(); return a.filter((p) => p.isP).length < R.arms - 1 ? (p) => p.isP : !a.some((p) => P.familiar(p, 'C')) ? (p) => P.familiar(p, 'C') : a.filter((p) => !p.isP).length < 14 ? (p) => !p.isP : null; };
      for (let i = 0; i < 12; i++) { const f = need(); if (!f || all.filter((p) => p.lv === 1).length >= R.active) break; const pool = all.filter((p) => p.lv === 2 && !p.inj && !p.foreignReturnDay && f(p)).sort((a, b) => (a.lock > 0) - (b.lock > 0) || ovr(T, b) - ovr(T, a)); if (!pool.length) break; pool[0].lv = 1; pool[0].lock = 0; up.push(pool[0]); }
      const a = on();   // 등록 인원이 꽉 차 필요한 자리를 못 올리는 경우: 남는 쪽을 내린다
      if (!a.some((p) => P.familiar(p, 'C')) || a.filter((p) => p.isP).length < R.minArms || a.filter((p) => !p.isP).length < R.minBats) { arrange(w, c); }
      return up;
    }
    function fixStaff(w, c) {
      const k = w.clubs[c], A = arms(w, c), ok = new Set(A.map((p) => p.id)), au = S.autoStaff(T, A), rot = k.rot.filter((id, i, a) => ok.has(id) && a.indexOf(id) === i);
      A.filter((p) => p.role === 'SP').concat(A.filter((p) => p.role !== 'SP').sort((a, b) => b.stamina - a.stamina)).sort((a, b) => (b.role === 'SP') - (a.role === 'SP') || (b.role === 'SP' ? ovr(T, b) - ovr(T, a) : 0)).forEach((p) => { if (rot.length < 5 && !rot.includes(p.id) && p.id !== k.cl && !k.su.includes(p.id)) rot.push(p.id); });
      k.rot = rot; if (!ok.has(k.cl) || rot.includes(k.cl)) k.cl = [au.cl, ...au.su].find((id) => id && !rot.includes(id)) || null;
      k.su = k.su.filter((id) => ok.has(id) && id !== k.cl && !rot.includes(id)); A.filter((p) => !rot.includes(p.id) && p.id !== k.cl).sort((a, b) => ovr(T, b) - ovr(T, a)).forEach((p) => { if (k.su.length < 2 && !k.su.includes(p.id)) k.su.push(p.id); });
    }
    function starter(w, c) {
      const k = w.clubs[c], rot = k.rot.map((id) => w.players[id]).filter((p) => p && S.ready(p)), F = T.fatigue.pit;
      const pick = k.next && w.players[k.next]; if (pick && pick.club === c && pick.isP && S.ready(pick)) return pick.id;
      if (w.phase === 'post') { const r = rot.filter((p) => p.fat < F.ready && !p.pain).sort((a, b) => ovr(T, b) - ovr(T, a)); if (r.length) return r[0].id; }
      for (let i = 0; i < rot.length; i++) { const p = rot[(k.ri + i) % rot.length]; if (p.fat < F.ready && !p.pain) return p.id; }
      const spare = arms(w, c).filter((p) => p.fat < F.ready && !p.pain && p.id !== k.cl && !k.su.includes(p.id)).sort((a, b) => b.stamina - a.stamina || ovr(T, b) - ovr(T, a))[0];
      return (spare || rot.slice().sort((a, b) => a.fat - b.fat)[0] || arms(w, c).sort((a, b) => a.fat - b.fat)[0]).id;
    }
    function lineFor(w, c) { return c !== w.me || w.auto.line ? autoLine(w, c) : S.patchLine(T, w.clubs[c].line, bats(w, c), false); }
    function team(w, c) {
      const up = fill(w, c); if (c === w.me && up.length && w.phase !== 'market') note(w, 'up', '코치가 1군을 채웠어요', up.map((p) => p.name).join(', ') + ' 콜업');
      fixStaff(w, c); const k = w.clubs[c], sp = starter(w, c), line = lineFor(w, c); if (c === w.me) k.line = line.map((x) => ({ id: x.id, pos: x.pos })); else k.line = line;
      const inLine = new Set(line.map((x) => x.id)), pen = arms(w, c).filter((p) => p.id !== sp && !k.rot.includes(p.id)).map((p) => p.id);
      return { club: c, line, sp, cl: k.cl, su: k.su, bench: bats(w, c).filter((p) => !inLine.has(p.id)).map((p) => p.id), pen };
    }
    const matchSeed = (w, h, post) => w.seed + ':g' + w.year + ':' + w.phase + ':' + w.day + ':' + h + (post ? ':' + w.pn : '');
    function startMatch(w, h, a, post) { use(w); return M.create({ seed: matchSeed(w, h, post), post, teams: [team(w, a), team(w, h)] }); }
    function openMatch(w) { const g = mine(w); return g ? startMatch(w, g.h, g.a, w.phase === 'post') : null; }

    // ---- 시즌 중 개별 훈련 ----
    const TRAIN_STATS = { contact: ['컨택', 99, 1], power: ['파워', 99, 1], speed: ['주력', 99, 1], control: ['제구', 99, 1], stuff: ['구위', 99, 1], velo: ['구속', 163, 0.5], stamina: ['체력', 100, 1], acceleration:['순발력',99,1], fieldReaction:['수비 반응',99,1], catching:['포구력',99,1], throwPower:['송구력',99,1], fieldRange:['수비 범위',99,1], tempo:['완급조절',99,1],pickoff:['견제',99,1],mental:['멘탈',99,1] };
    const TRAIN_POS = { C: '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수', SS: '유격수', LF: '좌익수', CF: '중견수', RF: '우익수' };
    const statKeys = (p) => (p.isP ? ['control', 'stuff', 'velo', 'stamina'] : ['contact', 'power', 'speed']).concat(P.statProfile.keys(p));
    const statValue=(p,k)=>P.statProfile.legal(p,k)?P.statProfile.value(p,k):p[k];
    const devNow = (w,p) => p.dev && p.dev.y === w.year ? p.dev : { y: w.year, gain: 0, passive: 0, xp: 0, last: '' };
    const devFor = (w,p) => p.dev = devNow(w,p);
    const currentPlans = (w,p) => p && p.club===w.me ? [p.train,p.positionTrain].filter((t)=> t && t.club===w.me) : [];
    const currentPlan = (w,p,kind) => currentPlans(w,p).find(t=>!kind||t.kind===kind)||null;
    const paused = (p) => !!(p.inj || p.pain || p.soft || p.fat >= (p.isP ? T.training.fat.pit : T.training.fat.bat));
    function targetValue(p, key) { // 단일 능력치 증가도 현재 잠재력을 뚫지 못한다.
      if (!statKeys(p).includes(key)) return null;
      const spec = TRAIN_STATS[key], v=statValue(p,key), n = Math.round(Math.min(spec[1], v + spec[2]) * 10) / 10;
      if (n <= v) return null;
      if (P.statProfile.legal(p,key)) return n;
      const cur = ovr(T, p), next = ovr(T, Object.assign({}, p, { [key]: n }));
      if (key !== 'stamina' && (cur + 1e-6 >= p.pot || next > p.pot + 1e-6)) return null;
      return n;
    }
    function positionDays(p,target) {
      const D = T.training.position;
      return Math.min(65, Math.ceil(D.base + D.perPenalty * P.misfit(T,p,target) + (target === 'C' ? D.catcher : 0) + Math.max(0,p.age - D.oldAge) * D.oldPerYear));
    }
    function trainingOptions(w,id) {
      use(w); const p = w.players[id], owned = p && p.club === w.me, allowed = !!owned && w.phase === 'season';
      const reason = !owned ? '우리 팀 선수만 훈련시킬 수 있어요' : w.phase !== 'season' ? '정규시즌에 개별 훈련을 진행할 수 있어요' : '';
      if (!owned) return { stats: [], positions: [], allowed, reason };
      const d = devNow(w,p);
      return { allowed, reason, stats: statKeys(p).map((k) => ({ id: k, label: TRAIN_STATS[k][0], available: d.gain < T.training.maxGain && targetValue(p,k) !== null })), positions: p.isP ? [] : P.FIELD.filter((k) => !P.familiar(p,k)).map((k) => ({ id: k, label: TRAIN_POS[k], days: positionDays(p,k) })) };
    }
    function trainingInfo(w,id) {
      const p=w.players[id],d=p?devNow(w,p):{gain:0,last:''},learned=p?(p.trainedPositions||[]).slice():[];
      function info(t) {
        if(!t)return null;
        const goal=t.goal||1, complete=!!t.done || (t.kind==='position'?P.familiar(p,t.target):d.gain>=T.training.maxGain || targetValue(p,t.target)===null);
        const status=complete?'complete':paused(p)||w.phase!=='season'?'paused':'active';
        const label=t.kind==='stat'?TRAIN_STATS[t.target][0]+' 훈련':TRAIN_POS[t.target]+' 포지션 훈련';
        const reason=status==='paused'?(p.inj?'부상':p.pain?'통증':p.soft?'조기 복귀 회복':w.phase!=='season'?'시즌 외':'피로'):'';
        return {kind:t.kind,target:t.target,progress:complete?100:clamp(Math.floor(t.days/goal*100),0,100),due:complete?0:Math.max(0,goal-t.days),status,label,reason,sessions:Math.max(t.days||0,t.sessions||0),cycles:t.cycles||0,leader:t.kind==='stat'&&t.leader===true};
      }
      const stat=info(currentPlan(w,p,'stat')),position=info(currentPlan(w,p,'position'));
      return Object.assign({},stat||position||{kind:'none',target:null,progress:0,due:0,status:'idle',label:'개별 훈련 미설정'}, {stat,position,seasonGain:d.gain,learned,last:d.last||null});
    }
    function setTraining(w,id,kind,target) {
      const opts=trainingOptions(w,id),p=w.players[id];
      if(!opts.allowed)return opts.reason;
      if(kind==='none'){delete p.train;delete p.positionTrain;return '';}
      if(!['stat','position'].includes(kind))return '훈련 종류를 확인해 주세요';
      const old=currentPlan(w,p,kind);
      if(target===null){if(p.train&&p.train.kind===kind)delete p.train;if(p.positionTrain&&p.positionTrain.kind===kind)delete p.positionTrain;return '';}
      if(old&&old.target===target)return '';
      const row=(kind==='stat'?opts.stats:opts.positions).find(x=>x.id===target);
      if(!row||row.available===false)return kind==='stat'?'이 능력은 더 올릴 수 없어요(잠재력·시즌 훈련 한도)':'훈련할 수 있는 수비 포지션을 선택해 주세요';
      if(p.train&&p.train.kind==='position'){p.positionTrain=p.train;delete p.train;}
      p[kind==='stat'?'train':'positionTrain']={club:w.me,kind,target,days:0,sessions:0,cycles:0,goal:kind==='stat'?T.training.statDays:row.days};
      return '';
    }
    function trainingGroups(w) {
      return Object.keys(TRAIN_STATS).map(key=>{
        const members=list(w,w.me).filter(p=>currentPlan(w,p,'stat')?.target===key);
        return {id:key,label:TRAIN_STATS[key][0],members:members.map(p=>p.id),leader:members.find(p=>currentPlan(w,p,'stat').leader)?.id||null};
      });
    }
    function setTrainingGroup(w,key,ids,leader) {
      if(w.phase!=='season')return '정규시즌에 훈련반을 편성할 수 있어요';
      if(!Object.hasOwn(TRAIN_STATS,key)||!Array.isArray(ids)||new Set(ids).size!==ids.length||leader&&!ids.includes(leader))return '훈련반 대상과 반장을 확인해 주세요';
      for(const id of ids){const p=w.players[id],old=currentPlan(w,p,'stat');if(!p||p.club!==w.me||!statKeys(p).includes(key)||old?.target!==key&&!trainingOptions(w,id).stats.some(x=>x.id===key&&x.available))return '훈련 가능한 우리 팀 선수만 선택해 주세요';}
      for(const p of list(w,w.me)){const t=currentPlan(w,p,'stat');if(t?.target===key&&!ids.includes(p.id))setTraining(w,p.id,'stat',null);}
      for(const id of ids){setTraining(w,id,'stat',key);const t=currentPlan(w,w.players[id],'stat');if(id===leader)t.leader=true;else delete t.leader;}
      return '';
    }
    function trainGain(w,p,key,passive) {
      const d = devFor(w,p), n = targetValue(p,key), before = statValue(p,key);
      if (d.gain >= T.training.maxGain || passive && d.passive >= T.training.maxPassive || n === null) return false;
      if(P.statProfile.legal(p,key))P.statProfile.set(p,key,n);else p[key] = n; d.gain++; if (passive) d.passive++;
      d.last = (passive ? '실전 성장: ' : '개별 훈련 성공: ') + TRAIN_STATS[key][0] + ' +' + Math.round((n-before)*10)/10;
      if (p.club === w.me) note(w,'train',p.name + ' ' + (passive?'실전 성장':'개별 훈련 결과'),d.last,{p:p.id});
      return true;
    }
    function playExperience(w,p,g) {
      if (!g || p.inj || p.pain || p.soft || p.age > T.training.passiveAge || p.pot - ovr(T,p) < T.training.passiveGap) return;
      const d = devFor(w,p), D = T.training;
      if (d.gain >= D.maxGain || d.passive >= D.maxPassive) return;
      // 출전 기회만으로도 경험을 쌓되 좋은 결과(안타·출루·장타 / 낮은 실점·삼진)는 진척도가 더 높다.
      const n = p.isP ? g.tbf || 0 : g.pa || 0;
      if (!n) return;
      const quality = p.isP ? clamp((g.outs || 0)/n - (g.er || 0)*2/n + (g.so || 0)*0.25/n,0,1) : clamp(((g.h || 0) + (g.bb || 0)*0.65 + (g.hbp || 0)*0.65 + (g.hr || 0)*0.6 + (g.d2 || 0)*0.3 + (g.d3 || 0)*0.4)/n,0,1);
      const opportunity = p.isP ? Math.min(n/7,1.6) : Math.min(n/4,1.25);
      d.xp = Math.round((d.xp + opportunity*(0.5 + quality*1.25))*100)/100;
      if (d.xp < D.passiveXP) return;
      d.xp = Math.max(0,Math.round((d.xp-D.passiveXP)*100)/100);
      const rng = mk(w.seed+'|growth|'+w.year+'|'+w.day+'|'+p.id), chance = clamp((0.34+Math.min(20,p.pot-ovr(T,p))*0.012)*interp(D.age,p.age)+quality*0.15,0.12,0.78);
      if (rng.chance(chance)) {
        const pool = (p.isP ? ['control','stuff','velo'].concat(P.statProfile.keys(p)) : statKeys(p)).filter((key) => targetValue(p,key) !== null);
        if (pool.length) trainGain(w,p,rng.pick(pool),true);
      }
    }
    function trainingDay(w) {
      const D=T.training;let sessions=0,cycles=0,gains=0,blocked=0;
      list(w,w.me).forEach(p=>{
        if(!currentPlans(w,p).length)return;
        const d=devFor(w,p),plans=currentPlans(w,p).filter(t=>!t.done&&!(t.kind==='position'?P.familiar(p,t.target):d.gain>=D.maxGain||targetValue(p,t.target)===null));
        if(paused(p)){blocked+=plans.length;return;}
        // 두 과정은 같은 경기일에 각각 진척되며 피로 부담은 합산한다.
        p.fat=clamp(Math.round((p.fat+plans.reduce((n,t)=>n+D.fat[t.kind],0))*10)/10,0,100);
        for(const t of plans){
          t.sessions=Math.max(t.days||0,t.sessions||0)+1;sessions++;
          if(++t.days<t.goal)continue;
          if(t.kind==='position'){
            p.trainedPositions=[...new Set((p.trainedPositions||[]).concat(t.target))];
            p.positions=[...new Set((p.positions||[p.pos]).concat(t.target))];
            p.positionSources=Object.assign({},p.positionSources,{[t.target]:'감독모드 포지션 훈련'});t.done=1;
            d.last=TRAIN_POS[t.target]+' 수비 가능 포지션 추가';note(w,'train',p.name+' 포지션 훈련 완료',d.last,{p:p.id});
          }else{
            t.days=0;t.cycles=(t.cycles||0)+1;cycles++;
            const rng=mk(w.seed+'|training|'+w.year+'|'+w.day+'|'+p.id),chance=clamp((0.30+Math.min(24,Math.max(0,p.pot-ovr(T,p)))*0.011)*interp(D.age,p.age)*(p.lv===2?1.1:1),0.08,0.75),boost=t.leader===true?0.05:0;
            if(!rng.chance(Math.min(.80,chance+boost))||!trainGain(w,p,t.target,false))d.last='개별 훈련: 이번에는 성장하지 않았어요';else gains++;
          }
        }
      });return {sessions,cycles,gains,blocked};
    }

    // ---- 경기 반영 ----
    function apply(w, m, rng, stats) {
      const hurt = [], add = (dst, src) => { Object.keys(src).forEach((k) => { dst[k] = (dst[k] || 0) + src[k]; }); return dst; };
      m.t.forEach((t, s) => {
        const c = w.clubs[t.club], seen = t.line.map((x) => [x.id, x.pos, 1]).concat(t.out.map((x) => [x[0], x[1], 0.6]));
        seen.forEach(([id, pos, k]) => { const p = w.players[id]; if (!p) return; if (stats) { p.b = add(p.b || {}, Object.assign({ g: 1 }, m.b[id])); playExperience(w,p,m.b[id]); } const old = p.fat; S.tire(T, p, pos); p.fat = Math.round((old + (p.fat - old) * k) * 10) / 10; roll(p, false, t.club); });
        t.arms.forEach((a) => { const p = w.players[a.id]; if (!p) return; if (stats) { p.q = add(p.q || {}, Object.assign({ pc: t.pc[a.id] || 0 }, m.q[a.id])); playExperience(w,p,m.q[a.id]); } S.tire(T, p, 'P', t.pc[a.id] || 0, a.id === t.sp); roll(p, a.id === t.sp, t.club); });
        const i = c.rot.indexOf(t.sp); if (i >= 0) c.ri = (i + 1) % c.rot.length; delete c.next;
        if (stats) { const d = m.score[s] - m.score[1 - s]; c[d > 0 ? 'w' : d < 0 ? 'l' : 'd']++; c.rs += m.score[s]; c.ra += m.score[1 - s]; c.form.push(d > 0 ? 'W' : d < 0 ? 'L' : 'D'); if (c.form.length > 10) c.form.shift(); }
      });
      function roll(p, sp, club) {
        const h = S.hazard(T, p, sp);
        if (rng.chance(h)) { const j = S.hurt(T, rng, p); hurt.push(p.id); if (club === w.me) note(w, 'hurt', p.name + ' 부상', j.n + ', 복귀까지 약 ' + j.d + '일. 선수단 화면의 부상 탭에서 관리하세요.', { p: p.id }); }
        else if (!p.pain && rng.chance(h * T.injury.pain)) { p.pain = T.injury.painDays; if (club === w.me) note(w, 'pain', p.name + ' 통증 호소', '무리하면 크게 다칠 수 있어요. ' + T.injury.painDays + '일 정도 쉬게 하면 가라앉아요.', { p: p.id }); }
      }
      return hurt;
    }
    function rest(w, n, off) { Object.values(w.players).forEach((p) => { if (S.recover(T, p, off, n) && p.club === w.me) note(w, 'back', p.name + ' 복귀 가능', '부상에서 나았어요. 1군으로 올릴 수 있어요.', { p: p.id }); }); }
    function recall(w) {   // 나은 선수와 2군 유망주를 반영한 1군 정리(컴퓨터 구단은 매주, 내 구단은 자동일 때)
      ids.forEach((c) => { if (c === w.me && !w.auto.roster) return; const before = c === w.me ? new Set(list(w, c).filter((p) => p.lv === 1).map((p) => p.id)) : null; arrange(w, c); if (c !== w.me) staff(w, c); else { const up = list(w, c).filter((p) => p.lv === 1 && !before.has(p.id)); if (up.length) note(w, 'up', '코치가 1군을 바꿨어요', up.map((p) => p.name).join(', ') + ' 등록'); fixStaff(w, c); } });
    }

    // 하루 진행. m은 직접 지휘해서 끝낸 경기(없으면 모두 위임)
    function playDay(w, m) {
      use(w); const rng = rngOf(w, 'day'), out = { games: [], mine: null };
      if (w.phase === 'season') {
        const day = games(w), i = w.day;
        day.forEach(([h, a]) => { const g = m && m.t[1].club === h && m.t[0].club === a ? m : mx.auto(startMatch(w, h, a)); const hurt = apply(w, g, rng, true); out.games.push({ h, a, hs: g.score[1], as: g.score[0], inn: g.inn }); if (h === w.me || a === w.me) { out.mine = g; out.hurt = hurt; } });
        w.res = out.games; w.day++;
        const gap = w.day < sched(w).length ? Math.round((seasonDateAt(w, w.day) - seasonDateAt(w, i)) / DAY) : 3;
        rest(w, 1, gap > 1); if (gap > 1) rest(w, gap - 1, true);
        out.training=trainingDay(w); foreignRest(w); secondRegistration(w);
        needCatcher(w, rng); if (w.day % 6 === 0) recall(w);
        if (canTrade(w)) { rivalTrades(w, rng); if (w.day % T.trade.offerEvery === 9 && rng.chance(.4)) offer(w, rng); }
        else if (w.offers.length) w.offers = [];
        w.offers = w.offers.filter((x) => x.until > w.day && x.get.concat(x.give).every((id) => w.players[id])); Object.keys(w.talks).forEach((c) => { const t = w.talks[c]; if (t.until && t.until <= w.day) delete w.talks[c]; else if (!t.until) t.n = 0; });
        if (!w.warned && w.phase === 'season' && canTrade(w) && w.day + 6 < sched(w).length && mmdd(seasonDateAt(w, w.day + 6)) > T.season.deadline) { w.warned = 1; note(w, 'dead', '트레이드 마감이 다가와요', '7월 31일이 지나면 시즌이 끝날 때까지 트레이드를 할 수 없어요.'); }
        if (w.day >= sched(w).length) startPost(w);
      } else if (w.phase === 'post') {
        const g = L.postseasonNext(w.post), mt = m || mx.auto(startMatch(w, g.home, g.away, true)); w.pn++;
        const hurt = apply(w, mt, rng, false), k = L.postseasonCurrent(w.post); L.postseasonRecord(w.post, { hs: mt.score[1], as: mt.score[0] });
        out.games.push({ h: g.home, a: g.away, hs: mt.score[1], as: mt.score[0], inn: mt.inn, k: g.k, n: g.n }); if (g.home === w.me || g.away === w.me) { out.mine = mt; out.hurt = hurt; }
        w.res = out.games; rest(w, k.done ? 2 : 1, true); needCatcher(w, rng); ids.forEach((c) => { if (c !== w.me || w.auto.roster) fill(w, c); });
        if (w.post.champ) finish(w);
      }
      return out;
    }
    const pct = (c) => (c.w + c.l ? c.w / (c.w + c.l) : 0);
    function table(w) { const r = ids.map((id) => w.clubs[id]).sort((a, b) => pct(b) - pct(a) || b.w - a.w || (b.rs - b.ra) - (a.rs - a.ra)); return r.map((c, i) => ({ id: c.id, rank: i + 1, w: c.w, l: c.l, d: c.d, pct: pct(c), gb: ((r[0].w - c.w) + (c.l - r[0].l)) / 2, rs: c.rs, ra: c.ra, form: c.form })); }
    function startPost(w) { const tb = table(w); w.final = tb.map((r) => r.id); w.phase = 'post'; w.pn = 0; w.offers = []; w.post = L.postseasonBuild(w.final.slice(0, 5)); recall(w); rest(w, 3, true); const r = tb.find((x) => x.id === w.me).rank; note(w, 'post', '정규시즌 ' + r + '위로 마감', r <= 5 ? '가을야구에 나가요.' : '가을야구에는 나가지 못했어요. 우승팀이 정해지면 결산으로 넘어가요.'); }

    // ---- 시즌 결산 ----
    const ERA = (q) => q.er ? q.er * 27 / Math.max(1, q.outs) : 0, AVG = (b) => (b.h || 0) / Math.max(1, b.ab || 0);
    const OPS = (b) => { const tb = (b.h || 0) + (b.d2 || 0) + 2 * (b.d3 || 0) + 3 * (b.hr || 0), on = (b.h || 0) + (b.bb || 0) + (b.hbp || 0); return on / Math.max(1, (b.ab || 0) + (b.bb || 0) + (b.hbp || 0) + (b.sf || 0)) + tb / Math.max(1, b.ab || 0); };
    function leaders(w, k, n) {
      const all = Object.values(w.players), G = Math.max(1, Math.max(...ids.map((c) => w.clubs[c].w + w.clubs[c].l + w.clubs[c].d))), D = { avg: ['b', AVG, 1, 1], ops: ['b', OPS, 1, 1], hr: ['b', (b) => b.hr || 0], rbi: ['b', (b) => b.rbi || 0], sb: ['b', (b) => b.sb || 0], h: ['b', (b) => b.h || 0], era: ['q', ERA, 1, -1], w: ['q', (q) => q.w || 0], so: ['q', (q) => q.so || 0], sv: ['q', (q) => q.sv || 0], hld: ['q', (q) => q.hld || 0], ip: ['q', (q) => (q.outs || 0) / 3] }[k];
      return all.filter((p) => p[D[0]] && (!D[2] || (D[0] === 'b' ? (p.b.pa || 0) >= G * 3.1 : (p.q.outs || 0) >= G * 3))).map((p) => ({ id: p.id, v: D[1](p[D[0]]) })).filter((x) => D[2] || x.v > 0).sort((a, b) => (D[3] || 1) * (b.v - a.v)).slice(0, n || 10);
    }
    const GOALS = [2, 2, 3, 4, 5, 5, 6, 7, 8, 9];
    function finish(w) {
      const rank = w.final.indexOf(w.me) + 1, champ = w.post.champ, B = T.board, ks = w.post.series[w.post.series.length - 1], inKS = [ks.hi, ks.lo].some((i) => w.post.seeds[i] === w.me), goal = w.goal || 5;
      let d = clamp((goal - rank) * B.perRank, -34, 20); if (rank <= 5) d += B.post; else if (goal <= 5) d += B.miss; if (champ === w.me) d += B.champ; else if (inKS) d += B.final;
      const last = w.post.series.filter((s) => [s.hi, s.lo].some((i) => i != null && w.post.seeds[i] === w.me)).pop();
      const res = champ === w.me ? '우승' : last ? STAGE[last.k] + (last.k === 'KS' ? ' 준우승' : ' 탈락') : '가을야구 실패', c = w.clubs[w.me], was = w.trust; w.trust = clamp(Math.round(w.trust + d), 0, B.max);
      const titles = [['avg', '타율'], ['hr', '홈런'], ['rbi', '타점'], ['sb', '도루'], ['era', '평균자책'], ['w', '다승'], ['so', '탈삼진'], ['sv', '세이브']].map(([k, t]) => { const x = leaders(w, k, 1)[0]; return x ? { t, k, id: x.id, n: w.players[x.id].name, c: w.players[x.id].club, v: x.v } : null; }).filter(Boolean);
      w.champs.push({ y: w.year, c: champ }); w.hist.push({ y: w.year, c: w.me, rank, w: c.w, l: c.l, d: c.d, res, goal });
      w.review = { rank, goal, res, champ, trust: w.trust, was, titles, mine: list(w, w.me).filter((p) => p.b && p.b.pa >= 100 || p.q && p.q.outs >= 90).map((p) => p.id) }; w.phase = 'review';
    }
    // 결산을 확인하면 나이·성장·은퇴·계약 만료를 처리하고 신인 지명으로 간다
    function seedReserves(w,rng,initial) {
      if(w.reserveSeeded||w.year<2027)return;
      ids.forEach(c=>{const roles=['RP','IF','OF','SP','IF','RP','OF','C'];let i=0;
        while(list(w,c).length<54&&(initial||payroll(w,c)+T.money.min<w.clubs[c].budget)){
          const q=trainee(w,c,rng,roles[i++%roles.length]);q.age=rng.int(25,31);q.service=rng.int(3,Math.max(3,q.age-20));q.generatedReserve=true;q.pot=Math.max(Math.round(ovr(T,q))+1,Math.min(q.pot,61));q.yr=1+rng.int(0,1);
        }
      });w.reserveSeeded=1;
    }
    function closeYear(w) {
      if (w.phase !== 'review') return w; use(w); const rng = rngOf(w, 'close'), gone = [], up = [];
      Object.values(w.players).forEach((p) => {
        const line = p.isP ? p.q : p.b; if (line) { p.hist = (p.hist || []).concat([Object.assign({ y: w.year, c: p.club, o: Math.round(ovr(T, p)) }, slim(p, line))]).slice(-8); }
        if(!isForeign(p)&&p.club&&line&&((p.isP?(line.outs||0)>=150:(line.pa||0)>=150)||p.lv===1))p.service=P.service(p)+1;
        const played = p.isP ? clamp(((p.q || {}).outs || 0) / (p.role === 'SP' ? 360 : 150), 0, 1) : clamp(((p.b || {}).pa || 0) / 420, 0, 1), d = P.grow(T, rng, p, played);
        if (p.club === w.me && Math.abs(d) >= 3) up.push([p.name, d]);
        p.salaryHistory=(p.salaryHistory||[]).concat(p.sal).slice(-3);delete p.openingFixed;delete p.faSignedYear; delete p.b; delete p.q; delete p.dev; if (p.train && p.train.done) delete p.train; if(p.positionTrain&&p.positionTrain.done)delete p.positionTrain; delete p.soft; delete p.pain; p.fat = 0; p.lock = 0; if (p.inj) { p.inj.d -= 140; if (p.inj.d <= 0) delete p.inj; }
        if (P.retires(T, rng, p) || !p.club && (p.out = (p.out || 0) + 1) >= 2) { if (p.club === w.me || ovr(T, p) >= 68) gone.push(p.name); delete w.players[p.id]; }
      });
      const lastRank = {}; w.final.forEach((c, i) => { lastRank[c] = i; });
      ids.forEach((c) => { const k = w.clubs[c]; k.dead = 0; k.budget = Math.round(clamp(k.budget * T.money.rank[lastRank[c]], T.money.budgetMin, cap(w.year + 1)) / 1000) * 1000; });
      const closingGrades=faGrades(w,true);
      w.year++; w.day = 0; w.seriesSchedule=SERIES_FORMAT;
      Object.values(w.players).forEach((p) => { if (!p.club) return; p.yr--; if (p.yr > 0) return; if(isForeign(p)){p.yr=0;return;} if (!P.freeAgent(T, p)) { p.yr = 1; p.sal = P.yearly(T, p); return; }
        if (p.club !== w.me && (rng.chance(Math.max(T.fa.retain,.88)) && payroll(w, p.club) < w.clubs[p.club].budget * T.fa.retainUnder || ovr(T, p) < T.fa.marketMin) || p.club === w.me && ovr(T, p) < T.fa.marketMin) { p.yr = 1; p.sal = P.round(T, P.market(T, p) * 0.95); return; } leave(w,p,closingGrades.get(p.id)); });
      w.prev = w.final; delete w.post; delete w.review; w.res = [];
      if (w.trust <= T.board.fire) { w.phase = 'fired'; note(w, 'fire', '감독 해임', '구단이 신뢰를 거뒀어요. 새 구단을 맡아 다시 시작할 수 있어요.'); } else startDraft(w);
      if (up.length) { up.sort((a, b) => b[1] - a[1]); note(w, 'grow', '겨울 훈련 결과', up.map(([n, d]) => n + ' ' + (d > 0 ? '+' : '') + Math.round(d)).join(', ')); }
      if (gone.length) note(w, 'retire', '은퇴 선수', gone.slice(0, 12).join(', ')); return w;
    }
    function slim(p, l) { return p.isP ? { g: l.g || 0, outs: l.outs || 0, w: l.w || 0, l: l.l || 0, sv: l.sv || 0, hld: l.hld || 0, so: l.so || 0, er: l.er || 0 } : { g: l.g || 0, avg: +AVG(l).toFixed(3), ops: +OPS(l).toFixed(3), hr: l.hr || 0, rbi: l.rbi || 0, sb: l.sb || 0 }; }
    function jobs(w) { return (w.prev || w.final || ids).slice().reverse().filter((c) => c !== w.me).slice(0, 3); }
    function takeJob(w, c) { if (w.phase !== 'fired' || !jobs(w).includes(c)) return false; Object.values(w.players).forEach((p) => { delete p.train;delete p.positionTrain; }); w.me = c; w.trust = T.board.start; w.auto = { line: true, roster: true }; w.offers = []; w.talks = {}; startDraft(w); note(w, 'goal', '새 구단 부임', '신인 지명부터 팀을 다시 만들어 보세요.'); return true; }

    // ---- 신인 지명 ----
    function startDraft(w) {
      const rng = rngOf(w, 'draft'), used = new Set(Object.values(w.players).map((p) => p.name)), ord = (w.prev || ids).slice().reverse(), D = T.draft, pool = [];
      for (let i = 0; i < D.pool; i++) { const p = P.rookie(T, rng, 'n' + w.year + '_' + i, used); pool.push(p); }
      w.phase = 'draft'; w.draft = { pool, at: 0, order: Array.from({ length: D.rounds }, () => ord).flat(), picks: [] }; draftRun(w);
    }
    const scout = (w, p, who) => { const b = T.draft.blur; return p.pot + (P.hash(w.seed + who + p.id) * 2 - 1) * b + (P.hash(who + p.id + 'x') * 2 - 1) * b * 0.4; };
    function board(w) { return w.draft.pool.map((p) => { const e = scout(w, p, w.me), b = T.draft.blur; return { p, lo: Math.round(Math.max(ovr(T, p), e - b * 0.8)), hi: Math.round(Math.min(T.draft.potMax, Math.max(ovr(T, p) + 1, e + b * 0.8))), s: e + ovr(T, p) * 0.35 }; }).sort((a, b) => b.s - a.s); }
    function take(w, id) { const D = w.draft, i = D.pool.findIndex((p) => p.id === id); if (i < 0) return null; const p = D.pool.splice(i, 1)[0], c = D.order[D.at++]; p.club = c; w.players[p.id] = p; D.picks.push({ c, n: p.name, id: p.id }); return p; }
    function draftRun(w) { const D = w.draft; while (D.at < D.order.length && D.order[D.at] !== w.me) { const c = D.order[D.at], b = D.pool.slice().sort((x, y) => scout(w, y, c) + ovr(T, y) * 0.35 - scout(w, x, c) - ovr(T, x) * 0.35)[0]; take(w, b.id); } if (D.at >= D.order.length) endDraft(w); }
    function draftPick(w, id) { if (w.phase !== 'draft' || !take(w, id)) return false; draftRun(w); return true; }
    function draftAuto(w) { let g = 0; while (w.phase === 'draft' && g++ < 10) draftPick(w, board(w)[0].p.id); }
    function endDraft(w) { const got = w.draft.picks.filter((x) => x.c === w.me).map((x) => x.n); delete w.draft; ids.forEach((c) => { if (c !== w.me) trim(w, c); }); w.phase = 'market'; if (got.length) { note(w, 'rookie', '신인 입단', got.join(', ')); push(w, '신인 지명: ' + got.join(', ')); } openMarket(w, rngOf(w, 'open')); seedReserves(w,rngOf(w,'reserves'),false); secondDraft(w,rngOf(w,'second')); }

    // ---- 외국인 시장: KBO 2026 규칙 (USD, 국내 샐러리캡과 별도) ----
    const isForeign = (p) => !!(p && ['ordinary','asia'].includes(p.foreignCategory));
    const foreignList = (w,c) => list(w,c).filter(isForeign);
    const FOREIGN_LIMIT = {ordinary:3, asia:1}, FOREIGN_REPLACE = {ordinary:2, asia:1};
    // Candidate-list scouting attempts are distinct from contractual replacement limits.
    const FOREIGN_REFRESH_MAX = 5, FOREIGN_SERIAL_MAX = 1e8;
    const refreshKey=category=>category==='ordinary'?'foreignOrdinarySerial':'foreignAsiaSerial';
    function refreshCount(k,category){
      const n=k?.[refreshKey(category)]??k?.foreignSerial??0; // legacy shared refresh counter
      return Number.isFinite(n)?Math.min(FOREIGN_SERIAL_MAX,Math.max(0,Math.floor(n))):0;
    }
    function foreignRefreshInfo(w,c,category){
      const valid=!!w?.clubs?.[c]&&c===w.me&&['ordinary','asia'].includes(category);
      const used=valid?refreshCount(w.clubs[c],category):0, limited=w?.foreignRefreshLimit===true;
      return {used,limited,max:FOREIGN_REFRESH_MAX,remaining:limited?Math.max(0,FOREIGN_REFRESH_MAX-used):null,
        allowed:valid&&['market','season'].includes(w.phase)&&used<FOREIGN_SERIAL_MAX&&(!limited||used<FOREIGN_REFRESH_MAX)};
    }
    function setForeignRefreshLimit(w,value){if(typeof value!=='boolean')return false;w.foreignRefreshLimit=value;return true;}
    function foreignQuota(w,c) {
      const rows=foreignList(w,c), regular=rows.filter(p=>!p.foreignTempFor), O=regular.filter(p=>p.foreignCategory==='ordinary'), A=regular.filter(p=>p.foreignCategory==='asia');
      const used=O.reduce((n,p)=>n+(p.foreignUSD||0),0), bonus=O.reduce((n,p)=>n+100000*Math.max(0,(p.foreignYears||1)-1),0);
      const k=w.clubs[c];
      return {ordinary:O.length,asia:A.length,pitchers:O.filter(p=>p.isP).length,batters:O.filter(p=>!p.isP).length,
        used:used+(k.foreignSpent||0)+rows.filter(p=>p.foreignTempFor&&p.foreignCategory==='ordinary').reduce((n,p)=>n+(p.foreignUSD||0),0),cap:4000000+bonus+(k.foreignBonus||0),asiaUSD:A.reduce((n,p)=>n+(p.foreignUSD||0),0),
        ordinaryChanges:k.foreignOrdinary||0,asiaChanges:k.foreignAsia||0,temporary:rows.filter(p=>p.foreignTempFor).length};
    }
    function foreignCandidates(w,c) {
      const k=w.clubs[c], rows=[], ordinarySerial=refreshCount(k,'ordinary');
      let rng=mk(w.seed+'|foreign-market|'+w.year+'|'+c+'|'+ordinarySerial);
      for(const category of ['ordinary','asia']){
        const serial=refreshCount(k,category), base='f'+w.year+'_'+c+'_'+serial+'_';
        if(category==='asia'&&serial!==ordinarySerial){
          rng=mk(w.seed+'|foreign-market|'+w.year+'|'+c+'|'+serial);
          // Legacy RNG sequence placed Asia after 12 ordinary slots. Replay those
          // draws so old candidate identities stay identical on migration.
          for(let i=0;i<12;i++)P.foreignCandidate(T,rng,base+'o'+i,'ordinary',i%3!==2,w.year);
        }
        for(let i=0;i<(category==='ordinary'?12:8);i++){
          const id=base+category[0]+i;
          // Consume each slot even when signed so remaining IDs stay stable.
          const candidate=P.foreignCandidate(T,rng,id,category,i%3!==2,w.year);
          if(!w.players[id])rows.push(candidate);
        }
      }
      return rows;
    }
    function foreignCostLimit(p,renew,temporary,months) {
      if(temporary)return (p.foreignCategory==='asia'?20000:100000)*months;
      if(p.foreignCategory==='asia')return 200000+100000*(renew?Math.max(1,p.foreignYears||1):0);
      return renew?5000000:1000000;
    }
    function retireForeign(w,p,reason) {
      const from=p.club;
      if(from)drop(w,from,p.id);
      delete p.train;delete p.positionTrain; p.club='';p.lv=2;p.yr=0;p.foreignStatus=reason||'released';delete p.fa;delete p.from;delete p.foreignTempFor;delete p.foreignReturnDay;
    }
    function foreignRenew(w,c,id,usd) {
      const p=w.players[id],k=w.clubs[c];
      if(w.phase!=='market'||!p||p.club!==c||!isForeign(p)||p.foreignTempFor)return '지금은 재계약할 수 없어요';
      if(p.yr>0)return '이미 이번 시즌 계약을 완료했어요';
      if(!Number.isInteger(usd)||usd<10000||usd>foreignCostLimit(p,true,false,0))return '재계약 총액 한도를 확인해 주세요';
      const q=foreignQuota(w,c);
      if(p.foreignCategory==='ordinary'&&q.used-(p.foreignUSD||0)+usd>q.cap+100000)return '외국인선수 총액 한도를 넘어요';
      p.yr=1;p.foreignUSD=usd;p.foreignYears=(p.foreignYears||1)+1;p.sal=Math.round(usd*.14/100)*100;p.foreignStatus='active';
      push(w,'외국인 재계약: '+p.name+' ($'+usd.toLocaleString('en-US')+')');return '';
    }
    function foreignCut(w,c,id) {
      const p=w.players[id],k=w.clubs[c];
      if(!['market','season'].includes(w.phase)||!p||p.club!==c||!isForeign(p)||p.foreignTempFor||p.foreignReturnDay)return '지금은 계약 해지할 수 없어요';
      if(w.phase==='season'&&p.foreignCategory==='ordinary'){k.foreignSpent=(k.foreignSpent||0)+(p.foreignUSD||0);k.foreignBonus=(k.foreignBonus||0)+100000*Math.max(0,(p.foreignYears||1)-1);}
      retireForeign(w,p,'released');push(w,'외국인 계약 해지: '+p.name);return '';
    }
    function foreignSign(w,c,id,usd,replaceId,temp) {
      if(!['market','season'].includes(w.phase)||!w.clubs[c])return '지금은 외국인 계약을 할 수 없어요';
      const p=foreignCandidates(w,c).find(x=>x.id===id), old=replaceId&&w.players[replaceId], k=w.clubs[c];
      if(!p||old&&(!isForeign(old)||old.club!==c||old.foreignCategory!==p.foreignCategory||old.foreignTempFor||old.foreignReturnDay))return '후보 및 교체 대상을 확인해 주세요';
      if(temp&&(!old||w.phase!=='season'||old.foreignCategory!=='ordinary'||!old.inj||old.inj.d<42||old.isP!==p.isP))return '재활 6주 이상 동일 유형 외국인만 임시 대체 가능해요';
      if(p.foreignCategory==='asia'&&!p.asiaLeague)return '아시아 리그 경력이 필요해요';
      const rows=foreignList(w,c).filter(q=>q!==old&&!q.foreignTempFor), same=rows.filter(q=>q.foreignCategory===p.foreignCategory);
      if(!temp&&same.length>=FOREIGN_LIMIT[p.foreignCategory])return '외국인 보유 한도를 넘어요';
      if(!temp&&p.foreignCategory==='ordinary'&&same.filter(q=>q.isP===p.isP).length>=2)return '일반 외국인은 투수와 타자 각각 최대 2명이에요';
      const change=w.phase==='season'&&!temp, ck=p.foreignCategory==='asia'?'foreignAsia':'foreignOrdinary';
      if(change&&(k[ck]||0)>=FOREIGN_REPLACE[p.foreignCategory])return '시즌 중 교체 한도를 모두 사용했어요';
      if(!old&&list(w,c).length>=T.roster.max)return '보유 인원을 확인해 주세요';
      if(temp&&list(w,c).length>=T.roster.max)return '대체 외국인 등록 자리를 먼저 비워 주세요';
      const months = w.phase==='season' ? Math.max(1,Math.ceil((T.season.games-w.day)/14)) : 10;
      const cap=foreignCostLimit(p,false,temp||change,months);
      if(!Number.isInteger(usd)||usd<10000||usd>cap)return '신규 계약 총액 한도 $'+cap.toLocaleString('en-US')+' 를 확인해 주세요';
      const q=foreignQuota(w,c), removed=old&&w.phase==='market'?old.foreignUSD||0:0, lostBonus=old&&w.phase==='market'?100000*Math.max(0,(old.foreignYears||1)-1):0;
      if(p.foreignCategory==='ordinary'&&q.used-removed+usd>q.cap-lostBonus)return '외국인선수 총액 한도를 넘어요';
      if(old&&!temp){const why=foreignCut(w,c,old.id);if(why)return why;}
      if(temp){old.foreignReturnDay=w.day+42;old.lv=2;p.foreignTempFor=old.id;p.foreignStatus='temporary';}
      else p.foreignStatus='active';
      p.club=c;p.yr=1;p.foreignUSD=usd;p.foreignYears=1;p.sal=Math.round(usd*.14/100)*100;p.lv=2;
      w.players[p.id]=p;if(change)k[ck]=(k[ck]||0)+1;
      if(w.phase==='season'){if(c!==w.me||w.auto.roster)arrange(w,c);fill(w,c);fixStaff(w,c);}
      push(w,(temp?'부상 대체 외국인':'외국인 계약')+': '+p.name+' ('+p.fullName+', '+c+', $'+usd.toLocaleString('en-US')+')');return '';
    }
    function foreignRefresh(w,c,category) {
      const counter=foreignRefreshInfo(w,c,category);
      if(!counter.allowed)return counter.limited&&counter.remaining===0?'이번 시즌 후보군 새로고침 5회를 모두 사용했어요':'지금은 후보군을 새로고침할 수 없어요';
      const k=w.clubs[c];k[refreshKey(category)]=counter.used+1;return '';
    }
    function foreignCoach(w,c,rng) {
      if(w.phase!=='market')return [];
      const got=[];
      for(const p of foreignList(w,c).slice())if(p.yr<=0){
        const usd=Math.round(Math.min(foreignCostLimit(p,true,false,0),(p.foreignUSD||100000)*(1.02+rng.next()*.10))/10000)*10000;
        if(ovr(T,p)>=62&&p.age<38&&rng.chance(ovr(T,p)>=76?.90:.70)&&!foreignRenew(w,c,p.id,usd))continue;
        foreignCut(w,c,p.id);
      }
      for(let i=0;i<5;i++){
        const q=foreignQuota(w,c),category=q.ordinary<3?'ordinary':q.asia<1?'asia':'';
        if(!category)break;
        // 2P/1B is usual, but retaining a 1P/2B roster is valid.
        const wantP=category==='ordinary'?q.pitchers<2&&(q.batters>=1||q.ordinary<2):rng.chance(.78);
        const pool=foreignCandidates(w,c).filter(p=>p.foreignCategory===category&&p.isP===wantP).sort((a,b)=>ovr(T,b)-ovr(T,a));
        let done=false;
        for(const p of pool){const reason=foreignSign(w,c,p.id,p.foreignUSD);if(!reason){got.push(p.name);done=true;break;}}
        if(!done)break;
      }
      return got;
    }
    function foreignMarketOpen(w) {
      // old saves may contain multiple 2026 season cards for one quota: keep roster IDs,
      // put previous releases and temporary contracts into the overseas inactive pool.
      const rng=mk(w.seed+'|foreign-ai|'+w.year);w.foreignRules=1;
      ids.forEach(c=>{
        const k=w.clubs[c];k.foreignOrdinary=0;k.foreignAsia=0;k.foreignSpent=0;k.foreignBonus=0;k.foreignSerial=0;k.foreignOrdinarySerial=0;k.foreignAsiaSerial=0;
        const rows=foreignList(w,c).sort((a,b)=>(b.foreignStatus==='active')-(a.foreignStatus==='active')||ovr(T,b)-ovr(T,a)), kept=[];
        for(const p of rows){
          if(p.foreignTempFor||['priorRelease','temporaryExpired','released'].includes(p.foreignStatus)||kept.filter(x=>x.foreignCategory===p.foreignCategory).length>=FOREIGN_LIMIT[p.foreignCategory]||p.foreignCategory==='ordinary'&&kept.filter(x=>x.foreignCategory==='ordinary'&&x.isP===p.isP).length>=2)retireForeign(w,p,p.foreignStatus==='priorRelease'?'priorRelease':'released');
          else kept.push(p);
        }
        if(c!==w.me)foreignCoach(w,c,rng);
      });
    }
    function foreignRest(w){
      const all=Object.values(w.players);
      for(const p of all)if(p.foreignTempFor&&p.club){
        const old=w.players[p.foreignTempFor];if(!old||old.club!==p.club||!old.inj&&w.day>=(old.foreignReturnDay||0)){
          const c=p.club;if(old)delete old.foreignReturnDay;w.clubs[c].foreignSpent=(w.clubs[c].foreignSpent||0)+(p.foreignUSD||0);retireForeign(w,p,'temporaryExpired');if(c!==w.me||w.auto.roster)arrange(w,c);fill(w,c);fixStaff(w,c);
          push(w,'부상 대체 계약 종료: '+p.name);
        }
      }
    }

    // 2025 2차 드래프트를 기준으로 다음 짝수 시즌 직전(홀수 해 겨울) 시행.
    function reserveBenefit(w,c,p){
      const g=groupOf(p),have=list(w,c).filter(q=>groupOf(q)===g).map(q=>ovr(T,q)).sort((a,b)=>b-a),threshold=have[Math.min(have.length-1,DEPTH[g]+1)];
      return ovr(T,p)-(Number.isFinite(threshold)?threshold:40) + (p.age<=29?Math.max(0,p.pot-ovr(T,p))*.15:0);
    }
    function secondDraft(w,rng) {
      if(w.year%2!==0||w.secondDraftYear===w.year)return [];
      w.secondDraftYear=w.year;
      const ord=(w.prev||ids).slice().reverse(), exposed=new Map(), out=[];
      ids.forEach(c=>{
        // 전체 소속선수 중 35인을 보호. 자동 제외 대상은 별도로 제외한다.
        const eligible=list(w,c).filter(p=>!isForeign(p)&&!p.fa&&!p.faSignedYear&&P.service(p)>=3&&!p.openingFixed);
        const protectedIds=new Set(eligible.slice().sort((a,b)=>value(T,b)-value(T,a)).slice(0,35).map(p=>p.id));
        exposed.set(c,eligible.filter(p=>!protectedIds.has(p.id)&&p.lv===2&&p.lastDomesticMove!==w.year));
      });
      for(let round=1;round<=5;round++)for(let i=0;i<ord.length;i++){
        const c=ord[i];if(round>3&&i>=3||!rng.chance(round===1?.75:round===2?.60:round===3?.42:.25)||list(w,c).length>=T.roster.max)continue;
        const fee=round===1?40000:round===2?30000:round===3?20000:10000;if(marketFunds(w,c)<fee)continue;
        const opts=ids.filter(k=>k!==c).flatMap(k=>exposed.get(k).filter(p=>p.club===k&&p.lastDomesticMove!==w.year&&list(w,k).length>T.roster.min&&!S.shortage(T,list(w,k).filter(q=>q!==p))&&reserveBenefit(w,c,p)>.5&&fits(w,c,p,p.sal,true))).sort((a,b)=>reserveBenefit(w,c,b)-reserveBenefit(w,c,a));
        if(!opts.length)continue;
        const p=opts[0],from=p.club;drop(w,from,p.id);delete p.train;delete p.positionTrain;p.club=c;p.lv=2;p.lastDomesticMove=w.year;
        p.secondDraftSignedYear=w.year;
        if(round<=2)p.secondDuty={year:w.year,days:round===1?50:30,registered:0};
        w.clubs[c].marketPaid=(w.clubs[c].marketPaid||0)+fee;w.clubs[from].marketReceived=(w.clubs[from].marketReceived||0)+fee;
        out.push({id:p.id,from,to:c,round});push(w,'2차 드래프트 '+round+'R: '+p.name+' '+from+' → '+c+' ('+fee.toLocaleString('ko-KR')+'만원)');
      }
      if(out.length)note(w,'second','2차 드래프트 '+out.length+'명',out.filter(x=>x.from===w.me||x.to===w.me).map(x=>w.players[x.id].name).join(', ')||'구단 간 유휴 선수 이동');
      return out;
    }
    function secondRegistration(w) {
      for(const p of Object.values(w.players))if(p.secondDuty&&p.club){
        const d=p.secondDuty;if(w.year>d.year+1||d.registered>=d.days){delete p.secondDuty;continue;}
        if(p.inj){if(p.inj.d>=30||p.inj.m>=30)delete p.secondDuty;continue;}
        if(p.lv===1){d.registered++;continue;}
        if(p.club!==w.me||w.auto.roster){
          const list0=list(w,p.club),swap0=list0.filter(q=>q.lv===1&&!q.secondDuty&&!q.inj&&q.isP===p.isP&&(q.isP||q.pos!=='C')).sort((a,b)=>ovr(T,a)-ovr(T,b))[0];
          if(list0.filter(q=>q.lv===1).length<T.roster.active)p.lv=1;else if(swap0){swap0.lv=2;p.lv=1;}
        }
      }
    }
    // ---- 이적: FA ----
    function faGrades(w,historyRecorded=false) {
      const score=q=>{const hist=q.salaryHistory||[],a=(historyRecorded&&hist.length?hist:hist.concat(q.sal)).slice(-3);return a.reduce((n,v)=>n+v,0)/Math.max(1,a.length);};
      const all=Object.values(w.players),eligible=all.filter(q=>!isForeign(q)&&!q.faCount&&(q.club||q.fa&&q.from)&&!q.nonFaMulti).sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id)),out=new Map(),rank=new Map(),clubRank={};
      eligible.forEach((p,i)=>{const c=p.club||p.from;clubRank[c]=(clubRank[c]||0)+1;rank.set(p.id,{league:i+1,club:clubRank[c]});});
      for(const p of all){const r=rank.get(p.id);out.set(p.id,(p.faCount||0)>=2||p.faFirstGrade==='C'||!p.faCount&&p.age>=35?'C':p.faCount===1?'B':r?.club<=3&&r?.league<=30?'A':r?.club<=10&&r?.league<=60?'B':'C');}
      return out;
    }
    const faGrade=(w,p)=>faGrades(w).get(p.id)||'C';
    function leave(w,p,grade) { delete p.train;delete p.positionTrain; p.faGrade=grade||faGrade(w,p);p.faOldSalary=p.sal;p.from=p.club; p.club='';p.fa=1;p.lv=2;p.yr=0;delete p.out; }
    const marketFunds=(w,c)=>Math.max(0,Math.round(w.clubs[c].budget*.8)+(w.clubs[c].marketReceived||0)-(w.clubs[c].marketPaid||0));
    function faTerms(w,p,c) {
      if(!p?.fa||!p.from)return null;
      const grade=p.faGrade||faGrade(w,p),salary=p.faOldSalary??p.sal,external=p.from!==c,count=grade==='A'?20:grade==='B'?25:0,
        cash=external?Math.round(salary*(grade==='A'?3:grade==='B'?2:1.5)):0,withPlayer=external&&count?Math.round(salary*(grade==='A'?2:1)):null,
        used=w.clubs[c].faExternal||0,quota=w.fa?.limit||w.clubs[c].faLimit||3;
      return {grade,salary,count:external?count:0,cash,withPlayer,external,used,quota,funds:marketFunds(w,c),source:p.from,number:(p.faCount||0)+1};
    }
    const faExternalReason=(w,p,c)=>{const f=faTerms(w,p,c);return !f||!f.external?'':f.used>=f.quota?'타 구단 FA 영입 한도를 모두 사용했어요':f.funds<f.cash?'FA 보상금 예산이 모자라요':'';};
    const faExternalAllowed=(w,p,c)=>!faExternalReason(w,p,c);
    // Coach recommendation is used by default. User may designate their own protected list.
    function faProtection(w,c,grade) {
      const count=grade==='A'?20:grade==='B'?25:0;
      const eligible=list(w,c).filter(q=>!isForeign(q)&&!rookieThisYear(w,q)&&q.faSignedYear!==w.year&&q.faCompYear!==w.year&&q.secondDraftSignedYear!==w.year&&q.secondDuty?.year!==w.year&&P.service(q)>0).sort((a,b)=>value(T,b)-value(T,a)||a.id.localeCompare(b.id));
      const preferred=c===w.me&&w.fa?.protected?.[grade]||[],valid=new Set(eligible.map(q=>q.id));
      const selected=[...new Set(preferred.filter(id=>valid.has(id)).concat(eligible.map(q=>q.id)))].slice(0,count);
      return {count,eligible,selected};
    }
    function setFaProtection(w,grade,chosen){
      if(w.phase!=='market'||!['A','B'].includes(grade)||!Array.isArray(chosen))return '지금 보호명단을 정할 수 없어요';
      const {count,eligible}=faProtection(w,w.me,grade),ids0=new Set(eligible.map(p=>p.id));
      if(chosen.length!==Math.min(count,eligible.length)||new Set(chosen).size!==chosen.length||chosen.some(id=>!ids0.has(id)))return '보호 인원과 명단을 확인해 주세요';
      (w.fa.protected||(w.fa.protected={}))[grade]=chosen.slice();return '';
    }
    function compensation(w,p,c) {
      const f=faTerms(w,p,c);if(!f||!f.external)return null;
      const from=p.from,grade=f.grade,count=f.count,kin=w.clubs[c],kin0=w.clubs[from];
      const {eligible:ranked,selected}=faProtection(w,c,grade),protectedIds=new Set(selected);
      const cand=count&&ranked.filter(q=>!protectedIds.has(q.id)&&!q.inj&&!S.shortage(T,list(w,c).filter(x=>x!==q))&&list(w,from).length<T.roster.max&&projected(w,from,[q],[],null,false)<=limit(w,from)).sort((a,b)=>(value(T,b)*needMul(w,from,b,[]))-(value(T,a)*needMul(w,from,a,[])))[0];
      const cash=cand?f.withPlayer:f.cash;
      kin.marketPaid=(kin.marketPaid||0)+cash;kin0.marketReceived=(kin0.marketReceived||0)+cash;kin.faExternal=(kin.faExternal||0)+1;
      if(cand){drop(w,c,cand.id);delete cand.train;delete cand.positionTrain;cand.club=from;cand.lv=2;cand.lock=0;cand.lastDomesticMove=w.year;cand.faCompYear=w.year;push(w,'FA 보상선수: '+cand.name+' '+c+' → '+from+' / '+grade+'등급 / '+cash+'만원');}
      else push(w,'FA 보상금: '+p.name+' '+grade+'등급 / '+cash+'만원');
      note(w,'faComp','FA '+grade+'등급 보상',p.name+' 영입: '+(cand?cand.name+' 및 ':'')+cash.toLocaleString('ko-KR')+'만원');
      return {cash,player:cand?.id||null};
    }
    function signFA(w,p,c,y,s){const from=p.from,grade=p.faGrade||faGrade(w,p);compensation(w,p,c);join(w,p,c,y,s);p.faCount=(p.faCount||0)+1;p.lastFAService=P.service(p);if(!p.faFirstGrade)p.faFirstGrade=grade;p.faSignedYear=w.year;if(from!==c)p.lastDomesticMove=w.year;delete p.faGrade;delete p.faOldSalary;}
    function openMarket(w,rng) {
      w.phase='market';const n=Object.values(w.players).filter(p=>p.fa&&!isForeign(p)).length;
      w.fa={d:0,mine:{},bids:{},limit:Math.max(1,Math.min(4,Math.ceil(n/10)))};
      ids.forEach(c=>{w.clubs[c].faExternal=0;w.clubs[c].faLimit=w.fa.limit;w.clubs[c].marketPaid=0;w.clubs[c].marketReceived=0;});
      foreignMarketOpen(w);ids.forEach(c=>{if(c!==w.me)trim(w,c);});bidding(w,rng);
    }
    const pool = (w) => Object.values(w.players).filter((p) => !p.club&&!isForeign(p)).sort((a, b) => ovr(T, b) - ovr(T, a));
    const strength = (w, c) => { const r = powerRank(w).indexOf(c); return (4.5 - r) / 9; };
    function wants(w, c, p) { const g = groupOf(p), have = list(w, c).filter((x) => groupOf(x) === g).map((x) => ovr(T, x)).sort((a, b) => b - a), n = DEPTH[g]; return ovr(T, p) - (have[Math.min(n - 1, have.length - 1)] === undefined || have.length < n ? 40 : have[Math.max(0, Math.floor(n / 2) - (g === 'C' ? 1 : 0))]); }
    // 제안의 매력: 금액 비율 + 기간 + 원소속 + 구단 전력
    function appeal(w, p, c, b, pw) { return b.s / P.market(T, p) + 0.035 * (Math.min(b.y, P.maxYears(T, p)) - 1) + (p.from === c ? T.fa.loyal : 0) + T.fa.win * (pw === undefined ? strength(w, c) : pw); }
    function bidding(w, rng) {
      const F = T.fa, held = {}; const pr = powerRank(w);
      Object.entries(w.fa.bids).forEach(([id,bids])=>bids.forEach(b=>{(held[b.c]||(held[b.c]=[])).push({...w.players[id],sal:b.s});}));
      pool(w).filter((p) => p.fa).forEach((p) => {
        const mk0 = P.market(T, p), row = w.fa.bids[p.id] || (w.fa.bids[p.id] = []);
        rng.shuffle(ids).forEach((c) => {
          if (c === w.me || !faExternalAllowed(w,p,c) || row.length >= 4 || row.some((b) => b.c === c)) return; const need = wants(w, c, p); if (need < -1 && p.from !== c) return;
          const s = P.round(T, mk0 * (F.bidLo + rng.next() * (F.bidHi - F.bidLo) + (p.from === c ? 0.03 : 0))), y = Math.max(1, P.maxYears(T, p) - rng.int(0, 1));
          if (projected(w,c,[...(held[c]||[]),{...p,sal:s}],[],null,false)>limit(w,c) || list(w, c).length >= T.roster.max - 1 || !rng.chance(F.aiBid * (need > 4 ? 1.2 : 0.7))) return; (held[c]||(held[c]=[])).push({...p,sal:s}); row.push({ c, y, s });
        });
      });
    }
    function rivals(w, p) { const b = (w.fa && w.fa.bids[p.id]) || []; if (!b.length) return { n: 0 }; const mx0 = Math.max(...b.map((x) => x.s)), h = P.hash(w.seed + p.id + w.fa.d) * 0.08; return { n: b.length, lo: P.round(T, mx0 * (0.92 + h)), hi: P.round(T, mx0 * (1.04 + h)) }; }
    function bid(w, id, y, s) {   // 내 제안. 같은 선수에게 다시 내면 바뀐다
      const p = w.players[id]; if (w.phase !== 'market' || !p || p.club || isForeign(p)) return '지금은 제안할 수 없어요';
      if(!p.fa&&p.from&&p.from!==w.me)return '원소속 구단만 재계약할 수 있어요';
      const reason=faExternalReason(w,p,w.me);if(reason)return reason;
      if (!Number.isInteger(y) || y < 1 || y > P.maxYears(T, p) || !Number.isFinite(s) || s < T.money.min) return '계약 조건을 확인해 주세요';
      s = P.round(T, s); if (!bidFits(w,p,s)) return '국내 연봉 상위 40인 상한을 초과해요';
      if (list(w, w.me).length + Object.keys(w.fa.mine).filter((k) => k !== id).length >= T.roster.max) return '보유 선수가 ' + T.roster.max + '명을 넘어요'; w.fa.mine[id] = { y, s }; return '';
    }
    const unbid = (w, id) => { if (w.fa) delete w.fa.mine[id]; };
    // 수락 가능성(0~1): 경쟁 제안과 오늘의 기준으로 어림한 값. 화면에는 말로 보여 준다
    function chance(w, id, y, s) { const p = w.players[id], u = appeal(w, p, w.me, { y, s }), need = T.fa.accept[Math.min(w.fa.d, T.fa.days - 1)], pr = powerRank(w), best = Math.max(0, ...((w.fa.bids[id] || []).map((b) => appeal(w, p, b.c, b, (4.5 - pr.indexOf(b.c)) / 9)))); return clamp(0.5 + (u - Math.max(need, best + 0.03)) * 5, 0, 1); }
    function join(w, p, c, y, s) { delete p.train;delete p.positionTrain; p.club = c; p.yr = y; p.sal = s; p.lv = 2; p.lock = 0; delete p.fa; delete p.from; delete p.out; }
    function marketDay(w) {
      if (w.phase !== 'market') return []; use(w); const rng = rngOf(w, 'fa'), F = T.fa, need = F.accept[Math.min(w.fa.d, F.days - 1)], pr = powerRank(w), pw = (c) => (4.5 - pr.indexOf(c)) / 9, out = [];
      Object.keys(w.fa.bids).forEach((id) => w.fa.bids[id].forEach((b) => { if (rng.chance(0.35)) { const s = P.round(T, b.s * (1.03 + rng.next() * 0.09)); if (fits(w,b.c,w.players[id],s)) b.s = s; } }));
      pool(w).forEach((p) => {
        const all = (w.fa.bids[p.id] || []).filter((b) => fits(w,b.c,p,b.s)&&faExternalAllowed(w,p,b.c) && list(w, b.c).length < T.roster.max).map((b) => ({ c: b.c, y: b.y, s: b.s, u: appeal(w, p, b.c, b, pw(b.c)) })), my = w.fa.mine[p.id]; if (my&&fits(w,w.me,p,my.s)&&faExternalAllowed(w,p,w.me)) all.push({ c: w.me, y: my.y, s: my.s, u: appeal(w, p, w.me, my, pw(w.me)) });
        if (!all.length) return; const b = all.sort((x, y) => y.u - x.u)[0]; if (b.u < need) { if (my) out.push({ p: p.id, n: p.name, wait: 1 }); return; }
        const from=p.from,grade=p.faGrade,wasFA=!!p.fa;
        if(!faExternalAllowed(w,p,b.c)||!fits(w,b.c,p,b.s)||list(w,b.c).length>=T.roster.max)return;
        if(wasFA)signFA(w,p,b.c,b.y,b.s);else join(w,p,b.c,b.y,b.s); delete w.fa.bids[p.id]; delete w.fa.mine[p.id]; out.push({ p: p.id, n: p.name, c: b.c, y: b.y, s: b.s, from, lost: !!my && b.c !== w.me });
        if (b.c !== from) push(w, (wasFA?'FA '+grade+'등급 ':'미계약 ') + p.name + (b.c === w.me ? ' 영입' : ' 이적')); if (b.c === w.me) w.auto.roster && arrange(w, w.me);
      });
      const big = out.filter((x) => x.c); if (big.length) note(w, 'fa', 'FA 계약 ' + big.length + '건', big.slice(0, 8).map((x) => x.n + ' ' + x.y + '년').join(', '), { fa: big.slice(0, 12).map((x) => ({ n: x.n, c: x.c, y: x.y, s: x.s })) });
      w.fa.d++; if (w.fa.d < F.days) bidding(w, rng); return out;
    }
    // 스토브리그를 끝내고 개막. 막히면 이유를 돌려준다
    function openSeason(w) {
      if (w.phase !== 'market') return '스토브리그가 아니에요'; use(w); const m = list(w, w.me); if (m.length > T.roster.max) return '보유 선수를 ' + T.roster.max + '명 이하로 줄여 주세요';
      const short = S.shortage(T, m); if (short) return short.replace('적어져요', '적어요').replace('없어져요', '없어요') + '. 이적시장에서 선수를 데려오거나 육성선수로 채워 주세요';
      while (w.fa.d < T.fa.days) marketDay(w); const rng = rngOf(w, 'season'); foreignCoach(w,w.me,rng); ids.forEach((c) => { if (c !== w.me) stock(w, c, rng); });
      pool(w).forEach((p,i)=>{if(p.fa&&p.from){const c=p.from;if(list(w,c).length<T.roster.max&&fits(w,c,p,P.yearly(T,p))){signFA(w,p,c,1,P.yearly(T,p));}else{p.club='';p.lv=2;}}else if(i>=40)delete w.players[p.id];}); delete w.fa; w.phase = 'season'; w.day = 0; w.seriesSchedule=SERIES_FORMAT; w.aiTradeCount=0; w.warned = 0; w.offers = []; w.talks = {};
      ids.forEach((c) => { Object.assign(w.clubs[c], { w: 0, l: 0, d: 0, rs: 0, ra: 0, ri: 0, form: [] }); list(w, c).forEach((p) => { p.lock = 0; p.fat = 0; }); if (c !== w.me || w.auto.roster) arrange(w, c); if (c !== w.me) staff(w, c); else { fill(w, c); fixStaff(w, c); } });
      if (w.auto.line) w.clubs[w.me].line = autoLine(w, w.me); w.goal = GOALS[powerRank(w).indexOf(w.me)]; w.res = [];
      note(w, 'goal', w.year + ' 시즌 구단 목표', (w.goal <= 2 ? '정규시즌 2위 이상' : w.goal <= 5 ? '가을야구 진출(' + w.goal + '위 이상)' : w.goal + '위 이상') + '. 시즌이 끝나면 구단 신뢰에 반영돼요.'); return '';
    }
    // 컴퓨터 구단: 예산·인원 초과 정리와 부족한 자리 채우기
    function trim(w, c) { let l = list(w, c).sort((a, b) => worth(a) - worth(b)); const G = {}; l.forEach((p) => { G[groupOf(p)] = (G[groupOf(p)] || 0) + 1; }); for (const p of l.slice()) { const g = groupOf(p); if (list(w, c).length <= 55 && payroll(w, c) <= w.clubs[c].budget) break; if (isForeign(p) || p.openingFixed || G[g] <= DEPTH[g] || p.inj && p.inj.d > 60) continue; if (list(w, c).length <= 33) break; G[g]--; p.from=p.club; p.club = ''; p.lv = 2; p.yr = 0; } }
    const worth = (p) => value(T, p) - p.sal / 40000;
    // 내 구단이 최소 인원을 못 채워 개막이 막히지 않게, 부족한 자리만 최저 연봉 육성선수로 채운다
    function emergency(w) { if (w.phase !== 'market') return []; use(w); const rng = rngOf(w, 'em'), got = [], R = T.roster, need = () => { const ok = list(w, w.me).filter((p) => !p.inj&&!p.foreignReturnDay); return !ok.some((p) => P.familiar(p, 'C')) ? 'C' : ok.filter((p) => p.isP && p.role === 'SP').length < 5 ? 'SP' : ok.filter((p) => p.isP).length < R.arms ? 'RP' : ok.filter((p) => !p.isP).length < 14 ? ['IF', 'OF'][got.length % 2] : list(w, w.me).length < R.min ? 'RP' : ''; };
      for (let i = 0, g; i < 30 && list(w, w.me).length < R.max && (g = need()); i++) { const p = trainee(w, w.me, rng, g); got.push(p.name); } if (got.length) push(w, '육성선수 등록: ' + got.join(', ')); return got; }
    // 시즌 중 포수가 모두 다치면 육성선수 포수를 바로 올린다. 자리가 없으면 컴퓨터 구단은 한 명을 내보내고, 내 구단은 알리기만 한다
    function needCatcher(w, rng) {
      ids.forEach((c) => {
        const l = list(w, c); if (l.some((p) => P.familiar(p, 'C') && !p.isP && !p.inj)) return;
        if (l.length >= T.roster.max) { if (c === w.me) { if (!w.mail.length || w.mail[0].t !== '뛸 포수가 없어요') note(w, 'hurt', '뛸 포수가 없어요', '보유 인원이 가득 찼어요. 한 명을 방출하면 육성선수 포수를 올려요.'); return; } const out = l.filter((p) => !p.inj && p.lv === 2).sort((a, b) => worth(a) - worth(b))[0]; if (!out) return; drop(w, c, out.id); out.from=out.club; out.club = ''; out.lv = 2; out.yr = 0; }
        const q = trainee(w, c, rng, 'C'); if (c === w.me) note(w, 'up', '육성선수 포수 등록', q.name + ' 선수를 급히 올렸어요. 뛸 수 있는 포수가 모두 다쳤어요.', { p: q.id });
        if (c !== w.me || w.auto.roster) fill(w, c); else if (l.filter((p) => p.lv === 1).length < T.roster.active) q.lv = 1;
      });
    }
    function trainee(w, c, rng, g) {
      const q = P.rookie(T, rng, 'd' + w.year + '_' + (w.nid++), new Set(Object.values(w.players).map((x) => x.name))), arm = g === 'SP' || g === 'RP';
      if (arm !== q.isP) { q.isP = arm; if (arm) { delete q.contact; delete q.power; delete q.speed; Object.assign(q, { control: 58, stuff: 58, velo: 142, ars: ['ff', 'sl'] }); } else { ['control', 'stuff', 'velo', 'stamina', 'ars', 'role'].forEach((k) => delete q[k]); Object.assign(q, { contact: 44, power: 42, speed: 50 }); } }
      if (arm) Object.assign(q, { pos: 'P', role: g, stamina: g === 'SP' ? 80 : 45 }); else q.pos = g === 'C' ? 'C' : g === 'IF' ? rng.pick(['2B', 'SS', '3B']) : rng.pick(['CF', 'LF', 'RF']);
      q.club = c; q.yr = 1; q.pot = Math.max(q.pot || 0, Math.round(ovr(T, q)) + 1); w.players[q.id] = q; return q;
    }
    // 코치에게 스토브리그 하루 맡기기: 필요한 자리에 입찰하고, 협상이 끝나면 빈자리를 미계약 선수와 육성선수로 채운다
    function coachMarket(w) {
      if (w.phase !== 'market') return []; use(w); foreignCoach(w,w.me,mk(w.seed+'|foreign-coach|'+w.year+'|'+w.fa.d)); const F = T.fa, need = F.accept[Math.min(w.fa.d, F.days - 1)];
      for (let i = 0; i < 20 && list(w, w.me).length > T.roster.max - (w.fa.d < F.days ? 2 : 0); i++) { const x = list(w, w.me).sort((a, b) => worth(a) - worth(b)).find((p) => !release(w, p.id)); if (!x) break; }
      if (w.fa.d < F.days) {
        pool(w).filter((p) => p.fa && !w.fa.mine[p.id]).map((p) => ({ p, k: wants(w, w.me, p) + (p.from === w.me ? 4 : 0) })).filter((x) => x.k > 0).sort((a, b) => b.k - a.k).forEach(({ p }) => { const best = Math.max(0, ...(w.fa.bids[p.id] || []).map((b) => b.s)), s = Math.min(P.market(T, p) * 1.2, Math.max(P.market(T, p) * (need - (p.from === w.me ? F.loyal : 0)), best * 1.03)); bid(w, p.id, P.maxYears(T, p), Math.max(T.money.min, P.round(T, s))); });
        return marketDay(w);
      }
      const G = {}; list(w, w.me).forEach((p) => { G[groupOf(p)] = (G[groupOf(p)] || 0) + 1; });
      pool(w).forEach((p) => { const g = groupOf(p); if ((G[g] || 0) < DEPTH[g] + 1 && !sign(w, p.id)) G[g] = (G[g] || 0) + 1; }); emergency(w); return [];
    }
    function stock(w, c, rng) {
      for (let i = 0; i < 20; i++) { const l = list(w, c), G = {}; l.forEach((p) => { G[groupOf(p)] = (G[groupOf(p)] || 0) + 1; }); const g = Object.keys(DEPTH).find((k) => (G[k] || 0) < DEPTH[k]); if (!g && (l.length >= 53 || payroll(w,c)+T.money.min>w.clubs[c].budget)) break;
        const p = pool(w).find((x) => !x.fa && (!x.from || x.from===c) && (!g || groupOf(x) === g)); if (p) { join(w, p, c, 1, Math.min(P.market(T, p), Math.max(T.money.min, Math.round((w.clubs[c].budget - payroll(w, c)) / 100) * 100))); continue; }
        trainee(w, c, rng, g || 'RP'); }
    }
    function sign(w, id) {   // 시즌 중 미계약 선수 영입: 올해 끝까지 1년
      const p=w.players[id]; if(!canSign(w)||!p||p.club||isForeign(p)||!p.fa&&p.from&&p.from!==w.me)return '지금은 영입할 수 없어요';const reason=faExternalReason(w,p,w.me);if(reason)return reason; const s=signCost(w,p);if(!fits(w,w.me,p,s))return '국내 연봉 상위 40인 상한을 초과해요';if(list(w,w.me).length>=T.roster.max)return '보유 선수가 '+T.roster.max+'명이에요. 한 명을 먼저 정리해 주세요'; const grade=p.faGrade; if(p.fa){signFA(w,p,w.me,1,s);push(w,'FA '+grade+'등급 '+p.name+' 영입');}else{join(w,p,w.me,1,s);push(w,p.name+' 영입(미계약)');}return '';
    }
    const canSign = (w) => w.phase === 'season' || w.phase === 'market' && w.fa.d >= T.fa.days;
    const signCost = (w,p) => P.round(T,P.market(T,p)*(p.fa?1:T.fa.waiverMul));
    function release(w, id) {
      const p = w.players[id]; if (!p || p.club !== w.me || !['season', 'market'].includes(w.phase)) return '지금은 방출할 수 없어요'; if(isForeign(p))return foreignCut(w,w.me,id); const why = S.shortage(T, list(w, w.me).filter((x) => x !== p)); if (why) return why;
      w.clubs[w.me].dead += p.sal; delete p.train;delete p.positionTrain; p.from=p.club; p.club = ''; p.lv = 2; p.yr = 0; delete p.fa; drop(w, w.me, id); push(w, p.name + ' 방출'); return '';
    }
    function drop(w, c, id) { const k = w.clubs[c]; k.rot = k.rot.filter((x) => x !== id); k.su = k.su.filter((x) => x !== id); if (k.cl === id) k.cl = null; if (k.next === id) delete k.next; k.line = k.line.filter((x) => x.id !== id); }
    function level(w, id, lv) {   // 1·2군 이동
      const p = w.players[id]; if (!p || p.club !== w.me) return '우리 선수가 아니에요'; if (p.lv === lv) return '';
      if (lv === 1) { if(p.foreignReturnDay)return '외국인 재활 등록 최소 6주가 지나야 해요'; if (p.inj) return '부상이 낫지 않았어요'; if (p.lock > 0) return '2군으로 내려간 지 10일이 지나야 올릴 수 있어요 (' + p.lock + '일 남음)'; if (list(w, w.me).filter((x) => x.lv === 1).length >= T.roster.active) return '1군은 ' + T.roster.active + '명까지예요. 먼저 한 명을 내려 주세요'; p.lv = 1; }
      else { p.lv = 2; if (S.shortage(T, list(w, w.me).filter((x) => x.lv === 1).concat(Array(30).fill({ inj: 1 })))) { p.lv = 1; return '1군에 필요한 최소 인원이 모자라요'; } if (w.phase === 'season') p.lock = T.roster.recall; drop(w, w.me, id); }
      w.auto.roster = false; return '';
    }
    function early(w, id) { const p = w.players[id]; if (!p || p.club !== w.me || !S.canEarly(T, p)) return '아직 복귀시킬 수 없어요'; p.soft = p.inj.d + 5; delete p.inj; p.fat = 0; p.lock = 0; push(w, p.name + ' 조기 복귀'); return ''; }

    // ---- 이적: 트레이드 ----
    function needMul(w, c, p, without) { const g = groupOf(p), have = list(w, c).filter((x) => groupOf(x) === g && !without.includes(x.id)).map((x) => ovr(T, x)).sort((a, b) => b - a), n = DEPTH[g], o1 = ovr(T, p); return have.length < n || o1 > have[Math.floor(n / 2)] ? T.value.need : o1 > have[n - 1] ? 1 : T.value.glut; }
    function tradeCheck(w, c, give, get0) {   // 규칙 검사(가치와 상관없이 불가능한 이유)
      if (!canTrade(w)) return '트레이드 기간이 아니에요'; if (!w.clubs[c] || c === w.me) return '상대 구단을 골라 주세요'; if (!give.length || !get0.length) return '주고받을 선수를 골라 주세요'; if (give.length > T.trade.max || get0.length > T.trade.max) return '한 번에 ' + T.trade.max + '명까지예요';
      const A = give.map((id) => w.players[id]), B = get0.map((id) => w.players[id]); if (new Set(give.concat(get0)).size !== give.length + get0.length || A.some((p) => !p || p.club !== w.me) || B.some((p) => !p || p.club !== c)) return '선수 명단이 바뀌었어요';
      if(A.concat(B).some(isForeign))return '외국인 계약은 별도 시장에서 처리해 주세요';
      const sum = (l) => l.reduce((s, p) => s + p.sal, 0), mineAfter = list(w, w.me).filter((p) => !A.includes(p)).concat(B), their = list(w, c).filter((p) => !B.includes(p)).concat(A);
      if (mineAfter.length > T.roster.max) return '보유 선수가 ' + T.roster.max + '명을 넘어요'; const why = S.shortage(T, mineAfter); if (why) return why; if (capSum(w,mineAfter.concat(proposals(w,w.me)))>Math.max(limit(w,w.me),projected(w,w.me))) return '국내 연봉 상위 40인 상한을 초과해요';
      if (their.length > T.roster.max || S.shortage(T, their)) return '상대 구단의 선수단 구성이 맞지 않아요'; if (capSum(w,their)>Math.max(limit(w,c),payroll(w,c))) return '상대 구단의 국내 연봉 상위 40인 상한을 초과해요'; return '';
    }
    function tradeValue(w, c, give, get0) { const v = (l, other, k) => P.bundle(T, l.map((id) => value(T, w.players[id]) * (k ? needMul(w, c, w.players[id], other) : 1))), own = (l) => l.map((id) => value(T, w.players[id])).reduce((a, b) => a + b, 0); return { in: v(give, get0, true), out: own(get0) * T.value.margin }; }
    function propose(w, c, give, get0) {
      const why = tradeCheck(w, c, give, get0), t = w.talks[c] || (w.talks[c] = { n: 0 }); if (t.until && t.until > w.day) return { ok: false, msg: '상대 구단이 협상을 멈췄어요. ' + (t.until - w.day) + '일 뒤에 다시 연락할 수 있어요', stop: 1 }; if (why) return { ok: false, msg: why, rule: 1 };
      const v = tradeValue(w, c, give, get0), r = v.in / v.out; if (r >= 1) { swap(w, c, give, get0); return { ok: true, msg: '트레이드가 성사됐어요' }; }
      t.n++; if (t.n >= T.trade.patience) { t.n = 0; if (w.phase === 'season') t.until = w.day + T.trade.freeze; }
      if (r >= 0.72 && give.length < T.trade.max) { const add = list(w, w.me).filter((p) => !give.includes(p.id)).map((p) => ({ p, r: tradeValue(w, c, give.concat(p.id), get0).in / v.out })).filter((x) => x.r >= 1).sort((a, b) => a.r - b.r).find((x) => !tradeCheck(w, c, give.concat(x.p.id), get0)); if (add) return { ok: false, msg: add.p.name + ' 선수를 더 주면 받아들이겠대요', add: add.p.id, r }; }
      return { ok: false, r, msg: r >= 0.85 ? '조금 모자란다는 답이 왔어요' : r >= 0.5 ? '우리가 내준 선수로는 부족하대요' : '협상할 생각이 없다고 해요', stop: t.until > w.day ? 1 : 0 };
    }
    function swap(w, c, give, get0) {
      const A = give.map((id) => w.players[id]), B = get0.map((id) => w.players[id]); A.forEach((p) => { p.lastDomesticMove=w.year;delete p.train;delete p.positionTrain; drop(w, w.me, p.id); p.club = c; p.lv = p.inj ? 2 : 1; p.lock = 0; }); B.forEach((p) => { p.lastDomesticMove=w.year;delete p.train;delete p.positionTrain; drop(w, c, p.id); p.club = w.me; p.lv = 2; p.lock = 0; });
      arrange(w, c); staff(w, c); if (w.auto.roster) arrange(w, w.me); else B.forEach((p) => { if (!p.inj && list(w, w.me).filter((x) => x.lv === 1).length < T.roster.active) p.lv = 1; }); fill(w, w.me); fixStaff(w, w.me); if (w.auto.line) w.clubs[w.me].line = autoLine(w, w.me);
      w.offers = w.offers.filter((x) => !x.get.concat(x.give).some((id) => give.includes(id) || get0.includes(id))); if (w.fa) Object.keys(w.fa.mine).forEach((id) => { if (w.players[id].club) delete w.fa.mine[id]; });
      push(w, '트레이드: ' + A.map((p) => p.name).join(', ') + ' ↔ ' + B.map((p) => p.name).join(', ')); note(w, 'trade', '트레이드 성사', B.map((p) => p.name).join(', ') + ' 합류, ' + A.map((p) => p.name).join(', ') + ' 이적');
    }
    function offer(w, rng) {   // 상대 구단이 먼저 내는 제안: 우리 주전급 한 명을 원하고 비슷한 가치의 선수를 내민다
      const c = rng.pick(ids.filter((x) => x !== w.me)), want = list(w, w.me).filter((p) => !isForeign(p) && !p.inj && ovr(T, p) >= 52 && needMul(w, c, p, []) >= T.value.need); if (!want.length) return; const p = rng.pick(want), v = value(T, p) * T.value.need;
      const cand = list(w, c).filter((x) => !x.inj && !tradeCheck(w, c, [p.id], [x.id])).map((x) => ({ x, r: value(T, x) / v })).filter((x) => x.r >= 0.82 && x.r <= 1.06).sort((a, b) => needMul(w, w.me, b.x, [p.id]) - needMul(w, w.me, a.x, [p.id]) || b.r - a.r)[0]; if (!cand) return;
      w.offers.push({ id: w.nid++, c, give: [cand.x.id], get: [p.id], until: w.day + 7 }); note(w, 'offer', '트레이드 제안 도착', p.name + ' 선수를 원하는 구단이 있어요. 이적시장의 제안함에서 확인하세요.', { c });
    }
    function answer(w, id, yes) { const i = w.offers.findIndex((x) => x.id === id); if (i < 0) return '이미 끝난 제안이에요'; const x = w.offers[i]; if (yes) { const why = tradeCheck(w, x.c, x.get, x.give); if (why) return why; swap(w, x.c, x.get, x.give); } w.offers = w.offers.filter((y) => y.id !== id); return ''; }
    function rivalTrades(w, rng) {   // 다른 구단끼리의 트레이드
      if((w.aiTradeCount||0)>=3||!rng.chance(T.trade.aiPerSeason/100/4))return; const [a, b] = rng.shuffle(ids.filter((c) => c !== w.me)), A = list(w, a).filter((p) => !isForeign(p) && !p.inj && ovr(T, p) > 50 && needMul(w, b, p, []) >= 1.1), B = list(w, b).filter((p) => !isForeign(p) && !p.inj && ovr(T, p) > 50 && needMul(w, a, p, []) >= 1.1);
      for (const p of rng.shuffle(A)) { const q = B.find((x) => Math.abs(value(T, x) / value(T, p) - 1) < 0.12 && groupOf(x) !== groupOf(p)); if (!q) continue; const la = list(w, a).filter((x) => x !== p).concat(q), lb = list(w, b).filter((x) => x !== q).concat(p); if (S.shortage(T, la) || S.shortage(T, lb)||capSum(w,la)>Math.max(limit(w,a),payroll(w,a))||capSum(w,lb)>Math.max(limit(w,b),payroll(w,b))) return; delete p.train;delete p.positionTrain; delete q.train;delete q.positionTrain; drop(w, a, p.id); drop(w, b, q.id); p.club = b; q.club = a; [p, q].forEach((x) => { x.lv = 1; }); [a, b].forEach((c) => { arrange(w, c); staff(w, c); }); w.aiTradeCount=(w.aiTradeCount||0)+1;p.lastDomesticMove=w.year;q.lastDomesticMove=w.year;push(w,'트레이드: '+p.name+' ↔ '+q.name);note(w, 'rival', '타 구단 트레이드', p.name + ' ↔ ' + q.name, { a, b2: b }); return; }
    }

    return { T, ids, STAGE, use, create, list, payroll, room, reserved, cap, power, powerRank, value: (p) => value(T, p), ovr: (p) => ovr(T, p), market: (p) => P.market(T, p), maxYears: (p) => P.maxYears(T, p), dateText, dateAt, seasonDateAt, seriesInfo, canTrade, games, mine, sched, bats, arms, autoLine, arrange, staff, fixStaff, fill, starter, lineFor, team, startMatch, openMatch, matchSeed, playDay, table, leaders, closeYear, jobs, takeJob, board, draftPick, draftAuto, pool, rivals, bid, unbid, chance, marketDay, openSeason, sign, signCost, canSign, emergency, coachMarket, release, level, early, tradeCheck, tradeValue, propose, answer, offer, groupOf, trainingInfo, trainingOptions, setTraining, trainingGroups, setTrainingGroup, match: mx, OPS, ERA, AVG, S, P, isGone, isForeign, foreignQuota, foreignCandidates, foreignRenew, foreignCut, foreignSign, foreignRefresh, foreignRefreshInfo, setForeignRefreshLimit, foreignCoach, secondDraft, faGrade, faTerms, faExternalReason, faProtection, setFaProtection, capInfo, bidFits, bidDelta, marketFunds };
  }
  return { make, STAGE, makeSeriesSchedule, seriesCalendar };
});;
/* 감독모드 core — 저장값 검증. 크기·깊이·금지 키는 career/core/save.js의 clean이 막고, 여기서는 아는 필드만 새 객체로 옮긴다. */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('../../career/core/save.js') : root.CareerCore.save, node ? require('./players.js') : root.ManagerCore.players);
  if (node) module.exports = api; else root.ManagerCore.save = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Base, P) {
  'use strict';
  const PHASES = ['market', 'season', 'post', 'review', 'draft', 'fired'], BAT = ['g', 'pa', 'ab', 'h', 'd2', 'd3', 'hr', 'rbi', 'r', 'sb', 'cs', 'bb', 'hbp', 'sf', 'sh', 'so', 'gidp'], PIT = ['g', 'gs', 'outs', 'w', 'l', 'sv', 'hld', 'er', 'so', 'bb', 'hbp', 'h', 'hr', 'pc', 'tbf'];
  const fail = (m) => { throw new Error(m); };
  const num = (v, a, b, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d === undefined ? fail('number') : d);
  const int = (v, a, b, d) => Math.round(num(v, a, b, d));
  const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const pick = (o, keys) => { const r = {}; if (o && typeof o === 'object') keys.forEach((k) => { if (typeof o[k] === 'number' && o[k] > 0) r[k] = Math.min(20000, Math.round(o[k])); }); return r; };
  const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);

  function player(x, id, clubs, T) {
    const isP = x.isP === true, p = { id, name: text(x.name, 20) || fail('name'), club: clubs.has(x.club) ? x.club : '', isP, hand: ['L', 'R', 'S'].includes(x.hand) ? x.hand : 'R', age: int(x.age, 16, 50), pot: int(x.pot, 1, 99), sal: int(x.sal, 0, 1e6), yr: int(x.yr, 0, 9), lv: x.lv === 1 ? 1 : 2, fat: num(x.fat, 0, 100, 0) };
    if(['ordinary','asia'].includes(x.foreignCategory)){p.foreignCategory=x.foreignCategory;p.foreignStatus=['active','candidate','released','priorRelease','temporaryExpired','temporary'].includes(x.foreignStatus)?x.foreignStatus:'active';p.foreignStartYear=int(x.foreignStartYear,1980,2300,2026);p.foreignYears=int(x.foreignYears,0,30,1);p.foreignUSD=int(x.foreignUSD,0,6000000,0);if(x.foreignGenerated===true){p.foreignGenerated=true;p.fullName=text(x.fullName,40);p.foreignNation=['US','DO','JP','TW','AU'].includes(x.foreignNation)?x.foreignNation:'';if(['NPB','CPBL','ABL'].includes(x.asiaLeague))p.asiaLeague=x.asiaLeague;}if(typeof x.foreignTempFor==='string'&&/^[a-z0-9_]{1,24}$/i.test(x.foreignTempFor))p.foreignTempFor=x.foreignTempFor;if(x.foreignReturnDay)p.foreignReturnDay=int(x.foreignReturnDay,0,300);}
    if(Number.isFinite(x.service))p.service=int(x.service,0,35);if(x.college===true)p.college=true;if(x.generatedReserve===true)p.generatedReserve=true;if(x.openingFixed)p.openingFixed=1;
    if(x.draftYear===2027&&Number.isInteger(x.draftPick)&&x.draftPick>=1&&x.draftPick<=110&&id==='draft27_'+x.draftPick&&clubs.has(x.draftClub)){
      p.draftYear=2027;p.draftPick=x.draftPick;p.draftRound=int(x.draftRound,1,11);p.draftClub=x.draftClub;p.draftSchool=text(x.draftSchool,60);if(x.returningPro===true)p.returningPro=true;
    }
    ['faFirstGrade','faGrade'].forEach(k=>{if(['A','B','C'].includes(x[k]))p[k]=x[k];});
    ['faCount','lastFAService'].forEach(k=>{if(Number.isFinite(x[k]))p[k]=int(x[k],0,35);});if(Number.isFinite(x.faOldSalary))p.faOldSalary=int(x.faOldSalary,0,1e6);['faSignedYear','faCompYear','secondDraftSignedYear','lastDomesticMove'].forEach(k=>{if(x[k])p[k]=int(x[k],2000,2300);});
    if(Array.isArray(x.salaryHistory))p.salaryHistory=arr(x.salaryHistory,3).filter(Number.isFinite).map(v=>int(v,0,1e6));
    if(x.secondDuty&&typeof x.secondDuty==='object'&&[30,50].includes(x.secondDuty.days))p.secondDuty={year:int(x.secondDuty.year,2000,2300),days:x.secondDuty.days,registered:int(x.secondDuty.registered,0,50,0)};
    if (isP) Object.assign(p, { pos: 'P', role: x.role === 'SP' ? 'SP' : 'RP', control: num(x.control, 1, 99), stuff: num(x.stuff, 1, 99), velo: num(x.velo, 110, 170), stamina: num(x.stamina, 1, 100), ars: [...new Set(arr(x.ars, 8).filter((a) => P.pitchName(a)))] });
    else Object.assign(p, { pos: P.FIELD.includes(x.pos) ? x.pos : fail('pos'), contact: num(x.contact, 1, 99), power: num(x.power, 1, 99), speed: num(x.speed, 1, 99) });
    if (!isP) { const a = [...new Set(arr(x.trainedPositions, 8).filter((pos) => P.FIELD.includes(pos) && pos !== p.pos))]; if (a.length) { p.trainedPositions = a; p.positions = [p.pos].concat(a); } }
    // The source-card link is optional for legacy saves; it is validated
    // again against the stable source map by world.use. Never trust a
    // serialized runningModel supplied by local/imported save data.
    if(typeof x.rankCardKey==='string'&&x.rankCardKey.length<=200){
      try{const key=JSON.parse(x.rankCardKey);if(Array.isArray(key)&&key.length===3&&key.every(v=>typeof v==='string')&&key[2]===(isP?'P':'B'))p.rankCardKey=x.rankCardKey;}catch{}
    }
    P.statProfile.save(x.statProfile,p);
    const validStats=(isP?['control','stuff','velo','stamina']:['contact','power','speed']).concat(P.statProfile.keys(p));
    function readPlan(tr){
      if(!tr||typeof tr!=='object'||tr.club!==p.club||!clubs.has(tr.club)||!(tr.kind==='stat'&&validStats.includes(tr.target)||tr.kind==='position'&&!isP&&P.FIELD.includes(tr.target)&&tr.target!==p.pos))return null;
      const goal=tr.kind==='stat'?T.training.statDays:int(tr.goal,T.training.position.base,65,T.training.position.base),done=tr.kind==='position'&&(p.trainedPositions||[]).includes(tr.target);
      const out={club:tr.club,kind:tr.kind,target:tr.target,goal,days:done?goal:int(tr.days,0,goal-1,0)};
      if(done)out.done=1;if(tr.kind==='stat'&&tr.leader===true)out.leader=true;out.sessions=int(tr.sessions,out.days,100000,out.days);out.cycles=tr.kind==='stat'?int(tr.cycles,0,100000,0):0;return out;
    }
    const tr=readPlan(x.train),pt=readPlan(x.positionTrain);
    if(tr)p.train=tr;
    if(pt&&pt.kind==='position'&&(!tr||tr.kind!=='position'))p.positionTrain=pt;
    if (x.dev && typeof x.dev === 'object') { const d=x.dev, gain=int(d.gain,0,T.training.maxGain,0); p.dev = { y:int(d.y,2000,2300,2000), gain, passive:int(d.passive,0,Math.min(gain,T.training.maxPassive),0), xp:num(d.xp,0,T.training.passiveXP,0), last:text(d.last,100) }; }
    if (x.inj && typeof x.inj === 'object') p.inj = { n: text(x.inj.n, 30), d: int(x.inj.d, 1, 400), m: int(x.inj.m, 1, 400) };
    ['pain', 'soft', 'lock', 'out', 'fa'].forEach((k) => { if (typeof x[k] === 'number' && x[k] > 0) p[k] = int(x[k], 0, 60); });
    if (clubs.has(x.from)) p.from = x.from;
    if (x.b && !isP) p.b = pick(x.b, BAT); if (x.q && isP) p.q = pick(x.q, PIT);
    const h = arr(x.hist, 8).filter((l) => l && typeof l === 'object').map((l) => { const r = { y: int(l.y, 1980, 2300), c: clubs.has(l.c) ? l.c : '', o: int(l.o, 0, 120, 0) }; (isP ? ['g', 'outs', 'w', 'l', 'sv', 'hld', 'so', 'er'] : ['g', 'avg', 'ops', 'hr', 'rbi', 'sb']).forEach((k) => { r[k] = num(l[k], 0, 5000, 0); }); return r; });
    if (h.length) p.hist = h; return p;
  }
  function world(x, api) {
    const T = api.T, clubs = new Set(api.ids), idOk = (s) => typeof s === 'string' && /^[a-z0-9_]{1,24}$/i.test(s);
    if (x.v !== 1 || !clubs.has(x.me) || !PHASES.includes(x.phase)) fail('shape');
    const w = { v: 1, seed: text(x.seed, 40), n: int(x.n, 0, 1e9), year: int(x.year, 2000, 2300), phase: x.phase, day: int(x.day, 0, 200), me: x.me, clubs: {}, players: {}, trust: int(x.trust, 0, 100), nid: int(x.nid, 1, 1e9), pn: int(x.pn, 0, 99, 0), warned: x.warned ? 1 : 0, goal: int(x.goal, 1, 10, 5), auto: { line: !x.auto || x.auto.line !== false, roster: !x.auto || x.auto.roster !== false } };
    w.foreignRefreshLimit=x.foreignRefreshLimit===true; // default off for legacy saves
    w.scoutLevel=['full','partial','mostly','hidden'].includes(x.scoutLevel)?x.scoutLevel:'full';
    if(x.seriesSchedule===1)w.seriesSchedule=1; // absent means the original in-progress schedule
    if (!x.players || typeof x.players !== 'object') fail('players');
    Object.keys(x.players).forEach((id) => { if (!idOk(id)) fail('id'); w.players[id] = player(x.players[id], id, clubs, T); });
    const leaders=new Set();
    Object.values(w.players).forEach(p=>{const t=p.train;if(t?.leader){const key=p.club+'|'+t.target;if(t.kind!=='stat'||p.club!==w.me||leaders.has(key))delete t.leader;else leaders.add(key);}});
    const has = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(w.players, id), of = (c, isP) => (id) => has(id) && w.players[id].club === c && w.players[id].isP === isP, uniq = (l) => l.filter((v, i) => l.indexOf(v) === i);
    api.ids.forEach((c) => {
      const k = x.clubs && x.clubs[c] || fail('club'), arm = of(c, true), bat = of(c, false), pos = new Set(), seen = new Set();
      const line = arr(k.line, 9).filter((l) => l && bat(l.id) && P.POS.includes(l.pos) && !pos.has(l.pos) && !seen.has(l.id) && (pos.add(l.pos), seen.add(l.id))).map((l) => ({ id: l.id, pos: l.pos }));
      w.clubs[c] = { id: c, w: int(k.w, 0, 200), l: int(k.l, 0, 200), d: int(k.d, 0, 200), rs: int(k.rs, 0, 9999), ra: int(k.ra, 0, 9999), ri: int(k.ri, 0, 9, 0), rot: uniq(arr(k.rot, 6).filter(arm)), cl: arm(k.cl) ? k.cl : null, su: uniq(arr(k.su, 2).filter(arm)), line, form: arr(k.form, 10).filter((f) => ['W', 'L', 'D'].includes(f)), dead: int(k.dead, 0, 1e7, 0), budget: int(k.budget, 0, 1e8) };
      if (arm(k.next)) w.clubs[c].next = k.next;
      ['foreignOrdinary','foreignAsia','foreignSerial','foreignSpent','foreignBonus','faExternal','faLimit','marketPaid','marketReceived'].forEach(v=>{if(Number.isFinite(k[v]))w.clubs[c][v]=int(k[v],0,v==='foreignOrdinary'?2:v==='foreignAsia'?1:['faExternal','faLimit'].includes(v)?4:1e8);});
      // Save each list's actual refresh ordinal. Legacy saves shared one ordinal.
      ['foreignOrdinarySerial','foreignAsiaSerial'].forEach(v=>{w.clubs[c][v]=int(k[v],0,1e8,w.clubs[c].foreignSerial||0);});
      const n = Object.values(w.players).filter((p) => p.club === c).length; if (n < 15 || n > T.roster.max) fail('roster');
    });
    if(x.foreignRules)w.foreignRules=1;if(x.reserveSeeded)w.reserveSeeded=1;if(Number.isFinite(x.aiTradeCount))w.aiTradeCount=int(x.aiTradeCount,0,3);if(x.secondDraftYear)w.secondDraftYear=int(x.secondDraftYear,2000,2300);
    w.mail = arr(x.mail, 40).filter((m) => m && typeof m === 'object').map((m) => { const r = { id: int(m.id, 0, 1e9), y: int(m.y, 2000, 2300), d: text(m.d, 20), k: text(m.k, 10), t: text(m.t, 60), b: text(m.b, 400) }; if (m.r) r.r = 1; if (has(m.p)) r.p = m.p; ['a', 'b2', 'c'].forEach((q) => { if (clubs.has(m[q])) r[q] = m[q]; }); if (Array.isArray(m.fa)) r.fa = m.fa.slice(0, 12).filter((f) => f && clubs.has(f.c)).map((f) => ({ n: text(f.n, 20), c: f.c, y: int(f.y, 1, 9), s: int(f.s, 0, 1e6) })); return r; });
    w.moves = arr(x.moves, 60).filter((m) => m && typeof m === 'object').map((m) => ({ y: int(m.y, 2000, 2300), d: text(m.d, 20), t: text(m.t, 160) }));
    w.hist = arr(x.hist, 100).filter((h) => h && clubs.has(h.c)).map((h) => ({ y: int(h.y, 2000, 2300), c: h.c, rank: int(h.rank, 1, 10), w: int(h.w, 0, 200), l: int(h.l, 0, 200), d: int(h.d, 0, 200), res: text(h.res, 30), goal: int(h.goal, 1, 10, 5) }));
    w.champs = arr(x.champs, 100).filter((h) => h && clubs.has(h.c)).map((h) => ({ y: int(h.y, 2000, 2300), c: h.c }));
    w.offers = arr(x.offers, 10).filter((f) => f && clubs.has(f.c) && arr(f.give, 3).length && arr(f.get, 3).length && arr(f.give, 3).concat(arr(f.get, 3)).every(has)).map((f) => ({ id: int(f.id, 0, 1e9), c: f.c, give: arr(f.give, 3), get: arr(f.get, 3), until: int(f.until, 0, 400) }));
    w.talks = {}; api.ids.forEach((c) => { const t = x.talks && x.talks[c]; if (t && typeof t === 'object') { w.talks[c] = { n: int(t.n, 0, 9, 0) }; if (t.until) w.talks[c].until = int(t.until, 0, 400); } });
    w.res = arr(x.res, 5).filter((g) => g && clubs.has(g.h) && clubs.has(g.a)).map((g) => Object.assign({ h: g.h, a: g.a, hs: int(g.hs, 0, 99), as: int(g.as, 0, 99), inn: int(g.inn, 1, 40, 9) }, g.k && api.STAGE[g.k] ? { k: g.k, n: int(g.n, 1, 9) } : {}));
    ['prev', 'final'].forEach((k) => { if (Array.isArray(x[k])) { const l = uniq(x[k].filter((c) => clubs.has(c))); if (l.length === 10) w[k] = l; } });
    if (w.phase === 'market') { const f = x.fa || fail('fa'); w.fa = { d: int(f.d, 0, 9), mine: {}, bids: {}, limit:int(f.limit,1,4,3) }; Object.keys(f.mine || {}).forEach((id) => { if (has(id) && !w.players[id].club) w.fa.mine[id] = { y: int(f.mine[id].y, 1, 6), s: int(f.mine[id].s, T.money.min, 1e6) }; }); Object.keys(f.bids || {}).forEach((id) => { if (has(id) && !w.players[id].club) w.fa.bids[id] = arr(f.bids[id], 5).filter((b) => b && clubs.has(b.c)).map((b) => ({ c: b.c, y: int(b.y, 1, 6), s: int(b.s, T.money.min, 1e6) })); }); if(f.protected&&typeof f.protected==='object'){w.fa.protected={};['A','B'].forEach(g=>{if(Array.isArray(f.protected[g]))w.fa.protected[g]=uniq(arr(f.protected[g],g==='A'?20:25).filter(id=>has(id)&&w.players[id].club===w.me));});} }
    if (w.phase === 'draft') { const d = x.draft || fail('draft'); w.draft = { at: int(d.at, 0, 39), order: arr(d.order, 40).filter((c) => clubs.has(c)), pool: arr(d.pool, 60).map((p) => (idOk(p && p.id) ? player(p, p.id, clubs, T) : fail('pool'))), picks: arr(d.picks, 40).filter((p) => p && clubs.has(p.c)).map((p) => ({ c: p.c, n: text(p.n, 20), id: text(p.id, 24) })) }; if (w.draft.order.length !== T.draft.rounds * 10 || w.draft.order[w.draft.at] !== w.me || w.draft.pool.length < 40 - w.draft.at) fail('draft'); }
    if (['post', 'review'].includes(w.phase)) {
      const s = x.post || fail('post'); if (!w.final) fail('final');
      const idx = (v) => (v === null ? null : int(v, 0, 4)); w.post = { seeds: arr(s.seeds, 5).filter((c) => clubs.has(c)), champ: clubs.has(s.champ) ? s.champ : null, series: arr(s.series, 4).map((r, i) => ({ k: r && ['WC', 'SPO', 'PO', 'KS'][i] === r.k ? r.k : fail('series'), hi: idx(r.hi), lo: idx(r.lo), w: [int(r.w[0], 0, 4), int(r.w[1], 0, 4)], games: arr(r.games, 7).map((g) => ({ n: int(g.n, 1, 7), home: clubs.has(g.home) ? g.home : fail('g'), away: clubs.has(g.away) ? g.away : fail('g'), hs: int(g.hs, 0, 99), as: int(g.as, 0, 99) })), done: r.done === true, winner: idx(r.winner) })) };
      if (w.post.seeds.length !== 5 || w.post.series.length !== 4 || w.phase === 'post' && w.post.champ || w.phase === 'review' && !w.post.champ) fail('post');
    }
    if (w.phase === 'review') { const r = x.review || fail('review'); w.review = { rank: int(r.rank, 1, 10), goal: int(r.goal, 1, 10), res: text(r.res, 30), champ: clubs.has(r.champ) ? r.champ : fail('champ'), trust: int(r.trust, 0, 100), was: int(r.was, 0, 100), titles: arr(r.titles, 10).filter((t) => t && clubs.has(t.c)).map((t) => ({ t: text(t.t, 10), k: text(t.k, 5), id: text(t.id, 24), n: text(t.n, 20), c: t.c, v: num(t.v, 0, 5000) })), mine: arr(r.mine, 60).filter(has) }; }
    if (w.phase === 'season' && w.day >= 144) fail('day');
    return w;
  }
  // 진행 중인 경기: 두 팀 선수와 기록만 확인하고 옮긴다
  function match(x, w, api) {
    const has = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(w.players, id), id = (v) => (has(v) ? v : fail('mid')), g = api.mine(w); if (!g || x.v !== 1 || arr(x.t, 2).length !== 2) fail('match');
    const m = { v: 1, seed: text(x.seed, 80), n: int(x.n, 0, 5000), post: x.post === true, inn: int(x.inn, 1, 40), half: x.half ? 1 : 0, outs: int(x.outs, 0, 2), score: [int(x.score[0], 0, 99), int(x.score[1], 0, 99)], hits: [int(x.hits[0], 0, 99), int(x.hits[1], 0, 99)], err: [0, 1].map((s) => int((x.err || [])[s], 0, 99, 0)), eo: int(x.eo, 0, 30, 0), runs: [0, 1].map((s) => arr(x.runs[s], 40).map((v) => int(v, 0, 60, 0))), done: x.done === true, last: x.last && has(x.last.charge) ? { charge: x.last.charge } : null, b: {}, q: {}, log: [] };
    m.bases = [0, 1, 2].map((i) => { const b = x.bases[i]; if (!b) return null; const r = { id: id(b.id), speed: num(b.speed, 1, 120), pid: id(b.pid) }; if (b.ue === true) r.ue = true; return r; }); ['wc', 'lc'].forEach((k) => { m[k] = x[k] && has(x[k].id) ? { s: x[k].s ? 1 : 0, id: x[k].id } : null; });
    m.t = x.t.map((t, s) => { if (t.club !== (s ? g.h : g.a)) fail('club'); const line = arr(t.line, 9).map((l) => ({ id: id(l.id), pos: P.POS.includes(l.pos) ? l.pos : fail('pos'), ...(s === m.half && l.offField === true ? {offField:true} : {}) })); if (line.length !== 9 || new Set(line.map((l) => l.id)).size !== 9 || new Set(line.map((l) => l.pos)).size !== 9) fail('line'); const pc = {}; Object.keys(t.pc || {}).forEach((k) => { pc[id(k)] = int(t.pc[k], 0, 400); });
      return { club: t.club, line, i: int(t.i, 0, 400), p: id(t.p), sp: id(t.sp), cl: has(t.cl) ? t.cl : null, su: arr(t.su, 2).filter(has), bench: arr(t.bench, 30).map(id), out: arr(t.out, 30).map((o) => [id(o[0]), P.POS.includes(o[1]) ? o[1] : 'DH']), pen: arr(t.pen, 30).map(id), arms: arr(t.arms, 30).map((a) => ({ id: id(a.id), lead: int(a.lead, -99, 99), inn: int(a.inn, 1, 40), on: int(a.on, 0, 3, 0) })), pc, spR: int(t.spR, 0, 99), tired: null }; });
    if (m.t.some((t) => t.arms.some((a) => !w.players[a.id].isP) || !w.players[t.p].isP || t.line.some((l) => w.players[l.id].isP))) fail('type');
    Object.keys(x.b || {}).forEach((k) => { m.b[id(k)] = pick(x.b[k], BAT); }); Object.keys(x.q || {}).forEach((k) => { m.q[id(k)] = pick(x.q[k], PIT); });
    m.log = arr(x.log, 60).filter((e) => e && has(e.id)).map((e) => { const r = { i: int(e.i, 1, 40), h: e.h ? 1 : 0, k: e.k === 'sub' ? 'sub' : 'pa', id: e.id }; if (r.k === 'sub') { r.s = e.s ? 1 : 0; r.x = ['P', 'R', 'H', 'F'].includes(e.x) ? e.x : 'F'; if (has(e.o)) r.o = e.o; } else { r.p = has(e.p) ? e.p : e.id; ['res', 'how', 'f', 'type'].forEach((k) => { r[k] = text(e[k], 8); }); ['runs', 'dist', 'outs0'].forEach((k) => { r[k] = int(e[k], 0, 300, 0); }); ['dp', 'tp', 'sf', 'ibb', 'end', 'walk', 'done', 'great'].forEach((k) => { r[k] = e[k] === true; }); r.hl = ['crit', 'key'].includes(e.hl) ? e.hl : ''; r.by = arr(e.by, 4).filter(has); r.on = [0, 1, 2].map((i) => (has((e.on || [])[i]) ? e.on[i] : null)); if (Array.isArray(e.sc)) r.sc = [int(e.sc[0], 0, 99, 0), int(e.sc[1], 0, 99, 0)]; if (P.pitchName(e.pitch)){r.pitch=e.pitch;if(Number.isFinite(e.pitchVelo))r.pitchVelo=int(e.pitchVelo,60,180,140);} if (e.looking === true) r.looking = true; if (Number.isFinite(e.so)) r.so = int(e.so,0,100,0); if (e.steal && has(e.steal.id)) { r.steal = { id: e.steal.id, ok: e.steal.ok === true }; if(e.steal.double && has(e.steal.homeId))Object.assign(r.steal,{double:true,homeId:e.steal.homeId,homeOk:e.steal.homeOk===true}); } } return r; });
    // 구버전 세이브는 현재 공격 이닝의 교체 기록으로 대타/대주자 면제를 복구한다.
    if (!m.done) for (const e of m.log) if (e.k === 'sub' && e.s === m.half && e.i === m.inn && e.h === m.half && e.x !== 'P') { const l = m.t[m.half].line.find(v => v.id === e.id); if (l) l.offField = true; }
    if (m.done) { const d = x.dec || {}; m.dec = d.tie ? { tie: true } : { w: id(d.w), l: id(d.l), hld: arr(d.hld, 10).filter(has) }; if (has(d.sv)) m.dec.sv = d.sv; } return m;
  }
  function raw(str, T) {
    if (typeof str !== 'string' || str.length > T.save.maxBytes) fail('too large');
    return Base.clean(JSON.parse(str, (k, v) => { if (Base.BAD_KEYS.includes(k)) fail('forbidden key'); return v; }), T.save, 0);
  }
  function load(str, api) { try { return { ok: true, value: world(raw(str, api.T), api) }; } catch (e) { return { ok: false, error: String(e && e.message || e) }; } }
  function loadMatch(str, w, api) { try { return { ok: true, value: match(raw(str, api.T), w, api) }; } catch (e) { return { ok: false, error: String(e && e.message || e) }; } }
  return { load, loadMatch };
});;
var ENGINE_REAL = (function(){'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
let PARK=null,G=null,LGE=null;
const ENGINE_PARK={dims:[99,115.3,122,115.3,99],wall:3.4};
function enginePark(p){const d=p&&p.dims||{};const n=v=>typeof v==='number'&&v>=60&&v<=160?v:null;
  ENGINE_PARK.dims=[n(d.lf)||99,n(d.lcf)||115.3,n(d.cf)||122,n(d.rcf)||115.3,n(d.rf)||99];
  ENGINE_PARK.wall=typeof(p&&p.wall)==='number'&&p.wall>=1&&p.wall<=15?p.wall:3.4;
  const w=p&&p.walls;ENGINE_PARK.walls=Array.isArray(w)&&w.length===5&&w.every(v=>typeof v==='number'&&v>=1&&v<=20)?w:null}
const fenceOld=th=>95+15*Math.cos(th*2*D2R),refReal=th=>99+23*Math.cos(th*2*D2R);
const fence=th=>{const a=clamp(th,-45,45),f=(a+45)/22.5,i=Math.min(3,Math.floor(f)),t=f-i,D=ENGINE_PARK.dims;return (D[i]+(D[i+1]-D[i])*t)*fenceOld(a)/refReal(a)};
const wallH=th=>{const W=ENGINE_PARK.walls;if(!W)return ENGINE_PARK.wall;const f=(clamp(th||0,-45,45)+45)/22.5,i=Math.min(3,Math.floor(f));return W[i]+(W[i+1]-W[i])*(f-i)};
const bnd=th=>{const a=Math.abs(th);return a<=45?fence(th):fence(45*Math.sign(th))-(a-45)*1.2};
const poleH=()=>26;
const bayRF=()=>false;
const rimAt=th=>({r:bnd(th)+13,h:wallH(th)+7.5});
const dsVal=()=>0;
function loadCareer(){return{bat:{},pit:{}}}
const LG_KBO={woba:0.335,rpa:0.121,era:4.55};
const NineGround=undefined;
const D2R=Math.PI/180;
const P=(r,th,y=0)=>[r*Math.sin(th*D2R),y,r*Math.cos(th*D2R)];
const FP={P:[0,0.25,18.4],C:[0,0,-1.3],'1B':[16.5,0,24],'2B':[8,0,34],SS:[-8.5,0,33],'3B':[-16.5,0,23],LF:P(78,-29),CF:P(90,0),RF:P(78,29)};
const BASES=[[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4]];
const BAL={wallZ:30,wallP:0.9,grdZ:35,grdEv:135,grdP:0.22,lineTh:37,lineV:18,lineD:0.6,ldLine:0.3,ifDive:0.05,ffP:0.03,ffC:0.75,ballL:0.15,win:0.6813,wF:4,fcB:0.90,fcX:0.65,fcC:0.004,fcS:0.004,fcBrk:0.10,ymP:0.60,x2b:0.025,ymC:47,ymS:100,strikeBase:0.05,cntB:0.04,tkK:0.8,tk0:0.62,strikeC:0.003,hbpBase:0.001156,hbpC:5.29e-05,magK:2.925,magR:0.08,
  gbBase:0.4651,ldCut:0.6801,gbOut:0.80,ifFly:0.8775,ifLD:0.629,ofRangeFB:27.5,ofRangeLD:16.1843,ofExtra:0.04,
  ldDist:45.5,ofXB:104.1577,ofGap:42.4224,hrOver:21.411,wall3:0.02,sc2:0.65,f13:0.33,d1:0.5,pE:0.035,pWP:0.014,qF:0.65,
  evB:106,evQ:45,evP:30,evS:16,evV:0.18,evSd:9,laB:8,laP:10,laSd:24,gbLA:8,ldLA:22,dK:0.725,dragV:0.15,tK:0.78,phyD:0.96,phyT:0.75,phyA:0.83,hopR:2,gE:0.45,gF:0.55,gRoll:0.5,wE:0.45,gbV:0.85,pickV:0.7,turnT:1.0,pickT:0.25,spdR:0.12,relayD:55,relayV:1.25,relayT:0.55,ofDepth:0.85,riseA:0.09,poleW:0.13,poleWP:0.3,ofTiers:1,hrM:0,ifV:3.7425,ofV:7.6,ifReact:0.25,ofReact:0.35,rangeIF:1,rangeOF:1.1772,catchS:3,thrV:13.7134,run1:4.35,runB:3.6,safe:1.1,safe3:-0.1,safe4:-0.2,rollK:0.3,cornerR:0.85,ifThr:19.5};
function nearest(land,keys){return keys.map(k=>({k,d:Math.hypot(FP[k][0]-land[0],FP[k][2]-land[2])})).sort((a,b)=>a.d-b.d)[0]}
const PHY={g:9.80665,rho:1.196,m:0.145,r:0.0366,aero:{cd0:0.3547,cdS:0.1214,cl1:1.1197,cl2:1.3073,tau:25}};
PHY.A=Math.PI*PHY.r*PHY.r;PHY.k=0.5*PHY.rho*PHY.A/PHY.m;
const phyCd=S=>PHY.aero.cd0+PHY.aero.cdS*S, phyCl=S=>PHY.aero.cl1*S/(1+PHY.aero.cl2*S);
function spinForLA(la){const T=[[-10,600],[0,800],[10,1100],[20,1900],[28,2400],[35,2800],[50,3300]];if(la<=T[0][0])return T[0][1];
  for(let i=1;i<T.length;i++)if(la<=T[i][0]){const[a,x]=T[i-1],[b,y]=T[i];return x+(y-x)*(la-a)/(b-a)}return T[T.length-1][1]}
function phyFlight(v,laDeg){const lr=laDeg*D2R,w0=spinForLA(laDeg)*2*Math.PI/60,dt=1/240;
  let x=0,y=0.9,vx=v*Math.cos(lr),vy=v*Math.sin(lr),t=0,w=w0,apex=y;const smp=[[0,x,y]];
  const acc=(vx,vy,w)=>{const s=Math.hypot(vx,vy)||1e-9,S=PHY.r*w/s,cd=phyCd(S),cl=w>1e-6?phyCl(S):0,k=PHY.k;
    return[-k*cd*s*vx+k*cl*s*(-vy),-PHY.g-k*cd*s*vy+k*cl*s*vx]};
  while(t<12){const a1=acc(vx,vy,w),a2=acc(vx+a1[0]*dt/2,vy+a1[1]*dt/2,w),a3=acc(vx+a2[0]*dt/2,vy+a2[1]*dt/2,w),a4=acc(vx+a3[0]*dt,vy+a3[1]*dt,w);
    const nx=x+dt/6*(vx+2*(vx+a1[0]*dt/2)+2*(vx+a2[0]*dt/2)+(vx+a3[0]*dt)),ny=y+dt/6*(vy+2*(vy+a1[1]*dt/2)+2*(vy+a2[1]*dt/2)+(vy+a3[1]*dt));
    const nvx=vx+dt/6*(a1[0]+2*a2[0]+2*a3[0]+a4[0]),nvy=vy+dt/6*(a1[1]+2*a2[1]+2*a3[1]+a4[1]);w*=Math.exp(-dt/PHY.aero.tau);
    if(ny<=0){const f=y/((y-ny)||1e-9);x+=(nx-x)*f;t+=dt*f;y=0;smp.push([t,x,0]);break}
    x=nx;y=ny;vx=nvx;vy=nvy;t+=dt;apex=Math.max(apex,y);if(smp.length<2000&&(Math.round(t*240)%4===0))smp.push([t,x,y])}
  return{dist:x,hang:t,apex,smp,vxL:vx,vyL:vy}}
function phyYAt(f,X){const s=f.smp;if(X>=f.dist)return 0;for(let i=1;i<s.length;i++)if(s[i][1]>=X){const a=s[i-1],b=s[i],u=(X-a[1])/((b[1]-a[1])||1e-9);return a[2]+(b[2]-a[2])*u}return 0}
const PHY_C=new Map();
function phyCell(vi,li){const k=vi*1000+li;let f=PHY_C.get(k);if(!f){f=phyFlight(vi,li);PHY_C.set(k,f)}return f}
function phyBat(v,la,fr){v=clamp(v,8,70);la=clamp(la,-15,80);const v0=Math.floor(v),l0=Math.floor(la),fv=v-v0,fl=la-l0;
  const C=[[phyCell(v0,l0),(1-fv)*(1-fl)],[phyCell(v0+1,l0),fv*(1-fl)],[phyCell(v0,l0+1),(1-fv)*fl],[phyCell(v0+1,l0+1),fv*fl]];
  const o={dist:0,hang:0,apex:0,yAt:0,vxL:0,vyL:0};C.forEach(([f,w])=>{o.dist+=f.dist*w;o.hang+=f.hang*w;o.apex+=f.apex*w;o.vxL+=f.vxL*w;o.vyL+=f.vyL*w;if(fr!=null)o.yAt+=phyYAt(f,fr)*w});
  o.shape=C.reduce((a,b)=>b[1]>a[1]?b:a)[0];return o}
function ofGround(K,th,r0,t0,vh,y0,vy0){const fr=fence(th),hw=wallH(th),g=9.81,dt=1/30,S=[[t0,r0,Math.max(0,y0)]];
  let r=r0,y=Math.max(0,y0),vy=vy0,t=t0,roll=y<=0&&vy>=0,wall=false,over=false,tOver=0,nb=0,wallB=99,wallContact=null;
  for(let i=0;i<360;i++){
    if(!roll){y+=vy*dt;vy-=g*dt;if(y<=0){y=0;vy=-vy*K.gE;vh*=K.gF;nb++;if(vy<1.2){vy=0;roll=true}}}
    else{const a=Math.abs(vh)-K.gRoll*g*dt;vh=a>0?Math.sign(vh)*a:0}
    r+=vh*dt;t+=dt;
    if(vh>0&&r>=fr-0.35){if(y>hw&&!(PARK&&PARK.walled)){over=true;tOver=t;S.push([t,r,y]);for(let k=1;k<=12;k++)S.push([t+k*dt,r+vh*dt*k,Math.max(0,y+vy*dt*k-4.9*(dt*k)**2)]);break}
      r=fr-0.35;if(!wall)wallContact=[t,th,y];vh=-vh*K.wE;if(!roll)vy*=0.7;if(!wall)wallB=roll?9:nb;wall=true}
    S.push([t,r,y]);if(roll&&Math.abs(vh)<0.15)break}
  return{S,wall,over,tOver,wallB,wallContact}}
function ofPick(K,S,th,keys){let best=null;
  for(const k of keys){const f=FP[k],isOF=k==='LF'||k==='CF'||k==='RF';

    const sp=(isOF?K.ofV*(k==='CF'?1.06:(K.cornerR||1))*K.rangeOF*(K.pickV||1):K.ifV*K.rangeIF*(k==='C'?.9:1))*(K.fRate?K.fRate(k):1),re=(K.reactionAt?K.reactionAt(k,isOF?K.ofReact:K.ifReact):(isOF?K.ofReact:K.ifReact))+(S[0][1]>Math.hypot(f[0],f[2])-3?(K.turnT||0):0);let c=null;
    for(const [t,r,y] of S){const p=P(r,th),d=Math.hypot(f[0]-p[0],f[2]-p[2]);if(y<2.2&&sp*Math.max(0,t-re)>=d){c={k,t,r};break}}
    if(!c){const [t,r]=S[S.length-1],p=P(r,th),d=Math.hypot(f[0]-p[0],f[2]-p[2]);c={k,t:Math.max(t,re+d/sp),r}}
    if(!best||c.t<best.t)best=c}
  return best}
function postPath(S){const o=[];let last=-1;for(const x of S)if(x[0]-last>=0.1){o.push([+x[0].toFixed(2),+x[1].toFixed(2),+x[2].toFixed(2)]);last=x[0]}if(S.length)o.push(S[S.length-1].map(v=>+v.toFixed(2)));return o}
function bipJudge(q,pw,ct,sf,K,R,N){
  const g=9.81;
  const th=Math.max(-44,Math.min(44,(R()*2-1)*44));

  const ev=Math.max(60,K.evB+K.evQ*q+K.evP*pw-K.evS*sf-(K.evV||0)*Math.max(0,(K.pv||140)-140)+N()*K.evSd);

  const la=K.laB+K.laP*pw+N()*K.laSd*(1.35-0.55*q);
  const v=ev/3.6,lr=Math.max(-0.6,Math.min(1.45,la*D2R));
  const IF=['1B','2B','SS','3B','P'],OF=['LF','CF','RF'];
  const runT=b=>(K.run1-0.15+(b-1)*K.runB)*(1-K.spdR*(K.spK||0))+(K.accPenalty||0);
  const OFK=['LF','CF','RF'];
  const BASE=[null,[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4],[0,0,0]];

  const thr=(from,b,k)=>{const d=Math.hypot(from[0]-BASE[b][0],from[2]-BASE[b][2]),arm=K.armAt?K.armAt(k,K.thrV):K.thrV,dir=d/arm*(d>K.relayD?1+(d-K.relayD)/150:1);return Math.min(dir,d>K.relayD?d/(arm*K.relayV)+K.relayT:dir)+0.35};

  const extent=(ret,from,by)=>{let b=1;for(const k of [2,3,4]){if(runT(k)+K.safe+(k>=3?K.safe3:0)+(k===4?(K.safe4??-0.2):0)+N()*0.35<ret+thr(from,k,by))b=k;else break}return b};
  const PKK=OFK.concat(['1B','2B','SS','3B','P','C']);
  const pickUp=(S,keys=OFK)=>{const c=ofPick(K,S,th,keys);return{...c,ret:c.t+K.pickT,from:P(c.r,th)}};

  const capB=(b,r)=>r<49?Math.min(b,1):r<73?Math.min(b,2):b;
  if(la<K.gbLA&&typeof NineGround!=='undefined'){
    const A=physicalGround(th,ev,la,K),p=A.pk;
    if(A.if){

      const safe=!G&&runT(1)+N()*.25 < p.t+Math.hypot(p.land[0]-BASE[1][0],p.land[2]-BASE[1][2])/(K.ifThr||K.thrV)+.35-((K.ifQ&&K.ifQ[p.k])||0);
      return groundByPath(A,th,ev,la,safe?'1B':'OUT',safe?'IFH':'GO');
    }
    let b=extent(p.t+K.pickT,p.land,p.k);

    if(A.dist<49)b=1;else if(A.dist<73)b=Math.min(b,2);
    const ipr=b===4;if(ipr)b=3;
    return Object.assign(groundByPath(A,th,ev,la,['','1B','2B','3B'][b],'GB'),{ipr,line:Math.abs(th)>=K.lineTh&&b>=2,pick:{k:p.k,t:p.t,r:A.dist,land:p.land}});
  }
  if(la<K.gbLA){
    const vg=v*Math.cos(lr)*0.62;
    let best=null;
    for(const k of IF){const f=FP[k];if(k==='P'&&Math.abs(th)>12)continue;
      const fr=Math.hypot(f[0],f[2]),fth=Math.atan2(f[0],f[2])/D2R;
      const lat=Math.abs(Math.sin((th-fth)*D2R))*fr;
      const tReach=fr/vg;
      const rate=K.fRate?K.fRate(k):1,react=K.reactionAt?K.reactionAt(k,K.ifReact):K.ifReact,can=rate*K.ifV*Math.max(0,tReach-react)*K.rangeIF*(1+0.1*(G?dsVal():0));
      if(lat<=can+0.6){const tf=Math.max(tReach,react+lat/(rate*K.ifV*K.rangeIF))+0.3,tThrow=Math.hypot(f[0]-19.4,f[2]-19.4)/(K.armAt?K.armAt(k,K.ifThr||K.thrV):(K.ifThr||K.thrV))+0.45-((K.ifQ&&K.ifQ[k])||0);
        const tot=tf+tThrow; if(!best||tot<best.tot)best={k,tot,lat,can,tf}}}
    if(best){const beat=runT(1)+N()*0.25<best.tot;
      if(!beat)return{th,dist:Math.hypot(FP[best.k][0],FP[best.k][2]),type:'gb',res:'OUT',how:'GO',fielder:best.k,T:0.6+Math.hypot(FP[best.k][0],FP[best.k][2])/vg*0.5,h:0.8,ev,la};
      return{th,dist:22+R()*8,type:'gb',res:'1B',how:'IFH',fielder:best.k,T:0.9,h:0.8,ev,la,ifThr:best.tot,ifRun:runT(1),ifTf:best.tf,ifStr:best.lat-best.can}}


    const G0=ofGround(K,th,28,28/vg,vg*K.gbV,0,0),pk=pickUp(G0.S);let b=extent(pk.ret,pk.from,pk.k);
    const ipg=b===4;if(ipg)b=3;
    return{ipr:ipg,th,dist:pk.r,type:'gb',res:['','1B','2B','3B'][b],how:'GB',fielder:pk.k,T:pk.t,h:0.8,ev,la,line:Math.abs(th)>=K.lineTh&&b>=2,post:[[+pk.t.toFixed(2),+pk.r.toFixed(2),0]],pick:{k:pk.k,t:pk.t,r:pk.r}}}

  const type=la<K.ldLA?'ld':'fb';

  const fr=fence(th),hw=wallH(th),cy=(PARK&&PARK.carry)||1,PF=phyBat(v,Math.min(la,83),fr/(K.phyD*cy));
  let dist=Math.max(4,PF.dist*K.phyD)*cy;
  const hang=PF.hang*K.phyT;
  const apex=PF.apex*K.phyA;

  const yAt=dist>fr?PF.yAt*K.phyA:0,hw0=hw,blk=dist>=fr+K.hrM&&yAt<hw+0.1;
  if(dist>=fr+K.hrM&&!blk){
    const n=nearest(P(fr,th),OF);
    if(dist<fr+2.5&&R()<(n.k==='CF'?(K.gcCF??0.15):(K['gc'+n.k]??0.10)))return{th,dist:fr-0.6,type,res:'OUT',how:'FO',fielder:n.k,great:true,T:hang,h:apex,ev,la};
    const o={th,dist,type,res:'HR',how:'HR',fielder:n.k,T:hang,h:Math.max(apex,12),ev,la};
    const sd=Math.sign(th)||1,pw=(PARK&&(PARK.th.special||[]).includes('pesky')&&th>0)?K.poleWP:K.poleW;
    if(Math.abs(th)>=44-pw&&yAt<poleH(sd)-0.5){o.th=44.8*sd;o.pole=Math.max(hw+0.6,yAt);o.dist=fence(o.th)-0.4;return o}
    const rim=rimAt(th),yR=phyBat(v,Math.min(la,83),rim.r/(K.phyD*cy)).yAt*K.phyA;
    if(yR>rim.h&&!(PARK&&PARK.walled)){o.outPark=true;o.rim=rim;if(bayRF(th)){o.splash=true;o.dist=Math.max(dist,bnd(th)+22)}else o.dist=Math.max(dist,rim.r+12)}
    return o}
  if(blk)dist=fr-0.4;
  const L=P(Math.min(dist,fr-0.5),th);

  let bestF=null;
  let bestIF=null;
  for(const k of IF.concat(OF,type==='fb'&&dist<25?['C']:[])){const f=FP[k],d=Math.hypot(f[0]-L[0],f[2]-L[2]);const isOF=OF.includes(k);
    const sp=(isOF?K.ofV*(k==='CF'?1.06:(K.cornerR||1)):K.ifV*(type==='fb'?1.15:1))*(isOF?K.rangeOF:K.rangeIF)*(K.fRate?K.fRate(k):1),baseReact=isOF?K.ofReact:K.ifReact,react=K.reactionAt?K.reactionAt(k,baseReact):baseReact;
    const margin=sp*Math.max(0,hang-react)-d; if(!bestF||margin>bestF.m)bestF={k,m:margin,d};if(!isOF&&(!bestIF||margin>bestIF.m))bestIF={k,m:margin,d}}
  const pc=1/(1+Math.exp(-(K.catchAt?K.catchAt(bestF.k,bestF.m):bestF.m)/K.catchS));
  if(!blk&&R()<pc){const isIF=IF.includes(bestF.k)||bestF.k==='C';return{th,dist:Math.min(dist,fr-0.6),type,res:'OUT',how:isIF?(type==='fb'?'IF':'LO'):'FO',fielder:bestF.k,T:hang,h:apex,ev,la}}

  const gcOf=k=>k==='CF'?(K.gcCF??0.15):(K['gc'+k]??0.10);

  if(dist<50&&bestIF&&bestIF.m>-5&&R()<K.ifDive)return{th,dist,type,res:'OUT',how:type==='fb'?'IF':'LO',fielder:bestIF.k,great:true,T:hang,h:apex,ev,la};


  if(G&&!blk&&type==='fb'&&dist<39&&bestIF&&bestIF.m>2.2&&bestF.k===bestIF.k)
    return{th,dist,type,res:'OUT',how:'IF',fielder:bestIF.k,T:hang,h:apex,ev,la,err:true,routineDrop:true};

  const sc=K.phyD/K.phyT*cy,vhL=Math.max(4,(PF.vxL||15)*sc),vyL=Math.abs(PF.vyL||12);
  const G0=blk?ofGround(K,th,fr-0.35,hang,-vhL*K.wE,Math.max(0.3,yAt),-vyL*0.5):ofGround(K,th,dist,hang,vhL,0.001,-vyL);
  const line=Math.abs(th)>=K.lineTh;
  const stationMeta=limit=>globalThis.NineNeonHangar?.has(PARK?.id)&&globalThis.NineNeonHangar?.contacts
    ?{stationContacts:NineNeonHangar.contacts(G0.S,true,r=>P(r,th),limit),
      stationWall:blk?[hang,th,Math.max(.3,yAt)]:G0.wallContact?.[0]<=limit?G0.wallContact:null}:{};
  if(G0.over){const pk=pickUp(G0.S.filter(x=>x[0]<=G0.tOver));return{th,dist,type,res:'2B',how:'GRD',fielder:pk.k,T:hang,h:apex,ev,la,post:postPath(G0.S),pick:null,grdT:G0.tOver,...stationMeta(G0.tOver)}}
  const pk=pickUp(G0.S,PKK),wall=blk||(G0.wall&&G0.wallB<=1),hop=!blk&&wall;
  let b=capB(extent(pk.ret,pk.from,pk.k),pk.r);
  const post=postPath(G0.S.filter(x=>x[0]<=pk.t+0.02)),pick={k:pk.k,t:pk.t,r:pk.r};

  const pkOF=OFK.includes(pk.k);let fp=false;if(wall&&!blk&&b>=2&&pkOF&&R()<gcOf(pk.k)){b--;fp=true}
  const ipr=b===4;if(ipr)b=3;const res=['','1B','2B','3B'][b];

  if(!wall&&dist>=50&&bestF.m>-6&&pkOF&&R()<gcOf(pk.k))return{th,dist:Math.min(dist,fr-0.6),type,res:'OUT',how:'FO',fielder:pk.k,great:true,T:hang,h:apex,ev,la};
  return{th,dist:Math.min(dist,fr-0.6),type,res,how:wall?'FENCE':'OFHIT',fielder:pk.k,T:hang,h:apex,ev,la,mw:blk,hop,great:fp,fp,line:line&&b>=2,post,pick,ipr:ipr&&!fp,...stationMeta(pk.t+.02)};
}
function wobaOf(s){const d=(s.AB||0)+(s.BB||0)+(s.HBP||0)+(s.SF||0);if(!d)return NaN;const b1=s.H-s.D2-s.D3-s.HR;return(0.69*(s.BB||0)+0.72*(s.HBP||0)+0.89*b1+1.27*s.D2+1.62*s.D3+2.10*s.HR)/d}
function lgOf(C){const B={PA:0,AB:0,H:0,D2:0,D3:0,HR:0,BB:0,HBP:0,SF:0},P={OUT:0,ER:0,R:0,HR:0,BB:0,K:0};for(const x of Object.values(C.bat||{}))for(const k in B)B[k]+=+x[k]||0;for(const x of Object.values(C.pit||{}))for(const k in P)P[k]+=+x[k]||0;
  const ok=B.PA>=600&&P.OUT>=450,w=wobaOf(B);return{woba:ok&&isFinite(w)?w:LG_KBO.woba,rpa:ok&&P.R?P.R/B.PA:LG_KBO.rpa,era:ok&&P.ER?P.ER*27/P.OUT:LG_KBO.era,cfip:ok&&P.ER?P.ER*27/P.OUT-(13*P.HR+3*P.BB-2*P.K)*3/P.OUT:LG_KBO.cfip,own:ok}}
function bVals(s){const tb=s.H+s.D2+2*s.D3+3*s.HR,o=(s.AB+s.BB+s.HBP+s.SF),obp=o?(s.H+s.BB+s.HBP)/o:NaN,slg=s.AB?tb/s.AB:NaN;
  return Object.assign({},s,{R:s.R||0,SB:s.SB||0,CS:s.CS||0,BBH:s.BB+s.HBP,AVG:s.AB?s.H/s.AB:NaN,BABIP:(s.AB-(s.K||0)-s.HR+s.SF)>0?(s.H-s.HR)/(s.AB-(s.K||0)-s.HR+s.SF):NaN,OBP:obp,SLG:slg,OPS:isFinite(obp)&&isFinite(slg)?obp+slg:NaN,...(()=>{const L=LGE||(LGE=lgOf(loadCareer())),w=wobaOf(s),pa=s.PA||0;if(!pa||!isFinite(w))return{WRCP:NaN,WAR:NaN};const raa=(w-L.woba)/1.2*pa;return{WRCP:(raa/pa+L.rpa)/L.rpa*100,WAR:(raa+20*pa/600)/10}})()})}
function pVals(s){const L=LGE||(LGE=lgOf(loadCareer())),era=s.OUT?s.ER*27/s.OUT:NaN;return Object.assign({},s,{IP:s.OUT/3,ERA:era,K9:s.OUT?s.K*27/s.OUT:NaN,KBB:s.BB?s.K/s.BB:NaN,FIP:s.OUT?(13*s.HR+3*s.BB-2*s.K)*3/s.OUT+L.cfip:NaN,ERAP:!s.OUT?NaN:era>0?Math.min(999,L.era/era*100):999,WAR:s.OUT?(L.era*1.25-era)*s.OUT/27/10:NaN})}
return {BAL,bipJudge,bVals,pVals,lgOf,wobaOf,enginePark,setLG:v=>{LGE=v},LG_KBO};
})();
var DATA = {"tuning":{"version":1,"_note":"감독모드 숫자. 타석 판정 상수는 career/data/tuning.json의 engine을 그대로 쓴다. 금액 단위는 만원. 따로 출처를 적지 않은 값은 추정이며 tools/sim/manager-sim.cjs로 맞춘다.","startYear":2027,"season":{"games":144,"start":"03-27","deadline":"07-31","extra":3,"postMax":30},"roster":{"_note":"2026 공식 보유 68명, 1군 등록 29명. 게임은 선수단 깊이에 따라 최대 인원 안에서 운영.","max":68,"min":30,"active":29,"arms":13,"minArms":10,"minBats":10,"minC":1,"recall":10},"money":{"_note":"상한은 KBO 발표(2026 143억 9,723만, 이후 해마다 5%). 하한 60억 6,538만은 2027년부터.","cap":{"2027":1511709,"2028":1587294},"capGrow":1.05,"floor":606538,"budgetMin":950000,"budgetOver":1.12,"startMax":0.94,"rank":[1.08,1.06,1.05,1.04,1.03,1.0,1.0,0.99,0.98,0.98],"min":3300,"curve":[[45,3300],[50,6000],[53,11000],[56,20000],[60,42000],[65,80000],[70,130000],[75,190000],[80,260000],[85,330000],[99,480000]],"control":0.5,"controlYears":8,"years":[[30,4],[33,3],[35,2],[99,1]]},"ovr":{"B":[0.42,0.42,0.16],"P":[0.45,0.45,0.1],"pCurve":[[20,20],[50,38],[61,47],[66,51],[72,56],[77,62],[80,68],[83,74],[86,80],[95,92],[99,97]],"veloLo":130,"veloHi":160},"value":{"base":48,"pow":2.0,"scale":0.1,"age":[[19,1.25],[23,1.2],[26,1.1],[30,1.0],[32,0.85],[34,0.62],[36,0.4],[40,0.18]],"potWeight":[[19,0.6],[22,0.45],[25,0.2],[27,0]],"surplus":0.00012,"bundle":[1,0.72,0.5],"margin":1.08,"injured":0.75,"need":1.12,"glut":0.86},"trade":{"max":3,"patience":3,"freeze":7,"offerEvery":30,"aiPerSeason":7},"fa":{"days":5,"ask":1.0,"retain":0.8,"retainUnder":1.0,"marketMin":52,"accept":[1.12,1.04,0.96,0.88,0.78],"aiBid":0.55,"loyal":0.06,"win":0.12,"bidLo":0.82,"bidHi":1.18,"waiverMul":0.7},"fatigue":{"_note":"0은 가뿐함, 100은 탈진. 야수는 출전할수록, 투수는 던진 공만큼 쌓인다. bat.free를 넘는 몫이 컨택·파워를, pit.free를 넘는 몫이 구위·제구를 깎는다.","bat":{"play":{"C":11,"SS":8.5,"CF":8.5,"2B":8,"3B":7.5,"RF":7.5,"LF":7,"1B":6.5,"DH":4},"age":0.35,"ageFrom":30,"rest":2,"restPct":0.05,"dayOff":5,"free":35,"loss":0.4,"tired":40,"coachRest":1.4,"coachSevereFrom":72,"coachSevere":3.5,"coachPain":22},"pit":{"spPer":0.95,"rpBase":14,"rpPer":1.5,"rest":20,"free":22,"loss":0.2,"ready":24,"rpReady":46}},"limit":{"_note":"한 경기에서 지치기 시작하는 투구 수 = base + stamina*per","SP":[56,0.42],"RP":[12,0.3],"tired":0.45,"hook":96,"rpHook":1.0,"runs":6},"platoon":{"same":-2,"opp":2,"switch":1},"defense":{"weight":{"C":1.6,"SS":1.5,"CF":1.3,"2B":1.2,"3B":1,"RF":0.8,"LF":0.7,"1B":0.6,"DH":0},"k":0.045,"ovr":2.6,"coachUnfamiliar":70},"fit":{"C":{"C":0,"1B":2,"DH":0},"1B":{"1B":0,"3B":2,"LF":2,"2B":3,"RF":2.5,"DH":0},"2B":{"2B":0,"SS":1,"3B":0.8,"1B":0.8,"LF":2,"CF":2.5,"RF":2.2,"DH":0},"3B":{"3B":0,"1B":0.4,"2B":1.2,"SS":1.6,"LF":1.8,"RF":2,"DH":0},"SS":{"SS":0,"2B":0.4,"3B":0.4,"1B":0.8,"CF":2,"LF":2,"RF":2,"DH":0},"LF":{"LF":0,"RF":0.4,"CF":1.4,"1B":1,"DH":0},"CF":{"CF":0,"LF":0.1,"RF":0.2,"1B":1.4,"DH":0},"RF":{"RF":0,"LF":0.2,"CF":0.9,"1B":1,"DH":0},"DH":{"DH":0,"1B":1.4,"LF":2,"RF":2.4},"other":4,"otherC":12},"gap":{"_note":"능력 차이를 넓히는 배율과 기준(리그 주전 평균). bat은 피로로 깎인 타격을 리그 기록에 맞추는 보정","k":1.15,"pitchBelow":0.8,"bat":9,"contact":61,"power":55,"control":74,"stuff":76},"homeEdge":1.2,"clutch":1.0,"steal":{"from":45,"curve":1.35,"tryPer":0.52,"floor":0.05,"maxTry":0.4,"base":0.62,"per":0.0048,"maxSafe":0.88},"error":{"_note":"아웃이 될 타구를 놓칠 확률(땅볼, 뜬공). 팀 실책이 한 시즌 100개 안팎이 되게 맞춘 추정값. misfit은 수비 자리에 맞지 않는 정도 1마다 늘어나는 비율.","ground":0.055,"air":0.012,"misfit":0.12,"max":0.3},"watch":{"_note":"관전 방식(디자인 결정). lateFrom회 이후 close점 차 안에서 점수·득점권·병살이 걸리면 승부처, turnFrom회 이후에 선취점·동점·역전이 나오거나 bigRuns점 이상으로 앞서도 승부처. turnFrom을 5로 두면 100경기 중 33경기에 승부처가 하나도 없어 1로 낮췄다(1경기). last는 장면으로 보여 줄 마지막 공 수, dive는 호수비로 치는 거리 비율(side m는 땅볼 옆 거리, runOut·runIn m/s는 뜬공을 쫓는 속도, spot은 본게임 수비 위치 x·z). wait는 문자 화면에서 다음 타석까지의 시간(초).","lateFrom":7,"close":1,"turnFrom":1,"bigRuns":3,"dive":1.0,"side":5.0,"runOut":9.4,"runIn":7.3,"spot":{"P":[0,18.4],"C":[0,0],"1B":[16.5,24],"2B":[8,34],"SS":[-8.5,33],"3B":[-16.5,23],"LF":[-37.8,68.2],"CF":[0,90],"RF":[37.8,68.2]},"last":{"key":2,"crit":4},"wait":1.8,"speeds":[1,2,4]},"bunt":{"ok":0.74,"speed":0.002,"hit":0.06},"injury":{"_note":"출전 한 번마다 굴린다. 피로와 통증, 조기 복귀가 확률을 올린다. 통증은 다치기 전에 나타나는 신호다.","bat":0.0011,"pit":0.0042,"sp":0.0062,"fat":1.6,"age":0.04,"ageFrom":29,"pain":4,"painMul":5,"painDays":4,"earlyMul":4,"early":{"maxDays":14,"share":0.4,"loss":5},"scar":90,"kinds":[{"n":"햄스트링 염좌","t":"B","d":[10,28],"w":16},{"n":"허리 염좌","t":"A","d":[7,24],"w":14},{"n":"발목 염좌","t":"B","d":[10,30],"w":12},{"n":"옆구리 근육 손상","t":"A","d":[21,45],"w":11},{"n":"손목 통증","t":"B","d":[7,21],"w":9},{"n":"사구에 맞은 손가락 골절","t":"B","d":[35,60],"w":5},{"n":"무릎 연골 손상","t":"B","d":[50,110],"w":3},{"n":"어깨 염증","t":"P","d":[14,40],"w":16},{"n":"팔꿈치 염증","t":"P","d":[14,45],"w":16},{"n":"전완근 뭉침","t":"P","d":[8,20],"w":14},{"n":"손가락 물집","t":"P","d":[7,14],"w":10},{"n":"팔꿈치 인대 손상","t":"P","d":[150,330],"w":2.5},{"n":"종아리 근육 손상","t":"A","d":[14,35],"w":8}]},"growth":{"_note":"시즌이 끝나면 한 번. rate는 잠재력까지 남은 몫 중 채우는 비율, drop은 나이에 따른 하락.","rate":[[19,0.24],[21,0.26],[24,0.27],[27,0.2],[29,0.08],[31,0]],"drop":[[30,0],[32,0.8],[34,1.9],[36,3.2],[40,6]],"sd":1.7,"play":0.35,"retire":[[34,0],[36,0.12],[38,0.35],[40,0.65],[43,1]],"retireOvr":47},"training":{"_note":"시즌 중 개인 훈련/출전 경험: 실측값이 아닌 게임 밸런스. 경기일에만 누적, 7일마다 성공 판정, 시즌 성장 8회/경기 경험 성장 3회, 잠재력과 개별 스탯 상한. 2군도 훈련 가능.","statDays":7,"maxGain":8,"maxPassive":3,"passiveAge":25,"passiveGap":3,"passiveXP":10,"fat":{"bat":62,"pit":48,"stat":1.5,"position":2},"age":[[19,1.2],[23,1.1],[27,0.86],[32,0.52],[40,0.25]],"position":{"base":22,"perPenalty":4,"catcher":16,"oldAge":26,"oldPerYear":1}},"draft":{"rounds":4,"pool":48,"show":12,"ovr":[43,4.5],"pot":[61,8.5],"potMax":92,"blur":7,"college":0.3},"board":{"start":55,"champ":30,"final":16,"post":8,"perRank":6,"miss":-7,"fire":0,"max":100},"save":{"maxBytes":1600000,"maxDepth":9,"maxArray":4000,"maxString":300,"maxKeys":1200},"names":{"last":["김","이","박","최","정","강","조","윤","장","임","한","오","서","신","권","황","안","송","류","홍","전","고","문","손","양","배","백","허","남","심"],"a":["도","민","서","지","현","준","태","승","재","시","건","우","하","윤","은","성","동","규","찬","진"],"b":["윤","준","호","빈","혁","훈","원","우","현","율","성","민","석","환","범","겸","찬","진","솔","결"]}},"engine":{"engine":{"_note":"경기 엔진 연결(3단계). 타구 판정은 실명판 bipJudge를 빌드 때 가져와 쓰고, 여기에는 투구 조준·투수 교체·주자 진루 숫자만 둔다. 스트라이크 존·스윙 식 계수는 실명판과 같은 값, 나머지는 리그 평균(경기당 팀 4.4~4.8점)에 맞춘 추정값.","lineup":9,"rotation":5,"bullpen":6,"innings":9,"extraInnings":3,"zoneX":0.257,"zoneLow":0.413,"zoneHigh":1.087,"zoneAim":0.42,"zoneAimBall":0.1,"zoneAimStrike":0.08,"breakingShare":0.4,"aiSd":1.4,"aiSdK":0.006,"hbpBase":0.006,"hbpPerCtl":0.0002,"fatigueFrom":70,"starterPitches":100,"mePitchBonus":5,"starterHook":6,"relieverPitches":30,"winOuts":15,"run":{"speedK":0.15,"firstHomeOn2B":0.45,"secondHomeOn1B":0.6,"firstThirdOn1B":0.28,"dp":0.45,"homeForce":0.8,"homeDP":0.45,"thirdDP":0.25,"triple":0.0033,"thirdHomeOnGround":0.45,"sacFly":0.6,"tagSecond":0.3},"steal":{"_note":"1루 주자의 도루. 시도 확률=floor+((주력-from)/50)^curve×tryPer, 상한 maxTry. 성공률=base+(주력-from)×per, 상한 maxSafe. 실제 국내 리그 2015~2026년: 팀당 99개, 성공률 .71, 도루왕 평균 46개.","from":45,"curve":1.35,"tryPer":0.345,"floor":0.034,"maxTry":0.4,"base":0.62,"per":0.0048,"maxSafe":0.88},"pen":{"_note":"리그 구단 불펜 분업. size=1군 구원투수 수, avail=하루에 대기하는 비율(연투 방지), order=상황별 보직 순서(0 마무리, 1·2 셋업·필승조, 3·4 추격조, 5·6 롱릴리프, 7 패전조, 8 2군을 오가는 투수). callUp=보직 8이 올라오는 비율, reliefOuts·longOuts·mopOuts=등판 하나의 아웃 수(기본, 5회 이전, 4점 차 이상).","size":8,"avail":0.55,"closerAvail":0.95,"setupAvail":0.72,"reliefOuts":3,"freshOuts":1,"pitches":29,"longOuts":5,"mopOuts":3,"callUp":0.39,"order":{"save":[0,1,2,3],"setup":[1,2,3,4],"win":[2,1,3,4],"tie":[1,2,0,3],"chase":[3,4,5,2,6],"long":[8,6,5,7,4,3],"mop":[8,5,7,6,4,3]}},"roles":{"_note":"보직별 등판 조건(추정). inn=이닝 범위, lead=내 팀 리드 범위(음수는 뒤짐), outs=최대 아웃 수, pc=최대 투구 수, every=선발 등판 간격(경기)","SP":{"start":true,"every":5},"OP":{"start":true,"every":3,"outs":3,"pc":30},"WIN":{"inn":[6,7],"lead":[1,3],"outs":3,"pc":35},"SETUP":{"inn":[8,8],"lead":[1,3],"outs":3,"pc":35},"CL":{"inn":[9,12],"lead":[1,3],"outs":3,"pc":40},"CHASE":{"inn":[6,8],"lead":[-3,-1],"outs":3,"pc":35},"LONG":{"inn":[3,6],"lead":[-9,-3],"outs":9,"pc":70,"afterShelled":true},"MOP":{"inn":[6,9],"lead":[-15,-5],"outs":6,"pc":50},"SWING":{"start":true,"every":12,"inn":[3,6],"lead":[-9,-3],"outs":9,"pc":70,"afterShelled":true}},"maxStraight":3,"openerOuts":3,"auto":{"_note":"자동 진행 타석(시즌 시뮬레이션) 전용. 목표와 측정은 tools/sim/career-targets.json·career-season-sim.cjs. knee를 넘는 능력치는 keep만큼, low 아래는 keepLow만큼만 반영한다. foul=파울 배수, sd=타이밍 오차 배수(삼진), range=수비 범위 배수(인플레이 안타), around=강타자 승부 회피(볼넷), zone=제구 좋은 투수의 존 공략(상한 zoneMax), day·dayContact·dayPower=경기별 타선 기복(표준편차 1당 수비 범위·컨택·파워), clutch=막판 접전에서 타선에 더하는 기복, starterByRot=선발 순번별 투구 수 가감, starterPitches=리그 선발 투구 수. 2026-12-22 조정(추정).","contact":{"knee":62,"keep":0.68,"top":92,"keepTop":1.35,"max":104,"low":62,"keepLow":0.25},"power":{"knee":78,"keep":0.74,"top":94,"keepTop":0.8,"max":128,"low":60,"keepLow":0.5},"stuff":{"knee":92,"keep":0,"low":0,"keepLow":1,"from":64,"gain":0.62,"gainMax":11,"taper":0.04},"foul":0.6,"sd":1.066,"sdGain":0.0022,"range":0.909,"day":0.16,"dayContact":12,"dayPower":12,"clutch":2.7,"aroundFrom":85,"around":0.0047,"zoneFrom":80,"zone":0.003,"zoneMax":0.035,"starterPitches":92,"starterByRot":[-1,4,-17,1,-30]},"absence":{"_note":"리그 선수의 부상·2군 공백. batShare·pitShare=시즌에 한 번 빠지는 비율, min~max=결장 경기 수. 실제 규정타석 52명·규정이닝 20명(2015~2026 평균)에 맞춘 추정값.","batShare":0.6,"pitShare":0.68,"closerShare":0.35,"rotShare":[0.3,0.5,0.65,0.9,1],"rotLen":[0.6,0.9,1.1,1.3,1.7],"min":15,"max":75},"rank":{"_note":"순위표 재현용: restSpread=상위 타선 휴식 확률의 선수별 차이(0~7배), highContact=컨택 66 초과분의 단타 기울기, sluggerSingles=파워 75 초과분의 단타 감소, start*=선발 이닝(아웃 수).","restSpread":0.022,"highContact":0.0014,"sluggerSingles":0.0008,"walkoff":0.45,"startBase":17.5,"startPer":0.16,"startStamina":0.1,"startMax":25,"startByRot":[2.7,1.2,0.7,0,-2]},"leaguePitches":{"_note":"리그 선수 구종 수(구위가 높을수록 많게, 추정)","base":["ff","sl"],"extra":["ch","cu","fc","fs","ft","fk","si"],"per":20},"live":{"_note":"직접 플레이 화면. slow=본게임 SLOW(체감 비행 시간 배수), grace=공이 도착한 뒤 스윙을 받아 주는 여유(초). 엔진 판정은 slow로 나눈 시간차로 한다.","slow":1.4,"grace":0.25}},"adapter":{"_note":"어댑터 공통 상수. 팀 전력은 리그 평균 대비 비율로 sim.pivot에 맞춘다. moment는 엔진 연결 전 플레이 이벤트 결과 가중치: base + per × (능력치 − 50), 최소 minWeight (추정).","defaultSpeed":50,"lineup":9,"rotation":5,"bullpen":6,"starterWeight":0.65,"moment":{"minWeight":0.5,"defaultWeight":1,"outcomes":{"hr":{"base":4,"stat":"power","per":0.15},"hit":{"base":22,"stat":"contact","per":0.3},"walk":{"base":9,"stat":"contact","per":0.05},"out":{"base":57,"stat":"contact","per":-0.3},"gidp":{"base":8,"stat":"speed","per":-0.1},"escape":{"base":45,"stat":"stuff","per":0.4},"one_run":{"base":25,"stat":"control","per":0},"run":{"base":22,"stat":"control","per":-0.3},"grand_slam":{"base":4,"stat":"stuff","per":-0.08},"save":{"base":75,"stat":"stuff","per":0.4},"blown":{"base":25,"stat":"stuff","per":-0.4}}}},"pitches":{"_note":"구종: dv=직구 대비 구속 차(km/h), brk=변화구 여부, w=시작 구종 뽑기 가중치. 시작 2~4개, 최대 6개(추정)","list":[{"id":"ff","label":"포심","dv":0,"brk":false,"w":0},{"id":"ft","label":"투심","dv":-3,"brk":false,"w":3},{"id":"si","label":"싱커","dv":-4,"brk":false,"w":2},{"id":"fc","label":"커터","dv":-6,"brk":true,"w":3},{"id":"sl","label":"슬라이더","dv":-12,"brk":true,"w":6},{"id":"cu","label":"커브","dv":-22,"brk":true,"w":5},{"id":"ch","label":"체인지업","dv":-14,"brk":true,"w":5},{"id":"fs","label":"스플리터","dv":-10,"brk":true,"w":3},{"id":"fk","label":"포크","dv":-12,"brk":true,"w":3},{"id":"kn","label":"너클볼","dv":-38,"brk":true,"w":0.3},{"id":"sw","label":"스위퍼","dv":-20,"brk":true,"w":0},{"id":"kc","label":"너클커브","dv":-28,"brk":true,"w":0},{"id":"cc","label":"서클체인지","dv":-22,"brk":true,"w":0},{"id":"sv","label":"슬러브","dv":-23,"brk":true,"w":0},{"id":"pm","label":"팜볼","dv":-36,"brk":true,"w":0},{"id":"sc","label":"스크루볼","dv":-26,"brk":true,"w":0},{"id":"sh","label":"슈트","dv":-7,"brk":false,"w":0},{"id":"gy","label":"자이로볼","dv":-15,"brk":true,"w":0},{"id":"vs","label":"종슬라이더","dv":-16,"brk":true,"w":0},{"id":"ki","label":"킥체인지업","dv":-22,"brk":true,"w":0},{"id":"fr","label":"프리즈비 슬라이더","dv":-7,"brk":true,"w":0},{"id":"up","label":"업슛","dv":-4,"brk":false,"w":0},{"id":"cs","label":"CS싱커","dv":-3,"brk":false,"w":0},{"id":"ct","label":"CS슬라이더","dv":-16,"brk":true,"w":0},{"id":"yp","label":"YP체인지업","dv":-15,"brk":true,"w":0},{"id":"mt","label":"MS투심","dv":0,"brk":false,"w":0},{"id":"mw","label":"MS스위퍼","dv":-16,"brk":true,"w":0}],"countWeights":[0,0,4,4,2],"max":6,"lvMin":40,"lvMax":65,"lvCap":99,"stuffPerLv":0.3,"firstShare":2.6}},"league":{"schema":"sig-manager-league","version":1,"season":2026,"clubs":[{"id":"c01","name":"LG 트윈스","short":"LG","color":"#c30452","park":{"name":"잠실야구장","dims":{"lf":100,"lcf":120.0,"cf":125.0,"rcf":120.0,"rf":100.0},"wall":2.7,"roof":false},"pid":"jamsil"},{"id":"c02","name":"두산 베어스","short":"두산","color":"#131230","park":{"name":"잠실야구장","dims":{"lf":100,"lcf":120.0,"cf":125.0,"rcf":120.0,"rf":100.0},"wall":2.7,"roof":false},"pid":"jamsil"},{"id":"c03","name":"삼성 라이온즈","short":"삼성","color":"#074ca1","park":{"name":"대구삼성라이온즈파크","dims":{"lf":99.5,"lcf":116.9,"cf":122.5,"rcf":116.9,"rf":99.5},"wall":3.2,"roof":false},"pid":"daegu"},{"id":"c04","name":"KIA 타이거즈","short":"KIA","color":"#ea0029","park":{"name":"광주-기아 챔피언스필드","dims":{"lf":99,"lcf":115.0,"cf":121.0,"rcf":115.0,"rf":99.0},"wall":3,"roof":false},"pid":"gwangju"},{"id":"c05","name":"키움 히어로즈","short":"키움","color":"#820024","park":{"name":"고척스카이돔","dims":{"lf":99,"lcf":113.0,"cf":122.0,"rcf":113.0,"rf":99.0},"wall":4,"roof":true},"pid":"gocheok"},{"id":"c06","name":"한화 이글스","short":"한화","color":"#fc4e00","park":{"name":"대전 한화생명볼파크","dims":{"lf":99,"lcf":115.0,"cf":122.0,"rcf":112.0,"rf":95.0},"wall":8,"roof":false},"pid":"daejeon"},{"id":"c07","name":"롯데 자이언츠","short":"롯데","color":"#041e42","park":{"name":"사직야구장","dims":{"lf":95.8,"lcf":113.0,"cf":120.5,"rcf":113.0,"rf":95.8},"wall":4.8,"roof":false},"pid":"sajik"},{"id":"c08","name":"SSG 랜더스","short":"SSG","color":"#ce0e2d","park":{"name":"인천SSG랜더스필드","dims":{"lf":95,"lcf":115.0,"cf":120.0,"rcf":115.0,"rf":95.0},"wall":2.8,"roof":false},"pid":"ssg"},{"id":"c09","name":"NC 다이노스","short":"NC","color":"#315288","park":{"name":"창원NC파크","dims":{"lf":101,"lcf":116.0,"cf":122.0,"rcf":116.0,"rf":101.0},"wall":3.3,"roof":false},"pid":"nc"},{"id":"c10","name":"KT 위즈","short":"KT","color":"#231f20","park":{"name":"수원KT위즈파크","dims":{"lf":98,"lcf":115.0,"cf":120.0,"rcf":115.0,"rf":98.0},"wall":4,"roof":false},"pid":"kt"}],"players":[{"id":"r0001","name":"임찬규","club":"c01","isP":true,"hand":"R","age":35,"pos":"P","role":"SP","control":75,"stuff":77,"velo":139,"stamina":85,"ars":["ff","ch","cu","sl"],"rankCardKey":"[\"LG\",\"'26 임찬규\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":78,"tempo":82,"pickoff":63,"mental":72},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k61101-p",2026,"LG"]}},{"id":"r0002","name":"고우석","club":"c01","isP":true,"hand":"R","age":29,"pos":"P","role":"RP","control":88,"stuff":92,"velo":152,"stamina":45,"ars":["ff","fc","cu"],"rankCardKey":"[\"LG\",\"'26 고우석\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":77,"tempo":77,"pickoff":84,"mental":86},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k67119-p",2026,"LG"]}},{"id":"r0003","name":"우강훈","club":"c01","isP":true,"hand":"R","age":25,"pos":"P","role":"RP","control":71,"stuff":73,"velo":149,"stamina":45,"ars":["ff","cu","fk"],"rankCardKey":"[\"LG\",\"'26 우강훈\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":76,"tempo":76,"pickoff":75,"mental":80},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51526-p",2026,"LG"]}},{"id":"r0004","name":"이우찬","club":"c01","isP":true,"hand":"L","age":35,"pos":"P","role":"RP","control":80,"stuff":83,"velo":145,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"LG\",\"'26 이우찬\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":71,"tempo":66,"pickoff":87,"mental":77},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k61145-p",2026,"LG"]}},{"id":"r0005","name":"손주영","club":"c01","isP":true,"hand":"L","age":29,"pos":"P","role":"RP","control":80,"stuff":83,"velo":147,"stamina":45,"ars":["ff","fc","cu"],"rankCardKey":"[\"LG\",\"'26 손주영\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":83,"tempo":81,"pickoff":85,"mental":89},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k67143-p",2026,"LG"]}},{"id":"r0006","name":"톨허스트","club":"c01","isP":true,"hand":"R","age":28,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2025,"pos":"P","role":"SP","control":76,"stuff":78,"velo":148,"stamina":85,"ars":["ff","fc","cu","fk"],"rankCardKey":"[\"LG\",\"'26 톨허스트\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":80,"tempo":86,"pickoff":78,"mental":71},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55130-p",2026,"LG"]}},{"id":"r0007","name":"김강률","club":"c01","isP":true,"hand":"R","age":39,"pos":"P","role":"RP","control":62,"stuff":62,"velo":146,"stamina":50,"ars":["ff","sl","cu"],"rankCardKey":"[\"LG\",\"'26 김강률\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":74,"tempo":75,"pickoff":71,"mental":61},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k77263-p",2026,"LG"]}},{"id":"r0008","name":"김진수","club":"c01","isP":true,"hand":"R","age":29,"pos":"P","role":"RP","control":77,"stuff":80,"velo":142,"stamina":45,"ars":["ff","fk","cu"],"rankCardKey":"[\"LG\",\"'26 김진수\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":65,"tempo":81,"pickoff":88,"mental":85},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51154-p",2026,"LG"]}},{"id":"r0009","name":"김윤식","club":"c01","isP":true,"hand":"L","age":27,"pos":"P","role":"RP","control":67,"stuff":69,"velo":142,"stamina":45,"ars":["ff","sl","ch"],"rankCardKey":"[\"LG\",\"'26 김윤식\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":69,"tempo":71,"pickoff":75,"mental":65},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k50157-p",2026,"LG"]}},{"id":"r0010","name":"장현식","club":"c01","isP":true,"hand":"R","age":32,"pos":"P","role":"SP","control":77,"stuff":79,"velo":145,"stamina":85,"ars":["ff","sl","fk","cu"],"rankCardKey":"[\"LG\",\"'26 장현식\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":69,"tempo":82,"pickoff":82,"mental":74},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k63950-p",2026,"LG"]}},{"id":"r0011","name":"박시원","club":"c01","isP":true,"hand":"R","age":21,"pos":"P","role":"SP","control":78,"stuff":81,"velo":146,"stamina":85,"ars":["ff","sl","cu","fk"],"rankCardKey":"[\"LG\",\"'26 박시원\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":67,"pickoff":65,"mental":73},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55121-p",2026,"LG"]}},{"id":"r0012","name":"카라스코","club":"c01","isP":true,"hand":"R","age":40,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":77,"stuff":79,"velo":144,"stamina":85,"ars":["ft","fc","sl","ch"],"rankCardKey":"[\"LG\",\"'26 카라스코\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":77,"tempo":58,"pickoff":67,"mental":79},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56103-p",2026,"LG"]}},{"id":"r0013","name":"김영우","club":"c01","isP":true,"hand":"R","age":22,"pos":"P","role":"RP","control":76,"stuff":79,"velo":149,"stamina":45,"ars":["ff","sl","cu"],"rankCardKey":"[\"LG\",\"'26 김영우\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":81,"tempo":78,"pickoff":75,"mental":81},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55167-p",2026,"LG"]}},{"id":"r0014","name":"케네디","club":"c01","isP":true,"hand":"L","age":33,"foreignCategory":"asia","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"RP","control":78,"stuff":81,"velo":142,"stamina":45,"ars":["ff","ch"],"rankCardKey":"[\"LG\",\"'26 케네디\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":74,"tempo":63,"pickoff":86,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56168-p",2026,"LG"]}},{"id":"r0015","name":"박동원","club":"c01","isP":false,"hand":"R","age":37,"positions":["C"],"fieldGames":{"C":{"games":127,"outs":2747,"source":"kbo"}},"positionSources":{"C":"2026 수비 출전 기록"},"pos":"C","contact":44,"power":57,"speed":43,"rankCardKey":"[\"LG\",\"'26 박동원\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":61,"fieldReaction":75,"catching":87,"throwPower":71,"fieldRange":52},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k79365-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":43},"openingClub":"c02"},{"id":"r0016","name":"김민수","club":"c01","isP":false,"hand":"R","age":36,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2021,2023,2024"},"pos":"C","contact":55,"power":50,"speed":43,"rankCardKey":"[\"LG\",\"'26 김민수(타)\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":57,"fieldReaction":72,"catching":83,"throwPower":80,"fieldRange":58},"source":{"acceleration":"position-prior","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"}}},{"id":"r0017","name":"이주헌","club":"c01","isP":false,"hand":"R","age":24,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2024"},"pos":"C","contact":55,"power":50,"speed":42,"rankCardKey":"[\"LG\",\"'26 이주헌\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":54,"fieldReaction":64,"catching":77,"throwPower":77,"fieldRange":57},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52154-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":42}},{"id":"r0018","name":"오지환","club":"c01","isP":false,"hand":"L","age":37,"positions":["SS"],"fieldGames":{"SS":{"games":123,"outs":2813,"source":"kbo"}},"positionSources":{"SS":"2026 수비 출전 기록"},"pos":"SS","contact":49,"power":58,"speed":69,"rankCardKey":"[\"LG\",\"'26 오지환\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":87,"fieldReaction":91,"catching":95,"throwPower":88,"fieldRange":92},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k79109-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":69}},{"id":"r0019","name":"손용준","club":"c01","isP":false,"hand":"R","age":27,"positions":["2B","3B"],"fieldGames":{},"positionSources":{"2B":"기존 주포지션","3B":"과거 확인 카드/포지션 2025"},"pos":"2B","contact":55,"power":50,"speed":65,"rankCardKey":"[\"LG\",\"'26 손용준\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":67,"fieldReaction":67,"catching":72,"throwPower":71,"fieldRange":68},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k54156-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":65}},{"id":"r0020","name":"문보경","club":"c01","isP":false,"hand":"L","age":27,"positions":["3B","1B"],"fieldGames":{},"positionSources":{"3B":"과거 확인 카드/포지션 2022,2024","1B":"과거 확인 카드/포지션 2021"},"pos":"3B","contact":55,"power":54,"speed":54,"rankCardKey":"[\"LG\",\"'26 문보경\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":67,"fieldReaction":76,"catching":74,"throwPower":84,"fieldRange":71},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k69102-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":54}},{"id":"r0021","name":"오스틴","club":"c01","isP":false,"hand":"R","age":34,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2023,"positions":["1B"],"fieldGames":{},"positionSources":{"1B":"과거 확인 카드/포지션 2024,2026"},"pos":"1B","contact":78,"power":91,"speed":42,"rankCardKey":"[\"LG\",\"'26 오스틴\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":68,"fieldReaction":74,"catching":89,"throwPower":64,"fieldRange":61},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k53123-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":42}},{"id":"r0022","name":"신민재","club":"c01","isP":false,"hand":"L","age":31,"positions":["2B"],"fieldGames":{"2B":{"games":136,"outs":3056,"source":"kbo"}},"positionSources":{"2B":"2026 수비 출전 기록"},"pos":"2B","contact":53,"power":37,"speed":57,"rankCardKey":"[\"LG\",\"'26 신민재\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":95,"fieldReaction":79,"catching":76,"throwPower":63,"fieldRange":83},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k65207-b",2026,"LG"]},"runningModel":{"floor":80,"bonus":0.0139,"attempt":1.008,"baseSpeed":57}},{"id":"r0023","name":"천성호","club":"c01","isP":false,"hand":"L","age":30,"positions":["3B","2B"],"fieldGames":{},"positionSources":{"3B":"기존 주포지션","2B":"과거 확인 카드/포지션 2021,2024"},"pos":"3B","contact":62,"power":42,"speed":40,"rankCardKey":"[\"LG\",\"'26 천성호\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":78,"fieldReaction":77,"catching":67,"throwPower":76,"fieldRange":70},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k50054-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":40}},{"id":"r0024","name":"문정빈","club":"c01","isP":false,"hand":"R","age":24,"positions":["1B"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션"},"pos":"1B","contact":60,"power":74,"speed":46,"rankCardKey":"[\"LG\",\"'26 문정빈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":69,"fieldReaction":70,"catching":83,"throwPower":56,"fieldRange":60},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52121-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":46}},{"id":"r0025","name":"구본혁","club":"c01","isP":false,"hand":"R","age":30,"positions":["3B","2B","SS"],"fieldGames":{"3B":{"outs":1159,"source":"utility-report"},"SS":{"outs":846,"source":"utility-report"},"2B":{"outs":624,"source":"utility-report"}},"positionSources":{"3B":"2026 수비 출전 기록","SS":"2026 수비 출전 기록","2B":"2026 수비 출전 기록"},"pos":"3B","contact":60,"power":37,"speed":45,"rankCardKey":"[\"LG\",\"'26 구본혁\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":72,"fieldReaction":85,"catching":83,"throwPower":79,"fieldRange":81},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k69100-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0.0119,"attempt":0.973,"baseSpeed":45}},{"id":"r0026","name":"이영빈","club":"c01","isP":false,"hand":"L","age":25,"positions":["1B","2B","SS"],"fieldGames":{},"positionSources":{"1B":"과거 확인 카드/포지션 2024","SS":"과거 확인 카드/포지션 2021","2B":"과거 확인 카드/포지션 2022"},"pos":"1B","contact":55,"power":50,"speed":42,"rankCardKey":"[\"LG\",\"'26 이영빈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":70,"fieldReaction":83,"catching":70,"throwPower":76,"fieldRange":80},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k51100-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":42}},{"id":"r0027","name":"박해민","club":"c01","isP":false,"hand":"L","age":37,"positions":["CF"],"fieldGames":{"CF":{"games":144,"outs":3483,"source":"kbo"}},"positionSources":{"CF":"2026 수비 출전 기록"},"pos":"CF","contact":65,"power":44,"speed":70,"rankCardKey":"[\"LG\",\"'26 박해민\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":99,"fieldReaction":91,"catching":87,"throwPower":83,"fieldRange":99},"source":{"acceleration":"existing-rating","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k62415-b",2026,"LG"]},"runningModel":{"floor":94,"bonus":-0.0051,"attempt":1.218,"baseSpeed":70}},{"id":"r0028","name":"최원영","club":"c01","isP":false,"hand":"R","age":24,"positions":["CF"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2024"},"pos":"CF","contact":55,"power":50,"speed":64,"rankCardKey":"[\"LG\",\"'26 최원영\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":98,"fieldReaction":72,"catching":67,"throwPower":77,"fieldRange":87},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k52103-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0.0009,"attempt":1,"baseSpeed":64}},{"id":"r0029","name":"홍창기","club":"c01","isP":false,"hand":"L","age":34,"positions":["RF"],"fieldGames":{"RF":{"games":120,"outs":2801,"source":"kbo"}},"positionSources":{"RF":"2026 수비 출전 기록"},"pos":"RF","contact":49,"power":37,"speed":47,"rankCardKey":"[\"LG\",\"'26 홍창기\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":73,"fieldReaction":76,"catching":77,"throwPower":82,"fieldRange":76},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k66108-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":47},"openingClub":"c04"},{"id":"r0030","name":"이재원","club":"c01","isP":false,"hand":"R","age":28,"positions":["RF"],"fieldGames":{},"positionSources":{"RF":"과거 확인 카드/포지션 2021,2022,2023"},"pos":"RF","contact":51,"power":63,"speed":61,"rankCardKey":"[\"LG\",\"'26 이재원\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":74,"fieldReaction":67,"catching":60,"throwPower":87,"fieldRange":75},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k68106-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":61}},{"id":"r0031","name":"송찬의","club":"c01","isP":false,"hand":"R","age":28,"positions":["LF","2B"],"fieldGames":{},"positionSources":{"LF":"기존 주포지션","2B":"과거 확인 카드/포지션 2022,2024"},"pos":"LF","contact":60,"power":63,"speed":51,"rankCardKey":"[\"LG\",\"'26 송찬의\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":70,"fieldReaction":63,"catching":64,"throwPower":76,"fieldRange":71},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k68110-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":51}},{"id":"r0032","name":"문성주","club":"c01","isP":false,"hand":"L","age":30,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2021,2024"},"pos":"LF","contact":62,"power":41,"speed":48,"rankCardKey":"[\"LG\",\"'26 문성주\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":78,"fieldReaction":68,"catching":59,"throwPower":63,"fieldRange":68},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k68119-b",2026,"LG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":48}},{"id":"r0033","name":"웰스","club":"c01","isP":true,"hand":"L","age":30,"foreignCategory":"asia","foreignStatus":"priorRelease","foreignStartYear":2026,"pos":"P","role":"SP","control":76,"stuff":79,"velo":143,"stamina":85,"ars":["ff","ch","cu","sl"],"rankCardKey":"[\"LG\",\"'26 웰스\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":76,"tempo":76,"pickoff":84,"mental":72},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55348-p",2026,"LG"]}},{"id":"r0034","name":"송승기","club":"c01","isP":true,"hand":"L","age":25,"pos":"P","role":"SP","control":70,"stuff":72,"velo":142,"stamina":85,"ars":["ff","sl","ch","cu"],"rankCardKey":"[\"LG\",\"'26 송승기\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":79,"tempo":80,"pickoff":77,"mental":72},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51111-p",2026,"LG"]}},{"id":"r0035","name":"김진성","club":"c01","isP":true,"hand":"R","age":42,"pos":"P","role":"RP","control":73,"stuff":75,"velo":140,"stamina":45,"ars":["fk","ff","sl"],"rankCardKey":"[\"LG\",\"'26 김진성\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":63,"tempo":71,"pickoff":60,"mental":75},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k75867-p",2026,"LG"]}},{"id":"r0036","name":"함덕주","club":"c01","isP":true,"hand":"L","age":32,"pos":"P","role":"RP","control":67,"stuff":69,"velo":140,"stamina":45,"ars":["ff","ch","sl"],"rankCardKey":"[\"LG\",\"'26 함덕주\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":79,"tempo":65,"pickoff":80,"mental":69},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k63248-p",2026,"LG"]},"openingClub":"c05"},{"id":"r0037","name":"치리노스","club":"c01","isP":true,"hand":"R","age":34,"foreignCategory":"ordinary","foreignStatus":"priorRelease","foreignStartYear":2025,"pos":"P","role":"SP","control":65,"stuff":66,"velo":146,"stamina":85,"ars":["ft","fk","sw","ff"],"rankCardKey":"[\"LG\",\"'26 치리노스\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":67,"tempo":70,"pickoff":68,"mental":62},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55146-p",2026,"LG"]}},{"id":"r0038","name":"이정용","club":"c01","isP":true,"hand":"R","age":31,"pos":"P","role":"SP","control":62,"stuff":63,"velo":141,"stamina":85,"ars":["ff","fk","sl","cu"],"rankCardKey":"[\"LG\",\"'26 이정용\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":65,"tempo":69,"pickoff":67,"mental":70},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k69134-p",2026,"LG"]}},{"id":"r0039","name":"박치국","club":"c02","isP":true,"hand":"R","age":29,"pos":"P","role":"RP","control":70,"stuff":73,"velo":144,"stamina":45,"ars":["ff","cu","ft"],"rankCardKey":"[\"두산\",\"'26 박치국\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":86,"tempo":62,"pickoff":66,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k67266-p",2026,"두산"]}},{"id":"r0040","name":"타카다","club":"c02","isP":true,"hand":"L","age":25,"foreignCategory":"asia","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"RP","control":80,"stuff":83,"velo":143,"stamina":45,"ars":["ff","sl","ft"],"rankCardKey":"[\"두산\",\"'26 타카다\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":78,"tempo":73,"pickoff":73,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56212-p",2026,"두산"]}},{"id":"r0041","name":"김정우","club":"c02","isP":true,"hand":"R","age":28,"pos":"P","role":"RP","control":84,"stuff":88,"velo":144,"stamina":45,"ars":["ff","sl","ch"],"rankCardKey":"[\"두산\",\"'26 김정우\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":70,"tempo":69,"pickoff":66,"mental":89},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k68830-p",2026,"두산"]}},{"id":"r0042","name":"김영현","club":"c02","isP":true,"hand":"R","age":25,"pos":"P","role":"RP","control":62,"stuff":62,"velo":146,"stamina":50,"ars":["sl","ff"],"rankCardKey":"[\"두산\",\"'26 김영현\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":67,"tempo":68,"pickoff":62,"mental":59},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51097-p",2026,"두산"]}},{"id":"r0043","name":"최승용","club":"c02","isP":true,"hand":"L","age":26,"pos":"P","role":"SP","control":66,"stuff":67,"velo":142,"stamina":85,"ars":["ff","cu","sl","fc"],"rankCardKey":"[\"두산\",\"'26 최승용\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":73,"tempo":87,"pickoff":71,"mental":68},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51264-p",2026,"두산"]}},{"id":"r0044","name":"이병헌","club":"c02","isP":true,"hand":"L","age":24,"pos":"P","role":"RP","control":70,"stuff":72,"velo":146,"stamina":45,"ars":["ff","sl","ft"],"rankCardKey":"[\"두산\",\"'26 이병헌\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":82,"tempo":70,"pickoff":69,"mental":67},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k52204-p",2026,"두산"]}},{"id":"r0045","name":"잭로그","club":"c02","isP":true,"hand":"L","age":31,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2025,"pos":"P","role":"SP","control":76,"stuff":78,"velo":142,"stamina":85,"ars":["ff","sw","fc","ft"],"rankCardKey":"[\"두산\",\"'26 잭로그\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":76,"tempo":78,"pickoff":78,"mental":73},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55239-p",2026,"두산"]}},{"id":"r0046","name":"이용찬","club":"c02","isP":true,"hand":"R","age":38,"pos":"P","role":"RP","control":76,"stuff":79,"velo":143,"stamina":45,"ars":["fk","ff","cu"],"rankCardKey":"[\"두산\",\"'26 이용찬\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":78,"pickoff":80,"mental":70},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k77211-p",2026,"두산"]}},{"id":"r0047","name":"곽빈","club":"c02","isP":true,"hand":"R","age":28,"pos":"P","role":"SP","control":85,"stuff":88,"velo":151,"stamina":85,"ars":["ff","fc","sl","ch"],"rankCardKey":"[\"두산\",\"'26 곽빈\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":85,"tempo":79,"pickoff":81,"mental":88},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k68220-p",2026,"두산"]}},{"id":"r0048","name":"벤자민","club":"c02","isP":true,"hand":"L","age":34,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":84,"stuff":88,"velo":143,"stamina":85,"ars":["fc","ff","sw","ft"],"rankCardKey":"[\"두산\",\"'26 벤자민\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":85,"tempo":78,"pickoff":71,"mental":81},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k52043-p",2026,"두산"]}},{"id":"r0049","name":"이영하","club":"c02","isP":true,"hand":"R","age":30,"pos":"P","role":"RP","control":80,"stuff":84,"velo":149,"stamina":45,"ars":["ff","sl","cu"],"rankCardKey":"[\"두산\",\"'26 이영하\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":66,"tempo":78,"pickoff":75,"mental":94},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k66291-p",2026,"두산"]}},{"id":"r0050","name":"김택연","club":"c02","isP":true,"hand":"R","age":22,"pos":"P","role":"RP","control":83,"stuff":87,"velo":149,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"두산\",\"'26 김택연\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":84,"tempo":70,"pickoff":72,"mental":83},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k54263-p",2026,"두산"]}},{"id":"r0051","name":"윤태호","club":"c02","isP":true,"hand":"R","age":24,"pos":"P","role":"RP","control":78,"stuff":81,"velo":145,"stamina":45,"ars":["ff","sl","cu"],"rankCardKey":"[\"두산\",\"'26 윤태호\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":69,"tempo":78,"pickoff":62,"mental":78},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k52202-p",2026,"두산"]}},{"id":"r0052","name":"최민석","club":"c02","isP":true,"hand":"R","age":21,"pos":"P","role":"SP","control":80,"stuff":84,"velo":142,"stamina":85,"ars":["mt","fc","mw","fk"],"rankCardKey":"[\"두산\",\"'26 최민석\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":87,"tempo":72,"pickoff":73,"mental":84},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55268-p",2026,"두산"]}},{"id":"r0053","name":"김한중","club":"c02","isP":true,"hand":"R","age":23,"pos":"P","role":"RP","control":62,"stuff":62,"velo":148,"stamina":50,"ars":["ff","sl","fk"],"rankCardKey":"[\"두산\",\"'26 김한중\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":66,"tempo":64,"pickoff":69,"mental":69},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55221-p",2026,"두산"]}},{"id":"r0054","name":"김기연","club":"c02","isP":false,"hand":"R","age":30,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2022,2024,2025"},"pos":"C","contact":51,"power":41,"speed":38,"rankCardKey":"[\"두산\",\"'26 김기연\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":48,"fieldReaction":69,"catching":75,"throwPower":77,"fieldRange":49},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k66112-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":38},"openingClub":"c10"},{"id":"r0055","name":"양의지","club":"c02","isP":false,"hand":"R","age":40,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2022,2023,2024,2025"},"pos":"C","contact":51,"power":69,"speed":33,"rankCardKey":"[\"두산\",\"'26 양의지\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":57,"fieldReaction":76,"catching":95,"throwPower":94,"fieldRange":59},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"position-prior"},"seasonRef":["k76232-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":33}},{"id":"r0056","name":"윤준호","club":"c02","isP":false,"hand":"R","age":27,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2024"},"pos":"C","contact":37,"power":44,"speed":44,"rankCardKey":"[\"두산\",\"'26 윤준호\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":53,"fieldReaction":82,"catching":77,"throwPower":88,"fieldRange":56},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k53296-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":44}},{"id":"r0057","name":"류현준","club":"c02","isP":false,"hand":"R","age":22,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2024,2025"},"pos":"C","contact":58,"power":50,"speed":38,"rankCardKey":"[\"두산\",\"'26 류현준\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":58,"fieldReaction":66,"catching":84,"throwPower":81,"fieldRange":52},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k54219-b",2026,"두산"]}},{"id":"r0058","name":"이유찬","club":"c02","isP":false,"hand":"R","age":29,"positions":["1B","3B","2B","SS"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션","SS":"과거 확인 카드/포지션 2022,2025","2B":"과거 확인 카드/포지션 2023","3B":"과거 확인 카드/포지션 2024"},"pos":"1B","contact":58,"power":50,"speed":44,"rankCardKey":"[\"두산\",\"'26 이유찬\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":77,"fieldReaction":82,"catching":91,"throwPower":76,"fieldRange":87},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k67207-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":44}},{"id":"r0059","name":"강승호","club":"c02","isP":false,"hand":"R","age":33,"positions":["1B","2B"],"fieldGames":{},"positionSources":{"1B":"과거 확인 카드/포지션 2025","2B":"과거 확인 카드/포지션 2021,2022,2023,2024"},"pos":"1B","contact":60,"power":53,"speed":31,"rankCardKey":"[\"두산\",\"'26 강승호\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":59,"fieldReaction":73,"catching":68,"throwPower":63,"fieldRange":61},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k63123-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0.0229,"attempt":0.993,"baseSpeed":31}},{"id":"r0060","name":"세베리노","club":"c02","isP":false,"hand":"S","age":28,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"positions":["1B"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션"},"pos":"1B","contact":62,"power":62,"speed":43,"rankCardKey":"[\"두산\",\"'26 세베리노\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":63,"fieldReaction":74,"catching":83,"throwPower":67,"fieldRange":54},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k56236-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":43}},{"id":"r0061","name":"박지훈","club":"c02","isP":false,"hand":"R","age":27,"positions":["3B","1B","2B","SS","LF","RF"],"fieldGames":{"3B":{"outs":877,"source":"utility-report"},"1B":{"outs":654,"source":"utility-report"},"SS":{"outs":157,"source":"utility-report"},"RF":{"outs":117,"source":"utility-report"},"LF":{"outs":81,"source":"utility-report"}},"positionSources":{"3B":"2026 수비 출전 기록","2B":"과거 확인 카드/포지션 2021","1B":"2026 수비 출전 기록","SS":"2026 수비 출전 기록","RF":"2026 수비 출전 기록","LF":"2026 수비 출전 기록"},"pos":"3B","contact":58,"power":41,"speed":40,"rankCardKey":"[\"두산\",\"'26 박지훈(타)\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":75,"fieldReaction":91,"catching":72,"throwPower":87,"fieldRange":71},"source":{"acceleration":"position-prior","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"}},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":40}},{"id":"r0062","name":"양석환","club":"c02","isP":false,"hand":"R","age":36,"positions":["3B","1B"],"fieldGames":{},"positionSources":{"3B":"기존 주포지션","1B":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"3B","contact":58,"power":50,"speed":47,"rankCardKey":"[\"두산\",\"'26 양석환\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":76,"fieldReaction":73,"catching":71,"throwPower":68,"fieldRange":70},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k64153-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":47}},{"id":"r0063","name":"오명진","club":"c02","isP":false,"hand":"L","age":26,"positions":["2B","SS"],"fieldGames":{},"positionSources":{"2B":"과거 확인 카드/포지션 2024,2025","SS":"과거 확인 카드/포지션 2021"},"pos":"2B","contact":51,"power":45,"speed":54,"rankCardKey":"[\"두산\",\"'26 오명진\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":78,"fieldReaction":86,"catching":70,"throwPower":75,"fieldRange":77},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k50208-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":54}},{"id":"r0064","name":"안재석","club":"c02","isP":false,"hand":"L","age":25,"positions":["3B","2B","SS"],"fieldGames":{},"positionSources":{"3B":"기존 주포지션","2B":"과거 확인 카드/포지션 2021","SS":"과거 확인 카드/포지션 2022,2023,2025"},"pos":"3B","contact":60,"power":55,"speed":45,"rankCardKey":"[\"두산\",\"'26 안재석\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":72,"fieldReaction":88,"catching":79,"throwPower":81,"fieldRange":69},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k51203-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":45}},{"id":"r0065","name":"박찬호","club":"c02","isP":false,"hand":"R","age":32,"positions":["SS"],"fieldGames":{"SS":{"games":141,"outs":3538,"source":"kbo"}},"positionSources":{"SS":"2026 수비 출전 기록"},"pos":"SS","contact":62,"power":44,"speed":74,"rankCardKey":"[\"두산\",\"'26 박찬호\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":89,"fieldReaction":95,"catching":92,"throwPower":88,"fieldRange":99},"source":{"acceleration":"existing-rating","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k64646-b",2026,"두산"]},"runningModel":{"floor":91,"bonus":0.011,"attempt":1.156,"baseSpeed":74}},{"id":"r0066","name":"류승민","club":"c02","isP":false,"hand":"L","age":23,"positions":["RF"],"fieldGames":{},"positionSources":{"RF":"과거 확인 카드/포지션 2023,2024"},"pos":"RF","contact":46,"power":41,"speed":63,"rankCardKey":"[\"두산\",\"'26 류승민\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":75,"fieldReaction":72,"catching":67,"throwPower":79,"fieldRange":75},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k53404-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":63}},{"id":"r0067","name":"김민석","club":"c02","isP":false,"hand":"L","age":23,"positions":["LF"],"fieldGames":{"LF":{"games":119,"outs":2635,"source":"kbo"}},"positionSources":{"LF":"2026 수비 출전 기록"},"pos":"LF","contact":72,"power":44,"speed":59,"rankCardKey":"[\"두산\",\"'26 김민석\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":71,"fieldReaction":84,"catching":77,"throwPower":84,"fieldRange":72},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k53554-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":59}},{"id":"r0068","name":"손아섭","club":"c02","isP":false,"hand":"L","age":39,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2021,2022,2025"},"pos":"LF","contact":58,"power":50,"speed":54,"rankCardKey":"[\"두산\",\"'26 손아섭\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":75,"fieldReaction":67,"catching":72,"throwPower":70,"fieldRange":77},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k77532-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":54}},{"id":"r0069","name":"정수빈","club":"c02","isP":false,"hand":"L","age":37,"positions":["CF"],"fieldGames":{"CF":{"games":140,"outs":3366,"source":"kbo"}},"positionSources":{"CF":"2026 수비 출전 기록"},"pos":"CF","contact":53,"power":47,"speed":72,"rankCardKey":"[\"두산\",\"'26 정수빈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":99,"fieldReaction":78,"catching":88,"throwPower":78,"fieldRange":97},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k79231-b",2026,"두산"]},"runningModel":{"floor":85,"bonus":0.0044,"attempt":1.064,"baseSpeed":72}},{"id":"r0070","name":"김대한","club":"c02","isP":false,"hand":"R","age":27,"positions":["CF"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2022,2023,2024,2025"},"pos":"CF","contact":58,"power":50,"speed":67,"rankCardKey":"[\"두산\",\"'26 김대한\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":75,"fieldReaction":80,"catching":61,"throwPower":74,"fieldRange":78},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k69238-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":67}},{"id":"r0071","name":"김인태","club":"c02","isP":false,"hand":"L","age":33,"positions":["CF","LF"],"fieldGames":{},"positionSources":{"CF":"기존 주포지션","LF":"과거 확인 카드/포지션 2021,2022,2023,2024"},"pos":"CF","contact":58,"power":50,"speed":64,"rankCardKey":"[\"두산\",\"'26 김인태\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":70,"fieldReaction":61,"catching":63,"throwPower":84,"fieldRange":68},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k63257-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":64}},{"id":"r0072","name":"조수행","club":"c02","isP":false,"hand":"L","age":34,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"LF","contact":74,"power":37,"speed":55,"rankCardKey":"[\"두산\",\"'26 조수행\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":99,"fieldReaction":71,"catching":80,"throwPower":73,"fieldRange":86},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k66209-b",2026,"두산"]},"runningModel":{"floor":86,"bonus":0.0076,"attempt":1.078,"baseSpeed":55}},{"id":"r0073","name":"박준순","club":"c02","isP":false,"hand":"R","age":21,"positions":["2B","3B"],"fieldGames":{},"positionSources":{"2B":"기존 주포지션","3B":"과거 확인 카드/포지션 2025"},"pos":"2B","contact":67,"power":67,"speed":67,"rankCardKey":"[\"두산\",\"'26 박준순\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":77,"fieldReaction":73,"catching":67,"throwPower":68,"fieldRange":81},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k55252-b",2026,"두산"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":67}},{"id":"r0074","name":"카메론","club":"c02","isP":false,"hand":"R","age":30,"foreignCategory":"ordinary","foreignStatus":"priorRelease","foreignStartYear":2026,"positions":["RF"],"fieldGames":{},"positionSources":{"RF":"기존 주포지션"},"pos":"RF","contact":62,"power":58,"speed":62,"rankCardKey":"[\"두산\",\"'26 카메론\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":78,"fieldReaction":76,"catching":85,"throwPower":81,"fieldRange":85},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k56251-b",2026,"두산"]},"runningModel":{"floor":82,"bonus":0.0245,"attempt":1.028,"baseSpeed":62}},{"id":"r0075","name":"최준호","club":"c02","isP":true,"hand":"R","age":23,"pos":"P","role":"RP","control":75,"stuff":78,"velo":150,"stamina":45,"ars":["ff","sl","fk","cu","fc"],"rankCardKey":"[\"두산\",\"'26 최준호\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":73,"tempo":82,"pickoff":73,"mental":70},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k53259-p",2026,"두산"]}},{"id":"r0076","name":"양재훈","club":"c02","isP":true,"hand":"R","age":24,"pos":"P","role":"RP","control":68,"stuff":70,"velo":145,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"두산\",\"'26 양재훈\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":66,"pickoff":67,"mental":64},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55215-p",2026,"두산"]}},{"id":"r0077","name":"박신지","club":"c02","isP":true,"hand":"R","age":28,"pos":"P","role":"RP","control":66,"stuff":68,"velo":145,"stamina":45,"ars":["ff","sl","ch"],"rankCardKey":"[\"두산\",\"'26 박신지\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":67,"tempo":69,"pickoff":77,"mental":69},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k68249-p",2026,"두산"]}},{"id":"r0078","name":"타무라","club":"c02","isP":true,"hand":"R","age":33,"foreignCategory":"asia","foreignStatus":"priorRelease","foreignStartYear":2026,"pos":"P","role":"RP","control":62,"stuff":63,"velo":145,"stamina":45,"ars":["ff","fk","sl"],"rankCardKey":"[\"두산\",\"'26 타무라\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":61,"tempo":64,"pickoff":71,"mental":58},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56218-p",2026,"두산"]}},{"id":"r0079","name":"이재희","club":"c03","isP":true,"hand":"R","age":26,"pos":"P","role":"RP","control":85,"stuff":88,"velo":144,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"삼성\",\"'26 이재희\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":66,"pickoff":83,"mental":91},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51460-p",2026,"삼성"]}},{"id":"r0080","name":"원태인","club":"c03","isP":true,"hand":"R","age":27,"pos":"P","role":"SP","control":74,"stuff":77,"velo":143,"stamina":85,"ars":["ff","ch","sl","fc"],"rankCardKey":"[\"삼성\",\"'26 원태인\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":76,"pickoff":77,"mental":73},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k69446-p",2026,"삼성"]}},{"id":"r0081","name":"김태훈","club":"c03","isP":true,"hand":"R","age":35,"pos":"P","role":"RP","control":84,"stuff":87,"velo":140,"stamina":45,"ars":["ft","fk","ff"],"rankCardKey":"[\"삼성\",\"'26 김태훈\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":87,"tempo":74,"pickoff":81,"mental":79},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k62360-p",2026,"삼성"]}},{"id":"r0082","name":"이승민","club":"c03","isP":true,"hand":"L","age":27,"pos":"P","role":"RP","control":83,"stuff":86,"velo":140,"stamina":45,"ars":["ff","sl","ch"],"rankCardKey":"[\"삼성\",\"'26 이승민\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":75,"pickoff":79,"mental":79},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k50464-p",2026,"삼성"]}},{"id":"r0083","name":"백정현","club":"c03","isP":true,"hand":"L","age":40,"pos":"P","role":"RP","control":62,"stuff":63,"velo":135,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"삼성\",\"'26 백정현\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":63,"tempo":70,"pickoff":67,"mental":72},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k77446-p",2026,"삼성"]}},{"id":"r0084","name":"임기영","club":"c03","isP":true,"hand":"R","age":34,"pos":"P","role":"RP","control":73,"stuff":76,"velo":135,"stamina":45,"ars":["ff","ch","sl"],"rankCardKey":"[\"삼성\",\"'26 임기영\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":81,"tempo":60,"pickoff":63,"mental":78},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k62754-p",2026,"삼성"]}},{"id":"r0085","name":"양창섭","club":"c03","isP":true,"hand":"R","age":28,"pos":"P","role":"SP","control":72,"stuff":75,"velo":144,"stamina":85,"ars":["ff","sl","ft","ch"],"rankCardKey":"[\"삼성\",\"'26 양창섭\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":82,"tempo":74,"pickoff":78,"mental":77},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k68415-p",2026,"삼성"]}},{"id":"r0086","name":"배찬승","club":"c03","isP":true,"hand":"L","age":21,"pos":"P","role":"RP","control":85,"stuff":88,"velo":149,"stamina":45,"ars":["ff","sl","ft"],"rankCardKey":"[\"삼성\",\"'26 배찬승\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":76,"tempo":76,"pickoff":86,"mental":80},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55455-p",2026,"삼성"]}},{"id":"r0087","name":"이승현","club":"c03","isP":true,"hand":"R","age":36,"pos":"P","role":"RP","control":67,"stuff":68,"velo":143,"stamina":45,"ars":["ff","ch","sl"],"rankCardKey":"[\"삼성\",\"'26 이승현\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":67,"tempo":77,"pickoff":71,"mental":65},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"existing-rating"}}},{"id":"r0088","name":"페덱","club":"c03","isP":true,"hand":"R","age":31,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":81,"stuff":85,"velo":149,"stamina":85,"ars":["fc","cu","ch","ff"],"rankCardKey":"[\"삼성\",\"'26 페덱\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":66,"tempo":81,"pickoff":67,"mental":75},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56459-p",2026,"삼성"]}},{"id":"r0089","name":"장찬희","club":"c03","isP":true,"hand":"R","age":20,"pos":"P","role":"SP","control":75,"stuff":77,"velo":141,"stamina":85,"ars":["ff","fk","sl","ft"],"rankCardKey":"[\"삼성\",\"'26 장찬희\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":79,"tempo":73,"pickoff":85,"mental":77},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56460-p",2026,"삼성"]}},{"id":"r0090","name":"김재윤","club":"c03","isP":true,"hand":"R","age":37,"pos":"P","role":"RP","control":80,"stuff":83,"velo":141,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"삼성\",\"'26 김재윤\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":76,"tempo":63,"pickoff":71,"mental":96},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k65062-p",2026,"삼성"]}},{"id":"r0091","name":"사토시","club":"c03","isP":true,"hand":"R","age":29,"foreignCategory":"asia","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"RP","control":68,"stuff":70,"velo":150,"stamina":45,"ars":["ff","cu","ch"],"rankCardKey":"[\"삼성\",\"'26 사토시\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":60,"tempo":73,"pickoff":67,"mental":67},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56474-p",2026,"삼성"]}},{"id":"r0092","name":"후라도","club":"c03","isP":true,"hand":"R","age":31,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2025,"pos":"P","role":"SP","control":79,"stuff":82,"velo":143,"stamina":85,"ars":["ft","ch","ff","sl"],"rankCardKey":"[\"삼성\",\"'26 후라도\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":70,"tempo":80,"pickoff":79,"mental":78},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k53375-p",2026,"삼성"]}},{"id":"r0093","name":"김도환","club":"c03","isP":false,"hand":"R","age":27,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2021,2023,2024,2025"},"pos":"C","contact":49,"power":46,"speed":36,"rankCardKey":"[\"삼성\",\"'26 김도환\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":57,"fieldReaction":66,"catching":82,"throwPower":82,"fieldRange":56},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k69442-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":36}},{"id":"r0094","name":"장승현","club":"c03","isP":false,"hand":"R","age":33,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"C","contact":60,"power":50,"speed":31,"rankCardKey":"[\"삼성\",\"'26 장승현\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":52,"fieldReaction":80,"catching":78,"throwPower":83,"fieldRange":51},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k63202-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":31}},{"id":"r0095","name":"강민호","club":"c03","isP":false,"hand":"R","age":42,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"C","contact":58,"power":58,"speed":47,"rankCardKey":"[\"삼성\",\"'26 강민호\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":49,"fieldReaction":76,"catching":96,"throwPower":99,"fieldRange":59},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"position-prior"},"seasonRef":["k74540-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":47}},{"id":"r0096","name":"디아즈","club":"c03","isP":false,"hand":"L","age":31,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2024,"positions":["1B"],"fieldGames":{"1B":{"games":141,"outs":3600,"source":"kbo"}},"positionSources":{"1B":"2026 수비 출전 기록"},"pos":"1B","contact":69,"power":71,"speed":33,"rankCardKey":"[\"삼성\",\"'26 디아즈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":61,"fieldReaction":82,"catching":78,"throwPower":76,"fieldRange":60},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k54400-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":33}},{"id":"r0097","name":"류지혁","club":"c03","isP":false,"hand":"L","age":33,"positions":["2B","3B"],"fieldGames":{"2B":{"games":134,"outs":3038,"source":"kbo"}},"positionSources":{"2B":"2026 수비 출전 기록","3B":"과거 확인 카드/포지션 2021,2022,2023"},"pos":"2B","contact":62,"power":44,"speed":72,"rankCardKey":"[\"삼성\",\"'26 류지혁\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":92,"fieldReaction":99,"catching":94,"throwPower":65,"fieldRange":96},"source":{"acceleration":"existing-rating","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k62234-b",2026,"삼성"]},"runningModel":{"floor":90,"bonus":0.0145,"attempt":1.132,"baseSpeed":72}},{"id":"r0098","name":"이해승","club":"c03","isP":false,"hand":"R","age":27,"positions":["SS","3B"],"fieldGames":{},"positionSources":{"SS":"과거 확인 카드/포지션 2022,2025","3B":"과거 확인 카드/포지션 2023"},"pos":"SS","contact":60,"power":50,"speed":68,"rankCardKey":"[\"삼성\",\"'26 이해승\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":66,"fieldReaction":79,"catching":70,"throwPower":67,"fieldRange":69},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k69416-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":68}},{"id":"r0099","name":"김영웅","club":"c03","isP":false,"hand":"L","age":24,"positions":["3B"],"fieldGames":{},"positionSources":{"3B":"과거 확인 카드/포지션 2022,2023,2024,2025"},"pos":"3B","contact":60,"power":50,"speed":39,"rankCardKey":"[\"삼성\",\"'26 김영웅\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":67,"fieldReaction":75,"catching":66,"throwPower":82,"fieldRange":64},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52430-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":39}},{"id":"r0100","name":"김상준","club":"c03","isP":false,"hand":"L","age":25,"positions":["3B"],"fieldGames":{},"positionSources":{"3B":"기존 주포지션"},"pos":"3B","contact":60,"power":50,"speed":39,"rankCardKey":"[\"삼성\",\"'26 김상준\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":65,"fieldReaction":69,"catching":78,"throwPower":72,"fieldRange":76},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k55425-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":39}},{"id":"r0101","name":"전병우","club":"c03","isP":false,"hand":"R","age":35,"positions":["3B","1B"],"fieldGames":{},"positionSources":{"3B":"과거 확인 카드/포지션 2021,2024,2025","1B":"과거 확인 카드/포지션 2022,2023"},"pos":"3B","contact":49,"power":56,"speed":40,"rankCardKey":"[\"삼성\",\"'26 전병우\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":68,"fieldReaction":74,"catching":81,"throwPower":86,"fieldRange":72},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k65586-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":40}},{"id":"r0102","name":"이재현","club":"c03","isP":false,"hand":"R","age":24,"positions":["SS"],"fieldGames":{},"positionSources":{"SS":"과거 확인 카드/포지션 2022,2023,2024,2025"},"pos":"SS","contact":44,"power":72,"speed":63,"rankCardKey":"[\"삼성\",\"'26 이재현\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":75,"fieldReaction":88,"catching":83,"throwPower":84,"fieldRange":87},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k52415-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":63}},{"id":"r0103","name":"박계범","club":"c03","isP":false,"hand":"R","age":31,"positions":["3B","2B","SS"],"fieldGames":{},"positionSources":{"3B":"과거 확인 카드/포지션 2022","SS":"과거 확인 카드/포지션 2021,2023","2B":"과거 확인 카드/포지션 2024,2025"},"pos":"3B","contact":60,"power":50,"speed":53,"rankCardKey":"[\"삼성\",\"'26 박계범\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":67,"fieldReaction":76,"catching":70,"throwPower":59,"fieldRange":78},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k64468-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":53}},{"id":"r0104","name":"윤정빈","club":"c03","isP":false,"hand":"L","age":28,"positions":["CF","1B","LF"],"fieldGames":{},"positionSources":{"CF":"기존 주포지션","LF":"과거 확인 카드/포지션 2022,2024,2025","1B":"과거 확인 카드/포지션 2023"},"pos":"CF","contact":60,"power":50,"speed":68,"rankCardKey":"[\"삼성\",\"'26 윤정빈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":71,"fieldReaction":72,"catching":70,"throwPower":64,"fieldRange":72},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k68463-b",2026,"삼성"]}},{"id":"r0105","name":"김헌곤","club":"c03","isP":false,"hand":"R","age":39,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"LF","contact":67,"power":43,"speed":58,"rankCardKey":"[\"삼성\",\"'26 김헌곤\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":84,"fieldReaction":66,"catching":69,"throwPower":72,"fieldRange":79},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k61404-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":58}},{"id":"r0106","name":"최형우","club":"c03","isP":false,"hand":"L","age":44,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"기존 주포지션"},"pos":"LF","contact":69,"power":62,"speed":58,"rankCardKey":"[\"삼성\",\"'26 최형우\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":61,"fieldReaction":59,"catching":56,"throwPower":66,"fieldRange":59},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k72443-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":58}},{"id":"r0107","name":"김성윤","club":"c03","isP":false,"hand":"L","age":28,"positions":["RF"],"fieldGames":{"RF":{"games":112,"outs":2476,"source":"kbo"}},"positionSources":{"RF":"2026 수비 출전 기록"},"pos":"RF","contact":67,"power":46,"speed":66,"rankCardKey":"[\"삼성\",\"'26 김성윤\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":92,"fieldReaction":84,"catching":70,"throwPower":97,"fieldRange":82},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k67449-b",2026,"삼성"]},"runningModel":{"floor":86,"bonus":0.0076,"attempt":1.072,"baseSpeed":66}},{"id":"r0108","name":"김현준","club":"c03","isP":false,"hand":"L","age":25,"positions":["RF","CF"],"fieldGames":{},"positionSources":{"RF":"기존 주포지션","CF":"과거 확인 카드/포지션 2021,2022,2023,2024"},"pos":"RF","contact":60,"power":50,"speed":63,"rankCardKey":"[\"삼성\",\"'26 김현준\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":67,"fieldReaction":59,"catching":74,"throwPower":83,"fieldRange":70},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k51417-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":63}},{"id":"r0109","name":"홍현빈","club":"c03","isP":false,"hand":"L","age":30,"positions":["RF","LF"],"fieldGames":{},"positionSources":{"RF":"기존 주포지션","LF":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"RF","contact":60,"power":50,"speed":61,"rankCardKey":"[\"삼성\",\"'26 홍현빈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":78,"fieldReaction":64,"catching":72,"throwPower":77,"fieldRange":78},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k67005-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":61}},{"id":"r0110","name":"김지찬","club":"c03","isP":false,"hand":"L","age":26,"positions":["CF","2B"],"fieldGames":{"CF":{"games":118,"outs":2730,"source":"kbo"}},"positionSources":{"CF":"2026 수비 출전 기록","2B":"과거 확인 카드/포지션 2021,2022,2023"},"pos":"CF","contact":74,"power":37,"speed":70,"rankCardKey":"[\"삼성\",\"'26 김지찬\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":91,"fieldReaction":83,"catching":71,"throwPower":85,"fieldRange":94},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k50458-b",2026,"삼성"]},"runningModel":{"floor":87,"bonus":0.016,"attempt":1.086,"baseSpeed":70}},{"id":"r0111","name":"박승규","club":"c03","isP":false,"hand":"R","age":27,"positions":["RF"],"fieldGames":{},"positionSources":{"RF":"과거 확인 카드/포지션 2021,2022,2025"},"pos":"RF","contact":58,"power":59,"speed":50,"rankCardKey":"[\"삼성\",\"'26 박승규\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":75,"fieldReaction":73,"catching":79,"throwPower":84,"fieldRange":93},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k69418-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0.006,"attempt":0.993,"baseSpeed":50}},{"id":"r0112","name":"구자욱","club":"c03","isP":false,"hand":"L","age":34,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"LF","contact":90,"power":62,"speed":56,"rankCardKey":"[\"삼성\",\"'26 구자욱\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":74,"fieldReaction":77,"catching":68,"throwPower":72,"fieldRange":70},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k62404-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0.0009,"attempt":1,"baseSpeed":56},"openingClub":"c08"},{"id":"r0113","name":"양우현","club":"c03","isP":false,"hand":"L","age":27,"positions":["SS","2B"],"fieldGames":{},"positionSources":{"SS":"기존 주포지션","2B":"과거 확인 카드/포지션 2024,2025"},"pos":"SS","contact":30,"power":41,"speed":55,"rankCardKey":"[\"삼성\",\"'26 양우현\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":77,"fieldReaction":68,"catching":65,"throwPower":79,"fieldRange":81},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k69403-b",2026,"삼성"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":55}},{"id":"r0114","name":"최원태","club":"c03","isP":true,"hand":"R","age":30,"pos":"P","role":"SP","control":74,"stuff":76,"velo":144,"stamina":85,"ars":["ff","ch","fc","ft"],"rankCardKey":"[\"삼성\",\"'26 최원태\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":65,"tempo":79,"pickoff":69,"mental":77},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k65320-p",2026,"삼성"]}},{"id":"r0115","name":"오러클린","club":"c03","isP":true,"hand":"L","age":27,"foreignCategory":"ordinary","foreignStatus":"temporaryExpired","foreignStartYear":2026,"pos":"P","role":"SP","control":73,"stuff":75,"velo":144,"stamina":85,"ars":["ff","sw","sl","cu"],"rankCardKey":"[\"삼성\",\"'26 오러클린\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":73,"tempo":82,"pickoff":76,"mental":71},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56464-p",2026,"삼성"]}},{"id":"r0116","name":"최지광","club":"c03","isP":true,"hand":"R","age":29,"pos":"P","role":"RP","control":84,"stuff":87,"velo":141,"stamina":45,"ars":["sl","ff","cu"],"rankCardKey":"[\"삼성\",\"'26 최지광\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":85,"tempo":79,"pickoff":71,"mental":88},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k67421-p",2026,"삼성"]}},{"id":"r0117","name":"보스","club":"c03","isP":true,"hand":"R","age":35,"foreignCategory":"ordinary","foreignStatus":"temporaryExpired","foreignStartYear":2026,"pos":"P","role":"RP","control":73,"stuff":76,"velo":148,"stamina":45,"ars":["sw","ff","cu"],"rankCardKey":"[\"삼성\",\"'26 보스\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":65,"tempo":86,"pickoff":67,"mental":67},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56402-p",2026,"삼성"]}},{"id":"r0118","name":"김백산","club":"c03","isP":true,"hand":"R","age":24,"pos":"P","role":"RP","control":76,"stuff":79,"velo":145,"stamina":45,"ars":["ff","sl","cu"],"rankCardKey":"[\"삼성\",\"'26 김백산\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":60,"tempo":78,"pickoff":77,"mental":65},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55420-p",2026,"삼성"]}},{"id":"r0119","name":"미야지","club":"c03","isP":true,"hand":"R","age":28,"foreignCategory":"asia","foreignStatus":"priorRelease","foreignStartYear":2026,"pos":"P","role":"RP","control":68,"stuff":70,"velo":145,"stamina":45,"ars":["ff","fk","sl"],"rankCardKey":"[\"삼성\",\"'26 미야지\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":76,"tempo":67,"pickoff":79,"mental":74},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56415-p",2026,"삼성"]}},{"id":"r0120","name":"곽도규","club":"c04","isP":true,"hand":"L","age":23,"pos":"P","role":"RP","control":82,"stuff":85,"velo":144,"stamina":45,"ars":["ft","fc","cu"],"rankCardKey":"[\"KIA\",\"'26 곽도규\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":74,"tempo":77,"pickoff":78,"mental":80},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k53609-p",2026,"KIA"]}},{"id":"r0121","name":"김태형","club":"c04","isP":true,"hand":"R","age":21,"pos":"P","role":"SP","control":72,"stuff":75,"velo":146,"stamina":85,"ars":["ff","sl","sw","ch"],"rankCardKey":"[\"KIA\",\"'26 김태형\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":64,"pickoff":76,"mental":72},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55610-p",2026,"KIA"]}},{"id":"r0122","name":"조상우","club":"c04","isP":true,"hand":"R","age":33,"pos":"P","role":"RP","control":80,"stuff":83,"velo":142,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"KIA\",\"'26 조상우\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":73,"pickoff":75,"mental":85},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k63342-p",2026,"KIA"]}},{"id":"r0123","name":"김현수","club":"c04","isP":true,"hand":"R","age":27,"pos":"P","role":"RP","control":62,"stuff":62,"velo":146,"stamina":50,"ars":["ff","sw","cu"],"rankCardKey":"[\"KIA\",\"'26 김현수(투)\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":56,"tempo":64,"pickoff":53,"mental":62},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"existing-rating"}}},{"id":"r0124","name":"올러","club":"c04","isP":true,"hand":"R","age":33,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2024,"pos":"P","role":"SP","control":81,"stuff":84,"velo":148,"stamina":85,"ars":["ff","sl","ch","cu"],"rankCardKey":"[\"KIA\",\"'26 올러\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":79,"tempo":76,"pickoff":82,"mental":77},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55633-p",2026,"KIA"]}},{"id":"r0125","name":"최지민","club":"c04","isP":true,"hand":"L","age":24,"pos":"P","role":"RP","control":62,"stuff":63,"velo":143,"stamina":45,"ars":["ff","sl","ch"],"rankCardKey":"[\"KIA\",\"'26 최지민\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":80,"tempo":56,"pickoff":60,"mental":69},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k52639-p",2026,"KIA"]}},{"id":"r0126","name":"황동하","club":"c04","isP":true,"hand":"R","age":25,"pos":"P","role":"SP","control":72,"stuff":74,"velo":141,"stamina":85,"ars":["ff","sl","fk","cu"],"rankCardKey":"[\"KIA\",\"'26 황동하\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":68,"tempo":78,"pickoff":75,"mental":74},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k52641-p",2026,"KIA"]}},{"id":"r0127","name":"이태양","club":"c04","isP":true,"hand":"R","age":37,"pos":"P","role":"RP","control":83,"stuff":87,"velo":141,"stamina":45,"ars":["ff","fk","sl"],"rankCardKey":"[\"KIA\",\"'26 이태양\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":70,"tempo":72,"pickoff":71,"mental":77},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k60768-p",2026,"KIA"]}},{"id":"r0128","name":"이의리","club":"c04","isP":true,"hand":"L","age":25,"pos":"P","role":"SP","control":65,"stuff":66,"velo":147,"stamina":85,"ars":["ff","sl","ch","cu"],"rankCardKey":"[\"KIA\",\"'26 이의리\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":79,"pickoff":79,"mental":70},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51648-p",2026,"KIA"]}},{"id":"r0129","name":"김범수","club":"c04","isP":true,"hand":"L","age":32,"pos":"P","role":"RP","control":69,"stuff":71,"velo":144,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"KIA\",\"'26 김범수\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":68,"tempo":67,"pickoff":81,"mental":74},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k65769-p",2026,"KIA"]}},{"id":"r0130","name":"전상현","club":"c04","isP":true,"hand":"R","age":31,"pos":"P","role":"RP","control":84,"stuff":88,"velo":141,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"KIA\",\"'26 전상현\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":80,"tempo":76,"pickoff":76,"mental":99},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k66609-p",2026,"KIA"]}},{"id":"r0131","name":"양현종","club":"c04","isP":true,"hand":"L","age":39,"pos":"P","role":"SP","control":76,"stuff":79,"velo":137,"stamina":85,"ars":["ff","sl","ch","cu"],"rankCardKey":"[\"KIA\",\"'26 양현종\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":76,"tempo":84,"pickoff":83,"mental":85},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k77637-p",2026,"KIA"]}},{"id":"r0132","name":"한재승","club":"c04","isP":true,"hand":"R","age":26,"pos":"P","role":"RP","control":75,"stuff":77,"velo":144,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"KIA\",\"'26 한재승\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":82,"tempo":77,"pickoff":65,"mental":75},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51994-p",2026,"KIA"]}},{"id":"r0133","name":"정해영","club":"c04","isP":true,"hand":"R","age":26,"pos":"P","role":"RP","control":67,"stuff":69,"velo":147,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"KIA\",\"'26 정해영\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":65,"tempo":66,"pickoff":75,"mental":79},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k50662-p",2026,"KIA"]}},{"id":"r0134","name":"성영탁","club":"c04","isP":true,"hand":"R","age":23,"pos":"P","role":"RP","control":79,"stuff":82,"velo":142,"stamina":45,"ars":["fc","ft","ch"],"rankCardKey":"[\"KIA\",\"'26 성영탁\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":78,"tempo":69,"pickoff":63,"mental":80},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k54610-p",2026,"KIA"]}},{"id":"r0135","name":"홍민규","club":"c04","isP":true,"hand":"R","age":21,"pos":"P","role":"RP","control":61,"stuff":62,"velo":141,"stamina":45,"ars":["ff","ch","sl"],"rankCardKey":"[\"KIA\",\"'26 홍민규\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":78,"tempo":60,"pickoff":66,"mental":57},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55267-p",2026,"KIA"]}},{"id":"r0136","name":"주효상","club":"c04","isP":false,"hand":"L","age":30,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2023,2025"},"pos":"C","contact":58,"power":50,"speed":38,"rankCardKey":"[\"KIA\",\"'26 주효상\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":57,"fieldReaction":78,"catching":81,"throwPower":81,"fieldRange":60},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k66354-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":38}},{"id":"r0137","name":"한준수","club":"c04","isP":false,"hand":"L","age":28,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2023,2025"},"pos":"C","contact":62,"power":49,"speed":43,"rankCardKey":"[\"KIA\",\"'26 한준수\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":57,"fieldReaction":68,"catching":83,"throwPower":74,"fieldRange":57},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k68646-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":43}},{"id":"r0138","name":"김태군","club":"c04","isP":false,"hand":"R","age":38,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2021,2022,2023,2025"},"pos":"C","contact":53,"power":50,"speed":31,"rankCardKey":"[\"KIA\",\"'26 김태군\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":55,"fieldReaction":79,"catching":72,"throwPower":70,"fieldRange":58},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k78122-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":31}},{"id":"r0139","name":"정현창","club":"c04","isP":false,"hand":"L","age":21,"positions":["1B","SS"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션","SS":"과거 확인 카드/포지션 2025"},"pos":"1B","contact":58,"power":50,"speed":36,"rankCardKey":"[\"KIA\",\"'26 정현창\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":68,"fieldReaction":77,"catching":78,"throwPower":74,"fieldRange":78},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k55926-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":36}},{"id":"r0140","name":"김규성","club":"c04","isP":false,"hand":"L","age":30,"positions":["SS","3B","2B"],"fieldGames":{},"positionSources":{"SS":"기존 주포지션","2B":"과거 확인 카드/포지션 2021,2022,2023,2025","3B":"과거 확인 카드/포지션 2024"},"pos":"SS","contact":46,"power":37,"speed":57,"rankCardKey":"[\"KIA\",\"'26 김규성\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":77,"fieldReaction":84,"catching":74,"throwPower":79,"fieldRange":83},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k66614-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":57}},{"id":"r0141","name":"박민","club":"c04","isP":false,"hand":"R","age":26,"positions":["SS","3B","2B"],"fieldGames":{},"positionSources":{"SS":"기존 주포지션","2B":"과거 확인 카드/포지션 2021","3B":"과거 확인 카드/포지션 2022,2025"},"pos":"SS","contact":35,"power":44,"speed":55,"rankCardKey":"[\"KIA\",\"'26 박민\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":79,"fieldReaction":88,"catching":70,"throwPower":82,"fieldRange":92},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k50657-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":55},"openingClub":"c01"},{"id":"r0142","name":"변우혁","club":"c04","isP":false,"hand":"R","age":27,"positions":["2B","1B","3B"],"fieldGames":{},"positionSources":{"2B":"기존 주포지션","1B":"과거 확인 카드/포지션 2022,2023","3B":"과거 확인 카드/포지션 2025"},"pos":"2B","contact":58,"power":50,"speed":57,"rankCardKey":"[\"KIA\",\"'26 변우혁\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":70,"fieldReaction":74,"catching":71,"throwPower":73,"fieldRange":72},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k69727-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":57}},{"id":"r0143","name":"김선빈","club":"c04","isP":false,"hand":"R","age":38,"positions":["2B"],"fieldGames":{},"positionSources":{"2B":"과거 확인 카드/포지션 2021,2022,2023,2025"},"pos":"2B","contact":62,"power":38,"speed":67,"rankCardKey":"[\"KIA\",\"'26 김선빈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":69,"fieldReaction":99,"catching":72,"throwPower":79,"fieldRange":81},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k78603-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":67}},{"id":"r0144","name":"하주석","club":"c04","isP":false,"hand":"L","age":33,"positions":["1B","SS"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션","SS":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"1B","contact":58,"power":50,"speed":41,"rankCardKey":"[\"KIA\",\"'26 하주석\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":72,"fieldReaction":83,"catching":71,"throwPower":74,"fieldRange":84},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k62700-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":41}},{"id":"r0145","name":"황대인","club":"c04","isP":false,"hand":"R","age":31,"positions":["2B","1B"],"fieldGames":{},"positionSources":{"2B":"기존 주포지션","1B":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"2B","contact":58,"power":50,"speed":60,"rankCardKey":"[\"KIA\",\"'26 황대인\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":65,"fieldReaction":82,"catching":64,"throwPower":60,"fieldRange":65},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k65610-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":60}},{"id":"r0146","name":"이호연","club":"c04","isP":false,"hand":"L","age":32,"positions":["2B","1B","3B"],"fieldGames":{},"positionSources":{"2B":"과거 확인 카드/포지션 2021,2023","3B":"과거 확인 카드/포지션 2022,2024","1B":"과거 확인 카드/포지션 2025"},"pos":"2B","contact":51,"power":45,"speed":49,"rankCardKey":"[\"KIA\",\"'26 이호연\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":75,"fieldReaction":78,"catching":80,"throwPower":52,"fieldRange":71},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k68504-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":49}},{"id":"r0147","name":"김도영","club":"c04","isP":false,"hand":"R","age":24,"positions":["3B"],"fieldGames":{"3B":{"games":119,"outs":2976,"source":"kbo"}},"positionSources":{"3B":"2026 수비 출전 기록"},"pos":"3B","contact":72,"power":99,"speed":47,"rankCardKey":"[\"KIA\",\"'26 김도영\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":79,"fieldReaction":85,"catching":79,"throwPower":91,"fieldRange":77},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k52605-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0.0194,"attempt":1.002,"baseSpeed":47}},{"id":"r0148","name":"박정우","club":"c04","isP":false,"hand":"L","age":29,"positions":["RF"],"fieldGames":{},"positionSources":{"RF":"과거 확인 카드/포지션 2021,2022,2023,2025"},"pos":"RF","contact":65,"power":37,"speed":60,"rankCardKey":"[\"KIA\",\"'26 박정우\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":89,"fieldReaction":77,"catching":76,"throwPower":80,"fieldRange":76},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k67609-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":60}},{"id":"r0149","name":"박재현","club":"c04","isP":false,"hand":"L","age":21,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2025"},"pos":"LF","contact":65,"power":65,"speed":68,"rankCardKey":"[\"KIA\",\"'26 박재현\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":79,"fieldReaction":81,"catching":85,"throwPower":77,"fieldRange":84},"source":{"acceleration":"existing-rating","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k55636-b",2026,"KIA"]},"runningModel":{"floor":86,"bonus":0.0149,"attempt":1.081,"baseSpeed":68}},{"id":"r0150","name":"카스트로","club":"c04","isP":false,"hand":"L","age":34,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"positions":["1B"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션"},"pos":"1B","contact":76,"power":75,"speed":38,"rankCardKey":"[\"KIA\",\"'26 카스트로\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":56,"fieldReaction":80,"catching":90,"throwPower":66,"fieldRange":56},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k56626-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":38}},{"id":"r0151","name":"김호령","club":"c04","isP":false,"hand":"R","age":35,"positions":["CF"],"fieldGames":{"CF":{"games":140,"outs":3516,"source":"kbo"}},"positionSources":{"CF":"2026 수비 출전 기록"},"pos":"CF","contact":58,"power":54,"speed":72,"rankCardKey":"[\"KIA\",\"'26 김호령\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":86,"fieldReaction":93,"catching":89,"throwPower":72,"fieldRange":99},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k65653-b",2026,"KIA"]},"runningModel":{"floor":83,"bonus":-0.0001,"attempt":1.043,"baseSpeed":72},"openingClub":"c05"},{"id":"r0152","name":"김민규","club":"c04","isP":false,"hand":"R","age":20,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"기존 주포지션"},"pos":"LF","contact":58,"power":50,"speed":64,"rankCardKey":"[\"KIA\",\"'26 김민규\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":81,"fieldReaction":78,"catching":72,"throwPower":71,"fieldRange":77},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k56637-b",2026,"KIA"]},"runningModel":{"floor":88,"bonus":0.0184,"attempt":1.102,"baseSpeed":64}},{"id":"r0153","name":"나성범","club":"c04","isP":false,"hand":"L","age":38,"positions":["RF"],"fieldGames":{},"positionSources":{"RF":"과거 확인 카드/포지션 2022,2023,2025"},"pos":"RF","contact":69,"power":79,"speed":52,"rankCardKey":"[\"KIA\",\"'26 나성범\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":65,"fieldReaction":73,"catching":70,"throwPower":91,"fieldRange":67},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k62947-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":52}},{"id":"r0154","name":"오선우","club":"c04","isP":false,"hand":"L","age":31,"positions":["1B"],"fieldGames":{},"positionSources":{"1B":"과거 확인 카드/포지션 2023,2025"},"pos":"1B","contact":44,"power":53,"speed":42,"rankCardKey":"[\"KIA\",\"'26 오선우\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":64,"fieldReaction":62,"catching":75,"throwPower":65,"fieldRange":54},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k69636-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":42}},{"id":"r0155","name":"아데를린","club":"c04","isP":false,"hand":"R","age":36,"foreignCategory":"ordinary","foreignStatus":"temporaryExpired","foreignStartYear":2026,"positions":["1B"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션"},"pos":"1B","contact":58,"power":79,"speed":42,"rankCardKey":"[\"KIA\",\"'26 아데를린\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":61,"fieldReaction":63,"catching":71,"throwPower":57,"fieldRange":55},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k56613-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":42}},{"id":"r0156","name":"박상준","club":"c04","isP":false,"hand":"L","age":26,"positions":["1B"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션"},"pos":"1B","contact":58,"power":53,"speed":33,"rankCardKey":"[\"KIA\",\"'26 박상준\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":54,"fieldReaction":73,"catching":82,"throwPower":57,"fieldRange":60},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52634-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":33}},{"id":"r0157","name":"데일","club":"c04","isP":false,"hand":"R","age":27,"foreignCategory":"asia","foreignStatus":"priorRelease","foreignStartYear":2026,"positions":["SS"],"fieldGames":{},"positionSources":{"SS":"기존 주포지션"},"pos":"SS","contact":55,"power":45,"speed":63,"rankCardKey":"[\"KIA\",\"'26 데일\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":78,"fieldReaction":83,"catching":66,"throwPower":70,"fieldRange":75},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k56632-b",2026,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":63}},{"id":"r0158","name":"네일","club":"c04","isP":true,"hand":"R","age":34,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2024,"pos":"P","role":"SP","control":79,"stuff":82,"velo":145,"stamina":85,"ars":["sw","ft","fc","ch"],"rankCardKey":"[\"KIA\",\"'26 네일\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":80,"tempo":75,"pickoff":74,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k54640-p",2026,"KIA"]}},{"id":"r0159","name":"시라카와","club":"c04","isP":true,"hand":"R","age":26,"foreignCategory":"asia","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":73,"stuff":76,"velo":144,"stamina":85,"ars":["ff","sl","fk","cu"],"rankCardKey":"[\"KIA\",\"'26 시라카와\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":69,"tempo":80,"pickoff":63,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k54843-p",2026,"KIA"]}},{"id":"r0160","name":"김선기","club":"c05","isP":true,"hand":"R","age":36,"pos":"P","role":"RP","control":67,"stuff":69,"velo":143,"stamina":45,"ars":["sl","ff","cu"],"rankCardKey":"[\"키움\",\"'26 김선기\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":63,"tempo":78,"pickoff":60,"mental":69},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k66018-p",2026,"키움"]}},{"id":"r0161","name":"김성진","club":"c05","isP":true,"hand":"R","age":30,"pos":"P","role":"RP","control":67,"stuff":68,"velo":146,"stamina":45,"ars":["ft","sw","fk"],"rankCardKey":"[\"키움\",\"'26 김성진\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":73,"tempo":68,"pickoff":71,"mental":64},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51301-p",2026,"키움"]}},{"id":"r0162","name":"김윤하","club":"c05","isP":true,"hand":"R","age":22,"pos":"P","role":"RP","control":64,"stuff":65,"velo":144,"stamina":45,"ars":["ff","sl","cu"],"rankCardKey":"[\"키움\",\"'26 김윤하\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":70,"pickoff":65,"mental":71},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k54319-p",2026,"키움"]}},{"id":"r0163","name":"박정훈","club":"c05","isP":true,"hand":"L","age":21,"pos":"P","role":"SP","control":69,"stuff":71,"velo":143,"stamina":85,"ars":["ft","sl","cu","ch"],"rankCardKey":"[\"키움\",\"'26 박정훈\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":71,"tempo":67,"pickoff":76,"mental":74},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55394-p",2026,"키움"]}},{"id":"r0164","name":"박준현","club":"c05","isP":true,"hand":"R","age":20,"pos":"P","role":"SP","control":69,"stuff":71,"velo":151,"stamina":85,"ars":["ff","sl","cu","sw"],"rankCardKey":"[\"키움\",\"'26 박준현\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":64,"tempo":76,"pickoff":71,"mental":79},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56318-p",2026,"키움"]}},{"id":"r0165","name":"박지성","club":"c05","isP":true,"hand":"R","age":20,"pos":"P","role":"RP","control":75,"stuff":78,"velo":141,"stamina":45,"ars":["ff","ch","sl"],"rankCardKey":"[\"키움\",\"'26 박지성\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":77,"tempo":67,"pickoff":72,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56337-p",2026,"키움"]}},{"id":"r0166","name":"박진형","club":"c05","isP":true,"hand":"R","age":33,"pos":"P","role":"RP","control":76,"stuff":79,"velo":140,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"키움\",\"'26 박진형\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":73,"tempo":64,"pickoff":67,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k63512-p",2026,"키움"]}},{"id":"r0167","name":"윤석원","club":"c05","isP":true,"hand":"L","age":24,"pos":"P","role":"RP","control":56,"stuff":57,"velo":140,"stamina":45,"ars":["ff","sl","ch"],"rankCardKey":"[\"키움\",\"'26 윤석원\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":67,"tempo":62,"pickoff":75,"mental":65},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k52395-p",2026,"키움"]}},{"id":"r0168","name":"정다훈","club":"c05","isP":true,"hand":"R","age":21,"pos":"P","role":"RP","control":67,"stuff":69,"velo":146,"stamina":45,"ars":["ff","sl"],"rankCardKey":"[\"키움\",\"'26 정다훈\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":58,"pickoff":73,"mental":64},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56345-p",2026,"키움"]}},{"id":"r0169","name":"조영건","club":"c05","isP":true,"hand":"R","age":28,"pos":"P","role":"RP","control":75,"stuff":77,"velo":142,"stamina":45,"ars":["ff","sl","cu"],"rankCardKey":"[\"키움\",\"'26 조영건\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":70,"tempo":71,"pickoff":72,"mental":78},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k69360-p",2026,"키움"]}},{"id":"r0170","name":"김건희","club":"c05","isP":false,"hand":"R","age":23,"positions":["C","1B"],"fieldGames":{"C":{"games":115,"outs":2492,"source":"kbo"}},"positionSources":{"C":"2026 수비 출전 기록","1B":"과거 확인 카드/포지션 2023"},"pos":"C","contact":58,"power":49,"speed":34,"rankCardKey":"[\"키움\",\"'26 김건희\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":54,"fieldReaction":78,"catching":85,"throwPower":77,"fieldRange":63},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k53312-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":34}},{"id":"r0171","name":"김동헌","club":"c05","isP":false,"hand":"R","age":23,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2023,2024,2025"},"pos":"C","contact":37,"power":47,"speed":38,"rankCardKey":"[\"키움\",\"'26 김동헌\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":58,"fieldReaction":58,"catching":77,"throwPower":72,"fieldRange":61},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k53344-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":38}},{"id":"r0172","name":"김시앙","club":"c05","isP":false,"hand":"R","age":26,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2022,2023,2024"},"pos":"C","contact":49,"power":50,"speed":44,"rankCardKey":"[\"키움\",\"'26 김시앙\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":49,"fieldReaction":70,"catching":67,"throwPower":76,"fieldRange":54},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k51303-b",2026,"키움"]}},{"id":"r0173","name":"김재현","club":"c05","isP":false,"hand":"R","age":34,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"C","contact":49,"power":50,"speed":30,"rankCardKey":"[\"키움\",\"'26 김재현\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":50,"fieldReaction":74,"catching":66,"throwPower":77,"fieldRange":61},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k62332-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":30}},{"id":"r0174","name":"박성빈","club":"c05","isP":false,"hand":"R","age":23,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2024"},"pos":"C","contact":49,"power":50,"speed":38,"rankCardKey":"[\"키움\",\"'26 박성빈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":54,"fieldReaction":76,"catching":81,"throwPower":85,"fieldRange":62},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k53305-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":38}},{"id":"r0175","name":"권혁빈","club":"c05","isP":false,"hand":"R","age":22,"positions":["SS","2B"],"fieldGames":{},"positionSources":{"SS":"기존 주포지션","2B":"과거 확인 카드/포지션 2025"},"pos":"SS","contact":49,"power":50,"speed":55,"rankCardKey":"[\"키움\",\"'26 권혁빈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":73,"fieldReaction":75,"catching":73,"throwPower":71,"fieldRange":76},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k55371-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":55}},{"id":"r0176","name":"김웅빈","club":"c05","isP":false,"hand":"L","age":31,"positions":["3B","1B"],"fieldGames":{},"positionSources":{"3B":"과거 확인 카드/포지션 2021","1B":"과거 확인 카드/포지션 2023"},"pos":"3B","contact":53,"power":54,"speed":48,"rankCardKey":"[\"키움\",\"'26 김웅빈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":66,"fieldReaction":81,"catching":70,"throwPower":84,"fieldRange":61},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k65898-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":48}},{"id":"r0177","name":"김태진","club":"c05","isP":false,"hand":"L","age":32,"positions":["SS","1B","3B","2B"],"fieldGames":{},"positionSources":{"SS":"과거 확인 카드/포지션 2024","3B":"과거 확인 카드/포지션 2021,2023","1B":"과거 확인 카드/포지션 2022","2B":"과거 확인 카드/포지션 2025"},"pos":"SS","contact":49,"power":50,"speed":60,"rankCardKey":"[\"키움\",\"'26 김태진\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":72,"fieldReaction":65,"catching":74,"throwPower":63,"fieldRange":76},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k64984-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":60}},{"id":"r0178","name":"데이비슨","club":"c05","isP":false,"hand":"R","age":36,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"positions":["1B"],"fieldGames":{},"positionSources":{"1B":"과거 확인 카드/포지션 2024,2025"},"pos":"1B","contact":67,"power":79,"speed":42,"rankCardKey":"[\"키움\",\"'26 데이비슨\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":56,"fieldReaction":69,"catching":74,"throwPower":67,"fieldRange":60},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k54944-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":42}},{"id":"r0179","name":"안치홍","club":"c05","isP":false,"hand":"R","age":37,"positions":["1B","2B"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션","2B":"과거 확인 카드/포지션 2021,2022,2023"},"pos":"1B","contact":53,"power":51,"speed":48,"rankCardKey":"[\"키움\",\"'26 안치홍\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":55,"fieldReaction":52,"catching":59,"throwPower":61,"fieldRange":61},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k79608-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":48}},{"id":"r0180","name":"어준서","club":"c05","isP":false,"hand":"L","age":21,"positions":["1B","SS"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션","SS":"과거 확인 카드/포지션 2025"},"pos":"1B","contact":49,"power":50,"speed":41,"rankCardKey":"[\"키움\",\"'26 어준서\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":65,"fieldReaction":79,"catching":67,"throwPower":84,"fieldRange":82},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k55392-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":41}},{"id":"r0181","name":"여동욱","club":"c05","isP":false,"hand":"R","age":22,"positions":["3B"],"fieldGames":{},"positionSources":{"3B":"과거 확인 카드/포지션 2025"},"pos":"3B","contact":30,"power":50,"speed":54,"rankCardKey":"[\"키움\",\"'26 여동욱\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":64,"fieldReaction":70,"catching":64,"throwPower":79,"fieldRange":62},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k55393-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":54}},{"id":"r0182","name":"염승원","club":"c05","isP":false,"hand":"L","age":21,"positions":["3B","2B"],"fieldGames":{},"positionSources":{"3B":"기존 주포지션","2B":"과거 확인 카드/포지션 2025"},"pos":"3B","contact":49,"power":50,"speed":41,"rankCardKey":"[\"키움\",\"'26 염승원\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":73,"fieldReaction":69,"catching":59,"throwPower":78,"fieldRange":63},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k55339-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":41}},{"id":"r0183","name":"최재영","club":"c05","isP":false,"hand":"R","age":20,"positions":["3B"],"fieldGames":{},"positionSources":{"3B":"기존 주포지션"},"pos":"3B","contact":49,"power":50,"speed":47,"rankCardKey":"[\"키움\",\"'26 최재영\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":62,"fieldReaction":75,"catching":60,"throwPower":71,"fieldRange":69},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k56338-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":47}},{"id":"r0184","name":"히우라","club":"c05","isP":false,"hand":"R","age":31,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"기존 주포지션"},"pos":"LF","contact":58,"power":68,"speed":50,"rankCardKey":"[\"키움\",\"'26 히우라\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":79,"fieldReaction":83,"catching":68,"throwPower":87,"fieldRange":85},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k56305-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":50}},{"id":"r0185","name":"박주홍","club":"c05","isP":false,"hand":"L","age":26,"positions":["CF","1B"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2021,2022,2024,2025","1B":"과거 확인 카드/포지션 2023"},"pos":"CF","contact":39,"power":44,"speed":69,"rankCardKey":"[\"키움\",\"'26 박주홍\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":80,"fieldReaction":70,"catching":76,"throwPower":75,"fieldRange":86},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k50357-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":69}},{"id":"r0186","name":"박찬혁","club":"c05","isP":false,"hand":"R","age":24,"positions":["RF"],"fieldGames":{},"positionSources":{"RF":"과거 확인 카드/포지션 2023"},"pos":"RF","contact":46,"power":59,"speed":52,"rankCardKey":"[\"키움\",\"'26 박찬혁\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":66,"fieldReaction":75,"catching":69,"throwPower":88,"fieldRange":74},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52348-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":52}},{"id":"r0187","name":"이형종","club":"c05","isP":false,"hand":"R","age":38,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2022,2023,2024,2025"},"pos":"LF","contact":39,"power":51,"speed":53,"rankCardKey":"[\"키움\",\"'26 이형종\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":68,"fieldReaction":67,"catching":64,"throwPower":72,"fieldRange":73},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k78135-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":53}},{"id":"r0188","name":"임병욱","club":"c05","isP":false,"hand":"L","age":32,"positions":["CF"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2023,2024,2025"},"pos":"CF","contact":51,"power":61,"speed":64,"rankCardKey":"[\"키움\",\"'26 임병욱\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":88,"fieldReaction":87,"catching":72,"throwPower":73,"fieldRange":88},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k64346-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":64}},{"id":"r0189","name":"추재현","club":"c05","isP":false,"hand":"L","age":28,"positions":["CF"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2021,2022,2025"},"pos":"CF","contact":60,"power":47,"speed":66,"rankCardKey":"[\"키움\",\"'26 추재현\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":83,"fieldReaction":69,"catching":64,"throwPower":70,"fieldRange":83},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k68362-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":66}},{"id":"r0190","name":"서건창","club":"c05","isP":false,"hand":"L","age":38,"positions":["2B"],"fieldGames":{},"positionSources":{"2B":"과거 확인 카드/포지션 2021,2022,2025"},"pos":"2B","contact":69,"power":44,"speed":62,"rankCardKey":"[\"키움\",\"'26 서건창\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":76,"fieldReaction":81,"catching":80,"throwPower":74,"fieldRange":81},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k78168-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":62}},{"id":"r0191","name":"이주형","club":"c05","isP":false,"hand":"L","age":26,"positions":["CF","2B"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2024,2025","2B":"과거 확인 카드/포지션 2021"},"pos":"CF","contact":49,"power":51,"speed":70,"rankCardKey":"[\"키움\",\"'26 이주형\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":85,"fieldReaction":67,"catching":66,"throwPower":78,"fieldRange":86},"source":{"acceleration":"position-prior","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"}},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":70}},{"id":"r0192","name":"임지열","club":"c05","isP":false,"hand":"R","age":32,"positions":["LF","1B"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2021,2022,2024,2025","1B":"과거 확인 카드/포지션 2023"},"pos":"LF","contact":42,"power":46,"speed":59,"rankCardKey":"[\"키움\",\"'26 임지열\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":71,"fieldReaction":58,"catching":61,"throwPower":71,"fieldRange":75},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k64340-b",2026,"키움"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":59}},{"id":"r0193","name":"알칸타라","club":"c05","isP":true,"hand":"R","age":35,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2025,"pos":"P","role":"SP","control":77,"stuff":80,"velo":149,"stamina":85,"ars":["ff","fk","sl"],"rankCardKey":"[\"키움\",\"'26 알칸타라\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":74,"tempo":71,"pickoff":80,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k69045-p",2026,"키움"]}},{"id":"r0194","name":"안우진","club":"c05","isP":true,"hand":"R","age":28,"pos":"P","role":"SP","control":79,"stuff":82,"velo":151,"stamina":85,"ars":["ff","sl","cu","ch"],"rankCardKey":"[\"키움\",\"'26 안우진\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":74,"tempo":79,"pickoff":76,"mental":81},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k68341-p",2026,"키움"]}},{"id":"r0195","name":"하영민","club":"c05","isP":true,"hand":"R","age":32,"pos":"P","role":"SP","control":75,"stuff":78,"velo":144,"stamina":85,"ars":["ff","fk","sw","fc"],"rankCardKey":"[\"키움\",\"'26 하영민\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":75,"pickoff":71,"mental":77},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k64350-p",2026,"키움"]}},{"id":"r0196","name":"전준표","club":"c05","isP":true,"hand":"R","age":22,"pos":"P","role":"SP","control":75,"stuff":78,"velo":149,"stamina":85,"ars":["ff","sl","cu","ch"],"rankCardKey":"[\"키움\",\"'26 전준표\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":82,"tempo":82,"pickoff":66,"mental":68},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k54362-p",2026,"키움"]}},{"id":"r0197","name":"로젠버그","club":"c05","isP":true,"hand":"L","age":32,"foreignCategory":"ordinary","foreignStatus":"temporaryExpired","foreignStartYear":2026,"pos":"P","role":"SP","control":73,"stuff":76,"velo":139,"stamina":85,"ars":["ff","ch","sl","cu"],"rankCardKey":"[\"키움\",\"'26 로젠버그\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":64,"tempo":81,"pickoff":74,"mental":71},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55322-p",2026,"키움"]}},{"id":"r0198","name":"오석주","club":"c05","isP":true,"hand":"R","age":29,"pos":"P","role":"RP","control":70,"stuff":72,"velo":136,"stamina":45,"ars":["ff","cu","fk"],"rankCardKey":"[\"키움\",\"'26 오석주\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":73,"tempo":80,"pickoff":75,"mental":66},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k67116-p",2026,"키움"]}},{"id":"r0199","name":"배동현","club":"c05","isP":true,"hand":"R","age":29,"pos":"P","role":"SP","control":66,"stuff":68,"velo":142,"stamina":85,"ars":["ff","sl","ch","cu"],"rankCardKey":"[\"키움\",\"'26 배동현\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":76,"tempo":75,"pickoff":65,"mental":73},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51761-p",2026,"키움"]}},{"id":"r0200","name":"유토","club":"c05","isP":true,"hand":"R","age":28,"foreignCategory":"asia","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"RP","control":71,"stuff":74,"velo":148,"stamina":45,"ars":["ff","fk","sl"],"rankCardKey":"[\"키움\",\"'26 유토\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":83,"tempo":69,"pickoff":73,"mental":78},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56348-p",2026,"키움"]}},{"id":"r0201","name":"원종현","club":"c05","isP":true,"hand":"R","age":40,"pos":"P","role":"RP","control":67,"stuff":69,"velo":145,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"키움\",\"'26 원종현\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":84,"tempo":64,"pickoff":77,"mental":75},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k76118-p",2026,"키움"]}},{"id":"r0202","name":"정현우","club":"c05","isP":true,"hand":"L","age":21,"pos":"P","role":"RP","control":50,"stuff":50,"velo":143,"stamina":45,"ars":["ff","sl","cu"],"rankCardKey":"[\"키움\",\"'26 정현우\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":55,"tempo":64,"pickoff":65,"mental":64},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55313-p",2026,"키움"]}},{"id":"r0203","name":"이형범","club":"c06","isP":true,"hand":"R","age":33,"pos":"P","role":"RP","control":76,"stuff":79,"velo":142,"stamina":45,"ars":["ft","fc","cu"],"rankCardKey":"[\"한화\",\"'26 이형범\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":83,"tempo":65,"pickoff":66,"mental":72},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k62951-p",2026,"한화"]}},{"id":"r0204","name":"이상규","club":"c06","isP":true,"hand":"R","age":31,"pos":"P","role":"RP","control":71,"stuff":74,"velo":144,"stamina":45,"ars":["ff","fc","sw"],"rankCardKey":"[\"한화\",\"'26 이상규\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":69,"tempo":68,"pickoff":72,"mental":81},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k65117-p",2026,"한화"]}},{"id":"r0205","name":"화이트","club":"c06","isP":true,"hand":"R","age":28,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":77,"stuff":80,"velo":147,"stamina":85,"ars":["ff","sw","fc","cu"],"rankCardKey":"[\"한화\",\"'26 화이트\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":85,"tempo":69,"pickoff":82,"mental":74},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56724-p",2026,"한화"]}},{"id":"r0206","name":"이민우","club":"c06","isP":true,"hand":"R","age":34,"pos":"P","role":"RP","control":73,"stuff":76,"velo":142,"stamina":45,"ars":["ft","fc","cu"],"rankCardKey":"[\"한화\",\"'26 이민우\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":80,"tempo":64,"pickoff":67,"mental":84},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k65616-p",2026,"한화"]}},{"id":"r0207","name":"장유호","club":"c06","isP":true,"hand":"R","age":27,"pos":"P","role":"RP","control":80,"stuff":83,"velo":147,"stamina":45,"ars":["ff","sl","cu"],"rankCardKey":"[\"한화\",\"'26 장유호\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":70,"tempo":83,"pickoff":85,"mental":85},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k69645-p",2026,"한화"]}},{"id":"r0208","name":"황준서","club":"c06","isP":true,"hand":"L","age":22,"pos":"P","role":"SP","control":70,"stuff":72,"velo":141,"stamina":85,"ars":["ff","fk","cu","sl"],"rankCardKey":"[\"한화\",\"'26 황준서\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":63,"tempo":75,"pickoff":75,"mental":67},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k54729-p",2026,"한화"]}},{"id":"r0209","name":"김종수","club":"c06","isP":true,"hand":"R","age":33,"pos":"P","role":"RP","control":65,"stuff":66,"velo":142,"stamina":45,"ars":["ff","sl","cu"],"rankCardKey":"[\"한화\",\"'26 김종수\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":64,"pickoff":76,"mental":74},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k63765-p",2026,"한화"]}},{"id":"r0210","name":"김서현","club":"c06","isP":true,"hand":"R","age":23,"pos":"P","role":"RP","control":64,"stuff":65,"velo":148,"stamina":45,"ars":["ff","sl","ch"],"rankCardKey":"[\"한화\",\"'26 김서현\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":69,"tempo":65,"pickoff":69,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k53754-p",2026,"한화"]}},{"id":"r0211","name":"강재민","club":"c06","isP":true,"hand":"R","age":30,"pos":"P","role":"RP","control":75,"stuff":77,"velo":144,"stamina":45,"ars":["sl","ft","ff"],"rankCardKey":"[\"한화\",\"'26 강재민\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":60,"pickoff":85,"mental":74},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k50705-p",2026,"한화"]}},{"id":"r0212","name":"조동욱","club":"c06","isP":true,"hand":"L","age":23,"pos":"P","role":"RP","control":75,"stuff":78,"velo":144,"stamina":45,"ars":["sl","ff","ch"],"rankCardKey":"[\"한화\",\"'26 조동욱\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":85,"tempo":69,"pickoff":80,"mental":77},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k54768-p",2026,"한화"]}},{"id":"r0213","name":"정우주","club":"c06","isP":true,"hand":"R","age":21,"pos":"P","role":"RP","control":59,"stuff":59,"velo":148,"stamina":45,"ars":["ff","sl","cu"],"rankCardKey":"[\"한화\",\"'26 정우주\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":66,"tempo":74,"pickoff":54,"mental":68},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55743-p",2026,"한화"]}},{"id":"r0214","name":"주현상","club":"c06","isP":true,"hand":"R","age":35,"pos":"P","role":"RP","control":68,"stuff":70,"velo":141,"stamina":45,"ars":["ff","ch","sl"],"rankCardKey":"[\"한화\",\"'26 주현상\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":65,"pickoff":80,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k65707-p",2026,"한화"]}},{"id":"r0215","name":"최재훈","club":"c06","isP":false,"hand":"R","age":38,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"C","contact":60,"power":50,"speed":47,"rankCardKey":"[\"한화\",\"'26 최재훈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":56,"fieldReaction":75,"catching":94,"throwPower":88,"fieldRange":56},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"position-prior"},"seasonRef":["k78288-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":47}},{"id":"r0216","name":"장규현","club":"c06","isP":false,"hand":"L","age":25,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2021,2024,2025"},"pos":"C","contact":60,"power":50,"speed":36,"rankCardKey":"[\"한화\",\"'26 장규현\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":51,"fieldReaction":73,"catching":77,"throwPower":71,"fieldRange":52},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k51762-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":36}},{"id":"r0217","name":"허인서","club":"c06","isP":false,"hand":"R","age":24,"positions":["C"],"fieldGames":{"C":{"games":126,"outs":2777,"source":"kbo"}},"positionSources":{"C":"2026 수비 출전 기록"},"pos":"C","contact":62,"power":66,"speed":37,"rankCardKey":"[\"한화\",\"'26 허인서\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":58,"fieldReaction":79,"catching":96,"throwPower":96,"fieldRange":55},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"position-prior"},"seasonRef":["k52764-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":37}},{"id":"r0218","name":"이도윤","club":"c06","isP":false,"hand":"L","age":31,"positions":["SS","3B","2B"],"fieldGames":{},"positionSources":{"SS":"과거 확인 카드/포지션 2022,2023,2024","3B":"과거 확인 카드/포지션 2021","2B":"과거 확인 카드/포지션 2025"},"pos":"SS","contact":60,"power":50,"speed":54,"rankCardKey":"[\"한화\",\"'26 이도윤\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":73,"fieldReaction":79,"catching":75,"throwPower":75,"fieldRange":74},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k65703-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":54}},{"id":"r0219","name":"심우준","club":"c06","isP":false,"hand":"R","age":32,"positions":["SS"],"fieldGames":{"SS":{"games":126,"outs":2924,"source":"kbo"}},"positionSources":{"SS":"2026 수비 출전 기록"},"pos":"SS","contact":58,"power":48,"speed":69,"rankCardKey":"[\"한화\",\"'26 심우준\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":91,"fieldReaction":98,"catching":85,"throwPower":81,"fieldRange":97},"source":{"acceleration":"existing-rating","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k64006-b",2026,"한화"]},"runningModel":{"floor":88,"bonus":0.0268,"attempt":1.1,"baseSpeed":69}},{"id":"r0220","name":"노시환","club":"c06","isP":false,"hand":"R","age":27,"positions":["3B"],"fieldGames":{"3B":{"games":122,"outs":3203,"source":"kbo"}},"positionSources":{"3B":"2026 수비 출전 기록"},"pos":"3B","contact":62,"power":79,"speed":55,"rankCardKey":"[\"한화\",\"'26 노시환\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":72,"fieldReaction":82,"catching":86,"throwPower":81,"fieldRange":77},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k69737-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":55}},{"id":"r0221","name":"정은원","club":"c06","isP":false,"hand":"L","age":27,"positions":["3B","2B"],"fieldGames":{},"positionSources":{"3B":"기존 주포지션","2B":"과거 확인 카드/포지션 2021,2022,2023"},"pos":"3B","contact":60,"power":50,"speed":39,"rankCardKey":"[\"한화\",\"'26 정은원\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":77,"fieldReaction":79,"catching":72,"throwPower":67,"fieldRange":66},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k68743-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":39}},{"id":"r0222","name":"강백호","club":"c06","isP":false,"hand":"L","age":28,"positions":["SS","1B"],"fieldGames":{},"positionSources":{"SS":"기존 주포지션","1B":"과거 확인 카드/포지션 2021"},"pos":"SS","contact":62,"power":86,"speed":60,"rankCardKey":"[\"한화\",\"'26 강백호\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":57,"fieldReaction":64,"catching":69,"throwPower":77,"fieldRange":58},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k68050-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":60}},{"id":"r0223","name":"박정현","club":"c06","isP":false,"hand":"R","age":26,"positions":["SS"],"fieldGames":{},"positionSources":{"SS":"과거 확인 카드/포지션 2021,2022,2023,2025"},"pos":"SS","contact":46,"power":62,"speed":59,"rankCardKey":"[\"한화\",\"'26 박정현\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":80,"fieldReaction":75,"catching":67,"throwPower":87,"fieldRange":85},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k50709-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":59}},{"id":"r0224","name":"황영묵","club":"c06","isP":false,"hand":"L","age":28,"positions":["1B","2B"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션","2B":"과거 확인 카드/포지션 2024,2025"},"pos":"1B","contact":60,"power":50,"speed":36,"rankCardKey":"[\"한화\",\"'26 황영묵\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":79,"fieldReaction":69,"catching":67,"throwPower":73,"fieldRange":78},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k54795-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":36}},{"id":"r0225","name":"권광민","club":"c06","isP":false,"hand":"L","age":30,"positions":["LF","1B"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2022,2023,2024","1B":"과거 확인 카드/포지션 2025"},"pos":"LF","contact":60,"power":50,"speed":47,"rankCardKey":"[\"한화\",\"'26 권광민\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":73,"fieldReaction":63,"catching":67,"throwPower":79,"fieldRange":78},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52769-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":47}},{"id":"r0226","name":"김태연","club":"c06","isP":false,"hand":"R","age":30,"positions":["1B","3B"],"fieldGames":{},"positionSources":{"1B":"과거 확인 카드/포지션 2023,2025","3B":"과거 확인 카드/포지션 2021,2022"},"pos":"1B","contact":58,"power":56,"speed":49,"rankCardKey":"[\"한화\",\"'26 김태연\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":60,"fieldReaction":73,"catching":79,"throwPower":68,"fieldRange":57},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k66704-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":49}},{"id":"r0227","name":"페라자","club":"c06","isP":false,"hand":"S","age":29,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"positions":["RF"],"fieldGames":{"RF":{"games":116,"outs":2690,"source":"kbo"}},"positionSources":{"RF":"2026 수비 출전 기록"},"pos":"RF","contact":65,"power":66,"speed":46,"rankCardKey":"[\"한화\",\"'26 페라자\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":82,"fieldReaction":80,"catching":72,"throwPower":97,"fieldRange":76},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k54730-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":-0.009,"attempt":0.996,"baseSpeed":46}},{"id":"r0228","name":"유로결","club":"c06","isP":false,"hand":"R","age":27,"positions":["LF","CF"],"fieldGames":{},"positionSources":{"LF":"기존 주포지션","CF":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"LF","contact":60,"power":50,"speed":55,"rankCardKey":"[\"한화\",\"'26 유로결\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":69,"fieldReaction":76,"catching":57,"throwPower":65,"fieldRange":71},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k69766-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":55}},{"id":"r0229","name":"이원석","club":"c06","isP":false,"hand":"R","age":28,"positions":["RF","LF"],"fieldGames":{},"positionSources":{"RF":"기존 주포지션","LF":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"RF","contact":60,"power":50,"speed":56,"rankCardKey":"[\"한화\",\"'26 이원석\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":86,"fieldReaction":64,"catching":69,"throwPower":86,"fieldRange":75},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k68700-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":-0.0172,"attempt":0.989,"baseSpeed":56}},{"id":"r0230","name":"최인호","club":"c06","isP":false,"hand":"L","age":27,"positions":["CF"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2021,2023,2024"},"pos":"CF","contact":74,"power":49,"speed":65,"rankCardKey":"[\"한화\",\"'26 최인호\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":77,"fieldReaction":99,"catching":80,"throwPower":80,"fieldRange":91},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k50707-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":65}},{"id":"r0231","name":"문현빈","club":"c06","isP":false,"hand":"L","age":23,"positions":["LF","2B"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2023,2025","2B":"과거 확인 카드/포지션 2024"},"pos":"LF","contact":67,"power":58,"speed":54,"rankCardKey":"[\"한화\",\"'26 문현빈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":78,"fieldReaction":69,"catching":75,"throwPower":71,"fieldRange":74},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k53764-b",2026,"한화"]},"runningModel":{"floor":79,"bonus":0.0121,"attempt":1.004,"baseSpeed":54}},{"id":"r0232","name":"유민","club":"c06","isP":false,"hand":"R","age":24,"positions":["RF"],"fieldGames":{},"positionSources":{"RF":"기존 주포지션"},"pos":"RF","contact":58,"power":53,"speed":53,"rankCardKey":"[\"한화\",\"'26 유민\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":76,"fieldReaction":68,"catching":57,"throwPower":78,"fieldRange":66},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52765-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":53}},{"id":"r0233","name":"이진영","club":"c06","isP":false,"hand":"R","age":30,"positions":["CF"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"CF","contact":51,"power":46,"speed":65,"rankCardKey":"[\"한화\",\"'26 이진영\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":83,"fieldReaction":75,"catching":69,"throwPower":70,"fieldRange":86},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k66657-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":65}},{"id":"r0234","name":"오재원","club":"c06","isP":false,"hand":"L","age":20,"positions":["CF"],"fieldGames":{},"positionSources":{"CF":"기존 주포지션"},"pos":"CF","contact":58,"power":38,"speed":69,"rankCardKey":"[\"한화\",\"'26 오재원\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":98,"fieldReaction":82,"catching":75,"throwPower":71,"fieldRange":83},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k56754-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":69}},{"id":"r0235","name":"채은성","club":"c06","isP":false,"hand":"R","age":37,"positions":["1B"],"fieldGames":{},"positionSources":{"1B":"과거 확인 카드/포지션 2022,2023,2024,2025"},"pos":"1B","contact":65,"power":58,"speed":35,"rankCardKey":"[\"한화\",\"'26 채은성\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":61,"fieldReaction":66,"catching":68,"throwPower":65,"fieldRange":61},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k79192-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":35}},{"id":"r0236","name":"한지윤","club":"c06","isP":false,"hand":"R","age":21,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"기존 주포지션"},"pos":"LF","contact":53,"power":61,"speed":61,"rankCardKey":"[\"한화\",\"'26 한지윤\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":74,"fieldReaction":67,"catching":61,"throwPower":72,"fieldRange":78},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k55767-b",2026,"한화"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":61}},{"id":"r0237","name":"류현진","club":"c06","isP":true,"hand":"L","age":40,"pos":"P","role":"SP","control":77,"stuff":80,"velo":142,"stamina":85,"ars":["ff","ch","fc","cu"],"rankCardKey":"[\"한화\",\"'26 류현진\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":70,"tempo":90,"pickoff":77,"mental":79},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k76715-p",2026,"한화"]}},{"id":"r0238","name":"왕옌청","club":"c06","isP":true,"hand":"L","age":26,"foreignCategory":"asia","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":77,"stuff":80,"velo":144,"stamina":85,"ars":["ff","ft","sl","sw"],"rankCardKey":"[\"한화\",\"'26 왕옌청\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":81,"tempo":82,"pickoff":71,"mental":79},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56719-p",2026,"한화"]}},{"id":"r0239","name":"에르난데스","club":"c06","isP":true,"hand":"R","age":28,"foreignCategory":"ordinary","foreignStatus":"priorRelease","foreignStartYear":2026,"pos":"P","role":"SP","control":73,"stuff":75,"velo":147,"stamina":85,"ars":["ff","sl","ch","ft"],"rankCardKey":"[\"한화\",\"'26 에르난데스\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":64,"pickoff":66,"mental":64},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56712-p",2026,"한화"]}},{"id":"r0240","name":"박준영","club":"c06","isP":true,"hand":"R","age":25,"pos":"P","role":"SP","control":61,"stuff":62,"velo":144,"stamina":85,"ars":["ff","fk","sl","cu"],"rankCardKey":"[\"한화\",\"'26 박준영\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":70,"tempo":70,"pickoff":73,"mental":68},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"existing-rating"}}},{"id":"r0241","name":"박상원","club":"c06","isP":true,"hand":"R","age":33,"pos":"P","role":"RP","control":73,"stuff":76,"velo":146,"stamina":45,"ars":["ff","fk","sl"],"rankCardKey":"[\"한화\",\"'26 박상원\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":85,"tempo":73,"pickoff":68,"mental":85},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k67703-p",2026,"한화"]}},{"id":"r0242","name":"쿠싱","club":"c06","isP":true,"hand":"R","age":31,"foreignCategory":"ordinary","foreignStatus":"temporaryExpired","foreignStartYear":2026,"pos":"P","role":"RP","control":73,"stuff":76,"velo":148,"stamina":45,"ars":["ff","sw","ft","ch"],"rankCardKey":"[\"한화\",\"'26 쿠싱\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":82,"tempo":72,"pickoff":69,"mental":71},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56760-p",2026,"한화"]}},{"id":"r0243","name":"문동주","club":"c06","isP":true,"hand":"R","age":24,"pos":"P","role":"RP","control":71,"stuff":74,"velo":148,"stamina":45,"ars":["ff","fk","sl"],"rankCardKey":"[\"한화\",\"'26 문동주\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":70,"tempo":65,"pickoff":70,"mental":67},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k52701-p",2026,"한화"]}},{"id":"r0244","name":"윤산흠","club":"c06","isP":true,"hand":"R","age":28,"pos":"P","role":"RP","control":69,"stuff":71,"velo":146,"stamina":45,"ars":["ff","cu","sl"],"rankCardKey":"[\"한화\",\"'26 윤산흠\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":72,"pickoff":65,"mental":68},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k69213-p",2026,"한화"]}},{"id":"r0245","name":"현도훈","club":"c07","isP":true,"hand":"R","age":34,"pos":"P","role":"RP","control":74,"stuff":76,"velo":142,"stamina":45,"ars":["ff","fc","sl"],"rankCardKey":"[\"롯데\",\"'26 현도훈\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":87,"tempo":67,"pickoff":75,"mental":82},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k68260-p",2026,"롯데"]}},{"id":"r0246","name":"박세웅","club":"c07","isP":true,"hand":"R","age":32,"pos":"P","role":"SP","control":74,"stuff":76,"velo":145,"stamina":85,"ars":["ff","sl","sw","fk"],"rankCardKey":"[\"롯데\",\"'26 박세웅\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":80,"tempo":66,"pickoff":58,"mental":70},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k64021-p",2026,"롯데"]}},{"id":"r0247","name":"구승민","club":"c07","isP":true,"hand":"R","age":37,"pos":"P","role":"RP","control":62,"stuff":62,"velo":143,"stamina":50,"ars":["fk","ff","sl"],"rankCardKey":"[\"롯데\",\"'26 구승민\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":53,"pickoff":72,"mental":61},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k63543-p",2026,"롯데"]}},{"id":"r0248","name":"김원중","club":"c07","isP":true,"hand":"R","age":34,"pos":"P","role":"RP","control":73,"stuff":75,"velo":146,"stamina":45,"ars":["fk","ff","sl","cu"],"rankCardKey":"[\"롯데\",\"'26 김원중\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":85,"tempo":74,"pickoff":76,"mental":77},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k62528-p",2026,"롯데"]}},{"id":"r0249","name":"박정민","club":"c07","isP":true,"hand":"R","age":24,"pos":"P","role":"RP","control":78,"stuff":81,"velo":146,"stamina":45,"ars":["ff","ch","sl"],"rankCardKey":"[\"롯데\",\"'26 박정민\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":80,"tempo":78,"pickoff":70,"mental":74},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56536-p",2026,"롯데"]}},{"id":"r0250","name":"이이무라","club":"c07","isP":true,"hand":"R","age":29,"foreignCategory":"asia","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"RP","control":67,"stuff":69,"velo":149,"stamina":45,"ars":["sl","ff","fk"],"rankCardKey":"[\"롯데\",\"'26 이이무라\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":69,"tempo":70,"pickoff":77,"mental":67},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56503-p",2026,"롯데"]}},{"id":"r0251","name":"이영재","club":"c07","isP":true,"hand":"L","age":21,"pos":"P","role":"RP","control":62,"stuff":62,"velo":144,"stamina":50,"ars":["ff","sl"],"rankCardKey":"[\"롯데\",\"'26 이영재\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":74,"tempo":53,"pickoff":73,"mental":65},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55503-p",2026,"롯데"]}},{"id":"r0252","name":"김기준","club":"c07","isP":true,"hand":"R","age":23,"pos":"P","role":"RP","control":62,"stuff":62,"velo":142,"stamina":50,"ars":["sl","ff","cu"],"rankCardKey":"[\"롯데\",\"'26 김기준\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":72,"pickoff":77,"mental":64},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k53540-p",2026,"롯데"]}},{"id":"r0253","name":"이준서","club":"c07","isP":true,"hand":"R","age":21,"pos":"P","role":"RP","control":62,"stuff":62,"velo":144,"stamina":50,"ars":["ff","cu"],"rankCardKey":"[\"롯데\",\"'26 이준서\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":62,"tempo":55,"pickoff":68,"mental":71},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56554-p",2026,"롯데"]}},{"id":"r0254","name":"최준용","club":"c07","isP":true,"hand":"R","age":26,"pos":"P","role":"RP","control":78,"stuff":81,"velo":148,"stamina":45,"ars":["ff","ch","sl"],"rankCardKey":"[\"롯데\",\"'26 최준용\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":79,"tempo":73,"pickoff":77,"mental":78},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k50556-p",2026,"롯데"]}},{"id":"r0255","name":"박준우","club":"c07","isP":true,"hand":"R","age":22,"pos":"P","role":"RP","control":72,"stuff":74,"velo":144,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"롯데\",\"'26 박준우\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":61,"tempo":63,"pickoff":71,"mental":74},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k54503-p",2026,"롯데"]}},{"id":"r0256","name":"송재영","club":"c07","isP":true,"hand":"L","age":25,"pos":"P","role":"RP","control":62,"stuff":62,"velo":140,"stamina":50,"ars":["sl","fk","ff"],"rankCardKey":"[\"롯데\",\"'26 송재영\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":62,"pickoff":69,"mental":62},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51594-p",2026,"롯데"]}},{"id":"r0257","name":"유강남","club":"c07","isP":false,"hand":"R","age":35,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"C","contact":60,"power":50,"speed":37,"rankCardKey":"[\"롯데\",\"'26 유강남\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":53,"fieldReaction":77,"catching":81,"throwPower":75,"fieldRange":55},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k61102-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":37}},{"id":"r0258","name":"손성빈","club":"c07","isP":false,"hand":"R","age":25,"positions":["C"],"fieldGames":{"C":{"games":129,"outs":2752,"source":"kbo"}},"positionSources":{"C":"2026 수비 출전 기록"},"pos":"C","contact":58,"power":49,"speed":38,"rankCardKey":"[\"롯데\",\"'26 손성빈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":56,"fieldReaction":79,"catching":99,"throwPower":96,"fieldRange":55},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"position-prior"},"seasonRef":["k51528-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":38}},{"id":"r0259","name":"박건우","club":"c07","isP":false,"hand":"R","age":24,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2025"},"pos":"C","contact":60,"power":50,"speed":29,"rankCardKey":"[\"롯데\",\"'26 박건우\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":59,"fieldReaction":69,"catching":76,"throwPower":67,"fieldRange":54},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k55509-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":29}},{"id":"r0260","name":"전민재","club":"c07","isP":false,"hand":"R","age":28,"positions":["SS","3B","2B"],"fieldGames":{"SS":{"games":139,"outs":3363,"source":"kbo"}},"positionSources":{"SS":"2026 수비 출전 기록","2B":"과거 확인 카드/포지션 2021","3B":"과거 확인 카드/포지션 2023"},"pos":"SS","contact":60,"power":49,"speed":63,"rankCardKey":"[\"롯데\",\"'26 전민재\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":76,"fieldReaction":99,"catching":88,"throwPower":97,"fieldRange":88},"source":{"acceleration":"existing-rating","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k68205-b",2026,"롯데"]},"runningModel":{"floor":80,"bonus":0.0032,"attempt":1.015,"baseSpeed":63}},{"id":"r0261","name":"고승민","club":"c07","isP":false,"hand":"L","age":27,"positions":["2B","1B","RF"],"fieldGames":{},"positionSources":{"2B":"과거 확인 카드/포지션 2024,2025","RF":"과거 확인 카드/포지션 2022","1B":"과거 확인 카드/포지션 2023"},"pos":"2B","contact":65,"power":64,"speed":52,"rankCardKey":"[\"롯데\",\"'26 고승민\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":78,"fieldReaction":87,"catching":77,"throwPower":58,"fieldRange":80},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k69517-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":52}},{"id":"r0262","name":"한동희","club":"c07","isP":false,"hand":"R","age":28,"positions":["3B"],"fieldGames":{},"positionSources":{"3B":"과거 확인 카드/포지션 2021,2022,2023,2024"},"pos":"3B","contact":69,"power":79,"speed":39,"rankCardKey":"[\"롯데\",\"'26 한동희\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":64,"fieldReaction":81,"catching":74,"throwPower":86,"fieldRange":67},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k68525-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":39}},{"id":"r0263","name":"김세민","club":"c07","isP":false,"hand":"R","age":24,"positions":["2B"],"fieldGames":{},"positionSources":{"2B":"과거 확인 카드/포지션 2022"},"pos":"2B","contact":60,"power":50,"speed":55,"rankCardKey":"[\"롯데\",\"'26 김세민\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":66,"fieldReaction":77,"catching":69,"throwPower":64,"fieldRange":68},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52514-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":55}},{"id":"r0264","name":"나승엽","club":"c07","isP":false,"hand":"L","age":25,"positions":["1B","3B"],"fieldGames":{},"positionSources":{"1B":"과거 확인 카드/포지션 2024,2025","3B":"과거 확인 카드/포지션 2021"},"pos":"1B","contact":65,"power":51,"speed":41,"rankCardKey":"[\"롯데\",\"'26 나승엽\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":64,"fieldReaction":78,"catching":74,"throwPower":57,"fieldRange":60},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k51551-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":41}},{"id":"r0265","name":"노진혁","club":"c07","isP":false,"hand":"L","age":38,"positions":["2B","3B","SS"],"fieldGames":{},"positionSources":{"2B":"기존 주포지션","SS":"과거 확인 카드/포지션 2021,2023,2024","3B":"과거 확인 카드/포지션 2022"},"pos":"2B","contact":60,"power":50,"speed":58,"rankCardKey":"[\"롯데\",\"'26 노진혁\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":64,"fieldReaction":91,"catching":88,"throwPower":73,"fieldRange":85},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k62931-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":58}},{"id":"r0266","name":"박승욱","club":"c07","isP":false,"hand":"L","age":35,"positions":["1B","2B","SS"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션","2B":"과거 확인 카드/포지션 2021,2023","SS":"과거 확인 카드/포지션 2022,2024,2025"},"pos":"1B","contact":60,"power":50,"speed":46,"rankCardKey":"[\"롯데\",\"'26 박승욱\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":70,"fieldReaction":90,"catching":80,"throwPower":86,"fieldRange":81},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k62802-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":46}},{"id":"r0267","name":"한태양","club":"c07","isP":false,"hand":"R","age":24,"positions":["2B","SS"],"fieldGames":{},"positionSources":{"2B":"과거 확인 카드/포지션 2025","SS":"과거 확인 카드/포지션 2022"},"pos":"2B","contact":49,"power":41,"speed":66,"rankCardKey":"[\"롯데\",\"'26 한태양\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":86,"fieldReaction":73,"catching":73,"throwPower":76,"fieldRange":82},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52568-b",2026,"롯데"]},"runningModel":{"floor":81,"bonus":0.0245,"attempt":1.023,"baseSpeed":66}},{"id":"r0268","name":"박찬형","club":"c07","isP":false,"hand":"L","age":25,"positions":["1B","3B"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션","3B":"과거 확인 카드/포지션 2025"},"pos":"1B","contact":60,"power":50,"speed":34,"rankCardKey":"[\"롯데\",\"'26 박찬형\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":72,"fieldReaction":82,"catching":65,"throwPower":75,"fieldRange":74},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k55530-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":34}},{"id":"r0269","name":"황성빈","club":"c07","isP":false,"hand":"L","age":30,"positions":["CF"],"fieldGames":{"CF":{"games":113,"outs":2496,"source":"kbo"}},"positionSources":{"CF":"2026 수비 출전 기록"},"pos":"CF","contact":65,"power":37,"speed":59,"rankCardKey":"[\"롯데\",\"'26 황성빈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":99,"fieldReaction":82,"catching":78,"throwPower":81,"fieldRange":96},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k50500-b",2026,"롯데"]},"runningModel":{"floor":96,"bonus":0.0174,"attempt":1.35,"baseSpeed":59}},{"id":"r0270","name":"조세진","club":"c07","isP":false,"hand":"R","age":24,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2022,2025"},"pos":"LF","contact":60,"power":50,"speed":63,"rankCardKey":"[\"롯데\",\"'26 조세진\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":71,"fieldReaction":71,"catching":71,"throwPower":70,"fieldRange":74},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52516-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":63}},{"id":"r0271","name":"레이예스","club":"c07","isP":false,"hand":"S","age":33,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2024,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2024,2025"},"pos":"LF","contact":88,"power":61,"speed":54,"rankCardKey":"[\"롯데\",\"'26 레이예스\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":76,"fieldReaction":70,"catching":64,"throwPower":66,"fieldRange":74},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k54529-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":54}},{"id":"r0272","name":"김동혁","club":"c07","isP":false,"hand":"L","age":27,"positions":["CF","LF"],"fieldGames":{},"positionSources":{"CF":"기존 주포지션","LF":"과거 확인 카드/포지션 2023,2024,2025"},"pos":"CF","contact":60,"power":50,"speed":62,"rankCardKey":"[\"롯데\",\"'26 김동혁\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":82,"fieldReaction":72,"catching":60,"throwPower":78,"fieldRange":80},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52504-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":62}},{"id":"r0273","name":"장두성","club":"c07","isP":false,"hand":"L","age":28,"positions":["CF"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"CF","contact":62,"power":37,"speed":59,"rankCardKey":"[\"롯데\",\"'26 장두성\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":94,"fieldReaction":75,"catching":78,"throwPower":78,"fieldRange":88},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k68507-b",2026,"롯데"]},"runningModel":{"floor":87,"bonus":0.0164,"attempt":1.09,"baseSpeed":59}},{"id":"r0274","name":"전준우","club":"c07","isP":false,"hand":"R","age":41,"positions":["RF","LF","CF"],"fieldGames":{},"positionSources":{"RF":"기존 주포지션","CF":"과거 확인 카드/포지션 2021","LF":"과거 확인 카드/포지션 2022"},"pos":"RF","contact":60,"power":50,"speed":54,"rankCardKey":"[\"롯데\",\"'26 전준우\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":79,"fieldReaction":68,"catching":58,"throwPower":72,"fieldRange":69},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k78513-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":54}},{"id":"r0275","name":"윤동희","club":"c07","isP":false,"hand":"R","age":24,"positions":["RF","1B"],"fieldGames":{},"positionSources":{"RF":"과거 확인 카드/포지션 2023,2024,2025","1B":"과거 확인 카드/포지션 2022"},"pos":"RF","contact":46,"power":49,"speed":56,"rankCardKey":"[\"롯데\",\"'26 윤동희\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":71,"fieldReaction":69,"catching":67,"throwPower":90,"fieldRange":73},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52591-b",2026,"롯데"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":56}},{"id":"r0276","name":"로드리게스","club":"c07","isP":true,"hand":"R","age":29,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":75,"stuff":78,"velo":150,"stamina":85,"ars":["ff","sw","fc","cu"],"rankCardKey":"[\"롯데\",\"'26 로드리게스\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":81,"tempo":76,"pickoff":81,"mental":71},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56531-p",2026,"롯데"]}},{"id":"r0277","name":"나균안","club":"c07","isP":true,"hand":"R","age":29,"pos":"P","role":"SP","control":76,"stuff":78,"velo":143,"stamina":85,"ars":["ff","fk","fc","sl"],"rankCardKey":"[\"롯데\",\"'26 나균안\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":75,"pickoff":70,"mental":79},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k67539-p",2026,"롯데"]}},{"id":"r0278","name":"김진욱","club":"c07","isP":true,"hand":"L","age":25,"pos":"P","role":"SP","control":76,"stuff":79,"velo":145,"stamina":85,"ars":["ff","sl","cu","ch"],"rankCardKey":"[\"롯데\",\"'26 김진욱\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":67,"tempo":71,"pickoff":81,"mental":68},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51516-p",2026,"롯데"]}},{"id":"r0279","name":"비슬리","club":"c07","isP":true,"hand":"R","age":32,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":72,"stuff":75,"velo":149,"stamina":85,"ars":["ff","sw","fc","fk"],"rankCardKey":"[\"롯데\",\"'26 비슬리\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":73,"tempo":74,"pickoff":76,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56523-p",2026,"롯데"]}},{"id":"r0280","name":"이진하","club":"c07","isP":true,"hand":"R","age":23,"pos":"P","role":"RP","control":82,"stuff":86,"velo":144,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"롯데\",\"'26 이진하\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":67,"tempo":71,"pickoff":83,"mental":87},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k53562-p",2026,"롯데"]}},{"id":"r0281","name":"이민석","club":"c07","isP":true,"hand":"R","age":24,"pos":"P","role":"SP","control":67,"stuff":69,"velo":148,"stamina":85,"ars":["ff","sl","cu","fk"],"rankCardKey":"[\"롯데\",\"'26 이민석\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":64,"tempo":75,"pickoff":64,"mental":72},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k52530-p",2026,"롯데"]}},{"id":"r0282","name":"김강현","club":"c07","isP":true,"hand":"R","age":32,"pos":"P","role":"RP","control":75,"stuff":77,"velo":142,"stamina":45,"ars":["sl","ff","ch"],"rankCardKey":"[\"롯데\",\"'26 김강현\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":66,"pickoff":74,"mental":75},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k65522-p",2026,"롯데"]}},{"id":"r0283","name":"정철원","club":"c07","isP":true,"hand":"R","age":28,"pos":"P","role":"RP","control":64,"stuff":66,"velo":144,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"롯데\",\"'26 정철원\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":73,"tempo":61,"pickoff":64,"mental":66},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k68242-p",2026,"롯데"]}},{"id":"r0284","name":"이건욱","club":"c08","isP":true,"hand":"R","age":32,"pos":"P","role":"RP","control":81,"stuff":84,"velo":143,"stamina":45,"ars":["ff","fk","sl"],"rankCardKey":"[\"SSG\",\"'26 이건욱\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":68,"tempo":72,"pickoff":82,"mental":71},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k64861-p",2026,"SSG"]}},{"id":"r0285","name":"조병현","club":"c08","isP":true,"hand":"R","age":25,"pos":"P","role":"RP","control":84,"stuff":88,"velo":144,"stamina":45,"ars":["ff","fk","cu"],"rankCardKey":"[\"SSG\",\"'26 조병현\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":80,"tempo":72,"pickoff":75,"mental":78},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51897-p",2026,"SSG"]}},{"id":"r0286","name":"전영준","club":"c08","isP":true,"hand":"R","age":25,"pos":"P","role":"RP","control":70,"stuff":72,"velo":144,"stamina":45,"ars":["ff","fk","sl"],"rankCardKey":"[\"SSG\",\"'26 전영준\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":84,"tempo":65,"pickoff":69,"mental":66},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k52809-p",2026,"SSG"]}},{"id":"r0287","name":"최민준","club":"c08","isP":true,"hand":"R","age":28,"pos":"P","role":"SP","control":73,"stuff":75,"velo":140,"stamina":85,"ars":["ff","cu","ft","fc"],"rankCardKey":"[\"SSG\",\"'26 최민준\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":68,"tempo":76,"pickoff":75,"mental":65},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k68856-p",2026,"SSG"]}},{"id":"r0288","name":"아빌라","club":"c08","isP":true,"hand":"R","age":30,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":88,"stuff":92,"velo":152,"stamina":85,"ars":["ft","fc","ff","ch"],"rankCardKey":"[\"SSG\",\"'26 아빌라\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":83,"tempo":83,"pickoff":77,"mental":74},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56801-p",2026,"SSG"]}},{"id":"r0289","name":"한두솔","club":"c08","isP":true,"hand":"L","age":30,"pos":"P","role":"RP","control":70,"stuff":72,"velo":144,"stamina":45,"ars":["ff","sl","cu"],"rankCardKey":"[\"SSG\",\"'26 한두솔\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":64,"tempo":82,"pickoff":76,"mental":74},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k68092-p",2026,"SSG"]}},{"id":"r0290","name":"김민준","club":"c08","isP":true,"hand":"R","age":21,"pos":"P","role":"SP","control":79,"stuff":82,"velo":142,"stamina":85,"ars":["ff","fk","sl","cu"],"rankCardKey":"[\"SSG\",\"'26 김민준\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":72,"pickoff":71,"mental":77},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56840-p",2026,"SSG"]}},{"id":"r0291","name":"문승원","club":"c08","isP":true,"hand":"R","age":38,"pos":"P","role":"RP","control":79,"stuff":82,"velo":145,"stamina":45,"ars":["ff","sl","ft"],"rankCardKey":"[\"SSG\",\"'26 문승원\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":80,"tempo":73,"pickoff":65,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k62869-p",2026,"SSG"]}},{"id":"r0292","name":"박시후","club":"c08","isP":true,"hand":"L","age":26,"pos":"P","role":"RP","control":67,"stuff":69,"velo":141,"stamina":45,"ars":["sl","ft","cu"],"rankCardKey":"[\"SSG\",\"'26 박시후\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":71,"pickoff":81,"mental":71},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k50812-p",2026,"SSG"]},"openingClub":"c03"},{"id":"r0293","name":"김도현","club":"c08","isP":true,"hand":"R","age":24,"pos":"P","role":"RP","control":62,"stuff":62,"velo":148,"stamina":50,"ars":["ff","sl","fk"],"rankCardKey":"[\"SSG\",\"'26 김도현\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":60,"tempo":74,"pickoff":63,"mental":59},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k52844-p",2026,"SSG"]}},{"id":"r0294","name":"이로운","club":"c08","isP":true,"hand":"R","age":23,"pos":"P","role":"SP","control":70,"stuff":71,"velo":147,"stamina":85,"ars":["ff","ch","sl","cu"],"rankCardKey":"[\"SSG\",\"'26 이로운\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":79,"tempo":74,"pickoff":64,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k53892-p",2026,"SSG"]}},{"id":"r0295","name":"조형우","club":"c08","isP":false,"hand":"R","age":25,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2022,2023,2024,2025"},"pos":"C","contact":58,"power":51,"speed":43,"rankCardKey":"[\"SSG\",\"'26 조형우\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":56,"fieldReaction":79,"catching":82,"throwPower":79,"fieldRange":52},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k51865-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":43}},{"id":"r0296","name":"신범수","club":"c08","isP":false,"hand":"L","age":29,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2022,2023,2024,2025"},"pos":"C","contact":55,"power":50,"speed":42,"rankCardKey":"[\"SSG\",\"'26 신범수\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":57,"fieldReaction":64,"catching":80,"throwPower":80,"fieldRange":53},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k66662-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":42}},{"id":"r0297","name":"이지영","club":"c08","isP":false,"hand":"R","age":41,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"C","contact":58,"power":42,"speed":30,"rankCardKey":"[\"SSG\",\"'26 이지영\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":56,"fieldReaction":82,"catching":70,"throwPower":77,"fieldRange":55},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k79456-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":30}},{"id":"r0298","name":"박성한","club":"c08","isP":false,"hand":"L","age":29,"positions":["SS"],"fieldGames":{"SS":{"games":143,"outs":3460,"source":"kbo"}},"positionSources":{"SS":"2026 수비 출전 기록"},"pos":"SS","contact":76,"power":44,"speed":56,"rankCardKey":"[\"SSG\",\"'26 박성한\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":81,"fieldReaction":99,"catching":87,"throwPower":81,"fieldRange":87},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k67893-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":56}},{"id":"r0299","name":"김민준","club":"c08","isP":false,"hand":"R","age":23,"positions":["1B"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션"},"pos":"1B","contact":55,"power":50,"speed":40,"rankCardKey":"[\"SSG\",\"'26 김민준(타)\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":75,"fieldReaction":66,"catching":66,"throwPower":70,"fieldRange":68},"source":{"acceleration":"position-prior","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"}}},{"id":"r0300","name":"안상현","club":"c08","isP":false,"hand":"R","age":30,"positions":["3B","1B","2B","SS"],"fieldGames":{"3B":{"games":60,"source":"race-lab"},"2B":{"games":22,"source":"race-lab"},"SS":{"games":15,"source":"race-lab"},"1B":{"games":1,"source":"race-lab"}},"positionSources":{"3B":"2026 수비 출전 기록","2B":"2026 수비 출전 기록","SS":"2026 수비 출전 기록","1B":"2026 수비 출전 기록"},"pos":"3B","contact":44,"power":44,"speed":53,"rankCardKey":"[\"SSG\",\"'26 안상현\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":79,"fieldReaction":73,"catching":71,"throwPower":75,"fieldRange":75},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k66864-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":-0.0143,"attempt":1.001,"baseSpeed":53}},{"id":"r0301","name":"고명준","club":"c08","isP":false,"hand":"R","age":25,"positions":["3B","1B","2B"],"fieldGames":{},"positionSources":{"3B":"기존 주포지션","2B":"과거 확인 카드/포지션 2021","1B":"과거 확인 카드/포지션 2023,2024,2025"},"pos":"3B","contact":58,"power":71,"speed":53,"rankCardKey":"[\"SSG\",\"'26 고명준\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":69,"fieldReaction":76,"catching":81,"throwPower":84,"fieldRange":71},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k51868-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":53}},{"id":"r0302","name":"김요셉","club":"c08","isP":false,"hand":"L","age":20,"positions":["SS"],"fieldGames":{},"positionSources":{"SS":"기존 주포지션"},"pos":"SS","contact":55,"power":50,"speed":63,"rankCardKey":"[\"SSG\",\"'26 김요셉\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":69,"fieldReaction":72,"catching":71,"throwPower":56,"fieldRange":69},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k56846-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":63}},{"id":"r0303","name":"전의산","club":"c08","isP":false,"hand":"L","age":27,"positions":["1B"],"fieldGames":{},"positionSources":{"1B":"과거 확인 카드/포지션 2023,2024"},"pos":"1B","contact":51,"power":64,"speed":47,"rankCardKey":"[\"SSG\",\"'26 전의산\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":57,"fieldReaction":73,"catching":84,"throwPower":72,"fieldRange":57},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k50820-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":47}},{"id":"r0304","name":"문상준","club":"c08","isP":false,"hand":"R","age":26,"positions":["1B","2B","SS"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션","SS":"과거 확인 카드/포지션 2022","2B":"과거 확인 카드/포지션 2023"},"pos":"1B","contact":55,"power":50,"speed":47,"rankCardKey":"[\"SSG\",\"'26 문상준\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":67,"fieldReaction":70,"catching":71,"throwPower":72,"fieldRange":63},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k50007-b",2026,"SSG"]}},{"id":"r0305","name":"안재연","club":"c08","isP":false,"hand":"L","age":24,"positions":["2B"],"fieldGames":{},"positionSources":{"2B":"기존 주포지션"},"pos":"2B","contact":55,"power":50,"speed":57,"rankCardKey":"[\"SSG\",\"'26 안재연\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":70,"fieldReaction":75,"catching":67,"throwPower":62,"fieldRange":78},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k56811-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":57}},{"id":"r0306","name":"홍대인","club":"c08","isP":false,"hand":"L","age":26,"positions":["3B","C"],"fieldGames":{},"positionSources":{"3B":"기존 주포지션","C":"과거 확인 카드/포지션 2025"},"pos":"3B","contact":49,"power":38,"speed":54,"rankCardKey":"[\"SSG\",\"'26 홍대인\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":78,"fieldReaction":78,"catching":82,"throwPower":76,"fieldRange":73},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k55897-b",2026,"SSG"]},"runningModel":{"floor":82,"bonus":0.0178,"attempt":1.03,"baseSpeed":54}},{"id":"r0307","name":"채현우","club":"c08","isP":false,"hand":"R","age":32,"positions":["RF"],"fieldGames":{},"positionSources":{"RF":"과거 확인 카드/포지션 2025"},"pos":"RF","contact":42,"power":41,"speed":54,"rankCardKey":"[\"SSG\",\"'26 채현우\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":93,"fieldReaction":57,"catching":56,"throwPower":78,"fieldRange":90},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k69804-b",2026,"SSG"]},"runningModel":{"floor":80,"bonus":0.006,"attempt":1.011,"baseSpeed":54}},{"id":"r0308","name":"에레디아","club":"c08","isP":false,"hand":"R","age":36,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2023,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2023,2024,2025"},"pos":"LF","contact":62,"power":66,"speed":53,"rankCardKey":"[\"SSG\",\"'26 에레디아\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":74,"fieldReaction":79,"catching":74,"throwPower":72,"fieldRange":68},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k53827-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":53}},{"id":"r0309","name":"김재환","club":"c08","isP":false,"hand":"L","age":39,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2021,2022"},"pos":"LF","contact":42,"power":72,"speed":46,"rankCardKey":"[\"SSG\",\"'26 김재환\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":59,"fieldReaction":56,"catching":64,"throwPower":63,"fieldRange":54},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k78224-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":46}},{"id":"r0310","name":"한유섬","club":"c08","isP":false,"hand":"L","age":38,"positions":["LF","RF"],"fieldGames":{},"positionSources":{"LF":"기존 주포지션","RF":"과거 확인 카드/포지션 2021,2023,2024,2025"},"pos":"LF","contact":55,"power":50,"speed":49,"rankCardKey":"[\"SSG\",\"'26 한유섬\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":70,"fieldReaction":78,"catching":70,"throwPower":69,"fieldRange":74},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k62895-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":49}},{"id":"r0311","name":"오태곤","club":"c08","isP":false,"hand":"R","age":36,"positions":["1B","LF"],"fieldGames":{},"positionSources":{"1B":"과거 확인 카드/포지션 2023,2024,2025","LF":"과거 확인 카드/포지션 2021"},"pos":"1B","contact":53,"power":53,"speed":41,"rankCardKey":"[\"SSG\",\"'26 오태곤\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":74,"fieldReaction":61,"catching":87,"throwPower":63,"fieldRange":67},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k60558-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":-0.0013,"attempt":0.993,"baseSpeed":41}},{"id":"r0312","name":"김정민","club":"c08","isP":false,"hand":"L","age":23,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"기존 주포지션"},"pos":"LF","contact":55,"power":50,"speed":62,"rankCardKey":"[\"SSG\",\"'26 김정민\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":76,"fieldReaction":71,"catching":73,"throwPower":81,"fieldRange":74},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k53865-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":62}},{"id":"r0313","name":"최지훈","club":"c08","isP":false,"hand":"L","age":30,"positions":["CF"],"fieldGames":{"CF":{"games":141,"outs":3588,"source":"kbo"}},"positionSources":{"CF":"2026 수비 출전 기록"},"pos":"CF","contact":51,"power":54,"speed":59,"rankCardKey":"[\"SSG\",\"'26 최지훈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":89,"fieldReaction":94,"catching":88,"throwPower":71,"fieldRange":99},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k50854-b",2026,"SSG"]},"runningModel":{"floor":86,"bonus":0.0198,"attempt":1.072,"baseSpeed":59}},{"id":"r0314","name":"임근우","club":"c08","isP":false,"hand":"R","age":28,"positions":["RF"],"fieldGames":{},"positionSources":{"RF":"과거 확인 카드/포지션 2025"},"pos":"RF","contact":49,"power":44,"speed":51,"rankCardKey":"[\"SSG\",\"'26 임근우\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":75,"fieldReaction":62,"catching":74,"throwPower":85,"fieldRange":70},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52807-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":51}},{"id":"r0315","name":"정준재","club":"c08","isP":false,"hand":"L","age":24,"positions":["2B"],"fieldGames":{"2B":{"games":129,"outs":3186,"source":"kbo"}},"positionSources":{"2B":"2026 수비 출전 기록"},"pos":"2B","contact":60,"power":38,"speed":66,"rankCardKey":"[\"SSG\",\"'26 정준재\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":92,"fieldReaction":76,"catching":80,"throwPower":72,"fieldRange":89},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k54812-b",2026,"SSG"]},"runningModel":{"floor":85,"bonus":-0.0055,"attempt":1.068,"baseSpeed":66}},{"id":"r0316","name":"최정","club":"c08","isP":false,"hand":"R","age":40,"positions":["3B"],"fieldGames":{},"positionSources":{"3B":"과거 확인 카드/포지션 2021,2023,2024"},"pos":"3B","contact":69,"power":85,"speed":47,"rankCardKey":"[\"SSG\",\"'26 최정\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":73,"fieldReaction":85,"catching":72,"throwPower":84,"fieldRange":66},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k75847-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":47}},{"id":"r0317","name":"김성욱","club":"c08","isP":false,"hand":"R","age":34,"positions":["RF"],"fieldGames":{},"positionSources":{"RF":"과거 확인 카드/포지션 2023,2024,2025"},"pos":"RF","contact":55,"power":49,"speed":46,"rankCardKey":"[\"SSG\",\"'26 김성욱\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":88,"fieldReaction":76,"catching":62,"throwPower":78,"fieldRange":72},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k62934-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":46}},{"id":"r0318","name":"마드리스","club":"c08","isP":false,"hand":"L","age":31,"foreignCategory":"ordinary","foreignStatus":"temporaryExpired","foreignStartYear":2026,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"기존 주포지션"},"pos":"LF","contact":39,"power":64,"speed":63,"rankCardKey":"[\"SSG\",\"'26 마드리스\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":70,"fieldReaction":68,"catching":56,"throwPower":78,"fieldRange":70},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k56813-b",2026,"SSG"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":63}},{"id":"r0319","name":"김민","club":"c08","isP":true,"hand":"R","age":28,"pos":"P","role":"RP","control":80,"stuff":83,"velo":144,"stamina":45,"ars":["ft","sl","ch"],"rankCardKey":"[\"SSG\",\"'26 김민\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":79,"tempo":70,"pickoff":83,"mental":84},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k68043-p",2026,"SSG"]}},{"id":"r0320","name":"화이트","club":"c08","isP":true,"hand":"R","age":33,"foreignCategory":"ordinary","foreignStatus":"priorRelease","foreignStartYear":2025,"pos":"P","role":"RP","control":76,"stuff":79,"velo":149,"stamina":45,"ars":["ff","cu","fc"],"rankCardKey":"[\"SSG\",\"'26 화이트\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":67,"tempo":67,"pickoff":74,"mental":71},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55855-p",2026,"SSG"]}},{"id":"r0321","name":"베니지아노","club":"c08","isP":true,"hand":"L","age":30,"foreignCategory":"ordinary","foreignStatus":"priorRelease","foreignStartYear":2026,"pos":"P","role":"SP","control":67,"stuff":69,"velo":147,"stamina":85,"ars":["ff","sw","ft","sl"],"rankCardKey":"[\"SSG\",\"'26 베니지아노\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":70,"tempo":73,"pickoff":67,"mental":73},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56841-p",2026,"SSG"]}},{"id":"r0322","name":"김건우","club":"c08","isP":true,"hand":"L","age":25,"pos":"P","role":"SP","control":66,"stuff":68,"velo":143,"stamina":85,"ars":["ff","sl","ch","cu"],"rankCardKey":"[\"SSG\",\"'26 김건우\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":85,"pickoff":78,"mental":65},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51867-p",2026,"SSG"]}},{"id":"r0323","name":"서진용","club":"c08","isP":true,"hand":"R","age":35,"pos":"P","role":"RP","control":73,"stuff":76,"velo":140,"stamina":45,"ars":["fk","ff","sl"],"rankCardKey":"[\"SSG\",\"'26 서진용\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":79,"tempo":69,"pickoff":67,"mental":80},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k61895-p",2026,"SSG"]}},{"id":"r0324","name":"노경은","club":"c08","isP":true,"hand":"R","age":43,"pos":"P","role":"RP","control":74,"stuff":76,"velo":146,"stamina":45,"ars":["ff","fk","sl","ft","cu"],"rankCardKey":"[\"SSG\",\"'26 노경은\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":74,"tempo":99,"pickoff":66,"mental":72},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k73211-p",2026,"SSG"]}},{"id":"r0325","name":"해치","club":"c08","isP":true,"hand":"R","age":33,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":68,"stuff":69,"velo":148,"stamina":85,"ars":["fc","sl","ff","sw"],"rankCardKey":"[\"SSG\",\"'26 해치\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":62,"tempo":72,"pickoff":66,"mental":65},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56855-p",2026,"SSG"]}},{"id":"r0326","name":"타케다","club":"c08","isP":true,"hand":"R","age":34,"foreignCategory":"asia","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":61,"stuff":62,"velo":142,"stamina":85,"ars":["ff","cu","ft","sl"],"rankCardKey":"[\"SSG\",\"'26 타케다\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":73,"tempo":79,"pickoff":66,"mental":72},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56823-p",2026,"SSG"]}},{"id":"r0327","name":"최용준","club":"c08","isP":true,"hand":"R","age":26,"pos":"P","role":"RP","control":57,"stuff":58,"velo":142,"stamina":45,"ars":["ff","ch","sl"],"rankCardKey":"[\"SSG\",\"'26 최용준\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":63,"tempo":60,"pickoff":56,"mental":57},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k50650-p",2026,"SSG"]}},{"id":"r0328","name":"토다","club":"c09","isP":true,"hand":"R","age":27,"foreignCategory":"asia","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":72,"stuff":74,"velo":145,"stamina":85,"ars":["ff","fc","fk","sl"],"rankCardKey":"[\"NC\",\"'26 토다\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":80,"tempo":82,"pickoff":73,"mental":72},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56911-p",2026,"NC"]}},{"id":"r0329","name":"임정호","club":"c09","isP":true,"hand":"L","age":37,"pos":"P","role":"RP","control":62,"stuff":62,"velo":136,"stamina":50,"ars":["sl","ft","sw"],"rankCardKey":"[\"NC\",\"'26 임정호\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":66,"tempo":65,"pickoff":70,"mental":65},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k63959-p",2026,"NC"]}},{"id":"r0330","name":"이준혁","club":"c09","isP":true,"hand":"R","age":24,"pos":"P","role":"RP","control":82,"stuff":86,"velo":145,"stamina":45,"ars":["ft","sw","sl"],"rankCardKey":"[\"NC\",\"'26 이준혁\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":87,"tempo":80,"pickoff":81,"mental":88},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k52992-p",2026,"NC"]}},{"id":"r0331","name":"신영우","club":"c09","isP":true,"hand":"R","age":23,"pos":"P","role":"RP","control":82,"stuff":85,"velo":150,"stamina":45,"ars":["sl","ff","fc"],"rankCardKey":"[\"NC\",\"'26 신영우\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":84,"tempo":68,"pickoff":73,"mental":81},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k53919-p",2026,"NC"]}},{"id":"r0332","name":"송명기","club":"c09","isP":true,"hand":"R","age":27,"pos":"P","role":"RP","control":64,"stuff":66,"velo":143,"stamina":45,"ars":["ff","sw","fk"],"rankCardKey":"[\"NC\",\"'26 송명기\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":68,"tempo":63,"pickoff":65,"mental":70},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k69962-p",2026,"NC"]}},{"id":"r0333","name":"손주환","club":"c09","isP":true,"hand":"R","age":25,"pos":"P","role":"RP","control":61,"stuff":62,"velo":146,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"NC\",\"'26 손주환\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":60,"tempo":57,"pickoff":68,"mental":77},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k54904-p",2026,"NC"]}},{"id":"r0334","name":"이용준","club":"c09","isP":true,"hand":"R","age":25,"pos":"P","role":"RP","control":78,"stuff":80,"velo":142,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"NC\",\"'26 이용준\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":78,"tempo":77,"pickoff":81,"mental":80},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k51948-p",2026,"NC"]}},{"id":"r0335","name":"전사민","club":"c09","isP":true,"hand":"R","age":28,"pos":"P","role":"RP","control":70,"stuff":72,"velo":146,"stamina":45,"ars":["ft","sw","fk"],"rankCardKey":"[\"NC\",\"'26 전사민\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":77,"tempo":69,"pickoff":69,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k69969-p",2026,"NC"]}},{"id":"r0336","name":"구창모","club":"c09","isP":true,"hand":"L","age":30,"pos":"P","role":"SP","control":77,"stuff":79,"velo":141,"stamina":85,"ars":["ff","sl","fk","cu"],"rankCardKey":"[\"NC\",\"'26 구창모\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":78,"pickoff":78,"mental":78},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k65933-p",2026,"NC"]}},{"id":"r0337","name":"배재환","club":"c09","isP":true,"hand":"R","age":32,"pos":"P","role":"RP","control":73,"stuff":75,"velo":145,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"NC\",\"'26 배재환\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":80,"tempo":69,"pickoff":80,"mental":78},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k64995-p",2026,"NC"]}},{"id":"r0338","name":"안중열","club":"c09","isP":false,"hand":"R","age":32,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"C","contact":58,"power":45,"speed":46,"rankCardKey":"[\"NC\",\"'26 안중열\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":51,"fieldReaction":82,"catching":99,"throwPower":90,"fieldRange":55},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"position-prior"},"seasonRef":["k64022-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":46}},{"id":"r0339","name":"김형준","club":"c09","isP":false,"hand":"R","age":28,"positions":["C"],"fieldGames":{"C":{"games":128,"outs":2675,"source":"kbo"}},"positionSources":{"C":"2026 수비 출전 기록"},"pos":"C","contact":53,"power":62,"speed":44,"rankCardKey":"[\"NC\",\"'26 김형준\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":55,"fieldReaction":84,"catching":99,"throwPower":91,"fieldRange":61},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"position-prior"},"seasonRef":["k68912-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":44}},{"id":"r0340","name":"박민우","club":"c09","isP":false,"hand":"L","age":34,"positions":["2B"],"fieldGames":{"2B":{"games":121,"outs":2781,"source":"kbo"}},"positionSources":{"2B":"2026 수비 출전 기록"},"pos":"2B","contact":74,"power":47,"speed":84,"rankCardKey":"[\"NC\",\"'26 박민우\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":99,"fieldReaction":85,"catching":87,"throwPower":77,"fieldRange":92},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k62907-b",2026,"NC"]},"runningModel":{"floor":95,"bonus":0.0122,"attempt":1.288,"baseSpeed":84}},{"id":"r0341","name":"오태양","club":"c09","isP":false,"hand":"R","age":25,"positions":["CF","SS"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2022,2023,2025","SS":"과거 확인 카드/포지션 2021"},"pos":"CF","contact":72,"power":41,"speed":73,"rankCardKey":"[\"NC\",\"'26 오태양\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":82,"fieldReaction":86,"catching":84,"throwPower":71,"fieldRange":91},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k51996-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":73}},{"id":"r0342","name":"김주원","club":"c09","isP":false,"hand":"S","age":25,"positions":["SS","2B"],"fieldGames":{"SS":{"games":129,"outs":3233,"source":"kbo"}},"positionSources":{"SS":"2026 수비 출전 기록","2B":"과거 확인 카드/포지션 2021"},"pos":"SS","contact":62,"power":63,"speed":72,"rankCardKey":"[\"NC\",\"'26 김주원\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":87,"fieldReaction":99,"catching":78,"throwPower":91,"fieldRange":91},"source":{"acceleration":"existing-rating","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k51907-b",2026,"NC"]},"runningModel":{"floor":91,"bonus":0.0049,"attempt":1.151,"baseSpeed":72}},{"id":"r0343","name":"신재인","club":"c09","isP":false,"hand":"R","age":20,"positions":["3B"],"fieldGames":{},"positionSources":{"3B":"기존 주포지션"},"pos":"3B","contact":58,"power":50,"speed":55,"rankCardKey":"[\"NC\",\"'26 신재인\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":71,"fieldReaction":68,"catching":64,"throwPower":76,"fieldRange":70},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k56909-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":55}},{"id":"r0344","name":"홍종표","club":"c09","isP":false,"hand":"L","age":27,"positions":["2B"],"fieldGames":{},"positionSources":{"2B":"과거 확인 카드/포지션 2023,2025"},"pos":"2B","contact":58,"power":50,"speed":59,"rankCardKey":"[\"NC\",\"'26 홍종표\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":73,"fieldReaction":64,"catching":70,"throwPower":71,"fieldRange":75},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k50600-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":59}},{"id":"r0345","name":"김한별","club":"c09","isP":false,"hand":"R","age":26,"positions":["3B","2B","SS"],"fieldGames":{},"positionSources":{"3B":"기존 주포지션","SS":"과거 확인 카드/포지션 2022,2023,2024","2B":"과거 확인 카드/포지션 2025"},"pos":"3B","contact":42,"power":37,"speed":41,"rankCardKey":"[\"NC\",\"'26 김한별\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":68,"fieldReaction":79,"catching":63,"throwPower":68,"fieldRange":71},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k50902-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":41}},{"id":"r0346","name":"최정원","club":"c09","isP":false,"hand":"L","age":27,"positions":["CF","2B"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2024,2025","2B":"과거 확인 카드/포지션 2021,2023"},"pos":"CF","contact":55,"power":37,"speed":70,"rankCardKey":"[\"NC\",\"'26 최정원\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":92,"fieldReaction":73,"catching":68,"throwPower":78,"fieldRange":91},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k69992-b",2026,"NC"]},"runningModel":{"floor":89,"bonus":0.0028,"attempt":1.127,"baseSpeed":70}},{"id":"r0347","name":"도태훈","club":"c09","isP":false,"hand":"L","age":34,"positions":["3B","1B","2B"],"fieldGames":{},"positionSources":{"3B":"과거 확인 카드/포지션 2021,2022,2023","1B":"과거 확인 카드/포지션 2024","2B":"과거 확인 카드/포지션 2025"},"pos":"3B","contact":30,"power":38,"speed":50,"rankCardKey":"[\"NC\",\"'26 도태훈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":64,"fieldReaction":63,"catching":65,"throwPower":70,"fieldRange":69},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k66965-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":50}},{"id":"r0348","name":"한재환","club":"c09","isP":false,"hand":"R","age":26,"positions":["SS","2B"],"fieldGames":{},"positionSources":{"SS":"기존 주포지션","2B":"과거 확인 카드/포지션 2024,2025"},"pos":"SS","contact":58,"power":50,"speed":53,"rankCardKey":"[\"NC\",\"'26 한재환\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":67,"fieldReaction":68,"catching":73,"throwPower":67,"fieldRange":68},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k50903-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":53}},{"id":"r0349","name":"김휘집","club":"c09","isP":false,"hand":"R","age":25,"positions":["3B","2B","SS"],"fieldGames":{},"positionSources":{"3B":"과거 확인 카드/포지션 2025","2B":"과거 확인 카드/포지션 2021","SS":"과거 확인 카드/포지션 2022,2023,2024"},"pos":"3B","contact":60,"power":65,"speed":40,"rankCardKey":"[\"NC\",\"'26 김휘집\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":72,"fieldReaction":90,"catching":84,"throwPower":93,"fieldRange":81},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k51344-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0.0009,"attempt":1,"baseSpeed":40}},{"id":"r0350","name":"블레인","club":"c09","isP":false,"hand":"R","age":30,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"positions":["2B"],"fieldGames":{},"positionSources":{"2B":"기존 주포지션"},"pos":"2B","contact":58,"power":50,"speed":53,"rankCardKey":"[\"NC\",\"'26 블레인\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":72,"fieldReaction":73,"catching":75,"throwPower":74,"fieldRange":72},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k56950-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":53}},{"id":"r0351","name":"천재환","club":"c09","isP":false,"hand":"R","age":33,"positions":["CF"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2022,2023,2024,2025"},"pos":"CF","contact":67,"power":51,"speed":77,"rankCardKey":"[\"NC\",\"'26 천재환\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":93,"fieldReaction":76,"catching":74,"throwPower":86,"fieldRange":88},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k67905-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":-0.02,"attempt":0.991,"baseSpeed":77}},{"id":"r0352","name":"한석현","club":"c09","isP":false,"hand":"L","age":33,"positions":["RF"],"fieldGames":{},"positionSources":{"RF":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"RF","contact":58,"power":45,"speed":60,"rankCardKey":"[\"NC\",\"'26 한석현\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":83,"fieldReaction":62,"catching":61,"throwPower":83,"fieldRange":76},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k64101-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":60}},{"id":"r0353","name":"권희동","club":"c09","isP":false,"hand":"R","age":37,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"LF","contact":46,"power":47,"speed":53,"rankCardKey":"[\"NC\",\"'26 권희동\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":72,"fieldReaction":68,"catching":73,"throwPower":59,"fieldRange":69},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k63963-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":53}},{"id":"r0354","name":"박건우","club":"c09","isP":false,"hand":"R","age":37,"positions":["LF","RF"],"fieldGames":{},"positionSources":{"LF":"기존 주포지션","RF":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"LF","contact":69,"power":66,"speed":45,"rankCardKey":"[\"NC\",\"'26 박건우\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":63,"fieldReaction":62,"catching":64,"throwPower":56,"fieldRange":62},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k79215-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":-0.0115,"attempt":0.99,"baseSpeed":45}},{"id":"r0355","name":"고준휘","club":"c09","isP":false,"hand":"L","age":20,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"기존 주포지션"},"pos":"LF","contact":44,"power":48,"speed":62,"rankCardKey":"[\"NC\",\"'26 고준휘\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":72,"fieldReaction":65,"catching":70,"throwPower":66,"fieldRange":65},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k56949-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":62}},{"id":"r0356","name":"박시원","club":"c09","isP":false,"hand":"L","age":26,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"기존 주포지션"},"pos":"LF","contact":58,"power":50,"speed":57,"rankCardKey":"[\"NC\",\"'26 박시원(타)\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":76,"fieldReaction":78,"catching":76,"throwPower":79,"fieldRange":80},"source":{"acceleration":"position-prior","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"}}},{"id":"r0357","name":"이우성","club":"c09","isP":false,"hand":"R","age":33,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2021,2022,2023,2025"},"pos":"LF","contact":67,"power":48,"speed":62,"rankCardKey":"[\"NC\",\"'26 이우성\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":82,"fieldReaction":70,"catching":67,"throwPower":61,"fieldRange":75},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k63260-b",2026,"NC"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":62}},{"id":"r0358","name":"라일리","club":"c09","isP":true,"hand":"R","age":31,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2025,"pos":"P","role":"SP","control":83,"stuff":86,"velo":148,"stamina":85,"ars":["ff","fk","sl","cu"],"rankCardKey":"[\"NC\",\"'26 라일리\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":76,"tempo":79,"pickoff":80,"mental":83},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55903-p",2026,"NC"]}},{"id":"r0359","name":"테일러","club":"c09","isP":true,"hand":"R","age":32,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":73,"stuff":76,"velo":147,"stamina":85,"ars":["ff","sw","ft","ch"],"rankCardKey":"[\"NC\",\"'26 테일러\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":76,"tempo":74,"pickoff":72,"mental":75},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56966-p",2026,"NC"]}},{"id":"r0360","name":"신민혁","club":"c09","isP":true,"hand":"R","age":28,"pos":"P","role":"SP","control":73,"stuff":76,"velo":135,"stamina":85,"ars":["fc","ch","ff","fk"],"rankCardKey":"[\"NC\",\"'26 신민혁\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":74,"tempo":70,"pickoff":62,"mental":66},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k68902-p",2026,"NC"]}},{"id":"r0361","name":"김영규","club":"c09","isP":true,"hand":"L","age":27,"pos":"P","role":"RP","control":77,"stuff":80,"velo":143,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"NC\",\"'26 김영규\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":61,"pickoff":79,"mental":79},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k68900-p",2026,"NC"]}},{"id":"r0362","name":"김태경","club":"c09","isP":true,"hand":"R","age":26,"pos":"P","role":"SP","control":69,"stuff":71,"velo":142,"stamina":85,"ars":["ff","sl","fk","cu"],"rankCardKey":"[\"NC\",\"'26 김태경\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":67,"tempo":76,"pickoff":62,"mental":69},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k50992-p",2026,"NC"]}},{"id":"r0363","name":"김태훈","club":"c09","isP":true,"hand":"R","age":21,"pos":"P","role":"RP","control":75,"stuff":77,"velo":147,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"NC\",\"'26 김태훈\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":69,"tempo":66,"pickoff":75,"mental":79},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55995-p",2026,"NC"]}},{"id":"r0364","name":"임지민","club":"c09","isP":true,"hand":"R","age":24,"pos":"P","role":"RP","control":70,"stuff":73,"velo":150,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"NC\",\"'26 임지민\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":65,"tempo":66,"pickoff":76,"mental":82},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k52902-p",2026,"NC"]}},{"id":"r0365","name":"원종해","club":"c09","isP":true,"hand":"R","age":22,"pos":"P","role":"RP","control":67,"stuff":69,"velo":140,"stamina":45,"ars":["ft","ch","cu"],"rankCardKey":"[\"NC\",\"'26 원종해\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":77,"tempo":75,"pickoff":72,"mental":67},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k54906-p",2026,"NC"]}},{"id":"r0366","name":"김진호","club":"c09","isP":true,"hand":"R","age":29,"pos":"P","role":"RP","control":67,"stuff":69,"velo":144,"stamina":45,"ars":["ff","ch","sl"],"rankCardKey":"[\"NC\",\"'26 김진호\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":68,"pickoff":69,"mental":69},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k67954-p",2026,"NC"]}},{"id":"r0367","name":"류진욱","club":"c09","isP":true,"hand":"R","age":31,"pos":"P","role":"RP","control":56,"stuff":56,"velo":146,"stamina":45,"ars":["ff","fk","fc"],"rankCardKey":"[\"NC\",\"'26 류진욱\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":63,"tempo":54,"pickoff":66,"mental":65},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k65949-p",2026,"NC"]}},{"id":"r0368","name":"고영표","club":"c10","isP":true,"hand":"R","age":36,"pos":"P","role":"SP","control":80,"stuff":83,"velo":133,"stamina":85,"ars":["yp","ft","cu","ff"],"rankCardKey":"[\"KT\",\"'26 고영표\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":88,"tempo":78,"pickoff":83,"mental":74},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k64001-p",2026,"KT"]}},{"id":"r0369","name":"스기모토","club":"c10","isP":true,"hand":"R","age":27,"foreignCategory":"asia","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"RP","control":68,"stuff":70,"velo":147,"stamina":45,"ars":["ff","fc","sl"],"rankCardKey":"[\"KT\",\"'26 스기모토\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":69,"tempo":76,"pickoff":68,"mental":72},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56011-p",2026,"KT"]}},{"id":"r0370","name":"우규민","club":"c10","isP":true,"hand":"R","age":42,"pos":"P","role":"RP","control":80,"stuff":83,"velo":136,"stamina":45,"ars":["ff","cu","fk"],"rankCardKey":"[\"KT\",\"'26 우규민\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":88,"tempo":68,"pickoff":73,"mental":84},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k73117-p",2026,"KT"]}},{"id":"r0371","name":"배제성","club":"c10","isP":true,"hand":"R","age":31,"pos":"P","role":"SP","control":82,"stuff":85,"velo":144,"stamina":85,"ars":["ff","sl","fk","cu"],"rankCardKey":"[\"KT\",\"'26 배제성\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":78,"tempo":79,"pickoff":63,"mental":75},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k65516-p",2026,"KT"]}},{"id":"r0372","name":"김민수","club":"c10","isP":true,"hand":"R","age":35,"pos":"P","role":"RP","control":69,"stuff":71,"velo":141,"stamina":45,"ars":["ff","sl","ch"],"rankCardKey":"[\"KT\",\"'26 김민수\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":70,"tempo":62,"pickoff":67,"mental":75},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k65048-p",2026,"KT"]}},{"id":"r0373","name":"소형준","club":"c10","isP":true,"hand":"R","age":26,"pos":"P","role":"SP","control":81,"stuff":84,"velo":144,"stamina":85,"ars":["ft","fc","ch","cu"],"rankCardKey":"[\"KT\",\"'26 소형준\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":74,"tempo":75,"pickoff":84,"mental":85},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k50030-p",2026,"KT"]}},{"id":"r0374","name":"이상동","club":"c10","isP":true,"hand":"R","age":32,"pos":"P","role":"RP","control":62,"stuff":63,"velo":141,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"KT\",\"'26 이상동\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":65,"tempo":63,"pickoff":66,"mental":71},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k69054-p",2026,"KT"]}},{"id":"r0375","name":"주권","club":"c10","isP":true,"hand":"R","age":32,"pos":"P","role":"RP","control":76,"stuff":78,"velo":138,"stamina":45,"ars":["ft","ch","fk"],"rankCardKey":"[\"KT\",\"'26 주권\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":82,"tempo":71,"pickoff":77,"mental":78},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k65060-p",2026,"KT"]}},{"id":"r0376","name":"오원석","club":"c10","isP":true,"hand":"L","age":26,"pos":"P","role":"SP","control":70,"stuff":72,"velo":142,"stamina":85,"ars":["ff","ch","cu","sl"],"rankCardKey":"[\"KT\",\"'26 오원석\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":64,"tempo":85,"pickoff":73,"mental":79},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k50859-p",2026,"KT"]}},{"id":"r0377","name":"박영현","club":"c10","isP":true,"hand":"R","age":24,"pos":"P","role":"RP","control":84,"stuff":87,"velo":147,"stamina":45,"ars":["ff","sl","ch"],"rankCardKey":"[\"KT\",\"'26 박영현\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":79,"tempo":67,"pickoff":78,"mental":97},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k52060-p",2026,"KT"]}},{"id":"r0378","name":"김정운","club":"c10","isP":true,"hand":"R","age":23,"pos":"P","role":"RP","control":81,"stuff":84,"velo":139,"stamina":45,"ars":["ff","ch","sl"],"rankCardKey":"[\"KT\",\"'26 김정운\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":81,"tempo":72,"pickoff":83,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k53029-p",2026,"KT"]}},{"id":"r0379","name":"박지훈","club":"c10","isP":true,"hand":"R","age":20,"pos":"P","role":"RP","control":62,"stuff":62,"velo":144,"stamina":50,"ars":["sl","ff","ch"],"rankCardKey":"[\"KT\",\"'26 박지훈\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":64,"tempo":56,"pickoff":53,"mental":61},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56066-p",2026,"KT"]}},{"id":"r0380","name":"장성우","club":"c10","isP":false,"hand":"R","age":37,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2022,2023,2024,2025"},"pos":"C","contact":39,"power":65,"speed":47,"rankCardKey":"[\"KT\",\"'26 장성우\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":62,"fieldReaction":48,"catching":55,"throwPower":68,"fieldRange":56},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k78548-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":47}},{"id":"r0381","name":"조대현","club":"c10","isP":false,"hand":"R","age":28,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2022,2024,2025"},"pos":"C","contact":67,"power":43,"speed":36,"rankCardKey":"[\"KT\",\"'26 조대현\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":53,"fieldReaction":71,"catching":76,"throwPower":67,"fieldRange":51},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k68089-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":36}},{"id":"r0382","name":"한승택","club":"c10","isP":false,"hand":"R","age":33,"positions":["C"],"fieldGames":{"C":{"games":127,"outs":2529,"source":"kbo"}},"positionSources":{"C":"2026 수비 출전 기록"},"pos":"C","contact":49,"power":42,"speed":43,"rankCardKey":"[\"KT\",\"'26 한승택\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":57,"fieldReaction":84,"catching":93,"throwPower":86,"fieldRange":63},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"position-prior"},"seasonRef":["k63722-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":43}},{"id":"r0383","name":"강현우","club":"c10","isP":false,"hand":"R","age":26,"positions":["C"],"fieldGames":{},"positionSources":{"C":"과거 확인 카드/포지션 2023,2024,2025"},"pos":"C","contact":65,"power":50,"speed":44,"rankCardKey":"[\"KT\",\"'26 강현우\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":50,"fieldReaction":86,"catching":88,"throwPower":87,"fieldRange":50},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k50066-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":44}},{"id":"r0384","name":"허경민","club":"c10","isP":false,"hand":"R","age":37,"positions":["3B"],"fieldGames":{},"positionSources":{"3B":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"3B","contact":78,"power":44,"speed":56,"rankCardKey":"[\"KT\",\"'26 허경민\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":64,"fieldReaction":85,"catching":75,"throwPower":78,"fieldRange":75},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k79240-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":56}},{"id":"r0385","name":"문상철","club":"c10","isP":false,"hand":"R","age":36,"positions":["2B","1B"],"fieldGames":{},"positionSources":{"2B":"기존 주포지션","1B":"과거 확인 카드/포지션 2024,2025"},"pos":"2B","contact":65,"power":50,"speed":62,"rankCardKey":"[\"KT\",\"'26 문상철\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":63,"fieldReaction":65,"catching":60,"throwPower":68,"fieldRange":73},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k64007-b",2026,"KT"]}},{"id":"r0386","name":"힐리어드","club":"c10","isP":false,"hand":"L","age":33,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2026"},"pos":"LF","contact":69,"power":96,"speed":59,"rankCardKey":"[\"KT\",\"'26 힐리어드\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":77,"fieldReaction":78,"catching":82,"throwPower":81,"fieldRange":79},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k56034-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0.0033,"attempt":0.992,"baseSpeed":59}},{"id":"r0387","name":"오윤석","club":"c10","isP":false,"hand":"R","age":35,"positions":["3B","1B","2B"],"fieldGames":{},"positionSources":{"3B":"기존 주포지션","2B":"과거 확인 카드/포지션 2022,2024,2025","1B":"과거 확인 카드/포지션 2023"},"pos":"3B","contact":65,"power":50,"speed":55,"rankCardKey":"[\"KT\",\"'26 오윤석\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":70,"fieldReaction":78,"catching":68,"throwPower":68,"fieldRange":79},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k64504-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":55}},{"id":"r0388","name":"권동진","club":"c10","isP":false,"hand":"L","age":29,"positions":["SS","2B"],"fieldGames":{},"positionSources":{"SS":"과거 확인 카드/포지션 2025","2B":"과거 확인 카드/포지션 2022,2024"},"pos":"SS","contact":58,"power":42,"speed":54,"rankCardKey":"[\"KT\",\"'26 권동진\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":83,"fieldReaction":84,"catching":75,"throwPower":73,"fieldRange":83},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k51003-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":54}},{"id":"r0389","name":"장준원","club":"c10","isP":false,"hand":"R","age":32,"positions":["SS","3B","2B"],"fieldGames":{},"positionSources":{"SS":"과거 확인 카드/포지션 2023,2024,2025","3B":"과거 확인 카드/포지션 2021","2B":"과거 확인 카드/포지션 2022"},"pos":"SS","contact":39,"power":50,"speed":59,"rankCardKey":"[\"KT\",\"'26 장준원\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":72,"fieldReaction":83,"catching":70,"throwPower":88,"fieldRange":73},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k64115-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":59}},{"id":"r0390","name":"손민석","club":"c10","isP":false,"hand":"L","age":23,"positions":["2B"],"fieldGames":{},"positionSources":{"2B":"과거 확인 카드/포지션 2023"},"pos":"2B","contact":65,"power":50,"speed":51,"rankCardKey":"[\"KT\",\"'26 손민석\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":60,"fieldReaction":69,"catching":78,"throwPower":71,"fieldRange":62},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k53057-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":51}},{"id":"r0391","name":"이강민","club":"c10","isP":false,"hand":"R","age":20,"positions":["2B"],"fieldGames":{},"positionSources":{"2B":"기존 주포지션"},"pos":"2B","contact":65,"power":50,"speed":57,"rankCardKey":"[\"KT\",\"'26 이강민\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":65,"fieldReaction":85,"catching":69,"throwPower":83,"fieldRange":77},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k56006-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":57}},{"id":"r0392","name":"김상수","club":"c10","isP":false,"hand":"R","age":37,"positions":["2B","SS"],"fieldGames":{"2B":{"games":129,"outs":2883,"source":"kbo"}},"positionSources":{"2B":"2026 수비 출전 기록","SS":"과거 확인 카드/포지션 2022,2023,2024"},"pos":"2B","contact":62,"power":38,"speed":57,"rankCardKey":"[\"KT\",\"'26 김상수\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":76,"fieldReaction":97,"catching":93,"throwPower":64,"fieldRange":83},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"existing-rating","fieldRange":"existing-rating"},"seasonRef":["k79402-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":57}},{"id":"r0393","name":"류현인","club":"c10","isP":false,"hand":"L","age":27,"positions":["2B","3B"],"fieldGames":{},"positionSources":{"2B":"기존 주포지션","3B":"과거 확인 카드/포지션 2023"},"pos":"2B","contact":81,"power":41,"speed":58,"rankCardKey":"[\"KT\",\"'26 류현인\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":74,"fieldReaction":80,"catching":74,"throwPower":63,"fieldRange":82},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k53036-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":58}},{"id":"r0394","name":"김현수","club":"c10","isP":false,"hand":"L","age":39,"positions":["1B","LF"],"fieldGames":{},"positionSources":{"1B":"기존 주포지션","LF":"과거 확인 카드/포지션 2021,2022,2024"},"pos":"1B","contact":65,"power":55,"speed":46,"rankCardKey":"[\"KT\",\"'26 김현수\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":63,"fieldReaction":75,"catching":91,"throwPower":55,"fieldRange":65},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k76290-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":46}},{"id":"r0395","name":"안현민","club":"c10","isP":false,"hand":"R","age":24,"positions":["RF"],"fieldGames":{},"positionSources":{"RF":"과거 확인 카드/포지션 2024,2025"},"pos":"RF","contact":67,"power":64,"speed":54,"rankCardKey":"[\"KT\",\"'26 안현민\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":72,"fieldReaction":72,"catching":75,"throwPower":82,"fieldRange":72},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k52001-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":54}},{"id":"r0396","name":"배정대","club":"c10","isP":false,"hand":"R","age":32,"positions":["CF"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2022,2023,2024,2025"},"pos":"CF","contact":42,"power":38,"speed":71,"rankCardKey":"[\"KT\",\"'26 배정대\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":81,"fieldReaction":92,"catching":70,"throwPower":68,"fieldRange":93},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k64166-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":71},"openingClub":"c02"},{"id":"r0397","name":"최원준","club":"c10","isP":false,"hand":"L","age":30,"positions":["RF","1B","CF"],"fieldGames":{},"positionSources":{"RF":"기존 주포지션","CF":"과거 확인 카드/포지션 2021,2025","1B":"과거 확인 카드/포지션 2023"},"pos":"RF","contact":85,"power":49,"speed":71,"rankCardKey":"[\"KT\",\"'26 최원준\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":83,"fieldReaction":70,"catching":74,"throwPower":92,"fieldRange":79},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k66606-b",2026,"KT"]},"runningModel":{"floor":89,"bonus":-0.0068,"attempt":1.124,"baseSpeed":71}},{"id":"r0398","name":"이정훈","club":"c10","isP":false,"hand":"L","age":33,"positions":["RF","C"],"fieldGames":{},"positionSources":{"RF":"기존 주포지션","C":"과거 확인 카드/포지션 2022"},"pos":"RF","contact":67,"power":41,"speed":51,"rankCardKey":"[\"KT\",\"'26 이정훈\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":60,"fieldReaction":64,"catching":57,"throwPower":63,"fieldRange":56},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k67644-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":51}},{"id":"r0399","name":"장진혁","club":"c10","isP":false,"hand":"L","age":34,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2022,2023,2024,2025"},"pos":"LF","contact":65,"power":46,"speed":60,"rankCardKey":"[\"KT\",\"'26 장진혁\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":81,"fieldReaction":84,"catching":71,"throwPower":66,"fieldRange":81},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"existing-rating","catching":"existing-rating","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k66706-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":60}},{"id":"r0400","name":"김민혁","club":"c10","isP":false,"hand":"L","age":32,"positions":["LF"],"fieldGames":{},"positionSources":{"LF":"과거 확인 카드/포지션 2021,2022,2023,2024,2025"},"pos":"LF","contact":65,"power":38,"speed":49,"rankCardKey":"[\"KT\",\"'26 김민혁\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":77,"fieldReaction":68,"catching":70,"throwPower":70,"fieldRange":73},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k64004-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":49}},{"id":"r0401","name":"유준규","club":"c10","isP":false,"hand":"L","age":25,"positions":["CF"],"fieldGames":{},"positionSources":{"CF":"과거 확인 카드/포지션 2022,2025"},"pos":"CF","contact":65,"power":40,"speed":60,"rankCardKey":"[\"KT\",\"'26 유준규\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":94,"fieldReaction":70,"catching":75,"throwPower":76,"fieldRange":88},"source":{"acceleration":"kbo-season-proxy","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"position-prior"},"seasonRef":["k51013-b",2026,"KT"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":60}},{"id":"r0402","name":"로건","club":"c10","isP":true,"hand":"L","age":30,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":79,"stuff":82,"velo":146,"stamina":85,"ars":["ff","sl","ch","fc"],"rankCardKey":"[\"KT\",\"'26 로건\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":75,"tempo":74,"pickoff":86,"mental":71},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k55912-p",2026,"KT"]}},{"id":"r0403","name":"대니엘","club":"c10","isP":true,"hand":"R","age":30,"foreignCategory":"ordinary","foreignStatus":"active","foreignStartYear":2026,"pos":"P","role":"SP","control":85,"stuff":89,"velo":144,"stamina":85,"ars":["ft","ch","sw","fc"],"rankCardKey":"[\"KT\",\"'26 대니엘\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":73,"tempo":75,"pickoff":77,"mental":68},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56002-p",2026,"KT"]}},{"id":"r0404","name":"보쉴리","club":"c10","isP":true,"hand":"R","age":34,"foreignCategory":"ordinary","foreignStatus":"priorRelease","foreignStartYear":2026,"pos":"P","role":"SP","control":81,"stuff":84,"velo":144,"stamina":85,"ars":["ft","sw","ch","fc"],"rankCardKey":"[\"KT\",\"'26 보쉴리\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":88,"tempo":70,"pickoff":80,"mental":82},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56036-p",2026,"KT"]}},{"id":"r0405","name":"사우어","club":"c10","isP":true,"hand":"R","age":28,"foreignCategory":"ordinary","foreignStatus":"priorRelease","foreignStartYear":2026,"pos":"P","role":"SP","control":73,"stuff":75,"velo":147,"stamina":85,"ars":["ff","fc","sw","cu"],"rankCardKey":"[\"KT\",\"'26 사우어\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":73,"tempo":76,"pickoff":71,"mental":66},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k56032-p",2026,"KT"]}},{"id":"r0406","name":"손동현","club":"c10","isP":true,"hand":"R","age":26,"pos":"P","role":"RP","control":79,"stuff":82,"velo":142,"stamina":45,"ars":["ff","fk","cu"],"rankCardKey":"[\"KT\",\"'26 손동현\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":78,"tempo":74,"pickoff":64,"mental":82},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k69041-p",2026,"KT"]}},{"id":"r0407","name":"전용주","club":"c10","isP":true,"hand":"L","age":27,"pos":"P","role":"RP","control":75,"stuff":78,"velo":146,"stamina":45,"ars":["ff","sl"],"rankCardKey":"[\"KT\",\"'26 전용주\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":79,"tempo":69,"pickoff":74,"mental":77},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k69047-p",2026,"KT"]}},{"id":"r0408","name":"문용익","club":"c10","isP":true,"hand":"R","age":32,"pos":"P","role":"RP","control":58,"stuff":58,"velo":144,"stamina":45,"ars":["ff","fk","cu"],"rankCardKey":"[\"KT\",\"'26 문용익\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":69,"pickoff":56,"mental":63},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k67419-p",2026,"KT"]}},{"id":"r0409","name":"한승혁","club":"c10","isP":true,"hand":"R","age":34,"pos":"P","role":"RP","control":65,"stuff":66,"velo":146,"stamina":45,"ars":["ff","sl","fk"],"rankCardKey":"[\"KT\",\"'26 한승혁\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":72,"tempo":67,"pickoff":62,"mental":76},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k61666-p",2026,"KT"]}},{"id":"fix_61353","name":"고종욱","club":"c04","isP":false,"hand":"L","age":29,"openingClub":"c05","scenarioOnly":2027,"pos":"LF","positions":["LF"],"contact":63,"power":51,"speed":54,"rankCardKey":"[\"2025 KIA\",\"61353\",\"B\"]","statProfile":{"v":1,"stats":{"acceleration":81,"fieldReaction":83,"catching":66,"throwPower":79,"fieldRange":74},"source":{"acceleration":"existing-rating","fieldReaction":"position-prior","catching":"position-prior","throwPower":"position-prior","fieldRange":"existing-rating"},"seasonRef":["k61353-b",2025,"KIA"]},"runningModel":{"floor":0,"bonus":0,"attempt":1,"baseSpeed":54}},{"id":"fix_68703","name":"박성웅","club":"c06","isP":true,"hand":"L","age":34,"openingClub":"c10","scenarioOnly":2027,"pos":"P","role":"RP","control":60,"stuff":58,"velo":141,"stamina":54,"ars":["ff","cu","ch","sl"],"rankCardKey":"[\"2020 한화\",\"68703\",\"P\"]","statProfile":{"v":1,"stats":{"fieldReaction":67,"tempo":62,"pickoff":68,"mental":63},"source":{"fieldReaction":"existing-rating","tempo":"existing-rating","pickoff":"existing-rating","mental":"kbo-season-proxy"},"seasonRef":["k68703-p",2020,"한화"]}}],"draft2027":[{"name":"하현승","star":{"position":"SP","hand":"L","potential":95,"ratings":{"stuff":78,"control":72,"velo":150,"stamina":76}},"team":"키움","position":"P","round":1,"pick":1,"school":"부산고","club":"c05"},{"name":"김지우","star":{"position":"3B","hand":"R","potential":91,"ratings":{"contact":61,"power":70,"speed":62}},"team":"두산","position":"IF","round":1,"pick":2,"school":"서울고","club":"c02"},{"name":"이호민","team":"KIA","position":"IF","round":1,"pick":3,"school":"경남고","club":"c04"},{"name":"박근서","team":"롯데","position":"P","round":1,"pick":4,"school":"서울디자인고","club":"c07"},{"name":"이승원","team":"KT","position":"P","round":1,"pick":5,"school":"유신고","club":"c10"},{"name":"박보승","team":"NC","position":"OF","round":1,"pick":6,"school":"경남고","club":"c09"},{"name":"김민훈","team":"삼성","position":"P","round":1,"pick":7,"school":"광주진흥고","club":"c03"},{"name":"이윤성","team":"SSG","position":"P","round":1,"pick":8,"school":"마산고","club":"c08"},{"name":"민주홍","team":"한화","position":"P","round":1,"pick":9,"school":"설악고","club":"c06"},{"name":"윤예성","team":"LG","position":"P","round":1,"pick":10,"school":"인창고","club":"c01"},{"name":"최우준","team":"키움","position":"IF","round":2,"pick":11,"school":"경북고","club":"c05"},{"name":"설재민","team":"두산","position":"C","round":2,"pick":12,"school":"덕수고","club":"c02"},{"name":"곽병진","team":"KIA","position":"P","round":2,"pick":13,"school":"부산과학기술대","club":"c04"},{"name":"배종윤","team":"롯데","position":"OF","round":2,"pick":14,"school":"광주제일고","club":"c07"},{"name":"최지만","team":"KT","position":"1B","round":2,"pick":15,"school":"울산 웨일즈","age":35,"returningPro":true,"club":"c10"},{"name":"우주로","team":"NC","position":"IF","round":2,"pick":16,"school":"대전고","club":"c09"},{"name":"임영주","team":"삼성","position":"P","round":2,"pick":17,"school":"부산과학기술대","club":"c03"},{"name":"곽도현","team":"SSG","position":"P","round":2,"pick":18,"school":"부산공업고","club":"c08"},{"name":"이준우","team":"한화","position":"P","round":2,"pick":19,"school":"유신고","club":"c06"},{"name":"임호윤","team":"LG","position":"P","round":2,"pick":20,"school":"휘문고","club":"c01"},{"name":"김민준","team":"키움","position":"P","round":3,"pick":21,"school":"경동고","club":"c05"},{"name":"정현우","team":"두산","position":"P","round":3,"pick":22,"school":"동의과학대","club":"c02"},{"name":"노민혁","team":"KIA","position":"IF","round":3,"pick":23,"school":"마산용마고","club":"c04"},{"name":"이현민","team":"롯데","position":"P","round":3,"pick":24,"school":"대구고","club":"c07"},{"name":"김지율","team":"KT","position":"P","round":3,"pick":25,"school":"충암고","club":"c10"},{"name":"임준원","team":"NC","position":"P","round":3,"pick":26,"school":"강릉고","club":"c09"},{"name":"황성현","team":"NC","position":"OF","round":3,"pick":27,"school":"덕수고","club":"c09"},{"name":"용석민","team":"SSG","position":"P","round":3,"pick":28,"school":"경동고","club":"c08"},{"name":"박찬희","team":"한화","position":"P","round":3,"pick":29,"school":"유신고","club":"c06"},{"name":"김동주","team":"LG","position":"C","round":3,"pick":30,"school":"연세대","club":"c01"},{"name":"김정현","team":"키움","position":"P","round":4,"pick":31,"school":"휘문고","club":"c05"},{"name":"이석영","team":"두산","position":"P","round":4,"pick":32,"school":"동의과학대","club":"c02"},{"name":"이종걸","team":"KIA","position":"P","round":4,"pick":33,"school":"동원과학기술대","club":"c04"},{"name":"원지우","team":"롯데","position":"C","round":4,"pick":34,"school":"강릉고","club":"c07"},{"name":"최민상","team":"KT","position":"IF","round":4,"pick":35,"school":"마산용마고","club":"c10"},{"name":"강인규","team":"NC","position":"IF","round":4,"pick":36,"school":"청주고","club":"c09"},{"name":"김용휘","team":"삼성","position":"IF","round":4,"pick":37,"school":"휘문고","club":"c03"},{"name":"신형승","team":"SSG","position":"P","round":4,"pick":38,"school":"청원고","club":"c08"},{"name":"최수홍","team":"한화","position":"P","round":4,"pick":39,"school":"경남고","club":"c06"},{"name":"김서준","team":"LG","position":"IF","round":4,"pick":40,"school":"상동고","club":"c01"},{"name":"박세준","team":"키움","position":"P","round":5,"pick":41,"school":"동의과학대","club":"c05"},{"name":"조한결","team":"두산","position":"P","round":5,"pick":42,"school":"선린인터넷고","club":"c02"},{"name":"김선빈","team":"KIA","position":"C","round":5,"pick":43,"school":"광주제일고","club":"c04"},{"name":"임성준","team":"롯데","position":"IF","round":5,"pick":44,"school":"야로고BC","club":"c07"},{"name":"김동영","team":"KT","position":"IF","round":5,"pick":45,"school":"공주고","club":"c10"},{"name":"이정찬","team":"NC","position":"P","round":5,"pick":46,"school":"우신고","club":"c09"},{"name":"차유주","team":"삼성","position":"P","round":5,"pick":47,"school":"경남고","club":"c03"},{"name":"장민제","team":"SSG","position":"OF","round":5,"pick":48,"school":"충암고","club":"c08"},{"name":"성재우","team":"한화","position":"P","round":5,"pick":49,"school":"전주고","club":"c06"},{"name":"김건","team":"LG","position":"IF","round":5,"pick":50,"school":"진영고","club":"c01"},{"name":"배정호","team":"키움","position":"IF","round":6,"pick":51,"school":"충암고","club":"c05"},{"name":"김도윤","team":"두산","position":"P","round":6,"pick":52,"school":"광주동성고","club":"c02"},{"name":"김영준","team":"KIA","position":"P","round":6,"pick":53,"school":"공주고","club":"c04"},{"name":"김진호","team":"롯데","position":"P","round":6,"pick":54,"school":"성남고","club":"c07"},{"name":"김지민","team":"KT","position":"P","round":6,"pick":55,"school":"성남고","club":"c10"},{"name":"김민찬","team":"NC","position":"P","round":6,"pick":56,"school":"강릉고","club":"c09"},{"name":"김우경","team":"삼성","position":"IF","round":6,"pick":57,"school":"청원고","club":"c03"},{"name":"유은종","team":"SSG","position":"IF","round":6,"pick":58,"school":"부산과학기술대","club":"c08"},{"name":"김우성","team":"한화","position":"C","round":6,"pick":59,"school":"동원과학기술대","club":"c06"},{"name":"이하람","team":"LG","position":"P","round":6,"pick":60,"school":"서울컨벤션고","club":"c01"},{"name":"김대승","team":"키움","position":"P","round":7,"pick":61,"school":"덕수고","club":"c05"},{"name":"박준서","team":"두산","position":"IF","round":7,"pick":62,"school":"서울컨벤션고","club":"c02"},{"name":"이세민","team":"KIA","position":"P","round":7,"pick":63,"school":"배명고","club":"c04"},{"name":"최수완","team":"롯데","position":"IF","round":7,"pick":64,"school":"덕수고","club":"c07"},{"name":"최민영","team":"KT","position":"C","round":7,"pick":65,"school":"야탑고","club":"c10"},{"name":"서찬혁","team":"NC","position":"P","round":7,"pick":66,"school":"대구상원고","club":"c09"},{"name":"황우영","team":"삼성","position":"P","round":7,"pick":67,"school":"건국대","club":"c03"},{"name":"조용준","team":"SSG","position":"P","round":7,"pick":68,"school":"대구고","club":"c08"},{"name":"양진후","team":"한화","position":"P","round":7,"pick":69,"school":"서울컨벤션고","club":"c06"},{"name":"조범규","team":"LG","position":"P","round":7,"pick":70,"school":"단국대","club":"c01"},{"name":"조희성","team":"키움","position":"OF","round":8,"pick":71,"school":"유신고","club":"c05"},{"name":"김동환","team":"두산","position":"P","round":8,"pick":72,"school":"서울동산고","club":"c02"},{"name":"소재휘","team":"KIA","position":"IF","round":8,"pick":73,"school":"유신고","club":"c04"},{"name":"김규민","team":"롯데","position":"P","round":8,"pick":74,"school":"덕수고","club":"c07"},{"name":"조영우","team":"KT","position":"P","round":8,"pick":75,"school":"연세대","club":"c10"},{"name":"마진혁","team":"NC","position":"P","round":8,"pick":76,"school":"대구고","club":"c09"},{"name":"원상윤","team":"삼성","position":"IF","round":8,"pick":77,"school":"강릉영동대","club":"c03"},{"name":"신동현","team":"SSG","position":"P","round":8,"pick":78,"school":"서울컨벤션고","club":"c08"},{"name":"이준호","team":"한화","position":"P","round":8,"pick":79,"school":"세광고","club":"c06"},{"name":"이정호","team":"LG","position":"IF","round":8,"pick":80,"school":"동국대","club":"c01"},{"name":"김경록","team":"키움","position":"P","round":9,"pick":81,"school":"마산고","club":"c05"},{"name":"이민준","team":"두산","position":"OF","round":9,"pick":82,"school":"인하대","club":"c02"},{"name":"지민혁","team":"KIA","position":"P","round":9,"pick":83,"school":"인상고","club":"c04"},{"name":"박서진","team":"롯데","position":"P","round":9,"pick":84,"school":"김포대","club":"c07"},{"name":"김단","team":"KT","position":"P","round":9,"pick":85,"school":"휘문고","club":"c10"},{"name":"권희재","team":"NC","position":"C","round":9,"pick":86,"school":"부산과학기술대","club":"c09"},{"name":"김다운","team":"삼성","position":"P","round":9,"pick":87,"school":"건국대","club":"c03"},{"name":"이시언","team":"SSG","position":"OF","round":9,"pick":88,"school":"동국대","club":"c08"},{"name":"이우재","team":"한화","position":"P","round":9,"pick":89,"school":"인창고","club":"c06"},{"name":"박현민","team":"LG","position":"P","round":9,"pick":90,"school":"덕수고","club":"c01"},{"name":"이원영","team":"키움","position":"P","round":10,"pick":91,"school":"야탑고","club":"c05"},{"name":"김준우","team":"두산","position":"OF","round":10,"pick":92,"school":"성균관대","club":"c02"},{"name":"이진관","team":"KIA","position":"P","round":10,"pick":93,"school":"광주동성고","club":"c04"},{"name":"윤승민","team":"롯데","position":"IF","round":10,"pick":94,"school":"동국대","club":"c07"},{"name":"안우석","team":"KT","position":"IF","round":10,"pick":95,"school":"경남고","club":"c10"},{"name":"박시후","team":"NC","position":"P","round":10,"pick":96,"school":"야탑고","club":"c09"},{"name":"조승우","team":"삼성","position":"C","round":10,"pick":97,"school":"라온고","club":"c03"},{"name":"왕지훈","team":"SSG","position":"C","round":10,"pick":98,"school":"중앙대","club":"c08"},{"name":"전현동","team":"한화","position":"IF","round":10,"pick":99,"school":"김해고","club":"c06"},{"name":"이동욱","team":"LG","position":"IF","round":10,"pick":100,"school":"성남고","club":"c01"},{"name":"김민서","team":"키움","position":"P","round":11,"pick":101,"school":"부산고","club":"c05"},{"name":"이승민","team":"두산","position":"P","round":11,"pick":102,"school":"부산고","club":"c02"},{"name":"유제민","team":"KIA","position":"C","round":11,"pick":103,"school":"휘문고","club":"c04"},{"name":"김시후","team":"롯데","position":"P","round":11,"pick":104,"school":"배재고","club":"c07"},{"name":"이지효","team":"KT","position":"IF","round":11,"pick":105,"school":"장안고","club":"c10"},{"name":"김호승","team":"NC","position":"IF","round":11,"pick":106,"school":"북일고","club":"c09"},{"name":"서승환","team":"삼성","position":"OF","round":11,"pick":107,"school":"대구상원고","club":"c03"},{"name":"방재상","team":"SSG","position":"P","round":11,"pick":108,"school":"군산상일고","club":"c08"},{"name":"서승운","team":"한화","position":"IF","round":11,"pick":109,"school":"청주고","club":"c06"},{"name":"전율빈","team":"LG","position":"C","round":11,"pick":110,"school":"광주동성고","club":"c01"}]}};
var CSS = ":host{--gold:#ffd23f;--blue:#2f7df6;--red:#e8483f}\nbutton{font-family:inherit;cursor:pointer}\n.board{display:flex;gap:6px;padding:5px 8px;align-items:center;background:#0a2629}\n.count{display:flex;flex-direction:column;gap:1px;font-family:'Black Han Sans','Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic','Noto Sans CJK KR',system-ui,sans-serif;font-size:11px;line-height:12px}\n.dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:#28393c;margin-left:2px;border:1px solid #000;vertical-align:-1px}\n.dot.b.on{background:#3ddc84;box-shadow:0 0 5px #3ddc84}\n.dot.s.on{background:#ffd23f;box-shadow:0 0 5px #ffd23f}\n.dot.o.on{background:#ff4d4d;box-shadow:0 0 5px #ff4d4d}\n.bases{position:relative;width:40px;height:34px;flex:none}\n.bases i{position:absolute;width:11px;height:11px;transform:rotate(45deg);background:#28393c;border:1px solid #000}\n.bases i.on{background:var(--gold);box-shadow:0 0 7px var(--gold)}\n@keyframes pop{0%{transform:scale(.3);opacity:0}14%{transform:scale(1.18);opacity:1}24%{transform:scale(1)}78%{opacity:1}100%{opacity:0;transform:translateY(-12px)}}\n.card{background:linear-gradient(#174a50,#0f3438);border:2px solid #000;border-radius:10px;padding:4px 7px;min-width:0;box-shadow:inset 0 1px 0 rgba(255,255,255,.15)}\n.ctrl{display:flex;gap:8px;padding:7px 8px calc(8px + env(safe-area-inset-bottom))}\n.pbtns{display:grid;grid-template-columns:repeat(3,46px);gap:5px;align-content:end}\n.pbtns button{width:46px;height:46px;border-radius:50%;border:2px solid rgba(255,255,255,.55);background:rgba(10,20,30,.7);color:#fff;font:13px 'Black Han Sans','Apple SD Gothic Neo','Malgun Gothic','Noto Sans CJK KR',sans-serif;line-height:1.05;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0;cursor:pointer}\n.pbtns button small{font:8px sans-serif;opacity:.85;white-space:nowrap;max-width:42px;overflow:hidden}\n.pbtns button.on{background:#ffd23f;color:#1a1a1a;border-color:#fff;box-shadow:0 0 8px #ffd23f}\n.btn{font-family:'Black Han Sans','Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic','Noto Sans CJK KR',system-ui,sans-serif;border:2px solid #000;border-radius:12px;color:#fff;font-size:17px;padding:9px 14px;background:linear-gradient(#4a96ff,#1f5fd0);box-shadow:inset 0 2px 0 rgba(255,255,255,.35),0 3px 0 #000;text-shadow:0 2px 0 rgba(0,0,0,.45)}\n.btn:active{transform:translateY(2px);box-shadow:inset 0 2px 0 rgba(255,255,255,.35),0 1px 0 #000}\n.btn:disabled{filter:grayscale(1) brightness(.6)}\n#btnPitch{font-size:22px;background:linear-gradient(#63e89a,#1f9d55);-webkit-text-stroke:1px #0b4a25;padding:8px 14px}\n#btnPitch.ready{animation:pulse 1s infinite}\n@keyframes pulse{50%{transform:scale(1.06);filter:brightness(1.2)}}\n#btnSwing{flex:1;font-size:30px;background:linear-gradient(#ffe066,#ff9f1c 60%,#f76707);-webkit-text-stroke:1.5px #6b2c00;letter-spacing:3px;padding:8px}\n.btn.gray{background:linear-gradient(#64777c,#36464a)}\n.btn.red{background:linear-gradient(#ff6b5b,#c92a2a)}\n.btn.gold{background:linear-gradient(#ffe066,#ff9f1c);-webkit-text-stroke:1px #6b2c00}\n.btn.sm{font-size:14px;padding:6px 10px;border-radius:9px}\n.title{font-family:'Black Han Sans','Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic','Noto Sans CJK KR',system-ui,sans-serif;font-size:46px;text-align:center;color:#ffe066;-webkit-text-stroke:2px #5a2a00;text-shadow:0 4px 0 #5a2a00,0 8px 14px rgba(0,0,0,.5);line-height:1}\n.title small{display:block;font-size:16px;color:#fff;-webkit-text-stroke:0;text-shadow:0 2px 0 #000;margin-top:6px;letter-spacing:4px}\nh3{font-family:'Black Han Sans','Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic','Noto Sans CJK KR',system-ui,sans-serif;font-weight:normal;margin:0 0 8px;font-size:20px;color:#ffe066;-webkit-text-stroke:.6px #5a2a00}\nh4{font-family:'Black Han Sans','Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic','Noto Sans CJK KR',system-ui,sans-serif;font-weight:normal;margin:12px 0 5px;font-size:15px;color:#9fe0e6}\n.seg{display:flex;border:2px solid #000;border-radius:9px;overflow:hidden}\n.seg button{flex:1;font-family:'Black Han Sans','Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic','Noto Sans CJK KR',system-ui,sans-serif;background:#123c41;color:#9cc;border:0;padding:7px 0;font-size:15px}\n.seg button.on{background:linear-gradient(#ffe066,#ff9f1c);color:#3a1a00}\n.big{font-family:'Black Han Sans','Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic','Noto Sans CJK KR',system-ui,sans-serif;font-size:58px;text-align:center;-webkit-text-stroke:2px #000;text-shadow:0 5px 0 #000;color:#ffe066;line-height:1.1}\n:root,:host{--k-bg:#061517;--k-fg:#fff;--k-app:linear-gradient(#0f3b40,#082427);--k-title:#ffe066;--k-stroke:#5a2a00;--k-muted:#9fd0d5;--k-panel:#0a2629;--k-tbl:#061719;--k-line:#143a40;--k-th:#8fc3c9;--k-hi:#ffd23f;--k-input:#06222a;--k-bar:#082427;--k-pick:rgba(255,224,102,.14);--k-ver:#6f8f93;--k-same:#8aa6aa}\n*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}\n.career-shell{margin:0;min-height:100%;background:var(--k-bg);color:var(--k-fg);font-family:'Do Hyeon',system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif}\n.career-app{max-width:520px;margin:0 auto;min-height:100vh;min-height:100dvh;padding:14px 10px 28px;background:var(--k-app)}\nh1{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:30px;margin:4px 0 10px;color:var(--k-title);-webkit-text-stroke:1px var(--k-stroke);text-shadow:0 3px 0 var(--k-stroke)}\nh2{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:20px;margin:4px 0 8px;color:var(--k-title);-webkit-text-stroke:.6px var(--k-stroke)}\n.card{padding:12px 12px;margin:10px 0}.muted{color:var(--k-muted);font-size:14px}.small{font-size:12px}.warn{color:var(--k-hi)}\n.btn.primary{background:linear-gradient(#4a96ff,#1f5fd0)}.btn.danger{background:linear-gradient(#ff6b5b,#c92a2a)}.btn.ghost{background:linear-gradient(#64777c,#36464a)}\n.btn.on{outline:3px solid #ffd23f;outline-offset:-1px}\n.profile-head{min-width:0}.profile-head h1,.profile-head .muted{overflow-wrap:anywhere}\n.profile-rating{display:flex;align-items:center;justify-content:center;gap:clamp(12px,5vw,24px);margin:8px 0 12px}\n.profile-rating\u003e.portrait{box-sizing:border-box;width:clamp(72px,23vw,96px);height:clamp(72px,23vw,96px);flex:none}\n.profile-rating\u003e.big{margin:0;min-width:0;font-size:clamp(26px,8vw,40px);white-space:nowrap;font-family:'Black Han Sans',system-ui,sans-serif;font-weight:800;-webkit-text-stroke:0;text-shadow:0 2px 0 #000}\n.head{display:flex;gap:10px;align-items:center}.row{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}.row.col{flex-direction:column}\n.row.career-actions{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}\n.row.career-actions .btn{width:100%;min-width:0;min-height:44px;margin:0;padding:8px;white-space:normal;word-break:keep-all;overflow-wrap:anywhere}\n.row.career-actions .btn:focus-visible{outline:2px solid currentColor;outline-offset:2px}\n.row.career-actions .btn{min-height:62px}\n.row.career-actions .career-asset-action{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px}\n.career-asset-amount{display:block;max-width:100%;font-family:system-ui,sans-serif;font-size:clamp(11px,3.55vw,16px);line-height:1.25;white-space:nowrap;font-variant-numeric:tabular-nums}\n.career-asset-amount.compact{font-size:clamp(9px,2.85vw,13px)}\n.career-season-panel{padding:10px 12px}\n.career-season-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 10px}\n.career-season-head h3,.career-season-snapshot h4,.career-season-snapshot h5{margin:0;color:inherit}\n.career-season-toggles{display:flex;gap:6px;align-items:center}\n.career-season-toggle.btn{display:inline-flex;justify-content:center;align-items:center;gap:6px;padding:3px 8px;margin:0;font-size:14px;min-height:44px;min-width:56px}\n.career-check{font-family:system-ui,sans-serif;line-height:1;color:var(--k-muted)}\n.career-check.yes{color:var(--k-hi)}\n.career-season-snapshot{margin-top:10px;border-top:1px solid var(--k-line);padding-top:10px}\n.career-season-snapshot p{margin:3px 0 7px}\n.career-season-snapshot h5{margin:7px 0 3px}\n.career-season-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px 10px;margin:7px 0 0}\n.career-season-metrics div{min-width:0;display:grid;gap:1px;border-top:1px solid var(--k-line);padding:4px 0}\n.career-season-metrics dt{font-size:12px;color:var(--k-muted)}\n.career-season-metrics dd{margin:0;font:650 15px/1.25 system-ui,sans-serif;font-variant-numeric:tabular-nums}\n.career-home-links{display:flex;flex-wrap:wrap;gap:0 16px;margin:8px 0}\n.career-quiet,.career-bottom-tab{margin:0;border:0;background:none;box-shadow:none;color:var(--k-muted);font:inherit;cursor:pointer}\n.career-quiet{font-size:13px;min-height:36px;padding:3px 0;text-align:left}\n.career-quiet:hover{text-decoration:underline}\n.career-bottom-nav{position:fixed;left:50%;transform:translateX(-50%);bottom:var(--sn-android-nav-bottom,0px);width:min(100%,520px);z-index:6;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);background:var(--k-bar);border-top:1px solid var(--k-line);padding:0 0 env(safe-area-inset-bottom,0px)}\n.career-bottom-tab{position:relative;min-width:0;min-height:48px;line-height:1.2;font-size:15px;word-break:keep-all}\n.career-news-tabs{margin:8px 0 10px}\n.career-news-tabs button{min-height:44px}\n.career-story{display:block;width:100%;padding:14px 2px;border:0;border-bottom:1px solid var(--k-line);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;overflow-wrap:anywhere}\n.career-story strong{display:block;margin:5px 0 4px;font-size:16px;line-height:1.45;word-break:keep-all}\n.career-story.lead strong{font-size:21px;line-height:1.35}\n.career-story:focus-visible{outline:2px solid var(--k-accent);outline-offset:-2px}\n.career-story-sub{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;color:var(--k-muted);font-size:13px;line-height:1.5}\n.career-story-meta{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center;margin:0;color:var(--k-muted);font-size:12px}\n.career-story-star,.career-verdict.hit{color:var(--k-hi)}\n.career-verdict{padding:1px 6px;border:1px solid currentColor;border-radius:4px}\n.career-story-page{padding:12px 2px 24px;overflow-wrap:anywhere}\n.career-story-page h2{margin:6px 0 8px;font-size:23px;line-height:1.35;word-break:keep-all}\n.career-story-page h3{margin:22px 0 8px;font-size:15px}\n.career-story-page\u003ep{margin:0 0 14px;font-size:16px;line-height:1.7;word-break:keep-all}\n.career-story-page\u003ep.career-news-tag{margin:0;font-size:12px}\n.career-story-page\u003ep.career-story-deck{color:var(--k-muted);font-size:15px}\n.career-story-page\u003ep.career-story-by{padding-bottom:12px;border-bottom:1px solid var(--k-line);font-size:12px}\n.career-story-table{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:0 16px;margin:0}\n.career-story-table div{display:flex;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid var(--k-line);font-size:14px}\n.career-story-table dt{color:var(--k-muted)}\n.career-story-table dd{margin:0;font-variant-numeric:tabular-nums}\n.career-comments{margin:0;padding:0;list-style:none;border-top:1px solid var(--k-line)}\n.career-comments li{padding:10px 2px;border-bottom:1px solid var(--k-line)}\n.career-comments li.reply{padding-left:22px}\n.career-comments li\u003ep:last-child{margin:4px 0 0;font-size:15px;line-height:1.55}\n\n/* News and community use a compact editorial/board treatment within each existing theme. */\n.career-feed-panel{min-width:0;font-family:system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif}\n.career-feed-mast{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 0;border-block:1px solid var(--k-line);margin:12px 0 8px}\n.career-feed-mast h2{font:750 18px/1.2 system-ui,sans-serif;margin:0;color:var(--k-fg);-webkit-text-stroke:0;text-shadow:none}\n.career-fiction-tag{display:inline-block;flex:none;align-self:center;padding:3px 6px;background:var(--k-panel);color:var(--k-muted);border:1px solid var(--k-line);font:600 10px/1.2 system-ui,sans-serif;white-space:nowrap}\n.career-feed-search-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center}\n.career-feed-search-row .career-news-search{margin:0;border-radius:4px;background:var(--k-input);font-size:16px;min-height:44px}\n.career-feed-search-row .btn{min-height:44px;margin:0;padding:3px 12px;font-size:13px}\n.career-feed-tools{display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));align-items:end;gap:6px;margin:8px 0 4px}\n.career-feed-select{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1 1 96px;font-size:11px;color:var(--k-muted)}\n.career-feed-select select{box-sizing:border-box;width:100%;min-height:44px;background:var(--k-input);color:var(--k-fg);border:1px solid var(--k-line);border-radius:4px;padding:4px 6px;font:600 13px/1.25 system-ui,sans-serif}\n.career-feed-layout{display:flex;gap:2px;align-items:center;flex:none}\n.career-feed-layout .btn{min-height:44px;padding:5px 8px;margin:0;font:650 13px system-ui,sans-serif;white-space:nowrap}\n.career-feed-layout .btn[aria-pressed=true]{border-color:var(--k-hi);color:var(--k-hi);background:var(--k-pick)}\n.career-feed-count-row{display:flex;justify-content:space-between;align-items:center;gap:6px;margin:4px 0 6px}.career-feed-count{margin:0;color:var(--k-muted);font:600 12px/1.3 system-ui,sans-serif}\n.career-feed-empty{padding:26px 8px;text-align:center;color:var(--k-muted);font-size:14px}\n.career-feed-panel .career-story{box-sizing:border-box;padding:11px 4px;min-height:66px;line-height:1.45;font-family:inherit;box-shadow:none;border-radius:0}\n.career-feed-panel .career-story strong{font:700 15px/1.45 system-ui,sans-serif;letter-spacing:-.015em;margin:4px 0 3px}\n.career-feed-panel .career-story.lead{padding:15px 8px;background:var(--k-panel);border-left:3px solid var(--k-hi)}\n.career-feed-panel .career-story.lead strong{font-size:19px;line-height:1.35}\n.career-feed-panel .career-story .career-story-meta{font:500 11px/1.3 system-ui,sans-serif;gap:4px 8px}\n.career-feed-panel .career-story .career-news-tag{font-size:11px}\n.career-story-deck-short,.career-post-preview{display:block;line-height:1.5;color:var(--k-fg);font-size:13px;opacity:.92;white-space:pre-line}\n.career-story-deck-short{font-weight:600;margin-bottom:2px}\n.career-feed-panel .career-story-sub{font-size:12px;line-height:1.55}\n.career-community-list{border-top:1px solid var(--k-line)}\n.career-feed-panel .career-post-feed{background:var(--k-panel);padding:12px 10px;border-bottom:4px solid var(--k-bg)}\n.career-feed-panel .career-post-row{padding:9px 4px;min-height:62px}\n.career-post-preview{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;line-height:1.55;overflow-wrap:anywhere}\n.career-post-author{margin-left:auto;white-space:nowrap;max-width:34%;overflow:hidden;text-overflow:ellipsis}\n.career-post-foot{display:flex;justify-content:space-between;gap:6px;align-items:center;color:var(--k-muted);font-size:11px;margin-top:6px;font-variant-numeric:tabular-nums}\n.career-post-foot\u003espan:last-child{margin-left:auto}\n.career-post-comment-preview{display:flex;gap:6px;border-left:2px solid var(--k-line);padding-left:7px;color:var(--k-muted);font-size:12px;margin:7px 0 2px;align-items:baseline}\n.career-post-comment-preview b{font-size:11px;flex:none;max-width:32%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.career-post-comment-preview span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.career-feed-pages{display:flex;gap:6px;margin:10px 0 14px}\n.career-feed-pages .btn{flex:1 1 auto;min-height:44px;margin:0;font-size:14px}\n.career-story-page{font-family:system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif}\n.career-story-page h2{font:750 23px/1.35 system-ui,sans-serif;color:var(--k-fg);-webkit-text-stroke:0;text-shadow:none;letter-spacing:-.02em;margin:10px 0}\n.career-story-page h3{font-size:15px}\n.career-story-back{min-height:44px}\n.career-comments li.reply{margin-left:8px;padding-left:14px;border-left:2px solid var(--k-line)}\n.career-reply-label{font-size:11px;color:var(--k-muted)}\n.career-comment-sticker{display:block;width:96px;height:96px;object-fit:contain;margin:4px 0;background:transparent;flex:none}.career-comment-sticker.preview{width:48px;height:48px;margin:0}.career-post-comment-preview:has(img){align-items:center}.career-story-by{display:flex;gap:8px;flex-wrap:wrap;white-space:pre-wrap}.career-post-foot{white-space:pre-wrap}\n.career-story-page .career-comments li\u003ep{overflow-wrap:anywhere;word-break:break-word}\n@media(max-width:360px){.career-feed-layout{flex:1 1 100%;justify-content:stretch}.career-feed-layout .btn{flex:1}.career-post-foot{flex-wrap:wrap}}\n@media(min-width:900px){#app[data-view=news],.career-app[data-view=news],.career-shell:has(\u003e.career-app[data-view=news])\u003e.career-bar{max-width:740px}#app[data-view=news]\u003e.career-bottom-nav,.career-app[data-view=news]\u003e.career-bottom-nav{width:min(100%,740px)}.career-feed-panel .career-story strong{font-size:17px}.career-feed-panel .career-post-row{padding:10px 8px}.career-feed-panel .career-post-feed{padding:13px 14px}.career-feed-panel .career-post-preview{font-size:14px}}\n.career-news-year{display:grid;grid-template-columns:56px minmax(0,1fr) 56px;gap:8px;align-items:center;text-align:center;margin:9px 0}\n.career-news-year .btn{margin:0;min-height:44px;padding:4px;font-size:14px}\n.career-news-heading{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}\n.career-news-heading h1{margin:0}\n.career-news-heading .btn,.career-news-modes .btn{min-height:44px;margin:0;font-size:13px;padding:6px 9px}\n.career-news-modes{display:flex;gap:5px;flex-wrap:wrap;margin:10px 0}\n.career-news-modes .btn[aria-pressed=\"true\"]{color:var(--k-hi);border-color:var(--k-hi);font-weight:700}\n.career-news-settings{margin:10px 0;padding:12px}\n.career-news-settings h2,.career-news-settings h3{margin:12px 0 5px}\n.career-news-search{box-sizing:border-box;width:100%;min-height:44px;padding:8px;margin:4px 0;font:inherit;color:inherit;background:transparent;border:1px solid var(--k-line);border-radius:6px}\n.career-news-search-results{display:grid;gap:5px;margin:5px 0}\n.career-news-search-results .btn{margin:0;min-height:44px;text-align:left;white-space:normal}\n.career-news-search-results .btn[aria-pressed=\"true\"]{color:var(--k-hi)}\n.career-news-unread{color:var(--k-hi);font-size:10px;font-weight:800}\n.career-news-actions{display:flex;gap:14px;flex-wrap:wrap}\n.career-news-actions button{min-height:44px}\n.career-news-actions button[aria-pressed=\"true\"]{color:var(--k-hi)}\n.career-news-list{border-top:1px solid var(--k-line)}\n.career-news-item{padding:14px 2px;border-bottom:1px solid var(--k-line);min-width:0;overflow-wrap:anywhere}\n.career-news-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px}\n.career-news-tag{color:var(--k-hi);font-size:12px;font-weight:650}\n.career-news-item h3{margin:5px 0 3px;font-size:16px;line-height:1.4;word-break:keep-all}\n.career-news-item p{margin:4px 0 0;line-height:1.45}\n.career-bottom-tab+.career-bottom-tab{border-left:1px solid var(--k-line)}\n.career-bottom-tab[aria-current=\"page\"]{color:var(--k-hi);box-shadow:inset 0 2px 0 var(--k-hi)}\n.career-quiet:focus-visible,.career-bottom-tab:focus-visible{outline:2px solid currentColor;outline-offset:-3px}\n[data-career-nav=\"on\"]{padding-bottom:calc(64px + env(safe-area-inset-bottom,0px))}\n.career-rank-filters{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}\n.career-rank-filters .btn{min-height:44px;margin:0;padding:4px 9px;font-size:14px}\n.career-rank-filters .btn[aria-pressed=\"true\"]{border-color:var(--k-hi);color:var(--k-hi)}\n.career-leader-side{margin:8px 0}\n.career-leader-side button{min-height:44px;cursor:pointer}\n.career-leader-scroll{overflow-x:auto;overscroll-behavior-x:contain;margin:6px 0 12px;scroll-margin-top:54px}\n.career-leader-ledger.pt{min-width:100%;width:auto;margin:0}\n.career-leader-ledger.pt td,.career-leader-ledger.pt th{padding:4px;vertical-align:middle}\n.career-leader-ledger.pt .l{min-width:108px;max-width:142px}\n.career-leader-ledger .career-leader-rank{min-width:2.4em;color:var(--k-hi);font-variant-numeric:tabular-nums}\n.career-leader-ledger tr.me td{color:var(--k-hi);background:var(--k-pick)}\n.career-leader-sort{color:inherit;background:none;border:0;box-shadow:none;font:inherit;cursor:pointer;min-width:36px;min-height:34px;padding:3px 2px;word-break:keep-all}\n.career-leader-side button:focus-visible,.career-leader-sort:focus-visible{outline:2px solid currentColor;outline-offset:-2px}\n.career-leader-team{display:block;color:var(--k-muted);font-size:10px;line-height:1.25;margin-top:2px}\n.career-leader-pages{display:flex;align-items:center;justify-content:space-between;gap:4px 10px;flex-wrap:wrap;margin-bottom:8px}\n.career-leader-pages .row{gap:4px;margin:0}\n.career-leader-pages button{min-height:40px;margin:0}\n.career-leader-search{display:flex;gap:8px;align-items:center;margin:10px 0}\n.career-leader-search input{min-width:0;flex:1;height:44px;box-sizing:border-box;padding:8px 12px;color:var(--k-fg);background:var(--k-input);border:1px solid var(--k-line);border-radius:7px;font:inherit;font-size:16px}\n.career-leader-search button{min-height:44px;margin:0;white-space:nowrap}\n.career-leader-search input:focus-visible{outline:2px solid var(--k-hi);outline-offset:1px}\n.career-player-link{display:block;max-width:100%;min-height:34px;border:0;background:transparent;color:inherit;padding:3px 0;text-align:left;font:inherit;font-weight:700;text-decoration:underline;text-underline-offset:3px;cursor:pointer}\n.career-star{display:block;width:34px;min-height:44px;margin:-4px auto -8px;padding:0;border:0;background:transparent;color:var(--k-muted);font-size:18px;line-height:1;cursor:pointer}\n.career-star[aria-pressed=\"true\"]{color:var(--k-hi)}\n.career-star:focus-visible{outline:2px solid var(--k-accent);outline-offset:-4px}\n.career-player-link:focus-visible{outline:2px solid var(--k-accent);outline-offset:2px}\n.career-leader-ledger.srt .career-leader-rank{box-sizing:border-box;width:34px;min-width:34px;max-width:34px}\n.career-leader-ledger,.stick\u003etable{border-collapse:separate;border-spacing:0}\n.career-leader-ledger.srt :is(.career-leader-rank,.l),.stick :is(th,td):first-child{position:sticky;left:0;z-index:1}\n.career-leader-ledger.srt .l{left:34px;box-shadow:1px 0 0 var(--k-line)}.stick :is(th,td):first-child{box-shadow:1px 0 0 var(--k-line)}\n.career-leader-ledger.srt td:is(.career-leader-rank,.l),.stick td:first-child,:where(.career-leader-ledger,.stick) th{background-color:var(--k-tbl)}\n.career-leader-ledger tr.me td:is(.career-leader-rank,.l),.career-history-ledger.pt tr.me td:first-child,.stick table.records tr.pick:hover td:first-child{background:linear-gradient(var(--k-pick),var(--k-pick)) var(--k-tbl)}\n.career-history-ledger td:nth-child(2),.career-history-ledger th:nth-child(2){min-width:95px}\n.career-leader-filter{display:flex;align-items:center;gap:10px;margin:0 0 10px;font-size:13px;color:var(--k-muted)}\n.career-leader-filter select{flex:1;min-width:0;height:44px;max-width:100%;padding:5px 8px;font:inherit;font-size:16px;border:1px solid var(--k-line);border-radius:7px;background:var(--k-input);color:var(--k-fg)}\n\n\n.career-rank-table{margin-bottom:12px}\n.career-rank-table table{margin:0;table-layout:auto}\n.career-rank-table td:nth-child(2){text-align:left;white-space:normal;word-break:keep-all;overflow-wrap:anywhere}\n.career-rank-table th:first-child,.career-rank-table td:first-child{min-width:2.25em}\n\n.field{display:flex;flex-direction:column;gap:6px;margin:10px 0}.field input{font:inherit;font-size:16px;padding:8px 10px;border-radius:8px;border:2px solid #000;background:var(--k-input);color:var(--k-fg)}\n.stats,.status,.log{list-style:none;padding:0;margin:10px 0;display:grid;grid-template-columns:repeat(3,1fr);gap:6px}\n.stats li,.status li{background:var(--k-panel);border:2px solid #000;border-radius:9px;padding:6px 8px;display:flex;flex-direction:column}.stats b,.status b{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:18px}\n.status{grid-template-columns:repeat(4,1fr)}.log{display:block}.log li{padding:3px 0}.notice{border-color:#ffd23f}\n.chip{display:inline-block;background:linear-gradient(#ffe066,#ff9f1c);color:#3a1a00;border:2px solid #000;border-radius:999px;padding:2px 10px;font-family:'Black Han Sans',sans-serif;font-size:13px}\n.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px;margin:8px 0;background:var(--k-tbl);border:2px solid #000}\nth,td{padding:5px 4px;text-align:center;border-bottom:1px solid var(--k-line);white-space:nowrap}th{color:var(--k-th);font-weight:normal;font-size:12px}\ntr.me td{color:var(--k-hi)}.ver{color:var(--k-ver);font-size:12px;margin-top:24px}.portrait{display:block;image-rendering:pixelated;border:2px solid #000;border-radius:10px;background:var(--k-panel)}\n.big{font-size:40px}.big-result{font-family:'Black Han Sans',sans-serif;font-size:36px;text-align:center;color:#ffe066;-webkit-text-stroke:1.5px #000;text-shadow:0 4px 0 #000;margin:8px 0}\n.live-board{border:2px solid #000;border-radius:10px;margin-bottom:8px}.live-info{flex:1;text-align:right;font-size:14px}.live-info b{font-family:'Black Han Sans',sans-serif;font-weight:normal;color:var(--k-hi);margin-right:4px}\n.live-zone{max-width:300px;margin:0 auto;border:2px solid #000;border-radius:10px;overflow:hidden}.zone-svg{display:block}.zone-svg rect[data-act]{cursor:pointer}\n.live-msg{text-align:center;min-height:2.6em;margin:8px 0;font-size:15px}.live .ctrl{padding:6px 0;align-items:flex-end}.live .pbtns{grid-template-columns:repeat(3,46px)}\n.live .pbtns button{background:rgba(10,20,30,.7)}.live .pbtns button.on{background:#ffd23f;color:#1a1a1a}.live #btnPitch{flex:1}.live-ball{width:12px;height:12px;border-radius:50%;background:#fff;position:relative}\n.hero{display:flex;gap:12px;align-items:center}.hero .portrait{width:128px;height:128px;flex:none}.hero-info{flex:1;min-width:0}.hero-info h2{margin:0 0 2px}\n.ovr-big{display:flex;align-items:baseline;gap:8px;margin-top:6px}.ovr-big b{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:52px;line-height:1;color:var(--k-title);-webkit-text-stroke:1px var(--k-stroke);text-shadow:0 3px 0 var(--k-stroke)}.ovr-label{color:var(--k-muted);font-size:14px}.ovr-big small{font-size:18px}\n.good{color:#ff5a5a}.bad{color:#5aa9ff}.same{color:var(--k-same)}.stats li small{font-size:13px}\n.cut{text-align:center;overflow:hidden}.cut .scene{display:block;width:100%;height:auto;aspect-ratio:2/1;image-rendering:pixelated;border:2px solid #000;border-radius:9px;margin-bottom:8px;background:var(--k-panel)}.cut p{margin:6px 0 0}\n.fall-banner,.champ-banner{text-align:center;font-family:'Black Han Sans',sans-serif;font-size:30px;margin:12px 0;padding:10px 6px;border:3px solid #000;border-radius:12px;animation:bannerIn .6s ease-out both}\n@keyframes bannerIn{0%{transform:scale(.3);opacity:0}60%{transform:scale(1.12);opacity:1}100%{transform:scale(1);opacity:1}}\n.event .scene,.event-result .scene{display:block;width:100%;height:auto;aspect-ratio:2/1;image-rendering:pixelated;border:2px solid #000;border-radius:9px;margin:4px 0 8px;background:var(--k-panel)}.event .row .btn{flex:1 1 40%}.big-text{font-size:17px;font-weight:700;margin:8px 0}\n.fa-offer{align-items:center;justify-content:space-between;gap:8px;margin:6px 0;padding:6px 8px;border-radius:10px;background:rgba(0,0,0,.05)}.fa-offer p{flex:1;margin:0}.fa-over{box-shadow:inset 4px 0 0 #f08c00}.fa-low{box-shadow:inset 4px 0 0 #868e96}.fa-fair{box-shadow:inset 4px 0 0 #2f9e44}\n.move-banner{text-align:center;font-family:'Black Han Sans',sans-serif;font-size:24px;margin:12px 0;padding:10px 6px;border:3px solid #000;border-radius:12px;color:#fff;background:linear-gradient(#4dabf7,#1864ab);animation:bannerIn .6s ease-out both}\n.trophies{margin:6px 0;line-height:1.4}.trophy-row{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;margin:2px 0}.trophy-row .cup{font-size:18px}.trophy-row .cnt{font-weight:700;white-space:nowrap}.trophy-row .yrs{margin-left:auto;text-align:right}.badges{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}.chip.red{background:linear-gradient(#ff8787,#e03131);color:#fff}.chip.gold{background:linear-gradient(#fff3bf,#fab005)}.legend.hof{border-color:#f2b705;box-shadow:0 0 0 3px #f2b705 inset}\n.trait-slots{display:flex;align-items:flex-start;gap:4px;margin:6px 0 2px}.trait-slot{background:none;border:0;padding:0;display:flex;flex-direction:column;align-items:center;gap:1px;color:#ffe08a;font:inherit;font-size:10px;line-height:1.2;cursor:pointer;width:46px}.trait-slot span{max-width:46px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.trait-slot svg{display:block}.trait-gap{width:8px;flex:none}.trait-tip{min-height:1em;margin:0 0 4px}.trait-opt{display:flex;gap:10px;align-items:center;width:100%;text-align:left;margin-top:6px;padding:8px;border-radius:10px;border:1.5px solid #3c5a5e;background:linear-gradient(#22343a,#16252a);color:#fff;font:inherit;cursor:pointer}.trait-opt svg{flex:none}.trait-opt span{display:flex;flex-direction:column;gap:2px}.trait-opt small{color:#cfe3e6;font-size:12px}\n.tabs{gap:6px;margin:6px 0}table.records tr.pick{cursor:pointer}table.records tr.pick:hover td{background:var(--k-pick)}td.key{font-weight:700;-webkit-text-stroke:.4px currentColor}\n.fall-banner{color:#fff;background:linear-gradient(#ff8a3d,#d9480f);text-shadow:0 2px 0 #5a2a00}.champ-banner{color:#5a2a00;background:linear-gradient(#ffe066,#f2b705)}\n.stats.grow{grid-template-columns:repeat(3,1fr)}\n.title-banner{text-align:center;font-family:'Black Han Sans',sans-serif;font-size:22px;margin:10px 0;padding:8px 6px;border:3px solid #000;border-radius:12px;color:#fff;background:linear-gradient(#7c4dff,#4527a0);text-shadow:0 2px 0 #1a0a4a;animation:bannerIn .6s ease-out both}\ntable.records td.note{white-space:nowrap;text-align:left;font-size:.6875rem;font-weight:500;line-height:1.35;-webkit-text-size-adjust:100%;text-size-adjust:100%}\n:host{all:initial;display:block;background:var(--k-bg)}\n.career-bar{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:8px;max-width:520px;margin:0 auto;padding:8px 10px;background:var(--k-bar);border-bottom:2px solid #000}\n.career-bar b{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:18px;color:var(--k-title);flex:1}\n.career-bar .btn{font-size:14px;padding:6px 12px}\n@media (hover:hover) and (pointer:fine){.btn[data-kbd]::after{content:attr(data-kbd);margin-left:6px;padding:0 5px;border:1px solid currentColor;border-radius:4px;font:600 11px/1.5 system-ui,sans-serif;opacity:.7;vertical-align:middle}}\n:host([data-theme=v4]){--gold:#e9c46a;--blue:#3b6ea5;--red:#c0392b;--ink:#0f151c;--line:#2c3a48;--paper:#f4ecd8}\n:host([data-theme=v4]) .board{background:#131b24}\n:host([data-theme=v4]) .dot{background:#263241;border:1px solid #0b1016}\n:host([data-theme=v4]) .dot.b.on{background:#4caf7a;box-shadow:none}\n:host([data-theme=v4]) .dot.s.on{background:#e9c46a;box-shadow:none}\n:host([data-theme=v4]) .dot.o.on{background:#d9534f;box-shadow:none}\n:host([data-theme=v4]) .bases i{background:#263241;border:1px solid #0b1016}\n:host([data-theme=v4]) .bases i.on{box-shadow:none}\n:host([data-theme=v4]) .card{background:#1a2430;border:1px solid var(--line);box-shadow:none}\n:host([data-theme=v4]) .card .lb{color:#93a8bb}\n:host([data-theme=v4]) .card .nm{-webkit-text-stroke:0}\n:host([data-theme=v4]) .card .sub{color:#d5dee6}\n:host([data-theme=v4]) .btn{border:1px solid rgba(0,0,0,.45);border-radius:10px;background:#3b6ea5;box-shadow:0 2px 0 rgba(0,0,0,.35);text-shadow:none;-webkit-text-stroke:0}\n:host([data-theme=v4]) .btn:active{box-shadow:0 0 0 rgba(0,0,0,.35)}\n:host([data-theme=v4]) #btnPitch{background:#2e7d5b;-webkit-text-stroke:0}\n:host([data-theme=v4]) #btnSwing{background:#b23a32;-webkit-text-stroke:0;letter-spacing:2px}\n:host([data-theme=v4]) .btn.gray{background:#3d4a57}\n:host([data-theme=v4]) .btn.red{background:#a83232}\n:host([data-theme=v4]) .btn.gold{background:var(--paper);color:#2a2016;-webkit-text-stroke:0}\n:host([data-theme=v4]) .btn.kakao{background:#fee500;color:#191919;-webkit-text-stroke:0}\n:host([data-theme=v4]) .title{color:var(--paper);-webkit-text-stroke:0;text-shadow:0 2px 0 rgba(0,0,0,.45)}\n:host([data-theme=v4]) .title small{color:#93a8bb;text-shadow:none}\n:host([data-theme=v4]) h3{color:var(--gold);-webkit-text-stroke:0}\n:host([data-theme=v4]) h4{color:#9fb6c9}\n:host([data-theme=v4]) input,:host([data-theme=v4]) select,:host([data-theme=v4]) textarea{background:#0f151c;border:1px solid #34465a}\n:host([data-theme=v4]) .seg{border:1px solid #34465a}\n:host([data-theme=v4]) .seg button{box-shadow:none;background:#1a2531;color:#93a8bb}\n:host([data-theme=v4]) .seg button.on{background:var(--paper);color:#2a2016}\n:host([data-theme=v4]) .btn{background:#26384a;border-color:#45607a;box-shadow:none}\n:host([data-theme=v4]) .btn.gray{background:#1d2a37;border-color:#3a4d61}\n:host([data-theme=v4]) .btn.gold{border-color:transparent}\n:host([data-theme=v4]){--k-bg:#0f151c;--k-fg:#e6edf3;--k-app:linear-gradient(#17212c,#10171f);--k-title:#f4ecd8;--k-stroke:transparent;--k-muted:#93a8bb;--k-panel:#1a2430;--k-tbl:#0f151c;--k-line:#1e2a36;--k-th:#93a8bb;--k-hi:#e9c46a;--k-input:#0f151c;--k-bar:#1a2531;--k-pick:rgba(233,196,106,.12);--k-ver:#6c7f90;--k-same:#93a8bb}\n:host([data-theme=v4]) h2{color:#e9c46a}:host([data-theme=v4]) table,:host([data-theme=v4]) .stats li,:host([data-theme=v4]) .status li{border:1px solid #2c3a48}:host([data-theme=v4]) .career-bar{border-bottom:1px solid #2c3a48}:host([data-theme=v4]) .btn.primary{background:#3b6ea5}:host([data-theme=v4]) .btn.danger{background:#a83232}:host([data-theme=v4]) .btn.ghost{background:#3d4a57}\n:host([data-theme=mc]){--gold:#ffff55;--mcg:#8b8b8b}\n:host([data-theme=mc]) .btn,:host([data-theme=mc]) .seg button{border-radius:0!important;border:2px solid #000!important;\n  background:#7a7a7a!important;color:#e0e0e0!important;text-shadow:2px 2px 0 #3f3f3f!important;-webkit-text-stroke:0!important;\n  box-shadow:inset 2px 2px 0 #aaa,inset -2px -2px 0 #555!important}\n:host([data-theme=mc]) .btn:active{box-shadow:inset -2px -2px 0 #aaa,inset 2px 2px 0 #555!important}\n:host([data-theme=mc]) #btnSwing{background:#3c8527!important;color:#fff!important;box-shadow:inset 3px 3px 0 #6cc24a,inset -3px -3px 0 #1f5714!important;letter-spacing:4px}\n:host([data-theme=mc]) #btnPitch{background:#3d6eaa!important;box-shadow:inset 3px 3px 0 #6f9fd8,inset -3px -3px 0 #22446e!important}\n:host([data-theme=mc]) .btn.gold,:host([data-theme=mc]) .seg button.on{background:#c6a33a!important;color:#fff!important;box-shadow:inset 2px 2px 0 #f1d679,inset -2px -2px 0 #7d6118!important}\n:host([data-theme=mc]) .board{background:#c6c6c6!important;border-top:3px solid #fff;border-bottom:3px solid #555}\n:host([data-theme=mc]) .card{background:#c6c6c6!important;border:3px solid #000!important;border-radius:0!important;box-shadow:inset 3px 3px 0 #fff,inset -3px -3px 0 #555!important}\n:host([data-theme=mc]) .card .lb{color:#404040!important}\n:host([data-theme=mc]) .card .nm{color:#3f3f3f!important}\n:host([data-theme=mc]) .card .nm.sp{color:#aa00aa!important}\n:host([data-theme=mc]) .card .sub{color:#3f3f3f!important}\n:host([data-theme=mc]) .dot{border-radius:0!important}\n:host([data-theme=mc]) .bases i{border-radius:0!important}\n:host([data-theme=mc]) .title{color:#ffff55!important;text-shadow:4px 4px 0 #3f3f15!important;-webkit-text-stroke:0!important}\n:host([data-theme=mc]) .title small{color:#3f3f3f!important;text-shadow:none!important}\n:host([data-theme=mc]) h3,:host([data-theme=mc]) h4{color:#3f3f3f!important;-webkit-text-stroke:0!important}\n:host([data-theme=mc]) input,:host([data-theme=mc]) select{background:#000!important;color:#fff!important;border:2px solid #a0a0a0!important;border-radius:0!important}\n:host([data-theme=mc]) .big{color:#ffff55!important}\n:host([data-theme=mc]){--k-bg:#2b1d0e;--k-fg:#fff;--k-app:repeating-linear-gradient(0deg,rgba(0,0,0,.08) 0 4px,transparent 4px 8px),repeating-linear-gradient(90deg,rgba(0,0,0,.06) 0 4px,transparent 4px 8px),linear-gradient(#866043,#6b4a30);--k-title:#ffff55;--k-stroke:#3f3f15;--k-muted:#ece3d0;--k-panel:#8b8b8b;--k-tbl:#8b8b8b;--k-line:#6b6b6b;--k-th:#fff;--k-hi:#ffff55;--k-input:#000;--k-bar:linear-gradient(#5d9b3a 0 6px,#866043 6px);--k-pick:rgba(255,255,85,.2);--k-ver:#d8c8a8;--k-same:#e0e0e0}\n:host([data-theme=mc]) .card{--k-fg:#2b2b2b;--k-muted:#404040;--k-title:#3f3f3f;--k-stroke:transparent;--k-hi:#7a5c00;--k-same:#555;color:var(--k-fg)}:host([data-theme=mc]) table,:host([data-theme=mc]) .stats li,:host([data-theme=mc]) .status li{--k-fg:#fff;--k-muted:#f0f0f0;--k-hi:#ffff55;--k-same:#e0e0e0;color:#fff;text-shadow:1px 1px 0 #3f3f3f;border:2px solid #000;border-radius:0}:host([data-theme=mc]) th{background:#5a5a5a}:host([data-theme=mc]) tr:nth-child(even) td{background:#7f7f7f}:host([data-theme=mc]) .portrait,:host([data-theme=mc]) .scene,:host([data-theme=mc]) .live-board,:host([data-theme=mc]) .chip{border-radius:0}:host([data-theme=mc]) .career-bar{border-bottom:4px solid #3b2a18}:host([data-theme=mc]) .career-bar b{color:#fff;text-shadow:3px 3px 0 #3f3f3f}:host([data-theme=mc]) .btn.primary{background:#3d6eaa!important}:host([data-theme=mc]) .btn.danger{background:#aa2a2a!important}:host([data-theme=mc]) .field input{border-radius:0}\n:host([data-theme=night]){--gold:#ffac6e;--blue:#93edf2;--red:#ff8ebc;--muted:#b7c6df;background:#080e1c;color:#ecf4ff}\n:host([data-theme=night]) .board{background:#10162b;border-color:#344665}\n:host([data-theme=night]) .card{\n  background:#10172b;color:#ecf4ff;border-color:#364765\n}\n:host([data-theme=night]) .title{color:#abefef;text-shadow:none}\n:host([data-theme=night]) .btn,:host([data-theme=night]) .seg button{\n  background:#192540;color:#eaf5ff;border:1px solid #658198;box-shadow:none;border-radius:2px 9px 2px 9px\n}\n:host([data-theme=night]) .btn.gold,:host([data-theme=night]) .seg button.on{\n  background:#a3efef;color:#111c29;border-color:#afe9ee;box-shadow:0 0 13px #53e7ef4f\n}\n:host([data-theme=night]) :is(input,select,textarea){background:#111b32;color:#ecf4ff;border-color:#62748d}\n:host([data-theme=night]) :focus-visible{outline:2px solid #ffc384;outline-offset:2px}\n:host([data-theme=night]) .dot.on,:host([data-theme=night]) .bases i.on{box-shadow:0 0 6px currentColor}\n:host([data-theme=night]){--k-bg:#080e1c;--k-fg:#ecf4ff;--k-app:linear-gradient(160deg,#14182e 0%,#080f1c 65%);--k-title:#abefef;--k-stroke:transparent;--k-muted:#b7c6df;--k-panel:#10172b;--k-tbl:#0c1326;--k-line:#26344f;--k-th:#b7c6df;--k-hi:#ffac6e;--k-input:#111b32;--k-bar:#10162b;--k-pick:rgba(147,237,242,.12);--k-ver:#7d8aa3;--k-same:#9fb0c9}\n:host([data-theme=night]) h2{color:#ffac6e}:host([data-theme=night]) table,:host([data-theme=night]) .stats li,:host([data-theme=night]) .status li{border:1px solid #364765}:host([data-theme=night]) .career-bar{border-bottom:1px solid #344665}:host([data-theme=night]) .btn.primary{background:#1d3a5c}:host([data-theme=night]) .btn.danger{background:#51233e;color:#ffcae2}\n:host([data-theme=excel]){--gold:#107c41;--blue:#2b579a;--red:#c42b1c;--muted:#5f6368;--line:#d4d4d4;background:#e6e6e6;color:#1f1f1f;font-family:\"Malgun Gothic\",\"Apple SD Gothic Neo\",\"Segoe UI\",Calibri,sans-serif}\n:host([data-theme=excel]) .board{background:#fff;border-color:#d4d4d4}\n:host([data-theme=excel]) .dot{border-color:#9e9e9e;background:#fff}\n:host([data-theme=excel]) .dot.on{box-shadow:none}\n:host([data-theme=excel]) .bases i{background:#fff;border-color:#9e9e9e}\n:host([data-theme=excel]) .card{background:#fff;color:#1f1f1f;border:1px solid #c8c8c8;border-radius:2px;box-shadow:0 6px 18px rgba(0,0,0,.18)}\n:host([data-theme=excel]) .card{box-shadow:none}\n:host([data-theme=excel]) .title,:host([data-theme=excel]) h3,:host([data-theme=excel]) h4{color:#107c41;font-weight:600}\n:host([data-theme=excel]) .btn,:host([data-theme=excel]) .seg button,:host([data-theme=excel]) #btnPitch,:host([data-theme=excel]) #btnSwing{background:#fdfdfd;color:#1f1f1f;border:1px solid #c8c8c8;border-radius:2px;box-shadow:none;font-weight:400}\n:host([data-theme=excel]) .btn:hover{background:#e9f3ec;border-color:#107c41}\n:host([data-theme=excel]) .btn.gold,:host([data-theme=excel]) .seg button.on{background:#107c41;color:#fff;border-color:#0b5a2f}\n:host([data-theme=excel]) .btn.gray{background:#f3f3f3;color:#444}\n:host([data-theme=excel]) :is(input,select,textarea){background:#fff;color:#1f1f1f;border:1px solid #c8c8c8;border-radius:0}\n:host([data-theme=excel]) :focus-visible{outline:2px solid #107c41;outline-offset:-1px}\n:host([data-theme=excel]){--k-bg:#fff;--k-fg:#1f1f1f;--k-app:linear-gradient(#e1e1e1 1px,transparent 1px) 0 0/64px 20px,linear-gradient(90deg,#e1e1e1 1px,transparent 1px) 0 0/64px 20px,#fff;--k-title:#107c41;--k-stroke:transparent;--k-muted:#5f6368;--k-panel:#fff;--k-tbl:#fff;--k-line:#d4d4d4;--k-th:#444;--k-hi:#107c41;--k-input:#fff;--k-bar:#107c41;--k-pick:#e9f3ec;--k-ver:#e6f2ea;--k-same:#777}\n:host([data-theme=excel]) *{font-family:\"Malgun Gothic\",\"Apple SD Gothic Neo\",\"Segoe UI\",Calibri,sans-serif!important;text-shadow:none!important}:host([data-theme=excel]) h2{color:#107c41;font-weight:600}:host([data-theme=excel]) table,:host([data-theme=excel]) .stats li,:host([data-theme=excel]) .status li{border:1px solid #bfbfbf;border-radius:0}:host([data-theme=excel]) th{background:#f3f3f3;color:#444;font-weight:400}:host([data-theme=excel]) td{border-right:1px solid #e1e1e1}:host([data-theme=excel]) .career-bar{border-bottom:1px solid #0b5a2f;color:#fff}:host([data-theme=excel]) .career-bar b{color:#fff}:host([data-theme=excel]) .portrait,:host([data-theme=excel]) .scene,:host([data-theme=excel]) .live-board{filter:grayscale(.9) contrast(.85) brightness(1.1);border-radius:0}:host([data-theme=excel]) .chip{border-radius:0;background:#f3f3f3;color:#1f1f1f;border:1px solid #d4d4d4}:host([data-theme=excel]) .btn.primary{background:#107c41;color:#fff;border-color:#0b5a2f}:host([data-theme=excel]) .btn.danger{background:#fff;color:#c42b1c;border-color:#c42b1c}:host([data-theme=excel]) .btn.ghost{background:#f3f3f3;color:#444}:host([data-theme=excel]) .stk-up{color:#c42b1c}:host([data-theme=excel]) .stk-down{color:#2b579a}:host([data-theme=excel]) .btn.stk-buy{background:#fff;color:#c42b1c;border:1px solid #c42b1c}:host([data-theme=excel]) .btn.stk-sell{background:#fff;color:#2b579a;border:1px solid #2b579a}/* 감독모드 화면. 색은 선수키우기와 같은 --k-* 변수를 쓴다. */\n.mg-shell{overflow-x:clip}\n.mg-shell .career-app{padding-bottom:calc(72px + env(safe-area-inset-bottom,0px))}\n.mg-shell h1{font-size:26px;margin:0 0 4px}.mg-shell h2{margin:0 0 6px}.mg-shell h3{font-size:16px;margin:14px 0 6px;color:var(--k-title);font-weight:normal}\n.mg-shell p{margin:6px 0;overflow-wrap:anywhere;word-break:keep-all;line-height:1.5}\n.mg-shell .btn,.mg-sheet .btn{min-height:44px;margin:0;word-break:keep-all}\n.mg-shell .btn:disabled{opacity:.4;cursor:default}\n.mg-shell :is(button,select,input):focus-visible{outline:3px solid var(--k-hi);outline-offset:1px}\n.mg-main{display:block;width:100%;min-height:54px!important;font-size:20px;margin:12px 0 8px!important}\n.mg-wide{display:block;width:100%;margin:8px 0!important}\n.mg-row{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.mg-row\u003e*{flex:1 1 30%;min-width:0}.mg-row .btn{font-size:15px;padding:8px 6px}\n.mg-small{font-size:14px;padding:6px 10px;flex:none}\n.mg-link{background:none;border:0;color:var(--k-title);font:inherit;font-size:14px;min-height:44px;padding:4px 0;text-decoration:underline;cursor:pointer}\n.mg-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.mg-chip{font-size:14px;padding:6px 12px}.mg-chip:not(.on){opacity:.75}\n.mg-msg{background:var(--k-pick);border:1px solid var(--k-hi);border-radius:8px;padding:10px 12px}\n.ok{color:#5fd38a}.mid{color:var(--k-hi)}.bad{color:#ff8f80}\n:host([data-theme=excel]) .ok,:host([data-theme=mc]) .card .ok{color:#0b6b3a}:host([data-theme=excel]) .bad,:host([data-theme=mc]) .card .bad{color:#b3261e}:host([data-theme=excel]) .mid,:host([data-theme=mc]) .card .mid{color:#7a5c00}\n.mg-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}\n.mg-club{display:flex;flex-direction:column;gap:3px;align-items:flex-start;text-align:left;border-left-width:8px!important;border-left-style:solid!important;font-size:14px;font-family:inherit}.mg-club b{font-size:17px}.mg-club span{font-size:13px;opacity:.9}\n.mg-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}.mg-rank{text-align:right;flex:none}.mg-rank b{display:block;font-size:26px;color:var(--k-title)}.mg-rank span{font-size:14px}\n.mg-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(70px,1fr));gap:6px;margin:10px 0}.mg-stats div{display:flex;flex-direction:column;gap:2px;border-top:1px solid var(--k-line);padding-top:6px}.mg-stats span{font-size:12px;color:var(--k-muted)}.mg-stats b{font-weight:normal;font-size:17px}\n.mg-next{display:flex;flex-direction:column;gap:3px;margin-top:10px}.mg-next b{font-size:18px;font-weight:normal}.mg-next span{color:var(--k-muted);font-size:14px}\n.mg-mail{border-top:1px solid var(--k-line);padding:8px 0}.mg-mail b{font-weight:normal;font-size:16px;margin-right:8px}.mg-mail p{margin:3px 0}\n.mg-line{border-top:1px solid var(--k-line);padding:7px 0;margin:0!important;font-size:15px}\n.mg-prow{display:flex;align-items:center;gap:10px;width:100%;min-height:52px;padding:7px 4px;border:0;border-top:1px solid var(--k-line);background:none;color:inherit;font:inherit;text-align:left}\n.mg-tap{cursor:pointer}.mg-tap.on{background:var(--k-pick);box-shadow:inset 4px 0 0 var(--k-hi);padding-left:12px}\n.mg-info{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;overflow-wrap:anywhere}.mg-info b{font-weight:normal;font-size:16px}.mg-name{display:flex;gap:6px;align-items:center}\n.mg-tag{font-style:normal;font-size:11px;border:1px solid var(--k-line);border-radius:4px;padding:1px 5px;color:var(--k-muted);flex:none}.mg-tag.on{color:var(--k-title);border-color:currentColor}\n.mg-ovr{flex:none;display:flex;flex-direction:column;align-items:flex-end;max-width:38%;text-align:right}.mg-ovr b{font-size:20px;font-weight:normal}\n.mg-toggle{display:flex;align-items:center;gap:10px;min-height:44px;font-size:15px;cursor:pointer}.mg-toggle input{width:22px;height:22px;flex:none;accent-color:#2f7fe0}\n.mg-select{min-height:44px;padding:6px 8px;font:inherit;font-size:16px;color:var(--k-fg);background:var(--k-input);border:1px solid var(--k-line);border-radius:8px;max-width:100%}\n.mg-order{list-style:none;margin:8px 0;padding:0}.mg-order li{display:flex;align-items:center;gap:6px;border-top:1px solid var(--k-line);padding:5px 0}.mg-order .mg-select{width:92px;font-size:14px;padding:4px;flex:none}\n.mg-no{width:18px;text-align:center;color:var(--k-title);flex:none}.mg-arrow{padding:0!important;width:40px;min-width:40px;font-size:14px}\n.mg-who{flex:1;min-width:0;min-height:44px;display:flex;flex-direction:column;justify-content:center;gap:1px;background:none;border:0;color:inherit;font:inherit;text-align:left;cursor:pointer;padding:2px 4px;overflow-wrap:anywhere}.mg-who b{font-weight:normal;font-size:16px;text-decoration:underline;text-decoration-color:var(--k-muted);text-underline-offset:3px}\n.mg-slot{display:flex;align-items:center;gap:8px;border-top:1px solid var(--k-line)}.mg-role{width:64px;flex:none;color:var(--k-muted);font-size:14px}\n.mg-deal{display:grid;grid-template-columns:1fr 1fr;gap:8px}.mg-deal div{display:flex;flex-direction:column;gap:3px;background:var(--k-pick);border-radius:8px;padding:8px;font-size:14px;overflow-wrap:anywhere}.mg-deal b{font-weight:normal;color:var(--k-title)}\n.mg-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px}.mg-two .mg-info b{font-size:15px}.mg-two .mg-prow{gap:4px}\n.mg-offer{border-top:1px solid var(--k-line)}\n.mg-leads{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:0 14px}\n.mg-back{position:fixed;inset:0;z-index:9;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center}\n.mg-sheet{width:100%;max-width:560px;max-height:88vh;max-height:88dvh;overflow-y:auto;margin:0!important;border-radius:14px 14px 0 0!important;padding:14px 14px calc(18px + env(safe-area-inset-bottom,0px))!important;color:var(--k-fg);overscroll-behavior:contain}\n.mg-shead{display:flex;justify-content:space-between;gap:8px;align-items:center;position:sticky;top:-14px;background:inherit;padding:6px 0;z-index:1}\n.mg-abil{display:grid;grid-template-columns:1fr 1fr;gap:2px 16px}\n.mg-meter{display:flex;align-items:center;gap:8px;font-size:14px;min-height:26px}.mg-meter\u003espan{flex:none;color:var(--k-muted)}.mg-meter\u003eb{flex:none;font-weight:normal}.mg-bar{flex:1;height:8px;border-radius:4px;background:var(--k-line);overflow:hidden}.mg-bar i{display:block;height:100%;background:#4a96ff}.mg-meter.hi i{background:var(--k-hi)}.mg-meter.mid i{background:#f0a52b}.mg-meter.bad i{background:#ff6b5b}\n.mg-form{display:flex;flex-direction:column;gap:6px}.mg-range{width:100%;height:44px;display:block;accent-color:#2f7fe0}.mg-bid{font-size:18px}\n.mg-score{font-size:13px}.mg-score th,.mg-score td{padding:5px 2px}.mg-names tbody th{color:inherit;font-size:14px;text-align:left}\n.mg-count{display:flex;justify-content:space-between;gap:8px;font-size:17px}.mg-count b{font-weight:normal;color:var(--k-title)}\n.mg-field{display:block;width:100%;max-height:34vh;margin:6px 0}.mg-field .g{fill:#2f7a3e}.mg-field .d{fill:#a9743f}.mg-field .l{stroke:#fff;stroke-width:1.5;fill:none}.mg-field .b{fill:#fff;stroke:#333}.mg-field .b.on{fill:#ffd23f}.mg-field .t{fill:#fff;font-size:12px;text-anchor:middle;paint-order:stroke;stroke:#000;stroke-width:3px}\n.mg-field .ball{fill:none;stroke:#cfd8dc;stroke-width:2.5;stroke-dasharray:1;animation:mgfly .45s ease-out both}.mg-field .hit{stroke:#ffd23f}.mg-field .dot{fill:#fff;stroke:#333;animation:mgdot .45s step-end both}\n@keyframes mgfly{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}@keyframes mgdot{from{opacity:0}to{opacity:1}}\n.mg-ev{font-size:18px;text-align:center;min-height:1.5em}.mg-stop{text-align:center;background:var(--k-pick);border:1px solid var(--k-hi);border-radius:8px;padding:8px;color:var(--k-hi)}\n.mg-duel{display:grid;grid-template-columns:1fr 1fr;gap:10px;border-top:1px solid var(--k-line);padding-top:8px}.mg-duel\u003ediv{display:flex;flex-direction:column;gap:2px;min-width:0}.mg-duel b{font-weight:normal;font-size:17px}.mg-duel .mg-meter b{font-size:12px}\n.mg-final{font-size:24px;margin:8px 0!important}.mg-run{font-size:20px}\n.mg-nav .career-bottom-tab.on{color:var(--k-title);box-shadow:inset 0 3px 0 var(--k-title)}\n.mg-live .mg-pad{position:sticky;bottom:0;z-index:2;margin-bottom:0}.mg-live .mg-pad .mg-main{margin-top:0!important}\n@media (max-width:360px){.mg-nav .career-bottom-tab{font-size:13px;padding:1px 0}.mg-field{max-height:26vh}.mg-order .mg-select{width:78px;font-size:13px}.mg-arrow{width:34px;min-width:34px}.mg-two{grid-template-columns:1fr}.mg-row .btn{font-size:14px}}\n@media (max-width:719px){.mg-live .mg-cols,.mg-live .mg-cols\u003ediv{display:contents}}\n@media (min-width:720px){.mg-live .mg-pad{position:sticky;top:62px;bottom:auto}.mg-shell .career-app,.mg-shell .career-bar,.mg-shell .mg-nav{max-width:1080px}.mg-shell .mg-nav{width:min(100%,1080px)}.mg-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 14px;align-items:start}.mg-list{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}.mg-two .mg-list,.mg-sheet .mg-list{display:block}.mg-back{align-items:center}.mg-sheet{border-radius:14px!important}}\n@media (max-height:480px) and (min-width:640px){.mg-field{max-height:40vh}.mg-live .mg-pad{padding:8px}.mg-live .mg-pad .mg-main{min-height:46px!important;margin-bottom:6px!important}.mg-shell .career-app{padding-top:4px}.mg-live .mg-cols{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}}\n@media (prefers-reduced-motion:reduce){.mg-field .ball,.mg-field .dot{animation:none}}\n:host([data-over]){overflow:hidden!important;background:none!important}:host([data-over]) .mg-back{background:rgba(0,0,0,.35)}:host([data-over]) .mg-shell{background:none!important;min-height:0}:host([data-over]) .mg-shell\u003e:not(.mg-back){visibility:hidden}\n:host([data-theme=excel]) .mg-nav .career-bottom-tab{color:#fff!important}:host([data-theme=excel]) .mg-nav .career-bottom-tab.on{box-shadow:inset 0 3px 0 #fff}\n\n/* FM에서 착안한 일괄 전술판: 야구 다이아몬드, 위치별 카드, 예약/적용. */\n.mg-tactics{max-width:980px!important}\n.mg-tac-status{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;padding:10px;border:1px solid #6faa91;background:#173f38;color:#e1ffed;border-radius:8px;font-size:13px}\n.mg-tac-grid{display:grid;grid-template-columns:1fr minmax(175px,.75fr);gap:12px;align-items:start}\n.mg-tac-field{position:relative;aspect-ratio:360/350;background:linear-gradient(140deg,#14372e,#225144);overflow:hidden;border-radius:10px;min-width:0}\n.mg-tac-diamond{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}\n.mg-tac-pos{position:absolute;transform:translate(-50%,-50%);width:26%;max-width:128px;min-height:44px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;border:1px solid #7ba996;background:#102d29;color:#e9fff1;border-radius:5px;padding:3px;cursor:pointer;box-shadow:0 3px 6px #0005}\n.mg-tac-pos span{color:#8cc8af;font-size:10px}.mg-tac-pos b{font-size:13px;font-weight:700;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mg-tac-pos small{font-size:10px;color:#b9d8ce}\n.mg-tac-pos.pending{border-color:#e9ac55}.mg-tac-pos.selected{border:2px solid #ffda77;box-shadow:0 0 0 2px #ffe4a244}\n.mg-tac-choices{min-width:0;max-height:430px;overflow:auto;overscroll-behavior:contain}.mg-tac-choices h3{margin-top:0}.mg-tac-choice{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;text-align:left;gap:4px;width:100%;min-height:50px;padding:7px;border:0;border-bottom:1px solid var(--k-line);background:transparent;color:inherit;font:inherit;cursor:pointer;overflow-wrap:anywhere}.mg-tac-choice b{font-size:15px}.mg-tac-choice span{font-size:12px;color:var(--k-muted)}.mg-tac-choice.selected{background:var(--k-pick);box-shadow:inset 3px 0 var(--k-hi)}\n.mg-tac-review{border-top:1px solid var(--k-line);margin-top:10px}.mg-tac-review p{font-size:13px}.mg-tac-actions{position:sticky;bottom:-8px;background:var(--k-card,var(--k-input));padding:6px 0;z-index:2}.mg-tac-actions .btn.primary{flex:2 1 40%}\n@media(max-width:680px){.mg-tac-grid{grid-template-columns:1fr}.mg-tac-field{width:100%;max-width:460px;margin:auto}.mg-tac-choices{max-height:210px;min-height:0;overflow:auto}.mg-tac-choices h3{position:sticky;top:0;background:var(--k-card,var(--k-input));z-index:1}}\n\n/* 선수단 뎁스: 실제 수비 포지션 위의 추천 라인업과 클릭 가능한 후보 카드. */\n.mg-depth-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-top:14px}.mg-depth-head h3{margin:0 0 6px}\n.mg-depth-field{position:relative;width:100%;max-width:670px;height:clamp(360px,56vw,430px);margin:10px auto 18px;background:radial-gradient(ellipse at 50% 30%,#326b55,#183c34 73%);overflow:hidden;border-radius:10px;border:1px solid #569780;box-sizing:border-box}\n.mg-depth-diamond{pointer-events:none;position:absolute;inset:0;width:100%;height:100%;opacity:.9}\n.mg-depth-slot{position:absolute;transform:translate(-50%,-50%);width:30%;max-width:156px;min-width:0;min-height:58px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:5px 3px;color:#f3faf1;background:#102e29;border:1px solid #7da58f;border-radius:5px;font:inherit;cursor:pointer;box-shadow:0 3px 6px #0005;text-align:center}\n.mg-depth-slot span{font-size:10px;line-height:1.15;color:#bfe2ca;max-width:100%;white-space:nowrap}.mg-depth-slot b{font-size:15px;line-height:1.2;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mg-depth-slot small{font-size:10px;line-height:1.2;color:#d7ecdb;max-width:100%}\n.mg-depth-slot.farm{border:1px dashed #ded9ad;background:#48533b}.mg-depth-slot.caution{border-color:#edbd66}.mg-depth-slot.vacant{background:#25433bd0;border-style:dashed;opacity:.8;cursor:default}.mg-depth-slot.vacant b{color:#e9d9b8}\n.mg-depth-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:8px;margin:12px 0 18px}.mg-depth-group{min-width:0;border:1px solid var(--k-line);border-radius:8px;padding:7px;background:var(--k-input)}\n.mg-depth-group-title{display:flex;align-items:center;justify-content:space-between;gap:4px;border-bottom:1px solid var(--k-line);padding:3px 3px 6px;color:var(--k-title)}.mg-depth-group-title small{font-size:12px;color:var(--k-muted)}\n.mg-depth-first,.mg-depth-bench{display:grid;grid-template-columns:34px minmax(0,1fr);align-items:start;gap:0 5px}.mg-depth-first+.mg-depth-bench{border-top:1px solid var(--k-line);margin-top:3px}.mg-depth-bench\u003e.mg-depth-player:not(:first-of-type){grid-column:2}.mg-depth-kind{font-size:11px;color:var(--k-muted);line-height:1.3;align-self:start;padding-top:13px}\n.mg-depth-player{min-width:0;width:100%;min-height:44px;padding:4px 2px;background:none;border:0;color:inherit;display:flex;align-items:center;text-align:left;gap:4px;font:inherit;cursor:pointer}.mg-depth-player+.mg-depth-player{border-top:1px solid var(--k-line)}\n.mg-depth-ident{display:flex;flex-direction:column;min-width:0;gap:2px;flex:1}.mg-depth-name{display:flex;align-items:center;gap:4px;min-width:0}.mg-depth-name b{font-weight:normal;font-size:14px;overflow-wrap:anywhere}.mg-depth-ident small{font-size:11px;color:var(--k-muted);overflow-wrap:anywhere}\n.mg-depth-stat{flex:none;text-align:right;display:flex;flex-direction:column;max-width:36%}.mg-depth-stat b{font-size:16px;font-weight:normal}.mg-depth-stat small{font-size:10px;overflow-wrap:anywhere}\n.mg-depth-summary{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;margin:10px 0 12px}.mg-depth-summary\u003ediv{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:61px;gap:3px;border:1px solid var(--k-line);border-radius:6px;background:var(--k-input);text-align:center}.mg-depth-summary b{font-size:20px;font-weight:normal;color:var(--k-title)}.mg-depth-summary span{font-size:11px;color:var(--k-muted)}\n.mg-pitch-group{border-top:1px solid var(--k-line);margin-top:14px;padding-top:2px}.mg-pitch-group:first-of-type{margin-top:0}.mg-pitch-group .mg-depth-head{margin-top:10px}.mg-pitch-group .mg-prow:first-child{border-top:0}.mg-pitch-group .mg-name{flex-wrap:wrap}\n@media(max-width:360px){.mg-depth-field{height:360px}.mg-depth-slot{padding:4px 1px;gap:1px;min-height:57px}.mg-depth-slot b{font-size:13px}.mg-depth-slot span,.mg-depth-slot small{font-size:9px}.mg-depth-summary span{font-size:10px}}\n\n/* 개별 훈련 · 기존 테마 토큰과 터치 타깃 유지 */\n.mg-training-overview{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:8px 0}\n.mg-training-overview\u003ediv{display:flex;flex-direction:column;gap:4px;border:1px solid var(--k-line);border-radius:7px;padding:8px 6px;min-width:0}\n.mg-training-overview span{color:var(--k-muted);font-size:12px;overflow-wrap:anywhere}.mg-training-overview b{color:var(--k-title);font-size:18px;font-weight:normal}\n.mg-training-panel{margin:14px 0;padding:10px 0;border-top:1px solid var(--k-line);border-bottom:1px solid var(--k-line)}\n.mg-training-summary{display:flex;justify-content:space-between;align-items:center;gap:8px;background:var(--k-pick);border-radius:6px;padding:8px;margin-bottom:6px}\n.mg-training-summary b{font-weight:normal}.mg-training-group{padding:10px 0;border-top:1px solid var(--k-line)}\n.mg-training-group h4{font-weight:normal;color:var(--k-title);margin:0;font-size:15px}\n.mg-training-controls{display:grid;grid-template-columns:minmax(0,1fr) minmax(68px,auto);gap:8px}\n.mg-training-controls .mg-select{min-width:0;width:100%}.mg-training-controls .btn{padding:6px 12px}\n@media(max-width:420px){.mg-training-overview span{font-size:11px}.mg-training-overview b{font-size:16px}.mg-training-controls .mg-select{font-size:14px}}\n\n/* 감독모드 커뮤니티 */\n.mg-community-filter .mg-select,.mg-community-search{flex:1;min-width:0;max-width:100%;font-size:14px}\n.mg-community-post{width:100%;text-align:left;background:none;color:inherit;display:flex;flex-direction:column;gap:6px;padding:13px 2px;border:0;border-bottom:1px solid #ffffff1a;border-radius:0;overflow-wrap:anywhere;white-space:normal;cursor:pointer}\n.mg-community-post strong{font-size:16px;line-height:1.45}\n.mg-post-preview{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-line;font-size:14px;line-height:1.5;opacity:.82}\n.mg-community-body{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6}\n.mg-comment{padding:12px 0;border-top:1px solid #ffffff1a}\n.mg-comment.reply{margin-left:18px;padding-left:10px;border-left:2px solid #ffffff24}\n.mg-comment-sticker{display:block;object-fit:contain;margin-top:8px}\n\n.mg-training-members{max-height:min(320px,42vh);overflow-y:auto;overscroll-behavior:contain;padding-right:4px}.mg-training-members label{cursor:pointer;display:flex;align-items:center;gap:10px;min-height:44px}.mg-training-members input[type=checkbox]{flex:0 0 22px;width:22px;height:22px;accent-color:var(--mg-accent,#a8e9ef)}\n\n.mg-training-members label\u003ediv{flex:1;text-align:left}.mg-training-members label\u003ediv p{text-align:left}\n.mg-cap-summary{padding:10px;border:1px solid #788793;border-radius:6px;margin:8px 0 12px;display:grid;gap:5px}.mg-cap-summary\u003eb{font-size:17px}.mg-cap-summary .mg-row{margin:0}\n.mg-fa-quota{padding:8px;border-radius:4px;background:#243648;color:#f1f5fa;font-size:13px;font-weight:700}\n.mg-fa-rules{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:8px 0}.mg-fa-rules\u003ediv{border:1px solid #798896;border-radius:4px;padding:8px 5px;display:grid;gap:3px;font-size:11px;text-align:center}.mg-fa-grade{display:inline-flex;align-items:center;justify-content:center;border:1px solid currentColor;border-radius:4px;padding:1px 5px;font:800 12px/1.4 system-ui,sans-serif;white-space:nowrap}.mg-fa-grade.grade-A{background:#f4c966;color:#3b2500}.mg-fa-grade.grade-B{background:#a6d2e5;color:#173241}.mg-fa-grade.grade-C{background:#c7d3c4;color:#2f4931}.mg-fa-cost{font-size:11px;white-space:normal;line-height:1.4}.mg-fa-protect{display:flex;align-items:center;gap:10px;padding:10px 8px;min-height:44px;border-bottom:1px solid #71818d;font-size:13px}.mg-fa-protect input{width:18px;height:18px;flex:none}\n\n/* v14.1: 같은 감독모드 기능을 두 화면 구조로 배치한다.\n   세로 스마트폰은 하단 메뉴, 태블릿/PC는 왼쪽 관리 메뉴와 넓은 작업 공간.\n   좁은 가로폰은 하단 메뉴를 유지하여 세로 공간이 줄지 않게 한다. */\n.mg-shell{--mg-header-h:64px;min-height:100%;overflow-x:clip}\n.mg-shell .career-bar{max-width:100%;width:100%;padding:8px max(12px,env(safe-area-inset-left));min-height:60px;border-bottom:1px solid var(--k-line)}\n.mg-shell .career-bar b{flex:0 1 auto;white-space:nowrap}\n.mg-bar-context{margin-left:auto;font-size:12px;color:var(--k-muted);font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}\n.mg-shell .career-app{max-width:100%;min-width:0;margin:0 auto;min-height:calc(100dvh - 60px);padding:8px 12px calc(76px + env(safe-area-inset-bottom,0px))}\n.mg-shell main[data-view=stage]{padding-bottom:24px}\n.mg-shell .career-app .card{min-width:0;max-width:100%;overflow-wrap:anywhere}\n.mg-shell .mg-nav{width:100%;max-width:100%;grid-auto-columns:minmax(0,1fr)}\n.mg-shell .mg-nav .career-bottom-tab{font-size:clamp(11px,3.3vw,15px);padding:4px 1px;white-space:normal;overflow-wrap:normal;line-height:1.15}\n.mg-shell .mg-nav .career-bottom-tab.on{background:var(--k-pick)}\n.mg-shell .scroll{max-width:100%;min-width:0;overflow-x:auto;overscroll-behavior-x:contain}\n.mg-shell .scroll table{width:100%;font-variant-numeric:tabular-nums}\n.mg-shell .scroll th,.mg-shell .scroll td{white-space:nowrap}\n.mg-shell .mg-list,.mg-shell .mg-cols,.mg-shell .mg-cols\u003ediv,.mg-roster-workspace\u003ediv,.mg-training-workspace\u003ediv{min-width:0}\n.mg-shell .mg-chips .btn{white-space:normal;overflow-wrap:normal;min-height:44px}\n.mg-shell .mg-name{flex-wrap:wrap}\n.mg-shell .mg-card{min-width:0}\n.mg-shell .mg-stat{font-variant-numeric:tabular-nums}\n.mg-shell .mg-sheet{max-width:720px;scrollbar-gutter:stable}\n.mg-shell .mg-sheet .mg-profile-grid{min-width:0}\n.mg-shell .mg-roster-list\u003eh3{margin:12px 0 4px}\n.mg-shell .mg-training-workspace\u003ediv\u003e.card{margin:8px 0}\n.mg-shell .mg-training-members{scrollbar-gutter:stable}\n@media(max-width:719px),(max-height:480px) and (max-width:959px){\n  .mg-shell .career-app{width:min(100%,640px)}\n  .mg-shell .career-bar{padding:8px 12px}\n  .mg-shell .mg-cols{display:block}\n  .mg-shell .mg-list{display:block}\n  .mg-shell .mg-roster-depth\u003e.mg-depth-field{margin-inline:auto}\n  .mg-shell .mg-roster-workspace{display:block}\n  .mg-shell .mg-training-workspace{display:block}\n  .mg-shell .mg-live .mg-pad{position:sticky;top:auto;bottom:0}\n  .mg-shell .mg-live .mg-cols,.mg-shell .mg-live .mg-cols\u003ediv{display:contents}\n}\n@media(min-width:720px) and (min-height:481px){\n  .mg-shell{display:grid;grid-template-columns:1fr;grid-template-rows:auto 1fr;align-items:start;min-height:100dvh}\n  .mg-shell.mg-with-nav{grid-template-columns:clamp(132px,17vw,184px) minmax(0,1fr)}\n  .mg-shell .career-bar{grid-column:1/-1;grid-row:1;position:sticky;top:0;z-index:7;padding-inline:20px;width:100%;max-width:none}\n  .mg-shell .career-app{grid-row:2;grid-column:1/-1;width:100%;max-width:1500px;padding:12px 16px 24px}\n  .mg-shell.mg-with-nav .career-app{grid-column:2}\n  .mg-shell .mg-nav{grid-row:2;grid-column:1;position:sticky;top:60px;bottom:auto;left:auto;transform:none;display:grid;grid-auto-flow:row;grid-auto-rows:minmax(48px,auto);grid-auto-columns:minmax(0,1fr);gap:4px;padding:12px 8px;width:100%;max-width:none;height:calc(100dvh - 60px - var(--sn-android-nav-bottom,0px));align-content:start;overflow-y:auto;background:var(--k-bar);border-top:0;border-right:1px solid var(--k-line)}\n  .mg-shell .mg-nav .career-bottom-tab{font-size:16px;min-height:48px;text-align:left;padding:8px 12px;border-radius:4px;white-space:nowrap}\n  .mg-shell .mg-nav .career-bottom-tab.on{box-shadow:inset 3px 0 0 var(--k-title);background:var(--k-pick)}\n  .mg-shell .mg-cols{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}\n  .mg-shell main[data-view=stage]{max-width:1260px}\n  .mg-shell .mg-sheet{width:min(100% - 32px,720px);max-height:88dvh}\n  .mg-shell .mg-tactics{width:min(100% - 32px,980px)}\n  .mg-shell .mg-card,.mg-shell .card{border-radius:8px}\n  .mg-shell .mg-depth-field{height:400px}\n  .mg-shell .mg-list{grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:0 12px}\n  .mg-shell .mg-roster-players{display:block}\n  .mg-shell .mg-leads{grid-template-columns:repeat(auto-fit,minmax(min(100%,235px),1fr))}\n  .mg-shell .mg-live .mg-pad{top:72px}\n  .mg-shell .mg-grid{grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}\n}\n@media(min-width:720px) and (max-width:1023px) and (min-height:481px){\n  .mg-shell.mg-with-nav main .mg-cols{display:block}\n  .mg-shell .mg-depth-field{height:390px}\n  .mg-shell.mg-with-nav .mg-roster-workspace{display:block}\n}\n@media(min-width:1024px) and (min-height:481px){\n  .mg-shell .career-app{padding-inline:24px}\n  .mg-shell .mg-roster-workspace{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,.75fr);gap:20px;align-items:start}\n  .mg-shell .mg-roster-list{border-left:1px solid var(--k-line);padding-left:16px}\n  .mg-shell .mg-training-workspace{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:12px;align-items:start}\n  .mg-shell .mg-depth-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr))}\n  .mg-shell main[data-view=tactic]\u003esection{max-width:850px}\n  .mg-shell main[data-view=community]\u003esection{max-width:960px}\n  .mg-shell .mg-live .mg-cols{grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr)}\n}\n@media(max-width:360px){.mg-shell .career-bar{gap:6px;padding-inline:8px}.mg-shell .career-bar .btn{padding-inline:8px;font-size:12px}.mg-shell .career-bar b{font-size:16px}.mg-bar-context{font-size:11px}.mg-shell .career-app{padding-inline:8px}}\n:host([data-theme=excel]) .mg-shell .mg-nav .career-bottom-tab.on{box-shadow:inset 0 3px 0 #fff}\n@media(min-width:720px) and (min-height:481px){:host([data-theme=excel]) .mg-shell .mg-nav .career-bottom-tab.on{box-shadow:inset 3px 0 0 #fff}}\n\n/* Five equal destinations on touch layouts; tactics remains in the home panel. */\n@media(max-width:719px),(max-height:480px){.mg-shell .mg-nav{grid-template-columns:repeat(5,minmax(0,1fr));gap:0}.mg-shell .mg-nav .career-bottom-tab{min-width:0;white-space:nowrap;font-size:clamp(11px,3.5vw,15px);padding-inline:0}}\n\n/* 투수 뎁스: 야수 화면과 같은 왼쪽 전력도 / 오른쪽 전체 선수단 구조. */\n.mg-pitch-board{display:flex;flex-direction:column;gap:5px;min-height:360px;padding:10px;margin:10px 0 18px;background:radial-gradient(ellipse at 50% 30%,#326b55,#183c34 78%);border:1px solid #569780;border-radius:10px;}\n.mg-pitch-rotation{display:flex;align-items:center;gap:10px;flex:1;min-height:64px;width:100%;padding:7px 10px;text-align:left;background:#102e29;border:1px solid #7da58f;border-radius:6px;color:#f3faf1;font:inherit;cursor:pointer;}\n.mg-pitch-rotation.next{border-color:#f4ce83;box-shadow:inset 3px 0 #f4ce83;}\n.mg-pitch-rotation.caution{border-color:#edbd66;}\n.mg-pitch-rotation.vacant{border-style:dashed;background:#25433b;opacity:.7;cursor:default;}\n.mg-pitch-num{align-items:center;display:flex;flex-direction:column;flex:none;min-width:34px;color:#bfe2ca;line-height:1.05;}\n.mg-pitch-num strong{font-size:27px;font-weight:700;color:#e9dcb9;}\n.mg-pitch-num small{font-size:10px;}\n.mg-pitch-ident{display:flex;flex-direction:column;min-width:0;flex:1;gap:2px;}\n.mg-pitch-ident b{font-size:17px;overflow-wrap:anywhere;line-height:1.15;}\n.mg-pitch-ident small{color:#d7ecdb;font-size:10px;line-height:1.2;}\n.mg-pitch-meta{display:flex;flex-direction:column;align-items:flex-end;max-width:35%;text-align:right;gap:1px;}\n.mg-pitch-meta b{font-size:21px;font-variant-numeric:tabular-nums;line-height:1.15;}\n.mg-pitch-meta small{font-size:10px;overflow-wrap:anywhere;}\n.mg-pitch-meta .mg-pitch-next{color:#f7d28b;font-weight:700;}\n.mg-pitch-fat{display:flex;align-items:center;gap:5px;}\n.mg-pitch-fat-bar{height:4px;background:#76968855;flex:1;max-width:100px;border-radius:3px;overflow:hidden;}\n.mg-pitch-fat-bar i{display:block;height:100%;background:#e5be77;}\n.mg-pitch-depth-grid .mg-pitch-group{margin:0;padding:7px;border:1px solid var(--k-line);}\n.mg-pitch-depth-grid .mg-pitch-group .mg-depth-player{padding:3px 2px;}\n@media(min-width:1024px) and (min-height:481px){.mg-pitch-board{min-height:400px;}}\n@media(max-width:360px){.mg-pitch-board{padding:7px;gap:4px;}.mg-pitch-rotation{gap:6px;padding:5px 7px;}.mg-pitch-ident b{font-size:15px;}.mg-pitch-num strong{font-size:23px;}}\n@media(min-width:720px) and (orientation:landscape) and (max-height:480px){\n .mg-shell .career-app:has(.mg-pitch-workspace){width:100%;max-width:none;}\n .mg-shell .mg-pitch-workspace{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,.8fr);gap:10px;align-items:start;}\n .mg-shell .mg-pitch-workspace .mg-roster-list{border-left:1px solid var(--k-line);padding-left:8px;}\n .mg-pitch-rotation{min-height:55px;padding:5px 8px;}\n .mg-pitch-board{min-height:316px;}\n}\n.mg-pitch-search{width:100%;margin:0 0 6px;}\n.mg-pitch-workspace .mg-roster-players [hidden],.mg-pitch-workspace .mg-roster-list p[hidden]{display:none!important;}\n\n/* Offers link: flat, legible, same affordance as other home management links. */\n.mg-offers-link{white-space:normal;overflow-wrap:anywhere;text-align:left!important}\n";
var WATCH_CSS = "/* 감독모드 관전: 본게임 화면 위에 덧씌우는 규칙(본문에 넣는다). 관전하는 동안만 body.mgw가 붙는다. */\n.mgw #app\u003e.top nav,.mgw #moreMenu,.mgw #sn-records,.mgw #modeTag,.mgw #dsB,.mgw #pad,.mgw #spd2,.mgw #n9RunnerActions,.mgw #zoomZ,.mgw #app\u003e.ctrl\u003e*:not(#mgWatch){display:none!important}\n.mgw #app\u003e.ctrl{display:block;padding:6px 8px calc(8px + env(safe-area-inset-bottom,0px))}\n#mgWatch{font:600 13px/1.3 system-ui,sans-serif;display:flex;flex-direction:column;gap:6px;min-width:0;grid-column:1/-1}\n#mgWatch .w-row{display:flex;gap:6px}\n#mgWatch .btn{flex:1 1 0;min-width:0;min-height:44px;margin:0;padding:4px 3px;font:700 14px/1.2 system-ui,sans-serif;letter-spacing:0;white-space:normal;word-break:keep-all}\n#mgWatch .btn:disabled{opacity:.4}\n#mgWatch .btn[aria-pressed=true]{outline:3px solid #ffd23f;outline-offset:-3px}\n#mgWatch .w-note{margin:0;min-height:1.3em;text-align:center;overflow-wrap:anywhere}\n#mgWatch .btn:focus-visible{outline:3px solid #ffd23f;outline-offset:1px}\n@media (max-height:480px) and (orientation:landscape){\n .mgw #app\u003e.ctrl{padding:2px!important}\n #mgWatch{gap:4px}#mgWatch .w-row{flex-wrap:wrap;gap:4px}#app .ctrl #mgWatch .btn{flex:1 1 28%;font-size:12px;padding-inline:1px}#app .ctrl #mgWatch .w-row:nth-child(2) .btn{flex-basis:40%}#app .ctrl #mgWatch .w-row:nth-child(3) .btn{font-size:clamp(11px,1.7vw,13px)}#mgWatch .w-note{font-size:12px;min-height:0}\n}\n@media (max-height:480px) and (orientation:landscape) and (pointer:fine){.mgw #app\u003e.matchup{display:none}}\n@media (max-height:480px) and (orientation:landscape){[data-theme=excel] .mgw #app\u003e.matchup{display:none}}\n";
/* 감독모드 관전: 본게임 경기 화면을 빌려 타석 하나를 그대로 재생한다.
   결과는 manager/core가 이미 정했다. 여기서는 새로 판정하지 않고, 공 목록과 타구(out)를 본게임 연출 함수에 넘긴다.
   본게임 함수는 재생하는 동안(on)만 바꿔 끼우고, 끝나면 모드와 이어하기 저장을 그대로 돌려놓는다. */
var Watch = (function () {
  'use strict';
  var CATALOG = Object.fromEntries(DATA.engine.pitches.list.map(function(p){return [p.id,p];}));
  var NAMES = Object.fromEntries(DATA.engine.pitches.list.map(function(p){return [p.id,p.label];}));
  function repertoire(p){var list=(p.ars||[]).filter(function(k){return Object.hasOwn(CATALOG,k);});return list.length?list:['ff','sl'];}
  function pitchVelo(p,k){return Math.max(60,Math.min(170,Math.round(p.velo+(CATALOG[k]?.dv||0))));}
  var COVER = { 1: ['1B', 'P', '2B'], 2: ['2B', 'SS'], 3: ['3B', 'SS'], 4: ['C', 'P'] };
  var on = false, hooked = false, keep = null, seed = '', S = null, ids = {}, speed = 1, last = 0, X = null, bar = null, style = null;
  function ready() { try { return typeof startGame === 'function' && typeof startPitch === 'function' && typeof startHit === 'function' && typeof PITCHES !== 'undefined' && !NET.on; } catch (e) { return false; } }
  function hook(n, f) { var old = page[n]; if (typeof old !== 'function') throw Error('본게임 함수 없음: ' + n); page[n] = function () { return on ? f.call(this, old, arguments) : old.apply(this, arguments); }; }
  function hooks() {
    if (hooked) return; hooked = true;
    hook('update', tick); hook('runPlan', function (o, a) { return plan(a[0]); }); hook('buildPlay', build); hook('mkThrow', function (o, a) { return legs(a[0]); });
    hook('errRoll', function () { return S && S.out.ev.res === 'E'; }); hook('iffOK', function () { return false; }); hook('n9PlanRetouch', function () { return null; }); hook('bobble', function () { return false; });
    // 감독모드는 2027년부터라 이름 앞의 카드 연도를 떼고 보여 준다
    ['n9LineupName', 'n9HudName'].forEach(function (n) { hook(n, function (o, a) { return typeof a[0] === 'string' ? a[0] : a[0] ? a[0].name : ''; }); }); hook('n9TeamName', function (o, a) { return String(a[0] == null ? '' : a[0]); });
    // The base-game HUD is reused here, but opponent scouting must not reveal values
    // via its inline card, hover titles, or More Details dialog. Engine objects stay intact.
    hook('n9CardItems', function(o,a){var items=scoutItems(a[0]);return items===null?o.apply(this,a):items;});
    hook('n9CardInline', function(o,a){var items=scoutItems(a[0]);if(items===null)return o.apply(this,a);return '<div class="n9-card-fields">'+items.join('')+'</div>';});
    hook('traitsOf', function () { return []; }); ['saveLive', 'tacticModal', 'n9TacKey', 'cleaningReload'].forEach(function (n) { hook(n, function () { }); });
  }

  function scoutItems(obj){
    if(!X||!X.scouting)return null;
    var id=Object.keys(ids).find(function(k){return ids[k]===obj;});
    // During the initial legacy startGame HUD render, IDs are not linked yet.
    // Do not expose transient raw stats until the actual manager player is resolved.
    if(!id)return ['<span>선수 정보 확인 중</span>'];
    var view=X.scouting(X.get(id));if(!view)return null;
    var labels={contact:'컨택',power:'파워',speed:'주력',control:'제구',stuff:'구위',velo:'구속',stamina:'체력',acceleration:'순발력',fieldReaction:'수비 반응',catching:'포구력',throwPower:'송구력',fieldRange:'수비 범위',tempo:'완급조절',pickoff:'견제',mental:'멘탈',potential:'잠재 능력'};
    return ['<span>종합 <b>'+String(view.current??'–')+'</b></span>'].concat(view.rows.map(function(x){return '<span>'+labels[x.id]+' <b'+(x.color?' style="color:'+x.color+'"':'')+'>'+x.text+'</b></span>';}));
  }

  // 관전 중에는 본게임 단축키(타격·투구·작전 창)를 막는다. 하단 바 버튼은 그대로 쓴다
  window.addEventListener('keydown', function (e) { if (on && !(e.target && e.target.closest && e.target.closest('#mgWatch,#managerHost'))) { if (e.key !== 'Tab') e.stopImmediatePropagation(); } }, true);

  // ---- 들어가고 나오기 ----
  function natural(p) { return [...new Set([p.pos].concat(p.positions || [], p.trainedPositions || [], p.nat || []))]; }
  function row(p) { globalThis.ManagerCore.players.statProfile.ensure(p);return p.isP ? { statProfile:p.statProfile,isP:true,name: p.name, hand: p.hand === 'L' ? 'L' : 'R', arm: 'over', velo: p.velo, control: p.control, stuff: p.stuff, stamina: p.stamina, role: p.role === 'SP' ? 'SP' : 'RP', traitSlots: [], arsenal: repertoire(p).map(function (k) { return { n: NAMES[k], v: pitchVelo(p,k), u: 50 }; }) } : { statProfile:p.statProfile,isP:false,name: p.name, pos: p.pos, hand: p.hand, contact: p.contact, power: p.power, speed:p.speed,nat: natural(p), traitSlots: [] }; }
  function obj(id, club) { var p = X.get(id), o = ids[id]; if (!o) { o = ids[id] = p.isP ? mkP(row(p)) : mkH(row(p)); o.team = club; if (!p.isP) o.speed0 = p.speed; } o.statProfile=p.statProfile;if(!p.isP&&X.runnerSpeed)o.managerGameSpeed=X.runnerSpeed(p);return o; }
  function enter(m, ctx) {
    X = ctx; hooks(); if (on && seed === m.seed) return;
    if (!on) keep = { mode: MODE, cycle: n9KeepCycleResume, park: PARK && PARK.id, theme: 0 };
    on = true; seed = m.seed; ids = {}; S = null; MODE = 'cpu'; N9_PAUSE = null; N9_TAC = false; last = 0;
    // The manager's text screen can cover a leftover main-game dialog.
    // Close it before exposing the replay, as synchronized start closes the overlay.
    if(document.querySelector('#modal')?.classList.contains('on'))closeModal();
    var side = function (t) { return { lineup: t.line.map(function (x) { return Object.assign(row(X.get(x.id)), { pos: x.pos }); }), bench: [], pitchers: [row(X.get(t.p))] }; };
    // careerCycle은 본게임 이어하기 저장을 지우지 않게 하는 값이다. 만든 뒤에는 끄고, 보는 동안에는
    // n9KeepCycleResume으로 저장을 막는다(pagehide는 바꿔 끼운 saveLive가 아니라 원래 함수를 부른다)
    startGame({ names: m.t.map(function (t) { return X.club(t.club).short; }), rosters: m.t.map(side), game: { first: 0, innings: 9, park: X.club(m.t[1].club).pid }, synchronized: true }, { careerCycle: true });
    n9KeepCycleResume = true; G.careerCycle = false; G.manager = true; st.mode = 'ready';
    [0, 1].forEach(function (s) { var g = s ? G.home : G.away, t = m.t[s], c = X.club(t.club).short; t.line.forEach(function (x, i) { var o = g.lineup[i]; o.team = c; o.speed0 = X.get(x.id).speed; if(X.runnerSpeed)o.managerGameSpeed=X.runnerSpeed(X.get(x.id));o.statProfile=X.get(x.id).statProfile;ids[x.id] = o; }); g.pitcher.team = c;g.pitcher.statProfile=X.get(t.p).statProfile; ids[t.p] = g.pitcher; g._m = s; });
    dress(true); put(m, { inn: m.inn, half: m.half, outs: m.outs, bases: m.bases });
  }
  function leave() {
    if (!on) return; stop(); on = false; seed = ''; ids = {}; N9_PAUSE = null; last = 0; dress(false);
    st.tA = st.tA2 = st.cut = st.cutNext = st.wpRun = st.hit = st.pitch = null; st.buntNext = false; st.hudHold = 0; st.mode = 'idle'; G = null;
    n9KeepCycleResume = keep.cycle; if (keep.park) setPark(keep.park); MODE = keep.mode; showStart();
  }
  function stop() { S = null; }
  function dress(v) {
    document.body.classList.toggle('mgw', v); if (v) document.documentElement.setAttribute('data-n9-landscape', ''); else n9ApplyLandscape();   // 누운 휴대폰에서는 가로 배치로 본다
    if (!style) { style = document.createElement('style'); style.textContent = WATCH_CSS; document.head.appendChild(style); }
    if (v && !bar) { bar = document.createElement('div'); bar.id = 'mgWatch'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '감독모드 관전'); }
    if (v) document.querySelector('#app > .ctrl').appendChild(bar); else if (bar) bar.remove();
  }
  // 본게임의 점수판·선수·주자를 감독모드 상태에 맞춘다
  function put(m, at) {
    var g = [G.away, G.home];
    G.inning = at.inn; G.half = at.half; G.outs = at.outs;
    [0, 1].forEach(function (s) {
      var t = m.t[s], c = X.club(t.club).short, b = g[s]; b.lineup = t.line.map(function (x) { var o = obj(x.id, c); o.pos = x.pos; o.nat = natural(X.get(x.id)); var pending = x.offField || (m.half !== at.half && S && S.pre.t[s].line.some(function(v){return v.id===x.id && v.offField;})); if (at.half === s && pending) o.offField = true; else delete o.offField; bat(o, m.b[x.id]); return o; }); b.pitcher = obj(t.p, c); b.idx = t.i % 9; b.hits = m.hits[s]; b.E = (m.err || [0, 0])[s]; b.ls = m.runs[s].slice(0, at.inn).map(function (v) { return v || 0; });
      if (at.half >= s) b.ls[at.inn - 1] = b.ls[at.inn - 1] || 0; else b.ls.length = Math.min(b.ls.length, at.inn - 1);
      b.pitchLog = t.arms.map(function (a) { var o = obj(a.id, c), q = m.q[a.id] || {}; o.pc = t.pc[a.id] || 0; Object.assign(o.st, { outs: q.outs || 0, h: q.h || 0, r: q.er || 0, er: q.er || 0, k: q.so || 0, bb: (q.bb || 0) + (q.hbp || 0), hr: q.hr || 0 }); return o; });
    });
    var c = X.club(m.t[at.half].club).short, d = X.club(m.t[1 - at.half].club).short;
    G.bases = [0, 1, 2].map(function (i) { var b = at.bases[i]; return b ? { b: obj(b.id, c), p: obj(b.pid || m.t[1 - at.half].p, d) } : null; });
    var now = curBatter(); if (now) now.curHand = decideHand(now);
  }
  function bat(o, l) { l = l || {}; Object.assign(o.st, { pa: l.pa || 0, ab: l.ab || 0, h: l.h || 0, hr: l.hr || 0, rbi: l.rbi || 0, bb: l.bb || 0, hbp: l.hbp || 0, k: l.so || 0, d2: l.d2 || 0, d3: l.d3 || 0, sf: l.sf || 0, sh: l.sh || 0, sb: l.sb || 0, cs: l.cs || 0, r: l.r || 0 }); }

  // ---- 한 타석 재생 ----
  // o: { pre 타석 전 상태, post 타석 뒤 상태, out 재생 자료, last 보여 줄 마지막 공 수(0이면 전부), title, text:{t,sub} }
  function play(o, done, failed) {
    var ev = o.out.ev, was = o.out.was; put(o.pre, was); G.halt = false; G.over = false; G.paP = []; G.balls = G.strikes = 0; var who = curBatter(), s = who.st; if (!s.lp) s.lp = Object.assign({}, s, { log: 0, lp: 0 });
    S = { out: o.out, pre: o.pre, post: o.post, text: o.text, list: pitches(o), i: 0, at: NOW + 0.6, done: done, failed: failed, over: false, stole: !ev.steal, call: null, g: G };
    if (o.last && !ev.steal) while (S.i < S.list.length - o.last) count(S.list[S.i++]);
    st.tA = st.tA2 = st.cut = st.cutNext = st.wpRun = st.hit = st.pitch = null; st.n9ManagerEarlyResult=null; st.wpNote = ''; st.hudHold = 0; st.buntNext = false; st.swung = st.whiff = false; st.mode = 'ready'; st.camMode = 'pitch'; st.ballAnim = null;
    renderPList(); updateHUD(); 
  }
  // 엔진이 공을 남기지 않는 경우(번트·몸에 맞는 공·도루 실패로 끝난 이닝)는 결과에 맞는 공 하나를 만든다
  function pitches(o) {
    var ev = o.out.ev, l = o.out.trace.slice(), p = X.get(ev.p), id = repertoire(p)[0], v = pitchVelo(p,id), side = curH(curBatter()) === 'R' ? -1 : 1, one = function (k, x, y, h) { return { id: id, x: x, y: y, v: v, k: k, dt: 0, h: h || null }; };
    if (ev.ibb) return []; if (ev.res === 'CS' || ev.res === 'DS') return [one('Q', 0.42, 1.1)]; if (ev.res === 'HBP') return l.concat(one('H', side * 0.55, 0.95));
    if (/^BUNT/.test(ev.how)) { var f = ev.how === 'BUNTX' ? 'C' : ev.f || 'P', th = f === 'C' ? 6 : f === '3B' ? -24 : 5, dist = f === 'C' ? 4 : 10; return [one('X', 0.02, 0.7, { type: 'gb', th: th, dist: dist, res: ev.res === '1B' ? '1B' : 'OUT', how: ev.res === '1B' ? 'IFH' : 'GO', fielder: f, h: 0.25, ev: 45, la: -20, bunt: true })]; }
    var z = l[l.length - 1]; if (!/^(K|BB)$/.test(ev.res) && !(z && z.k === 'X')) l.push(one('X', 0.05, 0.7, { type: 'gb', th: -14, dist: 34, res: 'OUT', how: 'GO', fielder: 'SS', T: 1.5, h: 0.8, ev: 110, la: 2 }));
    return l;
  }
  function count(c) {   // 볼카운트와 투구 기록에 한 공을 더한다
    var foul = c.k === 'F', k = c.k === 'B' || c.k === 'H' ? 'B' : c.k === 'X' ? 'X' : 'S', L = { B: '볼', H: '몸에 맞는 공', S: '스트라이크', W: '헛스윙', F: '파울', X: '타격' };
    if (k === 'B' && c.k === 'B') G.balls++; else if (k === 'S' && !(foul && G.strikes >= 2)) G.strikes++;
    var at = spot(c, n9CurrentZone()); G.paP.push({ x: at.x, y: at.y, k: k, lbl: L[c.k], v: c.v, n: NAMES[c.id] || '포심', cnt: G.balls + '-' + G.strikes }); renderPList();
  }
  // 엔진 존과 화면 존(타자 키에 따라 다름)의 경계를 맞춘다
  function spot(c, z) { var E = DATA.engine.engine, r = 0.037; return { x: c.x / E.zoneX * (z.w + r), y: Math.max(0.05, z.lo - r + (c.y - E.zoneLow) / (E.zoneHigh - E.zoneLow) * (z.hi - z.lo + 2 * r)) }; }
  function pitch(c) {
    st.buntNext = !!(c.h && c.h.bunt); startPitch({ name: NAMES[c.id] || '포심', aim: { x: c.x, y: c.y } }); var p = st.pitch, z = spot(c, p.sz || n9CurrentZone());
    Object.assign(p, { tx: z.x, ty: z.y, velo: c.v, D: 17.2 / (c.v / 3.6) * SLOW, zone: /[SX]/.test(c.k), calledZone: c.k === 'S', hbp: c.k === 'H', wp: false, steal: 0 }); if (st.buntNext) st.buntAt = NOW;
    S.cur = c; S.d = c.k === 'X' ? clamp(c.dt || 0, -0.04, 0.04) : clamp(c.dt || 0, -0.12, 0.09);
  }
  // Use bounded active frame time, not time spent in text mode or a hidden tab.
  // A slow visible renderer must still advance the game; 0.05s for every
  // >0.5s frame could stretch the title/first pitch to tens of seconds.
  function clockStep(r, prev, rate) {
    if (!prev) return 0;
    var d=Math.max(0,r-prev), advance=Math.min(d,0.5)*rate;
    return d-advance;
  }
  function tick() {
    var r=performance.now()/1000, d=last?Math.max(0,r-last):0, correction=clockStep(r,last,speed); last=r;
    N9_POFF+=correction;
    // Keep the established ordinary-frame replay cadence; only a genuinely
    // long frame needs its current NOW corrected immediately.
    if(d>0.5)NOW-=correction;
    if (!S || S.g !== G || document.hidden || anyOpen()) return;
    try {
      if (!Number.isFinite(NOW)||st.mode==='ready'&&!Number.isFinite(S.at)||st.mode!=='ready'&&!Number.isFinite(st.until)||st.mode==='flight'&&(!st.pitch||!Number.isFinite(st.pitch.D)||st.pitch.D<=0))throw Error('관전 시간 정보 오류');
      stepFrame();
    } catch(err) {
      // The authoritative PA was committed before replay. Do not simulate it twice.
      var old=S; S=null; last=0; console.warn('감독모드 장면 재생 오류',err);
      if(old&&typeof old.failed==='function')old.failed(err);
      else if(old&&typeof old.done==='function')old.done();
    }
  }
  function stepFrame() {
    if (st.tA2 && NOW >= st.tA2.t0) { st.tA=st.tA2; st.tA2=null; }
    if (S.stealFirstAt && NOW >= S.stealFirstAt) { S.stealFirstAt=0; G.bases=[null,S.stealFirst,G.bases[2]]; updateHUD(); }
    if (S.call && NOW >= S.call.at) { var f = S.call.fn; S.call = null; f(); }
    var c = S.cur, arr = st.mode === 'flight' ? st.fs + st.pitch.D : 0;
    if (st.mode === 'ready') { if (NOW >= S.at) next(); }
    else if (st.mode === 'windup') { if (NOW >= st.until) { st.mode = 'flight'; st.fs = NOW; sfxWhoosh('pitch'); } }
    else if (st.mode === 'flight') {
      if (/[WFX]/.test(c.k) && !st.swung && NOW >= arr + S.d) { st.swung = true; st.swingAt = NOW; if (c.k === 'X') return hit(c); sfxWhoosh('swing'); if (c.k === 'F') return foul(c); st.whiff = true; }
      if (NOW >= st.fs + st.pitch.D * 1.12 && (st.whiff || !/[WFX]/.test(c.k))) take(c);
    } else if (st.mode === 'inplay') { if (NOW >= st.until) { n9PlayOutHUD(); land(); } }
    else if (st.mode === 'post' && NOW >= st.until && !S.call) {
      if (S.over) { var done = S.done; S = null; st.mode = 'ready'; st.camMode = 'pitch'; st.ballAnim = null; done(); return; }
      st.mode = 'ready'; st.camMode = 'pitch'; st.ballAnim = null; st.tA = null; st.hudHold = 0; S.at = NOW + 0.35; updateHUD();
    }
  }
  function next() {
    var c = S.list[S.i], ev = S.out.ev;
    if (!S.stole && !(c && /[BSWQ]/.test(c.k))) return steal();
    if (!c) return end(); S.i++; pitch(c);
  }
  function lastOne() { return S.i >= S.list.length; }
  function take(c) {
    var ev = S.out.ev; if (c.k === 'H') sfxThud(); else sfxMitt(c.v);
    if (c.k !== 'Q') count(c); if (!S.stole) { if(/[BSW]/.test(c.k)&&!lastOne())showBanner(c.k==='B'?'볼':c.k==='S'?'스트라이크':'헛스윙',c.k==='B'?'ball':'strike','');return steal(); }
    if (lastOne() && /^(K|BB|HBP)$/.test(ev.res)) return end();
    finishPitch(c.k === 'B' ? '볼' : c.k === 'S' ? '스트라이크' : '헛스윙', c.k === 'B' ? 'ball' : 'strike', false, '');
  }
  function foul(c) { sfxBat('foul'); count(c); st.ballAnim = 'foul'; st.foulT0 = NOW; st.foulDir = c.x >= 0 ? 1 : -1; finishPitch('파울', 'foul', false, ''); }
  function steal() {
    var ev=S.out.ev, e=ev.steal, r=G.bases[0], r3=G.bases[2]; S.stole=true;
    stealAnim(0,1,e.ok,r.b); st.mode='post'; st.paEnd=false; var t=st.tA.dur;
    if(e.double&&r3){
      homeDash(e.homeOk,r3.b); S.stealFirst=r; S.stealFirstAt=NOW+t; t=st.tA2.t0+st.tA2.dur-NOW;
    }
    st.until=NOW+t+1.3;
    S.call={at:NOW+t,fn:function(){
      st.hudHold=0;
      if(e.double){
        G.bases=[null,r,null];
        if(e.homeOk){var bt=batTeam();bt.ls[G.inning-1]=(bt.ls[G.inning-1]||0)+1;SND.pend++;}
        else G.outs++;
      }else{G.bases=[null,e.ok?r:null,G.bases[2]];if(!e.ok)G.outs++;}
      S.over=ev.res==='CS'||ev.res==='DS';if(S.over)put(S.post,after());
      var label=e.double?(e.homeOk?'더블스틸 성공':'홈스틸 실패'):e.ok?'도루 성공':'도루 아웃';
      if(ev.res==='DS'&&ev.walk)label='끝내기 '+label;
      showBanner(label,(e.double?e.homeOk:e.ok)?'hit':'out',e.double&&e.homeOk?'+1점':'');updateHUD();
    }};
  }
  function hit(c) {
    var h = Object.assign({}, c.h), ev = S.out.ev; delete h.ipr; delete h.trait; h.great = !!ev.great; h.err = ev.res === 'E'; h.iff = false; st.buntNext = false; if(ev.res==='OUT'||ev.res==='SH')h.n9ManagerResult={text:S.text.t,sub:S.text.sub};
    if (h.bunt) { var f = FP[h.fielder], L = P(h.dist, h.th); h.land = L; h.T = 0.75 + Math.hypot(L[0] - f[0], L[2] - f[2]) / 6.4; }
    if (h.res === 'OUT' && !FP[h.fielder]) h.fielder = 'SS'; startHit(h);
  }
  // 타석이 끝난 순간의 상태. 이닝이 바뀌었어도 화면은 끝난 이닝에 머문다
  function after() { var w = S.out.was, ev = S.out.ev; return { inn: w.inn, half: w.half, outs: ev.end ? 3 : S.post.outs, bases: S.out.bases }; }
  function land() {
    var h = st.hit, ev = S.out.ev, before = G.bases.slice(), b = curBatter(), sc = ev.by.map(function (id) { return { b: obj(id, b.team) }; });
    st.n9ManagerEarlyResult=h.n9EarlyResult||null; if (ev.res === 'HR') cutHR(h, b, before); else if (sc.length) cutHome(h, sc); end();
  }
  function end() {
    var ev = S.out.ev, i = batTeam().idx, a = after(); SND.pend += ev.runs; put(S.post, a); batTeam().idx = i;
    S.over = true; finishPitch(S.text.t, ev.res === 'HR' ? 'hr' : /^([123]B|E)$/.test(ev.res) ? 'hit' : ev.res === 'K' ? 'k' : /^(BB|HBP)$/.test(ev.res) ? 'ball' : 'out', true, S.text.sub);
  }
  function skip() { if (!S) return; var done = S.done, a = after(); st.cut = st.tA = st.tA2 = st.hit = null; st.hudHold = 0; st.ballAnim = null; st.camMode = 'pitch'; st.mode = 'ready'; put(S.post, a); S = null; updateHUD(); done(); }

  // ---- 엔진 결과를 본게임 주루·송구 연출로 옮기기 ----
  // 주자 i(타자는 -1)가 간 곳: 0~2 베이스, 3 득점, null 아웃
  function dest(i) { var ev = S.out.ev, id = i < 0 ? ev.id : S.now[i], q; if (ev.by.indexOf(id) >= 0) return 3; q = S.out.bases.findIndex(function (b) { return b && b.id === id; }); return q < 0 ? null : q; }
  function see() { S.now = G.bases.map(function (r) { if (!r) return null; for (var k in ids) if (ids[k] === r.b) return k; return null; }); }
  function plan(h) {
    see(); var B = G.bases, ev = S.out.ev, to = B.map(function (r, i) { return r ? dest(i) : null; }), me = dest(-1), ball = B.map(function (r) { return r ? r.b.id : null; });
    if (h.force) return null; to = to.map(function (d, i) { return B[i] && d == null ? i : d; });
    var o = { kind: ev.res === 'E' ? 'err' : ev.res === 'HR' ? 'hr' : /^[123]B$/.test(ev.res) ? 'hit' : /^(LF|CF|RF)$/.test(h.fielder) ? 'fo' : 'out', n: { '1B': 1, '2B': 2, '3B': 3, HR: 4 }[ev.res] || 0, to: to, bat: me == null ? -1 : me, nb: [], sc: [], sf: !!ev.sf, outs: G.outs, run: [], ids: ball, out: null };
    return o;
  }
  // 본게임은 송구가 빠르면 주자를 새로 아웃시킨다. 결과가 바뀌지 않게 야수가 공을 늦게 줍는 것으로 맞춘다
  function build(old, a) {
    var h = a[0], pl = a[1], p = null, q, i; if (!pl) return null;
    for (i = 0; i < 14; i++) { q = Object.assign({}, pl, { to: pl.to.slice(), nb: [], sc: [], out: null }); p = old(h, q); if (!q.out || !h.pick) break; h.pick = Object.assign({}, h.pick, { t: h.pick.t + 0.25 }); }
    if (h.pick && st.hit === h) st.until = Math.max(st.until, st.hitT0 + h.pick.t + 0.8); return p;
  }
  // 땅볼: 실제로 아웃된 주자 순서대로 송구를 만든다
  function legs(o) {
    if (o.res !== 'OUT' || o.how !== 'GO' || !o.land) return 0; see();
    var B = G.bases, gone = [2, 1, 0, -1].filter(function (i) { return (i < 0 || B[i]) && dest(i) == null; }), out = S.out.ev.tp ? 3 : S.out.ev.dp ? 2 : 1, F = { legs: [], move: {}, reach: [0.2 + 27.4 / (6.8 + 0.7 * spK(curBatter()))].concat(B.map(function (r) { return r ? 0.15 + 26.4 / (6.5 + 0.7 * spK(r.b)) : Infinity; })), adv: [] };
    if (gone.length > out) gone = gone.slice(0, out - 1).concat(gone[gone.length - 1]);
    var pos = o.land, at = o.T, by = o.fielder, where = {}; where[by] = o.land;
    gone.forEach(function (g) {
      var n = g < 0 ? 1 : g + 2, bag = n === 4 ? [0, 0, 0] : BASES[n - 1], near = Math.hypot(pos[0] - bag[0], pos[2] - bag[2]), k = COVER[n].filter(function (x) { return x !== by; })[0], L;
      if (n === 2) k = by === '2B' || by === '1B' ? 'SS' : '2B';
      if (near < (COVER[n][0] === by ? 6 : 1.5)) L = { from: pos, to: bag, cov: null, by: by, t0: at + 0.08, t1: at + 0.08 + near / 6.8 };
      else { var a = where[k] || FP[k], run = Math.hypot(a[0] - bag[0], a[2] - bag[2]) / 6.8, fly = near / 30 + 0.06, t0 = Math.max(at + 0.3, 0.16 + run - fly); L = { from: pos, to: [bag[0], 1.25, bag[2]], cov: k, by: by, t0: t0, t1: t0 + fly }; F.move[k] = [{ from: a, to: L.to, start: 0.16, end: 0.16 + run, catchAt: L.t1, tag: false }]; where[k] = bag; by = k; }
      L.base = g + 1; L.out = true; L.callAt = L.t1; L.tag = n > 1 && !B.slice(0, g).every(Boolean); F.reach[g + 1] = Math.max(F.reach[g + 1], L.t1 + 0.14); F.legs.push(L); pos = bag; at = L.t1;
    });
    var end = at + 0.4, routes = [2, 1, 0, -1].filter(function (i) { return i < 0 || B[i]; }).map(function (i) {
      var d = dest(i), leg = F.legs.filter(function (l) { return l.base === i + 1; })[0], id = i < 0 ? curBatter().id : B[i].b.id, t = F.reach[i + 1];
      if (leg) return { id: id, from: i, to: i + 1, reach: t, finish: t, stop: leg.t1, out: true };
      if (d === i || d == null) return { id: id, from: i, to: i, reach: Infinity, finish: 0, stop: 0, out: false };   // 그 자리에 머문 주자
      F.adv.push(i); end = Math.max(end, t + 0.1); return { id: id, from: i, to: d, reach: t, finish: t, stop: null, out: false };
    });
    F.result = { kind: 'out', label: '', retired: gone, nb: [], sc: [], routes: routes };
    o.force = F; o.dp = gone.length > 1; o.thr = F.legs[0]; o.thr2 = F.legs[1]; o.thr3 = F.legs[2] || null; o.te = null; return end - o.T;
  }

  return { ready: ready, enter: enter, leave: leave, play: play, skip: skip, put: put, bar: function () { return bar; },
    pause: function (v) { if (!on) return; if (v) { if (N9_PAUSE == null) N9_PAUSE = NOW; } else if (N9_PAUSE != null) { N9_PAUSE = null; last=0; } }, speed: function (v) { speed = v; }, on: function () { return on; }, busy: function () { return !!S; },
    hud: function () { updateHUD(); }, banner: function (t, s) { showBanner(t, 'strike', s || ''); } };
})();;
/* Shared read-only, original baseball scouting profile. No network, no save mutation. */
(function(root,factory){
  'use strict';
  var api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ManagerPlayerProfile=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  var NS='http://www.w3.org/2000/svg';
  var POS={P:'투수',SP:'선발투수',RP:'구원투수',C:'포수','1B':'1루수','2B':'2루수','3B':'3루수',SS:'유격수',LF:'좌익수',CF:'중견수',RF:'우익수',DH:'지명타자',TW:'투타 겸업'};
  var PITCH={ff:'포심',ft:'투심',si:'싱커',fc:'커터',sl:'슬라이더',cu:'커브',ch:'체인지업',fs:'스플리터',fk:'포크',kn:'너클볼',sw:'스위퍼',sc:'스크루볼',kc:'너클커브',cc:'서클체인지',sv:'슬러브',pm:'팜볼',sh:'슈트',gy:'자이로볼',vs:'종슬라이더',ki:'킥체인지업',fr:'프리즈비 슬라이더',up:'업슛',cs:'CS싱커',ct:'CS슬라이더',yp:'YP체인지업',mt:'MS투심',mw:'MS스위퍼'};
  var COLORS=['#d3a351','#6ac6bd','#95aef4','#ed8d88','#ac92e4','#d2ca79','#729cce','#b4c68f','#efb06f'];
  var num=function(v){return typeof v==='number'&&Number.isFinite(v);}, clamp=function(v,a,b){return Math.max(a,Math.min(b,v));};
  function round(v){return num(v)?Math.round(v*10)/10:null;}
  function value(p,k){
    if(!p)return null;
    if(k==='speed'&&num(p.speed)&&p.runningModel&&globalThis.SignatureStatProfile?.movementSpeed)return globalThis.SignatureStatProfile.movementSpeed(p,p.speed);
    if(p.stats&&num(p.stats[k]))return p.stats[k];
    if(num(p[k]))return p[k];
    if(!['acceleration','fieldReaction','catching','throwPower','fieldRange','tempo','pickoff','mental'].includes(k))return null;
    if(num(p.statProfile?.stats?.[k]))return p.statProfile.stats[k];
    return typeof window!=='undefined'&&window.SignatureStatProfile?window.SignatureStatProfile.value(p,k):70;
  }
  function statGrade(v){return v>=90?'#76e4c9':v>=80?'#80d27b':v>=70?'#f0d26a':v>=60?'#f3a064':'#ff7777';}
  function scoreFor(k,v){return k==='velo'?Math.max(20,Math.min(99,Math.round(20+(Math.round(v)-130)*79/30))):v;}
  function side(p){return p&&p.role==='TW'?'TW':p&&(p.isP||p.role==='P'||p.role==='SP'||p.role==='RP')?'P':'B';}
  function nameOf(k){return PITCH[k]||k;}
  // Midrank (tie-neutral): 100*(count strictly greater + half count tied including self)/N.
  // Stars use fixed 10-percentile bands; rank stays comparable across different roster sizes.
  function rank(v,peers){
    if(!num(v)||!Array.isArray(peers))return null;
    var arr=peers.filter(num), n=arr.length;
    var greater=arr.filter(function(x){return x>v+1e-7;}).length;
    var tied=arr.filter(function(x){return Math.abs(x-v)<=1e-7;}).length;
    if(!tied){arr.push(v);n++;tied=1;}
    if(n<2)return null;
    var top=100*(greater+tied/2)/n;
    return {rank:greater+1,n:n,top:round(top),stars:clamp(Math.ceil((100-top)/10)/2,.5,5),ties:tied};
  }
  // Career own PA uses a stored growth multiplier, not an OVR cap. Existing growth curve
  // and upper-rating damping give a deterministic neutral-performance peak estimate.
  function projectedPeak(current,age,coef,tuning,ageBase,p){
    if(!num(current)||!num(age)||age<14||age>60||!num(coef)||!tuning||typeof ageBase!=='function')return null;
    var v=current,peak=current,d=tuning.growth&&tuning.growth.topDamp,limit=tuning.overall&&tuning.overall.max;
    for(var a=age;a<=44;a++){
      var base=ageBase(a,tuning,p);if(!num(base)||base<=0)break;
      var points=base*coef;if(d&&v>=d.from)points*=Math.max(d.min,1-(v-d.from)*d.perPoint);
      v+=points;if(num(limit)&&limit>0)v=Math.min(limit,v);peak=Math.max(peak,v);
    }
    return round(peak);
  }
  function potential(p,config,current){
    if(num(p.pot))return {value:round(p.pot),kind:'stored',label:'저장 잠재 능력'};
    if(num(p.potential)&&p.potential>2)return {value:round(p.potential),kind:'stored',label:'저장 잠재 능력'};
    if(config.project){var q=config.project(p,current);if(q&&num(q.value))return q;}
    return {value:null,kind:'unknown',label:'잠재 데이터 없음'};
  }
  function analyze(config){
    var p=config.player||{}, group=side(p), team=Array.isArray(config.team)?config.team:[], ovr=config.ovr||function(x){return x.ovr;}, current=num(config.current)?config.current:ovr(p), pa=num(config.potential)?{value:round(config.potential),kind:'stored',label:'저장 잠재 능력'}:potential(p,config,current);
    var list=team.filter(function(x){return x&&side(x)===group;});
    // Compare only the same club and same baseball type (P, B or TW), include the target once.
    if(config.teamComparable!==false&&p.id&&!list.some(function(x){return x===p||x.id===p.id;}))list.push(p);
    var curValues=[],potValues=[],estimates=0;
    list.forEach(function(q){var same=q===p||p.id&&q.id===p.id,v=same?current:ovr(q),u=same?pa:potential(q,config,v);if(num(v))curValues.push(v);if(num(u.value)){potValues.push(u.value);if(u.kind!=='stored')estimates++;}});
    var stats=(group==='P'?['control','stuff','velo','stamina','fieldReaction','tempo','pickoff','mental']:group==='TW'?['contact','power','speed','acceleration','fieldReaction','catching','throwPower','fieldRange','control','stuff','velo','stamina','tempo','pickoff','mental']:['contact','power','speed','acceleration','fieldReaction','catching','throwPower','fieldRange']).map(function(k){var v=value(p,k);return {id:k,value:v,rank:config.teamComparable!==false?rank(v,list.map(function(q){return value(q,k);})):null};}).filter(function(r){return num(r.value);});
    return {group:group,current:round(current),potential:pa,rank:config.teamComparable!==false?rank(current,curValues):null,potentialRank:config.teamComparable!==false?rank(pa.value,potValues):null,potentialEstimated:estimates,stats:stats,population:list.length};
  }
  // Without tracked zone outcomes, this is an ability-based *index*, not batting average.
  // Central zones have lower reach penalties, no handedness preference is fabricated.
  function zoneData(p){
    var c=value(p,'contact'),pow=value(p,'power');if(!num(c)||!num(pow))return null;
    return [[-14,-7,-14],[-7,8,-7],[-14,-7,-14]].map(function(row){return row.map(function(d){return Math.round(clamp(c*.78+pow*.22+d,0,100));});});
  }
  function pitchData(p,observed,firstShare){
    if(Array.isArray(observed)&&observed.some(function(x){return x&&num(x.n)&&x.n>0;})){
      var total=observed.reduce(function(s,x){return s+(num(x.n)&&x.n>0?x.n:0);},0);
      return {kind:'recorded',rows:observed.filter(function(x){return num(x.n)&&x.n>0;}).map(function(x){return {name:nameOf(x.id),n:x.n,share:round(x.n/total*100),velo:num(x.velo)?round(x.velo):null};}).sort(function(a,b){return b.share-a.share;})};
    }
    var ars=Array.isArray(p.arsenal)?p.arsenal:[], typed=ars.filter(function(x){return x&&typeof x.n==='string';});
    if(typed.length){var has=typed.every(function(x){return num(x.u)&&x.u>=0;}),total2=typed.reduce(function(s,x){return s+(num(x.u)?x.u:0);},0);return {kind:has&&total2>0?'card':'known',rows:typed.map(function(x){return{name:x.n,share:has&&total2>0?round(x.u/total2*100):null,velo:round(x.v)};}).sort(function(a,b){return (b.share||0)-(a.share||0);})};}
    var list=Array.isArray(p.pitches)?p.pitches.filter(function(x){return x&&typeof x.id==='string'&&!x.off;}).map(function(x){return {id:x.id,name:nameOf(x.id),share:null,level:round(x.lv)};}):Array.isArray(p.ars)?p.ars.filter(function(x){return typeof x==='string';}).map(function(x){return {id:x,name:nameOf(x),share:null,level:round(value(p,'stuff'))};}):[];
    // career/engine/sim.js selectPitch, at zero strikes. This is a planned AI selection
    // probability, NOT historical or measured usage. Manager uses identical stuff for all pitch levels.
    if(list.length&&num(firstShare)&&firstShare>0&&list.every(function(x){return num(x.level);})){var weights=list.map(function(x){return (x.id==='ff'?firstShare:1)*Math.pow(Math.max(20,x.level)/60,2);}),sum=weights.reduce(function(a,b){return a+b;},0);list=list.map(function(x,i){return Object.assign({},x,{share:round(weights[i]/sum*100)});}).sort(function(a,b){return b.share-a.share;});return {kind:'planned',rows:list};}
    return {kind:'known',rows:list};
  }
  function disclosureLevel(level){return ['partial','mostly','hidden'].indexOf(level)>=0?level:'full';}
  function stableHash(key){var h=2166136261;for(var i=0;i<key.length;i++)h=Math.imul(h^key.charCodeAt(i),16777619);return h>>>0;}
  // Bands have a fixed width and are anchored to the ability scale. No noise reveals a
  // different interval by repeatedly opening the same profile. Preserve exceptional ratings.
  function scoutRange(k,v,width){if(!num(v))return null;var cap=k==='velo'?Math.max(170,Math.ceil(v)):k==='potential'?99:Math.max(99,Math.ceil(v)),x=clamp(v,0,cap),lo=Math.floor(x/width)*width,hi=Math.min(cap,lo+width);return {low:lo,high:hi,text:lo+'~'+hi+(k==='velo'?' km/h':'')};}
  function scoutView(config,a){
    a=a||analyze(config);var level=disclosureLevel(config.scoutLevel),show=config.displayRating||function(v){return v;},p=config.player||{},cur=show(num(config.current)?config.current:a.current),pa=show(num(config.potential)?config.potential:a.potential.value);
    var exactKeys=a.group==='P'?['control','stuff']:a.group==='TW'?['contact','control']:['contact','power'];
    var rows=a.stats.map(function(x){return {id:x.id,value:x.value};});
    if(num(pa))rows.push({id:'potential',value:pa});
    if(level==='mostly')rows=rows.filter(function(x){return x.id!=='potential';});
    if(level==='hidden'){var key=String(p.id||p.name||'player');rows.sort(function(x,y){return stableHash(key+':'+x.id)-stableHash(key+':'+y.id)||x.id.localeCompare(y.id);});rows=rows.slice(0,1+stableHash('count:'+key)%3);}
    var width=level==='partial'?5:10;
    return {level:level,current:cur,rows:rows.map(function(x){
      var exact=level==='full'||level==='partial'&&exactKeys.indexOf(x.id)>=0;
      var range=exact?null:scoutRange(x.id,x.value,width);
      return {id:x.id,text:exact?Math.round(x.value)+(x.id==='velo'?' km/h':''):range.text,color:level==='hidden'?null:statGrade(scoreFor(x.id,x.value)),exact:exact};
    })};
  }
  var CSS='.sig-profile{--sp-bg:#172436;--sp-line:#405066;--sp-ink:#f2f5f8;--sp-muted:#c1ccdb;--sp-gold:#e6b85f;color:var(--sp-ink);background:var(--sp-bg);border:1px solid var(--sp-line);border-radius:11px;padding:13px;margin:12px 0;min-width:0;overflow:hidden;font-family:system-ui,sans-serif}.sig-profile *{box-sizing:border-box}.sig-profile h2,.sig-profile h3{color:var(--sp-ink);margin:0 0 8px;line-height:1.35;font-size:17px;font-weight:750}.sig-profile p{margin:5px 0;line-height:1.45}.sig-profile .sp-kicker{font-weight:800;letter-spacing:.12em;font-size:10px;color:#92c9bd;margin-bottom:6px}.sig-profile .sp-head{display:flex;align-items:flex-end;justify-content:space-between;gap:8px;margin-bottom:12px}.sig-profile .sp-team{color:var(--sp-muted);font-size:12px}.sig-profile .sp-ratings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.sig-profile .sp-rating{background:#21334a;border-top:2px solid #e6b85f;border-radius:6px;padding:9px;min-width:0}.sig-profile .sp-rating.potential{border-top-color:#72cdbc}.sig-profile .sp-label{color:var(--sp-muted);font-size:12px;font-weight:700;display:block}.sig-profile .sp-score{font:800 32px/1.16 system-ui,sans-serif;color:#fff;display:block;font-variant-numeric:tabular-nums}.sig-profile .sp-note{color:var(--sp-muted);font-size:11px;line-height:1.45}.sig-profile .sp-stars{display:inline-block;white-space:nowrap;letter-spacing:2px;position:relative;font-size:17px;line-height:1.3;color:#586d86;margin-top:3px}.sig-profile .sp-stars i{position:absolute;left:0;top:0;white-space:nowrap;overflow:hidden;color:var(--sp-gold);font-style:normal}.sig-profile .sp-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 12px;margin:12px 0}.sig-profile .sp-stat{border-bottom:1px solid var(--sp-line);min-width:0;padding:4px 0;font-size:12px;color:var(--sp-muted)}.sig-profile .sp-stat b{float:right;color:var(--sp-ink);font-variant-numeric:tabular-nums}.sig-profile .sp-stat small{display:block;font-size:10px;clear:both}.sig-profile details{margin:8px 0;font-size:11px;color:var(--sp-muted)}.sig-profile summary{cursor:pointer;min-height:25px}.sig-profile .sp-viz{margin:15px 0 0;border-top:1px solid var(--sp-line);padding-top:12px}.sig-profile svg{display:block;width:100%;max-width:380px;height:auto;margin:0 auto;overflow:visible}.sig-profile svg text{font-family:system-ui,sans-serif;fill:#e8eef6;text-shadow:none}.sig-profile .sp-legend{display:flex;flex-wrap:wrap;gap:7px 12px;color:var(--sp-muted);font-size:11px;justify-content:center}.sig-profile .sp-key{display:inline-flex;align-items:center;gap:5px}.sig-profile .sp-dot{width:9px;height:9px;border-radius:2px;display:inline-block}.sig-profile .sp-pitchrow{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;padding:5px 1px;border-bottom:1px solid var(--sp-line);font-size:12px;color:#e8eef6}.sig-profile .sp-pitchrow span:nth-child(2),.sig-profile .sp-pitchrow span:last-child{text-align:right}.sig-profile .sp-pitchrow.head{font-size:11px;color:var(--sp-muted)}@media(max-width:360px){.sig-profile{padding:10px}.sig-profile .sp-score{font-size:27px}.sig-profile .sp-head{align-items:flex-start;flex-direction:column}.sig-profile .sp-stats{gap:4px 8px}}';
  function render(parent,config){
    config=config||{};var doc=config.doc||parent.ownerDocument,p=config.player||{},a=analyze(config);
    function e(tag,text,cls){var x=doc.createElement(tag);if(text!=null)x.textContent=String(text);if(cls)x.className=cls;return x;}
    function add(q,x){q.appendChild(x);return x;}
    function node(q,tag,text,cls){return add(q,e(tag,text,cls));}
    function svgEl(q,tag,props){var x=doc.createElementNS(NS,tag);Object.keys(props||{}).forEach(function(k){x.setAttribute(k,String(props[k]));});q.appendChild(x);return x;}
    function textSvg(q,x,y,t,props){var a=svgEl(q,'text',Object.assign({x:x,y:y,'font-size':10,'text-anchor':'middle'},props));a.textContent=String(t);return a;}
    var card=node(parent,'section',null,'sig-profile');card.setAttribute('data-act','player-profile-card');card.setAttribute('aria-label',(p.name||'선수')+' 스카우팅 프로필');
    node(card,'style',CSS+' .sp-stat{position:relative;min-width:0}.sp-track{height:5px;border-radius:2px;background:#ffffff24;overflow:hidden;width:100%;grid-column:1/-1}.sp-track i{height:100%;display:block}.sp-stat b{font-variant-numeric:tabular-nums}');var head=node(card,'header',null,'sp-head'),l=node(head,'div');node(l,'div','선수 분석','sp-kicker');node(l,'h2',p.name||'선수');
    node(l,'p',(config.teamName||'소속 없음')+(num(p.age)?'  '+p.age+'세':'')+(p.fullName&&p.fullName!==p.name?'  '+p.fullName:''),'sp-team');
    node(head,'div',POS[a.group==='TW'?'TW':a.group==='P'?(p.prole||p.role||'P'):(p.position||p.pos)]||(a.group==='P'?'투수':'야수'),'sp-team');
    var ratings=node(card,'div',null,'sp-ratings');
    function showRating(label,v,r,kind,desc){var q=node(ratings,'div',null,'sp-rating '+kind);node(q,'span',label,'sp-label');var score=node(q,'strong',num(v)?v.toFixed(v%1?1:0):'–','sp-score');score.setAttribute('data-value',num(v)?v:'');if(num(v))score.style.color=statGrade(v);if(r){var stars=node(q,'span','★★★★★','sp-stars');stars.setAttribute('role','img');stars.setAttribute('aria-label',r.stars+' / 5별');var fill=node(stars,'i','★★★★★');fill.style.width=(r.stars*20)+'%';fill.setAttribute('aria-hidden','true');node(q,'div','팀 내 상위 '+r.top+'% ('+r.rank+'/'+r.n+'명'+(r.ties>1?', 공동':'')+')','sp-note');}else node(q,'div','팀 내 비교자료 없음','sp-note');if(desc)node(q,'div',desc,'sp-note');}
    var show=config.displayRating||function(v){return v;};
    var rawCurrent=config.displayRating?(num(config.current)?config.current:(config.ovr||function(x){return x.ovr;})(p)):a.current;
    var rawPotential=config.displayRating&&num(config.potential)?config.potential:a.potential.value;
    var labels={contact:'컨택',power:'파워',speed:'주력',control:'제구',stuff:'구위',velo:'구속',stamina:'체력',acceleration:'순발력',fieldReaction:'수비 반응',catching:'포구력',throwPower:'송구력',fieldRange:'수비 범위',tempo:'완급조절',pickoff:'견제',mental:'멘탈',potential:'잠재 능력'};
    if(disclosureLevel(config.scoutLevel)!=='full'){
      var view=scoutView(config,a);card.setAttribute('data-scout-level',view.level);
      showRating('현재 능력',view.current,null,'current','게임 종합 능력치');
      var potRow=view.rows.find(function(x){return x.id==='potential';});
      var masked=node(ratings,'div',null,'sp-rating potential');node(masked,'span','잠재 능력','sp-label');
      var pv=node(masked,'strong',potRow?potRow.text:'–','sp-score');if(potRow&&potRow.color)pv.style.color=potRow.color;
      var maskedStats=node(card,'div',null,'sp-stats');
      view.rows.filter(function(x){return x.id!=='potential';}).forEach(function(x){var q=node(maskedStats,'div',null,'sp-stat');q.setAttribute('data-stat',x.id);node(q,'span',labels[x.id]);var val=node(q,'b',x.text);if(x.color)val.style.color=x.color;});
      node(card,'p',view.level==='partial'?'일부 공개: 주요 능력치 2개와 추정 범위':view.level==='mostly'?'대부분 비공개: 세부 능력치는 추정 범위':'전면 비공개: 제한된 추정 범위만 공개','sp-note');
      return card;
    }
    showRating('현재 능력',show(rawCurrent),a.rank,'current','게임 종합 능력치');showRating('잠재 능력',show(rawPotential),a.potentialRank,'potential',a.potential.label);
    var stats=node(card,'div',null,'sp-stats'),labels={contact:'컨택',power:'파워',speed:'주력',control:'제구',stuff:'구위',velo:'구속',stamina:'체력',acceleration:'순발력',fieldReaction:'수비 반응',catching:'포구력',throwPower:'송구력',fieldRange:'수비 범위',tempo:'완급조절',pickoff:'견제',mental:'멘탈'};
    a.stats.forEach(function(x){var q=node(stats,'div',null,'sp-stat');node(q,'span',labels[x.id]);q.setAttribute('data-stat',x.id);var val=node(q,'b',Math.round(x.value)+(x.id==='velo'?' km/h':'')),grade=scoreFor(x.id,x.value);val.style.color=statGrade(grade);var track=node(q,'div',null,'sp-track'),fill=node(track,'i');fill.style.width=Math.max(0,Math.min(100,grade))+'%';fill.style.backgroundColor=statGrade(grade);if(x.rank)node(q,'small','상위 '+x.rank.top+'%  '+('★'.repeat(Math.floor(x.rank.stars)))+(x.rank.stars%1?'½':''));});
    var methods=node(card,'details');node(methods,'summary','등급 산정 기준');if(config.displayRating)node(methods,'p','현재와 잠재 종합 수치는 감독모드 표시 척도입니다. 훈련, 계약, 경기 계산과 팀 내 순위는 원래 능력치를 기준으로 합니다. 세부 능력치에는 적용하지 않습니다.');if(p.runningModel&&num(p.speed))node(methods,'p','주력은 실제 시즌 도루 기록을 반영한 경기 능력 추정치입니다. 종합 능력과 훈련은 기존 기본값 '+p.speed+'를 유지하며 경기에서는 피로도와 훈련 변화도 반영합니다.');node(methods,'p','신규 세부 능력치는 기존 능력치와 포지션별 기초값 또는 게임 훈련에 따른 추정치이며 실제 측정 수치가 아닙니다.');node(methods,'p','동일 구단의 '+(a.group==='P'?'투수':a.group==='TW'?'투타 겸업 선수':'야수')+' 비교. 동점은 중간 석차(상위 비율 = [상위 인원 + 동점 인원/2] ÷ 유효 인원 × 100). 상위 10% 이하는 5별, 10%마다 0.5별씩 하락.');if(a.potentialEstimated)node(methods,'p','잠재 비교 대상 중 '+a.potentialEstimated+'명은 성장 곡선 기반 추정치. 원래 수치가 있는 선수는 저장된 잠재력을 그대로 사용.');if(config.potentialNote)node(methods,'p',config.potentialNote);
    function legend(viz,items){var lg=node(viz,'div',null,'sp-legend');items.forEach(function(x){var a=node(lg,'span',null,'sp-key'),dot=node(a,'i',null,'sp-dot');dot.style.backgroundColor=x[1];node(a,'span',x[0]);});}
    if(a.group!=='P'){
      var z=node(card,'div',null,'sp-viz');node(z,'h3','핫 / 콜드 존');var zs=zoneData(p);
      if(!zs)node(z,'p','타격 구역 데이터를 표시할 수 없어요.','sp-note');else{
        node(z,'p','능력 기반 예상 지수 (실측 코스별 타율 아님)','sp-note');
        if(typeof doc.createElementNS==='function'){
          var sv=svgEl(z,'svg',{viewBox:'0 0 320 226',role:'img','aria-label':'타격 존 9개 예상 컨택 지수 '+zs.map(function(r){return r.join(', ');}).join('; ')});
          svgEl(sv,'path',{d:'M35 175 L160 110 L285 175 L160 219 Z',fill:'#243f4f',stroke:'#557887','stroke-width':1});
          for(var j=0;j<3;j++)for(var i=0;i<3;i++){
            var qv=zs[j][i],cx=79+i*53+(2-j)*12,cy=48+j*46,dy=9,h=43,w=47,col=qv>=72?'#d96b55':qv>=55?'#d3ac59':'#4a8cc7';
            svgEl(sv,'path',{d:'M'+cx+' '+(cy+h)+' l'+w+' -1 10 '+dy+' -'+w+' 1 Z',fill:col,opacity:'.54'});
            svgEl(sv,'path',{d:'M'+(cx+w)+' '+cy+' l10 '+dy+' 0 '+h+' -10 -'+dy+' Z',fill:col,opacity:'.38'});
            var q=svgEl(sv,'rect',{x:cx,y:cy,width:w,height:h,rx:2,fill:col,stroke:'#172436','stroke-width':1.3});
            var title=svgEl(q,'title',{});title.textContent=['상','중','하'][j]+['왼쪽','가운데','오른쪽'][i]+' 예상 지수 '+qv;
            textSvg(sv,cx+w/2,cy+25,qv,{'font-size':16,'font-weight':700,fill:'#fff'});
          }
          textSvg(sv,18,71,'높음',{'text-anchor':'start'});textSvg(sv,18,118,'중앙',{'text-anchor':'start'});textSvg(sv,18,164,'낮음',{'text-anchor':'start'});
          svgEl(sv,'path',{d:'M145 200 h30 l9 7 -24 13 -24 -13 Z',fill:'#e6e2d6',stroke:'#8fa0b0','stroke-width':1});
        }
        legend(z,[['높음 72+', '#d96b55'],['보통 55–71','#d3ac59'],['낮음 0–54','#4a8cc7']]);node(z,'p','컨택 78% + 파워 22%에 중심·가장자리 난도를 적용한 지수. 위치별 타석 추적값이 없으므로 실제 핫존은 확정할 수 없습니다.','sp-note');
      }
    }
    if(a.group!=='B'){
      var v=node(card,'div',null,'sp-viz'),pd=pitchData(p,config.pitchObserved,config.firstShare);node(v,'h3','구종 분포');
      node(v,'p',pd.kind==='recorded'?'현재 시즌 게임 투구 기록':pd.kind==='card'?'선수 카드에 등록된 구사율 (현재 시즌 실측 아님)':pd.kind==='planned'?'AI 선택 확률 (0스트라이크 기준 게임 모델, 실제 구사율 아님)':'보유 구종. 구종별 투구 기록이 없어 구사율 미산정.','sp-note');
      if(pd.rows.length&&typeof doc.createElementNS==='function'){
        var chartH=Math.min(380,75+pd.rows.length*31),svg=svgEl(v,'svg',{viewBox:'0 0 320 '+chartH,role:'img','aria-label':pd.rows.map(function(r){return r.name+(num(r.share)?' '+r.share+'%':' 구사율 미기록');}).join(', ')});
        var barX=89,maxBar=190;
        pd.rows.forEach(function(r,i){var y=28+i*31,c=COLORS[i%COLORS.length],w=num(r.share)?Math.max(3,maxBar*r.share/100):21;
          var yy=y+13;textSvg(svg,8,yy,r.name,{'text-anchor':'start','font-size':11});
          if(num(r.share))svgEl(svg,'rect',{x:barX,y:y,width:maxBar,height:12,fill:'#293e54',rx:1});
          svgEl(svg,'path',{d:'M'+barX+' '+y+' h'+w+' l7 -5 h-'+w+' Z',fill:c,opacity:'.62'});
          svgEl(svg,'path',{d:'M'+(barX+w)+' '+y+' l7 -5 v12 l-7 5 Z',fill:c,opacity:'.44'});
          svgEl(svg,'rect',{x:barX,y:y,width:w,height:12,fill:c,rx:1});
          textSvg(svg,310,yy,num(r.share)?r.share+'%':'–',{'text-anchor':'end','font-size':11});
        });
        if(pd.kind!=='known'){[0,50,100].forEach(function(x){textSvg(svg,barX+maxBar*x/100,chartH-8,x+'%',{'font-size':9});});}
      }
      if(!pd.rows.length)node(v,'p','등록된 구종 데이터 없음','sp-note');else{
        var h=node(v,'div',null,'sp-pitchrow head');['구종',pd.kind==='planned'?'예상 선택률':'구사율','구속 / 숙련'].forEach(function(t){node(h,'span',t);});
        pd.rows.forEach(function(x){var r=node(v,'div',null,'sp-pitchrow');node(r,'span',x.name);node(r,'span',num(x.share)?x.share+'%':'–');node(r,'span',num(x.velo)?x.velo+' km/h':num(x.level)?'Lv '+x.level:'–');});
      }
    }
    return card;
  }
  return {render:render,rank:rank,analyze:analyze,projectedPeak:projectedPeak,zoneData:zoneData,pitchData:pitchData,side:side,disclosureLevel:disclosureLevel,scoutRange:scoutRange,scoutView:scoutView};
});;
/* 감독모드 화면. 규칙과 판정은 manager/core가 하고 여기서는 보여 주고 누른 것을 전한다.
   화면 글자는 모두 textContent로 넣는다(innerHTML 쓰지 않음). 저장: dny-manager:save(리그), dny-manager:live(진행 중 경기), dny-manager:view(관전 방식). */
(function () {
  'use strict';
  var C = globalThis.ManagerCore, SAVE = 'dny-manager:save', LIVE = 'dny-manager:live', TAB = 'dny-manager:tab', VIEWKEY = 'dny-manager:view', doc = document;
  var real = (0, eval)(ENGINE_REAL), create = globalThis.CareerCore.rng.createRng, parks = {}, club = {};
  DATA.league.clubs.forEach(function (c) { parks[c.id] = c.park; club[c.id] = c; });
  if(typeof window!=='undefined'&&window.SignatureStatProfile?.lookup)DATA.league.players.forEach(function(p){var c=club[p.club],team=c&&c.short;if(!team)return;var matched=window.SignatureStatProfile.lookup(p,{year:2026,team:team,role:p.isP?'P':'B'});p.statProfile=matched||window.SignatureStatProfile.initial(p,{year:2026,team:team,role:p.isP?'P':'B'});});
  var engine = globalThis.CareerEngine.create({ real: real, tuning: DATA.engine, league: DATA.league });
  var A = C.world.make({ tuning: DATA.tuning, league: globalThis.CareerCore.league, rng: create, engine: engine, data: DATA.league, park: function (id) { return real.enginePark(parks[id]); } });
  var T = A.T, MX = A.match, STAGE = A.STAGE;
  var POSK = { P: '투수', C: '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수', SS: '유격수', LF: '좌익수', CF: '중견수', RF: '우익수', DH: '지명타자' };
  var HAND = { L: '좌', R: '우', S: '양' }, TABS = [['home', '홈'], ['roster', '선수단'], ['community', '커뮤니티'], ['market', '이적시장'], ['league', '리그']];
  var host = null, shell = null, main = null, nav = null, barContext = null, settingsButton = null, sheet = null, w = null, m = null, run = 0, tabId = '', locked = false, lastFocus = null;
  // 관전 방식: 전체(모든 타석을 경기 화면으로) · 주요(득점·실점·실책·호수비) · 핵심(승부처) · 문자중계
  var MODES = [['full', '전체'], ['key', '주요'], ['crit', '핵심'], ['text', '문자중계']], HELP = { full: '모든 타석을 경기 화면으로 봐요. 작전은 아래 버튼으로 내려요.', key: '득점, 실점, 실책, 호수비 같은 장면만 경기 화면으로 봐요. 나머지는 문자중계로 이어져요.', crit: '승부가 갈리는 타석만 경기 화면으로 봐요. 나머지는 문자중계로 이어져요.', text: '한 타석씩 글로만 봐요.' };
  var VW = { mode: 'key', speed: 1, stop: false }, timer = 0, held = false, want = '', order = '', note = '';
  try { var vw0 = JSON.parse(window.localStorage.getItem(VIEWKEY) || '{}') || {}; if (HELP.hasOwnProperty(vw0.mode)) VW.mode = vw0.mode; if (T.watch.speeds.indexOf(vw0.speed) >= 0) VW.speed = vw0.speed; VW.stop = vw0.stop === true; } catch (e) { }
  var V = fresh();
  function fresh() { return { tab: 'home', sub: {}, msg: '', give: [], get: [], tc: '', result: null, ev: null, stop: '', seen: '', confirm: '', reply: null, tool: '', busy: '', pre: null, pos: '', auto: false, scene: false, sceneWas: null }; }

  // ---- DOM 도우미 ----
  function el(tag, text, cls) { var e = doc.createElement(tag); if (text != null) e.textContent = String(text); if (cls) e.className = cls; return e; }
  function add(p, c) { p.appendChild(c); return c; }
  function box(p, tag, cls) { return add(p, el(tag || 'div', null, cls)); }
  function btn(p, label, act, fn, cls) {
    var b = add(p, el('button', label, cls || 'btn')); b.type = 'button'; b.setAttribute('data-act', act);
    b.addEventListener('click', function () { if (locked && act !== 'take' && act !== 'exit') return; lastFocus = act; fn(b); }); return b;
  }
  function empty(e) { while (e.firstChild) e.removeChild(e.firstChild); }
  function card(p, title) { var c = box(p, 'section', 'card'); if (title) add(c, el('h2', title)); return c; }
  function para(p, text, cls) { return add(p, el('p', text, cls || 'muted')); }
  function chips(p, key, items, cur, set) { var r = box(p, 'div', 'mg-chips'); r.setAttribute('role', 'group'); items.forEach(function (x) { var b = btn(r, x[1], key + ':' + x[0], function () { set(x[0]); render(); }, 'btn mg-chip' + (cur === x[0] ? ' on' : '')); b.setAttribute('aria-pressed', cur === x[0] ? 'true' : 'false'); }); return r; }
  function select(p, act, label, items, cur, fn) { var s = doc.createElement('select'); s.className = 'mg-select'; s.setAttribute('data-act', act); s.setAttribute('aria-label', label); items.forEach(function (x) { var o = doc.createElement('option'); o.value = x[0]; o.textContent = x[1]; if (x[0] === cur) o.selected = true; s.appendChild(o); }); s.addEventListener('change', function () { lastFocus = act; fn(s.value); }); return add(p, s); }
  function toggle(p, act, label, on, fn) { var l = box(p, 'label', 'mg-toggle'), i = doc.createElement('input'); i.type = 'checkbox'; i.checked = on; i.setAttribute('data-act', act); i.addEventListener('change', function () { lastFocus = act; fn(i.checked); }); l.appendChild(i); add(l, el('span', label)); return l; }
  function table(p, head, rows, me, cls, rowPlayerIds, rowClubIds, clubCol) {
    var s = box(p, 'div', 'scroll'), t = box(s, 'table', cls), r = box(box(t, 'thead'), 'tr'); head.forEach(function (h) { add(r, el('th', h)).scope = 'col'; });
    var b = box(t, 'tbody'); rows.forEach(function (x, i) { var tr = box(b, 'tr', me && me(i) ? 'me' : ''); x.forEach(function (v, j) { var pl=rowPlayerIds&&j===1&&rowPlayerIds[i],cl=rowClubIds&&j===clubCol&&club[rowClubIds[i]],td = add(tr, el(j === 0 && cls === 'mg-names' ? 'th' : 'td', pl||cl?'':v)); if(pl)btn(td,String(v),'profile:'+pl,function(){playerSheet(pl);},'mg-link'); else if(cl)teamLink(td,rowClubIds[i],String(v)); if (td.tagName === 'TH') td.scope = 'row'; }); }); return t;
  }
  function meter(p, label, v, max, tone) { var d = box(p, 'div', 'mg-meter ' + (tone || '')); add(d, el('span', label)); var b = box(d, 'div', 'mg-bar'), f = box(b, 'i'); f.style.width = Math.max(0, Math.min(100, v / max * 100)) + '%'; add(d, el('b', Math.round(v))); return d; }

  // ---- 글자 ----
  function won(v) { v = Math.round(v); if (v < 0) return '-' + won(-v); if (v < 10000) return v.toLocaleString('ko-KR') + '만원'; var a = Math.floor(v / 10000), r = v % 10000; return a.toLocaleString('ko-KR') + '억' + (r ? ' ' + r.toLocaleString('ko-KR') + '만' : '') + '원'; }
  function eok(v) { return (v / 10000).toFixed(1) + '억'; }
  function rate(v) { return v >= 1 ? v.toFixed(3) : v.toFixed(3).replace(/^0/, ''); }
  function ip(o) { return Math.floor(o / 3) + (o % 3 ? ' ' + (o % 3) + '/3' : ''); }
  function name(id) { return w.players[id] ? w.players[id].name : '-'; }
  function verifiedPositions(p) { return (p.positions && Array.isArray(p.positions) ? p.positions : [p.pos]).map(function (x) { return typeof x === 'string' ? x : x.pos; }).filter(function (x) { return POSK[x]; }); }
  function positionText(p, detailed) { return verifiedPositions(p).map(function (x) { var g=p.fieldGames&&p.fieldGames[x], source=p.positionSources&&p.positionSources[x]; return (detailed?POSK[x]:x)+(detailed&&g&&(Number.isFinite(g.games)||Number.isFinite(g.outs))?(Number.isFinite(g.games)?' '+g.games+'G':'')+(Number.isFinite(g.outs)?' '+ip(g.outs)+'IP':''):detailed&&Array.isArray(p.trainedPositions)&&p.trainedPositions.indexOf(x)>=0?' (훈련 습득)':detailed&&source&&source.indexOf('과거')===0?' (시즌 카드)':detailed&&x===p.pos?' (기존 주포지션)':''); }).join(' / ') || POSK[p.pos]; }
  function where(p) { return p.isP ? (p.role === 'SP' ? '선발' : '불펜') : POSK[p.pos] + (verifiedPositions(p).length>1?' ('+verifiedPositions(p).filter(function(x){return x!==p.pos;}).join('/')+')':''); }
  function brief(p) { return (p.draftYear===2027?'2027 지명 · ':p.generatedReserve?'가상 육성선수 · ':'')+where(p) + ' · ' + p.age + '세 · ' + HAND[p.hand] + (p.isP ? '투' : '타'); }
  function statText(p) { if (p.isP) { var q = p.q; return q && q.outs ? 'ERA ' + A.ERA(q).toFixed(2) + ' · ' + (q.w || 0) + '승 ' + (q.l || 0) + '패' + (q.sv ? ' ' + q.sv + '세' : '') + (q.hld ? ' ' + q.hld + '홀' : '') + ' · ' + ip(q.outs) + '이닝' : '기록 없음'; } var b = p.b; return b && b.pa ? rate(A.AVG(b)) + ' · ' + (b.hr || 0) + '홈런 · ' + (b.rbi || 0) + '타점 · OPS ' + rate(A.OPS(b)) : '기록 없음'; }
  function tired(p) { var f = p.fat, F = T.fatigue; return p.isP ? (f < F.pit.ready ? ['등판 가능', 'ok'] : f < F.pit.rpReady ? [p.role === 'SP' ? '회복 중' : '등판 가능', p.role === 'SP' ? 'mid' : 'ok'] : ['지침', 'bad']) : (f < F.bat.free ? ['가뿐함', 'ok'] : f < F.bat.free + 25 ? ['지침', 'mid'] : ['많이 지침', 'bad']); }
  function status(p) { return p.inj ? [p.inj.n + ' ' + p.inj.d + '일', 'bad'] : p.pain ? ['통증 ' + p.pain + '일', 'bad'] : p.lock > 0 && p.lv === 2 ? ['등록 불가 ' + p.lock + '일', 'mid'] : tired(p); }
  function cname(id) { return club[id] ? club[id].short : ''; }
  function rec(c) { return c.w + '승 ' + c.l + '패' + (c.d ? ' ' + c.d + '무' : ''); }
  function sound(f, a) { try { if (typeof page[f] === 'function') page[f](a); } catch (e) { } }
  function word(e) {   // 경기 판정 자막: 승인된 단일 문구, 기록과 별개
    var t = { BB:'볼넷',HBP:'몸에 맞는 공','1B':'안타','2B':'2루타','3B':'3루타',E:'실책 출루',SH:'희생번트 성공',CS:'도루 아웃',DS:'더블스틸 성공',SB:'도루 성공',HS:'홈스틸 성공',HX:'홈스틸 실패',WP:'폭투 득점',RUNDOWN:'런다운 아웃' }[e.res];
    if(e.res==='K') t=e.looking?'루킹 삼진':'헛스윙 삼진';
    else if(e.res==='HR')t=e.ipr?'그라운드 홈런':(['솔로 홈런','투런 홈런','쓰리런 홈런','그랜드슬램'][Math.max(0,Math.min(3,e.runs-1))]);
    else if(e.res==='OUT')t=e.tp===true?'삼중살':e.dp===true?'병살타':e.how==='BUNTX'?'희생번트 실패':e.sf?'희생타':(e.how==='GO'||e.how==='GB'||e.type==='gb')?'땅볼 아웃':'뜬공 아웃';
    else if(e.res==='1B'&&(e.how==='IFH'||e.how==='BUNT'))t='내야안타';
    else if(e.res==='CS'&&e.steal?.double)t='홈스틸 실패';
    return (e.walk?'끝내기 ':'')+(t||'');
  }
  function evText(e) {
    if (e.k === 'sub') return e.x === 'P' ? '투수 교체: ' + name(e.id) : (e.x === 'R' ? '대주자 ' : e.x === 'H' ? '대타 ' : '선수 교체 ') + name(e.id) + (e.o ? ' (' + name(e.o) + ' 자리)' : '');
    var t = word(e);
    return (e.steal && !['DS','CS'].includes(e.res) ? name(e.steal.id) + (e.steal.double ? (e.steal.homeOk ? ' 더블스틸 성공, ' : ' 2루 도루 성공 / 홈스틸 실패, ') : e.steal.ok ? ' 도루 성공, ' : ' 도루 아웃, ') : '') + (e.res === 'CS' || e.res === 'DS' ? name(e.steal?.homeId || e.steal?.id) + ' ' + t : name(e.id) + ' ' + t) + (e.great ? ' (호수비)' : '') + (e.runs && e.res !== 'HR' ? ', ' + e.runs + '점' : '') + (C.players.pitchName(e.pitch) ? ' (' + C.players.pitchName(e.pitch) + (Number.isFinite(e.pitchVelo) ? ' ' + Math.round(e.pitchVelo) + 'km/h' : '') + ')' : '');
  }

  // ---- 저장 ----
  function ls() { try { return window.localStorage; } catch (e) { return null; } }
  function owner() { var s = ls(); try { return !s || !s.getItem(TAB) || s.getItem(TAB) === tabId; } catch (e) { return true; } }
  function write(k, v) { var s = ls(); if (!owner()) { lock(); return false; } try { if (v == null) s.removeItem(k); else s.setItem(k, JSON.stringify(v)); V.bad = ''; return true; } catch (e) { V.bad = '저장하지 못했어요. 기기의 저장 공간을 확인해 주세요. 지금 창을 닫으면 마지막 저장 뒤의 진행이 사라져요.'; return false; } }
  function save() { return write(SAVE, w); }
  function saveLive() { return write(LIVE, m); }
  function read() {
    var s = ls(), t = null, r; w = null; m = null; try { t = s && s.getItem(SAVE); } catch (e) { } if (!t) return;
    r = C.save.load(t, A); if (!r.ok) { V.broken = true; return; }
    w = A.use(r.value); var l = null; try { l = s.getItem(LIVE); } catch (e) { }
    if (!l) return; var g = A.mine(w); r = g ? C.save.loadMatch(l, w, A) : { ok: false };
    if (r.ok && r.value.seed === A.matchSeed(w, g.h, w.phase === 'post')) { m = r.value; if (m.done) finish(); } else write(LIVE, null);
  }
  function claim() { var s = ls(); tabId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); locked = false; try { s.setItem(TAB, tabId); } catch (e) { } }
  function lock() { if (locked) return; locked = true; run++; quiet(); V.busy = ''; closeSheet(); render(); }

  // ---- 진행 ----
  function act(fn) { var r = fn(); if (typeof r === 'string') V.msg = r; save(); render(); return r; }
  function startGame() { if (m || !A.mine(w)) return; m = A.openMatch(w); V.ev = null; V.seen = ''; V.tool = ''; V.stop = ''; V.auto = VW.mode !== 'text'; save(); saveLive(); render(true); loop(900); }
  function mySide() { return m.t[0].club === w.me ? 0 : 1; }
  function finish() { quiet(); var res = m, out = A.playDay(w, m); m = null; V.result = { m: res, hurt: out.hurt || [], day: A.dateText(w), post: res.post }; V.tool = ''; V.stop = ''; if (save()) write(LIVE, null); sound('sfxJingle', res.score[1] !== res.score[0] && res.t[res.score[1] > res.score[0] ? 1 : 0].club === w.me ? 'end' : 'organ'); }
  function pa(order, both) { var s = mySide(); MX.coach(m, 1 - s); if (both) MX.coach(m, s); return MX.step(m, order || null); }
  function after(e, quiet) { V.ev = e; V.tool = ''; if (e && !quiet) { if (e.res === 'K' || e.res === 'BB') sound('sfxMitt', 146); else sound('sfxBat', e.res); if (e.res === 'HR') sound('sfxFanfare'); } if (m.done) finish(); else saveLive(); render(); loop(); }
  function stepOne(o) { if (!m || m.done || V.scene) return; V.stop = ''; if (VW.mode === 'text') return after(pa(o)); order = o || ''; turn(true); }
  function untilHalf() { if (!m) return; var h = m.half, i = m.inn, e; do { e = pa(); } while (!m.done && m.half === h && m.inn === i); V.stop = ''; after(e, true); }
  // 승부처까지: 한 번 보고 지나친 같은 이유로는 다시 멈추지 않는다
  function untilMoment() { if (!m) return; var s = mySide(), e, why = '', k = ''; do { e = pa(); why = m.done ? '' : MX.moment(m, s); k = why + ':' + m.inn + ':' + m.t[s].p + ':' + (m.half === s ? m.t[s].i : ''); } while (!m.done && (!why || k === V.seen)); V.seen = k; V.stop = why; after(e, true); }
  function toEnd() { if (!m) return; quiet(); while (!m.done) pa(null, true); after(null, true); }
  // ---- 관전 ----
  // 자동 진행: 한 타석을 정하고 바로 저장한 뒤, 보기로 한 장면이면 경기 화면으로 재생하고 아니면 문자로 보여 준다
  function vsave() { write(VIEWKEY, VW); }
  function loop(ms) { clearTimeout(timer); if (V.auto && m && !m.done && VW.mode !== 'text' && !V.scene) timer = setTimeout(turn, ms != null ? ms / VW.speed : (VW.mode === 'full' ? 500 : T.watch.wait * 1000) / VW.speed); }
  function quiet() { clearTimeout(timer); V.auto = false; V.scene = false; V.sceneWas = null; held = false; want = order = note = ''; Watch.leave(); over(false); }
  function over(v) { if (!host) return; if (v) host.setAttribute('data-over', '1'); else host.removeAttribute('data-over'); host.style.visibility = v || !(V.scene || Watch.on() && VW.mode === 'full' && m && !m.done) ? '' : 'hidden'; }
  function idle() { return locked || !host || host.style.display === 'none' || !m || m.done; }
  function turn(force) {
    clearTimeout(timer); if (idle() || V.scene || force !== true && !V.auto) return; if (sheet) { held = true; return; }
    if (doc.hidden && force !== true) { held = true; return; }
    var s = mySide(), why = MX.moment(m, s), k = why + ':' + m.inn + ':' + m.t[s].p + ':' + (m.half === s ? m.t[s].i : ''), o = order, out = {}; order = '';
    if (why && k !== V.seen) { V.seen = k; note = '코치: ' + why; if (VW.stop && force !== true) { order=o; V.auto = false; V.stop = why; Watch.pause(true); hud(); render(); return; } } else if (!why) note = '';
    if (o === 'doubleSteal13' && (m.half !== s || !m.bases[0] || m.bases[1] || !m.bases[2]) || o === 'walk' && m.half === s || o === 'bunt' && (m.half !== s || m.outs > 1 || !m.bases.some(Boolean))) { note = o === 'doubleSteal13' ? '주자 상황이 바뀌어 동시 도루를 취소했어요' : o === 'walk' ? '수비가 끝나 고의4구를 취소했어요' : m.half !== s ? '공격이 끝나 번트를 취소했어요' : m.outs > 1 ? '2아웃이라 번트를 취소했어요' : '주자가 없어 번트를 취소했어요'; o = ''; }
    MX.coach(m, 1 - s); var pre = JSON.parse(JSON.stringify(m)), e = MX.step(m, o || null, out); saveLive();
    if (VW.mode !== 'full' && !(e.hl === 'crit' || e.hl && VW.mode === 'key') || !scene(pre, out, e)) { V.stop = ''; after(e); }
  }
  function scene(pre, out, e) {
    if (!Watch.ready()) { V.stop = '경기 화면을 열 수 없어 문자중계로 보여 줘요'; VW.mode = 'text'; V.auto = false; over(false); return false; }
    var full = VW.mode === 'full', was = out.was, B = was.bases.map(function (b, i) { return b ? i + 1 : 0; }).filter(Boolean);
    try {
      Watch.enter(pre, { get: function (id) { return w.players[id]; }, club: function (id) { return club[id]; }, runnerSpeed: function(p){return MX.runnerSpeed(p);},scouting:function(p){var level=scoutLevel(p);return level==='full'?null:globalThis.ManagerPlayerProfile.scoutView({player:p,current:A.ovr(p),potential:p.pot,ovr:A.ovr,displayRating:displayRating,scoutLevel:level});} }); V.sceneWas = was; V.scene = true; Watch.speed(VW.speed); Watch.pause(false); over(false); hud();
      Watch.play({ pre: pre, post: JSON.parse(JSON.stringify(m)), out: out, last: full ? 0 : T.watch.last[e.hl], text: { t: word(e), sub: (e.res==='K' ? (e.so || 1)+'K' : '') + (e.runs ? (e.res==='K'?' ':'')+'+'+e.runs+'점' : '') }, title: null }, function () { shown(e); }, function () {
        // The text result and match save already exist; a visual failure cannot
        // trap the manager on a frozen stadium or advance the same PA twice.
        V.scene=false; V.sceneWas=null; V.auto=false; held=false; want=order=''; VW.mode='text'; vsave(); Watch.leave(); over(false); V.stop='경기 화면 재생에 실패해 문자중계로 이어갑니다'; after(e,true);
      });
    } catch (err) { console.error(err); V.scene = false; V.sceneWas = null; Watch.leave(); VW.mode = 'text'; V.auto = false; over(false); V.stop = '경기 화면을 열 수 없어 문자중계로 보여 줘요'; return false; }
    return true;
  }
  function shown(e) {
    if (idle() && !(m && m.done)) return; V.scene = false; V.sceneWas = null; V.stop = ''; if (m.done) { quiet(); after(e, true); return; }
    if (VW.mode !== 'full') Watch.pause(true); over(false); after(e, true); var f = want; want = ''; hud(); if (f) ask(f);
  }
  // 경기 화면에서 누른 작전: 타석이 끝난 뒤 창을 열고, 창을 닫으면 이어 간다
  function ask(f) {
    if (V.scene) { want = want === f ? '' : f; hud(); if (want && (f === 'tp' || f === 'def') && !V.auto) Watch.skip(); return; }
    var s = mySide(), off = m.half === s; if ((f === 'ph' || f === 'pr') && !off || (f === 'tp' || f === 'def') && off || f === 'pr' && !m.bases.some(Boolean)) { note = (f === 'tp' || f === 'def') ? '수비가 끝나 취소했어요' : off ? '주자가 없어 취소했어요' : '공격이 끝나 취소했어요'; hud(); return; }
    clearTimeout(timer); Watch.pause(true); if (VW.mode === 'full') over(true);
    if (f === 'tp') penSheet(s); else if (f === 'def') defSheet(s); else if (f === 'ph') benchSheet(s, m.t[s].i % 9, '대타'); else if (f === 'pr') runSheet(s); else if (f === 'view') viewSheet(); if (sheet) held = V.auto;
  }
  function resume() { if (sheet || V.scene) return; over(false); if (Watch.on() && VW.mode === 'full') { if (V.auto) Watch.pause(false); hud(); } if (held) { held = false; loop(300); } }
  function play(v) { V.auto = v; V.stop = ''; held = false; if (Watch.on()) Watch.pause(!v); if (v && !V.scene) loop(200); else if (!v) clearTimeout(timer); hud(); if (!V.scene) render(); }
  function setMode(k) {
    if (VW.mode === k) return; VW.mode = k; vsave(); if (!m) return; order = ''; if (k === 'text') { V.auto = false; if (!V.scene) quiet(); } else V.auto = true;
    if (!V.scene) { over(false); hud(); loop(300); }
  }
  function speedUp() { var l = T.watch.speeds; VW.speed = l[(l.indexOf(VW.speed) + 1) % l.length]; vsave(); Watch.speed(VW.speed); hud(); if (!V.scene) { render(); loop(); } }
  // 경기 화면 하단 바
  function hud() {
    var b = Watch.bar(); if (!Watch.on() || !b || !m) return; empty(b); var s = mySide(), phase = V.scene && V.sceneWas ? V.sceneWas : m, off = phase.half === s, f = doc.activeElement && doc.activeElement.getAttribute('data-act');
    var p = add(b, el('p', V.bad ? '저장하지 못했어요. 기기의 저장 공간을 확인해 주세요' : want ? '이 타석이 끝나면 열려요' : order === 'doubleSteal13' ? '다음 투구에 1·3루 동시 도루' : order === 'bunt' ? '다음 타석에 번트를 대요' : order === 'walk' ? '다음 타자를 고의4구로 내보내요' : note, 'w-note')); p.setAttribute('role', 'status');
    var r = box(b, 'div', 'w-row'), q = function (l, act, fn, cls, on, dis) { var x = btn(r, l, act, fn, 'btn ' + (cls || 'gray')); if (on != null) x.setAttribute('aria-pressed', on ? 'true' : 'false'); if (dis) x.disabled = true; return x; };
    q(V.auto ? '일시정지' : '이어 보기', 'w:play', function () { play(!V.auto); }, 'primary'); q(VW.speed + '배속', 'w:speed', speedUp); if (V.scene) q('장면 넘기기', 'w:skip', function () { Watch.pause(false); Watch.skip(); }); q('보기 방식', 'w:view', function () { ask('view'); }, 'gray', V.scene ? want === 'view' : null);
    r = box(b, 'div', 'w-row'); var o = function (k) { return function () { order = order === k ? '' : k; hud(); }; };
    if (off) { q('대타', 'w:ph', function () { ask('ph'); }, 'gold', want === 'ph', !m.t[s].bench.length); q('대주자', 'w:pr', function () { ask('pr'); }, 'gray', want === 'pr', !m.t[s].bench.length || !phase.bases.some(Boolean)); q('번트', 'w:bunt', o('bunt'), 'gray', order === 'bunt', phase.outs > 1 || !phase.bases.some(Boolean)); q('1·3루 동시 도루','w:doubleSteal13',o('doubleSteal13'),'gray',order==='doubleSteal13',m.half!==s||!m.bases[0]||!!m.bases[1]||!m.bases[2]); }
    else { q('투수 교체', 'w:tp', function () { ask('tp'); }, 'gold', want === 'tp'); q('고의4구', 'w:walk', o('walk'), 'gray', order === 'walk'); q('전술 지시판', 'w:def', function () { ask('def'); }, 'gray', want === 'def'); }
    if (f) { var again = [].find.call(b.querySelectorAll('[data-act]'), function (x) { return x.getAttribute('data-act') === f; }); if (again) again.focus({ preventScroll: true }); }
  }
  function runSheet(s) {
    var t = m.t[s], l = m.bases.map(function (b) { return b && t.line.findIndex(function (x) { return x.id === b.id; }); }).filter(function (v) { return v != null && v >= 0; }); if (!l.length) return;
    if (l.length === 1) benchSheet(s, l[0], '대주자'); else pickSheet('바꿀 주자 고르기', l.map(function (v) { return w.players[t.line[v].id]; }), function (id) { benchSheet(s, t.line.findIndex(function (x) { return x.id === id; }), '대주자'); }, function (p) { return '주력 ' + Math.round(MX.runnerSpeed(p)); });
  }
  function viewSheet() { openSheet('보기 방식', function (b) { viewPick(b); var r = box(b, 'div', 'mg-row'); btn(r, '끝까지 맡기기', 'vend', function () { closeSheet(); toEnd(); }, 'btn gray'); btn(r, '시작 화면으로', 'vexit', close, 'btn gray'); para(b, '나가도 지금 타석까지 저장돼요. 감독모드를 다시 열면 이어서 할 수 있어요.', 'muted small'); }); }
  function viewPick(p) {   // 관전 방식 고르기(홈·경기·관전 창에서 함께 쓴다)
    chips(p, 'view', MODES, VW.mode, function (k) { setMode(k); if (sheet) closeSheet(); }); para(p, HELP[VW.mode], 'muted small');
    if (VW.mode !== 'text') toggle(p, 'vstop', '승부처에서 멈추기', VW.stop, function (v) { VW.stop = v; vsave(); });
  }

  // 여러 날 위임: 하루씩 나눠 화면이 멈추지 않게 한다
  function days(n, label) {
    var id = ++run, top = w.mail.length ? w.mail[0].id : 0, phase = w.phase, left = n, training={sessions:0,cycles:0,gains:0,blocked:0}; V.busy = label; V.msg = ''; V.result = null; closeSheet(); render();
    (function next() {
      if (id !== run || locked) return; var result=A.playDay(w);if(result.training)Object.keys(training).forEach(function(k){training[k]+=result.training[k]||0;});left--;
      var news = w.mail.filter(function (x) { return x.id > top; }), stop = w.phase !== phase || n === 999 && news.some(function (x) { return ['hurt', 'pain', 'offer', 'dead', 'back'].indexOf(x.k) >= 0; });
      if (left > 0 && !stop && (w.phase === 'season' || w.phase === 'post')) { if (w.day % 6 === 0) save(); progress(); setTimeout(next, 0); return; }
      V.busy = ''; save(); V.msg = label + ' 진행했어요' + (news.length ? '. 새 소식 ' + news.length + '건' : '')+(training.sessions?' · 훈련 '+training.sessions+'회'+(training.cycles?' / 능력치 판정 '+training.cycles+'회 (성장 '+training.gains+'회)':''):'')+(!training.sessions&&training.blocked?' · 훈련 일시 중지(부상·피로)':''); render(true);
    })();
  }
  function halt() { if (!V.busy) return; run++; V.busy = ''; save(); render(); }
  function progress() { var p = main && main.querySelector('.mg-run'); if (p) p.textContent = A.dateText(w) + ' · ' + rec(w.clubs[w.me]); }

  // ---- 그리기 ----
  function render(top) {
    if (!main) return; var y = host.scrollTop; empty(main); var wide = w && !locked;
    if (V.bad) para(card(main), V.bad, 'warn').setAttribute('role', 'alert');
    if (locked) lockView(); else if (!w) startView(); else if (V.busy) busyView(); else if (m) matchView(); else if (V.result) resultView();
    else if (w.phase === 'review') reviewView(); else if (w.phase === 'fired') firedView(); else { if (V.msg) { var p = para(main, V.msg, 'mg-msg'); p.setAttribute('role', 'status'); } VIEW[V.tab](); }
    var show = wide && !m && !V.result && !V.busy && ['review', 'fired'].indexOf(w.phase) < 0;
    nav.style.display = show ? '' : 'none'; shell.classList.toggle('mg-with-nav', !!show); main.classList.toggle('mg-live', !!m);
    main.setAttribute('data-view', show ? V.tab : 'stage');
    main.classList.toggle('mg-choose-club', !w && !locked);
    shell.classList.toggle('mg-first-menu', !!(show || (!w && !locked)));
    if (barContext) barContext.textContent = w && !locked ? club[w.me].short + ' · ' + w.year + ' 시즌' : '';
    if(settingsButton)settingsButton.hidden=!w||locked||!!m||!!V.busy;
    [].forEach.call(nav.children, function (b, i) { var on = TABS[i][0] === V.tab; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    host.scrollTop = top ? 0 : y; V.msg = '';
    if (lastFocus) { var f = [].find.call(main.querySelectorAll('[data-act]'), function (e) { return e.getAttribute('data-act') === lastFocus; }); if (f && !f.disabled) f.focus({ preventScroll: true }); }
  }
  function go(tab) { V.tab = tab; V.confirm = ''; render(true); }
  function lockView() { var c = card(main, '다른 창에서 진행 중이에요'); para(c, '같은 저장을 두 창에서 함께 바꾸면 기록이 덮어써져요. 여기서 이어 하면 다른 창은 멈춰요.'); btn(c, '여기서 이어 하기', 'take', function () { claim(); V = fresh(); read(); render(true); }, 'btn primary mg-main'); }

  function startView() {
    var c = card(main, V.broken ? '저장을 열 수 없어요' : '맡을 구단을 고르세요');
    if (V.broken) para(c, '저장된 내용이 손상됐어요. 새로 시작하면 이전 저장은 지워져요.', 'warn');
    para(c, '선수단과 전술을 관리해 우승에 도전합니다.');
    para(c, '연봉, 계약 기간, 잠재력, 부상은 실제 값이 아니라 게임이 만든 값이에요. 이 기기에만 저장돼요.', 'muted small');
    if (!V.pre) V.pre = A.create('c01', Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    var order = A.powerRank(V.pre), g = box(main, 'div', 'mg-grid');
    order.forEach(function (id, i) {
      var b = btn(g, '', 'pick:' + id, function () { w = A.create(id, V.pre.seed); m = null; V = fresh(); save(); write(LIVE, null); render(true); }, 'btn mg-club'); b.style.borderLeftColor = club[id].color;b.style.setProperty("--n9-team",club[id].color);
      var label = box(b, 'span', 'mg-club-head'), mark = add(label, el('span', club[id].short, 'mg-club-mark')); mark.setAttribute('aria-hidden','true');
      var color = club[id].color || '#23463b', rgb = /^#[0-9a-f]{6}$/i.test(color) ? parseInt(color.slice(1),16) : 0;
      b.style.setProperty('--n9-team-ink', ((rgb>>16)*.299+((rgb>>8)&255)*.587+(rgb&255)*.114)>160 ? '#16231e' : '#fff5d7');
      add(label, el('b', club[id].name)); var figures = box(b, 'span', 'mg-team-figures'); add(figures, el('span', '전력 ' + (i + 1) + '위 ('+displayRating(A.power(V.pre,id))+')')); add(figures, el('span', '연봉 예산 ' + eok(V.pre.clubs[id].budget))); add(figures, el('span', '남는 돈 ' + eok(A.room(V.pre, id))));
    });
  }
  function busyView() { var c = card(main, V.busy + ' 진행 중'); add(c, el('p', A.dateText(w) + ' · ' + rec(w.clubs[w.me]), 'mg-run')).setAttribute('role', 'status'); btn(c, '여기서 멈추기', 'halt', halt, 'btn mg-main'); }

  var VIEW = {};
  function headCard(p) {
    var c = card(p), h = box(c, 'div', 'mg-head'), t = A.table(w), me = t.find(function (x) { return x.id === w.me; }), k = w.clubs[w.me]; c.style.borderTop = '4px solid ' + club[w.me].color;
    var l = box(h, 'div'); add(l, el('h1', club[w.me].name)); para(l, w.year + ' ' + A.dateText(w) + (w.phase === 'season' ? ' · ' + (w.day + 1) + '/144경기째' : ''));
    if (w.phase !== 'market' && w.phase !== 'draft') { var r = box(h, 'div', 'mg-rank'); add(r, el('b', k.w + k.l + k.d ? me.rank + '위' : '개막 전')); add(r, el('span', rec(k))); }
    var s = box(c, 'div', 'mg-stats'); [['구단 신뢰', w.trust, w.trust < 25 ? 'bad' : ''], ['연봉 여유', eok(A.room(w, w.me)), A.room(w, w.me) < 0 ? 'bad' : ''], ['전력', (A.powerRank(w).indexOf(w.me) + 1) + '위 ('+displayRating(A.power(w,w.me))+')', '']].concat(w.phase === 'season' || w.phase === 'post' ? [['목표', w.goal + '위 이상', '']] : []).forEach(function (x) { var d = box(s, 'div'); add(d, el('span', x[0])); add(d, el('b', x[1], x[2])); }); return c;
  }
  // Show the same authoritative fixtures used by the simulation, not a second independent calendar.
  function managerUpcomingSeries(c){
    var calendar=A.sched(w),d=add(c,el('details','','mg-series')),summary=add(d,el('summary','다가오는 일정'));
    function date(i){var x=new Date(A.seasonDateAt(w,i));return (x.getUTCMonth()+1)+'/'+x.getUTCDate();}
    for(var i=w.day,n=0;i<calendar.length&&n<5;n++){
      var at=i,g=calendar[i].find(function(x){return x.includes(w.me);}),info=A.seriesInfo(w,i);
      if(!g){i++;continue;}
      var len=info.seriesLength?Math.min(calendar.length-i,info.seriesLength-info.seriesGame+1):1,home=g[0]===w.me,other=home?g[1]:g[0];
      // A makeup day remains its own game. Legacy saves have no series fields.
      var dates=date(i)+(len>1?' ~ '+date(i+len-1):''),part=info.seriesMakeup?'잔여 경기':info.seriesLength?info.seriesLength+'연전'+(info.seriesGame>1?' '+info.seriesGame+'차전부터':''):'경기';
      var r=box(d,'div','mg-series-row');add(r,el('span',dates));var label=add(r,el('b',home?'홈 ':'원정 '));teamLink(label,other,club[other].short);add(r,el('small',part));i=at+len;
    }
  }
  VIEW.home = function () {
    var cols = box(main, 'div', 'mg-cols'), L = box(cols, 'div'), R = box(cols, 'div'), c = headCard(L);
    if (w.phase === 'draft') { draftView(L); }
    else if (w.phase === 'market') marketHome(c);
    else {
      var g = A.mine(w);
      if (g) {
        var sp = A.starter(w, w.me), os = A.starter(w, g.opp), n = box(c, 'div', 'mg-next'); var matchup=add(n,el('b',(g.k ? STAGE[g.k] + ' ' + g.n + '차전 · ' : g.seriesMakeup ? '잔여 경기 · ' : g.seriesLength ? g.seriesLength+'연전 '+g.seriesGame+'차전 · ' : '') + (g.home ? '홈' : '원정') + ' '));teamLink(matchup,g.opp,club[g.opp].name);add(matchup,el('span','전')); add(n, el('span', '선발 ' + name(sp) + ' vs ' + name(os) + ' · ' + parks[g.h].name));
        btn(c, '경기 지휘하기', 'play', startGame, 'btn primary mg-main'); viewPick(c); if(w.phase==='season') managerUpcomingSeries(c);
      } else para(c, w.phase === 'post' ? '우리 경기는 끝났어요. 남은 가을야구 결과를 확인하세요.' : '오늘은 경기가 없어요.');
      var r = box(c, 'div', 'mg-row'); if (w.phase === 'season') { btn(r, '1경기 맡기기', 'd1', function () { days(1, '1경기'); }, 'btn gray'); btn(r, '일주일', 'd6', function () { days(6, '일주일'); }, 'btn gray'); btn(r, '일이 생길 때까지', 'dn', function () { days(999, '일이 생길 때까지'); }, 'btn gray'); btn(r, '시즌 끝까지', 'dall', function () { if (V.confirm !== 'all') { V.confirm = 'all'; V.msg = '정규시즌 남은 경기를 모두 코치에게 맡겨요. 한 번 더 누르면 진행해요.'; render(); return; } V.confirm = ''; days(200, '시즌 끝까지'); }, 'btn gray'); }
      else { btn(r, g ? '1경기 맡기기' : '다음 경기 보기', 'd1', function () { days(1, '1경기'); }, 'btn gray'); btn(r, '가을야구 끝까지', 'dall', function () { days(99, '가을야구'); }, 'btn gray'); }
      if (w.offers.length) btn(c, '트레이드 제안 ' + w.offers.length + '건 보기', 'offers', function () { V.sub.market = 'offer'; go('market'); }, 'btn gray mg-wide mg-offers-link');
    }
    var hurt = A.list(w, w.me).filter(function (p) { return p.inj || p.pain; }); if (hurt.length && w.phase !== 'draft') btn(c, '부상·통증 선수 ' + hurt.length + '명 관리', 'hurt', function () { V.sub.roster = 'hurt'; go('roster'); }, 'btn gray mg-wide');
    if (w.phase === 'post') postCard(R);
    tacticalPanel(R);
    btn(R,'감독모드 설정','manager-settings-home',managerSettingsSheet,'btn gray mg-wide');

  };
  function marketHome(c) {
    var F = T.fa, left = F.days - w.fa.d;
    if (left > 0) {
      btn(c, '외국인 계약 관리', 'foreign-home', function () { V.sub.market='foreign'; go('market'); }, 'btn gold mg-wide');
      para(c, '협상 ' + (w.fa.d + 1) + '일차 (전체 ' + F.days + '일). 날이 갈수록 선수들의 눈높이가 낮아지지만 경쟁 구단이 먼저 데려갈 수 있어요.');
      var mine = Object.keys(w.fa.mine); if (mine.length) para(c, '보낸 제안: ' + mine.map(function (id) { return name(id) + ' ' + w.fa.mine[id].y + '년 연 ' + eok(w.fa.mine[id].s); }).join(', '));
      btn(c, 'FA 시장 보기', 'fa', function () { V.sub.market = 'fa'; go('market'); }, 'btn gold mg-wide');
      btn(c, '하루 넘기기', 'day', function () { act(function () { return faResult(A.marketDay(w)); }); }, 'btn primary mg-main');
      btn(c, '오늘 협상은 코치에게 맡기기', 'cday', function () { act(function () { return faResult(A.coachMarket(w)); }); }, 'btn gray mg-wide');
    } else {
      btn(c, '외국인 계약 관리', 'foreign-home', function () { V.sub.market='foreign'; go('market'); }, 'btn gold mg-wide');
      para(c, '협상 기간이 끝났어요. 남은 미계약 선수는 싼값에 데려올 수 있고, 개막하면 시즌이 시작돼요.');
      btn(c, w.year + ' 시즌 개막', 'open', function () { act(function () { var why = A.openSeason(w); V.stuck = !!why; return why || '시즌이 열렸어요'; }); }, 'btn primary mg-main');
      btn(c, '부족한 자리 코치에게 맡기기', 'fill', function () { act(function () { var n = A.list(w, w.me).length; A.coachMarket(w); V.stuck = false; n = A.list(w, w.me).length - n; return n > 0 ? '선수 ' + n + '명을 채웠어요' : '더 채울 자리가 없어요'; }); }, 'btn ' + (V.stuck ? 'gold' : 'gray') + ' mg-wide');
    }
  }
  function faResult(l) { var a = l.filter(function (x) { return x.c === w.me; }), b = l.filter(function (x) { return x.lost; }), c = l.filter(function (x) { return x.wait; }); return [a.length ? '영입: ' + a.map(function (x) { return x.n; }).join(', ') : '', b.length ? '다른 구단으로 간 선수: ' + b.map(function (x) { return x.n + '(' + cname(x.c) + ')'; }).join(', ') : '', c.length ? '고민 중: ' + c.map(function (x) { return x.n; }).join(', ') : ''].filter(Boolean).join(' · ') || '하루가 지났어요'; }
  function postCard(p) { var c = card(p, '가을야구'); w.post.series.forEach(function (s) { if (s.hi == null || s.lo == null) return; para(c, STAGE[s.k] + ' · ' + cname(w.post.seeds[s.hi]) + ' ' + s.w[0] + ' : ' + s.w[1] + ' ' + cname(w.post.seeds[s.lo]) + (s.k === 'WC' ? ' (상위팀 1승 안고 시작)' : ''), 'mg-line'); }); }
  function draftView(p) {
    var D = w.draft, c = card(p, '신인 지명 ' + (Math.floor(D.at / 10) + 1) + '라운드'); para(c, '예상 잠재력은 스카우트가 본 범위예요. 실제와 다를 수 있어요.');
    btn(c, '남은 지명 코치에게 맡기기', 'dauto', function () { act(function () { A.draftAuto(w); return '신인 지명을 마쳤어요. 스토브리그가 시작돼요.'; }); }, 'btn gray mg-wide');
    A.board(w).slice(0, T.draft.show).forEach(function (x) { var r = box(c, 'div', 'mg-prow'), i = box(r, 'div', 'mg-info'); add(i, el('b', x.p.name)); add(i, el('span', brief(x.p) + ' · 지금 ' + displayOvr(x.p) + ' · 예상 ' + displayRating(x.lo) + '~' + displayRating(x.hi), 'muted small')); btn(r, '지명', 'pickp:' + x.p.id, function () { act(function () { return A.draftPick(w, x.p.id) ? x.p.name + ' 지명' + (w.phase === 'market' ? '. 스토브리그가 시작돼요.' : '') : '이미 지명된 선수예요'; }); }, 'btn mg-small'); });
    if (D.picks.length) para(c, '최근 지명: ' + D.picks.slice(-9).map(function (x) { return cname(x.c) + ' ' + x.n; }).join(', '), 'muted small');
  }

  // ---- 선수단 ----
  function prow(p, x, right, act2, fn, on) {
    var r = btn(p, '', act2 || 'pl:' + x.id, fn || function () { playerSheet(x.id); }, 'mg-prow mg-tap' + (on ? ' on' : '')), i = box(r, 'span', 'mg-info'), st = status(x), t = box(i, 'span', 'mg-name'); add(t, el('b', x.name)); if (x.club === w.me && !right) add(t, el('i', x.lv === 1 ? '1군' : '2군', 'mg-tag' + (x.lv === 1 ? ' on' : '')));
    add(i, el('span', brief(x) + ' · ' + (right || statText(x)), 'muted small')); if (on != null) r.setAttribute('aria-pressed', on ? 'true' : 'false');
    var o = box(r, 'span', 'mg-ovr'), cur=displayOvr(x), score=add(o,el('b',cur));if(typeof window!=='undefined'&&window.SignatureStatProfile)score.style.color=window.SignatureStatProfile.color(cur);
    if(x.club===w.me&&!right&&Number.isFinite(x.pot)){var pr=box(o,'span','small'),val=displayRating(x.pot);add(pr,el('span','잠재 '));var pot=add(pr,el('b',val));pot.style.fontSize='13px';if(typeof window!=='undefined'&&window.SignatureStatProfile)pot.style.color=window.SignatureStatProfile.color(val);}
    add(o, el('span', st[0], 'small ' + st[1])); return r;
  }
  function byOvr(a, b) { return A.ovr(b) - A.ovr(a); }
  // Presentation scale only: engine, selectors, growth, contract and save use raw ratings.
  function displayRating(raw) { return Number.isFinite(raw) ? Math.round(Math.min(99,30+0.7*raw)) : null; }
  function displayOvr(p) { return displayRating(A.ovr(p)); }
  // 선수단 추천 전력도: 포지션을 실제로 소화할 수 있는 야수만 배정한다.
  // 9개의 자리 bitmask를 쓰는 전역 매칭. 자리별 최고 선수를 단순 반복
  // 선택할 때 유틸리티 야수 하나가 여러 자리를 차지하는 문제를 막는다.
  function depthBats(all) {
    var positions = A.P.POS, bats = all.filter(function (p) { return !p.isP; }), N = 1 << positions.length;
    var ready = bats.filter(function(p) { return !p.inj && (p.lv === 1 || !(p.lock > 0)); }).slice().sort(function(a,b){return String(a.id).localeCompare(String(b.id));});
    var eligible = function (p,pos) { return pos === 'DH' || A.P.familiar(p,pos); };
    var score = function(p,pos) { var q=A.S.slotScore(T,p,pos); return (Number.isFinite(q)?q:0) - (p.pain ? 12 : 0); };
    var dp = Array(N); dp[0] = { value:0, count:0, picks:Array(positions.length).fill(null) };
    ready.forEach(function(p) {
      var next=dp.slice();
      for(var mask=0; mask<N; mask++) if(dp[mask]) positions.forEach(function(pos,i) {
        if(mask & (1<<i) || !eligible(p,pos)) return;
        var now=dp[mask], there=mask | (1<<i), gain=score(p,pos)+(p.lv===1?1000:0), value=now.value+gain;
        if(!next[there] || value>next[there].value+1e-7) {
          var picks=now.picks.slice(); picks[i]=p; next[there]={value:value,count:now.count+1,picks:picks};
        }
      });
      dp=next;
    });
    var best=dp.filter(Boolean).sort(function(a,b){return b.count-a.count || b.value-a.value;})[0], assigned={};
    best.picks.forEach(function(p,i){if(p)assigned[p.id]=positions[i];});
    return positions.map(function(pos,i){
      var first=best.picks[i], alternatives=bats.filter(function(p){return eligible(p,pos)&&(!first||p.id!==first.id);});
      // 건강한 1군, 건강한 2군, 통증/부상 등 가용성까지 함께 본다.
      var availability=function(p){return p.inj?3:p.lv===1?0:p.lock>0?2:1;};
      alternatives.sort(function(a,b){return availability(a)-availability(b) || score(b,pos)-score(a,pos) || String(a.id).localeCompare(String(b.id));});
      return { pos:pos, first:first, backs:alternatives.slice(0,2).map(function(p){return {p:p, assigned:assigned[p.id]||''};}), total:alternatives.length+(first?1:0) };
    });
  }
  function depthStaff(all,k) {
    var ps=all.filter(function(p){return p.isP;}), starters=[], setup=[], closer=[], pen=[], farm=[], rot=k.rot||[], su=k.su||[];
    ps.forEach(function(p) {
      if(p.lv!==1) farm.push(p);
      else if(rot.indexOf(p.id)>=0) starters.push(p);
      else if(k.cl===p.id) closer.push(p);
      else if(su.indexOf(p.id)>=0) setup.push(p);
      else pen.push(p);
    });
    starters.sort(function(a,b){return rot.indexOf(a.id)-rot.indexOf(b.id);});
    setup.sort(function(a,b){return su.indexOf(a.id)-su.indexOf(b.id);});
    pen.sort(byOvr); farm.sort(function(a,b){return (b.role==='SP')-(a.role==='SP')||byOvr(a,b);});
    return [['선발 로테이션','SP',starters],['셋업(필승조)','SU',setup],['마무리','CL',closer],['중간계투·대기','RP',pen],['2군 투수진','2G',farm]];
  }
  function rankRow(p, player, pos, action, assigned) {
    var r=btn(p,'',action,function(){playerSheet(player.id);},'mg-depth-player'), st=status(player), l=box(r,'span','mg-depth-ident'), n=box(l,'span','mg-depth-name');
    add(n,el('b',player.name)); add(n,el('i',player.lv===1?'1군':'2군','mg-tag'+(player.lv===1?' on':'')));
    var fit=pos==='DH'?'지명타자':player.pos===pos?'주포지션':'가능 포지션';
    add(l,el('small', fit+(assigned?' · '+POSK[assigned]+' 주전':'')));
    var k=box(r,'span','mg-depth-stat'); var depthScore=displayOvr(player),depthRating=add(k,el('b',depthScore));if(typeof window!=='undefined'&&window.SignatureStatProfile)depthRating.style.color=window.SignatureStatProfile.color(depthScore); add(k,el('small',player.soft&&!player.inj&&!player.pain?'조기 복귀':st[0],st[1]));
    return r;
  }
  function depthField(c,l) {
    var title=box(c,'div','mg-depth-head'); add(title,el('h3','포지션별 베스트 나인')); add(title,el('span',l.filter(function(x){return x.first;}).length+'/9자리','muted small'));
    para(c,'1군 우선 · 포지션 적합도와 현재 컨디션 기준. 비어 있는 자리는 건강한 등록 가능 2군도 추천해요. 실제 타순은 바뀌지 않아요.','muted small');
    var field=box(c,'div','mg-depth-field'); field.setAttribute('aria-label','추천 베스트 나인 야구장');
    var bg=svg(field,'svg',{viewBox:'0 0 360 360','aria-hidden':'true',class:'mg-depth-diamond',preserveAspectRatio:'none'});
    svg(bg,'path',{d:'M180 328 L14 136 Q180 -42 346 136 Z',fill:'#356c55',stroke:'#a8c7b4','stroke-width':2});
    svg(bg,'path',{d:'M180 328 L14 136 Q180 -42 346 136 Z',fill:'none',stroke:'#99c7a2','stroke-opacity':.45,'stroke-width':7});
    svg(bg,'path',{d:'M180 315 L80 218 L180 121 L280 218 Z',fill:'#b79465'});
    svg(bg,'path',{d:'M180 293 L104 218 L180 143 L256 218 Z',fill:'#4b8764'});
    svg(bg,'path',{d:'M180 315 L14 136 M180 315 L346 136 M180 121 L80 218 L180 315 L280 218 Z',stroke:'#e6efd9','stroke-width':2,fill:'none'});
    [[180,315],[80,218],[180,121],[280,218]].forEach(function(q){svg(bg,'rect',{x:q[0]-5,y:q[1]-5,width:10,height:10,fill:'#f4eddc',transform:'rotate(45 '+q[0]+' '+q[1]+')'});});
    svg(bg,'circle',{cx:180,cy:218,r:13,fill:'#b79465'});svg(bg,'rect',{x:175,y:216,width:10,height:3,fill:'#f3ebd9'});
    var coords={LF:[17,14],CF:[50,11],RF:[83,14],SS:[29,35],'2B':[71,35],'3B':[17,57],'1B':[83,57],C:[37,83],DH:[75,83]};
    // DOM 순서도 외야 → 내야 → 포수/DH, 스크린리더에서도 필드와 일치한다.
    Object.keys(coords).forEach(function(pos){
      var x=l.find(function(q){return q.pos===pos;}), p=x.first, at=coords[pos];
      var b=btn(field,'','depth:'+pos,function(){if(p)playerSheet(p.id);},'mg-depth-slot'+(p&&p.lv!==1?' farm':'')+(p&&(p.pain||p.soft)?' caution':'')+(p?'':' vacant'));
      b.style.left=at[0]+'%'; b.style.top=at[1]+'%'; b.disabled=!p;
      b.setAttribute('aria-label',POSK[pos]+' '+(p?p.name+', 종합 '+displayOvr(p)+', '+(p.lv===1?'1군':'2군')+', '+status(p)[0]:'추천 선수 없음'));
      add(b,el('span',pos+' · '+POSK[pos])); add(b,el('b',p?p.name:'공석'));
      add(b,el('small',p?'종합 '+displayOvr(p)+' · '+(p.lv===1?'1군':'2군')+(p.pain?' · 통증':p.soft?' · 복귀':''):'등록 필요'));
    });
    add(c,el('h3','포지션별 뎁스'));
    para(c,'포지션마다 주전과 백업 최대 2명. 여러 자리를 뛸 수 있는 선수는 백업에 중복 표시하고, 다른 자리 주전이면 해당 위치도 알려줘요.','muted small');
    var grid=box(c,'div','mg-depth-grid');
    l.forEach(function(x){
      var section=box(grid,'section','mg-depth-group'), heading=box(section,'div','mg-depth-group-title'); add(heading,el('b',POSK[x.pos]+' ('+x.pos+')')); add(heading,el('small','가능 '+x.total+'명'));
      var first=box(section,'div','mg-depth-first'); add(first,el('span','주전','mg-depth-kind'));
      if(x.first)rankRow(first,x.first,x.pos,'depth-first:'+x.pos);else para(first,'추천 선수 없음','muted small');
      var back=box(section,'div','mg-depth-bench'); add(back,el('span','백업','mg-depth-kind'));
      if(!x.backs.length)para(back,'백업 선수 없음','muted small');
      x.backs.forEach(function(q,i){rankRow(back,q.p,x.pos,'depth-back:'+x.pos+':'+i,q.assigned);});
    });
  }
  // Rotation cards reflect the assigned five slots, never recompute or change the manager's staff.
  // Candidate lists use existing active roles and readiness; all pitcher identities remain accessible.
  function pitchRole(p,k) {
    var i=(k.rot||[]).indexOf(p.id);
    if(p.lv===1 && i>=0)return '선발 '+(i+1);
    if(p.lv===1 && k.cl===p.id)return '마무리';
    if(p.lv===1 && (k.su||[]).indexOf(p.id)>=0)return '필승조 '+((k.su||[]).indexOf(p.id)+1);
    if(p.lv===1)return '중간계투';
    return p.role==='SP'?'2군 선발 후보':'2군 구원 후보';
  }
  function pitchDepthRow(parent,p,k,act) {
    var row=btn(parent,'',act,function(){playerSheet(p.id);},'mg-depth-player'), ident=box(row,'span','mg-depth-ident'), n=box(ident,'span','mg-depth-name'), st=status(p);
    add(n,el('b',p.name));add(n,el('i',p.lv===1?'1군':'2군','mg-tag'+(p.lv===1?' on':'')));
    add(ident,el('small',pitchRole(p,k)+' / 피로 '+Math.round(p.fat||0)+'%'));
    var stat=box(row,'span','mg-depth-stat'),score=displayOvr(p),r=add(stat,el('b',score));
    if(typeof window!=='undefined'&&window.SignatureStatProfile)r.style.color=window.SignatureStatProfile.color(score);
    add(stat,el('small',st[0],st[1]));
    return row;
  }
  function pitcherDepth(c,all,k,next) {
    var groups=depthStaff(all,k),ps=all.filter(function(p){return p.isP;}),by=Object.fromEntries(ps.map(function(p){return [p.id,p];}));
    var rot=(k.rot||[]).slice(0,5).map(function(id){return by[id]||null;});
    while(rot.length<5)rot.push(null);
    var title=box(c,'div','mg-depth-head'); add(title,el('h3','선발 로테이션')); add(title,el('span',rot.filter(Boolean).length+'/5자리','muted small'));
    var board=box(c,'div','mg-pitch-board');board.setAttribute('aria-label','현재 1~5선발 로테이션');
    rot.forEach(function(p,i){
      var ready=p&&p.lv===1&&!p.inj&&!p.pain&&!p.foreignReturnDay&&!(p.fat>=T.fatigue.pit.ready);
      var st=p?status(p):['미지정','muted'], nextUp=!!p&&p.id===next;
      var b=btn(board,'','pit-rot:'+i,function(){if(p)playerSheet(p.id);},'mg-pitch-rotation'+(nextUp?' next':'')+(!ready&&p?' caution':'')+(p?'':' vacant'));
      b.disabled=!p;b.setAttribute('aria-label',(i+1)+'선발 '+(p?p.name+', 종합 '+displayOvr(p)+', '+st[0]+(nextUp?', 다음 선발':''):'미지정'));
      var no=box(b,'span','mg-pitch-num');add(no,el('strong',i+1));add(no,el('small','선발'));
      var id=box(b,'span','mg-pitch-ident');add(id,el('b',p?p.name:'미지정'));add(id,el('small',p?(p.lv===1?'1군':'2군')+' / '+(p.role==='SP'?'선발형':'구원형'):'전술에서 배정'));
      var badge=box(b,'span','mg-pitch-meta'),rating=add(badge,el('b',p?String(displayOvr(p)):'—'));if(p&&typeof window!=='undefined'&&window.SignatureStatProfile)rating.style.color=window.SignatureStatProfile.color(displayOvr(p));
      add(badge,el('small',nextUp?'다음 선발':st[0],(nextUp?'mg-pitch-next':st[1])));
      if(p){var fat=box(id,'span','mg-pitch-fat');add(fat,el('small','피로 '+Math.round(p.fat||0)+'%'));var bar=box(fat,'span','mg-pitch-fat-bar');var fill=box(bar,'i');fill.style.width=Math.min(100,Math.max(0,+p.fat||0))+'%';}
    });
    if(next&&!rot.some(function(p){return p&&p.id===next;})&&by[next])para(c,'다음 경기 임시 선발: '+by[next].name,'warn small');
    var row=box(c,'div','mg-depth-head');add(row,el('h3','보직별 투수 뎁스'));
    add(row,el('span',ps.length+'명','muted small'));
    var overview=box(c,'div','mg-depth-summary'); groups.forEach(function(g){var x=box(overview,'div');add(x,el('b',g[2].length));add(x,el('span',g[1]==='SP'?'선발':g[1]==='SU'?'셋업':g[1]==='CL'?'마무리':g[1]==='RP'?'중간계투':'2군'));});
    var reserves=groups[4][2],depthGroups=groups.slice(0,4).concat([['2군 선발 후보','2G-SP',reserves.filter(function(p){return p.role==='SP';})],['2군 구원 후보','2G-RP',reserves.filter(function(p){return p.role!=='SP';})]]);
    var grid=box(c,'div','mg-depth-grid mg-pitch-depth-grid');
    depthGroups.forEach(function(g){
      var section=box(grid,'section','mg-depth-group mg-pitch-group'), h=box(section,'div','mg-depth-group-title');add(h,el('b',g[0]));add(h,el('small',g[2].length+'명'));
      if(!g[2].length){para(section,'배정된 투수가 없어요.','muted small');return;}
      g[2].forEach(function(p,i){pitchDepthRow(section,p,k,'pit-depth:'+g[1]+':'+i);});
    });
  }
  VIEW.roster = function () {
    var all = A.list(w, w.me), s = V.sub.roster || 'bat', c = card(main, '선수단'), hurt = all.filter(function (p) { return p.inj || p.pain || p.soft; }), n1 = all.filter(function (p) { return p.lv === 1; }).length;
    para(c, '보유 ' + all.length + '/' + T.roster.max + '명 · 1군 ' + n1 + '/' + T.roster.active + '명 · 연봉 ' + eok(A.payroll(w, w.me)) + ' / 예산 ' + eok(w.clubs[w.me].budget));
    toggle(c, 'autor', '1군 등록과 말소를 코치에게 맡기기', w.auto.roster, function (v) { act(function () { w.auto.roster = v; if (v && w.phase === 'season') { A.arrange(w, w.me); A.fixStaff(w, w.me); } }); });
    chips(c, 'ros', [['bat', '야수'], ['pit', '투수'], ['hurt', '부상·통증 ' + hurt.length], ['rookies','신인 ' + all.filter(function(p){return p.draftYear===2027;}).length], ['training', '개별 훈련']], s, function (v) { V.sub.roster = v; });
    if (s === 'training') { trainingRoster(c,all); return; }
    if(s==='rookies'){var rs=all.filter(function(p){return p.draftYear===2027;}).sort(function(a,b){return a.draftPick-b.draftPick;});var r=box(c,'div','mg-list');rs.forEach(function(p){prow(r,p,p.draftRound+'R · 전체 '+p.draftPick+'순위 · '+p.draftSchool+' · '+(p.lv===1?'1군':'2군')+(p.returningPro?' · 복귀 선수':''),'pl:'+p.id,function(){playerSheet(p.id);});});if(!rs.length)para(c,'2027 지명 선수 없음');return;}

    if(s==='pit') {
      var k=w.clubs[w.me],work=box(c,'div','mg-roster-workspace mg-pitch-workspace'),depth=box(work,'div','mg-roster-depth'),allList=box(work,'div','mg-roster-list');
      var next=null;
      if(w.phase==='season'||w.phase==='post'){try{next=A.starter(w,w.me);}catch(e){next=null;}}
      pitcherDepth(depth,all,k,next);
      var pitchers=all.filter(function(p){return p.isP;}).sort(function(a,b){return a.lv-b.lv||byOvr(a,b)||String(a.id).localeCompare(String(b.id));});
      var listTitle=add(allList,el('h3','전체 투수 / '+pitchers.length+'명'));
      var search=add(allList,el('input',null,'mg-select mg-pitch-search'));search.type='search';search.placeholder='선수명 또는 보직';search.setAttribute('aria-label','투수 검색');
      var list=box(allList,'div','mg-list mg-roster-players'),empty=add(allList,el('p','검색 결과가 없습니다.','muted small'));empty.hidden=!!pitchers.length;
      var entries=pitchers.map(function(p){var r=prow(list,p);add(r.querySelector('.mg-name'),el('i',pitchRole(p,k),'mg-tag'));return {p:p,row:r};});
      function filter(){var q=search.value.trim().toLowerCase().replace(/\s/g,''),count=0;entries.forEach(function(v){var hay=(v.p.name+' '+pitchRole(v.p,k)+' '+(v.p.role==='SP'?'선발 SP':'구원 RP')).toLowerCase().replace(/\s/g,'');v.row.hidden=!!q&&hay.indexOf(q)<0;if(!v.row.hidden)count++;});listTitle.textContent=q?'전체 투수 / '+count+'명 (총 '+pitchers.length+'명)':'전체 투수 / '+pitchers.length+'명';empty.hidden=count>0;}
      search.addEventListener('input',filter);
      return;
    }
    var l = s === 'hurt' ? hurt.sort(function (a, b) { return (a.inj ? a.inj.d : 0) - (b.inj ? b.inj.d : 0); }) : all.filter(function (p) { return !p.isP; }).sort(function (a, b) { return a.lv - b.lv || byOvr(a, b); });
    if(s==='bat') {
      var work = box(c,'div','mg-roster-workspace'), depth=box(work,'div','mg-roster-depth'), allList=box(work,'div','mg-roster-list');
      depthField(depth,depthBats(all));
      add(allList,el('h3','전체 야수 · '+l.length+'명'));
      c = allList;
    }
    if (!l.length) para(c, s==='hurt'?'다친 선수가 없어요.':'보유 야수가 없어요.');
    var g = box(c, 'div', 'mg-list mg-roster-players'); l.forEach(function (p) { prow(g, p); });
  };

  // ---- 감독모드 커뮤니티: 공개 경기 기록으로만 선수와 팀을 평가 ----
  var managerNews = globalThis.CareerCore && globalThis.CareerCore.news, communityCache = null;
  function communityNum(n) { return Number.isFinite(+n)?Math.max(0,Math.floor(+n)):0; }
  function communityText(t) {
    return String(t == null?'':t).replace(/[\uFFFD\u0000-\u0008\u000B\u000C\u000E-\u001F\u200B-\u200F\uFEFF]/g,'').replace(/\s*[·・•｜]\s*/g,', ').replace(/→/g,' / ').replace(/[‐‑‒–—―]/g,'-').replace(/ +,/g,',').trim();
  }
  function managerPublicPlayer(p) {
    var b=p.b||{},q=p.q||{},age=Number.isFinite(p.age)?p.age:null,band=age!==null&&age<=23?'young':age!==null&&age>=35?'vet':'prime',
      role=p.isP?(p.role==='SP'?'선발투수':p.role==='RP'?'구원투수':'투수'):(POSK[p.pos]||'야수'), games=communityNum((p.isP?q:b).g),pa=communityNum(b.pa),ab=communityNum(b.ab),outs=communityNum(q.outs),hr=communityNum(b.hr),so=communityNum(q.so),
      has=p.isP?(games>0||outs>0||communityNum(q.pc)>0):pa>0,
      sample=p.isP?outs>=(p.role==='SP'?60:30):pa>=60,
      avg=ab?rate(A.AVG(b)):null,ops=ab?rate(A.OPS(b)):null,era=outs?A.ERA(q).toFixed(2):null,
      line=p.isP?[games+'경기',ip(outs)+'이닝',era===null?'평균자책점 미산정':'평균자책점 '+era,communityNum(q.w)+'승 '+communityNum(q.l)+'패',so+'탈삼진',communityNum(q.hld)+'홀드',communityNum(q.sv)+'세이브'].join(', '):
        [games+'경기',pa+'타석',avg===null?'타율 미산정':'타율 '+avg,hr+'홈런',communityNum(b.rbi)+'타점',ops===null?'OPS 미산정':'OPS '+ops].join(', '),
      form=!has?'none':!sample?'few':p.isP?(+era<=3.2?'good':+era>=5.0?'poor':'mid'):(+ops>=.85?'good':+ops<.62?'poor':'mid');
    return {id:p.id,name:p.name,teamId:p.club,team:club[p.club].name,side:p.isP?'P':'B',age:age,band:band,role:role,lv:p.lv,games:games,has:has,sample:sample,form:form,line:has?line:'아직 올해 1군 경기 기록 없음',measure:p.isP?(ip(outs)+'이닝'):(pa+'타석'),primary:p.isP?(era===null?'평균자책점 미산정':'평균자책점 '+era):(avg===null?'타율 미산정':'타율 '+avg),secondary:p.isP?so+'탈삼진':hr+'홈런'};
  }
  function managerNewsContext() {
    var roster=Object.values(w.players).filter(function(p){return p.club&&club[p.club];}),notices=[];
    // Public contract facts only. Internal medical and tactical details stay in the club inbox.
    (w.mail||[]).forEach(function(x){
      if(x.k!=='fa'||!x.fa)return;
      x.fa.forEach(function(f,i){var p=roster.find(function(q){return q.name===f.n&&q.club===f.c;});if(p)notices.push({id:'fa-'+x.id+'-'+i,category:'move',label:'FA 이적',title:f.n+' FA 계약',body:f.y+'년 계약',priority:155,playerId:p.id,playerName:p.name,teamIds:[f.c],source:'감독모드 FA 계약 기록'});});
    });
    (w.moves||[]).forEach(function(x,i){
      var hit=String(x.t||'').match(/^(외국인 계약|부상 대체 외국인): ([^ ]+) \(.+, ([^,]+), \$/);
      if(!hit||!club[hit[3]])return;
      var p=roster.find(function(q){return q.name===hit[2]&&q.club===hit[3]&&A.isForeign(q);});
      if(p)notices.push({id:'foreign-'+x.y+'-'+i,category:'move',label:p.foreignCategory==='asia'?'아시아쿼터 영입':'외국인 영입',title:p.name+' 계약',body:club[p.club].name,priority:150,playerId:p.id,playerName:p.name,teamIds:[p.club],source:'감독모드 외국인 계약 기록'});
    });
    // The shared feed generator must never receive internal ratings or potential.
    var projection=function(p){return {id:p.id,name:p.name,club:p.club,age:p.age,isP:!!p.isP,role:p.role,pos:p.pos};},facts=Object.create(null);
    roster.forEach(function(p){facts[p.id]=managerPublicPlayer(p);});
    var seasonStats=Object.values(facts).filter(function(p){return p.has;});
    var labels={avg:'타율',hr:'홈런',rbi:'타점',sb:'도루',era:'평균자책점',w:'다승',so:'탈삼진',sv:'세이브'};
    var leaders=Object.keys(labels).map(function(k){var a=A.leaders(w,k,1)[0],p=a&&w.players[a.id];return p&&club[p.club]?{key:k,name:p.name,team:club[p.club].name,label:labels[k],text:k==='avg'?rate(a.v):k==='era'?a.v.toFixed(2):String(a.v),ids:[p.id]}:null;}).filter(Boolean);
    var completed=w.clubs[w.me],count=communityNum(completed.w)+communityNum(completed.l)+communityNum(completed.d),stage=w.phase==='season'?(count?count+'경기 종료':'개막 전'):w.phase==='post'?'가을야구':w.phase==='review'?'정규시즌 종료':A.dateText(w);
    return {state:{player:{name:club[w.me].name,history:[{season:w.year,team:w.me}]},records:[]},seasonNo:w.year,year:w.year,cid:w.seed+'|manager|'+w.me,rng:create,latest:true,teamName:function(id){return club[id]&&club[id].name||'';},clubs:DATA.league.clubs,notices:notices,snapshot:{players:roster.filter(function(p){return p.lv===1;}).map(projection),prospects:roster.filter(function(p){return p.lv!==1;}).map(projection)},leaguePlayers:seasonStats,leaders:{items:leaders},liveTeamRows:A.table(w),follow:function(){return false;},playerFacts:facts,managerStage:w.year+'시즌 '+stage,results:(w.phase==='season'&&count>0||w.phase==='post'||w.phase==='review')?(w.res||[]).slice():[],managerDay:count,postRound:communityNum(w.pn)};
  }
  function managerAgeLine(f,formal) {
    if(f.band==='young')return formal?'아직 '+f.age+'세인 만큼 성적을 단정하기보다 실전 경험과 역할에 맞는 기회를 지켜볼 만하다.':f.age+'살인데 성적부터 재촉할 필요는 없지. 기회 주면서 경험 쌓게 하면 좋겠음';
    if(f.band==='vet')return formal?f.age+'세 베테랑에게는 추가적인 성장보다 체력 관리와 현재 기량의 유지가 관건이다.':f.age+'살이면 성장을 바랄 시기는 아니지. 체력 안배하면서 지금 기량을 유지해주는 게 중요함';
    return formal?'기록의 흐름과 현재 포지션 경쟁을 함께 살펴볼 필요가 있다.':'지금 기록이랑 그 자리 경쟁을 같이 봐야 할듯';
  }
  function managerFormLine(f,formal) {
    if(!f.has)return formal?'아직 올해 1군 성적이 없어 경기력 평가는 유보한다.':'올해 1군 기록 없는데 아직 경기력 판단 못하지';
    if(f.form==='few')return formal?f.measure+'의 기록으로 장기적인 실력을 단정하기는 이르다.':f.measure+'뿐인데 이걸로 시즌 평가하기엔 너무 이르지';
    if(f.band==='young')return formal?(f.form==='good'?'지금까지 좋은 기록을 냈지만 긴 시즌의 기복은 더 지켜봐야 한다.':'성적이 뜻대로 나오지 않더라도 경험 축적과 적응 과정이 중요하다.'):(f.form==='good'?'지금까지 잘하고 있네. 신인급 선수니까 길게 보자':'이 나이면 적응할 시간이 필요하지');
    if(f.band==='vet')return formal?(f.form==='good'?'현재 성적은 고무적이며 출전 간격과 체력 안배가 중요하다.':f.form==='poor'?'최근 기록의 개선 여부와 휴식 또는 역할 조정을 함께 살펴볼 만하다.':'지금 기록을 유지할 수 있도록 출전 시간을 조절할 필요가 있다.'):(f.form==='good'?'이 나이에 지금 성적이면 괜찮네. 너무 무리시키지만 말자':f.form==='poor'?'반등 가능한지 보되 휴식도 필요해 보임':'체력 안배해 주면서 이 정도만 유지해도 좋겠음');
    return formal?(f.form==='good'?'현재 기록은 좋은 편이어서 역할을 유지해 볼 만하다.':f.form==='poor'?'성적이 아쉬운 만큼 반등 여부와 대체 자원 경쟁이 관건이다.':'현재 기록은 남은 경기 추이를 비교할 필요가 있다.'):(f.form==='good'?'지금 페이스 좋네. 이 역할 계속 줘도 되지 않나':f.form==='poor'?'지금 기록은 좀 아쉽긴 함. 반등하는지 보자':'남은 경기까지 기록이 어떻게 바뀌나 봐야지');
  }
  function managerPlayerStory(x,f,talk) {
    var i=parseInt(String(x.id).split('-').pop(),10)||0,formal=x.board==='forum',tag=f.team.split(' ')[0],n=f.name,at=f.lv===1?'1군':'2군',ageTag=f.age===null?'':f.age+'세 ',isNotice=String(x.factKey||x.id).includes('notice-'),leader=x.templateType==='leader';
    // Official notices retain their proven transaction (no simulated quotes).
    // Other player stories are rebuilt from current season results, not ratings.
    if(!isNotice&&!leader){
      if(talk){
        var titles=f.has?(f.form==='few'?[n+' 아직 '+f.measure+' 기록이네',n+' '+f.primary+'인데 표본 좀 더 보자',n+' '+f.secondary+' 기록 어떻게 봄?']:[n+' '+f.primary+'인데 어떻게 봄?',n+' 지금 '+f.secondary+'까지 왔네',f.band==='young'?ageTag+n+' 올해 적응하는 거 어떰':f.band==='vet'?ageTag+n+' 체력 안배 어떻게 하는 게 좋을까':n+' 시즌 성적 보고 기용 생각해봤는데']):[n+' 아직 올해 1군 기록 없네',n+' '+at+' 명단에 있던데',f.band==='young'?ageTag+n+' 기회 좀 줘볼 만할까':f.band==='vet'?ageTag+n+' 지금 역할 어떻게 할까':n+' 시즌 기용 어떻게 봄?'];
        x.title=(x.board==='fan'?tag+') ':'')+titles[i%3]+(formal&&!/[?？]$/.test(titles[i%3])?'':'');
        if(formal){x.title=x.title.replace(/어떻게 봄\?$/,'어떻게 보시나요?').replace(/왔네$/,'기록했네요').replace(/기록이네$/,'기록이네요').replace(/없네$/,'없네요').replace(/적응하는 거 어떰$/,'적응 과정은 어떤가요?');}
        x.body=(f.has?f.line:at+' 등록, '+f.line)+'\n'+managerFormLine(f,formal);
      }else{
        x.title=leader?x.title:n+(f.has?(i%2?', '+f.primary+' 성적표':'의 시즌 '+(f.side==='P'?'투구':'타격')+' 성적'):(i%2?', '+at+' 명단의 '+f.role:n===f.name?'의 현재 등록 상황':'의 현재 등록 상황'));
        x.paras=[n+' 선수는 '+f.team+'의 '+ageTag+f.role+'로 현재 '+at+'에 있다. '+(f.has?'올해 정규시즌 기록은 '+f.line+'이다.':'올해 1군 경기 기록은 아직 없다.'),managerFormLine(f,true),managerAgeLine(f,true)];
      }
      x.section='리그'; x.evidence=(f.has?f.line:at+' 등록, '+f.line);x.source='감독모드 정규시즌 경기 기록 및 등록 명단'; x.templateType=f.has?(f.side==='P'?'statPitch':'statBat'):'registeredPlayer';
    }else if(leader&&f.has){
      if(talk)x.body=communityText(x.body)+'\n'+f.line;
      else x.paras=(x.paras||[]).concat([f.line+'이다.',managerAgeLine(f,true)]);
    }
    if(talk){
      // Keep image-only stickers and existing virtual authors; rewrite all
      // textual replies so age, role, performance and sample size agree.
      var counts=0,role=f.side==='P'?(formal?'선발과 구원은 표본 기준이 달라 이닝을 함께 봐야 합니다.':'투수는 이닝도 같이 봐야지'):(formal?'타석 수와 출루, 장타를 함께 비교할 필요가 있습니다.':'타율만 보지 말고 타석수랑 장타도 보자');
      var list=[managerAgeLine(f,formal),managerFormLine(f,formal),f.has?(formal?f.measure+'에서 '+f.primary+'를 기록했군요.':f.measure+'에 '+f.primary+'였구나'):(formal?'실제 출전 뒤 기록을 확인하겠습니다.':'실제 경기 나오면 기록 보자'),role, f.band==='vet'?(formal?'무리한 연속 출전보다 컨디션을 보고 기용했으면 합니다.':'연속 출전 너무 무리하지 않았으면'):f.band==='young'?(formal?'한두 경기 결과로 기회를 줄일 필요는 없다고 봅니다.':'한두 경기 못했다고 바로 빼지는 말자'):(formal?'기록 변화에 따라 기용을 판단할 만합니다.':'남은 경기에서 어떻게 되는지 보자')];
      x.comments=(x.comments||[]).map(function(c){
        if(c.sticker)return Object.assign({},c,{text:'',replyTo:null,reply:false});
        var ix=(i+counts++)%list.length;
        return Object.assign({},c,{text:list[ix],replyTo:null,reply:false,stance:'analysis',reaction:'topic'});
      }).filter(function(c,j,a){return !!c.sticker||c.text!==managerFormLine(f,formal)&&a.findIndex(function(q){return q.text===c.text;})===j;});
      if(!x.comments.some(function(c){return c.text;}))x.comments.unshift({id:x.id+'-record',author:formal?'야구한팬':'ㅇㅇ',text:managerAgeLine(f,formal),virtual:true});
    }
    return x;
  }
  function managerRecentStories(ctx,talk) {
    return managerNews.matchStories(Object.assign({},ctx,{matchTeam:club[w.me].name,matchResults:ctx.results.map(function(g,i){return {id:ctx.year+'-'+ctx.managerDay+'-'+ctx.postRound+'-'+g.a+'-'+g.h+'-'+i,homeId:g.h,awayId:g.a,home:club[g.h]&&club[g.h].name,away:club[g.a]&&club[g.a].name,hs:g.hs,as:g.as,date:ctx.managerStage};})}),talk);
  }

  function managerCleanStory(x) {
    ['title','body','sub','evidence','source','author','subject','date'].forEach(function(k){if(typeof x[k]==='string')x[k]=communityText(x[k]);});
    if(x.paras)x.paras=x.paras.map(communityText);
    if(x.comments)x.comments.forEach(function(c){c.text=c.sticker?'':communityText(c.text);c.author=communityText(c.author);});
    delete x.searchText; // metadata/search must reflect rewritten public text.
    return x;
  }
  function getManagerFeed(talk) {
    // Cache only identical public season state; updates survive reload, roster moves,
    // same-day changes, and subsequent games without exposing any hidden attribute.
    var k=[w.seed,w.me,w.year,w.day,w.phase,w.pn,w.nid,JSON.stringify(w.moves||[]),JSON.stringify(w.res||[]),JSON.stringify(Object.values(w.clubs).map(function(c){return [c.id,c.w,c.l,c.d,c.rs,c.ra,c.form];})),JSON.stringify(Object.values(w.players).map(function(p){return [p.id,p.name,p.club,p.age,p.lv,p.pos,p.role,p.b,p.q];}))].join('|');
    if(!communityCache||communityCache.key!==k)communityCache={key:k,ctx:managerNewsContext()};
    var tile=talk?'talk':'article';
    if(!communityCache[tile]){
      var ctx=communityCache.ctx,facts=ctx.playerFacts,feed=managerNews.managerFeed(ctx,talk);
      feed=feed.filter(function(x){var f=x.ids&&facts[x.ids[0]],roster=['hitter','pitcher','prospect'].includes(x.templateType);return !roster||!f||!f.has;}).map(function(x){
        var f=x.ids&&facts[x.ids[0]],playerTopic=['hitter','pitcher','prospect','statBat','statPitch','leader'].includes(x.templateType),notice=String(x.factKey||x.id).includes('notice-');
        if(f&&(playerTopic||notice))managerPlayerStory(x,f,talk);if(!notice)x.date=ctx.managerStage;
        return managerCleanStory(x);
      });
      // The existing forum register remains, but current form/standings now
      // precede static roster speculation whenever games have been completed.
      var fresh=feed.filter(function(x){return ['statBat','statPitch','leader','standings'].includes(x.templateType);}),seen=new Set(),top=[];
      if(ctx.managerDay>0){
        var own=fresh.filter(function(x){return x.teamIds&&x.teamIds.includes(w.me);}),others=fresh.filter(function(x){return !x.teamIds||!x.teamIds.includes(w.me);}),mix=[];
        for(var i=0;i<Math.max(own.length,others.length)&&mix.length<100;i++){if(own[i])mix.push(own[i]);if(others[i])mix.push(others[i]);}
        mix.forEach(function(x){var id=(x.ids&&x.ids[0])||x.subject;if(top.length<16&&!seen.has(id)){top.push(x);seen.add(id);}});
      }
      var ids=new Set(top.map(function(x){return x.id;}));
      communityCache[tile]=managerRecentStories(ctx,talk).map(managerCleanStory).concat(top,feed.filter(function(x){return !ids.has(x.id);}));
    }
    return communityCache[tile];
  }
  function managerMail(parent) {
    var n2 = card(parent, '구단 소식'); if (!w.mail.length) para(n2, '아직 소식이 없어요.'); w.mail.slice(0, V.sub.mail ? 40 : 6).forEach(function (x) { var d = box(n2, 'div', 'mg-mail'); add(d, el('b', x.t)); add(d, el('span', x.y + ' ' + x.d, 'muted small')); para(d, x.b); if (x.a && x.b2) para(d, cname(x.a) + ' ↔ ' + cname(x.b2), 'muted small'); if (x.fa) para(d, x.fa.map(function (f) { return f.n + ' → ' + cname(f.c) + ' ' + f.y + '년 연 ' + eok(f.s); }).join(' / '), 'muted small'); if (x.p && w.players[x.p] && w.players[x.p].club === w.me) btn(d, '선수 보기', 'mail:' + x.id, function () { playerSheet(x.p); }, 'mg-link'); });
    if (w.mail.length > 6) btn(n2, V.sub.mail ? '접기' : '소식 더 보기', 'mail', function () { V.sub.mail = !V.sub.mail; render(); }, 'mg-link');
  }
  function showReaction(parent,c) {
    var stickers=page.SignatureReactionStickers;
    if(c.sticker&&stickers&&stickers.has(c.sticker)){var img=add(parent,el('img',null,'mg-comment-sticker'));img.src=stickers.src(c.sticker);img.alt=stickers.describe(c.sticker);img.width=96;img.height=96;img.loading='lazy';}
    else if(c.text)para(parent,c.text,'mg-community-body');
  }
  function openCommunityStory(x,talk) {
    openSheet(x.title,function(d){
      para(d,talk?x.boardName+' / '+x.author+' / '+x.date:x.section+' / '+x.date,'muted small');
      if(talk){para(d,x.body,'mg-community-body');add(d,el('h3','댓글 '+x.comments.length));x.comments.forEach(function(c){var row=box(d,'div','mg-comment'+(c.replyTo?' reply':''));add(row,el('b',c.author,'muted small'));showReaction(row,c);});}
      else (x.paras||[]).forEach(function(t){para(d,t,'mg-community-body');});
      para(d,'게임 기록 기반 가상 콘텐츠','muted small');
    });
  }
  VIEW.community = function () {
    var c=card(main,'커뮤니티'),f=V.sub.community||(V.sub.community={mode:'talk',query:'',board:'all',team:'all',count:20});
    chips(c,'com-mode',[['talk','게시판'],['article','기사'],['mail','구단 소식']],f.mode,function(v){f.mode=v;f.count=20;});
    if(f.mode==='mail'){managerMail(c);return;}
    var opts=[['all','전체 구단']].concat(DATA.league.clubs.map(function(q){return [q.id,q.name];}));
    var toolbar=box(c,'div','mg-row mg-community-filter');
    select(toolbar,'com-team','구단',opts,f.team,function(v){f.team=v;f.count=20;render();});
    if(f.mode==='talk')select(toolbar,'com-board','게시판',[['all','전체 게시판']].concat(Object.keys(managerNews.BOARDS).map(function(k){return [k,managerNews.BOARDS[k]];})),f.board,function(v){f.board=v;f.count=20;render();});
    var sr=box(c,'form','mg-row'),inp=add(sr,el('input',null,'mg-select mg-community-search'));inp.type='search';inp.placeholder='선수, 구단, 검색어';inp.value=f.query;inp.setAttribute('aria-label','커뮤니티 검색');
    var find=btn(sr,'검색','com-search',function(){f.query=inp.value;f.count=20;render();},'btn gray');sr.addEventListener('submit',function(e){e.preventDefault();find.click();});
    var talk=f.mode==='talk',items=managerNews.search(getManagerFeed(talk),f.query).filter(function(x){return (f.team==='all'||x.teamIds.includes(f.team))&&(!talk||f.board==='all'||x.board===f.board);});
    para(c,items.length+'건 / 게임 속 가상 '+(talk?'게시글':'기사'),'muted small');
    items.slice(0,f.count).forEach(function(x){var b=btn(c,'','com-story:'+x.id,function(){openCommunityStory(x,talk);},'mg-community-post');add(b,el('span',talk?x.boardName+' / '+x.author+' / '+x.date:x.section+' / '+x.date,'muted small'));add(b,el('strong',x.title));if(talk){add(b,el('span',x.body,'mg-post-preview'));add(b,el('span','댓글 '+x.comments.length+'   조회 '+x.views,'muted small'));}else if(x.paras&&x.paras[0])add(b,el('span',x.paras[0],'mg-post-preview'));});
    if(!items.length)para(c,'검색 결과가 없습니다.');
    if(items.length>f.count)btn(c,'더 보기','com-more',function(){f.count+=20;render();},'btn gray mg-wide');
  };

  // ---- 전술 ----
  function swapAt(l, i, j) { var t = l[i]; l[i] = l[j]; l[j] = t; }
  function tacticalPanel(parent) {
    if (w.phase === 'draft' || w.phase === 'market') { var x = card(parent, '전술'); para(x, '시즌 개막 후 타순과 투수진을 설정할 수 있어요.'); return; }
    var s = V.sub.tactic || 'line', c = card(parent, '전술'); chips(c, 'tac', [['line', '타순'], ['staff', '투수진']], s, function (v) { V.sub.tactic = v; }); if (s === 'line') lineView(c); else staffView(c);
  }
  VIEW.tactic = function () { tacticalPanel(main); };

  function lineView(c) {
    var k = w.clubs[w.me], line = A.lineFor(w, w.me).map(function (x) { return { id: x.id, pos: x.pos }; });
    toggle(c, 'autol', '타순과 휴식을 매 경기 코치에게 맡기기', w.auto.line, function (v) { act(function () { k.line = line; w.auto.line = v; }); });
    para(c, w.auto.line ? '코치가 수비 포지션과 피로도를 함께 고려해 짠 다음 경기 타순입니다. 직접 수정하면 수동 타순으로 전환됩니다.' : '직접 지정한 타순입니다. 출전할 수 없는 선수의 자리만 코치가 채웁니다.', 'muted small');
    function put(fn) { act(function () { fn(); k.line = line; w.auto.line = false; }); }
    var o = box(c, 'ol', 'mg-order'); line.forEach(function (x, i) {
      var p = w.players[x.id], r = box(o, 'li'), mis = A.P.misfit(T, p, x.pos), st = status(p); add(r, el('span', i + 1, 'mg-no'));
      select(r, 'pos:' + i, (i + 1) + '번 수비 자리', A.P.POS.map(function (q) { return [q, POSK[q] + (q===p.pos?' · 주':verifiedPositions(p).includes(q)?' · 추가':q==='DH'?'':' · 미확인')]; }), x.pos, function (q) { put(function () { var j = line.findIndex(function (y) { return y.pos === q; }); if (j >= 0) line[j].pos = x.pos; x.pos = q; }); });
      var b = btn(r, '', 'who:' + i, function () { pickSheet((i + 1) + '번 ' + POSK[x.pos] + ' 고르기', A.bats(w, w.me).sort(function (a, b) { return A.S.slotScore(T, b, x.pos) - A.S.slotScore(T, a, x.pos); }), function (id) { put(function () { var j = line.findIndex(function (y) { return y.id === id; }); if (j >= 0) line[j].id = x.id; x.id = id; }); }, function (q) { var f = A.P.misfit(T, q, x.pos); return (x.pos==='DH'?'지명타자':q.pos===x.pos?'주포지션':A.P.familiar(q,x.pos)?'등록 포지션':'미확인 포지션') + ' · ' + status(q)[0] + ' · ' + positionText(q,false) + (line.some(function (y) { return y.id === q.id; }) ? ' · 선발 출전' : ''); }); }, 'mg-who'); add(b, el('b', p.name)); add(b, el('span', '종합 ' + displayOvr(p) + ' · ' + (mis > 1 ? (mis > 2.5 ? '낯선 자리' : '서툰 자리') + ' · ' : '') + st[0], 'small ' + (mis > 1 ? 'mid' : st[1])));
      var u = btn(r, '▲', 'up:' + i, function () { put(function () { swapAt(line, i, i - 1); }); }, 'btn mg-arrow'), d = btn(r, '▼', 'dn:' + i, function () { put(function () { swapAt(line, i, i + 1); }); }, 'btn mg-arrow'); u.disabled = i === 0; d.disabled = i === 8; u.setAttribute('aria-label', p.name + ' 타순 올리기'); d.setAttribute('aria-label', p.name + ' 타순 내리기');
    });
    btn(c, '코치 추천으로 채우기', 'reco', function () { act(function () { k.line = A.autoLine(w, w.me); w.auto.line = false; return '코치 추천 타순으로 채웠어요'; }); }, 'btn primary mg-main');
  }
  function staffView(c) {
    var k = w.clubs[w.me]; A.fixStaff(w, w.me); var next = A.starter(w, w.me), arms = A.arms(w, w.me);
    para(c, '선발은 순서대로 나가요. 회복이 덜 된 투수의 차례는 다음 투수가 대신해요.', 'muted small'); add(c, el('h3', '선발 로테이션'));
    function choose(title, cur, put) { pickSheet(title, arms.slice().sort(byOvr), function (id) { act(function () { put(id); A.fixStaff(w, w.me); }); }, function (q) { return k.rot.indexOf(q.id) >= 0 ? '선발 ' + (k.rot.indexOf(q.id) + 1) + '번' : q.id === k.cl ? '마무리' : k.su.indexOf(q.id) >= 0 ? '필승조' : '불펜'; }); }
    function free(id) { k.rot = k.rot.filter(function (x) { return x !== id; }); k.su = k.su.filter(function (x) { return x !== id; }); if (k.cl === id) k.cl = null; }
    var o = box(c, 'ol', 'mg-order'); k.rot.forEach(function (id, i) {
      var p = w.players[id], r = box(o, 'li'), st = status(p); add(r, el('span', i + 1, 'mg-no'));
      var b = btn(r, '', 'rot:' + i, function () { choose('선발 ' + (i + 1) + '번 고르기', id, function (n) { var j = k.rot.indexOf(n); if (j >= 0) swapAt(k.rot, i, j); else { free(n); k.rot[i] = n; } }); }, 'mg-who'); add(b, el('b', p.name)); add(b, el('span', '종합 ' + displayOvr(p) + ' · 피로 ' + Math.round(p.fat) + ' · ' + st[0], 'small ' + st[1]));
      if (next === id) add(r, el('i', '다음 선발', 'mg-tag on')); else btn(r, '다음에 내기', 'next:' + i, function () { act(function () { k.next = id; return p.name + ' 선수를 다음 경기 선발로 정했어요'; }); }, 'btn mg-small gray');
      var u = btn(r, '▲', 'rup:' + i, function () { act(function () { swapAt(k.rot, i, i - 1); }); }, 'btn mg-arrow'); u.disabled = i === 0; u.setAttribute('aria-label', p.name + ' 순서 올리기');
    });
    if (k.rot.indexOf(next) < 0) para(c, '다음 경기는 ' + name(next) + ' 선수가 임시 선발로 나가요.', 'warn');
    add(c, el('h3', '불펜')); [['마무리', k.cl, function (n) { var i = k.rot.indexOf(n), old = k.cl; free(n); if (i >= 0 && old) k.rot.splice(i, 0, old); k.cl = n; }], ['필승조 1', k.su[0], function (n) { var o2 = k.su[1]; free(n); k.su = [n].concat(o2 && o2 !== n ? [o2] : []); }], ['필승조 2', k.su[1], function (n) { var o1 = k.su[0]; free(n); k.su = (o1 && o1 !== n ? [o1] : []).concat([n]); }]].forEach(function (x, i) { var r = box(c, 'div', 'mg-slot'), p = w.players[x[1]]; add(r, el('span', x[0], 'mg-role')); var b = btn(r, '', 'pen:' + i, function () { choose(x[0] + ' 고르기', x[1], x[2]); }, 'mg-who'); add(b, el('b', p ? p.name : '비어 있음')); if (p) add(b, el('span', '종합 ' + displayOvr(p) + ' · ' + status(p)[0], 'small ' + status(p)[1])); });
    para(c, '나머지 불펜: ' + (arms.filter(function (p) { return k.rot.indexOf(p.id) < 0 && p.id !== k.cl && k.su.indexOf(p.id) < 0; }).map(function (p) { return p.name; }).join(', ') || '없음'), 'muted small');
    btn(c, '코치 추천으로 채우기', 'reco', function () { act(function () { A.staff(w, w.me); A.fixStaff(w, w.me); return '코치 추천 투수진으로 채웠어요'; }); }, 'btn primary mg-main');
  }

  // ---- 이적시장 ----
  var GROUPS = [['', '모든 자리'], ['SP', '선발'], ['RP', '불펜'], ['C', '포수'], ['IF', '내야수'], ['OF', '외야수']];
  VIEW.market = function () {
    if (w.phase === 'draft') { para(card(main, '이적시장'), '신인 지명이 끝나면 이적시장이 열려요.'); return; }
    var s = V.sub.market || (w.phase === 'market' ? 'fa' : 'trade'), c = card(main, '이적시장'), info=A.capInfo(w,w.me);
    var capBox=box(c,'div','mg-cap-summary'); add(capBox,el('span','국내 연봉 상위 '+info.count+'/40인','muted small'));add(capBox,el('b',eok(info.total)+' / '+eok(info.budget)));meter(capBox,'상한 사용',info.total,info.budget,'hi').lastChild.textContent=Math.round(info.total/Math.max(1,info.budget)*100)+'%';para(capBox,'여유 '+eok(info.room)+(A.reserved(w)?' · 제안 반영 '+eok(info.projected):'')+' · 보유 '+A.list(w,w.me).length+'/'+T.roster.max+'명','small');btn(capBox,'상한 산정 내역','cap-ledger',function(){capSheet();},'btn gray mg-small');
    chips(c, 'mk', [['fa', w.phase === 'market' && w.fa.d < T.fa.days ? 'FA' : '미계약'], ['foreign','외국인 계약'], ['trade', '트레이드'], ['offer', '제안함 ' + w.offers.length], ['log', '이적 기록']], s, function (v) { V.sub.market = v; }); ({ fa: faView, foreign: foreignView, trade: tradeView, offer: offerView, log: logView })[s](c);
  };
  function usd(v) { return '$'+Math.round(v||0).toLocaleString('en-US'); }
  function marketRefreshSetting(c) {
    toggle(c,'foreign-refresh-limit','이적시장 새로고침 제한 5회',w.foreignRefreshLimit===true,function(v){if(locked||!owner()){lock();return;}act(function(){A.setForeignRefreshLimit(w,v);});showCounts();});
    para(c,'일반 외국인과 아시아쿼터는 각 5회입니다. 다음 스토브리그에 초기화되며, 끄면 횟수 제한 없이 볼 수 있어요. 기존 조회 횟수는 유지합니다.','muted small');
    var counts=para(c,'','muted small');
    function showCounts(){var a=A.foreignRefreshInfo(w,w.me,'ordinary'),b=A.foreignRefreshInfo(w,w.me,'asia');counts.textContent='일반 '+a.used+'회 사용'+(a.limited?' (남은 '+a.remaining+'회)':'')+' / 아시아 '+b.used+'회 사용'+(b.limited?' (남은 '+b.remaining+'회)':'');}
    showCounts();
  }
  function foreignView(c) {
    var q=A.foreignQuota(w,w.me), all=A.list(w,w.me).filter(A.isForeign), can=['market','season'].indexOf(w.phase)>=0;
    add(c,el('h3','외국인 계약 현황'));
    para(c,'일반 '+q.ordinary+'/3명 (투수 '+q.pitchers+' / 타자 '+q.batters+')  |  아시아쿼터 '+q.asia+'/1명');
    meter(c,'일반 계약 총액',q.used,q.cap,'hi').lastChild.textContent=usd(q.used);para(c,'일반 한도 '+usd(q.cap)+' · 아시아 '+usd(q.asiaUSD)+' (별도)','muted small');
    if(w.phase==='season')para(c,'시즌 교체 일반 '+q.ordinaryChanges+'/2회 · 아시아 '+q.asiaChanges+'/1회 · 임시 대체 '+q.temporary+'명','muted small');
    if(!all.length)para(c,'계약 선수가 없어요.');
    all.forEach(function(p){
      var r=box(c,'div','mg-prow'),info=box(r,'div','mg-info'),actions=box(r,'div','mg-chips');
      btn(info,p.name,'foreign-profile:'+p.id,function(){playerSheet(p.id);},'mg-link');
      add(info,el('span',(p.foreignCategory==='asia'?'아시아쿼터':'일반')+' · '+brief(p)+' · '+usd(p.foreignUSD)+(p.foreignTempFor?' / 부상 대체':p.foreignReturnDay?' / 재활':p.yr===0?' / 계약만료':' / 계약완료'),'muted small'));
      if(w.phase==='market'&&!p.foreignTempFor&&p.yr===0)btn(actions,'재계약','renew:'+p.id,function(){foreignContractSheet(p,true);},'btn mg-small gold');
      if(can&&!p.foreignTempFor&&!p.foreignReturnDay)btn(actions,'계약 해지','foreign-cut:'+p.id,function(){openSheet(p.name+' 계약 해지',function(b){para(b,'선수 등록을 해제합니다. 시즌 중 기존 계약 지급액은 일반 외국인 총액에 남아요.');btn(b,'계약 해지 확인','confirm-foreign-cut',function(){closeSheet();act(function(){return A.foreignCut(w,w.me,p.id)||p.name+' 계약 해지';});},'btn danger');});},'btn mg-small gray');
    });
    if(!can)return;
    add(c,el('h3','신규 영입 후보'));
    para(c,'신규 일반 100만 달러, 아시아 20만 달러 한도. 아시아는 해당/직전 연도 아시아 리그 경력. 시즌 중 월 한도 및 교체 횟수를 적용합니다.','muted small');
    if(w.phase==='market')btn(c,'외국인 협상 코치에게 맡기기','foreign-auto',function(){act(function(){var a=A.foreignCoach(w,w.me,globalThis.CareerCore.rng.createRng(w.seed+'|ui-foreign|'+w.year+'|'+w.fa.d));return a.length?'외국인 영입: '+a.join(', '):'외국인 계약을 정리했어요';});},'btn gray mg-wide');
    var kind=V.sub.foreignKind||'ordinary';chips(c,'fk',[['ordinary','일반 외국인'],['asia','아시아쿼터']],kind,function(v){V.sub.foreignKind=v;});
    var g=box(c,'div','mg-list');A.foreignCandidates(w,w.me).filter(function(p){return p.foreignCategory===kind;}).sort(byOvr).forEach(function(p){prow(g,p,p.fullName+' · '+(p.asiaLeague||p.foreignNation)+' · 희망 '+usd(p.foreignUSD),'foreign-sign:'+p.id,function(){foreignContractSheet(p,false);});});
    var refresh=A.foreignRefreshInfo(w,w.me,kind);
    para(c,refresh.limited?'새로고침 '+refresh.used+'회 사용 · 남은 횟수 '+refresh.remaining+'/'+refresh.max:'새로고침 '+refresh.used+'회 사용 · 제한 없음','muted small');
    btn(c,'후보군 다시 보기'+(refresh.limited?' ('+refresh.remaining+'/'+refresh.max+')':''),'foreign-refresh',function(){act(function(){return A.foreignRefresh(w,w.me,kind)||'새 후보군을 확인해요';});},'btn gray mg-wide').disabled=!refresh.allowed;
  }
  function foreignContractSheet(p,renew) {
    openSheet(p.name+(renew?' 재계약':' 신규 계약'),function(b){
      if(p.fullName)para(b,p.fullName+' / '+(p.foreignNation||'')+(p.asiaLeague?' / '+p.asiaLeague:''));
      if(globalThis.ManagerPlayerProfile)globalThis.ManagerPlayerProfile.render(b,{player:p,scoutLevel:scoutLevel(p),teamComparable:!!p.club,team:p.club?A.list(w,p.club):[],current:A.ovr(p),potential:p.pot,ovr:A.ovr,displayRating:displayRating,firstShare:DATA.engine.pitches.firstShare,teamName:p.club&&club[p.club]?club[p.club].name:'가상 영입 후보',doc:doc});else abil(b,p);var val=renew?Math.round(Math.min(p.foreignCategory==='asia'?200000+100000*(p.foreignYears||1):5000000,p.foreignUSD*1.05)/10000)*10000:p.foreignUSD,target='',temp=false;
      if(!renew){
        var own=A.list(w,w.me).filter(function(x){return A.isForeign(x)&&x.foreignCategory===p.foreignCategory&&!x.foreignTempFor&&!x.foreignReturnDay;});
        select(b,'foreign-replace','교체 선수',[['','빈 자리 계약']].concat(own.map(function(x){return [x.id,x.name+' 교체'];})),target,function(v){target=v;refresh();});
        if(w.phase==='season'&&p.foreignCategory==='ordinary')toggle(b,'foreign-temp','6주 이상 부상자 임시 대체',temp,function(v){temp=v;refresh();});
      }
      var field=doc.createElement('input');field.type='number';field.min='10000';field.step='10000';field.value=String(val);field.className='mg-select';field.setAttribute('aria-label','계약 총액 USD');field.setAttribute('data-act','foreign-usd');add(b,field);
      var capLine=para(b,'','muted small'),err=para(b,'','warn');err.setAttribute('role','alert');
      function refresh(){var months=Math.max(1,Math.ceil((T.season.games-w.day)/14)),max=renew?(p.foreignCategory==='asia'?200000+100000*(p.foreignYears||1):5000000):w.phase==='season'?(p.foreignCategory==='asia'?20000:100000)*months:p.foreignCategory==='asia'?200000:1000000;field.max=String(max);capLine.textContent='총액 상한 '+usd(max)+' · 연봉/계약금/이적료/옵션 포함';}
      refresh();
      btn(b,renew?'재계약 확정':'계약 확정','foreign-confirm',function(){var n=Number(field.value),why=renew?A.foreignRenew(w,w.me,p.id,n):A.foreignSign(w,w.me,p.id,n,target||null,temp);if(why){err.textContent=why;return;}closeSheet();act(function(){return p.name+' 계약 완료';});},'btn primary mg-main');
    });
  }
  function logView(c) { var k=w.clubs[w.me];para(c,'시즌 이적 보상·양도금 지출 '+won(k.marketPaid||0)+' / 수입 '+won(k.marketReceived||0)+' / 이적예산 잔액 '+won(A.marketFunds(w,w.me)),'muted small'); if (!w.moves.length) para(c, '아직 이적 기록이 없어요.'); w.moves.forEach(function (x) { para(c, x.y + ' ' + x.d + ' · ' + x.t, 'mg-line'); }); }
  function capSheet(){
    var info=A.capInfo(w,w.me);openSheet('국내 연봉 상한',function(b){
      para(b,'상위 '+info.count+'명 합계 '+won(info.total)+' / 구단 상한 '+won(info.budget));
      para(b,'리그 상한 '+won(info.leagueCap)+' · 전체 국내 연봉 '+won(info.domestic)+' · 방출선수 연봉 부담 '+won(info.dead),'muted small');
      para(b,'외국인·아시아쿼터 및 당해 신인 제외. 제안 반영 합계 '+won(info.projected)+'. 게임 내 연봉 기준.','muted small');
      var rows=info.players.map(function(id){return w.players[id];});
      table(b,['순위','선수','연봉'],rows.map(function(p,i){return [i+1,p.name,won(p.sal)];}));
    });
  }
  function faProtectionSheet(grade){
    var terms=A.faProtection(w,w.me,grade), selected=new Set(terms.selected), max=Math.min(terms.count,terms.eligible.length);
    openSheet(grade+'등급 보호선수 '+terms.count+'인',function(b){
      para(b,'자동 제외: 외국인·당해 신인·당해 FA 및 보상 이적·2차 드래프트 선수','muted small');
      var count=para(b,'','mg-bid'), ls=box(b,'div','mg-list'), err=para(b,'','warn');err.setAttribute('role','alert');
      var inputs=[];terms.eligible.forEach(function(p){var line=box(ls,'label','mg-fa-protect'),ch=doc.createElement('input');ch.type='checkbox';ch.setAttribute('data-act','fa-protect-player:'+p.id);ch.checked=selected.has(p.id);add(line,ch);add(line,el('span',p.name+' · '+p.pos+' · OVR '+displayOvr(p)));inputs.push([p.id,ch]);ch.addEventListener('change',function(){if(ch.checked){if(selected.size>=max){ch.checked=false;err.textContent='기존 보호선수를 먼저 해제하세요.';return;}selected.add(p.id);}else selected.delete(p.id);mark();});});
      var r=box(b,'div','mg-row');btn(r,'코치 추천','fa-protect-auto',function(){selected=new Set(terms.eligible.slice(0,max).map(function(p){return p.id;}));inputs.forEach(function(row){row[1].checked=selected.has(row[0]);});mark();},'btn gray');
      var saveBtn=btn(r,'보호명단 확정','fa-protect-save',function(){var why=A.setFaProtection(w,grade,Array.from(selected));if(why){err.textContent=why;return;}closeSheet();act(function(){return grade+'등급 보호명단을 저장했어요';});},'btn primary');
      function mark(){count.textContent='선택 '+selected.size+' / '+max+'명';saveBtn.disabled=selected.size!==max;err.textContent='';}mark();
    });
  }
  function faCompText(f){if(!f)return '';if(!f.external)return '원소속 구단 재계약 · 보상 없음';return f.count?f.count+'인 보호 · 선수 1명 + '+won(f.withPlayer)+' 또는 현금 '+won(f.cash):'현금 '+won(f.cash)+' · 보상선수 없음';}
  function faView(c) {
    var nego=w.phase==='market'&&w.fa.d<T.fa.days, all=A.pool(w), grade=V.sub.faGrade||'all', cnt=function(g){return all.filter(function(p){return g==='none'?!p.fa:p.fa&&p.faGrade===g;}).length;}, k=w.clubs[w.me];
    var limit=w.fa?.limit||k.faLimit||3;para(c,'타 구단 FA 영입 '+(k.faExternal||0)+'/'+limit+'명 · 보상금 예산 '+won(A.marketFunds(w,w.me)),'mg-fa-quota');
    var rules=box(c,'div','mg-fa-rules');[['A','20인 보호','200% + 선수 / 300%'],['B','25인 보호','100% + 선수 / 200%'],['C','선수 보상 없음','150%']].forEach(function(x){var r=box(rules,'div');add(r,el('b',x[0]+'등급','mg-fa-grade grade-'+x[0]));add(r,el('span',x[1]));add(r,el('small',x[2]));});
    if(w.phase==='market'){var pr=box(c,'div','mg-row');btn(pr,'A등급 보호명단','fa-protect-A',function(){faProtectionSheet('A');},'btn gray mg-small');btn(pr,'B등급 보호명단','fa-protect-B',function(){faProtectionSheet('B');},'btn gray mg-small');}
    chips(c,'fa-grade',[['all','전체 FA '+(cnt('A')+cnt('B')+cnt('C'))],['A','A '+cnt('A')],['B','B '+cnt('B')],['C','C '+cnt('C')],['none','미계약 '+cnt('none')]],grade,function(v){V.sub.faGrade=v;});
    select(c,'fpos','자리 고르기',GROUPS,V.pos,function(v){V.pos=v;render();});
    var l=all.filter(function(p){return (grade==='none'?!p.fa:!!p.fa&&(grade==='all'||p.faGrade===grade))&&(!V.pos||A.groupOf(p)===V.pos);});
    if(!l.length)para(c,'조건에 맞는 선수가 없어요.');
    var g=box(c,'div','mg-list');l.forEach(function(p){
      var my=nego&&w.fa.mine[p.id],r=nego?A.rivals(w,p):{n:0},f=A.faTerms(w,p,w.me);
      var row=prow(g,p,(nego?'희망 ':'연봉 ')+eok(nego?A.market(p):A.signCost(w,p))+(p.from?' · '+cname(p.from):'')+(r.n?' · 경쟁 '+r.n+'팀':'')+(my?' · 제안 중':''),'fa:'+p.id,function(){if(nego)bidSheet(p.id);else playerSheet(p.id);},my?true:null);
      if(f){var badge=el('i',f.grade,'mg-fa-grade grade-'+f.grade);row.querySelector('.mg-name').appendChild(badge);add(row.querySelector('.mg-info'),el('span',faCompText(f),'mg-fa-cost small'));}
    });
    if(nego)btn(c,'하루 넘기기','day',function(){act(function(){return faResult(A.marketDay(w));});},'btn primary mg-main');
  }
  function odds(v) { return v >= 0.75 ? ['받아들일 가능성이 높아요', 'ok'] : v >= 0.45 ? ['반반이에요', 'mid'] : v >= 0.2 ? ['가능성이 낮아요', 'bad'] : ['거의 받아들이지 않을 조건이에요', 'bad']; }
  function bidSheet(id) {
    var p = w.players[id], mk = A.market(p), my = w.fa.mine[id], y = my ? my.y : A.maxYears(p), s = my ? my.s : mk, r = A.rivals(w, p);
    openSheet(p.name + (p.fa?' FA 제안':' 미계약 제안'), function (b) {
      if(globalThis.ManagerPlayerProfile)globalThis.ManagerPlayerProfile.render(b,{player:p,scoutLevel:scoutLevel(p),teamComparable:false,team:[],current:A.ovr(p),potential:p.pot,ovr:A.ovr,displayRating:displayRating,firstShare:DATA.engine.pitches.firstShare,teamName:'FA',doc:doc});else abil(b,p); var fainfo=A.faTerms(w,p,w.me);if(fainfo)para(b,'FA '+fainfo.grade+'등급 · '+fainfo.number+'번째 FA · 직전 연봉 '+won(fainfo.salary)+' / '+faCompText(fainfo),'mg-fa-quota'); para(b, '희망 연봉 ' + won(mk) + ' · 최대 ' + A.maxYears(p) + '년' + (r.n ? ' · 경쟁 ' + r.n + '팀, 연 ' + eok(r.lo) + '~' + eok(r.hi) + ' 정도로 알려짐' : ' · 아직 경쟁 구단 없음'));
      var f = box(b, 'div', 'mg-form'); add(f, el('span', '계약 기간')); var ys = box(f, 'div', 'mg-chips'); for (var i = 1; i <= A.maxYears(p); i++) (function (n) { btn(ys, n + '년', 'by:' + n, function () { y = n; mark(); }, 'btn mg-chip'); })(i);
      var lb = el('label', '연봉'), rg = doc.createElement('input'); rg.type = 'range'; rg.min = Math.max(T.money.min, Math.round(mk * 0.6 / 100) * 100); rg.max = Math.max(T.money.min + 3000, Math.round(mk * 1.6 / 100) * 100); rg.step = 100; rg.value = s; rg.setAttribute('data-act', 'bs'); rg.className = 'mg-range'; lb.appendChild(rg); f.appendChild(lb);
      var st = box(f, 'div', 'mg-row'); [-10000, -1000, 1000, 10000].forEach(function (d) { btn(st, (d > 0 ? '+' : '-') + (Math.abs(d) === 10000 ? '1억' : '1천만'), 'bd:' + d, function () { rg.value = +rg.value + d; mark(); }, 'btn mg-small gray'); });
      var out = add(b, el('p', '', 'mg-bid')), od = add(b, el('p', '')), err = add(b, el('p', '', 'warn')); err.setAttribute('role', 'alert'); rg.addEventListener('input', mark);
      function mark() { s = +rg.value; var why=A.faExternalReason(w,p,w.me), o = why?[why,'bad']:!A.bidFits(w,p,s)?['국내 상위 40인 상한을 초과해요','bad']:odds(A.chance(w, id, y, s)); out.textContent = y + '년, 해마다 ' + won(s) + ' (총 ' + won(s * y) + ') · 상한 반영 증가 '+won(A.bidDelta(w,p,s)); od.textContent = o[0]; od.className = o[1]; [].forEach.call(ys.children, function (q, i) { q.classList.toggle('on', i + 1 === y); q.setAttribute('aria-pressed', i + 1 === y ? 'true' : 'false'); }); } mark();
      btn(b, my ? '제안 고치기' : '제안 보내기', 'bid', function () { var why = A.bid(w, id, y, s); if (why) { err.textContent = why; return; } closeSheet(); act(function () { return p.name + ' 선수에게 제안했어요. 하루를 넘기면 답이 와요.'; }); }, 'btn primary mg-main'); if (my) btn(b, '제안 거두기', 'unbid', function () { closeSheet(); act(function () { A.unbid(w, id); return '제안을 거뒀어요'; }); }, 'btn gray mg-wide');
    });
  }
  function tradeView(c) {
    if (!A.canTrade(w)) { para(c, w.phase === 'season' ? '7월 31일이 지나 올해 트레이드는 끝났어요. 시즌이 끝나면 다시 열려요.' : '지금은 트레이드할 수 없어요.'); return; }
    if (!club[V.tc] || V.tc === w.me) V.tc = A.ids.find(function (x) { return x !== w.me; });
    V.give = V.give.filter(function (id) { return w.players[id] && w.players[id].club === w.me; }); V.get = V.get.filter(function (id) { return w.players[id] && w.players[id].club === V.tc; });
    var f = box(c, 'div', 'mg-row'); select(f, 'tc', '상대 구단', A.ids.filter(function (x) { return x !== w.me; }).map(function (x) { return [x, club[x].name]; }), V.tc, function (v) { V.tc = v; V.get = []; V.reply = null; render(); }); select(f, 'tpos', '자리 고르기', GROUPS, V.pos, function (v) { V.pos = v; render(); });
    var sum = function (l) { return l.reduce(function (s, id) { return s + w.players[id].sal; }, 0); }, d = box(c, 'div', 'mg-deal'); [['주는 선수', V.give], ['받는 선수', V.get]].forEach(function (x) { var q = box(d, 'div'); add(q, el('b', x[0] + ' ' + x[1].length + '/' + T.trade.max)); add(q, el('span', x[1].map(name).join(', ') || '아래에서 고르세요')); add(q, el('span', '연봉 ' + eok(sum(x[1])), 'muted small')); });
    if (V.reply) { var rp = para(c, V.reply.msg, V.reply.ok ? 'ok' : 'warn'); rp.setAttribute('role', 'status'); if (V.reply.add && w.players[V.reply.add] && V.give.length < T.trade.max) btn(c, name(V.reply.add) + ' 추가해서 다시 제안', 'addgive', function () { V.give.push(V.reply.add); send(); }, 'btn gold mg-wide'); }
    var sb = btn(c, '제안 보내기', 'propose', send, 'btn primary mg-main'); sb.disabled = !V.give.length || !V.get.length;
    function send() { var ok = false; act(function () { V.reply = A.propose(w, V.tc, V.give, V.get); ok = V.reply.ok; if (ok) { V.give = []; V.get = []; } }); if (ok) sound('sfxTick'); }
    var cols = box(c, 'div', 'mg-two'); [[w.me, 'give', '우리 선수'], [V.tc, 'get', cname(V.tc) + ' 선수']].forEach(function (x) {
      var b = box(cols, 'div'); add(b, el('h3', x[2])); var g = box(b, 'div', 'mg-list'); A.list(w, x[0]).filter(function (p) { return !A.isForeign(p)&&(!V.pos || A.groupOf(p) === V.pos); }).sort(byOvr).forEach(function (p) { var on = V[x[1]].indexOf(p.id) >= 0; prow(g, p, eok(p.sal) + ' · ' + p.yr + '년', 'tr:' + p.id, function () { var l = V[x[1]], i = l.indexOf(p.id); if (i >= 0) l.splice(i, 1); else if (l.length < T.trade.max) l.push(p.id); else V.msg = '한 번에 ' + T.trade.max + '명까지예요'; V.reply = null; render(); }, on); });
    });
  }
  function offerView(c) {
    if (!w.offers.length) para(c, '들어온 제안이 없어요. 트레이드 기간에는 다른 구단이 먼저 연락하기도 해요.');
    w.offers.forEach(function (x) { var b = box(c, 'div', 'mg-offer'); add(b, el('h3', club[x.c].name + ' (' + (x.until - w.day) + '일 남음)')); [['받는 선수', x.give], ['주는 선수', x.get]].forEach(function (q) { add(b, el('p', q[0], 'muted small')); q[1].forEach(function (id) { prow(b, w.players[id], eok(w.players[id].sal) + ' · ' + w.players[id].yr + '년', 'of:' + x.id + id); }); }); var r = box(b, 'div', 'mg-row'); btn(r, '받아들이기', 'yes:' + x.id, function () { act(function () { return A.answer(w, x.id, true) || '트레이드가 성사됐어요'; }); }, 'btn primary'); btn(r, '거절하기', 'no:' + x.id, function () { act(function () { return A.answer(w, x.id, false) || '제안을 거절했어요'; }); }, 'btn gray'); });
  }

  // ---- 리그 ----
  VIEW.league = function () {
    var s = V.sub.league || 'table', c = card(main, '리그'); chips(c, 'lg', [['table', '순위'], ['lead', '개인 기록'], ['res', '지난 경기'], ['hist', '역대']], s, function (v) { V.sub.league = v; });
    if (s === 'table') { var t = A.table(w); table(c, ['순위', '구단', '승', '패', '무', '승률', '차', '득실', '최근'], t.map(function (r) { return [r.rank, cname(r.id), r.w, r.l, r.d, r.pct.toFixed(3), r.rank === 1 ? '-' : r.gb.toFixed(1), (r.rs - r.ra > 0 ? '+' : '') + (r.rs - r.ra), r.form.slice(-5).map(function (f) { return f === 'W' ? '승' : f === 'L' ? '패' : '무'; }).join('')]; }), function (i) { return t[i].id === w.me; },null,null,t.map(function(x){return x.id;}),1); para(c, '5위까지 가을야구에 나가요.', 'muted small'); }
    else if (s === 'lead') { var g = box(c, 'div', 'mg-leads'); [['avg', '타율', rate], ['hr', '홈런'], ['rbi', '타점'], ['sb', '도루'], ['ops', 'OPS', rate], ['era', '평균자책', function (v) { return v.toFixed(2); }], ['w', '다승'], ['so', '탈삼진'], ['sv', '세이브'], ['hld', '홀드']].forEach(function (k) { var l = A.leaders(w, k[0], 5), b = box(g, 'div'); add(b, el('h3', k[1])); if (!l.length) para(b, '기록 없음'); else table(b, ['', '선수', '구단', '기록'], l.map(function (x, i) { return [i + 1, name(x.id), cname(w.players[x.id].club), k[2] ? k[2](x.v) : x.v]; }), function (i) { return w.players[l[i].id].club === w.me; },null,l.map(function(x){return x.id;}),l.map(function(x){return w.players[x.id].club;}),2); }); }
    else if (s === 'res') { if (!w.res || !w.res.length) para(c, '아직 치른 경기가 없어요.'); (w.res || []).forEach(function (r) { var line=para(c,r.k?STAGE[r.k]+' '+r.n+'차전 ':null,'mg-line'+(r.h===w.me||r.a===w.me?' warn':''));teamLink(line,r.a,cname(r.a));add(line,el('span',' '+r.as+' : '+r.hs+' '));teamLink(line,r.h,cname(r.h));if(r.inn>9)add(line,el('span',' (연장 '+r.inn+'회)')); }); }
    else { if (!w.hist.length) para(c, '첫 시즌을 마치면 기록이 남아요.'); else table(c, ['연도', '구단', '순위', '성적', '결과', '우승'], w.hist.slice().reverse().map(function (h) { var ch = w.champs.find(function (x) { return x.y === h.y; }); return [h.y, cname(h.c), h.rank + '위', rec(h), h.res, ch ? cname(ch.c) : '']; })); }
    if (!V.sub.wipe) btn(c, '처음부터 다시 시작', 'wipe', function () { V.sub.wipe = true; render(); }, 'mg-link'); else { para(c, w.year + '년까지의 진행이 모두 지워져요. 되돌릴 수 없어요.', 'warn'); var r2 = box(c, 'div', 'mg-row'); btn(r2, '지우고 새로 시작', 'wipe2', function () { write(LIVE, null); if (write(SAVE, null)) { w = null; m = null; V = fresh(); render(true); } }, 'btn danger'); btn(r2, '취소', 'wipe3', function () { V.sub.wipe = false; render(); }, 'btn gray'); }
  };

  // ---- 개별 훈련 ----
  function trainStatus(info) { return info.status === 'active' ? '진행 중' : info.status === 'paused' ? '일시 중지' : info.status === 'complete' ? '완료' : '미지정'; }
  function trainingTargetLabel(info) {
    return (info.kind === 'position' ? '포지션 · ' + (POSK[info.target] || info.target || '') : info.kind === 'stat' ? '능력치 · ' + (info.label || info.target || '') : '훈련 미지정');
  }
  function trainingGroupRoster(c,all) {
    var b=card(c,'능력치별 훈련반'),groups=A.trainingGroups(w),key=V.sub.trainingGroup||groups[0].id;
    var g=groups.find(function(x){return x.id===key;})||groups[0];
    select(b,'train-group','훈련반 선택',groups.map(function(x){return [x.id,x.label+' 훈련반 · '+x.members.length+'명'];}),g.id,function(v){V.sub.trainingGroup=v;render();});
    var selected=new Set(g.members),leader=g.leader||'', eligible=all.filter(function(p){return selected.has(p.id)||A.trainingOptions(w,p.id).stats.some(function(x){return x.id===g.id&&x.available;});}).sort(byOvr);
    if(w.phase!=='season'){para(b,'정규시즌에 훈련반을 편성할 수 있어요.','muted small');return;}
    var status=para(b,'','muted small'),row=box(b,'div','mg-row'),leaderBox=box(b,'div','mg-training-group'),list=box(b,'div','mg-list mg-training-members'),msg=para(b,'','warn small');
    function draw(){
      status.textContent='선택 '+selected.size+'명';
      var scroll=list.scrollTop;list.replaceChildren();leaderBox.replaceChildren();
      eligible.forEach(function(p){
        var item=box(list,'label','mg-training-summary'),input=doc.createElement('input');input.type='checkbox';input.checked=selected.has(p.id);input.setAttribute('aria-label',p.name+' 훈련반 편성');input.setAttribute('data-act','train-group-member:'+p.id);add(item,input);
        var label=box(item,'div');add(label,el('b',p.name));var prev=A.trainingInfo(w,p.id).stat;
        para(label,(p.lv===1?'1군':'2군')+' · '+Math.round((C.players.statProfile.legal(p,g.id)?C.players.statProfile.value(p,g.id):p[g.id])*10)/10+(g.id==='velo'?'km/h':'')+(prev&&prev.target!==g.id?' · 현재 '+prev.label:'')+(g.leader===p.id?' · 반장':''),'muted small');
        input.addEventListener('change',function(){if(input.checked)selected.add(p.id);else{selected.delete(p.id);if(leader===p.id)leader='';}draw();});
      });
      list.scrollTop=scroll;add(leaderBox,el('h4','훈련반장'));select(leaderBox,'train-group-leader','훈련반장',[['','미지정']].concat(eligible.filter(function(p){return selected.has(p.id);}).map(function(p){return [p.id,p.name];})),leader,function(v){leader=v;});
      para(leaderBox,'반장만 능력치 성장 확률 +5%p. 기존 시즌·잠재력 상한 유지.','muted small');
    }
    btn(row,'전원 선택','train-group-all',function(){eligible.forEach(function(p){selected.add(p.id);});draw();},'btn gray');
    btn(row,'선택 해제','train-group-clear',function(){selected.clear();leader='';draw();},'btn gray');
    draw();
    var apply=btn(b,'훈련반 적용','train-group-apply',function(){if(m||locked)return;var why=A.setTrainingGroup(w,g.id,Array.from(selected),leader||null);if(why){msg.textContent=why;return;}act(function(){return g.label+' 훈련반 편성 완료';});},'btn primary mg-wide');b.insertBefore(apply,list);
  }
  function trainingRoster(c, all) {
    var work=box(c,'div','mg-training-workspace'), left=box(work,'div'), right=box(work,'div');
    trainingGroupRoster(left,all);
    var p = card(right, '개별 훈련 계획'), active = all.map(function (x) { return { p:x, i:A.trainingInfo(w,x.id) }; });
    var n = active.filter(function (x) { return [x.i.stat,x.i.position].some(function(t){return t&&(t.status==='active'||t.status==='paused');}); }).length;
    var h = box(p, 'div', 'mg-training-overview');
    [['훈련 배정', n + '명'], ['시즌 성장', active.reduce(function (v,x) { return v + (x.i.seasonGain || 0); },0)+'회'], ['포지션 습득', active.reduce(function (v,x) { return v + (x.i.learned || []).length; },0)+'개']].forEach(function (v) { var e=box(h,'div'); add(e,el('span',v[0])); add(e,el('b',v[1])); });
    para(p, '선수를 눌러 능력치와 수비 포지션 훈련을 동시에 지정할 수 있어요. 경기일이 지나야 훈련이 진행되며, 어린 유망주는 출전 기회와 경기 성과로도 성장합니다. 능력치 훈련은 7회마다 성장 여부를 판정합니다.', 'muted small');
    var f=V.sub.training || 'all'; chips(p,'training-filter',[['all','전체'],['assigned','배정'],['bat','야수'],['pit','투수'],['young','유망주']],f,function(v){V.sub.training=v;});
    var g=box(p,'div','mg-list');
    active.filter(function(x){return f==='all'||f==='assigned'&&x.i.kind!=='none'||f==='bat'&&!x.p.isP||f==='pit'&&x.p.isP||f==='young'&&x.p.age<=T.training.passiveAge&&(x.p.pot-A.ovr(x.p))>=T.training.passiveGap;}).sort(function(a,b){return (b.i.kind!=='none')-(a.i.kind!=='none')||a.p.lv-b.p.lv||byOvr(a.p,b.p);}).forEach(function (x) {
      var plans=[x.i.stat,x.i.position].filter(Boolean), line=(x.p.lv===1?'1군':'2군')+' · '+(plans.length?plans.map(function(t){return trainingTargetLabel(t)+(t.leader?' (반장)':'')+' '+trainStatus(t)+(t.reason?'('+t.reason+')':'')+' '+Math.round(t.progress||0)+'% / 누적 '+t.sessions+'회';}).join(' / '):'훈련 미지정')+(x.i.seasonGain?' · 성장 '+x.i.seasonGain+'회':'');
      prow(g,x.p,line,'training:'+x.p.id,function(){trainingSheet(x.p.id);});
    });
    if(!g.children.length)para(g,'해당하는 선수가 없어요.');
  }
  function trainingSheet(id) {
    var p=w.players[id];if(!p||p.club!==w.me)return;
    openSheet(p.name+' · 개별 훈련',function(b){para(b,brief(p)+' · '+(p.lv===1?'1군':'2군'));abil(b,p);trainingPanel(b,p,trainingSheet);btn(b,'선수 상세 기록','train-profile',function(){playerSheet(id);},'btn gray mg-wide');});
  }
  function trainingPanel(b,p,reopen) {
    if (p.club !== w.me) return;
    var i=A.trainingInfo(w,p.id), opts=A.trainingOptions(w,p.id), q=box(b,'section','mg-training-panel'); add(q,el('h3','개별 훈련'));
    [i.stat,i.position].filter(Boolean).forEach(function(t){
      var h=box(q,'div','mg-training-summary');add(h,el('b',trainingTargetLabel(t)+(t.leader?' · 반장':'')));add(h,el('span',trainStatus(t),'mg-tag'+(t.status==='active'?' on':'')));
      meter(q,t.kind==='stat'?'다음 판정':'진척도',Math.round(t.progress||0),100,'hi');if(t.due>0)para(q,'예상 남은 경기일 '+t.due+'일','muted small');para(q,'누적 훈련 '+t.sessions+'회'+(t.kind==='stat'?' · 성장 판정 '+t.cycles+'회':'')+(t.reason?' · '+t.reason+'으로 일시 중지':''),'muted small');
    });
    if(!i.stat&&!i.position)para(q,'개별 훈련 미지정','muted small');
    if(i.seasonGain)para(q,'이번 시즌 성장 '+i.seasonGain+'회','ok');
    if(i.learned&&i.learned.length)para(q,'훈련으로 익힌 포지션: '+i.learned.map(function(x){return POSK[x]||x;}).join(' / '),'ok');
    if(i.last)para(q,i.last,'muted small');
    if (m || !opts.allowed) {para(q,m?'경기 종료 후 훈련을 설정할 수 있어요.':(opts.reason||'현재 훈련을 시작할 수 없어요.'),'muted small');return;}
    var msg=para(q,'','warn small');msg.setAttribute('role','alert');
    function set(kind,target) {
      if(m||locked)return; var why=A.setTraining(w,p.id,kind,target);
      if(why){msg.textContent=why;return;}
      closeSheet();act(function(){return target===null?p.name+' 훈련 해제':p.name+' 개별 훈련 배정';});(reopen||playerSheet)(p.id);
    }
    function group(label,kind,entries,help) {
      if(!Array.isArray(entries)||!entries.length)return; entries=entries.filter(function(x){return x.available!==false;});if(!entries.length){para(q,label+' · 현재 더 올릴 수 있는 능력치가 없어요.','muted small');return;}
      var d=box(q,'div','mg-training-group');add(d,el('h4',label));para(d,help,'muted small');var r=box(d,'div','mg-training-controls');
      var current=i[kind], value=current&&entries.some(function(x){return x.id===current.target;})?current.target:entries[0].id, items=entries.map(function(x){return [x.id,x.label+(kind==='position'&&x.days?' · 약 '+x.days+'일':'')];});
      select(r,'train-target:'+kind,label+' 대상',items,value,function(v){value=v;});btn(r,'지정','train-assign:'+kind,function(){set(kind,value);},'btn primary');
    }
    group('능력치 훈련','stat',opts.stats,'선택한 세부 능력치의 점진적·확률적 성장을 노립니다.');
    if(!p.isP)group('포지션 훈련','position',opts.positions,'목표 수비 자리의 숙련도를 올려 실제 기용 가능한 포지션을 늘립니다. 포수 등 생소한 자리는 더 오래 걸려요.');
    [i.stat,i.position].filter(Boolean).forEach(function(t){btn(q,(t.kind==='stat'?'능력치':'포지션')+' 훈련 해제','train-cancel:'+t.kind,function(){set(t.kind,null);},'btn gray mg-wide');});
  }

  var SCOUT_LEVELS=[['full','완전 공개'],['partial','일부 공개'],['mostly','대부분 비공개'],['hidden','전면 비공개']];
  var SCOUT_HELP={full:'우리 팀과 동일한 정보를 보여 줍니다.',partial:'종합 능력과 주요 능력치 2개, 나머지 능력치와 잠재력은 5폭의 범위로 공개합니다.',mostly:'종합 능력과 10폭의 능력치 범위만 공개하며 잠재력은 가립니다.',hidden:'종합 능력 외에는 색상이 없는 추정 범위 1~3개만 공개합니다.'};
  function scoutLevel(p){return p&&p.club===w.me?'full':SCOUT_HELP[w.scoutLevel]?w.scoutLevel:'full';}
  function managerSettingsSheet(){
    if(!w||locked)return;
    openSheet('감독모드 설정',function(b){
      add(b,el('h3','상대선수 정보 공개 정도'));
      var current=scoutLevel(null),help;
      select(b,'scout-level','상대선수 정보 공개 정도',SCOUT_LEVELS,current,function(v){if(!SCOUT_HELP[v])return;w.scoutLevel=v;save();help.textContent=SCOUT_HELP[v];render();});
      help=para(b,SCOUT_HELP[current]);para(b,'우리 팀 선수의 정보는 항상 완전 공개됩니다.','small muted');
      if(typeof marketRefreshSetting==='function')marketRefreshSetting(b);
    });
  }
  function teamLink(parent,id,label){if(!club[id])return add(parent,el('span',label||''));return btn(parent,label||club[id].name,'team:'+id,function(){teamRosterSheet(id);},'mg-link mg-team-link');}
  function teamRosterSheet(id,state){
    if(!w||!club[id])return;state=state||{q:'',role:'all',level:'all'};
    openSheet(club[id].name+' 선수 명단',function(b){
      var all=A.list(w,id).slice().sort(function(x,y){return x.lv-y.lv||byOvr(x,y)||x.name.localeCompare(y.name,'ko');});
      var input=add(b,el('input',null,'mg-select mg-team-search'));input.type='search';input.placeholder='선수 이름 검색';input.setAttribute('aria-label','선수 이름 검색');input.setAttribute('data-act','team-search');input.value=state.q;
      select(b,'team-role','포지션 구분',[['all','전체 선수'],['bat','야수'],['pit','투수']],state.role,function(v){state.role=v;draw();});
      select(b,'team-level','등록 구분',[['all','전체 명단'],['1','1군'],['2','2군']],state.level,function(v){state.level=v;draw();});
      var count=para(b,''),list=box(b,'div','mg-list');
      function draw(){empty(list);var q=state.q.trim().toLocaleLowerCase('ko'),players=all.filter(function(p){return (!q||(p.name+' '+(p.fullName||'')).toLocaleLowerCase('ko').indexOf(q)>=0)&&(state.role==='all'||(state.role==='pit')===!!p.isP)&&(state.level==='all'||String(p.lv)===state.level);});count.textContent=players.length+' / '+all.length+'명';players.forEach(function(p){prow(list,p,(p.lv===1?'1군':'2군')+' / '+statText(p),'team-player:'+p.id,function(){playerSheet(p.id,function(){teamRosterSheet(id,state);});});});if(!players.length)para(list,'해당 선수가 없어요.');}
      input.addEventListener('input',function(){state.q=input.value;draw();});draw();
    });
  }
  // ---- 선수 상세 ----
  function abil(b,p){C.players.statProfile.ensure(p);if(globalThis.ManagerPlayerProfile){globalThis.ManagerPlayerProfile.render(b,{player:p,scoutLevel:scoutLevel(p),teamComparable:!!p.club,team:p.club?A.list(w,p.club):[],current:A.ovr(p),potential:p.pot,ovr:A.ovr,displayRating:displayRating,teamName:p.club&&club[p.club]?club[p.club].name:'소속 없음',firstShare:DATA.engine.pitches.firstShare,doc:doc});}}
  function playerSheet(id,backToTeam) {
    var p = w.players[id]; if (!p) return; var mine = p.club === w.me, sure = '';
    openSheet(p.name, function (b) {
      if(backToTeam)btn(b,'← 선수 명단','back-team',backToTeam,'mg-link');
      else if(p.club&&club[p.club])teamLink(b,p.club,club[p.club].name+' 선수 명단');
      para(b, (p.club ? club[p.club].name : '소속 없음') + ' · ' + brief(p)); if(p.draftYear===2027)para(b,'2027 '+p.draftRound+'라운드 전체 '+p.draftPick+'순위 · '+cname(p.draftClub)+' 지명 · '+p.draftSchool+(p.returningPro?' · 복귀 선수':'')+' / 능력치는 게임 추정','muted small'); if(!p.isP)para(b,'포지션 및 근거: '+positionText(p,true),'muted small'); if(globalThis.ManagerPlayerProfile)globalThis.ManagerPlayerProfile.render(b,{player:p,scoutLevel:scoutLevel(p),teamComparable:!!p.club,team:p.club?A.list(w,p.club):[],current:A.ovr(p),potential:p.pot,ovr:A.ovr,displayRating:displayRating,firstShare:DATA.engine.pitches.firstShare,teamName:p.club&&club[p.club]?club[p.club].name:'소속 없음',doc:doc});else abil(b,p); var gap = p.pot - A.ovr(p); para(b, (p.club ? '연봉 ' + won(p.sal) + ' · 계약 ' + p.yr + '년 남음' : '시장가 ' + won(A.market(p))) + (scoutLevel(p)==='full'?' · '+(gap >= 12 ? '성장 가능성이 커요' : gap >= 5 ? '더 성장할 수 있어요' : p.age >= 33 ? '기량이 떨어질 나이예요' : '기량이 거의 다 찼어요'):''));
      para(b, '올해: ' + statText(p)); if (!p.inj) meter(b, '피로', p.fat, 100, tired(p)[1] === 'ok' ? '' : 'bad');
      if (p.inj) { para(b, p.inj.n + ' · 회복까지 ' + p.inj.d + '일 (전체 ' + p.inj.m + '일)', 'warn'); }
      if (p.pain) para(b, '통증이 있어요. 뛰게 하면 다칠 확률이 ' + T.injury.painMul + '배예요. ' + p.pain + '일 쉬면 가라앉아요.', 'warn'); if (p.soft) para(b, '일찍 복귀해 몸이 덜 풀렸어요. ' + p.soft + '일 동안 능력이 ' + T.injury.early.loss + ' 낮고 다시 다치기 쉬워요.', 'warn');
      var msg = add(b, el('p', '', 'warn')); msg.setAttribute('role', 'alert'); function tryIt(f, ok) { var why = f(); if (why) { msg.textContent = why; return; } closeSheet(); act(function () { return ok; }); }
      function twice(k, text, f) { if (sure !== k) { sure = k; msg.textContent = text; return; } f(); }
      if (mine && ['season', 'post', 'market'].indexOf(w.phase) >= 0) {
        var r = box(b, 'div', 'mg-row');
        if (w.phase !== 'market') btn(r, p.lv === 1 ? '2군으로 보내기' : '1군으로 올리기', 'lv', function () { var to = p.lv === 1 ? 2 : 1, f = function () { tryIt(function () { return A.level(w, id, to); }, p.name + (to === 1 ? ' 1군 등록' : ' 2군행')); }; if (to === 2 && w.phase === 'season') twice('lv', '2군으로 보내면 ' + T.roster.recall + '일 동안 다시 올릴 수 없어요. 한 번 더 누르면 보내요.', f); else f(); }, 'btn');
        if (p.inj && A.S.canEarly(T, p)) btn(r, '일찍 복귀시키기', 'early', function () { twice('early', '한동안 능력이 떨어지고 다시 다칠 확률이 ' + T.injury.earlyMul + '배예요. 한 번 더 누르면 복귀해요.', function () { tryIt(function () { return A.early(w, id); }, p.name + ' 조기 복귀. 1군으로 올리면 뛸 수 있어요.'); }); }, 'btn gold');
        if (A.canTrade(w) && w.phase !== 'post' && !A.isForeign(p)) btn(r, '트레이드에 넣기', 'tradeit', function () { if (V.give.indexOf(id) < 0) { if (V.give.length >= T.trade.max) V.give.shift(); V.give.push(id); } V.reply = null; V.sub.market = 'trade'; closeSheet(); go('market'); }, 'btn gray');
        if (w.phase !== 'post') btn(r, '방출하기', 'cut', function () { twice('cut', '올해 연봉 ' + won(p.sal) + '은 예산에 그대로 남아요. 한 번 더 누르면 방출해요.', function () { tryIt(function () { return A.release(w, id); }, p.name + ' 방출'); }); }, 'btn danger');
      } else if (!p.club && !A.isForeign(p) && A.canSign(w)) {var f0=A.faTerms(w,p,w.me);if(f0)para(b,'FA '+f0.grade+'등급 · '+faCompText(f0),'mg-fa-quota');btn(b, '연봉 ' + won(A.signCost(w, p)) + '에 데려오기', 'sign', function () { tryIt(function () { return A.sign(w, id); }, p.name + ' 영입. 선수단에서 1군으로 올려 주세요.'); }, 'btn primary mg-main');}
      if (mine) trainingPanel(b,p);
      if (p.hist && p.hist.length) { add(b, el('h3', '지난 시즌')); table(b, p.isP ? ['연도', '구단', '경기', '이닝', '승', '패', '세', '홀', 'ERA', '종합'] : ['연도', '구단', '경기', '타율', '홈런', '타점', '도루', 'OPS', '종합'], p.hist.slice().reverse().map(function (h) { return p.isP ? [h.y, cname(h.c), h.g, ip(h.outs), h.w, h.l, h.sv, h.hld, (h.er * 27 / Math.max(1, h.outs)).toFixed(2), scoutLevel(p)==='full'?h.o:'–'] : [h.y, cname(h.c), h.g, rate(h.avg), h.hr, h.rbi, h.sb, rate(h.ops), scoutLevel(p)==='full'?h.o:'–']; })); }
    });
  }
  function pickSheet(title, list, fn, note) { openSheet(title, function (b) { if (!list.length) para(b, '고를 수 있는 선수가 없어요.'); var g = box(b, 'div', 'mg-list'); list.forEach(function (p) { prow(g, p, note(p), 'ch:' + p.id, function () { closeSheet(); fn(p.id); }); }); }); }
  function openSheet(title, body) {
    closeSheet(); if (Watch.on() && VW.mode === 'full') { Watch.pause(true); over(true); } var back = shell.getRootNode().activeElement; sheet = box(shell, 'div', 'mg-back'); var d = box(sheet, 'div', 'mg-sheet card'); d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', title); var h = box(d, 'div', 'mg-shead'); add(h, el('h2', title)); var x = btn(h, '닫기', 'close', closeSheet, 'btn gray mg-small'); body(d); sheet.back = back; main.inert = true; nav.inert = true;
    sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); }); x.focus({ preventScroll: true });
  }
  function closeSheet() { if (!sheet) return; var b = sheet.back; sheet.remove(); sheet = null; setTimeout(resume, 0); main.inert = false; nav.inert = false; if (b && b.isConnected) b.focus({ preventScroll: true }); }

  // ---- 경기 ----
  var FIELD_XY = { P: [150, 128], C: [150, 178], '1B': [196, 118], '2B': [172, 98], SS: [128, 98], '3B': [104, 118], LF: [74, 62], CF: [150, 40], RF: [226, 62] };
  function svg(p, tag, at, text) { var e = doc.createElementNS('http://www.w3.org/2000/svg', tag); Object.keys(at || {}).forEach(function (k) { e.setAttribute(k, at[k]); }); if (text != null) e.textContent = text; p.appendChild(e); return e; }
  function field(p) {
    var s = svg(p, 'svg', { viewBox: '0 0 300 196', class: 'mg-field', role: 'img' }), on = m.bases, e = V.ev; s.setAttribute('aria-label', '주자 ' + (on.map(function (b, i) { return b ? (i + 1) + '루 ' + name(b.id) : ''; }).filter(Boolean).join(', ') || '없음'));
    svg(s, 'path', { d: 'M150 184 L22 72 Q150 -44 278 72 Z', class: 'g' }); svg(s, 'path', { d: 'M150 176 L92 122 Q150 62 208 122 Z', class: 'd' }); svg(s, 'path', { d: 'M150 164 L108 124 L150 86 L192 124 Z', class: 'g' }); svg(s, 'path', { d: 'M150 176 L22 72 M150 176 L278 72', class: 'l' });
    [[196, 124], [150, 82], [104, 124]].forEach(function (c, i) { svg(s, 'rect', { x: c[0] - 7, y: c[1] - 7, width: 14, height: 14, transform: 'rotate(45 ' + c[0] + ' ' + c[1] + ')', class: on[i] ? 'b on' : 'b' }); if (on[i]) svg(s, 'text', { x: c[0], y: c[1] + (i === 1 ? -13 : 24), class: 't' }, name(on[i].id)); });
    if (e && e.k !== 'sub' && e.type) { var h = A.P.hash(e.id + m.n) - 0.5, q = e.res === 'HR' ? [150 + h * 210, 8 + Math.abs(h) * 60] : FIELD_XY[e.f] || (e.type === 'gb' ? [150 + h * 90, 112] : [150 + h * 150, 62]), b = svg(s, 'path', { d: 'M150 172 Q' + (150 + q[0]) / 2 + ' ' + (e.type === 'gb' ? (172 + q[1]) / 2 : Math.min(150, q[1]) * 0.45) + ' ' + q[0] + ' ' + q[1], class: 'ball' + (/^([123]B|HR)$/.test(e.res) ? ' hit' : ''), pathLength: 1 }); svg(s, 'circle', { cx: q[0], cy: q[1], r: 5, class: 'dot' }); void b; }
  }
  function matchView() {
    var s = mySide(), off = m.half, cols = box(main, 'div', 'mg-cols'), L = box(cols, 'div'), R = box(cols, 'div'), c = card(L), n = Math.max(9, m.inn), head = ['']; for (var i = Math.max(1, n - 11); i <= n; i++) head.push(i); head = head.concat(['점', '안', '실']);
    var t = table(c, head, [0, 1].map(function (q) { var r = [cname(m.t[q].club)]; for (var i = Math.max(1, n - 11); i <= n; i++) r.push(m.runs[q][i - 1] == null ? '' : m.runs[q][i - 1]); return r.concat([m.score[q], m.hits[q], m.err[q]]); }), function (q) { return q === s; }, 'mg-names',null,m.t.map(function(x){return x.club;}),0); t.classList.add('mg-score');
    var st = box(c, 'div', 'mg-count'); add(st, el('b', m.inn + '회' + (m.half ? '말' : '초') + ' ' + (off === s ? '공격' : '수비'))); add(st, el('span', m.outs + '아웃')); add(st, el('b', cname(m.t[0].club) + ' ' + m.score[0] + ' : ' + m.score[1] + ' ' + cname(m.t[1].club)));
    var lx = add(c, el('p', V.ev ? evText(V.ev) : m.n ? '이어서 진행해요' : '경기를 시작해요', 'mg-ev')); lx.setAttribute('role', 'status'); if (V.stop) para(c, V.stop, 'mg-stop').setAttribute('role', 'status'); field(c);
    var d = m.t[1 - off], o = m.t[off], bat = w.players[o.line[o.i % 9].id], pit = w.players[d.p], lim = Math.round(A.S.pitchLimit(T, pit, d.p === d.sp)), pc = d.pc[d.p] || 0, over = pc > lim, u = box(c, 'div', 'mg-duel'), bl = m.b[bat.id] || {}, ql = m.q[pit.id] || {};
    var x1 = box(u, 'div'); add(x1, el('span', '타자 ' + (o.i % 9 + 1) + '번', 'muted small')); btn(x1,bat.name,'profile:'+bat.id,function(){playerSheet(bat.id);},'mg-link'); add(x1, el('span', '종합 ' + displayOvr(bat) + ' · ' + HAND[bat.hand] + '타 · 오늘 ' + (bl.ab || 0) + '타수 ' + (bl.h || 0) + '안타', 'small'));
    var x2 = box(u, 'div'); add(x2, el('span', '투수', 'muted small')); btn(x2,pit.name,'profile:'+pit.id,function(){playerSheet(pit.id);},'mg-link'); add(x2, el('span', '종합 ' + displayOvr(pit) + ' · ' + HAND[pit.hand] + '투 · ' + ip(ql.outs || 0) + '이닝 ' + (ql.er || 0) + '실점', 'small')); if(scoutLevel(pit)!=='full')para(x2,pc+'구','small');else meter(x2, pc + '구', pc, lim * 1.25, over ? 'bad' : pc > lim * 0.8 ? 'mid' : '').lastChild.textContent = over ? '지침' : '한계 ' + lim;
    var pad = card(R); pad.classList.add('mg-pad'); var r;
    if (VW.mode === 'text') btn(pad, '다음 타석', 'pa', function () { stepOne(); }, 'btn primary mg-main');
    else { r = box(pad, 'div', 'mg-row'); btn(r, V.auto ? '일시정지' : '이어 보기', 'auto', function () { play(!V.auto); }, 'btn primary'); btn(r, '다음 타석', 'pa', function () { stepOne(); }, 'btn gray'); btn(r, VW.speed + '배속', 'speed', speedUp, 'btn gray'); }
    r = box(pad, 'div', 'mg-row'); btn(r, '승부처까지', 'mom', untilMoment, 'btn'); btn(r, '이닝 끝까지', 'half', untilHalf, 'btn gray'); btn(r, '끝까지 맡기기', 'end', toEnd, 'btn gray');
    var me = m.t[s], r2 = box(pad, 'div', 'mg-row'); if (off !== s) { btn(r2, '투수 교체', 'tp', function () { ask('tp'); }, 'btn gold'); btn(r2, '고의4구', 'ibb', function () { stepOne('walk'); }, 'btn gray'); btn(r2, '전술 지시판', 'def', function () { ask('def'); }, 'btn gray'); }
    else { btn(r2, '대타', 'ph', function () { benchSheet(s, me.i % 9, '대타'); }, 'btn gold').disabled = !me.bench.length; btn(r2, '대주자', 'pr', function () { runSheet(s); }, 'btn gray').disabled = !m.bases.some(Boolean) || !me.bench.length; btn(r2, '번트', 'bunt', function () { stepOne('bunt'); }, 'btn gray').disabled = m.outs > 1 || !m.bases.some(Boolean); if(m.bases[0]&&!m.bases[1]&&m.bases[2])btn(r2,'1·3루 동시 도루','doubleSteal13',function(){stepOne('doubleSteal13');},'btn gray'); }
    viewPick(card(R, '보기 방식')); var g = card(R, '중계'); m.log.slice(-14).reverse().forEach(function (e) { para(g, e.i + '회' + (e.h ? '말' : '초') + ' · ' + evText(e), 'mg-line' + (e.runs ? ' warn' : '')); }); if (!m.log.length) para(g, '첫 타석을 기다리고 있어요.');
    var h = card(R, '우리 타순'); table(h, ['', '선수', '자리', '타수', '안타', '타점', '피로'], me.line.map(function (x, i) { var b = m.b[x.id] || {}; return [i + 1, name(x.id), POSK[x.pos] + (x.offField ? ' (수비 전)' : ''), b.ab || 0, b.h || 0, b.rbi || 0, Math.round(w.players[x.id].fat)]; }), function (i) { return off === s && i === me.i % 9; });
  }
  function sub(fn) { fn(); V.stop = ''; saveLive(); render(); }
  function penSheet(s) { tacticsSheet(s, 'P'); }
  function benchSheet(s, slot, what) { var t = m.t[s], x = t.line[slot], hint = what === '대타' ? MX.pinch(m, s) : null, l = t.bench.map(function (id) { return w.players[id]; }).sort(function (a, b) { return (b.id === hint) - (a.id === hint) || (what === '대주자' ? MX.runnerSpeed(b) - MX.runnerSpeed(a) : A.S.slotScore(T,b,'DH',true) - A.S.slotScore(T,a,'DH',true)); }); pickSheet(what + ': ' + name(x.id) + ' 자리', l, function (id) { sub(function () { MX.swapBat(m, s, slot, id); }); }, function (p) { var f = A.P.misfit(T, p, x.pos); return (p.id === hint ? '코치 추천 · ' : '') + '주력 ' + Math.round(MX.runnerSpeed(p)) + ' / 다음 수비 ' + POSK[x.pos] + (f > 2.5 ? '(낯선 자리)' : f > 1 ? '(서툰 자리)' : ''); }); }
  function defSheet(s) { tacticsSheet(s, 'C'); }
  function tacticsSheet(s, first) {
    if (!m || m.done || m.half === s || locked || V.scene) return;
    var base = m, startN = m.n, orig = m.t[s], initial = function () { return { pitcher: orig.p, line: orig.line.map(function (x) { return { id: x.id, pos: x.pos }; }) }; }, draft = initial(), selected = first, content, message = '';
    function evidence(p) { return positionText(p,true) || '등록 포지션'; }
    function currentSlot() { return draft.line.findIndex(function (x) { return x.pos === selected; }); }
    function changeCount() { return (draft.pitcher !== orig.p ? 1 : 0) + draft.line.reduce(function (n, x, i) { return n + (x.id !== orig.line[i].id || x.pos !== orig.line[i].pos ? 1 : 0); }, 0); }
    function choose(pos) { selected = pos; message = ''; paint(); }
    function paint() {
      empty(content);
      var head = box(content, 'div', 'mg-tac-status'); add(head, el('b', '일시정지 · ' + m.inn + '회' + (m.half ? '말' : '초') + ' ' + m.outs + '아웃')); add(head, el('span', '예약 ' + changeCount() + '개 · ' + m.score[s] + ' : ' + m.score[1 - s]));
      para(content, '위치 카드를 선택하고 선수를 지정하세요. 투수와 야수 변경을 모아서 적용합니다.', 'muted small');
      var grid = box(content, 'div', 'mg-tac-grid'), diamond = box(grid, 'div', 'mg-tac-field');
      var pitch = svg(diamond, 'svg', { viewBox: '0 0 360 340', 'aria-hidden': 'true', class: 'mg-tac-diamond' });
      svg(pitch, 'path', { d:'M180 310 L8 135 Q180 -30 352 135 Z', fill:'#275e50',stroke:'#b4e1cd','stroke-width':2 });
      svg(pitch, 'path', { d:'M180 294 L103 215 L180 136 L257 215 Z', fill:'#b48961' });
      svg(pitch, 'path', { d:'M180 272 L127 215 L180 158 L233 215 Z', fill:'#3c7862' });
      svg(pitch, 'path', { d:'M180 294 L8 135 M180 294 L352 135',stroke:'#d3f0de','stroke-width':2,fill:'none' });
      [[180,294],[103,215],[180,136],[257,215]].forEach(function(q){svg(pitch,'rect',{x:q[0]-6,y:q[1]-6,width:12,height:12,fill:'#eee6d6',transform:'rotate(45 '+q[0]+' '+q[1]+')'});});
      var coords = {LF:[20,18],CF:[50,9],RF:[80,18],SS:[29,36],'2B':[71,36],'3B':[15,57],'1B':[85,57],P:[50,58],C:[50,83],DH:[87,86]};
      Object.keys(coords).forEach(function (pos) { var i = draft.line.findIndex(function (x) { return x.pos === pos; }), id = pos === 'P' ? draft.pitcher : i >= 0 && draft.line[i].id; if (!id || !w.players[id]) return; var p = w.players[id], at = coords[pos], changed = pos === 'P' ? id !== orig.p : orig.line[i].id !== id || orig.line[i].pos !== pos;
        var b = btn(diamond, '', 'tac-pos:' + pos, function () { choose(pos); }, 'mg-tac-pos' + (selected === pos ? ' selected' : '') + (changed ? ' pending' : '')); b.style.left = at[0] + '%'; b.style.top = at[1] + '%'; b.setAttribute('aria-pressed',selected === pos); b.setAttribute('aria-label',POSK[pos]+' '+p.name+' · '+evidence(p)); add(b,el('span',pos + (changed ? ' · 변경' : ''))); add(b,el('b',p.name)); add(b,el('small',displayOvr(p) + ' · ' + Math.round(p.fat) + '%'));
      });
      var list = box(grid, 'div', 'mg-tac-choices'); add(list, el('h3', POSK[selected] + ' 선택')); var idx = currentSlot();
      if (selected === 'P') {
        var rel = MX.relief(m, s), ids = [orig.p].concat(orig.pen.filter(function(id){return w.players[id] && !w.players[id].inj;}));
        ids.forEach(function (id) { var p = w.players[id], b = btn(list,'','tac-pit:'+id,function(){draft.pitcher=id;message='';paint();},'mg-tac-choice'+(draft.pitcher===id?' selected':'')); b.setAttribute('aria-pressed',draft.pitcher===id); add(b,el('b',p.name)); add(b,el('span',(id===orig.p?'현재 등판':id===rel?'코치 추천':'불펜')+' · 피로 '+Math.round(p.fat)+' · 종합 '+displayOvr(p))); });
      } else if (idx >= 0) {
        add(list,el('p','타순 '+(idx+1)+'번은 유지 · 현재 '+name(draft.line[idx].id),'muted small'));
        var original = orig.line[idx].id, used = new Set(draft.line.map(function(x){return x.id;})), picks = [{ id: original, restore:true }].concat(draft.line.map(function(x,j){return {id:x.id,slot:j};}).filter(function(x){return x.slot!==idx;}), orig.bench.filter(function(id){return !used.has(id)&&w.players[id]&&!w.players[id].inj;}).map(function(id){return {id:id};}));
        picks.sort(function(a,b){return (a.restore?-1:b.restore?1:0)|| A.P.misfit(T,w.players[a.id],selected)-A.P.misfit(T,w.players[b.id],selected);});
        picks.forEach(function(x){var p=w.players[x.id], f=A.P.misfit(T,p,selected), isSwap=Number.isInteger(x.slot), b=btn(list,'','tac-bat:'+x.id+':'+(isSwap?x.slot:'bench'),function(){if(isSwap){var a=draft.line[idx].pos;draft.line[idx].pos=draft.line[x.slot].pos;draft.line[x.slot].pos=a;}else draft.line[idx].id=x.id;message='';paint();},'mg-tac-choice'); add(b,el('b',p.name));add(b,el('span',(x.restore?'원래 타순 선수':isSwap?draft.line[x.slot].pos+' 위치 교환':'벤치 투입')+' · '+(p.pos===selected?'주포지션':selected==='DH'?'지명타자':A.P.familiar(p,selected)?'확인 포지션':'미확인 · 페널티')+' · '+evidence(p)));});
      }
      var check = box(content,'div','mg-tac-review'); add(check,el('h3','예약 변경 사항')); if (!changeCount()) para(check,'아직 예약한 변경이 없어요.','muted'); if (draft.pitcher !== orig.p) para(check,'투수: '+name(orig.p)+' → '+name(draft.pitcher));
      draft.line.forEach(function(x,i){var o=orig.line[i];if(x.id!==o.id||x.pos!==o.pos)para(check,(i+1)+'번 '+name(o.id)+' '+o.pos+' → '+name(x.id)+' '+x.pos);});
      var feedback=para(content,message,'bad small');feedback.setAttribute('role','status');var foot=box(content,'div','mg-row mg-tac-actions');btn(foot,'초기화','tac-reset',function(){draft=initial();message='';paint();},'btn gray');btn(foot,'취소','tac-cancel',closeSheet,'btn gray');var apply=btn(foot,'변경 적용 ('+changeCount()+')','tac-apply',function(){
        if (locked||m!==base||m.n!==startN||m.done||m.half===s||!owner()) { message='경기 상황이 바뀌었거나 다른 창이 열렸어요. 전술판을 다시 열어 주세요.';paint();return; }
        var r=MX.applyPlan(m,s,draft);if(!r.ok){message=r.error;paint();return;} V.stop='';note='전술 변경을 적용했어요';saveLive();closeSheet();render();hud();
      },'btn primary');apply.disabled=!changeCount();
    }
    openSheet('전술 지시판',function(d){d.classList.add('mg-tactics');content=box(d,'div','mg-tac-content');paint();});
  }
  function resultView() {
    var r = V.result, g = r.m, s = g.t[0].club === w.me ? 0 : 1, d = g.score[s] - g.score[1 - s], cols = box(main, 'div', 'mg-cols'), L = box(cols, 'div'), R = box(cols, 'div'), c = card(L); add(c, el('h1', d > 0 ? '승리' : d < 0 ? '패배' : '무승부', d > 0 ? 'ok' : d < 0 ? 'bad' : ''));
    var resultLine=add(c,el('p',null,'mg-final'));teamLink(resultLine,g.t[0].club,cname(g.t[0].club));add(resultLine,el('span',' '+g.score[0]+' : '+g.score[1]+' '));teamLink(resultLine,g.t[1].club,cname(g.t[1].club));if(g.inn>9)add(resultLine,el('span',' (연장 '+g.inn+'회)')); var q = g.dec || {}; if (!q.tie) para(c, '승 ' + name(q.w) + ' · 패 ' + name(q.l) + (q.sv ? ' · 세 ' + name(q.sv) : ''));
    if (r.hurt.length) para(c, '부상: ' + r.hurt.filter(function (id) { return w.players[id]; }).map(function (id) { return name(id) + '(' + cname(w.players[id].club) + ')'; }).join(', '), 'warn'); btn(c, '계속', 'next', function () { V.result = null; V.ev = null; V.tab = 'home'; render(true); }, 'btn primary mg-main');
    var a = g.t[s], b = card(R, '우리 타자'); table(b, ['선수', '타수', '안타', '홈런', '타점', '볼넷', '삼진'], a.line.map(function (x) { return x.id; }).concat(a.out.map(function (x) { return x[0]; })).map(function (id) { var l = g.b[id] || {}; return [name(id), l.ab || 0, l.h || 0, l.hr || 0, l.rbi || 0, l.bb || 0, l.so || 0]; }), null, 'mg-names');
    var p = card(R, '우리 투수'); table(p, ['선수', '이닝', '투구', '안타', '실점', '삼진', '볼넷'], a.arms.map(function (x) { var l = g.q[x.id] || {}; return [name(x.id), ip(l.outs || 0), a.pc[x.id] || 0, l.h || 0, l.er || 0, l.so || 0, l.bb || 0]; }), null, 'mg-names');
  }
  function reviewView() {
    var r = w.review, cols = box(main, 'div', 'mg-cols'), L = box(cols, 'div'), R = box(cols, 'div'), c = card(L, w.year + ' 시즌 결산'); add(c, el('h1', r.res)); para(c, club[w.me].name + ' 정규시즌 ' + r.rank + '위 · ' + rec(w.clubs[w.me]) + ' · 목표 ' + r.goal + '위 이상'); para(c, '우승: ' + club[r.champ].name); meter(c, '구단 신뢰', r.trust, 100, r.trust < 25 ? 'bad' : ''); para(c, '시즌 전 ' + r.was + '에서 ' + r.trust + (r.trust <= T.board.fire ? '이 됐어요. 구단이 감독을 바꾸기로 했어요.' : '이 됐어요.'));
    btn(c, r.trust <= T.board.fire ? '결과 받아들이기' : '다음 시즌 준비하기', 'close', function () { act(function () { A.closeYear(w); V.tab = 'home'; V.sub = {}; }); host.scrollTop = 0; }, 'btn primary mg-main');
    var t = card(R, '개인 타이틀'); table(t, ['부문', '선수', '구단', '기록'], r.titles.map(function (x) { return [x.t, x.n, cname(x.c), x.k === 'avg' ? rate(x.v) : x.k === 'era' ? x.v.toFixed(2) : x.v]; }), function (i) { return r.titles[i].c === w.me; },null,r.titles.map(function(x){var p=A.list(w,x.c).find(function(p){return p.name===x.n;});return p&&p.id;}),r.titles.map(function(x){return x.c;}),2);
    var g = card(R, '우리 선수 성적'); r.mine.map(function (id) { return w.players[id]; }).filter(Boolean).sort(byOvr).forEach(function (p) { prow(g, p); });
  }
  function firedView() { var c = card(main, '감독 해임'); para(c, '구단 신뢰가 0이 됐어요. 새 감독을 찾는 구단이 있어요. 지금까지의 리그는 그대로 이어져요.'); A.jobs(w).forEach(function (id) { btn(c, club[id].name + ' 맡기', 'job:' + id, function () { act(function () { A.takeJob(w, id); V.tab = 'home'; return club[id].name + ' 감독이 됐어요'; }); }, 'btn primary mg-wide'); }); }

  // ---- 열고 닫기 ----
  function build() {
    host = doc.createElement('div'); host.id = 'managerHost'; host.setAttribute('style', 'position:fixed;left:0;top:0;right:0;bottom:var(--sn-android-nav-bottom, 0px);z-index:9500;overflow-y:auto;-webkit-overflow-scrolling:touch');
    var sr = host.attachShadow({ mode: 'open' }), st = doc.createElement('style'); st.textContent = CSS + "\n/* Existing manager layout, with more legible club/trust/budget information. */\n.mg-choose-club .mg-grid{gap:10px}\n.mg-choose-club .mg-club{min-height:100px;justify-content:center;padding:12px 10px;line-height:1.3;box-sizing:border-box}\n.mg-choose-club .mg-club b{font-size:clamp(15px,4vw,19px);line-height:1.2;margin-bottom:5px;word-break:keep-all}\n.mg-choose-club .mg-club span{font-size:12px;opacity:1;text-align:left;line-height:1.35}\n.mg-choose-club .mg-club:focus-visible{outline:2px solid var(--k-title);outline-offset:2px}\n.mg-choose-club .mg-club:active{transform:translateY(1px)}\n.mg-shell .mg-stats b{font-variant-numeric:tabular-nums;font-weight:700}\n.mg-shell .mg-next b{font-weight:700}\n.mg-shell [data-view=\"home\"] .mg-row .btn{min-height:44px;word-break:keep-all}\n@media(max-width:359px){.mg-choose-club .mg-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.mg-choose-club .mg-club{padding:9px 6px}.mg-choose-club .mg-club span{font-size:11px}}\n" + "\n/* First proposal palette, existing career/manager screens and functions. */\n:host(:not([data-theme=excel])) .career-shell{background:#081719;color:#fff5d7}\n:host(:not([data-theme=excel])) .career-bar{background:#081719!important;border:0!important;color:#fff5d7;padding-top:13px;padding-bottom:13px}\n:host(:not([data-theme=excel])) .career-bar .btn{border:0!important;box-shadow:none!important;background:none!important;color:#c0cec5!important}\n:host(:not([data-theme=excel])) .career-app:is([data-view=start],[data-view=make],[data-view=type],.mg-choose-club){background:linear-gradient(180deg,#081719de,#081719f5 65%),var(--n9-first-portrait,none) center top/100% auto no-repeat #081719;color:#fff5d7}\n:host(:not([data-theme=excel])) .career-app:is([data-view=start],[data-view=make],[data-view=type],.mg-choose-club) h1{font-weight:900!important;font-size:clamp(27px,6vw,40px)!important;color:#fff5d7!important;letter-spacing:-.04em;text-align:left}\n:host(:not([data-theme=excel])) .career-app:is([data-view=start],[data-view=make],[data-view=type],.mg-choose-club) h2{color:#f6cf68!important;font-weight:700!important}\n:host(:not([data-theme=excel])) .career-app:is([data-view=start],[data-view=make],[data-view=type],.mg-choose-club) .muted{color:#b7c9c0!important}\n:host(:not([data-theme=excel])) .career-app[data-view=start] .row:has([data-act^=role-]){display:flex!important;flex-direction:column}\n:host(:not([data-theme=excel])) .career-app[data-view=start] [data-act^=role-]{width:100%;text-align:left;background:none!important;border:0!important;border-radius:0!important;box-shadow:none!important;color:#fff5d7!important;font-weight:800;font-size:26px!important;padding:14px 8px!important;min-height:56px}\n:host(:not([data-theme=excel])) .career-app[data-view=start] [data-act^=role-]:hover{color:#f6cf68!important}\n:host(:not([data-theme=excel])) .career-app[data-view=make] .career-setup-choice{background:#18312e!important;color:#fff5d7!important;border:0!important;border-radius:0!important;box-shadow:none!important}\n:host(:not([data-theme=excel])) .career-app[data-view=make] .career-setup-choice[aria-pressed=true]{background:#e9c46a!important;color:#17202a!important}\n:host(:not([data-theme=excel])) .career-app[data-view=make] .career-setup-value{background:#18312e!important;color:#fff5d7!important;border:0!important;border-radius:0!important}\n:host(:not([data-theme=excel])) .career-app:is([data-view=start],[data-view=make]) input:not([type=checkbox]){background:#18312e!important;color:#fff5d7!important;border:0!important;border-radius:0!important}\n:host(:not([data-theme=excel])) .career-app[data-view=make] .head{background:#18312e99;padding:15px 0}\n:host(:not([data-theme=excel])) .mg-choose-club>.card{background:none!important;border:0!important;box-shadow:none!important;padding:5px 0 12px!important}\n:host(:not([data-theme=excel])) .mg-choose-club .mg-club{background:#19352fa0!important;border:0!important;border-left:4px solid var(--n9-team,#456558)!important;border-radius:0!important;color:#fff5d7!important;box-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-choose-club .mg-club b{font-size:18px!important;font-weight:800}\n:host(:not([data-theme=excel])) .mg-choose-club .mg-club span{color:#b7c9c0;font-size:12px}\n:host(:not([data-theme=excel])) .career-app[data-view=home]{background:#0b201e}\n:host(:not([data-theme=excel])) .career-app[data-view=home] .card{background:#142b28!important;border-color:#2e4640!important;box-shadow:none!important}\n:host(:not([data-theme=excel])) .career-app[data-view=home] .btn{box-shadow:none!important;border-radius:2px!important}\n:host(:not([data-theme=excel])) .career-app[data-view=home] .btn.gold{background:#f6cf68!important;color:#10201c!important;text-shadow:none!important}\n:host(:not([data-theme=excel])) .career-bottom-nav{background:#081719!important}\n:host(:not([data-theme=excel])) .career-bottom-tab.on{color:#f6cf68!important}\n" + "/* Signature Nine first proposal · management and league pages only. The live match and Excel theme keep their own presentation. */\n:host(:not([data-theme=excel])) .mg-first-menu{\n --k-bg:#081719;--k-fg:#fff5d7;--k-app:#0a1b1b;--k-title:#f6cf68;--k-muted:#bacbc3;--k-panel:#132927;--k-tbl:#102522;--k-line:#29423c;--k-th:#adbfba;--k-hi:#f6cf68;--k-accent:#f6cf68;--k-input:#18312e;--k-bar:#081719;--k-pick:#f6cf6815;--k-stroke:transparent;--k-same:#b8c7c0;\n background:#081719!important;color:#fff5d7;font-family:'Noto Sans KR',system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif!important;\n}\n:host(:not([data-theme=excel])) .mg-first-menu .career-bar{min-height:64px;background:#081719!important;border:0!important;box-shadow:none!important;padding:12px 20px;gap:10px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-bar .btn{font-size:13px!important;color:var(--k-muted)!important;border:0!important;background:none!important;box-shadow:none!important;text-shadow:none!important;padding:6px 0!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-bar b{font-size:22px!important;font-weight:850!important;color:#fff5d7!important;letter-spacing:-.06em!important;text-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-bar-context{font-size:12px;color:var(--k-muted)}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app{background:linear-gradient(180deg,#081719dc 0px,#081719e6 180px,#081719 385px),var(--n9-first-portrait,none) center top /100% auto no-repeat #081719!important;padding:18px 22px calc(28px + env(safe-area-inset-bottom,0px));color:var(--k-fg)}\n:host(:not([data-theme=excel])) .mg-first-menu.mg-with-nav .career-app{padding-bottom:82px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .card,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-group{--k-fg:#fff5d7;--k-muted:#bacbc3;--k-title:#f6cf68;--k-hi:#f6cf68;--k-stroke:transparent;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;color:var(--k-fg)!important;padding:12px 0 18px!important;margin:0 0 16px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .card+.card{border-top:1px solid #bacbc32b!important;padding-top:20px!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app h1{align-self:start;font-size:clamp(27px,6vw,39px)!important;color:#fff5d7!important;font-weight:850!important;line-height:1.12;letter-spacing:-.055em;text-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app h2{font-size:clamp(22px,5.5vw,30px)!important;font-weight:850!important;line-height:1.25;color:#fff5d7!important;letter-spacing:-.045em;margin:0 0 16px;text-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app h3,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app h4{font-size:16px!important;line-height:1.4;font-weight:750!important;color:#f6cf68!important;margin:18px 0 8px;letter-spacing:-.025em;text-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .muted{color:var(--k-muted)!important;line-height:1.55}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .warn{color:#f6cf68!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .ok{color:#99d4ab!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mid{color:#f6cf68!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .bad{color:#ff9183!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn,\n:host(:not([data-theme=excel])) .mg-first-menu .mg-with-nav .btn{border:0!important;border-radius:0!important;box-shadow:none!important;text-shadow:none!important;-webkit-text-stroke:0!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn{background:transparent!important;color:var(--k-fg)!important;font-weight:650!important;padding:9px 6px;min-height:44px;text-align:left;font-size:14px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn.gold,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn.primary{color:#f6cf68!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn.gray,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn.ghost{color:var(--k-muted)!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn.danger{color:#ff9183!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .btn:disabled{opacity:.45;filter:none}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app :is(.btn,.mg-tap,.mg-community-post,.mg-link):not(:disabled):hover{color:#f6cf68!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app :is(.btn,.mg-tap,.mg-community-post,.mg-link):focus-visible,:host(:not([data-theme=excel])) .mg-first-menu .mg-nav button:focus-visible{outline:2px solid #f6cf68!important;outline-offset:2px!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-main{font-size:clamp(20px,5.5vw,28px)!important;letter-spacing:-.04em;font-weight:850!important;position:relative;padding:6px 27px 6px 0!important;text-align:right;margin:16px 0!important;min-height:56px!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-main:after{content:'→';position:absolute;right:0;top:50%;transform:translateY(-50%);font-size:.82em}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-wide:not(.mg-main){border-bottom:1px solid #bacbc32b!important;padding:8px 22px 8px 0!important;margin:5px 0 9px!important;position:relative}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-wide:not(.mg-main):after{content:'→';position:absolute;right:2px;top:50%;transform:translateY(-50%);color:inherit}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-row{gap:4px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-row .btn:not(.mg-main){text-align:center}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-chips{gap:0 18px;border-bottom:1px solid #bacbc329; margin:14px 0 18px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-chip{opacity:1!important;color:var(--k-muted)!important;text-align:center;min-height:46px;padding:7px 0!important;outline:0!important;white-space:nowrap!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-chip[aria-pressed=true]{color:#f6cf68!important;font-weight:850!important;position:relative}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-chip[aria-pressed=true]:after{content:'';position:absolute;bottom:3px;width:15px;height:2px;background:#f6cf68;left:calc(50% - 7.5px)}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-chip:focus-visible{outline:2px solid #f6cf68!important;outline-offset:2px!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-select{border:0!important;border-radius:0!important;background:#18312eaa!important;color:#fff5d7!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-select option{background:#18312e;color:#fff5d7}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-toggle input,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app input[type=checkbox],\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-range{accent-color:#f6cf68}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats{gap:5px 18px;margin:19px 0 24px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats div{border-top:1px solid #bacbc335;padding-top:10px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats b{font-size:22px;font-weight:750;font-variant-numeric:tabular-nums;color:#fff5d7}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats b.bad{color:#ff9183!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-rank b{font-size:30px;font-weight:800;color:#f6cf68}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-next{margin-top:18px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-next b{font-size:19px;font-weight:800}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-prow{border-top-color:#bacbc32b;padding:10px 2px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-prow .mg-name b{font-weight:700}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-prow[aria-pressed=true]{color:#f6cf68!important;background:#f6cf680c!important;box-shadow:inset 3px 0 #f6cf68!important;padding-left:10px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-tag{background:transparent;border:0;border-radius:0;color:var(--k-muted);padding:1px 2px;font-weight:600}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-tag.on{color:#f6cf68}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-ovr b{font-weight:750;font-variant-numeric:tabular-nums}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-field{border:0;border-radius:0;background:radial-gradient(ellipse at 50% 30%,#2c5b46,#16382c 73%)}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-slot{box-shadow:none;border-radius:0;border:0;border-bottom:2px solid #658470;background:#0c2723d9;color:#fff5d7}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-slot.farm{border-bottom:2px dashed #c7bb7a}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-slot.caution{border-bottom-color:#f6cf68}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-group{margin-bottom:0!important;padding:5px 0 12px!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-depth-summary>div,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-training-overview>div,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-fa-rules>div,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-cap-summary,\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-deal div{border:0;border-radius:0;background:transparent;border-top:1px solid #bacbc333;padding-top:10px}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-fa-quota{border-radius:0;background:#17312a;color:#fff5d7}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-training-summary{border-radius:0;background:#17312a}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-community-post{padding:15px 0;gap:5px;border-bottom:1px solid #bacbc332}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-community-post strong{font-size:16px;font-weight:750;color:#fff5d7}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-post-preview{color:var(--k-muted);opacity:1}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .scroll table{background:#08171966!important;color:#fff5d7!important;border:0!important;border-radius:0!important;box-shadow:none!important;font-variant-numeric:tabular-nums}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .scroll th{background:#18312e!important;color:#bacbc3!important;font-weight:650!important;border:0!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .scroll tr td{background:transparent!important;color:#fff5d7!important;border-color:#bacbc31f}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .scroll tr.me td{color:#f6cf68!important;font-weight:800!important;background:#f6cf6812!important}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-training-members label{border-bottom:1px solid #bacbc31c}\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-msg{border:0;border-radius:0;background:#f6cf6812;color:#f6cf68}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-nav{background:#081719!important;border-color:#bacbc32b!important;padding-top:2px;gap:0}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-nav .career-bottom-tab{background:none!important;box-shadow:none!important;border:0!important;border-radius:0!important;color:#bacbc3!important;font-size:clamp(11px,3.2vw,14px)!important;font-weight:650;position:relative}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-nav .career-bottom-tab.on{color:#f6cf68!important;font-weight:850!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-nav .career-bottom-tab.on:before{content:'';width:15px;height:2px;position:absolute;top:0;left:calc(50% - 7.5px);background:#f6cf68}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-back{background:#0009}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-sheet{background:#0d2421!important;border:0!important;border-radius:0!important;box-shadow:none!important;color:#fff5d7!important;--k-fg:#fff5d7;--k-title:#f6cf68;--k-muted:#bacbc3}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-sheet h2{font-weight:800!important;color:#fff5d7!important;text-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-sheet .btn{background:transparent!important;border:0!important;border-radius:0!important;color:#fff5d7!important;box-shadow:none!important;text-shadow:none!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-sheet .btn:is(.primary,.gold,.on){color:#f6cf68!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-sheet .btn.danger{color:#ff9183!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-sheet .mg-select{background:#18312e!important;border:0!important;border-radius:0!important;color:#fff5d7!important}\n\n/* Team choice: first-proposal team identity, rank and figures in flat rows. */\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 22px;margin-top:6px}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club{background:transparent!important;border:0!important;border-bottom:1px solid #bacbc32b!important;padding:12px 0!important;min-height:124px;gap:5px}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club .mg-club-mark{display:grid;place-items:center;width:37px;height:37px;min-width:37px;border-radius:50%;background:var(--n9-team,#375d51);color:var(--n9-team-ink,#fff5d7)!important;font-size:11px;font-weight:800;text-align:center}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club .mg-club-head{display:flex;align-items:center;width:100%;gap:8px}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club b{font-size:15px!important;font-weight:800!important;line-height:1.25;margin:0;word-break:keep-all}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club .mg-team-figures{display:grid;grid-template-columns:1fr;gap:2px;margin-top:2px;width:100%}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club .mg-team-figures span{font-size:12px;line-height:1.35;color:var(--k-muted)!important}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club .mg-team-figures span:first-child{color:#f6cf68!important;font-weight:750}\n:host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club:active{transform:translateY(1px)}\n@media(min-width:720px) and (min-height:481px){\n :host(:not([data-theme=excel])) .mg-first-menu .career-bar{padding-inline:32px;min-height:64px}\n :host(:not([data-theme=excel])) .mg-first-menu .career-app{padding:32px 35px 35px;background:linear-gradient(100deg,#081719f7,#081719df 45%,#081719c9),var(--n9-first-bg,none) center top /cover no-repeat #081719!important}\n :host(:not([data-theme=excel])) .mg-first-menu.mg-with-nav{grid-template-columns:clamp(145px,17vw,210px) minmax(0,1fr)}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-nav{top:64px;height:calc(100dvh - 64px - var(--sn-android-nav-bottom,0px));padding:24px 0 24px 20px}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-nav .career-bottom-tab{font-size:17px!important;padding:12px 0 12px 22px;min-height:54px;text-align:left}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-nav .career-bottom-tab.on:before{content:'/';left:4px;top:calc(50% - 11px);width:auto;height:auto;background:none;color:#f6cf68;font-size:20px;font-weight:900}\n :host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-cols{gap:35px}\n :host(:not([data-theme=excel])) .mg-first-menu .career-app .card+.card{padding-top:24px!important}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:14px 30px;max-width:1100px}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club{min-height:124px}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club b{font-size:18px!important}\n}\n@media(max-width:360px){\n :host(:not([data-theme=excel])) .mg-first-menu .career-app{padding-inline:14px}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-grid{gap:10px 14px}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club .mg-club-mark{width:32px;height:32px;min-width:32px;font-size:10px}\n :host(:not([data-theme=excel])) .mg-first-menu .mg-choose-club .mg-club b{font-size:13px!important}\n}\n\n:host([data-theme=excel]) .mg-club-head,:host([data-theme=excel]) .mg-team-figures{display:contents}:host([data-theme=excel]) .mg-club-mark{display:none}\n\n/* Preserve all compact dashboard values on one line at narrow screen widths. */\n:host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats b{white-space:nowrap}\n@media(max-width:570px){\n :host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats{column-gap:10px}\n :host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats div{min-width:0}\n :host(:not([data-theme=excel])) .mg-first-menu .career-app .mg-stats b{font-size:clamp(15px,4.65vw,20px);letter-spacing:-.035em}\n}\n"; st.textContent += "\n:host(:not([data-theme=excel])) .mg-shell,:host(:not([data-theme=excel])) .mg-shell :is(button,a,input,select,textarea,h1,h2,h3,h4,b,small,span,p,td,th,label,summary){font-family:var(--n9-korean-font,'Noto Sans KR','Apple SD Gothic Neo','Malgun Gothic','Noto Sans CJK KR',system-ui,sans-serif)!important;-webkit-text-stroke:0!important}\n:host(:not([data-theme=excel])) .mg-shell :is(.mg-line,.mg-ev,.mg-community-post,.mg-sheet p){overflow-wrap:anywhere;word-break:keep-all}\n:host(:not([data-theme=excel])) .mg-shell :is(.mg-community-post,.mg-line,.mg-ev){line-height:1.5}\n"; st.textContent += "\n.mg-series{margin:12px 0 0;padding:6px 0 0;border-top:1px solid #839c8b44}\n.mg-series summary{display:flex;align-items:center;min-height:44px;cursor:pointer;font-weight:700;color:var(--k-title);list-style:none}\n.mg-series summary::after{content:'+';margin-left:auto;color:inherit}\n.mg-series[open] summary::after{content:'−'}\n.mg-series-row{display:grid;grid-template-columns:minmax(78px,1fr) minmax(54px,.9fr) minmax(64px,1fr);align-items:center;gap:6px;min-height:36px;font-size:12px}\n.mg-series-row small{text-align:right;opacity:.78}\n"; st.textContent += "\n.mg-team-link{color:inherit;text-decoration:underline;text-underline-offset:3px;min-height:44px}.mg-team-search{width:100%;margin:8px 0;min-height:44px}.mg-sheet [data-act=team-role],.mg-sheet [data-act=team-level]{margin:0 4px 8px 0;max-width:48%}"; sr.appendChild(st); shell = box(sr, 'div', 'career-shell mg-shell'); var bar = box(shell, 'div', 'career-bar'); btn(bar, '← 시작 화면', 'exit', close, 'btn gray'); add(bar, el('b', '감독모드')); barContext=add(bar,el('span','','mg-bar-context')); settingsButton=btn(bar,'설정','manager-settings',managerSettingsSheet,'btn gray mg-small');
    main = box(shell, 'main', 'career-app'); nav = box(shell, 'nav', 'career-bottom-nav mg-nav'); nav.setAttribute('aria-label', '감독모드 메뉴'); TABS.forEach(function (t) { btn(nav, t[1], 'tab:' + t[0], function () { go(t[0]); }, 'career-bottom-tab'); });
    shell.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheet) { e.stopPropagation(); closeSheet(); } }); doc.body.appendChild(host);
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden && !idle()) resume(); });
    window.addEventListener('storage', function (e) { if (host.style.display !== 'none' && e.key === TAB && e.newValue && e.newValue !== tabId) lock(); });
    var de = doc.documentElement, sync = function () { var t = de.getAttribute('data-theme') || ''; host.setAttribute('data-theme', /^(classic|v4|mc|night|excel)$/.test(t) ? t : 'v4'); }; sync(); new MutationObserver(sync).observe(de, { attributes: true, attributeFilter: ['data-theme'] });
  }
  function open() { if (!host) build(); else if (host.style.display !== 'none') return host; host.style.display = 'block'; claim(); V = fresh(); read(); render(true); main.setAttribute('data-ready', '1'); return host; }
  function close() { if (!host) return; if (V.busy) halt(); closeSheet(); quiet(); host.style.display = 'none'; }
  window.ManagerMode = { open: open, close: close };
  window.ManagerMode.validateProgress = function(values){var r=C.save.load(values[0],A);if(!r.ok)return false;if(values[1]===null)return true;var g=A.mine(r.value),live=g?C.save.loadMatch(values[1],r.value,A):{ok:false};return live.ok&&live.value.seed===A.matchSeed(r.value,g.h,r.value.phase==='post');};
})();;
})(window);

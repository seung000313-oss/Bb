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
});

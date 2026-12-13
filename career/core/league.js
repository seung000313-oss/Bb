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

  /* ---------- 빠른 시뮬(내 선수가 없는 경기) ---------- */
  // strength: { bat, pit } (어댑터가 팀 전력으로 계산해 넘김). 포아송 득점, 연장 후 동점이면 무승부.
  function quickSim(rng, home, away, tuning, opts) {
    var s = tuning.sim, inn = (opts && opts.innings) || 9, N = inn / 9;
    function lam(bat, pit, isHome) {
      return Math.max(s.minLambda, s.baseRuns * N * Math.pow(bat / s.pivot, s.batExp) *
        Math.pow(s.pivot / (pit || s.pivot), s.pitExp) * (isHome ? s.homeAdv : 1));
    }
    var la = lam(away.bat, home.pit, false), lh = lam(home.bat, away.pit, true);
    var as = rng.poisson(la), hs = rng.poisson(lh), xi = 0;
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
    for (var i = 0; i < ps.series.length; i++) if (!ps.series[i].done) return ps.series[i];
    return null;
  }

  // 다음 경기: { k, n(차전), home, away } (팀 id). 끝났으면 null
  function postseasonNext(ps) {
    var s = postseasonCurrent(ps);
    if (!s || s.lo == null) return null;
    var n = s.games.length + 1, hiHome = PS_FORMAT[s.k].home(n);
    var hi = ps.seeds[s.hi], lo = ps.seeds[s.lo];
    return { k: s.k, n: n, home: hiHome ? hi : lo, away: hiHome ? lo : hi };
  }

  // result: { hs, as } (다음 경기 기준 홈·원정 점수). 무승부는 상위 시드 승으로 친다(기존 규칙).
  function postseasonRecord(ps, result) {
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

  // 남은 가을야구를 simFn(home, away) → {hs, as}로 끝까지 진행
  function postseasonRun(ps, simFn) {
    var guard = 0, g;
    while ((g = postseasonNext(ps)) && guard++ < 40) postseasonRecord(ps, simFn(g.home, g.away, g));
    return ps;
  }

  return {
    makeSchedule: makeSchedule, standings: standings, winPct: winPct, gamesBehind: gamesBehind,
    quickSim: quickSim, startChance: startChance,
    PS_FORMAT: PS_FORMAT, PS_STAGES: PS_STAGES,
    postseasonBuild: postseasonBuild, postseasonCurrent: postseasonCurrent,
    postseasonNext: postseasonNext, postseasonRecord: postseasonRecord, postseasonRun: postseasonRun
  };
});

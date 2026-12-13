/* 선수 키우기 core — 시즌 결산·누적 기록실 (DOM·실명 참조 없음)
   한 시즌 = 한 줄. 맨 앞 칸은 나이·종합·능력치, 그 뒤가 시즌 성적.
   wRC+·WAR·ERA+처럼 리그 환경이 필요한 값은 어댑터(기존 기록실 계산 함수)가 넘긴다. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.records = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var HEAD = { P: ['season', 'age', 'ovr', 'control', 'stuff', 'velo'], B: ['season', 'age', 'ovr', 'contact', 'power', 'speed'] };
  var STATS = {
    B: ['g', 'pa', 'avg', 'hr', 'rbi', 'sb', 'ops', 'wrcPlus', 'war'],
    P: ['g', 'ip', 'w', 'l', 'sv', 'era', 'so', 'whip', 'eraPlus', 'war']
  };
  var ADV = ['wrcPlus', 'war', 'eraPlus'];

  function num(v) { return typeof v === 'number' && Number.isFinite(v) ? v : 0; }
  function round(v, d) { var m = Math.pow(10, d); return Math.round(v * m) / m; }

  function columns(role) { return HEAD[role].concat(STATS[role]); }

  // 타자 누적 → 비율 (line: g, pa, ab, h, d2, d3, hr, rbi, sb, bb, hbp, sf)
  function batterRates(line) {
    var ab = num(line.ab), h = num(line.h), bb = num(line.bb), hbp = num(line.hbp), sf = num(line.sf);
    var tb = h + num(line.d2) + 2 * num(line.d3) + 3 * num(line.hr);
    var obpDen = ab + bb + hbp + sf;
    var avg = ab ? h / ab : 0, obp = obpDen ? (h + bb + hbp) / obpDen : 0, slg = ab ? tb / ab : 0;
    return { avg: round(avg, 3), obp: round(obp, 3), slg: round(slg, 3), ops: round(obp + slg, 3) };
  }

  // 투수 누적 → 비율 (line: g, outs, w, l, sv, er, so, bb, h). 이닝은 아웃카운트로 받는다.
  function pitcherRates(line) {
    var outs = num(line.outs), ip = outs / 3;
    return {
      ip: Math.floor(outs / 3) + (outs % 3) / 10, // 표기용 6.2 = 6⅔
      era: ip ? round(num(line.er) * 9 / ip, 2) : null,
      whip: ip ? round((num(line.bb) + num(line.h)) / ip, 2) : null
    };
  }

  // 시즌 한 줄 만들기. player는 결산 직전(그 시즌 나이·능력치), ovr은 create.overall 값.
  function seasonRow(season, player, ovr, line) {
    line = line || {};
    var role = player.role, s = player.stats, row = { season: season, age: player.age, ovr: ovr, role: role };
    HEAD[role].slice(3).forEach(function (k) { row[k] = s[k]; });
    if (role === 'B') {
      var br = batterRates(line);
      row.g = num(line.g); row.pa = num(line.pa); row.avg = br.avg; row.hr = num(line.hr);
      row.rbi = num(line.rbi); row.sb = num(line.sb); row.ops = br.ops;
    } else {
      var pr = pitcherRates(line);
      row.g = num(line.g); row.ip = pr.ip; row.w = num(line.w); row.l = num(line.l); row.sv = num(line.sv);
      row.era = pr.era; row.so = num(line.so); row.whip = pr.whip;
    }
    ADV.forEach(function (k) {
      if (STATS[role].indexOf(k) >= 0) row[k] = typeof line[k] === 'number' && Number.isFinite(line[k]) ? line[k] : null;
    });
    if (line.award) row.award = String(line.award).slice(0, 40);
    return row;
  }

  // 기록실에 한 줄 추가(새 배열). 같은 시즌이 이미 있으면 바꾼다. 오래된 줄은 상한에서 자른다.
  function appendSeason(records, row, tuning) {
    var out = (records || []).filter(function (r) { return r.season !== row.season; });
    out.push(row);
    out.sort(function (a, b) { return a.season - b.season; });
    var max = tuning.records.maxSeasons;
    return out.length > max ? out.slice(out.length - max) : out;
  }

  return { columns: columns, batterRates: batterRates, pitcherRates: pitcherRates, seasonRow: seasonRow, appendSeason: appendSeason };
});

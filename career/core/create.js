/* 선수 키우기 core — 선수 생성 (DOM·실명 참조 없음)
   모든 숫자는 tuning(career/data/tuning.json)에서 받는다. rng는 rng.js의 객체. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.create = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 구속 가중치: 평균 이하 반정규(σLow), 평균~midMax 정규(σMid), 그 위는 midMax 값에서 지수 감소
  function veloWeight(v, t) {
    if (v <= t.mean) return Math.exp(-Math.pow(v - t.mean, 2) / (2 * t.sigmaLow * t.sigmaLow));
    if (v <= t.midMax) return Math.exp(-Math.pow(v - t.mean, 2) / (2 * t.sigmaMid * t.sigmaMid));
    return Math.exp(-Math.pow(t.midMax - t.mean, 2) / (2 * t.sigmaMid * t.sigmaMid)) * Math.exp(-t.decay * (v - t.midMax));
  }

  // [{v, p}] p는 퍼센트(합 100)
  function veloTable(tuning) {
    var t = tuning.velo, rows = [], sum = 0, v;
    for (v = t.min; v <= t.max; v++) { var w = veloWeight(v, t); rows.push({ v: v, w: w }); sum += w; }
    return rows.map(function (r) { return { v: r.v, p: r.w / sum * 100 }; });
  }

  function rollVelo(rng, tuning, table) {
    var tab = table || veloTable(tuning);
    return tab[rng.weighted(tab.map(function (r) { return r.p; }))].v;
  }

  // 투수: 제구+구위 = sum, 각 statMin~statMax
  function rollPitcherStats(rng, tuning) {
    var c = tuning.pitcher;
    var lo = Math.max(c.statMin, c.sum - c.statMax), hi = Math.min(c.statMax, c.sum - c.statMin);
    var control = rng.int(lo, hi);
    return { control: control, stuff: c.sum - control, velo: rollVelo(rng, tuning) };
  }

  // 타자: 컨택+파워+주력 = sum, 컨택+파워 ≤ contactPowerMax, 각 statMin~statMax
  function rollBatterStats(rng, tuning) {
    var c = tuning.batter;
    var cpLo = Math.max(2 * c.statMin, c.sum - c.statMax);
    var cpHi = Math.min(c.contactPowerMax, 2 * c.statMax, c.sum - c.statMin);
    var cp = rng.int(cpLo, cpHi);
    var contact = rng.int(Math.max(c.statMin, cp - c.statMax), Math.min(c.statMax, cp - c.statMin));
    return { contact: contact, power: cp - contact, speed: c.sum - cp };
  }

  function typeIds(role, tuning) { return tuning.types[role].map(function (x) { return x.id; }); }

  // 배분으로 추천 유형 판정
  function recommendType(role, stats, tuning) {
    if (role === 'P') {
      var r = tuning.recommend.P;
      if (stats.velo >= r.powerVelo || stats.stuff - stats.control >= r.powerStuffGap) return 'power';
      if (stats.control - stats.stuff >= r.controlGap) return 'control';
      return 'breaking';
    }
    var b = tuning.recommend.B;
    if (stats.speed >= b.speedMin) return 'speed';
    return stats.contact >= stats.power ? 'contact' : 'slugger';
  }

  // 종합(오버롤): 투수 (제구+구위)/2, 타자 (컨택+파워+0.4×주력)/2
  function overall(player, tuning) {
    var w = tuning.overall[player.role], s = player.stats, sum = 0;
    for (var k in w) if (Object.prototype.hasOwnProperty.call(w, k)) sum += (s[k] || 0) * w[k];
    return Math.round(sum);
  }

  // opts: { role: 'P'|'B', teamIds: [...], type?: 유형 id }
  function createPlayer(rng, tuning, opts) {
    opts = opts || {};
    var role = opts.role;
    if (role !== 'P' && role !== 'B') throw new TypeError('role must be P or B');
    var teamIds = opts.teamIds || [];
    if (!teamIds.length) throw new TypeError('teamIds required');
    var stats = role === 'P' ? rollPitcherStats(rng, tuning) : rollBatterStats(rng, tuning);
    var rec = recommendType(role, stats, tuning);
    var p = {
      v: 1,
      role: role,
      age: tuning.start.age,
      stats: stats,
      recommendedType: rec,
      type: rec,
      typeFixed: false,
      teamId: rng.pick(teamIds),
      skills: []
    };
    if (opts.type !== undefined) chooseType(p, opts.type, tuning);
    return p;
  }

  // 성장 방향은 시작할 때 한 번만 확정한다
  function chooseType(player, type, tuning) {
    if (player.typeFixed) throw new Error('type already fixed');
    if (typeIds(player.role, tuning).indexOf(type) < 0) throw new RangeError('unknown type: ' + type);
    player.type = type;
    player.typeFixed = true;
    return player;
  }

  return {
    veloWeight: veloWeight, veloTable: veloTable, rollVelo: rollVelo,
    rollPitcherStats: rollPitcherStats, rollBatterStats: rollBatterStats,
    recommendType: recommendType, typeIds: typeIds, overall: overall,
    createPlayer: createPlayer, chooseType: chooseType
  };
});

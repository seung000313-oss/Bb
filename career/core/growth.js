/* 선수 키우기 core — 성장 (DOM·실명 참조 없음)
   시즌 중 소폭 성장(훈련) + 시즌 끝 결산 성장. 나이 곡선·유형 가중치는 tuning.growth. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.growth = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

  // 나이별 기본 성장 점수(시즌 끝)
  function ageBase(age, tuning) {
    var curve = tuning.growth.ageCurve;
    for (var i = 0; i < curve.length; i++) if (age <= curve[i].maxAge) return curve[i].base;
    return curve[curve.length - 1].base;
  }

  function capStat(key, value, tuning) {
    if (key === 'velo') return clamp(Math.round(value), tuning.velo.floor, tuning.velo.cap);
    return clamp(Math.round(value), tuning.statCap.min, tuning.statCap.max);
  }

  // 점수(양수=성장, 음수=하락)를 유형 가중치로 능력치에 나눠 준다. 정수 반올림은 확률 반올림.
  function distribute(rng, player, points, tuning) {
    var g = tuning.growth;
    var w = g.weights[player.role][player.type];
    if (!w) throw new RangeError('no weights for ' + player.role + '/' + player.type);
    var delta = {}, k;
    for (k in w) {
      if (!Object.prototype.hasOwnProperty.call(w, k)) continue;
      var share = points * w[k];
      if (points < 0 && g.declineBias[k]) share *= g.declineBias[k];
      if (k === 'velo') share *= g.veloPerPoint;
      var whole = Math.trunc(share), frac = Math.abs(share - whole);
      delta[k] = whole + (rng.next() < frac ? Math.sign(share) : 0);
    }
    return delta;
  }

  function applyDelta(player, delta, tuning) {
    var stats = Object.assign({}, player.stats), applied = {};
    for (var k in delta) {
      if (!Object.prototype.hasOwnProperty.call(delta, k) || !(k in stats)) continue;
      var before = stats[k];
      stats[k] = capStat(k, before + delta[k], tuning);
      applied[k] = stats[k] - before;
    }
    return { player: Object.assign({}, player, { stats: stats }), applied: applied };
  }

  // 시즌 끝 결산 성장. perf: 0~1 (시즌 성적 평가, 없으면 0.5). 나이는 1 증가.
  function seasonEnd(rng, player, tuning, perf) {
    var g = tuning.growth;
    var p = typeof perf === 'number' && Number.isFinite(perf) ? clamp(perf, 0, 1) : 0.5;
    var points = ageBase(player.age, tuning) + rng.normal(0, g.seasonSd) + (p - 0.5) * 2 * g.perfBonusMax;
    var res = applyDelta(player, distribute(rng, player, points, tuning), tuning);
    res.player.age = player.age + 1;
    res.points = points;
    return res;
  }

  // 시즌 중 훈련: 낮은 확률로 유형 가중치에 맞는 능력치 +1 (나이 제한)
  function trainingTick(rng, player, tuning) {
    var t = tuning.growth.training;
    if (player.age > t.maxAge || !rng.chance(t.chance)) return { player: player, applied: {} };
    var w = tuning.growth.weights[player.role][player.type];
    var keys = Object.keys(w);
    var key = keys[rng.weighted(keys.map(function (k) { return w[k]; }))];
    var d = {}; d[key] = 1;
    return applyDelta(player, d, tuning);
  }

  // 일시 능력 하락(부상 등)을 반영한 경기용 능력치. 저장 능력치는 바꾸지 않는다.
  function effectiveStats(player, tuning, drop) {
    var s = Object.assign({}, player.stats);
    var d = Math.max(0, drop || 0);
    if (!d) return s;
    for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k) && k !== 'velo') s[k] = capStat(k, s[k] - d, tuning);
    if ('velo' in s) s.velo = capStat('velo', s.velo - Math.round(d / 2), tuning);
    return s;
  }

  return {
    ageBase: ageBase, capStat: capStat, distribute: distribute, applyDelta: applyDelta,
    seasonEnd: seasonEnd, trainingTick: trainingTick, effectiveStats: effectiveStats
  };
});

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
});

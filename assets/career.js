/* 시그니처 나인 선수키우기 모드 묶음 — 자동 생성(tools/build_career_real.py). 직접 고치지 말고 career/ 를 고친 뒤 다시 빌드한다. */
(function () {
if (window.CareerReal) return;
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

  // 투수: 제구+구위 = sum(투타 겸업은 더 낮은 합), 각 statMin~statMax
  function rollPitcherStats(rng, tuning, sum) {
    var c = Object.assign({}, tuning.pitcher, { sum: sum || tuning.pitcher.sum });
    var lo = Math.max(c.statMin, c.sum - c.statMax), hi = Math.min(c.statMax, c.sum - c.statMin);
    var control = rng.int(lo, hi);
    return { control: control, stuff: c.sum - control, velo: rollVelo(rng, tuning) };
  }

  // 타자: 컨택+파워+주력 = sum, 컨택+파워 ≤ contactPowerMax, 각 statMin~statMax
  // 주력은 시작 상한(speedStartMax, 70)을 넘지 않는다. sum을 넘기면 투타 겸업용 낮은 합으로 굴린다.
  function rollBatterStats(rng, tuning, sum) {
    var c = Object.assign({}, tuning.batter, { sum: sum || tuning.batter.sum });
    var spMax = Math.min(c.statMax, c.speedStartMax || c.statMax);
    var cpLo = Math.max(2 * c.statMin, c.sum - spMax);
    var cpHi = Math.min(c.contactPowerMax, 2 * c.statMax, c.sum - c.statMin);
    var cp = rng.int(cpLo, cpHi);
    var contact = rng.int(Math.max(c.statMin, cp - c.statMax), Math.min(c.statMax, cp - c.statMin));
    return { contact: contact, power: cp - contact, speed: c.sum - cp };
  }

  // 시작 구종: 포심 + 2~4개 중 나머지는 가중치로 뽑는다(중복 없음)
  function rollPitches(rng, tuning) {
    var P = tuning.pitches, n = rng.weighted(P.countWeights);
    var pool = P.list.filter(function (x) { return x.id !== 'ff'; });
    var out = [{ id: 'ff', lv: rng.int(P.lvMin, P.lvMax), off: false }];
    while (out.length < n && pool.length) {
      var i = rng.weighted(pool.map(function (x) { return x.w; }));
      out.push({ id: pool[i].id, lv: rng.int(P.lvMin, P.lvMax), off: false });
      pool.splice(i, 1);
    }
    return out;
  }
  function pitchInfo(id, tuning) {
    var L = tuning.pitches.list;
    for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i];
    return null;
  }

  function sides(role) { return role === 'TW' ? ['B', 'P'] : [role]; }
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

  // 오버롤(최대 99). 투수: 제구·구위·구속 점수, 타자: 컨택·파워·주력. 투타 겸업: 높은 쪽 + 낮은 쪽 일부.
  function veloScore(v, tuning) {
    var V = tuning.overall.veloScore;
    return Math.max(V.min, Math.min(V.max, V.min + (v - V.lo) * (V.max - V.min) / (V.hi - V.lo)));
  }
  // Main-game legend curve: 99 + scale*log1p((raw-99)/scale); career stores the raw integer only.
  function ratingStat(key, raw, tuning, exact) {
    var soft=tuning.statCap.soft, scale=soft&&soft[key];
    if(!scale||raw<=99||!Number.isFinite(raw))return raw;
    var value=99+scale*Math.log1p((raw-99)/scale);
    return exact?value:Math.round(value+Math.abs(value)*Number.EPSILON);
  }
  function matchRatings(base, adjusted, tuning) {
    var out=Object.assign({},adjusted);
    ['power','speed'].forEach(function(k){
      if(Number.isFinite(base[k])&&Number.isFinite(out[k]))
        out[k]=ratingStat(k,base[k],tuning)+(out[k]-base[k]);
    });
    return out;
  }
  function sideOverall(side, stats, tuning, exact, effective) {
    var w = tuning.overall[side], sum = 0;
    for (var k in w) {
      if (!Object.prototype.hasOwnProperty.call(w, k)) continue;
      var v = k === 'veloScore' ? veloScore(stats.velo || 0, tuning) : (effective ? (stats[k] || 0) : ratingStat(k,stats[k]||0,tuning,true));
      sum += v * w[k];
    }
    return exact ? sum : Math.round(sum);
  }
  function overall(player, tuning, exact) {
    var s = player.stats, max = tuning.overall.max || 99, v;
    if (player.role === 'TW') {
      var b = sideOverall('B', s, tuning, true), p = sideOverall('P', s, tuning, true);
      v = Math.max(b, p) + Math.min(b, p) * tuning.twoWay.ovrMinorShare;
    } else v = sideOverall(player.role, s, tuning, true);
    v = Math.min(max, v);
    return exact ? v : Math.round(v);
  }

  function positionIds(tuning) { return tuning.positions.map(function (x) { return x.id; }); }
  function roleIds(tuning) { return tuning.pitchRoles.map(function (x) { return x.id; }); }
  // Only unchosen assignments use this distribution. A player's deliberate choice is not a draw.
  function rollPitchRole(rng, tuning, valid, bias) {
    var R = tuning.roleAssign || {}, weights = R.autoWeights || {};
    var major = ['SP', 'SETUP', 'CL'].filter(function (x) { return valid.indexOf(x) >= 0; });
    var rest = valid.filter(function (x) { return major.indexOf(x) < 0; });
    var p = R.autoMajorShare == null ? 0.8 : R.autoMajorShare;
    var pool = major.length && (!rest.length || rng.chance(p)) ? major : rest;
    if (!pool.length) return null;
    var w = pool.map(function (x) { return (weights[x] || 1) * (x === bias ? 1.25 : 1); });
    return pool[rng.weighted(w)];
  }

  function positionGroups(player) {
    var have = player.positions || [player.position], out = [];
    if (['LF', 'CF', 'RF'].every(function (x) { return have.indexOf(x) >= 0; })) out.push('OF');
    if (['1B', '2B', '3B', 'SS'].filter(function (x) { return have.indexOf(x) >= 0; }).length >= 3) out.push('IF');
    return out;
  }

  function pickOf(list, v, d) { return list.indexOf(v) >= 0 ? v : d; }
  function cleanLook(look, tuning, rng) {
    var L = tuning.look, l = look && typeof look === 'object' ? look : {};
    var idx = function (v, n) { return typeof v === 'number' && v >= 0 && v < n ? Math.floor(v) : (rng ? rng.int(0, n - 1) : 0); };
    var out = {}; Object.keys(L).forEach(function (k) { if (Array.isArray(L[k])) out[k] = idx(l[k], L[k].length); }); return out;   // 실명판: 본게임 노멀카드 얼굴 부위
  }
  function cleanNumber(n, tuning) {
    var N = tuning.numbers;
    return typeof n === 'number' && Number.isInteger(n) && n >= N.min && n <= N.max ? n : null;
  }

  // 투타 방향·투구 폼. throws: 던지는 손(R/L), bats: 타석(R/L/S 양타), arm: 투구 폼(오버핸드·스리쿼터·사이드암·언더핸드)
  //  form: 고유 폼 { p?, b? } 각 { sc: 'card'|'name', key, label, arm? } — 본게임 data/forms.json의 항목을 가리킨다(이름은 어댑터가 준 값 그대로)
  var THROWS = ['R', 'L'], BATS = ['R', 'L', 'S'], ARMS = ['over', 'three', 'side', 'under'];
  function cleanHand(v, list) { return list.indexOf(v) >= 0 ? v : list[0]; }
  function cleanFormRef(f) {
    if (!f || typeof f !== 'object' || (f.sc !== 'card' && f.sc !== 'name')) return null;
    if (typeof f.key !== 'string' || !f.key || f.key.length > 120 || /[\u0000-\u001f]/.test(f.key)) return null;
    if (['__proto__', 'constructor', 'prototype'].indexOf(f.key) >= 0) return null;
    var out = { sc: f.sc, key: f.key, label: typeof f.label === 'string' ? f.label.replace(/[\u0000-\u001f]/g, '').slice(0, 40) : '' };
    if (ARMS.indexOf(f.arm) >= 0) out.arm = f.arm;
    return out;
  }
  // 선수 객체에 방향·폼을 정리해 넣는다(생성·복원 공용). 투수 쪽 고유 폼에 팔 각도가 있으면 그 값을 따른다.
  function applyStyle(p, o) {
    o = o || {};
    p.throws = cleanHand(o.throws, THROWS);
    if (p.role !== 'P') p.bats = cleanHand(o.bats, BATS); else delete p.bats;
    var f = o.form && typeof o.form === 'object' ? o.form : {}, form = {};
    if (p.role !== 'B') {
      p.arm = cleanHand(o.arm, ARMS);
      var fp = cleanFormRef(f.p);
      if (fp) { form.p = fp; if (fp.arm) p.arm = fp.arm; }
    } else delete p.arm;
    if (p.role !== 'P') { var fb = cleanFormRef(f.b); if (fb) form.b = fb; }
    if (form.p || form.b) p.form = form; else delete p.form;
    return p;
  }

  // Cosmetic bands only. Missing/invalid data from older saves keeps the unmodified model.
  function applyBody(p, options) {
    [['heightBand', 5], ['buildBand', 4]].forEach(function (rule) {
      var k = rule[0], v = options && options[k];
      if (Number.isInteger(v) && v >= 0 && v < rule[1]) p[k] = v;
      else delete p[k];
    });
    return p;
  }

  // opts: { role: 'P'|'B'|'TW', position?, prole?, number?, look?, throws?, bats?, arm?, form?, teamIds?(주면 바로 프로 입단, 검사용), age?, type? }
  function createPlayer(rng, tuning, opts) {
    opts = opts || {};
    var role = opts.role;
    if (role !== 'P' && role !== 'B' && role !== 'TW') throw new TypeError('role must be P, B or TW');
    var tw = tuning.twoWay, stats;
    if (role === 'P') stats = rollPitcherStats(rng, tuning);
    else if (role === 'B') stats = rollBatterStats(rng, tuning);
    else stats = Object.assign(rollBatterStats(rng, tuning, tw.batterSum), rollPitcherStats(rng, tuning, tw.pitcherSum));
    var teamIds = opts.teamIds || [];
    var age0 = typeof opts.age === 'number' ? opts.age : (teamIds.length ? tuning.start.proAge : tuning.start.age);
    // 구속표는 프로 입단 나이 기준. 고교생은 한 살에 ageOffset(km/h)만큼 낮게 시작한다.
    if (stats.velo != null && age0 < tuning.start.proAge) stats.velo -= (tuning.start.proAge - age0) * (tuning.velo.ageOffset || 0);
    var p = {
      v: 2,
      role: role,
      age: age0,
      stats: stats,
      teamId: teamIds.length ? rng.pick(teamIds) : null,
      number: cleanNumber(opts.number, tuning),
      look: cleanLook(opts.look, tuning, rng),
      skills: [],
      potential: 0
    };
    // 잠재력(숨김). 뽑기 상위 superProspect.share 구간은 슈퍼 유망주(성장 곡선이 다르다).
    var potRoll = rng.next(), sp = tuning.growth && tuning.growth.superProspect;
    p.potential = Math.round((0.55 + potRoll * 0.6) * 100) / 100;
    if (sp && potRoll >= 1 - sp.share) p.superProspect = true;
    if (role !== 'P') {
      p.recommendedType = recommendType('B', stats, tuning);
      p.type = p.recommendedType;
      var pos = pickOf(positionIds(tuning), opts.position, 'DH');
      p.position = pos; p.positions = [pos];
    }
    if (role !== 'B') {
      var rec = recommendType('P', stats, tuning);
      if (role === 'P') { p.recommendedType = rec; p.type = rec; } else { p.recommendedPtype = rec; p.ptype = rec; }
      var pr = pickOf(roleIds(tuning), opts.prole, 'SP');
      if (role === 'TW') pr = pr === 'OP' ? 'OP' : 'SP';
      p.prefRole = pr; p.prole = pr;
      p.pitches = rollPitches(rng, tuning);
      if (role === 'P') {
        p.roleMode = roleIds(tuning).indexOf(opts.prole) >= 0 ? 'manual' : 'auto';
        if (p.roleMode === 'auto') {
          var auto = rollPitchRole(rng.fork('pitch-role'), tuning, roleIds(tuning));
          p.prefRole = auto; p.prole = auto;
        }
      }
    }
    applyStyle(p, opts);
    applyBody(p, opts);
    p.typeFixed = false;
    if (opts.type !== undefined) chooseType(p, opts.type, tuning);
    return p;
  }

  // 시작 능력치 다시 굴리기(성장 방향을 고르기 전만). 역할·이름·외모·잠재력·구종은 그대로, 능력치와 추천 방향만 새로 정한다.
  function rerollStats(player, rng, tuning) {
    if (!player || player.typeFixed) throw new Error('type already fixed');
    var role = player.role, tw = tuning.twoWay, stats;
    if (role === 'P') stats = rollPitcherStats(rng, tuning);
    else if (role === 'B') stats = rollBatterStats(rng, tuning);
    else if (role === 'TW') stats = Object.assign(rollBatterStats(rng, tuning, tw.batterSum), rollPitcherStats(rng, tuning, tw.pitcherSum));
    else throw new TypeError('role must be P, B or TW');
    if (stats.velo != null && player.age < tuning.start.proAge) stats.velo -= (tuning.start.proAge - player.age) * (tuning.velo.ageOffset || 0);
    player.stats = stats;
    if (role !== 'P') { player.recommendedType = recommendType('B', stats, tuning); player.type = player.recommendedType; }
    if (role !== 'B') {
      var rec = recommendType('P', stats, tuning);
      if (role === 'P') { player.recommendedType = rec; player.type = rec; } else { player.recommendedPtype = rec; player.ptype = rec; }
    }
    return player;
  }

  // 성장 방향은 시작할 때 한 번만 확정한다. 투타 겸업은 { B: 타격 유형, P: 투구 유형 }
  function chooseType(player, type, tuning) {
    if (player.typeFixed) throw new Error('type already fixed');
    if (player.role === 'TW') {
      var t = type || {};
      if (typeIds('B', tuning).indexOf(t.B) < 0 || typeIds('P', tuning).indexOf(t.P) < 0) throw new RangeError('unknown type');
      player.type = t.B; player.ptype = t.P;
    } else {
      if (typeIds(player.role, tuning).indexOf(type) < 0) throw new RangeError('unknown type: ' + type);
      player.type = type;
    }
    player.typeFixed = true;
    return player;
  }

  // 그 쪽(B/P) 성장 유형
  function typeOf(player, side) { return side === 'P' && player.role === 'TW' ? player.ptype : player.type; }

  return {
    veloWeight: veloWeight, veloTable: veloTable, rollVelo: rollVelo,
    rollPitcherStats: rollPitcherStats, rollBatterStats: rollBatterStats,
    recommendType: recommendType, rerollStats: rerollStats, typeIds: typeIds, overall: overall, sideOverall: sideOverall, ratingStat: ratingStat, matchRatings: matchRatings, veloScore: veloScore,
    createPlayer: createPlayer, chooseType: chooseType, typeOf: typeOf, sides: sides,
    rollPitches: rollPitches, pitchInfo: pitchInfo, positionIds: positionIds, roleIds: roleIds, rollPitchRole: rollPitchRole, positionGroups: positionGroups,
    cleanLook: cleanLook, cleanNumber: cleanNumber, applyBody: applyBody,
    THROWS: THROWS.slice(), BATS: BATS.slice(), ARMS: ARMS.slice(), cleanFormRef: cleanFormRef, applyStyle: applyStyle
  };
});;
/* 선수 키우기 core — 성장 (DOM·실명 참조 없음)
   시즌 중 소폭 성장(훈련) + 시즌 끝 결산 성장. 나이 곡선·유형 가중치는 tuning.growth.
   결산 성장은 '오버롤 점수'로 정하고(나이 곡선 × 잠재력 + 성적 보너스), 유형 가중치대로 능력치에 나눈다.
   능력치가 99에 닿으면 남은 점수를 다른 능력치로 넘겨 오버롤 99까지 오를 수 있다. */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.growth = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var createMod = (typeof module === 'object' && module.exports) ? require('./create.js') : null;
  function CR() { return createMod || (root.CareerCore && root.CareerCore.create); }
  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  // 나이별 기본 성장 점수(시즌 끝, 오버롤 점수 단위)
  function ageBase(age, tuning, player) {
    var sp = tuning.growth.superProspect;
    if (player && player.superProspect === true && sp && Array.isArray(sp.superCurve)) {
      for (var j = 0; j < sp.superCurve.length; j++) if (age <= sp.superCurve[j].maxAge) return sp.superCurve[j].base;
    }
    var curve = tuning.growth.ageCurve;
    for (var i = 0; i < curve.length; i++) if (age <= curve[i].maxAge) return curve[i].base;
    return curve[curve.length - 1].base;
  }

  function statMax(key,tuning) {
    return key==='velo'?tuning.velo.cap:tuning.statCap.soft&&tuning.statCap.soft[key]?Number.MAX_SAFE_INTEGER:tuning.statCap.max;
  }
  function capStat(key, value, tuning) {
    if (key === 'velo') return clamp(Math.round(value), tuning.velo.floor, tuning.velo.cap);
    return clamp(Math.round(value), tuning.statCap.min, statMax(key,tuning));
  }
  function capExact(key, value, tuning) {
    if (key === 'velo') return clamp(value, tuning.velo.floor, tuning.velo.cap);
    return clamp(value, tuning.statCap.min, statMax(key,tuning));
  }

  function weightsFor(player, side, tuning) {
    var w = tuning.growth.weights[side][CR().typeOf(player, side)];
    if (!w) throw new RangeError('no weights for ' + side + '/' + CR().typeOf(player, side));
    return w;
  }

  // 능력치 1이 오버롤에 주는 몫(구속은 구속 점수 기울기 × veloPerPoint로 줄여 성장 속도를 맞춘다)
  function ovrSlope(key, side, stats, tuning) {
    var W = tuning.overall[side];
    if (key === 'velo') {
      var V = tuning.overall.veloScore;
      return (stats.velo >= V.lo && stats.velo < V.hi ? W.veloScore * (V.max - V.min) / (V.hi - V.lo) : 0);
    }
    return W[key] || 0;
  }

  // 한 쪽(B/P) 능력치를 오버롤 points만큼 바꾼다(소수 유지). 상한·하한에 닿은 능력치는 빼고 다시 나눈다.
  function growSide(stats, player, side, points, tuning) {
    var C = CR(), g = tuning.growth, w = weightsFor(player, side, tuning);
    // Do not redistribute points lost to individual stat slowdown into another stat.
    if(points>0&&g.near99){
      var keys=Object.keys(w).filter(function(k){return has(stats,k)&&stats[k]<statMax(k,tuning);});
      var eff={}, denom=0;
      keys.forEach(function(k){
        eff[k]=w[k]*(k==='velo'?g.veloPerPoint:1);
        denom+=eff[k]*Math.max(.01,ovrSlope(k,side,stats,tuning));
      });
      if(denom>0)keys.forEach(function(k){
        stats[k]=capExact(k,positiveStat(k,stats[k],points*eff[k]/denom,tuning),tuning);
      });
      return;
    }
    var target = C.sideOverall(side, stats, tuning, true) + points;
    var maxOvr = tuning.overall.max || 99;
    if (target > maxOvr) target = maxOvr;
    for (var it = 0; it < 6; it++) {
      var need = target - C.sideOverall(side, stats, tuning, true);
      if (Math.abs(need) < 0.02) break;
      var keys = Object.keys(w).filter(function (k) {
        if (!has(stats, k)) return false;
        var lo = k === 'velo' ? tuning.velo.floor : tuning.statCap.min, hi = statMax(k,tuning);
        return need > 0 ? stats[k] < hi : stats[k] > lo;
      });
      if (!keys.length) break;
      var eff = {}, denom = 0;
      keys.forEach(function (k) {
        var x = w[k] * (k === 'velo' ? g.veloPerPoint : 1);
        if (need < 0 && g.declineBias[k]) x *= g.declineBias[k];
        eff[k] = x;
        denom += x * Math.max(0.01, ovrSlope(k, side, stats, tuning));
      });
      if (denom <= 0) break;
      keys.forEach(function (k) { stats[k] = capExact(k, stats[k] + need * eff[k] / denom, tuning); });
    }
  }

  // Integrate across the threshold so large event boosts cannot skip the slowdown.
  function positiveStat(key,base,delta,tuning){
    var slow=tuning.growth.near99;
    if(!slow||key==='velo'||delta<=0)return base+delta;
    var initial=Math.min(delta,Math.max(0,slow.from-base));
    base+=initial;delta-=initial;
    if(!delta)return base;
    var slope=(1-slow.min)/(99-slow.from);
    if(base>=99)return base+delta*slow.min;
    var rate=1-(base-slow.from)*slope;
    var until=Math.max(0,Math.log(rate/slow.min)/slope);
    if(delta>=until)return 99+(delta-until)*slow.min;
    return base-rate*Math.expm1(-slope*delta)/slope;
  }

  function roundStats(rng, before, exact, tuning) {
    var out = {}, applied = {};
    Object.keys(exact).forEach(function (k) {
      var v = exact[k], whole = Math.floor(v), frac = v - whole;
      out[k] = capStat(k, whole + (rng.next() < frac ? 1 : 0), tuning);
      applied[k] = out[k] - before[k];
    });
    return { stats: out, applied: applied };
  }

  // 성장 점수(오버롤 단위) → 새 능력치. 투타 겸업은 두 쪽 모두 growthShare만큼.
  function applyPoints(rng, player, points, tuning) {
    var C = CR(), exact = Object.assign({}, player.stats);
    var share = player.role === 'TW' ? tuning.twoWay.growthShare : 1;
    C.sides(player.role).forEach(function (side) { growSide(exact, player, side, points * share, tuning); });
    var r = roundStats(rng, player.stats, exact, tuning);
    return { player: Object.assign({}, player, { stats: r.stats }), applied: r.applied };
  }

  // 예전 방식 호환: 점수를 유형 가중치로 나눈 정수 변화량(검사·이벤트용)
  function distribute(rng, player, points, tuning) {
    var r = applyPoints(rng, player, points, tuning);
    return r.applied;
  }

  function applyDelta(player, delta, tuning, rng) {
    var stats = Object.assign({}, player.stats), applied = {};
    for (var k in delta) {
      if (!has(delta, k) || !(k in stats)) continue;
      var before = stats[k];
      var target=positiveStat(k,before,delta[k],tuning);
      var intPart=Math.floor(target);
      stats[k]=capStat(k,rng?intPart+(rng.next()<target-intPart?1:0):target,tuning);
      applied[k] = stats[k] - before;
    }
    return { player: Object.assign({}, player, { stats: stats }), applied: applied };
  }

  // 시즌 끝에 받을 오버롤 점수. 상승분은 잠재력을 곱하고, 하락분은 잠재력이 높을수록 덜 떨어진다.
  function seasonPoints(rng, player, tuning, perf, opt) {
    var g = tuning.growth, pot = typeof player.potential === 'number' ? player.potential : 0.85;
    var base = ageBase(player.age, tuning, player);
    if (base < 0 && opt && Number.isFinite(opt.ageRelief)) base *= 1-clamp(opt.ageRelief,0,0.35);
    var keep = g.declineKeep || { base: 1, perPotential: 0 };
    var p = typeof perf === 'number' && Number.isFinite(perf) ? clamp(perf, 0, 1) : 0.5;
    var scaled = base > 0 ? base * pot : base * Math.max(0.3, keep.base - pot * keep.perPotential);
    return scaled + rng.normal(0, g.seasonSd) + (p - 0.5) * 2 * g.perfBonusMax;
  }

  // v10 정점 근처 성장 둔화(사용자 요청 2026-12-13: 슈퍼 유망주 중 99 도달 약 5%). 오버롤이 from 이상이면 오르는 점수만 줄인다.
  function topDamp(player, points, tuning) {
    var d = tuning.growth.topDamp;
    if (!d || !(points > 0)) return 1;
    var o = CR().overall(player, tuning);
    return o < d.from ? 1 : Math.max(d.min, 1 - (o - d.from) * d.perPoint);
  }
  // 시즌 끝 결산 성장. perf: 0~1 (시즌 성적 평가, 없으면 0.5). 나이는 1 증가.
  // opt.extra: 더할 오버롤 점수(해외 리그 하락 배율 등, 음수면 깎는다)
  function seasonEnd(rng, player, tuning, perf, opt) {
    var points = seasonPoints(rng, player, tuning, perf, opt);
    if (opt && typeof opt.extra === 'number' && Number.isFinite(opt.extra)) points += opt.extra;
    points *= topDamp(player, points, tuning);
    var res = applyPoints(rng, player, points, tuning);
    res.player.age = player.age + 1;
    res.points = points;
    return res;
  }

  // 시즌 중 훈련: 낮은 확률로 유형 가중치에 맞는 능력치 +1 (나이 제한)
  function trainingTick(rng, player, tuning) {
    var t = tuning.growth.training;
    if (player.age > t.maxAge || !rng.chance(t.chance)) return { player: player, applied: {} };
    var sides = CR().sides(player.role), side = sides[rng.int(0, sides.length - 1)];
    var w = weightsFor(player, side, tuning);
    var keys = Object.keys(w).filter(function (k) { return k !== 'velo'; });
    var key = keys[rng.weighted(keys.map(function (k) { return w[k]; }))];
    var d = {}; d[key] = 1;
    return applyDelta(player, d, tuning, tuning.growth.near99?rng:null);
  }

  // 일시 능력 하락(부상 등)을 반영한 경기용 능력치. 저장 능력치는 바꾸지 않는다.
  function effectiveStats(player, tuning, drop) {
    var s = Object.assign({}, player.stats);
    var d = Math.max(0, drop || 0);
    if (!d) return s;
    for (var k in s) if (has(s, k) && k !== 'velo') s[k] = capStat(k, s[k] - d, tuning);
    if ('velo' in s) s.velo = capStat('velo', s.velo - Math.round(d / 2), tuning);
    return s;
  }

  return {
    ageBase: ageBase, topDamp: topDamp, capStat: capStat, distribute: distribute, applyDelta: applyDelta, applyPoints: applyPoints,
    seasonPoints: seasonPoints, seasonEnd: seasonEnd, trainingTick: trainingTick, effectiveStats: effectiveStats
  };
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
/* 선수 키우기 core — 이벤트 (DOM·실명 참조 없음)
   상태값: 인지도(fame), 구단 신뢰도(clubTrust), 감독 신뢰도(managerTrust), 여론(opinion) 0~100.
   이벤트 표는 career/data/events.json(데이터). 확정 이벤트는 결과가 정해져 있고,
   플레이 이벤트는 어댑터의 playMoment로 한 상황을 직접 플레이한 뒤 결과 키로 효과를 고른다.
   선택 이벤트(kind 'choice')는 예/아니오 같은 선택지마다 결과 후보(가중치 w)를 두고, 고른 선택지 안에서 결과를 뽑는다.
   선수에게 직접 닿는 효과(성장·사생활·포지션·보직·구종·해외 진출)는 applyPlayer가 처리한다. */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.events = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  var isNode = typeof module === 'object' && module.exports;
  var mods = {};
  function M(name) {
    if (!mods[name]) mods[name] = isNode ? require('./' + name + '.js') : root.CareerCore[name];
    return mods[name];
  }

  var STATUS_KEYS = ['fame', 'clubTrust', 'managerTrust', 'opinion'];
  var PHASES = ['hs', 'regular', 'WC', 'SPO', 'PO', 'KS', 'abroad'];
  var PLAYER_KEYS = ['grow', 'life', 'posAdd', 'posChange', 'proleChange', 'pitchAdd', 'pitchHurt', 'abroad', 'returnHome', 'trade', 'fa', 'faMark'];
  var EFFECT_KEYS = STATUS_KEYS.concat(['chance', 'injury', 'suspend'], PLAYER_KEYS);
  var LEAGUES = ['us', 'jp'];
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  function initialStatus(tuning) {
    var s = { chanceMod: 0, injury: null, suspend: 0, injCount: 0 }, init = tuning.events.statusInit;
    STATUS_KEYS.forEach(function (k) { s[k] = init[k]; });
    return s;
  }

  // 시즌·단계별 이벤트 발생 위치. 반환: 0~1 사이 오름차순 배열(길이 = 발생 횟수).
  // 호출 측이 floor(at × 경기 수)로 경기에 대응시킨다.
  function planEvents(rng, tuning, phase) {
    if (PHASES.indexOf(phase) < 0) throw new RangeError('phase');
    var r = phase === 'hs' ? tuning.hs.events : phase === 'abroad' ? tuning.abroad.events : phase === 'regular' ? tuning.events.regular : tuning.events.post;
    var n = rng.int(r.min, r.max), out = [];
    for (var i = 0; i < n; i++) out.push(rng.next());
    return out.sort(function (a, b) { return a - b; });
  }

  function checkRange(cond, v) {
    if (cond === true || cond === false) return !!v === cond;
    if (typeof cond === 'number') return v === cond;
    if (!cond || typeof cond !== 'object') return true;
    if (typeof cond.min === 'number' && !(v >= cond.min)) return false;
    if (typeof cond.max === 'number' && !(v <= cond.max)) return false;
    return true;
  }

  // ctx: { phase, role, age, status, injuryMax, facts }
  // facts: 선수·커리어 사실값(proSeasons, ovr, married, children, pitches(쓰는 구종 수), positions, abroad, abroadSeasons, moving)
  function eligible(ev, ctx) {
    if (ev.phases && ev.phases.indexOf(ctx.phase) < 0) return false;
    var f=ctx.facts||{};
    if((ev.id==='position_add'||ev.id==='position_change')&&f.positionAllowed===false)return false;
    if((ev.id==='abroad_us'||ev.id==='abroad_jp')&&f.exitAllowed===false)return false;
    var w = ev.when || {};
    if (w.role && w.role !== ctx.role && !(ctx.role === 'TW' && (w.role === 'B' || w.role === 'P'))) return false;
    if (typeof w.minAge === 'number' && ctx.age < w.minAge) return false;
    if (typeof w.maxAge === 'number' && ctx.age > w.maxAge) return false;
    if (w.notInjured && ctx.status && ctx.status.injury) return false;
    // 한 시즌 부상 이벤트 상한(tuning.events.injury.seasonMax): 부상이 연달아 나서 성장·출전이 막히지 않게
    if (ev.effects && ev.effects.injury && typeof ctx.injuryMax === 'number' && ctx.status && (ctx.status.injCount || 0) >= ctx.injuryMax) return false;
    if (w.facts) {
      for (var fk in w.facts) {
        if (!has(w.facts, fk)) continue;
        if (!checkRange(w.facts[fk], ctx.facts ? ctx.facts[fk] : undefined)) return false;
      }
    }
    if (w.status) {
      for (var k in w.status) {
        if (!has(w.status, k)) continue;
        var cond = w.status[k], v = ctx.status ? ctx.status[k] : undefined;
        if (typeof cond.min === 'number' && !(v >= cond.min)) return false;
        if (typeof cond.max === 'number' && !(v <= cond.max)) return false;
      }
    }
    return true;
  }

  function pickEvent(rng, table, ctx) {
    var used = ctx.used || [];
    var list = table.events.filter(function (ev) {
      return used.indexOf(ev.id) < 0 && (!ctx.kind || ev.kind === ctx.kind) && (!ctx.noPlay || ev.kind !== 'play') && eligible(ev, ctx);
    });
    if (!list.length) return null;
    return list[rng.weighted(list.map(function (ev) { return ev.weight || 1; }))];
  }

  function rangeValue(rng, v) { return Array.isArray(v) ? rng.int(v[0], v[1]) : v; }

  // 효과 적용 → { status(새 객체), log }
  function applyEffects(rng, status, effects, tuning) {
    var s = Object.assign({}, status), lim = tuning.events.status, cm = tuning.events.chanceMod, log = {};
    effects = effects || {};
    STATUS_KEYS.forEach(function (k) {
      if (!has(effects, k)) return;
      var d = rangeValue(rng, effects[k]);
      var before = s[k];
      s[k] = Math.max(lim.min, Math.min(lim.max, before + d));
      log[k] = s[k] - before;
    });
    if (has(effects, 'chance')) {
      var c = rangeValue(rng, effects.chance);
      s.chanceMod = Math.max(cm.min, Math.min(cm.max, (s.chanceMod || 0) + c));
      log.chance = c;
    }
    if (effects.injury) {
      var games = rangeValue(rng, effects.injury.games), drop = rangeValue(rng, effects.injury.drop || 0);
      var cur = s.injury || { games: 0, drop: 0 };
      s.injury = { games: Math.max(cur.games, games), drop: Math.max(cur.drop, drop) };
      s.injCount = (s.injCount || 0) + 1;
      log.injury = { games: games, drop: drop };
    }
    if (effects.suspend) {
      var sg = rangeValue(rng, effects.suspend.games);
      s.suspend = (s.suspend || 0) + sg;
      log.suspend = sg;
    }
    return { status: s, log: log };
  }

  // 결과 후보 중 지금 쓸 수 없는 것(부상 상한에 닿았는데 부상 결과)은 뺀다
  function usableResult(res, status, ctx) {
    if (res.effects && res.effects.injury && ctx && typeof ctx.injuryMax === 'number' && status && (status.injCount || 0) >= ctx.injuryMax) return false;
    if (res.effects && res.effects.injury && status && status.injury) return false;
    return true;
  }
  function choiceOf(ev, id) {
    var list = ev.choices || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    for (var j = 0; j < list.length; j++) if (list[j].id === ev.defaultChoice) return list[j];
    return list[list.length - 1];
  }

  // 이벤트 해결. 플레이 이벤트는 outcome(어댑터 playMoment 결과 키), 선택 이벤트는 고른 선택지 id를 넘긴다.
  // 반환: { status, log, event, outcome, effects(선수 효과는 applyPlayer로), text(선택 결과 문구), choice }
  function resolveEvent(rng, ev, status, tuning, outcome, ctx) {
    var effects, key = null, text = null, choice = null;
    if (ev.kind === 'fixed') effects = ev.effects;
    else if (ev.kind === 'choice') {
      choice = choiceOf(ev, outcome);
      key = choice.id;
      var pool = choice.results.filter(function (x) { return usableResult(x, status, ctx); });
      if (!pool.length) pool = [{ w: 1, text: '별일 없이 지나갔다.', effects: {} }];
      var res = pool[rng.weighted(pool.map(function (x) { return x.w; }))];
      effects = res.effects || {};
      text = res.text;
    } else {
      if (outcome === 'none' || outcome === 'sub' || outcome === 'runner_out' || outcome === 'runner_walkoff') { key = outcome; effects = {}; }   // v10 직접 플레이 실책 출루·결과 전 교체: 변화 없음
      else { key = outcome && has(ev.outcomes, outcome) ? outcome : ev.defaultOutcome; effects = ev.outcomes[key]; }
    }
    var r = applyEffects(rng, status, effects, tuning);
    r.event = ev.id;
    r.outcome = key;
    r.effects = effects || {};
    r.text = text;
    if (choice) r.choice = { id: choice.id, label: choice.label };
    return r;
  }

  // ---- 선수 효과 ----
  function activePitches(player) { return (player.pitches || []).filter(function (x) { return !x.off; }); }
  function evolvePosition(rng, p, tuning, change) {
    var P = (tuning.events || {}).positionEvolution || {};
    var pos = p.position, have = (p.positions || [pos]).slice();
    if (have.indexOf(pos) < 0) have.unshift(pos);
    var prefs = {
      C: ['1B', '3B', 'LF'], '1B': ['3B', 'LF', 'RF', '2B'], '2B': ['SS', '3B', '1B'],
      '3B': ['LF', 'RF', 'CF'], SS: ['2B', '3B', '1B'],
      RF: ['CF', 'LF'], CF: ['LF', 'RF'], LF: ['CF', 'RF'],
      DH: ['1B', 'LF', 'RF']
    };
    var pool = (prefs[pos] || []).filter(function (x) { return x !== pos && M('create').positionIds(tuning).indexOf(x) >= 0; });
    var speed = p.stats && p.stats.speed;
    if (pos === 'RF' && typeof speed === 'number' && speed < (P.centerSpeed || 52)) pool.reverse();
    var fresh = pool.filter(function (x) { return have.indexOf(x) < 0; });
    var to = null;
    if (change && pos === 'C' && p.age >= (P.catcherAge || 30)) to = '1B';
    else if (change && pos === '3B') to = fresh[0] || pool[0]; // 이동하는 3루수에게 우선 새 외야 주포지션
    else if (fresh.length) to = fresh[0];
    else if (change && pool.length) to = pool[rng.int(0, pool.length - 1)];
    if (!to) return { player: p, to: null };
    if (have.indexOf(to) < 0) have.push(to);
    var out = Object.assign({}, p, { positions: have });
    if (change) out.position = to;
    return { player: out, to: to };
  }
  // effects의 선수 효과 적용 → { player(새 객체), log }. ctx: { seasonNo }
  function applyPlayer(rng, player, effects, tuning, ctx) {
    var C = M('create'), G = M('growth');
    var p = Object.assign({}, player), log = {};
    effects = effects || {};
    if (has(effects, 'grow')) {
      var pts = rangeValue(rng, effects.grow);
      if (pts) {
        var before = C.overall(p, tuning);
        var g = G.applyPoints(rng, p, pts, tuning);
        p = Object.assign(g.player, { name: player.name });
        log.grow = C.overall(p, tuning) - before;
      }
    }
    if (effects.life === 'marry' && !(p.life && p.life.married)) { p.life = Object.assign({ married: false, children: 0 }, p.life, { married: true }); log.life = 'marry'; }
    if (effects.life === 'child') { var L = Object.assign({ married: false, children: 0 }, p.life); L.children = Math.min(5, (L.children || 0) + 1); p.life = L; log.life = 'child'; }
    if (p.role !== 'P' && (effects.posAdd || effects.posChange)) {
      var beforeGroups = C.positionGroups(p);
      if (effects.posAdd) { var added = evolvePosition(rng, p, tuning, false); p = added.player; if (added.to) log.posAdd = added.to; }
      if (effects.posChange) { var moved = evolvePosition(rng, p, tuning, true); p = moved.player; if (moved.to) log.posChange = moved.to; }
      var groups = C.positionGroups(p).filter(function (x) { return beforeGroups.indexOf(x) < 0; });
      if (groups.length) log.positionGroups = groups;
    }
    if (effects.proleChange && p.role !== 'B') {
      var roles = C.roleIds(tuning).filter(function (x) { return x !== p.prole && (p.role !== 'TW' || x === 'SP' || x === 'OP'); });
      var want = typeof effects.proleChange === 'string'
        ? (roles.indexOf(effects.proleChange) >= 0 ? effects.proleChange : null)
        : C.rollPitchRole(rng, tuning, roles);
      if (want) { p.prole = want; p.prefRole = want; if (p.roleMode !== 'auto') p.roleMode = 'manual'; log.proleChange = want; }
    }
    if (effects.pitchAdd && p.role !== 'B') {
      var P = tuning.pitches, list = (p.pitches || []).map(function (x) { return Object.assign({}, x); });
      if (activePitches({ pitches: list }).length < P.max) {
        var pool = P.list.filter(function (x) { return x.w > 0 && !list.some(function (y) { return y.id === x.id && !y.off; }); });
        if (pool.length) {
          var pick = pool[rng.weighted(pool.map(function (x) { return x.w; }))];
          var lv = rng.int(P.lvMin, P.lvMax - 10), old = list.filter(function (y) { return y.id === pick.id; })[0];
          if (old) { old.off = false; old.lv = Math.max(old.lv, lv); } else list.push({ id: pick.id, lv: lv, off: false });
          p.pitches = list; log.pitchAdd = pick.id;
        }
      }
    }
    if (effects.pitchHurt && p.role !== 'B') {
      var lst = (p.pitches || []).map(function (x) { return Object.assign({}, x); });
      var cands = lst.filter(function (x, i) { return i > 0 && !x.off; });
      if (cands.length && activePitches({ pitches: lst }).length > 2) {
        var hurt = cands[rng.int(0, cands.length - 1)];
        var drop = rangeValue(rng, effects.pitchHurt.drop || [8, 15]);
        hurt.lv = Math.max(1, hurt.lv - drop); hurt.off = true;
        p.pitches = lst; log.pitchHurt = { id: hurt.id, drop: drop };
      }
    }
    if (effects.abroad && LEAGUES.indexOf(effects.abroad) >= 0 && !p.abroad) { p.moving = { to: effects.abroad, season: (ctx && ctx.seasonNo) || 0 }; log.abroad = effects.abroad; }
    // 트레이드(시즌 중 바로 팀 이동, 기록은 팀별로 나뉨) / FA(시즌 끝나고 이동) / FA 자격 사용 표시
    if (effects.trade && !p.abroad && !p.moving && ctx && Array.isArray(ctx.teamIds) && p.teamId) {
      var others = ctx.teamIds.filter(function (t) { return t !== p.teamId; });
      if (others.length) {
        var tt = others[rng.int(0, others.length - 1)];
        p.teamId = tt; p.history = (p.history || []).concat([{ team: tt, season: ctx.seasonNo || 1, how: 'trade' }]);
        log.trade = tt;
      }
    }
    if (effects.fa && !p.abroad && !p.moving) { p.moving = { to: 'fa', season: (ctx && ctx.seasonNo) || 0 }; log.fa = true; }
    if (effects.faMark && ctx && typeof ctx.domSeasons === 'number') p.faAt = ctx.domSeasons + 1;
    if (effects.returnHome && p.abroad) { p.moving = { to: 'home', season: (ctx && ctx.seasonNo) || 0 }; log.returnHome = true; }
    return { player: p, log: log };
  }

  // 경기 하나가 지날 때 결장 경기 수를 줄인다
  function tickGame(status) {
    var s = Object.assign({}, status);
    if (s.suspend > 0) s.suspend--;
    if (s.injury) { s.injury = s.injury.games > 1 ? { games: s.injury.games - 1, drop: s.injury.drop } : null; }
    return s;
  }

  function unavailable(status) { return !!(status.suspend > 0 || (status.injury && status.injury.games > 0)); }

  // 이벤트 표 검사(잘못된 키·값을 빌드·검사 단계에서 잡는다)
  function validateTable(table) {
    var errors = [], ids = Object.create(null);
    if (!table || !Array.isArray(table.events)) return ['events array missing'];
    table.events.forEach(function (ev, i) {
      var at = 'events[' + i + ']';
      if (!ev || typeof ev.id !== 'string' || !/^[a-z0-9_]+$/.test(ev.id)) { errors.push(at + ': id'); return; }
      if (ids[ev.id]) errors.push(at + ': duplicate id ' + ev.id);
      ids[ev.id] = true;
      if (['fixed', 'play', 'choice'].indexOf(ev.kind) < 0) errors.push(ev.id + ': kind');
      if (ev.art != null && typeof ev.art !== 'string') errors.push(ev.id + ': art');
      if (!Array.isArray(ev.phases) || !ev.phases.length || ev.phases.some(function (p) { return PHASES.indexOf(p) < 0; })) errors.push(ev.id + ': phases');
      if (ev.when && ev.when.role && ['P', 'B', 'TW'].indexOf(ev.when.role) < 0) errors.push(ev.id + ': role');
      var checkEffects = function (eff, where) {
        if (!eff || typeof eff !== 'object') { errors.push(where + ': effects'); return; }
        Object.keys(eff).forEach(function (k) { if (EFFECT_KEYS.indexOf(k) < 0) errors.push(where + ': unknown effect ' + k); });
        if (eff.abroad && LEAGUES.indexOf(eff.abroad) < 0) errors.push(where + ': abroad league');
        if (eff.life && ['marry', 'child'].indexOf(eff.life) < 0) errors.push(where + ': life');
      };
      if (ev.kind === 'choice') {
        if (!Array.isArray(ev.choices) || ev.choices.length < 2 || ev.choices.length > 3) errors.push(ev.id + ': choices');
        else ev.choices.forEach(function (c, ci) {
          var cw = ev.id + '.choices[' + ci + ']';
          if (!c || typeof c.id !== 'string' || !/^[a-z0-9_]+$/.test(c.id) || typeof c.label !== 'string' || !c.label) { errors.push(cw + ': id/label'); return; }
          if (!Array.isArray(c.results) || !c.results.length) { errors.push(cw + ': results'); return; }
          c.results.forEach(function (r, ri) {
            if (!r || !(typeof r.w === 'number' && r.w > 0) || typeof r.text !== 'string') errors.push(cw + '.results[' + ri + ']');
            else checkEffects(r.effects || {}, cw + '.results[' + ri + ']');
          });
        });
      }
      if (ev.kind === 'fixed') checkEffects(ev.effects, ev.id);
      if (ev.kind === 'play') {
        if (!ev.moment || typeof ev.moment.type !== 'string') errors.push(ev.id + ': moment');
        if (!ev.outcomes || !has(ev.outcomes, ev.defaultOutcome)) errors.push(ev.id + ': defaultOutcome');
        else Object.keys(ev.outcomes).forEach(function (k) { checkEffects(ev.outcomes[k], ev.id + '.' + k); });
      }
    });
    return errors;
  }

  return {
    STATUS_KEYS: STATUS_KEYS, PHASES: PHASES, PLAYER_KEYS: PLAYER_KEYS, LEAGUES: LEAGUES,
    applyPlayer: applyPlayer, activePitches: activePitches, evolvePosition: evolvePosition, choiceOf: choiceOf,
    initialStatus: initialStatus, planEvents: planEvents, eligible: eligible, pickEvent: pickEvent,
    applyEffects: applyEffects, resolveEvent: resolveEvent, tickGame: tickGame, unavailable: unavailable,
    validateTable: validateTable
  };
});;
/* 선수 키우기 core — 시즌 결산·누적 기록실 (DOM·실명 참조 없음)
   한 시즌 = 한 줄. 줄 안에 나이·종합·능력치, 정규시즌(bat·pit), 가을야구(post), 팀별 기록(parts), 구종(pitches)을 둔다.
   wRC+·WAR·ERA+·FIP처럼 리그 환경이 필요한 값은 엔진(기존 기록실 계산 함수)이 넘긴다.
   기록 칸은 리그 기록실 양식(타자: 경기·타석·타수·득점·안타…, 투수: 경기·승·패·세이브·홀드·이닝…)을 따른다. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.records = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STAT_KEYS = { P: ['control', 'stuff', 'velo'], B: ['contact', 'power', 'speed'] };
  // 저장하는 누적 값(엔진 기록 칸)
  var BAT_RAW = ['g', 'pa', 'ab', 'h', 'd2', 'd3', 'hr', 'rbi', 'r', 'sb', 'cs', 'bb', 'hbp', 'sf', 'sh', 'so', 'gidp'];
  var PIT_RAW = ['g', 'gs', 'outs', 'w', 'l', 'sv', 'hld', 'bs', 'svo', 'er', 'r', 'so', 'bb', 'hbp', 'h', 'hr', 'pc', 'tbf', 'cg', 'sho', 'nh', 'pg'];
  var BAT_ADV = ['wrcPlus', 'war'], PIT_ADV = ['eraPlus', 'war', 'fip'];
  // 화면 기록 칸(순서대로). 앞쪽은 리그 공식 기록실 기본기록 순서(타자: 타율·경기·타석·타수·득점·안타·2루타·3루타·홈런·루타·타점,
  //   투수: 평균자책·경기·승·패·세이브·홀드·승률·이닝·피안타·피홈런·사사구·탈삼진·WHIP), 뒤쪽은 세부·추가 항목.
  var BAT_COLS = ['avg', 'g', 'pa', 'ab', 'r', 'h', 'd2', 'd3', 'hr', 'tb', 'rbi', 'sb', 'bb', 'so', 'obp', 'slg', 'ops', 'babip', 'wrcPlus', 'war'];
  var PIT_COLS = ['era', 'g', 'w', 'l', 'sv', 'hld', 'wpct', 'ip', 'h', 'hr', 'bbhbp', 'so', 'whip', 'gs', 'k9', 'kbb', 'fip', 'eraPlus', 'war'];
  // 보직 묶음별로 눈여겨볼 칸(선발: 선발 등판·승·패·이닝 / 중간계투: 홀드 / 마무리: 세이브)
  var ROLE_KEYS = { '선발': ['gs', 'w', 'l', 'ip'], '중간계투': ['hld'], '마무리': ['sv'] };
  var LABELS = {
    season: '시즌', age: '나이', ovr: '종합', team: '소속',
    g: '경기', pa: '타석', ab: '타수', r: '득점', h: '안타', d2: '2루타', d3: '3루타', hr: '홈런', rbi: '타점', sb: '도루', bb: '볼넷', so: '삼진',
    tb: '루타', avg: '타율', obp: '출루율', slg: '장타율', ops: 'OPS', babip: 'BABIP', wrcPlus: 'wRC+', war: 'WAR',
    gs: '선발', w: '승', l: '패', wpct: '승률', sv: '세이브', hld: '홀드', ip: '이닝', era: '평균자책', bbhbp: '사사구', k9: 'K/9', kbb: 'K/BB', whip: 'WHIP', fip: 'FIP', eraPlus: 'ERA+'
  };
  var PIT_LABEL = { h: '피안타', hr: '피홈런', so: '탈삼진' };

  function num(v) { return typeof v === 'number' && Number.isFinite(v) ? v : 0; }
  function round(v, d) { var m = Math.pow(10, d); return Math.round(v * m) / m; }
  function sides(role) { return role === 'TW' ? ['B', 'P'] : [role === 'P' ? 'P' : 'B']; }
  function label(key, side) { return (side === 'P' && PIT_LABEL[key]) || LABELS[key] || key; }
  function columns(side) { return (side === 'P' ? PIT_COLS : BAT_COLS).slice(); }
  function roleKeys(group) { return (ROLE_KEYS[group] || []).slice(); }

  // 타자 누적 → 비율 (BABIP = (안타−홈런) / (타수−삼진−홈런+희생플라이))
  function batterRates(line) {
    var ab = num(line.ab), h = num(line.h), bb = num(line.bb), hbp = num(line.hbp), sf = num(line.sf), hr = num(line.hr), so = num(line.so);
    var tb = h + num(line.d2) + 2 * num(line.d3) + 3 * hr;
    var obpDen = ab + bb + hbp + sf, babipDen = ab - so - hr + sf;
    var avg = ab ? h / ab : 0, obp = obpDen ? (h + bb + hbp) / obpDen : 0, slg = ab ? tb / ab : 0;
    return {
      tb: tb, avg: round(avg, 3), obp: round(obp, 3), slg: round(slg, 3), ops: round(obp + slg, 3),
      babip: babipDen > 0 ? round((h - hr) / babipDen, 3) : null
    };
  }

  // 투수 누적 → 비율. 이닝은 아웃카운트로 받는다.
  function pitcherRates(line) {
    var outs = num(line.outs), ip = outs / 3, bb = num(line.bb), so = num(line.so), dec = num(line.w) + num(line.l);
    return {
      ip: Math.floor(outs / 3) + (outs % 3) / 10, // 표기용 6.2 = 6⅔
      era: ip ? round(num(line.er) * 9 / ip, 2) : null,
      whip: ip ? round((bb + num(line.h)) / ip, 2) : null,
      k9: ip ? round(so * 9 / ip, 2) : null,
      kbb: bb ? round(so / bb, 2) : null,
      wpct: dec ? round(num(line.w) / dec, 3) : null,
      bbhbp: bb + num(line.hbp)
    };
  }

  function pickRaw(src, keys, adv) {
    var o = {};
    keys.forEach(function (k) { o[k] = Math.max(0, Math.floor(num(src && src[k]))); });
    adv.forEach(function (k) { o[k] = src && typeof src[k] === 'number' && Number.isFinite(src[k]) ? src[k] : null; });
    return o;
  }
  function batBlock(src) { var b = pickRaw(src, BAT_RAW, BAT_ADV); return Object.assign(b, batterRates(b)); }
  function pitBlock(src) { var p = pickRaw(src, PIT_RAW, PIT_ADV); return Object.assign(p, pitcherRates(p)); }
  function pitchBlock(src, ids) {
    var out = {};
    if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
    Object.keys(src).slice(0, 12).forEach(function (id) {
      var x = src[id];
      if (ids && ids.indexOf(id) < 0) return;
      if (!x || typeof x !== 'object' || !(num(x.n) > 0)) return;
      out[id] = { n: Math.floor(num(x.n)), v: Math.floor(num(x.v)) };
    });
    return out;
  }
  // 구종별 평균 구속·구사율(많이 던진 순)
  function pitchMix(pitches) {
    var total = 0, keys = Object.keys(pitches || {});
    keys.forEach(function (id) { total += num(pitches[id].n); });
    return keys.map(function (id) {
      var x = pitches[id];
      return { id: id, n: x.n, share: total ? round(x.n / total * 100, 1) : 0, velo: x.n ? round(x.v / x.n, 1) : null };
    }).sort(function (a, b) { return b.n - a.n; });
  }

  function used(block, side) { return side === 'P' ? num(block && block.g) > 0 : num(block && block.pa) > 0; }

  // 시즌 한 줄 만들기. player는 결산 직전(그 시즌 나이·능력치), ovr은 create.overall 값.
  // line: 엔진 seasonLine() 결과 { bat, pit, pitches, post: { bat, pit, pitches }, parts: [{ team, bat, pit }] }
  function seasonRow(season, player, ovr, line, extra) {
    line = line || {}; extra = extra || {};
    var role = player.role, s = player.stats || {};
    var row = { season: season, age: player.age, ovr: ovr, role: role, team: extra.team || player.teamId || null, stats: {} };
    sides(role).forEach(function (side) { STAT_KEYS[side].forEach(function (k) { row.stats[k] = num(s[k]); }); });
    if (player.prole) row.prole = player.prole;
    if (player.position) row.position = player.position;
    row.bat = batBlock(line.bat);
    row.pit = pitBlock(line.pit);
    row.pitches = pitchBlock(line.pitches);
    var post = line.post || {};
    row.post = { bat: batBlock(post.bat), pit: pitBlock(post.pit), pitches: pitchBlock(post.pitches) };
    row.parts = (Array.isArray(line.parts) ? line.parts : []).slice(0, 6).map(function (pt) {
      return { team: typeof pt.team === 'string' ? pt.team : null, bat: batBlock(pt.bat), pit: pitBlock(pt.pit) };
    });
    if (extra.award) row.award = String(extra.award).slice(0, 40);
    if (typeof extra.rank === 'number') row.rank = extra.rank;
    if (extra.champ) row.champ = true;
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

  // 통산 합계(정규시즌 / which='post'면 가을야구). wRC+·ERA+·FIP는 타석·아웃 가중 평균, WAR는 합.
  function totals(records, which) {
    var bat = {}, pit = {}, pitches = {}, wPa = 0, wrc = 0, wOut = 0, erap = 0, fipW = 0, fOut = 0, warB = 0, warP = 0;
    BAT_RAW.forEach(function (k) { bat[k] = 0; });
    PIT_RAW.forEach(function (k) { pit[k] = 0; });
    (records || []).forEach(function (r) {
      var src = which === 'post' ? (r.post || {}) : r;
      var b = src.bat || {}, p = src.pit || {};
      BAT_RAW.forEach(function (k) { bat[k] += num(b[k]); });
      PIT_RAW.forEach(function (k) { pit[k] += num(p[k]); });
      if (typeof b.wrcPlus === 'number') { wrc += b.wrcPlus * num(b.pa); wPa += num(b.pa); }
      if (typeof p.eraPlus === 'number') { erap += p.eraPlus * num(p.outs); wOut += num(p.outs); }
      if (typeof p.fip === 'number') { fipW += p.fip * num(p.outs); fOut += num(p.outs); }
      warB += num(b.war); warP += num(p.war);
      Object.keys(src.pitches || {}).forEach(function (id) {
        var d = pitches[id] || (pitches[id] = { n: 0, v: 0 });
        d.n += num(src.pitches[id].n); d.v += num(src.pitches[id].v);
      });
    });
    var B = Object.assign(bat, batterRates(bat), { wrcPlus: wPa ? Math.round(wrc / wPa) : null, war: round(warB, 2) });
    var P = Object.assign(pit, pitcherRates(pit), { eraPlus: wOut ? Math.round(erap / wOut) : null, fip: fOut ? round(fipW / fOut, 2) : null, war: round(warP, 2) });
    return { bat: B, pit: P, pitches: pitches, seasons: (records || []).length };
  }

  // 화면 표시용 숫자 서식은 이 함수 하나로 모은다. 비율 스탯은 관례 자릿수를 끝자리 0까지 유지한다(0.650, 2.30).
  //   셋째 자리: 타율·출루율·장타율·OPS·BABIP·승률 / 둘째 자리: 평균자책·WHIP·FIP·K/9·K/BB / 첫째 자리: 경기차
  //   WAR(둘째 자리)·wRC+·ERA+(정수)·구사율·구속(첫째 자리)은 사용자 확인으로 지금 표시 유지(PENDING_FMT).
  var RATE_DIGITS = { avg: 3, obp: 3, slg: 3, ops: 3, babip: 3, pct: 3, wpct: 3, era: 2, whip: 2, fip: 2, k9: 2, kbb: 2, gb: 1 };
  //   이닝은 '6 2/3' 형식(사용자 확인). 저장값은 6.2 표기(정수 이닝 + 아웃 수/10).
  var PENDING_FMT = { war: 2 };
  // 낮을수록 좋은 기록(증감 색 반전: 빨강은 늘 '좋아짐'). 투수와 타자가 같은 키를 쓰므로 쪽별로 나눈다.
  var LOWER_BETTER = { P: { era: 1, whip: 1, fip: 1, l: 1, h: 1, hr: 1, bbhbp: 1, bb: 1, er: 1, r: 1 }, B: { so: 1, cs: 1, gidp: 1 } };
  function lowerBetter(key, side) { var m = LOWER_BETTER[side === 'P' ? 'P' : 'B']; return Object.prototype.hasOwnProperty.call(m, key); }
  function ipOuts(v) { var w = Math.floor(v + 1e-9); return w * 3 + Math.round((v - w) * 10); }
  function ipText(outs) {
    var w = Math.floor(outs / 3), f = outs % 3;
    return f ? (w ? w + ' ' : '') + f + '/3' : String(w);
  }
  function format(key, v) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return '-';
    if (key === 'ip') return ipText(ipOuts(Math.abs(v)));
    var d = Object.prototype.hasOwnProperty.call(RATE_DIGITS, key) ? RATE_DIGITS[key]
      : Object.prototype.hasOwnProperty.call(PENDING_FMT, key) ? PENDING_FMT[key] : null;
    return d == null ? String(v) : v.toFixed(d);
  }

  // 한 시즌의 소속 팀 목록(시즌 중 이적이면 여러 팀, 순서대로)
  function rowTeams(row) {
    var out = [];
    (row && Array.isArray(row.parts) ? row.parts : []).forEach(function (pt) { if (pt.team && out.indexOf(pt.team) < 0) out.push(pt.team); });
    if (!out.length && row && row.team) out.push(row.team);
    return out;
  }

  // ---- 타이틀(수상 일지) ----
  //  리그 1위 기록은 엔진이 다른 선수 시즌 순위를 따로 두지 않으므로 '그 시즌 리그 1위 추정값'과 비교한다.
  //  비율·누적 기록은 그 시즌 리그 환경(엔진이 돌린 내 팀 경기 양 팀 누적)에 실제 리그 1위/평균 배율을 곱하고,
  //  다승·세이브·홀드·도루·승률은 리그별 고정 추정값을 경기 수로 맞춘다. 숫자는 tuning.titles(모두 추정).
  var TITLES = [
    { id: 'avg', label: '타격왕', side: 'B', kind: 'rate' },
    { id: 'hr', label: '홈런왕', side: 'B', kind: 'count', per: 'hrPa' },
    { id: 'rbi', label: '타점왕', side: 'B', kind: 'count', per: 'rbiPa' },
    { id: 'r', label: '득점왕', side: 'B', kind: 'count', per: 'rPa' },
    { id: 'h', label: '최다안타', side: 'B', kind: 'count', per: 'hPa' },
    { id: 'sb', label: '도루왕', side: 'B', kind: 'fixed' },
    { id: 'obp', label: '출루율왕', side: 'B', kind: 'rate' },
    { id: 'slg', label: '장타율왕', side: 'B', kind: 'rate' },
    { id: 'w', label: '다승왕', side: 'P', kind: 'fixed' },
    { id: 'era', label: '평균자책점왕', side: 'P', kind: 'rate', low: true },
    { id: 'so', label: '탈삼진왕', side: 'P', kind: 'count', per: 'kTbf' },
    { id: 'sv', label: '세이브왕', side: 'P', kind: 'fixed' },
    { id: 'hld', label: '홀드왕', side: 'P', kind: 'fixed' },
    { id: 'wpct', label: '승률왕', side: 'P', kind: 'fixed' }
  ];
  var TITLE_BY = {};
  TITLES.forEach(function (t) { TITLE_BY[t.id] = t; });
  function titleLabel(id) { return TITLE_BY[id] ? TITLE_BY[id].label : ''; }
  function titleIds() { return TITLES.map(function (t) { return t.id; }); }

  // 리그 환경 비율(엔진 누적이 적으면 기본값)
  function envRates(env, TT) {
    var d = TT.envDefault, b = env && env.bat, p = env && env.pit, out = Object.assign({}, d);
    if (b && num(b.pa) >= TT.minEnvPa) {
      var r = batterRates(b), pa = num(b.pa);
      out.avg = r.avg; out.obp = r.obp; out.slg = r.slg;
      out.hrPa = num(b.hr) / pa; out.rbiPa = num(b.rbi) / pa; out.rPa = num(b.r) / pa; out.hPa = num(b.h) / pa;
    }
    if (p && num(p.outs) >= TT.minEnvOuts && num(p.tbf) > 0) { out.era = num(p.er) * 27 / num(p.outs); out.kTbf = num(p.so) / num(p.tbf); }
    return out;
  }
  // 그 시즌 리그 1위 추정값 { id: 값 }. 리그에 없는 타이틀(예: 미국 홀드·승률)은 빠진다.
  function titleLeaders(rng, TT, o) {
    var lg = o.league || 'kbo', games = num(o.games) || TT.baseGames, env = envRates(o.env, TT), out = {};
    var fixed = TT.fixed[lg] || TT.fixed.kbo, std = num(TT.std[lg]) || TT.baseGames;
    TITLES.forEach(function (t) {
      var z = Math.max(-2, Math.min(2, rng.normal(0, 1))), wob = 1 + TT.spread * z;
      if (t.kind === 'rate') out[t.id] = env[t.id] * TT.rate[t.id] * wob;
      else if (t.kind === 'count') { var c = TT.count[t.id]; out[t.id] = env[t.per] * c[0] * c[1] * games / TT.baseGames * wob; }
      else if (fixed[t.id]) { var f = fixed[t.id]; out[t.id] = t.id === 'wpct' ? f[0] + f[1] * z : f[0] * games / std + f[1] * z; }
    });
    return out;
  }
  // 한 시즌 줄(정규시즌 기록)로 딴 타이틀 id 목록. o: { rng, tuning(tuning.titles), league, games, env }
  function judgeTitles(row, o) {
    var TT = o.tuning, games = num(o.games) || TT.baseGames, lead = titleLeaders(o.rng, TT, o), won = [];
    var b = row.bat || {}, p = row.pit || {}, mine = sides(row.role);
    TITLES.forEach(function (t) {
      if (mine.indexOf(t.side) < 0 || !(t.id in lead)) return;
      var blk = t.side === 'P' ? p : b, v = blk[t.id], L = lead[t.id];
      if (typeof v !== 'number' || !Number.isFinite(v)) return;
      if (t.kind === 'rate') {
        var qual = t.side === 'P' ? num(p.outs) >= TT.qualOuts * games : num(b.pa) >= TT.qualPa * games;
        if (!qual) return;
        if (t.low ? v <= L : v >= L) won.push(t.id);
        return;
      }
      if (t.id === 'wpct' && num(p.w) < TT.wpctMinW) return;
      if (v > 0 && v >= L) won.push(t.id);
    });
    return won;
  }

  // 그 시즌 줄의 마일스톤(비고에 붙는 대기록). 타이틀 id별로 돌려준다.
  function seasonMarks(row, ids) {
    var b = row.bat || {}, p = row.pit || {}, m = {};
    function put(id, txt) { if (ids.indexOf(id) >= 0) (m[id] = m[id] || []).push(txt); }
    if (num(b.hr) >= 40) put('hr', Math.floor(num(b.hr) / 10) * 10 + '홈런');
    if (num(b.h) >= 200) put('h', '200안타');
    if (num(b.avg) >= 0.4) put('avg', '4할 타율');
    if (num(b.sb) >= 50) put('sb', '50도루');
    if (num(b.rbi) >= 130) put('rbi', Math.floor(num(b.rbi) / 10) * 10 + '타점');
    if (num(p.w) >= 20) put('w', '20승');
    if (typeof p.era === 'number' && p.era < 2) put('era', p.era < 1 ? '0점대 평균자책점' : '1점대 평균자책점');
    if (num(p.so) >= 200) put('so', Math.floor(num(p.so) / 100) * 100 + '탈삼진');
    if (num(p.sv) >= 40) put('sv', '40세이브');
    if (num(p.hld) >= 30) put('hld', '30홀드');
    if (['avg', 'hr', 'rbi'].every(function (k) { return ids.indexOf(k) >= 0; })) ['avg', 'hr', 'rbi'].forEach(function (k) { put(k, '타격 3관왕'); });
    if (['w', 'era', 'so'].every(function (k) { return ids.indexOf(k) >= 0; })) ['w', 'era', 'so'].forEach(function (k) { put(k, '투수 3관왕'); });
    return m;
  }
  function nth(n, what) { return (n === 1 ? '첫 ' : n + '번째 ') + what; }

  // 수상 일지: 기록실 줄 순서대로 [{ season, age, team, league, title, note, est }].
  //  타이틀(row.titles)과 노히트노런·퍼펙트게임(정규시즌·가을야구 각각). 횟수는 통산 누적.
  function awardLog(records) {
    var cnt = {}, out = [];
    function bump(k) { cnt[k] = (cnt[k] || 0) + 1; return cnt[k]; }
    (records || []).forEach(function (r) {
      var ids = Array.isArray(r.titles) ? r.titles.filter(function (id) { return TITLE_BY[id]; }) : [];
      var marks = seasonMarks(r, ids);
      function push(title, notes) { out.push({ season: r.season, age: r.age, team: r.team || null, league: r.league || null, title: title, note: notes.join(' · '), est: !!r.titlesEst }); }
      ids.forEach(function (id) {
        var notes = [nth(bump('t:' + id), TITLE_BY[id].label)].concat(marks[id] || []);
        if (r.titlesEst) notes.push('지난 기록으로 판정');
        push(TITLE_BY[id].label, notes);
      });
      [['pit', ''], ['post', ' (가을야구)']].forEach(function (src) {
        var p = src[0] === 'post' ? (r.post && r.post.pit) || {} : r.pit || {};
        var pg = Math.min(num(p.pg), num(p.nh)), nh = num(p.nh) - pg;
        for (var i = 0; i < nh; i++) push('노히트노런', [nth(bump('nh'), '노히트노런') + src[1]]);
        for (var j = 0; j < pg; j++) push('퍼펙트게임', [nth(bump('pg'), '퍼펙트게임') + src[1]]);
      });
    });
    return out;
  }
  // 기록실 시즌 줄 비고: 그 시즌 타이틀과 노히트노런·퍼펙트게임(which: 'reg' | 'post')
  function rowNote(row, which) {
    var parts = [];
    var p = which === 'post' ? (row.post && row.post.pit) || {} : row.pit || {};
    if (which !== 'post' && Array.isArray(row.titles)) row.titles.forEach(function (id) { if (TITLE_BY[id]) parts.push(TITLE_BY[id].label); });
    var pg = Math.min(num(p.pg), num(p.nh)), nh = num(p.nh) - pg;
    if (nh) parts.push('노히트노런' + (nh > 1 ? ' ' + nh + '회' : ''));
    if (pg) parts.push('퍼펙트게임' + (pg > 1 ? ' ' + pg + '회' : ''));
    return parts.join(' · ');
  }

  return {
    format: format, lowerBetter: lowerBetter, ipOuts: ipOuts, ipText: ipText, RATE_DIGITS: RATE_DIGITS, PENDING_FMT: PENDING_FMT,
    columns: columns, roleKeys: roleKeys, label: label, sides: sides, batterRates: batterRates, pitcherRates: pitcherRates, pitchMix: pitchMix,
    rowTeams: rowTeams, seasonRow: seasonRow, appendSeason: appendSeason, totals: totals, used: used,
    batBlock: batBlock, pitBlock: pitBlock, pitchBlock: pitchBlock,
    BAT_RAW: BAT_RAW, PIT_RAW: PIT_RAW, STAT_KEYS: STAT_KEYS,
    TITLES: TITLES, titleLabel: titleLabel, titleIds: titleIds, titleLeaders: titleLeaders, judgeTitles: judgeTitles, awardLog: awardLog, rowNote: rowNote, envRates: envRates
  };
});;
/* 선수 키우기 core — 고유 기술 획득 (DOM·실명 참조 없음)
   카탈로그(career/data/skills.json)의 항목: { id, tooltip, effect, unique, fit: { role, types?, min?: {능력치: 값} } }
   기술 이름은 데이터에 없다. 화면에는 '[해당 선수명] 고유 기술'로만 보인다(displayName).
   잘 성장했을 때(canGrant) 맞는 기술 중 1개를 랜덤으로 얻는다. 같은 파일에 특성 슬롯(70·80·85) 계산도 있다.
   고른 화면은 없다. 고유 기술은 tuning.skills.maxUnique개까지(기본 1). */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.skills = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SUFFIX = ' 고유 기술', NAME_MAX = 20;

  // 표시 이름: '[선수명] 고유 기술'. 기술마다 이름을 두지 않는다.
  function displayName(ownerName) {
    var n = typeof ownerName === 'string' ? ownerName.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '';
    return (n || '선수') + SUFFIX;
  }

  // '잘 성장했을 때' 판정.
  //  특성 슬롯을 쓰는 판(실명판)은 최고 종합(ctx.peak) 기준으로 아래 넷 중 하나(사용자 12-13).
  //   85 이상 찍은 시즌에 우승 / 우승한 뒤 나중에 85 이상 / 85 이상 찍은 뒤 나중에 우승 / 우승 없이 90 이상
  //   → 최고 종합 uniqueOverall(90) 이상, 또는 최고 종합 uniqueChampOverall(85) 이상 + 우승 경험(ctx.everChamp).
  //  특성을 쓰지 않는 판(가명판)은 종합 tuning.skills.minOverall 이상 또는 우승일 때.
  function canGrant(ovr, hasAward, tuning, ctx) {
    var c = ctx || {};
    if (c.traitsOn) {
      var peak = Math.max(num(c.peak, 0), num(ovr, 0)), champ = !!hasAward || !!c.everChamp;
      return peak >= num(tuning.skills.uniqueOverall, 90) || (champ && peak >= num(tuning.skills.uniqueChampOverall, 85));
    }
    return ovr >= tuning.skills.minOverall || !!hasAward;
  }
  function num(v, d) { return typeof v === 'number' && Number.isFinite(v) ? v : d; }

  // ---- 특성 슬롯(시너지·고유 기술 제외 일반 특성) ----
  //  종합이 tuning.traits.thresholds(70·80·85)를 처음 넘을 때마다 1칸. 최고 종합(player.ovrPeak) 기준이라 나중에 떨어져도 칸은 남는다.
  function thresholds(tuning) { var t = tuning.traits && tuning.traits.thresholds; return Array.isArray(t) ? t.slice() : [70, 80, 85]; }
  function traitsEarned(player, tuning) {
    var peak = num(player && player.ovrPeak, 0);
    return thresholds(tuning).filter(function (t) { return peak >= t; }).length;
  }
  function traitsPending(player, tuning) {
    return Math.max(0, traitsEarned(player, tuning) - ((player && player.traits) || []).length);
  }
  // 후보 n개(기본 3)를 무작위로. pool: [{ name }] (이미 가진 특성은 뺀다)
  function traitOffer(rng, pool, player, tuning) {
    var owned = (player && player.traits) || [], n = num(tuning.traits && tuning.traits.offer, 3);
    var left = (pool || []).map(function (t) { return t.name; }).filter(function (nm, i, a) { return owned.indexOf(nm) < 0 && a.indexOf(nm) === i; });
    var out = [];
    while (out.length < n && left.length) out.push(left.splice(Math.floor(rng.next() * left.length), 1)[0]);
    return out;
  }
  // 특성 설명에서 시즌 계산용 평균 보정을 뽑는다(추정): 언급한 능력치마다 +2(최대 2개), 없으면 역할 주 능력치 +1씩.
  var MOD_WORDS = [[/컨택|안타/, 'contact', 'B'], [/파워|장타|홈런/, 'power', 'B'], [/주력|도루|주루/, 'speed', 'B'],
    [/구위|탈삼진|삼진/, 'stuff', 'P'], [/제구|볼넷/, 'control', 'P'], [/구속/, 'velo', 'P']];
  function traitMods(desc, side) {
    var d = typeof desc === 'string' ? desc : '', out = {}, n = 0;
    MOD_WORDS.forEach(function (w) { if (n < 2 && w[2] === side && w[0].test(d)) { out[w[1]] = w[1] === 'velo' ? 1 : 2; n++; } });
    if (!n) { if (side === 'P') { out.stuff = 1; out.control = 1; } else { out.contact = 1; out.power = 1; } }
    return out;
  }

  function indexById(catalog) {
    var m = Object.create(null);
    (catalog || []).forEach(function (s) { if (s && typeof s.id === 'string') m[s.id] = s; });
    return m;
  }

  function uniqueCount(player, catalog) {
    var byId = indexById(catalog);
    return (player.skills || []).filter(function (id) { return byId[id] && byId[id].unique; }).length;
  }

  function fits(skill, player, roleOnly) {
    var f = skill.fit || {};
    if (f.role && f.role !== player.role) return false;
    if (roleOnly) return true;
    if (Array.isArray(f.types) && f.types.length && f.types.indexOf(player.type) < 0) return false;
    if (f.min) {
      for (var k in f.min) {
        if (Object.prototype.hasOwnProperty.call(f.min, k) && !((player.stats[k] || 0) >= f.min[k])) return false;
      }
    }
    return true;
  }

  // 지금 얻을 수 있는 기술. 유형·최소 능력치까지 맞는 것이 없으면(fallbackRoleOnly) 역할만 맞는 것으로 넓힌다.
  function eligibleSkills(catalog, player, tuning) {
    var owned = player.skills || [], full = uniqueCount(player, catalog) >= tuning.skills.maxUnique;
    function pick(roleOnly) {
      return (catalog || []).filter(function (s) {
        return owned.indexOf(s.id) < 0 && !(s.unique && full) && fits(s, player, roleOnly);
      });
    }
    var list = pick(false);
    if (!list.length && tuning.skills.fallbackRoleOnly) list = pick(true);
    return list;
  }

  // 시즌 결산에서 부른다. ctx: { ovr, award }. 결과 { player(새 객체), granted: id|null }
  function grantRandom(rng, catalog, player, tuning, ctx) {
    var c = ctx || {};
    if (!canGrant(c.ovr, c.award, tuning, c)) return { player: player, granted: null };
    var list = eligibleSkills(catalog, player, tuning);
    if (!list.length || !rng.chance(tuning.skills.grantChance)) return { player: player, granted: null };
    var id = list[Math.floor(rng.next() * list.length)].id;
    return { player: Object.assign({}, player, { skills: (player.skills || []).concat([id]) }), granted: id };
  }

  return {
    displayName: displayName, canGrant: canGrant, fits: fits, eligibleSkills: eligibleSkills,
    grantRandom: grantRandom, uniqueCount: uniqueCount,
    traitThresholds: thresholds, traitsEarned: traitsEarned, traitsPending: traitsPending, traitOffer: traitOffer, traitMods: traitMods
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
/* 선수 키우기 core — 은퇴·커리어 저장·역대 선수·명예의 전당·영구 결번 (DOM·실명 참조 없음)
   기준값은 tuning.legacy 한곳(추정). 저장된 역대 선수 목록은 믿지 않고 항목마다 골라 범위를 확인한다.
   retireCheck(player, records, tuning) → { can, forced }
   summary(state, tuning, teamIds) → 커리어 요약(역대 선수 한 명)
   restoreList(raw, tuning, teamIds) → 검증한 목록 / retiredMap(list, teamIds) → { 팀: [번호] } */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.legacy = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  function M(name) {
    if (typeof module === 'object' && module.exports) return require('./' + name + '.js');
    return root.CareerCore[name];
  }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function num(v) { return typeof v === 'number' && Number.isFinite(v) ? v : 0; }
  function int(v, lo, hi, d) { return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d; }
  function fnum(v, lo, hi, d) { return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; }

  // 통산 기록에서 남길 항목(목록 크기를 줄인다)
  var KEEP = {
    bat: ['g', 'pa', 'ab', 'h', 'd2', 'd3', 'hr', 'rbi', 'r', 'sb', 'bb', 'so', 'avg', 'obp', 'slg', 'ops', 'babip', 'wrcPlus', 'war'],
    pit: ['g', 'gs', 'w', 'l', 'sv', 'hld', 'outs', 'ip', 'h', 'hr', 'bb', 'hbp', 'so', 'era', 'whip', 'k9', 'kbb', 'fip', 'eraPlus', 'war']
  };
  function pick(block) {
    var out = {};
    KEEP[block.__side].forEach(function (k) { if (typeof block[k] === 'number' && Number.isFinite(block[k])) out[k] = block[k]; });
    return out;
  }
  function keepBlock(side, b) { var x = Object.assign({}, b || {}); x.__side = side; return pick(x); }

  // 은퇴: minAge부터 직접 고를 수 있고, earlyAge 이후 오버롤이 earlyOvr 아래면 일찍 은퇴 가능.
  // forcedAge가 되거나 forcedOvrAge 이후 오버롤이 forcedOvr 아래면 더 뛸 수 없다.
  function retireCheck(player, records, tuning) {
    var R = tuning.legacy.retire, age = num(player.age), o = M('create').overall(player, tuning);
    var pro = (records || []).length;
    var forced = age >= R.forcedAge || (age >= R.forcedOvrAge && o < R.forcedOvr);
    var can = pro >= 1 && (forced || age >= R.minAge || (age >= R.earlyAge && o < R.earlyOvr));
    return { can: can, forced: pro >= 1 && forced, age: age, ovr: o };
  }

  // 국내 시즌을 뛴 팀(시즌 중 이적 포함). 해외 시즌(league)은 팀 없음.
  function teamsOf(records) {
    var seen = [];
    (records || []).forEach(function (r) {
      if (r.league) return;
      var parts = (r.parts || []).map(function (p) { return p.team; }).filter(Boolean);
      (parts.length ? parts : [r.team]).forEach(function (t) { if (t && seen.indexOf(t) < 0) seen.push(t); });
    });
    return seen;
  }

  function milestones(reg, L) {
    var out = [], ms = L.hof.milestones;
    Object.keys(ms.bat).forEach(function (k) { if (num(reg.bat[k]) >= ms.bat[k]) out.push({ side: 'bat', key: k, v: reg.bat[k], need: ms.bat[k] }); });
    Object.keys(ms.pit).forEach(function (k) { if (num(reg.pit[k]) >= ms.pit[k]) out.push({ side: 'pit', key: k, v: reg.pit[k], need: ms.pit[k] }); });
    return out;
  }

  // 커리어 요약. 명예의 전당: 통산 WAR 기준 또는 대기록 하나 이상 + 프로 시즌 수.
  // 영구 결번: 원클럽맨(국내에서 한 팀만, 해외 갔다가 같은 팀 복귀는 인정) + 명예의 전당 + 압도적 성적 + 그 팀 우승 1회 이상.
  function summary(state, tuning, teamIds) {
    var R = M('records'), L = tuning.legacy, pl = state.player, recs = state.records || [], P=M('perks');
    var reg = R.totals(recs), post = R.totals(recs, 'post');
    var war = Math.round((num(reg.bat.war) + num(reg.pit.war)) * 100) / 100;
    var teams = teamsOf(recs), dom = recs.filter(function (r) { return !r.league; });
    var champs = recs.filter(function (r) { return r.champ; }).length;
    var leagues = [];
    recs.forEach(function (r) { if (r.league && leagues.indexOf(r.league) < 0) leagues.push(r.league); });
    var count = {};
    dom.forEach(function (r) { if (r.team) count[r.team] = (count[r.team] || 0) + 1; });
    var main = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; })[0] || pl.teamId || null;
    var ms = milestones(reg, L);
    var side = pl.role === 'P' ? 'pit' : pl.role === 'TW' ? 'tw' : 'bat';
    var hof = recs.length >= L.hof.minSeasons && (war >= L.hof.war[side] || ms.length > 0);
    var oneClub = teams.length === 1 && dom.length >= L.retireNo.minTeamSeasons;
    var big = war >= L.retireNo.war[side] || ms.some(function (m) { return m.v >= m.need * L.retireNo.milestoneMul; });
    var teamChamps = recs.filter(function (r) { return r.champ && r.team === teams[0]; }).length;
    var retiredNo = hof && oneClub && big && teamChamps >= L.retireNo.champs && pl.number != null && teamIds.indexOf(teams[0]) >= 0
      ? { team: teams[0], number: pl.number } : null;
    return {
      cid: state.cid || null, name: pl.name, role: pl.role, prole: pl.prole || null, position: pl.position || null, number: pl.number,
      look: pl.look, team: main, teams: teams, leagues: leagues, seasons: recs.length, lastAge: pl.age,
      peakOvr: recs.reduce(function (m, r) { return Math.max(m, num(r.ovr)); }, 0),
      champs: champs, war: war, oneClub: oneClub, hof: hof, retiredNo: retiredNo,
      perks: P ? P.clean(state.perks) : {owned:[]},
      champList: recs.filter(function (r) { return r.champ; }).slice(-60).map(function (r) { return { season: r.season, league: r.league || null, team: r.team || null }; }),
      milestones: ms.map(function (m) { return m.side + ':' + m.key; }),
      reg: { bat: keepBlock('bat', reg.bat), pit: keepBlock('pit', reg.pit) },
      post: { bat: keepBlock('bat', post.bat), pit: keepBlock('pit', post.pit) }
    };
  }

  // ---- 저장된 목록 검증 ----
  var NAME_RE = /^[\p{L}\p{N} ]{1,12}$/u;
  var CID_RE = /^[a-z0-9-]{1,32}$/;
  function cleanBlock(side, b) {
    var out = {};
    if (!b || typeof b !== 'object') return out;
    KEEP[side].forEach(function (k) { if (has(b, k) && typeof b[k] === 'number' && Number.isFinite(b[k])) out[k] = fnum(b[k], -1e6, 1e6, 0); });
    return out;
  }
  // 우승 시즌 목록 { season, league(us·jp·없음=국내), team(구단 id 모양만 확인, 해외 구단 포함) }. 없으면 빈 목록(예전 저장)
  var TEAM_RE = /^[A-Za-z0-9_-]{1,40}$/;
  function cleanChamps(list) {
    return (Array.isArray(list) ? list : []).slice(0, 60).map(function (c) {
      if (!c || typeof c !== 'object') return null;
      var season = int(c.season, 1, 999, null);
      if (season == null) return null;
      return { season: season, league: c.league === 'us' || c.league === 'jp' ? c.league : null, team: typeof c.team === 'string' && TEAM_RE.test(c.team) ? c.team : null };
    }).filter(Boolean);
  }
  function restoreOne(x, tuning, teamIds) {
    var C = M('create');
    if (!x || typeof x !== 'object' || ['B', 'P', 'TW'].indexOf(x.role) < 0) return null;
    if (typeof x.name !== 'string' || !NAME_RE.test(x.name)) return null;
    var teams = Array.isArray(x.teams) ? x.teams.filter(function (t, i, a) { return teamIds.indexOf(t) >= 0 && a.indexOf(t) === i; }).slice(0, 12) : [];
    var number = C.cleanNumber(x.number, tuning);
    var hof = x.hof === true;
    var rn = x.retiredNo && typeof x.retiredNo === 'object' && hof && teamIds.indexOf(x.retiredNo.team) >= 0 && C.cleanNumber(x.retiredNo.number, tuning) != null
      ? { team: x.retiredNo.team, number: C.cleanNumber(x.retiredNo.number, tuning) } : null;
    var roles = (tuning.pitchRoles || []).map(function (r) { return r.id; }), pos = (tuning.positions || []).map(function (r) { return r.id; });
    return {
      cid: typeof x.cid === 'string' && CID_RE.test(x.cid) ? x.cid : null,
      name: x.name, role: x.role, prole: roles.indexOf(x.prole) >= 0 ? x.prole : null, position: pos.indexOf(x.position) >= 0 ? x.position : null,
      number: number, look: C.cleanLook(x.look, tuning, null), team: teamIds.indexOf(x.team) >= 0 ? x.team : null, teams: teams,
      leagues: Array.isArray(x.leagues) ? x.leagues.filter(function (l, i, a) { return (l === 'us' || l === 'jp') && a.indexOf(l) === i; }) : [],
      seasons: int(x.seasons, 0, 60, 0), lastAge: int(x.lastAge, 14, 60, 0), peakOvr: int(x.peakOvr, 0, 99, 0),
      champs: int(x.champs, 0, 60, 0), war: fnum(x.war, -100, 500, 0), oneClub: x.oneClub === true, hof: hof, retiredNo: rn,
      perks: M('perks') ? M('perks').clean(x.perks) : {owned:[]},
      champList: cleanChamps(x.champList),
      milestones: Array.isArray(x.milestones) ? x.milestones.filter(function (m) { return typeof m === 'string' && /^(bat|pit):[a-z0-9]{1,8}$/.test(m); }).slice(0, 10) : [],
      reg: { bat: cleanBlock('bat', x.reg && x.reg.bat), pit: cleanBlock('pit', x.reg && x.reg.pit) },
      post: { bat: cleanBlock('bat', x.post && x.post.bat), pit: cleanBlock('pit', x.post && x.post.pit) }
    };
  }
  function restoreList(raw, tuning, teamIds) {
    var list = raw && Array.isArray(raw.list) ? raw.list : [];
    return list.slice(-tuning.legacy.maxLegends).map(function (x) { return restoreOne(x, tuning, teamIds); }).filter(Boolean);
  }
  // 문자열(저장소 값) → 목록. 모양이 어긋나면 빈 목록.
  function parseList(str, tuning, teamIds) {
    if (!str) return [];
    var r = M('save').parse(str, tuning);
    return r.ok ? restoreList(r.value, tuning, teamIds) : [];
  }
  function serializeList(list, tuning) { return M('save').serialize({ v: 2, list: list.slice(-tuning.legacy.maxLegends) }, tuning); }
  // 같은 커리어(cid)는 한 번만. 새 목록을 돌려준다.
  function addLegend(list, entry, tuning) {
    var out = (list || []).filter(function (x) { return !entry.cid || x.cid !== entry.cid; });
    out.push(entry);
    return out.slice(-tuning.legacy.maxLegends);
  }
  function retiredMap(list, teamIds) {
    var out = {};
    (list || []).forEach(function (x) {
      if (!x.retiredNo || teamIds.indexOf(x.retiredNo.team) < 0) return;
      var a = out[x.retiredNo.team] || (out[x.retiredNo.team] = []);
      if (a.indexOf(x.retiredNo.number) < 0) a.push(x.retiredNo.number);
    });
    return out;
  }

  return {
    retireCheck: retireCheck, summary: summary, teamsOf: teamsOf, restoreList: restoreList, parseList: parseList,
    serializeList: serializeList, addLegend: addLegend, retiredMap: retiredMap, KEEP: KEEP
  };
});;
/* 선수 키우기 core — 연봉 협상·FA 계약 (DOM·실명 참조 없음)
   단위는 만원. 기준값은 tuning.salary 한곳(리그 공개 분포에 맞춘 추정, 개인 연봉 자료는 쓰지 않음).
   value(t, o)                → 시즌 성적·종합으로 본 시장가(만원). o = { ovr, perf(0~1), service, age }
   yearlyOffer(t, o, prev)    → 매년 협상 { kind:'yearly', club, ask, prev, arb }
   negotiate(t, rng, offer, choice) → { salary, years, trust, result }  (choice: accept | hold | arb)
   faOffers(t, o)             → FA 계약 제안 [{ id, years, perYear, total }] (계약기간이 끝나면 다시 FA)
   faMarket(t, rng, o, m)     → v10 FA 시장: 원소속팀 포함 3~4개 구단 제안 [{ id, team, years, perYear, total, tag(low|fair|over), home }], 금액은 억 단위
   abroadSalary(t, league, o) → 해외 리그 한 해 연봉(추정)
   wonText(m)                 → '3,000만원' / '1억 2,000만원' / '42억' */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.salary = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var CHOICES = ['accept', 'hold', 'arb'];
  var FA_IDS = ['short', 'std', 'long'];
  var MARKET_IDS = ['o1', 'o2', 'o3', 'o4'], FA_TAGS = ['low', 'fair', 'over'];
  var KINDS = ['rookie', 'yearly', 'fa', 'abroad'];

  function num(v, d) { return typeof v === 'number' && Number.isFinite(v) ? v : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  // 점 사이 보간. 연봉처럼 배로 커지는 값은 로그 보간(log=true).
  function interp(points, x, log) {
    if (!Array.isArray(points) || !points.length) return 0;
    if (x <= points[0][0]) return points[0][1];
    for (var i = 1; i < points.length; i++) {
      var a = points[i - 1], b = points[i];
      if (x <= b[0]) {
        var f = (x - a[0]) / (b[0] - a[0]);
        return log ? Math.exp(Math.log(a[1]) + (Math.log(b[1]) - Math.log(a[1])) * f) : a[1] + (b[1] - a[1]) * f;
      }
    }
    return points[points.length - 1][1];
  }
  function round(t, v) { var u = t.salary.unit || 100; return Math.round(v / u) * u; }
  function floorMin(t, v) { return clamp(round(t, v), t.salary.min, t.salary.max); }

  function value(t, o) {
    var S = t.salary;
    var base = interp(S.ovrCurve, num(o.ovr, 50), true);
    var perf = clamp(num(o.perf, 0.4), 0, 1);
    return base * (S.perf.base + S.perf.slope * perf);
  }
  // FA·비FA 다년 적정 금액(사용자 요청 2026-12-17 '나이보다 성적 우선'): 오버롤 곡선 × FA 성적 배율(fa.perf, 연봉보다 폭이 넓다) × FA 배율 × 완만한 나이 배율.
  function faValue(t, o) {
    var F = t.salary.fa, P = F.perf || t.salary.perf;
    var base = interp(t.salary.ovrCurve, num(o.ovr, 50), true), perf = clamp(num(o.perf, 0.4), 0, 1);
    return base * (P.base + P.slope * perf) * F.mul * interp(F.ageMul, num(o.age, 30), false);
  }
  // 계약금·인센티브(사용자 요청 2026-12-17 '총액이 연도×연봉보다 높아야'): 리그별 비율(연봉 총합 대비, 추정). 1년 계약은 oneYear배.
  //  인센티브는 성적이 낮을수록(보장이 적을수록) 비중이 조금 크다. x.total = 연봉×연수 + 계약금 + 인센티브.
  function bigRound(t, v) { return v >= 10000 ? Math.round(v / 1000) * 1000 : round(t, v); }
  function addBonus(t, rng, x, lg, perf) {
    var B = (t.salary.bonus || {})[lg], pay = x.perYear * x.years;
    if (!B) { x.sign = 0; x.inc = 0; x.total = pay; return x; }
    var one = x.years <= 1 ? num(B.oneYear, 0.5) : 1, p = clamp(num(perf, 0.4), 0, 1);
    var u1 = rng ? rng.next() : 0.5, u2 = rng ? rng.next() : 0.5;
    var sr = (B.sign[0] + u1 * (B.sign[1] - B.sign[0])) * one, ir = (B.inc[0] + (0.5 * u2 + 0.5 * (1 - p)) * (B.inc[1] - B.inc[0])) * one;
    x.sign = bigRound(t, pay * sr); x.inc = bigRound(t, pay * ir);
    if (x.sign + x.inc <= 0) x.sign = t.salary.unit || 100;
    x.total = pay + x.sign + x.inc;
    return x;
  }
  function breakdown(x, wonFn) {
    var w = wonFn || wonText, out = '연봉 ' + w(x.perYear || x.salary);
    if (x.sign) out += ', 계약금 ' + w(x.sign);
    if (x.inc) out += ', 인센티브 ' + w(x.inc);
    return out;
  }
  // 매년 협상: FA 전에는 보류권 때문에 시장가의 일부(serviceMul)만 받고, 전년 연봉에서 천천히 따라간다(pull).
  function yearlyOffer(t, o, prev) {
    var S = t.salary, Y = S.yearly;
    prev = floorMin(t, num(prev, S.min));
    var target = value(t, o) * interp(S.serviceMul, num(o.service, 1), false);
    var club = prev + (target - prev) * Y.pull;
    club = clamp(club, prev * (1 - Y.maxCut), prev * Y.maxRaise);
    club = floorMin(t, club);
    var ask = floorMin(t, clamp(Math.max(club, target * Y.askMul, prev), prev, prev * Y.maxRaise));
    if (ask < club) ask = club;
    return { kind: 'yearly', club: club, ask: ask, prev: prev, arb: num(o.service, 0) >= S.arbitration.minService };
  }
  function negotiate(t, rng, offer, choice) {
    var S = t.salary;
    if (offer.kind !== 'yearly') throw new Error('yearly only');
    if (CHOICES.indexOf(choice) < 0 || (choice === 'arb' && !offer.arb)) choice = 'accept';
    if (choice === 'accept' || offer.ask <= offer.club) return { salary: offer.club, years: 1, trust: 0, result: 'accept' };
    var r = rng.next();
    if (choice === 'hold') {
      var H = S.holdout;
      if (r < H.up) return { salary: floorMin(t, (offer.club + offer.ask) / 2), years: 1, trust: H.trustUp, result: 'up' };
      if (r < H.up + H.same) return { salary: offer.club, years: 1, trust: 0, result: 'same' };
      return { salary: offer.club, years: 1, trust: H.trustBad, result: 'bad' };
    }
    var A = S.arbitration;
    return r < A.win ? { salary: offer.ask, years: 1, trust: A.trust, result: 'win' } : { salary: offer.club, years: 1, trust: A.trust, result: 'lose' };
  }
  function faYears(t, age) {
    var F = t.salary.fa;
    for (var i = 0; i < F.years.length; i++) if (age <= F.years[i].maxAge) return F.years[i].terms.slice(0, 3);
    return F.years[F.years.length - 1].terms.slice(0, 3);
  }
  // FA: 시장가에 FA 배율·나이 배율을 곱하고, 짧게 하면 한 해 금액이 크고 길게 하면 작다.
  function faOffers(t, o) {
    var F = t.salary.fa, base = faValue(t, o);
    return faYears(t, num(o.age, 30)).map(function (years, i) {
      var id = FA_IDS[i], per = floorMin(t, Math.max(base * F.termMul[id], num(o.prev, 0) * F.keepRatio));
      return addBonus(t, null, { id: id, years: years, perYear: per }, 'kbo', o.perf);
    });
  }
  // v10 FA 시장(사용자 요청): 원소속팀 포함 3~4개 구단이 제안, 선수 가치에 따라 헐값·적정가·오버페이가 섞인다. 한 해 금액은 억 단위(최소 1억).
  //  m = { home(원소속팀 id), others(다른 구단 id 목록), count?(3|4), loyal?(잔류 우선: 원소속팀이 후하게) }
  function eok(t, v) { return clamp(Math.max(1, Math.round(v / 10000)) * 10000, 10000, Math.floor(t.salary.max / 10000) * 10000); }
  function faMarket(t, rng, o, m) {
    var F = t.salary.fa, K = F.market || {}, fair = faValue(t, o);
    var terms = faYears(t, num(o.age, 30)), ids = FA_IDS;
    var others = (m.others || []).slice(), n = m.count === 4 || m.count === 3 ? m.count : (rng.chance(num(K.fourChance, 0.5)) ? 4 : 3);
    var teams = [m.home];
    while (teams.length < n && others.length) teams.push(others.splice(rng.int(0, others.length - 1), 1)[0]);
    // 가치가 높을수록 오버페이가, 낮을수록 헐값이 잘 나온다(0~1로 본 시장가 위치)
    var lv = clamp((Math.log(Math.max(fair, 3000)) - Math.log(10000)) / (Math.log(150000) - Math.log(10000)), 0, 1);
    var pf = clamp(num(o.perf, 0.4), 0, 1), OP = K.overPerf || null;   // 시즌 성적이 좋을수록 오버페이가 잦고 크다(사용자 요청 12-14)
    var W = { low: num(K.low, 1) * (1.4 - lv), fair: num(K.fair, 1.2), over: num(K.over, 1) * (0.6 + lv) * (OP ? num(OP.weightBase, 0.6) + num(OP.weightPerf, 1) * pf : 1) };
    var R0 = K.range || { low: [0.6, 0.85], fair: [0.9, 1.1], over: [1.2, 1.55] };
    var R = OP ? { low: R0.low, fair: R0.fair, over: [R0.over[0] + num(OP.lo, 0) * pf, R0.over[1] + num(OP.hi, 0) * pf] } : R0;
    var tags = teams.map(function (tm, i) {
      if (i === 0 && m.loyal) return rng.chance(0.5) ? 'over' : 'fair';
      return FA_TAGS[rng.weighted(FA_TAGS.map(function (k) { return W[k]; }))];
    });
    if (tags.every(function (x) { return x === tags[0]; })) tags[tags.length - 1] = tags[0] === 'fair' ? (rng.chance(0.5) ? 'low' : 'over') : 'fair';   // 같은 종류만 나오지 않게
    return teams.map(function (tm, i) {
      var tag = tags[i], ti = rng.int(0, terms.length - 1), years = terms[ti];
      var per = eok(t, fair * F.termMul[ids[ti]] * (R[tag][0] + rng.next() * (R[tag][1] - R[tag][0])));
      return addBonus(t, rng, { id: MARKET_IDS[i], team: tm, years: years, perYear: per, tag: tag, home: i === 0 }, 'kbo', o.perf);
    });
  }
  // 비FA 다년계약(사용자 요청 2026-12-17): 정말 뛰어난 선수에게 원소속팀이 계약 기간 중 내미는 연장 계약.
  //  기간은 나이대 FA 최장 기간 + extraYears(최대 maxYears), 한 해 금액은 적정 FA 표준 금액 × mul. 통상 FA보다 기간·총액이 크다(추정).
  function extOffer(t, rng, o) {
    var F = t.salary.fa, E = F.ext || {}, fair = faValue(t, o);
    var terms = faYears(t, num(o.age, 30)), ex = E.extraYears || [1, 2], m = E.mul || [1.1, 1.3];
    var years = Math.min(num(E.maxYears, 8), terms[terms.length - 1] + rng.int(ex[0], ex[1]));
    var per = eok(t, Math.max(fair * F.termMul.std * (m[0] + rng.next() * (m[1] - m[0])), num(o.prev, 0) * 1.1));
    return addBonus(t, rng, { years: years, perYear: per }, 'ext', o.perf);
  }
  function abroadSalary(t, league, o) {
    var A = t.salary.abroad[league];
    if (!A) return floorMin(t, value(t, o));
    return clamp(round(t, Math.max(A.min, value(t, o) * A.mul)), t.salary.min, t.salary.max);
  }
  // ---- 해외 리그 계약(v10 사용자 요청: FA처럼 0~4개 구단 제안, 계약기간·옵트아웃, 만료 뒤 한·미·일 제안) ----
  // 금액·확률은 추정. o = salaryCtx(ovr, perf, service, age, prev)
  var ABROAD_IDS = ['a1', 'a2', 'a3', 'a4'], MARKET2_IDS = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'];
  function abroadMax(t) { var A = t.salary.abroad || {}; return Math.max(t.salary.max, num(A.max, t.salary.max)); }
  // 제안 구단 수: 오버롤이 ovr0 아래면 0개 쪽, ovr4 위면 4개 쪽(정규분포 흔들림)
  function abroadCount(t, rng, league, o) {
    var C = (t.abroad.offers || {})[league] || { ovr0: 70, ovr4: 88, sd: 0.8 };
    var x = 4 * clamp((num(o.ovr, 60) - C.ovr0) / Math.max(1, C.ovr4 - C.ovr0), 0, 1) + rng.normal(0, num(C.sd, 0.8));
    return clamp(Math.round(x), 0, 4);
  }
  function abroadYears(t, rng, age) {
    var Y = (t.abroad.contract && t.abroad.contract.years) || [{ maxAge: 99, terms: [1, 2, 3] }];
    for (var i = 0; i < Y.length; i++) if (age <= Y[i].maxAge) return Y[i].terms[rng.int(0, Y[i].terms.length - 1)];
    return 1;
  }
  // 해외 구단 한 해 제시액: 리그별 오버롤 곡선(실제 대형 계약 규모에 맞춘 추정) × 시즌 성적 배율 × 제안 배율(mul). 리그 상한 max.
  function abroadPer(t, league, o, mul) {
    var A = t.salary.abroad[league] || { min: t.salary.min, mul: 1 }, P = t.salary.abroad.perf || { base: 0.75, slope: 0.5 };
    var v = (A.curve ? Math.max(A.min, interp(A.curve, num(o.ovr, 60), true) * (P.base + P.slope * clamp(num(o.perf, 0.4), 0, 1))) : Math.max(A.min, value(t, o) * A.mul)) * mul;
    return clamp(v >= 10000 ? Math.round(v / 1000) * 1000 : round(t, v), t.salary.min, Math.min(abroadMax(t), num(A.max, abroadMax(t))));
  }
  // 제안 하나의 배율: 헐값·적정가·오버페이. 성적(perf)이 좋을수록 오버페이가 잦고 폭도 크다.
  function abroadMul(t, rng, o) {
    var K = t.abroad.contract || {}, O = K.over;
    if (!O) { var lo = num(K.spread && K.spread[0], 0.8), hi = num(K.spread && K.spread[1], 1.25); return lo + rng.next() * (hi - lo); }
    var p = clamp(num(o.perf, 0.4), 0, 1);
    var w = [num(O.wLow, 1) * Math.max(0.1, 1.2 - p), num(O.wFair, 1.2), num(O.wOver, 1) * (num(O.wOverBase, 0.4) + num(O.wOverPerf, 1.2) * p)];
    var tag = FA_TAGS[rng.weighted(w)];
    var r = tag === 'over' ? [O.over[0] + num(O.overLoPerf, 0) * p, O.over[1] + num(O.overHiPerf, 0) * p] : O[tag];
    return r[0] + rng.next() * (r[1] - r[0]);
  }
  // m = { league, teams: [구단 id] | null(구단 자료 없음), count?, rookie?, ids? }
  function abroadOffers(t, rng, o, m) {
    var K = t.abroad.contract || {}, n = typeof m.count === 'number' ? m.count : abroadCount(t, rng, m.league, o);
    var pool = Array.isArray(m.teams) ? m.teams.slice() : null, out = [], ids = m.ids || ABROAD_IDS;
    n = Math.min(n, ids.length, pool ? pool.length : ids.length);
    for (var i = 0; i < n; i++) {
      var team = pool ? pool.splice(rng.int(0, pool.length - 1), 1)[0] : null;
      var L = K.long, star = L && num(o.ovr, 0) >= L.minOvr && num(o.age, 99) <= L.maxAge && rng.chance(num(L.chance, 0.5));   // 젊은 최정상급은 초장기 계약(미국 리그 10년 이상 대형 계약 사례)
      var years = m.rookie ? num(K.rookieYears, 3) : star ? L.terms[rng.int(0, L.terms.length - 1)] : abroadYears(t, rng, num(o.age, 28));
      var per = m.rookie ? (t.salary.abroad[m.league] || {}).min || t.salary.min : abroadPer(t, m.league, o, abroadMul(t, rng, o));
      var opt = !m.rookie && years >= 2 && rng.chance(num(K.optOutChance, 0.35));
      var x = { id: ids[i], lg: m.league, team: team, years: years, perYear: per, optOut: opt };
      if (m.rookie) { x.sign = 0; x.inc = 0; x.total = per * years; } else addBonus(t, rng, x, m.league, o.perf);
      out.push(x);
    }
    return out.sort(function (a, b) { return b.perYear - a.perYear; }).map(function (x, i) { x.id = ids[i]; return x; });
  }
  // 해외 계약 만료: 국내(원소속 구단 포함) 1~2개 + 미국·일본 구단 제안(오버롤에 따라 0~2개씩)
  //  m = { home, dom: [국내 구단], us: [구단]|null, jp: [구단]|null }
  function marketOffers(t, rng, o, m) {
    var out = [], K = t.abroad.market || {};
    var dom = faMarket(t, rng, o, { home: m.home, others: (m.dom || []).filter(function (x) { return x !== m.home; }), count: 3, loyal: true }).slice(0, rng.chance(num(K.twoKbo, 0.5)) ? 2 : 1);
    dom.forEach(function (x) { out.push({ lg: 'kbo', team: x.team, years: x.years, perYear: x.perYear, sign: x.sign, inc: x.inc, total: x.total, optOut: false, home: x.home }); });
    ['us', 'jp'].forEach(function (lg) {
      var n = Math.min(num(K.maxPerLeague, 2), abroadCount(t, rng, lg, o));
      abroadOffers(t, rng, o, { league: lg, teams: m[lg] || null, count: n, ids: ['x1', 'x2'] }).forEach(function (x) { out.push(x); });
    });
    return out.slice(0, MARKET2_IDS.length).map(function (x, i) { x.id = MARKET2_IDS[i]; return x; });
  }
  // 계약 중 복귀 위약금: 옵트아웃 조항이 없고 남은 시즌이 있으면 남은 연봉 × rate(추정)
  function penalty(t, contract, seasonNo) {
    if (!contract || contract.kind !== 'abroad' || contract.optOut) return { amount: 0, left: 0 };
    var left = Math.max(0, num(contract.end, 0) - seasonNo + 1);
    var rate = num(t.abroad.contract && t.abroad.contract.penaltyRate, 0.3);
    return { amount: left ? Math.max(t.salary.unit || 100, round(t, num(contract.salary, 0) * left * rate)) : 0, left: left };
  }

  function wonText(m) {
    m = Math.round(num(m, 0));
    var eok = Math.floor(m / 10000), man = m % 10000;
    var manText = man ? String(man).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '만원' : '';
    if (!eok) return manText || '0원';
    return eok + '억' + (manText ? ' ' + manText : '');
  }
  function contractLabel(kind) { return { rookie: '신인', yearly: '연봉', fa: 'FA', abroad: '해외' }[kind] || '-'; }

  return {
    value: value, faValue: faValue, addBonus: addBonus, breakdown: breakdown, yearlyOffer: yearlyOffer, negotiate: negotiate, faOffers: faOffers, faMarket: faMarket, MARKET_IDS: MARKET_IDS, FA_TAGS: FA_TAGS, abroadSalary: abroadSalary,
    extOffer: extOffer, abroadOffers: abroadOffers, marketOffers: marketOffers, abroadCount: abroadCount, penalty: penalty, abroadMax: abroadMax, ABROAD_IDS: ABROAD_IDS, MARKET2_IDS: MARKET2_IDS,
    wonText: wonText, contractLabel: contractLabel, interp: interp, CHOICES: CHOICES, FA_IDS: FA_IDS, KINDS: KINDS
  };
});;
/* Career earned-salary ledger, cosmetic inventory and unique choices. No network or payments. */
(function (root, factory) {
  var a = factory();
  if (typeof module === 'object' && module.exports) module.exports = a;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.perks = a; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var items = [
    ['house','주택',35000,'현재 소속팀 홈구장의 선수키우기 경기에서 외야 배경에 보여요. 이적해도 따라가요.'],
    ['house_villa','정원형 주택',52000,'넓은 정원과 녹색 지붕. 현재 홈구장 외야 배경에 표시돼요.'],
    ['house_modern','모던 주택',68000,'넓은 창과 평지붕. 현재 홈구장 외야 배경에 표시돼요.'],
    ['tower','빌딩',180000,'현재 소속팀 홈구장 외야 배경에 표시돼요. 이적해도 따라가요.'],
    ['tower_brick','벽돌 상가',115000,'현재 소속팀 홈구장 외야 배경에 표시돼요. 이적해도 따라가요.'],
    ['tower_glass','유리 타워',245000,'현재 소속팀 홈구장 외야 배경에 표시돼요. 이적해도 따라가요.'],
    ['car','스포츠카',12000,'챔필 우측 외야에서 전시해요. 선수 키우기에서 챔필 우중간 홈런존 쪽으로 홈런을 치면 무료로 받을 수 있어요.'],
    ['gt','그랜드투어러',27000,'선택한 구장의 선수키우기 경기에 전시해요. 챔필은 기존 스포츠카 전용이에요. 잠실·쿠어스 필드·코메리카 파크·체이스 필드 홈런존에 홈런을 치면 그 구장에 무료로 받아요(이미 있으면 스포츠카).'],
    ['yacht','요트',80000,'오라클 파크의 선수키우기 경기에서 우측 담장 너머 매코비 코브에 보여요.'],
    ['kit','안티에이징 키트',45000,'노화에 따른 시즌 성장 감점만 35% 줄여요. 한 번 구입하면 은퇴까지 적용돼요.']
  ].map(function (x) { return Object.freeze({id:x[0], label:x[1], cost:x[2], text:x[3]}); });
  Object.freeze(items);
  var byId = Object.create(null);
  items.forEach(function (i) { byId[i.id] = i; });
  function natural(x, max) { return Number.isSafeInteger(x) && x > 0 && x <= max; }
  var houseIds=['house','house_villa','house_modern'];
  var towerIds=['tower','tower_brick','tower_glass'];
  var propertyIds=houseIds.concat(towerIds);
  function isHouse(id){return houseIds.indexOf(id)!==-1;}
  var gear = [
    ['bat-balance','밸런스 배트',2400,'contact',2],['bat-weight','웨이트 배트',2400,'power',2],
    ['bat-grip','미끄럼 방지 그립',1200,'contact',1],['bat-bands','타격 훈련 밴드',1200,'power',1],
    ['bat-gel','충격 흡수 장갑',1800,'contact',1],['bat-core','코어 훈련 도구',1800,'power',1],
    ['pit-seam','제구 훈련공',2400,'control',2],['pit-grip','피칭 그립 키트',2400,'stuff',2],
    ['pit-towel','릴리스 훈련 타월',1200,'control',1],['pit-band','피칭 저항 밴드',1200,'stuff',1],
    ['pit-velo','투구 동작 훈련구',2400,'velo',1],['pit-recovery','휴대용 회복 롤러',1800,'stamina',2]
  ].map(function(x){return {id:x[0],label:x[1],cost:x[2],stat:x[3],delta:x[4],kind:'basic',stats:{[x[3]]:x[4]}};}).concat([
    ['bat-soft-mitt','소프트 포구 글러브',1950,'judgment',{}, {catchError:.30}],
    ['bat-throw-grip','정밀 송구 그립',1950,'judgment',{}, {throwError:.35}],
    ['bat-steal-spikes','스타트 스파이크',2050,'judgment',{}, {steal:.06}],
    ['bat-sprint-spikes','가속 스파이크',2150,'judgment',{}, {steal:.08}],
    ['bat-endloaded','헤드웨이트 배트',3000,'trade',{contact:-1,power:4}],
    ['bat-short-barrel','숏배럴 배트',2900,'trade',{contact:4,power:-2}],
    ['bat-anchor-mitt','딥 포켓 글러브',2850,'trade',{speed:-2},{catchError:.45,throwError:.12}],
    ['bat-track-spikes','경량 트랙 스파이크',2950,'trade',{power:-2,speed:3},{steal:.08}],
    ['pit-field-mitt','마운드 수비 글러브',1900,'judgment',{}, {catchError:.30}],
    ['pit-throw-grip','견제 송구 그립',1900,'judgment',{}, {throwError:.35}],
    ['pit-command-kit','정밀 릴리스 키트',3000,'trade',{stuff:-2,control:4}],
    ['pit-fast-grip','강속구 그립',3000,'trade',{control:-2,velo:3}],
    ['pit-spin-seam','회전 보강 훈련구',2950,'trade',{velo:-2,stuff:4}],
    ['pit-pickoff-mitt','빠른 견제 글러브',2850,'trade',{stamina:-2},{throwError:.45,catchError:.12}]
  ].map(function(x){return {id:x[0],label:x[1],cost:x[2],kind:x[3],stats:x[4],judgment:x[5]||{}};}));
  // 1 = 1만원(게임 머니). 공개 리그 연봉 규모와 광고 사례를 참고한 밸런스 범위이며 실계약 단가가 아니다.
  var sponsorMarkets={
    kbo:{label:'KBO', ranges:[[300,900],[1000,2500],[3000,8000],[9000,20000]]},
    jp:{label:'NPB', ranges:[[600,1600],[1800,5000],[6000,18000],[20000,45000]]},
    us:{label:'MLB', ranges:[[1500,5000],[6000,16000],[20000,70000],[90000,300000]]}
  };
  var sponsorTiers=[
    {min:55,label:'지역 스폰서', rows:[
      ['local-shop','동네 스포츠 매장','SNS 홍보'],
      ['local-academy','지역 야구 아카데미','야구교실·팬 행사'],
      ['local-food','지역 외식 브랜드','매장 홍보']
    ]},
    {min:70,label:'중견 스폰서', rows:[
      ['regional-gear','야구 장비 전문 브랜드','장비 협찬·제품 촬영'],
      ['regional-sports','중견 스포츠웨어 브랜드','온라인 모델'],
      ['regional-retail','광역 유통 체인','지역 캠페인']
    ]},
    {min:85,label:'전국 대형 스폰서', rows:[
      ['national-sport','대형 스포츠 브랜드','시즌 전속 모델'],
      ['national-food','전국 식음료 기업','TV·디지털 광고'],
      ['national-auto','대표 자동차 브랜드','전국 캠페인']
    ]},
    {min:95,label:'최상위 스폰서', rows:[
      ['headline-signature','대형 스포츠용품 기업','시그니처 제품 캠페인'],
      ['headline-brand','대형 소비재 기업','대표 브랜드 캠페인'],
      ['headline-auto','대형 자동차 기업','프리미엄 앰배서더']
    ]}
  ];
  var legacyAds={
    sport:{id:'sport',label:'스포츠용품 캠페인',pay:3200},
    local:{id:'local',label:'지역 생활 캠페인',pay:2600},
    base:{id:'base',label:'야구교실 홍보 캠페인',pay:2900}
  };
  var sponsors=Object.create(null);
  sponsorTiers.forEach(function(t,i){
    t.rows=t.rows.map(function(r){
      var offer={id:r[0],sponsor:r[1],label:r[2],tier:i};
      sponsors[offer.id]=offer; return offer;
    });
  });
  function sponsorLeague(s) {
    var key=s.player.abroad&&s.player.abroad.league;
    return key==='jp'||key==='us'?key:'kbo';
  }
  function adHistory(raw) {
    var out={};
    Object.keys(raw||{}).forEach(function(k){
      var n=Number(k), a=raw[k];
      if(String(n)!==k || !natural(n,999))return;
      if(typeof a==='string'){
        if(Object.prototype.hasOwnProperty.call(legacyAds,a))out[k]=a;
        return;
      }
      if(!a || typeof a!=='object' || typeof a.id!=='string' || !sponsors[a.id] ||
        !Object.prototype.hasOwnProperty.call(sponsorMarkets,a.league))return;
      var r=sponsorMarkets[a.league].ranges[sponsors[a.id].tier];
      if(Number.isSafeInteger(a.pay)&&a.pay>=r[0]&&a.pay<=r[1]&&a.pay%10===0)
        out[k]={id:a.id,league:a.league,pay:a.pay};
    });
    return out;
  }
  function adReceipt(entry) {
    if(!entry)return null;
    if(typeof entry==='string')return legacyAds[entry];
    var def=sponsors[entry.id], market=sponsorMarkets[entry.league];
    return Object.assign({},def,entry,{size:entry.league==='us'&&def.tier===3?'글로벌 대형 스폰서':sponsorTiers[def.tier].label,market:market.label});
  }
  function joinAds(x,y) {
    var out=Object.assign({},x);
    Object.keys(y||{}).forEach(function(k){
      var a=out[k], b=y[k];
      if(!a || (typeof a!=='string' && (typeof b==='string' ||
        (b.pay<a.pay || (b.pay===a.pay && b.id+':'+b.league<a.id+':'+a.league)))))out[k]=b;
      else if(typeof a==='string'&&typeof b==='string'&&b<a)out[k]=b;
    });
    return out;
  }
  var gearById=Object.create(null);
  gear.forEach(function(g){gearById[g.id]=g;});
  var statusNames={contact:'컨택',power:'파워',speed:'주력',control:'제구',stuff:'구위',velo:'구속',stamina:'체력'};
  function history(raw,catalog) {
    var out={};
    Object.keys(raw||{}).forEach(function(k){
      var n=Number(k), id=raw[k];
      if(String(n)===k && natural(n,999) && typeof id==='string' && catalog.some(function(v){return v.id===id;})) out[k]=id;
    });
    return out;
  }
  function keyHash(key) {
    var h=2166136261;
    for(var i=0;i<key.length;i++)h=Math.imul(h^key.charCodeAt(i),16777619);
    return h>>>0;
  }
  function careerKey(s) {return String(s.cid||s.player.name||'career');}
  function offers(s) {
    if(!s||s.stage!=='pro'||!s.player||!natural(s.seasonNo,999))return [];
    var role=s.player.role, side=role==='B'?'bat-':role==='P'?'pit-':null;
    if(!side&&role!=='TW')return [];
    var key=careerKey(s)+':gear:v2:'+s.seasonNo+':';
    // Mix all bits before ranking so adjacent season seeds do not preserve the same order.
    function rank(g) {
      var h=keyHash(key+g.id);
      h=Math.imul(h^(h>>>16),0x85ebca6b);
      return (h^(h>>>13))>>>0;
    }
    var list=gear.filter(function(g){return !side||g.id.indexOf(side)===0;})
      .sort(function(a,b){return rank(a)-rank(b)||a.id.localeCompare(b.id);});
    var rows=['basic','judgment','trade'].map(function(k){return list.find(function(g){return g.kind===k;});});
    rows.push(list.find(function(g){return rows.indexOf(g)===-1;}));
    var bought=gearById[(clean(s.perks).gear||{})[s.seasonNo]];
    if(bought&&rows.indexOf(bought)===-1)rows[3]=bought;
    return rows;
  }
  function buyGear(s,id) {
    var item=offers(s).filter(function(g){return g.id===id;})[0], w=item&&wallet(s);
    if(!item||w.balance<item.cost || w.gearNow)return false;
    var p=clean(s.perks); p.gear=Object.assign({},p.gear);p.gear[s.seasonNo]=id;s.perks=p;return true;
  }
  function activeGear(s) {
    if(!s||s.stage!=='pro'||!s.player||!natural(s.seasonNo,999))return null;
    var g=gearById[(clean(s.perks).gear||{})[s.seasonNo]];
    var role=s.player.role;
    return g&&(role==='TW'||(role==='B'&&g.id.indexOf('bat-')===0)||(role==='P'&&g.id.indexOf('pit-')===0))?g:null;
  }
  function gearJudgment(s, side) {
    var g=activeGear(s);
    if(!g||!g.judgment||(side&&g.id.indexOf(side==='P'?'pit-':'bat-')!==0))return {};
    return Object.assign({},g.judgment);
  }
  function gearLabel(g) {
    var stats=Object.keys(g.stats||{}).sort(function(a,b){return g.stats[a]-g.stats[b];}).map(function(k){
      var n=g.stats[k];return statusNames[k]+(n<0?' −':' +')+Math.abs(n)+(k==='velo'?' km/h':'');
    });
    var j=g.judgment||{};
    if(j.catchError)stats.push('내 포구 실책 확률 −'+Math.round(j.catchError*100)+'%');
    if(j.throwError)stats.push('내 악송구 확률 −'+Math.round(j.throwError*100)+'%');
    if(j.steal)stats.push('내 2·3루 도루 성공률 +'+Math.round(j.steal*100)+'%p');
    return stats.join(' · ');
  }
  function playerWithGear(s) {
    if(!s||!s.player)return null;
    var pl=s.player, g=activeGear(s);
    if(!g||!pl.stats)return pl;
    var stats=Object.assign({},pl.stats);
    Object.keys(g.stats).forEach(function(k){
      if(Number.isFinite(stats[k]))stats[k]=Math.max(k==='velo'?100:1,stats[k]+g.stats[k]);
    });
    return Object.assign({},pl,{stats:stats,careerGear:gearJudgment(s),careerGearSpeed:stats.speed-pl.stats.speed||0});
  }
  function sponsorOffers(s) {
    if(!s||s.stage!=='pro'||!s.status||!s.player||!natural(s.seasonNo,999)||!Number.isFinite(s.status.fame))return [];
    var ads=clean(s.perks).ads||{}, prior=ads[s.seasonNo-1];
    if(ads[s.seasonNo])return [];
    var tier=-1;
    for(var i=0;i<sponsorTiers.length;i++)if(s.status.fame>=sponsorTiers[i].min)tier=i;
    if(tier<0)return [];
    var lg=sponsorLeague(s), range=sponsorMarkets[lg].ranges[tier], t=sponsorTiers[tier];
    var seed=careerKey(s)+':ad:'+s.seasonNo+':'+lg+':';
    var oldId=prior&&typeof prior==='object'&&prior.league===lg?prior.id:null;
    var renew=oldId&&sponsors[oldId].tier===tier&&s.status.opinion>=62;
    var fresh=t.rows.filter(function(x){return x.id!==oldId;}).sort(function(a,b){
      return keyHash(a.id+seed)-keyHash(b.id+seed)||a.id.localeCompare(b.id);
    });
    var choices=renew?[sponsors[oldId],fresh[0]]:fresh.slice(0,2);
    return choices.map(function(x){
      var isRenew=!!renew&&x.id===oldId;
      var roll=(keyHash(x.id+':fee:'+seed)%1001)/1000;
      var demand=(Math.min(s.status.fame,100)-t.min)/((sponsorTiers[tier+1]||{min:101}).min-t.min);
      var pay=Math.round((range[0]+(range[1]-range[0])*(.65*roll+.35*demand))/10)*10;
      if(isRenew)pay=Math.max(pay,prior.pay);
      return Object.assign(adReceipt({id:x.id,league:lg,pay:pay}),{renew:isRenew});
    });
  }
  function sponsorOffer(s) {return sponsorOffers(s)[0]||null;}
  function signSponsor(s,id) {
    var a=sponsorOffers(s).filter(function(x){return x.id===id;})[0];
    if(!a)return false;
    var p=clean(s.perks);p.ads=Object.assign({},p.ads);
    p.ads[s.seasonNo]={id:a.id,league:a.league,pay:a.pay};
    s.perks=p;return true;
  }

  function isProperty(id) { return propertyIds.indexOf(id)!==-1; }
  function isPlaceable(id) { return isProperty(id)||id==='gt'; }
  function parkId(x) { return typeof x==='string' && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(x) ? x : null; }
  function clean(raw) {
    var a=raw && Array.isArray(raw.owned) ? raw.owned : [];
    var owned=items.filter(function(x){return a.indexOf(x.id)!==-1;}).map(function(x){return x.id;});
    var locations={}, src=raw && raw.locations;
    propertyIds.concat('gt').forEach(function(id){
      var p=parkId(src && src[id]); if(p && (id!=='gt'||p!=='gwangju') && owned.indexOf(id)!==-1) locations[id]=p;
    });
    var p={owned:owned,locations:locations,carPrize:owned.indexOf('car')!==-1&&raw&&raw.carPrize===true};
    if(owned.indexOf('gt')!==-1&&raw&&raw.gtPrize===true)p.gtPrize=true;
    var hidden=raw&&Array.isArray(raw.storedHouses)?raw.storedHouses:[];
    var stored=houseIds.filter(function(id){return owned.indexOf(id)!==-1&&hidden.indexOf(id)!==-1;});
    if(stored.length)p.storedHouses=stored;
    var g=history(raw&&raw.gear,gear), ads=adHistory(raw&&raw.ads);
    if(Object.keys(g).length)p.gear=g;
    if(Object.keys(ads).length)p.ads=ads;
    return p;
  }
  function merge(a,b) {
    a=clean(a);b=clean(b);
    var locations={};
    propertyIds.concat('gt').forEach(function(id){
      var x=a.locations[id], y=b.locations[id]; // explicit beats unassigned; stable tie-break for concurrent snapshots.
      if(x || y) locations[id]=x && y ? (x<y?x:y) : x||y;
    });
    function join(x,y){var out=Object.assign({},x);Object.keys(y||{}).forEach(function(k){if(!out[k]||y[k]<out[k])out[k]=y[k];});return out;}
    return clean({owned:a.owned.concat(b.owned),locations:locations,carPrize:a.carPrize||b.carPrize,gtPrize:a.gtPrize||b.gtPrize,storedHouses:(a.storedHouses||[]).concat(b.storedHouses||[]),gear:join(a.gear,b.gear),ads:joinAds(a.ads,b.ads)});
  }
  function location(raw,id) {
    var p=clean(raw);
    if(p.owned.indexOf(id)===-1) return null;
    return id==='yacht' ? 'oracle' : id==='car' ? 'gwangju' : (p.locations[id]||null);
  }
  function availablePark(id,list) { return !!parkId(id)&&Array.isArray(list)&&list.indexOf(id)!==-1; }
  function assign(s,id,at,list) {
    if(!s || ['pro','retired'].indexOf(s.stage)===-1 || !isPlaceable(id) || !availablePark(at,list) || (id==='gt'&&at==='gwangju')) return false;
    var p=clean(s.perks);
    if(p.owned.indexOf(id)===-1 || p.locations[id]) return false;
    p.locations[id]=at;s.perks=p;return true;
  }
  function wallet(s) {
    var earned = 0, seen = Object.create(null);
    (s.records || []).forEach(function (r) {
      if (!r || !natural(r.season,999) || !natural(r.salary,100000000) || seen[r.season]) return;
      earned += r.salary; seen[r.season] = true;
    });
    var perks=clean(s.perks), owned=perks.owned;
    var spent=owned.reduce(function (n,id) { return n+((id==='car'&&perks.carPrize)||(id==='gt'&&perks.gtPrize)?0:byId[id].cost); },0);
    var g=perks.gear||{}, ads=perks.ads||{};
    var revenue=Object.keys(ads).reduce(function(sum,k){return sum+adReceipt(ads[k]).pay;},0);
    spent+=Object.keys(g).reduce(function(sum,k){return sum+gearById[g[k]].cost;},0);
    return {earned:earned, ads:revenue, adNow:adReceipt(ads[s.seasonNo]), gearNow:g[s.seasonNo]||null, spent:spent, balance:Math.max(0,earned+revenue-spent), owned:owned};
  }
  function purchase(s,id,at,available) {
    if (!s || s.stage !== 'pro' || typeof id !== 'string' || !byId[id]) return false;
    if (isPlaceable(id) && (!availablePark(at,available)||(id==='gt'&&at==='gwangju'))) return false;
    var w=wallet(s);
    if(w.balance<byId[id].cost || w.owned.indexOf(id)!==-1) return false;
    s.perks=merge(s.perks,{owned:[id],locations:isPlaceable(id)?{[id]:at}:{}});
    return true;
  }
  function grantCar(s) {
    if(!s||s.stage!=='pro')return false;
    var p=clean(s.perks);if(p.owned.indexOf('car')!==-1)return false;
    s.perks=merge(p,{owned:['car'],carPrize:true});return true;
  }
  // 홈런존 경품. 챔필(gwangju)은 스포츠카, 외야 넓은 구장은 그랜드투어러를 그 구장에 전시(이미 있으면 스포츠카). 받은 차 id 또는 false.
  var prizeParks=['jamsil','coors','comerica','chase'];
  function grantPrize(s,at) {
    if(!s||s.stage!=='pro')return false;
    if(at==null||at==='gwangju')return grantCar(s)?'car':false;
    if(prizeParks.indexOf(at)===-1)return false;
    var p=clean(s.perks);
    if(p.owned.indexOf('gt')===-1){s.perks=merge(p,{owned:['gt'],locations:{gt:at},gtPrize:true});return 'gt';}
    return grantCar(s)?'car':false;
  }
  function ageRelief(s) { return clean(s && s.perks).owned.indexOf('kit')!==-1 ? .35 : 0; }
  function storeHouse(s,id,stored) {
    if(!s || ['pro','retired'].indexOf(s.stage)===-1 || !isHouse(id) || typeof stored!=='boolean')return false;
    var p=clean(s.perks);
    if(p.owned.indexOf(id)===-1)return false;
    var hidden=(p.storedHouses||[]).filter(function(x){return x!==id;});
    if(stored)hidden.push(id);
    if(hidden.length)p.storedHouses=hidden;
    else delete p.storedHouses;
    s.perks=p;
    return true;
  }
  function backdrop(s,at,homeAt) {
    if(!s || s.stage!=='pro' || !parkId(at)) return [];
    var p=clean(s.perks), hidden=p.storedHouses||[];
    return p.owned.filter(function(id){
      if(hidden.indexOf(id)!==-1)return false;
      if(isProperty(id)&&homeAt!==undefined)return parkId(homeAt)===at;
      return (isPlaceable(id)||id==='yacht'||id==='car') && location(s.perks,id)===at;
    });
  }
  function find(cat,id) { return (cat||[]).filter(function (x) { return x && x.unique===true && x.id===id; })[0]; }
  function active(skill,p) {
    if (!skill || skill.disabled || !p) return false;
    var r=skill.fit && skill.fit.role, needs=skill.requires || {}, mods=(skill.effect||{}).mods||{};
    if (r && p.role!=='TW' && p.role!==r) return false;
    if (Array.isArray(needs.positions) && needs.positions.indexOf(p.position)===-1) return false;
    if (Array.isArray(needs.roles) && needs.roles.indexOf(p.prole)===-1) return false;
    if (Array.isArray(needs.pitches) && !(p.pitches||[]).some(function (q) { return q && !q.off && needs.pitches.indexOf(q.id)!==-1; })) return false;
    return Object.keys(mods).some(function(k){return Number.isFinite(mods[k]) && mods[k]!==0 && Number.isFinite((p.stats||{})[k]);});
  }
  function cleanChoice(raw,cat) {
    if (!raw || !Array.isArray(raw.ids)) return null;
    var ids=raw.ids.filter(function(id,i,a){return a.indexOf(id)===i && find(cat,id);}).slice(0,3);
    return ids.length ? {ids:ids, replace:typeof raw.replace==='string' && /^sk[0-9]{2,6}$/.test(raw.replace)?raw.replace:null} : null;
  }
  function offer(s,cat,S,T,ctx,rng) {
    var p=s.player, known=(p.skills||[]).filter(function(id){return find(cat,id);}), old=known[0] || s.obsoleteSkill || null;
    var obsolete=!!old && !active(find(cat,old),p);
    if (old && !obsolete) return null;
    if (!obsolete && !S.canGrant(ctx.ovr,ctx.award,T,ctx)) return null;
    var prev=cleanChoice(s.skillChoice,cat);
    if(prev && prev.replace===(obsolete?old:null) && prev.ids.every(function(id){return active(find(cat,id),p);})) return prev;
    var list=(cat||[]).filter(function(x){return x && x.unique && x.id!==old && active(x,p);});
    var preferred=list.filter(function(x){
      var side=x.fit && x.fit.role;
      return S.fits(x,p.role==='TW'&&side?Object.assign({},p,{role:side,type:side==='P'?p.ptype:p.type}):p,false);
    });
    var other=list.filter(function(x){return preferred.indexOf(x)===-1;});
    var ids=[];
    [preferred,other].forEach(function(a){
      while(a.length && ids.length<3) ids.push(a.splice(Math.floor(rng.next()*a.length),1)[0].id);
    });
    return ids.length?{ids:ids,replace:obsolete?old:null}:null;
  }
  function choose(s,id,cat) {
    var c=cleanChoice(s.skillChoice,cat);
    if(s.stage!=='pro'||!c||c.ids.indexOf(id)===-1||!active(find(cat,id),s.player)) return false;
    var old=(s.player.skills||[]).filter(function(k){return find(cat,k);})[0] || s.obsoleteSkill || null;
    if(old!==c.replace || old && active(find(cat,old),s.player)) return false;
    s.player.skills=(s.player.skills||[]).filter(function(x){return !find(cat,x)&&x!==old;}).concat([id]);
    s.skillChoice=null;
    delete s.obsoleteSkill;
    return true;
  }
  function modsText(skill,p) {
    var labels={contact:'컨택',power:'파워',speed:'주력',control:'제구',stuff:'구위',velo:'구속',stamina:'체력',field:'수비',bunt:'번트',eye:'선구안'};
    var m=skill && skill.effect && skill.effect.mods || {};
    return Object.keys(m).filter(function(k){return Number.isFinite(m[k])&&m[k]!==0&&Number.isFinite((p.stats||{})[k]);})
      .map(function(k){return (labels[k]||k)+(m[k]>0?' +':' ')+m[k];}).join(' · ');
  }
  return {items:items,clean:clean,merge:merge,wallet:wallet,purchase:purchase,assign:assign,grantCar:grantCar,grantPrize:grantPrize,prizeParks:prizeParks.slice(),isProperty:isProperty,isHouse:isHouse,isPlaceable:isPlaceable,offers:offers,buyGear:buyGear,gearLabel:gearLabel,gearJudgment:gearJudgment,playerWithGear:playerWithGear,sponsorOffer:sponsorOffer,sponsorOffers:sponsorOffers,signSponsor:signSponsor,location:location,ageRelief:ageRelief,storeHouse:storeHouse,backdrop:backdrop,find:find,active:active,cleanChoice:cleanChoice,offer:offer,choose:choose,modsText:modsText};
});;
/* Career earned-salary ledger, cosmetic inventory and unique choices. No network or payments. */
(function (root, factory) {
  var a = factory();
  if (typeof module === 'object' && module.exports) module.exports = a;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.perks = a; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var items = [
    ['house','주택',35000,'현재 소속팀 홈구장의 선수키우기 경기에서 외야 배경에 보여요. 이적해도 따라가요.'],
    ['house_villa','정원형 주택',52000,'넓은 정원과 녹색 지붕. 현재 홈구장 외야 배경에 표시돼요.'],
    ['house_modern','모던 주택',68000,'넓은 창과 평지붕. 현재 홈구장 외야 배경에 표시돼요.'],
    ['tower','빌딩',180000,'현재 소속팀 홈구장 외야 배경에 표시돼요. 이적해도 따라가요.'],
    ['tower_brick','벽돌 상가',115000,'현재 소속팀 홈구장 외야 배경에 표시돼요. 이적해도 따라가요.'],
    ['tower_glass','유리 타워',245000,'현재 소속팀 홈구장 외야 배경에 표시돼요. 이적해도 따라가요.'],
    ['car','스포츠카',12000,'챔필 우측 외야에서 전시해요. 선수 키우기에서 챔필 우중간 홈런존 쪽으로 홈런을 치면 무료로 받을 수 있어요.'],
    ['gt','그랜드투어러',27000,'선택한 구장의 선수키우기 경기에 전시해요. 챔필은 기존 스포츠카 전용이에요. 잠실·쿠어스 필드·코메리카 파크·체이스 필드 홈런존에 홈런을 치면 그 구장에 무료로 받아요(이미 있으면 스포츠카).'],
    ['yacht','요트',80000,'오라클 파크의 선수키우기 경기에서 우측 담장 너머 매코비 코브에 보여요.'],
    ['kit','안티에이징 키트',45000,'노화에 따른 시즌 성장 감점만 35% 줄여요. 한 번 구입하면 은퇴까지 적용돼요.']
  ].map(function (x) { return Object.freeze({id:x[0], label:x[1], cost:x[2], text:x[3]}); });
  Object.freeze(items);
  var byId = Object.create(null);
  items.forEach(function (i) { byId[i.id] = i; });
  function natural(x, max) { return Number.isSafeInteger(x) && x > 0 && x <= max; }
  var houseIds=['house','house_villa','house_modern'];
  var towerIds=['tower','tower_brick','tower_glass'];
  var propertyIds=houseIds.concat(towerIds);
  function isHouse(id){return houseIds.indexOf(id)!==-1;}
  var gear = [
    ['bat-balance','밸런스 배트',2400,'contact',2],['bat-weight','웨이트 배트',2400,'power',2],
    ['bat-grip','미끄럼 방지 그립',1200,'contact',1],['bat-bands','타격 훈련 밴드',1200,'power',1],
    ['bat-gel','충격 흡수 장갑',1800,'contact',1],['bat-core','코어 훈련 도구',1800,'power',1],
    ['pit-seam','제구 훈련공',2400,'control',2],['pit-grip','피칭 그립 키트',2400,'stuff',2],
    ['pit-towel','릴리스 훈련 타월',1200,'control',1],['pit-band','피칭 저항 밴드',1200,'stuff',1],
    ['pit-velo','투구 동작 훈련구',2400,'velo',1],['pit-recovery','휴대용 회복 롤러',1800,'stamina',2]
  ].map(function(x){return {id:x[0],label:x[1],cost:x[2],stat:x[3],delta:x[4],kind:'basic',stats:{[x[3]]:x[4]}};}).concat([
    ['bat-soft-mitt','소프트 포구 글러브',1950,'judgment',{}, {catchError:.30}],
    ['bat-throw-grip','정밀 송구 그립',1950,'judgment',{}, {throwError:.35}],
    ['bat-steal-spikes','스타트 스파이크',2050,'judgment',{}, {steal:.06}],
    ['bat-sprint-spikes','가속 스파이크',2150,'judgment',{}, {steal:.08}],
    ['bat-endloaded','헤드웨이트 배트',3000,'trade',{contact:-1,power:4}],
    ['bat-short-barrel','숏배럴 배트',2900,'trade',{contact:4,power:-2}],
    ['bat-anchor-mitt','딥 포켓 글러브',2850,'trade',{speed:-2},{catchError:.45,throwError:.12}],
    ['bat-track-spikes','경량 트랙 스파이크',2950,'trade',{power:-2,speed:3},{steal:.08}],
    ['pit-field-mitt','마운드 수비 글러브',1900,'judgment',{}, {catchError:.30}],
    ['pit-throw-grip','견제 송구 그립',1900,'judgment',{}, {throwError:.35}],
    ['pit-command-kit','정밀 릴리스 키트',3000,'trade',{stuff:-2,control:4}],
    ['pit-fast-grip','강속구 그립',3000,'trade',{control:-2,velo:3}],
    ['pit-spin-seam','회전 보강 훈련구',2950,'trade',{velo:-2,stuff:4}],
    ['pit-pickoff-mitt','빠른 견제 글러브',2850,'trade',{stamina:-2},{throwError:.45,catchError:.12}]
  ].map(function(x){return {id:x[0],label:x[1],cost:x[2],kind:x[3],stats:x[4],judgment:x[5]||{}};}));
  // 1 = 1만원(게임 머니). 공개 리그 연봉 규모와 광고 사례를 참고한 밸런스 범위이며 실계약 단가가 아니다.
  var sponsorMarkets={
    kbo:{label:'KBO', ranges:[[300,900],[1000,2500],[3000,8000],[9000,20000]]},
    jp:{label:'NPB', ranges:[[600,1600],[1800,5000],[6000,18000],[20000,45000]]},
    us:{label:'MLB', ranges:[[1500,5000],[6000,16000],[20000,70000],[90000,300000]]}
  };
  var sponsorTiers=[
    {min:55,label:'지역 스폰서', rows:[
      ['local-shop','동네 스포츠 매장','SNS 홍보'],
      ['local-academy','지역 야구 아카데미','야구교실·팬 행사'],
      ['local-food','지역 외식 브랜드','매장 홍보']
    ]},
    {min:70,label:'중견 스폰서', rows:[
      ['regional-gear','야구 장비 전문 브랜드','장비 협찬·제품 촬영'],
      ['regional-sports','중견 스포츠웨어 브랜드','온라인 모델'],
      ['regional-retail','광역 유통 체인','지역 캠페인']
    ]},
    {min:85,label:'전국 대형 스폰서', rows:[
      ['national-sport','대형 스포츠 브랜드','시즌 전속 모델'],
      ['national-food','전국 식음료 기업','TV·디지털 광고'],
      ['national-auto','대표 자동차 브랜드','전국 캠페인']
    ]},
    {min:95,label:'최상위 스폰서', rows:[
      ['headline-signature','대형 스포츠용품 기업','시그니처 제품 캠페인'],
      ['headline-brand','대형 소비재 기업','대표 브랜드 캠페인'],
      ['headline-auto','대형 자동차 기업','프리미엄 앰배서더']
    ]}
  ];
  var legacyAds={
    sport:{id:'sport',label:'스포츠용품 캠페인',pay:3200},
    local:{id:'local',label:'지역 생활 캠페인',pay:2600},
    base:{id:'base',label:'야구교실 홍보 캠페인',pay:2900}
  };
  var sponsors=Object.create(null);
  sponsorTiers.forEach(function(t,i){
    t.rows=t.rows.map(function(r){
      var offer={id:r[0],sponsor:r[1],label:r[2],tier:i};
      sponsors[offer.id]=offer; return offer;
    });
  });
  function sponsorLeague(s) {
    var key=s.player.abroad&&s.player.abroad.league;
    return key==='jp'||key==='us'?key:'kbo';
  }
  function adHistory(raw) {
    var out={};
    Object.keys(raw||{}).forEach(function(k){
      var n=Number(k), a=raw[k];
      if(String(n)!==k || !natural(n,999))return;
      if(typeof a==='string'){
        if(Object.prototype.hasOwnProperty.call(legacyAds,a))out[k]=a;
        return;
      }
      if(!a || typeof a!=='object' || typeof a.id!=='string' || !sponsors[a.id] ||
        !Object.prototype.hasOwnProperty.call(sponsorMarkets,a.league))return;
      var r=sponsorMarkets[a.league].ranges[sponsors[a.id].tier];
      if(Number.isSafeInteger(a.pay)&&a.pay>=r[0]&&a.pay<=r[1]&&a.pay%10===0)
        out[k]={id:a.id,league:a.league,pay:a.pay};
    });
    return out;
  }
  function adReceipt(entry) {
    if(!entry)return null;
    if(typeof entry==='string')return legacyAds[entry];
    var def=sponsors[entry.id], market=sponsorMarkets[entry.league];
    return Object.assign({},def,entry,{size:entry.league==='us'&&def.tier===3?'글로벌 대형 스폰서':sponsorTiers[def.tier].label,market:market.label});
  }
  function joinAds(x,y) {
    var out=Object.assign({},x);
    Object.keys(y||{}).forEach(function(k){
      var a=out[k], b=y[k];
      if(!a || (typeof a!=='string' && (typeof b==='string' ||
        (b.pay<a.pay || (b.pay===a.pay && b.id+':'+b.league<a.id+':'+a.league)))))out[k]=b;
      else if(typeof a==='string'&&typeof b==='string'&&b<a)out[k]=b;
    });
    return out;
  }
  var gearById=Object.create(null);
  gear.forEach(function(g){gearById[g.id]=g;});
  var statusNames={contact:'컨택',power:'파워',speed:'주력',control:'제구',stuff:'구위',velo:'구속',stamina:'체력'};
  function history(raw,catalog) {
    var out={};
    Object.keys(raw||{}).forEach(function(k){
      var n=Number(k), id=raw[k];
      if(String(n)===k && natural(n,999) && typeof id==='string' && catalog.some(function(v){return v.id===id;})) out[k]=id;
    });
    return out;
  }
  function keyHash(key) {
    var h=2166136261;
    for(var i=0;i<key.length;i++)h=Math.imul(h^key.charCodeAt(i),16777619);
    return h>>>0;
  }
  function careerKey(s) {return String(s.cid||s.player.name||'career');}
  function offers(s) {
    if(!s||s.stage!=='pro'||!s.player||!natural(s.seasonNo,999))return [];
    var role=s.player.role, side=role==='B'?'bat-':role==='P'?'pit-':null;
    if(!side&&role!=='TW')return [];
    var key=careerKey(s)+':gear:v2:'+s.seasonNo+':';
    // Mix all bits before ranking so adjacent season seeds do not preserve the same order.
    function rank(g) {
      var h=keyHash(key+g.id);
      h=Math.imul(h^(h>>>16),0x85ebca6b);
      return (h^(h>>>13))>>>0;
    }
    var list=gear.filter(function(g){return !side||g.id.indexOf(side)===0;})
      .sort(function(a,b){return rank(a)-rank(b)||a.id.localeCompare(b.id);});
    var rows=['basic','judgment','trade'].map(function(k){return list.find(function(g){return g.kind===k;});});
    rows.push(list.find(function(g){return rows.indexOf(g)===-1;}));
    var bought=gearById[(clean(s.perks).gear||{})[s.seasonNo]];
    if(bought&&rows.indexOf(bought)===-1)rows[3]=bought;
    return rows;
  }
  function buyGear(s,id) {
    var item=offers(s).filter(function(g){return g.id===id;})[0], w=item&&wallet(s);
    if(!item||w.balance<item.cost || w.gearNow)return false;
    var p=clean(s.perks); p.gear=Object.assign({},p.gear);p.gear[s.seasonNo]=id;s.perks=p;return true;
  }
  function activeGear(s) {
    if(!s||s.stage!=='pro'||!s.player||!natural(s.seasonNo,999))return null;
    var g=gearById[(clean(s.perks).gear||{})[s.seasonNo]];
    var role=s.player.role;
    return g&&(role==='TW'||(role==='B'&&g.id.indexOf('bat-')===0)||(role==='P'&&g.id.indexOf('pit-')===0))?g:null;
  }
  function gearJudgment(s, side) {
    var g=activeGear(s);
    if(!g||!g.judgment||(side&&g.id.indexOf(side==='P'?'pit-':'bat-')!==0))return {};
    return Object.assign({},g.judgment);
  }
  function gearLabel(g) {
    var stats=Object.keys(g.stats||{}).sort(function(a,b){return g.stats[a]-g.stats[b];}).map(function(k){
      var n=g.stats[k];return statusNames[k]+(n<0?' −':' +')+Math.abs(n)+(k==='velo'?' km/h':'');
    });
    var j=g.judgment||{};
    if(j.catchError)stats.push('내 포구 실책 확률 −'+Math.round(j.catchError*100)+'%');
    if(j.throwError)stats.push('내 악송구 확률 −'+Math.round(j.throwError*100)+'%');
    if(j.steal)stats.push('내 2·3루 도루 성공률 +'+Math.round(j.steal*100)+'%p');
    return stats.join(' · ');
  }
  function playerWithGear(s) {
    if(!s||!s.player)return null;
    var pl=s.player, g=activeGear(s);
    if(!g||!pl.stats)return pl;
    var stats=Object.assign({},pl.stats);
    Object.keys(g.stats).forEach(function(k){
      if(Number.isFinite(stats[k]))stats[k]=Math.max(k==='velo'?100:1,stats[k]+g.stats[k]);
    });
    return Object.assign({},pl,{stats:stats,careerGear:gearJudgment(s),careerGearSpeed:stats.speed-pl.stats.speed||0});
  }
  function sponsorOffers(s) {
    if(!s||s.stage!=='pro'||!s.status||!s.player||!natural(s.seasonNo,999)||!Number.isFinite(s.status.fame))return [];
    var ads=clean(s.perks).ads||{}, prior=ads[s.seasonNo-1];
    if(ads[s.seasonNo])return [];
    var tier=-1;
    for(var i=0;i<sponsorTiers.length;i++)if(s.status.fame>=sponsorTiers[i].min)tier=i;
    if(tier<0)return [];
    var lg=sponsorLeague(s), range=sponsorMarkets[lg].ranges[tier], t=sponsorTiers[tier];
    var seed=careerKey(s)+':ad:'+s.seasonNo+':'+lg+':';
    var oldId=prior&&typeof prior==='object'&&prior.league===lg?prior.id:null;
    var renew=oldId&&sponsors[oldId].tier===tier&&s.status.opinion>=62;
    var fresh=t.rows.filter(function(x){return x.id!==oldId;}).sort(function(a,b){
      return keyHash(a.id+seed)-keyHash(b.id+seed)||a.id.localeCompare(b.id);
    });
    var choices=renew?[sponsors[oldId],fresh[0]]:fresh.slice(0,2);
    return choices.map(function(x){
      var isRenew=!!renew&&x.id===oldId;
      var roll=(keyHash(x.id+':fee:'+seed)%1001)/1000;
      var demand=(Math.min(s.status.fame,100)-t.min)/((sponsorTiers[tier+1]||{min:101}).min-t.min);
      var pay=Math.round((range[0]+(range[1]-range[0])*(.65*roll+.35*demand))/10)*10;
      if(isRenew)pay=Math.max(pay,prior.pay);
      return Object.assign(adReceipt({id:x.id,league:lg,pay:pay}),{renew:isRenew});
    });
  }
  function sponsorOffer(s) {return sponsorOffers(s)[0]||null;}
  function signSponsor(s,id) {
    var a=sponsorOffers(s).filter(function(x){return x.id===id;})[0];
    if(!a)return false;
    var p=clean(s.perks);p.ads=Object.assign({},p.ads);
    p.ads[s.seasonNo]={id:a.id,league:a.league,pay:a.pay};
    s.perks=p;return true;
  }

  function isProperty(id) { return propertyIds.indexOf(id)!==-1; }
  function isPlaceable(id) { return isProperty(id)||id==='gt'; }
  function parkId(x) { return typeof x==='string' && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(x) ? x : null; }
  function clean(raw) {
    var a=raw && Array.isArray(raw.owned) ? raw.owned : [];
    var owned=items.filter(function(x){return a.indexOf(x.id)!==-1;}).map(function(x){return x.id;});
    var locations={}, src=raw && raw.locations;
    propertyIds.concat('gt').forEach(function(id){
      var p=parkId(src && src[id]); if(p && (id!=='gt'||p!=='gwangju') && owned.indexOf(id)!==-1) locations[id]=p;
    });
    var p={owned:owned,locations:locations,carPrize:owned.indexOf('car')!==-1&&raw&&raw.carPrize===true};
    if(owned.indexOf('gt')!==-1&&raw&&raw.gtPrize===true)p.gtPrize=true;
    var hidden=raw&&Array.isArray(raw.storedHouses)?raw.storedHouses:[];
    var stored=houseIds.filter(function(id){return owned.indexOf(id)!==-1&&hidden.indexOf(id)!==-1;});
    if(stored.length)p.storedHouses=stored;
    var g=history(raw&&raw.gear,gear), ads=adHistory(raw&&raw.ads);
    if(Object.keys(g).length)p.gear=g;
    if(Object.keys(ads).length)p.ads=ads;
    return p;
  }
  function merge(a,b) {
    a=clean(a);b=clean(b);
    var locations={};
    propertyIds.concat('gt').forEach(function(id){
      var x=a.locations[id], y=b.locations[id]; // explicit beats unassigned; stable tie-break for concurrent snapshots.
      if(x || y) locations[id]=x && y ? (x<y?x:y) : x||y;
    });
    function join(x,y){var out=Object.assign({},x);Object.keys(y||{}).forEach(function(k){if(!out[k]||y[k]<out[k])out[k]=y[k];});return out;}
    return clean({owned:a.owned.concat(b.owned),locations:locations,carPrize:a.carPrize||b.carPrize,gtPrize:a.gtPrize||b.gtPrize,storedHouses:(a.storedHouses||[]).concat(b.storedHouses||[]),gear:join(a.gear,b.gear),ads:joinAds(a.ads,b.ads)});
  }
  function location(raw,id) {
    var p=clean(raw);
    if(p.owned.indexOf(id)===-1) return null;
    return id==='yacht' ? 'oracle' : id==='car' ? 'gwangju' : (p.locations[id]||null);
  }
  function availablePark(id,list) { return !!parkId(id)&&Array.isArray(list)&&list.indexOf(id)!==-1; }
  function assign(s,id,at,list) {
    if(!s || ['pro','retired'].indexOf(s.stage)===-1 || !isPlaceable(id) || !availablePark(at,list) || (id==='gt'&&at==='gwangju')) return false;
    var p=clean(s.perks);
    if(p.owned.indexOf(id)===-1 || p.locations[id]) return false;
    p.locations[id]=at;s.perks=p;return true;
  }
  function wallet(s) {
    var earned = 0, seen = Object.create(null);
    (s.records || []).forEach(function (r) {
      if (!r || !natural(r.season,999) || !natural(r.salary,100000000) || seen[r.season]) return;
      earned += r.salary; seen[r.season] = true;
    });
    var perks=clean(s.perks), owned=perks.owned;
    var spent=owned.reduce(function (n,id) { return n+((id==='car'&&perks.carPrize)||(id==='gt'&&perks.gtPrize)?0:byId[id].cost); },0);
    var g=perks.gear||{}, ads=perks.ads||{};
    var revenue=Object.keys(ads).reduce(function(sum,k){return sum+adReceipt(ads[k]).pay;},0);
    spent+=Object.keys(g).reduce(function(sum,k){return sum+gearById[g[k]].cost;},0);
    return {earned:earned, ads:revenue, adNow:adReceipt(ads[s.seasonNo]), gearNow:g[s.seasonNo]||null, spent:spent, balance:Math.max(0,earned+revenue-spent), owned:owned};
  }
  function purchase(s,id,at,available) {
    if (!s || s.stage !== 'pro' || typeof id !== 'string' || !byId[id]) return false;
    if (isPlaceable(id) && (!availablePark(at,available)||(id==='gt'&&at==='gwangju'))) return false;
    var w=wallet(s);
    if(w.balance<byId[id].cost || w.owned.indexOf(id)!==-1) return false;
    s.perks=merge(s.perks,{owned:[id],locations:isPlaceable(id)?{[id]:at}:{}});
    return true;
  }
  function grantCar(s) {
    if(!s||s.stage!=='pro')return false;
    var p=clean(s.perks);if(p.owned.indexOf('car')!==-1)return false;
    s.perks=merge(p,{owned:['car'],carPrize:true});return true;
  }
  // 홈런존 경품. 챔필(gwangju)은 스포츠카, 외야 넓은 구장은 그랜드투어러를 그 구장에 전시(이미 있으면 스포츠카). 받은 차 id 또는 false.
  var prizeParks=['jamsil','coors','comerica','chase'];
  function grantPrize(s,at) {
    if(!s||s.stage!=='pro')return false;
    if(at==null||at==='gwangju')return grantCar(s)?'car':false;
    if(prizeParks.indexOf(at)===-1)return false;
    var p=clean(s.perks);
    if(p.owned.indexOf('gt')===-1){s.perks=merge(p,{owned:['gt'],locations:{gt:at},gtPrize:true});return 'gt';}
    return grantCar(s)?'car':false;
  }
  function ageRelief(s) { return clean(s && s.perks).owned.indexOf('kit')!==-1 ? .35 : 0; }
  function storeHouse(s,id,stored) {
    if(!s || ['pro','retired'].indexOf(s.stage)===-1 || !isHouse(id) || typeof stored!=='boolean')return false;
    var p=clean(s.perks);
    if(p.owned.indexOf(id)===-1)return false;
    var hidden=(p.storedHouses||[]).filter(function(x){return x!==id;});
    if(stored)hidden.push(id);
    if(hidden.length)p.storedHouses=hidden;
    else delete p.storedHouses;
    s.perks=p;
    return true;
  }
  function backdrop(s,at,homeAt) {
    if(!s || s.stage!=='pro' || !parkId(at)) return [];
    var p=clean(s.perks), hidden=p.storedHouses||[];
    return p.owned.filter(function(id){
      if(hidden.indexOf(id)!==-1)return false;
      if(isProperty(id)&&homeAt!==undefined)return parkId(homeAt)===at;
      return (isPlaceable(id)||id==='yacht'||id==='car') && location(s.perks,id)===at;
    });
  }
  function find(cat,id) { return (cat||[]).filter(function (x) { return x && x.unique===true && x.id===id; })[0]; }
  function active(skill,p) {
    if (!skill || skill.disabled || !p) return false;
    var r=skill.fit && skill.fit.role, needs=skill.requires || {}, mods=(skill.effect||{}).mods||{};
    if (r && p.role!=='TW' && p.role!==r) return false;
    if (Array.isArray(needs.positions) && needs.positions.indexOf(p.position)===-1) return false;
    if (Array.isArray(needs.roles) && needs.roles.indexOf(p.prole)===-1) return false;
    if (Array.isArray(needs.pitches) && !(p.pitches||[]).some(function (q) { return q && !q.off && needs.pitches.indexOf(q.id)!==-1; })) return false;
    return Object.keys(mods).some(function(k){return Number.isFinite(mods[k]) && mods[k]!==0 && Number.isFinite((p.stats||{})[k]);});
  }
  function cleanChoice(raw,cat) {
    if (!raw || !Array.isArray(raw.ids)) return null;
    var ids=raw.ids.filter(function(id,i,a){return a.indexOf(id)===i && find(cat,id);}).slice(0,3);
    return ids.length ? {ids:ids, replace:typeof raw.replace==='string' && /^sk[0-9]{2,6}$/.test(raw.replace)?raw.replace:null} : null;
  }
  function offer(s,cat,S,T,ctx,rng) {
    var p=s.player, known=(p.skills||[]).filter(function(id){return find(cat,id);}), old=known[0] || s.obsoleteSkill || null;
    var obsolete=!!old && !active(find(cat,old),p);
    if (old && !obsolete) return null;
    if (!obsolete && !S.canGrant(ctx.ovr,ctx.award,T,ctx)) return null;
    var prev=cleanChoice(s.skillChoice,cat);
    if(prev && prev.replace===(obsolete?old:null) && prev.ids.every(function(id){return active(find(cat,id),p);})) return prev;
    var list=(cat||[]).filter(function(x){return x && x.unique && x.id!==old && active(x,p);});
    var preferred=list.filter(function(x){
      var side=x.fit && x.fit.role;
      return S.fits(x,p.role==='TW'&&side?Object.assign({},p,{role:side,type:side==='P'?p.ptype:p.type}):p,false);
    });
    var other=list.filter(function(x){return preferred.indexOf(x)===-1;});
    var ids=[];
    [preferred,other].forEach(function(a){
      while(a.length && ids.length<3) ids.push(a.splice(Math.floor(rng.next()*a.length),1)[0].id);
    });
    return ids.length?{ids:ids,replace:obsolete?old:null}:null;
  }
  function choose(s,id,cat) {
    var c=cleanChoice(s.skillChoice,cat);
    if(s.stage!=='pro'||!c||c.ids.indexOf(id)===-1||!active(find(cat,id),s.player)) return false;
    var old=(s.player.skills||[]).filter(function(k){return find(cat,k);})[0] || s.obsoleteSkill || null;
    if(old!==c.replace || old && active(find(cat,old),s.player)) return false;
    s.player.skills=(s.player.skills||[]).filter(function(x){return !find(cat,x)&&x!==old;}).concat([id]);
    s.skillChoice=null;
    delete s.obsoleteSkill;
    return true;
  }
  function modsText(skill,p) {
    var labels={contact:'컨택',power:'파워',speed:'주력',control:'제구',stuff:'구위',velo:'구속',stamina:'체력',field:'수비',bunt:'번트',eye:'선구안'};
    var m=skill && skill.effect && skill.effect.mods || {};
    return Object.keys(m).filter(function(k){return Number.isFinite(m[k])&&m[k]!==0&&Number.isFinite((p.stats||{})[k]);})
      .map(function(k){return (labels[k]||k)+(m[k]>0?' +':' ')+m[k];}).join(' · ');
  }
  return {items:items,clean:clean,merge:merge,wallet:wallet,purchase:purchase,assign:assign,grantCar:grantCar,grantPrize:grantPrize,prizeParks:prizeParks.slice(),isProperty:isProperty,isHouse:isHouse,isPlaceable:isPlaceable,offers:offers,buyGear:buyGear,gearLabel:gearLabel,gearJudgment:gearJudgment,playerWithGear:playerWithGear,sponsorOffer:sponsorOffer,sponsorOffers:sponsorOffers,signSponsor:signSponsor,location:location,ageRelief:ageRelief,storeHouse:storeHouse,backdrop:backdrop,find:find,active:active,cleanChoice:cleanChoice,offer:offer,choose:choose,modsText:modsText};
});;
var ENGINE_REAL = (function(){'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
let PARK=null,G=null,LGE=null;
const ENGINE_PARK={dims:[99,115.3,122,115.3,99],wall:3.4};
function enginePark(p){const d=p&&p.dims||{};const n=v=>typeof v==='number'&&v>=60&&v<=160?v:null;
  ENGINE_PARK.dims=[n(d.lf)||99,n(d.lcf)||115.3,n(d.cf)||122,n(d.rcf)||115.3,n(d.rf)||99];
  ENGINE_PARK.wall=typeof(p&&p.wall)==='number'&&p.wall>=1&&p.wall<=15?p.wall:3.4}
const fenceOld=th=>95+15*Math.cos(th*2*D2R),refReal=th=>99+23*Math.cos(th*2*D2R);
const fence=th=>{const a=clamp(th,-45,45),f=(a+45)/22.5,i=Math.min(3,Math.floor(f)),t=f-i,D=ENGINE_PARK.dims;return (D[i]+(D[i+1]-D[i])*t)*fenceOld(a)/refReal(a)};
const wallH=()=>ENGINE_PARK.wall;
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
    if(vh>0&&r>=fr-0.35){if(y>hw){over=true;tOver=t;S.push([t,r,y]);for(let k=1;k<=12;k++)S.push([t+k*dt,r+vh*dt*k,Math.max(0,y+vy*dt*k-4.9*(dt*k)**2)]);break}
      r=fr-0.35;if(!wall)wallContact=[t,th,y];vh=-vh*K.wE;if(!roll)vy*=0.7;if(!wall)wallB=roll?9:nb;wall=true}
    S.push([t,r,y]);if(roll&&Math.abs(vh)<0.15)break}
  return{S,wall,over,tOver,wallB,wallContact}}
function ofPick(K,S,th,keys){let best=null;
  for(const k of keys){const f=FP[k],isOF=k==='LF'||k==='CF'||k==='RF';

    const sp=isOF?K.ofV*(k==='CF'?1.06:(K.cornerR||1))*K.rangeOF*(K.pickV||1):K.ifV*K.rangeIF*(k==='C'?.9:1),re=(isOF?K.ofReact:K.ifReact)+(S[0][1]>Math.hypot(f[0],f[2])-3?(K.turnT||0):0);let c=null;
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
  const runT=b=>(K.run1-0.15+(b-1)*K.runB)*(1-K.spdR*(K.spK||0));
  const OFK=['LF','CF','RF'];
  const BASE=[null,[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4],[0,0,0]];

  const thr=(from,b)=>{const d=Math.hypot(from[0]-BASE[b][0],from[2]-BASE[b][2]),dir=d/K.thrV*(d>K.relayD?1+(d-K.relayD)/150:1);return Math.min(dir,d>K.relayD?d/(K.thrV*K.relayV)+K.relayT:dir)+0.35};

  const extent=(ret,from)=>{let b=1;for(const k of [2,3,4]){if(runT(k)+K.safe+(k>=3?K.safe3:0)+(k===4?(K.safe4??-0.2):0)+N()*0.35<ret+thr(from,k))b=k;else break}return b};
  const PKK=OFK.concat(['1B','2B','SS','3B','P','C']);
  const pickUp=(S,keys=OFK)=>{const c=ofPick(K,S,th,keys);return{...c,ret:c.t+K.pickT,from:P(c.r,th)}};

  const capB=(b,r)=>r<49?Math.min(b,1):r<73?Math.min(b,2):b;
  if(la<K.gbLA&&typeof NineGround!=='undefined'){
    const A=physicalGround(th,ev,la,K),p=A.pk;
    if(A.if){

      const safe=!G&&runT(1)+N()*.25 < p.t+Math.hypot(p.land[0]-BASE[1][0],p.land[2]-BASE[1][2])/(K.ifThr||K.thrV)+.35-((K.ifQ&&K.ifQ[p.k])||0);
      return groundByPath(A,th,ev,la,safe?'1B':'OUT',safe?'IFH':'GO');
    }
    let b=extent(p.t+K.pickT,p.land);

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
      const rate=K.fRate?K.fRate(k):1,can=rate*K.ifV*Math.max(0,tReach-K.ifReact)*K.rangeIF*(1+0.1*(G?dsVal():0));
      if(lat<=can+0.6){const tf=Math.max(tReach,K.ifReact+lat/(rate*K.ifV*K.rangeIF))+0.3,tThrow=Math.hypot(f[0]-19.4,f[2]-19.4)/(K.armAt?K.armAt(k,K.ifThr||K.thrV):(K.ifThr||K.thrV))+0.45-((K.ifQ&&K.ifQ[k])||0);
        const tot=tf+tThrow; if(!best||tot<best.tot)best={k,tot,lat,can,tf}}}
    if(best){const beat=runT(1)+N()*0.25<best.tot;
      if(!beat)return{th,dist:Math.hypot(FP[best.k][0],FP[best.k][2]),type:'gb',res:'OUT',how:'GO',fielder:best.k,T:0.6+Math.hypot(FP[best.k][0],FP[best.k][2])/vg*0.5,h:0.8,ev,la};
      return{th,dist:22+R()*8,type:'gb',res:'1B',how:'IFH',fielder:best.k,T:0.9,h:0.8,ev,la,ifThr:best.tot,ifRun:runT(1),ifTf:best.tf,ifStr:best.lat-best.can}}


    const G0=ofGround(K,th,28,28/vg,vg*K.gbV,0,0),pk=pickUp(G0.S);let b=extent(pk.ret,pk.from);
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
    if(yR>rim.h){o.outPark=true;o.rim=rim;if(bayRF(th)){o.splash=true;o.dist=Math.max(dist,bnd(th)+22)}else o.dist=Math.max(dist,rim.r+12)}
    return o}
  if(blk)dist=fr-0.4;
  const L=P(Math.min(dist,fr-0.5),th);

  let bestF=null;
  let bestIF=null;
  for(const k of IF.concat(OF,type==='fb'&&dist<25?['C']:[])){const f=FP[k],d=Math.hypot(f[0]-L[0],f[2]-L[2]);const isOF=OF.includes(k);
    const sp=(isOF?K.ofV*(k==='CF'?1.06:(K.cornerR||1)):K.ifV*(type==='fb'?1.15:1))*(isOF?K.rangeOF:K.rangeIF),react=isOF?K.ofReact:K.ifReact;
    const margin=sp*Math.max(0,hang-react)-d; if(!bestF||margin>bestF.m)bestF={k,m:margin,d};if(!isOF&&(!bestIF||margin>bestIF.m))bestIF={k,m:margin,d}}
  const pc=1/(1+Math.exp(-bestF.m/K.catchS));
  if(!blk&&R()<pc){const isIF=IF.includes(bestF.k)||bestF.k==='C';return{th,dist:Math.min(dist,fr-0.6),type,res:'OUT',how:isIF?(type==='fb'?'IF':'LO'):'FO',fielder:bestF.k,T:hang,h:apex,ev,la}}

  const gcOf=k=>k==='CF'?(K.gcCF??0.15):(K['gc'+k]??0.10);

  if(dist<50&&bestIF&&bestIF.m>-5&&R()<K.ifDive)return{th,dist,type,res:'OUT',how:type==='fb'?'IF':'LO',fielder:bestIF.k,great:true,T:hang,h:apex,ev,la};

  const sc=K.phyD/K.phyT*cy,vhL=Math.max(4,(PF.vxL||15)*sc),vyL=Math.abs(PF.vyL||12);
  const G0=blk?ofGround(K,th,fr-0.35,hang,-vhL*K.wE,Math.max(0.3,yAt),-vyL*0.5):ofGround(K,th,dist,hang,vhL,0.001,-vyL);
  const line=Math.abs(th)>=K.lineTh;
  const stationMeta=limit=>globalThis.NineNeonHangar?.has(PARK?.id)&&globalThis.NineNeonHangar?.contacts
    ?{stationContacts:NineNeonHangar.contacts(G0.S,true,r=>P(r,th),limit),
      stationWall:blk?[hang,th,Math.max(.3,yAt)]:G0.wallContact?.[0]<=limit?G0.wallContact:null}:{};
  if(G0.over){const pk=pickUp(G0.S.filter(x=>x[0]<=G0.tOver));return{th,dist,type,res:'2B',how:'GRD',fielder:pk.k,T:hang,h:apex,ev,la,post:postPath(G0.S),pick:null,grdT:G0.tOver,...stationMeta(G0.tOver)}}
  const pk=pickUp(G0.S,PKK),wall=blk||(G0.wall&&G0.wallB<=1),hop=!blk&&wall;
  let b=capB(extent(pk.ret,pk.from),pk.r);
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

    var parkById = Object.create(null), rosterById = Object.create(null);
    league.clubs.forEach(function (c) { parkById[c.id] = c.park || null; rosterById[c.id] = []; });
    // v10 구장이 없는 구단의 홈구장(실명판 해외 구단): opts.parkFor(구단 id, 내 선수) → 구장 자료 또는 null
    function parkOf(id, ctx) {
      if (parkById[id]) return parkById[id];
      if (typeof opts.parkFor !== 'function' || !ctx || !ctx.player) return null;
      try { return opts.parkFor(id, ctx.player) || null; } catch (e) { return null; }
    }
    league.players.forEach(function (p) { if (has(rosterById, p.club)) rosterById[p.club].push(p); });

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
      staff[c.id] = { bats: bats, sp: sp, rp: rp };
    });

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
      return { id: p.id, me: !!me, contact: num(p.contact, 40), power: num(p.power, 40), speed: num(p.speed, defSpeed) };
    }
    function pitcherOf(p, me, pitches) {
      var list = (pitches || leaguePitches(p)).filter(function (x) { return x && !x.off && PINFO[x.id]; });
      if (!list.length) list = [{ id: PT.list[0].id, lv: num(p.stuff, 50) }];
      return { id: p.id, me: !!me, control: num(p.control, 40), stuff: num(p.stuff, 40), velo: clamp(num(p.velo, 140), 110, 170), pc: 0, outs: 0, pitches: list, log: Object.create(null) };
    }
    function meBatter(s, player) {
      var b=batterOf({ id: 'me', contact: s.contact, power: s.power, speed: s.speed },true);
      b.gearSteal=clamp(num(player&&player.careerGear&&player.careerGear.steal,0),0,.10);
      return b;
    }
    function mePitcher(s, player) { return pitcherOf({ id: 'me', control: s.control, stuff: s.stuff, velo: s.velo }, true, player && player.pitches); }

    // ---- 공 하나 (컴퓨터·직접 플레이 공통) ----
    function gauss(rng) { return rng.normal(0, 1); }
    function inZone(x, y) { return Math.abs(x) <= E.zoneX && y >= E.zoneLow && y <= E.zoneHigh; }
    function nearZone(x, y) { return Math.abs(x) <= 0.38 && y >= 0.29 && y <= 1.21; }
    function aimSd(pit) {
      var fat = Math.max(0, pit.pc - E.fatigueFrom) / 100;
      return 0.03 + Math.max(0, 100 - pit.control) * 0.0021 + fat * 0.05;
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
    function aiAim(rng, balls, strikes) {
      var zoneAim = clamp(E.zoneAim + E.zoneAimBall * balls - E.zoneAimStrike * strikes, 0.2, 0.95);
      if (rng.chance(zoneAim)) return { x: (rng.next() * 2 - 1) * E.zoneX * 0.85, y: E.zoneLow + rng.next() * (E.zoneHigh - E.zoneLow) };
      var side = rng.chance(0.5) ? 1 : -1;
      return { x: side * (E.zoneX + rng.next() * 0.16), y: 0.3 + rng.next() * 0.95 };
    }

    // 실제 공: 조준점 + 제구 흩어짐, 구종 구속·변화구 여부·구위 보정
    function throwPitch(rng, pit, pick, aim) {
      pit.pc++;
      var fat = Math.max(0, pit.pc - E.fatigueFrom) / 100, sd = aimSd(pit), info = PINFO[pick.id];
      var x = aim.x + gauss(rng) * sd, y = aim.y + gauss(rng) * sd;
      var velo = Math.round(pit.velo + num(info.dv, 0) - fat * 3);
      var S = clamp(pit.stuff + (num(pick.lv, 60) - 60) * num(PT.stuffPerLv, 0), 1, 120);
      if (pit.me) { var l = pit.log[pick.id] || (pit.log[pick.id] = { n: 0, v: 0 }); l.n++; l.v += velo; }
      return { id: pick.id, label: info.label, x: x, y: y, ax: aim.x, ay: aim.y, velo: velo, brk: !!info.brk, S: S, zone: inZone(x, y), near: nearZone(x, y), D: 17.2 / (velo / 3.6) };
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
    function swingAt(rng, bat, p, dt) {
      var c = clamp(bat.contact, 1, 120), w = timingWindow(c, p.S), ad = Math.abs(dt), wF = w * BAL.wF;
      if (dt <= 0.2 && ad < w && (p.zone || (p.near && rng.chance(0.7)))) {
        var q = 1 - ad / w;
        if (!p.zone) q *= 0.7;
        if (rng.chance(0.05 - q * 0.08)) return { kind: 'foul', q: q };
        var K = Object.assign({}, BAL, { pv: p.velo, carry: 1, spK: (bat.speed - 55) / 45, ifQ: {}, gcCF: 0, gcLF: 0, gcRF: 0 });
        var h = real.bipJudge(q, num(bat.power, 40) / 100, c / 100, p.S / 100, K, function () { return rng.next(); }, function () { return gauss(rng); });
        return { kind: 'inplay', res: h.res, how: h.how, type: h.type, q: q };
      }
      if (dt <= 0.2 && ad < wF && p.near) {
        var x = (ad - w) / (wF - w);
        var pf = clamp(BAL.fcB - BAL.fcX * x + (c - 60) * BAL.fcC - (p.S - 60) * BAL.fcS - (p.brk ? BAL.fcBrk : 0), 0.05, 0.95);
        if (rng.chance(pf)) return { kind: 'foul' };
      }
      return { kind: 'whiff' };
    }

    // 한 타석(컴퓨터끼리). 직접 플레이는 live()가 같은 함수를 공 하나씩 부른다.
    function plateAppearance(rng, bat, pit) {
      var balls = 0, strikes = 0;
      var hbpP = E.hbpBase + Math.max(0, 70 - pit.control) * E.hbpPerCtl;
      if (rng.chance(hbpP)) { pit.pc += 1 + rng.int(0, 3); return { res: 'HBP' }; }
      for (var n = 0; n < 20; n++) {
        var p = throwPitch(rng, pit, selectPitch(rng, pit, strikes), aiAim(rng, balls, strikes));
        if (!aiSwings(rng, bat, p, balls, strikes)) {
          if (p.zone) { strikes++; if (strikes >= 3) return { res: 'K', looking: true }; }
          else { balls++; if (balls >= 4) return { res: 'BB' }; }
          continue;
        }
        var r = swingAt(rng, bat, p, aiTiming(rng, bat, p));
        if (r.kind === 'inplay') return { res: r.res, how: r.how, type: r.type };
        if (r.kind === 'foul') { if (strikes < 2) strikes++; continue; }
        strikes++;
        if (strikes >= 3) return { res: 'K' };
      }
      return { res: 'OUT', how: 'GO', type: 'gb' };
    }

    // ---- 주자 진루 (밸런스 숫자는 tuning.engine.run) ----
    function advance(rng, st, ev, batter) {
      var R = E.run, B = st.bases, runs = [], outs = 0, dp = false, tp = false, sf = false;
      var spd = function (r) { return r ? (r.speed - 55) / 45 : 0; };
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
    function newSeason() { season = { env: { bat: emptyBat(), pit: emptyPit() }, parts: [], post: emptyPart(null) }; }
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
      def.pitcher = p; p.pc = 0; p.outs = 0;
      def.used.push(p);
      if (p.me && def.meRelief) { def.meRelief.used = true; g.meIn = { side: side, lead: g.score[side] - g.score[1 - side], blown: false }; }
    }
    function nextPen(def) {
      while (def.pen.length) { var p = def.pen.shift(); if (!p.me) return p; }
      return null;
    }
    function maybeChangePitcher(rng, g, def, defSide, st, opts) {
      if (opts.noChange) return;
      var p = def.pitcher;
      // 내 선수 불펜 등판: 이닝 시작(아웃 0, 주자 없음)에 보직 조건이 맞으면
      if (g.score && st.outs === 0 && !st.bases[0] && !st.bases[1] && !st.bases[2] && reliefReady(g, def, defSide)) {
        bringIn(g, def, defSide, def.meRelief.pit); return;
      }
      if (p.me && p.limit) {
        if (p.outs >= p.limit.outs || p.pc >= p.limit.pc) { var n = nextPen(def); if (n) bringIn(g, def, defSide, n); }
        return;
      }
      if (p === def.starter) {
        var tired = p.pc >= E.starterPitches + (p.me ? E.mePitchBonus : 0);
        var shelled = def.starterRuns >= E.starterHook;
        if (tired || shelled) { var nx = nextPen(def); if (nx) bringIn(g, def, defSide, nx); }
      } else if (p.pc >= E.relieverPitches) { var nr = nextPen(def); if (nr) bringIn(g, def, defSide, nr); }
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

    // ---- 한 이닝 절반 ----
    function halfInning(rng, g, side, opts) {
      opts = opts || {};
      var off = g.teams[side], def = g.teams[1 - side];
      var st = { outs: opts.outs || 0, bases: (opts.bases || [null, null, null]).slice() };
      var runs = 0, guard = 0, events = [];
      while (st.outs < 3 && guard++ < 40) {
        if (opts.walkoffNeed != null && runs >= opts.walkoffNeed) break;
        maybeChangePitcher(rng, g, def, 1 - side, st, opts);
        var pit = def.pitcher, bat = off.lineup[off.idx % off.lineup.length];
        off.idx++;
        stealTry(rng, st, def, g);
        if (st.outs >= 3) break;
        var before = g.score ? leader(g) : 0;
        var ev = plateAppearance(rng, bat, pit);
        var adv = advance(rng, st, ev, bat);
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
        if (g.score) { g.score[side] += adv.runs.length; checkLead(g, before, side); }
      }
      return { runs: runs, events: events, outs: st.outs };
    }

    function stealTry(rng, st, def, g) {
      var B = st.bases, r = B[0];
      if (!r || B[1] || st.outs >= 2 || r.speed < E.steal.minSpeed) return;
      if (!rng.chance((r.speed - E.steal.minSpeed) * E.steal.tryPer)) return;
      var rl = g.lines[r.id] || (g.lines[r.id] = emptyBat());
      if (rng.chance(clamp(E.steal.base + (r.speed - E.steal.minSpeed) * E.steal.per+(r.gearSteal||0), 0.3, r.gearSteal ? .98 : .95))) { rl.sb++; B[1] = r; B[0] = null; }
      else {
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
    function today(ctx) { return ctx && ctx.player && ctx.playing ? todayJob(ctx) : null; }

    function teamFor(id, ctx, gameNo) {
      var s = staff[id], meHere = ctx && ctx.player && ctx.playerTeam === id && ctx.playing;
      var mine = meHere ? (ctx.playerStats || ctx.player.stats || {}) : null, job = meHere ? todayJob(ctx) : {};
      var lineup = s.bats.map(function (p) { return batterOf(p); });
      if (job.bat) {
        lineup.sort(function (a, b) { return batVal(b) - batVal(a); });
        lineup.pop();
        var me = meBatter(mine,ctx.player);
        var at = 0; while (at < lineup.length && batVal(lineup[at]) > batVal(me)) at++;
        lineup.splice(Math.min(at, E.lineup - 1), 0, me);
      }
      var starter = job.start ? mePitcher(mine, ctx.player) : pitcherOf(s.sp[(gameNo || 0) % s.sp.length]);
      if (job.start && job.spec && job.spec.outs) starter.limit = { outs: job.spec.outs, pc: job.spec.pc || 99 };
      var t = { id: id, lineup: lineup, idx: 0, starter: starter, pitcher: starter, pen: s.rp.map(function (p) { return pitcherOf(p); }), allowed: 0, starterRuns: 0, used: [starter], meRelief: null };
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
        teams: [teamFor(away, ctx, gameNo), teamFor(home, ctx, gameNo + 2)], lines: Object.create(null), plines: Object.create(null),
        score: [0, 0], inning: 1, winCand: [null, null], lossCand: [null, null], meIn: null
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
        // 리그 환경 누적(두 팀 모두 같은 엔진으로 뛴 정규시즌 경기)
        Object.keys(g.lines).forEach(function (k) { addInto(season.env.bat, g.lines[k]); });
        Object.keys(g.plines).forEach(function (k) { addInto(season.env.pit, g.plines[k]); });
      }
      if (!(ctx && ctx.playing && ctx.playerTeam)) return res;
      var mySide = ctx.playerTeam === home ? 1 : 0, myTeam = g.teams[mySide];
      var won = score[mySide] > score[1 - mySide], lost = score[mySide] < score[1 - mySide];
      var dst = ctx.post ? season.post : partFor(ctx.playerTeam);
      res.me = { pitched: false };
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
      var S = { side: o.side, balls: 0, strikes: 0, outs: o.st.outs, runs: 0, slam: false, done: false, outcome: null, last: null, log: [], lead: o.lead, type: o.m.type || null };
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
        if (b.pa > 0) {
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
    function exportSeason() { return JSON.parse(JSON.stringify(season)); }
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
    }

    return {
      simGame: simGame, playMoment: playMoment, live: live, today: today, newSeason: newSeason, seasonLine: seasonLine, envTotals: envTotals, addMoment: addMoment,
      exportSeason: exportSeason, importSeason: importSeason, plateAppearance: plateAppearance
    };
  }

  return { create: create, BAT_KEYS: BAT_KEYS, PIT_KEYS: PIT_KEYS };
});;
/* 선수 키우기 어댑터 — 가명 리그(alias)
   career/data/alias-league.json(가상 10구단·가명 선수)과 skills.json(고유 기술 툴팁·효과, 이름 없음)을 core에 넘긴다.
   화면 표시용 구단·선수 이름은 이 어댑터에서만 나온다. DOM을 쓰지 않는다.

   만들기: CareerAdapters.alias.create({ league, skills, tuning, core, engine? })
     league  : alias-league.json 객체
     skills  : skills.json 객체. 기술 이름은 없고 화면에는 '[선수명] 고유 기술'로만 보인다(skillLabel).
     tuning  : tuning.json 객체
     core    : { league: CareerCore.league, skills?: CareerCore.skills } (브라우저에서는 생략하면 window.CareerCore 사용)
     engine  : 선택. career/engine/sim.js가 만든 { simGame, playMoment, newSeason, seasonLine }. 빌드된 가명판은 이것을 넘긴다.
   ctx(simGame·playMoment 공통): { rng, player?, playerTeam?, playing?, gameNo?, event? } */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerAdapters = root.CareerAdapters || {}; root.CareerAdapters.alias = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STORAGE_PREFIX = 'sig-alias:';
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  function fail(msg) { throw new TypeError('alias league: ' + msg); }

  // 묶어 넣은 데이터라도 모양을 확인한다(가져온 값처럼 다룬다).
  function validateLeague(league, teamCount) {
    if (!league || typeof league !== 'object' || league.schema !== 'sig-alias-league') fail('schema');
    if (!Array.isArray(league.clubs) || league.clubs.length !== teamCount) fail('clubs');
    var ids = Object.create(null);
    league.clubs.forEach(function (c) {
      if (!c || typeof c.id !== 'string' || !/^[a-z]\d{2}$/.test(c.id) || ids[c.id]) fail('club id');
      if (typeof c.name !== 'string' || typeof c.short !== 'string' || !/^#[0-9a-f]{6}$/i.test(String(c.color))) fail('club fields');
      ids[c.id] = 0;
    });
    if (!Array.isArray(league.players) || !league.players.length) fail('players');
    league.players.forEach(function (p) {
      if (!p || typeof p.id !== 'string' || typeof p.name !== 'string' || !has(ids, p.club)) fail('player');
      ids[p.club]++;
    });
    Object.keys(ids).forEach(function (k) { if (!ids[k]) fail('empty club ' + k); });
  }

  function mean(arr) { return arr.length ? arr.reduce(function (s, x) { return s + x; }, 0) / arr.length : 0; }

  function create(opts) {
    opts = opts || {};
    var tuning = opts.tuning, league = opts.league, engine = opts.engine || null;
    var core = opts.core || (typeof globalThis !== 'undefined' && globalThis.CareerCore) || {};
    if (!tuning || !tuning.adapter || !tuning.sim) fail('tuning');
    if (!core.league || typeof core.league.quickSim !== 'function') fail('core.league');
    validateLeague(league, typeof opts.teamCount === 'number' ? opts.teamCount : tuning.start.teamCount);
    var A = tuning.adapter, W = tuning.overall;

    var catalog = (opts.skills && Array.isArray(opts.skills.skills)) ? opts.skills.skills : [];
    var skillName = (core.skills && typeof core.skills.displayName === 'function') ? core.skills.displayName : function (n) {
      var s = typeof n === 'string' ? n.replace(/\s+/g, ' ').trim().slice(0, 20) : '';
      return (s || '선수') + ' 고유 기술';
    };
    var traitMods = opts.traits && typeof opts.traits.mods === 'function' ? opts.traits.mods : null;   // 특성(실명판)의 평균 환산 보정
    var skillById = Object.create(null);
    catalog.forEach(function (s) { if (s && typeof s.id === 'string') skillById[s.id] = s; });

    // 해외 리그(실명판)는 리그·지구·로고 id·본게임 구단 키를 더 가진다
    var clubs = league.clubs.map(function (c) {
      var o = { id: c.id, name: c.name, short: c.short, color: c.color };
      if (typeof c.league === 'string' && /^[A-Z]{2}$/.test(c.league)) o.league = c.league;
      if (typeof c.div === 'string' && /^[ECW]?$/.test(c.div)) o.div = c.div;
      if (typeof c.logo === 'string' && /^(npb-)?[a-z]{2,16}$/.test(c.logo)) o.logo = c.logo;
      if (typeof c.key === 'string' && c.key.length <= 30) o.key = c.key;
      return o;
    });
    var parkById = Object.create(null), rosterById = Object.create(null);
    league.clubs.forEach(function (c) { parkById[c.id] = c.park || null; rosterById[c.id] = []; });
    league.players.forEach(function (p) { rosterById[p.club].push(p); });

    function batVal(p) {
      return (p.contact || 0) * W.B.contact + (p.power || 0) * W.B.power + (typeof p.speed === 'number' ? p.speed : A.defaultSpeed) * W.B.speed;
    }
    function pitVal(p) { return (p.control || 0) * W.P.control + (p.stuff || 0) * W.P.stuff; }
    function topMean(list, fn, n) { return mean(list.map(fn).sort(function (a, b) { return b - a; }).slice(0, n)); }

    var raw = Object.create(null);
    clubs.forEach(function (c) {
      var r = rosterById[c.id];
      var bats = r.filter(function (p) { return !p.isP; });
      var sp = r.filter(function (p) { return p.isP && p.role === 'SP'; });
      var rp = r.filter(function (p) { return p.isP && p.role !== 'SP'; });
      if (!sp.length) sp = r.filter(function (p) { return p.isP; });
      if (!rp.length) rp = sp;
      raw[c.id] = {
        bat: topMean(bats, batVal, A.lineup),
        pit: A.starterWeight * topMean(sp, pitVal, A.rotation) + (1 - A.starterWeight) * topMean(rp, pitVal, A.bullpen)
      };
    });
    var avgBat = mean(clubs.map(function (c) { return raw[c.id].bat; })) || 1;
    var avgPit = mean(clubs.map(function (c) { return raw[c.id].pit; })) || 1;
    var strengthById = Object.create(null);
    clubs.forEach(function (c) {
      strengthById[c.id] = { bat: tuning.sim.pivot * raw[c.id].bat / avgBat, pit: tuning.sim.pivot * raw[c.id].pit / avgPit };
    });

    // 가상 구단 영구 결번: 구단 id 해시로 tuning.draft.presetRetired 개수만큼(1~99 사이, 고정)
    var presetRetired = Object.create(null);
    clubs.forEach(function (c) {
      var h = 2166136261, out = [], n = (tuning.draft && tuning.draft.presetRetired) || 0;
      for (var i = 0; i < c.id.length; i++) { h ^= c.id.charCodeAt(i); h = Math.imul(h, 16777619); }
      while (out.length < n) { h = Math.imul(h ^ (h >>> 13), 1103515245) + 12345; var v = 1 + ((h >>> 0) % 99); if (out.indexOf(v) < 0) out.push(v); }
      presetRetired[c.id] = out.sort(function (a, b) { return a - b; });
    });

    function needClub(id) { if (!has(strengthById, id)) throw new RangeError('unknown team'); }

    // 키우기 선수 능력치 + 고른 기술·특성의 평균 환산 보정
    function effectiveStats(player) {
      var s = Object.assign(Object.create(null), player && player.stats);
      ((player && player.skills) || []).forEach(function (id) {
        var sk = skillById[id], mods = sk && sk.effect && sk.effect.mods;
        var P=core.perks;
        if (!mods || (P && sk.unique && !P.active(sk,player))) return;
        Object.keys(mods).forEach(function (k) { if (has(s, k)) s[k] = s[k] + mods[k]; });
      });
      if (traitMods) ((player && player.traits) || []).forEach(function (n) {
        var mods = traitMods(n);
        if (mods && typeof mods === 'object') Object.keys(mods).forEach(function (k) { if (has(s, k) && typeof mods[k] === 'number') s[k] = s[k] + mods[k]; });
      });
      return s;
    }

    // 키우기 선수가 뛰면 팀 전력에 반영(라인업 한 자리·투수진 비중만큼)
    function strengthWith(teamId, ctx) {
      needClub(teamId);
      var base = strengthById[teamId], out = { bat: base.bat, pit: base.pit };
      var pl = ctx && ctx.player;
      if (pl && ctx.playerTeam === teamId && ctx.playing) {
        var s = effectiveStats(pl);
        if (pl.role !== 'P') out.bat += (tuning.sim.pivot * batVal(s) / avgBat - base.bat) / A.lineup;
        if (pl.role !== 'B') out.pit += (tuning.sim.pivot * pitVal(s) / avgPit - base.pit) * A.starterWeight / A.rotation;
      }
      return out;
    }

    function momentOutcome(ctx) {
      var ev = ctx && ctx.event, keys = ev && ev.outcomes ? Object.keys(ev.outcomes) : [];
      if (!keys.length) return ev && ev.defaultOutcome;
      var M = A.moment, s = effectiveStats(ctx.player);
      var weights = keys.map(function (k) {
        var o = has(M.outcomes, k) ? M.outcomes[k] : null;
        if (!o) return M.defaultWeight;
        var v = typeof s[o.stat] === 'number' ? s[o.stat] : (o.stat === 'speed' ? A.defaultSpeed : 50);
        return Math.max(M.minWeight, o.base + o.per * (v - 50));
      });
      return keys[ctx.rng.weighted(weights)];
    }

    // 엔진에는 기술 보정까지 더한 능력치를 넘긴다(기술 이름은 넘기지 않는다)
    function withStats(ctx) {
      if (!ctx || !ctx.player) return ctx;
      return Object.assign({}, ctx, { playerStats: effectiveStats(ctx.player) });
    }

    return {
      id: 'alias',
      storageKey: STORAGE_PREFIX + 'career',
      storagePrefix: STORAGE_PREFIX,
      teams: function () { return clubs.map(function (c) { return Object.assign({}, c); }); },
      park: function (teamId) { needClub(teamId); var p = parkById[teamId]; return p ? JSON.parse(JSON.stringify(p)) : null; },
      roster: function (teamId) { needClub(teamId); return rosterById[teamId].map(function (p) { return JSON.parse(JSON.stringify(p)); }); },
      strength: function (teamId, ctx) { return strengthWith(teamId, ctx); },
      // 엔진이 있으면 내 선수 팀 경기는 엔진이 끝까지 돌리고(null이면 간이 계산), 나머지 경기는 간이 계산
      simGame: function (home, away, ctx) {
        if (engine && typeof engine.simGame === 'function') {
          var r = engine.simGame(home, away, withStats(ctx));
          if (r) return r;
        }
        return core.league.quickSim(ctx.rng, strengthWith(home, ctx), strengthWith(away, ctx), tuning, ctx && ctx.sim);
      },
      // 직접 플레이(공 하나씩). 엔진이 없으면 null → 화면은 자동 결과로 해결한다.
      live: function (ctx) { return engine && typeof engine.live === 'function' ? engine.live(withStats(ctx)) : null; },
      // 구단 영구 결번(가상 구단에 정해 둔 번호, 구단 id로 고정). 키우기 선수가 새로 만든 결번은 flow가 더한다.
      retiredNumbers: function (teamId) { needClub(teamId); return presetRetired[teamId].slice(); },
      teamName: function (teamId) { var c = clubs.filter(function (x) { return x.id === teamId; })[0]; return c ? c.name : ''; },
      // 퀵 모드 자동 처리용: 같은 결과를 바로 돌려준다(Promise 없음).
      playMomentNow: function (ctx) {
        if (ctx && ctx.event && ctx.event.defenseMode) return ctx.event.defaultOutcome;
        if (engine && typeof engine.playMoment === 'function') return engine.playMoment(withStats(ctx));
        return momentOutcome(ctx);
      },
      playMoment: function (ctx) {
        if (ctx && ctx.event && ctx.event.defenseMode) return Promise.resolve(ctx.event.defaultOutcome);
        if (engine && typeof engine.playMoment === 'function') return Promise.resolve(engine.playMoment(withStats(ctx)));
        return Promise.resolve(momentOutcome(ctx));
      },
      // 시즌 누적(엔진 연결 때만): 시즌 시작에 newSeason, 결산에 seasonLine() → { bat, pit, pitches, post, parts }
      newSeason: function () { if (engine && typeof engine.newSeason === 'function') engine.newSeason(); },
      seasonLine: function () { return engine && typeof engine.seasonLine === 'function' ? engine.seasonLine() : null; },
      // 그 시즌 내 팀 경기 전체(양 팀) 누적 — 타이틀 판정의 리그 환경값으로 쓴다
      envTotals: function () { return engine && typeof engine.envTotals === 'function' ? engine.envTotals() : null; },
      seasonState: function () { return engine && typeof engine.exportSeason === 'function' ? engine.exportSeason() : null; },
      restoreSeason: function (obj) { if (engine && typeof engine.importSeason === 'function') engine.importSeason(obj); },
      // 이벤트 상황(직접 플레이·자동 결과)에서 낸 기록을 시즌 기록에 더한다. opts: { post, team, maxG }
      addMoment: function (line, opts) { return engine && typeof engine.addMoment === 'function' ? engine.addMoment(line, opts) : false; },
      hasEngine: !!engine,
      // 기술 이름은 두지 않는다: 가진 선수 이름으로 '[선수명] 고유 기술'
      skillLabel: function (id, ownerName) { return skillById[id] ? skillName(ownerName) : ''; },
      skillTooltip: function (id) { var s = skillById[id]; return s && typeof s.tooltip === 'string' ? s.tooltip : ''; },
      skillCatalog: function () { return catalog; },
      effectiveStats: effectiveStats
    };
  }

  return { create: create, validateLeague: validateLeague, STORAGE_PREFIX: STORAGE_PREFIX };
});;
/* 선수 키우기 어댑터 — 본게임(실명판) 리그
   본게임 세 번째 모드 '선수키우기'에서 쓴다. 리그 데이터는 빌드 때 tools/build_career_real.py가
   data/player-db.json(최신 시즌 1군 10개 구단)과 index.html 구장 크기로 만들어 assets/career.js에 넣는다.
   이 파일에는 선수·구단 이름을 쓰지 않는다(이름은 데이터에서만 나온다).

   리그 데이터 형식·팀 전력·엔진 연결은 가명 어댑터(alias.js)와 같아서 그 구현을 그대로 쓰고,
   아래만 바꾼다.
   - id 'real', 저장 키 'dny-career:career'(본게임 저장 키 dny_* 와 가명판 sig-alias:* 와 따로)
   - 구단 영구 결번: 실제 구단의 결번 자료를 넣지 않았으므로 미리 정한 번호가 없다(키우기 선수가 만든 결번만 쓴다).

   만들기: CareerAdapters.real.create({ league, skills, tuning, core, engine?, base? })
     league : { schema: 'sig-alias-league', clubs, players } (형식 이름은 가명 어댑터와 같다)
     base   : 선택. 가명 어댑터 모듈(Node 검사용). 브라우저에서는 window.CareerAdapters.alias. */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerAdapters = root.CareerAdapters || {}; root.CareerAdapters.real = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var STORAGE_PREFIX = 'dny-career:';

  function create(opts) {
    opts = opts || {};
    var base = opts.base || (root.CareerAdapters && root.CareerAdapters.alias);
    if (!base || typeof base.create !== 'function') throw new TypeError('real adapter: base adapter');
    var a = base.create(opts);
    var ids = Object.create(null);
    a.teams().forEach(function (t) { ids[t.id] = true; });
    var out = Object.assign({}, a, {
      id: 'real',
      storageKey: STORAGE_PREFIX + 'career',
      storagePrefix: STORAGE_PREFIX,
      retiredNumbers: function (teamId) {
        if (!ids[teamId]) throw new RangeError('unknown team');
        return [];
      }
    });
    return out;
  }

  return { create: create, STORAGE_PREFIX: STORAGE_PREFIX };
});;
/* 선수 키우기 진행 흐름 (DOM 없음) — 화면(app.js)과 검사가 같이 쓴다.
   선수 만들기 → 고교 1~3학년(학년마다 이벤트 1~2개 + 직접 플레이 1회) → 신인 드래프트(고교 성적으로 팀 결정)
   → 정규시즌(경기·이벤트) → 가을야구 → 시즌 결산(기록실 한 줄·성장·고유 기술) → 다음 시즌.
   상태는 그대로 저장할 수 있는 순수 객체 하나(state)다. 저장 값을 다시 읽을 때는 restore()가 모양·범위를 확인한다.

   만들기: CareerUI.flow.create({ core, adapter, tuning, events })
   주요 함수:
     newCareer({ name, role, position, prole, number, look, seed }) → state(stage 'hs', 유형 고르기 전)
     chooseType(state, type)                 type: 'contact' 등, 투타 겸업은 { B, P }
     step(state, maxDays) → { kind: 'event'|'progress'|'hsGrade'|'hsEnd'|'seasonEnd', ... }
     quickSeason(state) → 퀵 모드에서 다음 학년/시즌까지 정산. 우승 결정전 1회만 중간에 멈춘다.
     resolvePending(state, outcome?, line?) → Promise<{ event, outcome, log }>  플레이 이벤트는 outcome(직접 플레이 결과)을 넘기면 그걸 쓴다.
       line은 그 상황 기록 { bat?, pit? }(자동 결과면 엔진 기록). 프로 시즌이면 시즌·통산 기록에 더한다
     liveMoment(state) → 직접 플레이 진행 객체(엔진 live) 또는 null
     runDraft(state) → { pick, round, team, undrafted, needNumber }
     enterPro(state, number?)                드래프트 팀에 입단(영구 결번과 겹치면 새 번호 필요)
     finishSeason(state) → { row, prev, applied, granted, rank, champ }
     save(state) / load(str) */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerUI = root.CareerUI || {}; root.CareerUI.flow = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var has = function (o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); };
  var NAME_MAX = 12, STAGES = ['hs', 'draft', 'pro', 'retired'];

  // 이름: 글자·숫자·공백만, 12자까지. 화면에는 textContent로만 넣는다.
  function cleanName(v) {
    var s = typeof v === 'string' ? v.replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim() : '';
    return s.slice(0, NAME_MAX);
  }
  function int(v, lo, hi, d) { return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? Math.floor(v) : d; }
  function fnum(v, lo, hi, d) { return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function create(opts) {
    var C = opts.core, DOM = opts.adapter, A = DOM, T = opts.tuning, EV = opts.events;
    var TR = opts.traits && typeof opts.traits.pool === 'function' ? opts.traits : null;   // 특성 슬롯(실명판만)
    var RETIRE_ANY = !!opts.retireAny;   // 은퇴를 매 시즌 끝에 고를 수 있게(실명판만)
    if (!C || !A || !T || !EV) throw new TypeError('flow: options');
    var domIds = DOM.teams().map(function (t) { return t.id; });
    var teamIds = domIds;
    var catalog = A.skillCatalog();
    var P = C.perks || (typeof module === 'object' && module.exports ? require('../core/perks.js') : null);
    var GAMES = T.league.games;
    // ---- v10 해외 리그(실명판): opts.abroad = { us: 어댑터, jp: 어댑터 }. 없으면(가명판) 예전처럼 간이 기록 ----
    // 해외 구단에서 뛰는 동안은 A·teamIds·GAMES를 그 리그 것으로 바꿔 쓴다(sync). 국내 구단 id(domIds)는 복귀·결번·드래프트용으로 따로 둔다.
    var LGS = { kbo: { key: 'kbo', A: DOM, ids: domIds, games: T.league.games, meta: null } };
    C.events.LEAGUES.forEach(function (lg) {
      var a = opts.abroad && opts.abroad[lg];
      if (!a || typeof a.teams !== 'function' || !T.abroad.leagues[lg]) return;
      var list = a.teams(), meta = {};
      list.forEach(function (t) { meta[t.id] = { league: t.league, div: t.div || '' }; });
      LGS[lg] = { key: lg, A: a, ids: list.map(function (t) { return t.id; }), games: T.abroad.leagues[lg].games, meta: meta };
    });
    var SMAX = C.salary.abroadMax ? C.salary.abroadMax(T) : T.salary.max;
    var longTerms = T.abroad.contract && T.abroad.contract.long && T.abroad.contract.long.terms;
    var AMAX_YEARS = (Array.isArray(longTerms) ? longTerms : []).reduce(function (max, term) {
      return Math.max(max, int(term, 1, 30, 0));
    }, 6);
    function full(lg) { return lg !== 'kbo' && !!LGS[lg]; }
    function idsOf(lg) { return LGS[lg] ? LGS[lg].ids : []; }
    function fullAbroad(pl) { return !!(pl && pl.abroad && pl.abroad.team && full(pl.abroad.league)); }
    function leagueOf(state) { var pl = state && state.player; return fullAbroad(pl) ? pl.abroad.league : 'kbo'; }
    function use(lg) { var L = LGS[lg] || LGS.kbo; A = L.A; teamIds = L.ids; GAMES = L.games; }
    function sync(state) { use(leagueOf(state)); }
    function adapterOf(id) {
      var keys = Object.keys(LGS);
      for (var i = 0; i < keys.length; i++) if (LGS[keys[i]].ids.indexOf(id) >= 0) return LGS[keys[i]].A;
      return DOM;
    }
    function leagueOfTeam(id) {
      var keys = Object.keys(LGS);
      for (var i = 0; i < keys.length; i++) if (LGS[keys[i]].ids.indexOf(id) >= 0) return keys[i];
      return null;
    }
    // 화면용: 모든 리그 구단(국내 + 해외). 해외 구단은 lg('us'|'jp')를 더 가진다.
    function allTeams() {
      var out = [];
      Object.keys(LGS).forEach(function (k) { LGS[k].A.teams().forEach(function (t) { var x = Object.assign({}, t); if (k !== 'kbo') x.lg = k; out.push(x); }); });
      return out;
    }
    var CHO = ['accept', 'hold', 'arb'];
    // 퀵 모드에서도 뜨는 계약·이적 이벤트(사용자 요청 12-17). 일반 모드와 같은 추첨에서 이 이벤트가 뽑힐 때만 멈춘다.
    var QUICK_DEALS = ['fa_market', 'nonfa_ext', 'abroad_us', 'abroad_jp'];
    function quickDeal(id) { return QUICK_DEALS.indexOf(id) >= 0; }
    // 일반 이벤트 추첨표에 넣지 않는다. 원래 경기의 보상·판정을 사용하되 별도 ID로 시즌 중복을 막는다.
    var titleCards = Object.create(null);
    function titleCard(id, base, text, changes) {
      var source = EV.events.filter(function (ev) { return ev.id === base; })[0];
      if (source) titleCards[id] = Object.assign({}, source, {
        id: id, phases: ['KS'], title: '특별 경기 · 우승 결정전', text: text,
        quickTitle: true, moment: Object.assign({}, source.moment, changes)
      });
    }
    titleCard('quick_title_bat', 'bases_loaded_at_bat', '9회 동점, 2사 만루. 한 명만 불러들이면 우승이다.',
      { inning: 9, scoreDiff: 0, outs: 2, side: 'B' });
    titleCard('quick_title_rp', 'closing_save', '9회 한 점 차 리드, 2사 2루. 아웃 하나면 우승이다.',
      { outs: 2, bases: 'second', side: 'P' });
    titleCard('quick_title_sp', 'sp_cg_bid', '8회까지 리드를 지켰다. 마지막 이닝을 막으면 완투승으로 우승이다.', {});
    var resolving = new WeakMap();  // UI의 중복 클릭은 같은 결과 Promise를 받는다.
    function cleanEventSeen(ids) {
      return (Array.isArray(ids) ? ids : []).filter(function (id, i, a) {
        return typeof id === 'string' && a.indexOf(id) === i && !!eventById(id);
      }).slice(0, EV.events.length + Object.keys(titleCards).length);
    }
    function eventMemory(box, legacy) {
      var current = cleanEventSeen(box.eventSeen);
      if (!Array.isArray(box.eventSeen) && legacy) current = cleanEventSeen(legacy);
      box.eventSeen = current;
      box.playDone = current.some(function (id) { return eventById(id).kind === 'play'; });
      return current;
    }
    function seen(box) { return box.eventSeen || eventMemory(box); }

    function rngOf(state) { return C.rng.fromState(state.rng); }
    function keep(state, rng) { state.rng = rng.state(); markPeak(state); }
    // 최고 종합 기록(특성 칸 계산용)
    function markPeak(state) {
      var p = state && state.player;
      if (!p || !p.stats) return;
      var o = C.create.overall(p, T);
      if (!(typeof p.ovrPeak === 'number' && p.ovrPeak >= o)) p.ovrPeak = o;
    }

    // ---- 특성 슬롯 ----
    function traitPool(state) {
      if (!TR) return [];
      var list = TR.pool(state.player) || [];
      return list.filter(function (t) { return t && typeof t.name === 'string'; });
    }
    // 화면용: { on, thresholds, have: [이름], pending, offer: [{ name, desc }] }. 고를 칸이 있으면 후보를 만들어 둔다(다시 열어도 같은 후보).
    function traitInfo(state) {
      if (!TR || !state || !state.player) return { on: false, thresholds: [], have: [], pending: 0, offer: [] };
      markPeak(state);
      var p = state.player, pool = traitPool(state), byName = Object.create(null);
      pool.forEach(function (t) { byName[t.name] = t; });
      p.traits = (p.traits || []).filter(function (n) { return byName[n]; });
      var pending = C.skills.traitsPending(p, T), offer = [];
      if (pending > 0) {
        offer = (p.traitOffer || []).filter(function (n) { return byName[n] && p.traits.indexOf(n) < 0; });
        if (!offer.length) {
          var rng = rngOf(state);
          offer = C.skills.traitOffer(rng, pool, p, T);
          p.traitOffer = offer.slice();
          keep(state, rng);
        }
      } else if (p.traitOffer) delete p.traitOffer;
      return {
        on: true, thresholds: C.skills.traitThresholds(T), have: p.traits.slice(), pending: pending,
        offer: offer.map(function (n) { return { name: n, desc: byName[n].desc || '' }; }),
        desc: function (n) { return byName[n] ? byName[n].desc || '' : ''; }
      };
    }
    function pickTrait(state, name) {
      var info = traitInfo(state);
      if (!info.pending || !info.offer.some(function (t) { return t.name === name; })) return false;
      state.player.traits = state.player.traits.concat([name]);
      delete state.player.traitOffer;
      return true;
    }
    function ovr(state) { return C.create.overall(state.player, T); }
    function nativeUnique(state) {
      return TR&&typeof TR.uniquePool==='function'&&typeof state.nativeUnique==='string'&&TR.uniquePool(state.player).indexOf(state.nativeUnique)!==-1?state.nativeUnique:null;
    }
    function nativePool(player) {
      return TR&&typeof TR.uniquePool==='function'?Array.from(new Set(TR.uniquePool(player))):[];
    }
    function nativeChoices(state) {
      if(!state||state.stage!=='pro'||nativeUnique(state)||!Array.isArray(state.nativeChoice))return [];
      var pool=nativePool(state.player);
      return Array.from(new Set(state.nativeChoice)).filter(function(n){return pool.indexOf(n)!==-1;}).slice(0,3);
    }
    function drawNativeChoices(player, keepNames, rng) {
      var pool=nativePool(player), out=Array.from(new Set(keepNames||[])).filter(function(n){return pool.indexOf(n)!==-1;}).slice(0,3);
      var rest=pool.filter(function(n){return out.indexOf(n)===-1;});
      while(out.length<3&&rest.length)out.push(rest.splice(rng.int(0,rest.length-1),1)[0]);
      return out;
    }
    function pickNative(state,name) {
      if(nativeChoices(state).indexOf(name)===-1)return false;
      state.nativeUnique=name;
      state.nativeUniqueChosen=true;
      state.nativeChoice=null;
      state.skillChoice=null;
      var skills=(state.player.skills||[]).filter(function(id){var skill=P&&P.find(catalog,id);return !skill||!skill.unique;});
      state.player=Object.assign({},state.player,{skills:skills});
      delete state.obsoleteSkill;
      return true;
    }
    function playerForSim(state) {
      var pl=P?P.playerWithGear(state):state.player, name=nativeUnique(state);
      var stats=C.create.matchRatings(state.player.stats,pl.stats,T);
      var m=name&&typeof TR.uniqueMods==='function'?TR.uniqueMods(name)||{}:{};
      Object.keys(m).forEach(function(k){if(Number.isFinite(stats[k])&&Number.isFinite(m[k]))stats[k]+=m[k];});
      return Object.assign({},pl,{stats:stats});
    }
    function myTeam(state) { var pl = state.player; return fullAbroad(pl) ? pl.abroad.team : pl.teamId; }
    function homeTeam(pl) { return pl.abroad && domIds.indexOf(pl.abroad.from) >= 0 ? pl.abroad.from : pl.teamId; }

    function retiredNumbers(state, teamId) {
      var ad = adapterOf(teamId), base = typeof ad.retiredNumbers === 'function' ? ad.retiredNumbers(teamId) : [];
      var extra = (state.retired && state.retired[teamId]) || [];
      return base.concat(extra).filter(function (n, i, a) { return a.indexOf(n) === i; }).sort(function (a, b) { return a - b; });
    }

    // ---- 보직 배정: 희망 보직은 확률로 받고, 아니면 한 단계 아래 보직 ----
    function assignRole(state, rng) {
      var pl = state.player;
      if (pl.role !== 'P') return null;
      var R = T.roleAssign, pref = pl.prefRole || 'SP';
      if (pl.roleMode === 'auto' || pl.roleMode === 'manual') {
        var chosen = pl.prole || pref;
        return { pref: pref, got: chosen };
      }
      // 기존 커리어는 옛 희망 보직/신뢰도 규칙을 그대로 쓴다.
      var p = clamp(R.base + (ovr(state) - R.pivot) * R.perOvr + (state.status.managerTrust - 50) * R.perTrust, R.min, R.max);
      var got = rng.chance(p) ? pref : (R.fallback[pref] || pref);
      pl.prole = got;
      return { pref: pref, got: got };
    }

    function newSeason(state, rng) {
      sync(state);
      if (state.player.abroad && !full(state.player.abroad.league)) return newAbroadSeason(state, rng);
      var s = {
        no: state.seasonNo, seed: rng.int(1, 2147483646), day: 0, phase: 'regular',
        results: [], evPos: C.events.planEvents(rng, T, 'regular'), evIdx: 0,
        pending: null, teamGames: 0, starts: 0, rest: 0, ps: null, psLog: [], psStage: null, psEv: [], psEvIdx: 0, psMyGames: 0,
        champ: null, eng: null, roleNote: null, eventSeen: [], playDone: false
      };
      if (fullAbroad(state.player)) { s.abroad = state.player.abroad.league; s.full = true; }   // 해외 구단 시즌: 해외 구단과 계약이 확정됐을 때만(제안만 받은 상태는 국내 시즌)
      state.season = s;
      s.roleNote = assignRole(state, rng);
      A.newSeason();
      return s;
    }

    // ---- 고교 ----
    function kindTable(kind) { return { events: EV.events.filter(function (e) { return kind === 'play' ? e.kind === 'play' : e.kind !== 'play'; }) }; }
    function positionEvent(id) { return id==='position_add'||id==='position_change'; }
    function exitEvent(id) { return id==='abroad_us'||id==='abroad_jp'; }
    function positionAllowed(state) {
      var p=state.player, box=state.stage==='hs'?state.hs:state.season;
      if(box&&seen(box).some(positionEvent))return false;
      return !Number.isInteger(p.lastPositionAge)||p.age-p.lastPositionAge>=4;
    }
    function exitAllowed(state) {
      var p=state.player;
      return !p.outboundDecision&&!p.abroad&&!(p.moving&&C.events.LEAGUES.indexOf(p.moving.to)>=0)&&
        !(p.history||[]).some(function(h){return h&&h.how==='abroad';})&&
        !(state.season&&seen(state.season).some(exitEvent));
    }
    function facts(state) {
      var pl = state.player, life = pl.life || {};
      var dom = (state.records || []).filter(function (r) { return !r.league; }).length;
      return {
        positionAllowed: positionAllowed(state), exitAllowed: exitAllowed(state),
        proSeasons: state.stage === 'pro' ? dom : 0, ovr: ovr(state), married: !!life.married, children: life.children || 0,
        pitches: pl.role === 'B' ? 0 : C.events.activePitches(pl).length, positions: pl.role === 'P' ? 0 : (pl.positions || []).length,
        abroad: !!pl.abroad, abroadSeasons: pl.abroad ? (state.records || []).filter(function (r) { return r.league; }).length - (pl.abroad.startRows || 0) : 0,
        moving: !!pl.moving, sp: pl.role === 'P' && pl.prole === 'SP', grade: state.stage === 'hs' && state.hs ? state.hs.grade : 0,
        // FA: 첫 자격은 국내 정규시즌 fa.first시즌(리그 규정 공개 자료). 다시 얻는 건 FA 계약기간이 끝나는 시즌(사용자 결정).
        // 마지막 시즌 중에 묻고 시즌 끝나고 계약. 계약기간을 모를 때(해외 복귀 뒤 등)만 fa.again 예비값.
        // 해외 진출에 도전했다가 제안 없이(무응찰) 국내에 남으면 이듬해부터 FA 계약을 맺을 때까지 매년 FA 자격(사용자 요청 12-17).
        faReady: faReady(state, dom),
        extReady: extReady(state, dom)
      };
    }
    function faReady(state, dom) {
      var pl = state.player;
      return state.stage === 'pro' && !pl.abroad && (pl.faFree === true || (pl.contract && pl.contract.kind === 'fa'
          ? state.seasonNo >= pl.contract.end
          : dom + 1 - (pl.faAt || 0) >= (pl.faAt ? T.fa.again : T.fa.first)));
    }
    // 비FA 다년계약 제안(실명판, 사용자 요청 12-17): 정말 뛰어난 국내 선수에게 계약 기간 중 원소속팀이 연장 계약을 내민다.
    function extReady(state, dom) {
      var pl = state.player, E = (T.salary.fa || {}).ext;
      if (!TR || !E || state.stage !== 'pro' || pl.abroad || pl.moving || pl.ext || fullAbroad(pl)) return false;
      if (pl.contract && pl.contract.ext) return false;
      if (dom < E.minService || pl.age > E.maxAge || ovr(state) < E.minOvr) return false;
      return !faReady(state, dom);
    }
    function extTerms(state) {
      var rng = C.rng.createRng(String(state.cid) + ':ext:' + state.seasonNo);
      return C.salary.extOffer(T, rng, salaryCtx(state, 0.6));
    }
    function eventCtx(state, phase) { return { phase: phase, role: state.player.role, age: state.player.age, status: state.status, injuryMax: T.events.injury ? T.events.injury.seasonMax : undefined, facts: facts(state) }; }

    function startGrade(state, rng) {
      var n = C.events.planEvents(rng, T, 'hs').length, queue = [], ctx = eventCtx(state, 'hs');
      ctx.used = queue;
      state.hs.eventSeen = []; state.hs.playDone = false;
      for (var i = 0; i < n; i++) {
        var ev = C.events.pickEvent(rng, kindTable('fixed'), ctx);
        if (ev && queue.indexOf(ev.id) < 0) queue.push(ev.id);
      }
      var pv = C.events.pickEvent(rng, kindTable('play'), ctx);
      if (pv) queue.splice(rng.int(0, queue.length), 0, pv.id);
      state.hs.queue = queue; state.hs.idx = 0; state.hs.pending = null;
    }

    function newCareer(o) {
      o = o || {};
      var name = cleanName(o.name) || '신인';
      var rng = C.rng.createRng(typeof o.seed === 'number' ? o.seed : Date.now() % 2147483647);
      var player = C.create.createPlayer(rng, T, { role: o.role, position: o.position, prole: o.prole, number: o.number, look: o.look, throws: o.throws, bats: o.bats, arm: o.arm, form: o.form, heightBand: o.heightBand, buildBand: o.buildBand });
      player.name = name;
      var state = {
        v: 2, stage: 'hs', rng: null, player: player, status: C.events.initialStatus(T), records: [], seasonNo: 1, season: null, notice: null,
        hs: { grade: 1, queue: [], idx: 0, pending: null, lines: [] }, draft: null, retired: cleanRetired(o.retired),
        cid: 'c' + rng.int(1, 2147483646).toString(36) + '-' + rng.int(1, 2147483646).toString(36), saved: false
      };
      if (o.quickMode === true) state.quickMode = true;
      startGrade(state, rng);
      keep(state, rng);
      return state;
    }

    function chooseType(state, type) { C.create.chooseType(state.player, type, T); return state; }
    // 시작 능력치 주사위: 성장 방향 확정 전에만. 진행용 난수(state.rng)와 따로 굴려 이후 진행을 흔들지 않는다.
    function rerollStats(state, seed) {
      var s = typeof seed === 'number' ? seed : (Math.floor(Math.random() * 2147483646) + 1);
      C.create.rerollStats(state.player, C.rng.createRng(s), T);
      return state;
    }

    // 고교 한 시즌 성적(공식으로 계산, 직접 플레이 결과는 perfBoost로 더한다)
    function hsLine(rng, state) {
      var H = T.hs, pl = state.player, line = { grade: state.hs.grade, age: pl.age, ovr: ovr(state) }, perf = [];
      var boost = state.hs.boost || 0;
      if (pl.role !== 'P') {
        var o = C.create.sideOverall('B', pl.stats, T, true), B = H.bat;
        var pa = Math.round(H.games * B.paPerGame), bb = Math.round(pa * B.bbRate), ab = pa - bb;
        var avg = clamp(B.avgBase + B.avgPerOvr * o + rng.normal(0, 0.025) + boost * 0.02, 0.12, 0.52);
        var h = Math.round(ab * avg), hr = Math.max(0, Math.round(pa * Math.max(0, B.hrBase + B.hrPerOvr * (o - 40)) + rng.normal(0, 1)));
        var so = Math.max(0, Math.round(pa * clamp(B.soBase + B.soPerOvr * (o - 40), 0.05, 0.4)));
        line.bat = { g: H.games, pa: pa, ab: ab, h: h, hr: Math.min(hr, h), bb: bb, so: so, avg: Math.round(h / ab * 1000) / 1000 };
        perf.push(clamp((line.bat.avg - 0.25) / 0.2, 0, 1));
      }
      if (pl.role !== 'B') {
        var op = C.create.sideOverall('P', pl.stats, T, true), P = H.pit;
        var g = Math.round(H.games * P.appear), outs = Math.round(g * P.ipPerGame * 3);
        var era = clamp(P.eraBase + P.eraPerOvr * op + rng.normal(0, 0.5) - boost * 0.3, 0.3, 12);
        var ip = outs / 3;
        line.pit = {
          g: g, outs: outs, era: Math.round(era * 100) / 100, er: Math.round(era * ip / 9),
          so: Math.round(ip * clamp(P.soPer9Base + P.soPer9PerOvr * (op - 40), 2, 16) / 9), bb: Math.round(ip * P.bbPer9 / 9)
        };
        perf.push(clamp((5 - line.pit.era) / 4, 0, 1));
      }
      line.perf = Math.round(Math.max.apply(null, perf) * 1000) / 1000;
      return line;
    }

    function finishGrade(state, rng) {
      var line = hsLine(rng, state), hs = state.hs;
      hs.lines.push(line);
      var grown = C.growth.seasonEnd(rng, state.player, T, line.perf);
      var name = state.player.name;
      state.player = grown.player; state.player.name = name;
      state.status = Object.assign({}, state.status, { injury: null, suspend: 0, injCount: 0 });
      hs.boost = 0;
      hs.grade++;
      if (hs.grade > T.hs.grades) { state.stage = 'draft'; hs.queue = []; hs.idx = 0; return { kind: 'hsEnd', line: line, applied: grown.applied }; }
      startGrade(state, rng);
      return { kind: 'hsGrade', line: line, applied: grown.applied };
    }

    function hsStep(state, rng, skipSeasonEvents) {
      var hs = state.hs;
      if (skipSeasonEvents) { hs.pending = null; return finishGrade(state, rng); }
      if (hs.pending) return { kind: 'event', pending: hs.pending };
      while (hs.idx < hs.queue.length) {
        var id = hs.queue[hs.idx++];
        if (seen(hs).indexOf(id) < 0) { hs.pending = { id: id, phase: 'hs' }; return { kind: 'event', pending: hs.pending }; }
      }
      if (!hs.playDone) {
        var ctx = eventCtx(state, 'hs'); ctx.used = seen(hs); ctx.kind = 'play';
        var ev = C.events.pickEvent(rng, EV, ctx);
        if (ev) { hs.queue.push(ev.id); hs.idx++; hs.pending = { id: ev.id, phase: 'hs' }; return { kind: 'event', pending: hs.pending }; }
      }
      return finishGrade(state, rng);
    }

    // ---- 드래프트: 고교 성적·인지도·종합으로 순번, 약한 팀부터 지명 ----
    function runDraft(state) {
      if (state.stage !== 'draft') throw new Error('not draft');
      if (state.draft) return state.draft;
      var rng = rngOf(state), D = T.draft, lines = state.hs.lines;
      var perf = lines.length ? lines.reduce(function (s, l, i) { return s + l.perf * (i + 1); }, 0) / lines.reduce(function (s, l, i) { return s + i + 1; }, 0) : 0.3;
      var score = ovr(state) + perf * D.perfK + state.status.fame * D.fameK + rng.normal(0, D.noiseSd);
      var pick = Math.max(1, Math.round((D.topScore - score) * D.pickPerPoint) + 1), undrafted = pick > D.undrafted;
      var order = teamIds.slice().sort(function (a, b) { var x = A.strength(a), y = A.strength(b); return (x.bat + x.pit) - (y.bat + y.pit); });
      var team = undrafted ? teamIds[rng.int(0, teamIds.length - 1)] : order[(pick - 1) % order.length];
      var d = {
        pick: undrafted ? 0 : pick, round: undrafted ? 0 : Math.ceil(pick / order.length), team: team, undrafted: undrafted,
        score: Math.round(score * 10) / 10, needNumber: retiredNumbers(state, team).indexOf(state.player.number) >= 0
      };
      state.draft = d;
      keep(state, rng);
      return d;
    }

    function enterPro(state, number) {
      if (state.stage !== 'draft' || !state.draft) throw new Error('draft first');
      var team = state.draft.team, retired = retiredNumbers(state, team);
      if (number !== undefined) {
        var n = C.create.cleanNumber(number, T);
        if (n == null) throw new RangeError('number');
        state.player.number = n;
      }
      if (retired.indexOf(state.player.number) >= 0) throw new RangeError('retired number');
      var rng = rngOf(state);
      state.player.teamId = team;
      state.player.draft = { pick: state.draft.pick, round: state.draft.round, undrafted: state.draft.undrafted };
      state.player.history = [{ team: team, season: 1, how: 'draft' }];
      state.player.salary = T.salary.min;
      state.player.contract = { kind: 'rookie', years: 1, start: 1, end: 1, salary: T.salary.min };
      state.offer = null;
      state.stage = 'pro';
      state.seasonNo = 1;
      state.status = Object.assign({}, state.status, { clubTrust: T.events.statusInit.clubTrust, managerTrust: T.events.statusInit.managerTrust });
      newSeason(state, rng);
      keep(state, rng);
      return state;
    }

    // ---- 프로 정규시즌·가을야구 ----
    function schedule(state) { return C.league.makeSchedule(C.rng.createRng(state.season.seed), teamIds, GAMES); }

    // 경기 이벤트는 일정의 대진을 그대로 사용한다. 일정이 없는 경우에만
    // 해당 장면 전용 난수를 사용한다. 다시 열거나 테마를 바꿔도 경기·육성 난수는 변하지 않는다.
    function eventFixture(state) {
      var s = state && state.season;
      if (!s || state.stage !== 'pro' || !s.pending || s.pending.practice) return null;
      var me = myTeam(state), ev = eventById(s.pending.id);
      if (!ev || ev.kind !== 'play' || teamIds.indexOf(me) < 0) return null;
      var g = null;
      if (s.phase === 'post' && s.ps) g = C.league.postseasonNext(s.ps);
      else if (s.phase === 'regular' && Number.isInteger(s.day) && s.seed != null) {
        g = (schedule(state)[s.day] || []).find(function (f) { return f.home === me || f.away === me; });
      }
      if (g && (g.home === me || g.away === me))
        return { home: g.home, away: g.away, opponent: g.home === me ? g.away : g.home, scheduled: true };
      // 퀵의 결정전은 실제 최종 시리즈에서만 열리며 다른 대진을 만들지 않는다.
      if (state.quickMode || s.phase !== 'regular') return null;
      var rivals = teamIds.filter(function (id) { return id !== me; });
      if (!rivals.length) return null;
      var rng = C.rng.createRng(['venue', s.seed, s.no, s.day, s.evIdx, me, ev.id].join('|'));
      var rival = rng.pick(rivals), away = rng.chance(0.5);
      return { home: away ? rival : me, away: away ? me : rival, opponent: rival, scheduled: false };
    }

    function playingToday(state, rng) {
      var st = state.status;
      if (C.events.unavailable(st)) return false;
      var diff = state.season && state.season.full ? T.abroad.leagues[state.season.abroad].diff : 0;   // 해외 리그는 오버롤을 diff만큼 깎아 출전 기회 계산
      return rng.chance(C.league.startChance(ovr(state) - diff, st.managerTrust, st.chanceMod, T));
    }

    function playGame(state, rng, home, away, post) {
      var s = state.season, me = myTeam(state), mine = home === me || away === me;
      var ctx = { rng: rng, sim: null, post: !!post };
      if (mine) {
        ctx.player = playerForSim(state); ctx.playerTeam = me;
        ctx.playing = playingToday(state, rng);
        ctx.gameNo = post ? s.psMyGames : s.teamGames;
        ctx.rest = s.rest;
      }
      var r = A.simGame(home, away, ctx);
      if (mine) {
        if (post) s.psMyGames++; else s.teamGames++;
        if (ctx.playing) s.starts++;
        s.rest = r.me && r.me.pitched && state.player.role === 'P' ? s.rest + 1 : 0;
        state.status = C.events.tickGame(state.status);
        if (!post && s.teamGames % 10 === 0) state.player = C.growth.trainingTick(rng, state.player, T).player;
      }
      return { hs: r.hs, as: r.as };
    }

    // stage: 해외 가을야구 단계 키(DS 등). 이벤트 표는 국내 단계(WC·SPO·PO·KS)로 고른다.
    // 해외 구단 정규시즌은 정규시즌 이벤트에 해외 이벤트를 eventAbroadShare만큼 섞는다.
    function seasonDefenseEvent(state,phase,s,onlyPlay,practice) {
      if(!opts.defenseEvents||!onlyPlay||practice||state.stage!=='pro'||phase!=='regular'||C.events.unavailable(state.status)||s.playDone)return null;
      if(seen(s).some(function(id){return /^career_field_/.test(id);}))return null;
      var pos=state.player.position;
      var id=['LF','CF','RF'].indexOf(pos)>=0?'of':['1B','2B','3B','SS'].indexOf(pos)>=0?'if':pos==='C'?'c':null;
      return id&&eventById('career_field_'+id);
    }
    // 퀵 모드: 일반 이벤트 칸마다 일반 모드와 같은 방식으로 한 장 뽑고, 계약·이적 이벤트일 때만 멈춘다(빈도 동일).
    function quickDealPending(state, rng) {
      var s = state.season;
      if (state.quickMode !== true || s.full) return false;
      var ctx = eventCtx(state, 'regular'); ctx.used = seen(s);
      if (C.events.unavailable(state.status)) ctx.noPlay = true;
      var ev = C.events.pickEvent(rng, EV, ctx);
      if (!ev || (exitEvent(ev.id) && !exitAllowed(state))) return false;
      if (!quickDeal(ev.id)) { quickSilent(state, rng, ev); return false; }
      s.pending = { id: ev.id, phase: 'regular' };
      return true;
    }
    // 퀵 모드의 나머지 일반 이벤트는 화면 없이 자동으로 처리한다(선택은 기본값, 플레이는 엔진 자동 결과).
    //  일반 모드와 감독 신뢰·출전 기회·성장이 비슷하게 쌓여 우승 확률이 맞도록(사용자 요청 12-17). 이적·해외·FA 효과는 쓰지 않는다.
    function quickSilentPick(state, rng, phase, onlyPlay) {
      var ctx = eventCtx(state, phase); ctx.used = seen(state.season);
      if (onlyPlay) ctx.kind = 'play';
      if (C.events.unavailable(state.status)) ctx.noPlay = true;
      var ev = C.events.pickEvent(rng, EV, ctx);
      if (ev && !quickDeal(ev.id) && !exitEvent(ev.id) && !has(titleCards, ev.id)) quickSilent(state, rng, ev, phase);
      else if (onlyPlay) state.season.playDone = true;
    }
    var QUICK_SKIP = ['abroad', 'returnHome', 'trade', 'fa', 'faMark', 'posChange', 'proleChange', 'life'];
    function quickSilent(state, rng, ev, phase) {
      phase = phase || 'regular';
      var s = state.season;
      if (ev.kind === 'play' && (C.events.unavailable(state.status) || typeof A.playMomentNow !== 'function')) return;
      var outcome = null, line = null;
      if (ev.kind === 'play') {
        var mctx = momentCtx(state, rng, ev, phase);
        mctx.onLine = function (l) { line = l; };
        outcome = A.playMomentNow(mctx);
        recordMoment(state, line);
      }
      var r = C.events.resolveEvent(rng, ev, state.status, T, outcome, eventCtx(state, phase));
      state.status = r.status;
      var eff = {};
      Object.keys(r.effects || {}).forEach(function (k) { if (QUICK_SKIP.indexOf(k) < 0) eff[k] = r.effects[k]; });
      var dom = (state.records || []).filter(function (x) { return !x.league; }).length;
      var pr = C.events.applyPlayer(rng, state.player, eff, T, { seasonNo: state.seasonNo, teamIds: teamIds, domSeasons: dom });
      var keepName = state.player.name;
      state.player = pr.player; state.player.name = keepName;
      seen(s).push(ev.id);
      if (ev.kind === 'play') s.playDone = true;
    }
    function setPending(state, rng, phase, stage, onlyPlay, practice) {
      var s = state.season, ph = phase;
      if (!onlyPlay && s.full && phase === 'regular') {
        var abroadRoll = rng.chance(typeof T.abroad.eventAbroadShare === 'number' ? T.abroad.eventAbroadShare : 0.3);
        if (s.evIdx === 1 || abroadRoll) ph = 'abroad';   // 첫 일반 이벤트는 해외 맥락 1회 보장, 나머지는 기존 혼합
      }
      var pick = function (usePhase) {
        var ctx = eventCtx(state, usePhase); ctx.used = seen(s);
        if (onlyPlay) ctx.kind = 'play';
        if (!practice && C.events.unavailable(state.status)) ctx.noPlay = true;
        if (practice) ctx.status = Object.assign({}, ctx.status, { injury: null, suspend: 0 });
        return C.events.pickEvent(rng, EV, ctx);
      };
      var ev = seasonDefenseEvent(state,ph,s,onlyPlay,practice)||pick(ph);
      if (!ev && ph !== phase) { ph = phase; ev = pick(ph); }
      if (!ev && onlyPlay && phase === 'abroad') ev = pick('regular');
      if(ev&&ev.kind==='play'&&!ev.defenseMode&&phase==='regular'){var def=seasonDefenseEvent(state,phase,s,true,practice);if(def){ev=def;ph=phase;}}
      if (!ev) return false;
      s.pending = { id: ev.id, phase: ph };
      if (practice) s.pending.practice = true;
      if (stage && stage !== ph) s.pending.stage = stage;
      return true;
    }

    // 대진은 정규시즌 순위에서 다시 만들 수 있다. 저장에는 가을야구 경기 점수(psLog)만 둔다.
    function buildPs(state) {
      var ss = state.season;
      if (ss.full && LGS[ss.abroad] && LGS[ss.abroad].ids.indexOf(myTeam(state)) >= 0) return C.league.bracketBuild(ss.abroad === 'us' ? 'mlb' : 'npb', standings(state), LGS[ss.abroad].meta);
      var seeds = standings(state).slice(0, T.league.postseasonTeams).map(function (r) { return r.team; });
      return C.league.postseasonBuild(seeds);
    }
    function recordPs(s, r) { C.league.postseasonRecord(s.ps, r); s.psLog.push([r.hs, r.as]); }

    function startPostseason(state, rng) {
      var s = state.season;
      s.ps = buildPs(state); s.psLog = [];
      s.phase = 'post';
      if (C.league.postseasonTeams(s.ps).indexOf(myTeam(state)) < 0) {
        var g;
        while ((g = C.league.postseasonNext(s.ps))) recordPs(s, playGame(state, rng, g.home, g.away, true));
        s.champ = s.ps.champ;
        s.phase = 'end';
      }
    }

    // ---- 해외 리그 시즌: 경기 대신 이벤트 몇 개 + 오버롤로 만든 간이 기록 ----
    function newAbroadSeason(state, rng) {
      var ctx = eventCtx(state, 'abroad'), n = C.events.planEvents(rng, T, 'abroad').length, queue = [];
      ctx.used = queue;
      for (var i = 0; i < n; i++) {
        var ev = C.events.pickEvent(rng, kindTable('fixed'), ctx);
        if (ev && queue.indexOf(ev.id) < 0) queue.push(ev.id);
      }
      var s = { no: state.seasonNo, seed: rng.int(1, 2147483646), abroad: state.player.abroad.league, phase: 'abroad', queue: queue, idx: 0, pending: null, starts: 0, champ: null, eng: null, roleNote: null, day: 0, results: [], eventSeen: [], playDone: false };
      state.season = s;
      return s;
    }
    function abroadStep(state, rng) {
      var s = state.season;
      if (s.pending) return { kind: 'event', pending: s.pending };
      while (s.idx < s.queue.length) {
        var id = s.queue[s.idx++];
        if (seen(s).indexOf(id) < 0) { s.pending = { id: id, phase: 'abroad' }; return { kind: 'event', pending: s.pending }; }
      }
      if (!s.playDone && setPending(state, rng, 'abroad', null, true, true)) return { kind: 'event', pending: s.pending };
      s.phase = 'end';
      return { kind: 'progress' };
    }
    function isSpRole(pl) { var r = (T.pitchRoles || []).filter(function (x) { return x.id === pl.prole; })[0]; return !r || r.group === '선발' || pl.prole === 'SWING'; }
    function abroadLine(rng, state) {
      var pl = playerForSim(state), AB = T.abroad, L = AB.leagues[pl.abroad.league], st = state.status;
      var share = C.league.startChance(ovr(state) - L.diff, st.managerTrust, st.chanceMod, T), G = L.games, line = {};
      if (pl.role !== 'P') {
        var B = AB.bat, o = C.create.sideOverall('B', pl.stats, T, true, true) - L.diff;
        var pa = Math.round(G * B.paPerGame * share), bb = Math.round(pa * clamp(B.bbBase + B.bbPerOvr * (o - 60), 0.03, 0.18)), hbp = Math.round(pa * 0.01), sf = Math.round(pa * 0.007);
        var ab = Math.max(0, pa - bb - hbp - sf), avg = clamp(B.avgBase + B.avgPerOvr * (o - 60) + rng.normal(0, 0.02), 0.15, 0.38), h = Math.round(ab * avg);
        var hr = Math.min(h, Math.max(0, Math.round(pa * clamp(B.hrBase + B.hrPerOvr * (o - 60), 0.003, 0.09) + rng.normal(0, 1.5))));
        var spd = pl.stats.speed || 50, sb = Math.round(G * share * clamp((spd - 50) * 0.004, 0, 0.3));
        var bat = { g: Math.round(G * Math.min(1, share * 1.05)), pa: pa, ab: ab, h: h, d2: Math.round((h - hr) * 0.22), d3: Math.round((h - hr) * 0.02 * spd / 60), hr: hr, bb: bb, hbp: hbp, sf: sf,
          so: Math.round(pa * clamp(B.soBase + B.soPerOvr * (o - 60), 0.07, 0.36)), sb: sb, cs: Math.round(sb * 0.3), gidp: Math.round(pa * 0.015) };
        var stealN = Math.min(bat.cs,Math.round((bat.sb+bat.cs)*(pl.careerGear&&pl.careerGear.steal||0)));
        bat.sb+=stealN;bat.cs-=stealN;
        bat.r = Math.round(pa * 0.11 + hr * 0.4); bat.rbi = Math.round(h * 0.38 + hr * 0.8);
        var rt = C.records.batBlock(bat);
        bat.wrcPlus = Math.round(clamp(100 + (rt.ops - AB.lg.ops) * B.wrcPerOps, -50, 300));
        bat.war = Math.round(((bat.wrcPlus - 100) / 100 * pa / 600 * 5 + pa / 600 * 2) * 100) / 100;
        line.bat = bat;
      }
      if (pl.role !== 'B') {
        var PT = AB.pit, op = C.create.sideOverall('P', pl.stats, T, true, true) - L.diff, sp = isSpRole(pl), scale = G / 144;
        var gs = sp ? Math.round(PT.spStarts * share * scale) : 0, g = sp ? gs : Math.round(PT.rpGames * share * scale);
        var outs = sp ? Math.round(gs * clamp(PT.spIp + PT.spIpPerOvr * (op - 60), 3.5, 7.5) * 3) : Math.round(g * (pl.prole === 'LONG' ? 1.6 : 1) * 3);
        var ip = outs / 3, era = clamp(PT.eraBase + PT.eraPerOvr * (op - 60) + rng.normal(0, 0.45), 0.8, 9);
        var pit = { g: g, gs: gs, outs: outs, er: Math.round(era * ip / 9), h: Math.round(ip * clamp(0.95 - 0.006 * (op - 60), 0.6, 1.3)), hr: Math.round(ip * clamp(1.1 - 0.012 * (op - 60), 0.3, 2) / 9),
          bb: Math.round(ip * clamp(PT.bb9Base + PT.bb9PerOvr * (op - 60), 1, 6) / 9), hbp: Math.round(ip * 0.35 / 9), so: Math.round(ip * clamp(PT.k9Base + PT.k9PerOvr * (op - 60), 4, 14) / 9) };
        pit.r = pit.er + Math.round(pit.er * 0.08); pit.tbf = outs + pit.h + pit.bb + pit.hbp; pit.pc = Math.round(pit.tbf * 3.9);
        var good = clamp(0.5 + (AB.lg.era - era) * 0.08, 0.15, 0.85);
        if (sp) { pit.w = Math.round(gs * good * 0.75); pit.l = Math.round(gs * (1 - good) * 0.6); }
        else {
          pit.w = Math.round(g * 0.06); pit.l = Math.round(g * 0.05);
          if (pl.prole === 'CL') { pit.svo = Math.round(g * 0.6); pit.sv = Math.round(pit.svo * good * 1.1); pit.bs = Math.max(0, pit.svo - pit.sv); }
          else if (['SETUP', 'WIN'].indexOf(pl.prole) >= 0) pit.hld = Math.round(g * 0.4 * good * 1.4);
        }
        pit.eraPlus = Math.round(100 * AB.lg.era / Math.max(0.5, ip ? pit.er * 9 / ip : era));
        pit.fip = ip ? Math.round(((13 * pit.hr + 3 * (pit.bb + pit.hbp) - 2 * pit.so) / ip + AB.lg.fipC) * 100) / 100 : null;
        pit.war = Math.round(((AB.lg.era * 1.2 - era) / 9 * ip / 10) * 100) / 100;
        line.pit = pit;
        var mix = {}, list = C.events.activePitches(pl), w = list.map(function (x, i) { return (i === 0 ? T.pitches.firstShare : 1) * (x.lv || 50); }), tw = w.reduce(function (a, b) { return a + b; }, 0) || 1;
        list.forEach(function (x, i) {
          var info = C.create.pitchInfo(x.id, T) || { dv: 0 }, n = Math.round(pit.pc * w[i] / tw);
          if (n > 0) mix[x.id] = { n: n, v: Math.round(n * ((pl.stats.velo || 140) + info.dv + rng.normal(0, 0.6))) };
        });
        line.pitches = mix;
      }
      line.post = {};
      line.parts = [];
      return line;
    }

    function proStep(state, rng, limit, skipSeasonEvents) {
      var s = state.season, out = { kind: 'progress' };
      if (s.pending) return { kind: 'event', pending: s.pending };
      if (!skipSeasonEvents && !s.playDone && s.phase === 'end' && setPending(state, rng, s.abroad && !s.full ? 'abroad' : 'regular', null, true, true)) return { kind: 'event', pending: s.pending };
      if (s.abroad && !s.full) {   // 구단 자료 없는 해외 시즌(가명판): 이벤트 몇 개 + 간이 기록
        if (!skipSeasonEvents && s.phase !== 'end') return abroadStep(state, rng);
        if (skipSeasonEvents) s.phase = 'end';
        return { kind: 'seasonEnd' };
      }
      if (s.phase === 'regular') {
        var days = schedule(state), total = days.length;
        for (var n = 0; n < limit && s.day < total; n++) {
          var guarantee = typeof T.events.guaranteedAt === 'number' ? T.events.guaranteedAt : 0.33;
          if (!skipSeasonEvents && !s.playDone && s.day >= Math.floor(total * guarantee) && !C.events.unavailable(state.status) && setPending(state, rng, 'regular', null, true)) return { kind: 'event', pending: s.pending };
          if (skipSeasonEvents && state.quickMode === true && !s.full && !s.playDone && s.day >= Math.floor(total * guarantee) && !C.events.unavailable(state.status)) quickSilentPick(state, rng, 'regular', true);
          var oldCatcher = state.player.role !== 'P' && state.player.position === 'C' &&
            state.player.age >= (((T.events || {}).positionEvolution || {}).catcherAge || 30);
          if (!skipSeasonEvents && oldCatcher && s.day >= Math.floor(total / 2) && seen(s).indexOf('position_change') < 0) {
            var moveEvent = eventById('position_change');
            if (moveEvent && C.events.eligible(moveEvent, eventCtx(state, 'regular'))) {
              s.pending = { id: moveEvent.id, phase: 'regular' };
              return { kind: 'event', pending: s.pending };
            }
          }
          if (s.evIdx < s.evPos.length && s.evPos[s.evIdx] * total <= s.day) {
            s.evIdx++;
            if (!skipSeasonEvents && setPending(state, rng, 'regular')) return { kind: 'event', pending: s.pending };
            if (skipSeasonEvents && quickDealPending(state, rng)) return { kind: 'event', pending: s.pending };
          }
          days[s.day].forEach(function (g) {
            var r = playGame(state, rng, g.home, g.away, false);
            s.results.push([teamIds.indexOf(g.home), teamIds.indexOf(g.away), r.hs, r.as]);
          });
          s.day++;
        }
        if (s.day >= total) {
          if (!skipSeasonEvents && !s.playDone && (setPending(state, rng, 'regular', null, true) || setPending(state, rng, 'regular', null, true, true))) return { kind: 'event', pending: s.pending };
          startPostseason(state, rng);
        }
        return out;
      }
      if (s.phase === 'post') {
        var me = myTeam(state);
        for (var k = 0; k < limit; k++) {
          var g = C.league.postseasonNext(s.ps);
          if (!g) { s.champ = s.ps.champ; s.phase = 'end'; break; }
          var cur = C.league.postseasonCurrent(s.ps), mine = g.home === me || g.away === me;
          if (mine && s.psStage !== cur.k) {
            s.psStage = cur.k; s.psEvIdx = 0; s.psEv = C.events.planEvents(rng, T, C.league.eventStage(cur.k)).slice(0, C.league.PS_FORMAT[cur.k].need.max);
          }
          if (mine && s.psEvIdx < s.psEv.length && s.psEv[s.psEvIdx] * C.league.PS_FORMAT[cur.k].need.max <= cur.games.length) {
            s.psEvIdx++;
            if (!skipSeasonEvents && setPending(state, rng, C.league.eventStage(cur.k), cur.k)) return { kind: 'event', pending: s.pending };
          }
          // 일반 모드도 우승을 결정짓는 경기에서 가끔 우승 직전 장면이 뜬다(사용자 요청 12-17). 매번 오지 않게 경기마다 한 번 굴린다(추정 확률).
          if (!skipSeasonEvents && mine && s.titleRoll !== s.psLog.length) {
            var tid = quickTitleId(state);
            if (tid) {
              s.titleRoll = s.psLog.length;
              var tm = (T.events && T.events.titleMoment) || {};
              if (rng.chance(typeof tm.chance === 'number' ? tm.chance : 0.4)) {
                s.pending = { id: tid, phase: 'KS' };
                if (cur.k !== 'KS') s.pending.stage = cur.k;
                return { kind: 'event', pending: s.pending };
              }
            }
          }
          if (skipSeasonEvents && mine) {
            var id = quickTitleId(state);
            if (id) {
              s.pending = { id: id, phase: 'KS' };
              if (cur.k !== 'KS') s.pending.stage = cur.k;
              return { kind: 'event', pending: s.pending };
            }
          }
          recordPs(s, playGame(state, rng, g.home, g.away, true));
        }
        if (!C.league.postseasonNext(s.ps)) { s.champ = s.ps.champ; s.phase = 'end'; }
        return out;
      }
      return { kind: 'seasonEnd' };
    }

    // 진행. 고교는 이벤트 하나 또는 학년 마감, 프로는 maxDays 경기일만큼 돌리거나 이벤트가 생기면 멈춘다.
    function step(state, maxDays, skipSeasonEvents) {
      // 성장 방향을 직접 고르기 전에는 진행하지 않는다(추천이 그대로 적용되던 문제 방지)
      if (!state.player.typeFixed) throw new Error('성장 방향을 먼저 골라 주세요');
      if (state.stage === 'pro' && state.offer) {
        if (skipSeasonEvents) quickContract(state); else negotiate(state);
      }   // 협상을 고르지 않고 진행하면 구단 제시액(FA는 표준 기간, 해외 제안은 첫 제안)으로 계약
      sync(state);
      var rng = rngOf(state), limit = typeof maxDays === 'number' ? maxDays : 20;
      try {
        if (state.stage === 'hs') return hsStep(state, rng, skipSeasonEvents);
        if (state.stage === 'draft') return { kind: 'draft' };
        if (state.stage !== 'pro') return { kind: 'retired' };
        return proStep(state, rng, limit, skipSeasonEvents);
      } finally {
        if (state.season) state.season.eng = A.seasonState();
        keep(state, rng);
      }
    }

    // 우리 팀이 이기면 이 경기에서 우승하는가? 상대만 3승한 경기나 리그 챔피언십은 제외.
    function quickTitleId(state) {
      var s = state.season;
      if (s.phase !== 'post' || !psOpponent(state) || C.events.unavailable(state.status) ||
          seen(s).some(function (id) { return has(titleCards, id); })) return null;
      var cur = C.league.postseasonCurrent(s.ps);
      if (!cur || ['KS', 'WS', 'JS'].indexOf(cur.k) < 0) return null;
      var seed = s.ps.seeds[cur.hi], hi = (s.ps.fmt ? seed.team : seed) === myTeam(state);
      var need = C.league.PS_FORMAT[cur.k].need;
      if (cur.w[hi ? 0 : 1] + 1 !== (hi ? need.hi : need.lo)) return null;
      var pl = state.player;
      return pl.role !== 'P' ? 'quick_title_bat' : pl.prole === 'SP' ? 'quick_title_sp' : 'quick_title_rp';
    }

    // 결산 직후 새 시즌 상태를 저장한다. 한국시리즈 등에서 일시 중단하면 성장 기준도 세이브에 남긴다.
    function quickSeason(state) {
      if (!state || state.quickMode !== true || !state.player.typeFixed) throw new Error('퀵 모드 선수가 아닙니다.');
      if (state.stage === 'hs') {
        var grade = state.hs.grade, h = step(state, 1, true);
        return { kind: 'settled', grade: grade, growth: h.applied, status: quickStatus(state, 'hs', 'hs' + grade) };
      }
      if (state.stage !== 'pro' || canRetire(state).forced) throw new Error('진행할 시즌이 없습니다.');
      if (state.offer) quickContract(state);
      var s = state.season, before = s.quickBase || Object.assign({}, state.player.stats);
      s.quickBase = before;
      if (s.pending && !has(titleCards, s.pending.id) && !quickDeal(s.pending.id)) s.pending = null;
      while (s.phase !== 'end') {
        // 일반 경기 진행 버튼과 같은 10일 묶음으로 RNG 경계를 맞춘다.
        var r = step(state, 10, true);
        if (r.kind === 'event') return r;
      }
      var assets = P ? P.wallet(state).balance : 0;
      var settled = finishSeason(state);
      var changes = {};
      Object.keys(before).forEach(function (k) {
        var delta = state.player.stats[k] - before[k];
        if (delta) changes[k] = delta;
      });
      var balance = P ? P.wallet(state).balance : assets;
      var statusGain = quickStatus(state, 'pro', 'pro' + s.no);
      return { kind: 'settled', season: s.no, row: settled.row, growth: changes, balance: balance, assetGain: balance - assets,
        status: statusGain, res: settled, before: { stats: before } };
    }
    // 퀵 모드는 이벤트 화면이 없어 인기·여론이 거의 안 오른다(사용자 요청 12-17). 학년·시즌이 끝날 때마다
    //  tuning events.quickStatus 범위에서 무작위로 올린다. 별도 흐름(fork)이라 기존 시드 결과는 그대로다.
    function quickStatus(state, kind, label) {
      var Q = (T.events.quickStatus || {})[kind];
      if (!Q || !state.status) return {};
      var r = C.events.applyEffects(rngOf(state).fork('quickStatus:' + label), state.status, Q, T);
      state.status = Object.assign({}, state.status, r.status);
      var log = {};
      Object.keys(r.log || {}).forEach(function (k) { if (r.log[k]) log[k] = r.log[k]; });
      return log;
    }

    function quickContract(state) {
      var offer = state.offer;
      if (!offer) return;
      if (offer.kind === 'abroad' || offer.kind === 'market') {
        var first = offer.options[0];
        var same = offer.options.filter(function (v) { return v.team === myTeam(state); })[0];
        var selected = same || first;
        if (!selected && offer.kind === 'market') { state.offer = null; return; }
        negotiate(state, selected ? selected.id : 'stay');
        if (state.offer && state.offer.kind === 'yearly') negotiate(state, 'accept');
      } else negotiate(state, 'accept');
    }

    // 특별 경기의 9회 결과를 그대로 대진표에 넣는다. 경기 전체를 다시 돌려 기록을 두 번 더하지 않는다.
    function closeTitleGame(state, rng, line, outcome) {
      var s = state.season, g = C.league.postseasonNext(s.ps), home = myTeam(state) === g.home;
      var score = line && line.titleScore;
      var us = int(score && score.us, 0, 99, 2), them = int(score && score.them, 0, 99, 2);
      if (!score && ['save', 'cg', 'sho', 'perfect', 'nohit', 'walkoff_hit', 'walkoff_hr', 'hit_rbi', 'hr'].indexOf(outcome) >= 0) us++;
      var r = { hs: home ? us : them, as: home ? them : us, me: line };
      if (us === them) {
        // 동점일 때만 남은 승부를 팀 전력으로 계산한다(내 기록 중복 누적 없음).
        var extra = A.simGame(g.home, g.away, { rng: rng, post: true, sim: { innings: 1 } });
        r.hs += extra.hs; r.as += extra.as;
      }
      s.psMyGames++;
      if (line && (line.pit || line.bat)) s.starts++;
      s.rest = line && line.pit ? s.rest + 1 : 0;
      state.status = C.events.tickGame(state.status);
      var cur = C.league.postseasonCurrent(s.ps), seed = s.ps.seeds[cur.hi], me = myTeam(state);
      var hi = (s.ps.fmt ? seed.team : seed) === me;
      recordPs(s, r);
      return { stage: g.k, number: g.n, team: me, opponent: home ? g.away : g.home,
        runs: home ? r.hs : r.as, against: home ? r.as : r.hs, line: line || null,
        wins: cur.w[hi ? 0 : 1], losses: cur.w[hi ? 1 : 0], champion: s.ps.champ === me, eliminated: cur.done && s.ps.champ !== me };
    }

    function eventById(id) {
      if (has(titleCards, id)) return titleCards[id];
      for (var i = 0; i < EV.events.length; i++) if (EV.events[i].id === id) return EV.events[i];
      return null;
    }
    // v10 주전이면(선발 출장 확률 playing.starterLine 이상) 대타 이벤트를 선발 출장 타석으로 보여 준다(starterView: 제목·글·상황만 바뀌고 결과 효과는 같음)
    function isStarter(state) {
      if (!state || state.stage !== 'pro' || !state.status) return false;
      var st = state.status;
      return C.league.startChance(ovr(state), st.managerTrust, st.chanceMod, T) >= (T.playing && typeof T.playing.starterLine === 'number' ? T.playing.starterLine : 0.5);
    }
    function eventOf(state, id) {
      var ev = eventById(id), v = ev && ev.starterView;
      var box = pendingBox(state), pending = box && box.pending;
      if (ev && pending && pending.id === id && pending.practice) {
        return Object.assign({}, ev, { title: '가상 훈련 · ' + ev.title, text: '경기 출전이 아닌 가상 상황 훈련입니다. 결과는 시즌 기록이나 상태에 반영되지 않습니다.', starterView: null, practice: true });
      }
      if (ev && id === 'position_change') {
        var player = state.player, pos = player.position;
        if (pos === 'C' && player.age >= (((T.events || {}).positionEvolution || {}).catcherAge || 30))
          return Object.assign({}, ev, { title: '포수에서 1루로', text: '포수 수비 부담을 줄이고 더 오래 뛰도록 주 포지션을 1루로 옮기자는 제안입니다. 포수 적성은 남습니다.' });
        if (pos === '3B')
          return Object.assign({}, ev, { title: '3루 수비 부담을 덜 기회', text: '지속적인 3루 수비 부담을 줄이기 위해 외야를 새 주 포지션으로 맡자는 제안입니다. 3루 적성은 남습니다.' });
      }
      if (ev && id === 'nonfa_ext' && state.stage === 'pro') {
        var et = extTerms(state);
        return Object.assign({}, ev, { text: ev.text + ' 제시 조건: ' + et.years + '년 총액 ' + C.salary.wonText(et.total) + ' (' + C.salary.breakdown(et) + '). 받아들이면 다음 시즌부터 이 계약이 시작되고, 계약이 끝나는 시즌에 FA 자격을 얻어요.' });
      }
      if (!v || !isStarter(state)) return ev;
      return Object.assign({}, ev, { title: v.title || ev.title, text: v.text || ev.text, moment: Object.assign({}, ev.moment, v.moment || {}), starterView: null, asStarter: true });
    }
    function pendingBox(state) { return state.stage === 'hs' ? state.hs : state.season; }
    function momentCtx(state, rng, ev, phase) {
      var hs = state.stage === 'hs';
      var ctx = { rng: rng, player: playerForSim(state), playerTeam: hs ? teamIds[0] : myTeam(state), event: ev, phase: phase, hs: hs };
      if (!hs) ctx.fixture = eventFixture(state);
      if (ev.quickTitle) ctx.quickOpponent = psOpponent(state);
      return ctx;
    }

    // 직접 플레이 진행 객체(화면용). 엔진이 없으면 null(자동 결과로 해결).
    function liveMoment(state) {
      var box = pendingBox(state), p = box && box.pending, ev = p && eventOf(state, p.id);
      if (!ev || ev.kind !== 'play' || typeof A.live !== 'function') return null;
      var rng = rngOf(state), lv = A.live(momentCtx(state, rng, ev, p.phase));
      if (lv) lv.commit = function () { keep(state, rng); };
      return lv;
    }

    // 이벤트 카드 해결. 플레이 이벤트는 outcome이 오면(직접 플레이) 그걸 쓰고, 없으면 엔진으로 그 상황 하나를 자동으로 돌린다.
    //  line(선택): 직접 플레이 화면이 넘긴 그 상황의 기록 { bat?, pit? }. 자동 결과면 엔진이 만든 기록을 쓴다.
    function resolvePending(state, given, line) {
      var box = pendingBox(state), p = box && box.pending, ev = p && eventOf(state, p.id);
      if (!ev || seen(box).indexOf(ev.id) >= 0 || (positionEvent(ev.id)&&!positionAllowed(state)) ||
          (exitEvent(ev.id)&&!exitAllowed(state))) { if (box) box.pending = null; return Promise.resolve(null); }
      if((positionEvent(ev.id)||exitEvent(ev.id))&&ev.kind==='choice'&&!ev.choices.some(function(c){return c.id===given;}))return Promise.resolve(null);
      if (resolving.has(box)) return resolving.get(box);
      if (ev.quickTitle && quickTitleId(state) !== p.id) return Promise.reject(new Error('우승 결정전 대진을 확인해 주세요.'));
      var rng = rngOf(state), auto = null;
      var direct = !!(given && (has(ev.outcomes, given) || given === 'none' || given === 'sub' || given === 'runner_out' || given === 'runner_walkoff'));
      var mctx = momentCtx(state, rng, ev, p.phase);
      mctx.onLine = function (l) { auto = l; };
      var go = ev.kind === 'play'
        ? (direct ? Promise.resolve(given) : ev.defenseMode ? Promise.resolve('defense_hold') : A.playMoment(mctx))
        : Promise.resolve(ev.kind === 'choice' && typeof given === 'string' ? given : null);
      var task = go.then(function (outcome) {
        if (box.pending !== p || seen(box).indexOf(ev.id) >= 0) return null;
        if (ev.kind === 'play' && !p.practice) recordMoment(state, direct ? line : auto);
        var r = p.practice
          ? { status: state.status, log: {}, effects: {}, outcome: outcome }
          : C.events.resolveEvent(rng, ev, state.status, T, outcome, eventCtx(state, p.phase));
        state.status = r.status;
        var dom = (state.records || []).filter(function (x) { return !x.league; }).length;
        var pr = C.events.applyPlayer(rng, state.player, r.effects, T, { seasonNo: state.seasonNo, teamIds: teamIds, domSeasons: dom });
        var keepName = state.player.name;
        state.player = pr.player; state.player.name = keepName;
        Object.keys(pr.log).forEach(function (k) { r.log[k] = pr.log[k]; });
        if(positionEvent(ev.id))state.player.lastPositionAge=state.player.age;
        if(exitEvent(ev.id))state.player.outboundDecision=given==='no'?'stay':ev.id==='abroad_us'?'us':'jp';
        if (ev.id === 'nonfa_ext' && r.choice && r.choice.id === 'yes' && state.stage === 'pro') { var et = extTerms(state); state.player.ext = { years: et.years, perYear: et.perYear, sign: et.sign || 0, inc: et.inc || 0, season: state.seasonNo }; }
        if (pr.log.trade) joined(state, pr.log.trade);
        if (state.stage === 'hs' && ev.kind === 'play') state.hs.boost = (state.hs.boost || 0) + (ev.hsBoost && has(ev.hsBoost, r.outcome) ? ev.hsBoost[r.outcome] : 0);
        var game = ev.quickTitle ? closeTitleGame(state, rng, direct ? line : auto, r.outcome) : null;
        seen(box).push(ev.id);
        if (ev.kind === 'play') box.playDone = true;
        box.pending = null;
        keep(state, rng);
        var result = { event: ev, outcome: r.outcome, log: r.log, text: r.text, choice: r.choice || null };
        if (direct && line && line.batLabel) result.text = '결과: ' + line.batLabel;
        if (game) result.game = game;
        return result;
      });
      resolving.set(box, task);
      task.then(function () { resolving.delete(box); }, function () { resolving.delete(box); });
      return task;
    }

    // v10 이벤트 상황(직접 플레이·자동 결과)에서 낸 기록을 그 시즌 기록(정규시즌 소속 팀 칸 / 가을야구)에 더한다.
    //  전에는 결과 키만 이벤트 효과에 쓰고 기록은 버려서, 직접 친 홈런·세이브·홀드가 시즌·통산 기록에 빠졌다.
    //  고교(공식 계산 + 결과 보너스)와 구단 자료 없는 해외 시즌(간이 기록)은 그대로 둔다.
    function recordMoment(state, line) {
      var s = state.season;
      if (!line || state.stage !== 'pro' || !s || (s.abroad && !s.full) || typeof A.addMoment !== 'function') return false;
      var post = s.phase === 'post';
      var maxG = post ? s.psMyGames + 1 : GAMES;
      var ok = false;
      try { ok = A.addMoment(line, { post: post, team: myTeam(state), maxG: maxG }); } catch (e) { ok = false; }
      if (ok) s.eng = A.seasonState();
      return ok;
    }

    function perfOf(role, line) {
      var vals = [];
      if (role !== 'P' && line.bat && typeof line.bat.wrcPlus === 'number') vals.push((line.bat.wrcPlus - 60) / 100);
      if (role !== 'B' && line.pit && typeof line.pit.eraPlus === 'number') vals.push((line.pit.eraPlus - 60) / 100);
      if (!vals.length) return 0.3;
      return clamp(Math.max.apply(null, vals), 0, 1);
    }

    // 시즌 결산: 기록실 한 줄 → 성장 → 잘 성장했으면 고유 기술 후보 제안 → 다음 시즌
    function finishSeason(state) {
      var s = state.season;
      if (state.stage !== 'pro' || s.phase !== 'end' || s.pending) throw new Error('season not finished');
      var rng = rngOf(state), pl = state.player, abroad = s.abroad || null, synth = !!abroad && !s.full;
      var line = synth ? abroadLine(rng, state) : (A.seasonLine(pl.role) || {});
      var table = synth ? [] : rankTable(state), at = table.map(function (r) { return r.team; }).indexOf(myTeam(state));
      // 순위는 같은 묶음(미국은 지구, 그 밖은 리그 전체) 안의 자리. 미국은 최하 5위
      var rank = synth ? null : at < 0 ? 0 : 1 + table.slice(0, at).filter(function (r) { return r.league === table[at].league && r.div === table[at].div; }).length;
      var champ = !synth && s.champ === myTeam(state);
      var o = ovr(state), prev = state.records.length ? state.records[state.records.length - 1] : null;
      var row = C.records.seasonRow(s.no, pl, o, line, synth ? {} : { team: myTeam(state), rank: rank, champ: champ, award: champ ? '우승' : '' });
      if (abroad) { row.team = synth ? null : myTeam(state); row.league = abroad; }
      // 수상 일지: 리그 1위 추정값과 비교해 딴 타이틀(엔진 rng 흐름은 건드리지 않게 갈라진 흐름으로)
      row.titles = C.records.judgeTitles(row, { rng: rng.fork('titles:' + s.no), tuning: T.titles, league: abroad || 'kbo', games: synth ? (T.abroad.leagues[abroad] ? T.abroad.leagues[abroad].games : GAMES) : GAMES, env: synth || typeof A.envTotals !== 'function' ? null : A.envTotals() });
      if (typeof pl.salary === 'number') { row.salary = pl.salary; row.contract = pl.contract ? pl.contract.kind : 'yearly'; }
      state.records = C.records.appendSeason(state.records, row, T);
      var drop = abroad ? abroadDrop(abroad, o) : 0;   // v10 해외 리그 하락 배율(오버롤이 아주 높으면 0)
      var grown = C.growth.seasonEnd(rng, pl, T, perfOf(pl.role, line), { extra: drop, ageRelief: P ? P.ageRelief(state) : 0 });
      var after = grown.player;
      var ovrAfter = C.create.overall(after, T);
      if (TR) after.ovrPeak = Math.max(typeof after.ovrPeak === 'number' ? after.ovrPeak : 0, ovrAfter);
      var uniqueCtx = { ovr: ovrAfter, award: champ, traitsOn: !!TR, peak: after.ovrPeak, everChamp: state.records.some(function (r) { return r.champ === true; }) };
      var g = TR && P ? {player:after,granted:null} : C.skills.grantRandom(rng, catalog, after, T, uniqueCtx);
      if(TR && typeof TR.uniquePool==='function'){
        state.skillChoice=null;
        var existing=Object.assign({},state,{player:after});
        if(!nativeUnique(existing)&&(Array.isArray(state.nativeChoice)&&state.nativeChoice.length||state.nativeUnique||
          C.skills.canGrant(ovrAfter,champ,T,uniqueCtx))){
          var names=Array.isArray(state.nativeChoice)?state.nativeChoice:[state.nativeUnique];
          var candidates=drawNativeChoices(after,names,rng.fork('unique:'+s.no));
          if(candidates.length)state.nativeChoice=candidates;
        }
      }else if(TR && P)state.skillChoice=P.offer(Object.assign({},state,{player:after}),catalog,C.skills,T,uniqueCtx,rng.fork('unique:'+s.no));
      state.player = g.player;
      state.player.name = pl.name;
      state.notice = g.granted ? { skill: g.granted, season: s.no } : null;
      state.status = Object.assign({}, state.status, { injury: null, suspend: 0, injCount: 0 });
      var moved = move(state, rng, perfOf(pl.role, line));
      state.seasonNo = s.no + 1;
      contractStep(state, perfOf(pl.role, line), moved, rng);
      newSeason(state, rng);
      keep(state, rng);
      return { row: row, prev: prev, titles: row.titles.slice(), applied: grown.applied, granted: g.granted, rank: rank, champ: champ, ovrAfter: C.create.overall(state.player, T), abroad: abroad, drop: drop, moved: moved, retire: canRetire(state), offer: state.offer };
    }

    // ---- 연봉·계약: 시즌이 끝나면 다음 시즌 연봉을 정한다 ----
    // FA를 선언한 시즌(faAt == 지금까지 국내 시즌 수)이면 FA 계약 제안, FA 계약 중이면 그대로, 해외면 해외 연봉, 그 밖엔 매년 협상.
    function domCount(state) { return (state.records || []).filter(function (r) { return !r.league; }).length; }
    function salaryCtx(state, perf) {
      var pl = state.player;
      return { ovr: ovr(state), perf: perf, service: domCount(state), age: pl.age, prev: pl.salary };
    }
    function contractStep(state, perf, moved, rng) {
      var pl = state.player, S = C.salary, o = salaryCtx(state, perf), next = state.seasonNo;
      state.offer = null;
      var ex = pl.ext; delete pl.ext;   // 비FA 다년계약은 받아들인 시즌 끝에만 쓴다
      if (typeof pl.salary !== 'number') pl.salary = T.salary.min;
      // v10 해외 구단(실명판): 진출하면 그 리그 구단 0~4곳 제안, 계약이 끝나면 한·미·일 구단 제안
      if (moved && moved.offers && full(moved.to)) {
        var list = S.abroadOffers(T, rng || rngOf(state), o, { league: moved.to, teams: idsOf(moved.to) });
        state.offer = { kind: 'abroad', league: moved.to, rookie: false, options: list };
        return;
      }
      if (fullAbroad(pl)) {
        var c = pl.contract;
        if (c && c.kind === 'abroad' && next <= c.end) { pl.salary = c.salary; return; }
        state.offer = { kind: 'market', options: marketFor(state, rng || rngOf(state), o) };
        return;
      }
      if (pl.abroad) {
        var amt = S.abroadSalary(T, pl.abroad.league, o);
        pl.salary = amt; pl.contract = { kind: 'abroad', years: 1, start: next, end: next, salary: amt };
        return;
      }
      if (moved && moved.to === 'home') {   // 국내 복귀: 원소속 구단 포함 국내 구단 제안 중에서 고른다
        state.offer = { kind: 'fa', team: pl.teamId, moved: true, ret: true, options: S.faMarket(T, rng || rngOf(state), o, { home: pl.teamId, others: domIds.filter(function (t) { return t !== pl.teamId; }) }) };
        return;
      }
      if (ex && !moved && ex.season === next - 1) {   // 비FA 다년계약을 받아들인 시즌이 끝났다: 다음 시즌부터 시작(이동했으면 없던 일)
        pl.salary = ex.perYear;
        pl.contract = { kind: 'fa', years: ex.years, start: next, end: next + ex.years - 1, salary: ex.perYear, ext: true };
        state.deal = { kind: 'fa', ext: true, team: pl.teamId, salary: ex.perYear, years: ex.years, sign: ex.sign || 0, inc: ex.inc || 0, total: ex.perYear * ex.years + (ex.sign || 0) + (ex.inc || 0), result: 'fa', season: next };
        return;
      }
      var faNow = (moved && moved.to === 'fa') || (pl.faAt && pl.faAt === o.service);
      if (faNow) {
        // v10 FA 시장: 원소속팀 포함 3~4개 구단 제안 중에서 고른다(시장에 나가면 3~4개, 잔류 우선이면 3개에 원소속팀이 후하게)
        var market = !!(moved && moved.to === 'fa'), home = pl.teamId;
        var opts = S.faMarket(T, rng || rngOf(state), o, { home: home, others: domIds.filter(function (t) { return t !== home; }), count: market ? undefined : 3, loyal: !market });
        state.offer = { kind: 'fa', team: home, moved: market, options: opts };
        return;
      }
      if (pl.contract && pl.contract.kind === 'fa' && next <= pl.contract.end) { pl.salary = pl.contract.salary; return; }
      state.offer = S.yearlyOffer(T, o, pl.salary);
    }
    function marketFor(state, rng, o) {
      var pl = state.player, home = homeTeam(pl);
      return C.salary.marketOffers(T, rng, o, { home: home, dom: domIds, us: LGS.us ? idsOf('us') : null, jp: LGS.jp ? idsOf('jp') : null })
        .filter(function (x) { return x.lg === 'kbo' || LGS[x.lg]; });
    }
    // 해외 구단 입단(제안 하나 고름). rookie: 슈퍼 유망주가 해외에서 시작
    function signAbroad(state, pick, how) {
      var pl = state.player, next = state.seasonNo, prev = pl.abroad;
      var from = prev && domIds.indexOf(prev.from) >= 0 ? prev.from : pl.teamId;
      var rows = prev && prev.startRows != null ? prev.startRows : state.records.filter(function (r) { return r.league; }).length;
      pl.abroad = { league: pick.lg, from: from, team: pick.team, startRows: rows };
      pl.history = (pl.history || []).concat([{ league: pick.lg, team: pick.team, season: next, how: how || 'abroad' }]);
      pl.salary = pick.perYear;
      pl.contract = { kind: 'abroad', years: pick.years, start: next, end: next + pick.years - 1, salary: pick.perYear, optOut: !!pick.optOut };
      use(pick.lg); joined(state, pick.team);
    }
    // 국내 구단 입단(해외 계약 만료 뒤 국내 제안을 고르거나 복귀)
    function signHome(state, pick, how) {
      var pl = state.player, next = state.seasonNo;
      delete pl.abroad;
      use('kbo');
      var to = domIds.indexOf(pick.team) >= 0 ? pick.team : pl.teamId;
      pl.teamId = to;
      pl.history = (pl.history || []).concat([{ team: to, season: next, how: how || 'return' }]);
      pl.salary = pick.perYear;
      pl.contract = { kind: 'fa', years: pick.years, start: next, end: next + pick.years - 1, salary: pick.perYear };
      joined(state, to);
    }
    // 협상 결과를 연봉·계약에 반영. choice: accept | hold | arb (매년), short | std | long·o1.. (FA), a1.. (해외 제안), m1.. (만료 뒤 제안), stay(해외 제안 거절)
    function negotiate(state, choice) {
      var offer = state.offer, pl = state.player;
      if (!offer || state.stage !== 'pro') throw new Error('협상할 계약이 없어요');
      var next = state.seasonNo, out, fresh = seasonFresh(state.season), lgBefore = leagueOf(state);
      if (offer.kind === 'abroad' || offer.kind === 'market') {
        var op = offer.options.filter(function (x) { return x.id === choice; })[0];
        if (!op && (offer.kind!=='abroad'||offer.options.length||choice!=='stay')) throw new Error('제안을 하나 골라 주세요');
        if (offer.kind==='abroad') pl.outboundDecision=offer.league;
        if (!op) {   // 실제 제안이 없으면 기존 국내 계약 절차로 이어간다.
          state.offer = null;
          delete pl.abroad; use('kbo');
          if (offer.rookie) {
            pl.salary = T.salary.min; pl.contract = { kind: 'rookie', years: 1, start: next, end: next, salary: T.salary.min };
            out = { kind: 'abroad', result: 'stay', team: pl.teamId, salary: pl.salary, years: 1 };
          } else {
            state.offer = C.salary.yearlyOffer(T, salaryCtx(state, 0.4), pl.salary);
            pl.faFree = true;   // 무응찰로 남았으면 이듬해부터 FA 계약을 맺을 때까지 매년 FA 자격
            out = { kind: 'abroad', result: 'stay', team: pl.teamId };
          }
          state.deal = out;
          if (fresh && (lgBefore !== leagueOf(state) || (state.season && state.season.full))) newSeason(state, rngOf(state));
          return out;
        }
        delete pl.faFree;
        if (op.lg === 'kbo') signHome(state, op, 'return');
        else signAbroad(state, op, offer.kind === 'market' && pl.abroad && pl.abroad.league === op.lg ? 'abroad' : 'abroad');
        out = { kind: offer.kind, result: 'signed', lg: op.lg, team: op.team, salary: op.perYear, years: op.years, sign: op.sign || 0, inc: op.inc || 0, total: op.total, optOut: !!op.optOut, id: op.id };
        state.offer = null; state.deal = out;
        if (fresh) { var rr = rngOf(state); newSeason(state, rr); keep(state, rr); }
        return out;
      }
      if (offer.kind === 'fa') {
        // 고르지 않고 진행하면 원소속팀 제안(첫 번째)
        var pick = offer.options.filter(function (x) { return x.id === choice; })[0] || offer.options.filter(function (x) { return x.id === 'std'; })[0] || offer.options[0];
        var to = pick.team && domIds.indexOf(pick.team) >= 0 ? pick.team : pl.teamId, moveTo = to !== pl.teamId;
        var lastH = (pl.history || [])[(pl.history || []).length - 1];
        if (moveTo && offer.ret && lastH && lastH.how === 'return' && lastH.season === next) {   // 복귀하면서 다른 국내 구단을 고름
          pl.teamId = to; pl.history = pl.history.slice(0, -1).concat([{ team: to, season: next, how: 'return' }]); joined(state, to);
        } else if (moveTo) {
          pl.teamId = to;
          pl.history = (pl.history || []).concat([{ team: to, season: next, how: 'fa' }]);
          joined(state, to);
        }
        pl.salary = pick.perYear;
        pl.contract = { kind: 'fa', years: pick.years, start: next, end: next + pick.years - 1, salary: pick.perYear };
        delete pl.faFree;
        out = { kind: 'fa', salary: pick.perYear, years: pick.years, sign: pick.sign || 0, inc: pick.inc || 0, total: pick.total, id: pick.id, team: pl.teamId, tag: pick.tag || null, moved: moveTo, result: 'fa', ret: !!offer.ret };
      } else {
        var rng = rngOf(state), r = C.salary.negotiate(T, rng, offer, choice);
        keep(state, rng);
        pl.salary = r.salary;
        pl.contract = { kind: 'yearly', years: 1, start: next, end: next, salary: r.salary };
        if (r.trust) state.status = Object.assign({}, state.status, { clubTrust: clamp(state.status.clubTrust + r.trust, T.events.status.min, T.events.status.max) });
        out = { kind: 'yearly', salary: r.salary, prev: offer.prev, club: offer.club, ask: offer.ask, years: 1, result: r.result, choice: CHO.indexOf(choice) >= 0 ? choice : 'accept' };
      }
      state.offer = null;
      state.deal = out;
      return out;
    }

    // 새 팀 합류: 그 팀 영구 결번과 겹치면 번호를 바꾸고, 신뢰는 처음 값으로
    function joined(state, team) {
      var pl = state.player, taken = retiredNumbers(state, team);
      if (taken.indexOf(pl.number) >= 0) { for (var n = T.numbers.min; n <= T.numbers.max; n++) if (taken.indexOf(n) < 0) { pl.number = n; break; } }
      state.status = Object.assign({}, state.status, { clubTrust: T.events.statusInit.clubTrust, managerTrust: T.events.statusInit.managerTrust });
    }
    // v10 해외 리그 하락 배율: 오버롤이 safeOvr 아래일수록 성장 점수를 깎는다(아주 좋으면 0)
    function abroadDrop(lg, o) {
      var G = T.abroad.growth && T.abroad.growth[lg];
      if (!G) return 0;
      return -Math.round(G.maxPenalty * clamp((G.safeOvr - o) / Math.max(1, G.span), 0, 1) * 100) / 100 || 0;
    }
    // 국내 복귀 위약금(옵트아웃 없고 계약이 남았을 때). seasonNo: 복귀하는 시즌 번호
    function returnPreview(state) {
      var pl = state.player;
      if (state.stage !== 'pro' || !pl.abroad || !seasonFresh(state.season) || state.offer) return null;
      var pen = C.salary.penalty(T, pl.contract, state.seasonNo);
      return { league: pl.abroad.league, team: pl.abroad.team || null, home: homeTeam(pl), penalty: pen.amount, left: pen.left, optOut: !!(pl.contract && pl.contract.optOut) };
    }
    function goHome(state, seasonNo) {
      var pl = state.player, pen = C.salary.penalty(T, pl.contract, seasonNo), back = homeTeam(pl);
      delete pl.abroad;
      use('kbo');
      pl.teamId = back;
      pl.history = (pl.history || []).concat([{ team: back, season: seasonNo, how: 'return' }]);
      if (pen.amount) pl.penalty = Math.min(SMAX * 10, (typeof pl.penalty === 'number' ? pl.penalty : 0) + pen.amount);
      joined(state, back);
      return { to: 'home', team: back, penalty: pen.amount, left: pen.left };
    }
    // 시즌 뒤 '국내 복귀' 버튼(이벤트 없이도). 위약금이 있으면 물고, 국내 구단 제안을 받는다.
    function returnHome(state) {
      var pv = returnPreview(state);
      if (!pv) throw new Error('지금은 국내로 돌아올 수 없어요');
      var rng = rngOf(state), r = goHome(state, state.seasonNo);
      if (r.penalty) state.status = Object.assign({}, state.status, { opinion: clamp(state.status.opinion - 3, T.events.status.min, T.events.status.max) });
      contractStep(state, 0.4, r, rng);
      newSeason(state, rng);
      state.deal = { kind: 'return', team: r.team, penalty: r.penalty, left: r.left };
      keep(state, rng);
      return state.deal;
    }
    // v10 트레이드 요청: 시즌과 시즌 사이에 한 번. 성공하면 같은 리그 다른 구단으로.
    function tradePreview(state) {
      var pl = state.player, TQ = T.tradeRequest;
      if (!TQ || state.stage !== 'pro' || !seasonFresh(state.season) || state.offer) return null;
      if (pl.abroad && !fullAbroad(pl)) return null;
      if (pl.tradeAsk === state.seasonNo) return null;
      var st = state.status, p = TQ.base + TQ.perOvr * (ovr(state) - TQ.pivot) + TQ.perTrust * (50 - st.clubTrust);
      return { chance: Math.round(clamp(p, TQ.min, TQ.max) * 100) / 100 };
    }
    function tradeRequest(state) {
      sync(state);
      var pv = tradePreview(state);
      if (!pv) throw new Error('지금은 트레이드를 요청할 수 없어요');
      var rng = rngOf(state), pl = state.player, TQ = T.tradeRequest, me = myTeam(state), out;
      pl.tradeAsk = state.seasonNo;
      if (rng.chance(pv.chance)) {
        var others = teamIds.filter(function (t) { return t !== me; }), to = others[rng.int(0, others.length - 1)];
        if (fullAbroad(pl)) { pl.abroad.team = to; pl.history = (pl.history || []).concat([{ league: pl.abroad.league, team: to, season: state.seasonNo, how: 'trade' }]); }
        else { pl.teamId = to; pl.history = (pl.history || []).concat([{ team: to, season: state.seasonNo, how: 'trade' }]); }
        joined(state, to);
        newSeason(state, rng);
        out = { ok: true, team: to, chance: pv.chance };
      } else {
        var M = T.events.status;
        state.status = Object.assign({}, state.status, { clubTrust: clamp(state.status.clubTrust + TQ.failClub, M.min, M.max), managerTrust: clamp(state.status.managerTrust + TQ.failManager, M.min, M.max) });
        out = { ok: false, chance: pv.chance };
      }
      state.deal = Object.assign({ kind: 'trade' }, out);
      keep(state, rng);
      return out;
    }
    // v10 슈퍼 유망주는 드래프트 뒤 미국·일본 구단에서 시작할 수 있다(지명 구단은 보류권, 국내 복귀 때 돌아갈 곳)
    function abroadStartOk(state) { return state.stage === 'draft' && !!state.draft && state.player.superProspect === true && (!!LGS.us || !!LGS.jp); }
    function startAbroad(state, lg, number) {
      if (!abroadStartOk(state) || !full(lg)) throw new Error('해외에서 시작할 수 없어요');
      enterPro(state, number);
      var rng = rngOf(state), pl = state.player, o = salaryCtx(state, 0.4);
      var list = C.salary.abroadOffers(T, rng, o, { league: lg, teams: idsOf(lg), count: rng.int(1, 3), rookie: true });
      pl.outboundDecision=lg;
      state.offer = { kind: 'abroad', league: lg, rookie: true, options: list };   // 참가 리그는 계약을 고를 때 정해진다
      keep(state, rng);
      return state.offer;
    }
    // 시즌 끝 이동: 해외 진출(이벤트로 정해 둔 moving) 또는 국내 복귀
    function move(state, rng) {
      var pl = state.player, m = pl.moving;
      if (!m) return null;
      delete pl.moving;
      pl.history = (pl.history || []).slice();
      if ((m.to === 'us' || m.to === 'jp') && full(m.to)) {
        if (pl.abroad) return null;
        return { to: m.to, offers: true };   // 구단은 시즌 뒤 제안에서 고른다(contractStep). 참가 리그는 계약을 고를 때(signAbroad) 정해진다
      }
      if (m.to === 'us' || m.to === 'jp') {
        pl.abroad = { league: m.to, from: pl.teamId, startRows: state.records.filter(function (r) { return r.league; }).length };
        pl.history.push({ league: m.to, season: state.seasonNo + 1, how: 'abroad' });
        return { to: m.to };
      }
      if (m.to === 'fa' && !pl.abroad) return { to: 'fa', team: pl.teamId, market: true };   // v10: 팀은 시즌 뒤 FA 제안에서 직접 고른다
      if (m.to === 'home' && pl.abroad) return goHome(state, state.seasonNo + 1);
      return null;
    }

    // 역대 선수의 영구 결번(팀별 번호) → 새 커리어에 넘긴다. 팀·번호를 하나씩 확인.
    function cleanRetired(v) {
      var out = {};
      if (v && typeof v === 'object') domIds.forEach(function (t) {
        if (Object.prototype.hasOwnProperty.call(v, t) && Array.isArray(v[t])) out[t] = v[t].map(function (n) { return C.create.cleanNumber(n, T); }).filter(function (n, i, a) { return n != null && a.indexOf(n) === i; }).slice(0, 20);
      });
      return out;
    }

    // ---- 은퇴 ----
    // 시즌과 시즌 사이(새 시즌을 아직 시작하지 않았을 때)에만 고를 수 있다.
    function seasonFresh(s) { return !!s && !s.pending && (s.abroad && !s.full ? s.idx === 0 && s.phase === 'abroad' : s.day === 0 && s.phase === 'regular' && !(s.results && s.results.length)); }
    function canRetire(state) {
      if (state.stage !== 'pro' || !seasonFresh(state.season)) return { can: false, forced: false };
      var c = C.legacy.retireCheck(state.player, state.records, T);
      if (RETIRE_ANY && (state.records || []).length >= 1) c.can = true;   // 실명판: 나이와 상관없이 매 시즌 끝나면 고를 수 있다
      return c;
    }
    function retire(state) {
      var c = canRetire(state);
      if (!c.can) throw new Error('지금은 은퇴할 수 없어요');
      state.stage = 'retired'; state.season = null; state.notice = null; state.offer = null;
      return legacy(state);
    }
    function legacy(state) { return C.legacy.summary(state, T, domIds); }

    function standings(state) {
      return C.league.standings(teamIds, state.season.results.map(function (r) {
        return { home: teamIds[r[0]], away: teamIds[r[1]], hs: r[2], as: r[3] };
      }));
    }
    // 화면·결산 순위: 미국 리그는 지구별(AL·NL 동·중·서, 최하 5위), 나머지는 전체 순위 그대로
    // 가을야구 지금 경기의 상대 팀(내 팀 경기가 아니면 null)
    function psOpponent(state) {
      var s = state && state.season;
      if (!s || state.stage !== 'pro' || s.phase !== 'post' || !s.ps) return null;
      var g = C.league.postseasonNext(s.ps), me = myTeam(state);
      if (!g) return null;
      return g.home === me ? g.away : g.away === me ? g.home : null;
    }
    function rankTable(state) {
      var rows = standings(state), s = state.season;
      return s && s.full && s.abroad === 'us' && LGS.us && LGS.us.meta ? C.league.divisionStandings(rows, LGS.us.meta) : rows;
    }

    function save(state) { return C.save.serialize(state, T); }

    // 저장 문자열 → state. 모양·범위가 어긋나면 null(새로 시작).
    function load(str) {
      var r = C.save.parse(str, T);
      if (!r.ok) return null;
      try { return restore(r.value); } catch (e) { return null; }
    }

    // ---- 저장 값 복원(값을 하나씩 골라 범위 확인) ----
    function restorePlayer(p, stage) {
      if (!p || ['B', 'P', 'TW'].indexOf(p.role) < 0) return null;
      var role = p.role, sides = C.create.sides(role), stats = {}, bad = false;
      sides.forEach(function (side) {
        C.records.STAT_KEYS[side].forEach(function (k) { stats[k] = int(p.stats && p.stats[k], 1, T.statCap.soft&&T.statCap.soft[k]?Number.MAX_SAFE_INTEGER:200, null); if (stats[k] == null) bad = true; });
      });
      if (bad) return null;
      var pro = stage === 'pro' || stage === 'retired';
      if (pro && domIds.indexOf(p.teamId) < 0) return null;
      var player = {
        v: 2, role: role, age: int(p.age, 14, 60, T.start.age), stats: stats, teamId: pro ? p.teamId : null,
        name: cleanName(p.name) || '신인', number: C.create.cleanNumber(p.number, T), look: C.create.cleanLook(p.look, T, null),
        potential: fnum(p.potential, 0.3, 1.5, 0.8), typeFixed: p.typeFixed === true, superProspect: p.superProspect === true,
        skills: Array.isArray(p.skills) ? p.skills.filter(function (id, i, a) { return a.indexOf(id) === i && catalog.some(function (c) { return c.id === id; }); }).slice(0, 10) : []
      };
      if (player.number == null) player.number = 0;
      if(Number.isInteger(p.lastPositionAge)&&p.lastPositionAge>=14&&p.lastPositionAge<=player.age)player.lastPositionAge=p.lastPositionAge;
      if(['us','jp','stay'].indexOf(p.outboundDecision)>=0)player.outboundDecision=p.outboundDecision;
      var bTypes = C.create.typeIds('B', T), pTypes = C.create.typeIds('P', T);
      var pickT = function (list, v) { return list.indexOf(v) >= 0 ? v : list[0]; };
      if (role === 'P') { player.recommendedType = pickT(pTypes, p.recommendedType); player.type = pickT(pTypes, p.type); }
      else { player.recommendedType = pickT(bTypes, p.recommendedType); player.type = pickT(bTypes, p.type); }
      if (role === 'TW') { player.recommendedPtype = pickT(pTypes, p.recommendedPtype); player.ptype = pickT(pTypes, p.ptype); }
      var positions = C.create.positionIds(T), roles = C.create.roleIds(T);
      if (role !== 'P') {
        player.position = positions.indexOf(p.position) >= 0 ? p.position : positions[0];
        player.positions = (Array.isArray(p.positions) ? p.positions : []).filter(function (x, i, a) { return positions.indexOf(x) >= 0 && a.indexOf(x) === i; }).slice(0, positions.length);
        if (player.positions.indexOf(player.position) < 0) player.positions.unshift(player.position);
      }
      if (role !== 'B') {
        player.prefRole = roles.indexOf(p.prefRole) >= 0 ? p.prefRole : 'SP';
        player.prole = roles.indexOf(p.prole) >= 0 ? p.prole : player.prefRole;
        if (role === 'P' && (p.roleMode === 'auto' || p.roleMode === 'manual')) player.roleMode = p.roleMode;
        if (role === 'TW' && player.prole !== 'SP' && player.prole !== 'OP') player.prole = 'SP';
        var seen = Object.create(null);
        player.pitches = (Array.isArray(p.pitches) ? p.pitches : []).filter(function (x) {
          if (!x || typeof x.id !== 'string' || !C.create.pitchInfo(x.id, T) || seen[x.id]) return false;
          seen[x.id] = true; return true;
        }).slice(0, T.pitches.max).map(function (x) { return { id: x.id, lv: int(x.lv, 1, T.pitches.lvCap, T.pitches.lvMin), off: x.off === true }; });
        if (!player.pitches.length) return null;
      }
      C.create.applyBody(player, p);
      C.create.applyStyle(player, p);   // 투타 방향·투구 폼·고유 폼(예전 저장은 우투우타·오버핸드)
      if (typeof p.ovrPeak === 'number') player.ovrPeak = int(p.ovrPeak, 0, 120, 0);
      if (TR && Array.isArray(p.traits)) {
        var tmax = C.skills.traitThresholds(T).length, okName = function (n) { return typeof n === 'string' && n.length > 0 && n.length <= 20; };
        player.traits = p.traits.filter(function (n, i, a) { return okName(n) && a.indexOf(n) === i; }).slice(0, tmax);
        if (Array.isArray(p.traitOffer)) player.traitOffer = p.traitOffer.filter(function (n, i, a) { return okName(n) && a.indexOf(n) === i; }).slice(0, 5);
      }
      if (p.life && typeof p.life === 'object') player.life = { married: p.life.married === true, children: int(p.life.children, 0, 5, 0) };
      if (p.abroad && typeof p.abroad === 'object' && C.events.LEAGUES.indexOf(p.abroad.league) >= 0) {
        player.abroad = { league: p.abroad.league, from: domIds.indexOf(p.abroad.from) >= 0 ? p.abroad.from : null, startRows: int(p.abroad.startRows, 0, 99, 0) };
        if (full(p.abroad.league)) player.abroad.team = idsOf(p.abroad.league).indexOf(p.abroad.team) >= 0 ? p.abroad.team : null;
      }
      if (pro && typeof p.tradeAsk === 'number') player.tradeAsk = int(p.tradeAsk, 1, 999, 0);
      if (pro && typeof p.penalty === 'number') player.penalty = int(p.penalty, 0, SMAX * 10, 0);
      if (p.moving && typeof p.moving === 'object' && (C.events.LEAGUES.indexOf(p.moving.to) >= 0 || p.moving.to === 'home' || p.moving.to === 'fa')) player.moving = { to: p.moving.to, season: int(p.moving.season, 0, 999, 0) };
      if (typeof p.faAt === 'number') player.faAt = int(p.faAt, 0, 60, 0);
      if (pro && p.faFree === true) player.faFree = true;
      if (pro && p.ext && typeof p.ext === 'object') {
        var ey = int(p.ext.years, 1, 8, null), ep = int(p.ext.perYear, 10000, T.salary.max, null);
        if (ey && ep) player.ext = { years: ey, perYear: ep, sign: int(p.ext.sign, 0, ey * ep, 0), inc: int(p.ext.inc, 0, ey * ep, 0), season: int(p.ext.season, 1, 999, 1) };
      }
      var smax = player.abroad && full(player.abroad.league) ? SMAX : T.salary.max;
      if (pro && typeof p.salary === 'number') player.salary = int(p.salary, T.salary.min, smax, T.salary.min);
      if (pro && p.contract && typeof p.contract === 'object' && C.salary.KINDS.indexOf(p.contract.kind) >= 0) {
        var cext = p.contract.kind === 'fa' && p.contract.ext === true;
        var cy = int(p.contract.years, 1, p.contract.kind === 'abroad' ? AMAX_YEARS : cext ? 8 : 6, 1), cs = int(p.contract.start, 1, 999, 1);
        player.contract = { kind: p.contract.kind, years: cy, start: cs, end: cs + cy - 1, salary: int(p.contract.salary, T.salary.min, smax, player.salary || T.salary.min) };
        if (p.contract.kind === 'abroad' && p.contract.optOut === true) player.contract.optOut = true;
        if (cext) player.contract.ext = true;
      }
      if (p.draft && typeof p.draft === 'object') player.draft = { pick: int(p.draft.pick, 0, 500, 0), round: int(p.draft.round, 0, 60, 0), undrafted: p.draft.undrafted === true };
      if (Array.isArray(p.history)) {
        player.history = p.history.slice(0, 30).filter(function (h) { return h && (domIds.indexOf(h.team) >= 0 || (C.events.LEAGUES.indexOf(h.league) >= 0 && (h.how === 'abroad' || h.how === 'trade'))); }).map(function (h) {
          if (C.events.LEAGUES.indexOf(h.league) >= 0) {
            var x = { league: h.league, season: int(h.season, 1, 999, 1), how: h.how === 'trade' ? 'trade' : 'abroad' };
            if (idsOf(h.league).indexOf(h.team) >= 0) x.team = h.team;
            return x;
          }
          return { team: h.team, season: int(h.season, 1, 999, 1), how: ['draft', 'fa', 'trade', 'return'].indexOf(h.how) >= 0 ? h.how : 'draft' };
        });
      }
      return player;
    }

    function restoreRow(r, role) {
      if (!r || typeof r !== 'object') return null;
      var row = {
        season: int(r.season, 1, 999, null), age: int(r.age, 14, 60, null), ovr: int(r.ovr, 0, 99, 0), role: role,
        team: domIds.indexOf(r.team) >= 0 ? r.team : null, stats: {},
        bat: C.records.batBlock(r.bat), pit: C.records.pitBlock(r.pit), pitches: C.records.pitchBlock(r.pitches, T.pitches.list.map(function (x) { return x.id; })),
        post: { bat: C.records.batBlock(r.post && r.post.bat), pit: C.records.pitBlock(r.post && r.post.pit), pitches: C.records.pitchBlock(r.post && r.post.pitches, T.pitches.list.map(function (x) { return x.id; })) },
        parts: (Array.isArray(r.parts) ? r.parts.slice(0, 6) : []).filter(function (pt) { return pt && (domIds.indexOf(pt.team) >= 0 || leagueOfTeam(pt.team)); })
          .map(function (pt) { return { team: pt.team, bat: C.records.batBlock(pt.bat), pit: C.records.pitBlock(pt.pit) }; })
      };
      if (row.season == null || row.age == null) return null;
      C.records.sides(role).forEach(function (side) { C.records.STAT_KEYS[side].forEach(function (k) { row.stats[k] = int(r.stats && r.stats[k], 0, T.statCap.soft&&T.statCap.soft[k]?Number.MAX_SAFE_INTEGER:200, 0); }); });
      ['bat', 'pit'].forEach(function (b) { ['wrcPlus', 'war', 'eraPlus', 'fip'].forEach(function (k) { if (has(r[b], k) && typeof r[b][k] === 'number' && Number.isFinite(r[b][k]) && Math.abs(r[b][k]) < 1e4) row[b][k] = r[b][k]; }); });
      if (C.create.roleIds(T).indexOf(r.prole) >= 0) row.prole = r.prole;
      if (C.create.positionIds(T).indexOf(r.position) >= 0) row.position = r.position;
      if (typeof r.award === 'string') row.award = cleanName(r.award);
      if (typeof r.rank === 'number') row.rank = int(r.rank, 1, C.events.LEAGUES.indexOf(r.league) >= 0 && LGS[r.league] ? LGS[r.league].ids.length : domIds.length, null);
      if (r.champ === true) row.champ = true;
      if (typeof r.salary === 'number') { row.salary = int(r.salary, T.salary.min, SMAX, T.salary.min); row.contract = C.salary.KINDS.indexOf(r.contract) >= 0 ? r.contract : 'yearly'; }
      if (C.events.LEAGUES.indexOf(r.league) >= 0) { row.league = r.league; row.team = idsOf(r.league).indexOf(r.team) >= 0 ? r.team : null; }
      // 수상 일지: 저장된 타이틀 id만 남긴다. 타이틀 칸이 없던 예전 저장은 남은 기록으로 한 번 판정(추정, 시즌마다 같은 결과)
      var tids = C.records.titleIds();
      if (Array.isArray(r.titles)) {
        row.titles = r.titles.filter(function (id, i, a) { return typeof id === 'string' && tids.indexOf(id) >= 0 && a.indexOf(id) === i; });
        if (r.titlesEst === true) row.titlesEst = true;
      } else {
        var lg = row.league || 'kbo';
        row.titles = C.records.judgeTitles(row, { rng: C.rng.createRng('titles:' + row.season + ':' + row.age), tuning: T.titles, league: lg, games: lg === 'kbo' ? T.league.games : (T.abroad.leagues[lg] ? T.abroad.leagues[lg].games : T.league.games), env: null });
        if (row.titles.length) row.titlesEst = true;
      }
      return row;
    }

    function restoreHs(h, stage) {
      var o = { grade: 1, queue: [], idx: 0, pending: null, lines: [], boost: 0 };
      if (!h || typeof h !== 'object') return o;
      o.grade = int(h.grade, 1, T.hs.grades + 1, 1);
      o.queue = (Array.isArray(h.queue) ? h.queue : []).filter(function (id) { var e = typeof id === 'string' && eventById(id); return e && e.phases.indexOf('hs') >= 0; }).slice(0, 6);
      o.idx = int(h.idx, 0, o.queue.length, 0);
      o.boost = int(h.boost, -10, 10, 0);
      if (h.pending && typeof h.pending.id === 'string' && o.queue.indexOf(h.pending.id) >= 0 && stage === 'hs') o.pending = { id: h.pending.id, phase: 'hs' };
      if (Array.isArray(h.eventSeen)) o.eventSeen = cleanEventSeen(h.eventSeen);
      eventMemory(o, o.queue.slice(0, o.idx - (o.pending ? 1 : 0)));
      if (o.pending && seen(o).indexOf(o.pending.id) >= 0) o.pending = null;
      o.lines = (Array.isArray(h.lines) ? h.lines : []).slice(0, T.hs.grades).map(function (l) {
        var x = { grade: int(l && l.grade, 1, T.hs.grades, 1), age: int(l && l.age, 14, 30, 16), ovr: int(l && l.ovr, 0, 99, 0), perf: fnum(l && l.perf, 0, 1, 0.3) };
        if (l && l.bat) x.bat = { g: int(l.bat.g, 0, 200, 0), pa: int(l.bat.pa, 0, 2000, 0), ab: int(l.bat.ab, 0, 2000, 0), h: int(l.bat.h, 0, 2000, 0), hr: int(l.bat.hr, 0, 500, 0), bb: int(l.bat.bb, 0, 2000, 0), so: int(l.bat.so, 0, 2000, 0), avg: fnum(l.bat.avg, 0, 1, 0) };
        if (l && l.pit) x.pit = { g: int(l.pit.g, 0, 200, 0), outs: int(l.pit.outs, 0, 3000, 0), era: fnum(l.pit.era, 0, 99, 0), er: int(l.pit.er, 0, 2000, 0), so: int(l.pit.so, 0, 2000, 0), bb: int(l.pit.bb, 0, 2000, 0) };
        return x;
      });
      return o;
    }

    function restore(v) {
      var stage = STAGES.indexOf(v.stage) >= 0 ? v.stage : null;
      if (!stage) return null;
      use('kbo');
      var player = restorePlayer(v.player, stage);
      if (!player) return null;
      var st = C.events.initialStatus(T), vs = v.status || {};
      C.events.STATUS_KEYS.forEach(function (k) { st[k] = int(vs[k], T.events.status.min, T.events.status.max, st[k]); });
      st.chanceMod = int(vs.chanceMod, T.events.chanceMod.min, T.events.chanceMod.max, 0);
      st.suspend = int(vs.suspend, 0, 200, 0);
      st.injCount = int(vs.injCount, 0, 50, 0);
      st.injury = vs.injury && typeof vs.injury === 'object' ? { games: int(vs.injury.games, 0, 200, 0), drop: int(vs.injury.drop, 0, 50, 0) } : null;
      var rs = v.rng && typeof v.rng.s === 'number' && Number.isFinite(v.rng.s) ? { s: v.rng.s >>> 0 } : null;
      if (!rs) return null;
      var records = (Array.isArray(v.records) ? v.records : []).slice(-T.records.maxSeasons).map(function (r) { return restoreRow(r, player.role); }).filter(Boolean);
      var retired = {};
      if (v.retired && typeof v.retired === 'object') domIds.forEach(function (t) {
        if (Array.isArray(v.retired[t])) retired[t] = v.retired[t].map(function (n) { return C.create.cleanNumber(n, T); }).filter(function (n) { return n != null; }).slice(0, 20);
      });
      var state = {
        v: 2, stage: stage, rng: rs, player: player, status: st, records: records, seasonNo: int(v.seasonNo, 1, 999, 1), season: null, notice: null,
        hs: restoreHs(v.hs, stage), draft: null, retired: retired,
        cid: typeof v.cid === 'string' && /^[a-z0-9-]{1,32}$/.test(v.cid) ? v.cid : 'old-' + (rs.s >>> 0).toString(36), saved: v.saved === true
      };
      if (v.quickMode === true) state.quickMode = true;
      if (P) {
        state.perks=P.clean(v.perks);
        state.skillChoice=P.cleanChoice(v.skillChoice,catalog);
        var lost=(Array.isArray(v.player && v.player.skills)?v.player.skills:[]).filter(function(id){
          return typeof id==='string'&&/^sk[0-9]{2,6}$/.test(id)&&!P.find(catalog,id);
        })[0] || v.obsoleteSkill;
        if(typeof lost==='string'&&/^sk[0-9]{2,6}$/.test(lost)&&!P.find(catalog,lost)) state.obsoleteSkill=lost;
        if(TR&&typeof TR.uniquePool==='function'){
          var priorNative=typeof v.nativeUnique==='string'&&TR.uniqueNames().indexOf(v.nativeUnique)!==-1?v.nativeUnique:null;
          if(priorNative&&(v.nativeUniqueChosen===true||stage!=='pro')){
            state.nativeUnique=priorNative;
            if(v.nativeUniqueChosen===true)state.nativeUniqueChosen=true;
          }
          var hadLegacy=(player.skills||[]).some(function(id){var item=P.find(catalog,id);return !!(item&&item.unique);});
          var pending=Array.isArray(v.nativeChoice)?v.nativeChoice.slice(0,3):[];
          if(stage==='pro'&&!nativeUnique(state)&&(pending.length||priorNative||state.skillChoice||hadLegacy||state.obsoleteSkill)){
            var keepNames=pending.concat(priorNative?[priorNative]:[]);
            var migrated=drawNativeChoices(player,keepNames,rngOf(state).fork('unique-choice:'+state.seasonNo));
            if(migrated.length)state.nativeChoice=migrated;
          }
          state.skillChoice=null;
        }else if(stage==='pro'&&TR) {
          var champ=records.some(function(r){return r.champ===true;});
          var curOvr=C.create.overall(player,T);
          state.skillChoice=P.offer(state,catalog,C.skills,T,{ovr:curOvr,peak:player.ovrPeak,everChamp:champ,traitsOn:true},rngOf(state).fork('unique:'+state.seasonNo));
        }
      }
      if (v.draft && typeof v.draft === 'object' && domIds.indexOf(v.draft.team) >= 0) {
        state.draft = { pick: int(v.draft.pick, 0, 500, 0), round: int(v.draft.round, 0, 60, 0), team: v.draft.team, undrafted: v.draft.undrafted === true, score: fnum(v.draft.score, -999, 999, 0) };
        state.draft.needNumber = retiredNumbers(state, state.draft.team).indexOf(player.number) >= 0;
      }
      if (v.notice && typeof v.notice.skill === 'string' && catalog.some(function (c) { return c.id === v.notice.skill; })) {
        state.notice = { skill: v.notice.skill, season: int(v.notice.season, 1, 999, 1) };
      }
      if (stage === 'hs' && !state.hs.queue.length) { var r0 = rngOf(state); startGrade(state, r0); keep(state, r0); }
      // 예전 저장: 해외 구단과 계약하기 전(제안만 받은 상태)에 해외 소속으로 적혀 있으면 국내 소속으로 되돌린다. 참가 리그는 계약을 고를 때 정해진다.
      if (stage === 'pro' && player.abroad && full(player.abroad.league) && !player.abroad.team) { delete player.abroad; use('kbo'); }
      if (stage === 'pro') { sync(state); state.season = restoreSeason(v.season, state); }
      if (stage === 'pro') state.offer = restoreOffer(v.offer, state);
      var box=stage==='hs'?state.hs:state.season;
      if(box&&seen(box).some(positionEvent)&&!Number.isInteger(player.lastPositionAge))player.lastPositionAge=player.age;
      if(!player.outboundDecision){
        if(state.offer?.kind==='abroad')player.outboundDecision=state.offer.league;
        else if(player.moving&&C.events.LEAGUES.indexOf(player.moving.to)>=0)player.outboundDecision=player.moving.to;
        else if(player.abroad)player.outboundDecision=player.abroad.league;
        else if(box&&seen(box).some(exitEvent))player.outboundDecision='stay';
      }
      // 예전 저장(12-17 이전): 해외 도전 뒤 제안 없이 국내에 남아 FA를 건너뛴 선수 → 이듬해부터 매년 FA 자격으로 되돌린다.
      //  해외에 간 적 없고, 진출을 정했고(us·jp), 그 뒤 FA 계약을 맺지 않았으며, 해외 진출 이벤트가 뜰 만큼 국내 시즌을 치른 경우.
      if (stage === 'pro' && !player.faFree && !player.abroad && (player.outboundDecision === 'us' || player.outboundDecision === 'jp') && !player.moving &&
          !(player.history || []).some(function (h) { return h && h.how === 'abroad'; }) && !(player.contract && player.contract.kind === 'fa') &&
          records.filter(function (r) { return !r.league; }).length >= T.fa.first && !(state.offer && state.offer.kind === 'abroad')) player.faFree = true;
      if (state.quickMode === true && box && box.pending && !has(titleCards, box.pending.id) && !quickDeal(box.pending.id)) box.pending = null;
      if(box&&box.pending&&((positionEvent(box.pending.id)&&!positionAllowed(state))||
          (exitEvent(box.pending.id)&&!exitAllowed(state))))box.pending=null;
      sync(state);
      return state;
    }

    // 저장된 협상 제안: 금액은 믿지 않고 범위를 확인한다. FA 제안은 기간·금액 세 개, 매년 제안은 제시액 ≤ 요구액.
    function restoreOffer(o, state) {
      if (!o || typeof o !== 'object' || !state.season || !seasonFresh(state.season)) return null;
      var M = T.salary;
      if ((o.kind === 'abroad' || o.kind === 'market') && Array.isArray(o.options)) {   // v10 해외 구단 제안 / 해외 계약 만료 뒤 한·미·일 제안
        var ids = o.kind === 'abroad' ? C.salary.ABROAD_IDS : C.salary.MARKET2_IDS, taken = {};
        if (o.kind === 'abroad' && !full(o.league)) return null;
        var ls = o.options.slice(0, ids.length).map(function (x, i) {
          if (!x || x.id !== ids[i]) return null;
          var lg = x.lg === 'kbo' ? 'kbo' : (full(x.lg) ? x.lg : null);
          if (!lg || (o.kind === 'abroad' && lg !== o.league)) return null;
          var pool = lg === 'kbo' ? domIds : idsOf(lg);
          if (pool.indexOf(x.team) < 0 || taken[x.team]) return null;
          taken[x.team] = 1;
          var y = int(x.years, 1, lg === 'kbo' ? 6 : AMAX_YEARS, null), per = int(x.perYear, M.min, SMAX, null);
          if (!y || !per) return null;
          var sg = int(x.sign, 0, per * y, 0), ic = int(x.inc, 0, per * y, 0);   // 계약금·인센티브(없던 예전 저장은 0)
          return { id: x.id, lg: lg, team: x.team, years: y, perYear: per, sign: sg, inc: ic, total: per * y + sg + ic, optOut: lg !== 'kbo' && x.optOut === true, home: lg === 'kbo' && x.home === true };
        });
        if (ls.indexOf(null) >= 0 || (o.kind === 'market' && !ls.length)) return null;
        return o.kind === 'abroad' ? { kind: 'abroad', league: o.league, rookie: o.rookie === true, options: ls } : { kind: 'market', options: ls };
      }
      if (o.kind === 'fa' && Array.isArray(o.options) && o.options[0] && o.options[0].id === 'o1') {   // v10 FA 시장 제안
        var home = state.player.teamId, seen = {};
        var mk = o.options.slice(0, 4).map(function (x, i) {
          if (!x || x.id !== C.salary.MARKET_IDS[i] || domIds.indexOf(x.team) < 0 || seen[x.team]) return null;
          seen[x.team] = 1;
          var y = int(x.years, 1, 6, null), per = int(x.perYear, 10000, M.max, null);
          if (!y || !per || per % 10000) return null;
          var sg = int(x.sign, 0, per * y, 0), ic = int(x.inc, 0, per * y, 0);
          return { id: x.id, team: x.team, years: y, perYear: per, sign: sg, inc: ic, total: per * y + sg + ic, tag: C.salary.FA_TAGS.indexOf(x.tag) >= 0 ? x.tag : 'fair', home: x.team === home };
        });
        if (mk.length < 3 || mk.indexOf(null) >= 0 || mk[0].team !== home) return null;
        return { kind: 'fa', team: home, moved: o.moved === true, ret: o.ret === true, options: mk };
      }
      if (o.kind === 'fa' && Array.isArray(o.options)) {
        var opts = o.options.slice(0, 3).map(function (x, i) {
          if (!x || x.id !== C.salary.FA_IDS[i]) return null;
          var y = int(x.years, 1, 6, null), per = int(x.perYear, M.min, M.max, null);
          if (!y || !per) return null;
          var sg = int(x.sign, 0, per * y, 0), ic = int(x.inc, 0, per * y, 0);
          return { id: x.id, years: y, perYear: per, sign: sg, inc: ic, total: per * y + sg + ic };
        });
        if (opts.length !== 3 || opts.indexOf(null) >= 0) return null;
        return { kind: 'fa', team: state.player.teamId, moved: o.moved === true, options: opts };
      }
      if (o.kind === 'yearly') {
        var club = int(o.club, M.min, M.max, null), ask = int(o.ask, M.min, M.max, null), prev = int(o.prev, M.min, M.max, null);
        if (club == null || ask == null || prev == null || ask < club) return null;
        return { kind: 'yearly', club: club, ask: ask, prev: prev, arb: o.arb === true && domCount(state) >= M.arbitration.minService };
      }
      return null;
    }

    // 시즌 중간 상태 복원. 의심스러우면 그 시즌을 처음부터 다시 한다.
    function restoreSeason(s, state) {
      var fresh = function () { var rng = rngOf(state); var x = newSeason(state, rng); keep(state, rng); return x; };
      var pa = state.player.abroad;
      if (pa && !full(pa.league)) {
        if (!s || s.abroad !== state.player.abroad.league || int(s.seed, 1, 2147483646, null) == null) return fresh();
        var q = (Array.isArray(s.queue) ? s.queue : []).filter(function (id) { var e = typeof id === 'string' && eventById(id); return e && e.phases.indexOf('abroad') >= 0; }).slice(0, 6);
        var ab = { no: state.seasonNo, seed: s.seed, abroad: s.abroad, phase: s.phase === 'end' ? 'end' : 'abroad', queue: q, idx: int(s.idx, 0, q.length, 0), pending: null, starts: 0, champ: null, eng: null, roleNote: null, day: 0, results: [] };
        if (s.pending && typeof s.pending.id === 'string') {
          var ae = eventById(s.pending.id);
          if (ae && s.pending.practice === true && ae.kind === 'play' && ae.phases.indexOf('regular') >= 0) ab.pending = { id: ae.id, phase: 'abroad', practice: true };
          else if (q.indexOf(s.pending.id) >= 0) ab.pending = { id: s.pending.id, phase: 'abroad' };
        }
        if (Array.isArray(s.eventSeen)) ab.eventSeen = cleanEventSeen(s.eventSeen);
        eventMemory(ab, q.slice(0, ab.idx - (ab.pending && !ab.pending.practice ? 1 : 0)));
        if (ab.pending && seen(ab).indexOf(ab.pending.id) >= 0) ab.pending = null;
        state.season = ab;
        return ab;
      }
      var lgNow = fullAbroad(state.player) ? pa.league : null;
      // 예전 저장: 해외 제안만 받고(계약 전) 국내 시즌을 치렀는데 시즌에 해외 표시가 남은 경우 → 국내 시즌으로 이어 간다
      if (s && typeof s === 'object' && s.full && !lgNow) { s = Object.assign({}, s); delete s.abroad; delete s.full; }
      if (s && (s.abroad || null) !== lgNow) return fresh();
      if (!s || typeof s !== 'object' || int(s.seed, 1, 2147483646, null) == null) return fresh();
      var total = schedule({ season: { seed: s.seed } }).length;
      var day = int(s.day, 0, total, null), phase = s.phase;
      if (day == null || ['regular', 'post', 'end'].indexOf(phase) < 0) return fresh();
      var results = Array.isArray(s.results) ? s.results : [];
      var okRes = results.every(function (r) {
        return Array.isArray(r) && r.length === 4 && int(r[0], 0, teamIds.length - 1, -1) >= 0 && int(r[1], 0, teamIds.length - 1, -1) >= 0 &&
          int(r[2], 0, 99, -1) >= 0 && int(r[3], 0, 99, -1) >= 0;
      });
      if (!okRes || results.length > GAMES * teamIds.length) return fresh();
      if (phase !== 'regular' && day !== total) return fresh();
      var ended = phase === 'end';
      var evPos = (Array.isArray(s.evPos) ? s.evPos : []).filter(function (x) { return typeof x === 'number' && x >= 0 && x < 1; }).slice(0, 20);
      var pPhase = s.pending && C.events.PHASES.indexOf(s.pending.phase) >= 0 && s.pending.phase !== 'hs' && (s.pending.phase !== 'abroad' || lgNow) ? s.pending.phase : null;
      var regLike = pPhase === 'regular' || pPhase === 'abroad';
      var pe = pPhase && typeof s.pending.id === 'string' && eventById(s.pending.id);
      var practice = pe && pe.kind === 'play' && s.pending.practice === true && pPhase === 'regular';
      var pend = pe && (regLike === (phase === 'regular') || (phase === 'end' && practice)) ? { id: pe.id, phase: pPhase } : null;
      if (pend && practice) pend.practice = true;
      if (pend && !regLike && C.league.EXTRA_STAGES.indexOf(s.pending.stage) >= 0 && C.league.eventStage(s.pending.stage) === pPhase) pend.stage = s.pending.stage;
      var note = s.roleNote && typeof s.roleNote === 'object' && C.create.roleIds(T).indexOf(s.roleNote.pref) >= 0 && C.create.roleIds(T).indexOf(s.roleNote.got) >= 0 ? { pref: s.roleNote.pref, got: s.roleNote.got } : null;
      var out = {
        no: state.seasonNo, seed: s.seed, day: day, phase: ended ? 'end' : 'regular',
        results: results.map(function (r) { return [r[0], r[1], r[2], r[3]]; }),
        evPos: evPos, evIdx: int(s.evIdx, 0, evPos.length, 0), pending: pend,
        teamGames: int(s.teamGames, 0, GAMES, 0), starts: int(s.starts, 0, GAMES, 0), rest: int(s.rest, 0, 10, 0),
        ps: null, psLog: [], psStage: null, psEv: [], psEvIdx: 0, psMyGames: 0,
        champ: ended && teamIds.indexOf(s.champ) >= 0 ? s.champ : null, eng: null, roleNote: note
      };
      if (lgNow) { out.abroad = lgNow; out.full = true; }
      if (state.quickMode === true && s.quickBase && typeof s.quickBase === 'object') {
        out.quickBase = {};
        Object.keys(state.player.stats).forEach(function (k) {
          out.quickBase[k] = int(s.quickBase[k], 1, Number.MAX_SAFE_INTEGER, state.player.stats[k]);
        });
      }
      out.eventSeen = cleanEventSeen(s.eventSeen);
      eventMemory(out);
      if (out.pending && seen(out).indexOf(out.pending.id) >= 0) out.pending = null;
      state.season = out;
      if (phase === 'post') {
        // 정규시즌 순위로 대진을 다시 만들고 저장된 점수만 차례로 넣는다
        out.phase = 'post'; out.ps = buildPs(state);
        var log = Array.isArray(s.psLog) ? s.psLog.slice(0, 80) : [];
        for (var i = 0; i < log.length && C.league.postseasonNext(out.ps); i++) {
          var r = log[i];
          if (!Array.isArray(r) || int(r[0], 0, 99, -1) < 0 || int(r[1], 0, 99, -1) < 0) break;
          recordPs(out, { hs: r[0], as: r[1] });
        }
        out.psStage = C.league.PS_STAGES.concat(C.league.EXTRA_STAGES).indexOf(s.psStage) >= 0 ? s.psStage : null;
        out.psEv = (Array.isArray(s.psEv) ? s.psEv : []).filter(function (x) { return typeof x === 'number' && x >= 0 && x < 1; }).slice(0, 7);
        out.psEvIdx = int(s.psEvIdx, 0, out.psEv.length, 0);
        out.psMyGames = int(s.psMyGames, 0, 40, 0);
        if (typeof s.titleRoll === 'number') out.titleRoll = int(s.titleRoll, 0, 80, 0);
        if (!C.league.postseasonNext(out.ps)) { out.champ = out.ps.champ; out.phase = 'end'; out.pending = null; }
      }
      A.newSeason();
      if (out.pending && has(titleCards, out.pending.id)) {
        var next = out.ps && C.league.postseasonNext(out.ps);
        if (!next || quickTitleId(state) !== out.pending.id || out.pending.phase !== 'KS' ||
            (out.pending.stage || 'KS') !== next.k) out.pending = null;
      }
      A.restoreSeason(s.eng);
      out.eng = A.seasonState();
      return out;
    }

    // 바깥에서 부를 때는 먼저 그 선수가 뛰는 리그(국내·미국·일본)로 맞춘다
    function W(f) { return function (state) { if (state && state.player) sync(state); return f.apply(null, arguments); }; }
    return {
      newCareer: newCareer, chooseType: chooseType, rerollStats: rerollStats, step: W(function (state, maxDays) { return step(state, maxDays, false); }), quickSeason: W(quickSeason), resolvePending: W(resolvePending), liveMoment: W(liveMoment),
      runDraft: W(runDraft), enterPro: W(enterPro), retiredNumbers: W(retiredNumbers), assignRole: W(assignRole),
      finishSeason: W(finishSeason), negotiate: W(negotiate), standings: W(rankTable), psOpponent: W(psOpponent), eventFixture: W(eventFixture), cleanRows: function (list, role) { return (Array.isArray(list) ? list : []).slice(-T.records.maxSeasons).map(function (r) { return restoreRow(r, ['B', 'P', 'TW'].indexOf(role) >= 0 ? role : 'B'); }).filter(Boolean); }, save: W(save), load: load, restore: restore,
      canRetire: W(canRetire), retire: W(retire), legacy: W(legacy),
      // v10 해외 리그·계약·복귀·트레이드 요청·슈퍼 유망주 해외 시작
      allTeams: allTeams, myTeam: W(myTeam), leagueOf: leagueOf, leagueOfTeam: leagueOfTeam, hasLeague: full,
      returnPreview: W(returnPreview), returnHome: W(returnHome), tradePreview: W(tradePreview), tradeRequest: W(tradeRequest),
      abroadStartOk: abroadStartOk, startAbroad: W(startAbroad),
      eventById: eventById, eventOf: W(eventOf), isStarter: W(isStarter), facts: W(facts), ovr: ovr, cleanName: cleanName, schedule: W(schedule), nativeUnique:nativeUnique, nativeChoices:nativeChoices, pickNative:W(pickNative), traitInfo: W(traitInfo), pickTrait: W(pickTrait)
    };
  }

  return { create: create, NAME_MAX: NAME_MAX, STAGES: STAGES };
});;
/* 선수 키우기 그림 (가명판) — 저장소 안에서 코드로 그리는 도트·SVG만 쓴다(외부 이미지 없음).
   portrait(doc, look, tuning, opts) : 16×16 도트 프로필(피부·머리 모양·머리색·수염·눈) → svg 요소
   opts: { size, color(유니폼 색), number, mood: 'happy'|'sad'|undefined }
   scene(doc, kind, look, tuning, opts) : 상황 그림(64×32 SVG). 배경·소품 + 가운데 도트 선수(표정). kind는 SCENES 키.
   SVG를 못 만드는 환경(간이 DOM)에서는 span 하나를 돌려준다. 글자는 textContent로만 넣는다. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerUI = root.CareerUI || {}; root.CareerUI.art = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  function hex(v, d) { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d; }
  function shade(c, k) {
    var n = parseInt(c.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    var f = function (x) { return Math.max(0, Math.min(255, Math.round(x * k))); };
    return '#' + ((1 << 24) + (f(r) << 16) + (f(g) << 8) + f(b)).toString(16).slice(1);
  }

  // 픽셀 목록 [x, y, 색 키]
  function pixels(look, tuning, mood) {
    var L = tuning.look, px = [], put = function (x, y, c) { px.push([x, y, c]); };
    var rect = function (x0, y0, x1, y1, c) { for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) put(x, y, c); };
    // 유니폼·목·얼굴·귀
    rect(2, 14, 13, 15, 'shirt'); rect(6, 14, 9, 14, 'collar');
    rect(6, 13, 9, 13, 'skinD');
    rect(4, 4, 11, 12, 'skin'); rect(5, 12, 10, 12, 'skin');
    put(3, 7, 'skin'); put(3, 8, 'skinD'); put(12, 7, 'skin'); put(12, 8, 'skinD');
    var hair = (L.hair[look.hair] || L.hair[0]).id, beard = (L.beard[look.beard] || L.beard[0]).id, eyes = (L.eyes[look.eyes] || L.eyes[0]).id;
    if (hair === 'short') { rect(4, 2, 11, 3, 'hair'); put(4, 4, 'hair'); put(11, 4, 'hair'); rect(5, 1, 10, 1, 'hair'); }
    else if (hair === 'buzz') { rect(4, 3, 11, 3, 'hairL'); rect(5, 2, 10, 2, 'hairL'); }
    else if (hair === 'side') { rect(4, 2, 11, 3, 'hair'); rect(4, 4, 7, 4, 'hair'); rect(5, 1, 10, 1, 'hair'); put(11, 4, 'hair'); }
    else if (hair === 'long') { rect(4, 2, 11, 3, 'hair'); rect(5, 1, 10, 1, 'hair'); rect(3, 3, 3, 10, 'hair'); rect(12, 3, 12, 10, 'hair'); put(4, 4, 'hair'); put(11, 4, 'hair'); }
    // 눈썹·눈·입
    rect(5, 6, 6, 6, 'hair'); rect(9, 6, 10, 6, 'hair');
    if (eyes === 'dot') { put(6, 7, 'eye'); put(9, 7, 'eye'); }
    else if (eyes === 'line') { rect(5, 7, 6, 7, 'eye'); rect(9, 7, 10, 7, 'eye'); }
    else { rect(5, 7, 6, 8, 'eye'); rect(9, 7, 10, 8, 'eye'); put(5, 7, 'white'); put(9, 7, 'white'); }
    put(7, 9, 'skinD');
    rect(7, 10, 8, 10, 'mouth');
    if (mood === 'happy') { rect(6, 10, 9, 10, 'mouth'); put(5, 9, 'mouth'); put(10, 9, 'mouth'); }
    else if (mood === 'sad') { put(6, 11, 'mouth'); put(9, 11, 'mouth'); }
    if (beard === 'stubble') { [[5, 11], [7, 11], [9, 11], [6, 12], [8, 12], [10, 11], [4, 10], [11, 10]].forEach(function (p) { put(p[0], p[1], 'hairL'); }); }
    else if (beard === 'mustache') rect(6, 9, 9, 9, 'hair');
    else if (beard === 'goatee') { rect(7, 11, 8, 12, 'hair'); rect(6, 9, 9, 9, 'hair'); }
    else if (beard === 'full') { rect(4, 9, 11, 12, 'hair'); rect(7, 10, 8, 10, 'mouth'); put(7, 9, 'hair'); put(8, 9, 'hair'); }
    return px;
  }

  function palette(look, tuning, color) {
    var L = tuning.look, skin = hex(L.skin[look.skin], '#e0b48c'), hair = hex(L.hairColor[look.hairColor], '#222222'), shirt = hex(color, '#2f7df6');
    return { skin: skin, skinD: shade(skin, 0.82), hair: hair, hairL: shade(hair, 1.35), eye: '#111111', white: '#ffffff', mouth: shade(skin, 0.62), shirt: shirt, collar: shade(shirt, 0.7) };
  }

  function portrait(doc, look, tuning, opts) {
    opts = opts || {};
    var size = opts.size || 96, pal = palette(look || {}, tuning, opts.color);
    if (typeof doc.createElementNS !== 'function') {
      var s = doc.createElement('span'); s.className = 'portrait'; s.setAttribute('data-art', 'portrait'); return s;
    }
    var svg = doc.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', String(size)); svg.setAttribute('height', String(size));
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('class', 'portrait');
    svg.setAttribute('data-art', 'portrait');
    var bg = doc.createElementNS(NS, 'rect');
    bg.setAttribute('width', '16'); bg.setAttribute('height', '16'); bg.setAttribute('rx', '2'); bg.setAttribute('fill', '#0b2a2e');
    svg.appendChild(bg);
    pixels(look || {}, tuning, opts.mood).forEach(function (p) {
      var r = doc.createElementNS(NS, 'rect');
      r.setAttribute('x', String(p[0])); r.setAttribute('y', String(p[1])); r.setAttribute('width', '1'); r.setAttribute('height', '1');
      r.setAttribute('fill', pal[p[2]]);
      svg.appendChild(r);
    });
    if (opts.number != null) {
      var t = doc.createElementNS(NS, 'text');
      t.setAttribute('x', '8'); t.setAttribute('y', '15.6'); t.setAttribute('text-anchor', 'middle'); t.setAttribute('font-size', '2.4');
      t.setAttribute('fill', '#ffffff'); t.setAttribute('font-weight', '700');
      t.textContent = String(opts.number);
      svg.appendChild(t);
    }
    return svg;
  }

  // ---- 상황 그림 ----
  // 각 장면: 배경 두 색(위·아래) + 소품 도형 목록 [모양, ...값]. 좌표는 64×32 기준. 선수 도트는 가운데(24~39, 16~31).
  var R = function (x, y, w, h, c) { return ['rect', x, y, w, h, c]; };
  var Ci = function (x, y, r, c) { return ['circle', x, y, r, c]; };
  function confetti(n, seed, cols) {
    var out = [], v = seed;
    for (var i = 0; i < n; i++) { v = (v * 9301 + 49297) % 233280; var x = v % 64; v = (v * 9301 + 49297) % 233280; var y = v % 14; out.push(R(x, y, 1, 1, cols[i % cols.length])); }
    return out;
  }
  function rain(n) { var out = []; for (var i = 0; i < n; i++) out.push(R((i * 7) % 64, (i * 5) % 18, 0.4, 3, '#9ec9ff')); return out; }
  function trophy(x, y) { return [R(x, y, 6, 4, '#ffd23f'), R(x + 2, y + 4, 2, 3, '#e0a800'), R(x + 1, y + 7, 4, 1, '#8a5a00'), R(x - 1, y + 1, 1, 2, '#ffd23f'), R(x + 6, y + 1, 1, 2, '#ffd23f')]; }
  function stands(c) { var out = []; for (var i = 0; i < 16; i++) out.push(R(i * 4, 10 + (i % 2), 3, 2, c)); return out; }
  var SCENES = {
    champ: { sky: ['#2b1d00', '#6b4b00'], ground: '#2f7d3a', props: function () { return stands('#c79a2a').concat(confetti(40, 7, ['#ffd23f', '#ff4d4d', '#4da3ff', '#3ddc84', '#ffffff']), trophy(46, 15), trophy(12, 15)); } },
    top: { sky: ['#071a3a', '#1b3f7a'], ground: '#2f7d3a', props: function () { return stands('#7fa3d6').concat([Ci(10, 6, 3, '#ffd23f'), Ci(54, 5, 3, '#ff6b6b'), Ci(32, 3, 2, '#7fe0ff')], confetti(20, 3, ['#ffd23f', '#ffffff'])); } },
    fall: { sky: ['#3a1a05', '#8a3d10'], ground: '#3d7a35', props: function () { return stands('#d68a3a').concat([R(4, 2, 1, 8, '#cccccc'), R(2, 1, 5, 2, '#fff6c0'), R(59, 2, 1, 8, '#cccccc'), R(57, 1, 5, 2, '#fff6c0')], confetti(8, 5, ['#ffb347'])); } },
    mid: { sky: ['#1d2a3a', '#4a5a6a'], ground: '#3a6e36', props: function () { return stands('#55697a').concat([Ci(52, 6, 4, '#c9d3dc'), Ci(56, 6, 3, '#c9d3dc')]); } },
    low: { sky: ['#20262c', '#3a4148'], ground: '#355f33', props: function () { return stands('#3f4a52').concat([Ci(12, 5, 5, '#6b737a'), Ci(18, 5, 4, '#6b737a'), Ci(48, 6, 5, '#6b737a')]); } },
    last: { sky: ['#101418', '#262c33'], ground: '#2c4f2b', props: function () { return stands('#2e3740').concat([Ci(14, 4, 6, '#4a5158'), Ci(46, 4, 6, '#4a5158')], rain(40)); } },
    // ---- 이벤트 장면 ----
    train: { sky: ['#3a2f28', '#5a4a3a'], ground: '#6b5440', props: function () { return [R(2, 18, 16, 1, '#a0a0a0'), R(1, 16, 2, 5, '#333333'), R(17, 16, 2, 5, '#333333'), R(46, 10, 14, 1, '#7a6a5a'), R(47, 11, 1, 10, '#7a6a5a'), R(58, 11, 1, 10, '#7a6a5a'), R(49, 13, 2, 3, '#444444'), R(53, 13, 2, 3, '#444444'), Ci(8, 5, 3, '#f2f2f2'), R(8, 3, 0.5, 2.5, '#222222'), R(8, 5, 2, 0.5, '#222222'), R(41, 17, 1, 2, '#9ec9ff'), R(22, 18, 1, 2, '#9ec9ff')]; } },
    rest: { sky: ['#0b1030', '#1a2250'], ground: '#3b2f4a', props: function () { return confetti(14, 3, ['#fff6c0']).concat([Ci(52, 5, 3, '#fff6c0'), Ci(53.5, 4, 2.4, '#0b1030'), R(42, 21, 20, 6, '#c9d3dc'), R(42, 19, 6, 3, '#ffffff'), R(42, 27, 1, 4, '#5a4a3a'), R(61, 27, 1, 4, '#5a4a3a'), R(6, 6, 3, 1, '#9fd0d5'), R(8, 7, 1, 1, '#9fd0d5'), R(6, 8, 3, 1, '#9fd0d5'), R(12, 3, 2, 1, '#9fd0d5'), R(13, 4, 1, 1, '#9fd0d5'), R(12, 5, 2, 1, '#9fd0d5')]); } },
    injury: { sky: ['#dfe8ee', '#c4d2db'], ground: '#9aa9b3', props: function () { return [R(6, 4, 7, 2, '#e03131'), R(8.5, 1.5, 2, 7, '#e03131'), R(44, 18, 16, 8, '#ffffff'), R(44, 17, 16, 1, '#e9ecef'), R(46, 26, 1, 5, '#868e96'), R(57, 26, 1, 5, '#868e96'), R(50, 6, 8, 5, '#74c0fc'), R(52, 4, 4, 2, '#e9ecef'), R(4, 22, 8, 4, '#a5d8ff'), R(5, 21, 6, 1, '#d0ebff')]; } },
    fans: { sky: ['#0d1b2a', '#1b3a5a'], ground: '#2f7d3a', props: function () {
      var out = [];
      for (var i = 0; i < 20; i++) out.push(Ci(2 + i * 3.2, 11 + (i % 2), 1.3, ['#ffd23f', '#ff6b6b', '#74c0fc', '#ffffff', '#b197fc'][i % 5]));
      return out.concat([R(4, 2, 14, 5, '#ffffff'), R(5, 3, 12, 3, '#ff6b6b'), R(46, 3, 3, 2, '#ff6b6b'), R(48, 2, 2, 2, '#ff6b6b'), R(45, 2, 2, 2, '#ff6b6b'), R(54, 5, 2, 2, '#ff8787'), R(53, 4, 1, 1, '#ff8787'), R(56, 4, 1, 1, '#ff8787')]);
    } },
    media: { sky: ['#1b1b24', '#2c2c3a'], ground: '#2a2a33', props: function () { return [Ci(8, 6, 3, '#ffffff'), Ci(56, 4, 2, '#ffffff'), Ci(46, 8, 1.5, '#fff6c0'), R(4, 14, 10, 7, '#495057'), R(13, 16, 3, 3, '#343a40'), Ci(9, 17.5, 2, '#212529'), R(8, 21, 2, 10, '#495057'), R(44, 14, 1, 10, '#adb5bd'), R(43, 13, 3, 2, '#212529'), R(50, 15, 1, 9, '#adb5bd'), R(49, 14, 3, 2, '#c92a2a'), R(20, 22, 2, 1, '#adb5bd'), R(19, 21, 2, 2, '#212529')]; } },
    wedding: { sky: ['#ffe3ef', '#ffd0e3'], ground: '#f6f0f3', props: function () { return [R(18, 6, 2, 26, '#ffffff'), R(44, 6, 2, 26, '#ffffff'), R(18, 4, 28, 2, '#ffffff'), Ci(19, 8, 1.6, '#ff8fab'), Ci(45, 8, 1.6, '#ff8fab'), Ci(32, 4, 1.6, '#ff8fab'), Ci(25, 5, 1.2, '#ffc2d1'), Ci(39, 5, 1.2, '#ffc2d1'), R(6, 5, 3, 2, '#ff6b9a'), R(8, 4, 2, 2, '#ff6b9a'), R(5, 4, 2, 2, '#ff6b9a'), R(54, 7, 3, 2, '#ff6b9a'), R(56, 6, 2, 2, '#ff6b9a'), R(53, 6, 2, 2, '#ff6b9a')].concat(confetti(16, 11, ['#ffffff', '#ffc2d1'])); } },
    baby: { sky: ['#e8f6ff', '#d0ecff'], ground: '#f3efe6', props: function () { return [R(44, 18, 16, 8, '#ffe8a3'), R(44, 16, 1, 14, '#c9a86a'), R(59, 16, 1, 14, '#c9a86a'), R(46, 16, 1, 10, '#c9a86a'), R(50, 16, 1, 10, '#c9a86a'), R(54, 16, 1, 10, '#c9a86a'), R(51, 2, 1, 6, '#adb5bd'), R(46, 7, 12, 1, '#adb5bd'), Ci(46, 9, 1.4, '#ffd23f'), Ci(52, 10, 1.4, '#74c0fc'), Ci(58, 9, 1.4, '#ff8fab'), R(6, 20, 3, 6, '#ffffff'), R(6.5, 18, 2, 2, '#ffc078')]; } },
    scandal: { sky: ['#1a1014', '#33161e'], ground: '#2a1d22', props: function () { return [R(4, 6, 12, 20, '#212529'), R(5, 8, 10, 15, '#f1f3f5'), R(9, 10, 2, 7, '#e03131'), R(9, 19, 2, 2, '#e03131'), R(48, 2, 4, 1, '#ffd43b'), R(47, 3, 3, 3, '#ffd43b'), R(49, 6, 4, 1, '#ffd43b'), R(50, 7, 2, 4, '#ffd43b'), R(52, 14, 6, 4, '#495057'), R(55, 12, 6, 4, '#495057')]; } },
    scout: { sky: ['#7fc4ff', '#bfe3ff'], ground: '#4caf50', props: function () { return [Ci(10, 5, 3, '#fff3bf'), R(48, 14, 6, 10, '#343a40'), Ci(51, 12, 2, '#e0b48c'), R(54, 16, 3, 2, '#212529'), R(44, 16, 4, 5, '#ffffff'), R(4, 14, 5, 9, '#495057'), Ci(6.5, 12, 2, '#c69c6d'), R(8, 15, 3, 4, '#ffffff'), R(0, 16, 64, 1, '#ffffff')]; } },
    position: { sky: ['#8ccfff', '#c5e8ff'], ground: '#4caf50', props: function () { return [R(6, 24, 3, 3, '#ffffff'), R(55, 24, 3, 3, '#ffffff'), R(30, 17, 4, 2, '#ffffff'), R(8, 18, 48, 1, '#d9a066'), Ci(50, 8, 4, '#8b5a2b'), Ci(50, 8, 2.5, '#a0522d'), R(47, 4, 2, 4, '#8b5a2b'), R(51, 3, 2, 4, '#8b5a2b'), Ci(10, 7, 1.6, '#ffffff'), R(9.5, 6, 1, 0.4, '#e03131')]; } },
    bullpen: { sky: ['#3a2a4a', '#6a4a6a'], ground: '#3d7a35', props: function () { return [R(0, 12, 64, 4, '#2b8a3e'), R(0, 11, 64, 1, '#ffd43b'), Ci(12, 24, 6, '#b5651d'), R(9, 22, 6, 1, '#ffffff'), R(48, 14, 8, 10, '#495057'), R(50, 16, 4, 3, '#212529'), R(51, 19, 2, 3, '#e03131'), Ci(56, 4, 2, '#fff6c0')]; } },
    pitch: { sky: ['#122b3a', '#1f4a5e'], ground: '#2f7d3a', props: function () { return [Ci(10, 9, 5, '#ffffff'), R(7, 6, 0.6, 7, '#e03131'), R(13, 6, 0.6, 7, '#e03131'), R(46, 4, 2, 2, '#ffd43b'), R(49, 6, 2, 2, '#ffd43b'), R(51, 9, 2, 2, '#ffd43b'), R(52, 12, 2, 2, '#ffd43b'), R(52, 15, 2, 2, '#ffd43b'), Ci(52, 19, 2, '#ffffff')]; } },
    plane: { sky: ['#4dabf7', '#a5d8ff'], ground: '#868e96', props: function () { return [Ci(8, 5, 3, '#ffffff'), Ci(11, 5, 2.5, '#ffffff'), Ci(56, 8, 2.5, '#ffffff'), R(42, 3, 16, 3, '#f8f9fa'), R(56, 2, 3, 2, '#f8f9fa'), R(47, 0, 3, 3, '#dee2e6'), R(47, 6, 3, 3, '#dee2e6'), R(43, 4, 12, 1, '#4dabf7'), R(0, 22, 64, 1, '#ffffff'), R(8, 24, 6, 6, '#e67700'), R(10, 23, 2, 1, '#343a40')]; } },
    home: { sky: ['#ffa94d', '#ffd8a8'], ground: '#3d7a35', props: function () { return stands('#c2410c').concat([Ci(32, 9, 5, '#fff3bf'), R(6, 22, 6, 7, '#1971c2'), R(8, 21, 2, 1, '#343a40'), R(50, 3, 1, 10, '#adb5bd'), R(51, 3, 8, 5, '#ffffff'), Ci(55, 5.5, 1.5, '#e03131')]); } },
    award: { sky: ['#140b24', '#2b1a4a'], ground: '#3a2a5a', props: function () { return [R(30, 0, 4, 16, '#fff6c0'), R(26, 16, 12, 1, '#fff6c0')].concat(trophy(48, 14), confetti(18, 5, ['#ffd23f', '#ffffff'])); } },
    study: { sky: ['#1c2733', '#2d3e50'], ground: '#3b3b46', props: function () { return [R(42, 4, 20, 12, '#212529'), R(43, 5, 18, 10, '#1864ab'), R(45, 12, 2, 2, '#69db7c'), R(48, 10, 2, 4, '#69db7c'), R(51, 8, 2, 6, '#69db7c'), R(54, 6, 2, 8, '#ffd43b'), R(57, 9, 2, 5, '#69db7c'), R(4, 20, 14, 2, '#8b5a2b'), R(6, 17, 6, 3, '#f1f3f5')]; } },
    charity: { sky: ['#fff4e6', '#ffe8cc'], ground: '#94d82d', props: function () { return [R(6, 20, 4, 7, '#ff8787'), Ci(8, 18.5, 2, '#e0b48c'), R(52, 20, 4, 7, '#74c0fc'), Ci(54, 18.5, 2, '#c69c6d'), R(30, 3, 2, 2, '#ff6b6b'), R(33, 3, 2, 2, '#ff6b6b'), R(30, 5, 5, 2, '#ff6b6b'), R(31, 7, 3, 1, '#ff6b6b'), R(4, 4, 16, 4, '#ffffff'), R(5, 5, 14, 2, '#ffa94d')]; } },
    bat: { sky: ['#0b1d2e', '#173a55'], ground: '#2f7d3a', props: function () { return stands('#4a6a8a').concat([R(42, 16, 2, 12, '#c08040'), R(43, 13, 1, 3, '#c08040'), Ci(12, 14, 1.6, '#ffffff'), R(13, 13.8, 6, 0.4, '#ffffff'), R(28, 28, 8, 2, '#ffffff'), Ci(6, 3, 2, '#fff6c0'), Ci(58, 3, 2, '#fff6c0')]); } },
    contract: { sky: ['#212529', '#343a40'], ground: '#5c3d2e', props: function () { return [R(18, 14, 28, 10, '#f8f9fa'), R(20, 16, 18, 1, '#adb5bd'), R(20, 18, 14, 1, '#adb5bd'), R(20, 20, 10, 1, '#adb5bd'), R(36, 21, 8, 1, '#1c7ed6'), R(44, 10, 2, 12, '#ffd43b'), R(44, 22, 2, 1, '#343a40'), Ci(10, 6, 2, '#fff6c0'), Ci(54, 6, 2, '#fff6c0')].concat(confetti(14, 3, ['#ffd23f', '#ffffff'])); } },
    trade: { sky: ['#e7f5ff', '#d0ebff'], ground: '#868e96', props: function () { return [R(6, 16, 12, 10, '#1971c2'), R(8, 14, 8, 2, '#1971c2'), R(46, 16, 12, 10, '#e03131'), R(48, 14, 8, 2, '#e03131'), R(24, 18, 14, 2, '#343a40'), R(36, 16, 2, 2, '#343a40'), R(36, 20, 2, 2, '#343a40'), R(26, 23, 14, 2, '#343a40'), R(26, 21, 2, 2, '#343a40'), R(26, 25, 2, 2, '#343a40')]; } },
    mound: { sky: ['#0b1d2e', '#173a55'], ground: '#2f7d3a', props: function () { return stands('#4a6a8a').concat([Ci(32, 30, 12, '#b5651d'), R(28, 28, 8, 1, '#ffffff'), Ci(48, 18, 1.6, '#ffffff'), R(50, 17.8, 6, 0.4, '#ffffff'), R(6, 20, 8, 1, '#ffffff'), Ci(6, 3, 2, '#fff6c0'), Ci(58, 3, 2, '#fff6c0')]); } }
  };
  // 이벤트에 그림이 지정되지 않았을 때: 직접 플레이는 타석·마운드, 나머지는 보통 장면
  function eventArt(ev, role) {
    if (ev && typeof ev.art === 'string' && SCENES[ev.art]) return ev.art;
    if (ev && ev.kind === 'play') return ev.when && ev.when.role === 'P' ? 'mound' : ev.when && ev.when.role === 'B' ? 'bat' : (role === 'P' ? 'mound' : 'bat');
    return 'mid';
  }

  function scene(doc, kind, look, tuning, opts) {
    opts = opts || {};
    var sc = SCENES[kind] || SCENES.mid;
    if (typeof doc.createElementNS !== 'function') {
      var s = doc.createElement('span'); s.className = 'scene'; s.setAttribute('data-art', 'scene-' + (SCENES[kind] ? kind : 'mid')); return s;
    }
    var mk = function (tag, a) { var e = doc.createElementNS(NS, tag); Object.keys(a).forEach(function (k) { e.setAttribute(k, String(a[k])); }); return e; };
    var svg = mk('svg', { viewBox: '0 0 64 32', width: '100%', 'shape-rendering': 'crispEdges', class: 'scene scene-' + (SCENES[kind] ? kind : 'mid'), 'data-art': 'scene-' + (SCENES[kind] ? kind : 'mid') });
    svg.appendChild(mk('rect', { x: 0, y: 0, width: 64, height: 9, fill: sc.sky[0] }));
    svg.appendChild(mk('rect', { x: 0, y: 9, width: 64, height: 7, fill: sc.sky[1] }));
    svg.appendChild(mk('rect', { x: 0, y: 16, width: 64, height: 16, fill: sc.ground }));
    sc.props().forEach(function (p) {
      svg.appendChild(p[0] === 'circle' ? mk('circle', { cx: p[1], cy: p[2], r: p[3], fill: p[4] }) : mk('rect', { x: p[1], y: p[2], width: p[3], height: p[4], fill: p[5] }));
    });
    var pal = palette(look || {}, tuning, opts.color), g = mk('g', { transform: 'translate(24 16)', class: 'scene-me' });
    pixels(look || {}, tuning, opts.mood).forEach(function (p) { g.appendChild(mk('rect', { x: p[0], y: p[1], width: 1, height: 1, fill: pal[p[2]] })); });
    svg.appendChild(g);
    return svg;
  }

  return { portrait: portrait, scene: scene, eventArt: eventArt, SCENES: SCENES, pixels: pixels, palette: palette, NS: NS };
});;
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
          add(b, el('small', p.label));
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
});;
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
    return { portrait: portrait, scene: scene, eventArt: eventArt, traitsOf: traitsOf, SCENES: SC, BY_ID: BY_ID };
  }

  return { create: create, PARTS: PARTS, lookTuning: lookTuning, lookParts: lookParts, traitsOf: traitsOf, lookRow: lookRow };
});;
/* 선수 키우기 직접 플레이 (본게임 실명판 전용) — 본게임 경기 화면을 그대로 쓴다.
   대타·만루 타석·구원·마무리 같은 플레이 이벤트가 오면 본게임 '경기' 모드(A팀=내 팀, B팀=컴퓨터)로
   실제 구단 선수단을 불러 그 상황(이닝·점수·아웃·주자)을 맞춰 놓고, 내 선수가 타석(또는 마운드)에 선다.
   타자는 그 타석이 끝나면, 투수는 이닝이 끝나거나(만루 구원·한 이닝) 리드를 넘기면(마무리) 결과를 돌려준다.
   경기 기록은 본게임 누적 기록실에 남기지 않는다(드래프트 경기 처리, 이어하기 저장도 지움).
   대신 그 상황에서 내 선수가 낸 기록(타석 결과, 투수 아웃·실점·세이브·홀드·블론)을 onDone(결과 키, 기록)으로 넘겨
   선수키우기 시즌·통산 기록에 더한다(momentLine).
   CareerUI.realPlay.create({ host, clubs, parkIds, homePool, lookRow, base }) → { mount(box, opts) }
   홈구장: parkIds[구단 id](국내 구단, 구장이 있는 해외 구단, 일본 구단별 구장)가 있으면 그것,
   없는 미국 구단은 homePool(게임 속 미국 구장 id 목록) 중 하나를 입단 시즌·이름으로 정해 그 구단에 있는 동안 유지한다(homePark).
   host: 본게임과 잇는 함수 묶음(assets/career.js 묶음이 만든다). 본게임이 없으면 base(가명판 직접 플레이 화면)로 대신한다. */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerUI = root.CareerUI || {}; root.CareerUI.realPlay = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var PITCH_NAME = { '너클': '너클볼' };

  function pickW(rand, list) {
    var sum = 0, i; for (i = 0; i < list.length; i++) sum += list[i][1];
    var x = rand() * sum; for (i = 0; i < list.length; i++) { x -= list[i][1]; if (x < 0) return list[i][0]; }
    return list[list.length - 1][0];
  }
  function intIn(rand, lo, hi) { return lo + Math.min(hi - lo, Math.floor(rand() * (hi - lo + 1))); }
  // 한 이닝 득점 분포(대략 국내 리그 이닝당 0.5점 안팎): 0점이 대부분, 가끔 빅이닝
  var INNING_RUNS = [[0, 70], [1, 16], [2, 8], [3, 4], [4, 2]];
  // 점수판 만들기. 이벤트에 적힌 점수 차(마무리 1점 차, 대타 1점 뒤짐)는 그대로 지키고,
  // 그 밖에는 접전(-3~+3점) 안에서 이닝·점수 차·이닝별 득점·안타 수를 무작위로 만든다.
  //  o: { side: 'B'|'P', m: 이벤트 moment, lead: 투수 쪽 리드, untilLead: 리드를 넘기면 끝나는 상황인지 }
  //  → { inning, half, home: [이닝별 득점], away: [...], hits: [원정, 홈] }  (isAway이면 내 팀이 선공)
  function board(rand, o) {
    var m = o.m || {}, side = o.side === 'P' ? 'P' : 'B', half = (side === 'B' ? 1 : 0) ^ (o.isAway ? 1 : 0), pre = side === 'P' && o.pre ? o.pre : null;
    var fixed = typeof m.scoreDiff === 'number' || !!pre;   // 선발 상황(6회 위기·9회 완투 도전)은 그 회 그대로
    var inning;
    if (typeof m.inning === 'number') inning = fixed ? m.inning : intIn(rand, m.inning, Math.max(m.inning, 9));   // '7회 이후' 같은 상황은 그 회부터 9회까지
    else inning = intIn(rand, 6, 9);
    inning = Math.max(2, Math.min(9, inning));
    var diff;   // 내 팀 - 상대
    if (side === 'B') {
      if (fixed) diff = m.scoreDiff;
      else diff = pickW(rand, [[-3, 1], [-2, 2], [-1, 3], [0, 3], [1, 2], [2, 1]]);
      if (inning >= 9 && half) diff = Math.min(diff, 0);   // 9회말에 앞서 있으면 경기가 이미 끝났다
    } else if (pre) diff = Math.max(-(pre.r | 0), o.lead | 0);   // 선발 상황: 엔진이 정한 리드 그대로(상대 점수 = 앞 이닝 내 실점)
    else if (o.untilLead) diff = Math.max(1, o.lead || 1);
    else diff = pickW(rand, [[-1, 1], [0, 2], [1, 3], [2, 2], [3, 1]]);
    if (side === 'P' && half && inning >= 9) diff = Math.max(diff, 0);  // 원정 수비: 홈 팀 리드라면 9회말은 없다.
    // 각 팀이 이미 끝낸 공격 이닝 수. 진행 중인 타격 이닝만 마지막 0점을 덧붙인다.
    var theirSlots = inning - 1 + (o.isAway ? 0 : half), ourSlots = inning - 1 + (o.isAway ? half : 0), i;
    var theirs = [], ours = [];
    for (i = 0; i < theirSlots + (side === 'P' ? 1 : 0); i++) theirs.push(i < theirSlots && !pre ? pickW(rand, INNING_RUNS) : 0);
    if (pre && theirSlots > 0) for (i = 0; i < (pre.r | 0); i++) theirs[intIn(rand, 0, theirSlots - 1)]++;   // 내가 내준 점수를 앞 이닝에 나눠 둔다
    for (i = 0; i < ourSlots + (side === 'B' ? 1 : 0); i++) ours.push(i < ourSlots ? pickW(rand, INNING_RUNS) : 0);
    var sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
    var nonzero = function (a, n) { var r = []; for (var k = 0; k < n; k++) if (a[k] > 0) r.push(k); return r; };
    // 선발 상황: 상대 점수(앞 이닝 내 실점)는 그대로 두고 내 팀 점수를 '실점 + 리드'로 맞춘다
    if (pre) {
      for (i = 0; i < ours.length; i++) ours[i] = 0;
      for (i = 0; i < sum(theirs) + diff && ourSlots > 0; i++) ours[intIn(rand, 0, ourSlots - 1)]++;
    }
    // 점수 차 맞추기: 한 점씩 앞선 쪽을 빼거나 뒤진 쪽에 더한다
    for (var guard = pre ? 80 : 0; guard < 80; guard++) {
      var delta = diff - (sum(ours) - sum(theirs));
      if (!delta) break;
      var up = delta > 0 ? ours : theirs, upN = delta > 0 ? ourSlots : theirSlots;
      var dn = delta > 0 ? theirs : ours, dnN = delta > 0 ? theirSlots : ourSlots;
      var cut = nonzero(dn, dnN), canAdd = upN > 0;
      if (!canAdd && !cut.length) break;
      if (cut.length && (!canAdd || rand() < 0.5)) dn[cut[intIn(rand, 0, cut.length - 1)]]--;
      else up[intIn(rand, 0, upN - 1)]++;
    }
    var hitsOf = function (runs, n) { return Math.max(runs, Math.round(runs * 0.9 + n * 0.5 + rand() * 2.5)); };
    var hits = [pre ? Math.max(pre.h | 0, 0) : hitsOf(sum(theirs), theirSlots), hitsOf(sum(ours), ourSlots)];
    return { inning: inning, half: half, away: o.isAway ? ours : theirs,
      home: o.isAway ? theirs : ours, hits: o.isAway ? hits.reverse() : hits };
  }

  // 리드를 넘기면 끝나는 상황인지(마무리·완투 도전). 만루 구원·한 이닝·6회 선발 위기는 실점 수로 정한다(엔진 untilLead와 같은 규칙)
  function untilLeadOf(type, loaded) { return !(type === 'relief' && loaded) && type !== 'inning' && type !== 'start_jam'; }
  // 선발 상황 결과 키(엔진 startLine과 같은 규칙). pre: 앞 이닝 기록, inn: 이번 이닝 { outs, h, bb, hbp }, runs: 이번 이닝 실점, err: 실책 출루
  function startOutcome(c, inn, runs, err) {
    var pre = c.pre || {};
    if (c.type === 'start_jam') return c.loaded && c.slam ? 'grand_slam' : runs === 0 ? 'escape' : runs === 1 ? 'one_run' : 'run';
    if (runs >= c.lead) return 'blown';
    if ((inn.outs | 0) + (c.outs0 | 0) < 3) return 'pulled';
    var h = (pre.h | 0) + (inn.h | 0), r = (pre.r | 0) + runs, on = (pre.bb | 0) + (pre.hbp | 0) + (inn.bb | 0) + (inn.hbp | 0);
    if (h === 0 && r === 0) return on === 0 && !err && (pre.tbf | 0) <= (pre.outs | 0) ? 'perfect' : 'nohit';
    return r === 0 ? 'sho' : 'cg';
  }
  var FINISHED = { perfect: 1, nohit: 1, sho: 1, cg: 1 };

  // 내 선수를 본게임 선수 행으로(고른 특성은 traitSlots: 본게임 traitsOf가 역할·구종·포지션 조건으로 다시 거른다)
  //  extra(선택): { stats(p) → 고유 기술 보정까지 더한 능력치, skill(p) → { label, tip, icon } 상시 표시용 }
  //  careerLock: 본게임 자동 채우기·수동 장착이 이 선수 칸을 건드리지 않게(특성은 70/80/85 슬롯에서만 얻는다)
  function rowOf(state, side, tuning, extra) {
    var p = state.player, x = extra || {};
    var effective = typeof x.withGear === 'function' ? x.withGear(state) : p;
    var s = (typeof x.stats === 'function' ? x.stats(effective) : null) || effective.stats || {};
    var native = typeof x.native === 'function' ? x.native(state,side) : null;
    var sk = !state.nativeUnique && typeof x.skill === 'function' ? x.skill(p) : null;
    var cr=root.CareerCore&&root.CareerCore.create;
    var ratings=cr&&cr.matchRatings?cr.matchRatings(p.stats||{},s,tuning):s;
    var row = side === 'B' ? batRow(p, ratings) : pitRow(p, ratings, tuning);
    if(side==='B'&&Number.isFinite(ratings.speed))row.careerSpeed=Math.round(ratings.speed);
    row.careerLock = true;
    if(native)row.careerUnique=native;
    var gear=typeof x.gearJudgment==='function'?x.gearJudgment(state,side):null;
    if(gear&&Object.keys(gear).length)row.careerGear=gear;
    if(side==='B'&&effective.careerGearSpeed)row.careerGearSpeed=effective.careerGearSpeed;
    // Main-game n9Body applies these only to the drawing transform.
    if (Number.isInteger(p.heightBand) && p.heightBand >= 0 && p.heightBand < 5) row.heightBand = p.heightBand;
    if (Number.isInteger(p.buildBand) && p.buildBand >= 0 && p.buildBand < 4) row.buildBand = p.buildBand;
    var f = p.form && p.form[side === 'B' ? 'b' : 'p'];   // 고유 폼: 본게임 fmPick이 data/forms.json에서 이 칸을 찾아 쓴다
    if (f && (f.sc === 'card' || f.sc === 'name') && typeof f.key === 'string') { row.careerForm = {}; row.careerForm[side === 'B' ? 'b' : 'p'] = { sc: f.sc, key: f.key }; }
    if (sk && typeof sk.label === 'string') row.careerSkill = { label: sk.label, tip: String(sk.tip || ''), icon: sk.icon | 0 };
    return row;
  }
  function batRow(p, s) {
    var pos = p.position || 'DH';
    var hand = p.bats === 'L' || p.bats === 'S' ? p.bats : 'R';
    return { name: p.name, pos: pos, hand: hand, traitSlots: (p.traits || []).slice(), contact: Math.round(s.contact || 50), power: Math.round(s.power || 50), nat: (p.positions && p.positions.length ? p.positions : [pos]).slice() };
  }
  function pitRow(p, s, tuning) {
    var list = (tuning.pitches && tuning.pitches.list) || [], velo = Math.round(s.velo || 140);
    var ars = (p.pitches || []).filter(function (x) { return x && !x.off; }).map(function (x) {
      var info = list.filter(function (q) { return q.id === x.id; })[0];
      if (!info) return null;
      return { n: PITCH_NAME[info.label] || info.label, v: Math.max(80, velo + (info.dv || 0)), u: Math.max(1, Math.round(x.lv || 50)) };
    }).filter(Boolean);
    if (!ars.length) ars = [{ n: '포심', v: velo, u: 60 }];
    var hand = p.throws === 'L' ? 'L' : 'R', arm = ['over', 'three', 'side', 'under'].indexOf(p.arm) >= 0 ? p.arm : 'over';
    return { name: p.name, hand: hand, traitSlots: (p.traits || []).slice(), arm: arm, velo: velo, control: Math.round(s.control || 50), stuff: Math.round(s.stuff || 50), stamina: Math.round(s.stamina || 70), role: p.prole === 'SP' ? 'SP' : 'RP', arsenal: ars };
  }
  // ---- 그 상황 기록(선수키우기 시즌 기록에 더할 한 줄) ----
  function n0(v) { return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0; }
  function snap(st) { var out = {}; Object.keys(st || {}).forEach(function (k) { if (typeof st[k] === 'number') out[k] = st[k]; }); return out; }
  function delta(st, st0, k) { return Math.max(0, n0(st && st[k]) - n0(st0 && st0[k])); }
  // 세이브 상황(리드 1~3점, 또는 동점 주자가 누상·타석·대기 타석)에서 리드를 지키고 아웃 1개 이상:
  //  9회 이후 경기를 끝내면 세이브, 아니면 홀드. 리드를 잃으면 블론(세이브 기회 포함). 엔진(sim.js decide)과 같은 규칙.
  function decide(line, lead, on, runs, outs, endGame) {
    if (!(lead > 0 && (lead <= 3 || lead <= on + 2))) return line;
    if (runs >= lead) { line.bs = 1; line.svo = 1; }
    else if (outs >= 1) { if (endGame) { line.sv = 1; line.svo = 1; } else line.hld = 1; }
    return line;
  }
  //  c: 진행 정보 { side, me, st0, pc0, outs0, runs0, lead0, on0, inh: [{ b, r0 }], inning }, k: 결과 키, runsNow: 지금 상대 득점
  function momentLine(c, k, runsNow) {
    var st = (c.me && c.me.st) || {}, st0 = c.st0 || {};
    if (c.side === 'B') {
      var b = { g: 1, pa: delta(st, st0, 'pa'), ab: delta(st, st0, 'ab'), h: delta(st, st0, 'h'), d2: delta(st, st0, 'd2'), d3: delta(st, st0, 'd3'), hr: delta(st, st0, 'hr'),
        rbi: delta(st, st0, 'rbi'), r: delta(st, st0, 'r'), sb: delta(st, st0, 'sb'), cs: delta(st, st0, 'cs'), bb: delta(st, st0, 'bb'), hbp: delta(st, st0, 'hbp'),
        sf: delta(st, st0, 'sf'), sh: delta(st, st0, 'sh'), so: delta(st, st0, 'k'), gidp: k === 'gidp' ? 1 : 0 };
      if (!b.pa) return null;   // 타석을 마치지 못했으면(건너뛰기) 기록하지 않는다
      var line = { side: 'B', bat: b };
      if (c.retouch) line.batLabel = c.retouch.label;
      else if (c.ground) line.batLabel = c.ground.label;
      else if (c.bunt) line.batLabel = c.bunt.label;
      else if (b.so) line.batLabel = c.dropped ? '낫아웃 출루' : '삼진';
      return line;
    }
    var inhRuns = (c.inh || []).filter(function (x) { return x.b && x.b.st && n0(x.b.st.r) > x.r0; }).length;   // 이미 나가 있던 주자 득점은 앞 투수 몫
    var outs = delta(st, st0, 'outs'), h = delta(st, st0, 'h'), bb = delta(st, st0, 'bb'), hbp = delta(st, st0, 'hbp');
    var r = Math.max(0, delta(st, st0, 'r') - inhRuns), er = Math.min(r, Math.max(0, delta(st, st0, 'er') - inhRuns));
    var p = { g: 1, outs: outs, h: h, hr: delta(st, st0, 'hr'), so: delta(st, st0, 'k'), bb: bb, hbp: hbp, r: r, er: er,
      pc: Math.max(0, n0(c.me && c.me.pc) - n0(c.pc0)), tbf: 0, sv: 0, hld: 0, bs: 0, svo: 0 };
    p.tbf = outs + h + bb + hbp;
    if (!p.tbf) return null;
    var runs = Math.max(0, n0(runsNow) - n0(c.runs0));
    if (c.pre) {   // 선발 상황: 앞 이닝 기록을 더하고 선발 1, 끝까지 던졌으면 완투·승(완봉·노히트노런·퍼펙트는 결과대로)
      ['outs', 'h', 'hr', 'so', 'bb', 'hbp', 'r', 'er', 'pc', 'tbf'].forEach(function (key) { p[key] += n0(c.pre[key]); });
      p.gs = 1;
      if (FINISHED[k]) { p.cg = 1; p.w = 1; if (p.r === 0) p.sho = 1; if (k === 'nohit' || k === 'perfect') p.nh = 1; if (k === 'perfect') p.pg = 1; }
      return { side: 'P', pit: p };
    }
    decide(p, c.lead0, c.on0, runs, outs, c.inning >= 9 && c.outs0 + outs >= 3);
    return { side: 'P', pit: p };
  }

  // v10 해외 구단 홈구장: 구장이 있으면 그것, 미국 구단인데 없으면 homePool 중 하나.
  // 무작위지만 같은 구단에 있는 동안은 같은 구장(입단 시즌·선수 이름·구단 id로 정한다). 저장값은 늘리지 않는다.
  function joinSeason(player, teamId) {
    var h = (player && player.history) || [];
    for (var i = h.length - 1; i >= 0; i--) if (h[i] && h[i].team === teamId) return typeof h[i].season === 'number' ? h[i].season : 0;
    return 0;
  }
  function homePark(club, player, parkIds, pool) {
    if (!club) return null;
    var own = parkIds && Object.prototype.hasOwnProperty.call(parkIds, club.id) ? parkIds[club.id] : null;
    if (own) return own;
    if (club.lg !== 'us' || !Array.isArray(pool) || !pool.length) return null;
    var key = club.id + '|' + joinSeason(player, club.id) + '|' + String((player && player.name) || '');
    var n = 7;
    for (var i = 0; i < key.length; i++) n = (n * 31 + key.charCodeAt(i)) % 1000003;
    return pool[n % pool.length];
  }

  function create(o) {
    var H = o.host, clubs = o.clubs || [], parkIds = o.parkIds || {}, pool = o.homePool || [], rand = o.random || Math.random;
    var cur = null, tearing = false, hooked = false;

    function clubOf(id) { for (var i = 0; i < clubs.length; i++) if (clubs[i].id === id) return clubs[i]; return null; }
    function clubOfKey(key){var c=clubs.find(function(x){return keyOf(x)===key;});return c&&c.name;}
    function keyOf(c) { return c ? (typeof c.key === 'string' && c.key ? c.key : c.short) : null; }   // 본게임 CLUB_ROWS 키(해외 구단은 key)
    function copyRoster(r) {
      return { lineup: r.lineup.slice(0, 9).map(function (x) { return Object.assign({}, x); }), bench: (r.bench || []).map(function (x) { return Object.assign({}, x); }), pitchers: (r.pitchers || []).map(function (x) { return Object.assign({}, x); }) };
    }
    function okRoster(r) { return r && Array.isArray(r.lineup) && r.lineup.filter(Boolean).length >= 9 && Array.isArray(r.pitchers) && r.pitchers.length >= 1; }
    function validOutcome(ev, k) {
      var has = function (x) { return ev && ev.outcomes && Object.prototype.hasOwnProperty.call(ev.outcomes, x); };
      if (k && has(k)) return k;
      if (k === 'runner_out' || k === 'runner_walkoff') return k;
      if (k === 'none') return 'none';   // v10 실책 출루: 효과 없음
      if (k === 'sub') return 'sub';     // 결과를 내기 전에 교체되어 물러남: 효과 없음
      if ((k === 'gidp' || k === 'sac') && has('out')) return 'out';
      if (k === 'grand_slam' && has('run')) return 'run';
      var down = { walkoff_hr: 'hr', walkoff_hit: 'hit_rbi', xbh: 'hit_rbi', hit_rbi: 'hit', perfect: 'nohit', nohit: 'sho', sho: 'cg' };   // 이벤트에 없는 단계는 한 단계씩 내린다
      while (down[k]) { k = down[k]; if (has(k)) return k; }
      return undefined;   // 없으면 자동 결과
    }

    function outcomeB() {
      var b = cur.me, s = (b && b.st) || {}, g = H.getG();
      var wo = !!(g && g.walkoff);   // v10 안타 반응 단계: 안타 < 적시타 < 적시 2·3루타 < 홈런 < 끝내기 안타 < 끝내기 홈런
      // 타석이 끝나기 전에 주자만 아웃되거나 끝내기 득점한 경우에는 타격 결과가 없다.
      if (typeof s.pa === 'number' && !delta(s, cur.st0, 'pa')) return wo ? 'runner_walkoff' : 'runner_out';
      if (delta(s, cur.st0, 'k')) {
        cur.dropped = !!(g && g.bases && g.bases[0] && g.bases[0].b === b);
        return 'out';
      }
      if (cur.retouch) return 'out'; // 직선타 포구·귀루사에 GIDP를 적립하지 않는다.
      if (cur.groundChase && !(wo && s.rbi > 0)) return 'out';
      var outsAtContact = cur.bipOuts0 == null ? cur.outs0 : cur.bipOuts0;
      if (cur.bunt && cur.bunt.kind === 'fc') return 'out';
      if (s.hr > 0) return wo ? 'walkoff_hr' : 'hr';
      if (s.h > 0) return wo ? 'walkoff_hit' : (s.d2 || 0) + (s.d3 || 0) > 0 ? 'xbh' : (s.rbi || 0) > 0 ? 'hit_rbi' : 'hit';
      // v10 안타가 아니어도 경기를 끝낸 타점(끝내기 밀어내기·희생플라이·땅볼 타점)은 적시타와 같은 반응. 병살 타점·실책(타점 없음)은 제외
      if (wo && (s.rbi || 0) > 0 && !(g && g.outs - outsAtContact >= 2)) return 'hit_rbi';
      if ((s.bb || 0) + (s.hbp || 0) > 0) return 'walk';
      if (g && g.outs - outsAtContact >= 2) return 'gidp';
      if ((s.sf || 0) + (s.sh || 0) + (s.rbi || 0) > 0) return 'sac';   // 희생플라이·희생번트·스퀴즈, 타점 난 범타는 희생타(병살 타점만 제외)
      if (g && (g.eo || 0) > cur.eo0 && g.outs === outsAtContact) return H.tot(cur.mine) > cur.our0 ? 'sac' : 'none';   // v10 실책 출루: 점수 안 나면 변화 없음   // 희생플라이·희생번트·스퀴즈, 타점 난 범타는 희생타(병살 타점만 제외)
      return 'out';
    }
    function innNow() {
      var st = (cur.me && cur.me.st) || {}, st0 = cur.st0 || {};
      return { outs: delta(st, st0, 'outs'), h: delta(st, st0, 'h'), bb: delta(st, st0, 'bb'), hbp: delta(st, st0, 'hbp') };
    }
    function errNow() { var g = H.getG(); return !!cur.err || !!(g && (g.eo || 0) > cur.eo0); }
    function outcomeP() {
      var runs = H.tot(cur.opp) - cur.runs0;
      if (cur.pre) return startOutcome(cur, innNow(), runs, errNow());
      var untilLead = untilLeadOf(cur.type, cur.loaded);
      if (!untilLead) {
        if (cur.loaded && cur.slam) return 'grand_slam';
        return runs === 0 ? 'escape' : runs === 1 ? 'one_run' : 'run';
      }
      return runs >= cur.lead ? 'blown' : 'save';
    }
    // 사용자가(또는 본게임 작전 AI가) 내 선수를 교체했는지: 타자는 타순에서 빠졌는지, 투수는 마운드를 넘겼는지
    function replaced() {
      var g = H.getG();
      if (!cur || cur.done || !g || !cur.mine) return false;
      return cur.side === 'B' ? (cur.mine.lineup || []).indexOf(cur.me) < 0 : cur.mine.pitcher !== cur.me;
    }
    // 교체되면 그 자리에서 이벤트를 끝내고 그때까지 낸 결과로 반응한다. 아무 결과도 없으면 'sub'(변화 없음)
    function subOutcome() {
      var st = (cur.me && cur.me.st) || {}, st0 = cur.st0 || {};
      if (cur.side === 'B') return delta(st, st0, 'pa') > 0 ? outcomeB() : 'sub';
      var outs = delta(st, st0, 'outs'), faced = outs + delta(st, st0, 'h') + delta(st, st0, 'bb') + delta(st, st0, 'hbp');
      var runs = H.tot(cur.opp) - cur.runs0;
      var untilLead = untilLeadOf(cur.type, cur.loaded);
      if (cur.pre && untilLead) return runs >= cur.lead ? 'blown' : faced ? 'pulled' : 'sub';   // 완투 도전 중 교체
      if (untilLead) return runs >= cur.lead ? 'blown' : outs >= 1 ? 'save' : 'sub';   // 리드를 지키고 아웃을 잡았으면 지킨 것으로
      if (!faced || (runs <= 0 && !outs)) return 'sub';
      return outcomeP();
    }
    function conclude(k) {
      if (!cur || cur.done) return;
      cur.done = true; cur.result = k;
      try { cur.line = momentLine(cur, k, H.tot(cur.opp)); } catch (e) { cur.line = null; }   // 기록 계산 실패는 결과 반영을 막지 않는다
      var g = H.getG();
      if (g && cur.ev && cur.ev.quickTitle) {
        cur.line = cur.line || {};
        cur.line.titleScore = { us: H.tot(cur.mine), them: H.tot(cur.opp) };
      }
      if (g) g.halt = true;
      H.later(function () { finish(k); }, 1800);   // 결과 장면을 잠깐 보여 준 뒤 돌아간다
    }
    function finish(k) {
      if (!cur) return;
      var c = cur; cur = null;
      tearing = true;
      try {
        if (c.bar && c.bar.parentNode) c.bar.parentNode.removeChild(c.bar);
        var g = H.getG(); if (g) { delete g.careerBackdrop; if(H.carReward)H.carReward(g,null); g.over = true; g.halt = true; }
        H.clearLive();
        H.looks(c.look, false);
        H.setMode(c.prevMode);
        H.showStart();
      } catch (e) { /* 화면 정리 실패는 결과 반영을 막지 않는다 */ }
      tearing = false;
      H.showCareer(true);
      c.onDone(k == null ? undefined : validOutcome(c.ev, k), k == null ? null : c.line || null);
    }
    function hook() {
      if (hooked) return;
      hooked = true;
      // 도루사 등 타격 이전의 주루 결과는 타자의 병살·타점으로 계산하지 않는다.
      H.hook('applyHit', function (orig) {
        return function () {
          if (cur && !cur.done && cur.side === 'B') {
            cur.bipOuts0 = H.getG().outs;
            cur.our0 = H.tot(cur.mine);
          }
          return orig.apply(this, arguments);
        };
      });
      H.hook('applyGroundPlay', function (orig) {
        return function (h) {
          if (cur && !cur.done && cur.side === 'B' && h && h.force && h.force.result && !h.te) {
            cur.ground = h.force.result;
            cur.groundChase = !!h.force.n9GroundChase;
          }
          return orig.apply(this, arguments);
        };
      });
      H.hook('applyRetouch', function (orig) {
        return function (h) {
          if (cur && !cur.done && cur.side === 'B') cur.retouch = h && h.n9Retouch;
          return orig.apply(this, arguments);
        };
      });
      H.hook('applyBunt', function (orig) {
        return function (h) {
          if (cur && !cur.done && cur.side === 'B') cur.bunt = h && h.force && h.force.result;
          return orig.apply(this, arguments);
        };
      });
      H.hook('nextBatter', function (orig) {
        return function () {
          if (!cur || cur.done) return orig.apply(this, arguments);
          if (cur.side === 'B') { conclude(outcomeB()); return; }
          var r = orig.apply(this, arguments), now = H.tot(cur.opp);
          if (now - cur.last >= 4) cur.slam = true;
          cur.last = now;
          var gg = H.getG(); if (gg && (gg.eo || 0) > cur.eo0) cur.err = true;   // 실책 출루가 있으면 퍼펙트가 아니다
          var untilLead = untilLeadOf(cur.type, cur.loaded);
          if (untilLead && now - cur.runs0 >= cur.lead) conclude('blown');
          return r;
        };
      });
      H.hook('subDo', function (orig) {
        return function () {
          var r = orig.apply(this, arguments);
          if (r && cur && !cur.done && replaced()) conclude(subOutcome());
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
      var side = lv.side === 'P' ? 'P' : 'B', p = state.player, hs = state.stage === 'hs';
      // v10 해외 구단 소속이면 그 구단(본게임 구단 키)으로, 상대는 같은 리그 구단에서 고른다
      var teamId = hs ? null : p.abroad ? (p.abroad.team || null) : p.teamId, mine = clubOf(teamId);
      var fixture = !hs && typeof o.fixtureOf === 'function' ? o.fixtureOf(state) : null;
      var isAway = !!fixture && fixture.away === teamId;
      var myShort = keyOf(mine), oppShort = null;
      if (myShort) {
        var fixed = fixture ? fixture.opponent : typeof o.oppOf === 'function' ? o.oppOf(state) : null;
        oppShort = fixed ? keyOf(clubOf(fixed)) : null;
        if (!oppShort) {
          var others = clubs.filter(function (c) { return c.id !== teamId && (c.lg || null) === (mine.lg || null) && keyOf(c); });
          oppShort = others.length ? keyOf(others[Math.floor(rand() * others.length)]) : null;
        }
      }
      var myR = myShort ? H.roster(myShort) : null, opR = oppShort ? H.roster(oppShort) : null, names;
      if(!okRoster(myR))myR=H.gen(11+Math.floor(rand()*900));
      if(!okRoster(opR))opR=H.gen(13+Math.floor(rand()*900));
      names=hs?['내 학교','상대 학교']:[mine&&mine.name||myShort||'소속 구단',clubOfKey(oppShort)||oppShort||'상대 구단'];
      myR = copyRoster(myR); opR = copyRoster(opR);
      var meRow = rowOf(state, side, T, o.extra), slot = Math.floor(rand() * 9);
      if (side === 'B') myR.lineup[slot] = meRow;
      else myR.pitchers = [meRow].concat(myR.pitchers.filter(function (x) { return x.name !== meRow.name; }));
      var myParkId = myShort ? homePark(mine, p, parkIds, pool) : null;
      var parkId = isAway ? homePark(clubOf(fixture.home), p, parkIds, []) : myParkId;
      var look = o.lookRow ? o.lookRow(p.name, names[0], p.look) : null;

      var c = { side: side, type: lv.type || m.type || null, lead: Math.max(1, lv.lead || 1), ev: ev, onDone: opts.onDone, prevMode: H.getMode(), look: look, done: false, slam: false };
      if (side === 'P' && lv.pre && typeof lv.pre === 'object') { c.pre = lv.pre; c.lead = typeof lv.lead === 'number' ? lv.lead : c.lead; }   // 선발 상황: 앞 이닝 기록(엔진이 만든 값)
      var bases = typeof lv.bases === 'function' ? lv.bases() : [false, false, false];
      c.loaded = bases[0] && bases[1] && bases[2];
      hook();
      H.setMode('game');
      H.looks(look, true, isAway);
      var draft = { names: names, rosters: [myR, opR], game: { first: isAway ? 0 : 1, innings: 9, park: parkId || undefined }, synchronized: true };
      var ok = false;
      try { H.closeModal(); ok = H.startGame(draft); } catch (e) { ok = false; }
      var g = H.getG();
      if (!ok || !g) { H.looks(look, false); H.setMode(c.prevMode); return false; }

      if (o.extra && typeof o.extra.backdrop === 'function') g.careerBackdrop=o.extra.backdrop(state,parkId,myParkId);

      // 상황 맞추기: 내 팀은 항상 A팀. 홈·원정에 맞게 초·말과 공격·수비를 맞춘다. 점수판은 접전 안에서 매번 다르게 만든다.
      var sb = board(rand, { side: side, isAway: isAway, m: m, lead: c.lead, untilLead: untilLeadOf(c.type, c.loaded), pre: c.pre || null });
      var inning = sb.inning, half = sb.half;
      g.inning = inning; g.half = half; g.outs = Math.max(0, Math.min(2, lv.outs || 0)); g.balls = 0; g.strikes = 0;
      g.away.ls = sb.away; g.home.ls = sb.home; g.away.hits = sb.hits[0]; g.home.hits = sb.hits[1];
      c.mine = isAway ? g.away : g.home;
      c.opp = isAway ? g.home : g.away;
      var bt = side === 'B' ? c.mine : c.opp, ft = side === 'B' ? c.opp : c.mine;
      bt.idx = side === 'B' ? slot : Math.floor(rand() * 9);
      var n = bt.lineup.length;
      g.bases = [0, 1, 2].map(function (k) { return bases[k] ? { b: bt.lineup[(bt.idx - 3 + k + n * 2) % n], p: ft.pitcher } : null; });
      var batter = bt.lineup[bt.idx]; try { batter.curHand = H.decideHand(batter); } catch (e) { }
      c.me = side === 'B' ? batter : c.mine.pitcher;
      // 홈런존(챔필 스포츠카, 외야 넓은 구장 그랜드투어러) 홈런: 받은 차 id를 돌려준다
      if(side==='B'&&H.carReward&&opts.onCarPrize&&!(ev&&ev.practice))H.carReward(g,function(b,at){
        if(cur!==c||c.done||b!==c.me)return false;
        var got=opts.onCarPrize(at);
        if(!got)return false;
        g.careerBackdrop=o.extra.backdrop(state,at||'gwangju',myParkId);return got;
      });
      c.eo0 = g.eo || 0; c.our0 = H.tot(c.mine); c.outs0 = g.outs; c.runs0 = H.tot(c.opp); c.last = c.runs0;
      // 기록 출발점: 내 선수 기록·투구 수, 들어설 때 리드·주자 수, 이미 나가 있던 주자의 득점 수
      c.st0 = snap(c.me && c.me.st); c.pc0 = c.me ? c.me.pc : 0; c.inning = inning;
      c.lead0 = c.our0 - c.runs0; c.on0 = g.bases.filter(Boolean).length;
      c.inh = side === 'P' && !c.pre ? g.bases.filter(Boolean).map(function (e) { return { b: e.b, r0: n0(e.b && e.b.st && e.b.st.r) }; }) : [];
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

  return { create: create, board: board, rowOf: rowOf, momentLine: momentLine, homePark: homePark, startOutcome: startOutcome };
});;
/* 선수 키우기 화면 (가명판).
   화면: 시작 → 선수 만들기(포지션·희망 보직·도트 외모·등번호) → 성장 방향 → 고교 1~3학년 → 드래프트 → 프로 홈·이벤트·시즌 결산·기록실·순위표
   - 구단·선수 이름은 어댑터에서만 받는다. 기술 이름은 없고 '[선수명] 고유 기술' + 툴팁만 보인다.
   - 화면 글자는 모두 textContent로 넣는다(innerHTML 쓰지 않음).
   - 저장: localStorage(어댑터 storageKey). 읽을 때 flow.load가 모양·범위를 확인한다.
   CareerUI.app.mount(root, { core, adapter, tuning, events, flow, art?, play?, now?, raf?, storage?, defer?, version?, seed? }) */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerUI = root.CareerUI || {}; root.CareerUI.app = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var STAT = { contact: '컨택', power: '파워', speed: '주력', control: '제구', stuff: '구위', velo: '구속' };
  var STATUS = { fame: '인기', clubTrust: '구단 신뢰', managerTrust: '감독 신뢰', opinion: '여론' };
  var STAGE = { hs: '고교 시즌', regular: '정규시즌', WC: '와일드카드', SPO: '준플레이오프', PO: '플레이오프', KS: '한국시리즈', abroad: '해외 리그',
    WCS: '와일드카드 시리즈', DS: '디비전 시리즈', LCS: '리그 챔피언십 시리즈', WS: '월드시리즈', CS1: '클라이맥스 시리즈 1스테이지', CS2: '클라이맥스 시리즈 2스테이지', JS: '일본시리즈' };
  var ROLE = { B: '타자', P: '투수', TW: '투타 겸업' };
  var THROW_L = [{ id: 'R', label: '우투' }, { id: 'L', label: '좌투' }];
  var BAT_L = [{ id: 'R', label: '우타' }, { id: 'L', label: '좌타' }, { id: 'S', label: '양타' }];
  var ARM_L = [{ id: 'over', label: '오버핸드' }, { id: 'three', label: '스리쿼터' }, { id: 'side', label: '사이드암' }, { id: 'under', label: '언더핸드' }];
  var OUTCOME = {
    runner_out: '주자 아웃으로 이닝 종료 · 타석 미기록', runner_walkoff: '주자 득점으로 경기 종료 · 타석 미기록',
    walkoff_hr: '끝내기 홈런', walkoff_hit: '끝내기 안타', hr: '홈런', xbh: '적시 2·3루타', hit_rbi: '적시타', hit: '안타', walk: '볼넷', out: '범타', gidp: '병살타', sac: '희생타', none: '실책 출루(변화 없음)', sub: '교체되어 물러남(변화 없음)',
    defense_success:'수비 성공', defense_partial:'아웃 하나 확보', defense_fail:'수비 실패', defense_hold:'직접 플레이 건너뜀',
    escape: '무실점으로 막았다', one_run: '1점만 내줬다', run: '여러 점을 내줬다', grand_slam: '만루 홈런을 맞았다',
    save: '세이브 성공', blown: '동점·역전 허용',
    perfect: '퍼펙트게임 달성', nohit: '노히트노런 달성', sho: '완봉승', cg: '완투승', pulled: '9회 도중 교체'
  };
  var LOG = { fame: '인기', clubTrust: '구단 신뢰', managerTrust: '감독 신뢰', opinion: '여론', chance: '출전 기회' };
  var LOOK = root.CareerUI && root.CareerUI.realArt ? root.CareerUI.realArt.lookParts() : [['skin', '피부색'], ['hair', '머리 모양'], ['hairColor', '머리색'], ['beard', '수염'], ['eyes', '눈']];

  function mount(rootEl, o) {
    var C = o.core, A = o.adapter, T = o.tuning, F = o.flow, doc = rootEl.ownerDocument || o.document;
    var ART = o.art || (root.CareerUI && root.CareerUI.art) || null;
    var PLAY = o.play || (root.CareerUI && root.CareerUI.play) || null;
    var TRI = o.traits && typeof o.traits.icon === 'function' ? o.traits.icon : null;   // 본게임 특성 아이콘(실명판)
    var SAVE_POP = !!o.savePrompt, asked = null;   // 은퇴 직후 커리어 저장 여부를 팝업으로 묻기(실명판)
    var store = o.storage || null, key = A.storageKey;
    var defer = o.defer || function (fn) { setTimeout(fn, 0); };
    var teams = {}; (typeof F.allTeams === 'function' ? F.allTeams() : A.teams()).forEach(function (t) { teams[t.id] = t; });   // v10 실명판은 해외 구단까지
    var V10 = o.v10 === true;   // v10 실명판: 국내 복귀·트레이드 요청·해외 출발 버튼
    var ask = null;   // 확인을 기다리는 버튼(return | trade)
    // 고유 폼 목록(실명판만): [{ sc, key, label, type: 'p'|'b', arm? }]. 없으면 커스터마이징 버튼을 숨긴다.
    var FORMS = typeof o.forms === 'function' ? o.forms : null;
    function formList(type) {
      var L = []; try { L = FORMS ? FORMS() : []; } catch (e) { L = []; }
      return (Array.isArray(L) ? L : []).filter(function (x) { return x && x.type === type && C.create.cleanFormRef(x); }).slice(0, 60);
    }
    var deleteSelection = null;
    var back = 'home', state = null, view = 'start', make = null, pick = { B: null, P: null }, last = null, busy = false, numberInput = '', live = null;

    function el(tag, text, cls) {
      var e = doc.createElement(tag);
      if (text != null) e.textContent = String(text);
      if (cls) e.className = cls;
      return e;
    }
    function add(parent, child) { parent.appendChild(child); return child; }
    function button(parent, label, act, fn, cls) {
      var b = add(parent, el('button', label, cls || 'btn'));
      b.setAttribute('type', 'button');
      b.setAttribute('data-act', act);
      b.addEventListener('click', function () { if (!busy) fn(); });
      return b;
    }
    function clear() { while (rootEl.firstChild) rootEl.removeChild(rootEl.firstChild); }
    function fmt(v, d) { return typeof v === 'number' && Number.isFinite(v) ? (d != null ? v.toFixed(d) : String(v)) : '-'; }
    function cell(k, v) { return C.records.format(k, v); }
    function won(m) { return C.salary.wonText(m); }
    function contractNote(p) {
      var c = p.contract;
      if (!c) return '';
      if (c.kind === 'fa') return (c.ext ? ' · 비FA 다년 ' : ' · FA ') + c.years + '년 계약 ' + (state.seasonNo - c.start + 1) + '년차';
      if (c.kind === 'abroad') return ' · 해외 계약' + (c.years > 1 ? ' ' + c.years + '년 ' + (state.seasonNo - c.start + 1) + '년차' : '') + (c.optOut ? ' (옵트아웃)' : '');
      if (c.kind === 'rookie') return ' · 신인 계약';
      return '';
    }
    // 연봉 협상 카드: 매년(구단 제시액·내 요구액) 또는 FA(기간 세 가지). 고르면 바로 계약.
    var DEAL_TEXT = {
      accept: '구단 제시액에 도장을 찍었다.', up: '버틴 끝에 구단이 한발 물러섰다. 중간 금액에 합의.', same: '구단은 끝내 제시액을 고수했다. 그대로 사인.',
      bad: '협상이 길어지며 서로 감정이 상했다. 결국 제시액에 사인.', win: '연봉조정위원회가 내 손을 들어 줬다!', lose: '연봉조정에서 구단 안이 받아들여졌다.'
    };
    function dealCard(parent) {
      var o = state.offer;
      if (!o) {
        var d = state.deal;
        if (d && d.season === state.seasonNo) {
          var c0 = add(parent, el('div', null, 'card deal'));
          c0.setAttribute('data-act', 'deal-done');
          if (d.kind === 'abroad' || d.kind === 'market' || d.kind === 'return' || d.kind === 'trade') { doneMove(c0, d); return; }
          add(c0, el('p', d.kind === 'fa' ? (d.ext ? '비FA 다년계약' : d.ret ? '국내 복귀 계약' : d.moved ? 'FA 이적 계약' : 'FA 계약') : '연봉 협상', 'muted small'));
          add(c0, el('h3', d.kind === 'fa' ? teamName(d.team) + ' ' + d.years + '년 총액 ' + won(d.total) + ' (' + C.salary.breakdown(d) + ')' : '다음 시즌 연봉 ' + won(d.salary)));
          if (d.kind !== 'fa') add(c0, el('p', DEAL_TEXT[d.result] || '', 'small'));
        }
        return;
      }
      var card = add(parent, el('div', null, 'card deal'));
      card.setAttribute('data-act', 'deal-card');
      if (ART && ART.scene) add(card, ART.scene(doc, 'contract', state.player.look, T, { teamId:curTeam(), color: teams[curTeam()] ? teams[curTeam()].color : null }));
      var pickDeal = function (choice) {
        if (busy || state.offer!==o) return;
        try { var r = F.negotiate(state, choice); r.season = state.seasonNo; state.deal = r; persist(); } catch (e) { fail(e); return; }
        render();
      };
      var row = add(card, el('div', null, 'row'));
      if (o.kind === 'abroad' || o.kind === 'market') { moveOffers(card, o, pickDeal); return; }
      if (o.kind === 'fa') {
        if (o.options[0] && o.options[0].team) {   // v10 FA 시장: 원소속팀 포함 3~4개 구단 제안
          var TAG = { low: '헐값', fair: '적정가', over: '오버페이' };
          add(card, el('h3', 'FA 시장 · 구단 제안 ' + o.options.length + '개 중 하나를 고르세요'));
          add(card, el('p', '계약기간이 끝나는 시즌에 다시 FA 자격을 얻어요. 고르지 않고 진행하면 원소속팀과 계약해요.', 'muted small'));
          var col = add(card, el('div', null, 'fa-offers'));
          o.options.forEach(function (x) {
            var line = add(col, el('div', null, 'row fa-offer fa-' + x.tag));
            line.setAttribute('data-deal', x.id);
            add(line, el('p', (x.home ? '원소속팀 ' : '') + teamName(x.team) + ' · ' + x.years + '년 총액 ' + won(x.total) + ' (' + C.salary.breakdown(x) + ') · ' + (TAG[x.tag] || ''), 'small'));
            button(line, x.home ? '잔류' : '이적', 'deal-fa-' + x.id, function () { pickDeal(x.id); }, x.home ? 'btn primary' : 'btn');
          });
          return;
        }
        add(card, el('h3', (o.moved ? teamName(o.team) + ' 이적 FA 계약' : teamName(o.team) + ' 잔류 FA 계약') + ' · 기간을 고르세요'));
        add(card, el('p', '계약기간이 끝나는 시즌에 다시 FA 자격을 얻어요.', 'muted small'));
        var NAME = { short: '단기', std: '표준', long: '장기' };
        o.options.forEach(function (x) {
          var line = add(card, el('p', NAME[x.id] + ' ' + x.years + '년 · 총액 ' + won(x.total) + ' (' + C.salary.breakdown(x) + ')', 'small'));
          line.setAttribute('data-deal', x.id);
          button(row, NAME[x.id] + ' ' + x.years + '년', 'deal-fa-' + x.id, function () { pickDeal(x.id); }, x.id === 'std' ? 'btn primary' : 'btn');
        });
      } else {
        add(card, el('h3', '연봉 협상'));
        add(card, el('p', '올해 연봉 ' + won(o.prev) + ' → 구단 제시 ' + won(o.club) + ' · 내 요구 ' + won(o.ask), 'small'));
        button(row, '도장 찍는다', 'deal-accept', function () { pickDeal('accept'); }, 'btn primary');
        if (o.ask > o.club) button(row, '더 달라고 버틴다', 'deal-hold', function () { pickDeal('hold'); });
        if (o.ask > o.club && o.arb) button(row, '연봉조정 신청', 'deal-arb', function () { pickDeal('arb'); });
        if (o.ask > o.club) add(card, el('p', '버티면 중간 금액을 받을 수도, 구단 신뢰를 잃을 수도 있어요.' + (o.arb ? ' 연봉조정은 이기면 요구액, 지면 제시액이에요.' : ' 연봉조정은 3시즌을 채우면 신청할 수 있어요.'), 'muted small'));
      }
    }
    // v10 해외 제안(진출·만료 뒤 시장) 카드
    function lgName(lg) { return lg === 'kbo' ? '국내' : leagueLabel(lg); }
    function offerLine(x) { return (x.home ? '원소속팀 ' : '') + teamName(x.team) + ' · ' + x.years + '년 총액 ' + won(x.total) + ' (' + C.salary.breakdown(x) + ')' + (x.optOut ? ' · 옵트아웃' : ''); }
    function moveOffers(card, o, pickDeal) {
      var opts = o.options || [];
      if (o.kind === 'abroad') {
        add(card, el('h3', leagueLabel(o.league) + (o.rookie ? '에서 출발 · ' : ' 진출 · ') + (opts.length ? '구단 제안 ' + opts.length + '개' : '제안한 구단이 없어요')));
        add(card, el('p', opts.length ? '하나를 골라 계약하면 그 팀에서 시즌을 치르고 가을야구까지 갑니다. 옵트아웃이 없는 계약은 중간에 돌아오면 위약금이 있어요(추정).' : '이번에는 국내 구단에 남습니다.', 'muted small'));
      } else {
        add(card, el('h3', '해외 계약 만료 · 한·미·일 구단 제안 ' + opts.length + '개'));
        add(card, el('p', '하나를 골라 주세요. 국내 구단을 고르면 국내로 돌아갑니다.', 'muted small'));
      }
      var col = add(card, el('div', null, 'fa-offers'));
      opts.forEach(function (x) {
        var line = add(col, el('div', null, 'row fa-offer'));
        line.setAttribute('data-deal', x.id);
        add(line, el('p', (o.kind === 'market' ? '[' + lgName(x.lg) + '] ' : '') + offerLine(x), 'small'));
        button(line, '계약', 'deal-move-' + x.id, function () { pickDeal(x.id); }, 'btn');
      });
      if (o.kind === 'abroad' && !opts.length) {
        var r2 = add(card, el('div', null, 'row'));
        button(r2, '계속', 'deal-stay', function () { pickDeal('stay'); }, 'btn primary');
      }
    }
    function doneMove(c0, d) {
      if (d.kind === 'return') {
        add(c0, el('p', '국내 복귀', 'muted small'));
        add(c0, el('h3', teamName(d.team) + '(으)로 돌아왔다'));
        add(c0, el('p', d.penalty ? '남은 계약 ' + d.left + '시즌 위약금 ' + won(d.penalty) + '을 물었다.' : '위약금 없이 돌아왔다.', 'small'));
      } else if (d.kind === 'trade') {
        add(c0, el('p', '트레이드 요청', 'muted small'));
        add(c0, el('h3', d.ok ? '트레이드 성사: ' + teamName(d.team) + '(으)로 이적' : '구단이 트레이드 요청을 받아들이지 않았다'));
        if (!d.ok) add(c0, el('p', '구단·감독 신뢰가 조금 떨어졌다.', 'small'));
      } else if (d.result === 'stay') {
        add(c0, el('p', '해외 제안', 'muted small'));
        add(c0, el('h3', teamName(d.team) + '에 남았다'));
      } else {
        add(c0, el('p', d.lg === 'kbo' ? '국내 복귀 계약' : lgName(d.lg) + ' 계약', 'muted small'));
        add(c0, el('h3', teamName(d.team) + ' ' + d.years + '년 총액 ' + won(d.total) + ' (' + C.salary.breakdown(d) + ')' + (d.optOut ? ' · 옵트아웃' : '')));
      }
    }
    // v10 시즌 전: 국내 복귀(위약금 미리 보기)·트레이드 요청. 한 번 누르면 확인을 묻는다.
    function moveRow(parent) {
      if (!V10 || state.offer) return;
      var rp = typeof F.returnPreview === 'function' ? F.returnPreview(state) : null;
      var tp = typeof F.tradePreview === 'function' ? F.tradePreview(state) : null;
      if (!rp && !tp) { ask = null; return; }
      var box = add(parent, el('div', null, 'card'));
      box.setAttribute('data-act', 'move-row');
      if (ask === 'return' && rp) {
        add(box, el('p', rp.penalty ? '옵트아웃이 없고 계약이 ' + rp.left + '시즌 남아 위약금 ' + won(rp.penalty) + '을 물어요(추정). 그래도 ' + teamName(rp.home) + '(으)로 돌아갈까요?' : teamName(rp.home) + '(으)로 돌아갈까요? 위약금은 없어요.', 'small'));
        var ra = add(box, el('div', null, 'row'));
        button(ra, '돌아간다', 'return-yes', function () { ask = null; try { F.returnHome(state); if (state.deal) state.deal.season = state.seasonNo; persist(); } catch (e) { fail(e); return; } render(); }, 'btn primary');
        button(ra, '그만두기', 'return-no', function () { ask = null; render(); }, 'btn ghost');
        return;
      }
      if (ask === 'trade' && tp) {
        add(box, el('p', '구단에 트레이드를 요청할까요? 받아들여질 확률은 약 ' + Math.round(tp.chance * 100) + '%예요(추정). 거절되면 구단·감독 신뢰가 떨어져요. 한 시즌에 한 번만 할 수 있어요.', 'small'));
        var rt = add(box, el('div', null, 'row'));
        button(rt, '요청한다', 'trade-yes', function () { ask = null; try { F.tradeRequest(state); if (state.deal) state.deal.season = state.seasonNo; persist(); } catch (e) { fail(e); return; } render(); }, 'btn primary');
        button(rt, '그만두기', 'trade-no', function () { ask = null; render(); }, 'btn ghost');
        return;
      }
      ask = null;
      var r = add(box, el('div', null, 'row'));
      if (rp) button(r, '국내 복귀', 'return-home', function () { ask = 'return'; render(); });
      if (tp) button(r, '트레이드 요청', 'trade-ask', function () { ask = 'trade'; render(); });
      if (rp) add(box, el('p', rp.penalty ? '계약이 ' + rp.left + '시즌 남아 복귀하면 위약금 ' + won(rp.penalty) + '(추정)' : '지금 복귀하면 위약금 없음', 'muted small'));
    }
    // 연도별 연봉 표(기록실·커리어 결산)
    function salaryTable(parent, rows, act) {
      var list = rows.filter(function (r) { return typeof r.salary === 'number'; });
      if (!list.length) return null;
      var tb = add(parent, el('table', null, 'records salary'));
      tb.setAttribute('data-act', act);
      var tr = add(add(tb, el('thead')), el('tr'));
      ['시즌', '나이', '소속', '연봉', '계약'].forEach(function (h) { add(tr, el('th', h)); });
      var body = add(tb, el('tbody')), sum = 0;
      list.forEach(function (r) {
        sum += r.salary;
        var line = add(body, el('tr'));
        [r.season, r.age, rowTeam(r), won(r.salary), C.salary.contractLabel(r.contract)].forEach(function (c) { add(line, el('td', c)); });
      });
      add(parent, el('p', '통산 연봉 ' + won(sum), 'small'));
      return tb;
    }
    function teamName(id) { return teams[id] ? teams[id].name : ''; }
    function labelOf(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].label; return id || ''; }
    function posLabel(id) { return labelOf(T.positions, id); }
    function roleLabel(id) { return labelOf(T.pitchRoles, id); }
    function pitchLabel(id) { return labelOf(T.pitches.list, id); }

    function persist() {
      if (!store || !state) return;
      try { store.setItem(key, F.save(state)); } catch (e) { /* 저장 실패해도 진행은 계속 */ }
    }
    function loadSaved() {
      if (!store) return null;
      try { var s = store.getItem(key); return s ? F.load(s) : null; } catch (e) { return null; }
    }
    // 역대 선수 목록(커리어와 따로 저장). 읽을 때마다 항목을 검증한다.
    var LKEY = key + ':legends', teamIdList = A.teams().map(function (t) { return t.id; });
    function loadLegends() {
      if (!store) return [];
      try { return C.legacy.parseList(store.getItem(LKEY), T, teamIdList); } catch (e) { return []; }
    }
    function saveLegends(list) {
      if (!store) return false;
      try { store.setItem(LKEY, C.legacy.serializeList(list, T)); return true; } catch (e) { return false; }
    }
    // 역대 선수 시즌별 기록: 선수마다 따로(LKEY:rec:cid). 읽을 때 flow가 줄마다 다시 검사한다.
    function recKey(cid) { return LKEY + ':rec:' + cid; }
    function saveLegendRows(cid, role, records) {
      if (!store || !cid) return false;
      try { store.setItem(recKey(cid), C.save.serialize({ v: 2, role: role, rows: (records || []).slice(-T.records.maxSeasons) }, T)); return true; } catch (e) { return false; }
    }
    function loadLegendRows(L) {
      if (!store || !L || !L.cid || typeof F.cleanRows !== 'function') return null;
      try {
        var r = C.save.parse(store.getItem(recKey(L.cid)) || '', T);
        if (!r.ok || !r.value || !Array.isArray(r.value.rows)) return null;
        var rows = F.cleanRows(r.value.rows, L.role);
        return rows.length ? rows : null;
      } catch (e) { return null; }
    }
    function hasLegendRows(L) { try { return !!(store && L && L.cid && store.getItem(recKey(L.cid))); } catch (e) { return false; } }
    // 기록실·시즌 상세가 보는 대상: 지금 선수 또는 고른 역대 선수
    var legendSel = null;
    function recSrc() { return legendSel || { name: state.player.name, role: state.player.role, records: state.records }; }
    function fail(e) { busy = false; last = { error: String(e && e.message || e) }; go('error'); }
    function go(v) { view = v; render(); }

    function portrait(parent, look, size) {
      if (!ART) return null;
      var t = state && teams[state.stage === 'pro' ? curTeam() : state.player.teamId];
      var num = state ? state.player.number : make && make.number;
      return add(parent, ART.portrait(doc, look, T, { size: size || 96, teamId:t&&t.id, color: t ? t.color : '#2f7df6', number: num }));
    }

    // ---- 시작 ----
    function viewStart() {
      add(rootEl, el('h1', '선수 키우기'));
      add(rootEl, el('p', '고1 열여섯 살부터 시작해 고교 성적으로 드래프트를 받고 프로에서 한 시즌씩 성장합니다.', 'muted'));
      var label = add(rootEl, el('label', '선수 이름', 'field'));
      var input = add(label, el('input'));
      input.setAttribute('maxlength', String(F && F.NAME_MAX || 12));
      input.setAttribute('data-act', 'name');
      input.value = make ? make.name : '';
      input.addEventListener('input', function () { if (make) make.name = input.value; });
      add(rootEl, el('p', '어떤 선수로 시작할까요?', 'muted'));
      var row = add(rootEl, el('div', null, 'row'));
      [['B', '타자'], ['P', '투수'], ['TW', '투타 겸업']].forEach(function (r) {
        button(row, r[1], 'role-' + r[0], function () { startMake(r[0], input.value); });
      });
      var lg = loadLegends();
      if (lg.length) {
        var r2 = add(rootEl, el('div', null, 'row'));
        button(r2, '역대 선수 ' + lg.length + '명', 'legends', function () { back = 'start'; go('legends'); }, 'btn ghost');
        if (lg.some(function (x) { return x.hof; })) button(r2, '명예의 전당', 'hall', function () { back = 'start'; go('hall'); }, 'btn ghost');
      }
    }

    function startMake(role, name) {
      var look = {};
      LOOK.forEach(function (l) { look[l[0]] = 0; });
      make = {
        name: name || '', role: role, look: look,
        position: role === 'P' ? null : 'SS', prole: role === 'B' ? null : 'SP',
        number: role === 'B' ? 7 : role === 'P' ? 18 : 17,
        throws: 'R', bats: 'R', arm: 'over', form: {}, custom: false, heightBand: 2, buildBand: 1
      };
      numberInput = String(make.number);
      go('make');
    }

    // ---- 투타 방향·투구 폼·고유 폼 ----
    function viewStyle(m) {
      add(rootEl, el('h2', '투타 방향'));
      if (m.role !== 'B') { add(rootEl, el('p', '던지는 손', 'muted small')); choiceRow(rootEl, THROW_L, m.throws, 'throws-', function (id) { m.throws = id; }); }
      if (m.role !== 'P') { add(rootEl, el('p', '타석', 'muted small')); choiceRow(rootEl, BAT_L, m.bats, 'bats-', function (id) { m.bats = id; }); }
      if (m.role !== 'B') {
        add(rootEl, el('h2', '투구 폼'));
        choiceRow(rootEl, ARM_L, m.form.p ? null : m.arm, 'arm-', function (id) { m.arm = id; delete m.form.p; });   // 기본 폼을 고르면 고유 투구폼은 풀린다
      }
      var types = (m.role !== 'B' ? ['p'] : []).concat(m.role !== 'P' ? ['b'] : []);
      var lists = {}, any = false;
      if (FORMS) types.forEach(function (t) { lists[t] = formList(t); if (lists[t].length) any = true; });
      if (FORMS) {
        var r = add(rootEl, el('div', null, 'row'));
        button(r, m.custom ? '커스터마이징 닫기' : '커스터마이징', 'form-custom', function () { m.custom = !m.custom; render(); }, 'btn ghost');
      }
      types.forEach(function (t) {
        var f = m.form[t];
        if (f) add(rootEl, el('p', (t === 'p' ? '투구폼: ' : '타격폼: ') + f.label + ' 고유 폼' + (t === 'p' && f.arm ? ' (' + labelOf(ARM_L, f.arm) + ')' : ''), 'chip'));
      });
      if (!FORMS || !m.custom) return;
      if (!any) { add(rootEl, el('p', '고유 폼을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.', 'muted small')); return; }
      add(rootEl, el('p', '고유 폼이 있는 선수의 폼을 그대로 써요. 던지는 손·타석 방향은 위에서 고른 대로 따라요.', 'muted small'));
      types.forEach(function (t) {
        if (!lists[t].length) return;
        add(rootEl, el('p', t === 'p' ? '고유 투구폼' : '고유 타격폼', 'muted small'));
        var row = add(rootEl, el('div', null, 'row'));
        lists[t].forEach(function (x, i) {
          var on = m.form[t] && m.form[t].sc === x.sc && m.form[t].key === x.key;
          var label = x.label + (t === 'p' && x.arm ? ' · ' + labelOf(ARM_L, x.arm) : '');
          button(row, label, 'form-' + t + '-' + i, function () {
            if (on) delete m.form[t];
            else { m.form[t] = C.create.cleanFormRef(x); if (t === 'p' && m.form[t].arm) m.arm = m.form[t].arm; }
            render();
          }, on ? 'btn primary' : 'btn');
        });
        if (m.form[t]) button(add(rootEl, el('div', null, 'row')), '기본 폼으로', 'form-' + t + '-clear', function () { delete m.form[t]; render(); });
      });
    }
    function styleLine(p) {
      var parts = [];
      if (p.role !== 'B') parts.push(labelOf(THROW_L, p.throws || 'R') + ' ' + labelOf(ARM_L, p.arm || 'over'));
      if (p.role !== 'P') parts.push(labelOf(BAT_L, p.bats || 'R'));
      var f = p.form || {};
      if (f.p) parts.push('투구폼: ' + f.p.label + ' 고유 폼');
      if (f.b) parts.push('타격폼: ' + f.b.label + ' 고유 폼');
      return parts.join(' · ');
    }

    // ---- 선수 만들기 ----
    function choiceRow(parent, list, cur, prefix, onPick, cosmetic) {
      var row = add(parent, el('div', null, 'row'));
      list.forEach(function (x) {
        var b = button(row, x.label, prefix + x.id, function () { onPick(x.id); render(); }, x.id === cur ? 'btn primary' : 'btn');
        if (cosmetic) {
          b.setAttribute('aria-pressed', x.id === cur ? 'true' : 'false');
          b.setAttribute('style', 'min-height:44px' + (x.id === cur ? ';outline:2px solid #e9c46a;outline-offset:-2px;font-weight:800' : ''));
        }
      });
    }
    var HEIGHT_BANDS = ['170cm 미만', '170~179cm', '180~189cm', '190~199cm', '200cm 이상'];
    var BUILD_BANDS = ['마름', '보통', '건장', '뚱뚱'];
    function bodyOptions(labels) { return labels.map(function (label, id) { return { label: label, id: id }; }); }
    function bodyPreview(parent, m) {
      if (typeof doc.createElementNS !== 'function') return;
      var svg = doc.createElementNS('http://www.w3.org/2000/svg','svg');
      add(parent, svg);
      svg.setAttribute('viewBox','0 0 88 124'); svg.setAttribute('width','80'); svg.setAttribute('height','112');
      svg.setAttribute('role','img'); svg.setAttribute('aria-label','체격: ' + HEIGHT_BANDS[m.heightBand] + ' · ' + BUILD_BANDS[m.buildBand]);
      svg.setAttribute('data-act','body-preview');
      var silhouette = add(svg, doc.createElementNS('http://www.w3.org/2000/svg','path'));
      silhouette.setAttribute('d','M36 24a8 8 0 1 1 16 0 8 8 0 0 1-16 0z M39 33h10l9 4 8 24-6 2-8-18 1 14 2 38h-9l-2-29-2 29h-9l2-38 1-14-8 18-6-2 8-24z');
      silhouette.setAttribute('fill','currentColor');
      silhouette.setAttribute('transform','translate(44 97) scale(' + [.90,1,1.09,1.20][m.buildBand] + ' ' + [.93,.97,1,1.08,1.13][m.heightBand] + ') translate(-44 -97)');
    }
    function viewBody(m) {
      add(rootEl, el('h2', '신장과 체형'));
      add(rootEl, el('p', '경기 모델의 외형만 바뀝니다. 능력치에는 영향이 없어요.', 'muted small'));
      add(rootEl, el('p', '신장', 'muted small'));
      choiceRow(rootEl, bodyOptions(HEIGHT_BANDS), m.heightBand, 'height-', function (id) { m.heightBand = id; }, true);
      add(rootEl, el('p', '체형', 'muted small'));
      choiceRow(rootEl, bodyOptions(BUILD_BANDS), m.buildBand, 'build-', function (id) { m.buildBand = id; }, true);
    }
    function viewMake() {
      var m = make;
      add(rootEl, el('h1', (F.cleanName(m.name) || '신인') + ' · ' + ROLE[m.role]));
      var top = add(rootEl, el('div', null, 'head'));
      portrait(top, m.look, 96);
      bodyPreview(top, m);
      viewBody(m);
      if (m.role !== 'P') {
        add(rootEl, el('h2', '포지션'));
        choiceRow(rootEl, T.positions, m.position, 'pos-', function (id) { m.position = id; });
      }
      if (m.role !== 'B') {
        add(rootEl, el('h2', '희망 보직'));
        add(rootEl, el('p', '팀 사정에 따라 시즌마다 다른 보직을 맡을 수 있어요.', 'muted small'));
        var list = m.role === 'TW' ? T.pitchRoles.filter(function (r) { return r.id === 'SP' || r.id === 'OP'; }) : T.pitchRoles;
        var groups = [];
        list.forEach(function (r) { if (groups.indexOf(r.group) < 0) groups.push(r.group); });
        groups.forEach(function (g) {
          add(rootEl, el('p', g, 'muted small'));
          choiceRow(rootEl, list.filter(function (r) { return r.group === g; }), m.prole, 'prole-', function (id) { m.prole = id; });
        });
      }
      if (V10 && F.quickSeason) {
        var choice = add(rootEl, el('label', null, 'card'));
        choice.style.cssText = 'display:flex;align-items:flex-start;gap:10px;cursor:pointer';
        var check = add(choice, el('input'));
        check.setAttribute('type', 'checkbox'); check.setAttribute('data-act', 'quick-mode');
        check.style.cssText = 'margin:4px 2px 0;inline-size:18px;block-size:18px;flex:none;accent-color:#ffd23f';
        check.checked = m.quickMode === true;
        check.addEventListener('change', function () { m.quickMode = check.checked; });
        var copy = add(choice, el('span'));
        add(copy, el('b', '퀵 모드'));
        add(copy, el('div', '한 번에 다음 시즌으로 넘어갑니다. 우승 결정전에서만 멈춥니다.', 'muted small'));
      }
      viewStyle(m);
      add(rootEl, el('h2', '외모'));
      var looks = add(rootEl, el('div', null, 'looks'));
      LOOK.forEach(function (l) {
        var opts = T.look[l[0]], row = add(looks, el('div', null, 'row look'));
        add(row, el('span', l[1], 'muted'));
        button(row, '◀', 'look-' + l[0] + '-prev', function () { m.look[l[0]] = (m.look[l[0]] + opts.length - 1) % opts.length; render(); }, 'btn mini');
        var cur = opts[m.look[l[0]]];
        add(row, el('b', typeof cur === 'string' ? (m.look[l[0]] + 1) + ' / ' + opts.length : cur.label));
        button(row, '▶', 'look-' + l[0], function () { m.look[l[0]] = (m.look[l[0]] + 1) % opts.length; render(); }, 'btn mini');
      });
      add(rootEl, el('h2', '등번호'));
      var label = add(rootEl, el('label', T.numbers.min + '~' + T.numbers.max + '번 (입단하는 팀의 영구 결번이면 그때 다시 고릅니다)', 'field'));
      var input = add(label, el('input'));
      input.setAttribute('inputmode', 'numeric'); input.setAttribute('maxlength', '2'); input.setAttribute('data-act', 'number');
      input.value = numberInput;
      input.addEventListener('input', function () { numberInput = input.value; });
      var row = add(rootEl, el('div', null, 'row'));
      button(row, '이 선수로 시작', 'make-go', function () {
        numberInput = input.value;
        var n = C.create.cleanNumber(Number(String(numberInput).trim()), T);
        if (n == null || String(numberInput).trim() === '') { last = { warn: '등번호는 ' + T.numbers.min + '~' + T.numbers.max + ' 사이 숫자로 적어 주세요.' }; render(); return; }
        m.number = n;
        state = F.newCareer({ name: m.name, quickMode: V10 && m.quickMode === true, role: m.role, position: m.position, prole: m.prole, number: n, look: m.look, throws: m.throws, bats: m.bats, arm: m.arm, form: m.form, heightBand: m.heightBand, buildBand: m.buildBand, seed: o.seed, retired: C.legacy.retiredMap(loadLegends(), teamIdList) });
        pick = { B: null, P: null }; last = null;
        go('type');
      }, 'btn primary');
      button(row, '처음으로', 'back', function () { make = null; last = null; go('start'); });
      if (last && last.warn) add(rootEl, el('p', last.warn, 'warn'));
    }

    // ---- 성장 방향 고르기 ----
    function statList(parent, p) {
      var ul = add(parent, el('ul', null, 'stats'));
      Object.keys(p.stats).forEach(function (k) {
        var li = add(ul, el('li'));
        add(li, el('span', STAT[k] || k));
        add(li, el('b', k === 'velo' ? p.stats[k] + 'km/h' : C.create.ratingStat(k,p.stats[k],T)));
      });
    }
    function pitchList(parent, p) {
      if (!p.pitches || !p.pitches.length) return;
      add(parent, el('p', '구종: ' + p.pitches.map(function (x) { return pitchLabel(x.id) + ' ' + x.lv + (x.off ? '(안 씀)' : ''); }).join(' · '), 'muted small'));
    }
    function typeButtons(parent, side, rec, prefix, onPick, cur) {
      var row = add(parent, el('div', null, 'row col'));
      T.types[side].forEach(function (t) {
        var isRec = t.id === rec, on = t.id === cur;
        var b = button(row, (on ? '✔ ' : '') + t.label + (isRec ? ' (추천)' : ''), prefix + t.id, function () { onPick(t.id); }, on ? 'btn gold on' : 'btn');
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    function viewType() {
      var p = state.player;
      add(rootEl, el('h1', p.name));
      add(rootEl, el('p', ROLE[p.role] + ' · 종합 ' + F.ovr(state), 'muted'));
      add(rootEl, el('p', styleLine(p), 'muted small style-line'));
      portrait(rootEl, p.look, 80);
      statList(rootEl, p);
      pitchList(rootEl, p);
      // v10 실명판: 주사위로 시작 능력치를 다시 굴린다(횟수 제한 없음, 확정 전까지). 추천 방향도 새 능력치로 다시 계산된다.
      if (V10 && typeof F.rerollStats === 'function' && !p.typeFixed) {
        button(rootEl, '🎲 시작 능력치 다시 굴리기', 'type-dice', function () {
          if (state.player.typeFixed) return;
          try { F.rerollStats(state); } catch (e) { fail(e); return; }
          pick = { B: null, P: null };
          render();
        }, 'btn');
      }
      add(rootEl, el('p', '성장 방향은 한 번 정하면 바꿀 수 없어요. 능력치에 맞는 방향을 추천해 드립니다.', 'muted'));
      // 추천은 표시만 한다. 직접 고르고 '확정'을 눌러야 정해진다(빈 선택으로 추천이 자동 적용되던 문제 수정).
      add(rootEl, el('p', '방향을 고른 뒤 아래 확정 버튼을 눌러 주세요.', 'muted small'));
      var setPick = function (k) { return function (id) { pick[k] = id; render(); }; };
      if (p.role === 'TW') {
        add(rootEl, el('h2', '타격'));
        typeButtons(rootEl, 'B', p.recommendedType, 'type-B-', setPick('B'), pick.B);
        add(rootEl, el('h2', '투구'));
        typeButtons(rootEl, 'P', p.recommendedPtype, 'type-P-', setPick('P'), pick.P);
      } else typeButtons(rootEl, p.role, p.recommendedType, 'type-', setPick('B'), pick.B);
      var ready = p.role === 'TW' ? !!(pick.B && pick.P) : !!pick.B;
      var go1 = button(rootEl, '이 방향으로 확정', 'type-go', function () {
        if (!ready || state.player.typeFixed) return;
        try { F.chooseType(state, p.role === 'TW' ? { B: pick.B, P: pick.P } : pick.B); } catch (e) { fail(e); return; }
        persist(); go('home');
      }, 'btn primary');
      go1.disabled = !ready;
    }

    // ---- 홈 ----
    function curTeam() { return typeof F.myTeam === 'function' ? F.myTeam(state) : state.player.teamId; }
    function myRecord() {
      var me = curTeam(), rows = F.standings(state);
      for (var i = 0; i < rows.length; i++) if (rows[i].team === me) return rows[i];
      return null;
    }
    // 미국 구단의 지구 이름(예: 'AL 동부'). 지구가 없는 리그는 빈 문자열
    var DIV_KO = { E: '동부', C: '중부', W: '서부' };
    function divName(id) { var t = teams[id]; return t && t.league && t.div ? t.league + ' ' + (DIV_KO[t.div] || t.div) : ''; }
    function leagueLabel(id) { return T.abroad && T.abroad.leagues[id] ? T.abroad.leagues[id].label : ''; }
    function whereOf(p) { return p.abroad ? leagueLabel(p.abroad.league) + (p.abroad.team && teams[p.abroad.team] ? ' ' + teamName(p.abroad.team) : '') : teamName(p.teamId); }
    // 시즌 중 이적이면 'A→B (토탈)'
    function rowTeam(r) {
      if (r.league) return r.team && teams[r.team] ? teamName(r.team) : leagueLabel(r.league);
      var ts = C.records.rowTeams(r);
      return ts.length > 1 ? ts.map(teamName).join('→') + ' (토탈)' : teamName(ts[0] || r.team);
    }
    function groupOf(prole) { for (var i = 0; i < T.pitchRoles.length; i++) if (T.pitchRoles[i].id === prole) return T.pitchRoles[i].group; return ''; }
    function roleLine(p) {
      var parts = [ROLE[p.role]];
      if (p.role !== 'P' && p.position) parts.push(posLabel(p.position) + ((p.positions || []).length > 1 ? ' (가능: ' + p.positions.map(posLabel).join(', ') + ')' : ''));
      if (p.role !== 'B') parts.push(roleLabel(p.prole) + (p.prefRole && p.prefRole !== p.prole ? ' (희망 ' + roleLabel(p.prefRole) + ')' : ''));
      return parts.join(' · ');
    }
    // 우승: 리그마다 한 줄. 왼쪽에 심벌 하나(국내 🏆·일본 🏅·미국 💍)와 '우승 N회', 오른쪽에 우승 시즌과 그때 소속팀.
    //  list: [{ season, league, team }] (기록실 줄 또는 역대 선수 champList). 목록이 없는 예전 저장은 횟수만 '기록 없음'으로.
    var CUPS = [['kr', '🏆', '국내'], ['jp', '🏅', '일본'], ['us', '💍', '미국']];
    function champsOf(records) {
      return (records || []).filter(function (r) { return r.champ; }).map(function (r) { return { season: r.season, league: r.league || null, team: r.team || null }; });
    }
    function trophyRow(t, lg, cup, label, yrs) {
      var row = add(t, el('div', null, 'trophy-row'));
      row.setAttribute('data-league', lg);
      add(row, el('span', cup, 'cup'));
      add(row, el('span', label, 'cnt'));
      add(row, el('span', yrs, 'muted small yrs'));
      return row;
    }
    function trophies(parent, list, n) {
      var t = add(parent, el('div', null, 'trophies'));
      t.setAttribute('data-champs', String(n));
      var known = Array.isArray(list) ? list : [];
      CUPS.forEach(function (c) {
        var mine = known.filter(function (x) { return (x.league || 'kr') === c[0]; });
        if (!mine.length) return;
        trophyRow(t, c[0], c[1], c[2] + ' 우승 ' + mine.length + '회', mine.map(function (x) {
          return x.season + '번째 시즌 ' + (teamName(x.team) || (x.league ? leagueLabel(x.league) : '') || '-');
        }).join(' · '));
      });
      if (n > known.length) trophyRow(t, 'old', '🏆', (known.length ? '그 밖의 우승 ' : '우승 ') + (n - known.length) + '회', '기록 없음');
      return t;
    }
    // 통산 합계 표(정규시즌·가을야구 각각). blocks: { bat, pit } 합계
    var TOT_COLS = {
      B: ['g', 'pa', 'h', 'hr', 'rbi', 'sb', 'avg', 'obp', 'slg', 'ops', 'babip', 'wrcPlus', 'war'],
      P: ['g', 'gs', 'w', 'l', 'sv', 'hld', 'ip', 'so', 'era', 'whip', 'k9', 'kbb', 'fip', 'war']
    };
    function totalsTable(parent, role, title, blocks, act) {
      C.records.sides(role).forEach(function (side) {
        var b = side === 'P' ? blocks.pit : blocks.bat, cols = TOT_COLS[side];
        if (!b || !(side === 'P' ? b.g || b.outs : b.pa)) return;
        add(parent, el('h3', title + (role === 'TW' ? (side === 'P' ? ' · 투구' : ' · 타격') : '')));
        var wrap = add(parent, el('div', null, 'scroll'));
        var tb = table(wrap, cols.map(function (k) { return C.records.label(k, side); }), [cols.map(function (k) { return cell(k, k === 'ip' && typeof b.outs === 'number' ? Math.floor(b.outs / 3) + (b.outs % 3) / 10 : b[k]); })]);
        tb.setAttribute('data-act', act + '-' + side);
      });
    }
    // ---- 특성 슬롯(육각형 3+1): 특성 3칸(종합 70·80·85) + 고유 기술 1칸 ----
    var SVGNS = 'http://www.w3.org/2000/svg';
    function hexSvg(size, kind, text) {   // kind: 'empty' | 'trait' | 'unique' | 'uq-empty'
      var s = doc.createElementNS(SVGNS, 'svg');
      s.setAttribute('width', String(size)); s.setAttribute('height', String(Math.round(size * 1.1))); s.setAttribute('viewBox', '0 0 100 110');
      var g = doc.createElementNS(SVGNS, 'polygon');
      g.setAttribute('points', '50,4 94,29 94,81 50,106 6,81 6,29');
      var fill = kind === 'trait' ? '#e2bd5c' : kind === 'unique' ? '#0d0d0f' : 'rgba(0,0,0,.25)';
      var stroke = kind === 'trait' ? '#4d3a10' : kind === 'unique' || kind === 'uq-empty' ? '#e2bd5c' : '#5d8c91';
      g.setAttribute('fill', fill); g.setAttribute('stroke', stroke); g.setAttribute('stroke-width', '5');
      if (kind === 'empty' || kind === 'uq-empty') g.setAttribute('stroke-dasharray', '9 7');
      s.appendChild(g);
      if (text) {
        var t = doc.createElementNS(SVGNS, 'text');
        t.setAttribute('x', '50'); t.setAttribute('y', '66'); t.setAttribute('text-anchor', 'middle');
        t.setAttribute('font-size', text.length > 2 ? '26' : '34'); t.setAttribute('font-weight', '700');
        t.setAttribute('fill', kind === 'trait' ? '#2b2110' : kind === 'unique' || kind === 'uq-empty' ? '#e2bd5c' : '#8fc3c9');
        t.textContent = text;
        s.appendChild(t);
      }
      return s;
    }
    function traitIcon(name, size) {
      var n = null;
      if (TRI) { try { n = TRI(name, size); } catch (e) { n = null; } }
      return n || hexSvg(size, 'trait', name.slice(0, 1));
    }
    function uniqueSkill(p) {
      var cat = A.skillCatalog();
      return (p.skills || []).filter(function (id) { return C.perks ? C.perks.active(C.perks.find(cat,id),p) : cat.some(function (c) { return c.id === id && c.unique; }); })[0] || null;
    }
    function traitSlots(parent, p) {
      var info = F.traitInfo ? F.traitInfo(state) : null;
      if (!info || !info.on) return null;
      var row = add(parent, el('div', null, 'trait-slots'));
      row.setAttribute('data-act', 'trait-slots');
      var tip = el('p', null, 'muted small trait-tip');
      function slot(node, label, text, act) {
        var b = add(row, el('button', null, 'trait-slot'));
        b.setAttribute('type', 'button'); b.setAttribute('data-act', act); b.setAttribute('title', text);
        add(b, node);
        add(b, el('span', label));
        b.addEventListener('click', function () { tip.textContent = text; });
        return b;
      }
      info.thresholds.forEach(function (t, i) {
        var n = info.have[i];
        if (n) slot(traitIcon(n, 34), n, n + ': ' + info.desc(n), 'trait-' + i);
        else slot(hexSvg(34, 'empty', String(t)), '종합 ' + t, '종합 ' + t + '을 처음 넘으면 특성 하나를 고를 수 있어요.', 'trait-' + i);
      });
      add(row, el('i', null, 'trait-gap'));
      var native=typeof F.nativeUnique==='function'?F.nativeUnique(state):null;
      var nativeIcon=function(){var icon=null;try{if(typeof o.nativeSkillIcon==='function')icon=o.nativeSkillIcon(34);}catch(e){}if(icon){icon.removeAttribute('data-t');icon.setAttribute('aria-hidden','true');}return icon||hexSvg(34,'unique','★');};
      var uq = uniqueSkill(p);
      if(native)slot(nativeIcon(),native,'고유 기술 · '+native+': '+(typeof o.nativeSkillDesc==='function'?o.nativeSkillDesc(native):''),'trait-unique');
      else if (uq&&!state.nativeUnique) slot(nativeIcon(), '고유 기술', A.skillLabel(uq, p.name) + ': ' + (C.perks ? C.perks.modsText(C.perks.find(A.skillCatalog(),uq),p) : A.skillTooltip(uq)), 'trait-unique');
      else slot(hexSvg(34, 'uq-empty', '★'), '고유 기술', '시즌 결산에서 최고 종합 90 이상, 또는 최고 종합 85 이상과 우승을 모두 달성하면 기존 선수의 고유 기술 후보 중 하나를 골라요.', 'trait-unique');
      add(parent, tip);
      return info;
    }
    // 고를 특성이 있으면 후보 카드(홈 맨 위)
    function traitPick(parent) {
      var info = F.traitInfo ? F.traitInfo(state) : null;
      if (!info || !info.on || !info.pending || !info.offer.length) return;
      var t = info.thresholds[info.have.length];
      var card = add(parent || rootEl, el('div', null, 'card notice trait-pick'));
      add(card, el('h3', '특성 선택'));
      add(card, el('p', '종합 ' + t + ' 달성! 특성 하나를 골라 주세요.', 'muted small'));
      info.offer.forEach(function (o, i) {
        var b = add(card, el('button', null, 'trait-opt'));
        b.setAttribute('type', 'button'); b.setAttribute('data-act', 'trait-pick-' + i);
        add(b, traitIcon(o.name, 40));
        var tx = add(b, el('span'));
        add(tx, el('b', o.name));
        add(tx, el('small', o.desc));
        b.addEventListener('click', function () {
          if (busy) return;
          if (F.pickTrait(state, o.name)) { persist(); render(); }
        });
      });
    }
    function profile(p) {
      var head = add(rootEl, el('div', null, 'head'));
      portrait(head, p.look, 72);
      var box = add(head, el('div'));
      add(box, el('h1', p.name + ' #' + p.number));
      var where = state.stage === 'hs' ? '고교 ' + state.hs.grade + '학년' : whereOf(p);
      add(box, el('p', where + ' · ' + p.age + '세 · ' + roleLine(p), 'muted'));
      add(box, el('p', styleLine(p), 'muted small style-line'));
      var physique = [HEIGHT_BANDS[p.heightBand], BUILD_BANDS[p.buildBand]].filter(Boolean);
      if (physique.length) add(box, el('p', physique.join(' · '), 'muted small'));
      traitSlots(box, p);
      add(box, el('p', '종합 ' + F.ovr(state), 'big'));
      var ch = state.records.filter(function (r) { return r.champ; }).length;
      if (ch) trophies(box, champsOf(state.records), ch);
      var life = p.life || {};
      if (life.married || life.children) add(box, el('p', (life.married ? '기혼' : '') + (life.children ? (life.married ? ' · ' : '') + '자녀 ' + life.children + '명' : ''), 'muted small'));
      if (state.stage === 'pro' && typeof p.salary === 'number') add(box, el('p', '연봉 ' + won(p.salary) + contractNote(p), 'muted small salary'));
      if (p.moving) add(box, el('p', p.moving.to === 'home' ? '시즌이 끝나면 국내로 복귀' : '시즌이 끝나면 ' + leagueLabel(p.moving.to) + ' 진출', 'warn'));
      statList(rootEl, p);
      pitchList(rootEl, p);
      if (p.skills && p.skills.length) {
        var sk = add(rootEl, el('div', null, 'skills'));
        p.skills.forEach(function (id) {
          var ability=C.perks&&C.perks.find(A.skillCatalog(),id);
          var detail = ability ? (C.perks.active(ability,p) ? C.perks.modsText(ability,p) : '현재 적용 조건을 충족하지 않아요.') : A.skillTooltip(id);
          var chip = add(sk, el('span', A.skillLabel(id, p.name), 'chip'));
          chip.setAttribute('title', detail);
          add(sk, el('p', detail, 'muted small'));
        });
      }
    }
    function statusList() {
      var st = add(rootEl, el('ul', null, 'status'));
      Object.keys(STATUS).forEach(function (k) {
        var li = add(st, el('li'));
        add(li, el('span', STATUS[k]));
        add(li, el('b', fmt(state.status[k])));
      });
    }
    // Career perks: explicit confirmation, one transaction per catalog item and career.
    var perkAsk=null, perkMessage='';
    function savePerkUpdate(before) {
      try {
        if (!store) throw new Error('no storage');
        store.setItem(key,F.save(state)); return true;
      } catch(e) { state=before; perkMessage='저장할 수 없어서 변경을 취소했어요.'; return false; }
    }
    function perkParks() {
      var rows=typeof o.perkParks==='function' ? o.perkParks() : [];
      return Array.isArray(rows)?rows.filter(function(p){return p&&typeof p.id==='string'&&typeof p.name==='string';}):[];
    }
    function perkParkLabel(id,rows) {
      var n=rows.filter(function(p){return p.id===id;})[0];
      return n ? n.name+' ('+n.id+')' : id||'미지정';
    }
    var perkPreview=null;
    function placementPreview(parent, park, ids) {
      var f=add(parent,el('figure',null,'card')), svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');
      add(f,svg);svg.setAttribute('viewBox','0 0 320 170');svg.setAttribute('width','100%');
      svg.setAttribute('role','img');svg.setAttribute('aria-label',park+' 자산 배치 개념도');
      function shape(tag, attrs) {
        var v=add(svg,doc.createElementNS('http://www.w3.org/2000/svg',tag));
        Object.keys(attrs).forEach(function(k){v.setAttribute(k,attrs[k]);});return v;
      }
      shape('rect',{x:0,y:0,width:320,height:170,fill:'#132c38',rx:8});
      if(park==='oracle')shape('path',{d:'M180 0 H320 V100 L238 55 180 40 Z',fill:'#35657f'});
      shape('path',{d:'M160 146 L59 71 Q160 7 261 71 Z',fill:'#397c60',stroke:'#ffe09b','stroke-width':3});
      shape('path',{d:'M160 146 134 128 160 109 186 128 Z',fill:'#bb8e64'});
      if(ids.indexOf('house')!==-1){shape('rect',{x:78,y:45,width:24,height:13,fill:'#d0a87b'});shape('path',{d:'M74 46 L90 36 106 46 Z',fill:'#d4817d'});}
      if(ids.indexOf('house_villa')!==-1){shape('rect',{x:43,y:52,width:27,height:11,fill:'#d9cab0'});shape('path',{d:'M40 53 L56 43 73 53 Z',fill:'#477c61'});}
      if(ids.indexOf('house_modern')!==-1){shape('rect',{x:110,y:34,width:23,height:15,fill:'#c9d5d9'});shape('rect',{x:111,y:38,width:21,height:7,fill:'#597786'});}
      if(ids.indexOf('tower_brick')!==-1){shape('rect',{x:229,y:14,width:11,height:22,fill:'#885d54'});shape('path',{d:'M233 17 v16',stroke:'#d2a58b'});}
      if(ids.indexOf('tower_glass')!==-1){shape('rect',{x:176,y:4,width:12,height:31,fill:'#345a77'});shape('path',{d:'M180 6 v27 m4 -27 v27',stroke:'#8bd0e4'});}
      if(ids.indexOf('tower')!==-1){var x=park==='oracle'?143:202;shape('rect',{x:x,y:9,width:12,height:26,fill:'#a8d9e5'});shape('path',{d:'M'+(x+3)+' 12 v18 m5 -18 v18',stroke:'#668399'});}
      if(ids.indexOf('yacht')!==-1){shape('path',{d:'M245 40 H272 L267 46 H250 Z M257 17 V38 H269 Z',fill:'#fff3d9'});shape('path',{d:'M244 49 H271',stroke:'#d8f4fd'});}
      if(ids.indexOf('gt')!==-1){
        shape('path',{d:'M226 57 L230 51 L237 50 L242 46 H249 L255 51 L262 53 L264 58 Z',fill:'#e5ba70',stroke:'#212836'});
        shape('circle',{cx:234,cy:57,r:2.1,fill:'#111827'});shape('circle',{cx:257,cy:57,r:2.1,fill:'#111827'});
      }
      if(park==='gwangju'&&ids.indexOf('car')!==-1){
        shape('rect',{x:209,y:37,width:39,height:16,fill:'#162953',stroke:'#91dcff'});
        shape('path',{d:'M217 36 v-5 l7-3 4-4 h8 l3 4 4 2 v6z',fill:'#dedee5'});
        shape('circle',{cx:222,cy:35,r:2.4,fill:'#111827'});shape('circle',{cx:238,cy:35,r:2.4,fill:'#111827'});
      }
      add(f,el('figcaption','배치 미리보기 · 구장 선택이나 경기 진행을 바꾸지 않아요.','muted small'));
    }
    var compactProperty=false, propertyDetails=null;
    function propertyListing(card,i,loc,parks,stored) {
      var area=parks.filter(function(p){return p.id===loc;})[0];
      card.setAttribute('class','card listing-card');
      var body=add(card,el('div',null,'listing-heading'));
      var film=add(body,el('div',null,'listing-thumb '+(C.perks.isHouse(i.id)?'listing-house':'listing-tower')));
      film.setAttribute('aria-hidden','true');
      var content=add(body,el('div',null,'listing-info'));
      add(content,el('p',C.perks.isHouse(i.id)?'주거용 · 주택':'상업용 · 건물','listing-tag'));
      add(content,el('h3',i.label));
      add(content,el('p',loc?(area&&area.city?area.city+' · ':'')+perkParkLabel(loc,parks):stored?'현재 구장에 표시되지 않아요.':'구장 인근 · 매물 위치 선택','muted small'));
      add(content,el('strong',won(i.cost),'listing-price'));
      return content;
    }
    function perksView() {
      var P=C.perks;
      var w=P.wallet(state), hidden=P.clean(state.perks).storedHouses||[], parks=perkParks(), parkIds=parks.map(function(p){return p.id;});
      add(rootEl,el('h1','내 자산'));
      add(rootEl,el('p','게임에서 번 연봉과 광고비만 사용해요. 실제 결제는 없어요.','muted'));
      add(rootEl,el('p','사용 가능 '+won(w.balance)+' · 누적 연봉 '+won(w.earned)+(w.ads?' · 광고 '+won(w.ads):'')+' · 사용 '+won(w.spent),'chip'));
      var listBtn=button(rootEl,compactProperty?'매물 카드로 보기':'기존 목록으로 보기','perk-view-toggle',function(){compactProperty=!compactProperty;propertyDetails=null;perkAsk=null;render();},'btn ghost listing-toggle');
      if(!compactProperty)add(rootEl,el('h2','구장 주변 매물','listing-title'));
      if(perkMessage) { var msg=add(rootEl,el('p',perkMessage,'notice')); msg.setAttribute('role','status'); }
      P.items.forEach(function(i){
        var card=add(rootEl,el('article',null,'card'));
        var have=w.owned.indexOf(i.id)!==-1, stored=hidden.indexOf(i.id)!==-1, askHere=perkAsk===i.id;
        var housePark=typeof o.perkHomePark==='function'?o.perkHomePark(state):null;
        var property=P.isProperty(i.id), placeable=P.isPlaceable(i.id)&&!property, loc=property?housePark:P.location(state.perks,i.id), legacy=have&&placeable&&!loc;
        var allowedParks=i.id==='gt'?parks.filter(function(p){return p.id!=='gwangju';}):parks;
        var allowedIds=i.id==='gt'?allowedParks.map(function(p){return p.id;}):parkIds;
        var styled=property&&!compactProperty;
        if(styled) propertyListing(card,i,stored?null:loc,parks,stored);
        else { add(card,el('h3',i.label+' · '+won(i.cost))); add(card,el('p',i.text,'muted small')); }
        if(styled&&!askHere&&!have&&state.stage==='pro'){
          var details=propertyDetails===i.id;
          button(card,details?'매물 상세 닫기':'매물 상세','perk-details-'+i.id,function(){propertyDetails=details?null:i.id;render();},'btn ghost listing-details');
          if(!details)return;
          add(card,el('p',i.text,'muted small'));
        }
        if(have) add(card,el('p','보유 중'+(stored?' · 수납 중':(property||placeable||i.id==='yacht'||i.id==='car')?' · '+perkParkLabel(loc,parks):''),'chip'));
        if(have&&P.isHouse(i.id)){
          var action='perk-storage-'+i.id;
          var toggle=button(card,stored?'구장에 다시 표시':'수납',action,function(){
            var before=Object.assign({},state);
            perkMessage='';
            if(P.storeHouse(state,i.id,!stored)&&savePerkUpdate(before)){
              perkMessage=i.label+(stored?' · 홈구장에 다시 표시합니다.':' · 수납했어요. 보유 상태는 그대로예요.');
              if(!stored&&perkPreview===i.id)perkPreview=null;
            }
            render();
            var next=rootEl.querySelector('[data-act="'+action+'"]');
            if(next)next.focus({preventScroll:true});
          },'btn ghost');
          toggle.disabled=!store;
          toggle.setAttribute('aria-label',i.label+' '+(stored?'구장에 다시 표시':'수납'));
        }
        if(have&&i.id==='car'&&P.clean(state.perks).carPrize)add(card,el('p','챔필 홈런존 증정','chip'));
        if(have&&i.id==='gt'&&P.clean(state.perks).gtPrize)add(card,el('p','홈런존 증정','chip'));
        if(loc&&!stored&&(!property||have)){
          button(card,perkPreview===i.id?'배치 미리보기 닫기':'배치 미리보기','perk-preview-'+i.id,function(){perkPreview=perkPreview===i.id?null:i.id;render();},'btn ghost');
          if(perkPreview===i.id)placementPreview(card,loc,P.backdrop(Object.assign({},state,{stage:'pro'}),loc,housePark));
        }
        if(i.id==='car'&&!have) add(card,el('p','전시 위치: '+perkParkLabel(loc||'gwangju',parks)+' 우측 홈런존','muted small'));
        if(i.id==='yacht'&&!have) add(card,el('p','전시 위치: 오라클 파크 (oracle)','muted small'));
        if(have&&!legacy || state.stage!=='pro'&&!legacy) return;
        if(legacy&&!askHere) add(card,el('p','예전 저장에 구장 정보가 없어요. 추가 비용 없이 한 번 설정할 수 있어요.','muted small'));
        if(askHere) {
          var sel=null;
          if(placeable){
            var label=add(card,el('label',null,'field'));
            add(label,el('span',styled?'매물 위치 · 구장 선택':'전시할 구장 (구장 ID)','small'));
            sel=add(label,el('select'));
            sel.setAttribute('data-act','perk-park-'+i.id);
            var empty=add(sel,el('option','구장을 선택하세요'));empty.setAttribute('value','');
            allowedParks.forEach(function(p){var op=add(sel,el('option',perkParkLabel(p.id,parks)));op.setAttribute('value',p.id);});
          }
          var msg=add(card,el('p',legacy?'추가 비용 없이 구장을 지정해요.':won(i.cost)+'을(를) 게임 연봉에서 사용할까요?','small'));
          var confirm=button(card,legacy?'무료 지정 확정':'구매 확정','perk-confirm-'+i.id,function(){
            var before=Object.assign({},state), at=property?housePark:sel?sel.value:null;
            perkAsk=null;perkMessage='';
            var ok=legacy?P.assign(state,i.id,at,allowedIds):P.purchase(state,i.id,at,allowedIds);
            perkMessage=ok&&savePerkUpdate(before)?i.label+(legacy?' 위치 지정 완료':' 구매 완료')+(at?' · '+perkParkLabel(at,parks):''):(perkMessage||'구장, 잔액 또는 보유 상태를 다시 확인해 주세요.');
            render();
          },'btn primary');
          if(sel){
            confirm.disabled=true;
            sel.addEventListener('change',function(){
              confirm.disabled=allowedIds.indexOf(sel.value)===-1;
              msg.textContent=(legacy?'무료 지정: ':'게임 연봉 '+won(i.cost)+' 사용 · ')+perkParkLabel(sel.value,parks)+' · 확정 후 변경할 수 없어요.';
            });
          }
          button(card,'취소','perk-cancel',function(){perkAsk=null;render();},'btn ghost');
        } else {
          var b=button(card,legacy?'구장 지정':w.balance<i.cost?'연봉 부족':styled?'구매 조건 확인':'구매하기','perk-buy-'+i.id,function(){perkAsk=i.id;perkMessage='';render();});
          b.disabled=(!legacy&&w.balance<i.cost)||!store||(placeable&&!allowedParks.length)||(property&&allowedIds.indexOf(housePark)<0);
        }
      });
      if(state.stage==='pro'){
        var storeSection=add(rootEl,el('section',null,'card'));
        add(storeSection,el('h2','시즌 장비 상점'));
        add(storeSection,el('p','매 시즌 네 가지 중 하나만 구매할 수 있어요. 효과는 이번 시즌 경기에서만 적용됩니다.','muted small'));
        P.offers(state).forEach(function(g){
          var card=add(storeSection,el('article',null,'card'));
          add(card,el('h3',g.label));add(card,el('p',({basic:'능력치',judgment:'판정 보정',trade:'장단점'})[g.kind]+' · '+won(g.cost),'chip'));add(card,el('p',P.gearLabel(g),'small'));
          var key='gear-'+g.id;
          if(w.gearNow){if(w.gearNow===g.id)add(card,el('p','이번 시즌 적용 중','chip'));return;}
          if(perkAsk!==key){
            var chooseGear=button(card,w.balance<g.cost?'게임 머니 부족':'구매 확인','gear-buy-'+g.id,function(){perkAsk=key;perkMessage='';render();});
            chooseGear.disabled=!store||w.balance<g.cost;
            return;
          }
          button(card,'구매 확정','gear-confirm-'+g.id,function(){
            var before=Object.assign({},state), ok=P.buyGear(state,g.id);
            perkAsk=null;perkMessage='';
            if(ok&&savePerkUpdate(before))perkMessage=g.label+' 구매 완료 · '+P.gearLabel(g);
            else if(!perkMessage)perkMessage='구매할 수 없어요. 이번 시즌 구매 내역과 잔액을 확인해 주세요.';
            render();
          },'btn primary');
          button(card,'취소','gear-cancel',function(){perkAsk=null;render();},'btn ghost');
        });
        var adBox=add(rootEl,el('section',null,'card'));
        add(adBox,el('h2','광고 계약'));
        var ads=P.sponsorOffers(state);
        add(adBox,el('p','인기 55·70·85·95부터 지역·중견·전국 대형·최상위 광고가 열려요. 여론 62 이상이면 같은 스폰서가 재계약을 제안할 수 있어요.','muted small'));
        if(w.adNow){
          var signed=w.adNow;
          add(adBox,el('p',signed.label+' · '+won(signed.pay)+' 지급 완료','chip'));
          if(signed.sponsor)add(adBox,el('p',signed.sponsor+' · '+signed.size+' · '+signed.market,'muted small'));
        } else if(!ads.length)add(adBox,el('p','이번 시즌 받을 수 있는 제안이 없어요.','muted small'));
        else ads.forEach(function(ad){
          var card=add(adBox,el('article',null,'card'));
          add(card,el('h3',ad.label));
          add(card,el('p',ad.sponsor+' · '+ad.size+' · '+ad.market,'small'));
          add(card,el('p','이번 시즌 1회 '+won(ad.pay)+' (게임 머니)','muted small'));
          var ask='sponsor:'+ad.id;
          if(perkAsk!==ask)button(card,ad.renew?'재계약 검토':'제안 확인','sponsor-open-'+ad.id,function(){perkAsk=ask;render();});
          else{
            add(card,el('p','확정하면 이번 시즌 다른 광고는 계약할 수 없어요.','muted small'));
            button(card,'계약 확정','sponsor-confirm-'+ad.id,function(){
              var before=Object.assign({},state), ok=P.signSponsor(state,ad.id);
              perkAsk=null;perkMessage='';
              if(ok&&savePerkUpdate(before))perkMessage=ad.label+' 계약 완료 · '+won(ad.pay)+' 지급';
              else if(!perkMessage)perkMessage='광고 계약을 갱신할 수 없어요.';
              render();
            },'btn primary').disabled=!store;
            button(card,'취소','sponsor-cancel-'+ad.id,function(){perkAsk=null;render();},'btn ghost');
          }
        });
      }
      button(rootEl,'돌아가기','perks-back',function(){perkAsk=null;perkPreview=null;perkMessage='';go(state.stage==='retired'?'career':'home');});
    }
    function uniquePick(parent) {
      var native=typeof F.nativeChoices==='function'?F.nativeChoices(state):[];
      if(native.length){
        var pickCard=add(parent || rootEl,el('article',null,'card notice trait-pick'));
        add(pickCard,el('h3','고유 기술 선택'));
        add(pickCard,el('p','기존 선수의 고유 기술 후보 '+native.length+'개 중 하나를 골라요.','muted small'));
        native.forEach(function(name,i){
          var b=button(pickCard,'','pick-native-'+i,function(){
            var before=Object.assign({},state);
            perkMessage='';
            if(F.pickNative(state,name))savePerkUpdate(before);
            render();
          },'trait-opt');
          if(typeof o.nativeSkillIcon==='function'){var star=o.nativeSkillIcon(34);if(star){star.removeAttribute('data-t');star.setAttribute('aria-hidden','true');add(b,star);}}
          var detail=add(b,el('span'));
          add(detail,el('b',name));
          add(detail,el('small',typeof o.nativeSkillDesc==='function'?o.nativeSkillDesc(name):''));
        });
        if(perkMessage)add(pickCard,el('p',perkMessage,'warn'));
        return;
      }
      if(!C.perks||!state.skillChoice) return;
      var P=C.perks, cat=A.skillCatalog(), c=P.cleanChoice(state.skillChoice,cat);
      if(!c) return;
      var card=add(parent || rootEl,el('article',null,'card notice'));
      add(card,el('h3',c.replace?'고유 기술 다시 선택':'고유 기술 선택'));
      add(card,el('p',c.replace?'기존 기술의 적용 조건을 더 이상 충족하지 않아요.':'후보 중 하나를 골라 선수의 고유 기술로 장착하세요.','muted small'));
      c.ids.forEach(function(id,i){
        var skill=P.find(cat,id);
        if(!P.active(skill,state.player)) return;
        var b=button(card,'★ '+(i+1)+'번 · '+P.modsText(skill,state.player),'pick-unique-'+id,function(){
          var before=Object.assign({},state,{player:Object.assign({},state.player)});
          perkMessage='';
          if(P.choose(state,id,cat)) savePerkUpdate(before);
          render();
        });
      });
      if(perkMessage) add(card,el('p',perkMessage,'warn'));
    }

    var quickAt = -Infinity;
    function quickScreen(v) {
      go(v);
      var tree = rootEl.getRootNode ? rootEl.getRootNode() : null;
      if (tree && tree.host) tree.host.scrollTop = 0;
    }
    function doneQuick(r, game) {
      quickAt = Date.now();
      busy = false;
      last = r.kind === 'settled' ? { quick: r, title: game || null } : null;
      persist();
      if (r.kind === 'event') { quickScreen('event'); return; }
      if (last && r.res) {
        last.res = r.res;
        last.before = r.before;
        last.name = state.player.name;
        quickScreen('seasonEnd');
        return;
      }
      go('home');
    }
    function playQuick(control) {
      if (view !== 'home' || state.quickMode !== true || Date.now() - quickAt < 500) return;
      busy = true;
      control.disabled = true;
      control.textContent = '시즌 진행 중…';
      defer(function () {
        try { doneQuick(F.quickSeason(state)); }
        catch (e) { fail(e); }
      });
    }

    function quickControl(row) {
      var s = state.season, grade = state.hs.grade, season = state.seasonNo;
      var next = button(row, '다음 시즌으로', 'quick-season', function () {
        if (state.season === s && state.seasonNo === season && state.hs.grade === grade) playQuick(next);
      }, 'btn gold');
    }

    function quickSummary() {
      if (!last || !last.quick) return;
      var box = add(rootEl, el('div', null, 'card quick-season'));
      box.setAttribute('role', 'status');
      if (last && last.quick) {
        var q = last.quick, stats = [];
        add(box, el('p', (q.grade ? '고교 ' + q.grade + '학년' : '프로 ' + q.season + '번째 시즌') + ' 종료' + (q.row && q.row.champ ? ' · 우승' : ''), 'big'));
        Object.keys(q.growth || {}).forEach(function (k) {
          var d = q.growth[k];
          if (d && STAT[k]) stats.push(STAT[k] + ' ' + (d > 0 ? '+' : '') + d);
        });
        add(box, el('p', '스탯 변화: ' + (stats.length ? stats.join(' · ') : '없음'), 'muted'));
        var moods = Object.keys(q.status || {}).filter(function (k) { return STATUS[k] && q.status[k]; }).map(function (k) { return STATUS[k] + ' ' + (q.status[k] > 0 ? '+' : '') + q.status[k]; });
        if (moods.length) add(box, el('p', '평판 변화: ' + moods.join(' · '), 'muted'));
        if (typeof q.balance === 'number') add(box, el('p', '누적 자산 ' + won(q.balance) + ' · 이번 시즌 +' + won(q.assetGain), 'muted'));
        if (last.title) quickRecap(box, last.title);
      }
    }

    function quickRecap(parent, game) {
      var card = add(parent, el('div', null, 'card quick-result'));
      card.setAttribute('role', 'status');
      var stage = STAGE[game.stage] + ' ' + game.number + '차전';
      var label = game.champion ? '우승' : game.eliminated ? '탈락' : '';
      stage += ' · ' + game.wins + '승 ' + game.losses + '패';
      add(card, el('p', stage + (label ? ' · ' + label : ''), 'muted small'));
      add(card, el('h2', teamName(game.team) + ' ' + game.runs + ' : ' + game.against + ' ' + teamName(game.opponent)));
      var b = game.line && game.line.bat, p = game.line && game.line.pit, stat = [];
      if (b) stat.push((b.ab || 0) + '타수 ' + (b.h || 0) + '안타' + (b.hr ? ' ' + b.hr + '홈런' : '') + ' ' + (b.rbi || 0) + '타점' + (b.bb ? ' ' + b.bb + '볼넷' : ''));
      if (p) stat.push(cell('ip', C.records.pitcherRates(p).ip) + '이닝 ' + (p.so || 0) + '탈삼진 ' + (p.r || 0) + '실점' + (p.sv ? ' 세이브' : p.w ? ' 승리' : ''));
      add(card, el('div', stat.join(' · ') || '출전 기록 없음'));
    }

    function viewHome() {
      if (state.stage === 'draft') { go('draft'); return; }
      var fast = state.quickMode === true, p = state.player;
      profile(p);
      if (!fast) { traitPick(); uniquePick(); }
      statusList();
      if (state.stage === 'hs') {
        var hs = state.hs;
        add(rootEl, el('p', '고교 ' + hs.grade + '학년 · 남은 일정 ' + Math.max(0, hs.queue.length - hs.idx) + '개', 'muted'));
        var r0 = add(rootEl, el('div', null, 'row'));
        if (fast) { quickControl(r0); quickSummary(); }
        else button(r0, '학년 진행', 'play', hsPlay, 'btn primary');
        button(r0, '새로 시작', 'reset', function () { go('confirmReset'); }, 'btn ghost');
        return;
      }
      if (state.stage === 'retired') { go('career'); return; }
      if (C.perks) button(rootEl,'내 자산 · '+won(C.perks.wallet(state).balance),'perks-open',function(){go('perks');});
      var s = state.season;
      var synth = !!(s.abroad && !s.full);   // 구단 자료 없는 해외(가명판): 간이 일정
      if (synth && retireRow()) return;
      if (synth) {
        add(rootEl, el('p', state.seasonNo + '번째 시즌 · ' + leagueLabel(s.abroad) + (s.phase === 'end' ? ' · 시즌 종료' : ' · 남은 일정 ' + Math.max(0, s.queue.length - s.idx) + '개'), 'muted'));
        var ra = add(rootEl, el('div', null, 'row'));
        if (fast) { quickControl(ra); quickSummary(); }
        else if (s.phase === 'end') button(ra, '시즌 결산', 'finish', finish, 'btn primary');
        else button(ra, '시즌 진행', 'play', play, 'btn primary');
        button(ra, '기록실', 'records', function () { go('records'); });
        var rb = add(rootEl, el('div', null, 'row'));
        button(rb, '새로 시작', 'reset', function () { go('confirmReset'); }, 'btn ghost');
        return;
      }
      if (retireRow()) return;
      if (!fast) {
        if (state.offer || (state.deal && s.day === 0)) dealCard(rootEl);
        if (s.day === 0 && s.phase === 'regular') moveRow(rootEl);
      }
      if (s.roleNote && s.roleNote.got !== s.roleNote.pref && s.day === 0) add(rootEl, el('p', '이번 시즌은 팀 사정으로 ' + roleLabel(s.roleNote.got) + ' 보직을 맡습니다.', 'warn'));
      if (C.events.unavailable(state.status)) add(rootEl, el('p', state.status.suspend > 0 ? '출전 정지 중' : '부상으로 결장 중', 'warn'));
      var total = F.schedule(state).length, rec = myRecord();
      var phase = s.phase === 'regular' ? '정규시즌 ' + s.day + '/' + total + '일' : s.phase === 'post' ? '가을야구 진행 중' : '시즌 종료';
      add(rootEl, el('p', state.seasonNo + '번째 시즌 · ' + (s.full ? leagueLabel(s.abroad) + ' ' + teamName(curTeam()) + ' · ' : '') + phase + (rec ? ' · 팀 ' + rec.w + '승 ' + rec.d + '무 ' + rec.l + '패 (' + (rec.div ? divName(curTeam()) + ' ' : '') + rec.rank + '위)' : '') + ' · 내 출전 ' + s.starts + '경기', 'muted'));
      var row = add(rootEl, el('div', null, 'row'));
      if (fast && state.offer && state.offer.kind !== 'yearly') dealCard(rootEl);   // 퀵 모드도 FA·해외 제안은 펼쳐서 고른다
      if (fast) quickControl(row);
      else if (s.phase === 'end') button(row, '시즌 결산', 'finish', finish, 'btn primary');
      else {
        button(row, s.phase === 'post' ? '가을야구 진행' : '경기 진행', 'play', play, 'btn primary');
      }
      button(row, '순위표', 'standings', function () { go('standings'); });
      button(row, '기록실', 'records', function () { go('records'); });
      if (fast) {
        quickSummary();
        var manage = add(rootEl, el('details', null, 'card'));
        manage.setAttribute('data-act', 'quick-manage');
        add(manage, el('summary', '선수 관리 · 특성, 계약, 이적'));
        traitPick(manage);
        uniquePick(manage);
        if ((state.offer && state.offer.kind === 'yearly') || (!state.offer && state.deal && s.day === 0)) dealCard(manage);
        if (s.day === 0 && s.phase === 'regular') moveRow(manage);
      }
      var row2 = add(rootEl, el('div', null, 'row'));
      button(row2, '새로 시작', 'reset', function () { go('confirmReset'); }, 'btn ghost');
    }

    // 은퇴: 강제면 은퇴식만, 고를 수 있으면 홈에 은퇴 버튼을 하나 더 둔다. 강제면 true(다른 버튼 없음)
    function retireRow() {
      var c = F.canRetire(state);
      if (!c.can) return false;
      if (c.forced) {
        add(rootEl, el('p', '몸이 더는 따라 주지 않는다. 이제 유니폼을 벗을 때다.', 'warn'));
        var rf = add(rootEl, el('div', null, 'row'));
        button(rf, '은퇴식', 'retire-yes', doRetire, 'btn gold');
        button(rf, '기록실', 'records', function () { go('records'); });
        return true;
      }
      var rr = add(rootEl, el('div', null, 'row'));
      button(rr, '은퇴하기', 'retire-ask', function () { go('retireAsk'); }, 'btn ghost');
      return false;
    }
    function doRetire() {
      try { F.retire(state); } catch (e) { fail(e); return; }
      persist(); go('career');
    }
    function viewRetireAsk() {
      add(rootEl, el('h1', '은퇴할까요?'));
      add(rootEl, el('p', state.player.age + '세, 프로 ' + state.records.length + '시즌. 은퇴하면 더 뛸 수 없고 커리어를 저장할 수 있어요.', 'muted'));
      var row = add(rootEl, el('div', null, 'row'));
      button(row, '은퇴한다', 'retire-yes', doRetire, 'btn gold');
      button(row, '더 뛴다', 'retire-no', function () { go('home'); });
    }
    function legendCard(parent, L) {
      var card = add(parent, el('div', null, 'card legend' + (L.hof ? ' hof' : '')));
      card.setAttribute('data-legend', L.cid || '');
      var head = add(card, el('div', null, 'head'));
      if (ART) add(head, ART.portrait(doc, L.look, T, { size: 64, teamId:L.team, color: teams[L.team] ? teams[L.team].color : '#2f7df6', number: L.number }));
      var box = add(head, el('div'));
      add(box, el('h2', L.name + (L.number != null ? ' #' + L.number : '')));
      add(box, el('p', ROLE[L.role] + ' · ' + (L.teams.map(teamName).join(' → ') || '-') + (L.leagues.length ? ' · ' + L.leagues.map(leagueLabel).join('·') : '') + ' · ' + L.seasons + '시즌', 'muted small'));
      add(box, el('p', '통산 WAR ' + cell('war', L.war) + ' · 최고 종합 ' + L.peakOvr, 'small'));
      if(L.perks && C.perks && L.perks.owned.length) add(card,el('p','보유 자산: '+C.perks.items.filter(function(i){return L.perks.owned.indexOf(i.id)!==-1;}).map(function(i){var id=C.perks.isProperty(i.id)?null:C.perks.location(L.perks,i.id);return i.label+(id?' ('+perkParkLabel(id,perkParks())+')':C.perks.isProperty(i.id)?' (은퇴 전 홈구장 표시)':C.perks.isPlaceable(i.id)?' (미지정)':'');}).join(' · '),'muted'));
      if (L.champs) trophies(card, L.champList, L.champs);
      var bd = add(card, el('p', null, 'badges'));
      if (L.hof) add(bd, el('span', '명예의 전당', 'chip gold'));
      if (L.retiredNo) add(bd, el('span', teamName(L.retiredNo.team) + ' 영구 결번 #' + L.retiredNo.number, 'chip red'));
      if (L.oneClub) add(bd, el('span', '원클럽맨', 'chip'));
      return card;
    }
    var MS_LABEL = { 'bat:h': '통산 안타', 'bat:hr': '통산 홈런', 'pit:w': '통산 승리', 'pit:sv': '통산 세이브', 'pit:hld': '통산 홀드' };
    function viewCareer() {
      var L = F.legacy(state);
      add(rootEl, el('h1', '은퇴 · 커리어 결산'));
      if(C.perks) button(rootEl,'내 자산 (보유 내역)','perks-open',function(){go('perks');});
      legendCard(rootEl, L);
      if (L.milestones.length) add(rootEl, el('p', '대기록: ' + L.milestones.map(function (m) { return MS_LABEL[m] || m; }).join(', '), 'small'));
      if (L.hof) add(rootEl, el('p', '명예의 전당 헌액!', 'champ-banner'));
      if (L.retiredNo) add(rootEl, el('p', teamName(L.retiredNo.team) + '이(가) ' + L.retiredNo.number + '번을 영구 결번했다. 그 팀은 이 번호를 다시 쓰지 않는다.', 'fall-banner'));
      add(rootEl, el('h2', '통산 기록 합계'));
      totalsTable(rootEl, L.role, '정규시즌', L.reg, 'career-reg');
      totalsTable(rootEl, L.role, '가을야구', L.post, 'career-post');
      if (state.records.some(function (r) { return typeof r.salary === 'number'; })) { add(rootEl, el('h2', '연도별 연봉')); salaryTable(add(rootEl, el('div', null, 'scroll')), state.records, 'career-salary'); }
      var row = add(rootEl, el('div', null, 'row'));
      function saveCareer() {
        var old = loadLegends(), list = C.legacy.addLegend(old, L, T);
        saveLegendRows(L.cid, L.role, state.records);
        if (!saveLegends(list)) { last = { warn: '저장하지 못했어요. 저장 공간을 확인해 주세요.' }; render(); return; }
        // 50명을 넘어 빠진 선수의 시즌별 기록도 지운다
        old.forEach(function (x) { if (x.cid && !list.some(function (y) { return y.cid === x.cid; })) { try { store.removeItem(recKey(x.cid)); } catch (e) { /* 무시 */ } } });
        state.saved = true; persist(); last = null; render();
      }
      // 시즌별 기록을 남기기 전에 저장한 커리어: 이 화면에 들어오면 기록을 채운다
      if (state.saved && L.cid && !hasLegendRows(L) && loadLegends().some(function (x) { return x.cid === L.cid; })) saveLegendRows(L.cid, L.role, state.records);
      var removed=!!(L.cid&&store&&typeof store.isLegendDeleted==='function'&&store.isLegendDeleted(L.cid));
      var sv = button(row, removed?'보관 삭제됨':state.saved?'저장됨':'커리어 저장', 'save-career', saveCareer, state.saved||removed?'btn':'btn primary');
      if (state.saved||removed) sv.disabled = true;
      button(row, '역대 선수', 'legends', function () { back = 'career'; go('legends'); });
      if (L.hof || loadLegends().some(function (x) { return x.hof; })) button(row, '명예의 전당', 'hall', function () { back = 'career'; go('hall'); });
      if (SAVE_POP && !state.saved && !removed && asked !== state) {
        // 저장 여부 팝업: 저장하면 역대 선수에 남고, 안 하면 화면의 '커리어 저장'으로 나중에 저장할 수 있다
        var pop = add(rootEl, el('div', null, 'save-pop'));
        pop.setAttribute('data-pop', 'save-career');
        pop.setAttribute('style', 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:20;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.6)');
        var box = add(pop, el('div', null, 'card'));
        box.setAttribute('style', 'max-width:360px;width:100%');
        add(box, el('h2', '커리어를 저장할까요?'));
        add(box, el('p', '저장하면 역대 선수와 명예의 전당에 남아요. 저장하지 않아도 이 화면의 커리어 저장 버튼으로 나중에 저장할 수 있어요.', 'muted small'));
        var pr = add(box, el('div', null, 'row'));
        button(pr, '저장한다', 'save-pop-yes', function () { asked = state; saveCareer(); }, 'btn primary');
        button(pr, '저장 안 함', 'save-pop-no', function () { asked = state; render(); });
      }
      var row2 = add(rootEl, el('div', null, 'row'));
      button(row2, '기록실', 'records', function () { back = 'career'; go('records'); });
      button(row2, '새 선수 만들기', 'new-career', function () {
        try { if (store) store.removeItem(key); } catch (e) { /* 무시 */ }
        state = null; make = null; go('start');
      }, 'btn ghost');
      if (last && last.warn) add(rootEl, el('p', last.warn, 'warn'));
    }
    function viewLegends(hallOnly) {
      var list = loadLegends().map(function (x, index) { return { player: x, index: index }; }).filter(function (x) { return !hallOnly || x.player.hof; }).reverse();
      add(rootEl, el('h1', hallOnly ? '명예의 전당' : '역대 선수'));
      if (!list.length) add(rootEl, el('p', hallOnly ? '아직 헌액된 선수가 없어요.' : '저장한 커리어가 없어요. 은퇴 뒤 커리어 저장을 누르면 여기에 남습니다.', 'muted'));
      if (typeof o.cloudNote === 'function') { var note = o.cloudNote(); if (note) add(rootEl, el('p', note, 'muted small')); }
      list.forEach(function (entry) {
        var L = entry.player, card = legendCard(rootEl, L);
        var token = L.cid || 'legacy-' + entry.index;
        card.style.position = 'relative';
        card.style.paddingRight = '58px';
        var trash = button(card, '', 'legend-delete-' + token, function () {
          deleteSelection = { player: L, index: entry.index, from: hallOnly ? 'hall' : 'legends', token: token };
          render();
        }, 'btn ghost legend-trash');
        trash.setAttribute('aria-label', L.name + '의 저장된 커리어 삭제');
        trash.setAttribute('title', '저장된 커리어 삭제');
        trash.setAttribute('style', 'position:absolute;right:8px;top:8px;width:44px;height:44px;display:grid;place-items:center;padding:0;z-index:1;');
        if (doc.createElementNS) {
          var icon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
          icon.setAttribute('width', '18'); icon.setAttribute('height', '18'); icon.setAttribute('viewBox', '0 0 24 24');
          icon.setAttribute('aria-hidden', 'true'); icon.setAttribute('focusable', 'false');
          var path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('d', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7');
          path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '1.75');
          path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round'); add(icon, path); add(trash, icon);
        } else { trash.textContent = '삭제'; }

        if (!hasLegendRows(L)) return;
        button(card, '시즌별 기록', 'legend-rec-' + L.cid, function () {
          var rows = loadLegendRows(L);
          if (!rows) { last = { warn: '이 선수의 시즌별 기록을 읽지 못했어요.' }; render(); return; }
          legendSel = { name: L.name, role: L.role, records: rows, from: hallOnly ? 'hall' : 'legends' };
          recMode = 'reg'; go('records');
        }, 'btn ghost');
      });
      if (last && last.warn) { add(rootEl, el('p', last.warn, 'warn')); last = null; }
      button(rootEl, '돌아가기', 'back', function () { deleteSelection = null; go(state ? back : 'start'); });
      if (deleteSelection && deleteSelection.from === (hallOnly ? 'hall' : 'legends')) showDeleteDialog();
    }

    function showDeleteDialog() {
      var target = deleteSelection;
      var nativeDialog = el('dialog', null, 'card legend-delete-dialog');
      var supportsModal = typeof nativeDialog.showModal === 'function';
      var popup = add(rootEl, supportsModal ? nativeDialog : el('div', null, 'card legend-delete-dialog'));
      popup.setAttribute('aria-labelledby', 'career-delete-title');
      popup.setAttribute('aria-describedby', 'career-delete-detail');
      popup.setAttribute('style', 'max-width:min(440px,calc(100vw - 36px));box-sizing:border-box;padding:20px;color:inherit;background:#171e2a;');
      if (!supportsModal) {
        popup.setAttribute('role', 'dialog');
        popup.style.position = 'fixed'; popup.style.zIndex = '40';
        popup.style.top = '32%'; popup.style.left = '50%'; popup.style.transform = 'translateX(-50%)';
      }
      var heading = add(popup, el('h2', target.player.name + '의 커리어를 삭제할까요?'));
      heading.id = 'career-delete-title';
      var detail = add(popup, el('p', '저장된 선수 카드와 시즌별 기록이 사라집니다. 현재 진행 중인 선수와 다른 선수 기록은 유지됩니다.', 'muted'));
      detail.id = 'career-delete-detail';
      var row = add(popup, el('div', null, 'row'));
      function closeDialog(refocus) {
        if (supportsModal && popup.open) popup.close();
        deleteSelection = null;
        render();
        if (refocus && rootEl.querySelector) {
          var buttonToFocus = rootEl.querySelector('[data-act="legend-delete-' + target.token + '"]');
          if (buttonToFocus && buttonToFocus.focus) buttonToFocus.focus();
        }
      }
      var cancel = button(row, '취소', 'legend-delete-cancel', function () { closeDialog(true); });
      button(row, '이 선수 삭제', 'legend-delete-confirm', function () {
        var list = loadLegends(), L = target.player;
        var match = L.cid ? list.findIndex(function (x) { return x.cid === L.cid; }) : target.index;
        if (match < 0 || !list[match] || (!L.cid && JSON.stringify(list[match]) !== JSON.stringify(L))) {
          last = { warn: '저장 목록이 바뀌었어요. 목록에서 선수를 다시 확인해 주세요.' };
          closeDialog(false); return;
        }
        list.splice(match, 1);
        if (!saveLegends(list)) {
          last = { warn: '삭제하지 못했어요. 브라우저 저장 공간을 확인해 주세요.' };
          closeDialog(true); return;
        }
        if (L.cid && !list.some(function (x) { return x.cid === L.cid; })) {
          try { if (typeof store.markLegendDeleted === 'function') store.markLegendDeleted(L.cid); store.removeItem(recKey(L.cid)); } catch (e) { last = { warn: '저장 목록에서 삭제했지만, 브라우저가 시즌 기록 정리를 허용하지 않았어요.' }; }
        }
        if (state && state.stage === 'retired' && state.saved && L.cid && F.legacy(state).cid === L.cid) {
          state.saved = false; asked = state; persist();
        }
        closeDialog(false);
      }, 'btn danger');
      popup.addEventListener('cancel', function (event) { event.preventDefault(); closeDialog(true); });
      if (supportsModal) popup.showModal();
      if (cancel.focus) cancel.focus();
    }

    function viewConfirmReset() {
      add(rootEl, el('h1', '처음부터 다시 할까요?'));
      add(rootEl, el('p', '지금 선수와 기록실이 지워집니다.', 'muted'));
      var row = add(rootEl, el('div', null, 'row'));
      button(row, '지우고 새로 시작', 'reset-yes', function () {
        try { if (store) store.removeItem(key); } catch (e) { /* 무시 */ }
        state = null; make = null; go('start');
      }, 'btn danger');
      button(row, '돌아가기', 'reset-no', function () { go('home'); });
    }

    // ---- 고교 ----
    function hsPlay() {
      var r;
      try { r = F.step(state); } catch (e) { fail(e); return; }
      persist();
      if (r.kind === 'event') { go('event'); return; }
      if (r.kind === 'hsGrade' || r.kind === 'hsEnd') { last = { grade: r }; go('grade'); return; }
      go('home');
    }
    function viewGrade() {
      var r = last && last.grade, line = r && r.line;
      if (!line) { go('home'); return; }
      add(rootEl, el('h1', '고교 ' + line.grade + '학년 성적'));
      var ul = add(rootEl, el('ul', null, 'stats'));
      var put = function (k, v) { var li = add(ul, el('li')); add(li, el('span', k)); add(li, el('b', v)); };
      if (line.bat) { put('타율', cell('avg', line.bat.avg)); put('홈런', line.bat.hr); put('타석', line.bat.pa); }
      if (line.pit) { put('평균자책', cell('era', line.pit.era)); put('이닝', Math.floor(line.pit.outs / 3)); put('탈삼진', line.pit.so); }
      growthLine(r.applied);
      button(rootEl, r.kind === 'hsEnd' ? '드래프트로' : '다음 학년', 'grade-next', function () { go(state.stage === 'draft' ? 'draft' : 'home'); }, 'btn primary');
    }
    function growthLine(applied) {
      var grow = Object.keys(applied || {}).filter(function (k) { return applied[k]; }).map(function (k) { return (STAT[k] || k) + ' ' + (applied[k] > 0 ? '+' : '') + applied[k]; });
      add(rootEl, el('p', '성장: ' + (grow.length ? grow.join(', ') : '변화 없음'), 'muted'));
    }

    // ---- 드래프트 ----
    function viewDraft() {
      var p = state.player;
      add(rootEl, el('h1', '신인 드래프트'));
      portrait(rootEl, p.look, 80);
      var lines = state.hs.lines;
      if (lines.length) add(rootEl, el('p', '고교 3년 ' + lines.map(function (l) { return l.bat ? '타율 ' + cell('avg', l.bat.avg) : '평균자책 ' + cell('era', l.pit.era); }).join(' / '), 'muted'));
      if (!state.draft) { button(rootEl, '지명 결과 보기', 'draft-go', function () { try { F.runDraft(state); persist(); } catch (e) { fail(e); return; } render(); }, 'btn primary'); return; }
      var d = state.draft;
      add(rootEl, el('p', d.undrafted ? '지명은 받지 못했지만 ' + teamName(d.team) + '에서 육성 선수로 계약을 제안했어요.' : d.round + '라운드 전체 ' + d.pick + '순위로 ' + teamName(d.team) + '에 지명됐어요!', 'big'));
      var retired = F.retiredNumbers(state, d.team);
      add(rootEl, el('p', teamName(d.team) + ' 영구 결번: ' + (retired.length ? retired.join(', ') : '없음'), 'muted small'));
      var input = null;
      if (d.needNumber) {
        add(rootEl, el('p', p.number + '번은 이 팀의 영구 결번이라 쓸 수 없어요. 새 번호를 골라 주세요.', 'warn'));
        var label = add(rootEl, el('label', '새 등번호', 'field'));
        input = add(label, el('input'));
        input.setAttribute('inputmode', 'numeric'); input.setAttribute('maxlength', '2'); input.setAttribute('data-act', 'number');
        input.value = numberInput;
        input.addEventListener('input', function () { numberInput = input.value; });
      }
      // 등번호 확인: 영구 결번이면 새 번호를 받는다. 쓸 수 없으면 false
      var numberOk = function () {
        var n;
        if (d.needNumber) {
          if (input) numberInput = input.value;
          n = C.create.cleanNumber(Number(String(numberInput).trim()), T);
          if (n == null || String(numberInput).trim() === '' || retired.indexOf(n) >= 0) { last = { warn: '쓸 수 있는 번호(' + T.numbers.min + '~' + T.numbers.max + ', 영구 결번 제외)를 적어 주세요.' }; render(); return false; }
        }
        return { n: n };
      };
      var dr = add(rootEl, el('div', null, 'row'));
      button(dr, '입단하기', 'enter', function () {
        var k = numberOk();
        if (!k) return;
        try { F.enterPro(state, k.n); } catch (e) { fail(e); return; }
        last = null; persist(); go('home');
      }, 'btn primary');
      // v10 슈퍼 유망주: 미국·일본 구단에서 커리어 시작(지명 구단은 국내 복귀 때 돌아갈 곳)
      if (V10 && typeof F.abroadStartOk === 'function' && F.abroadStartOk(state)) {
        add(rootEl, el('p', '슈퍼 유망주라 해외 구단도 관심을 보여요. 해외에서 시작하면 제안한 구단 중 하나를 고릅니다.', 'muted small'));
        ['us', 'jp'].forEach(function (lg) {
          if (!F.hasLeague(lg)) return;
          button(dr, leagueLabel(lg) + '에서 시작', 'start-' + lg, function () {
            var k = numberOk();
            if (!k) return;
            try { F.startAbroad(state, lg, k.n); } catch (e) { fail(e); return; }
            last = null; persist(); go('home');
          });
        });
      }
      if (last && last.warn) add(rootEl, el('p', last.warn, 'warn'));
    }

    // ---- 프로 경기 진행: 한 번에 며칠씩 돌리고 화면을 쉬게 한다 ----
    function play() {
      last = null;
      busy = true;
      var guard = 0;
      (function tick() {
        var r;
        try { r = F.step(state, 10); } catch (e) { fail(e); return; }
        persist();
        if (r.kind === 'event') { busy = false; go('event'); return; }
        if (state.season.phase === 'end' || r.kind === 'seasonEnd') { busy = false; go('home'); return; }
        if (++guard > 60) { busy = false; go('home'); return; }
        if (rootEl.setAttribute) rootEl.setAttribute('data-progress', String(state.season.day));
        defer(tick);
      })();
    }

    // ---- 이벤트 카드 ----
    function pendingOf() { var box = state.stage === 'hs' ? state.hs : state.season; return box && box.pending; }
    // 지금 뛰는 구단(해외 구단 포함). 구단 자료가 없는 해외 시즌(가명판)은 리그 이름 + 구단
    function nowTeamText() {
      var p = state.player, id = curTeam();
      if (p.abroad && !(p.abroad.team && p.abroad.team === id && teams[id])) { var lb = leagueLabel(p.abroad.league); return (lb ? lb + ' ' : '') + '구단'; }
      return teamName(id);
    }
    function evText(s) { return String(s || '').split('{team}').join(state.stage === 'hs' ? '학교' : nowTeamText()); }
    function playLabel(ev) {
      if(ev.defenseMode)return '수비에 들어선다';
      var side = ev.moment && ev.moment.side || (state.player.role === 'P' ? 'P' : 'B');
      return side === 'P' ? '마운드에 오른다' : '타석에 들어선다';
    }
    function viewEvent() {
      var pend = pendingOf(), ev = pend && (F.eventOf ? F.eventOf(state, pend.id) : F.eventById(pend.id));
      if (!ev) { go('home'); return; }
      var card = add(rootEl, el('div', null, 'card event ev-' + ev.kind));
      card.setAttribute('data-event', ev.id);
      var context = STAGE[pend.stage] || STAGE[pend.phase] || '';
      if (ev.quickTitle) {
        var fixture = C.league.postseasonNext(state.season.ps);
        context += ' ' + fixture.n + '차전 · ' + teamName(curTeam()) + ' vs ' + teamName(F.psOpponent(state));
      }
      if (ev.kind === 'play' && F.eventFixture && o.defenseVenue) {
        var match = F.eventFixture(state);
        if (match) {
          var ground = o.defenseVenue(state), park = ground && root.n9DefensePark && root.n9DefensePark(ground);
          if (!ev.quickTitle) context += ' · ' + teamName(curTeam()) + ' vs ' + teamName(match.opponent);
          context += (match.home === curTeam() ? ' · 홈' : ' · 원정') + (park && park.name ? ' · ' + park.name : '');
        }
      }
      add(card, el('p', context, 'muted small'));
      if (ART && ART.scene) add(card, ART.scene(doc, ART.eventArt(ev, state.player.role), state.player.look, T, { teamId:curTeam(), color: teamColor(), mood: null }));
      add(card, el('h2', ev.title));
      add(card, el('p', evText(ev.text)));
      if (ev.kind === 'choice') {
        var cr = add(card, el('div', null, 'row'));
        ev.choices.forEach(function (c, i) { button(cr, c.label, 'choice-' + c.id, function () { resolve(c.id); }, i === 0 ? 'btn primary' : 'btn gray'); });
        return;
      }
      if (ev.kind === 'play' && PLAY && typeof F.liveMoment === 'function') {
        var ctl = add(card, el('div', null, 'ctrl'));
        button(ctl, playLabel(ev), 'event-play', startPlay, 'btn gold');
        button(ctl, ev.defenseMode?'직접 플레이 건너뛰기':'결과만 보기', 'event-go', function () { resolve(); }, 'btn gray');
        return;
      }
      button(card, ev.kind === 'play' ? playLabel(ev) : '확인', 'event-go', function () { resolve(); }, 'btn primary');
    }
    // ---- 직접 플레이(본게임 화면 구성) ----
    function startPlay() {
      var p=pendingOf(),ev=p&&F.eventOf(state,p.id);
      if(ev&&ev.defenseMode&&o.defensePractice){live={defenseMode:ev.defenseMode,id:ev.id};go('play');return;}
      var lv = null;
      try { lv = F.liveMoment(state); } catch (e) { fail(e); return; }
      if (!lv) { resolve(); return; }
      live = lv; go('play');
    }
    function viewPlay() {
      var pend = pendingOf(), ev = pend && (F.eventOf ? F.eventOf(state, pend.id) : F.eventById(pend.id));
      if (!live || !ev) { live = null; go(ev ? 'event' : 'home'); return; }
      if(live.defenseMode){mountDefenseEvent(rootEl,live);return;}
      var card = add(rootEl, el('div', null, 'card play'));
      add(card, el('h2', ev.title));
      var box = add(card, el('div', null, 'live'));
      var lv = live;
      PLAY.mount(box, {
        doc: doc, live: lv, tuning: T, now: o.now, raf: o.raf,
        onCarPrize: function (at) {
          var got=live===lv&&(C.perks.grantPrize?C.perks.grantPrize(state,at):C.perks.grantCar(state)&&'car');
          if(!got)return false;
          persist();return got;
        }, state: state, event: ev,
        // line: 그 상황에서 낸 기록(본게임 경기 화면은 직접 넘기고, 공 하나씩 화면은 진행 객체에서 읽는다) → 시즌·통산 기록에 더함
        onDone: function (outcome, line) {
          live = null; lv.commit();
          var l = line && typeof line === 'object' ? line : (outcome === 'runner_out' || outcome === 'runner_walkoff') ? null : (typeof lv.line === 'function' ? lv.line() : null);
          resolve(outcome, l);
        }
      });
    }
    function mountDefenseEvent(box,lv) {
      var win=doc.defaultView||root;
      var frame=add(box,el('iframe'));
      frame.setAttribute('title','선수 키우기 수비 이벤트');
      frame.setAttribute('style','position:fixed;inset:0;width:100%;height:100%;height:100dvh;border:0;display:block;z-index:2147483000;background:#10171f');
      var bytes=new Uint32Array(4);win.crypto.getRandomValues(bytes);
      var run=Array.from(bytes,function(x){return x.toString(16).padStart(8,'0');}).join('');
      var current=true,source=null,themeObserver=null;
      function close(){if(!current)return;current=false;if(themeObserver)themeObserver.disconnect();win.removeEventListener('message',receive);}
      function sendTheme(type){if(!current||live!==lv||!source){close();return;}var origin=win.location.origin,park=o.defenseVenue?o.defenseVenue(state):null,uniforms=o.defenseUniforms?o.defenseUniforms(state):null;source.postMessage({type:type,run:run,mode:lv.defenseMode,theme:doc.documentElement.dataset.theme,look:{park:win.n9DefensePark&&win.n9DefensePark(park),backdrop:C.perks?.backdrop?.(state,park,o.perkHomePark?o.perkHomePark(state):park),player:state.player.name,home:uniforms?.home||teamName(curTeam())||'소속팀',away:uniforms?.away||'상대팀',fieldKit:teamColor(),uniforms:uniforms,models:uniforms?.models,gear:C.perks?C.perks.gearJudgment(state,'B'):null}},frame.hasAttribute('srcdoc')||origin==='null'?'*':origin);}
      function receive(e){
        if(!current||live!==lv||e.source!==source||!e.data||e.data.run!==run||!['n9-defense-result','n9-defense-close'].includes(e.data.type))return;
        var origin=win.location.origin;
        if(e.origin!==origin&&!(frame.hasAttribute('srcdoc')&&e.origin==='null'))return;
        if(e.data.type==='n9-defense-close'){close();live=null;go('event');return;}
        if(['defense_success','defense_partial','defense_fail'].indexOf(e.data.result)<0)return;
        close();live=null;resolve(e.data.result);
      }
      win.addEventListener('message',receive);
      frame.addEventListener('load',function(){
        if(!current||live!==lv){close();return;}
        source=frame.contentWindow;
        sendTheme('n9-defense-init');
        if(!themeObserver&&win.MutationObserver){themeObserver=new win.MutationObserver(function(){sendTheme('n9-defense-theme');});themeObserver.observe(doc.documentElement,{attributes:true,attributeFilter:['data-theme']});}
        if(typeof frame.focus==='function')frame.focus();
      });
      var target=o.defensePractice(),markup=typeof win.n9OfflineMarkup==='function'?win.n9OfflineMarkup(target):null;
      if(typeof markup==='string'&&markup)frame.setAttribute('srcdoc',markup);
      else frame.setAttribute('src',target);

    }
    function resolve(given, line) {
      busy = true;
      F.resolvePending(state, given, line).then(function (r) {
        if (state.quickMode === true && r && r.event.quickTitle) { doneQuick(F.quickSeason(state), r.game); return; }
        busy = false; last = r; persist(); go('eventResult');
      }).catch(fail);
    }
    function teamColor() { var id = curTeam(); return teams[id] && (!state.player.abroad || state.player.abroad.team) ? teams[id].color : null; }
    function logLines(log) {
      var out = [];
      if (log && typeof log.grow === 'number' && log.grow) out.push('종합 ' + (log.grow > 0 ? '+' : '') + log.grow);
      if (log && log.life === 'marry') out.push('결혼');
      if (log && log.life === 'child') out.push('자녀 탄생');
      if (log && log.posAdd) out.push('가능 포지션 추가: ' + posLabel(log.posAdd));
      if (log && log.posChange) out.push('포지션 변경: ' + posLabel(log.posChange));
      if (log && log.proleChange) out.push('보직 변경: ' + roleLabel(log.proleChange));
      if (log && log.pitchAdd) out.push('새 구종: ' + pitchLabel(log.pitchAdd));
      if (log && log.pitchHurt) out.push(pitchLabel(log.pitchHurt.id) + ' 능력 −' + log.pitchHurt.drop + ', 앞으로 안 던짐');
      if (log && log.abroad) out.push('시즌이 끝나면 ' + leagueLabel(log.abroad) + ' 진출');
      if (log && log.returnHome) out.push('시즌이 끝나면 국내 복귀');
      if (log && log.trade) out.push('트레이드: ' + teamName(log.trade) + '(으)로 이적');
      if (log && log.fa) out.push('시즌이 끝나면 FA 이적');
      if (log && log.faMark) out.push('FA 권리 행사(다음 자격까지 다시 쌓아야 함)');
      Object.keys(LOG).forEach(function (k) { if (log && typeof log[k] === 'number' && log[k]) out.push(LOG[k] + ' ' + (log[k] > 0 ? '+' : '') + log[k]); });
      if (log && log.injury) out.push('부상 ' + log.injury.games + '경기 결장');
      if (log && log.suspend) out.push('출전 정지 ' + log.suspend + '경기');
      return out;
    }
    function resultMood(r) {
      var lg = r.log || {}, sc = (lg.grow || 0) * 3 + (lg.fame || 0) + (lg.opinion || 0) + (lg.managerTrust || 0) + (lg.clubTrust || 0) + (lg.life ? 5 : 0) + (lg.posAdd || lg.pitchAdd ? 4 : 0);
      if (lg.injury || lg.suspend || lg.pitchHurt) sc -= 6;
      return sc > 2 ? 'happy' : sc < -2 ? 'sad' : null;
    }
    function viewEventResult() {
      var r = last || {}, ev = r.event;
      var card = add(rootEl, el('div', null, 'card event-result'));
      if (ev && ART && ART.scene) add(card, ART.scene(doc, ART.eventArt(ev, state.player.role), state.player.look, T, { teamId:curTeam(), color: teamColor(), mood: resultMood(r) }));
      add(card, el('h2', ev ? ev.title : '이벤트'));
      if (r.game) quickRecap(card, r.game);
      if (r.choice) add(card, el('p', '선택: ' + r.choice.label, 'muted'));
      if (r.text) add(card, el('p', r.text, 'big-text'));
      else if (r.outcome) add(card, el('p', '결과: ' + (OUTCOME[r.outcome] || r.outcome), 'big'));
      var lines = logLines(r.log);
      var ul = add(card, el('ul', null, 'log'));
      (lines.length ? lines : ['변화 없음']).forEach(function (x) { add(ul, el('li', x)); });
      var cont = button(card, '계속', 'event-next', function () {
        // 퀵 모드의 계약·이적 이벤트는 결과를 본 뒤 남은 시즌을 이어서 정산한다.
        if (state.quickMode === true && state.stage === 'pro' && ev && !ev.quickTitle && state.season && state.season.phase !== 'end') {
          if (busy) return;
          busy = true; cont.disabled = true; cont.textContent = '시즌 진행 중…';
          defer(function () { try { doneQuick(F.quickSeason(state)); } catch (e) { fail(e); } });
          return;
        }
        go('home');
      }, 'btn primary');
    }

    // ---- 시즌 결산 ----
    function finish() {
      var p0 = state.player;
      var res;
      try { res = F.finishSeason(state); } catch (e) { fail(e); return; }
      last = { res: res, name: p0.name, before: p0 };
      persist();
      go('seasonEnd');
    }
    function statBlock(parent, side, block, keys) {
      var ul = add(parent, el('ul', null, 'stats'));
      keys.forEach(function (k) { var li = add(ul, el('li')); add(li, el('span', C.records.label(k, side))); add(li, el('b', cell(k, block && block[k]))); });
    }
    // 순위별 리액션 컷씬(1~10위). 5위 이내는 가을야구 진출 문구, 우승이면 우승 장면.
    var REACT = [
      null,
      { scene: 'top', mood: 'happy', title: '정규시즌 1위!', line: '마지막 경기가 끝나자 선수단이 그라운드로 뛰쳐나와 서로 얼싸안았다.' },
      { scene: 'top', mood: 'happy', title: '정규시즌 2위!', line: '플레이오프 직행. 더그아웃에 웃음이 끊이지 않는다.' },
      { scene: 'fall', mood: 'happy', title: '정규시즌 3위', line: '준플레이오프 홈 경기를 확보했다. 관중석이 들썩인다.' },
      { scene: 'fall', mood: 'happy', title: '정규시즌 4위', line: '와일드카드 결정전은 홈에서. 1승을 안고 시작한다.' },
      { scene: 'fall', mood: 'happy', title: '정규시즌 5위', line: '마지막 날까지 가슴을 졸이다 막차를 탔다.' },
      { scene: 'mid', mood: null, title: '정규시즌 6위', line: '한 걸음이 모자랐다. 짐을 싸는 손이 무겁다.' },
      { scene: 'mid', mood: null, title: '정규시즌 7위', line: '좋은 날도 있었지만 버티지 못한 시즌이었다.' },
      { scene: 'low', mood: 'sad', title: '정규시즌 8위', line: '팬들 앞에서 고개를 숙였다. 다음 시즌을 다짐한다.' },
      { scene: 'low', mood: 'sad', title: '정규시즌 9위', line: '관중석의 한숨이 길었다. 비시즌 훈련이 길어질 것 같다.' },
      { scene: 'last', mood: 'sad', title: '최하위…', line: '비 내리는 그라운드에 홀로 남아 한참을 서 있었다.' }
    ];
    var POST_CUT = 5;
    function signed(k, d) {
      var digits = C.records.RATE_DIGITS[k] != null ? C.records.RATE_DIGITS[k] : C.records.PENDING_FMT[k];
      var t = C.records.format(k, Math.abs(d));
      return (d > 0 ? '+' : '−') + (digits != null ? t : String(Math.round(Math.abs(d) * 100) / 100));
    }
    // 전년 대비 증감: 부호는 늘면 +(up), 줄면 −(down). 색은 좋아지면 빨강(good), 나빠지면 파랑(bad).
    // ERA·WHIP·FIP처럼 낮을수록 좋은 기록은 줄어야 빨강이다.
    function delta(parent, k, cur, prev, side) {
      if (typeof cur !== 'number' || typeof prev !== 'number' || !Number.isFinite(cur) || !Number.isFinite(prev)) return null;
      var d = k === 'ip' ? C.records.ipOuts(cur) - C.records.ipOuts(prev) : cur - prev;
      if (Math.abs(d) < 1e-9) return add(parent, el('small', '±0', 'same'));
      var txt = k === 'ip' ? (d > 0 ? '+' : '−') + C.records.ipText(Math.abs(d)) : signed(k, d);
      var good = side && C.records.lowerBetter(k, side) ? d < 0 : d > 0;
      return add(parent, el('small', txt, (d > 0 ? 'up' : 'down') + (good ? ' good' : ' bad')));
    }
    function statCompare(parent, side, block, prevBlock, keys) {
      var ul = add(parent, el('ul', null, 'stats'));
      keys.forEach(function (k) {
        var li = add(ul, el('li'));
        add(li, el('span', C.records.label(k, side)));
        add(li, el('b', cell(k, block && block[k])));
        delta(li, k, block && block[k], prevBlock && prevBlock[k], side);
      });
    }
    function growthCompare(parent, applied, before, after) {
      var ul = add(parent, el('ul', null, 'stats grow'));
      Object.keys(after.stats).forEach(function (k) {
        var li = add(ul, el('li'));
        add(li, el('span', STAT[k] || k));
        var value=C.create.ratingStat(k,after.stats[k],T), previous=before&&before.stats?before.stats[k]:after.stats[k]-((applied&&applied[k])||0);
        add(li,el('b',k==='velo'?value+'km/h':value));
        delta(li,'n',value,C.create.ratingStat(k,previous,T));
      });
    }
    function viewSeasonEnd() {
      var r = last && last.res, row = r && r.row;
      if (!row) { go('home'); return; }
      var prev = r.prev, p = state.player, rank = r.rank || row.rank, rc = REACT[rank] || REACT[6];
      if (r.abroad) {
        var war = Math.max(row.bat && row.bat.war || 0, row.pit && row.pit.war || 0);
        rc = war >= 4 ? { scene: 'top', mood: 'happy', title: leagueLabel(r.abroad) + ' 맹활약!', line: '낯선 땅에서 이름을 알렸다. 현지 언론이 연일 기사를 쓴다.' }
          : war >= 1.5 ? { scene: 'mid', mood: null, title: leagueLabel(r.abroad) + ' 시즌 종료', line: '적응하며 제 몫을 해냈다.' }
          : { scene: 'low', mood: 'sad', title: leagueLabel(r.abroad) + ' 시즌 종료', line: '벽이 높았다. 다음 시즌을 다짐한다.' };
        if (row.team && row.rank) rc.line = teamName(row.team) + ' ' + (row.league === 'us' && divName(row.team) ? divName(row.team) + ' ' : '') + row.rank + '위로 시즌을 마쳤다. ' + rc.line;
        rank = 99;
      }
      add(rootEl, el('h1', row.season + '번째 시즌 결산'));
      // 선수 프로필과 오버롤 크게
      var hero = add(rootEl, el('div', null, 'card hero'));
      portrait(hero, p.look, 128);
      var hb = add(hero, el('div', null, 'hero-info'));
      add(hb, el('h2', last.name + ' #' + p.number));
      add(hb, el('p', rowTeam(row) + ' · ' + row.age + '세' + (row.prole ? ' · ' + roleLabel(row.prole) : ''), 'muted'));
      var ov = add(hb, el('div', null, 'ovr-big'));
      add(ov, el('span', '종합', 'ovr-label'));
      add(ov, el('b', r.ovrAfter != null ? r.ovrAfter : row.ovr));
      delta(ov, 'n', r.ovrAfter, row.ovr);
      // 순위 리액션 컷씬
      var cut = add(rootEl, el('div', null, 'card cut cut-' + (r.champ ? 'champ' : rc.scene)));
      cut.setAttribute('data-rank', r.abroad ? 'abroad' : String(rank));
      if (ART && ART.scene) add(cut, ART.scene(doc, r.champ ? 'champ' : rc.scene, p.look, T, { teamId:row.team||curTeam(), color: teams[row.team] ? teams[row.team].color : null, mood: r.champ ? 'happy' : rc.mood }));
      if (r.moved) add(rootEl, el('p', r.moved.to === 'home' ? '국내 복귀! 다음 시즌부터 ' + teamName(r.moved.team) + ' 유니폼을 입는다.' : r.moved.to === 'fa' ? (r.moved.market ? 'FA 시장에 나왔다! 원소속팀을 포함한 구단 제안을 보고 다음 시즌 팀을 고른다.' : 'FA 이적! 다음 시즌부터 ' + teamName(r.moved.team) + ' 유니폼을 입는다.') : leagueLabel(r.moved.to) + ' 진출! 다음 시즌은 바다 건너에서 뛴다.', 'move-banner'));
      add(cut, el('h2', rc.title));
      add(cut, el('p', rc.line));
      if (rank <= POST_CUT) { var fb = add(rootEl, el('p', '가을야구 진출!!', 'fall-banner')); fb.setAttribute('data-act', 'fall-banner'); }
      if (r.champ) add(rootEl, el('p', r.abroad === 'us' ? '🏆 월드시리즈 우승!' : r.abroad === 'jp' ? '🏆 일본시리즈 우승!' : '🏆 한국시리즈 우승!', 'champ-banner'));
      // 이번 시즌 딴 타이틀(수상 일지에 적힘)
      var won = (row.titles || []).map(C.records.titleLabel).filter(Boolean);
      var nhs = C.records.rowNote({ pit: row.pit }, 'reg');
      if (won.length || nhs) { var tl = add(rootEl, el('p', '🎖 ' + won.concat(nhs ? [nhs] : []).join(' · ') + ' (수상 일지에 기록)', 'title-banner')); tl.setAttribute('data-act', 'title-banner'); }
      if (r.drop < 0) add(rootEl, el('p', leagueLabel(r.abroad) + '의 높은 벽: 성장 점수 ' + r.drop + '(오버롤이 높을수록 줄어듦)', 'muted small'));
      // 시즌 성적(전년 대비)
      C.records.sides(row.role).forEach(function (side) {
        add(rootEl, el('h3', side === 'P' ? '투구' : '타격'));
        statCompare(rootEl, side, side === 'P' ? row.pit : row.bat, prev && (side === 'P' ? prev.pit : prev.bat),
          side === 'P' ? ['g', 'ip', 'w', 'sv', 'hld', 'era', 'so', 'fip', 'war'] : ['g', 'pa', 'avg', 'hr', 'rbi', 'ops', 'babip', 'wrcPlus', 'war']);
      });
      if (!prev) add(rootEl, el('p', '첫 시즌이라 비교할 전년 기록이 없어요.', 'muted small'));
      add(rootEl, el('h3', '능력치 성장'));
      growthCompare(rootEl, r.applied, last.before, p);
      if (last.quick) {
        var q = last.quick;
        add(rootEl, el('p', '누적 자산 ' + C.salary.wonText(q.balance) + ' · 이번 시즌 +' + C.salary.wonText(q.assetGain), 'muted'));
        if (last.title) quickRecap(rootEl, last.title);
      }
      if (r.granted) {
        var card = add(rootEl, el('div', null, 'card notice'));
        add(card, el('p', '고유 기술 획득', 'muted small'));
        var nativeGrant=state.nativeUnique===r.granted;
        if(nativeGrant&&typeof o.nativeSkillIcon==='function'){try{var icon=o.nativeSkillIcon(40);if(icon)add(card,icon);}catch(e){}}
        add(card, el('h2', nativeGrant?r.granted:A.skillLabel(r.granted, last.name)));
        add(card, el('p', nativeGrant&&typeof o.nativeSkillDesc==='function'?o.nativeSkillDesc(r.granted):A.skillTooltip(r.granted)));
      }
      var rc2 = r.retire || {};
      if (!last.quick && !(rc2.forced && state.stage === 'pro')) dealCard(rootEl);
      var row2 = add(rootEl, el('div', null, 'row'));
      if (rc2.forced && state.stage === 'pro') {
        add(rootEl, el('p', '몸이 더는 따라 주지 않는다. 이번 시즌을 끝으로 은퇴한다.', 'warn'));
        button(row2, '은퇴식', 'retire-yes', doRetire, 'btn gold');
      } else {
        button(row2, '다음 시즌', 'next-season', function () { if (last.quick) quickScreen('home'); else go('home'); }, 'btn primary');
        if (rc2.can && state.stage === 'pro') button(row2, '은퇴하기', 'retire-ask', function () { go('retireAsk'); }, 'btn ghost');
      }
      button(row2, '기록실', 'records', function () { go('records'); });
    }

    // ---- 순위표 ----
    function table(parent, headers, rows, mark) {
      var tb = add(parent, el('table'));
      var tr = add(add(tb, el('thead')), el('tr'));
      headers.forEach(function (h) { add(tr, el('th', h)); });
      var body = add(tb, el('tbody'));
      rows.forEach(function (r, i) {
        var line = add(body, el('tr', null, mark && mark(i) ? 'me' : ''));
        r.forEach(function (c) { add(line, el('td', c)); });
      });
      return tb;
    }
    function viewStandings() {
      add(rootEl, el('h1', state.seasonNo + '번째 시즌 순위표'));
      var rows = F.standings(state), me = curTeam(), s0 = state.season;
      if (s0 && s0.full) add(rootEl, el('p', leagueLabel(s0.abroad), 'muted'));
      // 미국은 지구별 순위(F.standings가 AL 동·중·서, NL 동·중·서 순으로 지구마다 1~5위). 표는 지금처럼 한 장에 리그 칸
      var divOf = function (id) { var t = teams[id]; return t && t.league ? (divName(id) || t.league) : ''; };
      var withDiv = !!(s0 && s0.full);
      table(rootEl, ['순위', '구단'].concat(withDiv ? ['리그'] : []).concat(['경기', '승', '무', '패', '승률', '게임차']), rows.map(function (r) {
        return [r.rank, teamName(r.team)].concat(withDiv ? [divOf(r.team)] : []).concat([r.g, r.w, r.d, r.l, cell('pct', r.pct), r.gb ? cell('gb', r.gb) : '-']);
      }), function (i) { return rows[i].team === me; });
      var s = state.season;
      if (s.ps) {
        add(rootEl, el('h2', '가을야구'));
        s.ps.series.forEach(function (x) {
          if (x.lo == null) return;
          var sid = function (v) { return v && typeof v === 'object' ? v.team : v; };   // 해외 대진은 시드가 {team, lg, seed}
          var hi = sid(s.ps.seeds[x.hi]), lo = sid(s.ps.seeds[x.lo]);
          add(rootEl, el('p', STAGE[x.k] + ': ' + teamName(hi) + ' ' + x.w[0] + ' : ' + x.w[1] + ' ' + teamName(lo) + (x.done ? ' (끝)' : ''), 'muted'));
        });
      }
      if (s.champ) add(rootEl, el('p', '우승: ' + teamName(s.champ), 'big'));
      button(rootEl, '돌아가기', 'back', function () { go('home'); });
    }

    // ---- 기록실 ----
    // 기록실: 정규시즌·가을야구 분리(리그 기록실처럼 시즌 종류를 골라 본다). 시즌 줄을 누르면 팀별 분할·구종 상세.
    var recMode = 'reg', recSeason = null;
    function recBlock(r, which, side) { var src = which === 'post' ? (r.post || {}) : r; return (src[side === 'P' ? 'pit' : 'bat']) || {}; }
    function recTable(parent, side, rows, which, act, role) {
      var cols = C.records.columns(side);
      var keys = side === 'P' ? {} : null;
      var tb = add(parent, el('table', null, 'records'));
      tb.setAttribute('data-act', act);
      var tr = add(add(tb, el('thead')), el('tr'));
      var head = ['시즌', '나이', '소속'].concat(side === 'P' ? ['보직'] : ['종합']).concat(cols.map(function (k) { return C.records.label(k, side); })).concat(['비고']);
      head.forEach(function (h) { add(tr, el('th', h)); });
      var body = add(tb, el('tbody'));
      rows.forEach(function (r) {
        var b = recBlock(r, which, side);
        var line = add(body, el('tr', null, 'pick'));
        line.setAttribute('data-act', 'season-' + r.season);
        line.addEventListener('click', function () { if (busy) return; recSeason = r.season; go('season'); });
        if (side === 'P') { keys = {}; C.records.roleKeys(groupOf(r.prole)).forEach(function (k) { keys[k] = true; }); }
        [r.season, r.age, rowTeam(r), side === 'P' ? (r.prole ? roleLabel(r.prole) : '-') : r.ovr].forEach(function (c) { add(line, el('td', c)); });
        cols.forEach(function (k) { add(line, el('td', cell(k, b[k]), keys && keys[k] ? 'key' : null)); });
        // 비고: 그 시즌 타이틀(정규시즌 표만)과 노히트노런·퍼펙트게임
        add(line, el('td', C.records.rowNote(r, which) || '-', 'note'));
      });
      return tb;
    }
    // 수상 일지: 시즌 | 나이 | 소속 | 타이틀 | 비고. 타이틀은 그 시즌 리그 1위 추정값과 비교해 판정(추정)
    function awardTable(parent, records) {
      add(parent, el('h2', '수상 일지'));
      var log = C.records.awardLog(records);
      if (!log.length) { var e = add(parent, el('p', '아직 딴 타이틀이 없어요. 리그 1위 기록을 내거나 노히트노런·퍼펙트게임을 하면 적혀요.', 'muted')); e.setAttribute('data-act', 'award-empty'); return null; }
      var tb = table(add(parent, el('div', null, 'scroll')), ['시즌', '나이', '소속', '타이틀', '비고'], log.map(function (x) {
        var rec = records.filter(function (r) { return r.season === x.season; })[0] || x;   // 시즌 중 이적이면 'A→B (토탈)'
        return [x.season + '번째 시즌', x.age + '세', rowTeam(rec), x.title, x.note || '-'];
      }));
      tb.setAttribute('data-act', 'award-log');
      if (log.some(function (x) { return x.est; })) add(parent, el('p', '‘지난 기록으로 판정’은 수상 일지가 생기기 전 시즌을 남은 기록으로 다시 판정한 줄이에요.', 'muted small'));
      return tb;
    }
    function viewRecords() {
      var S = recSrc(), p = S;
      add(rootEl, el('h1', p.name + ' 기록실'));
      if (!S.records.length) add(rootEl, el('p', '아직 끝난 프로 시즌이 없어요. 시즌을 마치면 한 줄씩 쌓입니다.', 'muted'));
      else {
        var tabs = add(rootEl, el('div', null, 'row tabs'));
        button(tabs, '정규시즌', 'records-reg', function () { recMode = 'reg'; go('records'); }, recMode === 'reg' ? 'btn primary' : 'btn');
        button(tabs, '가을야구', 'records-post', function () { recMode = 'post'; go('records'); }, recMode === 'post' ? 'btn primary' : 'btn');
        add(rootEl, el('p', '시즌 줄을 누르면 팀별 기록' + (p.role !== 'B' ? '과 구종별 구속·구사율' : '') + '을 볼 수 있어요.' + (p.role !== 'B' ? ' 굵은 글씨는 그 시즌 보직의 핵심 기록이에요.' : ''), 'muted small'));
        C.records.sides(p.role).forEach(function (side, i) {
          var rows = S.records.filter(function (r) { return recMode === 'reg' || C.records.used(recBlock(r, 'post', side), side); });
          if (p.role === 'TW') add(rootEl, el('h2', side === 'P' ? '투구' : '타격'));
          if (!rows.length) { add(rootEl, el('p', '가을야구에 나간 시즌이 아직 없어요.', 'muted')); return; }
          var wrap = add(rootEl, el('div', null, 'scroll'));
          recTable(wrap, side, rows, recMode, (recMode === 'post' ? 'records-post-table' : 'records-table') + (i === 0 ? '' : '-' + side));
        });
        if (recMode === 'reg') awardTable(rootEl, S.records);
        if (recMode === 'reg' && S.records.some(function (r) { return typeof r.salary === 'number'; })) { add(rootEl, el('h2', '연도별 연봉')); salaryTable(add(rootEl, el('div', null, 'scroll')), S.records, 'salary-table'); }
        add(rootEl, el('h2', '통산 기록 합계'));
        totalsTable(rootEl, p.role, '정규시즌', C.records.totals(S.records), 'totals-reg');
        totalsTable(rootEl, p.role, '가을야구', C.records.totals(S.records, 'post'), 'totals-post');
      }
      button(rootEl, '돌아가기', 'back', function () {
        if (legendSel) { var from = legendSel.from; legendSel = null; go(from); return; }
        go(state.stage === 'retired' ? 'career' : 'home');
      });
    }
    function simpleTable(parent, side, labels, rows, act) {
      var cols = C.records.columns(side);
      var tb = table(parent, labels.concat(cols.map(function (k) { return C.records.label(k, side); })), rows.map(function (x) {
        return x.head.concat(cols.map(function (k) { return cell(k, x.b && x.b[k]); }));
      }));
      tb.setAttribute('data-act', act);
      return tb;
    }
    function viewSeason() {
      var r = null;
      recSrc().records.forEach(function (x) { if (x.season === recSeason) r = x; });
      if (!r) { go('records'); return; }
      add(rootEl, el('h1', r.season + '번째 시즌 상세'));
      add(rootEl, el('p', rowTeam(r) + ' · ' + r.age + '세 · 종합 ' + r.ovr + (r.prole ? ' · ' + roleLabel(r.prole) : '') + (r.position && r.role !== 'P' ? ' · ' + posLabel(r.position) : ''), 'muted'));
      C.records.sides(r.role).forEach(function (side) {
        var blk = side === 'P' ? 'pit' : 'bat', tag = r.role === 'TW' ? (side === 'P' ? ' · 투구' : ' · 타격') : '';
        var parts = (r.parts || []).filter(function (pt) { return pt.team && C.records.used(pt[blk], side); });
        add(rootEl, el('h3', '정규시즌 팀별' + tag));
        var rows = (parts.length > 1 ? parts : []).map(function (pt) { return { head: [teamName(pt.team)], b: pt[blk] }; });
        rows.push({ head: [parts.length > 1 ? '토탈' : rowTeam(r)], b: r[blk] });
        simpleTable(add(rootEl, el('div', null, 'scroll')), side, ['소속'], rows, 'season-parts-' + side);
        if (C.records.used(r.post && r.post[blk], side)) {
          add(rootEl, el('h3', '가을야구' + tag));
          simpleTable(add(rootEl, el('div', null, 'scroll')), side, ['소속'], [{ head: [rowTeam(r)], b: r.post[blk] }], 'season-post-' + side);
        }
      });
      if (r.role !== 'B') {
        add(rootEl, el('h3', '구종별 평균 구속·구사율'));
        var mix = C.records.pitchMix(r.pitches);
        if (!mix.length) add(rootEl, el('p', '이 시즌 투구 기록이 없어요.', 'muted'));
        else {
          var tb = table(add(rootEl, el('div', null, 'scroll')), ['구종', '구사율', '평균 구속', '투구 수'], mix.map(function (m) {
            return [pitchLabel(m.id), m.share.toFixed(1) + '%', m.velo == null ? '-' : m.velo.toFixed(1) + 'km/h', m.n];
          }));
          tb.setAttribute('data-act', 'season-pitches');
        }
      }
      button(rootEl, '기록실로', 'back', function () { go('records'); });
    }

    function viewError() {
      add(rootEl, el('h1', '문제가 생겼어요'));
      add(rootEl, el('p', last && last.error ? last.error : '알 수 없는 오류', 'muted'));
      button(rootEl, '홈으로', 'back', function () { go(state ? 'home' : 'start'); });
    }

    var VIEWS = {
      start: viewStart, make: viewMake, type: viewType, home: viewHome, confirmReset: viewConfirmReset, grade: viewGrade, draft: viewDraft,
      event: viewEvent, play: viewPlay, eventResult: viewEventResult, seasonEnd: viewSeasonEnd, standings: viewStandings, records: viewRecords, season: viewSeason, error: viewError,
      retireAsk: viewRetireAsk, career: viewCareer, perks: perksView, legends: function () { viewLegends(false); }, hall: function () { viewLegends(true); }
    };
    function render() {
      clear();
      if (state && view === 'home' && pendingOf()) view = 'event';
      if (view === 'play' && !live) view = state && pendingOf() ? 'event' : 'home';
      if (state && !state.player.typeFixed && ['type', 'error', 'confirmReset'].indexOf(view) < 0) view = 'type';
      if (state && view === 'home' && state.stage === 'draft') view = 'draft';
      if (legendSel && view !== 'records' && view !== 'season') legendSel = null;   // 역대 선수 기록은 기록실·시즌 상세에서만
      if (!state && ['start', 'make', 'error', 'legends', 'hall'].concat(legendSel ? ['records', 'season'] : []).indexOf(view) < 0) view = 'start';
      if (state && state.stage === 'retired' && ['career', 'perks', 'records', 'season', 'legends', 'hall', 'error', 'confirmReset'].indexOf(view) < 0) view = 'career';
      if (rootEl.style) rootEl.style.maxWidth=view==='play'&&live&&live.defenseMode?'1120px':'';
      (VIEWS[view] || viewStart)();
      add(rootEl, el('p', 'v' + (o.version || ''), 'ver'));
      if (rootEl.setAttribute) rootEl.setAttribute('data-view', view);
    }

    state = loadSaved();
    if (state) view = state.stage === 'retired' ? 'career' : state.player.typeFixed ? 'home' : 'type';
    render();
    return { render: render, state: function () { return state; }, view: function () { return view; } };
  }

  return { mount: mount };
});;
var DATA = {"tuning":{"version":1,"_note":"선수 키우기 밸런스 상수는 이 파일 한곳에 둔다. (추정) 표시 값은 인계 문서의 추정치이며 4단계 밸런스에서 조정한다.","start":{"age":16,"proAge":19,"teamCount":10,"_note":"고1(16세)에 시작해 고3(18세)까지 고교 시즌, 19세에 프로 입단"},"velo":{"min":138,"max":158,"mean":144,"sigmaLow":4,"sigmaMid":3,"midMax":149,"decay":0.19,"cap":165,"floor":120,"ageOffset":2},"pitcher":{"sum":100,"statMin":20,"statMax":80},"batter":{"sum":150,"contactPowerMax":100,"statMin":20,"statMax":99,"speedStartMax":70},"statCap":{"min":20,"max":99,"soft":{"power":18,"speed":12}},"types":{"P":[{"id":"control","label":"제구형"},{"id":"breaking","label":"변화구형"},{"id":"power","label":"강속구형"}],"B":[{"id":"contact","label":"컨택형"},{"id":"slugger","label":"장타형"},{"id":"speed","label":"주루형"}]},"recommend":{"P":{"powerVelo":147,"powerStuffGap":20,"controlGap":10},"B":{"speedMin":65}},"overall":{"_note":"오버롤 상한 99: 모든 능력치 99(구속 160 이상)면 99가 되도록 가중치 합 1","P":{"control":0.45,"stuff":0.45,"veloScore":0.1},"B":{"contact":0.42,"power":0.42,"speed":0.16},"veloScore":{"lo":130,"hi":160,"min":20,"max":99},"max":99},"growth":{"near99":{"from":85,"min":0.28},"ageCurve":[{"maxAge":16,"base":5},{"maxAge":17,"base":5},{"maxAge":18,"base":4},{"maxAge":19,"base":4},{"maxAge":20,"base":4},{"maxAge":21,"base":3},{"maxAge":22,"base":3},{"maxAge":23,"base":2},{"maxAge":24,"base":2},{"maxAge":25,"base":2},{"maxAge":26,"base":1},{"maxAge":27,"base":1},{"maxAge":28,"base":1},{"maxAge":29,"base":0},{"maxAge":30,"base":0},{"maxAge":31,"base":-1},{"maxAge":32,"base":-2},{"maxAge":33,"base":-2},{"maxAge":34,"base":-3},{"maxAge":35,"base":-3},{"maxAge":36,"base":-4},{"maxAge":37,"base":-4},{"maxAge":38,"base":-5},{"maxAge":99,"base":-6}],"superProspect":{"_note":"슈퍼 유망주(사용자 지정 2026-12-13: 상위 5%). 잠재력 뽑기 상위 share 구간이 해당. 나이 곡선을 ageCurve 대신 superCurve로 써서 10대 후반~20대 초반에 크게 오르고 25~27세에 정점. maxAge 30 이후는 ageCurve(하락) 그대로. 수치는 추정(시뮬레이션으로 맞춤).","share":0.05,"superCurve":[{"maxAge":19,"base":6.5},{"maxAge":22,"base":3.8},{"maxAge":25,"base":1.2},{"maxAge":27,"base":0.5},{"maxAge":30,"base":-0.6}]},"topDamp":{"_note":"v10(사용자 요청 2026-12-13: 슈퍼 유망주 중 99 도달 약 5%). 오버롤이 from 이상이면 오르는 성장 점수에 max(min, 1 - (오버롤 - from) × perPoint)를 곱한다(모든 선수). 슈퍼 유망주 28~30세는 -0.6(25~27세 정점 유지). 성장 시뮬레이션(성적 0.8 = wRC+ 140급, 이벤트·훈련 제외) 기준 슈퍼 유망주 99 도달 88.5% → 4.9%. 수치는 추정.","from":88,"perPoint":0.09,"min":0.1},"seasonSd":1.2,"perfBonusMax":0.8,"veloPerPoint":0.25,"weights":{"P":{"power":{"velo":0.4,"stuff":0.45,"control":0.15},"control":{"control":0.7,"stuff":0.2,"velo":0.1},"breaking":{"stuff":0.6,"control":0.3,"velo":0.1}},"B":{"contact":{"contact":0.6,"power":0.2,"speed":0.2},"slugger":{"power":0.6,"contact":0.25,"speed":0.15},"speed":{"speed":0.55,"contact":0.3,"power":0.15}}},"declineBias":{"speed":1.5,"velo":1.3},"training":{"chance":0.08,"maxAge":32},"_note":"성장곡선(추정): 나이별 오버롤 변화 점수. 16~20세 빠른 상승, 23~28세 완만, 29~30세 정점 유지, 31세부터 하락. 상승분은 잠재력(potential 0.55~1.15)을 곱하고, 하락분은 잠재력이 높을수록 덜 떨어진다. 점수는 오버롤 점수 단위이며 유형 가중치로 능력치에 나눈다. 모양만 '벤치에서 발롱까지'류 축구 커리어 게임의 빠른 성장·정점·하락을 참고(공개 수치 자료 없음).","declineKeep":{"base":1.3,"perPotential":0.5}},"league":{"games":144,"postseasonTeams":5},"sim":{"baseRuns":4.4,"pivot":62,"batExp":1.8,"pitExp":1.5,"homeAdv":1.04,"minLambda":0.5,"extraInnings":3,"tieBreakMul":2.2},"playing":{"base":0.35,"perOvr":0.012,"perTrust":0.004,"ovrPivot":60,"trustPivot":50,"min":0.05,"max":0.98,"starterLine":0.5,"_starterNote":"v10: 선발 출장 확률이 starterLine 이상이면 주전으로 보고 대타 이벤트를 선발 출장 타석(starterView)으로 보여 준다. 0.5 = 나가는 날이 더 많은 선수(추정 기준)."},"events":{"guaranteedAt":0.33,"positionEvolution":{"catcherAge":30,"centerSpeed":52},"regular":{"min":4,"max":8},"post":{"min":1,"max":5},"status":{"min":0,"max":100},"statusInit":{"fame":10,"clubTrust":50,"managerTrust":50,"opinion":50},"chanceMod":{"min":-20,"max":20},"quickStatus":{"_note":"퀵 모드: 이벤트 화면이 없어 인기·여론이 거의 오르지 않으므로(측정: 프로 시즌당 인기 0, 여론 -4.2, 일반 모드 인기 +4.8, 여론 +0.4) 학년·시즌 끝마다 이 범위에서 무작위로 올린다(추정, 사용자 요청 12-17). 신뢰도는 출전 기회·우승 확률에 걸려 건드리지 않는다.","hs":{"fame":[1,5],"opinion":[0,3]},"pro":{"fame":[2,8],"opinion":[2,8]}},"titleMoment":{"_note":"일반 모드 우승 직전 장면: 우승을 결정지을 수 있는 경기마다 이 확률로 직접 플레이 장면을 띄운다(추정, 사용자 요청 12-17). 퀵 모드는 항상 뜬다.","chance":0.4},"injury":{"_note":"(추정) 한 시즌에 부상 이벤트는 최대 seasonMax번. 공개 자료: 미국 리그 2023년 부상자 명단 등재 848회·결장 44,461일(등재 1회 평균 약 52일). 선수 1명이 한 시즌 0.5회 안팎 등재되는 셈이라 게임은 짧은 부상 위주로 시즌당 0.5회 안팎을 목표로 한다. 측정 전후 수치는 인계 문서 진행 기록.","seasonMax":1}},"skills":{"minOverall":75,"maxUnique":1,"grantChance":1,"fallbackRoleOnly":true,"uniqueOverall":90,"uniqueChampOverall":85,"_note":"minOverall: 특성 슬롯이 없는 판(가명판) 기준. 실명판 고유 기술(사용자 12-13): 최고 종합 uniqueOverall(90) 이상, 또는 최고 종합 uniqueChampOverall(85) 이상 + 우승 경험(85 찍은 해 우승, 우승 뒤 85, 85 뒤 우승). 시즌 결산 때 판정."},"records":{"maxSeasons":40},"legacy":{"_note":"은퇴·명예의 전당·영구 결번 기준(전부 추정, 리그 공식 기준 아님). 은퇴는 minAge부터 직접 고르고, earlyAge 이후 오버롤이 earlyOvr 아래면 일찍 은퇴 가능, forcedAge 또는 forcedOvrAge 이후 오버롤 forcedOvr 아래면 강제 은퇴. 명예의 전당은 프로 minSeasons 이상 + 통산 WAR(war.bat 타자, war.tw 투타 겸업, war.pit 투수) 이상 또는 대기록(milestones) 하나 이상. 이 게임 경기 엔진은 한 시즌 기록이 실제보다 큰 편이라(평균 주전이 20시즌 넘게 뛰면 2300안타 안팎) 대기록 기준을 실제 대기록보다 크게 잡았다. 사용자 요청(2026-12-13)으로 기준을 올려, 기본 선택 커리어 60명 시뮬레이션에서 명예의 전당 15%(9명), 영구 결번 5%(3명)가 되게 맞춤(이전 기준은 같은 60명에서 38%·10%). 영구 결번은 명예의 전당 + 원클럽맨(국내 한 팀, 해외 갔다가 같은 팀 복귀는 인정) 국내 minTeamSeasons 이상 + 압도적(WAR retireNo.war 이상 또는 대기록의 milestoneMul배) + 그 팀 우승 champs회 이상.","retire":{"minAge":34,"earlyAge":30,"earlyOvr":55,"forcedAge":42,"forcedOvrAge":36,"forcedOvr":58},"hof":{"minSeasons":10,"war":{"bat":200,"tw":170,"pit":70},"milestones":{"bat":{"h":4000,"hr":850},"pit":{"w":260,"sv":850,"hld":450}}},"retireNo":{"war":{"bat":220,"tw":190,"pit":85},"milestoneMul":1.4,"minTeamSeasons":10,"champs":1},"maxLegends":50},"save":{"maxBytes":262144,"maxDepth":8,"maxArray":3000,"maxString":2000,"maxKeys":200},"adapter":{"_note":"어댑터 공통 상수. 팀 전력은 리그 평균 대비 비율로 sim.pivot에 맞춘다. moment는 엔진 연결 전 플레이 이벤트 결과 가중치: base + per × (능력치 − 50), 최소 minWeight (추정).","defaultSpeed":50,"lineup":9,"rotation":5,"bullpen":6,"starterWeight":0.65,"moment":{"minWeight":0.5,"defaultWeight":1,"outcomes":{"hr":{"base":4,"stat":"power","per":0.15},"hit":{"base":22,"stat":"contact","per":0.3},"walk":{"base":9,"stat":"contact","per":0.05},"out":{"base":57,"stat":"contact","per":-0.3},"gidp":{"base":8,"stat":"speed","per":-0.1},"escape":{"base":45,"stat":"stuff","per":0.4},"one_run":{"base":25,"stat":"control","per":0},"run":{"base":22,"stat":"control","per":-0.3},"grand_slam":{"base":4,"stat":"stuff","per":-0.08},"save":{"base":75,"stat":"stuff","per":0.4},"blown":{"base":25,"stat":"stuff","per":-0.4}}}},"engine":{"_note":"경기 엔진 연결(3단계). 타구 판정은 실명판 bipJudge를 빌드 때 가져와 쓰고, 여기에는 투구 조준·투수 교체·주자 진루 숫자만 둔다. 스트라이크 존·스윙 식 계수는 실명판과 같은 값, 나머지는 리그 평균(경기당 팀 4.4~4.8점)에 맞춘 추정값.","lineup":9,"rotation":5,"bullpen":6,"innings":9,"extraInnings":3,"zoneX":0.257,"zoneLow":0.413,"zoneHigh":1.087,"zoneAim":0.42,"zoneAimBall":0.1,"zoneAimStrike":0.08,"breakingShare":0.4,"aiSd":1.4,"aiSdK":0.006,"hbpBase":0.006,"hbpPerCtl":0.0002,"fatigueFrom":70,"starterPitches":100,"mePitchBonus":5,"starterHook":6,"relieverPitches":30,"winOuts":15,"run":{"speedK":0.15,"firstHomeOn2B":0.45,"secondHomeOn1B":0.6,"firstThirdOn1B":0.28,"dp":0.45,"homeForce":0.8,"homeDP":0.45,"thirdDP":0.25,"triple":0.0033,"thirdHomeOnGround":0.45,"sacFly":0.6,"tagSecond":0.3},"steal":{"minSpeed":65,"tryPer":0.01,"base":0.65,"per":0.008},"roles":{"_note":"보직별 등판 조건(추정). inn=이닝 범위, lead=내 팀 리드 범위(음수는 뒤짐), outs=최대 아웃 수, pc=최대 투구 수, every=선발 등판 간격(경기)","SP":{"start":true,"every":5},"OP":{"start":true,"every":3,"outs":3,"pc":30},"WIN":{"inn":[6,7],"lead":[1,3],"outs":3,"pc":35},"SETUP":{"inn":[8,8],"lead":[1,3],"outs":3,"pc":35},"CL":{"inn":[9,12],"lead":[1,3],"outs":3,"pc":40},"CHASE":{"inn":[6,8],"lead":[-3,-1],"outs":3,"pc":35},"LONG":{"inn":[3,6],"lead":[-9,-3],"outs":9,"pc":70,"afterShelled":true},"MOP":{"inn":[6,9],"lead":[-15,-5],"outs":6,"pc":50},"SWING":{"start":true,"every":12,"inn":[3,6],"lead":[-9,-3],"outs":9,"pc":70,"afterShelled":true}},"maxStraight":3,"openerOuts":3,"leaguePitches":{"_note":"리그 선수 구종 수(구위가 높을수록 많게, 추정)","base":["ff","sl"],"extra":["ch","cu","fc","fs","ft","fk","si"],"per":20},"live":{"_note":"직접 플레이 화면. slow=본게임 SLOW(체감 비행 시간 배수), grace=공이 도착한 뒤 스윙을 받아 주는 여유(초). 엔진 판정은 slow로 나눈 시간차로 한다.","slow":1.4,"grace":0.25}},"twoWay":{"_note":"투타 겸업(추정): 두 능력치 합을 조금씩 낮춰 시작, 타자로 뛰고 선발 로테이션 6경기마다 한 번 등판","pitcherSum":90,"batterSum":135,"ovrMinorShare":0.08,"startEvery":6,"growthShare":0.85},"positions":[{"id":"C","label":"포수"},{"id":"1B","label":"1루수"},{"id":"2B","label":"2루수"},{"id":"3B","label":"3루수"},{"id":"SS","label":"유격수"},{"id":"LF","label":"좌익수"},{"id":"CF","label":"중견수"},{"id":"RF","label":"우익수"},{"id":"DH","label":"지명타자"}],"pitchRoles":[{"id":"SP","label":"클래식 선발","group":"선발"},{"id":"OP","label":"오프너","group":"선발"},{"id":"WIN","label":"필승조","group":"중간계투"},{"id":"CHASE","label":"추격조","group":"중간계투"},{"id":"LONG","label":"롱릴리프","group":"중간계투"},{"id":"MOP","label":"패전처리","group":"중간계투"},{"id":"SETUP","label":"셋업맨","group":"중간계투"},{"id":"SWING","label":"스윙맨","group":"중간계투"},{"id":"CL","label":"마무리","group":"마무리"}],"roleAssign":{"autoMajorShare":0.8,"autoWeights":{"SP":52,"SETUP":27,"CL":21,"OP":10,"WIN":23,"CHASE":14,"LONG":20,"MOP":10,"SWING":23},"_note":"희망 보직이 받아들여질 확률 = base + (오버롤-pivot)×perOvr + (감독 신뢰-50)×perTrust (추정). 안 되면 fallback 보직","base":0.55,"pivot":60,"perOvr":0.025,"perTrust":0.004,"min":0.1,"max":0.97,"fallback":{"SP":"SWING","OP":"LONG","CL":"SETUP","SETUP":"WIN","WIN":"CHASE","SWING":"LONG","LONG":"MOP","CHASE":"MOP","MOP":"MOP"}},"pitches":{"_note":"구종: dv=직구 대비 구속 차(km/h), brk=변화구 여부, w=시작 구종 뽑기 가중치. 시작 2~4개, 최대 6개(추정)","list":[{"id":"ff","label":"포심","dv":0,"brk":false,"w":0},{"id":"ft","label":"투심","dv":-3,"brk":false,"w":3},{"id":"si","label":"싱커","dv":-4,"brk":false,"w":2},{"id":"fc","label":"커터","dv":-6,"brk":true,"w":3},{"id":"sl","label":"슬라이더","dv":-12,"brk":true,"w":6},{"id":"cu","label":"커브","dv":-22,"brk":true,"w":5},{"id":"ch","label":"체인지업","dv":-14,"brk":true,"w":5},{"id":"fs","label":"스플리터","dv":-10,"brk":true,"w":3},{"id":"fk","label":"포크","dv":-12,"brk":true,"w":3},{"id":"kn","label":"너클","dv":-38,"brk":true,"w":0.3}],"countWeights":[0,0,4,4,2],"max":6,"lvMin":40,"lvMax":65,"lvCap":99,"stuffPerLv":0.3,"firstShare":2.6},"look":{"_note":"도트 프로필 선택지(색은 화면 그림에만 쓴다)","skin":["#f6d3b3","#e8b48f","#c98b5e","#a8693f","#7a4a2a","#4f2f1c"],"hair":[{"id":"short","label":"짧은 머리"},{"id":"buzz","label":"까까머리"},{"id":"side","label":"옆가르마"},{"id":"long","label":"긴 머리"},{"id":"bald","label":"민머리"}],"hairColor":["#1b1b1b","#4a2f1a","#8a5a2b","#d9b45a","#b0b0b0"],"beard":[{"id":"none","label":"없음"},{"id":"stubble","label":"수염 자국"},{"id":"mustache","label":"콧수염"},{"id":"goatee","label":"턱수염"},{"id":"full","label":"덥수룩"}],"eyes":[{"id":"dot","label":"점눈"},{"id":"line","label":"실눈"},{"id":"big","label":"큰 눈"}]},"numbers":{"min":0,"max":99},"hs":{"_note":"고교 시즌(고1~고3): 학년마다 이벤트 1~2개 + 직접 플레이 1회. 성적은 오버롤로 만든 간이 기록(추정). 상대는 프로 팀 선수 능력치×oppScale","grades":3,"events":{"min":1,"max":2},"games":30,"oppScale":0.78,"bat":{"paPerGame":4.1,"avgBase":0.18,"avgPerOvr":0.0035,"hrBase":0.004,"hrPerOvr":0.0007,"bbRate":0.1,"soBase":0.24,"soPerOvr":-0.0025},"pit":{"ipPerGame":4.5,"appear":0.6,"eraBase":7.5,"eraPerOvr":-0.08,"soPer9Base":4,"soPer9PerOvr":0.09,"bbPer9":3.6}},"draft":{"_note":"고3 성적·오버롤·인지도로 점수, 약한 팀부터 지명(추정). 110순번 밖이면 육성선수 계약","rounds":11,"perfK":8,"fameK":0.05,"noiseSd":2.5,"topScore":72,"pickPerPoint":4.2,"undrafted":110,"presetRetired":2},"abroad":{"_note":"해외 진출(추정). 리그 규정 공개 자료: 포스팅은 국내 7시즌 이상 + 구단 동의, 국내 FA는 8시즌(나무위키 'FA 제도' 문서, 뉴시스 2021-01-03). 게임은 국내 프로 7시즌을 마친 뒤(8번째 시즌 중) 제안 이벤트가 나오고, 수락하면 그 시즌이 끝난 뒤 떠난다. 해외 시즌은 경기 단위 대신 오버롤로 만든 간이 기록(diff만큼 오버롤을 깎아 계산), 해외 가을야구는 없음. 수치는 추정.","events":{"min":2,"max":3},"_v10Note":"v10(사용자 요청 2026-12-13): 실명판은 해외 리그도 구단(미국 30·일본 12)·일정·가을야구를 국내처럼 치른다(경기 수 leagues.games, 이벤트는 정규시즌 표 + 해외 표). 진출·만료 때 FA처럼 0~4개 구단 제안(offers: 오버롤 ovr0 아래면 0개 쪽, ovr4 위면 4개 쪽). 계약기간·옵트아웃·위약금(contract), 만료 뒤 국내 1~2개+미·일 각 0~2개(market). 해외 시즌 성장 하락(growth: 오버롤 safeOvr 아래면 최대 maxPenalty만큼 성장 점수를 깎는다, span에 걸쳐 줄어듦). 구단 자료가 없는 가명판은 예전처럼 간이 기록. 수치는 모두 추정.","offers":{"us":{"ovr0":72,"ovr4":90,"sd":0.8},"jp":{"ovr0":64,"ovr4":84,"sd":0.8}},"contract":{"years":[{"maxAge":27,"terms":[2,3,4,5]},{"maxAge":31,"terms":[1,2,3,4]},{"maxAge":99,"terms":[1,1,2]}],"rookieYears":3,"spread":[0.8,1.25],"_overNote":"제안 배율(사용자 요청 12-14 '오버페이 과감하게'): 헐값 low·적정 fair·오버페이 over. 오버페이 가중치 = wOver×(wOverBase+wOverPerf×성적), 오버페이 폭 = over + [overLoPerf, overHiPerf]×성적(성적 1이면 1.5~2.3배). 추정.","over":{"low":[0.7,0.9],"fair":[0.9,1.15],"over":[1.25,1.6],"overLoPerf":0.25,"overHiPerf":0.7,"wLow":1,"wFair":1.2,"wOver":1,"wOverBase":0.4,"wOverPerf":1.2},"long":{"minOvr":90,"maxAge":29,"chance":0.5,"terms":[6,8,10,12],"_note":"젊은 최정상급 초장기 계약(미국 리그 10년 이상 대형 계약 사례 반영, 확률·기간 추정)"},"optOutChance":0.35,"penaltyRate":0.3},"market":{"twoKbo":0.5,"maxPerLeague":2},"growth":{"us":{"safeOvr":92,"span":14,"maxPenalty":3.0},"jp":{"safeOvr":91,"span":15,"maxPenalty":2.7}},"eventAbroadShare":0.3,"leagues":{"us":{"label":"미국 리그","team":"미국 리그 구단","games":162,"diff":8},"jp":{"label":"일본 리그","team":"일본 리그 구단","games":143,"diff":4}},"lg":{"ops":0.72,"era":4.2,"fipC":3.1},"bat":{"paPerGame":4.1,"avgBase":0.255,"avgPerOvr":0.0035,"hrBase":0.025,"hrPerOvr":0.0011,"bbBase":0.08,"bbPerOvr":0.001,"soBase":0.21,"soPerOvr":-0.002,"wrcPerOps":300},"pit":{"spStarts":30,"spIp":5.6,"spIpPerOvr":0.04,"rpGames":62,"eraBase":4.2,"eraPerOvr":-0.07,"k9Base":8,"k9PerOvr":0.09,"bb9Base":3.3,"bb9PerOvr":-0.025}},"fa":{"_note":"FA 자격(리그 규정 공개 자료: 국내 첫 FA는 정규시즌 8시즌, 대졸 7시즌, 1시즌은 145일 이상 1군 등록. 나무위키 FA 제도 문서, 뉴시스 2021-01-03). 게임은 고졸 기준 first시즌째 시즌 중에 묻고 시즌이 끝나면 계약(이적 또는 잔류). 다시 FA가 되는 건 사용자 결정으로 규정의 4시즌 대신 FA 계약기간이 끝나는 시즌(마지막 계약 시즌 중에 묻는다). again은 FA 계약 없이 해외에서 돌아온 뒤처럼 계약기간을 모를 때만 쓰는 예비값. 1군 등록일 조건은 따지지 않음(추정 단순화). 트레이드는 이벤트로 시즌 중 바로 이동.","first":8,"again":4},"salary":{"_note":"연봉(단위 만원). 리그 공개 자료: 최저연봉 3,000만원(2027시즌부터 3,300만원으로 올리기로 이사회 의결, 오마이뉴스 보도), 평균연봉 2026시즌 1억 7,536만원·2025시즌 1억 6,071만원(리그 발표, 신인·외국인 제외 529명), 최고 연봉 40억원대. 1군 출전 국내선수 연봉 중앙값 약 7,000만원, 1억원 이하 63%, 5,000만원 이하 37%, 상위 10%가 총액의 약 52%(개인 블로그 자체 집계, 추정 자료). 연봉 감액 제한 규정은 2008년 폐지(한국일보 2008-02-24). 연봉조정 신청은 3시즌 이상 선수(규정), 선수가 이긴 사례는 드묾. 아래 곡선·배율·확률은 이 분포에 맞춘 추정값이고 개인 선수 연봉은 쓰지 않음. 게임에는 달력 연도가 없어 최저연봉은 3,000만원 하나로 둠.","min":3000,"max":450000,"unit":100,"ovrCurve":[[45,3000],[55,3500],[62,5000],[68,8000],[74,13000],[80,21000],[85,32000],[90,50000],[95,80000],[99,115000]],"perf":{"_note":"시즌 성적(0~1, 타자 wRC+·투수 ERA+ 기준 perfOf)에 따른 배율 base + slope×성적. wRC+ 100이면 성적 0.4","base":0.6,"slope":1.0},"serviceMul":[[1,0.4],[3,0.55],[5,0.75],[7,0.9],[8,1.0]],"yearly":{"_note":"구단 제시액 = 전년 + (목표 - 전년)×pull, 한 해 최대 maxRaise배·최대 maxCut 삭감(감액 제한 규정은 없지만 게임은 추정 상한). 선수 요구액 = 목표×askMul","pull":0.6,"maxRaise":4,"maxCut":0.45,"askMul":1.15},"holdout":{"_note":"버티기: up 확률로 제시액과 요구액의 중간, same 확률로 제시액 그대로, 나머지는 제시액에 구단 신뢰 하락","up":0.5,"same":0.35,"trustUp":-1,"trustBad":-5},"arbitration":{"_note":"연봉조정 신청: 리그 규정은 3시즌 이상. 이기면 요구액, 지면 제시액. 어느 쪽이든 구단 신뢰 하락","minService":3,"win":0.3,"trust":-6},"fa":{"_note":"FA 한 해 금액 = 시장가×mul×나이 배율×기간 배율(짧으면 크고 길면 작다). 직전 연봉의 keepRatio 아래로는 제시하지 않음. 기간 후보는 나이대별 세 가지(리그 FA 계약은 1~6년, 4년이 가장 흔함: 공개 보도 기준 추정)","mul":1.5,"keepRatio":0.9,"ageMul":[[29,1.0],[32,0.96],[34,0.9],[36,0.82],[38,0.72]],"_ageNote":"사용자 요청 2026-12-17 '나이보다 성적 우선': 나이 배율을 완만하게(예전 29세 1.0→38세 0.45, 지금 0.72), 대신 FA 성적 배율 perf를 넓힘(성적 0→0.45배, 0.4→1.01배, 1→1.85배; 예전 0.6~1.6배). 나이는 계약 기간 후보(years)에 주로 반영. 추정.","perf":{"base":0.45,"slope":1.4},"market":{"_note":"v10 FA 시장(사용자 요청 2026-12-13): 원소속팀 포함 3~4개 구단 제안(fourChance로 4개), 종류별 기본 가중치 low·fair·over에 선수 시장가 위치(1억~15억 로그 구간)를 곱해 가치 높으면 오버페이, 낮으면 헐값이 잘 나온다. range는 적정 FA 금액에 곱하는 배율(추정). 금액은 억 단위로 반올림, 최소 1억.","fourChance":0.5,"low":1,"fair":1.2,"over":1,"range":{"low":[0.6,0.85],"fair":[0.9,1.1],"over":[1.2,1.55]},"overPerf":{"lo":0.2,"hi":0.65,"weightBase":0.6,"weightPerf":1.0,"_note":"사용자 요청 12-14 '성적에 따른 오버페이 과감하게': 오버페이 폭 = range.over + [lo, hi]×성적(성적 1이면 1.4~2.2배), 오버페이 가중치 ×(weightBase+weightPerf×성적). 한 해 상한은 국내 max(45억, 리그 최고 연봉 40억대). 국내 대형 계약 예: 4년 152억(연 38억), 8년 170억. 추정."}},"ext":{"_note":"비FA 다년계약(사용자 요청 2026-12-17: 정말 뛰어난 선수에게만, 통상 계약보다 기간·총액이 크게). 조건: 국내 구단 소속, 국내 시즌 minService 이상, 종합 minOvr 이상, maxAge 이하, FA 자격 시즌이 아니고 비FA 다년계약 중이 아닐 때. 기간 = 나이대 FA 최장 기간 + extraYears(최대 maxYears), 한 해 금액 = 적정 FA 표준 금액 × mul(전년 연봉의 1.1배 이상). 국내 사례: 8년 170억 등 장기 비FA 계약. 숫자는 추정.","minOvr":88,"maxAge":32,"minService":3,"extraYears":[1,2],"maxYears":8,"mul":[1.1,1.3]},"termMul":{"short":1.12,"std":1.0,"long":0.9},"years":[{"maxAge":29,"terms":[3,4,6]},{"maxAge":32,"terms":[2,4,5]},{"maxAge":35,"terms":[1,2,3]},{"maxAge":99,"terms":[1,1,2]}]},"bonus":{"_note":"계약금·인센티브(사용자 요청 2026-12-17 '계약금과 인센티브 별도로 붙으니 총액이 연도×연봉보다 높아야'). 비율은 연봉 총합(한 해 연봉×연수) 대비, 범위 안에서 무작위. 인센티브는 성적이 낮을수록 범위 위쪽. 1년 계약은 oneYear배. 국내 FA는 계약금 비중이 큰 편(공개 보도된 대형 FA 계약 구성 기준 추정), 미국은 계약금·옵션 비중이 작고 일본은 중간. 모두 추정.","kbo":{"sign":[0.25,0.4],"inc":[0.05,0.15],"oneYear":0.5},"ext":{"sign":[0.25,0.4],"inc":[0.03,0.08],"oneYear":0.5},"us":{"sign":[0.03,0.08],"inc":[0.01,0.04],"oneYear":0.5},"jp":{"sign":[0.08,0.15],"inc":[0.03,0.08],"oneYear":0.5}},"abroad":{"_note":"해외 리그 한 해 연봉(추정): 미국 리그 최저 연봉 76만 달러 안팎, 일본 리그 평균 4억 9,000만원 안팎(공개 보도) 수준을 바닥으로. min·mul은 구단 자료 없는 가명판 간이 연봉용","_v10Note":"v10 해외 구단 제안(사용자 요청 12-14 'NPB·MLB 대형 계약 사례로 현실성 있게'): 한 해 금액 = curve(오버롤, 성적 보통 기준, 단위 만원) × (perf.base + perf.slope×성적) × 제안 배율(abroad.contract.over). 근거: 미국 리그 최대 계약 연 2,700만~7,000만 달러(10~15년 계약 다수, MLB Trade Rumors 2025-12 목록), 일본 리그 최고 연봉 5억~6억 엔(SPAIA 2024 추정 순위). 환율 1달러 1,400원·100엔 950원으로 둔 추정. 곡선·배율은 모두 추정.","max":10000000,"_maxNote":"해외 계약 한 해 상한 1,000억원(추정, 미국 리그 역대 최고 연평균 7,000만 달러 수준). 국내 상한 max와 따로.","perf":{"base":0.6,"slope":0.9,"_note":"사용자 요청 2026-12-17 성적 우선: 성적 0→0.6배, 0.4→0.96배, 1→1.5배(예전 0.75~1.25배). 해외 금액에는 나이 배율 없음(나이는 기간·초장기 계약 조건에만)."},"us":{"min":100000,"mul":2.5,"max":10000000,"curve":[[72,100000],[78,300000],[82,700000],[86,1400000],[90,2500000],[94,3700000],[97,4800000],[99,5600000]]},"jp":{"min":30000,"mul":1.8,"max":950000,"curve":[[64,30000],[70,70000],[76,150000],[82,280000],[88,420000],[93,520000],[97,620000],[99,680000]]}}},"tradeRequest":{"_note":"v10 트레이드 요청(사용자 요청 2026-12-13): 시즌과 시즌 사이에 한 번. 성공 확률 base + perOvr×(종합-pivot) + perTrust×(50-구단 신뢰), min~max. 실패하면 구단·감독 신뢰가 깎인다. 수치는 추정.","base":0.4,"perOvr":0.01,"pivot":70,"perTrust":0.004,"min":0.15,"max":0.85,"failClub":-6,"failManager":-4},"traits":{"thresholds":[70,80,85],"offer":3,"_note":"종합이 처음 70·80·85를 넘을 때마다 일반 특성(시너지·고유 기술 제외) 1개를 후보 3개 중 고른다(사용자 12-13). 실명판만."},"titles":{"_note":"수상 일지 타이틀 판정(모두 추정). 엔진에는 다른 선수 시즌 순위가 없어서, 그 시즌 리그 1위 값을 추정해 내 기록과 비교한다. rate·count는 그 시즌 리그 환경(엔진 누적, 없으면 envDefault)에 실제 국내 리그(2024 시즌 기준) 1위/리그 평균 배율을 곱한 값, count의 [배율, 기준 타석·상대 타자 수(144경기)]. fixed는 리그별 [평균, 흔들림], 경기 수로 맞춘다. 도루는 엔진 도루가 실제보다 적어 엔진 기준 추정값. spread는 해마다 1위 기록 흔들림(정규분포 ±2시그마까지). 규정: 타석 qualPa×경기, 아웃 qualOuts×경기, 승률왕은 wpctMinW승 이상.","minEnvPa":2000,"minEnvOuts":1500,"baseGames":144,"envDefault":{"avg":0.262,"obp":0.33,"slg":0.395,"hrPa":0.021,"rbiPa":0.108,"rPa":0.108,"hPa":0.235,"era":4.2,"kTbf":0.145},"rate":{"avg":1.3,"obp":1.27,"slg":1.5,"era":0.55},"count":{"hr":[3.0,600],"rbi":[1.85,600],"r":[1.8,620],"h":[1.24,650],"so":[1.3,780]},"fixed":{"kbo":{"sb":[24,5],"w":[16,2],"sv":[36,4],"hld":[30,4],"wpct":[0.8,0.05]},"us":{"sb":[26,5],"w":[17,1.5],"sv":[42,4]},"jp":{"sb":[24,5],"w":[14,1.5],"sv":[37,4],"hld":[38,4],"wpct":[0.78,0.05]}},"std":{"kbo":144,"us":162,"jp":143},"spread":0.06,"qualPa":3.1,"qualOuts":3,"wpctMinW":10}},"events":{"version":2,"_note":"선수 키우기 이벤트 표. 문구에 구단명·선수명을 쓰지 않는다({team}·{player}는 화면에서 어댑터 값으로 바꾼다). kind: fixed(고를 수 없음: 부상 등), play(직접 플레이), choice(선택지 2~3개, 각 선택지에 결과 후보 w·text·effects; 결과는 가중치로 뽑는다, defaultChoice는 결과만 볼 때 쓰는 선택지). 효과 키: fame, clubTrust, managerTrust, opinion, chance, injury{games, drop}, suspend{games}, grow(오버롤 점수), life(marry|child), posAdd, posChange, proleChange, pitchAdd, pitchHurt{drop}, abroad(us|jp, 시즌 끝에 이동), returnHome, trade(시즌 중 바로 다른 팀으로), fa(시즌 끝나고 다른 팀으로), faMark(FA 자격 사용 표시). [a, b]는 a~b 무작위. when.facts: proSeasons, ovr, married, children, pitches(쓰는 구종 수), positions, abroad, abroadSeasons, moving, grade, faReady(FA 자격 시즌). art: 상황 그림 장면 키(career/ui/art.js SCENES). 부상 결과는 시즌 부상 상한·부상 중이면 뽑히지 않는다. 수치는 추정.","events":[{"id":"injury_minor","kind":"fixed","phases":["regular"],"weight":1,"when":{"notInjured":true},"title":"가벼운 부상","text":"훈련 중 가벼운 부상을 입었다.","effects":{"injury":{"games":[3,7],"drop":[1,3]}},"art":"injury"},{"id":"injury_major","kind":"fixed","phases":["regular"],"weight":0.3,"when":{"notInjured":true},"title":"부상 이탈","text":"경기 중 부상으로 한동안 결장한다.","effects":{"injury":{"games":[10,25],"drop":[3,6]},"managerTrust":-1,"opinion":-2},"art":"injury"},{"id":"career_field_of","kind":"play","phases":["regular"],"weight":1,"when":{"role":"B","notInjured":true,"facts":{"careerDefenseOnly":true}},"title":"외야 태그업 수비","text":"뜬공을 잡고 태그업 주자를 막으세요.","moment":{"type":"career_defense"},"defenseMode":"of","defaultOutcome":"defense_hold","outcomes":{"defense_success":{"managerTrust":3,"fame":2},"defense_partial":{"managerTrust":1},"defense_fail":{"managerTrust":-1},"defense_hold":{}}},{"id":"career_field_if","kind":"play","phases":["regular"],"weight":1,"when":{"role":"B","notInjured":true,"facts":{"careerDefenseOnly":true}},"title":"내야 병살 수비","text":"땅볼을 잡은 뒤 송구로 아웃을 잡으세요.","moment":{"type":"career_defense"},"defenseMode":"if","defaultOutcome":"defense_hold","outcomes":{"defense_success":{"managerTrust":3,"fame":2},"defense_partial":{"managerTrust":1},"defense_fail":{"managerTrust":-1},"defense_hold":{}}},{"id":"career_field_c","kind":"play","phases":["regular"],"weight":1,"when":{"role":"B","notInjured":true,"facts":{"careerDefenseOnly":true}},"title":"포수 도루 저지","text":"구종과 코스에 사인을 보내고 주자의 도루를 막으세요.","moment":{"type":"career_defense"},"defenseMode":"c","defaultOutcome":"defense_hold","outcomes":{"defense_success":{"managerTrust":3,"fame":2},"defense_partial":{"managerTrust":1},"defense_fail":{"managerTrust":-1},"defense_hold":{}}},{"id":"pinch_hit_9th","kind":"play","phases":["regular","WC","SPO","PO","KS"],"weight":3,"when":{"role":"B","notInjured":true},"title":"9회 대타","text":"9회, 한 점 차로 뒤진 상황에서 대타로 나선다.","moment":{"type":"pinch_hit","inning":9,"scoreDiff":-1,"outs":[0,2],"bases":"any"},"starterView":{"title":"9회 결정적 타석","text":"9회, 한 점 차로 뒤진 상황에서 선발로 나선 내 타석이 돌아왔다.","moment":{"type":"at_bat"}},"defaultOutcome":"out","outcomes":{"hit":{"fame":5,"clubTrust":3,"managerTrust":4,"opinion":4,"chance":1},"hit_rbi":{"fame":7,"clubTrust":4,"managerTrust":5,"opinion":5,"chance":1},"xbh":{"fame":9,"clubTrust":5,"managerTrust":6,"opinion":6,"chance":2},"hr":{"fame":12,"clubTrust":6,"managerTrust":8,"opinion":8,"chance":3},"walkoff_hit":{"fame":15,"clubTrust":8,"managerTrust":10,"opinion":10,"chance":3},"walkoff_hr":{"fame":20,"clubTrust":10,"managerTrust":12,"opinion":14,"chance":4},"walk":{"managerTrust":1},"out":{"managerTrust":-2},"gidp":{"opinion":-8,"clubTrust":-4,"managerTrust":-6,"chance":-3},"sac":{"fame":4,"clubTrust":2,"managerTrust":4,"opinion":3}}},{"id":"bases_loaded_at_bat","kind":"play","phases":["regular","WC","SPO","PO","KS"],"weight":2,"when":{"role":"B","notInjured":true},"title":"만루 찬스","text":"7회 이후 만루, 타석에 들어선다.","moment":{"type":"at_bat","inning":7,"bases":"loaded","outs":[0,2]},"defaultOutcome":"out","outcomes":{"hit":{"fame":6,"clubTrust":3,"managerTrust":4,"opinion":5},"hit_rbi":{"fame":8,"clubTrust":4,"managerTrust":5,"opinion":6},"xbh":{"fame":11,"clubTrust":5,"managerTrust":5,"opinion":8,"chance":1},"hr":{"fame":15,"clubTrust":6,"managerTrust":6,"opinion":10,"chance":2},"walkoff_hit":{"fame":18,"clubTrust":7,"managerTrust":8,"opinion":12,"chance":2},"walkoff_hr":{"fame":24,"clubTrust":9,"managerTrust":10,"opinion":16,"chance":3},"walk":{"managerTrust":2,"opinion":1},"out":{"managerTrust":-2,"opinion":-2},"gidp":{"opinion":-10,"clubTrust":-4,"managerTrust":-6,"chance":-3},"sac":{"fame":2,"managerTrust":2,"opinion":2}}},{"id":"relief_bases_loaded","kind":"play","phases":["regular","WC","SPO","PO","KS"],"weight":3,"when":{"role":"P","notInjured":true,"facts":{"sp":false}},"title":"만루 구원 등판","text":"만루 위기, 마운드에 오른다.","moment":{"type":"relief","inning":8,"bases":"loaded","outs":[0,2]},"defaultOutcome":"run","outcomes":{"escape":{"fame":10,"clubTrust":5,"managerTrust":8,"opinion":8,"chance":3},"one_run":{"managerTrust":1},"run":{"managerTrust":-3,"opinion":-3},"grand_slam":{"opinion":-10,"clubTrust":-4,"managerTrust":-7,"chance":-3}}},{"id":"closing_save","kind":"play","phases":["regular","WC","SPO","PO","KS"],"weight":2,"when":{"role":"P","notInjured":true,"facts":{"sp":false}},"title":"9회 마무리","text":"9회, 한 점 차 리드를 지키러 올라간다.","moment":{"type":"relief","inning":9,"scoreDiff":1,"outs":[0,1],"bases":["none","none","none","first","second"]},"defaultOutcome":"blown","outcomes":{"save":{"fame":8,"clubTrust":4,"managerTrust":6,"opinion":6,"chance":2},"blown":{"managerTrust":-5,"opinion":-6,"chance":-2}}},{"id":"sp_jam_6th","kind":"play","phases":["regular","WC","SPO","PO","KS"],"weight":3,"when":{"role":"P","notInjured":true,"facts":{"sp":true}},"title":"6회 선발 위기","text":"선발로 5이닝을 버텼다. 6회, 주자를 내보내 위기를 맞는다.","moment":{"type":"start_jam","side":"P","inning":6,"bases":["first_second","first_third","second_third","second","loaded"],"outs":[0,1]},"defaultOutcome":"run","outcomes":{"escape":{"fame":8,"clubTrust":4,"managerTrust":7,"opinion":6,"chance":2},"one_run":{"managerTrust":1},"run":{"managerTrust":-3,"opinion":-3},"grand_slam":{"managerTrust":-6,"opinion":-6,"chance":-1}}},{"id":"sp_cg_bid","kind":"play","phases":["regular","WC","SPO","PO","KS"],"weight":1,"when":{"role":"P","notInjured":true,"facts":{"sp":true}},"title":"완투 도전","text":"8회까지 혼자 던졌다. 9회에도 마운드에 오른다.","moment":{"type":"complete","side":"P","bid":"cg","inning":9,"bases":"none","outs":0},"defaultOutcome":"pulled","outcomes":{"sho":{"fame":14,"clubTrust":6,"managerTrust":9,"opinion":9,"chance":3},"cg":{"fame":10,"clubTrust":5,"managerTrust":7,"opinion":7,"chance":2},"blown":{"managerTrust":-4,"opinion":-4,"chance":-1},"pulled":{"managerTrust":1}}},{"id":"sp_nohit_bid","kind":"play","phases":["regular","WC","SPO","PO","KS"],"weight":0.15,"when":{"role":"P","notInjured":true,"facts":{"sp":true}},"title":"노히트노런 도전","text":"8회까지 안타를 하나도 맞지 않았다. 9회, 노히트노런에 도전한다.","moment":{"type":"complete","side":"P","bid":"nohit","inning":9,"bases":"none","outs":0},"defaultOutcome":"pulled","outcomes":{"nohit":{"fame":25,"clubTrust":10,"managerTrust":12,"opinion":14,"chance":4},"sho":{"fame":15,"clubTrust":6,"managerTrust":9,"opinion":9,"chance":3},"cg":{"fame":10,"clubTrust":5,"managerTrust":7,"opinion":7,"chance":2},"blown":{"managerTrust":-4,"opinion":-4,"chance":-1},"pulled":{"managerTrust":1}}},{"id":"sp_perfect_bid","kind":"play","phases":["regular","WC","SPO","PO","KS"],"weight":0.06,"when":{"role":"P","notInjured":true,"facts":{"sp":true}},"title":"퍼펙트게임 도전","text":"8회까지 한 명도 내보내지 않았다. 9회, 퍼펙트게임에 도전한다.","moment":{"type":"complete","side":"P","bid":"perfect","inning":9,"bases":"none","outs":0},"defaultOutcome":"pulled","outcomes":{"perfect":{"fame":35,"clubTrust":12,"managerTrust":14,"opinion":18,"chance":5},"nohit":{"fame":25,"clubTrust":10,"managerTrust":12,"opinion":14,"chance":4},"sho":{"fame":15,"clubTrust":6,"managerTrust":9,"opinion":9,"chance":3},"cg":{"fame":10,"clubTrust":5,"managerTrust":7,"opinion":7,"chance":2},"blown":{"managerTrust":-4,"opinion":-4,"chance":-1},"pulled":{"managerTrust":1}}},{"id":"hs_scout","kind":"fixed","phases":["hs"],"weight":3,"title":"스카우트 방문","text":"프로 구단 스카우트들이 경기를 보러 왔다.","effects":{"fame":4},"art":"scout"},{"id":"hs_tournament","kind":"fixed","phases":["hs"],"weight":2,"title":"전국 대회 진출","text":"학교가 전국 대회 본선에 올랐다.","effects":{"fame":6,"opinion":3},"art":"fans"},{"id":"hs_award","kind":"fixed","phases":["hs"],"weight":1,"when":{"status":{"fame":{"min":18}}},"title":"우수 선수상","text":"대회 우수 선수상을 받았다.","effects":{"fame":8,"opinion":4},"art":"award"},{"id":"hs_injury","kind":"fixed","phases":["hs"],"weight":1,"title":"가벼운 부상","text":"연습 중 손목을 삐었다. 한동안 쉬었다.","effects":{"fame":-2},"art":"injury"},{"id":"hs_big_at_bat","kind":"play","phases":["hs"],"weight":2,"when":{"role":"B"},"title":"결승 타석","text":"대회 8강, 동점 주자를 2루에 두고 타석에 선다.","moment":{"type":"at_bat","side":"B","bases":["second","first_second"],"outs":[0,2],"scoreDiff":-1},"defaultOutcome":"out","outcomes":{"hit":{"fame":5,"opinion":2},"hit_rbi":{"fame":6,"opinion":3},"xbh":{"fame":8,"opinion":3},"hr":{"fame":10,"opinion":4},"walkoff_hit":{"fame":12,"opinion":5},"walkoff_hr":{"fame":15,"opinion":6},"walk":{"fame":1},"out":{"fame":-1},"gidp":{"fame":-2},"sac":{"fame":3,"opinion":1}},"hsBoost":{"hit":2,"hit_rbi":2,"xbh":3,"hr":3,"walkoff_hit":3,"walkoff_hr":4,"walk":0,"out":-1,"gidp":-1}},{"id":"hs_big_inning","kind":"play","phases":["hs"],"weight":2,"when":{"role":"P"},"title":"에이스 등판","text":"대회 결승, 한 이닝을 책임지러 마운드에 오른다.","moment":{"type":"inning","side":"P","outs":0},"defaultOutcome":"run","outcomes":{"escape":{"fame":8,"opinion":3},"one_run":{"fame":1},"run":{"fame":-3}},"hsBoost":{"escape":3,"one_run":0,"run":-2}},{"id":"train_hard","kind":"choice","phases":["regular","abroad"],"weight":2.5,"when":{"maxAge":29},"title":"특훈 제안","text":"코치가 오늘 밤 따로 남아 특훈을 하자고 한다.","art":"train","defaultChoice":"no","choices":[{"id":"yes","label":"빡세게 한다","results":[{"w":5,"text":"땀을 쏟은 만큼 몸이 달라졌다.","effects":{"grow":[1,2],"managerTrust":2}},{"w":4,"text":"열심히 했지만 아직은 티가 나지 않는다.","effects":{"managerTrust":1}},{"w":1,"text":"무리하다 몸에 탈이 났다.","effects":{"injury":{"games":[3,6],"drop":[1,2]}}}]},{"id":"no","label":"쉰다","results":[{"w":6,"text":"푹 쉬고 다음 경기를 준비했다.","effects":{}},{"w":2,"text":"코치가 조금 서운한 눈치다.","effects":{"managerTrust":-1}}]}]},{"id":"rest_request","kind":"choice","phases":["regular","abroad"],"weight":1.5,"title":"몸이 무겁다","text":"연전으로 몸이 무겁다. 하루 쉬겠다고 말할까?","art":"rest","defaultChoice":"no","choices":[{"id":"yes","label":"쉬겠다고 한다","results":[{"w":5,"text":"하루 쉬고 나니 몸이 가벼워졌다.","effects":{"chance":-1}},{"w":2,"text":"감독이 고개를 갸웃했다.","effects":{"managerTrust":-2,"chance":-1}}]},{"id":"no","label":"참고 뛴다","results":[{"w":6,"text":"참고 뛰었다. 별일은 없었다.","effects":{"managerTrust":1}},{"w":1,"text":"결국 몸이 버티지 못했다.","effects":{"injury":{"games":[3,6],"drop":[1,2]}}}]}]},{"id":"fan_meeting","kind":"choice","phases":["regular","abroad"],"weight":1.5,"title":"팬 사인회","text":"{team} 팬 사인회에 와 달라는 요청이 왔다.","art":"fans","defaultChoice":"no","choices":[{"id":"yes","label":"간다","results":[{"w":5,"text":"긴 줄이 늘어섰다. 팬들이 크게 반겼다.","effects":{"fame":3,"opinion":4}},{"w":1,"text":"사인하느라 손목이 뻐근하지만 뿌듯하다.","effects":{"fame":2,"opinion":2}}]},{"id":"no","label":"훈련한다","results":[{"w":4,"text":"훈련에 집중하기로 했다.","effects":{"managerTrust":1}},{"w":2,"text":"팬들이 아쉬워했다.","effects":{"opinion":-2}}]}]},{"id":"media_interview","kind":"choice","phases":["regular","abroad"],"weight":1.5,"title":"인터뷰 요청","text":"방송국에서 단독 인터뷰를 하자고 한다.","art":"media","defaultChoice":"no","choices":[{"id":"yes","label":"한다","results":[{"w":4,"text":"솔직한 말솜씨가 화제가 됐다.","effects":{"fame":4,"opinion":3}},{"w":2,"text":"무난하게 끝났다.","effects":{"fame":1}},{"w":1,"text":"말 한마디가 오해를 샀다.","effects":{"opinion":-4}}]},{"id":"no","label":"사양한다","results":[{"w":5,"text":"경기로만 말하기로 했다.","effects":{}},{"w":1,"text":"건방지다는 말이 조금 돌았다.","effects":{"opinion":-1}}]}]},{"id":"media_criticism","kind":"choice","phases":["regular"],"weight":1.5,"when":{"status":{"opinion":{"max":60}}},"title":"비판 기사","text":"최근 부진을 두고 비판 기사가 나왔다. 공개적으로 반박할까?","art":"media","defaultChoice":"no","choices":[{"id":"yes","label":"반박한다","results":[{"w":2,"text":"당당한 반박에 팬들이 힘을 실어 줬다.","effects":{"opinion":4,"fame":2}},{"w":3,"text":"반박이 오히려 논쟁을 키웠다.","effects":{"opinion":-5,"clubTrust":-2}}]},{"id":"no","label":"참는다","results":[{"w":5,"text":"묵묵히 훈련에 매달렸다. 감독이 지켜보고 있다.","effects":{"managerTrust":2,"opinion":-2}}]}]},{"id":"bench_clear","kind":"choice","phases":["regular"],"weight":1,"title":"벤치 클리어링","text":"상대 투수의 위협구에 양 팀 선수들이 뛰쳐나왔다. 앞장설까?","art":"scandal","defaultChoice":"no","choices":[{"id":"yes","label":"앞장선다","results":[{"w":2,"text":"몸싸움에 휘말려 출장 정지 징계를 받았다.","effects":{"suspend":{"games":[1,3]},"opinion":-6,"clubTrust":-4}},{"w":3,"text":"동료를 지켜 줬다며 더그아웃 분위기가 좋아졌다.","effects":{"clubTrust":2,"fame":2}}]},{"id":"no","label":"말린다","results":[{"w":5,"text":"뒤에서 말렸다. 큰일 없이 끝났다.","effects":{"managerTrust":1}}]}]},{"id":"video_study","kind":"choice","phases":["regular","abroad","hs"],"weight":1.5,"title":"영상 분석","text":"전력분석실에서 상대 영상을 밤늦게까지 볼 수 있다.","art":"study","defaultChoice":"no","choices":[{"id":"yes","label":"본다","results":[{"w":4,"text":"상대 버릇을 찾아냈다. 실력이 한 뼘 늘었다.","effects":{"grow":1}},{"w":3,"text":"눈이 아프지만 공부는 됐다.","effects":{"managerTrust":1}}]},{"id":"no","label":"쉰다","results":[{"w":5,"text":"일찍 들어가 잤다.","effects":{}}]}]},{"id":"position_add","kind":"choice","phases":["regular","hs"],"weight":1.2,"when":{"role":"B","facts":{"positions":{"max":4}}},"title":"다른 포지션 연습","text":"수비 코치가 다른 포지션도 연습해 보자고 한다.","art":"position","defaultChoice":"no","choices":[{"id":"yes","label":"연습한다","results":[{"w":3,"text":"새 포지션 수비가 손에 익었다. 가능 포지션이 늘었다.","effects":{"posAdd":true,"managerTrust":1}},{"w":2,"text":"아직은 어색하다. 조금 더 해 봐야겠다.","effects":{}}]},{"id":"no","label":"지금 포지션만","results":[{"w":5,"text":"지금 포지션에 집중하기로 했다.","effects":{}}]}]},{"id":"position_change","kind":"choice","phases":["regular"],"weight":0.8,"when":{"role":"B","facts":{"proSeasons":{"min":1}}},"title":"포지션 변경 제안","text":"감독이 팀 사정상 포지션을 바꿔 보자고 한다.","art":"position","defaultChoice":"no","choices":[{"id":"yes","label":"바꾼다","results":[{"w":5,"text":"새 포지션으로 옮겼다. 감독이 고마워한다.","effects":{"posChange":true,"managerTrust":3}}]},{"id":"no","label":"지킨다","results":[{"w":3,"text":"지금 자리를 지키겠다고 했다.","effects":{"managerTrust":-2}},{"w":2,"text":"감독이 뜻을 존중해 줬다.","effects":{}}]}]},{"id":"role_change","kind":"choice","phases":["regular"],"weight":1,"when":{"role":"P","facts":{"proSeasons":{"min":1}}},"title":"보직 변경 제안","text":"감독이 다른 보직을 맡아 보라고 한다.","art":"bullpen","defaultChoice":"no","choices":[{"id":"yes","label":"맡는다","results":[{"w":5,"text":"새 보직을 맡았다. 감독이 믿음을 보였다.","effects":{"proleChange":true,"managerTrust":3}}]},{"id":"no","label":"지킨다","results":[{"w":3,"text":"지금 보직을 지키겠다고 했다.","effects":{"managerTrust":-2}},{"w":2,"text":"감독이 생각을 거둬들였다.","effects":{}}]}]},{"id":"new_pitch","kind":"choice","phases":["regular","abroad","hs"],"weight":1.3,"when":{"role":"P","facts":{"pitches":{"max":5}}},"title":"새 구종 연습","text":"투수 코치가 새 구종을 하나 익혀 보자고 한다.","art":"pitch","defaultChoice":"no","choices":[{"id":"yes","label":"익힌다","results":[{"w":4,"text":"새 구종을 실전에서 쓸 수 있게 됐다.","effects":{"pitchAdd":true}},{"w":4,"text":"감이 잘 오지 않는다. 다음에 다시 해 보자.","effects":{}},{"w":1,"text":"무리하다 팔에 탈이 났다.","effects":{"injury":{"games":[3,6],"drop":[1,2]}}}]},{"id":"no","label":"다듬는다","results":[{"w":5,"text":"지금 구종을 다듬기로 했다.","effects":{}}]}]},{"id":"elbow_pain","kind":"choice","phases":["regular","abroad"],"weight":0.8,"when":{"role":"P","facts":{"pitches":{"min":3}}},"title":"팔꿈치 통증","text":"특정 구종을 던질 때마다 팔꿈치가 찌릿하다. 참고 던질까?","art":"injury","defaultChoice":"no","choices":[{"id":"yes","label":"참고 던진다","results":[{"w":3,"text":"통증이 심해져 그 구종은 더 이상 던지지 않기로 했다.","effects":{"pitchHurt":{"drop":[8,15]}}},{"w":2,"text":"다행히 통증이 가라앉았다.","effects":{"managerTrust":1}}]},{"id":"no","label":"쉰다","results":[{"w":4,"text":"며칠 쉬며 치료했다.","effects":{"injury":{"games":[2,4],"drop":[0,1]}}},{"w":2,"text":"검진 결과 이상 없었다.","effects":{}}]}]},{"id":"marriage","kind":"choice","phases":["regular","abroad"],"weight":0.6,"when":{"minAge":23,"facts":{"married":false}},"title":"결혼 발표","text":"오래 만난 연인과의 결혼을 발표할까?","art":"wedding","defaultChoice":"no","choices":[{"id":"yes","label":"발표한다","results":[{"w":5,"text":"축하가 쏟아졌다. 마음이 든든하다.","effects":{"life":"marry","fame":3,"opinion":5}}]},{"id":"no","label":"나중에","results":[{"w":5,"text":"조금 더 있다가 발표하기로 했다.","effects":{}}]}]},{"id":"baby","kind":"choice","phases":["regular","abroad"],"weight":0.5,"when":{"facts":{"married":true,"children":{"max":2}}},"title":"아이 출산","text":"아이가 태어났다! 출산 휴가를 쓸까?","art":"baby","defaultChoice":"no","choices":[{"id":"yes","label":"쓴다","results":[{"w":5,"text":"가족 곁을 지켰다. 팬들도 축하해 줬다.","effects":{"life":"child","opinion":4,"chance":-1}}]},{"id":"no","label":"바로 복귀","results":[{"w":5,"text":"바로 팀에 돌아왔다. 구단이 고마워한다.","effects":{"life":"child","clubTrust":2}}]}]},{"id":"sns_controversy","kind":"choice","phases":["regular","abroad"],"weight":0.7,"when":{"facts":{"proSeasons":{"min":1}}},"title":"SNS 논란","text":"가볍게 올린 게시물이 논란이 됐다. 사과문을 올릴까?","art":"scandal","defaultChoice":"no","choices":[{"id":"yes","label":"사과한다","results":[{"w":5,"text":"빠르게 사과해 논란이 가라앉았다.","effects":{"opinion":-2}}]},{"id":"no","label":"넘어간다","results":[{"w":3,"text":"논란이 커졌다.","effects":{"opinion":-7,"clubTrust":-2}},{"w":2,"text":"금세 잊혔다.","effects":{}}]}]},{"id":"charity","kind":"choice","phases":["regular","abroad"],"weight":0.8,"title":"자선 행사","text":"어린이 야구 교실 자선 행사에 초대받았다.","art":"charity","defaultChoice":"no","choices":[{"id":"yes","label":"간다","results":[{"w":5,"text":"아이들과 즐거운 하루를 보냈다.","effects":{"fame":2,"opinion":5}}]},{"id":"no","label":"사양한다","results":[{"w":4,"text":"훈련 일정 때문에 사양했다.","effects":{}},{"w":1,"text":"아쉽다는 반응이 있었다.","effects":{"opinion":-1}}]}]},{"id":"abroad_us","kind":"choice","phases":["regular"],"weight":2,"when":{"facts":{"proSeasons":{"min":7},"ovr":{"min":75},"abroad":false,"moving":false}},"title":"미국 리그 제안","text":"미국 리그 구단이 관심을 보인다. 시즌이 끝나면 포스팅(또는 해외 FA)으로 도전할까?","art":"plane","defaultChoice":"no","choices":[{"id":"yes","label":"도전한다","results":[{"w":4,"text":"구단이 허락했고 계약이 성사됐다. 시즌이 끝나면 미국 리그로 떠난다.","effects":{"abroad":"us","fame":6}},{"w":1,"text":"구단이 포스팅을 허락하지 않았다.","effects":{"clubTrust":-3}}]},{"id":"no","label":"남는다","results":[{"w":5,"text":"남기로 했다. 구단이 크게 반겼다.","effects":{"clubTrust":4,"opinion":2}}]}]},{"id":"abroad_jp","kind":"choice","phases":["regular"],"weight":1.5,"when":{"facts":{"proSeasons":{"min":7},"ovr":{"min":68},"abroad":false,"moving":false}},"title":"일본 리그 제안","text":"일본 리그 구단이 영입을 제안했다. 시즌이 끝나면 건너갈까?","art":"plane","defaultChoice":"no","choices":[{"id":"yes","label":"건너간다","results":[{"w":4,"text":"계약이 성사됐다. 시즌이 끝나면 일본 리그로 떠난다.","effects":{"abroad":"jp","fame":4}},{"w":1,"text":"구단이 이적을 허락하지 않았다.","effects":{"clubTrust":-3}}]},{"id":"no","label":"남는다","results":[{"w":5,"text":"남기로 했다. 구단이 반겼다.","effects":{"clubTrust":3}}]}]},{"id":"abroad_adapt","kind":"choice","phases":["abroad"],"weight":2,"title":"낯선 생활","text":"말도 음식도 낯설다. 통역 없이 동료들과 부딪혀 볼까?","art":"plane","defaultChoice":"no","choices":[{"id":"yes","label":"부딪힌다","results":[{"w":4,"text":"더듬더듬 말을 섞다 보니 동료들과 가까워졌다.","effects":{"managerTrust":3,"fame":2}},{"w":2,"text":"오해가 생겨 머쓱했다.","effects":{"managerTrust":-1}}]},{"id":"no","label":"천천히","results":[{"w":5,"text":"통역과 함께 차근차근 적응했다.","effects":{}}]}]},{"id":"abroad_return","kind":"choice","phases":["abroad"],"weight":2,"when":{"facts":{"abroadSeasons":{"min":2},"moving":false}},"title":"국내 복귀 제안","text":"국내 구단에서 좋은 조건으로 복귀를 제안했다. 시즌이 끝나면 돌아갈까?","art":"home","defaultChoice":"no","choices":[{"id":"yes","label":"돌아간다","results":[{"w":5,"text":"시즌이 끝나면 고국으로 돌아간다.","effects":{"returnHome":true,"opinion":5}}]},{"id":"no","label":"더 도전한다","results":[{"w":5,"text":"조금 더 도전하기로 했다.","effects":{"fame":2}}]}]},{"id":"hs_coach","kind":"choice","phases":["hs"],"weight":2,"title":"감독님의 특훈","text":"방과 후 감독님이 특훈을 하자고 한다.","art":"train","defaultChoice":"no","choices":[{"id":"yes","label":"빡세게 한다","results":[{"w":4,"text":"힘들었지만 실력이 늘었다.","effects":{"grow":1,"managerTrust":3}},{"w":3,"text":"녹초가 됐다. 그래도 감독님 눈에 들었다.","effects":{"managerTrust":3}},{"w":1,"text":"무리하다 손목을 삐끗했다.","effects":{"fame":-1}}]},{"id":"no","label":"쉰다","results":[{"w":5,"text":"학원 숙제를 하러 갔다.","effects":{}},{"w":1,"text":"감독님이 서운해한다.","effects":{"managerTrust":-2}}]}]},{"id":"hs_slump","kind":"choice","phases":["hs"],"weight":1.5,"title":"성장통","text":"키가 크면서 몸이 말을 듣지 않는다. 폼을 바꿔 볼까?","art":"rest","defaultChoice":"no","choices":[{"id":"yes","label":"바꾼다","results":[{"w":3,"text":"새 폼이 몸에 맞았다.","effects":{"grow":1}},{"w":3,"text":"폼이 더 꼬였다. 원래대로 돌아갔다.","effects":{"fame":-2}}]},{"id":"no","label":"기다린다","results":[{"w":5,"text":"기다리다 보니 감이 돌아왔다.","effects":{}},{"w":2,"text":"한동안 고생했다.","effects":{"fame":-1}}]}]},{"id":"hs_offer","kind":"choice","phases":["hs"],"weight":1,"when":{"facts":{"grade":{"max":2}}},"title":"강호 전학 제안","text":"야구 명문고에서 전학을 제안했다. 옮길까?","art":"scout","defaultChoice":"no","choices":[{"id":"yes","label":"옮긴다","results":[{"w":3,"text":"더 센 팀에서 주전 경쟁을 했다. 이름이 알려졌다.","effects":{"fame":5,"managerTrust":-2}},{"w":2,"text":"벤치에 앉는 날이 많았다.","effects":{"fame":-1}}]},{"id":"no","label":"남는다","results":[{"w":5,"text":"지금 학교의 에이스로 남았다. 감독님이 기뻐한다.","effects":{"managerTrust":4}}]}]},{"id":"fa_market","kind":"choice","phases":["regular"],"weight":30,"when":{"facts":{"faReady":true,"abroad":false,"moving":false}},"title":"FA 자격 취득","text":"이번 시즌이 끝나면 FA 자격을 얻는다. 시장에 나가 여러 구단의 제안을 받아 볼까, 지금 팀과 먼저 이야기할까?","art":"contract","defaultChoice":"no","choices":[{"id":"yes","label":"시장에 나간다","results":[{"w":3,"text":"여러 팀이 뛰어들었다. 시즌이 끝나면 원소속팀을 포함한 구단 제안 중에서 하나를 고른다.","effects":{"fa":true,"faMark":true,"fame":5}},{"w":2,"text":"시장 반응이 생각보다 조용했다. 시즌이 끝나면 원소속팀이 먼저 좋은 조건을 내밀고, 다른 구단 제안과 견줘 고른다.","effects":{"faMark":true,"clubTrust":2}}]},{"id":"no","label":"지금 팀 우선","results":[{"w":5,"text":"지금 팀과 먼저 이야기하기로 했다. 팬들이 크게 반겼다. 시즌이 끝나면 원소속팀의 후한 제안과 다른 구단 제안을 보고 고른다.","effects":{"faMark":true,"clubTrust":6,"opinion":3}}]}]},{"id":"nonfa_ext","kind":"choice","phases":["regular"],"weight":4,"when":{"facts":{"extReady":true,"abroad":false,"moving":false}},"title":"비FA 다년계약 제안","text":"{team} 구단이 FA를 앞두기 전에 붙잡겠다며 비FA 다년계약을 내밀었다. 통상 FA 계약보다 기간도 길고 총액도 크다.","art":"contract","defaultChoice":"no","choices":[{"id":"yes","label":"도장 찍는다","results":[{"w":1,"text":"구단과 비FA 다년계약에 합의했다. 다음 시즌부터 새 계약이 시작된다.","effects":{"clubTrust":6,"opinion":3,"fame":3}}]},{"id":"no","label":"FA까지 기다린다","results":[{"w":1,"text":"정중히 거절했다. 지금 계약을 그대로 이어 간다.","effects":{"clubTrust":-2}}]}]},{"id":"trade","kind":"fixed","phases":["regular"],"weight":0.12,"when":{"facts":{"proSeasons":{"min":2},"abroad":false,"moving":false,"ovr":{"max":80}}},"title":"트레이드","text":"구단이 트레이드를 결정했다. 오늘부터 새 팀 유니폼을 입는다. 이번 시즌 기록은 팀별로 나뉘어 남는다.","art":"trade","effects":{"trade":true,"opinion":-1}}]},"skills":{"version":1,"skills":[{"id":"sk01","unique":true,"tooltip":"보더라인을 노린 공은 90% 확률로 스트라이크 판정을 받는다. 공마다 구속이 ±4km/h 흔들리고, 2스트라이크 이후에는 결정구 효과가 붙는다.","effect":{"mods":{"control":4,"stuff":2}},"fit":{"role":"P","types":["control","power"],"min":{"control":60}}},{"id":"sk02","unique":true,"tooltip":"커브의 39%가 아주 느린 이퓨스성 공으로 들어간다. 존 아래 경계에 공 1개만큼 걸친 공은 60% 확률로 루킹 스트라이크가 된다.","effect":{"mods":{"control":4}},"fit":{"role":"P","types":["control","breaking"],"min":{"control":55}}},{"id":"sk03","unique":true,"tooltip":"주자가 2루나 3루에 있으면 구위 +10.","effect":{"mods":{"stuff":3}},"fit":{"role":"P","min":{"stuff":55}}},{"id":"sk04","unique":true,"tooltip":"출전한 뒤 이닝이 지날 때마다 파워 +1·컨택 −1(최대 6). 8회부터는 컨택 감소 없이 파워 +14.","effect":{"mods":{"power":4}},"fit":{"role":"B","types":["slugger"],"min":{"power":60}}},{"id":"sk05","unique":true,"tooltip":"7회부터 구위 +9, 제구 +2. 포심·투심 구속이 최대 +5km/h 오른다.","effect":{"mods":{"stuff":3,"control":1}},"fit":{"role":"P","types":["power"],"min":{"velo":145}}},{"id":"sk06","unique":true,"tooltip":"구위 +8. 포심이 떠오르는 궤적을 그리고, 포심·슬라이더에 결정구 효과가 붙는다.","effect":{"mods":{"stuff":6}},"fit":{"role":"P","types":["power"],"min":{"velo":150}}},{"id":"sk07","unique":true,"tooltip":"제구·구위 +5(풀카운트에서는 구위 +4.7 추가). 5회까지 포심 구속이 최소 155km/h이고, 높은 포심에 헛스윙이 늘어난다.","effect":{"mods":{"control":4,"stuff":4}},"fit":{"role":"P","types":["power"],"min":{"velo":150}}},{"id":"sk08","unique":true,"tooltip":"상대가 견제를 0/1/2번 시도할 때마다 주력이 +3/6/9가 되며 도루 성공률이 견제 횟수에 비례해 상승. 2번보다 많은 횟수는 2회로 고정. 기습번트 및 스퀴즈 성공률이 소폭 상승하며, 번트 시 컨택+10, 파워-10. 이 선수가 타자·주자로 걸린 플레이에서 상대 송구 실책(견제·땅볼·병살·도루저지 악송구) 확률 1.5배.","effect":{"mods":{"speed":4}},"fit":{"role":"B","types":["speed"],"min":{"speed":75}}},{"id":"sk09","unique":true,"tooltip":"7회 이후에 대주자로 출전 시 '스틸러' 효과가 소폭 상승하며, 점수차가 지고 있거나 동점/1~3점 리드/4점 이상 리드 시 주력+10/5/1. 이 선수가 타자·주자로 걸린 플레이에서 상대 송구 실책(견제·땅볼·병살·도루저지 악송구) 확률 1.5배.","effect":{"mods":{"speed":3}},"fit":{"role":"B","types":["speed"],"min":{"speed":80}}},{"id":"sk10","unique":true,"tooltip":"선발 출장 시에도 '대주자' 특성 상시 발동. 7회 이후 주력+5 및 폭투나 안타 시 2개 베이스 진루 확률 상승. 이 선수가 타자·주자로 걸린 플레이에서 상대 송구 실책(견제·땅볼·병살·도루저지 악송구) 확률 1.5배.","effect":{"mods":{"speed":4}},"fit":{"role":"B","types":["speed"],"min":{"speed":80}}},{"id":"sk11","unique":true,"tooltip":"주자가 1/2/3명일 때 컨택 +1/2/3, 파워 +6/7/8. 돔구장 경기에서 장타 확률 30.8% 증가. 경기 후반(3이닝 3회, 6이닝 5·6회, 9이닝 7·8·9회)에 파워·주력 +10.","effect":{"mods":{"power":5,"speed":1}},"fit":{"role":"B","types":["slugger"],"min":{"power":65}}},{"id":"sk12","unique":true,"tooltip":"특성 '파이널보스' 효과(구위 +10, 제구 +4)가 이닝에 관계없이 발동하며, 등판 후 1/2/3번째 이닝에 효과가 1/1.5/2배. 선발 등판 시 구위 +15, 최고구속 +10km/h, 체력 -10.","effect":{"mods":{"stuff":5}},"fit":{"role":"P","types":["power"],"min":{"stuff":60}}},{"id":"sk13","unique":true,"tooltip":"타격과 투구를 모두 할 수 있다. 선발투수로 나오면 지명타자 타석에 대신 들어간다. 투수만 할 때 제구·구위 +5, 타자만 할 때 컨택·파워 +5, 둘 다 할 때 파워 +2·구위 +1.","effect":{"mods":{"control":5,"stuff":5,"contact":5,"power":5}},"fit":{}},{"id":"sk14","unique":true,"tooltip":"고유 투구폼: 상체를 더 젖혔다가 강하게 공을 뿌린다. 남은 체력이 10%p 줄어들 때마다(90/80/70/60%) 구위 +2. 단 체력이 50% 이하로 떨어지면 구위 보너스가 사라지고 그 증가분(8)만큼 구위·체력이 감소한다.","effect":{"mods":{"stuff":3}},"fit":{"role":"P","types":["power"],"min":{"stuff":60}}},{"id":"sk15","unique":true,"tooltip":"주자가 1/2/3명일 때 제구 +2/4/8. 2스트라이크 이후에는 전 구종의 아래로 떨어지는 종적 움직임이 커진다.","effect":{"mods":{"control":3}},"fit":{"role":"P","types":["control"],"min":{"control":60}}},{"id":"sk16","unique":true,"tooltip":"주자가 1/2/3명일 때 구위 +3/6/9. 이번 타석에서 파울이 나올 때마다 제구 -3, 구위 +3(타석이 끝나면 초기화).","effect":{"mods":{"stuff":3}},"fit":{"role":"P","types":["power"]}},{"id":"sk17","unique":true,"tooltip":"투구 시 보더라인에 걸치는 공을 지시하면, 60% 확률로 반대투구가 발생하며, 이 반대투구에 적용되는 스탯은 제구 47 구위 100으로 고정된다.","effect":{"mods":{"stuff":3,"control":-2}},"fit":{"role":"P","types":["power"],"min":{"stuff":70}}},{"id":"sk18","unique":true,"tooltip":"중견수, 우익수, 좌익수 수비시 호수비 발동 확률 31%, 기습번트 시도시 컨택+31, 내야안타 확률+15%, 희생번트 및 스퀴즈번트 시도시 10%확률로 한 주자를 2개 베이스까지 진루시킬 수 있음. 수비 중이면 자기 팀 송구 실책(견제·땅볼·병살·도루저지 악송구) 확률 25% 감소(보유 선수가 여럿이면 곱해지며 최대 50%).","effect":{"mods":{"contact":2,"speed":2}},"fit":{"role":"B","types":["contact","speed"],"min":{"speed":65}}},{"id":"sk19","unique":true,"tooltip":"경기 중반(3이닝 경기는 2회, 6이닝 경기는 3~4회, 9이닝 경기는 4~6회) 타석에 들어오면 컨택/파워 +15","effect":{"mods":{"contact":3,"power":3}},"fit":{"role":"B","types":["contact","slugger"]}},{"id":"sk20","unique":true,"tooltip":"슬라이더 투구 시 제구/구위+8, 특성 '슬러브' 보유자보다 더욱 큰 무브먼트를 가진 공을 던짐","effect":{"mods":{"stuff":4,"control":3}},"fit":{"role":"P","types":["breaking"],"min":{"stuff":60}}},{"id":"sk21","unique":true,"tooltip":"6회까지 체력 감소 x, 커브 투구 시 특성 '12-6'보유자보다 더 큰 무브먼트를 가진 공을 던짐","effect":{"mods":{"stuff":2,"control":2}},"fit":{"role":"P","types":["breaking","control"]}},{"id":"sk22","unique":true,"tooltip":"특성 '팔색조' 효과 1.84배 증가, 경기 중 승리요건(5이닝 이상 투구, 팀 리드 중)이 갖춰지면 직구 최고구속+21km/h, 제력+22 상승. 승리요건 소멸시 스탯 상승도 해제","effect":{"mods":{"stuff":4}},"fit":{"role":"P","types":["breaking","power"]}},{"id":"sk23","unique":true,"tooltip":"4번 타자로 출장 시, 1,2,3번 타자의 컨택+10, 자신의 파워 +8","effect":{"mods":{"power":4}},"fit":{"role":"B","types":["slugger"],"min":{"power":70}}},{"id":"sk24","unique":true,"tooltip":"등판이닝에 관계없이 특성 '파이널보스'가 효과 2배로 발동. 단, 한 경기에서 3이닝을 초과해서 던지게 될 경우(6회 0out에 등판해 9회에까지 올라온 경우), 특성 '파이널보스'가 비활성화되고 최고구속-10km/h, 구위 -21","effect":{"mods":{"stuff":5,"control":2}},"fit":{"role":"P","types":["power","control"]}},{"id":"sk25","unique":true,"tooltip":"메이저리그 선수를 상대하거나, 경기장이 미국 소재의 구장인 경우 컨택/파워 +15","effect":{"mods":{"contact":1,"power":1}},"fit":{"role":"B","types":["contact","slugger"]}},{"id":"sk26","unique":true,"tooltip":"내야안타 확률 +7%, 특성 '대도' 효과를 2배 확률로 가짐, 직선타와 병살타로 지워지는 주자인 경우를 제외하고 땅볼/뜬공 발생시 100% 확률로 1개 베이스 진루, 폭투 발생시 2루에 위치한 경우 10%의 확률로 홈인, 홈스틸 시도가 가능하며 성공 확률은 7%. 이 선수가 타자·주자로 걸린 플레이에서 상대 송구 실책(견제·땅볼·병살·도루저지 악송구) 확률 1.5배.","effect":{"mods":{"speed":5,"contact":1}},"fit":{"role":"B","types":["speed"],"min":{"speed":85}}},{"id":"sk27","unique":true,"tooltip":"컨택+10, 8회일 경우 추가로 컨택/파워+5, 안타로 판정될 경우 장타 확률 56% 증가.","effect":{"mods":{"contact":8,"power":2}},"fit":{"role":"B","types":["contact","slugger"],"min":{"contact":70}}},{"id":"sk28","unique":true,"tooltip":"컨택/파워 +4, 주자가 존재하기만 하면 특성 '득점권의 악마' 효과를 1.4배의 크기로 받음","effect":{"mods":{"contact":4,"power":5}},"fit":{"role":"B","types":["slugger"],"min":{"power":70}}},{"id":"sk29","unique":true,"tooltip":"특정 소속 구단에서는 항상 제구·구위 +8(다른 특성과 따로 적용). 또 다른 특정 소속 구단에서는 9회 이후(연장 포함) 등판할 때만 같은 효과를 받는다.","effect":{"mods":{"control":4,"stuff":4}},"fit":{"role":"P","types":["control","power"],"min":{"control":60}}},{"id":"sk30","unique":true,"tooltip":"선발 등판일 경우: 제구+9, 9회 등판일 경우: 구위+9, 최고구속+9km/h","effect":{"mods":{"control":3,"stuff":3}},"fit":{"role":"P","types":["control","power"]}},{"id":"sk31","unique":true,"tooltip":"특정 상대 구단을 만나면 상대 시즌에 따라 직구 최고구속 +5~8km/h, 구위 +1~7, 제구 +2~8. 다른 팀을 만나면 제구·구속 +5.","effect":{"mods":{"control":5}},"fit":{"role":"P","types":["control","power"],"min":{"control":60}}},{"id":"sk32","unique":true,"tooltip":"컨택 스탯을 항상 95로 고정. 다른 특성에 의해 컨택스탯이 증가하게 되는 상황에서는 그 증가분의 50%가 파워스탯에 추가됨","effect":{"mods":{"contact":6}},"fit":{"role":"B","types":["contact"],"min":{"contact":80}}},{"id":"sk33","unique":true,"tooltip":"상시 '매덕스'특성 효과 1.5배, 주자가 2루나 3루에 있는 경우 효과 2배","effect":{"mods":{"control":6}},"fit":{"role":"P","types":["control"],"min":{"control":75}}},{"id":"sk34","unique":true,"tooltip":"컨택+8, 몸쪽 볼에 대해 '자석 몸' 효과 2배 강화, 몸에 맞는 공으로 출루시 회당 컨택/파워 +10","effect":{"mods":{"contact":5}},"fit":{"role":"B","types":["contact"]}},{"id":"sk35","unique":true,"tooltip":"동점 혹은 3점차 이내로 뒤지고 있을 때 파워 +17, 홈런 확률 +5%","effect":{"mods":{"power":5}},"fit":{"role":"B","types":["slugger"]}},{"id":"sk36","unique":true,"tooltip":"번트파울이 나지 않음. 스퀴즈 상황에서 성공률 +15%. 일본 팀(팀명에 '일본' 혹은 'NPB'가 들어가거나 NPB 소속 구단인 경우)인 경우 스퀴즈 성공률 99.5%. 이 선수가 타자·주자로 걸린 플레이에서 상대 송구 실책(견제·땅볼·병살·도루저지 악송구) 확률 1.5배.","effect":{"mods":{"contact":2,"speed":2}},"fit":{"role":"B","types":["contact","speed"]}},{"id":"sk37","unique":true,"tooltip":"주자가 0/1/2/3명이면 파워 +0/3/5/10. 2·3루타가 홈런으로 바뀔 확률 0/3/5/15%. 타석에 들어서면 고유 기술명과 선수명이 전광판에 표시됩니다.","effect":{"mods":{"power":5}},"fit":{"role":"B","types":["slugger"],"min":{"power":70,"contact":60}}},{"id":"sk38","unique":true,"tooltip":"주력+5, 특성 '200' 효과를 2배로 받으며 컨택이 100을 넘어가면 남은 증가분이 장타(파워)로 넘어간다.","effect":{"mods":{"contact":5,"power":2,"speed":2}},"fit":{"role":"B","types":["contact"],"min":{"contact":75}}},{"id":"sk39","unique":true,"tooltip":"2스트라이크 이후 컨택률이 소폭 오른다. 실명판에서는 특정 시너지 보유 동료가 출루해 있으면 컨택·파워 +5. (배포판 v1.0에는 시너지가 없어 이 부분은 발동하지 않는다.)","effect":{"mods":{"contact":3}},"fit":{"role":"B","types":["contact"]}},{"id":"sk40","unique":true,"tooltip":"3루수로 나가도 '내야 사령관'이 발동한다. 0/1/2스트라이크에서 스윙 스피드가 1.0/1.3/1.5배로 빨라져 비거리가 늘어난다. 실명판에서는 특정 시너지 보유 동료가 그 이닝에 홈런을 치면 장타 확률 10% 상승. (배포판 v1.0에는 시너지가 없어 이 부분은 발동하지 않는다.)","effect":{"mods":{"power":5}},"fit":{"role":"B","types":["slugger"],"min":{"power":70}}},{"id":"sk41","unique":true,"tooltip":"특성 '거포' 효과 1.4배. 1루 수비 시 실책 발생 확률 감소. 7회 이후 컨택/장타+5. 대타로 출전 시 특성 '대타 신화' 효과를 받음.","effect":{"mods":{"power":6,"contact":1}},"fit":{"role":"B","types":["slugger"],"min":{"power":75}}},{"id":"sk42","unique":true,"tooltip":"던지는 포심에 좌우 무브먼트가 소폭 더해지며, 특성 '닥터K'의 효과가 1스트라이크부터 적용된다. 7회부터 구위+5.","effect":{"mods":{"stuff":4}},"fit":{"role":"P","types":["power"]}},{"id":"sk43","unique":true,"tooltip":"1회 무실점 시: 해당 경기 최고구속+5km/h, 제구+3, 구위+10, 체력+10. 1회 실점 시: 제구/구위+3, 체력-5.","effect":{"mods":{"stuff":3,"control":2}},"fit":{"role":"P"}}]},"league":{"schema":"sig-alias-league","version":1,"season":2026,"clubs":[{"id":"c01","name":"LG 트윈스","short":"LG","color":"#c30452","park":{"name":"잠실야구장","dims":{"lf":100,"lcf":120.0,"cf":125.0,"rcf":120.0,"rf":100.0},"wall":2.7,"roof":false}},{"id":"c02","name":"두산 베어스","short":"두산","color":"#131230","park":{"name":"잠실야구장","dims":{"lf":100,"lcf":120.0,"cf":125.0,"rcf":120.0,"rf":100.0},"wall":2.7,"roof":false}},{"id":"c03","name":"삼성 라이온즈","short":"삼성","color":"#074ca1","park":{"name":"대구삼성라이온즈파크","dims":{"lf":99.5,"lcf":116.9,"cf":122.5,"rcf":116.9,"rf":99.5},"wall":3.2,"roof":false}},{"id":"c04","name":"KIA 타이거즈","short":"KIA","color":"#ea0029","park":{"name":"광주-기아 챔피언스필드","dims":{"lf":99,"lcf":115.0,"cf":121.0,"rcf":115.0,"rf":99.0},"wall":3,"roof":false}},{"id":"c05","name":"키움 히어로즈","short":"키움","color":"#820024","park":{"name":"고척스카이돔","dims":{"lf":99,"lcf":113.0,"cf":122.0,"rcf":113.0,"rf":99.0},"wall":4,"roof":true}},{"id":"c06","name":"한화 이글스","short":"한화","color":"#fc4e00","park":{"name":"대전 한화생명볼파크","dims":{"lf":99,"lcf":115.0,"cf":122.0,"rcf":112.0,"rf":95.0},"wall":8,"roof":false}},{"id":"c07","name":"롯데 자이언츠","short":"롯데","color":"#041e42","park":{"name":"사직야구장","dims":{"lf":95.8,"lcf":113.0,"cf":120.5,"rcf":113.0,"rf":95.8},"wall":4.8,"roof":false}},{"id":"c08","name":"SSG 랜더스","short":"SSG","color":"#ce0e2d","park":{"name":"인천SSG랜더스필드","dims":{"lf":95,"lcf":115.0,"cf":120.0,"rcf":115.0,"rf":95.0},"wall":2.8,"roof":false}},{"id":"c09","name":"NC 다이노스","short":"NC","color":"#315288","park":{"name":"창원NC파크","dims":{"lf":101,"lcf":116.0,"cf":122.0,"rcf":116.0,"rf":101.0},"wall":3.3,"roof":false}},{"id":"c10","name":"KT 위즈","short":"KT","color":"#231f20","park":{"name":"수원KT위즈파크","dims":{"lf":98,"lcf":115.0,"cf":120.0,"rcf":115.0,"rf":98.0},"wall":4,"roof":false}}],"players":[{"id":"r0001","name":"임찬규","club":"c01","isP":true,"hand":"R","order":123,"role":"SP","cl":false,"arm":"over","velo":139,"stuff":77,"control":75,"stamina":85,"arsenal":[{"n":"포심","v":139,"u":31.9},{"n":"체인지업","v":123,"u":31.8},{"n":"커브","v":111,"u":27.9},{"n":"슬라이더","v":130,"u":8.4}]},{"id":"r0002","name":"고우석","club":"c01","isP":true,"hand":"R","order":124,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":92,"control":88,"stamina":45,"arsenal":[{"n":"포심","v":152,"u":40.0},{"n":"커터","v":147,"u":40.0},{"n":"커브","v":132,"u":20.0}]},{"id":"r0003","name":"우강훈","club":"c01","isP":true,"hand":"R","order":125,"role":"RP","cl":false,"arm":"side","velo":149,"stuff":73,"control":71,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":76.0},{"n":"커브","v":127,"u":17.7},{"n":"포크","v":133,"u":6.3}]},{"id":"r0004","name":"이우찬","club":"c01","isP":true,"hand":"L","order":126,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":51.4},{"n":"슬라이더","v":138,"u":30.0},{"n":"포크","v":134,"u":18.6}]},{"id":"r0005","name":"손주영","club":"c01","isP":true,"hand":"L","order":127,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"포심","v":147,"u":46.1},{"n":"커터","v":139,"u":33.5},{"n":"커브","v":122,"u":20.4}]},{"id":"r0006","name":"톨허스트","club":"c01","isP":true,"hand":"R","order":128,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":78,"control":76,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":44.2},{"n":"커터","v":137,"u":25.1},{"n":"커브","v":124,"u":16.9},{"n":"포크","v":132,"u":13.8}]},{"id":"r0007","name":"김강률","club":"c01","isP":true,"hand":"R","order":129,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":62,"control":62,"stamina":50,"arsenal":[{"n":"포심","v":146,"u":66.7},{"n":"슬라이더","v":134,"u":26.2},{"n":"커브","v":118,"u":7.1}]},{"id":"r0008","name":"김진수","club":"c01","isP":true,"hand":"R","order":131,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":80,"control":77,"stamina":45,"arsenal":[{"n":"포심","v":142,"u":41.4},{"n":"포크","v":129,"u":29.6},{"n":"커브","v":119,"u":29.0}]},{"id":"r0009","name":"김윤식","club":"c01","isP":true,"hand":"L","order":132,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":69,"control":67,"stamina":45,"arsenal":[{"n":"포심","v":142,"u":56.1},{"n":"슬라이더","v":126,"u":24.2},{"n":"체인지업","v":118,"u":19.7}]},{"id":"r0010","name":"장현식","club":"c01","isP":true,"hand":"R","order":133,"role":"SP","cl":false,"arm":"over","velo":145,"stuff":79,"control":77,"stamina":85,"arsenal":[{"n":"포심","v":145,"u":44.7},{"n":"슬라이더","v":130,"u":42.9},{"n":"포크","v":132,"u":8.9},{"n":"커브","v":117,"u":3.5}]},{"id":"r0011","name":"박시원","club":"c01","isP":true,"hand":"R","order":134,"role":"SP","cl":false,"arm":"over","velo":146,"stuff":81,"control":78,"stamina":85,"arsenal":[{"n":"포심","v":146,"u":70.9},{"n":"슬라이더","v":135,"u":20.6},{"n":"커브","v":124,"u":6.4},{"n":"포크","v":137,"u":2.1}]},{"id":"r0012","name":"카라스코","club":"c01","isP":true,"hand":"R","order":135,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":79,"control":77,"stamina":85,"arsenal":[{"n":"투심","v":144,"u":27.9},{"n":"커터","v":142,"u":27.9},{"n":"슬라이더","v":136,"u":24.6},{"n":"체인지업","v":136,"u":19.6}]},{"id":"r0013","name":"김영우","club":"c01","isP":true,"hand":"R","order":137,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":79,"control":76,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":73.6},{"n":"슬라이더","v":140,"u":18.9},{"n":"커브","v":128,"u":7.5}]},{"id":"r0014","name":"케네디","club":"c01","isP":true,"hand":"L","order":138,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"포심","v":142,"u":50.0},{"n":"체인지업","v":132,"u":50.0}]},{"id":"r0015","name":"박동원","club":"c01","isP":false,"hand":"R","order":139,"pos":"C","contact":44,"power":57},{"id":"r0016","name":"김민수","club":"c01","isP":false,"hand":"R","order":140,"pos":"DH","contact":55,"power":50},{"id":"r0017","name":"이주헌","club":"c01","isP":false,"hand":"R","order":141,"pos":"DH","contact":55,"power":50},{"id":"r0018","name":"오지환","club":"c01","isP":false,"hand":"L","order":142,"pos":"SS","contact":49,"power":58},{"id":"r0019","name":"손용준","club":"c01","isP":false,"hand":"R","order":143,"pos":"DH","contact":55,"power":50},{"id":"r0020","name":"문보경","club":"c01","isP":false,"hand":"L","order":144,"pos":"3B","contact":55,"power":54},{"id":"r0021","name":"오스틴","club":"c01","isP":false,"hand":"R","order":145,"pos":"1B","contact":78,"power":91},{"id":"r0022","name":"신민재","club":"c01","isP":false,"hand":"L","order":146,"pos":"2B","contact":53,"power":37},{"id":"r0023","name":"천성호","club":"c01","isP":false,"hand":"L","order":147,"pos":"3B","contact":62,"power":42},{"id":"r0024","name":"문정빈","club":"c01","isP":false,"hand":"R","order":148,"pos":"1B","contact":60,"power":74},{"id":"r0025","name":"구본혁","club":"c01","isP":false,"hand":"R","order":149,"pos":"3B","contact":60,"power":37},{"id":"r0026","name":"이영빈","club":"c01","isP":false,"hand":"L","order":150,"pos":"DH","contact":55,"power":50},{"id":"r0027","name":"박해민","club":"c01","isP":false,"hand":"L","order":151,"pos":"CF","contact":65,"power":44},{"id":"r0028","name":"최원영","club":"c01","isP":false,"hand":"R","order":152,"pos":"DH","contact":55,"power":50},{"id":"r0029","name":"홍창기","club":"c01","isP":false,"hand":"L","order":153,"pos":"RF","contact":49,"power":37},{"id":"r0030","name":"이재원","club":"c01","isP":false,"hand":"R","order":154,"pos":"RF","contact":51,"power":63},{"id":"r0031","name":"송찬의","club":"c01","isP":false,"hand":"R","order":155,"pos":"LF","contact":60,"power":63},{"id":"r0032","name":"문성주","club":"c01","isP":false,"hand":"L","order":156,"pos":"LF","contact":62,"power":41},{"id":"r0033","name":"웰스","club":"c01","isP":true,"hand":"L","order":157,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":79,"control":76,"stamina":85,"arsenal":[{"n":"포심","v":143,"u":50.2},{"n":"체인지업","v":134,"u":20.0},{"n":"커브","v":121,"u":17.3},{"n":"슬라이더","v":134,"u":12.5}]},{"id":"r0034","name":"송승기","club":"c01","isP":true,"hand":"L","order":158,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":72,"control":70,"stamina":85,"arsenal":[{"n":"포심","v":142,"u":47.3},{"n":"슬라이더","v":130,"u":20.6},{"n":"체인지업","v":130,"u":19.1},{"n":"커브","v":117,"u":13.0}]},{"id":"r0035","name":"김진성","club":"c01","isP":true,"hand":"R","order":159,"role":"RP","cl":false,"arm":"over","velo":140,"stuff":75,"control":73,"stamina":45,"arsenal":[{"n":"포크","v":126,"u":49.3},{"n":"포심","v":140,"u":45.4},{"n":"슬라이더","v":130,"u":5.3}]},{"id":"r0036","name":"함덕주","club":"c01","isP":true,"hand":"L","order":160,"role":"RP","cl":false,"arm":"over","velo":140,"stuff":69,"control":67,"stamina":45,"arsenal":[{"n":"포심","v":140,"u":55.5},{"n":"체인지업","v":125,"u":24.2},{"n":"슬라이더","v":124,"u":20.3}]},{"id":"r0037","name":"치리노스","club":"c01","isP":true,"hand":"R","order":162,"role":"SP","cl":false,"arm":"over","velo":146,"stuff":66,"control":65,"stamina":85,"arsenal":[{"n":"투심","v":145,"u":45.3},{"n":"포크","v":134,"u":29.3},{"n":"스위퍼","v":130,"u":20.1},{"n":"포심","v":146,"u":5.3}]},{"id":"r0038","name":"이정용","club":"c01","isP":true,"hand":"R","order":163,"role":"SP","cl":false,"arm":"over","velo":141,"stuff":63,"control":62,"stamina":85,"arsenal":[{"n":"포심","v":141,"u":41.0},{"n":"포크","v":131,"u":21.2},{"n":"슬라이더","v":130,"u":20.6},{"n":"커브","v":115,"u":17.2}]},{"id":"r0039","name":"박치국","club":"c02","isP":true,"hand":"R","order":165,"role":"RP","cl":false,"arm":"side","velo":144,"stuff":73,"control":70,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":54.9},{"n":"커브","v":126,"u":37.6},{"n":"투심","v":142,"u":7.5}]},{"id":"r0040","name":"타카다","club":"c02","isP":true,"hand":"L","order":166,"role":"RP","cl":false,"arm":"over","velo":143,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"포심","v":143,"u":51.9},{"n":"슬라이더","v":128,"u":31.6},{"n":"투심","v":140,"u":16.5}]},{"id":"r0041","name":"김정우","club":"c02","isP":true,"hand":"R","order":167,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":88,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":47.1},{"n":"슬라이더","v":130,"u":35.0},{"n":"체인지업","v":127,"u":17.9}]},{"id":"r0042","name":"김영현","club":"c02","isP":true,"hand":"R","order":168,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":62,"control":62,"stamina":50,"arsenal":[{"n":"슬라이더","v":131,"u":52.9},{"n":"포심","v":146,"u":47.1}]},{"id":"r0043","name":"최승용","club":"c02","isP":true,"hand":"L","order":169,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":67,"control":66,"stamina":85,"arsenal":[{"n":"포심","v":142,"u":52.5},{"n":"커브","v":115,"u":20.7},{"n":"슬라이더","v":131,"u":15.0},{"n":"커터","v":134,"u":11.8}]},{"id":"r0044","name":"이병헌","club":"c02","isP":true,"hand":"L","order":170,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":72,"control":70,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":46.2},{"n":"슬라이더","v":132,"u":45.5},{"n":"투심","v":144,"u":8.3}]},{"id":"r0045","name":"잭로그","club":"c02","isP":true,"hand":"L","order":171,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":78,"control":76,"stamina":85,"arsenal":[{"n":"포심","v":142,"u":40.1},{"n":"스위퍼","v":122,"u":28.0},{"n":"커터","v":137,"u":21.4},{"n":"투심","v":140,"u":10.5}]},{"id":"r0046","name":"이용찬","club":"c02","isP":true,"hand":"R","order":172,"role":"RP","cl":false,"arm":"over","velo":143,"stuff":79,"control":76,"stamina":45,"arsenal":[{"n":"포크","v":129,"u":48.7},{"n":"포심","v":143,"u":41.1},{"n":"커브","v":123,"u":10.2}]},{"id":"r0047","name":"곽빈","club":"c02","isP":true,"hand":"R","order":173,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":88,"control":85,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":48.5},{"n":"커터","v":146,"u":21.4},{"n":"슬라이더","v":136,"u":16.6},{"n":"체인지업","v":134,"u":13.5}]},{"id":"r0048","name":"벤자민","club":"c02","isP":true,"hand":"L","order":174,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":88,"control":84,"stamina":85,"arsenal":[{"n":"커터","v":135,"u":37.0},{"n":"포심","v":143,"u":25.3},{"n":"스위퍼","v":126,"u":19.1},{"n":"투심","v":142,"u":18.6}]},{"id":"r0049","name":"이영하","club":"c02","isP":true,"hand":"R","order":175,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":84,"control":80,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":51.3},{"n":"슬라이더","v":135,"u":43.9},{"n":"커브","v":120,"u":4.8}]},{"id":"r0050","name":"김택연","club":"c02","isP":true,"hand":"R","order":176,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":87,"control":83,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":63.3},{"n":"슬라이더","v":135,"u":25.3},{"n":"포크","v":136,"u":11.4}]},{"id":"r0051","name":"윤태호","club":"c02","isP":true,"hand":"R","order":177,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":53.5},{"n":"슬라이더","v":130,"u":41.1},{"n":"커브","v":117,"u":5.4}]},{"id":"r0052","name":"최민석","club":"c02","isP":true,"hand":"R","order":178,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":84,"control":80,"stamina":85,"arsenal":[{"n":"MS투심","v":142,"u":48.5},{"n":"커터","v":138,"u":27.5},{"n":"MS스위퍼","v":126,"u":12.1},{"n":"포크","v":136,"u":11.9}]},{"id":"r0053","name":"김한중","club":"c02","isP":true,"hand":"R","order":179,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":62,"control":62,"stamina":50,"arsenal":[{"n":"포심","v":148,"u":67.9},{"n":"슬라이더","v":133,"u":21.4},{"n":"포크","v":131,"u":10.7}]},{"id":"r0054","name":"김기연","club":"c02","isP":false,"hand":"R","order":180,"pos":"C","contact":51,"power":41},{"id":"r0055","name":"양의지","club":"c02","isP":false,"hand":"R","order":181,"pos":"C","contact":51,"power":69},{"id":"r0056","name":"윤준호","club":"c02","isP":false,"hand":"R","order":182,"pos":"C","contact":37,"power":44},{"id":"r0057","name":"류현준","club":"c02","isP":false,"hand":"R","order":183,"pos":"DH","contact":58,"power":50},{"id":"r0058","name":"이유찬","club":"c02","isP":false,"hand":"R","order":184,"pos":"DH","contact":58,"power":50},{"id":"r0059","name":"강승호","club":"c02","isP":false,"hand":"R","order":185,"pos":"1B","contact":60,"power":53},{"id":"r0060","name":"세베리노","club":"c02","isP":false,"hand":"S","order":186,"pos":"1B","contact":62,"power":62},{"id":"r0061","name":"박지훈","club":"c02","isP":false,"hand":"R","order":187,"pos":"3B","contact":58,"power":41},{"id":"r0062","name":"양석환","club":"c02","isP":false,"hand":"R","order":188,"pos":"DH","contact":58,"power":50},{"id":"r0063","name":"오명진","club":"c02","isP":false,"hand":"L","order":189,"pos":"2B","contact":51,"power":45},{"id":"r0064","name":"안재석","club":"c02","isP":false,"hand":"L","order":190,"pos":"3B","contact":60,"power":55},{"id":"r0065","name":"박찬호","club":"c02","isP":false,"hand":"R","order":191,"pos":"SS","contact":62,"power":44,"speed":74},{"id":"r0066","name":"류승민","club":"c02","isP":false,"hand":"L","order":192,"pos":"RF","contact":46,"power":41},{"id":"r0067","name":"김민석","club":"c02","isP":false,"hand":"L","order":193,"pos":"LF","contact":72,"power":44},{"id":"r0068","name":"손아섭","club":"c02","isP":false,"hand":"L","order":194,"pos":"DH","contact":58,"power":50},{"id":"r0069","name":"정수빈","club":"c02","isP":false,"hand":"L","order":195,"pos":"CF","contact":53,"power":47},{"id":"r0070","name":"김대한","club":"c02","isP":false,"hand":"R","order":196,"pos":"DH","contact":58,"power":50},{"id":"r0071","name":"김인태","club":"c02","isP":false,"hand":"L","order":197,"pos":"DH","contact":58,"power":50},{"id":"r0072","name":"조수행","club":"c02","isP":false,"hand":"L","order":198,"pos":"LF","contact":74,"power":37},{"id":"r0073","name":"박준순","club":"c02","isP":false,"hand":"R","order":199,"pos":"2B","contact":67,"power":67},{"id":"r0074","name":"카메론","club":"c02","isP":false,"hand":"R","order":200,"pos":"RF","contact":62,"power":58},{"id":"r0075","name":"최준호","club":"c02","isP":true,"hand":"R","order":201,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":78,"control":75,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":46.4},{"n":"슬라이더","v":138,"u":36.0},{"n":"포크","v":135,"u":8.3},{"n":"커브","v":118,"u":5.0},{"n":"커터","v":139,"u":4.3}]},{"id":"r0076","name":"양재훈","club":"c02","isP":true,"hand":"R","order":202,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":70,"control":68,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":60.5},{"n":"슬라이더","v":134,"u":28.4},{"n":"포크","v":132,"u":11.1}]},{"id":"r0077","name":"박신지","club":"c02","isP":true,"hand":"R","order":203,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":68,"control":66,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":49.7},{"n":"슬라이더","v":131,"u":34.0},{"n":"체인지업","v":127,"u":16.3}]},{"id":"r0078","name":"타무라","club":"c02","isP":true,"hand":"R","order":204,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":63,"control":62,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":45.1},{"n":"포크","v":131,"u":36.2},{"n":"슬라이더","v":134,"u":18.7}]},{"id":"r0079","name":"이재희","club":"c03","isP":true,"hand":"R","order":0,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":88,"control":85,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":50.8},{"n":"슬라이더","v":134,"u":42.8},{"n":"포크","v":138,"u":6.4}]},{"id":"r0080","name":"원태인","club":"c03","isP":true,"hand":"R","order":1,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":77,"control":74,"stamina":85,"arsenal":[{"n":"포심","v":143,"u":43.1},{"n":"체인지업","v":129,"u":27.7},{"n":"슬라이더","v":131,"u":18.0},{"n":"커터","v":136,"u":11.2}]},{"id":"r0081","name":"김태훈","club":"c03","isP":true,"hand":"R","order":2,"role":"RP","cl":false,"arm":"over","velo":140,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"투심","v":140,"u":50.4},{"n":"포크","v":129,"u":32.9},{"n":"포심","v":140,"u":16.7}]},{"id":"r0082","name":"이승민","club":"c03","isP":true,"hand":"L","order":3,"role":"RP","cl":false,"arm":"over","velo":140,"stuff":86,"control":83,"stamina":45,"arsenal":[{"n":"포심","v":140,"u":45.8},{"n":"슬라이더","v":129,"u":27.4},{"n":"체인지업","v":122,"u":26.8}]},{"id":"r0083","name":"백정현","club":"c03","isP":true,"hand":"L","order":4,"role":"RP","cl":false,"arm":"over","velo":135,"stuff":63,"control":62,"stamina":45,"arsenal":[{"n":"포심","v":135,"u":49.2},{"n":"슬라이더","v":125,"u":30.7},{"n":"포크","v":125,"u":20.1}]},{"id":"r0084","name":"임기영","club":"c03","isP":true,"hand":"R","order":5,"role":"RP","cl":false,"arm":"side","velo":135,"stuff":76,"control":73,"stamina":45,"arsenal":[{"n":"포심","v":135,"u":49.9},{"n":"체인지업","v":123,"u":34.8},{"n":"슬라이더","v":128,"u":15.3}]},{"id":"r0085","name":"양창섭","club":"c03","isP":true,"hand":"R","order":6,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":75,"control":72,"stamina":85,"arsenal":[{"n":"포심","v":144,"u":32.2},{"n":"슬라이더","v":129,"u":28.9},{"n":"투심","v":141,"u":23.3},{"n":"체인지업","v":128,"u":15.6}]},{"id":"r0086","name":"배찬승","club":"c03","isP":true,"hand":"L","order":7,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":88,"control":85,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":49.9},{"n":"슬라이더","v":134,"u":44.9},{"n":"투심","v":149,"u":5.2}]},{"id":"r0087","name":"이승현","club":"c03","isP":true,"hand":"R","order":8,"role":"RP","cl":false,"arm":"over","velo":143,"stuff":68,"control":67,"stamina":45,"arsenal":[{"n":"포심","v":143,"u":65.8},{"n":"체인지업","v":121,"u":17.2},{"n":"슬라이더","v":130,"u":17.0}]},{"id":"r0088","name":"페덱","club":"c03","isP":true,"hand":"R","order":9,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":85,"control":81,"stamina":85,"arsenal":[{"n":"커터","v":141,"u":27.0},{"n":"커브","v":122,"u":25.7},{"n":"체인지업","v":135,"u":25.7},{"n":"포심","v":149,"u":21.6}]},{"id":"r0089","name":"장찬희","club":"c03","isP":true,"hand":"R","order":10,"role":"SP","cl":false,"arm":"over","velo":141,"stuff":77,"control":75,"stamina":85,"arsenal":[{"n":"포심","v":141,"u":44.8},{"n":"포크","v":128,"u":26.7},{"n":"슬라이더","v":130,"u":23.3},{"n":"투심","v":135,"u":5.2}]},{"id":"r0090","name":"김재윤","club":"c03","isP":true,"hand":"R","order":11,"role":"RP","cl":false,"arm":"over","velo":141,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"포심","v":141,"u":54.5},{"n":"슬라이더","v":125,"u":25.5},{"n":"포크","v":129,"u":20.0}]},{"id":"r0091","name":"사토시","club":"c03","isP":true,"hand":"R","order":12,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":70,"control":68,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":44.1},{"n":"커브","v":124,"u":35.9},{"n":"체인지업","v":140,"u":20.0}]},{"id":"r0092","name":"후라도","club":"c03","isP":true,"hand":"R","order":13,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"투심","v":143,"u":31.1},{"n":"체인지업","v":133,"u":25.2},{"n":"포심","v":143,"u":22.9},{"n":"슬라이더","v":131,"u":20.8}]},{"id":"r0093","name":"김도환","club":"c03","isP":false,"hand":"R","order":14,"pos":"C","contact":49,"power":46},{"id":"r0094","name":"장승현","club":"c03","isP":false,"hand":"R","order":15,"pos":"DH","contact":60,"power":50},{"id":"r0095","name":"강민호","club":"c03","isP":false,"hand":"R","order":16,"pos":"C","contact":58,"power":58},{"id":"r0096","name":"디아즈","club":"c03","isP":false,"hand":"L","order":17,"pos":"1B","contact":69,"power":71},{"id":"r0097","name":"류지혁","club":"c03","isP":false,"hand":"L","order":18,"pos":"2B","contact":62,"power":44,"speed":72},{"id":"r0098","name":"이해승","club":"c03","isP":false,"hand":"R","order":19,"pos":"DH","contact":60,"power":50},{"id":"r0099","name":"김영웅","club":"c03","isP":false,"hand":"L","order":20,"pos":"DH","contact":60,"power":50},{"id":"r0100","name":"김상준","club":"c03","isP":false,"hand":"L","order":21,"pos":"DH","contact":60,"power":50},{"id":"r0101","name":"전병우","club":"c03","isP":false,"hand":"R","order":22,"pos":"3B","contact":49,"power":56},{"id":"r0102","name":"이재현","club":"c03","isP":false,"hand":"R","order":23,"pos":"SS","contact":44,"power":72},{"id":"r0103","name":"박계범","club":"c03","isP":false,"hand":"R","order":24,"pos":"DH","contact":60,"power":50},{"id":"r0104","name":"윤정빈","club":"c03","isP":false,"hand":"L","order":25,"pos":"DH","contact":60,"power":50},{"id":"r0105","name":"김헌곤","club":"c03","isP":false,"hand":"R","order":26,"pos":"LF","contact":67,"power":43},{"id":"r0106","name":"최형우","club":"c03","isP":false,"hand":"L","order":27,"pos":"DH","contact":69,"power":62},{"id":"r0107","name":"김성윤","club":"c03","isP":false,"hand":"L","order":28,"pos":"RF","contact":67,"power":46,"speed":66},{"id":"r0108","name":"김현준","club":"c03","isP":false,"hand":"L","order":29,"pos":"DH","contact":60,"power":50},{"id":"r0109","name":"홍현빈","club":"c03","isP":false,"hand":"L","order":30,"pos":"DH","contact":60,"power":50},{"id":"r0110","name":"김지찬","club":"c03","isP":false,"hand":"L","order":31,"pos":"CF","contact":74,"power":37},{"id":"r0111","name":"박승규","club":"c03","isP":false,"hand":"R","order":32,"pos":"RF","contact":58,"power":59},{"id":"r0112","name":"구자욱","club":"c03","isP":false,"hand":"L","order":33,"pos":"LF","contact":90,"power":62},{"id":"r0113","name":"양우현","club":"c03","isP":false,"hand":"L","order":34,"pos":"SS","contact":30,"power":41},{"id":"r0114","name":"최원태","club":"c03","isP":true,"hand":"R","order":35,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":76,"control":74,"stamina":85,"arsenal":[{"n":"포심","v":144,"u":45.1},{"n":"체인지업","v":125,"u":23.8},{"n":"커터","v":136,"u":19.5},{"n":"투심","v":144,"u":11.6}]},{"id":"r0115","name":"오러클린","club":"c03","isP":true,"hand":"L","order":36,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":75,"control":73,"stamina":85,"arsenal":[{"n":"포심","v":144,"u":51.4},{"n":"스위퍼","v":125,"u":17.7},{"n":"슬라이더","v":132,"u":15.9},{"n":"커브","v":118,"u":15.0}]},{"id":"r0116","name":"최지광","club":"c03","isP":true,"hand":"R","order":37,"role":"RP","cl":false,"arm":"over","velo":141,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"슬라이더","v":131,"u":48.3},{"n":"포심","v":141,"u":28.9},{"n":"커브","v":113,"u":22.8}]},{"id":"r0117","name":"보스","club":"c03","isP":true,"hand":"R","order":38,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":76,"control":73,"stamina":45,"arsenal":[{"n":"스위퍼","v":128,"u":49.2},{"n":"포심","v":148,"u":26.2},{"n":"커브","v":120,"u":24.6}]},{"id":"r0118","name":"김백산","club":"c03","isP":true,"hand":"R","order":39,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":79,"control":76,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":47.6},{"n":"슬라이더","v":133,"u":30.1},{"n":"커브","v":118,"u":22.3}]},{"id":"r0119","name":"미야지","club":"c03","isP":true,"hand":"R","order":40,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":70,"control":68,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":47.9},{"n":"포크","v":136,"u":38.8},{"n":"슬라이더","v":126,"u":13.3}]},{"id":"r0120","name":"곽도규","club":"c04","isP":true,"hand":"L","order":83,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"투심","v":144,"u":65.2},{"n":"커터","v":136,"u":19.1},{"n":"커브","v":124,"u":15.7}]},{"id":"r0121","name":"김태형","club":"c04","isP":true,"hand":"R","order":84,"role":"SP","cl":false,"arm":"over","velo":146,"stuff":75,"control":72,"stamina":85,"arsenal":[{"n":"포심","v":146,"u":49.2},{"n":"슬라이더","v":136,"u":22.2},{"n":"스위퍼","v":126,"u":17.4},{"n":"체인지업","v":133,"u":11.2}]},{"id":"r0122","name":"조상우","club":"c04","isP":true,"hand":"R","order":85,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"포심","v":142,"u":55.9},{"n":"슬라이더","v":127,"u":31.7},{"n":"포크","v":135,"u":12.4}]},{"id":"r0123","name":"김현수","club":"c04","isP":true,"hand":"R","order":86,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":62,"control":62,"stamina":50,"arsenal":[{"n":"포심","v":146,"u":72.0},{"n":"스위퍼","v":128,"u":14.0},{"n":"커브","v":122,"u":14.0}]},{"id":"r0124","name":"올러","club":"c04","isP":true,"hand":"R","order":87,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":44.3},{"n":"슬라이더","v":133,"u":34.5},{"n":"체인지업","v":137,"u":13.6},{"n":"커브","v":128,"u":7.6}]},{"id":"r0125","name":"최지민","club":"c04","isP":true,"hand":"L","order":88,"role":"RP","cl":false,"arm":"over","velo":143,"stuff":63,"control":62,"stamina":45,"arsenal":[{"n":"포심","v":143,"u":61.4},{"n":"슬라이더","v":132,"u":20.0},{"n":"체인지업","v":130,"u":18.6}]},{"id":"r0126","name":"황동하","club":"c04","isP":true,"hand":"R","order":89,"role":"SP","cl":false,"arm":"over","velo":141,"stuff":74,"control":72,"stamina":85,"arsenal":[{"n":"포심","v":141,"u":38.3},{"n":"슬라이더","v":129,"u":33.3},{"n":"포크","v":130,"u":21.1},{"n":"커브","v":117,"u":7.3}]},{"id":"r0127","name":"이태양","club":"c04","isP":true,"hand":"R","order":90,"role":"RP","cl":false,"arm":"over","velo":141,"stuff":87,"control":83,"stamina":45,"arsenal":[{"n":"포심","v":141,"u":48.0},{"n":"포크","v":126,"u":27.0},{"n":"슬라이더","v":128,"u":25.0}]},{"id":"r0128","name":"이의리","club":"c04","isP":true,"hand":"L","order":91,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":66,"control":65,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":58.4},{"n":"슬라이더","v":134,"u":28.3},{"n":"체인지업","v":133,"u":8.3},{"n":"커브","v":125,"u":5.0}]},{"id":"r0129","name":"김범수","club":"c04","isP":true,"hand":"L","order":92,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":71,"control":69,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":49.2},{"n":"슬라이더","v":134,"u":33.8},{"n":"포크","v":135,"u":17.0}]},{"id":"r0130","name":"전상현","club":"c04","isP":true,"hand":"R","order":93,"role":"RP","cl":false,"arm":"over","velo":141,"stuff":88,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":141,"u":44.7},{"n":"슬라이더","v":133,"u":35.9},{"n":"포크","v":132,"u":19.4}]},{"id":"r0131","name":"양현종","club":"c04","isP":true,"hand":"L","order":94,"role":"SP","cl":false,"arm":"over","velo":137,"stuff":79,"control":76,"stamina":85,"arsenal":[{"n":"포심","v":137,"u":39.0},{"n":"슬라이더","v":130,"u":27.7},{"n":"체인지업","v":126,"u":26.7},{"n":"커브","v":115,"u":6.6}]},{"id":"r0132","name":"한재승","club":"c04","isP":true,"hand":"R","order":95,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":77,"control":75,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":52.3},{"n":"슬라이더","v":131,"u":40.6},{"n":"포크","v":133,"u":7.1}]},{"id":"r0133","name":"정해영","club":"c04","isP":true,"hand":"R","order":96,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":69,"control":67,"stamina":45,"arsenal":[{"n":"포심","v":147,"u":53.2},{"n":"슬라이더","v":136,"u":31.0},{"n":"포크","v":137,"u":15.8}]},{"id":"r0134","name":"성영탁","club":"c04","isP":true,"hand":"R","order":97,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":82,"control":79,"stamina":45,"arsenal":[{"n":"커터","v":134,"u":47.1},{"n":"투심","v":142,"u":43.8},{"n":"체인지업","v":132,"u":9.1}]},{"id":"r0135","name":"홍민규","club":"c04","isP":true,"hand":"R","order":98,"role":"RP","cl":false,"arm":"over","velo":141,"stuff":62,"control":61,"stamina":45,"arsenal":[{"n":"포심","v":141,"u":44.4},{"n":"체인지업","v":126,"u":42.4},{"n":"슬라이더","v":132,"u":13.2}]},{"id":"r0136","name":"주효상","club":"c04","isP":false,"hand":"L","order":99,"pos":"DH","contact":58,"power":50},{"id":"r0137","name":"한준수","club":"c04","isP":false,"hand":"L","order":100,"pos":"C","contact":62,"power":49},{"id":"r0138","name":"김태군","club":"c04","isP":false,"hand":"R","order":101,"pos":"C","contact":53,"power":50},{"id":"r0139","name":"정현창","club":"c04","isP":false,"hand":"L","order":102,"pos":"DH","contact":58,"power":50},{"id":"r0140","name":"김규성","club":"c04","isP":false,"hand":"L","order":103,"pos":"SS","contact":46,"power":37},{"id":"r0141","name":"박민","club":"c04","isP":false,"hand":"R","order":104,"pos":"SS","contact":35,"power":44},{"id":"r0142","name":"변우혁","club":"c04","isP":false,"hand":"R","order":105,"pos":"DH","contact":58,"power":50},{"id":"r0143","name":"김선빈","club":"c04","isP":false,"hand":"R","order":106,"pos":"2B","contact":62,"power":38},{"id":"r0144","name":"하주석","club":"c04","isP":false,"hand":"L","order":107,"pos":"DH","contact":58,"power":50},{"id":"r0145","name":"황대인","club":"c04","isP":false,"hand":"R","order":108,"pos":"DH","contact":58,"power":50},{"id":"r0146","name":"이호연","club":"c04","isP":false,"hand":"L","order":109,"pos":"2B","contact":51,"power":45},{"id":"r0147","name":"김도영","club":"c04","isP":false,"hand":"R","order":110,"pos":"3B","contact":72,"power":99},{"id":"r0148","name":"박정우","club":"c04","isP":false,"hand":"L","order":111,"pos":"RF","contact":65,"power":37},{"id":"r0149","name":"박재현","club":"c04","isP":false,"hand":"L","order":112,"pos":"LF","contact":65,"power":65,"speed":68},{"id":"r0150","name":"카스트로","club":"c04","isP":false,"hand":"L","order":113,"pos":"1B","contact":76,"power":75},{"id":"r0151","name":"김호령","club":"c04","isP":false,"hand":"R","order":114,"pos":"CF","contact":58,"power":54},{"id":"r0152","name":"김민규","club":"c04","isP":false,"hand":"R","order":115,"pos":"DH","contact":58,"power":50,"speed":64},{"id":"r0153","name":"나성범","club":"c04","isP":false,"hand":"L","order":116,"pos":"RF","contact":69,"power":79},{"id":"r0154","name":"오선우","club":"c04","isP":false,"hand":"L","order":117,"pos":"1B","contact":44,"power":53},{"id":"r0155","name":"아데를린","club":"c04","isP":false,"hand":"R","order":118,"pos":"1B","contact":58,"power":79},{"id":"r0156","name":"박상준","club":"c04","isP":false,"hand":"L","order":119,"pos":"1B","contact":58,"power":53},{"id":"r0157","name":"데일","club":"c04","isP":false,"hand":"R","order":120,"pos":"SS","contact":55,"power":45},{"id":"r0158","name":"네일","club":"c04","isP":true,"hand":"R","order":121,"role":"SP","cl":false,"arm":"over","velo":145,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"스위퍼","v":130,"u":33.7},{"n":"투심","v":145,"u":33.3},{"n":"커터","v":140,"u":20.1},{"n":"체인지업","v":136,"u":12.9}]},{"id":"r0159","name":"시라카와","club":"c04","isP":true,"hand":"R","order":122,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":76,"control":73,"stamina":85,"arsenal":[{"n":"포심","v":144,"u":49.2},{"n":"슬라이더","v":127,"u":23.4},{"n":"포크","v":133,"u":20.2},{"n":"커브","v":109,"u":7.2}]},{"id":"r0160","name":"김선기","club":"c05","isP":true,"hand":"R","order":385,"role":"RP","cl":false,"arm":"over","velo":143,"stuff":69,"control":67,"stamina":45,"arsenal":[{"n":"슬라이더","v":133,"u":44.4},{"n":"포심","v":143,"u":37.1},{"n":"커브","v":119,"u":18.5}]},{"id":"r0161","name":"김성진","club":"c05","isP":true,"hand":"R","order":386,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":68,"control":67,"stamina":45,"arsenal":[{"n":"투심","v":146,"u":67.7},{"n":"스위퍼","v":129,"u":24.5},{"n":"포크","v":136,"u":7.8}]},{"id":"r0162","name":"김윤하","club":"c05","isP":true,"hand":"R","order":387,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":65,"control":64,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":58.6},{"n":"슬라이더","v":134,"u":23.5},{"n":"커브","v":120,"u":17.9}]},{"id":"r0163","name":"박정훈","club":"c05","isP":true,"hand":"L","order":388,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":71,"control":69,"stamina":85,"arsenal":[{"n":"투심","v":143,"u":81.1},{"n":"슬라이더","v":130,"u":11.9},{"n":"커브","v":118,"u":5.9},{"n":"체인지업","v":132,"u":1.1}]},{"id":"r0164","name":"박준현","club":"c05","isP":true,"hand":"R","order":389,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":71,"control":69,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":53.7},{"n":"슬라이더","v":139,"u":34.0},{"n":"커브","v":124,"u":11.9},{"n":"스위퍼","v":134,"u":0.4}]},{"id":"r0165","name":"박지성","club":"c05","isP":true,"hand":"R","order":390,"role":"RP","cl":false,"arm":"over","velo":141,"stuff":78,"control":75,"stamina":45,"arsenal":[{"n":"포심","v":141,"u":47.1},{"n":"체인지업","v":122,"u":35.2},{"n":"슬라이더","v":127,"u":17.7}]},{"id":"r0166","name":"박진형","club":"c05","isP":true,"hand":"R","order":391,"role":"RP","cl":false,"arm":"over","velo":140,"stuff":79,"control":76,"stamina":45,"arsenal":[{"n":"포심","v":140,"u":41.0},{"n":"슬라이더","v":128,"u":30.9},{"n":"포크","v":127,"u":28.1}]},{"id":"r0167","name":"윤석원","club":"c05","isP":true,"hand":"L","order":392,"role":"RP","cl":false,"arm":"over","velo":140,"stuff":57,"control":56,"stamina":45,"arsenal":[{"n":"포심","v":140,"u":51.6},{"n":"슬라이더","v":127,"u":36.3},{"n":"체인지업","v":129,"u":12.1}]},{"id":"r0168","name":"정다훈","club":"c05","isP":true,"hand":"R","order":394,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":69,"control":67,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":61.1},{"n":"슬라이더","v":129,"u":38.9}]},{"id":"r0169","name":"조영건","club":"c05","isP":true,"hand":"R","order":395,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":77,"control":75,"stamina":45,"arsenal":[{"n":"포심","v":142,"u":62.8},{"n":"슬라이더","v":130,"u":21.6},{"n":"커브","v":121,"u":15.6}]},{"id":"r0170","name":"김건희","club":"c05","isP":false,"hand":"R","order":397,"pos":"C","contact":58,"power":49},{"id":"r0171","name":"김동헌","club":"c05","isP":false,"hand":"R","order":398,"pos":"C","contact":37,"power":47},{"id":"r0172","name":"김시앙","club":"c05","isP":false,"hand":"R","order":399,"pos":"DH","contact":49,"power":50},{"id":"r0173","name":"김재현","club":"c05","isP":false,"hand":"R","order":400,"pos":"DH","contact":49,"power":50},{"id":"r0174","name":"박성빈","club":"c05","isP":false,"hand":"R","order":401,"pos":"DH","contact":49,"power":50},{"id":"r0175","name":"권혁빈","club":"c05","isP":false,"hand":"R","order":402,"pos":"DH","contact":49,"power":50},{"id":"r0176","name":"김웅빈","club":"c05","isP":false,"hand":"L","order":403,"pos":"3B","contact":53,"power":54},{"id":"r0177","name":"김태진","club":"c05","isP":false,"hand":"L","order":404,"pos":"DH","contact":49,"power":50},{"id":"r0178","name":"데이비슨","club":"c05","isP":false,"hand":"R","order":405,"pos":"1B","contact":67,"power":79},{"id":"r0179","name":"안치홍","club":"c05","isP":false,"hand":"R","order":406,"pos":"DH","contact":53,"power":51},{"id":"r0180","name":"어준서","club":"c05","isP":false,"hand":"L","order":407,"pos":"DH","contact":49,"power":50},{"id":"r0181","name":"여동욱","club":"c05","isP":false,"hand":"R","order":408,"pos":"3B","contact":30,"power":50},{"id":"r0182","name":"염승원","club":"c05","isP":false,"hand":"L","order":409,"pos":"DH","contact":49,"power":50},{"id":"r0183","name":"최재영","club":"c05","isP":false,"hand":"R","order":410,"pos":"DH","contact":49,"power":50},{"id":"r0184","name":"히우라","club":"c05","isP":false,"hand":"R","order":411,"pos":"LF","contact":58,"power":68},{"id":"r0185","name":"박주홍","club":"c05","isP":false,"hand":"L","order":412,"pos":"CF","contact":39,"power":44},{"id":"r0186","name":"박찬혁","club":"c05","isP":false,"hand":"R","order":413,"pos":"RF","contact":46,"power":59},{"id":"r0187","name":"이형종","club":"c05","isP":false,"hand":"R","order":414,"pos":"LF","contact":39,"power":51},{"id":"r0188","name":"임병욱","club":"c05","isP":false,"hand":"L","order":415,"pos":"CF","contact":51,"power":61},{"id":"r0189","name":"추재현","club":"c05","isP":false,"hand":"L","order":416,"pos":"CF","contact":60,"power":47},{"id":"r0190","name":"서건창","club":"c05","isP":false,"hand":"L","order":417,"pos":"2B","contact":69,"power":44},{"id":"r0191","name":"이주형","club":"c05","isP":false,"hand":"L","order":418,"pos":"CF","contact":49,"power":51},{"id":"r0192","name":"임지열","club":"c05","isP":false,"hand":"R","order":419,"pos":"LF","contact":42,"power":46},{"id":"r0193","name":"알칸타라","club":"c05","isP":true,"hand":"R","order":420,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":80,"control":77,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":48.5},{"n":"포크","v":134,"u":34.7},{"n":"슬라이더","v":136,"u":16.8}]},{"id":"r0194","name":"안우진","club":"c05","isP":true,"hand":"R","order":421,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":44.0},{"n":"슬라이더","v":141,"u":29.7},{"n":"커브","v":126,"u":18.0},{"n":"체인지업","v":134,"u":8.3}]},{"id":"r0195","name":"하영민","club":"c05","isP":true,"hand":"R","order":422,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":78,"control":75,"stamina":85,"arsenal":[{"n":"포심","v":144,"u":36.0},{"n":"포크","v":131,"u":30.4},{"n":"스위퍼","v":124,"u":17.1},{"n":"커터","v":134,"u":16.5}]},{"id":"r0196","name":"전준표","club":"c05","isP":true,"hand":"R","order":423,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":78,"control":75,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":72.8},{"n":"슬라이더","v":135,"u":17.1},{"n":"커브","v":122,"u":7.9},{"n":"체인지업","v":134,"u":2.2}]},{"id":"r0197","name":"로젠버그","club":"c05","isP":true,"hand":"L","order":424,"role":"SP","cl":false,"arm":"over","velo":139,"stuff":76,"control":73,"stamina":85,"arsenal":[{"n":"포심","v":139,"u":44.0},{"n":"체인지업","v":122,"u":25.5},{"n":"슬라이더","v":128,"u":22.6},{"n":"커브","v":114,"u":7.9}]},{"id":"r0198","name":"오석주","club":"c05","isP":true,"hand":"R","order":425,"role":"RP","cl":false,"arm":"over","velo":136,"stuff":72,"control":70,"stamina":45,"arsenal":[{"n":"포심","v":136,"u":53.1},{"n":"커브","v":108,"u":30.7},{"n":"포크","v":122,"u":16.2}]},{"id":"r0199","name":"배동현","club":"c05","isP":true,"hand":"R","order":428,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":68,"control":66,"stamina":85,"arsenal":[{"n":"포심","v":142,"u":45.6},{"n":"슬라이더","v":134,"u":22.2},{"n":"체인지업","v":121,"u":19.2},{"n":"커브","v":117,"u":13.0}]},{"id":"r0200","name":"유토","club":"c05","isP":true,"hand":"R","order":429,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":74,"control":71,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":76.3},{"n":"포크","v":136,"u":14.2},{"n":"슬라이더","v":128,"u":9.5}]},{"id":"r0201","name":"원종현","club":"c05","isP":true,"hand":"R","order":431,"role":"RP","cl":false,"arm":"side","velo":145,"stuff":69,"control":67,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":52.6},{"n":"슬라이더","v":135,"u":37.3},{"n":"포크","v":135,"u":10.1}]},{"id":"r0202","name":"정현우","club":"c05","isP":true,"hand":"L","order":432,"role":"RP","cl":false,"arm":"over","velo":143,"stuff":50,"control":50,"stamina":45,"arsenal":[{"n":"포심","v":143,"u":49.6},{"n":"슬라이더","v":125,"u":34.5},{"n":"커브","v":112,"u":15.9}]},{"id":"r0203","name":"이형범","club":"c06","isP":true,"hand":"R","order":340,"role":"RP","cl":false,"arm":"side","velo":142,"stuff":79,"control":76,"stamina":45,"arsenal":[{"n":"투심","v":142,"u":66.6},{"n":"커터","v":137,"u":24.1},{"n":"커브","v":124,"u":9.3}]},{"id":"r0204","name":"이상규","club":"c06","isP":true,"hand":"R","order":341,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":74,"control":71,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":39.5},{"n":"커터","v":136,"u":33.0},{"n":"스위퍼","v":126,"u":27.5}]},{"id":"r0205","name":"화이트","club":"c06","isP":true,"hand":"R","order":342,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":80,"control":77,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":50.6},{"n":"스위퍼","v":129,"u":23.8},{"n":"커터","v":138,"u":14.6},{"n":"커브","v":122,"u":11.0}]},{"id":"r0206","name":"이민우","club":"c06","isP":true,"hand":"R","order":343,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":76,"control":73,"stamina":45,"arsenal":[{"n":"투심","v":142,"u":44.2},{"n":"커터","v":136,"u":32.4},{"n":"커브","v":120,"u":23.4}]},{"id":"r0207","name":"장유호","club":"c06","isP":true,"hand":"R","order":344,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"포심","v":147,"u":57.8},{"n":"슬라이더","v":130,"u":30.2},{"n":"커브","v":116,"u":12.0}]},{"id":"r0208","name":"황준서","club":"c06","isP":true,"hand":"L","order":345,"role":"SP","cl":false,"arm":"over","velo":141,"stuff":72,"control":70,"stamina":85,"arsenal":[{"n":"포심","v":141,"u":41.0},{"n":"포크","v":123,"u":37.0},{"n":"커브","v":108,"u":15.6},{"n":"슬라이더","v":124,"u":6.4}]},{"id":"r0209","name":"김종수","club":"c06","isP":true,"hand":"R","order":346,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":66,"control":65,"stamina":45,"arsenal":[{"n":"포심","v":142,"u":54.8},{"n":"슬라이더","v":133,"u":36.7},{"n":"커브","v":122,"u":8.5}]},{"id":"r0210","name":"김서현","club":"c06","isP":true,"hand":"R","order":347,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":65,"control":64,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":72.5},{"n":"슬라이더","v":129,"u":16.7},{"n":"체인지업","v":134,"u":10.8}]},{"id":"r0211","name":"강재민","club":"c06","isP":true,"hand":"R","order":349,"role":"RP","cl":false,"arm":"side","velo":144,"stuff":77,"control":75,"stamina":45,"arsenal":[{"n":"슬라이더","v":134,"u":45.2},{"n":"투심","v":140,"u":33.1},{"n":"포심","v":144,"u":21.7}]},{"id":"r0212","name":"조동욱","club":"c06","isP":true,"hand":"L","order":350,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":78,"control":75,"stamina":45,"arsenal":[{"n":"슬라이더","v":126,"u":46.6},{"n":"포심","v":144,"u":43.7},{"n":"체인지업","v":130,"u":9.7}]},{"id":"r0213","name":"정우주","club":"c06","isP":true,"hand":"R","order":351,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":59,"control":59,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":82.7},{"n":"슬라이더","v":133,"u":9.5},{"n":"커브","v":123,"u":7.8}]},{"id":"r0214","name":"주현상","club":"c06","isP":true,"hand":"R","order":352,"role":"RP","cl":false,"arm":"over","velo":141,"stuff":70,"control":68,"stamina":45,"arsenal":[{"n":"포심","v":141,"u":47.5},{"n":"체인지업","v":128,"u":27.1},{"n":"슬라이더","v":132,"u":25.4}]},{"id":"r0215","name":"최재훈","club":"c06","isP":false,"hand":"R","order":354,"pos":"DH","contact":60,"power":50},{"id":"r0216","name":"장규현","club":"c06","isP":false,"hand":"L","order":355,"pos":"DH","contact":60,"power":50},{"id":"r0217","name":"허인서","club":"c06","isP":false,"hand":"R","order":356,"pos":"C","contact":62,"power":66},{"id":"r0218","name":"이도윤","club":"c06","isP":false,"hand":"L","order":357,"pos":"DH","contact":60,"power":50},{"id":"r0219","name":"심우준","club":"c06","isP":false,"hand":"R","order":358,"pos":"SS","contact":58,"power":48,"speed":69},{"id":"r0220","name":"노시환","club":"c06","isP":false,"hand":"R","order":359,"pos":"3B","contact":62,"power":79},{"id":"r0221","name":"정은원","club":"c06","isP":false,"hand":"L","order":360,"pos":"DH","contact":60,"power":50},{"id":"r0222","name":"강백호","club":"c06","isP":false,"hand":"L","order":361,"pos":"DH","contact":62,"power":86},{"id":"r0223","name":"박정현","club":"c06","isP":false,"hand":"R","order":362,"pos":"SS","contact":46,"power":62},{"id":"r0224","name":"황영묵","club":"c06","isP":false,"hand":"L","order":363,"pos":"DH","contact":60,"power":50},{"id":"r0225","name":"권광민","club":"c06","isP":false,"hand":"L","order":364,"pos":"DH","contact":60,"power":50},{"id":"r0226","name":"김태연","club":"c06","isP":false,"hand":"R","order":365,"pos":"1B","contact":58,"power":56},{"id":"r0227","name":"페라자","club":"c06","isP":false,"hand":"S","order":366,"pos":"RF","contact":65,"power":66},{"id":"r0228","name":"유로결","club":"c06","isP":false,"hand":"R","order":367,"pos":"DH","contact":60,"power":50},{"id":"r0229","name":"이원석","club":"c06","isP":false,"hand":"R","order":368,"pos":"DH","contact":60,"power":50},{"id":"r0230","name":"최인호","club":"c06","isP":false,"hand":"L","order":369,"pos":"CF","contact":74,"power":49},{"id":"r0231","name":"문현빈","club":"c06","isP":false,"hand":"L","order":370,"pos":"LF","contact":67,"power":58},{"id":"r0232","name":"유민","club":"c06","isP":false,"hand":"R","order":371,"pos":"RF","contact":58,"power":53},{"id":"r0233","name":"이진영","club":"c06","isP":false,"hand":"R","order":372,"pos":"CF","contact":51,"power":46},{"id":"r0234","name":"오재원","club":"c06","isP":false,"hand":"L","order":373,"pos":"CF","contact":58,"power":38},{"id":"r0235","name":"채은성","club":"c06","isP":false,"hand":"R","order":374,"pos":"1B","contact":65,"power":58},{"id":"r0236","name":"한지윤","club":"c06","isP":false,"hand":"R","order":375,"pos":"LF","contact":53,"power":61},{"id":"r0237","name":"류현진","club":"c06","isP":true,"hand":"L","order":376,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":80,"control":77,"stamina":85,"arsenal":[{"n":"포심","v":142,"u":45.7},{"n":"체인지업","v":127,"u":25.3},{"n":"커터","v":134,"u":17.5},{"n":"커브","v":110,"u":11.5}]},{"id":"r0238","name":"왕옌청","club":"c06","isP":true,"hand":"L","order":377,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":80,"control":77,"stamina":85,"arsenal":[{"n":"포심","v":144,"u":47.9},{"n":"투심","v":144,"u":22.3},{"n":"슬라이더","v":124,"u":18.0},{"n":"스위퍼","v":123,"u":11.8}]},{"id":"r0239","name":"에르난데스","club":"c06","isP":true,"hand":"R","order":378,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":75,"control":73,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":53.7},{"n":"슬라이더","v":134,"u":35.5},{"n":"체인지업","v":135,"u":10.1},{"n":"투심","v":147,"u":0.7}]},{"id":"r0240","name":"박준영","club":"c06","isP":true,"hand":"R","order":379,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":62,"control":61,"stamina":85,"arsenal":[{"n":"포심","v":144,"u":49.9},{"n":"포크","v":133,"u":32.1},{"n":"슬라이더","v":132,"u":13.2},{"n":"커브","v":120,"u":4.8}]},{"id":"r0241","name":"박상원","club":"c06","isP":true,"hand":"R","order":380,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":76,"control":73,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":48.2},{"n":"포크","v":134,"u":35.0},{"n":"슬라이더","v":136,"u":16.8}]},{"id":"r0242","name":"쿠싱","club":"c06","isP":true,"hand":"R","order":381,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":76,"control":73,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":48.2},{"n":"스위퍼","v":134,"u":44.9},{"n":"투심","v":147,"u":3.9},{"n":"체인지업","v":141,"u":3.0}]},{"id":"r0243","name":"문동주","club":"c06","isP":true,"hand":"R","order":382,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":74,"control":71,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":62.8},{"n":"포크","v":134,"u":21.2},{"n":"슬라이더","v":135,"u":16.0}]},{"id":"r0244","name":"윤산흠","club":"c06","isP":true,"hand":"R","order":384,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":71,"control":69,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":44.7},{"n":"커브","v":125,"u":28.4},{"n":"슬라이더","v":135,"u":26.9}]},{"id":"r0245","name":"현도훈","club":"c07","isP":true,"hand":"R","order":254,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":76,"control":74,"stamina":45,"arsenal":[{"n":"포심","v":142,"u":42.1},{"n":"커터","v":134,"u":37.6},{"n":"슬라이더","v":126,"u":20.3}]},{"id":"r0246","name":"박세웅","club":"c07","isP":true,"hand":"R","order":255,"role":"SP","cl":false,"arm":"over","velo":145,"stuff":76,"control":74,"stamina":85,"arsenal":[{"n":"포심","v":145,"u":38.8},{"n":"슬라이더","v":135,"u":25.0},{"n":"스위퍼","v":126,"u":18.8},{"n":"포크","v":132,"u":17.4}]},{"id":"r0247","name":"구승민","club":"c07","isP":true,"hand":"R","order":256,"role":"RP","cl":false,"arm":"over","velo":143,"stuff":62,"control":62,"stamina":50,"arsenal":[{"n":"포크","v":131,"u":48.0},{"n":"포심","v":143,"u":37.0},{"n":"슬라이더","v":128,"u":15.0}]},{"id":"r0248","name":"김원중","club":"c07","isP":true,"hand":"R","order":257,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":75,"control":73,"stamina":45,"arsenal":[{"n":"포크","v":134,"u":43.6},{"n":"포심","v":146,"u":42.9},{"n":"슬라이더","v":137,"u":11.9},{"n":"커브","v":117,"u":1.6}]},{"id":"r0249","name":"박정민","club":"c07","isP":true,"hand":"R","order":258,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":42.0},{"n":"체인지업","v":125,"u":34.8},{"n":"슬라이더","v":134,"u":23.2}]},{"id":"r0250","name":"이이무라","club":"c07","isP":true,"hand":"R","order":259,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":69,"control":67,"stamina":45,"arsenal":[{"n":"슬라이더","v":136,"u":43.8},{"n":"포심","v":149,"u":29.0},{"n":"포크","v":140,"u":27.2}]},{"id":"r0251","name":"이영재","club":"c07","isP":true,"hand":"L","order":260,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":62,"control":62,"stamina":50,"arsenal":[{"n":"포심","v":144,"u":90.9},{"n":"슬라이더","v":134,"u":9.1}]},{"id":"r0252","name":"김기준","club":"c07","isP":true,"hand":"R","order":262,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":62,"control":62,"stamina":50,"arsenal":[{"n":"슬라이더","v":134,"u":50.0},{"n":"포심","v":142,"u":34.6},{"n":"커브","v":122,"u":15.4}]},{"id":"r0253","name":"이준서","club":"c07","isP":true,"hand":"R","order":263,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":62,"control":62,"stamina":50,"arsenal":[{"n":"포심","v":144,"u":57.1},{"n":"커브","v":127,"u":42.9}]},{"id":"r0254","name":"최준용","club":"c07","isP":true,"hand":"R","order":264,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":63.4},{"n":"체인지업","v":135,"u":20.0},{"n":"슬라이더","v":137,"u":16.6}]},{"id":"r0255","name":"박준우","club":"c07","isP":true,"hand":"R","order":265,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":74,"control":72,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":57.6},{"n":"슬라이더","v":131,"u":31.7},{"n":"포크","v":131,"u":10.7}]},{"id":"r0256","name":"송재영","club":"c07","isP":true,"hand":"L","order":266,"role":"RP","cl":false,"arm":"over","velo":140,"stuff":62,"control":62,"stamina":50,"arsenal":[{"n":"슬라이더","v":125,"u":54.5},{"n":"포크","v":126,"u":27.3},{"n":"포심","v":140,"u":18.2}]},{"id":"r0257","name":"유강남","club":"c07","isP":false,"hand":"R","order":267,"pos":"DH","contact":60,"power":50},{"id":"r0258","name":"손성빈","club":"c07","isP":false,"hand":"R","order":268,"pos":"C","contact":58,"power":49},{"id":"r0259","name":"박건우","club":"c07","isP":false,"hand":"R","order":269,"pos":"DH","contact":60,"power":50},{"id":"r0260","name":"전민재","club":"c07","isP":false,"hand":"R","order":270,"pos":"SS","contact":60,"power":49,"speed":63},{"id":"r0261","name":"고승민","club":"c07","isP":false,"hand":"L","order":271,"pos":"2B","contact":65,"power":64},{"id":"r0262","name":"한동희","club":"c07","isP":false,"hand":"R","order":272,"pos":"3B","contact":69,"power":79},{"id":"r0263","name":"김세민","club":"c07","isP":false,"hand":"R","order":273,"pos":"DH","contact":60,"power":50},{"id":"r0264","name":"나승엽","club":"c07","isP":false,"hand":"L","order":274,"pos":"1B","contact":65,"power":51},{"id":"r0265","name":"노진혁","club":"c07","isP":false,"hand":"L","order":275,"pos":"DH","contact":60,"power":50},{"id":"r0266","name":"박승욱","club":"c07","isP":false,"hand":"L","order":276,"pos":"DH","contact":60,"power":50},{"id":"r0267","name":"한태양","club":"c07","isP":false,"hand":"R","order":277,"pos":"2B","contact":49,"power":41},{"id":"r0268","name":"박찬형","club":"c07","isP":false,"hand":"L","order":278,"pos":"DH","contact":60,"power":50},{"id":"r0269","name":"황성빈","club":"c07","isP":false,"hand":"L","order":279,"pos":"CF","contact":65,"power":37},{"id":"r0270","name":"조세진","club":"c07","isP":false,"hand":"R","order":280,"pos":"DH","contact":60,"power":50},{"id":"r0271","name":"레이예스","club":"c07","isP":false,"hand":"S","order":281,"pos":"LF","contact":88,"power":61},{"id":"r0272","name":"김동혁","club":"c07","isP":false,"hand":"L","order":282,"pos":"DH","contact":60,"power":50},{"id":"r0273","name":"장두성","club":"c07","isP":false,"hand":"L","order":283,"pos":"CF","contact":62,"power":37},{"id":"r0274","name":"전준우","club":"c07","isP":false,"hand":"R","order":284,"pos":"DH","contact":60,"power":50},{"id":"r0275","name":"윤동희","club":"c07","isP":false,"hand":"R","order":285,"pos":"RF","contact":46,"power":49},{"id":"r0276","name":"로드리게스","club":"c07","isP":true,"hand":"R","order":286,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":78,"control":75,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":44.0},{"n":"스위퍼","v":132,"u":23.8},{"n":"커터","v":141,"u":21.1},{"n":"커브","v":129,"u":11.1}]},{"id":"r0277","name":"나균안","club":"c07","isP":true,"hand":"R","order":287,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":78,"control":76,"stamina":85,"arsenal":[{"n":"포심","v":143,"u":37.4},{"n":"포크","v":131,"u":30.9},{"n":"커터","v":138,"u":17.9},{"n":"슬라이더","v":127,"u":13.8}]},{"id":"r0278","name":"김진욱","club":"c07","isP":true,"hand":"L","order":288,"role":"SP","cl":false,"arm":"over","velo":145,"stuff":79,"control":76,"stamina":85,"arsenal":[{"n":"포심","v":145,"u":50.8},{"n":"슬라이더","v":133,"u":28.8},{"n":"커브","v":125,"u":12.7},{"n":"체인지업","v":131,"u":7.7}]},{"id":"r0279","name":"비슬리","club":"c07","isP":true,"hand":"R","order":289,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":75,"control":72,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":36.5},{"n":"스위퍼","v":132,"u":34.0},{"n":"커터","v":142,"u":19.2},{"n":"포크","v":138,"u":10.3}]},{"id":"r0280","name":"이진하","club":"c07","isP":true,"hand":"R","order":290,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":49.2},{"n":"슬라이더","v":130,"u":37.1},{"n":"포크","v":133,"u":13.7}]},{"id":"r0281","name":"이민석","club":"c07","isP":true,"hand":"R","order":291,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":69,"control":67,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":44.1},{"n":"슬라이더","v":136,"u":41.8},{"n":"커브","v":124,"u":8.4},{"n":"포크","v":136,"u":5.7}]},{"id":"r0282","name":"김강현","club":"c07","isP":true,"hand":"R","order":292,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":77,"control":75,"stamina":45,"arsenal":[{"n":"슬라이더","v":126,"u":51.2},{"n":"포심","v":142,"u":47.7},{"n":"체인지업","v":128,"u":1.1}]},{"id":"r0283","name":"정철원","club":"c07","isP":true,"hand":"R","order":293,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":66,"control":64,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":52.9},{"n":"슬라이더","v":129,"u":40.3},{"n":"포크","v":129,"u":6.8}]},{"id":"r0284","name":"이건욱","club":"c08","isP":true,"hand":"R","order":206,"role":"RP","cl":false,"arm":"over","velo":143,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":143,"u":58.7},{"n":"포크","v":133,"u":20.9},{"n":"슬라이더","v":131,"u":20.4}]},{"id":"r0285","name":"조병현","club":"c08","isP":true,"hand":"R","order":207,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":88,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":74.6},{"n":"포크","v":129,"u":21.1},{"n":"커브","v":122,"u":4.3}]},{"id":"r0286","name":"전영준","club":"c08","isP":true,"hand":"R","order":208,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":72,"control":70,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":75.8},{"n":"포크","v":129,"u":14.2},{"n":"슬라이더","v":132,"u":10.0}]},{"id":"r0287","name":"최민준","club":"c08","isP":true,"hand":"R","order":209,"role":"SP","cl":false,"arm":"over","velo":140,"stuff":75,"control":73,"stamina":85,"arsenal":[{"n":"포심","v":140,"u":42.7},{"n":"커브","v":120,"u":24.7},{"n":"투심","v":138,"u":17.0},{"n":"커터","v":135,"u":15.6}]},{"id":"r0288","name":"아빌라","club":"c08","isP":true,"hand":"R","order":210,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":92,"control":88,"stamina":85,"arsenal":[{"n":"투심","v":151,"u":37.6},{"n":"커터","v":145,"u":24.7},{"n":"포심","v":152,"u":21.2},{"n":"체인지업","v":137,"u":16.5}]},{"id":"r0289","name":"한두솔","club":"c08","isP":true,"hand":"L","order":211,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":72,"control":70,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":49.5},{"n":"슬라이더","v":131,"u":41.8},{"n":"커브","v":109,"u":8.7}]},{"id":"r0290","name":"김민준","club":"c08","isP":true,"hand":"R","order":212,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":142,"u":50.5},{"n":"포크","v":129,"u":28.6},{"n":"슬라이더","v":129,"u":14.2},{"n":"커브","v":118,"u":6.7}]},{"id":"r0291","name":"문승원","club":"c08","isP":true,"hand":"R","order":213,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":82,"control":79,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":57.2},{"n":"슬라이더","v":133,"u":24.3},{"n":"투심","v":141,"u":18.5}]},{"id":"r0292","name":"박시후","club":"c08","isP":true,"hand":"L","order":214,"role":"RP","cl":false,"arm":"over","velo":141,"stuff":69,"control":67,"stamina":45,"arsenal":[{"n":"슬라이더","v":129,"u":48.8},{"n":"투심","v":141,"u":47.1},{"n":"커브","v":120,"u":4.1}]},{"id":"r0293","name":"김도현","club":"c08","isP":true,"hand":"R","order":215,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":62,"control":62,"stamina":50,"arsenal":[{"n":"포심","v":148,"u":79.6},{"n":"슬라이더","v":132,"u":17.7},{"n":"포크","v":137,"u":2.7}]},{"id":"r0294","name":"이로운","club":"c08","isP":true,"hand":"R","order":218,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":71,"control":70,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":49.1},{"n":"체인지업","v":125,"u":21.4},{"n":"슬라이더","v":135,"u":14.8},{"n":"커브","v":124,"u":14.7}]},{"id":"r0295","name":"조형우","club":"c08","isP":false,"hand":"R","order":219,"pos":"C","contact":58,"power":51},{"id":"r0296","name":"신범수","club":"c08","isP":false,"hand":"L","order":220,"pos":"DH","contact":55,"power":50},{"id":"r0297","name":"이지영","club":"c08","isP":false,"hand":"R","order":221,"pos":"C","contact":58,"power":42},{"id":"r0298","name":"박성한","club":"c08","isP":false,"hand":"L","order":222,"pos":"SS","contact":76,"power":44},{"id":"r0299","name":"김민준","club":"c08","isP":false,"hand":"R","order":223,"pos":"DH","contact":55,"power":50},{"id":"r0300","name":"안상현","club":"c08","isP":false,"hand":"R","order":224,"pos":"3B","contact":44,"power":44},{"id":"r0301","name":"고명준","club":"c08","isP":false,"hand":"R","order":225,"pos":"3B","contact":58,"power":71},{"id":"r0302","name":"김요셉","club":"c08","isP":false,"hand":"L","order":226,"pos":"DH","contact":55,"power":50},{"id":"r0303","name":"전의산","club":"c08","isP":false,"hand":"L","order":227,"pos":"1B","contact":51,"power":64},{"id":"r0304","name":"문상준","club":"c08","isP":false,"hand":"R","order":228,"pos":"DH","contact":55,"power":50},{"id":"r0305","name":"안재연","club":"c08","isP":false,"hand":"L","order":229,"pos":"DH","contact":55,"power":50},{"id":"r0306","name":"홍대인","club":"c08","isP":false,"hand":"L","order":230,"pos":"3B","contact":49,"power":38},{"id":"r0307","name":"채현우","club":"c08","isP":false,"hand":"R","order":231,"pos":"RF","contact":42,"power":41},{"id":"r0308","name":"에레디아","club":"c08","isP":false,"hand":"R","order":232,"pos":"LF","contact":62,"power":66},{"id":"r0309","name":"김재환","club":"c08","isP":false,"hand":"L","order":233,"pos":"DH","contact":42,"power":72},{"id":"r0310","name":"한유섬","club":"c08","isP":false,"hand":"L","order":234,"pos":"DH","contact":55,"power":50},{"id":"r0311","name":"오태곤","club":"c08","isP":false,"hand":"R","order":235,"pos":"1B","contact":53,"power":53},{"id":"r0312","name":"김정민","club":"c08","isP":false,"hand":"L","order":236,"pos":"DH","contact":55,"power":50},{"id":"r0313","name":"최지훈","club":"c08","isP":false,"hand":"L","order":237,"pos":"CF","contact":51,"power":54},{"id":"r0314","name":"임근우","club":"c08","isP":false,"hand":"R","order":238,"pos":"RF","contact":49,"power":44},{"id":"r0315","name":"정준재","club":"c08","isP":false,"hand":"L","order":239,"pos":"2B","contact":60,"power":38,"speed":66},{"id":"r0316","name":"최정","club":"c08","isP":false,"hand":"R","order":240,"pos":"3B","contact":69,"power":85},{"id":"r0317","name":"김성욱","club":"c08","isP":false,"hand":"R","order":241,"pos":"RF","contact":55,"power":49},{"id":"r0318","name":"마드리스","club":"c08","isP":false,"hand":"L","order":242,"pos":"LF","contact":39,"power":64},{"id":"r0319","name":"김민","club":"c08","isP":true,"hand":"R","order":243,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"투심","v":144,"u":62.6},{"n":"슬라이더","v":130,"u":30.1},{"n":"체인지업","v":134,"u":7.3}]},{"id":"r0320","name":"화이트","club":"c08","isP":true,"hand":"R","order":244,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":79,"control":76,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":59.4},{"n":"커브","v":127,"u":27.3},{"n":"커터","v":142,"u":13.3}]},{"id":"r0321","name":"베니지아노","club":"c08","isP":true,"hand":"L","order":245,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":69,"control":67,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":42.0},{"n":"스위퍼","v":129,"u":24.3},{"n":"투심","v":146,"u":18.7},{"n":"슬라이더","v":135,"u":15.0}]},{"id":"r0322","name":"김건우","club":"c08","isP":true,"hand":"L","order":246,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":68,"control":66,"stamina":85,"arsenal":[{"n":"포심","v":143,"u":52.7},{"n":"슬라이더","v":134,"u":18.8},{"n":"체인지업","v":129,"u":16.9},{"n":"커브","v":116,"u":11.6}]},{"id":"r0323","name":"서진용","club":"c08","isP":true,"hand":"R","order":247,"role":"RP","cl":false,"arm":"over","velo":140,"stuff":76,"control":73,"stamina":45,"arsenal":[{"n":"포크","v":127,"u":54.8},{"n":"포심","v":140,"u":41.5},{"n":"슬라이더","v":129,"u":3.7}]},{"id":"r0324","name":"노경은","club":"c08","isP":true,"hand":"R","order":248,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":76,"control":74,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":35.4},{"n":"포크","v":135,"u":25.4},{"n":"슬라이더","v":136,"u":20.5},{"n":"투심","v":144,"u":10.6},{"n":"커브","v":114,"u":8.1}]},{"id":"r0325","name":"해치","club":"c08","isP":true,"hand":"R","order":249,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":69,"control":68,"stamina":85,"arsenal":[{"n":"커터","v":141,"u":31.6},{"n":"슬라이더","v":134,"u":24.2},{"n":"포심","v":148,"u":22.1},{"n":"스위퍼","v":129,"u":22.1}]},{"id":"r0326","name":"타케다","club":"c08","isP":true,"hand":"R","order":251,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":62,"control":61,"stamina":85,"arsenal":[{"n":"포심","v":142,"u":50.4},{"n":"커브","v":113,"u":20.9},{"n":"투심","v":142,"u":15.8},{"n":"슬라이더","v":129,"u":12.9}]},{"id":"r0327","name":"최용준","club":"c08","isP":true,"hand":"R","order":253,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":58,"control":57,"stamina":45,"arsenal":[{"n":"포심","v":142,"u":61.3},{"n":"체인지업","v":130,"u":31.6},{"n":"슬라이더","v":132,"u":7.1}]},{"id":"r0328","name":"토다","club":"c09","isP":true,"hand":"R","order":294,"role":"SP","cl":false,"arm":"over","velo":145,"stuff":74,"control":72,"stamina":85,"arsenal":[{"n":"포심","v":145,"u":41.3},{"n":"커터","v":137,"u":21.7},{"n":"포크","v":131,"u":20.6},{"n":"슬라이더","v":127,"u":16.4}]},{"id":"r0329","name":"임정호","club":"c09","isP":true,"hand":"L","order":296,"role":"RP","cl":false,"arm":"side","velo":136,"stuff":62,"control":62,"stamina":50,"arsenal":[{"n":"슬라이더","v":128,"u":36.3},{"n":"투심","v":136,"u":32.2},{"n":"스위퍼","v":120,"u":31.5}]},{"id":"r0330","name":"이준혁","club":"c09","isP":true,"hand":"R","order":297,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"투심","v":145,"u":55.1},{"n":"스위퍼","v":129,"u":25.7},{"n":"슬라이더","v":134,"u":19.2}]},{"id":"r0331","name":"신영우","club":"c09","isP":true,"hand":"R","order":298,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"슬라이더","v":137,"u":47.3},{"n":"포심","v":150,"u":36.3},{"n":"커터","v":135,"u":16.4}]},{"id":"r0332","name":"송명기","club":"c09","isP":true,"hand":"R","order":299,"role":"RP","cl":false,"arm":"over","velo":143,"stuff":66,"control":64,"stamina":45,"arsenal":[{"n":"포심","v":143,"u":50.0},{"n":"스위퍼","v":122,"u":36.4},{"n":"포크","v":132,"u":13.6}]},{"id":"r0333","name":"손주환","club":"c09","isP":true,"hand":"R","order":300,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":62,"control":61,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":50.4},{"n":"슬라이더","v":134,"u":40.4},{"n":"포크","v":135,"u":9.2}]},{"id":"r0334","name":"이용준","club":"c09","isP":true,"hand":"R","order":301,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":80,"control":78,"stamina":45,"arsenal":[{"n":"포심","v":142,"u":47.3},{"n":"슬라이더","v":124,"u":30.9},{"n":"포크","v":126,"u":21.8}]},{"id":"r0335","name":"전사민","club":"c09","isP":true,"hand":"R","order":303,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":72,"control":70,"stamina":45,"arsenal":[{"n":"투심","v":146,"u":66.7},{"n":"스위퍼","v":127,"u":18.8},{"n":"포크","v":134,"u":14.5}]},{"id":"r0336","name":"구창모","club":"c09","isP":true,"hand":"L","order":304,"role":"SP","cl":false,"arm":"over","velo":141,"stuff":79,"control":77,"stamina":85,"arsenal":[{"n":"포심","v":141,"u":49.0},{"n":"슬라이더","v":130,"u":29.5},{"n":"포크","v":130,"u":19.0},{"n":"커브","v":116,"u":2.5}]},{"id":"r0337","name":"배재환","club":"c09","isP":true,"hand":"R","order":305,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":75,"control":73,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":45.8},{"n":"슬라이더","v":133,"u":28.7},{"n":"포크","v":140,"u":25.5}]},{"id":"r0338","name":"안중열","club":"c09","isP":false,"hand":"R","order":307,"pos":"C","contact":58,"power":45},{"id":"r0339","name":"김형준","club":"c09","isP":false,"hand":"R","order":308,"pos":"C","contact":53,"power":62},{"id":"r0340","name":"박민우","club":"c09","isP":false,"hand":"L","order":309,"pos":"2B","contact":74,"power":47,"speed":84},{"id":"r0341","name":"오태양","club":"c09","isP":false,"hand":"R","order":310,"pos":"CF","contact":72,"power":41},{"id":"r0342","name":"김주원","club":"c09","isP":false,"hand":"S","order":311,"pos":"SS","contact":62,"power":63,"speed":72},{"id":"r0343","name":"신재인","club":"c09","isP":false,"hand":"R","order":312,"pos":"DH","contact":58,"power":50},{"id":"r0344","name":"홍종표","club":"c09","isP":false,"hand":"L","order":313,"pos":"DH","contact":58,"power":50},{"id":"r0345","name":"김한별","club":"c09","isP":false,"hand":"R","order":314,"pos":"3B","contact":42,"power":37},{"id":"r0346","name":"최정원","club":"c09","isP":false,"hand":"L","order":315,"pos":"CF","contact":55,"power":37,"speed":70},{"id":"r0347","name":"도태훈","club":"c09","isP":false,"hand":"L","order":316,"pos":"3B","contact":30,"power":38},{"id":"r0348","name":"한재환","club":"c09","isP":false,"hand":"R","order":317,"pos":"DH","contact":58,"power":50},{"id":"r0349","name":"김휘집","club":"c09","isP":false,"hand":"R","order":318,"pos":"3B","contact":60,"power":65},{"id":"r0350","name":"블레인","club":"c09","isP":false,"hand":"R","order":319,"pos":"DH","contact":58,"power":50},{"id":"r0351","name":"천재환","club":"c09","isP":false,"hand":"R","order":320,"pos":"CF","contact":67,"power":51},{"id":"r0352","name":"한석현","club":"c09","isP":false,"hand":"L","order":321,"pos":"RF","contact":58,"power":45},{"id":"r0353","name":"권희동","club":"c09","isP":false,"hand":"R","order":322,"pos":"LF","contact":46,"power":47},{"id":"r0354","name":"박건우","club":"c09","isP":false,"hand":"R","order":323,"pos":"DH","contact":69,"power":66},{"id":"r0355","name":"고준휘","club":"c09","isP":false,"hand":"L","order":324,"pos":"LF","contact":44,"power":48},{"id":"r0356","name":"박시원","club":"c09","isP":false,"hand":"L","order":325,"pos":"DH","contact":58,"power":50},{"id":"r0357","name":"이우성","club":"c09","isP":false,"hand":"R","order":326,"pos":"LF","contact":67,"power":48},{"id":"r0358","name":"라일리","club":"c09","isP":true,"hand":"R","order":327,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":86,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":38.6},{"n":"포크","v":133,"u":21.9},{"n":"슬라이더","v":136,"u":20.9},{"n":"커브","v":131,"u":18.6}]},{"id":"r0359","name":"테일러","club":"c09","isP":true,"hand":"R","order":328,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":76,"control":73,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":32.1},{"n":"스위퍼","v":133,"u":28.2},{"n":"투심","v":146,"u":20.4},{"n":"체인지업","v":135,"u":19.3}]},{"id":"r0360","name":"신민혁","club":"c09","isP":true,"hand":"R","order":330,"role":"SP","cl":false,"arm":"over","velo":135,"stuff":76,"control":73,"stamina":85,"arsenal":[{"n":"커터","v":130,"u":39.5},{"n":"체인지업","v":119,"u":31.9},{"n":"포심","v":135,"u":20.2},{"n":"포크","v":122,"u":8.4}]},{"id":"r0361","name":"김영규","club":"c09","isP":true,"hand":"L","order":332,"role":"RP","cl":false,"arm":"over","velo":143,"stuff":80,"control":77,"stamina":45,"arsenal":[{"n":"포심","v":143,"u":53.9},{"n":"슬라이더","v":132,"u":31.2},{"n":"포크","v":132,"u":14.9}]},{"id":"r0362","name":"김태경","club":"c09","isP":true,"hand":"R","order":333,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":71,"control":69,"stamina":85,"arsenal":[{"n":"포심","v":142,"u":39.2},{"n":"슬라이더","v":131,"u":31.8},{"n":"포크","v":128,"u":16.6},{"n":"커브","v":114,"u":12.4}]},{"id":"r0363","name":"김태훈","club":"c09","isP":true,"hand":"R","order":334,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":77,"control":75,"stamina":45,"arsenal":[{"n":"포심","v":147,"u":77.1},{"n":"슬라이더","v":131,"u":17.9},{"n":"포크","v":134,"u":5.0}]},{"id":"r0364","name":"임지민","club":"c09","isP":true,"hand":"R","order":335,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":73,"control":70,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":63.5},{"n":"슬라이더","v":133,"u":22.4},{"n":"포크","v":134,"u":14.1}]},{"id":"r0365","name":"원종해","club":"c09","isP":true,"hand":"R","order":336,"role":"RP","cl":false,"arm":"over","velo":140,"stuff":69,"control":67,"stamina":45,"arsenal":[{"n":"투심","v":140,"u":59.0},{"n":"체인지업","v":123,"u":36.6},{"n":"커브","v":118,"u":4.4}]},{"id":"r0366","name":"김진호","club":"c09","isP":true,"hand":"R","order":337,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":69,"control":67,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":59.7},{"n":"체인지업","v":127,"u":35.1},{"n":"슬라이더","v":126,"u":5.2}]},{"id":"r0367","name":"류진욱","club":"c09","isP":true,"hand":"R","order":338,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":56,"control":56,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":60.5},{"n":"포크","v":136,"u":32.0},{"n":"커터","v":139,"u":7.5}]},{"id":"r0368","name":"고영표","club":"c10","isP":true,"hand":"R","order":41,"role":"SP","cl":false,"arm":"side","velo":133,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"YP체인지업","v":118,"u":47.5},{"n":"투심","v":133,"u":32.4},{"n":"커브","v":116,"u":11.0},{"n":"포심","v":133,"u":9.1}]},{"id":"r0369","name":"스기모토","club":"c10","isP":true,"hand":"R","order":42,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":70,"control":68,"stamina":45,"arsenal":[{"n":"포심","v":147,"u":44.4},{"n":"커터","v":140,"u":35.1},{"n":"슬라이더","v":133,"u":20.5}]},{"id":"r0370","name":"우규민","club":"c10","isP":true,"hand":"R","order":43,"role":"RP","cl":false,"arm":"side","velo":136,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"포심","v":136,"u":43.1},{"n":"커브","v":116,"u":32.5},{"n":"포크","v":124,"u":24.4}]},{"id":"r0371","name":"배제성","club":"c10","isP":true,"hand":"R","order":44,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":144,"u":49.5},{"n":"슬라이더","v":132,"u":39.4},{"n":"포크","v":134,"u":6.3},{"n":"커브","v":120,"u":4.8}]},{"id":"r0372","name":"김민수","club":"c10","isP":true,"hand":"R","order":45,"role":"RP","cl":false,"arm":"over","velo":141,"stuff":71,"control":69,"stamina":45,"arsenal":[{"n":"포심","v":141,"u":42.2},{"n":"슬라이더","v":127,"u":42.1},{"n":"체인지업","v":126,"u":15.7}]},{"id":"r0373","name":"소형준","club":"c10","isP":true,"hand":"R","order":46,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"투심","v":144,"u":51.1},{"n":"커터","v":139,"u":22.5},{"n":"체인지업","v":130,"u":21.2},{"n":"커브","v":124,"u":5.2}]},{"id":"r0374","name":"이상동","club":"c10","isP":true,"hand":"R","order":47,"role":"RP","cl":false,"arm":"over","velo":141,"stuff":63,"control":62,"stamina":45,"arsenal":[{"n":"포심","v":141,"u":47.9},{"n":"슬라이더","v":132,"u":38.6},{"n":"포크","v":128,"u":13.5}]},{"id":"r0375","name":"주권","club":"c10","isP":true,"hand":"R","order":48,"role":"RP","cl":false,"arm":"over","velo":138,"stuff":78,"control":76,"stamina":45,"arsenal":[{"n":"투심","v":138,"u":56.1},{"n":"체인지업","v":124,"u":35.2},{"n":"포크","v":132,"u":8.7}]},{"id":"r0376","name":"오원석","club":"c10","isP":true,"hand":"L","order":49,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":72,"control":70,"stamina":85,"arsenal":[{"n":"포심","v":142,"u":53.8},{"n":"체인지업","v":130,"u":30.8},{"n":"커브","v":116,"u":11.4},{"n":"슬라이더","v":128,"u":4.0}]},{"id":"r0377","name":"박영현","club":"c10","isP":true,"hand":"R","order":50,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":147,"u":62.7},{"n":"슬라이더","v":134,"u":21.3},{"n":"체인지업","v":130,"u":16.0}]},{"id":"r0378","name":"김정운","club":"c10","isP":true,"hand":"R","order":51,"role":"RP","cl":false,"arm":"over","velo":139,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":139,"u":47.6},{"n":"체인지업","v":128,"u":33.8},{"n":"슬라이더","v":126,"u":18.6}]},{"id":"r0379","name":"박지훈","club":"c10","isP":true,"hand":"R","order":52,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":62,"control":62,"stamina":50,"arsenal":[{"n":"슬라이더","v":129,"u":48.7},{"n":"포심","v":144,"u":43.2},{"n":"체인지업","v":135,"u":8.1}]},{"id":"r0380","name":"장성우","club":"c10","isP":false,"hand":"R","order":53,"pos":"DH","contact":39,"power":65},{"id":"r0381","name":"조대현","club":"c10","isP":false,"hand":"R","order":54,"pos":"C","contact":67,"power":43},{"id":"r0382","name":"한승택","club":"c10","isP":false,"hand":"R","order":55,"pos":"C","contact":49,"power":42},{"id":"r0383","name":"강현우","club":"c10","isP":false,"hand":"R","order":56,"pos":"DH","contact":65,"power":50},{"id":"r0384","name":"허경민","club":"c10","isP":false,"hand":"R","order":57,"pos":"3B","contact":78,"power":44},{"id":"r0385","name":"문상철","club":"c10","isP":false,"hand":"R","order":58,"pos":"DH","contact":65,"power":50},{"id":"r0386","name":"힐리어드","club":"c10","isP":false,"hand":"L","order":59,"pos":"LF","contact":69,"power":96},{"id":"r0387","name":"오윤석","club":"c10","isP":false,"hand":"R","order":60,"pos":"DH","contact":65,"power":50},{"id":"r0388","name":"권동진","club":"c10","isP":false,"hand":"L","order":61,"pos":"SS","contact":58,"power":42},{"id":"r0389","name":"장준원","club":"c10","isP":false,"hand":"R","order":62,"pos":"SS","contact":39,"power":50},{"id":"r0390","name":"손민석","club":"c10","isP":false,"hand":"L","order":63,"pos":"DH","contact":65,"power":50},{"id":"r0391","name":"이강민","club":"c10","isP":false,"hand":"R","order":64,"pos":"DH","contact":65,"power":50},{"id":"r0392","name":"김상수","club":"c10","isP":false,"hand":"R","order":65,"pos":"2B","contact":62,"power":38},{"id":"r0393","name":"류현인","club":"c10","isP":false,"hand":"L","order":66,"pos":"2B","contact":81,"power":41},{"id":"r0394","name":"김현수","club":"c10","isP":false,"hand":"L","order":67,"pos":"1B","contact":65,"power":55},{"id":"r0395","name":"안현민","club":"c10","isP":false,"hand":"R","order":68,"pos":"RF","contact":67,"power":64},{"id":"r0396","name":"배정대","club":"c10","isP":false,"hand":"R","order":69,"pos":"CF","contact":42,"power":38},{"id":"r0397","name":"최원준","club":"c10","isP":false,"hand":"L","order":70,"pos":"RF","contact":85,"power":49,"speed":71},{"id":"r0398","name":"이정훈","club":"c10","isP":false,"hand":"L","order":71,"pos":"DH","contact":67,"power":41},{"id":"r0399","name":"장진혁","club":"c10","isP":false,"hand":"L","order":72,"pos":"LF","contact":65,"power":46},{"id":"r0400","name":"김민혁","club":"c10","isP":false,"hand":"L","order":73,"pos":"LF","contact":65,"power":38},{"id":"r0401","name":"유준규","club":"c10","isP":false,"hand":"L","order":74,"pos":"CF","contact":65,"power":40},{"id":"r0402","name":"로건","club":"c10","isP":true,"hand":"L","order":75,"role":"SP","cl":false,"arm":"over","velo":146,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":146,"u":51.6},{"n":"슬라이더","v":131,"u":25.4},{"n":"체인지업","v":133,"u":13.6},{"n":"커터","v":138,"u":9.4}]},{"id":"r0403","name":"대니엘","club":"c10","isP":true,"hand":"R","order":76,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":89,"control":85,"stamina":85,"arsenal":[{"n":"투심","v":144,"u":40.1},{"n":"체인지업","v":136,"u":28.7},{"n":"스위퍼","v":130,"u":18.7},{"n":"커터","v":139,"u":12.5}]},{"id":"r0404","name":"보쉴리","club":"c10","isP":true,"hand":"R","order":77,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"투심","v":144,"u":52.5},{"n":"스위퍼","v":130,"u":22.2},{"n":"체인지업","v":132,"u":16.5},{"n":"커터","v":140,"u":8.8}]},{"id":"r0405","name":"사우어","club":"c10","isP":true,"hand":"R","order":78,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":75,"control":73,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":42.1},{"n":"커터","v":142,"u":23.0},{"n":"스위퍼","v":128,"u":21.6},{"n":"커브","v":125,"u":13.3}]},{"id":"r0406","name":"손동현","club":"c10","isP":true,"hand":"R","order":79,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":82,"control":79,"stamina":45,"arsenal":[{"n":"포심","v":142,"u":52.4},{"n":"포크","v":124,"u":39.6},{"n":"커브","v":117,"u":8.0}]},{"id":"r0407","name":"전용주","club":"c10","isP":true,"hand":"L","order":80,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":78,"control":75,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":65.1},{"n":"슬라이더","v":131,"u":34.9}]},{"id":"r0408","name":"문용익","club":"c10","isP":true,"hand":"R","order":81,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":58,"control":58,"stamina":45,"arsenal":[{"n":"포심","v":144,"u":48.3},{"n":"포크","v":132,"u":44.2},{"n":"커브","v":125,"u":7.5}]},{"id":"r0409","name":"한승혁","club":"c10","isP":true,"hand":"R","order":82,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":66,"control":65,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":47.3},{"n":"슬라이더","v":135,"u":35.4},{"n":"포크","v":135,"u":17.3}]}]},"abroad":{"us":{"schema":"sig-alias-league","version":1,"season":2026,"clubs":[{"id":"u01","name":"볼티모어 오리올스","short":"오리올스","color":"#DF4601","league":"AL","div":"E","logo":"orioles","key":"볼티모어 오리올스","park":{"name":"오리올 파크 앳 캠던 야즈","dims":{"lf":101.5,"lcf":114.6,"cf":121.9,"rcf":117.7,"rf":96.9},"wall":6.1,"roof":false}},{"id":"u02","name":"보스턴 레드삭스","short":"레드삭스","color":"#BD3039","league":"AL","div":"E","logo":"redsox","key":"보스턴 레드삭스","park":{"name":"펜웨이 파크","dims":{"lf":94.5,"lcf":116.1,"cf":123.8,"rcf":117.8,"rf":89.9},"wall":11.3,"roof":false}},{"id":"u03","name":"뉴욕 양키스","short":"양키스","color":"#0C2340","league":"AL","div":"E","logo":"yankees","key":"뉴욕 양키스","park":{"name":"양키 스타디움","dims":{"lf":96.9,"lcf":116.4,"cf":124.4,"rcf":112.5,"rf":95.7},"wall":2.4,"roof":false}},{"id":"u04","name":"탬파베이 레이스","short":"레이스","color":"#092C5C","league":"AL","div":"E","logo":"rays","key":"탬파베이 레이스","park":{"name":"트로피카나 필드","dims":{"lf":95.4,"lcf":116.7,"cf":123.1,"rcf":117.0,"rf":97.5},"wall":3.4,"roof":true}},{"id":"u05","name":"토론토 블루제이스","short":"블루제이스","color":"#134A8E","league":"AL","div":"E","logo":"bluejays","key":"토론토 블루제이스","park":{"name":"로저스 센터","dims":{"lf":100.0,"lcf":116.1,"cf":121.9,"rcf":113.4,"rf":100.0},"wall":4.4,"roof":true}},{"id":"u06","name":"시카고 화이트삭스","short":"화이트삭스","color":"#27251F","league":"AL","div":"C","logo":"whitesox","key":"시카고 화이트삭스","park":{"name":"레이트 필드","dims":{"lf":100.0,"lcf":115.5,"cf":121.9,"rcf":115.8,"rf":102.1},"wall":2.1,"roof":false}},{"id":"u07","name":"클리블랜드 가디언스","short":"가디언스","color":"#00385D","league":"AL","div":"C","logo":"guardians","key":"클리블랜드 가디언스","park":{"name":"프로그레시브 필드","dims":{"lf":99.1,"lcf":112.2,"cf":121.9,"rcf":114.3,"rf":99.1},"wall":6.1,"roof":false}},{"id":"u08","name":"디트로이트 타이거스","short":"디트로이트","color":"#0C2340","league":"AL","div":"C","logo":"tigers","key":"디트로이트 타이거스","park":{"name":"코메리카 파크","dims":{"lf":104.5,"lcf":117.0,"cf":125.6,"rcf":119.2,"rf":99.7},"wall":2.1,"roof":false}},{"id":"u09","name":"캔자스시티 로열스","short":"로열스","color":"#004687","league":"AL","div":"C","logo":"royals","key":"캔자스시티 로열스","park":{"name":"카우프먼 스타디움","dims":{"lf":100.6,"lcf":115.5,"cf":125.0,"rcf":115.5,"rf":100.6},"wall":2.6,"roof":false}},{"id":"u10","name":"미네소타 트윈스","short":"미네소타","color":"#002B5C","league":"AL","div":"C","logo":"twins","key":"미네소타 트윈스","park":{"name":"타깃 필드","dims":{"lf":103.0,"lcf":116.4,"cf":123.1,"rcf":113.7,"rf":100.0},"wall":7.0,"roof":false}},{"id":"u11","name":"휴스턴 애스트로스","short":"애스트로스","color":"#EB6E1F","league":"AL","div":"W","logo":"astros","key":"휴스턴 애스트로스","park":{"name":"미닛메이드 파크 (현 다이킨 파크)","dims":{"lf":96.0,"lcf":111.7,"cf":124.7,"rcf":111.8,"rf":99.4},"wall":6.4,"roof":false}},{"id":"u12","name":"로스앤젤레스 에인절스","short":"에인절스","color":"#BA0021","league":"AL","div":"W","logo":"angels","key":"로스앤젤레스 에인절스","park":{"name":"에인절 스타디움","dims":{"lf":100.6,"lcf":112.2,"cf":121.3,"rcf":112.5,"rf":100.6},"wall":2.1,"roof":false}},{"id":"u13","name":"애슬레틱스","short":"애슬레틱스","color":"#003831","league":"AL","div":"W","logo":"athletics","key":"애슬레틱스","park":{"name":"서터 헬스 파크","dims":{"lf":100.6,"lcf":117.7,"cf":122.2,"rcf":114.3,"rf":98.8},"wall":4.0,"roof":false}},{"id":"u14","name":"시애틀 매리너스","short":"매리너스","color":"#005C5C","league":"AL","div":"W","logo":"mariners","key":"시애틀 매리너스","park":{"name":"T-모바일 파크","dims":{"lf":100.9,"lcf":115.2,"cf":122.2,"rcf":116.1,"rf":99.4},"wall":2.4,"roof":true}},{"id":"u15","name":"텍사스 레인저스","short":"레인저스","color":"#003278","league":"AL","div":"W","logo":"rangers","key":"텍사스 레인저스","park":{"name":"글로브 라이프 필드","dims":{"lf":100.0,"lcf":116.1,"cf":123.7,"rcf":113.7,"rf":97.8},"wall":2.4,"roof":true}},{"id":"u16","name":"애틀랜타 브레이브스","short":"브레이브스","color":"#CE1141","league":"NL","div":"E","logo":"braves","key":"애틀랜타 브레이브스","park":{"name":"트루이스트 파크","dims":{"lf":102.1,"lcf":117.3,"cf":121.9,"rcf":114.3,"rf":99.1},"wall":4.9,"roof":false}},{"id":"u17","name":"마이애미 말린스","short":"말린스","color":"#00A3E0","league":"NL","div":"E","logo":"marlins","key":"마이애미 말린스","park":{"name":"론디포 파크","dims":{"lf":104.9,"lcf":118.0,"cf":120.7,"rcf":117.0,"rf":102.1},"wall":3.4,"roof":true}},{"id":"u18","name":"뉴욕 메츠","short":"메츠","color":"#FF5910","league":"NL","div":"E","logo":"mets","key":"뉴욕 메츠","park":{"name":"시티 필드","dims":{"lf":101.8,"lcf":112.2,"cf":124.1,"rcf":113.4,"rf":100.6},"wall":3.0,"roof":false}},{"id":"u19","name":"필라델피아 필리스","short":"필리스","color":"#E81828","league":"NL","div":"E","logo":"phillies","key":"필라델피아 필리스","park":{"name":"시티즌스 뱅크 파크","dims":{"lf":100.0,"lcf":114.3,"cf":122.5,"rcf":112.8,"rf":100.6},"wall":3.7,"roof":false}},{"id":"u20","name":"워싱턴 내셔널스","short":"내셔널스","color":"#AB0003","league":"NL","div":"E","logo":"nationals","key":"워싱턴 내셔널스","park":{"name":"내셔널스 파크","dims":{"lf":102.4,"lcf":114.9,"cf":122.5,"rcf":112.8,"rf":102.1},"wall":4.9,"roof":false}},{"id":"u21","name":"시카고 컵스","short":"컵스","color":"#0E3386","league":"NL","div":"C","logo":"cubs","key":"시카고 컵스","park":{"name":"리글리 필드","dims":{"lf":108.2,"lcf":112.2,"cf":121.9,"rcf":112.2,"rf":107.6},"wall":4.6,"roof":false}},{"id":"u22","name":"신시내티 레즈","short":"레즈","color":"#C6011F","league":"NL","div":"C","logo":"reds","key":"신시내티 레즈","park":{"name":"그레이트 아메리칸 볼 파크","dims":{"lf":100.0,"lcf":114.6,"cf":123.1,"rcf":112.2,"rf":98.8},"wall":3.7,"roof":false}},{"id":"u23","name":"밀워키 브루어스","short":"브루어스","color":"#12284B","league":"NL","div":"C","logo":"brewers","key":"밀워키 브루어스","park":{"name":"아메리칸 패밀리 필드","dims":{"lf":103.9,"lcf":113.1,"cf":121.6,"rcf":114.9,"rf":105.2},"wall":4.6,"roof":true}},{"id":"u24","name":"피츠버그 파이리츠","short":"파이리츠","color":"#FDB827","league":"NL","div":"C","logo":"pirates","key":"피츠버그 파이리츠","park":{"name":"PNC 파크","dims":{"lf":99.1,"lcf":121.3,"cf":121.6,"rcf":114.3,"rf":97.5},"wall":6.4,"roof":false}},{"id":"u25","name":"세인트루이스 카디널스","short":"카디널스","color":"#C41E3A","league":"NL","div":"C","logo":"cardinals","key":"세인트루이스 카디널스","park":{"name":"부시 스타디움","dims":{"lf":102.1,"lcf":118.9,"cf":121.9,"rcf":119.2,"rf":102.1},"wall":2.1,"roof":false}},{"id":"u26","name":"애리조나 다이아몬드백스","short":"다이아몬드백스","color":"#A71930","league":"NL","div":"W","logo":"dbacks","key":"애리조나 다이아몬드백스","park":{"name":"체이스 필드","dims":{"lf":100.6,"lcf":114.6,"cf":124.1,"rcf":114.6,"rf":102.1},"wall":7.6,"roof":true}},{"id":"u27","name":"콜로라도 로키스","short":"로키스","color":"#33006F","league":"NL","div":"W","logo":"rockies","key":"콜로라도 로키스","park":{"name":"쿠어스 필드","dims":{"lf":105.8,"lcf":119.6,"cf":126.5,"rcf":114.1,"rf":106.7},"wall":4.3,"roof":false}},{"id":"u28","name":"로스앤젤레스 다저스","short":"다저스","color":"#005A9C","league":"NL","div":"W","logo":"dodgers","key":"로스앤젤레스 다저스","park":{"name":"다저 스타디움","dims":{"lf":99.7,"lcf":113.4,"cf":120.4,"rcf":113.4,"rf":99.4},"wall":2.4,"roof":false}},{"id":"u29","name":"샌디에이고 파드리스","short":"파드리스","color":"#2F241D","league":"NL","div":"W","logo":"padres","key":"샌디에이고 파드리스","park":{"name":"펫코 파크","dims":{"lf":102.4,"lcf":113.8,"cf":120.7,"rcf":112.9,"rf":98.2},"wall":3,"roof":false}},{"id":"u30","name":"샌프란시스코 자이언츠","short":"샌프란시스코","color":"#FD5A1E","league":"NL","div":"W","logo":"giants","key":"샌프란시스코 자이언츠","park":{"name":"오라클 파크","dims":{"lf":103.3,"lcf":110.8,"cf":121.6,"rcf":114.5,"rf":94.2},"wall":7.3,"roof":false}}],"players":[{"id":"u0001","name":"애들리 러치맨","club":"u01","isP":false,"hand":"S","order":0,"pos":"C","contact":61,"power":65,"speed":55},{"id":"u0002","name":"요헬 포소","club":"u01","isP":false,"hand":"R","order":1,"pos":"C","contact":64,"power":41,"speed":56},{"id":"u0003","name":"피트 알론소","club":"u01","isP":false,"hand":"R","order":2,"pos":"1B","contact":66,"power":98,"speed":60},{"id":"u0004","name":"라이언 마운트캐슬","club":"u01","isP":false,"hand":"R","order":3,"pos":"1B","contact":72,"power":38,"speed":55},{"id":"u0005","name":"잭슨 홀리데이","club":"u01","isP":false,"hand":"L","order":4,"pos":"2B","contact":55,"power":54,"speed":64},{"id":"u0006","name":"제러마이아 잭슨","club":"u01","isP":false,"hand":"R","order":5,"pos":"2B","contact":51,"power":60,"speed":57},{"id":"u0007","name":"크리스티안 엔카나시온-스트랜드","club":"u01","isP":false,"hand":"R","order":6,"pos":"3B","contact":69,"power":79,"speed":56},{"id":"u0008","name":"블레이즈 알렉산더","club":"u01","isP":false,"hand":"R","order":7,"pos":"3B","contact":77,"power":47,"speed":66},{"id":"u0009","name":"호세 바레로","club":"u01","isP":false,"hand":"R","order":8,"pos":"SS","contact":35,"power":38,"speed":55},{"id":"u0010","name":"거너 헨더슨","club":"u01","isP":false,"hand":"L","order":9,"pos":"SS","contact":53,"power":72,"speed":66},{"id":"u0011","name":"테일러 워드","club":"u01","isP":false,"hand":"R","order":10,"pos":"LF","contact":60,"power":52,"speed":59},{"id":"u0012","name":"딜런 비버스","club":"u01","isP":false,"hand":"L","order":11,"pos":"LF","contact":54,"power":57,"speed":60},{"id":"u0013","name":"콜튼 카우저","club":"u01","isP":false,"hand":"L","order":12,"pos":"CF","contact":54,"power":58,"speed":66},{"id":"u0014","name":"크리스티안 프랭클린","club":"u01","isP":false,"hand":"R","order":13,"pos":"CF","contact":39,"power":38,"speed":58},{"id":"u0015","name":"타일러 오닐","club":"u01","isP":false,"hand":"R","order":14,"pos":"RF","contact":49,"power":64,"speed":56},{"id":"u0016","name":"레오디 타베라스","club":"u01","isP":false,"hand":"S","order":15,"pos":"RF","contact":51,"power":51,"speed":67},{"id":"u0017","name":"코비 마요","club":"u01","isP":false,"hand":"R","order":16,"pos":"DH","contact":54,"power":79,"speed":59},{"id":"u0018","name":"사무엘 바사요","club":"u01","isP":false,"hand":"L","order":17,"pos":"DH","contact":52,"power":74,"speed":55},{"id":"u0019","name":"카일 브래디시","club":"u01","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"싱커","v":152,"u":36.6},{"n":"슬라이더","v":141,"u":24.2},{"n":"커브","v":137,"u":21.8},{"n":"포심","v":152,"u":17.0}]},{"id":"u0020","name":"트레버 로저스","club":"u01","isP":true,"hand":"L","order":19,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":46.7},{"n":"체인지업","v":140,"u":20.5},{"n":"스위퍼","v":126,"u":14.3},{"n":"싱커","v":150,"u":10.2},{"n":"커터","v":134,"u":8.3}]},{"id":"u0021","name":"브랜든 영","club":"u01","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":86,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":152,"u":40.1},{"n":"스플리터","v":136,"u":18.9},{"n":"슬라이더","v":136,"u":15.5},{"n":"싱커","v":151,"u":13.8},{"n":"커브","v":121,"u":11.7}]},{"id":"u0022","name":"셰인 바즈","club":"u01","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"포심","v":154,"u":34.1},{"n":"커브","v":137,"u":32.9},{"n":"커터","v":144,"u":14.9},{"n":"체인지업","v":141,"u":9.2},{"n":"싱커","v":153,"u":8.8}]},{"id":"u0023","name":"크리스 배싯","club":"u01","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"싱커","v":149,"u":36.7},{"n":"커브","v":115,"u":21.6},{"n":"커터","v":145,"u":20.0},{"n":"포심","v":149,"u":8.0},{"n":"스위퍼","v":118,"u":6.0}]},{"id":"u0024","name":"앤드루 키트리지","club":"u01","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":152,"stuff":86,"control":83,"stamina":50,"arsenal":[{"n":"슬라이더","v":143,"u":48.2},{"n":"싱커","v":153,"u":39.5},{"n":"포심","v":152,"u":12.2}]},{"id":"u0025","name":"리코 가르시아","club":"u01","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"포심","v":154,"u":33.1},{"n":"체인지업","v":140,"u":27.4},{"n":"커브","v":140,"u":24.2},{"n":"슬라이더","v":143,"u":15.3}]},{"id":"u0026","name":"예니에르 카노","club":"u01","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":90,"control":86,"stamina":45,"arsenal":[{"n":"싱커","v":153,"u":54.9},{"n":"스플리터","v":146,"u":27.7},{"n":"스위퍼","v":138,"u":12.0},{"n":"포심","v":152,"u":4.7}]},{"id":"u0027","name":"그랜트 울프럼","club":"u01","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":83,"control":79,"stamina":45,"arsenal":[{"n":"싱커","v":154,"u":38.8},{"n":"포심","v":154,"u":23.6},{"n":"커브","v":137,"u":15.6},{"n":"슬라이더","v":140,"u":11.9},{"n":"스위퍼","v":139,"u":9.0}]},{"id":"u0028","name":"앤서니 누네스","club":"u01","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"스위퍼","v":138,"u":30.7},{"n":"포심","v":155,"u":29.9},{"n":"체인지업","v":141,"u":22.2},{"n":"싱커","v":154,"u":11.3},{"n":"커터","v":146,"u":5.9}]},{"id":"u0029","name":"타일러 웰스","club":"u01","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":91,"control":87,"stamina":45,"arsenal":[{"n":"커터","v":145,"u":30.3},{"n":"포심","v":150,"u":28.1},{"n":"체인지업","v":140,"u":22.3},{"n":"슬라이더","v":140,"u":14.9},{"n":"커브","v":126,"u":4.4}]},{"id":"u0030","name":"조시 워커","club":"u01","isP":true,"hand":"L","order":29,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":94,"control":89,"stamina":45,"arsenal":[{"n":"슬라이더","v":134,"u":37.8},{"n":"싱커","v":149,"u":27.1},{"n":"포심","v":150,"u":25.1},{"n":"체인지업","v":138,"u":9.9}]},{"id":"u0031","name":"코너 웡","club":"u02","isP":false,"hand":"R","order":0,"pos":"C","contact":56,"power":49,"speed":58},{"id":"u0032","name":"카를로스 나바에스","club":"u02","isP":false,"hand":"R","order":1,"pos":"C","contact":42,"power":49,"speed":56},{"id":"u0033","name":"닉 소가드","club":"u02","isP":false,"hand":"S","order":2,"pos":"1B","contact":63,"power":55,"speed":56},{"id":"u0034","name":"윌슨 콘트레라스","club":"u02","isP":false,"hand":"R","order":3,"pos":"1B","contact":69,"power":85,"speed":58},{"id":"u0035","name":"마르셀로 마이어","club":"u02","isP":false,"hand":"L","order":4,"pos":"2B","contact":52,"power":47,"speed":58},{"id":"u0036","name":"앤서니 시글러","club":"u02","isP":false,"hand":"S","order":5,"pos":"2B","contact":60,"power":49,"speed":57},{"id":"u0037","name":"아이재아 카이너-팔레파","club":"u02","isP":false,"hand":"R","order":6,"pos":"3B","contact":59,"power":45,"speed":64},{"id":"u0038","name":"케일럽 더빈","club":"u02","isP":false,"hand":"R","order":7,"pos":"3B","contact":60,"power":57,"speed":77},{"id":"u0039","name":"트레버 스토리","club":"u02","isP":false,"hand":"R","order":8,"pos":"SS","contact":56,"power":55,"speed":60},{"id":"u0040","name":"안드루 모나스테리오","club":"u02","isP":false,"hand":"R","order":9,"pos":"SS","contact":56,"power":50,"speed":59},{"id":"u0041","name":"요시다 마사타카","club":"u02","isP":false,"hand":"L","order":10,"pos":"LF","contact":68,"power":51,"speed":57},{"id":"u0042","name":"재런 듀란","club":"u02","isP":false,"hand":"L","order":11,"pos":"LF","contact":48,"power":68,"speed":78},{"id":"u0043","name":"세단 라파엘라","club":"u02","isP":false,"hand":"R","order":12,"pos":"CF","contact":72,"power":64,"speed":74},{"id":"u0044","name":"네이트 이튼","club":"u02","isP":false,"hand":"R","order":13,"pos":"CF","contact":33,"power":41,"speed":57},{"id":"u0045","name":"윌리어 아브레우","club":"u02","isP":false,"hand":"L","order":14,"pos":"RF","contact":60,"power":72,"speed":64},{"id":"u0046","name":"로만 앤서니","club":"u02","isP":false,"hand":"L","order":15,"pos":"RF","contact":59,"power":57,"speed":57},{"id":"u0047","name":"미키 개스퍼","club":"u02","isP":false,"hand":"S","order":16,"pos":"DH","contact":61,"power":71,"speed":55},{"id":"u0048","name":"로미 곤잘레스","club":"u02","isP":false,"hand":"R","order":17,"pos":"DH","contact":41,"power":41,"speed":56},{"id":"u0049","name":"소니 그레이","club":"u02","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":90,"control":87,"stamina":85,"arsenal":[{"n":"싱커","v":148,"u":21.7},{"n":"스위퍼","v":136,"u":20.5},{"n":"커터","v":142,"u":18.8},{"n":"포심","v":147,"u":17.3},{"n":"커브","v":128,"u":16.0}]},{"id":"u0050","name":"레인저 수아레즈","club":"u02","isP":true,"hand":"L","order":19,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":88,"control":84,"stamina":85,"arsenal":[{"n":"싱커","v":145,"u":24.5},{"n":"포심","v":147,"u":22.7},{"n":"커터","v":142,"u":18.6},{"n":"커브","v":122,"u":16.8},{"n":"체인지업","v":131,"u":12.2}]},{"id":"u0051","name":"페이튼 톨리","club":"u02","isP":true,"hand":"L","order":20,"role":"SP","cl":false,"arm":"over","velo":155,"stuff":89,"control":85,"stamina":85,"arsenal":[{"n":"포심","v":155,"u":44.6},{"n":"싱커","v":153,"u":24.1},{"n":"커터","v":143,"u":19.2},{"n":"커브","v":133,"u":9.3},{"n":"체인지업","v":143,"u":2.8}]},{"id":"u0052","name":"코넬리 얼리","club":"u02","isP":true,"hand":"L","order":21,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":87,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":35.0},{"n":"싱커","v":149,"u":20.1},{"n":"체인지업","v":135,"u":18.2},{"n":"커브","v":129,"u":10.8},{"n":"스위퍼","v":133,"u":8.0}]},{"id":"u0053","name":"제이크 베넷","club":"u02","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":86,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":35.2},{"n":"체인지업","v":134,"u":27.1},{"n":"싱커","v":149,"u":24.0},{"n":"스위퍼","v":128,"u":7.6},{"n":"커터","v":137,"u":3.7}]},{"id":"u0054","name":"아롤디스 채프먼","club":"u02","isP":true,"hand":"L","order":23,"role":"RP","cl":true,"arm":"over","velo":156,"stuff":94,"control":90,"stamina":50,"arsenal":[{"n":"포심","v":156,"u":37.1},{"n":"싱커","v":158,"u":32.5},{"n":"슬라이더","v":138,"u":18.2},{"n":"스플리터","v":145,"u":12.2}]},{"id":"u0055","name":"그렉 와이서트","club":"u02","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":88,"control":84,"stamina":45,"arsenal":[{"n":"싱커","v":151,"u":34.5},{"n":"포심","v":151,"u":29.5},{"n":"체인지업","v":137,"u":13.1},{"n":"스위퍼","v":132,"u":12.5},{"n":"슬라이더","v":138,"u":8.1}]},{"id":"u0056","name":"개럿 휘틀록","club":"u02","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":95,"control":91,"stamina":45,"arsenal":[{"n":"싱커","v":153,"u":56.0},{"n":"슬라이더","v":139,"u":26.0},{"n":"체인지업","v":136,"u":18.0}]},{"id":"u0057","name":"조바니 모란","club":"u02","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":88,"control":85,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":39.1},{"n":"체인지업","v":134,"u":35.3},{"n":"커터","v":137,"u":11.7},{"n":"싱커","v":149,"u":9.2},{"n":"스위퍼","v":128,"u":4.4}]},{"id":"u0058","name":"라이언 왓슨","club":"u02","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"커터","v":145,"u":24.4},{"n":"스위퍼","v":137,"u":23.9},{"n":"포심","v":152,"u":18.8},{"n":"커브","v":134,"u":17.7},{"n":"싱커","v":151,"u":14.3}]},{"id":"u0059","name":"저스틴 슬레이튼","club":"u02","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"커터","v":151,"u":41.5},{"n":"포심","v":155,"u":25.2},{"n":"스위퍼","v":139,"u":17.1},{"n":"싱커","v":157,"u":12.8}]},{"id":"u0060","name":"타이론 게레로","club":"u02","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":161,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"싱커","v":161,"u":86.2},{"n":"슬라이더","v":147,"u":9.6},{"n":"스플리터","v":148,"u":4.3}]},{"id":"u0061","name":"오스틴 웰스","club":"u03","isP":false,"hand":"L","order":0,"pos":"C","contact":41,"power":64,"speed":59},{"id":"u0062","name":"알리 산체스","club":"u03","isP":false,"hand":"R","order":1,"pos":"C","contact":59,"power":41,"speed":55},{"id":"u0063","name":"J. C. 에스카라","club":"u03","isP":false,"hand":"L","order":2,"pos":"1B","contact":42,"power":38,"speed":55},{"id":"u0064","name":"폴 골드슈미트","club":"u03","isP":false,"hand":"R","order":3,"pos":"1B","contact":62,"power":76,"speed":56},{"id":"u0065","name":"호세 카바예로","club":"u03","isP":false,"hand":"R","order":4,"pos":"2B","contact":55,"power":61,"speed":92},{"id":"u0066","name":"재즈 치좀 주니어","club":"u03","isP":false,"hand":"L","order":5,"pos":"2B","contact":55,"power":69,"speed":95},{"id":"u0067","name":"라이언 맥마혼","club":"u03","isP":false,"hand":"L","order":6,"pos":"3B","contact":50,"power":58,"speed":58},{"id":"u0068","name":"아메드 로사리오","club":"u03","isP":false,"hand":"R","order":7,"pos":"3B","contact":57,"power":64,"speed":58},{"id":"u0069","name":"앤서니 볼피","club":"u03","isP":false,"hand":"R","order":8,"pos":"SS","contact":59,"power":44,"speed":68},{"id":"u0070","name":"조지 롬바드 주니어","club":"u03","isP":false,"hand":"R","order":9,"pos":"SS","contact":57,"power":64,"speed":57},{"id":"u0071","name":"코디 벨린저","club":"u03","isP":false,"hand":"L","order":10,"pos":"LF","contact":65,"power":67,"speed":68},{"id":"u0072","name":"맥스 슈먼","club":"u03","isP":false,"hand":"R","order":11,"pos":"LF","contact":44,"power":45,"speed":58},{"id":"u0073","name":"트렌트 그리샴","club":"u03","isP":false,"hand":"L","order":12,"pos":"CF","contact":49,"power":71,"speed":65},{"id":"u0074","name":"스펜서 존스","club":"u03","isP":false,"hand":"L","order":13,"pos":"CF","contact":59,"power":67,"speed":66},{"id":"u0075","name":"제이슨 도밍게스","club":"u03","isP":false,"hand":"S","order":14,"pos":"RF","contact":53,"power":60,"speed":64},{"id":"u0076","name":"애런 저지","club":"u03","isP":false,"hand":"R","order":15,"pos":"RF","contact":58,"power":99,"speed":60},{"id":"u0077","name":"벤 라이스","club":"u03","isP":false,"hand":"L","order":16,"pos":"DH","contact":65,"power":98,"speed":58},{"id":"u0078","name":"지안카를로 스탠튼","club":"u03","isP":false,"hand":"R","order":17,"pos":"DH","contact":63,"power":49,"speed":56},{"id":"u0079","name":"윌 워렌","club":"u03","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":35.4},{"n":"싱커","v":150,"u":24.7},{"n":"스위퍼","v":135,"u":20.1},{"n":"체인지업","v":140,"u":13.8},{"n":"커브","v":131,"u":5.6}]},{"id":"u0080","name":"맥스 프리드","club":"u03","isP":true,"hand":"L","order":19,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":90,"control":86,"stamina":85,"arsenal":[{"n":"커터","v":148,"u":22.5},{"n":"싱커","v":150,"u":20.9},{"n":"포심","v":153,"u":17.5},{"n":"커브","v":119,"u":13.6},{"n":"스위퍼","v":128,"u":12.3}]},{"id":"u0081","name":"라이언 웨더스","club":"u03","isP":true,"hand":"L","order":20,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":86,"control":83,"stamina":85,"arsenal":[{"n":"체인지업","v":138,"u":25.3},{"n":"포심","v":154,"u":22.2},{"n":"싱커","v":151,"u":20.8},{"n":"스위퍼","v":131,"u":20.1},{"n":"슬라이더","v":140,"u":11.7}]},{"id":"u0082","name":"게릿 콜","club":"u03","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":156,"stuff":86,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":156,"u":49.1},{"n":"슬라이더","v":144,"u":20.0},{"n":"커브","v":134,"u":14.1},{"n":"체인지업","v":138,"u":12.9},{"n":"싱커","v":154,"u":3.5}]},{"id":"u0083","name":"캠 슐리틀러","club":"u03","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":158,"stuff":94,"control":90,"stamina":85,"arsenal":[{"n":"포심","v":158,"u":44.5},{"n":"커터","v":152,"u":25.6},{"n":"싱커","v":157,"u":19.3},{"n":"커브","v":139,"u":9.8},{"n":"슬라이더","v":144,"u":0.9}]},{"id":"u0084","name":"데이비드 베드나","club":"u03","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":155,"stuff":92,"control":88,"stamina":50,"arsenal":[{"n":"스플리터","v":146,"u":41.2},{"n":"포심","v":155,"u":40.6},{"n":"커브","v":124,"u":18.2}]},{"id":"u0085","name":"팀 힐","club":"u03","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"싱커","v":142,"u":83.0},{"n":"슬라이더","v":122,"u":11.0},{"n":"포심","v":144,"u":6.0}]},{"id":"u0086","name":"폴 블랙번","club":"u03","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":96,"control":92,"stamina":45,"arsenal":[{"n":"싱커","v":152,"u":34.0},{"n":"체인지업","v":141,"u":21.4},{"n":"커터","v":148,"u":19.6},{"n":"커브","v":131,"u":14.5},{"n":"스위퍼","v":135,"u":7.4}]},{"id":"u0087","name":"브렌트 헤드릭","club":"u03","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":93,"control":89,"stamina":45,"arsenal":[{"n":"포심","v":151,"u":48.6},{"n":"슬라이더","v":136,"u":30.0},{"n":"스플리터","v":136,"u":12.6},{"n":"싱커","v":150,"u":8.7}]},{"id":"u0088","name":"페르난도 크루즈","club":"u03","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":88,"control":85,"stamina":45,"arsenal":[{"n":"스플리터","v":129,"u":51.3},{"n":"포심","v":150,"u":31.9},{"n":"스위퍼","v":132,"u":13.9},{"n":"싱커","v":149,"u":3.0}]},{"id":"u0089","name":"카밀로 도발","club":"u03","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":158,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"싱커","v":158,"u":39.7},{"n":"슬라이더","v":143,"u":31.2},{"n":"커터","v":159,"u":26.6},{"n":"체인지업","v":152,"u":2.5}]},{"id":"u0090","name":"라이언 야브로","club":"u03","isP":true,"hand":"L","order":29,"role":"RP","cl":false,"arm":"over","velo":140,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"커터","v":137,"u":28.7},{"n":"체인지업","v":125,"u":22.7},{"n":"스위퍼","v":115,"u":19.8},{"n":"포심","v":140,"u":15.6},{"n":"싱커","v":140,"u":13.1}]},{"id":"u0091","name":"헌터 페두시아","club":"u04","isP":false,"hand":"L","order":0,"pos":"C","contact":56,"power":45,"speed":55},{"id":"u0092","name":"케니 파이퍼","club":"u04","isP":false,"hand":"R","order":1,"pos":"C","contact":52,"power":41,"speed":56},{"id":"u0093","name":"조너선 아란다","club":"u04","isP":false,"hand":"L","order":2,"pos":"1B","contact":68,"power":70,"speed":55},{"id":"u0094","name":"라이언 빌레이드","club":"u04","isP":false,"hand":"R","order":3,"pos":"1B","contact":59,"power":64,"speed":58},{"id":"u0095","name":"벤 윌리엄슨","club":"u04","isP":false,"hand":"R","order":4,"pos":"2B","contact":57,"power":45,"speed":64},{"id":"u0096","name":"리치 팔라시오스","club":"u04","isP":false,"hand":"L","order":5,"pos":"2B","contact":56,"power":56,"speed":74},{"id":"u0097","name":"주니오르 카미네로","club":"u04","isP":false,"hand":"R","order":6,"pos":"3B","contact":69,"power":96,"speed":58},{"id":"u0098","name":"올리버 던","club":"u04","isP":false,"hand":"L","order":7,"pos":"3B","contact":30,"power":38,"speed":55},{"id":"u0099","name":"테일러 월스","club":"u04","isP":false,"hand":"S","order":8,"pos":"SS","contact":52,"power":41,"speed":78},{"id":"u0100","name":"카슨 윌리엄스","club":"u04","isP":false,"hand":"R","order":9,"pos":"SS","contact":30,"power":41,"speed":55},{"id":"u0101","name":"챈들러 심슨","club":"u04","isP":false,"hand":"L","order":10,"pos":"LF","contact":78,"power":38,"speed":95},{"id":"u0102","name":"오스틴 슬레이터","club":"u04","isP":false,"hand":"R","order":11,"pos":"LF","contact":68,"power":38,"speed":58},{"id":"u0103","name":"자니 델루카","club":"u04","isP":false,"hand":"R","order":12,"pos":"CF","contact":66,"power":60,"speed":74},{"id":"u0104","name":"세드릭 멀린스","club":"u04","isP":false,"hand":"L","order":13,"pos":"CF","contact":47,"power":62,"speed":78},{"id":"u0105","name":"빅터 메사 주니어","club":"u04","isP":false,"hand":"L","order":14,"pos":"RF","contact":64,"power":78,"speed":65},{"id":"u0106","name":"제이크 프랠리","club":"u04","isP":false,"hand":"L","order":15,"pos":"RF","contact":51,"power":45,"speed":58},{"id":"u0107","name":"얀디 디아스","club":"u04","isP":false,"hand":"R","order":16,"pos":"DH","contact":74,"power":70,"speed":58},{"id":"u0108","name":"닉 포테즈","club":"u04","isP":false,"hand":"R","order":17,"pos":"DH","contact":63,"power":50,"speed":55},{"id":"u0109","name":"닉 마르티네스","club":"u04","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":89,"control":85,"stamina":85,"arsenal":[{"n":"싱커","v":149,"u":31.7},{"n":"체인지업","v":126,"u":25.8},{"n":"커터","v":144,"u":22.0},{"n":"포심","v":149,"u":12.6},{"n":"커브","v":129,"u":4.1}]},{"id":"u0110","name":"드루 래스머센","club":"u04","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":91,"control":87,"stamina":85,"arsenal":[{"n":"커터","v":145,"u":28.9},{"n":"포심","v":154,"u":28.0},{"n":"싱커","v":153,"u":23.8},{"n":"체인지업","v":144,"u":13.3},{"n":"커브","v":129,"u":3.5}]},{"id":"u0111","name":"셰인 맥클래너핸","club":"u04","isP":true,"hand":"L","order":20,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":87,"control":84,"stamina":85,"arsenal":[{"n":"포심","v":154,"u":38.5},{"n":"체인지업","v":140,"u":28.2},{"n":"슬라이더","v":142,"u":18.4},{"n":"커브","v":132,"u":14.9}]},{"id":"u0112","name":"그리핀 잭스","club":"u04","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":86,"control":83,"stamina":85,"arsenal":[{"n":"스위퍼","v":141,"u":25.1},{"n":"싱커","v":153,"u":22.7},{"n":"체인지업","v":146,"u":22.6},{"n":"포심","v":154,"u":18.1},{"n":"커브","v":137,"u":8.7}]},{"id":"u0113","name":"이언 시모어","club":"u04","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"체인지업","v":134,"u":28.8},{"n":"포심","v":147,"u":27.5},{"n":"스위퍼","v":131,"u":19.6},{"n":"싱커","v":145,"u":16.4},{"n":"슬라이더","v":134,"u":6.5}]},{"id":"u0114","name":"브라이언 베이커","club":"u04","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":155,"stuff":97,"control":92,"stamina":50,"arsenal":[{"n":"포심","v":155,"u":52.9},{"n":"체인지업","v":137,"u":43.8},{"n":"슬라이더","v":141,"u":3.3}]},{"id":"u0115","name":"콜 슐서","club":"u04","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":82,"control":79,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":44.5},{"n":"체인지업","v":135,"u":38.3},{"n":"커터","v":141,"u":13.3},{"n":"스위퍼","v":134,"u":3.8}]},{"id":"u0116","name":"개럿 클레빈저","club":"u04","isP":true,"hand":"L","order":25,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":80,"control":77,"stamina":45,"arsenal":[{"n":"슬라이더","v":141,"u":44.0},{"n":"싱커","v":153,"u":28.2},{"n":"포심","v":155,"u":15.4},{"n":"스위퍼","v":129,"u":12.4}]},{"id":"u0117","name":"캠 부저","club":"u04","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":94,"control":90,"stamina":45,"arsenal":[{"n":"포심","v":154,"u":45.4},{"n":"커터","v":142,"u":42.8},{"n":"스위퍼","v":132,"u":10.6}]},{"id":"u0118","name":"케빈 켈리","club":"u04","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":92,"control":88,"stamina":45,"arsenal":[{"n":"싱커","v":147,"u":57.5},{"n":"체인지업","v":138,"u":28.1},{"n":"포심","v":150,"u":7.1},{"n":"스위퍼","v":126,"u":7.0}]},{"id":"u0119","name":"케이시 레구미나","club":"u04","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":86,"control":83,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":43.1},{"n":"싱커","v":149,"u":22.0},{"n":"체인지업","v":139,"u":11.7},{"n":"슬라이더","v":137,"u":11.7},{"n":"스위퍼","v":129,"u":11.4}]},{"id":"u0120","name":"스티븐 마츠","club":"u04","isP":true,"hand":"L","order":29,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":77,"control":74,"stamina":45,"arsenal":[{"n":"싱커","v":151,"u":50.0},{"n":"체인지업","v":134,"u":28.5},{"n":"커브","v":127,"u":13.4},{"n":"슬라이더","v":133,"u":7.9}]},{"id":"u0121","name":"알레한드로 커크","club":"u05","isP":false,"hand":"R","order":0,"pos":"C","contact":70,"power":66,"speed":56},{"id":"u0122","name":"브랜든 발렌수엘라","club":"u05","isP":false,"hand":"S","order":1,"pos":"C","contact":52,"power":60,"speed":57},{"id":"u0123","name":"블라디미르 게레로 주니어","club":"u05","isP":false,"hand":"R","order":2,"pos":"1B","contact":64,"power":52,"speed":63},{"id":"u0124","name":"숀 키스","club":"u05","isP":false,"hand":"L","order":3,"pos":"1B","contact":45,"power":45,"speed":55},{"id":"u0125","name":"루이스 우리아스","club":"u05","isP":false,"hand":"R","order":4,"pos":"2B","contact":61,"power":49,"speed":55},{"id":"u0126","name":"레닌 소사","club":"u05","isP":false,"hand":"R","order":5,"pos":"2B","contact":42,"power":41,"speed":55},{"id":"u0127","name":"찰스 맥아두","club":"u05","isP":false,"hand":"R","order":6,"pos":"3B","contact":63,"power":49,"speed":57},{"id":"u0128","name":"오카모토 카즈마","club":"u05","isP":false,"hand":"R","order":7,"pos":"3B","contact":55,"power":86,"speed":56},{"id":"u0129","name":"안드레스 히메네스","club":"u05","isP":false,"hand":"L","order":8,"pos":"SS","contact":59,"power":51,"speed":77},{"id":"u0130","name":"어니 클레멘트","club":"u05","isP":false,"hand":"R","order":9,"pos":"SS","contact":64,"power":51,"speed":63},{"id":"u0131","name":"데이비스 슈나이더","club":"u05","isP":false,"hand":"R","order":10,"pos":"LF","contact":30,"power":54,"speed":56},{"id":"u0132","name":"마일스 스트로","club":"u05","isP":false,"hand":"R","order":11,"pos":"LF","contact":58,"power":42,"speed":63},{"id":"u0133","name":"브렛 베이트먼","club":"u05","isP":false,"hand":"L","order":12,"pos":"CF","contact":85,"power":45,"speed":58},{"id":"u0134","name":"돌튼 바쇼","club":"u05","isP":false,"hand":"L","order":13,"pos":"CF","contact":59,"power":54,"speed":65},{"id":"u0135","name":"네이선 루케스","club":"u05","isP":false,"hand":"L","order":14,"pos":"RF","contact":69,"power":56,"speed":56},{"id":"u0136","name":"헤수스 산체스","club":"u05","isP":false,"hand":"L","order":15,"pos":"RF","contact":64,"power":56,"speed":56},{"id":"u0137","name":"조지 스프링어","club":"u05","isP":false,"hand":"R","order":16,"pos":"DH","contact":61,"power":65,"speed":68},{"id":"u0138","name":"요헨드릭 피냔고","club":"u05","isP":false,"hand":"L","order":17,"pos":"DH","contact":64,"power":57,"speed":55},{"id":"u0139","name":"케빈 가우스먼","club":"u05","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":50.6},{"n":"스플리터","v":135,"u":39.2},{"n":"슬라이더","v":135,"u":8.3},{"n":"체인지업","v":135,"u":1.2},{"n":"스위퍼","v":127,"u":0.7}]},{"id":"u0140","name":"딜런 시즈","club":"u05","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":156,"stuff":92,"control":88,"stamina":85,"arsenal":[{"n":"포심","v":156,"u":37.0},{"n":"슬라이더","v":143,"u":30.1},{"n":"체인지업","v":131,"u":11.5},{"n":"커브","v":131,"u":10.1},{"n":"싱커","v":154,"u":7.9}]},{"id":"u0141","name":"맥스 슈어저","club":"u05","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":75,"control":73,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":47.2},{"n":"슬라이더","v":137,"u":16.9},{"n":"체인지업","v":135,"u":15.5},{"n":"커브","v":120,"u":14.6},{"n":"커터","v":141,"u":5.7}]},{"id":"u0142","name":"트레이 예세비지","club":"u05","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":86,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":152,"u":46.8},{"n":"스플리터","v":133,"u":29.0},{"n":"슬라이더","v":141,"u":24.2}]},{"id":"u0143","name":"패트릭 코빈","club":"u05","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":76,"control":74,"stamina":85,"arsenal":[{"n":"슬라이더","v":127,"u":27.4},{"n":"싱커","v":147,"u":27.1},{"n":"체인지업","v":126,"u":17.5},{"n":"커터","v":139,"u":15.2},{"n":"포심","v":147,"u":11.3}]},{"id":"u0144","name":"루이 발랜드","club":"u05","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":159,"stuff":97,"control":93,"stamina":50,"arsenal":[{"n":"포심","v":159,"u":41.2},{"n":"커브","v":141,"u":30.3},{"n":"체인지업","v":150,"u":18.0},{"n":"슬라이더","v":148,"u":8.1},{"n":"싱커","v":156,"u":2.3}]},{"id":"u0145","name":"제프 호프먼","club":"u05","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"슬라이더","v":139,"u":44.6},{"n":"포심","v":155,"u":31.1},{"n":"스플리터","v":144,"u":19.8},{"n":"싱커","v":155,"u":4.5}]},{"id":"u0146","name":"스펜서 마일스","club":"u05","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":90,"control":87,"stamina":45,"arsenal":[{"n":"싱커","v":155,"u":44.9},{"n":"커브","v":130,"u":24.5},{"n":"슬라이더","v":140,"u":16.1},{"n":"포심","v":154,"u":14.3}]},{"id":"u0147","name":"브레이든 피셔","club":"u05","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":88,"control":84,"stamina":45,"arsenal":[{"n":"슬라이더","v":142,"u":48.2},{"n":"커브","v":131,"u":29.6},{"n":"포심","v":152,"u":19.6},{"n":"커터","v":149,"u":2.4}]},{"id":"u0148","name":"타일러 로저스","club":"u05","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":134,"stuff":95,"control":91,"stamina":45,"arsenal":[{"n":"싱커","v":134,"u":75.9},{"n":"슬라이더","v":118,"u":24.1}]},{"id":"u0149","name":"메이슨 플루하티","club":"u05","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":88,"control":84,"stamina":45,"arsenal":[{"n":"커터","v":146,"u":49.9},{"n":"스위퍼","v":132,"u":39.7},{"n":"체인지업","v":140,"u":10.3}]},{"id":"u0150","name":"토미 낸스","club":"u05","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"슬라이더","v":144,"u":43.6},{"n":"커브","v":136,"u":28.8},{"n":"싱커","v":152,"u":27.2}]},{"id":"u0151","name":"카일 틸","club":"u06","isP":false,"hand":"L","order":0,"pos":"C","contact":49,"power":57,"speed":55},{"id":"u0152","name":"에드가 케로","club":"u06","isP":false,"hand":"S","order":1,"pos":"C","contact":47,"power":48,"speed":56},{"id":"u0153","name":"드루 로모","club":"u06","isP":false,"hand":"S","order":2,"pos":"1B","contact":30,"power":64,"speed":56},{"id":"u0154","name":"무라카미 무네타카","club":"u06","isP":false,"hand":"L","order":3,"pos":"1B","contact":48,"power":99,"speed":56},{"id":"u0155","name":"체이스 메이드로스","club":"u06","isP":false,"hand":"R","order":4,"pos":"2B","contact":69,"power":61,"speed":59},{"id":"u0156","name":"니시다 리쿠","club":"u06","isP":false,"hand":"L","order":5,"pos":"2B","contact":58,"power":38,"speed":55},{"id":"u0157","name":"미겔 바르가스","club":"u06","isP":false,"hand":"R","order":6,"pos":"3B","contact":61,"power":85,"speed":79},{"id":"u0158","name":"태너 머리","club":"u06","isP":false,"hand":"R","order":7,"pos":"3B","contact":50,"power":41,"speed":55},{"id":"u0159","name":"루이스앙헬 아쿠냐","club":"u06","isP":false,"hand":"R","order":8,"pos":"SS","contact":55,"power":42,"speed":75},{"id":"u0160","name":"콜슨 몽고메리","club":"u06","isP":false,"hand":"L","order":9,"pos":"SS","contact":45,"power":84,"speed":56},{"id":"u0161","name":"샘 안토나치","club":"u06","isP":false,"hand":"L","order":10,"pos":"LF","contact":69,"power":51,"speed":77},{"id":"u0162","name":"주니어 페레스","club":"u06","isP":false,"hand":"R","order":11,"pos":"LF","contact":37,"power":49,"speed":55},{"id":"u0163","name":"트리스턴 피터스","club":"u06","isP":false,"hand":"L","order":12,"pos":"CF","contact":66,"power":55,"speed":64},{"id":"u0164","name":"에버슨 페레이라","club":"u06","isP":false,"hand":"R","order":13,"pos":"CF","contact":53,"power":53,"speed":56},{"id":"u0165","name":"재러드 켈레닉","club":"u06","isP":false,"hand":"L","order":14,"pos":"RF","contact":54,"power":41,"speed":55},{"id":"u0166","name":"브레이든 몽고메리","club":"u06","isP":false,"hand":"S","order":15,"pos":"RF","contact":54,"power":52,"speed":56},{"id":"u0167","name":"앤드루 베닌텐디","club":"u06","isP":false,"hand":"L","order":16,"pos":"DH","contact":58,"power":62,"speed":56},{"id":"u0168","name":"랜달 그리척","club":"u06","isP":false,"hand":"R","order":17,"pos":"DH","contact":76,"power":71,"speed":55},{"id":"u0169","name":"노아 슐츠","club":"u06","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":76,"control":74,"stamina":85,"arsenal":[{"n":"싱커","v":153,"u":26.1},{"n":"커터","v":145,"u":22.1},{"n":"포심","v":153,"u":21.7},{"n":"스위퍼","v":133,"u":17.3},{"n":"체인지업","v":144,"u":9.6}]},{"id":"u0170","name":"데이비스 마틴","club":"u06","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":26.6},{"n":"싱커","v":149,"u":18.5},{"n":"체인지업","v":145,"u":14.8},{"n":"커브","v":131,"u":14.5},{"n":"슬라이더","v":140,"u":12.8}]},{"id":"u0171","name":"션 버크","club":"u06","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":87,"control":84,"stamina":85,"arsenal":[{"n":"포심","v":153,"u":37.1},{"n":"커브","v":127,"u":20.1},{"n":"슬라이더","v":139,"u":16.6},{"n":"싱커","v":152,"u":13.8},{"n":"커터","v":145,"u":10.5}]},{"id":"u0172","name":"앤서니 케이","club":"u06","isP":true,"hand":"L","order":21,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"스위퍼","v":133,"u":23.7},{"n":"포심","v":154,"u":21.6},{"n":"싱커","v":153,"u":18.0},{"n":"커터","v":148,"u":16.3},{"n":"체인지업","v":139,"u":14.3}]},{"id":"u0173","name":"에릭 페디","club":"u06","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"스위퍼","v":132,"u":38.3},{"n":"싱커","v":151,"u":30.7},{"n":"커터","v":147,"u":18.5},{"n":"체인지업","v":143,"u":11.3},{"n":"포심","v":152,"u":1.2}]},{"id":"u0174","name":"세란토니 도밍게스","club":"u06","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":157,"stuff":84,"control":81,"stamina":50,"arsenal":[{"n":"포심","v":157,"u":43.2},{"n":"스위퍼","v":137,"u":27.7},{"n":"싱커","v":157,"u":16.4},{"n":"스플리터","v":138,"u":11.3}]},{"id":"u0175","name":"타일러 데이비스","club":"u06","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":155,"u":62.1},{"n":"슬라이더","v":141,"u":31.6},{"n":"스플리터","v":138,"u":6.4}]},{"id":"u0176","name":"그랜트 테일러","club":"u06","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":158,"stuff":93,"control":89,"stamina":45,"arsenal":[{"n":"포심","v":158,"u":43.7},{"n":"커브","v":135,"u":27.1},{"n":"슬라이더","v":144,"u":16.6},{"n":"싱커","v":159,"u":12.3}]},{"id":"u0177","name":"션 뉴컴","club":"u06","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"포심","v":153,"u":39.3},{"n":"슬러브","v":133,"u":31.0},{"n":"싱커","v":151,"u":20.9},{"n":"커브","v":130,"u":4.3},{"n":"체인지업","v":140,"u":2.9}]},{"id":"u0178","name":"조던 힉스","club":"u06","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":160,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"싱커","v":159,"u":45.5},{"n":"스위퍼","v":139,"u":30.3},{"n":"포심","v":160,"u":20.7},{"n":"스플리터","v":147,"u":3.5}]},{"id":"u0179","name":"브라이언 허드슨","club":"u06","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":66.3},{"n":"스위퍼","v":129,"u":28.5},{"n":"싱커","v":145,"u":4.0}]},{"id":"u0180","name":"트레버 리차즈","club":"u06","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":63.2},{"n":"체인지업","v":129,"u":27.6},{"n":"슬라이더","v":137,"u":8.8}]},{"id":"u0181","name":"패트릭 베일리","club":"u07","isP":false,"hand":"S","order":0,"pos":"C","contact":54,"power":63,"speed":56},{"id":"u0182","name":"오스틴 헤지스","club":"u07","isP":false,"hand":"R","order":1,"pos":"C","contact":60,"power":54,"speed":56},{"id":"u0183","name":"리스 호스킨스","club":"u07","isP":false,"hand":"R","order":2,"pos":"1B","contact":39,"power":69,"speed":56},{"id":"u0184","name":"카일 만자르도","club":"u07","isP":false,"hand":"L","order":3,"pos":"1B","contact":50,"power":67,"speed":55},{"id":"u0185","name":"트래비스 바자나","club":"u07","isP":false,"hand":"L","order":4,"pos":"2B","contact":59,"power":65,"speed":76},{"id":"u0186","name":"앙헬 헤나오","club":"u07","isP":false,"hand":"S","order":5,"pos":"2B","contact":50,"power":45,"speed":56},{"id":"u0187","name":"호세 라미레즈","club":"u07","isP":false,"hand":"S","order":6,"pos":"3B","contact":56,"power":59,"speed":95},{"id":"u0188","name":"대니얼 슈니먼","club":"u07","isP":false,"hand":"L","order":7,"pos":"3B","contact":49,"power":55,"speed":63},{"id":"u0189","name":"가브리엘 아리아스","club":"u07","isP":false,"hand":"R","order":8,"pos":"SS","contact":59,"power":57,"speed":59},{"id":"u0190","name":"브라얀 로키오","club":"u07","isP":false,"hand":"S","order":9,"pos":"SS","contact":62,"power":60,"speed":77},{"id":"u0191","name":"데이비드 프라이","club":"u07","isP":false,"hand":"R","order":10,"pos":"LF","contact":46,"power":58,"speed":55},{"id":"u0192","name":"스티븐 콴","club":"u07","isP":false,"hand":"L","order":11,"pos":"LF","contact":71,"power":42,"speed":66},{"id":"u0193","name":"피티 핼핀","club":"u07","isP":false,"hand":"L","order":12,"pos":"CF","contact":53,"power":49,"speed":66},{"id":"u0194","name":"스튜어트 페어차일드","club":"u07","isP":false,"hand":"R","order":13,"pos":"CF","contact":33,"power":38,"speed":57},{"id":"u0195","name":"앙헬 마르티네스","club":"u07","isP":false,"hand":"S","order":14,"pos":"RF","contact":62,"power":73,"speed":67},{"id":"u0196","name":"칼릴 왓슨","club":"u07","isP":false,"hand":"L","order":15,"pos":"RF","contact":58,"power":41,"speed":65},{"id":"u0197","name":"체이스 델로터","club":"u07","isP":false,"hand":"L","order":16,"pos":"DH","contact":72,"power":65,"speed":67},{"id":"u0198","name":"조지 발레라","club":"u07","isP":false,"hand":"L","order":17,"pos":"DH","contact":51,"power":38,"speed":55},{"id":"u0199","name":"태너 바이비","club":"u07","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"커터","v":138,"u":24.2},{"n":"포심","v":151,"u":23.5},{"n":"싱커","v":150,"u":20.8},{"n":"체인지업","v":130,"u":15.4},{"n":"커브","v":126,"u":11.0}]},{"id":"u0200","name":"조이 칸틸로","club":"u07","isP":true,"hand":"L","order":19,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":86,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":32.8},{"n":"커브","v":129,"u":30.7},{"n":"체인지업","v":131,"u":24.4},{"n":"커터","v":140,"u":8.2},{"n":"슬라이더","v":133,"u":4.0}]},{"id":"u0201","name":"개빈 윌리엄스","club":"u07","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":157,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"스위퍼","v":141,"u":28.7},{"n":"포심","v":157,"u":27.3},{"n":"커브","v":133,"u":22.5},{"n":"싱커","v":156,"u":15.6},{"n":"커터","v":149,"u":5.9}]},{"id":"u0202","name":"파커 메식","club":"u07","isP":true,"hand":"L","order":21,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":91,"control":87,"stamina":85,"arsenal":[{"n":"포심","v":152,"u":41.8},{"n":"체인지업","v":138,"u":23.6},{"n":"싱커","v":149,"u":15.0},{"n":"커브","v":128,"u":8.4},{"n":"슬라이더","v":140,"u":6.5}]},{"id":"u0203","name":"슬레이드 세코니","club":"u07","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":79,"control":77,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":26.9},{"n":"커터","v":142,"u":25.6},{"n":"싱커","v":150,"u":20.1},{"n":"커브","v":122,"u":14.8},{"n":"스위퍼","v":134,"u":5.9}]},{"id":"u0204","name":"케이드 스미스","club":"u07","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":157,"stuff":94,"control":90,"stamina":50,"arsenal":[{"n":"포심","v":157,"u":64.4},{"n":"스플리터","v":140,"u":25.2},{"n":"스위퍼","v":138,"u":10.4}]},{"id":"u0205","name":"팀 헤린","club":"u07","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"커브","v":129,"u":30.3},{"n":"슬라이더","v":140,"u":25.3},{"n":"싱커","v":151,"u":24.1},{"n":"포심","v":152,"u":19.8}]},{"id":"u0206","name":"맷 페스타","club":"u07","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":49.3},{"n":"스위퍼","v":134,"u":40.0},{"n":"싱커","v":150,"u":5.9},{"n":"커터","v":147,"u":4.8}]},{"id":"u0207","name":"콜린 홀더먼","club":"u07","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":156,"stuff":90,"control":87,"stamina":45,"arsenal":[{"n":"싱커","v":156,"u":51.0},{"n":"스위퍼","v":136,"u":33.7},{"n":"커브","v":134,"u":10.5},{"n":"포심","v":156,"u":4.7}]},{"id":"u0208","name":"에릭 사브로스키","club":"u07","isP":true,"hand":"L","order":27,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":91,"control":87,"stamina":45,"arsenal":[{"n":"포심","v":151,"u":65.0},{"n":"커브","v":132,"u":18.8},{"n":"슬라이더","v":139,"u":16.2}]},{"id":"u0209","name":"헌터 개디스","club":"u07","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"슬라이더","v":144,"u":49.8},{"n":"포심","v":153,"u":29.5},{"n":"체인지업","v":128,"u":19.9}]},{"id":"u0210","name":"숀 암스트롱","club":"u07","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":30.9},{"n":"스위퍼","v":136,"u":28.0},{"n":"커터","v":145,"u":24.0},{"n":"싱커","v":151,"u":17.0}]},{"id":"u0211","name":"딜런 딩글러","club":"u08","isP":false,"hand":"R","order":0,"pos":"C","contact":59,"power":80,"speed":55},{"id":"u0212","name":"제이크 로저스","club":"u08","isP":false,"hand":"R","order":1,"pos":"C","contact":34,"power":49,"speed":56},{"id":"u0213","name":"스펜서 토켈슨","club":"u08","isP":false,"hand":"R","order":2,"pos":"1B","contact":55,"power":75,"speed":56},{"id":"u0214","name":"에두아르도 발렌시아","club":"u08","isP":false,"hand":"R","order":3,"pos":"1B","contact":89,"power":68,"speed":55},{"id":"u0215","name":"잭 맥킨스트리","club":"u08","isP":false,"hand":"L","order":4,"pos":"2B","contact":45,"power":45,"speed":58},{"id":"u0216","name":"글레이버 토레스","club":"u08","isP":false,"hand":"R","order":5,"pos":"2B","contact":64,"power":57,"speed":55},{"id":"u0217","name":"콜트 키스","club":"u08","isP":false,"hand":"L","order":6,"pos":"3B","contact":63,"power":54,"speed":62},{"id":"u0218","name":"리하오위","club":"u08","isP":false,"hand":"R","order":7,"pos":"3B","contact":65,"power":58,"speed":58},{"id":"u0219","name":"하비에르 바에즈","club":"u08","isP":false,"hand":"R","order":8,"pos":"SS","contact":58,"power":49,"speed":56},{"id":"u0220","name":"케빈 맥고니글","club":"u08","isP":false,"hand":"L","order":9,"pos":"SS","contact":70,"power":64,"speed":68},{"id":"u0221","name":"라일리 그린","club":"u08","isP":false,"hand":"L","order":10,"pos":"LF","contact":70,"power":72,"speed":58},{"id":"u0222","name":"브렛 캘러핸","club":"u08","isP":false,"hand":"L","order":11,"pos":"LF","contact":49,"power":41,"speed":56},{"id":"u0223","name":"맷 비얼링","club":"u08","isP":false,"hand":"R","order":12,"pos":"CF","contact":48,"power":50,"speed":59},{"id":"u0224","name":"맥스 클라크","club":"u08","isP":false,"hand":"L","order":13,"pos":"CF","contact":68,"power":49,"speed":60},{"id":"u0225","name":"웬실 페레즈","club":"u08","isP":false,"hand":"S","order":14,"pos":"RF","contact":39,"power":64,"speed":58},{"id":"u0226","name":"벤 말게리","club":"u08","isP":false,"hand":"R","order":15,"pos":"RF","contact":61,"power":57,"speed":60},{"id":"u0227","name":"자마이 존스","club":"u08","isP":false,"hand":"R","order":16,"pos":"DH","contact":30,"power":45,"speed":55},{"id":"u0228","name":"케리 카펜터","club":"u08","isP":false,"hand":"L","order":17,"pos":"DH","contact":48,"power":74,"speed":55},{"id":"u0229","name":"타릭 스쿠발","club":"u08","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":156,"stuff":90,"control":86,"stamina":85,"arsenal":[{"n":"포심","v":156,"u":38.0},{"n":"체인지업","v":141,"u":25.6},{"n":"싱커","v":156,"u":17.5},{"n":"슬라이더","v":144,"u":13.9},{"n":"커브","v":129,"u":5.0}]},{"id":"u0230","name":"트로이 멜턴","club":"u08","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":155,"stuff":90,"control":86,"stamina":85,"arsenal":[{"n":"포심","v":155,"u":32.8},{"n":"커터","v":148,"u":21.9},{"n":"슬라이더","v":140,"u":17.0},{"n":"체인지업","v":144,"u":11.3},{"n":"싱커","v":154,"u":9.1}]},{"id":"u0231","name":"프람베르 발데스","club":"u08","isP":true,"hand":"L","order":20,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"싱커","v":151,"u":43.9},{"n":"커브","v":126,"u":29.8},{"n":"체인지업","v":143,"u":17.9},{"n":"슬라이더","v":138,"u":4.6},{"n":"포심","v":152,"u":3.8}]},{"id":"u0232","name":"잭 플래허티","club":"u08","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":49.2},{"n":"슬라이더","v":137,"u":24.3},{"n":"커브","v":126,"u":19.4},{"n":"싱커","v":146,"u":4.4},{"n":"체인지업","v":138,"u":2.7}]},{"id":"u0233","name":"카이더 몬테로","club":"u08","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":87,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":152,"u":30.0},{"n":"싱커","v":152,"u":23.0},{"n":"슬라이더","v":138,"u":19.6},{"n":"커브","v":129,"u":13.8},{"n":"체인지업","v":140,"u":13.6}]},{"id":"u0234","name":"켄리 잰슨","club":"u08","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":149,"stuff":88,"control":84,"stamina":50,"arsenal":[{"n":"커터","v":149,"u":82.8},{"n":"슬라이더","v":136,"u":10.5},{"n":"싱커","v":151,"u":6.8}]},{"id":"u0235","name":"타일러 홀턴","club":"u08","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":90,"control":86,"stamina":45,"arsenal":[{"n":"커터","v":141,"u":31.8},{"n":"싱커","v":146,"u":20.4},{"n":"체인지업","v":134,"u":16.5},{"n":"스위퍼","v":129,"u":15.5},{"n":"포심","v":147,"u":12.7}]},{"id":"u0236","name":"카일 피네건","club":"u08","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":83,"control":79,"stamina":45,"arsenal":[{"n":"포심","v":155,"u":51.6},{"n":"스플리터","v":140,"u":31.6},{"n":"슬라이더","v":138,"u":16.8}]},{"id":"u0237","name":"드루 서머스","club":"u08","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"싱커","v":153,"u":41.9},{"n":"포심","v":153,"u":34.1},{"n":"슬라이더","v":134,"u":20.2},{"n":"체인지업","v":142,"u":3.7}]},{"id":"u0238","name":"드류 앤더슨","club":"u08","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":153,"u":40.6},{"n":"체인지업","v":145,"u":31.1},{"n":"커브","v":129,"u":22.0},{"n":"슬라이더","v":142,"u":4.8},{"n":"싱커","v":152,"u":1.6}]},{"id":"u0239","name":"엔마누엘 데 헤이수스","club":"u08","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":152,"u":42.2},{"n":"체인지업","v":141,"u":22.0},{"n":"커터","v":138,"u":16.6},{"n":"싱커","v":152,"u":13.5},{"n":"슬라이더","v":129,"u":5.8}]},{"id":"u0240","name":"제이콥 웨그스팩","club":"u08","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":92,"control":88,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":41.5},{"n":"커터","v":140,"u":32.7},{"n":"체인지업","v":136,"u":19.8},{"n":"커브","v":123,"u":6.0}]},{"id":"u0241","name":"카터 젠슨","club":"u09","isP":false,"hand":"L","order":0,"pos":"C","contact":58,"power":79,"speed":57},{"id":"u0242","name":"루크 메일리","club":"u09","isP":false,"hand":"R","order":1,"pos":"C","contact":33,"power":41,"speed":55},{"id":"u0243","name":"잭 캐글리아논","club":"u09","isP":false,"hand":"L","order":2,"pos":"1B","contact":73,"power":74,"speed":63},{"id":"u0244","name":"비니 파스콴티노","club":"u09","isP":false,"hand":"L","order":3,"pos":"1B","contact":61,"power":71,"speed":60},{"id":"u0245","name":"마이클 매시","club":"u09","isP":false,"hand":"L","order":4,"pos":"2B","contact":68,"power":60,"speed":58},{"id":"u0246","name":"조나단 인디아","club":"u09","isP":false,"hand":"R","order":5,"pos":"2B","contact":35,"power":45,"speed":55},{"id":"u0247","name":"마이켈 가르시아","club":"u09","isP":false,"hand":"R","order":6,"pos":"3B","contact":67,"power":46,"speed":60},{"id":"u0248","name":"닉 로프틴","club":"u09","isP":false,"hand":"R","order":7,"pos":"3B","contact":58,"power":53,"speed":59},{"id":"u0249","name":"바비 위트 주니어","club":"u09","isP":false,"hand":"R","order":8,"pos":"SS","contact":71,"power":66,"speed":95},{"id":"u0250","name":"타일러 톨버트","club":"u09","isP":false,"hand":"R","order":9,"pos":"SS","contact":72,"power":46,"speed":79},{"id":"u0251","name":"아이작 콜린스","club":"u09","isP":false,"hand":"S","order":10,"pos":"LF","contact":50,"power":47,"speed":64},{"id":"u0252","name":"캐머런 미스너","club":"u09","isP":false,"hand":"L","order":11,"pos":"LF","contact":52,"power":38,"speed":58},{"id":"u0253","name":"카일 이즈벨","club":"u09","isP":false,"hand":"L","order":12,"pos":"CF","contact":53,"power":51,"speed":62},{"id":"u0254","name":"레인 토머스","club":"u09","isP":false,"hand":"R","order":13,"pos":"CF","contact":55,"power":61,"speed":63},{"id":"u0255","name":"존 레이브","club":"u09","isP":false,"hand":"L","order":14,"pos":"RF","contact":55,"power":60,"speed":64},{"id":"u0256","name":"스탈링 마르테","club":"u09","isP":false,"hand":"R","order":15,"pos":"RF","contact":59,"power":45,"speed":57},{"id":"u0257","name":"조시 로하스","club":"u09","isP":false,"hand":"L","order":16,"pos":"DH","contact":54,"power":45,"speed":56},{"id":"u0258","name":"살바도르 페레즈","club":"u09","isP":false,"hand":"R","order":17,"pos":"DH","contact":55,"power":69,"speed":56},{"id":"u0259","name":"마이클 와카","club":"u09","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":87,"control":84,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":27.7},{"n":"체인지업","v":130,"u":25.2},{"n":"커터","v":144,"u":14.8},{"n":"싱커","v":150,"u":13.6},{"n":"커브","v":122,"u":9.9}]},{"id":"u0260","name":"세스 루고","club":"u09","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":78,"control":76,"stamina":85,"arsenal":[{"n":"싱커","v":147,"u":19.5},{"n":"커브","v":123,"u":17.3},{"n":"포심","v":148,"u":16.4},{"n":"커터","v":145,"u":15.9},{"n":"스위퍼","v":127,"u":11.4}]},{"id":"u0261","name":"랜디 돕낙","club":"u09","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":86,"control":83,"stamina":85,"arsenal":[{"n":"싱커","v":147,"u":38.6},{"n":"스위퍼","v":133,"u":24.7},{"n":"체인지업","v":136,"u":22.1},{"n":"포심","v":148,"u":9.7},{"n":"슬라이더","v":135,"u":5.0}]},{"id":"u0262","name":"루인더 아빌라","club":"u09","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":155,"stuff":76,"control":74,"stamina":85,"arsenal":[{"n":"싱커","v":155,"u":27.4},{"n":"포심","v":155,"u":26.0},{"n":"슬라이더","v":142,"u":21.7},{"n":"커브","v":134,"u":14.7},{"n":"체인지업","v":144,"u":10.3}]},{"id":"u0263","name":"노아 캐머런","club":"u09","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":24.0},{"n":"커터","v":145,"u":21.1},{"n":"체인지업","v":130,"u":20.0},{"n":"커브","v":131,"u":16.3},{"n":"슬라이더","v":137,"u":13.5}]},{"id":"u0264","name":"루카스 어섹","club":"u09","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":157,"stuff":76,"control":74,"stamina":50,"arsenal":[{"n":"포심","v":157,"u":28.6},{"n":"싱커","v":156,"u":28.1},{"n":"슬라이더","v":136,"u":27.9},{"n":"체인지업","v":144,"u":13.5}]},{"id":"u0265","name":"호세 쿠아스","club":"u09","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":92,"control":88,"stamina":45,"arsenal":[{"n":"싱커","v":148,"u":36.8},{"n":"포심","v":148,"u":32.1},{"n":"스위퍼","v":133,"u":25.8},{"n":"커터","v":142,"u":4.9}]},{"id":"u0266","name":"존 슈라이버","club":"u09","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":151,"u":28.0},{"n":"스위퍼","v":133,"u":27.1},{"n":"싱커","v":150,"u":25.8},{"n":"커터","v":144,"u":12.6},{"n":"체인지업","v":140,"u":6.5}]},{"id":"u0267","name":"대니얼 린치","club":"u09","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":84,"control":80,"stamina":45,"arsenal":[{"n":"싱커","v":151,"u":32.6},{"n":"체인지업","v":138,"u":24.3},{"n":"슬라이더","v":140,"u":19.4},{"n":"포심","v":152,"u":14.6},{"n":"커브","v":132,"u":9.1}]},{"id":"u0268","name":"맷 스트람","club":"u09","isP":true,"hand":"L","order":27,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":67,"control":66,"stamina":45,"arsenal":[{"n":"포심","v":147,"u":38.9},{"n":"슬라이더","v":131,"u":28.0},{"n":"싱커","v":147,"u":14.5},{"n":"체인지업","v":132,"u":11.4},{"n":"커터","v":141,"u":7.3}]},{"id":"u0269","name":"스티븐 크루스","club":"u09","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":159,"stuff":83,"control":79,"stamina":45,"arsenal":[{"n":"포심","v":159,"u":56.2},{"n":"커터","v":151,"u":28.6},{"n":"슬라이더","v":144,"u":14.8}]},{"id":"u0270","name":"알렉스 랭","club":"u09","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":70,"control":68,"stamina":45,"arsenal":[{"n":"슬라이더","v":141,"u":31.4},{"n":"싱커","v":154,"u":23.5},{"n":"체인지업","v":146,"u":21.6},{"n":"커터","v":148,"u":13.3},{"n":"포심","v":154,"u":10.2}]},{"id":"u0271","name":"빅터 카라티니","club":"u10","isP":false,"hand":"S","order":0,"pos":"C","contact":52,"power":53,"speed":55},{"id":"u0272","name":"라이언 제퍼스","club":"u10","isP":false,"hand":"R","order":1,"pos":"C","contact":63,"power":72,"speed":56},{"id":"u0273","name":"코디 클레멘스","club":"u10","isP":false,"hand":"L","order":2,"pos":"1B","contact":58,"power":80,"speed":66},{"id":"u0274","name":"로이스 루이스","club":"u10","isP":false,"hand":"R","order":3,"pos":"1B","contact":54,"power":65,"speed":73},{"id":"u0275","name":"루크 키셜","club":"u10","isP":false,"hand":"R","order":4,"pos":"2B","contact":71,"power":53,"speed":77},{"id":"u0276","name":"올랜도 아르시아","club":"u10","isP":false,"hand":"R","order":5,"pos":"2B","contact":67,"power":41,"speed":55},{"id":"u0277","name":"트리스턴 그레이","club":"u10","isP":false,"hand":"L","order":6,"pos":"3B","contact":53,"power":51,"speed":57},{"id":"u0278","name":"브룩스 리","club":"u10","isP":false,"hand":"S","order":7,"pos":"3B","contact":62,"power":72,"speed":64},{"id":"u0279","name":"라이언 크라이들러","club":"u10","isP":false,"hand":"R","order":8,"pos":"SS","contact":51,"power":55,"speed":59},{"id":"u0280","name":"케일런 컬페퍼","club":"u10","isP":false,"hand":"R","order":9,"pos":"SS","contact":68,"power":49,"speed":56},{"id":"u0281","name":"트레버 라낙","club":"u10","isP":false,"hand":"L","order":10,"pos":"LF","contact":67,"power":62,"speed":57},{"id":"u0282","name":"오스틴 마틴","club":"u10","isP":false,"hand":"R","order":11,"pos":"LF","contact":54,"power":43,"speed":68},{"id":"u0283","name":"워커 젠킨스","club":"u10","isP":false,"hand":"L","order":12,"pos":"CF","contact":54,"power":53,"speed":56},{"id":"u0284","name":"바이런 벅스턴","club":"u10","isP":false,"hand":"R","order":13,"pos":"CF","contact":62,"power":98,"speed":63},{"id":"u0285","name":"맷 월너","club":"u10","isP":false,"hand":"L","order":14,"pos":"RF","contact":35,"power":53,"speed":55},{"id":"u0286","name":"앨런 로든","club":"u10","isP":false,"hand":"L","order":15,"pos":"RF","contact":74,"power":41,"speed":55},{"id":"u0287","name":"조시 벨","club":"u10","isP":false,"hand":"S","order":16,"pos":"DH","contact":63,"power":69,"speed":57},{"id":"u0288","name":"알렉스 잭슨","club":"u10","isP":false,"hand":"R","order":17,"pos":"DH","contact":78,"power":41,"speed":55},{"id":"u0289","name":"베일리 오버","club":"u10","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"체인지업","v":133,"u":33.2},{"n":"포심","v":142,"u":31.4},{"n":"슬라이더","v":133,"u":18.1},{"n":"스위퍼","v":122,"u":12.7},{"n":"싱커","v":143,"u":3.2}]},{"id":"u0290","name":"조 라이언","club":"u10","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":44.3},{"n":"스위퍼","v":129,"u":16.2},{"n":"스플리터","v":141,"u":12.0},{"n":"커브","v":127,"u":11.2},{"n":"싱커","v":150,"u":9.4}]},{"id":"u0291","name":"제비 매튜스","club":"u10","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":80,"control":77,"stamina":85,"arsenal":[{"n":"포심","v":153,"u":35.8},{"n":"슬라이더","v":140,"u":22.8},{"n":"체인지업","v":140,"u":13.2},{"n":"커터","v":146,"u":12.4},{"n":"커브","v":128,"u":11.1}]},{"id":"u0292","name":"타지 브래들리","club":"u10","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":156,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":156,"u":46.6},{"n":"커터","v":144,"u":24.5},{"n":"스플리터","v":147,"u":19.6},{"n":"커브","v":133,"u":9.3}]},{"id":"u0293","name":"코너 프리립","club":"u10","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":80,"control":77,"stamina":85,"arsenal":[{"n":"슬라이더","v":141,"u":29.8},{"n":"포심","v":154,"u":26.4},{"n":"커브","v":134,"u":18.5},{"n":"싱커","v":153,"u":15.3},{"n":"체인지업","v":140,"u":10.0}]},{"id":"u0294","name":"요엔드리스 고메스","club":"u10","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":154,"stuff":86,"control":83,"stamina":50,"arsenal":[{"n":"포심","v":154,"u":46.1},{"n":"스위퍼","v":136,"u":24.1},{"n":"커터","v":148,"u":15.0},{"n":"싱커","v":152,"u":9.0},{"n":"체인지업","v":148,"u":5.7}]},{"id":"u0295","name":"테일러 로저스","club":"u10","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":125,"stuff":82,"control":79,"stamina":45,"arsenal":[{"n":"스위퍼","v":125,"u":49.2},{"n":"싱커","v":148,"u":36.4},{"n":"커터","v":142,"u":13.8}]},{"id":"u0296","name":"트래비스 애덤스","club":"u10","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"체인지업","v":139,"u":24.5},{"n":"포심","v":152,"u":24.3},{"n":"슬라이더","v":140,"u":24.3},{"n":"커터","v":148,"u":20.7},{"n":"싱커","v":151,"u":6.1}]},{"id":"u0297","name":"코디 펀더버크","club":"u10","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"커터","v":149,"u":35.5},{"n":"싱커","v":150,"u":34.7},{"n":"스위퍼","v":131,"u":19.9},{"n":"체인지업","v":143,"u":5.8},{"n":"슬라이더","v":141,"u":4.1}]},{"id":"u0298","name":"앤드루 모리스","club":"u10","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":157,"stuff":82,"control":79,"stamina":45,"arsenal":[{"n":"포심","v":157,"u":44.9},{"n":"커터","v":147,"u":23.2},{"n":"싱커","v":155,"u":11.8},{"n":"체인지업","v":144,"u":10.7},{"n":"스위퍼","v":132,"u":8.0}]},{"id":"u0299","name":"앤서니 반다","club":"u10","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":82,"control":79,"stamina":45,"arsenal":[{"n":"슬라이더","v":136,"u":41.0},{"n":"싱커","v":152,"u":26.6},{"n":"포심","v":152,"u":26.0},{"n":"체인지업","v":140,"u":6.4}]},{"id":"u0300","name":"에릭 오르제","club":"u10","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":76,"control":73,"stamina":45,"arsenal":[{"n":"스플리터","v":134,"u":50.2},{"n":"포심","v":149,"u":26.1},{"n":"슬라이더","v":141,"u":14.3},{"n":"커브","v":132,"u":9.3}]},{"id":"u0301","name":"야이너 디아스","club":"u11","isP":false,"hand":"R","order":0,"pos":"C","contact":72,"power":70,"speed":55},{"id":"u0302","name":"크리스티안 바스케스","club":"u11","isP":false,"hand":"R","order":1,"pos":"C","contact":48,"power":56,"speed":56},{"id":"u0303","name":"크리스천 워커","club":"u11","isP":false,"hand":"R","order":2,"pos":"1B","contact":54,"power":80,"speed":55},{"id":"u0304","name":"라몬테 웨이드","club":"u11","isP":false,"hand":"L","order":3,"pos":"1B","contact":47,"power":53,"speed":55},{"id":"u0305","name":"호세 알투베","club":"u11","isP":false,"hand":"R","order":4,"pos":"2B","contact":61,"power":64,"speed":60},{"id":"u0306","name":"닉 앨런","club":"u11","isP":false,"hand":"R","order":5,"pos":"2B","contact":71,"power":45,"speed":57},{"id":"u0307","name":"이삭 파레데스","club":"u11","isP":false,"hand":"R","order":6,"pos":"3B","contact":65,"power":74,"speed":55},{"id":"u0308","name":"브레이든 슈메이크","club":"u11","isP":false,"hand":"L","order":7,"pos":"3B","contact":63,"power":49,"speed":55},{"id":"u0309","name":"제레미 페냐","club":"u11","isP":false,"hand":"R","order":8,"pos":"SS","contact":69,"power":82,"speed":68},{"id":"u0310","name":"카를로스 코레아","club":"u11","isP":false,"hand":"R","order":9,"pos":"SS","contact":70,"power":49,"speed":56},{"id":"u0311","name":"테일러 트래멀","club":"u11","isP":false,"hand":"L","order":10,"pos":"LF","contact":43,"power":56,"speed":59},{"id":"u0312","name":"조이 로퍼피도","club":"u11","isP":false,"hand":"L","order":11,"pos":"LF","contact":50,"power":41,"speed":56},{"id":"u0313","name":"브라이스 매튜스","club":"u11","isP":false,"hand":"R","order":12,"pos":"CF","contact":46,"power":57,"speed":59},{"id":"u0314","name":"제이크 마이어스","club":"u11","isP":false,"hand":"R","order":13,"pos":"CF","contact":50,"power":49,"speed":56},{"id":"u0315","name":"캠 스미스","club":"u11","isP":false,"hand":"R","order":14,"pos":"RF","contact":49,"power":68,"speed":68},{"id":"u0316","name":"잭 콜","club":"u11","isP":false,"hand":"L","order":15,"pos":"RF","contact":32,"power":49,"speed":55},{"id":"u0317","name":"잭 데젠조","club":"u11","isP":false,"hand":"R","order":16,"pos":"DH","contact":50,"power":41,"speed":56},{"id":"u0318","name":"요르단 알바레즈","club":"u11","isP":false,"hand":"L","order":17,"pos":"DH","contact":81,"power":98,"speed":56},{"id":"u0319","name":"피터 램버트","club":"u11","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":31.5},{"n":"체인지업","v":140,"u":23.7},{"n":"슬라이더","v":138,"u":11.0},{"n":"싱커","v":150,"u":10.2},{"n":"커터","v":147,"u":10.2}]},{"id":"u0320","name":"헌터 브라운","club":"u11","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":155,"stuff":88,"control":84,"stamina":85,"arsenal":[{"n":"싱커","v":154,"u":30.9},{"n":"포심","v":155,"u":30.4},{"n":"커브","v":134,"u":18.0},{"n":"체인지업","v":141,"u":8.9},{"n":"슬라이더","v":146,"u":8.8}]},{"id":"u0321","name":"스펜서 아리게티","club":"u11","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":81,"control":78,"stamina":85,"arsenal":[{"n":"커브","v":123,"u":34.2},{"n":"포심","v":149,"u":28.1},{"n":"스위퍼","v":128,"u":11.6},{"n":"싱커","v":148,"u":10.5},{"n":"체인지업","v":136,"u":8.0}]},{"id":"u0322","name":"마이크 버로우스","club":"u11","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":74,"control":72,"stamina":85,"arsenal":[{"n":"포심","v":153,"u":28.5},{"n":"체인지업","v":140,"u":27.1},{"n":"슬라이더","v":144,"u":16.5},{"n":"커브","v":127,"u":14.4},{"n":"싱커","v":152,"u":13.5}]},{"id":"u0323","name":"이마이 타츠야","club":"u11","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":79,"control":77,"stamina":85,"arsenal":[{"n":"슬라이더","v":139,"u":45.6},{"n":"포심","v":153,"u":44.2},{"n":"싱커","v":152,"u":4.2},{"n":"스플리터","v":136,"u":2.9},{"n":"체인지업","v":140,"u":2.7}]},{"id":"u0324","name":"조시 헤이더","club":"u11","isP":true,"hand":"L","order":23,"role":"RP","cl":true,"arm":"over","velo":153,"stuff":97,"control":94,"stamina":50,"arsenal":[{"n":"싱커","v":153,"u":64.3},{"n":"슬라이더","v":136,"u":35.7}]},{"id":"u0325","name":"스티븐 오커트","club":"u11","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":93,"control":89,"stamina":45,"arsenal":[{"n":"슬라이더","v":130,"u":66.9},{"n":"포심","v":147,"u":27.5},{"n":"싱커","v":145,"u":5.4}]},{"id":"u0326","name":"베넷 수자","club":"u11","isP":true,"hand":"L","order":25,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":74,"control":72,"stamina":45,"arsenal":[{"n":"슬라이더","v":138,"u":67.5},{"n":"포심","v":151,"u":24.4},{"n":"싱커","v":150,"u":8.1}]},{"id":"u0327","name":"브라이언 아브레우","club":"u11","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"슬라이더","v":139,"u":44.5},{"n":"포심","v":154,"u":43.8},{"n":"커터","v":150,"u":11.6}]},{"id":"u0328","name":"A.J. 블루바","club":"u11","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":154,"u":51.4},{"n":"스위퍼","v":136,"u":22.9},{"n":"체인지업","v":138,"u":20.9},{"n":"커터","v":143,"u":4.0}]},{"id":"u0329","name":"브라이언 킹","club":"u11","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":78,"control":75,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":55.1},{"n":"스위퍼","v":131,"u":26.6},{"n":"싱커","v":147,"u":17.2}]},{"id":"u0330","name":"엔옐 데 로스 산토스","club":"u11","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":80,"control":77,"stamina":45,"arsenal":[{"n":"포심","v":153,"u":43.8},{"n":"슬라이더","v":139,"u":30.3},{"n":"체인지업","v":137,"u":25.9}]},{"id":"u0331","name":"타일러 하이네먼","club":"u12","isP":false,"hand":"S","order":0,"pos":"C","contact":43,"power":38,"speed":56},{"id":"u0332","name":"로건 오하피","club":"u12","isP":false,"hand":"R","order":1,"pos":"C","contact":48,"power":50,"speed":55},{"id":"u0333","name":"본 그리섬","club":"u12","isP":false,"hand":"R","order":2,"pos":"1B","contact":59,"power":62,"speed":56},{"id":"u0334","name":"놀란 섀뉴얼","club":"u12","isP":false,"hand":"L","order":3,"pos":"1B","contact":69,"power":52,"speed":56},{"id":"u0335","name":"크리스천 무어","club":"u12","isP":false,"hand":"R","order":4,"pos":"2B","contact":42,"power":45,"speed":56},{"id":"u0336","name":"애덤 프레이저","club":"u12","isP":false,"hand":"L","order":5,"pos":"2B","contact":58,"power":41,"speed":58},{"id":"u0337","name":"덴서 구스만","club":"u12","isP":false,"hand":"R","order":6,"pos":"3B","contact":51,"power":58,"speed":57},{"id":"u0338","name":"요안 몬카다","club":"u12","isP":false,"hand":"S","order":7,"pos":"3B","contact":42,"power":49,"speed":56},{"id":"u0339","name":"오스왈드 페라자","club":"u12","isP":false,"hand":"R","order":8,"pos":"SS","contact":54,"power":51,"speed":68},{"id":"u0340","name":"잭 네토","club":"u12","isP":false,"hand":"R","order":9,"pos":"SS","contact":58,"power":77,"speed":81},{"id":"u0341","name":"웨이드 메클러","club":"u12","isP":false,"hand":"L","order":10,"pos":"LF","contact":76,"power":45,"speed":64},{"id":"u0342","name":"호세 시리","club":"u12","isP":false,"hand":"R","order":11,"pos":"LF","contact":58,"power":59,"speed":65},{"id":"u0343","name":"브라이스 테오도시오","club":"u12","isP":false,"hand":"R","order":12,"pos":"CF","contact":50,"power":38,"speed":60},{"id":"u0344","name":"마이크 트라웃","club":"u12","isP":false,"hand":"R","order":13,"pos":"CF","contact":59,"power":73,"speed":67},{"id":"u0345","name":"조 아델","club":"u12","isP":false,"hand":"R","order":14,"pos":"RF","contact":58,"power":70,"speed":58},{"id":"u0346","name":"조시 로우","club":"u12","isP":false,"hand":"L","order":15,"pos":"RF","contact":48,"power":61,"speed":66},{"id":"u0347","name":"호르헤 솔레어","club":"u12","isP":false,"hand":"R","order":16,"pos":"DH","contact":47,"power":69,"speed":55},{"id":"u0348","name":"닉 매드리갈","club":"u12","isP":false,"hand":"R","order":17,"pos":"DH","contact":68,"power":38,"speed":56},{"id":"u0349","name":"리드 디트머스","club":"u12","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":87,"control":84,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":45.9},{"n":"슬라이더","v":138,"u":32.8},{"n":"커브","v":116,"u":11.0},{"n":"체인지업","v":135,"u":9.3},{"n":"싱커","v":150,"u":1.0}]},{"id":"u0350","name":"왈베르트 우레냐","club":"u12","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":158,"stuff":89,"control":85,"stamina":85,"arsenal":[{"n":"체인지업","v":146,"u":34.4},{"n":"싱커","v":158,"u":33.1},{"n":"포심","v":158,"u":18.5},{"n":"스위퍼","v":140,"u":14.0}]},{"id":"u0351","name":"호세 소리아노","club":"u12","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":156,"stuff":88,"control":84,"stamina":85,"arsenal":[{"n":"싱커","v":155,"u":29.9},{"n":"커브","v":137,"u":25.6},{"n":"포심","v":156,"u":20.9},{"n":"스플리터","v":149,"u":18.8},{"n":"슬라이더","v":145,"u":4.8}]},{"id":"u0352","name":"그레이슨 로드리게스","club":"u12","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":155,"stuff":74,"control":72,"stamina":85,"arsenal":[{"n":"포심","v":155,"u":51.1},{"n":"체인지업","v":134,"u":26.4},{"n":"커브","v":130,"u":11.8},{"n":"슬라이더","v":137,"u":10.7}]},{"id":"u0353","name":"라이언 존슨","club":"u12","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":79,"control":76,"stamina":85,"arsenal":[{"n":"커터","v":144,"u":38.7},{"n":"스위퍼","v":130,"u":23.5},{"n":"스플리터","v":136,"u":20.6},{"n":"싱커","v":149,"u":17.0}]},{"id":"u0354","name":"벤 조이스","club":"u12","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":163,"stuff":83,"control":80,"stamina":50,"arsenal":[{"n":"포심","v":163,"u":67.2},{"n":"싱커","v":153,"u":23.9},{"n":"슬라이더","v":139,"u":8.9}]},{"id":"u0355","name":"샘 바크먼","club":"u12","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":158,"stuff":80,"control":77,"stamina":45,"arsenal":[{"n":"슬라이더","v":142,"u":51.4},{"n":"싱커","v":159,"u":30.1},{"n":"체인지업","v":148,"u":14.5},{"n":"포심","v":158,"u":3.5}]},{"id":"u0356","name":"체이스 실세스","club":"u12","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":90,"control":87,"stamina":45,"arsenal":[{"n":"포심","v":154,"u":42.0},{"n":"스플리터","v":142,"u":24.0},{"n":"스위퍼","v":138,"u":21.3},{"n":"싱커","v":154,"u":12.8}]},{"id":"u0357","name":"미치 패리스","club":"u12","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":44.8},{"n":"체인지업","v":127,"u":25.5},{"n":"커터","v":143,"u":15.7},{"n":"슬라이더","v":131,"u":13.9}]},{"id":"u0358","name":"라이언 제퍼잔","club":"u12","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":157,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"스위퍼","v":138,"u":39.6},{"n":"포심","v":157,"u":32.6},{"n":"싱커","v":155,"u":15.8},{"n":"슬라이더","v":143,"u":9.9},{"n":"커브","v":136,"u":2.2}]},{"id":"u0359","name":"브렌트 수터","club":"u12","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":141,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"싱커","v":143,"u":34.3},{"n":"체인지업","v":123,"u":27.2},{"n":"포심","v":141,"u":25.9},{"n":"슬라이더","v":126,"u":12.6}]},{"id":"u0360","name":"호세 페르민","club":"u12","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":85,"control":81,"stamina":45,"arsenal":[{"n":"슬라이더","v":146,"u":58.4},{"n":"싱커","v":155,"u":29.9},{"n":"포심","v":155,"u":7.0},{"n":"체인지업","v":150,"u":4.7}]},{"id":"u0361","name":"요나 하임","club":"u13","isP":false,"hand":"S","order":0,"pos":"C","contact":46,"power":67,"speed":55},{"id":"u0362","name":"브라이언 서븐","club":"u13","isP":false,"hand":"R","order":1,"pos":"C","contact":38,"power":57,"speed":55},{"id":"u0363","name":"닉 커츠","club":"u13","isP":false,"hand":"L","order":2,"pos":"1B","contact":63,"power":86,"speed":63},{"id":"u0364","name":"토미 화이트","club":"u13","isP":false,"hand":"R","order":3,"pos":"1B","contact":62,"power":49,"speed":55},{"id":"u0365","name":"도너번 월튼","club":"u13","isP":false,"hand":"L","order":4,"pos":"2B","contact":53,"power":60,"speed":58},{"id":"u0366","name":"제프 맥닐","club":"u13","isP":false,"hand":"L","order":5,"pos":"2B","contact":65,"power":52,"speed":64},{"id":"u0367","name":"잭 겔로프","club":"u13","isP":false,"hand":"R","order":6,"pos":"3B","contact":63,"power":83,"speed":73},{"id":"u0368","name":"맥스 먼시","club":"u13","isP":false,"hand":"R","order":7,"pos":"3B","contact":55,"power":63,"speed":58},{"id":"u0369","name":"알리카 윌리엄스","club":"u13","isP":false,"hand":"R","order":8,"pos":"SS","contact":67,"power":48,"speed":57},{"id":"u0370","name":"제이콥 윌슨","club":"u13","isP":false,"hand":"R","order":9,"pos":"SS","contact":66,"power":57,"speed":59},{"id":"u0371","name":"타일러 소더스트롬","club":"u13","isP":false,"hand":"L","order":10,"pos":"LF","contact":59,"power":77,"speed":57},{"id":"u0372","name":"카를로스 코르테스","club":"u13","isP":false,"hand":"L","order":11,"pos":"LF","contact":61,"power":56,"speed":57},{"id":"u0373","name":"덴젤 클라크","club":"u13","isP":false,"hand":"R","order":12,"pos":"CF","contact":33,"power":38,"speed":59},{"id":"u0374","name":"헨리 볼트","club":"u13","isP":false,"hand":"R","order":13,"pos":"CF","contact":69,"power":59,"speed":78},{"id":"u0375","name":"로런스 버틀러","club":"u13","isP":false,"hand":"L","order":14,"pos":"RF","contact":57,"power":63,"speed":66},{"id":"u0376","name":"콜비 토머스","club":"u13","isP":false,"hand":"R","order":15,"pos":"RF","contact":46,"power":53,"speed":56},{"id":"u0377","name":"브렌트 루커","club":"u13","isP":false,"hand":"R","order":16,"pos":"DH","contact":46,"power":75,"speed":57},{"id":"u0378","name":"셰이 랭겔리어스","club":"u13","isP":false,"hand":"R","order":17,"pos":"DH","contact":65,"power":87,"speed":58},{"id":"u0379","name":"제프리 스프링스","club":"u13","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":73,"control":71,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":43.3},{"n":"체인지업","v":128,"u":25.0},{"n":"슬라이더","v":136,"u":21.8},{"n":"스위퍼","v":125,"u":5.8},{"n":"커터","v":141,"u":4.2}]},{"id":"u0380","name":"J.T. 긴","club":"u13","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"싱커","v":150,"u":36.8},{"n":"체인지업","v":141,"u":20.0},{"n":"커터","v":145,"u":16.2},{"n":"슬라이더","v":138,"u":12.8},{"n":"포심","v":150,"u":11.3}]},{"id":"u0381","name":"제이콥 로페스","club":"u13","isP":true,"hand":"L","order":20,"role":"SP","cl":false,"arm":"over","velo":145,"stuff":77,"control":74,"stamina":85,"arsenal":[{"n":"포심","v":145,"u":34.6},{"n":"슬라이더","v":122,"u":34.0},{"n":"커터","v":139,"u":19.9},{"n":"체인지업","v":133,"u":8.7},{"n":"싱커","v":144,"u":2.8}]},{"id":"u0382","name":"잭 퍼킨스","club":"u13","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":74,"control":71,"stamina":85,"arsenal":[{"n":"포심","v":154,"u":29.4},{"n":"스위퍼","v":139,"u":28.2},{"n":"체인지업","v":144,"u":18.9},{"n":"커터","v":149,"u":15.2},{"n":"싱커","v":153,"u":5.5}]},{"id":"u0383","name":"게이지 점프","club":"u13","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":155,"stuff":77,"control":74,"stamina":85,"arsenal":[{"n":"포심","v":155,"u":46.2},{"n":"슬라이더","v":140,"u":22.7},{"n":"커브","v":132,"u":10.6},{"n":"체인지업","v":141,"u":9.3},{"n":"스위퍼","v":135,"u":5.8}]},{"id":"u0384","name":"호건 해리스","club":"u13","isP":true,"hand":"L","order":23,"role":"RP","cl":true,"arm":"over","velo":153,"stuff":87,"control":84,"stamina":50,"arsenal":[{"n":"포심","v":153,"u":61.7},{"n":"커브","v":119,"u":26.6},{"n":"슬라이더","v":138,"u":6.2},{"n":"체인지업","v":135,"u":4.0}]},{"id":"u0385","name":"엘비스 알바라도","club":"u13","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":159,"stuff":85,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":159,"u":59.1},{"n":"슬라이더","v":142,"u":19.7},{"n":"싱커","v":157,"u":14.7},{"n":"스플리터","v":141,"u":6.5}]},{"id":"u0386","name":"호세 수아레스","club":"u13","isP":true,"hand":"L","order":25,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":76,"control":73,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":36.3},{"n":"슬라이더","v":131,"u":26.2},{"n":"체인지업","v":133,"u":24.1},{"n":"싱커","v":147,"u":9.7},{"n":"스위퍼","v":126,"u":3.0}]},{"id":"u0387","name":"저스틴 스터너","club":"u13","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":73,"control":71,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":39.5},{"n":"커터","v":143,"u":30.9},{"n":"스위퍼","v":131,"u":29.6}]},{"id":"u0388","name":"마크 라이터","club":"u13","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"스플리터","v":136,"u":32.8},{"n":"싱커","v":148,"u":26.1},{"n":"커브","v":119,"u":19.2},{"n":"포심","v":148,"u":11.6},{"n":"커터","v":144,"u":9.3}]},{"id":"u0389","name":"루이스 메디나","club":"u13","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":157,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"포심","v":157,"u":29.0},{"n":"싱커","v":157,"u":26.2},{"n":"슬라이더","v":139,"u":16.8},{"n":"체인지업","v":145,"u":14.9},{"n":"커브","v":131,"u":13.1}]},{"id":"u0390","name":"스콧 발로우","club":"u13","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":143,"stuff":72,"control":70,"stamina":45,"arsenal":[{"n":"스위퍼","v":127,"u":35.5},{"n":"커브","v":123,"u":34.3},{"n":"싱커","v":143,"u":13.3},{"n":"포심","v":143,"u":13.1},{"n":"슬라이더","v":133,"u":4.0}]},{"id":"u0391","name":"칼 랄리","club":"u14","isP":false,"hand":"S","order":0,"pos":"C","contact":40,"power":79,"speed":57},{"id":"u0392","name":"미치 가버","club":"u14","isP":false,"hand":"R","order":1,"pos":"C","contact":38,"power":53,"speed":56},{"id":"u0393","name":"패트릭 위즈덤","club":"u14","isP":false,"hand":"R","order":2,"pos":"1B","contact":30,"power":41,"speed":55},{"id":"u0394","name":"조시 네일러","club":"u14","isP":false,"hand":"L","order":3,"pos":"1B","contact":64,"power":53,"speed":88},{"id":"u0395","name":"콜 영","club":"u14","isP":false,"hand":"L","order":4,"pos":"2B","contact":60,"power":62,"speed":59},{"id":"u0396","name":"마이클 아로요","club":"u14","isP":false,"hand":"R","order":5,"pos":"2B","contact":95,"power":41,"speed":57},{"id":"u0397","name":"웨스턴 윌슨","club":"u14","isP":false,"hand":"R","order":6,"pos":"3B","contact":43,"power":49,"speed":60},{"id":"u0398","name":"브렌던 도노반","club":"u14","isP":false,"hand":"L","order":7,"pos":"3B","contact":69,"power":49,"speed":56},{"id":"u0399","name":"콜트 에머슨","club":"u14","isP":false,"hand":"L","order":8,"pos":"SS","contact":43,"power":64,"speed":58},{"id":"u0400","name":"J.P. 크로포드","club":"u14","isP":false,"hand":"L","order":9,"pos":"SS","contact":52,"power":65,"speed":56},{"id":"u0401","name":"랜디 아로자레나","club":"u14","isP":false,"hand":"R","order":10,"pos":"LF","contact":71,"power":76,"speed":84},{"id":"u0402","name":"라자로 몬테스","club":"u14","isP":false,"hand":"L","order":11,"pos":"LF","contact":49,"power":53,"speed":55},{"id":"u0403","name":"빅터 로블레스","club":"u14","isP":false,"hand":"R","order":12,"pos":"CF","contact":63,"power":38,"speed":66},{"id":"u0404","name":"훌리오 로드리게스","club":"u14","isP":false,"hand":"R","order":13,"pos":"CF","contact":60,"power":71,"speed":79},{"id":"u0405","name":"코너 조","club":"u14","isP":false,"hand":"R","order":14,"pos":"RF","contact":39,"power":41,"speed":57},{"id":"u0406","name":"루크 레일리","club":"u14","isP":false,"hand":"L","order":15,"pos":"RF","contact":53,"power":73,"speed":56},{"id":"u0407","name":"롭 레프스나이더","club":"u14","isP":false,"hand":"R","order":16,"pos":"DH","contact":30,"power":53,"speed":55},{"id":"u0408","name":"도미닉 캔존","club":"u14","isP":false,"hand":"L","order":17,"pos":"DH","contact":65,"power":73,"speed":57},{"id":"u0409","name":"조지 커비","club":"u14","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":156,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":156,"u":28.4},{"n":"스위퍼","v":141,"u":28.3},{"n":"싱커","v":156,"u":20.9},{"n":"커브","v":135,"u":10.2},{"n":"체인지업","v":143,"u":5.4}]},{"id":"u0410","name":"로건 길버트","club":"u14","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":155,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":155,"u":39.8},{"n":"슬라이더","v":140,"u":25.0},{"n":"스플리터","v":132,"u":15.0},{"n":"체인지업","v":138,"u":7.2},{"n":"스위퍼","v":131,"u":7.2}]},{"id":"u0411","name":"브라이스 밀러","club":"u14","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"포심","v":154,"u":39.5},{"n":"스플리터","v":136,"u":23.4},{"n":"슬라이더","v":140,"u":11.4},{"n":"싱커","v":153,"u":8.6},{"n":"스위퍼","v":135,"u":7.2}]},{"id":"u0412","name":"브라이언 우","club":"u14","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":155,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":155,"u":47.2},{"n":"싱커","v":154,"u":19.1},{"n":"슬라이더","v":140,"u":13.4},{"n":"스위퍼","v":136,"u":11.6},{"n":"체인지업","v":144,"u":6.3}]},{"id":"u0413","name":"에머슨 핸콕","club":"u14","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":86,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":154,"u":39.5},{"n":"싱커","v":153,"u":23.4},{"n":"스위퍼","v":124,"u":16.1},{"n":"커터","v":138,"u":11.6},{"n":"체인지업","v":140,"u":5.0}]},{"id":"u0414","name":"안드레스 무뇨스","club":"u14","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":161,"stuff":83,"control":80,"stamina":50,"arsenal":[{"n":"포심","v":161,"u":42.9},{"n":"슬라이더","v":140,"u":42.4},{"n":"싱커","v":159,"u":7.8},{"n":"체인지업","v":150,"u":6.9}]},{"id":"u0415","name":"호세 A. 페러","club":"u14","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":157,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"싱커","v":157,"u":68.9},{"n":"체인지업","v":141,"u":18.0},{"n":"슬라이더","v":142,"u":12.5}]},{"id":"u0416","name":"마이클 루커","club":"u14","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":76,"control":74,"stamina":45,"arsenal":[{"n":"포심","v":155,"u":33.0},{"n":"커브","v":132,"u":31.2},{"n":"커터","v":144,"u":21.7},{"n":"싱커","v":154,"u":12.3}]},{"id":"u0417","name":"게이브 스파이어","club":"u14","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":89,"control":86,"stamina":45,"arsenal":[{"n":"포심","v":154,"u":40.3},{"n":"싱커","v":153,"u":33.4},{"n":"슬라이더","v":136,"u":25.6}]},{"id":"u0418","name":"쿠퍼 크리스웰","club":"u14","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"싱커","v":146,"u":28.5},{"n":"체인지업","v":137,"u":26.5},{"n":"커터","v":140,"u":19.8},{"n":"스위퍼","v":126,"u":17.8},{"n":"포심","v":146,"u":6.9}]},{"id":"u0419","name":"에두아르드 바자르도","club":"u14","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"싱커","v":154,"u":61.5},{"n":"스위퍼","v":135,"u":34.2},{"n":"포심","v":154,"u":2.3},{"n":"스플리터","v":146,"u":2.0}]},{"id":"u0420","name":"맷 브래시","club":"u14","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":140,"stuff":97,"control":95,"stamina":45,"arsenal":[{"n":"슬라이더","v":140,"u":59.5},{"n":"싱커","v":157,"u":21.0},{"n":"체인지업","v":146,"u":13.4}]},{"id":"u0421","name":"카일 히가시오카","club":"u15","isP":false,"hand":"R","order":0,"pos":"C","contact":51,"power":64,"speed":55},{"id":"u0422","name":"대니 잰슨","club":"u15","isP":false,"hand":"R","order":1,"pos":"C","contact":47,"power":65,"speed":56},{"id":"u0423","name":"조시 스미스","club":"u15","isP":false,"hand":"L","order":2,"pos":"1B","contact":50,"power":41,"speed":58},{"id":"u0424","name":"제이크 버거","club":"u15","isP":false,"hand":"R","order":3,"pos":"1B","contact":54,"power":79,"speed":59},{"id":"u0425","name":"니키 로페즈","club":"u15","isP":false,"hand":"L","order":4,"pos":"2B","contact":69,"power":40,"speed":60},{"id":"u0426","name":"저스틴 포스큐","club":"u15","isP":false,"hand":"R","order":5,"pos":"2B","contact":67,"power":63,"speed":55},{"id":"u0427","name":"코디 프리먼","club":"u15","isP":false,"hand":"R","order":6,"pos":"3B","contact":60,"power":41,"speed":56},{"id":"u0428","name":"조시 영","club":"u15","isP":false,"hand":"R","order":7,"pos":"3B","contact":76,"power":64,"speed":56},{"id":"u0429","name":"코리 시거","club":"u15","isP":false,"hand":"L","order":8,"pos":"SS","contact":54,"power":82,"speed":57},{"id":"u0430","name":"에제키엘 듀란","club":"u15","isP":false,"hand":"R","order":9,"pos":"SS","contact":64,"power":63,"speed":68},{"id":"u0431","name":"와이엇 랭포드","club":"u15","isP":false,"hand":"R","order":10,"pos":"LF","contact":57,"power":73,"speed":72},{"id":"u0432","name":"알레한드로 오수나","club":"u15","isP":false,"hand":"L","order":11,"pos":"LF","contact":64,"power":40,"speed":60},{"id":"u0433","name":"캠 콜리","club":"u15","isP":false,"hand":"R","order":12,"pos":"CF","contact":48,"power":41,"speed":56},{"id":"u0434","name":"에반 카터","club":"u15","isP":false,"hand":"L","order":13,"pos":"CF","contact":44,"power":52,"speed":74},{"id":"u0435","name":"브랜든 니모","club":"u15","isP":false,"hand":"L","order":14,"pos":"RF","contact":64,"power":58,"speed":63},{"id":"u0436","name":"앤드류 맥커친","club":"u15","isP":false,"hand":"R","order":15,"pos":"RF","contact":43,"power":41,"speed":55},{"id":"u0437","name":"작 피더슨","club":"u15","isP":false,"hand":"L","order":16,"pos":"DH","contact":56,"power":81,"speed":57},{"id":"u0438","name":"엘리아스 디아스","club":"u15","isP":false,"hand":"R","order":17,"pos":"DH","contact":56,"power":55,"speed":55},{"id":"u0439","name":"맥켄지 고어","club":"u15","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":81,"control":78,"stamina":85,"arsenal":[{"n":"포심","v":153,"u":47.4},{"n":"커브","v":131,"u":18.1},{"n":"체인지업","v":139,"u":13.1},{"n":"슬라이더","v":138,"u":9.9},{"n":"커터","v":145,"u":6.2}]},{"id":"u0440","name":"제이콥 디그롬","club":"u15","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":157,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"포심","v":157,"u":42.1},{"n":"슬라이더","v":147,"u":34.3},{"n":"체인지업","v":144,"u":13.6},{"n":"커브","v":130,"u":6.7},{"n":"싱커","v":155,"u":3.3}]},{"id":"u0441","name":"네이선 이볼디","club":"u15","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"스플리터","v":142,"u":37.4},{"n":"커브","v":123,"u":22.2},{"n":"커터","v":145,"u":19.0},{"n":"포심","v":152,"u":13.8},{"n":"싱커","v":150,"u":6.8}]},{"id":"u0442","name":"쿠마 라커","club":"u15","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"슬라이더","v":134,"u":37.6},{"n":"싱커","v":152,"u":29.5},{"n":"포심","v":152,"u":14.7},{"n":"커터","v":145,"u":14.1},{"n":"체인지업","v":143,"u":3.2}]},{"id":"u0443","name":"칼 콴트릴","club":"u15","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":90,"control":86,"stamina":85,"arsenal":[{"n":"싱커","v":151,"u":25.2},{"n":"포심","v":151,"u":24.3},{"n":"스플리터","v":136,"u":22.7},{"n":"커터","v":143,"u":19.8},{"n":"커브","v":127,"u":4.3}]},{"id":"u0444","name":"제이콥 래츠","club":"u15","isP":true,"hand":"L","order":23,"role":"RP","cl":true,"arm":"over","velo":153,"stuff":93,"control":89,"stamina":50,"arsenal":[{"n":"포심","v":153,"u":55.6},{"n":"체인지업","v":139,"u":20.1},{"n":"슬라이더","v":138,"u":16.9},{"n":"커브","v":130,"u":7.4}]},{"id":"u0445","name":"타일러 알렉산더","club":"u15","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"체인지업","v":136,"u":23.2},{"n":"커터","v":142,"u":21.2},{"n":"싱커","v":147,"u":19.2},{"n":"스위퍼","v":129,"u":18.4},{"n":"포심","v":148,"u":18.0}]},{"id":"u0446","name":"제이콥 주니스","club":"u15","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"스위퍼","v":132,"u":42.6},{"n":"체인지업","v":140,"u":20.2},{"n":"포심","v":149,"u":19.3},{"n":"싱커","v":148,"u":17.9}]},{"id":"u0447","name":"페이턴 그레이","club":"u15","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":85,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":41.7},{"n":"체인지업","v":134,"u":39.7},{"n":"슬라이더","v":139,"u":18.5}]},{"id":"u0448","name":"콜 윈","club":"u15","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":76,"control":74,"stamina":45,"arsenal":[{"n":"포심","v":154,"u":31.6},{"n":"커터","v":147,"u":28.6},{"n":"슬라이더","v":138,"u":23.8},{"n":"스플리터","v":141,"u":14.4}]},{"id":"u0449","name":"제일런 빅스","club":"u15","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":50.9},{"n":"체인지업","v":141,"u":40.0},{"n":"커터","v":131,"u":9.1}]},{"id":"u0450","name":"로비 알스트롬","club":"u15","isP":true,"hand":"L","order":29,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":74,"control":71,"stamina":45,"arsenal":[{"n":"포심","v":152,"u":32.6},{"n":"슬라이더","v":138,"u":25.8},{"n":"싱커","v":152,"u":22.2},{"n":"체인지업","v":140,"u":15.7},{"n":"커브","v":130,"u":3.7}]},{"id":"u0451","name":"샌디 레온","club":"u16","isP":false,"hand":"S","order":0,"pos":"C","contact":30,"power":38,"speed":55},{"id":"u0452","name":"션 머피","club":"u16","isP":false,"hand":"R","order":1,"pos":"C","contact":40,"power":49,"speed":55},{"id":"u0453","name":"맷 올슨","club":"u16","isP":false,"hand":"L","order":2,"pos":"1B","contact":61,"power":95,"speed":59},{"id":"u0454","name":"로우디 텔레즈","club":"u16","isP":false,"hand":"L","order":3,"pos":"1B","contact":46,"power":41,"speed":55},{"id":"u0455","name":"루크 윌리엄스","club":"u16","isP":false,"hand":"R","order":4,"pos":"2B","contact":59,"power":38,"speed":55},{"id":"u0456","name":"아지 알비스","club":"u16","isP":false,"hand":"S","order":5,"pos":"2B","contact":57,"power":68,"speed":59},{"id":"u0457","name":"카일 파머","club":"u16","isP":false,"hand":"R","order":6,"pos":"3B","contact":52,"power":38,"speed":55},{"id":"u0458","name":"오스틴 라일리","club":"u16","isP":false,"hand":"R","order":7,"pos":"3B","contact":51,"power":65,"speed":65},{"id":"u0459","name":"김하성","club":"u16","isP":false,"hand":"R","order":8,"pos":"SS","contact":30,"power":38,"speed":57},{"id":"u0460","name":"호르헤 마테오","club":"u16","isP":false,"hand":"R","order":9,"pos":"SS","contact":58,"power":51,"speed":66},{"id":"u0461","name":"마우리시오 듀본","club":"u16","isP":false,"hand":"R","order":10,"pos":"LF","contact":69,"power":55,"speed":66},{"id":"u0462","name":"마이크 야스트렘스키","club":"u16","isP":false,"hand":"L","order":11,"pos":"LF","contact":53,"power":57,"speed":56},{"id":"u0463","name":"마이클 해리스 2세","club":"u16","isP":false,"hand":"L","order":12,"pos":"CF","contact":75,"power":76,"speed":68},{"id":"u0464","name":"브루어 히클런","club":"u16","isP":false,"hand":"R","order":13,"pos":"CF","contact":63,"power":38,"speed":55},{"id":"u0465","name":"로날드 아쿠냐 주니어","club":"u16","isP":false,"hand":"R","order":14,"pos":"RF","contact":63,"power":80,"speed":78},{"id":"u0466","name":"일라이 화이트","club":"u16","isP":false,"hand":"R","order":15,"pos":"RF","contact":56,"power":54,"speed":59},{"id":"u0467","name":"도미닉 스미스","club":"u16","isP":false,"hand":"L","order":16,"pos":"DH","contact":62,"power":57,"speed":55},{"id":"u0468","name":"드레이크 볼드윈","club":"u16","isP":false,"hand":"L","order":17,"pos":"DH","contact":71,"power":79,"speed":58},{"id":"u0469","name":"마르틴 페레스","club":"u16","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":145,"stuff":89,"control":85,"stamina":85,"arsenal":[{"n":"싱커","v":144,"u":35.4},{"n":"체인지업","v":131,"u":31.0},{"n":"커터","v":137,"u":22.0},{"n":"커브","v":123,"u":7.2},{"n":"포심","v":145,"u":4.4}]},{"id":"u0470","name":"크리스 세일","club":"u16","isP":true,"hand":"L","order":19,"role":"SP","cl":false,"arm":"over","velo":155,"stuff":93,"control":89,"stamina":85,"arsenal":[{"n":"포심","v":155,"u":41.4},{"n":"슬라이더","v":128,"u":39.9},{"n":"체인지업","v":142,"u":10.3},{"n":"싱커","v":154,"u":8.4}]},{"id":"u0471","name":"그랜트 홈즈","club":"u16","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":87,"control":83,"stamina":85,"arsenal":[{"n":"슬라이더","v":137,"u":36.2},{"n":"포심","v":152,"u":28.3},{"n":"싱커","v":150,"u":12.5},{"n":"커터","v":148,"u":8.1},{"n":"커브","v":133,"u":7.7}]},{"id":"u0472","name":"브라이스 엘더","club":"u16","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"싱커","v":146,"u":27.9},{"n":"포심","v":149,"u":22.4},{"n":"슬라이더","v":134,"u":22.4},{"n":"커터","v":142,"u":15.0},{"n":"체인지업","v":138,"u":12.3}]},{"id":"u0473","name":"레이날도 로페스","club":"u16","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":81,"control":78,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":53.9},{"n":"슬라이더","v":136,"u":31.1},{"n":"커브","v":120,"u":10.8},{"n":"체인지업","v":136,"u":4.2}]},{"id":"u0474","name":"레이셀 이글레시아스","club":"u16","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":152,"stuff":91,"control":87,"stamina":50,"arsenal":[{"n":"포심","v":152,"u":36.7},{"n":"체인지업","v":142,"u":35.8},{"n":"싱커","v":152,"u":20.1},{"n":"슬라이더","v":133,"u":7.5}]},{"id":"u0475","name":"디디에르 푸엔테스","club":"u16","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":157,"stuff":92,"control":88,"stamina":45,"arsenal":[{"n":"포심","v":157,"u":68.8},{"n":"슬라이더","v":137,"u":24.0},{"n":"스플리터","v":143,"u":6.7}]},{"id":"u0476","name":"타일러 킨리","club":"u16","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"슬라이더","v":140,"u":67.0},{"n":"커브","v":134,"u":16.4},{"n":"포심","v":152,"u":15.2}]},{"id":"u0477","name":"딜런 리","club":"u16","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"슬라이더","v":134,"u":52.1},{"n":"포심","v":150,"u":31.8},{"n":"체인지업","v":138,"u":16.1}]},{"id":"u0478","name":"빅터 메데로스","club":"u16","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":157,"stuff":87,"control":83,"stamina":45,"arsenal":[{"n":"커터","v":148,"u":46.4},{"n":"포심","v":157,"u":23.5},{"n":"싱커","v":155,"u":13.0},{"n":"스플리터","v":148,"u":12.8},{"n":"스위퍼","v":134,"u":3.9}]},{"id":"u0479","name":"로베르트 수아레스","club":"u16","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":159,"stuff":97,"control":94,"stamina":45,"arsenal":[{"n":"포심","v":159,"u":48.0},{"n":"체인지업","v":146,"u":31.6},{"n":"커터","v":155,"u":14.2},{"n":"싱커","v":158,"u":6.2}]},{"id":"u0480","name":"딜런 닷","club":"u16","isP":true,"hand":"L","order":29,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":91,"control":87,"stamina":45,"arsenal":[{"n":"싱커","v":151,"u":60.1},{"n":"커터","v":140,"u":35.2},{"n":"슬라이더","v":133,"u":4.6}]},{"id":"u0481","name":"조 맥","club":"u17","isP":false,"hand":"L","order":0,"pos":"C","contact":56,"power":68,"speed":55},{"id":"u0482","name":"브라이언 나바레토","club":"u17","isP":false,"hand":"R","order":1,"pos":"C","contact":30,"power":41,"speed":55},{"id":"u0483","name":"코너 노비","club":"u17","isP":false,"hand":"R","order":2,"pos":"1B","contact":47,"power":52,"speed":62},{"id":"u0484","name":"크리스토퍼 모렐","club":"u17","isP":false,"hand":"R","order":3,"pos":"1B","contact":34,"power":38,"speed":56},{"id":"u0485","name":"제러드 서나","club":"u17","isP":false,"hand":"R","order":4,"pos":"2B","contact":50,"power":38,"speed":55},{"id":"u0486","name":"재비어 에드워즈","club":"u17","isP":false,"hand":"S","order":5,"pos":"2B","contact":70,"power":47,"speed":78},{"id":"u0487","name":"레오 히메네즈","club":"u17","isP":false,"hand":"R","order":6,"pos":"3B","contact":45,"power":45,"speed":56},{"id":"u0488","name":"그레이엄 폴리","club":"u17","isP":false,"hand":"L","order":7,"pos":"3B","contact":49,"power":52,"speed":56},{"id":"u0489","name":"하비에르 사노하","club":"u17","isP":false,"hand":"R","order":8,"pos":"SS","contact":75,"power":55,"speed":67},{"id":"u0490","name":"오토 로페즈","club":"u17","isP":false,"hand":"R","order":9,"pos":"SS","contact":78,"power":54,"speed":92},{"id":"u0491","name":"에리베르토 에르난데스","club":"u17","isP":false,"hand":"R","order":10,"pos":"LF","contact":54,"power":81,"speed":69},{"id":"u0492","name":"카일 스타워스","club":"u17","isP":false,"hand":"L","order":11,"pos":"LF","contact":58,"power":77,"speed":56},{"id":"u0493","name":"제이콥 마시","club":"u17","isP":false,"hand":"L","order":12,"pos":"CF","contact":55,"power":54,"speed":80},{"id":"u0494","name":"에스테우리 루이즈","club":"u17","isP":false,"hand":"R","order":13,"pos":"CF","contact":51,"power":50,"speed":92},{"id":"u0495","name":"그리핀 코나인","club":"u17","isP":false,"hand":"L","order":14,"pos":"RF","contact":65,"power":83,"speed":59},{"id":"u0496","name":"오웬 케이시","club":"u17","isP":false,"hand":"L","order":15,"pos":"RF","contact":52,"power":67,"speed":60},{"id":"u0497","name":"아구스틴 라미레스","club":"u17","isP":false,"hand":"R","order":16,"pos":"DH","contact":56,"power":53,"speed":59},{"id":"u0498","name":"리암 힉스","club":"u17","isP":false,"hand":"L","order":17,"pos":"DH","contact":71,"power":69,"speed":58},{"id":"u0499","name":"샌디 알칸타라","club":"u17","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":157,"stuff":85,"control":81,"stamina":85,"arsenal":[{"n":"싱커","v":157,"u":26.3},{"n":"체인지업","v":146,"u":20.7},{"n":"포심","v":157,"u":18.0},{"n":"커터","v":145,"u":15.0},{"n":"스위퍼","v":135,"u":8.8}]},{"id":"u0500","name":"에우리 페레스","club":"u17","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":158,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":158,"u":37.0},{"n":"싱커","v":157,"u":17.7},{"n":"슬라이더","v":142,"u":17.4},{"n":"스위퍼","v":135,"u":13.0},{"n":"체인지업","v":145,"u":8.6}]},{"id":"u0501","name":"잰슨 정크","club":"u17","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":35.5},{"n":"슬라이더","v":139,"u":19.2},{"n":"체인지업","v":140,"u":17.5},{"n":"스위퍼","v":129,"u":14.4},{"n":"커브","v":130,"u":9.0}]},{"id":"u0502","name":"타일러 필립스","club":"u17","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":87,"control":84,"stamina":85,"arsenal":[{"n":"싱커","v":154,"u":25.6},{"n":"스위퍼","v":135,"u":23.7},{"n":"스플리터","v":140,"u":23.3},{"n":"커브","v":134,"u":17.4},{"n":"포심","v":154,"u":8.4}]},{"id":"u0503","name":"맥스 마이어","club":"u17","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":91,"control":87,"stamina":85,"arsenal":[{"n":"스위퍼","v":143,"u":30.0},{"n":"슬라이더","v":145,"u":26.0},{"n":"포심","v":153,"u":24.0},{"n":"체인지업","v":140,"u":10.2},{"n":"싱커","v":151,"u":9.7}]},{"id":"u0504","name":"피트 페어뱅크스","club":"u17","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":156,"stuff":73,"control":70,"stamina":50,"arsenal":[{"n":"포심","v":156,"u":48.7},{"n":"슬라이더","v":135,"u":26.4},{"n":"커터","v":144,"u":23.1}]},{"id":"u0505","name":"캘빈 포셰이","club":"u17","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":86,"control":83,"stamina":45,"arsenal":[{"n":"커터","v":150,"u":31.9},{"n":"스위퍼","v":141,"u":25.6},{"n":"싱커","v":154,"u":16.0},{"n":"커브","v":138,"u":13.0},{"n":"포심","v":155,"u":11.0}]},{"id":"u0506","name":"마이클 피터슨","club":"u17","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":158,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"포심","v":158,"u":61.5},{"n":"슬라이더","v":141,"u":26.7},{"n":"체인지업","v":145,"u":11.7}]},{"id":"u0507","name":"존 킹","club":"u17","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"싱커","v":145,"u":32.1},{"n":"체인지업","v":135,"u":20.0},{"n":"슬라이더","v":133,"u":19.2},{"n":"스위퍼","v":131,"u":16.0},{"n":"커브","v":127,"u":11.5}]},{"id":"u0508","name":"케이드 깁슨","club":"u17","isP":true,"hand":"L","order":27,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":77,"control":75,"stamina":45,"arsenal":[{"n":"스위퍼","v":129,"u":26.9},{"n":"싱커","v":148,"u":22.8},{"n":"커브","v":127,"u":21.0},{"n":"슬라이더","v":141,"u":16.0},{"n":"체인지업","v":139,"u":8.4}]},{"id":"u0509","name":"타일러 주버","club":"u17","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":76,"control":73,"stamina":45,"arsenal":[{"n":"포심","v":154,"u":39.5},{"n":"스위퍼","v":135,"u":25.1},{"n":"슬라이더","v":143,"u":17.3},{"n":"싱커","v":152,"u":11.8},{"n":"커브","v":134,"u":6.3}]},{"id":"u0510","name":"앤서니 벤더","club":"u17","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":134,"stuff":91,"control":87,"stamina":45,"arsenal":[{"n":"스위퍼","v":134,"u":51.8},{"n":"싱커","v":155,"u":31.7},{"n":"슬라이더","v":139,"u":12.8}]},{"id":"u0511","name":"프란시스코 알바레스","club":"u18","isP":false,"hand":"R","order":0,"pos":"C","contact":56,"power":70,"speed":55},{"id":"u0512","name":"루이스 토렌스","club":"u18","isP":false,"hand":"R","order":1,"pos":"C","contact":56,"power":60,"speed":56},{"id":"u0513","name":"마크 비엔토스","club":"u18","isP":false,"hand":"R","order":2,"pos":"1B","contact":49,"power":71,"speed":55},{"id":"u0514","name":"제러드 영","club":"u18","isP":false,"hand":"L","order":3,"pos":"1B","contact":66,"power":57,"speed":58},{"id":"u0515","name":"마커스 시미언","club":"u18","isP":false,"hand":"R","order":4,"pos":"2B","contact":50,"power":62,"speed":66},{"id":"u0516","name":"로니 마우리시오","club":"u18","isP":false,"hand":"S","order":5,"pos":"2B","contact":52,"power":53,"speed":55},{"id":"u0517","name":"에릭 와가먼","club":"u18","isP":false,"hand":"R","order":6,"pos":"3B","contact":43,"power":45,"speed":55},{"id":"u0518","name":"브렛 베이티","club":"u18","isP":false,"hand":"L","order":7,"pos":"3B","contact":57,"power":55,"speed":60},{"id":"u0519","name":"프란시스코 린도어","club":"u18","isP":false,"hand":"S","order":8,"pos":"SS","contact":53,"power":83,"speed":58},{"id":"u0520","name":"보 비솃","club":"u18","isP":false,"hand":"R","order":9,"pos":"SS","contact":64,"power":63,"speed":57},{"id":"u0521","name":"닉 모라비토","club":"u18","isP":false,"hand":"R","order":10,"pos":"LF","contact":44,"power":38,"speed":56},{"id":"u0522","name":"후안 소토","club":"u18","isP":false,"hand":"L","order":11,"pos":"LF","contact":69,"power":93,"speed":65},{"id":"u0523","name":"루이스 로버트 주니어","club":"u18","isP":false,"hand":"R","order":12,"pos":"CF","contact":53,"power":75,"speed":57},{"id":"u0524","name":"A.J. 유잉","club":"u18","isP":false,"hand":"L","order":13,"pos":"CF","contact":62,"power":58,"speed":82},{"id":"u0525","name":"카슨 벤지","club":"u18","isP":false,"hand":"L","order":14,"pos":"RF","contact":71,"power":67,"speed":79},{"id":"u0526","name":"타이론 테일러","club":"u18","isP":false,"hand":"R","order":15,"pos":"RF","contact":58,"power":71,"speed":55},{"id":"u0527","name":"MJ 멜렌데즈","club":"u18","isP":false,"hand":"L","order":16,"pos":"DH","contact":43,"power":53,"speed":55},{"id":"u0528","name":"호르헤 폴랑코","club":"u18","isP":false,"hand":"S","order":17,"pos":"DH","contact":30,"power":45,"speed":55},{"id":"u0529","name":"놀란 매클레인","club":"u18","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":88,"control":85,"stamina":85,"arsenal":[{"n":"싱커","v":153,"u":34.7},{"n":"포심","v":154,"u":19.4},{"n":"커브","v":132,"u":14.6},{"n":"스위퍼","v":137,"u":10.7},{"n":"커터","v":148,"u":10.5}]},{"id":"u0530","name":"크리스찬 스캇","club":"u18","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":85,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":154,"u":47.1},{"n":"스위퍼","v":131,"u":22.8},{"n":"커터","v":144,"u":18.9},{"n":"커브","v":132,"u":5.1},{"n":"스플리터","v":136,"u":4.3}]},{"id":"u0531","name":"프레디 페랄타","club":"u18","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":79,"control":76,"stamina":85,"arsenal":[{"n":"포심","v":152,"u":53.0},{"n":"체인지업","v":141,"u":23.4},{"n":"커브","v":127,"u":13.9},{"n":"스위퍼","v":133,"u":5.7},{"n":"슬라이더","v":134,"u":4.0}]},{"id":"u0532","name":"션 머나야","club":"u18","isP":true,"hand":"L","order":21,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":80,"control":77,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":38.6},{"n":"스위퍼","v":122,"u":30.2},{"n":"싱커","v":145,"u":19.0},{"n":"커터","v":136,"u":7.9},{"n":"체인지업","v":135,"u":4.3}]},{"id":"u0533","name":"잭 손튼","club":"u18","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":87,"control":83,"stamina":85,"arsenal":[{"n":"커터","v":142,"u":31.7},{"n":"포심","v":149,"u":25.5},{"n":"스위퍼","v":129,"u":15.8},{"n":"싱커","v":148,"u":11.1},{"n":"슬라이더","v":136,"u":8.0}]},{"id":"u0534","name":"데빈 윌리엄스","club":"u18","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":151,"stuff":82,"control":79,"stamina":50,"arsenal":[{"n":"포심","v":151,"u":52.7},{"n":"체인지업","v":135,"u":46.0}]},{"id":"u0535","name":"다니엘 두아르테","club":"u18","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":93,"control":89,"stamina":45,"arsenal":[{"n":"커터","v":145,"u":33.0},{"n":"스위퍼","v":131,"u":26.1},{"n":"포심","v":153,"u":15.6},{"n":"싱커","v":150,"u":14.7},{"n":"체인지업","v":142,"u":10.6}]},{"id":"u0536","name":"토바이어스 마이어스","club":"u18","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":76,"control":74,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":46.2},{"n":"스플리터","v":129,"u":25.4},{"n":"슬라이더","v":132,"u":14.0},{"n":"커터","v":140,"u":12.4}]},{"id":"u0537","name":"와스카르 브라소반","club":"u18","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":156,"stuff":91,"control":87,"stamina":45,"arsenal":[{"n":"싱커","v":155,"u":49.6},{"n":"체인지업","v":146,"u":39.7},{"n":"포심","v":156,"u":7.2},{"n":"커터","v":147,"u":2.9}]},{"id":"u0538","name":"루크 위버","club":"u18","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":95,"control":91,"stamina":45,"arsenal":[{"n":"포심","v":153,"u":51.1},{"n":"체인지업","v":142,"u":34.1},{"n":"커터","v":146,"u":14.6}]},{"id":"u0539","name":"브룩스 레일리","club":"u18","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":130,"stuff":94,"control":90,"stamina":45,"arsenal":[{"n":"스위퍼","v":130,"u":35.9},{"n":"커터","v":140,"u":29.7},{"n":"싱커","v":145,"u":21.7},{"n":"체인지업","v":136,"u":12.7}]},{"id":"u0540","name":"오스틴 워렌","club":"u18","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"스위퍼","v":136,"u":45.5},{"n":"싱커","v":151,"u":28.0},{"n":"포심","v":151,"u":16.0},{"n":"커브","v":136,"u":6.8},{"n":"체인지업","v":140,"u":2.1}]},{"id":"u0541","name":"라파엘 마찬","club":"u19","isP":false,"hand":"S","order":0,"pos":"C","contact":30,"power":45,"speed":55},{"id":"u0542","name":"J.T. 리얼무토","club":"u19","isP":false,"hand":"R","order":1,"pos":"C","contact":47,"power":58,"speed":58},{"id":"u0543","name":"펠릭스 레예스","club":"u19","isP":false,"hand":"R","order":2,"pos":"1B","contact":33,"power":41,"speed":55},{"id":"u0544","name":"브라이스 하퍼","club":"u19","isP":false,"hand":"L","order":3,"pos":"1B","contact":67,"power":78,"speed":63},{"id":"u0545","name":"브라이슨 스탓","club":"u19","isP":false,"hand":"L","order":4,"pos":"2B","contact":63,"power":52,"speed":85},{"id":"u0546","name":"오토 켐프","club":"u19","isP":false,"hand":"R","order":5,"pos":"2B","contact":30,"power":38,"speed":55},{"id":"u0547","name":"알렉 봄","club":"u19","isP":false,"hand":"R","order":6,"pos":"3B","contact":61,"power":60,"speed":57},{"id":"u0548","name":"개럿 스텁스","club":"u19","isP":false,"hand":"L","order":7,"pos":"3B","contact":31,"power":38,"speed":55},{"id":"u0549","name":"에드문도 소사","club":"u19","isP":false,"hand":"R","order":8,"pos":"SS","contact":60,"power":62,"speed":59},{"id":"u0550","name":"트레이 터너","club":"u19","isP":false,"hand":"R","order":9,"pos":"SS","contact":59,"power":65,"speed":78},{"id":"u0551","name":"브랜든 마쉬","club":"u19","isP":false,"hand":"L","order":10,"pos":"LF","contact":64,"power":64,"speed":67},{"id":"u0552","name":"브라이언 데 라 크루즈","club":"u19","isP":false,"hand":"R","order":11,"pos":"LF","contact":70,"power":45,"speed":55},{"id":"u0553","name":"저스틴 크로포드","club":"u19","isP":false,"hand":"L","order":12,"pos":"CF","contact":65,"power":42,"speed":74},{"id":"u0554","name":"데릭 힐","club":"u19","isP":false,"hand":"R","order":13,"pos":"CF","contact":64,"power":61,"speed":62},{"id":"u0555","name":"가브리엘 린코네스 주니어","club":"u19","isP":false,"hand":"L","order":14,"pos":"RF","contact":35,"power":45,"speed":55},{"id":"u0556","name":"아돌리스 가르시아","club":"u19","isP":false,"hand":"R","order":15,"pos":"RF","contact":44,"power":61,"speed":58},{"id":"u0557","name":"카일 슈와버","club":"u19","isP":false,"hand":"L","order":16,"pos":"DH","contact":55,"power":99,"speed":58},{"id":"u0558","name":"딜런 무어","club":"u19","isP":false,"hand":"R","order":17,"pos":"DH","contact":30,"power":38,"speed":56},{"id":"u0559","name":"크리스토퍼 산체스","club":"u19","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":89,"control":86,"stamina":85,"arsenal":[{"n":"싱커","v":153,"u":44.4},{"n":"체인지업","v":140,"u":37.1},{"n":"슬라이더","v":139,"u":18.5}]},{"id":"u0560","name":"헤수스 루자르도","club":"u19","isP":true,"hand":"L","order":19,"role":"SP","cl":false,"arm":"over","velo":156,"stuff":90,"control":86,"stamina":85,"arsenal":[{"n":"스위퍼","v":139,"u":38.2},{"n":"포심","v":156,"u":26.2},{"n":"체인지업","v":138,"u":18.2},{"n":"싱커","v":154,"u":17.5}]},{"id":"u0561","name":"잭 휠러","club":"u19","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":89,"control":85,"stamina":85,"arsenal":[{"n":"포심","v":153,"u":35.7},{"n":"스플리터","v":141,"u":16.3},{"n":"싱커","v":153,"u":15.5},{"n":"스위퍼","v":131,"u":13.4},{"n":"커터","v":146,"u":10.5}]},{"id":"u0562","name":"애런 놀라","club":"u19","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":81,"control":78,"stamina":85,"arsenal":[{"n":"커브","v":126,"u":33.3},{"n":"포심","v":149,"u":24.0},{"n":"싱커","v":147,"u":18.2},{"n":"체인지업","v":138,"u":16.3},{"n":"커터","v":139,"u":7.6}]},{"id":"u0563","name":"앤드류 페인터","club":"u19","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":155,"stuff":77,"control":75,"stamina":85,"arsenal":[{"n":"포심","v":155,"u":32.8},{"n":"슬라이더","v":142,"u":17.6},{"n":"스위퍼","v":133,"u":16.6},{"n":"체인지업","v":146,"u":10.8},{"n":"싱커","v":153,"u":8.6}]},{"id":"u0564","name":"조안 두란","club":"u19","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":162,"stuff":95,"control":91,"stamina":50,"arsenal":[{"n":"스플리터","v":157,"u":47.0},{"n":"포심","v":162,"u":28.0},{"n":"스위퍼","v":144,"u":10.6},{"n":"커브","v":143,"u":9.8},{"n":"체인지업","v":143,"u":4.6}]},{"id":"u0565","name":"조너선 보울란","club":"u19","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":156,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":156,"u":48.1},{"n":"슬라이더","v":140,"u":18.5},{"n":"체인지업","v":146,"u":13.3},{"n":"싱커","v":156,"u":11.3},{"n":"스위퍼","v":136,"u":8.0}]},{"id":"u0566","name":"팀 메이자","club":"u19","isP":true,"hand":"L","order":25,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":87,"control":83,"stamina":45,"arsenal":[{"n":"싱커","v":152,"u":56.5},{"n":"슬라이더","v":141,"u":29.8},{"n":"포심","v":152,"u":11.6},{"n":"스플리터","v":147,"u":2.1}]},{"id":"u0567","name":"브래드 켈러","club":"u19","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":156,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":156,"u":31.9},{"n":"슬라이더","v":140,"u":22.5},{"n":"싱커","v":156,"u":19.7},{"n":"체인지업","v":149,"u":13.5},{"n":"스위퍼","v":138,"u":12.4}]},{"id":"u0568","name":"체이스 슈가트","club":"u19","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"커터","v":147,"u":32.1},{"n":"싱커","v":153,"u":29.0},{"n":"스위퍼","v":133,"u":20.2},{"n":"체인지업","v":144,"u":9.6},{"n":"포심","v":155,"u":9.2}]},{"id":"u0569","name":"호세 알바라도","club":"u19","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":156,"stuff":75,"control":72,"stamina":45,"arsenal":[{"n":"싱커","v":157,"u":63.2},{"n":"커터","v":147,"u":32.3},{"n":"커브","v":136,"u":2.6},{"n":"포심","v":156,"u":1.9}]},{"id":"u0570","name":"오리온 커커링","club":"u19","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":156,"stuff":79,"control":76,"stamina":45,"arsenal":[{"n":"스위퍼","v":140,"u":42.1},{"n":"포심","v":156,"u":33.8},{"n":"싱커","v":155,"u":18.2},{"n":"스플리터","v":148,"u":5.9}]},{"id":"u0571","name":"드류 밀라스","club":"u20","isP":false,"hand":"S","order":0,"pos":"C","contact":41,"power":45,"speed":55},{"id":"u0572","name":"케이버트 루이즈","club":"u20","isP":false,"hand":"S","order":1,"pos":"C","contact":70,"power":59,"speed":57},{"id":"u0573","name":"루이스 가르시아 주니어","club":"u20","isP":false,"hand":"L","order":2,"pos":"1B","contact":71,"power":88,"speed":59},{"id":"u0574","name":"안드레스 차파로","club":"u20","isP":false,"hand":"R","order":3,"pos":"1B","contact":65,"power":73,"speed":55},{"id":"u0575","name":"호세 테나","club":"u20","isP":false,"hand":"L","order":4,"pos":"2B","contact":52,"power":51,"speed":62},{"id":"u0576","name":"호르빗 비바스","club":"u20","isP":false,"hand":"L","order":5,"pos":"2B","contact":57,"power":43,"speed":57},{"id":"u0577","name":"브래디 하우스","club":"u20","isP":false,"hand":"R","order":6,"pos":"3B","contact":60,"power":61,"speed":58},{"id":"u0578","name":"커티스 미드","club":"u20","isP":false,"hand":"R","order":7,"pos":"3B","contact":62,"power":82,"speed":62},{"id":"u0579","name":"C.J. 에이브럼스","club":"u20","isP":false,"hand":"L","order":8,"pos":"SS","contact":64,"power":87,"speed":92},{"id":"u0580","name":"나심 누녜스","club":"u20","isP":false,"hand":"S","order":9,"pos":"SS","contact":48,"power":39,"speed":95},{"id":"u0581","name":"데일런 라일","club":"u20","isP":false,"hand":"L","order":10,"pos":"LF","contact":60,"power":69,"speed":72},{"id":"u0582","name":"앤드류 핑크니","club":"u20","isP":false,"hand":"R","order":11,"pos":"LF","contact":70,"power":41,"speed":56},{"id":"u0583","name":"제이콥 영","club":"u20","isP":false,"hand":"R","order":12,"pos":"CF","contact":62,"power":54,"speed":75},{"id":"u0584","name":"조이 위머","club":"u20","isP":false,"hand":"R","order":13,"pos":"CF","contact":72,"power":49,"speed":56},{"id":"u0585","name":"제임스 우드","club":"u20","isP":false,"hand":"L","order":14,"pos":"RF","contact":66,"power":88,"speed":78},{"id":"u0586","name":"딜런 크루스","club":"u20","isP":false,"hand":"R","order":15,"pos":"RF","contact":53,"power":65,"speed":68},{"id":"u0587","name":"아비멜렉 오티스","club":"u20","isP":false,"hand":"L","order":16,"pos":"DH","contact":42,"power":57,"speed":55},{"id":"u0588","name":"해리 포드","club":"u20","isP":false,"hand":"R","order":17,"pos":"DH","contact":43,"power":49,"speed":58},{"id":"u0589","name":"케이드 카발리","club":"u20","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":156,"stuff":89,"control":85,"stamina":85,"arsenal":[{"n":"포심","v":156,"u":32.5},{"n":"커브","v":139,"u":26.7},{"n":"스위퍼","v":139,"u":14.3},{"n":"싱커","v":155,"u":12.5},{"n":"체인지업","v":143,"u":7.6}]},{"id":"u0590","name":"제이크 어빈","club":"u20","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":77,"control":74,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":31.9},{"n":"커브","v":125,"u":22.7},{"n":"싱커","v":148,"u":18.9},{"n":"커터","v":144,"u":10.0},{"n":"스위퍼","v":132,"u":8.7}]},{"id":"u0591","name":"포스터 그리핀","club":"u20","isP":true,"hand":"L","order":20,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":89,"control":85,"stamina":85,"arsenal":[{"n":"커터","v":142,"u":32.5},{"n":"포심","v":147,"u":16.1},{"n":"스위퍼","v":129,"u":15.0},{"n":"체인지업","v":133,"u":11.5},{"n":"싱커","v":147,"u":10.3}]},{"id":"u0592","name":"앤드류 알바레스","club":"u20","isP":true,"hand":"L","order":21,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":87,"control":83,"stamina":85,"arsenal":[{"n":"커브","v":133,"u":32.0},{"n":"포심","v":148,"u":28.1},{"n":"슬라이더","v":136,"u":20.2},{"n":"싱커","v":148,"u":14.3},{"n":"체인지업","v":139,"u":5.4}]},{"id":"u0593","name":"잭 라텔","club":"u20","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":79,"control":76,"stamina":85,"arsenal":[{"n":"슬라이더","v":142,"u":28.3},{"n":"포심","v":148,"u":25.5},{"n":"스플리터","v":135,"u":23.1},{"n":"싱커","v":147,"u":14.5},{"n":"스위퍼","v":128,"u":8.7}]},{"id":"u0594","name":"클레이튼 비터","club":"u20","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":154,"stuff":82,"control":79,"stamina":50,"arsenal":[{"n":"슬라이더","v":139,"u":50.5},{"n":"포심","v":154,"u":49.5}]},{"id":"u0595","name":"거스 발랜드","club":"u20","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":71,"control":69,"stamina":45,"arsenal":[{"n":"포심","v":153,"u":57.5},{"n":"슬라이더","v":141,"u":40.2}]},{"id":"u0596","name":"브래드 로드","club":"u20","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":152,"u":36.9},{"n":"싱커","v":152,"u":25.0},{"n":"슬라이더","v":137,"u":19.1},{"n":"스위퍼","v":134,"u":14.3},{"n":"체인지업","v":139,"u":4.6}]},{"id":"u0597","name":"팩스턴 슐츠","club":"u20","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":72,"control":70,"stamina":45,"arsenal":[{"n":"커터","v":143,"u":44.6},{"n":"포심","v":151,"u":33.9},{"n":"체인지업","v":140,"u":14.3},{"n":"슬라이더","v":136,"u":7.2}]},{"id":"u0598","name":"PJ 풀린","club":"u20","isP":true,"hand":"L","order":27,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":91,"control":87,"stamina":45,"arsenal":[{"n":"스위퍼","v":127,"u":35.3},{"n":"포심","v":145,"u":29.8},{"n":"싱커","v":143,"u":23.1},{"n":"체인지업","v":129,"u":11.8}]},{"id":"u0599","name":"리처드 러블레이디","club":"u20","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"스위퍼","v":132,"u":43.6},{"n":"싱커","v":147,"u":29.5},{"n":"포심","v":147,"u":21.9},{"n":"슬라이더","v":140,"u":5.0}]},{"id":"u0600","name":"올랜도 리발타","club":"u20","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":156,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"슬라이더","v":140,"u":38.9},{"n":"포심","v":156,"u":28.0},{"n":"싱커","v":156,"u":16.7},{"n":"체인지업","v":139,"u":16.4}]},{"id":"u0601","name":"카슨 켈리","club":"u21","isP":false,"hand":"R","order":0,"pos":"C","contact":63,"power":56,"speed":55},{"id":"u0602","name":"미겔 아마야","club":"u21","isP":false,"hand":"R","order":1,"pos":"C","contact":57,"power":54,"speed":55},{"id":"u0603","name":"BJ 머레이 주니어","club":"u21","isP":false,"hand":"S","order":2,"pos":"1B","contact":30,"power":38,"speed":55},{"id":"u0604","name":"마이클 부시","club":"u21","isP":false,"hand":"L","order":3,"pos":"1B","contact":59,"power":66,"speed":58},{"id":"u0605","name":"페드로 라미레스","club":"u21","isP":false,"hand":"S","order":4,"pos":"2B","contact":64,"power":55,"speed":65},{"id":"u0606","name":"제임스 트리안토스","club":"u21","isP":false,"hand":"R","order":5,"pos":"2B","contact":30,"power":38,"speed":55},{"id":"u0607","name":"스캇 킹어리","club":"u21","isP":false,"hand":"R","order":6,"pos":"3B","contact":61,"power":38,"speed":56},{"id":"u0608","name":"알렉스 브레그먼","club":"u21","isP":false,"hand":"R","order":7,"pos":"3B","contact":66,"power":79,"speed":58},{"id":"u0609","name":"댄스비 스완슨","club":"u21","isP":false,"hand":"R","order":8,"pos":"SS","contact":50,"power":72,"speed":74},{"id":"u0610","name":"니코 호너","club":"u21","isP":false,"hand":"R","order":9,"pos":"SS","contact":65,"power":49,"speed":80},{"id":"u0611","name":"케빈 알칸타라","club":"u21","isP":false,"hand":"R","order":10,"pos":"LF","contact":58,"power":41,"speed":55},{"id":"u0612","name":"이안 햅","club":"u21","isP":false,"hand":"S","order":11,"pos":"LF","contact":51,"power":72,"speed":59},{"id":"u0613","name":"피트 크로우암스트롱","club":"u21","isP":false,"hand":"L","order":12,"pos":"CF","contact":70,"power":99,"speed":95},{"id":"u0614","name":"저스틴 딘","club":"u21","isP":false,"hand":"R","order":13,"pos":"CF","contact":95,"power":38,"speed":56},{"id":"u0615","name":"스즈키 세이야","club":"u21","isP":false,"hand":"R","order":14,"pos":"RF","contact":67,"power":79,"speed":58},{"id":"u0616","name":"맷 쇼","club":"u21","isP":false,"hand":"R","order":15,"pos":"RF","contact":57,"power":52,"speed":59},{"id":"u0617","name":"모이세스 바예스테로스","club":"u21","isP":false,"hand":"L","order":16,"pos":"DH","contact":55,"power":60,"speed":56},{"id":"u0618","name":"마이클 콘포토","club":"u21","isP":false,"hand":"L","order":17,"pos":"DH","contact":58,"power":68,"speed":56},{"id":"u0619","name":"매튜 보이드","club":"u21","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":44.0},{"n":"체인지업","v":127,"u":27.9},{"n":"슬라이더","v":134,"u":14.3},{"n":"커브","v":118,"u":12.4},{"n":"싱커","v":148,"u":1.4}]},{"id":"u0620","name":"에드워드 카브레라","club":"u21","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":155,"stuff":74,"control":72,"stamina":85,"arsenal":[{"n":"체인지업","v":150,"u":30.6},{"n":"싱커","v":156,"u":21.3},{"n":"커브","v":137,"u":19.7},{"n":"포심","v":155,"u":16.9},{"n":"슬라이더","v":144,"u":11.5}]},{"id":"u0621","name":"콜린 레이","club":"u21","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":42.1},{"n":"체인지업","v":141,"u":18.5},{"n":"슬라이더","v":139,"u":10.9},{"n":"스위퍼","v":133,"u":8.8},{"n":"싱커","v":149,"u":8.1}]},{"id":"u0622","name":"이마나가 쇼타","club":"u21","isP":true,"hand":"L","order":21,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":40.1},{"n":"스플리터","v":133,"u":34.5},{"n":"스위퍼","v":130,"u":14.6},{"n":"싱커","v":145,"u":5.9},{"n":"커브","v":120,"u":2.9}]},{"id":"u0623","name":"데이비드 피터슨","club":"u21","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":86,"control":82,"stamina":85,"arsenal":[{"n":"싱커","v":148,"u":29.5},{"n":"포심","v":149,"u":25.2},{"n":"슬라이더","v":139,"u":21.9},{"n":"체인지업","v":138,"u":13.0},{"n":"커브","v":130,"u":10.4}]},{"id":"u0624","name":"제이콥 웹","club":"u21","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":152,"stuff":87,"control":84,"stamina":50,"arsenal":[{"n":"포심","v":152,"u":42.9},{"n":"체인지업","v":138,"u":38.8},{"n":"슬라이더","v":138,"u":8.5},{"n":"커브","v":132,"u":7.5},{"n":"스위퍼","v":133,"u":2.3}]},{"id":"u0625","name":"트렌트 손튼","club":"u21","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":153,"u":31.9},{"n":"커터","v":147,"u":21.9},{"n":"스위퍼","v":131,"u":19.1},{"n":"커브","v":132,"u":16.2},{"n":"싱커","v":152,"u":10.6}]},{"id":"u0626","name":"대니얼 팔렌시아","club":"u21","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":160,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":160,"u":66.5},{"n":"슬라이더","v":145,"u":23.9},{"n":"스플리터","v":144,"u":5.9}]},{"id":"u0627","name":"케일럽 실바","club":"u21","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":80,"control":77,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":39.0},{"n":"커브","v":123,"u":25.5},{"n":"슬라이더","v":141,"u":21.5},{"n":"스위퍼","v":129,"u":14.0}]},{"id":"u0628","name":"호비 밀너","club":"u21","isP":true,"hand":"L","order":27,"role":"RP","cl":false,"arm":"over","velo":140,"stuff":86,"control":83,"stamina":45,"arsenal":[{"n":"싱커","v":140,"u":38.9},{"n":"스위퍼","v":126,"u":27.4},{"n":"체인지업","v":129,"u":18.2},{"n":"포심","v":140,"u":15.4}]},{"id":"u0629","name":"필 메이튼","club":"u21","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":73,"control":71,"stamina":45,"arsenal":[{"n":"커터","v":144,"u":36.8},{"n":"커브","v":122,"u":28.9},{"n":"싱커","v":145,"u":19.0},{"n":"스위퍼","v":134,"u":15.2}]},{"id":"u0630","name":"라이언 롤리슨","club":"u21","isP":true,"hand":"L","order":29,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":88,"control":85,"stamina":45,"arsenal":[{"n":"포심","v":152,"u":39.8},{"n":"커브","v":128,"u":16.4},{"n":"스위퍼","v":137,"u":15.6},{"n":"싱커","v":153,"u":14.8},{"n":"슬라이더","v":140,"u":12.5}]},{"id":"u0631","name":"타일러 스티븐슨","club":"u22","isP":false,"hand":"R","order":0,"pos":"C","contact":58,"power":64,"speed":55},{"id":"u0632","name":"호세 트레비노","club":"u22","isP":false,"hand":"R","order":1,"pos":"C","contact":51,"power":57,"speed":55},{"id":"u0633","name":"살 스튜어트","club":"u22","isP":false,"hand":"R","order":2,"pos":"1B","contact":65,"power":82,"speed":72},{"id":"u0634","name":"스펜서 스티어","club":"u22","isP":false,"hand":"R","order":3,"pos":"1B","contact":57,"power":75,"speed":58},{"id":"u0635","name":"맷 매클레인","club":"u22","isP":false,"hand":"R","order":4,"pos":"2B","contact":41,"power":63,"speed":77},{"id":"u0636","name":"에드윈 아로요","club":"u22","isP":false,"hand":"S","order":5,"pos":"2B","contact":53,"power":38,"speed":56},{"id":"u0637","name":"에우헤니오 수아레스","club":"u22","isP":false,"hand":"R","order":6,"pos":"3B","contact":49,"power":85,"speed":56},{"id":"u0638","name":"키브라이언 헤이스","club":"u22","isP":false,"hand":"R","order":7,"pos":"3B","contact":30,"power":50,"speed":56},{"id":"u0639","name":"엘리 데 라 크루즈","club":"u22","isP":false,"hand":"S","order":8,"pos":"SS","contact":71,"power":85,"speed":88},{"id":"u0640","name":"후안 브리토","club":"u22","isP":false,"hand":"S","order":9,"pos":"SS","contact":79,"power":49,"speed":56},{"id":"u0641","name":"TJ 프리들","club":"u22","isP":false,"hand":"L","order":10,"pos":"LF","contact":37,"power":48,"speed":60},{"id":"u0642","name":"JJ 블러데이","club":"u22","isP":false,"hand":"L","order":11,"pos":"LF","contact":51,"power":78,"speed":62},{"id":"u0643","name":"데인 마이어스","club":"u22","isP":false,"hand":"R","order":12,"pos":"CF","contact":63,"power":53,"speed":66},{"id":"u0644","name":"블레이크 던","club":"u22","isP":false,"hand":"R","order":13,"pos":"CF","contact":71,"power":45,"speed":62},{"id":"u0645","name":"노엘비 마르테","club":"u22","isP":false,"hand":"R","order":14,"pos":"RF","contact":42,"power":59,"speed":63},{"id":"u0646","name":"헥터 로드리게스","club":"u22","isP":false,"hand":"L","order":15,"pos":"RF","contact":55,"power":60,"speed":55},{"id":"u0647","name":"너새니얼 로우","club":"u22","isP":false,"hand":"L","order":16,"pos":"DH","contact":66,"power":70,"speed":55},{"id":"u0648","name":"윌 벤슨","club":"u22","isP":false,"hand":"L","order":17,"pos":"DH","contact":42,"power":49,"speed":56},{"id":"u0649","name":"앤드류 애보트","club":"u22","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":81,"control":78,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":44.6},{"n":"스위퍼","v":132,"u":19.6},{"n":"체인지업","v":139,"u":19.5},{"n":"커브","v":128,"u":13.0},{"n":"커터","v":143,"u":3.3}]},{"id":"u0650","name":"브래디 싱어","club":"u22","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":146,"stuff":75,"control":72,"stamina":85,"arsenal":[{"n":"싱커","v":147,"u":50.6},{"n":"슬라이더","v":133,"u":27.5},{"n":"스위퍼","v":132,"u":13.1},{"n":"커터","v":140,"u":6.9},{"n":"포심","v":146,"u":1.9}]},{"id":"u0651","name":"체이스 번스","club":"u22","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":157,"stuff":90,"control":86,"stamina":85,"arsenal":[{"n":"포심","v":157,"u":55.4},{"n":"슬라이더","v":145,"u":38.9},{"n":"체인지업","v":145,"u":5.2}]},{"id":"u0652","name":"렛 라우더","club":"u22","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":75,"control":73,"stamina":85,"arsenal":[{"n":"싱커","v":150,"u":30.2},{"n":"슬라이더","v":137,"u":26.6},{"n":"포심","v":151,"u":20.1},{"n":"체인지업","v":139,"u":20.1},{"n":"커브","v":130,"u":2.9}]},{"id":"u0653","name":"닉 로돌로","club":"u22","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":79,"control":76,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":27.4},{"n":"싱커","v":151,"u":25.6},{"n":"커브","v":133,"u":24.4},{"n":"체인지업","v":142,"u":22.6}]},{"id":"u0654","name":"에밀리오 파간","club":"u22","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":153,"stuff":87,"control":84,"stamina":50,"arsenal":[{"n":"포심","v":153,"u":62.8},{"n":"커터","v":138,"u":19.6},{"n":"스플리터","v":133,"u":17.7}]},{"id":"u0655","name":"브록 버크","club":"u22","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":93,"control":88,"stamina":45,"arsenal":[{"n":"포심","v":155,"u":41.0},{"n":"슬라이더","v":139,"u":28.0},{"n":"체인지업","v":141,"u":17.5},{"n":"싱커","v":150,"u":13.5}]},{"id":"u0656","name":"샘 몰","club":"u22","isP":true,"hand":"L","order":25,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":80,"control":77,"stamina":45,"arsenal":[{"n":"싱커","v":147,"u":36.4},{"n":"스위퍼","v":131,"u":36.1},{"n":"체인지업","v":136,"u":15.8},{"n":"포심","v":149,"u":11.7}]},{"id":"u0657","name":"그레이엄 애시크래프트","club":"u22","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":157,"stuff":84,"control":80,"stamina":45,"arsenal":[{"n":"커터","v":157,"u":54.4},{"n":"슬라이더","v":146,"u":45.6}]},{"id":"u0658","name":"피어스 존슨","club":"u22","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"커브","v":139,"u":63.3},{"n":"포심","v":154,"u":36.2}]},{"id":"u0659","name":"토니 산티얀","club":"u22","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":72,"control":70,"stamina":45,"arsenal":[{"n":"포심","v":152,"u":62.9},{"n":"슬러브","v":136,"u":29.2},{"n":"슬라이더","v":137,"u":7.9}]},{"id":"u0660","name":"테제이 앤톤","club":"u22","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":88,"control":85,"stamina":45,"arsenal":[{"n":"스위퍼","v":135,"u":53.0},{"n":"커터","v":145,"u":17.1},{"n":"싱커","v":151,"u":12.0},{"n":"커브","v":131,"u":11.9},{"n":"포심","v":153,"u":5.1}]},{"id":"u0661","name":"윌리엄 콘트레라스","club":"u23","isP":false,"hand":"R","order":0,"pos":"C","contact":67,"power":65,"speed":56},{"id":"u0662","name":"게리 산체스","club":"u23","isP":false,"hand":"R","order":1,"pos":"C","contact":48,"power":69,"speed":55},{"id":"u0663","name":"제이크 바우어스","club":"u23","isP":false,"hand":"L","order":2,"pos":"1B","contact":66,"power":79,"speed":67},{"id":"u0664","name":"앤드류 본","club":"u23","isP":false,"hand":"R","order":3,"pos":"1B","contact":78,"power":51,"speed":55},{"id":"u0665","name":"배지환","club":"u23","isP":false,"hand":"L","order":4,"pos":"2B","contact":95,"power":38,"speed":56},{"id":"u0666","name":"브라이스 투랑","club":"u23","isP":false,"hand":"L","order":5,"pos":"2B","contact":67,"power":69,"speed":76},{"id":"u0667","name":"데이비드 해밀턴","club":"u23","isP":false,"hand":"L","order":6,"pos":"3B","contact":59,"power":45,"speed":88},{"id":"u0668","name":"루이스 렌히포","club":"u23","isP":false,"hand":"S","order":7,"pos":"3B","contact":47,"power":38,"speed":58},{"id":"u0669","name":"쿠퍼 프랫","club":"u23","isP":false,"hand":"R","order":8,"pos":"SS","contact":71,"power":47,"speed":76},{"id":"u0670","name":"조이 오티즈","club":"u23","isP":false,"hand":"R","order":9,"pos":"SS","contact":67,"power":53,"speed":65},{"id":"u0671","name":"브랜든 로크리지","club":"u23","isP":false,"hand":"R","order":10,"pos":"LF","contact":69,"power":38,"speed":62},{"id":"u0672","name":"잭슨 추리오","club":"u23","isP":false,"hand":"R","order":11,"pos":"LF","contact":74,"power":82,"speed":80},{"id":"u0673","name":"개럿 미첼","club":"u23","isP":false,"hand":"L","order":12,"pos":"CF","contact":65,"power":55,"speed":70},{"id":"u0674","name":"블레이크 퍼킨스","club":"u23","isP":false,"hand":"S","order":13,"pos":"CF","contact":32,"power":41,"speed":58},{"id":"u0675","name":"살 프렐릭","club":"u23","isP":false,"hand":"L","order":14,"pos":"RF","contact":55,"power":46,"speed":63},{"id":"u0676","name":"루이스 라라","club":"u23","isP":false,"hand":"S","order":15,"pos":"RF","contact":60,"power":41,"speed":58},{"id":"u0677","name":"크리스티안 옐리치","club":"u23","isP":false,"hand":"L","order":16,"pos":"DH","contact":56,"power":61,"speed":67},{"id":"u0678","name":"타일러 블랙","club":"u23","isP":false,"hand":"L","order":17,"pos":"DH","contact":87,"power":38,"speed":55},{"id":"u0679","name":"브랜든 스프로트","club":"u23","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":156,"stuff":76,"control":74,"stamina":85,"arsenal":[{"n":"싱커","v":155,"u":26.1},{"n":"포심","v":156,"u":24.9},{"n":"커터","v":150,"u":21.1},{"n":"스위퍼","v":139,"u":10.1},{"n":"커브","v":134,"u":9.8}]},{"id":"u0680","name":"로버트 개서","club":"u23","isP":true,"hand":"L","order":19,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":85,"control":81,"stamina":85,"arsenal":[{"n":"스위퍼","v":129,"u":25.3},{"n":"포심","v":150,"u":23.3},{"n":"싱커","v":149,"u":22.5},{"n":"커터","v":142,"u":18.1},{"n":"체인지업","v":142,"u":10.3}]},{"id":"u0681","name":"카일 해리슨","club":"u23","isP":true,"hand":"L","order":20,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"포심","v":153,"u":57.0},{"n":"슬러브","v":132,"u":32.2},{"n":"체인지업","v":138,"u":8.9},{"n":"싱커","v":152,"u":1.8}]},{"id":"u0682","name":"셰인 드로한","club":"u23","isP":true,"hand":"L","order":21,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"포심","v":153,"u":26.7},{"n":"싱커","v":153,"u":21.9},{"n":"슬라이더","v":139,"u":21.6},{"n":"커브","v":130,"u":12.9},{"n":"커터","v":146,"u":11.7}]},{"id":"u0683","name":"제이콥 미저라우스키","club":"u23","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":162,"stuff":95,"control":91,"stamina":85,"arsenal":[{"n":"포심","v":162,"u":63.4},{"n":"커터","v":154,"u":13.9},{"n":"슬라이더","v":148,"u":11.2},{"n":"커브","v":142,"u":10.3},{"n":"체인지업","v":149,"u":1.1}]},{"id":"u0684","name":"트레버 메길","club":"u23","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":158,"stuff":91,"control":87,"stamina":50,"arsenal":[{"n":"포심","v":158,"u":64.6},{"n":"커브","v":142,"u":35.4}]},{"id":"u0685","name":"채드 패트릭","club":"u23","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"커터","v":145,"u":42.5},{"n":"포심","v":154,"u":25.1},{"n":"싱커","v":154,"u":23.7},{"n":"슬러브","v":139,"u":8.2}]},{"id":"u0686","name":"애런 애쉬비","club":"u23","isP":true,"hand":"L","order":25,"role":"RP","cl":false,"arm":"over","velo":157,"stuff":88,"control":85,"stamina":45,"arsenal":[{"n":"싱커","v":157,"u":52.1},{"n":"커브","v":135,"u":22.4},{"n":"체인지업","v":148,"u":11.9},{"n":"슬라이더","v":137,"u":11.8},{"n":"포심","v":157,"u":1.8}]},{"id":"u0687","name":"그랜트 앤더슨","club":"u23","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"스위퍼","v":131,"u":37.3},{"n":"포심","v":150,"u":35.4},{"n":"싱커","v":150,"u":23.9},{"n":"체인지업","v":139,"u":3.4}]},{"id":"u0688","name":"DL 홀","club":"u23","isP":true,"hand":"L","order":27,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":94,"control":90,"stamina":45,"arsenal":[{"n":"싱커","v":154,"u":36.3},{"n":"커브","v":132,"u":16.6},{"n":"체인지업","v":137,"u":15.4},{"n":"포심","v":153,"u":12.1},{"n":"슬라이더","v":141,"u":10.5}]},{"id":"u0689","name":"에이브너 우리베","club":"u23","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":159,"stuff":94,"control":90,"stamina":45,"arsenal":[{"n":"싱커","v":159,"u":61.8},{"n":"슬라이더","v":141,"u":38.0}]},{"id":"u0690","name":"브라이스 윌슨","club":"u23","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":86,"control":83,"stamina":45,"arsenal":[{"n":"커터","v":142,"u":34.8},{"n":"싱커","v":149,"u":32.4},{"n":"포심","v":150,"u":17.4},{"n":"스플리터","v":137,"u":8.4},{"n":"커브","v":130,"u":7.0}]},{"id":"u0691","name":"라파엘 플로레스","club":"u24","isP":false,"hand":"R","order":0,"pos":"C","contact":65,"power":79,"speed":55},{"id":"u0692","name":"헨리 데이비스","club":"u24","isP":false,"hand":"R","order":1,"pos":"C","contact":37,"power":61,"speed":58},{"id":"u0693","name":"라이언 오헌","club":"u24","isP":false,"hand":"L","order":2,"pos":"1B","contact":66,"power":75,"speed":56},{"id":"u0694","name":"스펜서 호위츠","club":"u24","isP":false,"hand":"L","order":3,"pos":"1B","contact":59,"power":58,"speed":56},{"id":"u0695","name":"브랜든 라우","club":"u24","isP":false,"hand":"L","order":4,"pos":"2B","contact":64,"power":90,"speed":57},{"id":"u0696","name":"닉 곤잘레스","club":"u24","isP":false,"hand":"R","order":5,"pos":"2B","contact":77,"power":47,"speed":63},{"id":"u0697","name":"제러드 트리올로","club":"u24","isP":false,"hand":"R","order":6,"pos":"3B","contact":57,"power":43,"speed":69},{"id":"u0698","name":"닉 요크","club":"u24","isP":false,"hand":"R","order":7,"pos":"3B","contact":49,"power":41,"speed":56},{"id":"u0699","name":"코너 그리핀","club":"u24","isP":false,"hand":"R","order":8,"pos":"SS","contact":68,"power":55,"speed":80},{"id":"u0700","name":"제이콥 곤잘레스","club":"u24","isP":false,"hand":"L","order":9,"pos":"SS","contact":47,"power":57,"speed":57},{"id":"u0701","name":"브라이언 레이놀즈","club":"u24","isP":false,"hand":"S","order":10,"pos":"LF","contact":64,"power":61,"speed":65},{"id":"u0702","name":"제이크 맹검","club":"u24","isP":false,"hand":"S","order":11,"pos":"LF","contact":69,"power":46,"speed":80},{"id":"u0703","name":"오닐 크루즈","club":"u24","isP":false,"hand":"L","order":12,"pos":"CF","contact":70,"power":84,"speed":88},{"id":"u0704","name":"빌리 쿡","club":"u24","isP":false,"hand":"R","order":13,"pos":"CF","contact":39,"power":38,"speed":62},{"id":"u0705","name":"에스멀린 발데스","club":"u24","isP":false,"hand":"R","order":14,"pos":"RF","contact":55,"power":91,"speed":55},{"id":"u0706","name":"타일러 캘리한","club":"u24","isP":false,"hand":"L","order":15,"pos":"RF","contact":49,"power":49,"speed":56},{"id":"u0707","name":"마르셀 오즈나","club":"u24","isP":false,"hand":"R","order":16,"pos":"DH","contact":47,"power":64,"speed":55},{"id":"u0708","name":"엔디 로드리게스","club":"u24","isP":false,"hand":"S","order":17,"pos":"DH","contact":66,"power":64,"speed":62},{"id":"u0709","name":"제러드 존스","club":"u24","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":158,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":158,"u":46.6},{"n":"슬라이더","v":145,"u":34.0},{"n":"체인지업","v":149,"u":11.1},{"n":"커브","v":138,"u":8.3}]},{"id":"u0710","name":"폴 스킨스","club":"u24","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":156,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":156,"u":40.8},{"n":"스위퍼","v":136,"u":15.9},{"n":"체인지업","v":143,"u":12.5},{"n":"싱커","v":155,"u":11.8},{"n":"스플리터","v":150,"u":10.1}]},{"id":"u0711","name":"브랙스턴 애시크래프트","club":"u24","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":157,"stuff":86,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":157,"u":30.6},{"n":"커브","v":137,"u":26.4},{"n":"슬라이더","v":148,"u":22.2},{"n":"싱커","v":156,"u":16.6},{"n":"스플리터","v":148,"u":4.1}]},{"id":"u0712","name":"미치 켈러","club":"u24","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":78,"control":75,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":32.0},{"n":"싱커","v":149,"u":17.1},{"n":"스위퍼","v":132,"u":16.0},{"n":"슬라이더","v":140,"u":9.5},{"n":"커브","v":125,"u":9.1}]},{"id":"u0713","name":"버바 챈들러","club":"u24","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":158,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":158,"u":48.4},{"n":"슬라이더","v":147,"u":20.7},{"n":"체인지업","v":147,"u":14.3},{"n":"싱커","v":157,"u":8.1},{"n":"커브","v":140,"u":4.5}]},{"id":"u0714","name":"메이슨 몽고메리","club":"u24","isP":true,"hand":"L","order":23,"role":"RP","cl":true,"arm":"over","velo":159,"stuff":90,"control":86,"stamina":50,"arsenal":[{"n":"포심","v":159,"u":46.4},{"n":"싱커","v":159,"u":24.5},{"n":"슬라이더","v":144,"u":13.9},{"n":"커브","v":139,"u":13.3},{"n":"체인지업","v":145,"u":2.0}]},{"id":"u0715","name":"그레고리 소토","club":"u24","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":156,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"싱커","v":155,"u":39.5},{"n":"슬라이더","v":135,"u":28.6},{"n":"포심","v":156,"u":16.0},{"n":"스위퍼","v":133,"u":15.7}]},{"id":"u0716","name":"요한 라미레즈","club":"u24","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":90,"control":86,"stamina":45,"arsenal":[{"n":"스위퍼","v":136,"u":43.9},{"n":"싱커","v":155,"u":24.4},{"n":"포심","v":155,"u":20.8},{"n":"커브","v":136,"u":10.6}]},{"id":"u0717","name":"에반 시스크","club":"u24","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"싱커","v":147,"u":30.7},{"n":"커브","v":125,"u":26.5},{"n":"포심","v":147,"u":17.3},{"n":"스위퍼","v":129,"u":16.6},{"n":"체인지업","v":135,"u":8.9}]},{"id":"u0718","name":"데니스 산타나","club":"u24","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":74,"control":72,"stamina":45,"arsenal":[{"n":"슬라이더","v":138,"u":35.8},{"n":"포심","v":151,"u":26.8},{"n":"체인지업","v":142,"u":13.9},{"n":"싱커","v":151,"u":12.5},{"n":"커터","v":145,"u":11.0}]},{"id":"u0719","name":"아이작 매츤","club":"u24","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":77,"control":75,"stamina":45,"arsenal":[{"n":"포심","v":152,"u":70.5},{"n":"슬라이더","v":136,"u":12.1},{"n":"체인지업","v":138,"u":10.2},{"n":"스위퍼","v":134,"u":7.3}]},{"id":"u0720","name":"카멘 머진스키","club":"u24","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":153,"u":25.8},{"n":"스플리터","v":138,"u":25.1},{"n":"싱커","v":152,"u":18.4},{"n":"커브","v":135,"u":11.6},{"n":"스위퍼","v":134,"u":10.5}]},{"id":"u0721","name":"지미 크룩스","club":"u25","isP":false,"hand":"L","order":0,"pos":"C","contact":39,"power":57,"speed":55},{"id":"u0722","name":"페드로 파헤스","club":"u25","isP":false,"hand":"R","order":1,"pos":"C","contact":51,"power":48,"speed":57},{"id":"u0723","name":"알렉 벌레슨","club":"u25","isP":false,"hand":"L","order":2,"pos":"1B","contact":70,"power":74,"speed":59},{"id":"u0724","name":"레오 버날","club":"u25","isP":false,"hand":"S","order":3,"pos":"1B","contact":71,"power":57,"speed":55},{"id":"u0725","name":"JJ 웨더홀트","club":"u25","isP":false,"hand":"L","order":4,"pos":"2B","contact":59,"power":65,"speed":70},{"id":"u0726","name":"호세 페르민","club":"u25","isP":false,"hand":"R","order":5,"pos":"2B","contact":60,"power":49,"speed":64},{"id":"u0727","name":"놀란 고먼","club":"u25","isP":false,"hand":"L","order":6,"pos":"3B","contact":41,"power":62,"speed":55},{"id":"u0728","name":"블레이즈 조던","club":"u25","isP":false,"hand":"R","order":7,"pos":"3B","contact":60,"power":49,"speed":55},{"id":"u0729","name":"메이신 윈","club":"u25","isP":false,"hand":"R","order":8,"pos":"SS","contact":55,"power":46,"speed":66},{"id":"u0730","name":"토마스 수제이시","club":"u25","isP":false,"hand":"R","order":9,"pos":"SS","contact":56,"power":53,"speed":59},{"id":"u0731","name":"브라이언 토레스","club":"u25","isP":false,"hand":"L","order":10,"pos":"LF","contact":55,"power":50,"speed":57},{"id":"u0732","name":"라스 눗바","club":"u25","isP":false,"hand":"L","order":11,"pos":"LF","contact":56,"power":49,"speed":56},{"id":"u0733","name":"빅터 스캇 2세","club":"u25","isP":false,"hand":"L","order":12,"pos":"CF","contact":43,"power":43,"speed":68},{"id":"u0734","name":"네이선 처치","club":"u25","isP":false,"hand":"L","order":13,"pos":"CF","contact":60,"power":54,"speed":66},{"id":"u0735","name":"조던 워커","club":"u25","isP":false,"hand":"R","order":14,"pos":"RF","contact":67,"power":79,"speed":79},{"id":"u0736","name":"조슈아 바에스","club":"u25","isP":false,"hand":"R","order":15,"pos":"RF","contact":55,"power":64,"speed":57},{"id":"u0737","name":"이반 에레라","club":"u25","isP":false,"hand":"R","order":16,"pos":"DH","contact":58,"power":64,"speed":64},{"id":"u0738","name":"넬슨 벨라스케스","club":"u25","isP":false,"hand":"R","order":17,"pos":"DH","contact":51,"power":53,"speed":55},{"id":"u0739","name":"카일 레이히","club":"u25","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":86,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":152,"u":26.0},{"n":"커브","v":134,"u":16.4},{"n":"슬라이더","v":144,"u":16.3},{"n":"체인지업","v":143,"u":14.6},{"n":"스위퍼","v":136,"u":13.6}]},{"id":"u0740","name":"매튜 리베라토어","club":"u25","isP":true,"hand":"L","order":19,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":78,"control":75,"stamina":85,"arsenal":[{"n":"포심","v":152,"u":29.9},{"n":"슬라이더","v":139,"u":26.4},{"n":"커브","v":128,"u":18.1},{"n":"체인지업","v":142,"u":12.5},{"n":"싱커","v":152,"u":8.1}]},{"id":"u0741","name":"마이클 맥그리비","club":"u25","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":24.6},{"n":"체인지업","v":140,"u":20.4},{"n":"싱커","v":146,"u":16.2},{"n":"커브","v":126,"u":12.7},{"n":"커터","v":141,"u":11.2}]},{"id":"u0742","name":"더스틴 메이","club":"u25","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":156,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":156,"u":24.8},{"n":"커터","v":150,"u":23.7},{"n":"싱커","v":155,"u":20.1},{"n":"스위퍼","v":138,"u":17.7},{"n":"커브","v":135,"u":7.6}]},{"id":"u0743","name":"안드레 팔란테","club":"u25","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":153,"u":34.1},{"n":"슬라이더","v":141,"u":29.2},{"n":"커브","v":126,"u":17.1},{"n":"싱커","v":154,"u":16.7},{"n":"스플리터","v":143,"u":2.9}]},{"id":"u0744","name":"라일리 오브라이언","club":"u25","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":157,"stuff":84,"control":80,"stamina":50,"arsenal":[{"n":"싱커","v":157,"u":58.3},{"n":"스위퍼","v":133,"u":32.8},{"n":"슬라이더","v":146,"u":7.7}]},{"id":"u0745","name":"저스틴 브룰","club":"u25","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":86,"control":83,"stamina":45,"arsenal":[{"n":"싱커","v":145,"u":43.7},{"n":"스위퍼","v":125,"u":40.8},{"n":"체인지업","v":129,"u":8.5},{"n":"포심","v":148,"u":6.1}]},{"id":"u0746","name":"조지 소리아노","club":"u25","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"체인지업","v":145,"u":31.2},{"n":"포심","v":155,"u":29.7},{"n":"슬라이더","v":143,"u":23.0},{"n":"스위퍼","v":138,"u":9.2},{"n":"싱커","v":155,"u":6.9}]},{"id":"u0747","name":"고든 그라세포","club":"u25","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":91,"control":87,"stamina":45,"arsenal":[{"n":"포심","v":153,"u":38.2},{"n":"슬라이더","v":140,"u":18.3},{"n":"커터","v":144,"u":14.7},{"n":"체인지업","v":142,"u":13.5},{"n":"커브","v":134,"u":8.2}]},{"id":"u0748","name":"라인 스태닉","club":"u25","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":158,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":158,"u":51.5},{"n":"슬라이더","v":142,"u":23.3},{"n":"스플리터","v":145,"u":15.8},{"n":"싱커","v":156,"u":9.3}]},{"id":"u0749","name":"조조 로메로","club":"u25","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"싱커","v":151,"u":45.3},{"n":"스위퍼","v":133,"u":36.3},{"n":"체인지업","v":140,"u":16.7}]},{"id":"u0750","name":"맷 스반슨","club":"u25","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":68,"control":66,"stamina":45,"arsenal":[{"n":"싱커","v":155,"u":44.9},{"n":"스위퍼","v":139,"u":32.2},{"n":"커터","v":148,"u":21.7}]},{"id":"u0751","name":"가브리엘 모레노","club":"u26","isP":false,"hand":"R","order":0,"pos":"C","contact":80,"power":66,"speed":62},{"id":"u0752","name":"제임스 맥캔","club":"u26","isP":false,"hand":"R","order":1,"pos":"C","contact":71,"power":64,"speed":55},{"id":"u0753","name":"페이빈 스미스","club":"u26","isP":false,"hand":"L","order":2,"pos":"1B","contact":40,"power":49,"speed":57},{"id":"u0754","name":"팀 타와","club":"u26","isP":false,"hand":"R","order":3,"pos":"1B","contact":58,"power":62,"speed":64},{"id":"u0755","name":"일데마로 바르가스","club":"u26","isP":false,"hand":"S","order":4,"pos":"2B","contact":62,"power":52,"speed":58},{"id":"u0756","name":"케텔 마르테","club":"u26","isP":false,"hand":"S","order":5,"pos":"2B","contact":61,"power":73,"speed":59},{"id":"u0757","name":"놀란 아레나도","club":"u26","isP":false,"hand":"R","order":6,"pos":"3B","contact":63,"power":82,"speed":59},{"id":"u0758","name":"루제임스 그루버","club":"u26","isP":false,"hand":"R","order":7,"pos":"3B","contact":35,"power":41,"speed":55},{"id":"u0759","name":"호세 페르난데스","club":"u26","isP":false,"hand":"R","order":8,"pos":"SS","contact":63,"power":47,"speed":65},{"id":"u0760","name":"헤랄도 페르도모","club":"u26","isP":false,"hand":"S","order":9,"pos":"SS","contact":65,"power":51,"speed":78},{"id":"u0761","name":"맥스 케플러","club":"u26","isP":false,"hand":"L","order":10,"pos":"LF","contact":47,"power":45,"speed":55},{"id":"u0762","name":"토미 트로이","club":"u26","isP":false,"hand":"R","order":11,"pos":"LF","contact":51,"power":53,"speed":56},{"id":"u0763","name":"라이언 월드슈미트","club":"u26","isP":false,"hand":"R","order":12,"pos":"CF","contact":63,"power":46,"speed":63},{"id":"u0764","name":"조던 롤러","club":"u26","isP":false,"hand":"R","order":13,"pos":"CF","contact":63,"power":60,"speed":62},{"id":"u0765","name":"코빈 캐롤","club":"u26","isP":false,"hand":"L","order":14,"pos":"RF","contact":58,"power":70,"speed":78},{"id":"u0766","name":"호르헤 바로사","club":"u26","isP":false,"hand":"S","order":15,"pos":"RF","contact":46,"power":42,"speed":58},{"id":"u0767","name":"루르데스 구리엘 주니어","club":"u26","isP":false,"hand":"R","order":16,"pos":"DH","contact":49,"power":45,"speed":56},{"id":"u0768","name":"아드리안 델 카스티요","club":"u26","isP":false,"hand":"L","order":17,"pos":"DH","contact":43,"power":55,"speed":56},{"id":"u0769","name":"메릴 켈리","club":"u26","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":79,"control":77,"stamina":85,"arsenal":[{"n":"체인지업","v":142,"u":27.7},{"n":"포심","v":148,"u":27.5},{"n":"커터","v":146,"u":13.8},{"n":"커브","v":133,"u":11.4},{"n":"슬라이더","v":139,"u":10.2}]},{"id":"u0770","name":"에두아르도 로드리게스","club":"u26","isP":true,"hand":"L","order":19,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":90,"control":86,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":40.0},{"n":"체인지업","v":137,"u":26.5},{"n":"커터","v":143,"u":13.4},{"n":"커브","v":128,"u":12.2},{"n":"싱커","v":147,"u":8.0}]},{"id":"u0771","name":"마이클 소로카","club":"u26","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":87,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":32.5},{"n":"슬러브","v":130,"u":32.4},{"n":"체인지업","v":138,"u":12.4},{"n":"커터","v":143,"u":11.8},{"n":"싱커","v":150,"u":10.3}]},{"id":"u0772","name":"브랜든 파트","club":"u26","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":27.1},{"n":"싱커","v":150,"u":16.5},{"n":"체인지업","v":140,"u":15.9},{"n":"커브","v":133,"u":14.6},{"n":"스위퍼","v":136,"u":14.3}]},{"id":"u0773","name":"잭 갤런","club":"u26","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":74,"control":71,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":35.2},{"n":"슬라이더","v":143,"u":23.0},{"n":"커브","v":131,"u":19.1},{"n":"체인지업","v":139,"u":17.1},{"n":"싱커","v":149,"u":5.6}]},{"id":"u0774","name":"폴 시월드","club":"u26","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":147,"stuff":73,"control":71,"stamina":50,"arsenal":[{"n":"포심","v":147,"u":55.4},{"n":"스위퍼","v":133,"u":42.5}]},{"id":"u0775","name":"테일러 클라크","club":"u26","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":89,"control":86,"stamina":45,"arsenal":[{"n":"슬라이더","v":142,"u":29.7},{"n":"체인지업","v":145,"u":27.7},{"n":"싱커","v":153,"u":22.6},{"n":"커터","v":152,"u":18.7}]},{"id":"u0776","name":"라이언 톰슨","club":"u26","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":82,"control":79,"stamina":45,"arsenal":[{"n":"싱커","v":144,"u":62.5},{"n":"슬라이더","v":125,"u":33.2},{"n":"포심","v":147,"u":4.3}]},{"id":"u0777","name":"케빈 진켈","club":"u26","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"슬라이더","v":138,"u":48.4},{"n":"포심","v":154,"u":46.1},{"n":"싱커","v":153,"u":5.5}]},{"id":"u0778","name":"조나단 로아이시가","club":"u26","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":157,"stuff":92,"control":88,"stamina":45,"arsenal":[{"n":"싱커","v":158,"u":35.1},{"n":"체인지업","v":146,"u":27.1},{"n":"포심","v":157,"u":16.1},{"n":"커브","v":144,"u":14.8},{"n":"커터","v":154,"u":6.9}]},{"id":"u0779","name":"후안 모리요","club":"u26","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":159,"stuff":93,"control":89,"stamina":45,"arsenal":[{"n":"포심","v":159,"u":47.6},{"n":"체인지업","v":149,"u":21.0},{"n":"싱커","v":159,"u":19.6},{"n":"슬라이더","v":136,"u":11.8}]},{"id":"u0780","name":"브랜딘 가르시아","club":"u26","isP":true,"hand":"L","order":29,"role":"RP","cl":false,"arm":"over","velo":156,"stuff":94,"control":90,"stamina":45,"arsenal":[{"n":"싱커","v":156,"u":49.1},{"n":"스위퍼","v":141,"u":30.2},{"n":"커터","v":152,"u":20.7}]},{"id":"u0781","name":"헌터 굿맨","club":"u27","isP":false,"hand":"R","order":0,"pos":"C","contact":59,"power":99,"speed":60},{"id":"u0782","name":"브렛 설리반","club":"u27","isP":false,"hand":"L","order":1,"pos":"C","contact":53,"power":57,"speed":56},{"id":"u0783","name":"TJ 럼필드","club":"u27","isP":false,"hand":"L","order":2,"pos":"1B","contact":76,"power":61,"speed":55},{"id":"u0784","name":"트로이 존스턴","club":"u27","isP":false,"hand":"L","order":3,"pos":"1B","contact":69,"power":45,"speed":59},{"id":"u0785","name":"에두아르 줄리앙","club":"u27","isP":false,"hand":"L","order":4,"pos":"2B","contact":48,"power":45,"speed":60},{"id":"u0786","name":"아다엘 아마도르","club":"u27","isP":false,"hand":"S","order":5,"pos":"2B","contact":69,"power":53,"speed":55},{"id":"u0787","name":"카일 캐로스","club":"u27","isP":false,"hand":"R","order":6,"pos":"3B","contact":62,"power":60,"speed":60},{"id":"u0788","name":"윌리 카스트로","club":"u27","isP":false,"hand":"S","order":7,"pos":"3B","contact":64,"power":66,"speed":66},{"id":"u0789","name":"에제키엘 토바","club":"u27","isP":false,"hand":"R","order":8,"pos":"SS","contact":51,"power":58,"speed":64},{"id":"u0790","name":"라이언 리터","club":"u27","isP":false,"hand":"R","order":9,"pos":"SS","contact":33,"power":38,"speed":55},{"id":"u0791","name":"잭 빈","club":"u27","isP":false,"hand":"L","order":10,"pos":"LF","contact":55,"power":49,"speed":57},{"id":"u0792","name":"제이크 맥카시","club":"u27","isP":false,"hand":"L","order":11,"pos":"LF","contact":74,"power":61,"speed":90},{"id":"u0793","name":"브렌튼 도일","club":"u27","isP":false,"hand":"R","order":12,"pos":"CF","contact":50,"power":41,"speed":65},{"id":"u0794","name":"콜 캐리그","club":"u27","isP":false,"hand":"S","order":13,"pos":"CF","contact":70,"power":67,"speed":67},{"id":"u0795","name":"타일러 프리먼","club":"u27","isP":false,"hand":"R","order":14,"pos":"RF","contact":60,"power":46,"speed":62},{"id":"u0796","name":"조던 벡","club":"u27","isP":false,"hand":"R","order":15,"pos":"RF","contact":46,"power":41,"speed":57},{"id":"u0797","name":"미키 모니악","club":"u27","isP":false,"hand":"L","order":16,"pos":"DH","contact":57,"power":82,"speed":56},{"id":"u0798","name":"브랙스턴 풀포드","club":"u27","isP":false,"hand":"R","order":17,"pos":"DH","contact":38,"power":41,"speed":59},{"id":"u0799","name":"카일 프리랜드","club":"u27","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":71,"control":69,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":23.5},{"n":"커브","v":133,"u":22.2},{"n":"커터","v":141,"u":21.0},{"n":"체인지업","v":139,"u":13.5},{"n":"스위퍼","v":133,"u":9.9}]},{"id":"u0800","name":"스가노 토모유키","club":"u27","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":77,"control":75,"stamina":85,"arsenal":[{"n":"스플리터","v":140,"u":21.1},{"n":"포심","v":149,"u":20.5},{"n":"싱커","v":149,"u":19.0},{"n":"스위퍼","v":135,"u":11.2},{"n":"커터","v":143,"u":10.7}]},{"id":"u0801","name":"마이클 로렌젠","club":"u27","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":69,"control":67,"stamina":85,"arsenal":[{"n":"체인지업","v":136,"u":20.4},{"n":"싱커","v":150,"u":20.3},{"n":"포심","v":151,"u":18.9},{"n":"커터","v":145,"u":14.3},{"n":"커브","v":133,"u":10.5}]},{"id":"u0802","name":"라이언 펠트너","club":"u27","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":77,"control":75,"stamina":85,"arsenal":[{"n":"포심","v":153,"u":28.4},{"n":"슬라이더","v":143,"u":23.0},{"n":"체인지업","v":137,"u":18.6},{"n":"싱커","v":152,"u":14.1},{"n":"스위퍼","v":132,"u":10.3}]},{"id":"u0803","name":"가브리엘 휴즈","club":"u27","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":72,"control":70,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":49.7},{"n":"커브","v":127,"u":12.1},{"n":"체인지업","v":141,"u":11.1},{"n":"싱커","v":150,"u":10.4},{"n":"스위퍼","v":138,"u":8.7}]},{"id":"u0804","name":"조던 로마노","club":"u27","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":151,"stuff":83,"control":80,"stamina":50,"arsenal":[{"n":"슬라이더","v":135,"u":56.6},{"n":"포심","v":151,"u":41.5}]},{"id":"u0805","name":"브레넌 버나디노","club":"u27","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":90,"control":86,"stamina":45,"arsenal":[{"n":"싱커","v":145,"u":41.7},{"n":"커브","v":125,"u":34.5},{"n":"커터","v":138,"u":10.8},{"n":"체인지업","v":129,"u":7.4},{"n":"포심","v":146,"u":4.8}]},{"id":"u0806","name":"후안 메히아","club":"u27","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":156,"stuff":78,"control":75,"stamina":45,"arsenal":[{"n":"포심","v":156,"u":53.8},{"n":"스위퍼","v":135,"u":37.6},{"n":"싱커","v":154,"u":4.6},{"n":"체인지업","v":150,"u":2.1},{"n":"슬라이더","v":141,"u":1.9}]},{"id":"u0807","name":"지미 허겟","club":"u27","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":76,"control":73,"stamina":45,"arsenal":[{"n":"슬라이더","v":138,"u":32.9},{"n":"스위퍼","v":126,"u":27.7},{"n":"싱커","v":146,"u":22.1},{"n":"체인지업","v":137,"u":8.8},{"n":"포심","v":148,"u":8.6}]},{"id":"u0808","name":"잭 애그노스","club":"u27","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":74,"control":72,"stamina":45,"arsenal":[{"n":"포심","v":152,"u":24.7},{"n":"커터","v":148,"u":21.4},{"n":"스위퍼","v":135,"u":17.0},{"n":"싱커","v":150,"u":13.7},{"n":"슬라이더","v":137,"u":12.3}]},{"id":"u0809","name":"제이든 힐","club":"u27","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":156,"stuff":78,"control":75,"stamina":45,"arsenal":[{"n":"포심","v":156,"u":31.9},{"n":"슬라이더","v":142,"u":26.6},{"n":"체인지업","v":138,"u":21.0},{"n":"싱커","v":157,"u":20.5}]},{"id":"u0810","name":"안토니오 센자텔라","club":"u27","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":157,"stuff":86,"control":83,"stamina":45,"arsenal":[{"n":"커터","v":149,"u":33.6},{"n":"포심","v":157,"u":30.6},{"n":"싱커","v":156,"u":21.0},{"n":"커브","v":134,"u":8.5},{"n":"체인지업","v":146,"u":4.5}]},{"id":"u0811","name":"윌 스미스","club":"u28","isP":false,"hand":"R","order":0,"pos":"C","contact":64,"power":69,"speed":55},{"id":"u0812","name":"달튼 러싱","club":"u28","isP":false,"hand":"L","order":1,"pos":"C","contact":60,"power":72,"speed":55},{"id":"u0813","name":"프레디 프리먼","club":"u28","isP":false,"hand":"L","order":2,"pos":"1B","contact":73,"power":61,"speed":63},{"id":"u0814","name":"키케 에르난데스","club":"u28","isP":false,"hand":"R","order":3,"pos":"1B","contact":52,"power":53,"speed":55},{"id":"u0815","name":"미겔 로하스","club":"u28","isP":false,"hand":"R","order":4,"pos":"2B","contact":66,"power":46,"speed":56},{"id":"u0816","name":"알렉스 프릴랜드","club":"u28","isP":false,"hand":"S","order":5,"pos":"2B","contact":56,"power":48,"speed":59},{"id":"u0817","name":"맥스 먼시","club":"u28","isP":false,"hand":"L","order":6,"pos":"3B","contact":62,"power":82,"speed":58},{"id":"u0818","name":"산티아고 에스피날","club":"u28","isP":false,"hand":"R","order":7,"pos":"3B","contact":67,"power":41,"speed":55},{"id":"u0819","name":"무키 베츠","club":"u28","isP":false,"hand":"R","order":8,"pos":"SS","contact":63,"power":80,"speed":57},{"id":"u0820","name":"김혜성","club":"u28","isP":false,"hand":"L","order":9,"pos":"SS","contact":64,"power":41,"speed":60},{"id":"u0821","name":"테오스카 에르난데스","club":"u28","isP":false,"hand":"R","order":10,"pos":"LF","contact":66,"power":67,"speed":60},{"id":"u0822","name":"라이언 워드","club":"u28","isP":false,"hand":"L","order":11,"pos":"LF","contact":51,"power":49,"speed":55},{"id":"u0823","name":"앤디 파헤스","club":"u28","isP":false,"hand":"R","order":12,"pos":"CF","contact":68,"power":77,"speed":69},{"id":"u0824","name":"토미 에드먼","club":"u28","isP":false,"hand":"S","order":13,"pos":"CF","contact":60,"power":59,"speed":63},{"id":"u0825","name":"카일 터커","club":"u28","isP":false,"hand":"L","order":14,"pos":"RF","contact":56,"power":63,"speed":68},{"id":"u0826","name":"알렉스 콜","club":"u28","isP":false,"hand":"R","order":15,"pos":"RF","contact":56,"power":40,"speed":56},{"id":"u0827","name":"호수에 데 파울라","club":"u28","isP":false,"hand":"L","order":16,"pos":"DH","contact":83,"power":41,"speed":56},{"id":"u0828","name":"오타니 쇼헤이","club":"u28","isP":false,"hand":"L","order":17,"pos":"DH","contact":69,"power":86,"speed":67},{"id":"u0829","name":"타일러 글래스나우","club":"u28","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":86,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":154,"u":34.7},{"n":"커브","v":131,"u":26.3},{"n":"싱커","v":154,"u":21.3},{"n":"슬라이더","v":145,"u":17.7}]},{"id":"u0830","name":"저스틴 로블레스키","club":"u28","isP":true,"hand":"L","order":19,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":86,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":152,"u":49.1},{"n":"슬라이더","v":139,"u":28.1},{"n":"싱커","v":151,"u":8.3},{"n":"체인지업","v":138,"u":5.0},{"n":"커브","v":121,"u":4.6}]},{"id":"u0831","name":"에밋 시핸","club":"u28","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":81,"control":78,"stamina":85,"arsenal":[{"n":"포심","v":152,"u":42.8},{"n":"슬라이더","v":139,"u":29.3},{"n":"체인지업","v":138,"u":15.6},{"n":"커브","v":125,"u":12.3}]},{"id":"u0832","name":"사사키 로키","club":"u28","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":158,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":158,"u":42.0},{"n":"스플리터","v":145,"u":29.2},{"n":"슬라이더","v":139,"u":21.6},{"n":"포크","v":137,"u":7.2}]},{"id":"u0833","name":"야마모토 요시노부","club":"u28","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":155,"stuff":91,"control":87,"stamina":85,"arsenal":[{"n":"스플리터","v":147,"u":26.6},{"n":"포심","v":155,"u":26.2},{"n":"커터","v":147,"u":14.9},{"n":"커브","v":124,"u":13.2},{"n":"싱커","v":154,"u":13.1}]},{"id":"u0834","name":"태너 스캇","club":"u28","isP":true,"hand":"L","order":23,"role":"RP","cl":true,"arm":"over","velo":156,"stuff":91,"control":87,"stamina":50,"arsenal":[{"n":"슬라이더","v":144,"u":50.9},{"n":"포심","v":156,"u":49.1}]},{"id":"u0835","name":"알렉스 베시아","club":"u28","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":91,"control":87,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":55.8},{"n":"슬라이더","v":136,"u":30.2},{"n":"체인지업","v":133,"u":14.0}]},{"id":"u0836","name":"블레이크 트라이넨","club":"u28","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"스위퍼","v":135,"u":39.9},{"n":"싱커","v":153,"u":36.6},{"n":"포심","v":153,"u":12.1},{"n":"커터","v":147,"u":10.9}]},{"id":"u0837","name":"윌 클라인","club":"u28","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":157,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":157,"u":50.9},{"n":"스위퍼","v":143,"u":28.3},{"n":"커브","v":137,"u":16.1},{"n":"슬라이더","v":147,"u":4.6}]},{"id":"u0838","name":"잭 드라이어","club":"u28","isP":true,"hand":"L","order":27,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":88,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":151,"u":47.6},{"n":"슬라이더","v":143,"u":36.0},{"n":"커브","v":130,"u":16.4}]},{"id":"u0839","name":"에드가르도 엔리케스","club":"u28","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":162,"stuff":90,"control":86,"stamina":45,"arsenal":[{"n":"포심","v":162,"u":34.4},{"n":"싱커","v":162,"u":24.9},{"n":"슬라이더","v":141,"u":21.9},{"n":"커터","v":152,"u":14.6},{"n":"커브","v":132,"u":4.2}]},{"id":"u0840","name":"카일 허트","club":"u28","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"포심","v":155,"u":55.1},{"n":"체인지업","v":143,"u":35.4},{"n":"슬라이더","v":142,"u":9.4}]},{"id":"u0841","name":"루이스 캄푸사노","club":"u29","isP":false,"hand":"R","order":0,"pos":"C","contact":66,"power":63,"speed":55},{"id":"u0842","name":"프레디 퍼민","club":"u29","isP":false,"hand":"R","order":1,"pos":"C","contact":47,"power":47,"speed":56},{"id":"u0843","name":"개빈 시츠","club":"u29","isP":false,"hand":"L","order":2,"pos":"1B","contact":49,"power":68,"speed":59},{"id":"u0844","name":"타이 프랜스","club":"u29","isP":false,"hand":"R","order":3,"pos":"1B","contact":75,"power":73,"speed":56},{"id":"u0845","name":"페르난도 타티스 주니어","club":"u29","isP":false,"hand":"R","order":4,"pos":"2B","contact":73,"power":73,"speed":95},{"id":"u0846","name":"제이크 크로넨워스","club":"u29","isP":false,"hand":"L","order":5,"pos":"2B","contact":53,"power":52,"speed":65},{"id":"u0847","name":"윌 와그너","club":"u29","isP":false,"hand":"L","order":6,"pos":"3B","contact":63,"power":38,"speed":55},{"id":"u0848","name":"매니 마차도","club":"u29","isP":false,"hand":"R","order":7,"pos":"3B","contact":51,"power":81,"speed":60},{"id":"u0849","name":"송성문","club":"u29","isP":false,"hand":"L","order":8,"pos":"SS","contact":43,"power":41,"speed":69},{"id":"u0850","name":"잰더 보가츠","club":"u29","isP":false,"hand":"R","order":9,"pos":"SS","contact":55,"power":57,"speed":79},{"id":"u0851","name":"사마드 테일러","club":"u29","isP":false,"hand":"R","order":10,"pos":"LF","contact":81,"power":45,"speed":69},{"id":"u0852","name":"라몬 라우레아노","club":"u29","isP":false,"hand":"R","order":11,"pos":"LF","contact":47,"power":64,"speed":63},{"id":"u0853","name":"잭슨 메릴","club":"u29","isP":false,"hand":"L","order":12,"pos":"CF","contact":62,"power":75,"speed":85},{"id":"u0854","name":"더스틴 해리스","club":"u29","isP":false,"hand":"L","order":13,"pos":"CF","contact":83,"power":38,"speed":62},{"id":"u0855","name":"닉 카스테야노스","club":"u29","isP":false,"hand":"R","order":14,"pos":"RF","contact":43,"power":53,"speed":57},{"id":"u0856","name":"제이스 보웬","club":"u29","isP":false,"hand":"R","order":15,"pos":"RF","contact":30,"power":43,"speed":62},{"id":"u0857","name":"오스틴 헤이스","club":"u29","isP":false,"hand":"R","order":16,"pos":"DH","contact":81,"power":45,"speed":55},{"id":"u0858","name":"미겔 안두하","club":"u29","isP":false,"hand":"R","order":17,"pos":"DH","contact":64,"power":53,"speed":57},{"id":"u0859","name":"워커 뷸러","club":"u29","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":81,"control":78,"stamina":85,"arsenal":[{"n":"커터","v":145,"u":24.4},{"n":"포심","v":151,"u":20.2},{"n":"싱커","v":152,"u":19.9},{"n":"슬라이더","v":140,"u":10.5},{"n":"체인지업","v":144,"u":9.5}]},{"id":"u0860","name":"마이클 킹","club":"u29","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":88,"control":84,"stamina":85,"arsenal":[{"n":"싱커","v":150,"u":27.9},{"n":"체인지업","v":139,"u":26.4},{"n":"포심","v":152,"u":20.3},{"n":"스위퍼","v":132,"u":18.8},{"n":"슬라이더","v":138,"u":6.6}]},{"id":"u0861","name":"랜디 바스케스","club":"u29","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":85,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":153,"u":31.8},{"n":"커터","v":146,"u":24.2},{"n":"싱커","v":153,"u":16.6},{"n":"체인지업","v":143,"u":8.7},{"n":"커브","v":135,"u":7.7}]},{"id":"u0862","name":"그리핀 캐닝","club":"u29","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":76,"control":73,"stamina":85,"arsenal":[{"n":"체인지업","v":145,"u":25.0},{"n":"포심","v":152,"u":24.4},{"n":"슬라이더","v":142,"u":23.7},{"n":"싱커","v":151,"u":9.8},{"n":"커브","v":132,"u":8.6}]},{"id":"u0863","name":"헤르만 마르케스","club":"u29","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":152,"stuff":78,"control":75,"stamina":85,"arsenal":[{"n":"포심","v":152,"u":38.1},{"n":"커브","v":137,"u":31.8},{"n":"싱커","v":151,"u":13.9},{"n":"슬라이더","v":141,"u":13.0},{"n":"체인지업","v":140,"u":3.2}]},{"id":"u0864","name":"메이슨 밀러","club":"u29","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":163,"stuff":96,"control":91,"stamina":50,"arsenal":[{"n":"슬라이더","v":142,"u":49.7},{"n":"포심","v":163,"u":48.3},{"n":"체인지업","v":155,"u":1.9}]},{"id":"u0865","name":"완디 페랄타","club":"u29","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":86,"control":83,"stamina":45,"arsenal":[{"n":"싱커","v":154,"u":41.7},{"n":"체인지업","v":144,"u":34.2},{"n":"슬라이더","v":144,"u":14.8},{"n":"포심","v":155,"u":9.3}]},{"id":"u0866","name":"브래들리 로드리게스","club":"u29","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":158,"stuff":93,"control":89,"stamina":45,"arsenal":[{"n":"체인지업","v":145,"u":42.5},{"n":"포심","v":158,"u":26.3},{"n":"싱커","v":157,"u":25.2},{"n":"슬라이더","v":143,"u":6.0}]},{"id":"u0867","name":"아드리안 모레혼","club":"u29","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":160,"stuff":90,"control":86,"stamina":45,"arsenal":[{"n":"싱커","v":160,"u":47.6},{"n":"체인지업","v":148,"u":23.1},{"n":"슬라이더","v":144,"u":15.2},{"n":"포심","v":160,"u":14.2}]},{"id":"u0868","name":"제이슨 애덤","club":"u29","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":91,"control":87,"stamina":45,"arsenal":[{"n":"슬라이더","v":136,"u":37.7},{"n":"체인지업","v":142,"u":32.6},{"n":"포심","v":150,"u":23.0},{"n":"스위퍼","v":126,"u":6.7}]},{"id":"u0869","name":"카일 하트","club":"u29","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":79,"control":77,"stamina":45,"arsenal":[{"n":"싱커","v":151,"u":31.9},{"n":"스위퍼","v":134,"u":25.4},{"n":"스플리터","v":138,"u":20.0},{"n":"슬라이더","v":144,"u":14.0},{"n":"포심","v":151,"u":8.7}]},{"id":"u0870","name":"마츠이 유키","club":"u29","isP":true,"hand":"L","order":29,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":95,"control":91,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":38.1},{"n":"슬라이더","v":137,"u":30.3},{"n":"스플리터","v":134,"u":25.9},{"n":"싱커","v":146,"u":2.9},{"n":"스위퍼","v":131,"u":2.9}]},{"id":"u0871","name":"드류 캐버너","club":"u30","isP":false,"hand":"L","order":0,"pos":"C","contact":55,"power":41,"speed":56},{"id":"u0872","name":"다니엘 수색","club":"u30","isP":false,"hand":"R","order":1,"pos":"C","contact":59,"power":49,"speed":57},{"id":"u0873","name":"브렛 해리스","club":"u30","isP":false,"hand":"R","order":2,"pos":"1B","contact":33,"power":38,"speed":55},{"id":"u0874","name":"라파엘 데버스","club":"u30","isP":false,"hand":"L","order":3,"pos":"1B","contact":63,"power":94,"speed":55},{"id":"u0875","name":"루이스 아라에스","club":"u30","isP":false,"hand":"L","order":4,"pos":"2B","contact":84,"power":46,"speed":66},{"id":"u0876","name":"오슬레이비스 바사베","club":"u30","isP":false,"hand":"R","order":5,"pos":"2B","contact":46,"power":57,"speed":57},{"id":"u0877","name":"맷 채프먼","club":"u30","isP":false,"hand":"R","order":6,"pos":"3B","contact":56,"power":57,"speed":55},{"id":"u0878","name":"셰이 휘트컴","club":"u30","isP":false,"hand":"R","order":7,"pos":"3B","contact":54,"power":45,"speed":57},{"id":"u0879","name":"윌리 아다메스","club":"u30","isP":false,"hand":"R","order":8,"pos":"SS","contact":55,"power":77,"speed":60},{"id":"u0880","name":"크리스티안 코스","club":"u30","isP":false,"hand":"R","order":9,"pos":"SS","contact":51,"power":50,"speed":60},{"id":"u0881","name":"엘리엇 라모스","club":"u30","isP":false,"hand":"R","order":10,"pos":"LF","contact":65,"power":65,"speed":58},{"id":"u0882","name":"터너 힐","club":"u30","isP":false,"hand":"L","order":11,"pos":"LF","contact":51,"power":41,"speed":57},{"id":"u0883","name":"드류 길버트","club":"u30","isP":false,"hand":"L","order":12,"pos":"CF","contact":57,"power":56,"speed":58},{"id":"u0884","name":"조나 콕스","club":"u30","isP":false,"hand":"R","order":13,"pos":"CF","contact":62,"power":52,"speed":73},{"id":"u0885","name":"이정후","club":"u30","isP":false,"hand":"L","order":14,"pos":"RF","contact":69,"power":54,"speed":68},{"id":"u0886","name":"빅터 베리코토","club":"u30","isP":false,"hand":"R","order":15,"pos":"RF","contact":58,"power":57,"speed":56},{"id":"u0887","name":"브라이스 엘드리지","club":"u30","isP":false,"hand":"L","order":16,"pos":"DH","contact":67,"power":74,"speed":56},{"id":"u0888","name":"케이시 슈미트","club":"u30","isP":false,"hand":"R","order":17,"pos":"DH","contact":67,"power":86,"speed":65},{"id":"u0889","name":"로비 레이","club":"u30","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":89,"control":85,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":31.3},{"n":"슬라이더","v":139,"u":23.4},{"n":"체인지업","v":139,"u":18.6},{"n":"싱커","v":149,"u":15.2},{"n":"커브","v":128,"u":11.6}]},{"id":"u0890","name":"로건 웹","club":"u30","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"싱커","v":148,"u":29.4},{"n":"체인지업","v":138,"u":24.0},{"n":"스위퍼","v":136,"u":20.1},{"n":"포심","v":149,"u":13.6},{"n":"커터","v":145,"u":13.0}]},{"id":"u0891","name":"타일러 말리","club":"u30","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":78,"control":76,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":48.3},{"n":"스플리터","v":139,"u":29.7},{"n":"커터","v":141,"u":14.9},{"n":"슬라이더","v":137,"u":6.4}]},{"id":"u0892","name":"애드리안 하우저","club":"u30","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"싱커","v":153,"u":45.8},{"n":"포심","v":154,"u":21.7},{"n":"체인지업","v":137,"u":15.9},{"n":"슬라이더","v":142,"u":9.8},{"n":"커브","v":132,"u":6.9}]},{"id":"u0893","name":"랜든 루프","club":"u30","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"싱커","v":150,"u":34.3},{"n":"커브","v":123,"u":25.6},{"n":"체인지업","v":140,"u":20.4},{"n":"커터","v":144,"u":14.0},{"n":"포심","v":150,"u":5.8}]},{"id":"u0894","name":"케일럽 킬리안","club":"u30","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":156,"stuff":83,"control":80,"stamina":50,"arsenal":[{"n":"포심","v":156,"u":49.9},{"n":"커브","v":130,"u":23.8},{"n":"싱커","v":154,"u":13.5},{"n":"슬라이더","v":142,"u":12.8}]},{"id":"u0895","name":"JT 브루베이커","club":"u30","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":86,"control":83,"stamina":45,"arsenal":[{"n":"싱커","v":151,"u":45.1},{"n":"슬라이더","v":140,"u":26.4},{"n":"체인지업","v":143,"u":13.8},{"n":"커브","v":132,"u":8.7},{"n":"포심","v":150,"u":6.0}]},{"id":"u0896","name":"키튼 윈","club":"u30","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"스플리터","v":144,"u":45.7},{"n":"포심","v":155,"u":24.5},{"n":"싱커","v":153,"u":22.4},{"n":"슬라이더","v":142,"u":7.5}]},{"id":"u0897","name":"샘 헨치스","club":"u30","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":88,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":152,"u":33.6},{"n":"싱커","v":151,"u":26.8},{"n":"슬라이더","v":141,"u":22.6},{"n":"커브","v":130,"u":17.0}]},{"id":"u0898","name":"맷 게이지","club":"u30","isP":true,"hand":"L","order":27,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":76,"control":74,"stamina":45,"arsenal":[{"n":"슬라이더","v":136,"u":44.9},{"n":"포심","v":148,"u":33.1},{"n":"체인지업","v":137,"u":14.3},{"n":"싱커","v":150,"u":7.8}]},{"id":"u0899","name":"에릭 밀러","club":"u30","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":156,"stuff":90,"control":86,"stamina":45,"arsenal":[{"n":"싱커","v":156,"u":49.4},{"n":"슬라이더","v":138,"u":41.0},{"n":"포심","v":156,"u":6.0},{"n":"체인지업","v":141,"u":3.6}]},{"id":"u0900","name":"딜런 스미스","club":"u30","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":85,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":154,"u":57.2},{"n":"스위퍼","v":138,"u":22.3},{"n":"싱커","v":153,"u":8.3},{"n":"커브","v":130,"u":6.3},{"n":"스플리터","v":139,"u":6.0}]}]},"jp":{"schema":"sig-alias-league","version":1,"season":2026,"clubs":[{"id":"j01","name":"요미우리 자이언츠","short":"요미우리","color":"#F97709","league":"CL","div":"","logo":"npb-giants","key":"요미우리 자이언츠","park":{"name":"도쿄돔","dims":{"lf":100,"lcf":110.0,"cf":122.0,"rcf":110.0,"rf":100.0},"wall":4.2,"roof":true}},{"id":"j02","name":"한신 타이거스","short":"한신","color":"#FFE201","league":"CL","div":"","logo":"npb-tigers","key":"한신 타이거스","park":{"name":"한신 고시엔 구장","dims":{"lf":95.0,"lcf":118.0,"cf":118.0,"rcf":118.0,"rf":95.0},"wall":2.6,"roof":false}},{"id":"j03","name":"요코하마 DeNA 베이스타즈","short":"DeNA","color":"#0055A5","league":"CL","div":"","logo":"npb-baystars","key":"요코하마 DeNA 베이스타즈","park":{"name":"요코하마 스타디움","dims":{"lf":94.0,"lcf":111.4,"cf":118.0,"rcf":111.4,"rf":94.0},"wall":5,"roof":false}},{"id":"j04","name":"히로시마 도요 카프","short":"히로시마","color":"#E50012","league":"CL","div":"","logo":"npb-carp","key":"히로시마 도요 카프","park":{"name":"마쓰다 줌줌 스타디움 히로시마","dims":{"lf":101.0,"lcf":116.0,"cf":122.0,"rcf":116.0,"rf":100.0},"wall":2.6,"roof":false}},{"id":"j05","name":"도쿄 야쿠르트 스왈로즈","short":"야쿠르트","color":"#00AB5C","league":"CL","div":"","logo":"npb-swallows","key":"도쿄 야쿠르트 스왈로즈","park":{"name":"메이지진구 야구장","dims":{"lf":97.5,"lcf":112.3,"cf":120.0,"rcf":112.3,"rf":97.5},"wall":3.3,"roof":false}},{"id":"j06","name":"주니치 드래곤즈","short":"주니치","color":"#002569","league":"CL","div":"","logo":"npb-dragons","key":"주니치 드래곤즈","park":{"name":"반테린 돔 나고야","dims":{"lf":100,"lcf":110.0,"cf":122.0,"rcf":110.0,"rf":100.0},"wall":3.6,"roof":true}},{"id":"j07","name":"후쿠오카 소프트뱅크 호크스","short":"소프트뱅크","color":"#F5C700","league":"PL","div":"","logo":"npb-hawks","key":"후쿠오카 소프트뱅크 호크스","park":{"name":"미즈호 PayPay 돔 후쿠오카","dims":{"lf":100,"lcf":110.0,"cf":122.0,"rcf":110.0,"rf":100.0},"wall":4.2,"roof":true}},{"id":"j08","name":"홋카이도 닛폰햄 파이터스","short":"닛폰햄","color":"#006298","league":"PL","div":"","logo":"npb-fighters","key":"홋카이도 닛폰햄 파이터스","park":{"name":"에스콘 필드 홋카이도","dims":{"lf":98.0,"lcf":113.1,"cf":122.0,"rcf":113.9,"rf":100.0},"wall":2.6,"roof":true}},{"id":"j09","name":"오릭스 버팔로즈","short":"오릭스","color":"#B08F3E","league":"PL","div":"","logo":"npb-buffaloes","key":"오릭스 버팔로즈","park":{"name":"교세라 돔 오사카","dims":{"lf":100.0,"lcf":116.0,"cf":122.0,"rcf":116.0,"rf":100.0},"wall":4.2,"roof":true}},{"id":"j10","name":"도호쿠 라쿠텐 골든이글스","short":"라쿠텐","color":"#860010","league":"PL","div":"","logo":"npb-eagles","key":"도호쿠 라쿠텐 골든이글스","park":{"name":"라쿠텐 모바일 최강 파크 미야기","dims":{"lf":100.1,"lcf":110.0,"cf":122.0,"rcf":112.0,"rf":100.1},"wall":2.6,"roof":false}},{"id":"j11","name":"사이타마 세이부 라이온즈","short":"세이부","color":"#1F366A","league":"PL","div":"","logo":"npb-lions","key":"사이타마 세이부 라이온즈","park":{"name":"베루나 돔","dims":{"lf":100.0,"lcf":116.0,"cf":122.0,"rcf":116.0,"rf":100.0},"wall":2.6,"roof":true}},{"id":"j12","name":"치바 롯데 마린즈","short":"지바롯데","color":"#1A1A1A","league":"PL","div":"","logo":"npb-marines","key":"치바 롯데 마린즈","park":{"name":"ZOZO 마린 스타디움","dims":{"lf":99.5,"lcf":112.3,"cf":122.0,"rcf":112.3,"rf":99.5},"wall":2.6,"roof":false}}],"players":[{"id":"j0001","name":"야마세 신노스케","club":"j01","isP":false,"hand":"R","order":0,"pos":"C","contact":43,"power":42,"speed":55},{"id":"j0002","name":"키시다 유키노리","club":"j01","isP":false,"hand":"R","order":1,"pos":"C","contact":55,"power":54,"speed":55},{"id":"j0003","name":"바비 달벡","club":"j01","isP":false,"hand":"R","order":2,"pos":"1B","contact":59,"power":83,"speed":55},{"id":"j0004","name":"마스다 리쿠","club":"j01","isP":false,"hand":"R","order":3,"pos":"1B","contact":54,"power":61,"speed":56},{"id":"j0005","name":"요시카와 나오키","club":"j01","isP":false,"hand":"L","order":4,"pos":"2B","contact":56,"power":42,"speed":62},{"id":"j0006","name":"우라타 슌스케","club":"j01","isP":false,"hand":"L","order":5,"pos":"2B","contact":65,"power":38,"speed":95},{"id":"j0007","name":"이시즈카 유세이","club":"j01","isP":false,"hand":"R","order":6,"pos":"3B","contact":48,"power":38,"speed":55},{"id":"j0008","name":"사카모토 하야토","club":"j01","isP":false,"hand":"R","order":7,"pos":"3B","contact":35,"power":56,"speed":55},{"id":"j0009","name":"이즈구치 유타","club":"j01","isP":false,"hand":"L","order":8,"pos":"SS","contact":63,"power":53,"speed":65},{"id":"j0010","name":"코하마 유토","club":"j01","isP":false,"hand":"R","order":9,"pos":"SS","contact":43,"power":42,"speed":55},{"id":"j0011","name":"마츠모토 고","club":"j01","isP":false,"hand":"R","order":10,"pos":"LF","contact":66,"power":43,"speed":74},{"id":"j0012","name":"마루 요시히로","club":"j01","isP":false,"hand":"L","order":11,"pos":"LF","contact":49,"power":48,"speed":56},{"id":"j0013","name":"사사키 슌스케","club":"j01","isP":false,"hand":"L","order":12,"pos":"CF","contact":59,"power":58,"speed":65},{"id":"j0014","name":"트레이 캐비지","club":"j01","isP":false,"hand":"L","order":13,"pos":"CF","contact":54,"power":69,"speed":59},{"id":"j0015","name":"히라야마 코타","club":"j01","isP":false,"hand":"R","order":14,"pos":"RF","contact":58,"power":50,"speed":60},{"id":"j0016","name":"사사하라 미사키","club":"j01","isP":false,"hand":"R","order":15,"pos":"RF","contact":47,"power":46,"speed":56},{"id":"j0017","name":"나카야마 라이토","club":"j01","isP":false,"hand":"L","order":16,"pos":"DH","contact":40,"power":46,"speed":58},{"id":"j0018","name":"오오시로 타쿠미","club":"j01","isP":false,"hand":"L","order":17,"pos":"DH","contact":62,"power":60,"speed":55},{"id":"j0019","name":"이노우에 하루토","club":"j01","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":90,"control":86,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":33.3},{"n":"커터","v":142,"u":26.7},{"n":"슬라이더","v":136,"u":20.0},{"n":"포크","v":136,"u":13.3},{"n":"투심","v":146,"u":6.7}]},{"id":"j0020","name":"포레스트 휘틀리","club":"j01","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":88,"control":85,"stamina":85,"arsenal":[{"n":"포심","v":153,"u":33.3},{"n":"커터","v":147,"u":26.7},{"n":"너클커브","v":133,"u":20.0},{"n":"스플리터","v":143,"u":13.3},{"n":"스위퍼","v":138,"u":6.7}]},{"id":"j0021","name":"타케마루 카즈유키","club":"j01","isP":true,"hand":"L","order":20,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":66.7},{"n":"슬라이더","v":135,"u":33.3}]},{"id":"j0022","name":"토고 쇼세이","club":"j01","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":88,"control":84,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":40.0},{"n":"포크","v":135,"u":30.0},{"n":"슬라이더","v":135,"u":20.0},{"n":"커브","v":123,"u":10.0}]},{"id":"j0023","name":"오가사와라 신노스케","club":"j01","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":145,"stuff":88,"control":85,"stamina":85,"arsenal":[{"n":"포심","v":145,"u":33.3},{"n":"체인지업","v":130,"u":26.7},{"n":"너클커브","v":125,"u":20.0},{"n":"커터","v":139,"u":13.3},{"n":"스위퍼","v":130,"u":6.7}]},{"id":"j0024","name":"라이델 마르티네스","club":"j01","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":154,"stuff":93,"control":89,"stamina":50,"arsenal":[{"n":"포심","v":154,"u":33.3},{"n":"스플리터","v":144,"u":26.7},{"n":"슬라이더","v":142,"u":20.0},{"n":"투심","v":152,"u":13.3},{"n":"체인지업","v":139,"u":6.7}]},{"id":"j0025","name":"후나바사마 히로마사","club":"j01","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"슬라이더","v":135,"u":50.0},{"n":"슈트","v":143,"u":33.3},{"n":"포심","v":147,"u":16.7}]},{"id":"j0026","name":"모리타 슌야","club":"j01","isP":true,"hand":"L","order":25,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":66.7},{"n":"슬라이더","v":136,"u":33.3}]},{"id":"j0027","name":"홋타 켄신","club":"j01","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":94,"control":90,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":33.3},{"n":"체인지업","v":131,"u":26.7},{"n":"커터","v":140,"u":20.0},{"n":"스플리터","v":136,"u":13.3},{"n":"커브","v":122,"u":6.7}]},{"id":"j0028","name":"타나카 에이토","club":"j01","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":92,"control":88,"stamina":45,"arsenal":[{"n":"슈트","v":145,"u":33.3},{"n":"스위퍼","v":134,"u":26.7},{"n":"포크","v":137,"u":20.0},{"n":"포심","v":149,"u":13.3},{"n":"커브","v":125,"u":6.7}]},{"id":"j0029","name":"오타 타이세이","club":"j01","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":89,"control":86,"stamina":45,"arsenal":[{"n":"포심","v":153,"u":66.7},{"n":"포크","v":141,"u":33.3}]},{"id":"j0030","name":"나카가와 코타","club":"j01","isP":true,"hand":"L","order":29,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":40.0},{"n":"포크","v":134,"u":30.0},{"n":"슈트","v":142,"u":20.0},{"n":"슬라이더","v":134,"u":10.0}]},{"id":"j0031","name":"후시미 토라이","club":"j02","isP":false,"hand":"R","order":0,"pos":"C","contact":50,"power":38,"speed":55},{"id":"j0032","name":"사카모토 세이시로","club":"j02","isP":false,"hand":"R","order":1,"pos":"C","contact":42,"power":63,"speed":57},{"id":"j0033","name":"오오야마 유스케","club":"j02","isP":false,"hand":"R","order":2,"pos":"1B","contact":69,"power":72,"speed":55},{"id":"j0034","name":"키나미 세이야","club":"j02","isP":false,"hand":"L","order":3,"pos":"1B","contact":47,"power":42,"speed":57},{"id":"j0035","name":"나카노 타쿠무","club":"j02","isP":false,"hand":"L","order":4,"pos":"2B","contact":70,"power":38,"speed":65},{"id":"j0036","name":"우에다 카이","club":"j02","isP":false,"hand":"S","order":5,"pos":"2B","contact":84,"power":38,"speed":63},{"id":"j0037","name":"사토 테루아키","club":"j02","isP":false,"hand":"L","order":6,"pos":"3B","contact":76,"power":99,"speed":64},{"id":"j0038","name":"타테이시 마사히로","club":"j02","isP":false,"hand":"R","order":7,"pos":"3B","contact":41,"power":46,"speed":56},{"id":"j0039","name":"모토야마 히유","club":"j02","isP":false,"hand":"L","order":8,"pos":"SS","contact":55,"power":38,"speed":58},{"id":"j0040","name":"쿠마가이 타카히로","club":"j02","isP":false,"hand":"R","order":9,"pos":"SS","contact":47,"power":38,"speed":62},{"id":"j0041","name":"마에가와 우쿄","club":"j02","isP":false,"hand":"L","order":10,"pos":"LF","contact":49,"power":54,"speed":55},{"id":"j0042","name":"후쿠시마 케인","club":"j02","isP":false,"hand":"L","order":11,"pos":"LF","contact":52,"power":38,"speed":63},{"id":"j0043","name":"타카테라 노조무","club":"j02","isP":false,"hand":"L","order":12,"pos":"CF","contact":49,"power":43,"speed":68},{"id":"j0044","name":"치카모토 코지","club":"j02","isP":false,"hand":"L","order":13,"pos":"CF","contact":76,"power":51,"speed":68},{"id":"j0045","name":"모리시타 쇼타","club":"j02","isP":false,"hand":"R","order":14,"pos":"RF","contact":71,"power":97,"speed":58},{"id":"j0046","name":"오노데라 단","club":"j02","isP":false,"hand":"R","order":15,"pos":"RF","contact":30,"power":38,"speed":55},{"id":"j0047","name":"시마무라 린시로","club":"j02","isP":false,"hand":"L","order":16,"pos":"DH","contact":42,"power":42,"speed":55},{"id":"j0048","name":"캠 더베이니","club":"j02","isP":false,"hand":"R","order":17,"pos":"DH","contact":30,"power":38,"speed":55},{"id":"j0049","name":"무라카미 쇼키","club":"j02","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":145,"stuff":91,"control":87,"stamina":85,"arsenal":[{"n":"포심","v":145,"u":33.3},{"n":"커터","v":139,"u":26.7},{"n":"체인지업","v":130,"u":20.0},{"n":"투심","v":143,"u":13.3},{"n":"슬라이더","v":133,"u":6.7}]},{"id":"j0050","name":"사이키 히로토","club":"j02","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":87,"control":84,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":40.0},{"n":"포크","v":138,"u":30.0},{"n":"슬라이더","v":138,"u":20.0},{"n":"커브","v":126,"u":10.0}]},{"id":"j0051","name":"오타케 고타로","club":"j02","isP":true,"hand":"L","order":20,"role":"SP","cl":false,"arm":"over","velo":138,"stuff":86,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":138,"u":33.3},{"n":"체인지업","v":123,"u":26.7},{"n":"투심","v":136,"u":20.0},{"n":"커터","v":132,"u":13.3},{"n":"슬라이더","v":126,"u":6.7}]},{"id":"j0052","name":"타카하시 하루토","club":"j02","isP":true,"hand":"L","order":21,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":91,"control":87,"stamina":85,"arsenal":[{"n":"투심","v":145,"u":40.0},{"n":"포심","v":147,"u":30.0},{"n":"슬라이더","v":135,"u":20.0},{"n":"커터","v":141,"u":10.0}]},{"id":"j0053","name":"이토 마사시","club":"j02","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":85,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":142,"u":66.7},{"n":"슬라이더","v":130,"u":33.3}]},{"id":"j0054","name":"라파엘 돌리스","club":"j02","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":152,"stuff":89,"control":85,"stamina":50,"arsenal":[{"n":"투심","v":150,"u":50.0},{"n":"슬라이더","v":140,"u":33.3},{"n":"스플리터","v":142,"u":16.7}]},{"id":"j0055","name":"오요카와 마사키","club":"j02","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"포심","v":147,"u":66.7},{"n":"슬라이더","v":135,"u":33.3}]},{"id":"j0056","name":"기리시키 다쿠마","club":"j02","isP":true,"hand":"L","order":25,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":75,"control":73,"stamina":45,"arsenal":[{"n":"포심","v":147,"u":66.7},{"n":"슬라이더","v":135,"u":33.3}]},{"id":"j0057","name":"키노시타 리토","club":"j02","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":156,"stuff":92,"control":88,"stamina":45,"arsenal":[{"n":"포심","v":156,"u":33.3},{"n":"투심","v":154,"u":26.7},{"n":"포크","v":144,"u":20.0},{"n":"슬라이더","v":144,"u":13.3},{"n":"커브","v":132,"u":6.7}]},{"id":"j0058","name":"쿠도 타이세이","club":"j02","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":158,"stuff":95,"control":91,"stamina":45,"arsenal":[{"n":"커터","v":152,"u":40.0},{"n":"포심","v":158,"u":30.0},{"n":"포크","v":146,"u":20.0},{"n":"슬라이더","v":146,"u":10.0}]},{"id":"j0059","name":"이와자키 스구루","club":"j02","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":141,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":141,"u":40.0},{"n":"체인지업","v":126,"u":30.0},{"n":"슬라이더","v":129,"u":20.0},{"n":"커터","v":135,"u":10.0}]},{"id":"j0060","name":"오카도메 히데타카","club":"j02","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":97,"control":92,"stamina":45,"arsenal":[{"n":"슬라이더","v":133,"u":33.3},{"n":"포심","v":145,"u":26.7},{"n":"투심","v":143,"u":20.0},{"n":"커브","v":121,"u":13.3},{"n":"포크","v":133,"u":6.7}]},{"id":"j0061","name":"토바시라 야스타카","club":"j03","isP":false,"hand":"L","order":0,"pos":"C","contact":48,"power":42,"speed":56},{"id":"j0062","name":"마츠오 시온","club":"j03","isP":false,"hand":"R","order":1,"pos":"C","contact":58,"power":49,"speed":56},{"id":"j0063","name":"사노 케이타","club":"j03","isP":false,"hand":"L","order":2,"pos":"1B","contact":62,"power":53,"speed":55},{"id":"j0064","name":"다얀 비시에도","club":"j03","isP":false,"hand":"R","order":3,"pos":"1B","contact":59,"power":42,"speed":55},{"id":"j0065","name":"미모리 마사키","club":"j03","isP":false,"hand":"L","order":4,"pos":"2B","contact":54,"power":38,"speed":73},{"id":"j0066","name":"하야시 타쿠마","club":"j03","isP":false,"hand":"L","order":5,"pos":"2B","contact":47,"power":44,"speed":62},{"id":"j0067","name":"츠츠고 요시토모","club":"j03","isP":false,"hand":"L","order":6,"pos":"3B","contact":62,"power":87,"speed":55},{"id":"j0068","name":"미야자키 토시로","club":"j03","isP":false,"hand":"R","order":7,"pos":"3B","contact":60,"power":62,"speed":55},{"id":"j0069","name":"미야시타 아사히","club":"j03","isP":false,"hand":"R","order":8,"pos":"SS","contact":61,"power":65,"speed":58},{"id":"j0070","name":"쿄다 요타","club":"j03","isP":false,"hand":"L","order":9,"pos":"SS","contact":49,"power":42,"speed":56},{"id":"j0071","name":"카츠마타 아츠시","club":"j03","isP":false,"hand":"L","order":10,"pos":"LF","contact":69,"power":47,"speed":58},{"id":"j0072","name":"와타라이 류키","club":"j03","isP":false,"hand":"L","order":11,"pos":"LF","contact":66,"power":54,"speed":62},{"id":"j0073","name":"카지와라 코키","club":"j03","isP":false,"hand":"L","order":12,"pos":"CF","contact":44,"power":42,"speed":57},{"id":"j0074","name":"에비나 타츠오","club":"j03","isP":false,"hand":"R","order":13,"pos":"CF","contact":55,"power":49,"speed":62},{"id":"j0075","name":"제라르 엔카나시온","club":"j03","isP":false,"hand":"R","order":14,"pos":"RF","contact":72,"power":80,"speed":56},{"id":"j0076","name":"이노우에 토모야","club":"j03","isP":false,"hand":"R","order":15,"pos":"RF","contact":45,"power":46,"speed":55},{"id":"j0077","name":"쿠퍼 험멜","club":"j03","isP":false,"hand":"S","order":16,"pos":"DH","contact":46,"power":58,"speed":55},{"id":"j0078","name":"마키 슈고","club":"j03","isP":false,"hand":"R","order":17,"pos":"DH","contact":69,"power":99,"speed":57},{"id":"j0079","name":"아즈마 카츠키","club":"j03","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":88,"control":84,"stamina":85,"arsenal":[{"n":"투심","v":141,"u":33.3},{"n":"체인지업","v":128,"u":26.7},{"n":"슬라이더","v":131,"u":20.0},{"n":"포심","v":143,"u":13.3},{"n":"커터","v":137,"u":6.7}]},{"id":"j0080","name":"이시다 유타로","club":"j03","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":66.7},{"n":"슬라이더","v":135,"u":33.3}]},{"id":"j0081","name":"타이라 켄타로","club":"j03","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":84,"control":80,"stamina":85,"arsenal":[{"n":"포심","v":143,"u":66.7},{"n":"슬라이더","v":131,"u":33.3}]},{"id":"j0082","name":"오가타 슈토","club":"j03","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":84,"control":80,"stamina":85,"arsenal":[{"n":"포심","v":154,"u":66.7},{"n":"슬라이더","v":142,"u":33.3}]},{"id":"j0083","name":"시노기 켄타로","club":"j03","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":77,"control":74,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":66.7},{"n":"슬라이더","v":135,"u":33.3}]},{"id":"j0084","name":"야마사키 야스아키","club":"j03","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":148,"stuff":70,"control":68,"stamina":50,"arsenal":[{"n":"포심","v":148,"u":66.7},{"n":"슬라이더","v":136,"u":33.3}]},{"id":"j0085","name":"나카가와 코","club":"j03","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":88,"control":84,"stamina":45,"arsenal":[{"n":"포크","v":137,"u":50.0},{"n":"포심","v":149,"u":33.3},{"n":"너클커브","v":129,"u":16.7}]},{"id":"j0086","name":"션 레이놀즈","club":"j03","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":92,"control":88,"stamina":45,"arsenal":[{"n":"커터","v":148,"u":50.0},{"n":"포심","v":154,"u":33.3},{"n":"스플리터","v":144,"u":16.7}]},{"id":"j0087","name":"이세 히로무","club":"j03","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":66.7},{"n":"슬라이더","v":137,"u":33.3}]},{"id":"j0088","name":"호세 루이스","club":"j03","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":85,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":151,"u":66.7},{"n":"슬라이더","v":139,"u":33.3}]},{"id":"j0089","name":"요시노 테루키","club":"j03","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":86,"control":83,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":40.0},{"n":"커터","v":142,"u":30.0},{"n":"포크","v":136,"u":20.0},{"n":"커브","v":124,"u":10.0}]},{"id":"j0090","name":"하마치 마스미","club":"j03","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":95,"control":90,"stamina":45,"arsenal":[{"n":"커터","v":142,"u":50.0},{"n":"포심","v":148,"u":33.3},{"n":"슬라이더","v":136,"u":16.7}]},{"id":"j0091","name":"모치마루 타이키","club":"j04","isP":false,"hand":"L","order":0,"pos":"C","contact":38,"power":52,"speed":55},{"id":"j0092","name":"이시하라 토모키","club":"j04","isP":false,"hand":"R","order":1,"pos":"C","contact":43,"power":41,"speed":55},{"id":"j0093","name":"사토 케이스케","club":"j04","isP":false,"hand":"L","order":2,"pos":"1B","contact":44,"power":55,"speed":56},{"id":"j0094","name":"엘레우리스 몬테로","club":"j04","isP":false,"hand":"R","order":3,"pos":"1B","contact":53,"power":63,"speed":55},{"id":"j0095","name":"키쿠치 료스케","club":"j04","isP":false,"hand":"R","order":4,"pos":"2B","contact":54,"power":51,"speed":58},{"id":"j0096","name":"카츠다 나루","club":"j04","isP":false,"hand":"L","order":5,"pos":"2B","contact":44,"power":38,"speed":60},{"id":"j0097","name":"사카쿠라 쇼고","club":"j04","isP":false,"hand":"L","order":6,"pos":"3B","contact":59,"power":64,"speed":58},{"id":"j0098","name":"사사키 타이","club":"j04","isP":false,"hand":"R","order":7,"pos":"3B","contact":60,"power":50,"speed":58},{"id":"j0099","name":"코조노 카이토","club":"j04","isP":false,"hand":"L","order":8,"pos":"SS","contact":61,"power":40,"speed":59},{"id":"j0100","name":"야노 마사야","club":"j04","isP":false,"hand":"L","order":9,"pos":"SS","contact":33,"power":42,"speed":57},{"id":"j0101","name":"산드로 파비안","club":"j04","isP":false,"hand":"R","order":10,"pos":"LF","contact":50,"power":76,"speed":55},{"id":"j0102","name":"아키야마 쇼고","club":"j04","isP":false,"hand":"L","order":11,"pos":"LF","contact":67,"power":47,"speed":55},{"id":"j0103","name":"오모리 미노루","club":"j04","isP":false,"hand":"L","order":12,"pos":"CF","contact":50,"power":50,"speed":68},{"id":"j0104","name":"나카무라 쇼세이","club":"j04","isP":false,"hand":"R","order":13,"pos":"CF","contact":56,"power":54,"speed":55},{"id":"j0105","name":"나바라 노리히코","club":"j04","isP":false,"hand":"R","order":14,"pos":"RF","contact":58,"power":47,"speed":62},{"id":"j0106","name":"노마 타카요시","club":"j04","isP":false,"hand":"L","order":15,"pos":"RF","contact":44,"power":38,"speed":59},{"id":"j0107","name":"히라카와 렌","club":"j04","isP":false,"hand":"S","order":16,"pos":"DH","contact":39,"power":42,"speed":55},{"id":"j0108","name":"마에카와 세이타","club":"j04","isP":false,"hand":"R","order":17,"pos":"DH","contact":30,"power":38,"speed":55},{"id":"j0109","name":"토코다 히로키","club":"j04","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":86,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":142,"u":33.3},{"n":"투심","v":140,"u":26.7},{"n":"커터","v":136,"u":20.0},{"n":"슬라이더","v":130,"u":13.3},{"n":"체인지업","v":127,"u":6.7}]},{"id":"j0110","name":"모리시타 마사토","club":"j04","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":66.7},{"n":"슬라이더","v":135,"u":33.3}]},{"id":"j0111","name":"쿠리바야시 료지","club":"j04","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":86,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":143,"u":66.7},{"n":"슬라이더","v":131,"u":33.3}]},{"id":"j0112","name":"오카모토 슌","club":"j04","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":79,"control":76,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":66.7},{"n":"슬라이더","v":135,"u":33.3}]},{"id":"j0113","name":"모리 쇼헤이","club":"j04","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":143,"u":66.7},{"n":"슬라이더","v":131,"u":33.3}]},{"id":"j0114","name":"모리우라 다이스케","club":"j04","isP":true,"hand":"L","order":23,"role":"RP","cl":true,"arm":"over","velo":150,"stuff":88,"control":85,"stamina":50,"arsenal":[{"n":"포심","v":150,"u":40.0},{"n":"체인지업","v":135,"u":30.0},{"n":"슬라이더","v":138,"u":20.0},{"n":"커브","v":126,"u":10.0}]},{"id":"j0115","name":"테일러 헌","club":"j04","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":92,"control":88,"stamina":45,"arsenal":[{"n":"포심","v":153,"u":40.0},{"n":"스플리터","v":143,"u":30.0},{"n":"투심","v":151,"u":20.0},{"n":"슬라이더","v":141,"u":10.0}]},{"id":"j0116","name":"엔도 아츠시","club":"j04","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"포심","v":147,"u":40.0},{"n":"체인지업","v":132,"u":30.0},{"n":"커브","v":123,"u":20.0},{"n":"커터","v":141,"u":10.0}]},{"id":"j0117","name":"츠지 타이가","club":"j04","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":77,"control":74,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":66.7},{"n":"슬라이더","v":134,"u":33.3}]},{"id":"j0118","name":"타카 타이치","club":"j04","isP":true,"hand":"L","order":27,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":91,"control":87,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":33.3},{"n":"슬라이더","v":136,"u":26.7},{"n":"포크","v":136,"u":20.0},{"n":"커터","v":142,"u":13.3},{"n":"체인지업","v":133,"u":6.7}]},{"id":"j0119","name":"프레디 타녹","club":"j04","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"포심","v":151,"u":66.7},{"n":"슬라이더","v":139,"u":33.3}]},{"id":"j0120","name":"나카자키 쇼타","club":"j04","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":66.7},{"n":"슬라이더","v":134,"u":33.3}]},{"id":"j0121","name":"코가 유다이","club":"j05","isP":false,"hand":"R","order":0,"pos":"C","contact":61,"power":40,"speed":57},{"id":"j0122","name":"스즈키 쿄","club":"j05","isP":false,"hand":"R","order":1,"pos":"C","contact":41,"power":46,"speed":57},{"id":"j0123","name":"아카하네 요시히로","club":"j05","isP":false,"hand":"R","order":2,"pos":"1B","contact":56,"power":51,"speed":65},{"id":"j0124","name":"호세 오수나","club":"j05","isP":false,"hand":"R","order":3,"pos":"1B","contact":49,"power":63,"speed":55},{"id":"j0125","name":"우치야마 소마","club":"j05","isP":false,"hand":"R","order":4,"pos":"2B","contact":53,"power":51,"speed":58},{"id":"j0126","name":"타나카 하루토","club":"j05","isP":false,"hand":"L","order":5,"pos":"2B","contact":50,"power":46,"speed":56},{"id":"j0127","name":"타케오카 류세이","club":"j05","isP":false,"hand":"L","order":6,"pos":"3B","contact":50,"power":48,"speed":56},{"id":"j0128","name":"마츠시타 아유토","club":"j05","isP":false,"hand":"R","order":7,"pos":"3B","contact":55,"power":46,"speed":56},{"id":"j0129","name":"나가오카 히데키","club":"j05","isP":false,"hand":"L","order":8,"pos":"SS","contact":58,"power":53,"speed":60},{"id":"j0130","name":"이시이 타쿠미","club":"j05","isP":false,"hand":"R","order":9,"pos":"SS","contact":30,"power":42,"speed":56},{"id":"j0131","name":"도밍고 산타나","club":"j05","isP":false,"hand":"R","order":10,"pos":"LF","contact":59,"power":71,"speed":55},{"id":"j0132","name":"니시무라 루이토","club":"j05","isP":false,"hand":"L","order":11,"pos":"LF","contact":67,"power":42,"speed":55},{"id":"j0133","name":"이와타 유키히로","club":"j05","isP":false,"hand":"L","order":12,"pos":"CF","contact":60,"power":40,"speed":95},{"id":"j0134","name":"히구마 몬텔","club":"j05","isP":false,"hand":"R","order":13,"pos":"CF","contact":67,"power":50,"speed":63},{"id":"j0135","name":"마스다 슈","club":"j05","isP":false,"hand":"R","order":14,"pos":"RF","contact":72,"power":56,"speed":59},{"id":"j0136","name":"마루야마 카즈야","club":"j05","isP":false,"hand":"L","order":15,"pos":"RF","contact":83,"power":54,"speed":62},{"id":"j0137","name":"시오미 야스타카","club":"j05","isP":false,"hand":"R","order":16,"pos":"DH","contact":35,"power":46,"speed":56},{"id":"j0138","name":"이토 류이","club":"j05","isP":false,"hand":"R","order":17,"pos":"DH","contact":30,"power":44,"speed":57},{"id":"j0139","name":"오쿠가와 야스노부","club":"j05","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":86,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":40.0},{"n":"슬라이더","v":136,"u":30.0},{"n":"포크","v":136,"u":20.0},{"n":"커브","v":124,"u":10.0}]},{"id":"j0140","name":"야마노 타이치","club":"j05","isP":true,"hand":"L","order":19,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":88,"control":85,"stamina":85,"arsenal":[{"n":"슬라이더","v":135,"u":33.3},{"n":"포심","v":147,"u":26.7},{"n":"투심","v":145,"u":20.0},{"n":"포크","v":135,"u":13.3},{"n":"커브","v":123,"u":6.7}]},{"id":"j0141","name":"마츠모토 켄고","club":"j05","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":146,"stuff":79,"control":77,"stamina":85,"arsenal":[{"n":"포심","v":146,"u":66.7},{"n":"슬라이더","v":134,"u":33.3}]},{"id":"j0142","name":"요시무라 코지로","club":"j05","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":76,"control":73,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":66.7},{"n":"슬라이더","v":136,"u":33.3}]},{"id":"j0143","name":"타카하시 케이지","club":"j05","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":78,"control":76,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":66.7},{"n":"슬라이더","v":137,"u":33.3}]},{"id":"j0144","name":"호세 퀴하다","club":"j05","isP":true,"hand":"L","order":23,"role":"RP","cl":true,"arm":"over","velo":150,"stuff":81,"control":78,"stamina":50,"arsenal":[{"n":"포심","v":150,"u":66.7},{"n":"슬라이더","v":138,"u":33.3}]},{"id":"j0145","name":"시미즈 노보루","club":"j05","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":66.7},{"n":"슬라이더","v":134,"u":33.3}]},{"id":"j0146","name":"호시 토모야","club":"j05","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":87,"control":83,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":40.0},{"n":"포크","v":137,"u":30.0},{"n":"슬라이더","v":137,"u":20.0},{"n":"커터","v":143,"u":10.0}]},{"id":"j0147","name":"히로사와 유","club":"j05","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":86,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":153,"u":40.0},{"n":"체인지업","v":138,"u":30.0},{"n":"슬라이더","v":141,"u":20.0},{"n":"포크","v":141,"u":10.0}]},{"id":"j0148","name":"마루야마 쇼타","club":"j05","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":81,"control":79,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":66.7},{"n":"슬라이더","v":137,"u":33.3}]},{"id":"j0149","name":"사카구치 코스케","club":"j05","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":84,"control":80,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":66.7},{"n":"슬라이더","v":138,"u":33.3}]},{"id":"j0150","name":"헤수스 리란소","club":"j05","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":93,"control":89,"stamina":45,"arsenal":[{"n":"포심","v":153,"u":50.0},{"n":"슬라이더","v":141,"u":33.3},{"n":"체인지업","v":138,"u":16.7}]},{"id":"j0151","name":"카토 타쿠마","club":"j06","isP":false,"hand":"R","order":0,"pos":"C","contact":30,"power":38,"speed":56},{"id":"j0152","name":"이시이 유타","club":"j06","isP":false,"hand":"R","order":1,"pos":"C","contact":63,"power":53,"speed":55},{"id":"j0153","name":"미겔 사노","club":"j06","isP":false,"hand":"R","order":2,"pos":"1B","contact":49,"power":97,"speed":55},{"id":"j0154","name":"제이슨 보슬러","club":"j06","isP":false,"hand":"L","order":3,"pos":"1B","contact":39,"power":60,"speed":55},{"id":"j0155","name":"야마모토 야스히로","club":"j06","isP":false,"hand":"R","order":4,"pos":"2B","contact":35,"power":42,"speed":55},{"id":"j0156","name":"타나카 미키야","club":"j06","isP":false,"hand":"R","order":5,"pos":"2B","contact":56,"power":41,"speed":65},{"id":"j0157","name":"타카하시 슈헤이","club":"j06","isP":false,"hand":"L","order":6,"pos":"3B","contact":59,"power":38,"speed":55},{"id":"j0158","name":"이시카와 타카야","club":"j06","isP":false,"hand":"R","order":7,"pos":"3B","contact":58,"power":64,"speed":56},{"id":"j0159","name":"무라마츠 카이토","club":"j06","isP":false,"hand":"L","order":8,"pos":"SS","contact":61,"power":49,"speed":59},{"id":"j0160","name":"츠치다 류쿠","club":"j06","isP":false,"hand":"L","order":9,"pos":"SS","contact":34,"power":46,"speed":55},{"id":"j0161","name":"호소카와 세이야","club":"j06","isP":false,"hand":"R","order":10,"pos":"LF","contact":51,"power":80,"speed":58},{"id":"j0162","name":"후쿠모토 유마","club":"j06","isP":false,"hand":"R","order":11,"pos":"LF","contact":76,"power":38,"speed":55},{"id":"j0163","name":"오카바야시 유키","club":"j06","isP":false,"hand":"L","order":12,"pos":"CF","contact":53,"power":46,"speed":57},{"id":"j0164","name":"하나다 아사히","club":"j06","isP":false,"hand":"R","order":13,"pos":"CF","contact":56,"power":54,"speed":56},{"id":"j0165","name":"우카이 코스케","club":"j06","isP":false,"hand":"R","order":14,"pos":"RF","contact":54,"power":58,"speed":56},{"id":"j0166","name":"이타야마 유타로","club":"j06","isP":false,"hand":"L","order":15,"pos":"RF","contact":54,"power":56,"speed":56},{"id":"j0167","name":"아베 토시키","club":"j06","isP":false,"hand":"R","order":16,"pos":"DH","contact":60,"power":47,"speed":55},{"id":"j0168","name":"후쿠나가 히로키","club":"j06","isP":false,"hand":"R","order":17,"pos":"DH","contact":68,"power":59,"speed":72},{"id":"j0169","name":"카네마루 유메토","club":"j06","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":66.7},{"n":"슬라이더","v":137,"u":33.3}]},{"id":"j0170","name":"야나기 유야","club":"j06","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":88,"control":85,"stamina":85,"arsenal":[{"n":"포심","v":142,"u":33.3},{"n":"커터","v":136,"u":26.7},{"n":"포크","v":130,"u":20.0},{"n":"슬라이더","v":130,"u":13.3},{"n":"커브","v":118,"u":6.7}]},{"id":"j0171","name":"오노 유다이","club":"j06","isP":true,"hand":"L","order":20,"role":"SP","cl":false,"arm":"over","velo":142,"stuff":88,"control":84,"stamina":85,"arsenal":[{"n":"포심","v":142,"u":40.0},{"n":"커터","v":136,"u":30.0},{"n":"투심","v":140,"u":20.0},{"n":"체인지업","v":127,"u":10.0}]},{"id":"j0172","name":"타카하시 히로토","club":"j06","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":87,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":154,"u":40.0},{"n":"스플리터","v":144,"u":30.0},{"n":"커터","v":148,"u":20.0},{"n":"커브","v":130,"u":10.0}]},{"id":"j0173","name":"카일 뮬러","club":"j06","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":147,"stuff":87,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":147,"u":33.3},{"n":"너클커브","v":127,"u":26.7},{"n":"커터","v":141,"u":20.0},{"n":"체인지업","v":132,"u":13.3},{"n":"투심","v":145,"u":6.7}]},{"id":"j0174","name":"마츠야마 신야","club":"j06","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":154,"stuff":92,"control":88,"stamina":50,"arsenal":[{"n":"포심","v":154,"u":66.7},{"n":"포크","v":142,"u":33.3}]},{"id":"j0175","name":"하시모토 유키","club":"j06","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":77,"control":75,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":66.7},{"n":"슬라이더","v":138,"u":33.3}]},{"id":"j0176","name":"사이토 코키","club":"j06","isP":true,"hand":"L","order":25,"role":"RP","cl":false,"arm":"over","velo":139,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":139,"u":66.7},{"n":"슬라이더","v":127,"u":33.3}]},{"id":"j0177","name":"요시다 세이야","club":"j06","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":88,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":33.3},{"n":"커터","v":140,"u":26.7},{"n":"체인지업","v":131,"u":20.0},{"n":"슬라이더","v":134,"u":13.3},{"n":"커브","v":122,"u":6.7}]},{"id":"j0178","name":"후지시마 켄토","club":"j06","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":142,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"포심","v":142,"u":66.7},{"n":"슬라이더","v":130,"u":33.3}]},{"id":"j0179","name":"스기우라 토시히로","club":"j06","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":82,"control":79,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":66.7},{"n":"슬라이더","v":137,"u":33.3}]},{"id":"j0180","name":"모리 히로토","club":"j06","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":97,"control":95,"stamina":45,"arsenal":[{"n":"슬라이더","v":138,"u":33.3},{"n":"커터","v":144,"u":26.7},{"n":"포심","v":150,"u":20.0},{"n":"투심","v":148,"u":13.3},{"n":"커브","v":126,"u":6.7}]},{"id":"j0181","name":"우미노 타카시","club":"j07","isP":false,"hand":"R","order":0,"pos":"C","contact":42,"power":40,"speed":55},{"id":"j0182","name":"야마모토 유다이","club":"j07","isP":false,"hand":"R","order":1,"pos":"C","contact":64,"power":62,"speed":55},{"id":"j0183","name":"히로세 류타","club":"j07","isP":false,"hand":"R","order":2,"pos":"1B","contact":51,"power":42,"speed":55},{"id":"j0184","name":"야마카와 호타카","club":"j07","isP":false,"hand":"R","order":3,"pos":"1B","contact":36,"power":82,"speed":55},{"id":"j0185","name":"마키하라 타이세이","club":"j07","isP":false,"hand":"L","order":4,"pos":"2B","contact":74,"power":47,"speed":67},{"id":"j0186","name":"이마미야 켄타","club":"j07","isP":false,"hand":"R","order":5,"pos":"2B","contact":55,"power":45,"speed":55},{"id":"j0187","name":"쿠리하라 료야","club":"j07","isP":false,"hand":"L","order":6,"pos":"3B","contact":65,"power":99,"speed":55},{"id":"j0188","name":"노무라 이사미","club":"j07","isP":false,"hand":"R","order":7,"pos":"3B","contact":54,"power":56,"speed":58},{"id":"j0189","name":"쇼지 유다이","club":"j07","isP":false,"hand":"L","order":8,"pos":"SS","contact":57,"power":40,"speed":79},{"id":"j0190","name":"카와세 히카루","club":"j07","isP":false,"hand":"L","order":9,"pos":"SS","contact":45,"power":38,"speed":55},{"id":"j0191","name":"카와무라 유토","club":"j07","isP":false,"hand":"L","order":10,"pos":"LF","contact":30,"power":38,"speed":57},{"id":"j0192","name":"사사가와 요시야스","club":"j07","isP":false,"hand":"L","order":11,"pos":"LF","contact":30,"power":38,"speed":55},{"id":"j0193","name":"슈토 우쿄","club":"j07","isP":false,"hand":"L","order":12,"pos":"CF","contact":66,"power":45,"speed":88},{"id":"j0194","name":"타니가와라 켄타","club":"j07","isP":false,"hand":"L","order":13,"pos":"CF","contact":50,"power":38,"speed":56},{"id":"j0195","name":"야나기마치 타츠루","club":"j07","isP":false,"hand":"L","order":14,"pos":"RF","contact":63,"power":43,"speed":55},{"id":"j0196","name":"마사키 토모야","club":"j07","isP":false,"hand":"R","order":15,"pos":"RF","contact":66,"power":99,"speed":55},{"id":"j0197","name":"야나기타 유키","club":"j07","isP":false,"hand":"L","order":16,"pos":"DH","contact":75,"power":74,"speed":55},{"id":"j0198","name":"콘도 켄스케","club":"j07","isP":false,"hand":"L","order":17,"pos":"DH","contact":77,"power":94,"speed":62},{"id":"j0199","name":"오츠 료스케","club":"j07","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":146,"stuff":87,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":146,"u":33.3},{"n":"체인지업","v":131,"u":26.7},{"n":"슬라이더","v":134,"u":20.0},{"n":"커터","v":140,"u":13.3},{"n":"포크","v":134,"u":6.7}]},{"id":"j0200","name":"우와사와 나오유키","club":"j07","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":88,"control":84,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":33.3},{"n":"포크","v":136,"u":26.7},{"n":"커터","v":142,"u":20.0},{"n":"슬라이더","v":136,"u":13.3},{"n":"투심","v":146,"u":6.7}]},{"id":"j0201","name":"마츠모토 하루","club":"j07","isP":true,"hand":"L","order":20,"role":"SP","cl":false,"arm":"over","velo":146,"stuff":87,"control":83,"stamina":85,"arsenal":[{"n":"포심","v":146,"u":33.3},{"n":"슬라이더","v":134,"u":26.7},{"n":"커브","v":122,"u":20.0},{"n":"체인지업","v":131,"u":13.3},{"n":"커터","v":140,"u":6.7}]},{"id":"j0202","name":"마에다 유고","club":"j07","isP":true,"hand":"L","order":21,"role":"SP","cl":false,"arm":"over","velo":144,"stuff":90,"control":86,"stamina":85,"arsenal":[{"n":"포심","v":144,"u":33.3},{"n":"포크","v":132,"u":26.7},{"n":"슬라이더","v":132,"u":20.0},{"n":"커브","v":120,"u":13.3},{"n":"체인지업","v":129,"u":6.7}]},{"id":"j0203","name":"리반 모이넬로","club":"j07","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":96,"control":92,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":33.3},{"n":"커터","v":142,"u":26.7},{"n":"커브","v":124,"u":20.0},{"n":"체인지업","v":133,"u":13.3},{"n":"스위퍼","v":133,"u":6.7}]},{"id":"j0204","name":"스기야마 카즈키","club":"j07","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":153,"stuff":84,"control":81,"stamina":50,"arsenal":[{"n":"포심","v":153,"u":66.7},{"n":"슬라이더","v":141,"u":33.3}]},{"id":"j0205","name":"스즈키 고타","club":"j07","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":91,"control":87,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":40.0},{"n":"커터","v":139,"u":30.0},{"n":"포크","v":133,"u":20.0},{"n":"슬라이더","v":133,"u":10.0}]},{"id":"j0206","name":"마츠모토 유키","club":"j07","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"포심","v":152,"u":40.0},{"n":"슬라이더","v":140,"u":30.0},{"n":"포크","v":140,"u":20.0},{"n":"커브","v":128,"u":10.0}]},{"id":"j0207","name":"키무라 히카루","club":"j07","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":86,"control":83,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":40.0},{"n":"스플리터","v":138,"u":30.0},{"n":"투심","v":146,"u":20.0},{"n":"커브","v":124,"u":10.0}]},{"id":"j0208","name":"다윈손 에르난데스","club":"j07","isP":true,"hand":"L","order":27,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":93,"control":89,"stamina":45,"arsenal":[{"n":"포심","v":154,"u":50.0},{"n":"슬라이더","v":142,"u":33.3},{"n":"커브","v":130,"u":16.7}]},{"id":"j0209","name":"로베르토 오수나","club":"j07","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":154,"u":33.3},{"n":"슬라이더","v":142,"u":26.7},{"n":"커터","v":148,"u":20.0},{"n":"체인지업","v":139,"u":13.3},{"n":"투심","v":152,"u":6.7}]},{"id":"j0210","name":"츠모리 유키","club":"j07","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":93,"control":88,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":50.0},{"n":"슬라이더","v":137,"u":33.3},{"n":"포크","v":137,"u":16.7}]},{"id":"j0211","name":"타미야 유아","club":"j08","isP":false,"hand":"L","order":0,"pos":"C","contact":63,"power":56,"speed":59},{"id":"j0212","name":"신토 유야","club":"j08","isP":false,"hand":"R","order":1,"pos":"C","contact":47,"power":67,"speed":55},{"id":"j0213","name":"키요미야 코타로","club":"j08","isP":false,"hand":"L","order":2,"pos":"1B","contact":55,"power":79,"speed":57},{"id":"j0214","name":"요시다 켄고","club":"j08","isP":false,"hand":"R","order":3,"pos":"1B","contact":64,"power":70,"speed":56},{"id":"j0215","name":"나라마 타이키","club":"j08","isP":false,"hand":"R","order":4,"pos":"2B","contact":58,"power":48,"speed":63},{"id":"j0216","name":"오츠카 루안","club":"j08","isP":false,"hand":"L","order":5,"pos":"2B","contact":37,"power":62,"speed":55},{"id":"j0217","name":"아리조노 나오키","club":"j08","isP":false,"hand":"R","order":6,"pos":"3B","contact":51,"power":42,"speed":57},{"id":"j0218","name":"군지 유야","club":"j08","isP":false,"hand":"R","order":7,"pos":"3B","contact":59,"power":53,"speed":55},{"id":"j0219","name":"미즈노 타츠키","club":"j08","isP":false,"hand":"L","order":8,"pos":"SS","contact":71,"power":58,"speed":73},{"id":"j0220","name":"야마가타 슈","club":"j08","isP":false,"hand":"R","order":9,"pos":"SS","contact":51,"power":38,"speed":57},{"id":"j0221","name":"미즈타니 슌","club":"j08","isP":false,"hand":"R","order":10,"pos":"LF","contact":55,"power":61,"speed":57},{"id":"j0222","name":"노무라 유키","club":"j08","isP":false,"hand":"R","order":11,"pos":"LF","contact":61,"power":73,"speed":59},{"id":"j0223","name":"이소바타 료타","club":"j08","isP":false,"hand":"L","order":12,"pos":"CF","contact":51,"power":38,"speed":69},{"id":"j0224","name":"로돌포 카스트로","club":"j08","isP":false,"hand":"R","order":13,"pos":"CF","contact":48,"power":65,"speed":59},{"id":"j0225","name":"호소카와 료헤이","club":"j08","isP":false,"hand":"L","order":14,"pos":"RF","contact":49,"power":44,"speed":64},{"id":"j0226","name":"만나미 츄세이","club":"j08","isP":false,"hand":"R","order":15,"pos":"RF","contact":61,"power":81,"speed":55},{"id":"j0227","name":"프란밀 레예스","club":"j08","isP":false,"hand":"R","order":16,"pos":"DH","contact":78,"power":99,"speed":55},{"id":"j0228","name":"시바타 레오","club":"j08","isP":false,"hand":"L","order":17,"pos":"DH","contact":91,"power":42,"speed":55},{"id":"j0229","name":"아리하라 코헤이","club":"j08","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":146,"stuff":78,"control":75,"stamina":85,"arsenal":[{"n":"포심","v":146,"u":66.7},{"n":"슬라이더","v":134,"u":33.3}]},{"id":"j0230","name":"키타야마 코키","club":"j08","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":87,"control":84,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":33.3},{"n":"포크","v":138,"u":26.7},{"n":"커터","v":144,"u":20.0},{"n":"커브","v":126,"u":13.3},{"n":"체인지업","v":135,"u":6.7}]},{"id":"j0231","name":"카토 타카유키","club":"j08","isP":true,"hand":"L","order":20,"role":"SP","cl":false,"arm":"over","velo":138,"stuff":86,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":138,"u":66.7},{"n":"슬라이더","v":126,"u":33.3}]},{"id":"j0232","name":"타츠 코타","club":"j08","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":66.7},{"n":"슬라이더","v":138,"u":33.3}]},{"id":"j0233","name":"이토 히로미","club":"j08","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":66.7},{"n":"슬라이더","v":136,"u":33.3}]},{"id":"j0234","name":"야나가와 타이세이","club":"j08","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":153,"stuff":92,"control":88,"stamina":50,"arsenal":[{"n":"포심","v":153,"u":50.0},{"n":"포크","v":141,"u":33.3},{"n":"커터","v":147,"u":16.7}]},{"id":"j0235","name":"시마모토 히로야","club":"j08","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":144,"stuff":87,"control":83,"stamina":45,"arsenal":[{"n":"포크","v":132,"u":40.0},{"n":"포심","v":144,"u":30.0},{"n":"슬라이더","v":132,"u":20.0},{"n":"슈트","v":140,"u":10.0}]},{"id":"j0236","name":"우에하라 켄타","club":"j08","isP":true,"hand":"L","order":25,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":80,"control":77,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":66.7},{"n":"슬라이더","v":137,"u":33.3}]},{"id":"j0237","name":"타나카 세이기","club":"j08","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":79,"control":76,"stamina":45,"arsenal":[{"n":"포심","v":151,"u":66.7},{"n":"슬라이더","v":139,"u":33.3}]},{"id":"j0238","name":"호리 미즈키","club":"j08","isP":true,"hand":"L","order":27,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":87,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":40.0},{"n":"슬라이더","v":136,"u":30.0},{"n":"포크","v":136,"u":20.0},{"n":"커터","v":142,"u":10.0}]},{"id":"j0239","name":"쑨이레이","club":"j08","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":154,"stuff":87,"control":83,"stamina":45,"arsenal":[{"n":"포심","v":154,"u":40.0},{"n":"체인지업","v":139,"u":30.0},{"n":"스플리터","v":144,"u":20.0},{"n":"커터","v":148,"u":10.0}]},{"id":"j0240","name":"야마모토 타쿠미","club":"j08","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":75,"control":73,"stamina":45,"arsenal":[{"n":"포심","v":151,"u":66.7},{"n":"슬라이더","v":139,"u":33.3}]},{"id":"j0241","name":"후쿠나가 쇼","club":"j09","isP":false,"hand":"R","order":0,"pos":"C","contact":30,"power":42,"speed":55},{"id":"j0242","name":"와카츠키 켄야","club":"j09","isP":false,"hand":"R","order":1,"pos":"C","contact":50,"power":42,"speed":55},{"id":"j0243","name":"밥 시모어","club":"j09","isP":false,"hand":"L","order":2,"pos":"1B","contact":30,"power":50,"speed":55},{"id":"j0244","name":"야마나카 료마","club":"j09","isP":false,"hand":"L","order":3,"pos":"1B","contact":61,"power":43,"speed":57},{"id":"j0245","name":"노구치 토모야","club":"j09","isP":false,"hand":"L","order":4,"pos":"2B","contact":50,"power":49,"speed":57},{"id":"j0246","name":"오타 료","club":"j09","isP":false,"hand":"R","order":5,"pos":"2B","contact":68,"power":55,"speed":55},{"id":"j0247","name":"무네 유마","club":"j09","isP":false,"hand":"L","order":6,"pos":"3B","contact":57,"power":63,"speed":62},{"id":"j0248","name":"니시노 마사히로","club":"j09","isP":false,"hand":"L","order":7,"pos":"3B","contact":49,"power":38,"speed":55},{"id":"j0249","name":"쿠레바야시 코타로","club":"j09","isP":false,"hand":"R","order":8,"pos":"SS","contact":62,"power":70,"speed":56},{"id":"j0250","name":"기보 쇼","club":"j09","isP":false,"hand":"L","order":9,"pos":"SS","contact":32,"power":38,"speed":57},{"id":"j0251","name":"니시카와 료마","club":"j09","isP":false,"hand":"L","order":10,"pos":"LF","contact":65,"power":60,"speed":56},{"id":"j0252","name":"나카가와 케이타","club":"j09","isP":false,"hand":"R","order":11,"pos":"LF","contact":59,"power":51,"speed":58},{"id":"j0253","name":"무기타니 유스케","club":"j09","isP":false,"hand":"L","order":12,"pos":"CF","contact":30,"power":42,"speed":57},{"id":"j0254","name":"와타나베 하루토","club":"j09","isP":false,"hand":"L","order":13,"pos":"CF","contact":51,"power":45,"speed":75},{"id":"j0255","name":"키타 료토","club":"j09","isP":false,"hand":"L","order":14,"pos":"RF","contact":62,"power":59,"speed":59},{"id":"j0256","name":"히로오카 타이시","club":"j09","isP":false,"hand":"R","order":15,"pos":"RF","contact":40,"power":42,"speed":55},{"id":"j0257","name":"모리 토모야","club":"j09","isP":false,"hand":"L","order":16,"pos":"DH","contact":56,"power":64,"speed":55},{"id":"j0258","name":"스기모토 유타로","club":"j09","isP":false,"hand":"R","order":17,"pos":"DH","contact":32,"power":38,"speed":55},{"id":"j0259","name":"쿠리 아렌","club":"j09","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":143,"u":66.7},{"n":"슬라이더","v":131,"u":33.3}]},{"id":"j0260","name":"션 젤리","club":"j09","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":146,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"포심","v":146,"u":66.7},{"n":"슬라이더","v":134,"u":33.3}]},{"id":"j0261","name":"타카시마 타이토","club":"j09","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":75,"control":73,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":66.7},{"n":"슬라이더","v":138,"u":33.3}]},{"id":"j0262","name":"소타니 류헤이","club":"j09","isP":true,"hand":"L","order":21,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":79,"control":77,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":66.7},{"n":"슬라이더","v":136,"u":33.3}]},{"id":"j0263","name":"앤더슨 에스피노자","club":"j09","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":86,"control":83,"stamina":85,"arsenal":[{"n":"투심","v":148,"u":33.3},{"n":"너클커브","v":130,"u":26.7},{"n":"슬라이더","v":138,"u":20.0},{"n":"체인지업","v":135,"u":13.3},{"n":"커터","v":144,"u":6.7}]},{"id":"j0264","name":"안드레스 마차도","club":"j09","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":157,"stuff":94,"control":90,"stamina":50,"arsenal":[{"n":"체인지업","v":142,"u":40.0},{"n":"포심","v":157,"u":30.0},{"n":"슬라이더","v":145,"u":20.0},{"n":"투심","v":155,"u":10.0}]},{"id":"j0265","name":"무쿠노키 렌","club":"j09","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":90,"control":87,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":40.0},{"n":"포크","v":138,"u":30.0},{"n":"투심","v":148,"u":20.0},{"n":"슬라이더","v":138,"u":10.0}]},{"id":"j0266","name":"야마자키 소이치로","club":"j09","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"포심","v":152,"u":50.0},{"n":"스플리터","v":142,"u":33.3},{"n":"슬라이더","v":140,"u":16.7}]},{"id":"j0267","name":"테라니시 나루키","club":"j09","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":79,"control":76,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":66.7},{"n":"슬라이더","v":138,"u":33.3}]},{"id":"j0268","name":"요시다 코세이","club":"j09","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":79,"control":76,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":66.7},{"n":"슬라이더","v":133,"u":33.3}]},{"id":"j0269","name":"이리야마 카이토","club":"j09","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":85,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":66.7},{"n":"슬라이더","v":138,"u":33.3}]},{"id":"j0270","name":"카타야마 라이쿠","club":"j09","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":81,"control":78,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":66.7},{"n":"슬라이더","v":133,"u":33.3}]},{"id":"j0271","name":"오타 히카루","club":"j10","isP":false,"hand":"R","order":0,"pos":"C","contact":44,"power":45,"speed":55},{"id":"j0272","name":"호리우치 켄고","club":"j10","isP":false,"hand":"L","order":1,"pos":"C","contact":38,"power":42,"speed":56},{"id":"j0273","name":"와타나베 요시아키","club":"j10","isP":false,"hand":"L","order":2,"pos":"1B","contact":57,"power":41,"speed":55},{"id":"j0274","name":"야스다 유마","club":"j10","isP":false,"hand":"L","order":3,"pos":"1B","contact":68,"power":65,"speed":55},{"id":"j0275","name":"코부카타 히로토","club":"j10","isP":false,"hand":"L","order":4,"pos":"2B","contact":48,"power":38,"speed":65},{"id":"j0276","name":"쿠로카와 후미야","club":"j10","isP":false,"hand":"L","order":5,"pos":"2B","contact":57,"power":47,"speed":57},{"id":"j0277","name":"타이라 류야","club":"j10","isP":false,"hand":"R","order":6,"pos":"3B","contact":56,"power":60,"speed":68},{"id":"j0278","name":"시게나가 아키라","club":"j10","isP":false,"hand":"R","order":7,"pos":"3B","contact":39,"power":38,"speed":55},{"id":"j0279","name":"무네야마 루이","club":"j10","isP":false,"hand":"L","order":8,"pos":"SS","contact":67,"power":66,"speed":60},{"id":"j0280","name":"무라바야시 이츠키","club":"j10","isP":false,"hand":"R","order":9,"pos":"SS","contact":63,"power":45,"speed":64},{"id":"j0281","name":"나카시마 다이스케","club":"j10","isP":false,"hand":"L","order":10,"pos":"LF","contact":66,"power":47,"speed":67},{"id":"j0282","name":"카슨 맥커스커","club":"j10","isP":false,"hand":"R","order":11,"pos":"LF","contact":57,"power":95,"speed":55},{"id":"j0283","name":"타츠미 료스케","club":"j10","isP":false,"hand":"L","order":12,"pos":"CF","contact":63,"power":64,"speed":64},{"id":"j0284","name":"요시노 소시","club":"j10","isP":false,"hand":"R","order":13,"pos":"CF","contact":30,"power":38,"speed":55},{"id":"j0285","name":"오고 유야","club":"j10","isP":false,"hand":"L","order":14,"pos":"RF","contact":51,"power":42,"speed":64},{"id":"j0286","name":"사토 나오키","club":"j10","isP":false,"hand":"R","order":15,"pos":"RF","contact":57,"power":58,"speed":59},{"id":"j0287","name":"아사무라 히데토","club":"j10","isP":false,"hand":"R","order":16,"pos":"DH","contact":48,"power":63,"speed":56},{"id":"j0288","name":"루크 보이트","club":"j10","isP":false,"hand":"R","order":17,"pos":"DH","contact":30,"power":38,"speed":55},{"id":"j0289","name":"하야카와 타카히사","club":"j10","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":85,"control":82,"stamina":85,"arsenal":[{"n":"포심","v":143,"u":66.7},{"n":"슬라이더","v":131,"u":33.3}]},{"id":"j0290","name":"쇼지 코세이","club":"j10","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":150,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"포심","v":150,"u":66.7},{"n":"슬라이더","v":138,"u":33.3}]},{"id":"j0291","name":"코자 타츠키","club":"j10","isP":true,"hand":"L","order":20,"role":"SP","cl":false,"arm":"over","velo":145,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":145,"u":66.7},{"n":"슬라이더","v":133,"u":33.3}]},{"id":"j0292","name":"타키나카 료타","club":"j10","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":79,"control":76,"stamina":85,"arsenal":[{"n":"포심","v":143,"u":66.7},{"n":"슬라이더","v":131,"u":33.3}]},{"id":"j0293","name":"마에다 켄타","club":"j10","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":89,"control":85,"stamina":85,"arsenal":[{"n":"슬라이더","v":136,"u":33.3},{"n":"스플리터","v":138,"u":26.7},{"n":"포심","v":148,"u":20.0},{"n":"투심","v":146,"u":13.3},{"n":"커브","v":124,"u":6.7}]},{"id":"j0294","name":"후지히라 쇼마","club":"j10","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":152,"stuff":90,"control":86,"stamina":50,"arsenal":[{"n":"포심","v":152,"u":50.0},{"n":"포크","v":140,"u":33.3},{"n":"슬라이더","v":140,"u":16.7}]},{"id":"j0295","name":"카지야 렌","club":"j10","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":84,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":66.7},{"n":"슬라이더","v":133,"u":33.3}]},{"id":"j0296","name":"쿠타니 류","club":"j10","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":90,"control":87,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":33.3},{"n":"체인지업","v":133,"u":26.7},{"n":"슬라이더","v":136,"u":20.0},{"n":"슈트","v":144,"u":13.3},{"n":"포크","v":136,"u":6.7}]},{"id":"j0297","name":"타이 카츠토시","club":"j10","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":84,"control":80,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":66.7},{"n":"슬라이더","v":138,"u":33.3}]},{"id":"j0298","name":"니시가키 마사야","club":"j10","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":150,"stuff":76,"control":73,"stamina":45,"arsenal":[{"n":"포심","v":150,"u":66.7},{"n":"슬라이더","v":138,"u":33.3}]},{"id":"j0299","name":"스즈키 소라","club":"j10","isP":true,"hand":"L","order":28,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":70,"control":68,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":66.7},{"n":"슬라이더","v":136,"u":33.3}]},{"id":"j0300","name":"시바타 다이치","club":"j10","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":151,"stuff":67,"control":66,"stamina":45,"arsenal":[{"n":"포심","v":151,"u":66.7},{"n":"슬라이더","v":139,"u":33.3}]},{"id":"j0301","name":"코지마 타이가","club":"j11","isP":false,"hand":"L","order":0,"pos":"C","contact":64,"power":60,"speed":55},{"id":"j0302","name":"코가 유토","club":"j11","isP":false,"hand":"R","order":1,"pos":"C","contact":63,"power":48,"speed":57},{"id":"j0303","name":"타일러 네빈","club":"j11","isP":false,"hand":"R","order":2,"pos":"1B","contact":63,"power":87,"speed":55},{"id":"j0304","name":"히라사와 타이가","club":"j11","isP":false,"hand":"L","order":3,"pos":"1B","contact":59,"power":46,"speed":56},{"id":"j0305","name":"토노사키 슈타","club":"j11","isP":false,"hand":"R","order":4,"pos":"2B","contact":33,"power":46,"speed":56},{"id":"j0306","name":"이시이 카즈나리","club":"j11","isP":false,"hand":"L","order":5,"pos":"2B","contact":54,"power":61,"speed":55},{"id":"j0307","name":"야마무라 타카요시","club":"j11","isP":false,"hand":"L","order":6,"pos":"3B","contact":43,"power":42,"speed":55},{"id":"j0308","name":"와타나베 세이야","club":"j11","isP":false,"hand":"R","order":7,"pos":"3B","contact":60,"power":60,"speed":58},{"id":"j0309","name":"타키자와 나츠오","club":"j11","isP":false,"hand":"L","order":8,"pos":"SS","contact":67,"power":40,"speed":69},{"id":"j0310","name":"겐다 소스케","club":"j11","isP":false,"hand":"L","order":9,"pos":"SS","contact":49,"power":40,"speed":56},{"id":"j0311","name":"쿠와하라 마사유키","club":"j11","isP":false,"hand":"R","order":10,"pos":"LF","contact":51,"power":50,"speed":57},{"id":"j0312","name":"히루마 타쿠야","club":"j11","isP":false,"hand":"L","order":11,"pos":"LF","contact":65,"power":38,"speed":55},{"id":"j0313","name":"니시카와 마나야","club":"j11","isP":false,"hand":"L","order":12,"pos":"CF","contact":51,"power":45,"speed":60},{"id":"j0314","name":"키시 준이치로","club":"j11","isP":false,"hand":"R","order":13,"pos":"CF","contact":55,"power":40,"speed":58},{"id":"j0315","name":"하세가와 신야","club":"j11","isP":false,"hand":"R","order":14,"pos":"RF","contact":63,"power":75,"speed":63},{"id":"j0316","name":"알렉산더 카나리오","club":"j11","isP":false,"hand":"R","order":15,"pos":"RF","contact":58,"power":67,"speed":69},{"id":"j0317","name":"린안커","club":"j11","isP":false,"hand":"L","order":16,"pos":"DH","contact":49,"power":63,"speed":55},{"id":"j0318","name":"나카무라 타케야","club":"j11","isP":false,"hand":"R","order":17,"pos":"DH","contact":53,"power":42,"speed":55},{"id":"j0319","name":"스미다 치히로","club":"j11","isP":true,"hand":"L","order":18,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":89,"control":85,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":33.3},{"n":"커브","v":124,"u":26.7},{"n":"포크","v":136,"u":20.0},{"n":"체인지업","v":133,"u":13.3},{"n":"스위퍼","v":133,"u":6.7}]},{"id":"j0320","name":"타이라 카이마","club":"j11","isP":true,"hand":"R","order":19,"role":"SP","cl":false,"arm":"over","velo":154,"stuff":93,"control":89,"stamina":85,"arsenal":[{"n":"포심","v":154,"u":33.3},{"n":"커터","v":148,"u":26.7},{"n":"스위퍼","v":139,"u":20.0},{"n":"체인지업","v":139,"u":13.3},{"n":"스플리터","v":144,"u":6.7}]},{"id":"j0321","name":"타카하시 코나","club":"j11","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":151,"stuff":87,"control":84,"stamina":85,"arsenal":[{"n":"포심","v":151,"u":33.3},{"n":"스위퍼","v":136,"u":26.7},{"n":"포크","v":139,"u":20.0},{"n":"커터","v":145,"u":13.3},{"n":"싱커","v":149,"u":6.7}]},{"id":"j0322","name":"타케우치 나츠키","club":"j11","isP":true,"hand":"L","order":21,"role":"SP","cl":false,"arm":"over","velo":146,"stuff":84,"control":81,"stamina":85,"arsenal":[{"n":"포심","v":146,"u":66.7},{"n":"슬라이더","v":134,"u":33.3}]},{"id":"j0323","name":"와타나베 유타로","club":"j11","isP":true,"hand":"R","order":22,"role":"SP","cl":false,"arm":"over","velo":148,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":148,"u":66.7},{"n":"슬라이더","v":136,"u":33.3}]},{"id":"j0324","name":"카이노 히로시","club":"j11","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":156,"stuff":91,"control":87,"stamina":50,"arsenal":[{"n":"포심","v":156,"u":50.0},{"n":"슬라이더","v":144,"u":33.3},{"n":"포크","v":144,"u":16.7}]},{"id":"j0325","name":"시노하라 히비키","club":"j11","isP":true,"hand":"R","order":24,"role":"RP","cl":false,"arm":"over","velo":153,"stuff":89,"control":85,"stamina":45,"arsenal":[{"n":"포심","v":153,"u":50.0},{"n":"슬라이더","v":141,"u":33.3},{"n":"체인지업","v":138,"u":16.7}]},{"id":"j0326","name":"트레이 윈겐터","club":"j11","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":155,"stuff":92,"control":88,"stamina":45,"arsenal":[{"n":"포심","v":155,"u":50.0},{"n":"슬라이더","v":143,"u":33.3},{"n":"체인지업","v":140,"u":16.7}]},{"id":"j0327","name":"사토 슌스케","club":"j11","isP":true,"hand":"L","order":26,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":79,"control":76,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":66.7},{"n":"슬라이더","v":137,"u":33.3}]},{"id":"j0328","name":"모리와키 료스케","club":"j11","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":145,"stuff":85,"control":82,"stamina":45,"arsenal":[{"n":"포심","v":145,"u":66.7},{"n":"슬라이더","v":133,"u":33.3}]},{"id":"j0329","name":"마메다 타이시","club":"j11","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":92,"control":88,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":40.0},{"n":"슬라이더","v":136,"u":30.0},{"n":"포크","v":136,"u":20.0},{"n":"커브","v":124,"u":10.0}]},{"id":"j0330","name":"쿠로다 마사야","club":"j11","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":80,"control":77,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":66.7},{"n":"슬라이더","v":137,"u":33.3}]},{"id":"j0331","name":"마츠카와 코","club":"j12","isP":false,"hand":"R","order":0,"pos":"C","contact":39,"power":38,"speed":55},{"id":"j0332","name":"사토 토시야","club":"j12","isP":false,"hand":"L","order":1,"pos":"C","contact":51,"power":71,"speed":56},{"id":"j0333","name":"네프탈리 소토","club":"j12","isP":false,"hand":"R","order":2,"pos":"1B","contact":50,"power":74,"speed":55},{"id":"j0334","name":"이케다 라이토","club":"j12","isP":false,"hand":"R","order":3,"pos":"1B","contact":50,"power":38,"speed":59},{"id":"j0335","name":"오가와 류세이","club":"j12","isP":false,"hand":"L","order":4,"pos":"2B","contact":60,"power":41,"speed":64},{"id":"j0336","name":"우에다 큐토","club":"j12","isP":false,"hand":"L","order":5,"pos":"2B","contact":56,"power":67,"speed":55},{"id":"j0337","name":"야스다 히사노리","club":"j12","isP":false,"hand":"L","order":6,"pos":"3B","contact":61,"power":57,"speed":55},{"id":"j0338","name":"테라치 류세이","club":"j12","isP":false,"hand":"L","order":7,"pos":"3B","contact":51,"power":49,"speed":55},{"id":"j0339","name":"토모스기 아츠키","club":"j12","isP":false,"hand":"R","order":8,"pos":"SS","contact":54,"power":38,"speed":58},{"id":"j0340","name":"야마사키 츠요시","club":"j12","isP":false,"hand":"L","order":9,"pos":"SS","contact":47,"power":42,"speed":58},{"id":"j0341","name":"니시카와 미쇼","club":"j12","isP":false,"hand":"R","order":10,"pos":"LF","contact":71,"power":52,"speed":57},{"id":"j0342","name":"이노우에 코타","club":"j12","isP":false,"hand":"R","order":11,"pos":"LF","contact":38,"power":70,"speed":55},{"id":"j0343","name":"타카베 아키토","club":"j12","isP":false,"hand":"L","order":12,"pos":"CF","contact":52,"power":38,"speed":58},{"id":"j0344","name":"타케다 아이토","club":"j12","isP":false,"hand":"R","order":13,"pos":"CF","contact":46,"power":42,"speed":58},{"id":"j0345","name":"야마모토 다이토","club":"j12","isP":false,"hand":"R","order":14,"pos":"RF","contact":43,"power":50,"speed":55},{"id":"j0346","name":"후지와라 쿄타","club":"j12","isP":false,"hand":"L","order":15,"pos":"RF","contact":59,"power":56,"speed":68},{"id":"j0347","name":"그레고리 폴랑코","club":"j12","isP":false,"hand":"L","order":16,"pos":"DH","contact":39,"power":58,"speed":55},{"id":"j0348","name":"야마구치 코키","club":"j12","isP":false,"hand":"R","order":17,"pos":"DH","contact":67,"power":99,"speed":55},{"id":"j0349","name":"앤드리 잭슨","club":"j12","isP":true,"hand":"R","order":18,"role":"SP","cl":false,"arm":"over","velo":153,"stuff":83,"control":80,"stamina":85,"arsenal":[{"n":"포심","v":153,"u":66.7},{"n":"슬라이더","v":141,"u":33.3}]},{"id":"j0350","name":"오지마 카즈야","club":"j12","isP":true,"hand":"L","order":19,"role":"SP","cl":false,"arm":"over","velo":145,"stuff":82,"control":79,"stamina":85,"arsenal":[{"n":"포심","v":145,"u":66.7},{"n":"슬라이더","v":133,"u":33.3}]},{"id":"j0351","name":"타나카 하루야","club":"j12","isP":true,"hand":"R","order":20,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":80,"control":78,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":66.7},{"n":"슬라이더","v":137,"u":33.3}]},{"id":"j0352","name":"히로이케 코시로","club":"j12","isP":true,"hand":"R","order":21,"role":"SP","cl":false,"arm":"over","velo":149,"stuff":78,"control":76,"stamina":85,"arsenal":[{"n":"포심","v":149,"u":66.7},{"n":"슬라이더","v":137,"u":33.3}]},{"id":"j0353","name":"모리 카이토","club":"j12","isP":true,"hand":"L","order":22,"role":"SP","cl":false,"arm":"over","velo":143,"stuff":74,"control":71,"stamina":85,"arsenal":[{"n":"포심","v":143,"u":66.7},{"n":"슬라이더","v":131,"u":33.3}]},{"id":"j0354","name":"요코야마 리쿠토","club":"j12","isP":true,"hand":"R","order":23,"role":"RP","cl":true,"arm":"over","velo":150,"stuff":86,"control":83,"stamina":50,"arsenal":[{"n":"포심","v":150,"u":50.0},{"n":"싱커","v":148,"u":33.3},{"n":"슬라이더","v":138,"u":16.7}]},{"id":"j0355","name":"스즈키 쇼타","club":"j12","isP":true,"hand":"L","order":24,"role":"RP","cl":false,"arm":"over","velo":146,"stuff":88,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":146,"u":40.0},{"n":"슬라이더","v":134,"u":30.0},{"n":"투심","v":144,"u":20.0},{"n":"스플리터","v":136,"u":10.0}]},{"id":"j0356","name":"나카모리 슌스케","club":"j12","isP":true,"hand":"R","order":25,"role":"RP","cl":false,"arm":"over","velo":149,"stuff":88,"control":84,"stamina":45,"arsenal":[{"n":"포심","v":149,"u":50.0},{"n":"포크","v":137,"u":33.3},{"n":"스위퍼","v":134,"u":16.7}]},{"id":"j0357","name":"야기 아키라","club":"j12","isP":true,"hand":"R","order":26,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":89,"control":86,"stamina":45,"arsenal":[{"n":"투심","v":145,"u":40.0},{"n":"포크","v":135,"u":30.0},{"n":"포심","v":147,"u":20.0},{"n":"슬라이더","v":135,"u":10.0}]},{"id":"j0358","name":"사와다 케이스케","club":"j12","isP":true,"hand":"R","order":27,"role":"RP","cl":false,"arm":"over","velo":148,"stuff":79,"control":77,"stamina":45,"arsenal":[{"n":"포심","v":148,"u":66.7},{"n":"슬라이더","v":136,"u":33.3}]},{"id":"j0359","name":"오노 후미야","club":"j12","isP":true,"hand":"R","order":28,"role":"RP","cl":false,"arm":"over","velo":152,"stuff":85,"control":81,"stamina":45,"arsenal":[{"n":"포심","v":152,"u":66.7},{"n":"슬라이더","v":140,"u":33.3}]},{"id":"j0360","name":"마스다 나오야","club":"j12","isP":true,"hand":"R","order":29,"role":"RP","cl":false,"arm":"over","velo":147,"stuff":83,"control":80,"stamina":45,"arsenal":[{"n":"포심","v":147,"u":66.7},{"n":"슬라이더","v":135,"u":33.3}]}]}},"parkIds":{"c01":"jamsil","c02":"jamsil","c03":"daegu","c04":"gwangju","c05":"gocheok","c06":"daejeon","c07":"sajik","c08":"ssg","c09":"nc","c10":"kt","u01":"camden","u02":"fenway","u03":"yankee","u04":"tropicana","u05":"rogers","u06":"rate","u07":"progressive","u08":"comerica","u09":"kauffman","u10":"target","u11":"minute","u12":"angel","u13":"sutter","u14":"tmobile","u15":"globelife","u16":"truist","u17":"loandepot","u18":"citi","u19":"citizens","u20":"nationals","u21":"wrigley","u22":"greatamerican","u23":"americanfamily","u24":"pnc","u25":"busch","u26":"chase","u27":"coors","u28":"dodger","u29":"petco","u30":"oracle","j01":"tokyo","j02":"koshien","j03":"yokohama","j04":"mazda","j05":"jingu","j06":"vantelin","j07":"paypay","j08":"escon","j09":"kyocera","j10":"rakuten","j11":"belluna","j12":"zozo"},"usHome":{"ids":["fenway","petco","yankee","minute","coors","oracle","camden","tropicana","rogers","rate","progressive","comerica","kauffman","target","angel","sutter","tmobile","globelife","truist","loandepot","citi","citizens","nationals","wrigley","greatamerican","americanfamily","pnc","busch","chase","dodger"],"dims":{"fenway":{"name":"펜웨이 파크","dims":{"lf":94.5,"lcf":116.1,"cf":123.8,"rcf":117.8,"rf":89.9},"wall":11.3,"roof":false},"petco":{"name":"펫코 파크","dims":{"lf":102.4,"lcf":113.8,"cf":120.7,"rcf":112.9,"rf":98.2},"wall":3,"roof":false},"yankee":{"name":"양키 스타디움","dims":{"lf":96.9,"lcf":116.4,"cf":124.4,"rcf":112.5,"rf":95.7},"wall":2.4,"roof":false},"minute":{"name":"미닛메이드 파크 (현 다이킨 파크)","dims":{"lf":96.0,"lcf":111.7,"cf":124.7,"rcf":111.8,"rf":99.4},"wall":6.4,"roof":false},"coors":{"name":"쿠어스 필드","dims":{"lf":105.8,"lcf":119.6,"cf":126.5,"rcf":114.1,"rf":106.7},"wall":4.3,"roof":false},"oracle":{"name":"오라클 파크","dims":{"lf":103.3,"lcf":110.8,"cf":121.6,"rcf":114.5,"rf":94.2},"wall":7.3,"roof":false},"camden":{"name":"오리올 파크 앳 캠던 야즈","dims":{"lf":101.5,"lcf":114.6,"cf":121.9,"rcf":117.7,"rf":96.9},"wall":6.1,"roof":false},"tropicana":{"name":"트로피카나 필드","dims":{"lf":95.4,"lcf":116.7,"cf":123.1,"rcf":117.0,"rf":97.5},"wall":3.4,"roof":true},"rogers":{"name":"로저스 센터","dims":{"lf":100.0,"lcf":116.1,"cf":121.9,"rcf":113.4,"rf":100.0},"wall":4.4,"roof":true},"rate":{"name":"레이트 필드","dims":{"lf":100.0,"lcf":115.5,"cf":121.9,"rcf":115.8,"rf":102.1},"wall":2.1,"roof":false},"progressive":{"name":"프로그레시브 필드","dims":{"lf":99.1,"lcf":112.2,"cf":121.9,"rcf":114.3,"rf":99.1},"wall":6.1,"roof":false},"comerica":{"name":"코메리카 파크","dims":{"lf":104.5,"lcf":117.0,"cf":125.6,"rcf":119.2,"rf":99.7},"wall":2.1,"roof":false},"kauffman":{"name":"카우프먼 스타디움","dims":{"lf":100.6,"lcf":115.5,"cf":125.0,"rcf":115.5,"rf":100.6},"wall":2.6,"roof":false},"target":{"name":"타깃 필드","dims":{"lf":103.0,"lcf":116.4,"cf":123.1,"rcf":113.7,"rf":100.0},"wall":7.0,"roof":false},"angel":{"name":"에인절 스타디움","dims":{"lf":100.6,"lcf":112.2,"cf":121.3,"rcf":112.5,"rf":100.6},"wall":2.1,"roof":false},"sutter":{"name":"서터 헬스 파크","dims":{"lf":100.6,"lcf":117.7,"cf":122.2,"rcf":114.3,"rf":98.8},"wall":4.0,"roof":false},"tmobile":{"name":"T-모바일 파크","dims":{"lf":100.9,"lcf":115.2,"cf":122.2,"rcf":116.1,"rf":99.4},"wall":2.4,"roof":true},"globelife":{"name":"글로브 라이프 필드","dims":{"lf":100.0,"lcf":116.1,"cf":123.7,"rcf":113.7,"rf":97.8},"wall":2.4,"roof":true},"truist":{"name":"트루이스트 파크","dims":{"lf":102.1,"lcf":117.3,"cf":121.9,"rcf":114.3,"rf":99.1},"wall":4.9,"roof":false},"loandepot":{"name":"론디포 파크","dims":{"lf":104.9,"lcf":118.0,"cf":120.7,"rcf":117.0,"rf":102.1},"wall":3.4,"roof":true},"citi":{"name":"시티 필드","dims":{"lf":101.8,"lcf":112.2,"cf":124.1,"rcf":113.4,"rf":100.6},"wall":3.0,"roof":false},"citizens":{"name":"시티즌스 뱅크 파크","dims":{"lf":100.0,"lcf":114.3,"cf":122.5,"rcf":112.8,"rf":100.6},"wall":3.7,"roof":false},"nationals":{"name":"내셔널스 파크","dims":{"lf":102.4,"lcf":114.9,"cf":122.5,"rcf":112.8,"rf":102.1},"wall":4.9,"roof":false},"wrigley":{"name":"리글리 필드","dims":{"lf":108.2,"lcf":112.2,"cf":121.9,"rcf":112.2,"rf":107.6},"wall":4.6,"roof":false},"greatamerican":{"name":"그레이트 아메리칸 볼 파크","dims":{"lf":100.0,"lcf":114.6,"cf":123.1,"rcf":112.2,"rf":98.8},"wall":3.7,"roof":false},"americanfamily":{"name":"아메리칸 패밀리 필드","dims":{"lf":103.9,"lcf":113.1,"cf":121.6,"rcf":114.9,"rf":105.2},"wall":4.6,"roof":true},"pnc":{"name":"PNC 파크","dims":{"lf":99.1,"lcf":121.3,"cf":121.6,"rcf":114.3,"rf":97.5},"wall":6.4,"roof":false},"busch":{"name":"부시 스타디움","dims":{"lf":102.1,"lcf":118.9,"cf":121.9,"rcf":119.2,"rf":102.1},"wall":2.1,"roof":false},"chase":{"name":"체이스 필드","dims":{"lf":100.6,"lcf":114.6,"cf":124.1,"rcf":114.6,"rf":102.1},"wall":7.6,"roof":true},"dodger":{"name":"다저 스타디움","dims":{"lf":99.7,"lcf":113.4,"cf":120.4,"rcf":113.4,"rf":99.4},"wall":2.4,"roof":false},"tokyo":{"name":"도쿄돔","dims":{"lf":100,"lcf":110.0,"cf":122.0,"rcf":110.0,"rf":100.0},"wall":4.2,"roof":true},"koshien":{"name":"한신 고시엔 구장","dims":{"lf":95.0,"lcf":118.0,"cf":118.0,"rcf":118.0,"rf":95.0},"wall":2.6,"roof":false},"yokohama":{"name":"요코하마 스타디움","dims":{"lf":94.0,"lcf":111.4,"cf":118.0,"rcf":111.4,"rf":94.0},"wall":5,"roof":false},"mazda":{"name":"마쓰다 줌줌 스타디움 히로시마","dims":{"lf":101.0,"lcf":116.0,"cf":122.0,"rcf":116.0,"rf":100.0},"wall":2.6,"roof":false},"jingu":{"name":"메이지진구 야구장","dims":{"lf":97.5,"lcf":112.3,"cf":120.0,"rcf":112.3,"rf":97.5},"wall":3.3,"roof":false},"vantelin":{"name":"반테린 돔 나고야","dims":{"lf":100,"lcf":110.0,"cf":122.0,"rcf":110.0,"rf":100.0},"wall":3.6,"roof":true},"paypay":{"name":"미즈호 PayPay 돔 후쿠오카","dims":{"lf":100,"lcf":110.0,"cf":122.0,"rcf":110.0,"rf":100.0},"wall":4.2,"roof":true},"escon":{"name":"에스콘 필드 홋카이도","dims":{"lf":98.0,"lcf":113.1,"cf":122.0,"rcf":113.9,"rf":100.0},"wall":2.6,"roof":true},"kyocera":{"name":"교세라 돔 오사카","dims":{"lf":100.0,"lcf":116.0,"cf":122.0,"rcf":116.0,"rf":100.0},"wall":4.2,"roof":true},"rakuten":{"name":"라쿠텐 모바일 최강 파크 미야기","dims":{"lf":100.1,"lcf":110.0,"cf":122.0,"rcf":112.0,"rf":100.1},"wall":2.6,"roof":false},"belluna":{"name":"베루나 돔","dims":{"lf":100.0,"lcf":116.0,"cf":122.0,"rcf":116.0,"rf":100.0},"wall":2.6,"roof":true},"zozo":{"name":"ZOZO 마린 스타디움","dims":{"lf":99.5,"lcf":112.3,"cf":122.0,"rcf":112.3,"rf":99.5},"wall":2.6,"roof":false}}}};
var CSS = ":host{--gold:#ffd23f;--blue:#2f7df6;--red:#e8483f}\nbutton{font-family:inherit;cursor:pointer}\n.board{display:flex;gap:6px;padding:5px 8px;align-items:center;background:#0a2629}\n.count{display:flex;flex-direction:column;gap:1px;font-family:'Black Han Sans';font-size:11px;line-height:12px}\n.dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:#28393c;margin-left:2px;border:1px solid #000;vertical-align:-1px}\n.dot.b.on{background:#3ddc84;box-shadow:0 0 5px #3ddc84}\n.dot.s.on{background:#ffd23f;box-shadow:0 0 5px #ffd23f}\n.dot.o.on{background:#ff4d4d;box-shadow:0 0 5px #ff4d4d}\n.bases{position:relative;width:40px;height:34px;flex:none}\n.bases i{position:absolute;width:11px;height:11px;transform:rotate(45deg);background:#28393c;border:1px solid #000}\n.bases i.on{background:var(--gold);box-shadow:0 0 7px var(--gold)}\n@keyframes pop{0%{transform:scale(.3);opacity:0}14%{transform:scale(1.18);opacity:1}24%{transform:scale(1)}78%{opacity:1}100%{opacity:0;transform:translateY(-12px)}}\n.card{background:linear-gradient(#174a50,#0f3438);border:2px solid #000;border-radius:10px;padding:4px 7px;min-width:0;box-shadow:inset 0 1px 0 rgba(255,255,255,.15)}\n.ctrl{display:flex;gap:8px;padding:7px 8px calc(8px + env(safe-area-inset-bottom))}\n.pbtns{display:grid;grid-template-columns:repeat(3,46px);gap:5px;align-content:end}\n.pbtns button{width:46px;height:46px;border-radius:50%;border:2px solid rgba(255,255,255,.55);background:rgba(10,20,30,.7);color:#fff;font:13px 'Black Han Sans',sans-serif;line-height:1.05;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0;cursor:pointer}\n.pbtns button small{font:8px sans-serif;opacity:.85;white-space:nowrap;max-width:42px;overflow:hidden}\n.pbtns button.on{background:#ffd23f;color:#1a1a1a;border-color:#fff;box-shadow:0 0 8px #ffd23f}\n.btn{font-family:'Black Han Sans';border:2px solid #000;border-radius:12px;color:#fff;font-size:17px;padding:9px 14px;background:linear-gradient(#4a96ff,#1f5fd0);box-shadow:inset 0 2px 0 rgba(255,255,255,.35),0 3px 0 #000;text-shadow:0 2px 0 rgba(0,0,0,.45)}\n.btn:active{transform:translateY(2px);box-shadow:inset 0 2px 0 rgba(255,255,255,.35),0 1px 0 #000}\n.btn:disabled{filter:grayscale(1) brightness(.6)}\n#btnPitch{font-size:22px;background:linear-gradient(#63e89a,#1f9d55);-webkit-text-stroke:1px #0b4a25;padding:8px 14px}\n#btnPitch.ready{animation:pulse 1s infinite}\n@keyframes pulse{50%{transform:scale(1.06);filter:brightness(1.2)}}\n#btnSwing{flex:1;font-size:30px;background:linear-gradient(#ffe066,#ff9f1c 60%,#f76707);-webkit-text-stroke:1.5px #6b2c00;letter-spacing:3px;padding:8px}\n.btn.gray{background:linear-gradient(#64777c,#36464a)}\n.btn.red{background:linear-gradient(#ff6b5b,#c92a2a)}\n.btn.gold{background:linear-gradient(#ffe066,#ff9f1c);-webkit-text-stroke:1px #6b2c00}\n.btn.sm{font-size:14px;padding:6px 10px;border-radius:9px}\n.title{font-family:'Black Han Sans';font-size:46px;text-align:center;color:#ffe066;-webkit-text-stroke:2px #5a2a00;text-shadow:0 4px 0 #5a2a00,0 8px 14px rgba(0,0,0,.5);line-height:1}\n.title small{display:block;font-size:16px;color:#fff;-webkit-text-stroke:0;text-shadow:0 2px 0 #000;margin-top:6px;letter-spacing:4px}\nh3{font-family:'Black Han Sans';font-weight:normal;margin:0 0 8px;font-size:20px;color:#ffe066;-webkit-text-stroke:.6px #5a2a00}\nh4{font-family:'Black Han Sans';font-weight:normal;margin:12px 0 5px;font-size:15px;color:#9fe0e6}\n.seg{display:flex;border:2px solid #000;border-radius:9px;overflow:hidden}\n.seg button{flex:1;font-family:'Black Han Sans';background:#123c41;color:#9cc;border:0;padding:7px 0;font-size:15px}\n.seg button.on{background:linear-gradient(#ffe066,#ff9f1c);color:#3a1a00}\n.big{font-family:'Black Han Sans';font-size:58px;text-align:center;-webkit-text-stroke:2px #000;text-shadow:0 5px 0 #000;color:#ffe066;line-height:1.1}\n:root,:host{--k-bg:#061517;--k-fg:#fff;--k-app:linear-gradient(#0f3b40,#082427);--k-title:#ffe066;--k-stroke:#5a2a00;--k-muted:#9fd0d5;--k-panel:#0a2629;--k-tbl:#061719;--k-line:#143a40;--k-th:#8fc3c9;--k-hi:#ffd23f;--k-input:#06222a;--k-bar:#082427;--k-pick:rgba(255,224,102,.14);--k-ver:#6f8f93;--k-same:#8aa6aa}\n*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}\n.career-shell{margin:0;min-height:100%;background:var(--k-bg);color:var(--k-fg);font-family:'Do Hyeon',system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif}\n.career-app{max-width:520px;margin:0 auto;min-height:100vh;min-height:100dvh;padding:14px 10px 28px;background:var(--k-app)}\nh1{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:30px;margin:4px 0 10px;color:var(--k-title);-webkit-text-stroke:1px var(--k-stroke);text-shadow:0 3px 0 var(--k-stroke)}\nh2{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:20px;margin:4px 0 8px;color:var(--k-title);-webkit-text-stroke:.6px var(--k-stroke)}\n.card{padding:12px 12px;margin:10px 0}.muted{color:var(--k-muted);font-size:14px}.small{font-size:12px}.warn{color:var(--k-hi)}\n.btn.primary{background:linear-gradient(#4a96ff,#1f5fd0)}.btn.danger{background:linear-gradient(#ff6b5b,#c92a2a)}.btn.ghost{background:linear-gradient(#64777c,#36464a)}\n.btn.on{outline:3px solid #ffd23f;outline-offset:-1px}\n.head{display:flex;gap:10px;align-items:center}.row{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}.row.col{flex-direction:column}\n.field{display:flex;flex-direction:column;gap:6px;margin:10px 0}.field input{font:inherit;font-size:16px;padding:8px 10px;border-radius:8px;border:2px solid #000;background:var(--k-input);color:var(--k-fg)}\n.stats,.status,.log{list-style:none;padding:0;margin:10px 0;display:grid;grid-template-columns:repeat(3,1fr);gap:6px}\n.stats li,.status li{background:var(--k-panel);border:2px solid #000;border-radius:9px;padding:6px 8px;display:flex;flex-direction:column}.stats b,.status b{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:18px}\n.status{grid-template-columns:repeat(4,1fr)}.log{display:block}.log li{padding:3px 0}.notice{border-color:#ffd23f}\n.chip{display:inline-block;background:linear-gradient(#ffe066,#ff9f1c);color:#3a1a00;border:2px solid #000;border-radius:999px;padding:2px 10px;font-family:'Black Han Sans',sans-serif;font-size:13px}\n.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px;margin:8px 0;background:var(--k-tbl);border:2px solid #000}\nth,td{padding:5px 4px;text-align:center;border-bottom:1px solid var(--k-line);white-space:nowrap}th{color:var(--k-th);font-weight:normal;font-size:12px}\ntr.me td{color:var(--k-hi)}.ver{color:var(--k-ver);font-size:12px;margin-top:24px}.portrait{display:block;image-rendering:pixelated;border:2px solid #000;border-radius:10px;background:var(--k-panel)}\n.big{font-size:40px}.big-result{font-family:'Black Han Sans',sans-serif;font-size:36px;text-align:center;color:#ffe066;-webkit-text-stroke:1.5px #000;text-shadow:0 4px 0 #000;margin:8px 0}\n.live-board{border:2px solid #000;border-radius:10px;margin-bottom:8px}.live-info{flex:1;text-align:right;font-size:14px}.live-info b{font-family:'Black Han Sans',sans-serif;font-weight:normal;color:var(--k-hi);margin-right:4px}\n.live-zone{max-width:300px;margin:0 auto;border:2px solid #000;border-radius:10px;overflow:hidden}.zone-svg{display:block}.zone-svg rect[data-act]{cursor:pointer}\n.live-msg{text-align:center;min-height:2.6em;margin:8px 0;font-size:15px}.live .ctrl{padding:6px 0;align-items:flex-end}.live .pbtns{grid-template-columns:repeat(3,46px)}\n.live .pbtns button{background:rgba(10,20,30,.7)}.live .pbtns button.on{background:#ffd23f;color:#1a1a1a}.live #btnPitch{flex:1}.live-ball{width:12px;height:12px;border-radius:50%;background:#fff;position:relative}\n.hero{display:flex;gap:12px;align-items:center}.hero .portrait{width:128px;height:128px;flex:none}.hero-info{flex:1;min-width:0}.hero-info h2{margin:0 0 2px}\n.ovr-big{display:flex;align-items:baseline;gap:8px;margin-top:6px}.ovr-big b{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:52px;line-height:1;color:var(--k-title);-webkit-text-stroke:1px var(--k-stroke);text-shadow:0 3px 0 var(--k-stroke)}.ovr-label{color:var(--k-muted);font-size:14px}.ovr-big small{font-size:18px}\n.good{color:#ff5a5a}.bad{color:#5aa9ff}.same{color:var(--k-same)}.stats li small{font-size:13px}\n.cut{text-align:center;overflow:hidden}.cut .scene{display:block;width:100%;height:auto;aspect-ratio:2/1;image-rendering:pixelated;border:2px solid #000;border-radius:9px;margin-bottom:8px;background:var(--k-panel)}.cut p{margin:6px 0 0}\n.fall-banner,.champ-banner{text-align:center;font-family:'Black Han Sans',sans-serif;font-size:30px;margin:12px 0;padding:10px 6px;border:3px solid #000;border-radius:12px;animation:bannerIn .6s ease-out both}\n@keyframes bannerIn{0%{transform:scale(.3);opacity:0}60%{transform:scale(1.12);opacity:1}100%{transform:scale(1);opacity:1}}\n.event .scene,.event-result .scene{display:block;width:100%;height:auto;aspect-ratio:2/1;image-rendering:pixelated;border:2px solid #000;border-radius:9px;margin:4px 0 8px;background:var(--k-panel)}.event .row .btn{flex:1 1 40%}.big-text{font-size:17px;font-weight:700;margin:8px 0}\n.fa-offer{align-items:center;justify-content:space-between;gap:8px;margin:6px 0;padding:6px 8px;border-radius:10px;background:rgba(0,0,0,.05)}.fa-offer p{flex:1;margin:0}.fa-over{box-shadow:inset 4px 0 0 #f08c00}.fa-low{box-shadow:inset 4px 0 0 #868e96}.fa-fair{box-shadow:inset 4px 0 0 #2f9e44}\n.move-banner{text-align:center;font-family:'Black Han Sans',sans-serif;font-size:24px;margin:12px 0;padding:10px 6px;border:3px solid #000;border-radius:12px;color:#fff;background:linear-gradient(#4dabf7,#1864ab);animation:bannerIn .6s ease-out both}\n.trophies{margin:6px 0;line-height:1.4}.trophy-row{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;margin:2px 0}.trophy-row .cup{font-size:18px}.trophy-row .cnt{font-weight:700;white-space:nowrap}.trophy-row .yrs{margin-left:auto;text-align:right}.badges{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}.chip.red{background:linear-gradient(#ff8787,#e03131);color:#fff}.chip.gold{background:linear-gradient(#fff3bf,#fab005)}.legend.hof{border-color:#f2b705;box-shadow:0 0 0 3px #f2b705 inset}\n.trait-slots{display:flex;align-items:flex-start;gap:4px;margin:6px 0 2px}.trait-slot{background:none;border:0;padding:0;display:flex;flex-direction:column;align-items:center;gap:1px;color:#ffe08a;font:inherit;font-size:10px;line-height:1.2;cursor:pointer;width:46px}.trait-slot span{max-width:46px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.trait-slot svg{display:block}.trait-gap{width:8px;flex:none}.trait-tip{min-height:1em;margin:0 0 4px}.trait-opt{display:flex;gap:10px;align-items:center;width:100%;text-align:left;margin-top:6px;padding:8px;border-radius:10px;border:1.5px solid #3c5a5e;background:linear-gradient(#22343a,#16252a);color:#fff;font:inherit;cursor:pointer}.trait-opt svg{flex:none}.trait-opt span{display:flex;flex-direction:column;gap:2px}.trait-opt small{color:#cfe3e6;font-size:12px}\n.tabs{gap:6px;margin:6px 0}table.records tr.pick{cursor:pointer}table.records tr.pick:hover td{background:var(--k-pick)}td.key{font-weight:700;-webkit-text-stroke:.4px currentColor}\n.fall-banner{color:#fff;background:linear-gradient(#ff8a3d,#d9480f);text-shadow:0 2px 0 #5a2a00}.champ-banner{color:#5a2a00;background:linear-gradient(#ffe066,#f2b705)}\n.stats.grow{grid-template-columns:repeat(3,1fr)}\n.title-banner{text-align:center;font-family:'Black Han Sans',sans-serif;font-size:22px;margin:10px 0;padding:8px 6px;border:3px solid #000;border-radius:12px;color:#fff;background:linear-gradient(#7c4dff,#4527a0);text-shadow:0 2px 0 #1a0a4a;animation:bannerIn .6s ease-out both}\ntable.records td.note{white-space:nowrap;text-align:left}\n:host{all:initial;display:block;background:var(--k-bg)}\n.career-bar{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:8px;max-width:520px;margin:0 auto;padding:8px 10px;background:var(--k-bar);border-bottom:2px solid #000}\n.career-bar b{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:18px;color:var(--k-title);flex:1}\n.career-bar .btn{font-size:14px;padding:6px 12px}\n:host([data-theme=v4]){--gold:#e9c46a;--blue:#3b6ea5;--red:#c0392b;--ink:#0f151c;--line:#2c3a48;--paper:#f4ecd8}\n:host([data-theme=v4]) .board{background:#131b24}\n:host([data-theme=v4]) .dot{background:#263241;border:1px solid #0b1016}\n:host([data-theme=v4]) .dot.b.on{background:#4caf7a;box-shadow:none}\n:host([data-theme=v4]) .dot.s.on{background:#e9c46a;box-shadow:none}\n:host([data-theme=v4]) .dot.o.on{background:#d9534f;box-shadow:none}\n:host([data-theme=v4]) .bases i{background:#263241;border:1px solid #0b1016}\n:host([data-theme=v4]) .bases i.on{box-shadow:none}\n:host([data-theme=v4]) .card{background:#1a2430;border:1px solid var(--line);box-shadow:none}\n:host([data-theme=v4]) .card .lb{color:#93a8bb}\n:host([data-theme=v4]) .card .nm{-webkit-text-stroke:0}\n:host([data-theme=v4]) .card .sub{color:#d5dee6}\n:host([data-theme=v4]) .btn{border:1px solid rgba(0,0,0,.45);border-radius:10px;background:#3b6ea5;box-shadow:0 2px 0 rgba(0,0,0,.35);text-shadow:none;-webkit-text-stroke:0}\n:host([data-theme=v4]) .btn:active{box-shadow:0 0 0 rgba(0,0,0,.35)}\n:host([data-theme=v4]) #btnPitch{background:#2e7d5b;-webkit-text-stroke:0}\n:host([data-theme=v4]) #btnSwing{background:#b23a32;-webkit-text-stroke:0;letter-spacing:2px}\n:host([data-theme=v4]) .btn.gray{background:#3d4a57}\n:host([data-theme=v4]) .btn.red{background:#a83232}\n:host([data-theme=v4]) .btn.gold{background:var(--paper);color:#2a2016;-webkit-text-stroke:0}\n:host([data-theme=v4]) .btn.kakao{background:#fee500;color:#191919;-webkit-text-stroke:0}\n:host([data-theme=v4]) .title{color:var(--paper);-webkit-text-stroke:0;text-shadow:0 2px 0 rgba(0,0,0,.45)}\n:host([data-theme=v4]) .title small{color:#93a8bb;text-shadow:none}\n:host([data-theme=v4]) h3{color:var(--gold);-webkit-text-stroke:0}\n:host([data-theme=v4]) h4{color:#9fb6c9}\n:host([data-theme=v4]) input,:host([data-theme=v4]) select,:host([data-theme=v4]) textarea{background:#0f151c;border:1px solid #34465a}\n:host([data-theme=v4]) .seg{border:1px solid #34465a}\n:host([data-theme=v4]) .seg button{box-shadow:none;background:#1a2531;color:#93a8bb}\n:host([data-theme=v4]) .seg button.on{background:var(--paper);color:#2a2016}\n:host([data-theme=v4]){--k-bg:#0f151c;--k-fg:#e6edf3;--k-app:linear-gradient(#17212c,#10171f);--k-title:#f4ecd8;--k-stroke:transparent;--k-muted:#93a8bb;--k-panel:#1a2430;--k-tbl:#0f151c;--k-line:#1e2a36;--k-th:#93a8bb;--k-hi:#e9c46a;--k-input:#0f151c;--k-bar:#1a2531;--k-pick:rgba(233,196,106,.12);--k-ver:#6c7f90;--k-same:#93a8bb}\n:host([data-theme=v4]) h2{color:#e9c46a}:host([data-theme=v4]) table,:host([data-theme=v4]) .stats li,:host([data-theme=v4]) .status li{border:1px solid #2c3a48}:host([data-theme=v4]) .career-bar{border-bottom:1px solid #2c3a48}:host([data-theme=v4]) .btn.primary{background:#3b6ea5}:host([data-theme=v4]) .btn.danger{background:#a83232}:host([data-theme=v4]) .btn.ghost{background:#3d4a57}\n:host([data-theme=mc]){--gold:#ffff55;--mcg:#8b8b8b}\n:host([data-theme=mc]) .btn,:host([data-theme=mc]) .seg button{border-radius:0!important;border:2px solid #000!important;\n  background:#7a7a7a!important;color:#e0e0e0!important;text-shadow:2px 2px 0 #3f3f3f!important;-webkit-text-stroke:0!important;\n  box-shadow:inset 2px 2px 0 #aaa,inset -2px -2px 0 #555!important}\n:host([data-theme=mc]) .btn:active{box-shadow:inset -2px -2px 0 #aaa,inset 2px 2px 0 #555!important}\n:host([data-theme=mc]) #btnSwing{background:#3c8527!important;color:#fff!important;box-shadow:inset 3px 3px 0 #6cc24a,inset -3px -3px 0 #1f5714!important;letter-spacing:4px}\n:host([data-theme=mc]) #btnPitch{background:#3d6eaa!important;box-shadow:inset 3px 3px 0 #6f9fd8,inset -3px -3px 0 #22446e!important}\n:host([data-theme=mc]) .btn.gold,:host([data-theme=mc]) .seg button.on{background:#c6a33a!important;color:#fff!important;box-shadow:inset 2px 2px 0 #f1d679,inset -2px -2px 0 #7d6118!important}\n:host([data-theme=mc]) .board{background:#c6c6c6!important;border-top:3px solid #fff;border-bottom:3px solid #555}\n:host([data-theme=mc]) .card{background:#c6c6c6!important;border:3px solid #000!important;border-radius:0!important;box-shadow:inset 3px 3px 0 #fff,inset -3px -3px 0 #555!important}\n:host([data-theme=mc]) .card .lb{color:#404040!important}\n:host([data-theme=mc]) .card .nm{color:#3f3f3f!important}\n:host([data-theme=mc]) .card .nm.sp{color:#aa00aa!important}\n:host([data-theme=mc]) .card .sub{color:#3f3f3f!important}\n:host([data-theme=mc]) .dot{border-radius:0!important}\n:host([data-theme=mc]) .bases i{border-radius:0!important}\n:host([data-theme=mc]) .title{color:#ffff55!important;text-shadow:4px 4px 0 #3f3f15!important;-webkit-text-stroke:0!important}\n:host([data-theme=mc]) .title small{color:#3f3f3f!important;text-shadow:none!important}\n:host([data-theme=mc]) h3,:host([data-theme=mc]) h4{color:#3f3f3f!important;-webkit-text-stroke:0!important}\n:host([data-theme=mc]) input,:host([data-theme=mc]) select{background:#000!important;color:#fff!important;border:2px solid #a0a0a0!important;border-radius:0!important}\n:host([data-theme=mc]) .big{color:#ffff55!important}\n:host([data-theme=mc]){--k-bg:#2b1d0e;--k-fg:#fff;--k-app:repeating-linear-gradient(0deg,rgba(0,0,0,.08) 0 4px,transparent 4px 8px),repeating-linear-gradient(90deg,rgba(0,0,0,.06) 0 4px,transparent 4px 8px),linear-gradient(#866043,#6b4a30);--k-title:#ffff55;--k-stroke:#3f3f15;--k-muted:#ece3d0;--k-panel:#8b8b8b;--k-tbl:#8b8b8b;--k-line:#6b6b6b;--k-th:#fff;--k-hi:#ffff55;--k-input:#000;--k-bar:linear-gradient(#5d9b3a 0 6px,#866043 6px);--k-pick:rgba(255,255,85,.2);--k-ver:#d8c8a8;--k-same:#e0e0e0}\n:host([data-theme=mc]) .card{--k-fg:#2b2b2b;--k-muted:#404040;--k-title:#3f3f3f;--k-stroke:transparent;--k-hi:#7a5c00;--k-same:#555;color:var(--k-fg)}:host([data-theme=mc]) table,:host([data-theme=mc]) .stats li,:host([data-theme=mc]) .status li{--k-fg:#fff;--k-muted:#f0f0f0;--k-hi:#ffff55;--k-same:#e0e0e0;color:#fff;text-shadow:1px 1px 0 #3f3f3f;border:2px solid #000;border-radius:0}:host([data-theme=mc]) th{background:#5a5a5a}:host([data-theme=mc]) tr:nth-child(even) td{background:#7f7f7f}:host([data-theme=mc]) .portrait,:host([data-theme=mc]) .scene,:host([data-theme=mc]) .live-board,:host([data-theme=mc]) .chip{border-radius:0}:host([data-theme=mc]) .career-bar{border-bottom:4px solid #3b2a18}:host([data-theme=mc]) .career-bar b{color:#fff;text-shadow:3px 3px 0 #3f3f3f}:host([data-theme=mc]) .btn.primary{background:#3d6eaa!important}:host([data-theme=mc]) .btn.danger{background:#aa2a2a!important}:host([data-theme=mc]) .field input{border-radius:0}\n:host([data-theme=night]){--gold:#ffac6e;--blue:#93edf2;--red:#ff8ebc;--muted:#b7c6df;background:#080e1c;color:#ecf4ff}\n:host([data-theme=night]) .board{background:#10162b;border-color:#344665}\n:host([data-theme=night]) .card{\n  background:#10172b;color:#ecf4ff;border-color:#364765\n}\n:host([data-theme=night]) .title{color:#abefef;text-shadow:none}\n:host([data-theme=night]) .btn,:host([data-theme=night]) .seg button{\n  background:#192540;color:#eaf5ff;border:1px solid #658198;box-shadow:none;border-radius:2px 9px 2px 9px\n}\n:host([data-theme=night]) .btn.gold,:host([data-theme=night]) .seg button.on{\n  background:#a3efef;color:#111c29;border-color:#afe9ee;box-shadow:0 0 13px #53e7ef4f\n}\n:host([data-theme=night]) :is(input,select,textarea){background:#111b32;color:#ecf4ff;border-color:#62748d}\n:host([data-theme=night]) :focus-visible{outline:2px solid #ffc384;outline-offset:2px}\n:host([data-theme=night]) .dot.on,:host([data-theme=night]) .bases i.on{box-shadow:0 0 6px currentColor}\n:host([data-theme=night]){--k-bg:#080e1c;--k-fg:#ecf4ff;--k-app:linear-gradient(160deg,#14182e 0%,#080f1c 65%);--k-title:#abefef;--k-stroke:transparent;--k-muted:#b7c6df;--k-panel:#10172b;--k-tbl:#0c1326;--k-line:#26344f;--k-th:#b7c6df;--k-hi:#ffac6e;--k-input:#111b32;--k-bar:#10162b;--k-pick:rgba(147,237,242,.12);--k-ver:#7d8aa3;--k-same:#9fb0c9}\n:host([data-theme=night]) h2{color:#ffac6e}:host([data-theme=night]) table,:host([data-theme=night]) .stats li,:host([data-theme=night]) .status li{border:1px solid #364765}:host([data-theme=night]) .career-bar{border-bottom:1px solid #344665}:host([data-theme=night]) .btn.primary{background:#1d3a5c}:host([data-theme=night]) .btn.danger{background:#51233e;color:#ffcae2}.listing-heading{display:grid;grid-template-columns:96px minmax(0,1fr);gap:12px;align-items:center}.listing-thumb{height:85px;position:relative;overflow:hidden;border-radius:8px;background:linear-gradient(#8fa8aa 0 66%,#748177 66% 100%)}.listing-thumb:before{content:\"\";position:absolute;width:52px;height:35px;left:23px;bottom:13px;background:#b7a693;border:1px solid #716a61;box-shadow:10px 5px 0 -3px #6e7770}.listing-thumb:after{content:\"\";position:absolute;width:62px;height:26px;left:18px;bottom:45px;clip-path:polygon(50% 0,100% 100%,0 100%);background:#5f5955}.listing-tower:before{width:37px;height:58px;left:30px;background:repeating-linear-gradient(90deg,#718389 0 6px,#b2bdb9 7px 11px);box-shadow:none}.listing-tower:after{display:none}.listing-info h3,.listing-info p{margin:0 0 3px}.listing-tag{color:#a3bec6;font-size:11px}.listing-price{font-family:system-ui,sans-serif;color:#ffe39a;font-size:17px}.listing-title{margin-top:14px}.listing-details{margin:8px 0 2px}.listing-toggle{font-size:13px}.listing-card select{color:var(--k-fg);background:var(--k-input);min-height:37px;padding:5px 7px;border:1px solid var(--k-line);border-radius:6px}.listing-card select option{color:#f8fafc;background:#192632}";
  var host = null, app = null, mounted = false;
  function versionText() {
    var v = document.querySelector('.ver');
    var m = v && /v([\d.]+)/.exec(v.textContent || '');
    return (m ? m[1] : '') + ' 선수키우기';
  }
  // 본게임과 잇는 함수 묶음(직접 플레이를 본게임 경기 화면으로). 본게임 전역 이름은 부를 때 찾는다.
  var HOST = {
    ready: function () { return typeof startGame === 'function' && typeof rosterFromClub === 'function' && typeof genRoster === 'function' && typeof CLUB_ROWS !== 'undefined'; },
    getG: function () { return G; },
    carReward: function (g,eligible) {
      if(!eligible)N9_CAR_REWARD.delete(g);else N9_CAR_REWARD.set(g,eligible);
    },
    getMode: function () { return MODE; },
    setMode: function (m) { if (typeof m === 'string') MODE = m; try { updateModeTag(); } catch (e) { } },
    tot: function (t) { return tot(t); },
    roster: function (short) { var rows = CLUB_ROWS.get(short); return rows && rows.length ? rosterFromClub(short) : null; },
    gen: function (seed) { return genRoster(seed); },
    startGame: function (d) { return startGame(d); },
    closeModal: function () { closeModal(); },
    decideHand: function (b) { return decideHand(b); },
    refresh: function () { renderPList(); updateHUD(); syncButtons(); try { updateModeTag(); } catch (e) { } },
    clearLive: function () { try { localStorage.removeItem(LIVE_KEY); } catch (e) { } },
    looks: function (row, on, isAway) {
      if(on&&row&&typeof standardKit==='function')row.u=standardKit(row.t,row.t,isAway?'away':'home');
      if (!row || typeof PF_LOOKS === 'undefined') return;
      var i = PF_LOOKS.indexOf(row);
      if (on && i < 0) PF_LOOKS.unshift(row);
      if (!on && i >= 0) PF_LOOKS.splice(i, 1);
      try { PF_CACHE.clear(); } catch (e) { }
      try { LOOKC.clear(); } catch (e) { }
    },
    hook: function (name, make) { if (typeof window[name] === 'function') window[name] = make(window[name]); },
    showStart: function () { showStart(); },
    later: function (fn, ms) { setTimeout(fn, ms); },
    showCareer: function (on) { if (host) host.style.display = on ? 'block' : 'none'; },
    bar: function (title, onAuto) {
      var b = document.createElement('div');
      b.id = 'careerPlayBar';
      b.setAttribute('style', 'position:fixed;right:8px;top:calc(env(safe-area-inset-top,0px) + 8px);z-index:9400;display:flex;gap:6px;align-items:center;padding:4px 6px 4px 10px;border-radius:999px;background:rgba(6,21,23,.88);border:2px solid #000;color:#ffe066;font:700 13px sans-serif');
      var t = document.createElement('span'); t.textContent = '선수키우기 · ' + title;
      var k = document.createElement('button'); k.className = 'btn gray'; k.setAttribute('type', 'button'); k.setAttribute('style', 'font-size:12px;padding:4px 10px'); k.textContent = '자동으로 끝내기';
      k.addEventListener('click', onAuto);
      b.appendChild(t); b.appendChild(k); document.body.appendChild(b);
      return b;
    }
  };
  // 특성 슬롯: 본게임 일반 특성(시너지·고유 기술 제외, 포지션·보직·구종 조건 맞는 것)만 후보로
  var TRAITS = {
    pool: function (player) {
      if (typeof TRAIT_ENGINE === 'undefined' || typeof TRAIT_DATA === 'undefined' || !player) return [];
      var UI = window.CareerUI, tw = player.role === 'TW', rows = [];
      try {
        if (player.role !== 'P') rows.push(UI.realPlay.rowOf({ player: player }, 'B', DATA.tuning));
        if (player.role !== 'B') rows.push(UI.realPlay.rowOf({ player: player }, 'P', DATA.tuning));
      } catch (e) { return []; }
      var out = [];
      TRAIT_DATA.forEach(function (t) {
        var n = t && t.name;
        if (typeof n !== 'string' || !TRAIT_ENGINE[n] || NO_PICK.indexOf(n) >= 0 || UNIQUE_T.indexOf(n) >= 0 || SYN_T.indexOf(n) >= 0) return;
        var pit = P_TRAITS.indexOf(n) >= 0, both = BOTH_T.indexOf(n) >= 0;
        var ok = rows.some(function (r, i) {
          var isP = player.role === 'P' || (tw && i === 1);
          if (!both && pit !== isP) return false;   // 투수 특성은 투수 쪽, 타자 특성은 타자 쪽
          return pitchOK(r, n) && restrictOK(r, n);
        });
        if (ok) out.push({ name: n, desc: TDESC(n) });
      });
      return out;
    },
    uniqueNames: function () {
      if(typeof TRAIT_DATA==='undefined'||typeof UNIQUE_T==='undefined')return [];
      return TRAIT_DATA.filter(function(t){return t&&UNIQUE_T.includes(t.name)&&Array.isArray(t.holders)&&t.holders.length&&TRAIT_ENGINE[t.name]&&t.name!=='투타겸업';}).map(function(t){return t.name;});
    },
    uniquePool: function (player) {
      if(!player)return [];
      var sides=player.role==='TW'?['B','P']:[player.role];
      var rows=sides.map(function(side){return window.CareerUI.realPlay.rowOf({player:player},side,DATA.tuning);});
      return this.uniqueNames().filter(function(n){return rows.some(function(r){return roleFit(r,n)&&pitchOK(r,n)&&restrictOK(r,n);});});
    },
    uniqueMods: function (name) {
      return window.CareerCore.skills.traitMods(TDESC(name), P_TRAITS.indexOf(name)>=0?'P':'B');
    },
    mods: function (name) {
      var C = window.CareerCore;
      return C.skills.traitMods(TDESC(name), P_TRAITS.indexOf(name) >= 0 ? 'P' : 'B');
    },
    icon: function (name, size) {
      if (typeof hexIcon !== 'function' || typeof TRAIT_ENGINE === 'undefined' || !TRAIT_ENGINE[name]) return null;
      var tpl = document.createElement('template');
      tpl.innerHTML = hexIcon(name, Math.max(12, Math.min(64, size | 0)), true);
      return tpl.content.firstElementChild;
    }
  };
  function build(shell) {
    var C = window.CareerCore, D = DATA, UI = window.CareerUI;
    D.tuning.look = UI.realArt.lookTuning();
    var errs = C.events.validateTable(D.events);
    if (errs.length) throw new Error('이벤트 표 오류 ' + errs.length);
    var engine = window.CareerEngine.create({ real: ENGINE_REAL, tuning: D.tuning, league: D.league });
    var adapter = window.CareerAdapters.real.create({ league: D.league, skills: D.skills, tuning: D.tuning, core: C, engine: engine, traits: TRAITS });
    // v10 해외 리그(미국·일본): 리그마다 엔진·어댑터. 자료가 잘못되면 그 리그는 빼고(간이 기록) 계속한다.
    var abroad = {}, clubs = D.league.clubs.slice();
    Object.keys(D.abroad || {}).forEach(function (lg) {
      var L = D.abroad[lg], byId = {};
      L.clubs.forEach(function (c) { byId[c.id] = Object.assign({}, c, { lg: lg }); });
      // v10 구장이 없는 미국 구단: 내 선수가 그 구단에 있을 때만 직접 플레이와 같은 구장(homePark)으로 시뮬레이션한다
      var parkFor = function (id, pl) {
        if (!pl || !pl.abroad || pl.abroad.team !== id) return null;
        var k = UI.realPlay.homePark(byId[id], pl, D.parkIds, D.usHome.ids);
        return k && D.usHome.dims[k] ? D.usHome.dims[k] : null;
      };
      try {
        var eng = window.CareerEngine.create({ real: ENGINE_REAL, tuning: D.tuning, league: L, parkFor: parkFor });
        abroad[lg] = window.CareerAdapters.real.create({ league: L, skills: D.skills, tuning: D.tuning, core: C, engine: eng, traits: TRAITS, teamCount: L.clubs.length });
        L.clubs.forEach(function (c) { clubs.push(Object.assign({}, c, { lg: lg })); });
      } catch (e) { delete abroad[lg]; }
    });
    var flow = window.CareerUI.flow.create({ core: C, adapter: adapter, tuning: D.tuning, events: D.events, defenseEvents: true, traits: TRAITS, retireAny: true, abroad: abroad });
    var storage = null;
    try { storage = LEGENDS.store(window.localStorage); } catch (e) { storage = null; }
    var root = shell.querySelector('.career-app');
    var art = UI.realArt.create({base:UI.art,clubs:clubs,kit:function(c){return standardKit(c.name,c.key||c.short,'home',c.color);}});
    // 직접 플레이 선수 행: 고유 기술 효과(능력치 보정)와 상시 표시용 이름·설명. 특성 보정은 본게임 특성 효과로 따로 들어가므로 여기서 더하지 않는다.
    var skillById = {}; (D.skills.skills || []).forEach(function (k) { if (k && typeof k.id === 'string') skillById[k.id] = k; });
    var extra = {
      native: function(s,side) {
        var n=flow.nativeUnique(s);if(!n)return null;
        var row=UI.realPlay.rowOf({player:s.player},side,D.tuning);
        return roleFit(row,n)&&pitchOK(row,n)&&restrictOK(row,n)?n:null;
      },
      backdrop: C.perks.backdrop,
      withGear: C.perks.playerWithGear,
      gearJudgment: C.perks.gearJudgment,
      stats: function (p) {
        var s = Object.assign({}, p.stats);
        (p.skills || []).forEach(function (id) { var k0=skillById[id]; var m=k0 && k0.effect && k0.effect.mods; if(m && (!k0.unique || C.perks.active(k0,p))) Object.keys(m).forEach(function (k) { if (typeof s[k] === 'number' && typeof m[k] === 'number') s[k] += m[k]; }); });
        return s;
      },
      skill: function (p) {
        var id = (p.skills || []).filter(function (x) { return C.perks.active(C.perks.find(D.skills.skills,x),p); })[0];
        if (!id) return null;
        return { label: adapter.skillLabel(id, p.name), tip: C.perks.modsText(skillById[id],p), icon: 0 };
      }
    };
    var play = UI.realPlay.create({ host: HOST, clubs: clubs, parkIds: D.parkIds, homePool: D.usHome.ids, lookRow: UI.realArt.lookRow, base: UI.play, extra: extra, oppOf: flow.psOpponent, fixtureOf: flow.eventFixture });
    app = UI.app.mount(root, { core: C, adapter: adapter, tuning: D.tuning, events: D.events, flow: flow, storage: storage, version: versionText(), cloudNote: LEGENDS.note, art: art, play: play, traits: TRAITS, savePrompt: true, v10: true,
      nativeSkillDesc: function(n){return TDESC(n);},
      nativeSkillIcon: function(size){return TRAITS.icon('슈퍼스타',size);},
      perkHomePark: function (s) {
        var id=flow.myTeam(s), club=clubs.find(function(c){return c.id===id;});
        return UI.realPlay.homePark(club,s.player,D.parkIds,D.usHome.ids);
      },
      perkParks: function () {
        var ids=Object.keys(D.parkIds).map(function(k){return D.parkIds[k];}).concat(D.usHome.ids);
        return typeof window.nineCareerPropertyParks==='function' ? window.nineCareerPropertyParks(ids) : [];
      },
      defenseUniforms: function (st) {
        var mine=clubs.find(function(c){return c.id===flow.myTeam(st);});
        if(!mine)return {field:standardKit('','','home','#1d3557'),bat:{...standardKit('','','away','#a22b39'),jersey:'#ac3644',sleeve:'#ac3644'}};
        var event=flow.eventFixture(st), road=event?.away===mine.id;
        var oppId=event?.opponent||flow.psOpponent(st), rival=clubs.find(function(c){return c.id===oppId;});
        var peers=clubs.filter(function(c){return c.id!==mine.id&&c.lg===mine.lg;});
        if(!rival&&peers.length)rival=peers[Math.max(0,(Number(st.season?.evIdx)||0))%peers.length];
        var pl=st.player, own={name:pl.name,team:mine.name,hand:pl.throws,pos:pl.position,
          heightBand:pl.heightBand,buildBand:pl.buildBand,look:UI.realArt.traitsOf(pl.look)};
        var models=window.n9DefenseModels?.(mine.key||mine.short,rival?.key||rival?.short,own);
        return {models:models,field:standardKit(mine.name,mine.key||mine.short,road?'away':'home','#1d3557'),
          bat:standardKit(rival?.name,rival?.key||rival?.short,road?'home':'away','#a22b39'),
          fieldAway:road, home:road?rival?.name:mine.name, away:road?mine.name:rival?.name};
      },
      defenseVenue: function (st) {
        var match=flow.eventFixture(st), home=match?.home||flow.myTeam(st);
        return UI.realPlay.homePark(clubs.find(function(c){return c.id===home;}),st.player,D.parkIds,match?[]:D.usHome.ids);
      },
      defensePractice: function () { return (/\/versions\//.test(location.pathname)?'../':'./')+(typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches?'defense-preview/career/mobile/':'defense-preview/career/'); },
      forms: function () { try { return typeof window.careerFormList === 'function' ? window.careerFormList() : []; } catch (e) { return []; } } });   // 고유 폼 커스터마이징(본게임 data/forms.json)
    window.CareerReal.play = play;
    window.CareerReal.adapter = adapter;
    window.CareerReal.flow = flow;
    window.CareerReal.app = app;
    root.setAttribute('data-ready', 'ok');
  }
  function open() {
    if (!host) {
      host = document.createElement('div');
      host.id = 'careerHost';
      host.setAttribute('style', 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:9500;overflow-y:auto;-webkit-overflow-scrolling:touch');
      var sr = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
      var style = document.createElement('style');
      style.textContent = CSS;
      sr.appendChild(style);
      var shell = document.createElement('div');
      shell.className = 'career-shell';
      var bar = document.createElement('div');
      bar.className = 'career-bar';
      var back = document.createElement('button');
      back.className = 'btn gray';
      back.setAttribute('type', 'button');
      back.setAttribute('data-act', 'career-exit');
      back.textContent = '← 시작 화면';
      back.addEventListener('click', close);
      var title = document.createElement('b');
      title.textContent = '선수키우기 모드';
      bar.appendChild(back);
      bar.appendChild(title);
      var main = document.createElement('main');
      main.className = 'career-app';
      shell.appendChild(bar);
      shell.appendChild(main);
      sr.appendChild(shell);
      document.body.appendChild(host);
      window.CareerReal.shell = shell;
    }
    syncTheme();
    host.style.display = 'block';
    if (!mounted) {
      mounted = true;
      try { build(window.CareerReal.shell); } catch (e) {
        var p = document.createElement('p');
        p.textContent = '선수키우기를 불러오지 못했어요: ' + (e && e.message || e);
        var r = window.CareerReal.shell.querySelector('.career-app');
        r.appendChild(p);
        r.setAttribute('data-ready', 'error');
      }
    }
    return host;
  }
  function close() { if (host) host.style.display = 'none'; }
  // 본게임 테마(html data-theme)를 화면 호스트에 옮긴다. 설정에서 테마를 바꾸면 바로 따라간다.
  var themeWatch = null;
  function syncTheme() {
    var de = document.documentElement;
    if (!host || !host.setAttribute || !de || !de.getAttribute) return;
    var t = de.getAttribute('data-theme');
    host.setAttribute('data-theme', /^(classic|v4|mc|night)$/.test(t || '') ? t : 'v4');
    if (!themeWatch && typeof MutationObserver === 'function') {
      themeWatch = new MutationObserver(syncTheme);
      themeWatch.observe(de, { attributes: true, attributeFilter: ['data-theme'] });
    }
  }
  // 역대 선수(명예의 전당 포함)·시즌별 기록 계정 저장. 본게임(index.html)이 구글 로그인 때 setUid·merge·pack을 부른다.
  //  이 기기: 게스트는 LEG, 로그인 계정은 LEG@uid. 계정 문서에는 누적 기록실(careerZ) 안의 grow = { list, rec: { cid: 문자열 } }로 함께 저장된다.
  var LEGENDS = (function () {
    var LEG = 'dny-career:career:legends', UID_RE = /^[A-Za-z0-9_-]{1,128}$/, CID_RE = /^[a-z0-9-]{1,32}$/;
    var uid = null, ready = false;
    function raw() { try { return window.localStorage; } catch (e) { return null; } }
    function base(u) { return u ? LEG + '@' + u : LEG; }
    function mapKey(k) { return uid && typeof k === 'string' && k.indexOf(LEG) === 0 ? base(uid) + k.slice(LEG.length) : k; }
    function touched(k) { if (typeof k === 'string' && k.indexOf(LEG) === 0 && uid && typeof window.careerLegendsChanged === 'function') { try { window.careerLegendsChanged(); } catch (e) { } } }
    function validDeleted(v){return [...new Set((Array.isArray(v)?v:[]).filter(function(c){return typeof c==='string'&&CID_RE.test(c);} ))].slice(-1024);}
    function goneKey(u){return base(u)+':deleted';}
    function goneRead(r,u){try{return validDeleted(JSON.parse(r.getItem(goneKey(u))||'[]'));}catch(e){return [];}}
    function goneWrite(r,u,list){r.setItem(goneKey(u),JSON.stringify(validDeleted(list)));}
    function store(r) {
      if (!r) return null;
      return {
        getItem: function (k) { return r.getItem(mapKey(k)); },
        setItem: function (k, v) { r.setItem(mapKey(k), v); touched(k); },
        removeItem: function (k) { r.removeItem(mapKey(k)); touched(k); },
        isLegendDeleted: function (c) { return goneRead(r,uid).includes(c); },
        markLegendDeleted: function (c) {
          if(typeof c!=='string'||!CID_RE.test(c))return;
          var gone=goneRead(r,uid);
          if(!gone.includes(c)){gone.push(c);goneWrite(r,uid,gone);}
          touched(LEG);
        }
      };
    }
    function parse(str) {
      if (typeof str !== 'string' || !str) return null;
      try { var r = window.CareerCore.save.parse(str, DATA.tuning); return r.ok ? r.value : null; } catch (e) { return null; }
    }
    function listOf(str) { var v = parse(str); return v && Array.isArray(v.list) ? v.list.filter(function (x) { return x && typeof x === 'object'; }) : []; }
    function sig(x) { return typeof x.cid === 'string' && CID_RE.test(x.cid) ? 'c:' + x.cid : 'j:' + JSON.stringify(x); }
    function local(u) {
      var r = raw(), list = r ? listOf(r.getItem(base(u))) : [], rec = {};
      list.forEach(function (x) { if (typeof x.cid === 'string' && CID_RE.test(x.cid)) { var t = r.getItem(base(u) + ':rec:' + x.cid); if (t && parse(t)) rec[x.cid] = t; } });
      return { list: list, rec: rec, deleted:r?goneRead(r,u):[] };
    }
    function fromRemote(g) {
      var out = { list: [], rec: {}, deleted:[] };
      if (!g || typeof g !== 'object') return out;
      out.list = listOf(g.list);out.deleted=validDeleted(g.deleted);
      if (g.rec && typeof g.rec === 'object') Object.keys(g.rec).forEach(function (c) { if (CID_RE.test(c) && typeof g.rec[c] === 'string' && parse(g.rec[c])) out.rec[c] = g.rec[c]; });
      return out;
    }
    // 계정 기록 + 이 기기의 계정 기록 + 게스트 기록을 합친다(같은 선수는 한 번). 게스트에서 새로 옮긴 선수 수를 돌려준다.
    function merge(u, remote) {
      var r = raw();
      if (!r || !UID_RE.test(u || '')) return 0;
      var parts = [fromRemote(remote), local(u), local(null)], seen = {}, list = [], rec = {}, moved = 0;
      var gone=validDeleted(parts.flatMap(function(pt){return pt.deleted||[]})),blocked=new Set(gone);
      if(gone.length)goneWrite(r,u,gone);
      gone.forEach(function(c){r.removeItem(base(u)+':rec:'+c);});
      parts.forEach(function (pt, i) {
        pt.list.forEach(function (x) { var k = sig(x); if(blocked.has(x.cid))return; if(seen[k]!=null){var at=seen[k]; var P=window.CareerCore.perks;if(P&&(list[at].perks||x.perks))list[at]=Object.assign({},list[at],{perks:P.merge(list[at].perks,x.perks)});return;} seen[k]=list.length; list.push(x); if (i === 2) moved++; });
        Object.keys(pt.rec).forEach(function (c) { rec[c] = pt.rec[c]; });   // 나중(이 기기) 것이 이긴다
      });
      list = list.slice(-DATA.tuning.legacy.maxLegends);
      if (!list.length&&!gone.length) return 0;
      r.setItem(base(u), window.CareerCore.save.serialize({ v: 2, list: list }, DATA.tuning));
      list.forEach(function (x) { if (typeof x.cid === 'string' && rec[x.cid]) r.setItem(base(u) + ':rec:' + x.cid, rec[x.cid]); });
      return moved;
    }
    // 계정에 올릴 묶음. maxRecs: 시즌별 기록을 남길 최근 선수 수(용량이 넘치면 줄인다)
    function pack(u, maxRecs) {
      var r = raw();
      if(!r||!UID_RE.test(u||''))return null;
      var s=r.getItem(base(u)),removed=goneRead(r,u);
      if(!s&&!removed.length)return null;
      if(!s)s=window.CareerCore.save.serialize({v:2,list:[]},DATA.tuning);
      var cids = listOf(s).map(function (x) { return x.cid; }).filter(function (c) { return typeof c === 'string' && CID_RE.test(c); });
      var rec = {}, n = maxRecs == null ? cids.length : Math.max(0, maxRecs | 0);
      cids.slice(cids.length - n).forEach(function (c) { if (n > 0) { var t = r.getItem(base(u) + ':rec:' + c); if (t) rec[c] = t; } });
      var packed={list:s,rec:rec};if(removed.length)packed.deleted=removed;return packed;
    }
    // 게스트 기록은 계정으로 옮긴 뒤 비운다(백업 하나 남김)
    function clearGuest() {
      var r = raw(), s = r && r.getItem(LEG);
      if (!s) return;
      r.setItem(LEG + '_bak', s);
      listOf(s).forEach(function (x) { if (typeof x.cid === 'string' && CID_RE.test(x.cid)) r.removeItem(LEG + ':rec:' + x.cid); });
      r.removeItem(LEG);
    }
    function refresh() { try { if (app && app.render) app.render(); } catch (e) { } }
    return {
      store: store, merge: merge, pack: pack, clearGuest: clearGuest, refresh: refresh,
      setUid: function (u) { uid = u && UID_RE.test(u) ? u : null; ready = false; refresh(); },
      setReady: function (v) { ready = !!v; refresh(); },
      count: function (u) { var r = raw(); return r ? listOf(r.getItem(base(u))).length : 0; },
      note: function () { return uid ? (ready ? '☁ 구글 계정에 저장돼요. 다른 기기에서 로그인해도 이어져요.' : '☁ 계정 기록을 불러오는 중이에요.') : '📱 이 기기에만 저장돼요. 구글 로그인하면 계정으로 옮겨져요.'; }
    };
  })();
  window.CareerReal = { open: open, close: close, season: DATA.league.season, legends: LEGENDS };
  try { if (typeof window.careerLegendsLate === 'function') window.careerLegendsLate(); } catch (e) { }
})();

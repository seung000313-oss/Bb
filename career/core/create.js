/* 선수 키우기 core — 선수 생성 (DOM·실명 참조 없음)
   모든 숫자는 tuning(career/data/tuning.json)에서 받는다. rng는 rng.js의 객체. */
if (typeof module === 'object' && module.exports && !globalThis.N9CareerStat) require('./stat-profile.js');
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
    var pool = P.list.filter(function (x) { return x.id !== 'ff' && x.w > 0; });
    var out = [{ id: 'ff', lv: rng.int(P.lvMin, P.lvMax), off: false }];
    while (out.length < n && pool.length) {
      var i = rng.weighted(pool.map(function (x) { return x.w; }));
      out.push({ id: pool[i].id, lv: rng.int(P.lvMin, P.lvMax), off: false });
      pool.splice(i, 1);
    }
    return pitchRows(out,tuning);
  }
  // 저장 레벨은 그대로 유지한다. 등급은 그 레벨의 표시/실전 보정이며 OVR에 더하지 않는다.
  function pitchGrade(lv) {
    if (!Number.isFinite(lv)) return 'B';
    return lv >= 90 ? 'S' : lv >= 75 ? 'A' : lv >= 45 ? 'B' : 'C';
  }
  // Active usage totals exactly 100%; disabled pitches are visible but never selected.
  // Existing level-weighted usage and firstShare preference keep career play intact.
  function pitchRows(list, tuning) {
    if (!Array.isArray(tuning?.pitches?.list)) return [];
    var src = (Array.isArray(list) ? list : []).filter(function(x,i,a) {
      return x && pitchInfo(x.id,tuning) && a.findIndex(function(q){return q && q.id===x.id;})===i;
    }).slice(0,tuning.pitches.max);
    var usable=src.filter(function(x){return !x.off;});
    var weights=usable.map(function(x,i){return (i===0&&x.id==='ff' ? tuning.pitches.firstShare||1 : 1)*Math.pow(Math.max(20,Number.isFinite(x.lv)?x.lv:60)/60,2);});
    var sum=weights.reduce(function(a,b){return a+b;},0), scaled=weights.map(function(v){return v*1000/sum;}), units=scaled.map(Math.floor);
    var left=1000-units.reduce(function(a,b){return a+b;},0), order=scaled.map(function(v,i){return [v-units[i],i];}).sort(function(a,b){return b[0]-a[0]||a[1]-b[1];});
    if(order.length)for(var i=0;i<left;i++)units[order[i%order.length][1]]++;
    return src.map(function(x){return Object.assign({},x,{g:pitchGrade(x.lv),u:x.off?0:units[usable.indexOf(x)]/10,source:'game-trained',off:!!x.off});});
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

  // 오버롤(상한 없음, 99 넘는 능력치는 로그 곡선). 투수: 제구·구위·구속 점수, 타자: 컨택·파워·주력. 투타 겸업: 높은 쪽 + 낮은 쪽 일부.
  function veloScore(v, tuning) {
    var V = tuning.overall.veloScore;
    return Math.max(V.min, Math.min(V.max, V.min + (v - V.lo) * (V.max - V.min) / (V.hi - V.lo)));
  }
  // Main-game legend curve: 99 + scale*log1p((raw-99)/scale); career stores the raw integer only.
  function ratingStat(key, raw, tuning, exact) {
    var soft=tuning.statCap?.soft, scale=soft&&soft[key];
    if(!scale||raw<=99||!Number.isFinite(raw))return raw;
    var value=99+scale*Math.log1p((raw-99)/scale);
    return exact?value:Math.round(value+Math.abs(value)*Number.EPSILON);
  }
  function matchRatings(base, adjusted, tuning) {
    var out=Object.assign({},adjusted);
    Object.keys(tuning.statCap?.soft||{}).forEach(function(k){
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
    var s = player.stats, max = tuning.overall.max, v;   // max가 없으면 상한 없음(99 넘는 능력치는 로그 곡선으로 줄어 듦)
    if (player.role === 'TW') {
      var b = sideOverall('B', s, tuning, true), p = sideOverall('P', s, tuning, true);
      v = Math.max(b, p) + Math.min(b, p) * tuning.twoWay.ovrMinorShare;
    } else v = sideOverall(player.role, s, tuning, true);
    if (typeof max === 'number' && max > 0) v = Math.min(max, v);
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
    return { skin: idx(l.skin, L.skin.length), hair: idx(l.hair, L.hair.length), hairColor: idx(l.hairColor, L.hairColor.length), beard: idx(l.beard, L.beard.length), eyes: idx(l.eyes, L.eyes.length) };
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
    return globalThis.N9CareerStat.ensure(p);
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
    delete player.statProfile;globalThis.N9CareerStat.ensure(player);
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
    rollPitches: rollPitches, pitchGrade: pitchGrade, pitchRows: pitchRows, pitchInfo: pitchInfo, positionIds: positionIds, roleIds: roleIds, rollPitchRole: rollPitchRole, positionGroups: positionGroups,
    cleanLook: cleanLook, cleanNumber: cleanNumber, applyBody: applyBody,
    THROWS: THROWS.slice(), BATS: BATS.slice(), ARMS: ARMS.slice(), cleanFormRef: cleanFormRef, applyStyle: applyStyle
  };
});

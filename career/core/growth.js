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
      // 컨택·제구·구위(statCap.lateSoft)는 같은 쪽 다른 능력치(구속 제외)가 모두 99가 된 뒤에만 99를 넘긴다.
      var late=tuning.statCap.lateSoft||[];
      keys=keys.filter(function(k){
        if(late.indexOf(k)<0||stats[k]<99)return true;
        return !keys.some(function(j){return j!==k&&j!=='velo'&&stats[j]<99;});
      });
      var eff={}, denom=0;
      keys.forEach(function(k){
        eff[k]=w[k]*(k==='velo'?g.veloPerPoint:1);
        denom+=eff[k]*Math.max(.01,ovrSlope(k,side,stats,tuning));
      });
      if(denom>0)keys.forEach(function(k){
        stats[k]=capExact(k,positiveStat(k,stats[k],points*eff[k]/denom,tuning,player),tuning);
      });
      return;
    }
    var target = C.sideOverall(side, stats, tuning, true) + points;
    var maxOvr = typeof tuning.overall.max === 'number' && tuning.overall.max > 0 ? tuning.overall.max : Infinity;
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
  function positiveStat(key,base,delta,tuning,player){
    var slow=tuning.growth.near99;
    if(!slow||key==='velo'||delta<=0)return base+delta;
    // 슈퍼 유망주는 둔화가 덜하다(superMin). 99 도달 대부분이 슈퍼 유망주에서 나오게.
    if(player&&player.superProspect===true&&Number.isFinite(slow.superMin))slow={from:slow.from,min:slow.superMin};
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
    return { player: globalThis.N9CareerStat.advance(player,Object.assign({}, player, { stats: r.stats })), applied: r.applied };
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
      var target=positiveStat(k,before,delta[k],tuning,player);
      var intPart=Math.floor(target);
      stats[k]=capStat(k,rng?intPart+(rng.next()<target-intPart?1:0):target,tuning);
      applied[k] = stats[k] - before;
    }
    return { player: globalThis.N9CareerStat.advance(player,Object.assign({}, player, { stats: stats })), applied: applied };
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
  // 기존 시즌 난수 흐름과 저장 형식을 바꾸지 않고 프로 초반에 한 능력치만 급성장시킨다.
  function applyBreakout(rng, player, res, tuning, opt) {
    var sp = tuning.growth.superProspect, b = sp && sp.breakout;
    var season = opt && opt.proSeason;
    if (player.superProspect !== true || !b || !Number.isInteger(season) ||
        season < 1 || season > b.maxProSeason || player.age > b.maxAge ||
        !(res.points > 0)) return;
    var roll = rng.fork('super-prospect-breakout:' + season);
    if (!roll.chance(b.chance)) return;
    var ceiling = Math.min(99, tuning.statCap.max), weights = {}, stats = res.player.stats;
    CR().sides(player.role).forEach(function (side) {
      var w = weightsFor(player, side, tuning);
      Object.keys(w).forEach(function (key) {
        if (key !== 'velo' && w[key] > 0 && Number.isFinite(player.stats[key]) &&
            player.stats[key] <= ceiling - b.minGain && res.applied[key] < b.minGain) weights[key] = w[key];
      });
    });
    var keys = Object.keys(weights);
    if (!keys.length) return;
    var key = keys[roll.weighted(keys.map(function (k) { return weights[k]; }))];
    stats[key] = Math.min(ceiling, player.stats[key] + roll.int(b.minGain, b.maxGain));
    res.applied[key] = stats[key] - player.stats[key];
  }

  // 고1의 직접 플레이 성공 보상. 프로 결산의 별도 확률과 성장 난수는 건드리지 않는다.
  function highSchoolBreakout(rng, player, tuning, side) {
    var sp = tuning.growth.superProspect, b = sp && sp.breakout;
    if (player.superProspect !== true || !b || CR().sides(player.role).indexOf(side) < 0) return null;
    var weights = weightsFor(player, side, tuning), ceiling = Math.min(99, tuning.statCap.max);
    var keys = Object.keys(weights).filter(function (k) {
      return k !== 'velo' && weights[k] > 0 && Number.isFinite(player.stats[k]) && player.stats[k] <= ceiling - b.minGain;
    });
    if (!keys.length) return null;
    var roll = rng.fork('super-prospect-hs-breakout:' + side);
    var key = keys[roll.weighted(keys.map(function (k) { return weights[k]; }))];
    var gain = Math.min(ceiling - player.stats[key], roll.int(b.minGain, b.maxGain));
    var next = Object.assign({}, player, { stats: Object.assign({}, player.stats) });
    next.stats[key] += gain;
    return { player: globalThis.N9CareerStat.advance(player,next), stat: key, gain: gain };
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
    var beforeBreakout=Object.assign({},res.player,{stats:Object.assign({},res.player.stats)});
    applyBreakout(rng, player, res, tuning, opt);
    globalThis.N9CareerStat.advance(beforeBreakout,res.player);
    // Level progress is separate from OVR and uses a fork, so legacy growth RNG stays stable.
    if (player.role!=='B' && Array.isArray(player.pitches) && Number.isInteger(opt&&opt.proSeason) && opt.proSeason>=1) {
      var curve=tuning.pitches.seasonProgress||{}, rr=rng.fork('pitch-season-progress:'+opt.proSeason);
      var list=player.pitches.map(function(q){return Object.assign({},q);}), potential=Number.isFinite(player.potential)?player.potential:.8;
      var probability=clamp((curve.chance||.55)*potential*(.7+clamp(Number.isFinite(perf)?perf:.5,0,1)*.6),0,.9);
      if(player.age <= (curve.maxAge||32) && rr.chance(probability)) {
        var work=list.filter(function(q){return !q.off&&q.lv<tuning.pitches.lvCap;});
        if(work.length){
          var who=work[rr.int(0,work.length-1)], from=CR().pitchGrade(who.lv), before=who.lv;
          who.lv=Math.min(tuning.pitches.lvCap,who.lv+rr.int(curve.minGain||3,curve.maxGain||7));
          res.pitchTraining={id:who.id,from:from,to:CR().pitchGrade(who.lv),gain:who.lv-before};
        }
      }
      // High-potential starters can organically learn an extra pitch after completing seasons.
      var active=list.filter(function(q){return !q.off;}).length;
      if(player.prole==='SP' && potential >= (curve.addPotential||1.0) && opt.proSeason >= (curve.addYear||2) &&
          player.age <= (curve.maxAge||32) && active<tuning.pitches.max && rr.chance(curve.addChance||.18)) {
        var pool=tuning.pitches.list.filter(function(q){return q.w>0&&!list.some(function(p){return p.id===q.id&&!p.off;})&&(list.length<tuning.pitches.max||list.some(function(p){return p.id===q.id&&p.off;}));});
        if(pool.length){
          var pick=pool[rr.weighted(pool.map(function(q){return q.w;}))], old=list.find(function(q){return q.id===pick.id;});
          var lv=rr.int(tuning.pitches.lvMin,tuning.pitches.lvMax-10);
          if(old){old.off=false;old.lv=Math.max(old.lv,lv);}else list.push({id:pick.id,lv:lv,off:false});
          res.pitchAdd=pick.id;
        }
      }
      res.player.pitches=CR().pitchRows(list,tuning);
    }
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
    seasonPoints: seasonPoints, seasonEnd: seasonEnd, highSchoolBreakout: highSchoolBreakout, trainingTick: trainingTick, effectiveStats: effectiveStats
  };
});

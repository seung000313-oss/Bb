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
});

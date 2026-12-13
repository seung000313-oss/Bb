/* 선수 키우기 core — 고유 기술 획득 (DOM·실명 참조 없음)
   카탈로그(career/data/skills.json)의 항목: { id, tooltip, effect, unique, fit: { role, types?, min?: {능력치: 값} } }
   기술 이름은 데이터에 없다. 화면에는 '[해당 선수명] 고유 기술'로만 보인다(displayName).
   잘 성장했을 때(종합 tuning.skills.minOverall 이상 또는 시즌 수상) 맞는 기술 중 1개를 랜덤으로 얻는다.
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

  // '잘 성장했을 때' 판정
  function canGrant(ovr, hasAward, tuning) { return ovr >= tuning.skills.minOverall || !!hasAward; }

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
    if (!canGrant(c.ovr, c.award, tuning)) return { player: player, granted: null };
    var list = eligibleSkills(catalog, player, tuning);
    if (!list.length || !rng.chance(tuning.skills.grantChance)) return { player: player, granted: null };
    var id = list[Math.floor(rng.next() * list.length)].id;
    return { player: Object.assign({}, player, { skills: (player.skills || []).concat([id]) }), granted: id };
  }

  return {
    displayName: displayName, canGrant: canGrant, fits: fits, eligibleSkills: eligibleSkills,
    grantRandom: grantRandom, uniqueCount: uniqueCount
  };
});

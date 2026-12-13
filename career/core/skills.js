/* 선수 키우기 core — 기술 선택 (DOM·실명 참조 없음)
   카탈로그(career/data/skills.json, 2단계에서 채움)의 항목:
   { id, tooltip, effect, unique, fit: { role, types?, min?: {능력치: 값} }, label: { alias, real } }
   잘 성장했을 때(종합 기준 이상 또는 시즌 수상) 맞는 기술 3개를 보여 주고 1개 고른다. 고유 기술은 1개만. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.skills = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function canOffer(ovr, hasAward, tuning) { return ovr >= tuning.skills.minOverall || !!hasAward; }

  function uniqueCount(player, catalog) {
    var byId = indexById(catalog);
    return (player.skills || []).filter(function (id) { return byId[id] && byId[id].unique; }).length;
  }

  function indexById(catalog) {
    var m = Object.create(null);
    (catalog || []).forEach(function (s) { if (s && typeof s.id === 'string') m[s.id] = s; });
    return m;
  }

  function fits(skill, player) {
    var f = skill.fit || {};
    if (f.role && f.role !== player.role) return false;
    if (Array.isArray(f.types) && f.types.length && f.types.indexOf(player.type) < 0) return false;
    if (f.min) {
      for (var k in f.min) {
        if (Object.prototype.hasOwnProperty.call(f.min, k) && !((player.stats[k] || 0) >= f.min[k])) return false;
      }
    }
    return true;
  }

  function eligibleSkills(catalog, player, tuning) {
    var owned = player.skills || [], full = uniqueCount(player, catalog) >= tuning.skills.maxUnique;
    return (catalog || []).filter(function (s) {
      return owned.indexOf(s.id) < 0 && fits(s, player) && !(s.unique && full);
    });
  }

  // 보여 줄 기술 id 목록(최대 offerCount)
  function offerSkills(rng, catalog, player, tuning) {
    return rng.shuffle(eligibleSkills(catalog, player, tuning)).slice(0, tuning.skills.offerCount).map(function (s) { return s.id; });
  }

  // 고른 기술 반영(새 player). 보여 준 목록 밖이거나 규칙 위반이면 오류.
  function chooseSkill(catalog, player, offer, id, tuning) {
    if ((offer || []).indexOf(id) < 0) throw new RangeError('skill not offered');
    var ok = eligibleSkills(catalog, player, tuning).some(function (s) { return s.id === id; });
    if (!ok) throw new RangeError('skill not eligible');
    return Object.assign({}, player, { skills: (player.skills || []).concat([id]) });
  }

  return { canOffer: canOffer, fits: fits, eligibleSkills: eligibleSkills, offerSkills: offerSkills, chooseSkill: chooseSkill, uniqueCount: uniqueCount };
});

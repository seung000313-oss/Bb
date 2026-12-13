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
});

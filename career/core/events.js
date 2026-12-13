/* 선수 키우기 core — 이벤트 (DOM·실명 참조 없음)
   상태값: 인지도(fame), 구단 신뢰도(clubTrust), 감독 신뢰도(managerTrust), 여론(opinion) 0~100.
   이벤트 표는 career/data/events.json(데이터). 확정 이벤트는 결과가 정해져 있고,
   플레이 이벤트는 어댑터의 playMoment로 한 상황을 직접 플레이한 뒤 결과 키로 효과를 고른다. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.events = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STATUS_KEYS = ['fame', 'clubTrust', 'managerTrust', 'opinion'];
  var PHASES = ['hs', 'regular', 'WC', 'SPO', 'PO', 'KS'];
  var EFFECT_KEYS = STATUS_KEYS.concat(['chance', 'injury', 'suspend']);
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
    var r = phase === 'hs' ? tuning.hs.events : phase === 'regular' ? tuning.events.regular : tuning.events.post;
    var n = rng.int(r.min, r.max), out = [];
    for (var i = 0; i < n; i++) out.push(rng.next());
    return out.sort(function (a, b) { return a - b; });
  }

  // ctx: { phase, role, age, status }
  function eligible(ev, ctx) {
    if (ev.phases && ev.phases.indexOf(ctx.phase) < 0) return false;
    var w = ev.when || {};
    if (w.role && w.role !== ctx.role && !(ctx.role === 'TW' && (w.role === 'B' || w.role === 'P'))) return false;
    if (typeof w.minAge === 'number' && ctx.age < w.minAge) return false;
    if (typeof w.maxAge === 'number' && ctx.age > w.maxAge) return false;
    if (w.notInjured && ctx.status && ctx.status.injury) return false;
    // 한 시즌 부상 이벤트 상한(tuning.events.injury.seasonMax): 부상이 연달아 나서 성장·출전이 막히지 않게
    if (ev.effects && ev.effects.injury && typeof ctx.injuryMax === 'number' && ctx.status && (ctx.status.injCount || 0) >= ctx.injuryMax) return false;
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
    var list = table.events.filter(function (ev) { return eligible(ev, ctx); });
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

  // 이벤트 해결. 플레이 이벤트는 outcome(어댑터 playMoment 결과 키)을 넘긴다.
  function resolveEvent(rng, ev, status, tuning, outcome) {
    var effects, key = null;
    if (ev.kind === 'fixed') effects = ev.effects;
    else {
      key = outcome && has(ev.outcomes, outcome) ? outcome : ev.defaultOutcome;
      effects = ev.outcomes[key];
    }
    var r = applyEffects(rng, status, effects, tuning);
    r.event = ev.id;
    r.outcome = key;
    return r;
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
      if (ev.kind !== 'fixed' && ev.kind !== 'play') errors.push(ev.id + ': kind');
      if (!Array.isArray(ev.phases) || !ev.phases.length || ev.phases.some(function (p) { return PHASES.indexOf(p) < 0; })) errors.push(ev.id + ': phases');
      if (ev.when && ev.when.role && ['P', 'B', 'TW'].indexOf(ev.when.role) < 0) errors.push(ev.id + ': role');
      var checkEffects = function (eff, where) {
        if (!eff || typeof eff !== 'object') { errors.push(where + ': effects'); return; }
        Object.keys(eff).forEach(function (k) { if (EFFECT_KEYS.indexOf(k) < 0) errors.push(where + ': unknown effect ' + k); });
      };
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
    STATUS_KEYS: STATUS_KEYS, PHASES: PHASES,
    initialStatus: initialStatus, planEvents: planEvents, eligible: eligible, pickEvent: pickEvent,
    applyEffects: applyEffects, resolveEvent: resolveEvent, tickGame: tickGame, unavailable: unavailable,
    validateTable: validateTable
  };
});

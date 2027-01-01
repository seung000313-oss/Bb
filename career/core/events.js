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
  var PLAYER_KEYS = ['grow', 'life', 'posAdd', 'posChange', 'proleChange', 'pitchAdd', 'pitchImprove', 'pitchHurt', 'abroad', 'returnHome', 'trade', 'fa', 'faMark'];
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

  // 계약·이적은 경기 장면 비중을 올려도 슬롯당 확률을 그대로 둔다.
  var CAREER_DECISIONS = ['fa_market', 'nonfa_ext', 'abroad_us', 'abroad_jp', 'abroad_adapt', 'abroad_return', 'trade'];
  function pickEvent(rng, table, ctx) {
    var used = ctx.used || [], standard = ctx.standardRegular === true, roots = Object.create(null), familySizes = Object.create(null);
    if (standard) table.events.forEach(function (ev) { roots[ev.id] = ev.variantOf || ev.id; });
    var usedFamilies = new Set(standard ? used.map(function (id) { return roots[id] || id; }) : used);
    var list = table.events.filter(function (ev) {
      var family = standard ? roots[ev.id] : ev.id;
      if ((!standard && (ev.variantOf || ev.standardOnly)) || usedFamilies.has(family) ||
          (ctx.kind && ev.kind !== ctx.kind) || (ctx.noPlay && ev.kind === 'play') || !eligible(ev, ctx)) return false;
      familySizes[family] = (familySizes[family] || 0) + 1;
      return true;
    });
    if (!list.length) return null;
    var base = 0, biased = 0, multiplier = standard && ctx.playWeight > 1 ? ctx.playWeight : 1;
    var weights = list.map(function (ev) {
      var family = standard ? roots[ev.id] : ev.id;
      // 변주는 원래 카드 한 장의 확률을 나눠 쓰고 한 시즌 한 번만 나온다.
      var w = (ev.weight || 1) / familySizes[family];
      if (CAREER_DECISIONS.indexOf(ev.id) >= 0) return w;
      base += w;
      if (ev.kind === 'play') w *= multiplier;
      if (ev.id === 'new_pitch' && ctx.pitchFocus === true && ctx.facts &&
          (ctx.role === 'P' || ctx.role === 'TW')) {
        var count = ctx.facts.pitches;
        // 현재 던지는 구종 수 기준. 기존 자격·시즌 중복 제한은 그대로 둔다.
        w *= (count === 2 ? 2.5 : count === 3 ? 1.75 : 1) * (ctx.pitchStarter === true ? 1.5 : 1);
      }
      biased += w;
      return w;
    });
    if (biased > 0 && base !== biased) weights = weights.map(function (w, i) {
      return CAREER_DECISIONS.indexOf(list[i].id) >= 0 ? w : w * base / biased;
    });
    return list[rng.weighted(weights)];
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
        var pool = P.list.filter(function (x) { return x.w > 0 && !list.some(function (y) { return y.id === x.id && !y.off; }) && (list.length < P.max || list.some(function (y) { return y.id === x.id && y.off; })); });
        if (pool.length) {
          var pick = pool[rng.weighted(pool.map(function (x) { return x.w; }))];
          var lv = rng.int(P.lvMin, P.lvMax - 10), old = list.filter(function (y) { return y.id === pick.id; })[0];
          if (old) { old.off = false; old.lv = Math.max(old.lv, lv); } else list.push({ id: pick.id, lv: lv, off: false });
          p.pitches = C.pitchRows(list, tuning); log.pitchAdd = pick.id;
        }
      }
    }
    if (effects.pitchImprove && p.role !== 'B') {
      var imp=(p.pitches||[]).map(function(x){return Object.assign({},x);});
      var spec=effects.pitchImprove, candidates=imp.filter(function(x){return !x.off&&x.lv<tuning.pitches.lvCap&&(!spec.id||x.id===spec.id);});
      if(candidates.length){
        var target=candidates[rng.int(0,candidates.length-1)], beforeGrade=C.pitchGrade(target.lv);
        var gain=rangeValue(rng,spec===true?[4,9]:spec.range||spec);
        target.lv=Math.min(tuning.pitches.lvCap,target.lv+Math.max(0,gain));
        p.pitches=C.pitchRows(imp,tuning);
        log.pitchImprove={id:target.id,from:beforeGrade,to:C.pitchGrade(target.lv),gain:gain};
      }
    }
    if (effects.pitchHurt && p.role !== 'B') {
      var lst = (p.pitches || []).map(function (x) { return Object.assign({}, x); });
      var cands = lst.filter(function (x, i) { return i > 0 && !x.off; });
      if (cands.length && activePitches({ pitches: lst }).length > 2) {
        var hurt = cands[rng.int(0, cands.length - 1)];
        var drop = rangeValue(rng, effects.pitchHurt.drop || [8, 15]);
        hurt.lv = Math.max(1, hurt.lv - drop); hurt.off = true;
        p.pitches = C.pitchRows(lst,tuning); log.pitchHurt = { id: hurt.id, drop: drop };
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
      if (ev.variantOf != null) {
        var parent = table.events.find(function (x) { return x && x.id === ev.variantOf; });
        if (!parent || parent === ev || parent.variantOf || parent.kind !== ev.kind || ev.kind === 'play' ||
            parent.weight !== ev.weight) errors.push(ev.id + ': variantOf');
      }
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
});

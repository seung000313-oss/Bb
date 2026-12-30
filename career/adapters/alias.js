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
    function effectiveStats(player, post) {
      var s = Object.assign(Object.create(null), player && player.stats);
      if(player&&player.role!=='B'&&!Number.isFinite(s.stamina))s.stamina=Number.isFinite(player.stamina)?player.stamina:70;
      ((player && player.skills) || []).forEach(function (id) {
        var sk = skillById[id], mods = sk && sk.effect && sk.effect.mods;
        var P=core.perks;
        if (!mods || (P && sk.unique && !P.active(sk,player))) return;
        Object.keys(mods).forEach(function (k) { if (has(s, k)) s[k] = s[k] + mods[k]; });
      });
      var traits = (player && player.traits) || [];
      if (traitMods) traits.forEach(function (n) {
        // In postseason use the actual trait bonus instead of a second, flat approximation.
        if (post === true && n === '가을사나이') return;
        var mods = traitMods(n);
        if (mods && typeof mods === 'object') Object.keys(mods).forEach(function (k) { if (has(s, k) && typeof mods[k] === 'number') s[k] = s[k] + mods[k]; });
      });
      if (post === true && traits.indexOf('가을사나이') !== -1) {
        var base = player.stats || {}, role = player.role;
        var keys = (role !== 'P' ? ['contact', 'power'] : []).concat(role !== 'B' ? ['control', 'stuff'] : []);
        keys.forEach(function (k) {
          var v = base[k];
          if (Number.isFinite(v)) s[k] += Math.max(4, Math.min(Math.round(v * 0.3), 84 - v));   // 본게임 au84와 같은 식(최소 +4)
        });
      }
      return s;
    }

    // 키우기 선수가 뛰면 팀 전력에 반영(라인업 한 자리·투수진 비중만큼)
    function strengthWith(teamId, ctx) {
      needClub(teamId);
      var base = strengthById[teamId], out = { bat: base.bat, pit: base.pit };
      var pl = ctx && ctx.player;
      if (pl && ctx.playerTeam === teamId && ctx.playing) {
        var s = effectiveStats(pl, ctx.post);
        if (pl.role !== 'P') out.bat += (tuning.sim.pivot * batVal(s) / avgBat - base.bat) / A.lineup;
        if (pl.role !== 'B') out.pit += (tuning.sim.pivot * pitVal(s) / avgPit - base.pit) * A.starterWeight / A.rotation;
      }
      var edge = ctx && ctx.edge;   // 한국시리즈 1위 보정: 1위는 전력을 높이고 상대는 같은 비율로 낮춘다
      if (edge && edge.sim) {
        var mul = 1 + (edge.team === teamId ? edge.sim : -edge.sim);
        out.bat *= mul; out.pit *= mul;
      }
      return out;
    }

    function momentOutcome(ctx) {
      var ev = ctx && ctx.event, keys = ev && ev.outcomes ? Object.keys(ev.outcomes) : [];
      if (!keys.length) return ev && ev.defaultOutcome;
      var M = A.moment, s = effectiveStats(ctx.player, ctx.post);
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
      return Object.assign({}, ctx, { playerStats: effectiveStats(ctx.player, ctx.post) });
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
      seasonRanks: function (saved) { return engine && typeof engine.seasonRanks === 'function' ? engine.seasonRanks(saved) : null; },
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
});

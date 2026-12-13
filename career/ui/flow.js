/* 선수 키우기 진행 흐름 (DOM 없음) — 화면(app.js)과 검사가 같이 쓴다.
   선수 만들기 → 정규시즌(경기·이벤트) → 가을야구 → 시즌 결산(기록실 한 줄·성장·고유 기술) → 다음 시즌.
   상태는 그대로 저장할 수 있는 순수 객체 하나(state)다. 저장 값을 다시 읽을 때는 restore()가 모양·범위를 확인한다.

   만들기: CareerUI.flow.create({ core, adapter, tuning, events })
     core    : window.CareerCore (rng·create·growth·league·events·records·skills·save)
     adapter : CareerAdapters.alias.create(...) 결과
   주요 함수:
     newCareer({ name, role, seed }) → state(유형 고르기 전)
     chooseType(state, type)
     step(state, maxDays) → { kind: 'event'|'progress'|'seasonEnd', ... } 경기를 진행한다
     resolvePending(state) → Promise<{ event, outcome, log }> 이벤트 카드 해결
     finishSeason(state) → { row, growth, granted } 기록실 한 줄·성장·기술 획득
     save(state) / load(str) */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerUI = root.CareerUI || {}; root.CareerUI.flow = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var has = function (o, k) { return o != null && Object.prototype.hasOwnProperty.call(o, k); };
  var NAME_MAX = 12;

  // 이름: 글자·숫자·공백만, 12자까지. 화면에는 textContent로만 넣는다.
  function cleanName(v) {
    var s = typeof v === 'string' ? v.replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim() : '';
    return s.slice(0, NAME_MAX);
  }
  function int(v, lo, hi, d) { return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? Math.floor(v) : d; }

  function create(opts) {
    var C = opts.core, A = opts.adapter, T = opts.tuning, EV = opts.events;
    if (!C || !A || !T || !EV) throw new TypeError('flow: options');
    var teamIds = A.teams().map(function (t) { return t.id; });
    var catalog = A.skillCatalog();
    var GAMES = T.league.games;

    function rngOf(state) { return C.rng.fromState(state.rng); }
    function keep(state, rng) { state.rng = rng.state(); }

    function newSeason(state, rng) {
      var s = {
        no: state.seasonNo, seed: rng.int(1, 2147483646), day: 0, phase: 'regular',
        results: [], evPos: C.events.planEvents(rng, T, 'regular'), evIdx: 0,
        pending: null, teamGames: 0, starts: 0, ps: null, psLog: [], psStage: null, psEv: [], psEvIdx: 0, psMyGames: 0,
        champ: null, eng: null
      };
      state.season = s;
      A.newSeason();
      return s;
    }

    function newCareer(o) {
      o = o || {};
      var name = cleanName(o.name) || '신인';
      var rng = C.rng.createRng(typeof o.seed === 'number' ? o.seed : Date.now() % 2147483647);
      var player = C.create.createPlayer(rng, T, { role: o.role, teamIds: teamIds });
      player.name = name;
      var state = { v: 1, rng: null, player: player, status: C.events.initialStatus(T), records: [], seasonNo: 1, season: null, notice: null };
      newSeason(state, rng);
      keep(state, rng);
      return state;
    }

    function chooseType(state, type) { C.create.chooseType(state.player, type, T); return state; }

    function schedule(state) { return C.league.makeSchedule(C.rng.createRng(state.season.seed), teamIds, GAMES); }

    function myTeam(state) { return state.player.teamId; }
    function ovr(state) { return C.create.overall(state.player, T); }

    function playingToday(state, rng, post) {
      var s = state.season, st = state.status;
      if (C.events.unavailable(st)) return false;
      var chance = C.league.startChance(ovr(state), st.managerTrust, st.chanceMod, T);
      if (state.player.role === 'B') return rng.chance(chance);
      var n = post ? s.psMyGames : s.teamGames;
      return n % (post ? 4 : T.adapter.rotation) === 0 && rng.chance(chance);
    }

    function playGame(state, rng, home, away, post) {
      var s = state.season, me = myTeam(state), mine = home === me || away === me;
      var ctx = { rng: rng, sim: null, post: !!post };
      if (mine) {
        ctx.player = state.player; ctx.playerTeam = me;
        ctx.playing = playingToday(state, rng, post);
        ctx.gameNo = post ? s.psMyGames : s.teamGames;
      }
      var r = A.simGame(home, away, ctx);
      if (mine) {
        if (post) s.psMyGames++; else s.teamGames++;
        if (ctx.playing) s.starts++;
        state.status = C.events.tickGame(state.status);
        if (!post && s.teamGames % 10 === 0) state.player = C.growth.trainingTick(rng, state.player, T).player;
      }
      return { hs: r.hs, as: r.as };
    }

    function eventCtx(state, phase) {
      return { phase: phase, role: state.player.role, age: state.player.age, status: state.status };
    }

    function setPending(state, rng, phase) {
      var ev = C.events.pickEvent(rng, EV, eventCtx(state, phase));
      if (!ev) return false;
      state.season.pending = { id: ev.id, phase: phase };
      return true;
    }

    // 대진은 정규시즌 순위에서 다시 만들 수 있다. 저장에는 가을야구 경기 점수(psLog)만 둔다.
    function buildPs(state) {
      var seeds = standings(state).slice(0, T.league.postseasonTeams).map(function (r) { return r.team; });
      return C.league.postseasonBuild(seeds);
    }
    function recordPs(s, r) { C.league.postseasonRecord(s.ps, r); s.psLog.push([r.hs, r.as]); }

    function startPostseason(state, rng) {
      var s = state.season;
      s.ps = buildPs(state); s.psLog = [];
      s.phase = 'post';
      if (s.ps.seeds.indexOf(myTeam(state)) < 0) {
        var g;
        while ((g = C.league.postseasonNext(s.ps))) recordPs(s, playGame(state, rng, g.home, g.away, true));
        s.champ = s.ps.champ;
        s.phase = 'end';
      }
    }

    // 경기 진행. maxDays 경기일만큼 돌리거나 이벤트가 생기면 멈춘다.
    function step(state, maxDays) {
      var s = state.season, rng = rngOf(state), out = { kind: 'progress' };
      var limit = typeof maxDays === 'number' ? maxDays : 20;
      try {
        if (s.pending) return { kind: 'event', pending: s.pending };
        if (s.phase === 'regular') {
          var days = schedule(state);
          var total = days.length;
          for (var n = 0; n < limit && s.day < total; n++) {
            if (s.evIdx < s.evPos.length && s.evPos[s.evIdx] * total <= s.day) {
              s.evIdx++;
              if (setPending(state, rng, 'regular')) return { kind: 'event', pending: s.pending };
            }
            days[s.day].forEach(function (g) {
              var r = playGame(state, rng, g.home, g.away, false);
              s.results.push([teamIds.indexOf(g.home), teamIds.indexOf(g.away), r.hs, r.as]);
            });
            s.day++;
          }
          if (s.day >= total) startPostseason(state, rng);
          return out;
        }
        if (s.phase === 'post') {
          var me = myTeam(state);
          for (var k = 0; k < limit; k++) {
            var g = C.league.postseasonNext(s.ps);
            if (!g) { s.champ = s.ps.champ; s.phase = 'end'; break; }
            var cur = C.league.postseasonCurrent(s.ps), mine = g.home === me || g.away === me;
            if (mine && s.psStage !== cur.k) {
              s.psStage = cur.k; s.psEvIdx = 0; s.psEv = C.events.planEvents(rng, T, cur.k).slice(0, C.league.PS_FORMAT[cur.k].need.max);
            }
            if (mine && s.psEvIdx < s.psEv.length && s.psEv[s.psEvIdx] * C.league.PS_FORMAT[cur.k].need.max <= cur.games.length) {
              s.psEvIdx++;
              if (setPending(state, rng, cur.k)) return { kind: 'event', pending: s.pending };
            }
            recordPs(s, playGame(state, rng, g.home, g.away, true));
          }
          if (!C.league.postseasonNext(s.ps)) { s.champ = s.ps.champ; s.phase = 'end'; }
          return out;
        }
        return { kind: 'seasonEnd' };
      } finally {
        s.eng = A.seasonState();
        keep(state, rng);
      }
    }

    function eventById(id) {
      for (var i = 0; i < EV.events.length; i++) if (EV.events[i].id === id) return EV.events[i];
      return null;
    }

    // 이벤트 카드 해결. 플레이 이벤트는 엔진으로 그 상황 하나를 돌린다.
    function resolvePending(state) {
      var s = state.season, p = s.pending, ev = p && eventById(p.id);
      if (!ev) { s.pending = null; return Promise.resolve(null); }
      var rng = rngOf(state);
      var go = ev.kind === 'play'
        ? A.playMoment({ rng: rng, player: state.player, playerTeam: myTeam(state), event: ev, phase: p.phase })
        : Promise.resolve(null);
      return go.then(function (outcome) {
        var r = C.events.resolveEvent(rng, ev, state.status, T, outcome);
        state.status = r.status;
        s.pending = null;
        keep(state, rng);
        return { event: ev, outcome: r.outcome, log: r.log };
      });
    }

    function perfOf(role, line) {
      var v = role === 'B' ? line && line.wrcPlus : line && line.eraPlus;
      if (typeof v !== 'number') return 0.3;
      return Math.max(0, Math.min(1, (v - 60) / 100));
    }

    // 시즌 결산: 기록실 한 줄 → 성장 → 잘 성장했으면 고유 기술 랜덤 획득 → 다음 시즌
    function finishSeason(state) {
      var s = state.season;
      if (s.phase !== 'end') throw new Error('season not finished');
      var rng = rngOf(state), pl = state.player;
      var line = A.seasonLine(pl.role) || {};
      var award = s.champ === myTeam(state) ? '우승' : '';
      if (award) line = Object.assign({}, line, { award: award });
      var o = ovr(state);
      var row = C.records.seasonRow(s.no, pl, o, line);
      state.records = C.records.appendSeason(state.records, row, T);
      var grown = C.growth.seasonEnd(rng, pl, T, perfOf(pl.role, line));
      var after = grown.player;
      var g = C.skills.grantRandom(rng, catalog, after, T, { ovr: C.create.overall(after, T), award: !!award });
      state.player = g.player;
      state.player.name = pl.name;
      state.notice = g.granted ? { skill: g.granted, season: s.no } : null;
      state.status = Object.assign({}, state.status, { injury: null, suspend: 0 });
      state.seasonNo = s.no + 1;
      newSeason(state, rng);
      keep(state, rng);
      return { row: row, applied: grown.applied, granted: g.granted };
    }

    function standings(state) {
      return C.league.standings(teamIds, state.season.results.map(function (r) {
        return { home: teamIds[r[0]], away: teamIds[r[1]], hs: r[2], as: r[3] };
      }));
    }

    function save(state) { return C.save.serialize(state, T); }

    // 저장 문자열 → state. 모양·범위가 어긋나면 null(새로 시작).
    function load(str) {
      var r = C.save.parse(str, T);
      if (!r.ok) return null;
      try { return restore(r.value); } catch (e) { return null; }
    }

    function restore(v) {
      var p = v.player;
      if (!p || (p.role !== 'B' && p.role !== 'P') || teamIds.indexOf(p.teamId) < 0) return null;
      var keys = p.role === 'B' ? ['contact', 'power', 'speed'] : ['control', 'stuff', 'velo'];
      var stats = {};
      keys.forEach(function (k) { stats[k] = int(p.stats && p.stats[k], 1, 200, null); });
      if (keys.some(function (k) { return stats[k] == null; })) return null;
      var types = C.create.typeIds(p.role, T);
      var player = {
        v: 1, role: p.role, age: int(p.age, 15, 60, T.start.age), stats: stats,
        recommendedType: types.indexOf(p.recommendedType) >= 0 ? p.recommendedType : types[0],
        type: types.indexOf(p.type) >= 0 ? p.type : types[0], typeFixed: p.typeFixed === true,
        teamId: p.teamId, name: cleanName(p.name) || '신인',
        skills: Array.isArray(p.skills) ? p.skills.filter(function (id) { return catalog.some(function (c) { return c.id === id; }); }).slice(0, 10) : []
      };
      var st = C.events.initialStatus(T), vs = v.status || {};
      C.events.STATUS_KEYS.forEach(function (k) { st[k] = int(vs[k], T.events.status.min, T.events.status.max, st[k]); });
      st.chanceMod = int(vs.chanceMod, T.events.chanceMod.min, T.events.chanceMod.max, 0);
      st.suspend = int(vs.suspend, 0, 200, 0);
      st.injury = vs.injury && typeof vs.injury === 'object' ? { games: int(vs.injury.games, 0, 200, 0), drop: int(vs.injury.drop, 0, 50, 0) } : null;
      var rs = v.rng && typeof v.rng.s === 'number' && Number.isFinite(v.rng.s) ? { s: v.rng.s >>> 0 } : null;
      if (!rs) return null;
      var cols = C.records.columns(p.role).concat(['role', 'award']);
      var records = (Array.isArray(v.records) ? v.records : []).slice(-T.records.maxSeasons).map(function (r) {
        var o = {};
        cols.forEach(function (k) {
          if (!has(r, k)) return;
          var x = r[k];
          if (k === 'award') { if (typeof x === 'string') o.award = x.slice(0, 40); }
          else if (k === 'role') o.role = player.role;
          else o[k] = typeof x === 'number' && Number.isFinite(x) ? x : null;
        });
        return o;
      });
      var state = { v: 1, rng: rs, player: player, status: st, records: records, seasonNo: int(v.seasonNo, 1, 999, 1), season: null, notice: null };
      if (v.notice && typeof v.notice.skill === 'string' && catalog.some(function (c) { return c.id === v.notice.skill; })) {
        state.notice = { skill: v.notice.skill, season: int(v.notice.season, 1, 999, 1) };
      }
      state.season = restoreSeason(v.season, state);
      return state;
    }

    // 시즌 중간 상태 복원. 의심스러우면 그 시즌을 처음부터 다시 한다.
    function restoreSeason(s, state) {
      var fresh = function () { var rng = rngOf(state); var x = newSeason(state, rng); keep(state, rng); return x; };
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
      var pPhase = s.pending && C.events.PHASES.indexOf(s.pending.phase) >= 0 ? s.pending.phase : null;
      var pend = pPhase && typeof s.pending.id === 'string' && eventById(s.pending.id) && (pPhase === 'regular') === (phase === 'regular') ? { id: s.pending.id, phase: pPhase } : null;
      var out = {
        no: state.seasonNo, seed: s.seed, day: day, phase: ended ? 'end' : 'regular',
        results: results.map(function (r) { return [r[0], r[1], r[2], r[3]]; }),
        evPos: evPos, evIdx: int(s.evIdx, 0, evPos.length, 0), pending: pend,
        teamGames: int(s.teamGames, 0, GAMES, 0), starts: int(s.starts, 0, GAMES, 0),
        ps: null, psLog: [], psStage: null, psEv: [], psEvIdx: 0, psMyGames: 0,
        champ: ended && teamIds.indexOf(s.champ) >= 0 ? s.champ : null, eng: null
      };
      state.season = out;
      if (phase === 'post') {
        // 정규시즌 순위로 대진을 다시 만들고 저장된 점수만 차례로 넣는다
        out.phase = 'post'; out.ps = buildPs(state);
        var log = Array.isArray(s.psLog) ? s.psLog.slice(0, 40) : [];
        for (var i = 0; i < log.length && C.league.postseasonNext(out.ps); i++) {
          var r = log[i];
          if (!Array.isArray(r) || int(r[0], 0, 99, -1) < 0 || int(r[1], 0, 99, -1) < 0) break;
          recordPs(out, { hs: r[0], as: r[1] });
        }
        out.psStage = C.league.PS_STAGES.indexOf(s.psStage) >= 0 ? s.psStage : null;
        out.psEv = (Array.isArray(s.psEv) ? s.psEv : []).filter(function (x) { return typeof x === 'number' && x >= 0 && x < 1; }).slice(0, 7);
        out.psEvIdx = int(s.psEvIdx, 0, out.psEv.length, 0);
        out.psMyGames = int(s.psMyGames, 0, 40, 0);
        if (!C.league.postseasonNext(out.ps)) { out.champ = out.ps.champ; out.phase = 'end'; out.pending = null; }
      }
      A.newSeason();
      A.restoreSeason(s.eng);
      out.eng = A.seasonState();
      return out;
    }

    return {
      newCareer: newCareer, chooseType: chooseType, step: step, resolvePending: resolvePending,
      finishSeason: finishSeason, standings: standings, save: save, load: load, restore: restore,
      eventById: eventById, ovr: ovr, cleanName: cleanName, schedule: schedule
    };
  }

  return { create: create, NAME_MAX: NAME_MAX };
});

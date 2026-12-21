/* 선수 키우기 core — 은퇴·커리어 저장·역대 선수·명예의 전당·영구 결번 (DOM·실명 참조 없음)
   기준값은 tuning.legacy 한곳(추정). 저장된 역대 선수 목록은 믿지 않고 항목마다 골라 범위를 확인한다.
   retireCheck(player, records, tuning) → { can, forced }
   summary(state, tuning, teamIds) → 커리어 요약(역대 선수 한 명)
   restoreList(raw, tuning, teamIds) → 검증한 목록 / retiredMap(list, teamIds) → { 팀: [번호] } */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.legacy = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  function M(name) {
    if (typeof module === 'object' && module.exports) return require('./' + name + '.js');
    return root.CareerCore[name];
  }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function num(v) { return typeof v === 'number' && Number.isFinite(v) ? v : 0; }
  function int(v, lo, hi, d) { return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d; }
  function fnum(v, lo, hi, d) { return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; }

  // 통산 기록에서 남길 항목(목록 크기를 줄인다)
  var KEEP = {
    bat: ['g', 'pa', 'ab', 'h', 'd2', 'd3', 'hr', 'rbi', 'r', 'sb', 'bb', 'so', 'avg', 'obp', 'slg', 'ops', 'babip', 'wrcPlus', 'war'],
    pit: ['g', 'gs', 'w', 'l', 'sv', 'hld', 'outs', 'ip', 'h', 'hr', 'bb', 'hbp', 'so', 'era', 'whip', 'k9', 'kbb', 'fip', 'eraPlus', 'war']
  };
  function pick(block) {
    var out = {};
    KEEP[block.__side].forEach(function (k) { if (typeof block[k] === 'number' && Number.isFinite(block[k])) out[k] = block[k]; });
    return out;
  }
  function keepBlock(side, b) { var x = Object.assign({}, b || {}); x.__side = side; return pick(x); }

  // 은퇴: minAge부터 직접 고를 수 있고, earlyAge 이후 오버롤이 earlyOvr 아래면 일찍 은퇴 가능.
  // forcedAge가 되거나 forcedOvrAge 이후 오버롤이 forcedOvr 아래면 더 뛸 수 없다.
  function retireCheck(player, records, tuning) {
    var R = tuning.legacy.retire, age = num(player.age), o = M('create').overall(player, tuning);
    var pro = (records || []).length;
    // age는 다음 시즌 시작 나이. 마지막 허용 시즌이 끝나 한 살 오른 뒤 강제 은퇴한다.
    var lastAge = R.superProspectLastAge;
    var forcedAge = player.superProspect === true && Number.isInteger(lastAge) ? lastAge + 1 : R.forcedAge;
    var forced = age >= forcedAge || (age >= R.forcedOvrAge && o < R.forcedOvr);
    var can = pro >= 1 && (forced || age >= R.minAge || (age >= R.earlyAge && o < R.earlyOvr));
    return { can: can, forced: pro >= 1 && forced, age: age, ovr: o };
  }

  // 국내 시즌을 뛴 팀(시즌 중 이적 포함). 해외 시즌(league)은 팀 없음.
  function teamsOf(records) {
    var seen = [];
    (records || []).forEach(function (r) {
      if (r.league) return;
      var parts = (r.parts || []).map(function (p) { return p.team; }).filter(Boolean);
      (parts.length ? parts : [r.team]).forEach(function (t) { if (t && seen.indexOf(t) < 0) seen.push(t); });
    });
    return seen;
  }

  function milestones(reg, L) {
    var out = [], ms = L.hof.milestones;
    Object.keys(ms.bat).forEach(function (k) { if (num(reg.bat[k]) >= ms.bat[k]) out.push({ side: 'bat', key: k, v: reg.bat[k], need: ms.bat[k] }); });
    Object.keys(ms.pit).forEach(function (k) { if (num(reg.pit[k]) >= ms.pit[k]) out.push({ side: 'pit', key: k, v: reg.pit[k], need: ms.pit[k] }); });
    return out;
  }

  // 커리어 요약. 명예의 전당: 통산 WAR 기준 또는 대기록 하나 이상 + 프로 시즌 수.
  // 영구 결번: 원클럽맨(국내에서 한 팀만, 해외 갔다가 같은 팀 복귀는 인정) + 명예의 전당 + 압도적 성적 + 그 팀 우승 1회 이상.
  // 은퇴 시점 주식 포트폴리오 스냅샷(사용자 요청 2026-12-18). 종목 자료를 못 읽으면 null.
  // 평가액 큰 순 20종목까지. { k(보유 종목 수), rows: [{ id, n(이름), q(수량), v(평가액 원), c(매입액 원) }], v(평가 합계), c(매입 합계), r(실현 손익) }
  function stockSnap(state) {
    try {
      var S = M('stocks');
      if (!S || typeof S.ready !== 'function' || !S.ready() || typeof S.summary !== 'function') return null;
      var sm = S.summary(state);
      return {
        k: sm.rows.length,
        rows: sm.rows.slice().sort(function (a, b) { return b.value - a.value; }).slice(0, 20).map(function (r) { return { id: r.id, n: r.name, q: r.q, v: Math.round(r.value), c: Math.round(r.cost) }; }),
        v: Math.round(sm.value), c: Math.round(sm.cost), r: Math.round(num(sm.realized))
      };
    } catch (e) { return null; }
  }
  function summary(state, tuning, teamIds) {
    var R = M('records'), L = tuning.legacy, pl = state.player, recs = state.records || [], P=M('perks');
    var reg = R.totals(recs), post = R.totals(recs, 'post');
    var war = Math.round((num(reg.bat.war) + num(reg.pit.war)) * 100) / 100;
    var teams = teamsOf(recs), dom = recs.filter(function (r) { return !r.league; });
    var champs = recs.filter(function (r) { return r.champ; }).length;
    var leagues = [];
    recs.forEach(function (r) { if (r.league && leagues.indexOf(r.league) < 0) leagues.push(r.league); });
    var count = {};
    dom.forEach(function (r) { if (r.team) count[r.team] = (count[r.team] || 0) + 1; });
    var main = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; })[0] || pl.teamId || null;
    var ms = milestones(reg, L);
    var side = pl.role === 'P' ? 'pit' : pl.role === 'TW' ? 'tw' : 'bat';
    var hof = recs.length >= L.hof.minSeasons && (war >= L.hof.war[side] || ms.length > 0);
    var oneClub = teams.length === 1 && dom.length >= L.retireNo.minTeamSeasons;
    var big = war >= L.retireNo.war[side] || ms.some(function (m) { return m.v >= m.need * L.retireNo.milestoneMul; });
    var teamChamps = recs.filter(function (r) { return r.champ && r.team === teams[0]; }).length;
    var retiredNo = hof && oneClub && big && teamChamps >= L.retireNo.champs && pl.number != null && teamIds.indexOf(teams[0]) >= 0
      ? { team: teams[0], number: pl.number } : null;
    return {
      cid: state.cid || null, name: pl.name, role: pl.role, prole: pl.prole || null, position: pl.position || null, number: pl.number,
      look: pl.look, team: main, teams: teams, leagues: leagues, seasons: recs.length, lastAge: pl.age,
      peakOvr: recs.reduce(function (m, r) { return Math.max(m, num(r.ovr)); }, 0),
      champs: champs, war: war, oneClub: oneClub, hof: hof, retiredNo: retiredNo,
      perks: P ? P.clean(state.perks) : {owned:[]},
      stocks: stockSnap(state),
      champList: recs.filter(function (r) { return r.champ; }).slice(-60).map(function (r) { return { season: r.season, league: r.league || null, team: r.team || null }; }),
      milestones: ms.map(function (m) { return m.side + ':' + m.key; }),
      reg: { bat: keepBlock('bat', reg.bat), pit: keepBlock('pit', reg.pit) },
      post: { bat: keepBlock('bat', post.bat), pit: keepBlock('pit', post.pit) }
    };
  }

  // ---- 저장된 목록 검증 ----
  var NAME_RE = /^[\p{L}\p{N} ]{1,12}$/u;
  var CID_RE = /^[a-z0-9-]{1,32}$/;
  function cleanBlock(side, b) {
    var out = {};
    if (!b || typeof b !== 'object') return out;
    KEEP[side].forEach(function (k) { if (has(b, k) && typeof b[k] === 'number' && Number.isFinite(b[k])) out[k] = fnum(b[k], -1e6, 1e6, 0); });
    return out;
  }
  // 우승 시즌 목록 { season, league(us·jp·없음=국내), team(구단 id 모양만 확인, 해외 구단 포함) }. 없으면 빈 목록(예전 저장)
  var TEAM_RE = /^[A-Za-z0-9_-]{1,40}$/;
  function cleanChamps(list) {
    return (Array.isArray(list) ? list : []).slice(0, 60).map(function (c) {
      if (!c || typeof c !== 'object') return null;
      var season = int(c.season, 1, 999, null);
      if (season == null) return null;
      return { season: season, league: c.league === 'us' || c.league === 'jp' ? c.league : null, team: typeof c.team === 'string' && TEAM_RE.test(c.team) ? c.team : null };
    }).filter(Boolean);
  }
  // 저장된 주식 스냅샷 검증. 없거나 모양이 어긋나면 null(예전 기록 = '기록 없음')
  var SID_RE = /^[A-Za-z0-9_-]{1,16}$/, SNAME_RE = /^[\p{L}\p{N} ]{1,24}$/u;
  function cleanStocks(o) {
    if (!o || typeof o !== 'object' || !Array.isArray(o.rows)) return null;
    var seen = {}, rows = o.rows.slice(0, 20).map(function (r) {
      if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !SID_RE.test(r.id) || seen[r.id]) return null;
      var q = int(r.q, 0, 1e7, 0); if (!q) return null;
      seen[r.id] = true;
      return { id: r.id, n: typeof r.n === 'string' && SNAME_RE.test(r.n) ? r.n : r.id, q: q, v: fnum(r.v, 0, 1e15, 0), c: fnum(r.c, 0, 1e15, 0) };
    }).filter(Boolean);
    return { k: Math.max(rows.length, int(o.k, 0, 1000, 0)), rows: rows, v: fnum(o.v, 0, 1e16, 0), c: fnum(o.c, 0, 1e16, 0), r: fnum(o.r, -1e16, 1e16, 0) };
  }
  function restoreOne(x, tuning, teamIds) {
    var C = M('create');
    if (!x || typeof x !== 'object' || ['B', 'P', 'TW'].indexOf(x.role) < 0) return null;
    if (typeof x.name !== 'string' || !NAME_RE.test(x.name)) return null;
    var teams = Array.isArray(x.teams) ? x.teams.filter(function (t, i, a) { return teamIds.indexOf(t) >= 0 && a.indexOf(t) === i; }).slice(0, 12) : [];
    var number = C.cleanNumber(x.number, tuning);
    var hof = x.hof === true;
    var rn = x.retiredNo && typeof x.retiredNo === 'object' && hof && teamIds.indexOf(x.retiredNo.team) >= 0 && C.cleanNumber(x.retiredNo.number, tuning) != null
      ? { team: x.retiredNo.team, number: C.cleanNumber(x.retiredNo.number, tuning) } : null;
    var roles = (tuning.pitchRoles || []).map(function (r) { return r.id; }), pos = (tuning.positions || []).map(function (r) { return r.id; });
    return {
      cid: typeof x.cid === 'string' && CID_RE.test(x.cid) ? x.cid : null,
      name: x.name, role: x.role, prole: roles.indexOf(x.prole) >= 0 ? x.prole : null, position: pos.indexOf(x.position) >= 0 ? x.position : null,
      number: number, look: C.cleanLook(x.look, tuning, null), team: teamIds.indexOf(x.team) >= 0 ? x.team : null, teams: teams,
      leagues: Array.isArray(x.leagues) ? x.leagues.filter(function (l, i, a) { return (l === 'us' || l === 'jp') && a.indexOf(l) === i; }) : [],
      seasons: int(x.seasons, 0, 60, 0), lastAge: int(x.lastAge, 14, 60, 0), peakOvr: int(x.peakOvr, 0, 999, 0),
      champs: int(x.champs, 0, 60, 0), war: fnum(x.war, -100, 500, 0), oneClub: x.oneClub === true, hof: hof, retiredNo: rn,
      perks: M('perks') ? M('perks').clean(x.perks) : {owned:[]},
      stocks: cleanStocks(x.stocks),
      champList: cleanChamps(x.champList),
      milestones: Array.isArray(x.milestones) ? x.milestones.filter(function (m) { return typeof m === 'string' && /^(bat|pit):[a-z0-9]{1,8}$/.test(m); }).slice(0, 10) : [],
      reg: { bat: cleanBlock('bat', x.reg && x.reg.bat), pit: cleanBlock('pit', x.reg && x.reg.pit) },
      post: { bat: cleanBlock('bat', x.post && x.post.bat), pit: cleanBlock('pit', x.post && x.post.pit) }
    };
  }
  function restoreList(raw, tuning, teamIds) {
    var list = raw && Array.isArray(raw.list) ? raw.list : [];
    return list.slice(-tuning.legacy.maxLegends).map(function (x) { return restoreOne(x, tuning, teamIds); }).filter(Boolean);
  }
  // 문자열(저장소 값) → 목록. 모양이 어긋나면 빈 목록.
  function parseList(str, tuning, teamIds) {
    if (!str) return [];
    var r = M('save').parse(str, tuning);
    return r.ok ? restoreList(r.value, tuning, teamIds) : [];
  }
  function serializeList(list, tuning) { return M('save').serialize({ v: 2, list: list.slice(-tuning.legacy.maxLegends) }, tuning); }
  // 같은 커리어(cid)는 한 번만. 새 목록을 돌려준다.
  function addLegend(list, entry, tuning) {
    var out = (list || []).filter(function (x) { return !entry.cid || x.cid !== entry.cid; });
    out.push(entry);
    return out.slice(-tuning.legacy.maxLegends);
  }
  function retiredMap(list, teamIds) {
    var out = {};
    (list || []).forEach(function (x) {
      if (!x.retiredNo || teamIds.indexOf(x.retiredNo.team) < 0) return;
      var a = out[x.retiredNo.team] || (out[x.retiredNo.team] = []);
      if (a.indexOf(x.retiredNo.number) < 0) a.push(x.retiredNo.number);
    });
    return out;
  }

  // 명예의 전당 메뉴(카드) 기준: 통산 WAR hall.war 이상 또는 최고 종합 hall.peakOvr 이상(사용자 요청 2026-12-18).
  // 저장된 war·peakOvr로 매번 계산하므로 예전 저장도 그대로 적용된다. 설정이 없으면 100·99.
  function inHall(x, tuning) {
    var H = (tuning && tuning.legacy && tuning.legacy.hall) || {};
    var w = typeof H.war === 'number' ? H.war : 100, o = typeof H.peakOvr === 'number' ? H.peakOvr : 99;
    return !!x && (num(x.war) >= w || num(x.peakOvr) >= o);
  }

  return {
    inHall: inHall, cleanStocks: cleanStocks, retireCheck: retireCheck, summary: summary, teamsOf: teamsOf, restoreList: restoreList, parseList: parseList,
    serializeList: serializeList, addLegend: addLegend, retiredMap: retiredMap, KEEP: KEEP
  };
});

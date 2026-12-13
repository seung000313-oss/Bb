'use strict';
// 선수 키우기 core 단위 검사: node --test tools/career-core.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const root = path.join(__dirname, '..', 'career');
const { createRng, fromState } = require(path.join(root, 'core', 'rng.js'));
const create = require(path.join(root, 'core', 'create.js'));
const growth = require(path.join(root, 'core', 'growth.js'));
const league = require(path.join(root, 'core', 'league.js'));
const events = require(path.join(root, 'core', 'events.js'));
const records = require(path.join(root, 'core', 'records.js'));
const skills = require(path.join(root, 'core', 'skills.js'));
const save = require(path.join(root, 'core', 'save.js'));
const tuning = require(path.join(root, 'data', 'tuning.json'));
const eventTable = require(path.join(root, 'data', 'events.json'));

const TEAMS = ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9'];

// 인계 문서 [구속 확률] 결과표(%)
const VELO_REF = {
  138: 3.61, 139: 5.10, 140: 6.75, 141: 8.40, 142: 9.82, 143: 10.79, 144: 11.13, 145: 10.53, 146: 8.91, 147: 6.75,
  148: 4.58, 149: 2.78, 150: 2.29, 151: 1.90, 152: 1.57, 153: 1.30, 154: 1.07, 155: 0.89, 156: 0.73, 157: 0.61, 158: 0.50
};

test('rng: 시드가 같으면 같은 수열, 상태 저장·복원', () => {
  const a = createRng('seed-1'), b = createRng('seed-1'), c = createRng('seed-2');
  const sa = Array.from({ length: 50 }, () => a.next());
  const sb = Array.from({ length: 50 }, () => b.next());
  const sc = Array.from({ length: 50 }, () => c.next());
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  const st = a.state(), x = a.int(1, 1000), y = fromState(st).int(1, 1000);
  assert.equal(x, y);
  for (let i = 0; i < 10000; i++) { const v = a.int(3, 7); assert.ok(v >= 3 && v <= 7 && Number.isInteger(v)); }
});

test('구속 확률표: 공식이 인계 문서 표와 일치(소수 둘째 자리)', () => {
  const tab = create.veloTable(tuning);
  assert.equal(tab.length, 21);
  const sum = tab.reduce((s, r) => s + r.p, 0);
  assert.ok(Math.abs(sum - 100) < 1e-9);
  for (const r of tab) assert.ok(Math.abs(r.p - VELO_REF[r.v]) < 0.006, `${r.v}: ${r.p.toFixed(3)} vs ${VELO_REF[r.v]}`);
  const mean = tab.reduce((s, r) => s + r.v * r.p / 100, 0);
  assert.ok(Math.abs(mean - 144.5) < 0.05, `평균 ${mean}`);
});

test('구속 10만 회 표본이 확률표와 ±0.3%p 이내', () => {
  const rng = createRng('velo-sample'), tab = create.veloTable(tuning), N = 100000, cnt = {};
  for (let i = 0; i < N; i++) { const v = create.rollVelo(rng, tuning, tab); cnt[v] = (cnt[v] || 0) + 1; }
  for (const v of Object.keys(cnt)) assert.ok(v >= 138 && v <= 158, `범위 밖 ${v}`);
  for (const r of tab) {
    const pct = (cnt[r.v] || 0) / N * 100;
    assert.ok(Math.abs(pct - VELO_REF[r.v]) <= 0.3, `${r.v}: 표본 ${pct.toFixed(2)}% vs 표 ${VELO_REF[r.v]}%`);
  }
});

test('타자 생성 1만 회: 합 150, 컨택+파워 ≤ 100, 각 20~99 위반 0', () => {
  const rng = createRng('batter');
  let bad = 0;
  for (let i = 0; i < 10000; i++) {
    const s = create.rollBatterStats(rng, tuning);
    const ok = s.contact + s.power + s.speed === 150 && s.contact + s.power <= 100 &&
      [s.contact, s.power, s.speed].every((x) => Number.isInteger(x) && x >= 20 && x <= 99);
    if (!ok) bad++;
  }
  assert.equal(bad, 0);
});

test('투수 생성 1만 회: 제구+구위 100, 각 20~80, 구속 138~158 정수', () => {
  const rng = createRng('pitcher');
  let bad = 0;
  for (let i = 0; i < 10000; i++) {
    const s = create.rollPitcherStats(rng, tuning);
    const ok = s.control + s.stuff === 100 && s.control >= 20 && s.control <= 80 && s.stuff >= 20 && s.stuff <= 80 &&
      Number.isInteger(s.velo) && s.velo >= 138 && s.velo <= 158;
    if (!ok) bad++;
  }
  assert.equal(bad, 0);
});

test('추천 유형 판정과 성장 방향 한 번만 선택', () => {
  assert.equal(create.recommendType('P', { control: 50, stuff: 50, velo: 147 }, tuning), 'power');
  assert.equal(create.recommendType('P', { control: 40, stuff: 60, velo: 140 }, tuning), 'power');
  assert.equal(create.recommendType('P', { control: 55, stuff: 45, velo: 140 }, tuning), 'control');
  assert.equal(create.recommendType('P', { control: 52, stuff: 48, velo: 146 }, tuning), 'breaking');
  assert.equal(create.recommendType('B', { contact: 30, power: 40, speed: 80 }, tuning), 'speed');
  assert.equal(create.recommendType('B', { contact: 50, power: 50, speed: 50 }, tuning), 'contact');
  assert.equal(create.recommendType('B', { contact: 45, power: 55, speed: 50 }, tuning), 'slugger');

  const p = create.createPlayer(createRng('cp'), tuning, { role: 'B', teamIds: TEAMS });
  assert.equal(p.age, 19);
  assert.ok(TEAMS.includes(p.teamId));
  assert.equal(p.type, p.recommendedType);
  create.chooseType(p, 'speed', tuning);
  assert.equal(p.type, 'speed');
  assert.throws(() => create.chooseType(p, 'contact', tuning));
  assert.throws(() => create.chooseType(create.createPlayer(createRng('x'), tuning, { role: 'P', teamIds: TEAMS }), 'slugger', tuning));
  assert.equal(create.overall({ role: 'P', stats: { control: 60, stuff: 70 } }, tuning), 65);
  assert.equal(create.overall({ role: 'B', stats: { contact: 50, power: 50, speed: 50 } }, tuning), 60);
});

test('성장: 나이 곡선 방향, 상한(능력치 99·구속 165), 시드 동일', () => {
  assert.ok(growth.ageBase(20, tuning) > 0);
  assert.equal(growth.ageBase(30, tuning), 0);
  assert.ok(growth.ageBase(35, tuning) < 0);
  let young = 0, old = 0;
  const rng = createRng('growth');
  for (let i = 0; i < 2000; i++) {
    const pl = { role: 'B', type: 'contact', age: 22, stats: { contact: 50, power: 40, speed: 60 } };
    const r = growth.seasonEnd(rng, pl, tuning, 0.5);
    young += r.player.stats.contact - 50;
    assert.equal(r.player.age, 23);
    const po = { role: 'P', type: 'power', age: 36, stats: { control: 50, stuff: 50, velo: 150 } };
    old += growth.seasonEnd(rng, po, tuning, 0.5).player.stats.velo - 150;
  }
  assert.ok(young > 0, '젊은 컨택형은 평균적으로 컨택이 오른다');
  assert.ok(old < 0, '노장은 평균적으로 구속이 내려간다');
  const top = { role: 'P', type: 'power', age: 20, stats: { control: 99, stuff: 99, velo: 165 } };
  for (let i = 0; i < 200; i++) {
    const r = growth.seasonEnd(rng, top, tuning, 1);
    assert.ok(r.player.stats.velo <= 165 && r.player.stats.stuff <= 99 && r.player.stats.control <= 99);
  }
  const s1 = growth.seasonEnd(createRng('same'), top, tuning, 0.7), s2 = growth.seasonEnd(createRng('same'), top, tuning, 0.7);
  assert.deepEqual(s1, s2);
});

test('순위표: 승률(무승부 제외)·경기차 계산', () => {
  const res = [];
  const add = (home, away, hs, as, n) => { for (let i = 0; i < n; i++) res.push({ home, away, hs, as }); };
  add('A', 'B', 3, 1, 6); // A 6승
  add('B', 'A', 2, 1, 2); // B 2승
  add('A', 'C', 2, 2, 2); // 무 2
  add('C', 'B', 5, 0, 3); // C 3승
  const st = league.standings(['A', 'B', 'C'], res);
  const A = st.find((r) => r.team === 'A'), B = st.find((r) => r.team === 'B'), C = st.find((r) => r.team === 'C');
  assert.deepEqual([A.w, A.d, A.l], [6, 2, 2]);
  assert.equal(A.pct, 6 / 8);
  assert.deepEqual([B.w, B.d, B.l], [2, 0, 9]);
  assert.equal(B.pct, 2 / 11);
  assert.deepEqual([C.w, C.d, C.l], [3, 2, 0]);
  assert.equal(C.pct, 1);
  assert.equal(st[0].team, 'C');
  assert.equal(C.gb, 0);
  assert.equal(A.gb, ((3 - 6) + (2 - 0)) / 2); // -0.5 (1위보다 승이 많아도 식 그대로)
  assert.equal(B.gb, ((3 - 2) + (9 - 0)) / 2);
  assert.equal(league.winPct(0, 0), 0);
  assert.equal(league.gamesBehind({ w: 80, l: 60 }, { w: 75, l: 65 }), 5);
});

test('일정: 10구단 144경기, 상대별 16경기·홈 8경기, 하루 한 경기', () => {
  const days = league.makeSchedule(createRng('sched'), TEAMS, 144);
  const games = {}, home = {}, vs = {};
  for (const day of days) {
    const seen = new Set();
    for (const g of day) {
      assert.ok(!seen.has(g.home) && !seen.has(g.away));
      seen.add(g.home); seen.add(g.away);
      games[g.home] = (games[g.home] || 0) + 1; games[g.away] = (games[g.away] || 0) + 1;
      home[g.home] = (home[g.home] || 0) + 1;
      const key = [g.home, g.away].sort().join('-');
      vs[key] = vs[key] || {}; vs[key][g.home] = (vs[key][g.home] || 0) + 1;
    }
  }
  for (const t of TEAMS) { assert.equal(games[t], 144); assert.equal(home[t], 72); }
  assert.equal(Object.keys(vs).length, 45);
  for (const k of Object.keys(vs)) assert.deepEqual(Object.values(vs[k]).sort(), [8, 8]);
  const again = league.makeSchedule(createRng('sched'), TEAMS, 144);
  assert.deepEqual(days, again);
});

test('가을야구: 와일드카드 규칙·시리즈 형식·우승팀', () => {
  // 4위가 첫 경기 이기면 바로 진출(1승 안고 시작)
  let ps = league.postseasonBuild(['s1', 's2', 's3', 's4', 's5']);
  let g = league.postseasonNext(ps);
  assert.deepEqual([g.k, g.n, g.home, g.away], ['WC', 1, 's4', 's5']);
  league.postseasonRecord(ps, { hs: 3, as: 1 });
  assert.equal(ps.series[0].done, true);
  assert.equal(ps.series[1].lo, 3);
  // 5위는 두 경기 모두 이겨야 한다. 무승부는 상위 시드 승
  ps = league.postseasonBuild(['s1', 's2', 's3', 's4', 's5']);
  league.postseasonRecord(ps, { hs: 1, as: 2 });
  assert.equal(ps.series[0].done, false);
  league.postseasonRecord(ps, { hs: 2, as: 2 });
  assert.equal(ps.series[0].done, true);
  assert.equal(ps.seeds[ps.series[0].winner], 's4');
  // 준PO 1·2·5차전은 상위 시드 홈
  g = league.postseasonNext(ps);
  assert.deepEqual([g.k, g.n, g.home], ['SPO', 1, 's3']);
  league.postseasonRecord(ps, { hs: 0, as: 1 });
  league.postseasonRecord(ps, { hs: 0, as: 1 });
  g = league.postseasonNext(ps);
  assert.deepEqual([g.n, g.home], [3, 's4']);
  league.postseasonRecord(ps, { hs: 5, as: 1 });
  assert.equal(ps.seeds[ps.series[1].winner], 's4');
  // 끝까지: 우승팀이 나오고 경기 수 상한을 지킨다
  const rng = createRng('ps');
  for (let i = 0; i < 300; i++) {
    const p = league.postseasonRun(league.postseasonBuild(['a', 'b', 'c', 'd', 'e']), () => ({ hs: rng.int(0, 6), as: rng.int(0, 6) }));
    assert.ok(['a', 'b', 'c', 'd', 'e'].includes(p.champ));
    const max = { WC: 2, SPO: 5, PO: 5, KS: 7 };
    for (const s of p.series) assert.ok(s.done && s.games.length <= max[s.k]);
  }
  assert.equal(league.postseasonBuild(['a', 'b']).series.length, 1);
  assert.throws(() => league.postseasonBuild(['a']));
});

test('빠른 시뮬: 득점 0 이상 정수, 강팀 승률이 더 높음, 시드 동일', () => {
  const rng = createRng('sim');
  let strongWins = 0, weakWins = 0;
  for (let i = 0; i < 4000; i++) {
    const r = league.quickSim(rng, { bat: 70, pit: 70 }, { bat: 55, pit: 55 }, tuning);
    assert.ok(Number.isInteger(r.hs) && Number.isInteger(r.as) && r.hs >= 0 && r.as >= 0);
    assert.ok(r.innings >= 9 && r.innings <= 12);
    if (r.hs > r.as) strongWins++; else if (r.as > r.hs) weakWins++;
  }
  assert.ok(strongWins > weakWins);
  assert.deepEqual(league.quickSim(createRng('q'), { bat: 60, pit: 60 }, { bat: 60, pit: 60 }, tuning),
    league.quickSim(createRng('q'), { bat: 60, pit: 60 }, { bat: 60, pit: 60 }, tuning));
  const c1 = league.startChance(80, 80, 0, tuning), c2 = league.startChance(50, 30, -10, tuning);
  assert.ok(c1 > c2 && c1 <= tuning.playing.max && c2 >= tuning.playing.min);
});

test('이벤트 횟수: 시즌 1000회 시뮬에서 정규 5~10, 가을 단계별 1~5 위반 0', () => {
  const rng = createRng('events');
  let bad = 0;
  const seen = new Set();
  for (let i = 0; i < 1000; i++) {
    const reg = events.planEvents(rng, tuning, 'regular');
    seen.add(reg.length);
    if (reg.length < 5 || reg.length > 10 || reg.some((x) => x < 0 || x >= 1)) bad++;
    for (const k of league.PS_STAGES) {
      const n = events.planEvents(rng, tuning, k).length;
      if (n < 1 || n > 5) bad++;
    }
  }
  assert.equal(bad, 0);
  assert.deepEqual([...seen].sort((a, b) => a - b), [5, 6, 7, 8, 9, 10]);
});

test('이벤트 표 검사·조건·효과(상태값 0~100 고정)', () => {
  assert.deepEqual(events.validateTable(eventTable), []);
  assert.ok(events.validateTable({ events: [{ id: 'x', kind: 'fixed', phases: ['regular'], effects: { gold: 5 } }] }).length > 0);
  const rng = createRng('ev');
  let st = events.initialStatus(tuning);
  assert.deepEqual([st.fame, st.clubTrust, st.managerTrust, st.opinion], [10, 50, 50, 50]);
  const hr = eventTable.events.find((e) => e.id === 'pinch_hit_9th');
  const r1 = events.resolveEvent(rng, hr, st, tuning, 'hr');
  assert.ok(r1.status.fame > st.fame && r1.status.clubTrust > st.clubTrust && r1.status.managerTrust > st.managerTrust);
  const r2 = events.resolveEvent(rng, hr, st, tuning, 'gidp');
  assert.ok(r2.status.opinion < st.opinion && r2.status.managerTrust < st.managerTrust && r2.status.chanceMod < 0);
  assert.equal(events.resolveEvent(rng, hr, st, tuning, 'nonsense').outcome, 'out');
  // 상한·하한
  let s = st;
  for (let i = 0; i < 30; i++) s = events.resolveEvent(rng, hr, s, tuning, 'hr').status;
  assert.equal(s.fame, 100);
  for (let i = 0; i < 30; i++) s = events.resolveEvent(rng, hr, s, tuning, 'gidp').status;
  assert.equal(s.managerTrust, 0);
  assert.equal(s.chanceMod, tuning.events.chanceMod.min);
  // 확정 이벤트: 부상 → 결장, 경기 지나면 회복
  const inj = eventTable.events.find((e) => e.id === 'injury_minor');
  st = events.resolveEvent(rng, inj, events.initialStatus(tuning), tuning).status;
  assert.ok(events.unavailable(st));
  assert.ok(st.injury.games >= 3 && st.injury.games <= 8);
  for (let i = 0; i < 8; i++) st = events.tickGame(st);
  assert.equal(events.unavailable(st), false);
  // 조건: 역할·단계
  const ctxB = { phase: 'regular', role: 'B', age: 20, status: events.initialStatus(tuning) };
  const ctxP = { phase: 'KS', role: 'P', age: 20, status: events.initialStatus(tuning) };
  for (let i = 0; i < 200; i++) {
    const a = events.pickEvent(rng, eventTable, ctxB), b = events.pickEvent(rng, eventTable, ctxP);
    assert.ok(!a.when || !a.when.role || a.when.role === 'B');
    assert.ok(b.phases.includes('KS') && (!b.when || !b.when.role || b.when.role === 'P'));
  }
});

test('기록실: 시즌 한 줄(맨 앞 나이·종합·능력치)과 누적', () => {
  const bat = { role: 'B', age: 21, stats: { contact: 55, power: 45, speed: 60 } };
  const row = records.seasonRow(2027, bat, 62, { g: 120, pa: 450, ab: 400, h: 120, d2: 20, d3: 2, hr: 10, rbi: 55, sb: 15, bb: 40, hbp: 5, sf: 5, wrcPlus: 112, war: 2.4 });
  assert.deepEqual(records.columns('B').slice(0, 6), ['season', 'age', 'ovr', 'contact', 'power', 'speed']);
  assert.equal(row.age, 21); assert.equal(row.ovr, 62); assert.equal(row.contact, 55);
  assert.equal(row.avg, 0.3);
  assert.equal(row.ops, Math.round(((120 + 40 + 5) / 450 + (120 + 20 + 4 + 30) / 400) * 1000) / 1000);
  assert.equal(row.wrcPlus, 112);
  const pit = { role: 'P', age: 22, stats: { control: 60, stuff: 55, velo: 148 } };
  const prow = records.seasonRow(2027, pit, 58, { g: 30, outs: 452, w: 10, l: 8, er: 60, so: 140, bb: 50, h: 150 });
  assert.equal(prow.ip, 150.2);
  assert.equal(prow.era, Math.round(60 * 9 / (452 / 3) * 100) / 100);
  assert.equal(prow.eraPlus, null);
  let rec = [];
  for (let y = 2027; y < 2027 + 45; y++) rec = records.appendSeason(rec, Object.assign({}, row, { season: y }), tuning);
  assert.equal(rec.length, tuning.records.maxSeasons);
  rec = records.appendSeason(rec, Object.assign({}, row, { season: 2071, age: 99 }), tuning);
  assert.equal(rec.filter((r) => r.season === 2071).length, 1);
});

test('고유 기술: 잘 성장했을 때 맞는 기술 1개 랜덤 획득, 이름은 [선수명] 고유 기술', () => {
  const catalog = [
    { id: 'u1', unique: true, fit: { role: 'B' } },
    { id: 'u2', unique: true, fit: { role: 'B', types: ['speed'] } },
    { id: 'u3', unique: true, fit: { role: 'B', min: { power: 70 } } },
    { id: 'p1', unique: true, fit: { role: 'P' } }
  ];
  const pl = { role: 'B', type: 'speed', stats: { contact: 50, power: 40, speed: 80 }, skills: [] };
  assert.equal(skills.displayName('김하늘'), '김하늘 고유 기술');
  assert.equal(skills.displayName('  김  하늘 '), '김 하늘 고유 기술');
  assert.equal(skills.displayName(''), '선수 고유 기술');
  assert.equal(skills.displayName({ toString: () => 'x' }), '선수 고유 기술');
  assert.equal(skills.canGrant(75, false, tuning), true);
  assert.equal(skills.canGrant(74, false, tuning), false);
  assert.equal(skills.canGrant(60, true, tuning), true);
  assert.deepEqual(skills.eligibleSkills(catalog, pl, tuning).map((s) => s.id).sort(), ['u1', 'u2']);
  // 기준 미달이면 얻지 않는다
  const none = skills.grantRandom(createRng('sk'), catalog, pl, tuning, { ovr: 70, award: false });
  assert.equal(none.granted, null); assert.equal(none.player, pl);
  // 기준을 넘으면 맞는 기술 중 하나, 같은 시드면 같은 기술, 여러 시드면 둘 다 나온다
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const r = skills.grantRandom(createRng('sk' + i), catalog, pl, tuning, { ovr: 80 });
    assert.ok(['u1', 'u2'].includes(r.granted)); assert.deepEqual(r.player.skills, [r.granted]); seen.add(r.granted);
    assert.deepEqual(pl.skills, []);
  }
  assert.equal(seen.size, 2);
  assert.equal(skills.grantRandom(createRng('a'), catalog, pl, tuning, { ovr: 80 }).granted, skills.grantRandom(createRng('a'), catalog, pl, tuning, { ovr: 80 }).granted);
  // 이미 하나 있으면 더 얻지 않는다
  const has = Object.assign({}, pl, { skills: ['u1'] });
  assert.equal(skills.grantRandom(createRng('b'), catalog, has, tuning, { ovr: 99, award: true }).granted, null);
  // 유형·능력치까지 맞는 기술이 없으면 역할만 맞는 기술로 넓힌다
  const slug = { role: 'B', type: 'contact', stats: { contact: 50, power: 40, speed: 50 }, skills: [] };
  assert.deepEqual(skills.eligibleSkills([catalog[1], catalog[2], catalog[3]], slug, tuning).map((s) => s.id).sort(), ['u2', 'u3']);
  const strict = Object.assign({}, tuning, { skills: Object.assign({}, tuning.skills, { fallbackRoleOnly: false }) });
  assert.deepEqual(skills.eligibleSkills([catalog[1], catalog[2], catalog[3]], slug, strict), []);
  // 확률이 0이면 얻지 않는다
  const zero = Object.assign({}, tuning, { skills: Object.assign({}, tuning.skills, { grantChance: 0 }) });
  assert.equal(skills.grantRandom(createRng('c'), catalog, pl, zero, { ovr: 99 }).granted, null);
});

test('저장값 검증: __proto__ 거부, 크기 상한, 프로토타입 없는 객체', () => {
  const good = save.serialize({ v: 1, player: { role: 'B', stats: { contact: 50 } }, records: [] }, tuning);
  const r = save.parse(good, tuning);
  assert.equal(r.ok, true);
  assert.equal(Object.getPrototypeOf(r.value), null);
  assert.equal(Object.getPrototypeOf(r.value.player.stats), null);
  assert.equal(save.parse('{"v":1,"__proto__":{"polluted":1}}', tuning).ok, false);
  assert.equal(save.parse('{"v":1,"a":{"constructor":{"prototype":{"x":1}}}}', tuning).ok, false);
  assert.equal({}.polluted, undefined);
  assert.equal(save.parse('{"v":2}', tuning).ok, false);
  assert.equal(save.parse('[1,2]', tuning).ok, false);
  assert.equal(save.parse('not json', tuning).ok, false);
  assert.equal(save.parse(JSON.stringify({ v: 1, s: 'x'.repeat(tuning.save.maxString + 1) }), tuning).ok, false);
  assert.equal(save.parse(JSON.stringify({ v: 1, a: new Array(tuning.save.maxArray + 1).fill(0) }), tuning).ok, false);
  let deep = { v: 1 }, cur = deep;
  for (let i = 0; i < tuning.save.maxDepth + 2; i++) { cur.n = {}; cur = cur.n; }
  assert.equal(save.parse(JSON.stringify(deep), tuning).ok, false);
  assert.equal(save.parse('{"v":1,"big":"' + 'y'.repeat(tuning.save.maxBytes) + '"}', tuning).ok, false);
});

test('통합: 같은 시드면 선수 생성→시즌→가을야구→기록 한 줄까지 결과 동일', () => {
  function runCareer(seed) {
    const base = createRng(seed);
    const rCreate = base.fork('create'), rLeague = base.fork('league'), rEv = base.fork('events'), rGrow = base.fork('growth');
    let pl = create.createPlayer(rCreate, tuning, { role: 'P', teamIds: TEAMS });
    create.chooseType(pl, pl.recommendedType, tuning);
    const str = Object.fromEntries(TEAMS.map((t, i) => [t, { bat: 55 + i, pit: 55 + i }]));
    const days = league.makeSchedule(rLeague, TEAMS, 144), results = [];
    for (const day of days) for (const g of day) results.push(Object.assign({ home: g.home, away: g.away }, league.quickSim(rLeague, str[g.home], str[g.away], tuning)));
    const table = league.standings(TEAMS, results);
    const ps = league.postseasonRun(league.postseasonBuild(table.slice(0, 5).map((r) => r.team)),
      (h, a) => league.quickSim(rLeague, str[h], str[a], tuning));
    let status = events.initialStatus(tuning);
    const plan = events.planEvents(rEv, tuning, 'regular');
    for (let i = 0; i < plan.length; i++) {
      const ev = events.pickEvent(rEv, eventTable, { phase: 'regular', role: pl.role, age: pl.age, status });
      if (ev) status = events.resolveEvent(rEv, ev, status, tuning, ev.kind === 'play' ? ev.defaultOutcome : undefined).status;
    }
    const row = records.seasonRow(2027, pl, create.overall(pl, tuning), { g: 30, outs: 300 });
    pl = growth.seasonEnd(rGrow, pl, tuning, 0.6).player;
    return { pl, table, champ: ps.champ, status, rec: records.appendSeason([], row, tuning) };
  }
  const a = runCareer('career-42'), b = runCareer('career-42'), c = runCareer('career-43');
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(a.rec.length, 1);
  assert.equal(a.table.reduce((s, r) => s + r.g, 0), 144 * 10);
});

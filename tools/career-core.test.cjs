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
const salary = require(path.join(root, 'core', 'salary.js'));
const save = require(path.join(root, 'core', 'save.js'));
const legacy = require(path.join(root, 'core', 'legacy.js'));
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
  // 종합: 투수 제구·구위·구속 점수, 타자 컨택·파워·주력 가중합(tuning.overall), 투타 겸업은 큰 쪽 + 작은 쪽 일부, 상한 없음(v10.7)
  assert.equal(create.overall({ role: 'P', stats: { control: 60, stuff: 70, velo: 145 } }, tuning), Math.round(0.45 * 60 + 0.45 * 70 + 0.1 * (20 + 15 * 79 / 30)));
  assert.equal(create.overall({ role: 'B', stats: { contact: 50, power: 50, speed: 50 } }, tuning), 50);
  assert.equal(create.overall({ role: 'TW', stats: { contact: 60, power: 60, speed: 60, control: 50, stuff: 50, velo: 130 } }, tuning), Math.round(60 + (45 + 2) * tuning.twoWay.ovrMinorShare));
  // v10.7: 오버롤 상한 없음. 99 넘는 능력치는 로그 곡선(statCap.soft)으로 줄여 더한다.
  const big = create.overall({ role: 'B', stats: { contact: 120, power: 120, speed: 120 } }, tuning, true);
  assert.ok(big > 99 && big < 120, '99 넘는 능력치는 줄여서 오버롤 99를 넘긴다');
  assert.equal(create.overall({ role: 'B', stats: { contact: 99, power: 99, speed: 99 } }, tuning), 99);
  const mr = create.matchRatings({ contact: 120, control: 99 }, { contact: 125, control: 99 }, tuning);
  assert.equal(mr.contact, create.ratingStat('contact', 120, tuning) + 5);
});

test('선수 만들기: 주력 시작 상한 70, 투타 겸업·포지션·희망 보직·구종 2~4개·외모·등번호', () => {
  const rng = createRng('make');
  const posIds = tuning.positions.map((x) => x.id), roleIds = tuning.pitchRoles.map((x) => x.id), pitchIds = tuning.pitches.list.map((x) => x.id);
  const counts = {};
  for (let i = 0; i < 3000; i++) {
    const b = create.createPlayer(rng, tuning, { role: 'B', position: 'CF' });
    assert.ok(b.stats.speed <= tuning.batter.speedStartMax);
    assert.equal(b.age, tuning.start.age);
    assert.equal(b.teamId, null);
    assert.equal(b.position, 'CF');
    assert.ok(b.positions.includes('CF'));
    const p = create.createPlayer(rng, tuning, { role: 'P', prole: 'CL' });
    assert.equal(p.prefRole, 'CL');
    assert.ok(p.pitches.length >= 2 && p.pitches.length <= 4, 'start pitches 2~4');
    assert.equal(p.pitches[0].id, 'ff');
    assert.equal(new Set(p.pitches.map((x) => x.id)).size, p.pitches.length);
    assert.ok(p.pitches.every((x) => pitchIds.includes(x.id)));
    counts[p.pitches.length] = (counts[p.pitches.length] || 0) + 1;
  }
  assert.deepEqual(Object.keys(counts).sort(), ['2', '3', '4']);
  const tw = create.createPlayer(rng, tuning, { role: 'TW', position: 'RF', prole: 'CL', number: 11, look: { skin: 2, hair: 1, hairColor: 3, beard: 4, eyes: 1 } });
  assert.ok('contact' in tw.stats && 'control' in tw.stats);
  assert.equal(tw.position, 'RF');
  assert.ok(tw.prole === 'SP' || tw.prole === 'OP', '투타 겸업은 선발 보직만');
  assert.equal(tw.number, 11);
  assert.deepEqual(tw.look, { skin: 2, hair: 1, hairColor: 3, beard: 4, eyes: 1 });
  assert.ok(posIds.includes(create.createPlayer(rng, tuning, { role: 'B', position: 'zz' }).position));
  assert.ok(roleIds.includes(create.createPlayer(rng, tuning, { role: 'P', prole: 'zz' }).prole));
  assert.equal(create.cleanNumber(100, tuning), null);
  assert.equal(create.cleanNumber(-1, tuning), null);
  assert.equal(create.cleanNumber(1.5, tuning), null);
  assert.equal(create.cleanNumber(0, tuning), 0);
  const look = create.cleanLook({ skin: 99, hair: -1, __proto__: { x: 1 } }, tuning, null);
  assert.ok(look.skin >= 0 && look.skin < tuning.look.skin.length && look.hair === 0);
  // 투타 겸업 성장 방향은 타격·투구 둘 다
  create.chooseType(tw, { B: 'slugger', P: 'power' }, tuning);
  assert.equal(tw.type, 'slugger'); assert.equal(tw.ptype, 'power');
  assert.throws(() => create.chooseType(tw, { B: 'contact', P: 'power' }, tuning));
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
    // v10.7: 제구·구위가 둘 다 99면 99를 넘겨 자랄 수 있다(statCap.lateSoft). 구속 상한 165는 그대로.
    assert.ok(r.player.stats.velo <= 165 && r.player.stats.stuff >= 90 && r.player.stats.control >= 90 && r.player.stats.stuff < 140);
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

test('미국 지구별 순위: 리그 순서·동중서 순, 지구마다 1위부터 다시·게임차는 지구 1위 기준', () => {
  const meta = { a1: { league: 'AL', div: 'W' }, a2: { league: 'AL', div: 'E' }, a3: { league: 'AL', div: 'E' }, n1: { league: 'NL', div: 'C' }, n2: { league: 'NL', div: 'C' } };
  const rows = [
    { team: 'n1', w: 90, l: 72, pct: 90 / 162, rank: 1, gb: 0 },
    { team: 'a3', w: 85, l: 77, pct: 85 / 162, rank: 2, gb: 5 },
    { team: 'a1', w: 80, l: 82, pct: 80 / 162, rank: 3, gb: 10 },
    { team: 'a2', w: 80, l: 82, pct: 80 / 162, rank: 3, gb: 10 },
    { team: 'n2', w: 70, l: 92, pct: 70 / 162, rank: 5, gb: 20 },
  ];
  const d = league.divisionStandings(rows, meta);
  assert.deepEqual(d.map((r) => r.team), ['a3', 'a2', 'a1', 'n1', 'n2']);
  assert.deepEqual(d.map((r) => r.rank), [1, 2, 1, 1, 2]);
  assert.deepEqual(d.map((r) => r.gb), [0, 5, 0, 0, 20]);
  assert.deepEqual(d.map((r) => r.div), ['E', 'E', 'W', 'C', 'C']);
  assert.equal(rows[2].rank, 3, '원래 순위표는 그대로');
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

test('이벤트 횟수: 시즌 1000회 시뮬에서 정규 4~8, 가을 단계별 1~5 위반 0', () => {
  const rng = createRng('events');
  let bad = 0;
  const seen = new Set();
  for (let i = 0; i < 1000; i++) {
    const reg = events.planEvents(rng, tuning, 'regular');
    seen.add(reg.length);
    if (reg.length < 4 || reg.length > 8 || reg.some((x) => x < 0 || x >= 1)) bad++;
    for (const k of league.PS_STAGES) {
      const n = events.planEvents(rng, tuning, k).length;
      if (n < 1 || n > 5) bad++;
    }
  }
  assert.equal(bad, 0);
  assert.deepEqual([...seen].sort((a, b) => a - b), [4, 5, 6, 7, 8]);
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

test('기록실: 시즌 한 줄(정규·가을 분리, 팀별 기록, BABIP·K/9·K/BB·FIP)과 통산', () => {
  const bat = { role: 'B', age: 21, position: 'SS', stats: { contact: 55, power: 45, speed: 60 } };
  const bline = { bat: { g: 120, pa: 450, ab: 400, h: 120, d2: 20, d3: 2, hr: 10, rbi: 55, sb: 15, bb: 40, hbp: 5, sf: 5, so: 80, wrcPlus: 112, war: 2.4 },
    post: { bat: { g: 3, pa: 12, ab: 10, h: 4, hr: 1, bb: 2, so: 2 } }, parts: [{ team: 't1', bat: { g: 120, pa: 450, ab: 400, h: 120 } }] };
  const row = records.seasonRow(2027, bat, 62, bline, { team: 't1', rank: 3, champ: true, award: '우승' });
  assert.deepEqual(Object.keys(row.stats), ['contact', 'power', 'speed']);
  assert.equal(row.age, 21); assert.equal(row.ovr, 62); assert.equal(row.team, 't1'); assert.equal(row.rank, 3); assert.equal(row.champ, true);
  assert.equal(row.bat.avg, 0.3);
  assert.equal(row.bat.ops, Math.round(((120 + 40 + 5) / 450 + (120 + 20 + 4 + 30) / 400) * 1000) / 1000);
  assert.equal(row.bat.babip, Math.round((120 - 10) / (400 - 80 - 10 + 5) * 1000) / 1000);
  assert.equal(row.bat.wrcPlus, 112);
  assert.equal(row.post.bat.h, 4);
  assert.equal(row.parts[0].team, 't1');
  assert.ok(records.columns('B').includes('babip'));
  for (const k of ['k9', 'kbb', 'h', 'hr', 'hld', 'bbhbp', 'fip']) assert.ok(records.columns('P').includes(k), k);
  assert.equal(records.label('h', 'P'), '피안타'); assert.equal(records.label('hr', 'P'), '피홈런'); assert.equal(records.label('h', 'B'), '안타');
  const pit = { role: 'P', age: 22, prole: 'SETUP', stats: { control: 60, stuff: 55, velo: 148 } };
  const prow = records.seasonRow(2027, pit, 58, { pit: { g: 30, outs: 452, w: 10, l: 8, hld: 12, er: 60, so: 140, bb: 50, hbp: 6, h: 150, hr: 12, fip: 3.9 }, pitches: { ff: { n: 600, v: 88800 }, sl: { n: 400, v: 54000 } } });
  assert.equal(prow.prole, 'SETUP');
  assert.equal(prow.pit.ip, 150.2);
  assert.equal(prow.pit.era, Math.round(60 * 9 / (452 / 3) * 100) / 100);
  assert.equal(prow.pit.k9, Math.round(140 * 9 / (452 / 3) * 100) / 100);
  assert.equal(prow.pit.kbb, 2.8);
  assert.equal(prow.pit.bbhbp, 56);
  assert.equal(prow.pit.hld, 12);
  assert.equal(prow.pit.eraPlus, null);
  const mix = records.pitchMix(prow.pitches);
  assert.deepEqual(mix.map((x) => [x.id, x.share, x.velo]), [['ff', 60, 148], ['sl', 40, 135]]);
  let rec = [];
  for (let y = 2027; y < 2027 + 45; y++) rec = records.appendSeason(rec, Object.assign({}, row, { season: y }), tuning);
  assert.equal(rec.length, tuning.records.maxSeasons);
  rec = records.appendSeason(rec, Object.assign({}, row, { season: 2071, age: 99 }), tuning);
  assert.equal(rec.filter((r) => r.season === 2071).length, 1);
  const tot = records.totals([row, Object.assign({}, row, { season: 2028 })]);
  assert.equal(tot.bat.h, 240); assert.equal(tot.bat.wrcPlus, 112); assert.equal(tot.bat.war, 4.8);
  assert.equal(records.totals([row], 'post').bat.hr, 1);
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
  const good = save.serialize({ v: 2, player: { role: 'B', stats: { contact: 50 } }, records: [] }, tuning);
  const r = save.parse(good, tuning);
  assert.equal(r.ok, true);
  assert.equal(Object.getPrototypeOf(r.value), null);
  assert.equal(Object.getPrototypeOf(r.value.player.stats), null);
  assert.equal(save.parse('{"v":2,"__proto__":{"polluted":1}}', tuning).ok, false);
  assert.equal(save.parse('{"v":2,"a":{"constructor":{"prototype":{"x":1}}}}', tuning).ok, false);
  assert.equal({}.polluted, undefined);
  assert.equal(save.parse('{"v":1}', tuning).ok, false); // 1단계 저장은 새로 시작
  assert.equal(save.parse('{"v":3}', tuning).ok, false);
  assert.equal(save.parse('[1,2]', tuning).ok, false);
  assert.equal(save.parse('not json', tuning).ok, false);
  assert.equal(save.parse(JSON.stringify({ v: 2, s: 'x'.repeat(tuning.save.maxString + 1) }), tuning).ok, false);
  assert.equal(save.parse(JSON.stringify({ v: 2, a: new Array(tuning.save.maxArray + 1).fill(0) }), tuning).ok, false);
  let deep = { v: 2 }, cur = deep;
  for (let i = 0; i < tuning.save.maxDepth + 2; i++) { cur.n = {}; cur = cur.n; }
  assert.equal(save.parse(JSON.stringify(deep), tuning).ok, false);
  assert.equal(save.parse('{"v":2,"big":"' + 'y'.repeat(tuning.save.maxBytes) + '"}', tuning).ok, false);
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
    const row = records.seasonRow(2027, pl, create.overall(pl, tuning), { pit: { g: 30, outs: 300 } });
    pl = growth.seasonEnd(rGrow, pl, tuning, 0.6).player;
    return { pl, table, champ: ps.champ, status, rec: records.appendSeason([], row, tuning) };
  }
  const a = runCareer('career-42'), b = runCareer('career-42'), c = runCareer('career-43');
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(a.rec.length, 1);
  assert.equal(a.table.reduce((s, r) => s + r.g, 0), 144 * 10);
});

test('성장곡선(추정): 고교부터 은퇴까지 정점 오버롤 99 가능, 정점 나이 20대 후반, 30대 하락', () => {
  const rng = createRng('curve');
  let reach99 = 0, peakAges = [], drops = 0;
  const N = 400;
  for (let i = 0; i < N; i++) {
    let pl = create.createPlayer(rng, tuning, { role: i % 2 ? 'B' : 'P' });
    create.chooseType(pl, pl.recommendedType, tuning);
    let peak = 0, peakAge = 0, at36 = 0;
    while (pl.age < 38) {
      pl = growth.seasonEnd(rng, pl, tuning, 0.8).player;
      const o = create.overall(pl, tuning);
      assert.ok(o < 130);   // v10.7: 상한 없음(로그 곡선이라 크게 넘지 않음)
      if (o > peak) { peak = o; peakAge = pl.age; }
      if (pl.age === 36) at36 = o;
    }
    if (peak >= 99) reach99++;
    if (at36 < peak) drops++;
    peakAges.push(peakAge);
  }
  peakAges.sort((a, b) => a - b);
  const med = peakAges[N >> 1];
  assert.ok(reach99 > 0, '잘하면 99까지 오른다');
  assert.ok(reach99 < N * 0.4, '99는 드물다 ' + reach99);
  assert.ok(med >= 25 && med <= 31, '정점 나이 중앙값 ' + med);
  assert.ok(drops > N * 0.9, '30대 중반에는 대부분 정점보다 낮다');
});

test('슈퍼 유망주(사용자 지정 5%): 비율, 일찍 크게 올라 25~27세 정점, 일반 상위보다 빠름, 99 도달은 약 5%', () => {
  const rng = createRng('super');
  const N = 4000; let sup = 0, s99 = 0, n99 = 0, nTop = 0; const sAges = [], nAges = []; let s23 = 0, n23 = 0, sc = 0, nc = 0;
  for (let i = 0; i < N; i++) {
    let pl = create.createPlayer(rng, tuning, { role: i % 2 ? 'B' : 'P' });
    const isSup = pl.superProspect === true; if (isSup) sup++;
    if (!isSup && pl.potential < 0.95) continue;
    if (!isSup && i % 4) continue;
    let peak = 0, peakAge = 0;
    while (pl.age < 34) {
      pl = growth.seasonEnd(rng, pl, tuning, 0.8).player;
      const o = create.overall(pl, tuning);
      if (pl.age === 23) { if (isSup) { s23 += o; sc++; } else { n23 += o; nc++; } }
      if (o > peak) { peak = o; peakAge = pl.age; }
    }
    if (isSup && peak >= 99) s99++;
    if (!isSup) { nTop++; if (peak >= 99) n99++; }
    (isSup ? sAges : nAges).push(peakAge);
  }
  const ratio = sup / N;
  assert.ok(ratio > 0.035 && ratio < 0.065, '슈퍼 유망주 비율 ' + ratio);
  sAges.sort((a, b) => a - b); nAges.sort((a, b) => a - b);
  const sMed = sAges[sAges.length >> 1], nMed = nAges[nAges.length >> 1];
  // 나이는 결산 뒤(+1) 값이다. 성장은 27세 시즌 결산(표시 28)까지 이어지고 28세 시즌부터 내린다(superCurve).
  // 12/17 성장 상향(95 도달 5%, 99 도달 2%, 상한 해제) 뒤 중앙값이 28로 옮겨 상한을 27세 시즌 결산까지로 둔다.
  assert.ok(sMed >= 25 && sMed <= 28, '슈퍼 정점 나이 중앙값 ' + sMed);
  assert.ok(sMed < nMed, '일반 상위보다 정점이 빠르다 ' + sMed + ' < ' + nMed);
  assert.ok(s23 / sc > n23 / nc + 8, '23세 오버롤 차이');
  assert.equal(growth.ageBase(18, tuning, { superProspect: true }) > growth.ageBase(18, tuning), true);
  assert.equal(growth.ageBase(35, tuning, { superProspect: true }), growth.ageBase(35, tuning));
  // v10.7(사용자 요청 2026-12-17): 전체 99 도달 약 2%, 대부분 슈퍼 유망주(퀵 시뮬 기준 슈퍼의 약 35~45%). 성적 0.8 고정이라 더 높게 나온다
  assert.ok(s99 / sup > 0.1 && s99 / sup < 0.95, '슈퍼 유망주 99 도달 ' + s99 + '/' + sup);
  assert.ok(n99 / nTop <= s99 / sup, '일반 상위가 더 자주 99에 닿지 않는다');
  assert.equal(growth.topDamp({ stats: {} , role: 'B' }, -1, tuning), 1, '하락 점수는 줄이지 않는다');
});

test('표시 서식: 비율 스탯은 관례 자릿수를 끝자리 0까지 유지(0.650, 2.30), 이닝 6 2/3, 나머지는 지금 표시 유지', () => {
  const R = require(path.join(__dirname, '..', 'career', 'core', 'records.js'));
  const f = R.format;
  assert.equal(f('slg', 0.65), '0.650'); assert.equal(f('avg', 0.3), '0.300'); assert.equal(f('obp', 0.4), '0.400');
  assert.equal(f('ops', 1), '1.000'); assert.equal(f('babip', 0.31), '0.310'); assert.equal(f('pct', 0.6), '0.600');
  assert.equal(f('era', 2.3), '2.30'); assert.equal(f('era', 3), '3.00'); assert.equal(f('whip', 1.1), '1.10');
  assert.equal(f('fip', 4), '4.00'); assert.equal(f('k9', 9.5), '9.50'); assert.equal(f('kbb', 3), '3.00'); assert.equal(f('gb', 3), '3.0');
  assert.equal(f('avg', 0.3456), '0.346', '반올림');
  assert.equal(f('era', null), '-'); assert.equal(f('avg', NaN), '-'); assert.equal(f('era', Infinity), '-');
  assert.equal(f('war', 2.5), '2.50', 'WAR은 확인 전까지 이전 표시');
  assert.equal(f('ip', 6.2), '6 2/3'); assert.equal(f('ip', 6), '6'); assert.equal(f('ip', 0.1), '1/3'); assert.equal(f('ip', 180.1), '180 1/3'); assert.equal(R.ipOuts(6.2), 20); assert.equal(f('wrcPlus', 120), '120'); assert.equal(f('hr', 30), '30');
  for (const side of ['B', 'P']) for (const k of R.columns(side)) assert.equal(typeof f(k, 0.5), 'string');
});

test('부상: 한 시즌 부상 이벤트 상한, 가벼운 부상은 감독 신뢰를 깎지 않음, 정규시즌 부상 비중(추정) 10% 안팎', () => {
  const max = tuning.events.injury.seasonMax;
  const st = events.initialStatus(tuning);
  assert.equal(st.injCount, 0);
  const ctx = (s) => ({ phase: 'regular', role: 'B', age: 25, status: s, injuryMax: max });
  const rng = createRng(11);
  let s = st, picked = 0;
  for (let i = 0; i < 4000; i++) {
    const ev = events.pickEvent(rng, eventTable, ctx(s));
    if (ev && ev.effects && ev.effects.injury) {
      picked++;
      const r = events.resolveEvent(rng, ev, s, tuning, null);
      s = Object.assign({}, r.status, { injury: null });
    }
  }
  assert.equal(picked, max, '상한만큼만 부상');
  assert.equal(s.injCount, max);
  const minor = eventTable.events.find((e) => e.id === 'injury_minor');
  assert.ok(!('managerTrust' in minor.effects), '가벼운 부상은 신뢰 감소 없음');
  // FA 자격 시즌(faReady)·비FA 다년 대상(extReady)에만 뜨는 이벤트는 평소 후보가 아니라 뺀다
  const elig = eventTable.events.filter((e) => e.phases.includes('regular') && (!e.when || !e.when.role || e.when.role === 'B') && !(e.when && e.when.facts && (e.when.facts.faReady || e.when.facts.extReady || e.when.facts.careerDefenseOnly)));
  const w = (e) => e.weight || 1;
  const share = elig.filter((e) => e.effects && e.effects.injury).reduce((a, e) => a + w(e), 0) / elig.reduce((a, e) => a + w(e), 0);
  assert.ok(share > 0.05 && share < 0.15, '부상 비중 ' + share);
});

test('선택 이벤트: 예/아니오 결과가 다르고, 선택지·그림·효과 키 검사, 사생활·포지션·보직·구종·해외 효과', () => {
  assert.deepEqual(events.validateTable(eventTable, tuning), []);
  const choice = eventTable.events.filter((e) => e.kind === 'choice');
  assert.ok(choice.length >= 15, '선택 이벤트 수 ' + choice.length);
  assert.ok(choice.length / eventTable.events.length > 0.5, '대부분 예/아니오');
  for (const ev of eventTable.events) if (ev.kind !== 'play') assert.equal(typeof ev.art, 'string', ev.id + ' 그림');
  for (const id of ['marriage', 'baby', 'sns_controversy', 'position_add', 'position_change', 'role_change', 'new_pitch', 'elbow_pain', 'abroad_us', 'abroad_jp', 'abroad_return', 'train_hard']) {
    assert.ok(eventTable.events.some((e) => e.id === id), id);
  }
  // 검사: 선택지 1개, 없는 효과 키, 없는 리그
  const bad = { events: [{ id: 'x', kind: 'choice', phases: ['pro'], title: 't', text: 't', w: 1, art: 'mid', choices: [{ id: 'yes', label: '예', results: [{ w: 1, text: 'a', effects: { nope: 1 } }] }] },
    { id: 'y', kind: 'choice', phases: ['pro'], title: 't', text: 't', w: 1, art: 'mid', choices: [{ id: 'yes', label: '예', results: [{ w: 1, text: 'a', effects: { abroad: 'mars' } }] }, { id: 'no', label: '아니오', results: [{ w: 1, text: 'b', effects: {} }] }] }] };
  const errs = events.validateTable(bad, tuning);
  assert.ok(errs.length >= 2, errs.join('\n'));

  // 예/아니오 결과 분포가 다르다(훈련 빡세게 / 쉰다)
  const ev = eventTable.events.find((e) => e.id === 'train_hard');
  const base = { managerTrust: 50, clubTrust: 50, fans: 50, fame: 10, opinion: 0, injury: null, injCount: 0, suspend: 0 };
  const tally = (cid) => { const rng = createRng('ch-' + cid), t = {}; for (let i = 0; i < 400; i++) { const r = events.resolveEvent(rng, ev, base, tuning, cid, {}); t[r.text] = (t[r.text] || 0) + 1; assert.equal(r.choice.id, cid); } return t; };
  const yes = tally('yes'), no = tally('no');
  // 특훈은 30세부터 나오지 않는다
  for (const [age, ok] of [[22, true], [29, true], [30, false], [35, false]]) assert.equal(events.eligible(ev, { phase: 'regular', role: 'B', age, status: base, facts: {} }), ok, '특훈 ' + age + '세');
  assert.notDeepEqual(Object.keys(yes).sort(), Object.keys(no).sort());
  // 부상 상한이면 부상 결과는 고르지 않는다
  const imax = tuning.events.injury.seasonMax, capped = Object.assign({}, base, { injCount: imax });
  for (let i = 0; i < 300; i++) { const r = events.resolveEvent(createRng('cap' + i), ev, capped, tuning, 'yes', { injuryMax: imax }); assert.ok(!(r.effects && r.effects.injury), '상한 뒤 부상 없음'); }

  // 선수 효과
  const rng = createRng('fx');
  let b = create.createPlayer(rng, tuning, { role: 'B', position: 'SS' });
  b = events.applyPlayer(rng, b, { posAdd: true }, tuning).player;
  assert.equal(b.positions.length, 2); assert.ok(!b.positions.includes('DH'));
  const ch = events.applyPlayer(rng, b, { posChange: true }, tuning);
  assert.notEqual(ch.player.position, 'SS'); assert.ok(ch.player.positions.includes(ch.player.position)); assert.equal(ch.log.posChange, ch.player.position);
  let m = events.applyPlayer(rng, b, { life: 'marry' }, tuning).player;
  assert.equal(m.life.married, true);
  for (let i = 0; i < 8; i++) m = events.applyPlayer(rng, m, { life: 'child' }, tuning).player;
  assert.equal(m.life.children, 5);
  const g = events.applyPlayer(rng, b, { grow: [3, 3] }, tuning);
  assert.ok(g.log.grow >= 0 && g.player.name === b.name);

  let p = create.createPlayer(rng, tuning, { role: 'P', prole: 'SP' });
  const pr = events.applyPlayer(rng, p, { proleChange: true }, tuning);
  assert.notEqual(pr.player.prole, 'SP'); assert.equal(pr.player.prefRole, pr.player.prole);
  for (let i = 0; i < 10; i++) p = events.applyPlayer(rng, p, { pitchAdd: true }, tuning).player;
  assert.equal(events.activePitches(p).length, tuning.pitches.max, '구종 최대 6');
  const before = p.pitches.map((x) => x.lv);
  const h = events.applyPlayer(rng, p, { pitchHurt: { drop: [10, 10] } }, tuning);
  const hurt = h.player.pitches.find((x) => x.id === h.log.pitchHurt.id);
  assert.equal(hurt.off, true); assert.notEqual(h.player.pitches[0].off, true, '포심은 안 잃음');
  assert.equal(events.activePitches(h.player).length, tuning.pitches.max - 1);
  assert.ok(hurt.lv < before[h.player.pitches.indexOf(hurt)]);
  // 구종 2개 이하면 더 잃지 않는다
  const two = Object.assign({}, p, { pitches: [{ id: 'ff', lv: 50, off: false }, { id: 'sl', lv: 50, off: false }] });
  assert.equal(events.applyPlayer(rng, two, { pitchHurt: { drop: [10, 10] } }, tuning).log.pitchHurt, undefined);
  const tw = create.createPlayer(rng, tuning, { role: 'TW', position: 'RF' });
  for (let i = 0; i < 20; i++) assert.ok(['SP', 'OP'].includes(events.applyPlayer(createRng('tw' + i), tw, { proleChange: true }, tuning).player.prole));
  // 해외 진출·복귀 예약
  const ab = events.applyPlayer(rng, b, { abroad: 'us' }, tuning, { seasonNo: 9 });
  assert.deepEqual(ab.player.moving, { to: 'us', season: 9 });
  const back = events.applyPlayer(rng, Object.assign({}, b, { abroad: { league: 'jp' } }), { returnHome: true }, tuning, { seasonNo: 12 });
  assert.equal(back.player.moving.to, 'home');
  // 조건(facts): 결혼 전만 결혼, 프로 7시즌 이상만 해외 제안
  const mar = eventTable.events.find((e) => e.id === 'marriage'), us = eventTable.events.find((e) => e.id === 'abroad_us');
  const ctx = (facts) => ({ phase: 'regular', age: 28, role: 'B', status: base, facts: Object.assign({ proSeasons: 8, ovr: 80, married: false, children: 0, pitches: 0, positions: 1, abroad: false, abroadSeasons: 0, moving: false, grade: 0 }, facts) });
  assert.ok(events.eligible(mar, ctx({})) && !events.eligible(mar, ctx({ married: true })));
  assert.ok(events.eligible(us, ctx({})) && !events.eligible(us, ctx({ proSeasons: 5 })) && !events.eligible(us, ctx({ abroad: true })));
});

test('은퇴·명예의 전당·영구 결번(기준 추정): 은퇴 시점, 원클럽맨·우승·압도적 성적, 목록 검증', () => {
  const L = tuning.legacy, rng = createRng('lg');
  const p = create.createPlayer(rng, tuning, { role: 'B', position: 'SS', number: 10 });
  p.teamId = 't1';
  // 은퇴 시점
  assert.equal(legacy.retireCheck(Object.assign({}, p, { age: 30 }), [], tuning).can, false, '프로 기록 없으면 못 함');
  const one = [{ season: 1 }];
  assert.equal(legacy.retireCheck(Object.assign({}, p, { age: L.retire.minAge - 1, stats: { contact: 90, power: 90, speed: 90 } }), one, tuning).can, false);
  assert.equal(legacy.retireCheck(Object.assign({}, p, { age: L.retire.minAge, stats: { contact: 90, power: 90, speed: 90 } }), one, tuning).can, true);
  assert.equal(legacy.retireCheck(Object.assign({}, p, { age: L.retire.earlyAge, stats: { contact: 40, power: 40, speed: 40 } }), one, tuning).can, true, '일찍 은퇴(낮은 오버롤)');
  assert.equal(legacy.retireCheck(Object.assign({}, p, { age: L.retire.forcedAge, stats: { contact: 99, power: 99, speed: 99 } }), one, tuning).forced, true);
  assert.equal(legacy.retireCheck(Object.assign({}, p, { age: L.retire.forcedOvrAge, stats: { contact: 40, power: 40, speed: 40 } }), one, tuning).forced, true);

  const row = (season, team, war, champ, extra) => Object.assign({ season, age: 20 + season, ovr: 90, role: 'B', team, bat: { g: 140, pa: 600, ab: 520, h: 170, hr: 35, bb: 70, so: 90, war }, pit: {}, post: { bat: { g: 5, pa: 20, h: 6 }, pit: {} }, parts: [{ team, bat: {}, pit: {} }], champ: champ || undefined }, extra || {});
  const career = (rows) => ({ cid: 'c1', player: Object.assign({}, p, { age: 40, name: '레전드' }), records: rows });
  const teamIds = ['t1', 't2'];
  // 원클럽맨 + 우승 + 압도적 WAR → 영구 결번
  const legend = Array.from({ length: 20 }, (_, i) => row(i + 1, 't1', 13, i === 5));
  let s = legacy.summary(career(legend), tuning, teamIds);
  assert.equal(s.war, 260); assert.equal(s.hof, true); assert.equal(s.oneClub, true); assert.equal(s.champs, 1);
  assert.deepEqual(s.retiredNo, { team: 't1', number: 10 });
  assert.deepEqual(s.champList, [{ season: 6, league: null, team: 't1' }], '우승 시즌·소속팀 목록');
  const cBack = legacy.restoreList({ list: [Object.assign({}, s, { champList: [{ season: 6, team: 't1' }, { season: 9, league: 'us', team: 'dodgers' }, { season: 'x' }, { season: 3, league: 'mars', team: '<b>' }] })] }, tuning, teamIds)[0];
  assert.deepEqual(cBack.champList, [{ season: 6, league: null, team: 't1' }, { season: 9, league: 'us', team: 'dodgers' }, { season: 3, league: null, team: null }], '우승 목록 검증(해외 구단 id 허용, 이상한 값은 버림)');
  assert.deepEqual(legacy.restoreList({ list: [Object.assign({}, s, { champList: undefined })] }, tuning, teamIds)[0].champList, [], '예전 저장은 빈 목록');
  assert.ok(s.reg.bat.h === 3400 && s.post.bat.pa === 400, '정규·가을 통산 따로');
  // 우승 없으면 영구 결번 없음(명예의 전당은 유지)
  s = legacy.summary(career(legend.map((r) => Object.assign({}, r, { champ: undefined }))), tuning, teamIds);
  assert.equal(s.hof, true); assert.equal(s.retiredNo, null);
  // 이적(두 팀) → 원클럽맨 아님
  s = legacy.summary(career(legend.map((r, i) => (i > 15 ? Object.assign({}, r, { team: 't2', parts: [{ team: 't2' }] }) : r))), tuning, teamIds);
  assert.equal(s.oneClub, false); assert.equal(s.retiredNo, null); assert.deepEqual(s.teams, ['t1', 't2']);
  // 시즌 중 이적(팀별 기록 두 개)도 원클럽맨이 아니다
  s = legacy.summary(career(legend.map((r, i) => (i === 3 ? Object.assign({}, r, { parts: [{ team: 't1' }, { team: 't2' }] }) : r))), tuning, teamIds);
  assert.equal(s.oneClub, false);
  // 해외 갔다가 같은 팀 복귀는 원클럽맨 인정
  s = legacy.summary(career(legend.map((r, i) => (i === 8 || i === 9 ? Object.assign({}, r, { team: null, league: 'us', parts: [] }) : r))), tuning, teamIds);
  assert.equal(s.oneClub, true); assert.deepEqual(s.leagues, ['us']); assert.ok(s.retiredNo);
  // 평범한 커리어 → 명예의 전당 아님
  s = legacy.summary(career(Array.from({ length: 12 }, (_, i) => row(i + 1, 't1', 2, true))), tuning, teamIds);
  assert.equal(s.hof, false); assert.equal(s.retiredNo, null);
  // 대기록(투수 세이브)으로 명예의 전당
  const pp = Object.assign(create.createPlayer(rng, tuning, { role: 'P', prole: 'CL', number: 51 }), { teamId: 't2', age: 40, name: '수호신' });
  const prow = (i) => ({ season: i, age: 20 + i, ovr: 80, role: 'P', team: 't2', bat: {}, pit: { g: 60, outs: 180, sv: 48, war: 1 }, post: { bat: {}, pit: {} }, parts: [{ team: 't2' }] });
  s = legacy.summary({ player: pp, records: Array.from({ length: 18 }, (_, i) => prow(i + 1)) }, tuning, teamIds);
  assert.equal(s.reg.pit.sv, 864); assert.equal(s.hof, true); assert.deepEqual(s.milestones, ['pit:sv']);

  // 목록 검증: 금지 키, 잘못된 이름·팀·번호, 상한, 같은 커리어 한 번만
  const good = legacy.summary(career(legend), tuning, teamIds);
  assert.deepEqual(legacy.parseList('{"v":2,"list":[{"__proto__":{"x":1}}]}', tuning, teamIds), []);
  assert.deepEqual(legacy.parseList('not json', tuning, teamIds), []);
  const bad = legacy.restoreList({ list: [Object.assign({}, good, { name: '<img>' }), Object.assign({}, good, { role: 'Z' }), Object.assign({}, good, { teams: ['t1', 'zz'], retiredNo: { team: 'zz', number: 10 } })] }, tuning, teamIds);
  assert.equal(bad.length, 1); assert.deepEqual(bad[0].teams, ['t1']); assert.equal(bad[0].retiredNo, null);
  const noHof = legacy.restoreList({ list: [Object.assign({}, good, { hof: false })] }, tuning, teamIds);
  assert.equal(noHof[0].retiredNo, null, '명예의 전당이 아니면 영구 결번도 없다');
  let list = [];
  for (let i = 0; i < L.maxLegends + 5; i++) list = legacy.addLegend(list, Object.assign({}, good, { cid: 'c' + i }), tuning);
  assert.equal(list.length, L.maxLegends);
  list = legacy.addLegend(list, Object.assign({}, good, { cid: 'c10' }), tuning);
  assert.equal(list.filter((x) => x.cid === 'c10').length, 1);
  const back = legacy.parseList(legacy.serializeList(list, tuning), tuning, teamIds);
  assert.equal(back.length, L.maxLegends);
  assert.deepEqual(legacy.retiredMap(back, teamIds), { t1: [10] });
  assert.ok(legacy.serializeList(list, tuning).length < tuning.save.maxBytes, '목록 크기 상한 안');
});

test('이적(H): 트레이드는 바로 다른 팀, FA는 시즌 끝 이동 예약, FA 권리 행사 표시, FA·트레이드 이벤트 조건', () => {
  const rng = createRng(77);
  const p = create.createPlayer(rng, tuning, { role: 'B', position: 'SS', teamIds: TEAMS });
  const from = p.teamId;
  const t = events.applyPlayer(rng, p, { trade: true }, tuning, { teamIds: TEAMS, seasonNo: 3 });
  assert.ok(TEAMS.includes(t.log.trade) && t.log.trade !== from);
  assert.equal(t.player.teamId, t.log.trade);
  assert.deepEqual(t.player.history[t.player.history.length - 1], { team: t.log.trade, season: 3, how: 'trade' });
  assert.equal(p.teamId, from, '원본은 그대로');
  const f = events.applyPlayer(rng, p, { fa: true, faMark: true }, tuning, { teamIds: TEAMS, seasonNo: 8, domSeasons: 7 });
  assert.equal(f.player.moving.to, 'fa'); assert.equal(f.player.faAt, 8); assert.equal(f.player.teamId, from, 'FA는 시즌 끝에 이동');
  assert.ok(!events.applyPlayer(rng, f.player, { trade: true }, tuning, { teamIds: TEAMS }).log.trade, '이동 예약 중엔 트레이드 없음');
  const ab = Object.assign({}, p, { abroad: { league: 'us', from } });
  assert.ok(!events.applyPlayer(rng, ab, { trade: true, fa: true }, tuning, { teamIds: TEAMS }).log.trade, '해외에선 트레이드 없음');
  assert.ok(tuning.fa.first === 8 && tuning.fa.again === 4, '규정(첫 자격 8시즌, 재자격 4시즌)');
  const fm = eventTable.events.find((e) => e.id === 'fa_market'), td = eventTable.events.find((e) => e.id === 'trade');
  assert.equal(fm.when.facts.faReady, true); assert.equal(fm.kind, 'choice');
  assert.ok(fm.choices.every((c) => c.results.every((r) => r.effects.faMark)), 'FA 이벤트는 어느 쪽이든 권리 행사로 표시');
  const base = { phase: 'regular', role: 'B', age: 28, status: events.initialStatus(tuning) };
  assert.ok(!events.eligible(fm, Object.assign({}, base, { facts: { faReady: false, abroad: false, moving: false } })));
  assert.ok(events.eligible(fm, Object.assign({}, base, { facts: { faReady: true, abroad: false, moving: false } })));
  assert.ok(!events.eligible(td, Object.assign({}, base, { facts: { proSeasons: 1, ovr: 70, abroad: false, moving: false } })));
  assert.ok(events.eligible(td, Object.assign({}, base, { facts: { proSeasons: 2, ovr: 70, abroad: false, moving: false } })));
  assert.ok(!events.eligible(td, Object.assign({}, base, { facts: { proSeasons: 5, ovr: 92, abroad: false, moving: false } })), '간판급은 트레이드 안 됨');
});

test('기록실 칸(H): 리그 기록실 기본기록 순서, 승률·루타, 보직별 핵심 칸, 시즌 팀 목록', () => {
  assert.deepEqual(records.columns('P').slice(0, 13), ['era', 'g', 'w', 'l', 'sv', 'hld', 'wpct', 'ip', 'h', 'hr', 'bbhbp', 'so', 'whip']);
  assert.deepEqual(records.columns('B').slice(0, 11), ['avg', 'g', 'pa', 'ab', 'r', 'h', 'd2', 'd3', 'hr', 'tb', 'rbi']);
  const pb = records.pitBlock({ w: 13, l: 7, outs: 394, er: 50 });
  assert.equal(records.format('wpct', pb.wpct), '0.650'); assert.equal(records.format('ip', pb.ip), '131 1/3');
  assert.equal(records.pitBlock({}).wpct, null);
  assert.equal(records.batBlock({ ab: 10, h: 4, d2: 1, hr: 1 }).tb, 8);
  assert.deepEqual(records.roleKeys('선발'), ['gs', 'w', 'l', 'ip']);
  assert.deepEqual(records.roleKeys('중간계투'), ['hld']); assert.deepEqual(records.roleKeys('마무리'), ['sv']);
  assert.deepEqual(records.rowTeams({ team: 'b', parts: [{ team: 'a' }, { team: 'b' }] }), ['a', 'b']);
  assert.deepEqual(records.rowTeams({ team: 'a', parts: [] }), ['a']);
  assert.ok(records.lowerBetter('era', 'P') && records.lowerBetter('whip', 'P') && records.lowerBetter('fip', 'P') && records.lowerBetter('hr', 'P'), '낮을수록 좋은 투수 기록');
  assert.ok(!records.lowerBetter('so', 'P') && records.lowerBetter('so', 'B') && !records.lowerBetter('h', 'B') && !records.lowerBetter('avg', 'B'), '같은 키도 투타 따로');
});
test('연봉(추정 분포): 최저연봉, 매년 협상(제시액 ≤ 요구액, 인상·삭감 상한), 버티기·연봉조정, FA 기간별 금액, 해외 연봉, 금액 표기', () => {
  const S = tuning.salary;
  assert.equal(S.min, 3000, '리그 최저연봉 3,000만원');
  assert.equal(salary.wonText(3000), '3,000만원'); assert.equal(salary.wonText(12000), '1억 2,000만원'); assert.equal(salary.wonText(420000), '42억'); assert.equal(salary.wonText(10500), '1억 500만원');
  assert.ok(salary.value(tuning, { ovr: 60, perf: 0.4 }) < salary.value(tuning, { ovr: 80, perf: 0.4 }), '종합이 높을수록 시장가가 높다');
  assert.ok(salary.value(tuning, { ovr: 80, perf: 0.2 }) < salary.value(tuning, { ovr: 80, perf: 0.8 }), '성적이 좋을수록 시장가가 높다');
  const rookie = salary.yearlyOffer(tuning, { ovr: 58, perf: 0.3, service: 1, age: 20 }, 3000);
  assert.ok(rookie.club >= S.min && rookie.ask >= rookie.club && rookie.club % S.unit === 0);
  const star = salary.yearlyOffer(tuning, { ovr: 95, perf: 1, service: 3, age: 22 }, 3000);
  assert.ok(star.club <= 3000 * S.yearly.maxRaise && star.ask <= 3000 * S.yearly.maxRaise, '한 해 인상 상한');
  assert.equal(star.arb, true, '3시즌부터 연봉조정');
  const slump = salary.yearlyOffer(tuning, { ovr: 60, perf: 0, service: 9, age: 33 }, 50000);
  assert.ok(slump.club >= 50000 * (1 - S.yearly.maxCut) - S.unit && slump.club < 50000, '삭감 상한');
  const rng = createRng(5), offer = { kind: 'yearly', club: 9000, ask: 12000, prev: 8000, arb: true };
  assert.equal(salary.negotiate(tuning, rng, offer, 'accept').salary, 9000);
  const seen = new Set();
  for (let i = 0; i < 200; i++) { const r = salary.negotiate(tuning, rng, offer, 'hold'); seen.add(r.result); assert.ok([9000, 10500].includes(r.salary)); }
  assert.deepEqual([...seen].sort(), ['bad', 'same', 'up']);
  for (let i = 0; i < 50; i++) { const r = salary.negotiate(tuning, rng, offer, 'arb'); assert.ok(r.result === 'win' ? r.salary === 12000 : r.salary === 9000); assert.ok(r.trust < 0); }
  assert.equal(salary.negotiate(tuning, rng, Object.assign({}, offer, { arb: false }), 'arb').result, 'accept', '자격 없으면 연봉조정 불가');
  const young = salary.faOffers(tuning, { ovr: 88, perf: 0.7, age: 27, prev: 30000 }), old = salary.faOffers(tuning, { ovr: 80, perf: 0.5, age: 36, prev: 30000 });
  assert.deepEqual(young.map((x) => x.id), ['short', 'std', 'long']);
  assert.ok(young[0].perYear > young[2].perYear && young[2].years > young[0].years, '짧으면 한 해 금액이 크고 길면 작다');
  assert.ok(young.every((x) => x.total === x.perYear * x.years + x.sign + x.inc && x.total > x.perYear * x.years && x.years >= 1 && x.years <= 6), '총액 = 연봉×연수 + 계약금 + 인센티브(12-17)');
  const fv = (perf, age) => salary.faValue(tuning, { ovr: 85, perf, age });
  assert.ok(fv(0.8, 28) / fv(0.2, 28) > fv(0.8, 28) / fv(0.8, 36), 'FA 금액은 나이보다 성적 영향이 크다(12-17)');
  assert.ok(Math.max(...old.map((x) => x.years)) < Math.max(...young.map((x) => x.years)), '나이가 많을수록 짧은 계약');
  assert.ok(old.every((x) => x.perYear >= 30000 * S.fa.keepRatio - S.unit), '직전 연봉 일정 비율 아래로는 제시 안 함');
  assert.ok(salary.abroadSalary(tuning, 'us', { ovr: 70, perf: 0.4 }) >= S.abroad.us.min);
  assert.ok(salary.value(tuning, { ovr: 99, perf: 1 }) * S.fa.mul <= S.max, '최고액 상한 안');
});

test('v10 FA 시장: 원소속팀 포함 3~4개, 억 단위, 가치 높으면 오버페이·낮으면 헐값이 잘 나온다', () => {
  const S = tuning.salary, teams = ['a', 'b', 'c', 'd', 'e', 'f'], cnt = (o) => { const c = { low: 0, fair: 0, over: 0 }; const rng = createRng(9);
    for (let i = 0; i < 300; i++) { const m = salary.faMarket(tuning, rng, o, { home: 'a', others: teams.slice(1) });
      assert.ok(m.length >= 3 && m.length <= 4); assert.equal(m[0].team, 'a'); assert.equal(new Set(m.map((x) => x.team)).size, m.length);
      assert.ok(new Set(m.map((x) => x.tag)).size >= 2);
      for (const x of m) { assert.equal(x.perYear % 10000, 0); assert.ok(x.perYear >= 10000 && x.perYear <= S.max); assert.equal(x.total, x.perYear * x.years + x.sign + x.inc); assert.ok(x.total > x.perYear * x.years); c[x.tag]++; } }
    return c; };
  const star = cnt({ ovr: 92, perf: 0.8, age: 28, prev: 50000 }), bench = cnt({ ovr: 62, perf: 0.3, age: 31, prev: 5000 });
  assert.ok(star.over / (star.low + 1) > bench.over / (bench.low + 1), '가치에 따라 오버페이·헐값 비율이 다름');
  const loyal = salary.faMarket(tuning, createRng(3), { ovr: 80, perf: 0.5, age: 30 }, { home: 'a', others: teams.slice(1), count: 3, loyal: true });
  assert.equal(loyal.length, 3); assert.ok(['fair', 'over'].includes(loyal[0].tag), '잔류 우선이면 원소속팀이 후하게');
});

test('FA 원소속팀 재협상(12-18): 소폭·최고 맞춤·그 이상이 확률로 나오고, 원소속팀이 이미 최고면 소폭만', () => {
  const teams = ['a', 'b', 'c', 'd', 'e'], c = { small: 0, match: 0, beat: 0 }; let topCase = 0;
  for (let i = 0; i < 400; i++) {
    const m = salary.faMarket(tuning, createRng('rn' + i), { ovr: 85, perf: 0.6, age: 29, prev: 30000 }, { home: 'a', others: teams.slice(1) });
    const best = Math.max(...m.slice(1).map((x) => x.total)), r = salary.faRenego(tuning, createRng('rg' + i), m), h = r.options[0];
    assert.equal(h.team, 'a'); assert.ok(h.home); assert.equal(h.perYear % 10000, 0); assert.equal(h.total, h.perYear * h.years + h.sign + h.inc);
    assert.ok(h.total > m[0].total, '재협상하면 총액이 오른다'); assert.deepEqual(r.options.slice(1), m.slice(1), '다른 구단 제안은 그대로');
    if (m[0].total >= best) { topCase++; assert.equal(r.kind, 'small'); continue; }
    c[r.kind]++;
    if (r.kind === 'small') assert.ok(h.total < best); else if (r.kind === 'match') assert.equal(h.total, best); else assert.ok(h.total > best);
  }
  assert.ok(c.small > c.match && c.match > c.beat && c.beat > 0, JSON.stringify(c));
  assert.ok(topCase > 0);
});

test('v10 오버페이(12-14): 성적 좋을수록 국내 오버페이 폭이 크고, 해외 최정상급은 대형 계약 사례 수준 제안이 온다', () => {
  const S = tuning.salary, teams = ['a', 'b', 'c', 'd', 'e'];
  const ratio = (perf) => { const rng = createRng(5); let best = 0; const fair = salary.value(tuning, { ovr: 90, perf });
    for (let i = 0; i < 300; i++) for (const x of salary.faMarket(tuning, rng, { ovr: 90, perf, age: 28 }, { home: 'a', others: teams.slice(1) })) { assert.ok(x.perYear <= S.max); if (x.tag === 'over') best = Math.max(best, x.perYear / fair); }
    return best; };
  assert.ok(ratio(1) >= 1.4 && ratio(1) > ratio(0.1), '성적 1이면 국내 오버페이 1.4배 이상');
  const offers = (lg, o) => { const rng = createRng('ab' + lg + o.ovr), all = []; for (let i = 0; i < 150; i++) all.push(...salary.abroadOffers(tuning, rng, o, { league: lg, count: 4 })); return all; };
  const ace = offers('us', { ovr: 96, perf: 1, age: 26 }), weak = offers('us', { ovr: 74, perf: 0.3, age: 27 }), jp = offers('jp', { ovr: 96, perf: 1, age: 26 });
  assert.ok(Math.max(...ace.map((x) => x.perYear)) >= 3000000, '미국 최정상급은 한 해 300억 이상 제안이 나온다');
  assert.ok(ace.some((x) => x.years >= 10), '젊은 최정상급은 10년 이상 장기 계약도 나온다');
  assert.ok(Math.max(...weak.map((x) => x.perYear)) < 600000, '미국 평범한 선수는 60억 미만');
  assert.ok(Math.max(...ace.map((x) => x.perYear)) <= S.abroad.max && Math.max(...jp.map((x) => x.perYear)) <= S.abroad.jp.max, '리그별 상한');
});

test('타이틀홀더: 개인 순위표 1위(공동 포함)만, 규정 미달 제외, 같은 리그끼리 비교', () => {
  const row = (id, team, s) => ({ id, name: id === 'me' ? null : id, team, stats: { pa: 500, ab: 440, h: 130, d2: 20, d3: 1, hr: 20, rbi: 80, r: 70, sb: 5, bb: 50, hbp: 5, sf: 5, ...s } });
  const pit = (id, team, s) => ({ id, name: id === 'me' ? null : id, team, stats: { outs: 450, er: 50, w: 10, l: 8, so: 120, sv: 0, hld: 0, ...s } });
  const board = (bat, pits = []) => ({ games: 720, teams: { a: 144, b: 144, c: 144 }, bat, pit: pits });
  const o = { games: { a: 144, b: 144, c: 144 }, own: 'a', league: 'kbo', tuning: tuning.titles };
  const b1 = board([row('me', 'a', { hr: 30, h: 150 }), row('x', 'b', { hr: 30, h: 151, d2: 10 }), row('short', 'b', { pa: 100, ab: 90, h: 60, hr: 5, rbi: 90 })]);
  const won = records.rankTitles(b1, o);
  assert.ok(won.includes('hr'), '공동 1위');
  assert.ok(!won.includes('h') && !won.includes('avg') && !won.includes('rbi'), '2위는 타이틀 없음: ' + won);
  assert.ok(won.includes('slg'), '규정 미달 선수의 비율은 비교에서 빠진다');
  const low = records.rankTitles(board([row('me', 'a', { pa: 100, ab: 90, h: 80 }), row('x', 'b', {})]), o);
  assert.ok(!low.includes('avg'), '내가 규정 미달');
  const p = records.rankTitles(board([], [pit('me', 'a', { er: 30, sv: 0 }), pit('x', 'b', { er: 31, so: 121, sv: 0 })]), o);
  assert.ok(p.includes('era') && !p.includes('so') && !p.includes('sv'), '낮은 ERA가 1위, 0세이브는 제외: ' + p);
  const us = { ...o, league: 'us', leagueOf: (t) => (t === 'c' ? 'NL' : 'AL') };
  const ub = board([row('me', 'a', { hr: 40 }), row('x', 'b', { hr: 39 }), row('nl', 'c', { hr: 60 })], [pit('me', 'a', { hld: 40, w: 9 }), pit('x', 'b', { hld: 1 })]);
  const uw = records.rankTitles(ub, us);
  assert.ok(uw.includes('hr') && !uw.includes('hld'), '다른 리그 선수는 비교하지 않고 미국 홀드왕은 없다: ' + uw);
  const noRuns = board([row('me', 'a', { r: undefined }), row('x', 'b', { r: undefined })]);
  assert.ok(records.rankTitles(noRuns, { ...o, estimate: ['r', 'hr'] }).includes('r'), '순위표에 득점 집계가 없으면 추정 판정');
  assert.ok(!records.rankTitles(noRuns, o).includes('r'));
  assert.equal(records.rankTitles(null, o), null);
  assert.equal(records.rankTitles({ games: 0, bat: [], pit: [] }, o), null);
});

test('수상 일지: 타이틀 판정(규정 타석·이닝), N번째 표기·마일스톤, 노히트노런·퍼펙트게임 비고', () => {
  const TT = tuning.titles;
  const big = { role: 'B', bat: { pa: 650, ab: 560, h: 220, hr: 62, rbi: 150, r: 130, sb: 5, avg: 0.393, obp: 0.48, slg: 0.8 } };
  const won = records.judgeTitles(big, { rng: createRng('t1'), tuning: TT, league: 'kbo', games: 144, env: null });
  for (const id of ['hr', 'rbi', 'h', 'avg', 'slg']) assert.ok(won.includes(id), id + ' ' + won);
  assert.ok(!won.includes('sb'));
  const small = { role: 'B', bat: { pa: 100, ab: 90, h: 45, hr: 3, avg: 0.5, obp: 0.55, slg: 0.7 } };
  assert.ok(!records.judgeTitles(small, { rng: createRng('t2'), tuning: TT, league: 'kbo', games: 144, env: null }).includes('avg'), '규정 타석 미달은 비율 타이틀 없음');
  const log = records.awardLog([
    { season: 3, age: 21, team: 'a', role: 'B', titles: ['hr'], bat: { hr: 45 } },
    { season: 4, age: 22, team: 'a', role: 'B', titles: ['hr', 'zz'], bat: { hr: 30 }, titlesEst: true },
    { season: 5, age: 23, team: 'b', role: 'P', pit: { nh: 2, pg: 1 }, post: { pit: { nh: 1, pg: 0 } } },
  ]);
  assert.deepEqual(log.map((x) => x.title), ['홈런왕', '홈런왕', '노히트노런', '퍼펙트게임', '노히트노런']);
  assert.equal(log[0].note, '첫 홈런왕 · 40홈런');
  assert.equal(log[1].note, '2번째 홈런왕 · 지난 기록으로 판정');
  assert.equal(log[4].note, '2번째 노히트노런 (가을야구)');
  assert.equal(records.rowNote({ titles: ['w'], pit: { nh: 2, pg: 1 } }, 'reg'), '다승왕 · 노히트노런 · 퍼펙트게임');
  assert.equal(records.rowNote({ titles: ['w'], post: { pit: { nh: 1 } } }, 'post'), '노히트노런');
});

test('해외 복귀 대형 선수(36세 이하): 모든 국내 제안이 4년 이상·총액 150억 이상, 37세는 예외. 직전 시즌 성적이 오르면 금액도 커진다', () => {
  const teams = ['a', 'b', 'c', 'd', 'e', 'f'], ST = tuning.salary.fa.ret.star;
  for (const age of [27, 33, 36]) for (let i = 0; i < 200; i++) {
    for (const x of salary.faMarket(tuning, createRng('ret' + age + ':' + i), { ovr: 78, perf: 0.2, age }, { home: 'a', others: teams.slice(1), ret: true, star: true })) {
      assert.ok(x.years >= ST.minYears, 'years ' + x.years);
      assert.ok(x.total >= ST.minTotal, 'total ' + x.total);
      assert.ok(x.perYear <= tuning.salary.max);
      assert.equal(x.total, x.perYear * x.years + x.sign + x.inc);
    }
  }
  const old = salary.faMarket(tuning, createRng('ret37'), { ovr: 78, perf: 0.2, age: 37 }, { home: 'a', others: teams.slice(1), ret: true, star: true });
  assert.ok(old.every((x) => !x.star));
  const v = (perf, perfPrev) => salary.faValue(tuning, { ovr: 85, perf, perfPrev, age: 30 });
  assert.ok(v(0.7, 0.3) > v(0.5, 0.5) && v(0.5, 0.5) > v(0.3, 0.7), [v(0.7, 0.3), v(0.5, 0.5), v(0.3, 0.7)].join(','));
  assert.equal(salary.faValue(tuning, { ovr: 85, perf: 0.5, age: 30 }), v(0.5, 0.5));
});

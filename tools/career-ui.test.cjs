'use strict';
// 선수 키우기 3단계 검사(경기 엔진 연결·진행 흐름·화면): node --test tools/career-ui.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const C = (p) => path.join(ROOT, 'career', p);
const J = (p) => JSON.parse(fs.readFileSync(C('data/' + p), 'utf8'));
const tuning = J('tuning.json'), league = J('alias-league.json'), skillDoc = J('skills.json'), events = J('events.json');
const core = {};
for (const n of ['rng', 'create', 'growth', 'league', 'events', 'records', 'skills', 'save', 'legacy', 'salary']) core[n] = require(C('core/' + n + '.js'));
const Engine = require(C('engine/sim.js'));
const aliasAdapter = require(C('adapters/alias.js'));
const Flow = require(C('ui/flow.js'));
const Play = require(C('ui/play.js'));

// 실명판 엔진 함수는 빌드 도구로 그때그때 꺼낸다(저장소에 복사본 없음)
const realSrc = (() => {
  const r = spawnSync('python3', [path.join(ROOT, 'tools', 'alias_engine.py')], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout;
})();
const makeReal = () => vm.runInNewContext(realSrc, { Math, Object, Array, Map, Number, isFinite, isNaN, JSON });

function setup(seed) {
  const real = makeReal();
  const engine = Engine.create({ real, tuning, league });
  const adapter = aliasAdapter.create({ league, skills: skillDoc, tuning, core, engine });
  const flow = Flow.create({ core, adapter, tuning, events });
  return { real, engine, adapter, flow, rng: core.rng.createRng(seed || 1) };
}

// 포지션 변경·해외 진출 제안은 직접 골라야 넘어간다(12/22). 자동 진행 검사는 거절(기본 선택)로 답한다.
const MUST_PICK = ['position_add', 'position_change', 'abroad_us', 'abroad_jp'];
function resolveAuto(flow, st) {
  const p = (st.stage === 'hs' ? st.hs : st.season).pending;
  return flow.resolvePending(st, p && MUST_PICK.includes(p.id) ? 'no' : undefined);
}

test('엔진 가져오기: 타구 판정·기록 계산만, 한글(주석·이름) 없음, 구장 목록·특성 코드 없음', () => {
  assert.ok(!/[가-힣]/.test(realSrc));
  assert.ok(!/PARKS|hasTrait|OWNER_SKILLS|UNIQUE_T/.test(realSrc));
  assert.ok(!/(?<![A-Za-z0-9_$])LG(?![A-Za-z0-9_$])/.test(realSrc), '금칙어와 겹치는 변수 이름은 바꿔서 넣는다');
  const real = makeReal();
  const rng = core.rng.createRng(5);
  const K = Object.assign({}, real.BAL, { pv: 145, carry: 1, spK: 0, ifQ: {}, gcCF: 0, gcLF: 0, gcRF: 0 });
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    const h = real.bipJudge(0.5 + rng.next() * 0.5, 0.6, 0.6, 0.6, K, () => rng.next(), () => rng.normal(0, 1));
    assert.ok(['OUT', '1B', '2B', '3B', 'HR'].includes(h.res));
    seen.add(h.res);
  }
  assert.ok(seen.has('HR') && seen.has('OUT') && seen.has('1B'));
  // 구장 크기가 작으면 홈런이 늘어난다(가명 구장 크기 반영)
  const hrs = (dims) => {
    real.enginePark({ dims, wall: 3 });
    const r = core.rng.createRng(9);
    let n = 0;
    for (let i = 0; i < 600; i++) if (real.bipJudge(0.9, 0.8, 0.6, 0.5, K, () => r.next(), () => r.normal(0, 1)).res === 'HR') n++;
    return n;
  };
  assert.ok(hrs({ lf: 90, lcf: 100, cf: 108, rcf: 100, rf: 90 }) > hrs({ lf: 110, lcf: 125, cf: 132, rcf: 125, rf: 110 }));
});

test('경기 엔진: 내 선수 팀 경기만 끝까지 돌리고, 리그 평균 득점 범위·같은 시드 같은 결과', () => {
  const run = () => {
    const { engine, rng } = setup();
    const ids = league.clubs.map((c) => c.id);
    let runs = 0;
    for (let i = 0; i < 120; i++) {
      const r = engine.simGame(ids[i % 10], ids[(i + 1) % 10], { rng, playerTeam: ids[i % 10], playing: false, gameNo: i });
      runs += r.hs + r.as;
    }
    assert.equal(engine.simGame(ids[0], ids[1], { rng, playerTeam: ids[5] }), null, '내 팀 경기가 아니면 간이 계산으로 넘긴다');
    return runs / 240;
  };
  const a = run(), b = run();
  assert.equal(a, b);
  assert.ok(a > 3 && a < 6.5, '경기당 팀 득점 ' + a);
});

// 고교 3학년까지 돌리고 드래프트 → 입단(영구 결번이면 다른 번호)
async function toPro(flow, st) {
  let guard = 0;
  if (!st.player.typeFixed) flow.chooseType(st, st.player.role === 'TW' ? { B: st.player.recommendedType, P: st.player.recommendedPtype } : st.player.recommendedType);
  while (st.stage === 'hs') {
    const r = flow.step(st);
    if (r.kind === 'event') await resolveAuto(flow, st);
    assert.ok(++guard < 60);
  }
  assert.equal(st.stage, 'draft');
  const d = flow.runDraft(st);
  let n;
  if (d.needNumber) { const used = flow.retiredNumbers(st, d.team); n = [...Array(100).keys()].find((x) => !used.includes(x)); }
  flow.enterPro(st, n);
  return st;
}

test('경기 엔진: 시즌 성적(타자 wRC+·BABIP, 투수 ERA+·FIP·홀드·세이브·구종), 이벤트 상황 결과는 이벤트 결과 키 안에서', async () => {
  const cases = [
    { role: 'B', stats: { contact: 70, power: 65, speed: 60 }, position: 'SS' },
    { role: 'P', stats: { control: 75, stuff: 78, velo: 148 }, prole: 'SP' },
    { role: 'P', stats: { control: 75, stuff: 78, velo: 150 }, prole: 'CL' },
    { role: 'P', stats: { control: 70, stuff: 72, velo: 147 }, prole: 'SETUP' },
    { role: 'TW', stats: { contact: 65, power: 65, speed: 55, control: 65, stuff: 66, velo: 150 }, prole: 'SP', position: 'RF' }
  ];
  for (const c of cases) {
    const { adapter, rng } = setup(3);
    const player = { role: c.role, name: '가나', stats: c.stats, skills: [], position: c.position, prole: c.prole,
      pitches: c.role === 'B' ? undefined : [{ id: 'ff', lv: 60 }, { id: 'sl', lv: 55 }, { id: 'ch', lv: 50 }] };
    adapter.newSeason();
    let rest = 0;
    for (let i = 0; i < 100; i++) {
      const ctx = { rng, player, playerTeam: 'c01', playing: true, gameNo: i, rest };
      const r = adapter.simGame(i % 2 ? 'c01' : 'c02', i % 2 ? 'c02' : 'c01', ctx);
      rest = r && r.me && r.me.pitched && c.role === 'P' ? rest + 1 : 0;
    }
    const line = adapter.seasonLine();
    if (c.role !== 'P') { assert.ok(line.bat.pa > 200, 'pa'); assert.equal(typeof line.bat.wrcPlus, 'number'); assert.equal(typeof line.bat.war, 'number'); }
    if (c.role !== 'B') {
      assert.ok(line.pit.outs > 30, c.prole + ' outs ' + line.pit.outs);
      assert.equal(typeof line.pit.eraPlus, 'number'); assert.equal(typeof line.pit.fip, 'number');
      const mix = core.records.pitchMix(line.pitches);
      assert.ok(mix.length >= 2 && mix.every((x) => ['ff', 'sl', 'ch'].includes(x.id) && x.velo > 100), JSON.stringify(mix));
      if (c.prole === 'SP') assert.ok(line.pit.gs > 10, 'SP gs');
      if (c.prole === 'CL') assert.ok(line.pit.sv + line.pit.bs > 5 && line.pit.gs === 0, 'CL sv ' + line.pit.sv);
      if (c.prole === 'SETUP') assert.ok(line.pit.hld + line.pit.bs > 3 && line.pit.gs === 0, 'SETUP hld ' + line.pit.hld);
    }
    assert.equal(line.parts.length, 1); assert.equal(line.parts[0].team, 'c01');
    // 중간 저장·복원: 숫자만 받아들인다
    const saved = adapter.seasonState();
    adapter.restoreSeason(JSON.parse(JSON.stringify(saved)));
    assert.deepEqual(adapter.seasonState(), saved);
    adapter.restoreSeason({ parts: [{ team: 'c01', bat: { pa: '9', h: -1, __proto__x: 1 }, pitches: { zz: { n: 3 } } }, { team: 'zz' }], env: null });
    const bad = adapter.seasonState();
    assert.equal(bad.parts.length, 1); assert.equal(bad.parts[0].bat.pa, 0); assert.equal(bad.parts[0].bat.h, 0);
    assert.deepEqual(bad.parts[0].pitches, {});
    for (const ev of events.events.filter((e) => e.kind === 'play' && (e.when.role === c.role || (c.role === 'TW' && e.when.role)))) {
      for (let i = 0; i < 20; i++) {
        const o = await adapter.playMoment({ rng, player, playerTeam: 'c01', event: ev });
        assert.ok(Object.prototype.hasOwnProperty.call(ev.outcomes, o), ev.id + ' ' + o);
      }
    }
  }
});

test('진행 흐름: 선수 만들기 → 고교 3학년 → 드래프트 → 정규시즌 → 가을야구 → 시즌 결산(기록실 한 줄), 단계마다 저장·복원', async () => {
  for (const role of ['B', 'P', 'TW']) {
    const { flow } = setup();
    let st = flow.newCareer({ name: ' <img src=x> 새싹  ', role, position: 'CF', prole: role === 'P' ? 'CL' : 'SP', number: 99, look: { skin: 1, hair: 2, hairColor: 0, beard: 3, eyes: 2 }, seed: 77 });
    assert.equal(st.player.name, 'img srcx 새싹');
    assert.equal(st.stage, 'hs'); assert.equal(st.player.age, tuning.start.age); assert.equal(st.player.teamId, null);
    flow.chooseType(st, role === 'TW' ? { B: st.player.recommendedType, P: st.player.recommendedPtype } : st.player.recommendedType);
    // 고교: 학년마다 이벤트 1~2개 + 직접 플레이 1회
    let grades = 0, plays = 0, hsEvents = 0, guard = 0;
    while (st.stage === 'hs') {
      const r = flow.step(st);
      if (r.kind === 'event') {
        const ev = flow.eventById(r.pending.id);
        assert.ok(ev.phases.includes('hs'));
        if (ev.kind === 'play') plays++; else hsEvents++;
        await resolveAuto(flow, st);
      }
      if (r.kind === 'hsGrade' || r.kind === 'hsEnd') { grades++; assert.ok(r.line.perf >= 0 && r.line.perf <= 1); }
      st = flow.load(flow.save(st)); assert.ok(st, '고교 저장·복원');
      assert.ok(++guard < 40);
    }
    assert.equal(grades, tuning.hs.grades); assert.equal(plays, tuning.hs.grades);
    assert.ok(hsEvents >= tuning.hs.grades * tuning.hs.events.min && hsEvents <= tuning.hs.grades * tuning.hs.events.max);
    assert.equal(st.player.age, tuning.start.age + 3);
    assert.equal(st.hs.lines.length, 3);
    const d = flow.runDraft(st);
    assert.ok(league.clubs.some((c) => c.id === d.team));
    assert.deepEqual(flow.runDraft(st), d, '드래프트는 한 번만');
    st = flow.load(flow.save(st));
    const used = flow.retiredNumbers(st, d.team);
    assert.equal(used.length, tuning.draft.presetRetired);
    assert.throws(() => flow.enterPro(st, used[0]), '영구 결번은 고를 수 없다');
    flow.enterPro(st, [...Array(100).keys()].find((x) => !used.includes(x)));
    assert.equal(st.stage, 'pro'); assert.equal(st.player.teamId, d.team); assert.equal(st.player.history[0].how, 'draft');
    if (role !== 'B') assert.ok(tuning.pitchRoles.some((r) => r.id === st.player.prole));
    if (role === 'TW') assert.ok(['SP', 'OP'].includes(st.player.prole));
    let evs = 0, steps = 0;
    for (;;) {
      const r = flow.step(st, 25);
      if (r.kind === 'event') { const x = await resolveAuto(flow, st); assert.ok(x && x.event); evs++; }
      if (r.kind === 'seasonEnd') break;
      st = flow.load(flow.save(st));
      assert.ok(st, '저장·복원 실패');
      assert.ok(++steps < 400);
    }
    assert.ok(evs >= 1, '이벤트 카드가 한 번 이상 나온다');
    const age0 = st.player.age;
    const res = flow.finishSeason(st);
    assert.equal(st.records.length, 1);
    const row = st.records[0];
    assert.equal(row.season, 1); assert.equal(row.team, d.team);
    if (role !== 'P') assert.ok(row.bat.pa > 0 && typeof row.bat.avg === 'number' && typeof row.bat.babip === 'number' && typeof row.bat.wrcPlus === 'number');
    if (role !== 'B') assert.ok(row.pit.g > 0 && typeof row.pit.era === 'number' && typeof row.pit.fip === 'number' && Object.keys(row.pitches).length >= 1);
    assert.ok(row.parts.length >= 1);
    assert.equal(st.seasonNo, 2);
    assert.equal(st.player.age, age0 + 1);
    assert.ok(res.row && typeof res.applied === 'object' && res.rank >= 1 && res.rank <= 10);
    st = flow.load(flow.save(st));
    assert.equal(st.records.length, 1);
  }
});

test('해외 진출: 진출 예약 → 시즌 끝나고 이동 → 해외 시즌(간이 기록, 리그 표시) → 복귀, 저장·복원', async () => {
  for (const role of ['B', 'P']) {
    const { flow } = setup();
    let st = flow.newCareer({ name: '바다', role, position: 'SS', prole: 'SP', number: 7, seed: 31 });
    flow.chooseType(st, st.player.recommendedType);
    let guard = 0;
    while (st.stage === 'hs') { const r = flow.step(st); if (r.kind === 'event') await resolveAuto(flow, st); assert.ok(++guard < 40); }
    const d = flow.runDraft(st);
    const used = flow.retiredNumbers(st, d.team);
    flow.enterPro(st, [...Array(100).keys()].find((x) => !used.includes(x)));
    const play = async () => { let n = 0; for (;;) { const r = flow.step(st, 200); if (r.kind === 'event') { await resolveAuto(flow, st); if (st.season.pending) await flow.resolvePending(st, 'no'); }   // 포지션·진출 카드는 선택이 있어야 닫힌다
      if (r.kind === 'seasonEnd') return; assert.ok(++n < 400); } };
    await play();
    // 해외 주전이 될 만큼 능력치를 올려 둔다(검사용)
    for (const k of Object.keys(st.player.stats)) st.player.stats[k] = k === 'velo' ? 156 : 92;
    st.player.moving = { to: 'jp', season: st.seasonNo };
    const r1 = flow.finishSeason(st);
    assert.equal(r1.moved.to, 'jp');
    assert.equal(st.player.abroad.league, 'jp'); assert.equal(st.player.abroad.from, d.team);
    assert.equal(st.player.history[st.player.history.length - 1].how, 'abroad');
    st = flow.load(flow.save(st));
    assert.equal(st.player.abroad.league, 'jp', '해외 상태 저장·복원');
    await play();
    assert.equal(st.season.abroad, 'jp');
    st = flow.load(flow.save(st));
    const r2 = flow.finishSeason(st);
    assert.ok(r2.abroad);
    const row = st.records[st.records.length - 1];
    assert.equal(row.league, 'jp'); assert.equal(row.team, null);
    if (role === 'B') assert.ok(row.bat.pa > 300 && typeof row.bat.avg === 'number' && typeof row.bat.wrcPlus === 'number');
    else assert.ok(row.pit.g > 0 && typeof row.pit.era === 'number' && Object.keys(row.pitches).length >= 2);
    st = flow.load(flow.save(st));
    assert.equal(st.records[st.records.length - 1].league, 'jp', '기록 리그 저장·복원');
    st.player.moving = { to: 'home', season: st.seasonNo };
    await play();
    const r3 = flow.finishSeason(st);
    assert.equal(r3.moved.to, 'home');
    assert.ok(!st.player.abroad);
    assert.ok(league.clubs.some((c) => c.id === st.player.teamId));
    assert.equal(st.player.history[st.player.history.length - 1].how, 'return');
    assert.ok(!flow.retiredNumbers(st, st.player.teamId).includes(st.player.number), '복귀 팀 영구 결번과 안 겹침');
    st = flow.load(flow.save(st));
    await play();
    assert.ok(!st.season.abroad, '복귀 뒤 국내 시즌');
  }
});

test('진행 흐름: 저장 값 검증(금지 키·크기·잘못된 값은 거부하거나 고친다)', async () => {
  const { flow } = setup();
  const hs = flow.newCareer({ name: '가', role: 'B', seed: 2 });
  assert.ok(flow.load(flow.save(hs)));
  const st = await toPro(flow, flow.newCareer({ name: '가', role: 'P', seed: 2 }));
  const good = flow.save(st);
  assert.ok(flow.load(good));
  assert.equal(flow.load('{"v":2,"__proto__":{"x":1}}'), null);
  assert.equal(flow.load('{"v":1,"player":{}}'), null, '1단계 저장은 새로 시작');
  assert.equal(flow.load('not json'), null);
  assert.equal(flow.load('x'.repeat(tuning.save.maxBytes + 1)), null);
  const bad = JSON.parse(good);
  bad.player.teamId = 'zz';
  assert.equal(flow.load(JSON.stringify(bad)), null);
  const noPitch = JSON.parse(good);
  noPitch.player.pitches = [{ id: 'zz', lv: 50 }];
  assert.equal(flow.load(JSON.stringify(noPitch)), null, '구종이 하나도 없으면 거부');
  const odd = JSON.parse(good);
  odd.player.name = '<script>';
  odd.player.skills = ['sk01', 'nope'];
  odd.player.pitches = odd.player.pitches.concat([{ id: 'ff', lv: 99 }, { id: 'kn', lv: 500 }]);
  odd.player.prole = 'boss';
  odd.player.number = 300;
  odd.status.fame = 9999;
  odd.season.results = [[0, 1, 3]];
  odd.retired = { c01: [5, 'x', 200], zz: [1] };
  const fixed = flow.load(JSON.stringify(odd));
  assert.equal(fixed.player.name, 'script');
  assert.deepEqual(fixed.player.skills, ['sk01']);
  assert.equal(new Set(fixed.player.pitches.map((x) => x.id)).size, fixed.player.pitches.length, '구종 중복 없음');
  assert.ok(fixed.player.pitches.length <= tuning.pitches.max && fixed.player.pitches.every((x) => x.lv <= tuning.pitches.lvCap));
  // 시즌을 처음부터 다시 열면 보직을 새로 배정하므로 희망 보직 또는 한 단계 아래 보직
  assert.ok([fixed.player.prefRole, tuning.roleAssign.fallback[fixed.player.prefRole]].includes(fixed.player.prole));
  assert.equal(fixed.player.number, 0);
  assert.equal(fixed.status.fame, tuning.events.statusInit.fame);
  assert.equal(fixed.season.day, 0, '잘못된 시즌 기록은 그 시즌을 처음부터');
  assert.deepEqual(fixed.retired, { c01: [5] });
});

test('회귀: 성장 방향은 직접 골라야 정해진다(추천 자동 적용 없음)', () => {
  for (const role of ['B', 'P', 'TW']) {
    const { flow } = setup(4);
    const st = flow.newCareer({ name: '가', role, seed: 4 });
    assert.equal(st.player.typeFixed, false);
    assert.throws(() => flow.step(st), /성장 방향/, '고르기 전엔 진행 안 됨');
    const again = flow.load(flow.save(st));
    assert.equal(again.player.typeFixed, false, '저장·복원해도 미확정 그대로');
    assert.throws(() => flow.chooseType(st, role === 'TW' ? { B: st.player.recommendedType } : null), RangeError, '빈 선택으로 추천이 들어가지 않음');
    assert.equal(st.player.typeFixed, false);
  }
});

// 고교 시즌을 돌려 직접 플레이 이벤트가 걸린 상태를 만든다
async function toPlay(flow, role, seed) {
  const st = flow.newCareer({ name: '가', role, prole: 'SP', seed });
  flow.chooseType(st, role === 'TW' ? { B: st.player.recommendedType, P: st.player.recommendedPtype } : st.player.recommendedType);
  for (let i = 0; i < 40; i++) {
    const r = flow.step(st);
    if (r.kind === 'event') {
      const ev = flow.eventById(r.pending.id);
      if (ev.kind === 'play') return { st, ev };
      await resolveAuto(flow, st);
    }
  }
  throw new Error('플레이 이벤트 없음');
}

test('직접 플레이: 타석(공 보기·스윙 타이밍)과 마운드(구종·조준) 판정, 결과는 이벤트 결과표 안', async () => {
  const counts = {};
  for (const role of ['B', 'P']) {
    for (let seed = 1; seed <= 12; seed++) {
      const { flow } = setup(seed);
      const { st, ev } = await toPlay(flow, role, seed);
      const lv = flow.liveMoment(st);
      assert.ok(lv, ev.id);
      assert.equal(lv.side, role);
      let guard = 0;
      while (!lv.done && guard++ < 200) {
        if (role === 'B') {
          const p = lv.next();
          assert.ok(p.D > 0.3 && p.D < 0.7 && p.velo > 90 && typeof p.zone === 'boolean');
          const r = (guard % 3) ? lv.take() : lv.swing(0);
          assert.ok(['ball', 'strike', 'whiff', 'foul', 'inplay'].includes(r.kind));
          counts[r.kind] = (counts[r.kind] || 0) + 1;
        } else {
          const id = lv.pitches[guard % lv.pitches.length].id;
          const r = lv.pitch(id, { x: (guard % 5 - 2) * 0.2, y: 0.4 + (guard % 3) * 0.3 });
          assert.equal(r.pitch.id, id);
          counts['P' + r.kind] = (counts['P' + r.kind] || 0) + 1;
        }
        assert.ok(lv.balls <= 3 && lv.strikes <= 2);
      }
      assert.ok(lv.done && Object.prototype.hasOwnProperty.call(ev.outcomes, lv.outcome), ev.id + ' ' + lv.outcome);
      lv.commit();
      const res = await flow.resolvePending(st, lv.outcome);
      assert.equal(res.outcome, lv.outcome, '직접 플레이 결과를 그대로 쓴다');
      assert.equal(st.hs.pending, null);
    }
  }
  assert.ok(counts.ball && counts.strike, '공 보기: 볼과 스트라이크');
  assert.ok(counts.inplay || counts.foul || counts.whiff, '스윙 판정');
  assert.ok(counts.Pball && (counts.Pstrike || counts.Pwhiff || counts.Pfoul || counts.Pinplay), '투구 판정');
});

test('직접 플레이 화면: 다음 공 → 도착 순간 SWING!, 늦게 두면 공 보기, 구종·조준 투구, 자동 진행, 결과 확인', async () => {
  for (const role of ['B', 'P']) {
    const { flow } = setup(3);
    const { st, ev } = await toPlay(flow, role, 3);
    const lv = flow.liveMoment(st);
    const { app, document, find } = fakeDom({});
    const ns = [];
    document.createElementNS = (n, t) => { const e = document.createElement(t); ns.push(n); return e; };
    let t = 0; const frames = [];
    let done = null;
    Play.mount(app, { doc: document, live: lv, tuning, now: () => t, raf: (f) => frames.push(f), onDone: (o) => { done = o; } });
    const btn = (act) => find(app, (n) => n.tag === 'button' && n.attrs['data-act'] === act);
    const anyAct = (re) => find(app, (n) => re.test(n.attrs['data-act'] || ''));
    assert.ok(ns.length && ns.every((n) => n === 'http://www.w3.org/2000/svg'), '존은 SVG');
    assert.ok(find(app, (n) => /count/.test(n.className)) && find(app, (n) => n.className === 'bases'), '볼카운트·주자');
    if (role === 'B') {
      assert.ok(btn('swing').disabled, '공이 오기 전엔 SWING! 꺼짐');
      btn('next-pitch').fire('click');
      assert.ok(!btn('swing').disabled, '공이 날아오는 동안 SWING! 켜짐');
      assert.equal(lv.last, null);
      frames.length = 0;
      t = 1000 * 0.5 * tuning.engine.live.slow; // 화면 시작 시각 0에서 대략 도착 순간
      btn('swing').fire('click');
      assert.ok(lv.last && ['ball', 'strike', 'whiff', 'foul', 'inplay'].includes(lv.last.kind));
      if (!lv.done) {
        // 이번엔 스윙하지 않고 시간이 지나면 공 보기로 처리
        btn('next-pitch').fire('click');
        const p0 = lv.last;
        t += 5000;
        while (frames.length) frames.shift()();
        assert.notEqual(lv.last, p0);
        assert.ok(['ball', 'strike'].includes(lv.last.kind), '스윙 없이 지나가면 공 보기');
      }
    } else {
      const ids = lv.pitches.map((x) => x.id);
      assert.ok(btn('pt-' + ids[ids.length - 1]) && btn('throw'));
      btn('pt-' + ids[ids.length - 1]).fire('click');
      anyAct(/^aim-1-1$/).fire('click');
      assert.ok(/ready/.test(btn('throw').className), '조준하면 투구 버튼 깜빡임');
      btn('throw').fire('click');
      assert.equal(lv.last.pitch.id, ids[ids.length - 1]);
    }
    if (!lv.done) btn('play-auto').fire('click');
    assert.ok(lv.done && btn('play-done'));
    assert.ok(/./.test(find(app, (n) => n.className === 'big-result').textContent));
    btn('play-done').fire('click');
    assert.ok(Object.prototype.hasOwnProperty.call(ev.outcomes, done), String(done));
  }
});

// ---- 빌드된 배포판을 간이 DOM으로 끝까지 눌러 본다(헤드리스 브라우저 대신) ----
function tuningOf(ctx) { return JSON.parse(ctx.document.getElementById('career-tuning').textContent); }
function fakeDom(blobs) {
  const listeners = new WeakMap();
  function node(tag) {
    const n = {
      tag, children: [], style: {}, attrs: {}, className: '', value: '', _text: '', parent: null,
      get firstChild() { return this.children[0] || null; },
      get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
      set textContent(v) { this._text = String(v); this.children = []; },
      appendChild(c) { c.parent = this; this.children.push(c); return c; },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
      addEventListener(type, fn) { const m = listeners.get(this) || {}; (m[type] = m[type] || []).push(fn); listeners.set(this, m); },
      fire(type) { ((listeners.get(this) || {})[type] || []).forEach((f) => f({ target: this })); },
      querySelector(sel) { const m = sel.match(/^\[data-act="(.+)"\]$/); return m ? find(this, (x) => x !== this && x.attrs['data-act'] === m[1]) : null; }
    };
    return n;
  }
  const app = node('main');
  const document = {
    getElementById: (id) => (id === 'app' ? app : (Object.prototype.hasOwnProperty.call(blobs, id) ? { textContent: blobs[id] } : null)),
    createElement: (t) => node(t)
  };
  app.ownerDocument = document;
  const find = (n, pred) => { if (pred(n)) return n; for (const c of n.children) { const f = find(c, pred); if (f) return f; } return null; };
  return { app, document, find };
}

test('배포판: 빌드 결과에서 선수 만들기부터 기록실 한 줄까지 화면으로 진행, 오류 0', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'alias', 'index.html'), 'utf8');
  for (const s of skillDoc.skills) assert.ok(!('label' in s) && !('name' in s));
  assert.ok(!/"label":/.test(html.match(/id="career-skills">([\s\S]*?)<\/script>/)[1]), '기술 이름 없음');
  const blobs = Object.fromEntries([...html.matchAll(/<script type="application\/json" id="([^"]+)">([\s\S]*?)<\/script>/g)].map((m) => [m[1], m[2]]));
  const codes = [...html.matchAll(/<script>\n?([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const { app, document, find } = fakeDom(blobs);
  const errors = [];
  const queue = [];
  const store = new Map();
  const ctx = {
    document, navigator: {}, location: { protocol: 'file:' },
    console: { log() {}, warn: (...a) => errors.push(a.join(' ')), error: (...a) => errors.push(a.join(' ')) },
    setTimeout: (fn) => { queue.push(fn); return queue.length; },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    Date: class FixtureDate extends Date { static now() { return 77; } }, Math, JSON, TextEncoder, Promise
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const code of codes) vm.runInContext(code, ctx);
  assert.equal(app.attrs['data-ready'], 'ok', app.textContent);
  assert.equal(ctx.SigAlias.version, '2.3');
  const btn = (act) => find(app, (n) => n.tag === 'button' && n.attrs['data-act'] === act);
  let choiceSeen = 0, trainingMenuSeen = 0;
  // 이벤트 넘기기: 선택 이벤트면 첫 선택지(예), 아니면 결과만 보기. 선택 이벤트는 그림과 선택지 2~3개가 있다.
  const passEv = async () => {
    if (btn('event-go')) return press('event-go');
    const cs = [];
    (function walk(n) { if (n.tag === 'button' && /^choice-/.test(n.attrs['data-act'] || '')) cs.push(n); (n.children || []).forEach(walk); })(app);
    assert.ok(cs.length >= 2 && cs.length <= 3, '선택지 ' + cs.length);
    assert.ok(find(app, (n) => /^scene-/.test(n.attrs['data-art'] || '')), '이벤트 그림');
    if (btn('choice-n9-training-menu')) {
      const original = cs.map(n => n.attrs['data-act']);
      assert.equal(original.length, 3, '기존 두 선택지 + 집중훈련 메뉴');
      const st = ctx.SigAlias.app.state(), pending = (st.stage === 'hs' ? st.hs : st.season).pending;
      const rng = JSON.stringify(st.rng);
      await press('choice-n9-training-menu');
      assert.equal(app.attrs['data-view'], 'event', '집중훈련 메뉴만 열고 이벤트 미확정');
      assert.ok(btn('choice-n9stat_acceleration') && btn('choice-n9stat_catching') && btn('choice-n9stat_throwPower'), '야수 집중훈련 항목');
      assert.ok(!btn('choice-n9stat_pickoff'), '투수 전용 항목 제외');
      await press('training-menu-back');
      assert.ok(original.every(act => btn(act)), '기존 선택지 복원');
      assert.equal((st.stage === 'hs' ? st.hs : st.season).pending, pending, '뒤로가기는 이벤트 미소비');
      assert.equal(JSON.stringify(st.rng), rng, '메뉴 선택은 난수 미소비');
      trainingMenuSeen++;
    }
    choiceSeen++;
    await press(cs[0].attrs['data-act']);
    assert.ok(/선택: /.test(app.textContent), '고른 선택지 표시');
  };
  const press = async (act) => { const b = btn(act); assert.ok(b, '버튼 없음: ' + act + ' / 화면 ' + app.attrs['data-view']); b.fire('click'); for (let i = 0; i < 5; i++) await null; while (queue.length) { queue.shift()(); for (let i = 0; i < 5; i++) await null; } };

  assert.equal(app.attrs['data-view'], 'start');
  // 투타 겸업 만들기 화면: 선발 보직만, 포지션·외모·등번호
  await press('role-TW');
  assert.equal(app.attrs['data-view'], 'make');
  assert.ok(btn('prole-SP') && btn('prole-OP') && !btn('prole-CL'), '투타 겸업은 선발만');
  assert.ok(btn('pos-RF'));
  assert.ok(btn('throws-L') && btn('bats-S') && btn('arm-under') && btn('arm-three'), '투타 겸업: 던지는 손·타석·투구 폼');
  assert.ok(!btn('form-custom'), '가명판에는 고유 폼 커스터마이징 없음');
  await press('back');
  find(app, (n) => n.attrs['data-act'] === 'name').value = '새싹';
  await press('role-B');
  assert.equal(app.attrs['data-view'], 'make');
  assert.ok(!btn('prole-SP'), '타자는 보직 없음');
  await press('pos-CF');
  assert.ok(btn('bats-S') && !btn('throws-L') && !btn('arm-over'), '타자는 타석 방향만');
  await press('bats-S');
  await press('look-skin'); await press('look-beard'); await press('look-hair-prev');
  find(app, (n) => n.attrs['data-act'] === 'number').value = '150';
  await press('make-go');
  assert.equal(app.attrs['data-view'], 'make', '잘못된 등번호는 다시');
  find(app, (n) => n.attrs['data-act'] === 'number').value = '27';
  await press('make-go');
  assert.equal(app.attrs['data-view'], 'type');
  assert.equal(ctx.SigAlias.app.state().player.bats, 'S', '고른 타석 방향 저장');
  assert.ok(/양타/.test(app.textContent), '선수 정보에 타석 방향');
  assert.ok(/\(추천\)/.test(app.textContent));
  // 회귀: 추천은 표시만. 고르기 전엔 확정 버튼이 꺼져 있고, 눌러도 정해지지 않는다
  assert.ok(btn('type-go').disabled, '고르기 전 확정 꺼짐');
  await press('type-go');
  assert.equal(app.attrs['data-view'], 'type');
  assert.equal(ctx.SigAlias.app.state().player.typeFixed, false, '추천이 자동으로 정해지지 않음');
  const rec = ctx.SigAlias.app.state().player.recommendedType;
  const other = tuningOf(ctx).types.B.map((t) => t.id).find((id) => id !== rec);
  await press('type-' + other);
  assert.equal(app.attrs['data-view'], 'type', '고르기만 해서는 넘어가지 않음');
  assert.equal(btn('type-' + other).attrs['aria-pressed'], 'true');
  assert.equal(ctx.SigAlias.app.state().player.typeFixed, false);
  await press('type-go');
  assert.equal(app.attrs['data-view'], 'home');
  assert.equal(ctx.SigAlias.app.state().player.type, other, '고른 방향(추천 아님)으로 확정');
  const me = ctx.SigAlias.app.state().player;
  assert.equal(me.position, 'CF'); assert.equal(me.number, 27); assert.equal(me.look.skin, 1); assert.equal(me.look.beard, 1);
  assert.ok(store.has('sig-alias:career'), '어댑터 저장 키로 저장');
  // 고교 3학년 → 드래프트 → 입단
  let hsGuard = 0, grades = 0, played = 0;
  while (app.attrs['data-view'] !== 'draft' && hsGuard++ < 60) {
    const v = app.attrs['data-view'];
    if (v === 'event' && btn('event-play') && !played) {
      // 직접 플레이: 본게임 화면 구성(볼카운트·주자·존·SWING!/투구) → 자동 진행 → 결과 확인
      played++;
      await press('event-play');
      assert.equal(app.attrs['data-view'], 'play');
      assert.ok(btn('swing') || btn('throw'));
      assert.ok(/btn/.test(btn('play-auto').className));
      await press('play-auto');
      await press('play-done');
      assert.equal(app.attrs['data-view'], 'eventResult');
      assert.ok(/결과:/.test(app.textContent));
      await press('event-next');
    } else if (v === 'event') { await passEv(); assert.equal(app.attrs['data-view'], 'eventResult'); await press('event-next'); }
    else if (v === 'grade') { grades++; await press('grade-next'); }
    else if (v === 'home') await press('play');
    else assert.fail('예상 밖 화면 ' + v + ': ' + app.textContent);
  }
  assert.equal(grades, 3);
  assert.equal(played, 1, '고교 직접 플레이 1회 화면으로');
  assert.ok(choiceSeen >= 1, '고교 선택 이벤트');
  await press('draft-go');
  assert.ok(/지명|육성 선수/.test(app.textContent));
  const numIn = find(app, (n) => n.attrs['data-act'] === 'number');
  if (numIn) numIn.value = String([...Array(100).keys()].find((x) => !ctx.SigAlias.flow.retiredNumbers(ctx.SigAlias.app.state(), ctx.SigAlias.app.state().draft.team).includes(x)));
  await press('enter');
  assert.equal(app.attrs['data-view'], 'home');
  assert.equal(ctx.SigAlias.app.state().stage, 'pro');
  let guard = 0, cards = 0;
  while (app.attrs['data-view'] !== 'seasonEnd' && guard++ < 300) {
    const v = app.attrs['data-view'];
    if (v === 'event') { cards++; await passEv(); assert.equal(app.attrs['data-view'], 'eventResult'); await press('event-next'); }
    else if (v === 'home') await press(btn('finish') ? 'finish' : 'play');
    else assert.fail('예상 밖 화면 ' + v + ': ' + app.textContent);
  }
  assert.equal(app.attrs['data-view'], 'seasonEnd');
  assert.ok(cards >= 1, '이벤트 카드');
  // 결산: 프로필·오버롤 크게, 순위 리액션 컷씬, 5위 이내 가을야구 문구, 첫 시즌은 비교 없음
  const ranks = [];
  const seCheck = (first) => {
    const st = ctx.SigAlias.app.state();
    const cut = find(app, (n) => /\bcut\b/.test(n.className || ''));
    assert.ok(cut, '리액션 컷씬');
    const rank = Number(cut.attrs['data-rank']);
    assert.ok(rank >= 1 && rank <= 10);
    assert.ok(find(cut, (n) => /^scene-/.test(n.attrs['data-art'] || '')), '컷씬 그림');
    assert.ok(find(app, (n) => /\bovr-big\b/.test(n.className || '')), '오버롤 크게');
    assert.ok(find(app, (n) => /\bportrait\b/.test(n.className || '') || /portrait/.test(n.attrs['data-art'] || '')), '프로필 사진');
    assert.equal(!!find(app, (n) => n.attrs['data-act'] === 'fall-banner'), rank <= 5, '가을야구 문구는 5위 이내만');
    if (rank <= 5) assert.ok(/가을야구 진출!!/.test(app.textContent));
    assert.equal(/비교할 전년 기록이 없어요/.test(app.textContent), first);
    const marks = [];
    (function walk(n) { if (n.tag === 'small' && /\b(up|down|same)\b/.test(n.className || '')) marks.push(n); (n.children || []).forEach(walk); })(app);
    ranks.push(rank);
    return { st, marks };
  };
  let se = seCheck(true);
  assert.ok(se.marks.some((n) => /\b(up|down|same)\b/.test(n.className)), '능력치·오버롤 증감 표시');
  await press('next-season');
  guard = 0;
  while (app.attrs['data-view'] !== 'seasonEnd' && guard++ < 300) {
    const v = app.attrs['data-view'];
    if (v === 'event') { await passEv(); await press('event-next'); }
    else if (v === 'home') await press(btn('finish') ? 'finish' : 'play');
    else assert.fail('예상 밖 화면 ' + v);
  }
  se = seCheck(false);
  const statMarks = se.marks.filter((n) => /^[+−]|±0/.test(n.textContent));
  assert.ok(statMarks.length >= 9, '전년 대비 시즌 성적 증감 ' + statMarks.length);
  assert.ok(se.marks.every((n) => (/\bup\b/.test(n.className) ? /^\+/.test(n.textContent) : /\bdown\b/.test(n.className) ? /^−/.test(n.textContent) : n.textContent === '±0')), '늘면 +, 줄면 −');
  assert.ok(se.marks.every((n) => n.textContent === '±0' || /\b(good|bad)\b/.test(n.className)), '증감 색은 좋아짐(빨강)·나빠짐(파랑)');
  await press('records');
  assert.equal(app.attrs['data-view'], 'records');
  const table = find(app, (n) => n.attrs['data-act'] === 'records-table');
  assert.ok(table, '기록실 표');
  const body = table.children.find((c) => c.tag === 'tbody');
  assert.equal(body.children.length, 2, '기록실 두 줄');
  assert.ok(find(app, (n) => /^totals-reg-/.test(n.attrs['data-act'] || '')), '통산 기록 합계(정규시즌)');
  await press('back');
  await press('career-tab-standings');
  assert.equal(app.attrs['data-view'], 'standings');
  assert.equal(find(app, (n) => n.tag === 'tbody').children.length, 10);
  // 다시 열면 저장에서 이어진다
  const again = fakeDom(blobs);
  const ctx2 = Object.assign({}, ctx, { document: again.document });
  ctx2.window = ctx2; ctx2.globalThis = ctx2;
  vm.createContext(ctx2);
  for (const code of codes) vm.runInContext(code, ctx2);
  assert.equal(again.app.attrs['data-view'], 'home');
  assert.equal(ctx2.SigAlias.app.state().records.length, 2);
  assert.ok(trainingMenuSeen >= 1, '집중훈련 메뉴 열기/뒤로가기 검증');
  assert.deepEqual(errors, []);
});

test('결산 컷씬 그림: 장면마다 SVG(외부 이미지 없음), 표정, 간이 DOM은 span', () => {
  const ART = require(C('ui/art.js'));
  const T = J('tuning.json');
  const mk = (tag) => ({ tag, attrs: {}, children: [], setAttribute(k, v) { this.attrs[k] = String(v); }, appendChild(c) { this.children.push(c); return c; } });
  const doc = { createElement: mk, createElementNS: (ns, t) => mk(t) };
  const look = { skin: 0, hair: 0, hairColor: 0, beard: 0, eyes: 0 };
  const all = (n, out = []) => { out.push(n); n.children.forEach((c) => all(c, out)); return out; };
  for (const kind of ['champ', 'top', 'fall', 'mid', 'low', 'last']) {
    assert.ok(ART.SCENES[kind], kind);
    const svg = ART.scene(doc, kind, look, T, { color: '#c33', mood: 'happy' });
    assert.equal(svg.tag, 'svg'); assert.equal(svg.attrs['data-art'], 'scene-' + kind);
    const nodes = all(svg);
    assert.ok(nodes.length > 20, kind + ' 그림 요소');
    assert.ok(!nodes.some((n) => n.tag === 'image' || /^https?:|^\/\//.test(n.attrs.href || n.attrs['xlink:href'] || '')), '외부 이미지 없음');
  }
  const h = JSON.stringify(ART.pixels(look, T, 'happy')), s = JSON.stringify(ART.pixels(look, T, 'sad')), n = JSON.stringify(ART.pixels(look, T));
  assert.notEqual(h, n); assert.notEqual(s, n); assert.notEqual(h, s);
  const fb = ART.scene({ createElement: mk }, 'nope', look, T, {});
  assert.equal(fb.tag, 'span'); assert.equal(fb.attrs['data-art'], 'scene-mid');
});

test('은퇴·커리어 저장: 강제 은퇴 → 은퇴식 → 통산 합계·우승 심벌 → 역대 선수 목록, 영구 결번은 새 커리어에서 못 고름', async () => {
  // 흐름: 1시즌 뛴 선수를 43세로 만들어 강제 은퇴
  const { flow } = setup();
  let st = flow.newCareer({ name: '노장', role: 'B', position: 'CF', number: 33, seed: 9 });
  flow.chooseType(st, st.player.recommendedType);
  while (st.stage === 'hs') { const r = flow.step(st); if (r.kind === 'event') await resolveAuto(flow, st); }
  const d = flow.runDraft(st), used = flow.retiredNumbers(st, d.team);
  flow.enterPro(st, used.includes(33) ? [...Array(100).keys()].find((x) => !used.includes(x)) : 33);
  for (let n = 0; ; n++) { const r = flow.step(st, 200); if (r.kind === 'event') await resolveAuto(flow, st); if (r.kind === 'seasonEnd') break; assert.ok(n < 400); }
  st.player.age = tuning.legacy.retire.minAge - 1; // 결산에서 한 살 먹어 minAge
  const res = flow.finishSeason(st);
  assert.equal(res.retire.can, true, 'minAge면 은퇴 가능');
  assert.equal(flow.canRetire(st).forced, false);
  st.player.age = tuning.legacy.retire.forcedAge;
  assert.equal(flow.canRetire(st).forced, true);
  flow.step(st, 1); // 시즌을 시작하면 그 시즌 안에서는 못 고른다
  assert.equal(flow.canRetire(st).can, false);
  st = flow.load(flow.save(Object.assign(st, { season: null, stage: 'pro' }))); // 시즌을 새로 시작한 상태로 복원
  assert.equal(flow.canRetire(st).forced, true);
  st.records[st.records.length - 1].champ = true;   // 우승 표시 검사용
  const champTeam = league.clubs.find((c) => c.id === st.records[st.records.length - 1].team).name;
  const saved = flow.save(st);

  // 화면: 저장된 커리어로 시작 → 은퇴식만 → 결산 → 저장 → 역대 선수
  const html = fs.readFileSync(path.join(ROOT, 'alias', 'index.html'), 'utf8');
  const blobs = Object.fromEntries([...html.matchAll(/<script type="application\/json" id="([^"]+)">([\s\S]*?)<\/script>/g)].map((m) => [m[1], m[2]]));
  const codes = [...html.matchAll(/<script>\n?([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const { app, document, find } = fakeDom(blobs);
  const errors = [], queue = [], store = new Map([['sig-alias:career', saved]]);
  const ctx = {
    document, navigator: {}, location: { protocol: 'file:' },
    console: { log() {}, warn: (...a) => errors.push(a.join(' ')), error: (...a) => errors.push(a.join(' ')) },
    setTimeout: (fn) => { queue.push(fn); return queue.length; },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    Date, Math, JSON, TextEncoder, Promise
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const code of codes) vm.runInContext(code, ctx);
  const btn = (act) => find(app, (n) => n.tag === 'button' && n.attrs['data-act'] === act);
  const press = async (act) => { const b = btn(act); assert.ok(b, '버튼 없음: ' + act + ' / 화면 ' + app.attrs['data-view']); b.fire('click'); for (let i = 0; i < 5; i++) await null; while (queue.length) { queue.shift()(); for (let i = 0; i < 5; i++) await null; } };
  assert.equal(app.attrs['data-view'], 'home');
  assert.ok(btn('retire-yes') && !btn('play'), '강제 은퇴면 은퇴식만');
  await press('retire-yes');
  assert.equal(app.attrs['data-view'], 'career');
  assert.ok(find(app, (n) => n.attrs['data-act'] === 'career-reg-B'), '통산 정규시즌 합계');
  assert.ok(/통산 기록 합계/.test(app.textContent));
  const cupRow = find(app, (n) => /trophy-row/.test(n.className || ''));
  assert.ok(cupRow && cupRow.attrs['data-league'] === 'kr', '국내 우승 한 줄');
  assert.equal(cupRow.children[0].textContent, '🏆', '심벌 하나');
  assert.equal(cupRow.children[1].textContent, '국내 우승 1회');
  assert.equal(cupRow.children[2].textContent, '1번째 시즌 ' + champTeam, '오른쪽에 우승 시즌·소속팀');
  await press('save-career');
  assert.ok(btn('save-career').disabled, '한 번 저장하면 저장됨');
  const lg = JSON.parse(store.get('sig-alias:career:legends'));
  assert.equal(lg.list.length, 1); assert.equal(lg.list[0].name, '노장');
  const cid = lg.list[0].cid;
  const recRaw = JSON.parse(store.get('sig-alias:career:legends:rec:' + cid));
  assert.equal(recRaw.rows.length, st.records.length, '시즌별 기록도 함께 저장');
  await press('legends');
  assert.equal(app.attrs['data-view'], 'legends');
  assert.ok(find(app, (n) => /legend/.test(n.className || '')));
  await press('legend-rec-' + cid);
  assert.equal(app.attrs['data-view'], 'records', '역대 선수 카드 → 시즌별 기록');
  assert.ok(/노장 기록실/.test(app.textContent));
  await press('back');
  assert.equal(app.attrs['data-view'], 'legends', '기록실에서 돌아가면 역대 선수로');
  await press('back');
  assert.equal(app.attrs['data-view'], 'career');
  // 다시 열어도 은퇴 상태 유지
  store.set('sig-alias:career', store.get('sig-alias:career'));
  await press('new-career');
  assert.equal(app.attrs['data-view'], 'start');
  assert.ok(btn('legends'), '시작 화면에서 역대 선수 보기');
  await press('legends');
  await press('legend-rec-' + cid);
  assert.equal(app.attrs['data-view'], 'records', '지금 선수가 없어도 역대 선수 기록실');
  { const tr = find(app, (n) => n.attrs && n.attrs['data-act'] === 'season-' + st.records[0].season); assert.ok(tr, '시즌 줄'); tr.fire('click'); for (let i = 0; i < 5; i++) await null; }
  assert.equal(app.attrs['data-view'], 'season', '역대 선수 시즌 상세');
  await press('back');
  await press('back');
  assert.equal(app.attrs['data-view'], 'legends');
  store.set('sig-alias:career:legends:rec:' + cid, '{"v":2,"role":"B","rows":"x"}');
  await press('back');
  await press('legends');
  await press('legend-rec-' + cid);
  assert.equal(app.attrs['data-view'], 'legends', '깨진 기록은 열지 않음');
  assert.ok(/읽지 못했어요/.test(app.textContent));
  assert.deepEqual(errors, []);

  // 영구 결번 목록(가짜 명예의 전당 선수) → 새 커리어 드래프트 팀에서 그 번호를 못 고른다
  const team = league.clubs[0].id;
  const fake = { v: 2, list: [{ name: '전설', role: 'B', number: 10, look: {}, team, teams: [team], leagues: [], seasons: 20, lastAge: 40, peakOvr: 95, champs: 3, war: 150, oneClub: true, hof: true, retiredNo: { team, number: 10 }, milestones: [], reg: { bat: {}, pit: {} }, post: { bat: {}, pit: {} } }] };
  const list = core.legacy.parseList(JSON.stringify(fake), tuning, league.clubs.map((c) => c.id));
  const st2 = flow.newCareer({ name: '후배', role: 'B', number: 10, seed: 3, retired: core.legacy.retiredMap(list, league.clubs.map((c) => c.id)) });
  assert.ok(flow.retiredNumbers(st2, team).includes(10));
  assert.ok(flow.load(flow.save(st2)).retired[team].includes(10), '영구 결번 저장·복원');
});

test('이적·기록실(H): 시즌 중 트레이드 → 팀별 분할(토탈), FA 이적, 정규시즌/가을야구 분리, 시즌 상세(팀별·구종 구속·구사율)', async () => {
  const { flow } = setup();
  const ids = league.clubs.map((c) => c.id);
  let st = flow.newCareer({ name: '떠돌이', role: 'P', prole: 'SP', number: 21, seed: 17 });
  flow.chooseType(st, st.player.recommendedType);
  while (st.stage === 'hs') { const r = flow.step(st); if (r.kind === 'event') await resolveAuto(flow, st); }
  const d = flow.runDraft(st), used = flow.retiredNumbers(st, d.team);
  flow.enterPro(st, used.includes(21) ? [...Array(100).keys()].find((x) => !used.includes(x)) : 21);
  for (const k of Object.keys(st.player.stats)) st.player.stats[k] = k === 'velo' ? 152 : 80; // 선발로 많이 던지게(검사용)
  // 시즌 절반쯤에서 트레이드 이벤트
  for (let n = 0; st.season.day < 70; n++) { const r = flow.step(st, 10); if (r.kind === 'event') await resolveAuto(flow, st); assert.ok(n < 200); }
  st.season.pending = { id: 'trade', phase: 'regular' };
  const tr = await flow.resolvePending(st);
  assert.ok(tr.log.trade && tr.log.trade !== d.team, '다른 팀으로');
  assert.equal(st.player.teamId, tr.log.trade);
  assert.equal(st.player.history[st.player.history.length - 1].how, 'trade');
  st = flow.load(flow.save(st));
  for (let n = 0; ; n++) { const r = flow.step(st, 200); if (r.kind === 'event') await resolveAuto(flow, st); if (r.kind === 'seasonEnd') break; assert.ok(n < 400); }
  const f1 = flow.finishSeason(st);
  const row = st.records[st.records.length - 1];
  assert.deepEqual(core.records.rowTeams(row), [d.team, tr.log.trade], '두 팀으로 나뉜 기록');
  // 연봉: 신인은 최저연봉, 시즌이 끝나면 매년 협상(제시액 ≤ 요구액)
  assert.equal(row.salary, tuning.salary.min); assert.equal(row.contract, 'rookie');
  assert.equal(f1.offer.kind, 'yearly'); assert.ok(f1.offer.club >= tuning.salary.min && f1.offer.ask >= f1.offer.club);
  assert.equal(f1.offer.arb, false, '연봉조정은 3시즌부터');
  const club1 = f1.offer.club;
  assert.equal(row.parts[0].pit.g + row.parts[1].pit.g, row.pit.g, '팀별 합 = 토탈');
  assert.ok(Object.keys(row.pitches).length >= 2);
  assert.equal(core.legacy.teamsOf(st.records).length, 2, '원클럽맨 아님');
  // FA: 시즌 끝 이동 → 다음 시즌 새 팀
  st.player.moving = { to: 'fa', season: st.seasonNo };
  st = flow.load(flow.save(st));
  assert.equal(st.player.moving.to, 'fa', 'FA 예약 저장·복원');
  assert.equal(st.offer.kind, 'yearly', '협상 제안 저장·복원'); assert.equal(st.offer.club, club1);
  for (let n = 0; ; n++) { const r = flow.step(st, 200); if (r.kind === 'event') await resolveAuto(flow, st); if (r.kind === 'seasonEnd') break; assert.ok(n < 400); }
  assert.equal(st.player.salary, club1, '고르지 않고 진행하면 구단 제시액'); assert.equal(st.player.contract.kind, 'yearly');
  const before = st.player.teamId, fr = flow.finishSeason(st);
  // v10 FA 시장: 시즌 끝엔 팀이 그대로이고, 원소속팀 포함 3~4개 구단 제안 중 하나를 고른다(억 단위)
  assert.equal(fr.moved.to, 'fa'); assert.equal(fr.moved.market, true); assert.equal(st.player.teamId, before);
  assert.equal(fr.offer.kind, 'fa'); assert.ok(fr.offer.moved); assert.ok(fr.offer.options.length >= 3 && fr.offer.options.length <= 4);
  assert.equal(fr.offer.options[0].team, before); assert.ok(fr.offer.options[0].home);
  assert.equal(new Set(fr.offer.options.map((x) => x.team)).size, fr.offer.options.length, '구단 중복 없음');
  assert.ok(fr.offer.options.every((x) => ids.includes(x.team) && x.perYear % 10000 === 0 && x.perYear >= 10000 && x.total === x.perYear * x.years + x.sign + x.inc && ['low', 'fair', 'over'].includes(x.tag)));
  assert.ok(new Set(fr.offer.options.map((x) => x.tag)).size >= 2, '헐값·적정가·오버페이가 섞임');
  st = flow.load(flow.save(st));
  assert.deepEqual(st.offer.options, fr.offer.options, 'FA 시장 제안 저장·복원');
  const lg = st.offer.options[1], dl = flow.negotiate(st, lg.id);
  assert.equal(st.player.teamId, lg.team); assert.notEqual(st.player.teamId, before); assert.equal(dl.moved, true);
  assert.equal(st.player.history[st.player.history.length - 1].how, 'fa');
  assert.equal(dl.years, lg.years); assert.equal(st.player.salary, lg.perYear); assert.equal(st.offer, null);
  assert.deepEqual([st.player.contract.kind, st.player.contract.start, st.player.contract.end], ['fa', st.seasonNo, st.seasonNo + lg.years - 1]);
  assert.equal(flow.facts(st).faReady, lg.years === 1, '계약 첫해엔 다시 FA 아님');
  const keepNo = st.seasonNo; st.seasonNo = st.player.contract.end;
  assert.equal(flow.facts(st).faReady, true, '계약 마지막 시즌에 다시 FA'); st.seasonNo = keepNo;
  // 가을야구 기록 한 줄을 넣어 둔다(분리 표 검사용)
  const last = st.records[st.records.length - 1];
  last.post.pit = core.records.pitBlock({ g: 2, gs: 2, outs: 34, w: 1, l: 1, er: 4, so: 12, bb: 3, h: 9, hr: 1 });
  st.offer = { kind: 'yearly', club: 9000, ask: 12000, prev: 8000, arb: true }; // 화면 검사용 협상(연봉조정은 3시즌 미만이라 복원 때 꺼짐)
  const saved = flow.save(st);

  const html = fs.readFileSync(path.join(ROOT, 'alias', 'index.html'), 'utf8');
  const blobs = Object.fromEntries([...html.matchAll(/<script type="application\/json" id="([^"]+)">([\s\S]*?)<\/script>/g)].map((m) => [m[1], m[2]]));
  const codes = [...html.matchAll(/<script>\n?([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const { app, document, find } = fakeDom(blobs);
  const errors = [], queue = [], store = new Map([['sig-alias:career', saved]]);
  const ctx = {
    document, navigator: {}, location: { protocol: 'file:' },
    console: { log() {}, warn: (...a) => errors.push(a.join(' ')), error: (...a) => errors.push(a.join(' ')) },
    setTimeout: (fn) => { queue.push(fn); return queue.length; },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    Date, Math, JSON, TextEncoder, Promise
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const code of codes) vm.runInContext(code, ctx);
  const byAct = (act) => find(app, (n) => n.attrs['data-act'] === act);
  const flush = async () => { for (let i = 0; i < 5; i++) await null; while (queue.length) { queue.shift()(); for (let i = 0; i < 5; i++) await null; } };
  const press = async (act) => { const b = byAct(act); assert.ok(b, '없음: ' + act + ' / 화면 ' + app.attrs['data-view']); b.fire('click'); await flush(); };
  const dc = byAct('deal-card');
  assert.ok(dc && /구단 제시 9,000만원/.test(dc.textContent) && /내 요구 1억 2,000만원/.test(dc.textContent), '홈에 연봉 협상 카드');
  assert.ok(byAct('deal-hold') && !byAct('deal-arb'), '연봉조정은 3시즌부터');
  await press('deal-hold');
  const done = byAct('deal-done');
  assert.ok(done && /다음 시즌 연봉 (9,000만원|1억 500만원)/.test(done.textContent), '버티기 결과(중간 금액 또는 제시액)');
  assert.ok(!byAct('deal-card'));
  await press('records');
  assert.equal(app.attrs['data-view'], 'records');
  const sal = byAct('salary-table');
  assert.ok(sal && /3,000만원/.test(sal.textContent) && /신인/.test(sal.textContent) && /통산 연봉/.test(app.textContent), '연도별 연봉 표');
  const tb = byAct('records-table');
  assert.ok(tb && /→/.test(tb.textContent) && /토탈/.test(tb.textContent), '이적 시즌은 A→B (토탈)');
  const heads = find(tb, (n) => n.tag === 'tr').children.map((c) => c.textContent);
  assert.deepEqual(heads.slice(4, 13), ['보직', '경기', '승', '패', '세이브', '홀드', '승률', '이닝', '피안타'], '개인 기록실 순서');
  for (const h of ['평균자책', '피홈런', '사사구', '탈삼진', 'WHIP', 'K/9', 'K/BB', 'FIP']) assert.ok(heads.includes(h), h);
  assert.ok(find(tb, (n) => n.tag === 'td' && n.className === 'key'), '선발 보직 핵심 칸 표시');
  assert.ok(!byAct('records-post-table'));
  await press('records-post');
  const pt = byAct('records-post-table');
  assert.ok(pt, '가을야구 표');
  assert.ok(/11 1\/3/.test(pt.textContent), '가을야구 이닝 11 1/3');
  assert.ok(!byAct('records-table'), '정규시즌 표는 따로');
  await press('records-reg');
  await press('season-' + row.season);
  assert.equal(app.attrs['data-view'], 'season');
  const parts = byAct('season-parts-P');
  assert.ok(parts && /토탈/.test(parts.textContent), '팀별 분할 + 토탈');
  assert.equal(find(parts, (n) => n.tag === 'tbody').children.length, 3);
  const mix = byAct('season-pitches');
  assert.ok(mix && /%/.test(mix.textContent) && /km\/h/.test(mix.textContent), '구종별 구사율·평균 구속');
  assert.ok(/\d+\.\d%/.test(mix.textContent), '구사율 소수 첫째 자리');
  await press('back');
  assert.equal(app.attrs['data-view'], 'records');
  assert.deepEqual(errors, []);
});

test('이벤트 상황: 아웃카운트·주자 배치가 이벤트마다 정한 범위에서 다양하게, 희생플라이는 희생타 결과', () => {
  const { engine, adapter } = setup(5);
  const team = adapter.teams()[0].id;
  const bat = { role: 'B', stats: { contact: 70, power: 60, speed: 60 }, skills: [] };
  const pit = { role: 'P', prole: 'CL', stats: { control: 60, stuff: 60, velo: 148 }, pitches: [{ id: 'ff', lv: 60 }], skills: [] };
  const ev = (id) => events.events.find((e) => e.id === id);
  function survey(id, player, n) {
    const rng = core.rng.createRng('sit-' + id), outs = new Set(), bases = new Set();
    for (let i = 0; i < n; i++) {
      const lv = engine.live({ rng, player, playerTeam: team, event: ev(id) });
      outs.add(lv.outs); bases.add(lv.bases().map(Number).join(''));
    }
    return { outs: [...outs].sort(), bases: [...bases].sort() };
  }
  const ph = survey('pinch_hit_9th', bat, 400);
  assert.deepEqual(ph.outs, [0, 1, 2]);
  assert.ok(ph.bases.length >= 7, '대타 주자 배치 ' + ph.bases.join(','));
  const bl = survey('bases_loaded_at_bat', bat, 200);
  assert.deepEqual(bl.outs, [0, 1, 2]); assert.deepEqual(bl.bases, ['111']);
  const rl = survey('relief_bases_loaded', pit, 200);
  assert.deepEqual(rl.outs, [0, 1, 2]); assert.deepEqual(rl.bases, ['111']);
  assert.ok(!ev('relief_bases_loaded').text.includes('무사'));
  const cs = survey('closing_save', pit, 300);
  assert.deepEqual(cs.outs, [0, 1]);
  assert.ok(cs.bases.includes('000') && cs.bases.every((b) => ['000', '100', '010'].includes(b)), cs.bases.join(','));
  const hs = survey('hs_big_at_bat', bat, 200);
  assert.ok(hs.bases.every((b) => ['010', '110'].includes(b)) && hs.bases.length === 2);
  // 희생플라이: 범타(out)가 아니라 sac, 점수는 플러스
  const rng = core.rng.createRng('sac'), c = {};
  for (let i = 0; i < 3000; i++) {
    const k = engine.playMoment({ rng, player: bat, playerTeam: team, event: ev('bases_loaded_at_bat') });
    assert.ok(Object.prototype.hasOwnProperty.call(ev('bases_loaded_at_bat').outcomes, k), k);
    c[k] = (c[k] || 0) + 1;
  }
  assert.ok(c.sac > 20, '희생플라이 ' + JSON.stringify(c));
  for (const id of ['pinch_hit_9th', 'bases_loaded_at_bat']) {
    const o = ev(id).outcomes.sac;
    assert.ok(o && Object.values(o).every((v) => v > 0), id + ' sac 보상');
  }
});

test('특성 슬롯: 종합 70·80·85 첫 도달마다 후보 3개 중 하나, 고유 기술은 최고 종합 90+ 또는 85+와 우승 경험', async () => {
  const sk = core.skills;
  assert.deepEqual(sk.traitThresholds(tuning), [70, 80, 85]);
  assert.deepEqual([60, 70, 79, 80, 85, 99].map((v) => sk.traitsEarned({ ovrPeak: v }, tuning)), [0, 1, 1, 2, 3, 3]);
  const on = (peak, everChamp) => ({ traitsOn: true, peak, everChamp });
  // 네 경우(사용자 12-13): 85 찍은 해 우승 / 우승 뒤 85 / 85 뒤 우승 / 우승 없이 90
  assert.equal(sk.canGrant(86, true, tuning, on(86, true)), true, '85 이상 찍은 시즌에 우승');
  assert.equal(sk.canGrant(85, false, tuning, on(85, true)), true, '예전에 우승, 이번에 85');
  assert.equal(sk.canGrant(78, true, tuning, on(87, true)), true, '예전에 85 찍고 이번에 우승(지금 종합은 떨어짐)');
  assert.equal(sk.canGrant(90, false, tuning, on(90, false)), true, '우승 없이 90');
  assert.equal(sk.canGrant(80, false, tuning, on(91, false)), true, '90 찍은 기록이면 지금 떨어져도');
  assert.equal(sk.canGrant(89, false, tuning, on(89, false)), false, '우승 없이 89');
  assert.equal(sk.canGrant(84, true, tuning, on(84, true)), false, '우승만으로는 안 됨');
  assert.equal(sk.canGrant(60, true, tuning, on(60, true)), false);
  assert.equal(sk.canGrant(75, false, tuning), true, '가명판(특성 없음)은 그대로');
  const mods = sk.traitMods('장타력이 늘어난다', 'B');
  assert.ok(Object.values(mods).every((v) => v > 0 && v <= 2));

  const POOL = ['가', '나', '다', '라', '마'].map((n) => ({ name: n, desc: n + ' 설명' }));
  const traits = { pool: () => POOL, mods: () => ({ contact: 1 }) };
  const real = makeReal();
  const engine = Engine.create({ real, tuning, league });
  const adapter = aliasAdapter.create({ league, skills: skillDoc, tuning, core, engine, traits });
  const flow = Flow.create({ core, adapter, tuning, events, traits });
  const plain = setup(3).flow;
  let st = flow.newCareer({ name: '가', role: 'B', position: 'SS', seed: 9 });
  assert.equal(plain.traitInfo(st).on, false, '특성 연결이 없으면 꺼짐');
  st.player.ovrPeak = 82;
  st.player.stats.contact = Math.min(st.player.stats.contact, 40);
  let info = flow.traitInfo(st);
  assert.equal(info.pending, 2); assert.equal(info.offer.length, 3);
  assert.equal(new Set(info.offer.map((t) => t.name)).size, 3);
  assert.deepEqual(flow.traitInfo(st).offer, info.offer, '다시 열어도 같은 후보');
  assert.equal(flow.pickTrait(st, 'X'), false);
  const first = info.offer[0].name;
  assert.equal(flow.pickTrait(st, first), true);
  info = flow.traitInfo(st);
  assert.deepEqual(info.have, [first]); assert.equal(info.pending, 1);
  assert.ok(!info.offer.some((t) => t.name === first));
  // 저장·복원: 특성·후보 유지, 잘못된 값은 걸러 낸다
  const raw = JSON.parse(flow.save(st));
  raw.player.traits = [first, first, '<img src=x>'.repeat(5), 7];
  const back = flow.load(JSON.stringify(raw));
  assert.ok(back);
  assert.deepEqual(back.player.traits, [first]);
  assert.equal(back.player.ovrPeak, 82);
  // 특성은 능력치 보정에 들어간다
  assert.ok(adapter.effectiveStats ? adapter.effectiveStats(back.player).contact > back.player.stats.contact : true);
});

test('은퇴: 실명판(retireAny)은 프로 1시즌 뒤 매 시즌 끝마다 나이와 상관없이 고를 수 있고, 가명판은 기존 나이 조건', async () => {
  const real = makeReal();
  const engine = Engine.create({ real, tuning, league });
  const adapter = aliasAdapter.create({ league, skills: skillDoc, tuning, core, engine });
  const any = Flow.create({ core, adapter, tuning, events, retireAny: true });
  const st = any.newCareer({ name: '신인', role: 'B', position: 'CF', number: 33, seed: 11 });
  any.chooseType(st, st.player.recommendedType);
  while (st.stage === 'hs') { const r = any.step(st); if (r.kind === 'event') await resolveAuto(any, st); }
  const d = any.runDraft(st), used = any.retiredNumbers(st, d.team);
  any.enterPro(st, used.includes(33) ? [...Array(100).keys()].find((x) => !used.includes(x)) : 33);
  assert.equal(any.canRetire(st).can, false, '프로 첫 시즌 전에는 못 함');
  for (let n = 0; ; n++) { const r = any.step(st, 200); if (r.kind === 'event') await resolveAuto(any, st); if (r.kind === 'seasonEnd') break; assert.ok(n < 400); }
  assert.ok(st.player.age < tuning.legacy.retire.earlyAge, '젊은 선수');
  const res = any.finishSeason(st);
  assert.equal(res.retire.can, true, '시즌 끝나면 고를 수 있다');
  assert.equal(res.retire.forced, false);
  const plain = Flow.create({ core, adapter, tuning, events });
  assert.equal(plain.canRetire(st).can, false, '가명판은 나이 조건 그대로');
  any.step(st, 1);
  assert.equal(any.canRetire(st).can, false, '시즌 중에는 못 고른다');
});

test('FA 원소속팀 재협상 1회·우승 2회 비FA 다년(12-18): 재협상은 한 번만, 저장해도 유지, 비FA 다년은 지금 팀 우승만 센다', async () => {
  const POOL = ['가', '나', '다'].map((n) => ({ name: n, desc: n }));
  const engine = Engine.create({ real: makeReal(), tuning, league });
  const adapter = aliasAdapter.create({ league, skills: skillDoc, tuning, core, engine, traits: { pool: () => POOL, mods: () => ({}) } });
  const flow = Flow.create({ core, adapter, tuning, events, traits: { pool: () => POOL, mods: () => ({}) }, retireAny: true });
  let st = flow.newCareer({ name: '신인', role: 'B', position: 'CF', number: 33, seed: 21 });
  flow.chooseType(st, st.player.recommendedType);
  while (st.stage === 'hs') { const r = flow.step(st); if (r.kind === 'event') await resolveAuto(flow, st); }
  const d = flow.runDraft(st), used = flow.retiredNumbers(st, d.team);
  flow.enterPro(st, used.includes(33) ? [...Array(100).keys()].find((x) => !used.includes(x)) : 33);
  for (let n = 0; ; n++) { const r = flow.step(st, 200); if (r.kind === 'event') await resolveAuto(flow, st); if (r.kind === 'seasonEnd') break; assert.ok(n < 400); }
  // 비FA 다년: 종합이 낮아도 지금 팀 우승 2회(국내 3시즌 이상)면 대상, 다른 팀 우승은 안 센다
  const me = st.player.teamId, other = league.clubs.map((t) => t.id).find((x) => x !== me), base = st.records[st.records.length - 1];
  assert.ok(core.create.overall(st.player, tuning) < tuning.salary.fa.ext.minOvr, '낮은 종합');
  st.records = [0, 1, 2].map((i) => Object.assign({}, base, { season: i + 1, team: me, champ: i < 1 }));
  assert.equal(flow.facts(st).extReady, false, '우승 1회는 아님');
  st.records[1].champ = true;
  assert.equal(flow.facts(st).extReady, true, '지금 팀 우승 2회면 제안');
  st.records[1].team = other;
  assert.equal(flow.facts(st).extReady, false, '다른 팀 우승은 안 셈');
  st.records[1].team = me;
  // FA 재협상
  st.player.moving = { to: 'fa', season: st.seasonNo };
  flow.step(st, 1); for (let n = 0; ; n++) { const r = flow.step(st, 200); if (r.kind === 'event') await resolveAuto(flow, st); if (r.kind === 'seasonEnd') break; assert.ok(n < 400); }
  const fr = flow.finishSeason(st);
  assert.equal(fr.offer.kind, 'fa'); assert.ok(fr.offer.options[0].home);
  const h0 = fr.offer.options[0].total, rg = flow.renegotiate(st);
  assert.ok(['small', 'match', 'beat'].includes(rg.kind)); assert.ok(st.offer.options[0].total > h0); assert.equal(rg.after, st.offer.options[0].total);
  assert.throws(() => flow.renegotiate(st), /한 번만/);
  st = flow.load(flow.save(st));
  assert.deepEqual(st.offer.reneg, rg, '재협상 결과 저장·복원'); assert.throws(() => flow.renegotiate(st), /한 번만/);
  const h = st.offer.options[0], dl = flow.negotiate(st, h.id);
  assert.equal(dl.total, h.total); assert.equal(dl.reneg, rg.kind); assert.equal(st.player.salary, h.perYear); assert.equal(st.player.teamId, me);
});

test('v10 주전이면 대타 이벤트를 선발 출장 타석으로(대타 문구 없이), 백업이면 그대로', async () => {
  const { flow } = setup(5);
  const st = await toPro(flow, flow.newCareer({ name: '가', role: 'B', position: 'SS', seed: 5 }));
  st.status.managerTrust = 100; st.status.chanceMod = 60;
  assert.ok(flow.isStarter(st));
  const a = flow.eventOf(st, 'pinch_hit_9th');
  assert.ok(a.asStarter && !/대타/.test(a.title + a.text) && a.moment.type === 'at_bat' && a.moment.inning === 9, a.title);
  assert.deepEqual(a.outcomes, flow.eventById('pinch_hit_9th').outcomes, '결과 효과는 같음');
  st.status.managerTrust = 0; st.status.chanceMod = -60;
  assert.ok(!flow.isStarter(st));
  assert.equal(flow.eventOf(st, 'pinch_hit_9th').title, '9회 대타');
  assert.equal(flow.eventOf(st, 'bases_loaded_at_bat'), flow.eventById('bases_loaded_at_bat'));
});

test('이벤트 상황 기록: 직접 플레이·자동 결과의 홈런·세이브·홀드가 시즌 기록(정규/가을)에 더해지고 저장된다', async () => {
  const ev = (id) => events.events.find((e) => e.id === id);
  // 엔진: 자동 결과도 기록 한 줄을 넘긴다(onLine), 이어받은 주자 득점은 투수 실점에서 뺀다
  {
    const { adapter } = setup(9);
    const team = adapter.teams()[0].id;
    const bat = { role: 'B', stats: { contact: 80, power: 80, speed: 60 }, skills: [] };
    const pit = { role: 'P', prole: 'CL', stats: { control: 70, stuff: 70, velo: 150 }, pitches: [{ id: 'ff', lv: 60 }], skills: [] };
    adapter.newSeason();
    const rng = core.rng.createRng('mom');
    let hr = 0, pa = 0;
    for (let i = 0; i < 200; i++) {
      let got = null;
      const k = await adapter.playMoment({ rng, player: bat, playerTeam: team, event: ev('bases_loaded_at_bat'), onLine: (l) => { got = l; } });
      assert.ok(got && got.side === 'B' && got.bat.pa === 1, 'bat line ' + k);
      if (k === 'grand_slam' || k === 'hr') assert.equal(got.bat.hr, 1);
      assert.ok(adapter.addMoment(got, { team }));
      hr += got.bat.hr; pa += got.bat.pa;
    }
    let line = adapter.seasonLine();
    assert.equal(line.bat.pa, pa); assert.equal(line.bat.hr, hr); assert.ok(hr > 0, '홈런 ' + hr);
    let sv = 0, hld = 0, bs = 0;
    for (const id of ['closing_save', 'relief_bases_loaded']) {
      for (let i = 0; i < 150; i++) {
        let got = null;
        await adapter.playMoment({ rng, player: pit, playerTeam: team, event: ev(id), onLine: (l) => { got = l; } });
        assert.ok(got && got.side === 'P' && got.pit.tbf > 0);
        assert.ok(got.pit.r <= got.pit.tbf, '실점은 맞은 타자 수 이하(이어받은 주자 제외)');
        assert.ok(adapter.addMoment(got, { post: true }));
        sv += got.pit.sv; hld += got.pit.hld; bs += got.pit.bs;
      }
    }
    line = adapter.seasonLine();
    assert.equal(line.pit.sv || 0, 0, '정규시즌 칸에는 안 들어감');
    const post = adapter.seasonState().post.pit;
    assert.equal(post.sv, sv); assert.equal(post.hld, hld); assert.equal(post.bs, bs);
    assert.ok(sv > 10 && hld > 10, 'sv ' + sv + ' hld ' + hld);
    // 화면에서 온 값은 숫자만, 범위 안에서, 소속 팀이 아니면 버린다
    assert.equal(adapter.addMoment({ bat: { pa: 1 } }, { team: 'zz' }), false);
    assert.equal(adapter.addMoment({ bat: { pa: 0, hr: 5 } }, { team }), false);
    const before = adapter.seasonLine().bat.hr;
    assert.ok(adapter.addMoment({ bat: { pa: 1, ab: '1', hr: 1e9, __proto__: { x: 1 } } }, { team }));
    assert.equal(adapter.seasonLine().bat.hr - before, 60);
    assert.ok(adapter.addMoment({ pit: { outs: 1, tbf: 1, sv: 5, w: 1, gs: 1 } }, { team }));
    const p2 = adapter.seasonLine().pit;
    assert.equal(p2.sv, 1); assert.equal(p2.w, 0); assert.equal(p2.gs, 0);
  }
  // 진행 흐름: 직접 플레이가 넘긴 기록, 자동 결과 기록 모두 시즌·저장에 남는다
  for (const role of ['B', 'P']) {
    const { flow } = setup(21);
    let st = flow.newCareer({ name: '기록', role, position: 'CF', prole: 'CL', number: 7, seed: 5 });
    flow.chooseType(st, st.player.recommendedType);
    while (st.stage === 'hs') { const r = flow.step(st); if (r.kind === 'event') await resolveAuto(flow, st); }
    flow.runDraft(st);
    const used = flow.retiredNumbers(st, st.player.teamId || flow.runDraft(st).team);
    flow.enterPro(st, [...Array(100).keys()].find((x) => !used.includes(x)));
    const id = role === 'B' ? 'bases_loaded_at_bat' : 'closing_save';
    const key = role === 'B' ? 'hr' : 'save';
    const mine = role === 'B' ? { bat: { pa: 1, ab: 1, h: 1, hr: 1, rbi: 4, r: 1 } } : { pit: { outs: 3, tbf: 3, so: 2, sv: 1, svo: 1 } };
    const tot = () => { const l = flow.load(flow.save(st)); return l; };
    st.season.pending = { id, phase: 'regular' };
    await flow.resolvePending(st, key, mine);
    st = tot();
    const eng = st.season.eng;
    const part = eng.parts.find((p) => p.team === st.player.teamId);
    if (role === 'B') { assert.equal(part.bat.hr, 1); assert.equal(part.bat.rbi, 4); }
    else { assert.equal(part.pit.sv, 1); assert.equal(part.pit.outs, 3); }
    // 같은 이벤트를 다시 주입해도 두 번 기록되지 않는다. 다른 자동 결과는 집계된다.
    st.season.pending = { id, phase: 'regular' };
    assert.equal(await flow.resolvePending(st), null);
    assert.equal(st.season.pending, null);
    assert.deepEqual(st.season.eng, eng);
    st.season.pending = { id: role === 'B' ? 'pinch_hit_9th' : 'relief_bases_loaded', phase: 'regular' };
    await flow.resolvePending(st);
    st = tot();
    const part2 = st.season.eng.parts.find((p) => p.team === st.player.teamId);
    if (role === 'B') assert.equal(part2.bat.pa, 2); else assert.ok(part2.pit.tbf > 3);
  }
});

test('선발 이벤트: 6회 위기·완투 도전은 선발(SP)에게만, 결과 기록은 선발 1경기(완투·완봉·노히트노런·퍼펙트는 9이닝·조건 맞을 때만)', async () => {
  const ev = (id) => events.events.find((e) => e.id === id);
  for (const id of ['sp_jam_6th', 'sp_cg_bid', 'sp_nohit_bid', 'sp_perfect_bid']) assert.equal(ev(id).when.facts.sp, true, id);
  assert.equal(ev('closing_save').when.facts.sp, false);
  const { adapter } = setup(9);
  const team = adapter.teams()[0].id;
  const pit = { role: 'P', prole: 'SP', stats: { control: 75, stuff: 75, velo: 152 }, pitches: [{ id: 'ff', lv: 70 }, { id: 'sl', lv: 70 }], skills: [] };
  adapter.newSeason();
  const rng = core.rng.createRng('sp');
  const seen = {};
  for (const id of ['sp_jam_6th', 'sp_cg_bid', 'sp_nohit_bid', 'sp_perfect_bid']) {
    for (let i = 0; i < 60; i++) {
      let got = null;
      const k = await adapter.playMoment({ rng, player: pit, playerTeam: team, event: ev(id), onLine: (l) => { got = l; } });
      assert.ok(k in ev(id).outcomes || k === ev(id).default, id + ' ' + k);
      seen[k] = (seen[k] || 0) + 1;
      const p = got.pit;
      assert.equal(p.gs, 1, id + ' 선발 경기');
      assert.ok(p.outs >= 15, '5회 이상');
      assert.equal(p.sv || 0, 0); assert.equal(p.hld || 0, 0);
      if (p.cg) assert.ok(p.outs >= 27 && p.w === 1);
      if (p.sho) assert.equal(p.r, 0);
      if (p.nh) assert.ok(p.h === 0 && p.r === 0 && p.cg === 1);
      if (p.pg) assert.ok(p.nh === 1 && (p.bb || 0) + (p.hbp || 0) === 0);
      if (k === 'perfect') assert.equal(p.pg, 1);
      if (k === 'nohit') assert.ok(p.nh === 1 && !p.pg);
      assert.ok(adapter.addMoment(got, { team }));
    }
  }
  assert.ok(seen.escape && (seen.cg || seen.sho) && seen.blown, JSON.stringify(seen));
  const before = adapter.seasonLine().pit;
  assert.ok(adapter.addMoment({ pit: { outs: 27, tbf: 27, gs: 1, cg: 1, w: 1, nh: 1, pg: 1, h: 0, r: 0, bb: 1 } }, { team }));
  const after = adapter.seasonLine().pit;
  assert.equal(after.nh - (before.nh || 0), 1); assert.equal((after.pg || 0) - (before.pg || 0), 0, '볼넷이 있으면 퍼펙트 아님');
  assert.ok(adapter.addMoment({ pit: { outs: 20, tbf: 22, gs: 1, cg: 1, nh: 1, h: 0, r: 0 } }, { team }));
  assert.equal(adapter.seasonLine().pit.nh, after.nh, '9이닝 미만은 완투·노히트 아님');
});

test('고1 슈퍼 유망주: 첫 실전의 성공만 +10~14, 세이브와 중복 클릭 보존', async () => {
  for (const role of ['B','P','TW']) {
    const {flow}=setup(401);
    const player = quickMode => {
      const st=flow.newCareer({name:'새싹',role,seed:42,number:7,position:'SS',prole:'SP',quickMode});
      flow.chooseType(st,role==='TW'?{B:st.player.recommendedType,P:st.player.recommendedPtype}:st.player.recommendedType);
      st.player.superProspect=true;
      return st;
    };
    const id=role==='P'?'hs_breakout_p':'hs_breakout_b', good=role==='P'?'escape':'hit', fail=role==='P'?'run':'out';
    let st=player(false), ordinary=player(false), q=player(true);
    ordinary.player.superProspect=false;
    assert.notEqual(flow.step(ordinary).pending?.id,id);
    assert.notEqual(flow.step(q).pending?.id,id);
    assert.equal(flow.step(st).pending.id,id);
    assert.equal(flow.eventOf(st,id).moment.side,role==='P'?'P':'B');
    st=flow.load(flow.save(st));
    assert.equal(st.hs.pending.id,id);
    const before={...st.player.stats}, ovr=flow.ovr(st);
    const first=flow.resolvePending(st,good);
    assert.equal(first,flow.resolvePending(st,good));
    const {log}=await first;
    assert.ok(log.breakout.gain>=10&&log.breakout.gain<=14);
    const changed=Object.keys(before).filter(k=>before[k]!==st.player.stats[k]);
    assert.deepEqual(changed,[log.breakout.stat]);
    assert.notEqual(changed[0],'velo');
    assert.equal(log.grow,flow.ovr(st)-ovr);
    assert.equal(await flow.resolvePending(st,good),null);
    st=flow.load(flow.save(st));
    assert.notEqual(flow.step(st).pending?.id,id);
    const failed=player(false);
    assert.equal(flow.step(failed).pending.id,id);
    const badBefore={...failed.player.stats};
    const bad=await flow.resolvePending(failed,fail);
    assert.equal(bad.log.breakout,undefined);
    assert.deepEqual(failed.player.stats,badBefore);
  }
});

test('계약 인센티브: 실제 일정의 홈런 도전은 1회뿐이고 퀵 모드와 출장 경기 수를 건드리지 않는다', async () => {
  const { flow, adapter } = setup();
  const st = flow.newCareer({ name: '홈런 도전', role: 'B', position: '1B', seed: 71 });
  await toPro(flow, st);
  for (const k of Object.keys(st.player.stats)) st.player.stats[k] = 92;
  st.status.injury = null;
  st.status.suspend = 0;
  st.status.managerTrust = 95;
  st.season.day = 120;
  st.season.evPos = [];
  st.season.playDone = true;
  st.player.contract.incentiveTerms = [{ metric: 'hr', target: 30, amount: 500 }];
  assert.ok(adapter.addMoment({ bat: { pa: 500, ab: 450, h: 150, hr: 29 } }, { team: st.player.teamId, maxG: 144 }));
  const r = flow.step(st, 1);
  assert.equal(r.pending.id, 'incentive_hr');
  const hr = await flow.resolvePending(st, 'hr', { bat: { g: 1, pa: 1, ab: 1, h: 1, hr: 1 } });
  assert.equal(hr.outcome, 'hr');
  assert.equal(adapter.seasonLine().bat.hr, 30);
  assert.equal(adapter.seasonLine().bat.g, 0);
  assert.equal(await flow.resolvePending(st, 'hr', { bat: { pa: 1, ab: 1, h: 1, hr: 1 } }), null);
  assert.equal(adapter.seasonLine().bat.hr, 30);
  st.player.contract.incentiveTerms[0].target = 31;
  st.quickMode = true;
  st.season.eventSeen = [];
  assert.notEqual(flow.step(st, 1, true).pending?.id, 'incentive_hr');
});

test('계약금과 조건부 인센티브는 실제 계약 흐름에서 지급되고 저장 후에도 유지', async()=>{
 const {flow,adapter}=setup();
 const st=flow.newCareer({name:'계약 테스트',role:'B',position:'1B',seed:72});
 await toPro(flow,st);
 st.offer={kind:'fa',team:st.player.teamId,options:[{id:'std',years:2,perYear:10000,sign:1000,inc:2000,total:23000}]};
 flow.negotiate(st,'std');
 const P=require('../career/core/perks.js');
 assert.equal(P.wallet(st).signing,1000);
 assert.throws(()=>flow.negotiate(st,'std'));
 assert.equal(P.wallet(st).signing,1000);
 assert.equal(st.player.contract.incentiveTerms.length,2);
 let restored=flow.load(flow.save(st));assert.ok(restored);
 assert.equal(P.wallet(restored).signing,1000);
 assert.deepEqual(restored.player.contract.incentiveTerms,st.player.contract.incentiveTerms);
});

test('스토브리그는 연봉 협상 뒤 개막 전에 한 번, 저장 복원 및 퀵 모드 예외', async()=>{
  const {flow}=setup();
  let st=await toPro(flow,flow.newCareer({name:'스토브',role:'B',position:'SS',seed:244}));
  assert.ok(!flow.stoveDue(st),'첫 데뷔 시즌은 기존대로');
  // 실제 첫 시즌을 끝내고 결산·다음 시즌 계약을 만든다.
  for(let n=0;;n++){const r=flow.step(st,200);if(r.kind==='event'){const ev=flow.eventOf(st,r.pending.id);await flow.resolvePending(st,ev?.kind==='choice'?(ev.defaultChoice||ev.choices[0].id):undefined);}if(r.kind==='seasonEnd')break;assert.ok(n<400,JSON.stringify({phase:st.season.phase,pending:st.season.pending}));}
  flow.finishSeason(st);
  assert.equal(st.seasonNo,2);
  assert.equal(st.season.day,0);
  assert.ok(flow.stoveDue(st));
  if(st.offer)flow.negotiate(st,'accept');
  assert.equal(st.offer,null);
  let pending=flow.step(st,1);
  assert.equal(pending.kind,'event');assert.match(pending.pending.id,/^stove_/);
  assert.equal(st.season.day,0);
  const before=st.season.pending.id;
  st=flow.load(flow.save(st));assert.ok(st);assert.equal(st.season.pending.id,before);
  assert.equal(flow.step(st,1).pending.id,before);
  const event=flow.eventOf(st,before);assert.equal(event.stove,true);assert.equal(event.kind,'choice');
  const a=flow.resolvePending(st,'a');const b=flow.resolvePending(st,'a');
  const result=await a;assert.equal(await b,result);assert.equal(result.event.id,before);
  assert.equal(st.stove.done,true);assert.equal(st.season.day,0);assert.equal(st.season.pending,null);
  st=flow.load(flow.save(st));assert.ok(st);assert.equal(flow.stoveDue(st),false);
  assert.ok(!/^stove_/.test(flow.step(st,1).pending?.id||''));
  assert.equal(st.season.eventSeen.filter(x=>x.startsWith('stove_')).length,1);
  const fixture=flow.newCareer({name:'퀵',role:'B',position:'SS',seed:321,quickMode:true});
  await toPro(flow,fixture);assert.equal(flow.stoveDue(fixture),false);
});

test('보직 변경 제안은 화면에 표시한 대상 보직과 실제 변경이 같고 거절은 기존 보직 유지', async()=>{
  const {flow}=setup();
  let st=await toPro(flow,flow.newCareer({name:'보직',role:'P',prole:'SP',seed:654}));
  const initial=st.player.prole;
  st.season.pending={id:'role_change',phase:'regular'};
  const a=flow.eventOf(st,'role_change');
  assert.ok(a.targetRole);assert.notEqual(a.targetRole,initial);
  assert.ok(a.text.includes(tuning.pitchRoles.find(x=>x.id===a.targetRole).label));
  st.season.pending.targetRole=a.targetRole;
  st=flow.load(flow.save(st));assert.ok(st);
  const b=flow.eventOf(st,'role_change');assert.equal(b.targetRole,a.targetRole);
  const yes=await flow.resolvePending(st,'yes');
  assert.equal(yes.log.proleChange,a.targetRole);assert.equal(st.player.prole,a.targetRole);
  const original=st.player.prole;
  st.season.eventSeen=[];st.season.pending={id:'role_change',phase:'regular'};
  const no=await flow.resolvePending(st,'no');assert.ok(!no.log.proleChange);assert.equal(st.player.prole,original);
});

test('시즌 관리의 장비·광고 버튼은 보던 위치를 유지하고, 이벤트 결과 글자는 검은 외곽선 없이 노란색 계열이다', () => {
  const fs = require('node:fs'), src = fs.readFileSync(C('ui/app.js'), 'utf8'), css = fs.readFileSync(C('ui/real-first-theme.css'), 'utf8');
  const from = src.indexOf('function seasonExtras('), body = src.slice(from, src.indexOf('\n    function ', from + 10));
  assert.ok((body.match(/renderInPlace\(\)/g) || []).length >= 7);
  assert.ok(!/[^.\w]render\(\)/.test(body), '위치를 잃는 render() 호출이 없어야 한다');
  assert.match(src, /function renderInPlace\(\)\{[^}]*scrollTop[^}]*render\(\);[^}]*scrollTop=top/);
  assert.match(css, /p\.big:not\(\.profile-rating>\*\)\{-webkit-text-stroke:0!important;[^}]*color:#f6cf68/);
});

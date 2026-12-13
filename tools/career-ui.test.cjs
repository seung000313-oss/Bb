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
for (const n of ['rng', 'create', 'growth', 'league', 'events', 'records', 'skills', 'save']) core[n] = require(C('core/' + n + '.js'));
const Engine = require(C('engine/sim.js'));
const aliasAdapter = require(C('adapters/alias.js'));
const Flow = require(C('ui/flow.js'));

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
  while (st.stage === 'hs') {
    const r = flow.step(st);
    if (r.kind === 'event') await flow.resolvePending(st);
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
        await flow.resolvePending(st);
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
      if (r.kind === 'event') { const x = await flow.resolvePending(st); assert.ok(x && x.event); evs++; }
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
  assert.equal(fixed.player.prole, fixed.player.prefRole);
  assert.equal(fixed.player.number, 0);
  assert.equal(fixed.status.fame, tuning.events.statusInit.fame);
  assert.equal(fixed.season.day, 0, '잘못된 시즌 기록은 그 시즌을 처음부터');
  assert.deepEqual(fixed.retired, { c01: [5] });
});

// ---- 빌드된 배포판을 간이 DOM으로 끝까지 눌러 본다(헤드리스 브라우저 대신) ----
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
      fire(type) { ((listeners.get(this) || {})[type] || []).forEach((f) => f({ target: this })); }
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
    Date, Math, JSON, TextEncoder, Promise
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const code of codes) vm.runInContext(code, ctx);
  assert.equal(app.attrs['data-ready'], 'ok', app.textContent);
  assert.equal(ctx.SigAlias.version, '1.3');
  const btn = (act) => find(app, (n) => n.tag === 'button' && n.attrs['data-act'] === act);
  const press = async (act) => { const b = btn(act); assert.ok(b, '버튼 없음: ' + act + ' / 화면 ' + app.attrs['data-view']); b.fire('click'); for (let i = 0; i < 5; i++) await null; while (queue.length) { queue.shift()(); for (let i = 0; i < 5; i++) await null; } };

  assert.equal(app.attrs['data-view'], 'start');
  // 투타 겸업 만들기 화면: 선발 보직만, 포지션·외모·등번호
  await press('role-TW');
  assert.equal(app.attrs['data-view'], 'make');
  assert.ok(btn('prole-SP') && btn('prole-OP') && !btn('prole-CL'), '투타 겸업은 선발만');
  assert.ok(btn('pos-RF'));
  await press('back');
  find(app, (n) => n.attrs['data-act'] === 'name').value = '새싹';
  await press('role-B');
  assert.equal(app.attrs['data-view'], 'make');
  assert.ok(!btn('prole-SP'), '타자는 보직 없음');
  await press('pos-CF');
  await press('look-skin'); await press('look-beard'); await press('look-hair-prev');
  find(app, (n) => n.attrs['data-act'] === 'number').value = '150';
  await press('make-go');
  assert.equal(app.attrs['data-view'], 'make', '잘못된 등번호는 다시');
  find(app, (n) => n.attrs['data-act'] === 'number').value = '27';
  await press('make-go');
  assert.equal(app.attrs['data-view'], 'type');
  assert.ok(/\(추천\)/.test(app.textContent));
  const typeBtn = find(app, (n) => n.tag === 'button' && /^type-/.test(n.attrs['data-act']));
  await press(typeBtn.attrs['data-act']);
  assert.equal(app.attrs['data-view'], 'home');
  const me = ctx.SigAlias.app.state().player;
  assert.equal(me.position, 'CF'); assert.equal(me.number, 27); assert.equal(me.look.skin, 1); assert.equal(me.look.beard, 1);
  assert.ok(store.has('sig-alias:career'), '어댑터 저장 키로 저장');
  // 고교 3학년 → 드래프트 → 입단
  let hsGuard = 0, grades = 0;
  while (app.attrs['data-view'] !== 'draft' && hsGuard++ < 60) {
    const v = app.attrs['data-view'];
    if (v === 'event') { await press('event-go'); assert.equal(app.attrs['data-view'], 'eventResult'); await press('event-next'); }
    else if (v === 'grade') { grades++; await press('grade-next'); }
    else if (v === 'home') await press('play');
    else assert.fail('예상 밖 화면 ' + v + ': ' + app.textContent);
  }
  assert.equal(grades, 3);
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
    if (v === 'event') { cards++; await press('event-go'); assert.equal(app.attrs['data-view'], 'eventResult'); await press('event-next'); }
    else if (v === 'home') await press(btn('finish') ? 'finish' : 'play');
    else assert.fail('예상 밖 화면 ' + v + ': ' + app.textContent);
  }
  assert.equal(app.attrs['data-view'], 'seasonEnd');
  assert.ok(cards >= 1, '이벤트 카드');
  await press('records');
  assert.equal(app.attrs['data-view'], 'records');
  const table = find(app, (n) => n.attrs['data-act'] === 'records-table');
  assert.ok(table, '기록실 표');
  const body = table.children.find((c) => c.tag === 'tbody');
  assert.equal(body.children.length, 1, '기록실 한 줄');
  await press('back');
  await press('standings');
  assert.equal(app.attrs['data-view'], 'standings');
  assert.equal(find(app, (n) => n.tag === 'tbody').children.length, 10);
  // 다시 열면 저장에서 이어진다
  const again = fakeDom(blobs);
  const ctx2 = Object.assign({}, ctx, { document: again.document });
  ctx2.window = ctx2; ctx2.globalThis = ctx2;
  vm.createContext(ctx2);
  for (const code of codes) vm.runInContext(code, ctx2);
  assert.equal(again.app.attrs['data-view'], 'home');
  assert.equal(ctx2.SigAlias.app.state().records.length, 1);
  assert.deepEqual(errors, []);
});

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

test('경기 엔진: 시즌 성적에 wRC+·WAR / ERA+·WAR, 이벤트 상황 결과는 이벤트 결과 키 안에서', async () => {
  for (const role of ['B', 'P']) {
    const { engine, adapter, rng } = setup(3);
    const player = { role, name: '가나', stats: role === 'B' ? { contact: 70, power: 65, speed: 60 } : { control: 75, stuff: 78, velo: 148 }, skills: [] };
    adapter.newSeason();
    for (let i = 0; i < 60; i++) adapter.simGame(i % 2 ? 'c01' : 'c02', i % 2 ? 'c02' : 'c01', { rng, player, playerTeam: 'c01', playing: role === 'B' || i % 5 === 0, gameNo: i });
    const line = adapter.seasonLine(role);
    if (role === 'B') { assert.ok(line.pa > 150); assert.equal(typeof line.wrcPlus, 'number'); assert.equal(typeof line.war, 'number'); }
    else { assert.ok(line.outs > 30); assert.equal(typeof line.eraPlus, 'number'); assert.equal(typeof line.war, 'number'); }
    // 중간 저장·복원: 숫자만 받아들인다
    const saved = adapter.seasonState();
    adapter.restoreSeason(JSON.parse(JSON.stringify(saved)));
    assert.deepEqual(adapter.seasonState(), saved);
    adapter.restoreSeason({ meBat: { pa: '9', h: -1, __proto__x: 1 }, env: null });
    assert.equal(adapter.seasonState().meBat.pa, 0);
    for (const ev of events.events.filter((e) => e.kind === 'play' && e.when.role === role)) {
      for (let i = 0; i < 40; i++) {
        const o = await adapter.playMoment({ rng, player, playerTeam: 'c01', event: ev });
        assert.ok(Object.prototype.hasOwnProperty.call(ev.outcomes, o), ev.id + ' ' + o);
      }
    }
  }
});

test('진행 흐름: 선수 생성 → 정규시즌 → 가을야구 → 시즌 결산(기록실 한 줄), 단계마다 저장·복원', async () => {
  for (const role of ['B', 'P']) {
    const { flow } = setup();
    let st = flow.newCareer({ name: ' <img src=x> 새싹  ', role, seed: 77 });
    assert.equal(st.player.name, 'img srcx 새싹');
    flow.chooseType(st, st.player.recommendedType);
    let evs = 0, steps = 0, sawPost = false;
    for (;;) {
      const r = flow.step(st, 25);
      if (st.season.phase === 'post') sawPost = true;
      if (r.kind === 'event') { const x = await flow.resolvePending(st); assert.ok(x && x.event); evs++; }
      if (r.kind === 'seasonEnd') break;
      st = flow.load(flow.save(st));
      assert.ok(st, '저장·복원 실패');
      assert.ok(++steps < 400);
    }
    assert.ok(evs >= 1, '이벤트 카드가 한 번 이상 나온다');
    const res = flow.finishSeason(st);
    assert.equal(st.records.length, 1);
    const row = st.records[0];
    assert.equal(row.season, 1);
    assert.ok(row.g > 0, '출전 경기');
    if (role === 'B') assert.ok(row.pa > 0 && typeof row.avg === 'number' && typeof row.wrcPlus === 'number');
    else assert.ok(typeof row.era === 'number' && typeof row.eraPlus === 'number');
    assert.equal(st.seasonNo, 2);
    assert.equal(st.player.age, 20);
    assert.ok(res.row && typeof res.applied === 'object');
    assert.equal(typeof sawPost, 'boolean');
  }
});

test('진행 흐름: 저장 값 검증(금지 키·크기·잘못된 값은 거부하거나 고친다)', () => {
  const { flow } = setup();
  const st = flow.newCareer({ name: '가', role: 'B', seed: 2 });
  const good = flow.save(st);
  assert.ok(flow.load(good));
  assert.equal(flow.load('{"v":1,"__proto__":{"x":1}}'), null);
  assert.equal(flow.load('not json'), null);
  assert.equal(flow.load('x'.repeat(tuning.save.maxBytes + 1)), null);
  const bad = JSON.parse(good);
  bad.player.teamId = 'zz';
  assert.equal(flow.load(JSON.stringify(bad)), null);
  const odd = JSON.parse(good);
  odd.player.name = '<script>';
  odd.player.skills = ['sk01', 'nope'];
  odd.status.fame = 9999;
  odd.season.results = [[0, 1, 3]];
  const fixed = flow.load(JSON.stringify(odd));
  assert.equal(fixed.player.name, 'script');
  assert.deepEqual(fixed.player.skills, ['sk01']);
  assert.equal(fixed.status.fame, tuning.events.statusInit.fame);
  assert.equal(fixed.season.day, 0, '잘못된 시즌 기록은 그 시즌을 처음부터');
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
  assert.equal(ctx.SigAlias.version, '1.2');
  const btn = (act) => find(app, (n) => n.tag === 'button' && n.attrs['data-act'] === act);
  const press = async (act) => { const b = btn(act); assert.ok(b, '버튼 없음: ' + act + ' / 화면 ' + app.attrs['data-view']); b.fire('click'); for (let i = 0; i < 5; i++) await null; while (queue.length) { queue.shift()(); for (let i = 0; i < 5; i++) await null; } };

  assert.equal(app.attrs['data-view'], 'start');
  find(app, (n) => n.attrs['data-act'] === 'name').value = '새싹';
  await press('role-B');
  assert.equal(app.attrs['data-view'], 'type');
  assert.ok(/\(추천\)/.test(app.textContent));
  const typeBtn = find(app, (n) => n.tag === 'button' && /^type-/.test(n.attrs['data-act']));
  await press(typeBtn.attrs['data-act']);
  assert.equal(app.attrs['data-view'], 'home');
  assert.ok(store.has('sig-alias:career'), '어댑터 저장 키로 저장');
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

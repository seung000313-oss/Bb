'use strict';
// 본게임(실명판) 세 번째 모드 '선수키우기' 검사: node --test tools/career-real.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const bundle = read('assets/career.js');
const db = JSON.parse(read('data/player-db.json'));

function fakeDom() {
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
      attachShadow() { const s = node('#shadow'); s.host = this; s.ownerDocument = document; this.shadowRoot = s; return s; },
      querySelector(sel) { const cls = sel.replace(/^\./, ''); return find(this, (x) => x !== this && String(x.className).split(' ').includes(cls)); }
    };
    n.ownerDocument = document;
    return n;
  }
  const find = (n, pred) => {
    if (pred(n)) return n;
    for (const c of n.children.concat(n.shadowRoot ? [n.shadowRoot] : [])) { const f = find(c, pred); if (f) return f; }
    return null;
  };
  const document = { createElement: (t) => node(t) };
  const body = node('body');
  const ver = node('span'); ver.className = 'ver'; ver.textContent = 'v10.0'; body.appendChild(ver);
  document.body = body;
  document.querySelector = (sel) => body.querySelector(sel);
  return { document, body, find };
}

function load() {
  const dom = fakeDom();
  const queue = [], store = new Map(), errors = [];
  const ctx = {
    document: dom.document, navigator: {}, location: { protocol: 'file:' },
    console: { log() {}, warn: (...a) => errors.push(a.join(' ')), error: (...a) => errors.push(a.join(' ')) },
    setTimeout: (fn) => { queue.push(fn); return queue.length; },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    Date, Math, JSON, TextEncoder, Promise
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(bundle, ctx);
  return { ctx, dom, queue, store, errors };
}

test('묶음 빌드가 career/ 소스와 같다(다시 빌드해도 동일)', () => {
  const r = spawnSync('python3', [path.join(ROOT, 'tools', 'build_career_real.py'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('본게임 연결: 시작 화면 세 번째 버튼, 스크립트 태그, 서비스 워커 목록, 버전 v10.0 유지', () => {
  const html = read('index.html'), sw = read('sw.js');
  const start = html.slice(html.indexOf('function showStart('), html.indexOf('function showStartSettings('));
  const order = ['id="stMi"', 'id="stMa"', 'id="stCa"'].map((x) => start.indexOf(x));
  assert.ok(order.every((x) => x > 0) && order[0] < order[1] && order[1] < order[2], '마이너 → 메이저 → 선수키우기 순서');
  assert.match(start, /#stCa'\)\.onclick=\(\)=>\{if\(window\.CareerReal&&CareerReal\.open\)CareerReal\.open\(\)/);
  assert.equal((html.match(/<script src="assets\/career\.js\?v=10\.0"><\/script>/g) || []).length, 1);
  assert.match(html, /class="ver">v10\.0</);
  assert.match(sw, /const CACHE='dny-v10\.0';/);
  assert.ok(sw.includes("'assets/career.js?v=10.0'"));
});

test('리그 데이터: 최신 1군 10개 구단 실명·홈구장 크기, 원래 기록·특성·dbId 없음', () => {
  const { ctx } = load();
  ctx.CareerReal.open();
  const A = ctx.CareerReal.adapter;
  const teams = A.teams();
  assert.equal(teams.length, 10);
  const keys = Object.keys(db.teams).filter((k) => db.teams[k] && db.teams[k].season === ctx.CareerReal.season && !/^\d{4}\s/.test(k) && /KBO/.test(db.teams[k].group || ''));
  assert.equal(keys.length, 10, '최신 시즌 구단 ' + keys.join(','));
  for (const k of keys) assert.ok(teams.some((t) => t.short === k), '구단 ' + k);
  const want = db.players.filter((p) => keys.includes(p.team)).length;
  const got = teams.reduce((s, t) => s + A.roster(t.id).length, 0);
  assert.equal(got, want);
  const someone = db.players.find((p) => keys.includes(p.team) && !p.isP);
  const plain = someone.name.replace(/^'\d{2}\s*/, '').replace(/\s*\([^)]*\)\s*$/, '');
  assert.ok(teams.some((t) => A.roster(t.id).some((p) => p.name === plain && p.contact === someone.contact && p.power === someone.power)), '능력치는 흔들지 않는다');
  for (const t of teams) { const pk = A.park(t.id); assert.ok(pk && pk.dims.cf >= 110 && pk.dims.cf <= 130 && pk.wall >= 2, t.name); }
  const raw = JSON.stringify(teams.map((t) => A.roster(t.id)));
  for (const bad of ['dbId', 'traits', '"era"', '"games"', '"rec"']) assert.ok(!raw.includes(bad), bad);
  assert.ok(!bundle.includes('dbId'));
  assert.ok(!/"label":\{/.test(bundle), '고유 기술 이름 없음');
  assert.equal(A.storageKey, 'dny-career:career');
  assert.equal(A.retiredNumbers(teams[0].id).length, 0);
  assert.throws(() => A.retiredNumbers('__proto__'));
});

test('화면: Shadow DOM에 열리고 시작 화면 → 선수 만들기, 나가기 버튼은 숨기기만', async () => {
  const { ctx, dom, queue, errors } = load();
  const host = ctx.CareerReal.open();
  assert.ok(host.shadowRoot, 'Shadow DOM');
  const app = dom.find(host, (n) => n.className === 'career-app');
  assert.equal(app.attrs['data-ready'], 'ok', app.textContent);
  assert.ok(/10\.0 선수키우기/.test(app.textContent));
  const css = dom.find(host, (n) => n.tag === 'style').textContent;
  assert.ok(css.includes(':host{') && css.includes('#btnPitch') && !css.includes('html,body'));
  const btns = [];
  (function walk(n) { if (n.tag === 'button') btns.push(n.attrs['data-act']); n.children.forEach(walk); })(app);
  assert.ok(btns.length >= 2, '시작 화면 버튼');
  const exit = dom.find(host, (n) => n.attrs['data-act'] === 'career-exit');
  exit.fire('click');
  assert.equal(host.style.display, 'none');
  assert.equal(ctx.CareerReal.open(), host, '다시 열면 같은 화면');
  assert.equal(host.style.display, 'block');
  while (queue.length) queue.shift()();
  assert.deepEqual(errors, []);
});

test('진행: 실명 구단으로 고교 3학년 → 드래프트 → 정규시즌 → 결산, 저장·복원(저장 키 분리)', async () => {
  const { ctx } = load();
  ctx.CareerReal.open();
  const { flow, adapter } = ctx.CareerReal;
  const names = new Set(adapter.teams().map((t) => t.name));
  for (const role of ['B', 'P']) {
    let st = flow.newCareer({ name: '테스트', role, position: 'SS', prole: 'SP', number: 7, look: { skin: 0, hair: 0, hairColor: 0, beard: 0, eyes: 0 }, seed: 11 });
    flow.chooseType(st, st.player.recommendedType);
    let guard = 0;
    while (st.stage === 'hs') { const r = flow.step(st); if (r.kind === 'event') await flow.resolvePending(st); st = flow.load(flow.save(st)); assert.ok(++guard < 40); }
    const d = flow.runDraft(st);
    assert.ok(names.has(adapter.teamName(d.team)));
    flow.enterPro(st, 7);
    for (guard = 0; ; guard++) {
      const r = flow.step(st, 25);
      if (r.kind === 'event') await flow.resolvePending(st);
      if (r.kind === 'seasonEnd') break;
      st = flow.load(flow.save(st));
      assert.ok(st && guard < 400);
    }
    flow.finishSeason(st);
    assert.equal(st.records.length, 1);
    if (role === 'B') assert.ok(st.records[0].bat.pa > 0); else assert.ok(st.records[0].pit.g > 0);
  }
});

// ---- 본게임 전용 그림·직접 플레이(묶음 밖에서 모듈로 검사) ----
const realArt = require('../career/ui/real-art.js');
const realPlay = require('../career/ui/real-play.js');
const EVENTS = require('../career/data/events.json').events;

test('얼굴: 본게임 노멀카드 부위 9개, 고른 값이 pfDraw로 그대로 간다', () => {
  const lt = realArt.lookTuning();
  assert.deepEqual(realArt.lookParts().map((p) => p[0]), ['skin', 'face', 'eye', 'brow', 'nose', 'mouth', 'hairLen', 'hair', 'beard']);
  for (const [k] of realArt.lookParts()) assert.ok(lt[k].length >= 2, k);
  const row = realArt.lookRow('테스트', 'LG', { skin: 2, face: 1, eye: 2, brow: 1, nose: 2, mouth: 1, hairLen: 2, hair: 4, beard: 3 });
  assert.deepEqual(row, { n: '테스트', t: 'LG', s: 'h', b: 'short', h: 'blond', l: 'long', f: 'narrow', e: 'spark', w: 'thick', o: 'wide', m: 'wide' });
  assert.equal(realArt.traitsOf({ skin: 99, hair: -1, beard: '__proto__' }).skin, 'y', '잘못된 값은 기본값');
  const seen = [];
  const grid = Array.from({ length: 32 }, (_, y) => Array.from({ length: 32 }, (_, x) => (y === 5 && x < 4 ? '#111111' : null)));
  const art = realArt.create({ faceDraw: (n, team, t) => { seen.push([team, t]); return grid; }, clubs: [{ short: 'LG', color: '#C30452' }] });
  const { document } = fakeDom();
  document.createElementNS = (ns, tag) => document.createElement(tag);
  const svg = art.portrait(document, { mouth: 0 }, {}, { color: '#c30452', mood: 'happy' });
  assert.equal(svg.attrs['data-art'], 'portrait');
  assert.equal(seen[0][0], 'LG');
  assert.equal(seen[0][1].mouth, 'smile', '기쁜 장면은 웃는 입');
  assert.equal(svg.children.filter((c) => c.tag === 'rect').length, 2, '배경 + 가로로 묶은 칸 1개');
});

test('장면: 모든 이벤트에 맞는 장면이 있고 글자는 넣지 않는다', () => {
  const art = realArt.create({});
  for (const ev of EVENTS) {
    const k = art.eventArt(ev, 'B');
    assert.ok(art.SCENES[k], ev.id + ' → ' + k);
    if (ev.kind !== 'play') assert.ok(art.BY_ID[ev.id], '전용 장면 ' + ev.id);
  }
  assert.equal(art.eventArt({ kind: 'play', when: { role: 'P' } }), 'mound');
  assert.equal(art.eventArt({ id: 'bench_clear' }), 'brawl');
  const src = read('career/ui/real-art.js');
  assert.ok(!/'text'|"text"|<text/.test(src), '장면에 글자 없음');
});

function fakeHost() {
  const log = { looks: [], mode: 'major', shown: [], later: [], started: null, live: 0 };
  const wraps = {};
  const mkR = (tag) => ({ lineup: Array.from({ length: 9 }, (_, i) => ({ name: tag + i, st: {} })), bench: [], pitchers: [{ name: tag + 'P1' }, { name: tag + 'P2' }] });
  let G = null;
  const H = {
    ready: () => true, getG: () => G, getMode: () => log.mode, setMode: (m) => { log.mode = m; },
    tot: (t) => t.ls.reduce((a, b) => a + b, 0),
    roster: (s) => mkR(s), gen: () => mkR('G'),
    startGame: (d) => {
      log.started = d;
      const team = (r) => ({ lineup: r.lineup.map((x) => Object.assign({ st: {} }, x)), pitcher: r.pitchers[0], ls: [], idx: 0 });
      G = { home: team(d.rosters[0]), away: team(d.rosters[1]), outs: 0, inning: 1, half: 0, bases: [null, null, null] };
      return true;
    },
    closeModal() {}, decideHand: () => 'R', refresh() {}, clearLive: () => { log.live++; },
    looks: (row, on) => { log.looks.push([row && row.n, on]); },
    hook: (name, make) => { wraps[name] = make(function () { return 'orig:' + name; }); },
    showStart() {}, later: (fn) => log.later.push(fn), showCareer: (v) => log.shown.push(v),
    bar: () => ({ parentNode: null })
  };
  return { H, log, wraps, getG: () => G };
}
const evOf = (id) => EVENTS.find((e) => e.id === id);
const CLUBS = [{ id: 'c01', short: 'LG' }, { id: 'c02', short: '두산' }];

function playOnce(id, live, player) {
  const f = fakeHost();
  let done = 'none';
  const play = realPlay.create({ host: f.H, clubs: CLUBS, parkIds: { c01: 'jamsil' }, lookRow: realArt.lookRow, random: () => 0.5 });
  const { document } = fakeDom();
  const box = document.createElement('div');
  play.mount(box, { doc: document, state: { stage: 'pro', player: Object.assign({ name: '테스트', teamId: 'c01', stats: {}, look: {} }, player) }, event: evOf(id), live, tuning: { pitches: { list: [{ id: 'ff', label: '포심' }, { id: 'kn', label: '너클', dv: -30 }] } }, onDone: (k) => { done = k; } });
  return { f, play, box, done: () => done, G: f.getG() };
}

test('직접 플레이(타자): 본게임 경기 화면에 상황을 맞추고 타석이 끝나면 결과를 돌려준다', () => {
  const r = playOnce('pinch_hit_9th', { side: 'B', outs: 1, bases: () => [true, false, false], lead: 0 }, { position: 'SS', stats: { contact: 61, power: 55 } });
  const { f, G } = r;
  assert.equal(f.log.mode, 'game');
  assert.deepEqual(f.log.started.names, ['LG', '두산']);
  assert.equal(f.log.started.game.first, 1);
  assert.equal(f.log.started.game.park, 'jamsil');
  assert.equal(G.inning, 9); assert.equal(G.half, 1); assert.equal(G.outs, 1);
  assert.equal(f.H.tot(G.home) - f.H.tot(G.away), -1, '9회말 1점 차');
  const me = G.home.lineup[G.home.idx];
  assert.equal(me.name, '테스트'); assert.equal(me.contact, 61);
  assert.ok(G.bases[0] && !G.bases[1] && !G.bases[2]);
  assert.deepEqual(f.log.looks[0], ['테스트', true], '노멀카드 얼굴 등록');
  assert.ok(r.play.active());
  me.st.h = 1;
  assert.equal(f.wraps.nextBatter(), undefined, '다음 타자로 넘어가지 않음');
  assert.ok(G.halt);
  f.log.later.shift()();
  assert.equal(r.done(), 'hit');
  assert.equal(f.log.mode, 'major', '원래 모드로');
  assert.deepEqual(f.log.looks.at(-1), ['테스트', false]);
  assert.equal(f.log.live, 1, '이어하기 저장 지움');
  assert.deepEqual(f.log.shown, [false, true]);
  assert.equal(r.play.active(), false);
  assert.equal(f.wraps.nextBatter(), 'orig:nextBatter', '끝나면 본게임 원래 동작');
});

test('직접 플레이(투수): 마무리는 리드를 넘기면 blown, 이닝을 막으면 save, 만루 구원 만루포는 grand_slam', () => {
  let r = playOnce('closing_save', { side: 'P', outs: 0, bases: () => [false, false, false], lead: 1, type: 'relief' }, { prole: 'CP', stats: { velo: 150 }, pitches: [{ id: 'ff', lv: 70 }, { id: 'kn', lv: 40 }] });
  let G = r.G;
  assert.equal(G.inning, 9); assert.equal(G.half, 0);
  assert.equal(G.home.pitcher.name, '테스트');
  assert.deepEqual(G.home.pitcher.arsenal.map((a) => a.n), ['포심', '너클볼']);
  assert.equal(r.f.H.tot(G.home) - r.f.H.tot(G.away), 1);
  G.away.ls[G.away.ls.length - 1] += 1;
  assert.equal(r.f.wraps.nextBatter(), 'orig:nextBatter');
  r.f.log.later.shift()();
  assert.equal(r.done(), 'blown');

  r = playOnce('closing_save', { side: 'P', outs: 0, bases: () => [false, false, false], lead: 1, type: 'relief' }, { stats: {} });
  r.f.wraps.endHalf();
  r.f.log.later.shift()();
  assert.equal(r.done(), 'save');

  r = playOnce('relief_bases_loaded', { side: 'P', outs: 0, bases: () => [true, true, true], lead: 2, type: 'relief' }, { stats: {} });
  G = r.G;
  assert.ok(G.bases.every(Boolean), '만루');
  G.away.ls[G.away.ls.length - 1] += 4;
  r.f.wraps.nextBatter();
  assert.equal(r.f.log.later.length, 0, '만루 구원은 이닝 끝까지');
  r.f.wraps.endHalf();
  r.f.log.later.shift()();
  assert.equal(r.done(), 'grand_slam');
});

test('직접 플레이: 시작 화면으로 나가면 자동 결과, 본게임이 없으면 기본 화면으로 대신', () => {
  const r = playOnce('bases_loaded_at_bat', { side: 'B', outs: 0, bases: () => [true, true, true], lead: 0 }, {});
  r.f.wraps.showStart();
  assert.equal(r.done(), undefined);
  assert.equal(r.f.log.mode, 'major');
  const f = fakeHost(); f.H.ready = () => false;
  let used = 0;
  const play = realPlay.create({ host: f.H, clubs: CLUBS, base: { mount: () => { used++; } } });
  play.mount({}, { doc: {}, state: {}, live: {}, onDone() {} });
  assert.equal(used, 1);
  assert.equal(f.log.started, null);
});

test('묶음 패치: 얼굴 부위 목록과 직접 플레이 옵션이 본게임 묶음에만 들어간다', () => {
  assert.ok(bundle.includes('root.CareerUI.realArt.lookParts()'));
  assert.ok(bundle.includes('state: state, event: ev,'));
  assert.ok(!read('career/ui/app.js').includes('realArt'), '공용 원본은 그대로');
});

test('클리닝 타임: 선수키우기 직접 플레이 중에는 새로고침하지 않고 메모리만 정리한다', () => {
  const html = read('index.html');
  const src = (name) => { const i = html.indexOf('function ' + name + '('); assert.ok(i >= 0, name); return html.slice(i, html.indexOf('\nfunction ', i + 1)); };
  const calls = [];
  const ctx = {
    G: { over: false, inning: 7, ps: false, solo: false }, st: { _clnI: 6, mode: 'ready' }, MODE: 'game', NET: { on: false }, TUT: { on: false }, PSG: null,
    showBanner: (t, k, m) => calls.push('banner:' + m), memClean: () => calls.push('clean'), setTimeout: (fn) => calls.push('reload'), cleaningReload: () => {},
    window: { CareerReal: { play: { active: () => true } } }
  };
  ctx.CareerReal = ctx.window.CareerReal;
  vm.createContext(ctx);
  vm.runInContext(src('careerPlayOn') + src('cleaningCheck'), ctx);
  ctx.cleaningCheck();
  assert.deepEqual(calls.filter((c) => c === 'reload' || c === 'clean'), ['clean']);
  calls.length = 0; ctx.window.CareerReal.play.active = () => false; ctx.st._clnI = 9; ctx.G.inning = 10;
  ctx.cleaningCheck();
  assert.ok(calls.includes('reload'));
  assert.ok(src('cleaningReload').includes('careerPlayOn()'));
});

test('직접 플레이 점수판: 접전 안에서 이닝·점수가 매번 달라지고, 정해진 점수 차는 지킨다', () => {
  let seed = 7;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const scores = new Set(), firstOnly = [];
  for (let k = 0; k < 400; k++) {
    const b = realPlay.board(rand, { side: 'B', m: evOf('bases_loaded_at_bat').moment });
    const H = sum(b.home), A = sum(b.away);
    assert.ok(b.inning >= 7 && b.inning <= 9, '7회 이후');
    assert.ok(Math.abs(H - A) <= 3, '접전');
    if (b.inning === 9) assert.ok(H <= A, '9회말에 앞서 있지 않음');
    assert.equal(b.away.length, b.inning); assert.equal(b.home.length, b.inning);
    assert.equal(b.home[b.inning - 1], 0, '이번 회 말 공격은 아직 0점');
    assert.ok(b.hits[0] >= A && b.hits[1] >= H);
    scores.add(A + ':' + H);
    firstOnly.push(A + H === b.away[0] + b.home[0]);
  }
  assert.ok(scores.size >= 15, '점수 조합이 다양함: ' + scores.size);
  assert.ok(firstOnly.filter(Boolean).length < 100, '1회에만 점수가 몰리지 않음');
  for (let k = 0; k < 100; k++) {
    const p = realPlay.board(rand, { side: 'P', m: evOf('closing_save').moment, lead: 1, untilLead: true });
    assert.equal(p.inning, 9); assert.equal(sum(p.home) - sum(p.away), 1, '마무리 1점 차');
    assert.equal(p.away[8], 0, '9회초는 아직 0점');
    const h = realPlay.board(rand, { side: 'B', m: evOf('hs_big_at_bat').moment });
    assert.equal(sum(h.home) - sum(h.away), -1, '동점 주자 = 1점 뒤짐');
  }
});

test('직접 플레이 선수 행: 고른 특성을 본게임 특성 칸으로, 보직은 본게임 SP/RP로', () => {
  const T = require('../career/data/tuning.json');
  const st = { player: { name: '가', role: 'P', prole: 'CL', traits: ['가'], stats: { control: 60, stuff: 60, velo: 148, stamina: 70 }, pitches: [] } };
  const p = realPlay.rowOf(st, 'P', T);
  assert.equal(p.role, 'RP'); assert.deepEqual(p.traitSlots, ['가']);
  p.traitSlots.push('나'); assert.deepEqual(st.player.traits, ['가'], '복사본');
  st.player.prole = 'SP'; assert.equal(realPlay.rowOf(st, 'P', T).role, 'SP');
  const b = realPlay.rowOf({ player: { name: '가', role: 'B', position: 'SS', traits: [], stats: { contact: 60, power: 50 } } }, 'B', T);
  assert.deepEqual(b.traitSlots, []); assert.equal(b.pos, 'SS');
});

test('직접 플레이 판정: 타점이 나면 희생타(병살 타점만 범타 쪽), 희생번트·스퀴즈·희생플라이도 희생타', () => {
  const cases = [
    [{ rbi: 1, ab: 1 }, 0, 'sac'], [{ sh: 1 }, 0, 'sac'], [{ sh: 1, rbi: 1 }, 0, 'sac'], [{ sf: 1, rbi: 1 }, 0, 'sac'],
    [{ rbi: 1, ab: 1 }, 2, 'gidp'], [{ ab: 1 }, 0, 'out'], [{ h: 1, rbi: 2 }, 0, 'hit_rbi']
  ];
  for (const [stt, outs, want] of cases) {
    const r = playOnce('bases_loaded_at_bat', { side: 'B', outs: 0, bases: () => [true, true, true], lead: 0 }, { position: 'SS', stats: { contact: 61, power: 55 } });
    const { f, G } = r;
    const me = G.home.lineup[G.home.idx];
    Object.assign(me.st, stt); G.outs += outs || 1;
    f.wraps.nextBatter();
    f.log.later.shift()();
    assert.equal(r.done(), want, JSON.stringify(stt) + ' 아웃 ' + outs);
  }
});

test('v10 직접 플레이: 안타 반응 단계(안타<적시타<적시 2·3루타<홈런<끝내기 안타<끝내기 홈런)와 실책 출루 변화 없음', () => {
  const cases = [
    [{ h: 1, ab: 1 }, {}, 'hit'], [{ h: 1, ab: 1, rbi: 1 }, {}, 'hit_rbi'], [{ h: 1, ab: 1, d2: 1, rbi: 2 }, {}, 'xbh'], [{ h: 1, ab: 1, d3: 1 }, {}, 'xbh'],
    [{ h: 1, ab: 1, hr: 1, rbi: 4 }, {}, 'hr'], [{ h: 1, ab: 1, rbi: 1 }, { walkoff: true }, 'walkoff_hit'], [{ h: 1, ab: 1, hr: 1, rbi: 2 }, { walkoff: true }, 'walkoff_hr'],
    [{ ab: 1 }, { eo: 1 }, 'none'], [{ ab: 1 }, { eo: 1, run: 1 }, 'sac']
  ];
  for (const [stt, g, want] of cases) {
    const r = playOnce('bases_loaded_at_bat', { side: 'B', outs: 0, bases: () => [true, true, true], lead: 0 }, { position: 'SS', stats: { contact: 61, power: 55 } });
    const { f, G } = r;
    const me = G.home.lineup[G.home.idx];
    Object.assign(me.st, stt);
    if (g.walkoff) G.walkoff = true;
    if (g.eo) G.eo = (G.eo || 0) + g.eo;
    if (g.run) G.home.ls[G.inning - 1] = (G.home.ls[G.inning - 1] || 0) + g.run;
    f.wraps.nextBatter();
    f.log.later.shift()();
    assert.equal(r.done(), want, JSON.stringify(stt) + ' ' + JSON.stringify(g));
  }
  const ev = require('../career/data/events.json'), list = Array.isArray(ev) ? ev : ev.events;
  for (const e of list.filter((x) => x.outcomes && x.outcomes.hr && x.outcomes.hit)) {
    const fame = ['hit', 'hit_rbi', 'xbh', 'hr', 'walkoff_hit', 'walkoff_hr'].map((k) => e.outcomes[k] && e.outcomes[k].fame);
    for (let i = 1; i < fame.length; i++) assert.ok(fame[i] > fame[i - 1], e.id + ' 단계별 인기 상승 ' + fame);
  }
});

test('v10 주전이면 대타 이벤트를 선발 출장 타석으로 보여 준다', () => {
  const ev = require('../career/data/events.json'), list = Array.isArray(ev) ? ev : ev.events;
  const ph = list.find((e) => e.id === 'pinch_hit_9th');
  assert.ok(ph.starterView && !/대타/.test(ph.starterView.title + ph.starterView.text), '주전 문구에 대타 없음');
  const src = require('fs').readFileSync(require('path').join(__dirname, '../career/ui/flow.js'), 'utf8');
  assert.match(src, /function eventOf\(state, id\)/); assert.match(src, /ev = p && eventOf\(state, p\.id\)/);
  assert.ok(require('../career/data/tuning.json').playing.starterLine > 0);
});

test('v10 자동 결과도 안타 단계를 나눈다(엔진 batOutcome)', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '../career/engine/sim.js'), 'utf8');
  assert.match(src, /walkoff_hr/); assert.match(src, /'xbh'/); assert.match(src, /'hit_rbi'/);
});

test('직접 플레이 선수 행: 잠금 표시, 고유 기술 상시 표시·능력치 보정(extra)', () => {
  const T = require('../career/data/tuning.json');
  const st = { player: { name: '가', role: 'B', position: 'SS', traits: ['가'], skills: ['sk9'], stats: { contact: 60, power: 50 } } };
  const plain = realPlay.rowOf(st, 'B', T);
  assert.equal(plain.careerLock, true); assert.equal(plain.careerSkill, undefined);
  const extra = { stats: (p) => Object.assign({}, p.stats, { contact: p.stats.contact + 4 }), skill: (p) => ({ label: p.name + ' 고유 기술', tip: '설명', icon: 5 }) };
  const b = realPlay.rowOf(st, 'B', T, extra);
  assert.equal(b.contact, 64, '고유 기술 보정');
  assert.deepEqual(b.careerSkill, { label: '가 고유 기술', tip: '설명', icon: 5 });
  assert.equal(st.player.stats.contact, 60, '원본은 그대로');
});

test('본게임: 선수키우기 선수는 자동 채우기·수동 장착 잠금, 고유 기술 아이콘 표시', () => {
  const html = read('index.html');
  assert.match(html, /const carryCareer=\(d,o\)=>/);
  assert.match(html, /mkP=d=>carryCareer\(d,/);
  assert.match(html, /return carryCareer\(d,PlayerDB\.decorate\(d,b\)\)/);
  assert.match(html, /p\.careerLock\?\(p\.traitSlots\|\|\[\]\)/, '배정 때 칸 고정');
  assert.match(html, /function traitPick\(i,f,state,d,sl\)\{if\(spLockD\(d\)\|\|d&&d\.careerLock\)return;/);
  assert.match(html, /const cuHex=o=>/);
  // carryCareer만 떼어 실행해 본다
  const src = /const carryCareer=[^\n]*/.exec(html)[0];
  const fn = vm.runInNewContext(src.replace('const carryCareer=', '(').replace(/;\s*$/, '') + ')');
  const o = fn({ careerLock: true, traitSlots: ['가', 3, '나', '다', '라'], careerSkill: { label: '가 고유 기술', tip: 't', icon: 2 } }, {});
  assert.deepEqual(o.traitSlots, ['가', '나', '다']); assert.equal(o.careerLock, true); assert.equal(o.careerSkill.label, '가 고유 기술');
  assert.deepEqual(fn({ traitSlots: ['가'] }, {}), {}, '일반 선수는 그대로');
});

test('은퇴: 묶음은 retireAny·savePrompt를 켜고, 은퇴하면 저장 여부 팝업', () => {
  assert.match(bundle, /retireAny: true/);
  assert.match(bundle, /savePrompt: true/);
  assert.match(bundle, /'save-pop-yes'/);
});

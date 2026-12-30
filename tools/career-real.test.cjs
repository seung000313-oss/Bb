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
      querySelector(sel) { if (sel[0] === '[' || /^\w+\[/.test(sel)) return this.querySelectorAll(sel)[0] || null; const cls = sel.replace(/^\./, ''); return find(this, (x) => x !== this && String(x.className).split(' ').includes(cls)); },
      // 'tag', '[attr]', 'tag[attr]', '[attr="값"]'만(키보드·탭 초점 검사용)
      querySelectorAll(sel) {
        const m = /^(\w+)?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/.exec(sel), out = [];
        if (!m) return out;
        (function walk(x) {
          x.children.forEach((c) => {
            if ((!m[1] || c.tag === m[1]) && (!m[2] || Object.prototype.hasOwnProperty.call(c.attrs, m[2])) && (m[3] === undefined || c.attrs[m[2]] === m[3])) out.push(c);
            walk(c);
          });
        })(this);
        return out;
      },
      removeAttribute(k) { delete this.attrs[k]; },
      click() { this.fire('click'); },
      get tagName() { return String(this.tag).toUpperCase(); },
      get parentNode() { return this.parent; }
    };
    n.ownerDocument = document;
    return n;
  }
  const find = (n, pred) => {
    if (pred(n)) return n;
    for (const c of n.children.concat(n.shadowRoot ? [n.shadowRoot] : [])) { const f = find(c, pred); if (f) return f; }
    return null;
  };
  const document = { createElement: (t) => node(t), createElementNS: (ns, t) => node(t) };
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

// 포지션 변경·해외 진출 제안은 직접 골라야 넘어간다(12/22). 자동 진행 검사는 거절(기본 선택)로 답한다.
const MUST_PICK = ['position_add', 'position_change', 'abroad_us', 'abroad_jp'];
function resolveAuto(flow, st) {
  const p = (st.stage === 'hs' ? st.hs : st.season).pending;
  return flow.resolvePending(st, p && MUST_PICK.includes(p.id) ? 'no' : undefined);
}

test('묶음 빌드가 career/ 소스와 같다(다시 빌드해도 동일)', () => {
  const r = spawnSync('python3', [path.join(ROOT, 'tools', 'build_career_real.py'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test('본게임 연결: 메이저·마이너·선수키우기, 스크립트 태그와 서비스 워커 일치', () => {
  const html = read('index.html'), sw = read('sw.js');
  const start = html.slice(html.indexOf('function showStart('), html.indexOf('function showStartSettings('));
  const order = ['id="stMa"', 'id="stMi"', 'id="stCa"'].map((x) => start.indexOf(x));
  assert.ok(order.every((x) => x > 0) && order[0] < order[1] && order[1] < order[2], '메이저 → 마이너 → 선수키우기 순서');
  assert.match(start, /#stCa'\)\.onclick=\(\)=>\{if\(window\.CareerReal&&CareerReal\.open\)CareerReal\.open\(\)/);
  const careerAssets = [...html.matchAll(/<script src="(assets\/career\.js\?[^"]+)"><\/script>/g)];
  assert.equal(careerAssets.length, 1);
  assert.ok(sw.includes(JSON.stringify(careerAssets[0][1])), 'SW precaches the exact loaded career build');
  const version = html.match(/class="ver">(v[0-9.]+)</)?.[1];
  assert.ok(version);
  const cache = sw.match(/const CACHE='([^']+)'/)?.[1];
  assert.ok(cache === 'dny-'+version || cache?.startsWith('dny-'+version+'-'), 'SW cache namespace matches the game version');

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
  // 연도별 명단(kbo)은 선수 카드 연결에 dbId가 필요하다. 그 밖의 자료에는 넣지 않는다.
  const { kbo, ...rest } = JSON.parse(bundle.match(/^var DATA = (.+);$/m)[1]);
  assert.ok(kbo && !JSON.stringify(rest).includes('"dbId"'));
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
    while (st.stage === 'hs') { const r = flow.step(st); if (r.kind === 'event') await resolveAuto(flow, st); st = flow.load(flow.save(st)); assert.ok(++guard < 40); }
    const d = flow.runDraft(st);
    assert.ok(names.has(adapter.teamName(d.team)));
    flow.enterPro(st, 7);
    for (guard = 0; ; guard++) {
      const r = flow.step(st, 25);
      if (r.kind === 'event') await resolveAuto(flow, st);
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

test('명예의 전당 목록과 확대 명패는 같은 선수 외모를 쓰고 저장 기록은 유지한다', () => {
  const { ctx, dom, store } = load();
  const key = 'dny-career:career:legends';
  const player = { cid:'ace', name:'에이스', role:'P', look:{face:2, beard:3}, number:15, war:110 };
  const before = JSON.stringify({v:2,list:[player, {...player,cid:'other',war:10}]});
  store.set(key, before);
  const sizes = [];
  ctx.CareerUI.hallRelief = (doc, look, size) => {
    assert.equal(look.face, 2);
    assert.equal(look.beard, 3);
    sizes.push(size);
    return doc.createElement('canvas');
  };
  ctx.CareerReal.open();
  const act = id => dom.find(dom.body, el => el.attrs['data-act'] === id);
  act('hall').fire('click');
  assert.deepEqual(sizes, [112]);
  assert.ok(!act('hall-card-other'));
  act('hall-card-ace').fire('click');
  assert.equal(sizes.at(-1), 240);
  act('hall-close').fire('click');
  assert.ok(!act('hall-close'));
  assert.equal(store.get(key), before);
});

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
    if (ev.kind !== 'play') assert.ok(art.BY_ID[ev.id] || art.SCENES[ev.art], '전용 장면 ' + ev.id);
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
    startGame: (d, post) => {
      log.started = d;
      log.careerPostseason = post;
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

function playOnce(id, live, player, event = evOf(id)) {
  const f = fakeHost();
  let done = 'none';
  const play = realPlay.create({ host: f.H, clubs: CLUBS, parkIds: { c01: 'jamsil' }, lookRow: realArt.lookRow, random: () => 0.5 });
  const { document } = fakeDom();
  const box = document.createElement('div');
  play.mount(box, { doc: document, state: { stage: 'pro', player: Object.assign({ name: '테스트', teamId: 'c01', stats: {}, look: {} }, player) }, event, live, tuning: { pitches: { list: [{ id: 'ff', label: '포심' }, { id: 'kn', label: '너클', dv: -30 }] } }, onDone: (k) => { done = k; } });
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

test('연도 커리어 직접 플레이: 해당 연도 팀명·양쪽 명단·원정 구장을 같이 쓴다', () => {
  const f = fakeHost(), { document } = fakeDom();
  const state = { stage: 'pro', debutYear: 2008, player: { name: '테스트', teamId: 'c01', position: 'SS', stats: {}, look: {} } };
  const clubs = [{ id: 'c01', short: 'LG', name: '2008 LG', parkId: 'jamsil' }, { id: 'c02', short: '우리', name: '2008 우리', parkId: 'mokdong' }];
  const positions = ['C', 'SS', '2B', 'CF', '3B', '1B', 'LF', 'RF', 'DH'];
  const calls = [], roster = (id) => ({ lineup: positions.map(pos => ({ pos, name: "'08 " + id + ' ' + pos })), bench: [], pitchers: [{ name: "'08 " + id + ' P' }] });
  const data = { c01: roster('LG'), c02: roster('우리') };
  f.H.roster = f.H.gen = () => assert.fail('calendar game cannot use generic team rows');
  const play = realPlay.create({ host: f.H, clubs: CLUBS, parkIds: { c02: 'gocheok' }, random: () => .5,
    seasonClubs(v) { assert.equal(v, state); return clubs; }, seasonRoster(v, id) { assert.equal(v, state); calls.push(id); return data[id]; },
    fixtureOf() { return { opponent: 'c02', home: 'c02', away: 'c01' }; } });
  play.mount(document.createElement('div'), { doc: document, state, event: evOf('bases_loaded_at_bat'), live: { side: 'B', outs: 0 }, tuning: {}, onDone() {} });
  assert.deepEqual(calls, ['c01', 'c02']);
  assert.deepEqual(f.log.started.names, ['2008 LG', '2008 우리']);
  assert.equal(f.log.started.game.park, 'mokdong');
  assert.equal(f.log.started.game.first, 0);
  assert.equal(f.log.started.rosters[0].lineup.find(p => p.pos === 'SS').name, '테스트');
  assert.equal(data.c01.lineup.find(p => p.pos === 'SS').name, "'08 LG SS");
  assert.equal(f.log.started.rosters[1].lineup[0].name, "'08 우리 C");
});

test('연도 커리어 직접 플레이: 명단이 없으면 안내 후 처리하고 일반 명단으로 바꾸지 않는다', () => {
  const f = fakeHost(), { document } = fakeDom(), box = document.createElement('div');
  const clubs = [{ id: 'c01', short: 'LG' }, { id: 'c02', short: '우리' }];
  f.H.roster = f.H.gen = () => assert.fail('missing seasonal data must not trigger generic roster');
  let fallback = false;
  const play = realPlay.create({ host: f.H, clubs: CLUBS, random: () => .5,
    seasonClubs: () => clubs, seasonRoster: () => ({ lineup: Array(9), bench: [], pitchers: [{name:'P'}] }),
    base: { mount() { fallback = true; } } });
  play.mount(box, { doc: document, state: {stage:'pro', player: {teamId:'c01'}}, event: evOf('bases_loaded_at_bat'), live: { side: 'B' }, tuning: {}, onDone() {} });
  assert.equal(f.log.started, null);
  assert.equal(play.active(), false);
  assert.equal(fallback, true);
  assert.match(box.children[0].textContent, /명단을 불러올 수 없어/);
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

test('직접 플레이: 내 선수를 교체하면 그 자리에서 끝나고 그때까지 결과로 반응(결과 없으면 sub)', () => {
  // 타자: 대타를 내면 타석 전이라 sub, 기록 없음
  let line = 'x';
  let r = (() => { const f = fakeHost(); let done = 'none'; const play = realPlay.create({ host: f.H, clubs: CLUBS, random: () => 0.5 }); const { document } = fakeDom();
    play.mount(document.createElement('div'), { doc: document, state: { stage: 'pro', player: { name: '테스트', teamId: 'c01', stats: {}, look: {} } }, event: evOf('pinch_hit_9th'), live: { side: 'B', outs: 1, bases: () => [false, false, false], lead: 0 }, tuning: {}, onDone: (k, l) => { done = k; line = l; } });
    return { f, play, done: () => done, G: f.getG() }; })();
  let G = r.G;
  assert.equal(r.f.wraps.subDo('P', 0), 'orig:subDo', '내 선수가 그대로면 계속');
  assert.ok(r.play.active() && !G.halt);
  G.home.lineup[G.home.idx] = { name: '대타', st: {} };
  r.f.wraps.subDo('H', 0);
  assert.ok(G.halt, '교체 즉시 멈춤');
  r.f.log.later.shift()();
  assert.equal(r.done(), 'sub'); assert.equal(line, null, '타석을 마치지 않았으면 기록 없음');
  assert.equal(r.f.wraps.subDo('H', 0), 'orig:subDo', '끝나면 본게임 원래 동작');
  // 마무리: 아웃 하나 잡고 리드를 지킨 채 교체 → save 반응(기록은 홀드)
  r = playOnce('closing_save', { side: 'P', outs: 0, bases: () => [false, false, false], lead: 1, type: 'relief' }, { stats: {} });
  G = r.G;
  G.home.pitcher.st = { outs: 1 };
  G.home.pitcher = { name: '구원', st: {} };
  r.f.wraps.subDo('P', 0);
  r.f.log.later.shift()();
  assert.equal(r.done(), 'save');
  // 마무리: 아무도 못 잡고 교체 → sub
  r = playOnce('closing_save', { side: 'P', outs: 0, bases: () => [false, false, false], lead: 1, type: 'relief' }, { stats: {} });
  r.G.home.pitcher = { name: '구원', st: {} };
  r.f.wraps.subDo('P', 0);
  r.f.log.later.shift()();
  assert.equal(r.done(), 'sub');
  // 만루 구원: 한 점 주고 아웃 하나 뒤 교체 → one_run
  r = playOnce('relief_bases_loaded', { side: 'P', outs: 0, bases: () => [true, true, true], lead: 2, type: 'relief' }, { stats: {} });
  G = r.G;
  G.home.pitcher.st = { outs: 1, h: 1 }; G.away.ls[G.away.ls.length - 1] += 1;
  G.home.pitcher = { name: '구원', st: {} };
  r.f.wraps.subDo('P', 0);
  r.f.log.later.shift()();
  assert.equal(r.done(), 'one_run');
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

test('클리닝 타임: 선수키우기와 일반 경기 모두 새로고침 없이 메모리만 정리한다', () => {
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
  vm.runInContext([src('careerPlayOn'), src('cleaningCheck'), src('cleaningReload')].join('\n'), ctx);
  ctx.cleaningCheck();
  assert.deepEqual(calls.filter((c) => c === 'reload' || c === 'clean'), ['clean']);
  calls.length = 0; ctx.window.CareerReal.play.active = () => false; ctx.st._clnI = 9; ctx.G.inning = 10;
  ctx.cleaningCheck();
  assert.deepEqual(calls.filter((c) => c === 'reload' || c === 'clean'), ['clean']);
  calls.length = 0; ctx.cleaningReload();
  assert.deepEqual(calls, ['clean']);
  assert.ok(!src('cleaningReload').includes('location.reload'));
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
  assert.match(html, /function cardTraitEntries\(o\)\{/);
  assert.match(html, /const tHexes=o=>\{\s*const entries=cardTraitEntries\(o\)/, '고유 기술도 특성 칸에 함께 표시');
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

// ---- v10 미국·일본 리그(사용자 요청 2026-12-13) ----
const OVERSEAS = JSON.parse(read('data/overseas/teams.json'));
async function playSeason(flow, st, picks) {
  for (let n = 0; ; n++) {
    const r = flow.step(st, 40);
    if (r.kind === 'event') { if (picks) picks.push(r.pending.phase + (r.pending.stage ? ':' + r.pending.stage : '')); await resolveAuto(flow, st); }
    if (r.kind === 'seasonEnd') return st;
    st = flow.load(flow.save(st));
    assert.ok(st && n < 900, '시즌 진행');
  }
}
async function proCareer(flow, seed, role) {
  let st = flow.newCareer({ name: '테스트', role: role || 'B', position: 'SS', prole: 'SP', number: 7, look: { skin: 0, hair: 0, hairColor: 0, beard: 0, eyes: 0 }, seed });
  flow.chooseType(st, st.player.recommendedType);
  while (st.stage === 'hs') { const r = flow.step(st); if (r.kind === 'event') await resolveAuto(flow, st); }
  flow.runDraft(st);
  return st;
}

test('v10 해외 구단 자료: 미국 30(AL·NL 동·중·서 5팀씩)·일본 12(센트럴·퍼시픽 6팀씩), 로스터 검사 통과, 본게임 DB에 1,260명', () => {
  const r = spawnSync('python3', ['tools/import_overseas.py', '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /해외 42팀 1260명/);
  const count = {};
  for (const t of OVERSEAS.teams) { const k = t.league + (t.div || ''); count[k] = (count[k] || 0) + 1; assert.ok(/^#[0-9A-Fa-f]{6}$/.test(t.color) && t.logo, t.id + ' 색·로고'); }
  for (const k of ['ALE', 'ALC', 'ALW', 'NLE', 'NLC', 'NLW']) assert.equal(count[k], 5, k);
  assert.equal(count.CL, 6); assert.equal(count.PL, 6);
  const full = new Set(OVERSEAS.teams.map((t) => t.full));
  const rows = db.players.filter((p) => full.has(p.team));
  assert.equal(rows.length, 1260);
  for (const t of OVERSEAS.teams) assert.equal(db.teams[t.full].overseas, t.id, t.full + ' 메이저 모드 구단');
});

test('v10 해외 리그 구조: 선수키우기 구단 52개, 미국·일본 포스트시즌 대진(와일드카드·디비전·챔피언십 / 클라이맥스 1·2스테이지)', () => {
  const { ctx } = load();
  ctx.CareerReal.open();
  const flow = ctx.CareerReal.flow, L = ctx.CareerCore.league;
  const all = flow.allTeams();
  assert.equal(all.length, 52);
  assert.equal(all.filter((t) => t.lg === 'us').length, 30); assert.equal(all.filter((t) => t.lg === 'jp').length, 12);
  assert.ok(flow.hasLeague('us') && flow.hasLeague('jp') && !flow.hasLeague('kbo'));
  const us = all.filter((t) => t.lg === 'us'), meta = {};
  us.forEach((t) => { meta[t.id] = { league: t.league, div: t.div }; });
  const rows = us.map((t, i) => ({ team: t.id, pct: 1 - i / 100 }));
  const ps = L.bracketBuild('mlb', rows, meta);
  assert.equal(ps.seeds.length, 12, '리그마다 6팀');
  assert.deepEqual([...new Set(ps.series.map((s) => s.k))], ['WCS', 'DS', 'LCS', 'WS']);
  const jp = all.filter((t) => t.lg === 'jp'), jm = {};
  jp.forEach((t) => { jm[t.id] = { league: t.league }; });
  const pj = L.bracketBuild('npb', jp.map((t, i) => ({ team: t.id, pct: 1 - i / 100 })), jm);
  assert.equal(pj.seeds.length, 6, '리그마다 3팀');
  assert.deepEqual([...new Set(pj.series.map((s) => s.k))], ['CS1', 'CS2', 'JS']);
  for (const x of [ps, pj]) {
    let n = 0;
    L.postseasonRun(x, (home, away) => ({ hs: (n++ % 3) ? 3 : 1, as: 2 }));
    const fin = x.series[x.series.length - 1];
    assert.ok(fin.done && x.champ === x.seeds[fin.winner].team, '결승 승자가 우승');
    assert.ok(x.series.every((s) => s.done || s.hi == null));
  }
});

test('v10 해외 진출: 미국 구단 0~4곳 제안 → 계약 → 국내처럼 한 시즌(이벤트 여러 개)·가을야구, 저장·복원, 하락 배율, 만료 뒤 한·미·일 제안', async () => {
  const { ctx, errors } = load();
  ctx.CareerReal.open();
  const flow = ctx.CareerReal.flow, T = ctx.CareerReal.adapter && null;
  let st = await proCareer(flow, 5, 'B');
  flow.enterPro(st, 7);
  st = await playSeason(flow, st); flow.finishSeason(st); if (st.offer) flow.negotiate(st);
  for (const k of Object.keys(st.player.stats)) st.player.stats[k] = 80;
  st = await playSeason(flow, st);
  st.player.moving = { to: 'us', season: st.seasonNo };
  const r1 = flow.finishSeason(st);
  assert.equal(r1.moved.to, 'us');
  assert.equal(st.offer.kind, 'abroad');
  assert.ok(st.offer.options.length >= 0 && st.offer.options.length <= 4);
  if (!st.offer.options.length) st.offer.options.push({ id: 'a1', lg: 'us', team: 'u01', years: 2, perYear: 50000, total: 100000, optOut: false });
  st = flow.load(flow.save(st));
  const pick = st.offer.options[0];
  assert.ok(/^u\d{2}$/.test(pick.team) && pick.years >= 1, JSON.stringify(pick));
  const d = flow.negotiate(st, pick.id);
  assert.equal(d.result, 'signed');
  assert.equal(flow.leagueOf(st), 'us'); assert.equal(flow.myTeam(st), pick.team);
  assert.ok(st.season.full && st.season.abroad === 'us');
  const dt = flow.standings(st);
  assert.equal(dt.length, 30);
  assert.ok(dt.every((r) => r.rank >= 1 && r.rank <= 5 && ['AL', 'NL'].includes(r.league) && ['E', 'C', 'W'].includes(r.div)), '미국 지구별 순위(최하 5위)');
  assert.deepEqual([...new Set(dt.map((r) => r.league + r.div))], ['ALE', 'ALC', 'ALW', 'NLE', 'NLC', 'NLW']);
  st.player.contract.end = st.seasonNo; st.player.contract.years = 1;   // 이번 시즌으로 계약 만료
  const picks = [];
  st = await playSeason(flow, st, picks);
  assert.ok(picks.length > 2, '해외 시즌 이벤트 ' + picks.length);
  assert.ok(picks.some((p) => p === 'regular') && picks.some((p) => p === 'abroad'), picks.join(','));
  assert.ok(/^u\d{2}$/.test(st.season.champ), '미국 리그 우승팀 ' + st.season.champ);
  const r2 = flow.finishSeason(st);
  assert.equal(r2.row.league, 'us'); assert.equal(r2.row.team, pick.team);
  assert.ok(r2.row.rank >= 1 && r2.row.rank <= 5, '지구 순위 ' + r2.row.rank);
  assert.ok(r2.drop < 0, '오버롤 80이면 미국 리그 하락 배율 ' + r2.drop);
  assert.equal(st.offer.kind, 'market');
  assert.ok(st.offer.options.some((o) => o.lg === 'kbo'), '국내 제안');
  assert.ok(st.offer.options.every((o) => ['kbo', 'us', 'jp'].includes(o.lg)));
  st = flow.load(flow.save(st));
  assert.equal(st.offer.kind, 'market');
  const home = st.offer.options.find((o) => o.lg === 'kbo');
  flow.negotiate(st, home.id);
  assert.equal(flow.leagueOf(st), 'kbo'); assert.ok(!st.player.abroad);
  assert.equal(flow.standings(st).length, 10);
  assert.deepEqual(errors, []);
});

test('v10 참가 리그는 계약 확정 때 정해진다: 제안 0개·국내 잔류·국내 복귀·해외 계약 만료 뒤에도 가을야구 정상, 예전 꼬인 저장도 이어짐', async () => {
  const { ctx, errors } = load();
  ctx.CareerReal.open();
  const flow = ctx.CareerReal.flow;
  const kboIds = new Set(flow.allTeams().filter((t) => !t.lg).map((t) => t.id));
  const domSeason = (st, why) => {
    assert.equal(flow.leagueOf(st), 'kbo', why);
    assert.ok(!st.season.full && !st.season.abroad, why + ': 국내 시즌');
    assert.ok(!st.player.abroad, why + ': 해외 소속 아님');
  };
  const goAbroad = async (st, to) => { st = await playSeason(flow, st); st.player.moving = { to, season: st.seasonNo }; flow.finishSeason(st); return st; };
  // 1) 미국 제안 0개 → 국내 잔류 → 국내 가을야구까지
  let st = await proCareer(flow, 21, 'B');
  flow.enterPro(st, 7);
  st = await goAbroad(st, 'us');
  assert.equal(st.offer.kind, 'abroad');
  domSeason(st, '계약 전(제안만 받음)');
  st.offer.options = [];
  st = flow.load(flow.save(st));
  domSeason(st, '계약 전 저장·복원');
  const s0 = flow.negotiate(st, 'stay');
  assert.equal(s0.result, 'stay');
  domSeason(st, '제안 0개');
  const picks = [];
  st = await playSeason(flow, st, picks);
  assert.ok(kboIds.has(st.season.champ), '국내 우승팀 ' + st.season.champ);
  const r1 = flow.finishSeason(st);
  assert.ok(!r1.row.league && !r1.abroad, '국내 기록');
  if (st.offer) flow.negotiate(st);
  // 2) 진출을 정했으면(12/15) 제안이 있는데 '국내에 남기'는 고를 수 없고, 제안이 없을 때만 국내에 남는다
  st = await goAbroad(st, 'jp');
  if (!st.offer.options.length) st.offer.options.push({ id: 'a1', lg: 'jp', team: 'j01', years: 1, perYear: 30000, total: 30000, optOut: false });
  domSeason(st, '제안 대기');
  assert.throws(() => flow.negotiate(st, 'stay'), /제안을 하나 골라 주세요/);
  st.offer.options = [];
  flow.negotiate(st, 'stay');
  domSeason(st, '국내 잔류');
  st = await playSeason(flow, st);
  assert.ok(kboIds.has(st.season.champ));
  flow.finishSeason(st); if (st.offer) flow.negotiate(st);
  // 3) 해외 계약 → 계약 만료 → 국내 구단 선택 → 국내 가을야구
  st = await goAbroad(st, 'us');
  st.offer.options = [{ id: 'a1', lg: 'us', team: 'u05', years: 1, perYear: 50000, total: 50000, optOut: false }];
  flow.negotiate(st, 'a1');
  assert.ok(st.season.full && st.season.abroad === 'us' && flow.myTeam(st) === 'u05', '계약하면 미국 시즌');
  st = await playSeason(flow, st);
  assert.ok(/^u\d{2}$/.test(st.season.champ));
  flow.finishSeason(st);
  assert.equal(st.offer.kind, 'market');
  flow.negotiate(st, st.offer.options.find((o) => o.lg === 'kbo').id);
  domSeason(st, '만료 뒤 국내 선택');
  st = await playSeason(flow, st);
  assert.ok(kboIds.has(st.season.champ));
  flow.finishSeason(st); if (st.offer) flow.negotiate(st);
  // 4) 해외 계약 중 국내 복귀 버튼 → 국내 가을야구
  st = await goAbroad(st, 'jp');
  st.offer.options = [{ id: 'a1', lg: 'jp', team: 'j02', years: 3, perYear: 30000, total: 90000, optOut: true }];
  flow.negotiate(st, 'a1');
  flow.returnHome(st); flow.negotiate(st);
  domSeason(st, '국내 복귀');
  st = await playSeason(flow, st);
  assert.ok(kboIds.has(st.season.champ));
  flow.finishSeason(st); if (st.offer) flow.negotiate(st);
  // 5) 예전 저장: 제안만 받고 국내 시즌을 치렀는데 시즌·선수에 미국 표시가 남은 경우(정규시즌 중간, 가을야구 중)
  const corrupt = (x) => {
    const v = JSON.parse(flow.save(x));
    v.season.abroad = 'us'; v.season.full = true;
    v.player.abroad = { league: 'us', from: v.player.teamId, team: null, startRows: 0 };
    return flow.load(JSON.stringify(v));
  };
  for (let n = 0; st.season.day < 20; n++) { const r = flow.step(st, 5); if (r.kind === 'event') await resolveAuto(flow, st); assert.ok(n < 200); }
  const day = st.season.day, done = st.season.results.length;
  st = corrupt(st);
  domSeason(st, '꼬인 저장(정규시즌)');
  assert.equal(st.season.day, day, '진행한 경기 그대로');
  assert.equal(st.season.results.length, done);
  // 회귀 목적은 진출 확률이 아니라 이미 진행 중인 가을야구 저장 복구다.
  // 시드에 따라 예선 탈락하지 않도록 테스트 구단을 상위 시드로 고정하고 마지막 날을 진행한다.
  const teamIdx = flow.allTeams().filter((t) => !t.lg).findIndex((t) => t.id === flow.myTeam(st));
  for (let n = 0; st.season.phase === 'regular'; n++) {
    const r = flow.step(st, 1);
    if (r.kind === 'event') await resolveAuto(flow, st);
    else for (const row of st.season.results.slice(-5)) {
      if (row[0] === teamIdx) { row[2] = 7; row[3] = 0; }
      if (row[1] === teamIdx) { row[2] = 0; row[3] = 7; }
    }
    if (r.kind === 'seasonEnd') break;
    assert.ok(n < 900);
  }
  assert.equal(st.season.phase, 'post', '가을야구 단계에서 저장');
  {
    st = corrupt(st);
    domSeason(st, '꼬인 저장(가을야구)');
    assert.equal(st.season.phase, 'post');
    assert.ok(st.season.ps && st.season.ps.seeds.every((x) => kboIds.has(x.team || x)), '국내 대진');
  }
  st = await playSeason(flow, st);
  assert.ok(kboIds.has(st.season.champ), '꼬인 저장도 국내 가을야구 끝까지');
  const r5 = flow.finishSeason(st);
  assert.ok(!r5.row.league);
  assert.deepEqual(errors, []);
});

test('가을야구 플레이 이벤트 상대는 지금 라운드 대진 상대(국내·미국)', async () => {
  const { ctx } = load();
  ctx.CareerReal.open();
  const flow = ctx.CareerReal.flow, L = ctx.CareerCore.league;
  const st = await proCareer(flow, 31, 'B');
  flow.enterPro(st, 7);
  assert.equal(flow.psOpponent(st), null, '정규시즌은 고정 없음');
  const check = (why) => {
    const g = L.postseasonNext(st.season.ps), me = flow.myTeam(st);
    const opp = flow.psOpponent(st);
    if (g.home === me || g.away === me) assert.equal(opp, g.home === me ? g.away : g.home, why);
    else assert.equal(opp, null, why + ': 내 경기 아님');
  };
  const kbo = flow.standings(st).map((r) => r.team), me = st.player.teamId;
  st.season.phase = 'post';
  st.season.ps = L.postseasonBuild([me].concat(kbo.filter((t) => t !== me)).slice(0, 5));
  for (let i = 0; i < 6 && L.postseasonNext(st.season.ps); i++) { check('국내 ' + i); L.postseasonRecord(st.season.ps, { hs: 3, as: 2 }); }
  st.offer = { kind: 'abroad', league: 'us', rookie: false, options: [{ id: 'a1', lg: 'us', team: 'u05', years: 1, perYear: 50000, total: 50000, optOut: false }] };
  st.season = null; flow.negotiate(st, 'a1');
  const us = flow.allTeams().filter((t) => t.lg === 'us'), meta = {};
  us.forEach((t) => { meta[t.id] = { league: t.league, div: t.div }; });
  const rows = [{ team: 'u05', pct: 1 }].concat(us.filter((t) => t.id !== 'u05').map((t, i) => ({ team: t.id, pct: 0.9 - i / 100 })));
  st.season = Object.assign(st.season || {}, { phase: 'post', ps: L.bracketBuild('mlb', rows, meta) });
  for (let i = 0; i < 12 && L.postseasonNext(st.season.ps); i++) { check('미국 ' + i); L.postseasonRecord(st.season.ps, { hs: 3, as: 2 }); }
});

test('v10 국내 복귀 버튼(옵트아웃 없으면 위약금)·트레이드 요청(시즌마다 한 번)·슈퍼 유망주 해외 출발', async () => {
  const { ctx, errors } = load();
  ctx.CareerReal.open();
  const flow = ctx.CareerReal.flow;
  let st = await proCareer(flow, 6, 'B');
  flow.enterPro(st, 7);
  const tp = flow.tradePreview(st);
  assert.ok(tp && tp.chance >= 0.15 && tp.chance <= 0.85, JSON.stringify(tp));
  const t1 = flow.tradeRequest(st);
  assert.equal(typeof t1.ok, 'boolean');
  assert.equal(flow.tradePreview(st), null, '한 시즌에 한 번');
  assert.throws(() => flow.tradeRequest(st));
  if (t1.ok) assert.notEqual(st.player.history.at(-1).team, undefined);
  // 해외 계약 중 복귀: 옵트아웃 없음 → 위약금
  st = flow.load(flow.save(st));
  assert.equal(flow.returnPreview(st), null, '국내 선수는 복귀 버튼 없음');
  st = await playSeason(flow, st);
  st.player.moving = { to: 'jp', season: st.seasonNo };
  flow.finishSeason(st);
  st.offer.options = [{ id: 'a1', lg: 'jp', team: 'j03', years: 3, perYear: 30000, total: 90000, optOut: false }];
  flow.negotiate(st, 'a1');
  assert.equal(flow.leagueOf(st), 'jp');
  assert.equal(flow.standings(st).length, 12);
  const pv = flow.returnPreview(st);
  assert.ok(pv.penalty > 0 && pv.left === 3 && pv.optOut === false, JSON.stringify(pv));
  const domTeam = st.player.teamId;
  const rh = flow.returnHome(st);
  assert.equal(rh.penalty, pv.penalty);
  assert.equal(st.player.penalty, pv.penalty);
  assert.equal(st.offer.kind, 'fa'); assert.equal(st.offer.ret, true);
  flow.negotiate(st);
  assert.equal(flow.leagueOf(st), 'kbo'); assert.ok(flow.allTeams().some((t) => t.id === st.player.teamId && !t.lg));
  assert.ok(domTeam);
  // 옵트아웃이 있으면 위약금 없음
  const C = ctx.CareerCore, T = JSON.parse(read('career/data/tuning.json'));
  assert.equal(C.salary.penalty(T, { kind: 'abroad', end: 5, salary: 10000, optOut: true }, 3).amount, 0);
  assert.equal(C.salary.penalty(T, { kind: 'abroad', end: 2, salary: 10000 }, 3).amount, 0, '계약이 끝났으면 0');
  // 슈퍼 유망주: 드래프트 뒤 일본·미국에서 시작
  let sp = await proCareer(flow, 8, 'P');
  sp.player.superProspect = false;
  assert.equal(flow.abroadStartOk(sp), false);
  sp.player.superProspect = true;
  assert.equal(flow.abroadStartOk(sp), true);
  const of = flow.startAbroad(sp, 'jp', 7);
  assert.equal(of.kind, 'abroad'); assert.equal(of.rookie, true);
  assert.ok(of.options.length >= 1 && of.options.length <= 3 && of.options.every((o) => /^j\d{2}$/.test(o.team)));
  sp = flow.load(flow.save(sp));
  flow.negotiate(sp, sp.offer.options[0].id);
  assert.equal(flow.leagueOf(sp), 'jp'); assert.ok(sp.season.full);
  assert.equal(sp.player.abroad.from, sp.player.teamId, '지명 구단은 복귀할 곳');
  // 제안이 있으면 하나를 골라야 하고, 하나도 없으면 지명 구단 신인 계약
  let sp2 = await proCareer(flow, 9, 'B');
  sp2.player.superProspect = true;
  flow.startAbroad(sp2, 'us', 7);
  assert.throws(() => flow.negotiate(sp2, 'stay'), /제안을 하나 골라 주세요/);
  sp2.offer.options = [];
  const stay = flow.negotiate(sp2, 'stay');
  assert.equal(stay.result, 'stay'); assert.equal(flow.leagueOf(sp2), 'kbo'); assert.equal(sp2.player.contract.kind, 'rookie');
  assert.deepEqual(errors, []);
});

test('v10 복원 검사: 해외 제안·계약을 망가뜨린 저장은 거른다', async () => {
  const { ctx } = load();
  ctx.CareerReal.open();
  const flow = ctx.CareerReal.flow;
  const st = await proCareer(flow, 10, 'B');
  st.player.superProspect = true;
  flow.startAbroad(st, 'us', 7);
  const good = flow.save(st);
  assert.ok(flow.load(good));
  const longSave = JSON.parse(good);
  longSave.offer.rookie = false;
  const terms = JSON.parse(read('career/data/tuning.json')).abroad.contract.long.terms;
  longSave.offer.options[0].years = Math.max(...terms);
  let long = flow.load(JSON.stringify(longSave));
  assert.equal(long.offer.options[0].years, Math.max(...terms));
  flow.negotiate(long, long.offer.options[0].id);
  long = flow.load(flow.save(long));
  assert.equal(long.player.contract.years, Math.max(...terms), '해외 초장기 계약 복원');
  for (const broke of [(x) => { x.years = 100; }, (x) => { x.team = 'j01'; }, (x) => { x.perYear = 1e12; }, (x) => { x.years = 40; }, (x) => { x.id = '__proto__'; }]) {
    const bad = JSON.parse(good);
    broke(bad.offer.options[0]);
    const back = flow.load(JSON.stringify(bad));
    assert.ok(back, '저장 자체는 읽는다');
    assert.equal(back.offer, null, '망가진 제안은 버린다');
    assert.ok(!back.player.abroad, '제안이 없으면 국내에 남은 것으로');
  }
});

test('v10 화면: 해외 제안 카드·국내 복귀/트레이드 확인·슈퍼 유망주 해외 출발 버튼(글자는 textContent)', async () => {
  const { ctx, dom, queue, store, errors } = load();
  ctx.CareerReal.open();
  const flow = ctx.CareerReal.flow, key = ctx.CareerReal.adapter.storageKey;
  // 드래프트: 슈퍼 유망주면 미국·일본 출발 버튼
  const st = await proCareer(flow, 12, 'B');
  st.player.superProspect = true;
  store.set(key, flow.save(st));
  const UI = ctx.CareerUI, D = { core: ctx.CareerCore, adapter: ctx.CareerReal.adapter, flow };
  const T = JSON.parse(read('career/data/tuning.json'));
  const box = dom.document.createElement('div');
  UI.app.mount(box, { core: D.core, adapter: D.adapter, tuning: T, events: { events: [] }, flow, storage: { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, v10: true });
  while (queue.length) queue.shift()();
  const all = () => { const out = []; (function walk(n) { if (n.attrs && n.attrs['data-act']) out.push(n.attrs['data-act']); n.children.forEach(walk); })(box); return out; };
  const press = (act) => { const b = dom.find(box, (n) => n.tag === 'button' && n.attrs['data-act'] === act); assert.ok(b, act + ' 버튼: ' + all().join(',')); b.fire('click'); while (queue.length) queue.shift()(); };
  const cont = dom.find(box, (n) => n.tag === 'button' && /이어하기|continue/.test(n.attrs['data-act'] || ''));
  if (cont) { cont.fire('click'); while (queue.length) queue.shift()(); }
  assert.ok(all().includes('start-us') && all().includes('start-jp'), all().join(','));
  press('start-jp');
  assert.ok(all().includes('deal-card') && !all().includes('deal-stay'), all().join(','));
  assert.ok(/일본 리그에서 출발/.test(box.textContent));
  const first = all().find((a) => /^deal-move-/.test(a));
  press(first);
  assert.ok(all().includes('deal-done'), all().join(','));
  assert.ok(/일본 리그 계약/.test(box.textContent), box.textContent.slice(0, 300));
  assert.ok(all().includes('return-home') && all().includes('trade-ask'), all().join(','));
  press('return-home');
  assert.ok(all().includes('return-yes') && all().includes('return-no'));
  assert.ok(/위약금/.test(box.textContent));
  press('return-no');
  press('trade-ask');
  assert.ok(/확률은 약 \d+%/.test(box.textContent));
  press('trade-yes');
  assert.ok(/트레이드/.test(box.textContent));
  assert.ok(!all().includes('trade-ask'), '한 시즌에 한 번');
  press('return-home'); press('return-yes');
  assert.ok(all().includes('deal-card'), '복귀하면 국내 구단 제안');
  assert.deepEqual(errors, []);
});

test('키보드: 선택지는 숫자 1·2·3, 다음 진행은 스페이스바(선택지가 있으면 스페이스바는 건너뛰지 않음)', async () => {
  const { ctx, dom, queue, store, errors } = load();
  ctx.CareerReal.open();
  const flow = ctx.CareerReal.flow, key = ctx.CareerReal.adapter.storageKey;
  const st = await proCareer(flow, 12, 'B');
  st.player.superProspect = true;
  store.set(key, flow.save(st));
  const T = JSON.parse(read('career/data/tuning.json'));
  const box = dom.document.createElement('div');
  const api = ctx.CareerUI.app.mount(box, { core: ctx.CareerCore, adapter: ctx.CareerReal.adapter, tuning: T, events: { events: [] }, flow, storage: { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, v10: true });
  const drain = () => { while (queue.length) queue.shift()(); };
  drain();
  const kbd = () => box.querySelectorAll('[data-kbd]').map((b) => b.attrs['data-act'] + '=' + b.attrs['data-kbd']);
  const ev = (code) => ({ code, key: code === 'Space' ? ' ' : code.slice(-1), preventDefault() { this.pd = true; } });
  // 드래프트: 입단·미국·일본 세 갈래 → 1·2·3, 스페이스바는 무시
  assert.equal(api.view(), 'draft');
  assert.deepEqual(kbd(), ['enter=1', 'start-us=2', 'start-jp=3']);
  const sp = ev('Space');
  assert.equal(api.key(sp), false, '선택지가 있으면 스페이스바로 건너뛰지 않음');
  assert.ok(!sp.pd);
  assert.equal(api.key(ev('Digit4')), false, '없는 번호');
  assert.equal(api.key(ev('Digit3')), true); drain();
  assert.ok(/일본 리그에서 출발/.test(box.textContent));
  const deals = kbd().filter((x) => /^deal-move-/.test(x));
  assert.ok(deals.length >= 2 && deals[0].endsWith('=1'), kbd().join(','));
  assert.equal(api.key(ev('Numpad1')), true); drain();
  assert.ok(/일본 리그 계약/.test(box.textContent));
  // 홈: 선택지 없음 → 경기 진행이 스페이스바
  assert.ok(kbd().includes('play=Space'), kbd().join(','));
  const day = api.state().season.day;
  const sp2 = ev('Space');
  assert.equal(api.key(sp2), true); assert.ok(sp2.pd, '스크롤 막기');
  drain();
  assert.ok(api.state().season.day > day || api.view() !== 'home', '진행됨');
  // 입력칸·반복 입력·조합키는 무시
  assert.equal(api.key(Object.assign(ev('Space'), { repeat: true })), false);
  assert.equal(api.key(Object.assign(ev('Digit1'), { ctrlKey: true })), false);
  assert.equal(api.key(Object.assign(ev('Space'), { target: { tagName: 'INPUT' } })), false);
  assert.deepEqual(errors, []);
});

test('내 자산: 현금 + 보유 주식 현재 평가액을 합산해 보여 준다(홈 버튼·자산 창)', async () => {
  const { ctx, dom, queue, store, errors } = load();
  ctx.CareerReal.open();
  const flow = ctx.CareerReal.flow, key = ctx.CareerReal.adapter.storageKey, S = ctx.CareerCore.stocks, P = ctx.CareerCore.perks;
  assert.ok(S && S.ready(), '주식 자료');
  const st = await proCareer(flow, 12, 'B');
  flow.enterPro(st, 7);
  st.records.push({ season: 1, salary: 50000 });   // 5억 번 셈
  const id = S.etfs()[0].id;
  assert.ok(S.buy(st, id, 100, P.wallet(st).cashWon), '주식 매수');
  store.set(key, flow.save(st));
  const T = JSON.parse(read('career/data/tuning.json'));
  const box = dom.document.createElement('div');
  ctx.CareerUI.app.mount(box, { core: ctx.CareerCore, adapter: ctx.CareerReal.adapter, tuning: T, events: { events: [] }, flow, storage: { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, v10: true });
  while (queue.length) queue.shift()();
  const cur = flow.load(store.get(key));
  const w = P.wallet(cur), v = S.summary(cur).value;
  assert.ok(v > 0);
  const total = Math.floor((w.cashWon + v) / 10000), wonText = ctx.CareerCore.salary.wonText;
  const btn = dom.find(box, (n) => n.tag === 'button' && n.attrs['data-act'] === 'perks-open');
  assert.ok(btn, '내 자산 버튼');
  assert.equal(btn.textContent.replace(/원$/, ''), '내 자산' + wonText(total).replace(/원$/, ''));
  assert.ok(total > w.balance, '주식만큼 더 큼');
  btn.fire('click'); while (queue.length) queue.shift()();
  const chip = dom.find(box, (n) => n.attrs && n.attrs['data-asset'] === 'total');
  assert.ok(chip, '자산 창 합계');
  for (const part of ['총 자산 ' + wonText(total), '사용 가능 현금' + wonText(w.balance), '주식 평가액' + wonText(Math.floor(v / 10000)), '부동산 평가액']) assert.ok(chip.textContent.includes(part), part + ' / ' + chip.textContent);
  assert.deepEqual(errors, []);
});

test('기록실: 통산 정규시즌을 리그별(KBO·NPB·MLB)로 나눠 보여 준다', async () => {
  const { ctx, dom, queue, store, errors } = load();
  ctx.CareerReal.open();
  const flow = ctx.CareerReal.flow, key = ctx.CareerReal.adapter.storageKey, R = ctx.CareerCore.records;
  let st = flow.newCareer({ name: '테스트', quickMode: true, role: 'B', position: 'SS', prole: 'SP', number: 7, look: { skin: 0, hair: 0, hairColor: 0, beard: 0, eyes: 0 }, seed: 5 });
  flow.chooseType(st, st.player.recommendedType);
  for (let i = 0; i < 40 && st.records.length < 3; i++) {
    if (st.offer) { try { flow.negotiate(st, st.offer.kind === 'yearly' ? 'accept' : (st.offer.options[0] || {}).id || 'stay'); } catch (e) { st.offer = null; } }
    if (st.stage === 'draft') { flow.runDraft(st); flow.enterPro(st, 7); continue; }
    flow.quickSeason(st);
    for (let k = 0; k < 6; k++) {
      const bx = st.stage === 'hs' ? st.hs : st.season;
      if (!bx || !bx.pending) break;
      const e = flow.eventOf(st, bx.pending.id);
      await flow.resolvePending(st, e && e.kind === 'choice' ? e.choices[0].id : undefined);
    }
  }
  assert.ok(st.records.length >= 3, '프로 3시즌: ' + st.records.length);
  st.records[1].league = 'jp'; st.records[2].league = 'us';   // 리그만 바꿔 화면 나누기 확인
  store.set(key, flow.save(st));
  const T = JSON.parse(read('career/data/tuning.json'));
  const box = dom.document.createElement('div');
  ctx.CareerUI.app.mount(box, { core: ctx.CareerCore, adapter: ctx.CareerReal.adapter, tuning: T, events: { events: [] }, flow, storage: { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, v10: true, leagueNames: { kbo: 'KBO', jp: 'NPB', us: 'MLB' } });
  while (queue.length) queue.shift()();
  const rec = dom.find(box, (n) => n.tag === 'button' && n.attrs['data-act'] === 'records');
  assert.ok(rec, '기록실 버튼'); rec.fire('click'); while (queue.length) queue.shift()();
  const cur = flow.load(store.get(key));
  assert.equal(cur.records.filter((r) => r.league === 'jp').length, 1, '저장에서도 리그 유지');
  const txt = box.textContent;
  assert.ok(/정규시즌 · 전체/.test(txt));
  const at = (re) => txt.search(re);
  assert.ok(at(/정규시즌 · KBO \(1시즌\)/) > 0 && at(/정규시즌 · KBO/) < at(/정규시즌 · NPB \(1시즌\)/) && at(/NPB \(1시즌\)/) < at(/정규시즌 · MLB \(1시즌\)/), 'KBO → NPB → MLB 순서');
  for (const lg of ['kbo', 'jp', 'us']) assert.ok(dom.find(box, (n) => n.attrs && n.attrs['data-act'] === 'totals-reg-' + lg + '-B'), lg);
  const pa = (lg) => R.totals(cur.records.filter((r) => (r.league || 'kbo') === lg)).bat.pa;
  assert.equal(pa('kbo') + pa('jp') + pa('us'), R.totals(cur.records).bat.pa, '리그별 합 = 전체');
  assert.deepEqual(errors, []);
});

test('v10 끝내기 타점: 안타가 아니어도 경기를 끝낸 타점(밀어내기·희생플라이·땅볼)은 적시타 반응, 병살 타점은 제외', () => {
  const cases = [[{ bb: 1, rbi: 1 }, 0, 'hit_rbi'], [{ sf: 1, rbi: 1 }, 1, 'hit_rbi'], [{ rbi: 1, ab: 1 }, 1, 'hit_rbi'], [{ hbp: 1, rbi: 1 }, 0, 'hit_rbi'], [{ rbi: 1, ab: 1 }, 2, 'gidp'], [{ bb: 1 }, 0, 'walk']];
  for (const [stt, outs, want] of cases) {
    const r = playOnce('bases_loaded_at_bat', { side: 'B', outs: 0, bases: () => [true, true, true], lead: 0 }, { position: 'SS', stats: { contact: 61, power: 55 } });
    const { f, G } = r;
    const me = G.home.lineup[G.home.idx];
    Object.assign(me.st, stt); G.outs += outs; if (stt.rbi) G.walkoff = true;
    f.wraps.nextBatter();
    f.log.later.shift()();
    assert.equal(r.done(), want, JSON.stringify(stt) + ' 아웃 ' + outs);
  }
  const src = read('career/engine/sim.js');
  assert.match(src, /if \(wo && n > 0 && !\(adv && adv\.dp\)\) return 'hit_rbi';/);
});


test('투타 방향·투구 폼·고유 폼: 만들기 화면에서 고르고, 저장·복원, 직접 플레이 선수 행까지 이어진다', async () => {
  const { ctx, dom, queue, errors } = load();
  ctx.pfDraw = () => Array.from({ length: 32 }, () => Array.from({ length: 32 }, () => null));   // 본게임 도트 얼굴 대신
  dom.document.createElementNS = (ns, tag) => dom.document.createElement(tag);
  ctx.careerFormList = () => [
    { sc: 'name', key: '가나', label: '가나', type: 'p', arm: 'under' },
    { sc: 'card', key: '["2009 다라","1","P"]', label: '마바 (2009 다라)', type: 'p', arm: 'side' },
    { sc: 'name', key: '사아', label: '사아', type: 'b' },
    { sc: 'name', key: '__proto__', label: '나쁜', type: 'p' }
  ];
  const host = ctx.CareerReal.open();
  const app = dom.find(host, (n) => n.className === 'career-app');
  const btn = (act) => dom.find(app, (n) => n.tag === 'button' && n.attrs['data-act'] === act);
  const press = async (act) => { const b = btn(act); assert.ok(b, '버튼 없음: ' + act); b.fire('click'); for (let i = 0; i < 5; i++) await null; while (queue.length) queue.shift()(); };
  const nameInput = dom.find(app, (n) => n.attrs['data-act'] === 'name');
  for (const value of ['', '   ', '　', '!?']) {
    nameInput.value = value;
    for (const role of ['B', 'P', 'TW']) {
      await press('role-' + role);
      assert.equal(app.attrs['data-view'], 'start', role + ' / ' + JSON.stringify(value));
      assert.equal(nameInput.attrs['aria-invalid'], 'true');
      assert.match(app.textContent, /선수 이름을 입력해 주세요/);
      assert.equal(ctx.CareerReal.app.state(), null);
    }
  }
  nameInput.value = '  새싹  ';
  nameInput.fire('input');
  assert.equal(nameInput.attrs['aria-invalid'], 'false');
  for (const role of ['B', 'P']) {
    dom.find(app, (n) => n.attrs['data-act'] === 'name').value = '  새싹  ';
    await press('role-' + role);
    assert.equal(app.attrs['data-view'], 'make');
    await press('back');
  }
  dom.find(app, (n) => n.attrs['data-act'] === 'name').value = '  새싹  ';
  await press('role-TW');
  assert.ok(btn('throws-L') && btn('bats-S') && btn('arm-side') && btn('form-custom'));
  assert.ok(!btn('form-p-0'), '커스터마이징을 누르기 전엔 목록을 숨김');
  await press('form-custom');
  assert.ok(btn('form-p-0') && btn('form-p-1') && btn('form-b-0') && !btn('form-p-2'), '잘못된 키는 목록에서 뺌');
  await press('throws-L'); await press('bats-S');
  await press('form-p-1');
  assert.equal(btn('form-p-1').className, 'btn primary');
  assert.ok(/마바 \(2009 다라\) 고유 폼 \(사이드암\)/.test(app.textContent));
  await press('form-b-0');
  await press('arm-three');   // 기본 폼을 다시 고르면 고유 투구폼은 풀린다
  assert.ok(!/투구폼: 마바/.test(app.textContent));
  await press('form-p-0');
  dom.find(app, (n) => n.attrs['data-act'] === 'number').value = '11';
  await press('make-go');
  const p = ctx.CareerReal.app.state().player;
  assert.equal(p.name, '새싹');
  assert.equal(p.throws, 'L'); assert.equal(p.bats, 'S'); assert.equal(p.arm, 'under', '고유 투구폼의 팔 각도');
  assert.equal(p.form.p.key, '가나'); assert.equal(p.form.b.key, '사아');
  assert.ok(/좌투 언더핸드 · 양타 · 투구폼: 가나 고유 폼 · 타격폼: 사아 고유 폼/.test(app.textContent), app.textContent);
  // 저장·복원
  const { flow } = ctx.CareerReal;
  const back = flow.load(flow.save(ctx.CareerReal.app.state()));
  assert.equal(back.player.throws, 'L'); assert.equal(back.player.bats, 'S'); assert.equal(back.player.arm, 'under');
  assert.equal(back.player.form.p.sc, 'name'); assert.equal(back.player.form.b.key, '사아');
  // 직접 플레이 선수 행
  const T = require('../career/data/tuning.json');
  const pr = realPlay.rowOf({ player: back.player }, 'P', T), br = realPlay.rowOf({ player: back.player }, 'B', T);
  assert.equal(pr.hand, 'L'); assert.equal(pr.arm, 'under'); assert.deepEqual(JSON.parse(JSON.stringify(pr.careerForm)), { p: { sc: 'name', key: '가나' } });
  assert.equal(br.hand, 'S'); assert.deepEqual(JSON.parse(JSON.stringify(br.careerForm)), { b: { sc: 'name', key: '사아' } });
  assert.deepEqual(errors, []);
});

test('투타 방향 기본값·망가진 저장: 예전 저장은 우투우타·오버핸드, 이상한 값은 기본값으로', () => {
  const C = require('../career/core/create.js');
  const p = C.applyStyle({ role: 'P' }, { throws: 'X', bats: 'L', arm: 'sub', form: { p: { sc: 'name', key: 'constructor' }, b: { sc: 'name', key: '가' } } });
  assert.equal(p.throws, 'R'); assert.equal(p.arm, 'over'); assert.equal(p.bats, undefined); assert.equal(p.form, undefined);
  const b = C.applyStyle({ role: 'B' }, {});
  assert.equal(b.throws, 'R'); assert.equal(b.bats, 'R'); assert.equal(b.arm, undefined);
  assert.equal(C.cleanFormRef({ sc: 'x', key: '가' }), null);
  assert.equal(C.cleanFormRef({ sc: 'card', key: 'a'.repeat(121) }), null);
  const old = realPlay.rowOf({ player: { name: '가', role: 'P', prole: 'SP', traits: [], stats: { control: 50, stuff: 50, velo: 145 }, pitches: [] } }, 'P', require('../career/data/tuning.json'));
  assert.equal(old.hand, 'R'); assert.equal(old.arm, 'over'); assert.equal(old.careerForm, undefined);
});

test('본게임 고유 폼 연결: careerFormList가 forms.json에서 목록을 만들고, fmPick이 고른 폼을 쓰며, 선수 행이 careerForm을 옮긴다', () => {
  const html = read('index.html');
  assert.ok(html.includes("return fmPick(pit,'p')") && html.includes("const form=fmPick(b,'b')||n9DefaultBatForm(b);") && html.includes("J=fmFrame('bat',fT,hand,form);"), '투구·타격 모두 fmPick');
  assert.ok(/const carryCareer=[^\n]*careerForm/.test(html), 'carryCareer가 careerForm을 옮김');
  const grab = (re) => { const m = html.match(re); assert.ok(m, String(re)); return m[0]; };
  const src = [grab(/function fmName\([^\n]*/), grab(/function fmOf\([^\n]*/), grab(/function fmKey\([^\n]*/), grab(/function fmPick\([^\n]*/), grab(/function careerFormList\(\)\{[\s\S]*?\n  return items\.map[^\n]*/)].join('\n');
  const raw = JSON.parse(read('data/forms.json'));
  const FORMS = { card: Object.assign(Object.create(null), raw.card), name: Object.assign(Object.create(null), raw.name) };
  const ctx = { FORMS, DB: db.players.filter((p) => p.sourceKind !== 'special') };
  vm.createContext(ctx);
  vm.runInContext(src + '\nthis.careerFormList=careerFormList;this.fmPick=fmPick;', ctx);
  const L = ctx.careerFormList();
  assert.ok(L.length >= 5 && L.length <= Object.keys(raw.card).length + Object.keys(raw.name).length * 2);
  assert.ok(L.every((x) => typeof x.label === 'string' && x.label && (x.type === 'p' || x.type === 'b')));
  assert.equal(new Set(L.map((x) => x.type + JSON.stringify((raw[x.sc][x.key] || {})[x.type]))).size, L.length, '같은 폼은 한 번만');
  const under = L.find((x) => x.sc === 'card');
  assert.equal(under.arm, 'under', '카드 고유 폼은 그 선수 팔 각도');
  const f = ctx.fmPick({ name: '아무개', careerForm: { p: { sc: under.sc, key: under.key } } }, 'p');
  assert.deepEqual(f, raw.card[under.key].p);
  assert.equal(ctx.fmPick({ name: '아무개', careerForm: { p: { sc: 'name', key: '__proto__' } } }, 'p'), null);
});

test('직접 플레이 기록 한 줄: 본게임 경기 화면 성적 차이로 홈런·타점, 세이브·홀드·블론(이어받은 주자 득점 제외)', () => {
  const ml = realPlay.momentLine;
  // 타자: 만루 홈런
  let c = { side: 'B', st0: { pa: 3, ab: 3, h: 1, hr: 0, rbi: 0, r: 0, k: 1 }, me: { st: { pa: 4, ab: 4, h: 2, hr: 1, rbi: 4, r: 1, k: 1 } } };
  let l = ml(c, 'grand_slam', 0);
  assert.deepEqual([l.bat.pa, l.bat.ab, l.bat.h, l.bat.hr, l.bat.rbi, l.bat.r, l.bat.so], [1, 1, 1, 1, 4, 1, 0]);
  assert.equal(ml({ side: 'B', st0: { pa: 2 }, me: { st: { pa: 2 } } }, undefined, 0), null, '타석을 못 마치면 기록 없음');
  // 투수: 9회 1점 리드 무사에서 세 타자 처리 → 세이브
  const P = (st0, st, extra) => Object.assign({ side: 'P', st0, me: { st, pc: 15 }, pc0: 0, outs0: 0, runs0: 2, lead0: 1, on0: 0, inning: 9, inh: [] }, extra);
  l = ml(P({ outs: 0, h: 0, k: 0 }, { outs: 3, h: 1, k: 2, r: 0, er: 0 }), 'save', 2);
  assert.deepEqual([l.pit.outs, l.pit.so, l.pit.tbf, l.pit.sv, l.pit.svo, l.pit.hld, l.pit.pc], [3, 2, 4, 1, 1, 0, 15]);
  // 리드를 잃으면 블론
  l = ml(P({ outs: 0 }, { outs: 2, h: 2, r: 1, er: 1 }), 'blown', 3);
  assert.equal(l.pit.bs, 1); assert.equal(l.pit.sv, 0);
  // 7회 만루 구원: 이어받은 주자 득점은 실점에서 뺀다, 리드 지키면 홀드
  const runner = { st: { r: 0 } };
  c = P({ outs: 0, r: 0, er: 0 }, { outs: 3, h: 1, r: 1, er: 1 }, { inning: 7, lead0: 3, on0: 3, inh: [{ b: runner, r0: 0 }] });
  runner.st.r = 1;
  l = ml(c, 'escape', 3);
  assert.equal(l.pit.r, 0); assert.equal(l.pit.er, 0); assert.equal(l.pit.hld, 1); assert.equal(l.pit.sv, 0);
});

test('해외 42구단은 실제 홈구장을 사용하고 저장 복원과 직접 플레이에도 유지된다', () => {
  const { ctx } = load();
  const data = JSON.parse(/var DATA = (\{.*?\});\nvar CSS/s.exec(bundle)[1]);
  const {mapping}=require(path.join(ROOT,'assets','stadium-2026.js'));
  const overseas = [...data.abroad.us.clubs, ...data.abroad.jp.clubs];
  const pool=data.usHome.ids;
  assert.equal(overseas.length,42);
  assert.equal(pool.length,30);
  assert.equal(new Set(overseas.map(c=>data.parkIds[c.id])).size,42);
  for(const c of overseas){
    assert.equal(data.parkIds[c.id],mapping[c.id],c.name);
    assert.ok(c.park&&c.park.dims&&c.park.wall>0,c.name);
    assert.deepEqual(data.usHome.dims[mapping[c.id]],c.park);
  }
  const HP=realPlay.homePark;
  const by=(lg,name)=>data.abroad[lg].clubs.find(c=>c.name.includes(name));
  const dodgers=by('us','다저스'), tigers=by('jp','한신'), hawks=by('jp','소프트뱅크');
  assert.equal(HP({...dodgers,lg:'us'}, {},data.parkIds,pool),'dodger');
  assert.equal(HP({...tigers,lg:'jp'}, {},data.parkIds,pool),'koshien');
  assert.equal(HP({...hawks,lg:'jp'}, {},data.parkIds,pool),'paypay');
  assert.equal(HP({id:'zz',lg:'jp'}, {},{},pool),null);
  const clubs=data.abroad.us.clubs.map(c=>({...c,lg:'us'})).concat(data.abroad.jp.clubs.map(c=>({...c,lg:'jp'})));
  for(const c of [dodgers,tigers,hawks]){
    const f=fakeHost(), lg=c.id[0]==='u'?'us':'jp', {document}=fakeDom();
    const play=realPlay.create({host:f.H,clubs,parkIds:data.parkIds,homePool:pool,lookRow:realArt.lookRow,random:()=>0.3});
    const player={name:'테스트',teamId:'c01',abroad:{league:lg,from:'c01',team:c.id},history:[{league:lg,team:c.id,season:9}],stats:{contact:60,power:50},position:'SS',look:{}};
    const restored=JSON.parse(JSON.stringify(player));
    play.mount(document.createElement('div'),{doc:document,state:{stage:'pro',player:restored},event:evOf('pinch_hit_9th'),live:{side:'B',outs:1,bases:()=>[false,false,false],lead:0},tuning:{pitches:{list:[{id:'ff',label:'포심'}]}},onDone(){}});
    assert.equal(f.log.started.game.park,mapping[c.id]);
    assert.equal(f.log.started.names[0],c.key);
    assert.ok(clubs.some(o=>o.key===f.log.started.names[1]&&o.lg===lg));
  }
  assert.ok(ctx.CareerReal);
});

test('v10 해외 소속 이벤트 문구: {team}은 지금 뛰는 해외 구단 이름(국내 원소속팀 아님)', async () => {
  const { ctx, dom, queue, store, errors } = load();
  ctx.CareerReal.open();
  const flow = ctx.CareerReal.flow, key = ctx.CareerReal.adapter.storageKey;
  let st = await proCareer(flow, 12, 'B');
  st.player.superProspect = true;
  const of = flow.startAbroad(st, 'jp', 7);
  if (!st.offer.options.length) st.offer.options.push({ id: 'a1', lg: 'jp', team: 'j03', years: 2, perYear: 50000, total: 100000, optOut: false });
  flow.negotiate(st, st.offer.options[0].id);
  assert.ok(of);
  const team = flow.myTeam(st);
  assert.ok(/^j\d{2}$/.test(team), team);
  const all = flow.allTeams(), name = (id) => all.find((t) => t.id === id).name;
  st.season.pending = { id: 'fan_meeting', phase: 'regular' };
  store.set(key, flow.save(st));
  const T = JSON.parse(read('career/data/tuning.json'));
  const EV = JSON.parse(read('career/data/events.json'));
  const box = dom.document.createElement('div');
  ctx.CareerUI.app.mount(box, { core: ctx.CareerCore, adapter: ctx.CareerReal.adapter, tuning: T, events: EV, flow, storage: { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, v10: true });
  while (queue.length) queue.shift()();
  const cont = dom.find(box, (n) => n.tag === 'button' && /이어하기|continue/.test(n.attrs['data-act'] || ''));
  if (cont) { cont.fire('click'); while (queue.length) queue.shift()(); }
  const go = dom.find(box, (n) => n.tag === 'button' && /event|pending/.test(n.attrs['data-act'] || ''));
  if (go && !/팬 사인회/.test(box.textContent)) { go.fire('click'); while (queue.length) queue.shift()(); }
  assert.ok(/팬 사인회에 와 달라는/.test(box.textContent), box.textContent.slice(0, 400));
  assert.ok(box.textContent.includes(name(team) + ' 팬 사인회'), '해외 구단 이름');
  assert.ok(!box.textContent.includes(name(st.player.teamId) + ' 팬 사인회'), '국내 원소속팀 아님');
  assert.deepEqual(errors, []);
});

test('역대 선수 계정 저장: 게스트·이 기기·계정 기록을 합치고(같은 선수 한 번), 로그인 중에는 계정 칸에 저장, 시즌별 기록 함께, 용량 넘치면 오래된 기록부터 뺌', () => {
  const { ctx, store, errors } = load();
  const LG = ctx.CareerReal.legends, KEY = 'dny-career:career:legends';
  const ent = (cid, name) => ({ cid, name, role: 'B', number: 7, look: {}, team: null, teams: [], leagues: [], seasons: 1, lastAge: 30, peakOvr: 70, champs: 0, war: 1, oneClub: false, hof: false, retiredNo: null, champList: [], milestones: [], reg: { bat: {}, pit: {} }, post: { bat: {}, pit: {} } });
  const rec = JSON.stringify({ v: 2, role: 'B', rows: [{ season: 1, age: 20 }] });
  store.set(KEY, JSON.stringify({ v: 2, list: [ent('g1', '게스트'), ent('a1', '겹침')] }));
  store.set(KEY + ':rec:g1', rec);
  const remote = { list: JSON.stringify({ v: 2, list: [ent('a1', '겹침'), ent('a2', '계정')] }), rec: { a2: rec, 'BAD ID': rec, a1: 'not json' } };
  let pushed = 0; ctx.careerLegendsChanged = () => { pushed++; };
  LG.setUid('uid_1');
  const moved = LG.merge('uid_1', remote);
  assert.equal(moved, 1, '게스트에서 새로 옮긴 선수 1명');
  const acc = JSON.parse(store.get(KEY + '@uid_1')).list.map((x) => x.cid);
  assert.deepEqual(acc, ['a1', 'a2', 'g1']);
  assert.ok(store.get(KEY + '@uid_1:rec:g1') && store.get(KEY + '@uid_1:rec:a2') && !store.get(KEY + '@uid_1:rec:a1'), '시즌별 기록(깨진 것은 버림)');
  LG.clearGuest();
  assert.equal(store.get(KEY), undefined); assert.ok(store.get(KEY + '_bak'));
  const p = LG.pack('uid_1');
  assert.equal(typeof p.list, 'string'); assert.deepEqual(Object.keys(p.rec).sort(), ['a2', 'g1']);
  assert.deepEqual(Object.keys(LG.pack('uid_1', 1).rec), ['g1'], '줄이면 최근 선수 기록만');
  assert.deepEqual(Object.keys(LG.pack('uid_1', 0).rec), []);
  assert.equal(LG.pack('../x'), null, '이상한 계정 id는 거부');
  // 로그인 중 화면이 저장하면 계정 칸에 쓰이고 계정 저장을 부른다
  ctx.CareerReal.open();
  const s = LG.store(ctx.localStorage);
  s.setItem(KEY, JSON.stringify({ v: 2, list: [] }));
  assert.equal(store.get(KEY + '@uid_1'), '{"v":2,"list":[]}'); assert.equal(store.get(KEY), undefined);
  assert.equal(pushed, 1);
  s.setItem('dny-career:career', 'x'); assert.equal(pushed, 1, '진행 중 선수는 계정에 올리지 않음');
  assert.match(LG.note(), /불러오는 중/); LG.setReady(true); assert.match(LG.note(), /구글 계정에 저장/);
  LG.setUid(null);
  s.setItem(KEY, 'g'); assert.equal(store.get(KEY), 'g', '로그아웃하면 이 기기(게스트) 칸'); assert.equal(pushed, 1);
  assert.match(LG.note(), /이 기기에만/);
  assert.deepEqual(errors, []);
});

test('역대 선수 순위표: 최근 선수만 두고, 계정 묶음은 정한 수만 올리며, 삭제·게스트 비우기에 함께 지워진다', () => {
  const { ctx, store, errors } = load();
  const LG = ctx.CareerReal.legends, KEY = 'dny-career:career:legends', KEEP = JSON.parse(read('career/data/tuning.json')).legacy;
  const ids = Array.from({ length: KEEP.maxRankBooks + 2 }, (_, i) => 'p' + i), book = JSON.stringify({ v: 2, b: [], n: [2, []] });
  store.set(KEY, JSON.stringify({ v: 2, list: ids.map((cid) => ({ cid, name: '선수', role: 'B' })) }));
  ids.forEach((c) => store.set(KEY + ':rank:' + c, book));
  LG.merge('u1', { list: JSON.stringify({ v: 2, list: [] }), rec: {}, rank: { 'BAD ID': book, p0: 'not json' } });
  const kept = ids.filter((c) => store.has(KEY + '@u1:rank:' + c));
  assert.deepEqual(kept, ids.slice(-KEEP.maxRankBooks));
  assert.deepEqual(Object.keys(LG.pack('u1').rank).sort(), ids.slice(-KEEP.cloudRankBooks).sort());
  assert.equal(LG.pack('u1', null, 0).rank, undefined, '용량이 넘치면 순위표부터 뺀다');
  LG.clearGuest();
  assert.ok(!ids.some((c) => store.has(KEY + ':rank:' + c)));
  LG.merge('u1', { list: JSON.stringify({ v: 2, list: [] }), rec: {}, deleted: [ids.at(-1)] });
  assert.ok(!store.has(KEY + '@u1:rank:' + ids.at(-1)), '다른 기기에서 지운 선수');
  // 저장 공간이 모자라도 역대 선수 합치기는 끝까지 된다
  const set = ctx.localStorage.setItem;
  ctx.localStorage.setItem = (k, v) => { if (k.includes(':rank:')) throw new Error('quota'); set(k, v); };
  LG.merge('u2', { list: store.get(KEY + '@u1'), rec: {}, rank: { p5: book } });
  assert.ok(store.has(KEY + '@u2'));
  assert.deepEqual(errors, []);
});

test('시즌별 순위표 묶음: 실제 시즌과 가상 시즌 모두 저장 전 순위표와 이름·기록·고급 지표가 같다', async () => {
  const { ctx } = load();
  ctx.btoa = btoa; ctx.atob = atob;
  ctx.CareerReal.open();
  const F = ctx.CareerReal.flow, H = ctx.CareerCore.playerHistory, names = ctx.CareerReal.historyNames, adv = ctx.CareerReal.rankAdvanced;
  let st = F.newCareer({ name: '테스트', role: 'B', position: 'SS', number: 7, look: { skin: 0, hair: 0, hairColor: 0, beard: 0, eyes: 0 }, seed: 5, debutYear: 2026 });
  F.chooseType(st, st.player.recommendedType);
  while (st.stage === 'hs') { const r = F.step(st); if (r.kind === 'event') await resolveAuto(F, st); }
  F.runDraft(st); F.enterPro(st, 7);
  const boards = [];
  for (let i = 0; i < 2; i++) {
    if (st.offer) F.negotiate(st);
    st = await playSeason(F, st);
    boards.push(JSON.parse(JSON.stringify(F.finishSeason(st).rankSummary)));
  }
  const book = H.openArchive(JSON.parse(JSON.stringify(H.archive(st.rankHistory, names(st)))));
  assert.equal(book.seasons.join(), '1,2');
  boards.forEach((o) => {
    const got = H.archiveBoard(book, o.seasonNo, { row: st.records[o.seasonNo - 1], own: o.teams[o.own].name, games: F.gamesIn('kbo', o.year), advanced: adv });
    assert.ok(o.calendar.every((c) => c.g === got.games));
    for (const side of ['bat', 'pit']) {
      assert.equal(got[side].length, o.board[side].length);
      const by = new Map(got[side].map((r) => [r.id, r]));
      o.board[side].forEach((r) => {
        const x = by.get(r.id === 'me' ? 'me' : r.historyId);
        assert.ok(x, r.historyId);
        if (r.id !== 'me') { assert.equal(x.name, r.name); assert.equal(x.team, o.teams[r.team].name); }
        for (const k of Object.keys(x.stats)) assert.equal(x.stats[k] + 0, r.stats[k] + 0, r.historyId + ' ' + k);
      });
    }
  });
});

test('자산: 빌딩·그랜드투어러 수납, 그랜드투어러는 새 홈구장으로, 원소속팀 복귀 신뢰, 가상 주식 매수·일부 매도·저장', async () => {
  const { ctx } = load();
  ctx.CareerReal.open();
  const flow = ctx.CareerReal.flow, C = ctx.CareerCore, S = C.stocks, P = C.perks;
  let st = await proCareer(flow, 6, 'B');
  flow.enterPro(st, 7);
  // 수납: 빌딩·그랜드투어러도
  st.perks = { owned: ['tower', 'gt'], locations: {} };
  assert.ok(P.storeHouse(st, 'tower', true) && P.storeHouse(st, 'gt', true));
  assert.equal(JSON.stringify(P.clean(st.perks).storedHouses), '["tower","gt"]');
  assert.equal(P.backdrop(st, 'jamsil', 'jamsil').length, 0);
  P.storeHouse(st, 'gt', false); P.storeHouse(st, 'tower', false);
  assert.equal(P.backdrop(st, 'sajik', 'sajik').sort().join(), 'gt,tower', '홈구장 따라감');
  assert.equal(P.backdrop(st, 'gwangju', 'gwangju').join(), 'tower', '챔필은 기존 스포츠카 전용');
  // 원소속팀 복귀: 감독·구단 신뢰 유지
  const home = st.player.teamId;
  st.status.clubTrust = 81; st.status.managerTrust = 73;
  st.offer = { kind: 'abroad', league: 'us', rookie: false, options: [{ id: 'a1', lg: 'us', team: 'u05', years: 1, perYear: 50000, total: 50000, optOut: true }] };
  flow.negotiate(st, 'a1');
  assert.equal(st.status.clubTrust, 50); assert.equal(st.player.trustBy[home].club, 81);
  st = flow.load(flow.save(st));
  flow.returnHome(st);
  assert.equal(st.player.teamId, home);
  assert.equal(st.status.clubTrust, 81); assert.equal(st.status.managerTrust, 73);
  // 협상 마찰 2회 이상이면 구단 신뢰만 처음 값
  st.player.troubles = { u05: 2 }; st.player.trustBy.u05 = { club: 90, manager: 88 };
  st.offer = { kind: 'abroad', league: 'us', rookie: false, options: [{ id: 'a1', lg: 'us', team: 'u05', years: 1, perYear: 50000, total: 50000, optOut: true }] };
  flow.negotiate(st, 'a1');
  assert.equal(st.status.clubTrust, 50); assert.equal(st.status.managerTrust, 88);
  // 주식
  assert.ok(S.ready() && S.list().length >= 200 && S.etfs().length >= 8);
  st.stage = 'pro';
  for (let i = 0; i < 5; i++) S.tick(st);
  const id = S.offers(st)[0], cash = P.wallet(st).cashWon + 5e8;
  st.records = (st.records || []).concat([{ season: 90, salary: 2000000 }]);
  const before = P.wallet(st).cashWon, b = S.buy(st, id, 4, P.wallet(st).cashWon);
  assert.ok(b && b.q === 4 && P.wallet(st).cashWon === before - b.cost, '매수 금액만큼 현금 감소');
  const s1 = S.sell(st, id, 1);
  assert.ok(s1 && S.holding(st, id).q === 3, '일부 매도');
  assert.equal(S.buy(st, 'k001', 1e9, cash), false, '잔액 초과 거절');
  const sum = S.summary(st);
  assert.equal(sum.rows.length, 1); assert.ok(Number.isFinite(sum.rate));
  const again = flow.load(flow.save(st));
  assert.equal(JSON.stringify(again.stocks.hold), JSON.stringify(st.stocks.hold)); assert.equal(again.stocks.flow, st.stocks.flow);
  assert.equal(S.price(again, id), S.price(st, id), '같은 씨앗이면 같은 시세');
  const t0 = st.stocks.tick; S.tick(st); assert.equal(st.stocks.tick, t0 + 1);
});

test('선수키우기 홈: 위젯 버튼 없이 자산과 현재 단계 진행을 나란히 표시한다',async()=>{
  const {ctx,dom,store,errors}=load();ctx.CareerReal.open();
  const F=ctx.CareerReal.flow,A=ctx.CareerReal.adapter,C=ctx.CareerCore;
  const st=await proCareer(F,12,'B');F.enterPro(st,7);
  assert.equal(F.widgetLine(st),null, '첫 시즌에는 직전 기록 없음');
  st.seasonNo=2;st.season.no=2;st.season.starts=7;
  const archived=C.records.seasonRow(1,st.player,F.ovr(st),{bat:{g:4,ab:10,pa:10,h:3,hr:2,rbi:5,sb:1}});
  archived.salary=50000;
  st.records.push(archived);
  assert.equal(F.widgetLine(st),archived, '직전 시즌 위젯 데이터 유지');
  const now={...archived,season:2};
  assert.equal(F.widgetLine({...st,records:[archived,now]}),archived);
  assert.equal(F.widgetLine({...st,stage:'retired',records:[archived,now]}),now);
  st.stove={...F.load(F.save(st)).stove,done:true};   // 스토브리그 이벤트를 마친 시즌
  ctx.NineCareerWidget={send:()=>assert.fail('위젯을 자동으로 보내면 안 됨')};
  for (const [phase,quick,act,label] of [
    ['regular',false,'play','경기 진행'],['post',false,'play','가을야구 진행'],
    ['end',false,'finish','시즌 결산'],['regular',true,'quick-season','다음 시즌으로']
  ]) {
    st.season.phase=phase;st.season.day=phase==='regular'?0:F.schedule(st).length;st.quickMode=quick;
    const before=F.save(st);store.set(A.storageKey,before);
    const app=dom.document.createElement('div');
    const UI=ctx.CareerUI.app.mount(app,{core:C,adapter:A,tuning:JSON.parse(read('career/data/tuning.json')),events:{events:[]},flow:F,storage:{getItem:key=>store.get(key)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},v10:true});
    const actEl=(id)=>dom.find(app,n=>n.attrs['data-act']===id);
    assert.equal(actEl('widget-send'),null);
    assert.doesNotMatch(app.textContent,/위젯 설치/);
    const assets=actEl('perks-open'), next=actEl(act);
    assert.ok(assets && next);
    assert.equal(next.textContent,label);
    assert.equal(assets.parent,next.parent);
    assert.equal(assets.parent.attrs['data-menu'],'season-actions');
    assert.deepEqual(assets.parent.children.map(n=>n.attrs['data-act']),['perks-open',act]);
    const check=F.save(UI.state());
    assets.fire('click');
    assert.ok(actEl('perks-back'));
    actEl('perks-back').fire('click');
    assert.ok(actEl(act));
    assert.equal(F.save(UI.state()),check);
    assert.equal(store.get(A.storageKey),before);
  }
  assert.deepEqual(errors,[]);
});

test('가을사나이: 실제 경기 연동은 커리어 가을야구 상황만 별도 플래그로 전달', () => {
  const B = { side: 'B', outs: 0, bases: () => [false, false, false] };
  const pl = { role: 'B', traits: ['가을사나이'], stats: { contact: 60, power: 70 } };
  for (const post of [true, false]) {
    const { f } = playOnce('pinch_hit_9th', { ...B, post }, pl);
    assert.equal(f.log.careerPostseason, post);
    assert.equal(f.log.started.game.careerPostseason, undefined, '외부 경기 대진에는 플래그를 넣지 않는다');
    const row = f.log.started.rosters[0].lineup.find((r) => r.name === '테스트');
    assert.equal(row.contact, 60, '본게임 특성 엔진에서만 보정');
    assert.deepEqual(row.traitSlots, ['가을사나이']);
  }
});

test('가을사나이: 본게임 특성의 타격·투구·체력 보정과 가을야구 판정', () => {
  const js = read('index.html');
  const parts = (pre) => js.split('\n').find((l) => l.startsWith(pre));
  const ctx = require('node:vm').createContext({
    G: {}, PSG: false, isPitObj: (p) => p.isP, oppChamp: () => false,
    fieldTeam: () => ({}), batTeam: () => ({}), teamOfP: () => null,
    n9Finite: (v, d) => Number.isFinite(v) ? v : d, n9Boost: () => 1,
    hasTrait: (p) => !!p.trait
  });
  const trait = parts("  '가을사나이':").split('//')[0].trim().replace(/,$/, '');
  const src = [parts('const au84='), parts('const auRate='), parts('const auUp='), 'const lateGame=()=>false', parts('const pLimit='), parts('const psOn=')].join('\n') +
    '\n(' + [
      'const t=({' + trait + '})["가을사나이"]',
      'const b={contact:65,power:82},p={isP:true,control:79,stuff:89,stamina:70,trait:true}',
      'const regular=pLimit(p), activeRegular=t.act(b)',
      'G={careerPostseason:true}',
      'return [activeRegular, t.act(b), t.act(p), t.c(b), t.p(b), t.ctl(p), t.s(p), regular,pLimit(p),pLimit({...p,trait:false}),G.ps]'
    ].map((line,i,a) => i===0 ? '()=>{ '+line : line).join(';') + '})()';
  const result = require('node:vm').runInContext(src, ctx);
  assert.deepEqual(Array.from(result), [false,true,true,19,4,5,4,77.5,88,77.5,undefined]);
});

test('가을사나이: 선수키우기 정규·포스트시즌·퀵 결승에서 실행 컨텍스트를 구분', async () => {
  const { ctx } = load();
  ctx.CareerReal.open();
  const flow = ctx.CareerReal.flow;
  const st = await proCareer(flow, 31, 'B');
  flow.enterPro(st, 7);
  st.season.pending = { id: 'pinch_hit_9th', phase: 'regular' };
  assert.equal(flow.liveMoment(st).post, false);
  st.season.phase = 'post';
  st.season.pending = { id: 'pinch_hit_9th', phase: 'PO' };
  assert.equal(flow.liveMoment(st).post, true);
  st.quickMode = true;
  st.season.pending = { id: 'pinch_hit_9th', phase: 'KS' };
  assert.equal(flow.liveMoment(st).post, true);
});

test('시즌 결산: 빌딩 임대료가 있는 14번째 시즌도 결산 화면·다음 시즌·저장 정상', async () => {
  const { ctx, dom, queue, store, errors } = load();
  ctx.CareerReal.open();
  const { flow, adapter } = ctx.CareerReal;
  const key = adapter.storageKey;
  let st = await proCareer(flow, 12, 'B');
  flow.enterPro(st, 7);
  st.seasonNo = st.season.no = 14;
  st.perks = { owned: ['tower'], locations: {} };
  st = await playSeason(flow, st);
  store.set(key, flow.save(st));
  const box = dom.document.createElement('div');
  ctx.CareerUI.app.mount(box, {
    core: ctx.CareerCore, adapter, flow, tuning: JSON.parse(read('career/data/tuning.json')),
    events: { events: [] }, v10: true,
    storage: { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  });
  const byAct = (act) => dom.find(box, (n) => n.attrs['data-act'] === act);
  const press = (act) => {
    const button = byAct(act);
    assert.ok(button, act + ' / ' + box.textContent.slice(0, 300));
    button.fire('click');
    while (queue.length) queue.shift()();
  };
  if (byAct('continue')) press('continue');
  press('finish');
  assert.match(box.textContent, /14번째 시즌 결산/);
  const saved = flow.load(store.get(key));
  assert.equal(saved.seasonNo, 15);
  assert.equal(saved.records.at(-1).season, 14);
  const rent = saved.perks.rents[14];
  assert.ok(rent > 0);
  assert.ok(box.textContent.includes('빌딩 임대료 입금 ' + ctx.CareerCore.salary.wonText(rent)));
  assert.match(box.textContent, /능력치 성장/);
  press('next-season');
  assert.equal(box.attrs['data-view'], 'home');
  assert.equal(flow.load(store.get(key)).perks.rents[14], rent, '임대료가 중복 입금되지 않음');
  assert.deepEqual(errors, []);
});


test('폐기·통합된 특성: 묶음이 본게임의 새 이름 함수를 쓰고 불러올 때 겹친 이름은 하나로 합친다', () => {
  const js = read('index.html'), pick = (k) => js.split('\n').find((l) => l.startsWith(k));
  const rename = require('node:vm').runInNewContext(pick('const N9_OLD_TRAIT=') + '\n' + pick('const n9RunTrait=') + '\nn9RunTrait');
  assert.deepEqual(['대주자', '스틸러', '지명수비', '대타 신화', '수비왕', '거포', '__proto__', 'constructor'].map(rename),
    ['대도', '대도', '슈퍼 서브', '슈퍼 서브', '땅볼 유도', '거포', '__proto__', 'constructor']);
  const flow = read('career/ui/flow.js');
  assert.match(flow, /p\.traits\.map\(nowName\)\.filter/);
  assert.match(flow, /p\.traitOffer\.map\(nowName\)\.filter/);
  assert.match(read('assets/career.js'), /rename: function \(name\)/);
});

test('9회 대타: 본게임 슈퍼 서브가 첫 타석에서만 발동, 선발 변형·다른 이벤트·취소는 제외', () => {
  const live = { side: 'B', outs: 1, bases: () => [false, false, false] };
  const player = { role: 'B', position: 'SS', traits: ['슈퍼 서브'], stats: { contact: 60, power: 70 } };
  const plain = evOf('pinch_hit_9th');
  const starter = { ...plain, ...plain.starterView, moment: { ...plain.moment, ...plain.starterView.moment }, asStarter: true };
  const js = read('index.html');
  const trait = js.split('\n').find((l) => l.startsWith("  '슈퍼 서브':")).split('//')[0].trim().replace(/,$/, '');
  const myth = require('node:vm').runInNewContext("const G=null,lateGame=()=>false;" + ['const subLate=', 'const subRate='].map((k) => js.split('\n').find((l) => l.startsWith(k))).join('\n') + '\n({' + trait + '})["슈퍼 서브"]');
  const current = ({ G }) => G.home.lineup[G.home.idx];
  const pinch = playOnce(plain.id, live, player);
  const batter = current(pinch);
  assert.deepEqual(batter.traitSlots, ['슈퍼 서브']);
  assert.equal(batter.entryInning, 9);
  assert.equal(myth.act(batter), true);
  assert.equal(myth.c(batter), 12);
  assert.equal(myth.p(batter), 14);
  assert.equal(pinch.G.away.lineup.some((x) => myth.act(x)), false);
  pinch.f.wraps.nextBatter();
  assert.equal(myth.act(batter), false, '타석 종료 뒤 바로 해제');
  pinch.f.log.later.shift()();
  assert.equal(pinch.play.active(), false);

  const cancelled = playOnce(plain.id, live, player);
  assert.equal(myth.act(current(cancelled)), true);
  cancelled.play.finish(null);
  assert.equal(myth.act(current(cancelled)), false);

  const starting = playOnce(plain.id, { ...live, type: 'at_bat' }, player, starter);
  assert.equal(myth.act(current(starting)), false);
  const ordinary = playOnce('pinch_hit_9th', { ...live, type: 'at_bat' }, player);
  assert.equal(myth.act(current(ordinary)), false);
});

test('슈퍼 유망주는 실제 44세 시즌을 뛰고 다음 시즌 직전에 은퇴한다', async () => {
  const { ctx } = load();
  ctx.CareerReal.open();
  const { flow } = ctx.CareerReal;
  const st = await proCareer(flow, 9, 'B');
  flow.enterPro(st, 7);
  const quick = async (state) => {
    state.quickMode = true;
    for (let i = 0; i < 8; i++) {
      const r = flow.quickSeason(state);
      if (r.kind === 'settled') return r;
      assert.equal(r.kind, 'event');
      await flow.resolvePending(state);
    }
    assert.fail('퀵 시즌 종료 실패');
  };
  await quick(st);
  const seed = flow.save(st);
  const at = (age, superProspect, ovr = 95) => {
    const state = flow.load(seed);
    Object.assign(state.player, { age, superProspect });
    for (const k of Object.keys(state.player.stats)) state.player.stats[k] = ovr;
    return flow.load(flow.save(state));
  };
  assert.equal(flow.canRetire(at(41, false)).forced, false);
  assert.equal(flow.canRetire(at(42, false)).forced, true);
  assert.equal(flow.canRetire(at(44, true, 40)).forced, true, '저오버롤 은퇴 규칙 유지');
  assert.equal(flow.canRetire(at(43, true)).forced, false);
  const veteran = at(44, true);
  assert.equal(flow.canRetire(veteran).forced, false);
  assert.equal(flow.canRetire(veteran).can, true, '자발적 은퇴 유지');
  const end = (await quick(veteran)).res;
  assert.equal(end.row.age, 44);
  assert.equal(veteran.player.age, 45);
  assert.equal(end.retire.forced, true);
  const restored = flow.load(flow.save(veteran));
  assert.equal(flow.canRetire(restored).forced, true);
  assert.throws(() => flow.quickSeason(restored), /진행할 시즌이 없습니다/);
});

test('주루: 본게임 배치와 투구 결산, 다음 타자와 타석이 분리되고 결과 한 번만 전달', () => {
  for (const [which, outcome] of [['hold','runner_hold'],['safe','steal_safe'],['advance','runner_advance'],['out','steal_out']]) {
    const f = fakeHost(), result = [];
    const play = realPlay.create({ host: f.H, clubs: CLUBS, random: () => .5 });
    const { document } = fakeDom();
    play.mount(document.createElement('div'), { doc: document,
      state: {stage:'pro', player:{name:'주루 선수', teamId:'c01', role:'B', position:'CF', stats:{speed:91},look:{}}},
      event:evOf('baserun_steal'), live:{side:'B',type:'baserun',outs:1,bases:()=>[true,false,false]},
      tuning:{pitches:{list:[]}}, onDone:(...parts)=>result.push(parts) });
    const g = f.getG(), runner = g.bases[0], b = runner.b;
    assert.equal(g.careerBaseRunning,true);
    assert.equal(b.name,'주루 선수');
    assert.equal(b.careerSpeed,91);
    assert.notEqual(g.home.lineup[g.home.idx], b);
    assert.deepEqual([g.inning,g.half,g.outs],[8,1,1]);
    if (which==='safe') { b.st.sb=1; g.bases=[null,runner,null]; }
    if (which==='advance') g.bases=[null,runner,null];
    if (which==='out') { b.st.cs=1; g.bases=[null,null,null]; }
    assert.equal(f.wraps.finishPitch(), 'orig:finishPitch');
    f.wraps.finishPitch();
    assert.equal(f.log.later.length,1);
    f.log.later.shift()();
    assert.equal(result.length,1);
    const [k,line]=result[0];
    assert.equal(k,outcome);
    assert.equal(line.runner,true);
    assert.deepEqual(line.bat,{sb:+(which==='safe'),cs:+(which==='out'),r:0});
    assert.equal(g.careerBaseRunning,undefined);
  }
});

test('주루: 자동 결과와 직접 결과가 정규시즌 SB/CS에만 한 번 반영되고 저장 복원된다', async () => {
  const {ctx}=load();ctx.CareerReal.open();
  const {flow}=ctx.CareerReal;
  const fresh=role=>{
    const s=flow.newCareer({name:'주루 선수',role,position:'CF',number:7,seed:11});
    flow.chooseType(s,role==='TW'?{B:s.player.recommendedType,P:s.player.recommendedPtype}:s.player.recommendedType);s.stage='draft';flow.runDraft(s);flow.enterPro(s,7);return s;
  };
  let st=fresh('B');
  const inject=()=>{st.season.pending={id:'baserun_steal',phase:'regular'};};
  inject();
  const player=st.player.teamId, line={side:'B',runner:true,bat:{sb:1,cs:0,r:0,pa:0}};
  const results=await Promise.all([flow.resolvePending(st,'steal_safe',line),flow.resolvePending(st,'steal_safe',line)]);
  assert.ok(results.some(r=>r?.outcome==='steal_safe'));
  st=flow.load(flow.save(st));
  const row=st.season.eng.parts.find(p=>p.team===player).bat;
  assert.equal(row.sb,1);assert.equal(row.cs,0);assert.equal(row.pa,0);assert.equal(row.g,0);
  assert.equal(await flow.resolvePending(st,'steal_safe',line),null);
  const auto=fresh('TW');
  auto.season.pending={id:'baserun_steal',phase:'regular'};
  const ar=await flow.resolvePending(auto);
  assert.ok(['steal_safe','steal_out'].includes(ar.outcome));
  const a=auto.season.eng.parts.find(p=>p.team===auto.player.teamId).bat;
  assert.equal(a.sb+a.cs,1);assert.equal(a.pa,0);assert.equal(a.g,0);
});

test('선수키우기 홈: 기존 선수 이미지를 종합 점수 바로 옆에 정사각형으로 배치', () => {
  const {ctx,dom,queue,store}=load();
  const initial=ctx.CareerReal.open(), F=ctx.CareerReal.flow, adapter=ctx.CareerReal.adapter;
  const st=F.newCareer({name:'김지우 긴 이름 확인',seed:381,role:'B',position:'LF',number:30,look:{skin:2,hair:0,hairColor:0,beard:0,eyes:0}});
  F.chooseType(st,st.player.recommendedType);
  const T=JSON.parse(read('career/data/tuning.json')), E=JSON.parse(read('career/data/events.json'));
  const mount=dom.document.createElement('main');
  store.set(adapter.storageKey,F.save(st));
  ctx.CareerUI.app.mount(mount,{core:ctx.CareerCore,adapter,tuning:T,events:E,flow:F,art:ctx.CareerUI.art,storage:{getItem:(k)=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:(k)=>store.delete(k)},v10:true});
  while(queue.length)queue.shift()();
  const cont=dom.find(mount,n=>n.attrs['data-act']==='continue');
  if(cont){cont.click();while(queue.length)queue.shift()();}
  const profile=dom.find(mount,n=>n.className==='profile-head');
  assert.ok(profile);
  assert.match(profile.textContent,/김지우 긴 이름 확인 #30/);
  assert.match(profile.textContent,/고교 1학년/);
  const row=profile.children.find(n=>n.className==='profile-rating');
  assert.equal(row.children.length,3);
  assert.equal(row.children[0].attrs['data-art'],'portrait');
  assert.equal(row.children[0].attrs.width,'96');
  assert.equal(row.children[0].attrs.height,'96');
  assert.equal(row.children[1].textContent,'종합 '+F.ovr(st));
  assert.match(row.children[2].textContent,/예상 정점 OVR [0-9]+/);
  const css=dom.find(initial.shadowRoot,n=>n.tag==='style').textContent;
  assert.match(css,/\.profile-rating>\.portrait\{[^}]*width:clamp\(72px,23vw,96px\);height:clamp\(72px,23vw,96px\);flex:none/);
});

test('사이클링 도전: 이전 2~3종을 표시하고 남은 실제 타석만 판정·기록한다', () => {
  for (const [pre, results, expected, missing] of [
    [['1B','2B'],['d3','hr'],'cycle_complete','3루타 · 홈런'],
    [['1B','2B'],['d2','hr'],'cycle_missed','3루타 · 홈런'],
    [['1B','2B','3B'],['hr'],'cycle_complete','홈런'],
    [['1B','2B','3B'],['k'],'cycle_missed','홈런'],
  ]) {
    const f=fakeHost(), received=[], firstChild={textContent:''};
    f.H.bar=title=>{ firstChild.textContent=title; return {parentNode:null,firstChild}; };
    const play=realPlay.create({ host:f.H, clubs:CLUBS, random:()=>.5 }), {document}=fakeDom();
    const base=evOf('cycle_challenge');
    const event={...base,moment:{...base.moment,cyclePre:pre}};
    play.mount(document.createElement('div'),{doc:document,
      state:{stage:'pro',player:{name:'사이클링 도전',teamId:'c01',role:'B',position:'SS',stats:{},look:{}}},
      event, live:{side:'B',type:'cycle',outs:0,bases:()=>[false,false,false]},
      tuning:{pitches:{list:[]}}, onDone:(...x)=>received.push(x)});
    const g=f.getG(), me=g.home.lineup[g.home.idx];
    assert.equal(g.inning,2+2*pre.length);
    assert.match(firstChild.textContent,new RegExp(pre.length+'/4타석 · 남은 안타: '+missing));
    assert.deepEqual(me.st,{},'상황으로 주어진 안타를 실제 선수 기록에 먼저 더하지 않는다');
    results.forEach((hit,i)=>{
      me.st.pa=i+1; me.st.ab=i+1;
      if(hit!=='k')me.st.h=(me.st.h||0)+1;
      if(hit!=='h')me.st[hit]=(me.st[hit]||0)+1;
      f.wraps.nextBatter();
      if(i<results.length-1){
        assert.equal(g.inning,8);
        assert.equal(g.home.lineup[g.home.idx],me);
        assert.match(firstChild.textContent,/3\/4타석/);
        assert.equal(f.log.later.length,0);
      }
    });
    assert.equal(f.log.later.length,1);
    f.log.later.shift()();
    assert.equal(received.length,1);
    assert.equal(received[0][0],expected);
    const b=received[0][1].bat;
    assert.equal(b.g,1); assert.equal(b.pa,results.length);
    assert.equal(b.h,results.filter(x=>x!=='k').length);
    if(expected==='cycle_complete')assert.match(received[0][1].batLabel,/단타 · 2루타 · 3루타 · 홈런/);
  }
});

test('사이클링 자동 결과도 남은 1~2타석만 기록하고 새로고침 후 같은 출발 상황을 유지한다', async () => {
  const {ctx}=load();ctx.CareerReal.open();
  const {flow,adapter}=ctx.CareerReal;
  let st=flow.newCareer({name:'안타 테스트',seed:70,quickMode:true,role:'B',position:'SS',number:7});
  flow.chooseType(st,st.player.recommendedType);
  for(let i=0;i<3;i++)flow.quickSeason(st);
  assert.equal(st.stage,'draft');
  flow.runDraft(st);flow.enterPro(st,7);st.quickMode=false;
  const counts=new Set();
  for(let seed=1;seed<=20;seed++){
    st.season.seed=seed;
    st.season.pending={id:'cycle_challenge',phase:'regular'};
    const so=flow.eventOf(st,'cycle_challenge'), pre=Array.from(so.moment.cyclePre);
    const reload=flow.load(flow.save(st)), again=flow.eventOf(reload,'cycle_challenge');
    assert.equal(new Set(pre).size,pre.length);
    assert.equal(so.moment.inning,2+2*pre.length);
    assert.deepEqual(Array.from(again.moment.cyclePre),pre);
    assert.equal(so.text,again.text);
    assert.match(so.text,new RegExp('남은 '+(4-pre.length)+'타석'));
    if(counts.has(pre.length))continue;
    counts.add(pre.length);
    let line;
    const outcome=await adapter.playMoment({rng:ctx.CareerCore.rng.createRng('cycle-auto-'+seed),player:st.player,playerTeam:st.player.teamId,event:again,phase:'regular',onLine:x=>line=x});
    assert.match(outcome,/^cycle_(complete|missed)$/);
    assert.equal(line.bat.pa,4-pre.length);
    assert.ok(line.bat.h<=line.bat.pa);
  }
  assert.deepEqual([...counts].sort(),[2,3]);
});
test('시즌 시상 연결: 실명판 선수키우기의 수비 통계를 기록하고 한·미·일 수상일지를 그린다', async () => {
  const { ctx, dom, queue, store, errors } = load();
  ctx.CareerReal.open();
  const {flow, adapter} = ctx.CareerReal;
  let st=flow.newCareer({name:'수상 테스트', seed:70, quickMode:true, role:'B', position:'SS', number:7});
  flow.chooseType(st,st.player.recommendedType);
  for(let i=0;i<3;i++) flow.quickSeason(st);
  assert.equal(st.stage,'draft');
  flow.runDraft(st); flow.enterPro(st,7);
  st.quickMode=false;
  // 정상 경기 시드에서 엔진이 포지션과 담당 타구를 추적해야 한다. 이전 저장에 필드가 없어도 다음 경기부터 쌓인다.
  for (let i=0; i<18 && !st.season.awardField?.SS?.n; i++) {
    const tick=flow.step(st, 10);
    if(tick.kind==='event') await flow.resolvePending(st);
  }
  assert.ok(st.season.awardField && st.season.awardField.SS && st.season.awardField.SS.inn > 0);
  assert.ok(st.season.awardField.SS.n > 0);
  const before=JSON.stringify(st.season.awardField);
  st=flow.load(flow.save(st));
  assert.equal(JSON.stringify(st.season.awardField),before);
  st.records = [
    {season:1,age:20,team:st.player.teamId, titles:['hr'], honors:['mvp:kbo','kbo_glove:kbo:SS']},
    {season:2,age:21,league:'us', team:flow.allTeams().find(t=>t.lg==='us' && t.league==='NL').id, honors:['mvp:NL','mlb_glove:NL:SS','ws:MLB','mvp:kbo']},
    {season:3,age:22,league:'jp', team:flow.allTeams().find(t=>t.lg==='jp' && t.league==='CL').id, honors:['mitsui:CL:SS','sawamura:NPB','js:NPB']}
  ];
  store.set(adapter.storageKey,flow.save(st));
  const restored=flow.load(store.get(adapter.storageKey));
  assert.equal(restored.records.length,3);
  assert.equal(restored.records[1].honors.includes('mvp:kbo'),false,'다른 리그 상 제거');
  const box=dom.document.createElement('div'), T=JSON.parse(read('career/data/tuning.json'));
  ctx.CareerUI.app.mount(box,{core:ctx.CareerCore, adapter, tuning:T, events:{events:[]},flow,storage:{getItem:(k)=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},v10:true});
  while(queue.length) queue.shift()();
  const rec=dom.find(box,n=>n.tag==='button' && n.attrs['data-act']==='records');
  assert.ok(rec);
  rec.fire('click'); while(queue.length) queue.shift()();
  const table=dom.find(box,n=>n.attrs['data-act']==='award-log');
  for(const rx of [/골든글러브 \(유격수\) · KBO/,/골든글러브 \(유격수\) · 내셔널리그/,/미쓰이 골든글러브 \(유격수\) · 센트럴리그/,/사와무라상 · NPB 통합/,/월드시리즈 MVP · MLB 통합/])
    assert.match(table.textContent,rx);
  assert.deepEqual(errors,[]);
});

function rankingCareer(F,seed,role) {
  const st=F.newCareer({name:'순위 검사',role,position:'SS',prole:'SP',seed,quickMode:true});
  F.chooseType(st,role==='TW'?{B:st.player.recommendedType,P:st.player.recommendedPtype}:st.player.recommendedType);
  for(let i=0;i<3&&st.stage==='hs';i++)F.quickSeason(st);
  F.runDraft(st);F.enterPro(st,7);st.quickMode=false;
  return st;
}

test('시즌 순위: 전체 정규시즌 결과를 빠짐없이 비교하고 구버전 저장도 동일하게 복원한다', async () => {
  const {ctx,errors}=load();ctx.CareerReal.open();
  const F=ctx.CareerReal.flow;
  let st=rankingCareer(F,71,'B');
  const noRank=()=>F.seasonRanks(st);
  assert.equal(noRank().games,0);
  for(let i=0;st.season.day<16&&i<80;i++){
    const r=F.step(st,5);
    if(r.kind==='event')await resolveAuto(F, st);
  }
  const board=noRank();
  assert.equal(board.games,st.season.results.length);
  assert.ok(board.games>st.season.teamGames);
  assert.equal(board.source,'score-replay');
  assert.equal(Object.values(board.teams).reduce((a,b)=>a+b,0),board.games*2);
  assert.ok(board.bat.some(r=>r.name&&r.team&&r.stats.pa>0));
  assert.ok(board.pit.some(r=>r.name&&r.team&&r.stats.outs>0));
  const score=JSON.stringify(st.season.results), save=F.save(st);
  st=F.load(save);
  assert.deepEqual(JSON.parse(JSON.stringify(noRank())),JSON.parse(JSON.stringify(board)));
  const old=JSON.parse(save);delete old.season.eng.ranks;
  st=F.load(JSON.stringify(old));
  const rebuilt=noRank();
  assert.equal(rebuilt.games,board.games);
  assert.deepEqual(JSON.parse(JSON.stringify(rebuilt.teams)),JSON.parse(JSON.stringify(board.teams)));
  assert.deepEqual(JSON.parse(JSON.stringify(rebuilt.bat.find(r=>r.id==='me')||null)),JSON.parse(JSON.stringify(board.bat.find(r=>r.id==='me')||null)));
  assert.equal(JSON.stringify(st.season.results),score);
  assert.deepEqual(errors,[]);
});

test('선수키우기 홈 새 메뉴: 진행 자산 통계, 장비 광고 상세, 팀·개인 순위, 리셋 확인', async()=>{
  const {ctx,dom,store,errors}=load();ctx.CareerReal.open();
  const {flow:F,adapter:A}=ctx.CareerReal,C=ctx.CareerCore;
  const st=await proCareer(F,72,'B');F.enterPro(st,7);
  const clean=F.save(st);store.set(A.storageKey,clean);
  const app=dom.document.createElement('div');
  ctx.CareerUI.app.mount(app,{core:C,adapter:A,tuning:JSON.parse(read('career/data/tuning.json')),events:{events:[]},flow:F,storage:{getItem:key=>store.get(key)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},v10:true});
  const el=id=>dom.find(app,n=>n.attrs['data-act']===id);
  assert.equal(el('perks-open').parent,el('play').parent);
  assert.match(el('perks-open').textContent,/원$/);
  assert.ok(el('career-season-snapshot'));
  assert.equal(el('season-extra-gear').attrs['aria-expanded'],'false');
  assert.match(el('season-extra-gear').textContent,/장비×/);
  el('season-extra-gear').fire('click');
  assert.equal(el('season-extra-gear').attrs['aria-expanded'],'true');
  assert.ok(el('season-gear-panel'));
  el('season-extra-ad').fire('click');
  assert.ok(el('season-ad-panel'));
  assert.equal(el('season-gear-panel'),null);
  el('career-tab-standings').fire('click');
  assert.ok(el('team-ranks'));
  assert.equal(el('career-tab-standings').attrs['aria-current'],'page');
  el('career-tab-leaders').fire('click');
  assert.match(app.textContent,/아직 집계한 정규시즌 경기가 없어요/);
  el('career-tab-home').fire('click');
  el('reset').fire('click');
  assert.ok(el('reset-yes'));
  el('reset-no').fire('click');
  assert.ok(el('career-season-snapshot'));
  assert.equal(store.get(A.storageKey),clean);
  assert.deepEqual(errors,[]);
});

test('미국 시즌 순위: MLB 162경기와 40시즌 이력을 함께 보관해도 세이브 한도를 넘지 않는다', async()=>{
  const {ctx}=load();ctx.CareerReal.open();
  const F=ctx.CareerReal.flow, tuning=JSON.parse(read('career/data/tuning.json'));
  let st=rankingCareer(F,74,'TW');
  st.offer={kind:'abroad',league:'us',options:[{id:'a1',lg:'us',team:'u05',years:5,perYear:50000,total:250000,optOut:false}]};
  F.negotiate(st,'a1');
  assert.equal(st.season.abroad,'us');
  for(let i=0;st.season.phase==='regular'&&i<400;i++){
    const r=F.step(st,10);
    if(r.kind==='event')await resolveAuto(F, st);
  }
  assert.ok(st.season.phase!=='regular');
  const board=F.seasonRanks(st);
  assert.equal(board.games,st.season.results.length);
  assert.equal(board.games,2430);
  assert.equal(Object.keys(board.teams).length,30);
  const snapshot=JSON.parse(JSON.stringify(board)), before=F.save(st);
  assert.ok(Buffer.byteLength(before)<tuning.save.maxBytes);
  const data=JSON.parse(before), l=Object.values(data.season.eng.parts)[0], rec=ctx.CareerCore.records.seasonRow(1,st.player,F.ovr(st),{...l,parts:[l],post:data.season.eng.post});
  const originalSeason=data.seasonNo;
  data.seasonNo=data.season.no=tuning.records.maxSeasons+1;
  (data.player.history||[]).forEach(h=>{if(h.season===originalSeason)h.season=data.seasonNo;});
  data.records=Array.from({length:tuning.records.maxSeasons},(_,i)=>({...rec,season:i+1,league:'us',team:'u05'}));
  const bounded=ctx.CareerCore.save.serialize(data,tuning);
  const restored=F.load(bounded);
  assert.ok(restored);
  assert.deepEqual(JSON.parse(JSON.stringify(F.seasonRanks(restored))),snapshot);
  console.log('MLB 전체 경기 + 40시즌 이력 저장:',Buffer.byteLength(bounded)+' bytes / '+tuning.save.maxBytes);
});

test('개인 순위: 비율은 규정타석·이닝 미달도 기록을 보여 주되 순위 없이 뒤에 둔다', () => {
  const {ctx,dom,store}=load();ctx.CareerReal.open();
  const F=ctx.CareerReal.flow,A=ctx.CareerReal.adapter,C=ctx.CareerCore;
  const st=rankingCareer(F,56,'B'), team=F.myTeam(st), rival=A.teams().find(t=>t.id!==team).id;
  let full=false,replay=false,big=false;
  const saved=F.save(st);store.set(A.storageKey,saved);
  const bat=(id,name,pa,ab,h,hr)=>({id,name,team,stats:{g:2,pa,ab,h,hr,bb:0,hbp:0,sf:0,so:ab?5:0,war:ab?1.29:0,wrcPlus:ab?114:null}});
  const pit=(id,name,outs)=>({id,name,team,stats:{g:2,outs,er:0,so:8,bb:0,h:4,w:id==='outpass'?2:undefined,l:0,hld:0,sv:0,war:1.2,eraPlus:999}});
  const module=Object.assign({},F,{standings:()=>[{team,g:15,w:8,l:7,d:0,rank:1},{team:rival,g:15,w:7,l:8,d:0,rank:2}],seasonRanks:()=>({
    games:full?15:2,source:replay?'score-replay':null,reconstructed:replay?12:0,teams:{[team]:full?15:2,[rival]:full?15:2},bat:[bat('short','미달 타자',45,42,20,7),bat('pass','규정 타자',46,40,13,2),bat('walk','타수 없는 타자',46,0,0,0),bat('me',null,6,5,2,0)].concat(big?Array.from({length:45},(_,i)=>bat('bench'+i,'후보 '+String(i).padStart(2,'0'),31,28,9,3)):[]),
    pit:[pit('outshort','미달 투수',44),pit('outpass','규정 투수',45)]
  })});
  const app=dom.document.createElement('div');
  ctx.CareerUI.app.mount(app,{core:C,adapter:A,tuning:JSON.parse(read('career/data/tuning.json')),events:{events:[]},flow:module,storage:{getItem:key=>store.get(key)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},v10:true});
  const one=id=>dom.find(app,n=>n.attrs['data-act']===id);
  const click=id=>{const b=one(id);assert.ok(b,id);b.fire('click');};
  click('career-tab-leaders');
  const table=()=>one('player-ranks'), body=()=>table().children.find(n=>n.tag==='tbody');
  const row=id=>body().children.find(n=>n.attrs['data-player']===id);
  // 줄 순서와 순위 칸: '순위:id'
  const ranks=()=>body().children.map(n=>n.children[0].textContent+':'+n.attrs['data-player']).join(' ');
  const stat=(id,k)=>row(id).children.find(n=>n.attrs['data-stat']===k);
  assert.match(table().className,/^pt srt/);
  assert.match(table().children[0].textContent,/순위타자타율 ▼경기타석.*타수.*안타.*홈런.*출루율/,'처음에는 타율 내림차순, 타율은 이름 바로 옆');
  assert.equal(ranks(),'1:pass –:short –:me –:walk','미달 선수는 타율이 높아도 순위 없이 뒤에');
  assert.equal(stat('short','avg').textContent,'0.476');
  click('career-leaders-metric-pa');
  assert.equal(one('career-leaders-metric-hr').parent.tag,'th','정렬은 항목 버튼 줄이 아닌 표 머리글에서');
  assert.equal(one('career-leaders-metric-slg'),null,'2·3루타 자료 없으므로 장타율을 추정하지 않는다');
  assert.match(app.textContent,/46타석/);
  assert.match(app.textContent,/부분 집계: 2\/15경기/);
  assert.equal(stat('short','avg').textContent,'0.476','누적 정렬에서도 미달 선수의 비율을 보여 준다');
  assert.match(stat('short','avg').attrs['aria-label'],/규정타석 미달/);
  assert.equal(row('short').children[0].textContent,'3','누적 항목은 미달 선수도 순위에 든다');
  assert.equal(stat('pass','avg').textContent,'0.325');
  assert.equal(stat('pass','babip').textContent,'0.333');
  assert.equal(stat('pass','wrcPlus').textContent,'114');
  assert.equal(stat('pass','war').textContent,'1.29');
  assert.equal(stat('short','babip').textContent,'0.433');
  assert.equal(stat('short','wrcPlus').textContent,'114');
  assert.equal(stat('walk','avg').textContent,'–');
  assert.match(row('me').className,/\bme\b/);
  click('career-leaders-metric-wrcPlus');
  assert.match(ranks(),/^1:pass –:/);
  click('career-leaders-metric-avg');
  assert.equal(ranks(),'1:pass –:short –:me –:walk');
  click('career-leaders-metric-avg');
  assert.equal(ranks(),'1:pass –:me –:short –:walk','오름차순에서도 미달 선수는 뒤에');
  click('career-leaders-metric-hr');
  assert.equal(body().children[0].attrs['data-player'],'short');
  click('career-leaders-metric-hr');
  assert.equal(body().children[0].attrs['data-player'],'me','같은 항목을 다시 누르면 순서 전환');
  click('career-leaders-reset');
  big=true;
  click('career-leaders-metric-hr');
  assert.equal(body().children.length,40);
  click('career-leaders-next');
  assert.equal(body().children.length,9);
  click('career-leaders-prev');
  click('career-leaders-mine');
  assert.match(row('me').className,/\bme\b/);
  click('career-leaders-side-P');
  assert.match(table().children[0].textContent,/순위투수ERA ▲경기.*이닝.*삼진.*WHIP/,'처음에는 ERA 오름차순, ERA는 이름 바로 옆');
  assert.equal(ranks(),'1:outpass –:outshort');
  click('career-leaders-metric-ip');
  for(const k of ['w','l','hld','sv','war','eraPlus'])assert.ok(one('career-leaders-metric-'+k),k);
  assert.equal(stat('outshort','w').textContent,'–','미집계와 0을 구분한다');
  assert.equal(stat('outpass','w').textContent,'2');
  assert.equal(stat('outpass','l').textContent,'0');
  assert.equal(stat('outpass','eraPlus').textContent,'999');
  assert.equal(stat('outshort','eraPlus').textContent,'999');
  assert.equal(stat('outshort','war').textContent,'1.20');
  assert.match(app.textContent,/15이닝/);
  assert.equal(stat('outshort','era').textContent,'0.00');
  click('career-leaders-reset');
  assert.equal(ranks(),'1:outpass –:outshort');
  full=true;
  click('career-leaders-metric-so');
  assert.match(one('player-ranks').textContent,/미달 투수/);
  assert.match(app.textContent,/정규시즌 15경기 · 전 구단 집계/);
  assert.doesNotMatch(app.textContent,/부분 집계/);
  replay=true;
  click('career-leaders-metric-era');
  assert.match(app.textContent,/선수별 기록이 없던 12경기는 팀 경기 결과를 바탕으로 재현/);
  assert.doesNotMatch(app.textContent,/이벤트 기록 제외/);
  assert.equal(C.records.rankMinimum(5,'B','kbo'),15);
  assert.equal(C.records.rankMinimum(5,'B','us'),16);
  assert.equal(C.records.rankMinimum(5,'B','jp'),16);
  assert.equal(C.records.rankMinimum(144,'B','kbo'),446);
  assert.equal(C.records.rankMinimum(143,'B','jp'),443);
  assert.equal(C.records.rankMinimum(162,'B','us'),502);
  assert.equal(C.records.rankMinimum(162,'P','us'),486);
  assert.equal(C.records.rankMinimum(0,'P','us'),null);
});

test('직접 플레이: 중복 마운트는 같은 경기와 콜백을 유지하고 종료는 한 번만',()=>{
 const f=fakeHost();const {document}=fakeDom();let completed=0,stale=0,barCount=0;
 let startGame=f.H.startGame;let starts=0;f.H.startGame=(...args)=>{starts++;return startGame(...args);};
 let captured;f.H.bar=(title,cb)=>{barCount++;captured=cb;return {parentNode:null};};
 const play=realPlay.create({host:f.H,clubs:CLUBS,parkIds:{c01:'jamsil'},lookRow:realArt.lookRow,random:()=>0.5});
 const opts={doc:document,state:{stage:'pro',player:{name:'재접속',teamId:'c01',stats:{},look:{}}},event:evOf('relief_bases_loaded'),live:{side:'P',outs:0,bases:()=>[true,true,true]},tuning:{},onDone:()=>completed++};
 play.mount(document.createElement('div'),opts);
 let g=f.getG(),oldClick=captured;
 for(let i=0;i<4;i++)play.mount(document.createElement('div'),Object.assign({},opts,{onDone:()=>stale++}));
 assert.equal(starts,1);assert.equal(barCount,1);assert.equal(f.getG(),g);
 oldClick();oldClick();assert.equal(completed,1);assert.equal(stale,0);assert.equal(play.active(),false);
 play.mount(document.createElement('div'),opts);
 oldClick();assert.equal(play.active(),true);captured();assert.equal(completed,2);
});

'use strict';
// 선수 키우기 2단계 검사(기술 카탈로그·가명 리그·alias 어댑터·배포판 빌드): node --test tools/career-alias.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const C = (p) => path.join(ROOT, 'career', p);
const { createRng } = require(C('core/rng.js'));
const league = require(C('core/league.js'));
const skillsCore = require(C('core/skills.js'));
const tuning = require(C('data/tuning.json'));
const eventTable = require(C('data/events.json'));
const skillDoc = require(C('data/skills.json'));
const aliasLeague = require(C('data/alias-league.json'));
const aliasAdapter = require(C('adapters/alias.js'));

const STAT_KEYS = { P: ['control', 'stuff', 'velo'], B: ['contact', 'power', 'speed'] };
const makeAdapter = (extra) => aliasAdapter.create(Object.assign({ league: aliasLeague, skills: skillDoc, tuning, core: { league } }, extra));

function py(args) {
  const r = spawnSync('python3', args, { cwd: ROOT, encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

test('skills.json: 실명판 고유 기술 수만큼, 기술 이름 없이 툴팁·적합 조건만', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const owner = Object.keys(Object.fromEntries([...html.match(/const OWNER_SKILLS=\{([^}]*)\}/)[1].matchAll(/'([^']+)':'([^']+)'/g)].map((m) => [m[1], m[2]])));
  const uniq = owner.concat([...html.match(/const UNIQUE_T=\[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
  const list = skillDoc.skills;
  assert.equal(list.length, uniq.length);
  const raw = fs.readFileSync(path.join(ROOT, 'career/data/skills.json'), 'utf8');
  for (const r of uniq) assert.ok(!raw.includes(r) || ['파이널보스'].includes(r), 'skills.json에 고유 기술 실명 ' + r);
  const ids = new Set(), tips = new Set();
  for (const s of list) {
    assert.deepEqual(Object.keys(s).sort(), ['effect', 'fit', 'id', 'tooltip', 'unique'], s.id + ' 키(이름 없음)');
    assert.match(s.id, /^sk\d{2}$/);
    assert.ok(!ids.has(s.id)); ids.add(s.id);
    assert.equal(s.unique, true);
    assert.ok(typeof s.tooltip === 'string' && s.tooltip.length > 5);
    assert.ok(!tips.has(s.tooltip), s.id + ' 툴팁 중복'); tips.add(s.tooltip);
    const f = s.fit;
    if (f.role) assert.ok(['P', 'B'].includes(f.role));
    if (f.types) {
      assert.ok(f.role, s.id + ' 유형은 역할과 함께');
      const ok = tuning.types[f.role].map((t) => t.id);
      f.types.forEach((t) => assert.ok(ok.includes(t), s.id + ' 유형 ' + t));
    }
    if (f.min) Object.keys(f.min).forEach((k) => assert.ok(STAT_KEYS[f.role].includes(k), s.id + ' 최소 능력치 키 ' + k));
    Object.keys(s.effect.mods).forEach((k) => assert.ok(STAT_KEYS.P.concat(STAT_KEYS.B).includes(k)));
  }
  // core 랜덤 획득과 맞물리는지: 모든 역할·유형에서 잘 성장하면 1개를 얻고, 그 뒤로는 더 얻지 않는다
  for (const role of ['P', 'B']) {
    for (const t of tuning.types[role]) {
      const stats = role === 'P' ? { control: 55, stuff: 55, velo: 140 } : { contact: 55, power: 55, speed: 55 };
      const pl = { role, type: t.id, stats, skills: [] };
      const r = skillsCore.grantRandom(createRng('sk-' + role + t.id), list, pl, tuning, { ovr: 80 });
      assert.ok(r.granted && ids.has(r.granted), role + '/' + t.id + ' 획득');
      const fr = list.find((s) => s.id === r.granted).fit.role;
      assert.ok(!fr || fr === role, '역할 맞는 기술');
      assert.equal(skillsCore.grantRandom(createRng('x'), list, r.player, tuning, { ovr: 99, award: true }).granted, null, '고유 기술은 1개만');
    }
  }
});

test('가명 리그: 10구단, 원래 데이터 흔적 없음, 재생성 결과 동일, 능력치 ±3', () => {
  assert.equal(aliasLeague.schema, 'sig-alias-league');
  assert.equal(aliasLeague.clubs.length, 10);
  const names = aliasLeague.players.map((p) => p.name);
  assert.equal(new Set(names).size, names.length);
  const text = JSON.stringify(aliasLeague);
  for (const bad of ['dbId', 'dbTraits', '"team"', '"avg"', '"hr"', '"era"', '"games"', '"note"', "'2"]) assert.ok(!text.includes(bad), '흔적 ' + bad);
  for (const p of aliasLeague.players) {
    assert.match(p.name, /^[가-힣]{2,6}$/);
    if (p.isP) {
      for (const k of ['stuff', 'control']) assert.ok(p[k] >= 20 && p[k] <= 99);
      assert.ok(p.velo >= 120 && p.velo <= 165);
    } else {
      for (const k of ['contact', 'power']) assert.ok(p[k] >= 20 && p[k] <= 99);
    }
  }
  for (const c of aliasLeague.clubs) {
    assert.ok(c.park && c.park.name.endsWith('볼파크'));
    const d = c.park.dims;
    assert.ok(d.lf > 85 && d.lf < 110 && d.cf > 110 && d.cf < 135, c.id + ' 구장 크기');
  }
  const check = py(['tools/make_alias_db.py', '--check']);
  assert.equal(check.code, 0, check.out);
  const self = py(['tools/make_alias_db.py', '--selftest']);
  assert.equal(self.code, 0, self.out);
});

test('alias 어댑터: 인터페이스, 전력 평균, 같은 시드 같은 결과', async () => {
  const a = makeAdapter();
  for (const k of ['teams', 'roster', 'strength', 'simGame', 'playMoment', 'skillLabel']) assert.equal(typeof a[k], 'function');
  assert.equal(a.storageKey, 'sig-alias:career');
  const teams = a.teams();
  assert.equal(teams.length, 10);
  assert.ok(teams.every((t) => t.name && t.short && /^#[0-9a-f]{6}$/i.test(t.color)));
  assert.equal(teams.reduce((s, t) => s + a.roster(t.id).length, 0), aliasLeague.players.length);
  a.roster(teams[0].id)[0].name = '바뀜';
  assert.notEqual(a.roster(teams[0].id)[0].name, '바뀜', 'roster는 복사본');
  const st = teams.map((t) => a.strength(t.id));
  const avg = (k) => st.reduce((s, x) => s + x[k], 0) / st.length;
  assert.ok(Math.abs(avg('bat') - tuning.sim.pivot) < 1e-9 && Math.abs(avg('pit') - tuning.sim.pivot) < 1e-9);
  assert.ok(st.every((x) => x.bat > 50 && x.bat < 75 && x.pit > 50 && x.pit < 75));
  assert.throws(() => a.strength('c99'));
  assert.equal(a.skillLabel('sk01', '김하늘'), '김하늘 고유 기술');
  assert.equal(a.skillLabel('sk02'), '선수 고유 기술');
  assert.equal(a.skillLabel('nope', '김하늘'), '');
  assert.equal(makeAdapter({ core: { league, skills: skillsCore } }).skillLabel('sk01', ' 김하늘 '), skillsCore.displayName(' 김하늘 '));

  // 키우기 선수가 뛰면 전력이 능력치 방향으로 움직인다
  const star = { role: 'B', stats: { contact: 95, power: 95, speed: 90 }, skills: [] };
  const t0 = teams[0].id;
  assert.ok(a.strength(t0, { player: star, playerTeam: t0, playing: true }).bat > a.strength(t0).bat);
  assert.equal(a.strength(t0, { player: star, playerTeam: t0, playing: false }).bat, a.strength(t0).bat);

  // 한 시즌 빠른 시뮬: 같은 시드 → 같은 순위표
  function season(seed) {
    const rng = createRng(seed), ids = teams.map((t) => t.id), res = [];
    for (const day of league.makeSchedule(rng, ids, tuning.league.games)) {
      for (const g of day) res.push(Object.assign({ home: g.home, away: g.away }, a.simGame(g.home, g.away, { rng })));
    }
    return league.standings(ids, res);
  }
  const s1 = season('alias-1');
  assert.deepEqual(s1, season('alias-1'));
  assert.notDeepEqual(s1, season('alias-2'));
  assert.equal(s1.reduce((s, r) => s + r.g, 0), tuning.league.games * 10);

  // 플레이 이벤트(엔진 연결 전 확률 모델): 결과 키는 이벤트 outcomes 안, 능력치가 높으면 좋은 결과가 늘어난다
  const evAt = eventTable.events.find((e) => e.id === 'pinch_hit_9th');
  const evSv = eventTable.events.find((e) => e.id === 'closing_save');
  async function count(ev, player, n) {
    const rng = createRng('m-' + ev.id), c = {};
    for (let i = 0; i < n; i++) {
      const k = await a.playMoment({ rng, player, event: ev, moment: ev.moment });
      assert.ok(Object.prototype.hasOwnProperty.call(ev.outcomes, k));
      c[k] = (c[k] || 0) + 1;
    }
    return c;
  }
  const strong = await count(evAt, { role: 'B', stats: { contact: 90, power: 90, speed: 60 }, skills: [] }, 4000);
  const weak = await count(evAt, { role: 'B', stats: { contact: 30, power: 30, speed: 60 }, skills: [] }, 4000);
  assert.ok(strong.hr > weak.hr * 2 && strong.out < weak.out);
  const sv1 = await count(evSv, { role: 'P', stats: { control: 80, stuff: 85, velo: 150 }, skills: [] }, 2000);
  const sv2 = await count(evSv, { role: 'P', stats: { control: 35, stuff: 35, velo: 140 }, skills: [] }, 2000);
  assert.ok(sv1.save > sv2.save);

  // 기술 보정이 시뮬용 능력치에 더해진다
  const withSk = a.effectiveStats({ role: 'B', stats: { contact: 50, power: 50, speed: 50 }, skills: ['sk04'] });
  assert.equal(withSk.power, 50 + skillDoc.skills[3].effect.mods.power);

  // 엔진을 넘기면 그쪽을 쓴다(3단계 연결 지점)
  const e = makeAdapter({ engine: { simGame: () => ({ hs: 9, as: 1 }), playMoment: () => 'hr' } });
  assert.deepEqual(e.simGame(t0, teams[1].id, { rng: createRng(1) }), { hs: 9, as: 1 });
  assert.equal(await e.playMoment({}), 'hr');
});

test('alias 어댑터: 잘못된 리그 데이터 거부', () => {
  const bad = (mut) => { const d = JSON.parse(JSON.stringify(aliasLeague)); mut(d); return () => makeAdapter({ league: d }); };
  assert.throws(bad((d) => { d.schema = 'x'; }));
  assert.throws(bad((d) => { d.clubs.pop(); }));
  assert.throws(bad((d) => { d.clubs[0].id = '__proto__'; }));
  assert.throws(bad((d) => { d.clubs[1].id = d.clubs[0].id; }));
  assert.throws(bad((d) => { d.clubs[0].color = 'red;x'; }));
  assert.throws(bad((d) => { d.players[0].club = 'constructor'; }));
  assert.throws(bad((d) => { d.players = d.players.filter((p) => p.club !== 'c01'); }));
  assert.throws(() => aliasAdapter.create({ league: aliasLeague, skills: skillDoc, tuning, core: {} }));
});

test('배포판 빌드: 결과 동일, 실명 라벨 키 없음, 캐시·저장소·범위 분리, 첫 화면 실행', () => {
  const r = py(['tools/build_alias_release.py', '--check']);
  assert.equal(r.code, 0, r.out);
  const dir = path.join(ROOT, 'alias');
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.webmanifest'), 'utf8'));
  assert.ok(!html.includes('"real":'));
  assert.match(sw, /const CACHE='sig-alias-v1\.1'/);
  assert.ok(!/dny-/.test(sw) && !/dny-/.test(html), '실명판 캐시 이름 없음');
  assert.match(sw, /k\.startsWith\(PREFIX\)/, '배포판 캐시만 지운다');
  assert.equal(manifest.scope, './');
  assert.match(html, /register\('sw\.js', \{ scope: '\.\/' \}\)/);
  assert.match(html, /Content-Security-Policy/);
  assert.ok(!/\.\.\//.test(html), '상위 폴더(실명판) 파일을 불러오지 않는다');

  // 첫 화면 스크립트를 간이 DOM으로 실행해 오류가 없는지 확인(헤드리스 브라우저 대신)
  const blobs = Object.fromEntries([...html.matchAll(/<script type="application\/json" id="([^"]+)">([\s\S]*?)<\/script>/g)].map((m) => [m[1], m[2]]));
  const codes = [...html.matchAll(/<script>\n?([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const made = [];
  function node(tag) {
    return { tag, children: [], style: {}, attrs: {}, textContent: '', className: '',
      appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this.attrs[k] = v; } };
  }
  const app = node('main');
  const document = {
    getElementById: (id) => (id === 'app' ? app : (Object.prototype.hasOwnProperty.call(blobs, id) ? { textContent: blobs[id] } : null)),
    createElement: (t) => { const n = node(t); made.push(n); return n; }
  };
  const ctx = { document, navigator: {}, location: { protocol: 'file:' }, console };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const code of codes) vm.runInContext(code, ctx);
  assert.equal(app.attrs['data-ready'], 'ok');
  const ul = app.children.find((c) => c.tag === 'ul');
  assert.equal(ul.children.length, 10);
  assert.equal(ctx.SigAlias.version, '1.1');
  assert.equal(ctx.SigAlias.adapter.skillCatalog().length, skillDoc.skills.length);
  assert.ok(ctx.SigAlias.adapter.skillCatalog().every((s) => !('label' in s)));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { ballAt, flightTime, keeperAt, resolve } from '../core/physics.mjs';
import { createMatch, peekCpuKick, saveTurn, shootTurn, turnOf, winnerOf } from '../core/match.mjs';
import { REACT, keeperPose } from '../core/pose.mjs';
import { makeRng } from '../core/rng.mjs';
import { applyResult, cleanSave, emptySave, parseSave } from '../core/save.mjs';
import { cssClash, freezes, syntax } from '../tools/guard.mjs';
import { BOTS, loadData, playMatch } from '../tools/sim.mjs';

const data = loadData(), B = data.balance, limits = { opponents: data.opponents.length, maxRounds: B.rules.maxRounds };
const L = (s) => [...s].map((c) => (c === 'o' ? 'goal' : 'miss'));

test('같은 시드는 같은 경기, 다른 시드는 다른 경기', () => {
  assert.deepEqual(playMatch(42, 1, BOTS.normal, data), playMatch(42, 1, BOTS.normal, data));
  assert.notDeepEqual(playMatch(42, 1, BOTS.normal, data).state, playMatch(43, 1, BOTS.normal, data).state);
});
test('상태를 저장했다가 이어도 결과가 같다', () => {
  const input = { x: 2, y: 1, gauge: 0.7 }, s = shootTurn(createMatch({ seed: 9, opp: 0 }), input, data).state;
  const copy = cleanSave(JSON.parse(JSON.stringify({ match: s })), limits).match;
  assert.deepEqual(saveTurn(copy, null, data), saveTurn(s, null, data));
});
test('입력 상태를 바꾸지 않는다', () => {
  const s = createMatch({ seed: 1, opp: 0 }), before = JSON.stringify(s);
  shootTurn(s, { x: 0, y: 1, gauge: 0.7 }, data); assert.equal(JSON.stringify(s), before);
});
test('미리 본 공과 판정한 공이 같다', () => {
  const s = shootTurn(createMatch({ seed: 5, opp: 2 }), { x: 1, y: 1, gauge: 0.7 }, data).state;
  assert.equal(turnOf(s), 'cpu'); assert.deepEqual(peekCpuKick(s, data), saveTurn(s, null, data).kick);
});
test('공은 겨눈 곳에 도착하고 바닥을 뚫지 않는다', () => {
  for (const speed of [14, 22, 31]) for (const y of [0.11, 1, 2.4]) {
    const k = { x: -2, y, speed }, T = flightTime(k, B), e = ballAt(k, T, B);
    assert(Math.abs(e.x + 2) < 1e-9 && Math.abs(e.y - y) < 1e-9 && Math.abs(e.z - 11) < 1e-9);
    for (let i = 0; i <= 50; i++) assert(ballAt(k, (T * i) / 50, B).y >= B.ball.radius);
  }
});
test('판정: 골, 골대, 빗나감, 선방', () => {
  const k = (x, y) => ({ x, y, speed: 22 });
  assert.equal(resolve(k(3, 1), null, B), 'goal');
  assert.equal(resolve(k(B.goal.halfWidth, 1), null, B), 'post');
  assert.equal(resolve(k(0, B.goal.height), { x: 3, y: 1, t: 0 }, B), 'post');
  assert.equal(resolve(k(4, 1), null, B), 'miss');
  assert.equal(resolve(k(2, 1), { x: 2, y: 1, t: 0 }, B), 'save');
});
test('골키퍼는 늦게 뛰면 덜 간다', () => {
  assert.deepEqual(keeperAt({ x: 3, y: 1, t: 0.4 }, 0.3, B), { x: 0, y: B.keeper.homeY });
  assert(keeperAt({ x: 3, y: 1, t: 0.1 }, 0.4, B).x > keeperAt({ x: 3, y: 1, t: 0.3 }, 0.4, B).x);
});
test('동작: 뛰는 동안 관절이 건너뛰지 않고 손이 도중에 멈추지 않는다', () => {
  const dt = 1 / 240, joints = (p) => [p.hip, p.neck, p.head, ...p.feet, ...p.hands];
  for (const x of [-3, -0.6, 0.6, 3]) for (const y of [0.3, 1, 2.2]) {
    const dive = { x, y, t: 0.1 }, end = dive.t + Math.hypot(x, y - B.keeper.homeY) / B.keeper.speed;
    const pose = (t) => keeperPose(keeperAt(dive, t, B), t - dive.t);
    for (let t = 0; t < end + 0.2; t += dt) {
      const a = joints(pose(t)), b = joints(pose(t + dt));
      const v = a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y) / dt);
      assert(Math.max(...v) < 30, `(${x}, ${y}) ${t.toFixed(3)}초: 관절 속도 ${Math.max(...v).toFixed(0)}m/s`);
      if (t > dive.t + REACT && t < end - dt) assert(Math.min(v[5], v[6]) > 2, `(${x}, ${y}) ${t.toFixed(3)}초: 손이 멈춤`);
    }
  }
});
test('승부 판정: 조기 종료, 서든데스, 최대 라운드', () => {
  const w = (me, cpu) => winnerOf({ me: L(me), cpu: L(cpu) }, B.rules);
  assert.equal(w('ooo', 'xxx'), 'me'); assert.equal(w('ooo', 'xx'), null); assert.equal(w('xxx', 'ooo'), 'cpu');
  assert.equal(w('ooxxx', 'ooxxx'), null); assert.equal(w('ooxxxo', 'ooxxx'), null); assert.equal(w('ooxxxo', 'ooxxxx'), 'me');
  assert.equal(w('x'.repeat(15), 'x'.repeat(15)), 'draw');
});
test('무작위 500경기: 단계마다 규칙이 깨지지 않고 기록 합이 맞는다', () => {
  // 드문 상황은 손으로 떠올리기 어렵다. 아무렇게나 입력하고 항상 참이어야 하는 것만 본다. 인원·재화·기록을 더하면 여기에 조건을 더한다.
  let save = emptySave(); const N = 500;
  for (let seed = 1; seed <= N; seed++) {
    const r = makeRng(seed * 7919); let s = createMatch({ seed, opp: seed % data.opponents.length }), w = null, n = 0;
    while (!(w = winnerOf(s, B.rules))) {
      const mine = turnOf(s) === 'me', point = { x: r.range(-4, 4), y: r.range(0.15, 2.8) }, before = s;
      s = mine ? shootTurn(s, { ...point, gauge: r.range(0, 1) }, data).state : saveTurn(s, r.chance(0.2) ? null : { ...point, t: r.range(0, 1) }, data).state;
      assert.equal(s.me.length + s.cpu.length, ++n, `시드 ${seed}: 한 차례에 기록 하나`); assert(s.me.length - s.cpu.length === 0 || s.me.length - s.cpu.length === 1, `시드 ${seed}: 번갈아 찬다`);
      assert.deepEqual([before.me, before.cpu], [s.me.slice(0, before.me.length), s.cpu.slice(0, before.cpu.length)], `시드 ${seed}: 지난 기록`); assert(n <= B.rules.maxRounds * 2, `시드 ${seed}: 끝나지 않는다`);
      assert.deepEqual(cleanSave(JSON.parse(JSON.stringify({ match: s })), limits).match, s, `시드 ${seed}: 저장했다 읽어도 같다`);
    }
    const d = s.me.filter((o) => o === 'goal').length - s.cpu.filter((o) => o === 'goal').length; assert.equal(w, d > 0 ? 'me' : d < 0 ? 'cpu' : 'draw', `시드 ${seed}: 승자와 점수`);
    save = applyResult({ ...save, match: s }, w, limits); assert.equal(save.wins + save.losses + save.draws, seed); assert(save.streak <= save.best && save.best <= save.wins);
  }
});
test('저장값 검증: 조작된 값은 버리고 터지지 않는다', () => {
  const junk = [null, '', '[]', '{', '1', '{"wins":1e99,"match":{}}', '{"__proto__":{"wins":9}}', 'x'.repeat(30000),
    '{"match":{"seed":1,"rng":1,"opp":99,"me":[],"cpu":[]}}', '{"match":{"seed":1,"rng":1,"opp":0,"me":[],"cpu":["goal"]}}'];
  for (const j of junk) assert.deepEqual(parseSave(j, limits), emptySave(), String(j).slice(0, 40));
  assert.equal({}.wins, undefined);
  assert.equal(parseSave('{"wins":3,"settings":{"sound":false}}', limits).settings.sound, false);
});
test('저장값 검증: 어느 항목의 종류가 달라도 읽히고 종류가 유지된다', () => {
  const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
  const base = { ...emptySave(), match: createMatch({ seed: 1, opp: 0 }) };
  const paths = [...Object.keys(base).map((k) => [k]), ...['settings', 'match'].flatMap((k) => Object.keys(base[k]).map((j) => [k, j]))];
  for (const path of paths) for (const bad of [null, {}, [], [null], 'x', '<b>', -1, 1e99, true]) {
    const raw = structuredClone(base), last = path.at(-1);
    (path.length > 1 ? raw[path[0]] : raw)[last] = bad;
    const out = parseSave(JSON.stringify(raw), limits), where = `${path.join('.')} = ${JSON.stringify(bad)}`;
    for (const [k, v] of Object.entries(emptySave())) if (k !== 'match') assert.equal(kind(out[k]), kind(v), where);
    for (const k of ['sound', 'calm']) assert.equal(typeof out.settings[k], 'boolean', where);
    if (out.match) assert(Array.isArray(out.match.me) && Array.isArray(out.match.cpu), where);
  }
});
test('같은 경기의 결과를 두 번 저장해도 전적은 한 번만 는다', () => {
  const once = applyResult({ ...emptySave(), match: { opp: 0 } }, 'me', limits);
  assert.deepEqual(applyResult(once, 'me', limits), once); assert.equal(once.wins, 1);
});
test('해금은 마지막 상대에서 멈추고 진 경기는 연승을 끊는다', () => {
  let s = emptySave();
  for (let i = 0; i < 9; i++) s = applyResult({ ...s, match: { opp: s.unlocked } }, 'me', limits);
  assert.deepEqual([s.unlocked, s.streak, s.best], [4, 9, 9]);
  s = applyResult({ ...s, match: { opp: 0 } }, 'cpu', limits); assert.deepEqual([s.streak, s.best, s.losses], [0, 9, 1]);
});
test('구조 검사: CSS 파일끼리 같은 이름을 따로 정의하면 잡는다', () => {
  assert.equal(cssClash([['a.css', '.card{color:red}'], ['b.css', '.card{color:blue}']]).length, 1);
  assert.deepEqual(cssClash([['a.css', '.card{color:red}'], ['b.css', '.page .card{color:blue}@media (max-width:400px){.card{margin:0}}']]), []);
});
test('구조 검사: 문법이 틀린 파일과 막 시작한 움직임을 멈추는 코드를 잡는다', () => {
  assert.equal(syntax("import a from './a.mjs';\nexport const b = a;"), ''); assert.match(syntax('const a = (;'), /SyntaxError/);
  assert(freezes('el.getAnimations().forEach((a) => a.pause());')); assert(!freezes('el.getAnimations().filter((a) => !a.pending).forEach((a) => a.pause());')); assert(!freezes('// getAnimations().pause()\nsound.pause();'));
});

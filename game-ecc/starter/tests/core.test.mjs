import test from 'node:test';
import assert from 'node:assert/strict';
import { ballAt, flightTime, keeperAt, resolve } from '../core/physics.mjs';
import { createMatch, peekCpuKick, saveTurn, shootTurn, turnOf, winnerOf } from '../core/match.mjs';
import { applyResult, cleanSave, emptySave, parseSave } from '../core/save.mjs';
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
test('승부 판정: 조기 종료, 서든데스, 최대 라운드', () => {
  const w = (me, cpu) => winnerOf({ me: L(me), cpu: L(cpu) }, B.rules);
  assert.equal(w('ooo', 'xxx'), 'me'); assert.equal(w('ooo', 'xx'), null); assert.equal(w('xxx', 'ooo'), 'cpu');
  assert.equal(w('ooxxx', 'ooxxx'), null); assert.equal(w('ooxxxo', 'ooxxx'), null); assert.equal(w('ooxxxo', 'ooxxxx'), 'me');
  assert.equal(w('x'.repeat(15), 'x'.repeat(15)), 'draw');
});
test('저장값 검증: 조작된 값은 버리고 터지지 않는다', () => {
  const junk = [null, '', '[]', '{', '1', '{"wins":1e99,"match":{}}', '{"__proto__":{"wins":9}}', 'x'.repeat(30000),
    '{"match":{"seed":1,"rng":1,"opp":99,"me":[],"cpu":[]}}', '{"match":{"seed":1,"rng":1,"opp":0,"me":[],"cpu":["goal"]}}'];
  for (const j of junk) assert.deepEqual(parseSave(j, limits), emptySave(), String(j).slice(0, 40));
  assert.equal({}.wins, undefined);
  assert.equal(parseSave('{"wins":3,"settings":{"sound":false}}', limits).settings.sound, false);
});
test('해금은 마지막 상대에서 멈추고 진 경기는 연승을 끊는다', () => {
  let s = emptySave();
  for (let i = 0; i < 9; i++) s = applyResult({ ...s, match: { opp: s.unlocked } }, 'me', limits);
  assert.deepEqual([s.unlocked, s.streak, s.best], [4, 9, 9]);
  s = applyResult({ ...s, match: { opp: 0 } }, 'cpu', limits); assert.deepEqual([s.streak, s.best, s.losses], [0, 9, 1]);
});

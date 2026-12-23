import test from 'node:test';
import assert from 'node:assert/strict';
import { airborne, ballPos, createPlay, DT, outlook, step } from '../core/five/play.mjs';
import { flightAt, gradeOf, isThree, makeChance, makeFlight, meter, zoneOf } from '../core/five/shot.mjs';
import { autoClutch, boxOf, cleanClutch, commit, createClutch, diffOf, makePlay, sideOf, verdict } from '../core/five/clutch.mjs';
import { BOTS, botInput, newMind } from '../core/five/bot.mjs';
import { makeRng } from '../core/rng.mjs';
import { fiveData, squad } from './helpers.mjs';

const data = fiveData(), T = data.tuning, P = T.play, idle = { mx: 0, my: 0 };
const game = (o = {}) => createClutch({ seed: 5, diff: -1, scenes: [], ...o }), play = (o) => makePlay(game(o), squad(76), data);
const add = (c, pts) => commit(c, { pts, kind: pts ? 'make' : 'miss', by: 0, zone: pts === 3 ? 'three' : 'rim', three: pts === 3 }), log = (diff, ...pts) => pts.reduce(add, game({ diff }));

test('같은 시드와 입력이면 공격권이 끝까지 같다', () => {
  const run = () => { const s = play(), m = newMind(), r = makeRng(3), tr = []; for (let i = 0; i < 1500 && !s.out; i++) { step(s, botInput(s, BOTS.normal, r, m, DT)); tr.push(ballPos(s).x); } return [tr, s.out]; };
  assert.deepEqual(run(), run());
});
test('가만히 있으면 제한 시간에 턴오버로 끝난다', () => {
  const s = play(); let n = 0; while (!s.out && n++ < 2000) step(s, idle);
  assert.equal(s.out.pts, 0); assert(['clock', 'strip'].includes(s.out.kind)); assert(n * DT <= 12.1);
});
test('0초 전에 손을 떠난 슛은 인정한다', () => {
  const s = play(); while (s.clock > 0.62) step(s, idle);
  while (!s.out) step(s, { ...idle, shoot: s.phase === 'live' || (s.phase === 'gather' && s.shot.t < s.shot.ideal) });
  assert.notEqual(s.out.kind, 'clock'); assert.equal(s.out.zone, 'three');
});
test('짧게 누르면 속임 동작, 길게 누르면 슛이다', () => {
  const s = play(); step(s, { ...idle, shoot: true }); step(s, idle); assert.equal(s.phase, 'live'); assert.equal(s.fakes, 1);
  for (let i = 0; i < 25; i++) step(s, { ...idle, shoot: true }); step(s, idle); assert.equal(s.phase, 'flight');
});
test('손을 안 떼면 자동으로 놓고 타이밍이 나쁘다', () => {
  const s = play(); while (s.phase !== 'flight') step(s, { ...idle, shoot: true });
  assert.equal(s.shot.grade, 'bad');
});
test('화면 공 위치와 판정 위치가 같고 끊기지 않는다', () => {
  for (let seed = 1; seed < 30; seed++) {
    const s = play({ seed }), m = newMind(), r = makeRng(seed); let last = ballPos(s);
    for (let i = 0; i < 1500 && s.deadT < 0.6; i++) { step(s, botInput(s, BOTS.normal, r, m, DT)); const b = ballPos(s), d = Math.hypot(b.x - last.x, b.y - last.y, b.z - last.z); assert(Number.isFinite(d) && d < 2.2, `시드 ${seed} ${s.phase} 순간이동 ${d}`); assert(b.z >= 0); last = b; }
  }
});
test('들어간 공은 림 가운데를, 빗나간 공은 림 가장자리를 지난다', () => {
  const C = T.court, at = (made) => { const f = makeFlight({ x: 3, y: 7 }, 2.35, made, makeRng(1), C); return flightAt(f, f.T); };
  const a = at(true), b = at(false);
  assert(Math.hypot(a.x, a.y - C.hoopY) < 1e-9 && Math.abs(a.z - C.rimH) < 1e-9); assert(Math.abs(Math.hypot(b.x, b.y - C.hoopY) - 0.27) < 1e-9);
});
test('선 안팎과 구역', () => {
  assert(isThree({ x: 6.8, y: 2 }, T.court) && !isThree({ x: 6.6, y: 2 }, T.court) && isThree({ x: 0, y: 9 }, T.court) && !isThree({ x: 0, y: 8.8 }, T.court));
  assert.equal(zoneOf({ x: 0, y: 3 }, T), 'rim'); assert.equal(zoneOf({ x: 0, y: 6 }, T), 'mid');
});
test('능력·방해·타이밍이 확률을 바꾼다', () => {
  const b = { zone: 'three', dist: 7.5, skill: 75, contest: 0, grade: 'good' }, p = (o) => makeChance({ ...b, ...o }, T);
  assert(p({ skill: 90 }) > p({}) && p({ contest: 0.8 }) < p({}) && p({ grade: 'perfect' }) > p({}) && p({ grade: 'bad' }) < p({ grade: 'ok' }) && p({ dist: 9.5 }) < p({}));
  assert(meter('three', 90, 0, {}, T).half > meter('three', 60, 0, {}, T).half); assert.equal(gradeOf(0, 0.03, T), 'perfect');
});
test('특성은 코트에서 효과가 난다', () => {
  const b = { zone: 'three', dist: 7.5, skill: 75, contest: 0.5, grade: 'good' };
  assert(makeChance({ ...b, eff: { three: 0.04 } }, T) > makeChance(b, T)); assert(makeChance({ ...b, eff: { tough: 0.3 } }, T) > makeChance(b, T)); assert(meter('three', 70, 0, { green: 0.2 }, T).half > meter('three', 70, 0, {}, T).half);
});
test('승부 판정: 역전 불가면 일찍 끝내고 동점이면 연장한다', () => {
  assert.equal(sideOf(game()), 'off'); assert.equal(diffOf(log(-1, 2, 3)), -2);
  assert.equal(verdict(log(2, 3, 0, 3, 0, 0), P), 'win'); assert.equal(verdict(log(-3, 0, 3, 0, 3), P), 'loss'); assert.equal(verdict(log(0, 2), P), null);
  assert.equal(verdict(log(0, 0, 0, 0, 0, 0, 0), P), null); assert.equal(verdict(log(1, 0, 0, 0, 0, 0, 0), P), 'win');
  assert.equal(verdict(log(0, ...Array(12).fill(0)), P), 'tie'); assert.equal(verdict(log(0, ...Array(6).fill(0), 2, 0), P), 'win');
});
test('승부처는 항상 끝나고, 이어서 해도 같은 장면이 나온다', () => {
  for (let i = 0; i < 40; i++) { const c = autoClutch(game({ seed: i * 31, diff: (i % 7) - 3 }), squad(76), data); assert(verdict(c, P)); assert(c.log.length <= P.possessions + P.overtime * P.maxOvertimes); const b = boxOf(c); assert(b.fgm <= b.fga); }
  const a = add(game(), 2), one = makePlay(a, squad(76), data), two = makePlay(JSON.parse(JSON.stringify(a)), squad(76), data);
  assert.equal(one.scene.id, two.scene.id); assert.equal(one.rng.state, two.rng.state); assert.equal(one.side, 'def');
});
test('점프 중에만 방해가 커진다', () => {
  const s = play(), d = s.def[0]; d.x = s.off[0].x; d.y = s.off[0].y - 1; const low = outlook(s).contest; d.jump = 0.3; assert(airborne(d, T)); assert(outlook(s).contest > low);
});
test('승부처 저장값 조작은 거른다', () => {
  const c = autoClutch(game(), squad(76), data), ok = JSON.parse(JSON.stringify(c)); assert.deepEqual(cleanClutch(ok, data), c);
  for (const f of [(v) => { v.log[0].pts = 50; }, (v) => { v.log = Array(99).fill(v.log[0]); }, (v) => { v.scenes = ['<img>']; }, (v) => { v.log[0].side = 'def'; }, (v) => { v.seed = 'a'; }]) { const v = JSON.parse(JSON.stringify(c)); f(v); assert.throws(() => cleanClutch(v, data)); }
});
test('수비: 가로채기는 가까울 때만 되고 실패하면 굳는다', () => {
  const c = add(game(), 0), s = makePlay(c, squad(76), data); s.def[0].x = 7; s.def[0].y = 1; step(s, { ...idle, steal: true }); assert.equal(s.out, null); assert(s.def[0].stun > 0);
});

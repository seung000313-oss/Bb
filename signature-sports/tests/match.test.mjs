import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPack } from './helpers.mjs';
import * as G5 from '../core/five/game.mjs';
import * as G11 from '../core/eleven/game.mjs';
import { step as step5, DT, createPlay } from '../core/five/play.mjs';
import { BOTS as B5, botInput as bot5, newMind as mind5 } from '../core/five/bot.mjs';
import { step as step11, stepPen } from '../core/eleven/match.mjs';
import { advance, alive, champion, cleanCup, newCup, rivalOf } from '../core/play/cup.mjs';
import { makeRng } from '../core/rng.mjs';
import { elevenPackLite } from './helpers.mjs';

const P5 = loadPack(), P11 = elevenPackLite(), twin = (v) => JSON.parse(JSON.stringify(v));
function play5(m) { const r = makeRng(3); let n = 0; while (m.phase !== 'over') { m = G5.resume(m); const s = G5.open(m, P5), mind = mind5(); while (!s.out) step5(s, bot5(s, B5.normal, r, mind, DT)); m = G5.commit(m, s.out, s.t, P5); assert.deepEqual(G5.cleanGame(twin(m), P5), m); assert(++n < 900); } return m; }

test('농구 경기: 끝까지 뛰고, 점수와 선수 기록의 합이 맞는다', () => {
  for (const seed of [1, 2, 3, 4]) {
    const m = play5(G5.newGame({ us: seed, them: 20, len: 1, seed }, P5)); assert(G5.winnerOf(m) >= 0); assert(m.part >= 3 && m.quarters.length === m.part + 1);
    for (const t of [0, 1]) { const mine = Object.entries(m.pl).filter(([k]) => k[0] === String(t)).map(([, v]) => v); assert.equal(mine.reduce((a, v) => a + v[0], 0), m.score[t]); for (const v of mine) { assert.equal(v[0], v[5] * 2 + v[7] + (v[9] || 0)); assert(v[5] <= v[6] && v[7] <= v[8] && v[8] <= v[6]); } }
    assert(G5.bestOf(m).rate > 0);
  }
});
test('농구 경기: 패스를 받은 선수를 이어서 조작하고, 상대도 패스한다', () => {
  let m = { ...G5.newGame({ us: 0, them: 1, seed: 8 }, P5), poss: 0,tipPending:false }, got = 0;
  for (let i = 0; i < 30; i++) { const s = G5.open({ ...m, turn: i }, P5), key = s.off[1].key; step5(s, { mx: 0, my: 0, pass: 1 }); for (let k = 0; k < 90 && s.phase === 'pass'; k++) step5(s, { mx: 0, my: 0 }); if (s.phase === 'live') { got++; assert.equal(s.off[0].key, key); assert.equal(s.off[0].id, 0); assert.equal(s.holder, 0); assert.equal(new Set(s.off.map((p) => p.key)).size, 5); } }
  assert(got > 15); let passes = 0; m = { ...m, poss: 1 };
  for (let i = 0; i < 30; i++) { const s = G5.open({ ...m, turn: i }, P5); while (!s.out) { step5(s, { mx: 0, my: 0 }); passes += s.events.some((e) => e.type === 'pass'); } } assert(passes > 4, `상대 패스 ${passes}`);
});
test('농구 경기: 공격 리바운드를 잡으면 공격이 이어지고, 쿼터 사이에 선수를 바꿀 수 있다', () => {
  const m = G5.newGame({ us: 0, them: 1, seed: 5 }, P5), out = { pts: 0, kind: 'miss', key: m.line[m.poss][0], help: -1, stop: -1, three: false }; let kept = 0;
  for (let i = 0; i < 300; i++) kept += G5.commit({ ...m, turn: i }, out, 6, P5).poss === m.poss; assert(kept > 30 && kept < 130, `${kept}`);
  const end = G5.commit({ ...m, left: 5 }, { ...out, kind: 'clock' }, 5, P5); assert.equal(end.phase, 'break'); assert.equal(end.part, 1);
  const bench = P5.teams[0].players.findIndex((_, i) => !m.line[0].includes(i)), l = G5.sub(m.line[0], 2, bench, P5.teams[0]); assert.equal(l[2], bench); assert.equal(new Set(l).size, 5); assert.deepEqual(G5.sub(l, 0, l[1], P5.teams[0]).slice(0, 2), [l[1], l[0]]);
});
test('축구 경기: 전후반을 이어 뛰어도 기록이 끊기지 않고, 저장한 곳에서 다시 시작한다', () => {
  let m = G11.newGame({ us: 0, them: 5, len: 2, seed: 11 }), n = 0;
  while (m.phase !== 'over') { m = G11.resume(m); const base = m, s = G11.open(base, P11); let was = 'live', stops = 0; while (s.phase !== 'over' && stops < 3) { step11(s, null); if (s.phase === 'dead' && was === 'live') { stops++; m = G11.snap(base, s); assert.deepEqual(G11.cleanGame(twin(m), P11), m); } was = s.phase; } if (s.phase === 'over') m = G11.snap(base, s); assert(++n < 400); }
  assert.equal(m.part, 1); const [a, b] = G11.scoreOf(m); assert.equal(m.log.filter((g) => g.team === 0).length, a); assert.equal(m.log.filter((g) => g.team === 1).length, b); assert(m.log.every((g) => g.min >= 1 && g.min <= 90));
  assert.equal(Object.values(m.pl).reduce((t, v) => t + v[0], 0), a + b);
});
test('축구 토너먼트: 비기면 승부차기로 반드시 승자가 나온다', () => {
  for (let seed = 1; seed < 12; seed++) { let m = { ...G11.newGame({ us: 1, them: 2, seed, cup: true }), phase: 'pens', part: 1, left: 0, pens: [] }; while (m.phase === 'pens') { const s = G11.openPen(m, P11); let t = 0; while (!s.out) { t++; step11 && stepPen(s, { mx: seed % 3 - 1, my: 0, a: t > 20 && t < 48 }); assert(t < 900, '끝나지 않는 킥'); } m = G11.commitPen(m, s.out.goal); assert(m.pens.length < 100); G11.cleanGame(twin(m), P11); } assert(G11.winnerOf(m) >= 0); }
  const base = { phase: 'pens', pens: [], stat: [{ goals: 0 }, { goals: 0 }] }, end = (l) => G11.penWinner({ ...base, pens: l.map((g, i) => [i % 2, g]) });
  assert.equal(end([true, false, true, false, true, false]), 0); assert.equal(end([true, false, true, false]), -1); assert.equal(end([true, true, true, true, true, true, true, true, true, true]), -1); assert.equal(end([true, true, true, true, true, true, true, true, true, true, true, false]), 0);
});
test('축구 선수 교체: 골키퍼 자리에는 골키퍼만 선다', () => {
  const team = P11.teams[0], l = G11.newGame({ us: 0, them: 1, seed: 1 }).line[0], gk2 = team.players.findIndex((r, i) => i > 0 && r[1] === 0), out = team.players.findIndex((r, i) => i > 10 && r[1] !== 0);
  assert.equal(G11.sub(l, 0, out, team), l); assert.equal(G11.sub(l, 4, gk2, team), l); assert.equal(G11.sub(l, 0, gk2, team)[0], gk2); assert.equal(G11.sub(l, 10, out, team)[10], out);
});
test('토너먼트: 이기면 올라가고, 지면 나머지가 채워지고, 저장본이 규칙에 맞아야 읽힌다', () => {
  for (const pack of [P5, P11]) {
    let c = newCup({ us: 3, level: 'normal', len: 2, seed: 4 }, pack); assert.equal(new Set(c.teams).size, 16);
    for (let i = 0; i < 4; i++) { assert(rivalOf(c) >= 0 && rivalOf(c) !== 3); c = advance(c, true, pack); assert.deepEqual(cleanCup(twin(c), pack, [1, 2, 3, 5]), c); assert.equal(alive(c).length, 8 >> i); } assert.equal(champion(c), 3); assert.equal(rivalOf(c), -1);
    const l = advance(newCup({ us: 3, level: 'normal', len: 2, seed: 4 }, pack), false, pack); assert(l.out); assert.notEqual(champion(l), 3); assert.deepEqual(cleanCup(twin(l), pack, [2]), l); assert.throws(() => cleanCup({ ...l, out: false }, pack, [2]));
  }
});
test('망가진 경기 저장본은 거절한다', () => {
  const a = G5.newGame({ us: 0, them: 1, seed: 1 }, P5), b = G11.newGame({ us: 0, them: 1, seed: 1 });
  for (const bad of [{ us: 99 }, { them: 0 }, { score: [5, 0] }, { left: -1 }, { left: 'x' }, { line: [[0, 0, 1, 2, 3], [0, 1, 2, 3, 4]] }, { level: '__proto__' }, { pl: { '0-99': [] } }, { energy: null }]) assert.throws(() => G5.cleanGame({ ...a, ...bad }, P5), JSON.stringify(bad));
  for (const bad of [{ us: -1 }, { phase: 'pens' }, { next: null }, { stat: [] }, { left: 1e9 }, { line: [[1, 0, 2, 3, 4, 5, 6, 7, 8, 9, 10], b.line[1]] }, { log: [{ team: 3 }] }]) assert.throws(() => G11.cleanGame({ ...b, ...bad }, P11), JSON.stringify(bad));
});
void createPlay;

import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newCareer } from '../core/career/flow.mjs';
import { autoAction, autoRun } from '../core/career/auto.mjs';
import { createPlayer, grow, overall, seasonGrowth, train } from '../core/career/player.mjs';
import { buildLeague, rosterAt, standings } from '../core/career/league.mjs';
import { allowed } from '../core/career/events.mjs';
import { makeRng } from '../core/rng.mjs';
import { FORM, loadPack } from './helpers.mjs';
import { fakePack } from './fake-pack.mjs';

const pack = loadPack(), done = (c) => c.phase === 'done', freeze = (o) => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const to = (phase, seed = 5) => autoRun(newCareer(seed, FORM, pack), pack, (c) => c.phase === phase || done(c));

test('같은 시드와 같은 선택이면 커리어가 같다', () => {
  const run = () => autoRun(newCareer(11, FORM, pack), pack, (c) => c.pro >= 2);
  assert.deepEqual(run(), run());
});
test('act는 받은 상태를 바꾸지 않는다', () => {
  let c = newCareer(3, FORM, pack); const rng = makeRng(1);
  for (let i = 0; i < 60; i++) { freeze(c); const n = act(c, autoAction(c, pack, rng), pack); assert.notEqual(n, c); c = n; }
});
test('지금 할 수 없는 행동과 두 번 누르기는 무시한다', () => {
  let c = newCareer(3, FORM, pack);
  for (const a of [{ type: 'next' }, { type: 'pick', id: 'x' }, { type: 'train', id: '없음' }, { type: 'decide', yes: true }, { type: 'constructor' }]) assert.equal(act(c, a, pack), c);
  c = to('event'); const a = act(c, { type: 'choose', i: 0 }, pack);
  assert.notEqual(a, c); assert.equal(act(a, { type: 'choose', i: 1 }, pack), a); assert.equal(act(c, { type: 'choose', i: 99 }, pack), c); assert.equal(act(c, { type: 'next' }, pack), c);
});
test('커리어는 반드시 끝나고 값이 범위를 벗어나지 않는다', () => {
  for (const [seed, policy] of [[1, 'sane'], [2, 'grind'], [9, 'rest']]) {
    const c = autoRun(newCareer(seed, FORM, pack), pack, done, policy);
    assert(c.p.age <= pack.career.pro.forceAge && c.hist.length <= 24);
    for (const v of Object.values(c.p.st)) assert(v >= 20 && v <= 99);
    for (const h of c.hist) { assert(h.gp <= 82 && h.w + h.l === (h.pro ? 82 : 30), `경기 수 ${h.w + h.l}`); for (const v of Object.values(h.avg)) assert(Number.isFinite(v) && v >= 0 && v < 60); }
  }
});
test('프로에 가면 소속과 계약이 있고 계약이 끝나면 제안을 받는다', () => {
  const d = to('draft'), p = act(d, { type: 'next' }, pack);
  assert.equal(p.stage, 'pro'); assert(p.team >= 0 && p.con.years >= 1);
  const o = to('offers'); assert(o.card.list.length >= 2); assert.equal(o.con.years, 0);
  const n = act(o, { type: 'pick', i: 1 }, pack); assert.equal(n.team, o.card.list[1].team); assert(n.con.years >= 1);
});
test('은퇴를 강제하는 나이에는 거절할 수 없다', () => {
  let c = to('retire'); c = { ...c, card: { must: true } };
  assert.equal(act(c, { type: 'decide', yes: false }, pack), c); assert.equal(act(c, { type: 'decide', yes: true }, pack).phase, 'done');
});
test('85부터 성장이 느려지고 99를 넘지 않는다', () => {
  const p = createPlayer(makeRng(1), FORM, pack), at = (v) => ({ ...p, st: { ...p.st, three: v } }), up = (v) => grow(at(v), 1, { three: 1 }, pack).st.three - v;
  assert(up(60) > up(90) && up(90) > up(97) && up(97) > 0); assert(up(99) === 0);
  assert(train(p, 'shoot', 100, pack).st.three > train(p, 'shoot', 20, pack).st.three);
  assert.equal(train(p, '없음', 100, pack), p);
});
test('어릴 때 크고 나이가 들면 준다', () => {
  const p = createPlayer(makeRng(1), FORM, pack), avg = (age) => { let s = 0; for (let i = 0; i < 60; i++) s += seasonGrowth(makeRng(i), { ...p, age, st: Object.fromEntries(Object.keys(p.st).map((k) => [k, 75])) }, 0.5, {}, pack).pts; return s / 60; };
  assert(avg(17) > avg(23) && avg(23) > avg(28) && avg(28) > avg(35) && avg(35) < 0);
});
test('리그는 시드로 다시 만들어도 같고 승패 합이 맞다', () => {
  assert.deepEqual(rosterAt(3, 12, 77, pack), rosterAt(3, 12, 77, pack));
  const l = buildLeague(5, 7, pack), t = standings(l, 5, 7, 82, { team: 4, w: 50, l: 32 }, pack);
  assert.equal(t.length, 30); assert(t.every((r) => r.w + r.l === 82)); assert.equal(t.find((r) => r.me).w, 50);
  for (const tm of l) for (const p of tm.roster) assert(p.age <= 39 && p.ovr >= 20 && p.ovr <= 99);
});
test('다른 종목 묶음도 같은 규칙으로 끝까지 간다', () => {
  const f = fakePack(), c = autoRun(newCareer(4, { ...FORM, pos: 'MF', type: 'b', h: 178 }, f), f, done);
  assert.equal(c.phase, 'done'); assert(c.hist.some((h) => h.pro)); assert('goal' in c.hist.at(-1).avg);
});
test('데이터: 팀·특성·이벤트가 서로 맞는다', () => {
  const ids = (l) => { const s = l.map((x) => x.id); assert.equal(new Set(s).size, s.length, '겹치는 id'); };
  ids(pack.events); ids(pack.traits); ids(pack.teams); ids(pack.data.moments.scenes);
  assert.equal(pack.teams.length, 30); assert.equal(pack.teams.filter((t) => t.east).length, 15);
  for (const t of pack.teams) { assert(t.players.length >= 10 && t.kit.length === 2, t.id); for (const p of t.players) assert(p.length === 13 && Number.isInteger(p[12]) && p[1] >= 0 && p[1] <= 4 && p.slice(4, 12).every((v) => v >= 20 && v <= 99), `${t.id} ${p[0]}`); }
  for (const p of pack.sport.positions) assert(Math.abs(Object.values(p.w).reduce((a, b) => a + b, 0) - 1) < 1e-9, p.id);
  assert(pack.traits.filter((t) => t.sig).length >= 6 && pack.traits.filter((t) => !t.sig).length >= 15 && pack.events.length >= 36);
  const groups = [...pack.sport.groups.map((g) => g.id), 'main', 'weak'], known = ['coach', 'fame', 'chem', 'cond', 'grow', 'out'];
  for (const e of pack.events) { assert(e.choices.length >= 2 && e.choices.length <= 4, e.id); for (const ch of e.choices) { assert.equal(ch.p == null, ch.no === undefined, `${e.id}: 확률과 실패 결과는 함께 있어야 한다`); for (const r of [ch.ok, ch.no]) if (r) { assert(r.text); for (const k in r.eff || {}) assert(known.includes(k), `${e.id} ${k}`); if (r.eff?.grow) assert(groups.includes(r.eff.grow[0]), e.id); } } }
  for (const s of pack.data.moments.scenes) assert(s.off.length === 5 && s.off.every(([x, y]) => Math.abs(x) <= 7.5 && y > 0 && y < 13), s.id);
  const am = newCareer(1, FORM, pack); assert(pack.events.filter((e) => allowed(e, am, pack)).length >= 6, '아마추어 이벤트 수');
});

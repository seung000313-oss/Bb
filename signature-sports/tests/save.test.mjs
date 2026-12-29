import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newCareer } from '../core/career/flow.mjs';
import { autoAction, autoRun } from '../core/career/auto.mjs';
import { cleanCareer, cleanName, cleanSave, emptyPlay, emptySave, exportSave, importSave, MAX_SAVE_BYTES, parseSave, retireTo } from '../core/save.mjs';
import { makeRng } from '../core/rng.mjs';
import { FORM, FORM11, loadEleven, loadPack } from './helpers.mjs';
import * as G5 from '../core/five/game.mjs';
import * as G11 from '../core/eleven/game.mjs';
import { newCup, rivalOf } from '../core/play/cup.mjs';
import { record } from '../core/play/record.mjs';

const pack = loadPack(), pack11 = loadEleven(), packs = { five: pack, eleven: pack11 }, copy = (o) => JSON.parse(JSON.stringify(o)), wrap = (c) => ({ ...emptySave(), careers: { five: c } });
for (const [pack, form, seed] of [[loadPack(), FORM, 21], [loadEleven(), FORM11, 23]]) test(`${pack.id}: 커리어의 모든 순간을 저장했다 읽어도 같고, 이어서 하면 같은 결과가 난다`, () => {
  let c = newCareer(seed, form, pack), n = 0, big = 0; const rng = makeRng(8), seen = new Set();
  while (c.phase !== 'done' && n++ < 2000) {
    const str = JSON.stringify(c); big = Math.max(big, str.length); seen.add(c.phase);
    const back = cleanCareer(JSON.parse(str), pack); assert.deepEqual(back, c, `${c.phase} 저장`);
    c = act(n % 3 ? c : back, autoAction(c, pack, rng), pack);
  }
  assert.deepEqual(cleanCareer(copy(c), pack), c); assert(big < MAX_SAVE_BYTES / 6, `저장 크기 ${big}`);
  // Qualification is a sporting outcome, not a save-format invariant for every career seed.
  // Keep original Eleven seed 23 for deterministic ordinary-career coverage; qualifying
  // seed 1 below independently exercises all postseason save branches without forcing wins.
  const required = ['block', 'event', 'clutch', 'clutchEnd', 'summary', 'draft', 'offers', 'retire'];
  if (pack.id === 'five') required.push('playoff');
  for (const p of required) assert(seen.has(p), `${p} 단계를 못 봤다`);
});
test('eleven: 실제 진출한 시드 1의 플레이오프를 저장·복원해 동일한 결과까지 이어간다', () => {
  const p = pack11, rng = makeRng(8), seen = new Set();
  let c = newCareer(1, FORM11, p), n = 0;
  // Actual career decisions and match results qualify naturally; no forged scores or flags.
  while (c.phase !== 'playoff' && c.phase !== 'done' && n++ < 2000) {
    const next = act(c, autoAction(c, p, rng), p); assert.notEqual(next, c, c.phase); c = next;
  }
  assert.equal(c.phase, 'playoff', '시드 1은 실제 시즌을 통해 플레이오프에 진출해야 한다');
  assert(c.season.post && c.stage === 'pro');
  assert.equal(c.season.post.round, 0);
  let steps = 0;
  while (c.phase !== 'summary' && steps++ < 200) {
    seen.add(c.phase); const back = cleanCareer(copy(c), p); assert.deepEqual(back, c, `${c.phase} postseason 저장`);
    const action = autoAction(c, p, rng), actual = act(c, action, p), restored = act(back, action, p);
    assert.notEqual(actual, c, c.phase); assert.deepEqual(restored, actual, `${c.phase} postseason 이어하기`); c = restored;
  }
  assert.equal(c.phase, 'summary'); assert(c.card.row.post >= 0); assert.deepEqual(cleanCareer(copy(c), p), c);
  for (const phase of ['playoff','clutch','clutchEnd']) assert(seen.has(phase), `${phase} postseason 단계 미검증`);
});
test('조작한 저장값은 통째로 거르고 앱은 빈 상태로 열린다', () => {
  const c = autoRun(newCareer(3, FORM, pack), pack, (x) => x.pro >= 2 && x.phase === 'event');
  const hacks = [(v) => { v.p.st.three = 999; }, (v) => { v.p.name = 'a'.repeat(99); }, (v) => { v.p.name = '<script>\u0000'; }, (v) => { v.team = 77; }, (v) => { v.card.id = 'toString'; }, (v) => { v.phase = '__proto__'; }, (v) => { v.hist = Array(500).fill(v.hist[0]); }, (v) => { v.p.traits = ['constructor']; }, (v) => { v.season.sum.pts = null; }, (v) => { v.season.plan = []; }, (v) => { v.phase = 'playoff'; v.card = null; }, (v) => { v.con = null; }, (v) => { v.rng = -1; }];
  for (const h of hacks) { const v = copy(c); h(v); assert.equal(cleanCareer(v, pack), null, String(h)); const r = parseSave(JSON.stringify(wrap(v)), packs); assert(r.broken && !r.save.careers.five); }
  for (const raw of ['', null, '{', '[]', '"x"', 'null', '1', 'x'.repeat(MAX_SAVE_BYTES + 1)]) assert.deepEqual(parseSave(raw, packs).save, emptySave());
});
test('금지된 키는 옮기지 않는다', () => {
  const s = cleanSave(JSON.parse('{"__proto__":{"a":1},"settings":{"sound":false,"evil":1,"__proto__":{"b":2}},"careers":{"constructor":{}},"hall":[{"sport":"__proto__"}]}'), packs);
  assert.equal(s.settings.sound, false); assert.deepEqual(Object.keys(s.settings), ['sound', 'calm', 'left']); assert.equal({}.a, undefined); assert.equal({}.b, undefined); assert.deepEqual(s.hall, []);
});
test('은퇴하면 명예의 전당에 한 번만 남고, 평가는 다시 계산한다', () => {
  const c = autoRun(newCareer(5, FORM, pack), pack, (x) => x.phase === 'done'), s = retireTo(wrap(c), 'five', pack);
  assert.equal(s.hall.length, 1); assert.equal(s.careers.five, undefined); assert.equal(retireTo(s, 'five', pack), s);
  assert.deepEqual(parseSave(JSON.stringify(s), packs), { save: s, broken: false });
  const fake = copy(c); fake.card.score = 99999; assert.equal(cleanCareer(fake, pack).card.score, c.card.score);
});
test('내보내기와 불러오기', () => {
  const s = wrap(newCareer(5, FORM, pack)), str = exportSave(s);
  assert.deepEqual(importSave(str, packs), s); assert.equal(importSave('{"a":1}', packs), null); assert.equal(importSave(str.replace('"age":16', '"age":"x"'), packs), null);
});
test('이름 다듬기', () => { assert.equal(cleanName('  <b>한\u202e도윤\n '), 'b한도윤'); assert.equal(cleanName('가'.repeat(40)).length, 10); assert.equal(cleanName(null), ''); });
const both = [['five', pack, G5, 1], ['eleven', pack11, G11, 2]];
test('끝난 경기를 두 번 저장해도 전적은 한 번만 는다', () => {
  for (const [, p, G, len] of both) {
    const m = G.newGame({ us: 1, them: 2, len, seed: 4 }, p), end = { ...m, phase: 'over' }, a = record(record(emptyPlay(), m, -1, p), end, 0, p); assert.deepEqual([a.w, a.live], [1, null]); assert.equal(record(a, end, 0, p), a);
    const cup = newCup({ us: 1, level: 'normal', len, seed: 9 }, p), c = G.newGame({ us: 1, them: rivalOf(cup), len, seed: 4, cup: true }, p), over = { ...c, phase: 'over' }, b = record(record({ ...emptyPlay(), cup }, c, -1, p), over, 0, p); assert.equal(b.cup.rounds.length, 1); assert.equal(record(b, over, 0, p), b);
  }
});
test('일반 경기와 토너먼트를 저장했다 읽어도 같고, 어긋난 것은 거른다', () => {
  for (const [id, p, G, len] of both) {
    const cup = newCup({ us: 1, level: 'hard', len, seed: 9 }, p), g = (o) => G.newGame({ us: 1, them: 2, len, seed: 4, ...o }, p), play = { ...emptyPlay(), w: 3, l: 1, last: { us: 1, them: 2, level: 'easy', len }, live: g(), cup, cupLive: g({ them: rivalOf(cup), cup: true, level: 'hard' }) }, wrapP = (v) => JSON.stringify({ ...emptySave(), play: { [id]: v } });
    const ok = parseSave(wrapP(play), packs); assert.equal(ok.broken, false, id); assert.deepEqual(ok.save.play[id], copy(play));
    for (const h of [(v) => { v.live.us = 99; }, (v) => { v.live.line[0][0] = v.live.line[0][1]; }, (v) => { v.cupLive.them = v.cupLive.us; }, (v) => { v.w = -1; }, (v) => { v.cup.teams = []; }, (v) => { v.live.level = '__proto__'; }, (v) => { v.live.left = 1e9; }]) { const v = copy(play); h(v); const r = parseSave(wrapP(v), packs); assert(r.broken && !r.save.play[id], id + h); }
  }
});
test('농구만 있던 때의 저장값도 그대로 읽는다', () => {
  const c = newCareer(5, FORM, pack), r = parseSave(JSON.stringify({ v: 1, settings: { sound: false }, taught: true, careers: { five: c }, hall: [] }), packs); assert.equal(r.broken, false); assert.deepEqual(r.save.taught, { five: true }); assert.deepEqual(r.save.careers.five, c); assert.deepEqual(r.save.play, {});
});

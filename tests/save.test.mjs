import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newCareer } from '../core/career/flow.mjs';
import { autoAction, autoRun } from '../core/career/auto.mjs';
import { cleanCareer, cleanName, cleanSave, emptySave, exportSave, importSave, MAX_SAVE_BYTES, parseSave, retireTo } from '../core/save.mjs';
import { makeRng } from '../core/rng.mjs';
import { FORM, loadPack } from './helpers.mjs';

const pack = loadPack(), packs = { five: pack }, copy = (o) => JSON.parse(JSON.stringify(o)), wrap = (c) => ({ ...emptySave(), careers: { five: c } });
test('커리어의 모든 순간을 저장했다 읽어도 같고, 이어서 하면 같은 결과가 난다', () => {
  let c = newCareer(21, FORM, pack), n = 0, big = 0; const rng = makeRng(8), seen = new Set();
  while (c.phase !== 'done' && n++ < 2000) {
    const str = JSON.stringify(c); big = Math.max(big, str.length); seen.add(c.phase);
    const back = cleanCareer(JSON.parse(str), pack); assert.deepEqual(back, c, `${c.phase} 저장`);
    c = act(n % 3 ? c : back, autoAction(c, pack, rng), pack);
  }
  assert.deepEqual(cleanCareer(copy(c), pack), c); assert(big < MAX_SAVE_BYTES / 6, `저장 크기 ${big}`);
  for (const p of ['block', 'event', 'clutch', 'clutchEnd', 'playoff', 'summary', 'draft', 'offers', 'retire']) assert(seen.has(p), `${p} 단계를 못 봤다`);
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

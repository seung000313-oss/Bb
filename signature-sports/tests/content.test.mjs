import test from 'node:test';
import assert from 'node:assert/strict';
import { act, newCareer } from '../core/career/flow.mjs';
import { autoAction } from '../core/career/auto.mjs';
import { CAREER_EVENT_REPEAT_LIMIT, pickEvent } from '../core/career/events.mjs';
import { makeRng } from '../core/rng.mjs';
import { FORM, FORM11, loadEleven, loadPack } from './helpers.mjs';

for (const [pack, form, teams, squad, plain, sig] of [[loadPack(), FORM, 30, 10, 15, 6], [loadEleven(), FORM11, 24, 14, 12, 5]]) {
test(`${pack.id}: 문서에 적은 분량을 채운다`, () => {
  assert.equal(pack.teams.length, teams); for (const t of pack.teams) assert(t.players.length >= squad, t.name);
  assert(pack.data.moments.scenes.length >= 12); assert(pack.traits.filter((t) => !t.sig).length >= plain); assert(pack.traits.filter((t) => t.sig).length >= sig);
  assert(pack.events.length >= 36); assert(pack.sport.types.length >= 6);
  for (const l of [pack.data.moments.scenes, pack.traits, pack.events]) assert.equal(new Set(l.map((x) => x.id)).size, l.length, '같은 id가 두 번');
});
test(`${pack.id}: 시드 24개의 커리어가 서로 다르고, 모든 이벤트·상황·특성이 실제로 나온다`, () => {
  const open = pack.sport.positions.filter((p) => !p.hidden), ev = new Map(), sc = new Set(), tr = new Set(), stories = new Set(); let years = 0, max = 0, met = 0;
  for (let i = 0; i < 24; i++) {
    const P = open[i % open.length].id, types = pack.sport.typesByPos[P];
    let c = newCareer(900 + i, { ...form, pos: P, type: types[i % types.length] }, pack); const rng = makeRng(i + 1), log = [];
    while (c.phase !== 'done') {
      if (c.phase === 'event' && c.card.pick == null) { ev.set(c.card.id, (ev.get(c.card.id) || 0) + 1); log.push(c.card.id); met++; }
      if (c.phase === 'clutch') for (const s of c.card.game.scenes) sc.add(s);
      if (c.phase === 'trait' || c.phase === 'sig') for (const id of c.card.ids) tr.add(id);
      let n = act(c, autoAction(c, pack, rng), pack); if (n === c) n = act(c, { type: 'choose', i: 0 }, pack); assert.notEqual(n, c, c.phase); c = n;
    }
    years += c.hist.length; max = Math.max(max, ...Object.values(c.seen)); stories.add(log.slice(0, 12).join());
  }
  assert.deepEqual(pack.events.filter((e) => !ev.has(e.id)).map((e) => e.id), [], '한 번도 안 나온 이벤트');
  assert.deepEqual(pack.data.moments.scenes.filter((s) => (pack.id!=='eleven'||!s.id.startsWith('keeper-')||open.some(p=>p.id==='GK'))&&!sc.has(s.id)).map((s) => s.id), [], '한 번도 안 나온 상황');
  assert.deepEqual(pack.traits.filter((t) => !tr.has(t.id)).map((t) => t.id), [], '한 번도 안 나온 특성');
  assert.equal(stories.size, 24, '처음 이벤트 12개가 똑같은 커리어가 있다'); assert(max <= 5, `한 커리어에서 같은 이벤트 ${max}번`);
  if (process.env.SHOW) console.log({ years: years / 24, met: met / 24, max, counts: [...ev.values()].sort((a, b) => a - b).join(' ') });
});
}

// Historical saves may retain counts above the cap; new picks must respect it.
test('narrative lifetime cap excludes exhausted events without altering season uniqueness or legacy counts', () => {
  const pack = loadPack(), c = newCareer(1, FORM, pack), rng = makeRng(7);
  const events = [{id:'fresh',weight:1},{id:'near',weight:20},{id:'capped',weight:999},{id:'legacy',weight:999}];
  const testPack = {...pack, events};
  c.seen = {near:CAREER_EVENT_REPEAT_LIMIT-1,capped:CAREER_EVENT_REPEAT_LIMIT,legacy:CAREER_EVENT_REPEAT_LIMIT+1};
  c.season.used = ['fresh'];
  assert.equal(pickEvent(c,testPack,rng),'near');
  c.seen.near++;const before=structuredClone(c);
  assert.equal(pickEvent(c,testPack,rng),null);assert.deepEqual(c,before);
});

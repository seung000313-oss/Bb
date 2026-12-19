'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRng, fromState } = require('../career/core/rng');
const { createPlayer } = require('../career/core/create');
const growth = require('../career/core/growth');
const tuning = require('../career/data/tuning.json');

test('super prospect: early pro breakout adds 10–14 to one rating, not velocity or past 99', () => {
  for (const role of ['B', 'P', 'TW']) {
    const player = createPlayer(createRng(role), tuning, { role, age: 19 });
    Object.assign(player, { superProspect: true, potential: 1.13 });
    const before = JSON.parse(JSON.stringify(player));
    let hits = 0;
    for (let i = 0; i < 256; i++) {
      const a = createRng(i), b = fromState(a.state());
      const ordinary = growth.seasonEnd(a, player, tuning, 0.65);
      const result = growth.seasonEnd(b, player, tuning, 0.65, { proSeason: 1 });
      assert.deepEqual(a.state(), b.state());
      assert.equal(result.player.age, player.age + 1);
      const changed = Object.keys(result.applied).filter(k => result.applied[k] !== ordinary.applied[k]);
      assert.ok(changed.length <= 1);
      if (changed.length) {
        hits++;
        const key = changed[0];
        assert.notEqual(key, 'velo');
        assert.ok(result.applied[key] >= 10 && result.applied[key] <= 14);
        assert.ok(result.player.stats[key] <= 99);
        assert.equal(result.player.stats[key] - player.stats[key], result.applied[key]);
      }
    }
    assert.ok(hits > 10 && hits < 65, role + ': ' + hits);
    assert.deepEqual(player, before);
  }
});

test('no breakout in school, after early career, on decline, or with ordinary prospects', () => {
  const template = createPlayer(createRng('scope'), tuning, { role: 'B', age: 19 });
  const superPlayer = { ...template, superProspect: true };
  for (const [player, extra, season] of [[superPlayer, 0, 0], [superPlayer, 0, 4],
      [{ ...superPlayer, age: 23 }, 0, 2], [superPlayer, -40, 1], [{ ...template, superProspect: false }, 0, 1]]) {
    for (let i = 0; i < 48; i++) {
      const a = createRng(i), b = fromState(a.state());
      assert.deepEqual(growth.seasonEnd(a, player, tuning, 0.7, { extra }),
        growth.seasonEnd(b, player, tuning, 0.7, { extra, proSeason: season }));
      assert.deepEqual(a.state(), b.state());
    }
  }
});

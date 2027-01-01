'use strict';
/* 감독모드를 화면 없이 불러온다(검사와 측정이 함께 쓴다). patch(tuning)로 숫자만 바꿔 비교할 수 있다. */
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..', '..'), J = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8')), R = (p) => require(path.join(ROOT, p));
let real = null;
module.exports = function load(patch) {
  const tuning = J('manager/data/tuning.json'), data = J('manager/data/league.json'), career = J('career/data/tuning.json');
  career.pitches.list = J('manager/data/pitches.json').list;
  if (patch) patch(tuning, career);
  real = real || (0, eval)(execFileSync('python3', [path.join(ROOT, 'tools/alias_engine.py')], { encoding: 'utf8', maxBuffer: 1 << 24 }));
  const engine = R('career/engine/sim.js').create({ real, tuning: career, league: data }), parks = Object.fromEntries(data.clubs.map((c) => [c.id, c.park]));
  const api = R('manager/core/world.js').make({ tuning, league: R('career/core/league.js'), rng: R('career/core/rng.js').createRng, engine, data, park: (id) => real.enginePark(parks[id]) });
  return { api, tuning, data, engine, save: R('manager/core/save.js') };
};

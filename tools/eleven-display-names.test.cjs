const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const folder = path.resolve(__dirname, '../sports/eleven');
const input = new Map(['lineups-remake.js', 'legends-rosters.js', 'hangul.js', 'player-name-sources.md'].map(name => [name, fs.readFileSync(path.join(folder, name), 'utf8')]));
const context = vm.createContext({});
context.window = context;
for (const file of ['lineups-remake.js', 'legends-rosters.js']) vm.runInContext(input.get(file), context, {filename: file});
const baseline = JSON.stringify([context.SF11_ROSTERS, context.SF11Legends]);
vm.runInContext(input.get('hangul.js'), context, {filename: 'hangul.js'});
const alias = context.SF11PreferredNames;
const modern = context.SF11_ROSTERS.teams.flatMap(team => team.players);
const legacy = context.SF11Legends.flatMap(team => team.players);

test('display aliases do not mutate either roster and have no inherited properties', () => {
  assert.equal(JSON.stringify([context.SF11_ROSTERS, context.SF11Legends]), baseline);
  assert.equal(Object.getPrototypeOf(alias), null);
  assert.equal(Object.isFrozen(alias), true);
  assert.equal(alias.constructor, undefined);
});

test('every alias refers to a real stable ID and has a Korean label and a reference', () => {
  const ids = new Set([...modern, ...legacy].map(player => player.id));
  for (const [id, display] of Object.entries(alias)){
    assert(ids.has(id), id);
    assert.match(display, /^[가-힣][가-힣\s·'-]+$/u);
    assert(input.get('player-name-sources.md').includes('`' + id + '`'), id);
  }
  const modernCount = modern.filter(p=>alias[p.id]).length;
  const historic = legacy.filter(p=>alias[p.id]);
  console.log(`Coverage: ${Object.keys(alias).length} IDs, ${modernCount}/${modern.length} current roster slots, ${historic.length}/${legacy.length} historical roster slots`);
});

test('historical star aliases separate the two Ronaldos and preserve unknown originals', () => {
  assert.equal(alias['P-62722'], '호나우두');
  assert.equal(alias['P-14758'], '리오넬 메시');
  assert.equal(alias['P-55097'], '홍명보');
  assert.equal(alias['Q56868118'], '윌리엄 살리바');
  assert.equal(alias['bd-304240'], '라민 야말');
  const cristiano = legacy.find(p => p.name==='Cristiano Ronaldo');
  assert.equal(alias[cristiano.id], '크리스티아누 호날두');
  const rare = legacy.find(p => p.name==='Milorad Arsenijević');
  assert.equal(alias[rare.id], undefined);
  assert.equal(rare.name, 'Milorad Arsenijević');
});

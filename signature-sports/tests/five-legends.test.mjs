import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const read=(f)=>JSON.parse(readFileSync(new URL('../data/five/'+f,import.meta.url),'utf8'));
const {teams,note}=read('legends.json');
const POS=['PG','SG','SF','PF','C'],allowed=['www.nba.com'];
test('Five: six exhibition era teams with 60 unique historical identities and balanced roles',()=>{
  assert.equal(teams.length,6);
  assert.equal(read('league.json').teams.length,30);
  assert.equal(new Set(teams.map(t=>t.id)).size,6);
  assert(teams.every(t=>t.legend&&t.kind==='era'&&t.players.length===10&&t.identities.length===10));
  const ids=teams.flatMap(t=>t.identities.map(p=>p.id));assert.equal(new Set(ids).size,60);
  const names=teams.flatMap(t=>t.players.map(p=>p[0]));assert.equal(new Set(names).size,60);
  for(const t of teams){
    assert.deepEqual(t.players.map(p=>p[1]).sort((a,b)=>a-b),[0,0,1,1,2,2,3,3,4,4]);
    assert.equal(new Set(t.players.map(p=>p.at(-1))).size,t.players.length);
    t.players.forEach((p,i)=>{
      assert.equal(p.length,13);
      assert.equal(p[0],t.identities[i].name);
      assert.equal(POS[p[1]],t.identities[i].jobs[0]);
      assert(p[2]>=18&&p[2]<=45&&p[3]>=170&&p[3]<=230&&p[12]>=0&&p[12]<=99);
      assert(p.slice(4,12).every(x=>Number.isInteger(x)&&x>=20&&x<=99));
    });
  }
});
test('Five: all historical membership evidence linked to official league sources; estimates disclosed',()=>{
  assert.match(note,/estimates/);
  const ids=teams.flatMap(t=>t.identities);
  assert.equal(ids.filter(i=>i.historical.nba75).length,55);
  for(const i of ids){
    assert.match(i.historical.season,/^\d{4}-\d{2}$/);
    assert([1,2,3].includes(i.historical.allNBA));
    assert(['G','F','C'].includes(i.historical.awardPosition));
    assert(i.sources.every(u=>allowed.includes(new URL(u).hostname)));
    for(const attr of ['age','heightCM','no','three','mid','finish','pass','handle','speed','defense','rebound']) assert(i.estimated.includes(attr));
  }
});

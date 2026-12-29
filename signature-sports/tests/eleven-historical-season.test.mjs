import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>JSON.parse(readFileSync(new URL('../data/eleven/'+p,import.meta.url),'utf8'));
const d=read('historical-seasons.json'),current=read('league.json').teams;
test('PL official historical senior registrations cover 20 unique clubs in each of ten seasons',()=>{
  assert.deepEqual(d.seasons.map(s=>s.season),['2016-17','2017-18','2018-19','2019-20','2020-21','2021-22','2022-23','2023-24','2024-25','2025-26']);
  assert.deepEqual(d.seasons.map(s=>s.teams.reduce((n,t)=>n+t.players.length,0)),[442,450,451,448,445,438,455,446,449,443]);
  assert.deepEqual(d.seasons.map(s=>s.teams.reduce((n,t)=>n+t.players.filter(r=>r[2]).length,0)),[18,26,30,53,61,76,108,132,168,219]);
  for(const s of d.seasons){
    assert.equal(s.teams.length,20);
    assert.equal(new Set(s.teams.map(t=>t.id)).size,20);
    assert.equal(new URL(s.source).hostname,'www.premierleague.com');
    assert.match(s.sourceSha256,/^[a-f0-9]{64}$/);
    const names=[];
    for(const t of s.teams){
      assert(t.players.length>=11&&t.players.length<=25);
      assert(t.u21EligibleCount>0);
      for(const row of t.players){
        assert.equal(row.length,3);assert.match(row[0],/^[^,]+,\s+.+$/);assert(typeof row[1]==='boolean');names.push(row[0]);
        if(row[2]){
          const [id,team,idx,ko,latin]=row[2];assert.match(id,/^Q\d+$/);assert(current.find(t=>t.id===team).players[idx][0]===ko);assert(latin.length>0);
        }
      }
    }
    const repeats=names.filter((n,i)=>names.indexOf(n)!==i);
    assert.deepEqual(repeats,(s.duplicateRegistrationNames||[]).map(x=>x.registeredName));
    for(const x of s.duplicateRegistrationNames||[]) assert.deepEqual(s.teams.filter(t=>t.players.some(r=>r[0]===x.registeredName)).map(t=>t.id),x.clubs);
  }
});

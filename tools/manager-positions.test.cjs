'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {api:A,save}=require('./sim/manager-load.cjs')(),P=A.P;
test('record evidence, card-era fallback and existing worlds acquire eligible positions without changing lineups',()=>{
 const w=A.create('c01','positions-test'), find=(n)=>Object.values(w.players).find(p=>p.name===n&&!p.isP);
 const goo=find('구본혁'),park=find('박지훈'),ahn=find('안상현');
 assert.deepEqual(new Set(goo.positions),new Set(['3B','2B','SS']));assert.ok(goo.fieldGames['2B'].outs>=150);
 assert.ok(['3B','1B','SS','RF','LF'].every(x=>park.positions.includes(x)));assert.ok(['3B','2B','SS','1B'].every(x=>ahn.positions.includes(x)));
 assert.equal(P.misfit(A.T,goo,'3B'),0);assert.ok(P.misfit(A.T,goo,'SS')<=.15);assert.equal(P.familiar(goo,'C'),false);
 const old=JSON.parse(JSON.stringify(w)), line=JSON.stringify(old.clubs[w.me].line);
 Object.values(old.players).forEach(p=>{delete p.positions;delete p.fieldGames;delete p.positionSources;});
 const loaded=save.load(JSON.stringify(old),A);assert.ok(loaded.ok,loaded.error);A.use(loaded.value);
 const restored=loaded.value.players[goo.id];assert.deepEqual(restored.positions,goo.positions);assert.deepEqual(restored.fieldGames,goo.fieldGames);assert.equal(JSON.stringify(loaded.value.clubs[w.me].line),line);
});
test('no unverified secondary positions get manufactured, no pitcher as fielder',()=>{
 const data=require('../manager/data/league.json').players;
 data.forEach(p=>{if(p.isP)assert.equal(p.positions,undefined);else{assert.equal(p.positions[0],p.pos);for(const pos of p.positions.slice(1))assert.ok(p.positionSources[pos]);}});
});

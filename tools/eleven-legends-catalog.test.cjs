'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
require('../sports/eleven/legends.js');
const C=SF11LegendCatalog;
const positions='GK DF DF DF DF MF MF MF FW FW FW GK DF DF DF DF DF DF MF MF MF MF MF FW FW FW FW FW FW FW'.split(' ');
function fake(prefix='test',league='ENG'){
 return {id:prefix,name:'로컬 QA',kind:'league',league,era:'1950s',source:'https://example.test/team',
  players:positions.map((pos,i)=>({id:prefix+'-'+i,name:prefix+' '+i,pos,job:C.slots[i],source:'https://example.test/player/'+i}))};
}
test('empty or incomplete input never exposes fixture or partial lineup',()=>{
 assert.equal(C.normalize([]).length,0);
 const row=fake();row.players.pop();assert.equal(C.normalize([row]).length,0);
 const x=fake();x.players[0].pos='FW';assert.equal(C.normalize([x]).length,0);
 const y=fake();y.players[11].pos='DF';assert.equal(C.normalize([y]).length,0);
 const z=fake();z.players[2].pos='MF';assert.equal(C.normalize([z]).length,0);
});
test('wire record bounds, original fixture untouched; allow only known skill and HTTPS',()=>{
 const row=fake();row.players[0].legendSkill='marseille';row.players[7].legendSkill='cruyff';row.players[7].speed=10000;row.players[7].sources=['javascript:alert(1)','https://example.test/stats'];row.sources=['http://example.test','https://user:secret@example.test','https://example.test/roster'];
 const [result]=C.normalize([row]);assert.equal(result.players.length,30);
 assert.equal(result.players[7].legendSkill,'cruyff');assert.equal(result.players[0].legendSkill,null);assert.equal(result.players[7].speed,97);assert.equal(row.players[7].speed,10000);
 assert.deepEqual(result.players[7].sources,['https://example.test/player/7','https://example.test/stats']);assert.deepEqual(result.sources,['https://example.test/team','https://example.test/roster']);
 assert.deepEqual(result.players.slice(0,11).map(p=>p.id),row.players.slice(0,11).map(p=>p.id));
});
test('stable player identity is globally unique among leagues but allowed to overlap in World Cups',()=>{
 const first=fake(),dupe=fake('second'),cup=fake('world');cup.kind='worldcup';cup.era='1930';delete cup.league;
 dupe.players[29].id=first.players[29].id;cup.players[29].id=first.players[29].id;
 const t=C.normalize([first,dupe,cup]);assert.deepEqual(t.map(t=>t.id),[first.id,cup.id]);assert.equal(t[1].abbr,'WC30');
 first.players[1].id=first.players[2].id;assert.deepEqual(C.normalize([first]),[]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadPack,loadEleven } from './helpers.mjs';
import { withDepth } from '../core/eleven/legends.mjs';
import { ovrOf } from '../app/screens/match.mjs';
import { overall } from '../core/career/player.mjs';
import { rosterAt } from '../core/career/league.mjs';
import { worldAt } from '../core/manager/world.mjs';
import { newManager, managerMatchContext,managerAct,bestLine } from '../core/manager/season.mjs';
import { cleanManager } from '../core/save.mjs';
import { migrateFiveStockRatings,legacyFiveStockPack } from '../core/five/star-ratings-migration.mjs';
import { observerPossession } from '../app/court/spectator.mjs';
import { commit,resume } from '../core/five/game.mjs';
const read=p=>JSON.parse(fs.readFileSync(new URL('../data/five/'+p,import.meta.url),'utf8'));
const base=loadPack(),p=withDepth(base,read('depth.json'),{teams:[...read('legends.json').teams,...read('historical-seasons.json').playableTeams]});
const find=(teams,name)=>teams.flatMap(t=>t.players).find(r=>r[0]===name);
const keys=p.sport.stats.map(s=>s.id);
test('star OVR uses same corrected eight ratings in match UI, coach roster, and career engine',()=>{
 for(const [name,expect] of [['Shai Gilgeous-Alexander',98],['Nikola Jokić',97],['Victor Wembanyama',97],['Luka Dončić',96],['Giannis Antetokounmpo',95],['Kevin Durant',92],['Jayson Tatum',92],['Jaylen Brown',93],['Stephen Curry',93]]){
  const index=p.teams.findIndex(t=>t.players.some(r=>r[0]===name)), row=find([p.teams[index]],name), person=rosterAt(index,0,123,p).find(x=>x.name===name);
  assert.equal(ovrOf(p,row),expect,name);assert.equal(Math.round(person.ovr),expect);
  const manager=newManager(123,index,p),managed=manager.roster.find(x=>x.name===name);
  assert.equal(Math.round(managed.ovr),expect);assert.deepEqual(managed.st,person.st);
  assert.equal(ovrOf(p.exhibition,find([p.exhibition.teams[index]],name)),expect);
 }
 const curry=find(p.teams,'Stephen Curry'),giannis=find(p.teams,'Giannis Antetokounmpo'),jokic=find(p.teams,'Nikola Jokić');
 assert.equal(curry[4],99);assert(giannis[4]<70&&giannis[6]>=98&&giannis[9]>=85);assert(jokic[7]>=98&&jokic[9]<75);
 const gobert=find(p.exhibition.teams.slice(0,30),'Rudy Gobert');assert(gobert[4]<45&&gobert[10]>=95&&gobert[11]>=95);
});
test('season cards and legends retain actual role and avoid blanket 90s',()=>{
 const archive=p.exhibition.teams.filter(t=>t.kind==='season'),legends=p.exhibition.teams.filter(t=>t.kind==='era');
 assert.equal(archive.flatMap(t=>t.players).length,1487);assert.equal(legends.flatMap(t=>t.players).length,60);
 for(const [team,name,expect] of [['NBA2024-DEN','Nikola Jokić',97],['NBA2025-OKC','Shai Gilgeous-Alexander',97],['NBA2026-OKC','Shai Gilgeous-Alexander',98],['NBA2026-SAS','Victor Wembanyama',97]]){
  const row=find([archive.find(t=>t.id===team)],name);assert.equal(ovrOf(p,row),expect);
 }
 for(const [name,expect] of [['Michael Jordan',99],['Kobe Bryant',98],['LeBron James',99],['Shaquille O\'Neal',94],['Magic Johnson',97],['Bill Russell',94],['Tim Duncan',93]]){
  const row=find(legends,name);assert.equal(ovrOf(p,row),expect);
  if(name==="Shaquille O'Neal"||name==='Bill Russell')assert(row[4]<30&&row[10]===99&&row[11]===99);
 }
 const current=p.teams.flatMap(t=>t.players).map(r=>ovrOf(p,r));
 assert.equal(current.filter(v=>v>=90).length,22);assert.equal(current.filter(v=>v>=95).length,5);
 assert(archive.flatMap(t=>t.players).filter(r=>ovrOf(p,r)>=90).length<40);
});
test('exact prior-stock manager can migrate without changing user decisions, trained or aged rosters',()=>{
 const i=p.teams.findIndex(t=>t.id==='OKC'),m=newManager(9,i,p),player=m.roster.find(q=>q.name==='Shai Gilgeous-Alexander'),previous=[78,85,82,85,92,82,68,60];
 player.st=Object.fromEntries(keys.map((k,z)=>[k,previous[z]]));player.ovr=Math.round(overall(player.st,player.pos,p)*100)/100;player.pot=89.6;
 player.years=3;player.pay=7.4;player.training='ball';player.energy=87;player.gp=4;player.minutes=36;player.stats.pts=25;
 const old=structuredClone(m),updated=cleanManager(m,p),q=updated.roster.find(x=>x.id===player.id);
 assert.equal(Math.round(q.ovr),98);assert.equal(q.pot,99);
 for(const k of ['years','pay','training','energy','gp','minutes','stats','id','name','pos','age','no'])assert.deepEqual(q[k],player[k],k);
 assert.deepEqual(updated.lineup,m.lineup);assert.deepEqual(updated.results,m.results);assert.deepEqual(m,old);
 assert.deepEqual(cleanManager(updated,p),updated);
 const trained=structuredClone(old);trained.roster.find(x=>x.id===player.id).st.handle+=.35;
 assert.deepEqual(migrateFiveStockRatings(trained,p),trained);
 const aged={...old,year:1};assert.equal(migrateFiveStockRatings(aged,p),aged);
 const active={...old,live:{expected:{}}};assert.equal(migrateFiveStockRatings(active,p),active);
 const soccer=loadEleven(),foreign=newManager(9,0,soccer);assert.equal(migrateFiveStockRatings(foreign,soccer),foreign);
});

test('old live fixture retains opponent row identities and points when loading upgraded Five ratings',()=>{
 const before=legacyFiveStockPack(p);assert.notEqual(before,p);
 let old=managerAct(newManager(12,0,before,{competitions:false}),{type:'startMatch'},before);
 assert.equal(old.live.ratingSet,undefined);const ctx=managerMatchContext(old,before);let game=ctx.game;
 for(let i=0;i<35&&!Object.entries(game.pl).some(([key,row])=>key.startsWith('1-')&&row[0]>0);i++){
  if(game.phase==='break')game=resume(game);
  const ob=observerPossession(game,ctx.pack);let out;for(let k=0;k<4000&&!out;k++)out=ob.tick();
  assert(out);game=commit(game,out,ob.s.gameUsed,ctx.pack);
 }
 const opponentPoints=Object.entries(game.pl).filter(([key,row])=>key.startsWith('1-')&&row[0]>0);
 assert(opponentPoints.length,'opponent must have actually scored');
 old=managerAct(old,{type:'saveMatch',expected:ctx.expected,game},before);
 const loaded=cleanManager(JSON.parse(JSON.stringify(old)),p),after=managerMatchContext(loaded,p);
 assert.deepEqual(after.game,old.live.game);
 assert.deepEqual(after.rosters[1].map(r=>[r.id,r.st]),ctx.rosters[1].map(r=>[r.id,r.st]));
 for(const [key,row] of opponentPoints){
  const slot=Number(key.split('-')[1]);assert.equal(after.rosters[1][slot].id,ctx.rosters[1][slot].id);
  assert.equal(after.game.pl[key][0],row[0]);
 }
 const edited=managerAct(loaded,{type:'matchTactics',expected:after.expected,tactic:{...after.tactic,defense:'zone-23'}},p);
 assert.equal(edited.live.ratingSet,undefined);assert.deepEqual(cleanManager(edited,p),edited);
 assert.deepEqual(managerMatchContext(edited,p).rosters[1].map(r=>r.id),ctx.rosters[1].map(r=>r.id));
 const discarded=managerAct(edited,{type:'discardMatch',expected:after.expected},p),next=managerAct(discarded,{type:'startMatch'},p);
 assert.equal(next.live.ratingSet,1);assert.deepEqual(cleanManager(next,p),next);
 const fresh=managerMatchContext(next,p);assert.notDeepEqual(fresh.rosters[1].map(r=>[r.id,r.st]),ctx.rosters[1].map(r=>[r.id,r.st]));
 const malformed=structuredClone(next);malformed.live.ratingSet=2;assert.throws(()=>cleanManager(malformed,p));
});

test('calibrated Five new lineups assign best global positions; do not turn Tatum into PG or White into PF',()=>{
 const m=newManager(123,p.teams.findIndex(t=>t.id==='BOS'),p),line=m.lineup.map(id=>m.roster.find(q=>q.id===id));
 assert.equal(new Set(m.lineup).size,5);assert.equal(line[0].pos,'PG');assert.equal(line[1].pos,'SG');assert(line.slice(2,4).some(q=>q.name==='Jayson Tatum'));assert(['SF','PF','C'].includes(line[3].pos));assert.equal(line[4].pos,'C');
 const tired=structuredClone(m.roster);const pg=tired.find(q=>q.id===line[0].id);pg.injury=5;
 const fresh=bestLine(tired,p);assert(!fresh.includes(pg.id));assert.equal(new Set(fresh).size,5);
 // Every league team has unique lineup IDs, and exact position where it can
 // use all five without injury/fitness constraints.
 for(let i=0;i<p.teams.length;i++){
  const team=newManager(123,i,p),picked=team.lineup.map(id=>team.roster.find(q=>q.id===id));
  assert.equal(new Set(team.lineup).size,5);
  if(new Set(team.roster.map(q=>q.pos)).size===5)assert.deepEqual(picked.map(q=>q.pos),['PG','SG','SF','PF','C']);
 }
});

test('progressed save AI transfers preserve the exact previous seeded roster permutations while applying ratings',()=>{
 const before=legacyFiveStockPack(p);let changed=0;
 for(const seed of [12,94,688])for(const year of [1,3,6])for(const depth of [false,true]){
  const old={...newManager(seed,0,before),year,depth},previous=worldAt(old,before),next=worldAt(old,p);
  assert.deepEqual(next.moves,previous.moves);
  assert.deepEqual(next.rosters.map(team=>team.map(q=>q.id)),previous.rosters.map(team=>team.map(q=>q.id)));
  for(const [i,team] of next.rosters.entries())for(const [j,q] of team.entries())if(q.ovr!==previous.rosters[i][j].ovr)changed++;
 }
 assert(changed>0);
});

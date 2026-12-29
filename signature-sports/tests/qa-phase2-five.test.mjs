import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPack } from './helpers.mjs';
import * as G from '../core/five/game.mjs';
import { step,DT } from '../core/five/play.mjs';
import { bonusAt,worldY } from '../core/five/fullcourt.mjs';
import { botInput,BOTS,newMind } from '../core/five/bot.mjs';
import {makeRng} from '../core/rng.mjs';
const P=loadPack();
const fresh=()=>({...G.newGame({us:0,them:1,len:1,seed:7},P),tipPending:false});
function play(m){const s=G.open(m,P),mind=newMind(),r=makeRng(m.turn+5);let i=0;
 while(!s.out&&++i<12000){const inp=botInput(s,BOTS.normal,r,mind,DT);if(s.phase==='inbound'&&s.restart?.phase==='ready')inp.pass=1;step(s,inp);}
 assert(s.out,'possession failed');return s;
}
test('phase2 full-court world positions preserved across actual possession and opposite attack',()=>{
 let m=fresh(),checked=0,opposite=false,sawInbound=false;
 for(let i=0;i<16&&m.phase==='play';i++){
  const s=play(m),n=G.commit(m,s.out,s.gameUsed,P);assert(s.fullCourt);assert(s.out.court);
  if(n.phase!=='play')break;
  const t=G.open(n,P);opposite ||= t.attackTeam!==s.attackTeam;sawInbound ||= t.phase==='inbound';
  for(const a of [...t.off,...t.def]){
   const team=a.team?1-t.attackTeam:t.attackTeam,prior=n.court.teams[team].find(x=>x.key===a.key)||n.court.teams[team].find(x=>x.slot===a.slot);
   assert(prior);assert(Math.hypot(a.x-prior.x,worldY(t.attackTeam,a.y)-prior.y)<1e-6);checked++;
  }
  assert.deepEqual(G.cleanGame(n,P).court,n.court);m=n;
 }
 assert(checked>=20&&opposite&&sawInbound,{checked,opposite,sawInbound});
});
test('phase2 team foul bonus threshold, late-period threshold and overtime',()=>{
 const m={...fresh(),poss:0};
 const ask=(part,teamFouls,lateFouls,left)=>bonusAt(G.open({...m,part,left,teamFouls:[0,teamFouls],lateFouls:[0,lateFouls]},P));
 assert(!ask(0,3,0,40));assert(ask(0,4,0,40));assert(!ask(0,1,0,10));assert(ask(0,1,1,9));assert(!ask(4,2,0,30));assert(ask(4,3,0,30));
});
test('phase2 non-shooting common foul retains ball, bonus executes FT with stopped clock',()=>{
 for(const bonus of [false,true]){
  const m={...fresh(),poss:1,teamFouls:[bonus?4:0,0]},s=G.open(m,P),a=s.off[0],d=s.def[0];
  Object.assign(a,{x:0,y:5,vx:0,vy:0});Object.assign(d,{x:.45,y:5,vx:0,vy:0,stealCool:0,stun:0,jump:-1});
  let calls=0;s.rng.chance=()=>++calls>1;step(s,{steal:true,mx:0,my:0});
  const foul=s.out??s.result;assert.equal(foul.kind,'foul');assert.equal(foul.fta,bonus?2:0);assert.equal(foul.retain,!bonus);
  const used=s.gameUsed;
  if(bonus){for(let i=0;i<1200&&!s.out;i++)step(s,{});assert(s.out);assert.equal(s.gameUsed,used,'dead-ball FT ran game clock');}
  const n=G.commit(m,s.out,s.gameUsed,P);assert.equal(n.teamFouls[0],bonus?5:1);assert.equal(n.score[1],bonus?2:0);assert.deepEqual(G.cleanGame(n,P).teamFouls,n.teamFouls);
 }
});
test('phase2 inbound physical retrieval/walk stops clock until pass catches',()=>{
 let m=fresh(),s;
 for(let i=0;i<20;i++){s=play(m);m=G.commit(m,s.out,s.gameUsed,P);if(m.phase!=='play')m=G.resume(m);if(m.court?.restart==='inbound')break;}
 assert.equal(m.court.restart,'inbound');s=G.open(m,P);assert.equal(s.phase,'inbound');const a=s.off[0],x=a.x,y=a.y;
 for(let i=0;i<300&&!s.out&&s.phase==='inbound';i++){step(s,{});assert.equal(s.gameUsed,0);}
 assert(Math.hypot(a.x-x,a.y-y)>.1,'inbound retrieval was not animated');assert.equal(s.gameUsed,0);
});
test('phase2 8-second count and returning frontcourt possession produce turnovers',()=>{
 const s=G.open({...fresh(),poss:0},P);Object.assign(s.off[0],{x:0,y:21,vx:0,vy:0});s.frontEstablished=false;s.backcourt=.01;step(s,{});assert.equal(s.out.kind,'eightSeconds');assert.equal(s.out.court.team,1);
 const t=G.open({...fresh(),poss:0},P);Object.assign(t.off[0],{x:0,y:15.5,vx:0,vy:0});t.frontEstablished=true;step(t,{});assert.equal(t.out.kind,'backcourt');assert.equal(t.out.court.team,1);
});
test('phase2 emergency lineup remains valid when foul-out energy penalties make every lineup negative',()=>{
 const team=P.teams[0],line=G.bestFive(team,P,()=>-1000);assert(Array.isArray(line));assert.equal(line.length,5);assert.equal(new Set(line).size,5);assert(line.every(i=>Number.isInteger(i)&&i>=0&&i<team.players.length));
});
test('phase2 full regulation calibration is isolated from compressed game modes',()=>{
 for(const len of P.sport.match.lengths){const m=G.newGame({us:0,them:1,len,seed:7},P),s=G.open(m,P);assert.equal(s.regulation,len===12);assert.equal(s.clock,24);assert.equal(G.open(G.cleanGame(m,P),P).regulation,len===12);}
});
test('phase2 save checkpoint preserves prior result metadata and validates legacy/new result types',()=>{
 const m=fresh(),s=play(m),n=G.commit(m,s.out,s.gameUsed,P),clean=G.cleanGame(JSON.parse(JSON.stringify(n)),P);
 assert.deepEqual(clean.last,n.last);const a=G.open(n,P),b=G.open(clean,P);assert.deepEqual(a.off,b.off);assert.deepEqual(a.def,b.def);assert.equal(a.clock,b.clock);assert.deepEqual(a.restart,b.restart);
 const legacy={...m};delete legacy.last;assert.equal(G.cleanGame(legacy,P).last,null);
 for(const kind of ['make','miss','block','foul','strip','intercept','steal','clock','turnover','backcourt','eightSeconds','inboundClock']){const last={t:0,kind,pts:kind==='make'?3:0,key:-1};assert.deepEqual(G.cleanGame({...m,last},P).last,last);}
 for(const last of [{t:2,kind:'make',pts:3,key:0},{t:0,kind:'unknown',pts:3,key:0},{t:0,kind:'make',pts:5,key:0},{t:0,kind:'make',pts:3,key:999}]) assert.throws(()=>G.cleanGame({...m,last},P),/경기 형식/);
});

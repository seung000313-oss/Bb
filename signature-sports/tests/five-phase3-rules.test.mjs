import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPack } from './helpers.mjs';
import * as G from '../core/five/game.mjs';
import { step,DT,ballPos,chargeContact } from '../core/five/play.mjs';
import { worldY } from '../core/five/fullcourt.mjs';
const P=loadPack(),fresh=()=>G.newGame({us:0,them:1,len:1,seed:25},P);
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
test('opening actual jump ball: legal spacing, physical toss and tap, clock/owner/next frame continuity',()=>{
 for(const side of [0,1]){
  const m={...fresh(),poss:side},s=G.open(m,P);assert.equal(s.phase,'tip');assert.equal(s.holder,-1);
  const groups=[s.off,s.def];for(let k=0;k<2;k++)for(const p of groups[k])if(p.id!==s.tip.jumpers[k])assert(gap(p,{x:0,y:14})>1.83);
  const all=[...s.off,...s.def];for(let i=0;i<10;i++)for(let j=i+1;j<10;j++)assert(gap(all[i],all[j])>=1.03);
  let maxZ=0,tip=0,catchCount=0,jump=0;
  for(let i=0;i<150&&!s.out;i++){step(s,{tip:s.tip.t>=.76&&s.tip.t<.80});maxZ=Math.max(maxZ,ballPos(s).z);if(!s.tip.tapped)assert.equal(s.gameUsed,0);for(const e of s.events){tip+=e.type==='tipTap';catchCount+=e.type==='tipCatch';jump+=e.type==='tipJump';}}
  assert.equal(tip,1);assert.equal(catchCount,1);assert.equal(jump,2);assert(maxZ>3);assert(s.gameUsed>.3&&s.gameUsed<.5);
  assert.equal(s.out.kind,'tip');assert.equal(s.out.court.restart,'live');assert.equal(s.out.court.key,s.out.tipKey);
  const n=G.commit(m,s.out,s.gameUsed,P);assert.equal(n.first,s.out.tipTeam);assert.equal(n.poss,s.out.tipTeam);assert.equal(n.tipPending,false);assert.deepEqual(n.score,[0,0]);assert.deepEqual(n.pl,{});assert(n.left<m.left);
  const t=G.open(G.cleanGame(n,P),P);assert.equal(t.phase,'live');assert.equal(t.off[0].key,s.out.tipKey);
  for(const a of [...t.off,...t.def]){const team=a.team?1-t.attackTeam:t.attackTeam,old=n.court.teams[team].find(q=>q.key===a.key);assert(gap({x:a.x,y:worldY(t.attackTeam,a.y)},old)<1e-7);}
 }
});
test('quarter possession sequence and overtime tip follow opening jump winner',()=>{
 let m={...fresh(),tipPending:false,first:1,poss:1};const stop={pts:0,kind:'clock',key:m.line[1][0],help:-1,stop:-1};
 for(const [part,poss] of [[1,0],[2,0],[3,1],[4,1]]){m=G.commit({...m,left:1},stop,1,P);assert.equal(m.part,part);assert.equal(m.poss,poss);assert.equal(m.tipPending,part===4);if(part<4){assert.equal(m.court.restart,'inbound');assert(m.court.at.y<0||m.court.at.y>28);assert.equal(G.open(G.resume(m),P).phase,'inbound');}m=G.resume(m);}
 assert.equal(G.open(m,P).phase,'tip');
});
test('offensive charge only against planted defender outside restricted area, personal foul without bonus FT',()=>{
 const m={...fresh(),tipPending:false,poss:0,teamFouls:[4,4]},s=G.open(m,P),a=s.off[0],d=s.def[3];
 for(const p of s.def)Object.assign(p,{x:6,y:10,vx:0,vy:0});
 Object.assign(a,{x:0,y:6,vx:0,vy:-5,burst:.24,bx:0,by:-1,burstScale:1,cool:1});Object.assign(d,{x:0,y:5.36,vx:0,vy:0,plantedFor:.4,jump:-1,stun:0});
 assert(chargeContact(s,a,d));d.jump=.1;assert(!chargeContact(s,a,d));d.jump=-1;d.plantedFor=.1;assert(!chargeContact(s,a,d));d.plantedFor=.4;d.y=2.1;a.y=2.7;assert(!chargeContact(s,a,d));d.y=5.36;a.y=6;
 step(s,{mx:0,my:-1});assert.equal(s.out?.kind,'charge');const n=G.commit(m,s.out,s.gameUsed,P);assert.equal(n.poss,1);assert.equal(n.pl[`0-${a.key}`][11],1);assert.equal(s.out.fta,0);assert.deepEqual(n.teamFouls,[4,4]);
});
function foulReady(){
 const m={...fresh(),tipPending:false,poss:0},s=G.open(m,P,{manualFreeThrows:true}),a=s.off[0],d=s.def[0];
 Object.assign(a,{x:0,y:6});Object.assign(d,{x:.3,y:6});step(s,{shoot:true});s.shot.t=s.shot.ideal;Object.assign(d,{x:a.x+.45,y:a.y,jump:.2});s.rng.chance=()=>true;step(s,{});
 for(let i=0;i<1200&&s.phase!=='ftAim';i++)step(s,{});assert.equal(s.phase,'ftAim');return {m,s};
}
test('manual FT release grade changes actual attempt and score, missed final rebound, stopped game clock',()=>{
 const {m,s}=foulReady(),used=s.gameUsed;let releases=0;
 for(let n=0;n<2400&&!s.out;n++){
   const aim=s.phase==='ftAim';s.rng.chance=(p)=>s.phase==='ftAim'?p>.80:false;
   step(s,aim?{ft:s.ftAt===0?s.ftAim.hold<.55:s.ftAim.hold<.04}:{});
   for(const e of s.events)if(e.type==='ftRelease')releases++;
   if(!['rebound','dead'].includes(s.phase))assert.equal(s.gameUsed,used);
 }
 assert(s.out);assert.equal(releases,s.out.fta);assert(s.out.ftm<s.out.fta);assert.equal(s.out.lastFtMade,false);assert([0,1].includes(s.out.reboundTeam)||s.out.outOfBounds);
 const n=G.commit(m,s.out,s.gameUsed,P),row=n.pl[`0-${s.out.key}`];assert.equal(row[10],s.out.fta);assert.equal(row[9],s.out.ftm);assert.equal(n.score[0],s.out.pts);
});

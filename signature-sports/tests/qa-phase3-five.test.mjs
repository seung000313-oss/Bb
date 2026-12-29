import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPack} from './helpers.mjs';
import * as G from '../core/five/game.mjs';
import {step,DT,chargeContact} from '../core/five/play.mjs';
import {worldY} from '../core/five/fullcourt.mjs';
const P=loadPack();
const newGame=seed=>G.newGame({us:0,them:1,len:1,seed},P);
function tip(seed,press=true){
 const m=newGame(seed),s=G.open(m,P);assert.equal(s.phase,'tip');assert.equal(s.holder,-1);assert(m.tipPending);assert.equal(s.clock,24);
 const events=[];let peak=s.tip.ball.z,frames=0;
 while(!s.out&&frames++<180){
  step(s,{tip:press&&s.tip.t>=.74&&s.tip.t<.79});
  events.push(...s.events.map(e=>e.type));peak=Math.max(peak,s.tip.ball.z);
  if(!s.tip.tapped)assert.equal(s.gameUsed,0,'game clock started before tip contact');
 }
 assert(s.out,'jump ball never resolved');assert.equal(s.out.kind,'tip');assert(peak>3.3);assert(events.includes('tipToss')&&events.includes('tipTap')&&events.includes('tipCatch'));assert.equal(s.clock,24);
 const n=G.commit(m,s.out,s.gameUsed,P);assert(!n.tipPending);assert.equal(n.first,s.out.tipTeam);assert.equal(n.poss,s.out.tipTeam);assert.deepEqual(n.pl,{});assert.deepEqual(n.score,[0,0]);assert.equal(n.court.key,s.out.tipKey);assert(n.left<60&&n.left>=59.4);
 const re=G.open(G.cleanGame(n,P),P);assert.equal(re.phase,'live');assert.equal(re.off[0].key,s.out.tipKey);assert.equal(re.holder,0);assert.equal(re.clock,24);
 for(const a of [...re.off,...re.def]){const team=a.team?1-re.attackTeam:re.attackTeam,q=n.court.teams[team].find(x=>x.key===a.key);assert(q);assert(Math.hypot(q.x-a.x,q.y-worldY(re.attackTeam,a.y))<1e-6);}
 return n.poss;
}
test('Phase3 real tip-toss, two jumpers, tap/catch, legal clock, stable-world receiver, old save migration',()=>{
 const m=newGame(123);delete m.tipPending;const clean=G.cleanGame(m,P);assert.equal(clean.tipPending,false);assert.notEqual(G.open(clean,P).phase,'tip');
 const results=Array.from({length:40},(_,i)=>tip(i*7919+7));assert(results.includes(0)&&results.includes(1));
});
test('Phase3 direct jump timing is meaningful; assisted late tap not identical to timed input',()=>{
 let timed=0,late=0;for(let i=0;i<60;i++){timed+=+(tip(991*i+3,true)===0);late+=+(tip(991*i+3,false)===0);}
 assert(timed>late,{timed,late});
});
function manualFoul(seed=41){
 const m={...newGame(seed),tipPending:false,poss:0},s=G.open(m,P,{manualFreeThrows:true}),a=s.off[0],d=s.def[0];
 Object.assign(a,{x:0,y:6,vx:0,vy:0});Object.assign(d,{x:.3,y:6,vx:0,vy:0});
 step(s,{shoot:true});s.shot.t=s.shot.ideal;Object.assign(d,{x:a.x+.45,y:a.y,jump:.2});s.rng.chance=()=>true;step(s,{});
 for(let i=0;i<1200&&s.phase!=='ftAim';i++)step(s,{});
 assert.equal(s.phase,'ftAim');return {m,s};
}
test('Phase3 manual FT timing changes real result; no-input timeout retains original precomputed attempts',()=>{
 function play(mode){
  const {m,s}=manualFoul(),pre=[...s.ft],before=s.gameUsed,grades=[];let releases=0;
  for(let i=0;i<2500&&!s.out;i++){
   const aim=s.phase==='ftAim';s.rng.chance=p=>p>.7;
   step(s,aim&&mode!=='auto'?{ft:s.ftAim.hold<(mode==='good'?.55:.05)}:{});
   if(!['rebound','dead'].includes(s.phase))assert.equal(s.gameUsed,before,'dead-ball clock moved');
   for(const e of s.events)if(e.type==='ftRelease'){grades.push(e.grade);releases++;}
  }
  assert(s.out);const n=G.commit(m,s.out,s.gameUsed,P),r=n.pl['0-'+s.out.key];assert.equal(r[9],s.out.ftm);assert.equal(r[10],s.out.fta);assert.equal(r[0],s.out.pts);
  if(mode==='auto'){assert.deepEqual(s.ft,pre);assert.equal(releases,0);}else{assert.equal(releases,s.out.fta);assert(grades.length>0);}
  return {made:s.out.ftm,grades};
 }
 const good=play('good'),poor=play('poor');play('auto');assert(good.made>poor.made,JSON.stringify({good,poor}));
});
test('Phase3 grounded wall charge is state-specific, counts offensive PF only',()=>{
 const m={...newGame(53),tipPending:false,poss:0,teamFouls:[4,4]},s=G.open(m,P),a=s.off[0],d=s.def[2];
 for(const q of s.def)Object.assign(q,{x:6,y:11,vx:0,vy:0});
 Object.assign(a,{x:0,y:7,vx:0,vy:-5,burst:.3,bx:0,by:-1,burstScale:1,cool:1});Object.assign(d,{x:0,y:6.36,vx:0,vy:0,plantedFor:.4,jump:-1,stun:0});
 assert(chargeContact(s,a,d));d.vy=-2;assert(!chargeContact(s,a,d));d.vy=0;step(s,{my:-1});assert.equal(s.out.kind,'charge');assert.equal(s.out.fta,0);
 const n=G.commit(m,s.out,s.gameUsed,P);assert.equal(n.poss,1);assert.deepEqual(n.teamFouls,m.teamFouls);assert.equal(n.pl['0-'+a.key][11],1);assert.equal(n.score[0],0);
});
test('Phase3 quarter inbound at correct opponent baseline; overtime reopens actual tip',()=>{
 for(const first of [0,1]){
  let m={...newGame(3),first,poss:first,tipPending:false};
  for(const [part,expected] of [[1,1-first],[2,1-first],[3,first],[4,first]]){
   const out={pts:0,kind:'clock',key:m.line[m.poss][0],help:-1,stop:-1};
   m=G.commit({...m,left:1},out,1,P);assert.equal(m.part,part);assert.equal(m.poss,expected);m=G.resume(m);const s=G.open(m,P);
   if(part===4){assert(m.tipPending);assert.equal(s.phase,'tip');}
   else {assert(m.court&&m.court.restart==='inbound');assert.equal(s.phase,'inbound');assert(Math.abs(m.court.at.y-(expected?0:28))<.6);}
  }
 }
});

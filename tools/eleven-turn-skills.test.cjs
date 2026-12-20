'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../sports/eleven/r17/core.js');
const E=globalThis.SF11Core;
function game(skill='marseille', seed=19){
 const team={players:Array.from({length:11},(_,i)=>({id:'legend-'+i,name:'Legend '+i,legendSkill:i===9?skill:null,control:80,speed:81,def:82}))};
 const s=E.create({home:team,away:{},seed});s.exempt=null;s.restartGate=null;
 const p=s.p[s.selected],q=s.byTeam[1][1];
 for(const z of s.p)Object.assign(z,{x:z.t?80:15,y:z.role==='GK'?34:z.i%2?3:65,wait:90,vx:0,vy:0});
 Object.assign(p,{x:51,y:34,vx:3,vy:0,fx:1,fy:0,wait:0});
 Object.assign(s.ball,{owner:p.i,x:51.55,y:34,z:.11,last:0});
 return {s,p,q};
}
const tick=(s,n=1)=>{while(n--)E.tick(s,E.dt)};
test('turns have distinct trajectories, re-entry and finite contiguous ball poses',()=>{
 for(const name of ['marseille','cruyff']){
  const {s,p}=game(name); E.command(s,'skillDribble',{x:1,y:0},.58,{actor:p.i});tick(s);
  assert.equal(p.dMove.kind,name); const a=p.dMove,pose=[];
  let cut=false,twoSoles=false,fake=false,last=[s.ball.x,s.ball.y,s.ball.z];
  while(s.play<a.until+.10){
   const k=E.turnPose(p,s.play);if(k)pose.push(k);
   if(s.ball.x-p.x<-.36)cut=true;if(s.ball.x-p.x>.61)fake=true;
   assert.equal(s.ball.owner,p.i,'ownership not forced elsewhere in isolation');
   const next=[s.ball.x,s.ball.y,s.ball.z];assert(next.every(Number.isFinite));
   assert(Math.hypot(next[0]-last[0],next[1]-last[1])<.24,'no ball snap to next pose');last=next;tick(s);
  }
  twoSoles=new Set(pose.filter(k=>k.reach>.60).map(k=>k.foot)).size===2;
  assert(cut);
  if(name==='marseille'){assert(twoSoles);assert(Math.abs(pose.at(-1).angle-pose[0].angle)>6.1);assert(p.x>52)}
  else{assert(fake);assert(!twoSoles);assert(Math.abs(pose.at(-1).angle-pose[0].angle)>2);assert(Math.abs(p.y-34)>.40)}
  assert.equal(E.turnPose(p,s.play),null);assert(s.ball.z<.23);
 }
});
test('invalid roster values, keepers, restart, cooldown and boundaries are not eligible',()=>{
 assert.equal(E.skillOf({uid:'none',role:'ST',legendSkill:'constructor'}),null);
 assert.equal(E.skillOf({uid:'none',role:'GK',job:'ST',legendSkill:'cruyff'}),null);
 const {s,p}=game();s.exempt={id:p.i,name:'킥오프'};
 E.command(s,'skillDribble',{x:1,y:0},.58,{actor:p.i});tick(s);assert.equal(p.dMove,null);
 s.exempt=null;p.x=s.field.F-1;E.command(s,'skillDribble',{x:1,y:0},.58);tick(s);assert.equal(p.dMove,null);
 p.x=51;s.ball.x=51.5;
 E.command(s,'skillDribble',{x:1,y:0},.58);tick(s);const a=p.dMove;
 E.command(s,'skillDribble',{x:1,y:0},.58);tick(s);
 assert.equal(p.dMove,a,'cooldown');
});
test('pass input during heel drag follows after the foot has released',()=>{
 const {s,p}=game();E.command(s,'skillDribble',{x:1,y:0},.58);tick(s,9);
 E.command(s,'pass',{x:1,y:0},.55);tick(s,8);assert.equal(s.ball.owner,p.i);
 tick(s,48);assert(s.stats[0].passes>0,'early button should not be discarded');
});
test('controlled defensive regain opens a short, non-immune protection window',()=>{
 const retrieve=seed=>{
   const {s,p,q}=game('marseille',seed);Object.assign(p,{x:51,y:34,vx:0,vy:0,wait:0,hold:.5});
   Object.assign(q,{x:52.20,y:34,vx:0,vy:0,fx:-1,fy:0,wait:90,hold:.55});
   Object.assign(s.ball,{owner:q.i,x:52,y:34,last:1});s.rng=()=>.12;
   E.command(s,'tackle');tick(s,1);
   assert.equal(s.ball.owner,p.i);assert(p.recoveryUntil>s.play+.60);
   return {s,p,q};
 };
 function chance(active,roll){
   const {s,p,q}=retrieve(17);s.play=.46;p.hold=.52;p.vx=p.vy=0;p.x=51;p.y=34;
   q.x=52.23;q.y=34;q.vx=q.vy=0;q.wait=0;q.fx=-1;q.fy=0;s.rng=()=>roll;
   if(!active)p.recoveryUntil=0;
   tick(s);return s.ball.owner===q.i;
 }
 const old=Array.from({length:100},(_,i)=>chance(false,i/100)).filter(Boolean).length;
 const updated=Array.from({length:100},(_,i)=>chance(true,i/100)).filter(Boolean).length;
 assert(updated>0&&old>updated,{old,updated});
 assert.equal(chance(true,0),true,'does not make the user invincible');
});

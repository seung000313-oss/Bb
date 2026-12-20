'use strict';
const assert=require('node:assert/strict');
require(process.env.XI_CORE||'../sports/eleven/r17/core.js');
const E=SF11Core,tick=(s,n)=>{for(let i=0;i<n;i++)E.tick(s,E.dt)};
function place({poss=0,seed=29,auto=false,style}={}){
 const s=E.create({seed,autoHome:auto});s.restartGate=null;s.exempt=null;
 const actor=s.p[s.selected],opp=s.p[s.N+1];
 for(const p of s.p)if(p!==actor&&p!==opp){p.x=p.t?82:15;p.y=p.i%2?1:67;p.wait=2}
 const r=poss===0?actor:opp,d=poss===0?opp:actor;
 Object.assign(r,{x:52.5,y:34,vx:0,vy:0,fx:1,fy:0,wait:poss?2:0,hold:.52,balance:76,uid:style});
 Object.assign(d,{x:poss?51.4:53.6,y:34,vx:0,vy:0,fx:poss?1:-1,fy:0,wait:0,def:76});
 Object.assign(s.ball,{x:r.x+.4,y:r.y,owner:r.i,last:r.t});
 return {s,actor,opp};
}
function tackles(poss,auto=false){
 let steals=0;
 for(let seed=1;seed<=200;seed++){
  const {s}=place({poss,seed,auto});
  if(poss)E.command(s,'tackle');tick(s,1);
  if(s.stats[1-poss].tackles)steals++;
 }
 return steals;
}
function sprint(test){
 const {s,actor,opp}=place();
 opp.x=91;opp.y=54;opp.wait=100;
 E.setStick(s,1,0,test);tick(s,64);
 return +actor.vx.toFixed(3);
}
function move(type,style){
 const {s,actor,opp}=place({style});opp.x=91;opp.y=54;opp.wait=3;
 E.command(s,type,{x:1,y:0},.58,{actor:actor.i});
 tick(s,1);const launch=s.ball.vx;
 const kind=actor.dMove?.kind;
 tick(s,150);
 return {kind,dist:+(actor.x-52.5).toFixed(3),launch,ballX:s.ball.x,owner:s.ball.owner,last:s.last?.kind,regathered:s.ball.owner===actor.i,logs:s.log.filter(e=>e.kind==='skill'||e.kind==='knock').length};
}
const report={humanTackles:tackles(1),cpuSteals:tackles(0),autoSteals:tackles(0,true),run:sprint(false),sprint:sprint(true),
 knock:move('knockOn'),phantom:move('skillDribble','Q113704154'),lob:move('skillDribble','Q59209505'),
 scissors:move('skillDribble','Q28973866'),ordinary:move('skillDribble','unlisted')};
console.log(JSON.stringify(report,null,2));
assert.equal(report.knock.kind,'knock');
for(const [key,kind] of [['phantom','phantom'],['lob','flickLob'],['scissors','scissors']]){
 assert.equal(report[key].kind,kind);assert.equal(report[key].logs,1);
}
assert.equal(report.ordinary.logs,0);
if(!process.env.XI_CORE){
 assert(report.humanTackles>130&&report.cpuSteals<100);
 assert(report.sprint/report.run>=1.27);
 assert(report.knock.dist>2&&report.knock.regathered&&report.knock.logs===1);
 assert(report.lob.regathered&&report.lob.dist>2);
 const {s,actor,opp}=place({style:'Q113704154'});
 s.exempt={id:actor.i,name:'코너킥'};E.command(s,'skillDribble',{x:1,y:0});tick(s,1);
 assert.equal(actor.dMove,null,'restart is ineligible');
 s.exempt=null;s.ball.owner=opp.i;E.command(s,'skillDribble',{x:1,y:0});tick(s,1);
 assert.equal(actor.dMove,null,'opposing possession is ineligible');
 s.ball.owner=actor.i;actor.wait=0;opp.x=actor.x+2.27;opp.y=actor.y;opp.wait=0;
 E.command(s,'knockOn',{x:1,y:0});E.command(s,'knockOn',{x:1,y:0});tick(s,46);
 assert.equal(s.log.filter(e=>e.kind==='knock').length,1,'one knock-on despite repeat input');
 assert.equal(s.ball.owner,opp.i,'the opponent can cut a knock-on');
}

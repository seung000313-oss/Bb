'use strict';
const assert=require('node:assert/strict');
require(process.env.XI_CORE||'../sports/eleven/r17/core.js');
const E=SF11Core,base=Boolean(process.env.XI_CORE),tick=(s,n)=>{for(let i=0;i<n;i++)E.tick(s,E.dt)};
function open(opts={}){
 const s=E.create(opts);s.exempt=null;s.restartGate=null;s.selected=s.kickoff;
 for(const p of s.p){p.x=p.t?s.field.F-5:5;p.y=p.role==='GK'?s.field.Y:(p.i%2?1:s.field.H-1);p.vx=p.vy=0;p.wait=100;}
 return s;
}
function rate(attr){
 const s=open({home:{players:Array.from({length:11},(_,i)=>i===9?{speed:78,accel:attr,physical:72,balance:73}: {})}});
 const p=s.p[s.selected];Object.assign(p,{x:45,y:34,vx:0,vy:0,wait:0});
 s.ball.owner=p.i;s.ball.last=0;
 E.setStick(s,1,0);let n;
 for(let i=1;i<=200;i++){tick(s,1);if(n===undefined&&p.vx>=4)n=i}
 return {to4:+(n*E.dt*1000).toFixed(3),top:+p.vx.toFixed(3)};
}
function impact(physical,balance,both=false){
 const s=open({home:{players:Array.from({length:11},(_,i)=>i===9?{speed:78,accel:72,physical,balance}: {})},
  away:{players:[{}, {physical:both?94:72,balance:73}]}});
 const p=s.p[s.selected],q=s.p[s.N+1];
 Object.assign(p,{x:48.6,y:34,vx:3.9,vy:0,fx:1,fy:0});
 Object.assign(q,{x:49.40,y:34,vx:-3.9,vy:0,fx:-1,fy:0});
 s.ball.owner=p.i;s.ball.last=0;
 E.setStick(s,1,0);tick(s,1);
 return {shift:+(p.x-48.6-3.9*E.dt).toFixed(4),stumble:p.stumble||0,fall:p.fall||0};
}
function keeper(mode,condition,t=0){
 const s=open({mode});const {F,Y}=s.field, p=s.byTeam[t][0],own=t?F:0,side=t?-1:1;
 p.x=own+side*(mode==='street'?4.4:13.0);p.y=Y;
 const far=condition==='far',shot=condition==='shot',rush=condition==='rush',
  dx=mode==='street'?4.5:5.6;
 Object.assign(s.ball,{owner:null,tag:shot?'shot':null,target:null,last:1-t, x:p.x+side*(far||rush?dx:mode==='street'?1.7:2.35),y:p.y+.2,z:.11,
  vx:shot?-side*12:far||rush?side*4:0,vy:0,vz:0,second:{at:-1.42,kind:'block',from:9},kickAt:-.6});
 if(rush)s.keeperRush=3;
 const start=p.x;tick(s,condition==='near'?15:30);
 return {shift:+((p.x-start)*side).toFixed(4),dist:+Math.abs(p.x-own).toFixed(4),owner:s.ball.owner};
}
const fastest=rate(95),slowest=rate(50),strong=impact(95,73),weak=impact(50,73),balanced=impact(60,95,true),unbalanced=impact(60,50,true);
const report={fastest,slowest,strong,weak,balanced,unbalanced,
 xiFar:keeper('friendly','far'),xiAwayFar:keeper('friendly','far',1),smallFar:keeper('street','far'),
 near:keeper('friendly','near'),nearSmall:keeper('street','near'),shot:keeper('friendly','shot'),rush:keeper('friendly','rush')};
console.log(JSON.stringify(report,null,2));
if(!base){
 assert(E.physicsAttributes);
 const authored={id:'x',accel:88,physical:57,balance:91,speed:66,control:43};
 assert.deepEqual(E.physicsAttributes(authored),{accel:88,physical:57,balance:91});
 assert.deepEqual(E.physicsAttributes({accel:120,physical:-1,balance:99}),{accel:97,physical:45,balance:97});
 assert(fastest.to4<slowest.to4&&Math.abs(fastest.top-slowest.top)<.012);
 assert(strong.shift>weak.shift&&unbalanced.stumble>balanced.stumble&&unbalanced.fall>balanced.fall);
 assert(report.xiFar.shift<-.3&&report.xiAwayFar.shift<-.3&&report.smallFar.shift<-.3);
 assert(report.near.shift>.05&&report.nearSmall.shift>.05);
 assert(report.rush.shift>0);
 assert(report.shot.owner===0,'reachable shot still caught');
}

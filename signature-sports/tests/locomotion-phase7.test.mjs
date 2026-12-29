import test from 'node:test';
import assert from 'node:assert/strict';
import {MOTION_TIERS,statResponse,movementRatings,motionResponse,integrateMotion} from '../core/locomotion.mjs';
import {fiveData,elevenData,flat,side11} from './helpers.mjs';
import {createPlay,step as stepFive} from '../core/five/play.mjs';
import {createMatch,step as stepEleven} from '../core/eleven/match.mjs';
const T5=fiveData().tuning,T11=elevenData().tuning;
const speed=p=>Math.hypot(p.vx,p.vy),rank=(n,sport)=>({r:{speed:n,acceleration:n,balance:80,physical:80,dribble:80,handle:80,defense:80,rebound:80,power:80},h:sport==='five'?198:180,vx:0,vy:0});
const run=(sport,n,hz=60)=>{
 const p=rank(n,sport),dt=1/hz,base=sport==='five'?17:15;let x=0,first=0;for(let t=0;t<1.4-dt/2;t+=dt){const q=integrateMotion(p,8,0,base,dt,sport);x+=q.x;if(!first&&p.vx>=7.999999)first=t+dt;}
 let stop=0,st=0;while(p.vx>1e-10&&st<3){const q=integrateMotion(p,0,0,base,dt,sport);stop+=q.x;st+=dt;}
 return {x,first,stop,st};
};
test('log stat response has each explicit threshold jump, concave within tier and bounded at extremes',()=>{
 assert.equal(statResponse(80),1);assert.equal(statResponse(19),statResponse(20));assert.equal(statResponse(100),statResponse(99));
 for(const [n,bump] of MOTION_TIERS){assert(statResponse(n)-statResponse(n-1)>bump);assert(statResponse(n)-statResponse(n-1)>4*(statResponse(n-1)-statResponse(n-2)));}
 for(let n=21;n<=99;n++)assert(statResponse(n)>statResponse(n-1));
 assert(statResponse(74)-statResponse(73)>statResponse(78)-statResponse(77));assert(statResponse(95)>1.17);
});
test('both sports accelerate/decelerate monotonically, threshold response is tactile, 30/60/120 integration equivalent',()=>{
 for(const sport of ['five','eleven']){
  for(const [n] of MOTION_TIERS){const a=run(sport,n-1),b=run(sport,n);assert(b.x>a.x&&b.stop<a.stop);assert((motionResponse(rank(n,sport),8,0,15,sport)/motionResponse(rank(n-1,sport),8,0,15,sport))-1>.036);}
  for(const n of [60,70,80,85,90,95,99]){const a=run(sport,n,30),b=run(sport,n,60),c=run(sport,n,120);assert(Math.abs(a.x-b.x)<1e-7&&Math.abs(b.x-c.x)<1e-7);assert(Math.abs(a.stop-b.stop)<1e-7&&Math.abs(b.stop-c.stop)<1e-7);assert(Math.abs(a.first-c.first)<=1/30+1e-8);}
 }
});
test('balance and height inertia affect turning and braking without exceeding target velocity',()=>{
 for(const sport of ['five','eleven']){
  const a=rank(90,sport),b=rank(90,sport);a.r.balance=60;b.r.balance=95;a.vx=b.vx=8;
  assert(motionResponse(b,-8,0,15,sport)>motionResponse(a,-8,0,15,sport));
  a.h+=20;assert(movementRatings(a,sport).mass>movementRatings(b,sport).mass);
  const old=a.vx;integrateMotion(a,-8,0,15,1/60,sport);assert(a.vx<old&&a.vx>0);for(let i=0;i<180;i++){integrateMotion(a,-8,0,15,1/60,sport);assert(speed(a)<=8+1e-8);}assert.equal(a.vx,-8);
 }
});
function actualFive(n,hz=60){
 const s=createPlay({side:'off',scene:{off:[[0,6],[-5,10],[5,10],[-6,2],[6,2]],moves:[],clock:24},off:Array.from({length:5},()=>flat(80)),def:Array.from({length:5},()=>flat(80)),team:false,seed:123,eff:{}},T5),a=s.off[0];
 a.r={...a.r,speed:n};for(const p of s.def){p.x=7;p.y=11;p.stun=10;}
 for(let i=0;i<Math.round(hz*.2);i++)stepFive(s,{mx:1,my:0},1/hz);return {s,a,v:speed(a)};
}
function actualEleven(n,offBall=false,hz=60){
 const s=createMatch({squads:[side11(80),side11(80)],levels:[T11.levels.normal,T11.levels.normal],mode:'clutch',star:9,kickoff:0,seed:12,clock:60},T11),a=s.p[9];s.set=null;s.tick=999;s.me=9;
 s.p.forEach((p,i)=>{p.x=i<11?-25:25;p.y=15+3*i;p.vx=p.vy=0;p.stun=2;});Object.assign(a,{x:0,y:50,stun:0,r:{...a.r,speed:80,acceleration:n,balance:80,physical:80}});
 if(offBall){const p=s.p[8];Object.assign(s.ball,{owner:p.id,last:p.id,to:-1,x:p.x,y:p.y,kind:'held'});}
 else Object.assign(s.ball,{owner:a.id,last:a.id,to:-1,x:a.x,y:a.y,kind:'held'});
 for(let i=0;i<Math.round(hz*.2);i++)stepEleven(s,{mx:1,my:0,a:false,b:false,c:false,to:-1},1/hz);return {s,a,v:speed(a)};
}
test('actual game control: every tier responds with greater initial velocity, off-ball release decelerates',()=>{
 for(const [n] of MOTION_TIERS){assert(actualFive(n).v>actualFive(n-1).v,`Five ${n}`);assert(actualEleven(n).v>actualEleven(n-1).v,`Eleven ${n}`);}
 for(const off of [false,true]){const {s,a,v}=actualEleven(95,off);assert(v>0);for(let i=0;i<30;i++)stepEleven(s,{mx:0,my:0,a:false,b:false,c:false,to:-1});assert(speed(a)<1e-8);}
 const {s,a}=actualFive(95);for(let i=0;i<30;i++)stepFive(s,{mx:0,my:0});assert(speed(a)<1e-8);
});

test('actual controlled straight launch agrees across 30, 60 and 120 steps/sec in isolated identical fixture',()=>{
 for(const run of [hz=>actualFive(90,hz),hz=>actualEleven(90,false,hz)]){const a=run(30),b=run(60),c=run(120);assert(Math.abs(a.a.x-b.a.x)<1e-7&&Math.abs(b.a.x-c.a.x)<1e-7);assert(Math.abs(a.v-b.v)<1e-7&&Math.abs(b.v-c.v)<1e-7);}
});

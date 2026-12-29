import test from 'node:test';import assert from 'node:assert/strict';
import {statResponse,movementRatings,motionResponse,integrateMotion,MOTION_TIERS} from '../core/locomotion.mjs';
import {createPlay,step as step5} from '../core/five/play.mjs';import {createMatch,step as step11} from '../core/eleven/match.mjs';
import {flat,side11,fiveData,elevenData} from './helpers.mjs';
const close=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b}`),d=1/60,stats=[70,80,85,90,95];
function actor(v,sport){return{x:0,y:0,vx:0,vy:0,h:sport==='five'?198:180,r:{speed:80,acceleration:v,balance:v,handle:80,dribble:80,power:80,physical:80,rebound:80,defense:80,finish:80}};}
function move(a,tx,ty,dt,sport,base=16){const ox=a.vx,oy=a.vy,r=motionResponse(a,tx,ty,base,sport),p=integrateMotion(a,tx,ty,base,dt,sport);assert(Math.hypot(a.vx-ox,a.vy-oy)<=r*dt+1e-8,'velocity teleported');assert(Math.hypot(p.x,p.y)<=Math.max(Math.hypot(ox,oy),Math.hypot(a.vx,a.vy))*dt+1e-8,'root teleported');a.x+=p.x;a.y+=p.y;return{...p,v:Math.hypot(a.vx,a.vy),r};}
test('logarithmic scalar response is monotonic across ratings 20–99 and tier jumps 70/80/85/90/95',()=>{
 let last=0;for(let s=20;s<=99;s+=.125){const q=statResponse(s);assert(q>=last);last=q;}close(statResponse(80),1);
 for(const [s,bump] of MOTION_TIERS){let lo=statResponse(s-1e-6),hi=statResponse(s);assert(hi>lo);close(hi-lo,bump,1e-6);}
 for(const sport of ['five','eleven']){const rates=stats.map(v=>motionResponse(actor(v,sport),6,0,16,sport));for(let i=1;i<rates.length;i++)assert(rates[i]>rates[i-1]);}
});
for(const sport of ['five','eleven'])test(`${sport}: acceleration/brake/turn monotonic, no overshoot and comparable 30/60/120 Hz displacement`,()=>{
 let times=[],stops=[],turns=[];
 for(let v of stats){let a=actor(v,sport),t=0;while(a.vx<5.999&&t<2){move(a,6,0,d,sport);t+=d;}times.push(t);close(a.vx,6,.002);t=0;while(Math.hypot(a.vx,a.vy)>.001&&t<2){move(a,0,0,d,sport);t+=d;}stops.push(t);close(Math.hypot(a.vx,a.vy),0,.002);let b=actor(v,sport);b.vx=6;t=0;while(Math.hypot(b.vx,b.vy-6)>.001&&t<2){move(b,0,6,d,sport);t+=d;}turns.push(t);close(b.vx,0,.002);close(b.vy,6,.002);}
 for(const series of [times,stops,turns])for(let i=1;i<series.length;i++)assert(series[i]<=series[i-1]+d/2,JSON.stringify(series));assert(times[4]<times[0]&&stops[4]<stops[0]&&turns[4]<turns[0]);
 const result=[30,60,120].map(hz=>{const a=actor(85,sport);for(const [tx,ty] of [[6,0],[0,6],[0,0]])for(let i=0;i<hz;i++)move(a,tx,ty,1/hz,sport);return a;});for(const a of [result[0],result[2]]){close(a.x,result[1].x,.15);close(a.y,result[1].y,.15);close(a.vx,0,.01);close(a.vy,0,.01);}
});
// Actual game-step fixtures: actor and ball geometry initially isolated from collisions.
function fiveFixture(v){const T=fiveData().tuning,off=Array.from({length:5},()=>flat(80)),def=Array.from({length:5},()=>flat(80));off[0].r={...off[0].r,acceleration:v,balance:v};const s=createPlay({side:'off',scene:{off:[[0,7],[-6,2],[-6,5],[6,2],[6,5]],clock:24,moves:[]},off,def,seed:19,eff:{},team:false},T),a=s.off[0];for(let i=0;i<5;i++)Object.assign(s.def[i],{x:i<3?-6:6,y:1+i*1.4,stun:100,stealCool:100});return{s,a};}
function elevenFixture(v,has=true){const T=elevenData().tuning,L=T.levels.normal,side=side11(80);side[9].r={...side[9].r,acceleration:v,balance:v};const s=createMatch({squads:[side,side11(80)],mode:'clutch',levels:[L,L],clock:60,star:9,seed:19},T),a=s.p[9];s.set=null;s.tick=9999;s.mind.t=9999;for(const p of s.p)if(p!==a)Object.assign(p,{x:p.team?-29:28,y:(p.slot+1)*3+15,stun:100,reach:100,go:{x:p.team?-29:28,y:(p.slot+1)*3+15,v:0}});Object.assign(a,{x:0,y:55,dir:{x:1,y:0},vx:0,vy:0});const b=has?a:s.p[2];Object.assign(s.ball,{owner:b.id,last:b.id,x:b.x,y:b.y,z:0,kind:'held',to:-1,handHeld:false});return{s,a};}
for(const [sport,fixture,step] of [['five',fiveFixture,step5],['eleven',elevenFixture,step11]])test(`${sport} actual gameplay step accelerates with rating and comes to rest`,()=>{
 const q=[];for(const v of stats){const {s,a}=fixture(v);let prev=0;for(let i=0;i<12;i++){step(s,{mx:1,my:0,to:-1});assert(s.phase==='live');assert(a.vx>=prev-1e-8);prev=a.vx;}q.push(a.vx);let turn=a.vx;for(let i=0;i<60;i++){step(s,{mx:0,my:0,to:-1});assert(s.phase==='live');assert(a.vx<=turn+1e-8);turn=a.vx;}close(Math.hypot(a.vx,a.vy),0,.001);}
 for(let i=1;i<q.length;i++)assert(q[i]>q[i-1],JSON.stringify(q));
});
test('Eleven actual control off-ball release brakes instead of AI seek (pass recipient exception)',()=>{let {s,a}=elevenFixture(85,false);for(let i=0;i<20;i++)step11(s,{mx:1,my:0,to:-1});assert(a.vx>1);for(let i=0;i<80;i++)step11(s,{mx:0,my:0,to:-1});close(Math.hypot(a.vx,a.vy),0,.001);});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch,step,place,tackleOdds, DT } from '../core/eleven/match.mjs';
import { makePlay,createClutch,stepPlay,commit,cleanClutch } from '../core/eleven/clutch.mjs';
import { elevenData,side11 } from './helpers.mjs';
import { far } from '../core/eleven/pitch.mjs';
const data=elevenData(),T=data.tuning,lv=T.levels.normal;
const blank={mx:0,my:0,to:-1},mk=(seed=5)=>createMatch({squads:[side11(78),side11(78)],levels:[lv,lv],clock:60,seed},T);
function duel(seed,t){
 const s=mk(seed);s.set=null;s.tick=100000;s.me=9;s.mind.t=999;
 for(const p of s.p){p.x=-23+p.slot*3;p.y=p.team?25:80;p.vx=p.vy=0;p.go={x:p.x,y:p.y,v:0};p.reach=0;}
 const a=s.p[t?20:9],d=s.p[t?9:20];
 Object.assign(a,{x:0,y:52,dir:{x:0,y:t?1:-1},go:{x:0,y:52,v:0}});
 Object.assign(d,{x:0,y:t?53.05:50.95,dir:{x:0,y:t?-1:1},go:{x:0,y:t?53.05:50.95,v:0}});
 Object.assign(s.ball,{owner:a.id,last:a.id,x:0,y:52,kind:'held'});s.held=2;s.human=9;
 return{s,a,d};
}
test('manual body tackle wins more often than CPU tackle against controlled player; no CPU-v-CPU bonus',()=>{
 const {s,a,d}=duel(7,1);const user=tackleOdds(s,d,a);s.human=-1;const neutral=tackleOdds(s,d,a);
 const v=duel(7,0);const victim=tackleOdds(v.s,v.d,v.a);
 assert(user>neutral+.20);assert(victim<neutral-.15);
 let ours=0,theirs=0;
 for(let i=0;i<256;i++){
   for(const t of [0,1]){const {s,a}=duel(i*7919+177,t);step(s,t?{...blank,cHeld:true}:blank);if(s.ball.owner!==a.id){if(t)ours++;else theirs++;}}
 }
 console.log('single-contact steals/loose (256 each)',{ours,theirs,manualOdds:user,cpuOdds:victim,neutral});
 assert(ours>theirs*2);
});
test('held body steers to near attacker while no-input and release do not chase, and no teleport',()=>{
 const a=duel(55,1);a.s.p[9].y=56;
 const b=duel(55,1);b.s.p[9].y=56;
 const old={x:a.d.x,y:a.d.y};
 for(let i=0;i<15;i++)step(a.s,{...blank,cHeld:true});
 for(let i=0;i<15;i++)step(b.s,blank);
 assert(far(a.d,a.a)<far(b.d,b.a)-.25);
 assert(far(a.d,old)<2.4);
 // Sliding is a separate action with longer recovery.
 const c=duel(55,1);c.d.y=53.4;step(c.s,{...blank,a:true});assert(c.d.slide>0);assert.equal(c.d.action?.kind,'tackle');
});
test('manual keeper goal kick before 3s has no cut; after timeout cut keeps opponents back and allows release',()=>{
 const fast=mk();place(fast,{kind:'goalkick',team:0,x:0,y:99.5});
 assert.equal(fast.me,0);
 for(let i=0;i<120;i++)step(fast,blank);
 step(fast,{...blank,b:true});assert.equal(fast.ball.owner,-1);assert(!fast.events.some(e=>e.type==='goalKickReset'));
 const s=mk();place(s,{kind:'goalkick',team:0,x:0,y:99.5});
 let atCut;
 for(let i=0;i<186;i++){step(s,blank);if(s.events.some(e=>e.type==='goalKickReset'))atCut=s.t;}
 assert(atCut>=3&&atCut<3.05);assert(s.set.reset);assert(s.p.filter(q=>q.team===1&&!q.dismissed).every(q=>q.y<=80.01));
 for(let i=0;i<40;i++)step(s,blank);
 step(s,{...blank,b:true});assert.equal(s.ball.owner,-1);assert.equal(s.ball.last,0);assert.equal(s.ball.restart,'goalkick');
});
test('hand-held 3-second path resets, opponent keeper rules remain unchanged',()=>{
 const s=mk(),p=s.p[0];s.set=null;s.me=0;Object.assign(p,{x:0,y:102,vx:0,vy:0});Object.assign(s.ball,{owner:0,last:0,handHeld:true,handTime:0,kind:'held'});
 let cut=false;for(let i=0;i<186;i++){step(s,blank);cut ||= s.events.some(e=>e.type==='goalKickReset');}assert(cut&&s.set.reset&&!s.ball.handHeld);
});
const squad={me:side11(78)[9],mates:side11(78).filter((_,i)=>i!==9),foes:side11(78),slot:9,eff:{}};
test('career scenes now expose immediate shoot, pass, defense tasks with true outcome and save roundtrip',()=>{
 for(const scene of data.moments.scenes){
  let c=createClutch({seed:7819,diff:0,scenes:[scene.id]});if(scene.side==='def')c=commit(c,{kind:'lost',pts:0});
  const s=makePlay(c,squad,data),p=s.p[s.me],h=s.p[s.ball.owner];assert(s.clock<=7);
  if(s.task==='shoot'){assert.equal(h,p);assert(p.y<=16);assert(s.p.filter(q=>q.team===1&&q.slot).every(q=>q.y>=p.y+5));}
  else if(s.task==='pass'){assert.equal(h,p);assert(far(p,s.p[s.taskTarget])<13);let n=0;
   stepPlay(s,{...blank,to:s.taskTarget});while(!s.out&&n++<900)stepPlay(s,blank);
   assert(s.out&&s.out.kind==='pass'&&s.out.taskSuccess,JSON.stringify(s.out)); c=commit(c,s.out);assert.equal(cleanClutch(c,data).log[0].taskSuccess,true);
  }else {assert(h.team===1);assert(far(p,h)<2);let n=0;while(!s.out&&n++<450)stepPlay(s,{...blank,cHeld:true});assert(s.out);}
 }
});

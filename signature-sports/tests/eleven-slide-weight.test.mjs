import assert from 'node:assert/strict';
import test from 'node:test';
import {newPose,movePose,buildRig} from '../app/court/people.mjs';
import {actionPose} from '../app/play/action-pose.mjs';
import {moveBall,rollTime,rolled} from '../core/eleven/ball.mjs';
import {slidePhase,slideAmount} from '../core/eleven/slide.mjs';
import {armPose} from '../core/eleven/contact.mjs';
import {createMatch,step,DT} from '../core/eleven/match.mjs';
import {elevenData,side11} from './helpers.mjs';
const T=elevenData().tuning;
const V=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const A=(left)=>({id:9,h:182,x:0,y:0,vx:0,vy:0,dir:{x:1,y:0},slot:9,r:{shot:78,pass:78,dribble:78,speed:78,defend:78,power:78},action:{kind:'tackle',slide:true,heading:0,side:left?-1:1,duration:.68,t:0}});
test('leg-first curve has low pelvis, near-ground folded knee, extended lead leg, stable two-bone geometry and stand',()=>{
 for(const left of [false,true])for(const size of [1,1.5]){
  const a=A(left),o=newPose(a,'eleven');let max=0,mid=null,last=null,base=null;
  for(let i=0;i<61;i++){if(a.action)a.action.t=i/60;const w=actionPose(a,'eleven',{ang:0,low:.12,fast:true});if(i===45)a.action=null;movePose(o,a,w,1/60);
   const r=buildRig(a,o,size,{sport:'eleven'});if(i===0)base=r;
   for(const l of r.legs){
    for(const p of [l.hip,l.knee,l.foot,l.toe])assert(p.every(Number.isFinite)&&p[2]>=0);
    assert(Math.abs(V(l.hip,l.knee)/r.H-.245)<.022);assert(Math.abs(V(l.knee,l.foot)/r.H-.245)<.022);
    assert(V(l.foot,l.toe)/r.H<.092);
   }
   if(o.slideBlend>max){max=o.slideBlend;mid=r;}last=r;
  }
  const lead=mid.legs[left?0:1],trail=mid.legs[left?1:0];
  assert(max>.98);assert(lead.foot[0]/mid.H>.45);assert(trail.knee[2]/mid.H<.085);assert(trail.foot[0]/mid.H<.04);assert(lead.hip[2]/mid.H<.15);
  assert(mid.headAt[2]/mid.H<.55);assert(mid.headAt[0]/mid.H<-.23);
  assert(last.headAt[2]/last.H>.88);assert(V(last.headAt,base.headAt)/last.H<.06);
 }
});
test('natural bracing arm is lowered and remains legal for real slide touch',()=>{
 const a=A(false);a.action.t=.35;const q=armPose(a,-1);
 assert(slidePhase(a)>.99);assert.equal(q.illegal,false);assert(q.wrist.z/a.h*100<.10);assert(q.shoulder.z/a.h*100<.40);
});
test('ball weight is a subtle drag/bounce change; gravity and launch speed untouched; prediction matches rolling path',()=>{
 const prior={...T.ball,ground:.62,grass:.7,bounce:.5};
 const run=(cfg,air)=>{const s={T:{ball:cfg},ball:{owner:-1,x:0,y:0,z:air?1:0,vx:10,vy:0,vz:air?-2:0,spin:0,t:0}};let height=0,hit=false;
  for(let j=0;j<120;j++){moveBall(s,DT);if(air&&s.ball.z===0)hit=true;if(hit)height=Math.max(height,s.ball.z);}
  return{x:s.ball.x,vx:s.ball.vx,height};
 };
 const a=run(prior,false),b=run(T.ball,false),c=run(prior,true),d=run(T.ball,true);
 console.log('ball weight baseline/current',{roll:a,now:b,bounce:c,nowBounce:d});
 assert(b.x/a.x<1&&b.x/a.x>.94);assert(d.height<c.height&&d.height/c.height>.86);
 assert(Math.abs(b.x-rolled(10,2,T.ball.ground))<.12);
 assert(rollTime(10,5,T.ball.ground)>rollTime(10,5,prior.ground));
});
test('slide attempt uses unchanged immediate tackle decision then bounded downhill glide; regular tackling stays upright',()=>{
 const lv=T.levels.normal,s=createMatch({squads:[side11(78),side11(78)],levels:[lv,lv],clock:60,seed:77},T);
 s.set=null;s.tick=9000;s.me=9;s.mind.t=9000;
 for(const p of s.p){p.x=p.slot*3-16;p.y=p.team?30:75;p.go={x:p.x,y:p.y,v:0};p.vx=p.vy=0;}
 const a=s.p[20],d=s.p[9];Object.assign(a,{x:0,y:52,go:{x:0,y:52,v:0}});Object.assign(d,{x:0,y:53.5,go:{x:0,y:53.5,v:0},dir:{x:0,y:-1}});
 Object.assign(s.ball,{owner:a.id,last:a.id,x:a.x,y:a.y,kind:'held'});s.held=2;
 const y=d.y;step(s,{a:true,mx:0,my:0});assert.equal(d.action.kind,'tackle');assert(d.action.slide);assert.equal(d.action.heading,-Math.PI/2);
 for(let i=0;i<18;i++)step(s,{mx:0,my:0});
 assert(Math.abs(d.y-y)<1.15&&d.y<y-.035);
});

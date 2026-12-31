import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {specialtyShotProfile,selectMidShotMotion,specialtyShotRelease,specialtyShotPose,meter,makeChance,makeFlight,flightAt} from '../core/five/shot.mjs';
import {actionPose} from '../app/play/action-pose.mjs';
import {newPose,movePose,buildRig} from '../app/court/people.mjs';
const T=JSON.parse(readFileSync(new URL('../data/five/tuning.json',import.meta.url)));
const a={x:1.6,y:5.6,h:196,id:0,r:{mid:90,finish:85,speed:85,defense:75,handle:80,rebound:75},vx:0,vy:0,dir:{x:0,y:-1}};
test('special actions only resolve in the two-point mid-range zone',()=>{
 for(const z of ['three','rim'])for(const m of ['pullup','fadeaway'])assert.equal(selectMidShotMotion(m,z),'jumper');
 for(const m of ['pullup','fadeaway'])assert.equal(selectMidShotMotion(m,'mid'),m);
 assert.equal(selectMidShotMotion('dunk','mid'),'jumper');
 assert.equal(specialtyShotProfile('jumper'),null);
});
test('specialty shot is a tactical tradeoff, not a universal percentage bonus',()=>{
 const chance=(contest,moving,motion)=>makeChance({zone:'mid',dist:4.1,skill:85,contest,moving,grade:'good',motion},T);
 assert.ok(chance(0,0,'jumper')>chance(0,0,'fadeaway'));
 assert.ok(chance(0,0,'jumper')>chance(0,0,'pullup'));
 assert.ok(chance(.95,.15,'fadeaway')>chance(.95,.15,'jumper'));
 assert.ok(chance(0,1,'pullup')>chance(0,1,'jumper'));
 const standard=meter('mid',85,.4,{},T),f=meter('mid',85,.4,{},T,'fadeaway'),p=meter('mid',85,.4,{},T,'pullup');
 assert.ok(f.ideal>standard.ideal&&f.half<standard.half&&p.ideal<standard.ideal&&p.half<standard.half);
 assert.deepEqual(meter('three',85,.4,{},T,'fadeaway'),meter('three',85,.4,{},T));
});
test('release point is continuous, height-scaled and intersects hoop only at flight end',()=>{
 for(const m of ['pullup','fadeaway']) {
  for(const h of [175,196,222]){
   const player={...a,h};
   const g=specialtyShotRelease(player,m,T.court,.99),release=specialtyShotRelease(player,m,T.court,1);
   assert.ok(Math.hypot(g.x-release.x,g.y-release.y,g.z-release.z)<.003);
   const f=makeFlight(release,release.z,true,{range:()=>1},T.court);
   assert.deepEqual(flightAt(f,0),release);
   assert.ok(Math.abs(flightAt(f,f.T).z-T.court.rimH)<1e-8);
   assert.ok(release.z>player.h*.01);
  }
 }
});
test('render pose has pull-up plant/stop and fade-back lean, finite constrained bones',()=>{
 const results={};
 for(const motion of ['pullup','fadeaway']){
  const p=newPose(a,'five'),ang=Math.atan2(T.court.hoopY-a.y,-a.x);
  let min=Infinity,max=0,head;
  for(let frame=0;frame<=40;frame++){
   const k=frame/40,w={ang,...specialtyShotPose(motion,'gather',k)};
   const b=specialtyShotRelease(a,motion,T.court,k);
   movePose(p,a,w,1/60);
   const r=buildRig(a,p,1,{hold:[b.x,b.y,b.z],both:true,sport:'five'});
   for(const limb of r.legs){assert.ok([...limb.hip,...limb.knee,...limb.foot].every(Number.isFinite));assert.ok(limb.foot[2]>=0); }
   for(const arm of r.arms){assert.ok([...arm.S,...arm.elbow,...arm.t].every(Number.isFinite));assert.ok(Math.hypot(...arm.S.map((x,i)=>x-arm.t[i]))<=r.H*.345+1e-8);}
   min=Math.min(min,...r.legs.map(l=>l.foot[2]));max=Math.max(max,...r.legs.map(l=>l.foot[2]));head=r.headAt;
  }
  assert.ok(min<.09&&max>.20);
  const start=specialtyShotPose(motion,'flight',0),end=specialtyShotPose(motion,'flight',1);
  assert.ok(start.lift>end.lift&&start.up>end.up);
  assert.equal(end.lift,0);
  const w=actionPose({...a,action:{kind:motion,t:.3,duration:.6}},'five',{ang,phase:'gather'});
  assert.ok(Number.isFinite(w.lift));results[motion]={head,lean:p.lean};
 }
 assert.ok(results.fadeaway.lean<0&&results.pullup.lean>0);
 assert.ok(Math.hypot(...results.fadeaway.head.map((x,i)=>x-results.pullup.head[i]))>.1);
});
import {loadPack} from './helpers.mjs';
import {newGame,open} from '../core/five/game.mjs';
import {step,ballPos} from '../core/five/play.mjs';
test('direct Five engine selects specialty gather, releases and resolves two-point attempts',()=>{
 const pack=loadPack(),results={};
 for(const motion of ['pullup','fadeaway']){
  const s=open({...newGame({us:0,them:1,seed:915},pack),tipPending:false,poss:0},pack);
  const p=s.off[0];Object.assign(p,{x:0,y:5.2,vx:0,vy:0});
  s.def.forEach((d,i)=>{d.x=4.9+i*.25;d.y=8;d.vx=d.vy=0});
  const initial=p.y;
  step(s,{mx:0,my:0,shoot:true,shootType:motion});
  assert.equal(s.shot?.motion,motion);assert.equal(s.shot.zone,'mid');
  for(let i=0;i<100&&s.shot.t<s.shot.ideal-.02&&s.phase==='gather';i++)step(s,{mx:0,my:0,shoot:true,shootType:motion});
  const releasedAt=s.shot.t,preRelease=ballPos(s);
  s.rng.chance=()=>false;step(s,{mx:0,my:0,shoot:false});
  assert.equal(s.phase,'flight');assert.equal(s.shot.motion,motion);assert.equal(s.result.three,false);
  assert.equal(s.result.fga,1);
  assert.ok(Math.hypot(s.shot.flight.from.x-preRelease.x,s.shot.flight.from.y-preRelease.y,s.shot.flight.from.z-preRelease.z)<.15);
  results[motion]=p.y-initial;
  assert.ok(releasedAt>=s.shot.ideal-.04);
  for(let i=0;i<500&&!s.out;i++)step(s,{});
  assert.ok(s.out&&s.out.pts===0);
 }
 assert.ok(results.fadeaway>results.pullup+.10,`drift: ${JSON.stringify(results)}`);
});

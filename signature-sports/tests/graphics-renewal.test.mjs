import test from 'node:test';
import assert from 'node:assert/strict';
import { bend, movePose, newPose, drawPerson,buildRig } from '../app/court/people.mjs';
import { actionPose } from '../app/play/action-pose.mjs';
import { renderBudget } from '../app/play/gpu-world.mjs';
import { createCamera as courtCamera } from '../app/court/camera.mjs';
import { createCamera as pitchCamera } from '../app/pitch/camera.mjs';
import { createScene as courtScene,fiveWorld } from '../app/court/scene.mjs';
import { createScene as pitchScene } from '../app/pitch/scene.mjs';
import { appearanceOf } from '../app/play/appearance.mjs';
import { dress } from '../app/play/kits.mjs';
import { loadPack, loadEleven } from './helpers.mjs';
import * as F from '../core/five/game.mjs';
import * as E from '../core/eleven/game.mjs';
const near=(x,y)=>Math.abs(x-y)<1e-7;
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const g=()=>{let polys=0;const gr={addColorStop(t){assert(Number.isFinite(t));}},c=new Proxy({}, {get(t,k){if(k==='polys')return polys;if(k in t)return t[k];if(k==='measureText')return ()=>({width:90});if(k==='createLinearGradient'||k==='createRadialGradient')return (...a)=>{assert(a.every(Number.isFinite));return gr;};if(k==='fill')return ()=>polys++;return (...a)=>{for(const v of a)if(typeof v==='number')assert(Number.isFinite(v),`${k} invalid ${v}`);};}});return c;};
test('two-bone pole projection gives fixed segment lengths incl parallel pole',()=>{
 for(const pole of [[0,1,0],[0,0,1],[1,1,1],[1,0,0]]){const a=[0,0,0],b=[.7,0,0],c=bend(a,b,.4,pole);assert(near(dist(a,c),.4));assert(near(dist(c,b),.4));}
});
test('action rig targets differentiate sports actions and do not alter engine actor',()=>{
 const base={ang:0,lift:0,up:0,low:0,lean:0,kick:0};
 for(const [sport,kinds] of [['five',['cross','spin','stepback','layup','dunk','jumper','block','steal','rebound','freeThrow','tipJump','tipTap','ftAim','charge','chargeFall']],['eleven',['stepover','marseille','cruyff','phantom','scissors','flickLob','knockon','kick','tackle','header','gkCatch','gkPunch','gkThrow','gkRoll','armBlock','armSpread','wallGuard','wallJump']]]){
  const variants=[];
  for(const kind of kinds){const actor={action:{kind,t:.65,duration:1,side:-1}},before=JSON.stringify(actor);const pose=actionPose(actor,sport,{...base});assert.notDeepEqual(pose,base,kind);assert.equal(JSON.stringify(actor),before);variants.push(JSON.stringify(pose));}
  assert(new Set(variants).size>=kinds.length-2);
 }
});
test('blended steps stop without drift and accept angle wrap',()=>{
 const a={id:1,x:0,y:0,h:195,dir:{x:1,y:0},vx:3,vy:0},o=newPose(a);
 for(let k=0;k<60;k++){a.x+=a.vx/60;movePose(o,a,{ang:0,low:.3},1/60);}assert(o.step>4);a.vx=0;const before=o.step;
 for(let k=0;k<30;k++)movePose(o,a,{ang:-7*Math.PI},1/60);
 assert.equal(o.step,before);assert(o.run<.01);assert(Number.isFinite(o.ang));
});
test('both real-match renderers draw finite geometry, preserve engine data at PC/mobile dimensions',()=>{
 globalThis.document={createElement:()=>({width:0,height:0,getContext:g})};
 const forms=[['five',loadPack(),F,courtCamera,courtScene],['eleven',loadEleven(),E,pitchCamera,pitchScene]];
 for(const [sport,P,G,Cam,Scene] of forms)for(const [w,h] of [[1280,800],[844,390],[390,844]]){
  globalThis.innerWidth=w;
  const c=Cam(),ctx=g(),m=G.newGame({us:0,them:1,seed:7,len:P.sport.match.lengths[0]},P),s=G.open(m,P),kits=dress(P.teams[0],P.teams[1],p=>p.team);
  let scene,opts={calm:true,showMeter:true,tag:true,aim:[0,0]};
  if(sport==='five'){c.fit(w,h,58,14);scene=Scene(c,s.fullCourt?s.T.court:P.sport.court,P.teams[0].kit[0]);scene.arena.buildStands(w,h,1);scene.reset(s,{kits});}
  else{c.fit(w,h);scene=Scene(c,P.sport,kits);scene.reset(s);}
  const before=JSON.stringify(s);scene.draw(ctx,s,1/60,opts);
  assert(ctx.polys>50,sport);assert.equal(JSON.stringify(s),before,sport+' renderer mutated match state');
 }
});

test('WebGL adaptive resolution falls back only after sustained missed budget, diagnostics retain actual GPU',()=>{
 const start={scale:1,slow:0,failed:false};let s=start;for(let i=0;i<6;i++)s=renderBudget(s,40,80);assert.equal(s.scale,1);assert(!s.failed);s=start;for(let i=0;i<32;i++)s=renderBudget(s,12,90);assert.equal(s.scale,.66);assert(s.failed);
 s=start;for(let i=0;i<60;i++)s=renderBudget(s,50,80,true);assert.equal(s.scale,.66);assert(!s.failed);
 s=start;for(let i=0;i<100;i++)s=renderBudget(s,12,33);assert.deepEqual(s,start);
});

test('fullcourt absolute positions preserve world and camera continuity across possession reversal',()=>{
 const T={court:{length:28}},s={fullCourt:true,attackTeam:0,T},p={x:1.8,y:22.3,vx:.1,vy:2,dir:{x:0,y:1}};
 const flipped={...s,attackTeam:1},local={...p,y:28-p.y,vy:-p.vy,dir:{x:0,y:-1}};
 assert.deepEqual(fiveWorld(flipped,local),p);const cam=courtCamera();cam.fit(844,390,58,14);cam.full(true,28);cam.follow(p.x,p.y,0,true);const q=cam.at(p.x,p.y,0);assert(q.every(Number.isFinite));cam.full(true,28);assert(cam.at(p.x,p.y,0).every((v,i)=>near(v,q[i])));
 cam.follow(0,3,1/60);assert(Math.abs(cam.c.trackY-p.y)<3);cam.full(false);assert.equal(cam.c.full,false);
});
test('shared contact rig approaches actual ball surface without overextending limbs',()=>{
 const a={id:1,name:'x',x:0,y:0,h:188,vx:0,vy:0,dir:{x:1,y:0},r:{power:80}},p=newPose(a),H=a.h/100*1.35;
 p.low=.28;const ball=[.55,0,1.25],hands=buildRig(a,p,1.35,{sport:'five',hold:ball,both:true}).arms;
 for(const h of hands){assert(dist(h.S,h.elbow)<=.175*H+1e-7);assert(dist(h.elbow,h.t)<=.175*H+1e-7);assert(dist(h.t,ball)<.32);}
 const ball2=[.53,.16,.11,1],r=buildRig(a,p,1.35,{sport:'eleven',contactFoot:ball2});assert(Math.min(...r.legs.map(l=>dist(l.toe,ball2.slice(0,3))))<.28);
});
test('appearance reuse only exact existing references; custom user look and unmatched identity stay separate',()=>{
 const a=appearanceOf({name:'Jayson Tatum'},'five'),b=appearanceOf({name:'Payton Pritchard'},'five');assert(a.skin&&a.style);assert.notEqual(a.style,b.style);assert.notEqual(a.width,b.width);
 assert.equal(appearanceOf({name:'Unknown Person'},'five'),null);assert.equal(appearanceOf({name:'__proto__'},'eleven'),null);assert.equal(appearanceOf({name:'Jayson Tatum',look:{skin:1}},'five'),null);assert(appearanceOf({name:'다비드 라야'},'eleven')?.skin);
});

test('tip and free throw action targets lift hands; football wall and arm contacts remain constrained',()=>{
 const a={id:0,x:0,y:14,h:210,vx:0,vy:0,dir:{x:0,y:1},r:{rebound:80},action:{kind:'tipTap',t:.20,duration:.45,side:1}},base={ang:Math.PI/2,lift:0,up:0,low:0,lean:0},tip=actionPose(a,'five',{...base});assert(tip.lift>.1&&tip.up>.5);
 const p={...a,h:185,action:{kind:'wallGuard',t:.5,duration:1,side:1}},wall=newPose(p);movePose(wall,p,actionPose(p,'eleven',{...base}),.2);const H=p.h/100*1.5,r=buildRig(p,wall,1.5,{sport:'eleven'});assert(r.arms.every(x=>dist(x.S,x.t)<=.345*H+1e-8));
 p.action={kind:'armBlock',t:.5,duration:1,side:1};const old=JSON.stringify(p),ext=newPose(p);movePose(ext,p,actionPose(p,'eleven',{...base}),.2);const q=buildRig(p,ext,1.5,{sport:'eleven'});assert(Math.abs(q.arms[1].t[0])>Math.abs(r.arms[1].t[0]));assert.equal(JSON.stringify(p),old);
});
test('shared Nine Three projection agrees with original sports world projection',async()=>{
 const {projection}=await import('../app/play/nine-three-adapter.mjs');
 const mul=(A,v)=>Array.from({length:4},(_,i)=>A.slice(i*4,i*4+4).reduce((s,n,j)=>s+n*v[j],0));
 for(const Cam of [courtCamera,pitchCamera])for(const [w,h] of [[844,390],[390,844],[1280,800]]){
  const cam=Cam();cam.fit(w,h,58,14);if(cam.full){cam.full(true,28);cam.follow(2,14,0,true);}else cam.follow(3,50,0,27);
  const c=cam.c,mat=projection(c);for(const point of [[0,c.trackY??c.ty,0],[-2,(c.trackY??c.ty)+2,1.5],[3,(c.trackY??c.ty)-4,3.1]]){
    const clip=mul(mat.proj,mul(mat.view,[...point,1])),x=(clip[0]/clip[3]+1)*w/2,y=(1-clip[1]/clip[3])*h/2,p=cam.at(...point);
    assert(Math.abs(x-p[0])<1e-6);assert(Math.abs(y-p[1])<1e-6);
  }
 }
});

test('play-centric camera bounded follow, zoom, tilt and zero-dt continuity through fast reversals',()=>{
 for(const [sport,Cam] of [['five',courtCamera],['eleven',pitchCamera]])for(const [w,h] of [[844,390],[390,844],[1280,800]]){
  const c=Cam();c.fit(w,h,58,14);const five=sport==='five';if(five)c.full(true,28);
  const W=five?7.5:34,L=five?28:105,tall=h>w,view0=five?(tall?11:17):(tall?16:32);
  c.follow(0,L*.5,0,{view:view0,angle:34,instant:true});let prev={x:c.c.trackX??c.c.tx,y:c.c.trackY??c.c.ty,v:c.c.view,a:c.c.angle};
  for(let t=0;t<240;t++){
   let x=Math.sin(t/24)*W,y=L/2+Math.sin(t/33)*L*.38,view=view0+(Math.sin(t/10)+1)*2;
   c.follow(x,y,1/60,{view,angle:35+Math.sin(t/15)*6,calm:false});
   const now={x:c.c.trackX??c.c.tx,y:c.c.trackY??c.c.ty,v:c.c.view,a:c.c.angle};
   assert(Math.abs(now.x-prev.x)<= (five?20:38)/60+1e-8);assert(Math.abs(now.y-prev.y)<=(five?24:38)/60+1e-8);
   assert(Math.abs(now.v-prev.v)<=(five?8.5:12)/60+1e-8);assert(Math.abs(now.a-prev.a)<=(five?14:13)/60+1e-8);
   const q=c.at(x,y,0);assert(q.every(Number.isFinite));if(five){const p=c.ground(q[0],q[1]);assert(p&&Math.abs(p.x-x)<1e-7&&Math.abs(p.y-y)<1e-7);}
   c.follow(-x,L-y,0,{view:view+2,angle:49});assert.equal(c.c.trackX??c.c.tx,now.x);assert.equal(c.c.trackY??c.c.ty,now.y);assert.equal(c.c.view,now.v);assert.equal(c.c.angle,now.a);prev=now;
  }
 }
});
test('sideline axes and low elevation, exact touch-ground inverse, both match orientations',()=>{
 for(const [sport,Cam] of [['five',courtCamera],['eleven',pitchCamera]])for(const [w,h] of [[844,390],[390,844],[1280,800]]){
   const cam=Cam(),five=sport==='five',y=five?14:52;cam.fit(w,h,58,14);
   if(five)cam.full(true,28);cam.follow(0,y,0,{view:five?17:34,angle:21,instant:true});
   assert(cam.c.side);assert(Math.atan2(cam.c.sin,cam.c.cos)*180/Math.PI<29);
   assert.deepEqual(cam.screenDir(1,0),{x:0,y:1});assert.deepEqual(cam.screenDir(0,1),{x:1,y:0});
   const center=cam.at(0,y,0),right=cam.at(0,y+1,0),down=cam.at(1,y,0),head=cam.at(0,y,2);
   assert(right[0]>center[0]);assert(down[1]>center[1]);assert(head[1]<center[1]);
   for(const p of [[0,y],[-3,y+2],[2,y-3]]){const q=cam.at(...p),r=cam.ground(q[0],q[1]);assert(r&&Math.abs(p[0]-r.x)<1e-7&&Math.abs(p[1]-r.y)<1e-7);}
 }
});
test('procedural motion library matches speed and travel direction, blends weights, and uses actual rating profile',()=>{
 const a={id:2,x:0,y:0,h:195,vx:0,vy:0,dir:{x:1,y:0},r:{speed:90,balance:90,physical:90}},o=newPose(a,'five'),w={ang:0};
 const segment=(vx,vy,frames=90)=>{for(let i=0;i<frames;i++){a.vx=vx;a.vy=vy;a.x+=vx/60;a.y+=vy/60;movePose(o,a,w,1/60);const r=buildRig(a,o,1,{sport:'five'});assert(Math.abs(o.loc.weights.reduce((s,x)=>s+x,0)-1)<1e-7);assert(r.legs.every(l=>l.foot.every(Number.isFinite)));}};
 segment(0,0);assert.equal(o.loc.mode,'idle');segment(1.5,0);assert.equal(o.loc.mode,'walk');segment(3.8,0);assert.equal(o.loc.mode,'jog');segment(7.2,0);assert.equal(o.loc.mode,'sprint');segment(-3,0);assert.equal(o.loc.mode,'backpedal');segment(0,3);assert.equal(o.loc.mode,'shuffle');
 segment(0,0);assert.equal(o.loc.mode,'idle');const before=JSON.stringify(o);movePose(o,a,{ang:3},0);buildRig(a,o,1,{sport:'five'});buildRig(a,o,1,{sport:'five'});assert.equal(JSON.stringify(o),before);
 assert(o.loc.phys.mass>1&&o.loc.phys.balance===.9);
});
test('motion rig anchor holds world ground and repeated renders are deterministic across locomotion transitions',()=>{
 const a={id:3,x:0,y:0,h:185,vx:0,vy:0,dir:{x:1,y:0},r:{speed:85,balance:83,physical:79}},o=newPose(a,'eleven');let prev=null,stable=0,maxDrift=0;
 for(let i=0;i<240;i++){const vx=i<70?4.5:i<130?-2.8:0,vy=i>=70&&i<130?2.2:0;a.vx=vx;a.vy=vy;a.x+=vx/60;a.y+=vy/60;movePose(o,a,{ang:i<70?0:i<130?Math.PI/2:Math.PI/2},1/60);const before=JSON.stringify(a),r=buildRig(a,o,1,{sport:'eleven'}),pose=JSON.stringify(o);buildRig(a,o,1,{sport:'eleven'});assert.equal(JSON.stringify(o),pose);assert.equal(JSON.stringify(a),before);
  for(let j=0;j<2;j++){const l=r.legs[j],p=o.plant[j];assert(Math.abs(dist(l.hip,l.knee)-.245*r.H)<1e-6);assert(Math.abs(dist(l.knee,l.foot)-.245*r.H)<1e-6);if(l.planted)assert(Math.abs(l.foot[2]-.035*r.H)<1e-6);
   if(prev&&p.on&&prev.p[j].on&&Math.hypot(p.x-prev.p[j].x,p.y-prev.p[j].y)<1e-7){stable++;maxDrift=Math.max(maxDrift,Math.hypot(l.foot[0]-prev.feet[j][0],l.foot[1]-prev.feet[j][1]));}}
  prev={p:o.plant.map(p=>({...p})),feet:r.legs.map(l=>[...l.foot])};
 }
 assert(stable>100);assert(maxDrift<.025);
});
test('football contact starts extension on release rather than a delayed wind-up; basketball follow-through remains high after release',()=>{
 const a={action:{kind:'kick',t:0,duration:.42,side:1}},k=actionPose(a,'eleven',{ang:0});assert(k.kick>.8&&k.followThrough===1&&k.plantSide===-1);
 const b={action:{kind:'jumper',t:0,duration:.65,side:1}},j=actionPose(b,'five',{ang:0,phase:'flight'});assert(j.up>.85&&j.followThrough===1);
});

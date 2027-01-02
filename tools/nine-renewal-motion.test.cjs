'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const html=read('index.html'),engine=read('engine/pc-three.js');
function part(src,begin,end){
 const i=src.indexOf(begin),j=src.indexOf(end,i);
 a.ok(i>=0&&j>i,begin);return src.slice(i,j)
}
const c=vm.createContext({NOW:12,st:{},curH:b=>b.hand,fmPick:b=>b.form,fmFrame:(kind,t,hand,form)=>({t,hand,form})});
vm.runInContext('const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),ease=x=>x*x*(3-2*x),fmSm=ease,lerp=(a,b,x)=>a+(b-a)*x;'+
 part(html,'function n9CheckMotion','const batterMap=')+part(html,'function n9FieldContactCue','function hitBallAt')+
 part(html,'function n9HomeReceiver','function cutHomeObjs'),c);
test('custom bat form checks from the actual loaded frame and recovers before contact',()=>{
 for(const hand of ['R','L'])for(const progress of [0,.2,.48])for(const fps of [30,60,120]){
  const b={hand,form:{width:.05}},s=c.st={swingAt:11.96,checkLoad:progress,_bt:-.24,mode:'flight',pitch:{D:.42},fs:11.8};
  c.NOW=12;const start=c.batterPose(b,false);
  s.swingAt=-9;s.checkLoad=null;s.checkSwing={t0:c.NOW,dur:.22,progress};
  a.ok(Math.abs(start.t-c.batterPose(b,false).t)<1e-8);
  for(let i=0;i<=fps*.25;i++){
   c.NOW=12+i/fps;const p=c.batterPose(b,false);
   a.ok(p.t<0);a.equal(p.hand,hand);a.equal(p.J.form,b.form)
  }
  a.equal(c.n9CheckMotion(s.checkSwing,12.23),null)
 }
});
test('even a 90ms toss leaves the throwing hand and reaches the receiving glove in sequence',()=>{
 const h={res:'OUT',fielder:'SS',T:1,force:{legs:[{t0:1.2,t1:1.29,by:'SS',cov:'2B',from:[2,0,38],to:[0,1.25,39]}]}};
 const q=t=>c.n9FieldContactCue(h,t),before=JSON.stringify(h);
 a.equal(q(1.2).sid,'FSS');a.deepEqual(Array.from(q(1.2).origin),[2,1.3,38]);
 a.equal(q(1.245),null);a.equal(q(1.29).sid,'F2B');a.equal(q(1.29).w,1);a.equal(JSON.stringify(h),before)
});
test('sliding lane and mitt possession at home for ordinary throws and steals',()=>{
 for(const side of [-1,1])for(let i=0;i<=100;i++){
  const p=c.n9HomeReceiver(side===1?[-.55,0,.65]:[.05-.55*i/100,0,-.75+1.15*i/100],side);
  a.ok((p[0]+p[2])*side*Math.SQRT1_2>=.57999)
 }
 a.equal(c.n9HomeCatch(.8,1,false),null);
 a.equal(c.n9HomeCatch(1,1,false).w,1);a.equal(c.n9HomeCatch(1,1,true).sid,'FPc')
});
test('3D ribbon uses one recycled strip, resets when caught and handles reduced motion',async()=>{
 const THREE=await import('../engine/vendor/three.module.js'),v=()=>new THREE.Vector3();
 const ctx=vm.createContext({THREE,vX:v(),vY:v(),vZ:v(),camera:{position:v().set(0,1,12)},scene:new THREE.Scene(),
  quality:'high',BALL_R:.0366,heldK:0,calmMotion:false,G:(x,y,z,out)=>out.set(-x,y,z)});
 vm.runInContext(part(engine,'let trailMesh','function putBall('),ctx);
 const pts=Array.from({length:6},(_,i)=>[(i+1)*.22,1,0]),draw=()=>ctx.putTrail(v().set(0,1,0),pts,.05);
 draw();const mesh=ctx.scene.children[0];
 a.equal(mesh.geometry.drawRange.count,36);a.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
 ctx.quality='low';draw();a.equal(ctx.scene.children.length,1);a.equal(mesh.geometry.drawRange.count,18);
 mesh.visible=false;ctx.heldK=1;draw();a.equal(mesh.visible,false);
 ctx.heldK=0;ctx.calmMotion=true;draw();a.equal(mesh.visible,false)
});

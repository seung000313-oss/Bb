'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const section=(from,to)=>{const a=html.indexOf(from),b=html.indexOf(to,a+1);assert(a>=0&&b>a);return html.slice(a,b)};
function scene(){
 const ctx=vm.createContext({});
 vm.runInContext(`
 const BASES=[[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4]],FP={P:[0,0,18.4]};
 const W=390,H=410,BL=Math.hypot(19.4,19.4),WIND=1.6;
 let G={careerBaseRunning:true,bases:[{b:{id:1}},null,null]},NET={on:false},MODE='game',n9FieldView=null, NOW=0;
 const st={mode:'ready',pitch:null,fs:0,until:0},cam={};
 const lerp=(a,b,t)=>a+(b-a)*t, clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
 const ease=x=>x*x*(3-2*x),bagDistance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
 function pathAt(g){const z=g/BL;if(z<=2)return [19.4*(2-z),0,19.4*z];return [-19.4*(z-2),0,38.8-19.4*(z-2)]};
 `+'const spK=()=>0;'+section('const SLIDE_HEAD=','const slideJ=')+section('function lookAt(', 'function clipNear(')+section('const n9RunnerViewScenes=','function setPitchCam('),ctx);
 return q=>vm.runInContext(q,ctx);
}
test('pre-pitch runner and pitcher stay in frame in narrow view, with no motion for a held lead',()=>{
 const js=scene();
 const proj=`(()=>{const v=n9RunnerView();lookAt(v.p,v.t,Math.min(W*.86,H*.83),.48);return [pt([v.runner[0],.9,v.runner[2]]).x,pt([0,1.18,18.4]).x,v.p[0],v.p[2]]})()`;
 const a=Array.from(js(proj));
 assert(a[0]>35&&a[0]<355&&a[1]>35&&a[1]<355&&Math.abs(a[0]-a[1])>12);
 assert(a[2]>19.4&&a[3]<19.4);
 js("st.mode='flight';st.pitch={steal:0,D:.5,wind:1.4};st.fs=1;NOW=1.25");
 assert.deepEqual(Array.from(js(proj)),a);
});
test('steal view follows the existing animated travel and preserves runner identity on an out',()=>{
 const js=scene();
 js("st.mode='flight';st.pitch={steal:1,D:.5,wind:1.4};st.fs=1;NOW=1.55");
 const launch=js('n9RunnerView().runner[0]');
 assert(launch<8);
 js("n9RunnerViewOwn({run:{t0:NOW,dur:1.5,safe:false,run:{appearance:null}},player:G.bases[0].b});G.bases[0]=null;st.mode='post';NOW=2.6");
 const running=js('n9RunnerView()');
 assert(running.runner[0]<launch);assert.equal(running.player.id,1);assert(running.slide>.6);
 js("NOW=4.1");assert.equal(js('n9RunnerView().running'),false);
 js("delete G.careerBaseRunning");assert.equal(js('n9RunnerView()'),null);
 js("G.careerBaseRunning=true;MODE='pvp'");assert.equal(js('n9RunnerView()'),null);
 js("MODE='game';NET.on=true");assert.equal(js('n9RunnerView()'),null);
});
test('throwing failure advances the camera with the same runner without changing the judgment',()=>{
 const js=scene();
 js("const w={i:0,j:2,s:0,T:3,g0:30,g1:3*BL};n9RunnerViewOwn({wp:{list:[w],t0:2},player:G.bases[0].b});NOW=3");
 const mid=js('n9RunnerView().runner[2]');
 assert(mid>25);
 js('NOW=6');
 assert.equal(js('n9RunnerView().runner[0]'),-19.4);
 assert.equal(js('n9RunnerView().running'),false);
});
test('during the follow shot both subjects remain visible across phone widths',()=>{
 const js=scene();
 js("n9RunnerViewOwn({run:{t0:1,dur:1.4,safe:true,run:{appearance:null}},player:G.bases[0].b});st.mode='post'");
 for(const w of [320,390,430,667,1100]){
   for(let i=0;i<=15;i++){
     const both=js(`(()=>{NOW=1+${i}*.11;const v=n9RunnerView();
       lookAt(v.p,v.t,Math.min(${w}*.86,H*.83),.48);
       return [[v.runner[0],.85-v.slide*.43,v.runner[2]],[0,1.18,18.4]]
       .map(q=>{const c=toC(q);return [${w}/2+c[0]/c[2]*cam.fl,.48*H-c[1]/c[2]*cam.fl,c[2]]});})()`);
     assert(both.every(([x,y,z])=>x>0&&x<w&&y>0&&y<410&&z>0),JSON.stringify({w,i,both}));
   }
 }
});
test('mobile steal mesh shares the fielding joints and leaves PC or distant rigs untouched',()=>{
 const c=vm.createContext({});
 vm.runInContext(`
  const N9E3={on:false}; const PM_S=1.85, CloseMesh={MIN_PITCH:95};
  let call;
  function n9DefenseJoints(j,kind,hand){return {j,kind,hand}}
  function pmShadow(){}
  function drawPM(p,project,opt){call={p,opt,front:project([0,.8,.4]),left:project([.1,.6,0])}}
  function pmUni(u){return u}
 `+section('function n9StealMesh(', 'function fig('),c);
 const call=(selector)=>vm.runInContext(selector,c);
 const p=call(`n9StealMesh([2,0,4],{jersey:'x'},'test',90,{player:{hand:'L'},stealMesh:'slide',stealFacing:[-1,1],look:'real'})&&call`);
 assert.equal(p.p.kind,'slide');assert.equal(p.p.hand,'L');
 assert.equal(p.opt.helmet,true);assert.equal(p.opt.glove,null);assert.equal(p.opt.look,'real');
 assert(p.front[0]<2&&p.front[2]>4&&p.front[1]>1);
 assert.equal(call("n9StealMesh([0,0,0],{},null,45,{stealMesh:'run',stealFacing:[-1,1]})"),false);
 assert.equal(call("n9StealMesh([0,0,0],{},null,130,{})"),false);
 assert.equal(call("N9E3.fig=true;n9StealMesh([0,0,0],{},null,130,{stealMesh:'run',stealFacing:[-1,1]})"),false);
 const f=call("N9E3.fig=false;n9StealMesh([0,0,0],{},null,120,{stealMesh:'groundPick',stealFacing:[0,-1]})&&call");
 assert.equal(f.opt.closeMesh,true);assert.equal(f.opt.helmet,false);assert.equal(f.opt.glove,'L');
});
test('wild throw and wild pitch use the same physical second-base turn and slide only at third',()=>{
 const js=scene();
 for(const [cause,age] of [['wildPitch',5],['throwError',6]]){
   js(`const ${cause}= {cause:'${cause}',player:G.bases[0]?.b||{id:1},t0:${age},g0:1.6*BL,g1:3*BL,v:7,duration:(1.4*BL+1.7)/7}`);
   const sample=offset=>js(`(()=>{NOW=${age}+(.4*BL${offset<0?'-':'+'}${Math.abs(offset)})/7;return n9RunnerExtraView(${cause})})()`);
   const left=sample(-.05), at=sample(0), right=sample(.05);
   assert.equal(at.extra,cause);assert.equal(at.slide,0);
   assert(Math.hypot(at.runner[0],at.runner[2]-38.8)<1e-8);
   assert(left.runner[0]>0&&right.runner[0]<0);
   assert(Math.abs(left.stealFacing[1]-right.stealFacing[1])<.10, 'runner heading rotates across the actual bag');
   assert(Math.hypot(...left.p.map((x,i)=>x-right.p[i]))<.2,'camera is continuous across the turn');
   assert.equal(js(`NOW=${age}+${cause}.duration-.18;n9RunnerExtraView(${cause}).slide > 0`),true);
   const end=js(`NOW=${age}+${cause}.duration+1;n9RunnerExtraView(${cause})`);
   assert.deepEqual(Array.from(end.runner),[-19.4,0,19.4]);assert.equal(end.running,false);assert.equal(end.slide,0);
 }
});
test('extra path requires the same recorded third-base runner and never leaks to PvP or noncareer',()=>{
 const js=scene();
 js("const original=G.bases[0].b; const runV=()=>7;");
 assert.equal(js("n9RunnerExtraPlan('throwError',original)"),null);
 js("G.bases=[null,{b:original},{b:{id:2}}]");
 assert.equal(js("n9RunnerExtraPlan('throwError',original)"),null);
 js("G.bases=[null,null,{b:original}];MODE='pvp'");
 assert.equal(js("n9RunnerExtraPlan('wildPitch',original)"),null);
 js("MODE='game';NET.on=true");
 assert.equal(js("n9RunnerExtraPlan('wildPitch',original)"),null);
 js("NET.on=false;G.careerBaseRunning=false");
 assert.equal(js("n9RunnerExtraPlan('wildPitch',original)"),null);
 js("G.careerBaseRunning=true");
 assert.equal(js("n9RunnerExtraPlan('wildPitch',original).player===original"),true);
});

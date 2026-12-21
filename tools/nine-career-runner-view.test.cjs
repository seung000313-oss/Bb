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
 `+section('function lookAt(', 'function clipNear(')+section('const n9RunnerViewScenes=','function setPitchCam('),ctx);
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

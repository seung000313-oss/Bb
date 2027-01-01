'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),crypto=require('crypto'),path=require('path');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const html=read('index.html'),studio=read('studio/forms/index.html'),formEngine=s=>s.slice(s.indexOf('/* FORM_ENGINE_BEGIN'),s.indexOf('/* FORM_ENGINE_END */'));
const box=vm.createContext({console,atob}),cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
vm.runInContext('const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));'+read('assets/motion.js')+';'+cut('/* MOTD: assets/motion.js */','function drawPM(')+';'+formEngine(html)+';this.F=fmFrame;this.D=FM_DEF;this.C=fmClean;',box);
const F=box.F,D=box.D;
const kinds=['over','three','side','under'],hands=['R','L'];
test('v14.1 default pitch drives pelvis at landing, braces lead, advances trailing foot sooner',()=>{
 for(const k of kinds)for(const hand of hands){
  const L=hand==='R'?'L':'R',R=hand;
  const old=t=>F(k,t,hand,{...D.p}),now=t=>F(k,t,hand,null);
  a.ok(now(-.15).pel[2]>old(-.15).pel[2]+.025,k+hand);
  a.ok(now(-.15).pel[1]<=old(-.15).pel[1]+1e-8,k+hand);
  const angle=j=>Math.acos(Math.max(-1,Math.min(1,j['kn'+L].map((x,i)=>j['hip'+L][i]-x).reduce((x,y,i)=>x+y*(j['an'+L][i]-j['kn'+L][i]),0)/(.245*.25))));
  a.ok(angle(now(-.15))<angle(old(-.15))-.10,k+hand);
  a.ok(angle(now(.1))>angle(old(.1)),k+hand);
  a.ok(now(-.2)['an'+L][1]<old(-.2)['an'+L][1]-.009,k+hand);
  a.ok(now(.27)['an'+R][2]>old(.27)['an'+R][2]+.06,k+hand);
  for(let t=-.15;t<=.36;t+=.01){a.ok(Math.abs(now(t)['an'+L][2]-.829)<1e-3);a.ok(Math.abs(now(t)['an'+L][1]-.057)<1e-3)}
  a.deepEqual(now(0),old(0));
 }
});
test('all default arm slots and both hands have continuous motion, planted cleats and defined limb endpoints',()=>{
 for(const k of kinds)for(const hand of hands){
  let prev=null;const front=hand==='R'?'L':'R',rear=hand;
  for(let i=-900;i<=1200;i+=2){
   let j=F(k,i/1000,hand,null);
   a.ok(Math.min(j.toeL[1],j.toeR[1])>=.02599);
   a.ok(Math.min(j['an'+front][1],j['an'+rear][1])<=.116,k+hand+i);
   for(const [key,p] of Object.entries(j)){
    a.ok(p.every(Number.isFinite));
    if(prev)a.ok(Math.hypot(...p.map((v,j)=>v-prev[key][j]))<.052,k+hand+i+key);
   }
   for(const s of ['L','R'])for(const [u,v,d] of [['hip','kn',.245],['kn','an',.25],['sh','el',.17],['el','ha',.175]]){
    const r=Math.hypot(...j[u+s].map((x,i)=>x-j[v+s][i]));a.ok(Math.abs(r-d)<1e-8)
   }
   prev=j;
  }
 }
});
test('form studio shares exact game motion engine and uses the default engine on unchanged sliders',()=>{
 a.equal(formEngine(html),formEngine(studio));a.match(studio,/function studioForm\(Q\)\{return fmClean\(Q,type\)\|\|\(type==='b'\?n9DefaultBatForm\(card\):FM_DEF.p\)\}/);
});

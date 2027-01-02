'use strict';
const fs=require('fs'),vm=require('vm'),test=require('node:test'),assert=require('node:assert/strict'),path=require('path');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),engine=fs.readFileSync(path.join(root,'engine/pc-three.js'),'utf8');
const cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const cx=vm.createContext({console,atob,NOW:10,captures:[]});
vm.runInContext(`
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),lerp=(a,b,t)=>a+(b-a)*t,ease=t=>t*t*(3-2*t);
const PM_S=1.85,WIND=.9,curH=b=>b.hand,n9Body=b=>({h:b.height}),fmPick=b=>b.form||null;
const st={},NET={on:false},humanBat=()=>true,N9E3={fig:false,cur:null},n9Draw=(b,wp,fn)=>fn();
function batterVisual(b,u,wp,bun,pose){captures.push({wp:wp.slice(),pose,cur:N9E3.cur,bun});return wp;}
`+fs.readFileSync(path.join(root,'assets/motion.js'),'utf8')+';'+cut('/* MOTD: assets/motion.js */','function drawPM(')+';'+cut('/* FORM_ENGINE_BEGIN','/* FORM_ENGINE_END */')+';'+cut('const BUNT_PJ=','function batterPM')+';'+cut("let n9BatAnchorKey=", 'function batterVisual')+';this.F=fmFrame;this.D=FM_DEF;this.form=n9DefaultBatForm;this.map=batterMap;this.back=n9BatterZ;this.shoe=n9BatShoeBounds;this.draw=batter;this.st=st;this.E=N9E3;',cx);
const step=(b,fig,patch={},now=10)=>{
 for(const k of Object.keys(cx.st))delete cx.st[k];
 Object.assign(cx.st,{mode:'ready',swingAt:-9,fs:0,...patch});
 cx.E.fig=fig;cx.NOW=now;cx.draw(b,{});
 return cx.captures.pop();
};
const same=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} vs ${b}`);
const cases=[
 ['ready',{},10],['windup',{mode:'windup',until:10.35,pitch:{wind:.9}},10],
 ['flight',{mode:'flight',fs:9.65,pitch:{D:.7}},10],
 ['swing-load',{mode:'flight',swingAt:10,_bt:-.22},10.02],
 ['contact',{mode:'flight',swingAt:10,_bt:-.22},10.07],
 ['follow',{mode:'post',swingAt:10,_bt:-.22},10.30],
 ['recovery',{mode:'post',swingAt:10,_bt:-.22},10.85],
 ['idle-after',{mode:'ready',swingAt:10,_bt:-.22},11.41],
 ['check-start',{mode:'flight',fs:9.5,pitch:{D:.65},checkSwing:{t0:9.99,dur:.28,progress:.35},_bt:-.18},10],
 ['check-recovery',{mode:'post',fs:9.5,pitch:{D:.65},checkSwing:{t0:9.8,dur:.28,progress:.35},_bt:-.18},10],
 ['bunt',{mode:'ready',buntNext:true},10]
];
test('same actual ready root for all animation phases, both canvas and PC3D, both handednesses and body heights/custom forms',()=>{
 for(const hand of ['L','R'])for(const height of [.93,.97,1,1.08,1.13])for(const form of [null,{...cx.D.b,width:.09,open:-.08,crouch:.13,front:.4,step:-.1}]){
  const b={hand,height,power:76,contact:64,form},ready=cx.F('bat',-.8,hand,form||cx.form(b)),front=Math.max(...['anL','anR','toeL','toeR'].map(k=>ready[k][2]))*1.85*height;
  const expected=cx.back(b,{h:height},hand,form||cx.form(b));
  assert.ok(expected<=.75-Math.max(0,.75+front-(.90-.035-.09))+1e-9);
  for(let i=0;i<=850;i++){const shoe=cx.shoe(cx.F('bat',-.8+i/500,hand,form||cx.form(b))); assert.ok(expected+shoe.front*1.85*height<=1-.035+1e-6, 'front shoe out');assert.ok(expected+shoe.rear*1.85*height>=-.9+.035-1e-6,'rear shoe out');}
  assert.ok(expected<.75);
  for(const [phase,st,now] of cases)for(const fig of [false,true]){
   const r=step(b,fig,st,now);
   same(r.wp[2],expected);same(r.wp[0],hand==='R'?-.95:.95);
   if(fig){same(r.cur.wp[2],expected);assert.equal(r.cur.pose,'bat')}
   assert.equal(cx.E.cur,null);
  }
 }
});
test('all existing pose joints, hand grip, and contact geometry receive the same z translation rather than changed animation',()=>{
 for(const hand of ['L','R'])for(const height of [.93,1,1.13]){
  const b={hand,height,power:80,contact:55};
  const ready=step(b,false).wp[2],d=ready-.75;
  for(const [phase,st,now] of cases){
   const r=step(b,true,st,now),raw=r.pose.J,old=cx.map(hand,.75),moved=cx.map(hand,r.wp[2]);
   for(const p of Object.values(raw)){const a=old(p),v=moved(p);same(a[0],v[0]);same(a[1],v[1]);same(v[2]-a[2],d)}
   const oldLength=Math.hypot(...old(raw.batT).map((v,i)=>v-old(raw.batK)[i]));
   const newLength=Math.hypot(...moved(raw.batT).map((v,i)=>v-moved(raw.batK)[i]));
   same(oldLength,newLength);
  }
 }
});
test('shared anchor forwarded to exact draw paths without adjusting pitch logic or studio keyframes',()=>{
 assert.match(html,/batterPM\(b,u,pose,h,wp\[2\]\)/);
 assert.match(html,/map:batterMap\(pose.hand,wp\[2\]\)/);
 assert.match(html,/n9Draw\(b,wp,\(\)=>batterVisual/);
 assert.match(html,/HR_SIDE\?\[side\*\.95,0,n9BatterZ\(bb\)\]/);
 assert.match(engine,/const g = cur.pm.map\(p\); Q\[k\] = G\(g\[0\], g\[1\], g\[2\]\).sub\(base\).multiplyScalar\(bh\).add\(base\)/);
});

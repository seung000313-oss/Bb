const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');

function boot(entry, mobile){
 const listeners={}, cached=new Map(), el=()=>{
  const classes=new Set();
  return {dataset:{},style:{setProperty(){}},classList:{add(k){classes.add(k)},remove(k){classes.delete(k)},toggle(k,on){on?classes.add(k):classes.delete(k)},contains(k){return classes.has(k)}},setAttribute(){},addEventListener(){},append(){},querySelector(){return null},getContext(){return {}},getBoundingClientRect(){return {left:0,top:0,width:100,height:100}},setPointerCapture(){}};
 };
 const doc={querySelector(s){if(!cached.has(s))cached.set(s,el());return cached.get(s)},querySelectorAll(){return []},getElementById(){return null},createElement:el,addEventListener(){},head:el(),body:el(),documentElement:el()};
 doc.head.querySelectorAll=()=>[];
 const parent={n9DefenseVisualPrefs(w,h,dpr,mobile){return {quality:'high',fps:30,dpr:mobile?2.25:3}}}, window={parent,addEventListener(k,fn){listeners[k]=fn}};
 const scripts=[...fs.readFileSync(path.join(__dirname,'../defense-preview/career',entry),'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)];
 assert.equal(scripts.length,2);
 const ctx=vm.createContext({window,document:doc,ResizeObserver:class{observe(){}},requestAnimationFrame(){},location:{search:'?qa',origin:'https://example.com'},URLSearchParams,addEventListener(){},matchMedia(){return {matches:mobile}},navigator:{},devicePixelRatio:3,screen:{width:390,height:844},getComputedStyle(){return {}}});
 vm.runInContext(scripts[0][1],ctx);window.DefenseMath=ctx.DefenseMath;vm.runInContext(scripts[1][1],ctx);
 return {doc,q:window.labQA,receive(data){listeners.message({source:parent,origin:'https://example.com',data})},parent,init(mode){listeners.message({source:parent,origin:'https://example.com',data:{type:'n9-defense-init',run:'a'.repeat(32),mode,look:{gear:{catchError:.45}}}})},inspect:expr=>vm.runInContext(expr,ctx)};
}

for(const [entry,mobile] of [['index.html',false],['mobile/index.html',true]]) {
 test(entry+' inherits parent rendering preferences, keeps standalone fallback safe and caps FPS',()=>{
  const t=boot(entry,mobile);const p=t.inspect('n9DefensePrefs(390,844)');assert.equal(p.quality,'high');assert.equal(p.fps,30);assert.equal(p.dpr,mobile?2.25:3);
  delete t.parent.n9DefenseVisualPrefs;t.inspect('localStorage={getItem:()=>JSON.stringify({quality:"low",fps:120})}');
  const low=t.inspect('n9DefensePrefs(390,844)');assert.equal(low.quality,'low');assert.equal(low.fps,120);assert.equal(low.dpr,.9);
  t.inspect('visualPrefs={quality:"high",fps:30,dpr:2};visualNext=null');
  assert.equal(t.inspect('Array.from({length:120},(_,i)=>n9DefenseRenderDue(i*1000/120)).filter(Boolean).length'),30);
  assert.equal(t.q.visualQA().officials.length,0,'standalone unchanged');
 });
 test(entry+' actual catcher throw yields only 2B out and first-person plate ump hidden',()=>{
  const t=boot(entry,mobile);t.inspect('setTimeout=()=>1;Math.random=()=>0');t.init('c');t.q.setShakeRandom(()=>.99);t.q.action();
  const s=t.q.state;
  for(let i=0;i<300&&s.phase==='ball';i++){t.q.step(.01);t.q.visualQA();}
  assert.equal(s.phase,'decision');assert.equal(t.q.visualQA().officials.length,3);
  assert.ok(!t.q.visualQA().officials.find(x=>x.slot==='UHP'));
  t.q.send('a');
  for(let i=0;i<500&&s.phase!=='done';i++){t.q.step(.01);t.q.visualQA();}
  assert.equal(s.phase,'done');assert.equal(t.inspect('careerResult'),'defense_success');
  const v=t.q.visualQA();assert.equal(v.officials.find(x=>x.slot==='U2').official.call,'out');assert.ok(v.officials.filter(x=>x.slot!=='U2').every(x=>!x.official.call));
  assert.ok(v.officials.every(x=>x.p.z>x.faceTo.z));
 });
 test(entry+' plate umpire centred and looking at mound until an actual home play',()=>{
  const t=boot(entry,mobile);t.inspect('setTimeout=()=>1;Math.random=()=>0');t.init('if');
  const hp=()=>t.q.visualQA().officials.find(x=>x.slot==='UHP'),normal=()=>{let a=hp();assert.equal(a.p.x,0);assert.equal(a.p.z,-2.55);assert.equal(a.faceTo.x,0);assert.equal(a.faceTo.z,18)};
  normal();
  t.inspect("S.phase='throw';S.to=P(21,20);S.runners=[];elapsed=1");normal();
  t.inspect("S.to=P(0,0);elapsed=2");for(let i=0;i<12;i++){t.inspect('elapsed+=.1');hp()}assert.ok(hp().p.x>2);assert.equal(hp().faceTo.z,0);
  t.inspect("S.phase='ready';S.to=null;elapsed+=.1");normal();
  t.inspect("S.phase='ball';S.runners=[{id:'3',p:P(-3,2)}];elapsed+=.1");for(let i=0;i<12;i++){t.inspect('elapsed+=.1');hp()}assert.ok(hp().p.x>2);assert.equal(hp().faceTo.z,0);
 });
 test(entry+' actual liner double play outcome stays unchanged and visual call tracks first base',()=>{
  const t=boot(entry,mobile);t.inspect('setTimeout=()=>1;Math.random=()=>0');
  t.receive({type:'n9-defense-init',run:'a'.repeat(32),mode:'if',scenario:'liner_dp',pos:'SS'});
  assert.equal(t.q.visualQA().officials.length,4);t.q.action();const s=t.q.state;
  for(let n=0;n<120&&s.phase==='ball';n++){const goal=t.q.intercept(),dx=goal.x-s.h.x,dz=goal.z-s.h.z;t.q.setActiveDir(Math.hypot(dx,dz)<.3?null:Math.abs(dx)>Math.abs(dz)?(dx>0?'left':'right'):(dz>0?'down':'up'));t.q.step(.01);t.q.visualQA();}
  assert.equal(s.phase,'decision');assert.equal(s.outs,1);t.q.action();
  for(let n=0;n<450&&s.phase!=='done';n++){t.q.step(.01);t.q.visualQA();}
  assert.equal(s.phase,'done');assert.equal(s.outs,2);assert.equal(t.inspect('careerResult'),'defense_success');assert.equal(t.q.visualQA().officials.find(x=>x.slot==='U1').official.call,'out');
 });
}

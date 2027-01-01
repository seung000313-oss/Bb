const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');

function boot(entry, mobile){
 const listeners={}, cached=new Map(), el=()=>{
  const classes=new Set();
  return {dataset:{},style:{setProperty(){}},classList:{add(k){classes.add(k)},remove(k){classes.delete(k)},toggle(k,on){on?classes.add(k):classes.delete(k)},contains(k){return classes.has(k)}},setAttribute(){},addEventListener(){},append(){},querySelector(){return null},getContext(){return new Proxy({createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})}, {get:(o,k)=>k in o?o[k]:()=>{}})},getBoundingClientRect(){return {left:0,top:0,width:100,height:100}},setPointerCapture(){}};
 };
 const doc={querySelector(s){if(!cached.has(s))cached.set(s,el());return cached.get(s)},querySelectorAll(){return []},getElementById(){return null},createElement:el,addEventListener(){},head:el(),body:el(),documentElement:el()};
 doc.head.querySelectorAll=()=>[];
 const parent={n9DefenseVisualPrefs(w,h,dpr,mobile){return {quality:'high',fps:30,dpr:mobile?2.25:3}}}, window={parent,addEventListener(k,fn){listeners[k]=fn}};
 const scripts=[...fs.readFileSync(path.join(__dirname,'../defense-preview/career',entry),'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)];
 assert.equal(scripts.length,2);
 const ctx=vm.createContext({window,document:doc,Path2D:class{},ResizeObserver:class{observe(){}},requestAnimationFrame(){},location:{search:'?qa',origin:'https://example.com'},URLSearchParams,addEventListener(){},matchMedia(){return {matches:mobile}},navigator:{},devicePixelRatio:3,screen:{width:390,height:844},getComputedStyle(){return {}}});
 vm.runInContext(scripts[0][1],ctx);window.DefenseMath=ctx.DefenseMath;vm.runInContext(scripts[1][1],ctx);
 return {doc,q:window.labQA,receive(data){listeners.message({source:parent,origin:'https://example.com',data})},parent,init(mode){listeners.message({source:parent,origin:'https://example.com',data:{type:'n9-defense-init',run:'a'.repeat(32),mode,look:{gear:{catchError:.45}}}})},inspect:expr=>vm.runInContext(expr,ctx)};
}


for(const [entry,mobile] of [['index.html',false],['mobile/index.html',true]]) test(entry+' renders real career scene through shared parent renderer; safe fallback',()=>{
 const t=boot(entry,mobile);let on=true,ok=true,worldCalls=[],canvasCalls=0,released=0;
 const park=()=>true;
 park.render3D=(g,w,h,view,actors,ball,day)=>{worldCalls.push({w,h,view,actors:Array.from(actors),ball,day});return ok};
 park.release3D=()=>released++;
 t.parent.N9Engine3D={enabled:()=>on};t.parent.n9CreateDefenseField=()=>park;t.parent.n9DrawDefenseRig=()=>canvasCalls++;
 t.inspect('setTimeout=()=>1;Math.random=()=>0');
 t.receive({type:'n9-defense-init',run:'a'.repeat(32),mode:'of',pos:'CF'});
 t.q.resize();t.q.render();assert.equal(worldCalls.length,1);assert.equal(canvasCalls,0);assert.equal(t.doc.body.dataset.graphicsRenderer,'three-shared');
 const w=worldCalls[0];assert.equal(w.view.DPR,mobile?2.25:3);assert.ok(w.actors.some(x=>x.opts.kind==='umpire'));assert.ok(w.actors.some(x=>x.opts.own));assert.ok(w.actors.every(x=>x.wp.length===3&&x.wp.every(Number.isFinite)));
 t.q.action();t.q.step(.15);t.q.render();assert.ok(Array.isArray(worldCalls.at(-1).ball));
 const state=JSON.stringify({h:t.q.state.h,t:t.q.state.t,phase:t.q.state.phase,ball:t.q.state.ball});
 ok=false;t.q.render();assert.equal(released,1);assert.ok(canvasCalls>0);assert.equal(t.doc.body.dataset.graphicsRenderer,'canvas');assert.equal(JSON.stringify({h:t.q.state.h,t:t.q.state.t,phase:t.q.state.phase,ball:t.q.state.ball}),state,'visual failure cannot mutate gameplay');
 on=false;const n=worldCalls.length;t.q.render();assert.equal(worldCalls.length,n);
});
for(const [entry,mobile] of [['index.html',false],['mobile/index.html',true]]) test(entry+' catcher first-person forwards real participants and excludes plate umpire',()=>{
 const t=boot(entry,mobile);let packets;
 const park=()=>true;park.render3D=(g,w,h,v,a)=>{packets=Array.from(a);return true};park.release3D=()=>{};
 t.parent.N9Engine3D={enabled:()=>true};t.parent.n9CreateDefenseField=()=>park;t.parent.n9DrawDefenseRig=()=>assert.fail('duplicate canvas player');
 t.init('c');t.q.resize();t.q.render();assert.ok(packets.some(a=>a.opts.kind==='batter'));assert.ok(packets.some(a=>a.opts.kind==='pitcher'));assert.ok(packets.some(a=>a.opts.kind==='umpire'));assert.ok(!packets.some(a=>a.opts.plate));
});
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
test('parent bridge uses exact shared engine instance and virtual eye, restores park state',()=>{
 const start=html.indexOf('window.n9CreateDefenseField=function'),end=html.indexOf('// Photograph the same stadium layer',start);let sent,subs=[],park='old',builds=0;
 const engine={enabled:()=>true,renderInto(spec,target,submit){sent=spec;submit(this);return true},ball(...x){subs.push(x)},hide(){}};
 const c=vm.createContext({window:{N9Engine3D:engine},PARKS:[{id:'jamsil'}],PARK:{id:'old'},n9ParkSnapshot(){return park},n9UseParkSnapshot(p){park=p},configureParkGeometry(p){park=p},buildStands(){},n9FieldView:null,N9_GRAPHICS:{quality:'high'},n9BuildEnginePark(own){builds++;return {key:own,id:park}},n9Defense3DRig(E,a){assert.strictEqual(E,engine);subs.push(a)},parkBoardTitle:()=>park,performance:{now:()=>1234},console,ctx:null,W:0,H:0,cam:{fl:0,cy:0}});
 vm.runInContext('let n9DefenseRenderAt=-Infinity;'+html.slice(start,end),c);
 const draw=c.window.n9CreateDefenseField({park:'jamsil',assets:[]});assert.equal(park,'old');
 const view={x:2,y:3,z:4,fx:0,fz:1,fl:250,horizon:320,DPR:2,score:'1:0',hideHome:true},actors=[{wp:[2,0,9],id:'a',opts:{}}];
 assert.equal(draw.render3D({},390,600,view,actors,[1,1,3],.3),true);assert.equal(park,'old');assert.equal(c.n9FieldView,null);assert.equal(builds,1);assert.equal(sent.park.id,'jamsil');assert.ok(Math.abs(sent.cam.p[2]-.4)<1e-9);assert.equal(sent.cam.cy,320/600);assert.equal(sent.cam.fl,250);assert.equal(subs.length,2);
 // Compare projected x/y to the actual child denominator; same geometry, no HUD drift.
 const x=5,y=1,z=10;let oldX=195+(x-view.x)*view.fl/(z-view.z+3.6),newX=195+(x-sent.cam.p[0])*sent.cam.fl/(z-sent.cam.p[2]);assert.ok(Math.abs(oldX-newX)<1e-9);
 assert.equal(draw.render3D({},390,600,view,actors,null,.3),true);assert.equal(builds,1);
 engine.enabled=()=>false;assert.equal(draw.render3D({},390,600,view,actors,null,.3),false);
});
test('engine renderInto performs actual begin/submit/end then synchronous copy only on success',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../engine/pc-three.js'),'utf8'),a=source.indexOf('  renderInto(spec, target, submit) {'),b=source.indexOf('  lite: LITE,',a);
 let order=[],success=true;const c=vm.createContext({begin(){order.push('begin')},end(){order.push('end');return success},frameOpen:true,hide(){order.push('hide')},glCanvas:{},console:{warn(){}}});
 const e=vm.runInContext('({enabled:()=>true,'+source.slice(a,b)+'})',c);
 let target={drawImage(){order.push('copy')}};assert.equal(e.renderInto({W:390,H:600},target,()=>order.push('submit')),true);assert.deepEqual(order,['begin','submit','end','copy']);
 success=false;order=[];assert.equal(e.renderInto({W:390,H:600},target,()=>order.push('submit')),false);assert.deepEqual(order,['begin','submit','end']);
});
test('parent submits normal player rig, original motion map and official/catcher equipment',()=>{
 const a=html.indexOf('function n9Defense3DRig('),b=html.indexOf('window.n9DrawDefenseRig=',a);const calls=[];
 const j={ftT:[0,0],ftG:[0,0]};
 const c=vm.createContext({N9_UMP_UNI:{jersey:'#17191e'},N9_UMP_READY:j,N9_UMP_REST:j,n9UmpPose:(p,call)=>({...p,call}),uniOf:()=>({jersey:'#fff'}),n9DefensePose:o=>({...j,kind:o.kind}),n9Body:()=>({h:1,w:1}),fmFrame:(arm,t,hand)=>({arm,t,hand}),pitchForm:()=>({}),fmPick:()=>({}),pitcherMap:wp=>p=>[wp[0]+p[0],wp[1]+p[1],wp[2]-p[2]],batterMap:hand=>p=>[(hand==='R'?-.95:.95)+p[0],p[1],.75+p[2]],n9DefenseLook:()=>({skin:'#fff'})});
 vm.runInContext(html.slice(a,b),c);
 const E={rig(...p){calls.push(p)}};
 for(const opts of [{kind:'pitcher',player:{hand:'L',arm:'side'},progress:.4},{kind:'batter',player:{hand:'R'},progress:.7,offense:true},{kind:'catcher',slot:'C'},{kind:'umpire',plate:true,call:'safe',age:.4},{kind:'run',slot:'runner',offense:true,runnerDistance:3}]){
  c.n9Defense3DRig(E,{wp:[1,0,10],id:calls.length,face:[0,-1],opts});
 }
 assert.equal(calls.length,5);
 assert.equal(calls[0][0].pm.J.arm,'side');assert.equal(calls[0][0].pm.hand,'L');assert.deepEqual(Array.from(calls[0][0].pm.map([0,0,0])),[1,0,10]);
 assert.equal(calls[1][0].pose,'bat');assert.deepEqual(Array.from(calls[1][0].pm.map([0,0,0])),[1,0,10]);assert.equal(calls[1][3].bat,true);
 assert.equal(calls[2][3].mitt,true);assert.equal(calls[2][3].mask,true);
 assert.equal(calls[3][3].umpire,true);assert.equal(calls[3][3].mitt,false);assert.equal(calls[3][1].call,'safe');assert.equal(calls[4][0].pose,'run');
});

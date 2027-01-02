'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const src=read('engine/pc-three.js'), html=read('index.html');
const init=src.slice(src.indexOf('const KEY ='),src.indexOf('let composer,'));
const tail=src.slice(src.lastIndexOf('E.on = wanted();'));
function fixture({search='',saved=null,desktop=true,fail=false,webgl=true}={}){
 const media={matches:desktop,addEventListener(_event,fn){this.change=fn}};
 let opens=0, hides=0;
 const c={location:{search},document:{title:'시그니처 나인'},window:{WebGL2RenderingContext:webgl?function(){}:undefined,matchMedia:()=>media,dispatchEvent:()=>{}},URLSearchParams,Event,console:{warn(){}},
 localStorage:{getItem:()=>saved,setItem:(key,v)=>{assert.equal(key,'n9_render_3d');saved=v}},
 init:()=>{opens++;return !fail},begin(){},rig(){},ball(){},end(){},clearCamera(){},hide:()=>{hides++}};
 vm.runInNewContext(init+tail,c);
 return {e:c.window.N9Engine3D,media,opens:()=>opens,hides:()=>hides,saved:()=>saved};
}
test('desktop rendering is lazy, persisted and can be disabled without recreating WebGL',()=>{
 const f=fixture();assert.equal(f.e.enabled(),false);assert.equal(f.opens(),0);
 assert.equal(f.e.setEnabled(true),true);assert.equal(f.saved(),'1');
 assert.equal(f.e.setEnabled(false),false);assert.equal(f.saved(),'0');assert.equal(f.hides(),1);
 assert.equal(f.e.setEnabled(true),true);assert.equal(f.opens(),1);
});
test('PC and legacy links retain defaults unless a preference exists',()=>{
 for(const search of ['?pc=1','?engine=three']){
   assert.equal(fixture({search}).e.enabled(),true);
   assert.equal(fixture({search,saved:'0'}).e.enabled(),false);
 }
 assert.equal(fixture({saved:'1'}).e.enabled(),true);
 assert.equal(fixture({search:'?pc=1&engine=2d'}).e.enabled(),false);
});
test('touch devices stay 2D until asked, then use the lite path; unsupported hardware remains 2D',()=>{
 for(const search of ['','?pc=1']){const f=fixture({desktop:false,search});assert.equal(f.e.lite,true);assert.equal(f.e.enabled(),false);assert.equal(f.opens(),0);assert.equal(f.saved(),null)}
 const phone=fixture({desktop:false});assert.equal(phone.e.setEnabled(true),true);assert.equal(phone.saved(),'1');assert.equal(phone.opens(),1);
 assert.equal(fixture({desktop:false,saved:'1'}).e.enabled(),true);
 const old=fixture({webgl:false,saved:'1'});assert.equal(old.e.enabled(),false);assert.equal(old.e.setEnabled(true),false);assert.equal(old.opens(),0);
 const fail=fixture({fail:true});assert.equal(fail.e.setEnabled(true),false);assert.equal(fail.e.failed,true);assert.equal(fail.saved(),'0');
});
test('phones and PCs load separate player models, and the phone set stays small',()=>{
 const c=JSON.parse(read('engine/models/players.json')),size=f=>fs.statSync(path.join(__dirname,'..','engine/models',f)).size;
 assert.deepEqual(Object.keys(c.mobile),Object.keys(c.models));
 assert.ok(Object.values(c.models).every(f=>!f.includes('/')&&size(f)>0));
 assert.ok(Object.values(c.mobile).every(f=>/^lite\/[\w-]+\.vrm$/.test(f)&&size(f)<1e6));
});
test('both settings screens register the rendering switch, including the hosted archive',()=>{
 for(const id of ['viewRender3D','settingsRender3D']){
  assert.ok(html.includes("n9RenderToggle('"+id+"'"));assert.ok(html.includes("n9BindRenderToggle(el.querySelector('#"+id+"'))"));
 }
 const entry=html.match(/src="(engine\/pc-three\.js\?v=[0-9]+(?:\.[0-9]+)*(?:-[a-z0-9-]+)?)"/)[1];assert.ok(read('versions/next.html').includes('src="../'+entry+'"'));
});
test('3D player drawing is only taken while the 3D engine is actually on',()=>{
 const line=html.match(/const N9E3=\{[^\n]*\};/)[0];
 const r=vm.runInNewContext(line+'const a=N9E3.fig;N9E3.on=true;const b=N9E3.fig;N9E3.figures=false;[a,b,N9E3.fig].join()');
 assert.equal(r,'false,true,false');
 assert.match(src,/figures: true,/);
});
test('3D pitcher and batter follow the same joints as the 2D drawing, including saved forms',()=>{
 assert.match(html,/N9E3\.cur\.pm=\{\.\.\.pitcherPose\(o\.pit\)/);assert.match(html,/const pose=batterPose\(b,bun\),body=n9Body\(b\)/);assert.match(html,/batterVisual\(b,u,wp,bun,pose\)/);assert.match(html,/N9E3\.cur\.pm=\{\.\.\.pose,batter:true,map:batterMap\(pose.hand,wp\[2\]\)/);
 assert.match(html,/function pitcherPM\([^\n]*pitcherPose\(pit\)/);assert.match(html,/function batterPM\(b,u,pose,height,z\)/);assert.match(html,/batterPM\(b,u,pose,h,wp\[2\]\)/);
 const m=JSON.parse(read('engine/models/players.json')).motions;assert.ok(m.run_sprint&&m.bat_idle);for(const v of Object.values(m))assert.ok(fs.existsSync(path.join(__dirname,'..','engine/models',v.file)));
});
test('the bat keeps moving from contact back to the stance, for the default and every saved form',()=>{
 const cut=(a,b)=>{const i=html.indexOf(a);return html.slice(i,html.indexOf(b,i))},box=vm.createContext({console,atob});
 vm.runInContext('const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));'+read('assets/motion.js')+';'+cut('/* MOTD: assets/motion.js */','function drawPM(')+';'+cut('/* FORM_ENGINE_BEGIN','/* FORM_ENGINE_END */')+';this.F=fmFrame;this.D=FM_DEF;this.C=fmClean',box);
 const forms=[['기본',box.D.b],...Object.entries(JSON.parse(read('data/forms.json')).name).filter(([,v])=>v.b).map(([n,v])=>[n,box.C(v.b,'b')])];
 for(const [n,f] of forms)for(let t=.03;t<.7;t+=.02){const a=box.F('bat',t,'R',f).batT,b=box.F('bat',t+.02,'R',f).batT;
  const v=Math.hypot(...a.map((x,i)=>x-b[i]))*1.85/.02;assert.ok(v>3,n+' '+t.toFixed(2)+' '+v.toFixed(1))}
});
test('the head never flips to the far side while the chest turns past the back',()=>{
 const box={Math,Object,Map,Set,Array,Number};box.globalThis=box;box.window=box;vm.createContext(box);vm.runInContext(read('assets/close-mesh.js'),box);
 const yaw=d=>{const r=d*Math.PI/180,g=box.CloseMesh.gaze([Math.sin(r),0,Math.cos(r)]);return Math.atan2(g[0],g[2])*180/Math.PI};
 for(let d=-170;d<170;d++){assert.ok(Math.abs(yaw(d+1)-yaw(d))<2);assert.ok(Math.abs(yaw(d)-d)<=81)}
 assert.ok(Math.abs(yaw(0))<1e-9);assert.ok(Math.abs(yaw(120))<=120);
});
test('recording the 2D park for 3D restores the drawing globals, even when drawing fails',()=>{
 const a=html.indexOf('function n9E3Mark('),code=html.slice(a,html.indexOf('function n9E3Park()',a));
 const run=body=>vm.runInNewContext(`let poly=1,polyS=2,pt=3,ctx=4,W=5,H=6;const N9E3={},console={error(){}},clamp=(v,a,b)=>Math.max(a,Math.min(b,v));function drawScene(){${body}}${code};JSON.stringify([n9E3Capture(),[poly,polyS,pt,ctx,W,H],N9E3.cap])`,{});
 const [items,globals,cap]=JSON.parse(run(`n9E3Mark('front');poly([[0,0,9],[1,0,9],[1,1,9]],'#123456');polyS([[0,0,9],[1,0,9]],'#fff',2);const p=pt([10,20,100]);ctx.fillStyle='#d00';ctx.fillRect(p.x-p.k,p.y,p.k*2,p.k)`));
 assert.deepEqual(globals,[1,2,3,4,5,6]);assert.equal(cap,null);
 assert.deepEqual(items.map(i=>i.t+i.m+i.c),['ffront#123456','lfront#fff','ffront#d00']);
 assert.deepEqual(items[2].p[0],[9,20,100]);assert.deepEqual(items[2].p[2],[11,19,100]);
 assert.deepEqual(JSON.parse(run('poly([[0,0,1],[1,0,1],[1,1,1]],"#000");throw new Error("x")')),[[],[1,2,3,4,5,6],null]);
});
test('infinity castle room: requested distances, stepped walls, valid drawing and ink brush lines',()=>{
 const box={Math,Object,Map,Set,Array,Error,String,parseInt};box.globalThis=box;vm.createContext(box);
 for(const f of ['assets/stadium-architecture.js','assets/stadium-concept-infinity-castle.js'])vm.runInContext(read(f),box);
 const c=box.NineInfinityCastle,p=c.stadium;assert.ok(c.has(p.id)&&!c.has('jamsil'));
 const D=a=>c.wallAt(a)[0],all=Array.from({length:181},(_,i)=>D(-45+i*.5));
 assert.ok(Math.abs(D(-45)-92)<.01&&Math.abs(D(45)-99)<.01&&Math.abs(D(0)-126)<.05);assert.equal(Math.max(...all),D(0));
 assert.ok(all.slice(1).filter((d,i)=>Math.abs(d-all[i])>4).length>=6);   // 방이 튀어나와 거리가 계단처럼 바뀐다
 const k=p.knots;assert.equal(k[0][0],-45);assert.equal(k.at(-1)[0],45);assert.ok(k.every((v,i)=>v.every(Number.isFinite)&&(!i||v[0]>k[i-1][0])));
 let n=0,bad=0,ink=0;const see=(q,col)=>{n++;if(col==='#15100d')ink++;assert.notEqual(col,'#c62a22');if(q.length<2||!q.every(v=>v.length>=3&&v.every(Number.isFinite))||!/^#[0-9a-f]{6}$/.test(col))bad++};
 const o=[[-90,0,5],[0,0,-24],[90,0,5],[5,0,135]],g={poly:see,line:see,pt:()=>null,ctx:{},w:1000,all:true,mark(){},outline:o};
 for(const f of ['roof','back','ground','wall'])c.draw(f,g);assert.ok(n>5000);assert.equal(bad,0);assert.ok(ink>200);
 assert.match(html,/groups\.push\(\['스페셜 구장',ids\]\)/);assert.ok(read('sw.js').includes(html.match(/assets\/stadium-concept-infinity-castle\.js\?v=[^"]+/)[0]));assert.match(src,/forceSinglePass: key === 'floor'/);
});
test('special parks: eleven themed fields with valid fences, drawing and offline cache',()=>{
 const box={Math,Object,Map,Set,Array,Error,String,parseInt};box.globalThis=box;vm.createContext(box);
 for(const f of ['assets/stadium-architecture.js','assets/stadium-concept-infinity-castle.js','assets/stadium-concept-specials.js'])vm.runInContext(read(f),box);
 const L=box.NineSpecialParks;assert.equal(L.map(s=>s.stadium.id).join(),'sea-temple,sky-island,moon-base,giant-desk,christmas-village,lava-crater,pyramid-desert,dino-jungle,cyber-grid,block-park,frozen-river');
 for(const s of L){const p=s.stadium,k=p.knots;assert.ok(s.has(p.id)&&!s.has('jamsil'));assert.equal(k[0][0],-45);assert.equal(k.at(-1)[0],45);
  assert.ok(k.every((v,i)=>v.every(Number.isFinite)&&v[1]>=94&&v[1]<=150&&v[2]>=1&&v[2]<=12&&(!i||v[0]>k[i-1][0])),p.id);assert.ok(!p.carry||(p.carry>=.9&&p.carry<=1.3));
  for(const c of [p.th.turf.grass,p.th.turf.dirt,p.th.turf.mound,p.th.turf.rubber])assert.match(c,/^#[0-9a-f]{6}$/);
  let n=0,bad=0,marks=0;const see=(q,col)=>{n++;if(q.length<2||!q.every(v=>v.length>=3&&v.every(Number.isFinite))||!/^#[0-9a-f]{6}$/.test(col))bad++};
  for(const hideHome of [false,true])for(const f of ['roof','back','ground','wall'])s.draw(f,{poly:see,line:see,pt:()=>null,ctx:{},w:1000,all:true,hideHome,mark(m){if(m==='fieldMarks')marks++},outline:[[-90,0,5],[0,0,-24],[90,0,5],[5,0,135]]});
  assert.ok(n>800,p.id+n);assert.equal(bad,0,p.id);assert.equal(marks,2)}
 assert.match(read('sw.js'),/stadium-concept-specials\.js\?v=14\.3/);
});
test('new special parks: no even-sided concave shapes for the 3D strip path, and fumbles stay inside the wall',()=>{
 const box={Math,Object,Map,Set,Array,Error,String,parseInt};box.globalThis=box;vm.createContext(box);
 for(const f of ['assets/stadium-architecture.js','assets/stadium-concept-infinity-castle.js','assets/stadium-concept-specials.js'])vm.runInContext(read(f),box);
 for(const s of box.NineSpecialParks.slice(4)){let even=0;const see=q=>{if(q.length>4&&q.length%2===0)even++};
  for(const f of ['back','ground','wall'])s.draw(f,{poly:see,line(){},mark(){},outline:[[-90,0,5],[0,0,-24],[90,0,5],[5,0,135]]});assert.equal(even,0,s.stadium.id)}
 const code=html.match(/function n9FumIn\(h\)\{[\s\S]*?\n\s+if\(r>1.*\n/)[0];
 for(let a=0;a<360;a+=5)for(const th of [-44,-20,0,20,44])for(const d of [60,96,99.4]){
  const t=th*Math.PI/180,k=a*Math.PI/180,h={land:[Math.sin(t)*d,0,Math.cos(t)*d],fum:{dx:Math.sin(k),dz:Math.abs(Math.cos(k))*.6+.4}};
  vm.runInNewContext(code+'n9FumIn(h)',{h,Math,fence:()=>100,D2R:Math.PI/180});
  for(let q=0;q<=5;q+=.25)assert.ok(Math.hypot(h.land[0]+h.fum.dx*q,h.land[2]+h.fum.dz*q)<100)}
});
test('special parks: 3D uses its own solid models, and candy canes and obelisks stand in for the foul poles',()=>{
 const box={Math,Object,Map,Set,Array,Error,String,parseInt};box.globalThis=box;vm.createContext(box);
 for(const f of ['assets/stadium-architecture.js','assets/stadium-concept-infinity-castle.js','assets/stadium-concept-specials.js'])vm.runInContext(read(f),box);
 const L=box.NineSpecialParks,models=src.slice(src.indexOf('const PARK_MODELS'),src.indexOf('function buildForms('));
 for(const s of L)assert.ok(models.includes(`'${s.stadium.id}'(B) {`),s.stadium.id);
 assert.match(src,/if \(drawn\(it\)\) return;/);assert.match(src,/if \(!th\.ownPole\)/);assert.match(html,/if\(!th\.ownPole\)/);
 assert.equal(L.filter(s=>s.stadium.th.ownPole).map(s=>s.stadium.id).join(),'christmas-village,pyramid-desert,cyber-grid,block-park,frozen-river');
 // 폴대 대신 선 모형은 파울 라인 위, 높이 26m 이상
 for(const s of L.filter(s=>s.stadium.th.ownPole))for(const side of [-1,1]){let top=0;const see=q=>{for(const v of q)if(Math.abs(Math.atan2(v[0],v[2])*180/Math.PI-side*45)<1.2&&Math.hypot(v[0],v[2])<98)top=Math.max(top,v[1])};
  for(const f of ['back','ground','wall'])s.draw(f,{poly:see,line:see,mark(){},outline:[[-90,0,5],[0,0,-24],[90,0,5],[5,0,135]]});assert.ok(top>=26,s.stadium.id+side+' '+top)}
 // 선물 상자: 이웃한 색이 겹치지 않고 놓인 방향이 제각각
 const g=L.find(s=>s.stadium.id==='christmas-village').stadium.gifts;assert.equal(g.length,12);assert.ok(new Set(g.map(v=>v[5])).size>=6);g.forEach((v,i)=>i&&assert.notEqual(v[5],g[i-1][5]));
 const turn=g.map(([a,r,b,q])=>{const p=(t,d)=>[Math.sin(t*Math.PI/180)*d,Math.cos(t*Math.PI/180)*d],[x,z]=p(a,r),[u,w]=p(b,q);return Math.round((Math.atan2(w-z,u-x)*180/Math.PI+(a+b)/2)*10)/10});assert.ok(Math.max(...turn)-Math.min(...turn)>12,turn.join());
});
test('cyber grid: bases light up with a runner, the fence flashes where the ball hit and 2D and 3D share the live layer',()=>{
 const box={Math,Object,Map,Set,Array,Error,String,parseInt};box.globalThis=box;vm.createContext(box);
 for(const f of ['assets/stadium-architecture.js','assets/stadium-concept-infinity-castle.js','assets/stadium-concept-specials.js'])vm.runInContext(read(f),box);
 const s=box.NineSpecialParks.find(s=>s.stadium.id==='cyber-grid'),run=fx=>{const o=[];s.live({poly(p,c,a=1){assert.ok(p.length>=3&&p.every(v=>v.length===3&&v.every(Number.isFinite)));assert.match(c,/^#[0-9a-f]{6}$/);assert.ok(a>=0&&a<=1);o.push([p,c])}},{now:5,calm:false,bases:[false,false,false],hits:[],...fx});return o};
 const near=(p,x,z)=>Math.hypot(p[0]-x,p[2]-z)<3,lit=(o,x,z)=>o.some(([p,c])=>near(p[0],x,z)&&parseInt(c.slice(1,3),16)>200&&parseInt(c.slice(5,7),16)<160);
 for(const calm of [false,true]){const o=run({calm,bases:[true,false,true]});assert.ok(lit(o,19.4,19.4));assert.ok(!lit(o,0,38.8));assert.ok(lit(o,-19.4,19.4));assert.ok(o.length<2500)}
 const quiet=run({}).length,hit=e=>run({hits:[{p:[28,2,112],t:5-e}]}).length;assert.ok(hit(.3)>quiet+10);assert.equal(hit(1.75),quiet);
 assert.match(html,/if\(!E3&&!HR_SIDE\)n9ParkLive\(\)/);assert.match(html,/fx:n9ParkFx\(\)/);assert.match(src,/drawLive\(s\.fx\)/);
});
test('infinity castle: homers bounce off every wall and never pass through the jutting rooms',()=>{
 const box={Math,Object,Map,Set,Array,Error,String,parseInt};box.globalThis=box;vm.createContext(box);
 for(const f of ['assets/stadium-architecture.js','assets/stadium-concept-infinity-castle.js'])vm.runInContext(read(f),box);
 const c=box.NineInfinityCastle,phys=require('../assets/ground-physics.js');assert.equal(c.stadium.th.pole,'#0b0a0a');
 let landed=0,n=0;
 for(let th=-44;th<=44;th+=2)for(const y of [2,9,20,40]){
  const a=th*Math.PI/180,q=d=>[d*Math.sin(a),y,d*Math.cos(a)];let d=60;while(!c.solid(...q(d))&&d<260)d+=.05;
  assert.ok(d<260,`벽이 없는 방향 ${th}도 ${y}m`);n++;
  const r=phys.rebound({p:q(d-.06),v:[28*Math.sin(a),-4,28*Math.cos(a)],solid:c.solid,skew:true,wallE:.42});
  for(const [,x,h,z] of r.S)assert.ok(h<.01||!c.solid(x,h,z),`${th}도 ${y}m에서 관통`);
  if(r.land!=null)landed++;
 }
 assert.ok(landed>n*.8);
 for(let x=-95;x<=95;x+=1.5)for(let z=20;z<=125;z+=1.5){if(Math.abs(x)>z)continue;const [a,b]=c.keepOut(x,z);assert.ok(!c.solid(a,1,b)||Math.hypot(x,z)<1,`야수가 벽 안에 있음 ${x},${z}`)}
});
test('pole homers drop back onto the field in both renderers and the 3D ball stays visible',()=>{
 const phys=require('../assets/ground-physics.js'),r=phys.rebound({p:[70,14,70],v:[-7,-2,-6]});
 assert.ok(r.land>0&&r.S.every(s=>s[2]>=0));assert.ok(Math.hypot(r.S.at(-1)[1],r.S.at(-1)[3])<Math.hypot(70,70));
 assert.match(html,/const r=h\.res==='HR'&&n9Rebound\(h\);if\(r&&tt>=r\.t0\)return NineGround\.at/);
 assert.match(html,/if\(flyOut\(h\)&&!h\.err&&u>=1\)return n9GloveBall\(h,tt\)/);
 assert.match(html,/WALLX\.solid\(q\[0\],q\[1\],q\[2\]\)/);assert.match(src,/const BALL_PX = 1\.05/);assert.match(src,/function flushBalls\(\)/);
});
test('3D runners use the running clips in every scene, not only when the pose says run',()=>{
 assert.match(src,/function moveOf\(/);assert.match(src,/'run_sprint'/);assert.match(src,/name: 'throw'|=== 'throw'/);
 assert.match(html,/const n9SlideClip=/);assert.match(html,/function n9ThrowNow\(/);
 assert.match(read('assets/stadium-concept-specials.js'),/id:'moon-base'[^\n]*pitchPlus:15/);assert.match(html,/velo\+=PARK\.pitchPlus\|\|0/);
});
test('3D motion runs on the game clock and a player keeps the same body model while on screen',()=>{
 const pl=read('engine/pc-players.js');
 assert.match(html,/N9Engine3D\.begin\(\{W,H,DPR,now:NOW/);assert.match(src,/Players\.setClock\(clock\)/);
 assert.match(src,/Players\.holding\(/);assert.match(pl,/export (?:const|function) holding/);
 const dense=vm.runInNewContext(pl.slice(pl.indexOf('function dense('),pl.indexOf('\n}',pl.indexOf('function dense('))+2)+';dense');
 const t=[...Array(31)].map((_,i)=>i/30),v=t.flatMap(x=>[Math.sin(x*6.2832),0,0]),[T,V]=dense(t,v,3);
 assert.equal(T.length,121);for(let i=0;i<T.length;i++)assert.ok(Math.abs(V[i*3]-Math.sin(T[i]*6.2832))<.002);
});
test('broadcast cameras move out of walls and stay put when nothing blocks them',()=>{
 const a=src.indexOf('const CELL = 4'),b=src.indexOf('// ---------- 시네마틱(3D 전용)');
 const c=vm.runInNewContext('let clock=0;'+src.slice(a,b)+`;({set(T){const cells=new Map();T.forEach((t,k)=>{const x=[t[0],t[3],t[6]].map(v=>Math.floor(v/CELL)),z=[t[2],t[5],t[8]].map(v=>Math.floor(v/CELL));for(let i=Math.min(...x);i<=Math.max(...x);i++)for(let j=Math.min(...z);j<=Math.max(...z);j++){const q=i*4096+j;if(!cells.has(q))cells.set(q,[]);cells.get(q).push(k)}});camGrid={cells,T:new Float32Array(T.flat())}},clearCamera,ok:(p,t)=>camClear([-p[0],p[1],p[2]],[-t[0],t[1],t[2]]),tick(d){clock+=d}})`);
 c.set([[-30,0,-10,30,0,-10,30,9,-10],[-30,0,-10,30,9,-10,-30,9,-10]]);   // 홈 뒤 10m의 높이 9m 벽
 const t=[0,1,18],free=[0,5,-4],hid=[0,5,-14];
 c.clearCamera(free,t,'a').forEach((v,i)=>assert.ok(Math.abs(v-free[i])<1e-9));
 assert.equal(c.ok(hid,t),false);assert.equal(c.ok(c.clearCamera(hid,t,'b'),t),true);
 let q;for(let i=0;i<60;i++){c.tick(1/60);q=c.clearCamera([0,5,-4-i*.2],t,'c');assert.equal(c.ok(q,t),true,`벽에 막힘 ${i}`)}
 assert.match(html,/clearCamera\(st\.cp\.slice\(\),st\.cl\.slice\(\),st\._camS\)/);
});
test('every stadium structure gets a material, edges and gap shading, and the depth pass never returns NaN',()=>{
 assert.match(src,/surfaced\(m\)/);assert.match(src,/new DepthPass\(\)/);
 for(const k of ['brick','wood','metal','concrete','glass','leaf','snow','rock','pad'])assert.match(src,new RegExp('K\\.'+k+'\\b'));
 assert.match(src,/dot\(n, n\) > 0\. \? normalize\(n\)/);   // 화면 가장자리에서 0 벡터를 정규화하면 화면 전체가 꺼진다
});
test('the sun crosses the sky with the innings, and night or special parks keep a fixed light',()=>{
 const a=src.indexOf('function moveSun('),f=src.slice(a,src.indexOf('\n}',a)+2);
 const V=()=>({x:0,y:0,z:0,set(x,y,z){this.x=x;this.y=y;this.z=z;return this},copy(v){return this.set(v.x,v.y,v.z)},add(v){return this.set(this.x+v.x,this.y+v.y,this.z+v.z)},multiplyScalar(k){return this.set(this.x*k,this.y*k,this.z*k)},normalize(){return this.multiplyScalar(1/Math.hypot(this.x,this.y,this.z))}});
 const run=(mode,day)=>{const c={sunMode:mode,sunT:null,sunAt:0,clock:0,D2R:Math.PI/180,sunDir:V(),formU:{uKey:{value:V().set(.4,.7,-.5)}},surfaceU:{uSun:{value:V()}},sunLight:{position:V(),target:{position:V()}},Math};vm.runInNewContext(f+`;moveSun(${day})`,c);return [c.sunDir.x,c.sunDir.y,c.sunDir.z]};
 for(const m of ['day','dusk']){const s=run(m,0),e=run(m,1);assert.ok(e[1]<s[1]-.1,`${m} 해가 낮아지지 않음`);assert.ok(e[1]>.3);assert.ok(Math.hypot(e[0]-s[0],e[2]-s[2])>.3)}
 for(const m of ['lamp','fixed'])assert.deepEqual(run(m,0),run(m,1));
 assert.match(html,/day:G\?/);
});
test('film finish runs after tone mapping, and phones skip the heavy passes',()=>{
 const at=k=>{const i=src.indexOf(k);assert.ok(i>0,k);return i};
 assert.ok(at('new OutputPass()')<at('new ShaderPass(FinishShader)'));   // 앞에서 색을 바꾸면 유니폼 색이 2D와 달라진다
 assert.match(src,/shadowMap\.type = THREE\.PCFShadowMap/);assert.match(src,/new BeamPass\(/);assert.match(src,/prefers-reduced-motion/);
 for(const k of ['normalMap','roughnessMap','metalnessMap'])assert.match(src,new RegExp(k));
 assert.match(src,/stadiumResources\.forEach\(r => r\.kept \|\| r\.dispose\(\)\)/);   // 계속 쓰는 질감을 구장 전환 때 버리면 안 된다
});
test('slides mix head-first and feet-first by situation, stay fixed within a play, and never mark the ball',()=>{
 const f=html.slice(html.indexOf('const SLIDE_HEAD='),html.indexOf('const slideJ='));
 const sty=vm.runInNewContext('const spK=()=>0,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));'+f+';n9SlideSty');
 const rate=k=>{let n=0;for(let i=0;i<4000;i++)n+=sty({name:'주자'+i%9},k,i*1.37)==='head';return n/4000};
 for(const [k,v] of [['steal',.6],['extra',.45],['force',.12],['home',.35],['back',1]])assert.ok(Math.abs(rate(k)-v)<.04,`${k} ${rate(k)}`);
 assert.equal(sty({name:'가'},'steal',12.34),sty({name:'가'},'steal',12.34));
 assert.match(html,/name:sty==='head'\?'dive':'slide'/);assert.match(read('engine/pc-players.js'),/data\.dive = /);
 assert.doesNotMatch(html,/n9BuntMarks/);
});
test('a negative step swaps which foot stands away from the plate without moving the other forms',()=>{
 const cut=(a,b)=>{const i=html.indexOf(a);return html.slice(i,html.indexOf(b,i))};
 const c=vm.createContext({atob,Buffer,console});
 vm.runInContext('const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));'+read('assets/motion.js')+';'+cut('/* MOTD: assets/motion.js */','function drawPM(')+';'+cut('/* FORM_ENGINE_BEGIN','/* FORM_ENGINE_END */')+';this.F=fmFrame;this.D=FM_DEF;this.C=fmClean',c);
 const lee=c.C(JSON.parse(read('data/forms.json')).name['이정후'].b,'b');assert.ok(lee.step<0);
 const gap=(f,t)=>{const J=c.F('bat',t,'R',f);return J.anR[0]-J.anL[0]};
 assert.ok(gap(lee,-.8)>.12,'뒷발이 바깥이어야 함');assert.ok(gap({...lee,step:.17},-.8)<-.12);
 let last=null;for(let t=-.8;t<=.9;t+=.01){const J=c.F('bat',t,'R',lee),K=c.F('bat',t,'R',{...lee,step:.17});
  for(const k of ['shL','shR','haL','haR','batT'])assert.ok(Math.hypot(J[k][0]-K[k][0],J[k][2]-K[k][2])<.01,`상체 ${k}가 달라짐 ${t.toFixed(2)}`);
 for(const k of ['anL','anR','knL','knR']){assert.ok(J[k].every(Number.isFinite));if(last)assert.ok(Math.hypot(...J[k].map((v,i)=>v-last[k][i]))<.06,`${k} 튐 ${t.toFixed(2)}`)}last=J}
});

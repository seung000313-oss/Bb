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
 init:()=>{opens++;return !fail},begin(){},rig(){},ball(){},end(){},hide:()=>{hides++}};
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
 assert.match(read('versions/next.html'),/src="\.\.\/engine\/pc-three\.js\?v=13"/);
});
test('3D player drawing is only taken while the 3D engine is actually on',()=>{
 const line=html.match(/const N9E3=\{[^\n]*\};/)[0];
 const r=vm.runInNewContext(line+'const a=N9E3.fig;N9E3.on=true;const b=N9E3.fig;N9E3.figures=false;[a,b,N9E3.fig].join()');
 assert.equal(r,'false,true,false');
 assert.match(src,/figures: true,/);
});
test('3D pitcher and batter follow the same joints as the 2D drawing, including saved forms',()=>{
 assert.match(html,/N9E3\.cur\.pm=\{\.\.\.pitcherPose\(o\.pit\)/);assert.match(html,/const q=batterPose\(b,bun\);N9E3\.cur\.pm=/);
 assert.match(html,/function pitcherPM\([^\n]*pitcherPose\(pit\)/);assert.match(html,/function batterPM\([^\n]*batterPose\(b,bun\)/);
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
 assert.match(html,/groups\.push\(\['스페셜 구장',ids\]\)/);assert.match(read('sw.js'),/stadium-concept-infinity-castle\.js\?v=13\.1/);assert.match(src,/forceSinglePass: key === 'floor'/);
});
test('special parks: four themed fields with valid fences, drawing and offline cache',()=>{
 const box={Math,Object,Map,Set,Array,Error,String,parseInt};box.globalThis=box;vm.createContext(box);
 for(const f of ['assets/stadium-architecture.js','assets/stadium-concept-infinity-castle.js','assets/stadium-concept-specials.js'])vm.runInContext(read(f),box);
 const L=box.NineSpecialParks;assert.equal(L.map(s=>s.stadium.id).join(),'sea-temple,sky-island,moon-base,giant-desk');
 for(const s of L){const p=s.stadium,k=p.knots;assert.ok(s.has(p.id)&&!s.has('jamsil'));assert.equal(k[0][0],-45);assert.equal(k.at(-1)[0],45);
  assert.ok(k.every((v,i)=>v.every(Number.isFinite)&&v[1]>=94&&v[1]<=150&&v[2]>=1&&v[2]<=12&&(!i||v[0]>k[i-1][0])),p.id);assert.ok(!p.carry||(p.carry>=.9&&p.carry<=1.3));
  for(const c of [p.th.turf.grass,p.th.turf.dirt,p.th.turf.mound,p.th.turf.rubber])assert.match(c,/^#[0-9a-f]{6}$/);
  let n=0,bad=0,marks=0;const see=(q,col)=>{n++;if(q.length<2||!q.every(v=>v.length>=3&&v.every(Number.isFinite))||!/^#[0-9a-f]{6}$/.test(col))bad++};
  for(const hideHome of [false,true])for(const f of ['roof','back','ground','wall'])s.draw(f,{poly:see,line:see,pt:()=>null,ctx:{},w:1000,all:true,hideHome,mark(m){if(m==='fieldMarks')marks++},outline:[[-90,0,5],[0,0,-24],[90,0,5],[5,0,135]]});
  assert.ok(n>800,p.id+n);assert.equal(bad,0,p.id);assert.equal(marks,2)}
 assert.match(read('sw.js'),/stadium-concept-specials\.js\?v=13\.1/);
});

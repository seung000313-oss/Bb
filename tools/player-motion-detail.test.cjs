'use strict';
const {test}=require('node:test'), a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const h=fs.readFileSync(process.env.N9_MOTION_HTML||'index.html','utf8');
const read=(s,e)=>h.slice(h.indexOf(s),h.indexOf(e,h.indexOf(s)));
const c=vm.createContext({});
const evalIn=x=>vm.runInContext(x,c);
evalIn(read('function runJ(ph','const lerpJ=')+read('function n9SwingStyle',h.includes('function n9BatterFrame')?'function n9BatterFrame':'function batterPM')+';const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));');
test('sprint and trot each keep at least one foot in stance, lift their other foot and preserve two anatomical legs',()=>{
 for(const jog of [false,true]) for(let i=-200;i<=200;i++){
   const o=evalIn('runJ('+i+'/31,'+jog+')');
   a.equal(Math.min(o.ftT[1],o.ftG[1]),0);
   for(const k of ['T','G']){
     const d=(x,y)=>Math.hypot(x[0]-y[0],x[1]-y[1]);
     a.ok(Math.abs(d(o.hip,o['kn'+k])-.247)<1e-10);
     a.ok(d(o['kn'+k],o['ft'+k])>.248&&d(o['kn'+k],o['ft'+k])<.283);
   }
 }
 const f=evalIn('runJ(0.52)'),j=evalIn('runJ(0.52,true)');
 a.ok(f.head[0]-f.hip[0]>j.head[0]-j.hip[0]+.04);
 for(const k of Object.keys(f)){const [x,y]=evalIn('[runJ(0).'+k+',runJ(2).'+k+']');a.ok(Math.hypot(x[0]-y[0],x[1]-y[1])<1e-10)}
});
test('default swing style separates power, contact and neutral without mutating stats',()=>{
 const result=evalIn('(()=>{const b={power:95,contact:62};return [n9SwingStyle(b),b,n9SwingStyle({power:50,contact:95}),n9SwingStyle({power:65,contact:65})]})()');
 a.deepEqual(JSON.parse(JSON.stringify(result)),[1,{power:95,contact:62},-1,3/28]);
});

test('career defense uses the same distance-based sprint as the runner POV',()=>{
 const c=vm.createContext({});
 const run=x=>vm.runInContext(x,c);
 run('const N9E3={on:false}; const READY={}; const MO={READY}; let ctx; let last; const canvas={save(){},restore(){},translate(){},scale(){}}; function n9DefenseLook(){} function n9Body(){} function uniOf(){return {}} function drawRig(x,y,height,j){last={j,mesh:false}} function n9DefenseMesh(x,y,height,j,uni,opts){last={j,mesh:true,helmet:opts.baseRunner}} const window={};'+
  read('function runJ(ph','const lerpJ=')+
  read('function n9BaseRunStep(', '// Steal POV:')+
  read('window.n9DrawDefenseRig=function','/* ===== v3.0'));
 for(const d of [0,.3,.9,3.7,8.5]){
  a.equal(run(`window.n9DrawDefenseRig(canvas,100,100,80,{kind:'run',offense:true,step:128,runnerDistance:${d}});last.mesh&&last.helmet`),true);
  a.equal(run(`JSON.stringify(last.j)===JSON.stringify(runJ(n9BaseRunStep(${d})))`),true);
  a.equal(run(`N9E3.on=true;window.n9DrawDefenseRig(canvas,100,100,40,{kind:'run',offense:true,step:0,runnerDistance:${d}});N9E3.on=false;JSON.stringify(last.j)===JSON.stringify(runJ(n9BaseRunStep(${d})))`),true);
 }
 a.equal(run("window.n9DrawDefenseRig(canvas,100,100,80,{kind:'run',offense:false,step:1});JSON.stringify(last.j)===JSON.stringify(runJ(1))"),true);
});
const mesh=()=>{
 const m=vm.createContext({atob});
 vm.runInContext('const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;'+fs.readFileSync('assets/motion.js','utf8')+';'+read('const PM=(()=>{','// 모델 좌표(신장=1)'),m);
 return x=>vm.runInContext(x,m);
};
test('player mesh detail follows screen height: a small pitcher stays under 700 faces and a close batter keeps its outline',()=>{
 const run=mesh();
 const n=(kind,opt)=>run(`PM.buildPlayer(motJ('${kind}',-.3,'R'),${opt}).length`);
 const full=n('over','{glove:"L"}'),mid=n('over','{glove:"L",lod:1}'),low=n('over','{glove:"L",lod:2}');
 a.ok(low<=700,'far pitcher '+low);a.ok(low<mid&&mid<full,[low,mid,full].join());
 const box=lod=>run(`(()=>{const p=PM.buildPlayer(motJ('bat',-.3,'R'),{batter:true,lod:${lod}}).flatMap(f=>f.v);return [0,1,2].flatMap(k=>[Math.min(...p.map(v=>v[k])),Math.max(...p.map(v=>v[k]))])})()`);
 const near=box(0);for(const lod of [1,2])box(lod).forEach((v,i)=>a.ok(Math.abs(v-near[i])<.02,'silhouette '+lod+':'+i));
});
test('detail level does not flicker when a player hovers at a threshold',()=>{
 const run=mesh();
 a.equal(run('pmLod("a",300)'),0);a.equal(run('pmLod("b",45)'),2);
 const seen=run('Array.from({length:40},(_,i)=>pmLod("c",PM_LOD[0]+(i%2?2:-2)))');
 a.equal(new Set(seen).size,1);
});

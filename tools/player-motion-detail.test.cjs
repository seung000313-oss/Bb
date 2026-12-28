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
  (h.includes('function n9DefensePose(')?read('function n9DefensePose(', 'function n9Defense3DRig('):'')+
  read('window.n9DrawDefenseRig=function','/* ===== v3.0'));
 for(const d of [0,.3,.9,3.7,8.5]){
  a.equal(run(`window.n9DrawDefenseRig(canvas,100,100,80,{kind:'run',offense:true,step:128,runnerDistance:${d}});last.mesh&&last.helmet`),true);
  a.equal(run(`JSON.stringify(last.j)===JSON.stringify(runJ(n9BaseRunStep(${d})))`),true);
  a.equal(run(`N9E3.fig=true;window.n9DrawDefenseRig(canvas,100,100,40,{kind:'run',offense:true,step:0,runnerDistance:${d}});N9E3.fig=false;JSON.stringify(last.j)===JSON.stringify(runJ(n9BaseRunStep(${d})))`),true);
 }
 a.equal(run("window.n9DrawDefenseRig(canvas,100,100,80,{kind:'run',offense:false,step:1});JSON.stringify(last.j)===JSON.stringify(runJ(1))"),true);
});

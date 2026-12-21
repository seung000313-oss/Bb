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

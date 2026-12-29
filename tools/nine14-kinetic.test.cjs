'use strict';
const test=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),crypto=require('crypto'),path=require('path');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
function boot(html){
 const cut=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a))),box=vm.createContext({console,atob});
 vm.runInContext('const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));'+read('assets/motion.js')+';'+cut('/* MOTD: assets/motion.js */','function drawPM(')+';'+cut('/* FORM_ENGINE_BEGIN','/* FORM_ENGINE_END */')+';this.F=fmFrame;this.D=FM_DEF;this.C=fmClean',box);
 return box;
}
const h=read('index.html'), b=boot(h);
const forms=JSON.parse(read('data/forms.json'));
const all=[...Object.values(forms.name||{}),...Object.values(forms.card||{})];
function digest(box,includeAll=false){
 const out=[];
 for(const k of ['over','three','side','under','bat'])for(const hand of ['R','L']){
 const typ=k==='bat'?'b':'p';
 for(const form of [box.D[typ],...(includeAll?all.filter(f=>f[typ]).map(f=>box.C(f[typ],typ)):[])]){
 const j=box.F(k,0,hand,form);
 out.push(Object.keys(j).sort().flatMap(k=>j[k].map(v=>Math.round(v*1e9))));
 }}
 return crypto.createHash('sha256').update(JSON.stringify(out)).digest('hex');
}
test('default pitch and bat impact coordinates exactly preserve pre-upgrade form geometry',()=>{
 a.equal(digest(b),'634087d99d3eae1ba6238af5b140107b2a04b6d5200d631ae101c616aa4a3fbf');
});
test('weighted preparation and recovery retain finite, anatomically linked no-jump motion',()=>{
 for(const k of ['over','three','side','under','bat'])for(const hand of ['R','L']){
  const typ=k==='bat'?'b':'p';let old=null;
  for(let i=-90;i<=120;i++){
   const j=b.F(k,i/100,hand,b.D[typ]);
   for(const [key,p] of Object.entries(j)){
    a.ok(p.every(Number.isFinite));
    if(old)a.ok(Math.hypot(...p.map((v,k)=>v-old[key][k]))<.32,k+':'+key+':'+i);
   }
   const ds=(x,y)=>Math.hypot(...j[x].map((v,i)=>v-j[y][i]));
   if(k==='bat')a.ok(Math.abs(ds('haL','haR')-.048)<1e-9);
   a.ok(Math.min(j.toeL[1],j.toeR[1])>=.02599);
   a.ok(Math.min(j.anL[1],j.anR[1])<.12||k!=='bat');
   old=j;
  }
 }
});
if(process.env.N9_KINETIC_BASELINE)console.log('BASELINE',digest(boot(fs.readFileSync(process.env.N9_KINETIC_BASELINE,'utf8'))), 'candidate',digest(b),'all saved before/after',digest(boot(fs.readFileSync(process.env.N9_KINETIC_BASELINE,'utf8')),true),digest(b,true));

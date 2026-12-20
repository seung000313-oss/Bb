'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const file=process.env.N9_MOTION_HTML||path.join(__dirname,'..','index.html');
const html=fs.readFileSync(file,'utf8');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const c=vm.createContext({});
vm.runInContext(`
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n)),lerp=(a,b,t)=>a+(b-a)*t,ease=t=>t*t*(3-2*t);
const BASES=[[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4]];
const names=['ftT','ftG','knT','knG','hip','neck','head','shT','shG','elT','elG','haT','haG'];
const PB=Object.fromEntries(names.map(k=>[k,[0,.5]])),lerpJ=(a,b,t)=>Object.fromEntries(names.map(k=>[k,a[k].map((x,i)=>lerp(x,b[k][i],t))]));
const HEADF=PB,SLIDE=PB,MO={REACHLOW:PB},slideD=x=>3.6*(1-(1-x)*(1-x)),toC=q=>q;
`+section('const BL=27.44','const runV=')+section('function n9HomeStride','function cutHomeObjs'),c);
const evalIn=x=>vm.runInContext(x,c);
const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
test('third is touched at the original distance, with a continuous turning tangent',()=>{
 const r=evalIn(`(()=>{const x=3*BL,e=1e-4;return [n9RoundThirdPoint(x),pathAt(x),n9RoundThirdPoint(x-e),n9RoundThirdPoint(x+e),pathAt(x-3.4),n9RoundThirdPoint(x-3.4),pathAt(x-1),n9RoundThirdPoint(x-1)]})()`);
 assert.equal(dist(r[0],r[1]),0);
 const a=r[0].map((x,i)=>(x-r[2][i])/1e-4),b=r[3].map((x,i)=>(x-r[0][i])/1e-4);
 assert(dist(a,b)<.001);
 assert.equal(dist(r[4],r[5]),0);
 assert(dist(r[6],r[7])>.05);
});
test('one sole is planted over each bag, at a range of runner speeds',()=>{
 for(const v of [4,5.3,6.4,7.3,8.7,10.4])for(const bag of [3,4]){
  const j=evalIn(`n9HomeApproachPose(${bag}*BL,${v},${v})`);
  assert([j.ftT,j.ftG].some(([x,y])=>Math.abs(x)<1e-6&&y<1e-6));
 }
});
test('home cutscene keeps the touch at d0 / runner speed, followed by monotonic runout',()=>{
 for(const speed of [4,6.25,8,10]) {
  const f=dt=>evalIn(`n9HomeRunnerFrame({d0:13},{v:${speed}},13/${speed}+${dt})`);
  assert(dist(f(0).q,[0,0,0])<1e-9);
  assert(f(-.01).q[2]>0);
  assert(f(.01).q[2]<0);
  let prev=0;
  for(const dt of [.08,.2,.35,.6,.9,.93,1.05]){
   const x=dist(f(dt).q,[0,0,0]);assert(x>=prev);prev=x;
  }
 }
});

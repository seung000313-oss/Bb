'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const cut=(x,y)=>html.slice(html.indexOf(x),html.indexOf(y,html.indexOf(x)));
const c=vm.createContext({});
vm.runInContext(`
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),lerp=(a,b,t)=>a+(b-a)*t,ease=x=>x*x*(3-2*x);
const BL=27.44,HOME=[0,0,0],BASES=[[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4]],OUTFIELDERS=['LF','CF','RF'];
const BAL={relayD:55,ifThr:19.5,thrV:13.7134};
const curH=b=>b.hand||'R',runV=b=>b.speed||7.5,bat1T=b=>b.first||4.1,bagDistance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const bnd=a=>100-(a-45)*1.2,P=(r,a)=>[r*Math.sin(a*Math.PI/180),0,r*Math.cos(a*Math.PI/180)];
`+cut('function n9ErrorBases(', 'function runPlan(')+cut('function n9RetiredDugout(', 'function n9InitRetiredRunner('),c);
const runner={hand:'R',speed:7.5,first:4.1},base=[19.4,0,19.4],dist=(p,q)=>Math.hypot(p[0]-q[0],p[2]-q[2]);
test('ground batter continues after actual out, touches first on original arrival time and stops beyond first',()=>{
 const h={res:'OUT',how:'GO',type:'gb',T:1.2,force:{reach:[4.2],legs:[{base:0,out:true,t1:2.3}]}};
 const before=JSON.stringify(h),r=c.n9RetiredRunnerRoute(h,runner),f=t=>c.n9RetiredRunnerAt(r,t);
 a.equal(r.kind,'ground');a.equal(r.firstAt,4.2);a.ok(f(2.4).speed>5);a.ok(dist(f(4.2).p,base)<1e-8);
 a.ok(dist(f(r.end-.1).p,base)>4);a.equal(f(r.end-.1).speed,0);a.equal(f(r.end+.1),null);
 a.equal(JSON.stringify(h),before);
 a.equal(c.n9RetiredRunnerRoute({...h,force:{...h.force,legs:[{base:1,out:true}]}},runner),null);
 a.equal(c.n9RetiredRunnerRoute({...h,te:{i:0}},runner),null);
});
test('fair fly rounds first toward second and exits into the dugout without touching an occupied runner',()=>{
 for(const occupied of [false,true])for(const T of [1.2,3.6,5.4,7.2]){
 const h={res:'OUT',how:'FO',type:'fb',T};
 const r=c.n9RetiredRunnerRoute(h,runner,occupied),f=t=>c.n9RetiredRunnerAt(r,t);
 a.ok(r.end>T);const at=f(r.firstAt);
 if(occupied)a.ok(dist(at.p,base)>1.4);else a.ok(dist(at.p,base)<1e-8);
 a.ok(r.points.some(p=>p[0]<at.p[0]-2&&p[2]>at.p[2]+2));
 a.ok(r.points.at(-1)[2]<12);
 for(let t=.05;t<r.end-.05;t+=.02){const q=f(t),next=f(t+.02);a.ok(dist(q.p,next.p)<.3);a.ok(Number.isFinite(q.speed));a.ok(Math.abs(Math.hypot(...q.heading)-1)<1e-6)}
 }
});
test('drop race grants two bases only on a fair outfield fly when a safe extra base is physically possible',()=>{
 const deep={res:'OUT',how:'FO',type:'fb',fielder:'CF',T:5.5,land:[0,0,94],err:true,fum:{dx:0,dz:1,range:8,recovery:1.7}};
 a.equal(c.n9ErrorBases(deep,runner),2);
 a.equal(c.n9ErrorBases({...deep,land:[0,0,48],T:2.2,fum:{dx:0,dz:1,range:2,recovery:.55}},runner),1);
 for(const h of [{...deep,iff:true},{...deep,how:'IF',fielder:'SS'},{...deep,how:'FF'},{...deep,type:'gb'}])a.equal(c.n9ErrorBases(h,runner),1);
 a.equal(c.n9RetiredRunnerRoute(deep,runner),null);
});

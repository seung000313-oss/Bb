'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const cut=(x,y)=>html.slice(html.indexOf(x),html.indexOf(y,html.indexOf(x)));
const c=vm.createContext({window:{},NineGround:require('../assets/ground-physics.js')});
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','assets','stat-profile.js'),'utf8'),c);
vm.runInContext(`
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),lerp=(a,b,t)=>a+(b-a)*t,ease=x=>x*x*(3-2*x);
const BL=27.44,HOME=[0,0,0],BASES=[[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4]],OUTFIELDERS=['LF','CF','RF'];
const BAL={relayD:55,ifThr:19.5,thrV:13.7134};
const curH=b=>b.hand||'R',runV=b=>b.speed||7.5,bat1T=b=>b.first||4.1,bagDistance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const bnd=a=>100-(a-45)*1.2,P=(r,a)=>[r*Math.sin(a*Math.PI/180),0,r*Math.cos(a*Math.PI/180)];
`+cut('function n9Stat(', 'function n9FieldSpeed(')+cut('function n9ErrorBases(', 'function runPlan(')+cut('function n9RetiredDugout(', 'function n9InitRetiredRunner('),c);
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

// Presentation contract: execute the production timeline, normalizer and
// finishPitch together, rather than asserting planned string flags.
const v=vm.createContext({});
vm.runInContext(`
const shown=[], sound=[], title={textContent:''},subtitle={textContent:''}, banner={querySelector:k=>k==='.t'?title:subtitle};
let G,st,NOW;const NET={on:false},POSK={SS:'유격수'},BASES=[[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4]],BL=27.44;
const document={getElementById:()=>null,querySelectorAll:()=>[]},$=()=>banner,fieldTeam=()=>({pitcher:{st:{k:0}}});
const showBanner=(t,cls,sub)=>{shown.push({t,cls,sub});title.textContent=t;subtitle.textContent=sub||''};
const sndBanner=(t,cls,quiet)=>sound.push({t,cls,quiet}),showPinfo=()=>{},updateHUD=()=>{},cutOn=()=>false,paLogPush=()=>{},planOK=()=>true;
const bagDistance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
function setup(h,manager=false,outs=0){
 shown.length=0;sound.length=0;G={manager,outs,half:0,inning:1,innings:3,bases:[null,null,null],paP:[]};
 st={mode:'inplay',hit:h,hitT0:0};NOW=0;
}
function advance(t){NOW=t;n9PlayOutHUD();}
function commit(raw,count,cls='out'){if(G.manager)st.n9ManagerEarlyResult=st.hit?.n9EarlyResult;G.outs+=count;finishPitch(raw,cls,true,'',count);}
function captions(){return shown.map(x=>x.t).join('|')}
function leg(base,t1,out=true){return{base,t1,out}}
function force(legs,extra={}){return{res:'OUT',how:'GO',type:'gb',T:.3,force:{legs},...extra}}
`+cut('function n9GroundOutLabel(', 'function applyGroundPlay(')+cut('function n9ResultCaption(', '/* 렌더링 품질')+cut('function n9TagContactAt(', '/* 선수 교체 실행'),v);
function evals(src){return vm.runInContext(src,v)}
test('confirmed second and third outs produce exactly one dedicated caption after final call',()=>{
 for(const n of [2,3]){
  const got=evals(`setup(force(Array.from({length:${n}},(_,i)=>leg(i,i+1))));advance(${n}-.01);const before${n}=captions();advance(${n});const at${n}=captions();commit(${n}===3?'삼중살!':'병살타!',${n});[before${n},at${n},captions()].join(' / ')`);
  a.equal(got,n===3?' / 삼중살 / 삼중살':' / 병살타 / 병살타');
 }
});
test('retouch double play caption waits for actual appeal; one-out sacrifice and failed planned second remain distinct',()=>{
 a.equal(evals("setup({res:'OUT',how:'LO',type:'ld',T:1,n9Retouch:{legs:[leg(0,2)],label:'직선타 병살 · 귀루 어필'}});advance(1.5);const beforeRet=captions();advance(2);commit('직선타 병살 · 귀루 어필',2);beforeRet+' / '+captions()"),' / 병살타');
 a.equal(evals("setup(force([leg(0,1),leg(1,2,false)]));advance(3);commit('땅볼 아웃',1);captions()"),'땅볼 아웃');
 a.equal(evals("setup({res:'OUT',how:'BUNT',type:'gb',T:1,force:{legs:[leg(0,1)]}});advance(3);commit('희생번트 실패',1);captions()"),'희생번트 실패');
 a.equal(evals("setup({res:'OUT',how:'BUNT',type:'gb',T:1,force:{legs:[leg(0,1),leg(1,2)]}});advance(3);commit('번트 병살',2);captions()"),'병살타');
 a.equal(evals("setup(force([leg(0,1),leg(1,2)]));commit('송구 실책',1,'hit');captions()"),'실책 출루');
 a.equal(evals("setup({res:'OUT',how:'FO',T:1,plan:{kind:'fo',out:{i:0,d:2}}});advance(2);const priorFly=captions();commit('플라이 아웃 · 태그업 아웃!',2);priorFly+' / '+captions()"),' / 병살타');
 a.equal(evals("setup({res:'OUT',how:'LO',T:1,n9Retouch:{total:2,legs:[],label:'직선타 병살'}});advance(2);const priorAppeal=captions();commit('직선타 병살',2);priorAppeal+' / '+captions()"),' / 병살타');
});
test('manager committed label appears once, either on final timed out or at commit if timeline is incomplete',()=>{
 for(const n of [2,3]){
  const raw=n===2?'병살타':'삼중살';
  a.equal(evals(`setup(force(Array.from({length:${n}},(_,i)=>leg(i,i+1)),{n9ManagerResult:{text:'${raw}'}}),true);advance(${n}-.01);advance(${n});commit('${raw}',${n});captions()`),raw);
  a.equal(evals(`setup(force([leg(0,1)],{n9ManagerResult:{text:'${raw}'}}),true);advance(3);const prior${n}=captions();commit('${raw}',${n});prior${n}+' / '+captions()`),' / '+raw);
 }
});

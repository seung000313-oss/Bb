const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const section=src.slice(src.indexOf('const N9_UMP_UNI'),src.indexOf('function n9E3Cine'));
const PB={ftT:[-.1,0],ftG:[.1,0],knT:[-.09,.26],knG:[.09,.26],hip:[0,.48],neck:[0,.78],head:[0,.89],shT:[-.1,.76],shG:[.1,.76],elT:[-.13,.62],elG:[.13,.62],haT:[-.03,.66],haG:[.03,.66]};
const BASES=[[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4]],calls=[];
const sandbox={PB,READY:PB,BASES,BL:27.4,G:{},NOW:10,st:{fs:9,hit:null,hitT0:0},clamp:(n,a,b)=>Math.max(a,Math.min(b,n)),ease:n=>n*n*(3-2*n),lerp:(a,b,t)=>a+(b-a)*t,lerpJ:(a,b,t)=>Object.fromEntries(Object.keys(a).map(k=>[k,a[k].map((v,i)=>v+(b[k][i]-v)*t)])),cutOn:()=>!!sandbox.st.cut,toC:p=>p.map((v,i)=>i===2?v+100:v),fig:(p,u,o)=>calls.push({p,u,o}),n9HrActorVisible:()=>true,bagDistance:(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2])};
vm.createContext(sandbox);vm.runInContext(section+'\nglobalThis.run={n9UmpPose,n9UmpLegCall,n9UmpireActors,n9UmpBanner,N9_UMP_REST};',sandbox);
const {n9UmpPose,n9UmpLegCall,n9UmpireActors,n9UmpBanner,N9_UMP_REST}=sandbox.run;
for(const call of ['strike','k','out','safe','foul','fair']){assert.notDeepEqual(n9UmpPose(N9_UMP_REST,call,.4),N9_UMP_REST);assert.equal(n9UmpPose(N9_UMP_REST,call,2),N9_UMP_REST);assert.equal(n9UmpPose(N9_UMP_REST,call,0).haT[0],N9_UMP_REST.haT[0]);}
assert.equal(n9UmpLegCall({force:{legs:[{base:1,t1:1,out:true}]}},1.4,1).kind,'out');assert.equal(n9UmpLegCall({force:{legs:[{base:0,t1:1,out:false}]}},1.4,0).kind,'safe');assert.equal(n9UmpLegCall({force:{legs:[{base:0,t1:1,out:false}]}},.8,0),null);
const draw=(f=false,a=null)=>{calls.length=0;const queue=[];n9UmpireActors(queue,false,f,a);queue.forEach(x=>x.d());return calls.slice();};
function facesBags(crew){for(let i=0;i<4;i++){const target=i===0?[0,0,0]:BASES[i-1],p=crew[i].p,face=crew[i].o.face,dx=target[0]-p[0],dz=target[2]-p[2],d=Math.hypot(dx,dz);assert(Math.abs((dx*face[0]+dz*face[1])/d-1)<1e-10);assert(Math.abs(Math.hypot(...face)-1)<1e-10)}}
let c=draw();facesBags(c);assert.equal(c.length,4);assert.equal(c[0].o.sid,'UHP');assert.deepEqual(Array.from(c[0].p),[0,0,-2.55]);assert.deepEqual(Array.from(c[0].o.face),[0,1]);for(let i=0;i<3;i++){assert(c[i+1].p[2]>BASES[i][2]);assert(sandbox.bagDistance(c[i+1].p,BASES[i])>4);}
n9UmpBanner('STRIKE','strike');sandbox.NOW=10.4;c=draw();assert(c[0].o.J.haT[1]>.85);
// Use the live pitch-judging callbacks and markPitch, not a guessed zone or UI class.
const start=src.indexOf('function judgeTake()'),end=src.indexOf('function walk(hbp',start);
const ms=src.indexOf('function markPitch('),me=src.indexOf('function renderPList()',ms);
vm.runInContext(src.slice(ms,me)+src.slice(start,end),sandbox);
const bat={st:{pa:0,ab:0,k:0}},pit={st:{k:0,outs:0}},team={tk:.55};
Object.assign(sandbox,{fieldTeam:()=>({pitcher:pit}),batTeam:()=>team,curBatter:()=>bat,n9LineupName:()=>'',sfxMitt:()=>{},sfxThud:()=>{},walkProtect:()=>{},looseThird:()=>false,kFirst:()=>false,stealRes:()=>false,wpAdv:()=>{},log:()=>{},renderPList:()=>{},finishPitch:(t,cls)=>n9UmpBanner(t,cls)});
function pitch(kind,strikes=0){
 sandbox.NOW+=3;sandbox.st.fs+=1;sandbox.G.balls=0;sandbox.G.strikes=strikes;sandbox.G.outs=0;sandbox.G.paP=[];sandbox.st.pitch={calledZone:kind==='called',zone:kind==='called',velo:140};
 vm.runInContext(kind==='called'||kind==='ball'?'judgeTake()':'whiffStrike()',sandbox);sandbox.NOW+=.4;return draw()[0].o.J;
}
const ready=draw()[0].o.J;
const called=pitch('called');assert(called.haT[1]>.9);
const swing=pitch('swing');assert.deepEqual(swing,vm.runInContext('N9_UMP_READY',sandbox));
const ball=pitch('ball');assert.deepEqual(ball,vm.runInContext('N9_UMP_READY',sandbox));
const k=pitch('called',2),out=pitch('swing',2);assert(k.haT[0]<-.3);assert(out.haT[1]>.99);assert.notDeepEqual(out,k);
sandbox.NOW+=3;sandbox.st.fs+=1;n9UmpBanner('파울','foul');sandbox.NOW+=.4;assert.deepEqual(draw()[0].o.J,vm.runInContext('N9_UMP_READY',sandbox));
n9UmpBanner('교체 요청','strike');assert.deepEqual(draw()[0].o.J,vm.runInContext('N9_UMP_READY',sandbox));
assert.equal(n9UmpLegCall({force:{legs:[{base:1,t1:1,callAt:null,out:false}]}},1.4,1),null);
assert.equal(n9UmpLegCall({te:{i:0},force:{legs:[{base:1,t1:1,out:true}]}},1.4,1),null);
const safeLate={force:{legs:[{base:0,t1:1,out:false}],reach:[2]}};
assert.equal(n9UmpLegCall(safeLate,1.4,0),null);assert.equal(n9UmpLegCall(safeLate,2.3,0).kind,'safe');
const caught={res:'OUT',how:'FO',fielder:'CF',T:2};
assert.equal(vm.runInContext('n9UmpCatchCall',sandbox)(caught,2.4,1).kind,'out');
assert.equal(vm.runInContext('n9UmpCatchCall',sandbox)({...caught,err:true},2.4,1),null);
// Restore game clock for the previous stance and wild-pitch regression cases.
sandbox.NOW=10;

sandbox.st.cut={k:'home',hs:1,safe:true,t0:10,call:.2};for(let i=0;i<10;i++){sandbox.NOW=10.4+i*.1;c=draw(true);facesBags(c)}assert(c[0].p[0]>2);assert(c[0].o.face[0]<-.5);assert(c[0].o.face[1]>.5);
// Ordinary pitches, strike calls, non-home steals and loose pitches cannot move the umpire.
function normal(crew){assert.deepEqual(Array.from(crew[0].p),[0,0,-2.55]);assert.deepEqual(Array.from(crew[0].o.face),[0,1]);}
sandbox.st.cut=null;sandbox.st.wpRun={t0:12,end:2,list:[{j:2,s:0,g0:55,v:7,T:3}]};for(let i=0;i<30;i++){sandbox.NOW=12+i*.1;normal(draw(true,{wpCam:1}))}
sandbox.st.wpRun=null;for(let i=0;i<20;i++){sandbox.NOW=15+i*.1;normal(draw(true,{safe:i%2===0,covTo:BASES[i%3],t0:14,dur:.3}))}
sandbox.st.wpRun={t0:18,end:5,list:[{j:-1,s:0,g0:83,v:6,T:4.5}]};
sandbox.NOW=18.1;normal(draw(true));for(let i=0;i<12;i++){sandbox.NOW=21+i*.1;c=draw(true);facesBags(c)}assert(c[0].p[0]>2);
sandbox.st.wpRun=null;sandbox.st.hit={force:{legs:[{base:3,t1:3,out:true}]}};sandbox.st.hitT0=23;for(let i=0;i<12;i++){sandbox.NOW=23+i*.1;c=draw(true);facesBags(c)}assert(c[0].p[0]>2);
sandbox.st.hit=null;sandbox.NOW=25;normal(draw(false));assert(src.includes('face:[0,0,1]')&&src.includes('depth:o.face[0]*cam.f[0]+o.face[1]*cam.f[2]'));
console.log('PASS: centred catcher-pitcher stance, normal wild pitch stays still, scoring wild pitch and home play sidestep, exact return');
console.log('PASS: 6 gesture envelopes, timed base calls, four officials outside lanes, strike, home-play sidestep');
// Exercise the actual canvas mesh renderer, including front/back gear. The
// mock canvas verifies paint operations and guards against runtime exceptions.
require('../assets/close-mesh.js');
const grad={addColorStop(){}};let paths=0;const ctx=new Proxy({createLinearGradient:()=>grad,createRadialGradient:()=>grad,beginPath(){paths++}},{get(o,k){return k in o?o[k]:()=>{}},set(o,k,v){o[k]=v;return true}});
const CJ={ftT:[-.16,0],ftG:[.16,0],knT:[-.21,.23],knG:[.21,.23],hip:[0,.21],neck:[0,.5],head:[0,.605],shT:[-.11,.48],shG:[.11,.48],elT:[-.18,.33],elG:[.16,.37],haT:[-.17,.22],haG:[.06,.41]};const U={jersey:'#17191e',pants:'#24272e',sleeve:'#17191e',sock:'#151619',cap:'#111318',trim:'#545962',belt:'#1b1b1b',shoe:'#1b1b1b',glove:'#845631'};
for(let h of [40,80,150,300])for(let back of [false,true])assert(CloseMesh.paint(ctx,200,320,h,CJ,U,1,null,back));
const j={};for(const [side,k] of [['L','G'],['R','T']]){const ft=CJ['ft'+k],kn=CJ['kn'+k],sg=k==='G'?1:-1;j['hip'+side]=[CJ.hip[0]+sg*.065,CJ.hip[1],0];j['kn'+side]=[kn[0],kn[1],.045];j['an'+side]=[ft[0],ft[1]+.034,0];j['toe'+side]=[ft[0],ft[1]+.02,.092];for(const a of ['sh','el','ha']){const q=CJ[a+k];j[a+side]=[q[0],q[1],a==='ha'?.09:a==='el'?.035:0];}}j.neck=[0,.5,0];j.head=[0,.645,.02];for(let back of [false,true])for(let gear of [null,'U'])assert(CloseMesh.figure(ctx,j,p=>({x:200+p[0]*200,y:300-p[1]*200,z:-p[2]}),{U,look:{skin:'#d7a47c',skinD:'#c19070',hair:'#261e1a',len:'short'},face:[0,0,1],hand:'R',gear,plateUmp:!!gear,back}));
assert(paths>1000);console.log('PASS: 8 catcher and 4 umpire canvas figure paint combinations (mock drawing context, actual renderer)');

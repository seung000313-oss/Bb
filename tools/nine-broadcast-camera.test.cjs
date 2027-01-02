'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');
const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const ctx=vm.createContext({console});
vm.runInContext(`
 let W=960,H=540,WALLX=null,parkRadius=110; const bnd=th=> Math.abs(th)>90?12:parkRadius;
 const FP={P:[0,0,18.4], C:[0,0,-1.3], '1B':[16.5,0,24],'2B':[8,0,34],SS:[-8.5,0,33],'3B':[-16.5,0,23],CF:[0,0,90],RF:[38,0,68],LF:[-38,0,68]};
 const BASES=[[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4]],BL=27.44;
 const BAL={ofV:7,ifReact:.15,ofReact:.15}, INFIELDERS=['P','C','1B','2B','SS','3B'];
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),lerp=(a,b,t)=>a+(b-a)*t,ease=t=>t*t*(3-2*t),bagDistance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]),fence=()=>parkRadius;
 const runS=(t,v,acc=.45)=>t<=0?0:t<acc?v*t*t/(2*acc):v*(t-acc/2);
 const flyOut=h=>h.res==='OUT'&&h.type==='fb',tracksHit=(h,k)=>h.fielder===k;
 const P=(r,a)=>[r*Math.sin(a*Math.PI/180),0,r*Math.cos(a*Math.PI/180)];
 const kfAt=(K,t)=>K.at(-1)[1],pathAt=g=>[0,0,38.8],playRunners=(p,t)=>p.R.filter(Boolean).map(r=>({g:r.K.at(-1)[1]}));
 const n9ChasePoint=g=>[-10,0,10];
 `+slice('function playMover(', '// 화면: 주자')+slice('function pilotFieldCamera(','// Career steal:'),ctx);
const run=code=>vm.runInContext(code,ctx);
function caseDP(){return {res:'OUT',type:'gb',how:'GO',T:1.2,land:[-12,0,31],fielder:'SS',
 force:{reach:[4.1,2.5,0,0],move:{},legs:[{by:'SS',cov:'2B',base:1,from:[-12,0,31],to:[0,1.25,38.8],t0:1.45,t1:1.9},{by:'2B',cov:'1B',base:0,from:[0,0,38.8],to:[19.4,1.25,19.4],t0:2.15,t1:2.85}]}}}
function caseRelay(){return {res:'2B',type:'ld',T:2.0,land:[16,0,88],fielder:'CF',pick:{k:'CF',land:[17,0,97],t:3.2},
 play:{R:[{K:[[0,28],[6,82]]}],mv:{'2B':{to:[11,0,65],v:7,start:.2,catchAt:4.4,throwAt:4.8},SS:{to:[0,0,39],v:7,start:.2,catchAt:5.9}},legs:[{a:[17,1,97],b:[11,1,65],t0:3.5,t1:4.4},{a:[11,1,65],b:[0,1,39],t0:4.8,t1:5.9}]}}}
const shot=(h,t,b=h.land)=>run('n9BattedBallCamera('+JSON.stringify(h)+','+JSON.stringify(b)+','+t+')');
test('actual force timeline director visits shortstop, second and first sequentially at both speeds',()=>{
 const h=caseDP();for(const speed of [1,2]){const keys=[];for(let t=0;t<3.3;t+=speed/30){const k=shot(h,t).key;if(k&&k!==keys.at(-1))keys.push(k)}assert.deepEqual(keys,['pickup:SS','receive:0:2B','receive:1:1B'])}
});
test('relay receiving actor comes from catchAt and to, not nearest ball or a guessed position',()=>{
 const h=caseRelay();assert.equal(shot(h,2.5).key,'pickup:CF');assert.equal(shot(h,4.25).key,'receive:0:2B');assert.equal(shot(h,5.7).key,'receive:1:SS');
});
test('every playable camera is finite and inside park boundary on 30/60/120 fps, both portrait and landscape',()=>{
 for(const [w,h] of [[390,700],[1280,720]])for(const fps of [30,60,120]){run(`W=${w};H=${h};parkRadius=100`);for(const play of [caseDP(),caseRelay()])for(let t=.25;t<6.2;t+=1/fps){const v=shot(play,t);assert.ok(v.camera.concat(v.target).every(Number.isFinite));assert.ok(v.camera[1]>2.5);assert.ok(Math.hypot(v.camera[0],v.camera[2])<=100);assert.ok(v.fl>0)}}
});
test('park wall collision chooses another seat and true HR uses separate live flight director',()=>{
 run('W=390;H=700;parkRadius=102;WALLX={solid:(x,y,z)=>x>12&&y>3&&z>50}');
 const v=shot(caseRelay(),2.7);assert.ok(run('n9BroadcastEyeClear('+JSON.stringify(v.camera)+','+JSON.stringify(v.target)+')'));
 const h={res:'HR',land:[0,0,115],T:5};assert.equal(shot(h,2).key,'hr-flight');
});
test('actual render integrates real-time smoothing and keeps WebGL collision correction',()=>{
 assert.match(source,/broadcast=v/);assert.match(source,/1-Math.exp\(-dt\*\(broadcast\?\.wide\?5:8\)\)/);assert.match(source,/n9BroadcastEyeClear\(st.cp,st.cl\)/);assert.match(source,/clearCamera\(st.cp.slice\(\),st.cl.slice\(\),st._camS\)/);
});
test('calmer field camera remains wide and 2.7m+ lower at the same ball position',()=>{
 run('W=960;H=540;parkRadius=110;WALLX=null');
 const h=caseDP(),v=shot(h,1.5,[-12,0,31]);assert.ok(v.camera[1]<15);assert.ok(v.target[1]>.8&&v.camera[2]<v.target[2]-21);
 assert.ok(v.wide);assert.equal(v.key,'pickup:SS');
});
test('HR fly follows the same field camera and retains turf and fence context',()=>{
 run('W=960;H=540;parkRadius=110;WALLX=null');
 for(const th of [-36,0,37]){
   const rad=th*Math.PI/180,h={res:'HR',type:'fb',th,land:[Math.sin(rad)*125,0,Math.cos(rad)*125],T:4.5};
   let prev=null;
   for(let i=0;i<120;i++){
     const u=i/119,r=18+u*107,b=[Math.sin(rad)*r,2+36*Math.sin(Math.PI*u*.9),Math.cos(rad)*r],v=shot(h,.5+u*4,b);
     assert.equal(v.key,'hr-flight');assert.ok(v.hr&&v.wide);assert.deepEqual(Array.from(v.points[0]),b);
     assert.ok(v.camera.concat(v.target).every(Number.isFinite));
     assert.ok(v.camera[1]>=7&&v.camera[1]<30);
     assert.ok(v.target[1]<b[1]||b[1]<3);
     assert.ok(v.points.some(p=>p[1]===0));
     if(Math.abs(r-110)<24)assert.ok(v.points.some(p=>Math.abs(Math.hypot(p[0],p[2])-110)<.1));
     if(prev)assert.ok(Math.hypot(...v.camera.map((n,i)=>n-prev[i]))<5);
     prev=Array.from(v.camera);
   }
 }
});
test('HR approach matches regular extra-base framing at equal ball and outfield positions',()=>{
 run('W=960;H=540;parkRadius=110;WALLX=null');
 const b=[0,20,82],h={res:'HR',type:'fb',th:0,fielder:'CF',land:[0,0,123],T:4.5};
 const hr=shot(h,2,b),normal=run('n9BroadcastCompose([0,0,90],[0,20,82],null,"pickup:CF",false)');
 assert.ok(Math.hypot(...hr.camera.map((n,i)=>n-normal.camera[i]))<8);
 assert.ok(Math.abs(hr.fl/normal.fl-1)<.13);
 const low=shot({...h,la:18},2,b),high=shot({...h,la:48},2,b);
 assert.deepEqual(low,high); // flight position, not a dedicated angle switch
 const far=shot({...h,land:[0,0,160]},2,b);
 assert.ok(far.fl<=hr.fl);
});
test('3D engine does not append a trial badge',()=>{
 const engine=fs.readFileSync(require('node:path').join(__dirname,'../engine/pc-three.js'),'utf8');
 assert.doesNotMatch(engine,/3D 엔진 시험판|PC판 · 시험판|badge\.style/);
});
test('inverted screen-space 2D billboard near a moving camera cannot draw negative-radius ellipses',()=>{
 assert.match(source,/if\(!N9E3\.fig&&\(!Number\.isFinite\(h\)\|\|h<=0\)\)return;/);
});
test('home-plate contest uses a low camera behind home that faces the incoming throw',()=>{
 for(const [w,h] of [[390,700],[1280,720]]){run(`W=${w};H=${h};parkRadius=110;WALLX=null`);
  for(const from of [[-26,1.5,40],[0,1.5,70],[30,1.5,45]])for(const r of [[0,0,0],[-4,0,4],[-9,0,9]]){
   const v=run(`n9HomeDuelCamera(${JSON.stringify(r)},${JSON.stringify(from)})`);
   assert.ok(v.camera[1]<2.2&&v.camera[1]>1,'낮은 시점');assert.ok(Math.hypot(v.camera[0],v.camera[2])<10,'백스톱 안쪽');
   const f=[v.target[0]-v.camera[0],v.target[2]-v.camera[2]],t=[from[0]-v.camera[0],from[2]-v.camera[2]];
   assert.ok((f[0]*t[0]+f[1]*t[1])/(Math.hypot(...f)*Math.hypot(...t))>.8,'송구가 날아오는 쪽을 본다');
  }}
 const h={res:'1B',type:'ld',T:1,land:[0,0,60],fielder:'CF',force:{reach:[9,9,9,3.2],move:{},legs:[{by:'CF',cov:'C',base:3,from:[0,1.5,60],to:[0,1,0],t0:1.5,t1:3}]}};
 assert.equal(shot(h,2.9).key,'home-duel');assert.notEqual(shot(h,1.55).key,'home-duel');
});
test('high catchable fly centers actual fielder instead of tracking sky; no forced zoom-out to airborne ball',()=>{
 run('W=390;H=700;parkRadius=110;WALLX=null');
 const h={res:'OUT',type:'fb',how:'FO',T:5,h:31,land:[0,0,92],fielder:'CF'};
 const b=[0,31,65],v=shot(h,2.5,b),at=run('n9BroadcastFielder('+JSON.stringify(h)+',"CF",2.5,[0,0,92])');
 assert.equal(v.key,'pickup:CF');assert.equal(v.wide,true);assert.ok(v.target[1]<2);
 assert.ok(v.camera[1]<15);assert.ok(Math.abs(v.target[2]-at[2])<.01);
 assert(Math.hypot(...v.points[0].map((n,i)=>n-[at[0],1.35,at[2]][i]))<1e-9);
 assert.ok(v.points.every(p=>p[1]<2));assert.ok(run('n9BroadcastEyeClear('+JSON.stringify(v.camera)+','+JSON.stringify(v.target)+')'));
});
test('ordinary fly, line drive, extra-base and home run keep original actual-ball framing',()=>{
 run('W=390;H=700;parkRadius=110;WALLX=null');
 const base={res:'OUT',type:'fb',how:'FO',T:5,h:30,land:[0,0,92],fielder:'CF'};
 for(const [h,b] of [[base,[0,10,70]],[{...base,type:'ld',how:'LO'},[0,30,70]],[{...base,res:'2B'},[0,30,70]],[{...base,res:'3B'},[0,30,70]],[{...base,res:'HR'},[0,30,70]]]){
  const v=shot(h,2.5,b);assert.deepEqual(Array.from(v.points[0]),b);
  if(h.res==='HR')assert.equal(v.key,'hr-flight');else assert.equal(v.key,'pickup:CF');
 }
});
test('same shot continuously blends into and out of high fly target at both thresholds',()=>{
 run('W=960;H=540;parkRadius=110;WALLX=null');const h={res:'OUT',type:'fb',how:'FO',T:5,h:30,land:[0,0,92],fielder:'CF'};
 let last;for(let y=11;y<=21;y+=.01){const v=shot(h,2.5,[0,y,70]);assert.equal(v.key,'pickup:CF');
  assert(v.target.every(Number.isFinite));if(last)assert(Math.hypot(...v.target.map((n,i)=>n-last.target[i]))<.08);
  last=v;
 }
 assert.deepEqual(Array.from(shot(h,4.95,[0,2,92]).points[0]),[0,2,92]);
});

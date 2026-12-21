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
const motion=()=>{
 const m=vm.createContext({NOW:0});
 vm.runInContext('const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;var NOW=0;'+
  fs.readFileSync('assets/defense-pose.js','utf8')+';'+read('const ease=',';')+';'+read('const MO={','const lerpJ=')+read('const lerpJ=','/* limbs end */')+read('function n9FieldStep','/* field motion end */'),m);
 return x=>vm.runInContext(x,m);
};
const BONES=[['hip','knT'],['knT','ftT'],['hip','knG'],['knG','ftG'],['shT','elT'],['elT','haT'],['shG','elG'],['elG','haG']];
const size=(j,[p,q])=>Math.hypot(j[p][0]-j[q][0],j[p][1]-j[q][1]);
const within=(j,A,B,why)=>{for(const b of BONES){const l=size(j,b),x=size(A,b),y=size(B,b);
 a.ok(l>=Math.min(x,y)*.97-1e-9&&l<=Math.max(x,y)*1.03+1e-9,`${why} ${b}: ${l.toFixed(3)} not in ${x.toFixed(3)}..${y.toFixed(3)}`)}};
test('blending two poses keeps every arm and leg segment within 3%, with feet on their straight path',()=>{
 const run=motion(),MO=run('MO'),names=['READY','CROUCH','REACHUP','REACHLOW','DIVE','THROW','RUNA'];
 for(const p of names)for(const q of names)for(let i=0;i<=20;i++){
  const j=run(`lerpJ(MO.${p},MO.${q},${i/20})`);within(j,MO[p],MO[q],p+'>'+q+' '+i/20);
  for(const f of ['ftT','ftG'])a.ok(Math.abs(j[f][1]-(MO[p][f][1]+(MO[q][f][1]-MO[p][f][1])*i/20))<.012,'foot height '+p+q);
 }
});
test('spring follow-through never shrinks or stretches a limb',()=>{
 const run=motion(),MO=run('MO');
 for(const [p,q] of [['READY','REACHUP'],['READY','THROW'],['REACHLOW','THROW'],['RUNA','REACHLOW']]){
  run(`NOW=0;delete SPR.x;springJ('x',MO.${p},1.7,.75)`);
  for(let i=1;i<40;i++)within(run(`NOW=${i/60};springJ('x',MO.${q},1.7,.75)`),MO[q],MO[q],p+'>'+q+' '+i);
 }
});
test('fielder strides match speed: planted foot slips under 3cm at a human cadence',()=>{
 const run=motion();
 for(const v of [3,5.5,6.4,7.2]){
  const cadence=v/run(`n9FieldStep(${v})`);a.ok(cadence>2.6&&cadence<4.6,v+'m/s '+cadence);
  for(const f of ['ftT','ftG']){let on=null,slip=0,plants=0;
   for(let d=0;d<12;d+=.01){const j=run(`n9FieldRun(${d},${v})`),x=d+j[f][0]*1.85;
    a.ok(size(j,['hip','kn'+f[2]])<.256&&size(j,['kn'+f[2],f])<.259,'leg length');
    if(j[f][1]<1e-6){if(on==null){on=x;plants++}slip=Math.max(slip,Math.abs(x-on))}else on=null}
   a.ok(plants>=2,'plants');a.ok(slip<=.03,v+' slip '+slip);
  }
 }
});
test('a fielder throw flows from the catch through release and back without freezing or jumping',()=>{
 const run=motion(),MO=run('MO');
 for(const from of ['REACHLOW','REACHUP','READY'])for(const lead of [.12,.3]){
  let prev=run(`n9ThrowPose(MO.${from},${-lead-.05},${lead})`),still=0;
  a.deepEqual(JSON.parse(JSON.stringify(prev)),JSON.parse(JSON.stringify(MO[from])));
  for(let d=-lead-.05;d<.55;d+=1/60){const j=run(`n9ThrowPose(MO.${from},${d},${lead})`),s=Math.hypot(j.haT[0]-prev.haT[0],j.haT[1]-prev.haT[1]);
   a.ok(s<(lead<.2?.40:.2),`${from} ${d.toFixed(2)} jump ${s}`);if(d>-lead+.04&&d<.12&&s<.002)still++;prev=j}
  a.ok(still<=2,'frozen '+still);
  a.deepEqual(JSON.parse(JSON.stringify(run(`n9ThrowPose(MO.${from},.6,${lead})`))),JSON.parse(JSON.stringify(MO.READY)));
  const r=run(`n9ThrowPose(MO.${from},0,${lead})`);a.ok(r.haT[0]>r.head[0]&&r.haT[1]>r.neck[1],'released in front of the head');
 }
});
test('bat is regulation width and the shirt has no hard bands of light',()=>{
 const run=mesh();
 const d=run(`(()=>{const J=motJ('bat',-.3,'R'),V=PM.V,ax=V.norm(V.sub(J.batT,J.batK));let r=0;
  for(const f of PM.buildPlayer(J,{batter:true}))if(f.c==='#c99a5a')for(const p of f.v){const q=V.sub(p,J.batK),t=V.dot(q,ax);r=Math.max(r,V.len(V.sub(q,V.mul(ax,t))))}return r*2*1.85})()`);
 a.ok(d>.060&&d<=.067,'bat '+d);
 const jump=run(`(()=>{const L=PM.V.norm([-.4,.85,.55]);let m=0;for(const [k,t] of [['bat',-.8],['bat',.05],['over',-.3],['over',0]]){
  const F=PM.buildPlayer(motJ(k,t,'R'),{batter:k==='bat',U:{...PM.UNIS.home,jersey:'#123456'}}).filter(f=>f.shirt);
  const N=18,n=f=>f.n||PM.V.norm(PM.V.cross(PM.V.sub(f.v[1],f.v[0]),PM.V.sub(f.v[2],f.v[0])));if(F.length<N*2)return 9;
  for(let i=0;i+N<F.length;i++)m=Math.max(m,Math.abs(Math.abs(PM.V.dot(n(F[i]),L))-Math.abs(PM.V.dot(n(F[i+N]),L))))}return m})()`);
 a.ok(jump<.2,'band '+jump);
});

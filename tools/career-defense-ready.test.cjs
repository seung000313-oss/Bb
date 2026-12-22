const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');

function boot(entry, mobile){
 const listeners={}, cached=new Map(), el=()=>{
  const classes=new Set();
  return {dataset:{},style:{setProperty(){}},classList:{add(k){classes.add(k)},remove(k){classes.delete(k)},toggle(k,on){on?classes.add(k):classes.delete(k)},contains(k){return classes.has(k)}},setAttribute(){},addEventListener(){},append(){},querySelector(){return null},getContext(){return {}},getBoundingClientRect(){return {left:0,top:0,width:100,height:100}},setPointerCapture(){}};
 };
 const doc={querySelector(s){if(!cached.has(s))cached.set(s,el());return cached.get(s)},querySelectorAll(){return []},getElementById(){return null},createElement:el,addEventListener(){},head:el(),body:el(),documentElement:el()};
 doc.head.querySelectorAll=()=>[];
 const parent={}, window={parent,addEventListener(k,fn){listeners[k]=fn}};
 const scripts=[...fs.readFileSync(path.join(__dirname,'../defense-preview/career',entry),'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)];
 assert.equal(scripts.length,2);
 const ctx=vm.createContext({window,document:doc,ResizeObserver:class{observe(){}},requestAnimationFrame(){},location:{search:'?qa',origin:'https://example.com'},URLSearchParams,addEventListener(){},matchMedia(){return {matches:mobile}},navigator:{},getComputedStyle(){return {}}});
 vm.runInContext(scripts[0][1],ctx);window.DefenseMath=ctx.DefenseMath;vm.runInContext(scripts[1][1],ctx);
 return {doc,q:window.labQA,receive(data){listeners.message({source:parent,origin:'https://example.com',data})},init(mode){listeners.message({source:parent,origin:'https://example.com',data:{type:'n9-defense-init',run:'a'.repeat(32),mode,look:{gear:{catchError:.45}}}})},inspect:expr=>vm.runInContext(expr,ctx)};
}

for(const [entry,mobile] of [['index.html',false],['mobile/index.html',true]]){
 test(entry+' locks the career fielder until the ball, then allows play for all variants',()=>{
  const {doc,q,init}=boot(entry,mobile);init('if');
  for(const [mode,positions] of [['if',['1B','2B','SS','3B']],['of',['LF','CF','RF']]])for(const pos of positions)for(let v=0;v<12;v++){
   q.reset(mode,v,pos);
   const s=q.state,gap=()=>{const t=q.intercept();return Math.hypot(s.h.x-t.x,s.h.z-t.z)};
   assert.ok(gap()>q.ringRadius(),pos+' '+v+' starts outside');
   const xy=JSON.stringify(s.h), joy=doc.querySelector('#joy'), pad=doc.querySelector('#pad');
   assert.equal(pad.classList.contains('on'),false);
   if(mobile)joy.onpointerdown({button:0,pointerId:1,clientX:95,clientY:50});
   else q.setActiveDir('right');
   for(let n=0;n<100;n++)q.step(.01);
   assert.equal(JSON.stringify(s.h),xy,pos+' '+v+' cannot preposition');
   if(mobile)joy.onpointercancel({pointerId:1});else q.setActiveDir();
   q.action();
   assert.equal(s.phase,'ball');
   assert.equal(pad.classList.contains('on'),true);
   if(mobile)joy.onpointerdown({button:0,pointerId:2,clientX:50,clientY:50});
   for(let n=0;n<500&&s.phase==='ball';n++){
    const t=q.intercept(), dx=t.x-s.h.x,dz=t.z-s.h.z;
    const alongX=Math.abs(dx)>Math.abs(dz);
    if(mobile){
     const move=gap()>.23, mx=move&&alongX?-Math.sign(dx)*45:0,my=move&&!alongX?Math.sign(dz)*45:0;
     joy.onpointermove({pointerId:2,clientX:50+mx,clientY:50+my});
    }else q.setActiveDir(gap()>.23?(alongX?(dx>0?'left':'right'):(dz>0?'down':'up')):null);
    q.step(.01);
   }
   assert.equal(s.phase,'decision',pos+' '+v+' still catchable');
  }
 });
 test(entry+' preserves standalone practice positioning and catcher startup',()=>{
  const {q,init}=boot(entry,mobile); const initial=q.state.h.x;
  q.setActiveDir('left');q.step(.10);assert.notEqual(q.state.h.x,initial);
  init('c');q.setShakeRandom(()=>.99);q.action();assert.equal(q.state.phase,'ball');
 });
}

// Execute the actual career controller and frame handlers together. Forcing a
// leaf reset with q.reset(..., pos) would hide a broken parent-to-frame link.
const career=fs.readFileSync(path.join(__dirname,'../assets/career.js'),'utf8');
const startPlay=career.slice(career.indexOf('    function startPlay()'),career.indexOf('    function viewPlay()'));
const mount=career.slice(career.indexOf('    function mountDefenseEvent('),career.indexOf('    function resolve(given, line)'));
function parentPayload(pos,mode){
 const msgs=[], listeners={},origin='https://example.com';
 const frame={contentWindow:{postMessage(data,expectedOrigin){assert.equal(expectedOrigin,origin);msgs.push(data);}},setAttribute(){},hasAttribute(){return false},addEventListener(k,cb){listeners[k]=cb}};
 const win={crypto:{getRandomValues(bytes){bytes.fill(0xaaaaaaaa)}},location:{origin},addEventListener(){},removeEventListener(){}};
 const ctx=vm.createContext({state:{player:{name:'테스트 선수',position:pos}},F:{eventOf(){return {defenseMode:mode,id:'event'}}},pendingOf(){return {id:'event'}},o:{defensePractice(){return '/defense-preview/career/'}},go(screen){assert.equal(screen,'play')},C:{},root:{},doc:{defaultView:win,documentElement:{dataset:{theme:'v4'}}},teamName(){return '테스트팀'},teamColor(){return '#fff'},curTeam(){return 'test'},add(){return frame},el(){}});
 vm.runInContext(startPlay+mount+'\nvar live,busy=false;startPlay();mountDefenseEvent(null,live);',ctx);
 listeners.load();
 assert.equal(msgs.length,1);
 return msgs[0];
}

const POS_DRILLS={
 '1B':['if','1b_dp','1b_load'],'2B':['if','2b_dp','2b_load'],
 'SS':['if','ss_dp','ss_load'],'3B':['if','3b_dp','3b_load'],
 'LF':['of','lf_home','lf_three'],'CF':['of','cf_three','cf_home'],'RF':['of','rf_three','rf_home'],'C':['c',null,null]
};
for(const [entry,mobile] of [['index.html',false],['mobile/index.html',true]]){
 test(entry+' uses both native drills for every actual career position via iframe handshake',()=>{
  for(const [pos,[mode,a,b]] of Object.entries(POS_DRILLS)){
   const msg=parentPayload(pos,mode);
   assert.equal(msg.pos,pos, 'parent sent precise career position');
   for(const [random,play] of [[0,a],[.10,b]]){
    const {doc,receive,inspect}=boot(entry,mobile);
    inspect('Math.random=()=>'+random);
    receive(msg);
    assert.equal(doc.body.dataset.mode,mode);
    assert.equal(doc.body.dataset.pos,pos);
    assert.equal(inspect('PL?.id||null'),play);
    if(pos==='1B'&&play==='1b_dp'){
     assert.equal(inspect('PL.cover.P===ONE'),true);
     assert.equal(inspect('PL.opts.a.win'),'3-6-1 병살 성공');
    }
    if(pos==='3B'&&play==='3b_load'){
     assert.equal(inspect('PL.opts.a.legs[0].to===THREE&&PL.opts.a.legs[0].carry&&PL.opts.a.legs[1].to===ONE'),true);
    }
   }
  }
 });
}

for(const [entry,mobile] of [['index.html',false],['mobile/index.html',true]]){
 test(entry+' catches the liner first, races the runner back to first, and never calls a force out at second',()=>{
  for(const pos of ['1B','2B','SS','3B'])for(const kind of ['early','late','wrong','miss']){
   const {q,receive,inspect}=boot(entry,mobile);
   inspect('setTimeout=()=>1;Math.random=()=>0');
   receive({type:'n9-defense-init',run:'a'.repeat(32),mode:'if',scenario:'liner_dp',pos});
   assert.equal(inspect('PL.id'),'liner_dp');
   assert.ok(inspect('D(S.h,intercept())>ringRadius()'));
   q.action();
   const s=q.state;
   if(kind!=='miss'){
    for(let n=0;n<120&&s.phase==='ball';n++){
     const t=q.intercept(),dx=t.x-s.h.x,dz=t.z-s.h.z;
     q.setActiveDir(Math.hypot(dx,dz)<.3?null:Math.abs(dx)>Math.abs(dz)?(dx>0?'left':'right'):(dz>0?'down':'up'));
     q.step(.01);
    }
    assert.equal(s.phase,'decision',pos);
    assert.equal(s.outs,1);
    if(kind==='late')q.step(2.31);
    if(kind==='wrong')inspect("S.targetManual=true;S.targetBase='b'");
    q.action();
   }
   for(let n=0;n<450&&s.phase!=='done';n++)q.step(.01);
   assert.equal(s.phase,'done');
   assert.equal(s.outs,kind==='early'?2:kind==='miss'?0:1);
   assert.equal(inspect('careerResult'),kind==='early'?'defense_success':kind==='miss'?'defense_fail':'defense_partial');
   assert.equal(s.out.has('1'),kind==='early');
  }
 });
}

for(const [entry,mobile] of [['index.html',false],['mobile/index.html',true]]){
 test(entry+' runner distance follows the actual base path, including the turn back on a liner',()=>{
  const {receive,inspect}=boot(entry,mobile);
  receive({type:'n9-defense-init',run:'a'.repeat(32),mode:'if',scenario:'liner_dp',pos:'SS'});
  const points=inspect(`(()=>{
   const rn=S.runners[0],from=RUN_FROM[rn.id],to=RUN_TO[rn.id];
   S.length=1;const turn=1.24,peak=.10+turn*.24;
   return [[turn-.01,peak-.0024],[turn,peak],[turn+.01,peak-.0024],[turn+.2,peak-.05]].map(([t,u])=>{
    S.t=t;rn.p=L(from,to,u);
    const v=defenseRunnerView(rn);return [v.runnerDistance,v.faceTo===from];
   });
  })()`);
  for(let i=1;i<points.length;i++)assert.ok(points[i][0]>points[i-1][0],JSON.stringify(points));
  assert.equal(points[0][1],false);assert.equal(points[2][1],true);
 });
}

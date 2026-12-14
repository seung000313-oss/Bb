'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const from=require('path').join(__dirname,'..','career');
const C={};
for(const key of ['rng','create','growth','league','events','records','skills','save','legacy','salary']) C[key]=require(from+'/core/'+key);
const T=require(from+'/data/tuning.json'), E=require(from+'/data/events.json'), F=require(from+'/ui/flow');
const league=require(from+'/data/alias-league.json');
function adapter(alt) {
  const ls=alt?Array.from({length:alt==='us'?30:12},(_,i)=>({
    ...league.clubs[i%10],id:alt+i,league:i<(alt==='us'?15:6)?'A':'B',div:String(Math.floor(i/5)%3)
  })):league.clubs;
  let n=0;
  return { teams:()=>ls, skillCatalog:()=>[], strength:()=>({bat:50,pit:50}), simGame:(home,away)=>({hs:alt&&away===alt+'0'?1:2,as:alt&&away===alt+'0'?2:1}),
    playMoment:x=>{ x.onLine({bat:{g:1,pa:1,h:1}}); return Promise.resolve(x.event.defaultOutcome); }, addMoment:()=>{ n++; return true; },
    newSeason:()=>{n=0;}, seasonState:()=>({n}), restoreSeason:x=>{n=x?.n||0;}, seasonLine:()=>({}), live:()=>({mock:true})
  };
}
function get(alt) { return F.create({core:C,adapter:adapter(),tuning:T,events:E,...alt}); }
function start(f,opts) {
  const s=f.newCareer({ name:'ABC', number:88, seed:101,...opts});
  const recommended=s.player.role==='TW'?{B:s.player.recommendedType,P:s.player.recommendedPtype}:s.player.recommendedType;
  f.chooseType(s,recommended);return s;
}
async function pro(f,opts) {
  const s=start(f,opts);
  for(let i=0;i<24&&s.stage==='hs';i++){let x=f.step(s);if(x.kind==='event')await f.resolvePending(s);}
  assert.equal(s.stage,'draft');f.runDraft(s);f.enterPro(s);
  return s;
}
async function events(f,s, check) {
  const completed=[];
  for(let i=0;i<120;i++){
    const x=f.step(s,55);
    if(x.kind==='seasonEnd')return {s,completed};
    if(x.kind!=='event')continue;
    const id=x.pending.id, wasPractice=!!x.pending.practice;
    assert(!completed.includes(id),'season duplicate '+id);
    s=f.load(f.save(s));assert.equal(s.season.pending.id,id);
    if(check)check(s,x);
    const ev=f.eventOf(s,id);
    const p=f.resolvePending(s, undefined);
    assert.equal(f.resolvePending(s,undefined),p);
    const end=await p;assert.equal(end.event.id,id);
    if(wasPractice)assert.deepEqual(end.log,{});
    completed.push(id);
    s=f.load(f.save(s));assert(s.season.eventSeen.includes(id));
    assert(!s.season.pending);
  }
  throw Error('nonterminal');
}
test('pitcher chance is 80% combined, all legitimate manual roles exact, no TW unsupported role',()=>{
  const rng=C.rng.createRng(66783), counts={};
  for(let i=0;i<40000;i++){const x=C.create.rollPitchRole(rng,T,C.create.roleIds(T));counts[x]=(counts[x]||0)+1;}
  assert(Math.abs((counts.SP+counts.SETUP+counts.CL)/40000-.8)<.008,JSON.stringify(counts));
  assert(counts.SP>counts.SETUP&&counts.SETUP>counts.CL);
  for (const role of C.create.roleIds(T)) {
    const p=C.create.createPlayer(C.rng.createRng('m'),T,{role:'P',prole:role});
    assert.equal(p.prole,role);assert.equal(p.roleMode,'manual');
  }
  assert.equal(C.create.createPlayer(C.rng.createRng('m'),T,{role:'TW',prole:'CL'}).prole,'SP');
});
test('position evolution and exact aggregation, no invented engine position',()=>{
  const rg=C.rng.createRng(5); const move=(p,k)=>C.events.applyPlayer(rg,{role:'B',...p},{[k]:true},T);
  const c=move({position:'C',positions:['C'],age:31,stats:{}},'posChange');
  assert.deepEqual(c.player.positions,['C','1B']); assert.equal(c.player.position,'1B');
  const rf=move({position:'RF',positions:['RF'],age:24,stats:{speed:66}},'posAdd');
  assert.equal(rf.log.posAdd,'CF'); const of=move(rf.player,'posAdd');
  assert.equal(of.log.posAdd,'LF');assert.deepEqual(of.log.positionGroups,['OF']);
  const twob=move({position:'2B',positions:['2B'],age:25,stats:{}},'posAdd');
  assert.equal(twob.log.posAdd,'SS');assert.deepEqual(move(twob.player,'posAdd').log.positionGroups,['IF']);
  const three=move({position:'3B',positions:['3B','LF'],age:28,stats:{}},'posChange');
  assert.equal(three.player.position,'RF');assert(three.player.positions.includes('3B'));
  assert(!three.player.positions.includes('OF'));
});
test('actual career flow, zero-playing-time, simultaneous clicks, unique events, reload before and after resolutions, season resets',async()=>{
  const f=get(), s=await pro(f,{role:'B',position:'RF'}); s.status.managerTrust=0; s.status.chanceMod=-100;
  const v=await events(f,s, st=>{st.status.managerTrust=0;});
  assert(v.s.season.playDone);
  assert(v.completed.some(id=>f.eventById(id).kind==='play'));
  f.finishSeason(v.s);
  assert.deepEqual(v.s.season.eventSeen,[]); assert.equal(v.s.season.playDone,false);
});
test('suspended all season uses honest non-scoring virtual practice and saves the pending practice flag',async ()=>{
  const f=get(), s=await pro(f,{role:'P',prole:'SETUP'});
  assert.equal(s.player.prole,'SETUP');s.status.suspend=200;
  const v=await events(f,s,(ss,x)=>{if(x.pending.practice)assert(f.liveMoment(ss));});
  assert.equal(v.s.season.eng.n,0);assert(v.s.season.playDone);
});
test('high-school grade ledger and one direct play per grade survives refresh', async()=>{
  const f=get();let s=start(f,{role:'TW'});const grades={1:[],2:[],3:[]};
  for(let i=0;i<30&&s.stage==='hs';i++){
    let out=f.step(s);if(out.kind!=='event')continue;
    const old=s.hs.grade;s=f.load(f.save(s));const rr=await f.resolvePending(s);
    assert(!grades[old].includes(rr.event.id));grades[old].push(rr.event.id);
    s=f.load(f.save(s));
  }
  for(const a of Object.values(grades)) assert.equal(a.filter(i=>f.eventById(i).kind==='play').length,1);
});
test('summary-only international season always has one non-scoring play encounter',async()=>{
  const f=get();let s=await pro(f,{role:'B',position:'2B'});
  s.player.abroad={league:'jp',from:s.player.teamId,team:null,startRows:0};
  s.season=null;s=f.load(f.save(s));assert.equal(s.season.phase,'abroad');
  const v=await events(f,s);assert(v.s.season.playDone);
});

test('full MLB and NPB regular + playoff share the same event ledger and preserve phase after reload',async()=>{
  for(const lg of ['us','jp']){
    const f=get({abroad:{[lg]:adapter(lg)}});let s=await pro(f,{role:'P',prole:'CL'});
    s.player.abroad={league:lg,from:s.player.teamId,team:lg+'0',startRows:0};s.season=null;
    s=f.load(f.save(s));assert(s.season.full);assert.equal(s.season.abroad,lg);
    const v=await events(f,s);assert(v.s.season.playDone);
    assert(v.s.season.psMyGames>0,lg);
    assert.equal(v.s.season.champ,lg+'0',lg);
    assert.deepEqual(v.s.season.eventSeen,v.completed);
  }
});
test('aged catcher midseason gets an explicit 1B choice and retains catcher as learned',async()=>{
  const f=get();let s=await pro(f,{role:'B',position:'C'});
  s.player.age=32;
  s.records=[{season:1,age:31,role:'B',ovr:50,team:s.player.teamId,position:'C',bat:{g:100,pa:380,h:96,ab:365}}];
  s.seasonNo=2; s.season.no=2; s.season.evPos=[];
  for(let i=0;i<30;i++){
    const x=f.step(s,25);
    if(x.kind==='event'){
      const ev=f.eventOf(s,x.pending.id);
      if(ev.id==='position_change'){
        assert.equal(ev.title,'포수에서 1루로');await f.resolvePending(s,'yes');
        assert.equal(s.player.position,'1B');assert(s.player.positions.includes('C'));return;
      }
      await f.resolvePending(s);
    }
  }
  assert.fail('catcher did not receive 1B suggestion');
});

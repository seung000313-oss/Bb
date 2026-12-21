'use strict';
// Node: node --test tools/career-event-mix.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const C = {};
for (const k of ['rng', 'create', 'growth', 'league', 'events', 'records', 'skills', 'save', 'legacy', 'salary']) C[k] = require('../career/core/' + k);
const table = require('../career/data/events.json');
const T = require('../career/data/tuning.json');
const F = require('../career/ui/flow');
const clubs = require('../career/data/alias-league.json').clubs;
const baselineTable = {...table, events: table.events.filter(e => !e.variantOf && !e.standardOnly)};
const baseT = {...T, events: {...T.events, regular: {...T.events.regular, playWeight: 1}}};

function options(extra={}) {
  return { phase:'regular',role:'B',age:28,injuryMax:T.events.injury.seasonMax,
    status:C.events.initialStatus(T),
    facts:{married:false,children:0,proSeasons:3,ovr:77,faReady:true,extReady:false,sp:false,abroad:false,moving:false},
    ...extra };
}
function odds(doc, ctx) {
  let n = 0;
  const list = doc.events.filter(e => C.events.eligible(e,ctx) && (!(e.variantOf || e.standardOnly) || ctx.standardRegular) && (!ctx.noPlay || e.kind!=='play'));
  let weights;
  C.events.pickEvent({ weighted(w) { weights=w; return n++; } },doc,ctx);
  const sum=weights.reduce((a,b)=>a+b,0);
  return Object.fromEntries(list.map((e,i)=>[e.id,weights[i]/sum]));
}
test('regular gameplay weighting retains administration, normal family weight and injury gates',()=>{
  const base=odds(baselineTable,options());
  const ctx=options({standardRegular:true,playWeight:T.events.regular.playWeight});
  const tuned=odds({...table,events:baselineTable.events.concat(table.events.filter(e=>e.variantOf))},ctx);
  assert.ok(tuned.pinch_hit_9th > base.pinch_hit_9th);
  assert.ok(Math.abs(tuned.fa_market-base.fa_market) < 1e-12);
  assert.ok(Math.abs(tuned.trade-base.trade) < 1e-12);
  const family=table.events.filter(e=>e.variantOf==='marriage').map(e=>e.id);
  assert.ok(family.length >= 2 && family.every(id=>tuned[id]>0));
  assert.ok(tuned.marriage+family.reduce((a,id)=>a+tuned[id],0)<base.marriage);
  for(const lock of ['marriage',...family]){
    for(let seed=0;seed<60;seed++){
      const e=C.events.pickEvent(C.rng.createRng(seed),table,{...ctx,used:[lock]});
      assert.ok(!['marriage',...family].includes(e.id));
    }
  }
  for(const [state,age] of [[{married:true},26],[{married:false},21]]){
    for(const id of family)assert.ok(!C.events.eligible(table.events.find(e=>e.id===id),{...ctx,age,facts:{...ctx.facts,...state}}));
  }
  for(const e of table.events.filter(e=>e.variantOf&&e.effects?.injury)){
    assert.ok(C.events.eligible(e,ctx));
    assert.ok(!C.events.eligible(e,{...ctx,status:{...ctx.status,injCount:T.events.injury.seasonMax}}));
    assert.ok(!C.events.eligible(e,{...ctx,status:{...ctx.status,injury:{games:6,drop:3}}}));
  }
  assert.equal(Object.keys(odds(table,options())).filter(id=>table.events.find(e=>e.id===id).variantOf).length,0);
  const steal = table.events.find(e=>e.id==='baserun_steal');
  if (steal) {
    assert.equal(steal.standardOnly,true);
    assert.ok(!Object.hasOwn(odds(table,options()),steal.id),'기본/퀵 추첨에서 주루 제외');
    assert.ok(Object.hasOwn(odds(table,ctx),steal.id),'일반 시즌 추첨에서 주루 활성');
    assert.ok(!Object.hasOwn(odds(table,{...ctx,role:'P'}),steal.id),'투수 전용 커리어는 주루 제외');
  }
  for(const id of ['cycle_challenge','career_field_liner_dp']){
    const e=table.events.find(x=>x.id===id);
    assert.equal(e.standardOnly,true);
    assert.ok(!Object.hasOwn(odds(table,options()),id));
  }
  assert.ok(Object.hasOwn(odds(table,ctx),'cycle_challenge'));
  assert.ok(!Object.hasOwn(odds(table,{...ctx,role:'P'}),'cycle_challenge'));
  assert.deepEqual(C.events.validateTable(table),[]);
});

const roles=[['B','CF'],['B','C'],['P','SP'],['P','CL'],['TW','SS']];
async function run(role,pos,seed,opt) {
  let me;
  const adapter={teams:()=>clubs,strength:()=>({bat:50,pit:50}),skillCatalog:()=>[],
    simGame(h,a){const homeWins=me===h?false:me===a?true:h>a;return {hs:homeWins?4:2,as:homeWins?2:4};},
    newSeason(){}, seasonState:()=>({}),restoreSeason(){},seasonLine:()=>({}), playMoment(x){return Promise.resolve(x.event.defaultOutcome);} };
  const f=F.create({core:C,tuning:opt?T:baseT,events:opt?table:baselineTable,adapter,defenseEvents:true});
  let s=f.newCareer({name:'비교',number:88,seed,quickMode:true,role,position:role==='P'?'SS':pos,prole:role==='P'?pos:'SP'});
  f.chooseType(s,role==='TW'?{B:s.player.recommendedType,P:s.player.recommendedPtype}:s.player.recommendedType);
  for(let n=0;s.stage==='hs'&&n<4;n++)f.quickSeason(s);
  f.runDraft(s);f.enterPro(s);me=s.player.teamId;s.quickMode=false;
  if(role==='P')s.player.prole=pos; else s.player.position=pos;
  s.player.age=(seed%5)*4+23;
  s.player.life={married:seed%3===0,children:seed%3===0?seed%4:0};
  for(const k of Object.keys(s.player.stats))if(k!=='velo')s.player.stats[k]=Math.max(s.player.stats[k],72);
  let play=0,non=0,variants=0;const ids=new Set(),families=new Set();
  for(let n=0;n<55;n++){
    const r=f.step(s,30); if(r.kind==='seasonEnd')return {play,non,variants,ids};
    if(r.kind!=='event')continue;
    const e=f.eventOf(s,r.pending.id); assert.ok(e,r.pending.id);
    if(r.pending.phase==='regular'||r.pending.phase==='abroad'){
      if(e.kind==='play')play++;else non++;if(e.variantOf)variants++;
      assert.ok(!ids.has(e.id),e.id); ids.add(e.id);
      if(opt){const family=e.variantOf||e.id; assert.ok(!families.has(family));families.add(family);}
    }
    const resolved=await f.resolvePending(s,e.defaultChoice || e.choices?.[0]?.id);
    assert.ok(resolved,e.id);
  }
  assert.fail('season did not end');
}
test('same-seed ordinary-season scheduling: more gameplay, fewer interruption cards, varied stories', async()=>{
  const N=Number(process.env.NINE_MIX_SAMPLE)||20;
  for(const [role,pos] of roles){
    const metrics=[];
    for(const opt of [false,true]){
      let play=0,non=0,variants=0;const ids=new Set();
      for(let seed=1;seed<=N;seed++){
        const x=await run(role,pos,seed,opt);
        play+=x.play; non+=x.non; variants+=x.variants;
        for(const id of x.ids)ids.add(id);
      }
      metrics.push({play:+(play/N).toFixed(2),non:+(non/N).toFixed(2),share:+(100*play/(play+non)).toFixed(1),variants,distinct:ids.size});
    }
    console.log(role,pos,JSON.stringify(metrics));
    assert.ok(metrics[1].share>metrics[0].share,role+' '+pos);
    assert.ok(metrics[1].non<=metrics[0].non,role+' '+pos);
    assert.ok(metrics[1].variants>0,role+' '+pos);
  }
});

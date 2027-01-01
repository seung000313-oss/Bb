import test from 'node:test';
import assert from 'node:assert/strict';
import {loadPack,loadEleven,FORM,FORM11} from './helpers.mjs';
import {newManager,managerAct,managerFixture,managerMarket,managerTable,managerLeaders,managerYouth,managerCareerTotals,managerMatchContext} from '../core/manager/season.mjs';
import {fixturesOf} from '../core/manager/schedule.mjs';
import {emptySave,cleanManager,parseSave,importSave,exportSave,cleanCareer} from '../core/save.mjs';
import {act,newCareer} from '../core/career/flow.mjs';
import {autoRun} from '../core/career/auto.mjs';
import {walletOf,careerAssets,bonusTerms,signContract,achievedIncentive} from '../core/career/assets.mjs';
import * as FiveGame from '../core/five/game.mjs';
import {step as stepFive,DT}from'../core/five/play.mjs';
import {BOTS,botInput,newMind}from'../core/five/bot.mjs';
import * as ElevenGame from '../core/eleven/game.mjs';
import {step as stepEleven}from'../core/eleven/match.mjs';
import {makeRng}from'../core/rng.mjs';
const five=loadPack(),eleven=loadEleven(),packs={five,eleven};
for(const [p,form,ng,expected] of [[five,FORM,82,41],[eleven,FORM11,46,23]]){
  test(`${p.id}: 균형 일정과 실제 경기 합계`,()=>{
    const fixtures=fixturesOf(p,0);for(const day of fixtures){const teams=day.flat();assert.equal(teams.length,new Set(teams).size);}
    for(let i=0;i<p.teams.length;i++){assert.equal(fixtures.flat().filter(f=>f.includes(i)).length,ng);assert.equal(fixtures.flat().filter(f=>f[0]===i).length,expected);}
    if(p.id==='five')for(let i=0;i<30;i++){const counts=Array(30).fill(0);for(const [a,b] of fixtures.flat())if(a===i||b===i)counts[a===i?b:a]++;const same=counts.filter((n,j)=>j!==i&&Math.floor(j/5)===Math.floor(i/5)),conf=counts.filter((n,j)=>Math.floor(j/15)===Math.floor(i/15)&&Math.floor(j/5)!==Math.floor(i/5)),opp=counts.filter((_,j)=>Math.floor(j/15)!==Math.floor(i/15));assert(same.every(n=>n===4));assert.equal(conf.filter(n=>n===3).length,4);assert.equal(conf.filter(n=>n===4).length,6);assert(opp.every(n=>n===2));}
    let m=newManager(171,0,p);assert(managerFixture(m,p));const old=structuredClone(m),first=managerAct(m,{type:'advance',rounds:5},p);assert.deepEqual(m,old);assert(first.round>0&&first.results.length>0);assert.deepEqual(cleanManager(first,p),first);
    m=managerAct(first,{type:'advance',rounds:99},p);assert.equal(m.phase,'summary');assert.notEqual(m.champion,null);assert.equal(m.history.length,1);assert(m.table.every(r=>r.w+r.d+r.l===ng));assert.equal(m.table.reduce((s,r)=>s+r.w,0),m.table.reduce((s,r)=>s+r.l,0));assert.equal(m.table.reduce((s,r)=>s+r.pf,0),m.table.reduce((s,r)=>s+r.pa,0));assert.equal(Object.values(m.stats).reduce((s,r)=>s+r[2],0),m.table.reduce((s,r)=>s+r.pf,0));assert(m.awards.some(a=>a.label==='MVP'));assert(managerLeaders(m,p).length>100);assert.deepEqual(cleanManager(m,p),m);const totals=managerCareerTotals(m,p);assert.equal(totals.reduce((z,r)=>z+r.gp,0),m.history[0].players.reduce((z,r)=>z+r.gp,0));const wrapped={...emptySave(),managers:{[p.id]:m}};assert.deepEqual(importSave(exportSave(wrapped),packs),wrapped);
    const next=managerAct(m,{type:'nextSeason'},p);assert.equal(next.phase,'season');assert.equal(next.year,1);assert.equal(next.history.length,1);assert.deepEqual(cleanManager(next,p),next);assert.deepEqual(managerCareerTotals(next,p),totals);
  });
  test(`${p.id}: 감독 전술·훈련·영입·방출과 오프시즌 신인 선택`,()=>{
    let m=newManager(9,0,p),id=m.roster[0].id,group=p.sport.groups[0].id;
    let n=managerAct(m,{type:'tactic',style:'attack',tempo:'fast',rotation:'deep'},p);assert.equal(n.tactic.style,'attack');assert.equal(managerAct(n,{type:'tactic',tempo:'warp'},p),n);m=n;
    n=managerAct(m,{type:'train',id,group},p);assert.equal(n.roster.find(q=>q.id===id).training,group);m=n;
    const offer=managerMarket(m,p)[0];n=managerAct(m,{type:'transfer',id:offer.id},p);assert(n.roster.some(q=>q.id===offer.id));assert(n.budget<m.budget);assert(!managerMarket(n,p).some(q=>q.id===offer.id));m=n;
    n=managerAct(m,{type:'release',id:offer.id},p);assert(!n.roster.some(q=>q.id===offer.id));assert(!managerMarket(n,p).some(q=>q.id===offer.id));m=n;
    const invalid={...m,lineup:Array(m.lineup.length).fill(id)};assert.throws(()=>cleanManager(invalid,p));assert.equal(managerAct(m,{type:'lineup',ids:invalid.lineup},p),m);
    m=managerAct(m,{type:'advance',rounds:99},p);const youth=managerYouth(m,p)[0];assert(youth.id.startsWith('y-'));n=managerAct(m,{type:'draft',id:youth.id},p);assert(n.roster.some(q=>q.id===youth.id));assert(!managerYouth(n,p).some(q=>q.id===youth.id));assert.deepEqual(cleanManager(n,p),n);m=managerAct(n,{type:'nextSeason'},p);assert.equal(m.roster.find(q=>q.id===youth.id).age,19);assert.equal(m.roster.find(q=>q.id===youth.id).rookie,true);
  });
  test(`${p.id}: 커리어 퀵모드, 계약금/조건부 보너스, 자산 거래`,()=>{
    const start=newCareer(3,form,p),quick=act(start,{type:'quickSeason'},p);assert.equal(quick.phase,'summary');assert.equal(quick.hist[0].w+quick.hist[0].l+(quick.hist[0].d||0),p.sport.season.amGames);assert.equal(Object.keys(quick.seen).length,0);assert.deepEqual(cleanCareer(quick,p),quick);
    let c=autoRun(start,p,x=>x.stage==='pro'&&x.phase==='block');const terms=bonusTerms(20,p);signContract(c,{years:3,pay:20,...terms},p);assert.equal(c.con.bonus,5);assert(walletOf(c).cash>=5);const balance=walletOf(c).cash;let a=act(c,{type:'buyAsset',id:'home'},p);assert(a!==c);assert(careerAssets(a,p).find(x=>x.id==='home').owned);assert.equal(walletOf(a).cash,Math.round((balance-.8)*100)/100);assert.equal(act(a,{type:'buyAsset',id:'home'},p),a);const b=act(a,{type:'sellAsset',id:'home'},p);assert.equal(walletOf(b).cash,balance);assert.deepEqual(cleanCareer(b,p),b);
    const k=c.con.incentive.key;c.season.gp=10;c.season.sum[k]=0;assert.equal(achievedIncentive(c),0);c.season.sum[k]=c.con.incentive.target*(c.con.incentive.total?1:10);assert.equal(achievedIncentive(c),terms.incentive.amount);
  });
}
test('manager save malicious or corrupt roots are rejected without erasing old data',()=>{const m=newManager(8,0,five),bad=structuredClone(m);bad.stats['__proto__']=[1,2,3,4,5,6,7,8]; // JS setter does not create own key; use explicit JSON attack
 const s={...emptySave(),managers:{five:m}};const attack=JSON.stringify(s).replace('"stats":{}','"stats":{"__proto__":[1,2,3,4,5,6,7,8]}'); // first matching object can be manager stats depending order
 const hacked=JSON.parse(JSON.stringify(s));Object.defineProperty(hacked.managers.five.stats,'__proto__',{value:[1,2,3,4,5,6,7,8],enumerable:true});assert.equal(parseSave(JSON.stringify(hacked),packs).broken,true);assert.equal({}.polluted,undefined);
 hacked.managers.five={...m,round:1000};assert.equal(importSave(exportSave(hacked),packs),null);
 const old={...emptySave(),settings:{sound:false,calm:true,left:false}};assert.deepEqual(parseSave(JSON.stringify(old),packs).save,old);
});

for(const p of [five,eleven]) test(`${p.id}: 실제 플레이 엔진 완주 후 감독 일정 및 기록 1회 반영`,()=>{
 const m=newManager(17,0,p),snapshot=structuredClone(m),ctx=managerMatchContext(m,p),r=makeRng(33);let g=ctx.game,actions=0;
 assert.equal(ctx.pack.teams[m.team].players[0][0],m.roster.find(q=>q.id===m.lineup[0]).name);assert.notEqual(ctx.pack.teams,p.teams);assert.deepEqual(m,snapshot);
 if(p.id==='five'){while(g.phase!=='over'){g=FiveGame.resume(g);const s=FiveGame.open(g,ctx.pack),mind=newMind();let i=0;while(!s.out){stepFive(s,botInput(s,BOTS.normal,r,mind,DT));assert(++i<3000);}g=FiveGame.commit(g,s.out,s.t,ctx.pack);assert(++actions<1000);}}
 else {while(g.phase!=='over'){g=ElevenGame.resume(g);const s=ElevenGame.open(g,ctx.pack);let i=0;while(s.phase!=='over'){stepEleven(s,null);assert(++i<20000);}g=ElevenGame.snap(g,s);actions+=i;}}
 const action={type:'played',expected:ctx.expected,game:g},tampered={...g,seed:g.seed^1};assert.equal(managerAct(m,{...action,game:tampered},p),m);assert.equal(managerAct(m,{...action,game:ctx.game},p),m);const changed=managerAct(m,{type:'tactic',tempo:'fast'},p);assert.equal(managerAct(changed,action,p),changed);
 const next=managerAct(m,action,p);assert(next!==m);assert.deepEqual(m,snapshot);assert(next.results.at(-1).played);assert.equal(next.round,ctx.fixture.round);const score=(p.id==='five'?FiveGame:ElevenGame).scoreOf(g);assert.equal(next.table[m.team].pf,score[0]);assert.equal(next.table[m.team].pa,score[1]);assert.equal(next.roster.reduce((n,q)=>n+q.stats[p.lineLabels[0][0]],0),score[0]);assert.deepEqual(cleanManager(next,p),next);assert.equal(managerAct(next,action,p),next);
});

// Source snapshot tests: these are the actual extracted fixture rows, not synthetic test schedules.
import fs from 'node:fs';
import {officialCalendar,calendarEligible,participants,validCalendarDate}from'../core/manager/schedule.mjs';
for(const [make,cfile,ng,count,clubs,home] of [[loadPack,'five/nba-fixtures.json',82,1230,30,41],[loadEleven,'eleven/pl-fixtures.json',38,380,20,19]]) test(`${cfile} 공식 개막 일정 + 이후 가상 시즌 참가 구단·기록 검증`,()=>{
 const p=make();p.calendar=JSON.parse(fs.readFileSync(new URL(`../data/${cfile}`,import.meta.url),'utf8'));const c=officialCalendar(p);assert(c);assert.equal(c.ids.length,clubs);assert.equal(c.rounds.flat().length,count);assert.equal(c.officialCount,p.id==='five'?1200:380);assert.equal(c.simulatedCount,p.id==='five'?30:0);
 for(const i of c.ids){const all=c.rounds.flat();assert.equal(all.filter(r=>r[0]===i).length,home);assert.equal(all.filter(r=>r[1]===i).length,home);assert.equal(all.filter(r=>r[0]===i||r[1]===i).length,ng);assert(calendarEligible(p,i));}
 if(p.id==='five')assert.equal(c.rounds.flat().filter(r=>r[4]===true).length,3);
 else for(let i=0;i<p.teams.length;i++)if(!c.ids.includes(i)){assert(!calendarEligible(p,i));assert.equal(newManager(91,i,p,{calendar:'official'}).calendar,undefined);}
 const start=newManager(91,c.ids[0],p,{calendar:'official'}),virtual=newManager(91,c.ids[0],p);assert.equal(start.calendar,'official');assert.equal(virtual.calendar,undefined);assert.equal(managerTable(virtual,p).length,p.teams.length);const first=managerFixture(start,p);assert(validCalendarDate(first.date));assert.equal(first.source,'official');
 const done=managerAct(start,{type:'advance',rounds:99},p),table=managerTable(done,p);assert.equal(table.length,clubs);assert(table.every(r=>r.w+r.l+r.d===ng));assert.equal(done.results.filter(r=>r.source==='official').length,p.id==='five'?80:38);assert.equal(done.results.filter(r=>r.source==='simulated-cup').length,p.id==='five'?2:0);assert(managerLeaders(done,p).every(r=>c.ids.includes(r.team)));assert(managerMarket(done,p).every(r=>c.ids.includes(r.team)));assert.deepEqual(cleanManager(done,p),done);
 const altered=structuredClone(done),firstReg=altered.results.find(r=>!r.post);firstReg.date='2026-02-31';assert.throws(()=>cleanManager(altered,p));
 const next=managerAct(done,{type:'nextSeason'},p);assert.equal(next.calendar,'official');assert.deepEqual(cleanManager(next,p),next);const end=managerAct(next,{type:'advance',rounds:99},p);assert.equal(managerTable(end,p).length,clubs);assert(managerTable(end,p).every(r=>r.w+r.l+r.d===ng));assert(end.results.filter(r=>!r.post).every(r=>r.source==='generated'&&!r.date));assert.deepEqual(cleanManager(end,p),end);
});

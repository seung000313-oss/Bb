// Independent engine QA, shared with pristine baseline. No UI mocks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import * as Five from '../core/five/game.mjs';
import { DT as FD, step as fStep } from '../core/five/play.mjs';
import { BOTS, botInput, newMind } from '../core/five/bot.mjs';
import * as Eleven from '../core/eleven/game.mjs';
import { step as eStep } from '../core/eleven/match.mjs';
import { newCareer } from '../core/career/flow.mjs';
import { autoRun } from '../core/career/auto.mjs';
import { emptySave, emptyPlay, parseSave, importSave, exportSave } from '../core/save.mjs';
import { record } from '../core/play/record.mjs';
import { makeRng } from '../core/rng.mjs';
import { FORM, FORM11, loadEleven, loadPack } from '../tests/helpers.mjs';

const args = process.argv.slice(2), n = Number(args.find(a => /^\d+$/.test(a))) || 100;
const mode = args.find(a => ['five','eleven','all'].includes(a)) || 'all';
const offset=Number(args.find(a=>a.startsWith('--from='))?.slice(7)||0);
const fixture = args.find(a => a.startsWith('--old='))?.slice(6);
const longest=args.includes('--longest');
const createFixture = args.find(a => a.startsWith('--fixture='))?.slice(10);
const packs = {five: loadPack(), eleven: loadEleven()};
const output = {revision:'phase7-independent',n, mode, lengths:{five:longest?Math.max(...packs.five.sport.match.lengths):packs.five.sport.match.lengths[0],eleven:longest?Math.max(...packs.eleven.sport.match.lengths):packs.eleven.sport.match.lengths[1]??packs.eleven.sport.match.lengths[0]}, tests: {}, legacy: null};
const inc = (o,k,v=1) => o[k]=(o[k]||0)+v;
const near = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const sumRow = (m,t,i) => Object.entries(m.pl).filter(([k])=>Number(k[0])===t).reduce((acc,[,v])=>acc+(v[i]||0),0);
function summarize(seq) {
  if (!seq.length) return null;
  const a=[...seq].sort((x,y)=>x-y);
  return {mean:+(a.reduce((s,v)=>s+v,0)/a.length).toFixed(3), min:a[0], p50:a[Math.floor(a.length*0.5)],p90:a[Math.floor(a.length*0.9)],max:a.at(-1)};
}
function idx(sport,i) {
  const l=packs[sport].teams.length, a=i%l, b=(i*7+11)%l;
  return [a,a===b?(a+1)%l:b];
}
function assertFinite(s, people, counters, minDistance) {
  for (const p of people) {
    for (const k of ['x','y','vx','vy']) assert(Number.isFinite(p[k]),'nonfinite player '+k);
  }
  if (s.ball) for (const k of ['x','y','z']) if (s.ball[k]!==undefined) assert(Number.isFinite(s.ball[k]),'nonfinite ball '+k);
  for (let i=0;i<people.length;i++) for (let j=i+1;j<people.length;j++) { counters.nearPairs += near(people[i],people[j])<minDistance; counters.pairs++; }
  counters.samples++;
}
function saveRoundtrip(sport,m) {
  const save=emptySave(); save.play[sport]={...emptyPlay(),[m.cup?'cupLive':'live']:m};
  const r=parseSave(JSON.stringify(save),packs);
  assert(!r.broken,'save parser rejects live state');
  const v=r.save.play[sport][m.cup?'cupLive':'live'];
  assert.equal(v.left,m.left); assert.equal(v.turn,m.turn); assert.deepEqual(v.line,m.line);
  if (sport==='five') {assert.deepEqual(v.score,m.score);if(m.court)assert.deepEqual(v.court,JSON.parse(JSON.stringify(m.court)));if(m.minutes)assert.deepEqual(v.minutes,m.minutes);if(m.teamFouls)assert.deepEqual(v.teamFouls,m.teamFouls);} else {assert.deepEqual(v.stat,m.stat);if(m.discipline)assert.deepEqual(v.discipline,m.discipline);}
}
function finalRecorded(sport,m) {
  const G=sport==='five'?Five:Eleven, p={...emptyPlay(),live:{...m,phase:'play'}};
  const r=record(p,m,G.winnerOf(m),packs[sport]); assert.equal(r.w+r.d+r.l,1,'record did not count one game');
  assert.equal(record(r,m,G.winnerOf(m),packs[sport]),r,'duplicate finish not ignored');
}
function fiveMatch(i,counters) {
  const sport='five',pack=packs[sport], [us,them]=idx(sport,i);
  let m=Five.newGame({us,them,len:output.lengths.five,level:'normal',seed:i*991+7},pack), initial=m;
  const r=makeRng(i+5); let attempts=0,tov=0,poss=0,pts=0,liveSteps=0,wasChecked=false; let inboundSteps=0,fullCourtTurns=0,farHoopTurns=0,continuityChecks=0,backcourtEvents=0,bonusFouls=0,actualPoss=0,tips=0,tipHome=0,tipAway=0,tipClockSeconds=0;
  while(m.phase!=='over'){
    assert(m.turn<5000,'too many turns'); m=Five.resume(m);
    const s=Five.open(m,pack), mind=newMind(); let k=0;
    if(s.fullCourt){fullCourtTurns++; farHoopTurns+=+(s.attackTeam===1); assert([0,1].includes(s.attackTeam));}
    // Store and compare explicit checkpoints, avoiding synthetic claims when a transition is reset by rule.
    if(m.court&&s.fullCourt){
      for(const p of [...s.off,...s.def]){
        const team=p.team?1-s.attackTeam:s.attackTeam;
        const old=m.court.teams[team].find(q=>q.key===p.key)||m.court.teams[team].find(q=>q.slot===p.slot);
        if(old){const y=s.attackTeam?28-p.y:p.y;assert(Math.hypot(p.x-old.x,y-old.y)<1e-6,'player teleported at possession boundary');continuityChecks++;}
      }
      if(m.court.restart==='inbound')assert.equal(s.phase,'inbound');
    }
    if(m.teamFouls){assert(m.teamFouls.every(v=>Number.isInteger(v)&&v>=0));}

    while(!s.out) {
      fStep(s,botInput(s,BOTS.normal,r,mind,FD));
      k++; liveSteps++; inboundSteps+=+(s.phase==='inbound'); if(k%30===0) assertFinite(s,[...s.off,...s.def],counters,0.35);
      if(k>6000) throw Error('possession timeout');
      for(const e of s.events||[]) inc(counters.events,e.type);
    }
    if(s.out.kind==='tip'){
      tips++;tipHome+=+(s.out.tipTeam===0);tipAway+=+(s.out.tipTeam===1);
      assert(m.tipPending,'tip observed after opening');assert(s.out.pts===0&&[0,1].includes(s.out.tipTeam));assert(Number.isInteger(s.out.tipKey));
    }else if(!m.again) poss++; pts+=s.out.pts;
    if(['strip','intercept','steal','clock','turnover'].includes(s.out.kind)) tov++;
    attempts+=['make','miss','block'].includes(s.out.kind);
    inc(counters.outcomes,s.out.kind);
    assert(Number.isFinite(s.t)&&s.t>0); assert(Number.isInteger(s.out.pts)&&s.out.pts>=0);
    const used=s.fullCourt?s.gameUsed:(s.ft?.length?s.releaseTime+(s.rebound?.afterFree?s.rebound.after:0):(s.finishTime??s.t));
    assert(Number.isFinite(used)&&used>=0&&used<=s.t+.1,'invalid game time');
    backcourtEvents+=+(['backcourt','eightSeconds'].includes(s.out.kind));bonusFouls+=+(s.out.foulType==='bonus'||s.out.bonus===true);
    const v=Five.commit(m,s.out,used,pack);
    if(v.teamFouls){if(v.part===m.part){assert(v.teamFouls.every((n,i)=>n>=m.teamFouls[i]));}else assert.deepEqual(v.teamFouls,[0,0],'quarter foul reset');}
    if(s.fullCourt&&v.phase!=='over'&&v.part===m.part){assert(v.court,'full court checkpoint missing');}

    if(s.out.kind==='tip'){
      assert(v.tipPending===false&&v.poss===s.out.tipTeam&&(m.part!==0||v.first===s.out.tipTeam));
      assert.deepEqual(v.score,m.score);assert.deepEqual(v.pl,m.pl);assert(v.court?.key===s.out.tipKey);tipClockSeconds+=used;
    }else actualPoss+=+(v.poss!==m.poss||v.part!==m.part||v.phase==='over');
    assert(v.turn>m.turn); assert(v.score[0]>=m.score[0]&&v.score[1]>=m.score[1]);
    m=v;
    if(!wasChecked && m.phase!=='over'&&m.turn>=4){saveRoundtrip(sport,m);wasChecked=true;}
  }
  assert(wasChecked,'no live save checked'); assert(m.part>=3); assert.notEqual(Five.winnerOf(m),-1); assert.equal(m.left,0);
  for(const t of [0,1]) {
    assert.equal(m.quarters.reduce((x,q)=>x+q[t],0),m.score[t],'quarters mismatch');
    assert.equal(sumRow(m,t,0),m.score[t],'scorer points mismatch');
    for(const [k,v] of Object.entries(m.pl)) {
      assert(v.every(x=>Number.isInteger(x)&&x>=0),'invalid box score');
      assert(v[5]<=v[6]&&v[7]<=v[8]&&v[7]<=v[5]&&v[8]<=v[6],'shot attempts violate made/attempt');
    }
  }
  finalRecorded(sport,m);
  return {s:m.score,w:Five.winnerOf(m),pts,poss,tov,attempts,reb:sumRow(m,0,1)+sumRow(m,1,1),ast:sumRow(m,0,2)+sumRow(m,1,2),steps:liveSteps,ot:m.part>3,inboundSteps,fullCourtTurns,farHoopTurns,continuityChecks,backcourtEvents,bonusFouls,actualPoss,tips,tipHome,tipAway,tipClockSeconds};
}
function elevenMatch(i,counters){
  const sport='eleven',pack=packs[sport],[us,them]=idx(sport,i);
  let m=Eleven.newGame({us,them,len:output.lengths.eleven,level:'normal',seed:i*7919+7},pack);
  let steps=0, wasChecked=false,cardEvents=0,handEvents=0,gkActions=0,advantageEvents=0,handballs=0,wallSet=0,wallBlocks=0;
  while(m.phase!=='over'){
    assert(m.part<3,'too many parts'); m=Eleven.resume(m); const s=Eleven.open(m,pack); let k=0;
    while(s.phase!=='over'){
      eStep(s,null); ++steps; ++k;
      if(k%30===0) assertFinite(s,s.p.filter(p=>!p.dismissed),counters,0.35);
      for(const e of s.events||[]) {
        inc(counters.events,e.type); if(e.kind) inc(counters.outcomes,e.kind);
        cardEvents+=+(/card|dismiss|red|yellow/i.test(e.type));
        handEvents+=+(/hand/i.test(e.type+' '+(e.kind??'')));
        gkActions+=+(/keeper|save|catch|parry/i.test(e.type));
        advantageEvents+=+(/advantage/i.test(e.type));handballs+=+(e.type==='handball');wallSet+=+(e.type==='wallSet');wallBlocks+=+(e.type==='wallBlock');
      }
      if(k>60000 || s.t>1000) throw Error('half timeout');
      if(!wasChecked && s.phase==='dead'&&s.next){saveRoundtrip(sport,Eleven.snap(m,s));wasChecked=true;}
    }
    const v=Eleven.snap(m,s);
    assert(v.turn>m.turn); assert(v.stat[0].goals>=m.stat[0].goals&&v.stat[1].goals>=m.stat[1].goals);
    m=v;
  }
  if(m.abandoned==null)assert.equal(m.part,1); assert.equal(m.left,0);
  for(const t of [0,1]){
    const s=m.stat[t];
    assert(s.goals<=s.on&&s.on<=s.shots,'goals > on target > shots'); assert(s.passOk<=s.pass,'pass accuracy >100%');
    assert.equal(sumRow(m,t,0),s.goals,'scorer goals mismatch');
    assert.equal(m.log.filter(x=>x.team===t).length,s.goals,'goal log mismatch');
    assert(m.line[t].length===11&&new Set(m.line[t]).size===11,'duplicate lineup');
  }
  finalRecorded(sport,m);
  return {s:Eleven.scoreOf(m),w:Eleven.winnerOf(m),shots:m.stat.reduce((a,s)=>a+s.shots,0),on:m.stat.reduce((a,s)=>a+s.on,0),pass:m.stat.reduce((a,s)=>a+s.pass,0),ok:m.stat.reduce((a,s)=>a+s.passOk,0),won:m.stat.reduce((a,s)=>a+s.won,0),corner:m.stat.reduce((a,s)=>a+s.corner,0),off:m.stat.reduce((a,s)=>a+s.off,0),steps,saveChecked:wasChecked,cardEvents,handEvents,gkActions,advantageEvents,handballs,wallSet,wallBlocks};
}
if (createFixture) {
 const save=emptySave();
 for(const sport of ['five','eleven']){const pack=packs[sport],G=sport==='five'?Five:Eleven;
    save.careers[sport]=autoRun(newCareer(123,sport==='five'?FORM:FORM11,pack),pack,c=>c.stage==='pro'&&c.pro>=2&&c.phase==='block');
    const len=pack.sport.match.lengths[0];let live=G.newGame({us:0,them:1,len,seed:42,level:'normal'},pack);
    if(sport==='five'){
      const r=makeRng(87);for(let i=0;i<4;i++){
        const s=Five.open(live,pack), mind=newMind();let steps=0;
        while(!s.out){fStep(s,botInput(s,BOTS.normal,r,mind,FD)); if(++steps>6000) throw Error('fixture timeout');}
        live=Five.commit(live,s.out,s.ft?.length?s.releaseTime+(s.rebound?.afterFree?s.rebound.after:0):(s.finishTime??s.t),pack);
      }
    }else{
      const s=Eleven.open(live,pack);for(let i=0;i<1000&&s.phase!=='over';i++)eStep(s,null);
      live=Eleven.snap(live,s);
    }
    save.play[sport]={...emptyPlay(),w:7,d:2,l:3,live,last:{us:0,them:1,level:'normal',len}};
 }
 fs.writeFileSync(createFixture,exportSave(save));
}
if(fixture){
 const oldRaw=fs.readFileSync(fixture,'utf8'), old=JSON.parse(oldRaw);
 // Current actual browser validates old games against expanded exhibition packs.
 const data=p=>JSON.parse(fs.readFileSync(new URL('../data/'+p,import.meta.url),'utf8'));
 let actualPacks=packs;
 if(fs.existsSync(new URL('../data/five/depth.json',import.meta.url))){
   const {withDepth,withLegends}=await import('../core/eleven/legends.mjs');
   actualPacks={five:withDepth(packs.five,data('five/depth.json'),data('five/legends.json')),eleven:withLegends(packs.eleven,data('eleven/legends.json'))};
 }
 const parsed=parseSave(oldRaw,actualPacks), imported=importSave(oldRaw,actualPacks);
 assert(!parsed.broken&&imported,'legacy save not accepted');
 for(const sport of ['five','eleven']) {
   for(const k of Object.keys(old.careers[sport].p)) assert.deepEqual(parsed.save.careers[sport].p[k],old.careers[sport].p[k],'legacy player field loss: '+k);
   for(let i=0;i<old.careers[sport].hist.length;i++)for(const [k,v] of Object.entries(old.careers[sport].hist[i])) assert.deepEqual(parsed.save.careers[sport].hist[i][k],v,'legacy history field loss: '+k);
   assert.equal(parsed.save.play[sport].w,7);assert.deepEqual(parsed.save.play[sport].live.line,old.play[sport].live.line);
   for(const [k,v] of Object.entries(old.play[sport].live.pl)) assert.deepEqual(parsed.save.play[sport].live.pl[k].slice(0,v.length),v,'legacy player box stats loss: '+k);
   if(sport==='five'){for(let t=0;t<2;t++){const was=old.play.five.live.energy[t],newE=parsed.save.play.five.live.energy[t];assert.deepEqual(newE.slice(0,was.length),was);assert(newE.slice(was.length).every(x=>x===1));}}
 }
 const bad=JSON.parse(oldRaw); bad.play.five.live.score=[-10,0];
 assert(parseSave(JSON.stringify(bad),actualPacks).broken); assert.equal(importSave(JSON.stringify(bad),actualPacks),null);
 const injected=oldRaw.replace('{','{"__proto__":{"qaUndo":"injected"},');
 assert.equal(Object.prototype.qaUndo,undefined);assert(importSave(injected,actualPacks));assert.equal(Object.prototype.qaUndo,undefined);
 output.legacy='old v1 player and live game preservation, invalid score and prototype property tested';
}
for(const sport of ['five','eleven'].filter(k=>mode==='all'||k===mode)){
 const counters={samples:0,pairs:0,nearPairs:0,events:{},outcomes:{}}, rows=[], failed=[], start=performance.now();
 for(let i=offset;i<offset+n;i++) {try{rows.push((sport==='five'?fiveMatch:elevenMatch)(i,counters))}catch(e){failed.push({i,error:e.message,stack:e.stack});} if((i-offset+1)%20===0)console.error(sport,i-offset+1,'/',n,'completed',rows.length,'failed',failed.length);}
 const keys=Object.keys(rows[0]||{}).filter(k=>typeof rows[0][k]==='number'&&!['w'].includes(k)), result={attempted:n,completed:rows.length,failed,seconds:+((performance.now()-start)/1000).toFixed(2),wins:rows.filter(x=>x.w===0).length,draws:rows.filter(x=>x.w===-1).length,losses:rows.filter(x=>x.w===1).length,score:summarize(rows.map(x=>x.s[0]+x.s[1])),byMetric:Object.fromEntries(keys.map(k=>[k,summarize(rows.map(x=>x[k]))])),sampledState:counters};
 if(sport==='five'){result.ot=rows.filter(x=>x.ot).length;result.ppp=rows.reduce((a,x)=>a+x.pts,0)/rows.reduce((a,x)=>a+x.poss,0);result.truePossessionPPP=rows.reduce((a,x)=>a+x.pts,0)/rows.reduce((a,x)=>a+x.actualPoss,0);}
 else {result.conversion=rows.reduce((a,x)=>a+x.s[0]+x.s[1],0)/rows.reduce((a,x)=>a+x.shots,0);result.passAccuracy=rows.reduce((a,x)=>a+x.ok,0)/rows.reduce((a,x)=>a+x.pass,0);result.midgameSaveChecks=rows.filter(x=>x.saveChecked).length;}
 output.tests[sport]=result;
}
console.log(JSON.stringify(output,null,2));
if(Object.values(output.tests).some(x=>x.failed.length))process.exitCode=1;

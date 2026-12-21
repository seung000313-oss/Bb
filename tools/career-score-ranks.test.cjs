'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const vm=require('node:vm');
const path=require('node:path');
const {performance}=require('node:perf_hooks');
const ROOT=path.join(__dirname,'..');
const C=require('../career/engine/sim.js');
const R=require('../career/core/rng.js');
const L=require('../career/core/league.js');
const T=require('../career/data/tuning.json');
const native=vm.runInNewContext(execFileSync('python3',[path.join(ROOT,'tools/alias_engine.py')],{encoding:'utf8'}));
const league=JSON.parse(execFileSync('python3',['-c','import sys,json;sys.path.insert(0,"tools");import build_career_real as b;print(json.dumps(b.league()))'],{encoding:'utf8',cwd:ROOT,maxBuffer:1024*1024*6}));
const teams=league.clubs.map(x=>x.id), own=teams[0];
const newEngine=()=>C.create({real:native,tuning:T,league});
const ownPlayer={role:'B',position:'SS',stats:{contact:81,power:63,speed:69,defense:62}};
const seed=442139;
function recorded(engine, includePlayer){
  const schedule=L.makeSchedule(R.createRng(seed),teams,144), rng=R.createRng('scores:'+seed), rows=[];
  for (let d=0;d<schedule.length;d++)for(const g of schedule[d]){
    const detailed=includePlayer ? engine.simGame(g.home,g.away,{rng,player:ownPlayer,playerTeam:own,playing:true,gameNo:d}) : null;
    const r=detailed||L.quickSim(rng,{bat:64,pit:64},{bat:64,pit:64},T);
    rows.push([teams.indexOf(g.home),teams.indexOf(g.away),r.hs,r.as]);
  }
  return rows;
}
const query=(engine,rows)=>engine.seasonRanks({seed,teams,results:rows,own,stableOwn:true});
function assertCounts(q,detailed=0){
  assert.equal(q.games,720);
  assert.equal(q.reconstructed,720-detailed);
  assert.equal(q.detailed,detailed);
  assert.equal(q.source,'score-replay');
  for(const k of teams)assert.equal(q.teams[k],144,k);
  for(const x of q.bat.concat(q.pit)){
    assert(x.stats.g<=q.teams[x.team],x.name);
    assert(x.stats.g>0,x.name);
  }
  assert(q.bat.filter(x=>x.team!==own && x.stats.g>80).length>=teams.length*5);
  assert(q.pit.filter(x=>x.team!==own && x.stats.g>16).length>=teams.length*3);
}
test('all 720 real KBO standings fixtures produce 144 player-result games per team; totals do not mutate saves, RNG or own stats', () => {
  const engine=newEngine(), start=performance.now(), rows=recorded(engine,true);
  const recordedMs=performance.now()-start;
  assert.equal(rows.length,720);
  const saved=engine.exportSeason(), ownBefore=engine.seasonLine();
  assert.equal(saved.ranks.games,144,'detailed games are the own-schedule subset');
  assert.equal(saved.ranks.v,2);
  assert.equal(Math.max(...Object.entries(saved.ranks.teams).filter(([id])=>id!==own).map(([,g])=>g)),16);
  const copy=JSON.stringify(rows);
  const t=performance.now(), q=query(engine,rows), rebuiltMs=performance.now()-t;
  assertCounts(q,144);
  const existing=engine.seasonRanks();
  // Counting stats stay identical. Context-adjusted rates use the whole league on the full table.
  const raw=(rows)=>rows.filter(x=>x.team===own&&x.id!=='me').map(({stats,...row})=>{
    const {war,wrcPlus,eraPlus,...counting}=stats;return {...row,stats:counting};
  });
  assert.deepEqual(raw(q.bat),raw(existing.bat));
  assert.deepEqual(raw(q.pit),raw(existing.pit));
  assert.equal(JSON.stringify(rows),copy);
  assert.deepEqual(engine.exportSeason(),saved);
  assert.deepEqual(engine.seasonLine(),ownBefore);
  assert.equal(q.bat.find(x=>x.id==='me').stats.h,ownBefore.bat.h);
  assert.equal(q.bat.find(x=>x.id==='me').stats.pa,ownBefore.bat.pa);
  const runsAllowed=Object.fromEntries(teams.map(id=>[id,0]));
  for(const [home,away,hs,as] of rows){runsAllowed[teams[home]]+=as;runsAllowed[teams[away]]+=hs;}
  for(const id of teams)assert.equal(q.pit.filter(x=>x.team===id&&x.id!=='me').reduce((a,x)=>a+x.stats.er,0),runsAllowed[id],id);
  const again=performance.now();assert.deepEqual(query(engine,rows),q);const cacheMs=performance.now()-again;
  const loaded=newEngine();loaded.importSeason(saved);
  assert.deepEqual(query(loaded,JSON.parse(copy)),q,'fully covered old detailed snapshot stays exact after load');
  const legacy=newEngine(), v1=JSON.parse(JSON.stringify(saved));
  v1.ranks.v=1;v1.ranks.bat=v1.ranks.bat.map(x=>x.slice(0,13));v1.ranks.pit=v1.ranks.pit.map(x=>x.slice(0,7));
  legacy.importSeason(v1);
  assert.equal(legacy.exportSeason().ranks.v,1);
  assert(legacy.seasonRanks().pit.every(x=>x.stats.w===undefined),'do not show unknown decisions as zero');
  const legacyRebuild=query(legacy,rows);
  assertCounts(legacyRebuild);
  assert(legacyRebuild.pit.some(x=>x.stats.w>0));
  assert.deepEqual(legacy.seasonLine(),ownBefore);
  const old=newEngine();delete saved.ranks;old.importSeason(saved);
  const rebuilt=query(old,JSON.parse(copy));assertCounts(rebuilt);
  assert.deepEqual(rebuilt.bat.find(x=>x.id==='me'),q.bat.find(x=>x.id==='me'));
  assert.deepEqual(query(old,rows),rebuilt,'old save without partial rankings is rebuilt once, not cumulatively');
  assert.deepEqual(old.seasonLine(),ownBefore);
  const traded=loaded.seasonRanks({seed,teams,results:rows,own,stableOwn:false});
  assert.deepEqual(traded,rebuilt,'a midseason trade discards the uncertain NPC subset without touching the player');
  console.log('KBO gameplay score production '+Math.round(recordedMs)+' ms, 720 replay '+Math.round(rebuiltMs)+' ms, cached ranking export '+Math.round(cacheMs)+' ms');
});
test('midseason append, repeated fetch, race-free reset, and unplayed games',()=>{
  const e=newEngine(), all=recorded(e,false), first=all.slice(0,53);
  const initial=query(e,first);
  assert.equal(initial.games,53);
  assert.equal(Object.values(initial.teams).reduce((a,b)=>a+b,0),106);
  assert.deepEqual(query(e,first),initial);
  const last=all.slice(0,91);assert.deepEqual(query(e,last),query(newEngine(),last));
  assert.deepEqual(query(e,first),initial);
  assert.equal(query(e,[]).games,0);
  const amended=first.slice();
  amended[10]=amended[10].slice();amended[10][2]++;
  assert.deepEqual(query(e,amended),query(newEngine(),amended));
  assert.notDeepEqual(query(e,amended).pit,initial.pit);
  assert.equal(query(e,[...first,[-1,2,4,3],[1,1,2,2],[2,3,101,0]]).games,53);
});

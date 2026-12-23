'use strict';
const {execFileSync}=require('node:child_process');
const {test}=require('node:test'), assert=require('node:assert/strict');
const vm=require('node:vm'), path=require('node:path');
const R=require('../career/core/rng.js'), L=require('../career/core/league.js'), T=require('../career/data/tuning.json');
const root=path.join(__dirname,'..');
const C=require(process.env.OLD_ENGINE || '../career/engine/sim.js');
const native=vm.runInNewContext(execFileSync('python3',[path.join(root,'tools/alias_engine.py')],{encoding:'utf8'}));
const template=JSON.parse(execFileSync('python3',['-c','import sys,json;sys.path.insert(0,"tools");import build_career_real as b;print(json.dumps(dict(dom=b.league(),**b.abroad()[0])))'],{encoding:'utf8',cwd:root,maxBuffer:1024*1024*18}));
function run(lg,seed){
 const league=template[lg], teams=league.clubs.map(x=>x.id), games={dom:144,jp:143,us:162}[lg], own=teams[0];
 const rows=[], rng=R.createRng('calibration:'+seed), records=L.makeSchedule(R.createRng(seed),teams,games);
 records.forEach(day=>day.forEach(g=>{
  const rv=L.quickSim(rng,{bat:64,pit:64},{bat:64,pit:64},T);
  rows.push([teams.indexOf(g.home),teams.indexOf(g.away),rv.hs,rv.as]);
 }));
 let now=performance.now();
 const q=C.create({real:native,tuning:T,league}).seasonRanks({seed,teams,results:rows,own,stableOwn:false});
 const ms=Math.round(performance.now()-now);
 const decisions=rows.filter(r=>r[2]!==r[3]).length;
 assert.equal(q.pit.reduce((sum,x)=>sum+x.stats.w,0),decisions);
 assert.equal(q.pit.reduce((sum,x)=>sum+x.stats.l,0),decisions);
 for(const stat of ['sv','hld'])assert(q.pit.some(r=>r.stats[stat]>0),stat);
 assert(q.bat.filter(x=>x.stats.pa>=Math.floor(games*3.1)).every(({stats:x})=>
   Number.isFinite(x.wrcPlus)&&Number.isFinite(x.war)&&x.ab-x.so-x.hr+x.sf>0));
 assert(q.pit.filter(x=>x.stats.outs>=games*3).every(x=>Number.isFinite(x.stats.war)&&Number.isFinite(x.stats.eraPlus)));
 assert(!q.pit.some(({stats:x})=>x.w+x.l+x.hld+x.sv>x.g));
 const bs=q.bat.map(x=>x.stats),ps=q.pit.map(x=>x.stats),qb=bs.filter(x=>x.pa>=Math.floor(q.teams[own]*3.1)),qp=ps.filter(x=>x.outs>=q.teams[own]*3);
 const top=(aa,f)=>aa.map(f).sort((a,b)=>b-a);
 const sum=(aa,k)=>aa.reduce((a,x)=>a+x[k],0),rat=(a,b)=>Math.round(a/b*1000)/1000;
 return {lg,seed,games:q.games,ms, runsPerGame:rat(rows.reduce((a,x)=>a+x[2]+x[3],0),q.games*2),outPA:rat(sum(ps,'outs'),sum(bs,'pa')),ab:sum(bs,'ab'),h:sum(bs,'h'),avg:rat(sum(bs,'h'),sum(bs,'ab')),hrG:rat(sum(bs,'hr'),q.games*2),sbG:rat(sum(bs,'sb'),q.games*2),paG:rat(sum(bs,'pa'),q.games*2),bbPA:rat(sum(bs,'bb'),sum(bs,'pa')),kPA:rat(sum(ps,'so'),sum(bs,'pa')),nQB:qb.length,nQP:qp.length,
      avgHi:rat(top(qb,x=>x.h/x.ab)[0],1), avg10:rat(top(qb,x=>x.h/x.ab)[9],1), opsHi:rat(top(qb,x=>(x.h+x.bb+x.hbp)/(x.ab+x.bb+x.hbp+x.sf)+(x.h+x.d2+2*x.d3+3*x.hr)/x.ab)[0],1),
      hrHi:top(bs,x=>x.hr)[0],hr10:top(bs,x=>x.hr)[9],sbHi:top(bs,x=>x.sb)[0],sb10:top(bs,x=>x.sb)[9],eraLow:rat(-top(qp,x=>-x.er*27/x.outs)[0],1),soHi:top(ps,x=>x.so)[0],so10:top(ps,x=>x.so)[9],IPHi:rat(top(ps,x=>x.outs/3)[0],1),gpHi:top(bs,x=>x.g)[0],gamesHi10:top(bs,x=>x.g)[9],maxP:top(ps,x=>x.g)[0]};
}
const LG=['dom','jp','us'], SEEDS=process.env.ONE?[442139]:[442139,332113,66551];
if(process.env.BENCH){
 for(const lg of LG)for(const seed of SEEDS)console.log(JSON.stringify(run(lg,seed)));
}else{
 test('three leagues preserve complete score coverage and improve leaderboard distributions on fixed seeds',()=>{
  const limits={
   dom:{games:720,hr:[31,65],sb:[23,63],avg:[.312,.404],ops:[.925,1.25],era:[.95,3.55],k:[165,253],ip:[158,218],gp:[138,144]},
   jp:{games:858,hr:[25,54],sb:[17,52],avg:[.288,.371],ops:[.865,1.16],era:[1.7,3.8],k:[134,235],ip:[146,205],gp:[138,143]},
   us:{games:2430,hr:[36,73],sb:[37,78],avg:[.291,.385],ops:[.918,1.25],era:[1.70,3.97],k:[178,272],ip:[178,242],gp:[155,162]}
  };
  const byLeague={};
  for(const lg of LG)for(const seed of SEEDS){
   const q=run(lg,seed), lim=limits[lg];
   (byLeague[lg]||(byLeague[lg]=[])).push(q);
   assert.equal(q.games,lim.games,lg);
   for(const [key,value] of Object.entries({hr:q.hrHi,sb:q.sbHi,avg:q.avgHi,ops:q.opsHi,era:q.eraLow,k:q.soHi,ip:q.IPHi,gp:q.gpHi})){
    assert(value>=lim[key][0]&&value<=lim[key][1],`${lg}/${seed} ${key}: ${value}`);
   }
   assert(q.bbPA>=.058&&q.bbPA<=.115,JSON.stringify(q));
   assert(q.nQB&&q.nQP,JSON.stringify(q));
   console.log(JSON.stringify(q));
  }
  const median=(l,k)=>byLeague[l].map(x=>x[k]).sort((a,b)=>a-b)[Math.floor(SEEDS.length/2)];
  if(SEEDS.length===3){
   assert(median('dom','hrHi')>=38&&median('dom','hrHi')<=53);
   assert(median('dom','sbHi')>=30&&median('dom','eraLow')>=1.4);
   assert(median('jp','avgHi')<.354&&median('jp','hrHi')<median('dom','hrHi'));
   assert(median('us','avgHi')<.359&&median('us','sbHi')>=43);
  }
 });
 // 2026-12-22 사용자 제보: 오버롤 109 타자가 4할·90홈런. 목표 범위는 tools/sim/career-targets.json(전체 측정은 npm run sim:career)
 test('최고점 타자도 시즌 성적이 실제 KBO 최고 기록 부근에 머물고, 구원투수 한 명에게 등판이 몰리지 않는다',async()=>{
  const S=require('./sim/career-season-sim.cjs'), CR=S.load().CareerReal, mean=(a)=>a.reduce((x,y)=>x+y,0)/a.length;
  for(const id of ['B-109','B-SLG','B-90']){
   const type=S.TARGETS.me[id], xs=[11,12,13,14].map(seed=>S.season(CR,type,seed)), m=xs.map(x=>S.mine(type,x)), goal=type.goal;
   assert(mean(m.map(x=>x.hr))<=goal.hr[1]+6,id+' 홈런 '+m.map(x=>x.hr));
   assert(mean(m.map(x=>x.hr))>=goal.hr[0]-6,id+' 홈런 '+m.map(x=>x.hr));
   assert(mean(m.map(x=>x.avg))<=goal.avg[1]+.02&&mean(m.map(x=>x.avg))>=goal.avg[0]-.03,id+' 타율 '+m.map(x=>x.avg.toFixed(3)));
   for(const x of xs)for(const r of x.ranks.pit)if(r.stats.g>90)assert.fail('등판 '+r.id+' '+r.stats.g);
   // 2026-12-23 투수 분업: 선발 210이닝, 구원(30경기 이상) 130이닝을 넘거나 홀드·도루가 비면 다시 몰린 것이다.
   for(const x of xs)for(const r of x.ranks.pit){const ip=r.stats.outs/3;assert(ip<=210&&(r.stats.g<=36||ip<=130),`이닝 ${r.id} ${r.stats.g}경기 ${ip.toFixed(0)}`);}
   const lg=xs.map(x=>S.league(x.ranks)), at=k=>mean(lg.map(x=>x[k]));
   assert(at('ip8')>=48&&at('ip8')<=74&&at('ip14')>=22&&at('hldTeam')>=45&&at('hldTeam')<=85,JSON.stringify(lg[0]));
   // v12.4: 다른 구장 득점이 고르게 나와 접전·세이브가 지나치게 많던 문제(팀 세이브 44, 실제 28~36)
   assert(at('svTeam')>=27&&at('svTeam')<=38&&at('ip5')>=78&&at('ip5')<=101,'세이브 '+at('svTeam')+' 5선발 '+at('ip5'));
   assert(at('sbTeam')>=65&&at('sbTeam')<=125,'팀 도루 '+at('sbTeam'));
  }
 });
 test('score-aware fallback matches atypical ties, shutouts, and 99-run fixtures for both clubs',()=>{
  const league=template.dom, teams=league.clubs.map(x=>x.id);
  const rows=[[0,1,99,99],[1,0,0,99],[0,1,99,0],[1,0,3,2],[0,1,1,0],[1,0,0,0],[1,0,99,98]];
  const engine=C.create({real:native,tuning:T,league});
  const q=engine.seasonRanks({seed:52671,teams,results:rows,own:teams[0],stableOwn:false});
  assert.equal(q.games,rows.length);
  for(const k of [0,1]){
   const er=rows.reduce((sum,[h,a,hr,ar])=>sum+(h===k?ar:hr),0);
   assert.equal(q.pit.filter(x=>x.team===teams[k]).reduce((sum,x)=>sum+x.stats.er,0),er);
   assert.equal(q.teams[teams[k]],rows.length);
  }
 });
}

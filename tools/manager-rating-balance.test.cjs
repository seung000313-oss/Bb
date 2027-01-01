'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const load=require('./sim/manager-load.cjs');
const {api:A,tuning:T,data,save}=load(), source=require('../data/player-db.json').players;
const byCard=new Map(source.map(p=>[p.dbId,p]));
const clone=x=>JSON.parse(JSON.stringify(x));
const open=w=>{while(w.fa.d<T.fa.days)A.coachMarket(w);A.coachMarket(w);assert.equal(A.openSeason(w),'');return w;};
test('all manager rows have exact stable BC card identity, additive DB profile and movement evidence',()=>{
 assert.equal(data.players.length,411);
 assert.equal(new Set(data.players.map(p=>p.rankCardKey)).size,411);
 assert.equal(data.players.filter(p=>p.runningModel).length,205);
 assert.equal(data.players.filter(p=>!p.isP&&p.runningModel?.floor>p.speed).length,26);
 const w=A.create('c02','source-check');
 for(const d of data.players){
  const raw=byCard.get(d.rankCardKey);assert.ok(raw,d.id);assert.equal(raw.isP,d.isP);
  assert.deepEqual(d.statProfile,raw.statProfile);
  assert.deepEqual(globalThis.SignatureStatProfile.lookup(raw),raw.statProfile);
  const p=w.players[d.id];assert.ok(p);assert.equal(p.rankCardKey,d.rankCardKey);
  assert.deepEqual(p.statProfile.stats,raw.statProfile.stats);
  assert.equal(p.statProfile.modelRevision,3);
  if(d.runningModel){
   const r=globalThis.SignatureStatProfile.runningOf(raw);
   assert.ok(r,d.rankCardKey);
   assert.deepEqual(d.runningModel,{...r,baseSpeed:d.speed});
  }
 }
 const ko=w.players['fix_61353'],park=w.players['fix_68703'];
 assert.equal(ko.club,'c05');assert.equal(park.club,'c10');
 assert.deepEqual(ko.statProfile.seasonRef,['k61353-b',2025,'KIA']);
 assert.deepEqual(park.statProfile.seasonRef,['k68703-p',2020,'한화']);
});
test('specialist floors change only actual motion (including batter and pinch-runner), not raw OVR or training',()=>{
 const w=open(A.create('c02','runner-check')),p=Object.values(w.players).find(q=>q.name==='조수행'),h=Object.values(w.players).find(q=>q.name==='황성빈'),yang=Object.values(w.players).find(q=>q.name==='양의지');
 assert.equal(p.speed,55);assert.equal(h.speed,59);assert.equal(A.P.statProfile.value(p,'acceleration'),99);
 assert.equal(A.P.statProfile.value(yang,'catching'),95);
 const before={ovr:A.ovr(p),pot:p.pot,sal:p.sal,market:A.market(p)};
 p.fat=0;assert.equal(A.match.runnerSpeed(p),86);h.fat=0;assert.equal(A.match.runnerSpeed(h),96);
 assert.deepEqual({ovr:A.ovr(p),pot:p.pot,sal:p.sal,market:A.market(p)},before);
 p.speed+=3;assert.equal(A.match.runnerSpeed(p),89);p.speed-=5;assert.equal(A.match.runnerSpeed(p),84);p.speed+=2;
 p.fat=85;assert.equal(A.match.runnerSpeed(p),86-(p.speed-A.S.eff(T,p).speed));p.fat=0;
 // Force the real match engine to enact a walk and a pinch runner using
 // that same stock player (not a synthetic direct call).
 p.club=w.me;p.lv=1;delete p.inj;delete p.pain;
 const game=A.openMatch(w),side=game.t.findIndex(t=>t.club===w.me);game.half=side;
 const t=game.t[side],row=t.line.findIndex(x=>x.id===p.id);
 if(row!==-1)t.i=row;
 else {t.bench=t.bench.filter(id=>id!==p.id);t.line[0].id=p.id;t.i=0;}
 assert.equal(A.match.step(game,'walk').res,'BB');
 assert.equal(game.bases[0].id,p.id);assert.equal(game.bases[0].speed,86);
 const h2=Object.values(w.players).find(q=>q.name==='황성빈');h2.club=w.me;
 t.bench=t.bench.filter(id=>id!==h2.id);t.bench.push(h2.id);
 const slot=t.line.findIndex(x=>x.id===p.id);assert.ok(A.match.swapBat(game,side,slot,h2.id));assert.equal(game.bases[0].speed,96);
});
test('legacy manager saves refresh only untouched additive fields and recover source IDs after transfer',()=>{
 let w=A.create('c02','legacy-rating'),p=Object.values(w.players).find(q=>q.name==='조수행'),g=Object.values(w.players).find(q=>q.generatedReserve&&!q.isP);
 assert.ok(g);const generated=clone(g.statProfile),train=A.P.statProfile.set;
 p.club='c03';delete p.rankCardKey;delete p.runningModel;
 p.statProfile={v:1,modelRevision:2,stats:{acceleration:77,fieldReaction:75,catching:72,throwPower:69,fieldRange:71},source:{acceleration:'existing-rating',fieldReaction:'trained',catching:'position-prior',throwPower:'manual',fieldRange:'neutral'}};
 p.speed+=2;const before={ovr:A.ovr(p),speed:p.speed,pot:p.pot,sal:p.sal,yr:p.yr,club:p.club};
 const r=save.load(JSON.stringify(w),A);assert.ok(r.ok,r.error);w=A.use(r.value);const q=w.players[p.id];
 assert.deepEqual(q.statProfile.stats,{acceleration:99,fieldReaction:75,catching:80,throwPower:69,fieldRange:86});
 assert.equal(q.statProfile.modelRevision,3);assert.equal(q.rankCardKey,'["두산","\'26 조수행","B"]');
 assert.equal(A.match.runnerSpeed(q),88);assert.deepEqual({ovr:A.ovr(q),speed:q.speed,pot:q.pot,sal:q.sal,yr:q.yr,club:q.club},before);
 assert.deepEqual(w.players[g.id].statProfile,generated);assert.equal(w.players[g.id].runningModel,undefined);
 train(q,'catching',83);const again=save.load(JSON.stringify(w),A);assert.ok(again.ok,again.error);w=A.use(again.value);assert.equal(w.players[q.id].statProfile.stats.catching,83);
 // Wrong source-card reference is not used to silently replace a player's
 // identity (nor may a save fake its baserunning bonus).
 w.players[q.id].rankCardKey='["롯데","\'26 황성빈","B"]';w.players[q.id].runningModel={floor:99,baseSpeed:1};
 const bad=save.load(JSON.stringify(w),A);assert.ok(bad.ok,bad.error);A.use(bad.value);assert.equal(bad.value.players[q.id].runningModel,undefined);
});
test('candidate signing never reseeds any of the remaining foreign IDs',()=>{
 const w=A.create('c03','stable-market'),c=w.me,old=A.list(w,c).find(p=>p.foreignCategory==='ordinary'&&p.isP);
 const before=A.foreignCandidates(w,c);const candidate=before.find(p=>p.foreignCategory==='ordinary'&&p.isP&&p.foreignUSD<=800000);
 assert.ok(old&&candidate);
 assert.equal(A.foreignSign(w,c,candidate.id,100000,old.id),'');
 const after=A.foreignCandidates(w,c);assert.deepEqual(after,before.filter(x=>x.id!==candidate.id));
 const r=save.load(JSON.stringify(w),A);assert.ok(r.ok,r.error);assert.deepEqual(A.foreignCandidates(A.use(r.value),c),after);
 const second=after.find(p=>p.foreignCategory==='ordinary'&&p.isP);
 const same=after.filter(x=>x.id!==second.id);
 assert.equal(A.foreignSign(w,c,second.id,100000,candidate.id),'');assert.deepEqual(A.foreignCandidates(w,c),same);
});
test('manager-only balance tuning preserves legacy OVR and runs without altering career tuning',()=>{
 assert.deepEqual([T.gap.k,T.gap.pitchBelow,T.gap.bat],[1.15,.8,9]);
 assert.equal(A.ovr({isP:false,contact:70,power:60,speed:50}),T.ovr.B[0]*70+T.ovr.B[1]*60+T.ovr.B[2]*50);
});
test('Node and browser-scope generated player profiles are identical',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),root=path.join(__dirname,'..'),scope={};scope.window=scope;vm.createContext(scope);
 for(const f of ['assets/stat-profile.js','assets/stat-profile-registry.js','manager/core/players.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),scope);
 const mk=require('../career/core/rng.js').createRng,B=scope.ManagerCore.players;
 for(let i=0;i<12;i++){
  const id='n2028_'+i,seed='generated-profile-'+i;
  const a=A.P.rookie(T,mk(seed),id,new Set()),b=B.rookie(T,mk(seed),id,new Set());
  assert.deepEqual(a.statProfile,clone(b.statProfile));
  const x=A.P.foreignCandidate(T,mk(seed),`f2028_c01_0_o${i}`,'ordinary',i%3!==2,2028);
  const y=B.foreignCandidate(T,mk(seed),`f2028_c01_0_o${i}`,'ordinary',i%3!==2,2028);
  assert.deepEqual(x.statProfile,clone(y.statProfile));
 }
});

'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {api:A,save,tuning:T}=require('./sim/manager-load.cjs')(t=>{Object.assign(t.pitchDevelopment,{addDays:3,upgradeDays:{C:3,B:3,A:3},yearChance:1,yearMax:1,injChance:1});}),P=A.P,G=P.pitchGrade();
function season(seed){const w=A.create('c01',seed);while(w.fa.d<T.fa.days)A.coachMarket(w);A.coachMarket(w);assert.equal(A.openSeason(w),'');w.auto.roster=false;return w;}
function reset(p){Object.assign(p,{role:'SP',age:23,pot:95,service:6,control:56,stuff:60,velo:145,fat:0,pitchOwnedTraits:[],pitchRepertoire:[{n:'포심',v:145,u:55,g:'B',source:'official'},{n:'슬라이더',v:132,u:25,g:'C',source:'official'},{n:'체인지업',v:125,u:20,g:'B',source:'official'}]});delete p.inj;delete p.pitchInjury;delete p.pitchTrain;P.syncPitch(p);return p;}
function reload(w){const r=save.load(JSON.stringify(w),A);assert.ok(r.ok,r.error);return A.use(r.value);}
const sum=a=>a.reduce((s,x)=>s+x.u,0);
test('repertoire training uses service/potential max 6; grades grow independently of OVR',()=>{
 const w=season('six-pitch'),p=reset(A.list(w,w.me).find(x=>x.isP&&x.lv===2)),ov=A.ovr(p);
 assert.equal(P.pitchCapacity(T,p),6);
 assert.ok(P.addPitch(T,p,'ft'));assert.ok(P.addPitch(T,p,'cu'));assert.ok(P.addPitch(T,p,'fc'));assert.equal(P.addPitch(T,p,'fk'),false);
 assert.equal(P.pitchRows(p).length,6);assert.ok(Math.abs(sum(P.activePitches(p))-100)<1e-8);
 assert.ok(P.pitchRows(p).filter(x=>x.source==='game-trained').every(x=>x.g==='C'));assert.ok(P.upgradePitch(T,p,'sl'));
 assert.equal(P.pitchRows(p).find(x=>x.n==='슬라이더').g,'B');assert.equal(A.ovr(p),ov);
 assert.equal(new Set(P.activePitches(p).map(x=>x.n)).size,6);
});
test('pitch groups, leader, normal stat concurrent progress, cancellation, save compatibility',()=>{
 let w=season('pitch-group'),[p,q]=A.list(w,w.me).filter(x=>x.isP&&x.lv===2).slice(0,2).map(reset);
 assert.equal(A.setTraining(w,p.id,'stat','control'),'');
 assert.equal(A.setTrainingGroup(w,'pitch-add:ft',[p.id,q.id],p.id),'');
 A.playDay(w);let i=A.trainingInfo(w,p.id);assert.equal(i.pitch.sessions,1);assert.equal(i.stat.sessions,1);assert.equal(i.pitch.leader,true);
 w=reload(w);p=w.players[p.id];q=w.players[q.id];assert.deepEqual(A.trainingInfo(w,p.id),i);
 for(let d=0;d<10&&A.trainingInfo(w,p.id).pitch.status!=='complete';d++){p.fat=0;delete p.inj;delete p.pain;A.playDay(w);}
 assert.equal(A.trainingInfo(w,p.id).pitch.status,'complete');assert.ok(P.activePitches(p).some(x=>G.id(x.n)==='ft'));
 assert.equal(A.setTraining(w,p.id,'pitch-up','ft'),'');assert.equal(A.trainingInfo(w,p.id).stat.kind,'stat');
 for(let d=0;d<10&&A.trainingInfo(w,p.id).pitch.status!=='complete';d++){p.fat=0;delete p.inj;delete p.pain;A.playDay(w);}
 assert.equal(A.trainingInfo(w,p.id).pitch.status,'complete');assert.equal(P.pitchRows(p).find(x=>G.id(x.n)==='ft').g,'B');
 assert.equal(A.setTraining(w,p.id,'pitch-up',null),'');assert.equal(A.trainingInfo(w,p.id).pitch,null);assert.ok(A.trainingInfo(w,p.id).stat);
});
test('injury excludes only affected pitch, preserves raw share, heals, and survives reload',()=>{
 let w=season('pitch-inj'),p=reset(A.list(w,w.me).find(x=>x.isP&&x.lv===2)),before=JSON.stringify(P.pitchRows(p));
 const j=P.pitchRestriction(T,p,{n:'어깨 염증',d:20});assert.ok(j);assert.equal(P.activePitches(p).length,2);assert.ok(!P.activePitches(p).some(x=>x.n===j.n));assert.equal(p.ars.length,2);assert.ok(Math.abs(sum(P.activePitches(p))-100)<1e-8);
 w=reload(w);p=w.players[p.id];assert.deepEqual(p.pitchInjury,j);assert.ok(!P.activePitches(p).some(x=>x.n===j.n));
 assert.equal(P.recoverPitch(p,j.d),j.n);assert.equal(JSON.stringify(P.pitchRows(p)),before);assert.equal(p.ars.length,3);
});
test('annual experience can acquire one pitch; no growth while injured or low-potential',()=>{
 const w=season('pitch-year'),p=reset(A.list(w,w.me).find(x=>x.isP&&x.lv===2));const ov=A.ovr(p);
 assert.ok(P.yearlyPitch(T,p,1,'testyear'));assert.equal(P.pitchRows(p).length,4);assert.equal(A.ovr(p),ov);
 p.pot=60;assert.equal(P.yearlyPitch(T,p,1,'testyear2'),null);p.pot=99;p.inj={n:'테스트',d:2};assert.equal(P.yearlyPitch(T,p,1,'testyear3'),null);
});
test('invalid save rows/plan removed, last pitch cannot be disabled, usage and grade sanitized',()=>{
 const w=season('pitch-save'),p=reset(A.list(w,w.me).find(x=>x.isP&&x.lv===2));
 p.pitchRepertoire=[{n:'포심',v:999,u:999,g:'X',off:true},{n:'__proto__',g:'S',u:5},{n:'포심',g:'S',u:5}];p.pitchInjury={n:'포심',d:100,m:100};p.pitchTrain={kind:'bogus',target:'ff',club:w.me,days:999};
 const q=reload(w).players[p.id],a=P.pitchRows(q);assert.equal(a.length,1);assert.equal(a[0].n,'포심');assert.equal(a[0].g,'B');assert.equal(a[0].v,null);assert.equal(a[0].u,100);assert.ok(!a[0].off);assert.equal(q.pitchInjury,undefined);assert.equal(q.pitchTrain,undefined);
});
test('velocity training and aging offset active pitch speeds without rewriting historical rows',()=>{
 const w=season('pitch-velo'),p=reset(A.list(w,w.me).find(x=>x.isP&&x.lv===2));p.pitchBaseVelo=p.velo;
 const raw=JSON.stringify(P.pitchRows(p));const before=P.activePitches(p).map(x=>x.v);p.velo+=3;
 assert.deepEqual(P.activePitches(p).map(x=>x.v),before.map(v=>v+3));assert.equal(JSON.stringify(P.pitchRows(p)),raw);
 let q=reload(w).players[p.id];assert.equal(q.pitchBaseVelo,p.pitchBaseVelo);assert.deepEqual(P.activePitches(q).map(x=>x.v),before.map(v=>v+3));
});

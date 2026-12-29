'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const load=require('./sim/manager-load.cjs'),{api:A,save,data}=load();
const original=require('../career/data/kbo-draft-2027.json').players;
const clone=x=>JSON.parse(JSON.stringify(x));
test('exact 110 official picks in 2027 manager rosters: school, round, original club and safe unique identity',()=>{
 const w=A.create('c02','rookies'); const official=Object.values(w.players).filter(p=>p.draftYear===2027);
 assert.equal(official.length,110);assert.equal(new Set(official.map(p=>p.id)).size,110);
 for(const row of original){const p=w.players['draft27_'+row.pick],c=data.clubs.find(c=>c.short===row.team);
  assert.equal(p.name,row.name);assert.equal(p.club,c.id);assert.equal(p.draftClub,c.id);assert.equal(p.draftRound,row.round);assert.equal(p.draftPick,row.pick);assert.equal(p.draftSchool,row.school);
  assert.equal(p.isP,row.position==='P');assert.equal(p.service,0);assert.equal(p.generatedReserve,undefined);
 }
 for(const c of data.clubs)assert.ok(A.list(w,c.id).length<=68,c.short);
 assert.equal(w.players.draft27_1.pot,95);assert.equal(w.players.draft27_1.hand,'L');assert.equal(w.players.draft27_2.pot,91);
 const veteran=w.players.draft27_15;assert.equal(veteran.name,'최지만');assert.equal(veteran.age,35);assert.equal(veteran.returningPro,true);
 assert.ok(Object.values(w.players).filter(p=>p.name==='정현우').length>=2,'homonymous players preserved');
 const r=save.load(JSON.stringify(w),A);assert.ok(r.ok,r.error);assert.equal(A.use(r.value).players.draft27_2.draftPick,2);assert.equal(r.value.players.draft27_15.returningPro,true);
 assert.equal(Object.values(r.value.players).filter(p=>p.draftYear===2027).length,110);
});
test('opening 2027 retains every official pick, all rosters legal, 2026 and legacy saves untouched',()=>{
 for(const seed of ['opening-a','opening-b','opening-c']){
  const w=A.create('c02',seed);
  for(let i=0;i<6;i++)A.coachMarket(w);assert.equal(A.openSeason(w),'');
  assert.equal(Object.values(w.players).filter(p=>p.draftYear===2027&&p.club===p.draftClub).length,110);
  for(const c of A.ids){assert.ok(A.list(w,c).length<=68);assert.equal(A.list(w,c).filter(p=>p.lv===1).length,29);}
 }
 const w=A.create('c02','old');const old=clone(w);for(const p of Object.values(old.players))if(p.draftYear===2027)delete old.players[p.id];const n=Object.keys(old.players).length;
 const r=save.load(JSON.stringify(old),A);assert.ok(r.ok,r.error);A.use(r.value);assert.equal(Object.keys(r.value.players).length,n);
 const {api:B}=load(t=>t.startYear=2026);assert.ok(!Object.values(B.create('c02','prior').players).some(p=>p.draftYear===2027));
});

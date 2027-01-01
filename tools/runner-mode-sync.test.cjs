'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path'),root=path.join(__dirname,'..');
require('../assets/stat-profile.js');require('../assets/stat-profile-registry.js');require('../career/core/stat-profile.js');
const api=globalThis.SignatureStatProfile, db=require('../data/player-db.json').players;
const kbo=db.find(p=>p.name==="'26 조수행"&&p.team==='두산'), npb=db.find(p=>p.name==="'26 슈토 우쿄"&&p.team==='후쿠오카 소프트뱅크 호크스');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const extract=(src,a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+a.length));
test('Major mode compact lineup and actual card use the same source speed floor; edits still override',()=>{
 const src=extract(read('index.html'),'function spdRaw(b)','\n\nfunction spd(b)');
 const get=vm.runInNewContext(src+'\nspdRaw',{
   G:null,n9Running:api.runningOf,SPD_OVR:{},PlayerDB:{matches:b=>!!b.dbId},
   spdLegacy:b=>Number.isFinite(b.speed)?Math.min(99,b.speed+10):60
 });
 const raw=api.runningOf(npb);assert.ok(raw&&Number.isFinite(raw.baseSpeed));
 const compact={name:npb.name,dbId:npb.dbId,statProfile:npb.statProfile};
 assert.equal(get(compact),get(npb));
 assert.equal(get({...npb,speed:35}),45);
});
test('Career catalog running evidence exact identity; generated/own/mismatched rows excluded, aging is relative',()=>{
 for(const p of [kbo,npb]){
   const row={name:p.name.slice(4),rankCardKey:p.dbId,isP:false,speed:p.speed??50};
   const model=api.careerRunningOf(row);assert.ok(model);
   assert.equal(model.floor,api.runningOf(p).floor);
   assert.equal(api.careerRunningOf({...row,name:'다른 선수'}),null);
   assert.equal(api.careerRunningOf({...row,me:true}),null);
   assert.equal(api.careerRunningOf({...row,id:'me'}),null);
   assert.equal(api.careerRunningOf({...row,special:true}),null);
   assert.equal(api.careerRunningOf({...row,careerLock:true}),null);
   assert.equal(api.careerRunningOf({...row,generatedReserve:true}),null);
   assert.equal(api.careerRunningOf({...row,rankCardKey:'career-season:gen'}),null);
   assert.equal(api.careerRunningOf({...row,isP:true}),null);
   const v=api.movementSpeed(row,row.speed,model);
   assert.equal(v,Math.max(row.speed,model.floor));
   if(Number.isFinite(model.baseSpeed)){
     const grown={...row,speed:row.speed+2},aged={...row,speed:row.speed-3};
     assert.equal(api.movementSpeed(grown,grown.speed,model),Math.min(99,v+2));
     assert.equal(api.movementSpeed(aged,aged.speed,model),v-3);
   }
 }
});
test('over-99 authored ratings are not decreased and historic card IDs require an exact source player id',()=>{
 const model={floor:98,baseSpeed:90},row={speed:110,runningModel:model};
 assert.equal(api.movementSpeed(row,110),110);
 assert.equal(api.movementSpeed(row,106),106);
 const era=db.find(p=>p.name==='Ronald Acuña'&&p.dbId.startsWith('mlb-era:'));
 assert.ok(era&&api.runningOf(era));
 assert.equal(api.careerRunningOf(era).floor,api.runningOf(era).floor);
 assert.equal(api.careerRunningOf({...era,playerId:'unknown'}),null);
 assert.equal(api.careerRunningOf({...era,special:true}),null);
});
test('career real sim batter and scout profiles agree for source-card NPCs; original own player untouched',()=>{
 const src=extract(read('career/engine/sim.js'),'function batterOf(p, me)','\n    function pitcherOf');
 const batter=vm.runInNewContext(src+'\nbatterOf',{globalThis,defSpeed:50,num:(v,d)=>Number.isFinite(v)?v:d});
 const profile=require('../career/ui/profile.js');
 for(const p of [kbo,npb]){
   const row={name:p.name.slice(4),rankCardKey:p.dbId,id:'npc',isP:false,speed:p.speed??50,power:p.power,contact:p.contact};
   const actual=batter(row,false), own=batter(row,true);
   assert.ok(actual.runningModel);
   assert.equal(actual.speed,api.movementSpeed(row,row.speed,actual.runningModel));
   assert.equal(actual.statProfile.stats.acceleration,api.lookup(p).stats.acceleration);
   assert.equal(own.speed,row.speed);assert.equal(own.runningModel,undefined);
   const shown=profile.analyze({player:row,teamComparable:false,ovr:()=>71}).stats;
   assert.equal(shown.find(x=>x.id==='speed').value,actual.speed);
   assert.equal(shown.find(x=>x.id==='acceleration').value,actual.statProfile.stats.acceleration);
 }
});
test('manager profile uses movement speed and does not mutate training or OVR, including fatigue and aging',()=>{
 const {api:M}=require('./sim/manager-load.cjs')(),world=M.create('c02','motion-ui-sync');
 const p=Object.values(world.players).find(q=>q.name==='조수행'), prof=require('../manager/ui/profile.js');
 const before=JSON.stringify(p), ovr=M.ovr(p);
 p.fat=0;
 const stat=prof.analyze({player:p,current:ovr,ovr:M.ovr,teamComparable:false}).stats.find(x=>x.id==='speed');
 assert.equal(stat.value,M.match.runnerSpeed(p));
 assert.equal(ovr,M.ovr(p));assert.equal(p.speed,JSON.parse(before).speed);
 p.speed+=2;assert.equal(M.match.runnerSpeed(p),Math.min(99,stat.value+2));
 const noFat=M.match.runnerSpeed(p);p.fat=85;assert.ok(M.match.runnerSpeed(p)<noFat);
});

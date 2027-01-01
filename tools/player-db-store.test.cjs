'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createStore,validatePatch,traitLimit}=require('./player-db-store.cjs');
const ROOT=path.resolve(__dirname,'..'),schema=JSON.parse(fs.readFileSync(path.join(ROOT,'data/player-db-schema.json')));
function fixture(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-store-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.mkdirSync(path.join(root,'data'));fs.copyFileSync(path.join(ROOT,'data/player-db-schema.json'),path.join(root,'data/player-db-schema.json'));const p={dbId:'stable',playerId:'original',name:'test',team:'club',isP:true,hand:'R',stuff:75,control:70,stamina:80,velo:150,role:'SP',dbTraits:[],unknown:{keep:[1,2]},arsenal:[{n:'포심',v:150,u:100,future:'retain'}]};fs.writeFileSync(path.join(root,'data/player-db.json'),JSON.stringify({schemaVersion:1,revision:0,players:[p],future:{unchanged:true}}));return{root,store:createStore(root),p}}
test('atomic save preserves identities and unknown fields, survives reopening, and restores a durable backup',t=>{
 const {root,store,p}=fixture(t),before=store.read();
 const r=store.patch(p.dbId,{stuff:81,arsenal:[{n:'포심',v:151,u:100}]},before.version);
 const reopened=createStore(root).read();assert.equal(reopened.catalog.players[0].stuff,81);assert.equal(reopened.catalog.players[0].playerId,'original');assert.deepEqual(reopened.catalog.players[0].unknown,p.unknown);assert.equal(reopened.catalog.players[0].arsenal[0].future,'retain');assert.deepEqual(reopened.catalog.future,{unchanged:true});
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(store.backups,r.backup))),before.catalog);
 const restored=store.restore(r.backup,reopened.version);assert.deepEqual(restored.catalog.players[0],p);assert.equal(store.listBackups().length,2);
});
test('stale saves, invalid IDs, malformed values and locked stores leave disk unchanged',t=>{
 const {store,p,root}=fixture(t),before=store.read();
 for(const patch of [{stuff:NaN},{stuff:101},{stuff:'80'},{dbId:'changed'},{playerId:'changed'},{arsenal:[]},{arsenal:[{n:'bad',v:140}]},{arsenal:[{n:'포심',v:176}]},{hand:'S'},{dbTraits:['거포']}])assert.throws(()=>store.patch(p.dbId,patch,before.version));
 assert.throws(()=>store.patch('missing',{stuff:80},before.version));assert.throws(()=>store.patch(p.dbId,{stuff:80},'stale'));
 fs.writeFileSync(path.join(root,'.player-db/write.lock'),'');assert.throws(()=>store.patch(p.dbId,{stuff:80},before.version));fs.unlinkSync(path.join(root,'.player-db/write.lock'));
 assert.equal(store.read().version,before.version);assert.equal(store.listBackups().length,0);
});
test('trait validation honors role, repertoire, categories and precise removals',()=>{
 const p={isP:true,role:'SP',dbTraits:['파이어볼러'],arsenal:[{n:'포심',v:150}]};
 assert.deepEqual(validatePatch(p,{dbTraits:[]},schema).dbTraits,[]);assert.equal(validatePatch(p,{dbTraits:[]},schema).dbTraitsExact,true);
 assert.throws(()=>validatePatch(p,{dbTraits:['12-6']},schema));assert.throws(()=>validatePatch(p,{dbTraits:['파이널보스']},schema));
 assert.equal(validatePatch(p,{dbTraits:['닥터K']},schema).dbTraits[0],'닥터K');
});
test('retired trait names stay loadable, save under the new name and cannot be added',()=>{
 for(const n of ['수비왕','대주자','지명수비','대타 신화'])assert.ok(!schema.traits.some(t=>t.name===n),n);
 for(const n of ['땅볼 유도','슬로 스타터','연투 체질','플래툰','선구안','추격자','슈퍼 서브'])assert.ok(schema.traits.some(t=>t.name===n),n);
 const p={isP:true,role:'SP',dbTraits:['수비왕'],arsenal:[{n:'포심',v:150}]};
 assert.deepEqual(validatePatch(p,{dbTraits:['땅볼 유도']},schema).dbTraits,['땅볼 유도']);
 assert.equal(validatePatch(p,{stuff:80},schema).stuff,80);
 assert.throws(()=>validatePatch({...p,dbTraits:[]},{dbTraits:['수비왕']},schema));
 assert.throws(()=>validatePatch(p,{dbTraits:['연투 체질']},schema));
});
test('trait limits follow the league and synergy tags use no slot',()=>{
 const names=schema.traits.filter(t=>t.category==='normal'&&t.role!=='P'&&!t.restriction&&!t.requires).map(t=>t.name),tags=schema.traits.filter(t=>t.category==='synergy'&&t.role!=='P'&&!t.restriction&&!t.requires).map(t=>t.name);
 for(const [group,team,leagueTier,limit] of [['2026 KBO','LG',1,3],['NPB','한신',2,4],['MLB','다저스',3,5],['WBC','09 WBC 일본',undefined,4],['WBC','09 WBC 한국',undefined,3],['','x','3',3]]){
  const p={isP:false,pos:'DH',team,leagueTier,dbTraits:[]};assert.equal(traitLimit(p,group),limit,team);
  assert.equal(validatePatch(p,{dbTraits:names.slice(0,limit)},schema,group).dbTraits.length,limit);
  assert.throws(()=>validatePatch(p,{dbTraits:names.slice(0,limit+1)},schema,group));
  if(tags.length>1)assert.equal(validatePatch(p,{dbTraits:[...names.slice(0,limit),...tags.slice(0,2)]},schema,group).dbTraits.length,limit+2);
 }
});
test('additive profile edits keep OVR inputs and unrelated traits, ignore spoofed provenance',t=>{
 const {store,p}=fixture(t),before=store.read();
 const result=store.patch(p.dbId,{statProfile:{v:1,stats:{mental:90},source:{mental:'measured'},seasonRef:['fake',2026,'fake']}},before.version);
 const updated=result.catalog.players[0];
 assert.deepEqual(updated.statProfile,{v:1,stats:{fieldReaction:70,tempo:70,pickoff:70,mental:90},source:{fieldReaction:'neutral',tempo:'neutral',pickoff:'neutral',mental:'manual'}});
 for(const k of Object.keys(p))assert.deepEqual(updated[k],p[k],k);
 assert.throws(()=>store.patch(p.dbId,{statProfile:{v:1,stats:{throwPower:85}}},result.version));
 assert.throws(()=>store.patch(p.dbId,{statProfile:{v:1,stats:{tempo:100}}},result.version));
 assert.throws(()=>store.patch(p.dbId,{statProfile:{v:1,stats:{tempo:19}}},result.version));
 assert.throws(()=>store.patch(p.dbId,{statProfile:{v:2,stats:{tempo:85}}},result.version));
 assert.equal(store.read().version,result.version);
 const restored=store.restore(result.backup,result.version);assert.deepEqual(restored.catalog.players[0],p);
});
test('partial profile edit preserves verified card reference and other model sources',()=>{
 const old={isP:false,dbTraits:['대도'],contact:81,power:63,statProfile:{v:1,stats:{acceleration:83,fieldReaction:71,catching:70,throwPower:74,fieldRange:78},source:{acceleration:'kbo-season-proxy',fieldReaction:'position-prior',catching:'neutral',throwPower:'position-prior',fieldRange:'position-prior'},seasonRef:['k123-b',2025,'LG']}};
 const q=validatePatch(old,{statProfile:{v:1,stats:{fieldRange:91},seasonRef:['spoof',2026,'KT']}},schema);
 assert.deepEqual(q.statProfile.seasonRef,old.statProfile.seasonRef);
 assert.equal(q.statProfile.stats.acceleration,83);assert.equal(q.statProfile.source.acceleration,'kbo-season-proxy');assert.equal(q.statProfile.source.fieldRange,'manual');
 assert.deepEqual(q.dbTraits,old.dbTraits);assert.equal(q.contact,81);
});

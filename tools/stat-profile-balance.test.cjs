const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const path=require('node:path'),root=path.join(__dirname,'..');
const db=JSON.parse(fs.readFileSync(path.join(root,'data/player-db.json'),'utf8'));
const apiScope={};vm.createContext(apiScope);
for(const f of ['assets/stat-profile.js','assets/stat-profile-registry.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),apiScope);
const A=apiScope.SignatureStatProfile;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length,sd=a=>Math.sqrt(mean(a.map(x=>(x-mean(a))**2)));
test('Every new stat has meaningful dispersion; every card retains a complete profile',()=>{
 for(const isP of [false,true]){
  const rows=db.players.filter(p=>p.isP===isP),keys=isP?A.keysP:A.keysB;
  assert.ok(rows.length>4000);
  for(const k of keys){const a=rows.map(p=>p.statProfile.stats[k]);assert.ok(a.every(v=>Number.isInteger(v)&&v>=20&&v<=99));assert.ok(sd(a)>6,k);assert.ok(mean(a)>63&&mean(a)<82,k)}
  assert.equal(rows.filter(p=>keys.every(k=>p.statProfile.stats[k]===70)).length,0);
 }
});
test('Registry equals every stored new rating and selected traits have higher matching skills',()=>{
 for(const p of db.players){const q=A.lookup(p);assert.ok(q,p.dbId);for(const k of Object.keys(p.statProfile.stats))assert.equal(q.stats[k],p.statProfile.stats[k],p.dbId+' '+k)}
 for(const [tr,k,isP] of [['대주자','acceleration',false],['대도','acceleration',false],['내야 사령관','fieldReaction',false],['철통 보안','throwPower',false],['센터라인 지배자','fieldRange',false],['변칙 템포','tempo',true],['파이널보스','mental',true]]){
  const rows=db.players.filter(p=>p.isP===isP),trait=rows.filter(p=>p.dbTraits?.includes(tr));assert.ok(trait.length>10);assert.ok(mean(trait.map(p=>p.statProfile.stats[k]))>mean(rows.map(p=>p.statProfile.stats[k]))+7,tr);
 }
});
test('Banner-only specialist cards get their authored speed instead of a normal-card fallback',()=>{
 const cards=[["'11 강명구",95,'PR'],["'10 이대형",99,'CF'],["'93 전준호",100,'LF'],["'94 이종범",101,'SS']];
 for(const [name,speed,pos] of cards){const card={name,speed,pos,contact:70,power:50,traits:['대도'],type:'H',ovr:speed,img:'card.jpg'},row={name,special:true,cardDef:card,pos};assert.equal(A.lookup(row),null);assert.equal(A.value(row,'acceleration'),Math.min(99,speed));const live={name,special:true,spdKey:name,speed0:speed,pos,cardTraits:card.traits,statProfile:{v:1,stats:{acceleration:70}}};assert.equal(A.value(live,'acceleration'),Math.min(99,speed))}
});
test('Existing managerial save rebases only untouched model stats once and preserves trained and manual values',()=>{
 const M=require(path.join(root,'manager/core/players.js')).statProfile;
 const stats={fieldReaction:80,tempo:88,pickoff:87,mental:91};const original={isP:true,statProfile:{v:1,stats,source:Object.fromEntries(Object.keys(stats).map(k=>[k,'existing-rating']))}};
 const old={isP:true,statProfile:{v:1,stats:{fieldReaction:70,tempo:72,pickoff:75,mental:77},source:{fieldReaction:'neutral',tempo:'position-prior',pickoff:'trained',mental:'manual'}}};
 M.ensure(old,original);assert.deepEqual(old.statProfile.stats,{fieldReaction:80,tempo:88,pickoff:75,mental:77});assert.equal(old.statProfile.modelRevision,2);
 const restored={isP:true};M.save(old.statProfile,restored);assert.equal(restored.statProfile.modelRevision,2);
 M.ensure(restored,{...original,statProfile:{...original.statProfile,stats:{...stats,tempo:90}}});assert.equal(restored.statProfile.stats.tempo,88);
});
test('Running model distinguishes same-season all-star duplicates from special cards and edited speed',()=>{
 const records=db.players.filter(p=>!p.isP).map(p=>[p,A.runningOf(p)]);
 assert.ok(records.filter(([,r])=>r).length>5000);
 const all=records.find(([p])=>p.team==='MLB All Star'&&p.name==='엘리 데라크루즈');
 assert.equal(all[1].floor,98);assert.ok(all[1].attempt>1);
 const regular=records.find(([p])=>p.name==="'26 로날드 아쿠냐 주니어");
 assert.equal(regular[1].floor,90);
 assert.equal(A.runningOf({...regular[0],speed:55}),null);
 assert.equal(A.runningOf({...regular[0],special:true}),null);
 const peak=records.find(([p])=>p.name==='Ronald Acuña');
 assert.equal(peak[1].floor,97);assert.ok(peak[1].bonus>regular[1].bonus);
});

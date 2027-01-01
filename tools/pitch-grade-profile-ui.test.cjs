'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const PG=require('../assets/pitch-grade.js'),Manager=require('../manager/ui/profile.js'),Career=require('../career/ui/profile.js');
const {validatePatch}=require('./player-db-store.cjs'),schema=require('../data/player-db-schema.json');
function mockDoc(){function Elem(tag){this.tagName=tag;this.childNodes=[];this.style={};this.attrs={};this.textContent='';this.ownerDocument=doc;}Elem.prototype.appendChild=function(x){this.childNodes.push(x);return x;};Elem.prototype.setAttribute=function(k,v){this.attrs[k]=String(v);};const doc={createElement:k=>new Elem(k),createElementNS:(_,k)=>new Elem(k)};return doc;}
function flatten(n){return [n,...n.childNodes.flatMap(flatten)];}
const pitch=(name,role='SP')=>({id:name,name,role,isP:true,age:26,stuff:92,control:90,velo:149,stamina:88,ovr:89,pot:94,pitchRepertoire:[{n:'포심',v:149,u:36,g:'A',source:'measured'},{n:'슬라이더',v:138,u:24,g:'B',source:'db-measured-normalized'},{n:'커브',v:125,u:17,g:'C',source:'db-other-season-proxy'},{n:'커터',v:145,u:11,g:'A',source:'existing-db-record'},{n:'스플리터',v:137,u:8,g:'S',source:'game-trained'},{n:'투심',v:147,u:4,g:'B',source:'game-estimate',off:true}],pitchInjury:{n:'투심',d:14,m:21},dbTraits:['안장군'],traits:['12-6'],pitchTrain:{kind:'pitch-up',target:'sl',days:7,goal:30}});
for(const P of [Manager,Career]){
 test((P===Manager?'manager':'career')+' six pitch grades and explicit source labels are read-only',()=>{
  const p=pitch('검증투수'),before=JSON.stringify(p),d=P.pitchData(p,null,1.5);
  assert.equal(d.rows.length,6);assert.equal(d.kind,'planned');assert.equal(d.rows.filter(r=>!r.off).reduce((s,x)=>Math.round((s+x.share)*10)/10,0),100);
  const ff=d.rows.find(r=>r.name==='포심');assert.equal(ff.grade,'S');assert.ok(ff.locked);assert.equal(d.rows.find(r=>r.name==='커브').grade,'B');
  const off=d.rows.find(r=>r.name==='투심');assert.equal(off.share,null);assert.ok(off.off);
  const doc=mockDoc(),card=P.render(doc.createElement('root'),{doc,player:p,team:[],current:p.ovr,potential:p.pot,ovr:x=>x.ovr});const elems=flatten(card),text=elems.map(x=>x.textContent).join(' ');
  assert.equal(elems.filter(x=>x.attrs['data-pitch-grade']).length,6);assert.match(text,/실측 기반/);assert.match(text,/타시즌 추정/);assert.match(text,/기존 DB \/ 미검증/);assert.match(text,/구종 강화 훈련: 슬라이더 \(7 \/ 30일\)/);assert.match(text,/투심 부상 \/ 14일 사용 불가/);assert.match(text,/구종별 게임 평가/);assert.equal(JSON.stringify(p),before);
 });
 test((P===Manager?'manager':'career')+' recorded usage and historical pitch injury remain distinct',()=>{
  const p=pitch('검증투수2'),d=P.pitchData(p,[{id:'ff',n:30,velo:149.2},{id:'sl',n:10,velo:137.3},{id:'ft',n:10,velo:147}],2);
  assert.equal(d.kind,'recorded');assert.equal(d.rows.find(x=>x.id==='ff').share,60);assert.equal(d.rows.find(x=>x.id==='ft').share,20);assert.equal(d.rows.find(x=>x.id==='ft').off,true);assert.equal(d.rows.find(x=>x.id==='cu').share,0);
 });
 test((P===Manager?'manager':'career')+' scouting restriction emits no repertoire or numeric pitch details',()=>{
  const p=pitch('가려진투수'),doc=mockDoc(),card=P.render(doc.createElement('root'),{doc,player:p,team:[],current:89,potential:94,ovr:x=>x.ovr,pitchVisibility:false});const elems=flatten(card),text=elems.map(x=>x.textContent).join(' ');assert.match(text,/구종 정보가 숨겨져/);assert.doesNotMatch(text,/슬라이더|스플리터|타시즌 추정|투심 부상/);assert.equal(elems.filter(x=>x.attrs['data-pitch-grade']).length,0);assert.equal(elems.filter(x=>x.tagName==='svg').length,0);
 });
}
test('authenticated editor accepts six pitch rows with original measured decimals or null velocities, rejects seven and unverified new decimal',()=>{
 assert.equal(schema.maxPitches,6);
 const original={id:'x',isP:true,role:'SP',dbTraits:[],arsenal:[{n:'포심',v:150.6,u:60},{n:'커브',v:null,u:40}]};
 const rows=[...original.arsenal,{n:'슬라이더',v:135,u:10},{n:'스위퍼',v:133,u:10},{n:'투심',v:148,u:10},{n:'체인지업',v:130,u:10}];
 const x=validatePatch(original,{arsenal:rows},schema);assert.equal(x.arsenal.length,6);assert.equal(x.arsenal[0].v,150.6);assert.equal(x.arsenal[1].v,null);assert.equal(x.pitchRepertoireEdited,true);assert.throws(()=>validatePatch(original,{pitchRepertoireEdited:true},schema));const spoof=validatePatch(original,{arsenal:rows.map(x=>({...x,g:'S',source:'measured'}))},schema);assert.ok(spoof.arsenal.every(x=>!x.g&&!x.source));
 assert.throws(()=>validatePatch(original,{arsenal:[...rows,{n:'포크',v:140,u:10}]},schema));
 assert.throws(()=>validatePatch(original,{arsenal:rows.map((x,i)=>i===2?{...x,v:135.6}:x)},schema));
 assert.throws(()=>validatePatch(original,{arsenal:rows.map((x,i)=>i===2?{...x,v:null}:x)},schema));
 const js=fs.readFileSync(require.resolve('../assets/player-db-runtime.js'),'utf8');assert.match(js,/pdb-grade-summary/);assert.match(js,/n9RefreshPitchGrade\(p,o,\{custom:p.pitchRepertoireEdited===true\}\)/);assert.match(js,/schema.maxPitches\|\|6/);
});
test('restoring a catalog pitcher to its original historical repertoire clears the explicit override without rounding',()=>{
 const original={id:'x',isP:true,role:'SP',dbTraits:[],arsenal:[{n:'포심',v:150.6,u:60},{n:'커브',v:null,u:40}]};
 const changed=validatePatch(original,{arsenal:[{n:'포심',v:152,u:65},{n:'커브',v:121,u:35}]},schema);
 assert.equal(changed.pitchRepertoireEdited,true);
 const restored=validatePatch(changed,{arsenal:original.arsenal},schema);
 assert.deepEqual(restored,original);
});

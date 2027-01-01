'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),A=require('../assets/pitch-grade.js');
const db=require('../data/player-db.json'),database=require('../data/pitch-grade-profiles.json'),evidence=require('../docs/pitch-grade-evidence.json');
test('six shards cover every exact pitcher card, no hitter or unknown IDs',()=>{
 const p=db.players.filter(x=>x.isP), ids=Object.keys(database.players);
 assert.equal(p.length,4563);
 assert.equal(ids.length,p.length);assert.equal(new Set(ids).size,p.length);
 const known=new Set(ids);for(const row of p)assert.ok(known.has(row.dbId));
 assert.equal(evidence.report.cards,p.length);
});
test('each pitch mix is <=6 unique playable pitches, normalized to 100; actual missing values stay null',()=>{
 const p=db.players.filter(x=>x.isP);
 for(const row of p){const list=database.players[row.dbId];assert.ok(list.length<=6);assert.equal(new Set(list.map(x=>x.n)).size,list.length);if(!list.length)continue;
 assert.ok(Math.abs(list.reduce((s,x)=>s+x.u,0)-100)<.001,row.dbId);
 const resolved=A.repertoire(row);assert.ok(Math.abs(resolved.reduce((s,x)=>s+x.u,0)-100)<.001,row.dbId);
 for(const x of list){assert.ok(A.id(x.n),x.n);assert.ok(A.grades.includes(x.g));assert.ok(typeof x.source==='string');assert.ok(x.v===null||x.v>=55&&x.v<=180);}
 }
});
test('grade exact color/stat bonuses, owned trait locks S and selected trait lifts only one grade',()=>{
 for(const [g,c,s] of [['S',7,9],['A',3,4],['B',0,0],['C',-2,-3]]){const p={pitchRepertoire:[{n:'포심',u:100,g}]};const q=A.effective(p,'포심');assert.equal(q.grade,g);assert.equal(q.control,c);assert.equal(q.stuff,s);}
 const p={pitchRepertoire:[{n:'슬라이더',u:60,g:'C'},{n:'포심',u:40,g:'B'}]};
 assert.equal(A.effective(p,'슬라이더',{owned:['무등산폭격기']}).grade,'S');
 assert.equal(A.effective(p,'슬라이더',{selected:['슬러브?','무등산폭격기']}).grade,'B');
 assert.equal(A.effective(p,'포심',{owned:['무등산폭격기']}).grade,'B');
 assert.equal(A.effective(p,'MS투심').grade,'S');
});
test('identity does not merge same-name custom player and saves sanitize invalid input',()=>{
 const p=db.players.find(x=>x.isP&&database.players[x.dbId].length>=3);
 const custom={...p,pitchRepertoire:[{n:'커브',g:'C',u:100,v:112,source:'game-trained'}]};
 assert.equal(A.repertoire(custom).length,1);assert.equal(A.repertoire(custom)[0].g,'C');
 const changed={name:p.name,ars:['ff','sl'],stuff:80,control:80};assert.equal(A.repertoire(changed).length,2);
 assert.deepEqual(A.safeSaved([{n:'__proto__',g:'S',v:100,u:100},{n:'포심',g:'X',v:10000,u:10000}]),[{n:'포심',v:null,u:null,g:'B',source:'game-trained'}]);
});
test('game-generated users get distinct deterministic pitch mixes; exact normalized weights',()=>{
 const keys=Array.from({length:60},(_,i)=>'generated-'+i);
 const l=keys.map(id=>A.repertoire({id,ars:['ff','sl','ch','cu'],role:'SP',stuff:80,control:80}).map(p=>p.u));
 assert.equal(new Set(l.map(JSON.stringify)).size,60);
 assert.ok(l.every(x=>Math.abs(x.reduce((a,b)=>a+b,0)-100)<.00001));
});

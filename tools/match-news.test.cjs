const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');
const N=require('../career/core/match-news.js');
test('independent game news follows confirmed scores and fan perspective, stable IDs and no state mutation',()=>{
 const rows=[
 {id:'a',homeId:'A',awayId:'B',home:'두산',away:'LG',hs:5,as:4},
 {id:'b',homeId:'A',awayId:'B',home:'두산',away:'LG',hs:0,as:6},
 {id:'c',homeId:'A',awayId:'B',home:'두산',away:'LG',hs:3,as:3},
 {id:'d',homeId:'A',awayId:'B',home:'두산',away:'LG',hs:1,as:1,winner:'A'},
 {id:'e',homeId:'A',awayId:'B',home:'두산',away:'LG',hs:0,as:null},
 {id:'a',homeId:'A',awayId:'B',home:'두산',away:'LG',hs:5,as:4}];
 const snap=JSON.stringify(rows);
 for(const sport of ['nine','five','eleven']){
  const x=N.build(rows,sport,42,'두산');assert.equal(x.length,4);assert.deepEqual(x,N.build(rows,sport,42,'두산'));assert.equal(JSON.stringify(rows),snap);
  const by=id=>x.find(r=>r.id===id);assert.equal(by('a').verdict,'win');assert.equal(by('b').verdict,'loss');assert.equal(by('c').verdict,'draw');assert.equal(by('d').verdict,'win');
  assert.equal(by('b').score,'두산 0-6 LG');assert(!by('b').comments.some(c=>/와 이겼네|기분 좋다/.test(c.text)));assert(by('c').lead.includes('승패를 가리지'));
  assert(x.every(r=>r.comments.every(c=>!c.sticker||c.text==='')));
 }
 assert.equal(N.story({id:'t',home:'A',away:'B',hs:1,as:1},'eleven',1,'A').verdict,'draw');
 assert.equal(fs.readFileSync('career/core/match-news.js','utf8'),fs.readFileSync('signature-sports/core/manager/match-news.js','utf8'));
});
test('300 result stories exercise close, large, draw and shutout, only completed data admitted',()=>{
 const seeds=Array.from({length:300},(_,i)=>({id:'m'+i,home:'홈',away:'원정',homeId:1,awayId:2,hs:i%8,as:(i*3+1)%8}));
 for(const sport of ['nine','five','eleven']){
  const r=seeds.flatMap(x=>N.build([x],sport,x.id,'홈'));
  assert.equal(r.length,300);assert.equal(new Set(r.map(x=>x.id)).size,300);assert(new Set(r.map(x=>x.talkTitle)).size>=12);
  assert(r.every(x=>x.comments.every(c=>c.virtual===true&&(!c.sticker||c.text===''))));
 }
});

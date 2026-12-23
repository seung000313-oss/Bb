'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../career/core/timeline.js');
const slots = ['C','1B','2B','3B','SS','LF','CF','RF','DH'];
const clubs=Array.from({length:10},(_,i)=>({id:'c'+String(i+1).padStart(2,'0'),name:'Club '+i,short:'T'+i,color:'#345678'}));
const [a,b]=clubs;
const base={schema:'sig-alias-league',season:2026,clubs,players:clubs.flatMap((c,i)=>{
  const bats=Array.from({length:19},(_,j)=>({id:'b-'+i+'-'+j,club:c.id,isP:false,name:i+'타자'+j,pos:slots[j%slots.length],contact:47+(i+j)%35,power:39+(i+j)%38,birthYear:1990+j,order:j}));
  const arms=Array.from({length:17},(_,j)=>({id:'p-'+i+'-'+j,club:c.id,isP:true,name:i+'투수'+j,role:j<7?'SP':'RP',stuff:42+(i+j)%40,control:45+(i+j)%35,velo:144,age:23+j,order:20+j,arsenal:[{n:'포심',v:144,u:100}]}));
  return bats.concat(arms);
})};
const rook=Array.from({length:111},(_,i)=>({name:'등록'+i,team:'T'+i%10,position:i<110?['SP','RP','C','IF','OF','P'][i%6]:'1B',round:i<110?Math.floor(i/10)+1:2,pick:i+1,...(i===110?{age:35,returningPro:true}:{})}));
const cfg={fixedMoves:[{id:'b-0-1',name:'0타자1',from:a.id,team:b.short},{id:'p-old',name:'귀환선수',from:b.id,team:a.short,fallback:{id:'p-old',name:'귀환선수',isP:true,role:'RP',age:42,control:79,stuff:75}}],fixedAdds:[{name:'추가선수',team:b.short,position:'P'}],reservedNames:['가상중복']};
const id=(r,i)=>r.players.find(p=>p.id===i);
function verify(roster){
  const all=roster.players.concat(roster.prospects);
  assert.equal(new Set(all.map(p=>p.id)).size,all.length,'no duplicate IDs across active/development');
  assert.equal(new Set(all.map(p=>p.personId)).size,all.length,'no duplicate identities across active/development');
  for(const club of clubs){
    const own=roster.players.filter(x=>x.club===club.id);
    const hitters=own.filter(x=>!x.isP);
    assert.ok(hitters.length >= 15 && hitters.length <= 18);
    assert.ok(own.filter(x=>x.role==='SP').length>=5);
    assert.ok(own.filter(x=>x.role==='RP').length>=7);
    assert.ok(hitters.filter(x=>x.pos==='C').length>=2);
    assert.ok(slots.slice(0,8).every(pos=>hitters.slice(0,9).some(h=>h.pos===pos)));
    assert.deepEqual(own.map(p=>p.order),Array.from({length:own.length},(_,i)=>i));
    for(const p of own)assert.ok(p.games>0&&p.games<=144);
  }
  for(const p of all)assert.equal(p.displayName,`'${String(roster.season).slice(-2)} ${p.name}`);
}
test('2027 applies protected transactions, fallback identity, full draft registration and special veteran without mutating 2026',()=>{
  const snapshot=JSON.stringify(base);
  const r=C.future(base,2027,65,rook,cfg);
  verify(r);
  assert.equal(JSON.stringify(base),snapshot);
  assert.equal(id(r,'b-0-1').club,b.id);
  assert.equal(id(r,'p-old').club,a.id);
  assert.equal(id(r,'p-old').age,43);
  assert.equal(id(r,'fixed27-1').club,b.id);
  assert.equal(r.timeline.moves.filter(m=>m.fixed).length,3);
  assert.equal(r.timeline.officialDraft.length,111);
  assert.equal(r.prospects.filter(p=>p.source==='draft2027').length,110);
  assert.equal(r.players.filter(p=>p.source==='draft2027').length,1);
  assert.equal(id(r,'draft27-111').age,35);
  assert.equal(id(r,'draft27-111').firstTeamYear,2027);
  assert.equal(id(r,'draft27-111').returningPro,true);
});
test('retention, promotion and replacement keep calendars playable and deterministic through 2051',()=>{
  const r1=C.future(base,2051,'career-1',rook,cfg), r2=C.future(base,2051,'career-2',rook,cfg);
  verify(r1);verify(r2);
  assert.deepEqual(r1,C.future(base,2051,'career-1',rook,cfg));
  assert.notDeepEqual(r1.players,r2.players);
  for(const r of [r1,r2]){
    assert.ok(r.timeline.retirements.some(x=>x.reason==='retired'));
    assert.ok(r.timeline.moves.some(x=>!x.fixed&&x.year>=2028));
    const years=new Set(r.timeline.promotions.filter(x=>x.id.startsWith('draft27-')).map(x=>x.year));
    assert.ok(years.size>=3,[...years].join(','));
    assert.ok(r.players.some(x=>x.source==='fictionalDraft'));
    assert.equal(r.timeline.officialDraft.length,111);
    assert.ok(Object.values(r.timeline.clubStyles).every(x=>['youth','winNow','balanced'].includes(x)));
  }
});
test('only 2026 baseline and 2027–2051 projected seasons are handled by the future engine',()=>{
  assert.strictEqual(C.future(base,2026,1,rook,cfg),base);
  for(const y of [2025,2026.1,2052,NaN,'2027'])assert.throws(()=>C.future(base,y,1,rook,cfg),RangeError);
  assert.throws(()=>C.future(base,2027,1,[rook[0],rook[0]],cfg),/invalid official draft row/);
  assert.throws(()=>C.future(base,2027,1,rook,{fixedMoves:[{name:'확인안됨',team:a.id}]}),/missing fixed transfer/);
  assert.throws(()=>C.future(base,2027,1,rook,{fixedMoves:[{name:'잘못된선수',team:a.id,fallback:base.players[0]}]}),/fallback identity mismatch/);
});

test('홈구장 이전: 시작 시즌부터 적용하고 2026 명단과 다른 구단은 그대로',()=>{
  const moves={c01:[[2027,'baker'],[2032,'station']],c02:[[2027,'polo'],[2032,'station']],c07:[[2028,'dome']]};
  const parks={baker:{wall:1},polo:{wall:2},station:{wall:3},dome:{wall:4}};
  const start={...base,clubs:clubs.map(c=>({...c,parkId:'old-'+c.id}))};
  const homes=y=>{const r=C.moveHomes(C.future(start,y,5,rook,cfg),moves,parks);return ['c01','c02','c07','c03'].map(k=>r.clubs.find(c=>c.id===k).parkId).join()};
  assert.equal(homes(2026),'old-c01,old-c02,old-c07,old-c03');
  assert.equal(homes(2027),'baker,polo,old-c07,old-c03');
  assert.equal(homes(2028),'baker,polo,dome,old-c03');
  assert.equal(homes(2031),'baker,polo,dome,old-c03');
  assert.equal(homes(2032),'station,station,dome,old-c03');
  assert.equal(homes(2051),'station,station,dome,old-c03');
  assert.ok(start.clubs.every(c=>c.parkId==='old-'+c.id),'원본 명단은 바꾸지 않는다');
});

test('2027 특급 신인(하현승·김지우): 첫해 1군, 해마다 성장, 표시가 없는 신인은 그대로',()=>{
  const real=require('../career/data/kbo-draft-2027.json').players.filter(p=>p.star);
  assert.deepEqual(real.map(p=>p.name+p.team),['하현승키움','김지우두산']);
  const q=p=>p.isP?(p.control+p.stuff)/2:(p.contact+p.power)/2;
  const rows=rook.slice();real.forEach((s,i)=>{rows[i]={...rows[i],star:s.star,position:s.position};});
  for(const seed of ['s1','s2','s3']){
    const at=y=>{const r=C.future(base,y,seed,rows,cfg);return real.map((s,i)=>r.players.find(p=>p.id==='draft27-'+rows[i].pick));};
    const first=at(2027),later=at(2031);
    first.forEach((p,i)=>{assert.ok(p,'2027 1군');assert.equal(p.firstTeamYear,2027);assert.equal(p.isP?p.role:p.pos,real[i].star.position);
      assert.ok(later[i]&&q(later[i])>=q(p)+7,`${seed} ${i}: ${q(p)} → ${later[i]&&q(later[i])}`);});
    assert.equal(C.future(base,2027,seed,rows,cfg).prospects.filter(p=>p.source==='draft2027').length,108);
  }
  assert.throws(()=>C.future(base,2027,1,[{...rook[0],star:'x'},rook[0]],cfg),/invalid official draft row/);
});

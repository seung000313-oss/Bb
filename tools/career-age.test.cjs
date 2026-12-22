'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const path=require('node:path'), fs=require('node:fs');
const timeline=require('../career/core/timeline.js');
const root=path.join(__dirname,'..');
const data=JSON.parse(execFileSync('python3',['-c',`
import sys,json
sys.path.insert(0,'tools')
import build_career_real as b,build_career_kbo as k
ab,ap,us=b.abroad()
park_ids={'c%02d'%(i+1):b.CLUBS[t][3] for i,t in enumerate(b.CLUBS)}
park_ids.update(ap)
db=json.loads(b.read('data/player-db.json'))
r=k.make(db,b.league(),b.parks(),park_ids,b.strip_name,b.player_row,json.loads(b.read('career/data/kbo-draft-2027.json')))
print(json.dumps({'base':r['years'][2026],'earlier':r['years'][2025]['players'],'rookies':r['rookies'],'cfg':r['future']},ensure_ascii=False))
`],{cwd:root,maxBuffer:8*1024*1024,encoding:'utf8'}));
const {base,earlier,cfg,rookies}=data;
const raw=JSON.parse(fs.readFileSync(path.join(root,'data/player-db.json'),'utf8'));
const verified=JSON.parse(fs.readFileSync(path.join(root,'career/data/kbo-birthyears-2026.json'),'utf8')).byCard;
const clubNames=new Set(base.clubs.map(c=>c.short));
function get(team,name){const club=base.clubs.find(c=>c.short===team);return base.players.find(p=>p.club===club.id&&p.name===name)}
test('every 2026 career card has a verified KBO birth year and separate official identity; historical card metadata unchanged',()=>{
  const cards=raw.players.filter(p=>clubNames.has(p.team));
  assert.equal(cards.length,409);
  assert.equal(base.players.length,cards.length);
  assert.equal(new Set(base.players.map(p=>p.dbId)).size,cards.length);
  assert.equal(new Set(base.players.map(p=>p.officialPlayerId)).size,cards.length);
  for(const p of base.players){
    const v=verified[p.dbId];
    assert.ok(v,p.dbId);
    assert.match(v.source,/https:\/\/www\.koreabaseball\.com\//i);
    assert.equal(p.birthYear,v.birthYear);
    assert.equal(p.age,2026-p.birthYear);
    assert.equal(p.ageSource,'kbo-profile');
    assert.equal(p.officialPlayerId,v.playerId);
  }
  for(const p of earlier){assert.equal(p.ageSource,undefined);assert.equal(p.officialPlayerId,undefined)}
});
test('same-name current players and scenario-only acquisitions retain the correct separate biographical years',()=>{
  for(const [team,name,year,official] of [
    ['KT','박지훈',2007,'56066'],['두산','박지훈',2000,'50204'],
    ['SSG','김도현',2003,'52844'],['한화','오재원',2007,'56754'],
    ['SSG','화이트',1994,'55855'],['한화','화이트',1999,'56724'],
    ['키움','이주형',2001,'50167'],['삼성','최형우',1983,'72443'],
  ]){
    const p=get(team,name);
    assert.ok(p,team+' '+name);assert.equal(p.birthYear,year);assert.equal(p.officialPlayerId,official);
  }
  assert.equal(cfg.fixedMoves.find(x=>x.name==='고종욱').fallback.birthYear,1989);
  assert.equal(cfg.fixedAdds.find(x=>x.name==='박성웅').fallback.birthYear,1999);
});
test('the same future simulation uses actual calendar age and gives old pitchers/batters weaker growth than young prospects',()=>{
  const elderly=get('삼성','최형우'), young=get('KT','박지훈'), veteran=get('SSG','노경은');
  // Protect only these three players in one test opening year so that
  // retirement/release cannot hide the actual aging effect.
  const extra=[elderly,young,veteran].map(p=>({id:p.id,from:p.club,team:p.club,isP:p.isP}));
  const opts={...cfg,fixedMoves:[...cfg.fixedMoves,...extra]};
  let oldBatDrop=0,youngPitRise=0,oldPitDrop=0,oldVeloDrop=0;
  for(let i=1;i<=6;i++){
    const r=timeline.future(base,2027,'age-test'+i,rookies,opts);
    const eb=r.players.find(p=>p.id===elderly.id), yp=r.players.find(p=>p.id===young.id), vp=r.players.find(p=>p.id===veteran.id);
    assert.ok(eb&&yp&&vp);
    assert.equal(eb.age,44);assert.equal(yp.age,20);assert.equal(vp.age,43);
    assert.equal(eb.birthYear,elderly.birthYear);assert.equal(yp.birthYear,young.birthYear);
    assert.ok(eb.contact<=elderly.contact&&eb.power<=elderly.power&&(elderly.speed==null||eb.speed<=elderly.speed));
    assert.ok(vp.control<=veteran.control&&vp.stuff<=veteran.stuff);
    assert.ok(vp.velo<=veteran.velo&&vp.stamina<=veteran.stamina);
    assert.ok(vp.arsenal.every((pitch,i)=>pitch.v<=veteran.arsenal[i].v));
    oldVeloDrop+=veteran.velo-vp.velo;
    assert.ok(yp.control>=young.control&&yp.stuff>=young.stuff);
    oldBatDrop+=elderly.contact-eb.contact+elderly.power-eb.power;
    youngPitRise+=yp.control-young.control+yp.stuff-young.stuff;
    oldPitDrop+=veteran.control-vp.control+veteran.stuff-vp.stuff;
  }
  assert.ok(oldBatDrop>0&&oldPitDrop>0&&youngPitRise>0&&oldVeloDrop>0);
});

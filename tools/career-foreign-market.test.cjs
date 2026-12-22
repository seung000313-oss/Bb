'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),cp=require('node:child_process'),path=require('node:path');
const T=require('../career/core/timeline.js');
const ROOT=path.join(__dirname,'..');
function deriveActual(){
  // Use the real build pipeline rather than a separately maintained synthetic ledger.
  const code=`
import sys,json
sys.path.insert(0,'tools')
import build_career_real as br, build_career_kbo as bk
base=br.league(); ids={c['id']:br.CLUBS[c['short']][3] for c in base['clubs']}
k=bk.make(json.load(open('data/player-db.json')),base,br.parks(),ids,br.strip_name,br.player_row,json.load(open('career/data/kbo-draft-2027.json')))
print(json.dumps({'base':k['years'][2026],'rookies':k['rookies'],'config':k['future']},ensure_ascii=False))
`;
  return JSON.parse(cp.execFileSync('python3',['-c',code],{cwd:ROOT,encoding:'utf8',maxBuffer:16*1024*1024}));
}
const {base,rookies,config}=deriveActual();
function validate(r){
  const all=r.players.concat(r.prospects), f=r.players.filter(p=>p.foreignCategory);
  assert.equal(new Set(all.map(p=>p.id)).size,all.length);
  assert.equal(new Set(all.map(p=>p.personId)).size,all.length);
  assert.equal(f.length,40); assert.ok(!r.prospects.some(p=>p.foreignCategory));
  for(const c of r.clubs){
    const own=f.filter(p=>p.club===c.id);
    const normal=own.filter(p=>p.foreignCategory==='ordinary'),asia=own.filter(p=>p.foreignCategory==='asia');
    assert.equal(normal.length,3, c.short);
    assert.equal(asia.length,1,c.short);
    assert.ok([1,2].includes(normal.filter(p=>p.isP).length),c.short);
    assert.ok(own.every(p=>p.foreignStatus==='active'&&!p.onFarm&&p.foreignStartYear<=r.season));
    assert.ok(own.filter(p=>p.source==='foreignSigning').every(p=>p.id.startsWith('foreign-')&&p.foreignNation&&p.displayName.endsWith(p.name)));
    const slots=r.players.filter(p=>p.club===c.id);
    assert.ok(slots.filter(p=>p.isP&&p.role==='SP').length>=5);
    assert.ok(slots.filter(p=>p.isP&&p.role==='RP').length>=7);
    assert.ok(slots.filter(p=>!p.isP).length>=15);
  }
  assert.ok(r.timeline.foreignTransactions.every(x=>x.name&&['signed','released','transferred'].includes(x.kind)));
  assert.ok(r.timeline.foreignTransactions.filter(x=>x.kind==='transferred').every(x=>x.from!==x.to&&x.from&&x.to));
  assert.ok(r.timeline.moves.filter(x=>x.foreign).every(x=>r.timeline.foreignTransactions.some(f=>f.kind==='transferred'&&f.id===x.id&&f.year===x.year)));
}
test('real 2026 ledger is separate from existing cards; replacements and same-name identities',()=>{
  const snapshot=JSON.stringify(base);
  const foreign=base.players.filter(p=>p.foreignCategory);
  assert.equal(foreign.length,56);
  assert.equal(foreign.filter(p=>p.foreignStatus==='active').length,39);
  const same=foreign.filter(p=>p.name==='화이트');assert.equal(same.length,2);
  assert.equal(new Set(same.map(p=>p.id)).size,2);
  assert.equal(same.find(p=>p.sourceTeam==='SSG').playerId,'55855');
  assert.equal(same.find(p=>p.sourceTeam==='한화').playerId,'56724');
  const next=T.future(base,2027,900,rookies,config);validate(next);
  const stale=foreign.filter(p=>p.foreignStatus!=='active');
  assert.equal(next.timeline.foreignAnchorExcluded.length,stale.length);
  for(const p of stale){
    assert.ok(!next.players.some(q=>q.id===p.id));
    assert.ok(!next.prospects.some(q=>q.id===p.id));
    assert.ok(!next.timeline.foreignTransactions.some(q=>q.id===p.id));
  }
  assert.equal(JSON.stringify(base),snapshot);
  assert.strictEqual(T.future(base,2026,900,rookies,config),base);
});
test('quota, deterministic foreign-market entries and typical 1–3 season contracts across seed/year scenarios',()=>{
  let short=0,total=0,generated=0,transfers=0;
  for(const seed of ['scenario-A','scenario-B','scenario-C','scenario-D','scenario-E','scenario-F']){
    for(const y of [2027,2031,2041,2051]){
      const r=T.future(base,y,seed,rookies,config);validate(r);
      if(y===2027||y===2051)assert.deepEqual(r,T.future(base,y,seed,rookies,config));
      if(y!==2051)continue;
      const starts=new Map();
      for(const m of r.timeline.foreignTransactions.slice().sort((a,b)=>a.year-b.year)){
        if(m.kind==='signed'){generated++;starts.set(m.id,m.year);}
        else {
          const start=starts.get(m.id);
          if(start!==undefined){
            total++;if(m.year-start<=3)short++;
            assert.ok(m.year-start>=1&&m.year-start<=5,`invalid duration ${m.name} ${m.year-start}`);
          }
          if(m.kind==='transferred'){transfers++;starts.set(m.id,m.year);}
          else starts.delete(m.id);
        }
      }
    }
  }
  assert.ok(total>1000&&generated>1000&&transfers>50,{total,generated,transfers});
  assert.ok(short/total>.75,{short,total});
  console.log('Foreign contracts ending after 1–3 seasons:',short,'/',total,(100*short/total).toFixed(1)+'%','transfers:',transfers);
});
test('same seed gives the same consecutive years and different seed yields different recruitment',()=>{
  const a=T.future(base,2028,'A',rookies,config);
  const b=T.future(base,2029,'A',rookies,config);
  const c=T.future(base,2029,'B',rookies,config);
  assert.deepEqual(a.timeline.foreignTransactions,b.timeline.foreignTransactions.filter(m=>m.year<2029));
  assert.notDeepEqual(b.timeline.foreignTransactions,c.timeline.foreignTransactions);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadPack, loadEleven } from './helpers.mjs';
import { withLegends, withDepth } from '../core/eleven/legends.mjs';
import * as E from '../core/eleven/game.mjs';
import * as F from '../core/five/game.mjs';
const read=p=>JSON.parse(fs.readFileSync(new URL('../data/'+p,import.meta.url),'utf8'));
test('restore every old legend team and preserve modern identities/indices',()=>{
  const p=loadEleven(), full=withLegends(p,read('eleven/legends.json')), x=full.exhibition;
  assert.equal(full.teams.length,24);assert.equal(x.teams.length,83);
  assert.deepEqual(x.teams.slice(0,24),p.teams);
  const extra=x.teams.slice(24), wc=extra.filter(t=>t.kind==='worldcup'), eras=extra.filter(t=>t.kind==='league');
  assert.equal(wc.length,23);assert.equal(eras.length,36);
  const ids=eras.flatMap(t=>t.identities.map(p=>p.id));assert.equal(new Set(ids).size,ids.length);
  for(const t of extra){assert.equal(t.players.length,30);assert.equal(t.identities.length,30);assert.equal(new Set(t.identities.map(p=>p.id)).size,30);}
  const m=E.newGame({us:24,them:82,len:2,seed:17});assert.equal(E.squadsOf(m,x)[0].length,11);
  assert(x.match.clean(m));assert.throws(()=>p.match.clean(m));
});
test('restore 225 NBA bench rows while preserving initial ten per team',()=>{
  const p=loadPack(),x=withDepth(p,read('five/depth.json')).exhibition;
  assert.equal(x.teams.reduce((a,t)=>a+t.players.length,0),525);
  for(const [i,t] of x.teams.entries()){assert(t.players.length>=17);assert.deepEqual(t.players.slice(0,10),p.teams[i].players);}
  const m=F.newGame({us:0,them:1,len:p.sport.match.lengths[0],seed:7},x);assert(x.match.clean(m));
});
test('NBA era exhibition teams append after unchanged modern indices',()=>{
  const p=loadPack(),depth=withDepth(p,read('five/depth.json')).exhibition,x=withDepth(p,read('five/depth.json'),read('five/legends.json')).exhibition;
  assert.equal(x.teams.length,36);assert.deepEqual(x.teams.slice(0,30),depth.teams);
  assert.equal(x.teams.slice(30).flatMap(t=>t.players).length,60);
  const m=F.newGame({us:30,them:35,len:p.sport.match.lengths[0],seed:7},x);assert(x.match.clean(m));
});
test('official fixture data has expected coverage, unique dated pairs and original team IDs',()=>{
  for(const [p,file,count,per] of [[loadPack(),'five/nba-fixtures.json',1200,40],[loadEleven(),'eleven/pl-fixtures.json',380,19]]){
    const rows=read(file).fixtures,ids=new Set(p.teams.map(t=>t.id));
    assert.equal(rows.length,count);const home=new Map(),away=new Map();
    for(const [date,a,b] of rows){assert(/^202[67]-\d{2}-\d{2}$/.test(date));assert(ids.has(a)&&ids.has(b)&&a!==b);home.set(a,(home.get(a)||0)+1);away.set(b,(away.get(b)||0)+1);}
    assert([...home.values(),...away.values()].every(n=>n===per));
    assert.equal(home.size,p.id==='five'?30:20);
    assert.equal(new Set(rows.map(r=>r.slice(0,3).join('|'))).size,rows.length);
  }
});
test('migrate complete ten-player legacy games and cups, reject truncated/malformed arrays',()=>{
  const p=loadPack(),q=withDepth(p,read('five/depth.json'),read('five/legends.json')),x=q.exhibition;
  const m=F.newGame({us:0,them:1,len:p.sport.match.lengths[0],seed:7},p);
  const old=structuredClone(m);old.energy[0][0]=.45;old.pl={'0-0':[2,1,0,0,0,1,1,0,0]};
  const result=x.match.clean(old);
  assert.equal(result.energy[0][0],.45);assert.equal(result.energy[0].length,x.teams[0].players.length);
  assert(result.energy[0].slice(10).every(v=>v===1));assert.equal(result.pl['0-0'][0],2);assert.deepEqual(result.line,old.line);
  assert.throws(()=>x.match.clean({...old,energy:[old.energy[0].slice(0,9),old.energy[1]]}));
  assert.throws(()=>x.match.clean({...old,pl:{'0-14':[2,1,0,0,0,1,1,0,0]}}));
  assert.equal(x.match.clean({...old,cup:true}).cup,true);
});
test('persist must not overwrite a valid local save with a silently dropped invalid game',async()=>{
  const {store,KEY}=await import('../app/store.mjs'),{emptySave,emptyPlay}=await import('../core/save.mjs');
  const p=loadPack(),q=withDepth(p,read('five/depth.json'),read('five/legends.json'));
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),storage=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
  try{
    const m=F.newGame({us:0,them:1,len:p.sport.match.lengths[0],seed:7},p);
    const save={...emptySave(),play:{five:{...emptyPlay(),live:m}}};
    assert(store(save,{five:q}));const before=storage.get(KEY);assert(before);
    const bad=structuredClone(save);bad.play.five.live.energy[0].pop();
    assert.equal(store(bad,{five:q}),false);assert.equal(storage.get(KEY),before);
  } finally {if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;}
});

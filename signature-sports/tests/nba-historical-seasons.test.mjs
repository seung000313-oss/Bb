import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadPack} from './helpers.mjs';
import {withDepth} from '../core/eleven/legends.mjs';
import {newGame,open as openGame,cleanGame} from '../core/five/game.mjs';
import {newCup} from '../core/play/cup.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../data/five/'+p,import.meta.url),'utf8'));
const data=read('historical-seasons.json'), old=read('legends.json'), depth=read('depth.json'),pack=loadPack();
test('ten seasons of factual NBA roster snapshots; no invented missing clubs or duplicate identities',()=>{
 assert.equal(data.seasons.length,10);
 assert.deepEqual(data.seasons.map(s=>s.teams.length),[30,30,28,28,29,29,28,29,28,28]);
 assert.deepEqual(data.seasons.map(s=>s.teams.reduce((n,t)=>n+t.rows.length,0)),[451,502,465,476,486,489,474,514,499,495]);
 for(const s of data.seasons){
  assert.equal(s.teams.length+s.missingTeams.length,30);assert.match(s.rosterSha256,/^[0-9a-f]{64}$/);
  const ids=s.teams.flatMap(t=>t.rows.map(r=>r[0]));assert.equal(new Set(ids).size,ids.length);
  for(const t of s.teams)for(const r of t.rows){
   assert(r[1]&&r[2]&&Number.isFinite(r[0])&&r[5]>150&&r[5]<250);
   if(r[6]) {assert(r[6][1]<=82 || (s.season==='2023-24' && r[0]===1627741 && r[6][1]===84));assert(r[6][6]>=0&&r[6][6]<=1);assert(r[6][7]>=0&&r[6][7]<=1);}
  }
 }
});
test('85 optional historical squads with 1487 source-linked players append after modern and existing legends',()=>{
 assert.equal(data.playableTeams.length,85);assert.equal(data.playableTeams.reduce((sum,t)=>sum+t.players.length,0),1487);
 const prior=withDepth(pack,depth,old), next=withDepth(pack,depth,{teams:[...old.teams,...data.playableTeams]});
 assert.equal(next.teams.length,30);assert.deepEqual(next.teams,prior.teams);assert.deepEqual(next.exhibition.teams.slice(0,prior.exhibition.teams.length),prior.exhibition.teams);
 for(const [i,t] of data.playableTeams.entries()){
  const s=data.seasons.find(s=>s.season===t.era), club=s.teams.find(x=>x.id===t.id.split('-').at(-1));assert(club);
  const names=new Set(club.rows.filter(r=>r[6]).map(r=>r[1]));
  assert.equal(new Set(t.players.map(r=>r[0])).size,t.players.length);
  for(const r of t.players){assert(names.has(r[0]));assert.equal(r.length,13);assert(r.slice(4,12).every(n=>n>=35&&n<=97));}
  const us=i+prior.exhibition.teams.length,opp=next.exhibition.teams.findIndex(x=>x.id!==t.id&&x.era===t.era&&x.kind==='season'),m=newGame({us,them:opp,seed:i+12},next.exhibition);
  const s0=openGame(m,next.exhibition);assert.equal(s0.off.length,5);assert.equal(s0.def.length,5);assert.equal(cleanGame(m,next.exhibition).us,us);
  const c=newCup({us,level:'normal',len:3,seed:i+23},next.exhibition);assert(c.teams.every(j=>next.exhibition.teams[j].era===t.era));
 }
});

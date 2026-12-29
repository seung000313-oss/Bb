import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {loadPack,loadEleven} from './helpers.mjs';
import {nbaPostStart,nbaPostNext,seriesTarget,seriesFixture,seriesWinner} from '../core/manager/postseason.mjs';
import {newManager,managerAct,managerCompetitions,managerLeaders,managerLeagueCareer,managerTable} from '../core/manager/season.mjs';
import {cleanManager} from '../core/save.mjs';
import {withDepth} from '../core/eleven/legends.mjs';
const read=f=>JSON.parse(fs.readFileSync(new URL('../data/'+f,import.meta.url),'utf8'));
const P=loadPack();
test('Phase3 fixed NBA bracket: seeds 7–10, 7/8 qualifiers, 1–8 & 4–5 branch; home 2-2-1-1-1',()=>{
 const ranked=P.teams.map((t,i)=>({i})),p=nbaPostStart(ranked,P),base=structuredClone(p.seeds);
 assert(p&&p.pairs.length===4);assert.equal(seriesTarget(p),1);
 assert.deepEqual(p.pairs.map(x=>x.slice(0,2)),base.flatMap(a=>[[a[6],a[7]],[a[8],a[9]]]));
 for(const x of p.pairs)x[2]=1;nbaPostNext(p,ranked);assert.deepEqual(p.pairs.map(x=>x.slice(0,2)),base.map(a=>[a[7],a[8]]));
 for(const x of p.pairs)x[3]=1;nbaPostNext(p,ranked);
 for(let t=0;t<2;t++)assert.deepEqual(p.seeds[t],[...base[t].slice(0,7),base[t][8]]);
 assert.deepEqual(p.pairs.map(x=>x.slice(0,2)),p.seeds.flatMap(a=>[[a[0],a[7]],[a[3],a[4]],[a[2],a[5]],[a[1],a[6]]]));
 const first=p.pairs[0];assert.equal(seriesTarget(p),4);
 const home=[];for(let i=0;i<7;i++){const f=seriesFixture(p,[first[0],first[1],Math.floor(i/2),i-Math.floor(i/2)]);home.push(f.home);assert.equal(f.game,i+1);}
 assert.deepEqual(home,[first[0],first[0],first[1],first[1],first[0],first[1],first[0]]);
 while(p.stage<5){for(const q of p.pairs)q[2]=4;assert.equal(nbaPostNext(p,ranked),null);}
 for(const q of p.pairs)q[2]=4;assert.equal(nbaPostNext(p,ranked),seriesWinner(p.pairs[0]));
 assert.deepEqual(p.archive.map(x=>x.stage),[0,1,2,3,4,5]);
});
test('Phase3 new NBA full postseason preserves regular totals, separate play-in/playoff, version-1 save',()=>{
 let m=newManager(51,0,P,{calendar:'official'}),loops=0;
 while(m.phase==='season'&&loops++<150)m=managerAct(m,{type:'advance',rounds:1},P);
 assert.equal(m.phase,'post');assert(m.post.format==='nba-modern');
 const frozenStats=structuredClone(m.stats),frozenTable=structuredClone(m.table),frozenRegular=managerTable(m,P),key=P.lineLabels[0][0];
 while(m.phase!=='summary'&&loops++<200){m=managerAct(m,{type:'advance',rounds:1},P);assert.deepEqual(m.table,frozenTable);assert.deepEqual(m.stats,frozenStats);}
 assert.equal(m.phase,'summary');assert.equal(m.post.archive.length,6);
 assert.equal(m.post.archive[5].pairs.length,1);assert.equal(Math.max(...m.post.archive[5].pairs[0].slice(2)),4);
 assert.equal(m.champion,seriesWinner(m.post.archive[5].pairs[0]));
 assert.deepEqual(managerTable(m,P),frozenRegular);
 assert(['regular','playin','playoff'].every(id=>managerCompetitions(m,P).some(x=>x.id===id)));
 assert(managerLeaders(m,P,key,'playin').length>0&&managerLeaders(m,P,key,'playoff').length>0);
 assert(managerLeagueCareer(m,P,key).reduce((v,p)=>v+p.stats[key],0)===m.table.reduce((v,r)=>v+r.pf,0));
 assert(m.awards.filter(a=>a.label==='파이널 MVP').every(a=>a.team===m.champion));
 assert.deepEqual(cleanManager(JSON.parse(JSON.stringify(m)),P),JSON.parse(JSON.stringify(m)));
});
test('Phase3 legacy NBA manager version retains existing previous playoff eligibility',()=>{
 const m=newManager(51,0,P,{competitions:false});
 assert(!m.competitionV);assert.deepEqual(cleanManager(m,P),m);
 assert.equal(managerCompetitions(m,P).length,2);
});

test('Phase3 actual official NBA cup six groups and 60 games; final outside regular 82-games total',()=>{
 const pack=withDepth({...P,calendar:read('five/nba-fixtures.json')},read('five/depth.json'),read('five/legends.json'));
 let m=newManager(18,0,pack,{calendar:'official',competitions:true});assert(m.nbaCup);
 let i=0;while(m.phase==='season'&&i++<400)m=managerAct(m,{type:'advance',rounds:1},pack);
 assert.equal(m.phase,'post');assert.equal(m.nbaCup.groups.length,6);assert.equal(new Set(m.nbaCup.groups.flat()).size,30);
 const games=m.nbaCup.games,groups=games.filter(g=>g[4]==='group');assert.equal(groups.length,60);
 for(const t of m.table){assert.equal(t.w+t.l,82,'cup final incorrectly counted');assert.equal(groups.filter(g=>g[0]===t.i||g[3]===t.i).length,4);}
 for(const [phase,count] of [['quarter',4],['semi',2],['final',1]])assert.equal(games.filter(g=>g[4]===phase).length,count);
 const last=games.find(g=>g[4]==='final');assert.equal(m.nbaCup.champion,last[last[1]>last[2]?0:3]);
 const key=pack.lineLabels[0][0];assert.equal(managerLeaders(m,pack,key,'nba-cup').reduce((a,x)=>a+x.stats[key],0),games.filter(g=>['group','quarter','semi','final'].includes(g[4])).reduce((a,g)=>a+g[1]+g[2],0));
 while(m.phase!=='summary'&&i++<500)m=managerAct(m,{type:'advance',rounds:1},pack);
 assert.equal(m.phase,'summary');assert(m.awards.some(a=>a.label==='NBA 컵 MVP'&&a.team===m.nbaCup.champion));
 assert.deepEqual(cleanManager(JSON.parse(JSON.stringify(m)),pack),JSON.parse(JSON.stringify(m)));
});
test('Phase3 fictional football cup and compressed European-style 16-team league phase: unique opponents, 4 home/away, separate historical stats',()=>{
 const pack=loadEleven();let m=newManager(44,0,pack,{competitions:true}),i=0;
 while(m.phase==='season'&&i++<200)m=managerAct(m,{type:'advance',rounds:1},pack);
 const table=structuredClone(m.table),reg=structuredClone(m.stats);assert(m.footballCups&&m.post.kind==='league-cup');
 while(m.phase!=='summary'&&i++<250)m=managerAct(m,{type:'advance',rounds:1},pack);
 assert.equal(m.phase,'summary');assert.deepEqual(m.table,table);assert.deepEqual(m.stats,reg);
 const {league,champions}=m.footballCups,group=champions.games.filter(g=>g[4]<8);
 assert.equal(league.games.length,pack.teams.length-1);assert.equal(champions.ids.length,16);assert.equal(group.length,64);
 for(const t of champions.ids){const h=group.filter(g=>g[0]===t),a=group.filter(g=>g[3]===t);assert.equal(h.length,4);assert.equal(a.length,4);assert.equal(new Set([...h.map(g=>g[3]),...a.map(g=>g[0])]).size,8);}
 assert.equal(champions.games.filter(g=>g[4]>=8).length,11);
 for(const [cup,id]of [[league,'league-cup'],[champions,'champions']]){
  assert(cup.champion!=null);
  const last=cup.games.at(-1);assert.equal(cup.champion,last[5]);
  const key=pack.lineLabels[0][0];assert.equal(managerLeaders(m,pack,key,id).reduce((v,p)=>v+p.stats[key],0),cup.games.reduce((v,g)=>v+g[1]+g[2],0));
 }
 const key=pack.lineLabels[0][0],career=managerLeagueCareer(m,pack,key,'champions'),next=managerAct(m,{type:'nextSeason'},pack);assert.deepEqual(managerLeagueCareer(next,pack,key,'champions'),career);
 assert.deepEqual(cleanManager(JSON.parse(JSON.stringify(m)),pack),JSON.parse(JSON.stringify(m)));
});

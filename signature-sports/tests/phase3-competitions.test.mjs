import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {loadPack,loadEleven} from './helpers.mjs';
import {newManager,managerAct,managerTable,managerLeaders,managerLeagueCareer,managerCompetitions,managerFixture,managerSchedule,managerMatchContext} from '../core/manager/season.mjs';
import {nbaPostStart,nbaPostNext,seriesFixture} from '../core/manager/postseason.mjs';
import {cleanManager,emptySave,exportSave,importSave} from '../core/save.mjs';
const act=(m,pack,rounds=1)=>managerAct(m,{type:'advance',rounds},pack);
const setup=(factory,file)=>{const p=factory();p.calendar=JSON.parse(fs.readFileSync(new URL('../data/'+file,import.meta.url)));return p;};
const five=setup(loadPack,'five/nba-fixtures.json'),eleven=setup(loadEleven,'eleven/pl-fixtures.json');
test('NBA 7–10 play-in and fixed playoff bracket; home-court sequence',()=>{
 const ranking=five.teams.map((_,i)=>({i,w:82-i})),P=nbaPostStart(ranking,five);
 assert.deepEqual(P.pairs.map(p=>p.slice(0,2)),[[6,7],[8,9],[21,22],[23,24]]);
 for(const p of P.pairs)p[3]=1;
 nbaPostNext(P,ranking);assert.deepEqual(P.pairs.map(p=>p.slice(0,2)),[[6,9],[21,24]]);
 for(const p of P.pairs)p[3]=1;
 nbaPostNext(P,ranking);assert.deepEqual(P.pairs.map(p=>p.slice(0,2)),[[0,9],[3,4],[2,5],[1,7],[15,24],[18,19],[17,20],[16,22]]);
 const seq=[];for(let i=0;i<7;i++){const pair=[0,9,Math.floor(i/2),Math.ceil(i/2)];seq.push(seriesFixture(P,pair).home);}assert.deepEqual(seq,[0,0,9,9,0,9,0]);
});
for(const calendar of ['official','virtual'])test('NBA Cup '+calendar+' full season, designated group matches, 82 regular, separate statistics',()=>{
 let m=newManager(123,0,five,{calendar,competitions:true}),rounds=managerSchedule(m,five);assert.equal(rounds.filter(Boolean).flat().filter(r=>r[5]==='group').length,60);
 const countBy=(rows,i)=>rows.filter(g=>g[0]===i||g[3]===i).length;
 while(m.phase!=='summary'){const prior=m;m=act(m,five);assert.notEqual(m,prior);assert.deepEqual(cleanManager(m,five),m);}
 const g=m.nbaCup.games,group=g.filter(x=>x[4]==='group'),knock=g.filter(x=>['quarter','semi','final'].includes(x[4]));
 assert.equal(g.length,91);assert.equal(knock.length,7);assert.equal(m.table.every(r=>r.w+r.l===82),true);
 for(let i=0;i<30;i++){assert.equal(countBy(group,i),4);assert.equal(group.filter(g=>g[0]===i).length,2);assert.equal(group.filter(g=>g[3]===i).length,2);assert.equal(countBy(g.filter(x=>x[4]!=='group'&&x[4]!=='final'),i),2);}
 assert.equal(Object.values(m.stats).reduce((a,r)=>a+r[2],0),m.table.reduce((a,r)=>a+r.pf,0));
 assert.equal(Object.values(m.cupStats).reduce((a,r)=>a+r[2],0),[...group,...knock].reduce((a,r)=>a+r[1]+r[2],0));
 assert.equal(managerLeaders(m,five,'pts','nba-cup').reduce((a,r)=>a+r.stats[five.lineLabels[0][0]],0),[...group,...knock].reduce((a,r)=>a+r[1]+r[2],0));
 assert.equal(m.post.archive.length,6);assert.equal(m.post.archive[0].pairs.length,4);assert.equal(m.post.archive[1].pairs.length,2);
 assert(m.post.archive.slice(2).every(a=>a.pairs.every(p=>Math.max(p[2],p[3])===4&&p[2]+p[3]<=7)));
 assert.equal(managerCompetitions(m,five).find(c=>c.id==='regular').results.length,82);
 const record=managerLeagueCareer(m,five,five.lineLabels[0][0],'nba-cup');assert(record.length>100);assert.equal(m.history[0].cups.length,2);
 const next=managerAct(m,{type:'nextSeason'},five);assert.deepEqual(managerLeagueCareer(next,five,five.lineLabels[0][0],'nba-cup'),record);assert.deepEqual(cleanManager(next,five),next);
 const prior=managerAct(next,{type:'advance',rounds:99},five);assert.equal(prior.nbaCup.games.length,91);assert(prior.table.every(r=>r.w+r.l===82));
});
for(const calendar of ['official','virtual'])test('Eleven '+calendar+' domestic and champions compact independent competition',()=>{
 let m=newManager(33,0,eleven,{calendar,competitions:true});while(m.phase!=='summary'){m=act(m,eleven);assert.deepEqual(cleanManager(m,eleven),m);}
 const C=m.footballCups, cup=C.league, euro=C.champions,l=euro.games.filter(g=>g[4]<8),ng=calendar==='official'?38:46;
 assert.equal(cup.games.length,calendar==='official'?19:23);assert.equal(euro.games.length,75);assert.equal(l.length,64);
 for(const t of euro.ids){assert.equal(l.filter(g=>g[0]===t).length,4);assert.equal(l.filter(g=>g[3]===t).length,4);const opp=l.filter(g=>g[0]===t||g[3]===t).map(g=>g[0]===t?g[3]:g[0]);assert.equal(new Set(opp).size,8);}
 assert(m.table.filter(t=>t.w+t.d+t.l).every(t=>t.w+t.d+t.l===ng));assert.equal(m.champion,managerTable(m,eleven)[0].i);
 assert.equal(Object.values(m.stats).reduce((a,r)=>a+r[2],0),m.table.reduce((a,r)=>a+r.pf,0));
 for(const [c,t] of [[cup,m.leagueCupStats],[euro,m.championsStats]])assert.equal(Object.values(t).reduce((a,r)=>a+r[2],0),c.games.reduce((a,g)=>a+g[1]+g[2],0));
 assert.equal(m.history[0].cups.length,2);assert(m.awards.some(a=>a.label==='리그컵 MVP')&&m.awards.some(a=>a.label==='챔피언스컵 MVP'));
 const r=managerLeagueCareer(m,eleven,eleven.lineLabels[0][0],'champions'),next=managerAct(m,{type:'nextSeason'},eleven);assert.deepEqual(managerLeagueCareer(next,eleven,eleven.lineLabels[0][0],'champions'),r);assert.deepEqual(cleanManager(next,eleven),next);
});
test('Legacy existing managers not silently converted; API keeps save unchanged',()=>{
 for(const p of [five,eleven]){const m=newManager(19,0,p,{competitions:false});assert.equal(m.competitionV,undefined);assert.equal(m.nbaCup,undefined);assert.deepEqual(cleanManager(m,p),m);const n=act(m,p,99);assert.equal(n.footballCups,undefined);assert.equal(n.nbaCup,undefined);assert.deepEqual(cleanManager(n,p),n);}
});

import * as FiveGame from '../core/five/game.mjs';
import * as ElevenGame from '../core/eleven/game.mjs';
import {step as stepFive,DT} from '../core/five/play.mjs';
import {BOTS,botInput,newMind} from '../core/five/bot.mjs';
import {step as stepEleven} from '../core/eleven/match.mjs';
import {makeRng} from '../core/rng.mjs';
function complete(ctx,p){let g=ctx.game,r=makeRng(33),actions=0;if(p.id==='five'){while(g.phase!=='over'){g=FiveGame.resume(g);const s=FiveGame.open(g,ctx.pack),mind=newMind();let i=0;while(!s.out){stepFive(s,botInput(s,BOTS.normal,r,mind,DT));assert(++i<5000);}g=FiveGame.commit(g,s.out,s.t,ctx.pack);assert(++actions<2000);}}
else{while(g.phase!=='over'){g=ElevenGame.resume(g);const s=ElevenGame.open(g,ctx.pack);let i=0;while(s.phase!=='over'){stepEleven(s,null);assert(++i<80000);}g=ElevenGame.snap(g,s);assert(++actions<100);}}return g;}
test('Actual NBA Cup group game: live save, resume, count once in league and Cup',()=>{
 let m=newManager(71,0,five,{calendar:'official',competitions:true}),n=0;
 while(managerFixture(m,five)?.cupStage!=='group'){m=act(m,five);assert(++n<100);}
 const old=m.table[m.team].w+m.table[m.team].l, games=m.nbaCup.games.length;
 m=managerAct(m,{type:'startMatch'},five);const ctx=managerMatchContext(m,five),g=complete(ctx,five);
 m=managerAct(m,{type:'saveMatch',expected:ctx.expected,game:g},five);m=cleanManager(m,five);assert.equal(m.live.game.phase,'over');
 const done=managerAct(m,{type:'played',expected:ctx.expected,game:g},five),r=done.results.at(-1);assert.equal(r.competition,'nba-cup');assert.equal(r.cupStage,'group');assert(r.played);
 assert.equal(done.table[m.team].w+done.table[m.team].l,old+1);assert(done.nbaCup.games.length>games);assert.equal(managerAct(done,{type:'played',expected:ctx.expected,game:g},five),done);assert.deepEqual(cleanManager(done,five),done);
});
test('Actual Eleven champions league-phase game: regular season unaffected, draws permitted',()=>{
 let m=newManager(20,0,eleven,{calendar:'official',competitions:true}),n=0;while(managerFixture(m,eleven)?.competition!=='champions'){m=act(m,eleven);assert(++n<200);}
 const table=structuredClone(m.table),regular=structuredClone(m.stats), oldCount=m.footballCups.champions.games.length;
 m=managerAct(m,{type:'startMatch'},eleven);const ctx=managerMatchContext(m,eleven);assert(ctx.fixture.drawAllowed);assert.equal(ctx.game.cup,false);
 const g=complete(ctx,eleven);m=managerAct(m,{type:'saveMatch',expected:ctx.expected,game:g},eleven);m=cleanManager(m,eleven);
 const done=managerAct(m,{type:'played',expected:ctx.expected,game:g},eleven);assert.deepEqual(done.table,table);assert.deepEqual(done.stats,regular);assert.equal(done.footballCups.champions.games.length,oldCount+8);assert(done.results.at(-1).played);assert.deepEqual(cleanManager(done,eleven),done);
});

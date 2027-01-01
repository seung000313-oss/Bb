import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createMatch,issueCard,refereeFoul,checkAdvantage,step,place} from '../core/eleven/match.mjs';
import {doPass} from '../core/eleven/ball.mjs';
import {keeperRatings,canHandle,keeperFor} from '../core/eleven/keeper.mjs';
import {plan} from '../core/eleven/ai.mjs';
import * as G from '../core/eleven/game.mjs';
const read=p=>JSON.parse(fs.readFileSync(new URL('../data/'+p,import.meta.url)));
const T=read('eleven/tuning.json'),pack={sport:T,teams:read('eleven/league.json').teams};
const newM=()=>G.newGame({us:0,them:1,seed:47});
function state(){return G.open(newM(),pack);}
test('second yellow dismisses and excludes actor from movement and offside',()=>{
 const s=state(),p=s.p[15];issueCard(s,p,'yellow');assert.equal(p.yellow,1);issueCard(s,p,'yellow');assert.equal(p.dismissed,true);assert.equal(s.stat[1].red,1);
 const old=[p.x,p.y];plan(s);for(let i=0;i<25;i++)step(s,null);assert.deepEqual([p.x,p.y],old);assert.notEqual(s.ball.owner,p.id);assert.equal(s.p.filter(q=>q.team===1&&!q.dismissed).length,10);
});
test('advantage carries on, recall on immediate loss and applies delayed caution',()=>{
 const s=state(),a=s.p[8],d=s.p[14];s.set=null;s.ball.owner=a.id;s.ball.last=a.id;a.x=10;a.y=30;d.x=11;d.y=30;
 for(const q of s.p)if(q.team===1&&q!==d){q.x=-20;q.y=90;}
 refereeFoul(s,d,a,{card:'yellow'});assert.equal(s.phase,'live');assert.ok(s.advantage);assert.equal(d.yellow,0);
 s.ball.owner=d.id;checkAdvantage(s);assert.equal(s.phase,'dead');assert.equal(s.next.kind,'free');assert.equal(d.yellow,1);
});
test('red cards save and restore at halftime, minimum seven players',()=>{
 let m=newM(),s=G.open(m,pack);issueCard(s,s.p[15],'red');m=G.snap(m,s);m=G.cleanGame(JSON.parse(JSON.stringify(m)),pack);s=G.open(m,pack);assert.equal(s.p[15].dismissed,true);
 for(const i of [12,13,14,16])issueCard(s,s.p[i],'red');assert.equal(s.abandoned,1);
});
test('five subs, three stoppage windows, no reentry or dismissed replacement, halftime free',()=>{
 let m=newM();const bench=pack.teams[0].players.map((p,i)=>[p,i]).filter(([p,i])=>i>=11&&p[1]!==0).map(([,i])=>i);
 assert.ok(bench.length>=5);
 let n=G.substitute(m,0,1,bench[0],pack);assert.notEqual(n,m);assert.equal(n.subWindows[0],1);assert.equal(G.substitute(n,0,1,m.line[0][1],pack),n);
 n=G.substitute(n,0,2,bench[1],pack);assert.equal(n.subWindows[0],1);n={...n,turn:1};n=G.substitute(n,0,3,bench[2],pack);n={...n,turn:2};n=G.substitute(n,0,4,bench[3],pack);
 n={...n,turn:3};assert.equal(G.substitute(n,0,5,bench[4],pack),n);n={...n,phase:'break'};n=G.substitute(n,0,5,bench[4],pack);assert.equal(n.subs[0].length,5);assert.equal(n.subWindows[0],3);
 assert.equal(G.substitute(n,0,6,bench[0],pack),n);assert.deepEqual(G.cleanGame(JSON.parse(JSON.stringify(n)),pack),n);
});
test('keeper ratings are independent estimates; intentional backpass is foot-only; hand release is throw/roll',()=>{
 const s=state(),g=s.p[0],p=s.p[3];assert.deepEqual(keeperRatings({defend:80,power:60,pass:70},{catch:99}),{reflex:80,catch:99,clear:71,buildUp:70});
 g.x=0;g.y=100;assert.equal(canHandle(s,g),true);s.ball.backPass=0;assert.equal(canHandle(s,g),false);s.ball.backPass=null;s.ball.rehandleBy=g.id;assert.equal(canHandle(s,g),false);s.ball.rehandleBy=-1;g.y=85;assert.equal(canHandle(s,g),false);
 g.y=100;g.x=0;p.x=4;p.y=92;s.set=null;s.ball.owner=g.id;s.ball.handHeld=true;doPass(s,g,p);assert.equal(g.action.kind,'gkRoll');assert.equal(s.ball.handHeld,false);assert.equal(s.ball.rehandleBy,g.id);
 s.ball.owner=p.id;doPass(s,p,g);assert.equal(s.ball.backPass,0);assert.equal(canHandle(s,g),false);
});
test('eight seconds keeper possession yields opponent corner',()=>{
 const s=state(),g=s.p[0];s.set=null;s.me=0;g.x=0;g.y=100;s.ball.owner=0;s.ball.last=0;s.ball.handHeld=true;s.ball.handTime=7.99;step(s,{});assert.equal(s.phase,'dead');assert.equal(s.next.kind,'corner');assert.equal(s.next.team,1);assert.equal(s.stat[1].corner,1);
});

test('sent-off goalkeeper is replaced by an active outfielder, remains so after serialization',()=>{
 let m=newM(),s=G.open(m,pack);issueCard(s,s.p[11],'red');const q=keeperFor(s,1);assert.ok(q.id!==11&&q.emergencyKeeper&&!q.dismissed);m=G.cleanGame(G.snap(m,s),pack);s=G.open(m,pack);assert.equal(keeperFor(s,1).id,q.id);place(s,{kind:'penalty',team:0,x:0,y:11});assert.equal(keeperFor(s,1).y,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEleven, elevenData, side11 } from './helpers.mjs';
import * as G from '../core/eleven/game.mjs';
import { canHandle, keeperRatings, keeperFor, isKeeper } from '../core/eleven/keeper.mjs';
import { createMatch, step, issueCard, refereeFoul, checkAdvantage, place } from '../core/eleven/match.mjs';
import { chance, passOutlook, doPass } from '../core/eleven/ball.mjs';
const p=loadEleven(),T=elevenData().tuning,level=T.levels.normal;
const fresh=()=>createMatch({squads:[side11(80),side11(80)],levels:[level,level],clock:120,seed:123},T);
test('phase2 GK four independently passed stats influence numeric outcomes, hand handling bound',()=>{
 const a=fresh(),g=a.p[11],shooter=a.p[9];Object.assign(g,{x:0,y:2});Object.assign(shooter,{x:0,y:24});
 g.gk=keeperRatings(g.r,{reflex:20,catch:30,clear:40,buildUp:50});assert.deepEqual(g.gk,{reflex:20,catch:30,clear:40,buildUp:50});
 const weak=chance(a,shooter);g.gk.reflex=99;assert(chance(a,shooter)<weak);
 assert(canHandle(a,g));g.x=21;assert(!canHandle(a,g));g.x=0;a.ball.backPass=1;assert(!canHandle(a,g));a.ball.backPass=null;a.ball.rehandleBy=g.id;assert(!canHandle(a,g));a.ball.rehandleBy=-1;
 const target=a.p[17];Object.assign(target,{x:0,y:12});g.gk.buildUp=20;const low=passOutlook(a,g,target).p;g.gk.buildUp=99;assert(passOutlook(a,g,target).p>low);
 Object.assign(a.ball,{owner:g.id,last:g.id,handHeld:true});a.set=null;doPass(a,g,target);assert.equal(g.action.kind,'gkRoll');assert(!a.ball.handHeld);
});
test('phase2 GK catch and clearance actually alter shot outcome and ball speed',()=>{
 function trial(catchStat,clearStat){
  const s=fresh(),g=s.p[11];s.set=null;s.tick=100;for(const p of s.p){Object.assign(p,{x:27,y:55,go:{x:27,y:55,v:0},again:1,vx:0,vy:0});}
  Object.assign(g,{x:0,y:1,gk:{reflex:80,catch:catchStat,clear:clearStat,buildUp:80},go:{x:0,y:1,v:0}});
  s.shot={by:9,team:0,t0:0,t:2,on:true,save:true};s.stat[0].shots=s.stat[0].on=1;
  Object.assign(s.ball,{owner:-1,last:9,x:0.3,y:.4,z:.8,vx:0,vy:-14,vz:0,kind:'shot',spin:0,handHeld:false});
  s.rng.chance=x=>x>.5;s.rng.range=(a,b)=>(a+b)/2;step(s,null);
  assert.equal(s.stat[1].save,1);return {hold:s.ball.handHeld,punch:g.action?.kind,vx:Math.abs(s.ball.vx)};
 }
 const poor=trial(20,20),clear=trial(20,99),good=trial(99,20);
 assert(!poor.hold && poor.punch==='gkPunch');assert(clear.vx>poor.vx);assert(good.hold);
});
test('phase2 direct illegal handling outside box and 8-second restart',()=>{
 for(const out of [false,true]){
  const s=fresh(),g=s.p[0];s.set=null;s.tick=100;Object.assign(g,{x:out?23:0,y:103,go:{x:out?23:0,y:103,v:0}});s.mind.t=100;s.me=g.id;
  Object.assign(s.ball,{owner:g.id,last:g.id,x:g.x,y:g.y,handHeld:true,handTime:7.999,kind:'held'});step(s,{mx:0,my:0});
  assert.equal(s.phase,'dead');assert.equal(s.next.team,1);assert.equal(s.next.kind,out?'free':'corner');assert.equal(s.next.reason,out?'handling':'keeperTime');
 }
});
test('phase2 red card removes actor, second yellow persists through game checkpoint, advantage recall',()=>{
 const m=G.newGame({us:0,them:1,len:3,seed:19}),s=G.open(m,p),d=s.p[3];
 issueCard(s,d,'yellow');issueCard(s,d,'yellow');assert(d.dismissed);assert.equal(s.stat[0].yellow,2);assert.equal(s.stat[0].red,1);assert.equal(s.p.filter(x=>x.team===0&&!x.dismissed).length,10);
 const n=G.cleanGame(G.snap(m,s),p),re=G.open(n,p);assert(re.p[3].dismissed);assert.equal(re.p[3].yellow,2);
 // A synthetic isolated advantage scenario; not a naturally observed frequency.
 const z=fresh();z.set=null;for(const x of z.p)Object.assign(x,{x:25,y:60});const att=z.p[9],def=z.p[13];Object.assign(att,{x:0,y:40});Object.assign(def,{x:0,y:41});Object.assign(z.ball,{owner:att.id,last:att.id});refereeFoul(z,def,att,{card:'yellow'});assert(z.advantage);assert.equal(def.yellow,0);
 z.ball.owner=def.id;checkAdvantage(z);assert.equal(z.next.kind,'free');assert.equal(def.yellow,1);assert.equal(z.phase,'dead');
});
test('phase2 goalkeeper-only slot/three windows/five subs/non-return and half-time exception',()=>{
 let m=G.newGame({us:0,them:1,len:3,seed:7});const P=p.teams[0].players;
 const bench=P.map((r,i)=>i).filter(i=>!m.line[0].includes(i)&&P[i][1]!==0);
 assert(bench.length>=5,bench);
 assert.equal(G.substitute(m,0,0,bench[0],p),m);
 const start=[...m.line[0]];
 m=G.substitute(m,0,1,bench[0],p);assert.equal(m.subWindows[0],1);assert.equal(m.subs[0].length,1);
 assert.equal(G.substitute(m,0,2,start[1],p),m,'substituted player re-entered');
 m=G.substitute(m,0,2,bench[1],p);assert.equal(m.subWindows[0],1);
 m=G.substitute({...m,turn:1},0,3,bench[2],p);assert.equal(m.subWindows[0],2);
 m=G.substitute({...m,turn:2},0,4,bench[3],p);assert.equal(m.subWindows[0],3);
 const k={...m,turn:3};assert.equal(G.substitute(k,0,5,bench[4],p),k);
 m=G.substitute({...m,phase:'break'},0,5,bench[4],p);assert.equal(m.subWindows[0],3);assert.equal(m.subs[0].length,5);
 assert.deepEqual(G.cleanGame(m,p).subs,m.subs);
});
test('phase2 dismissed keeper is not phantom shot blocker; replacement remains through checkpoint',()=>{
 const m=G.newGame({us:0,them:1,len:3,seed:33}),s=G.open(m,p),g=s.p[11];issueCard(s,g,'red');
 const replaced=keeperFor(s,1);assert(replaced&&replaced.id!==g.id&&replaced.emergencyKeeper&&isKeeper(replaced));assert(g.dismissed&&!canHandle(s,g));assert(canHandle(s,replaced));
 const n=G.cleanGame(G.snap(m,s),p),r=G.open(n,p),k=keeperFor(r,1);assert.equal(k.id,replaced.id);assert(k.emergencyKeeper&&r.p[11].dismissed);
});

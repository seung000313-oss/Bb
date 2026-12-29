import test from 'node:test';
import assert from 'node:assert/strict';
import {loadEleven,elevenData,side11} from './helpers.mjs';
import * as G from '../core/eleven/game.mjs';
import {createMatch,place,step,collideFlight,protectRestart,setPen} from '../core/eleven/match.mjs';
import {armPose,segmentContact,armContact,wallContact} from '../core/eleven/contact.mjs';
import {makeWall} from '../core/eleven/setpiece.mjs';
import {shoot} from '../core/eleven/ball.mjs';
const P=loadEleven(),T=elevenData().tuning,level=T.levels.normal;
const fresh=()=>createMatch({squads:[side11(80),side11(80)],levels:[level,level],clock:60,seed:31},T);
test('Phase3 direct free kick actual 9.15m radius wall and shot contact, no wall for indirect',()=>{
 const s=fresh(),n={kind:'free',team:0,x:2,y:21,direct:true};
 assert(makeWall(s,n)?.ids.length===4);assert.equal(makeWall(s,{...n,direct:false}),null);
 place(s,n);assert(s.wall&&s.wall.ids.length===4);for(const q of s.wall.points){
  assert(Math.abs(Math.hypot(q.x-n.x,q.y-n.y)-9.15)<1e-6);assert.equal(s.p[q.id].action.kind,'wallGuard');
 }
 const beforeClock=s.clock;for(let i=0;i<30;i++)step(s,{mx:0,my:0});
 assert.equal(s.clock,beforeClock);const a=s.p[s.ball.owner];shoot(s,a,'perfect',0);
 assert.equal(s.wall.flight,s.ball.flight);assert(s.wall.ids.every(i=>s.p[i].action.kind==='wallJump'));
 const p=s.p[s.wall.ids[0]],prev={x:p.x,y:p.y+.55,z:.75},now={x:p.x,y:p.y-.4,z:.75};Object.assign(s.ball,now);const hit=wallContact(s,prev,now);assert(hit&&hit.by===p.id);
 assert(collideFlight(s,prev));assert.equal(s.ball.kind,'loose');assert(s.events.some(e=>e.type==='wallBlock'));
});
function handScenario(y,deliberate=true){
 const s=fresh();s.set=null;s.tick=9999;for(const p of s.p)Object.assign(p,{x:26,y:60,action:null,again:1});
 const d=s.p[12];Object.assign(d,{x:0,y,dir:{x:0,y:1},again:0,action:deliberate?{kind:'armBlock',t:.21,duration:.42,side:1}:null});
 const q=armPose(d,1),w=q.wrist,prev={x:w.x,y:w.y-.5,z:w.z},now={x:w.x,y:w.y+.55,z:w.z};
 Object.assign(s.ball,{owner:-1,last:9,t:.5,flight:4,kind:'pass',vx:0,vy:13,vz:0,...now});
 return {s,d,q,prev,now};
}
test('Phase3 swept active arm contact causes the correct direct-free/penalty with persisted reason',()=>{
 for(const y of [40,8]){
  const {s,d,q,prev,now}=handScenario(y);assert(q.illegal);const hit=armContact(s,prev,now);assert(hit&&hit.by===d.id&&hit.illegal,hit);
  assert(collideFlight(s,prev));assert.equal(s.phase,'dead');assert.equal(s.next.team,0);assert.equal(s.next.reason,'handball');assert.equal(s.next.kind,y<16.5?'penalty':'free');
  assert(s.events.some(e=>e.type==='handball'));assert.equal(s.stat[1].foul,1);
  const old=G.newGame({us:0,them:1,len:3,seed:4}),saved=G.cleanGame(G.snap(old,s),P);assert.equal(saved.next.reason,'handball');
 }
});
test('Phase3 tucked/natural arm not classified deliberate; disjoint swept segments no hit',()=>{
 const {s,d,q,prev,now}=handScenario(40,false);assert(!q.illegal);const hit=armContact(s,prev,now);
 if(hit)assert(!hit.illegal);if(collideFlight(s,prev))assert.equal(s.stat[1].foul,0);assert(!s.events.some(e=>e.type==='handball'));
 const miss=segmentContact({x:0,y:0,z:0},{x:1,y:0,z:0},{x:0,y:2,z:0},{x:1,y:2,z:0});assert(Math.abs(miss.d-2)<1e-6);
});
test('Phase3 penalty keeper held on legal goal line and attackers at least 1m away from wall',()=>{
 for(const team of [0,1]){
  const s=fresh(),y=team?94:11;
  place(s,{kind:'penalty',team,x:0,y});const g=s.p[team?0:11];assert.equal(g.y,team?105:0);
  for(let i=0;i<40;i++)step(s,{mx:0,my:0});assert.equal(g.y,team?105:0);
 }
 const s=fresh();place(s,{kind:'free',team:0,x:2,y:21,direct:true});
 const a=s.p.find(p=>p.team===0&&p.id!==s.set.by&&p.slot),w=s.wall.points[1];Object.assign(a,{x:w.x,y:w.y});protectRestart(s);
 assert(Math.min(...s.wall.points.map(p=>Math.hypot(p.x-a.x,p.y-a.y)))>=1,'wall attacker overlap');
});
test('Phase3 non-deliberate spread is illegal body enlargement, but deliberate flag remains false',()=>{
 const {s,d}=handScenario(10);d.action={kind:'armSpread',t:.21,duration:.42,side:1};const q=armPose(d,1),w=q.wrist,prev={x:w.x,y:w.y-.5,z:w.z};Object.assign(s.ball,{x:w.x,y:w.y+.55,z:w.z});assert(q.illegal&&!q.deliberate);assert(collideFlight(s,prev));const e=s.events.find(x=>x.type==='handball');assert(e&&!e.deliberate);assert.equal(s.next.kind,'penalty');
});

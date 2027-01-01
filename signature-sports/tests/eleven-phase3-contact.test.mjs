import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createMatch,place,step,collideFlight} from '../core/eleven/match.mjs';
import {armPose,armContact,wallContact} from '../core/eleven/contact.mjs';
import {shoot,kick} from '../core/eleven/ball.mjs';
import {far} from '../core/eleven/pitch.mjs';
const read=p=>JSON.parse(fs.readFileSync(new URL('../data/eleven/'+p,import.meta.url)));
const T=read('tuning.json'),L=read('league.json').teams,ids=T.stats.map(s=>s.id);
const seat=r=>({name:r[0],h:r[3],no:r[10],r:Object.fromEntries(ids.map((id,i)=>[id,r[4+i]]))});
const game=()=>createMatch({squads:[L[0].players.slice(0,11).map(seat),L[1].players.slice(0,11).map(seat)],levels:[T.levels.normal,T.levels.normal],clock:180,seed:19},T);
function setup(y,kind='armBlock'){
 const s=game(),p=s.p[13];
 for(const q of s.p){q.x=-25;q.y=90;q.action=null;}
 Object.assign(p,{x:0,y,dir:{x:0,y:-1},action:kind?{kind,t:.21,duration:.42,side:1}:null});
 s.set=null;s.wall=null;s.ball.owner=-1;s.ball.last=9;s.ball.kind='lob';s.ball.flight=6;s.ball.t=.5;
 const q=armPose(p,1),z=(q.elbow.z+q.wrist.z)*.5,x=(q.elbow.x+q.wrist.x)*.5,cy=(q.elbow.y+q.wrist.y)*.5;
 const before={x,y:cy+.7,z};Object.assign(s.ball,{x,y:cy-.7,z,vx:0,vy:-22,vz:0});
 return {s,p,before,q};
}
test('extended deliberate arm: swept collision only, penalty/contact location, card and no random check',()=>{
 const {s,p,before,q}=setup(12.5);assert(q.illegal);assert.ok(armContact(s,before,s.ball)?.illegal);
 assert.ok(collideFlight(s,before));assert.equal(s.next.kind,'penalty');assert.equal(s.next.reason,'handball');assert.equal(s.stat[1].foul,1);assert.equal(s.stat[0].penalty,1);assert.ok(s.events.some(e=>e.type==='handball'&&e.by===p.id));
 const miss=setup(22);miss.before.x+=2;miss.s.ball.x+=2;assert.equal(armContact(miss.s,miss.before,miss.s.ball),null);assert.equal(collideFlight(miss.s,miss.before),false);assert.equal(miss.s.stat[1].foul,0);
});
test('natural/support posture is not an unlawful reach',()=>{
 const {s,p,before,q}=setup(22,null);assert.equal(q.illegal,false);
 before.x=s.ball.x=q.wrist.x+.06;before.z=s.ball.z=q.wrist.z;before.y=q.wrist.y+.5;s.ball.y=q.wrist.y-.5;
 const hit=armContact(s,before,s.ball);assert.ok(hit);assert.equal(hit.illegal,false);assert.ok(collideFlight(s,before));assert.equal(s.phase,'live');assert.equal(s.stat[1].foul,0);assert.ok(s.events.some(e=>e.type==='armContact'));
 p.action={kind:'tackle',t:.2,duration:.4,side:1};p.slide=.2;assert.equal(armPose(p,1).illegal,false);
});
test('unnaturally spread arm is penalized without pretending it was deliberate',()=>{
 const {s,p,before,q}=setup(14,'armSpread');assert(q.illegal);assert.equal(q.deliberate,false);assert.ok(collideFlight(s,before));assert.equal(s.next.kind,'penalty');assert.equal(p.yellow,0);assert.equal(s.events.find(e=>e.type==='handball').deliberate,false);
});
test('direct free kick wall at legal distance, stays until actual release; swept torso blocks shot',()=>{
 const s=game();place(s,{kind:'free',team:0,x:0,y:25,direct:true});const w=s.wall;assert.ok(w.ids.length>=3);
 for(const pos of w.points)assert.ok(Math.abs(far(pos,s.ball)-9.15)<.05);
 const who=s.p[s.ball.owner];for(let i=0;i<5;i++)step(s,{});
 for(const pos of w.points)assert.ok(Math.abs(far(s.p[pos.id],s.ball)-9.15)<.1);
 shoot(s,who,'good');assert.equal(s.wall.flight,s.ball.flight);
 const p=s.p[w.ids[1]];assert.equal(p.action.kind,'wallJump');p.action.t=.25;
 const previous={x:p.x,y:p.y+.5,z:1};Object.assign(s.ball,{x:p.x,y:p.y-.5,z:1,vx:0,vy:-20,vz:0});
 assert.ok(wallContact(s,previous,s.ball));assert.ok(collideFlight(s,previous));assert.ok(s.events.some(e=>e.type==='wallBlock'));assert.equal(s.ball.kind,'loose');assert.equal(s.shot?.blocked??true,true);
});
test('indirect kick, penalty, corner and distant kick do not form an illegal wall',()=>{
 for(const [kind,y,direct] of [['free',23,false],['penalty',11,true],['corner',.4,true],['free',45,true]]){const s=game();place(s,{kind,team:0,x:kind==='corner'?33:0,y,direct});assert.equal(s.wall,null);}
});
test('penalty goalkeeper stays on the goal line until the kick, attackers stay one metre from three-man wall',()=>{
 const s=game();place(s,{kind:'penalty',team:0,x:0,y:11,direct:true});for(let i=0;i<25;i++)step(s,{a:true});assert.equal(s.p[11].y,0);assert.equal(s.ball.owner,s.set.by);
 place(s,{kind:'free',team:0,x:0,y:24,direct:true});const p=s.p[7],w=s.wall.points[1];p.x=w.x;p.y=w.y;step(s,{});assert.equal(s.wall.ids.length,3);for(const q of s.wall.points)assert(far(p,q)>=.99);
});

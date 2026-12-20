'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const api={};
Function('globalThis',fs.readFileSync(process.env.XI_CORE||path.join(__dirname,'../sports/eleven/r17/core.js'),'utf8'))(api);
const E=api.SF11Core;
const tick=(s,frames=1)=>{for(let i=0;i<frames;i++)E.tick(s)};
const wait=(s,until,n=240)=>{for(let i=0;i<n&&!until();i++)tick(s);assert(until(),'wait timed out')};
function restart(kind,t,side,mode='friendly',autoHome=false){
 const s=E.create({seed:12,level:'hard',mode,autoHome});
 const f=s.field,corner=kind==='코너킥';
 if(corner&&!f.wall){
  // Natural restart: the defending side knocks the ball past its goal line.
  Object.assign(s.ball,{owner:null,x:t?.03:f.F-.03,y:side?f.H-3:3,z:.11,vx:t?-15:15,vy:0,vz:0,last:1-t,tag:null});
  s.restartGate=s.exempt=null;wait(s,()=>s.phase!=='live',24);
  assert.equal(s.phase,kind);
 }else{
  // Test the exact foul location and side without depending on a tackle RNG roll.
  const x=corner?(t?.7:f.F-.7):(t?f.F*.22:f.F*.78),y=corner?(side?f.H-.75:.75):f.Y+(side?4:-4);
  s.phase=kind;s.pause=E.dt*.5;s.pending={t,x,y};
 }
 wait(s,()=>s.phase==='live');
 return s;
}
let holds=0,cpuKicks=0,interceptions=0,saves=0,blocks=0;
for(const kind of ['코너킥','프리킥'])for(const side of [0,1])for(const cmd of ['pass','shot']){
 const s=restart(kind,0,side),p=s.p[s.ball.owner],enemy=s.byTeam[1][4],keeper=s.byTeam[1][0],spot=[p.x,p.y],time=s.play;
 // Full-pressure approach for 12 match-wall seconds, well beyond the CPU clock.
 E.setStick(s,side?1:-1,side?-1:1,true,false,true,true,true);
 for(let i=0;i<1440;i++){
  if(i%120===0){
   for(const q of [enemy,keeper])Object.assign(q,{x:p.x-.1,y:p.y,vx:6,vy:4});
   for(const invalid of ['tackle','slide','knockOn','skillDribble'])E.command(s,invalid);
  }
  tick(s);
  assert.equal(s.ball.owner,p.i);
  assert.deepEqual([p.x,p.y,s.ball.x,s.ball.y],spot.concat(spot));
  assert.deepEqual([s.ball.vx,s.ball.vy,s.ball.vz],[0,0,0]);
  assert.equal(s.play,time,'dead-ball wait is not deducted from match time');
  for(const q of s.byTeam[1])assert(Math.hypot(q.x-p.x,q.y-p.y)>=9.15,'no opponent inside the restart circle');
 }
 E.setStick(s,0,0);E.command(s,cmd,{x:0,y:0},cmd==='shot'?.24:.58);tick(s);
 assert.equal(s.ball.owner,null);assert.equal(s.ball.kicker,p.i);
 assert.equal(s.ball.tag,cmd);
 assert(s.ball.protect==null&&s.restartGate==null&&E.restartSpace(s)===null,'no after-kick immunity');
 assert(Math.hypot(s.ball.x-spot[0],s.ball.y-spot[1])>.5);
 const b=s.ball;
 const keeperShot=cmd==='shot'&&kind==='프리킥';
 const stat=cmd==='pass'?'intercepts':keeperShot?'saves':'blocks',rival=keeperShot?keeper:enemy;
 // Explicitly place a defender on the now-live trajectory. A corner shot
 // can be blocked by an outfielder; a central free kick can be saved.
 for(const q of s.p)Object.assign(q,{x:8+q.i*.5,y:side?3:s.field.H-3,vx:0,vy:0});
 if(keeperShot)wait(s,()=>b.x>s.field.F-15.5,76);
 else tick(s,24);
 Object.assign(rival,{x:b.x+b.vx*E.dt,y:b.y+b.vy*E.dt,wait:0});
 const prior=s.stats[1][stat];
 wait(s,()=>s.stats[1][stat]>prior,30);
 if(stat==='saves')saves++;else if(stat==='blocks')blocks++;else interceptions++;
 holds++;
}
for(const kind of ['코너킥','프리킥'])for(const side of [0,1])for(const t of [0,1])for(const half of [1,2]){
 const s=restart(kind,t,side,'friendly',t===0),r=s.restartGate,p=s.p[r.i];
 s.half=half;
 const opponent=s.byTeam[1-t][4];Object.assign(opponent,{x:p.x,y:p.y,vx:8,vy:6});
 if(t===1){s.selected=opponent.i;E.setStick(s,0,0,true,false,true,true,true);E.command(s,'hardTackle')}
 tick(s,60);assert.equal(s.ball.owner,p.i);
 assert.equal(s.ball.x,r.x);assert.equal(s.ball.y,r.y);
 assert(Math.hypot(opponent.x-p.x,opponent.y-p.y)>=9.15);
 wait(s,()=>s.ball.owner===null&&s.restartGate===null);
 assert.equal(s.ball.kicker,p.i);assert.equal(s.ball.last,t);
 assert(!s.ball.protect);cpuKicks++;
}
const street=restart('프리킥',0,1,'street');
const p=street.p[street.ball.owner],q=street.byTeam[1][2];q.x=p.x;q.y=p.y;
tick(street,240);assert.equal(street.ball.owner,p.i);
assert(Math.hypot(q.x-p.x,q.y-p.y)>=3.2);
E.command(street,'pass');tick(street);assert.equal(street.ball.owner,null);
console.log(JSON.stringify({homeHolds:holds,cpuKicks,legalInterceptions:interceptions,legalKeeperSaves:saves,legalCornerBlocks:blocks,smallCourtGuard:true}));

'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
function load(name,key){const c={};Function('globalThis',fs.readFileSync(name,'utf8'))(c);return c[key]}
const game=path.join(__dirname,'../sports/eleven/r17');
const E=load(process.env.XI_CORE||path.join(game,'core.js'),'SF11Core');
const I=load(path.join(game,'input.js'),'SF11Input');
const tick=(s,n)=>{for(let i=0;i<n;i++)E.tick(s,E.dt)};
function restart(kind,seed=12){
 const s=E.create({seed});s.phase=kind;s.pause=E.dt*.5;s.pending={t:0,x:kind==='골킥'?5.5:47,y:kind==='골킥'?34:.7};tick(s,1);
 assert(E.setPiece(s));return s;
}
function short(kind,seed=12){
 const s=restart(kind,seed);
 E.command(s,'restartShort',{},.53);tick(s,1);assert.equal(s.last.kind,'setPass');assert.equal(s.ball.owner,null);
 const receiver=s.ball.target;for(let i=0;i<200&&s.ball.owner==null&&s.phase==='live';i++)tick(s,1);
 return{controlled:s.ball.owner===receiver,logged:s.log.some(q=>q.kind==='restartControl'),settle:s.p[receiver].settleUntil??0};
}
const samples={shortGoal:short('골킥'),shortThrow:short('스로인')};
for(const [label,k] of [['goal','골킥'],['throw','스로인']]){
 let headers=0,contests=0,secured=0,initialLoose=0,opposition=0;
 for(let seed=1;seed<=48;seed++){
  const s=restart(k,seed);
  E.command(s,'restartLong',{},.62);tick(s,1);assert.equal(s.last.kind,'setAir');
  let owner=null;
  for(let n=0;n<650&&s.phase==='live';n++){
   tick(s,1);
   if(s.last.kind==='setHeader'&&owner===null&&s.ball.second){headers++;initialLoose+=+(s.ball.owner===null);contests+=+s.ball.second.contested;owner=s.ball.last}
   if(owner!==null&&s.last.kind==='secondBall'){secured++;opposition+=+(s.ball.owner!=null&&s.p[s.ball.owner].t!==owner);break}
  }
 }
 samples[label]={headers,contests,secured,initialLoose,opposition};
 assert.ok(headers>0&&secured>0);assert.equal(headers,initialLoose);
}
const s=E.create();const center=s.field.F/2;
s.p[11].x=center+.25;s.p[11].y=s.field.Y;tick(s,4);
assert(Math.hypot(s.p[11].x-center,s.p[11].y-34)>=9.15);
const g=restart('골킥');
g.p[11].x=5;g.p[11].y=34;tick(g,30);
assert(g.p[11].x>=16.5||Math.abs(g.p[11].y-34)>=20.16);
assert.equal(g.ball.owner,0);
const protections={goal:[0,0],kickoff:[0,0]};
for(let seed=1;seed<=200;seed++){
 const r=restart('골킥',seed);
 E.command(r,'restartShort');tick(r,1);protections.goal[+r.ball.protect.cut]++;
 const k=E.create({seed});E.command(k,'pass');tick(k,1);protections.kickoff[+k.ball.protect.cut]++;
}
for(const count of Object.values(protections))assert(count[0]>=80&&count[0]<=120);
samples.protections=protections;
const t=E.create({seed:7}),p=t.p[t.selected];E.setStick(t,1,0,true);tick(t,82);
const entry=p.vx,x=p.x;assert(entry>6);
E.setStick(t,0,1,true);tick(t,1);
const plant=p.plantFoot&&{...p.plantFoot};
tick(t,11);
if(!process.env.XI_CORE){
 assert(plant&&Number.isFinite(plant.x)&&Number.isFinite(plant.y));
 assert.deepEqual(p.plantFoot,plant,'the chosen sole stays fixed in world space while braking');
}

samples.turn={entry,forwardTravel:p.x-x,sideSpeed:p.vy,angle:Math.atan2(p.fy,p.fx),plant:!!p.plantUntil};
if(!process.env.XI_CORE){
 for(const q of [samples.shortGoal,samples.shortThrow])assert(q.controlled&&q.logged&&q.settle>0);
 assert(samples.turn.plant&&samples.turn.sideSpeed<1&&samples.turn.angle<.8);
}
assert.equal(I.touchIntent('pass','attack',220,0,-40,false,false,'up',100),'mobileLob');
assert.equal(I.touchIntent('pass','attack',220,0,40,false,false,'down',100),'through');
assert.equal(I.touchIntent('pass','attack',160,0,40,false,false,'down',30),null);
assert.equal(I.touchIntent('shot','attack',260,0,40,false,false,'down',100),'finesse');
assert.equal(I.touchIntent('shot','attack',260,0,-40,false,false,'up',100),'chip');
assert.equal(I.comboIntent(100,130),'skillDribble');assert.equal(I.comboIntent(100,420),'knockOn');
console.log(JSON.stringify(samples,null,2));

import assert from 'node:assert/strict';
import {Five,dist} from '../sports/five/r42/engine.mjs';
import {MatchPresentation,STEP} from '../sports/five/r42/presentation.mjs';
const roster=Array.from({length:5},(_,i)=>({name:'Player '+i,id:i}));
const newGame=(options={})=>new Five([roster,roster],{autoplay:true,rng:()=>.54,...options});
const launched=(g,made=false)=>{
 const p=g.own();Object.assign(p,{x:660,y:275});
 for(const q of g.players.filter(q=>q!==p)){q.x=q.t?535-q.i*20:640-q.i*30;q.y=100+q.i*61;}
 g.flight={kind:'shot',t:g.t,i:p.i,made,a:{x:p.x,y:p.y},b:g.hoop(g.t),at:0,d:.64,points:3,z1:63};
 return p;
};
{
 const g=newGame(),p=launched(g);
 const high=g.team(0)[4];high.rating.rebound=94;const noFlight=g.aiGoal(high,p,null,p.x);
 assert.deepEqual(g.aiGoal(high,p,g.flight,p.x),noFlight,'not using hidden result to send crashers before rim contact');
 while(g.flight.kind==='shot')g.tick(STEP);
 assert.equal(g.flight.kind,'rebound');
 assert.equal(new Set(g.players.map(q=>JSON.stringify(g.aiGoal(q,p,g.flight,p.x)[0]))).size,10,'no pile-up target at rebound start');
 let d,loose=false;
 while(g.flight&&g.tx<5){
   const b=g.fpos(),f=g.flight;loose||=!!f.loose;g.tick(STEP);
   if(!g.flight)d=dist(b,g.own());
 }
 assert.ok(loose,'nobody got to the initial airborne carom, so the ball stayed loose');
 assert.ok(d<25,'rebound claimant must get to the ball');
 assert.equal(g.box[0].reb+g.box[1].reb,1);
 assert.ok(dist(g.gather.ball,g.fpos())<.001,'capture continues from the actual ball position');
 console.log('Loose miss collected',d.toFixed(2),'units from ball at',g.tx.toFixed(3),'s');
}
{
 const g=newGame(),p=launched(g);
 for(const q of g.players.filter(q=>q!==p)){q.x=650-q.i*30;q.y=q.t?410:56;}
 const target=g.team(1)[0],rim=g.hoop(0);
 g.rebound(g.flight);
 const spot=g.flight.b;
 Object.assign(target,spot);
 Object.assign(g.team(1)[1],{x:spot.x-115,y:spot.y+27});
 g.flight.board={crash:g.team(0)[1],board:target,box:g.team(1)[2]};
 const boxGoal=g.aiGoal(g.team(1)[2],p,g.flight,p.x);assert.notDeepEqual(boxGoal[0],spot);
 while(g.flight&&g.tx<3)g.tick(STEP);
 assert.equal(g.t,1,'defensive rebound');
 const catchAt=g.tx;
 assert.ok(g.outlet);
 while(!g.flight&&g.tx<catchAt+.7)g.tick(STEP);
 assert.equal(g.flight?.kind,'pass','defensive board is followed by an available outlet');
 assert.notEqual(g.flight?.to,target.i);
 assert.ok(g.tx-catchAt>=.24);assert.match(g.msg,/아웃렛 패스/);
 console.log('Defensive board → outlet after', (g.tx-catchAt).toFixed(3),'s');
}
{
 const g=newGame(),stage=new MatchPresentation();launched(g,true);
 while(!stage.notice)stage.advance(g,STEP,1,{});
 const time=g.time, at=g.tx;
 assert.deepEqual(g.score,[3,0]);
 assert.equal(g.flight.kind,'net');
 stage.advance(g,.93,1,{});
 assert.equal(g.flight.kind,'net','present the basket before inbound');
 assert.equal(g.time,time);assert.equal(g.t,0);
 for(let i=0;i<48&&!g.inbound;i++)stage.advance(g,STEP,1,{});
 assert.ok(g.inbound);assert.equal(g.t,1);
 assert.equal(g.time,time);
 assert.equal(g.box[0].pts,3);
 assert.equal(g.box[0].reb,0);
 const before=g.tx;
 for(let i=0;i<480&&g.inbound;i++)stage.advance(g,STEP,1,{});
 assert.equal(g.inbound,null);assert.ok(g.time<=time);assert.ok(g.tx>before);
 console.log('Goal → stopped-clock score pause → inbound catch, net started at',at.toFixed(3));
}
{
 for(const [style,count] of [['nba',20],['street',20]]){
   let totals=[0,0,0];
   for(let seed=1;seed<=count;seed++){
     let n=seed,rng=()=>((n=(Math.imul(1664525,n)+1013904223)>>>0)/2**32);
     const g=newGame({rng,mode:style,duration:24});
     let frames=0;
     while(!g.over&&frames++<22000){
       g.tick(STEP);
       if(g.flight?.kind==='rebound')assert.ok(g.flight.at<5,'no stuck rebound');
       assert.ok(g.players.every(p=>Number.isFinite(p.x+p.y+p.vx+p.vy)));
     }
     assert.ok(g.over);
     for(let i=0;i<2;i++){
       assert.equal(g.box[i].pts,g.score[i]);
       assert.ok(g.box[i].orb<=g.box[i].reb);
     }
     totals[0]+=g.score[0]+g.score[1];totals[1]+=g.box[0].reb+g.box[1].reb;totals[2]+=g.analytics.passes[0]+g.analytics.passes[1];
   }
   console.log(style,count,'full matches; points/boards/passes',totals.join('/'));
 }
}

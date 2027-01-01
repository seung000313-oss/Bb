import assert from 'node:assert/strict';
import test from 'node:test';
import {createPlay,step,DT,stealChanceFor,bestPassTarget,passOutlook,outlook,ballPos} from '../core/five/play.mjs';
import {createClutch,makePlay,commit,cleanClutch} from '../core/five/clutch.mjs';
import {passAt,passTime} from '../core/five/shot.mjs';
import {fiveData,flat,squad,loadPack} from './helpers.mjs';
import {newGame,open,commit as endGame} from '../core/five/game.mjs';
import {periodInbound} from '../core/five/fullcourt.mjs';
const data=fiveData(),T=data.tuning;
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const basic=(side,seed=15)=>createPlay({side,scene:{off:[[0,5],[-6,3],[6,3],[-5,10],[5,10]],clock:12},off:Array(5).fill(flat(76)),def:Array(5).fill(flat(76)),seed},T);
const moment=(id,seed=12)=>{
 let c=createClutch({seed,diff:0,scenes:[id]});
 if(id.startsWith('d-'))c=commit(c,{pts:0,kind:'clock',by:0});
 return {c,s:makePlay(c,squad(76),data)};
};
test('user reach versus CPU reach: only nearby, cooldown/recovery preserved, skill sensitivity',()=>{
 const h=basic('off'),d=basic('def');
 for(const s of [h,d])Object.assign(s.def[0],{x:0,y:4.05});
 const user=stealChanceFor(d,d.def[0],d.off[0]),cpu=stealChanceFor(h,h.def[0],h.off[0]);
 assert(user>.20&&cpu<.05);
 d.off[0].burst=1;assert(stealChanceFor(d,d.def[0],d.off[0])>user);
 d.def[0].x=5;assert.equal(stealChanceFor(d,d.def[0],d.off[0]),0);
 step(d,{steal:true});assert(d.def[0].stealCool>0&&d.def[0].stun>0);
});
test('hold body-up closes lane smoothly without teleport or automatic steal',()=>{
 const a=basic('def'),b=basic('def');
 for(const s of [a,b]){Object.assign(s.def[0],{x:2.1,y:3.8});s.ai.wait=99;}
 let last={...b.def[0]};
 for(let n=0;n<25;n++){
  step(a,{});step(b,{guard:true});
  assert(gap(b.def[0],last)<.16);last={...b.def[0]};
 }
 assert(gap(b.def[0],b.off[0])<gap(a.def[0],a.off[0]));
 assert.equal(b.out,null);assert.equal(b.def[0].reachIntent,0);
});
test('all designed actions offer actual open shot, clear pass and nearby opponent',()=>{
 for(const id of ['iso','wing','late']){const {s}=moment(id);assert.equal(s.objective,'shot');assert.equal(outlook(s).contest,0);assert(s.clock<=5.2);}
 for(const id of ['pick','kick','corner'])for(let seed=1;seed<20;seed++){
  const {s}=moment(id,seed);assert.equal(s.objective,'pass');assert(passOutlook(s,s.goalMate).open);assert.equal(bestPassTarget(s),s.goalMate);
  step(s,{pass:s.goalMate});
  while(!s.out&&s.t<10)step(s,{});
  assert(s.out?.objectiveSuccess&&s.out.by===s.goalMate&&s.out.zone);assert(s.out.pts===0||s.out.pts===2);
 }
 for(const id of ['d-top','d-wing','d-post','d-fast','d-late','d-corner']){
  const {s}=moment(id);assert.equal(s.objective,'defense');assert(gap(s.off[0],s.def[0])<1.3);assert(s.clock<6);
 }
});
test('open pass opportunity persists through initial decision time against elite defenders',()=>{
 const s=makePlay(createClutch({seed:4,diff:0,scenes:['kick']}),squad(76,95),data);
 for(let i=0;i<45;i++)step(s,{});
 assert(passOutlook(s,s.goalMate).open);
 for(let i=0;i<90;i++)step(s,{});
 assert(!passOutlook(s,s.goalMate).open,'the lane is not artificially open forever');
});
test('goal pass is not extra score, wrong target/idle fail and save remains valid',()=>{
 const {c,s}=moment('pick');step(s,{pass:s.goalMate===1?2:1});while(!s.out&&s.t<10)step(s,{});
 assert.equal(s.out.objectiveSuccess,false);
 const saved=commit(c,s.out);assert.deepEqual(cleanClutch(JSON.parse(JSON.stringify(saved)),data),saved);
 const idle=moment('iso').s;while(!idle.out)step(idle,{});assert.equal(idle.out.objectiveSuccess,false);
});
test('pass swipe styles change actual path, duration and physics',()=>{
 for(const style of ['chest','bounce','lob']){
  const {s}=moment('kick');step(s,{pass:s.goalMate,passStyle:style});assert.equal(s.pass.style,style);
  const mid=passAt(s.pass,passTime(s.pass)*.5);
  if(style==='bounce')assert(mid.z<.2);
  else if(style==='lob')assert(mid.z>3.1);
  else assert(mid.z>1.5&&mid.z<2);
 }
});
test('3s dead-ball inbound yields space and pass before 5s, clock remains stopped',()=>{
 const pack=loadPack(),m=newGame({us:0,them:1,len:1,seed:7},pack);
 m.poss=0;m.court=periodInbound(m.line,0);m.tipPending=false;
 const s=open(m,pack);let spaced=false,readyAt;
 for(let i=0;i<1500&&!s.out&&!s.inboundPass;i++){
  step(s,{});
  if(s.restart?.phase==='ready'&&readyAt===undefined)readyAt=s.t;
  if(s.events.some(e=>e.type==='inboundReset'))spaced=true;
 }
 assert(spaced);assert(s.inboundPass);assert(s.t-readyAt<4.2);assert.equal(s.gameUsed,0);
 assert(s.pass && s.pass.cut===-1);
});

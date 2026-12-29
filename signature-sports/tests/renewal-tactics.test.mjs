import test from 'node:test';
import assert from 'node:assert/strict';
import { fiveData, elevenData, side11, flat, loadPack } from './helpers.mjs';
import { createPlay, step as step5 } from '../core/five/play.mjs';
import { tacticalState, tacticalOffense, tacticalScreen, tacticalDefense, tacticalRoute } from '../core/five/tactics.mjs';
import { open, newGame, commit } from '../core/five/game.mjs';
import { worldY } from '../core/five/fullcourt.mjs';
import { createMatch, step as step11, place } from '../core/eleven/match.mjs';
import { decide, plan } from '../core/eleven/ai.mjs';
import { keeperCanSweep, keeperTarget, tacticalContext, defensePlan, attackingRunPlan } from '../core/eleven/tactics.mjs';
import { ahead, far, goalOf } from '../core/eleven/pitch.mjs';
import { makeRng } from '../core/rng.mjs';
const T5=fiveData().tuning,T11=elevenData().tuning;
const s5=({team=true,transition=false}={})=>createPlay({side:'off',scene:{off:[[0,7],[-5,7],[5,7],[-3,4],[3,4]],moves:[],transition,clock:24},off:Array.from({length:5},(_,k)=>({...flat(80,185+k*5),key:k})),def:Array.from({length:5},(_,k)=>({...flat(75),key:k})),team,seed:6,eff:{}},T5);
const zero={mx:0,my:0,shoot:false,move:false,jump:false,steal:false};
test('Five: screen approach, stationary hold and roll, slowdown requires physical contact',()=>{
  const s=s5(),q=tacticalState(s);assert.equal(q.kind,'pick');const i=s.off.findIndex(p=>p.key===q.screen);
  const a=s.off[i],d=s.def[0];let p=tacticalOffense(s,i,{x:a.x,y:a.y});
  Object.assign(a,{x:p.x,y:p.y,vx:0,vy:0});s.t+=.1;assert.equal(tacticalState(s).phase,'set');
  const held=tacticalOffense(s,i,p);assert.equal(held.v,0);
  Object.assign(d,{x:held.x+.1,y:held.y+.1});assert(tacticalScreen(s,d)<1);
  d.x+=4;assert.equal(tacticalScreen(s,d),1); d.x=held.x+.1;
  a.vx=2;assert.equal(tacticalScreen(s,d),1);a.vx=0;
  s.t+=1.1;assert.equal(tacticalState(s).phase,'roll');const roll=tacticalOffense(s,i,p);assert(roll.y<held.y-1);
});
test('Five: a high-handle scorer gets isolation with a cleared driving lane',()=>{
  const s=s5();s.off[0].r={...s.off[0].r,handle:96,finish:87};s.def[0].r={...s.def[0].r,defense:70};
  assert.equal(tacticalState(s).kind,'isolation');const q=tacticalOffense(s,3,{x:.2,y:5.7});assert(Math.abs(q.x)>3);
});
test('Five: help rotation leaves helper assignments distinct and does not alter clutch',()=>{
  const s=s5(),q=tacticalState(s);q.phase='roll';q.at=s.t;s.helper=1;s.t+=.1;
  const q2=tacticalState(s);assert(q2.rotation>1);const d=s.def[q2.rotation],z=tacticalDefense(s,q2.rotation,{x:d.x,y:d.y});
  assert(far(z,s.off[1])<far(d,s.off[1]));
  const clutch=s5({team:false});assert.equal(tacticalState(clutch),null);
  const p={x:1,y:4};assert.deepEqual(tacticalOffense(clutch,1,p),p);
});
test('Five: actual steal/defensive rebound create full-court transition with two wide lanes and drive',()=>{
  const P=loadPack();
  for(const kind of ['steal','miss']){
    const m={...newGame({us:0,them:1,seed:4},P),poss:kind==='steal'?1:0,tipPending:false},prior=open(m,P);
    // Set up the previous possession in the half-court being defended. A fabricated m.last
    // alone cannot now establish court/ball state, grounds for an inbound, or a transition.
    for(let i=0;i<5;i++){Object.assign(prior.off[i],{x:i?i%2?3.8:-3.8:0,y:i?6+i*.5:5,vx:0,vy:0});Object.assign(prior.def[i],{x:i?i%2?4.5:-4.5:.45,y:i?5+i*.5:5,vx:0,vy:0});}
    prior.frontEstablished=true;
    if(kind==='steal'){prior.rng.chance=()=>true;step5(prior,{...zero,steal:true});}
    else{prior.rng.chance=()=>false;step5(prior,{...zero,shoot:true});for(let i=0;i<40;i++)step5(prior,{...zero,shoot:true});for(let i=0;i<240&&!prior.out;i++)step5(prior,zero);}
    assert.equal(prior.out?.kind,kind);assert.equal(prior.out.court.restart,'live');assert.equal(prior.out.court.team,1-m.poss);
    const n=commit(m,prior.out,prior.gameUsed,P),s=open(n,P);assert.equal(s.scene.transition,true);assert.equal(tacticalState(s).kind,'transition');
    for(const a of [...s.off,...s.def]){const team=a.team?1-s.attackTeam:s.attackTeam,p=n.court.teams[team].find(q=>q.key===a.key);assert.equal(a.x,p.x);assert(Math.abs(worldY(s.attackTeam,a.y)-p.y)<1e-8);}
    const l=tacticalOffense(s,1,{x:0,y:0}),r=tacticalOffense(s,2,{x:0,y:0});
    assert(l.x*r.x<0&&Math.abs(l.x-r.x)>8&&l.y<s.off[0].y);assert(tacticalRoute(s).my<0);
    const y1=s.off[1].y,y2=s.off[2].y;
    for(let i=0;i<90&&!s.out;i++)step5(s,{...zero,my:-1});
    assert(s.off[1].y<y1-1&&s.off[2].y<y2-1,'transition lanes did not advance');
  }
});
const s11=()=>createMatch({squads:[side11(78),side11(78)],levels:[T11.levels.normal,T11.levels.normal],kickoff:0,clock:60,seed:15},T11);
test('Eleven: onside wide runs, pivot and defensive anchor are distinct',()=>{
  const s=s11();place(s,{kind:'free',team:0,x:-12,y:46});s.set=null;s.fresh=false;s.line[0]=20;plan(s);
  const a=s.p.slice(1,11).filter(p=>p.id!==s.ball.owner);
  const roles=a.map(p=>p.go.role);assert(roles.includes('anchor')&&roles.includes('pivot')&&roles.includes('penetrate'));
  assert.equal(roles.filter(x=>x==='penetrate').length,1);
  for(const p of a.filter(p=>p.slot>=6)){assert(ahead(0,p.go.y)>=s.line[0]+1);}
  assert(s.p[8].go.x<0&&s.p[10].go.x>0);
});
test('Eleven: favorable high line gives central/far-side pair, but pressure or missing anchors prevents second run',()=>{
  const s=s11();place(s,{kind:'free',team:0,x:10,y:52});s.set=null;s.fresh=false;s.line[0]=37;
  const p=s.p[6];s.ball.owner=p.id;Object.assign(p,{x:10,y:52});
  for(const q of s.p.slice(11)){q.x=-28;q.y=37;}
  for(const i of [2,3,5])Object.assign(s.p[i],{x:i===2?-9:i===3?12:6,y:65});
  Object.assign(s.p[7],{x:12,y:60});Object.assign(s.p[9],{x:3,y:45});Object.assign(s.p[8],{x:-24,y:45});
  const ctx={own:p,transition:false};
  assert.deepEqual(attackingRunPlan(s,0,ctx),{first:9,second:8});
  plan(s);assert.equal(s.p[9].go.role,'penetrate');assert.equal(s.p[8].go.role,'penetrate-second');
  assert(Math.abs(s.p[9].go.x-s.p[8].go.x)>15);
  assert(ahead(0,s.p[9].go.y)>=38.4&&ahead(0,s.p[8].go.y)>=39.25);
  assert.equal(s.p[2].go.role,'anchor');assert.equal(s.p[3].go.role,'anchor');assert.equal(s.p[5].go.role,'pivot');
  s.p[13].x=10.9;s.p[13].y=52;assert.equal(attackingRunPlan(s,0,ctx).second,-1);
  s.p[13].x=-28;s.p[13].y=37;s.p[2].y=s.p[3].y=46;assert.equal(attackingRunPlan(s,0,ctx).second,-1);
});
test('Eleven: near ball press and cover, paired centrebacks remain compact',()=>{
  const s=s11();place(s,{kind:'free',team:0,x:3,y:24});s.set=null;
  const p=s.p[s.ball.owner];s.p[14].x=p.x+2;s.p[14].y=p.y+3;s.p[15].x=p.x+3;s.p[15].y=p.y+5;plan(s);
  const d=s.p.slice(12).map(x=>x.go);assert.equal(d.filter(x=>x.role==='press').length,1);assert.equal(d.filter(x=>x.role==='cover').length,1);
  const prep=defensePlan(s,1,p,{own:p,transition:false});assert(prep.first!==prep.second);
});
test('Eleven: distant second ball sends keeper back; only reachable claims permitted',()=>{
  const s=s11(),p=s.p[0];Object.assign(s.ball,{owner:-1,kind:'loose',last:10,x:20,y:50,vx:0,vy:-2});
  p.x=4;p.y=95;plan(s);assert.notEqual(s.chase[0],0);assert.equal(p.go.role,'keeper');assert(p.go.y>100);
  assert(!keeperCanSweep(s,p,{x:20,y:50,t:1}));
  Object.assign(s.ball,{x:0,y:100,vx:0,vy:0});p.x=0;p.y=103;
  for(const q of s.p.slice(11))q.y=50;
  assert(keeperCanSweep(s,p,{x:0,y:100,t:.45}));
});
test('Eleven: every restart chooses pass/cross or legal shot',()=>{
  for (const kind of ['kickoff','throw','goalkick','corner','free','penalty']){
    const s=s11();place(s,{kind,team:0,x:kind==='corner'?33:0,y:kind==='penalty'?11:kind==='goalkick'?100:38});
    const p=s.p[s.ball.owner],d=decide(s,p,T11.levels.normal,makeRng(3));s.t=s.set.until+.3;const later=decide(s,p,T11.levels.normal,makeRng(3));assert(['shoot','pass','cross'].includes(later.kind),kind+' timeout');assert(['shoot','pass','cross'].includes(d.kind),kind);if(kind==='penalty')assert.equal(d.kind,'shoot');
    for(let i=0;i<180&&s.phase==='live';i++)step11(s,null);
    assert(s.ball.owner!==p.id||s.stat[0].pass>0||s.stat[0].shots>0||s.phase==='dead',kind);
  }
});
test('Eleven: long match gives up marginal shot, keeps high-quality shots and compacts defensive line',()=>{
  const decisionAt=(y,kx)=>{
    const s=s11();place(s,{kind:'free',team:0,x:0,y});s.set=null;
    const p=s.p[s.ball.owner];
    for(const q of s.p)if(q!==p&&q.slot){q.x=q.team?-30:30;q.y=95;}
    s.p[11].x=kx;s.p[11].y=2;
    const rng={normal:()=>0,chance:()=>false};
    s.longBuild=0;const short=decide(s,p,T11.levels.normal,rng);s.longBuild=1;const long=decide(s,p,T11.levels.normal,rng);
    return [short.kind,long.kind];
  };
  // Compare the full near-threshold range instead of a stale single integer distance:
  // upgraded GK reflex/reaction lowers the xG at 20m but the long-mode rule must still
  // reject at least one marginal shot accepted in short mode, never add a worse shot.
  const decisions=Array.from({length:141},(_,i)=>decisionAt(8+i*.1,1));
  assert(decisions.some(([short,long])=>short==='shoot'&&long==='run'));
  assert(decisions.every(([short,long])=>long!=='shoot'||short==='shoot'));
  assert.deepEqual(decisionAt(8,0),['shoot','shoot']);
  assert.deepEqual(decisionAt(22,1),['run','run']);
  const s=s11();place(s,{kind:'free',team:0,x:0,y:49});s.set=null;
  const p=s.p[s.ball.owner];
  s.longBuild=0;const short=defensePlan(s,1,p,{own:p,transition:false});
  s.longBuild=1;const long=defensePlan(s,1,p,{own:p,transition:false});assert(long.line<short.line);
});

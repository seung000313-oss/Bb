import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPack } from './helpers.mjs';
import { observerPossession, boardPoint } from '../app/court/spectator.mjs';
import { newManager, managerAct, managerMatchContext } from '../core/manager/season.mjs';
import { cleanManager } from '../core/save.mjs';
import { commit, resume } from '../core/five/game.mjs';

test('Five coach tactics persist through ordinary save and live tactical update; old saves unchanged',()=>{
  const p=loadPack(),m=newManager(15,0,p,{competitions:false});
  assert.deepEqual(cleanManager(m,p),m);
  const chosen=managerAct(m,{type:'tactic',offense:'five-out',defense:'zone-23'},p);
  assert.equal(chosen.tactic.offense,'five-out');assert.equal(chosen.tactic.defense,'zone-23');
  assert.deepEqual(cleanManager(chosen,p),chosen);
  const live=managerAct(chosen,{type:'startMatch'},p),ctx=managerMatchContext(live,p);
  assert.equal(ctx.pack.managerTactic.defense,'zone-23');
  const next=managerAct(live,{type:'matchTactics',expected:ctx.expected,line:ctx.game.line[0],tactic:{...ctx.tactic,offense:'four-out',defense:'zone-32'}},p);
  assert.equal(managerMatchContext(cleanManager(next,p),p).pack.managerTactic.offense,'four-out');
  assert.equal(managerAct(next,{type:'matchTactics',expected:ctx.expected,tactic:{...ctx.tactic,defense:'bogus'}},p),next);
});
test('board mirrors only court length on possession change',()=>{
  assert.deepEqual(boardPoint({attackTeam:0},{x:2,y:4,z:1}),{x:4,y:9.5,z:1});
  assert.deepEqual(boardPoint({attackTeam:1},{x:2,y:4,z:1}),{x:24,y:9.5,z:1});
});
test('observer performs genuine possessions, same results given same seed and manager checkpoints accepted',()=>{
  const p=loadPack();let m=newManager(77,1,p,{competitions:false});
  m=managerAct(m,{type:'tactic',offense:'five-out',defense:'zone-32'},p);
  m=managerAct(m,{type:'startMatch'},p);
  const initial=managerMatchContext(m,p),duplicate=observerPossession(initial.game,initial.pack);
  let ctx=initial,game=ctx.game,points=0,transitions=0;
  for(let i=0;i<35;i++){
    const ob=observerPossession(game,ctx.pack),start=ob.s.attackTeam;let out=null;
    for(let ticks=0;ticks<4000&&!out;ticks++){out=ob.tick();if(i===0)duplicate.tick();}
    assert(out,'real possession must resolve');
    if(i===0)assert.deepEqual(duplicate.s.out,out);
    const next=commit(game,out,ob.s.gameUsed,ctx.pack);
    m=managerAct(m,{type:'saveMatch',expected:ctx.expected,game:next},p);assert.equal(m.live.game.turn,next.turn);
    points+=out.pts;transitions+=+(start!==next.poss);
    ctx=managerMatchContext(m,p);game=resume(ctx.game);
  }
  assert(points>0 && transitions>10);assert.deepEqual(cleanManager(m,p),m);
  assert.equal(Object.values(m.live.game.pl).reduce((sum,row)=>sum+row[0],0),m.live.game.score[0]+m.live.game.score[1]);
});
test('one regulation game via board engine completes and enters season records exactly once',()=>{
  const p=loadPack();let m=newManager(83,0,p,{competitions:false});
  m=managerAct(m,{type:'tactic',offense:'five-out',defense:'zone-23'},p);m=managerAct(m,{type:'startMatch'},p);
  const ctx=managerMatchContext(m,p);let game=ctx.game;
  for(let i=0;i<700&&game.phase!=='over';i++){
    if(game.phase==='break')game=resume(game);
    const ob=observerPossession(game,ctx.pack);let out;
    for(let n=0;n<4000&&!out;n++)out=ob.tick();
    assert(out,'possession must settle');game=commit(game,out,ob.s.gameUsed,ctx.pack);
  }
  assert.equal(game.phase,'over');assert(game.part>=3);
  const a={type:'played',expected:ctx.expected,game},next=managerAct(m,a,p);
  assert.notEqual(next,m);assert.equal(next.live,undefined);
  assert.deepEqual(next.results.find(r=>r.played)?.score,ctx.fixture.home===game.us?game.score:[game.score[1],game.score[0]]);
  assert.equal(managerAct(next,a,p),next);
});
test('observer box-score uses committed player identity and actual fatigue',async()=>{
  const {observerStats}=await import('../app/court/spectator.mjs');
  const m={pl:{'0-7':[9,3,4,1,2,3,8,1,2,2,2,2],'1-7':[4,7,1]},minutes:{'0-7':373.2},energy:[[1,1,1,1,1,1,1,.72],[1,1,1,1,1,1,1,.93]]};
  assert.deepEqual(observerStats(m,0,7),{pts:9,reb:3,ast:4,stl:1,blk:2,fgm:3,fga:8,pf:2,seconds:373.2,energy:72});
  assert.equal(observerStats(m,1,7).pts,4);
  assert.equal(observerStats(m,1,8).pts,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { sportStatus } from '../app/sport-status.mjs';
import { newCareer, act } from '../core/career/flow.mjs';
import { newManager, managerAct } from '../core/manager/season.mjs';
import { myOvr } from '../core/career/season.mjs';
import { loadPack,loadEleven,FORM,FORM11 } from './helpers.mjs';
for(const [pack,form] of [[loadPack(),FORM],[loadEleven(),FORM11]]) {
 test(pack.id+' status from actual career/manager state, no mutation',()=>{
  const id=pack.id,c=newCareer(14,form,pack),m=newManager(9,0,pack,{calendar:'virtual'});
  assert.deepEqual(sportStatus({careers:{},managers:{}},pack),{career:null,manager:null});
  const save={careers:{[id]:c},managers:{[id]:m}},before=JSON.stringify(save);
  let status=sportStatus(save,pack);
  assert.match(status.career.headline,new RegExp(form.name));
  assert.match(status.career.detail,new RegExp('OVR '+Math.round(myOvr(c,pack))));
  assert.equal(status.manager.headline,pack.teams[0].name);
  assert.match(status.manager.extra,/0승/);assert.equal(JSON.stringify(save),before);
  const played=managerAct(m,{type:'advance',rounds:1},pack);
  status=sportStatus({...save,managers:{[id]:played}},pack);
  assert.match(status.manager.detail,/1경기/);
  const live=managerAct(played,{type:'startMatch'},pack);assert(live.live);
  status=sportStatus({...save,managers:{[id]:live}},pack);
  assert(status.manager.active);assert.match(status.manager.extra,/0 : 0/);
  let next=c;
  for(let j=0;j<12&&next.phase!=='clutch';j++){
    const cmd=next.phase==='block'?{type:'train',id:pack.sport.groups[0].id}:next.phase==='event'?(next.card.pick==null?{type:'choose',i:0}:{type:'next'}):{type:'next'};
    next=act(next,cmd,pack);
  }
  assert.equal(next.phase,'clutch');
  const active=sportStatus({...save,careers:{[id]:next}},pack).career;
  assert(active.active);assert.match(active.extra,/0장면 완료/);
 });
}

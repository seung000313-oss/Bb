'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../career/core/events');
const {createRng}=require('../career/core/rng');
const table=require('../career/data/events.json');
const tuning=require('../career/data/tuning.json');
function tally(pitches,starter,focus=true,extra={}) {
 const ctx={role:'P',phase:'regular',age:26,status:E.initialStatus(tuning),
   facts:{pitches},pitchFocus:focus,pitchStarter:starter,standardRegular:true,playWeight:2,...extra};
 let hits=0;
 const rng=createRng(2212);
 for(let i=0;i<12000;i++) if(E.pickEvent(rng,table,ctx)?.id==='new_pitch') hits++;
 return hits;
}
test('구종 추가 추첨: 투피치 > 쓰리피치 > 포피치, 같은 구종 수면 선발 우대',()=>{
 for (const starter of [true,false]) assert.ok(tally(2,starter)>tally(3,starter) && tally(3,starter)>tally(4,starter));
 for (const n of [2,3,4,5]) assert.ok(tally(n,true)>tally(n,false));
});
test('퀵 모드 기준·사용 이벤트·구종 상한·타자 제한 유지',()=>{
 assert.equal(tally(2,true,false),tally(2,false,false));
 assert.equal(tally(2,true,true,{used:['new_pitch']}),0);
 assert.equal(tally(6,true),0);
 assert.equal(tally(2,true,true,{role:'B'}),0);
});

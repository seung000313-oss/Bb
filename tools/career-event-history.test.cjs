'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const vm=require('node:vm');
const path=require('node:path');
const C=require('../career/engine/sim.js');
const R=require('../career/core/rng.js');
const T=require('../career/data/tuning.json');
const code=execFileSync('python3',[path.join(__dirname,'alias_engine.py')],{encoding:'utf8'});
const real=vm.runInNewContext(code),engine=C.create({real,tuning:T,league:{clubs:[],players:[]}});
const pid=(s,j)=>s*100+j;
const setup=()=>[1,2].map(s=>({lineup:Array.from({length:9},(_,i)=>({
  id:pid(s,i),contact:60+i*2,power:70-i*2,careerSpeed:45+i*3
})),pitcher:{id:pid(s,20),control:66,stuff:68,velo:143,stamina:62,role:'SP'},
bullpen:Array.from({length:6},(_,j)=>({id:pid(s,21+j),control:61+j,stuff:67+j,velo:141+j,stamina:42,role:'RP'}))}));
const build=(seed, patch={})=>engine.eventHistory(R.createRng(seed),setup(),{inning:8,half:0,mine:0,side:'B',outs:1,bases:[true,false,true],actorId:104,
  scoreDiff:-1,targetBoard:[[0,0,0,0,0,0,0,0],[0,0,1,0,0,0,0]], ...patch});
const total=ls=>ls.reduce((a,b)=>a+b,0);
test('8회 선발 타순·타석·3루 주자와 1점차를 복원하되 시즌 누적은 바꾸지 않는다',()=>{
  const before=engine.exportSeason();
  const h=build('late-starter');
  assert.equal(h.outs,1);
  assert.deepEqual(h.bases.map(Boolean),[true,false,true]);
  assert.equal(total(h.teams[0].ls)-total(h.teams[1].ls),-1);
  const raw=setup()[0].lineup[h.teams[0].idx].id;
  assert.ok(raw===104 || h.swap?.includes(raw)&&h.swap?.includes(104));
  assert.ok(h.batting[104].pa>=2);
  assert.ok(h.batting[104].ab>=1);
  assert.equal(h.log[104].length,h.batting[104].pa);
  assert.deepEqual(engine.exportSeason(),before);
  assert.deepEqual(build('late-starter'),h,'다시 열면 같은 전광판·투수·타석');
});
test('대타·마무리는 이전 라인업에서 뛴 것으로 기록하지 않으며 상대한 투수를 승계한다',()=>{
  const h=build('pinch',{pinch:true,actorId:999,bases:[false,true,true]});
  assert.equal(h.batting[999],undefined);
  assert.deepEqual(h.bases.map(Boolean),[false,true,true]);
  const relief=build('relief',{side:'P',half:1,mine:0,actorId:undefined,incomingId:125,bases:[true,true,true],scoreDiff:1,
    targetBoard:[[1,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0]]});
  assert(!relief.teams[0].used.some(p=>p.id===125),'등판 직전까지 마무리는 0구');
  assert(relief.teams[0].used.some(p=>p.pc>0));
  const valid=new Set(relief.teams[0].used.map(p=>p.id));
  assert(relief.bases.every(r=>r&&valid.has(r.pitcher)));
});
test('선발 퍼펙트 도전은 볼넷·피안타 없이 실제 이전 타석과 24아웃을 만든다',()=>{
  const p=build('perfect',{side:'P',half:1,inning:9,mine:0,actorId:undefined,outs:0,bases:[false,false,false],keepStarter:true,bid:'perfect',scoreDiff:2,
    targetBoard:[[0,0,0,0,0,1,0,1,0],[0,0,0,0,0,0,0,0,0]]});
  const staff=p.teams[0].used;assert.equal(staff.length,1);assert.equal(staff[0].stats.outs,24);
  assert.equal(staff[0].stats.h+staff[0].stats.bb+staff[0].stats.hbp,0);
  assert(staff[0].pc>=24);
});
test('사이클링 2/3개는 정확히 2/3타석에 담기고 홈런이 있어도 양 팀 동점',()=>{
  for(const list of [['1B','2B'],['1B','3B','HR'],['2B','3B','HR']]) {
    const h=build('cycle-'+list.join(','),{cyclePre:list,inning:2+list.length*2,outs:0,bases:[false,false,false],scoreDiff:0});
    const b=h.batting[104];
    assert.equal(h.cycleReady,true);assert.equal(b.pa,list.length);
    assert.equal(total(h.teams[0].ls),total(h.teams[1].ls));
    assert.deepEqual(['1B','2B','3B','HR'].filter((_,i)=>[b.h-b.d2-b.d3-b.hr,b.d2,b.d3,b.hr][i]>0),list);
    if(list.includes('HR'))assert(total(h.teams[0].ls)>0);
  }
});

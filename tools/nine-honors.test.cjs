'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const H = require('../assets/nine-honors.js');
function game() {
  const home = {lineup:[{name:'A',st:{pa:4,h:4,d2:1,d3:1,hr:1}}],pitchLog:[{st:{h:0,r:0,bb:0,outs:27}}]};
  const away = {lineup:Array.from({length:9},()=>({st:{pa:3,h:0}})),pitchLog:[]};
  return {over:true,home,away,teams:[home,away]};
}
test('단일 경기에서만 사이클·완전경기 판정, 교체 및 9이닝 조건',()=>{
  const g=game(), p=g.home.pitchLog[0].st;
  assert.equal(H.box(g),7);
  g.home.lineup[0].st.h=3;
  assert.equal(H.box(g),3);
  p.bb=1; assert.equal(H.box(g),1);
  p.bb=0; g.home.E=1; assert.equal(H.box(g),1);
  p.outs=24; assert.equal(H.box(g),0);
  p.outs=27;g.home.pitchLog.push({});assert.equal(H.box(g),0);
  for (const k of ['draft','careerEvent','careerCycle','careerPostseason']) assert.equal(H.box({...game(),[k]:true}),0);
  assert.equal(H.box({...game(),over:false}),0);
});
test('누적 기록으로 사이클을 추정하지 않고 COM 우승을 제외한다',()=>{
  const c={bat:{A:{HR:30,D2:1,D3:1,H:75}},pit:{P:{K:200}},champs:[{club:'A',by:'COM'}]};
  assert.equal(H.regular(c),24);
  c.champs[0].by='나';assert.equal(H.regular(c),56);
});
test('선수키우기는 연도별·이벤트 판정, 포스트시즌 기록도 반영',()=>{
  const s={records:[{bat:{hr:20},pit:{so:150}},{bat:{hr:12},pit:{so:100}}]};
  assert.equal(H.career(s),0);
  s.records.push({champ:true,bat:{hr:30},pit:{so:200},post:{pit:{nh:1,pg:1}}});
  assert.equal(H.career(s,'cycle_complete'),63);
});
test('감독 모드에서 감독 구단의 활동 기록과 보존된 시즌 기록만 사용',()=>{
  const w={me:'A',hist:[{c:'B',res:'우승'}],players:{f:{club:'B',b:{hr:32},q:{so:205}}}};
  assert.equal(H.club(w),0);
  w.players.f.hist=[{c:'A',hr:30}];w.hist.push({c:'A',res:'우승'});
  assert.equal(H.club(w),40);
  const m={done:true,t:[{club:'A',sp:1,arms:[{id:1}],line:[{id:2}]},{club:'B'}],q:{1:{outs:27,tbf:27}},b:{2:{h:5,d2:1,d3:1,hr:1}},hits:[8,0],score:[5,0],log:[]};
  assert.equal(H.managedBox(w,m),7);
  m.log.push({h:1,res:'E'});assert.equal(H.managedBox(w,m),5);
  m.score[1]=1;assert.equal(H.managedBox(w,m),4);
});
test('잘못된 값·잠긴 테마·긴 저장본·프로토타입 입력을 무시한다',()=>{
  const blank=H.parse('');
  assert.deepEqual(H.parse('{"__proto__":{"x":1},"title":3,"theme":"1","m":["1",-1]}'),blank);
  assert.deepEqual(H.parse(' '.repeat(600)+'{"m":[63]}'),blank);
  assert.equal(H.parse('{"m":[4],"theme":2}').theme,2);
  assert.equal({}.x,undefined);
});
test('지연된 이벤트와 경기 종료가 전환된 계정·게스트에 쓰지 않는다',()=>{
  const data=new Map(),ACC={uid:null,epoch:0};
  const ctx={ACC,accActive:(uid,at)=>ACC.uid===uid&&ACC.epoch===at,
    localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../assets/nine-honors.js'),'utf8'),ctx);
  const ui=ctx.NineHonors, guest=ui.session(), g=game();
  ui.begin(g);
  ACC.uid='alice';ACC.epoch++;
  guest.career({},'cycle_complete');ui.finish(g,{});assert.equal(data.size,0);
  const a=ui.session();a.career({},'perfect');a.career({},'perfect');
  assert.equal(a.get().m[2],3);
  ACC.uid='bob';ACC.epoch++;a.career({},'cycle_complete');assert.equal(data.size,1);
  assert.equal(ui.session().get().m[2],0);
  ACC.uid=null;ACC.epoch++;a.career({},'cycle_complete');assert.equal(data.size,1);
  assert.ok([...data.keys()].every(k=>k.startsWith('dny_honors_v1_')));
});

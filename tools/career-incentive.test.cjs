const test=require('node:test'), assert=require('node:assert/strict');
const S=require('../career/core/salary.js'), P=require('../career/core/perks.js');
test('계약 즉시 현금 지급, 시즌 목표 달성 시에만 중복 없이 지급',()=>{
 const st={player:{role:'B',contract:{start:2,end:4,years:3,salary:10000}},seasonNo:2,records:[],perks:{}};
 const o={years:3,inc:3001,sign:2000};
 S.attachIncentives(st.player.contract,o,st.player);
 assert.equal(S.signBonus(st,o,2),2000);
 assert.equal(S.signBonus(st,o,2),0);
 assert.equal(P.wallet(st).balance,2000);
 assert.equal(S.settleIncentives(st,{bat:{hr:29,pa:500,ab:450,h:150}},144,false),0);
 assert.equal(S.settleIncentives(st,{bat:{hr:30,pa:500,ab:450,h:150}},144,false),500);
 assert.equal(S.settleIncentives(st,{bat:{hr:30,pa:500,ab:450,h:150}},144,false),0);
 assert.equal(S.settleIncentives(st,{bat:{hr:30,pa:420,ab:400,h:130}},144,true),0);
 assert.equal(S.settleIncentives(st,{bat:{hr:30,pa:500,ab:450,h:135}},144,true),500);
 assert.equal(P.wallet(st).balance,3000);
 const loaded=JSON.parse(JSON.stringify(st));loaded.contractBonusReceipts=S.cleanReceipts(loaded.contractBonusReceipts);
 assert.equal(S.settleIncentives(loaded,{bat:{hr:30,pa:500,ab:450,h:135}},144,true),0);
 loaded.seasonNo=3;assert.equal(S.settleIncentives(loaded,{bat:{hr:30,pa:500,ab:450,h:135}},144,true),1000);
 loaded.seasonNo=4;assert.equal(S.settleIncentives(loaded,{bat:{hr:30,pa:500,ab:450,h:135}},144,true),1001);
 assert.equal(P.wallet(loaded).balance,5001);
 loaded.seasonNo=5;assert.equal(S.settleIncentives(loaded,{bat:{hr:30,pa:500,ab:450,h:135}},144,true),0);
});
test('투수 승수·세이브·홀드 및 종전 세이브 검사',()=>{
 for(const [role,metric,target] of [['SP','w',10],['CL','sv',25],['SETUP','hld',20]]){
  const st={player:{role:'P',prole:role,contract:{start:1,end:1,years:1,salary:100}},seasonNo:1,records:[]};
  S.attachIncentives(st.player.contract,{years:1,inc:100},st.player);
  assert.equal(S.settleIncentives(st,{pit:{[metric]:target-1}},144,true),0);
  assert.equal(S.settleIncentives(st,{pit:{[metric]:target}},144,false),100);
  assert.equal(P.wallet(st).balance,100);
 }
 assert.deepEqual(S.cleanReceipts({'I1-hr':100,'I1-fake':999,'S1':0,'S2':-1}),{'I1-hr':100});
 assert.equal(P.wallet({records:[{season:1,salary:500}]}).balance,500);
});

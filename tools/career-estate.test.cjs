'use strict';
const test=require('node:test'), a=require('node:assert/strict'), P=require('../career/core/perks');
const make=()=>({stage:'pro',seasonNo:3,cid:'test-career',records:[{season:1,salary:800000}],stocks:{tick:4,flow:-2500},perks:{}});
test('quote moves deterministically with economy progress; versions of property differ',()=>{
 const s=make(), price=P.propertyPrice(s,'tower');
 a.equal(price,P.propertyPrice(JSON.parse(JSON.stringify(s)),'tower'));
 a.notEqual(price,P.propertyPrice({...s,stocks:{tick:10}},'tower'));
 a.notEqual(price,P.propertyPrice({...s,seasonNo:4},'tower'));
 a.equal(P.propertyPrice({...s,stocks:{tick:10}},'car'),12000);
});
test('purchase charges live quote once and moves money from cash to property alone',()=>{
 const s=make(), before=P.wallet(s), price=P.propertyPrice(s,'tower');
 a(P.purchase(s,'tower','jamsil',['jamsil']));a(!P.purchase(s,'tower','jamsil',['jamsil']));
 a.equal(P.wallet(s).cashWon,before.cashWon-price*10000);
 a.equal(P.wallet(s).property,price);
 a.equal(P.totalAssets(s,{ready:()=>true,summary:()=>({value:12500})}),Math.floor((before.cashWon+12500)/10000));
 s.stocks.tick++;
 a.equal(P.wallet(s).spent,price);
 a(P.storeHouse(s,'tower',true));a.equal(P.wallet(s).property,P.propertyPrice(s,'tower'));
});
test('rent waits for a full season, only buildings pay, reload/merge cannot double-credit',()=>{
 let s=make();a(P.purchase(s,'tower','jamsil',['jamsil']));a(P.purchase(s,'house','jamsil',['jamsil']));
 s.records.push({season:3,salary:12000});a.equal(P.settleRent(s,3),0);
 s.seasonNo++;s.records.push({season:4,salary:12000});
 const before=P.wallet(s).cashWon, exp=Math.floor(P.propertyPrice(s,'tower')*.03);
 a.equal(P.settleRent(s,4),exp);
 s=JSON.parse(JSON.stringify(s));s.perks=P.merge(s.perks,s.perks);
 a.equal(P.settleRent(s,4),0);a.equal(P.wallet(s).cashWon,before+exp*10000);
 s.stage='retired';a.equal(P.settleRent(s,4),0);a.equal(P.wallet(s).rental,exp);
});
test('legacy inventory retains old cash basis and starts rent only on future settlement',()=>{
 const s=make();s.perks={owned:['tower','house']};
 a.equal(P.wallet(s).spent,215000);a.equal(P.wallet(s).rental,0);
 s.records.push({season:3,salary:1500});const paid=P.settleRent(s,3);
 a(paid>0);a.equal(P.wallet(s).rental,paid);
 a.deepEqual(P.clean({owned:['house'],lots:{house:{cost:0,season:3}},rents:{1:4000}}).lots,undefined);
});

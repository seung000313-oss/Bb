import test from 'node:test';
import assert from 'node:assert/strict';
import { readNineStatus,NINE_KEYS } from '../app/nine-status.mjs';
const storage = records => ({getItem:k=>JSON.stringify(records[k]??null),setItem(){throw Error('must not write')}});
const c={v:2,stage:'pro',debutYear:2016,seasonNo:3,player:{name:'정성훈',age:21,role:'B',teamId:'c05',stats:{contact:80,power:75,speed:65}},season:{day:34,phase:'regular',eng:{parts:[{bat:{ab:40,pa:45,h:12,hr:4}},{bat:{ab:20,pa:22,h:6,hr:2}}]}}};
const m={v:1,seed:'test',year:2027,phase:'season',day:42,me:'c02',clubs:Object.fromEntries(Array.from({length:10},(_,i)=>['c'+String(i+1).padStart(2,'0'),{w:i===1?28:20,l:i===1?14:22,d:0,rs:200,ra:180}]))};
const live={v:1,seed:'test:g2027:season:42:c02',inn:7,half:1,outs:2,score:[2,3],t:[{club:'c01'},{club:'c02'}],done:false};
test('empty, denied and malformed storage never throws or writes',()=>{
  assert.deepEqual(readNineStatus(storage({})),{career:null,manager:null});
  assert.deepEqual(readNineStatus({getItem(){throw Error('denied')}}),{career:null,manager:null});
  assert.deepEqual(readNineStatus({getItem(){return '{"__proto__":{"x":1}}'}}),{career:null,manager:null});
});
test('real save shape produces historical team, exact OVR, current line',()=>{
  const {career}=readNineStatus(storage({[NINE_KEYS[0]]:c}));
  assert.match(career.headline,/넥센 히어로즈/);assert.match(career.detail,/2018 시즌/);assert.match(career.detail,/OVR 76/);assert.equal(career.extra,'타율 0.300 · 6홈런');
});
test('manager standings and active match use last saved state, reject stale match',()=>{
  const state=readNineStatus(storage({[NINE_KEYS[1]]:m,[NINE_KEYS[2]]:live}));
  assert.match(state.manager.extra,/2 : 3/);assert.match(state.manager.extra,/7회말 2아웃/);assert.equal(state.manager.active,true);
  const stale=readNineStatus(storage({[NINE_KEYS[1]]:{...m,day:43},[NINE_KEYS[2]]:live})).manager;
  assert.equal(stale.active,false);assert.match(stale.extra,/1위 · 28승 14패/);
});
test('2027 debut, highschool, retirement and overseas modes do not guess domestic club',()=>{
  const get=v=>readNineStatus(storage({[NINE_KEYS[0]]:v})).career;
  assert.match(get({...c,debutYear:2027,seasonNo:1}).detail,/2027 시즌/);
  assert.match(get({...c,stage:'hs',hs:{grade:2}}).detail,/고교 2학년/);
  assert.match(get({...c,stage:'retired'}).detail,/은퇴/);
  assert.match(get({...c,player:{...c.player,abroad:{team:'u01',league:'us'}}}).headline,/볼티모어 오리올스/);
});

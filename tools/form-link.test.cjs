'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const codec=require('../studio/forms/form-link.js'),{validate}=require('./read-form-link.cjs');
const root=path.resolve(__dirname,'..');
const spec=JSON.parse(fs.readFileSync(path.join(root,'index.html'),'utf8').match(/const FM_SPEC=(\{[^\n]+\});/)[1]);
const cards=JSON.parse(fs.readFileSync(path.join(root,'studio/forms/cards.json'),'utf8'));
function fixture(role,scope='card'){
 const [team,label,t,,,id]=cards.find(r=>r[2]===role&&!String(r[5]).startsWith('sp:'));
 const type=t==='P'?'p':'b',card=id||JSON.stringify([team,label,t==='P'?'P':'B']);
 return {v:1,scope,key:scope==='card'?card:label.replace(/^'?\d{2,4}\s+/,'').replace(/\(.*\)$/,'').replace(/\s+/g,'').trim(),
    card,label,type,form:type==='p'?{slot:-.35,kick:[.17,-.69,.14]}:{follow:.32,hands:-.08}};
}
test('투구/타격 폼 URL이 한글과 카드 ID를 유지하고 배포 없이 스키마를 읽는다',()=>{
 for(const p of [fixture('P'),fixture('H'),fixture('H','name')]){
  const u=codec.encode(p,spec);assert(u.startsWith(codec.URL_BASE+'#form='));
  assert.deepEqual(codec.decode(u,spec),p);
  const v=validate(u);assert.equal(v.target.card,p.card);assert.deepEqual(v.inbox.form,p.form);assert.equal(v.inbox.card,undefined);
 }
});
test('다른 출처, 잘못된 URL과 오염 키·필드 범위 위반을 거절하며 삭제로 해석하지 않는다',()=>{
 const p=fixture('P'),u=codec.encode(p,spec);
 for(const bad of [u.replace('github.io','example.com'),u+'#frag',u+'&&new=1',codec.URL_BASE+'#form=%E0%A4%A','x'.repeat(4500)])assert.throws(()=>codec.decode(bad,spec));
 for(const bad of [{...p,v:2},{...p,scope:'name',key:'__proto__'},{...p,form:null},{...p,form:{slot:-99}},{...p,form:{tempo:0}},{...p,form:{slot:-.1,rogue:1}},{...p,form:{slot:NaN}},{...p,form:{kick:[.1,-.8]}},{...p,key:'다른 카드'}])assert.throws(()=>codec.encode(bad,spec));
 assert.throws(()=>codec.encode({...p,form:JSON.parse('{"slot":0.1,"__proto__":{"x":1}}')},spec));
});
test('형식이 유효한 링크라도 선수·역할 위조는 후보를 만들지 않는다',()=>{
 const p=fixture('P');
 assert.throws(()=>validate(codec.encode({...p,label:'다른 선수'},spec)));
 assert.throws(()=>validate(codec.encode({...p,type:'b',form:{hands:.1}},spec)));
 assert.throws(()=>validate(codec.encode({...p,scope:'name',key:'다른 선수'},spec)));
});

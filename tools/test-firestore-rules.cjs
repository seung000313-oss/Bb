#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict');
const host=process.env.FIRESTORE_EMULATOR_HOST;
if(!/^(?:127\.0\.0\.1|localhost):\d+$/.test(host||''))throw Error('Only a local FIRESTORE_EMULATOR_HOST is allowed. Never run against production.');
if(process.env.GCLOUD_PROJECT&&process.env.GCLOUD_PROJECT!=='demo-bb-security')throw Error('Only demo-bb-security is allowed.');
const base=`http://${host}/v1/projects/demo-bb-security/databases/default/documents`;
function token(uid){const b=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),now=Math.floor(Date.now()/1000);
  return b({alg:'none',typ:'JWT'})+'.'+b({sub:uid,user_id:uid,aud:'demo-bb-security',iss:'https://securetoken.google.com/demo-bb-security',iat:now,exp:now+3600,firebase:{sign_in_provider:'custom'}})+'.'}
async function call(uid,method,route,fields){return fetch(base+route,{method,headers:{'Content-Type':'application/json',...(uid?{Authorization:'Bearer '+token(uid)}:{})},...(fields?{body:JSON.stringify({fields})}:{})})}
async function expect(uid,method,route,fields,status){const r=await call(uid,method,route,fields);assert.equal(r.status,status,`${uid||'anonymous'} ${method} ${route}: expected ${status}, received ${r.status}`)}
(async()=>{
  const doc='/users/alice',normal={json:{stringValue:'{"v":1,"balls":0}'},at:{integerValue:'1'}};
  await expect(null,'GET',doc,null,403);
  await expect(null,'PATCH',doc,normal,403);
  await expect('alice','PATCH',doc,normal,200);
  await expect('alice','GET',doc,null,200);
  await expect('bob','GET',doc,null,403);
  await expect('bob','PATCH',doc,normal,403);
  await expect('bob','DELETE',doc,null,403);
  await expect('alice','GET','/users',null,403);
  await expect('alice','PATCH',doc+'?updateMask.fieldPaths=role',{role:{stringValue:'admin'}},403);
  await expect('alice','PATCH',doc+'?updateMask.fieldPaths=json',{json:{integerValue:'1'}},403);
  await expect('alice','PATCH',doc+'?updateMask.fieldPaths=json',{json:{stringValue:'x'.repeat(200001)}},403);
  await expect('alice','PATCH',doc+'?updateMask.fieldPaths=at',{at:{integerValue:'-1'}},403);
  await expect('alice','PATCH',doc+'/private/data',normal,403);
  await expect('alice','PATCH','/admin/alice',normal,403);
  await expect('alice','PATCH',doc+'?updateMask.fieldPaths=careerZ&updateMask.fieldPaths=careerAt',{
    careerZ:{bytesValue:Buffer.from('compressed record fixture').toString('base64')},careerAt:{integerValue:'2'}},200);
  await expect('alice','PATCH',doc+'?updateMask.fieldPaths=career&updateMask.fieldPaths=careerZ',{
    career:{stringValue:'{"careerVersion":2,"games":0,"bat":{},"pit":{}}'}},200);
  await expect('alice','DELETE',doc,null,403);   // 문서를 지우고 다시 만들어 초기 수입을 반복 받는 것 금지
  await expect('bob','PATCH','/users/bob',normal,200);
  // 재화 장부(eco)
  const enc=v=>typeof v==='number'?{integerValue:String(v)}:typeof v==='string'?{stringValue:v}:Array.isArray(v)?{arrayValue:{values:v.map(enc)}}:{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,enc(x)]))}};
  const T=Date.now()-600000,E=o=>Object.assign({base:3000,earned:3000,draws:0,cearned:0,cspent:0,pvp:0,at:T,gifts:{},owned:[]},o);
  const put=(uid,path,e,mask='&updateMask.fieldPaths=eco')=>expect.bind(null,uid,'PATCH',path+'?updateMask.fieldPaths=json&updateMask.fieldPaths=at'+mask,
    Object.assign({json:{stringValue:'{}'},at:{integerValue:'3'}},e?{eco:enc(e)}:{}));
  const c='/users/carol';
  await put('carol',c,E({base:9000,earned:9000}))(403);                       // 초기 수입 상한 5000 초과
  await put('carol',c,E({pvp:10,earned:3010}))(403);                           // 시작부터 PvP 보상
  await put('carol',c,E({earned:3500}))(403);                                  // 장부 등식 불일치
  await put('carol',c,E())(200);                                               // 새 장부
  let cur=E();
  const step=async(o,status)=>{const n=Object.assign({},cur,o);await put('carol',c,n)(status);if(status===200)cur=n};
  await step({earned:4000},403);                                               // 근거 없는 야구공 증가
  await step({draws:15,cearned:120,owned:['sp1']},200);                       // 뽑기 15회: 크레딧 120, 카드 1장
  await step({cearned:200},403);                                               // 뽑기 없이 크레딧 증가
  await step({owned:['sp1','sp2']},403);                                       // 뽑기 없이 카드 증가
  await step({gifts:{welcome:1},earned:4000},200);                             // 가입 선물 수령
  await step({gifts:{welcome:1},earned:5000},403);                             // 같은 선물 두 번
  await step({gifts:{hack:1},earned:6000},403);                                // 모르는 선물
  await step({cspent:100,earned:4001},200);                                    // 크레딧 100 → 야구공 1
  await step({pvp:10,earned:4011,at:T+1000},403);                              // PvP 보상 간격 2분 미만
  await step({pvp:10,earned:4011,at:T+120000},200);                            // PvP 보상
  await step({pvp:30,earned:4031,at:T+240000},403);                            // PvP 한 번에 10 초과
  await step({base:4000,earned:5011},403);                                     // 초기 수입 변경
  await step({draws:3},403);                                                   // 누적 값 감소
  await put('carol',c,null,'')(200);                                           // 예전 앱: json만 저장
  await put('carol',c,null)(403);                                              // 장부 삭제
  await put('dave','/users/dave',null,'')(200);                                // 장부 없는 기존 문서
  await put('dave','/users/dave',E({base:5000,earned:5000}))(200);             // 첫 장부(상한 5000)
  console.log('Firestore rules: 18 owner access, schema, anonymous and cross-account checks + 19 currency ledger checks passed (local emulator only).');
})().catch(e=>{console.error(e.message);process.exitCode=1});

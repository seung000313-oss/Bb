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
  await expect('alice','DELETE',doc,null,200);
  await expect('bob','PATCH','/users/bob',normal,200);
  console.log('Firestore rules: 18 owner access, schema, anonymous and cross-account checks passed (local emulator only).');
})().catch(e=>{console.error(e.message);process.exitCode=1});

#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict');
const host=process.env.FIRESTORE_EMULATOR_HOST;
if(!/^(?:127\.0\.0\.1|localhost):\d+$/.test(host||''))throw Error('Local emulator only; no production calls.');
if(process.env.GCLOUD_PROJECT&&process.env.GCLOUD_PROJECT!=='demo-bb-security')throw Error('Demo project only.');
const base='http://'+host+'/v1/projects/demo-bb-security/databases/default/documents';
function token(uid){const b=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),now=Math.floor(Date.now()/1000);return b({alg:'none',typ:'JWT'})+'.'+b({sub:uid,user_id:uid,aud:'demo-bb-security',iss:'https://securetoken.google.com/demo-bb-security',iat:now,exp:now+3600,firebase:{sign_in_provider:'custom'}})+'.'}
async function request(uid,method,path,fields){return fetch(base+path,{method,headers:{'Content-Type':'application/json',...(uid?{Authorization:'Bearer '+token(uid)}:{})},...(fields?{body:JSON.stringify({fields})}:{})})}
async function expect(uid,method,path,fields,status){const r=await request(uid,method,path,fields);assert.equal(r.status,status,method+' '+path);return r;}
(async()=>{
 const doc='/users/psalicetest/progress/career',manager='/users/psalicetest/progress/manager';
 const fields=(mode='career')=>({schema:{integerValue:'1'},mode:{stringValue:mode},encoding:{stringValue:'gzip'},payload:{bytesValue:'YWJj'}});
 await expect(null,'GET',doc,null,403);
 await expect(null,'PATCH',doc,fields(),403);
 await expect('psbobtest','PATCH',doc,fields(),403);
 await expect('psalicetest','PATCH',doc+'?currentDocument.exists=false',fields(),200);
 const r=await expect('psalicetest','GET',doc,null,200);
 const j=await r.json();assert.ok(j.updateTime);
 await expect('psbobtest','GET',doc,null,403);
 await expect('psalicetest','GET','/users/psalicetest/progress',null,403);
 await expect('psalicetest','PATCH',doc,{...fields(),eco:{mapValue:{fields:{}}}},403);
 await expect('psalicetest','PATCH',doc,fields('manager'),403);
 await expect('psalicetest','PATCH',doc,{...fields(),encoding:{stringValue:'other'}},403);
 await expect('psalicetest','PATCH',doc,{...fields(),payload:{stringValue:'abc'}},403);
 await expect('psalicetest','PATCH',doc,{...fields(),payload:{bytesValue:Buffer.alloc(850001).toString('base64')}},403);
 await expect('psalicetest','PATCH',doc+'?currentDocument.updateTime='+encodeURIComponent(j.updateTime),fields(),200);
 const stale=await request('psalicetest','PATCH',doc+'?currentDocument.updateTime='+encodeURIComponent(j.updateTime),fields());assert.ok([400,409,412].includes(stale.status));
 await expect('psalicetest','PATCH',manager,fields('manager'),200);
 await expect('psalicetest','PATCH','/users/psalicetest/progress/other',fields('other'),403);
 await expect('psalicetest','DELETE',doc,null,403);
 console.log('17 progress-rule access, fields, size, version and owner checks (local emulator only).');
})().catch(e=>{console.error(e.message);process.exitCode=1;});

#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict');
const host=process.env.FIRESTORE_EMULATOR_HOST;
if(!/^(?:127\.0\.0\.1|localhost):\d+$/.test(host||''))throw Error('Local Firestore emulator only.');
if(process.env.GCLOUD_PROJECT&&process.env.GCLOUD_PROJECT!=='demo-bb-security')throw Error('Only demo-bb-security is allowed.');
const base='http://'+host+'/v1/projects/demo-bb-security/databases/default/documents';
function token(uid){const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url'),now=Math.floor(Date.now()/1000);return enc({alg:'none',typ:'JWT'})+'.'+enc({sub:uid,user_id:uid,aud:'demo-bb-security',iss:'https://securetoken.google.com/demo-bb-security',iat:now,exp:now+3600,firebase:{sign_in_provider:'custom'}})+'.';}
async function expect(uid,method,path,fields,want){const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(uid?{Authorization:'Bearer '+token(uid)}:{})},...(fields?{body:JSON.stringify({fields})}:{})});if(Array.isArray(want))assert(want.includes(r.status),method+' '+path+' '+r.status);else assert.equal(r.status,want,method+' '+path);return r;}
async function commit(uid,path,fields,pre,want){const r=await fetch(base+':commit',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token(uid)},body:JSON.stringify({writes:[{update:{name:'projects/demo-bb-security/databases/default/documents'+path,fields},currentDocument:pre}]})});if(Array.isArray(want))assert(want.includes(r.status),await r.text());else assert.equal(r.status,want,await r.text());}
const owner='sports-test-alice',doc='/users/'+owner+'/sportsSaves/integrated',data=(rev=1,extra={})=>({schema:{integerValue:'1'},rev:{integerValue:String(rev)},encoding:{stringValue:'gzip'},payload:{bytesValue:'AA=='},...extra});
(async()=>{
 await expect(null,'GET',doc,null,403);await expect(null,'PATCH',doc,data(),403);
 await expect(owner,'PATCH',doc,data(2),403);
 await expect(owner,'PATCH',doc,data(1,{role:{stringValue:'admin'}}),403);
 await commit(owner,doc,data(),{exists:false},200);
 const d=await (await expect(owner,'GET',doc,null,200)).json();
 await expect('sports-test-bob','GET',doc,null,403);await expect('sports-test-bob','PATCH',doc,data(2),403);
 await expect(owner,'GET','/users/'+owner+'/sportsSaves',null,403);
 await expect(owner,'PATCH','/users/'+owner+'/sportsSaves/other',data(),403);
 await expect(owner,'PATCH',doc,data(2,{payload:{stringValue:'not bytes'}}),403);
 await expect(owner,'PATCH',doc,data(2,{payload:{bytesValue:Buffer.alloc(720001).toString('base64')}}),403);
 await expect(owner,'PATCH',doc,data(2,{encoding:{stringValue:'arbitrary'}}),403);
 await expect(owner,'PATCH',doc,data(1),403);
 await commit(owner,doc,data(2),{updateTime:d.updateTime},200);
 await commit(owner,doc,data(3),{updateTime:d.updateTime},[400,409,412]);
 await expect(owner,'DELETE',doc,null,403);
 console.log('16 isolated sports save security checks passed (emulator only)');
})().catch(e=>{console.error(e.message);process.exitCode=1});

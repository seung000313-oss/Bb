'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {scanText}=require('./security-scan.cjs');
const ROOT=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(ROOT,'assets/gacha.js'),'utf8');
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}};
function account(){const saved=new Map(),banners=[];
  const c=vm.createContext({location:{pathname:'/'},AbortController,setTimeout,clearTimeout,console:{warn(){}},
    LS:{get:(k,d)=>saved.has(k)?JSON.parse(saved.get(k)):d,set:(k,v)=>saved.set(k,JSON.stringify(v))},
    accRefresh(){},showBanner:(...a)=>banners.push(a),careerOnLogin(){},careerOnLogout(){},fetch(){throw Error('Unexpected network request')}});
  vm.runInContext(source,c);vm.runInContext('accRefresh=()=>{}',c);
  const a=vm.runInContext('({ACC,fsTok,fsRequest,accOnLogin,accLogout,accInvalidate,accBlank})',c);
  const user=uid=>({uid,displayName:uid,getIdToken:async()=>uid+'-token'});
  a.ACC.auth={currentUser:user('alice')};a.ACC.uid='alice';a.ACC.d=a.accBlank();a.ACC.db=true;
  return{...a,c,saved,banners,user};
}
test('a token delayed until account switch cannot send a request',async()=>{
  const a=account(),token=deferred();let requests=0;
  a.ACC.auth.currentUser.getIdToken=()=>token.promise;a.c.fetch=async()=>{requests++;return{ok:true}};
  const pending=a.fsRequest('alice');a.accInvalidate();a.ACC.uid='bob';a.ACC.auth.currentUser=a.user('bob');token.resolve('alice-token');
  await assert.rejects(pending,/계정이 변경/);assert.equal(requests,0);
});
test('an in-flight response is aborted and ignored after account switch',async()=>{
  const a=account(),sent=deferred(),response=deferred();let signal;
  a.c.fetch=(url,options)=>{assert.match(url,/users\/alice/);assert.equal(options.cache,'no-store');assert.equal(options.headers.Authorization,'Bearer alice-token');signal=options.signal;sent.resolve();return response.promise};
  const pending=a.fsRequest('alice');await sent.promise;a.accInvalidate();a.ACC.uid='bob';a.ACC.auth.currentUser=a.user('bob');
  assert.equal(signal.aborted,true);response.resolve({ok:true});await assert.rejects(pending,/계정이 변경/);
});
test('stale login does not replace a new account or clear guest data',async()=>{
  const a=account(),old=deferred(),writes=[];
  a.saved.set('dny_acc_guest_v1',JSON.stringify({balls:5,owned:[],boxes:{},mail:[]}));
  a.c.getRemote=uid=>uid==='alice'?old.promise:Promise.resolve({balls:20});a.c.write=(uid)=>{writes.push(uid);return Promise.resolve()};
  vm.runInContext('fsGet=getRemote;fsSet=write',a.c);
  const first=a.accOnLogin(a.user('alice'),true);a.ACC.auth.currentUser=a.user('bob');await a.accOnLogin(a.ACC.auth.currentUser);
  old.resolve({balls:999});await first;
  assert.equal(a.ACC.uid,'bob');assert.equal(a.ACC.d.balls,20);assert.deepEqual(writes,['bob']);
  assert.equal(JSON.parse(a.saved.get('dny_acc_guest_v1')).balls,5);   // 이미 있는 계정은 게스트 기록을 이어받지 않고, 게스트 기록은 남음
  assert.equal(a.saved.has('dny_acc_u_alice'),false);
});
test('sign-out failure keeps the authenticated account visible',async()=>{
  const a=account();a.ACC.auth.signOut=async()=>{throw Error('offline')};await a.accLogout();assert.equal(a.ACC.uid,'alice');assert.equal(a.banners.at(-1)[0],'로그아웃 실패');
});
test('record imports reject HTML game counts and prototype keys',async()=>{
  const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
  const decoder=html.slice(html.indexOf('async function decRec('),html.indexOf('async function copyText('));
  const dec=vm.runInNewContext(decoder+';decRec');
  const valid={careerVersion:2,games:2,bat:{},pit:{}};
  assert.equal((await dec(JSON.stringify(valid))).games,2);
  assert.equal(await dec(JSON.stringify({...valid,games:'<img src=x onerror=alert(1)>'})),null);
  assert.equal(await dec('{"careerVersion":2,"games":1,"bat":{"__proto__":{"polluted":1}},"pit":{}}'),null);
  assert.equal(await dec(JSON.stringify({...valid,games:-1})),null);
  assert.equal(await dec(JSON.stringify({...valid,bat:[]})),null);
});
test('compressed imports round-trip and oversized expansion is rejected',async()=>{
  const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
  const code=html.slice(html.indexOf('async function pipeBytes('),html.indexOf('async function copyText('));
  const dec=vm.runInNewContext(code+';decRec',{Blob,Response,TextEncoder,TextDecoder,DecompressionStream,CompressionStream,Uint8Array,
    ub64:t=>new Uint8Array(Buffer.from(t,'base64url'))});
  const encode=d=>'#rec=z'+require('node:zlib').deflateRawSync(Buffer.from(JSON.stringify(d))).toString('base64url');
  const valid={careerVersion:2,games:2,bat:{},pit:{}};
  assert.equal((await dec(encode(valid))).games,2);
  assert.equal(await dec(encode({...valid,padding:'x'.repeat(2000001)})),null);
});
test('late career migration cannot consume guest records after account switch',async()=>{
  const a=account(),html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8'),saved=deferred(),writing=deferred();
  const start=html.indexOf('async function careerOnLogin('),end=html.indexOf('async function cloudPush(',start);
  Object.assign(a.c,{careerBlank:()=>({careerVersion:2,games:0,bat:{},pit:{}}),careerAdd:(c,g)=>({...c,games:c.games+g.games}),CAR:{},CAREER_U:'career_',CAREER_KEY:'guest_career'});
  a.saved.set('guest_career',JSON.stringify({games:3,bat:{},pit:{}}));
  a.c.getCareer=async()=>null;a.c.setCareer=()=>{writing.resolve();return saved.promise};
  vm.runInContext('fsGetCareer=getCareer;fsSetCareer=setCareer;'+html.slice(start,end),a.c);
  const pending=vm.runInContext('careerOnLogin("alice")',a.c);await writing.promise;
  a.accInvalidate();a.ACC.uid='bob';a.ACC.auth.currentUser=a.user('bob');saved.resolve();await pending;
  assert.equal(JSON.parse(a.saved.get('guest_career')).games,3);assert.equal(a.saved.has('guest_career_bak'),false);
});
test('service worker bypasses authenticated and no-store responses',()=>{
  let handler;const c=vm.createContext({URL,location:{origin:'https://example.test'},self:{registration:{scope:'https://example.test/'},addEventListener:(name,fn)=>{if(name==='fetch')handler=fn}}});
  vm.runInContext(fs.readFileSync(path.join(ROOT,'sw.js'),'utf8'),c);
  for(const request of [new Request('https://example.test/private',{headers:{Authorization:'Bearer fixture'}}),new Request('https://example.test/private',{cache:'no-store'}),new Request('https://firestore.googleapis.com/v1/fixture')]){
    let cached=false;handler({request,respondWith(){cached=true}});assert.equal(cached,false);
  }
});
test('secret scan redacts values and only allows exact Firebase fingerprints and paths',()=>{
  const secret=['ghp','_','a'.repeat(36)].join('');const hits=scanText('fixture.js',secret);
  assert.equal(hits[0].kind,'github-token');assert.equal(JSON.stringify(hits).includes(secret),false);
  const google=['AI','za','b'.repeat(35)].join(''),digest=require('node:crypto').createHash('sha256').update(google).digest('hex');
  const allowed=[{sha256:digest,paths:['client.js']}];
  assert.equal(scanText('client.js',google,allowed).length,0);assert.equal(scanText('server.js',google,allowed).length,1);
  assert.equal(scanText('client.js',google.slice(0,-1)+'c',allowed).length,1);
  assert.equal(scanText('.env','FIXTURE=value').length,1);
});
test('published HTML scripts compile after release security updates',()=>{
  const files=['index.html',...fs.readdirSync(path.join(ROOT,'versions')).filter(n=>n.endsWith('.html')).map(n=>'versions/'+n)];
  for(const file of files){const html=fs.readFileSync(path.join(ROOT,file),'utf8');
    for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
      if(/\bsrc\s*=|application\/json/i.test(m[1]))continue;
      assert.doesNotThrow(()=>new vm.Script(m[2],{filename:file}),file);
    }
  }
});
test('editor key login locks after 5 failures and unlocks later',()=>{
  const {createLoginGuard}=require('./login-guard.cjs');let t=0;const g=createLoginGuard({now:()=>t});
  for(let i=1;i<=4;i++){assert.equal(g.fail('ip'),i);assert.equal(g.locked('ip'),0)}
  g.fail('ip');assert.ok(g.locked('ip')>0);assert.equal(g.locked('other'),0);
  t+=15*60*1000;assert.equal(g.locked('ip'),0);g.fail('ip');g.success('ip');assert.equal(g.locked('ip'),0);
});
test('record file upload accepts only small JSON files',()=>{
  const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
  const ok=vm.runInNewContext(html.slice(html.indexOf('function uploadOk('),html.indexOf('/* ===== 기록 링크'))+';uploadOk');
  const f=(name,type,size)=>({name,type,size}),J=['json'],T=['application/json','text/'];
  assert.equal(ok(f('rec.json','application/json',100),J,T,2000000),'');
  assert.equal(ok(f('rec.json','',100),J,T,2000000),'');
  assert.match(ok(f('rec.html','text/html',100),J,T,2000000),/종류/);
  assert.match(ok(f('rec.json','image/png',100),J,T,2000000),/종류/);
  assert.match(ok(f('rec.json','application/json',2000001),J,T,2000000),/너무 커요/);
});

test('saved values of the wrong shape fall back to defaults instead of breaking startup',()=>{
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8'),line=html.match(/const LS=\{get\(k,d\)[^\n]*/)[0];
 const get=(raw,d)=>require('node:vm').runInNewContext(line+';JSON.stringify(LS.get("k",D))',{localStorage:{getItem:()=>raw},D:d});
 for(const raw of ['{','{}','-1','1e308','"x"','null','true',''])assert.equal(get(raw,['a']),'["a"]',raw);
 for(const raw of ['[]','-1','"x"','null'])assert.equal(get(raw,{a:1}),'{"a":1}',raw);
 assert.equal(get('["b"]',['a']),'["b"]');assert.equal(get('false',true),'false');assert.equal(get('{"b":2}',null),'{"b":2}');
 assert.match(html,/LS\.get\('dny_specials',JSON/);assert.match(html,/LS\.get\('dny_specials_seen',DEFAULT/);
});

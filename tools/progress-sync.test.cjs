const test=require('node:test'),assert=require('node:assert/strict'),S=require('../assets/progress-sync.js');
const career=name=>[JSON.stringify({v:2,stage:'pro',player:{name,age:20,role:'B',stats:{contact:71}},rng:{s:321},seasonNo:2})];
const manager=day=>[JSON.stringify({v:1,me:'c01',clubs:{c01:{},c02:{}},players:{},year:2027,day,phase:'season'}),JSON.stringify({v:1,inn:5,t:[{club:'c01'},{club:'c02'}]})];
class Store{
  constructor(){this.m=new Map();}
  getItem(k){return this.m.has(k)?this.m.get(k):null}
  setItem(k,v){this.m.set(k,String(v))}
  removeItem(k){this.m.delete(k)}
}
function put(storage,mode,values){S.KEYS[mode].forEach((k,i)=>storage.setItem(k,values[i]));}
const no=()=>({ok:false,status:404,json:async()=>({error:{status:'NOT_FOUND',message:'Document not found'}})});
function cloud(){
  const docs=new Map();let rev=0,calls=0;
  const req=uid=>async(path,opt)=>{
    ++calls;
    if(path===':commit'){
      assert.equal(opt.method,'POST');const {writes}=JSON.parse(opt.body);assert.equal(writes.length,1);
      const write=writes[0], match=write.update.name.match(/^projects\/demo-bb-security\/databases\/default\/documents\/users\/([A-Za-z0-9_-]+)\/progress\/(career|manager)$/);
      assert.ok(match);assert.equal(match[1],uid);const key=uid+'/'+match[2], val=docs.get(key);
      if(!val||write.currentDocument.updateTime!==val.updateTime)return {ok:false,status:400,json:async()=>({error:{status:'FAILED_PRECONDITION'}})};
      docs.set(key,{fields:write.update.fields,updateTime:'2026-12-30T12:00:'+String(++rev).padStart(2,'0')+'Z'});return {ok:true,status:200};
    }
    const mode=path.match(/^\/progress\/(career|manager)/)?.[1];assert.ok(mode);
    const key=uid+'/'+mode, val=docs.get(key);
    if(!opt)return val?{ok:true,status:200,json:async()=>structuredClone(val)}:no();
    const q=new URLSearchParams(path.split('?')[1]);
    assert.equal(q.get('currentDocument.exists'),'false');assert.equal(q.has('currentDocument.updateTime'),false);if(val)return {ok:false,status:412};
    const body=JSON.parse(opt.body);docs.set(key,{fields:body.fields,updateTime:'2026-12-30T12:00:'+String(++rev).padStart(2,'0')+'Z'});return {ok:true,status:200};
  };
  return {req,docs,calls:()=>calls};
}
function client(storage,c,uid='A',active=()=>true){return S.session({storage,request:c.req(uid),documentName:mode=>'projects/demo-bb-security/databases/default/documents/users/'+uid+'/progress/'+mode,uid,active});}
test('career: two devices, explicitly upload and restore; local previous snapshot retained',async()=>{
  const a=new Store(),b=new Store(),c=cloud(),aa=client(a,c),bb=client(b,c);put(a,'career',career('선수1'));put(b,'career',career('선수2'));
  assert.equal(c.calls(),0);await aa.upload(await aa.compare('career'));const q=await bb.compare('career');assert.deepEqual(q.remote,career('선수1'));await bb.download(q);
  assert.deepEqual(S.snapshot(b,'career'),career('선수1'));assert.deepEqual(JSON.parse(b.getItem(S.backupKey('A','career'))),career('선수2'));
  bb.undo('career',S.snapshot(b,'career'));assert.deepEqual(S.snapshot(b,'career'),career('선수2'));
});
test('manager: snapshot preserves season and live game together',async()=>{
  const a=new Store(),b=new Store(),c=cloud();put(a,'manager',manager(23));put(b,'manager',manager(7));await client(a,c).upload(await client(a,c).compare('manager'));
  const x=client(b,c);await x.download(await x.compare('manager'));assert.deepEqual(S.snapshot(b,'manager'),manager(23));assert.deepEqual(JSON.parse(b.getItem(S.backupKey('A','manager'))),manager(7));
});
test('same account stale first-write and update CAS conflicts cannot overwrite another device',async()=>{
 const a=new Store(),b=new Store(),c=cloud(),aa=client(a,c),bb=client(b,c);put(a,'career',career('first'));put(b,'career',career('second'));
 const x=await aa.compare('career'),y=await bb.compare('career');await aa.upload(x);await assert.rejects(bb.upload(y),/다른 기기/);
 const p=await aa.compare('career');put(a,'career',career('third'));const newer=await aa.compare('career'),stale=await bb.compare('career');await aa.upload(newer);await assert.rejects(bb.upload(stale),/다른 기기/);await assert.rejects(aa.download(p),/다른 기기/);
 assert.deepEqual((await bb.compare('career')).remote,career('third'));
});
test('different local accounts never share cloud mode checkpoints and sign-out blocks operations',async()=>{
 const a=new Store(),c=cloud();put(a,'career',career('first'));let logged=true;const aa=client(a,c,'A',()=>logged);
 await aa.upload(await aa.compare('career'));assert.equal((await client(a,c,'B').compare('career')).remote,null);
 const q=await aa.compare('career');logged=false;const before=c.calls();await assert.rejects(aa.upload(q),/로그인 계정/);assert.equal(c.calls(),before);
});
test('local concurrent changes abort replacement; corrupt/incompatible saves rejected',async()=>{
 const a=new Store(),c=cloud(),aa=client(a,c);put(a,'career',career('first'));await aa.upload(await aa.compare('career'));put(a,'career',career('second'));
 const q=await aa.compare('career');put(a,'career',career('third'));await assert.rejects(aa.download(q),/이 기기/);await assert.rejects(aa.upload(q),/이 기기/);
 assert.deepEqual(S.snapshot(a,'career'),career('third'));assert.throws(()=>S.validate('career',['{"__proto__":{},"player":{}}']),/저장값/);
 const enc=await S.encode('manager',manager(10));await assert.rejects(S.decode('career',enc),/형식/);
});
test('storage failure before backup leaves local data untouched; no cloud upload from empty device',async()=>{
 const a=new Store(),c=cloud(),aa=client(a,c);put(a,'career',career('first'));await aa.upload(await aa.compare('career'));
 const b=new Store();put(b,'career',career('second'));const bb=client(b,c),q=await bb.compare('career'),set=b.setItem.bind(b);
 b.setItem=(k,v)=>{if(k.startsWith('dny-progress-backup:'))throw Error('quota');set(k,v);};
 await assert.rejects(bb.download(q));assert.deepEqual(S.snapshot(b,'career'),career('second'));
 await assert.rejects(client(new Store(),c).upload(await client(new Store(),c).compare('manager')),/진행 기록 없음/);
});
test('denied callable fails closed; never uses account archive/economy routes',async()=>{
 const a=new Store();put(a,'career',career('first'));const x=S.session({storage:a,uid:'A',active:()=>true,request:async(path)=>{assert.equal(path,'/progress/career');return {ok:false,status:403}}});
 await assert.rejects(x.compare('career'),/권한/);assert.deepEqual(S.snapshot(a,'career'),career('first'));
});
test('replacing existing cloud save keeps previous remote copy locally; backup quota fails closed',async()=>{
 const a=new Store(),b=new Store(),c=cloud(),aa=client(a,c),bb=client(b,c);put(a,'career',career('first'));put(b,'career',career('second'));
 await aa.upload(await aa.compare('career'));await bb.upload(await bb.compare('career'));assert.deepEqual(JSON.parse(b.getItem(S.backupKey('A','career','cloud'))),career('first'));
 bb.undo('career',S.snapshot(b,'career'),'cloud');assert.deepEqual(S.snapshot(b,'career'),career('first'));
 put(a,'career',career('third'));let saved=a.setItem.bind(a);a.setItem=(k,v)=>{if(k.startsWith('dny-progress-cloud-backup:'))throw Error('quota');saved(k,v);};
 const q=await aa.compare('career');await assert.rejects(aa.upload(q),/덮어쓰지/);assert.deepEqual((await aa.compare('career')).remote,career('second'));
});

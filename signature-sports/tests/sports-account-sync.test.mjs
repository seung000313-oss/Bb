import test from 'node:test';import assert from 'node:assert/strict';
import {createSportsSync,firestoreSports,packSave,unpackSave,SYNC_OPT,CACHE_PREFIX} from '../app/account-sync.mjs';
import {emptySave} from '../core/save.mjs';
const blank=()=>emptySave(), save=id=>({...blank(),settings:{...blank().settings,sound:id===1}});
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
const auth=()=>{const listeners=[];return {currentUser:{uid:'A',getIdToken:async()=>'test-token'},onAuthStateChanged:f=>{listeners.push(f);return ()=>{};},set(uid){this.currentUser=uid?{uid,getIdToken:async()=>'test-token'}:null;for(const f of listeners)f(this.currentUser);}};};
const packs={};
const doc=(s,rev=1)=>({save:s,rev,updateTime:'time-'+rev});
const fake=(initial=null)=>{let value=initial,puts=0;return {async get(){return value;},async put(uid,s,base){puts++;if((base?.updateTime||null)!==(value?.updateTime||null))throw Object.assign(Error('conflict'),{code:'conflict'});value=doc(s,(value?.rev||0)+1);return value;},set(v){value=v;},get puts(){return puts;}};};
const setup=(opts={})=>{const a=auth(),r=opts.remote??fake(),db=storage(),applied=[];const c=createSportsSync({auth:a,remote:r,packs,storage:db,getGuest:()=>blank(),onApply:(s,u)=>applied.push([s,u]),delay:600000});return {a,r,db,c,applied};};
test('compressed payload round-trip and malformed payload fail closed',async()=>{const p=await packSave(save(1));assert.deepEqual(await unpackSave(p.payload,p.encoding,packs),save(1));await assert.rejects(unpackSave('%%%%','utf8',packs));await assert.rejects(unpackSave(p.payload,'bad',packs));});
test('initial account lookup never writes; local progress writes once only on user/manual sync and is UID-scoped',async()=>{const {c,db,r,a,applied}=setup();try{assert(await c.connect());assert.equal(r.puts,0);assert.equal(db.getItem(SYNC_OPT),'1');c.saveLocal(save(0));await c.flush({manual:true});assert.equal(r.puts,1);assert.equal(c.status().dirty,false);assert(db.getItem(CACHE_PREFIX+'A'));a.set('B');assert.equal(c.uid,null);assert.equal(applied.at(-1)[0],null);assert(!db.getItem(CACHE_PREFIX+'B'));}finally{c.dispose();}});
test('optimistic write detects concurrent device update and preserves both copies until choice',async()=>{const {c,r,db}=setup({remote:fake(doc(save(1)))});try{await c.connect();c.saveLocal(save(0));r.set(doc(save(1),2));assert.equal(await c.flush({manual:true}),false);assert(c.status().conflict);assert.equal(JSON.parse(db.getItem(CACHE_PREFIX+'A')).save.settings.sound,false);await c.choose('cloud');assert.equal(c.status().rev,2);assert(db.getItem(CACHE_PREFIX+'A:backup'));assert(!c.status().dirty);}finally{c.dispose();}});
test('in-flight stale response cannot modify a later account',async()=>{let resolve;const remote={get(){return new Promise(r=>resolve=r);}};const {c,a,applied}=setup({remote});const promise=c.connect();a.set('B');resolve(doc(save(1)));assert.equal(await promise,false);assert(!applied.some(([s,u])=>s&&u==='A'));c.dispose();});
test('permission failure never creates a document and never accepts remote as guest',async()=>{const remote={async get(){throw Object.assign(Error('no'),{code:'permission-denied'});},async put(){throw Error('unexpected write');}};const {c,db,applied}=setup({remote});assert.equal(await c.connect(),false);assert.equal(c.status().error,'permission-denied');assert(!db.getItem(SYNC_OPT));assert.equal(applied.length,0);c.dispose();});
test('Firestore REST requests are scoped to UID/default DB, bearer and strict create/update preconditions',async()=>{const a=auth(),calls=[],fetcher=async(url,options)=>{calls.push({url,options});return {ok:true,status:200,json:async()=>({updateTime:'new-time'})};};const r=firestoreSports({projectId:'demo-test-only',auth:a,packs,fetcher});
 await r.put('A',blank(),null);await r.put('A',blank(),{rev:1,updateTime:'original-time'});
 assert(calls.every(c=>c.url.includes('/databases/default/documents/users/A/sportsSaves/integrated')&&c.options.headers.Authorization==='Bearer test-token'&&c.options.cache==='no-store'));assert(calls[0].url.endsWith('currentDocument.exists=false'));assert(calls[1].url.endsWith('currentDocument.updateTime=original-time'));await assert.rejects(r.put('B',blank(),null));});
import {loadPack,loadEleven,FORM,FORM11} from './helpers.mjs';
import {newCareer} from '../core/career/flow.mjs';
test('real Five/Eleven guest careers retained until explicit initial import; same account reads on second device',async()=>{
 const p={five:loadPack(),eleven:loadEleven()},guest={...blank(),careers:{five:newCareer(71,FORM,p.five),eleven:newCareer(73,FORM11,p.eleven)}},r=fake(),a=auth(),db=storage();let active=null;
 const c=createSportsSync({auth:a,remote:r,packs:p,storage:db,getGuest:()=>guest,onApply:s=>active=s,delay:600000});
 try{assert.equal(await c.connect(),false);assert(c.status().conflict);assert.equal(r.puts,0);assert.equal(active,null);assert(await c.choose('local'));assert.equal(r.puts,1);assert.deepEqual(active,guest);
 const c2=createSportsSync({auth:auth(),remote:r,packs:p,storage:storage(),getGuest:()=>blank(),onApply:s=>active=s,delay:600000});try{assert(await c2.connect());assert.deepEqual(active,guest);}finally{c2.dispose();}
 }finally{c.dispose();}
});

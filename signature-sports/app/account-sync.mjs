// Account sync is private to a Firebase UID; no reads/writes of Nine's rewards or save fields.
import { parseSave, MAX_SAVE_BYTES } from '../core/save.mjs';
export const SYNC_OPT='signature-sports:cloud-enabled:v1';
export const CACHE_PREFIX='signature-sports:cloud-cache:v1:';
const MAX_PACK=720000, MAX_DECODE=MAX_SAVE_BYTES*4;
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const err=code=>Object.assign(Error(code),{code});
const json=save=>JSON.stringify(save);
const same=(a,b)=>json(a)===json(b);
export const hasProgress=s=>['careers','managers','play'].some(k=>Object.keys(s?.[k]||{}).length)||!!s?.hall?.length;
const encode64=a=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
const decode64=s=>{if(typeof s!=='string'||s.length>Math.ceil(MAX_PACK/3)*4)throw err('too-large');return Uint8Array.from(atob(s),c=>c.charCodeAt(0));};
async function readBounded(stream,limit){const reader=stream.getReader(),parts=[];let n=0;try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit){await reader.cancel();throw err('too-large');}parts.push(value);}}finally{reader.releaseLock();}const out=new Uint8Array(n);let p=0;for(const a of parts){out.set(a,p);p+=a.length;}return out;}
export async function packSave(save){
  const raw=encoder.encode(json(save));if(raw.length>MAX_DECODE)throw err('too-large');
  let body=raw,encoding='utf8';
  if(typeof CompressionStream!=='undefined'){body=await readBounded(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip')),MAX_PACK);encoding='gzip';}
  if(body.length>MAX_PACK)throw err('too-large');
  return {payload:encode64(body),encoding};
}
export async function unpackSave(payload,encoding,packs){
  let a=decode64(payload);if(a.length>MAX_PACK)throw err('too-large');
  if(encoding==='gzip'){if(typeof DecompressionStream==='undefined')throw err('compression-unsupported');a=await readBounded(new Blob([a]).stream().pipeThrough(new DecompressionStream('gzip')),MAX_DECODE);}
  else if(encoding!=='utf8')throw err('invalid-record');
  const r=parseSave(decoder.decode(a),packs);if(r.broken)throw err('invalid-record');return r.save;
}
export function firestoreSports({projectId,auth,packs,fetcher=fetch}){
  const baseURL='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(projectId)+'/databases/default/documents';
  const docPath=uid=>'/users/'+encodeURIComponent(uid)+'/sportsSaves/integrated';
  const url=uid=>baseURL+docPath(uid);
  async function request(uid,suffix,opts,signal){
    const u=auth.currentUser;if(!u||u.uid!==uid)throw err('account-changed');
    const token=await u.getIdToken();if(signal?.aborted||auth.currentUser?.uid!==uid)throw err('account-changed');
    const response=await fetcher(suffix===':commit'?baseURL+suffix:url(uid)+suffix,{...opts,cache:'no-store',signal,headers:{...opts?.headers,Authorization:'Bearer '+token}});
    if(signal?.aborted||auth.currentUser?.uid!==uid)throw err('account-changed');return response;
  }
  return {
    async get(uid,signal){const res=await request(uid,'',{},signal);if(res.status===404){const body=await res.json().catch(()=>({}));if(/database .*does not exist/i.test(body.error?.message||''))throw err('database');return null;}if(!res.ok)throw err(res.status===403?'permission-denied':res.status===401?'unauthenticated':'network');
      const d=await res.json(),f=d.fields||{},rev=Number(f.rev?.integerValue);if(!Number.isSafeInteger(rev)||rev<1||!d.updateTime||f.schema?.integerValue!=='1')throw err('invalid-record');
      const save=await unpackSave(f.payload?.bytesValue,f.encoding?.stringValue,packs);return {save,rev,updateTime:d.updateTime};
    },
    async put(uid,save,base,signal){const p=await packSave(save),rev=(base?.rev||0)+1;
      const pre=base?{updateTime:base.updateTime}:{exists:false};
      const fields={schema:{integerValue:'1'},rev:{integerValue:String(rev)},encoding:{stringValue:p.encoding},payload:{bytesValue:p.payload}};
      const name='projects/'+projectId+'/databases/default/documents'+docPath(uid);
      const res=await request(uid,':commit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({writes:[{update:{name,fields},currentDocument:pre}]})},signal);
      if([409,412].includes(res.status))throw err('conflict');
      if(!res.ok){const j=await res.json().catch(()=>({}));if(j.error?.status==='FAILED_PRECONDITION'||j.error?.status==='ALREADY_EXISTS')throw err('conflict');throw err(res.status===403?'permission-denied':res.status===401?'unauthenticated':'network');}
      const d=await res.json(),updateTime=d.writeResults?.[0]?.updateTime;if(!updateTime)throw err('invalid-record');return {save,rev,updateTime};
    }
  };
}
// Only an explicit selection can import guest data or resolve divergent revisions.
// The local cache is never visible to another signed-in UID; dirty data survives offline.
export function createSportsSync({auth,remote,packs,storage=localStorage,getGuest,onApply,onStatus=()=>{},clock=()=>Date.now(),delay=60000}){
  let uid=null,epoch=0,controller=null,timer=null,busy=false,record=null,conflict=null,changed=false,lastWrite=0,enabled=false,error=null;
  const current=(u,e)=>uid===u&&epoch===e&&auth.currentUser?.uid===u;
  const cacheKey=u=>CACHE_PREFIX+u;
  const status=()=>({uid,enabled,busy,error,conflict:!!conflict,dirty:!!record?.dirty,rev:record?.base?.rev||0});
  const notify=()=>onStatus(status());
  const read=u=>{try{const raw=JSON.parse(storage.getItem(cacheKey(u)));if(!raw)return null;const parsed=parseSave(json(raw.save),packs);if(parsed.broken)return null;const base=raw.base&&Number.isSafeInteger(raw.base.rev)&&raw.base.rev>0&&typeof raw.base.updateTime==='string'?{rev:raw.base.rev,updateTime:raw.base.updateTime}:null;return {save:parsed.save,base,dirty:raw.dirty===true};}catch{return null;}};
  const persist=()=>{if(!uid||!record)return false;try{storage.setItem(cacheKey(uid),json(record));return true;}catch{error='local-storage-full';notify();return false;}};
  function cancel(){epoch++;clearTimeout(timer);timer=null;controller?.abort();controller=null;busy=false;enabled=false;error=null;conflict=null;record=null;changed=false;lastWrite=0;uid=null;}
  function schedule(){clearTimeout(timer);if(enabled&&record?.dirty&&!busy&&!error&&!conflict)timer=setTimeout(()=>flush(),Math.max(delay,delay-(clock()-lastWrite)));}
  function apply(save){record.save=save;persist();onApply(save,uid);}
  async function connect({auto=false}={}){
    const user=auth.currentUser;if(!user)return false;
    cancel();uid=user.uid;const e=epoch,u=uid;controller=new AbortController();busy=true;record=read(u);notify();
    try{const r=await remote.get(u,controller.signal);if(!current(u,e))return false;
      const guest=getGuest(),base=r?{rev:r.rev,updateTime:r.updateTime}:null;
      if(record){
        if(record.dirty&&((record.base?.updateTime||null)!==(base?.updateTime||null))){
          if(r&&same(record.save,r.save)){record={save:r.save,base,dirty:false};}
          else conflict={local:record.save,cloud:r?.save||null,base};
        }else if(!record.dirty&&r)record={save:r.save,base,dirty:false};
        else if(!record.dirty&&!r&&record.base)conflict={local:record.save,cloud:null,base};
      }else if(r){record={save:r.save,base,dirty:false};if(hasProgress(guest)&&!auto&&!same(guest,r.save))conflict={local:guest,cloud:r.save,base,guest:true};}
      else if(hasProgress(guest)){record={save:guest,base:null,dirty:false};conflict={local:guest,cloud:null,base:null,guest:true};}
      else record={save:guest,base:null,dirty:false};
      enabled=!conflict;if(!conflict){storage.setItem(SYNC_OPT,'1');apply(record.save);}else if(auto&&!conflict.guest){apply(record.save);}
    }catch(ex){if(!current(u,e))return false;error=ex.code||'network';if(record){enabled=false;apply(record.save);}}
    finally{if(current(u,e)){busy=false;notify();schedule();}}
    return current(u,e)&&!error&&!conflict;
  }
  function saveLocal(save){if(!uid||!record||!current(uid,epoch))return false;
    const r=parseSave(json(save),packs);if(r.broken)return false;
    if(!same(r.save,record.save)){record.save=r.save;record.dirty=true;changed=true;if(conflict&&!conflict.guest)conflict.local=r.save;}
    const ok=persist();schedule();notify();return ok;
  }
  async function flush({manual=false}={}){
    if(!uid||!record||busy||conflict||!current(uid,epoch)||(!enabled&&!manual))return false;
    if(!record.dirty)return true;
    clearTimeout(timer);busy=true;error=null;changed=false;const u=uid,e=epoch,snapshot=record.save,base=record.base;notify();
    try{const r=await remote.put(u,snapshot,base,controller.signal);if(!current(u,e))return false;record.base={rev:r.rev,updateTime:r.updateTime};record.dirty=changed||!same(record.save,snapshot);lastWrite=clock();persist();enabled=true;return true;}
    catch(ex){if(!current(u,e))return false;error=ex.code||'network';if(error==='conflict'){try{const r=await remote.get(u,controller.signal);if(current(u,e)){conflict={local:record.save,cloud:r?.save||null,base:r?{rev:r.rev,updateTime:r.updateTime}:null};}}catch{/* local dirty record retained */}}return false;}
    finally{if(current(u,e)){busy=false;notify();schedule();}}
  }
  async function choose(which){
    if(!uid||!conflict||busy||!current(uid,epoch)||!['local','cloud'].includes(which))return false;
    const c=conflict;if(which==='cloud'&&!c.cloud)return false;
    // Retain displaced account snapshot as a separate backup, never erase guest.
    try{if(!c.guest)storage.setItem(cacheKey(uid)+':backup',json({save:c.local,base:record?.base,dirty:true}));}catch{error='local-storage-full';notify();return false;}
    record={save:which==='local'?c.local:c.cloud,base:c.base,dirty:which==='local'};
    conflict=null;error=null;enabled=true;storage.setItem(SYNC_OPT,'1');apply(record.save);notify();if(record.dirty)return flush({manual:true});return true;
  }
  function stop(){cancel();try{storage.removeItem(SYNC_OPT);}catch{}notify();}
  // Abort old requests as soon as Firebase switches accounts; no old token/response can affect the new session.
  const unsubscribe=auth.onAuthStateChanged?.(user=>{if(uid&&user?.uid!==uid){stop();onApply(null,null);}});
  return {connect,saveLocal,flush,choose,stop,status,dispose(){stop();unsubscribe?.();},get conflict(){return conflict;},get uid(){return uid;}};
}

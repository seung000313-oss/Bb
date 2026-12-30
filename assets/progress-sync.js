/* Explicit account-scoped checkpoint transfer; never writes economy/archive fields. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.NineProgressSync=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const KEYS={career:['dny-career:career'],manager:['dny-manager:save','dny-manager:live']};
  const LIMIT=2400000, PACK=850000, BAD=new Set(['__proto__','constructor','prototype']);
  function check(b,msg){if(!b)throw Error(msg);}
  function inspect(str){
    check(typeof str==='string'&&str.length<=LIMIT,'세이브 용량 초과');
    return JSON.parse(str,(k,v)=>{check(!BAD.has(k),'지원하지 않는 저장값');return v;});
  }
  function validate(mode,values){
    check(KEYS[mode]&&Array.isArray(values)&&values.length===KEYS[mode].length,'저장 형식 오류');
    check(values.every(v=>v===null||typeof v==='string'),'저장 형식 오류');
    check(values[0]!==null,'진행 기록 없음');
    check(values.reduce((n,s)=>n+(s||'').length,0)<=LIMIT,'세이브 용량 초과');
    let main=inspect(values[0]); check(main&&typeof main==='object'&&!Array.isArray(main),'저장 형식 오류');
    if(mode==='career'){
      check(['hs','draft','pro','retired'].includes(main.stage)&&main.player&&['B','P','TW'].includes(main.player.role)&&main.player.stats&&typeof main.rng?.s==='number','선수키우기 기록 오류');
    }else{
      check(main.v===1&&main.players&&main.clubs&&main.clubs[main.me]&&['market','season','post','review','draft','fired'].includes(main.phase)&&Number.isInteger(main.year)&&Number.isInteger(main.day),'감독모드 기록 오류');
      if(values[1]!==null){let live=inspect(values[1]);check(live&&live.v===1&&Array.isArray(live.t)&&live.t.length===2&&live.t.every(t=>main.clubs[t.club])&&Number.isInteger(live.inn),'진행 경기 기록 오류');}
    }
    return values;
  }
  function snapshot(storage,mode){return KEYS[mode].map(k=>storage.getItem(k));}
  function same(a,b){return !!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);}
  function backupKey(uid,mode,kind){check(/^[a-zA-Z0-9_-]{1,128}$/.test(uid)&&KEYS[mode],'계정 오류');return (kind==='cloud'?'dny-progress-cloud-backup:':'dny-progress-backup:')+uid+':'+mode;}
  function setValues(storage,mode,values){KEYS[mode].forEach((k,i)=>values[i]===null?storage.removeItem(k):storage.setItem(k,values[i]));}
  function restore(storage,mode,uid,expected,values){
    validate(mode,values); check(same(snapshot(storage,mode),expected),'이 기기의 기록이 변경되었습니다. 다시 비교해 주세요.');
    const k=backupKey(uid,mode),prior=storage.getItem(k);
    // Keep the original local snapshot until replacement succeeds, even if local storage is nearly full.
    storage.setItem(k,JSON.stringify(expected));
    try{setValues(storage,mode,values);}
    catch(e){try{setValues(storage,mode,expected);}catch(_){}throw Error('기기 저장 공간이 부족해 복원하지 못했습니다. 이전 기록은 백업에 남아 있습니다.');}
    return prior!==null;
  }
  function restoreBackup(storage,mode,uid,expected,kind){
    const k=backupKey(uid,mode,kind),raw=storage.getItem(k);check(raw!==null,'백업 없음');
    check(raw.length<=LIMIT*6+100,'백업 용량 초과');const values=JSON.parse(raw);check(Array.isArray(values)&&values.length===KEYS[mode].length&&values.every(v=>v===null||typeof v==='string'),'백업 오류');
    if(values[0]!==null)validate(mode,values);else check(values.every(v=>v===null),'백업 오류');
    check(same(snapshot(storage,mode),expected),'이 기기의 기록이 변경되었습니다. 다시 비교해 주세요.');
    try{setValues(storage,mode,values);storage.setItem(k,JSON.stringify(expected));}
    catch(e){try{setValues(storage,mode,expected);storage.setItem(k,raw);}catch(_){}throw Error('백업 복원에 실패했습니다.');}
  }
  async function streamBytes(bytes,stream,cap){
    const rd=new Blob([bytes]).stream().pipeThrough(stream).getReader(),chunks=[];let n=0;
    try{while(true){const {done,value}=await rd.read();if(done)break;n+=value.byteLength;check(n<=cap,'세이브 용량 초과');chunks.push(value);}}
    catch(e){try{await rd.cancel();}catch(_){}throw e;}
    let out=new Uint8Array(n),offset=0;for(const q of chunks){out.set(q,offset);offset+=q.byteLength}return out;
  }
  function base64(bytes){let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+16384));return btoa(s);}
  function unbase64(text){check(typeof text==='string'&&text.length<=Math.ceil(PACK/3)*4,'클라우드 세이브 용량 초과');const s=atob(text);return Uint8Array.from(s,c=>c.charCodeAt(0));}
  async function encode(mode,values){
    validate(mode,values);const raw=new TextEncoder().encode(JSON.stringify({v:1,mode,values}));check(raw.length<=LIMIT,'세이브 용량 초과');
    const encoding=typeof CompressionStream==='function'?'gzip':'plain';
    const p=encoding==='gzip'?await streamBytes(raw,new CompressionStream('gzip'),PACK):raw;
    check(p.byteLength<=PACK,'클라우드 세이브 용량 초과 (기기 기록은 유지됩니다)');
    return {schema:{integerValue:'1'},mode:{stringValue:mode},encoding:{stringValue:encoding},payload:{bytesValue:base64(p)}};
  }
  async function decode(mode,fields){
    check(+fields?.schema?.integerValue===1&&fields?.mode?.stringValue===mode,'클라우드 세이브 형식 오류');
    const encoding=fields.encoding?.stringValue, p=unbase64(fields.payload?.bytesValue);
    check(p.byteLength<=PACK&&['gzip','plain'].includes(encoding),'클라우드 세이브 형식 오류');
    const bytes=encoding==='gzip'?await streamBytes(p,new DecompressionStream('gzip'),LIMIT):p;
    const obj=inspect(new TextDecoder('utf-8',{fatal:true}).decode(bytes));check(obj.v===1&&obj.mode===mode,'클라우드 세이브 형식 오류');
    return validate(mode,obj.values);
  }
  function session({storage,request,documentName,active,uid,validateNative}){
    check(/^[a-zA-Z0-9_-]{1,128}$/.test(uid),'로그인이 필요합니다');
    const alive=()=>check(active(),'로그인 계정이 변경되었습니다.');
    const path=mode=>'/progress/'+mode;
    function validateReal(mode,values){validate(mode,values);if(validateNative)check(validateNative(mode,values)!==false,'게임이 읽을 수 없는 저장값입니다.');}
    async function compare(mode){
      alive();check(KEYS[mode],'모드 오류');const local=snapshot(storage,mode);
      let r=await request(path(mode));alive();
      if(r.status===404){const err=await r.json();alive();check(err?.error?.status==='NOT_FOUND'&&!/database.*does not exist/i.test(err?.error?.message||''),'클라우드 저장소를 확인해 주세요.');return {mode,local,remote:null,updated:null};}
      check(r.ok,r.status===403?'계정 저장 권한이 아직 설정되지 않았습니다.':'클라우드 기록을 읽지 못했습니다.');
      const j=await r.json(),remote=await decode(mode,j.fields);alive();validateReal(mode,remote);check(typeof j.updateTime==='string','클라우드 기록 버전 오류');
      return {mode,local,remote,updated:j.updateTime};
    }
    async function upload(info){
      alive();const {mode,local,remote,updated}=info;
      validateReal(mode,local);check(same(snapshot(storage,mode),local),'이 기기의 기록이 변경되었습니다. 다시 비교해 주세요.');
      if(same(local,remote))return 'same';
      const fields=await encode(mode,local);alive();check(same(snapshot(storage,mode),local),'이 기기의 기록이 변경되었습니다. 다시 비교해 주세요.');
      if(remote){try{storage.setItem(backupKey(uid,mode,'cloud'),JSON.stringify(remote));}catch(e){throw Error('기기 공간 부족으로 기존 계정 기록을 백업하지 못했습니다. 덮어쓰지 않았습니다.');}}
      // PATCH URL timestamps can be parsed as version 0 by Firestore emulator/REST.
      // The commit Write precondition is part of the atomic request body, never a separate comparison.
      let r;
      if(updated){
        check(typeof documentName==='function','클라우드 저장 설정이 없습니다.');
        const name=documentName(mode);
        check(typeof name==='string'&&name.endsWith('/documents/users/'+uid+'/progress/'+mode),'클라우드 저장 경로 오류');
        r=await request(':commit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({writes:[{update:{name,fields},currentDocument:{updateTime:updated}}]})});
      }else{
        r=await request(path(mode)+'?currentDocument.exists=false',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({fields})});
      }
      alive();
      if([409,412].includes(r.status))throw Error('다른 기기에서 기록이 바뀌었습니다. 다시 비교해 주세요.');
      if(r.status===400){const er=await r.json();alive();if(['FAILED_PRECONDITION','ALREADY_EXISTS','ABORTED'].includes(er?.error?.status))throw Error('다른 기기에서 기록이 바뀌었습니다. 다시 비교해 주세요.');}
      check(r.ok,r.status===403?'계정 저장 권한이 아직 설정되지 않았습니다.':'클라우드 저장 실패. 기기 기록은 유지됩니다.');
      return 'saved';
    }
    async function download(info){
      alive();
      // Revalidate server revision rather than restoring a checkpoint that another device superseded.
      const again=await compare(info.mode);
      check(again.updated===info.updated&&same(again.remote,info.remote),'다른 기기에서 기록이 바뀌었습니다. 다시 비교해 주세요.');
      alive();validateReal(info.mode,again.remote);restore(storage,info.mode,uid,info.local,again.remote);
    }
    function undo(mode,expected,kind){alive();restoreBackup(storage,mode,uid,expected,kind);}
    return {compare,upload,download,undo};
  }
  return {KEYS,snapshot,same,validate,encode,decode,restore,restoreBackup,backupKey,session};
});

// Main menu > 설정 > 계정·기록. Opening this dialog never contacts Firestore.
(function(root){
  'use strict';
  if(!root.document||!root.NineProgressSync)return;
  const S=root.NineProgressSync;
  root.nineProgressModal=function(){
    if(typeof ACC==='undefined'||!ACC.uid||!accActive(ACC.uid,ACC.epoch)){
      modal('<h3>진행 기록 동기화</h3><p>구글 계정으로 로그인해 주세요.</p><button id="ps-close" class="btn">닫기</button>',el=>el.querySelector('#ps-close').onclick=closeModal);return;
    }
    const uid=ACC.uid,epoch=ACC.epoch;
    function safeScreen(){
      return ['careerHost','managerHost'].every(id=>{const h=document.getElementById(id);return !h||h.style.display==='none';})&&(typeof G==='undefined'||!G||G.over);
    }
    if(!safeScreen()){modal('<h3>진행 기록 동기화</h3><p>경기를 마친 뒤 메인 화면에서 이용해 주세요.</p><button class="btn" id="ps-close">닫기</button>',el=>el.querySelector('#ps-close').onclick=closeModal);return;}
    const session=S.session({storage:root.localStorage,uid,active:()=>accActive(uid,epoch)&&safeScreen(),request:(path,opts)=>fsRequest(uid,path,opts),documentName:mode=>`projects/${FB_CONFIG.projectId}/databases/${FS_DB}/documents/users/${uid}/progress/${mode}`,validateNative:(mode,values)=>{
      if(mode==='manager'&&root.ManagerMode?.validateProgress)return root.ManagerMode.validateProgress(values);
      if(mode==='career'&&root.CareerReal?.validateProgress)return root.CareerReal.validateProgress(values[0]);
      return true;
    }});
    modal('<h3>진행 기록 동기화</h3><p id="ps-account" class="note"></p><p class="note">현재 기기의 진행 기록을 직접 선택해 계정에 저장하거나 다른 기기에서 불러옵니다. 자동 동기화하지 않습니다.</p><div class="row"><button class="btn gold" data-sync="career">선수키우기</button><button class="btn gold" data-sync="manager">감독모드</button></div><p id="ps-state" role="status" aria-live="polite" style="white-space:pre-line"></p><div class="row"><button id="ps-save" class="btn" disabled>계정에 저장</button><button id="ps-load" class="btn" disabled>계정에서 불러오기</button><button id="ps-undo" class="btn" disabled>기기 백업 복원</button><button id="ps-cloud-undo" class="btn" disabled>이전 계정 백업 복원</button></div><button class="btn sm gray" id="ps-close">닫기</button>',el=>{
      const by=id=>el.querySelector('#'+id),modeBtns=Array.from(el.querySelectorAll('[data-sync]'));
      let info=null,busy=false,mode=null;
      by('ps-account').textContent=ACC.name||'구글 계정';
      function status(t){if(el.isConnected)by('ps-state').textContent=t;}
      function buttons(){
        modeBtns.forEach(b=>b.disabled=busy);
        by('ps-save').disabled=busy||!info||!info.local[0]||S.same(info.local,info.remote);
        by('ps-load').disabled=busy||!info||!info.remote||S.same(info.local,info.remote);
        let backup=false;try{backup=!!mode&&localStorage.getItem(S.backupKey(uid,mode))!==null;}catch(e){}
        by('ps-undo').disabled=busy||!mode||!backup;let cloudBackup=false;try{cloudBackup=!!mode&&localStorage.getItem(S.backupKey(uid,mode,'cloud'))!==null;}catch(e){}by('ps-cloud-undo').disabled=busy||!mode||!cloudBackup;
      }
      function describe(m,v){
        if(!v?.[0])return '없음';
        try{const o=JSON.parse(v[0]);if(m==='manager')return o.year+'년 / '+o.day+'일차'+(v[1]?' / 경기 진행 중':'');
          return (o.player?.name||'선수')+' / '+(o.player?.age||'?')+'세 / '+(o.seasonNo||0)+'시즌';
        }catch(e){return '확인 필요';}
      }
      async function run(fn){
        if(busy)return;busy=true;buttons();try{await fn()}catch(e){info=null;status(e?.message||'동기화 실패. 기기 기록은 유지됩니다.')}finally{busy=false;if(el.isConnected)buttons();}
      }
      modeBtns.forEach(b=>b.onclick=()=>run(async()=>{
        mode=b.dataset.sync;info=null;status('기록을 비교하는 중…');info=await session.compare(mode);
        status('이 기기: '+describe(mode,info.local)+'\n계정: '+describe(mode,info.remote)+(info.updated?' ('+new Date(info.updated).toLocaleString('ko-KR')+')':'')+(S.same(info.local,info.remote)?'\n두 기록이 같습니다.':''));
      }));
      by('ps-save').onclick=()=>run(async()=>{
        if(!info)return;let current=info;const label=current.mode==='career'?'선수키우기':'감독모드';
        if(!confirm(ACC.name+' 계정에 이 기기의 '+label+' 기록을 저장할까요? '+(current.remote?'기존 계정 기록을 교체합니다.':'현재 기기 기록의 복사본을 만듭니다.')))return;
        status('계정에 저장 중…');await session.upload(current);info=null;status('계정에 저장되었습니다. 다른 기기에서 같은 계정으로 로그인 후 불러오세요.');
      });
      by('ps-load').onclick=()=>run(async()=>{
        if(!info?.remote)return;let current=info;
        if(!confirm('계정 기록을 이 기기에 불러올까요? 현재 기기 기록은 백업하고 새로고침합니다.'))return;
        status('기록을 불러오는 중…');await session.download(current);root.location.reload();
      });
      by('ps-undo').onclick=()=>run(async()=>{
        if(!mode||!confirm('이 기기의 이전 기록으로 복원할까요? 현재 기록도 백업한 뒤 새로고침합니다.'))return;
        session.undo(mode,S.snapshot(localStorage,mode));root.location.reload();
      });
      by('ps-cloud-undo').onclick=()=>run(async()=>{if(!mode||!confirm('이전에 덮어썼던 계정 기록을 이 기기에 복원할까요? 현재 기기 기록도 백업한 뒤 새로고침합니다.'))return;session.undo(mode,S.snapshot(localStorage,mode),'cloud');root.location.reload();});
      by('ps-close').onclick=closeModal;buttons();
    });
  };
})(typeof globalThis!=='undefined'?globalThis:this);

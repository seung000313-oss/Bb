'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const EDITABLE = ['hand','pos','nat','role','cl','arm','velo','veloAvg','veloModel','arsenal','contact','power','control','stuff','stamina','games','avg','hr','era','speed','dbTraits','dbTraitsExact','statProfile'];
class StoreError extends Error { constructor(status,message){super(message);this.status=status} }
const fail = message => {throw new StoreError(422,message)};
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// 일반 특성 칸: KBO 3, NPB(WBC 일본 포함) 4, MLB 5. index.html의 maxT·teamCap과 같은 기준이다.
function traitLimit(p,group=''){
  const mark=x=>/\bNPB\b/i.test(x)||/WBC 일본$/.test(x)?1:/\bMLB\b/i.test(x)?2:0;
  return 3+([2,3].includes(p.leagueTier)?p.leagueTier-1:mark(group)||mark(p.team||''));
}
// 폐기·통합된 특성의 새 이름(index.html의 N9_OLD_TRAIT와 같게 유지). DB에는 옛 이름이 남아 있을 수 있다.
const OLD_TRAIT=new Map([['스틸러','대도'],['대주자','대도'],['지명수비','슈퍼 서브'],['대타 신화','슈퍼 서브'],['수비왕','땅볼 유도']]);
const hasTrait=(p,name)=>!!p.dbTraits?.some(t=>(OLD_TRAIT.get(t)||t)===name);
function validatePatch(old,patch,schema,group=''){
  if(!patch||Array.isArray(patch)||typeof patch!=='object')fail('변경 데이터가 올바르지 않습니다.');
  for(const k of Object.keys(patch))if(!EDITABLE.includes(k))fail('수정할 수 없는 필드: '+k);
  const p={...old,...patch};
  for(const [k,v] of Object.entries(patch)) {
    if(equal(v,old[k]))continue; // Preserve pre-existing legacy values without coercion.
    if(['contact','power','control','stuff','stamina','velo','games','avg','hr','era','speed'].includes(k)) {
      if(v===null&&['avg','hr','era','games','speed'].includes(k))continue;
      const [min,max]=schema.ranges[k];
      const uncapped=old.ratingCurve==='soft-log-v1'&&['power','speed','stuff','stamina'].includes(k);
      if(typeof v!=='number'||!Number.isFinite(v)||v<min||(!uncapped&&v>max)||(!['avg','era'].includes(k)&&!Number.isSafeInteger(v)))fail(`${k}: ${uncapped?min+' 이상':min+'~'+max}${['avg','era'].includes(k)?'':' 정수'} 범위로 입력하세요.`);
    }
    if(k==='statProfile'){
      const allowed=old.isP?['fieldReaction','tempo','pickoff','mental']:['acceleration','fieldReaction','catching','throwPower','fieldRange'];
      if(!v||v.v!==1||typeof v.stats!=='object'||v.stats===null||Array.isArray(v.stats)||Object.keys(v.stats).some(key=>!allowed.includes(key))||Object.keys(v).some(key=>!['v','stats','source','seasonRef'].includes(key)))fail('세부 능력치 형식이 올바르지 않습니다.');
      const prev=old.statProfile?.v===1?old.statProfile:null,stats={},source={};
      for(const key of allowed){const before=prev?.stats?.[key]??70;const value=Object.hasOwn(v.stats,key)?v.stats[key]:before;
        if(!Number.isInteger(value)||value<20||value>99)fail(key+': 20~99 정수 범위로 입력하세요.');
        stats[key]=value;source[key]=value===before?(prev?.source?.[key]||'neutral'):'manual';
      }
      // Clients can change game ratings but cannot invent new historical provenance.
      p.statProfile={v:1,stats,source,...(prev?.seasonRef?{seasonRef:prev.seasonRef}: {})};
    }
    if(k==='hand' &&!(old.isP?['L','R']:['','L','R','S']).includes(v))fail('투타 방향이 올바르지 않습니다.');
    if(k==='pos'&&!['',...schema.positions,'IF','OF','PH','PR','UT'].includes(v))fail('포지션이 올바르지 않습니다.');
    if(k==='nat'&&(!Array.isArray(v)||v.some(n=>!schema.positions.includes(n))||new Set(v).size!==v.length))fail('본 포지션 목록이 올바르지 않습니다.');
    if(k==='role'&&!['','SP','RP'].includes(v))fail('보직은 SP 또는 RP입니다.');
    if(k==='arm'&&!['over','three','side','under'].includes(v))fail('투구폼이 올바르지 않습니다.');
    if(['cl','veloAvg','veloModel','dbTraitsExact'].includes(k)&&typeof v!=='boolean')fail(k+': 참/거짓 값이 필요합니다.');
    if(old.isP&&['contact','power','pos','nat','avg','hr','speed'].includes(k))fail('타자 전용 필드: '+k);
    if(!old.isP&&['control','stuff','stamina','velo','arm','role','cl','arsenal','veloAvg','veloModel','era'].includes(k))fail('투수 전용 필드: '+k);
    if(k==='arsenal') {
      if(!Array.isArray(v)||v.length<1||v.length>schema.maxPitches)fail('구종은 1~'+schema.maxPitches+'개가 필요합니다.');
      const names=new Set();
      for(const a of v){
        if(!a||!schema.pitches.includes(a.n)||names.has(a.n))fail('알 수 없거나 중복된 구종입니다.');names.add(a.n);
        const [min,max]=schema.ranges.pitchVelocity;
        // Keep an unchanged historical measured decimal or unknown velocity. Only
        // freshly-entered values require integer km/h; this permits editing another
        // pitch without rounding or fabricating an original historical value.
        const previous=old.arsenal?.find(x=>x.n===a.n),original=old.pitchRepertoireOriginal?.find(x=>x.n===a.n);
        if(a.v!==previous?.v&&a.v!==original?.v&&(!Number.isInteger(a.v)||a.v<min||a.v>max)||(a.v===previous?.v||a.v===original?.v)&&(!previous&&!original||(a.v!=null&&(!Number.isFinite(a.v)||a.v<min||a.v>max))))fail(`구속은 ${min}~${max} km/h 정수입니다.`);
        if(a.u!=null&&(typeof a.u!=='number'||!Number.isFinite(a.u)||a.u<0||a.u>100))fail('구사율은 0~100% 또는 빈칸입니다.');
      }
    }
  }
  if(('dbTraits' in patch&&!equal(p.dbTraits,old.dbTraits))||patch.dbTraitsExact===true&&!old.dbTraitsExact||p.dbTraitsExact&&['role','pos','arsenal'].some(k=>k in patch&&!equal(p[k],old[k]))) {
    if(!Array.isArray(p.dbTraits)||new Set(p.dbTraits).size!==p.dbTraits.length)fail('특성 목록이 올바르지 않습니다.');
    const counts={normal:0,unique:0,synergy:0};
    for(const name of p.dbTraits) {
      const t=schema.traits.find(t=>t.name===name);if(!t)fail('정의되지 않은 특성: '+name);
      if(t.role!=='both'&&t.role!==(p.isP?'P':'B'))fail('투타 구분에 맞지 않는 특성: '+name);
      const r=t.restriction;
      if(r?.owner&&p.name.replace(/^'\d{2}\s+/,'')!==r.owner)fail(r.owner+' 전용 고유 기술: '+name);
      if(r?.role&&p.role&&r.role!==p.role)fail('보직에 맞지 않는 특성: '+name);
      if(r?.pos&&p.pos&&!r.pos.includes(p.pos))fail('포지션에 맞지 않는 특성: '+name);
      if(t.requires&&p.arsenal?.length&&!p.arsenal.some(a=>new RegExp(t.requires).test(a.n)))fail('필요 구종이 없는 특성: '+name);
      counts[t.category]++;
    }
    const limit=traitLimit(old,group);
    if(counts.unique>1||counts.synergy>2||counts.normal>limit)fail(`특성 한도: 일반 ${limit}개, 고유 1개, 시너지 소속 2개.`);
    if('dbTraits' in patch&&!equal(p.dbTraits,old.dbTraits)&&!('dbTraitsExact' in patch))p.dbTraitsExact=true;
  }
  // Preserve unknown pitch attributes as well as unknown player attributes.
  if(patch.arsenal){
    const edited=!equal(patch.arsenal,old.arsenal);
    // Clients may edit only the documented raw inputs. Preserve existing
    // attributes without accepting client-supplied grades or evidence.
    p.arsenal=patch.arsenal.map(a=>({...old.arsenal?.find(x=>x.n===a.n),n:a.n,v:a.v,u:a.u??null}));
    if(edited){
      const ref=Array.isArray(old.pitchRepertoireOriginal)?old.pitchRepertoireOriginal:old.arsenal||[];
      const comparable=rows=>rows.map(x=>({n:x.n,v:x.v??null,u:x.u??null}));
      if(equal(comparable(ref),comparable(p.arsenal))){delete p.pitchRepertoireEdited;delete p.pitchRepertoireOriginal;}
      else {p.pitchRepertoireEdited=true;p.pitchRepertoireOriginal=comparable(ref);} // only server may set override marker
    }
  }
  if(old.sourceKind==='special'&&patch.arsenal)p.ars=p.arsenal;
  return p;
}
function createStore(root){
  const file=path.join(root,'data/player-db.json'),state=path.join(root,'.player-db'),backups=path.join(state,'backups');
  fs.mkdirSync(backups,{recursive:true,mode:0o700});
  const schema=JSON.parse(fs.readFileSync(path.join(root,'data/player-db-schema.json'),'utf8'));
  let cached;
  function snapshot(raw,catalog){
    return {raw,catalog,version:crypto.createHash('sha256').update(raw).digest('hex')};
  }
  function fingerprint(){
    const stat=fs.statSync(file,{bigint:true});
    return [stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join('/');
  }
  function read(){
    const stamp=fingerprint();
    if(cached?.stamp===stamp)return cached.value;
    const raw=fs.readFileSync(file);
    const value=snapshot(raw,JSON.parse(raw));
    cached={stamp,value};
    return value;
  }
  function syncWrite(target,raw,flag='wx') {const fd=fs.openSync(target,flag,0o600);try{fs.writeFileSync(fd,raw);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}}
  function syncDirectory(dir){if(process.platform==='win32')return;const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}}
  function write(catalog,raw){
    const backup=Date.now()+'-'+crypto.randomBytes(4).toString('hex')+'.json';
    syncWrite(path.join(backups,backup),raw);syncDirectory(backups);
    const tmp=file+'.'+crypto.randomBytes(6).toString('hex')+'.tmp';
    const next=Buffer.from(JSON.stringify(catalog,null,2)+'\n');
    try{syncWrite(tmp,next);fs.renameSync(tmp,file);syncDirectory(path.dirname(file))}
    finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
    const value=snapshot(next,catalog);
    cached={stamp:fingerprint(),value};
    return {...value,backup};
  }
  function mutate(version,operation){
    const lock=path.join(state,'write.lock');let fd;
    try{fd=fs.openSync(lock,'wx',0o600)}catch(e){if(e.code==='EEXIST')throw new StoreError(409,'다른 저장 작업이 진행 중입니다. 잠시 후 다시 시도하세요.');throw e}
    try{
      const current=read();if(current.version!==version)throw new StoreError(409,'다른 창에서 DB가 변경되었습니다. 새로 불러온 뒤 다시 편집하세요.');
      const next=operation(current.catalog);if(next===current.catalog)return {...current,backup:null};
      next.revision=current.catalog.revision+1;
      return write(next,current.raw);
    }finally{fs.closeSync(fd);fs.unlinkSync(lock)}
  }
  return {read,schema,backups,mutate,
    patch(id,patch,version){return mutate(version,c=>{
      const i=c.players.findIndex(p=>p.dbId===id);
      if(i<0)throw new StoreError(404,'선수를 찾을 수 없습니다.');
      const previous=c.players[i],group=c.teams?.[previous.team]?.group||'',updated=validatePatch(previous,patch,schema,group),cap=Math.round(7*traitLimit(updated,group)/3);
      if(updated.isP&&patch.dbTraits){
        for(const name of updated.dbTraits.filter(t=>!hasTrait(previous,t))){
          if(schema.traits.find(t=>t.name===name)?.category!=='normal')continue;
          const holders=c.players.filter(p=>p.team===updated.team&&p.isP&&hasTrait(p,name));
          if(holders.length>=cap)fail(`한 팀에서 같은 투수 특성은 ${cap}명까지 지정할 수 있습니다: `+name);
        }
      }
      const players=c.players.slice();players[i]=updated;return{...c,players};
    })},
    clearTraits(version){
      return mutate(version,catalog=>({...catalog,players:catalog.players.map(player=>({
        ...player,dbTraits:[],dbTraitsExact:true,
        ...(Array.isArray(player.traits)?{traits:[]}:{}),
      }))}));
    },
    listBackups(){return fs.readdirSync(backups).filter(n=>/^\d+-[a-f0-9]+\.json$/.test(n)).sort().reverse()},
    restore(name,version){if(!/^\d+-[a-f0-9]+\.json$/.test(name))throw new StoreError(400,'백업 이름이 올바르지 않습니다.');return mutate(version,c=>{const b=JSON.parse(fs.readFileSync(path.join(backups,name),'utf8'));if(b.schemaVersion!==1||!Array.isArray(b.players)||new Set(b.players.map(p=>p.dbId)).size!==b.players.length)fail('손상된 백업입니다.');return{...b}})}
  };
}
module.exports={createStore,validatePatch,traitLimit,EDITABLE,StoreError};

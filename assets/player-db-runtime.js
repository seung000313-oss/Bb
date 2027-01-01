/* Persistent catalog adapter. Legacy CSV loaders remain available for migration. */
/* Supplemental ratings are a versioned independent profile. Never alter legacy
   OVR inputs, real record fields, or special traits while reading this profile. */
const PlayerDBStatEditor=(()=>{
  const labels=Object.freeze({acceleration:'순발력',fieldReaction:'수비 반응',catching:'포구력',throwPower:'송구력',fieldRange:'수비 범위',tempo:'완급조절',pickoff:'견제',mental:'멘탈'});
  const hitter=Object.freeze(['acceleration','fieldReaction','catching','throwPower','fieldRange']);
  const pitcher=Object.freeze(['fieldReaction','tempo','pickoff','mental']);
  const clone=x=>JSON.parse(JSON.stringify(x));
  const isPitcher=r=>typeof r?.isP==='boolean'?r.isP:r?.type==='P'||(r?.stuff!=null&&r?.contact==null);
  const keys=r=>isPitcher(r)?pitcher:hitter;
  const good=v=>typeof v==='number'&&Number.isFinite(v)&&Number.isInteger(v)&&v>=20&&v<=99;
  const neutral=70;
  function envelope(row){
    const p=row?.statProfile;
    const old=p?.v===1&&p.stats&&typeof p.stats==='object'&&!Array.isArray(p.stats)?p:null;
    const stats={},source={};
    for(const k of keys(row)){
      const supplied=good(old?.stats[k]);
      stats[k]=supplied?old.stats[k]:neutral;
      source[k]=supplied?(typeof old.source==='object'&&old.source!==null?old.source[k]??'estimated':old.source??'estimated'):'neutral';
    }
    return {...(old?clone(old):{}),v:1,stats,source};
  }
  function profile(row){return envelope(row).stats}
  function value(row,key){
    if(window.SignatureStatProfile?.value)return window.SignatureStatProfile.value(row,key);
    const p=row?.statProfile;
    // Simulation may query a role-neutral number (e.g. pitchers’ running); no extra
    // pitcher ratings are published in the role profile itself.
    return Object.hasOwn(labels,key)&&p?.v===1&&good(p.stats?.[key])?p.stats[key]:neutral;
  }
  function merge(row,incoming){
    if(!incoming||incoming.v!==1||!incoming.stats||Array.isArray(incoming.stats)||typeof incoming.stats!=='object')throw Error('능력치 프로필 형식이 올바르지 않습니다.');
    const next=envelope(row);
    for(const [k,v] of Object.entries(incoming.stats)){
      if(!keys(row).includes(k)||!good(v))throw Error('능력치 항목 또는 범위가 올바르지 않습니다: '+k);
      next.stats[k]=v;
      // Imported edits are manual ratings, not newly verified observations.
      if(v!==value(row,k))next.source[k]='manual';
    }
    return clone(next);
  }
  return Object.freeze({profile,value,merge,keys,labels,envelope});
})();
window.PlayerDB=(()=>{
  let catalog=null,schema=null,version=null,api=false,csrf=null,error='',byId=new Map();
  const clone=x=>JSON.parse(JSON.stringify(x));
  const keys=['hand','pos','nat','role','cl','arm','velo','veloAvg','veloModel','arsenal','contact','power','control','stuff','stamina','games','avg','hr','era','speed','dbTraits','dbTraitsExact','statProfile'];
  const extended=['heightCm','weightKg','heightBand','buildBand','cardSeason','leagueTier'];
  function leagueTierOf(data,p){
    if([1,2,3].includes(p.leagueTier))return p.leagueTier;
    const meta=data.teams?.[p.team], group=meta?.group||'', label=p.team||'';
    for(const [marker,tier] of [[/\bNPB\b/i,2],[/\bMLB\b/i,3],[/\bKBO\b/i,1]]){
      if(marker.test(group)||marker.test(label))return tier;
    }
    // These catalog groups contain only domestic historical KBO clubs.
    if(Number.isInteger(meta?.season)&&/^(역대 우승팀|역대 준우승팀|역대 명팀)(?:\s|$)/.test(group))return 1;
    return null; // International squads and mixed/custom lineups remain unranked.
  }
  keys.push(...extended);
  const display=p=>typeof n9PlayerDisplayName==='function'?n9PlayerDisplayName(p):p.name;
  const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function request(url,options={}) {
    const r=await fetch(url,{cache:'no-store',...options,headers:{'Content-Type':'application/json',...(csrf?{'X-BB-CSRF':csrf}:{}),...options.headers}});
    const data=await r.json().catch(()=>({error:'서버 응답을 읽을 수 없습니다.'}));
    if(!r.ok)throw Error(data.error||'요청 실패 ('+r.status+')');return data;
  }
  function adopt(data){
    // 폐기·통합된 특성은 화면에서 새 이름으로 다룬다(파일의 값은 그 선수를 저장할 때만 바뀐다)
    if(typeof n9MergedSkills==='function')for(const p of data.players)if(Array.isArray(p.dbTraits))p.dbTraits=n9MergedSkills(p.dbTraits);
    catalog=data;version=data.version||null;byId=new Map(data.players.map(p=>[p.dbId,p]));
    for(const [team,meta] of Object.entries(data.teams||{})){CLUB_GROUP[team]=meta.group;if(meta.season)SEASON_META.set(team,meta.season);if(typeof CLUB_LOGO==='object'&&typeof meta.overseas==='string'&&/^(npb-)?[a-z]{2,16}$/.test(meta.overseas))CLUB_LOGO[team]=meta.overseas}
    DB=data.players.filter(p=>p.sourceKind!=='special').map(p=>{
      const c=clone(p),tier=leagueTierOf(data,p);
      return tier&&!c.leagueTier?{...c,leagueTier:tier}:c;
    });
    for(const p of data.players.filter(p=>p.sourceKind==='special'&&p.img)) {   // v8.0 와일드카드는 카드 이미지가 있는 스페셜 카드만
      const i=SPECIALS.findIndex(s=>s.name===p.name&&s.type===p.type);
      const s={...clone(p),ars:clone(p.arsenal||p.ars||[])};
      if(i<0)SPECIALS.push(s);else SPECIALS[i]=s;
    }
    indexClubs();
    const clubList=document.getElementById('clubs');if(clubList)clubList.innerHTML=clubs().map(c=>`<option value="${E(c)}">`).join('');
  }
  async function readAsset(name){
    const embedded=document.getElementById(name+'-snapshot');
    if(embedded)return JSON.parse(embedded.textContent);
    const script=document.querySelector('script[src*="player-db-runtime"]');
    const url=new URL('../data/'+name+'.json',script?.src||location.href);
    const response=await fetch(url,{cache:'no-cache'});
    if(!response.ok)throw Error(name+' 데이터를 읽을 수 없습니다.');
    return response.json();
  }
  let loading;
  async function readCatalog(){
    try{
      let data;
      if(location.protocol!=='file:'&&!location.hostname.endsWith('.github.io')){
        const headers=api&&version?{'If-None-Match':'"'+version+'"'}:{};
        const response=await fetch('/api/player-db',{cache:'no-store',headers}).catch(e=>{
          if(api)throw e;
          return null;
        });
        if(response?.status===304){error='';return false}
        if(response?.ok&&response.headers.get('Content-Type')?.includes('application/json')){
          data=await response.json();api=true;
        }else if(api||response?.status>=500)throw Error('선수 DB 서버를 읽을 수 없습니다.');
      }
      if(!data){data=await readAsset('player-db');api=false}
      if(data.schemaVersion!==1||!Array.isArray(data.players))throw Error('지원하지 않는 선수 DB 형식입니다.');
      adopt(data);error='';return true;
    }catch(e){error=e.message;console.error('Player DB:',e);return false}
  }
  function load(){
    if(!loading)loading=readCatalog().finally(()=>{loading=null});
    return loading;
  }
  // 1 KBO · 2 NPB · 3 MLB · 0 국가대표 등 리그 미정 · undefined 카탈로그에 없는 선수. 라인업 사본의 값이 아니라 카탈로그로 판단한다.
  const tierCache=new WeakMap();
  function tierOf(d){
    const p=d?.dbId?byId.get(d.dbId):null;if(!p||p.name!==d.name)return undefined;
    if(!tierCache.has(p))tierCache.set(p,leagueTierOf(catalog,p)||0);
    return tierCache.get(p);
  }
  function identity(d){return d?.dbId?{dbId:d.dbId,playerId:d.playerId,dbTeam:d.dbTeam||d.team,dbTraits:clone(d.dbTraits||[]),dbTraitsExact:!!d.dbTraitsExact,...(d.statProfile?{statProfile:clone(d.statProfile)}:{})}:d?.statProfile?{statProfile:clone(d.statProfile)}:{}}
  function resolve(d){if(d?.dbId){const p=byId.get(d.dbId);return p?.name===d.name?p:null;}const s=d&&matchSpecial(d.name,d.isP||d.stuff!=null?'P':'H');return s?.dbId?byId.get(s.dbId):null}
  function decorate(d,o){
    const p=resolve(d);
    // Career/generated and legacy CSV rows may have no catalog identity. Transfer
    // the saved profile directly rather than inventing replacement attributes.
    if(!p){if(d?.statProfile)o.statProfile=clone(d.statProfile);return o}
    const saveProfile=d?.careerLock&&d.statProfile?clone(d.statProfile):null;
    const role=typeof d?.isP==='boolean'?d.isP:d?.type==='P'?true:d?.type==='H'?false:d?.stuff!=null&&d?.contact==null?true:d?.contact!=null&&d?.stuff==null?false:null;
    const profileSeason=p.cardSeason??p.statProfile?.seasonRef?.[1]??catalog?.teams?.[p.team]?.season;
    const sameProfileCard=(role==null||role===p.isP)&&(d?.playerId==null||p.playerId==null||d.playerId===p.playerId)
      &&(d?.cardSeason==null||profileSeason==null||d.cardSeason===profileSeason)
      &&(!d?.dbTeam||d.dbTeam===p.team);
    Object.assign(o,identity(p));
    if(saveProfile)o.statProfile=saveProfile;
    else if(sameProfileCard&&p.statProfile)o.statProfile=clone(p.statProfile);
    else if(!sameProfileCard)delete o.statProfile;
    const fields=p.isP?['hand','arm','velo','veloAvg','veloModel','control','stuff','stamina','arsenal','era','role','cl','games']:['hand','contact','power','nat','avg','hr','games','speed'];
    for(const k of fields.concat(extended))if(k in p)o[k]=p[k]===undefined?undefined:clone(p[k]);
    if(p.ratingCurve==='soft-log-v1')o.ratingCurve=p.ratingCurve;else delete o.ratingCurve;
    const tier=leagueTierOf(catalog,p);if(tier!=null)o.leagueTier=tier;
    if(p.isP&&typeof n9MlbPitchFallback==='function'){const fill=n9MlbPitchFallback(p);if(fill)Object.assign(o,fill)}
    if(!p.isP&&o.st)o.season={avg:p.avg,hr:p.hr};
    if(o._base)o._base={arsenal:o.arsenal,arm:o.arm,veloAvg:o.veloAvg,velo:o.velo};
    if(p.isP&&typeof n9RefreshPitchGrade==='function')n9RefreshPitchGrade(p,o,{custom:p.pitchRepertoireEdited===true});
    o._hand0=o.hand;if(!p.isP&&o.st)o.curHand=decideHand(o);   // 타격 방향은 R/L만(미정 '타'·빈칸은 decideHand가 고정값으로)
    return o;
  }
  function syncObject(o,team,seen=new WeakSet()){
    if(!o||typeof o!=='object'||seen.has(o))return;seen.add(o);
    if(o.name&&!o.dbId&&team){
      const candidates=catalog.players.filter(p=>p.team===team&&p.name===o.name&&p.isP===(o.stuff!=null&&o.contact==null));
      if(candidates.length===1)Object.assign(o,identity(candidates[0]));
    }
    if(o.dbId)decorate(o,o);
    for(const [k,v] of Object.entries(o))if(!['st','_base'].includes(k)&&v&&typeof v==='object')syncObject(v,team,seen);
  }
  function refresh(){
    if(!catalog)return;
    S.rosters.forEach((r,i)=>syncObject(r,S.club[i]));
    if(G&&!NET.on){G.teams.forEach(t=>syncObject(t,t.club||S.club[t.key]));if(['idle','ready'].includes(st.mode))resetPitchSelection();else PAD_KEY='';updateHUD();saveLive()}
  }
  function download(name,value){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  async function open(){
    const dialog=document.getElementById('player-db-editor');if(dialog.open)return;
    if(NET.on){alert('온라인 대전 중에는 선수 DB를 편집할 수 없습니다. 대전을 마친 뒤 열어 주세요.');return}
    dialog.showModal();dialog.innerHTML='<div class="pdb-loading">선수 DB를 불러오는 중…</div>';
    if(await load())refresh();
    try{schema??=await readAsset('player-db-schema')}catch(e){error=e.message}
    let session={authorized:false};if(api)try{session=await request('/api/editor/session');csrf=session.csrf}catch(e){error=e.message}
    let selected=null,draft=null,original=null,dirty=false,busy=false;
    dialog.innerHTML=`<header class="pdb-head"><div><small>지속 저장 · 선수별 고정 ID</small><h2>선수 DB 편집</h2></div><button type="button" id="pdb-close" aria-label="편집창 닫기">✕</button></header>
      <p id="pdb-notice" role="status" aria-live="polite"></p>
      <div id="pdb-unlock" ${session.authorized||!api?'hidden':''}><label>편집 키 <input id="pdb-key" type="password" autocomplete="off" placeholder="서버의 .player-db/editor-key"></label><button id="pdb-unlock-button" type="button">잠금 해제</button></div>
      <p class="pdb-help">저장하면 서버 JSON과 현재 편성이 갱신됩니다. 진행 중 경기·이어하기는 이닝·기록을 유지하고 선수 능력만 갱신합니다. 이미 던진 공과 종료된 경기 기록은 유지됩니다. 온라인 대전 중 편집은 제한됩니다.</p>
      <div class="pdb-layout"><aside><label>선수·팀 검색<input id="pdb-search" placeholder="이름 또는 팀 입력" type="search"></label>
      <label>팀<select id="pdb-team"><option value="">모든 팀</option>${[...new Set(catalog?.players.map(p=>p.team)||[])].map(t=>`<option>${E(t)}</option>`).join('')}</select></label>
      <label>포지션<select id="pdb-position"><option value="">모든 포지션</option><option value="P">투수 전체</option><option value="SP">선발</option><option value="RP">구원</option>${(schema?.positions||[]).map(p=>`<option value="${p}">${E(posK(p))}</option>`).join('')}</select></label>
      <p id="pdb-count"></p><div id="pdb-list" role="list" aria-label="선수 목록"></div><button id="pdb-more" type="button" hidden>더 보기</button></aside>
      <section id="pdb-detail"><p class="pdb-empty">왼쪽에서 편집할 선수를 선택하세요.</p></section></div>
      <footer class="pdb-footer"><div id="pdb-dirty" role="status">변경사항 없음</div><div><button id="pdb-export-all" type="button">DB 내보내기</button><button id="pdb-clear-all" type="button">전체 선수 특성 일괄 해제</button><button id="pdb-backups" type="button">백업 / 복구</button><button id="pdb-reload" type="button">다시 불러오기</button><button id="pdb-cancel" type="button" disabled>취소</button><button id="pdb-save" type="button" disabled>저장</button></div></footer>`;
    const q=s=>dialog.querySelector(s);
    function notice(text,bad=false){q('#pdb-notice').textContent=text;q('#pdb-notice').className=bad?'pdb-error':'pdb-success'}
    notice(error||(!api?'읽기 전용입니다. 영구 저장하려면 npm start로 실행한 앱에 접속하세요.':session.authorized?'편집 준비 완료 · 서버 파일에 영구 저장됩니다.':'조회 가능 · 저장하려면 편집 키를 입력하세요.'),!!error||!api);
    function mark(){dirty=!!draft&&JSON.stringify(draft)!==JSON.stringify(original);q('#pdb-dirty').textContent=dirty?'● 저장하지 않은 변경사항':'변경사항 없음';q('#pdb-save').disabled=!dirty||!api||!session.authorized||busy;q('#pdb-cancel').disabled=!dirty||busy;q('#pdb-clear-all').disabled=q('#pdb-backups').disabled=!api||!session.authorized||busy}
    const canLeave=()=>!busy&&(!dirty||confirm('저장하지 않은 변경사항을 버릴까요?'));
    function close(){if(canLeave()){dialog.close();document.getElementById('bPlayerDB')?.focus()}}
    q('#pdb-close').onclick=close;dialog.oncancel=e=>{e.preventDefault();close()};
    dialog.onkeydown=e=>{if(e.key==='Tab'){const focus=[...dialog.querySelectorAll('button,input,select,textarea,a[href]')].filter(e=>!e.disabled&&e.getClientRects().length);if(e.shiftKey&&document.activeElement===focus[0]){e.preventDefault();focus.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===focus.at(-1)){e.preventDefault();focus[0].focus()}}e.stopPropagation()};
    q('#pdb-unlock-button').onclick=async()=>{try{session=await request('/api/editor/session',{method:'POST',body:JSON.stringify({key:q('#pdb-key').value})});csrf=session.csrf;q('#pdb-key').value='';q('#pdb-unlock').hidden=true;notice('잠금 해제 완료');mark()}catch(e){notice(e.message,true)}};
    let visible=100,filtered=[];
    function list(reset=true){if(reset)visible=100;const term=q('#pdb-search').value.toLowerCase().trim(),team=q('#pdb-team').value,pos=q('#pdb-position').value;
      filtered=(catalog?.players||[]).filter(p=>(!term||(p.name+' '+display(p)+' '+p.team).toLowerCase().includes(term))&&(!team||p.team===team)&&(!pos||(p.isP?(pos==='P'||p.role===pos):p.pos===pos||p.nat?.includes(pos))));
      q('#pdb-count').textContent=filtered.length.toLocaleString()+'명 · 전체 '+(catalog?.players.length||0).toLocaleString()+'명';
      q('#pdb-list').innerHTML=filtered.slice(0,visible).map(p=>`<button type="button" data-id="${E(p.dbId)}" class="pdb-player ${p.dbId===selected?'selected':''}"><b>${E(display(p))}</b><small>${E(p.team)} · ${E(p.isP?(p.role||'P'):posK(p.pos))}</small></button>`).join('')||'<p>검색 결과 없음</p>';
      q('#pdb-more').hidden=visible>=filtered.length;
    }
    for(const id of ['#pdb-search','#pdb-team','#pdb-position'])q(id).addEventListener(id==='#pdb-search'?'input':'change',()=>list());
    q('#pdb-more').onclick=()=>{visible+=100;list(false)};
    q('#pdb-list').onclick=e=>{const b=e.target.closest('[data-id]');if(b&&canLeave())select(b.dataset.id)};
    const number=(key,label,nullable=false)=>{const range=schema.ranges[key], uncapped=draft.ratingCurve==='soft-log-v1'&&['power','speed','stuff','stamina'].includes(key);return`<label>${label}<input data-field="${key}" type="number" ${nullable?'':'required'} min="${range[0]}" ${uncapped?'':`max="${range[1]}"`} step="${key==='avg'?'0.001':key==='era'?'0.01':'1'}" value="${E(draft[key]??'')}" placeholder="${uncapped?range[0]+'+':range.join('~')}"></label>`};
    const selectField=(key,label,options)=>`<label>${label}<select data-field="${key}">${options.map(([v,n])=>`<option value="${E(v)}" ${draft[key]===v?'selected':''}>${E(n)}</option>`).join('')}</select></label>`;
    function select(id){selected=id;draft=clone(byId.get(id));original=clone(draft);draw();list(false);mark()}
    function draw(){if(!draft)return;
      const d=draft,profile=PlayerDBStatEditor.envelope(d);
      const supplemental=PlayerDBStatEditor.keys(d).map(k=>`<label>${E(PlayerDBStatEditor.labels[k])}<input data-stat="${k}" type="number" min="20" max="99" step="1" required value="${E(profile.stats[k])}"><small>${profile.source[k]==='manual'?'직접 편집':profile.source[k]==='neutral'?'기초값':'추정값'}</small></label>`).join('');
      q('#pdb-detail').innerHTML=`<h3>${E(display(d))} <small>${E(d.team)}</small></h3><details class="pdb-id"><summary>선수 ID / 데이터 정보</summary><code>${E(d.dbId)}</code><p>원본 선수 ID: ${E(d.playerId||'원본에 없음')} · ${d.sourceKind==='special'?'기본 와일드카드':'팀 선수 카드'}</p></details>
      <form id="pdb-form"><h4>스탯 / 포지션</h4><div class="pdb-fields">${selectField('hand',d.isP?'투구 방향':'타격 방향',(d.isP?[['R','우투'],['L','좌투']]:[['','기본 / 무작위'],['R','우타'],['L','좌타'],['S','양타']]))}
      ${d.isP?selectField('role','보직',[['','미지정'],['SP','선발'],['RP','구원']])+selectField('arm','투구폼',[['over','오버핸드'],['three','스리쿼터'],['side','사이드암'],['under','언더핸드']])+number('velo','기준 구속 (km/h)')+number('control','제구')+number('stuff','구위')+number('stamina','체력')+number('era','평균자책점',true):selectField('pos','주 포지션',[['','미지정'],...[...new Set([d.pos,...schema.positions,'IF','OF','PH','PR','UT'])].filter(Boolean).map(p=>[p,posK(p)])])+number('contact','컨택')+number('power','파워')+number('speed','주력 (빈칸: 자동 계산)',true)+number('avg','타율',true)+number('hr','홈런',true)}${number('games','시즌 경기 수',true)}</div><h4>세부 능력치</h4><div class="pdb-fields">${supplemental}</div>
      ${!d.isP?`<fieldset><legend>본 포지션</legend>${schema.positions.map(p=>`<label class="pdb-check"><input type="checkbox" data-nat="${p}" ${d.nat?.includes(p)?'checked':''}>${E(posK(p))}</label>`).join('')}</fieldset>`:`<label class="pdb-check"><input type="checkbox" data-field="cl" ${d.cl?'checked':''}>마무리투수</label><h4>구종별 등급 / 구속 / 구사율</h4><p class="pdb-help">구속 60~175 km/h / 최대 ${schema.maxPitches||6}구종. 신규 입력은 정수, 기존 실측 소수값은 유지할 수 있습니다. 구사율을 비우면 개인화된 게임 모델을 사용합니다.</p><div id="pdb-grade-summary" aria-live="polite"></div><div id="pdb-pitches"></div><button type="button" id="pdb-add-pitch">＋ 구종 추가</button><label class="pdb-check"><input type="checkbox" data-field="veloAvg" ${d.veloAvg?'checked':''}>입력 구속을 평균 구속으로 사용</label><label class="pdb-check"><input type="checkbox" data-field="veloModel" ${d.veloModel?'checked':''}>추정 구속 표시</label>`}
      <h4>특성</h4><p class="pdb-help">선수당 일반 특성은 KBO 3개 · NPB 4개 · MLB 5개, 고유 1개. 같은 팀의 동일 투수 특성은 KBO 7명 · NPB 9명 · MLB 12명까지. 시너지 소속(2개까지)은 칸을 쓰지 않고 라인업에서 표시됩니다. 특성을 직접 바꾸면 아래 목록이 정확히 적용됩니다.</p><label class="pdb-check"><input type="checkbox" data-field="dbTraitsExact" ${d.dbTraitsExact?'checked':''}>선택 특성만 적용 (빈 슬롯 자동 배정 끄기)</label><div id="pdb-traits"></div><button id="pdb-clear-player" type="button">이 선수 특성 일괄 해제</button>
      <div class="pdb-inline"><select id="pdb-trait-select" aria-label="추가할 특성"><option value="">특성 선택</option>${schema.traits.filter(t=>(t.role==='both'||t.role===(d.isP?'P':'B'))&&(!t.restriction?.owner||d.name.replace(/^'\d{2}\s+/,'')===t.restriction.owner)&&!d.dbTraits.includes(t.name)).map(t=>`<option value="${E(t.name)}">${E(t.name)} (${t.category==='unique'?'고유':t.category==='synergy'?'시너지':'일반'})</option>`).join('')}</select><button id="pdb-add-trait" type="button">특성 추가</button></div><p id="pdb-trait-desc" class="pdb-help"></p></form>
      <details><summary>JSON 내보내기 / 불러오기</summary><p class="pdb-help">선수 한 명의 JSON을 왕복 편집할 수 있습니다. ID와 미지원 필드는 유지되며, 저장 버튼을 눌러야 적용됩니다.</p><button id="pdb-export" type="button">선수 JSON 내보내기</button><label>선수 JSON 불러오기<input id="pdb-import" type="file" accept="application/json,.json"></label></details>`;
      const form=q('#pdb-form');form.onsubmit=e=>e.preventDefault();
      form.addEventListener('input',e=>{const el=e.target,k=el.dataset.field;if(el.dataset.stat){const v=Number(el.value);if(el.value!==''&&Number.isInteger(v)&&v>=20&&v<=99&&v!==PlayerDBStatEditor.value(draft,el.dataset.stat)){draft.statProfile=PlayerDBStatEditor.merge(draft,{v:1,stats:{[el.dataset.stat]:v}});mark()}return}if(!k)return;draft[k]=el.type==='checkbox'?el.checked:el.type==='number'?(el.value===''?null:Number(el.value)):el.value;if(d.isP&&['control','stuff'].includes(k))refreshPitchGrade();mark()});
      form.addEventListener('change',e=>{if(e.target.dataset.nat){draft.nat=[...form.querySelectorAll('[data-nat]:checked')].map(e=>e.dataset.nat);mark()}});
      const gradeSourceText=src=>/^(?:(?:db-|verified-|sportsnavi-)?measured(?:-normalized)?)$/.test(src||'')?'실측 기반':/historical-proxy|other-season|cross-season/.test(src||'')?'타시즌 추정':/db-|existing-db/.test(src||'')?'기존 DB / 미검증':'게임 추정';
      function previewGrades(){
        const PG=window.N9PitchGrade;if(!PG)return [];
        // Do not change real, source catalog or saved draft just to show grades.
        if(!draft.pitchRepertoireEdited&&JSON.stringify(draft.arsenal)===JSON.stringify(original.arsenal)&&draft.control===original.control&&draft.stuff===original.stuff){
          return PG.chips(draft);
        }
        const raw=(draft.arsenal||[]).map(a=>({n:a.n,v:a.v,u:a.u}));
        return PG.chips(draft,{list:raw,custom:true});
      }
      function refreshPitchGrade(){
        if(!d.isP)return;const PG=window.N9PitchGrade,rows=previewGrades(),summ=q('#pdb-grade-summary');
        const badge=row=>row?.grade&&PG?.colors[row.grade]?`<b class="pdb-grade-badge" data-pitch-grade="${E(row.grade)}" style="--pdb-grade-ink:${E(PG.colors[row.grade])}" aria-label="${E(row.grade)}등급${row.locked?' 특성 고정':row.boosted?' 선택 특성 강화':''}">${E(row.grade)}</b>`:'<b class="pdb-grade-badge" aria-label="등급 미산정">–</b>';
        if(summ)summ.innerHTML=rows.length?`<div class="pdb-grade-overview"><span>실제 경기 구종 구성 / 현재 적용 등급</span><div class="pdb-grade-chips">${rows.map(row=>`<div class="pdb-grade-chip">${badge(row)}<div><b>${E(row.n)}</b><small>${E(row.u)}% / ${E(gradeSourceText(row.source))}${row.locked?' / 고정':row.boosted?' / 특성 +1':''}</small></div></div>`).join('')}</div><small>등급은 구종별 게임 평가이며 실제 스탯이 아닙니다. 구종 등급은 훈련과 보유 특성에 따라 변합니다.</small></div>`:'';
        (draft.arsenal||[]).forEach((a,i)=>{const box=q('#pdb-grade-'+i);if(!box)return;const id=PG?.id(a.n),row=rows.find(r=>r.id===id);box.innerHTML=badge(row)+(row?`<small>${E(row.u)}%${row.locked?' / 고정':row.boosted?' / +1':''}</small>`:'');});
      }
      function pitches(){if(!d.isP)return;
        q('#pdb-pitches').innerHTML=(draft.arsenal||[]).map((a,i)=>`<div class="pdb-pitch"><label>구종<select data-pitch="${i}" data-key="n">${schema.pitches.map(n=>`<option ${a.n===n?'selected':''}>${E(n)}</option>`).join('')}</select></label><div class="pdb-pitch-rating"><span>등급</span><div id="pdb-grade-${i}"></div></div><label>구속 km/h<input ${a.v==null?'':'required'} type="number" min="60" max="175" step="any" data-pitch="${i}" data-key="v" value="${E(a.v??'')}"></label><label>구사율 %<input type="number" min="0" max="100" step="any" data-pitch="${i}" data-key="u" value="${E(a.u??'')}"></label><button type="button" data-remove-pitch="${i}" aria-label="${E(a.n)} 삭제" ${(draft.arsenal||[]).length<2?'disabled':''}>삭제</button></div>`).join('');
        q('#pdb-add-pitch').disabled=(draft.arsenal||[]).length>=(schema.maxPitches||6);refreshPitchGrade();
      }
      if(d.isP){pitches();q('#pdb-pitches').oninput=e=>{const i=e.target.dataset.pitch,k=e.target.dataset.key;if(i===undefined)return;draft.arsenal[i][k]=k==='n'?e.target.value:e.target.value===''?null:Number(e.target.value);refreshPitchGrade();mark()};q('#pdb-pitches').onclick=e=>{const i=e.target.dataset.removePitch;if(i===undefined)return;draft.arsenal.splice(Number(i),1);pitches();mark()};q('#pdb-add-pitch').onclick=()=>{if((draft.arsenal||[]).length>=(schema.maxPitches||6))return;const used=(draft.arsenal||[]).map(a=>a.n);(draft.arsenal||=[]).push({n:schema.pitches.find(n=>!used.includes(n)),v:Math.min(175,Math.max(60,draft.velo||140)),u:null});pitches();mark()}}
      q('#pdb-traits').innerHTML=d.dbTraits.map((name,i)=>`<div class="pdb-trait"><span title="${E(schema.traits.find(t=>t.name===name)?.desc)}">${typeof hexIcon==="function"?hexIcon(name,20,false):""} ${E(name)}</span><button type="button" data-remove-trait="${i}" aria-label="${E(name)} 특성 제거">✕</button></div>`).join('')||'<p class="pdb-help">지정 특성 없음</p>';
      q('#pdb-clear-player').onclick=()=>{draft.dbTraits=[];draft.dbTraitsExact=true;draw();mark()};
      q('#pdb-traits').onclick=e=>{const i=e.target.dataset.removeTrait;if(i===undefined)return;draft.dbTraits.splice(Number(i),1);draft.dbTraitsExact=true;draw();mark()};
      q('#pdb-trait-select').onchange=e=>{q('#pdb-trait-desc').textContent=schema.traits.find(t=>t.name===e.target.value)?.desc||''};
      q('#pdb-add-trait').onclick=()=>{const t=q('#pdb-trait-select').value;if(!t)return;draft.dbTraits.push(t);draft.dbTraitsExact=true;draw();mark()};
      q('#pdb-export').onclick=()=>download('player.json',draft);
      q('#pdb-import').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(!/\.json$/i.test(f.name)||(f.type&&f.type!=='application/json'))throw Error('.json 파일만 불러올 수 있습니다.');if(f.size>65536)throw Error('파일이 너무 큽니다 (최대 64KB).');const p=JSON.parse(await f.text());if(p.dbId!==draft.dbId)throw Error('현재 선택한 선수와 JSON의 ID가 다릅니다.');const imported=clone(draft);for(const k of keys)if(k in p&&k!=='statProfile')imported[k]=clone(p[k]);if('statProfile' in p)imported.statProfile=PlayerDBStatEditor.merge(draft,p.statProfile);draft=imported;draw();mark();notice('JSON을 불러왔습니다. 확인 후 저장하세요.')}catch(e){notice(e.message,true)}};
    }
    q('#pdb-cancel').onclick=()=>{if(canLeave())select(selected)};
    q('#pdb-save').onclick=async()=>{
      if(!q('#pdb-form').reportValidity())return;
      const patch={};for(const k of keys)if(JSON.stringify(draft[k])!==JSON.stringify(original[k]))patch[k]=draft[k];
      if('dbTraits' in patch)patch.dbTraitsExact=!!draft.dbTraitsExact;
      busy=true;mark();q('#pdb-close').disabled=true;
      try{const r=await request('/api/player-db',{method:'PATCH',body:JSON.stringify({id:selected,patch,version})});
        catalog.players[catalog.players.findIndex(p=>p.dbId===selected)]=r.player;catalog.revision=r.revision;catalog.version=version=r.version;
        byId.set(selected,r.player);
        if(r.player.sourceKind==='special'){
          const special=SPECIALS.find(s=>s.dbId===selected);
          if(special)Object.assign(special,clone(r.player),{ars:clone(r.player.arsenal||[])});
        }else{
          const row=CLUB_ROWS.get(r.player.team)?.find(p=>p.dbId===selected);
          if(row)Object.assign(row,clone(r.player));
        }
        refresh();select(selected);notice('저장 완료 · 서버 영구 저장 / 현재 편성 적용 · 백업 '+r.backup);
      }catch(e){notice(e.message+' 변경사항은 편집창에 남아 있습니다.',true)}finally{busy=false;q('#pdb-close').disabled=false;mark()}
    };
    q('#pdb-reload').onclick=async()=>{if(!canLeave())return;await load();refresh();if(selected&&byId.has(selected))select(selected);list();notice(error||'최신 DB를 불러왔습니다.',!!error)};
    q('#pdb-export-all').onclick=()=>download('player-db.json',catalog);
    q('#pdb-backups').disabled=!api||!session.authorized;
    q('#pdb-backups').onclick=async()=>{if(!canLeave())return;try{const r=await request('/api/backups');q('#pdb-detail').innerHTML='<h3>백업 / 복구</h3><p>저장하기 직전의 전체 DB입니다. 복구 전 현재 DB도 자동 백업됩니다.</p><select id="pdb-backup-choice" aria-label="복구할 백업">'+r.backups.map(b=>'<option>'+E(b)+'</option>').join('')+'</select><button id="pdb-restore" type="button">선택 백업으로 복구</button>';draft=null;dirty=false;mark();q('#pdb-restore').disabled=!r.backups.length;q('#pdb-restore').onclick=async()=>{if(!confirm('전체 선수 DB를 선택한 백업으로 복구할까요?'))return;try{const backup=q('#pdb-backup-choice').value;await request('/api/backups/restore',{method:'POST',body:JSON.stringify({backup,version})});await load();refresh();list();notice('복구 완료 · 선수 목록에서 다시 선택하세요.')}catch(e){notice(e.message,true)}}}catch(e){notice(e.message,true)}};
    q('#pdb-clear-all').disabled=!api||!session.authorized;
    q('#pdb-clear-all').onclick=async()=>{
      if(!canLeave()||!confirm(`전체 ${catalog.players.length.toLocaleString()}개 카드의 특성을 지우고 자동 배정을 끕니다. 백업 후 즉시 적용할까요?`))return;
      busy=true;mark();dialog.inert=true;
      try{
        const r=await request('/api/player-db/clear-traits',{method:'POST',body:JSON.stringify({version})});
        await load();
        if(error)throw Error('저장 완료. 화면을 다시 불러오세요.');
        refresh();
        if(selected)select(selected);
        notice(`${r.count.toLocaleString()}개 카드의 특성 해제 완료 · 백업 ${r.backup}`);
      }catch(e){notice(e.message,true)}finally{dialog.inert=false;busy=false;mark()}
    };
    list();q('#pdb-search').focus();
  }
  async function init(){
    const dialog=document.createElement('dialog');dialog.id='player-db-editor';dialog.setAttribute('aria-label','선수 DB 편집');document.body.append(dialog);
    let hashKey=new URLSearchParams(location.hash.slice(1)).get('editor-key');
    const auto=new URLSearchParams(location.search).has('editor')||!!hashKey;
    if(hashKey){history.replaceState(null,'',location.pathname+location.search);try{const session=await request('/api/editor/session',{method:'POST',body:JSON.stringify({key:hashKey})});csrf=session.csrf}catch(e){error=e.message}hashKey=null}
    // Let the game loader finish before presenting the editor.
    if(auto){const timer=setInterval(()=>{if(catalog||error){clearInterval(timer);open()}},100)}
    window.addEventListener('focus',async()=>{if(!dialog.open&&catalog&&api&&!NET.on&&await load())refresh()});
  }
  document.addEventListener('DOMContentLoaded',init);
  function traitHolders(trait){
    return [...new Set((catalog?.players||[]).filter(p=>p.dbTraits?.includes(trait)).map(p=>p.name))];
  }
  // A season-team card has a real origin, not a draft team name or an all-star group.
  function seasonTeam(d){
    const p=d?.dbId?byId.get(d.dbId):null;
    if(!p||p.name!==d.name||p.isP||p.sourceKind==='special'||p.legend)return null;
    const y=catalog?.teams?.[p.team]?.season;
    if(!Number.isInteger(y)||(Number.isInteger(p.cardSeason)&&p.cardSeason!==y))return null;
    return {club:p.team,year:y};
  }
  const legacyCardLookSeasons=new Map(Object.entries({"[\"90년대 올스타\",\"'94 류지현\",\"B\"]":1994,"[\"00년대 올스타\",\"'00 박경완\",\"B\"]":2000,"[\"00년대 올스타\",\"'01 정수근\",\"B\"]":2001,"[\"00년대 올스타\",\"'08 김광현\",\"P\"]":2008,"[\"00년대 올스타\",\"'06 오승환\",\"P\"]":2006,"[\"00년대 올스타\",\"'07 정대현\",\"P\"]":2007,"[\"00년대 올스타\",\"'06 권오준\",\"P\"]":2006,"[\"2010년대 올스타\",\"78513\",\"B\"]":2018,"[\"2010년대 올스타\",\"76325\",\"B\"]":2014,"[\"2010년대 올스타\",\"78224\",\"B\"]":2018,"[\"2010년대 올스타\",\"67450\",\"B\"]":2018,"[\"2010년대 올스타\",\"67872\",\"B\"]":2018,"[\"2010년대 올스타\",\"67025\",\"B\"]":2018,"[\"2010년대 올스타\",\"77637\",\"P\"]":2019,"[\"2010년대 올스타\",\"77147\",\"P\"]":2013,"[\"2020년대 올스타\",\"67025\",\"B\"]":2020,"[\"2020년대 올스타\",\"67341\",\"B\"]":2022,"[\"2020년대 올스타\",\"62404\",\"B\"]":2024,"[\"2020년대 올스타\",\"64300\",\"B\"]":2020,"[\"2020년대 올스타\",\"52605\",\"B\"]":2024,"[\"2020년대 올스타\",\"67304\",\"B\"]":2023,"[\"2020년대 올스타\",\"76232\",\"B\"]":2020,"[\"2020년대 올스타\",\"54400\",\"B\"]":2025,"[\"2020년대 올스타\",\"72443\",\"B\"]":2020,"[\"2020년대 올스타\",\"51463\",\"B\"]":2022,"[\"2020년대 올스타\",\"68050\",\"B\"]":2021,"[\"2020년대 올스타\",\"54944\",\"B\"]":2024,"[\"2020년대 올스타\",\"62947\",\"B\"]":2020,"[\"2020년대 올스타\",\"68341\",\"P\"]":2022,"[\"2020년대 올스타\",\"55730\",\"P\"]":2025,"[\"2020년대 올스타\",\"53913\",\"P\"]":2023,"[\"2020년대 올스타\",\"69045\",\"P\"]":2020,"[\"2020년대 올스타\",\"67119\",\"P\"]":2022,"[\"2020년대 올스타\",\"51897\",\"P\"]":2025,"[\"2020년대 올스타\",\"75421\",\"P\"]":2021,"[\"2020년대 올스타\",\"61895\",\"P\"]":2023,"[\"00년대 올스타\",\"'09 김현수\",\"B\"]":2009,"[\"08 베이징 대한민국\",\"'08 김광현\",\"P\"]":2008,"[\"2010년대 올스타\",\"64914\",\"B\"]":2015,"[\"2010년대 올스타\",\"71752\",\"B\"]":2016,"[\"2010년대 올스타\",\"74540\",\"B\"]":2015,"[\"2010년대 올스타\",\"74857\",\"P\"]":2011,"[\"2010년대 올스타\",\"75421\",\"P\"]":2011}));
  // v10.5: undated current all-star groups share the 2026 roster look rows.
  const allStarCardLookSeasons=Object.freeze({'MLB All Star':2026,'NPB All Star':2026});
  function cardAppearanceIdentity(d){
    const p=d?.dbId?byId.get(d.dbId):null;
    if(!p||p.name!==d.name||p.sourceKind==='special'||d.special||d.img||(d.dbTeam&&d.dbTeam!==p.team))return null;
    const id=p.playerId??null,season=Number.isInteger(p.cardSeason)?p.cardSeason:(catalog?.teams?.[p.team]?.season??legacyCardLookSeasons.get(p.dbId)??allStarCardLookSeasons[p.team]);
    if(!Number.isInteger(season)||(d.playerId!=null&&d.playerId!==id)||(d.cardSeason!=null&&d.cardSeason!==season))return null;
    return {dbId:p.dbId,playerId:id,name:p.name,team:p.team,season};
  }
  return{load,open,tierOf,cardAppearanceIdentity,traitHolders,identity,decorate,refresh,seasonTeam,cardYear:d=>{const p=d?.dbId?byId.get(d.dbId):null;return p&&p.name===d.name&&Number.isInteger(p.cardSeason)?p.cardSeason:null;},matches:d=>!!d?.dbId&&byId.get(d.dbId)?.name===d.name,get error(){return error},get managed(){return !!catalog},get api(){return api}};
})();

/* 동네야구 3D — 계정(게스트/구글)·재화(야구공·크레딧)·우편함·스페셜 카드 가챠(Box Draw)
   - 게스트: 이 기기 localStorage에 저장
   - 구글 로그인: Firebase Auth + Firestore users/{uid} (FB_CONFIG를 채우면 켜짐)
   - 뽑기·보상은 클라이언트에서 계산. 로그인 계정은 재화 장부(eco)의 변화량을 Firestore 규칙이 검사(완전한 서버 검증은 아님) */
// Firebase 웹앱 설정값(공개용 값. 보호는 Firestore 보안 규칙이 맡음)
const FB_CONFIG={apiKey:"AIzaSyBmJm4KHX_V0W4xv3PfiImdJzYDezZALL4",authDomain:"sig-nine.firebaseapp.com",projectId:"sig-nine",storageBucket:"sig-nine.firebasestorage.app",
  messagingSenderId:"658908128710",appId:"1:658908128710:web:a21527de4725365f877ec7",measurementId:"G-BEG2RQKHGH"};
const FB_VER='10.12.2';
const GBASE=/\/versions\//.test(location.pathname)?'../':'';const gUrl=u=>!u||/^(https?:|data:|blob:|\/)/.test(u)?u:GBASE+u;   // versions/ 보관본에서도 이미지·데이터 경로 유지
const ACC_GUEST='dny_acc_guest_v1',ACC_CACHE='dny_acc_u_';
const ACC={uid:null,name:'',d:null,fb:null,db:null,auth:null,saveT:0,busy:false,epoch:0,requests:new Set()};
function accInvalidate(){ACC.epoch++;clearTimeout(ACC.saveT);ACC.requests.forEach(c=>c.abort());ACC.requests.clear();if(typeof careerOnLogout==='function')careerOnLogout()}
const accActive=(uid,epoch)=>ACC.uid===uid&&ACC.epoch===epoch&&ACC.auth?.currentUser?.uid===uid;
const WELCOME={id:'welcome',title:'가챠 오픈 기념',body:'스페셜 카드 가챠 오픈을 기념해 야구공을 보내 드려요.',balls:1000,credits:0};

function accBlank(){return{v:1,balls:0,credits:0,owned:[],spPick:[],boxes:{},mail:[],log:[],seed:{}}}
function cleanSpPicks(value){
  return Array.isArray(value)?[...new Set(value.slice(0,1000).filter(n=>typeof n==='string'&&n.length>0&&n.length<=80))]:[];
}
function accFix(d){const b=accBlank();d=Object.assign(b,d||{});['owned','mail','log'].forEach(k=>{if(!Array.isArray(d[k]))d[k]=[]});if(!d.boxes||typeof d.boxes!=='object')d.boxes={};if(!d.seed)d.seed={};
  d.spPick=cleanSpPicks(d.spPick);
  d.balls=Math.max(0,Math.floor(+d.balls||0));d.credits=Math.max(0,Math.floor(+d.credits||0));return ecoInit(d)}
/* 재화 장부(eco): 야구공·크레딧을 누적 수입·지출로 기록하고 Firestore 규칙(firestore.rules)이 변화량을 검사함.
   야구공 = earned - draws, earned = base + 선물 합 + cspent/100 + pvp, 크레딧 = cearned - cspent.
   아래 상수는 규칙과 같아야 함 */
const ECO_GIFTS={'welcome':1000,'gift-20261204':1000,'gift-1200':1200},ECO_CAP=5000,ECO_PVP_GAP=120000,ECO_PVP_MAX=10;
const ecoInt=v=>Math.max(0,Math.floor(+v||0));
const ecoGiftSum=g=>Object.keys(g||{}).reduce((s,k)=>s+(ECO_GIFTS[k]||0),0);
function ecoValid(e){return e&&typeof e==='object'&&e.gifts&&typeof e.gifts==='object'&&Array.isArray(e.owned)&&['base','earned','draws','cearned','cspent','pvp','at'].every(k=>Number.isInteger(e[k])&&e[k]>=0)
  &&e.earned===e.base+ecoGiftSum(e.gifts)+e.cspent/100+e.pvp&&e.draws<=e.earned&&e.cspent<=e.cearned&&e.owned.length<=e.draws&&e.cearned<=e.draws*10}
// 장부가 없는 데이터(기존 계정·게스트)는 지금 잔액으로 장부를 만들되, 선물 외 초기 수입은 ECO_CAP까지만 인정
function ecoInit(d){let e=d.eco;
  if(!ecoValid(e)){const gifts={};d.mail.forEach(m=>{if(m&&m.claimed&&ECO_GIFTS[m.id])gifts[m.id]=1});
    const drawn=Object.values(d.boxes||{}).reduce((s,x)=>s+ecoInt(x&&x.drawn),0),draws0=Math.max(d.owned.length,drawn),gs=ecoGiftSum(gifts);
    const base=Math.min(ECO_CAP,Math.max(0,d.balls+draws0-gs)),earned=base+gs,draws=Math.min(draws0,earned);
    e={base,earned,draws,cearned:Math.min(d.credits,draws*10),cspent:0,pvp:0,at:0,gifts,owned:d.owned.slice(0,draws)}}
  d.eco=e;d.owned=e.owned;d.balls=e.earned-e.draws;d.credits=e.cearned-e.cspent;return d}
const ecoSync=d=>{d.balls=d.eco.earned-d.eco.draws;d.credits=d.eco.cearned-d.eco.cspent;d.owned=d.eco.owned}
// 계정 우편 이벤트: 로그인 계정마다 한 번씩(처음 로그인하는 계정은 모두 받음)
const GIFT1200={id:'gift-1200',title:'야구공 1,200개 선물',body:'시그니처 나인을 즐겨 주셔서 고마워요.',balls:1200,credits:0};   // 게스트·계정 모두 한 번(게스트에서 받았으면 계정에서 다시 받지 않음)
const MAIL_EVENTS=[{id:'gift-20261204',title:'야구공 추가 지급',body:'시그니처 나인 오픈 기념 추가 선물이에요.',balls:1000,credits:0},GIFT1200];
function accSeed(d){if(!d.seed.welcome){d.seed.welcome=1;d.mail.unshift(Object.assign({at:Date.now(),claimed:false},WELCOME))}
  MAIL_EVENTS.forEach(e=>{if(!d.seed[e.id]){d.seed[e.id]=1;d.mail.unshift(Object.assign({at:Date.now(),claimed:false},e))}});return d}
function accLog(type,info){ACC.d.log.unshift(Object.assign({t:type,at:Date.now()},info||{}));if(ACC.d.log.length>100)ACC.d.log.length=100}
// v7.5: 가입 선물(야구공 1000)은 구글 로그인 계정에만. 게스트에 와 있던 미수령 선물 우편은 회수
// 게스트 첫 접속 선물(야구공 1200): 로그인 후 비워진 게스트(seed.welcome)는 제외
function accLoadGuest(){ACC.uid=null;ACC.name='';ACC.err='';ACC.busy=false;const d=accFix(LS.get(ACC_GUEST,null));d.mail=d.mail.filter(m=>!(m.id==='welcome'&&!m.claimed));
  if(!d.seed[GIFT1200.id]&&!d.seed.welcome){d.seed[GIFT1200.id]=1;d.mail.unshift(Object.assign({at:Date.now(),claimed:false},GIFT1200))}
  ACC.d=d;LS.set(ACC_GUEST,ACC.d)}
function accSave(){if(!ACC.d)return;if(ACC.uid){LS.set(ACC_CACHE+ACC.uid,ACC.d);if(ACC.err)return;clearTimeout(ACC.saveT);ACC.saveT=setTimeout(accPush,500)}else LS.set(ACC_GUEST,ACC.d);
  try{accRefresh()}catch(e){}}
/* v7.5.2 계정 저장: Firestore SDK(실시간 채널) 대신 REST 직접 요청 — 일부 브라우저·앱에서 'unavailable'(오프라인 판정)로 막히던 문제 회피.
   문서 users/{uid} = {json: 계정 데이터 문자열, at: 저장 시각} */
const FS_DB='default';   // 이 프로젝트의 Firestore 데이터베이스 이름('(default)'이 아니라 'default'로 만들어짐)
const fsUrl=uid=>`https://firestore.googleapis.com/v1/projects/${FB_CONFIG.projectId}/databases/${FS_DB}/documents/users/${encodeURIComponent(uid)}`;
async function fsTok(uid){const u=ACC.auth&&ACC.auth.currentUser,epoch=ACC.epoch;if(!u||u.uid!==uid||!accActive(uid,epoch))throw Object.assign(new Error('로그인 계정이 변경되었습니다.'),{code:'unauthenticated'});
  const token=await u.getIdToken();if(!accActive(uid,epoch))throw Object.assign(new Error('로그인 계정이 변경되었습니다.'),{code:'account-changed'});return token}
// Bind the token, document path and asynchronous response to the same login generation.
async function fsRequest(uid,suffix='',options={}){const epoch=ACC.epoch,token=await fsTok(uid);if(!accActive(uid,epoch))throw Object.assign(new Error('로그인 계정이 변경되었습니다.'),{code:'account-changed'});
  const controller=new AbortController();ACC.requests.add(controller);
  try{const response=await fetch(suffix===':commit'?fsUrl(uid).replace(/\/users\/[^/]+$/, '')+':commit':fsUrl(uid)+suffix,{...options,cache:'no-store',signal:controller.signal,headers:{...options.headers,Authorization:'Bearer '+token}});
    if(!accActive(uid,epoch))throw Object.assign(new Error('로그인 계정이 변경되었습니다.'),{code:'account-changed'});return response}
  finally{ACC.requests.delete(controller)}}
async function fsErr(r){let j={};try{j=await r.json()}catch(e){}const m=(j.error&&j.error.message)||('HTTP '+r.status),st=(j.error&&j.error.status)||'';
  const code=/The database .* does not exist/i.test(m)?'no-database':st==='PERMISSION_DENIED'?'permission-denied':st==='UNAUTHENTICATED'?'unauthenticated':st?st.toLowerCase():'http-'+r.status;return Object.assign(new Error(m),{code})}
function fsDec(v){if(!v||typeof v!=='object')return v;if('stringValue' in v)return v.stringValue;if('integerValue' in v)return +v.integerValue;if('doubleValue' in v)return +v.doubleValue;if('booleanValue' in v)return v.booleanValue;if('nullValue' in v)return null;
  if('arrayValue' in v)return(v.arrayValue.values||[]).map(fsDec);if('mapValue' in v){const o={},f=v.mapValue.fields||{};for(const k in f)o[k]=fsDec(f[k]);return o}return null}
// 문서 최상위 eco(재화 장부)가 기준: json 안의 값보다 우선
async function fsGet(uid){let r;try{r=await fsRequest(uid,'?mask.fieldPaths=json&mask.fieldPaths=at&mask.fieldPaths=eco')}catch(e){throw Object.assign(new Error(e.message),{code:e.code||'network'})}
  if(r.status===404){const e=await fsErr(r);if(e.code==='no-database')throw e;return null}if(!r.ok)throw await fsErr(r);
  const j=await r.json(),f=j.fields||{};if(f.json&&f.json.stringValue){const o=JSON.parse(f.json.stringValue);if(f.eco){o.eco=fsDec(f.eco);ACC.ecoOK=true}return o}const o={};for(const k in f)o[k]=fsDec(f[k]);return Object.keys(o).length?o:null}
function fsEnc(v){if(v===null||v===undefined)return{nullValue:null};if(typeof v==='boolean')return{booleanValue:v};if(typeof v==='number')return Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v};
  if(typeof v==='string')return{stringValue:v};if(Array.isArray(v))return{arrayValue:{values:v.map(fsEnc)}};const fields={};for(const k in v)fields[k]=fsEnc(v[k]);return{mapValue:{fields}}}
// eco(재화 장부)를 함께 저장. 아직 새 규칙을 게시하기 전이라 거부되면(이 로그인에서 eco 저장이 한 번도 성공하지 않았을 때만) json만 저장
async function fsSet(uid,d){const put=w=>fsRequest(uid,'?updateMask.fieldPaths=json&updateMask.fieldPaths=at'+(w?'&updateMask.fieldPaths=eco':''),{method:'PATCH',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({fields:Object.assign({json:{stringValue:JSON.stringify(d)},at:{integerValue:String(Date.now())}},w?{eco:fsEnc(d.eco)}:{})})});
  let r;try{r=await put(true);if(r.status===403&&!ACC.ecoOK)r=await put(false);else if(r.ok)ACC.ecoOK=true}catch(e){throw Object.assign(new Error(e.message),{code:e.code||'network'})}if(!r.ok)throw await fsErr(r)}
const FS_HELP={'no-database':'Firestore 데이터베이스가 아직 없어요. 콘솔 → 빌드 → Firestore Database → 데이터베이스 만들기(서울, 프로덕션 모드)를 해 주세요.',
  'permission-denied':'Firestore 규칙이 막고 있어요. 규칙 탭에 안내한 규칙을 붙여넣고 [게시]를 눌러 주세요.',
  'unauthenticated':'로그인이 풀렸어요. 로그아웃 후 다시 로그인해 주세요.',
  'network':'인터넷 연결이나 광고·추적 차단 기능(콘텐츠 차단기)이 firestore.googleapis.com을 막고 있어요.'};
function accPush(){if(!ACC.uid||!ACC.db||ACC.err)return;const uid=ACC.uid,epoch=ACC.epoch;return fsSet(uid,JSON.parse(JSON.stringify(ACC.d))).catch(e=>{if(!accActive(uid,epoch))return;console.warn('계정 저장 실패',e.code);showBanner('계정 저장 실패','k',String(e.code||'network').slice(0,40))})}
// 게스트 → 계정 합치기(덮어쓰지 않음). 이미 있던 계정이면 게스트가 받은 가입 선물 1000개는 빼서 한 계정에 한 번만 들어가게 함
// 처음 만드는 계정만 게스트 기록을 이어받음(잔액 그대로, 장부는 규칙 상한에 맞춰 다시 만듦). 계정 선물(가입 1000 + 오픈 기념 1000)은 따로 받고, 게스트에서 받은 1200 선물은 다시 주지 않음
function accMerge(guest){const g=accFix(guest),g12=!!g.seed[GIFT1200.id];let r=g;r.seed={};r.mail=r.mail.filter(m=>m.id!=='welcome');
  delete r.eco;r=ecoInit(r);if(g12)r.seed[GIFT1200.id]=1;
  return accSeed(r)}
function loadJS(src){return new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>no(new Error('불러오기 실패: '+src));document.head.appendChild(s)})}
async function accFbInit(){if(!FB_CONFIG||ACC.fb)return!!ACC.fb;const u=`https://www.gstatic.com/firebasejs/${FB_VER}/`;
  await loadJS(u+'firebase-app-compat.js');await loadJS(u+'firebase-auth-compat.js');
  ACC.fb=firebase.initializeApp(FB_CONFIG);ACC.auth=firebase.auth();ACC.db=true;
  ACC.auth.onAuthStateChanged(u=>u?accOnLogin(u):(accInvalidate(),accLoadGuest(),ACC.user=null,accRefresh()));
  try{await ACC.auth.getRedirectResult()}catch(e){}return true}
async function accOnLogin(u,force){if(ACC.uid===u.uid&&!force)return;accInvalidate();const epoch=ACC.epoch;ACC.busy=true;ACC.user=u;ACC.uid=u.uid;ACC.name=u.displayName||u.email||'구글 계정';ACC.err='불러오는 중';
  ACC.d=accFix(LS.get(ACC_CACHE+u.uid,null)||{});accRefresh();
  try{ACC.ecoOK=false;const remote=await fsGet(u.uid);if(!accActive(u.uid,epoch))return;const guest=LS.get(ACC_GUEST,null);
    const gHas=guest&&(guest.balls||guest.credits||(guest.owned||[]).length||Object.keys(guest.boxes||{}).length||(guest.mail||[]).some(m=>m.claimed)||!!(guest.seed&&guest.seed[GIFT1200.id]));
    const take=gHas&&!remote;   // 이미 있는 계정은 게스트 기록을 이어받지 않음(게스트 기록은 이 기기에 그대로 남음)
    ACC.d=take?accMerge(guest):accSeed(accFix(remote||{}));
    await fsSet(u.uid,JSON.parse(JSON.stringify(ACC.d)));if(!accActive(u.uid,epoch))return;ACC.err='';
    if(take){const g=accBlank();g.seed.welcome=1;g.seed[GIFT1200.id]=1;LS.set(ACC_GUEST,g)}   // 계정에 저장된 뒤에만 게스트를 비움(가입 선물 재지급 없음)
    showBanner('로그인','ball',ACC.name)}catch(e){if(!accActive(u.uid,epoch))return;console.warn('계정 불러오기 실패',e.code);ACC.err=String(e.code||'network');showBanner('계정 불러오기 실패','k',ACC.err.slice(0,40));setTimeout(()=>{if(accActive(u.uid,epoch)){try{accModal()}catch(x){}}},1200)}
  ACC.busy=false;LS.set(ACC_CACHE+u.uid,ACC.d);accRefresh();if(typeof careerOnLogin==='function')careerOnLogin(u.uid)}
async function accLogin(){if(window.INAPP&&INAPP.blockLogin)return INAPP.escape('login');   // 인스타 등 인앱 브라우저: 구글이 로그인을 막으므로(403 disallowed_useragent) 외부 브라우저 안내
  if(!FB_CONFIG)return showBanner('로그인 준비 중','k','Firebase 연결 전이라 게스트로 저장돼요');
  try{await accFbInit();const pv=new firebase.auth.GoogleAuthProvider();
    try{await ACC.auth.signInWithPopup(pv)}catch(e){if(/popup|operation-not-supported/i.test(e.code||e.message))await ACC.auth.signInWithRedirect(pv);else throw e}}
  catch(e){console.warn(e);showBanner('로그인 실패','k',String(e.code||e.message||e).slice(0,40))}}
async function accLogout(){try{if(ACC.auth)await ACC.auth.signOut()}catch(e){showBanner('로그아웃 실패','k','다시 시도해 주세요');return}accInvalidate();ACC.user=null;accLoadGuest();accRefresh()}
function accInit(){accLoadGuest();if(FB_CONFIG)accFbInit().catch(e=>console.warn(e))}

/* ---------- 보유·재화 ---------- */
const accOwns=id=>!!ACC.d&&ACC.d.owned.includes(id);
const spId=name=>'sp:'+name;
function spOwned(name){return accOwns(spId(name))}
function spPicks(){
  const own=new Set(SPECIALS.filter(c=>c.img&&!c._opp&&spOwned(c.name)).map(c=>c.name));
  return cleanSpPicks(ACC.d?.spPick).filter(n=>own.has(n));
}
function mySpCards(){
  const owned=SPECIALS.filter(c=>c.img&&!c._opp&&spOwned(c.name));
  const picked=spPicks();
  return picked.length?picked.map(n=>owned.find(c=>c.name===n)).filter(Boolean):owned;
}
function toggleSpPick(name,account){
  if(ACC.d!==account||!SPECIALS.some(c=>c.name===name&&c.img&&!c._opp)||!spOwned(name))return false;
  const picks=spPicks();
  account.spPick=picks.includes(name)?picks.filter(n=>n!==name):[...picks,name];
  accSave();
  if(!G){
    [0,1].forEach(spApply);
    if(NET.on&&!NET.host)netSend({t:'sp',spd:spDefs()});
  }
  return true;
}
function accExchange(n){n=Math.floor(n);if(n<1||ACC.d.credits<n*100)return false;ACC.d.eco.cspent+=n*100;ACC.d.eco.earned+=n;ecoSync(ACC.d);accLog('exchange',{balls:n,credits:-n*100});accSave();return true}
function rnd(){try{const a=new Uint32Array(1);crypto.getRandomValues(a);return a[0]/4294967296}catch(e){return Math.random()}}
function rollCredit(){const r=rnd()*100;return r<60?1:r<80?2:r<95?3:r<99?4:5}

/* ---------- 우편함 ---------- */
// 보상 우편은 받으면 목록에서 사라지고, 공지(보상 없는 우편)는 X로 지움. 항목은 지우지 않고 hidden 표시만 함(게스트→계정 합치기의 가입 선물 판정이 수령 기록을 씀)
const mailHasRew=m=>!!(m.balls||m.credits);
const mailShown=m=>!m.hidden&&!(m.claimed&&mailHasRew(m));
const mailUnread=()=>ACC.d?ACC.d.mail.filter(m=>!m.claimed&&!m.hidden).length:0;
function mailClaim(m){if(!m||m.claimed)return;m.claimed=true;m.claimedAt=Date.now();const e=ACC.d.eco;if(ECO_GIFTS[m.id]&&!e.gifts[m.id]){e.gifts[m.id]=1;e.earned+=ECO_GIFTS[m.id]}ecoSync(ACC.d);accLog('mail',{id:m.id,balls:m.balls||0,credits:m.credits||0})}
function mailDismiss(m){if(!m||mailHasRew(m)&&!m.claimed)return;m.claimed=true;m.hidden=true;m.hiddenAt=Date.now()}
function mailModal(){const L=ACC.d.mail,V=L.map((m,i)=>[m,i]).filter(([m])=>mailShown(m)),rewLeft=L.some(m=>mailHasRew(m)&&!m.claimed);
  modal(`<h3>📮 우편함</h3>
   ${V.length?`<div class="mlist">${V.map(([m,i])=>`<div class="mitem ${m.claimed?'done':''}"><div><b>${esc(m.title)}</b><br><small>${esc(m.body||'')}</small>${mailHasRew(m)?`<br><span class="mrew">${m.balls?`⚾ ${m.balls}`:''}${m.credits?` 💳 ${m.credits}`:''}</span>`:''}</div>
     ${mailHasRew(m)?`<button class="btn sm gold" data-mc="${i}">받기</button>`:`<button class="mx" data-mx="${i}" aria-label="공지 지우기">✕</button>`}</div>`).join('')}</div>`:'<p class="note">우편이 없어요.</p>'}
   <div class="row">${rewLeft?'<button class="btn gold" id="mAll">모두 받기</button>':''}<button class="btn sm gray" id="mEx">💳 크레딧 교환</button><button class="btn sm" id="mCl">닫기</button></div>`,el=>{
   el.querySelectorAll('[data-mc]').forEach(b=>b.onclick=()=>{mailClaim(L[+b.dataset.mc]);accSave();showBanner('받기 완료','ball','');mailModal()});
   el.querySelectorAll('[data-mx]').forEach(b=>b.onclick=()=>{mailDismiss(L[+b.dataset.mx]);accSave();mailModal()});
   const a=el.querySelector('#mAll');if(a)a.onclick=()=>{L.filter(mailHasRew).forEach(mailClaim);accSave();showBanner('모두 받기','ball','⚾ '+ACC.d.balls);mailModal()};
   el.querySelector('#mEx').onclick=()=>exchangeModal(mailModal);el.querySelector('#mCl').onclick=()=>{closeModal();accRefresh()}})}
function exchangeModal(back){const mx=Math.floor(ACC.d.credits/100);
  modal(`<h3>💳 크레딧 교환</h3><p class="note">100크레딧 → 야구공 1개</p><p class="center" style="font-size:20px">보유 💳 ${ACC.d.credits} · ⚾ ${ACC.d.balls}</p>
   <div class="row"><button class="btn gold" id="x1" ${mx>=1?'':'disabled'}>1개 교환</button><button class="btn" id="xM" ${mx>=1?'':'disabled'}>최대 ${mx}개</button></div>
   <div class="row"><button class="btn sm gray" id="xB">돌아가기</button></div>`,el=>{
   el.querySelector('#x1').onclick=()=>{if(accExchange(1))showBanner('교환','ball','⚾ +1');exchangeModal(back)};
   el.querySelector('#xM').onclick=()=>{if(accExchange(mx))showBanner('교환','ball','⚾ +'+mx);exchangeModal(back)};
   el.querySelector('#xB').onclick=()=>back?back():closeModal()})}

/* ---------- PvP 보상 ---------- */
function pvpReward(){try{if(!G||!G.over||typeof MODE==='undefined'||MODE!=='pvp'||!NET.on||NET.rwd===G.gameId)return 0;NET.rwd=G.gameId;NET.reward=null;
  const me=G.teams[NET.me],op=G.teams[1-NET.me],a=tot(me),b=tot(op),res=a>b?'win':a<b?'lose':'draw',now=Date.now(),e=ACC.d.eco;let n=res==='win'?8+Math.floor(rnd()*3):1;
  if(now-e.at<ECO_PVP_GAP)n=0;else{n=Math.min(n,ECO_PVP_MAX);e.pvp+=n;e.earned+=n;e.at=now;ecoSync(ACC.d)}   // 규칙: PvP 보상은 2분에 한 번, 10개까지
  accLog('pvp',{res,balls:n,draft:!!G.draft,ps:!!(G.ps||(typeof PSG!=='undefined'&&PSG))});accSave();NET.reward={res,n,id:G.gameId};return n}catch(e){console.warn(e);return 0}}
const rewardHtml=()=>{const r=typeof NET!=='undefined'&&NET.reward;return r&&G&&r.id===G.gameId?`<p class="center rewd">⚾ +${r.n} <small>${r.res==='win'?'승리 보상':r.res==='lose'?'패배 보상':'무승부 보상'}</small></p>`:''};

/* ---------- 배너 데이터 ---------- */
let BANNERS=[];
/* v7.5 배너: Banner/index.json(목록·순서·올림/내림) + Banner/<id>/banner.json(구성) + Banner/<id>/card.jpg
   목록은 GitHub 원본(raw)을 먼저 읽어 Actions로 올리기·내리기 하면 사이트 재배포 없이 몇 분 안에 반영, 실패하면 사이트 사본 */
const BN_RAW='https://raw.githubusercontent.com/seung000313-oss/Bb/main/Banner/';
let ALL_BANNERS=[];
async function getJSON(urls){for(const u of urls){try{const r=await fetch(u,{cache:'no-store'});if(r.ok)return await r.json()}catch(e){}}return null}
const bnImg=(id,u)=>!u?'':/^(https?:|data:|\/|assets\/|Banner\/)/.test(u)?u:'Banner/'+id+'/'+u;
let bannerRefreshAt=-Infinity,bannerRefreshPending=null;
function refreshBanners(){
  if(document.hidden||G&&!G.over)return Promise.resolve(false);
  if(bannerRefreshPending)return bannerRefreshPending;
  const t=Date.now();
  if(t-bannerRefreshAt<60000)return Promise.resolve(false);
  bannerRefreshAt=t;
  bannerRefreshPending=loadBanners(t).finally(()=>{bannerRefreshPending=null});
  return bannerRefreshPending;
}
async function loadBanners(t){
  const idx=await getJSON([BN_RAW+'index.json?t='+t,gUrl('Banner/index.json?t='+t)]);
  if(!Array.isArray(idx?.banners))return false;
  const previous=new Map(ALL_BANNERS.map(b=>[b.id,b]));
  const ids=new Set();
  const entries=idx.banners.filter(e=>e&&typeof e.id==='string'&&/^[a-z0-9_-]+$/i.test(e.id)&&!ids.has(e.id)&&ids.add(e.id));
  const out=(await Promise.all(entries.map(async e=>{
    const desc=await getJSON([gUrl('Banner/'+e.id+'/banner.json?t='+t),BN_RAW+e.id+'/banner.json?t='+t]);
    const old=previous.get(e.id);
    const live=e.live!==false;
    if(!Array.isArray(desc?.cards)||!desc.cards.length)return old?{...old,live}:null;
    return {...desc,id:e.id,live,img:bnImg(e.id,desc.img),
      cards:desc.cards.map(c=>c.img?{...c,img:bnImg(e.id,c.img)}:c)};
  }))).filter(Boolean);
  if(G&&!G.over){bannerRefreshAt=-Infinity;return false}
  if(JSON.stringify(out)===JSON.stringify(ALL_BANNERS))return false;
  for(const b of out){
    if(JSON.stringify(previous.get(b.id)?.cards)===JSON.stringify(b.cards))continue;
    b.cards.filter(c=>c.special&&c.player).forEach(c=>{try{spRegister(c)}catch(e){}});
  }
  ALL_BANNERS=out;BANNERS=out.filter(b=>b.live);
  const open=document.getElementById('gacha')?.dataset.b;
  if(open&&!bannerById(open))gachaClose();else accRefresh();
  return true;
}
// v7.8 뽑은 스페셜 카드 선수: 와일드카드에 등록하고, 바뀐 값이 있으면 배너 원본값으로 되돌림(편집 불가)
function spRegister(c){const fresh=Object.assign({name:c.name,alias:''},JSON.parse(JSON.stringify(c.player)),{img:c.img});
  if(typeof SP_LOCK!=='undefined')SP_LOCK.add(c.name);const i=SPECIALS.findIndex(x=>x.name===c.name);
  if(i<0){SPECIALS.push(fresh);saveSpecials();return}
  const old=SPECIALS[i];fresh.alias=old.alias||'';if(old.dbId)return;
  if(JSON.stringify(old)!==JSON.stringify(fresh)){SPECIALS[i]=fresh;saveSpecials()}
  const n=c.name;
  if(typeof ARS_OVR!=='undefined'&&ARS_OVR[n]){delete ARS_OVR[n];try{saveOvr()}catch(e){}}
  if(typeof HAND_OVR!=='undefined'&&(HAND_OVR['b:'+n]||HAND_OVR['p:'+n])){delete HAND_OVR['b:'+n];delete HAND_OVR['p:'+n];try{saveHand()}catch(e){}}
  if(typeof SPD_OVR!=='undefined'&&SPD_OVR[n]!=null){delete SPD_OVR[n];try{saveSpd()}catch(e){}}
  if(typeof TR_OVR!=='undefined'&&TR_OVR){let t=false;for(const k of Object.keys(TR_OVR)){try{if(JSON.parse(k)[2]===n){delete TR_OVR[k];t=true}}catch(e){}}if(t)try{saveTr()}catch(e){}}}
const bannerById=id=>BANNERS.find(b=>b.id===id);
const cardOf=(b,id)=>b.cards.find(c=>c.id===id);
function boxOf(b){let x=ACC.d.boxes[b.id];const ids=b.cards.map(c=>c.id);
  if(!x||!Array.isArray(x.left)){x=ACC.d.boxes[b.id]={left:ids.slice(),drawn:0,resets:0}}else x.left=x.left.filter(id=>ids.includes(id));return x}
function boxReset(b){ACC.d.boxes[b.id]={left:b.cards.map(c=>c.id),drawn:0,resets:((ACC.d.boxes[b.id]||{}).resets||0)+1};accLog('reset',{banner:b.id});accSave()}
function gDraw(b,n){if(ACC.uid&&ACC.err)return{err:'계정 데이터를 불러온 뒤에 뽑을 수 있어요'};const x=boxOf(b);n=Math.min(n,x.left.length);if(n<1)return{err:'상자가 비었어요'};if(ACC.d.balls<n)return{err:'야구공이 부족해요'};
  ACC.d.eco.draws+=n;const out=[];
  for(let k=0;k<n;k++){const i=Math.floor(rnd()*x.left.length),id=x.left.splice(i,1)[0],c=cardOf(b,id)||{id,name:id};let cr=0,isNew=false,dup=false;
    if(c.special){if(ACC.d.eco.owned.includes(id)){dup=true;cr=10}else{ACC.d.eco.owned.push(id);isNew=true}}else cr=rollCredit();
    ACC.d.eco.cearned+=cr;ecoSync(ACC.d);out.push({c,cr,isNew,dup})}
  x.drawn+=n;accLog('draw',{banner:b.id,n,cards:out.map(o=>o.c.id),credits:out.reduce((s,o)=>s+o.cr,0)});accSave();return{out}}

/* ---------- 카드 그리기 ---------- */
const SILH=`<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet"><defs><linearGradient id="slg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d1a6e"/><stop offset="1" stop-color="#2f6be0"/></linearGradient></defs>
  <rect width="100" height="100" fill="url(#slg)"/><path d="M62 100 L100 52 L100 100 Z" fill="#5fb4ff" opacity=".55"/>
  <path d="M14 100 Q16 78 36 72 L44 68 L56 68 L64 72 Q84 78 86 100 Z" fill="#efe9e4"/><rect x="42" y="56" width="16" height="16" rx="5" fill="#cfc6c0"/>
  <ellipse cx="50" cy="42" rx="17" ry="21" fill="#cfc6c0"/><path d="M33 40 Q32 18 50 17 Q69 17 67 40 Q63 27 50 27 Q38 27 33 40 Z" fill="#5a5e66"/></svg>`;
// 사진 칸 배경만(도트 얼굴 뒤)
const SILH_BG=SILH.replace(/<path d="M14 100[\s\S]*?<\/svg>/,'</svg>');
// 스탠다드 카드 사진 칸: 도트 얼굴(assets/pixface.js), 없으면 실루엣
function cardPhoto(c){const u=n9CardPortrait(c);
  return u?SILH_BG+`<img class="pxf" src="${u}" alt="">`:SILH}
// 일반 카드: 남색 바탕·사선 빛줄기·은색 테두리, 왼쪽 위 오버롤·포지션, 오른쪽 위 사진 자리, 아래 이름
function cardMeta(c){if(c.ovr!=null&&c.ovr!=='')return{ovr:c.ovr,pos:c.posc||''};
  try{const club=clubKeyOf(c.team),r=club&&(CLUB_ROWS.get(club)||[]).find(x=>x.name===c.name);
    if(r){const d=Object.assign({},r,r.isP?{}:{nat:r.nat&&r.nat.length?r.nat:natOf(r.name,r.pos,r.regPos)});return{ovr:ovrOf(d,club),pos:posAbbr(d)}}}catch(e){}
  return{ovr:'',pos:''}}
function cardHtml(c,opt){opt=opt||{};const img=c.img||(c.special?cardImg(c.name):'');   // 노멀 카드는 이름·연도가 같은 스페셜 이미지와 분리.
  const label=String(typeof n9LineupName==='function'?(c.displayName||n9LineupName(c,c.team)):c.name||'');
  const foil=['black','pink','gold'].includes(opt.foil)?opt.foil:'gold';
  if(img)return`<div class="pcard sp ${opt.cls||''}" data-foil="${foil}"><img src="${esc(gUrl(img))}" alt="${esc(label)}" loading="lazy"></div>`;
  const m=cardMeta(c);
  // 이미지가 없는 스페셜도 종전의 대체 틀을 유지한다.
  if(c.special)return`<div class="pcard nm ${opt.cls||''}" data-foil="${foil}"><div class="pcph">${cardPhoto(c)}</div><div class="pco">${esc(m.ovr)}</div><div class="pcp">${esc(m.pos)}</div><div class="pcn">${esc(label)}</div></div>`;
  const seasonLabel=/^(['’]\d{2}|\d{4})\s+(.+)$/.exec(label);
  const name=seasonLabel?seasonLabel[2]:label;
  const year=seasonLabel?seasonLabel[1]:(Number.isInteger(c.cardSeason)?String(c.cardSeason):'');
  let accent='#7899ac';
  try {
    const team=c.team||c.dbTeam||c.club;
    if(team&&typeof standardKit==='function'){
      const trim=standardKit(team,c.dbTeam||team,'home',accent)?.trim;
      if(typeof trim==='string'&&/^#[0-9a-f]{6}$/i.test(trim))accent=trim;
    }
  }catch(_){/* kit data is optional */}
  const portrait=n9CardPortrait(c);
  const silhouette=SILH.replace(/<defs>[\s\S]*?<\/defs>/,'').replace(/<rect width="100"[\s\S]*?(?=<path d="M14)/,'');
  const portraitMarkup=portrait?`<img class="pxf" src="${esc(portrait)}" alt="" decoding="async">`:silhouette;
  return`<div class="pcard nm n9-normal ${opt.cls||''}" style="--n9-card-accent:${accent}" aria-label="${esc([label,m.pos,m.ovr!==''?'OVR '+m.ovr:''].filter(Boolean).join(' '))}"><div class="pcph" aria-hidden="true">${portraitMarkup}</div><div class="n9-normal-rating">${m.ovr!==''?`<b class="pco">${esc(m.ovr)}</b>`:''}${m.pos?`<span class="pcp">${esc(m.pos)}</span>`:''}</div><div class="n9-normal-id">${year?`<span class="n9-normal-year">${esc(year)}</span>`:''}<b class="pcn" title="${esc(label)}">${esc(name)}</b></div></div>`;}

function cardImg(name){try{const s=SPECIALS.find(x=>x.name===name);if(s&&s.img)return s.img}catch(e){}for(const b of ALL_BANNERS){const c=b.cards.find(x=>x.name===name&&x.img);if(c)return c.img}return''}

/* ---------- 설정 화면 상단 띠·배너 ---------- */
function accStripHtml(){if(!ACC.d)return'';const u=mailUnread();
  return`<div class="accbar" id="accBar"><span class="accw">야구공 <b id="accB">${ACC.d.balls}</b></span><span class="accw">크레딧 <b id="accC">${ACC.d.credits}</b></span>
   <button class="accbtn" id="accMail" aria-label="우편함${u?` 새 우편 ${u}통`:''}"><svg class="sn-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v12H3zM3 7l9 7 9-7"/></svg>${u?`<i>${u}</i>`:''}</button><button class="accbtn acclog" id="accLog">${ACC.uid?esc(ACC.name.slice(0,8)):'로그인'}</button></div>`}
function bannerStripHtml(){if(!BANNERS.length||!ACC.d)return'';return BANNERS.map(b=>{const x=boxOf(b),f=cardOf(b,b.featured)||{};
  return`<button class="gbanner" data-gb="${esc(b.id)}"><img src="${esc(gUrl(b.img||f.img||''))}" alt=""><span class="gbt"><b>${esc(b.title)}</b><small>${esc(b.sub||'')}</small><em>남은 카드 ${x.left.length}/${b.cards.length}${accOwns(b.featured)?' · 보유 중':''}</em></span><span class="gbgo">뽑기 ▶</span></button>`}).join('')}
function accBind(el){if(!el)return;const q=s=>el.querySelector(s);
  if(q('#accMail'))q('#accMail').onclick=mailModal;
  if(q('#accLog'))q('#accLog').onclick=accModal;
  el.querySelectorAll('[data-gb]').forEach(b=>b.onclick=()=>gachaOpen(b.dataset.gb))}
function accRefresh(){const bar=document.getElementById('accBar');if(bar&&ACC.d){const p=bar.parentNode,t=document.createElement('div');t.innerHTML=accStripHtml();p.replaceChild(t.firstChild,bar);accBind(p)}
  const gs=document.getElementById('gbWrap');if(gs){gs.innerHTML=bannerStripHtml();accBind(gs)}
  const gx=document.getElementById('gacha');if(gx&&gx.dataset.b)gachaDraw(gx.dataset.b)}
function accModal(){modal(`<h3>👤 계정</h3>
  ${ACC.uid&&ACC.err&&ACC.err!=='불러오는 중'?`<p class="note" style="color:#ff8a7a">⚠ 계정 데이터를 불러오지 못했어요: <b>${esc(ACC.err)}</b><br>${esc(FS_HELP[ACC.err]||'보호를 위해 저장을 멈췄어요. 인터넷 연결과 Firebase 설정(Firestore 데이터베이스·규칙)을 확인한 뒤 다시 시도해 주세요.')}</p><div class="row"><button class="btn gold" id="aRe">다시 시도</button></div>`:''}
  ${ACC.uid?`<p class="center">구글 계정 <b>${esc(ACC.name)}</b>로 로그인돼 있어요.<br><small class="note">보유 카드·재화·상자·우편이 계정에 저장돼 다른 기기에서도 이어져요.</small></p>`
   :`<p class="note">지금은 <b>게스트</b>예요. 보유 카드·재화가 이 기기에만 저장돼요. 구글로 로그인하면 계정에 저장되고, 지금까지의 게스트 데이터도 계정에 더해져요. <b style="color:#ffe066">첫 로그인 때 우편함으로 야구공 1000개를 보내 드려요.</b></p>${FB_CONFIG?'':'<p class="note" style="color:#ffb37a">구글 로그인은 연결 준비 중이에요.</p>'}`}
  <p class="center">⚾ ${ACC.d.balls} · 💳 ${ACC.d.credits} · 스페셜 카드 ${ACC.d.owned.length}장</p>
  <div class="row">${ACC.uid?'<button class="btn gray" id="aOut">로그아웃</button>':`<button class="btn gold" id="aIn" ${FB_CONFIG?'':'disabled'}>G 구글로 로그인</button>`}<button class="btn sm" id="aCl">닫기</button></div>`,el=>{
  const re=el.querySelector('#aRe');if(re)re.onclick=()=>{closeModal();if(ACC.user)accOnLogin(ACC.user,true)};
  const i=el.querySelector('#aIn'),o=el.querySelector('#aOut');if(i)i.onclick=()=>{closeModal();accLogin()};if(o)o.onclick=()=>{accLogout();closeModal()};el.querySelector('#aCl').onclick=closeModal})}

/* ---------- 가챠 화면(이풋볼 Box Draw 구도) ---------- */
function gachaOpen(id){let g=document.getElementById('gacha');if(!g){g=document.createElement('div');g.id='gacha';document.body.appendChild(g)}g.dataset.b=id;g.classList.add('on');gachaDraw(id)}
function gachaClose(){const g=document.getElementById('gacha');if(g){g.classList.remove('on');g.innerHTML='';delete g.dataset.b}accRefresh()}
// 스페셜이 여러 장인 배너는 프로모션 화면에 모두 나란히. 이름표는 고유 기술이면 주황(없으면 첫 번째)
const featOf=(b,f)=>{const sps=b.cards.filter(c=>c.special);return sps.length>1?sps:[f]};
function lblUq(b,t,i){const L=b.labels||[];try{if(L.some(l=>UNIQUE_T.includes(l)))return UNIQUE_T.includes(t)}catch(e){}return!i}
// 스페셜 카드마다 그 선수에게 적용되는 특성 이름표를 카드 위에 세로로(고유 기술 먼저, 나머지는 배너 이름표 순서). 어느 카드에도 없는 배너 이름표만 위에 한 줄로
const isUqT=t=>{try{return UNIQUE_T.includes(t)}catch(e){return false}};
function cardLbl(b,c){const L=b.labels||[],own=c.labels||(c.player&&c.player.traits)||[],o=t=>{const i=L.indexOf(t);return i<0?99:i};return own.filter((t,i,a)=>a.indexOf(t)===i).sort((x,y)=>(isUqT(y)-isUqT(x))||o(x)-o(y))}
function gachaDraw(id){const b=bannerById(id),g=document.getElementById('gacha');if(!b||!g)return;const x=boxOf(b),f=cardOf(b,b.featured)||b.cards[0],L=x.left.length;
  const can1=L>=1&&ACC.d.balls>=1,can10=L>=10&&ACC.d.balls>=10;
  g.innerHTML=`<div class="gx">
   <div class="gxh"><div><small>스페셜 카드 · Box Draw</small><h2>${esc(b.title)}</h2>${b.end?`<p>종료: ${esc(b.end)}</p>`:`<p>${esc(b.sub||'')}</p>`}</div>
     <div class="gxr"><span class="gxl">Limited Draw: <b>${L}</b>/${b.cards.length}</span><button class="gxc" id="gxC">✕ 닫기</button></div></div>
   <div class="gxm">
     <div class="gxbtns">
       <button class="gxb main" id="gx1" ${can1?'':'disabled'}><span>1회 뽑기</span><b>⚾ 1</b></button>
       <button class="gxb" id="gx10" ${can10?'':'disabled'}><span>10회 뽑기</span><b>⚾ 10</b></button>
       <button class="gxb sub" id="gxA">전체 카드</button>
       <button class="gxb sub" id="gxD">구성 및 확률</button>
     </div>
     <div class="gxfeat">${(()=>{const fs=featOf(b,f),per=fs.map(c=>cardLbl(b,c)),used=new Set(per.flat()),rest=per.some(a=>a.length)?(b.labels||[]).filter(t=>!used.has(t)):(b.labels||[]);
       return `${rest.length?`<div class="gxtags">${rest.map((t,i)=>`<span class="${lblUq(b,t,i)?'uq':''}">${esc(t)}</span>`).join('')}</div>`:''}
       <div class="gxcards${fs.length>1?' multi':''} n${fs.length}">${fs.map((f,k)=>`<div class="gxcol">${per[k].length?`<div class="gxtags v">${per[k].map(t=>`<span class="${isUqT(t)?'uq':''}">${esc(t)}</span>`).join('')}</div>`:''}<div class="gxcardw ${accOwns(f.id)?'own':''}">${cardHtml(f)}${accOwns(f.id)?'<span class="gxown">보유 중</span>':''}${x.left.includes(f.id)?'':'<span class="gxgone">이번 상자에서 획득함</span>'}</div></div>`).join('')}</div>`})()}</div>
   </div>
   <p class="gxnote">남은 ${L}장 중 1장씩, 매 회 모든 카드 확률 동일(${L?`1/${L} = ${(100/L).toFixed(L>=50?2:1)}%`:'-'}). 스페셜 카드 중복 시 크레딧 10.${ACC.d.balls<1&&mailUnread()?' <b style="color:#ffe066">📮 우편함에서 야구공을 받으세요.</b>':ACC.d.balls<1&&!ACC.uid?' <b style="color:#ffe066">구글 로그인하면 우편함으로 야구공 1000개를 보내 드려요.</b>':''}</p>
   <div class="gxf"><button class="gxb sub" id="gxR">⟲ Reset</button><span class="gxw">⚾ <b>${ACC.d.balls}</b> · 💳 <b>${ACC.d.credits}</b></span><button class="gxb sub" id="gxE">💳 교환</button></div></div>`;
  const q=s=>g.querySelector(s);
  q('#gxC').onclick=gachaClose;
  q('#gx1').onclick=()=>gachaRun(b,1);q('#gx10').onclick=()=>gachaRun(b,10);
  q('#gxA').onclick=()=>seeAll(b);q('#gxD').onclick=()=>gDetails(b);q('#gxE').onclick=()=>exchangeModal(()=>{closeModal();gachaDraw(id)});
  q('#gxR').onclick=()=>modal(`<h3>⟲ 상자 리셋</h3><p class="note">상자를 처음 ${b.cards.length}장으로 되돌려요. 이미 얻은 카드와 재화는 그대로예요. 리셋 후 다시 뽑은 스페셜 카드는 중복으로 크레딧 10을 받아요.</p>
    <div class="row"><button class="btn gold" id="rY">리셋</button><button class="btn sm gray" id="rN">취소</button></div>`,el=>{el.querySelector('#rY').onclick=()=>{boxReset(b);closeModal();gachaDraw(id);showBanner('상자 리셋','ball',b.cards.length+'장')};el.querySelector('#rN').onclick=closeModal})}
function seeAll(b){const x=boxOf(b),L=x.left.length,cs=b.cards.slice().sort((p,q)=>(q.special?1:0)-(p.special?1:0));
  modal(`<h3>See All — ${esc(b.title)}</h3><p class="note">남은 <b>${L}</b>/${b.cards.length}장 · 지금 한 장당 확률 ${L?`1/${L} (${(100/L).toFixed(2)}%)`:'-'} · 흐린 카드는 이번 상자에서 이미 뽑힘</p>
   <div class="cgrid sm">${cs.map(c=>`<div class="cgi ${x.left.includes(c.id)?'':'gone'}">${cardHtml(c)}</div>`).join('')}</div>
   <div class="row"><button class="btn sm" id="saC">닫기</button></div>`,el=>el.querySelector('#saC').onclick=closeModal)}
function gDetails(b){const ns=b.cards.filter(c=>!c.special).length,ss=b.cards.filter(c=>c.special);
  modal(`<h3>Details</h3><div class="note" style="text-align:left;line-height:1.6">
   <b>구성</b>: 총 ${b.cards.length}장 — 스페셜 카드 ${ss.length}장(${ss.map(c=>esc(c.name)).join(', ')}), 일반 카드 ${ns}장<br>
   <b>방식</b>: 상자에서 꺼낸 카드는 돌려놓지 않는 비복원 추출이에요. 매 회 남은 카드 n장이 모두 1/n로 같은 확률이에요. 마지막 1장까지 뽑으면 스페셜 카드는 반드시 나와요.<br>
   <b>비용</b>: 1회 ⚾1, 10회 ⚾10(남은 카드가 10장 미만이면 1회씩)<br>
   <b>스페셜 카드</b>: 처음 얻으면 와일드카드 목록에 추가돼요. 이미 가지고 있으면 크레딧 10을 받아요.<br>
   <b>일반 카드</b>: 선수 추가 효과는 없고 크레딧을 받아요 — 1개 60%, 2개 20%, 3개 15%, 4개 4%, 5개 1%<br>
   <b>교환</b>: 100크레딧 → 야구공 1개<br>
   <b>리셋</b>: 언제든 상자를 처음 ${b.cards.length}장으로 되돌릴 수 있어요. 얻은 카드·재화는 그대로예요.</div>
   <div class="row"><button class="btn sm" id="dC">닫기</button></div>`,el=>el.querySelector('#dC').onclick=closeModal)}
// 뽑기 연출: 1회는 한 장 크게 뒤집기, 10회는 2×5 격자로 차례로 뒤집기. 건너뛰기로 한 번에 공개
function gachaRun(b,n){const r=gDraw(b,n);if(r.err)return showBanner(r.err,'k','');const g=document.getElementById('gacha');if(!g)return;
  const out=r.out,sp=out.some(o=>o.c.special),k=out.filter(o=>o.c.special).length,calm=k>0&&rnd()<0.1,tier=!k||calm?'':k===1?'gold':k===2?'pink':'black';   // 스페셜 연출: 1명 황금·2명 핑크·3명 이상 검정, 10%는 연출 없이 깜짝 등장
  const ov=document.createElement('div');ov.className='gxrun'+(n>1?' multi':'')+(tier?' t-'+tier:'');
  ov.innerHTML=`<div class="gxstage ${n>1?'grid':''}">${out.map((o,i)=>`<div class="flip ${o.c.special&&tier?'spc':''}" data-i="${i}"><div class="fi"><div class="ff back"><span>⚾</span></div><div class="ff front">${cardHtml(o.c,{foil:tier})}
     <div class="fcap">${o.c.special?(o.isNew?'NEW! 와일드카드 추가':'중복 — 💳 +10'):`💳 +${o.cr}`}</div></div></div></div>`).join('')}</div>
   <div class="gxrb"><button class="gxb sub" id="gxSk">건너뛰기 ▶▶</button></div>`;
  g.appendChild(ov);const fl=[...ov.querySelectorAll('.flip')];let i=0,done=false;
  const fin=()=>{if(done)return;done=true;fl.forEach(f=>f.classList.add('on'));const tot=out.reduce((s,o)=>s+o.cr,0);
    ov.querySelector('.gxrb').innerHTML=`<div class="gxsum">${sp?(out.some(o=>o.c.special&&o.isNew)?`<b class="gold">🎉 ${out.filter(o=>o.c.special&&o.isNew).map(o=>esc(o.c.name)).join(', ')} 획득! 와일드카드에 추가됐어요</b><br>`:'<b>스페셜 카드 중복 — 💳 +10</b><br>'):''}${calm?'<b class="gxsurp">😮 깜짝 획득! 예고 없이 스페셜 카드가 나왔어요</b><br>':''}받은 크레딧 💳 +${tot} · 보유 ⚾ ${ACC.d.balls} · 💳 ${ACC.d.credits}</div>
      <div class="row" style="justify-content:center"><button class="gxb main" id="gxOk">확인</button>${boxOf(b).left.length&&ACC.d.balls>=n&&boxOf(b).left.length>=n?`<button class="gxb" id="gxAg">한 번 더 (⚾ ${n})</button>`:''}</div>`;
    ov.querySelector('#gxOk').onclick=()=>{ov.remove();gachaDraw(b.id)};const ag=ov.querySelector('#gxAg');if(ag)ag.onclick=()=>{ov.remove();gachaDraw(b.id);gachaRun(b,n)}};
  const step=()=>{if(done)return;if(i>=fl.length)return setTimeout(fin,350);const f=fl[i++];f.classList.add('on');if(f.classList.contains('spc')){ov.classList.add('burst');try{sfxJingle&&sfxJingle('end')}catch(e){}}
    setTimeout(step,f.classList.contains('spc')?1400:(n>1?220:700))};
  if(!tier){ov.querySelector('#gxSk').onclick=fin;setTimeout(step,n>1?250:450);return}
  gxIconic(ov,out.filter(o=>o.c.special).map(o=>o.c),tier,skipped=>{if(skipped)fin();else setTimeout(step,250)});ov.querySelector('#gxSk').onclick=()=>{const im=ov.querySelector('.gxim');if(im)im.dispatchEvent(new Event('skip'));fin()}}
// 아이코닉 모먼트식 인트로: 암전 → 빛 기둥·회전 광선 → 번쩍 → 포지션·팀 힌트 → 카드 뒤집기
const GX_POS={P:'투수',SP:'선발투수',RP:'구원투수',CP:'마무리',C:'포수','1B':'1루수','2B':'2루수','3B':'3루수',SS:'유격수',LF:'좌익수',CF:'중견수',RF:'우익수',DH:'지명타자'};
function gxIconic(ov,cs,tier,done){const im=document.createElement('div');im.className='gxim t-'+tier;let over=false;const T=[];
  const pos=c=>{const p=String(c.pos||c.player&&c.player.pos||'').split('/')[0];return GX_POS[p]||p||(c.player&&c.player.type==='P'?'투수':'타자')};
  im.innerHTML=`<div class="gxrays"></div><div class="gxpill"></div><div class="gxball">⚾</div><div class="gxflash"></div>
   <div class="gxhint"><div class="gxtitle">${tier==='black'?'LEGENDARY':'SPECIAL'}${cs.length>1?` <small>×${cs.length}</small>`:''}</div>
   ${cs.slice(0,5).map((c,i)=>`<div class="gxhr" style="--d:${i*0.35}s"><span class="gxhp">${esc(pos(c))}</span><span class="gxht">${esc(c.team||'')}</span></div>`).join('')}</div>
   <div class="gxpart">${Array.from({length:26},(_,i)=>`<i style="--a:${(i*137.5)%360}deg;--r:${38+(i*29)%40}vmin;--t:${(i%7)*0.06}s"></i>`).join('')}</div>`;
  ov.appendChild(im);ov.classList.add('intro');
  const end=sk=>{if(over)return;over=true;T.forEach(clearTimeout);im.classList.add('out');ov.classList.remove('intro');setTimeout(()=>im.remove(),350);done(sk)};
  im.addEventListener('skip',()=>end(true));im.onclick=()=>end(false);
  T.push(setTimeout(()=>im.classList.add('s1'),60));
  T.push(setTimeout(()=>{im.classList.add('s2');try{sfxJingle&&sfxJingle('end')}catch(e){}},900));
  T.push(setTimeout(()=>im.classList.add('s3'),1450));
  T.push(setTimeout(()=>end(false),2700+cs.length*350))}

if(typeof document!=='undefined'){
  accInit();
  refreshBanners();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshBanners()});
}

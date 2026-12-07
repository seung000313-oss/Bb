/* 시그니처 나인 — 인스타·카카오톡 진입 매크로
   PPHTML-BD의 진입 매크로(WebView2 → IE11 → 정지 그림)를 SNS 인앱 브라우저용으로 옮긴 3단계 대체 경로.
   1단계: 인앱 브라우저에서도 게스트로 바로 실행하고 안내 띠를 한 번 보여 줌
   2단계: 구글 로그인처럼 인앱에서 막히는 기능은 외부 브라우저(Safari·Chrome)로 넘기는 안내 시트
   3단계: 화면 그리기를 못 하거나 부팅 중 오류가 나면 정지 미리보기와 외부 브라우저 버튼
   일반 브라우저(Safari·Chrome·PC)에서는 아무것도 바꾸지 않는다. */
(function(root){
'use strict';

// ---------- 순수 함수(테스트 대상) ----------
const APPS=[['kakaotalk',/\bKAKAOTALK\b/i],['instagram',/\bInstagram\b/i],['threads',/\bBarcelona\b/],['facebook',/\bFB(AN|AV|_IAB|IOS)\b|\bFBAV\//]];
function detect(ua,search){
  ua=String(ua||'');let app=null;
  for(const [name,re] of APPS)if(re.test(ua)){app=name;break}
  const os=/iPhone|iPad|iPod/i.test(ua)?'ios':/Android/i.test(ua)?'android':'other';
  let from='';try{from=new URLSearchParams(search||'').get('from')||''}catch(e){}
  return{inApp:!!app,app,os,from:from.slice(0,16)};
}
// 외부 브라우저로 넘길 주소. ?from= 꼬리표는 떼고, 그 밖의 경로·검색어·해시는 그대로 둔다.
function cleanUrl(href){
  const u=new URL(href);u.searchParams.delete('from');
  return u.toString();
}
function escapeLinks(href,os,app){
  const url=cleanUrl(href),u=new URL(url),rest=u.host+u.pathname+u.search,links=[];
  if(u.protocol!=='https:'&&u.protocol!=='http:')return links;
  // 카카오톡 인앱 브라우저는 전용 주소로 휴대폰 기본 브라우저를 연다(iOS·Android 공통).
  if(app==='kakaotalk'&&(os==='ios'||os==='android'))links.push({id:'kakao',label:'기본 브라우저로 열기',href:'kakaotalk://web/openExternal?url='+encodeURIComponent(url)});
  if(os==='ios'){
    links.push({id:'safari',label:'Safari로 열기',href:'x-safari-'+url});
    links.push({id:'chrome',label:'Chrome으로 열기',href:(u.protocol==='https:'?'googlechromes://':'googlechrome://')+rest+u.hash});
  }else if(os==='android'){
    links.push({id:'chrome',label:'Chrome으로 열기',
      href:'intent://'+rest+'#Intent;scheme='+u.protocol.slice(0,-1)+';package=com.android.chrome;S.browser_fallback_url='+encodeURIComponent(url)+';end'});
  }
  return links;
}
const API={detect,cleanUrl,escapeLinks};
if(typeof module!=='undefined'&&module.exports){module.exports=API;return}

// ---------- 브라우저 동작 ----------
const doc=root.document,nav=root.navigator||{};
const info=detect(nav.userAgent,root.location.search);
const APP_NAME={kakaotalk:'카카오톡',instagram:'인스타그램',threads:'스레드',facebook:'페이스북'};
const INAPP=Object.assign({},API,info,{appName:APP_NAME[info.app]||'',blockLogin:info.inApp,storage:true,canvas:true,stage:info.inApp?1:0,errors:0});
root.INAPP=INAPP;
if(!info.inApp||root.location.protocol==='file:'){INAPP.escape=()=>false;return}

try{const k='dny_inapp_probe';root.localStorage.setItem(k,'1');root.localStorage.removeItem(k)}catch(e){INAPP.storage=false}
try{INAPP.canvas=!!doc.createElement('canvas').getContext('2d')}catch(e){INAPP.canvas=false}
doc.documentElement.classList.add('inapp');

const css=`.iab-bar{position:fixed;left:8px;right:8px;top:max(8px,env(safe-area-inset-top));z-index:9998;display:flex;gap:8px;align-items:center;
  padding:8px 10px;border-radius:10px;background:#1a2531;border:1px solid #34465a;color:#e8eef5;font:13px/1.4 sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.45)}
.iab-bar p{margin:0;flex:1}.iab-bar button{flex:none;min-height:36px;border:0;border-radius:8px;font:inherit;cursor:pointer}
.iab-bar .go{background:#ffe066;color:#111;padding:0 10px;font-weight:700}.iab-bar .x{background:transparent;color:#9fb0c2;width:36px}
.iab-ov{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(3,10,12,.82)}
.iab-ov.full{background:#061517}
.iab-sh{width:min(420px,100%);max-height:100%;overflow:auto;box-sizing:border-box;padding:18px;border-radius:14px;background:#13202b;border:1px solid #34465a;color:#e8eef5;font:15px/1.5 sans-serif;text-align:center}
.iab-sh h3{margin:4px 0 8px;font-size:18px;color:#ffe066}.iab-sh p{margin:6px 0;color:#c9d5e1}.iab-sh small{color:#8fa1b3}
.iab-sh img{width:96px;height:96px;border-radius:20px}
.iab-sh a,.iab-sh button{display:block;box-sizing:border-box;width:100%;min-height:46px;margin:8px 0 0;padding:11px;border:0;border-radius:10px;font:inherit;font-weight:700;text-decoration:none;cursor:pointer}
.iab-sh .p{background:#ffe066;color:#111}.iab-sh .s{background:#2b3d4f;color:#e8eef5}.iab-sh .g{background:transparent;color:#9fb0c2;font-weight:400}
.iab-sh input{width:100%;box-sizing:border-box;margin-top:8px;padding:8px;border-radius:8px;border:1px solid #34465a;background:#0b161d;color:#e8eef5;font:12px monospace}`;
function addStyle(){if(doc.getElementById('iab-css'))return;const s=doc.createElement('style');s.id='iab-css';s.textContent=css;doc.head.appendChild(s)}
function el(tag,cls,text){const e=doc.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
function closeSheet(){const o=doc.getElementById('iab-sheet');if(o&&!o.classList.contains('full'))o.remove()}

async function copyUrl(btn,url,box){
  let ok=false;
  try{if(nav.clipboard&&nav.clipboard.writeText){await nav.clipboard.writeText(url);ok=true}}catch(e){}
  if(!ok){const i=el('input');i.readOnly=true;i.value=url;box.appendChild(i);i.focus();i.select();
    try{ok=doc.execCommand('copy')}catch(e){}}
  btn.textContent=ok?'주소를 복사했어요':'아래 주소를 길게 눌러 복사하세요';
}
// 외부 브라우저로 넘기는 버튼 묶음(2단계·3단계 공통)
function escapeButtons(box){
  const url=cleanUrl(root.location.href);
  escapeLinks(root.location.href,info.os,info.app).forEach((l,i)=>{const a=el('a',i?'s':'p',l.label);a.href=l.href;a.rel='noopener';a.dataset.iab=l.id;box.appendChild(a)});
  const c=el('button','s','주소 복사');c.type='button';c.dataset.iab='copy';c.onclick=()=>copyUrl(c,url,box);box.appendChild(c);
  box.appendChild(el('p','',`안 열리면 오른쪽 위 ⋯ 메뉴에서 '외부 브라우저에서 열기'를 누르세요.`));
}

const REASON={
  login:['구글 로그인은 브라우저에서 할 수 있어요',`구글은 ${INAPP.appName||'앱'} 안의 브라우저에서 로그인을 막아요. Safari나 Chrome에서 열면 로그인하고 기록을 계정에 저장할 수 있어요.`],
  menu:['브라우저로 열기',`${INAPP.appName||'앱'} 안에서 쌓은 기록은 이 안에만 남아요. 브라우저에서 열면 로그인·앱 설치·계정 저장을 쓸 수 있어요.`]
};
// 2단계: 안내 시트
function escape(reason){
  addStyle();closeSheet();const bar=doc.getElementById('iab-bar');if(bar)bar.remove();const [t,b]=REASON[reason]||REASON.menu;
  const ov=el('div','iab-ov'),sh=el('div','iab-sh');ov.id='iab-sheet';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');
  sh.append(el('h3','',t),el('p','',b));escapeButtons(sh);
  const k=el('button','g','닫고 계속하기');k.type='button';k.dataset.iab='close';k.onclick=closeSheet;sh.appendChild(k);
  ov.appendChild(sh);ov.addEventListener('click',e=>{if(e.target===ov)closeSheet()});doc.body.appendChild(ov);INAPP.stage=Math.max(INAPP.stage,2);
  return true;
}
INAPP.escape=escape;

// 3단계: 정지 미리보기
function preview(why){
  if(doc.getElementById('iab-preview'))return;addStyle();closeSheet();INAPP.stage=3;INAPP.failReason=why;
  const ov=el('div','iab-ov full'),sh=el('div','iab-sh');ov.id='iab-preview';ov.setAttribute('role','dialog');
  const img=el('img');img.alt='';img.src=(/\/versions\//.test(root.location.pathname)?'../':'')+'icons/icon-512.png';
  sh.append(img,el('h3','','시그니처 나인'),el('p','','KBO 감성 3D 야구 게임'),
    el('p','',`${INAPP.appName||'앱'} 안의 브라우저에서 게임을 시작하지 못했어요. Safari나 Chrome에서 열어 주세요.`));
  escapeButtons(sh);
  const r=el('button','g','다시 시도');r.type='button';r.dataset.iab='retry';r.onclick=()=>root.location.reload();sh.appendChild(r);
  ov.appendChild(sh);doc.body.appendChild(ov);const boot=doc.getElementById('boot');if(boot)boot.classList.add('off');
}
INAPP.preview=preview;

// 1단계: 안내 띠(세션당 한 번, 10초 뒤 자동으로 닫힘)
function notice(){
  let seen=false;try{seen=!!root.sessionStorage.getItem('dny_inapp_seen');root.sessionStorage.setItem('dny_inapp_seen','1')}catch(e){}
  if(seen)return;addStyle();
  const bar=el('div','iab-bar');bar.id='iab-bar';bar.setAttribute('role','status');
  const msg=INAPP.storage?`${INAPP.appName} 안에서 실행 중이에요. 여기서 쌓은 기록은 이 안에만 남아요.`:`${INAPP.appName} 안에서는 저장이 꺼져 있어 기록이 남지 않아요.`;
  const go=el('button','go','브라우저로');go.type='button';go.onclick=()=>{bar.remove();escape('menu')};
  const x=el('button','x','✕');x.type='button';x.setAttribute('aria-label','안내 닫기');x.onclick=()=>bar.remove();
  bar.append(el('p','',msg),go,x);doc.body.appendChild(bar);setTimeout(()=>bar.remove(),10000);
}
// ⋯ 메뉴에 '브라우저로 열기' 추가(메뉴는 모르는 data-m을 무시하고 닫기만 함)
function menuItem(){
  const mm=doc.getElementById('moreMenu');if(!mm||mm.querySelector('[data-m="inapp"]'))return;
  const b=el('button','','🌐 브라우저로 열기');b.type='button';b.dataset.m='inapp';b.addEventListener('click',()=>escape('menu'));mm.insertBefore(b,mm.firstChild);
}
// 부팅 감시: 로딩 화면이 닫히기 전에 오류가 났고, 페이지를 연 지 9초(오류 뒤 최소 2.5초)가 지나도 로딩 화면이 그대로면 정지 미리보기.
// 게임 자체의 12초 안전장치보다 먼저 판단한다. 이미지·글꼴, 다른 사이트 스크립트(Firebase SDK 등) 불러오기 실패는 게임이 견디므로 세지 않는다.
function bootDone(){const b=doc.getElementById('boot');return!b||b.classList.contains('off')}
function fatal(e){const t=e&&e.target;if(!t||t===root)return true;
  if(t.tagName!=='SCRIPT')return false;try{return new URL(t.src,root.location.href).origin===root.location.origin}catch(x){return false}}
function watch(){
  root.addEventListener('error',e=>{if(!fatal(e))return;INAPP.errors++;if(bootDone())return;
    const now=root.performance&&root.performance.now?root.performance.now():0;
    setTimeout(()=>{if(!bootDone())preview('boot-error')},Math.max(2500,9000-now))},true);
}
watch();
function start(){
  if(!INAPP.canvas)return preview('no-canvas');
  menuItem();notice();
}
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',start,{once:true});else start();
})(typeof window!=='undefined'?window:globalThis);

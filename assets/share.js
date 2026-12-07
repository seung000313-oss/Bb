/* 시그니처 나인 — 카카오톡 초대
   KAKAO_JS_KEY가 있으면 카카오 JavaScript SDK를 버튼을 누를 때만 불러와 피드 메시지로 보낸다.
   키가 비어 있거나 SDK를 못 불러오면 휴대폰 기본 공유 창 → 주소 복사 순으로 대체한다.
   JavaScript 키는 도메인 제한으로 보호되는 공개 클라이언트 키다. 서버용 REST·Admin 키는 넣지 않는다. */
(function(root){
'use strict';
// 카카오디벨로퍼스 [앱] > [플랫폼 키] > [JavaScript 키]. 비워 두면 기본 공유로 동작한다.
const KAKAO_JS_KEY='';
const SDK_URL='https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js';
const SDK_SRI='sha384-v6JKY3z4FUkWq21oZDHZe74YvuPk/WUrVLrDHTBojHXClOSa3iXy7sCXPY1jkFbj';
const HOME='https://seung000313-oss.github.io/Bb/';
const IMAGE=HOME+'icons/og-image.jpg';
const TEXT={title:'시그니처 나인',desc:'링크만 누르면 플레이볼! 설치 없이 바로 하는 3D 야구',button:'게임 하러 가기'};

// ---------- 순수 함수(테스트 대상) ----------
function validKey(k){return typeof k==='string'&&/^[0-9a-f]{32}$/i.test(k)}
function inviteUrl(from){const u=new URL(HOME);u.searchParams.set('from',String(from||'kakao').replace(/[^a-z0-9_-]/gi,'').slice(0,16)||'kakao');return u.toString()}
function feed(url){
  const link={mobileWebUrl:url,webUrl:url};
  return{objectType:'feed',content:{title:TEXT.title,description:TEXT.desc,imageUrl:IMAGE,imageWidth:1200,imageHeight:630,link},
    buttons:[{title:TEXT.button,link}]};
}
const API={validKey,inviteUrl,feed,HOME,IMAGE,SDK_URL,SDK_SRI};
if(typeof module!=='undefined'&&module.exports){module.exports=API;return}

// ---------- 브라우저 동작 ----------
const doc=root.document,nav=root.navigator||{};
let sdk=null;
function loadSdk(){
  if(root.Kakao&&root.Kakao.Share)return Promise.resolve(root.Kakao);
  if(sdk)return sdk;
  sdk=new Promise((ok,no)=>{
    const s=doc.createElement('script');s.src=SDK_URL;s.integrity=SDK_SRI;s.crossOrigin='anonymous';s.async=true;
    const t=setTimeout(()=>no(new Error('timeout')),8000);
    s.onload=()=>{clearTimeout(t);root.Kakao&&root.Kakao.Share?ok(root.Kakao):no(new Error('no-sdk'))};
    s.onerror=()=>{clearTimeout(t);no(new Error('load'))};
    doc.head.appendChild(s);
  }).catch(e=>{sdk=null;throw e});
  return sdk;
}
function toast(msg){
  let t=doc.getElementById('shareToast');
  if(!t){t=doc.createElement('div');t.id='shareToast';t.setAttribute('role','status');
    t.style.cssText='position:fixed;left:50%;bottom:max(24px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:10001;padding:10px 16px;border-radius:10px;background:#1a2531;border:1px solid #34465a;color:#e8eef5;font:14px/1.4 sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.45);max-width:90vw;text-align:center';
    doc.body.appendChild(t)}
  t.textContent=msg;t.style.display='block';clearTimeout(t._h);t._h=setTimeout(()=>{t.style.display='none'},2600);
}
async function copy(url){
  try{if(nav.clipboard&&nav.clipboard.writeText){await nav.clipboard.writeText(url);return true}}catch(e){}
  const i=doc.createElement('textarea');i.value=url;i.setAttribute('readonly','');i.style.cssText='position:fixed;opacity:0;top:0;left:0';
  doc.body.appendChild(i);i.select();let ok=false;try{ok=doc.execCommand('copy')}catch(e){}i.remove();return ok;
}
async function fallback(url){
  if(nav.share){
    try{await nav.share({title:TEXT.title,text:TEXT.desc,url});return 'native'}
    catch(e){if(e&&e.name==='AbortError')return 'cancel'}
  }
  if(await copy(url)){toast('게임 주소를 복사했어요. 카톡 대화방에 붙여 넣으세요.');return 'copy'}
  toast(url);return 'shown';
}
async function invite(){
  const url=inviteUrl('kakao');
  if(validKey(KAKAO_JS_KEY)){
    try{
      const K=await loadSdk();
      if(!K.isInitialized())K.init(KAKAO_JS_KEY);
      K.Share.sendDefault(feed(url));
      return 'kakao';
    }catch(e){/* 도메인 미등록·네트워크 오류 등은 기본 공유로 넘긴다 */}
  }
  return fallback(url);
}
root.SHARE=Object.assign({},API,{invite,enabled:validKey(KAKAO_JS_KEY)});
})(typeof window!=='undefined'?window:globalThis);

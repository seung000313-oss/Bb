// Same Firebase project and auth persistence as Nine. Public *web client* configuration only.
// Authentication SDK is loaded on user request (or after device sync opt-in).
export const FB_CONFIG={apiKey:"AIzaSyBmJm4KHX_V0W4xv3PfiImdJzYDezZALL4",authDomain:"sig-nine.firebaseapp.com",projectId:"sig-nine",storageBucket:"sig-nine.firebasestorage.app",
  messagingSenderId:"658908128710",appId:"1:658908128710:web:a21527de4725365f877ec7",measurementId:"G-BEG2RQKHGH"};
const version='10.12.2';
let init;
const load=src=>new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=()=>{s.remove();reject(Error('로그인 모듈을 불러오지 못했습니다.'));};document.head.append(s);});
export function getSportsAuth(){
  if(!init)init=(async()=>{
    const base='https://www.gstatic.com/firebasejs/'+version+'/';
    if(!globalThis.firebase?.initializeApp)await load(base+'firebase-app-compat.js');
    if(!globalThis.firebase?.auth)await load(base+'firebase-auth-compat.js');
    const fb=globalThis.firebase;
    if(!fb.apps.length)fb.initializeApp(FB_CONFIG);
    if(fb.app().options.projectId!==FB_CONFIG.projectId)throw Error('계정 프로젝트가 다릅니다.');
    const auth=fb.auth();
    await new Promise((resolve,reject)=>{let unsubscribe;unsubscribe=auth.onAuthStateChanged(()=>{unsubscribe?.();resolve();},reject);});
    return {auth,provider:()=>new fb.auth.GoogleAuthProvider()};
  })().catch(e=>{init=null;throw e;});
  return init;
}

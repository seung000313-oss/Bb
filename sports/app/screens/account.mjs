import { getSportsAuth, FB_CONFIG } from '../account-auth.mjs';
import { createSportsSync, firestoreSports, SYNC_OPT, CACHE_PREFIX } from '../account-sync.mjs';
import { button,h,mount } from '../ui.mjs';
import { foot } from './common.mjs';
import { load, download } from '../store.mjs';
import { setSound } from '../audio.mjs';
const ERRORS={'permission-denied':'서버의 보안 규칙에 스포츠 기록 경로가 아직 허용되지 않았습니다. 이 기기의 기존 기록은 보존됩니다.','network':'연결을 확인하고 다시 시도해 주세요.','conflict':'다른 기기에서 기록이 먼저 저장되었습니다.','invalid-record':'서버 기록을 안전하게 읽지 못했습니다. 기존 기록은 보존됩니다.','local-storage-full':'이 기기 저장 공간이 부족합니다. 파일로 기록을 백업해 주세요.','account-changed':'로그인 계정이 바뀌었습니다.','too-large':'기록이 동기화 한도를 넘었습니다. 파일로 백업해 주세요.'};
export function attachAccount(app,{freeze}){
  let bridge=null,engine=null,back=null,activeUid=null,loading=false,message='';
  const show=()=>{if(document.body.dataset.phase==='account')render();};
  async function setup(){if(engine)return;bridge=await getSportsAuth();
    engine=createSportsSync({auth:bridge.auth,remote:firestoreSports({projectId:FB_CONFIG.projectId,auth:bridge.auth,packs:app.packs}),packs:app.packs,getGuest:()=>load(app.packs).save,
      onStatus:show,onApply(save,uid){
        if(!save){activeUid=null;freeze();message='다른 창에서 로그아웃했거나 계정이 바뀌었습니다. 다시 열어 주세요.';show();return;}
        activeUid=uid;app.save=save;document.body.dataset.theme=save.settings.theme??'classic';setSound(save.settings.sound);
      }});
  }
  async function run(action){if(loading)return;loading=true;message='';show();try{await action();}catch(e){message=ERRORS[e.code]||'로그인을 완료하지 못했습니다. 외부 브라우저에서 다시 시도해 주세요.';}finally{loading=false;show();}}
  const render=()=>{
    const s=engine?.status(),user=bridge?.auth.currentUser,c=engine?.conflict;
    mount('account',h('header',{class:'plain'},h('h1',null,'시그니처 계정'),h('p',null,'나인과 같은 Google 계정')),
      h('section',null,h('h2',null,user?'로그인됨':'계정 연결'),
        h('p',{class:'say'},user?'이 기기의 계정 기록과 클라우드 기록은 로그인한 계정에서만 사용됩니다.':'로그인하지 않아도 게임을 할 수 있습니다. 연결하면 선수키우기 및 감독 기록을 다른 기기에서 이어서 할 수 있습니다.'),
        h('p',{class:'say'},'로그인과 기록 동기화는 Firebase 서비스를 사용합니다. 기존 게스트 기록과 나인의 카드 및 재화는 변경하지 않습니다.'),
        loading?h('p',{class:'say'},'연결 중…'):!user?button('account-login','Google 계정 연결',()=>run(async()=>{await setup();if(!bridge.auth.currentUser)await bridge.auth.signInWithPopup(bridge.provider());await engine.connect();}),{main:true}):h('div',{class:'rows'},
          !s?.enabled&&!s?.conflict&&button('account-connect','계정 기록 불러오기',()=>run(()=>engine.connect()),{main:true}),
          s?.enabled&&button('account-sync','지금 동기화',()=>run(async()=>{if(s.error&&!s.conflict)await engine.connect({auto:true});if(!engine.status().conflict)await engine.flush({manual:true});})),
          button('account-logout','로그아웃',()=>run(async()=>{if(s?.dirty){message='미동기화 기록은 이 기기의 계정 백업에 남습니다.';}engine.stop();await bridge.auth.signOut();activeUid=null;app.save=load(app.packs).save;document.body.dataset.theme=app.save.settings.theme;setSound(app.save.settings.sound);}),{class:'text'}),
          activeUid&&button('account-export','현재 계정 기록 파일 백업',()=>download(app.save)))),
      c&&h('section',null,h('h2',null,c.cloud?'기록 선택':'이 기기 기록 연결'),
        h('p',{class:'say'},c.cloud?'두 기록이 다릅니다. 서로 덮어쓰지 않도록 직접 선택해 주세요. 이 기기 원본은 별도 보관됩니다.':'서버에 기록이 없습니다. 이 기기의 기록을 현재 계정에 복사할 수 있습니다.'),
        button('account-local',c.cloud?'이 기기 기록을 계정에 저장':'이 기기 기록 연결',()=>run(()=>engine.choose('local')),{main:true}),c.cloud&&button('account-cloud','클라우드 기록 사용',()=>run(()=>engine.choose('cloud'))),
        button('account-cancel','선택 보류',()=>{back?.();},{class:'text'})),
      h('section',null,h('h2',null,'동기화 상태'),h('p',{class:'say'},message||ERRORS[s?.error]||(s?.conflict?'기록 선택 필요':s?.enabled?s.dirty?'이 기기에 저장됨. 동기화 대기 중':'연결됨':activeUid?'오프라인 계정 기록':'기기 저장')),
        s?.enabled&&h('p',{class:'say'},'변경된 기록만 일정 간격으로 저장합니다. 충돌이 발생하면 자동 저장을 멈춥니다.')),
      foot(button('account-back','돌아가기',()=>back?.(),{main:true})));
  };
  return {
    open(goBack){back=goBack;render();run(async()=>{await setup();if(bridge.auth.currentUser&&!engine.uid)await engine.connect();});},
    async restore(){try{if(localStorage.getItem(SYNC_OPT)!=='1')return;await setup();if(bridge.auth.currentUser)await engine.connect({auto:true});else localStorage.removeItem(SYNC_OPT);}catch{/* guest retained */}},
    get active(){return !!activeUid;},get storageKey(){return activeUid?CACHE_PREFIX+activeUid:null;},get blocked(){return !!engine?.status().conflict&&!!activeUid;},
    persist(save){return engine?.saveLocal(save)??false;},
    get label(){const s=engine?.status();return activeUid?(s?.conflict?'기록 충돌':s?.error?'계정 오프라인':s?.dirty?'계정 저장 대기':'계정 연결됨'):'계정 연결';},
  };
}

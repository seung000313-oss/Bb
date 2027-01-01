// Classic script, loaded only inside the authorized same-origin hologram frame.
// Selected Major-mode stats, players, baseball logic and manual inputs remain native.
(()=>{
  'use strict';
  try{
    const ref=new URL(document.referrer),p=window.parent;
    if(p===window||p.location.origin!==location.origin||ref.origin!==location.origin||
      new URLSearchParams(location.search).get('hologram')!=='1'||
      !/\/(?:portfolio\/)?hologram\/(?:index\.html)?$/.test(ref.pathname)||
      !/\/Bb\/(?:index\.html)?$/.test(location.pathname))return;
  }catch{return}
  let ownPause=null;
  const valid=()=>typeof G!=='undefined'&&!!G&&!G.over&&!MINOR&&MODE==='game'&&!G.draft&&!G.manager&&!G.careerEvent&&!G.careerCycle&&!NET.on;
  const playable=()=>valid()&&!G.halt&&!anyOpen()&&!cutOn()&&N9_PAUSE==null;
  function state(){
    if(!valid())return {phase:'setup',role:null,renderer:!!window.N9Engine3D?.enabled()};
    const pitch=humanPitch(),bat=humanBat(),phase=anyOpen()||G.halt||cutOn()||N9_PAUSE!=null?'busy':st.mode==='ready'?(pitch?'pitch':bat?'bat-ready':'busy'):st.mode==='flight'&&bat&&!st.swung?'swing':'busy';
    const who=pitch?fieldTeam().pitcher:curBatter();
    return {phase,role:pitch?'pitch':bat?'bat':null,name:String(who?.name||''),hand:String(pitch?who?.hand||'R':who?.curHand||who?.hand||'R'),selected:String(st.selP||''),renderer:!!window.N9Engine3D?.enabled()};
  }
  function aim(x,y){
    if(!playable()||st.mode!=='ready'||!humanPitch()||!Number.isFinite(x)||!Number.isFinite(y))return false;
    const j=document.getElementById('joy'),r=j?.getBoundingClientRect();if(!r||!r.width||!r.height)return false;
    x=Math.max(-1,Math.min(1,x));y=Math.max(-1,Math.min(1,y));
    const len=Math.hypot(x,y);if(len>1){x/=len;y/=len;}
    const radius=r.width/2-14;if(radius<=0)return false;
    joyAt({clientX:r.left+r.width/2+x*radius,clientY:r.top+r.height/2-y*radius});return true;
  }
  function cycle(dir){
    if(!playable()||st.mode!=='ready'||!humanPitch()||![-1,1].includes(dir))return false;
    const buttons=[...document.querySelectorAll('#pbtns button')];if(!buttons.length)return false;
    const i=buttons.findIndex(b=>b.dataset.n===st.selP);buttons[(Math.max(0,i)+dir+buttons.length)%buttons.length].click();return true;
  }
  function select(name){
    if(!playable()||st.mode!=='ready'||!humanPitch()||typeof name!=='string'||name.length>30)return false;
    const b=[...document.querySelectorAll('#pbtns button')].find(b=>b.dataset.n===name);if(!b)return false;b.click();return true;
  }
  function act(kind,lagMs=0){
    if(!playable())return false;
    if(kind==='pitch'&&st.mode==='ready'&&humanPitch()){doPitch();return true}
    if(kind==='ready'&&st.mode==='ready'&&humanBat()&&!humanPitch()){doPitch();return true}
    if(kind==='swing'&&st.mode==='flight'&&humanBat()&&!st.swung&&st.pitch){
      // Bounded local input timing compensation only; never changes contact, stats, RNG or results.
      const lag=Number.isFinite(lagMs)?Math.max(0,Math.min(180,lagMs))/1000:0;
      doSwing(false,NOW-(st.fs+st.pitch.D)-lag);return true;
    }
    return false;
  }
  function pause(on){
    if(on===true){if(ownPause!=null)return N9_PAUSE===ownPause;if(!valid()||G.halt||anyOpen()||N9_PAUSE!=null)return false;ownPause=NOW;N9_PAUSE=ownPause;return true}
    if(ownPause!=null&&N9_PAUSE===ownPause)N9_PAUSE=null;ownPause=null;return true;
  }
  Object.defineProperty(window,'N9Hologram',{value:Object.freeze({version:1,active:valid,state,aim,cycle,select,act,pause}),configurable:false,writable:false});
})();

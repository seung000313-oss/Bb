// Classic script, loaded only inside the authorized same-origin hologram frame.
// Selected Major-mode stats, players, baseball logic and manual inputs remain native.
// Only bounded body-relative points, not raw camera frames or calibration, enter this bridge.
(()=>{
  'use strict';
  try{
    const ref=new URL(document.referrer),p=window.parent;
    if(p===window||p.location.origin!==location.origin||ref.origin!==location.origin||
      new URLSearchParams(location.search).get('hologram')!=='1'||
      !/\/(?:portfolio\/)?hologram\/(?:index\.html)?$/.test(ref.pathname)||
      !/\/Bb\/(?:index\.html)?$/.test(location.pathname))return;
  }catch{return}
  let ownPause=null,live=null,poseAngle=null,posePel=null,batDir=null;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),mix=(a,b,w)=>a.map((x,i)=>x+(b[i]-x)*w),add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,n)=>a.map(x=>x*n),mid=(a,b)=>mul(add(a,b),.5),length=a=>Math.hypot(...a),unit=(v,f)=>length(v)>.0001?mul(v,1/length(v)):f;
  const poseKeys=['no','ls','rs','le','re','lw','rw','lh','rh','lk','rk','la','ra','lf','rf'];
  const xyz=a=>Array.isArray(a)&&a.length===3&&a.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1.2);
  const clock=()=>performance.now();
  function clearPose(){live=null;poseAngle=null;posePel=null;batDir=null;return true;}
  function pose(packet){
    if(!valid()||G.halt||anyOpen()||cutOn()||N9_PAUSE!=null||
      !packet||packet.role!==(humanPitch()?'pitch':humanBat()?'bat':null)||
      !packet.points||!Number.isFinite(packet.yaw)||Math.abs(packet.yaw)>Math.PI||!xyz(packet.points.ls)||!xyz(packet.points.rs))return false;
    const who=packet.role==='pitch'?fieldTeam().pitcher:curBatter();
    if(!who)return false;
    // Only finite, body-relative points are accepted. Never persist or send them.
    const now=clock(),prior=live&&live.who===who&&live.role===packet.role&&now-live.at<350?live:null;
    if(!prior){poseAngle=null;posePel=null;batDir=null}
    const points={};for(const key of poseKeys){
      const pt=packet.points[key],prev=prior?.points[key];
      if(xyz(pt))points[key]={p:pt.slice(),at:now};
      else if(prev&&now-prev.at<220)points[key]=prev;
    }
    live={role:packet.role,who,at:now,points,legs:packet.legs===true,yaw:packet.yaw};return true;
  }
  function livePose(role,who,J,hand){
    if(!valid()||!live||live.role!==role||live.who!==who||G.halt||anyOpen()||cutOn()||N9_PAUSE!=null||
      !(role==='pitch'?humanPitch():humanBat()))return null;
    // Once a ball is in play, the original game owns fielding and running.
    // Permit a short follow-through but never replace a fielder's run/throw.
    if(!['ready','windup','flight','post'].includes(st.mode)&&
      !(st.mode==='inplay'&&Number.isFinite(st.hitT0)&&NOW-st.hitT0<.24))return null;
    if(st.mode==='post'&&st.fs>0&&NOW-st.fs>1.6)return null;
    // A late frame or a blocked landmark falls back smoothly to the existing
    // player animation instead of inventing a new limb.
    const now=clock(),age=now-live.at;if(age>500){clearPose();return null}
    const allWeight=clamp((500-age)/260,0,1),keys=live.points,get=k=>keys[k]?.p;
    const pel=J.pel||mid(J.hipL,J.hipR);
    posePel??=[pel[0],0,pel[2]];
    // Bat stance starts in the native batter box. Relative shoulder rotation,
    // body lean and the following swing come from the camera coordinates.
    if(role==='bat'&&poseAngle===null){const axis=sub(J.shL,J.shR);poseAngle=Math.atan2(axis[2],axis[0])-live.yaw}
    const theta=role==='bat'?poseAngle||0:0,c=Math.cos(theta),s=Math.sin(theta);
    const map=p=>[posePel[0]+c*p[0]-s*p[2],p[1],posePel[2]+s*p[0]+c*p[2]];
    const output={};for(const key of Object.keys(J))output[key]=J[key].slice();
    const weight=key=>keys[key]?clamp((340-(now-keys[key].at))/160,0,1)*allWeight:0;
    const put=(name,key)=>{const w=weight(key);if(w&&get(key)&&J[name])output[name]=mix(J[name],map(get(key)),w)};
    const arms=['L','R'];
    for(const h of arms){const k=h.toLowerCase();
      put('sh'+h,k+'s');put('hip'+h,k+'h');
      const e=get(k+'e'),w=get(k+'w'),sh=get(k+'s');
      // Reuse the native fixed anthropometric lengths; solve toward the actual
      // observed elbow and wrist directions, not the unscaled raw positions.
      if(e&&w&&sh){
        const a=output['sh'+h],b=add(a,mul(unit(sub(map(e),map(sh)),unit(sub(J['el'+h],J['sh'+h]),[0,-1,0])),length(sub(J['el'+h],J['sh'+h])))),
          d=add(b,mul(unit(sub(map(w),map(e)),unit(sub(J['ha'+h],J['el'+h]),[0,-1,0])),length(sub(J['ha'+h],J['el'+h]))));
        const kW=Math.min(weight(k+'e'),weight(k+'w'),weight(k+'s'));
        output['el'+h]=mix(J['el'+h],b,kW);output['ha'+h]=mix(J['ha'+h],d,kW);
      }
      if(live.legs&&get(k+'k')&&get(k+'a')&&weight(k+'a')>0){
        put('kn'+h,k+'k');put('an'+h,k+'a');
        if(get(k+'f')&&weight(k+'f')>0){
          const d=unit(sub(map(get(k+'f')),map(get(k+'a'))),[0,-.2,1]);output['toe'+h]=add(output['an'+h],mul(d,length(sub(J['toe'+h],J['an'+h]))));output['toe'+h][1]=Math.max(.025,output['toe'+h][1]);
        }else output['toe'+h]=add(output['an'+h],sub(J['toe'+h],J['an'+h]));
      }else{
        // Unseen lower limbs retain the native foot targets, rather than jump
        // to zero or extrapolate from a single visible shoulder.
        output['hip'+h]=mix(output['hip'+h],J['hip'+h],.55);
      }
    }
    output.pel=mid(output.hipL,output.hipR);
    const chest=mid(output.shL,output.shR),up=unit(sub(chest,output.pel),[0,1,0]);
    output.neck=add(chest,mul(up,.04));
    const head=get('no')?map(get('no')):null;output.head=head?mix(J.head,add(output.neck,mul(unit(sub(head,output.neck),up),.126)),weight('no')):add(output.neck,mul(up,.126));
    if(role==='bat'&&J.batK&&J.batT){
      const l=output.haL,r=output.haR,grip=mid(l,r),q=unit(sub(hand==='L'?l:r,hand==='L'?r:l),null);
      const rest=unit(sub(J.batT,J.batK),[0,1,0]);
      if(q&&length(sub(l,r))>.025)batDir=unit(batDir?mix(batDir,q,.64):q,rest);else batDir??=rest;
      const d=unit(mix(rest,batDir,allWeight),rest);
      output.haL=add(grip,mul(d,hand==='L'?.024:-.024));output.haR=add(grip,mul(d,hand==='L'?-.024:.024));
      output.batK=sub(grip,mul(d,.095));output.batT=add(output.batK,mul(d,length(sub(J.batT,J.batK))));
    }
    return {...output};
  }

  const valid=()=>typeof G!=='undefined'&&!!G&&!G.over&&!MINOR&&MODE==='game'&&!G.draft&&!G.manager&&!G.careerEvent&&!G.careerCycle&&!NET.on;
  const playable=()=>valid()&&!G.halt&&!anyOpen()&&!cutOn()&&N9_PAUSE==null;
  function state(){
    if(!valid())return {phase:'setup',role:null,renderer:!!window.N9Engine3D?.enabled()};
    const pitch=humanPitch(),bat=humanBat(),phase=anyOpen()||G.halt||cutOn()||N9_PAUSE!=null?'busy':st.mode==='ready'?(pitch?'pitch':bat?'bat-ready':'busy'):st.mode==='flight'&&bat&&!st.swung?'swing':'busy';
    const who=pitch?fieldTeam().pitcher:curBatter();
    return {phase,motion:st.mode,role:pitch?'pitch':bat?'bat':null,name:String(who?.name||''),hand:String(pitch?who?.hand||'R':who?.curHand||who?.hand||'R'),selected:String(st.selP||''),renderer:!!window.N9Engine3D?.enabled()};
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
    if(kind==='pitch'&&st.mode==='ready'&&humanPitch()){
      // In tracked play the camera has already supplied windup/acceleration.
      // Use the native outcome, selected repertoire and pitch stats, but
      // don't replay a second preset windup after the user's actual release.
      const tracked=lagMs&&typeof lagMs==='object'&&live&&live.who===fieldTeam().pitcher&&clock()-live.at<180;
      let release=null;
      if(tracked&&typeof pitcherPose==='function'&&typeof pitcherMap==='function'){
        const pit=fieldTeam().pitcher,base=pitcherPose(pit),j=livePose('pitch',pit,base.J,base.hand),wrist=j?.['ha'+base.hand];
        if(wrist&&live.points[base.hand.toLowerCase()+'w']&&live.points[base.hand.toLowerCase()+'e']){
          const h=typeof n9Body==='function'?n9Body(pit)?.h||1:1,origin=FP.P;
          release=pitcherMap(origin)(wrist).map((x,i)=>origin[i]+(x-origin[i])*h);
          if(!release.every(Number.isFinite)||Math.abs(release[0]-origin[0])>2.2||release[1]<.12||release[1]>2.4||Math.abs(release[2]-origin[2])>2.4)release=null;
        }
      }
      doPitch();
      if(release&&st.mode==='windup'&&st.pitch){
        const p=st.pitch,old=p.rel;
        p.rel=release;
        if(old&&old[2]>0&&Number.isFinite(p.D))p.D*=release[2]/old[2];
        st.until=NOW; // original native tick enters flight and handles sound/recording.
      }
      return true
    }
    if(kind==='ready'&&st.mode==='ready'&&humanBat()&&!humanPitch()){doPitch();return true}
    if(kind==='swing'&&st.mode==='flight'&&humanBat()&&!st.swung&&st.pitch){
      // Bounded local input timing compensation only; never changes contact, stats, RNG or results.
      const lag=Number.isFinite(lagMs)?Math.max(0,Math.min(180,lagMs))/1000:0;
      doSwing(false,NOW-(st.fs+st.pitch.D)-lag);return true;
    }
    return false;
  }
  function pause(on){
    if(on===true)clearPose();
    if(on===true){if(ownPause!=null)return N9_PAUSE===ownPause;if(!valid()||G.halt||anyOpen()||N9_PAUSE!=null)return false;ownPause=NOW;N9_PAUSE=ownPause;return true}
    if(ownPause!=null&&N9_PAUSE===ownPause)N9_PAUSE=null;ownPause=null;return true;
  }
  Object.defineProperty(window,'N9Hologram',{value:Object.freeze({version:1,active:valid,state,aim,cycle,select,act,pause,pose,livePose,clearPose}),configurable:false,writable:false});
})();

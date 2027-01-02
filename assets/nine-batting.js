/* Swing intent is locked per pitch; no changes to saves, stats or network protocol. */
const NineBat = (() =>{
  const names=['컨택','노말','파워'], defenseNames=['전진','정상','후진'], regions=['높게','가운데','낮게'];
  const neutral=Object.freeze({style:1,read:0,window:1,reach:0,cut:0});
  const validStyle=s=>[0,1,2].includes(s)?s:1;
  const nclamp=(v,l,h)=>Math.max(l,Math.min(h,v));
  const center=()=>({u:.5,v:.5});
  let game=null,style=1,guess='',aim=center(),pending=null,stop=0,freeze=0,feedback='',last='';
  let bar,swings,guessBtn,pitcher,batter,arsenal=[''],lockedGuess='',aimPointer=null,resonanceEnd=0,resonanceTimer=0,infoLayoutKey='';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function radius(st,ct){
    st=validStyle(st);ct=nclamp(Number.isFinite(ct)?ct:60,0,100);
    // Calibrate the previous review's displayed contact-mode radius (effective 80)
    // to effective 100; preserve relative swing-mode ratios and smaller low ratings.
    const reference=(.115+.00165*80)/(.115+.00165*100);
    return (.115+.00165*ct)*reference*[1.23,1,.76][st];
  }
  function aimPoint(a,z){
    return {x:-z.w+2*z.w*nclamp(a?.u??.5,0,1),y:z.lo+(z.hi-z.lo)*nclamp(a?.v??.5,0,1)};
  }
  function plan(st,choice,p){
    st=validStyle(st);
    // Keep legacy isolated calculation consumers compatible; live controls use the object form.
    if(typeof choice==='string'){
      if(st===1&&!choice)return neutral;
      const z=p.sz||n9CurrentZone(),band=regions[Math.min(2,Math.max(0,Math.floor(3*(z.hi-p.ty)/(z.hi-z.lo))))];
      const read=!choice?0:(regions.includes(choice)?p.zone&&choice===band:p.name===choice)?1:-1;
      return {style:st,read,window:[1.16,1,.86][st]*(read>0?1.12:read<0?.92:1),
        reach:[.085,0,-.105][st],cut:[.065,0,-.07][st]};
    }
    const z=p.sz||n9CurrentZone(),pt=aimPoint(choice?.aim,z),r=radius(st,choice?.contact);
    const distance=Math.hypot(p.tx-pt.x,p.ty-pt.y),zoneRead=distance<=r?1:-1;
    // A missed course is a reduced contact window, not an automatic miss.
    const coverage=Number.isFinite(distance)?(zoneRead>0?1.07:1-.14*nclamp((distance-r)/Math.max(r,.08),0,1)):1;
    const pitchRead=choice?.pitch?(choice.pitch===p.name?1:-1):0;
    return {style:st,read:pitchRead,zoneRead,pitchRead,aimX:pt.x,aimY:pt.y,radius:r,
      window:[1.16,1,.86][st]*coverage*(pitchRead>0?1.12:pitchRead<0?.92:1),
      reach:[.085,0,-.105][st]+(zoneRead>0?.025:-.025),cut:[.065,0,-.07][st]+(zoneRead>0?.02:-.025)};
  }
  function adjust(K,a,q,pw,ct){
    if(!a)return;
    if(a.style===0){K.evB-=5;K.evQ-=3;K.evSd*=.86;K.evP*=.95;K.laSd*=.9;K.laB-=2;}
    else if(a.style===2){K.evB+=q*(6+5*pw)-(1-q)*(8-3*ct);K.laB+=2;K.laSd*=1.05;}
    K.evB+=a.read>0?4*q:a.read<0?-3:0;
    if(a.zoneRead)K.evB+=a.zoneRead>0?1.8*q:-1.8;
  }
  function ready(){return G&&!G.halt&&!G.over&&!G.careerBaseRunning&&!NET.on&&MODE!=='pvp'&&humanBat()&&!TUT.on}
  function defenseRole(){return !!G&&humanPitch()}
  function defenseEditable(){return defenseRole()&&!G.halt&&!G.over&&!G.careerBaseRunning&&st.mode==='ready'&&!anyOpen()&&!cutOn()}
  function editable(){return ready()&&st.mode==='ready'&&!anyOpen()&&!cutOn()}
  function checkActive(){return typeof n9CheckSwingEnabled!=='undefined'&&n9CheckSwingEnabled===true}
  function resetGame(){
    if(game===G)return;
    game=G;style=1;guess=lockedGuess='';aim=center();aimPointer=null;pitcher=batter=null;last='';resonanceEnd=0;
    clearTimeout(resonanceTimer);
  }
  function updateOpponents(){
    const current=fieldTeam().pitcher,b=curBatter();
    if(batter!==b){batter=b;aim=center();last='';}
    if(pitcher!==current){
      pitcher=current;const pitches=n9PitchRows(current).filter(x=>!x.off).map(x=>x.n);
      arsenal=['',...new Set(pitches)];
      if(!arsenal.includes(guess))guess='';
      last='';
    }
  }
  function lock(p){
    resetPress();st.checkSwing=null;feedback='';hitReadout=null;resetGame();
    if(ready()){
      updateOpponents();
      p.intent=plan(style,{pitch:guess,aim:{...aim},contact:effC(curBatter())},p);
      lockedGuess=guess;
      if(bar)paint(true);
    }
  }
  function paint(locked){
    const defense=defenseRole(),selected=defense?dsVal()+1:style,value=locked?lockedGuess:guess;
    const allow=!locked&&(defense?defenseEditable():editable()),key=[defense,selected,value,allow,locked].join('|');
    if(last===key)return;
    last=key;
    bar.dataset.side=defense?'defense':'bat';bar.dataset.selected=String(selected);bar.setAttribute('aria-label',defense?'수비 위치':'스윙 유형');
    swings.forEach((btn,i)=>{const label=(defense?defenseNames:names)[i];if(btn.textContent!==label)btn.textContent=label;btn.setAttribute('aria-checked',String(i===selected));btn.disabled=!allow;});
    guessBtn.textContent=value||'없음';guessBtn.setAttribute('aria-label','구종 노림수: '+(value||'없음')+'. 터치하여 다음 구종 선택');
    guessBtn.classList.toggle('chosen',!!value);guessBtn.disabled=locked||!allow||defense;
  }
  function sync(){
    if(!bar)return;
    // The same control row always occupies its place, including batted-ball play and cutscenes.
    const matchVisible=!!G&&!G.over;
    if(bar.hidden===matchVisible)bar.hidden=!matchVisible;
    const vis=!!(ready()&&!cutOn()&&['ready','windup','flight'].includes(st.mode));
    const resonance=game===G&&performance.now()<resonanceEnd;
    const guessVisible=vis||resonance;
    if(guessBtn.hidden===guessVisible)guessBtn.hidden=!guessVisible;
    if(matchVisible){
      resetGame();if(ready())updateOpponents();
      paint(st.mode!=='ready');
    }
    if(guessVisible){
      const pinfo=document.getElementById('pinfo'),layoutKey=[W,H,pinfo?.offsetTop,pinfo?.offsetHeight,document.documentElement.dataset.theme].join('|');
      if(infoLayoutKey!==layoutKey){infoLayoutKey=layoutKey;const top=pinfo?Math.round(pinfo.offsetTop+pinfo.offsetHeight+5):85;guessBtn.style.top=top+'px';}
    }
  }
  // Native browser vibration only. Unsupported platforms (including iOS
  // Safari/PWA) silently keep the existing visual/audio feedback.
  const hapticPatterns=Object.freeze({attack:12,defense:[9,28,9],solid:11,weak:5,k:[36,45,36],hr:[48,32,48,32,82]});
  function hapticSupported(){return typeof navigator!=='undefined'&&typeof navigator.vibrate==='function'}
  function haptic(kind){
    if(typeof n9HapticEnabled!=='undefined'&&!n9HapticEnabled||!hapticSupported()||!G||G.halt||document.hidden)return false;
    if(navigator.userActivation&&!navigator.userActivation.hasBeenActive)return false;
    const pitching=kind==='defense'||kind==='k';
    if(pitching?!humanPitch():!humanBat())return false;
    const pattern=hapticPatterns[kind];if(pattern==null)return false;
    try{return navigator.vibrate(pattern)!==false}catch(_){return false}
  }
  function bind(){
    bar=document.getElementById('n9Approach');guessBtn=document.getElementById('n9PitchGuess');
    swings=bar.querySelectorAll('[data-swing]');
    const change=(el,apply)=>{if(editable())apply();el.blur();last='';sync();}
    swings.forEach((btn,i)=>btn.onclick=()=>{if(defenseRole()){if(defenseEditable())dsTap(i-1);btn.blur();last='';sync();}else change(btn,()=>{if(style!==i){style=i;haptic('attack')}})});
    guessBtn.onclick=()=>change(guessBtn,()=>{guess=arsenal[(arsenal.indexOf(guess)+1)%arsenal.length]||''});
  }
  // Project the actual strike plane both ways, respecting left/right camera and zone height.
  function fromScreen(x,y,z,project){
    let wx=0,wy=(z.lo+z.hi)/2;
    for(let i=0;i<7;i++){
      const p=project([wx,wy,0]),px=project([wx+.001,wy,0]),py=project([wx,wy+.001,0]);
      if(!p||!px||!py)return null;
      const a=(px.x-p.x)/.001,b=(py.x-p.x)/.001,c=(px.y-p.y)/.001,d=(py.y-p.y)/.001,det=a*d-b*c;
      if(Math.abs(det)<1e-8)return null;
      const dx=x-p.x,dy=y-p.y;
      wx+=(d*dx-b*dy)/det;wy+=(-c*dx+a*dy)/det;
      if(!Number.isFinite(wx)||!Number.isFinite(wy))return null;
      if(Math.abs(dx)+Math.abs(dy)<.1)break;
    }
    return {u:(wx+z.w)/(2*z.w),v:(wy-z.lo)/(z.hi-z.lo)};
  }
  function eventPoint(e){
    const box=cv.getBoundingClientRect();
    if(!box.width||!box.height)return null;
    return fromScreen((e.clientX-box.left)*W/box.width,(e.clientY-box.top)*H/box.height,n9CurrentZone(),pt);
  }
  function fieldDown(e){
    if(!editable())return false;
    const p=eventPoint(e);if(!p||p.u<-.02||p.u>1.02||p.v<-.02||p.v>1.02)return false;
    aim={u:nclamp(p.u,0,1),v:nclamp(p.v,0,1)};aimPointer=e.pointerId;
    try{cv.setPointerCapture(e.pointerId)}catch(_){}
    return true;
  }
  function fieldMove(e){
    if(aimPointer!==e.pointerId||!editable())return false;
    const p=eventPoint(e);if(!p)return false;
    aim={u:nclamp(p.u,0,1),v:nclamp(p.v,0,1)};return true;
  }
  function fieldEnd(e){if(aimPointer===e.pointerId)aimPointer=null}
  function drawCue(z){
    if(!ready()||cutOn()||!['ready','windup','flight'].includes(st.mode))return;
    if(st.mode==='ready'){resetGame();updateOpponents();}
    const intent=st.mode==='ready'?null:st.pitch?.intent;
    const p=intent&&Number.isFinite(intent.aimX)?{x:intent.aimX,y:intent.aimY}:aimPoint(aim,z);
    const r=intent?.radius||radius(style,effC(curBatter())),m=pt([p.x,p.y,0]);
    if(!m)return;
    ctx.save();ctx.beginPath();
    for(let i=0;i<=40;i++){const a=i/40*Math.PI*2,s=pt([p.x+r*Math.cos(a),p.y+r*Math.sin(a),0]);if(!s)continue;i?ctx.lineTo(s.x,s.y):ctx.moveTo(s.x,s.y)}
    ctx.closePath();ctx.fillStyle='rgba(91,218,240,.12)';ctx.fill();ctx.strokeStyle='rgba(173,247,255,.96)';ctx.lineWidth=2;ctx.stroke();
    ctx.beginPath();ctx.arc(m.x,m.y,3,0,Math.PI*2);ctx.fillStyle='#d4fcff';ctx.fill();ctx.restore();
  }
  const doubleWindow=220;
  function checkSwingProbability(interval,plateTime){
    return nclamp(.12+.56*nclamp(interval/doubleWindow,0,1)+.24*nclamp((plateTime+.10)/.25,0,1),.08,.92);
  }
  function resetPress(){pending=null;st.checkLoad=null}
  function validPending(v){return v.p===st.pitch&&game===G&&st.mode==='flight'&&ready()&&!anyOpen()&&!st.swung&&!st.checkSwing}
  function finishSwing(v){resetPress();doSwing(false,v.dt);st.swingAt=NOW-.0336;}
  function down(id,at,inputType){
    if(!checkActive()||!ready()||cutOn()||st.buntNext||st.mode!=='flight'||anyOpen())return n9SwingAction();
    if(st.swung||st.checkSwing)return;
    const entered=performance.now(),stamp=Number.isFinite(at)&&Math.abs(at-entered)<3000?at:entered;
    const gameStamp=typeof N9_POFF==='number'?stamp/1000-N9_POFF:NOW,timing=Math.abs(gameStamp-NOW)<.5?gameStamp:NOW;
    if(pending){
      const v=pending;if(!validPending(v)){resetPress();return;}
      const elapsed=stamp-v.at;
      // A second separately released tap/Space key, not a long hold, is check swing.
      if(v.released&&elapsed>=0&&elapsed<=doubleWindow){
        const pCall=checkSwingProbability(elapsed,timing-st.fs-st.pitch.D);
        const swing=R()<pCall;
        resetPress();st.swingAt=-9;st.checkSwing={t0:NOW,dur:.22,progress:.48,calledSwing:swing};
        if(swing){st.swung=true;st.whiff=true;}
        const el=$('#swb');el.textContent=swing?'스윙':'노스윙';el.className='on '+(swing?'l':'g');
        clearTimeout(swingBadge.t);swingBadge.t=setTimeout(()=>el.className='',850);
      }else if(elapsed>doubleWindow)finishSwing(v);
      return;
    }
    pending={id,at:stamp,entered,p:st.pitch,dt:timing-st.fs-st.pitch.D,released:false};
    st.swingAt=NOW;st.checkLoad=0;
  }
  function cancel(id){if(pending&&id===pending.id&&!pending.released){resetPress();st.swingAt=-9;}}
  function advance(at,id){
    if(!pending)return;
    const v=pending;if(!validPending(v)){resetPress();return}
    if(id!=null){if(id===v.id)v.released=true;return;}
    const held=Math.max(0,at-v.at);
    // Render stalls must not convert a single tap into a check swing; after
    // the double-tap window, adjudicate the original press as a regular swing.
    if(held<doubleWindow+40||at-v.entered<doubleWindow+40){st.checkLoad=Math.min(.479,held/doubleWindow*.48);return;}
    finishSwing(v);
  }
  function impact(kind){
    if(kind==='solid'||kind==='weak')haptic(kind);
    if(reduced.matches||!G||G.halt||document.hidden)return;
    const [ms,scale]=({solid:[40,1.009],hr:[80,1.016],weak:[0,1.002],k:[0,1]})[kind];
    stop=ms;freeze=0;
    const stage=$('#stage');
    stage.animate([{boxShadow:'inset 0 0 0 2px '+(kind==='k'?'#ff755c':'#ffda82'),transform:'scale('+scale+')'},{boxShadow:'none',transform:'scale(1)'}],{duration:ms+145,easing:'ease-out'});
  }
  function renderAt(ts){
    if(stop){freeze=ts+stop;stop=0;return true}
    return !G||st.mode==='ready'||ts>=freeze;
  }
  function resonate(){
    if(!guessBtn||!lockedGuess)return;
    const info=$('#pinfo');resonanceEnd=performance.now()+1200;clearTimeout(resonanceTimer);
    for(const e of [info,guessBtn])if(e){e.classList.remove('n9GuessResonate');void e.offsetWidth;e.classList.add('n9GuessResonate')}
    resonanceTimer=setTimeout(()=>{info?.classList.remove('n9GuessResonate');guessBtn?.classList.remove('n9GuessResonate');resonanceEnd=0;sync()},1200);
  }
  function contact(o){
    const a=st.pitch?.intent;
    if(o.how==='BUNT'||!st.swung)return;
    if(a)feedback=names[a.style]+(a.pitchRead===1?' / 구종 적중':a.pitchRead===-1?' / 구종 예측 실패':'')+(a.zoneRead===1?' / 코스 적중':'');
    if(a?.pitchRead===1)resonate();
    impact(o.res==='HR'?'hr':o.solid?'solid':'weak');
  }
  function summary(){return game===G?feedback:''}
  return {haptic,hapticSupported,checkSwingProbability,plan,adjust,neutral,radius,aimPoint,fromScreen,lock,sync,bind,fieldDown,fieldMove,fieldEnd,drawCue,down,advance,cancel,impact,renderAt,contact,summary};
})();

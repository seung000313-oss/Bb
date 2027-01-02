/* Swing intent lives for one pitch. No changes to saves, stats, or the network protocol. */
const NineBat = (()=>{
  const names=['컨택','노말','파워'], regions=['높게','가운데','낮게'];
  const neutral=Object.freeze({style:1,read:0,window:1,reach:0,cut:0});
  let game=null,style=1,guess='',hold=false,pending=null,stop=0,freeze=0,feedback='',last='';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function plan(style,guess,p){
    if(![0,1,2].includes(style))style=1;
    if(style===1&&!guess)return neutral;
    const z=p.sz||n9CurrentZone();
    const band=regions[Math.min(2,Math.max(0,Math.floor(3*(z.hi-p.ty)/(z.hi-z.lo))))];
    const read=!guess?0:(regions.includes(guess)?p.zone&&guess===band:p.name===guess)?1:-1;
    return {style,read,window:[1.16,1,.86][style]*(read>0?1.12:read<0?.92:1),
      reach:[.085,0,-.105][style],cut:[.065,0,-.07][style]};
  }
  function adjust(K,a,q,pw,ct){
    if(!a)return;
    if(a.style===0){
      K.evB-=5;K.evQ-=3;K.evSd*=.86;K.evP*=.95;
      K.laSd*=.9;K.laB-=2;
    }else if(a.style===2){
      K.evB+=q*(6+5*pw)-(1-q)*(8-3*ct);K.laB+=2;K.laSd*=1.05;
    }
    K.evB+=a.read>0?4*q:a.read<0?-3:0;
  }
  function ready(){return G&&!G.halt&&!G.over&&!G.careerBaseRunning&&!NET.on&&MODE!=='pvp'&&humanBat()&&!TUT.on}
  let bar,selector,check,swings,pitcher,lockedGuess='';
  function resetGame(){
    if(game===G)return;
    game=G;style=1;guess=lockedGuess='';hold=false;pitcher=null;last='';
  }
  function lock(p){
    resetPress();st.checkSwing=null;feedback='';hitReadout=null;
    resetGame();
    if(ready()){
      p.intent=plan(style,guess,p);
      lockedGuess=guess;
      if(bar)paint(true);
    }
    guess='';
  }
  function paint(locked){
    const value=locked?lockedGuess:guess;
    const key=[style,value,hold,locked].join('|');
    if(last===key)return;
    last=key;
    swings.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===style)));
    check.setAttribute('aria-pressed',String(hold));
    selector.value=value;
    selector.previousElementSibling.textContent=value||'없음';
    selector.parentElement.classList.toggle('chosen',!!value);
    for(const el of [...swings,selector,check])el.disabled=locked;
  }
  function sync(){
    if(!bar)return;
    const vis=!!(ready()&&!cutOn()&&['ready','windup','flight'].includes(st.mode));
    if(bar.hidden===vis)bar.hidden=!vis;
    if(!vis)return;
    resetGame();
    const current=fieldTeam().pitcher;
    if(pitcher!==current){
      pitcher=current;
      const arsenal=n9PitchRows(current).filter(x=>!x.off).map(x=>x.n);
      const choices=['',...regions,...new Set(arsenal)];
      selector.replaceChildren(...choices.map(v=>new Option(v||'없음',v)));
      if(!choices.includes(guess))guess='';
      last='';
    }
    paint(st.mode!=='ready');
  }
  function bind(){
    bar=document.getElementById('n9Approach');
    selector=bar.querySelector('select');
    check=bar.querySelector('#n9Check');
    swings=bar.querySelectorAll('[data-swing]');
    const change=(el,apply)=>{
      if(st.mode==='ready'&&ready()&&!anyOpen()&&!cutOn())apply();
      el.blur();last='';sync();
    };
    swings.forEach((btn,i)=>btn.onclick=()=>change(btn,()=>{style=i}));
    check.onclick=()=>change(check,()=>{hold=!hold});
    selector.onchange=()=>change(selector,()=>{guess=selector.value});
  }
  function resetPress(){pending=null;st.checkLoad=null}
  function down(id,at){
    if(!hold||!ready()||cutOn()||st.buntNext||st.mode!=='flight'||anyOpen())return n9SwingAction();
    if(pending||st.swung||st.checkSwing)return;
    pending={id,at,p:st.pitch,dt:NOW-st.fs-st.pitch.D};
    st.swingAt=NOW;st.checkLoad=0;
  }
  function advance(at,id){
    if(!pending||id!=null&&id!==pending.id)return;
    const v=pending;
    if(v.p!==st.pitch||game!==G||st.mode!=='flight'||!ready()||anyOpen()){resetPress();return}
    const progress=Math.max(0,(at-v.at)/68)*.48;
    // Give queued pointerup events one display interval to arrive before auto-commit.
    // A release uses its own source timestamp, never the end of a slow render.
    if(id==null&&at-v.at<92){st.checkLoad=Math.min(.479,progress);return}
    if(progress>=.48){
      resetPress();doSwing(false,v.dt);st.swingAt=NOW-.0336;
    }else if(id!=null){
      resetPress();st.swingAt=-9;st.checkSwing={t0:NOW,dur:.22,progress};
      const el=$('#swb');el.textContent='체크';el.className='on b';
      clearTimeout(swingBadge.t);swingBadge.t=setTimeout(()=>el.className='',650);
    }else st.checkLoad=progress;
  }
  function impact(kind){
    if(reduced.matches||!G||G.halt||document.hidden)return;
    const [ms,scale,vibrate]=({solid:[40,1.009,11],hr:[80,1.016,[16,25,10]],weak:[0,1.002,5],k:[0,1,[5,30,5]]})[kind];
    stop=ms;freeze=0;
    const stage=$('#stage');
    stage.animate([{boxShadow:'inset 0 0 0 2px '+(kind==='k'?'#ff755c':'#ffda82'),transform:'scale('+scale+')'},{boxShadow:'none',transform:'scale(1)'}],{duration:ms+145,easing:'ease-out'});
    if(humanBat()&&navigator.userActivation?.hasBeenActive)navigator.vibrate?.(vibrate);
  }
  function renderAt(ts){
    if(stop){freeze=ts+stop;stop=0;return true}
    return !G||st.mode==='ready'||ts>=freeze;
  }
  function contact(o){
    const a=st.pitch?.intent;
    if(o.how==='BUNT'||!st.swung)return;
    if(a)feedback=names[a.style]+(a.read===1?' · 적중':a.read===-1?' · 예측 실패':'');
    impact(o.res==='HR'?'hr':o.solid?'solid':'weak');
  }
  function summary(){return game===G?feedback:''}
  return {plan,adjust,neutral,lock,sync,bind,down,advance,impact,renderAt,contact,summary};
})();

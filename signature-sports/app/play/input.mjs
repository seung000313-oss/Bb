// Pointer channels are independent: the floating stick and each action button own their own pointer.
// Short actions are delivered once, sprint remains held, and every interruption releases input.
// Motion is sampled in SCREEN axes and converted by the active camera in each sport driver.
export function worldAim(cam,mx=0,my=0,flipY=false) {
  const d=cam.screenDir(mx,my);
  return {mx:d.x,my:d.y*(flipY?-1:1)};
}
export function radialAxis(x=0,y=0,dead=.18){
  if(!Number.isFinite(x)||!Number.isFinite(y))return [0,0];
  const d=Math.hypot(x,y);if(d<=dead)return [0,0];const power=Math.min(1,(d-dead)/(1-dead))/d;return [x*power,y*power];
}
// The move-first touch chord accepts the live gesture even before its pointer
// releases; a recent completed move expires, and cannot cross a possession.
export function fiveShotChord({active=false,gesture=null,recent=null,elapsed=Infinity,back=false}={}){
  if(!active&&!(elapsed>=0&&elapsed<330))return null;
  return (active?gesture:recent)==='stepback'||back?'fadeaway':'pullup';
}
export const ELEVEN_KEYBOARD_KEY='signature-eleven:keyboard-layout:v1';
export function elevenKeyboardLayout(){
  try { const v=localStorage.getItem(ELEVEN_KEYBOARD_KEY); return ['fifa-basic','fifa-strategic','classic'].includes(v)?v:(v==='legacy'?'classic':'fifa-basic'); } catch { return 'fifa-basic'; }
}
export function createInput(stage, pad, onTap) {
  const st = { mx: 0, my: 0, a: false, b: false, c: false, d: false, pass: 0, keys: new Set(), stick: null, touched: false }, R = 46;
  const keyDir = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
  const keys = { Space: 'a', KeyX: 'b', KeyC: 'c', ShiftLeft: 'd', ShiftRight: 'd' }, pressed = new Map(), keyHeld = new Set();
  const controller={id:null,blocked:true,axes:[0,0],buttons:[false,false,false,false],pending:[false,false,false,false]};
  const fifaHeld=new Map(); let fifaPulse={}, fifaPass=null, fifaShot=null;
  let live = false, aPulse = false, passStyle = null, shotStyle = null, skill = null, moveType=null, screenPulse=false, drivePulse=false, switchPulse=false, switchTo=null, lastMoveAt=-Infinity, lastMoveStyle=null, lastFiveDefense=null, sensitivity = 'normal';
  const clear = () => {
    st.stick = null; st.mx = st.my = 0; st.a = st.b = st.c = st.d = false; st.pass = 0; st.keys.clear(); keyHeld.clear(); pressed.clear();
    fifaHeld.clear();fifaPulse={};fifaPass=fifaShot=null; aPulse = false; passStyle = shotStyle = skill = moveType = null;screenPulse=drivePulse=switchPulse=false;switchTo=null;lastMoveAt=-Infinity;lastMoveStyle=null;lastFiveDefense=null;controller.id=null;controller.blocked=true;controller.axes=[0,0];controller.buttons.fill(false);controller.pending.fill(false);
    for (const b of pad.querySelectorAll('button')) {b.classList.remove('down','released');delete b.dataset.gesture;delete b.dataset.gestureDir;}
  };
  const capture = (el, id) => { try { el.setPointerCapture(id); } catch { /* pointer already released */ } };
  stage.addEventListener('pointerdown', (e) => {
    if (!live || e.button) return; e.preventDefault(); st.touched = true;
    if (st.stick) return;
    st.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, t: e.timeStamp, far: 0 };
    capture(stage, e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    const s = st.stick; if (!s || s.id !== e.pointerId) return;
    let dx = e.clientX - s.x, dy = e.clientY - s.y, d = Math.hypot(dx, dy); s.far = Math.max(s.far, d);
    if (d > R) { s.x += dx - dx / d * R; s.y += dy - dy / d * R; dx = e.clientX - s.x; dy = e.clientY - s.y; d = R; }
    s.cx = e.clientX; s.cy = e.clientY;
    const scale = { steady: 1.0, normal: 0.75, quick: 0.58 }[sensitivity] ?? .75;
    const dead = sensitivity === 'quick' ? 5 : 8, k = d < dead ? 0 : Math.min(1, (d - dead) / (R * scale - dead)) / d;
    st.mx = dx * k; st.my = dy * k;
  });
  function end(e) {
    const s = st.stick; if (!s || s.id !== e.pointerId) return;
    st.stick = null; st.mx = st.my = 0;
    if (e.type === 'pointerup' && s.far < 14 && e.timeStamp - s.t < 380) onTap(e.clientX, e.clientY);
  }
  for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(kind, end);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  const isFootball = () => typeof document !== 'undefined' && document.body.dataset.sport === 'eleven';
  function held(name) { return [...pressed.values()].some(v => v.name === name) || [...keyHeld].some(k => keys[k] === name); }
  const defensive=()=>/^(def-|pen-def)/.test(document.body.dataset.play||'');
  function guardFiveContext(){
    const def=defensive();
    if(!isFootball()&&lastFiveDefense!==null&&def!==lastFiveDefense){
      lastMoveAt=-Infinity;lastMoveStyle=null;screenPulse=drivePulse=switchPulse=false;switchTo=null;shotStyle=null;
    }
    lastFiveDefense=def;
  }
  function touchShotChord(){
    const active=Array.from(pressed.values()).find(v=>v.name==='b'&&!v.def);
    return fiveShotChord({active:!!active||held('b'),gesture:active?.movePreview,recent:lastMoveStyle,elapsed:performance.now()-lastMoveAt,back:st.my>.24});
  }
  const direction=(dx,dy)=>Math.hypot(dx,dy)<17?null:Math.abs(dx)>Math.abs(dy)?dx<0?'←':'→':dy<0?'↑':'↓';
  function classify(name,dx,dy,def=defensive()){
    const dir=direction(dx,dy);if(!dir||def)return null;
    if(isFootball()){
      if(name==='a'&&dir==='↓')return{dir,label:'컨트롤 슛',key:'shotStyle',value:'finesse'};
      if(name==='b')return{dir,label:dir==='↑'?'로빙 패스':dir==='↓'?'스루 패스':'크로스',key:'passStyle',value:dir==='↑'?'lob':dir==='↓'?'through':'cross'};
    }else{
      if(name==='c')return{dir,label:dir==='↓'?'바운드 패스':'로빙 패스',key:'passStyle',value:dir==='↓'?'bounce':'lob'};
      if(name==='b')return{dir,label:dir==='↑'?'스핀무브':dir==='↓'?'스텝백':'크로스오버',key:'moveType',value:dir==='↑'?'spin':dir==='↓'?'stepback':'cross'};
    }
    return null;
  }
  function preview(el,v,dx,dy,commit=false){
    const q=classify(v.name,dx,dy,v.def);
    if(!q)return;
    el.dataset.gesture=q.label;el.dataset.gestureDir=q.dir;if(q.key==='moveType')v.movePreview=q.value;
    if(commit||q.key==='shotStyle'){
      if(q.key==='shotStyle')shotStyle=q.value;
      else if(q.key==='passStyle')passStyle=q.value;
      else if(q.key==='moveType')moveType=q.value;
    }
  }
  function pulse(el){
    el.classList.remove('released');void el.offsetWidth;el.classList.add('released');
    const token=el._pulseToken={};
    setTimeout(()=>{if(el._pulseToken!==token||el.classList.contains('down'))return;el.classList.remove('released');delete el.dataset.gesture;delete el.dataset.gestureDir;},420);
  }
  function press(el, name) {
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      if (!live || e.button || held(name)) return; guardFiveContext();e.preventDefault(); st.touched = true; el.classList.add('down');
      delete el.dataset.gesture;delete el.dataset.gestureDir;el.classList.remove('released');pressed.set(e.pointerId, { name, x:e.clientX,y:e.clientY,def:defensive() });capture(el,e.pointerId);
      if(name==='e'||name==='f'){if(!isFootball()&&!defensive()){if(name==='e')screenPulse=true;else drivePulse=true;}return;}
      if (name === 'a') { st.a = true; aPulse = true;
        const chord=!isFootball()&&!defensive()?touchShotChord():null;
        if(chord){
          shotStyle=chord;lastMoveAt=-Infinity;lastMoveStyle=null;
          for(const v of pressed.values())if(v.name==='b')v.comboUsed=true;
          st.b=false;el.dataset.gesture=shotStyle==='fadeaway'?'페이드어웨이':'풀업';el.dataset.gestureDir='↑';
        }
      }
      else if (name === 'd') {if(!isFootball()&&defensive())switchPulse=true;else st.d = true;}
      // Basketball move and football skill are immediate; football pass waits until its swipe is resolved.
      else if ((name==='c'&&isFootball())||(name==='b'&&!isFootball()&&defensive())) st[name]=true;
    });
    el.addEventListener('pointermove',(e)=>{const v=pressed.get(e.pointerId);if(v?.name===name)preview(el,v,e.clientX-v.x,e.clientY-v.y);});
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, (e) => {
      const v = pressed.get(e.pointerId); if (v?.name !== name) return;
      pressed.delete(e.pointerId); el.classList.remove('down');
      if(type==='pointerup'){
        if(v.def===defensive()) {
          if(!v.comboUsed)preview(el,v,e.clientX-v.x,e.clientY-v.y,true);
          if(name==='b'&&(isFootball()||!v.def)&&!v.comboUsed){st.b=true;if(!isFootball()){lastMoveAt=performance.now();lastMoveStyle=moveType;}}
          if(name==='c'&&!isFootball()&&!v.def)st.c=true;
        }
        pulse(el);
      } else {delete el.dataset.gesture;delete el.dataset.gestureDir;}
      if (name === 'a' || name === 'd') st[name] = name==='d'&&!isFootball()&&defensive()?false:held(name);
      // Cancels never leave pending taps.
      if (type !== 'pointerup') { if (name === 'a') { aPulse = false; shotStyle = null; } if (name === 'b') { st.b=false;passStyle=null; } if (name==='c')st.c=false;if(name==='e')screenPulse=false;if(name==='f')drivePulse=false;if(name==='d')switchPulse=false;moveType=null; }
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  for (const n of ['a', 'b', 'c', 'd', 'e', 'f']) press(pad.querySelector(`[data-pad=${n}]`), n);
  const useFifa=()=>isFootball()&&elevenKeyboardLayout()!=='classic';
  const editable=e=>e.target?.matches?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||e.target?.isContentEditable;
  const modifier=name=>[...fifaHeld.values()].some(x=>x===name);
  const fifaPad={shoot:'a',slide:'a',pass:'b',switch:'b',skill:'c',press:'c',standing:'c',sprint:'d'};
  function fifaDown(e){
    const k=e.code,def=defensive(),strategic=elevenKeyboardLayout()==='fifa-strategic';
    if(e.metaKey||e.altKey||editable(e))return;
    if(k.startsWith('Arrow')){
      e.preventDefault();st.keys.add(k);st.touched=true;
      if(!e.repeat&&modifier('shift')){if(def)fifaPulse.switchDir=true;else fifaPulse.skill=true;}
      if(!e.repeat&&modifier('ctrl')&&!def){fifaPulse.skill=true;fifaPulse.skillName='knockon';}
      return;
    }
    const role=({KeyE:'sprint',KeyD:def?(strategic?'standing':'press'):'shoot',KeyS:def?(strategic?'press':'switch'):'pass',KeyW:def?'keeper':'through',KeyA:def?'slide':'cross',KeyQ:def?(strategic?'switch':'help'):'q',KeyZ:def?(strategic?'help':'jockey'):'z',KeyC:def?'jockey':'control',ShiftLeft:'shift',ShiftRight:'shift',ControlLeft:'ctrl',ControlRight:'ctrl',Space:def?'slide':'shoot',KeyX:def?'switch':'pass',KeyV:def?'press':'skill'})[k];
    if(!role || (e.ctrlKey&&!['ctrl','shift'].includes(role)))return;
    e.preventDefault();if(e.repeat||fifaHeld.has(k))return;st.touched=true;fifaHeld.set(k,role);
    if(fifaPad[role])pad.querySelector('[data-pad='+fifaPad[role]+']')?.classList.add('down');
    if(role==='pass'||role==='through'||role==='cross'){
      fifaPulse.b=true;fifaPass=role==='through'?(modifier('q')?'lobThrough':'through'):role==='cross'?'cross':'ground';
    }
    if(role==='shoot'){fifaPulse.a=true;fifaShot=modifier('z')?'finesse':null;}
    if(role==='slide')fifaPulse.slide=true;
    if(role==='standing')fifaPulse.standing=true;
    if(role==='switch')fifaPulse.switch=true;
    if(role==='skill')fifaPulse.skill=true;
    if(role==='shift'&&st.keys.size){if(def)fifaPulse.switchDir=true;else fifaPulse.skill=true;}
    if(role==='ctrl'&&st.keys.size&&!def){fifaPulse.skill=true;fifaPulse.skillName='knockon';}
  }
  addEventListener('keydown', (e) => {
    if(!live)return;
    guardFiveContext();
    if(useFifa()){fifaDown(e);return;}
    if (e.ctrlKey || e.metaKey || e.altKey || editable(e)) return;
    if(!isFootball()&&!defensive()&&!e.repeat&&['KeyQ','KeyE'].includes(e.code)){e.preventDefault();st.touched=true;if(e.code==='KeyQ')screenPulse=true;else drivePulse=true;const b=pad.querySelector(e.code==='KeyQ'?'[data-pad=e]':'[data-pad=f]');if(b)pulse(b);return;}
    if(!isFootball()&&defensive()){
      const match=/^(?:Digit|Numpad)([1-5])$/.exec(e.code);
      if(e.code==='KeyS'||match){e.preventDefault();if(!e.repeat){st.touched=true;if(match)switchTo=Number(match[1])-1;else switchPulse=true;const b=pad.querySelector('[data-pad=d]');if(b)pulse(b);}return;}
    }
    if (keyDir[e.code]) { st.keys.add(e.code); st.touched = true; e.preventDefault(); }
    const n = keys[e.code]; if (n) {
      e.preventDefault(); if (e.repeat) return; keyHeld.add(e.code); st.touched = true;pad.querySelector('[data-pad='+n+']')?.classList.add('down');
      if (n === 'a') { st.a = true; aPulse = true;if(!isFootball()&&!defensive()){const chord=fiveShotChord({active:held('b'),recent:lastMoveStyle,elapsed:performance.now()-lastMoveAt,back:st.keys.has('ArrowDown')||st.keys.has('KeyS')});if(chord){shotStyle=chord;lastMoveAt=-Infinity;lastMoveStyle=null;st.b=false;const b=pad.querySelector('[data-pad=a]');if(b){b.dataset.gesture=shotStyle==='fadeaway'?'페이드어웨이':'풀업';b.dataset.gestureDir='↑';}}} } else if (n === 'd') st.d = true; else {st[n] = true;if(n==='b'&&!isFootball()&&!defensive()){lastMoveAt=performance.now();lastMoveStyle=null;}}
      // Keep the previous Shift = X basketball shortcut, while football Shift is sprint.
      if (n === 'd' && !isFootball()) st.b = true;
    }
    if (!e.repeat) { const k = /^(?:Digit|Numpad)([1-4])$/.exec(e.code); if (k) { st.pass = Number(k[1]); st.touched = true; } }
  });
  addEventListener('keyup',(e)=>{
    st.keys.delete(e.code);
    const role=fifaHeld.get(e.code);
    if(role){fifaHeld.delete(e.code);const n=fifaPad[role];if(n&&!modifier(role)&&!held(n)){const el=pad.querySelector('[data-pad='+n+']');if(el){el.classList.remove('down');pulse(el);}}return;}
    keyHeld.delete(e.code); const n=keys[e.code];if(n==='a'||n==='d')st[n]=held(n);if(n&&!held(n)){const el=pad.querySelector('[data-pad='+n+']');if(el){el.classList.remove('down');pulse(el);}}
  });
  document.addEventListener('focusin',e=>{if(editable(e))clear();});
  addEventListener('blur', clear);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
  // Standard gamepad: left stick / D-pad moves; A/× shoots or tackles, X/□ passes or crosses,
  // B/○ does a skill, RT/R2 sprints. Buttons are sampled even during the introductory banner.
  function pollGamepad(){
    if(!live||typeof navigator==='undefined'||typeof navigator.getGamepads!=='function')return;
    let pads=[];try{pads=Array.from(navigator.getGamepads()||[]).filter(p=>p?.connected&&p.mapping==='standard');}catch{/* device API may be unavailable in an embedded browser */}
    const p=pads.find(p=>p.index===controller.id)??pads[0];
    if(!p){controller.id=null;controller.blocked=true;controller.axes=[0,0];controller.buttons.fill(false);controller.pending.fill(false);return;}
    if(controller.id!==p.index){controller.id=p.index;controller.buttons.fill(false);controller.pending.fill(false);}
    const down=n=>!!(p.buttons[n]?.pressed||p.buttons[n]?.value>.5),axis=radialAxis(p.axes[0]??0,p.axes[1]??0);
    controller.axes=[axis[0]+Number(down(15))-Number(down(14)),axis[1]+Number(down(13))-Number(down(12))];
    const next=[down(0),down(2),down(1),down(7)||down(5)];
    if(controller.blocked){const active=controller.axes.some(v=>Math.abs(v)>.01)||next.some(Boolean);controller.axes=[0,0];controller.buttons.fill(false);controller.pending.fill(false);if(!active)controller.blocked=false;return;}
    for(let n=0;n<next.length;n++){if(next[n]&&!controller.buttons[n])controller.pending[n]=true;controller.buttons[n]=next[n];}
    if(controller.axes.some(v=>Math.abs(v)>.01)||next.some(Boolean))st.touched=true;
  }
  function take() {
    guardFiveContext();
    const [mx, my] = aim();
    const o = { mx, my, a: st.a || aPulse || controller.buttons[0] || controller.pending[0], b: st.b||controller.pending[1], c:st.c||controller.pending[2],cHeld:held('c')||controller.buttons[2], pass: st.pass, sprint: st.d||controller.buttons[3], ...(passStyle && { passStyle }), ...(shotStyle && { shotStyle }), ...(skill && { skill }),...(moveType&&{moveType}) };
    if(!isFootball()&&!defensive()){if(screenPulse)o.screen=true;if(drivePulse)o.drive=true;if(o.a&&(controller.buttons[1]||controller.pending[1])){o.shotStyle=my>.25?'fadeaway':'pullup';o.b=false;}if(o.a&&['pullup','fadeaway'].includes(o.shotStyle))o.b=false;}
    if(!isFootball()&&defensive()){if(switchPulse)o.switch=true;if(switchTo!==null)o.switchTo=switchTo;}
    screenPulse=drivePulse=switchPulse=false;switchTo=null;
    if(useFifa()){
      const def=defensive();
      Object.assign(o,{a:!!(o.a||(!def&&(fifaPulse.a||modifier('shoot')))||(def&&fifaPulse.slide)),b:!!(o.b||(!def&&fifaPulse.b)),c:!!(o.c||(!def&&fifaPulse.skill)),cHeld:!!(o.cHeld||(def&&modifier('press'))), ...(def&&fifaPulse.standing&&{standingTackle:true}),sprint:o.sprint||modifier('sprint'), ...(def&&fifaPulse.switch&&{switch:true}), ...(def&&fifaPulse.switchDir&&{switchDir:true}), ...(def&&modifier('keeper')&&{keeperRush:true}), ...(def&&modifier('help')&&{helpPress:true}), ...(def&&modifier('jockey')&&{jockey:true}), ...(!def&&fifaPass&&{passStyle:fifaPass}), ...(!def&&fifaShot&&{shotStyle:fifaShot}), ...(!def&&fifaPulse.skillName&&{skill:fifaPulse.skillName})});
      fifaPulse={};fifaPass=null;if(!modifier('shoot'))fifaShot=null;
    }
    controller.pending.fill(false);aPulse = false; st.b = st.c = false; st.pass = 0; passStyle = skill = moveType = null; if (!st.a) shotStyle = null;
    return o;
  }
  function aim() { pollGamepad();let { mx, my } = st;if(!st.stick&&!st.keys.size){mx+=controller.axes[0];my+=controller.axes[1];} for (const k of st.keys) { mx += keyDir[k][0]; my += keyDir[k][1]; } const d = Math.hypot(mx, my); return d > 1 ? [mx / d, my / d] : [mx, my]; }
  return { st, take, aim, clear, sensitivity(v) { sensitivity = v; }, set live(v) { live = v; if (!v) clear(); }, get live() { return live; }, R };
}

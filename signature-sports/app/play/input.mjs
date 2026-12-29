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
export function createInput(stage, pad, onTap) {
  const st = { mx: 0, my: 0, a: false, b: false, c: false, d: false, pass: 0, keys: new Set(), stick: null, touched: false }, R = 46;
  const keyDir = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
  const keys = { Space: 'a', KeyX: 'b', KeyC: 'c', ShiftLeft: 'd', ShiftRight: 'd' }, pressed = new Map(), keyHeld = new Set();
  const controller={id:null,blocked:true,axes:[0,0],buttons:[false,false,false,false],pending:[false,false,false,false]};
  let live = false, aPulse = false, passStyle = null, shotStyle = null, skill = null, sensitivity = 'normal';
  const clear = () => {
    st.stick = null; st.mx = st.my = 0; st.a = st.b = st.c = st.d = false; st.pass = 0; st.keys.clear(); keyHeld.clear(); pressed.clear();
    aPulse = false; passStyle = shotStyle = skill = null;controller.id=null;controller.blocked=true;controller.axes=[0,0];controller.buttons.fill(false);controller.pending.fill(false);
    for (const b of pad.querySelectorAll('button')) b.classList.remove('down');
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
  function classify(name, dx, dy) {
    if (!isFootball() || Math.hypot(dx, dy) < 17) return;
    if (name === 'a' && Math.abs(dy) > Math.abs(dx) && dy > 0) shotStyle = 'finesse';
    if (name === 'b') passStyle = Math.abs(dx) > Math.abs(dy) ? 'cross' : dy < 0 ? 'lob' : 'through';
  }
  function press(el, name) {
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      if (!live || e.button || held(name)) return; e.preventDefault(); st.touched = true; el.classList.add('down');
      pressed.set(e.pointerId, { name, x: e.clientX, y: e.clientY }); capture(el, e.pointerId);
      if (name === 'a') { st.a = true; aPulse = true; }
      else if (name === 'd') st.d = true;
      // Basketball move and football skill are immediate; football pass waits until its swipe is resolved.
      else if (name === 'c' || (name === 'b' && !isFootball())) st[name] = true;
    });
    el.addEventListener('pointermove', (e) => { const v = pressed.get(e.pointerId); if (v?.name === name && name === 'a') classify(name, e.clientX - v.x, e.clientY - v.y); });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, (e) => {
      const v = pressed.get(e.pointerId); if (v?.name !== name) return;
      pressed.delete(e.pointerId); el.classList.remove('down');
      if (type === 'pointerup') { classify(name, e.clientX - v.x, e.clientY - v.y); if (name === 'b' && isFootball()) st.b = true; }
      if (name === 'a' || name === 'd') st[name] = held(name);
      // Cancels never leave pending taps.
      if (type !== 'pointerup') { if (name === 'a') { aPulse = false; shotStyle = null; } if (name === 'b') { st.b=false;passStyle=null; } if (name === 'c') st.c=false; }
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  for (const n of ['a', 'b', 'c', 'd']) press(pad.querySelector(`[data-pad=${n}]`), n);
  addEventListener('keydown', (e) => {
    if (!live || e.ctrlKey || e.metaKey || e.altKey) return;
    if (keyDir[e.code]) { st.keys.add(e.code); st.touched = true; e.preventDefault(); }
    const n = keys[e.code]; if (n) {
      e.preventDefault(); if (e.repeat) return; keyHeld.add(e.code); st.touched = true;
      if (n === 'a') { st.a = true; aPulse = true; } else if (n === 'd') st.d = true; else st[n] = true;
      // Keep the previous Shift = X basketball shortcut, while football Shift is sprint.
      if (n === 'd' && !isFootball()) st.b = true;
    }
    if (!e.repeat) { const k = /^(?:Digit|Numpad)([1-4])$/.exec(e.code); if (k) { st.pass = Number(k[1]); st.touched = true; } }
  });
  addEventListener('keyup', (e) => {
    st.keys.delete(e.code); keyHeld.delete(e.code); const n = keys[e.code]; if (n === 'a' || n === 'd') st[n] = held(n);
  });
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
    const [mx, my] = aim();
    const o = { mx, my, a: st.a || aPulse || controller.buttons[0] || controller.pending[0], b: st.b||controller.pending[1], c: st.c||controller.pending[2], pass: st.pass, sprint: st.d||controller.buttons[3], ...(passStyle && { passStyle }), ...(shotStyle && { shotStyle }), ...(skill && { skill }) };
    controller.pending.fill(false);aPulse = false; st.b = st.c = false; st.pass = 0; passStyle = skill = null; if (!st.a) shotStyle = null;
    return o;
  }
  function aim() { pollGamepad();let { mx, my } = st;if(!st.stick&&!st.keys.size){mx+=controller.axes[0];my+=controller.axes[1];} for (const k of st.keys) { mx += keyDir[k][0]; my += keyDir[k][1]; } const d = Math.hypot(mx, my); return d > 1 ? [mx / d, my / d] : [mx, my]; }
  return { st, take, aim, clear, sensitivity(v) { sensitivity = v; }, set live(v) { live = v; if (!v) clear(); }, get live() { return live; }, R };
}

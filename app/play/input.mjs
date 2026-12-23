// 터치·마우스·키보드를 판정 입력 하나로 모은다. 끌면 이동, 동료를 짧게 누르면 패스. 종목마다 a·b·c의 뜻만 다르다.
export function createInput(stage, pad, onTap) {
  const st = { mx: 0, my: 0, a: false, b: false, c: false, pass: 0, keys: new Set(), stick: null, touched: false }, R = 46;
  const keyDir = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
  let live = false, aDown = null, aPulse = false;
  const clear = () => { st.stick = null; st.mx = st.my = 0; st.a = st.b = st.c = false; st.pass = 0; st.keys.clear(); aDown = null; aPulse = false; for (const b of pad.querySelectorAll('button')) b.classList.remove('down'); };
  stage.addEventListener('pointerdown', (e) => {
    if (!live || e.button) return; e.preventDefault(); st.touched = true;
    if (st.stick) return; st.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, t: e.timeStamp, far: 0 }; try { stage.setPointerCapture(e.pointerId); } catch { /* 이미 떨어진 손가락 */ }
  });
  stage.addEventListener('pointermove', (e) => {
    const s = st.stick; if (!s || s.id !== e.pointerId) return; let dx = e.clientX - s.x, dy = e.clientY - s.y, d = Math.hypot(dx, dy); s.far = Math.max(s.far, d);
    if (d > R) { s.x += dx - (dx / d) * R; s.y += dy - (dy / d) * R; dx = e.clientX - s.x; dy = e.clientY - s.y; d = R; } // 손가락을 따라 중심이 끌려온다
    s.cx = e.clientX; s.cy = e.clientY; const k = d < 8 ? 0 : Math.min(1, d / (R * 0.75)) / d; st.mx = dx * k; st.my = dy * k;
  });
  const end = (e) => { const s = st.stick; if (!s || s.id !== e.pointerId) return; st.stick = null; st.mx = st.my = 0; if (e.type === 'pointerup' && s.far < 14 && e.timeStamp - s.t < 380) onTap(e.clientX, e.clientY); };
  stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  const press = (el, name) => {
    el.addEventListener('pointerdown', (e) => { if (!live || e.button) return; e.preventDefault(); st.touched = true; el.classList.add('down'); try { el.setPointerCapture(e.pointerId); } catch { /* 이미 떨어진 손가락 */ } if (name === 'a') { st.a = true; aDown = e.pointerId; aPulse = true; } else st[name] = true; });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, (e) => { el.classList.remove('down'); if (name === 'a' && aDown === e.pointerId) { st.a = false; aDown = null; } });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  };
  for (const n of ['a', 'b', 'c']) press(pad.querySelector(`[data-pad=${n}]`), n);
  addEventListener('keydown', (e) => {
    if (!live || e.ctrlKey || e.metaKey || e.altKey) return;
    if (keyDir[e.code]) { st.keys.add(e.code); st.touched = true; e.preventDefault(); }
    if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; }
    if (e.code === 'Space') { st.a = true; aPulse = true; st.touched = true; e.preventDefault(); }
    if (e.code === 'KeyX' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') { st.b = true; st.touched = true; }
    if (e.code === 'KeyC') { st.c = true; st.touched = true; }
    const n = /^(?:Digit|Numpad)([1-4])$/.exec(e.code); if (n) { st.pass = Number(n[1]); st.touched = true; }
  });
  addEventListener('keyup', (e) => { st.keys.delete(e.code); if (e.code === 'Space' && aDown == null) st.a = false; });
  addEventListener('blur', clear);
  /** 한 판정 간격의 입력. 눌렀다 뗀 것이 한 간격보다 짧아도 한 번은 전달한다. a만 누르고 있는 동안 참이다. */
  function take() {
    let { mx, my } = st; for (const k of st.keys) { mx += keyDir[k][0]; my += keyDir[k][1]; }
    const o = { mx, my, a: st.a || aPulse, b: st.b, c: st.c, pass: st.pass }; aPulse = false; st.b = st.c = false; st.pass = 0; return o;
  }
  /** 지금 끄는 방향(소비하지 않음) */
  const aim = () => { let { mx, my } = st; for (const k of st.keys) { mx += keyDir[k][0]; my += keyDir[k][1]; } return [mx, my]; };
  return { st, take, aim, clear, set live(v) { live = v; if (!v) clear(); }, get live() { return live; }, R };
}

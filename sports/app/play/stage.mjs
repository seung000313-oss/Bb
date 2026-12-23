// 경기 화면의 공통 틀: 캔버스, 점수판, 멈춤, 프레임 고리. 종목은 driver로 장면만 넘긴다. 시계는 frame 하나뿐이다.
import { ambience, muteFor, sfx } from '../audio.mjs';
import { farHex } from '../ui.mjs';
import { createInput } from './input.mjs';

const $ = (id) => document.getElementById(id);
const short = (t) => (t.name.length > 3 && innerWidth < 480 ? t.id : t.name); // 점수판에는 긴 이름 대신 약칭
export function createStage(pace) {
  const cv = $('stage'), g = cv.getContext('2d', { alpha: false }), pad = $('pad'), frames = [], input = createInput(cv, pad, (x, y) => run?.tap(x, y));
  let run = null, opt = null, dpr = 1, last = 0, raf = 0, paused = false, flash = 0;
  const st = {
    g, input, pace, frames, get dpr() { return dpr; }, get w() { return innerWidth; }, get h() { return innerHeight; }, get calm() { return opt.settings.calm; },
    /** driver: { resize(w,h,dpr), frame(dt), redraw(), tap(x,y) }  o: { us, them, settings, sport, exit, note } */
    open(driver, o) {
      run = driver; opt = o; paused = false; flash = 0; document.body.classList.toggle('left', !!o.settings.left); document.body.dataset.sport = o.sport; $('court').hidden = false; $('pause').hidden = true; $('pauseNote').textContent = o.note;
      const same = farHex(o.us.kit[0], o.them.kit[0]) < 130; $('usName').textContent = short(o.us); $('themName').textContent = short(o.them); $('usName').style.setProperty('--c', o.us.kit[0]); $('themName').style.setProperty('--c', same ? '#f4f5f7' : o.them.kit[0]);
      $('call').hidden = true; $('banner').hidden = true; st.hint(''); size(); input.clear(); last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); ambience(0.05);
    },
    close() { cancelAnimationFrame(raf); raf = 0; run = null; input.live = false; $('court').hidden = true; $('pause').hidden = true; delete document.body.dataset.play; ambience(0); },
    pads(a, b, c) { for (const [k, t] of [['a', a], ['b', b], ['c', c]]) { const e = pad.querySelector(`[data-pad=${k}]`); if (e.textContent !== (t || '')) e.textContent = t || ''; e.hidden = !t; } },
    hint(t) { if ($('hint').textContent !== t) $('hint').textContent = t; },
    call(t, kind = 'small', sec = 0.8) { const e = $('call'); e.hidden = true; void e.offsetWidth; e.className = kind; e.textContent = t; e.hidden = !t; flash = sec; },
    banner(no, name, text) { $('banner').hidden = !name; $('sceneNo').textContent = no || ''; $('sceneName').textContent = name || ''; $('sceneText').textContent = text || ''; },
    score(a, b) { $('usScore').textContent = a; $('themScore').textContent = b; },
    clock(t, hot = false) { const e = $('clock'); if (e.textContent !== String(t)) e.textContent = t; e.classList.toggle('hot', hot); },
    /** 승부처의 진행 점. text를 주면 전반·쿼터 이름을 쓴다. */
    pips(list, text) { $('pips').replaceChildren(...(text ? [document.createTextNode(text)] : list.map((c) => { const e = document.createElement('i'); e.className = c; return e; }))); },
    stick() { const p = input.st.stick; if (!p || !input.live) return; g.globalAlpha = 0.5; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(p.x, p.y, input.R, 0, 7); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(p.cx, p.cy, 19, 0, 7); g.fill(); g.globalAlpha = 1; },
    begin() { g.setTransform(dpr, 0, 0, dpr, 0, 0); }, state: () => run,
  };
  function size() { dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); run.resize(innerWidth, innerHeight, dpr); }
  function frame(ms) {
    raf = requestAnimationFrame(frame); if (!run) return; const real = last ? (ms - last) / 1000 : 0; last = ms; if (real > 0) { frames.push(real * 1000); if (frames.length > 600) frames.shift(); }
    if (paused) return; const dt = Math.min(0.05, Math.max(0, real)) * pace; if (flash > 0 && (flash -= dt) <= 0) $('call').hidden = true; run.frame(dt);
  }
  function pause(v) { if (!run) return; paused = v; input.live = !v && run.takes(); $('pause').hidden = !v; last = 0; muteFor(v); input.clear(); if (v) $('pauseGo').focus(); }
  $('pauseBtn').onclick = () => pause(true); $('pauseGo').onclick = () => pause(false); $('pauseOut').onclick = () => { muteFor(false); run.leave?.(false); const { exit } = opt; st.close(); exit(); };
  addEventListener('resize', () => { if (run) { size(); st.begin(); run.redraw(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (run) { run.leave?.(true); pause(true); } else muteFor(true); } else if (!run) muteFor(false); });
  addEventListener('keydown', (e) => { if (e.code === 'Escape' && run) pause(!paused); });
  return st;
}
/** 막대가 초록에 닿을 때 손을 뗀다. 초록 폭은 판정값 그대로다. S: {t, end, ideal, half}, q: 선수의 화면 위치 */
export function drawMeter(g, cam, q, S, wide) {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), c = cam.c, H = Math.min(150, c.h * 0.32), W = 18, x = q[0] + (q[0] > c.w * 0.62 ? -1 : 1) * Math.max(38, q[2] * 1.25) - W / 2, y = clamp(q[1] - H / 2, 90, c.h - H - 20), to = (t) => y + H - clamp(t / S.end, 0, 1) * H, good = S.half * wide;
  g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - 4, y - 4, W + 8, H + 8, 7); g.fill(); g.fillStyle = '#2a2f37'; g.fillRect(x, y, W, H);
  g.fillStyle = '#e9c04a'; g.fillRect(x, to(S.ideal + good), W, to(S.ideal - good) - to(S.ideal + good));
  g.fillStyle = '#25b468'; const gh = Math.max(4, to(S.ideal - S.half) - to(S.ideal + S.half)); g.fillRect(x, to(S.ideal) - gh / 2, W, gh);
  const n = to(S.t); g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x, n, W, y + H - n); g.fillStyle = '#fff'; g.strokeStyle = '#14181d'; g.lineWidth = 1.5; g.beginPath(); g.rect(x - 6, n - 2.5, W + 12, 5); g.fill(); g.stroke();
}
/** 내 선수 머리 위 화살표 */
export function drawMark(g, x, y, color = '#f2641e') { g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 7, y - 9); g.lineTo(x + 7, y - 9); g.lineTo(x, y); g.closePath(); g.stroke(); g.fill(); }
export { sfx };

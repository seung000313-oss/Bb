// 경기 화면의 공통 틀: 캔버스, 점수판, 멈춤, 프레임 고리. 종목은 driver로 장면만 넘긴다. 시계는 frame 하나뿐이다.
import { ambience, muteFor, sfx } from '../audio.mjs';
import { farHex } from '../ui.mjs';
import { createInput } from './input.mjs';
import { createReplay } from './replay.mjs';

const $ = (id) => document.getElementById(id);
const short = (t) => (t.name.length > 3 && innerWidth < 480 ? t.id : t.name); // 점수판에는 긴 이름 대신 약칭
export function createStage(pace, saveSettings=()=>{}) {
  const cv = $('stage'), g = cv.getContext('2d', { alpha: true }), pad = $('pad'), frames = [], input = createInput(cv, pad, (x, y) => run?.tap(x, y));
  const replay = createReplay(cv);
  let run = null, opt = null, dpr = 1, last = 0, raf = 0, paused = false, flash = 0;
  const st = {
    g, input, pace, frames, replay, get showMap(){return opt?.settings?.minimap!==false;}, get showGuide(){return opt?.settings?.guide!==false;}, get showHud(){return opt?.settings?.hud!==false;}, get quality() { return opt?.settings?.quality ?? 'normal'; }, get fps() { return opt?.settings?.fps ?? 60; }, get sport() { return opt?.sport; }, get theme() { return opt?.settings?.theme ?? 'classic'; }, get dpr() { return dpr; }, get w() { return innerWidth; }, get h() { return innerHeight; }, get calm() { return opt.settings.calm; },
    /** driver: { resize(w,h,dpr), frame(dt), redraw(), tap(x,y) }  o: { us, them, settings, sport, exit, note } */
    open(driver, o) {
      run = driver; opt = o; if (!o.keepReplay) replay.reset(); paused = false; flash = 0; document.body.classList.toggle('left', !!o.settings.left); document.body.dataset.sport = o.sport; document.body.dataset.theme = st.theme; $('pips').hidden=!st.showHud; input.sensitivity(o.settings.sensitivity ?? 'normal'); $('court').hidden = false; $('pause').hidden = true; $('pauseSettings').hidden=true; $('pauseScreen').setAttribute('aria-expanded','false'); $('pauseNote').textContent = o.note; $('pauseTactics').hidden = !o.onTactics; $('pauseOut').textContent = o.onTactics ? '저장 후 나가기' : '나가기';
      const same = farHex(o.us.kit[0], o.them.kit[0]) < 130; $('usName').textContent = short(o.us); $('themName').textContent = short(o.them); $('usName').style.setProperty('--c', o.us.kit[0]); $('themName').style.setProperty('--c', same ? '#f4f5f7' : o.them.kit[0]);
      $('call').hidden = true; $('banner').hidden = true; st.hint(''); size(); input.clear(); last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); ambience(0.05);
    },
    close() { cancelAnimationFrame(raf); raf = 0; run = null; input.live = false; $('court').hidden = true; $('pause').hidden = true; delete document.body.dataset.play; ambience(0); },
    pads(a, b, c, d, e, f) { for (const [k, t] of [['a', a], ['b', b], ['c', c], ['d', d], ['e', e], ['f', f]]) { const e = pad.querySelector(`[data-pad=${k}]`); if (!e) continue; if (e.textContent !== (t || '')) { e.textContent = t || ''; e.setAttribute('aria-label', t || k); } e.hidden = !t; } },
    // Retained for legacy callers; in-match coaching and chance overlays are retired.
    hint() { const el=$('hint');el.textContent='';el.hidden=true; },
    call(t, kind = 'small', sec = 0.8) { const e = $('call'); e.hidden = true; void e.offsetWidth; e.className = kind; e.textContent = t; e.hidden = !t; flash = sec; if (t && /골|득점|실점|점!|점 실점|덩크|블록|선방|3점|승부차기/.test(t)) replay.mark(t); },
    banner(no, name) { $('banner').hidden = !name||!st.showHud; $('sceneNo').textContent = no || ''; $('sceneName').textContent = name || ''; const detail=$('sceneText');detail.textContent='';detail.hidden=true; },
    score(a, b) { $('usScore').textContent = a; $('themScore').textContent = b; },
    clock(t, hot = false) { const e = $('clock'); if (e.textContent !== String(t)) e.textContent = t; e.classList.toggle('hot', hot); },
    /** 승부처의 진행 점. text를 주면 전반·쿼터 이름을 쓴다. */
    pips(list, text) { $('pips').replaceChildren(...(text ? [document.createTextNode(text)] : list.map((c) => { const e = document.createElement('i'); e.className = c; return e; }))); },
    stick() { if (!input.live) return; const p = input.st.stick;
      if (!p) { if (!matchMedia('(pointer:coarse)').matches) return; const x = opt.settings.left ? innerWidth - 58 : 58, y = innerHeight - 66;
        g.globalAlpha = .34; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x,y,input.R,0,Math.PI*2); g.stroke(); g.beginPath(); g.arc(x,y,18,0,Math.PI*2); g.stroke(); g.globalAlpha = 1; return; }
      g.globalAlpha = 0.5; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(p.x, p.y, input.R, 0, 7); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(p.cx, p.cy, 19, 0, 7); g.fill(); g.globalAlpha = 1; },
    begin() { g.setTransform(dpr, 0, 0, dpr, 0, 0); }, state: () => run,
  };
  function size() { const cap = {low: 1, normal: 1.5, high: 2}[st.quality] || 1.5; dpr = Math.min(cap, devicePixelRatio || 1); cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); run.resize(innerWidth, innerHeight, dpr); }
  function frame(ms) {
    raf = requestAnimationFrame(frame); if (!run) return; const elapsed = last ? ms - last : 0; if (last && elapsed < 1000 / st.fps - 1.75) return; const real = elapsed / 1000; last = ms; if (real > 0) { frames.push(real * 1000); if (frames.length > 600) frames.shift(); }
    if (paused) return; const dt = Math.min(0.05, Math.max(0, real)) * pace; if (flash > 0 && (flash -= dt) <= 0) $('call').hidden = true; run.frame(dt); if (run) replay.capture(ms);
  }
  function renderSettings(){
    const pane=$('pauseSettings');pane.replaceChildren();
    const make=(key,label,options,fallback)=>{
      const row=document.createElement('div'),title=document.createElement('strong'),group=document.createElement('div');row.className='pause-setting';group.className='pause-options';title.textContent=label;group.setAttribute('role','group');group.setAttribute('aria-label',label);row.append(title,group);
      for (const [value,text] of options){const b=document.createElement('button');b.type='button';b.textContent=text;b.dataset.screenKey=key;b.dataset.screenValue=String(value);b.setAttribute('aria-pressed',String((opt.settings[key]??fallback)===value));b.onclick=()=>{
         opt.settings={...opt.settings,[key]:value}; saveSettings(opt.settings);document.body.dataset.theme=st.theme;$('pips').hidden=!st.showHud;st.hint();if(!st.showHud)$('banner').hidden=true;if(key==='quality')size();st.begin();run.redraw();last=0;renderSettings();
      };group.append(b);}
      pane.append(row);
    };
    make('theme','테마',[['classic','기본'],['arena','코트 나이트'],['pitch','피치 라이트']],'classic');
    make('hud','상황 표시',[[true,'켜기'],[false,'숨기기']],true);
    if(st.sport==='eleven')make('minimap','미니맵',[[true,'켜기'],[false,'숨기기']],true);
    make('quality','화질',[['low','저화질'],['normal','일반화질'],['high','고화질']],'normal');
    make('fps','목표 프레임',[[30,'30 FPS'],[60,'60 FPS'],[120,'120 FPS']],60);
    make('calm','카메라 효과',[[false,'켜기'],[true,'줄이기']],false);
    const note=document.createElement('p');note.className='pause-settings-note';note.textContent='기기 주사율에 따라 목표 FPS가 제한됩니다.';pane.append(note);
    const reset=document.createElement('button');reset.type='button';reset.className='btn';reset.id='pauseResetScreen';reset.textContent='기본값 복원';reset.onclick=()=>{opt.settings={...opt.settings,theme:'classic',quality:'normal',fps:60,calm:false,hud:true,guide:true,minimap:true};saveSettings(opt.settings);document.body.dataset.theme='classic';$('pips').hidden=false;size();st.begin();run.redraw();last=0;renderSettings();};pane.append(reset);
  }
  $('pauseScreen').onclick=()=>{const e=$('pauseSettings');e.hidden=!e.hidden;$('pauseScreen').setAttribute('aria-expanded',String(!e.hidden));if(!e.hidden)renderSettings();};
  function pause(v) { if (!run) return; paused = v; input.live = !v && run.takes(); $('pause').hidden = !v; if (v) { $('pauseSettings').hidden=true;$('pauseScreen').setAttribute('aria-expanded','false'); if(st.quality==='high')$('pauseNote').textContent=opt.note+(cv.dataset.renderer==='webgl2'?' · 현재 3D 렌더링':' · 현재 기본 렌더링(자동 전환)'); const b=$('pauseReplay'); b.disabled=!replay.available; b.textContent=replay.available?'장면 리플레이':'리플레이 준비 중'; } last = 0; muteFor(v); input.clear(); if (v) $('pauseGo').focus(); }
  $('pauseTactics').onclick = () => {
    if(!run||!paused||typeof opt.onTactics!=='function')return;
    const {onTactics}=opt;
    // Persist the actual safe boundary; never mutate simulation while the tactical editor is open.
    run.leave?.(false); const snapshot=run?.snapshot?.(); muteFor(false); st.close(); onTactics(snapshot);
  };
  $('pauseReplay').onclick = () => { if(replay.available) replay.open(); }; $('pauseBtn').onclick = () => pause(true); $('pauseGo').onclick = () => pause(false); $('pauseOut').onclick = () => { muteFor(false); run.leave?.(false); const { exit } = opt; st.close(); exit(); };
  addEventListener('pagehide',()=>{if(run&&opt?.onTactics)run.leave?.(false);});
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

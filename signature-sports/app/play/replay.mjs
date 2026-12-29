// Actual rendered-frame replay; bounded, session-only, no input/game/save mutation.
const FPS = 8, MAX = 32, WIDTH = 480;
export function createReplay(source) {
  let ring = [], marked = [], title = '', pending = 0, last = -Infinity, modal = null, raf = 0;
  const clear = () => { ring = []; marked = []; title = ''; pending = 0; last = -Infinity; };
  const capture = ms => {
    if (modal || ms - last < 1000 / FPS || !source.width || !source.height) return;
    // Small raster copy of the real game canvas, rather than re-running the rules.
    last = ms;
    const width = Math.min(source.width, WIDTH), height = Math.max(1, Math.round(source.height / source.width * width));
    const cv = document.createElement('canvas'); cv.width = width; cv.height = height;
    const g = cv.getContext('2d', {alpha: false});
    if (!g) return;
    const world=source.dataset?.renderer==='webgl2'?document.getElementById('live3d'):null;
    if(world&&!world.hidden)g.drawImage(world,0,0,width,height);
    g.drawImage(source, 0, 0, width, height);
    ring.push(cv);
    if (ring.length > MAX) ring.shift();
    if (pending > 0) { marked.push(cv); pending--; }
  };
  const mark = t => {
    if (!t) return;
    title = String(t).slice(0, 80);
    marked = ring.slice(-MAX + FPS);
    pending = FPS;
  };
  function open() {
    if (modal) return true;
    const frames = (marked.length > 2 ? marked : ring).slice();
    if (frames.length < 2) return false;
    const shell = document.createElement('div'), box = document.createElement('section'), header = document.createElement('header'), label = document.createElement('strong'), canvas = document.createElement('canvas'), controls = document.createElement('div'), play = document.createElement('button'), close = document.createElement('button');
    shell.setAttribute('role','dialog'); shell.setAttribute('aria-modal','true'); shell.setAttribute('aria-label','실제 경기 리플레이');
    shell.style.cssText='position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:#07101de8;padding:12px;box-sizing:border-box';
    box.style.cssText='max-width:760px;width:100%;background:#151f2b;color:#fff;border:1px solid #8d98a7;padding:12px;box-sizing:border-box';
    header.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:12px;padding-bottom:8px;font-size:16px';
    label.textContent=title||'직전 플레이'; close.textContent='닫기'; close.type='button'; play.type='button'; play.textContent='일시정지';
    close.style.cssText=play.style.cssText='min-height:42px;padding:8px 16px;background:#24354b;color:#fff;border:1px solid #8795a7;border-radius:5px';
    controls.style.cssText='display:flex;justify-content:center;gap:12px;margin-top:8px';
    canvas.style.cssText='display:block;width:100%;max-height:70vh;object-fit:contain;background:#080d14';
    header.append(label,close); controls.append(play); box.append(header,canvas,controls); shell.append(box);
    const prior = document.activeElement;
    document.body.append(shell); modal = shell;
    let active = true, start = 0, frameIndex = 0;
    const draw = i => { const f=frames[i % frames.length]; if(canvas.width!==f.width||canvas.height!==f.height){canvas.width=f.width;canvas.height=f.height;} canvas.getContext('2d').drawImage(f,0,0); };
    const loop = now => { if (!modal) return; if (active) { if (!start) start=now-frameIndex*1000/FPS; frameIndex=Math.floor((now-start)*FPS/1000)%frames.length; draw(frameIndex); } raf=requestAnimationFrame(loop); };
    const onKey = e => { if(e.key==='Escape'){e.stopImmediatePropagation(); e.preventDefault(); finish();} };
    function finish(){cancelAnimationFrame(raf);modal?.remove();modal=null;document.removeEventListener('keydown',onKey,true);prior?.focus?.();}
    close.onclick=finish; play.onclick=()=>{active=!active;start=0;play.textContent=active?'일시정지':'재생';};
    document.addEventListener('keydown',onKey,true); close.focus(); draw(0); raf=requestAnimationFrame(loop); return true;
  }
  return { capture, mark, open, reset: clear, get frames(){return ring.length;}, get available(){return marked.length>2||ring.length>2;} };
}

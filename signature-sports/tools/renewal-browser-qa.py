#!/usr/bin/env python3
"""Browser smoke and reproducible before/after captures for actual app start.
Args: build dir, output dir, browser executable. No copied/mock scene or source changes."""
import argparse, contextlib, functools, http.server, json, pathlib, statistics, threading, time
from playwright.sync_api import sync_playwright
parser=argparse.ArgumentParser()
parser.add_argument('build',type=pathlib.Path)
parser.add_argument('output',type=pathlib.Path)
parser.add_argument('browser')
parser.add_argument('--frames',type=int,default=24)
a=parser.parse_args(); a.output.mkdir(parents=True,exist_ok=True)
class Silent(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Silent,directory=str(a.build)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/?debug&seed=7'
report=[]
def measure(p):
 return p.evaluate("""()=>{const s=window.__game?.courts?.[window.__game.app.sport]?.state?.()?.s;
 const me=s?.off?.[0]??s?.p?.[s.me]; return {phase:document.body.dataset.phase,play:document.body.dataset.play,position:me?{x:me.x,y:me.y}:null, clock:s?.clock, t:s?.t,
 bounds:[...document.querySelectorAll('#pad button, #pauseBtn')].filter(e=>e.getBoundingClientRect().width>0).map(e=>{const r=e.getBoundingClientRect();return {text:e.innerText,width:r.width,height:r.height,left:r.left,top:r.top,right:r.right,bottom:r.bottom};}),viewport:[innerWidth,innerHeight],
 frame:window.__qaFrame.slice(-500)};}""")
def quant(l,p):
 return sorted(l)[min(len(l)-1,int(len(l)*p))] if l else None
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.browser,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
  for label,w,h,touch in [('desktop',1280,800,False),('landscape',844,390,True),('portrait',390,844,True)]:
   for sport in ['five','eleven']:
    case=f'{sport}-{label}'; errors=[]; rec={'sport':sport,'viewport':[w,h],'touch_emulated':touch,'error':None}
    ctx=b.new_context(viewport={'width':w,'height':h},has_touch=touch,is_mobile=touch,device_scale_factor=1)
    p=ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    p.add_init_script("""(()=>{const r=requestAnimationFrame.bind(window);window.__qaFrame=[];window.__qaLatency=[];let last=null,pending=null;
    const pos=()=>{const g=window.__game,raw=g?.courts?.[g.app.sport]?.state?.()?.s,q=raw?.side==='def'?raw?.def?.[0]:raw?.off?.[0]??raw?.p?.[raw.me];return q&&[q.x,q.y]};
    addEventListener('keydown',e=>{if(e.code==='ArrowUp'&&!e.repeat){const p=pos();if(p)pending={a:performance.now(),p};}},true);
    window.requestAnimationFrame=f=>r(t=>{let s=performance.now();f(t);let now=performance.now();window.__qaFrame.push([now-s,last===null?0:t-last]);last=t;
      if(pending){let p=pos(); if(p&&Math.hypot(p[0]-pending.p[0],p[1]-pending.p[1])>.02){window.__qaLatency.push(now-pending.a);pending=null;}}
      if(window.__qaFrame.length>1200)window.__qaFrame.shift();});})()""")
    try:
     p.goto(url);p.locator('[data-act=quick-'+sport+']').wait_for(timeout=15000)
     p.screenshot(path=str(a.output/(case+'-hub.png')))
     p.locator('[data-act=quick-'+sport+']').click();p.wait_for_function("document.body.dataset.phase==='court'")
     p.wait_for_timeout(400)
     p.screenshot(path=str(a.output/(case+'-intro.png')))
     begin=measure(p); p.keyboard.down('ArrowUp');p.wait_for_timeout(450);p.keyboard.up('ArrowUp')
     p.wait_for_timeout(100);after=measure(p); rec['keyboard_move']= {'before':begin['position'],'after':after['position']}
     p.screenshot(path=str(a.output/(case+'-play.png')))
     # Actual session captures over time. Capture during a held direction with a short action.
     if label in ['desktop','landscape'] and a.frames:
      folder=a.output/(case+'-frames');folder.mkdir(exist_ok=True)
      p.keyboard.down('ArrowUp')
      t0=time.monotonic(); frame_times=[]
      for i in range(a.frames):
       if i==8:p.keyboard.up('ArrowUp');p.keyboard.down('ArrowRight')
       if i==12:p.keyboard.up('ArrowRight')
       if i==14:
        pad=p.locator('[data-pad=a]')
        if pad.is_visible():
         box=pad.bounding_box()
         if box:p.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);p.mouse.down()
       if i==18:p.mouse.up()
       p.screenshot(path=str(folder/f'{i:03d}.png'));frame_times.append(round(time.monotonic()-t0,3))
       wait=(i+1)/10-(time.monotonic()-t0)
       if wait>0:time.sleep(wait)
      p.keyboard.up('ArrowRight');p.mouse.up()
      rec['capture_duration']=round(time.monotonic()-t0,3);rec['captured_frames']=a.frames;rec['capture_times']=frame_times
     v=measure(p);rec['controls']=v['bounds'];rec['clip_issues']=[r for r in v['bounds'] if r['left']<-1 or r['top']<-1 or r['right']>w+1 or r['bottom']>h+1]
     frames=v['frame'];times=[x[0] for x in frames[20:] if x[0]>=0];interval=[x[1] for x in frames[20:] if x[1]>0]
     rec['frame_callback_ms']={'n':len(times),'p50':quant(times,.5),'p95':quant(times,.95)}
     rec['raf_interval_ms']={'p50':quant(interval,.5),'p95':quant(interval,.95)}
     p.locator('#pauseBtn').click(timeout=5000);p.locator('#pauseOut').wait_for(timeout=5000)
     p.screenshot(path=str(a.output/(case+'-pause.png')))
     p.locator('#pauseOut').click(timeout=5000);p.wait_for_function("document.body.dataset.phase==='hub'")
     rec['pause_exit']=True
     rec['key_event_to_engine_ms']=p.evaluate('window.__qaLatency')
     # New possession for touch, avoiding test in after/post state.
     if touch:
      p.reload();p.locator('[data-act=quick-'+sport+']').click();p.wait_for_function("document.body.dataset.phase==='court'");p.wait_for_timeout(420)
      cdp=ctx.new_cdp_session(p);rec['touch_before']=measure(p)['position']; sx=int(w*.2);sy=int(h*.67)
      cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':sx,'y':sy,'id':1}]})
      cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':sx+30,'y':sy-45,'id':1}]})
      p.wait_for_timeout(450);cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
      rec['touch_after']=measure(p)['position']
      if rec['touch_before'] and rec['touch_after']:
       rec['touch_delta']=sum((rec['touch_after'][k]-rec['touch_before'][k])**2 for k in ('x','y'))**.5
      p.locator('#pauseBtn').click();p.locator('#pauseOut').click()
     p.reload();p.locator('[data-act=quick-'+sport+']').wait_for(timeout=10000);rec['reload_hub']=True
    except Exception as ex:rec['error']=str(ex)
    rec['console_errors']=errors
    print(case, 'OK' if not rec['error'] and not errors else f'FAIL: {rec["error"]} {errors}',flush=True)
    report.append(rec);ctx.close()
  b.close()
finally:
 server.shutdown()
 (a.output/'browser.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
if any(x['error'] or x['console_errors'] or x.get('clip_issues') for x in report):raise SystemExit(1)

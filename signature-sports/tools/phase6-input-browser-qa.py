"""Actual canonical browser input path, including synthetic standard gamepad device feed."""
import argparse, threading, http.server, functools, json
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('out',type=Path);p.add_argument('chrome');args=p.parse_args()
args.out.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=args.source));threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
 for sport in ['five','eleven']:
  for w,h in [(844,390),(1280,720)]:
   c=browser.new_context(viewport={'width':w,'height':h},has_touch=w<900,is_mobile=w<900,service_workers='block');page=c.new_page();errors=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   # Synthetic standard controller at the exact browser Gamepad API boundary; not real physical hardware.
   page.add_init_script("""window.__padAxes=[0,0,0,0];window.__padButtons=Array(17).fill(false);Object.defineProperty(Navigator.prototype,'getGamepads',{value(){return [{index:0,connected:true,mapping:'standard',axes:window.__padAxes,buttons:window.__padButtons.map(v=>({pressed:v,value:+v}))}]}})""")
   page.goto(f'http://127.0.0.1:{srv.server_port}/?debug=1&seed=7')
   click=lambda k:page.locator(f'[data-act="{k}"]').first.click()
   click('play-'+sport);click('lineup');page.wait_for_timeout(300);click('kick');page.wait_for_selector('#stage:visible')
   page.evaluate("""()=>{let C=window.__game.courts[window.__game.app.sport].cam;const orig=C.screenDir;window.__dirs=[];window.__mapReady=typeof orig==='function';C.screenDir=function(x,y){const d=orig.call(C,x,y);if(Math.hypot(x,y)>.05){window.__dirs.push([x,y,d.x,d.y]);if(window.__dirs.length>1000)window.__dirs.shift();}return d}}""")
   assert page.evaluate('window.__mapReady')
   page.keyboard.press('Space');page.wait_for_timeout(500)
   for _ in range(20):
    if page.evaluate("window.__game.courts[window.__game.app.sport].state()?.s?.phase!=='tip'"):break
    page.keyboard.press('Space');page.wait_for_timeout(160)
   for _ in range(120):
    if page.evaluate("(()=>{let g=window.__game,r=g.courts[g.app.sport].state();return r.state==='play' && r.s.phase==='live' && r.s.t>.4})()"):break
    page.wait_for_timeout(100)
   else:raise AssertionError('live phase timeout')
   page.evaluate('window.__dirs.splice(0)')
   def record():
    z=page.evaluate('window.__dirs.splice(0)')
    assert z and all(abs(x-dy)<1e-9 and abs(y-dx)<1e-9 for x,y,dx,dy in z),(z[:10],errors,page.evaluate("(()=>{let g=window.__game,r=g.courts[g.app.sport].state();return {state:r.state,phase:r.s.phase,time:r.s.t,live:g.stage.input.live,keys:[...g.stage.input.st.keys],touched:g.stage.input.st.touched,aim:g.stage.input.aim()}})()"))
    return z
   page.keyboard.down('ArrowRight');page.wait_for_timeout(320);page.keyboard.up('ArrowRight')
   right=record();assert any(x>.8 and abs(y)<.1 for x,y,dx,dy in right)
   page.keyboard.down('ArrowUp');page.wait_for_timeout(320);page.keyboard.up('ArrowUp')
   up=record();assert any(y<-.8 and abs(x)<.1 for x,y,dx,dy in up)
   # Touch/mouse pointer drag through input channels; do not directly mutate input.st.
   if w<900:
    cd=c.new_cdp_session(page);x,y=w*.22,h*.60
    cd.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':1}]})
    for i in range(1,7):cd.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x+7*i,'y':y,'id':1}]})
    page.wait_for_timeout(320);cd.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});cd.detach()
   else:
    page.mouse.move(w*.22,h*.60);page.mouse.down();page.mouse.move(w*.22+42,h*.60,steps=6);page.wait_for_timeout(320);page.mouse.up()
   touch=record();assert any(x>.5 and abs(y)<.1 for x,y,dx,dy in touch)
   page.evaluate("window.__padAxes=[-.85,0,0,0]");page.wait_for_timeout(320);page.evaluate("window.__padAxes=[0,0,0,0]")
   pad=record();assert any(x<-.5 and abs(y)<.1 for x,y,dx,dy in pad)
   page.wait_for_timeout(120);assert page.evaluate("window.__game.stage.input.aim().every(v=>Math.abs(v)<.001)")
   page.evaluate("window.__padAxes=[-.85,0,0,0]");page.keyboard.down('ArrowRight');page.wait_for_timeout(160)
   assert page.evaluate("window.__game.stage.input.aim()[0]>.95");page.keyboard.up('ArrowRight')
   page.locator('#pauseBtn').click();page.locator('#pauseGo').click()
   assert page.evaluate("window.__game.stage.input.aim().every(v=>Math.abs(v)<.001)")
   page.evaluate("window.__padAxes=[0,0,0,0]");page.wait_for_timeout(120)
   page.evaluate("window.__padAxes=[.85,0,0,0]");page.wait_for_timeout(100)
   assert page.evaluate("window.__game.stage.input.aim()[0]>.5")
   page.evaluate("window.__padAxes=[0,0,0,0]")
   page.screenshot(path=str(args.out/f'{sport}-{w}-input.png'))
   assert not errors,errors
   print(json.dumps({'sport':sport,'viewport':[w,h],'keyboard_right':len(right),'keyboard_up':len(up),'pointer':len(touch),'gamepad':len(pad),'errors':errors}),flush=True)
   c.close()
 browser.close()

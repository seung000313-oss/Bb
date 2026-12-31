#!/usr/bin/env python3
"""Real manager roster view and profile checks without touching user saves."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[1]
out=root/'pitcher-review-shots';out.mkdir(exist_ok=True)
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(root)));Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/index.html'
click="""a=>{let r=document.querySelector('#managerHost').shadowRoot,b=[...r.querySelectorAll('[data-act]')].find(q=>q.dataset.act===a);if(!b||b.disabled)throw Error('missing '+a);b.click()}"""
first="""a=>{let r=document.querySelector('#managerHost').shadowRoot,b=[...r.querySelectorAll('[data-act]')].find(q=>q.dataset.act.startsWith(a)&&!q.disabled);if(!b)throw Error('missing '+a);b.click()}"""
present="""a=>!!document.querySelector('#managerHost').shadowRoot.querySelector('[data-act="'+a+'"]')"""
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ.get('BB_CHROME','/tmp/nine-headless/chrome-headless-shell-linux64/chrome-headless-shell'),args=['--disable-dev-shm-usage','--no-sandbox','--disable-gpu'])
  for w,h in [(1280,800),(1024,768),(844,390),(390,844),(320,640)]:
   ctx=b.new_context(viewport={'width':w,'height':h},has_touch=w!=1280,service_workers='block')
   ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith('http://127.0.0.1:') else route.abort())
   page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.add_init_script("try{localStorage.setItem('dny_opening_entry',JSON.stringify('auto'))}catch(e){}")
   page.goto(url,wait_until='domcontentloaded')
   page.wait_for_function("window.ManagerMode && document.querySelector('#stMg')")
   page.evaluate("()=>document.querySelector('#stMg').click()")
   page.evaluate(click,'pick:c02')
   page.evaluate(click,'tab:home')
   while page.evaluate(present,'cday'):page.evaluate(click,'cday')
   page.evaluate(click,'fill');page.evaluate(click,'open')
   page.evaluate(click,'tab:roster');page.evaluate(click,'ros:pit')
   results=page.evaluate("""()=>{const r=document.querySelector('#managerHost').shadowRoot,w=r.querySelector('.mg-pitch-workspace'),p=r.querySelector('.mg-pitch-board'),l=r.querySelector('.mg-roster-list');return {slots:p.children.length,active:p.querySelectorAll('button:not(:disabled)').length,depth:r.querySelectorAll('[data-act^="pit-depth:"]').length,side:l.querySelectorAll('[data-act^="pl:"]').length,next:p.querySelectorAll('.next').length,columns:getComputedStyle(w).gridTemplateColumns,sideLeft:l.getBoundingClientRect().left,depthLeft:p.getBoundingClientRect().left,overflow:document.querySelector('#managerHost').scrollWidth-document.querySelector('#managerHost').clientWidth}}""")
   assert results['slots']==5 and results['active']>=1 and results['depth']==results['side'] and results['side']>5,results
   assert results['overflow']<=1,results
   if w>=1024 or (w>=720 and h<481):assert results['sideLeft']>results['depthLeft'],results
   name=page.locator('.mg-roster-players .mg-name b').first.inner_text()
   search=page.locator('.mg-pitch-search');search.fill(name)
   visible=page.locator('.mg-roster-players .mg-prow:visible').count();assert visible>=1 and visible<results['side']
   search.fill('not-a-player-zzzz');assert page.locator('.mg-roster-players .mg-prow:visible').count()==0
   search.fill('');assert page.locator('.mg-roster-players .mg-prow:visible').count()==results['side']
   page.locator('.mg-pitch-search').evaluate('el=>el.blur()')
   page.evaluate("()=>{document.querySelector('#managerHost').scrollTop=0;window.scrollTo(0,0)}")
   page.wait_for_timeout(150)
   page.screenshot(path=str(out/f'{w}x{h}-pitcher-top.png'))
   page.locator('.mg-pitch-depth-grid').evaluate("el=>el.scrollIntoView({block:'start'})")
   page.wait_for_timeout(150)
   page.screenshot(path=str(out/f'{w}x{h}-pitcher-depth.png'))
   page.evaluate(first,'pit-rot:')
   assert page.locator('.mg-sheet').count()>=1
   page.evaluate(click,'close')
   page.evaluate(first,'pit-depth:')
   assert page.locator('.mg-sheet').count()>=1
   page.evaluate(click,'close')
   page.evaluate(click,'ros:training')
   assert page.locator('[data-act^="training:"]').count()>0
   page.evaluate(click,'ros:pit')
   page.evaluate(click,'tab:home');page.evaluate(click,'tac:staff')
   assert page.locator('[data-act^="rot:"]').count()>0
   assert not errors,errors
   print(w,h,results,'profiles/rotation/training OK',flush=True)
   ctx.close()
  b.close()
finally:server.shutdown()

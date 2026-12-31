#!/usr/bin/env python3
"""Compare exact same saved season in old/new manager presentation."""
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
  shared=None
  exact='return Number.isFinite(raw) ? Math.round(Math.min(99,30+0.7*raw)) : null;'
  bundle=(root/'assets/manager.js').read_text();assert exact in bundle
  old=bundle.replace(exact,'return Number.isFinite(raw) ? Math.round(raw) : null;',1)
  saveKey='dny-manager:save'
  for w,h in [(1280,800),(390,844)]:
   results={}
   for mode in ['before','after']:
    ctx=b.new_context(viewport={'width':w,'height':h},has_touch=w!=1280,service_workers='block')
    def route(r):
     if not r.request.url.startswith('http://127.0.0.1:'):r.abort()
     elif mode=='before' and '/assets/manager.js' in r.request.url:r.fulfill(status=200,body=old,content_type='application/javascript')
     else:r.continue_()
    ctx.route('**/*',route)
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("try{localStorage.setItem('dny_opening_entry',JSON.stringify('auto'))}catch(e){}")
    if shared:
     import json
     page.add_init_script("localStorage.setItem("+json.dumps(saveKey)+","+json.dumps(shared)+")")
    page.goto(url,wait_until='domcontentloaded');page.wait_for_function("window.ManagerMode && document.querySelector('#stMg')")
    page.evaluate("()=>document.querySelector('#stMg').click()")
    if shared is None:
     page.evaluate(click,'pick:c02');page.evaluate(click,'tab:home')
     while page.evaluate(present,'cday'):page.evaluate(click,'cday')
     page.evaluate(click,'fill');page.evaluate(click,'open')
     shared=page.evaluate("localStorage.getItem('dny-manager:save')");assert shared
    page.evaluate(click,'tab:roster');page.evaluate(click,'ros:pit')
    rows=page.locator('.mg-roster-players .mg-prow').evaluate_all("""els=>els.map(e=>[e.dataset.act,e.querySelector('.mg-name b').textContent,e.querySelector('.mg-ovr b').textContent])""")
    assert len(rows)==len(set(r[0] for r in rows))
    page.evaluate("()=>document.querySelector('#managerHost').scrollTop=0")
    page.evaluate("()=>document.querySelector('#managerHost').shadowRoot.activeElement?.blur()")
    page.wait_for_timeout(180);page.screenshot(path=str(out/f'{w}x{h}-rating-{mode}.png'))
    page.locator('.mg-pitch-depth-grid').evaluate("el=>{const host=document.querySelector('#managerHost');host.scrollTop+=el.getBoundingClientRect().top-100}")
    page.wait_for_timeout(180);page.screenshot(path=str(out/f'{w}x{h}-depth-{mode}.png'))
    page.evaluate("()=>document.querySelector('#managerHost').scrollTop=0")
    display=page.locator('.mg-pitch-board .mg-pitch-meta b').all_text_contents()
    page.evaluate(first,'pit-rot:')
    panel=page.locator('.sig-profile')
    scores=panel.locator('.sp-score').all_text_contents()
    stats=panel.locator('.sp-stat b').all_text_contents()
    rank=panel.locator('.sp-ratings .sp-note').all_text_contents()
    page.wait_for_timeout(180);page.screenshot(path=str(out/f'{w}x{h}-profile-{mode}.png'))
    page.evaluate(click,'close')
    finalsave=page.evaluate("localStorage.getItem('dny-manager:save')")
    assert finalsave==shared,(mode,'save mutation')
    results[mode]={'rows':rows,'display':display,'scores':scores,'stats':stats,'rank':rank}
    print(w,h,mode,display,scores,rank,flush=True);assert not errors,errors
    ctx.close()
   x,y=results['before'],results['after'];assert [r[:2] for r in x['rows']]==[r[:2] for r in y['rows']];assert x['stats']==y['stats'];assert x['rank']==y['rank']
   assert all(abs(int(b2)-round(min(99,30+.7*int(b1))))<=1 for b1,b2 in zip(x['display'],y['display']))
   assert all(abs(int(b2[2])-round(min(99,30+.7*int(b1[2]))))<=1 for b1,b2 in zip(x['rows'],y['rows']))
   assert any(a!=z for a,z in zip(x['scores'],y['scores']))
   print(w,h,'same roster ids/order, raw save, detailed stats and ranks; scaled displayed rating verified',flush=True)
  b.close()
finally:server.shutdown()

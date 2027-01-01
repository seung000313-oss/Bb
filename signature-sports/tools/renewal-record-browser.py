#!/usr/bin/env python3
"""Capture actual browser frames via CDP screencast, with same deterministic seed and timed keyboard input."""
import argparse,base64,functools,http.server,json,pathlib,threading,time
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('dist');p.add_argument('out',type=pathlib.Path);p.add_argument('browser');a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class Silent(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*x): pass
sv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Silent,directory=a.dist));threading.Thread(target=sv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{sv.server_port}/?debug&seed=7';report=[]
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.browser,args=['--no-sandbox','--disable-dev-shm-usage'])
  for sport in ['five','eleven']:
   ctx=b.new_context(viewport={'width':844,'height':390},has_touch=True,is_mobile=True,device_scale_factor=1)
   pg=ctx.new_page();events=[];errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
   pg.goto(url);pg.locator(f'[data-act=quick-{sport}]').click();pg.wait_for_function("document.body.dataset.phase==='court'");pg.wait_for_timeout(400)
   # Start from real user entry, no game state modifications.
   # The screencast event timestamp aligns the presented browser frames on a common time axis.
   cdp=ctx.new_cdp_session(pg); seq=[]; active=[True]
   def onframe(e):
    if active[0]:seq.append((e.get('metadata',{}).get('timestamp'),e['data']))
    cdp.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
   cdp.on('Page.screencastFrame',onframe);cdp.send('Page.startScreencast',{'format':'jpeg','quality':85,'maxWidth':844,'maxHeight':390,'everyNthFrame':2})
   pg.wait_for_timeout(100)
   pg.keyboard.down('ArrowUp');events.append([time.time(),'up_down']);pg.wait_for_timeout(800);pg.keyboard.up('ArrowUp');pg.keyboard.down('ArrowRight');events.append([time.time(),'right_down']);pg.wait_for_timeout(400);pg.keyboard.up('ArrowRight');events.append([time.time(),'right_up']);pg.wait_for_timeout(200);pg.keyboard.down('Space');events.append([time.time(),'shoot_down']);pg.wait_for_timeout(400);pg.keyboard.up('Space');events.append([time.time(),'shoot_up']);pg.wait_for_timeout(600)
   active[0]=False;cdp.send('Page.stopScreencast');pg.screenshot(path=str(a.out/(sport+'-final-frame.png')))
   folder=a.out/sport;folder.mkdir(exist_ok=True);manifest=[]
   for i,(stamp,blob) in enumerate(seq):
    filename=f'{i:03d}.jpg';(folder/filename).write_bytes(base64.b64decode(blob));manifest.append({'file':filename,'t':stamp})
   (folder/'manifest.json').write_text(json.dumps({'frames':manifest,'events':events},indent=2))
   assert len(seq)>8,(sport,len(seq));assert not errors,errors
   print(sport,len(seq),seq[0][0],seq[-1][0],flush=True);report.append({'sport':sport,'frames':len(seq),'errors':errors});ctx.close()
  b.close()
finally:
 sv.shutdown();(a.out/'record.json').write_text(json.dumps(report,indent=2))

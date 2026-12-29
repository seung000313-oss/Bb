#!/usr/bin/env python3
"""Capture actual browser frames via CDP screencast, with same deterministic seed and timed keyboard input."""
import argparse,base64,functools,http.server,json,pathlib,threading,time
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('dist');p.add_argument('out',type=pathlib.Path);p.add_argument('browser');p.add_argument('--pace',type=int,choices=[1,4],default=4);p.add_argument('--loops',type=int,default=6);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class Silent(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*x): pass
sv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Silent,directory=a.dist));threading.Thread(target=sv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{sv.server_port}/?debug&seed=7&pace={a.pace}';report=[]
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.browser,args=['--no-sandbox','--disable-dev-shm-usage'])
  for sport in ['five','eleven']:
   ctx=b.new_context(viewport={'width':844,'height':390},has_touch=True,is_mobile=True,device_scale_factor=1)
   pg=ctx.new_page();events=[];errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
   pg.goto(url);pg.locator(f'[data-act=play-{sport}]').click();pg.locator('[data-act=lineup]').click();pg.wait_for_timeout(450);pg.locator('[data-act=kick]').click();
   for _ in range(150):
    if pg.evaluate('document.body.dataset.phase')=='court':break
    pg.wait_for_timeout(100)
   else:raise AssertionError('court not reached')
   pg.wait_for_timeout(400)
   # Start from real user entry, no game state modifications.
   # The screencast event timestamp aligns the presented browser frames on a common time axis.
   cdp=ctx.new_cdp_session(pg); seq=[]; active=[True]
   def onframe(e):
    if active[0]:seq.append((e.get('metadata',{}).get('timestamp'),e['data']))
    cdp.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
   cdp.on('Page.screencastFrame',onframe);cdp.send('Page.startScreencast',{'format':'jpeg','quality':85,'maxWidth':844,'maxHeight':390,'everyNthFrame':3})
   pg.wait_for_timeout(100)
   # Repeated identical actual controls at fourfold debug playback.
   # State snapshots prove the chosen game branch, and are not used to mutate gameplay.
   samples=[]
   def sample():
    samples.append(pg.evaluate("""()=>{const G=window.__game,g=G.courts[G.app.sport].state(),s=g.s;return {t:s.t,phase:s.phase,side:s.side,attackTeam:s.attackTeam??null,fullCourt:s.fullCourt??null,tip:s.tip?{stage:s.tip.stage,winnerTeam:s.tip.winnerTeam,ball:s.tip.ball}:null,wall:s.wall?{ids:s.wall.ids,release:s.wall.release}:null,clock:s.clock,turn:g.game.turn,positions:(s.p??[...s.off,...s.def]).map(p=>[p.x,p.y]),handHeld:s.ball?.handHeld??false,gkActions:s.p?.filter(p=>p.action?.kind?.startsWith('gk')).map(p=>p.action.kind)??[]}}"""))
   for i in range(a.loops):
    pg.keyboard.down('ArrowUp');events.append([time.time(),'up_down']);pg.wait_for_timeout(800);pg.keyboard.up('ArrowUp');sample()
    pg.keyboard.down('ArrowRight');events.append([time.time(),'right_down']);pg.wait_for_timeout(400);pg.keyboard.up('ArrowRight');sample()
    pg.keyboard.press('KeyX');pg.keyboard.down('Space');events.append([time.time(),'shoot_down']);pg.wait_for_timeout(300);pg.keyboard.up('Space');sample()
    pg.wait_for_timeout(200)
   active[0]=False;cdp.send('Page.stopScreencast');pg.screenshot(path=str(a.out/(sport+'-final-frame.png')))
   folder=a.out/sport;folder.mkdir(exist_ok=True);manifest=[]
   for i,(stamp,blob) in enumerate(seq):
    filename=f'{i:03d}.jpg';(folder/filename).write_bytes(base64.b64decode(blob));manifest.append({'file':filename,'t':stamp})
   (folder/'manifest.json').write_text(json.dumps({'frames':manifest,'events':events,'states':samples,'pace':a.pace},indent=2))
   assert len(seq)>40,(sport,len(seq));assert not errors,errors
   print(sport,len(seq),seq[0][0],seq[-1][0],flush=True);report.append({'sport':sport,'frames':len(seq),'errors':errors});ctx.close()
  b.close()
finally:
 sv.shutdown();(a.out/'record.json').write_text(json.dumps(report,indent=2))

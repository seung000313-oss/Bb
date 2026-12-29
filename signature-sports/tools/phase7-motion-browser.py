#!/usr/bin/env python3
"""Actual user-facing quick practice game, same seeded teams and controlled key sequence. No state injection."""
import argparse,base64,functools,http.server,json,pathlib,threading,time
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('repo');p.add_argument('out',type=pathlib.Path);p.add_argument('browser');p.add_argument('--quality',choices=['normal','high'],default='normal');p.add_argument('--record',action='store_true');p.add_argument('--canvas-record',action='store_true');p.add_argument('--viewport',choices=['desktop','mobile'],default='mobile');a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*x):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=a.repo));threading.Thread(target=srv.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{srv.server_port}/sports/?debug&seed=7&gpu=keep';report=[]
SNAP='''()=>{const G=window.__game,sport=G.app.sport,d=G.courts[sport],g=d.state(),s=g.s;let p=sport==='five'?(s.side==='off'?s.off[0]:s.def[0]):s.p[s.me];return {phase:s.phase,side:s.side??null,t:s.t,clock:s.clock,turn:g.game.turn??g.game.log?.length,player:{key:p.key??p.id,name:p.name,x:p.x,y:p.y,vx:p.vx,vy:p.vy,action:p.action?.kind??null,dir:p.dir,ratings:p.r},actionState:p.action?{...p.action}:null,renderer:{...document.querySelector('#stage').dataset},camera:{side:d.cam.c.side,angle:Math.atan2(d.cam.c.sin,d.cam.c.cos)*180/Math.PI},aim:G.stage.input.aim(),ball:s.ball?{x:s.ball.x,y:s.ball.y,z:s.ball.z,kind:s.ball.kind,owner:s.ball.owner}:null,score:g.game.score??g.game.stat?.map(x=>x.goals)}}'''
def run(b,sport):
 w,h=(844,390) if a.viewport=='mobile' else (1280,720);c=b.new_context(viewport={'width':w,'height':h},has_touch=w<900,is_mobile=w<900,device_scale_factor=1,service_workers='block');pg=c.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)));r={'sport':sport,'quality':a.quality,'viewport':a.viewport};
 if a.canvas_record:
  pg.add_init_script("""(()=>{const raf=window.requestAnimationFrame.bind(window);window.__canvasTrace=[];window.__captureCanvas=false;let last=-1000;window.requestAnimationFrame=f=>raf(t=>{f(t);if(!window.__captureCanvas||t-last<100||document.body?.dataset.phase!=='court')return;try{const cv=document.querySelector('#stage');if(!cv||cv.dataset.renderer!=='canvas2d')return;last=t;const G=window.__game,g=G.courts[G.app.sport].state(),s=g.s,p=G.app.sport==='five'?(s.side==='off'?s.off[0]:s.def[0]):s.p[s.me];window.__canvasTrace.push({t:t/1000,blob:cv.toDataURL('image/jpeg',.83).split(',')[1],gameT:s.t,phase:s.phase,x:p.x,y:p.y,vx:p.vx,vy:p.vy,action:p.action?.kind??null,motion:{...cv.dataset}})}catch(e){window.__canvasCaptureError=String(e)}})})()""")

 def snap():return pg.evaluate(SNAP)
 try:
  pg.goto(base);r['build']=pg.locator('html').get_attribute('data-build');pg.locator('[data-act=settings]').click();pg.locator('[data-act=quality-'+a.quality+']').click();pg.locator('[data-act=back]').click();pg.locator('[data-act=quick-'+sport+']').click();pg.locator('body[data-phase=court]').wait_for(timeout=30000);pg.wait_for_timeout(200)
  # Start genuine quick-practice mode, not a synthetic renderer. Sample actual action state at checkpoints.
  seq=[];cdp=None;active=[True]
  if a.record:
   cdp=c.new_cdp_session(pg)
   def frame(e):
    if active[0]:seq.append((e.get('metadata',{}).get('timestamp'),e['data']))
    cdp.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
   cdp.on('Page.screencastFrame',frame);cdp.send('Page.startScreencast',{'format':'jpeg','quality':84,'maxWidth':w,'maxHeight':h,'everyNthFrame':2})
  trace=[]
  def sample(label):trace.append({'label':label,'stamp':time.time(),**snap()})
  if a.canvas_record:pg.evaluate('window.__captureCanvas=true')
  sample('initial');pg.keyboard.down('ArrowRight');pg.wait_for_timeout(900);sample('run-right');pg.keyboard.press('KeyX' if sport=='five' else 'KeyC');pg.wait_for_timeout(120);sample('early-skill');pg.keyboard.up('ArrowRight');pg.wait_for_timeout(550);sample('release-stop');pg.keyboard.down('ArrowUp');pg.wait_for_timeout(700);sample('turn-up');
  pg.keyboard.press('KeyX' if sport=='five' else 'KeyC');pg.wait_for_timeout(120);sample('skill-trigger');pg.wait_for_timeout(220);sample('skill-mid');pg.keyboard.up('ArrowUp');pg.wait_for_timeout(350);sample('skill-recovery');
  pg.keyboard.down('ArrowLeft');pg.wait_for_timeout(900);sample('run-left');pg.keyboard.up('ArrowLeft');pg.wait_for_timeout(600);sample('stop-left');pg.keyboard.down('ArrowDown');pg.wait_for_timeout(550);pg.keyboard.press('KeyX' if sport=='five' else 'KeyC');pg.wait_for_timeout(130);sample('skill2');pg.keyboard.up('ArrowDown');pg.wait_for_timeout(350);sample('final');
  if a.canvas_record:
   pg.evaluate('window.__captureCanvas=false');raw=pg.evaluate('window.__canvasTrace');r['canvasCaptureError']=pg.evaluate('window.__canvasCaptureError??null');folder=a.out/sport;folder.mkdir(exist_ok=True);manifest=[]
   for i,v in enumerate(raw):
    fn=f'{i:04d}.jpg';(folder/fn).write_bytes(base64.b64decode(v.pop('blob')));manifest.append({'file':fn,**v})
   (folder/'manifest.json').write_text(json.dumps({'frames':manifest,'source':'live Canvas court, no DOM HUD'},indent=2));r['capture_frames']=len(raw);r['unique_capture_frames']=len({(v['gameT'],v['x'],v['y'],v['action']) for v in raw});assert len(raw)>10,'too few actual canvas frames'
  elif cdp:
   active[0]=False;cdp.send('Page.stopScreencast');cdp.detach();folder=a.out/sport;folder.mkdir(exist_ok=True);manifest=[]
   for i,(t,blob) in enumerate(seq):fn=f'{i:04d}.jpg';(folder/fn).write_bytes(base64.b64decode(blob));manifest.append({'file':fn,'t':t})
   (folder/'manifest.json').write_text(json.dumps({'frames':manifest},indent=2));r['capture_frames']=len(seq);r['unique_capture_frames']=len(set(blob for _,blob in seq));ifile=a.out/(sport+'-last.jpg')
   if seq:ifile.write_bytes(base64.b64decode(seq[-1][1]))
  else:pg.screenshot(path=str(a.out/(sport+'-last.png')),timeout=20000)
  r['trace']=trace;r['actual_skill_states']=[x['player']['action'] for x in trace if x['player']['action']];r['actual_movement']=len({(x['player']['x'],x['player']['y']) for x in trace})>2;assert r['actual_movement'];r['side_camera']=all(x['camera']['side'] for x in trace);assert r['side_camera'];r['observed_backends']=sorted({x['renderer'].get('renderBackend',x['renderer'].get('renderer','unknown')) for x in trace});
  if a.quality=='high':assert 'three-r187' in r['observed_backends'],r['observed_backends']
 except Exception as e:r['failure']=str(e)
 finally:r['errors']=errors;report.append(r);print(json.dumps({k:v for k,v in r.items() if k!='trace'},ensure_ascii=False),flush=True);c.close()
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.browser,args=['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  for sport in ['five','eleven']:run(b,sport)
  b.close()
finally:srv.shutdown();(a.out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
if any(r.get('failure') or r['errors'] for r in report):raise SystemExit(1)

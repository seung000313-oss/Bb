#!/usr/bin/env python3
"""Independent real sports page / shared vendor QA. No production writes or external requests."""
import argparse,base64,functools,http.server,json,pathlib,threading,time
from playwright.sync_api import sync_playwright
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('repo');p.add_argument('out',type=pathlib.Path);p.add_argument('browser');p.add_argument('--baseline',action='store_true');p.add_argument('--viewport',choices=['all','landscape','portrait','desktop'],default='all');p.add_argument('--sport',choices=['all','five','eleven'],default='all');p.add_argument('--only',choices=['all','high','vendor-missing','no-webgl','normal','low','adaptive'],default='all');a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*x):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=a.repo));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}/sports/?debug&seed=7&gpu=keep';report=[]
def click(p,k):p.locator(f'[data-act="{k}"]').click(timeout=15000)
def snap(p):
 return p.evaluate("""()=>{let G=window.__game,g=G.courts[G.app.sport].state(),s=g.s;return {stage:{...document.querySelector('#stage').dataset},layers:[...document.querySelectorAll('#court canvas')].map(e=>({id:e.id,width:e.width,height:e.height,hidden:e.hidden,dataset:{...e.dataset}})),t:s.t,phase:s.phase,turn:g.game.turn,clock:s.clock,positions:(s.p??[...s.off,...s.def]).map(q=>[q.x,q.y]),score:g.game.score??g.game.stat?.map(x=>x.goals),attackTeam:s.attackTeam??null,ball:s.ball?{x:s.ball.x,y:s.ball.y,z:s.ball.z}:null,frames:G.stage.frames.slice(-30)}}""")
def wait(p,f,seconds=15):
 end=time.monotonic()+seconds
 while time.monotonic()<end:
  value=f();
  if value:return value
  p.wait_for_timeout(100)
 raise AssertionError('timed out')
def cap(c,p,name):
 d=c.new_cdp_session(p)
 try:blob=d.send('Page.captureScreenshot',{'format':'png','fromSurface':True,'captureBeyondViewport':False})['data']
 finally:d.detach()
 target=a.out/(name+'.png');target.write_bytes(base64.b64decode(blob));im=Image.open(target).convert('RGB');w,h=im.size
 return len({(r//8,g//8,b//8) for r,g,b in im.crop((w//6,h//6,w*5//6,h*5//6)).getdata()})
def run(browser,sport,size,case):
 name=f'{sport}-{size[0]}x{size[1]}-{case}';c=browser.new_context(viewport={'width':size[0],'height':size[1]},has_touch=size[0]<900,is_mobile=size[0]<900,device_scale_factor=1,service_workers='block');page=c.new_page();errors=[];console=[];failed=[];resources=[];external=[];r={'case':name}
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda e:console.append(e.text) if e.type=='error' else None);page.on('requestfailed',lambda q:failed.append(q.url));page.on('response',lambda s:resources.append((s.url.split('?',1)[0],s.status)))
 def intercept(route):
  u=route.request.url
  if not u.startswith(f'http://127.0.0.1:{srv.server_port}/'):
   external.append(u);route.abort();return
  if case=='vendor-missing' and any(x in u for x in ('/engine/vendor/three.module.js','/engine/vendor/three.core.js')):route.abort();return
  route.continue_()
 page.route('**/*',intercept)
 try:
  quality=case if case in ('low','normal') else 'high';page.goto(base.replace('&gpu=keep','') if case=='adaptive' else base);r['build']=page.locator('html').get_attribute('data-build');click(page,'settings');click(page,'quality-'+quality);click(page,'back');click(page,'play-'+sport);click(page,'lineup');page.wait_for_timeout(450);click(page,'kick');wait(page,lambda:page.evaluate("document.body.dataset.phase==='court'"));page.wait_for_timeout(600)
  # Runtime is observed via actual debug-visible game state. No mutation or synthetic gameplay.
  if sport=='five':
   deadline=time.monotonic()+15
   while time.monotonic()<deadline and snap(page)['phase']=='tip':page.keyboard.press('Space');page.wait_for_timeout(180)
   wait(page,lambda:snap(page)['phase']!='tip' and snap(page)['turn']>=1)
  if case=='high' and not a.baseline:wait(page,lambda:snap(page)['stage'].get('renderBackend')=='three-r187',30)
  r['initial']=snap(page);r['actual_camera']=page.evaluate("""()=>{const G=window.__game,m=G.courts[G.app.sport].cam,c=m.c,x=c.trackX??c.tx,y=c.trackY??c.ty,a=m.at(x,y),b=m.at(x,y+1),d=m.at(x+1,y);return {angle:Math.atan2(c.sin,c.cos)*180/Math.PI,side:c.side,eye:[c.ex,c.ey,c.ez],track:[x,y],longAxis:[b[0]-a[0],b[1]-a[1]],crossAxis:[d[0]-a[0],d[1]-a[1]],right:m.screenDir(1,0),up:m.screenDir(0,-1)}}""");v=r['actual_camera'];assert v['side'] and v['angle']<=35 and v['longAxis'][0]>0 and abs(v['longAxis'][1])<1e-5 and v['crossAxis'][1]>0 and abs(v['crossAxis'][0])<1e-5,v;page.keyboard.down('ArrowUp');page.wait_for_timeout(700);page.keyboard.up('ArrowUp');page.keyboard.down('ArrowRight');page.wait_for_timeout(400);page.keyboard.up('ArrowRight');page.keyboard.press('KeyX');page.keyboard.press('Space');page.wait_for_timeout(500);r['after']=snap(page)
  assert r['initial']['positions']!=r['after']['positions'],'real players static during input';r['phase_clock_changed']=r['initial']['t']!=r['after']['t'] or r['initial']['turn']!=r['after']['turn'] or r['initial']['phase']!=r['after']['phase'];r['actual_actor_displacement']=max(((x[0]-y[0])**2+(x[1]-y[1])**2)**.5 for x,y in zip(r['initial']['positions'],r['after']['positions']));assert r['actual_actor_displacement']>.01,'real simulation static'
  r['rgb_bins']=cap(c,page,name+'-court');assert r['rgb_bins']>30,'blank court'
  r['initial_shared_vendor_responses']=[(u,s) for u,s in resources if '/engine/vendor/' in u]
  meta=r['after']['stage']
  expected='canvas2d' if case in ('no-webgl','normal','low') else 'webgl2'
  if case=='adaptive':assert meta.get('renderer')=='webgl2' or meta.get('rendererFallback') in ('performance','unavailable','yes'),meta;expected=meta.get('renderer')
  assert meta.get('renderer')==expected,meta
  layers=[z for z in r['after']['layers'] if z['id']=='live3d'];assert len(layers)<=1,layers
  if expected=='webgl2':assert len(layers)==1 and not layers[0]['hidden'] and layers[0]['width']>100 and layers[0]['height']>100,layers
  else:assert not layers or layers[0]['hidden'],layers
  if case=='high' and not a.baseline:
   assert meta.get('renderBackend')=='three-r187' and meta.get('threeRevision')=='187',meta
   assert any('/engine/vendor/three.module.js' in u and status==200 for u,status in r['initial_shared_vendor_responses']),r['initial_shared_vendor_responses']
   assert any('/engine/vendor/three.core.js' in u and status==200 for u,status in r['initial_shared_vendor_responses']),r['initial_shared_vendor_responses']
  if case=='vendor-missing':assert meta.get('renderBackend')=='custom-webgl2',meta
  if case in ('normal','low'):assert not r['initial_shared_vendor_responses'],r['initial_shared_vendor_responses']
  if case=='high' and not a.baseline:
   r['three_revision']=page.evaluate("""async()=>{const m=await import('/engine/vendor/three.module.js');return m.REVISION}""");assert r['three_revision']=='187',r['three_revision']
  # Pause and switch between normal/high without a game-step: renderer should not affect stored state.
  page.locator('#pauseBtn').click();before=snap(page);page.locator('#pauseScreen').click();pane=page.locator('#pauseSettings');pane.wait_for()
  def setopt(key,value):pane.locator(f'[data-screen-key="{key}"][data-screen-value="{value}"]').click()
  setopt('quality','low');low=snap(page);setopt('quality','normal');normal=snap(page);setopt('quality','high');page.wait_for_timeout(600);high=snap(page)
  for z in [low,normal,high]:
   for key in ['t','turn','clock','positions','score','ball','attackTeam']:assert before[key]==z[key],('quality mutated game',key,before[key],z[key])
  assert low['stage'].get('renderer')=='canvas2d',low['stage'];assert normal['stage'].get('renderer')=='canvas2d',normal['stage'];r['paused_modes']={k:z['stage'] for k,z in [('low',low),('normal',normal),('high',high)]};r['invariant']=True
  setopt('fps','120');assert page.evaluate("JSON.parse(localStorage.getItem('signature-sports:save')).settings.fps")==120
  r['fps120_setting']=True;page.locator('#pauseGo').click();page.wait_for_timeout(350);r['resumed']=snap(page);assert r['resumed']['t']!=before['t'] or r['resumed']['turn']!=before['turn']
  r['final_shared_vendor_responses']=[(u,s) for u,s in resources if '/engine/vendor/' in u]
 except Exception as e:r['failure']=str(e)
 finally:
  r['page_errors']=errors;r['console_errors']=console;r['failed_requests']=failed;r['external_blocked']=external;r['shared_vendor_responses']=[(u,s) for u,s in resources if '/engine/vendor/' in u];report.append(r);print(json.dumps({k:v for k,v in r.items() if k not in ['initial','after','resumed']},ensure_ascii=False),flush=True);c.close()
try:
 with sync_playwright() as pw:
  cases=(['high'] if a.baseline else ['high','vendor-missing','no-webgl','normal']) if a.only=='all' else [a.only]
  for case in cases:
   browser=pw.chromium.launch(executable_path=a.browser,args=['--no-sandbox','--disable-dev-shm-usage']+(['--disable-webgl'] if case=='no-webgl' else ['--use-angle=swiftshader','--enable-unsafe-swiftshader']))
   for sport in (['five','eleven'] if a.sport=='all' else [a.sport]):
    for size in ({'landscape':[(844,390)],'portrait':[(390,844)],'desktop':[(1280,720)]}.get(a.viewport,[(844,390),(1280,720),(390,844)] if case=='normal' else [(844,390)])):run(browser,sport,size,case)
   browser.close()
finally:
 srv.shutdown();(a.out/'results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
if any(x.get('failure') or x['page_errors'] or any('Shader Error' in z or 'VALIDATE_STATUS' in z for z in x['console_errors']) for x in report):raise SystemExit(1)

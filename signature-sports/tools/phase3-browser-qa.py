#!/usr/bin/env python3
"""Independent phase2 actual browser play, settings, pause/resume and renderer checks."""
import argparse,functools,http.server,json,pathlib,threading,time,base64
from playwright.sync_api import sync_playwright
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('dist');p.add_argument('out',type=pathlib.Path);p.add_argument('browser');p.add_argument('--scope',choices=['all','input','gpu'],default='all');p.add_argument('--sport',choices=['all','five','eleven'],default='all');p.add_argument('--no-capture',action='store_true');a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*x): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=a.dist));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}/?debug&seed=7';report=[]
def click(p,k):p.locator(f'[data-act="{k}"]').click(timeout=15000)
def save(p):return p.evaluate("JSON.parse(localStorage.getItem('signature-sports:save'))")
def wait_phase(p,phase):
 end=time.monotonic()+15
 while time.monotonic()<end:
  if p.evaluate('document.body.dataset.phase')==phase:return
  p.wait_for_timeout(100)
 raise AssertionError('phase did not reach '+phase+'; actual '+str(p.evaluate('document.body.dataset.phase')))
def snap(p):
 return p.evaluate("""()=>{const d=window.__game,g=d.courts[d.app.sport].state(),s=g.s;return {time:s.t,gameUsed:s.gameUsed??null,phase:s.phase,clock:s.clock,fullCourt:s.fullCourt??null,attackTeam:s.attackTeam??null,score:g.game?.score??g.game?.stat?.map(x=>x.goals),turn:g.game?.turn,holder:s.holder??s.ball?.owner,positions:(s.p??[...s.off,...s.def]).map(x=>[x.x,x.y]),active:g.state,renderer:document.querySelector('#stage').dataset.renderer,input:JSON.parse(JSON.stringify(d.stage.input.st))}}""")
def cap(p,name):
 if a.no_capture:return
 c=p.context.new_cdp_session(p)
 try:
  data=c.send('Page.captureScreenshot',{'format':'png','fromSurface':True,'captureBeyondViewport':False})['data'];(a.out/(name+'.png')).write_bytes(base64.b64decode(data))
 finally:c.detach()
def inspect_hud(p):
 return p.evaluate("""()=>{let out={};for(const id of ['usName','themName','usScore','themScore','clock','pips','hint','banner','pad','pauseBtn']){const e=document.getElementById(id);if(!e)continue;const r=e.getBoundingClientRect(),visible=!!e.getClientRects().length;out[id]={text:e.innerText?.trim(),visible,x:r.x,y:r.y,w:r.width,h:r.height,inside:!visible||r.x>=-1&&r.y>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1}}return out}""")
def run(b,sport,size,quality,force):
 name=sport+'-'+str(size[0])+'x'+str(size[1])+'-'+quality+('-fallback' if force else '')
 c=b.new_context(viewport={'width':size[0],'height':size[1]},has_touch=size[0]<900,is_mobile=size[0]<900,device_scale_factor=1)
 p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)));r={'case':name}
 try:
  p.goto(base+('&gpu=keep' if quality=='high' and not force else '')); r['build']=p.locator('html').get_attribute('data-build')
  click(p,'settings')
  available={k:p.locator(f'[data-act="{k}"]').count() for k in ['quality-low','quality-normal','quality-high','fps-30','fps-60','fps-120']}
  assert all(v==1 for v in available.values()),available
  for k in ['quality-low','quality-high','quality-'+quality,'fps-120','fps-30','fps-60']:click(p,k)
  val=save(p)['settings'];assert val['quality']==quality and val['fps']==60,val
  p.reload();assert save(p)['settings']==val
  click(p,'settings');cap(p,name+'-settings');click(p,'back');click(p,'play-'+sport);click(p,'lineup');p.wait_for_timeout(450);click(p,'kick');wait_phase(p,'court')
  p.wait_for_timeout(300)
  if sport=='five' and snap(p)['phase']=='tip':
   p.keyboard.press('ArrowUp');deadline=time.monotonic()+12
   while time.monotonic()<deadline and snap(p)['phase']=='tip':
    p.keyboard.press('Space');p.wait_for_timeout(180)
   for i in range(30):
    z=snap(p)
    if z['turn']>=1 and z['phase']=='live':break
    p.wait_for_timeout(100)
   assert snap(p)['turn']>=1,'actual jump ball not completed';r['jumpball_actual']=True
  s0=snap(p);p.keyboard.down('ArrowUp');p.wait_for_timeout(700);p.keyboard.up('ArrowUp');s1=snap(p)
  assert s1['time']>s0['time'],'actual simulation did not advance'
  movement=max(((x[0]-y[0])**2+(x[1]-y[1])**2)**.5 for x,y in zip(s0['positions'],s1['positions']))
  assert movement>.03,movement;r['keyboard_move_m']=movement
  if size[0]<900:
   cd=c.new_cdp_session(p);x=50;y=size[1]-62
   cd.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':1}]})
   cd.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x,'y':y-45,'id':1}]})
   p.wait_for_timeout(500);active=snap(p)
   cd.send('Input.dispatchTouchEvent',{'type':'touchCancel','touchPoints':[]});p.wait_for_timeout(100);cleared=snap(p)
   assert cleared['input'].get('stick') is None,'touchCancel did not release stick';r['touch_cancel']=True
   assert max(((x[0]-y[0])**2+(x[1]-y[1])**2)**.5 for x,y in zip(s1['positions'],active['positions']))>.03
  r['hud']=inspect_hud(p);r['hud_hint_length']=len(r['hud'].get('hint',{}).get('text',''))
  for k in ['usScore','themScore','clock','pauseBtn']: assert r['hud'][k]['visible'] and r['hud'][k]['inside'],(k,r['hud'][k])
  cap(p,name+'-court');r['renderer']=snap(p)['renderer'];r['fullCourt']=snap(p)['fullCourt']
  if quality=='high':
   assert r['renderer']==('canvas2d' if force else 'webgl2'),r['renderer']
   im=Image.open(a.out/(name+'-court.png')).convert('RGB');r['visible_rgb_bins']=len({(x//8,y//8,z//8) for x,y,z in im.crop((size[0]//6,size[1]//6,size[0]*5//6,size[1]*5//6)).getdata()})
   assert r['visible_rgb_bins']>30
  p.locator('#pauseBtn').click();before=snap(p);p.wait_for_timeout(350);after=snap(p);assert before['time']==after['time'],'paused clock advanced'
  cap(p,name+'-pause')
  p.locator('#pauseScreen').click();pane=p.locator('#pauseSettings');pane.wait_for()
  def screen(k,v):pane.locator(f'[data-screen-key="{k}"][data-screen-value="{v}"]').click()
  for key,value in [('guide','false'),('hud','false'),('fps','30')]+([('minimap','false')] if sport=='eleven' else []):screen(key,value)
  settings=save(p)['settings'];assert settings['guide']==False and settings['hud']==False and settings['fps']==30
  assert p.locator('#hint').inner_text()=='' and not p.locator('#pips').is_visible()
  assert snap(p)['time']==before['time'],'settings advanced paused game'
  cap(p,name+'-ingame-settings');p.locator('#pauseResetScreen').click();assert save(p)['settings']['fps']==60
  assert save(p)['settings']['guide'] and save(p)['settings']['hud']
  r['in_game_settings_persist_and_reset']=True
  p.locator('#pauseGo').click();p.wait_for_timeout(350);assert snap(p)['time']!=before['time'] or snap(p)['turn']!=before['turn'],'resume did not advance'
  r['pause_resume']=True;p.locator('#pauseBtn').click();p.locator('#pauseOut').click();wait_phase(p,'hub')
  r['actual_exit']=True
 except Exception as ex:r['failure']=str(ex)
 r['page_errors']=errors;report.append(r);print(json.dumps(r,ensure_ascii=False),flush=True);c.close()
try:
 with sync_playwright() as pw:
  for scope in (['input','gpu'] if a.scope=='all' else [a.scope]):
   for force in ([False,True] if scope=='gpu' else [False]):
    b=pw.chromium.launch(executable_path=a.browser,args=['--no-sandbox','--disable-dev-shm-usage']+(['--disable-webgl'] if force else ['--use-angle=swiftshader','--enable-unsafe-swiftshader']))
    for sport in (['five','eleven'] if a.sport=='all' else [a.sport]):
     for size in ([(1280,720),(844,390),(390,844)] if scope=='input' else [(844,390)]):run(b,sport,size,'normal' if scope=='input' else 'high',force)
    b.close()
finally:
 srv.shutdown();(a.out/'browser-results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
if any(x.get('failure') or x['page_errors'] for x in report):raise SystemExit(1)

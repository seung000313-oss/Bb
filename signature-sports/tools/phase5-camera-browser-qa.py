#!/usr/bin/env python3
"""Read-only per-render camera and viewport telemetry from actual game inputs."""
import argparse,base64,functools,http.server,json,math,pathlib,statistics,threading,time
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('repo');p.add_argument('out',type=pathlib.Path);p.add_argument('browser');p.add_argument('--quality',choices=['normal','high','missing'],default='normal');p.add_argument('--sport',choices=['all','five','eleven'],default='all');p.add_argument('--record',action='store_true');p.add_argument('--no-capture',action='store_true');p.add_argument('--viewport',choices=['all','desktop','landscape','portrait'],default='all');a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*x):pass
sv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=a.repo));threading.Thread(target=sv.serve_forever,daemon=True).start();url=f'http://127.0.0.1:{sv.server_port}/sports/?debug&seed=7&gpu=keep'
INIT='''(()=>{const raf=window.requestAnimationFrame.bind(window);window.__cameraFrames=[];window.__cameraCapture=false;window.requestAnimationFrame=f=>raf(t=>{f(t);if(!window.__cameraCapture)return;try{const G=window.__game,d=G.courts[G.app.sport],g=d.state(),s=g?.s,cam=d.cam,c=cam.c;if(!s)return;const five=G.app.sport==='five';let ball=five?window.__fiveBall?.(s):s.ball;if(!ball)return;let me=five?(s.phase==='tip'&&s.tip?(s.tip.userSide?s.def:s.off)[s.tip.jumpers[s.tip.userSide]]:s.phase==='ftAim'?s.off[s.shot.by]:s.side==='off'?s.off[0]:s.def[0]):s.p[s.me];if(!me)return;const world=p=>five&&s.fullCourt&&s.attackTeam===1?{...p,y:28-p.y}:p;ball=world(ball);me=world(me);const bh=cam.at(ball.x,ball.y,ball.z||0),base=cam.at(me.x,me.y,0),height=five?me.h/100*c.size:1.8*c.size,head=cam.at(me.x,me.y,height);const xs=(s.p??[...s.off,...s.def]).filter(p=>!p.dismissed).map(world).map(p=>cam.at(p.x,p.y,0));window.__cameraFrames.push({ms:t,phase:s.phase,ballKind:five?s.phase:s.ball.kind,turn:g.game.turn,t:s.t,clock:s.clock,attackTeam:s.attackTeam??null,ball:[ball.x,ball.y,ball.z],ballScreen:bh,me:[me.x,me.y],meScreen:base,meHeight:Math.abs(base[1]-head[1]),meTop:head,visiblePlayers:xs.filter(p=>p[2]>0&&p[0]>=0&&p[0]<=c.w&&p[1]>=0&&p[1]<=c.h).length,cam:{ex:c.ex,ey:c.ey,ez:c.ez,zoom:c.zoom??1,view:c.view??null,f:c.f,sin:c.sin,cos:c.cos,trackY:c.trackY??c.ty,tx:c.trackX??c.tx??c.ex,shake:c.shake??0},renderer:{...document.querySelector('#stage').dataset},aim:G.stage.input.aim(),events:s.events?.map(e=>e.type)??[]});}catch(e){window.__cameraError=String(e);}})})()'''
def click(p,k):p.locator(f'[data-act="{k}"]').click(timeout=15000)
def cap(c,p,target):
 p.screenshot(path=str(target),timeout=15000)
def metric(fr,w,h):
 q=fr[0];dt=[];motion=[];zoom=[];height=[];ballin=0;mein=0;clip=0;visible=[];kinds={};prev=None
 for f in fr:
  b=f['ballScreen'];m=f['meScreen'];top=f['meTop'];ballin+=b[2]>0 and 0<=b[0]<=w and 0<=b[1]<=h;mein+=m[2]>0 and 0<=m[0]<=w and 0<=m[1]<=h;clip+=top[1]<0 or m[1]>h;height.append(f['meHeight']);visible.append(f['visiblePlayers']);kinds[f['ballKind']]=kinds.get(f['ballKind'],0)+1
  if prev and f['ms']>prev['ms']:
   step=(f['ms']-prev['ms'])/1000;dt.append(step);motion.append(math.hypot(f['cam']['ex']-prev['cam']['ex'],f['cam']['trackY']-prev['cam']['trackY'])/step);zoom.append(abs(math.log(max(1e-8,f['cam']['f']*f['cam']['zoom'])/max(1e-8,prev['cam']['f']*prev['cam']['zoom'])))/step)
  prev=f
 def pct(x,q):return sorted(x)[min(len(x)-1,int(len(x)*q))] if x else None
 return {'frames':len(fr),'ball_visible_fraction':ballin/len(fr),'active_feet_visible_fraction':mein/len(fr),'active_vertical_clip_fraction':clip/len(fr),'active_height_px_median':statistics.median(height),'active_height_px_p10':pct(height,.1),'actors_visible_median':statistics.median(visible),'camera_speed_mps_p95':pct(motion,.95),'camera_speed_mps_max':max(motion,default=0),'zoom_lograte_p95':pct(zoom,.95),'zoom_lograte_max':max(zoom,default=0),'callback_interval_ms_median':statistics.median(dt)*1000 if dt else None,'callback_interval_ms_p95':pct(dt,.95)*1000 if dt else None,'kinds':kinds}
def run(b,sport,size):
 w,h=size;name=f'{sport}-{w}x{h}-{a.quality}';ctx=b.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=w<900,is_mobile=w<900,service_workers='block');pg=ctx.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)));pg.add_init_script(INIT);r={'case':name}
 def route(q):
  if not q.request.url.startswith(f'http://127.0.0.1:{sv.server_port}/') or a.quality=='missing' and '/engine/vendor/three.' in q.request.url:q.abort()
  else:q.continue_()
 pg.route('**/*',route)
 try:
  pg.goto(url);r['build']=pg.locator('html').get_attribute('data-build');pg.evaluate("async()=>{window.__fiveBall=(await import('/sports/core/five/play.mjs')).ballPos}");click(pg,'settings');click(pg,'quality-'+('normal' if a.quality=='normal' else 'high'));click(pg,'back');click(pg,'play-'+sport);click(pg,'lineup');pg.wait_for_timeout(450);click(pg,'kick');pg.locator('body[data-phase=court]').wait_for(timeout=30000);pg.wait_for_timeout(300);pg.evaluate('window.__cameraCapture=true');
  reel=[];cdp=None
  if a.record:
   cdp=ctx.new_cdp_session(pg)
   def onframe(e):reel.append((e.get('metadata',{}).get('timestamp'),e['data']));cdp.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
   cdp.on('Page.screencastFrame',onframe);cdp.send('Page.startScreencast',{'format':'jpeg','quality':82,'maxWidth':844,'maxHeight':390,'everyNthFrame':3})
  # Actual inputs, consistent sequence in normal quality for fair frame-time comparison.
  if sport=='five':
   pg.keyboard.press('ArrowUp');end=time.monotonic()+12
   while time.monotonic()<end and pg.evaluate("window.__game.courts.five.state().s.phase==='tip'"):pg.keyboard.press('Space');pg.wait_for_timeout(180)
  def frames(n):
   target=pg.evaluate('window.__cameraFrames.length')+n;deadline=time.monotonic()+25
   while time.monotonic()<deadline:
    if pg.evaluate('window.__cameraFrames.length')>=target:return
    pg.wait_for_timeout(70)
   raise AssertionError('not enough live camera frames')
  input_aim=[]
  for i in range(2):
   pg.keyboard.down('ArrowUp');input_aim.append(pg.evaluate('window.__game.stage.input.aim()'));frames(30);pg.keyboard.up('ArrowUp');pg.keyboard.down('ArrowRight');input_aim.append(pg.evaluate('window.__game.stage.input.aim()'));frames(20);pg.keyboard.up('ArrowRight');pg.keyboard.press('Digit1' if sport=='five' else 'KeyX');frames(15);pg.keyboard.down('Space');frames(22);pg.keyboard.up('Space');frames(25)
  r['direct_keyboard_aims']=input_aim
  if w<900:
   cd=ctx.new_cdp_session(pg);x=50;y=h-65;cd.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':1}]});cd.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x+30,'y':y-35,'id':1}]});frames(20);r['touch_aim']=pg.evaluate('window.__game.stage.input.aim()');cd.send('Input.dispatchTouchEvent',{'type':'touchCancel','touchPoints':[]});r['cleared_aim']=pg.evaluate('window.__game.stage.input.aim()');cd.detach();assert r['touch_aim'][0]>0 and r['touch_aim'][1]<0 and r['cleared_aim']==[0,0]
  pg.evaluate('window.__cameraCapture=false');fr=pg.evaluate('window.__cameraFrames');assert len(fr)>30;assert not pg.evaluate('window.__cameraError??null');assert all(math.isfinite(v) for f in fr for v in f['ballScreen']+f['meScreen']);r.update(metric(fr,w,h));r['renderer']=fr[-1]['renderer'];r['actual_input_move']=len({tuple(f['me']) for f in fr})>3;assert r['actual_input_move'];r['keyboard_up_correct']=[0,-1] in input_aim;r['keyboard_right_correct']=[1,0] in input_aim;assert r['keyboard_up_correct'] and r['keyboard_right_correct'];(a.out/(name+'.json')).write_text(json.dumps(fr,indent=2));
  if cdp:
   cdp.send('Page.stopScreencast');cdp.detach();folder=a.out/name;folder.mkdir(exist_ok=True);manifest=[]
   for i,(stamp,blob) in enumerate(reel):
    fn=f'{i:04d}.jpg';(folder/fn).write_bytes(base64.b64decode(blob));manifest.append({'file':fn,'t':stamp})
   (folder/'manifest.json').write_text(json.dumps({'frames':manifest},indent=2));r['capture_frames']=len(reel);assert len(reel)>20,'too few actual screencast frames'; (a.out/(name+'.jpg')).write_bytes(base64.b64decode(reel[-1][1]))
  elif not a.no_capture:cap(ctx,pg,a.out/(name+'.png'))
 except Exception as e:r['failure']=str(e)
 finally:r['errors']=errors;print(json.dumps(r,ensure_ascii=False),flush=True);ctx.close()
 return r
report=[]
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.browser,args=['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  for sport in ['five','eleven'] if a.sport=='all' else [a.sport]:
   for size in ({'desktop':[(1280,720)],'landscape':[(844,390)],'portrait':[(390,844)]}.get(a.viewport,[(1280,720),(844,390)] if a.quality=='normal' else [(844,390)])):report.append(run(b,sport,size))
  b.close()
finally:sv.shutdown();(a.out/'results.json').write_text(json.dumps(report,indent=2))
if any(x.get('failure') or x['errors'] for x in report):raise SystemExit(1)

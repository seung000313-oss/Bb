#!/usr/bin/env python3
"""Actual browser renderer controlled free-kick wall and arm-contact scenes, labeled synthetic."""
from pathlib import Path
import argparse,functools,http.server,threading,json,base64,time,subprocess
from playwright.sync_api import sync_playwright
from PIL import Image,ImageDraw,ImageFont
from io import BytesIO
q=argparse.ArgumentParser();q.add_argument('dist');q.add_argument('out',type=Path);q.add_argument('browser');a=q.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*x):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=a.dist));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}/?debug&seed=7';font=ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',18,index=1)
output=[];reports=[]
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.browser,args=['--no-sandbox','--disable-dev-shm-usage'])
  for scene in ['wall','handball']:
   c=b.new_context(viewport={'width':844,'height':390},has_touch=True,is_mobile=True,device_scale_factor=1);p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
   p.goto(base);p.locator('[data-act=play-eleven]').click();p.locator('[data-act=lineup]').click();p.wait_for_timeout(450);p.locator('[data-act=kick]').click()
   for _ in range(100):
    if p.evaluate('document.body.dataset.phase')=='court':break
    p.wait_for_timeout(100)
   p.keyboard.press('ArrowUp');p.wait_for_timeout(300);p.locator('#pauseBtn').click();build=p.locator('html').get_attribute('data-build')
   setup=p.evaluate("""async(scene)=>{const G=window.__game,r=G.courts.eleven.state(),s=r.s,M=await import('/core/eleven/match.mjs'),C=await import('/core/eleven/contact.mjs');
     s.phase='live';s.set=null;s.tick=1000;s.advantage=null;s.t=0;s.clock=60;s.startClock=60;s.mind.t=100;s.me=9;r.state='play';r.acc=0;
     if(scene==='wall'){
       M.place(s,{kind:'free',team:0,x:2,y:21,direct:true});s.me=s.set.by;G.courts.eleven.cam.place(0,12,24);G.stage.state().redraw();return {wall:s.wall.ids};
     }
     for(const p of s.p)Object.assign(p,{x:26,y:60,action:null,again:1,vx:0,vy:0,go:{x:26,y:60,v:0}});
     const d=s.p[12];Object.assign(d,{x:0,y:12,dir:{x:0,y:1},again:0,action:{kind:'armBlock',t:.12,duration:.42,side:1},go:{x:0,y:12,v:0}});
     const arm=C.armPose(d,1),w=arm.wrist;
     Object.assign(s.ball,{owner:-1,last:9,t:.5,flight:4,kind:'pass',vx:0,vy:7,vz:0,x:w.x,y:w.y-.8,z:w.z,spin:0,handHeld:false,air:false});s.shot=null;
     G.courts.eleven.cam.place(0,12,24);G.stage.state().redraw();return {arm:w};
   }""",scene)
   seq=[];active=[True];states=[];cd=c.new_cdp_session(p)
   def frame(e):
    if active[0]:seq.append((e.get('metadata',{}).get('timestamp'),e['data']))
    cd.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
   cd.on('Page.screencastFrame',frame);cd.send('Page.startScreencast',{'format':'jpeg','quality':85,'maxWidth':844,'maxHeight':390,'everyNthFrame':2})
   p.locator('#pauseGo').click();start=time.time()
   for i in range(65):
    if scene=='wall' and i==8:p.keyboard.down('Space')
    if scene=='wall' and i==20:p.keyboard.up('Space')
    p.wait_for_timeout(50);states.append(p.evaluate("""()=>{const s=window.__game.courts.eleven.state().s;return {t:s.t,phase:s.phase,kind:s.next?.kind??s.set?.kind,reason:s.next?.reason??null,wall:s.wall?.ids??[],wallJump:s.p.filter(p=>p.action?.kind==='wallJump').length,arm:s.p.filter(p=>p.action?.kind==='armBlock').length,foul:s.stat[1].foul,penalty:s.stat[0].penalty,ball:[s.ball.x,s.ball.y,s.ball.z]}}"""))
   active[0]=False;cd.send('Page.stopScreencast')
   if scene=='wall':assert any(v['wall'] for v in states) and any(v['wallJump']>0 for v in states),states[-1]
   else:assert any(v['foul']>0 and v['penalty']>0 for v in states),states[-1]
   assert errors==[];reports.append({'scene':scene,'build':build,'setup':setup,'states':states,'errors':errors,'synthetic':True})
   for i in range(33):
    f=min(seq,key=lambda f:abs(f[0]-start-i/10))
    im=Image.new('RGB',(844,422),'#141922');im.paste(Image.open(BytesIO(base64.b64decode(f[1]))).convert('RGB'),(0,32));d=ImageDraw.Draw(im);d.text((12,3),('실제 엔진 · 통제 시험장면: 프리킥 수비벽' if scene=='wall' else '실제 엔진 · 통제 시험장면: 팔 접촉 페널티킥'),font=font,fill='white');output.append(im)
   print(scene,'pass',flush=True);c.close()
  b.close()
finally:
 srv.shutdown();(a.out/'setpiece-scenes.json').write_text(json.dumps(reports,ensure_ascii=False,indent=2))
for i,im in enumerate(output):im.save(a.out/f'{i:03}.jpg',quality=88)
if output:
 subprocess.run(['ffmpeg','-loglevel','error','-y','-framerate','10','-i',str(a.out/'%03d.jpg'),'-c:v','libx264','-crf','23','-pix_fmt','yuv420p','-movflags','+faststart',str(a.out/'eleven-setpiece-controlled.mp4')],check=True)

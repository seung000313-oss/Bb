#!/usr/bin/env python3
"""Actual renderer/engine synthetic controlled keeper shot scenarios; label synthetic."""
from pathlib import Path
import argparse,functools,http.server,threading,json,base64,time,subprocess
from playwright.sync_api import sync_playwright
from PIL import Image,ImageDraw,ImageFont
q=argparse.ArgumentParser();q.add_argument('dist');q.add_argument('out',type=Path);q.add_argument('browser');a=q.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*x):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=a.dist));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}/?debug&seed=7';font=ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',18,index=1)
reports=[];output=[]
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.browser,args=['--no-sandbox','--disable-dev-shm-usage'])
  for hold in [True,False]:
   c=b.new_context(viewport={'width':844,'height':390},has_touch=True,is_mobile=True,device_scale_factor=1);p=c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
   p.goto(base);p.locator('[data-act=play-eleven]').click();p.locator('[data-act=lineup]').click();p.wait_for_timeout(450);p.locator('[data-act=kick]').click()
   for _ in range(100):
    if p.evaluate('document.body.dataset.phase')=='court':break
    p.wait_for_timeout(100)
   p.keyboard.press('ArrowUp');p.wait_for_timeout(300)
   p.locator('#pauseBtn').click()
   build=p.locator('html').get_attribute('data-build')
   sample=p.evaluate("""hold=>{const G=window.__game,r=G.courts.eleven.state(),s=r.s;
    // Isolate the active away keeper and a preselected on-target shot using the actual engine.
    s.phase='live';s.set=null;s.tick=1000;s.advantage=null;s.t=0;s.clock=60;s.startClock=60;s.mind.t=100;s.me=9;r.state='play';r.acc=0;
    for(const p of s.p){Object.assign(p,{x:p.team?22:-22,y:23+p.slot,go:{x:p.team?22:-22,y:23+p.slot,v:0},vx:0,vy:0,again:1,stun:0,dive:null,action:null});}
    const g=s.p[11];Object.assign(g,{x:0,y:1.3,go:{x:0,y:1.3,v:0},gk:{reflex:90,catch:hold?99:20,clear:80,buildUp:90},dir:{x:0,y:1}});
    const sh=s.p[9];Object.assign(sh,{x:0,y:8,go:{x:0,y:8,v:0}});
    const mate=s.p[12];Object.assign(mate,{x:5,y:13,go:{x:5,y:13,v:0},again:0});
    const target=s.p[13];Object.assign(target,{x:-6,y:18,go:{x:-6,y:18,v:0},again:0});
    s.shot={by:9,team:0,t0:0,t:2,on:true,save:true};s.stat[0].shots=1;s.stat[0].on=1;
    Object.assign(s.ball,{owner:-1,last:9,x:0.45,y:6.2,z:1.2,vx:0,vy:-10,vz:.3,kind:'shot',spin:0,handHeld:false,air:false,t:0});
    s.rng.chance=x=>x>.5;s.rng.range=(a,b)=>(a+b)/2;G.courts.eleven.cam.place(0,7,22);G.stage.state().redraw();
    return {holdStat:g.gk.catch,keeper:g.id};
   }""",hold)
   seq=[];active=[True];states=[];cd=c.new_cdp_session(p)
   def frame(e):
    if active[0]:seq.append((e.get('metadata',{}).get('timestamp'),e['data']))
    cd.send('Page.screencastFrameAck',{'sessionId':e['sessionId']})
   cd.on('Page.screencastFrame',frame);cd.send('Page.startScreencast',{'format':'jpeg','quality':90,'maxWidth':844,'maxHeight':390,'everyNthFrame':2})
   p.locator('#pauseGo').click();start=time.time()
   for _ in range(70):
    p.wait_for_timeout(45);states.append(p.evaluate("""()=>{const s=window.__game.courts.eleven.state().s,g=s.p[11];return {t:s.t,handHeld:s.ball.handHeld,kind:s.ball.kind,owner:s.ball.owner,action:g.action?.kind??null,save:s.stat[1].save,ball:[s.ball.x,s.ball.y,s.ball.z]}}"""))
   active[0]=False;cd.send('Page.stopScreencast')
   acts=sorted({v['action'] for v in states if v['action']});assert any(v['save']>0 for v in states),states[-1];assert ('gkCatch' if hold else 'gkPunch') in acts,acts
   r={'case':'catch' if hold else 'punch','build':build,'observed_actions':acts,'handHeld':any(v['handHeld'] for v in states),'errors':errors,'synthetic':True,'states':states};reports.append(r)
   assert not errors
   from io import BytesIO
   for i in range(32):
    f=min(seq,key=lambda f:abs(f[0]-start-i/10))
    im=Image.new('RGB',(844,422),'#141922');im.paste(Image.open(BytesIO(base64.b64decode(f[1]))).convert('RGB'),(0,32));d=ImageDraw.Draw(im);d.text((12,3),('실제 엔진 · 통제 시험장면: 골키퍼 캐치 / 배급' if hold else '실제 엔진 · 통제 시험장면: 펀칭'),font=font,fill='white');output.append(im)
   print(r['case'],acts,r['handHeld'],flush=True);c.close()
  b.close()
finally:
 srv.shutdown();(a.out/'keeper-scenes.json').write_text(json.dumps(reports,ensure_ascii=False,indent=2))
for i,im in enumerate(output):im.save(a.out/f'{i:03}.png')
if output:
 subprocess.run(['ffmpeg','-loglevel','error','-y','-framerate','10','-i',str(a.out/'%03d.png'),'-c:v','libx264','-crf','23','-pix_fmt','yuv420p','-movflags','+faststart',str(a.out/'keeper-controlled-scenes.mp4')],check=True)

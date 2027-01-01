#!/usr/bin/env python3
import functools,http.server,threading,pathlib,json,sys
from playwright.sync_api import sync_playwright
from PIL import Image,ImageDraw,ImageFont
before,after,out,browser=map(pathlib.Path,sys.argv[1:5]);out.mkdir(parents=True,exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
report=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=str(browser),args=['--no-sandbox','--disable-dev-shm-usage'])
 for stage,root in [('before',before),('after',after)]:
  srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(root)));threading.Thread(target=srv.serve_forever,daemon=True).start()
  for sport in ['five','eleven']:
   ctx=b.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,device_scale_factor=1,service_workers='block');p=ctx.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)));p.goto(f'http://127.0.0.1:{srv.server_port}/sports/?debug&seed=7');build=p.locator('html').get_attribute('data-build');
   p.locator('[data-act=settings]').click();p.locator('[data-act=quality-normal]').click();p.locator('[data-act=back]').click();p.locator('[data-act=play-'+sport+']').click();p.locator('[data-act=lineup]').click();p.wait_for_timeout(450);p.locator('[data-act=kick]').click();p.locator('body[data-phase=court]').wait_for(timeout=30000);p.wait_for_timeout(100)
   if sport=='five':p.keyboard.down('Space');p.wait_for_timeout(700);p.keyboard.up('Space')
   p.keyboard.down('ArrowRight');p.wait_for_timeout(950);p.keyboard.up('ArrowRight');p.keyboard.down('ArrowUp');p.wait_for_timeout(210);p.keyboard.up('ArrowUp');
   target=out/f'{stage}-{sport}.png';p.screenshot(path=str(target),timeout=20000);meta=p.evaluate("""()=>{const g=window.__game.courts[window.__game.app.sport],s=g.state().s;return {phase:s.phase,t:s.t,renderer:{...document.querySelector('#stage').dataset},cam:{x:g.cam.c.ex,y:g.cam.c.trackY??g.cam.c.ty,view:g.cam.c.view,f:g.cam.c.f}}}""")
   report.append({'stage':stage,'sport':sport,'build':build,'meta':meta,'errors':errs});print(json.dumps(report[-1],ensure_ascii=False),flush=True);ctx.close()
  srv.shutdown()
 b.close()
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',16)
for sport in ['five','eleven']:
 im=Image.new('RGB',(780,902),(20,27,36));d=ImageDraw.Draw(im);d.text((8,8),'Before / phase 4',font=font,fill='white');d.text((398,8),'After / phase 5',font=font,fill='white');im.paste(Image.open(out/f'before-{sport}.png'),(0,32));im.paste(Image.open(out/f'after-{sport}.png'),(390,32));d.text((8,880),'Same seed and input sequence, actual game frames (timing may differ)',font=font,fill='white');im.save(out/f'{sport}-portrait-pair.png',optimize=True)
(out/'report.json').write_text(json.dumps(report,indent=2))

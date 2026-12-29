"""Actual browser entries; no game mechanics changes. Penalty uses a controlled tied-final fixture."""
import argparse,threading,http.server,functools,json,re
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('out',type=Path);p.add_argument('chrome');p.add_argument('--sport',default='all');p.add_argument('--mode',default='all');args=p.parse_args();args.out.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=args.source));threading.Thread(target=srv.serve_forever,daemon=True).start()
bad=re.compile(r'골\s*확률|확률\s*\d|압박\s*(없음|강함|약함)|타이밍|초록|빨랐다|늦었다|흰 고리|끌어서|눌렀다 떼기|공 가까이|골문 쪽|공이 올라갈 때')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
 for sport in (['five','eleven'] if args.sport=='all' else [args.sport]):
  for mode in (['match','manager','quick','career']+(['pens'] if sport=='eleven' else []) if args.mode=='all' else [args.mode]):
   c=browser.new_context(viewport={'width':844,'height':390},has_touch=True,is_mobile=True,device_scale_factor=1,service_workers='block');pg=c.new_page();errors=[]
   pg.on('pageerror',lambda e:errors.append(str(e)))
   pg.goto(f'http://127.0.0.1:{srv.server_port}/?debug=1&seed=7&pace=3')
   pg.locator('[data-act=quick-'+sport+']').wait_for()
   click=lambda k:pg.locator(f'[data-act="{k}"]').first.click()
   pg.evaluate("""()=>{window.__overlays=[];const read=()=>{for(const id of ['hint','sceneText','sceneName','sceneNo','call']){let e=document.getElementById(id);if(e?.textContent?.trim())window.__overlays.push({id,text:e.textContent,hidden:e.hidden});}};const ob=new MutationObserver(read);for(const id of ['hint','sceneText','sceneName','sceneNo','call'])ob.observe(document.getElementById(id),{subtree:true,childList:true,characterData:true,attributes:true});read()}""")
   if mode=='quick':click('quick-'+sport)
   elif mode=='manager':
    click('manager-'+sport);click('calendar-virtual');click('manager-start-0');pg.wait_for_timeout(300);click('manager-play')
   elif mode=='match':
    click('play-'+sport);click('lineup');pg.wait_for_timeout(300);click('kick')
   elif mode=='career':
    click('career-'+sport);pg.locator('#pname').fill('검증');click('start')
    for _ in range(50):
     phase=pg.evaluate('document.body.dataset.phase')
     if phase=='clutch':pg.wait_for_timeout(450);click('play');break
     candidates=['go','next','choice-0','auto','skip']
     picked=False
     for k in candidates:
      b=pg.locator(f'[data-act="{k}"]').first
      if b.count() and b.is_visible():
       pg.wait_for_timeout(450);b.click();picked=True;break
     if not picked:raise AssertionError(('career blocked',phase))
    else:raise AssertionError('career did not reach clutch')
   else:
    # Test fixture uses the actual newGame API and the penalty mode's normal driver.
    pg.evaluate("""async()=>{let g=window.__game;g.app.sport='eleven';let pack=g.app.matchPack;let M=await import('/core/eleven/game.mjs');let m=M.newGame({us:0,them:1,level:'normal',len:3,seed:123,cup:true});m={...m,phase:'pens',part:1,left:0,pens:[],turn:2};g.app.hide();g.courts.eleven.open({mode:'pens',game:m,pack,us:pack.teams[0],them:pack.teams[1],taught:false,settings:g.app.save.settings,commit:x=>x,exit:()=>{},done:()=>{}})}""")
   pg.wait_for_selector('#stage:visible');pg.wait_for_timeout(450)
   # Real touch action controls; move/charge/release at varied times, no forced result.
   cd=c.new_cdp_session(pg)
   def press():
    e=pg.locator('#pad [data-pad=a]')
    if not e.is_visible():return
    b=e.bounding_box();x,y=b['x']+b['width']/2,b['y']+b['height']/2
    cd.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':2}]});pg.wait_for_timeout(110);cd.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
   for j in range(6):
    if not pg.locator('#stage').is_visible():break
    press();pg.wait_for_timeout(500)
   if pg.locator('#stage').is_visible():
    assert pg.locator('#board').is_visible()
    assert pg.locator('#clock').inner_text()
    assert pg.locator('#hint').is_hidden() and pg.locator('#hint').text_content()==''
    assert pg.locator('#sceneText').is_hidden() and pg.locator('#sceneText').text_content()==''
    pg.screenshot(path=str(args.out/f'{sport}-{mode}.png'))
   overlays=pg.evaluate('window.__overlays')
   assert not any(x['id'] in ('hint','sceneText') for x in overlays),overlays
   assert not any(bad.search(x['text']) for x in overlays),overlays
   assert not errors,errors
   calls=sorted(set(x['text'] for x in overlays if x['id']=='call'))
   print(json.dumps({'sport':sport,'mode':mode,'calls':calls,'observations':len(overlays),'errors':errors},ensure_ascii=False),flush=True)
   cd.detach();c.close()
 browser.close()

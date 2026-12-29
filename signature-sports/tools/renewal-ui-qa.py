from playwright.sync_api import sync_playwright
from pathlib import Path
import json, time, argparse, threading, functools, http.server
parser=argparse.ArgumentParser(description="Actual canonical player/manager UI regression; uses disposable browser contexts")
parser.add_argument("source",type=Path)
parser.add_argument("output",type=Path)
parser.add_argument("browser")
args=parser.parse_args()
OUT=args.output;OUT.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Quiet,directory=str(args.source)))
threading.Thread(target=server.serve_forever,daemon=True).start()
URL=f"http://127.0.0.1:{server.server_port}/?debug=1&seed=7"
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=args.browser,args=['--no-sandbox'])
 for width,height in [(375,812),(390,844),(844,390),(1280,800)]:
  for sport in ['five','eleven']:
   c=b.new_context(viewport={'width':width,'height':height},has_touch=width<1000,is_mobile=width<1000,device_scale_factor=2 if width<1000 else 1)
   page=c.new_page(); errors=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.goto(URL)
   click=lambda id: page.locator(f'[data-act="{id}"]').first.click()
   page.wait_for_selector('[data-act="manager-'+sport+'"]',timeout=20000)
   click('settings');click('theme-arena' if sport=='five' else 'theme-pitch'); click('quality-low');click('fps-30');click('sensitivity-quick');click('back')
   assert page.evaluate("JSON.parse(localStorage.getItem('signature-sports:save')).settings.fps") == 30
   page.screenshot(path=str(OUT/f'{width}-{sport}-hub.png'))
   click('manager-'+sport); click('calendar-virtual'); click('manager-start-0')
   assert page.locator('h1').inner_text()
   click('manager-tab-tactics');click('tactic-style-attack');click('tactic-tempo-fast');click('tactic-apply')
   click('manager-tab-squad');
   if width>height and height<520:
    info=page.evaluate("()=>{let b=document.querySelector('.manager-board').getBoundingClientRect(),n=document.querySelector('.manager-nav').getBoundingClientRect(),f=document.querySelector('.foot').getBoundingClientRect();return [b.top,b.bottom,n.bottom,f.top]}")
    assert info[0]>=info[2]-1 and info[1]<=info[3]+1,info
   page.screenshot(path=str(OUT/f'{width}-{sport}-squad.png'))
   click('line-1'); page.locator('[data-act^="bench-"]').first.click()
   # change training
   page.locator('[data-act^="detail-"]').first.click(); page.locator('select[aria-label="훈련 방식"]').select_option(index=1)
   click('manager-tab-overview'); click('advance-5')
   click('manager-tab-table'); page.screenshot(path=str(OUT/f'{width}-{sport}-standings.png'))
   click('manager-tab-leaders')
   assert page.locator('.manager-table tbody tr').count()>0
   click('manager-tab-market')
   assert page.locator('.manager-table tbody tr').count()>0
   click('manager-tab-news'); click('manager-tab-history')
   page.reload(); page.wait_for_selector('[data-act="manager-'+sport+'"]'); click('manager-'+sport); click('manager-tab-overview')
   save=page.evaluate("JSON.parse(localStorage.getItem('signature-sports:save'))")
   m=save['managers'][sport]; assert m['round']==5 and m['tactic']['style']=='attack' and m['tactic']['tempo']=='fast'
   assert any(x['training'] for x in m['roster'])
   page.wait_for_timeout(300);click('manager-play');page.wait_for_selector('#stage:visible');
   page.mouse.click(width*.2,height*.55);page.wait_for_timeout(450)
   assert page.evaluate("window.__game.courts[window.__game.app.sport].state().pack!==window.__game.app.pack")
   page.screenshot(path=str(OUT/f'{width}-{sport}-manager-game.png'))
   page.locator('#pauseBtn').click();page.locator('#pauseOut').click()
   page.wait_for_selector('[data-act="manager-home"]')
   latest=page.evaluate("JSON.parse(localStorage.getItem('signature-sports:save'))")['managers'][sport]
   assert latest.get('live') and {k:v for k,v in latest.items() if k!='live'}==m,'unfinished manager match must retain checkpoint without modifying season'
   click('manager-discard');click('manager-discard-confirm')
   click('manager-home')
   click('career-'+sport);click('start')
   page.wait_for_selector('[data-act="tab-assets"]');click('tab-assets');page.screenshot(path=str(OUT/f'{width}-{sport}-assets.png')); click('out')
   click('play-'+sport);click('team-us')
   if sport=='eleven':
    click('filter-worldcup');page.locator('button[data-act^="pick-"]').first.click()
    assert '현역' not in page.locator('h1').inner_text()
   else:
    click('filter-league');page.locator('button[data-act^="pick-"]').first.click()
   click('lineup'); page.wait_for_selector('[data-act="kick"]');page.screenshot(path=str(OUT/f'{width}-{sport}-lineup.png'))
   # Actual live game
   page.wait_for_timeout(350);click('kick');page.wait_for_selector('#stage:visible'); page.mouse.move(width*.2,height*.68);page.mouse.down();page.mouse.move(width*.25,height*.57,steps=4);page.wait_for_timeout(700);page.mouse.up()
   page.screenshot(path=str(OUT/f'{width}-{sport}-game.png'))
   assert page.evaluate('document.querySelector("#stage").width')==width
   assert page.evaluate("window.__game.stage.fps") == 30
   visible=page.evaluate("Array.from(document.querySelectorAll('#pad button,#pauseBtn')).filter(x=>!x.hidden).map(x=>{let r=x.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom,r.width,r.height]})")
   assert all(r[0]>=0 and r[1]>=0 and r[2]<=width+1 and r[3]<=height+1 and r[4]>=44 and r[5]>=44 for r in visible),visible
   if sport=='eleven':
    checks=page.evaluate('''()=>{let st=window.__game.stage.input,stage=document.querySelector('#stage'),p=document.querySelector('[data-pad=d]'),b=document.querySelector('[data-pad=b]');
     st.clear(); st.live=true;
     function ev(el,type,id,x,y){el.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',clientX:x,clientY:y,button:0,bubbles:true,cancelable:true}));}
     ev(stage,'pointerdown',11,42,180);ev(stage,'pointermove',11,90,180);
     ev(p,'pointerdown',12,200,200);let dual=st.take();
     ev(p,'pointercancel',12,200,200);ev(stage,'lostpointercapture',11,90,180);let canceled=st.take();
     ev(b,'pointerdown',13,200,200);ev(b,'pointerup',13,200,240);let pass=st.take();
     st.clear();return {dual,canceled,pass};}''')
    assert checks['dual']['sprint'] and checks['dual']['mx']>.5, checks
    assert not checks['canceled']['sprint'] and checks['canceled']['mx']==0,checks
    assert checks['pass']['b'] and checks['pass']['passStyle']=='through',checks
   page.locator('#pauseBtn').click();page.wait_for_selector('#pause:visible')
   # replay only when captured
   if page.locator('#pauseReplay').is_enabled(): page.locator('#pauseReplay').click();page.wait_for_timeout(250)
   if page.locator('[role=dialog][aria-label="실제 경기 리플레이"]').count():
    page.keyboard.press('Escape')
    assert page.locator('#pause').is_visible(), 'Replay Escape must keep match paused'
   page.locator('#pauseOut').click();page.wait_for_selector('[data-phase="hub"]')
   print(json.dumps({'viewport':[width,height],'sport':sport,'round':m['round'],'training':sum(bool(x['training']) for x in m['roster']),'errors':errors},ensure_ascii=False),flush=True)
   assert not errors,errors
   c.close()
 b.close()

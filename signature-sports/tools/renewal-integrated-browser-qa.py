#!/usr/bin/env python3
"""New-function QA using real browser UI. Software GL is intentionally distinct from hardware verification."""
import argparse, functools, http.server, json, pathlib, threading, time
from playwright.sync_api import sync_playwright
from PIL import Image
arg=argparse.ArgumentParser();arg.add_argument('dist');arg.add_argument('out',type=pathlib.Path);arg.add_argument('browser');arg.add_argument('--complete-five',action='store_true');arg.add_argument('--scope',choices=['all','gl','manual','archive'],default='all');a=arg.parse_args()
a.out.mkdir(parents=True,exist_ok=True)
class Silent(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*x):pass
sv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Silent,directory=a.dist));threading.Thread(target=sv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{sv.server_port}/?debug&seed=7';reports=[]
def click(p,k):p.locator(f'[data-act="{k}"]').click(timeout=15000)
def wait(p,phase,ms=15000):p.wait_for_function("x=>document.body.dataset.phase===x",arg=phase,timeout=ms)
def save(p):return p.evaluate("JSON.parse(localStorage.getItem('signature-sports:save'))")
def capture(p,k):p.screenshot(path=str(a.out/(k+'.png')))
def state(p):return p.evaluate("document.body.dataset.phase")
def sampled(p):
 return p.evaluate("""()=>{const c=document.getElementById('stage'),world=document.getElementById('live3d'),sampling=document.createElement('canvas');sampling.width=c.width;sampling.height=c.height;const ctx=sampling.getContext('2d');if(c.dataset.renderer==='webgl2'&&world&&!world.hidden)ctx.drawImage(world,0,0,c.width,c.height);ctx.drawImage(c,0,0);const pix=ctx.getImageData(0,0,c.width,c.height).data;
 let set=new Set(),n=0;for(let i=0;i<pix.length;i+=188){set.add(Math.floor(pix[i]/8)+','+Math.floor(pix[i+1]/8)+','+Math.floor(pix[i+2]/8));n++}
 return {renderer:c.dataset.renderer??null,triangles:Number(c.dataset.renderTriangles||0),width:c.width,height:c.height,sampledColorBins:set.size,samples:n,worldVisible:!!world&&!world.hidden,rendererFallback:c.dataset.rendererFallback??null};}""")
def replay(p,r):
 p.wait_for_timeout(550);p.locator('#pauseBtn').click();p.locator('#pauseReplay:enabled').wait_for(timeout=8000)
 before=save(p);snap=p.evaluate("(()=>{let g=window.__game;return g?.courts?.[g.app.sport]?.state?.()?.s?.t})()")
 p.locator('#pauseReplay').click();q=p.get_by_role('dialog',name='실제 경기 리플레이');q.wait_for()
 q.locator('canvas').wait_for();pix=q.locator('canvas').evaluate("""c=>{let d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,total=0;for(let i=0;i<d.length;i+=4){if(d[i]>15||d[i+1]>15||d[i+2]>15)total++};return {w:c.width,h:c.height,colors:new Set(Array.from({length:Math.floor(d.length/96)},(_,i)=>d[i*96]+','+d[i*96+1]+','+d[i*96+2])).size,nonblackFraction:total/(c.width*c.height)};}""")
 assert pix['w']>0 and pix['colors']>25 and pix['nonblackFraction']>.5,pix
 capture(p,r['case']+'-replay');p.wait_for_timeout(260);q.get_by_role('button',name='닫기').click()
 assert save(p)==before,'replay changed save';assert p.evaluate("(()=>{let g=window.__game;return g?.courts?.[g.app.sport]?.state?.()?.s?.t})()")==snap,'replay advanced game'
 r['replay']=pix;p.locator('#pauseGo').click()
def run_gl(browser,sport,fallback=False,adaptive=False):
 r={'case':sport+('-adaptive' if adaptive else '-fallback' if fallback else '-webgl'), 'scope':'graphics','gpu_keep_debug':not fallback and not adaptive,'expected':'either' if adaptive else 'canvas2d' if fallback else 'webgl2'}
 ctx=browser.new_context(viewport={'width':844,'height':390},device_scale_factor=1)
 p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 try:
  p.goto(base+('' if fallback or adaptive else '&gpu=keep'));click(p,'settings');click(p,'quality-high');click(p,'fps-30');click(p,'back');click(p,'quick-'+sport);wait(p,'court')
  p.wait_for_timeout(350);p.keyboard.down('ArrowUp');p.wait_for_timeout(400);p.keyboard.up('ArrowUp')
  p.wait_for_timeout(1200 if adaptive else 0);r['frame']=sampled(p);capture(p,r['case']);assert (r['frame']['renderer'] in ['canvas2d','webgl2'] if adaptive else r['frame']['renderer']==r['expected']),r['frame']
  im=Image.open(a.out/(r['case']+'.png')).convert('RGB');q=im.crop((120,70,700,340));colors={(x//8,y//8,z//8) for x,y,z in q.getdata()};r['visible_rgb_bins']=len(colors);assert len(colors)>30,r['visible_rgb_bins']
  # GPU buffer may be discarded after compositing when preserveDrawingBuffer=false.
  # Browser screenshot checks the presented DOM composite, not a stale GL buffer read.
  if r['frame']['renderer']=='webgl2':assert r['frame']['triangles']>100,r['frame']
  replay(p,r);p.locator('#pauseBtn').click();p.locator('#pauseOut').click();wait(p,'hub');r['exit']=True
 except Exception as ex:r['failure']=str(ex)
 r['console_page_errors']=errors;ctx.close();return r
def run_archive(browser,sport):
 r={'case':sport+'-archive','scope':'archive'};ctx=browser.new_context(viewport={'width':844,'height':390},has_touch=True,is_mobile=True,device_scale_factor=1)
 p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 try:
  p.goto(base);click(p,'play-'+sport);click(p,'team-us')
  click(p,'filter-worldcup' if sport=='eleven' else 'filter-league')
  options=p.locator('[data-act^=pick-]');assert options.count()>0,'no archived teams'
  r['chosen_label']=options.first.inner_text();options.first.click()
  click(p,'lineup');wait(p,'lineup');r['lineup_buttons']=p.locator('[data-act^=man-]').count()
  capture(p,r['case']+'-lineup');p.wait_for_timeout(350);click(p,'kick');wait(p,'court');p.keyboard.down('ArrowUp');p.wait_for_timeout(650);p.keyboard.up('ArrowUp')
  m=save(p)['play'][sport]['live'];team=p.evaluate("window.__game.app.matchPack.teams[window.__game.app.play.live.us].legend")
  assert team is True,(r['chosen_label'],m['us']);r['archive_index']=m['us'];r['lineup']=m['line'][0]
  capture(p,r['case']+'-game');replay(p,r)
  p.locator('#pauseBtn').click();p.locator('#pauseOut').click();wait(p,'hub');p.reload();click(p,'play-'+sport)
  n=save(p)['play'][sport]['live'];assert n['us']==m['us'] and n['line'][0]==m['line'][0]
  p.wait_for_timeout(350);click(p,'continue');wait(p,'court');capture(p,r['case']+'-resume')
  p.locator('#pauseBtn').click();p.locator('#pauseOut').click();wait(p,'hub');r['resume']=True
 except Exception as ex:r['failure']=str(ex)
 r['console_page_errors']=errors;ctx.close();return r

def run_manual(browser,sport):
 r={'case':sport+'-manual-manager','scope':'manual'};ctx=browser.new_context(viewport={'width':844,'height':390},has_touch=True,is_mobile=True,device_scale_factor=1)
 p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 try:
  p.goto(base+'&pace=8');click(p,'manager-'+sport);click(p,'manager-start-0');before=save(p)['managers'][sport]
  p.wait_for_timeout(350);click(p,'manager-play');wait(p,'court');p.keyboard.down('ArrowUp');p.wait_for_timeout(350);p.keyboard.up('ArrowUp');p.locator('#pauseBtn').click();p.locator('#pauseOut').click();wait(p,'manager')
  assert save(p)['managers'][sport]==before,'cancelled match changed manager';r['cancel_unchanged']=True
  if sport=='five' and not a.complete_five:
   r['browser_full_completion']='not run (12 min x 4 full regulation; core engine full game separately tested)';r['console_page_errors']=errors;ctx.close();return r
  p.wait_for_timeout(350);click(p,'manager-play');wait(p,'court');capture(p,r['case']+'-start')
  t0=time.monotonic(); break_count=0; swapped=False; loops=0
  while time.monotonic()-t0<(600 if sport=='five' else 120):
   ph=state(p)
   if ph=='manager-match-result':break
   if ph=='manager-match-break':
    break_count+=1
    if not swapped:
     buttons=p.locator('[data-act^=man-]')
     allids=buttons.evaluate_all("(l)=>l.map(e=>[e.dataset.act,e.textContent])")
     count=5 if sport=='five' else 11
     starter=allids[count-1][0]; bench=next((k for k,t in allids[count:] if not t.startswith('GK')),None)
     if bench: click(p,starter);click(p,bench);swapped=True
    click(p,'manager-match-resume');continue
   if ph=='court':
    play=p.evaluate("document.body.dataset.play||''")
    p.keyboard.down('ArrowUp');p.wait_for_timeout(120);p.keyboard.up('ArrowUp')
    if play.startswith('off'):
     p.keyboard.press('KeyX');p.keyboard.down('Space');p.wait_for_timeout(90);p.keyboard.up('Space')
    else:p.keyboard.press('Space')
   p.wait_for_timeout(35);loops+=1
  wait(p,'manager-match-result',3000);capture(p,r['case']+'-result')
  after=save(p)['managers'][sport];assert after['round']==before['round']+1,(before['round'],after['round']);assert len(after['results'])==len(before['results'])+1
  r['completed_result']=after['results'][-1];r['break_count']=break_count;r['swapped']=swapped;r['elapsed']=round(time.monotonic()-t0,2);r['loops']=loops
  assert before['record']['w']+before['record']['d']+before['record']['l']+1==after['record']['w']+after['record']['d']+after['record']['l']
  if p.locator('[data-act=manager-match-replay]').count():
   click(p,'manager-match-replay');p.get_by_role('dialog',name='실제 경기 리플레이').wait_for();p.get_by_role('button',name='닫기').click()
   assert save(p)['managers'][sport]==after,'result replay changed manager';r['result_replay_ok']=True
  click(p,'manager-match-return');wait(p,'manager');p.reload();click(p,'manager-'+sport)
  assert save(p)['managers'][sport]['round']==after['round'] and len(save(p)['managers'][sport]['results'])==len(after['results']),'reload duplicated final'
  play=save(p).get('play',{}).get(sport);assert not play or play['w']+play['d']+play['l']==0,'manager updated exhibition record'
  r['single_commit_after_reload']=True
 except Exception as ex:r['failure']=str(ex)
 r['console_page_errors']=errors;ctx.close();return r
try:
 with sync_playwright() as pw:
  params={'executable_path':a.browser,'headless':True}
  for scope in (['gl','archive','manual'] if a.scope=='all' else [a.scope]):
   if scope=='gl':
    for fallback,adaptive in [(False,False),(True,False),(False,True)]:
     args=['--no-sandbox','--disable-dev-shm-usage']+(['--disable-webgl'] if fallback else ['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
     b=pw.chromium.launch(**params,args=args)
     for sport in ['five','eleven']:
      r=run_gl(b,sport,fallback,adaptive);reports.append(r);print(r,flush=True)
     b.close()
   else:
    b=pw.chromium.launch(**params,args=['--no-sandbox','--disable-dev-shm-usage'])
    for sport in ['five','eleven']:
     r=(run_archive if scope=='archive' else run_manual)(b,sport);reports.append(r);print(r,flush=True)
    b.close()
finally:
 sv.shutdown();(a.out/('integrated-'+a.scope+'.json')).write_text(json.dumps(reports,ensure_ascii=False,indent=2))
if any(x.get('failure') or x.get('console_page_errors') for x in reports):raise SystemExit(1)

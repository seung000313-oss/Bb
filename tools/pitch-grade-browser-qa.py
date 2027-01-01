"""Isolated native-game browser captures for pitch grades and event/result theme.

Starts the actual checkout as a static HTTP site. Fixtures select the actual
rosters, then invoke the same UI functions used by menu/game controls.
Browser capture rAF is limited to approx. 10 fps to avoid headless contention.
The strikeout banner animation is paused at 350ms for reproducible sampling.
This is not a performance test. The final score and strikeout banner are deliberately synthetic event fixtures,
not screenshots of a completed match. No account or existing saves are touched.
"""
import argparse, functools, http.server, json, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

p=argparse.ArgumentParser()
p.add_argument('repo', type=Path)
p.add_argument('out', type=Path)
p.add_argument('chrome')
p.add_argument('--engine',default='2d',choices=['2d','three'])
p.add_argument('--viewport',type=int,choices=[1280,844],default=None)
p.add_argument('--only',choices=['lineup','game','end','preview','all'],default='all')
args=p.parse_args()
args.out.mkdir(parents=True,exist_ok=True)
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.repo.resolve())))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
report=[]
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio'])
 for w,h in [(1280,800),(844,390)]:
  if args.viewport and w!=args.viewport:continue
  ctx=browser.new_context(viewport={'width':w,'height':h},has_touch=w<900,is_mobile=w<900,device_scale_factor=1,service_workers='block')
  pg=ctx.new_page()
  errors=[]
  pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
  pg.add_init_script("const nativeRAF=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=cb=>setTimeout(()=>nativeRAF(cb),90);try{localStorage.setItem('dny_opening_entry',JSON.stringify('auto'));localStorage.setItem('dny_theme',JSON.stringify('v4'))}catch(e){}")
  pg.goto(base+f'/index.html?engine={args.engine}',wait_until='domcontentloaded')
  pg.set_default_timeout(15000)
  pg.wait_for_function("typeof preLineup==='function' && typeof N9PitchGrade!=='undefined' && typeof n9PitchRows==='function'",timeout=20000)
  info={'viewport':[w,h],'engine':args.engine,'filePrefix':str(w)}
  report.append(info)
  try:
   setup=pg.evaluate("""()=>{setMinor(false);setMode('pitch');const team='MLB 2020년대 올스타';const a=setClub(0,team,{specials:false});const b=setClub(1,'2025 한화',{specials:false});S.names=[a,b];S.first=1;const candidates=S.rosters[0].pitchers.filter(p=>!p.blk&&p.role==='SP').map(p=>({p,pitches:n9PitchRows(p)}));candidates.sort((a,b)=>b.pitches.length-a.pitches.length||new Set(b.pitches.map(x=>x.g)).size-new Set(a.pitches.map(x=>x.g)).size);const best=candidates[0]?.p;if(best){S.rosters[0].n9Starter=n9RotationToken(best);S.rosters[0].pitchers=[best,...S.rosters[0].pitchers.filter(p=>p!==best)]}return {a,b,chosen:best?.name,pitches:candidates[0]?.pitches}}""")
   info['setup']=setup
   assert setup['a'] and setup['b'] and setup['chosen'],setup
   if args.only in ('all','lineup','preview'):
    print('setup complete',w,flush=True);pg.evaluate('preLineup(0)')
    chip=pg.locator('.n9-lu-shell [data-n9-pitch-group]')
    chip.first.wait_for(timeout=10000)
    chip.first.scroll_into_view_if_needed()
    # Center the actual pitching section in the scrolling line-up modal.
    pg.evaluate("""()=>{const el=document.querySelector('.n9-lu-shell [data-n9-pitch-group]');const s=el.closest('section[data-n9-pitch-group]');(s?.querySelector('h4')||el).scrollIntoView({block:'start'})}""")
    pg.wait_for_timeout(250)
    info['lineupSections']=chip.count()
    info['lineupChips']=pg.locator('.n9-lu-shell .n9-pitch-chip').count()
    pg.screenshot(path=str(args.out/(f'lineup-simple-{w}.png' if args.only=='preview' else f'lineup-pitch-{w}.png')),timeout=15000)
    if args.only=='preview':
     name=pg.locator('[data-n9-pitch-group] [data-n9-lu-detail]').first;name.click(timeout=7000)
     detail=pg.locator('.n9-lu-detail');detail.wait_for(timeout=7000);info['lineupDetailPitches']=detail.locator('.n9-pitch-chip').count()
     assert info['lineupDetailPitches']>=3
     detail.screenshot(path=str(args.out/f'lineup-detail-{w}.png'),timeout=15000)
     pg.locator('#n9LuBack').click(timeout=7000)
    if args.only=='lineup':
     info['pass']=True;info['pageErrors']=errors;print(json.dumps(info,ensure_ascii=False),flush=True);ctx.close();continue
   print('starting native game',w,flush=True);pg.evaluate("""()=>{closeModal();startGame(undefined,{specials:false});closeOverlay();G.halt=false;st.mode='ready';updateHUD();syncButtons();}""")
   print('game started',w,flush=True);btns=pg.locator('#pbtns button[data-pitch-grade]')
   btns.first.wait_for(timeout=10000)
   pg.wait_for_timeout(300)
   info['pitcher']=pg.evaluate('fieldTeam().pitcher.name')
   info['buttons']=btns.evaluate_all('(es)=>es.map(e=>({text:e.innerText,grade:e.dataset.pitchGrade,color:getComputedStyle(e).color,border:getComputedStyle(e).borderColor}))')
   assert len(info['buttons'])>=3,info['buttons']
   assert all(b['grade'] in 'SABC' for b in info['buttons']),info['buttons']
   if args.only=='preview':assert all(not any(line.strip() in ('S','A','B','C') for line in b['text'].splitlines()) for b in info['buttons']),info['buttons']
   if args.only in ('all','game','preview'):pg.screenshot(path=str(args.out/(f'ingame-coloronly-{w}.png' if args.only=='preview' else f'ingame-pitch-{w}.png')),timeout=15000)
   if args.only in ('game','preview'):
    info['pass']=True;info['pageErrors']=errors;print(json.dumps(info,ensure_ascii=False),flush=True);ctx.close();continue
   print('event fixture starting',w,flush=True);pg.evaluate("(()=>{G.halt=true;showBanner('헛스윙 삼진','k','5K',true);for(const a of document.querySelector('#banner').getAnimations({subtree:true})){a.currentTime=350;a.pause()}})()")
   print('event fixture ready',w,flush=True)
   pg.wait_for_timeout(200)
   info['eventText']=pg.locator('#banner').inner_text()
   assert '헛스윙 삼진' in info['eventText']
   info['eventStyle']=pg.locator('#banner').evaluate('(e)=>({opacity:getComputedStyle(e).opacity,ink:getComputedStyle(e.querySelector(".t")).color})')
   pg.screenshot(path=str(args.out/f'ingame-event-{w}.png'),timeout=15000)
   print('banner captured',w,flush=True);pg.evaluate("""()=>{G.away.ls=[1,0,2];G.home.ls=[0,1,3];G.inning=3;G.half=1;Object.assign(G.home.lineup[0].st,{pa:4,ab:4,h:3,hr:1,rbi:3});endGame()}""")
   print('ending fixture called',w,flush=True);pg.locator('#ovp #bxB').wait_for(state='visible',timeout=8000)
   pg.wait_for_timeout(300)
   info['resultText']=pg.locator('#ovp').inner_text()[:400]
   info['resultStyle']=pg.locator('#ovp').evaluate('(e)=>({background:getComputedStyle(e).backgroundColor,border:getComputedStyle(e).border,btn:getComputedStyle(e.querySelector("#bxB")).backgroundColor})')
   pg.screenshot(path=str(args.out/f'game-end-{w}.png'),timeout=15000)
   info['pass']=True
  except Exception as e:
   info['pass']=False;info['error']=str(e)
   try:pg.screenshot(path=str(args.out/f'error-{w}.png'),timeout=5000)
   except Exception:pass
  info['pageErrors']=errors
  print(json.dumps(info,ensure_ascii=False),flush=True)
  ctx.close()
 browser.close()
(args.out/'native-qa-results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
assert all(r['pass'] and not r['pageErrors'] for r in report),report

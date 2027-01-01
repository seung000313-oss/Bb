"""Actual isolated Nine native UI movement check (no saved accounts).
Usage: python tools/pitch-grade-move-browser.py /path/to/chrome-headless-shell
"""
import functools,http.server,threading,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
class H(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
sv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(H,directory=str(root)));threading.Thread(target=sv.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{sv.server_port}'
with sync_playwright() as p:
 br=p.chromium.launch(executable_path=sys.argv[1],args=['--no-sandbox','--disable-dev-shm-usage','--mute-audio'])
 pg=br.new_page(viewport={'width':1280,'height':800},service_workers='block')
 errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
 pg.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base) else route.abort())
 pg.add_init_script("const r=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>setTimeout(()=>r(f),70);localStorage.setItem('dny_opening_entry',JSON.stringify('auto'));localStorage.setItem('dny_theme',JSON.stringify('v4'))")
 pg.goto(base+'/index.html?engine=2d',wait_until='domcontentloaded');pg.set_default_timeout(12000)
 pg.wait_for_function("typeof preLineup==='function'&&typeof N9PitchGrade!=='undefined'")
 pg.evaluate("""()=>{setMinor(false);setMode('pitch');const a=setClub(0,'MLB 2020년대 올스타',{specials:false});const b=setClub(1,'2025 한화',{specials:false});S.names=[a,b];S.first=1;preLineup(0)}""")
 a=pg.evaluate('S.rosters[0].lineup.slice(0,2).map(p=>p.name)')
 pg.locator('[data-n9-move="l:0"]').click();assert pg.locator('[data-n9-move="l:0"]').get_attribute('aria-pressed')=='true'
 pg.locator('[data-n9-move="l:1"]').click();assert pg.evaluate('S.rosters[0].lineup.slice(0,2).map(p=>p.name)')==a[::-1]
 x=pg.evaluate('n9Rotation(S.rosters[0].pitchers).slice(0,2).map(p=>p.name)')
 pg.locator('[data-n9-move="r:0"]').click();pg.locator('[data-n9-move="r:1"]').click();assert pg.evaluate('n9Rotation(S.rosters[0].pitchers).slice(0,2).map(p=>p.name)')==x[::-1]
 y=pg.evaluate('S.rosters[0].bench[0].name')
 pg.locator('[data-n9-move="b:0"]').click();pg.locator('[data-n9-move="l:0"]').click();assert pg.evaluate('S.rosters[0].lineup[0].name')==y
 pg.locator('[data-n9-move-slot="l:0"] [data-n9-lu-detail]').click();assert pg.locator('.n9-lu-detail').is_visible();pg.locator('#n9LuBack').click()
 # Real pointer drag, same handle and target visible
 first=pg.locator('[data-n9-move="l:0"]');second=pg.locator('[data-n9-move="l:1"]');first.scroll_into_view_if_needed();aa=first.bounding_box();bb=second.bounding_box()
 z=pg.evaluate('S.rosters[0].lineup.slice(0,2).map(p=>p.name)')
 pg.mouse.move(aa['x']+12,aa['y']+12);pg.mouse.down();pg.mouse.move(bb['x']+12,bb['y']+12,steps=8);pg.mouse.up();pg.wait_for_timeout(300)
 assert pg.evaluate('S.rosters[0].lineup.slice(0,2).map(p=>p.name)')==z[::-1]
 print('PASS native lineup tap, starter swap, bench insertion, click details, real mouse drag; JS errors:',errors)
 opts=pg.locator('select[data-pos="0"] option').evaluate_all('(xs)=>xs.map(x=>({value:x.value,fit:x.dataset.positionFit,color:getComputedStyle(x).color}))')
 assert len(opts)==9 and all(o['color']==('rgb(255, 255, 255)' if o['fit']=='yes' else 'rgb(255, 98, 105)') for o in opts)
 red=next((o['value'] for o in opts if o['fit']=='no'),None);assert red
 pg.locator('select[data-pos="0"]').select_option(red)
 pp=pg.evaluate('S.rosters[0].lineup.map(p=>p.pos)');assert pp[0]==red and len(set(pp))==9
 pg.locator('select[data-pos="0"]').select_option('DH')
 pp=pg.evaluate('S.rosters[0].lineup.map(p=>p.pos)');assert pp[0]=='DH' and len(set(pp))==9
 print('PASS pregame red/white option colors, incompatible pin and DH all unique')

 pg.evaluate("""()=>{closeModal();startGame(undefined,{specials:false});closeOverlay();G.halt=false;st.mode='ready';updateHUD();syncButtons();lineupModal(G.teams.indexOf(fieldTeam()))}""")
 before=pg.evaluate('fieldTeam().lineup.map(p=>p.pos)')
 pg.locator('[data-n9-move="l:0"]').click();pg.locator('[data-n9-move="l:1"]').click()
 after=pg.evaluate('fieldTeam().lineup.map(p=>p.pos)'); assert after[0]==before[1] and len(set(after))==9
 assert pg.locator('[data-n9-move="pc:0"]').count()==1
 old=pg.evaluate('fieldTeam().pitcher.name');new=pg.evaluate('fieldTeam().bullpen[0].name')
 pg.locator('[data-n9-move="pc:0"]').click();pg.locator('[data-n9-move="bp:0"]').click()
 assert pg.evaluate('fieldTeam().pitcher.name')==new
 assert pg.evaluate('(name)=>fieldTeam().used.some(p=>p.name===name)',old)
 print('PASS live two-tap legal field position and pitcher substitution; JS errors:',errors)
 assert not errors
 br.close()

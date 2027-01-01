from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import json,os
root=Path(__file__).resolve().parents[1];out=root.parent/'team-links-shots';out.mkdir(exist_ok=True)
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(root)));Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('BB_CHROME','/tmp/nine-pitch-headless/chrome-headless-shell-linux64/chrome-headless-shell'),args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 for width,height in [(1440,900),(390,844)]:
  ctx=browser.new_context(viewport={'width':width,'height':height},has_touch=width<500,service_workers='block')
  ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
  p=ctx.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.add_init_script("localStorage.setItem('dny_opening_entry',JSON.stringify('auto'))");p.goto(base+'/index.html?engine=2d',wait_until='domcontentloaded');p.wait_for_function("window.ManagerMode&&document.querySelector('#stMg')")
  p.evaluate("document.querySelector('#stMg').click()")
  loc=lambda a:p.locator("#managerHost").locator(f'[data-act="{a}"]')
  def click(a):loc(a).first.click(timeout=20000)
  click('pick:c02');click('tab:league')
  teams=p.locator('#managerHost').locator('[data-act^="team:"]');assert teams.count()==10
  ids=teams.evaluate_all("els=>els.map(e=>e.dataset.act.slice(5))")
  save=p.evaluate("JSON.parse(localStorage.getItem('dny-manager:save'))")
  assert save['scoutLevel']=='full'
  checked=[]
  for cid in ids:
   click('team:'+cid)
   roster=p.locator('#managerHost').locator('[data-act^="team-player:"]')
   expected=[x for x in save['players'].values() if x.get('club')==cid]
   assert roster.count()==len(expected),(cid,roster.count(),len(expected))
   checked.append(len(expected))
   if cid!=save['me']:
    # last player outside any top leaderboard is still discoverable
    row=roster.last; pid=row.get_attribute('data-act').split(':')[1]; player=save['players'][pid]
    loc('team-search').fill(player['name']);assert roster.count()>=1;loc('team-player:'+pid).click()
    assert p.locator('#managerHost').locator('.sig-profile').count()==1
    assert p.locator('#managerHost').locator('[data-stat]').count()>=8
    click('back-team');assert loc('team-search').input_value()==player['name']
   click('close')
  if width==1440:p.screenshot(path=str(out/'standings.png'))
  target=next(cid for cid in ids if cid!=save['me'])
  for level in ['partial','mostly','hidden']:
   click('manager-settings');loc('scout-level').select_option(level);click('close')
   click('team:'+target)
   loc('team-role').select_option('pit');p.locator('#managerHost').locator('[data-act^="team-player:"]').first.click()
   profile=p.locator('#managerHost').locator('.sig-profile');assert profile.get_attribute('data-scout-level')==level
   assert profile.locator('svg').count()==0 and profile.locator('.sp-track').count()==0
   vals=profile.locator('[data-stat] b').all_inner_texts()
   if level=='hidden':
    assert len(vals)<=3 and all('~' in x for x in vals)
    assert all(not x for x in profile.locator('[data-stat] b').evaluate_all("els=>els.map(e=>e.style.color)"))
    if width==1440:p.screenshot(path=str(out/'hidden-profile.png'))
   elif level=='partial':assert sum('~' not in x for x in vals)==2
   else:assert all('~' in x for x in vals)
   click('back-team');click('close')
  click('team:'+save['me']);p.locator('#managerHost').locator('[data-act^="team-player:"]').first.click();assert p.locator('#managerHost').locator('.sig-profile [data-stat]').count()>=8;click('close')
  click('manager-settings');loc('foreign-refresh-limit').check();click('close')
  verify=p.evaluate("JSON.parse(localStorage.getItem('dny-manager:save'))");assert verify['foreignRefreshLimit'] and verify['scoutLevel']=='hidden'
  click('tab:market');click('mk:foreign')
  for i in range(5):click('foreign-refresh')
  assert loc('foreign-refresh').is_disabled();click('fk:asia');assert not loc('foreign-refresh').is_disabled()
  click('tab:league');click('team:'+target)
  if width==1440:p.screenshot(path=str(out/'opponent-roster.png'))
  assert not errors,errors
  print(json.dumps({'viewport':[width,height],'allTeamCounts':checked,'allFourDisclosureModes':True,'ordinaryCap5':True,'asiaIndependent':True,'errors':errors}),flush=True);ctx.close()
 browser.close()

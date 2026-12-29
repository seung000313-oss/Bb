#!/usr/bin/env python3
import argparse, functools, http.server, json, pathlib, threading
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('dist');p.add_argument('out',type=pathlib.Path);p.add_argument('browser');a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=a.dist));threading.Thread(target=s.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{s.server_port}/?debug&seed=7&pace=4'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=a.browser,args=['--no-sandbox','--disable-gpu'])
 for w,h in [(390,844),(844,390)]:
  ctx=b.new_context(viewport={'width':w,'height':h},has_touch=True,is_mobile=True,device_scale_factor=1)
  q=ctx.new_page();errors=[];q.on('pageerror',lambda e:errors.append(str(e)))
  q.goto(base);build=q.locator('html').get_attribute('data-build')
  def click(id):q.locator(f'[data-act="{id}"]').first.click(timeout=10000)
  click('play-five');click('historical-rosters');q.get_by_label('시즌',exact=True).wait_for()
  assert q.get_by_label('시즌',exact=True).locator('option').count()==10
  q.get_by_label('구단',exact=True).select_option(label='보스턴')
  assert q.get_by_text('PTS',exact=True).is_visible()
  assert 'Jayson Tatum' in q.locator('tbody').inner_text()
  q.screenshot(path=str(a.out/f'{w}-nba-records.png'),timeout=15000)
  click('archive-back');click('team-us');click('filter-season')
  assert q.get_by_label('스쿼드 시즌').locator('option').count()==3
  q.get_by_label('스쿼드 시즌').select_option('2025-26')
  click('pick-NBA2026-BOS');click('team-them');click('filter-season');click('pick-NBA2026-NYK')
  click('lineup');q.wait_for_timeout(260);click('kick');q.wait_for_timeout(700)
  q.keyboard.down('Space');q.wait_for_timeout(400);q.keyboard.up('Space');q.wait_for_timeout(1400)
  v=q.evaluate("()=>{let x=window.__game;return {teams:x.app.matchPack.teams.length,base:x.app.pack.teams.length,our:x.app.matchPack.teams[x.courts.five.state().game.us].id,them:x.app.matchPack.teams[x.courts.five.state().game.them].id,t:x.courts.five.state().s.t}}")
  assert v['our']=='NBA2026-BOS' and v['them']=='NBA2026-NYK' and v['base']==30 and v['teams']==121 and v['t']>=0,v
  q.screenshot(path=str(a.out/f'{w}-historic-game.png'),timeout=15000)
  q.locator('#pauseBtn').click();q.wait_for_timeout(200)
  # Reload actual checkpoint and verified same teams stored, without manipulating browser storage.
  before=q.evaluate("JSON.parse(localStorage.getItem('signature-sports:save')).play.five")
  assert before['live'] and before['live']['us']>=36 and before['live']['them']>=36
  q.reload();click('play-five');q.wait_for_timeout(350);click('continue');q.wait_for_timeout(700)
  if q.evaluate("document.body.dataset.phase")!='court': print('resume phase',q.evaluate("document.body.dataset.phase"),before['live']['phase'],q.locator('#screen').inner_text()[:250],flush=True)
  q.wait_for_function("window.__game?.courts?.five?.state() !== null",timeout=10000)
  v2=q.evaluate("()=>{let x=window.__game;return {our:x.app.matchPack.teams[x.courts.five.state().game.us].id,them:x.app.matchPack.teams[x.courts.five.state().game.them].id}}")
  assert v2=={'our':'NBA2026-BOS','them':'NBA2026-NYK'},v2
  q.goto(base);click('play-eleven');click('historical-rosters');q.get_by_label('시즌',exact=True).wait_for()
  assert q.get_by_label('시즌',exact=True).locator('option').count()==10
  q.get_by_label('시즌',exact=True).select_option(label='2017-18')
  q.get_by_label('구단',exact=True).select_option(label='Burnley')
  assert 'Nkoudou Mbida, Georges-Kevin' in q.locator('tbody').inner_text()
  assert q.get_by_text('공식 원문에 BUR/TOT 중복 기재',exact=False).is_visible()
  q.screenshot(path=str(a.out/f'{w}-pl-records.png'),timeout=15000)
  assert not errors,errors
  print(json.dumps({'build':build,'viewport':[w,h],'nba':v,'reloadTeams':v2,'plSeasons':10,'errors':errors},ensure_ascii=False),flush=True)
  ctx.close()
 b.close();s.shutdown()

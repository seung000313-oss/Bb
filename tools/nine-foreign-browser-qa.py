"""Actual manager browser QA against a disposable local save, never the player's save."""
import argparse,functools,http.server,threading,json
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('repo',type=Path);p.add_argument('out',type=Path);p.add_argument('chrome');args=p.parse_args();args.out.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(args.repo)));threading.Thread(target=srv.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
 for width,height in [(390,844),(1280,800)]:
  ctx=browser.new_context(viewport={'width':width,'height':height},has_touch=width<500,is_mobile=width<500,device_scale_factor=1,service_workers='block');pg=ctx.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)));pg.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort());pg.goto(base+'/index.html?engine=2d',wait_until='domcontentloaded');pg.wait_for_function("!!window.ManagerMode && !!document.querySelector('#stMg')",timeout=20000);pg.locator('#stMg').click()
  root=pg.locator('#managerHost');act=lambda k:root.locator(f'[data-act="{k}"]').first;tap=lambda k:act(k).click();save=lambda:pg.evaluate("JSON.parse(localStorage.getItem('dny-manager:save'))");shot=lambda k:pg.screenshot(path=str(args.out/f'{width}-{k}.png'))
  root.locator('[data-act^="pick:"]').first.click();assert save()['phase']=='market';tap('foreign-home');assert '외국인 계약 현황' in root.evaluate('(e)=>e.shadowRoot.innerText||e.shadowRoot.textContent');shot('foreign-tab');s=save();team=s['me'];players=s['players'];own=[x for x in players.values() if x.get('club')==team and x.get('foreignCategory')=='ordinary' and not x.get('foreignTempFor')];assert 0<=len(own)<=3
  # Choose a candidate of the same role to replace one contracted player, or an empty slot.
  act('fk:ordinary').click();candidates=root.locator('[data-act^="foreign-sign:"]');assert candidates.count()>0
  cut=own[0] if own else None
  if cut:
   token='투수' if cut.get('isP') else '타자'; matched=None
   for i in range(candidates.count()):
    row=candidates.nth(i);label=row.inner_text()
    if (cut.get('isP') and any(x in label for x in ['선발','구원','투수'])) or (not cut.get('isP') and any(x in label for x in ['타자','내야','외야','유격','포수','1루','2루','3루','좌익','우익','중견','지명'])):matched=row;break
   candidate=matched if matched is not None else candidates.first
  else:candidate=candidates.first
  cid=candidate.get_attribute('data-act').split(':',1)[1];candidate.click();assert act('foreign-usd').count();shot('contract-sheet');baseline=save();field=act('foreign-usd');valid=field.input_value();field.fill('9999999');tap('foreign-confirm');assert act('foreign-usd').count();assert save()==baseline,'invalid signing modified save';field.fill(valid)
  if cut:act('foreign-replace').select_option(cut['id'])
  tap('foreign-confirm');after=save();assert cid in after['players'] and after['players'][cid]['club']==team,(cid,root.evaluate('(e)=>e.shadowRoot.innerText||e.shadowRoot.textContent')[-1500:]);new=after['players'][cid];assert new['name']!=new['fullName'] and new['name'] in new['fullName'];assert len([x for x in after['players'].values() if x.get('club')==team and x.get('foreignCategory')=='ordinary' and not x.get('foreignTempFor')])<=3;shot('contract-complete')
  act('fk:asia').click();assert root.locator('[data-act^="foreign-sign:"]').count()>0;shot('asia-quarter')
  # Read-only player profile is displayed from actual roster and does not alter the saved league.
  before=save();tap('foreign-profile:'+cid);card=root.locator('[data-act="player-profile-card"]');assert card.count() and ('구종 분포' in card.inner_text() if new.get('isP') else '핫' in card.inner_text());shot('foreign-profile');assert save()==before;tap('close')
  pg.reload(wait_until='domcontentloaded');pg.wait_for_function("!!window.ManagerMode && !!document.querySelector('#stMg')");pg.locator('#stMg').click();assert save()==before;assert not errors,errors
  print(json.dumps({'viewport':[width,height],'signed':{k:new.get(k) for k in ['name','fullName','foreignNation','foreignCategory','foreignUSD']},'invalid_cap_rejected':True,'save_reload':True,'profile':True},ensure_ascii=False),flush=True);ctx.close()
 browser.close()

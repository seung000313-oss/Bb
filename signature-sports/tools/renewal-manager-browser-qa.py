#!/usr/bin/env python3
"""User-facing manager, graphics preferences, career asset/quick flows. Isolated browser fixture only."""
import argparse, contextlib, functools, http.server, json, pathlib, threading
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('dist');p.add_argument('output',type=pathlib.Path);p.add_argument('browser');a=p.parse_args()
a.output.mkdir(parents=True,exist_ok=True)
class Silent(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*x):pass
sv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Silent,directory=a.dist))
threading.Thread(target=sv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{sv.server_port}/?debug&seed=7'
reports=[]
def take(pg,tag): pg.screenshot(path=str(a.output/(tag+'.png')))
def click(pg,act): pg.locator(f'[data-act="{act}"]').click(timeout=10000)
def save(pg): return pg.evaluate("JSON.parse(localStorage.getItem('signature-sports:save'))")
def fit(pg): return pg.evaluate("({width:innerWidth,scroll:document.documentElement.scrollWidth})")
def check_fit(pg):
 r=fit(pg); assert r['scroll']<=r['width']+1,r
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.browser,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
  for label,w,h,touch in [('desktop',1280,800,False),('phone',390,844,True)]:
   for sport in ['five','eleven']:
    tag=f'{sport}-{label}'; r={'sport':sport,'viewport':[w,h],'steps':[],'failed':None}
    c=b.new_context(viewport={'width':w,'height':h},has_touch=touch,is_mobile=touch,device_scale_factor=2 if touch else 1)
    pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    try:
     pg.goto(url);pg.locator(f'[data-act=manager-{sport}]').wait_for(timeout=15000)
     click(pg,'settings'); check_fit(pg); take(pg,tag+'-settings')
     click(pg,'quality-high');click(pg,'fps-30');click(pg,'theme-arena' if sport=='five' else 'theme-pitch')
     setting=save(pg)['settings'];assert setting['quality']=='high' and setting['fps']==30 and setting['theme']==('arena' if sport=='five' else 'pitch'),setting
     click(pg,'back');r['steps'].append('graphics/frame/theme save')
     click(pg,'manager-'+sport);click(pg,'manager-start-0')
     m=save(pg)['managers'][sport];assert m['year']==0 and m['round']==0 and len(m['lineup'])==(5 if sport=='five' else 11),m['lineup']
     check_fit(pg);take(pg,tag+'-overview');r['steps'].append('real manager origin')
     click(pg,'manager-tab-tactics');click(pg,'tactic-style-attack');click(pg,'tactic-tempo-fast');click(pg,'tactic-rotation-deep')
     assert save(pg)['managers'][sport]['tactic']==m['tactic'],'tactics changed before apply'
     click(pg,'tactic-apply');m=save(pg)['managers'][sport];assert m['tactic']=={'style':'attack','tempo':'fast','rotation':'deep'},m['tactic']
     check_fit(pg);take(pg,tag+'-tactics');r['steps'].append('atomic tactics')
     click(pg,'manager-tab-squad');line=m['lineup'][:];click(pg,'line-1');click(pg,'line-2')
     m=save(pg)['managers'][sport];assert m['lineup'][1]==line[2] and m['lineup'][2]==line[1],m['lineup']
     check_fit(pg);take(pg,tag+'-squad');r['steps'].append('lineup swap persisted')
     pg.locator('[data-act^="detail-"]').first.click();sel=pg.get_by_label('훈련 방식');v=sel.locator('option').nth(1).get_attribute('value');sel.select_option(v)
     m=save(pg)['managers'][sport];assert any(x.get('training')==v for x in m['roster']),v
     click(pg,'close-detail');r['steps'].append('individual training persisted')
     click(pg,'manager-tab-market');take(pg,tag+'-market')
     enabled=pg.locator('[data-act^=sign-]:enabled')
     r['market_candidates']=pg.locator('[data-act^=sign-]').count()
     if enabled.count()>0:
      prev=save(pg)['managers'][sport];enabled.first.click();new=save(pg)['managers'][sport]
      assert new['budget']<prev['budget'] and len(new['roster'])>=len(prev['roster']), 'transfer no effect'
      r['steps'].append('transfer money and roster updated')
     else: r['steps'].append('no affordable market candidate in selected disposable seed')
     click(pg,'manager-tab-overview');click(pg,'advance-5')
     m=save(pg)['managers'][sport];assert m['round']==5,m['round'];assert m['table'][m['team']]['w']+m['table'][m['team']]['d']+m['table'][m['team']]['l']>0
     click(pg,'manager-tab-table');check_fit(pg);take(pg,tag+'-table')
     click(pg,'manager-tab-leaders');check_fit(pg);take(pg,tag+'-leaders')
     click(pg,'manager-tab-news');check_fit(pg);take(pg,tag+'-news')
     r['steps'].append('simulation table/leaders/news')
     click(pg,'manager-tab-overview');click(pg,'advance-99')
     m=save(pg)['managers'][sport];assert m['phase']=='summary' and len(m['history'])==1,m['phase'];assert m['champion'] is not None and len(m['awards'])>0
     take(pg,tag+'-summary');r['steps'].append('complete full season and awards')
     r['season']={'rounds':m['round'],'history':len(m['history']),'awards':len(m['awards']),'budget':m['budget'],'roster':len(m['roster'])}
     click(pg,'manager-next');m=save(pg)['managers'][sport];assert m['year']==1 and m['round']==0 and len(m['history'])==1
     pg.reload();click(pg,'manager-'+sport);v=save(pg)['managers'][sport];assert v['year']==1 and v['round']==0 and v['history']==m['history'] and v['lineup']==m['lineup']
     r['steps'].append('next season & reload retained')
     click(pg,'manager-home');click(pg,'career-'+sport);pg.locator('#pname').fill('QA 테스트');click(pg,'start');pg.wait_for_function("document.body.dataset.phase==='home'")
     click(pg,'tab-assets');check_fit(pg);take(pg,tag+'-assets');click(pg,'tab-home');pg.wait_for_timeout(350);click(pg,'quick-season');pg.wait_for_timeout(150)
     v=save(pg)['careers'][sport];assert v['phase']!='block',v['phase']
     take(pg,tag+'-quick');r['steps'].append('career assets and quick season real UI')
    except Exception as e:r['failed']=str(e)
    r['errors']=errs;print(tag,r['steps'],r['failed'],errs,flush=True);reports.append(r);c.close()
  b.close()
finally:
 sv.shutdown();(a.output/'manager-browser.json').write_text(json.dumps(reports,ensure_ascii=False,indent=2))
if any(x['failed'] or x['errors'] for x in reports):raise SystemExit(1)

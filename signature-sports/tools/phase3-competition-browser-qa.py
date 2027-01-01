#!/usr/bin/env python3
"""Real manager competition views after advancing actual manager model via UI."""
import argparse,functools,http.server,json,pathlib,threading,base64,time
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('dist');p.add_argument('out',type=pathlib.Path);p.add_argument('browser');a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*x):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=a.dist));threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_port}/?debug&seed=7';report=[]
def click(p,k):p.locator(f'[data-act="{k}"]').click(timeout=12000)
def save(p,sp):return p.evaluate("sp=>JSON.parse(localStorage.getItem('signature-sports:save')).managers[sp]",sp)
def cap(p,n):
 c=p.context.new_cdp_session(p)
 try:(a.out/(n+'.png')).write_bytes(base64.b64decode(c.send('Page.captureScreenshot',{'format':'png','fromSurface':True,'captureBeyondViewport':False})['data']))
 finally:c.detach()
def run(b,sp,viewport):
 r={'sport':sp,'viewport':viewport};ctx=b.new_context(viewport={'width':viewport[0],'height':viewport[1]},has_touch=viewport[0]<900,is_mobile=viewport[0]<900);p=ctx.new_page();err=[];p.on('pageerror',lambda e:err.append(str(e)))
 try:
  p.goto(url);r['build']=p.locator('html').get_attribute('data-build');click(p,'manager-'+sp);click(p,'manager-start-0');p.wait_for_timeout(450)
  for i in range(4):
   if p.locator('[data-act=manager-next]').count():break
   click(p,'advance-99');p.wait_for_timeout(300)
  s=save(p,sp);assert s['phase']=='summary';r['champion']=s['champion'];r['awards']=len(s['awards'])
  click(p,'manager-tab-table');drop=p.get_by_role('combobox',name='대회 선택');opts=drop.locator('option').evaluate_all('(all)=>all.map(x=>[x.value,x.textContent])');r['competitions']=opts
  assert len(opts)>=2 and any(k=='regular' for k,v in opts)
  checks=[]
  for k,v in opts:
   drop.select_option(k);pg=p.locator('.manager-competition-page')
   assert v in pg.locator('.competition-heading').inner_text();check={'id':k,'tableRows':pg.locator('tbody tr').count(),'title':pg.locator('.competition-heading').inner_text()}
   if k in ['regular','playoff','playin','nba-cup','league-cup','champions'] and viewport[0]<900:cap(p,f'{sp}-{viewport[0]}-{k}')
   checks.append(check)
  r['views']=checks
  click(p,'manager-tab-leaders');sel=p.get_by_role('combobox',name='대회 선택')
  for k,v in opts:sel.select_option(k);assert p.locator('.manager-record-page').count()==1
  r['leaders']=True
  click(p,'manager-tab-history');h=p.get_by_role('combobox',name='통산 대회')
  if h.count():
   for k,v in h.locator('option').evaluate_all('(all)=>all.map(x=>[x.value,x.textContent])'):h.select_option(k)
  r['history']=True
  r['overflow']=p.evaluate("document.documentElement.scrollWidth > innerWidth+1")
  assert not r['overflow']
  assert save(p,sp)==s,'view/filter mutated saved competition result'
  p.reload();click(p,'manager-'+sp);assert save(p,sp)==s;r['reload']=True
 except Exception as ex:r['failure']=str(ex)
 r['page_errors']=err;report.append(r);print(json.dumps(r,ensure_ascii=False),flush=True);ctx.close()
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.browser,args=['--no-sandbox','--disable-dev-shm-usage'])
  for sp in ['five','eleven']:
   for size in [(1280,720),(390,844)]:run(b,sp,size)
  b.close()
finally:
 srv.shutdown();(a.out/'competition-results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
if any(x.get('failure') or x['page_errors'] for x in report):raise SystemExit(1)

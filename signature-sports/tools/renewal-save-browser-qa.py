#!/usr/bin/env python3
"""Real UI old-v1 export import and invalid save rejection, on disposable local origin."""
import argparse,functools,http.server,json,pathlib,tempfile,threading
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('dist');p.add_argument('old',type=pathlib.Path);p.add_argument('out',type=pathlib.Path);p.add_argument('browser');a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class Silent(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
sv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Silent,directory=a.dist));threading.Thread(target=sv.serve_forever,daemon=True).start()
old=json.loads(a.old.read_text());bad=json.loads(a.old.read_text());bad['play']['five']['live']['score']=[-3,0];result={}
try:
 with sync_playwright() as pw,tempfile.TemporaryDirectory() as t:
  badp=pathlib.Path(t)/'bad.json';badp.write_text(json.dumps(bad))
  b=pw.chromium.launch(executable_path=a.browser,args=['--no-sandbox','--disable-dev-shm-usage']);p=b.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(f'http://127.0.0.1:{sv.server_port}/?debug&seed=7');p.locator('[data-act=settings]').click()
  p.locator('#file').set_input_files(str(a.old));p.locator('[data-act=yes]').wait_for();p.wait_for_timeout(450);p.locator('[data-act=yes]').click()
  def get():return p.evaluate("JSON.parse(localStorage.getItem('signature-sports:save'))")
  v=get()
  for sport in ['five','eleven']:
   for k,w in old['careers'][sport]['p'].items():assert v['careers'][sport]['p'][k]==w,(sport,k)
   for j,history in enumerate(old['careers'][sport]['hist']):
    for k,w in history.items():assert v['careers'][sport]['hist'][j][k]==w,(sport,j,k)
   for key,w in old['play'][sport]['live']['pl'].items():assert v['play'][sport]['live']['pl'][key][:len(w)]==w
   assert v['play'][sport]['live']['line']==old['play'][sport]['live']['line']
  result['imported_legacy']=True;p.screenshot(path=str(a.out/'legacy-import.png'))
  p.locator('#file').set_input_files(str(badp));p.wait_for_timeout(250)
  assert p.locator('[data-act=yes]').count()==0 and get()==v,'invalid upload modified state'
  result['invalid_rejected']=True
  p.locator('[data-act=back]').click();p.reload();p.locator('[data-act=career-five]').wait_for()
  assert get()==v;result['reloaded']=True;p.screenshot(path=str(a.out/'legacy-hub.png'))
  result['page_errors']=errors;assert not errors,errors;b.close()
finally:
 sv.shutdown();(a.out/'save-browser.json').write_text(json.dumps(result,ensure_ascii=False,indent=2));print(result,flush=True)

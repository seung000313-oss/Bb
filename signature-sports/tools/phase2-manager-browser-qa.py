#!/usr/bin/env python3
"""Actual UI manager match checkpoint, cancellation, atomic tactics and resume test."""
import argparse,functools,http.server,json,pathlib,threading,time
from playwright.sync_api import sync_playwright
q=argparse.ArgumentParser();q.add_argument('dist');q.add_argument('out',type=pathlib.Path);q.add_argument('browser');q.add_argument('--finish-five',action='store_true');a=q.parse_args();a.out.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*x):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=a.dist));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}/?debug&seed=7&pace=8';report=[]
def click(p,k):p.locator(f'[data-act="{k}"]').click(timeout=15000)
def save(p,s):return p.evaluate("sp=>JSON.parse(localStorage.getItem('signature-sports:save')).managers[sp]",s)
def phase(p):return p.evaluate("document.body.dataset.phase")
def wait(p,ph,timeout=15000):
 end=time.monotonic()+timeout/1000
 while time.monotonic()<end:
  if phase(p)==ph:return
  p.wait_for_timeout(100)
 raise AssertionError('phase did not reach '+ph+'; actual '+str(phase(p)))
def cap(p,n):p.screenshot(path=str(a.out/(n+'.png')))
def live(p,s):return save(p,s)['live']
def drive(p,dur=.25):
 p.keyboard.down('ArrowUp');p.wait_for_timeout(int(dur*1000));p.keyboard.up('ArrowUp')
 if p.evaluate("document.body.dataset.play||''").startswith('off'):
  p.keyboard.press('KeyX');p.keyboard.down('Space');p.wait_for_timeout(75);p.keyboard.up('Space')
 else:p.keyboard.press('Space')
def wait_checkpoint(p,s):
 for i in range(120):
  if phase(p)!='court':break
  drive(p)
  g=live(p,s)['game']
  if g['turn']>0 and g['phase']=='play':return g
 raise AssertionError('advance checkpoint timed out')
def editor(p):
 p.locator('#pauseBtn').click();p.locator('#pauseTactics').click();wait(p,'manager-match-tactics')
def run(b,s):
 r={'sport':s};c=b.new_context(viewport={'width':844,'height':390},has_touch=True,is_mobile=True);p=c.new_page();err=[];p.on('pageerror',lambda e:err.append(str(e)))
 try:
  p.goto(base);r['build']=p.locator('html').get_attribute('data-build');click(p,'manager-'+s);click(p,'manager-start-0');initial=save(p,s);p.wait_for_timeout(500);click(p,'manager-play');wait(p,'court')
  checkpoint=wait_checkpoint(p,s);r['checkpoint_turn']=checkpoint['turn'];r['checkpoint_left']=checkpoint['left'];r['initial_game_score']=checkpoint.get('score') or [x['goals'] for x in checkpoint['stat']]
  editor(p);baseLive=live(p,s);cap(p,s+'-editor-before')
  click(p,'match-tactic-style-attack');click(p,'match-tactic-tempo-fast');assert live(p,s)==baseLive,'draft mutated persisted state';click(p,'match-tactic-cancel');wait(p,'court')
  assert live(p,s)['tactic']==baseLive['tactic'];r['cancel_draft']=True
  editor(p);baseLive=live(p,s);click(p,'match-tactic-style-attack');click(p,'match-tactic-tempo-fast')
  ids=p.locator('[data-act^=man-]').evaluate_all("(l)=>l.map(e=>[e.dataset.act,e.textContent])");N=5 if s=='five' else 11
  assert len(ids)>N,ids
  if s=='five':starter=ids[0][0];bench=ids[N][0]
  else:
   starter=ids[1][0];bench=next(k for k,t in ids[N:] if not t.startswith('GK'))
  click(p,starter);click(p,bench);assert live(p,s)==baseLive,'queued change wrote to save before apply'
  cap(p,s+'-editor-draft');click(p,'match-tactic-apply');wait(p,'court');applied=live(p,s)
  assert applied['tactic']['style']=='attack' and applied['tactic']['tempo']=='fast',applied['tactic']
  assert applied['game']['line'][0]!=baseLive['game']['line'][0],'lineup did not change'
  r['atomic_apply']=True;editor(p);before=live(p,s);click(p,'match-tactic-save-exit');wait(p,'manager')
  assert live(p,s)==before and save(p,s)['round']==initial['round']
  p.reload();click(p,'manager-'+s);assert live(p,s)==before;cap(p,s+'-resumable')
  p.wait_for_timeout(450);click(p,'manager-play');wait(p,'court')
  assert p.evaluate('window.__game.courts[window.__game.app.sport].state().game.turn')>=before['game']['turn']
  assert live(p,s)['game']['line'][0]==applied['game']['line'][0];r['checkpoint_reload']=True;cap(p,s+'-resume')
  if s=='five' and not a.finish_five:
   r['browser_full_completion']='not run (actual full 48 minute engine test separate)';p.locator('#pauseBtn').click();p.locator('#pauseOut').click();wait(p,'manager')
  else:
   count=0;deadline=time.monotonic()+(650 if s=='five' else 150)
   while time.monotonic()<deadline:
    ph=phase(p)
    if ph=='manager-match-result':break
    if ph=='manager-match-tactics':click(p,'match-tactic-cancel');count+=1
    elif ph=='court':drive(p,.12)
    else:p.wait_for_timeout(100)
   wait(p,'manager-match-result',3000);finished=save(p,s);cap(p,s+'-result')
   assert not finished.get('live') and finished['round']>initial['round'];assert len(finished['results'])==len(initial['results'])+1
   click(p,'manager-match-return');p.reload();click(p,'manager-'+s);assert save(p,s)==finished
   r['finished_once']=True;r['final_result']=finished['results'][-1];r['breaks']=count
 except Exception as ex:r['failure']=str(ex)
 r['page_errors']=err;report.append(r);print(json.dumps(r,ensure_ascii=False),flush=True);c.close()
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.browser,args=['--no-sandbox','--disable-dev-shm-usage'])
  for sport in ['five','eleven']:run(b,sport)
  b.close()
finally:
 srv.shutdown();(a.out/'manager-results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
if any(x.get('failure') or x['page_errors'] for x in report):raise SystemExit(1)

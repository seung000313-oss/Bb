"""Real browser tactical pause/save/restore and display preferences actions.
Usage: python tools/renewal-phase2-ui-qa.py . output_dir browser_executable
"""
import argparse, threading, http.server, functools, json
from pathlib import Path
from playwright.sync_api import sync_playwright
parser=argparse.ArgumentParser();parser.add_argument('source');parser.add_argument('output',type=Path);parser.add_argument('browser');args=parser.parse_args()
args.output.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=args.source))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=args.browser,args=['--no-sandbox','--disable-dev-shm-usage'])
    for w,h in [(390,844),(844,390),(1280,800)]:
      for sport in ['five','eleven']:
        ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=2 if w<1000 else 1,has_touch=w<1000,is_mobile=w<1000)
        page=ctx.new_page();errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(f'http://127.0.0.1:{server.server_port}/?debug=1&seed=7')
        click=lambda id:page.locator(f'[data-act="{id}"]').first.click()
        stored=lambda:page.evaluate("JSON.parse(localStorage.getItem('signature-sports:save'))")
        manager=lambda:stored()['managers'][sport]
        click('manager-'+sport);click('calendar-virtual');click('manager-start-0')
        if sport=='eleven':
            click('manager-tab-squad')
            gk=page.evaluate("()=>window.__game.app.save.managers.eleven.roster.find(x=>x.pos==='GK').id")
            click('detail-'+gk)
            panel=page.locator('section.manager-player').first
            for label in ['반사신경','캐치','걷어내기','빌드업']:assert panel.get_by_text(label,exact=True).count()>0,label
            page.evaluate("document.getElementById('screen').scrollTop=0")
            page.screenshot(path=str(args.output/f'{w}-{sport}-gk.png'))
            click('manager-tab-overview')
        base=manager();page.wait_for_timeout(300);click('manager-play');page.wait_for_selector('#stage:visible')
        page.mouse.click(w*.2,h*.60);page.wait_for_timeout(400)
        page.locator('#pauseBtn').click()
        page.locator('#pauseScreen').click()
        for key,val in [('quality','low'),('fps','30'),('guide','false'),('hud','false')]+([('minimap','false')] if sport=='eleven' else []):
            page.locator(f'[data-screen-key="{key}"][data-screen-value="{val}"]').click()
        assert stored()['settings']['fps']==30 and stored()['settings']['quality']=='low' and stored()['settings']['guide']==False
        assert page.evaluate("window.__game.stage.fps")==30
        page.evaluate("document.querySelector('#pause>div').scrollTop=0")
        if w>h and h<=450:
            size=page.evaluate("()=>{let e=document.querySelector('#pause>div');return [e.scrollHeight,e.clientHeight]}")
            assert size[0]<=size[1]+1,size
        page.screenshot(path=str(args.output/f'{w}-{sport}-settings.png'))
        page.locator('#pauseTactics').click();page.wait_for_selector('[data-act="match-tactic-apply"]')
        if w>h and h<=450:
            measured=page.evaluate("""()=>{const a=document.querySelector('.match-tactic-columns>section:first-child'),f=a.querySelector('.formation,.live-five-line'),b=document.querySelector('.match-tactic-columns>section+section'),s=document.getElementById('screen'),r=f.getBoundingClientRect(),buttons=[...f.querySelectorAll('[data-act^=man-]')];return {height:r.height,roster:buttons.length,within:buttons.every(x=>{let q=x.getBoundingClientRect();return q.top>=r.top-1&&q.bottom<=r.bottom+1;}),benchScrollable:getComputedStyle(b).overflowY==='auto',benchOverflow:b.scrollHeight>b.clientHeight,screenFits:s.scrollHeight<=s.clientHeight+1}}""")
            assert measured['height']>=200 and measured['roster']==(5 if sport=='five' else 11) and measured['within'] and measured['benchScrollable'] and measured['screenFits'],measured
            print(json.dumps({'landscape':sport,**measured}),flush=True)
        saved=manager()['live']
        click('match-tactic-style-attack');click('match-tactic-tempo-fast');click('match-tactic-rotation-deep')
        # First outfield starter; then an eligible non-GK bench player.
        active=saved['game']['line'][0];click('man-'+str(active[1]))
        bench=page.locator('section').filter(has=page.get_by_role('heading',name='벤치')).locator('[data-act^="man-"]:not([disabled])')
        chosen=None
        for el in bench.all():
            if not el.inner_text().startswith('GK'):
                chosen=int(el.get_attribute('data-act').split('-')[1]);el.click();break
        assert chosen is not None
        assert manager()['live']['tactic']==saved['tactic'] and manager()['live']['game']['line']==saved['game']['line'],'unapplied draft changed persistence'
        page.screenshot(path=str(args.output/f'{w}-{sport}-tactics-bench.png'))
        page.evaluate("document.getElementById('screen').scrollTop=0")
        page.screenshot(path=str(args.output/f'{w}-{sport}-tactics.png'))
        click('match-tactic-apply');page.wait_for_selector('#stage:visible')
        state=manager()['live']; assert state['tactic']=={'style':'attack','tempo':'fast','rotation':'deep'}
        assert state['game']['line'][0][1]==chosen
        assert page.evaluate("window.__game.courts[window.__game.app.sport].state().pack.managerTactic.style")=='attack'
        page.mouse.click(w*.2,h*.55);page.wait_for_timeout(350)
        page.locator('#pauseBtn').click();page.locator('#pauseOut').click()
        assert manager()['round']==base['round'] and manager()['live']['tactic']==state['tactic']
        checkpoint=manager()['live'];page.reload();click('manager-'+sport)
        assert manager()['live']==checkpoint
        page.wait_for_timeout(300);click('manager-play');page.wait_for_selector('#stage:visible')
        page.screenshot(path=str(args.output/f'{w}-{sport}-resume.png'))
        page.locator('#pauseBtn').click();page.locator('#pauseTactics').click();page.wait_for_selector('[data-act="match-tactic-apply"]')
        old=manager()['live'];click('match-tactic-style-defense');click('match-tactic-cancel');page.wait_for_selector('#stage:visible')
        assert manager()['live']['tactic']==old['tactic']
        page.locator('#pauseBtn').click();page.locator('#pauseOut').click();page.wait_for_selector('[data-act="manager-discard"]')
        click('manager-discard');click('manager-discard-cancel');assert manager().get('live')
        click('manager-discard');click('manager-discard-confirm');assert not manager().get('live')
        assert manager()['round']==base['round']
        print(json.dumps({'sport':sport,'viewport':[w,h],'tactics':state['tactic'],'line':state['game']['line'][0],'errors':errors},ensure_ascii=False),flush=True)
        assert not errors
        ctx.close()
    browser.close()

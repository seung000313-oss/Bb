"""Verify official and generated manager calendar selection/reload in the real app."""
from playwright.sync_api import sync_playwright
import argparse, threading, http.server, functools, json
from pathlib import Path
parser=argparse.ArgumentParser()
parser.add_argument('source')
parser.add_argument('output',type=Path)
parser.add_argument('browser')
args=parser.parse_args(); args.output.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=args.source))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=args.browser,args=['--no-sandbox'])
    for sport,count,date in [('five',30,'2026-10-20'),('eleven',20,'2026-08-21')]:
        ctx=b.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,device_scale_factor=2)
        page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(f'http://127.0.0.1:{server.server_port}/?debug=1&seed=7')
        click=lambda id:page.locator(f'[data-act="{id}"]').first.click()
        click('manager-'+sport)
        assert page.locator('[data-act="calendar-official"]').get_attribute('aria-pressed')=='true'
        assert page.locator('[data-act^="manager-start-"]').count()==count
        page.screenshot(path=str(args.output/f'{sport}-calendar.png'))
        click('manager-start-0')
        assert date in page.locator('.manager-fixture-date').inner_text()
        assert '공식 일정' in page.locator('.manager-fixture-date').inner_text()
        click('advance-1')
        m=page.evaluate("JSON.parse(localStorage.getItem('signature-sports:save'))")['managers'][sport]
        assert m['calendar']=='official' and m['results'][0]['date']==date and m['results'][0]['source']=='official',m['results']
        click('manager-tab-table')
        assert page.locator('table.manager-table tbody tr').count()==count
        page.reload();click('manager-'+sport);click('manager-tab-overview')
        assert page.evaluate("JSON.parse(localStorage.getItem('signature-sports:save'))")['managers'][sport]==m
        page.screenshot(path=str(args.output/f'{sport}-official-overview.png'))
        first=m['results'][0]
        click('advance-99')
        page.wait_for_selector('[data-act="manager-next"]',timeout=30000)
        done=page.evaluate("JSON.parse(localStorage.getItem('signature-sports:save'))")['managers'][sport]
        scheduled=[r for r in done['results'] if not r['post']]
        assert len(scheduled)==(82 if sport=='five' else 38),(sport,len(scheduled))
        assert sum(r.get('source')=='simulated-cup' for r in scheduled)==(2 if sport=='five' else 0)
        click('manager-next')
        assert '가상 일정' in page.locator('.manager-fixture-date').inner_text()
        assert '미래 시즌' in page.locator('#screen').inner_text()
        print(json.dumps({'sport':sport,'officialTeams':count,'result':first,'seasonGames':len(scheduled),'simulatedCup':sum(r.get('source')=='simulated-cup' for r in scheduled),'errors':errors},ensure_ascii=False),flush=True)
        assert not errors
        ctx.close()
    ctx=b.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
    page=ctx.new_page();page.goto(f'http://127.0.0.1:{server.server_port}/?debug=1&seed=7')
    click=lambda id:page.locator(f'[data-act="{id}"]').first.click()
    click('manager-eleven'); assert page.locator('[data-act="manager-start-10"]').count()==0
    click('calendar-virtual');assert page.locator('[data-act^="manager-start-"]').count()==24
    click('manager-start-10')
    m=page.evaluate("JSON.parse(localStorage.getItem('signature-sports:save'))")['managers']['eleven']
    assert m['team']==10 and m.get('calendar','virtual')=='virtual'
    click('manager-tab-overview');assert '가상' in page.locator('.manager-fixture-date').inner_text()
    page.reload();click('manager-eleven');click('manager-tab-overview')
    assert page.evaluate("JSON.parse(localStorage.getItem('signature-sports:save'))")['managers']['eleven']==m
    print('virtual Barcelona successfully selected',flush=True)
    ctx.close();b.close()

"""Full actual Eleven manager fixture, accelerated by the existing debug pace (not a synthetic result)."""
from playwright.sync_api import sync_playwright
import argparse, threading, http.server, functools, json
parser=argparse.ArgumentParser()
parser.add_argument('source')
parser.add_argument('capture')
parser.add_argument('browser')
args=parser.parse_args()
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=args.source))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=args.browser,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1280,'height':800})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(f'http://127.0.0.1:{server.server_port}/?debug=1&seed=7&pace=8')
    click=lambda id:page.locator(f'[data-act="{id}"]').first.click()
    click('manager-eleven');click('calendar-virtual');click('manager-start-0');page.wait_for_timeout(300);click('manager-play');page.wait_for_selector('#stage:visible')
    page.mouse.click(150,500)
    page.wait_for_selector('[data-act="match-tactic-apply"]',timeout=90000)
    page.locator('[data-act^=man-]').first.click()
    page.locator('section').filter(has=page.get_by_role('heading',name='벤치')).locator('[data-act^=man-]:not([disabled])').first.click()
    click('match-tactic-apply');page.wait_for_selector('#stage:visible');page.mouse.click(150,500)
    page.wait_for_selector('[data-act="manager-match-return"]',timeout=90000)
    s=page.evaluate("JSON.parse(localStorage.getItem('signature-sports:save'))")
    m=s['managers']['eleven']
    assert m['results'][-1]['played'] and m['results'][-1]['score'] and not errors,(m['results'],errors)
    assert m['round']==1
    print(json.dumps({'sport':'eleven','results':m['results'][-1],'round':m['round'],'errors':errors},ensure_ascii=False))
    page.screenshot(path=args.capture)
    browser.close()

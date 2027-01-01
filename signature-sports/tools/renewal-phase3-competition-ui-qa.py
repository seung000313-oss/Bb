"""Real canonical app browser competition filters/result history tests (no device claim)."""
import argparse,threading,http.server,functools,json
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('output',type=Path);p.add_argument('chrome');p.add_argument('--official',action='store_true');args=p.parse_args()
args.output.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=args.source));threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
    for sport in ['five','eleven']:
      for w,h in [(390,844),(844,390),(1280,800)]:
        ctx=browser.new_context(viewport={'width':w,'height':h},has_touch=w<1000,is_mobile=w<1000,device_scale_factor=1)
        page=ctx.new_page(); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(f'http://127.0.0.1:{server.server_port}/?debug=1&seed=23')
        click=lambda id:page.locator(f'[data-act="{id}"]').first.click()
        manager=lambda:page.evaluate(f"JSON.parse(localStorage.getItem('signature-sports:save')).managers.{sport}")
        shot=lambda n:page.screenshot(path=str(args.output/f'{w}-{sport}-{n}.png'))
        click('manager-'+sport);click('calendar-official' if args.official else 'calendar-virtual');click('manager-start-0')
        click('competition-open-regular')
        assert page.get_by_role('heading',name='대회별 순위 · 일정').is_visible()
        if sport=='five':
            click('competition-conf-east');assert page.locator('.manager-table').first.locator('tbody tr').count()==15
            click('competition-conf-west');assert page.locator('.manager-table').first.locator('tbody tr').count()==15
            click('competition-conf-all')
        assert page.get_by_role('heading',name='우리 팀 예정 경기').count()==1
        shot('schedule')
        click('manager-tab-overview');click('advance-99')
        for _ in range(8):
            if manager()['phase']=='summary':break
            click('advance-99')
        assert manager()['phase']=='summary',manager()['phase']
        click('manager-tab-table')
        select=page.get_by_label('대회 선택',exact=True)
        options=select.locator('option').evaluate_all('(nodes)=>nodes.map(n=>n.value)')
        assert 'regular'in options
        if sport=='five':assert 'playin'in options and 'playoff'in options and 'nba-cup'in options
        else:assert 'league-cup'in options and 'champions'in options
        for key in options:
            select.select_option(key)
            page.evaluate("document.getElementById('screen').scrollTop=0")
            assert page.locator('.competition-heading').is_visible()
            if key=='nba-cup':
                assert page.locator('.competition-block .manager-table').count()>=6
                assert page.locator('.competition-winner').is_visible()
            if key=='champions':
                assert page.locator('.manager-table').first.locator('tbody tr').count()==16
                assert page.locator('.competition-winner').is_visible()
            shot('table-'+key)
        click('manager-tab-leaders')
        choices=page.get_by_label('대회 선택',exact=True)
        for key in options:
            choices.select_option(key)
            assert page.get_by_role('heading',name='개인 기록').count()==1
            shot('leaders-'+key)
        click('manager-tab-history')
        assert page.get_by_role('heading',name='시즌별 구단 성적').count()==1
        assert page.get_by_role('heading',name='시즌별 대회 우승 · 시상').count()==1
        historyChoice=page.get_by_label('통산 대회',exact=True)
        for key in options:
            historyChoice.select_option(key)
            assert page.get_by_role('heading',name='선수 통산 기록').count()==1
            page.locator('.manager-comp-toolbar').scroll_into_view_if_needed()
            shot('career-'+key)
        assert manager()['history'][0].get('cups')
        shot('career')
        before=manager();page.reload();click('manager-'+sport);assert manager()==before
        assert not errors,errors
        print(json.dumps({'sport':sport,'viewport':[w,h],'competitions':options,'phase':manager()['phase'],'calendar':'official' if args.official else 'virtual','errors':errors},ensure_ascii=False),flush=True)
        ctx.close()
    browser.close()

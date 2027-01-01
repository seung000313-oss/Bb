"""Verify actual bundled Nine UI profile cards. Read-only isolated fixture/browser, no network."""
import argparse, functools, http.server, json, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('repo',type=Path);p.add_argument('out',type=Path);p.add_argument('chrome');args=p.parse_args();args.out.mkdir(parents=True,exist_ok=True)
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.repo)));threading.Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_port}'
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
 for w,h in [(390,844),(1280,800)]:
  for mode in ['career','manager']:
   ctx=browser.new_context(viewport={'width':w,'height':h},has_touch=w<500,is_mobile=w<500,device_scale_factor=1,service_workers='block');pg=ctx.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)));pg.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort());pg.goto(base+'/index.html?engine=2d',wait_until='domcontentloaded')
   pg.wait_for_function("typeof CareerReal!=='undefined'&&typeof ManagerMode!=='undefined'",timeout=20000)
   if mode=='career':
    pg.evaluate('CareerReal.open()');pg.wait_for_function('!!CareerReal.flow')
    fixture=pg.evaluate("""async()=>{const F=CareerReal.flow,A=CareerReal.adapter;let st=F.newCareer({name:'서하준',role:'B',position:'SS',prole:'SP',number:7,debutYear:2027,look:{skin:0,hair:0,hairColor:0,beard:0,eyes:0},seed:42});F.chooseType(st,st.player.recommendedType);for(let i=0;i<40&&st.stage==='hs';i++){const r=F.step(st);if(r.kind==='event'){const q=st.hs.pending;await F.resolvePending(st,['position_add','position_change','abroad_us','abroad_jp'].includes(q.id)?'no':undefined);}}F.runDraft(st);F.enterPro(st,7);for(let i=0;i<35&&st.season.day<12;i++){const r=F.step(st,3);if(r.kind==='event'){const ev=F.eventOf(st);await F.resolvePending(st,ev&&ev.defaultChoice);}}localStorage.setItem(A.storageKey,F.save(st));return {name:st.player.name,year:F.yearOf(st),team:F.myTeam(st),key:A.storageKey,day:st.season.day};}""")
    pg.reload(wait_until='domcontentloaded');pg.wait_for_function("typeof CareerReal!=='undefined'",timeout=20000);pg.evaluate('CareerReal.open()')
    root=pg.locator('#careerHost');key=fixture['key'];root.locator('[data-act=my-player-profile]').wait_for(timeout=15000);before=pg.evaluate(f'localStorage.getItem({json.dumps(key)})')
    root.locator('[data-act=my-player-profile]').click();card=root.locator('[data-act=player-profile-card]');card.wait_for();assert '서하준' in card.inner_text();assert '핫 / 콜드 존' in card.inner_text();assert '팀 내 상위' in card.inner_text();card.screenshot(path=str(args.out/f'career-own-batter-{w}.png'));assert card.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
    root.locator('[data-act=my-scout-back]').click();root.locator('[data-act=career-tab-leaders]').click();link=root.locator('[data-act=leader-player-detail]');link.first.wait_for(timeout=15000);link.first.click();card=root.locator('[data-act=player-profile-card]');card.wait_for();assert '현재 능력' in card.inner_text();assert card.locator('svg[role=img]').count()>=1;card.screenshot(path=str(args.out/f'career-NPC-batter-{w}.png'));assert card.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1');root.locator('[data-act=leader-history-back]').click()
    pit=root.locator('[data-act=leader-side-P]');
    if not pit.count():pit=root.get_by_role('button',name='투수',exact=True)
    pit.first.click();root.locator('[data-act=leader-player-detail]').first.click();card=root.locator('[data-act=player-profile-card]');card.wait_for();assert '구종 분포' in card.inner_text();assert card.locator('svg[role=img]').count()>=1;card.screenshot(path=str(args.out/f'career-NPC-pitcher-{w}.png'));assert card.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
    after=pg.evaluate(f'localStorage.getItem({json.dumps(key)})');assert before==after
   else:
    pg.evaluate('ManagerMode.open()');root=pg.locator('#managerHost');root.locator('[data-act^="pick:"]').first.wait_for(timeout=15000);root.locator('[data-act^="pick:"]').first.click();root.locator('[data-act="tab:roster"]').click();key='dny-manager:save';before=pg.evaluate(f'localStorage.getItem({json.dumps(key)})')
    root.locator('[data-act^="pl:"]').first.click();card=root.locator('[data-act=player-profile-card]');card.wait_for();assert '핫 / 콜드 존' in card.inner_text();assert '팀 내 상위' in card.inner_text();card.screenshot(path=str(args.out/f'manager-batter-{w}.png'));assert card.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1');root.locator('.mg-sheet [data-act=close]').click();root.locator('[data-act="ros:pit"]').click();
    row=root.locator('[data-act^="pl:"]');row.first.click();card=root.locator('[data-act=player-profile-card]');card.wait_for();assert '구종 분포' in card.inner_text();assert 'AI 선택 확률' in card.inner_text() or '선수 카드에 등록' in card.inner_text() or '투구 기록' in card.inner_text();assert card.locator('svg[role=img]').count()>=1;card.screenshot(path=str(args.out/f'manager-pitcher-{w}.png'));assert card.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1');after=pg.evaluate(f'localStorage.getItem({json.dumps(key)})');assert before==after
   assert not errors,errors;print(json.dumps({'mode':mode,'viewport':[w,h],'saveUnchanged':True,'pageErrors':errors},ensure_ascii=False),flush=True);ctx.close()
 browser.close()

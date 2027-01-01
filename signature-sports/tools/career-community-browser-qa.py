"""Actual sports browser route; seed mature save by calling the real autoRun engine in debug QA only."""
import argparse,threading,http.server,functools,json
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('source');p.add_argument('output',type=Path);p.add_argument('chrome');args=p.parse_args();args.output.mkdir(parents=True,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*_):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=args.source));threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
 for sport in ['five','eleven']:
  for width,height in [(390,844),(844,390),(1280,800)]:
   ctx=browser.new_context(viewport={'width':width,'height':height},has_touch=width<1000,is_mobile=width<1000,device_scale_factor=1)
   page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto(f'http://127.0.0.1:{server.server_port}/?debug=1&seed=13')
   click=lambda id:page.locator(f'[data-act="{id}"]').first.click()
   save=lambda:page.evaluate(f"JSON.parse(localStorage.getItem('signature-sports:save')).careers.{sport}")
   phase=lambda:page.locator('body').get_attribute('data-phase')
   shot=lambda label:page.screenshot(path=str(args.output/f'{sport}-{width}x{height}-{label}.png'))
   click('career-'+sport);page.locator('#pname').fill('이도겸');click('start');assert phase()=='home';newsave=save();click('tab-community');assert page.get_by_role('heading',name='뉴스룸').is_visible();assert save()==newsave;click('tab-home')
   page.evaluate("""async()=>{const {autoRun}=await import('/core/career/auto.mjs');const {app}=window.__game;app.c=autoRun(app.c,app.pack,c=>c.hist.length>=8&&c.phase==='block','sane');app.persist();app.career();}""")
   assert phase()=='home';before=save();assert len(before['hist'])>=8;click('tab-community');assert phase()=='community';assert page.locator('[data-post-id]').count()==20
   first=page.locator('[data-post-id]').first.get_attribute('data-post-id');shot('news');click('comm-next');assert page.locator('[data-post-id]').first.get_attribute('data-post-id')!=first;click('comm-prev');assert page.locator('[data-post-id]').first.get_attribute('data-post-id')==first
   search=page.locator('#comm-search');search.fill('없는가상검색어zz');search.press('Enter');assert page.locator('[data-post-id]').count()==0;click('comm-clear');assert page.locator('[data-post-id]').count()==20
   search=page.locator('#comm-search');search.fill('이도겸');search.press('Enter');assert page.locator('[data-post-id]').count()>0;click('comm-clear')
   click('comm-talk');assert page.get_by_role('heading',name=('농구' if sport=='five' else '축구')+' 커뮤니티').is_visible();shot('community')
   page.locator('#comm-board').select_option('forum');assert page.locator('[data-post-id]').count()>0;page.locator('#comm-board').select_option('all');page.locator('#comm-category').select_option('free');assert page.locator('[data-post-id]').count()==3;page.locator('#comm-category').select_option('all')
   page.locator('#comm-team').select_option(index=1);assert page.locator('[data-post-id]').count()>0;page.locator('#comm-team').select_option('all')
   click('comm-layout-list');assert page.locator('ol.comm-list.list').count()==1;shot('list');click('comm-layout-feed')
   page.locator('[data-post-id]').nth(3).scroll_into_view_if_needed();p_id=page.locator('[data-post-id]').nth(3).get_attribute('data-post-id');page.locator('[data-post-id]').nth(3).click();assert phase()=='community-detail';assert page.locator('.comm-comment').count()>=2;assert page.locator('.comm-source').count()==1;assert page.evaluate("[...document.querySelectorAll('.comm-comment')].every(e=>![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()==='0'))");shot('detail');click('comm-back');assert phase()=='community';assert page.locator(f'[data-post-id="{p_id}"]').count()==1
   # The real generated comments include a standalone SVG, not an emoji
   # appended to a sentence. Test it inside the actual career UI.
   foundSticker=False
   for i in range(min(page.locator('[data-post-id]').count(),20)):
    page.locator('[data-post-id]').nth(i).click()
    imgs=page.locator('.comm-comment img[data-sticker]')
    if imgs.count():
     img=imgs.first;img.scroll_into_view_if_needed();img.evaluate('(e)=>e.decode()')
     assert img.evaluate("(e)=>e.naturalWidth>0&&e.naturalHeight>0&&!!e.alt&&!e.parentElement.querySelector(':scope > p')")
     shot('standalone-sticker');foundSticker=True
    click('comm-back')
    if foundSticker:break
   assert foundSticker,'no standalone sticker in the first 20 generated posts'
   page.locator('#comm-board').select_option('forum')
   page.locator('#comm-category').select_option('team')
   for i in range(min(page.locator('[data-post-id]').count(),20)):
    page.locator('[data-post-id]').nth(i).click()
    texts=page.locator('.comm-comment > p').all_inner_texts()
    if any(len(t.strip())>=42 for t in texts):
     shot('discussion');click('comm-back');break
    click('comm-back')
   page.locator('#comm-board').select_option('all');page.locator('#comm-category').select_option('all')
   click('comm-market');assert page.get_by_role('heading',name='이적 센터').is_visible();assert page.locator('[data-post-id]').count()>0;shot('market');assert save()==before
   assert page.evaluate("document.getElementById('screen').scrollWidth <= document.getElementById('screen').clientWidth+2")
   click('tab-home');assert phase()=='home';page.reload();click('career-'+sport);assert save()==before;assert phase()=='home';click('tab-community');assert page.get_by_role('heading',name='뉴스룸').is_visible();assert not errors,errors
   print(json.dumps({'sport':sport,'viewport':[width,height],'season':before['season']['no'],'history':len(before['hist']),'saved_unchanged':True,'page_errors':errors,'news':'passed','board':'passed','query':'passed','detail':'passed','reload':'passed'},ensure_ascii=False),flush=True)
   ctx.close()
 browser.close()

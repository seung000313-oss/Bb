"""Actual isolated Nine page + candidate built career bundle. Uses a disposable simulated career."""
import argparse,threading,http.server,functools,json,re
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('repo',type=Path);p.add_argument('bundle',type=Path);p.add_argument('out',type=Path);p.add_argument('chrome');p.add_argument('--strict',action='store_true');args=p.parse_args();args.out.mkdir(parents=True,exist_ok=True)
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  if self.path.split('?')[0]=='/assets/career.js':
   b=args.bundle.read_bytes();self.send_response(200);self.send_header('Content-Type','application/javascript');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
  else:super().do_GET()
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(args.repo)));threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
 for w,h in [(390,844),(1440,900)]:
  ctx=browser.new_context(viewport={'width':w,'height':h},has_touch=w<500,is_mobile=w<500,device_scale_factor=1,service_workers='block');pg=ctx.new_page();errors=[]
  pg.on('pageerror',lambda e:errors.append(str(e)));pg.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
  pg.goto(base+'/index.html?engine=2d',wait_until='domcontentloaded')
  for _ in range(120):
   if pg.evaluate("typeof CareerReal!=='undefined'&&typeof CareerReal.open==='function'"):break
   pg.wait_for_timeout(100)
  else:raise AssertionError(('CareerReal not loaded',errors))
  pg.evaluate("CareerReal.open()")
  for _ in range(100):
   if pg.evaluate("!!CareerReal.flow"):break
   pg.wait_for_timeout(100)
  else:raise AssertionError(('Flow unavailable',errors))
  fixture=pg.evaluate("""async()=>{const F=CareerReal.flow, A=CareerReal.adapter;let st=F.newCareer({name:'한도윤',role:'B',position:'SS',prole:'SP',number:7,debutYear:2027,look:{skin:0,hair:0,hairColor:0,beard:0,eyes:0},seed:42});F.chooseType(st,st.player.recommendedType);for(let i=0;i<40&&st.stage==='hs';i++){const r=F.step(st);if(r.kind==='event'){const q=st.hs.pending;await F.resolvePending(st,['position_add','position_change','abroad_us','abroad_jp'].includes(q.id)?'no':undefined);}}F.runDraft(st);F.enterPro(st,7);localStorage.setItem(A.storageKey,F.save(st));return {name:st.player.name,year:F.yearOf(st),team:F.myTeam(st),key:A.storageKey};}""")
  pg.reload(wait_until='domcontentloaded')
  for _ in range(120):
   if pg.evaluate("typeof CareerReal!=='undefined'&&typeof CareerReal.open==='function'"):break
   pg.wait_for_timeout(100)
  pg.evaluate("CareerReal.open()")
  root=pg.locator('#careerHost')
  def click(k):root.locator(f'[data-act="{k}"]').first.click(timeout=15000)
  root.locator('[data-act=career-tab-news]').wait_for(timeout=15000)
  before=pg.evaluate(f"localStorage.getItem({json.dumps(fixture['key'])})")
  click('career-tab-news');click('news-tab-main')
  search=root.locator('[data-act=news-feed-search]'); count=root.locator('.career-feed-count')
  stories=lambda:root.locator('[data-act=news-story]')
  assert stories().count()>0
  article_text=count.inner_text();pg.screenshot(path=str(args.out/f'{w}-articles.png'))
  search.fill('한도윤');assert stories().count()>0;assert '0개'!=count.inner_text()
  search.fill('절대없는검증단어xyz');assert stories().count()==0;assert '검색 결과가 없습니다' in root.locator('.career-feed-empty').inner_text()
  click('news-feed-clear');assert stories().count()>0
  click('news-story');assert root.locator('.career-article-page').count()==1
  pg.screenshot(path=str(args.out/f'{w}-article-detail.png'));click('news-story-back')
  click('news-tab-talk');assert stories().count()>0
  talk_text=count.inner_text();pg.screenshot(path=str(args.out/f'{w}-community-feed.png'))
  board=root.locator('[data-act=news-board-select]');opts=board.locator('option').all()
  assert len(opts)>=2
  val=opts[-1].get_attribute('value');board.select_option(val);assert stories().count()>0
  board.select_option('all')
  kind=root.locator('[data-act=news-talk-kind]');types=kind.locator('option').all();assert len(types)>=2
  kind.select_option(types[-1].get_attribute('value'));assert stories().count()>0;kind.select_option('all')
  click('news-layout-list');assert root.locator('.career-post-row').count()>0
  pg.screenshot(path=str(args.out/f'{w}-community-list.png'));click('news-layout-feed')
  hasMore=root.locator('[data-act=news-feed-more]').count()>0
  if args.strict:assert hasMore,talk_text
  if hasMore:
   n=stories().count();click('news-feed-more');assert stories().count()>n
   if args.strict:
    for _ in range(2):click('news-feed-more')
    assert stories().count()==80
    click('news-feed-more');assert stories().count()==20
    later=stories().first;laterId=later.get_attribute('data-story');laterTitle=later.locator('strong').inner_text()
    click('news-feed-prev');assert stories().count()==20
    search.fill(laterTitle)
    assert root.locator(f'[data-story="{laterId}"]').count()==1,(laterId,laterTitle,count.inner_text())
    click('news-feed-clear')
    team=root.locator('[data-act=news-team-select]')
    assert team.count()==1
    totalBefore=count.inner_text().split('개')[0]
    team.select_option(team.locator('option').last.get_attribute('value'))
    assert stories().count()>0 and count.inner_text().split('개')[0]!=totalBefore
    team.select_option('all')
    click('news-feed-more')
  # Scroll to a non-first row, open post, inspect comments, return to same scroll.
  item=stories().nth(min(8,stories().count()-1));item.scroll_into_view_if_needed();top=pg.evaluate("document.getElementById('careerHost').scrollTop")
  id=item.get_attribute('data-story');item.click();assert root.locator('.career-comments').count()==1
  assert root.locator('.career-comments li').count()>0
  pg.screenshot(path=str(args.out/f'{w}-community-post.png'))
  click('news-story-back');assert root.locator(f'[data-story="{id}"]').count()==1
  restored=pg.evaluate("document.getElementById('careerHost').scrollTop");assert abs(restored-top)<5,(top,restored)
  # Search non-title text from a visible comment, not merely the title.
  item=root.locator('.career-post-comment-preview > span').first
  token=item.inner_text().split()[0] if item.count() and item.inner_text().strip() else ''
  if token:
   search.fill(token);assert stories().count()>0
   click('news-feed-clear')
  # Image-only comment: locate the live generated post, decode the original SVG,
  # inspect the comment's siblings and capture the actual game UI.
  foundSticker=False
  for i in range(min(stories().count(),20)):
   stories().nth(i).click()
   imgs=root.locator('.career-comments img[data-sticker]')
   if imgs.count():
    img=imgs.first;img.scroll_into_view_if_needed();img.evaluate('(e)=>e.decode()')
    assert img.evaluate("(e)=>e.naturalWidth>0&&e.naturalHeight>0&&!!e.alt&&!e.parentElement.querySelector('p:not(.career-story-meta)')")
    pg.screenshot(path=str(args.out/f'{w}-standalone-sticker.png'));foundSticker=True
   click('news-story-back')
   if foundSticker:break
  assert foundSticker,'no standalone sticker in the first 20 generated posts'
  # Find a substantive discussion from the live candidate, rather than choosing a fabricated example.
  for i in range(min(stories().count(),20)):
   stories().nth(i).click()
   rows=root.locator('.career-comments li')
   if rows.count() and any(len(t.strip())>=42 for t in rows.all_inner_texts()):
    pg.screenshot(path=str(args.out/f'{w}-discussion.png'));click('news-story-back');break
   click('news-story-back')
  assert pg.evaluate(f"localStorage.getItem({json.dumps(fixture['key'])})")==before,'viewing news changed career save'
  assert root.evaluate("(e)=>e.scrollWidth<=e.clientWidth+1")
  assert not errors,errors
  print(json.dumps({'viewport':[w,h],'fixture':fixture,'articles':article_text,'community':talk_text,'more':hasMore,'back':[top,restored],'commentQuery':token,'errors':errors},ensure_ascii=False),flush=True)
  ctx.close()
 browser.close()

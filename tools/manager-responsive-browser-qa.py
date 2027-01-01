#!/usr/bin/env python3
"""Actual manager entry for viewport QA and baseline action parity.
Run against two local HTTP servers. No external requests or existing user saves."""
import argparse, json, os, pathlib, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
P=pathlib.Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--baseline',required=True,type=pathlib.Path,help='v14.0 baseline checkout')
parser.add_argument('--chrome',default=os.environ.get('BB_CHROME'),help='Chromium executable path')
parser.add_argument('--out',default=pathlib.Path('/tmp/nine141-manager-qa'),type=pathlib.Path)
args=parser.parse_args(); BASE=args.baseline.resolve(); CHROME=args.chrome
OUT=args.out.resolve(); OUT.mkdir(exist_ok=True,parents=True)
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
def serve(root):
    s=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(root)))
    threading.Thread(target=s.serve_forever,daemon=True).start()
    return f'http://127.0.0.1:{s.server_port}/index.html',s
CLICK="""a=>{let r=document.querySelector('#managerHost').shadowRoot,b=[...r.querySelectorAll('[data-act]')].find(q=>q.dataset.act===a);if(!b||b.disabled)throw Error('missing '+a);b.click()}"""
FIRST="""a=>{let r=document.querySelector('#managerHost').shadowRoot,b=[...r.querySelectorAll('[data-act]')].find(q=>q.dataset.act.startsWith(a)&&!q.disabled);if(!b)throw Error('missing '+a);b.click()}"""
PRESENT="""a=>!!document.querySelector('#managerHost').shadowRoot.querySelector('[data-act="'+a+'"]')"""
SNAP="""()=>{const h=document.querySelector('#managerHost'),r=h.shadowRoot,m=r.querySelector('main'),nav=r.querySelector('nav'),acts=[...m.querySelectorAll('[data-act]')].map(e=>e.dataset.act),shown=[...r.querySelectorAll('button,select,input[type=range]')].filter(x=>x.getBoundingClientRect().width>0),bounds=shown.filter(e=>{let q=e.getBoundingClientRect();return q.left<-1||q.right>innerWidth+1||q.height<40}).map(e=>[e.dataset.act,e.getBoundingClientRect().width,e.getBoundingClientRect().height]),n=nav.getBoundingClientRect(),c=m.getBoundingClientRect();return {actions:acts.sort(),overflow:h.scrollWidth-h.clientWidth,bounds,nav:{left:n.left,top:n.top,width:n.width,height:n.height},main:{left:c.left,width:c.width},layout:getComputedStyle(r.querySelector('.mg-shell')).display,navLabels:[...nav.children].map(x=>x.textContent)}}"""
SIZES=[(390,844),(320,640),(844,390),(768,1024),(1024,768),(1280,800)]
def run(browser,url,size,tag,capture):
    ctx=browser.new_context(viewport={'width':size[0],'height':size[1]},service_workers='block',has_touch=size[0]!=1280)
    ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith('http://127.0.0.1:') else route.abort())
    pg=ctx.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
    pg.add_init_script("try{localStorage.setItem('dny_opening_entry',JSON.stringify('auto'))}catch(e){}")
    pg.goto(url,wait_until='domcontentloaded')
    pg.wait_for_function("window.ManagerMode && document.querySelector('#stMg')")
    pg.evaluate("""()=>{const r=Math.random,d=Date.now;Math.random=()=>.5;Date.now=()=>1390;try{document.querySelector('#stMg').click()}finally{Math.random=r;Date.now=d}}""")
    results={}
    click=lambda a:pg.evaluate(CLICK,a)
    first=lambda a:pg.evaluate(FIRST,a)
    def snap(k):
        v=pg.evaluate(SNAP);v['pageerrors']=list(errors);results[k]=v
        if capture and k in ('home','bat','training','tactic-home','foreign','tactics-live'):
            pg.evaluate("document.querySelector('#managerHost').scrollTop=0")
            pg.screenshot(path=str(OUT/f'{tag}-{size[0]}-{k}.png'))
    snap('club-select');first('pick:');snap('market-home')
    click('tab:market');snap('FA');click('mk:foreign');snap('foreign');click('mk:trade');snap('trade');click('mk:offer');snap('offers');click('mk:log');snap('transfer-log');click('cap-ledger');snap('cap');click('close')
    click('tab:roster');snap('bat');first('depth:');snap('profile');click('close');click('ros:pit');snap('pitchers');click('ros:rookies');snap('rookies');click('ros:hurt');snap('injuries');click('ros:training');snap('training-offseason')
    click('tab:community');snap('boards');first('com-story:');snap('comments');click('close');click('com-mode:article');snap('article');first('com-story:');snap('article-sheet');click('close');click('com-mode:mail');snap('mail')
    click('tab:league');snap('standings');click('lg:lead');snap('leaders');click('lg:res');snap('results');click('lg:hist');snap('history')
    click('tab:home')
    while pg.evaluate(PRESENT,'cday'):click('cday')
    click('fill');click('open');snap('home')
    click('tab:roster');snap('training');first('training:');snap('training-sheet');click('close')
    click('tab:home');snap('tactic-home');click('tac:staff');snap('staff');click('tac:line')
    if tag=='after':click('tab:tactic');snap('tactic-direct');click('tab:home')
    click('view:text');click('play');snap('match')
    for i in range(35):
        if pg.evaluate(PRESENT,'tp'):click('tp');snap('tactics-live');click('tac-cancel');break
        click('pa')
    click('end');snap('match-result');click('next');snap('after-match')
    assert not errors, errors
    ctx.close()
    return results
def main():
    a,sa=serve(BASE);b,sb=serve(P)
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=CHROME,args=['--disable-dev-shm-usage','--no-sandbox','--disable-gpu'])
            base=run(browser,a,(390,844),'before',True)
            all={}
            for sz in SIZES:
                result=run(browser,b,sz,'after',sz[0] in (390,768,1280))
                missing={k:sorted(set(v['actions'])-set(result[k]['actions'])) for k,v in base.items() if k in result}
                # Base/after chosen club and saved simulation seed fixed; dynamic actions parity.
                missing={k:v for k,v in missing.items() if v}
                bad={k:(v['overflow'],v['bounds']) for k,v in result.items() if v['overflow']>1 or v['bounds']}
                n=result['home']['nav'];m=result['home']['main']
                expected_rail=sz[0]>=720 and sz[1]>=481
                actual_rail=n['width']<200 and n['top']>=58 and m['left']>=n['width']-1
                actual_mobile=n['width']>=sz[0]-2 and n['top']+n['height']>=sz[1]-2
                if not (actual_rail if expected_rail else actual_mobile):bad['navigation-layout']=(n,m)
                all[str(sz)]={'missing':missing,'layoutIssues':bad,'screens':len(result),'home':result['home']}
                print(sz,'screens',len(result),'missing',len(missing),'layout issues',len(bad),flush=True)
                if missing:print('MISSING',missing,flush=True)
                if bad:print('ISSUES',bad,flush=True)
            (OUT/'qa.json').write_text(json.dumps(all,ensure_ascii=False,indent=2))
            browser.close()
            if any(x['missing'] or x['layoutIssues'] for x in all.values()):raise SystemExit(1)
    finally:sa.shutdown();sb.shutdown()
if __name__=='__main__':main()

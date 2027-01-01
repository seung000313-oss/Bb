#!/usr/bin/env python3
"""Loopback only: two real isolated browser profiles + minimal MQTT TCP/WebSocket relay.
Run python3 tools/test-pvp-recovery.py with BB_CHROME pointing at Chromium.
Dependencies: aiohttp, playwright. No connection to live game, auth or brokers.
"""
import asyncio,os,json,collections,time,sys
from pathlib import Path
from aiohttp import web,WSMsgType
from playwright.async_api import async_playwright
BASE=Path(os.environ.get('BB_ROOT',Path(__file__).resolve().parents[1]))
CHROME=os.environ.get('BB_CHROME')
legacy='--before' in sys.argv
rooms={}; denied=True; outage=False; opens=collections.Counter(); sockets={}; counts=collections.Counter(); errors=[]
state={'duplicate':False,'omit':False,'capture':False,'held':[],'old':None}
def check(x,msg):
    if not x: raise AssertionError(msg)
    print('PASS',msg,flush=True)
def dec(frame):
    kind=frame[0]>>4;i=1
    while frame[i]&128:i+=1
    return kind,frame[i+1:]
def string(body):
    n=int.from_bytes(body[:2],'big')
    return body[2:2+n].decode(),body[2+n:]
async def ws_handler(req):
    side=req.match_info['key']; opens[side]+=1
    if (side=='a' and denied) or outage:return web.Response(status=503)
    sock=web.WebSocketResponse(protocols=('mqtt',));await sock.prepare(req)
    sub=None
    try:
        async for m in sock:
            if m.type!=WSMsgType.BINARY:continue
            kind,b=dec(m.data)
            if kind==1:await sock.send_bytes(bytes([32,2,0,0]))
            elif kind==8:
                sub,_=string(b[2:]);rooms[(side,sub)]=sock;sockets[sub[-1]]=sock
                await sock.send_bytes(bytes([144,3])+b[:2]+bytes([0]))
            elif kind==12:await sock.send_bytes(bytes([208,0]))
            elif kind==14:break
            elif kind==3:
                target,data=string(b); msg=json.loads(data);typ=msg['t'];counts[typ]+=1
                peer=rooms.get((side,target))
                if not peer or peer.closed:continue
                if typ=='ck' and target[-1]=='g':
                    if state['capture']:
                        if not state['held']:state['group']=msg['id']
                        if state['group']==msg['id']:
                            state['held'].append(m.data)
                            if len(state['held'])==msg['n']:state['capture']=False
                    if state['omit'] and msg['i']==1:
                        state['omit']=False;counts['lostChunk']+=1;continue
                if typ=='pitch' and state['duplicate']:
                    state['old']=m.data;state['duplicate']=False;counts['dup']+=1;await peer.send_bytes(m.data)
                if typ=='ack' and state.get('noAck'):counts['droppedAck']+=1;state['noAck']=False;continue
                if typ=='continue' and state.get('noConfirm'):counts['droppedConfirm']+=1;state['noConfirm']=False;continue
                await peer.send_bytes(m.data)
    except ConnectionResetError:pass
    finally:
        if rooms.get((side,sub)) is sock:rooms.pop((side,sub))
    return sock
async def root(req):return web.FileResponse(BASE/'index.html')
async def server():
    app=web.Application();app.router.add_get('/{key:a|b}',ws_handler);app.router.add_get('/',root)
    for name in ['assets','data','Banner','icons','studio']:
        app.router.add_static('/'+name,BASE/name,show_index=False,follow_symlinks=False)
    run=web.AppRunner(app);await run.setup();site=web.TCPSite(run,'127.0.0.1',0);await site.start()
    return run,'http://127.0.0.1:'+str(site._server.sockets[0].getsockname()[1])+'/'
async def wait(p,expr,ms=11000):
    await p.wait_for_function('()=>('+expr+')',timeout=ms,polling=75)
async def room(p):
    await p.locator('#stMa').tap()
    await p.locator('#mdS [data-m="pvp"]').tap()
async def pair(browser,url):
    global denied
    peers=[]
    for i in range(2):
        c=await browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,service_workers='block')
        async def route(r):
            if r.request.url.startswith(url):await r.continue_()
            else:await r.abort()
        await c.route('**/*',route)
        await c.add_init_script("""(()=>{
          localStorage.setItem('dny_opening_entry',JSON.stringify('auto'));localStorage.setItem('dny_tut_done','1');localStorage.setItem('dny_snd','{"all":0}');
          if(!location.host)return;
          const base='ws://'+location.host;
          window.NET_BROKERS=[base+'/a',base+'/b'];
          let x=46043;
          window.reseed=n=>{x=n};Math.random=()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296);
          window.cleanings=[];
        })()""")
        p=await c.new_page();p.set_default_timeout(10000);p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('console',lambda m:errors.append(m.text[:120]) if m.type=='error' and 'Error:' in m.text and 'WebSocket' not in m.text else None)
        peers.append(p)
    h,g=peers
    await asyncio.gather(*(p.goto(url,wait_until='domcontentloaded') for p in peers))
    await asyncio.gather(*(room(p) for p in peers))
    await h.locator('#pvH').tap();await wait(h,'NETX.mq')
    code=await h.evaluate('()=>NET.code')
    await g.locator('#pvC').fill(code);await g.locator('#pvJ').tap();await wait(g,'NETX.welcomed')
    denied=False
    for p in peers:
        await p.locator('#pvX').tap();await p.locator('#bReady').tap()
    await h.locator('#sgI [data-v="9"]').tap()
    await g.locator('#rdB').tap();await wait(h,'NET.oppReady');await h.locator('#rdA').tap()
    await h.locator('#bPlay').tap();await h.locator('#go').tap()
    await wait(g,'G&&!G.halt&&st.mode==="ready"&&G.innings===9')
    for p in peers:
        await p.evaluate("""()=>{const fn=memClean;memClean=()=>{window.cleanings.push([G.inning,MODE]);fn()}}""")
    return h,g
async def board(p):
    return await p.evaluate("""()=>G&&[G.gameId,G.inning,G.half,G.outs,G.balls,G.strikes,tot(G.away),tot(G.home),G.bases.map(r=>r?.b.id??null),G.teams.map(t=>[t.idx,t.pitcher.pc,t.ls]),G.over]""")
async def together(h,g,note,expected=None):
    expr='G&&NET.on&&MODE==="pvp"&&!pvHold&&st.mode==="ready"&&!G.halt'
    await asyncio.gather(*(wait(p,expr,24000) for p in (h,g)))
    a,b=await asyncio.gather(board(h),board(g))
    check(a==b and (expected is None or a==expected),note+f' (inning={a[1]}/{a[2]} outs={a[3]} count={a[4]}-{a[5]} score={a[6]}:{a[7]})')
    return a
async def cut(side):
    s=sockets[side];await s.close(code=1012)
async def test(h,g):
    global outage
    if legacy:
        await cut('h');await wait(h,'!!NET.wait')
        check(await h.evaluate('()=>!NETX.mq&&!NET.on&&NET.wait>Date.now()'),'original host disconnected without live socket')
        await g.evaluate('()=>netLost()');await asyncio.sleep(11.5)
        check(await h.evaluate('()=>!NETX.mq&&NET.wait>Date.now()'),'original host still not subscribed')
        check(await g.evaluate('()=>!NET.rejoin&&!NET.room&&!NET.code&&!rsGet()'),'original guest cleared resume after first unacknowledged attempt')
        return
    before=await together(h,g,'mobile PvP entry via normal mode')
    # Isolate a split frame across real memClean, independent from actual heap pressure.
    check(await g.evaluate("""()=>{
      const msg=JSON.stringify({t:'hb',room:NET.room,sid:NETX.sid,compat:PVP_COMPAT});
      const id=pvId();NETX.seen=0;netRecv({t:'ck',n:2,i:0,id,d:msg.slice(0,10)});memClean();
      netRecv({t:'ck',n:2,i:1,id,d:msg.slice(10)});return NETX.seen>0&&!NETX.buf[id]
    }"""),'partial frame survives graphics cleanup')
    state['capture']=True
    await h.evaluate("()=>{NET.lk='';netTick()}")
    await asyncio.sleep(.35)
    check(not state['capture'] and len(state['held'])>1,'captured a real split snapshot for later duplicate replay')
    # Start from real mobile button. No direct assignment to innings, scores or outs.
    pitcher=h if await h.evaluate('()=>humanPitch()') else g
    if pitcher==g:state['duplicate']=True
    await pitcher.locator('#btnPitch').tap()
    await wait(h,"(st.mode!=='ready'||G.strikes+G.outs+G.balls>0)")
    await wait(h,"st.mode==='ready'")
    await asyncio.sleep(.25)
    a=await together(h,g,'first real pitch applied')
    check(sum(t[1] for t in a[9])==1,'one pitch recorded')
    for packet in state['held']:await sockets['g'].send_bytes(packet)
    await asyncio.sleep(.3)
    check(await board(g)==a,'stale snapshot ignored')
    # Use normal in-game fast-forward after both consent. Seed game RNG at the start of each half.
    await g.evaluate('()=>ffModal()');await g.locator('#modal #ok').tap()
    await h.locator('#modal #ok').tap();await wait(g,'G.ffOK')
    await h.evaluate("""()=>{
       const native=setTimeout;
       window.setTimeout=function(fn,delay,...rest){
         if(delay===40&&typeof fn==='function'&&fn.toString().includes('hIdx()')){
            return native(()=>{reseed(847+G.inning*5+G.half);fn()},delay,...rest)
         }return native(fn,delay,...rest)
       }
    }""")
    await g.evaluate("()=>netSend({t:'ff',n:1})")
    await wait(g,'G&&G.half===1&&!G.halt&&st.mode==="ready"')
    if pitcher==h:
        state['duplicate']=True;await g.locator('#btnPitch').tap()
        await wait(h,"(st.mode!=='ready'||G.strikes+G.outs+G.balls>0)")
        await wait(h,"st.mode==='ready'")
    await asyncio.sleep(.3);post=await together(h,g,'guest pitch with duplicate delivery')
    check(counts['dup']==1,'relay really duplicated one guest action')
    await sockets['h'].send_bytes(state['old']);await asyncio.sleep(.35)
    check(await board(h)==post,'late duplicate pitch cannot start a second play')
    target=2
    while True:
        state['omit']=target==3
        await g.evaluate("n=>netSend({t:'ff',n})",1 if target==2 else 2)
        await wait(h,f'G.over||G.inning>={target}',20000)
        await wait(g,f'G.over||G.inning>={target}',20000)
        if await h.evaluate('()=>G.over'):break
        snap=await together(h,g,'inning change '+str(target))
        if target==3:check(counts['lostChunk']==1,'recovered after dropped snapshot fragment')
        if target==4:
            check(await h.evaluate('()=>cleanings.some(([i])=>i===4)'),'host ran actual 3rd-inning cleaning')
            outage=True
            await cut('h');await cut('g')
            for p in [h,g]:await wait(p,"!!pvHold&&!!document.getElementById('pvRecover')")
            await asyncio.sleep(11.3)
            for p in [h,g]:
                check(await p.evaluate('()=>!!pvHold&&!!rsGet()'),'resume metadata remains after original hello timeout')
                await p.evaluate("()=>{doPitch();doSwing();fastForward(2)}")
                check(await board(p)==snap,'input blocked during outage')
            state['noAck']=state['noConfirm']=True
            outage=False
            await together(h,g,'both endpoints resume after outage and ack loss',snap)
            check(counts['droppedAck'] and counts['droppedConfirm'],'recovery tolerates lost ACK and confirmation')
            await sockets['h'].send_bytes(state['old']);await asyncio.sleep(.3)
            check(await board(h)==snap,'stale pre-recovery action ignored')
        if target==5:
            await cut('g');await asyncio.sleep(.3)
            await together(h,g,'guest socket closed while host connected',snap)
        if target==6:
            await g.reload(wait_until='domcontentloaded')
            await together(h,g,'guest full browser reload',snap)
        if target==7:
            check(await h.evaluate('()=>cleanings.some(([i])=>i===7)'),'host ran actual 6th-inning cleaning')
            await h.reload(wait_until='domcontentloaded')
            await together(h,g,'host full browser reload',snap)
        if target==8:
            await cut('h');await asyncio.sleep(.3)
            await together(h,g,'host socket lost, guest still online',snap)
        if target==9:
            # A per-pitch checkpoint includes a nonzero count or out.
            pitcher=h if await h.evaluate('()=>humanPitch()') else g
            await pitcher.locator('#btnPitch').tap();await wait(h,"st.mode!=='ready'||G.balls+G.strikes>0")
            await wait(h,"st.mode==='ready'");await asyncio.sleep(.4)
            snap=await together(h,g,'ninth-inning count')
            await asyncio.gather(h.reload(wait_until='domcontentloaded'),g.reload(wait_until='domcontentloaded'))
            await together(h,g,'both pages restored incl. balls/strikes',snap)
        target+=1
        if target>13:raise AssertionError('past extra innings')
    check(await board(h)==await board(g) and (await board(h))[1]>=9,'final box score and inning state agree')
    check(opens['a']==2,'players stay on original broker after fallback')
    check(all(await asyncio.gather(*(p.evaluate('()=>!rsGet()') for p in [h,g]))),'no resume after game over')
    print('SCORE', (await board(h))[6:8], 'TRANSPORT',dict(counts), 'BROKERS',dict(opens))
async def more(browser,url):
    global outage,denied
    denied=True
    h,g=await pair(browser,url)
    # Trigger the visibility probe in the same task: otherwise another valid ping may land first.
    await h.evaluate("()=>{NETX.seen=Date.now()-16000;document.dispatchEvent(new Event('visibilitychange'))}")
    await wait(h,"!!pvHold||NETX.epoch>1",7000)
    await asyncio.sleep(.55)
    await together(h,g,'heartbeat loss and automatic recovery')
    outage=True
    await cut('h');await cut('g')
    for p in [h,g]:
        await wait(p,'!!pvHold')
        await p.evaluate("()=>{pvHold.until=Date.now()-1;pvPump()}")
    check(await h.evaluate("()=>MODE==='game'&&!NET.on&&!rsGet()&&!pvHold"),'elapsed 60-second deadline: host CPU fallback and no residual session')
    check(await g.evaluate("()=>!NET.on&&!pvHold&&!rsGet()&&document.body.innerText.includes('재접속 종료')"),'elapsed deadline: guest returns to menu, no phantom connection')
    print('Timeout branch forced by moving deadline after disconnect, not a 60s wait.')
async def every_pitch(h,g):
    # Advance only the animation clock to shorten wind-up/post-play. Each pitch still travels
    # through a normal pitcher input. No mode or game state is overwritten; no fastForward.
    for p in (h,g):
        await p.evaluate("""()=>{
          const native=requestAnimationFrame;
          let t=performance.now(),prior=t;
          window.requestAnimationFrame=f=>native(now=>{
             if(f.name!=='frame'){f(now);return}
             t+=Math.min(410,Math.max(0,now-prior)*14);prior=now;f(t)
          });
          window.driving=false;window.pressCount=0;window.nextStop=4;
          window.driver=setInterval(()=>{
            if(!window.driving||!G||G.over||G.halt||pvHold||st.mode!=='ready'||!humanPitch()||NET.sent||G.inning>=window.nextStop||anyOpen())return;
            // Aim at the center, except four intentional low walk opportunities in the first half.
            const low=G.inning===1&&G.half===0&&G.away.idx<4&&G.outs===0;
            st.aim={x:low?.46:0,y:low?.23:.75};
            ++window.pressCount;document.getElementById('btnPitch').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch'}))
          },65)
        }""")
    for stop in [4,7,9,99]:
        for p in (h,g):await p.evaluate('stop=>{window.nextStop=stop;window.driving=true}',stop)
        for p in (h,g):await wait(p,f'G.over||(G.inning>={stop}&&!G.halt&&st.mode==="ready")',120000)
        if stop!=99:
            snap=await together(h,g,'no fast-forward, inning '+str(stop))
            if stop in [4,7]:
                await cut('h' if stop==4 else 'g');await asyncio.sleep(.3)
                await together(h,g,'no fast-forward, transport reset after cleaning',snap)
            else:
                for p in (h,g):
                    await p.evaluate("""()=>{
                     const saved=window.driver;clearInterval(saved);
                     window.driver=setInterval(()=>{
                      if(!G||G.over||G.halt||pvHold||st.mode!=='ready'||!humanPitch()||NET.sent||G.outs>=1||anyOpen())return;
                      st.aim={x:0,y:.75};++window.pressCount;doPitch()
                     },65)
                    }""")
                for p in (h,g):await wait(p,'G.outs>0&&st.mode==="ready"&&!G.halt',30000)
                mid=await together(h,g,'ninth inning one-out checkpoint')
                await cut('g');await asyncio.sleep(.3)
                await together(h,g,'ninth inning one-out reconnect',mid)
                for p in (h,g):
                    await p.evaluate("""()=>{
                     clearInterval(window.driver);
                     window.driver=setInterval(()=>{
                      if(!G||G.over||G.halt||pvHold||st.mode!=='ready'||!humanPitch()||NET.sent||anyOpen())return;
                      ++window.pressCount;doPitch()
                     },65)
                    }""")
    score=await board(h)
    check(score==await board(g) and score[1]>=9 and not counts['ff'],'no fast-forward, identical final score')
    print('FINAL',score[1:8],'PITCHER INPUTS',await asyncio.gather(*(p.evaluate('()=>window.pressCount') for p in [h,g])), 'TRANSPORT',dict(counts))

async def main():
    run,url=await server()
    async with async_playwright() as pl:
        b=await pl.chromium.launch(headless=True,executable_path=CHROME,args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows'])
        try:
            h,g=await pair(b,url)
            if '--all-pitches' in sys.argv:await every_pitch(h,g)
            else:await test(h,g)
            if not legacy and '--all-pitches' not in sys.argv:
                for p in [h,g]:await p.context.close()
                await more(b,url)
            if legacy:
                print('Original JavaScript findings:',collections.Counter(errors))
            else:check(not errors,'no game JavaScript errors')
        except Exception:
            for c in b.contexts:
                for p in c.pages:
                    try:print('STATUS',await p.evaluate("""()=>[MODE,NET.host,NET.on,!!NETX.mq,NETX.welcomed,NETX.epoch,NETX.tx,NETX.rx,!!NET.wait,!!NET.rejoin,st.mode,G?.inning,G?.half,G?.halt,G?.ffOK,document.body.innerText.slice(-120)]"""))
                    except Exception:pass
            print('errors',errors[:6],'counts',dict(counts));raise
        finally:await b.close();await run.cleanup()
if __name__=='__main__':asyncio.run(main())

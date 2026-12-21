#!/usr/bin/env node
/* 모바일 렌더 측정·재생 비교. 난수와 시계를 고정해 같은 경기를 프레임 단위로 재생한다.
   node tools/bench-mobile-render.cjs [--root 폴더] [--frames 900] [--size 390x844] [--throttle 4] [--seed 7] [--dpr 3] [--shots 폴더] [--out 파일]
   trace: 판정·점수·공 위치·난수 호출 수의 해시. 그리기만 바꿨다면 수정 전후가 같아야 한다. */
'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i<0?d:process.argv[i+1]};
const root=path.resolve(arg('root',path.join(__dirname,'..'))),frames=+arg('frames',900),[vw,vh]=arg('size','390x844').split('x').map(Number);
const throttle=+arg('throttle',4),seed=+arg('seed',7),dpr=+arg('dpr',3),shots=arg('shots',''),out=arg('out','');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.css':'text/css'};

// 페이지 안: 가상 시계. freeze() 전에는 스스로 흐르고, 그 뒤에는 step()으로만 흐른다.
function clockShim(seed){
  const real=performance.now.bind(performance),realInterval=setInterval.bind(window);
  let now=1000,id=1,auto=true;const jobs=new Map(),epoch=1790000000000;
  let s=seed>>>0;window.__rand=0;
  Math.random=()=>{window.__rand++;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
  performance.now=()=>now;Date.now=()=>epoch+Math.floor(now);
  const add=(fn,ms,every)=>{const k=id++;jobs.set(k,{fn,at:now+Math.max(0,+ms||0),every});return k};
  window.setTimeout=(fn,ms,...a)=>add(()=>typeof fn==='function'&&fn(...a),ms);
  window.setInterval=(fn,ms,...a)=>add(()=>fn(...a),ms,Math.max(10,+ms||0));
  window.clearTimeout=window.clearInterval=k=>{jobs.delete(k)};
  let raf=[];window.requestAnimationFrame=fn=>{const k=id++;raf.push([k,fn]);return k};window.cancelAnimationFrame=k=>{raf=raf.filter(r=>r[0]!==k)};
  const step=()=>{now+=1000/60;
    for(const [k,j] of [...jobs].sort((a,b)=>a[1].at-b[1].at||a[0]-b[0]))if(jobs.has(k)&&j.at<=now){if(j.every)j.at=now+j.every;else jobs.delete(k);j.fn()}
    const q=raf;raf=[];for(const [,fn] of q)fn(now)};
  realInterval(()=>{if(auto)step()},8);
  window.__clock={real,step,freeze(){auto=false;for(const j of jobs.values())j.at+=1e5-now;now=1e5;s=seed>>>0;window.__rand=0}};
}
const stat=a=>{if(!a.length)return null;a=a.slice().sort((x,y)=>x-y);const r=v=>+v.toFixed(2);return{n:a.length,p50:r(a[a.length>>1]),p95:r(a[Math.floor(a.length*.95)]),max:r(a[a.length-1])}};
(async()=>{
  const server=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(new URL(q.url,'http://x').pathname));
    if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){r.writeHead(404);return r.end()}
    r.writeHead(200,{'content-type':TYPES[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch();let code=0;
  try{
    const ctx=await browser.newContext({viewport:{width:vw,height:vh},deviceScaleFactor:dpr,isMobile:true,hasTouch:true,serviceWorkers:'block'}),page=await ctx.newPage();
    const errors=[],engine=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text())});
    page.on('request',r=>{if(/\/engine\//.test(r.url()))engine.push(r.url().split('/engine/')[1])});
    await page.route(u=>u.hostname!=='127.0.0.1',r=>r.abort());
    await page.addInitScript(clockShim,seed);
    await page.addInitScript(()=>{localStorage.setItem('dny_tut_done','1');localStorage.setItem('dny_snd','{"all":0}')});
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
    const click=async s=>{await page.waitForSelector(s,{state:'attached'});await page.evaluate(s=>document.querySelector(s).click(),s)};
    await click('#stMa');await click('#mdS [data-m="game"]');await click('#bReady');await click('#bPlay');await click('#ovp #go');
    await page.waitForFunction(()=>G&&!G.halt&&st.mode==='ready',null,{polling:50});
    if(vw>vh)await page.evaluate(()=>{LS.set(N9_LANDSCAPE_KEY,true);n9ApplyLandscape()});
    await page.evaluate(()=>{setMode('cpu');G.gameId='bench';__clock.freeze();
      const m=window.__m={},t=window.__t={h:2166136261,plays:[],scenes:{}};
      const time=(k,f)=>function(...a){const s=__clock.real();try{return f.apply(this,a)}finally{(m[k()]||(m[k()]=[])).push(__clock.real()-s)}};
      const draw=time(()=>'render:'+st.camMode,render);
      render=time(()=>'total:'+st.camMode,()=>{draw();ctx.getImageData(0,0,1,1)});   // total: 밀린 칠하기까지 끝난 시간
      drawPM=time(()=>'drawPM',drawPM);drawScene=time(()=>'drawScene',drawScene);
      window.__note=i=>{const h=st.hit,b=h&&st.ballAnim==='hit'?hitBall().map(v=>+v.toFixed(4)):0;
        const line=JSON.stringify([st.mode,st.camMode,+NOW.toFixed(4),G.inning,G.half,G.outs,G.balls,G.strikes,tot(G.away),tot(G.home),G.bases.map(r=>r?1:0),b,__rand]);
        for(let k=0;k<line.length;k++)t.h=Math.imul(t.h^line.charCodeAt(k),16777619);
        if(h&&h!==t.last){t.last=h;t.plays.push([i,h.type,h.how,h.res])}}});
    const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:throttle});
    const want=shots?new Set(arg('at','').split(',').filter(Boolean).map(Number)):new Set();
    for(let i=0;i<frames;){
      const n=want.size?1:Math.min(50,frames-i);
      await page.evaluate(([i,n])=>{for(let k=0;k<n;k++){__clock.step();
        if(!G.over&&st.mode==='ready'&&!G.halt&&!anyOpen()&&NOW-(window.__p||0)>.6){window.__p=NOW;doPitch()}
        __note(i+k)}},[i,n]);
      i+=n;if(want.has(i)){fs.mkdirSync(shots,{recursive:true});fs.writeFileSync(path.join(shots,i+'.png'),Buffer.from((await page.evaluate(()=>cv.toDataURL('image/png'))).split(',')[1],'base64'))}
    }
    const r=await page.evaluate(()=>({m:__m,trace:(__t.h>>>0).toString(16),plays:__t.plays,rand:__rand,state:[G.inning,G.half,tot(G.away),tot(G.home)],mode:st.mode}));
    const res={size:vw+'x'+vh,throttle,frames,seed,trace:r.trace,rand:r.rand,state:r.state,plays:r.plays,ms:Object.fromEntries(Object.entries(r.m).map(([k,v])=>[k,stat(v)])),engineRequests:engine.length,errors:[...new Set(errors)]};
    const text=JSON.stringify(res,null,1);if(out)fs.writeFileSync(out,text+'\n');console.log(JSON.stringify(res));
    if(res.errors.length)code=1;
  }finally{await browser.close();server.close()}
  process.exitCode=code;
})().catch(e=>{console.error(e);process.exit(1)});

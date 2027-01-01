#!/usr/bin/env node
'use strict';
/* 경기 엔진 자동 측정: node tools/sim/balance-sim.cjs
   국내 9개 구장을 고르게 돌며 경기를 빠르게 끝내고 팀 성적을 합산한다.
   N=45 경기 수(9의 배수 권장, 기본 45는 1분 남짓의 점검용. 수치를 판단할 때는 126 이상)  W=3 동시에 돌릴 화면 수  POOL=2026(2026 KBO 구단, 기본)·old(2008~2025 구단)·npb·mlb(2026 NPB·MLB 구단)
   PARK=jamsil 한 구장만 측정  PATCH='...' 측정 전에 실행할 코드  BB_CHROME 크롬 경로 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const ROOT = path.resolve(__dirname, '..', '..');
const FILES = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.csv':'text/csv; charset=utf-8',
  '.json':'application/json','.png':'image/png','.css':'text/css; charset=utf-8'};
const delay = ms => new Promise(r=>setTimeout(r,ms));

async function until(predicate, label, timeout=15000) {
  const end=Date.now()+timeout;
  while(Date.now()<end){
    const result=await predicate();
    if(result)return result;
    await delay(50);
  }
  throw Error('Timed out: '+label);
}
class Page {
  constructor(socket) {
    this.socket=socket;this.id=0;this.waiting=new Map();this.errors=[];
    socket.addEventListener('message',e=>{
      const m=JSON.parse(e.data);
      if(m.id){
        const {resolve,reject}=this.waiting.get(m.id);this.waiting.delete(m.id);
        if(m.error)reject(Error(m.error.message));else resolve(m.result);
      }else if(m.method==='Runtime.exceptionThrown'){
        this.errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
      }
    });
  }
  send(method,params={}){
    return new Promise((resolve,reject)=>{
      const id=++this.id;this.waiting.set(id,{resolve,reject});
      this.socket.send(JSON.stringify({id,method,params}));
    });
  }
  async eval(expression){
    const value=await this.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});
    if(value.exceptionDetails)throw Error(value.exceptionDetails.exception?.description||value.exceptionDetails.text);
    return value.result?.value;
  }
  wait(expression,label,timeout){return until(()=>this.eval(expression),label,timeout)}
  async click(sel){
    await this.wait('!!document.querySelector('+JSON.stringify(sel)+')',sel);
    await this.eval('document.querySelector('+JSON.stringify(sel)+').click()');
  }
  async open(url,width,height){
    await this.send('Runtime.enable');
    await this.send('Page.enable');
    await this.send('Network.enable');
    await this.send('Network.setBlockedURLs',{urls:['https://fonts.googleapis.com/*','https://fonts.gstatic.com/*','https://www.gstatic.com/firebasejs/*']});
    await this.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await this.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await this.send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('dny_opening_entry',JSON.stringify('auto')); localStorage.setItem('dny_tut_done','1'); localStorage.setItem('dny_snd','{\"all\":0}');"});
    await this.send('Page.navigate',{url});
    await this.wait('!!document.querySelector("#stMa")','start page');
    await this.click('#stMa');
    await this.wait('!!document.querySelector("#bReady")','major setup');
  }
}
async function browser() {
  const binary=process.env.BB_CHROME||
    (process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'chromium');
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'bb-v7-browser-'));
  const processHandle=spawn(binary,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
  processHandle.on('error',e=>console.error(e.message));
  const port=await until(()=>{
    try{return Number(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0])}catch{return 0}
  },'Chrome debugging port');
  async function newPage(){
    const endpoint='http://127.0.0.1:'+port;
    const info=await fetch(endpoint+'/json/new?about:blank',{method:'PUT'}).then(r=>r.json());
    const socket=new WebSocket(info.webSocketDebuggerUrl);
    await once(socket,'open');
    return new Page(socket);
  }
  return {newPage,close(){processHandle.kill()}};
}
function server(){
  return http.createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    const file=path.resolve(ROOT, '.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
    res.setHeader('Content-Type',FILES[path.extname(file)]||'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
}


(async()=>{const app=server();app.listen(0,'127.0.0.1');await once(app,'listening');
 const url='http://127.0.0.1:'+app.address().port+'/';const chromes=[];const N=+(process.env.N||45),W=Math.max(1,Math.min(N,+(process.env.W||3))),PATCH=process.env.PATCH||'';
 const PARKS=process.env.PARK?[process.env.PARK]:['jamsil','daegu','gwangju','gocheok','daejeon','sajik','ssg','nc','kt'];
 const POOL=process.env.POOL==='old'?"/^20(0[89]|1\\d|2[0-5]) /.test(c)":"/^2026 "+({npb:'NPB',mlb:'MLB'}[process.env.POOL]||'KBO')+"/.test(CLUB_GROUP[c]||'')";
 try{const errors=[];
  async function part(w){const chrome=await browser();chromes.push(chrome);const page=await chrome.newPage();await page.open(url,390,844);
  const out=await page.eval(`(async()=>{${PATCH};const cs=clubs().filter(c=>${POOL}),simParks=${JSON.stringify(PARKS)};if(cs.length<2)throw Error('측정할 구단이 없습니다');if(simParks.some(id=>!PARKS.some(x=>x.id===id)))throw Error('모르는 구장');const T={g:0,pa:0,ab:0,h:0,d2:0,d3:0,hr:0,bb:0,hbp:0,k:0,sf:0,r:0,er:0,outs:0,sb:0,cs:0,inn:0,parks:{}};
   for(let g=${w};g<${N};g+=${W}){cs.sort();const a=cs[(g*7)%cs.length];let b=cs[(g*13+5)%cs.length];if(b===a)b=cs[(g*13+6)%cs.length];
     setMode('game');S.innings=9;setClub(0,a,{specials:false});setClub(1,b,{specials:false});S.names=[a,b];closeModal();closeOverlay();if(startGame(undefined,{specials:false})===false){closeModal();continue}
     const park=simParks[g%simParks.length];setPark(park);T.parks[park]=(T.parks[park]||0)+1;$('#ovp #go')&&$('#ovp #go').click();closeModal();closeOverlay();
     await new Promise(r=>{fastForward(999);let k=0;const iv=setInterval(()=>{k++;if(G&&G.over||k>400){clearInterval(iv);r()}},50)});if(!G.over){fastForward(999);await new Promise(r=>setTimeout(r,8000))}if(!G.over){window.__dbg=JSON.stringify({inn:G.inning,half:G.half,halt:G.halt,mode:st.mode,ov:$('#overlay').classList.contains('on'),md:$('#modal').classList.contains('on'),mt:$('#modal').textContent.slice(0,80)});break}
     T.g++;T.inn+=G.inning;G.teams.forEach(t=>{const hs=new Set([...t.lineup,...t.bench,...t.used.filter(p=>p.pc==null)]);hs.forEach(b=>{const s=b.st;if(!s)return;T.pa+=s.pa;T.ab+=s.ab;T.h+=s.h;T.d2+=s.d2;T.d3+=s.d3;T.hr+=s.hr;T.bb+=s.bb;T.hbp+=s.hbp;T.k+=s.k;T.sf+=s.sf||0;T.sb+=s.sb||0;T.cs+=s.cs||0});
       T.r+=tot(t);(t.pitchLog||[]).forEach(p=>{if(p&&p.st){T.er+=p.st.er||0;T.outs+=p.st.outs||0}})});closeOverlay();closeModal();await new Promise(r=>setTimeout(r,300));closeOverlay();closeModal()}
   T.dbg=window.__dbg||'';return JSON.stringify(T)})()`);
  errors.push(...page.errors);return JSON.parse(out)}
  const T=(await Promise.all(Array.from({length:W},(_,w)=>part(w)))).reduce((t,o)=>{for(const k in o){if(k==='parks')for(const p in o.parks)t.parks[p]=(t.parks[p]||0)+o.parks[p];else t[k]+=o[k]}return t});
  if(T.g!==N)console.error(`경고: ${N}경기 중 ${T.g}경기만 끝났습니다. ${T.dbg}`);
  const ob=(T.h+T.bb+T.hbp)/(T.ab+T.bb+T.hbp+T.sf),sl=(T.h+T.d2+2*T.d3+3*T.hr)/T.ab;
  console.log('구장별 경기 수',JSON.stringify(T.parks));console.log(JSON.stringify({games:T.g,AVG:+(T.h/T.ab).toFixed(3),OBP:+ob.toFixed(3),SLG:+sl.toFixed(3),OPS:+(ob+sl).toFixed(3),ERA:+(T.er*27/T.outs).toFixed(2),RG:+(T.r/T.g/2).toFixed(2),HRG:+(T.hr/T.g/2).toFixed(2),BBp:+((T.bb+T.hbp)/T.pa*100).toFixed(1),Kp:+(T.k/T.pa*100).toFixed(1),SBG:+(T.sb/T.g/2).toFixed(2)}),errors.slice(0,3));
 }finally{chromes.forEach(c=>c.close());app.close()}})().catch(e=>{console.error(e);process.exit(1)});

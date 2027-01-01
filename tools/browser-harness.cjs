#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const ROOT = path.resolve(__dirname, '..');
const FILES = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.csv':'text/csv; charset=utf-8',
  '.json':'application/json','.png':'image/png'};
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
    await this.send('Network.setBlockedURLs',{urls:['https://fonts.googleapis.com/*','https://fonts.gstatic.com/*']});
    await this.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await this.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await this.send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('dny_opening_entry',JSON.stringify('auto')); localStorage.setItem('dny_tut_done','1'); localStorage.setItem('dny_snd','{\"all\":0}');"});
    await this.send('Page.navigate',{url});
    try{await this.wait('!!document.querySelector("#stMa")','start page')}catch(e){throw Error([e.message,...this.errors,await this.eval('document.body.innerText.slice(-400)')].join('\n'))}
    await this.click('#stMa');
    await this.wait('!!document.querySelector("#bReady")','major setup');
  }
}
async function browser() {
  const binary=process.env.BB_CHROME||
    (process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':'chromium');
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'bb-v7-browser-'));
  // 마우스가 없는 CI에서도 PC 배치(hover·pointer:fine)를 확인할 수 있게 마우스 환경으로 켠다.
  const processHandle=spawn(binary,['--headless=new','--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4','--disable-gpu','--no-first-run','--no-default-browser-check',
    '--disable-background-timer-throttling','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
  processHandle.on('error',e=>console.error(e.message));
  // CI 서버에서는 크롬이 켜지는 데 15초를 넘길 때가 있다. 끝내 켜지지 않으면 크롬을 꺼서 검사가 멈춰 있지 않고 바로 실패하게 한다.
  const port=await until(()=>{
    try{return Number(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0])}catch{return 0}
  },'Chrome debugging port',60000).catch(e=>{close();throw e});
  async function newPage(){
    const endpoint='http://127.0.0.1:'+port;
    const info=await fetch(endpoint+'/json/new?about:blank',{method:'PUT'}).then(r=>r.json());
    const socket=new WebSocket(info.webSocketDebuggerUrl);
    await once(socket,'open');
    return new Page(socket);
  }
  // 크롬의 자식 프로세스가 조금 늦게 끝나며 파일을 남길 수 있어, 비워질 때까지 기다렸다 다시 지운다(rmSync의 maxRetries는 이 경우 듣지 않는다).
  function removeProfile(left){
    try{fs.rmSync(profile,{recursive:true,force:true})}
    catch(e){if(!left||!['ENOTEMPTY','EBUSY','EPERM'].includes(e.code))throw e;setTimeout(()=>removeProfile(left-1),150)}
  }
  function close(){processHandle.once('exit',()=>removeProfile(20));processHandle.kill()}
  return {newPage,close};
}

// 화면 검사용 주소: TEST_URL이 없으면 저장소를 여는 임시 서버를 직접 띄운다.
async function site(query='?3d=0'){
  if(process.env.TEST_URL)return process.env.TEST_URL;
  const root=path.resolve(__dirname,'..'),types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.csv':'text/csv; charset=utf-8','.json':'application/json','.png':'image/png'};
  const srv=http.createServer((req,res)=>{
    let file;try{file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname))}catch{res.writeHead(400);res.end();return}
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
    res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
  });
  await new Promise(r=>srv.listen(0,'127.0.0.1',r));srv.unref();
  return 'http://127.0.0.1:'+srv.address().port+'/index.html'+query;
}

module.exports={browser,Page,until,site};

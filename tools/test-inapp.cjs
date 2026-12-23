#!/usr/bin/env node
'use strict';
// 인스타 진입 매크로(assets/inapp.js) 검증: 인앱 판별·외부 브라우저 링크(단위), 1·2·3단계와 일반 브라우저 무변경(실제 Chrome)
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {browser,until}=require('./browser-harness.cjs');
const {detect,cleanUrl,escapeLinks}=require('../assets/inapp.js');

const ROOT=path.resolve(__dirname,'..');
const UA={
  igIos:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,3; iOS 18_1; ko_KR; ko; scale=3.00; 1290x2796; 658632495)',
  igAndroid:'Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36 Instagram 357.0.0.48.83 Android (34/14; 480dpi; 1080x2125; samsung; SM-S918N; dm3q; qcom; ko_KR; 664283932)',
  fbIos:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.43.108;FBBV/123;FBDV/iPhone14,5;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBLC/ko_KR;FBOP/5]',
  threads:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Barcelona 350.0.0.20.104 (iPhone16,2; iOS 18_0; ko_KR)',
  safari:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  chromeAndroid:'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  desktop:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  kakaoIos:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 25.10.0',
  kakaoAndroid:'Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36 KAKAOTALK/25.10.0 (INAPP)'
};

function unit(){
  assert.deepEqual(detect(UA.igIos,'?from=ig'),{inApp:true,app:'instagram',os:'ios',from:'ig'});
  assert.deepEqual(detect(UA.igAndroid,''),{inApp:true,app:'instagram',os:'android',from:''});
  assert.equal(detect(UA.fbIos).app,'facebook');
  assert.equal(detect(UA.threads).app,'threads');
  for(const k of ['safari','chromeAndroid','desktop'])assert.equal(detect(UA[k],'?from=ig').inApp,false,k);
  const page='https://seung000313-oss.github.io/Bb/?from=ig&x=1#rec';
  assert.equal(cleanUrl(page),'https://seung000313-oss.github.io/Bb/?x=1#rec');
  const ios=escapeLinks(page,'ios');
  assert.equal(ios[0].href,'x-safari-https://seung000313-oss.github.io/Bb/?x=1#rec');
  assert.equal(ios[1].href,'googlechromes://seung000313-oss.github.io/Bb/?x=1#rec');
  const and=escapeLinks(page,'android');
  assert.equal(and.length,1);
  assert.equal(and[0].href,'intent://seung000313-oss.github.io/Bb/?x=1#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url='+encodeURIComponent('https://seung000313-oss.github.io/Bb/?x=1#rec')+';end');
  assert.deepEqual(escapeLinks(page,'other'),[]);
  assert.deepEqual(detect(UA.kakaoIos,'?from=kakao'),{inApp:true,app:'kakaotalk',os:'ios',from:'kakao'});
  assert.equal(detect(UA.kakaoAndroid).app,'kakaotalk');
  const kk=escapeLinks(page,'android','kakaotalk');
  assert.equal(kk[0].href,'kakaotalk://web/openExternal?url='+encodeURIComponent('https://seung000313-oss.github.io/Bb/?x=1#rec'));
  assert.equal(kk.length,2);
  assert.equal(escapeLinks(page,'ios','kakaotalk')[0].id,'kakao');
  assert.equal(escapeLinks(page,'android','instagram').length,1);
  assert.deepEqual(escapeLinks('file:///x/index.html','ios'),[]);
  const gacha=fs.readFileSync(path.join(ROOT,'assets/gacha.js'),'utf8');
  assert.match(gacha,/async function accLogin\(\)\{if\(window\.INAPP&&INAPP\.blockLogin\)return INAPP\.escape\('login'\)/);
  console.log('Unit: detection, clean URL and escape links passed.');
}

function server(){
  const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.csv':'text/csv; charset=utf-8','.json':'application/json','.png':'image/png','.css':'text/css','.jpg':'image/jpeg'};
  return http.createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    const file=path.resolve(ROOT,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
    if(!file.startsWith(ROOT+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
    res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
  });
}

async function load(chrome,url,ua,{pre='',block=[]}={}){
  const page=await chrome.newPage();
  await page.send('Runtime.enable');await page.send('Page.enable');await page.send('Network.enable');
  await page.send('Network.setBlockedURLs',{urls:['https://fonts.googleapis.com/*','https://fonts.gstatic.com/*','https://www.gstatic.com/*',...block]});
  await page.send('Network.setUserAgentOverride',{userAgent:ua});
  await page.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await page.send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('dny_tut_done','1');localStorage.setItem('dny_snd','{\"all\":0}');"+pre});
  await page.send('Page.navigate',{url});
  return page;
}

async function main(){
  unit();
  const srv=server();await new Promise(r=>srv.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+srv.address().port+'/';let chrome;
  try{
    chrome=await browser();
    // 1단계·2단계: 인스타(iOS)
    let p=await load(chrome,base+'?from=ig',UA.igIos);
    await p.wait('document.readyState==="complete"&&!!document.querySelector("#stMa")','start page (instagram)');
    const s1=await p.eval(`({inApp:INAPP.inApp,app:INAPP.app,bar:!!document.querySelector('#iab-bar'),menu:!!document.querySelector('#moreMenu [data-m="inapp"]'),cls:document.documentElement.classList.contains('inapp')})`);
    assert.deepEqual(s1,{inApp:true,app:'instagram',bar:true,menu:true,cls:true});
    await p.eval('accLogin()');
    const s2=await p.eval(`(()=>{const sh=document.querySelector('#iab-sheet');return{sheet:!!sh,title:sh&&sh.querySelector('h3').textContent,links:[...sh.querySelectorAll('a')].map(a=>a.href),copy:!!sh.querySelector('[data-iab=copy]'),fb:typeof firebase!=='undefined'&&!!firebase.auth}})()`);
    assert.equal(s2.sheet,true);assert.match(s2.title,/구글 로그인/);
    assert.ok(s2.links[0].startsWith('x-safari-http://127.0.0.1:'),s2.links[0]);
    assert.ok(!s2.links[0].includes('from=ig'));assert.equal(s2.copy,true);
    await p.eval(`document.querySelector('[data-iab=close]').click()`);
    assert.equal(await p.eval('!!document.querySelector("#iab-sheet")'),false);
    // 같은 세션에서 새로고침하면 안내 띠는 다시 뜨지 않음
    await p.send('Page.reload');await p.wait('document.readyState==="complete"&&!!document.querySelector("#stMa")','reload');
    assert.equal(await p.eval('!!document.querySelector("#iab-bar")'),false);
    // 게스트 플레이: 메이저 모드 진입까지
    await p.eval('document.querySelector("#stMa").click()');await p.wait('!!document.querySelector("#bReady")','major setup in app');
    assert.deepEqual(p.errors,[]);
    // Firebase SDK(다른 사이트) 불러오기 실패만으로는 미리보기를 띄우지 않음
    await p.wait('performance.now()>9600','watchdog window',15000);
    assert.equal(await p.eval('!!document.querySelector("#iab-preview")'),false);
    console.log('Stage 1-2 (Instagram iOS): notice, menu item, login sheet, guest play passed.');

    // 2단계: 인스타(Android) 링크
    p=await load(chrome,base,UA.igAndroid);await p.wait('document.readyState==="complete"&&!!document.querySelector("#stMa")','start page (android)');
    await p.eval(`INAPP.escape('menu')`);
    const a=await p.eval(`[...document.querySelectorAll('#iab-sheet a')].map(a=>a.getAttribute('href'))`);
    assert.equal(a.length,1);assert.match(a[0],/^intent:\/\/127\.0\.0\.1:\d+\/#Intent;scheme=http;package=com\.android\.chrome;S\.browser_fallback_url=/);
    console.log('Stage 2 (Instagram Android): intent link passed.');

    // 카카오톡(Android): 로그인 시트 첫 버튼은 kakaotalk 외부 열기, 시작 화면 초대 버튼은 키 없이 주소 복사로 대체
    p=await load(chrome,base+'?from=kakao',UA.kakaoAndroid,{pre:"Object.defineProperty(navigator,'share',{value:undefined,configurable:true});"});
    await p.wait('document.readyState==="complete"&&!!document.querySelector("#stInv")','start page (kakaotalk)');
    assert.equal(await p.eval('INAPP.app'),'kakaotalk');
    assert.equal(await p.eval('!document.querySelector(\'#moreMenu [data-m="invite"]\')'),true);   // 초대는 시작 화면에만
    await p.eval('accLogin()');
    const kk=await p.eval(`[...document.querySelectorAll('#iab-sheet a')].map(a=>a.getAttribute('href'))`);
    assert.match(kk[0],/^kakaotalk:\/\/web\/openExternal\?url=http%3A%2F%2F127\.0\.0\.1%3A\d+%2F$/);
    assert.match(kk[1],/^intent:\/\//);
    await p.eval(`document.querySelector('[data-iab=close]').click()`);
    assert.equal(await p.eval('SHARE.enabled'),false);
    await p.eval('document.querySelector("#stInv").click()');
    await p.wait('!!document.querySelector("#shareToast")&&document.querySelector("#shareToast").style.display==="block"','share fallback toast');
    assert.match(await p.eval('document.querySelector("#shareToast").textContent'),/복사|seung000313-oss\.github\.io\/Bb\/\?from=kakao/);
    assert.deepEqual(p.errors,[]);
    console.log('KakaoTalk in-app: external link, invite button fallback passed.');

    // 일반 브라우저: 아무것도 바뀌지 않음
    for(const k of ['safari','desktop']){
      p=await load(chrome,base+'?from=ig',UA[k]);await p.wait('document.readyState==="complete"&&!!document.querySelector("#stMa")','start page '+k);
      const n=await p.eval(`({inApp:INAPP.inApp,bar:!!document.querySelector('#iab-bar'),menu:!!document.querySelector('#moreMenu [data-m="inapp"]'),css:!!document.querySelector('#iab-css'),block:INAPP.blockLogin})`);
      assert.deepEqual(n,{inApp:false,bar:false,menu:false,css:false,block:false},k);
    }
    console.log('Normal browsers unchanged.');

    // 3단계: 그리기 불가
    p=await load(chrome,base,UA.igIos,{pre:"HTMLCanvasElement.prototype.getContext=function(){return null};"});
    await p.wait('!!document.querySelector("#iab-preview")','preview (no canvas)');
    const s3=await p.eval(`({why:INAPP.failReason,stage:INAPP.stage,links:document.querySelectorAll('#iab-preview a').length,boot:document.querySelector('#boot').classList.contains('off')})`);
    assert.deepEqual(s3,{why:'no-canvas',stage:3,links:2,boot:true});
    // 3단계: 같은 사이트 스크립트를 못 불러와 부팅 실패
    p=await load(chrome,base,UA.igIos,{block:['*assets/player-db-runtime.js*']});
    await p.wait('!!document.querySelector("#iab-preview")','preview (boot error)',20000);
    assert.equal(await p.eval('INAPP.failReason'),'boot-error');
    console.log('Stage 3: static preview on canvas failure and boot error passed.');
  }finally{chrome&&chrome.close();srv.close()}
}
main().catch(e=>{console.error(e);process.exit(1)});

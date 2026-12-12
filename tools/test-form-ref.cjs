#!/usr/bin/env node
'use strict';
// 고유 폼 스튜디오 '참고 영상으로 맞추기' 회귀 테스트.
// 실제 MediaPipe 대신, 게임 모형으로 알려진 폼을 만들어 MediaPipe 세계 좌표 형식(33관절, y 아래)으로 바꾼 뒤
// 시점 회전·좌우 반전·잡음을 넣고, 분석이 원래 값 근처로 돌아오는지 본다. 실행: BB_CHROME=/usr/bin/google-chrome node tools/test-form-ref.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const {browser, Page, until} = require('./browser-harness.cjs');

const ROOT = path.resolve(__dirname, '..');
const TYPES = {'.html':'text/html; charset=utf-8','.json':'application/json','.js':'text/javascript'};

function serve(){
  const srv = http.createServer((req,res)=>{
    const u = decodeURIComponent(new URL(req.url,'http://x').pathname);
    const f = path.join(ROOT, path.normalize(u).replace(/^([/\\])+/,''));
    if(!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){res.writeHead(404);res.end();return}
    res.writeHead(200,{'content-type':TYPES[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);
  });
  return new Promise(r=>srv.listen(0,'127.0.0.1',()=>r(srv)));
}

// 페이지 안에서 실행: 모형 → 가짜 MediaPipe 프레임
const GEN = `(function(){
  const MAP={0:'head',11:'shL',12:'shR',13:'elL',14:'elR',15:'haL',16:'haR',23:'hipL',24:'hipR',25:'knL',26:'knR',27:'anL',28:'anR',31:'toeL',32:'toeR'};
  window.__gen=function(Q,opt){const R=window.__formRef,out=[],fps=opt.fps||30,tr=opt.tRel||1.0,yaw=opt.yaw||0,mir=!!opt.mirror;let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647-.5};
    const[t0,t1]=opt.range;for(let t=0;t<=opt.len;t+=1/fps){const T=Math.max(t0,Math.min(t1,t-tr)),J=R.adj(T,Q),pel=[(J.hipL[0]+J.hipR[0])/2,(J.hipL[1]+J.hipR[1])/2,(J.hipL[2]+J.hipR[2])/2];
      const w=[];for(let i=0;i<33;i++){let k=MAP[i]||'pel';if(mir&&k.length>2&&/[LR]$/.test(k))k=k.slice(0,-1)+(k.endsWith('L')?'R':'L');const p=J[k]||pel;
        let x=(p[0]-pel[0])*1.85,y=(p[1]-pel[1])*1.85,z=(p[2]-pel[2])*1.85;if(mir)x=-x;const c=Math.cos(yaw),s=Math.sin(yaw),x2=x*c+z*s,z2=-x*s+z*c;
        w.push([x2+rnd()*opt.noise,-y+rnd()*opt.noise,-z2+rnd()*opt.noise])}
      out.push({t,w,n:null})}return out};
})()`;

(async()=>{
  const srv = await serve(), br = await browser();
  try{
    const page = await br.newPage();
    await page.send('Runtime.enable');await page.send('Page.enable');await page.send('Network.enable');
    await page.send('Network.setBlockedURLs',{urls:['https://fonts.googleapis.com/*','https://fonts.gstatic.com/*']});
    await page.send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
    await page.send('Page.navigate',{url:`http://127.0.0.1:${srv.address().port}/studio/forms/index.html`});
    await page.wait('!!(window.__formRef&&document.querySelector("#tune input"))','studio ready',30000);
    await page.eval(GEN);
    assert.equal(await page.eval('!document.getElementById("refBox").hidden'), false, '처음에는 영상 칸이 닫혀 있다');

    // 같은 드래그의 여러 input은 최초 자세와 비교하고 한 번에 되돌린다.
    async function compareKnob(id,part){
      const prior=await page.eval(`(()=>{
        const s=document.getElementById('${id}'),v=s.value;
        s.scrollIntoView({block:'center'});
        s.dispatchEvent(new PointerEvent('pointerdown'));
        s.value=s.min;s.dispatchEvent(new Event('input'));
        return v
      })()`);
      await page.wait('!document.getElementById("peek").hidden','직전 폼 비교');
      const first=await page.eval("document.getElementById('peekValues').textContent");
      await page.eval(`(()=>{
        const s=document.getElementById('${id}');
        s.value=s.max;s.dispatchEvent(new Event('input'));s.dispatchEvent(new PointerEvent('pointerup'))
      })()`);
      await page.wait(`document.getElementById('peekValues').textContent!==${JSON.stringify(first)}`,'드래그 갱신');
      const view=await page.eval(`(()=>{
        const rect=k=>document.getElementById(k).getBoundingClientRect(),a=rect('peek'),b=rect('${id}');
        return [document.getElementById('peekValues').textContent,document.getElementById('peekDelta').textContent,
          a.left>=0&&a.right<=innerWidth&&(a.bottom<=b.top||a.top>=b.bottom)]
      })()`);
      assert.equal(view[0].split('→')[0],first.split('→')[0]);
      assert.ok(view[1].includes(part)&&view[1].includes('cm'),view[1]);
      assert.ok(view[2],'비교창이 슬라이더를 가리지 않는다');
      await page.click('#undo');
      assert.equal(await page.eval(`document.getElementById('${id}').value`),prior);
      assert.ok(await page.eval("document.getElementById('peek').hidden"));
    }
    await compareKnob('k2_0','투구 손');

    // 투구폼: 알려진 값 → 복원
    const QP = {back:[-0.45,-0.35,0.2],fwd:[0.2,0.05,0.12],lat:[0.12,0,0.12],stride:0.22,shift:0.12,drop:0.05,kick:[0.15,-0.6,0.18],slot:-0.35,glove:0.1,tempo:0,pause:0};
    const keysP = [['back',0,.12],['kick',0,.06],['slot',null,.15],['fwd',0,.12],['lat',0,.1]];
    for(const opt of [{yaw:0},{yaw:0.7,noise:0.01},{yaw:-0.4,mirror:true,noise:0.01}]){
      const r = await page.eval(`(async()=>{const Q=${JSON.stringify(QP)};const raw=__gen(Q,${JSON.stringify({range:[-0.9,0.6],len:1.6,noise:0,...opt})});return await __formRef.run(raw)})()`);
      assert.ok(r.fitQ, '맞춘 값이 나온다 '+JSON.stringify(opt));
      for(const k in r.tg){if(r.tg[k]==null||r.mf[k]==null)continue;const d=Math.abs(r.mf[k]-r.tg[k])/r.scale[k];assert.ok(d<1.5, `특징값 ${k} 영상 ${r.tg[k]} · 맞춘 값 ${r.mf[k]} ${JSON.stringify(opt)}`)}
      for(const [k,i,tol] of keysP){const a=i==null?r.fitQ[k]:r.fitQ[k][i],b=i==null?QP[k]:QP[k][i];
        assert.ok(Math.abs(a-b)<=tol, `투구 ${k}${i==null?'':'['+i+']'} ${a} ≈ ${b} (±${tol}) ${JSON.stringify(opt)}`)}
      assert.ok(Math.abs(r.ana.t0-1.0)<0.08, '릴리스 시점 '+r.ana.t0);
      console.log('pitch ok', JSON.stringify(opt), JSON.stringify(r.fitQ));
    }
    // 화면: 표·적용 버튼
    assert.equal(await page.eval('document.querySelectorAll("#refRows tr").length'), 13);
    await page.eval('document.getElementById("refApply").click()');
    assert.ok(await page.eval('Math.abs(+document.querySelector("#tune input").value)>0'), '적용하면 슬라이더가 바뀐다');

    // 타격폼: 타자 카드로 바꾼 뒤
    await page.eval(`(()=>{const q=document.getElementById('q');q.value='이승엽';q.dispatchEvent(new Event('input'));const b=[...document.querySelectorAll('#res button')].find(x=>x.textContent.includes('타자'));b.click()})()`);
    await page.wait('document.getElementById("tuneH").textContent==="타격폼 조정"','batter card');
    await page.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await compareKnob('k1_1','배트 끝');
    await page.send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
    const QB = {width:0.08,open:0.06,hands:0.06,batAng:0,kick:[0.15,-0.4,0.12],crouch:0.05,lean:0.15,follow:0.3};
    const keysB = [['open',null,.05],['kick',0,.05],['lean',null,.12]];
    for(const opt of [{yaw:0.3},{yaw:2.2,mirror:true,noise:0.01}]){
      const r = await page.eval(`(async()=>{const Q=${JSON.stringify(QB)};const raw=__gen(Q,${JSON.stringify({range:[-0.8,0.4],len:1.4,noise:0,...opt})});return await __formRef.run(raw)})()`);
      assert.ok(r.fitQ, '타격 맞춘 값');
      for(const k in r.tg){if(r.tg[k]==null||r.mf[k]==null)continue;const d=Math.abs(r.mf[k]-r.tg[k])/r.scale[k];assert.ok(d<1.5, `특징값 ${k} 영상 ${r.tg[k]} · 맞춘 값 ${r.mf[k]} ${JSON.stringify(opt)}`)}
      for(const [k,i,tol] of keysB){const a=i==null?r.fitQ[k]:r.fitQ[k][i],b=i==null?QB[k]:QB[k][i];
        assert.ok(Math.abs(a-b)<=tol, `타격 ${k}${i==null?'':'['+i+']'} ${a} ≈ ${b} (±${tol}) ${JSON.stringify(opt)}`)}
      console.log('bat ok', JSON.stringify(opt), JSON.stringify(r.fitQ));
    }

    // 파일 올리기 → 관절 찾기(가짜 모델) → 표·겹쳐 그리기 → 적용. ffmpeg가 없으면 건너뜀
    const {execFileSync} = require('node:child_process');
    let tmp=null;try{tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'form-ref-'));
      execFileSync('ffmpeg',['-loglevel','error','-y','-f','lavfi','-i','testsrc=size=640x360:rate=30','-t','2','-pix_fmt','yuv420p','-c:v','libx264',path.join(tmp,'p.mp4')]);
      execFileSync('ffmpeg',['-loglevel','error','-y','-f','lavfi','-i','testsrc=size=320x180:rate=10','-t','1.6',path.join(tmp,'p.gif')])}catch(e){console.log('ffmpeg 없음: 파일 테스트 건너뜀');tmp=null}
    if(tmp){
      await page.eval(`(()=>{const q=document.getElementById('q');q.value='19 배영수';q.dispatchEvent(new Event('input'));document.querySelector('#res button').click()})()`);
      await page.wait('document.getElementById("tuneH").textContent==="투구폼 조정"','pitcher card');
      await page.eval(`(()=>{const Q=${JSON.stringify(QP)};window.__stubN=0;__formRef.setPose({detectForVideo(c,ts){const v=document.querySelector('#refV video');const t=v?v.currentTime:(window.__stubN++)/10;
        const f=__gen(Q,{range:[-0.9,0.6],len:t+0.001,noise:0,yaw:0.4,fps:1000,tRel:1.0}).pop();const n=f.w.map(p=>({x:.5+p[0]*.2,y:.5+p[1]*.2,z:0}));return{worldLandmarks:[f.w.map(p=>({x:p[0],y:p[1],z:p[2]}))],landmarks:[n]}}})})()`);
      const doc=await page.send('DOM.getDocument');
      for(const [file,expect] of [['p.mp4','영상을 불러왔다'],['p.gif','프레임을 불러왔다']]){
        const {nodeId}=await page.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#refFile'});
        await page.send('DOM.setFileInputFiles',{nodeId,files:[path.join(tmp,file)]});
        await page.wait(`document.getElementById('refMsg').textContent.includes(${JSON.stringify(expect)})`,file+' 불러오기',20000);
        await page.eval('window.__stubN=0;document.getElementById("refGo").click()');
        await page.wait(`document.getElementById('refMsg').textContent.includes('분석값 적용')`,file+' 분석',60000);
        assert.equal(await page.eval('document.querySelectorAll("#refRows tr").length'),13);
        assert.ok(await page.eval('!!document.querySelector("#refV canvas.ov")'),'관절 겹쳐 그리기 칸');
        const before=await page.eval('JSON.stringify([...document.querySelectorAll("#tune input")].map(x=>x.value))');
        await page.eval('document.getElementById("refApply").click()');
        assert.notEqual(await page.eval('JSON.stringify([...document.querySelectorAll("#tune input")].map(x=>x.value))'),before,file+' 적용');
        await page.eval('document.getElementById("refSync").click()');
        assert.equal(await page.eval(`document.getElementById("refSync").getAttribute("aria-pressed")`),"true",file+" 3D 같이 보기: "+await page.eval(`document.getElementById("refMsg").textContent+" / ana="+!!(__formRef.state&&__formRef.state().ana)`));
        console.log('file ok',file,await page.eval('document.getElementById("refMsg").textContent'));
      }
      if(process.env.FORM_REF_SHOT){for(const [w,h,n] of [[1280,900,'desk'],[390,844,'mob']]){await page.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<600});
        await page.eval('document.getElementById("refBox").scrollIntoView()');await new Promise(r=>setTimeout(r,400));const {data}=await page.send('Page.captureScreenshot',{format:'jpeg',quality:70});fs.writeFileSync(path.join(process.env.FORM_REF_SHOT,n+'.jpg'),Buffer.from(data,'base64'))}}
      fs.rmSync(tmp,{recursive:true,force:true});
    }
    // 링크 처리: YouTube는 보기만, 잘못된 링크는 거절
    await page.eval(`document.getElementById('refUrl').value='https://youtu.be/dQw4w9WgXcQ';document.getElementById('refLoad').click()`);
    await page.wait('!!document.querySelector("#refV iframe")','youtube iframe');
    assert.match(await page.eval('document.querySelector("#refV iframe").src'), /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
    assert.equal(await page.eval('getComputedStyle(document.getElementById("refGo")).display'), 'none', 'YouTube에는 분석 버튼이 없다');
    await page.eval(`document.getElementById('refUrl').value='javascript:alert(1)';document.getElementById('refLoad').click()`);
    assert.match(await page.eval('document.getElementById("refMsg").textContent'), /http·https/);
    assert.deepEqual(page.errors, [], '페이지 오류 없음');
    console.log('form-ref: ok');
  }finally{br.close();srv.close()}
})().catch(e=>{console.error(e);process.exit(1)});

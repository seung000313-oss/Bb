'use strict';
const {site,browser}=require('./browser-harness.cjs'),assert=require('node:assert/strict'),fs=require('node:fs');
const out=process.env.OUTPUT||'/tmp/nine-stable';fs.mkdirSync(out,{recursive:true});
const snap=async(p,n)=>{const a=await p.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(out+'/'+n+'.png',Buffer.from(a.data,'base64'))};
async function touch(p,s){let [x,y]=await p.eval(`(()=>{let r=document.querySelector(${JSON.stringify(s)}).getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`);await p.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await p.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
const size=()=>`(()=>{const q={};for(let s of ['#stage','.ctrl','#n9Approach','#btnTactic','#btnPitch','#btnBunt','#btnSwing','.matchup']){let r=$(s).getBoundingClientRect();q[s]=[r.x,r.y,r.width,r.height].map(v=>Math.round(v*10)/10)}return q})()`;
function same(x,y,label){for(let k of ['.ctrl','#n9Approach','#btnTactic','#btnPitch','#btnBunt','#btnSwing','#stage'])for(let i of [0,1,2,3])assert(Math.abs(x[k][i]-y[k][i])<1.5,`${label} ${k} ${i}: ${x[k][i]} / ${y[k][i]}`)}
(async()=>{let c;try{let url=await site('?3d=0');c=await browser();let p=await c.newPage();await p.open(url,390,844);await p.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});await p.click('#mdS [data-m="game"]');await p.click('#bReady');await p.click('#bPlay');await p.click('#ovp #go');await p.wait("G&&!G.halt&&st.mode==='ready'&&!$('#n9Approach').hidden",'live');
 for(let [width,height] of [[390,844],[430,932],[844,390]]){
  await p.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
  await p.eval("LS.set(N9_LANDSCAPE_KEY,true);n9ApplyLandscape();setMode('bat');st.cut=null;st.hit=null;st.camMode='pitch';st.mode='ready';G.halt=false;updateHUD();NineBat.sync()");
  await p.wait("$('#n9Approach').dataset.side==='bat'&&!$('#n9Approach button').disabled",'bat choices');await new Promise(r=>setTimeout(r,100));let base=await p.eval(size());await snap(p,width+'-bat-ready');
  // Change actual pitch state through runtime; use simulated state transitions separate from timing-sensitive play.
  await p.eval("startPitch({aim:{x:0,y:.75}});NineBat.sync()");let w=await p.eval(size());same(base,w,width+' windup');assert(await p.eval("$('#n9Approach button').disabled"));
  await p.eval("st.mode='inplay';st.hit=null;st.ballAnim=null;st.camMode='pitch';NineBat.sync();syncButtons()");let ip=await p.eval(size());same(base,ip,width+' inplay');assert(await p.eval("$('#n9Approach button').disabled&&!$('#n9Approach').hidden"));
  await p.eval("st.mode='post';st.until=NOW+100;NineBat.sync();syncButtons()");same(base,await p.eval(size()),width+' post');
  await p.eval("setMode('pitch');st.mode='ready';st.cut=null;st.hit=null;st.camMode='pitch';st.buntNext=false;updateHUD();NineBat.sync();syncButtons();syncBunt()");
  await p.wait("$('#n9Approach').dataset.side==='defense'&&!$('#n9Approach button').disabled",'defense ready');
  assert.deepEqual(await p.eval("[...$('#n9Approach').children].map(b=>b.textContent)"),['전진','정상','후진']);
  assert.equal(await p.eval("!!$('#dsB')"),false);let d=await p.eval(size());same(base,d,width+' defense ready');await snap(p,width+'-defense-ready');
  await touch(p,'#n9Approach [data-swing="0"]');assert.equal(await p.eval('dsVal()'),-1);assert.equal(await p.eval("$('#n9Approach').dataset.selected"),'0');
  await touch(p,'#n9Approach [data-swing="2"]');assert.equal(await p.eval('dsVal()'),1);assert.equal(await p.eval("$('#n9Approach').dataset.selected"),'2');
  await snap(p,width+'-defense-back');
  await touch(p,'#n9Approach [data-swing="1"]');assert.equal(await p.eval('dsVal()'),0);
  await p.eval("startPitch({aim:{x:0,y:.75}});NineBat.sync()");same(base,await p.eval(size()),width+' defense windup');
  console.log('PASS',width,height,JSON.stringify({footer:base['.ctrl'],stage:base['#stage'],strategy:base['#n9Approach']}));
 }
 assert.deepEqual(p.errors,[]);console.log('PASS all attack/defense state layouts and native direct defense choices');
}catch(e){console.error(e);process.exitCode=1}finally{if(c)c.close();setTimeout(()=>process.exit(process.exitCode||0),100)}})();

'use strict';
const fs=require('fs'),assert=require('node:assert/strict'),{browser,site}=require('./browser-harness.cjs');
const shapes=[[844,390],[667,375],[568,320],[932,430],[390,844]];
const tags=['#app','.top','.board','#lsw','.count','.bases','#stage','.matchup','.ctrl','#n9RunnerActions','#btnPitch','#btnSwing','#btnTactic','#btnBunt','#n9Approach','#zoomZ','#joy','#trajB','#pbtns button'];
const measure=`(()=>{const o={};for(const s of ${JSON.stringify(tags)}){const e=document.querySelector(s);if(e&&e.getClientRects().length){const r=e.getBoundingClientRect();o[s]=[r.x,r.y,r.width,r.height].map(v=>Math.round(v*10)/10)}};return {o,display:getComputedStyle($('#app')).display,coarse:matchMedia('(pointer:coarse)').matches,width:innerWidth,height:innerHeight,ready:st.mode,count:fieldTeam().pitcher.pc}})()`;
async function metrics(p){return p.eval(measure)}
async function touch(p,sel){const [x,y]=await p.eval(`(()=>{const r=$('${sel}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);await p.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await p.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
async function shot(p,name){if(!process.env.SNAP)return;const s=await p.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('.proof/'+name+'.png',Buffer.from(s.data,'base64'));}
(async()=>{let c;try{const url=await site();c=await browser();const p=await c.newPage();await p.open(url,390,844);await p.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 await p.click('#mdS [data-m="game"]');await p.click('#bReady');await p.click('#bPlay');await p.click('#ovp #go');await p.wait('G&&!G.halt&&st.mode==="ready"','live game');
 await p.eval('LS.set(N9_LANDSCAPE_KEY,true); n9ApplyLandscape();');
 for(const [width,height] of shapes){await p.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await p.eval("G.bases[0]=null;G.bases[1]=null;G.bases[2]=null;updateHUD()");await new Promise(r=>setTimeout(r,60));const empty=await metrics(p);
  await p.eval("G.bases[0]={b:batTeam().lineup[1]};updateHUD()");await p.wait("!$('#n9RunnerActions').hidden",'runner controls');await new Promise(r=>setTimeout(r,60));const loaded=await metrics(p);console.log(JSON.stringify({width,height,empty,loaded}));
  if(width===844)await shot(p,'after-bat-landscape');
  if(width>height){const q=loaded.o;assert.equal(loaded.display,'grid');assert(q['#stage'][3]>=height-130,'field height');assert(Math.abs(q['#stage'][3]-empty.o['#stage'][3])<2,'runner appearance does not resize field');assert(q['#n9RunnerActions'][0]>=q['#stage'][0]+q['#stage'][2]-1,'runner controls are off the field');for(const k of ['#btnPitch','#btnSwing','#btnTactic','#btnBunt'])if(q[k])assert(q[k][2]>=44&&q[k][3]>=44,k+' touch size');for(const k of ['#stage','#n9RunnerActions','#btnSwing'])assert(q[k][1]+q[k][3]<=height+1,k+' fits the viewport');}
 }
 await p.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});
 await p.eval("setMode('pitch');st.mode='ready';G.bases[0]={b:batTeam().lineup[1]};updateHUD();");
 await p.wait("$('#pad').classList.contains('on')&&!$('#btnPitch').disabled",'pitch controls');const pit=await metrics(p);console.log('pitch',JSON.stringify(pit));await shot(p,'after-pitch-landscape');
 {const d=pit.o;assert(d['#n9Approach'][3]>=38);assert.equal(await p.eval("$('#n9Approach').dataset.side"),'defense');assert.equal(await p.eval("!!$('#dsB')"),false);assert(d['#trajB'][3]>=44);assert(d['#zoomZ'][0]+d['#zoomZ'][2]<=d['#joy'][0]);assert(d['#joy'][1]+d['#joy'][3]<=390);const old=pit.count;
 await p.eval("G.bases=batTeam().lineup.slice(0,3).map(b=>({b}));updateHUD()");
 const runners=await p.eval("[...document.querySelectorAll('#n9RunnerActions button:not([hidden])')].map(b=>[b.offsetWidth,b.offsetHeight])");
 assert.equal(runners.length,3);assert(runners.every(([w,h])=>w>=44&&h>=44));
 await p.eval("document.documentElement.style.setProperty('--sn-android-nav-bottom','48px')");
 const inset=await metrics(p);assert(inset.o['#btnSwing'][1]+inset.o['#btnSwing'][3]<=342);
 await p.eval("document.documentElement.style.removeProperty('--sn-android-nav-bottom')");
 await touch(p,'#btnPitch');await p.wait(`fieldTeam().pitcher.pc>${old}`,'real native pitch after touch',15000);
 const now=await p.eval('G.inning+":"+G.half');await p.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});assert.equal((await metrics(p)).display,'flex');assert.equal(await p.eval('G.inning+":"+G.half'),now);
 await p.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await p.eval("document.documentElement.dataset.theme='excel'");assert.notEqual((await metrics(p)).display,'grid');}
 assert.deepEqual(p.errors,[]); console.log('PASS: landscape sizing, runners, touch pitch, rotation, Android inset, spreadsheet exception');
}catch(e){console.error(e);process.exitCode=1}finally{if(c)c.close();setTimeout(()=>process.exit(process.exitCode||0),150)}})();

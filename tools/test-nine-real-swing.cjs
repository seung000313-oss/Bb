'use strict';
const {site,browser}=require('./browser-harness.cjs'),assert=require('node:assert/strict');
async function touch(p,x,y,dur=30){const t=Date.now()/1000;await p.send('Input.dispatchTouchEvent',{type:'touchStart',timestamp:t,touchPoints:[{x,y}]});if(dur>50)await new Promise(r=>setTimeout(r,dur));await p.send('Input.dispatchTouchEvent',{type:'touchEnd',timestamp:t+dur/1000,touchPoints:[]})}
async function coords(p,s){return p.eval(`(()=>{let r=$(${JSON.stringify(s)}).getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`)}
async function start(p){await p.click('#mdS [data-m="game"]');await p.click('#bReady');await p.click('#bPlay');await p.click('#ovp #go');await p.wait("G&&!G.halt&&st.mode==='ready'&&!$('#btnPitch').disabled",'ready');}
(async()=>{let c;try{const url=await site(process.env.NINE_3D==='1'?'?engine=three':'?3d=0');c=await browser();const p=await c.newPage();p.socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')console.log('CONSOLE',m.params.args.map(x=>x.description||x.value))});await p.open(url,390,844);await p.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});await start(p);if(process.env.NINE_3D==='1')await p.wait("window.N9Engine3D?.enabled()&&N9E3.fig","3D",30000);
 await p.eval(`window.__swingTrace=[];for(let name of ['pointerdown','pointerup','pointercancel','click'])document.addEventListener(name,e=>{if(e.target.closest('#btnSwing,#btnPitch'))__swingTrace.push({name,target:e.target.id,button:e.button,mode:st.mode,swung:st.swung,disabled:$('#btnSwing').disabled,check:st.checkLoad,at:NOW})},true);`);
 for(const enabled of [false,true]){
  await p.eval(`n9CheckSwingEnabled=${enabled};LS.set('dny_check_swing',${enabled});__swingTrace=[]`);
  const [px,py]=await coords(p,'#btnPitch');await touch(p,px,py);
  await p.wait("st.mode==='flight'&&!$('#btnSwing').disabled",'actual flight',15000).catch(async e=>{console.log('flight failure',await p.eval("({mode:st.mode,halt:G.halt,disabled:$('#btnSwing').disabled,trace:__swingTrace,open:anyOpen()})"));throw e});
  const [x,y]=await coords(p,'#btnSwing');let before=await p.eval(`({mode:st.mode,dt:NOW-st.fs-st.pitch.D,check:n9CheckSwingEnabled,load:st.checkLoad,covered:document.elementFromPoint(${x},${y})?.id,disabled:$('#btnSwing').disabled})`);
  console.log('before',before);await touch(p,x,y,30);await p.wait('st.swung||st.mode==="inplay"||st.mode==="post"','actual swing commit',12000);
  console.log('after',await p.eval("({mode:st.mode,swung:st.swung,check:st.checkSwing,load:st.checkLoad,badge:$('#swb').textContent,trace:__swingTrace})"));
  assert(await p.eval('st.swung'),'normal tap must swing in live pitch, independent of check-swing setting');
  await p.wait("G&&!G.halt&&st.mode==='ready'&&!$('#btnPitch').disabled",'next pitch',20000);
 }
 console.log('PASS actual opponent pitch tap sequence');
 }catch(e){console.error(e);process.exitCode=1}finally{if(c)c.close();setTimeout(()=>process.exit(process.exitCode||0),150)}})();

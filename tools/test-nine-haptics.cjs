'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{site,browser}=require('./browser-harness.cjs');
const out=process.env.OUTPUT||'/tmp/nine-haptics-proof';fs.mkdirSync(out,{recursive:true});
async function snap(p,name){const shot=await p.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(out+'/'+name+'.png',Buffer.from(shot.data,'base64'))}
async function touch(p,sel){let [x,y]=await p.eval(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`);await p.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await p.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
const ready="G.halt=false;G.over=false;st.cut=null;st.hit=null;st.tA=null;st.mode='ready';st.camMode='pitch';updateHUD();NineBat.sync()";
(async()=>{let c;try{
 const url=await site('?3d=0');c=await browser();let p=await c.newPage();await p.open(url,390,844);await p.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 await p.click('#mdS [data-m="game"]');await p.click('#bReady');await p.click('#bPlay');await p.click('#ovp #go');await p.wait("G&&!G.halt&&st.mode==='ready'&&!$('#n9Approach').hidden",'ready');
 await p.eval("window.vibes=[];Object.defineProperty(navigator,'vibrate',{configurable:true,value:v=>{vibes.push(v);return true}})");
 await p.eval("setMode('bat');"+ready);
 const initial=await p.eval("(()=>{let r=$('#n9Approach').getBoundingClientRect(),k=getComputedStyle($('#n9Approach'),'::after');return {row:r.height,knob:k.width,knobH:k.height,footer:$('.ctrl').getBoundingClientRect().height}})()");
 assert.equal(initial.row,44);assert.equal(initial.knob,'19px');assert.equal(initial.knobH,'19px');
 await touch(p,'#n9Approach [data-swing="0"]');await touch(p,'#n9Approach [data-swing="0"]');await touch(p,'#n9Approach [data-swing="2"]');
 assert.deepEqual(await p.eval('vibes'),[12,12]);await snap(p,'attack-knob');
 await p.eval("setMode('pitch');"+ready);await touch(p,'#n9Approach [data-swing="0"]');await touch(p,'#n9Approach [data-swing="0"]');await touch(p,'#n9Approach [data-swing="2"]');
 assert.deepEqual(await p.eval('vibes'),[12,12,[9,28,9],[9,28,9]]);await snap(p,'defense-knob');
 // Score a real strikeout via the production event handler (controlled test state).
 await p.eval("G.outs=0;st.pitch=null;strikeout(false);");
 assert.deepEqual(await p.eval('vibes.at(-1)'),[36,45,36]);assert.equal(await p.eval('vibes.length'),5);
 await p.eval("setMode('bat');"+ready+";G.half=0;G.inning=1;G.outs=0;G.bases=[null,null,null];st.pitch=null;st.hit={res:'HR',how:'HR',type:'fb',err:false,iff:false,pole:true};applyHit();");
 assert.deepEqual(await p.eval('vibes.at(-1)'),[48,32,48,32,82]);assert.equal(await p.eval('vibes.length'),6);
 // CPU/spectator and wrong-side events produce no buzz.
 await p.eval("setMode('cpu');"+ready+";NineBat.haptic('k');NineBat.haptic('hr')");
 assert.equal(await p.eval('vibes.length'),6);
 await p.eval("setMode('bat');"+ready+";n9BatControlModal()");
 assert(await p.eval("$('#n9HapticSetting').checked"));await touch(p,'#n9HapticSetting');assert.equal(await p.eval("LS.get('dny_haptic',true)"),false);await snap(p,'setting-off');await touch(p,'#cl');
 await touch(p,'#n9Approach [data-swing="1"]');assert.equal(await p.eval('vibes.length'),6);
 await p.eval('n9BatControlModal()');assert.equal(await p.eval("$('#n9HapticSetting').checked"),false);await touch(p,'#n9HapticSetting');await touch(p,'#cl');
 await touch(p,'#n9Approach [data-swing="0"]');assert.equal(await p.eval('vibes.length'),7);
 // Browser without vibration: supported false, UI message, no errors.
 await p.eval("Object.defineProperty(navigator,'vibrate',{configurable:true,value:undefined});n9BatControlModal()");
 assert.equal(await p.eval('NineBat.hapticSupported()'),false);assert(await p.eval("$('#mdp').textContent.includes('진동을 지원하지 않습니다')"));await snap(p,'setting-unsupported');await touch(p,'#cl');
 await touch(p,'#n9Approach [data-swing="2"]');assert.equal(await p.eval('vibes.length'),7);
 assert.deepEqual(p.errors,[]);console.log('PASS',initial,'distinct patterns, actual K and HR, native selection events, no repeated selection/wrong-side/CPU vibration, persisted OFF/ON, unsupported browser fallback');
}catch(e){console.error(e);process.exitCode=1}finally{if(c)c.close();setTimeout(()=>process.exit(process.exitCode||0),100)}})();

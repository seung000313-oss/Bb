'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{site,browser}=require('./browser-harness.cjs');
const out=process.env.OUTPUT||'/tmp/nine-aim-proof';fs.mkdirSync(out,{recursive:true});
async function snap(p,name){const shot=await p.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(out+'/'+name+'.png',Buffer.from(shot.data,'base64'))}
async function at(p,x,y,hold=0){await p.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});if(hold)await new Promise(r=>setTimeout(r,hold));await p.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
async function touchFast(p,sel){let [x,y]=await p.eval(`(()=>{let r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);let t=Date.now()/1000;let a=p.send('Input.dispatchTouchEvent',{type:'touchStart',timestamp:t,touchPoints:[{x,y}]});let b=p.send('Input.dispatchTouchEvent',{type:'touchEnd',timestamp:t+.025,touchPoints:[]});await Promise.all([a,b])}
async function touch(p,sel,hold=0){const [x,y]=await p.eval(`(()=>{let r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`);await at(p,x,y,hold)}
async function start(p){await p.click('#mdS [data-m="game"]');await p.click('#bReady');await p.click('#bPlay');await p.click('#ovp #go');await p.wait("G&&!G.halt&&st.mode==='ready'&&!$('#n9Approach').hidden",'ready');}
(async()=>{let c;try{
 const url=await site(process.env.NINE_3D==='1'?'?engine=three':'?3d=0');c=await browser();let p=await c.newPage();await p.open(url,390,844);await p.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});await start(p);
 if(process.env.NINE_3D==='1'){await p.wait('window.N9Engine3D?.enabled()&&N9E3.fig','actual WebGL 3D renderer',30000);console.log('3D enabled',await p.eval('N9E3.fig'));}
 assert.equal(await p.eval("$('#n9Approach').children.length"),3);assert.equal(await p.eval("$('#n9Guess')||$('#n9Check')"),null);
 const w=await p.eval("(()=>{let a=$('#n9Approach').getBoundingClientRect(),s=$('#n9PitchGuess').getBoundingClientRect(),i=$('#pinfo').getBoundingClientRect(),cv=$('#cv').getBoundingClientRect();return {a:[a.x,a.y,a.width,a.height],s:[s.x,s.y,s.width,s.height],i:[i.x,i.y,i.width,i.height],cv:[cv.x,cv.y,cv.width,cv.height]}})()");
 console.log('mobile geometry',JSON.stringify(w));assert(w.s[1]>=w.i[1]+w.i[3]-1);for(let j of [0,2,3])assert(Math.abs(w.s[j]-w.i[j])<1,'aligned pitch HUD boxes');
 const [x,y]=await p.eval("(()=>{let z=n9CurrentZone(),q=pt([z.w*.62,z.lo+(z.hi-z.lo)*.72,0]),b=$('#cv').getBoundingClientRect();return[b.left+q.x/W*b.width,b.top+q.y/H*b.height]})()");
 await at(p,x,y);await touch(p,'#n9Approach [data-swing="0"]');assert.equal(await p.eval("$('#n9Approach').dataset.selected"),'0');await snap(p,'contact-ring');await touch(p,'#n9Approach [data-swing="1"]');await snap(p,'normal-ring');await touch(p,'#n9Approach [data-swing="2"]');
 assert.equal(await p.eval("$('#n9Approach').dataset.selected"),'2');const expected=await p.eval("NineBat.radius(2,effC(curBatter()))");await touch(p,'#n9PitchGuess');const guess=await p.eval("$('#n9PitchGuess').textContent");assert.notEqual(guess,'없음');await snap(p,'power-ring-and-pitch');
 const choices=await p.eval("n9PitchRows(fieldTeam().pitcher).filter(x=>!x.off).map(x=>x.n)");assert(choices.includes(guess));
 await p.eval("startPitch({name:"+JSON.stringify(guess)+",aim:{x:0,y:.75}})");
 const q=await p.eval("st.pitch.intent");console.log('intent',q);assert.equal(q.style,2);assert(Math.abs(q.radius-expected)<1e-9);let z=await p.eval('st.pitch.sz');assert(Math.abs(q.aimX-z.w*.62)<.018);assert(Math.abs(q.aimY-(z.lo+(z.hi-z.lo)*.72))<.018);assert(!await p.eval("$('#n9PitchGuess').disabled===false"));
 // Controlled QA strike: preserve selected name/intent, run the existing contact path at plate timing.
 await p.eval("st.pitch.tx=0;st.pitch.ty=(st.pitch.sz.lo+st.pitch.sz.hi)/2;st.pitch.zone=true;st.pitch.name="+JSON.stringify(guess)+";st.pitch.intent.pitchRead=1;st.pitch.intent.read=1;st.mode='flight';st.fs=NOW-st.pitch.D;st.swung=false;doSwing(false,0)");
 await p.wait("$('#n9PitchGuess').classList.contains('n9GuessResonate')&&$('#pinfo').classList.contains('n9GuessResonate')",'matched pitch resonance');const align=await p.eval("(()=>{let a=$('#pinfo').getBoundingClientRect(),b=$('#n9PitchGuess').getBoundingClientRect();return [a.x-b.x,a.width-b.width,a.height-b.height,b.top-a.bottom]})()");assert(align.slice(0,3).every(x=>Math.abs(x)<1)&&Math.abs(align[3]-5)<1);await snap(p,'pitch-read-resonance');
 // A clean local test game frame to exercise switch persistence and native short/long press paths.
 await p.eval("st.mode='ready';st.cut=null;st.cutNext=null;st.hit=null;st.ballAnim=null;st.camMode='pitch';st.swung=false;st.checkSwing=null;st.checkLoad=null;G.halt=false;updateHUD()");
 await touch(p,'nav [data-m="more"]');await touch(p,'#moreMenu [data-m="swing"]');assert(!await p.eval("$('#n9CheckSwingSetting').checked"));await touch(p,'#n9CheckSwingSetting');assert(await p.eval("LS.get('dny_check_swing',false)"));await snap(p,'check-swing-setting');await touch(p,'#cl');
 const setFlight=`(()=>{st.mode='flight';st.pitch=Object.assign(st.pitch||{},{D:3,zone:true,tx:0,ty:.75});st.fs=NOW;st.swung=false;st.checkSwing=null;st.checkLoad=null;st.swingAt=-9;G.halt=false;syncButtons()})()`;
 await p.eval(setFlight);await touchFast(p,'#btnSwing');await p.wait('st.swung&&!st.checkSwing','native single tap swings');await snap(p,'native-full-swing');
 await p.eval(setFlight);let [dx,dy]=await p.eval("(()=>{let r=$('#btnSwing').getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()");let t0=Date.now()/1000;await Promise.all([
 p.send('Input.dispatchTouchEvent',{type:'touchStart',timestamp:t0,touchPoints:[{x:dx,y:dy}]}),
 p.send('Input.dispatchTouchEvent',{type:'touchEnd',timestamp:t0+.025,touchPoints:[]}),
 p.send('Input.dispatchTouchEvent',{type:'touchStart',timestamp:t0+.13,touchPoints:[{x:dx,y:dy}]}),
 p.send('Input.dispatchTouchEvent',{type:'touchEnd',timestamp:t0+.155,touchPoints:[]})]);
 await p.wait('!!st.checkSwing&&typeof st.checkSwing.calledSwing==="boolean"','native double tap checks');assert.equal(await p.eval('st.swung'),await p.eval('st.checkSwing.calledSwing'));await snap(p,'native-check-swing');
 await p.eval(setFlight);await p.eval("$('#btnSwing').focus()");let t1=Date.now()/1000;await Promise.all([['keyDown',0],['keyUp',.025],['keyDown',.13],['keyUp',.155]].map(([type,delta])=>p.send('Input.dispatchKeyEvent',{type,timestamp:t1+delta,key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32})));
 await p.wait('!!st.checkSwing&&typeof st.checkSwing.calledSwing==="boolean"','Space double checks');
 await p.eval("st.mode='ready';st.cut=null;st.hit=null;st.ballAnim=null;st.camMode='pitch';st.swung=false;st.checkSwing=null;st.checkLoad=null;G.halt=false;updateHUD();LS.set(N9_LANDSCAPE_KEY,true);n9ApplyLandscape()");
 await p.send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});await p.wait("$('#n9Approach').getBoundingClientRect().height>0",'landscape swing controls');
 await snap(p,'landscape');const geo=await p.eval("(()=>{let s=$('#n9Approach').getBoundingClientRect(),b=$('#btnSwing').getBoundingClientRect(),v=$('#stage').getBoundingClientRect();return {s:s.bottom,b:b.bottom,v:v.height,H:innerHeight}})()");console.log('landscape',geo);assert(geo.s<=geo.H+1&&geo.b<=geo.H+1);
 assert.deepEqual(p.errors,[]);console.log('PASS: mobile real touch target, three modes, opponent pitch cycling, immutable lock, matched pitch resonance, setting persisted, native single/double tap and Space double, landscape');
}catch(e){console.error(e);process.exitCode=1}finally{if(c)c.close();setTimeout(()=>process.exit(process.exitCode||0),150)}})();

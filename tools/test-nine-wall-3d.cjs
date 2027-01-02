'use strict';
const fs=require('fs'),assert=require('assert/strict'),{site,browser}=require('./browser-harness-sw.cjs');
(async()=>{let c;try{
 const url=await site('?pc=1');c=await browser();const p=await c.newPage();await p.open(url,960,540);
 await p.click('#mdS [data-m="game"]');await p.click('#bReady');await p.click('#bPlay');await p.click('#ovp #go');await p.wait("G&&!G.halt&&st.mode==='ready'",'ready');
 console.log('engine',await p.eval("({enabled:N9Engine3D.enabled(),failed:N9Engine3D.failed})"));
 const m=await p.eval(`(()=>{window.requestAnimationFrame=()=>0;N9_PAUSE=NOW;const t=NOW,th=0,fr=fence(th),hh=wallH(th),T=3.4,K={gE:.45,gF:.8,gRoll:.2,wE:.4},g=ofGround(K,th,fr-.35,T, -8,hh*.64,-2);G.bases=[null,null,null];G.outs=0;st.cut=null;
 startHit({res:'2B',type:'fb',how:'FENCE',mw:true,T,h:16,dist:fr-.6,th,ev:150,la:22,err:false,post:postPath(g.S),fielder:'CF',pick:{k:'CF',t:T+1.4,r:fr-7}});
 NOW=t+T;st._camWorld=null;st.cp=[0,32,-34];st.cl=[0,0,52];st._camT=NOW-.1;render();return {ball:hitBall(),profile:n9E3Park().fenceProfile.length,engine:N9Engine3D.enabled(),stats:N9Engine3D.stats()}})()`);
 console.log('metrics',JSON.stringify(m));assert(m.engine&&m.profile>0&&m.stats?.calls>0);
 const shot=await p.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('/tmp/nine-wall-proof/pc3d-jamsil-wall.png',Buffer.from(shot.data,'base64'));assert.deepEqual(p.errors,[]);console.log('PASS actual software WebGL wall');
}catch(e){console.error(e);process.exitCode=1}finally{if(c)c.close();setTimeout(()=>process.exit(process.exitCode||0),100)}})();

'use strict';
const fs=require('fs'),assert=require('assert/strict'),{site,browser}=require('./browser-harness.cjs');
const out='/tmp/nine-wall-proof';
(async()=>{let c;try{
 const url=await site('?3d=0');c=await browser();const p=await c.newPage();await p.open(url,390,844);
 await p.click('#mdS [data-m="game"]');await p.click('#bReady');await p.click('#bPlay');await p.click('#ovp #go');await p.wait("G&&!G.halt&&st.mode==='ready'",'ready');
 await p.eval(`(()=>{window.requestAnimationFrame=()=>0;N9_PAUSE=NOW;window.fixture=(id,mode)=>{
   setPark(id);G.over=false;G.halt=false;G.outs=0;G.bases=[null,null,null];st.cut=st.tA=null;
   const th=id==='fenway'?-32:0,fr=fence(th),hh=wallH(th),T=3.4,K={gE:.45,gF:.8,gRoll:.2,wE:.4},g=ofGround(K,th,fr-.35,T,-10,Math.max(.3,hh*.64),-2);
   const h=mode==='outer'?{res:'HR',type:'fb',how:'HR',T:5,h:35,dist:fr+60,th,err:false}:mode==='hr'?{res:'HR',type:'fb',how:'HR',T:5,h:25,dist:fr+18,th,ev:155,la:28,err:false}:mode==='castle'?{res:'HR',type:'fb',how:'HR',T:5,h:19,dist:fr+55,th,ev:155,la:28,err:false}:{res:'2B',type:'fb',how:'FENCE',mw:true,hop:false,T,h:16,dist:fr-.6,th,ev:150,la:22,err:false,post:postPath(g.S),fielder:th<0?'LF':'CF',pick:{k:th<0?'LF':'CF',t:T+1.4,r:fr-7}};
   startHit(h);window.hitFixture=st.hit;window.t0=st.hitT0;
   st._camWorld=null;st._camFl=undefined;st.cp=[0,32,-34];st.cl=[0,0,52];st._camT=NOW;
   const rb=['castle','outer'].includes(mode)&&n9Rebound(st.hit);
   return {fr,hh,T:['castle','outer'].includes(mode)&&rb?rb.contact||rb.t0:st.hit.T,rebound:rb?{t0:rb.t0,land:rb.land,contact:rb.contact,samples:rb.S.length}:null}
 };window.frameAt=t=>{for(let i=0;i<Math.ceil(t/.1)+1;i++){NOW=t0+Math.min(t,i*.1);render()}const q=hitBall(),v=pt(q);return{q,v,camera:st.cp.slice(),target:st.cl.slice(),shot:st._camShot}}})()`);
 const frames=[];
 for(const [id,mode] of [['jamsil','outer']]){
  const c=await p.eval(`fixture('${id}','${mode}')`);console.log('fixture',id,mode,c);
  for(const [name,dt] of [['contact',0],['after',.32],['fall',.65]]){
   const m=await p.eval(`frameAt(${c.T+dt})`);frames.push({id,mode,name,...m});console.log(id,name,JSON.stringify(m));
   const shot=await p.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(out+'/'+id+'-'+mode+'-'+name+'.png',Buffer.from(shot.data,'base64'));
  }
 }
 fs.writeFileSync(out+'/outer-visual-metrics.json',JSON.stringify(frames,null,2));
 assert.deepEqual(p.errors,[]);console.log('PASS actual ball + camera draws for real authored outer wall');
}catch(e){console.error(e);process.exitCode=1}finally{if(c)c.close();setTimeout(()=>process.exit(process.exitCode||0),100)}})();

'use strict';
const assert = require('node:assert/strict');
const {browser}=require('./browser-harness.cjs');
const cases=[
 [2,'FENCE',[0],false,'2루타'],[2,'GRD',[],false,'2루타'],
 [3,'FENCE',[],false,'3루타'],[3,'OFHIT',[],false,'3루타'],
 [1,'OFHIT',[2],true,'끝내기 안타'],[2,'FENCE',[1],true,'끝내기 2루타'],
 [3,'OFHIT',[0],true,'끝내기 3루타'],[4,'HR',[],false,'솔로 홈런'],
 [4,'HR',[0],false,'투런 홈런'],[4,'HR',[0,1],false,'쓰리런 홈런'],
 [4,'HR',[0,1,2],true,'끝내기 그랜드슬램'],
 [4,'IPR',[0,1],false,'그라운드 홈런'],[4,'IPR',[0],true,'끝내기 그라운드 홈런'],
 [2,'FENCE',[2],true,'끝내기 안타'],
];
(async()=>{
 const c=await browser();
 try{
  for(const [w,h] of [[390,844],[1440,900]]){
   const p=await c.newPage();
   await p.open(process.env.TEST_URL||'http://127.0.0.1:39583/index.html?3d=0',w,h);
   if(w>1000)await p.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
   await p.click('#mdS [data-m="game"]');await p.click('#bReady');await p.click('#bPlay');await p.click('#ovp #go');
   await p.wait("G&&!G.halt&&st.mode==='ready'",'match ready');
   for(const [n,how,runners,ending,want] of cases){
    const out=await p.eval(`(([n,how,runners,ending])=>{
      G.half=1;G.inning=ending?G.innings:1;G.home.ls.fill(0);G.away.ls.fill(0);
      G.over=G.walkoff=false;G.outs=0;st.cut=st.pitch=st.tA=null;st.mode='ready';G.halt=false;
      const b=curBatter(),pit=fieldTeam().pitcher,old={...b.st};
      G.bases=[0,1,2].map(x=>runners.includes(x)?{b:batTeam().lineup[(batTeam().idx+x+1)%9],p:pit}:null);
      st.hit={res:n===4?(how==='IPR'?'3B':'HR'):n+'B',how:how==='IPR'?'OFHIT':how,ipr:how==='IPR',line:true,hop:true,mw:true,err:false,iff:false,pole:true};
      applyHit();
      const a=[$('#banner .t').textContent.replace(/!+$/,''),b.st.log.at(-1),b.st.h-old.h,b.st.hr-old.hr,b.st.d2-old.d2,b.st.d3-old.d3,G.walkoff];
      // Avoid end-game/next-timer between deterministic fixture calls.
      G.halt=true;G.over=false;G.walkoff=false;return a;
    })(${JSON.stringify([n,how,runners,ending])})`);
    const bases=want.endsWith('3루타')?3:want.endsWith('2루타')?2:n===4?4:1;
    assert.deepEqual(out,[want,want,1,+(bases===4),+(bases===2),+(bases===3),ending],w+' '+JSON.stringify([n,how,runners,ending]));
   }
   assert.deepEqual(p.errors,[]);
  }
  console.log('PASS: 14 hit fixtures at mobile and desktop, exact live banner + PA log, score/walk-off flags and stat deltas');
 }finally{c.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

'use strict';
const fs=require('fs'),assert=require('assert/strict'),{site,browser}=require('./browser-harness.cjs');
const out='/tmp/nine-wall-proof';
(async()=>{let c;try{
 const url=await site('?3d=0');c=await browser();const p=await c.newPage();await p.open(url,390,844);
 await p.click('#mdS [data-m="game"]');await p.click('#bReady');await p.click('#bPlay');await p.click('#ovp #go');await p.wait("G&&!G.halt&&st.mode==='ready'",'ready');
 const rr=await p.eval(`(()=>{window.requestAnimationFrame=()=>0;N9_PAUSE=NOW;const results=[];
 for(const id of ['jamsil','fenway','polo','baker','oracle','moon-base','frozen-river','infinity-castle']){
   setPark(id);if(WALLX){results.push({id,existing:true});continue}
   const faces=n9OuterFaces(),count=faces.length,cases=[];
   const th0=0;const dbg=faces.filter(f=>Math.min(...f.p.map(p=>p[0]))<=.04&&Math.max(...f.p.map(p=>p[0]))>=-.04&&Math.max(...f.p.map(p=>p[2]))>fence(0)+.5).map(f=>({r:Math.min(...f.p.map(p=>p[2])),top:Math.max(...f.p.map(p=>p[1])),bottom:Math.min(...f.p.map(p=>p[1])),p:f.p})).sort((a,b)=>a.r-b.r).slice(0,12);
   for(const th of [-40,-25,0,25,40])for(const hh of [2,7,15,25,35])for(const extra of [4,12,24,40,60]){
     const rm=rimAt(th),h={res:'HR',how:'HR',type:'fb',T:5,h:hh,land:P(fence(th)+extra,th),th};
     const hit=n9OuterWallImpact(h);if(!hit)continue;
     const r=n9Rebound(h);if(!r||!r.outer)throw Error('no real rebound '+id);
     const d=Math.hypot(...r.S[0].slice(1).map((x,i)=>x-hitPos(h,r.t0/h.T)[i]));
     const a=r.S[0].slice(1),b=r.S[1].slice(1),dot=b.reduce((v,x,i)=>v+(x-a[i])*hit.n[i],0);
     if(d>1e-7||dot<=0)throw Error('bad reflection '+id+' '+d+' '+dot);
     if(r.S.some(s=>s[2]<0||!s.every(Number.isFinite))||r.land==null||r.show<r.land)throw Error('invalid fall '+id);
     cases.push({th,hh,extra,contact:hit.p,normal:hit.n,join:d,fall:r.land??null,n:r.S.length,last:r.S.at(-1),minY:Math.min(...r.S.map(v=>v[2]))});
   }
   const th=0,rm=rimAt(th),clear={res:'HR',how:'HR',type:'fb',T:5,h:35,land:P(rm.r+14,th),th,outPark:true,rim:rm};
   if(n9Rebound(clear)!==null)throw Error('clear HR bounced '+id);
   results.push({id,count,cases,dbg});
 }
 return results})()`);console.log(JSON.stringify(rr));fs.writeFileSync(out+'/outer-actual.json',JSON.stringify(rr,null,2));const positives=rr.reduce((s,v)=>s+(v.cases?.length||0),0);console.log('outer positive',positives);assert(positives>0);
 assert.deepEqual(p.errors,[]);console.log('PASS authored outer-wall collision and unaffected outPark HRs')
}catch(e){console.error(e);process.exitCode=1}finally{if(c)c.close();setTimeout(()=>process.exit(process.exitCode||0),100)}})();

'use strict';
const fs=require('fs'),assert=require('assert/strict'),{site,browser}=require('./browser-harness.cjs');
const out='/tmp/nine-wall-proof';fs.mkdirSync(out,{recursive:true});
(async()=>{let c;try{
 const url=await site('?3d=0');c=await browser();const p=await c.newPage();await p.open(url,390,844);
 await p.click('#mdS [data-m="game"]');await p.click('#bReady');await p.click('#bPlay');await p.click('#ovp #go');await p.wait("G&&!G.halt&&st.mode==='ready'",'ready');
 const result=await p.eval(`(()=>{window.requestAnimationFrame=()=>0;N9_PAUSE=NOW;
 const parks=PARKS.map(x=>x.id),old=PARK.id,all=[],K={gE:.45,gF:.8,gRoll:.2,wE:.4};
 for(const id of parks){
   configureParkGeometry(id);const m=n9FenceProfile();let maxGap=0,maxJoin=0,wallCases=0,clearance=Infinity,postPoints=0;
   for(let th=-44.99;th<=44.99;th+=.25){const seg=m.find(x=>th>=x.a-1e-8&&th<=x.b+1e-8);if(!seg)throw Error('missing wall '+id+' '+th);
     const {a,b,h}=seg,x=fence(a)*Math.sin((a-th)*D2R),z=fence(a)*Math.cos((a-th)*D2R),X=fence(b)*Math.sin((b-th)*D2R),Z=fence(b)*Math.cos((b-th)*D2R);
     maxGap=Math.max(maxGap,Math.abs(fence(th)-(x*Z-X*z)/(x-X||1e-9)));
     if(Math.abs(h-wallH(th))>1e-7&&!WALLX)throw Error('height mismatch '+id+' '+th+' '+h+' '+wallH(th));
   }
   for(const th of [-42,-25,-5,0,16,31,43]){
     const fr=fence(th),height=wallH(th),T=3,contactY=Math.max(.3,height*.62),g=ofGround(K,th,fr-.35,T,-8,contactY,-5);
     const post=postPath(g.S),h={type:'fb',res:'2B',how:'FENCE',mw:true,T,h:19,ev:151,la:24,dist:fr-.6,th,land:P(fr-.6,th),post};
     const q=hitPos(h,1),b=postPos(h,T),d=Math.hypot(...q.map((x,i)=>x-b[i]));maxJoin=Math.max(maxJoin,d);wallCases++;postPoints+=post.length;
     if(d>1e-7||!post.every((r,i)=>!i||r[0]>post[i-1][0]))throw Error('join/path '+id+' '+th+' '+d);
     if(post[1]&&post[1][1]>=post[0][1])throw Error('no rebound '+id);
     if(!WALLX){const hr={type:'fb',how:'HR',res:'HR',T:4.5,h:8,ev:145,la:18,th,land:P(fr+5,th)};let lo=0,hi=1;for(let i=0;i<23;i++){const u=(lo+hi)/2,q=hitPos(hr,u);if(Math.hypot(q[0],q[2])<fr)lo=u;else hi=u;}
       const q=hitPos(hr,(lo+hi)/2);clearance=Math.min(clearance,q[1]-height);if(q[1]<height+.12)throw Error('HR wall underpass '+id+' '+th+' '+q[1]+' '+height);}
   }
   all.push({id,segments:m.length,gap:maxGap,join:maxJoin,cases:wallCases,clearance:Number.isFinite(clearance)?clearance:null,points:postPoints,special:!!WALLX});
 }
 configureParkGeometry(old);return all})()`);
 console.log(JSON.stringify(result));fs.writeFileSync(out+'/all-parks.json',JSON.stringify(result,null,2));
 const worst=Math.max(...result.filter(x=>!x.special).map(x=>x.gap));console.log('parks',result.length,'normal',result.filter(x=>!x.special).length,'max chord error',worst);
 assert(result.length>=60);assert(worst<.35);
 assert.deepEqual(p.errors,[]);console.log('PASS park geometry and wall continuity');
}catch(e){console.error(e);process.exitCode=1}finally{if(c)c.close();setTimeout(()=>process.exit(process.exitCode||0),100)}})();

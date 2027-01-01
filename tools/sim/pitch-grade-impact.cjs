'use strict';
// Paired synthetic plate appearances with the same batter, pitcher and RNG seeds.
// Not real player statistics; isolates pitch grade, pitch speed, and base stuff.
const {engine}=require('./manager-load.cjs')();
const {createRng}=require('../../career/core/rng.js');
const N=+process.env.PA||20000;
function run(grade,velo,stuff) {
 const b={id:'synthetic-batter',contact:80,power:75,speed:65,pos:'CF'}, count={}, pitches={}, g={n:0,w:0,exit:0,balls:0};
 for(let i=0;i<N;i++){
   const trace=[],pit={id:'synthetic-pitcher',control:75,stuff,velo,stamina:80,pc:0,outs:0,pitches:[{id:'ff',lv:60,grade,u:100,v:velo}],trace};
   const r=engine.plateAppearance(createRng('pitch-grade-impact-'+i),b,pit);
   count[r.res]=(count[r.res]||0)+1;
   for(const p of trace){g.n++;if(p.k==='W')g.w++;if(p.k==='B')g.balls++;if(p.h&&Number.isFinite(p.h.ev))g.exit+=p.h.ev;}
 }
 const hits=(count['1B']||0)+(count['2B']||0)+(count['3B']||0)+(count.HR||0),ab=N-(count.BB||0)-(count.HBP||0),round=x=>+x.toFixed(4);
 return {grade,velo,stuff,PA:N,AVG:round(hits/ab),Kpct:round((count.K||0)/N),BBpct:round((count.BB||0)/N),HRpct:round((count.HR||0)/N),whiffPerPitch:round(g.w/g.n),count};
}
const list=[...['C','B','A','S'].map(x=>run(x,145,75)),...[130,160].map(v=>run('B',v,75)),...[60,90].map(s=>run('B',145,s))];
console.log(JSON.stringify(list,null,2));

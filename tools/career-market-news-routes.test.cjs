'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const N=require('../career/core/news.js');
test('generated KBO transactions show their actual simulated route, not a generic transfer',()=>{
 const clubs=[{id:'a',name:'삼성'},{id:'b',name:'SSG'}],routes=[['fa','FA 이적',{grade:'A'}],['faCompensation','보상선수',{}],['trade','트레이드',{}],['secondDraft','2차 드래프트',{round:2}]];
 const current={season:2028,clubs,players:routes.map((_,i)=>({id:'p'+i,name:'선수'+i,club:'b',isP:false,pos:'CF',contact:75,power:75})),timeline:{moves:routes.map(([route,_,extra],i)=>({year:2028,id:'p'+i,from:'a',to:'b',route,...extra}))}};
 const opt={current,previous:{season:2027,clubs,players:[]},year:2028,seasonNo:2,state:{}};const before=JSON.stringify(opt),posts=N.build(opt);
 for(let i=0;i<routes.length;i++)assert.equal(posts.find(x=>x.id==='move-p'+i).label,routes[i][1]);
 assert.match(posts.find(x=>x.id==='move-p0').body,/FA A등급/);assert.match(posts.find(x=>x.id==='move-p3').body,/2라운드/);assert.equal(JSON.stringify(opt),before);
});

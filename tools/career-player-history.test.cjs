const {test}=require('node:test'), assert=require('node:assert/strict'), zlib=require('node:zlib');
const H=require('../career/core/player-history.js'), records=require('../career/core/records.js'), doc=require('../career/data/kbo-player-history.json');
H.configure({encode:s=>Buffer.from(s),decode:b=>Buffer.from(b).toString(),deflate:b=>zlib.deflateRawSync(b),inflate:(b,limit)=>zlib.inflateRawSync(b,{maxOutputLength:limit})});
const teamName=x=>x||'';
const board={games:144,bat:[{id:'k78224-b',team:'SSG',stats:{g:10,pa:35,ab:30,h:10,hr:2}},{id:'me',team:'SSG',stats:{g:1}}],pit:[]};
const packet=H.snapshot(board,1,'kbo',id=>id,x=>x);
test('historic KBO actual rows exact and pre-career cutoff, stable IDs distinguish identical names',()=>{
 assert.equal(Object.keys(doc.players).length,2276);
 assert.equal(Object.values(doc.players).reduce((n,r)=>n+r.length,0),11863);
 const rows=H.actualRows(doc,'k78224-b','B',2018);
 assert.equal(rows.at(-1).year,2017);assert.equal(rows.at(-1).stats.hr,35);assert.equal(rows.at(-1).stats.h,185);
 const a=H.actualRows(doc,'k55855-p','P',2027), b=H.actualRows(doc,'k56724-p','P',2027);
 assert.equal(a.at(-1).team,'SSG');assert.equal(a.at(-1).stats.w,1);
 assert.equal(b.at(-1).team,'한화');assert.equal(b.at(-1).stats.w,8);
 assert.equal(H.actualRows(doc,'k78224-b','B',2008).length,0);
});
test('compressed board exact, excludes own row, rejects invalid payload/oversized packet',()=>{
 assert.ok(packet);assert.equal(H.read(packet,'k78224-b','B').stats.hr,2);
 assert.equal(H.read(packet,'me','B'),null);
 let bad=structuredClone(packet);bad[2]=1;assert.equal(H.read(bad,'k78224-b','B'),null);
 bad=structuredClone(packet);bad[3]=['@@@@'];assert.deepEqual(H.clean([bad],1),[]);
 assert.equal(H.clean([packet,packet],1).length,1);
});
test('actual plus simulated seasons and current, no overlap or guessing omitted rows',()=>{
 const s=H.series({state:{debutYear:2027,seasonNo:3,rankHistory:[packet]},side:'B',id:'k78224-b',league:'kbo',actual:doc,current:{g:10,pa:35,ab:30,h:10,hr:2},currentTeam:'SSG',teamName});
 assert.equal(s.missing,1);assert.equal(s.rows.at(-1).year,2029);assert.equal(s.rows.at(-2).year,2027);
 assert.equal(s.rows.filter(r=>r.year===2026).length,1);assert.equal(s.rows.filter(r=>r.year===2028).length,0);
 const sum=H.total(s.rows,'B',records);assert.equal(sum.hr,s.rows.reduce((a,r)=>a+r.stats.hr,0));assert.equal(sum.avg,Math.round(1000*sum.h/sum.ab)/1000);assert.equal(sum.wrcPlus,undefined);
});
test('my custom player keeps own records and current separately; no fabricated archive',()=>{
 const s=H.series({state:{debutYear:2016,seasonNo:2,records:[{season:1,year:2016,team:'LG',bat:{g:110,hr:10}}]},id:'me',me:true,side:'B',league:'kbo',actual:doc,current:{g:2,hr:1},currentTeam:'LG',teamName});
 assert.equal(s.rows.length,2);assert.equal(s.rows[0].year,2016);assert.equal(H.total(s.rows,'B',records).hr,11);
});
test('long career compacts old seasons before removing boards, retains exact ratio inputs',()=>{
 const packets=[], expect=[];
 const teams=['두산','LG','KIA','KT','삼성','SSG','키움','NC','한화','롯데'];
 for(let yr=1;yr<=25;yr++){
  const board={games:720,bat:[],pit:[]};
  let rnd=yr*18271;const random=max=>{rnd=(Math.imul(rnd,1664525)+1013904223)>>>0;return rnd%max;};
  for(let t=0;t<10;t++){
   for(let i=0;i<15;i++){
    const g=20+random(125),ab=g*(2+random(3)),h=Math.floor(ab*(0.19+random(17)/100)),bb=4+random(60),hbp=random(6),sf=random(4),hr=Math.min(h,random(Math.max(1,Math.floor(h/5))));
    const id=i>9&&yr>6?'future:rookie:'+Math.floor(yr/4)+':'+t+':'+i:'k'+(50000+t*100+i)+'-b';
    board.bat.push({id,team:teams[t],stats:{g,pa:ab+bb+hbp+sf,ab,h,d2:Math.min(h-hr,random(25)),d3:0,hr,rbi:random(110),sb:random(35),bb,hbp,sf,so:random(120),wrcPlus:100+random(60),war:(random(100)-20)/10}});
   }
   for(let i=0;i<11;i++){
    const g=4+random(45),outs=g*(6+random(10)),id=i>7&&yr>6?'future:pitcher:'+Math.floor(yr/4)+':'+t+':'+i:'k'+(65000+t*100+i)+'-p';
    board.pit.push({id,team:teams[t],stats:{g,outs,er:random(110),r:random(100),h:random(150),bb:random(60),so:random(120),w:random(12),l:random(15),hld:random(15),sv:random(12),eraPlus:100+random(30),war:(random(100)-20)/10}});
   }
  }
  expect.push(board.bat[0].stats);
  packets.push(H.snapshot(board,yr,'kbo',id=>id,id=>id));
 }
 const out=H.clean(packets,25);
 assert.equal(out.length,25);
 assert.ok(out.reduce((n,p)=>n+p[3].join('').length+100,0)<=145000);
 assert.ok(out.some(p=>p[4]));
 for(let i=0;i<25;i++){
  const row=H.read(out[i],'k50000-b','B');assert.ok(row);
  ['g','pa','ab','h','d2','d3','hr','rbi','sb','bb','hbp','sf','so'].forEach(k=>assert.equal(row.stats[k],expect[i][k]));
 }
 assert.equal(H.actualRows(doc,'k78224-b','B',2027).length,16);
 const corrupt=structuredClone(out.find(p=>p[4]));corrupt[2]=1;assert.equal(H.read(corrupt,'k50000-b','B'),null);
});

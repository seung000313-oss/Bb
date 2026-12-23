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
test('은퇴 선수 순위표 묶음: 이름표와 함께 다시 열리고, 내 선수 줄·고급 지표를 채우며, 깨진 값은 거부', () => {
 const full={games:144,bat:[{id:'k1-b',team:'가팀',stats:{g:100,pa:400,ab:350,h:120,d2:10,d3:1,hr:20,rbi:70,sb:3,bb:45,hbp:3,sf:2,so:60,wrcPlus:150,war:5.1}}],pit:[{id:'k2-p',team:'나팀',stats:{g:28,outs:540,er:60,r:60,h:170,bb:40,so:150,w:12,l:8,hld:0,sv:0,eraPlus:140,war:4}}]};
 const p=H.snapshot(full,3,'kbo',id=>id,x=>x);
 const v=JSON.parse(JSON.stringify(H.archive([p],id=>({'k1-b':'김타자','k2-p':'이투수'})[id])));
 const a=H.openArchive(v);assert.deepEqual(a.seasons,[3]);
 const row={bat:{g:140,pa:600,ab:520,h:180,hr:40,wrcPlus:180,war:8,r:111}};
 let called=0;const b=H.archiveBoard(a,3,{row,own:'나팀',games:144,advanced:()=>called++});
 assert.equal(called,1);assert.equal(b.bat[0].name,'김타자');assert.equal(b.bat[0].stats.hr,20);assert.equal(b.pit[0].name,'이투수');
 const me=b.bat.find(r=>r.id==='me');assert.equal(me.team,'나팀');assert.equal(me.stats.war,8);assert.equal(me.stats.r,undefined,'다른 선수에게 없는 항목은 넣지 않음');
 assert.equal(b.teams['가팀'],144);assert.equal(H.archiveBoard(a,4,{row,own:'나팀',games:144}),null);
 assert.equal(H.archive([],()=>'x'),null);
 for(const f of [x=>{x.n[0]=5;},x=>{x.n=null;},x=>{x.n[1]=['<img>'];},x=>{x.b=[];},x=>{x.b[0][3]=['@@'];}]){const bad=structuredClone(v);f(bad);assert.equal(H.openArchive(bad),null);}
});
test('순위 기록은 권장 크기를 넘어도 시즌을 버리지 않고 압축만 한다', () => {
 const big=[];for(let y=1;y<=30;y++){const bd={games:144,bat:[],pit:[]};let r=y*7919;const n=m=>{r=(Math.imul(r,1664525)+1013904223)>>>0;return r%m;};
  for(let i=0;i<330;i++)bd.bat.push({id:'k'+(1000+i)+'-b',team:'T'+i%10,stats:{g:1+n(140),pa:n(600),ab:n(550),h:n(190),d2:n(40),d3:n(9),hr:n(45),rbi:n(120),sb:n(40),bb:n(80),hbp:n(12),sf:n(9),so:n(140)}});
  big.push(H.snapshot(bd,y,'kbo',id=>id,x=>x));}
 assert.equal(H.clean(big,30).length,30);
});
test('관심 선수 묶음: 고른 선수와 내 선수 순위만 남기고, 관심 선수가 없어도 시즌이 열리며, 깨진 줄은 버린다', () => {
 const st=o=>({g:100,pa:400,ab:350,h:120,d2:10,d3:1,hr:20,rbi:70,sb:3,bb:45,hbp:3,sf:2,so:60,...o});
 const full={games:144,bat:[{id:'k1-b',team:'가팀',stats:st({hr:20})},{id:'k3-b',team:'나팀',stats:st({hr:31})}],pit:[]};
 const p=H.snapshot(full,3,'kbo',id=>id,x=>x),row={bat:{g:140,pa:600,ab:520,h:180,hr:40,wrcPlus:180,war:8}};
 const rowsOf=()=>({B:[{id:'me',name:'나',stats:row.bat,ranks:{hr:1}},{id:'k3-b',name:'박타자',stats:{wrcPlus:131,war:4.2},ranks:{hr:2}},{id:'k1-b',name:'김타자',stats:{},ranks:{hr:3}}],P:[]});
 const save=keep=>JSON.parse(JSON.stringify(H.followArchive([p],keep,rowsOf)));
 const v=save(id=>id==='k3-b'),a=H.openArchive(v),b=H.archiveBoard(a,3,{row,own:'나팀',games:144});
 assert.deepEqual(b.bat.map(r=>r.id),['k3-b','me']);assert.equal(b.bat[0].name,'박타자');assert.equal(b.bat[0].stats.hr,31);assert.equal(b.bat[0].stats.war,4.2);assert.equal(b.bat[0].ranks.get('hr'),2);
 assert.equal(b.bat[1].ranks.get('hr'),1);assert.equal(b.follow,true);assert(!a.names.has('k1-b'));
 const none=H.openArchive(save(()=>false));assert.deepEqual(none.seasons,[3]);assert.equal(none.league(3),'kbo');
 const only=H.archiveBoard(none,3,{row,own:'나팀',games:144});assert.deepEqual(only.bat.map(r=>r.id),['me']);assert.equal(only.bat[0].stats.hr,40);
 // 순위 값과 항목 이름을 조작한 묶음
 const z=require('node:zlib'),pack=x=>{const raw=Buffer.from(JSON.stringify(x));return {v:2,f:1,b:v.b,n:[raw.length,[z.deflateRawSync(raw).toString('base64')]]};};
 const evil=H.openArchive(pack({names:[['k3-b','박타자']],seasons:[[3,'kbo',[['k3-b',[1,2],[['hr',-1],['__proto__',1],['<b>',1],['avg',2]]],['__proto__',[],[]]],[]],[0,'kbo',[],[]],[4,'xx',[],[]]]}));
 if(evil){assert.deepEqual(evil.seasons,[3]);assert.deepEqual([...evil.follow.get(3).B.get('k3-b').ranks],[['avg',2]]);assert.equal(evil.follow.get(3).B.size,1);}
 else assert.fail('올바른 줄까지 버렸다');
 assert.equal(H.openArchive(pack({names:[],seasons:[]})),null);
});

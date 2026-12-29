'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const N=require('../career/core/news.js'),R=require('../career/core/records.js'),Rng=require('../career/core/rng.js');
const clubs=Array.from({length:10},(_,i)=>({id:'team'+i,name:'테스트 '+['삼성','SSG','두산','LG','롯데','KT','한화','KIA','NC','키움'][i]}));
const teamName=id=>(clubs.find(c=>c.id===id)||{}).name||'';
const rows=Array.from({length:140},(_,i)=>({id:'k'+(1000+i)+(i%3===0?'-p':'-b'),name:'선수'+i,club:clubs[i%10].id,isP:i%3===0,role:i%3===0?'SP':null,pos:i%3===0?null:'CF',age:20+i%17,control:55+i%40,stuff:56+i%38,contact:60+i%38,power:59+i%40}));
const prospects=Array.from({length:20},(_,i)=>({...rows[i],id:'draft-'+i,name:'유망주'+i,age:19}));
const snapshot={season:2028,clubs,players:rows,prospects};
const makeBat=o=>({g:140,pa:600,ab:520,h:165,d2:30,d3:2,hr:32,rbi:101,r:90,sb:8,cs:2,bb:70,hbp:5,sf:5,sh:0,so:110,gidp:9,wrcPlus:155,war:6,...o});
function context(seed){
 const records=[{season:1,year:2026,age:20,role:'B',team:'team0',teamLabel:teamName('team0'),rank:2,titles:[],honors:[],salary:20000,bat:makeBat({hr:70}),pit:{}},{season:2,year:2027,age:21,role:'B',team:'team0',teamLabel:teamName('team0'),rank:1,champ:true,titles:['hr'],honors:['mvp:kbo'],salary:32000,bat:makeBat({hr:32}),pit:{}}];
 const state={cid:'variety-'+seed,seasonNo:3,player:{name:'검증선수',role:'B',salary:40000,contract:{years:3},history:[{team:'team0',season:1,how:'draft'},{team:'team1',season:3,how:seed%2?'fa':'draft'}]},records};
 const labels=[['move','이적'],['move','외국인 영입'],['move','아시아쿼터 영입'],['player','방출'],['player','은퇴'],['draft','신인 지명'],['player','1군 승격'],['player','리그 소식']];
 const notices=labels.flatMap(([category,label],i)=>Array.from({length:6},(_,j)=>{const p=rows[i*6+j];return{id:'n-'+i+'-'+j,category,label,title:p.name+' · '+label+' · '+teamName(p.club),body:p.isP?'투수 · 선발':'야수 · 중견수',priority:70+j,source:'가상 시즌 진행',playerId:p.id,playerName:p.name,teamIds:[p.club]};}));
 const leaguePlayers=rows.slice(0,90).map(p=>({id:p.id,ids:[p.id],name:p.name,team:teamName(p.club),teamId:p.club,side:p.isP?'P':'B',line:p.isP?'평균자책점 3.05, 11승 6패, 탈삼진 140개':'타율 .311, 24홈런, 80타점, OPS .900',short:p.isP?'ERA 3.05':'타율 .311',year:2027}));
 const leaders={year:2027,season:2,league:'국내 리그',items:[{key:'hr',side:'B',label:'홈런',text:'32개',name:rows[1].name,team:teamName(rows[1].club),ids:[rows[1].id]},{key:'so',side:'P',label:'탈삼진',text:'140개',name:rows[0].name,team:teamName(rows[0].club),ids:[rows[0].id]}]};
 return {seasonNo:3,year:2028,latest:true,cid:state.cid,state,snapshot,notices,records:R,money:m=>m/10000+'억원',live:{bat:makeBat({g:30,pa:110,hr:4}),pit:{},w:15,d:1,l:14,rank:4},leaders,leaguePlayers,watch:[],clubs,teamName,rng:Rng.createRng,follow:id=>id===rows[3].id,liveTeamRows:clubs.map((c,i)=>({team:c.id,rank:i+1,w:45-i,d:1,l:20+i}))};
}
function key(x){return [x.title,x.body||'',(x.paras||[]).join('\n')].join('\u001f');}
test('Full roster and league facts are searchable; results deterministic, no save mutation, no false real source or unresolved fill',()=>{
 const o=context(15),before=JSON.stringify(o),a=N.articles(o),p=N.community(o);assert.deepEqual(N.articles(o),a);assert.deepEqual(N.community(o),p);assert.equal(JSON.stringify(o),before);
 assert(a.length>=300);assert(p.length>=600);for(const xs of [a,p]){assert.equal(new Set(xs.map(x=>x.id)).size,xs.length);assert.equal(new Set(xs.map(key)).size,xs.length);assert(xs.every(x=>x.virtual&&x.source&&x.searchText));assert(!xs.some(x=>/\bundefined\b|\bNaN\b|\{(?:subject|topic|evidence|angle|n|s|to|t)[:}]/.test(x.searchText)));assert(N.search(xs,'선수139').length>0);assert(N.search(xs,'선수139 키움').length>0);assert.equal(N.search(xs,'없는선수xyz').length,0);}
 const thread=p.find(x=>x.templateType!=='legacy'&&x.comments.some(c=>c.replyTo));assert(thread);const reply=thread.comments.find(c=>c.replyTo);assert(thread.comments.find(c=>c.id===reply.replyTo));assert(N.search(p,reply.author).some(x=>x.id===thread.id));assert(N.search(p,reply.text.slice(0,8)).some(x=>x.id===thread.id));
 assert(p.filter(x=>x.templateType!=='legacy').every(x=>x.comments.every(c=>c.virtual&&c.id&&c.reaction)));
 assert(!p.some(x=>/지인이 구단|친구가 관계자|스카우트가 경기장에 왔다는|국밥집 사장님이 그러더라/.test(x.searchText)));assert(a.every(x=>!/고 말했다/.test(x.searchText)));
});
test('Measured cross-seed structural diversity (names, facts, emoji excluded), rare off-topic and contextual replies',()=>{
 const article=new Set(),thread=new Set(),reply=new Set(),families=new Set(),topics=new Set(),emojis=new Set();let totalA=0,totalP=0,totalC=0,off=0,contextual=0,replyCount=0,short=0;
 // Deterministic corpus: 40 independent season seeds × a 160-person roster and 90 actual stat rows.
 for(let seed=0;seed<40;seed++){
  const o=context(seed),a=N.articles(o),p=N.community(o);
  for(const x of a.filter(x=>x.templateType!=='legacy')){totalA++;topics.add(x.templateType);article.add([x.templateType,x.articleForm,x.angle,x.lens,x.structure].join('|'));}
  for(const x of p.filter(x=>x.templateType!=='legacy')){totalP++;thread.add([x.templateType,x.threadType,x.angle,x.board,x.voice].join('|'));for(const c of x.comments){totalC++;families.add(c.reaction);if(c.emoji)emojis.add(c.emoji);if(c.reaction==='weird')off++;if(c.contextKind==='angle'||c.contextKind==='fact')contextual++;if(c.replyTo)replyCount++;if(c.contextKind==='emoji'){short++;continue;}reply.add([x.templateType,c.reaction,c.phrase,c.contextKind,c.contextAngle,c.ending,x.board,c.register,c.sequence,c.replyStyle].join('|'));}}
 }
 const measured={seeds:40,articleItems:totalA,threadItems:totalP,comments:totalC,articleRecipes:article.size,threadRecipes:thread.size,commentRecipesWithoutEmoji:reply.size,topics:topics.size,reactions:families.size,emojiUsed:emojis.size,offTopicRate:off/totalC,contextualRate:contextual/totalC,replyRate:replyCount/totalC,emojiOnlyRate:short/totalC};
 console.log('MEASURED',JSON.stringify(measured));
 assert.equal(topics.size,24);assert.equal(families.size,45);assert(article.size>2500);assert(thread.size>3000);assert(reply.size>18000);assert(off/totalC>.02&&off/totalC<.045);assert(contextual/totalC>.45);assert(replyCount/totalC>.18);assert(emojis.size>=65);
});

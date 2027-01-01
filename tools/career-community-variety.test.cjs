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
 const thread=p.find(x=>x.templateType!=='legacy'&&x.comments.some(c=>c.replyTo));assert(thread);const reply=thread.comments.find(c=>c.replyTo&&!c.sticker)||thread.comments.find(c=>c.replyTo);assert(thread.comments.find(c=>c.id===reply.replyTo));assert(N.search(p,reply.author).some(x=>x.id===thread.id));assert(N.search(p,reply.text.slice(0,8)).some(x=>x.id===thread.id));
 assert(p.filter(x=>x.templateType!=='legacy').every(x=>x.comments.every(c=>c.virtual&&c.id&&c.reaction)));
 assert(!p.some(x=>/지인이 구단|친구가 관계자|스카우트가 경기장에 왔다는|국밥집 사장님이 그러더라/.test(x.searchText)));assert(a.every(x=>!/고 말했다/.test(x.searchText)));
});
test('40-seed displayed community corpus: clean natural strings, all facts and sticker-only replies',()=>{
 const article=new Set(),thread=new Set(),reply=new Set(),topics=new Set(),stickers=new Set(),boards=new Set();
 let totalA=0,totalP=0,totalC=0,icons=0,replyCount=0,short=0,topicCount=0;
 const valid=new Set(['shock','ok','laugh','sigh','cheer','cry','facepalm','hush','think','hmm','nope','clap','sleep','rage','shrug','awkward','watch','wait','question','salute','popcorn','bread','frog','duck','cat','fish','potato','rock','chair','plant','ufo','snail']);
 const invalid=/[·｜]|[\u{1F300}-\u{1FAFF}]|게임 기록으로 확인|가상 시나리오|실제 소문이 아니라|기록 창 열어놓고 라면|냉장고에 귤|양말 짝/u;
 for(let seed=0;seed<40;seed++){
  const o=context(seed),a=N.articles(o),p=N.community(o);
  for(const x of a){totalA++;topics.add(x.templateType);article.add([x.title,...x.paras].join('\n'));assert(!invalid.test([x.title,x.sub,...x.paras].join(' ')),x.title);invalid.lastIndex=0;}
  for(const x of p){totalP++;boards.add(x.board);thread.add([x.title,x.body].join('\n'));assert(!invalid.test(x.title+' '+x.body),x.title);invalid.lastIndex=0;
   const longKeys=new Set(),postLines=new Set((x.title+'\n'+x.body).split('\n').map(y=>y.trim().replace(/[.!?]+$/,'')));for(const c of x.comments){totalC++;const ck=c.text.trim().replace(/[.!?]+$/,'');if(!c.sticker&&ck.length>=12){assert(!longKeys.has(ck),'duplicate visible comment: '+ck);assert(!postLines.has(ck),'comment repeats post line: '+ck);longKeys.add(ck);}assert(!invalid.test(c.text),c.text);invalid.lastIndex=0;assert(!c.emoji);if(c.replyTo){replyCount++;assert(x.comments.some(q=>q.id===c.replyTo));}
    if(c.sticker){icons++;stickers.add(c.sticker);assert(valid.has(c.sticker));assert.equal(c.text,'');}else{assert(c.text.trim());reply.add(c.text);if(c.text.length<=10)short++;if(c.reaction==='topic')topicCount++;}
   }
  }
 }
 const measured={seeds:40,articleItems:totalA,threads:totalP,comments:totalC,uniqueVisibleArticleStrings:article.size,uniqueVisibleThreadStrings:thread.size,uniqueVisibleTextComments:reply.size,topics:topics.size,boards:boards.size,stickerIds:stickers.size,stickerOnlyRate:icons/totalC,replyRate:replyCount/totalC,shortTextRate:short/(totalC-icons),topicCommentRate:topicCount/(totalC-icons)};
 console.log('MEASURED',JSON.stringify(measured));
 assert.equal(topics.size,25);assert.equal(boards.size,5);assert.equal(stickers.size,32);assert(icons/totalC>.08&&icons/totalC<.20);assert(replyCount/totalC>.13);assert(short/(totalC-icons)>.15);assert(topicCount/(totalC-icons)>.35);assert(article.size>300);assert(thread.size>1500);assert(reply.size>180);
});

test('Visible feed has mixed reading lengths, complete opinions and non-repetitive first viewport',()=>{
 const p=N.community(context(15)),texts=p.flatMap(x=>x.comments.filter(c=>!c.sticker).map(c=>c.text));
 const shapes=new Map();
 for(const x of p.slice(0,50)){
   let s=x.title;if(x.subject&&x.subject!==x.title)s=s.split(x.subject).join('대상');
   s=s.replace(/^[^)]{1,12}\)\s*/,'').replace(/[\d.]+/g,'#');
   shapes.set(s,(shapes.get(s)||0)+1);
 }
 const firstBodies=new Map();for(const x of p.slice(0,20)){if(x.body)firstBodies.set(x.body,(firstBodies.get(x.body)||0)+1);}assert(Math.max(...firstBodies.values())<3,'first20 repeated body');
 const titleOnly=p.filter(x=>!x.body),long=texts.filter(x=>x.length>40),max=Math.max(...shapes.values());
 assert(max<=4,'first 50 masked title max '+max);assert(titleOnly.length>=5);assert(long.length>=100);
 assert(p.every(x=>!/\b(\d+)\s+\1인데/.test(x.title)), 'duplicated stat label');
 for(const x of titleOnly){assert(x.title);assert(x.subject);assert(x.searchText);}
 console.log('VISIBLE',JSON.stringify({posts:p.length,titleOnly:titleOnly.length,maskedTitleMaxFirst50:max,textComments:texts.length,over40:long.length,maxTextLength:Math.max(...texts.map(x=>x.length))}));
});

test('Adjacent first-feed entries are different facts even when titles and boards differ',()=>{
 const p=N.community(context(15)),fact=x=>(x.own?'me':x.feedSubject||x.subject)+'|'+(x.feedTopic||x.templateType);
 for(let i=1;i<50;i++){assert.notEqual(fact(p[i]),fact(p[i-1]),'adjacent duplicate fact '+p[i].title);if(p[i].factKey)assert.notEqual(p[i].factKey,p[i-1].factKey);}
});

test('Stance and context: rookie contracts, celebrations, rivalry discussion and archived views',()=>{
 const rookie=context(19);rookie.seasonNo=1;rookie.year=2008;rookie.state.seasonNo=1;rookie.state.records=[];rookie.state.player.history=[{team:'team2',season:1,how:'draft'}];rookie.state.player.salary=3000;rookie.state.player.contract={years:1};rookie.live=null;rookie.notices=[];rookie.leaders=null;rookie.leaguePlayers=[];rookie.snapshot={season:2008,clubs,players:rows,prospects};rookie.liveTeamRows=[];
 const first=N.community(rookie).filter(x=>x.templateType==='ownContract');
 assert(first.length>0);
 for(const x of first)assert(!/작년 성적|지난 시즌|연봉 오르면|인상|삭감/.test([x.title,x.body,...x.comments.map(c=>c.text)].join(' ')),x.title);
 const current=N.community(context(17)),celebrations=current.filter(x=>['honor','champion','milestone'].includes(x.templateType)),questions=current.filter(x=>x.stance==='question');
 assert(celebrations.length>0&&questions.length>0);
 let cheers=0,matches=0;
 for(const x of celebrations){assert.equal(x.stance,'celebrate');for(const c of x.comments){assert(!/볼넷|이닝 먹|제구|타선.*올리|난 반대임|기다려 봐야/.test(c.text),c.text);cheers++;if(c.sticker||['celebrate','support'].includes(c.stance))matches++;}}
 assert(matches/cheers>.80,'celebration aligned '+matches+'/'+cheers);
 let lead=0;for(const x of questions){assert(['question','analysis','support','concern','celebrate'].includes(x.stance));let c=x.comments[0];if(c&&c.reaction==='topic')lead++;}
 assert(lead/questions.length>.50,'question lead topics '+lead+'/'+questions.length);
 const archive=context(22);archive.year=2018;archive.latest=false;archive.live=null;archive.state.player.history=[{team:'team0',season:1,how:'draft'},{team:'team1',season:3,how:'trade'}];
 assert(!N.community(archive).some(x=>x.factKey==='own-live'));
 console.log('STANCE',JSON.stringify({rookiePayPosts:first.length,celebrationComments:cheers,aligned:matches,questionPosts:questions.length,topicLedQuestions:lead}));
});

test('Verified transfer retrospectives have no unrelated joke text or unverified rumor reactions',()=>{
 for(let seed=0;seed<8;seed++){const p=N.community(context(seed));
   for(const x of p){assert(!/로또|성지순례|내 연봉은 왜|내가 해도 저거보단/.test([x.title,x.body,...x.comments.map(c=>c.text)].join(' ')),x.title);
    if(x.verdict==='hit')assert(!x.comments.some(c=>/출처 있어|인증 없|오피셜 나오기 전|소설 잘 봤다|로또/.test(c.text)),x.title);}
 }
});

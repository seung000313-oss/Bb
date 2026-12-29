// Independent content QA; run with node tools/qa-community-copy.mjs after editing either generator.
import assert from 'node:assert/strict';
import {loadPack,loadEleven,FORM,FORM11} from '../signature-sports/tests/helpers.mjs';
import {newCareer} from '../signature-sports/core/career/flow.mjs';
import {autoRun} from '../signature-sports/core/career/auto.mjs';
import {buildCareerFeed} from '../signature-sports/core/career/community.mjs';
import N from '../career/core/news.js';
import R from '../career/core/records.js';
import Rng from '../career/core/rng.js';
import '../signature-sports/app/reaction-stickers.js';
const stickers=globalThis.SignatureReactionStickers.ids;
const clubs=Array.from({length:10},(_,i)=>({id:'t'+i,name:['삼성','SSG','두산','LG','롯데','KT','한화','KIA','NC','키움'][i]}));
const teamName=id=>clubs.find(x=>x.id===id)?.name||'';
const players=Array.from({length:140},(_,i)=>({id:'p'+i,name:'검증선수'+i,club:clubs[i%10].id,isP:i%3===0,role:i%3===0?'SP':null,pos:i%3===0?null:'CF',age:20+i%17,control:55+i%40,stuff:56+i%38,contact:60+i%38,power:59+i%40}));
const bat={g:140,pa:600,ab:520,h:165,d2:30,d3:2,hr:32,rbi:101,r:90,sb:8,cs:2,bb:70,hbp:5,sf:5,sh:0,so:110,gidp:9,wrcPlus:155,war:6};
const leaguePlayers=players.slice(0,90).map(p=>({id:p.id,ids:[p.id],name:p.name,team:teamName(p.club),teamId:p.club,side:p.isP?'P':'B',line:p.isP?'평균자책점 3.05, 11승 6패, 탈삼진 140개':'타율 .311, 24홈런, 80타점, OPS .900',short:p.isP?'ERA 3.05':'타율 .311',year:2027}));
function nineContext(seed){
 const records=[{season:1,year:2026,age:20,role:'B',team:'t0',teamLabel:teamName('t0'),rank:2,titles:[],honors:[],salary:20000,bat:{...bat,hr:70},pit:{}},{season:2,year:2027,age:21,role:'B',team:'t0',teamLabel:teamName('t0'),rank:1,champ:true,titles:['hr'],honors:['mvp:kbo'],salary:32000,bat,pit:{}}];
 const notices=['이적','외국인 영입','아시아쿼터 영입','방출','은퇴','신인 지명','1군 승격','리그 소식'].flatMap((label,i)=>Array.from({length:6},(_,j)=>{const p=players[i*6+j];return{id:`n-${i}-${j}`,category:i<3?'move':i===5?'draft':'player',label,title:p.name+' · '+label+' · '+teamName(p.club),body:p.isP?'투수 · 선발':'야수 · 중견수',priority:70+j,source:'가상 시즌 진행',playerId:p.id,playerName:p.name,teamIds:[p.club]};}));
 const state={cid:'qa-copy-'+seed,seasonNo:3,player:{name:'테스트선수',role:'B',salary:40000,contract:{years:3},history:[{team:'t0',season:1,how:'draft'},{team:'t1',season:3,how:'fa'}]},records};
 return {seasonNo:3,year:2028,latest:true,cid:state.cid,state,snapshot:{season:2028,clubs,players,prospects:players.slice(0,20)},notices,records:R,money:m=>m/10000+'억원',live:{bat:{...bat,g:30,pa:110,hr:4},pit:{},w:15,d:1,l:14,rank:4},leaders:{year:2027,season:2,league:'국내 리그',items:[{key:'hr',side:'B',label:'홈런',text:'32개',name:players[1].name,team:teamName(players[1].club),ids:[players[1].id]}]},leaguePlayers,watch:[],clubs,teamName,rng:Rng.createRng,follow:id=>id===players[3].id,liveTeamRows:clubs.map((c,i)=>({team:c.id,rank:i+1,w:45-i,d:1,l:20+i}))};
}
const forbidden=/[·ㆍ・∙|｜]|가상 커리어|가상 기사|관점의 후속 질문|실존 선수의 실제 시즌 기록이 아님|\bundefined\b|\bNaN\b|\p{Extended_Pictographic}/u;
const flat=a=>a.flatMap(c=>[c,...flat(c.replies||[])]);
// Descriptive measures only: do not mistake repeated natural reactions for a correctness failure.
function qualitative(label,posts){
 const community=posts.filter(p=>p.kind==='community'||/:community:/.test(p.id));
 const group=p=>label==='Nine'?p.id.split(':')[0]:'one';
 const textNorm=v=>String(v??'').normalize('NFKC').trim().replace(/ +/g,' ').replace(/[.!?…]+$/,'');
 const masking=(v,p)=>{let x=textNorm(v);
  // Named entities and numbers are masked, not sport-specific words, so changing a player name
  // or numerical stat alone does not masquerade as a differently written title/comment.
  const names=[...(p.players||[]),...(p.teamNames||[]),p.subject,p.team].filter(n=>typeof n==='string'&&n.length>=2&&!['리그','선수','구단'].includes(n)).sort((a,b)=>b.length-a.length);
  for(const n of new Set(names))x=x.split(n).join('<대상>');
  return x.replace(/\d+(?:[.,]\d+)*/g,'#').replace(/\s+/g,' ').trim();
 };
 function repetitions(map){const rows=[...map].map(([k,s])=>({skeleton:k.slice(k.indexOf('::')+2),threads:s.size})).sort((a,b)=>b.threads-a.threads);
  return{unique:rows.length,repeatedSkeletons:rows.filter(x=>x.threads>1).length,extraThreadOccurrences:rows.reduce((n,x)=>n+Math.max(0,x.threads-1),0),maxInOneSave:rows[0]?.threads||0,top:rows.slice(0,5)};
 }
 const ts=new Map(),lc=new Map(),lm=new Map(),ending=new Map(),lengths=[],replySamples=[],replyTypes=new Set(),boards=new Map();
 let textCount=0,replyCount=0,stickerReplyCount=0,bodyCount=0;
 const termPatterns={privateMetric:/인기\s*\d|팀 호흡\s*\d|팀워크\s*\d/,rawOvr:/종합(?: 능력치)?\s*(?:[:=]\s*)?\d/,rosterExport:/등록 선수는?\s*\d+명|명단\s*\d+명|기록표엔?/,questionFiller:/어떻게 (?:쓰|될지)|어떤 역할|어느 역할|이 선수 이름 기억|기회 주면|궁금(?:하|함|해)|보고싶(?:다|음)|보고 싶(?:다|음)/,templateMeta:/능력치 순으로 정리|현재 포지션하고 능력치|시즌 선수단 현황|기록을 확인해|분석 포인트|관전 포인트|이 세이브/};
 const termHits=Object.fromEntries(Object.keys(termPatterns).map(k=>[k,{posts:0,sample:null}]));
 function add(m,k,v){if(!m.has(k))m.set(k,new Set());m.get(k).add(v);}
 for(const p of community){
  const g=group(p),id=p.id,copy=[p.title,p.body,...(p.paras||[])].filter(Boolean).join('\n');
  add(ts,g+'::'+masking(p.title,p),id);
  const b=p.board||p.boardName||'unknown';boards.set(b,(boards.get(b)||0)+1);
  if(p.body||p.paras?.length)bodyCount++;
  for(const [k,re] of Object.entries(termPatterns)){if(re.test(copy)){termHits[k].posts++;termHits[k].sample??=String(copy).slice(0,180);}}
  const thread=flat(p.comments||[]),byid=new Map(thread.map(c=>[c.id,c]));
  const candidatePairs=[];
  for(const c of p.comments||[]){for(const r of flat(c.replies||[]))candidatePairs.push([c,r]);}
  for(const c of thread)if(c.replyTo&&byid.has(c.replyTo))candidatePairs.push([byid.get(c.replyTo),c]);
  for(const [parent,r] of candidatePairs){
   replyCount++;if(r.sticker)stickerReplyCount++;
   // Samples deliberately retain short reactions, long replies, and sticker replies; human judges
   // should assess sequencing. A zero lexical overlap is not proof of irrelevance.
   const key=b+'::'+(r.sticker?'sticker':String(r.text).length<12?'short':'long');
   if(!replyTypes.has(key)&&replySamples.length<18){
    replyTypes.add(key);replySamples.push({board:b,title:p.title,parent:parent.sticker?'[sticker:'+parent.sticker+']':parent.text,reply:r.sticker?'[sticker:'+r.sticker+']':r.text});
   }
  }
  for(const c of thread){if(c.sticker||!c.text)continue;
   const s=textNorm(c.text),n=[...s].length;lengths.push(n);textCount++;
   const tail=s.slice(-5);ending.set(tail,(ending.get(tail)||0)+1);
   if(n>=12){add(lc,g+'::'+s,id);add(lm,g+'::'+masking(s,p),id);}
  }
 }
 lengths.sort((a,b)=>a-b);const pct=q=>lengths[Math.floor((lengths.length-1)*q)]??0;
 const lenBins={under6:lengths.filter(n=>n<6).length,from6to15:lengths.filter(n=>n>=6&&n<=15).length,from16to40:lengths.filter(n=>n>=16&&n<=40).length,over40:lengths.filter(n=>n>40).length};
 return{source:label,communityPosts:community.length,bodyCount,boards:Object.fromEntries(boards),titleSkeletons:repetitions(ts),exactLongCommentAcrossThreads:repetitions(lc),maskedLongCommentAcrossThreads:repetitions(lm),formulaicTerms:termHits,textComments:textCount,commentLength:{p10:pct(.1),median:pct(.5),p90:pct(.9),max:lengths.at(-1)||0,bins:lenBins},commonEndings:[...ending].sort((a,b)=>b[1]-a[1]).slice(0,8),replyCount,stickerReplyCount,replySamples};
}
// Select small deterministic examples for human stance inspection, not machine semantic claims.
function stanceSample(label,posts){
 const community=posts.filter(p=>p.kind==='community'||/:community:/.test(p.id));
 const stanceCandidates={
   critique:/아쉽|불안|별로|답답|문제|이게 맞|너무 못|못하|걱정|이상하|부족|과한|비싸|낭비|안되|안 되/,
   support:/축하|잘했|잘하|잘해|좋겠다|좋네|좋음|응원|고생|기대되|대단|우승/,
   question:/[?？]|궁금|어떰|어떻게|어떤가|봤냐|있냐|일까|맞냐|보시나요/,
   neutral:/기록|명단|소식|현황|통산|라인업|시즌/
 };
 const selected=[],used=new Set();
 for(const [candidate,re] of Object.entries(stanceCandidates)){
  const eligible=community.filter(p=>!used.has(p.id)&&re.test([p.title,p.body].filter(Boolean).join(' '))&&flat(p.comments||[]).length>=2);
  // Choose different boards where possible, deterministically based on source ordering.
  const boardSet=new Set();
  for(const p of eligible){
   if(boardSet.has(p.board))continue;
   boardSet.add(p.board);used.add(p.id);
   const comments=flat(p.comments||[]).slice(0,9);
   selected.push({candidate,board:p.board,topic:p.topic||p.templateType||p.feedTopic||'',title:p.title,body:[p.body,...(p.paras||[])].filter(Boolean).join('\n').slice(0,350),comments:comments.map(c=>({text:c.sticker?'[sticker:'+c.sticker+']':c.text,replyTo:c.replyTo||null}))});
   if(boardSet.size>=3)break;
  }
 }
 return{source:label,sampling:'regex selects candidates for human review only',sample:selected};
}
function inspect(label,posts){
 const report={source:label,posts:posts.length,comments:0,stickers:0,stickerTypes:0,uniqueTitles:new Set(posts.map(x=>x.title)).size,uniqueBodies:new Set(posts.map(x=>x.body)).size,violationCounts:{},violations:[]};
 const seen=new Set(),bad=(type,value)=>{report.violationCounts[type]=(report.violationCounts[type]||0)+1;if(report.violations.length<12)report.violations.push({type,value:String(value).slice(0,140)});};
 for(const p of posts){
  if(!p.id||seen.has(p.id))bad('duplicate or missing id',p.id);seen.add(p.id);
  if(label==='Nine'&&/투수, 선발|투수, 불펜|투수, 마무리/.test(p.body||'')&&/몇 번 타순|타순 어디/.test(p.title||''))bad('pitcher transfer given batting-order question',p.title);
  for(const value of [p.title,p.body,p.sub,...(p.paras||[])].filter(x=>typeof x==='string'))if(forbidden.test(value))bad('forbidden visible post copy',value);
  const longReplies=new Set(),copyLines=[p.title,p.body,p.sub,...(p.paras||[])].filter(x=>typeof x==='string').flatMap(x=>x.split('\n')).map(x=>x.trim().replace(/[.!?]+$/,''));
  for(const c of flat(p.comments||[])){report.comments++;if(c.sticker){report.stickers++;if(c.text!=='')bad('sticker has text',c.text);if(!stickers.includes(c.sticker))bad('unknown sticker',c.sticker);if(c.emoji)bad('sticker mixed with emoji',c.emoji);}else{if(typeof c.text!=='string'||!c.text.trim())bad('empty text comment',c.id);if(forbidden.test(c.text||'')||c.emoji||c.unrelated)bad('forbidden/off-topic comment',c.text);const key=String(c.text||'').trim().replace(/[.!?]+$/,'');if(key.length>=12){if(longReplies.has(key))bad('repeated long comment',key);if(copyLines.includes(key))bad('comment repeats post line',key);longReplies.add(key);}}}
 }
 report.stickerTypes=new Set(posts.flatMap(p=>flat(p.comments||[])).filter(c=>c.sticker).map(c=>c.sticker)).size;
 report.stickerRate=Number((report.stickers/report.comments).toFixed(4));
 if(process.argv.includes('--samples')){
  const step=Math.max(1,Math.floor(posts.length/12));
  console.log(label+' sample title/body/comment (generated, no real author names):');
  posts.filter((_,i)=>i%step===0).slice(0,12).forEach(p=>console.log(p.title+'\n'+String(p.body||p.paras?.join('\n')||'').slice(0,250)+'\n'+(p.comments||[]).slice(0,3).map(c=>c.sticker?'[sticker:'+c.sticker+']':c.text).join(' / ')));
 }
 console.log(JSON.stringify(report,null,2));
 if(process.argv.includes('--qualitative'))console.log('QUALITATIVE '+JSON.stringify(qualitative(label,posts)));
 if(process.argv.includes('--stance-samples'))console.log('STANCE_SAMPLE '+JSON.stringify(stanceSample(label,posts)));
 if(process.argv.includes('--stance-targets')){
  const targets=posts.filter(p=>(p.kind==='community'||/:community:/.test(p.id))&&/삼성 결국 정상|검증선수3 LG|LG에서 누구랑 경쟁|정규시즌 MVP|파워 포워드 보강|잭 버틀런드|콜라키스|촐라키스|골키퍼.*함께 배치/.test([p.title,p.body].join(' ')));
  console.log('STANCE_TARGET '+JSON.stringify({source:label,posts:targets.slice(0,30).map(p=>({title:p.title,body:p.body,board:p.board,comments:flat(p.comments||[]).slice(0,9).map(c=>c.sticker?'[sticker:'+c.sticker+']':c.text)}))}));
 }

 assert(posts.length>50,label+' minimal feed volume');
 assert(report.stickers>=10&&report.stickerTypes>=5,label+' sticker diversity');
 assert(report.stickerRate>.015&&report.stickerRate<.3,label+' sticker rate');
 assert.equal(report.violations.length,0,label+' copy violations');
}
const all=[];
for(const seed of [5,13,29]){const o=nineContext(seed),before=JSON.stringify(o),a=N.articles(o),b=N.community(o);assert.deepEqual(a,N.articles(o));assert.deepEqual(b,N.community(o));assert.equal(JSON.stringify(o),before);for(const [kind,feed] of [['news',a],['community',b]]){assert.equal(new Set(feed.map(x=>x.id)).size,feed.length);all.push(...feed.map(x=>({...x,id:seed+':'+kind+':'+x.id})));}}
const failures=[];
for(const [label,posts] of [['Nine',all]])try{inspect(label,posts)}catch(e){failures.push(e.message);}
for(const [p,f] of [[loadPack(),FORM],[loadEleven(),FORM11]]){for(const phase of ['initial','career']){const c=phase==='initial'?newCareer(13,f,p):autoRun(newCareer(13,f,p),p,x=>x.hist.length>=4&&x.phase==='block','sane');const before=JSON.stringify(c),posts=buildCareerFeed(c,p);assert.deepEqual(posts,buildCareerFeed(c,p));assert.equal(JSON.stringify(c),before);try{inspect(p.id+' '+phase,posts)}catch(e){failures.push(e.message);}}}
assert.deepEqual(failures,[]);

import test from 'node:test';import assert from 'node:assert/strict';
import {loadPack,loadEleven,FORM,FORM11} from './helpers.mjs';
import {newCareer,act} from '../core/career/flow.mjs';import {autoAction,autoRun} from '../core/career/auto.mjs';import {makeRng} from '../core/rng.mjs';import {cleanCareer} from '../core/save.mjs';
import {buildCareerFeed,careerFacts,variantsForFact,filterCareerFeed,BOARDS,TOPIC_ANGLES,COMMENT_BY_TOPIC,ARTICLE_FORMS,THREAD_FORMS,COMMENT_ROLES,communityBoards,POST_TYPES} from '../core/career/community.mjs';
const cases=[[loadPack(),FORM],[loadEleven(),FORM11]];
test('news/community meaningful template catalog and actual saved-career variant corpus',()=>{
 assert.equal(BOARDS.length,9);assert(ARTICLE_FORMS.length>=6&&THREAD_FORMS.length>=6&&COMMENT_ROLES.length>=12);assert.equal(Object.keys(TOPIC_ANGLES).length,24);assert.equal(Object.values(TOPIC_ANGLES).flat().length,144);assert(Object.values(COMMENT_BY_TOPIC).flat().length>=110);
 for(const [p,form] of cases){let c=newCareer(13,form,p);const day0=buildCareerFeed(c,p);assert(day0.length>=900);assert(day0.filter(x=>x.kind==='news').every(x=>x.topic!=='ranking'));const newsForms=new Set(day0.filter(x=>x.kind==='news').map(x=>x.format)),threadForms=new Set(day0.filter(x=>x.kind==='community').map(x=>x.format)),comments=day0.flatMap(x=>x.comments),stickers=comments.filter(x=>x.sticker).length,rate=stickers/comments.length;assert.equal(newsForms.size,ARTICLE_FORMS.length);assert.equal(threadForms.size,THREAD_FORMS.length);assert(rate>.08&&rate<.12);assert(comments.filter(x=>x.sticker).every(x=>x.text===""));assert(comments.filter(x=>!x.sticker).every(x=>x.text.length>0));assert(new Set(day0.map(x=>x.title)).size/day0.length>.99);assert(day0.every(x=>!/[·|]/u.test(x.title+x.body)&&x.comments.every(y=>!/[·|]|\p{Extended_Pictographic}/u.test(y.text))));assert(day0.every(x=>!x.body.includes('관점의 후속 질문')&&!x.body.includes('실존 선수의 실제 시즌 기록이 아님')));console.log(p.id,'forms',newsForms.size,threadForms.size,'roles',new Set(comments.map(x=>x.role)).size,'standalone stickers',stickers,'/',comments.length,rate);console.log(p.id,'day0',day0.length,'news',day0.filter(x=>x.kind==='news').length,'community',day0.filter(x=>x.kind==='community').length);let rng=makeRng(2),seen=new Set(),factsSeen=new Map();for(let i=0;i<400&&c.phase!=='done';i++){
  if(!seen.has(c.phase)||i%15===0){seen.add(c.phase);for(const f of careerFacts(c,p))if(!factsSeen.has(f.topic))factsSeen.set(f.topic,f);}
  const next=act(c,autoAction(c,p,rng),p);if(next===c)break;c=next;if(c.hist.length>=10)break;
 }
 const variants=[...factsSeen.values()].flatMap(f=>['news','community'].flatMap(k=>variantsForFact(f,k,13)));assert(variants.length>=100);assert.equal(new Set(variants.map(x=>x.id)).size,variants.length);assert(new Set(variants.map(x=>x.body)).size>=65);assert(factsSeen.size>=16);
 for(const x of variants){assert(x.virtual);assert(x.body.length>1||x.kind==='community'&&x.body===''&&x.title.length>2);assert(!/[·|]/u.test(x.title+x.body));assert(x.comments.length>=2);assert(x.comments.every(y=>y.virtual&&y.author&&((y.text&&!y.sticker)||(!y.text&&y.sticker))));}
 console.log(p.id,'observed topics',factsSeen.size,[...factsSeen.keys()],'actual variant count',variants.length,'distinct bodies',new Set(variants.map(x=>x.body)).size,'distinct comments',new Set(variants.flatMap(x=>x.comments.map(y=>y.text))).size);
 }
});
test('deterministic published feed, all text search including nested replies, all category/board/type/team filters and old save continuity',()=>{
 for(const [p,f] of cases){const c=autoRun(newCareer(13,f,p),p,c=>c.hist.length>=8&&c.phase==='block','sane'),snapshot=JSON.stringify(c),posts=buildCareerFeed(c,p);assert(posts.length>=250);assert.equal(new Set(posts.map(x=>x.id)).size,posts.length);assert(new Set(posts.map(x=>x.title)).size/posts.length>.99);assert.deepEqual(posts,buildCareerFeed(c,p));assert.equal(JSON.stringify(c),snapshot);assert.deepEqual(buildCareerFeed(cleanCareer(JSON.parse(snapshot),p),p),posts);
  const named=posts.find(x=>x.players.includes(c.p.name));assert(filterCareerFeed(posts,{query:c.p.name}).includes(named));
  const thread=posts.find(x=>x.kind==='community'&&x.comments.some(y=>y.replies.length));const reply=thread.comments.find(y=>y.replies.length).replies[0];assert(filterCareerFeed(posts,{query:reply.author}).includes(thread));assert(filterCareerFeed(posts,{query:reply.text}).includes(thread));
  const q=posts.find(x=>x.team&&x.kind==='community');assert(filterCareerFeed(posts,{kind:q.kind,category:q.category,board:q.board,type:q.type,team:q.team,query:q.players[0]||q.team}).includes(q));
  assert(filterCareerFeed(posts,{query:'없는문자열가나다123zz'}).length===0);for(const key of communityBoards(p.id).map(x=>x[0]))assert(filterCareerFeed(posts,{board:key,kind:'community'}).every(x=>x.board===key));for(const [key] of POST_TYPES)assert(filterCareerFeed(posts,{type:key}).every(x=>x.type===key));
  assert(posts.filter(x=>x.kind==='news').every(x=>x.verified));assert(posts.some(x=>x.category==='free'&&!x.verified));console.log(p.id,'published',posts.length,'unique titles',new Set(posts.map(x=>x.title)).size,'categories',new Set(posts.map(x=>x.category)).size,'saved bytes',snapshot.length);
 }
});

test('public dialogue does not republish private KPIs or raw roster reports',()=>{
 for(const [p,form] of cases){const rows=buildCareerFeed(newCareer(13,form,p),p);
  assert(rows.filter(x=>x.kind==='news').every(x=>!/^status-\d+-(coach|chem|fame|cond)-/.test(x.id)));
  for(const x of rows.filter(x=>x.kind==='community')){
   assert(!/종합 능력치는|주요 능력치|선수단 등록 인원|등록 선수는/.test(x.body));
   if(/^status-\d+-(coach|chem|fame|cond)-/.test(x.id))assert(!/\d|\/100/.test(x.title+x.body));
  }
  assert(rows.filter(x=>x.kind==='community').some(x=>x.comments.some(y=>y.text.length>=60&&y.replies.length>0)));
 }
});

test('first page balances title templates; social topics have separate bodies and milestone posts require real progress',()=>{
 for(const [p,form] of cases){
  for(const phase of ['initial','career']){
   const c=phase==='initial'?newCareer(13,form,p):autoRun(newCareer(13,form,p),p,x=>x.hist.length>=4&&x.phase==='block','sane');
   const all=buildCareerFeed(c,p),rows=all.filter(x=>x.kind==='community'),counts=new Map();
   for(const x of rows.slice(0,50)){
    let t=x.title.replace(/\d+(?:[.,]\d+)*/g,'#').replace(/[.!?…]+$/,'');
    for(const n of [...x.players,x.team].filter(v=>v?.length>=2).sort((a,b)=>b.length-a.length))t=t.split(n).join('<대상>');
    counts.set(t,(counts.get(t)||0)+1);
   }
   assert(Math.max(...counts.values())<=3);
   for(const x of rows.filter(x=>['free','fan'].includes(x.topic))){
    assert.notEqual(x.title,x.body);assert(x.comments.every(y=>y.sticker||y.text!==x.title&&y.text!==x.body));
   }
   for(const x of all.filter(x=>x.kind==='news'&&x.topic==='milestone'))assert(Number(x.body.match(/대비\s+([\d.]+)%/)?.[1])>=25);
  }
 }
});

test('localized names preserve the original search index; supportive and critical threads align stance and board',()=>{
 for(const [p,form] of cases){
 const c=autoRun(newCareer(13,form,p),p,x=>x.hist.length>=4&&x.phase==='block','sane'),rows=buildCareerFeed(c,p);
 for(const stance of ['supportive','critical','analytical']){
  const selected=rows.filter(x=>x.kind==='community'&&x.stance===stance);assert(selected.length>0,stance);
  assert(selected.every(x=>x.board==={supportive:'fans',critical:'gallery',analytical:'forum'}[stance]));
  assert(selected.every(x=>x.comments.every(y=>y.stance===stance)));
  assert(selected.some(x=>x.comments.some(y=>y.text.length>12)));
 }
 const br=rows.find(x=>x.players?.includes('Bryce McGowens'));
 if(br){assert(!br.title.includes('Bryce McGowens'));assert(filterCareerFeed(rows,{query:'Bryce McGowens'}).includes(br));assert(filterCareerFeed(rows,{query:'브라이스 맥고웬스'}).includes(br));}
 }
});

test('roster post naming a second player keeps that same peer or partner through body and comments',()=>{
 for(const [p,form] of cases){
  const c=autoRun(newCareer(13,form,p),p,x=>x.hist.length>=4&&x.phase==='block','sane'),rows=buildCareerFeed(c,p).filter(x=>x.kind==='community'&&x.focusPair);
  assert(rows.length>10);
  for(const x of rows){
   assert(x.title.includes(x.focusPair));
   if(x.body)assert(x.body.includes(x.focusPair));
   if(x.excludedPair&&x.excludedPair!==x.focusPair){
    assert(!x.body.includes(x.excludedPair));
    assert(x.comments.every(y=>!y.text.includes(x.excludedPair)&&y.replies.every(r=>!r.text.includes(x.excludedPair))));
   }
  }
 }
});

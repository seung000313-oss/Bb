import test from 'node:test';import assert from 'node:assert/strict';
import {loadPack,loadEleven,FORM,FORM11} from './helpers.mjs';
import {newCareer,act} from '../core/career/flow.mjs';import {autoAction,autoRun} from '../core/career/auto.mjs';import {makeRng} from '../core/rng.mjs';import {cleanCareer} from '../core/save.mjs';
import {buildCareerFeed,careerFacts,variantsForFact,filterCareerFeed,BOARDS,TOPIC_ANGLES,COMMENT_BY_TOPIC,ARTICLE_FORMS,THREAD_FORMS,COMMENT_ROLES,communityBoards,POST_TYPES} from '../core/career/community.mjs';
const cases=[[loadPack(),FORM],[loadEleven(),FORM11]];
test('news/community meaningful template catalog and actual saved-career variant corpus',()=>{
 assert.equal(BOARDS.length,9);assert(ARTICLE_FORMS.length>=12&&THREAD_FORMS.length>=12&&COMMENT_ROLES.length>=12);assert.equal(Object.keys(TOPIC_ANGLES).length,24);assert.equal(Object.values(TOPIC_ANGLES).flat().length,144);assert(Object.values(COMMENT_BY_TOPIC).flat().length>=110);
 for(const [p,form] of cases){let c=newCareer(13,form,p);const day0=buildCareerFeed(c,p);assert(day0.length>=900);assert(day0.filter(x=>x.kind==='news').every(x=>x.topic!=='ranking'));const newsForms=new Set(day0.filter(x=>x.kind==='news').map(x=>x.format)),threadForms=new Set(day0.filter(x=>x.kind==='community').map(x=>x.format)),comments=day0.flatMap(x=>x.comments),unrelated=comments.filter(x=>x.unrelated).length,rate=unrelated/comments.length;assert.equal(newsForms.size,ARTICLE_FORMS.length);assert.equal(threadForms.size,THREAD_FORMS.length);assert(rate>.02&&rate<.04);assert.equal(new Set(day0.map(x=>x.title)).size,day0.length);assert(day0.every(x=>!x.body.includes('관점의 후속 질문')&&!x.body.includes('실존 선수의 실제 시즌 기록이 아님')));console.log(p.id,'forms',newsForms.size,threadForms.size,'roles',new Set(comments.map(x=>x.role)).size,'unrelated',unrelated,'/',comments.length,rate);console.log(p.id,'day0',day0.length,'news',day0.filter(x=>x.kind==='news').length,'community',day0.filter(x=>x.kind==='community').length);let rng=makeRng(2),seen=new Set(),factsSeen=new Map();for(let i=0;i<400&&c.phase!=='done';i++){
  if(!seen.has(c.phase)||i%15===0){seen.add(c.phase);for(const f of careerFacts(c,p))if(!factsSeen.has(f.topic))factsSeen.set(f.topic,f);}
  const next=act(c,autoAction(c,p,rng),p);if(next===c)break;c=next;if(c.hist.length>=10)break;
 }
 const variants=[...factsSeen.values()].flatMap(f=>['news','community'].flatMap(k=>variantsForFact(f,k,13)));assert(variants.length>=100);assert.equal(new Set(variants.map(x=>x.id)).size,variants.length);assert(new Set(variants.map(x=>x.body)).size>=100);assert(factsSeen.size>=16);
 for(const x of variants){assert(x.virtual);assert(x.body.includes(factsSeen.get(x.topic).detail));assert(x.comments.length>=2);assert(x.comments.every(y=>y.virtual&&y.text&&y.author));}
 console.log(p.id,'observed topics',factsSeen.size,[...factsSeen.keys()],'actual variant count',variants.length,'distinct bodies',new Set(variants.map(x=>x.body)).size,'distinct comments',new Set(variants.flatMap(x=>x.comments.map(y=>y.text))).size);
 }
});
test('deterministic published feed, all text search including nested replies, all category/board/type/team filters and old save continuity',()=>{
 for(const [p,f] of cases){const c=autoRun(newCareer(13,f,p),p,c=>c.hist.length>=8&&c.phase==='block','sane'),snapshot=JSON.stringify(c),posts=buildCareerFeed(c,p);assert(posts.length>=250);assert.equal(new Set(posts.map(x=>x.id)).size,posts.length);assert.equal(new Set(posts.map(x=>x.title)).size,posts.length);assert.deepEqual(posts,buildCareerFeed(c,p));assert.equal(JSON.stringify(c),snapshot);assert.deepEqual(buildCareerFeed(cleanCareer(JSON.parse(snapshot),p),p),posts);
  const named=posts.find(x=>x.players.includes(c.p.name));assert(filterCareerFeed(posts,{query:c.p.name}).includes(named));
  const thread=posts.find(x=>x.kind==='community'&&x.comments.some(y=>y.replies.length));const reply=thread.comments.find(y=>y.replies.length).replies[0];assert(filterCareerFeed(posts,{query:reply.author}).includes(thread));assert(filterCareerFeed(posts,{query:reply.text}).includes(thread));
  const q=posts.find(x=>x.team&&x.kind==='community');assert(filterCareerFeed(posts,{kind:q.kind,category:q.category,board:q.board,type:q.type,team:q.team,query:q.players[0]||q.team}).includes(q));
  assert(filterCareerFeed(posts,{query:'없는문자열가나다123zz'}).length===0);for(const key of communityBoards(p.id).map(x=>x[0]))assert(filterCareerFeed(posts,{board:key,kind:'community'}).every(x=>x.board===key));for(const [key] of POST_TYPES)assert(filterCareerFeed(posts,{type:key}).every(x=>x.type===key));
  assert(posts.filter(x=>x.kind==='news').every(x=>x.verified));assert(posts.some(x=>x.category==='free'&&!x.verified));console.log(p.id,'published',posts.length,'unique titles',new Set(posts.map(x=>x.title)).size,'categories',new Set(posts.map(x=>x.category)).size,'saved bytes',snapshot.length);
 }
});

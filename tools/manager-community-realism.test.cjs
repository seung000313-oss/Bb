'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const dir=path.resolve(__dirname,'..'),source=fs.readFileSync(path.join(dir,'manager/ui/app.js'),'utf8'),news=require('../career/core/news.js'),{createRng}=require('../career/core/rng.js');
const club={a:{id:'a',name:'테스트 두산',short:'두산',w:4,l:1,d:0,rs:20,ra:11},b:{id:'b',name:'테스트 삼성',short:'삼성',w:1,l:4,d:0,rs:11,ra:20}};
const players={
  young:{id:'young',name:'신인선수',club:'a',lv:1,age:19,pos:'CF',power:78,contact:89,potential:99,b:{g:4,pa:14,ab:12,h:4,hr:2,rbi:3,bb:2}},
  vet:{id:'vet',name:'베테랑선수',club:'b',lv:2,age:37,pos:'DH',power:78,contact:90,potential:99,b:{g:39,pa:110,ab:100,h:28,hr:7,rbi:24,bb:10}},
  pitch:{id:'pitch',name:'베테랑투수',club:'a',lv:1,age:37,isP:true,role:'SP',control:79,stuff:88,q:{g:4,outs:75,er:6,w:3,l:1,so:28}},
  prospect:{id:'prospect',name:'육성선수',club:'a',lv:2,age:19,pos:'SS',power:78,contact:89},
  reserve:{id:'reserve',name:'노장선수',club:'b',lv:2,age:37,pos:'CF',power:78,contact:89},
  zero:{id:'zero',name:'노아웃투수',club:'b',lv:1,age:22,isP:true,role:'RP',control:79,stuff:88,q:{g:1,outs:0,er:2,pc:11}},
};
function setup(baseline=false){
 const s={w:{seed:'seed',me:'a',year:2027,day:5,phase:'season',nid:0,pn:0,clubs:JSON.parse(JSON.stringify(club)),players:JSON.parse(JSON.stringify(players)),mail:[],moves:[],res:[{h:'a',a:'b',hs:9,as:4,inn:9}]},club,DATA:{league:{clubs:Object.values(club)}},CareerCore:{news},create:createRng,POSK:{CF:'중견수',DH:'지명타자',SS:'유격수'},rate:v=>v.toFixed(3).replace(/^0/,''),ip:n=>Math.floor(n/3)+(n%3?' '+n%3+'/3':''),A:{AVG:b=>b.h/Math.max(1,b.ab),OPS:b=>((b.h||0)+(b.bb||0))/Math.max(1,(b.ab||0)+(b.bb||0))+((b.h||0)+3*(b.hr||0)+(b.d2||0)+2*(b.d3||0))/Math.max(1,b.ab),ERA:q=>q.er*27/Math.max(1,q.outs),leaders:(w,k)=>k==='hr'?[{id:'vet',v:w.players.vet.b.hr}]:k==='so'?[{id:'pitch',v:w.players.pitch.q.so}]:[],dateText:()=> '4월 1일',isForeign:()=>false,table:w=>Object.values(w.clubs).map((c,i)=>({...c,rank:i+1}))}};
 vm.createContext(s);const a=source.indexOf('  // ---- 감독모드 커뮤니티'),b=source.indexOf('  function managerMail(parent)',a);vm.runInContext(source.slice(a,b),s);return s;
}
const visible=x=>[x.title,x.body,x.evidence,x.sub,...(x.paras||[]),...(x.comments||[]).map(c=>c.text)].join('\n');
test('manager public projection excludes hidden attributes and every community string is sanitized',()=>{
 const s=setup(),ctx=s.managerNewsContext();
 for(const p of [...ctx.snapshot.players,...ctx.snapshot.prospects])for(const k of ['power','contact','control','stuff','potential'])assert.equal(p[k],undefined);
 for(const talk of [true,false]){
  const feed=s.getManagerFeed(talk);assert.ok(feed.length>15);
  for(const x of feed){const t=visible(x);assert.doesNotMatch(t,/(?:게임 능력치|파워\s*\d|컨택\s*\d|제구\s*\d|구위\s*\d|종합\s*\d|\uFFFD|[·・•｜])/);}
  assert.ok(news.search(feed,'신인선수').length);assert.ok(news.search(feed,'베테랑투수').length);
 }
});
test('current recorded batting/pitching rates, sample size, and actual result appear',()=>{
 const s=setup(),f=s.managerNewsContext().playerFacts;
 assert.match(f.young.line,/14타석.*타율 \.333.*2홈런/);
 assert.match(f.vet.line,/타율 \.280.*7홈런/);
 assert.match(f.pitch.line,/25이닝.*평균자책점 2\.16.*28탈삼진/);
 assert.match(f.zero.line,/0이닝.*평균자책점 미산정/);
 for(const talk of [true,false]){const feed=s.getManagerFeed(talk);assert.equal(feed[0].templateType,'recentResult');assert.match(visible(feed[0]),/테스트 두산.*9.*4|테스트 삼성.*4.*9/);assert.match(news.search(feed,'2홈런').map(visible).join('\n'),/신인선수/);}
});
test('veteran and nineteen year old get different, evidence-aware expectations',()=>{
 const s=setup(),f=s.managerNewsContext().playerFacts;
 assert.equal(f.young.band,'young');assert.equal(f.young.form,'few');assert.equal(f.vet.band,'vet');assert.equal(f.vet.form,'mid');assert.equal(f.reserve.band,'vet');
 for(const formal of [true,false]){
  assert.match(s.managerAgeLine(f.young,formal),/경험|기회/);
  assert.doesNotMatch(s.managerAgeLine(f.young,formal),/꾸준한 활약|즉시 전력|성적 유지/);
  assert.match(s.managerAgeLine(f.vet,formal),/체력|유지/);
  assert.match(s.managerFormLine(f.young,formal),/14타석/);
 }
 for(const x of s.getManagerFeed(true).filter(x=>x.ids?.includes('reserve')))assert.doesNotMatch(visible(x),/몇 년 뒤가 기대|유망주|더 클 수 있|성장 계획/);
});
test('same-day changes and new matches invalidate cache without mutating the save or stale search index',()=>{
 const s=setup(),before=JSON.stringify(s.w),a=s.getManagerFeed(true);assert.strictEqual(s.getManagerFeed(true),a);assert.equal(JSON.stringify(s.w),before);
 s.w.players.young.b.hr=3;s.w.players.young.b.pa=18;s.w.players.young.b.ab=16;s.w.players.young.b.h=6;
 const b=s.getManagerFeed(true);assert.notStrictEqual(a,b);assert.match(news.search(b,'3홈런').map(visible).join('\n'),/신인선수/);
 s.w.day++;s.w.clubs.a.w++;s.w.res=[{h:'a',a:'b',hs:2,as:5,inn:9}];
 const c=s.getManagerFeed(true);assert.match(c[0].title,/삼성.*5-2 승리/);assert.match(c[0].date,/6경기 종료/);assert.match(news.search(c,'5-2').map(visible).join('\n'),/삼성/);
});
test('first feed page does not repeat the same body more than twice',()=>{
 const s=setup(),counts=new Map();
 for(const x of s.getManagerFeed(true).slice(0,20))if(x.body)counts.set(x.body,(counts.get(x.body)||0)+1);
 assert(Math.max(...counts.values())<3,JSON.stringify([...counts]));
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const N=require('../career/core/news.js'), R=require('../career/core/records.js');
const clubs=[{id:'a',name:'삼성'},{id:'b',name:'SSG'}];
const make=(id,name,club,extra={})=>({id,name,club,isP:false,contact:79,power:82,pos:'CF',...extra});
const prior={season:2026,clubs,players:[
  make('k5-b','이적선수','a'),make('k9-b','명단제외','b'),make('kn:동명이인:x','동명이인','a'),
  make('k21-b','은퇴선수','a'),make('k22-b','방출선수','b')
],prospects:[make('draft27-1','신인선수','b')]};
const current={season:2027,clubs,players:[make('k5-b','이적선수','b'),make('draft27-1','신인선수','b')],prospects:[make('draft27-2','육성선수','a')],timeline:{
  moves:[{year:2027,id:'k5-b',from:'a',to:'b',fixed:true},{year:2028,id:'k5-b',from:'b',to:'a'}],
  retirements:[{year:2027,id:'k21-b',reason:'retired'},{year:2027,id:'k22-b',reason:'released'}],
  promotions:[{year:2027,id:'draft27-1',team:'b'},{year:2027,id:'draft27-2',team:'a'}],
  officialDraft:[{id:'draft27-1',name:'신인선수',team:'b',round:1,pick:1},{id:'draft27-2',name:'육성선수',team:'a',round:1,pick:2}]
}};
test('historical news only reports identified roster changes: no inferred retirement or same-name match',()=>{
  const historical={season:2026,clubs,players:[make('k5-b','이적선수','b'),make('kn:동명이인:x','동명이인','b'),make('k52-b','새선수','a')]};
  const list=N.build({current:historical,previous:{...prior,season:2025},year:2026,seasonNo:2,state:{}});
  assert.equal(list.length,1);assert.equal(list[0].title,'이적선수 · 삼성 → SSG');assert.equal(list[0].source,'전년 대비 본게임 명단');
});
test('future news follows explicit same-year roster events, distinguishes retirements and retained promotions, and leaves save untouched',()=>{
  const state={seasonNo:2,player:{name:'내 선수',history:[{team:'a',season:1,how:'draft'},{team:'b',season:2,how:'fa'},{team:'a',season:3,how:'trade'}]},records:[{season:1,year:2026,champ:true,pit:{nh:1,pg:1}}]};
  const opt={current,previous:prior,year:2027,seasonNo:2,state,records:R},before=JSON.stringify(opt);
  const n=N.build(opt);
  assert.equal(JSON.stringify(opt),before);
  assert.deepEqual(N.build(opt),n);
  assert.equal(n.filter(x=>x.category==='move').length,1);
  assert(n.some(x=>x.title==='이적선수 · 삼성 → SSG'&&x.source==='2027 확정 시나리오'));
  assert(n.some(x=>x.title==='은퇴선수 은퇴'));assert(n.some(x=>x.title==='방출선수 방출'));
  assert(n.some(x=>x.title==='SSG 신인선수 1군 합류'));
  assert(!n.some(x=>x.title.includes('육성선수 1군')));
  assert.equal(n.filter(x=>x.category==='draft').length,2);
  assert(n.some(x=>x.title==='내 선수 · 삼성 → SSG'&&x.category==='own'));
  assert(n.some(x=>x.title.includes('2026시즌 수상·기록')&&x.body.includes('퍼펙트게임')));
  assert(!n.some(x=>x.title==='내 선수 · SSG → 삼성'));
});
test('later years do not repeat 2027 draft or previous moves, old saves only show confirmed own records',()=>{
  const later={...current,season:2028,players:[make('k5-b','이적선수','a')],prospects:[make('gen-1','생성신인','a',{source:'fictionalDraft',enteredYear:2028,draftRound:1})]};
  const n=N.build({current:later,previous:current,year:2028,seasonNo:2,state:{}});
  assert.equal(n.filter(x=>x.category==='move').length,1);
  assert(n.some(x=>x.title==='이적선수 · SSG → 삼성'));
  assert.deepEqual(n.filter(x=>x.category==='draft').map(x=>x.title),['삼성 생성신인']);
  const legacy=N.build({seasonNo:1,state:{seasonNo:1,player:{name:'레거시',history:[{team:'b',season:1,how:'draft'}]}},teams:clubs});
  assert.equal(legacy.length,1);assert.equal(legacy[0].title,'레거시 · SSG');
});

test('foreign signings and releases use explicit timeline records; transfers are not shown twice',()=>{
  const s={...current,timeline:{...current.timeline,
    foreignTransactions:[
      {id:'fx1',name:'새 외인',year:2027,kind:'signed',category:'ordinary',to:'a'},
      {id:'fx2',name:'이전 아시아',year:2027,kind:'released',category:'asia',from:'b'},
      {id:'k5-b',name:'이적선수',year:2027,kind:'transferred',category:'ordinary',from:'a',to:'b'},
      {id:'fx3',name:'미래 외인',year:2028,kind:'signed',category:'ordinary',to:'a'}
    ]
  }};
  const n=N.build({year:2027,seasonNo:2,current:s,previous:prior,state:{}});
  assert(n.some(x=>x.title==='새 외인 · 삼성'&&x.label==='외국인 영입'));
  assert(n.some(x=>x.title==='이전 아시아 · SSG'&&x.label==='아시아쿼터 계약 종료'));
  assert.equal(n.filter(x=>x.title.includes('이적선수')).length,1);
  assert(!n.some(x=>x.title.includes('미래 외인')));
});

test('following news deduplicates identities, matches both sides of transfers, and intersects selected subjects and categories',()=>{
 const notices=N.build({current,previous:prior,year:2027,seasonNo:2,state:{player:{name:'내 선수',history:[{season:2,team:'b',how:'draft'}]}}});
 const p=N.clean({ownTeam:false,ownPlayer:false,teams:['a'],players:[['draft27-1','신인선수']],categories:['move','draft']});
 const follows=N.select(notices,p,'b',2,'following','all');
 assert(follows.some(n=>n.id==='move-k5-b'));
 assert(follows.some(n=>n.id==='draft-draft27-1'));
 assert(follows.some(n=>n.id==='draft-draft27-2'));
 assert(!follows.some(n=>n.category==='player'||n.category==='own'));
 assert.equal(N.select(notices,p,'b',2,'all','all').length,notices.length);
 p.read.push(N.readKey(2,follows[0]));
 assert.equal(N.select(notices,p,'b',2,'unread','all').length,follows.length-1);
 assert.equal(N.select(notices,p,'b',3,'unread','all').length,follows.length);
 assert.deepEqual(N.select(notices,N.clean({ownTeam:false,ownPlayer:false,teams:[],players:[]}),null,2,'following','all'),[]);
});
test('preferences are bounded, safe to restore, stable across roster changes and default to own team/player',()=>{
 const p=N.clean({mode:'bad',teams:['__proto__','a','a'],players:[['draft27-1','신인'],['draft27-1','중복'],['constructor','bad']],categories:['bad','move'],read:Array.from({length:150},(_,i)=>'1:move-'+i)});
 assert.equal(p.mode,'following');assert.deepEqual(p.teams,['a']);assert.deepEqual(p.players,[['draft27-1','신인']]);assert.deepEqual(p.categories,['move']);assert.equal(p.read.length,120);
 const defaults=N.clean(null);assert(defaults.ownTeam&&defaults.ownPlayer);
 const choices=N.choices(current,N.build({current,previous:prior,year:2027,seasonNo:2,state:{}}));
 assert(choices.some(q=>q.id==='k21-b'&&q.name==='은퇴선수'));
 assert.equal(choices.filter(q=>q.id==='draft27-1').length,1);
});

const Rng=require('../career/core/rng.js');
function storyOpt(over={}){
  const bat=(o)=>({g:140,pa:600,ab:520,h:165,d2:30,d3:2,hr:32,rbi:101,r:90,sb:8,cs:2,bb:70,hbp:5,sf:5,sh:0,so:110,gidp:9,wrcPlus:155,war:6,...o});
  const rec=(season,o={})=>({season,age:20+season,role:'B',team:'a',teamLabel:'삼성 라이온즈',rank:2,year:2025+season,titles:[],honors:[],salary:20000,bat:bat(o),pit:{}});
  const state={cid:'c1',seasonNo:3,player:{name:'홍길동',role:'B',salary:40000,history:[{team:'a',season:1,how:'draft'},{team:'b',season:3,how:'fa'}]},records:[rec(1,{hr:70}),{...rec(2),champ:true,titles:['hr'],honors:['mvp:kbo']}]};
  const names={a:'삼성 라이온즈',b:'SSG 랜더스',c:'두산 베어스'};
  const notices=N.build({current:{...current,season:2028,timeline:{moves:[{year:2028,id:'k5-b',from:'b',to:'a'}]}},previous:current,year:2028,seasonNo:3,state,teams:Object.entries(names).map(([id,name])=>({id,name})),records:R});
  return {seasonNo:3,year:2028,latest:true,cid:'c1',state,notices,records:R,money:m=>m/10000+'억원',live:null,leaders:null,watch:[],clubs:Object.entries(names).map(([id,name])=>({id,name})),teamName:id=>names[id]||'',rng:Rng.createRng,follow:()=>false,...over};
}
const textOf=x=>[x.title,x.sub,x.body,...(x.paras||[]),...(x.comments||[]).map(c=>c.text)].join('\n');
test('주요 소식: 내 커리어와 이적 기록으로 기사를 만들고, 같은 세이브면 같은 기사가 나오며 세이브를 바꾸지 않는다',()=>{
  const o=storyOpt(),before=JSON.stringify(o.state),a=N.articles(o);
  assert.deepEqual(N.articles(storyOpt()),a);assert.equal(JSON.stringify(o.state),before);
  const own=a.find(x=>x.id==='own-wrap-2');
  assert.match(own.title,/최우수선수/);assert.match(textOf(own),/홈런왕 타이틀을 가져갔다/);assert.match(textOf(own),/32홈런, 101타점/);
  assert(a.some(x=>x.id==='own-mark-2-0'&&/통산 100홈런/.test(x.title)),'70+32홈런이면 100홈런 돌파');
  assert(a.some(x=>x.id==='own-champ-2'));assert(a.some(x=>x.id==='own-move-news'&&x.title==='홍길동, FA로 SSG 랜더스 간다'));
  const move=a.find(x=>x.section==='이적');assert.match(textOf(move),/이적선수/);
  assert(!/말했다/.test(textOf(move)),'다른 선수에게는 말을 지어 붙이지 않는다');
  assert(!a.some(x=>/undefined|NaN|[{}]/.test(textOf(x))));
});
test('커뮤니티: 오피셜·찌라시·평가가 나오고, 소문은 다음 시즌이 되어야 결과가 표시되며 글 내용은 그대로다',()=>{
  const o=storyOpt(),p=N.community(o);
  for(const type of ['official','rumor','review'])assert(p.some(x=>x.type===type),type);
  assert(p.filter(x=>x.type==='review').every(x=>x.own),'순위표가 없으면 평가는 모두 내 선수');
  assert(p.every(x=>x.comments.length&&N.BOARDS[x.board]&&!/undefined|NaN|[{}]/.test(textOf(x))));
  const now=p.find(x=>x.id==='rumor-team');assert.equal(now.verdict,'open');
  assert(p.filter(x=>x.type==='rumor'&&!x.own).every(x=>x.verdict==='hit'),'다른 선수 소문은 실제 이적만');
  const late=storyOpt({latest:false});late.state.seasonNo=4;late.state.records.push({...late.state.records[0],season:3,team:'b',year:2028});
  const then=N.community(late).find(x=>x.id==='rumor-team');
  assert.equal(then.verdict,'miss');assert.equal(then.title,now.title);
  assert.deepEqual(then.comments.slice(0,now.comments.length),now.comments);
});
test('조사: 받침, 숫자, 괄호, 으로/로를 구분한다',()=>{
  assert.deepEqual(['홍길동','김도','.353','.365','신인왕(아메리칸리그)'].map(w=>N.josa(w,'을/를')),['을','를','을','를','을']);
  assert.deepEqual(['서울','부산','경기도','11승'].map(w=>N.josa(w,'으로/로')),['로','으로','로','으로']);
});

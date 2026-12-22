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

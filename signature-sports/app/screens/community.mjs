import '../reaction-stickers.js';
import { buildCareerFeed,filterCareerFeed,BOARDS,communityBoards,POST_TYPES } from '../../core/career/community.mjs';
import { h,button,mount } from '../ui.mjs';
const PAGE=20;
const stateByCareer=new WeakMap();
const boardsMap=a=>Object.fromEntries(a);
function stateOf(c,p){
 const stamp=JSON.stringify([c.stage,c.team,c.season,c.phase,c.last,c.card?.res,c.hist,c.p.age,c.p.pos]);
 if(!stateByCareer.has(c))stateByCareer.set(c,{stamp,posts:buildCareerFeed(c,p),view:'news',query:'',category:'all',board:'all',type:'all',team:'all',sort:'new',layout:'feed',page:0,scroll:0});
 const st=stateByCareer.get(c);if(st.stamp!==stamp){st.stamp=stamp;st.posts=buildCareerFeed(c,p);st.page=0;}return st;
}
const date=p=>`${p.season}시즌${p.gp?`  ${p.gp}경기`:'  개막'}`;
const count=p=>p.comments.reduce((n,x)=>n+1+(x.replies||[]).length,0);
const short=(s='',n=110)=>s.replace(/\n+/g,' ').length>n?s.replace(/\n+/g,' ').slice(0,n)+'…':s.replace(/\n+/g,' ');
const pretty=(n)=>n.toLocaleString('ko-KR');
const blank=(id,label,items,val,onChange)=>{
 const el=h('select',{'id':id,'aria-label':label,on:{change:e=>onChange(e.target.value)}},items.map(([key,title])=>h('option',{value:key},title)));el.value=val;
 return h('label',{class:'comm-select',for:id},h('span',null,label),el);
};
const meta=(p)=>h('div',{class:'comm-meta'},h('span',null,date(p)),h('span',null,p.team||'전체'),h('span',null,`조회 ${pretty(p.views)}`),h('span',null,`추천 ${p.likes}`),h('span',{class:'comm-comment-n'},`댓글 ${count(p)}`));
const stickers=globalThis.SignatureReactionStickers;
const reaction=(x,preview=false)=>stickers.has(x?.sticker)?h('img',{class:`comm-sticker${preview?' preview':''}`,src:stickers.src(x.sticker),alt:stickers.describe(x.sticker),width:preview?48:96,height:preview?48:96,'data-sticker':x.sticker}):x?.text?h(preview?'span':'p',null,preview?short(x.text,70):x.text):null;
const titleOf=(p)=>p.kind==='news'?'주요 소식':'커뮤니티';
export function community(app,{back=app.career,tabs=null,initial=null}={}){
 const c=app.c,{pack}=app;if(!c)return back();const st=stateOf(c,pack),sport=pack.id==='five'?'농구':'축구',boardNames=boardsMap(communityBoards(pack.id)),categoryNames=boardsMap(BOARDS),types=boardsMap(POST_TYPES);
 if(initial)st.view=initial;
 const select=(p)=>{st.scroll=document.getElementById('screen').scrollTop;detail(p);};
 const footer=()=>tabs?tabs(app,'community'):h('footer',{class:'foot'},button('comm-exit','돌아가기',back,{main:true}));
 const detail=(p)=>{
  const cb=()=>{render();requestAnimationFrame(()=>{document.getElementById('screen').scrollTop=st.scroll;document.querySelector(`[data-post-id="${CSS.escape(p.id)}"]`)?.focus({preventScroll:true});});};
  const thread=(x,reply=false)=>h('li',{class:`comm-comment${reply?' reply':''}`},h('div',{class:'comm-comment-top'},h('strong',null,x.author),h('span',null,reply?'답글':`추천 ${x.likes??x.up??0}`)),reaction(x),(x.replies||[]).length>0&&h('ol',{class:'comm-replies'},x.replies.map(r=>thread(r,true))));
  mount('community-detail',h('header',{class:'comm-detail-top'},button('comm-back','‹ 목록',cb,{class:'text'}),h('span',null,titleOf(p)),h('small',{class:'comm-virtual'},'가상')),
   h('article',{class:'comm-detail'},h('div',{class:'comm-eyebrow'},p.kind==='news'?categoryNames[p.category]:boardNames[p.board],h('span',null,types[p.type])),h('h1',null,p.title),h('p',{class:'comm-author'},h('span',null,p.author),h('span',null,date(p))),p.team&&h('p',{class:'comm-team'},p.team),meta(p),h('div',{class:'comm-body'},p.body.split('\n').filter(Boolean).map(x=>h('p',null,x))),
    h('p',{class:'comm-source'},p.kind==='news'?'게임 속 가상 기사':'게임 속 가상 게시글')),
   h('section',{class:'comm-thread'},h('h2',null,`댓글 ${count(p)}`),h('ol',null,p.comments.map(x=>thread(x)))),footer());
 };
 const render=({reset=false}={})=>{
  if(reset){st.page=0;st.scroll=0;}
  const kind=st.view==='market'?'all':st.view==='talk'?'community':'news',category=st.view==='market'?'market':st.category;
  const all=filterCareerFeed(st.posts,{kind,category,board:st.view==='talk'?st.board:'all',type:st.view==='talk'?st.type:'all',team:st.team,query:st.query,sort:st.sort});
  const pages=Math.max(1,Math.ceil(all.length/PAGE));st.page=Math.min(st.page,pages-1);const list=all.slice(st.page*PAGE,(st.page+1)*PAGE);
  const set=(key,v)=>{st[key]=v;render({reset:true});};
  const queryInput=h('input',{id:'comm-search',type:'search',placeholder:'선수, 팀, 제목, 댓글 검색',autocomplete:'off','aria-label':'뉴스와 게시글 검색'});queryInput.value=st.query;
  let timer;queryInput.addEventListener('input',e=>{clearTimeout(timer);const value=e.target.value;timer=setTimeout(()=>{st.query=value;const cursor=e.target.selectionStart;render({reset:true});const input=document.getElementById('comm-search');input?.focus({preventScroll:true});try{input?.setSelectionRange(cursor,cursor);}catch{}},160);});
  queryInput.addEventListener('keydown',e=>{if(e.key==='Enter'){clearTimeout(timer);st.query=queryInput.value;render({reset:true});document.getElementById('comm-search')?.focus({preventScroll:true});}});
  queryInput.addEventListener('search',()=>{clearTimeout(timer);st.query=queryInput.value;render({reset:true});});
  const teams=[...new Set(st.posts.map(x=>x.team).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'));
  const pager=()=>h('div',{class:'comm-pages'},button('comm-prev','‹ 이전',()=>{st.page--;render();document.getElementById('screen').scrollTop=0;},{off:st.page===0,class:'text'}),h('span',null,`${st.page+1} / ${pages}`),button('comm-next','다음 ›',()=>{st.page++;render();document.getElementById('screen').scrollTop=0;},{off:st.page>=pages-1,class:'text'}));
  const post=(p)=>h('li',null,h('button',{type:'button',class:`comm-post ${p.kind}`, 'data-post-id':p.id,'aria-label':p.title,on:{click:()=>select(p)}},h('div',{class:'comm-post-top'},h('span',{class:'comm-eyebrow'},p.kind==='news'?categoryNames[p.category]:boardNames[p.board]||categoryNames[p.category]),h('span',null,p.format),h('span',{class:'comm-stamp'},date(p))),h('strong',{class:'comm-title'},p.title),st.layout==='feed'&&p.body&&h('p',{class:'comm-preview'},short(p.body)),h('div',{class:'comm-by'},h('span',null,p.author),h('span',null,p.team||'전체')),meta(p),st.layout==='feed'&&p.kind==='community'&&p.comments[0]&&h('div',{class:'comm-preview-comment'},h('b',null,p.comments[0].author),reaction(p.comments[0],true))));
  mount('community',h('header',{class:'comm-mast'},h('div',{class:'comm-mast-top'},h('span',null,`${app.w.name}  ${c.p.name}`),h('span',{class:'comm-virtual'},'게임 속 가상 소식')),h('h1',null,st.view==='talk'?`${sport} 커뮤니티`:st.view==='market'?'이적 센터':'뉴스룸'),h('p',null,`${c.season.no}시즌  게임 내 기록`)),
   h('nav',{class:'comm-nav','aria-label':'뉴스 메뉴'},[['market','이적 센터'],['news','주요 소식'],['talk','커뮤니티']].map(([id,nm])=>button(`comm-${id}`,nm,()=>{st.view=id;st.category=st.board=st.type='all';st.query='';st.page=0;render({reset:true});},{on:st.view===id,class:'text'}))),
   h('div',{class:'comm-controls'},h('div',{class:'comm-search-wrap'},queryInput,button('comm-clear','초기화',()=>{st.query='';st.category=st.board=st.type=st.team='all';st.sort='new';render({reset:true});},{class:'text'})),h('div',{class:'comm-filters'},st.view!=='market'&&blank('comm-category','주제',[['all','전체'],...BOARDS],st.category,v=>set('category',v)),st.view==='talk'&&blank('comm-board','게시판',[['all','전체'],...communityBoards(pack.id)],st.board,v=>set('board',v)),st.view==='talk'&&blank('comm-type','글 유형',[['all','전체'],...POST_TYPES],st.type,v=>set('type',v)),blank('comm-team','팀',[['all','전체'],...teams.map(t=>[t,t])],st.team,v=>set('team',v)),blank('comm-sort','정렬',[['new','최신'],['popular','인기'],['comments','댓글순']],st.sort,v=>set('sort',v)))),
   h('div',{class:'comm-toolbar'},h('span',{id:'comm-count','aria-live':'polite'},`${pretty(all.length)}개${all.length?`  (${st.page*PAGE+1}–${Math.min(all.length,(st.page+1)*PAGE)})`:''}`),h('div',{class:'comm-layout'},[['feed','피드'],['list','목록']].map(([id,nm])=>button(`comm-layout-${id}`,nm,()=>set('layout',id),{on:st.layout===id,class:'text'})))),
   h('ol',{class:`comm-list ${st.layout}`, 'aria-label':'게시글 목록'},list.map(post)),!list.length&&h('p',{class:'comm-empty'},'조건에 맞는 가상 소식이 없습니다.'),pager(),footer());
  if(reset)document.getElementById('screen').scrollTop=0;
 };
 render();
}

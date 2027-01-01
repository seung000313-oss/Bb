// Source-backed historical registration reference. No fabricated season skill ratings.
import { button, h, mount } from '../ui.mjs';
import { foot } from './common.mjs';
let request=0;
export async function openRosterArchive(back,sport='eleven'){
 if(sport==='five')return openNbaArchive(back);
 const token=++request;
 const title=h('header',{class:'plain'},h('h1',null,'역대 선수 등록명단'),h('p',null,'프리미어리그의 시즌별 공식 등록 선수입니다.'));
 mount('archive',title,h('p',null,'자료를 불러오는 중입니다.'),foot(button('archive-back','뒤로',back,{main:true})));
 try{
  const r=await fetch(new URL('../../data/eleven/historical-seasons.json',import.meta.url));if(!r.ok)throw Error('archive');const data=await r.json();
  if(token!==request||document.body.dataset.phase!=='archive')return;
  let season=data.seasons.length-1,team=0,filter='';
  const draw=()=>{
   const S=data.seasons[season],T=S.teams[team],source=S.source;
   const select=(id,items,selected,on)=>h('select',{id,class:'manager-select','aria-label':id,on:{change:e=>on(+e.target.value)}},items.map((x,i)=>h('option',{value:i,selected:i===selected},x)));
   const rows=T.players.filter(p=>`${p[0]} ${p[2]?.[3]||''}`.toLowerCase().includes(filter.toLowerCase()));
   mount('archive',h('header',{class:'plain'},h('h1',null,'역대 선수 등록명단'),h('p',null,'겨울 이적시장 이후 공식 등록 · 당시 스탯과 구분')),
    h('section',null,h('label',null,'시즌',select('시즌',data.seasons.map(x=>x.season),season,i=>{season=i;team=0;filter='';draw();})),h('label',null,'구단',select('구단',S.teams.map(x=>x.name),team,i=>{team=i;filter='';draw();})),
     h('p',{class:'say'},`${T.players.length}명 등록 · U21 별도 명단 제외`),h('a',{href:source,rel:'noopener noreferrer',target:'_blank'},'공식 등록 원문 보기'),(S.duplicateRegistrationNames||[]).filter(x=>x.clubs.includes(T.id)).map(x=>h('p',{class:'say'},x.registeredName+' · 공식 원문에 '+x.clubs.join('/')+' 중복 기재'))),
    h('section',null,h('input',{type:'search',class:'manager-search',placeholder:'등록 이름 또는 현재 한글 이름 검색',value:filter,'aria-label':'선수 검색',on:{change:e=>{filter=e.target.value;draw();}}}),
    h('div',{class:'scroll'},h('table',{class:'boxscore'},h('thead',null,h('tr',null,h('th',null,'등록명'),h('th',null,'홈그로운'),h('th',null,'현행 모델 연결'))),h('tbody',null,rows.map(p=>h('tr',null,h('td',null,p[0]),h('td',null,p[1]?'HG':'—'),h('td',null,p[2]?.[3]||'—'))))))),foot(button('archive-back','뒤로',back,{main:true})));
  };
  draw();
 }catch{if(token===request&&document.body.dataset.phase==='archive')mount('archive',h('h1',null,'등록명단'),h('p',null,'자료를 불러오지 못했습니다.'),foot(button('archive-back','뒤로',back,{main:true})));}
}

async function openNbaArchive(back){
 const token=++request;
 const footer=()=>foot(button('archive-back','뒤로',back,{main:true}));
 mount('archive',h('header',{class:'plain'},h('h1',null,'역대 NBA 기록')),h('p',null,'자료를 불러오는 중입니다.'),footer());
 try{
  const res=await fetch(new URL('../../data/five/historical-seasons.json',import.meta.url));if(!res.ok)throw Error('archive');const data=await res.json();
  if(token!==request||document.body.dataset.phase!=='archive')return;
  let year=data.seasons.length-1,team=0,filter='';
  const draw=()=>{
   const S=data.seasons[year],T=S.teams[team],sel=(id,items,index,fn)=>h('select',{id,class:'manager-select','aria-label':id,on:{change:e=>fn(+e.target.value)}},items.map((x,i)=>h('option',{value:i,selected:i===index},x)));
   const rows=T.rows.filter(r=>r[1].toLowerCase().includes(filter.toLowerCase()));
   const pct=x=>x==null?'—':(x*100).toFixed(1)+'%';
   const source=(url,label)=>h('a',{href:url,rel:'noopener noreferrer',target:'_blank'},label);
   mount('archive',h('header',{class:'plain'},h('h1',null,'역대 NBA 기록'),h('p',null,'NBA Stats 등록 스냅숏 · 2023/24~2025/26 시즌 경기 기록')),
    h('section',null,h('label',null,'시즌',sel('시즌',data.seasons.map(s=>s.season),year,i=>{year=i;team=0;filter='';draw();})),h('label',null,'구단',sel('구단',S.teams.map(t=>t.name),team,i=>{team=i;filter='';draw();})),
     h('p',{class:'say'},'등록 '+T.rows.length+'명 · 확인 '+S.teams.length+'/30 구단'), S.missingTeams.length>0&&h('p',{class:'say'},'원본 미수록: '+S.missingTeams.join(', ')),
     h('div',{class:'rows'},source(S.sourceRoster,'시즌 명단 원본'),S.sourceStats&&source(S.sourceStats,'시즌 기록 원본'))),
    h('section',null,h('input',{type:'search',class:'manager-search',placeholder:'선수 이름 검색',value:filter,'aria-label':'선수 검색',on:{change:e=>{filter=e.target.value;draw();}}}),
    h('div',{class:'scroll'},h('table',{class:'boxscore'},h('thead',null,h('tr',null,...['선수','포지션','등번호','나이','신장','기록 소속','G','MIN','PTS','REB','AST','FG%','3P%'].map(n=>h('th',null,n)))),
      h('tbody',null,rows.map(r=>{const q=r[6];return h('tr',null,...[r[1],r[2],r[3]??'—',r[4]??'—',r[5],q?.[0]??'—',q?.[1]??'—',q?.[2]??'—',q?.[3]??'—',q?.[4]??'—',q?.[5]??'—',pct(q?.[6]),pct(q?.[7])].map(n=>h('td',null,String(n))));}))))),
    footer());
  };
  draw();
 }catch{if(token===request&&document.body.dataset.phase==='archive')mount('archive',h('h1',null,'NBA 선수 기록'),h('p',null,'자료를 불러오지 못했습니다.'),footer());}
}

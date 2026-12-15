// A separate footballer career. The legacy individual-player development screen stays available.
globalThis.SF11Journey=options=>{
 'use strict';
 const {el,home,legacy,openMatch}=options;
 const L=SF11Life,C=SF11Competition,R=SF11Season,data=L.load();
 const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const actions={schedule:'일정',growth:'훈련',gear:'내 자산',record:'기록실'};
 const roles=['GK 골키퍼','LB 왼쪽 수비','CB 중앙 수비 1','CB 중앙 수비 2','RB 오른쪽 수비','DM 수비형 미드필더','CM 중앙 미드필더 1','CM 중앙 미드필더 2','LW 왼쪽 윙','ST 스트라이커','RW 오른쪽 윙'];
 const opt=(v,t,s=false)=>'<option value="'+esc(v)+'"'+(s?' selected':'')+'>'+esc(t)+'</option>';
 const btn=(key,text,id='',cls='',disabled=false)=>'<button data-pick="'+esc(key)+'" data-val="'+esc(id)+'" class="'+cls+'" type="button"'+(disabled?' disabled':'')+'>'+text+'</button>';
 const names=id=>esc(L.club(id)?.name||'미지정'), tag=(n,v)=>'<span>'+n+'<b>'+v+'</b></span>';
 const active=()=>data.profiles.find(p=>p.id===data.preferred)||data.profiles[0];
 const plan={control:'점유',balanced:'균형',counter:'역습',pressure:'전방 압박'};
 let saved=!data.blocked,current='schedule',making=false,notice='';
 function persist(){saved=L.save(data);return saved}
 function top(){
  return '<div class="j-top">'+btn('home','‹ 처음')+'<h2>선수 키우기</h2>'+btn('list','내 선수')+'</div>'+
   (!saved?'<p class="j-warning" role="alert">브라우저 저장이 불가능하거나 기존 기록을 읽을 수 없습니다. 원본은 덮어쓰지 않습니다. 현재 플레이는 탭 안에서만 이어집니다.</p>':'');
 }
 function list(){
  current='list';making=false;
  el.innerHTML=top()+'<div class="j-page"><h3>선수 선택</h3><p>선수 한 명을 조작해 17세 평가전부터 프로 무대까지. 이 브라우저에 다섯 명까지 보관할 수 있습니다.</p><div class="j-grid">'+
   data.profiles.map(p=>btn('open',esc(p.name)+' · '+esc(p.role)+'<small>'+names(p.team)+' / '+(17+p.year)+'세 · '+(p.retired?'은퇴':p.ledger.length+'경기')+'</small>',p.id,'j-pick')).join('')+
    btn('new','＋ 새 선수 만들기','','j-cream',data.profiles.length>=5)+btn('legacy','기존 실명 선수 육성<small>기존 저장을 이어서 플레이</small>')+'</div></div>';
 }
 function make(){
  making=true;current='new';notice='';
  const q=(title,key,options)=>'<label>'+title+'<select name="'+key+'">'+options+'</select></label>';
  el.innerHTML=top()+'<form id="enroll" class="j-page"><h3>첫 유니폼</h3><p>실제 선수 명단을 바꾸지 않고, 선택한 자리에서 유스 평가전 세 경기를 뜁니다.</p><div class="j-create">'+
   '<label>선수 이름<input name="name" required maxlength="12" placeholder="한글 · 영문 12자까지" autocomplete="off"></label>'+
   q('입단할 팀','team',R.teams.map(t=>opt(t.id,t.name)).join(''))+
   q('주 포지션','slot',roles.map((name,j)=>opt(j,name,j===9)).join(''))+q('플레이 유형','type','')+
   '<label>희망 등번호<input name="number" type="number" min="1" max="99" value="10"></label>'+
   '<label>키 (cm)<input name="height" type="number" min="155" max="207" value="178"></label>'+
   q('체형','build',opt('normal','보통')+opt('slim','마른 체형')+opt('strong','탄탄한 체형'))+
   q('머리 모양','style',Object.entries(L.styles).map(([k,v])=>opt(k,v)).join(''))+
   q('머리 색','hair',opt('#262323','검정')+opt('#7d4433','갈색')+opt('#d7ae74','금발')+opt('#5c4641','회갈색'))+
   q('피부 색','skin',opt('#edbb91','톤 1')+opt('#d59568','톤 2',true)+opt('#9f6141','톤 3')+opt('#714332','톤 4'))+
   q('수염','beard',opt('none','없음')+opt('short','짧은 수염'))+
   '<div class="j-preview"><svg viewBox="0 0 96 72" role="img" aria-label="유니폼 미리보기"><path id="jKit" d="M30 6L14 10 3 30 18 38 23 31 21 67H75L73 31 78 38 93 30 82 10 66 6 58 6Q48 19 38 6Z" stroke="#f4ecd8" stroke-width="2.5"/><text id="jNo" fill="white" x="48" y="49" text-anchor="middle" style="font:32px XI;paint-order:stroke;stroke:#152332;stroke-width:3px"></text></svg><b id="jStarter"></b></div></div>'+
   '<p>등번호가 겹치면 빈 번호를 배정합니다. 외형은 능력치에 영향을 주지 않습니다.</p><p id="createWarning" role="alert"></p><button class="j-cream j-start" type="submit">평가전 명단 등록</button>'+
    (!data.profiles.length?btn('legacy','기존 실명 선수 육성으로 이동','','j-alone'):'')+'</form>';
  const form=el.querySelector('#enroll'),f=form.elements;
  function preview(){
   const t=L.club(f.team.value);el.querySelector('#jKit').setAttribute('fill',t.color);el.querySelector('#jNo').textContent=f.number.value;
   el.querySelector('#jStarter').textContent=t.abbr+' · '+R.slots[+f.slot.value];
   const ids=+f.slot.value===0?['keeper','sweep']:['pace','maker','stopper','finish'];
   if(!ids.includes(f.type.value))f.type.innerHTML=ids.map(k=>opt(k,L.types[k].name,(f.slot.value==='9'&&k==='finish')||(+f.slot.value>=1&&+f.slot.value<=5&&k==='stopper'))).join('');
  }
  preview();form.addEventListener('input',preview);form.addEventListener('change',preview);
  form.onsubmit=e=>{e.preventDefault();if(!making)return;
   const p=L.create(data,Object.fromEntries(new FormData(form)));
   if(!p){el.querySelector('#createWarning').textContent='이름과 선수 슬롯을 확인하세요.';return}
   persist();open()
  };
 }
 function steps(p){
   const offer=p.stage==='window',type=p.event;
   if(type==='debut')return '<h3>프로 데뷔 · 고유 기술 선택</h3><p>한 가지를 고르면 은퇴 때까지 적용됩니다. 일반 특성 두 자리는 그대로 남습니다.</p><div class="j-grid">'+L.skillChoices(p).map(k=>btn('event','★  '+L.skills[k].name+'<small>'+L.skills[k].detail+'</small>',k,'j-pick')).join('')+'</div>';
   if(type==='media')return '<h3>하루 비는 오후</h3><p>다음 경기를 앞두고 한 가지 일정에만 참여할 수 있습니다.</p><div class="j-grid">'+btn('event','팬들과 만남<small>인기 +7 · 여론 +4 · 체력 −8</small>','fans','j-pick')+btn('event','감독과 영상 분석<small>감독 신뢰 +6 · 구단 신뢰 +4 · 체력 −2</small>','video','j-pick')+'</div>';
   if(offer)return '<h3>'+(p.year?'재계약과 이적':'프로 첫 계약')+'</h3><p>계약금은 즉시 받습니다. 훈련점수와 구단별 육성 조건도 확인해 보세요.</p><div class="j-grid">'+p.offers.map(o=>btn('sign',names(o.id)+' · '+o.amount+' C<small>'+(o.renew?'현재 팀':'이적')+' / '+plan[o.plan]+'<br>'+(o.growth?('훈련 '+o.growth+' SP · '+L.statName[o.focus]+' +1'):'계약금 우선')+'</small>',o.id,'j-pick')).join('')+'</div>'+btn('retire','이번 시즌 끝으로 은퇴','','j-alone');
   if(p.retired)return '<h3>은퇴 · 기록 보관</h3><p>'+p.ledger.length+'경기 · '+p.history.filter(r=>r.year&&r.rank===1).length+'회 우승 · '+p.m.data.goals+'골 · '+p.m.data.assists+'도움 · '+p.m.data.saves+'선방</p>'+btn('list','다른 선수 키우기');
   const f=L.fixture(p),m=C.mission(p.role);
   return '<div class="j-round"><div><div class="j-code">'+(f.home===p.team?'HOME':'AWAY')+' / '+f.round+'R</div><h3>vs. '+names(f.foe)+'</h3><p>오늘 목표 · '+m.label+' '+m.target+'회 (+8 XP)</p></div>'+'<div class="j-match-options">'+btn('play','전체 경기 →','','j-cream')+btn('moments','핵심 장면 3개 →','','j-moments')+'</div></div>'+
    '<p class="j-moment-note">핵심 장면은 세 번 직접 뛰고 그 장면 속 결과만 기록합니다. 둘 중 한 방식으로 끝내면 같은 일정은 한 경기로 기록됩니다.</p>'+
    '<p>'+(p.trained==='rest'?'휴식 완료':p.trained?L.choices[p.trained]+' 완료':'훈련 또는 휴식 가능')+' · 내 선수만 조작합니다. 방향을 놓으면 자리를 잡고, 동료가 공을 가졌을 때 패스·스루를 누르면 내게 보냅니다.</p>'+
    '<div class="j-list">'+p.cup.rounds.map((r,i)=>{
      const h=r.find(a=>a.includes(p.team)),opp=h[0]===p.team?h[1]:h[0],g=p.cup.results.find(g=>g.h===h[0]&&g.a===h[1]);
      return '<div class="'+(i===p.cup.round?'j-me':'')+'"><span>'+(i+1)+'R  '+(h[0]===p.team?'홈':'원정')+'</span><span>'+names(opp)+'</span><b>'+(g?(h[0]===p.team?g.hg+' : '+g.ag:g.ag+' : '+g.hg):i===p.cup.round?'다음':'–')+'</b></div>'
    }).join('')+'</div>'
 }
 function growth(p){
  const a=L.player(p,false),b=L.player(p),ready=L.allowed(p);
  return '<h3>훈련 · '+p.m.sp+' SP 남음</h3><p>경기 전 한 차례 훈련하거나 쉴 수 있습니다. 훈련은 컨디션을 11 쓰고 해당 능력치의 영구 경험과 이번 경기 +1을 얻습니다. 70 미만이면 기량이 내려갑니다.</p>'+
   '<div class="j-train">'+R.stats.map(k=>'<div><strong>'+L.statName[k]+' '+a[k]+(b[k]!==a[k]?' → '+b[k]:'')+'</strong>'+
    btn('train',p.trained===k?'훈련 완료':L.choices[k],k,'',!!p.trained||!ready||a[k]>=97||p.energy<31)+btn('sp','+2',k,'',!ready||!p.m.sp||a[k]>=97||(p.m.upgrades[k]||0)>=4)+'</div>').join('')+'</div>'+
    '<p>표시: 기본 → 이번 경기. +2는 1 SP를 씁니다. 능력치별 4회, 최대 97.</p>'+btn('train',p.trained==='rest'?'휴식 완료':'회복 훈련 · 컨디션 +34','rest','j-alone',!!p.trained||!ready)+
    '<h3>기술과 특성</h3><div class="j-grid">'+(p.signature?'<div class="j-skill">★ '+esc(L.skills[p.signature]?.name)+'<small>'+esc(L.skills[p.signature]?.detail)+'</small></div>':'')+
    Object.entries(C.TRAITS).filter(([k,tr])=>tr.who.includes(p.role)&&k!==p.signature).map(([k,x])=>{
     const active=p.m.selected.includes(k),unlocked=p.m.traits.includes(k),show=unlocked?active?'장착 중':'장착 가능':Object.entries(x.unlock).map(([v,n])=>({goals:'골',assists:'도움',shotsOn:'유효슛',recoveries:'회수',passes:'패스',links:'연결',tackles:'태클'}[v]||v)+' '+p.m.data[v]+'/'+n).join(' · ');
     return btn('trait',x.name+'<small>'+x.detail+'<br>'+show+'</small>',k,active?'j-cream':'',!ready||!unlocked||!active&&p.m.selected.length>=2)
    }).join('')+'</div>'
 }
 function gear(p){
   const kit=L.gear.find(o=>o.id===p.gear),ad=L.ads.find(o=>o.id===p.ad),ready=L.allowed(p);
   return '<h3>잔액 '+p.funds+' C</h3><p>계약금 '+p.salary+' C · 경기 수당과 광고 보상은 게임 안에서만 쓰입니다.</p>'+
    '<h3>시즌 장비</h3><p>네 가지 중 시즌당 한 개만 살 수 있습니다. 다음 시즌엔 장비 목록이 바뀌고 효과가 끝납니다.</p><div class="j-grid">'+
    L.items(p).map(o=>btn('kit',o.name+' · '+(kit===o?'장착 중':o.cost+' C')+'<small>'+L.styleText(o.add)+'</small>',o.id,kit===o?'j-cream':'',!!kit||!ready||o.cost>p.funds)).join('')+
    '</div><h3>광고 계약</h3><p>'+(p.year?'인기와 여론에 따라 달라집니다. 한 시즌 한 계약만 가능합니다.':'프로 계약을 맺은 뒤 열립니다.')+'</p>'+
    (!p.year?'':'<div class="j-grid">'+L.offers(p).map(o=>btn('ad',o.name+'<small>+'+o.pay+' C · 인기 +'+o.extra+(ad===o?' · 계약 완료':'')+'</small>',o.id,ad===o?'j-cream':'',!!ad||!ready)).join('')+'</div>')
 }
 function ledger(p){
   const t=p.m.data,s=p.season;
   return '<h3>통산 '+t.appearances+'경기</h3><p>'+t.goals+'골 · '+t.assists+'도움 · 패스 '+t.passes+' · 태클 '+t.tackles+' · 선방 '+t.saves+'</p>'+
   '<h3>'+L.tier(p)+' 순위</h3><p>'+s.wins+'승 '+s.draws+'무 '+(p.cup.round-s.wins-s.draws)+'패 · 평점 '+(p.cup.round?(s.score/p.cup.round).toFixed(1):'–')+'</p>'+
   '<div class="j-list">'+C.standings(p.cup).map((r,i)=>'<div class="'+(r.id===p.team?'j-me':'')+'"><span>'+(i+1)+'위</span><span>'+names(r.id)+' · 득실 '+r.gd+'</span><b>'+r.pts+'점</b></div>').join('')+'</div>'+
   (p.history.length?'<h3>시즌 기록</h3><div class="j-list">'+p.history.map(h=>'<div><span>'+(h.year+17)+'세</span><span>'+names(h.team)+' · '+h.rank+'위</span><b>'+h.goals+'골 '+h.assists+'도움</b></div>').join('')+'</div>':'')+
   (p.ledger.length?'<details><summary>경기 기록 '+p.ledger.length+'개</summary><div class="j-list">'+p.ledger.map(g=>'<div><span>'+(g.year+17)+'세</span><span>'+names(g.foe)+' '+g.a+':'+g.b+'</span><b>평점 '+g.grade+'</b></div>').join('')+'</div></details>':'')
 }
 function draw(){
   const p=active();if(!p)return make();
   const a=L.player(p),t=L.club(p.team),last=p.last;
   const body=({schedule:steps,growth,gear,record:ledger})[current]||steps;
   const content='<div class="j-player"><div class="j-uniform"><svg viewBox="0 0 96 72"><path d="M30 6L14 10 3 30 18 38 23 31 21 67H75L73 31 78 38 93 30 82 10 66 6 58 6Q48 19 38 6Z" fill="'+t.color+'" stroke="#ecdebf" stroke-width="2"/><text fill="white" x="48" y="49" text-anchor="middle" style="font:32px XI;paint-order:stroke;stroke:#152332;stroke-width:3px">'+esc(p.actualNumber)+'</text></svg></div><div><div class="j-code">'+esc(p.role)+' · '+esc(L.types[p.type]?.name)+' / '+(17+p.year)+'세</div><h3>'+esc(p.name)+'</h3><p>'+esc(t.name)+' · '+L.tier(p)+' '+p.cup.round+'/'+p.cup.rounds.length+'</p></div><b class="j-ovr"><small>OVR</small>'+a.ovr+'</b></div>'+
    '<div class="j-health"><i style="width:'+Number(p.energy)+'%"></i></div><div class="j-badges">'+tag('컨디션',p.energy)+tag('감독',p.coach)+tag('구단',p.trust)+tag('인기',p.vol)+tag('여론',p.public)+'</div>'+
    '<div class="j-tabs">'+Object.entries(actions).map(([k,title])=>btn('tab',title,k,current===k?'j-cream':'')).join('')+'</div>'+
    (last&&current==='schedule'?'<div class="j-last">지난 경기 · '+names(last.foe)+' '+last.a+':'+last.b+(last.how==='moments'?' · 핵심 장면':'')+' · 평점 '+last.grade+' · +'+last.xp+' XP · +'+last.premium+' C</div>':'')+
    (notice?'<div class="j-last" role="status">'+esc(notice)+'</div>':'')+
    (current!=='schedule'&&!L.allowed(p)&&!p.retired?btn('tab','일정에서 다음 선택 완료 →','schedule','j-alone'):'')+
    '<main class="j-page">'+body(p)+'</main><footer>Lv '+p.m.level+' · '+p.m.xp+' XP · '+p.funds+' C &nbsp; / &nbsp; '+(saved?'이 브라우저에 자동 저장':'저장 불가')+'</footer>';
   el.innerHTML=top()+content
 }
 function open(){
  making=false;current='schedule';notice='';scrollTo(0,0);if(active())draw();else make();
 }
 el.addEventListener('click',e=>{
   const b=e.target.closest('[data-pick]');if(!b||b.disabled||el.hidden)return;
   const {pick:k,val:v}=b.dataset,p=active();notice='';
   if(k==='home')return home();
   if(k==='legacy')return legacy();
   if(k==='list'){list();scrollTo(0,0);return}
   if(k==='new'){make();scrollTo(0,0);return}
   if(k==='open'){if(!data.profiles.find(q=>q.id===v))return;data.preferred=v;persist();return open()}
   if(!p)return;
   if(k==='tab'){if(Object.hasOwn(actions,v))current=v;draw();return}
   if(k==='play'||k==='moments'){if(L.allowed(p))openMatch(p,k==='moments');return}
   if(k==='retire'&&!confirm('현재 선수의 현역 생활을 마칠까요? 기록은 남지만 취소할 수 없습니다.'))return;
   const op={event:L.eventChoice,sign:L.chooseContract,train:L.train,kit:L.spend,ad:L.endorse,trait:L.equip,sp:L.develop,retire:L.retire}[k];
   if(!op||!op(p,v))return;
   if(k==='train')notice=v==='rest'?'회복을 마쳤습니다.':L.choices[v]+' 훈련을 마쳤습니다.';
   if(k==='kit')notice='이번 시즌 장비를 장착했습니다.';
   if(k==='ad')notice='광고 계약금을 받았습니다.';
   if(k==='sign'||k==='event'||k==='retire')globalThis.scrollTo(0,0);
   persist();draw()
 });
 return {open,persist,active}
};

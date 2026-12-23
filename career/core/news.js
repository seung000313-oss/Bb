/* Read-only career news derived from this save's roster snapshots and career records. */
(function (root, factory) {
  'use strict';
  var api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else {root.CareerCore=root.CareerCore||{};root.CareerCore.news=api;}
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function name(p){return p && typeof p.name==='string'?p.name.replace(/^'?\d{2,4}\s+/,'').trim():'';}
  function rows(snapshot){return snapshot?(snapshot.players||[]).concat(snapshot.prospects||[]):[];}
  function names(clubs){
    var map=new Map();(clubs||[]).forEach(function(c){if(c&&c.id)map.set(c.id,c.name||c.short||c.id);});
    return function(id){return map.get(id)||'';};
  }
  function quality(p){
    if(!p)return 0;
    var stat=p.isP?((+p.control||0)*.5+(+p.stuff||0)*.5):((+p.contact||0)*.55+(+p.power||0)*.45);
    return Math.max(0,Math.min(99,Math.round(stat)));
  }
  function build(opt){
    var current=opt.current,prev=opt.previous,year=opt.year,state=opt.state||{},p=state.player||{},no=opt.seasonNo,records=opt.records||{}, out=[], seen=new Set();
    var oldMap=new Map(rows(prev).map(function(q){return [q.id,q];}));
    var newMap=new Map(rows(current).map(function(q){return [q.id,q];}));
    var club=names((opt.teams||[]).concat(current?current.clubs||[]:[])),oldClub=names((opt.teams||[]).concat(prev?prev.clubs||[]:[]));
    function add(id,category,label,title,body,priority,source,subject){
      if(seen.has(id)||!title)return;seen.add(id);
      out.push({id:id,category:category,label:label,title:title,body:body,priority:priority,source:source,playerId:subject&&subject.id||null,playerName:subject&&subject.name||null,teamIds:subject&&subject.teams||[]});
    }
    function subject(id,n){return {id:id,name:n,teams:Array.from(new Set(Array.prototype.slice.call(arguments,2).filter(Boolean)))};}
    function desc(q){return q?(q.isP?'투수':'야수')+(q.isP&&q.role==='SP'?' · 선발':q.isP&&q.role==='RP'?' · 구원':q.pos?' · '+({C:'포수','1B':'1루수','2B':'2루수','3B':'3루수',SS:'유격수',LF:'좌익수',CF:'중견수',RF:'우익수',DH:'지명타자'}[q.pos]||''):''):'';}
    if(current&&Number.isInteger(year)&&current.season===year){
      if(year<=2026&&prev&&prev.season===year-1){
        // Only a shared official identity is enough for an inter-season roster comparison.
        // Absence in a finite DB is never interpreted as retirement, or first appearance as rookie.
        (current.players||[]).forEach(function(q){
          var old=oldMap.get(q.id);
          if(!old||!/^k\d+-[pb]$/.test(q.id)||old.club===q.club)return;
          var from=oldClub(old.club),to=club(q.club),n=name(q);if(!from||!to||!n)return;
          add('hist-'+q.id,'move','소속 변경',n+' · '+from+' → '+to,desc(q),80+quality(q),'전년 대비 본게임 명단',subject(q.id,n,old.club,q.club));
        });
        (current.clubs||[]).forEach(function(c){
          if(!(prev.clubs||[]).some(function(old){return old.id===c.id;}))
            add('club-'+c.id,'player','리그 소식',c.name+' 리그 명단 합류',year+'시즌 본게임 구단 구성',155,'본게임 구단 명단',subject(null,null,c.id));
        });
      } else if(year>=2027&&current.timeline){
        var t=current.timeline,src='가상 시즌 진행';
        // Foreign player transactions are explicit; do not turn ordinary roster absences into news.
        (t.foreignTransactions||[]).filter(function(m){return m.year===year;}).forEach(function(m){
          var q=newMap.get(m.id)||oldMap.get(m.id),n=name(q)||m.name,to=club(m.to),from=oldClub(m.from),cat=m.category==='asia'?'아시아쿼터':'외국인';
          if(typeof n!=='string'||!n)return;
          if(m.kind==='signed'&&to){
            add('move-'+m.id,'move',cat+' 영입',n+' · '+to,desc(q),155+quality(q),src,subject(m.id,n,m.from,m.to));
          }else if(m.kind==='transferred'&&from&&to&&m.from!==m.to){
            add('move-'+m.id,'move',cat+' 이적',n+' · '+from+' → '+to,desc(q),155+quality(q),src,subject(m.id,n,m.from,m.to));
          }else if(m.kind==='released'&&from){
            add('leave-'+m.id,'player',cat+' 계약 종료',n+' · '+from,desc(q),110+quality(q),src,subject(m.id,n,m.from));
          }
        });
        (t.moves||[]).filter(function(m){return m.year===year;}).forEach(function(m){
          var q=newMap.get(m.id)||oldMap.get(m.id),n=name(q),to=club(m.to),from=oldClub(m.from);
          if(!n||!to||m.from===m.to)return;
          add('move-'+m.id,'move',m.from?'이적':'입단',n+' · '+(from?from+' → ':'')+to,desc(q),m.fixed?260+quality(q):80+quality(q),m.fixed?'2027 확정 시나리오':src,subject(m.id,n,m.from,m.to));
        });
        (t.retirements||[]).filter(function(m){return m.year===year;}).forEach(function(m){
          var q=oldMap.get(m.id)||newMap.get(m.id),n=name(q);if(!n)return;
          var label=m.reason==='retired'?'은퇴':m.reason==='developmentRelease'?'육성 방출':'방출';
          add('leave-'+m.id,'player',label,n+' '+label,(oldClub(q.club)||club(q.club))+' · '+desc(q),m.reason==='retired'?50+quality(q):10+quality(q),src,subject(m.id,n,q.club));
        });
        (t.promotions||[]).filter(function(m){return m.year===year;}).forEach(function(m){
          var q=newMap.get(m.id)||oldMap.get(m.id),n=name(q);if(!n||!club(m.team))return;
          // A promotion log can coexist with a later club change; only retained first-team players are newsworthy.
          if(!(current.players||[]).some(function(x){return x.id===m.id&&x.club===m.team;}))return;
          add('promote-'+m.id,'player','1군 승격',club(m.team)+' '+n+' 1군 합류',desc(q)+(q.draftRound?' · '+q.draftRound+'라운드 지명':''),60+quality(q),src,subject(m.id,n,m.team));
        });
        if(year===2027)(t.officialDraft||[]).forEach(function(m){
          var q=newMap.get(m.id),n=name(q)||m.name,to=club(m.team);if(!n||!to)return;
          add('draft-'+m.id,'draft',m.returningPro?'복귀 지명':'신인 지명',to+' '+n, m.round+'라운드 · 전체 '+m.pick+'순위'+(m.returningPro?' · 경력 선수':' · 신인 지명 명단'),m.returningPro?180:110-3*m.round,'2027 지명 데이터',subject(m.id,n,m.team));
        });
        if(year>=2028)rows(current).filter(function(q){return q.source==='fictionalDraft'&&q.enteredYear===year;}).forEach(function(q){
          add('draft-'+q.id,'draft','신인 지명',club(q.club)+' '+name(q),(q.draftRound?q.draftRound+'라운드 · ':'')+desc(q),65+(9-(q.draftRound||7))*3,src,subject(q.id,name(q),q.club));
        });
      }
    }
    var labels={draft:'프로 입단',fa:'FA 이적',trade:'트레이드',return:'국내 복귀',abroad:'해외 진출'};
    var history=(p.history||[]).filter(function(h){return h&&h.season<=no;});
    history.forEach(function(h,i){
      if(h.season!==no||!labels[h.how])return;
      var to=club(h.team)||(h.league==='us'?'MLB':h.league==='jp'?'NPB':'');
      if(!to)return;
      var before=i>0?club(history[i-1].team):'';
      add('own-move-'+i,'own',labels[h.how],(p.name||'내 선수')+' · '+(before&&before!==to?before+' → ':'')+to,labels[h.how],310,'내 커리어',subject('me',p.name,i>0?history[i-1].team:null,h.team));
    });
    (state.records||[]).forEach(function(r){
      // The preceding season's confirmed honors become off-season headlines.
      var complete=state.seasonNo===no&&state.timelineComplete&&r.season===no;
      if(r.season!==no-1&&!complete)return;
      var notes=typeof records.rowNote==='function'?[records.rowNote(r,'reg'),records.rowNote(r,'post')].filter(Boolean):[];
      if(r.champ)notes.unshift('팀 우승');
      if(!notes.length)return;
      add('own-award-'+r.season,'own','시즌 결산',(p.name||'내 선수')+' · '+(r.year?r.year+'시즌':r.season+'번째 시즌')+' 수상·기록',notes.join(' / '),320,'내 커리어',subject('me',p.name,r.team));
    });
    return out.sort(function(a,b){return b.priority-a.priority||a.id.localeCompare(b.id);});
  }
  var CATEGORIES=['move','player','draft','own'];
  function validId(v){return typeof v==='string'&&v.length>0&&v.length<=96&&!/[\x00-\x1f]/.test(v)&&!['__proto__','constructor','prototype'].includes(v);}
  function clean(v){
    v=v&&typeof v==='object'?v:{};
    var seen=new Set(),players=[];
    (Array.isArray(v.players)?v.players:[]).slice(0,40).forEach(function(p){
      if(!Array.isArray(p)||!validId(p[0])||seen.has(p[0])||typeof p[1]!=='string')return;
      seen.add(p[0]);players.push([p[0],p[1].slice(0,60)]);
    });
    var teams=Array.from(new Set((Array.isArray(v.teams)?v.teams:[]).filter(validId))).slice(0,40);
    var cats=Array.isArray(v.categories)?CATEGORIES.filter(function(c){return v.categories.includes(c);}):CATEGORIES.slice();
    return {mode:['all','following','unread'].includes(v.mode)?v.mode:'following',ownTeam:v.ownTeam!==false,ownPlayer:v.ownPlayer!==false,
      teams:teams,players:players,categories:cats,read:Array.from(new Set((Array.isArray(v.read)?v.read:[]).filter(validId))).slice(-120)};
  }
  function interest(n,p,ownTeam){
    return p.categories.includes(n.category)&&(p.ownPlayer&&n.category==='own'||p.players.some(function(x){return x[0]===n.playerId;})||
      (n.teamIds||[]).some(function(id){return p.teams.includes(id)||p.ownTeam&&id===ownTeam;}));
  }
  function readKey(no,n){return no+':'+n.id;}
  function select(notices,p,ownTeam,no,mode,category){
    return notices.filter(function(n){return (!category||category==='all'||n.category===category)&&
      (mode==='all'||interest(n,p,ownTeam))&&(mode!=='unread'||!p.read.includes(readKey(no,n)));});
  }
  function choices(snapshot,notices){
    var map=new Map();
    rows(snapshot).forEach(function(p){if(validId(p.id)&&name(p))map.set(p.id,{id:p.id,name:name(p),club:p.club});});
    (notices||[]).forEach(function(n){if(validId(n.playerId)&&n.playerId!=='me'&&n.playerName&&!map.has(n.playerId))map.set(n.playerId,{id:n.playerId,name:n.playerName,club:n.teamIds[n.teamIds.length-1]});});
    return Array.from(map.values()).sort(function(a,b){return a.name.localeCompare(b.name,'ko')||a.id.localeCompare(b.id);});
  }
  // ---- 주요 소식(기사)·커뮤니티(게시글) ----
  // 둘 다 이 세이브의 기록과 이적 내역으로만 만든다. 같은 세이브·시즌이면 항상 같은 글이 나오고 세이브에는 저장하지 않는다.
  // 실제 선수에게 말을 지어 붙이지 않는다: 인터뷰는 내 선수만, 다른 선수의 소문은 게임에서 실제로 일어난 이적만 다룬다.
  function josa(word,pair){
    var p=pair.split('/'),w=String(word).replace(/\([^()]*\)$/,'').replace(/[)\]'"\s]+$/,''),c=w.charCodeAt(w.length-1),jong=0;
    if(c>=0xac00&&c<=0xd7a3)jong=(c-0xac00)%28;
    else if(/[0-9]$/.test(w))jong={0:21,1:8,3:16,6:1,7:8,8:8}[w.slice(-1)]||0;
    else if(/[lmnr]$/i.test(w))jong=/[lr]$/i.test(w)?8:16;
    if(p[0]==='으로')return jong&&jong!==8?p[0]:p[1];
    return jong?p[0]:p[1];
  }
  // {n} 값, {n:이/가} 값+조사. 값 안의 중괄호는 다시 풀지 않는다.
  function fill(text,v){
    return text.replace(/\{([a-zA-Z0-9]+)(?::([^}]+))?\}/g,function(all,k,pair){
      if(!Object.prototype.hasOwnProperty.call(v,k))return all;
      var s=String(v[k]);return pair?s+josa(s,pair):s;
    });
  }
  function n0(v){return typeof v==='number'&&Number.isFinite(v)?v:0;}
  function rate3(v){return Number.isFinite(v)?v.toFixed(3).replace(/^0/,''):'-';}
  function sideOf(role,row){
    if(role!=='TW')return role==='P'?'P':'B';
    return n0(row.pit&&row.pit.eraPlus)>n0(row.bat&&row.bat.wrcPlus)?'P':'B';
  }
  // 성적 요약. row는 시즌 기록 한 줄 또는 { bat, pit } 진행 중 합계
  function season(role,row,R){
    var side=sideOf(role,row),raw=row[side==='P'?'pit':'bat']||{},s=Object.assign({},raw,side==='P'?R.pitcherRates(raw):R.batterRates(raw)),plus=side==='P'?raw.eraPlus:raw.wrcPlus;
    var enough=side==='P'?n0(raw.outs)>=120:n0(raw.pa)>=150,tier='few';
    if(!Number.isFinite(plus))plus=side==='P'?(s.era?430/s.era:100):(n0(s.ops)-.74)*140+100;   // 시즌 중에는 간이 계산으로 흐름만 본다
    if(enough)tier=plus>=150?'great':plus>=115?'good':plus>=88||(side==='P'?s.era<3.5:s.avg>=.3)?'mid':'bad';
    var line=side==='P'?'평균자책점 '+(s.era==null?'-':s.era.toFixed(2))+', '+n0(raw.w)+'승 '+n0(raw.l)+'패'+(raw.sv>=5?' '+raw.sv+'세이브':raw.hld>=5?' '+raw.hld+'홀드':'')+', 탈삼진 '+n0(raw.so)+'개':
      '타율 '+rate3(s.avg)+', '+n0(raw.hr)+'홈런, '+n0(raw.rbi)+'타점, OPS '+rate3(s.ops);
    var short=side==='P'?'ERA '+(s.era==null?'-':s.era.toFixed(2))+' '+n0(raw.w)+'승'+(raw.sv>=5?' '+raw.sv+'세':raw.hld>=5?' '+raw.hld+'홀':''):rate3(s.avg)+' '+n0(raw.hr)+'홈런';
    var keys=side==='P'?['g','w','l','sv','hld','ip','so','era','whip']:['g','h','hr','rbi','sb','avg','obp','slg','ops'];
    return {side:side,tier:tier,games:n0(raw.g),line:line,short:short,plus:Math.round(plus),
      table:keys.filter(function(k){return s[k]!=null;}).map(function(k){return [R.label(k,side),R.format(k,s[k])];})};
  }
  var MARKS=[['bat','hr','홈런',[100,200,300,400,500,600]],['bat','h','안타',[500,1000,1500,2000,2500,3000]],['bat','sb','도루',[100,200,300,400]],
    ['pit','w','승',[50,100,150,200]],['pit','so','탈삼진',[500,1000,1500,2000]],['pit','sv','세이브',[100,200,300,400]],['pit','hld','홀드',[100,200,300]]];
  function sum(rows,a,k){return rows.reduce(function(n,r){return n+n0(r[a]&&r[a][k]);},0);}
  // 기사와 게시글이 함께 쓰는 사실 묶음
  function facts(o){
    var st=o.state,p=st.player,no=o.seasonNo,rows=st.records||[],at=function(n){return rows.find(function(r){return r.season===n;})||null;};
    var done=at(no),wrap=done||(o.latest?at(no-1):null),before=rows.filter(function(r){return wrap&&r.season<wrap.season;}),hist=(p.history||[]).filter(function(h){return h&&h.season<=no;});
    var how=hist.filter(function(h){return h.season===no;}).slice(-1)[0],prior=hist.filter(function(h){return h.season<no;}).slice(-1)[0],here=hist.slice(-1)[0];
    var f={name:p.name||'내 선수',role:p.role,no:no,year:o.year,done:!!done,wrap:wrap,last:at(no-1),how:how&&how.how,from:prior?o.teamName(prior.team):'',team:here?o.teamName(here.team):'',teamId:here&&here.team,league:here&&here.league,
      salary:done?done.salary:o.latest?p.salary:null,contract:!done&&o.latest?p.contract:null,marks:[]};
    f.lastPay=f.last&&f.last.salary;
    if(wrap){
      f.sum=season(p.role,wrap,o.records);f.wrapYear=o.year==null?null:o.year-(no-wrap.season);f.wrapTeam=wrap.teamLabel||o.teamName(wrap.team);
      f.titles=(wrap.titles||[]).map(function(t){return o.records.titleLabel(t);}).filter(Boolean);
      // '신인왕 · 아메리칸리그' → '신인왕(아메리칸리그)', 국내 상은 상 이름만
      f.honors=o.records.honorLabels(wrap).map(function(h){var i=h.lastIndexOf(' · ');return i<0?h:wrap.league?h.slice(0,i)+'('+h.slice(i+3)+')':h.slice(0,i);});
      MARKS.forEach(function(m){
        var a=sum(before,m[0],m[1]),b=a+n0(wrap[m[0]]&&wrap[m[0]][m[1]]),hit=m[3].filter(function(x){return a<x&&b>=x;}).pop();
        if(hit)f.marks.push({n:hit,label:m[2],total:b});
      });
    }
    if(f.last&&o.records)f.prev=season(p.role,f.last,o.records);
    if(o.live&&!done){f.live=season(p.role,o.live,o.records);if(f.live.games<10)f.live=null;}
    return f;
  }
  function dateText(year,month){return year==null?'':year+'년 '+month+'월';}
  function articles(o){
    var f=facts(o),out=[],R=o.records,cap=function(y,no){return y==null?no+'번째 시즌':y+'시즌';},money=o.money;
    function rng(k){return o.rng([o.cid,'article',o.seasonNo,k].join('|'));}
    function add(id,section,pri,date,title,sub,paras,extra){out.push(Object.assign({id:id,section:section,priority:pri,date:date,title:title,sub:sub,paras:paras.filter(Boolean)},extra||{}));}
    var v={n:f.name,t:f.team,from:f.from};
    if(f.wrap){
      var s=f.sum,y=cap(f.wrapYear,f.wrap.season),d=dateText(f.wrapYear,11),w=Object.assign({},v,{wt:f.wrapTeam,y:y,line:s.line,rank:f.wrap.rank||0,g:s.games});
      var mvp=(f.wrap.honors||[]).some(function(h){return /^mvp:/.test(h);}),top=f.titles[0];
      var title=mvp?'{n}, '+y+' 최우수선수 선정':f.titles.length>1?'{n}, {top} 포함 '+f.titles.length+'관왕':top?'{n}, {top} 차지':
        s.tier==='great'?'{n}, {wt} '+(s.side==='P'?'마운드':'타선')+' 이끌었다… {short}':s.tier==='good'?'제 몫 해낸 {n}, {short:으로/로} 시즌 마감':s.tier==='mid'?'{n}, {short}… 무난했던 한 해':s.tier==='bad'?'{n}의 힘겨웠던 '+y+', {short}':'{n}, '+s.games+'경기 출전으로 시즌 마감';
      w.top=top||'';w.short=s.short;
      var q={great:['“잘 맞은 해일수록 다음 준비가 더 어렵다. 쉬지 않고 몸부터 만들겠다”','“기록보다 아프지 않고 끝까지 뛴 게 가장 기쁘다”'],good:['“만족하는 부분도 있고 아쉬운 타이밍도 있었다. 내년에는 기복을 줄이고 싶다”','“팀이 이길 때 보탬이 된 경기들이 기억에 남는다”'],
        mid:['“더 할 수 있었던 시즌이다. 비시즌에 채워 오겠다”','“중요한 경기에서 못 해 준 게 마음에 걸린다”'],bad:['“변명할 게 없다. 처음부터 다시 준비하겠다”','“기다려 준 팬들에게 미안하다. 내년에 갚겠다”'],few:['“적은 기회였지만 배운 게 많다”','“어떻게든 1군에서 더 오래 뛰고 싶다”']}[s.tier];
      add('own-wrap-'+f.wrap.season,'내 선수',400,d,fill(title,w),fill(f.titles.length||f.honors.length?f.titles.concat(f.honors).slice(0,3).join(', '):'{wt} '+(w.rank?w.rank+'위':'')+' · {g}경기 출전',w),[
        fill('{wt} {n:이/가} {y}을 {line}'+(josa(s.line,'으로/로'))+' 마쳤다. 정규시즌 {g}경기에 나섰다.',w),
        f.titles.length?fill('{n:은/는} ',w)+f.titles.join(', ')+' 타이틀을 가져갔다.'+(f.honors.length?' 시상식에서는 '+f.honors.join(', ')+josa(f.honors[f.honors.length-1],'을/를')+' 받았다.':''):f.honors.length?'시즌 뒤 시상식에서 '+f.honors.join(', ')+josa(f.honors[f.honors.length-1],'을/를')+' 받았다.':'',
        f.wrap.champ?fill('소속팀은 정상에 올랐다. {n:은/는} 우승 반지를 손에 넣었다.',w):w.rank?fill('소속팀 {wt:은/는} 정규시즌 {rank}위로 일정을 끝냈다.',w):'',
        fill('{n:은/는} ',w)+rng('q').pick(q)+'고 말했다.'],{own:true,table:{title:y+' 기록',rows:s.table}});
      if(f.wrap.champ)add('own-champ-'+f.wrap.season,'내 선수',390,d,fill('{wt}, '+y+' 우승… {n}도 함께 웃었다',w),y+' 최종 우승',[fill('{wt:이/가} '+y+' 정상에 올랐다. 정규시즌 순위는 {rank}위였다.',w),fill('{n:은/는} 정규시즌 {g}경기에서 {line:을/를} 남겼다.',w),(function(){var ps=f.wrap.post||{},z=s.side==='P'?ps.pit:ps.bat;if(!z||!z.g)return '';return '가을야구 성적은 '+season(s.side,ps,R).line+'였다.';})()],{own:true});
      f.marks.slice(0,2).forEach(function(m,i){add('own-mark-'+f.wrap.season+'-'+i,'내 선수',380-i,d,fill('{n}, 프로 통산 '+m.n+m.label+' 돌파',w),'통산 '+m.total+m.label,[fill('{n:이/가} '+y+' 프로 통산 '+m.n+m.label+josa(m.label,'을/를')+' 넘어섰다. 시즌을 마친 시점의 통산 기록은 '+m.total+m.label+josa(m.label,'이다/다')+'.',w),fill('데뷔 '+f.wrap.season+'번째 시즌, '+f.wrap.age+'세에 세운 기록이다.',w)],{own:true});});
    }
    var winter=dateText(o.year==null?null:o.year-1,12),HOW={fa:'FA 계약',trade:'트레이드',return:'국내 복귀',abroad:'해외 진출',draft:'신인 입단'};
    var pay=n0(f.salary)>0?money(f.salary):'';
    if(HOW[f.how]&&f.team){
      var t={fa:'{n}, FA로 {t} 간다',trade:'{n}, 트레이드로 {t} 유니폼 입는다',return:'{n}, 국내로 돌아온다… 행선지는 {t}',abroad:'{n}, {t} 입단… 해외 무대 도전',draft:'신인 {n}, {t}에서 프로 첫발'}[f.how];
      if(f.how==='fa'&&f.from===f.team)t='{n}, {t}에 남는다… FA 계약 체결';
      add('own-move-news','내 선수',395,winter,fill(t,v),HOW[f.how]+(pay?' · 연봉 '+pay:''),[
        fill(f.how==='draft'?'{t:이/가} 신인 {n:과/와} 계약하고 선수단 등록을 마쳤다.':f.from&&f.from!==f.team?'{n:이/가} {from:을/를} 떠나 {t:으로/로} 옮긴다. 이동 방식은 '+HOW[f.how]+josa(HOW[f.how],'이다/다')+'.':'{n:이/가} {t:과/와} 계약했다.',v),
        pay?'이번 시즌 연봉은 '+pay+(josa(pay,'이다/다'))+'.'+(f.contract&&f.contract.years>1?' 계약 기간은 '+f.contract.years+'년이다.':''):'',
        f.prev&&f.how!=='draft'?fill('{n:은/는} 직전 시즌 '+f.prev.games+'경기에서 '+f.prev.line+josa(f.prev.line,'을/를')+' 기록했다.',v):'',
        fill('{n:은/는} ',v)+rng('m').pick(f.how==='draft'?['“1군 첫 경기를 빨리 치르고 싶다”','“개막 명단에 드는 게 첫 목표다”']:['“기대받는 만큼 결과로 보여 주겠다”','“새 시즌 준비에만 집중하겠다”'])+'고 말했다.'],{own:true});
    }else if(pay&&n0(f.lastPay)>0&&f.salary!==f.lastPay){
      var up=f.salary>f.lastPay,pct=Math.round(Math.abs(f.salary/f.lastPay-1)*100);
      if(pct>=5)add('own-pay','내 선수',330,winter,fill('{n}, 연봉 '+pay+'에 도장… '+(up?pct+'% 인상':pct+'% 삭감'),v),'종전 '+money(f.lastPay),[fill('{n:이/가} {t:과/와} 새 시즌 연봉 '+pay+'에 합의했다. 종전 '+money(f.lastPay)+'에서 '+pct+'% '+(up?'올랐다.':'깎였다.'),v),f.prev?fill('{n:은/는} 직전 시즌 '+f.prev.games+'경기에서 '+f.prev.line+josa(f.prev.line,'을/를')+' 남겼다.',v):''],{own:true});
    }
    if(f.live){
      var L=o.live,rec=L.w!=null?L.w+'승 '+(L.d?L.d+'무 ':'')+L.l+'패':'';
      add('own-live','내 선수',410,o.year==null?'시즌 중':o.year+'시즌 진행 중',fill({great:'{n}, 멈출 줄 모르는 상승세… {short}',good:'{n}, 꾸준한 활약 이어 간다',mid:'{n}, {short}… 반등 계기 찾는다',bad:'{n} 부진 길어진다… {short}',few:'{n}, {g}경기 출전… 자리 잡기 도전'}[f.live.tier],Object.assign({short:f.live.short,g:f.live.games},v)),fill('{t}',v)+(L.rank?' 현재 '+L.rank+'위':''),[
        fill('{t} {n:이/가} 이번 시즌 '+f.live.games+'경기에서 '+f.live.line+josa(f.live.line,'을/를')+' 기록하고 있다.',v),
        f.prev&&f.prev.side===f.live.side?'지난 시즌 최종 성적은 '+f.prev.line+'였다.':'',rec?fill('{t:은/는} '+rec+(L.rank?'로 '+L.rank+'위에 올라 있다.':'를 기록 중이다.'),v):''],{own:true,table:{title:'이번 시즌 기록',rows:f.live.table}});
    }
    var ld=o.leaders;
    if(ld&&ld.items.length){
      var a=ld.items[0],ly=cap(ld.year,ld.season);
      add('leaders-'+ld.season,'리그',300,dateText(ld.year,10),a.name+', '+a.label+' '+a.text+josa(a.text,'으로/로')+' 1위… '+ly+' 개인 기록 결산',ld.league,[
        ly+' 정규시즌 개인 기록이 확정됐다. '+a.label+' 1위는 '+a.text+josa(a.text,'을/를')+' 기록한 '+a.name+'('+a.team+')'+josa(a.name,'이다/다')+'.',
        ld.items.slice(1).filter(function(x){return x.side==='B'&&x.side===a.side;}).map(function(x){return x.label+'에서는 '+x.name+'('+x.team+')'+josa(x.name,'이/가')+' '+x.text+josa(x.text,'으로/로')+' 가장 앞섰다.';}).join(' '),
        ld.items.filter(function(x){return x.side==='P';}).map(function(x){return x.label+' 1위는 '+x.name+'('+x.team+', '+x.text+')'+josa(x.name,'이다/다')+'.';}).join(' ')],
        {ids:ld.items.map(function(x){return x.ids||[];}).reduce(function(x,y){return x.concat(y);},[]),table:{title:'부문별 1위',rows:ld.items.map(function(x){return [x.label,x.name+' '+x.text];})}});
    }
    var moves=o.notices.filter(function(n){return n.category==='move';}),star=function(n){return o.follow&&o.follow(n.playerId);};
    var src=dateText(o.year==null?null:o.year-1,12);
    moves.slice().sort(function(a,b){return star(b)-star(a)||b.priority-a.priority;}).slice(0,3).forEach(function(n,i){
      var from=n.teamIds.length>1?o.teamName(n.teamIds[0]):'',to=o.teamName(n.teamIds[n.teamIds.length-1]),x={n:n.playerName,from:from,to:to,d:n.body||'선수'};if(!to||!n.playerName)return;
      add('move-'+n.id,'이적',280-i,src,fill(from?rng('mv'+i).pick(['{n}, {to:으로/로} 이적','{to}, {from} 출신 {n} 영입','{n}, {from} 떠나 {to} 간다']):'{to}, {n} 영입',x),n.label+(n.body?' · '+n.body:''),[
        fill(from?'{n:이/가} {from:을/를} 떠나 {to:으로/로} 옮긴다.':'{to:이/가} {n:과/와} 계약했다.',x)+(n.body?(/^투수/.test(n.body)?' 보직은 ':' 포지션은 ')+n.body.replace(/^(야수|투수) · /,'')+josa(n.body,'이다/다')+'.':''),
        (function(){var also=moves.filter(function(m){return m!==n&&m.playerName&&m.teamIds[m.teamIds.length-1]===n.teamIds[n.teamIds.length-1];}).slice(0,3).map(function(m){return m.playerName;});return also.length?fill('{to:은/는} 이번 비시즌에 ',x)+also.join(', ')+josa(also[also.length-1],'도/도')+' 데려왔다.':'';})()],{ids:[n.playerId]});
    });
    function group(label,test,id,title,lead,pri,month){
      var xs=o.notices.filter(test);if(!xs.length)return;var h=xs[0];
      add(id,label,pri,dateText(o.year==null?null:o.year-1,month),fill(title,{n:h.playerName||h.title,c:xs.length-1}).replace(/ 외 0명/,''),lead+' '+xs.length+'명',[
        lead+' 명단에 '+xs.length+'명이 올랐다. '+xs.slice(0,8).map(function(n){return n.playerName+'('+o.teamName(n.teamIds[n.teamIds.length-1])+')';}).join(', ')+(xs.length>8?' 등이다.':josa(xs[Math.min(7,xs.length-1)].playerName,'이다/다')+'.')],{ids:xs.map(function(n){return n.playerId;})});
    }
    group('리그',function(n){return n.label==='은퇴'&&n.playerName;},'retire','{n} 외 {c}명, 현역 생활 마감','은퇴 선수',270,11);
    group('지명',function(n){return n.category==='draft'&&n.playerName;},'draft','신인 지명 완료… {n} 외 {c}명 새 식구','신인 지명',260,9);
    return out.sort(function(a,b){return b.priority-a.priority||a.id.localeCompare(b.id);});
  }

  // ---- 커뮤니티 ---- 게시판 네 곳은 게임 속 가상 게시판이다. 국내 커뮤니티의 글 형식(짧은 글, 말머리, 익명 번호, 한 줄 제목)만 참고했다.
  var BOARDS={sns:'한줄톡',forum:'야구포럼',fan:'응원방',gall:'야구갤'};
  var NICKS={sns:['직관일기','외야석주민','야구보는고양이','볼배합연구소','퇴근후야구','연장전전문','3루응원단','비오면취소'],forum:['풀카운트','백투백','초구스윙','불펜포비아','희생번트','도루저지율','만루홈런','벤치클리어'],
    fan:['무명의 팬'],gall:['ㅇㅇ','야붕이','갤러','벤치멤버']};
  // 댓글: 게시판 말투 × 분위기
  var SAY={
    sns:{up:['이 선수 진짜 잘한다','올해 직관 가면 이 선수만 봄','유니폼 마킹 정했다','기록 보고 두 번 확인함','{t} 팬들 부럽다'],down:['조금만 더 기다려 보자','표정이 너무 안 좋아 보여서 걱정','쉬게 해 줘야 하는 거 아닌가','내년엔 달라지겠지','응원은 계속함'],meh:['딱 이 정도가 평균 아닌가','무난무난','이 페이스면 나쁘지 않음','더 보여 줄 게 있을 듯'],
      rumor:['출처 있어?','이런 거 믿었다가 여러 번 당함','진짜면 난리 나겠다','구단 발표 나올 때까지 안 믿음'],off:['오늘 하루 종일 이 얘기만 함','새 유니폼 사진 기다리는 중','~잘 가고 잘 지내자','발표 뜨자마자 알림 폭탄'],sign:['도장 찍었구나','이제 야구만 하면 된다','금액 보고 고개 끄덕임','올해도 잘 부탁해'],hit:['이걸 맞히네','소름','성지순례 왔습니다'],miss:['역시 소문은 소문','그때 믿은 사람 나야']},
    forum:{up:['이 정도면 리그에서 손꼽히는 수준이죠','세부 지표 봐도 거품이 아님','연봉값 하고도 남습니다','기복이 적은 게 마음에 듭니다','꾸준한 게 제일 무섭다','{s:이면/면} 말 다 했지'],down:['지표가 전부 내려갔는데 반등 근거가 안 보임','타격폼이든 투구폼이든 손볼 때가 된 듯','표본 더 봐야 하지만 지금은 별로네요','2군에서 조정하고 오는 게 낫지 않나','그래도 대안이 없잖음'],meh:['평균은 하는데 확 치고 나가는 맛이 없음','이 정도 선수도 막상 없으면 아쉽습니다','한 단계만 올라가면 되는데','연봉 생각하면 딱 맞는 듯'],
      rumor:['원문 링크 없으면 거르세요','조건만 보면 말은 되는데','~{t}에서 놔줄 리가 없음','~보상 선수까지 계산하면 안 맞음','작년에도 똑같은 글 봤습니다'],off:['드디어 떴네','{t} 입장에서는 필요한 포지션 채웠네요','조건 괜찮게 했다','이러면 라인업 다시 짜야겠네','~떠난 팀 팬인데 가서 잘했으면'],sign:['구단이랑 선수 둘 다 납득할 금액 같습니다','빨리 끝내서 다행이네요','옵션 내용도 궁금합니다','이제 성적으로 증명할 차례'],hit:['글쓴이 정체가 뭐냐','다음 것도 풀어 주세요','베스트 가야 할 글'],miss:['틀렸으면 글은 남겨 두세요','당시엔 그럴듯했음']},
    fan:{up:['우리 {n} 너무 잘해ㅠㅠ','오늘도 {n} 보고 힘냄','진짜 복덩이야','야구 잘하는 게 제일 멋있다','하 다치지만 마라','{n} 응원가 하루 종일 부름'],down:['나는 믿어 기다릴 수 있음','요즘 마음고생 심할 텐데ㅠㅠ','선수가 제일 답답하겠지','한 번만 터지면 될 것 같은데','아프면 쉬어 제발'],meh:['잔잔하게 잘하고 있음','난 이런 선수도 좋더라','후반기에 더 좋아질 듯','조용히 응원 중'],
      rumor:['아 이런 글 심장에 안 좋아','확실한 거 아니면 안 볼래','제발 남아 줘ㅠㅠ','오피셜 뜰 때까지 없는 일임'],off:['환영해!!','~가서도 아프지 말고','새 응원가 빨리 듣고 싶다','유니폼 잘 어울린다','첫 경기 직관 갈래'],sign:['계약했다!! 고생했어','올해도 같이 가자','캠프 사진 빨리 보고 싶다','든든하다'],hit:['헐 진짜였어','이 글 저장해 둔 보람'],miss:['아니라서 다행이다','휴 놀랐잖아']},
    gall:{up:['ㄹㅇ 잘하긴 함','까던 애들 어디 갔냐','이건 인정','{s} ㄷㄷ','국대 가자','아무튼 우리 팀으로 와라'],down:['숨 막힌다 진짜','언제까지 봐줘야 되냐','내가 해도 저거보단... 아니다 미안','거품 빠지는 중','그래도 쟤 빼면 누구 쓰냐','내년에도 이러면 답 없음'],meh:['그냥 그럼','잘하는 날엔 잘함','딱 중간','뭐라 할 정도는 아님 ㅋㅋ'],
      rumor:['응 안 믿어','소설 잘 봤다','근데 진짜면 대박','인증 없으면 뭐다?','내 친구가 관계자인데 처음 듣는다고 함'],off:['ㅊㅋㅊㅋ','떴다 떴어','단장 일하네','~보낸 팀은 뭐 하냐 ㅋㅋ','~가서 잘해라','즉전감이냐?'],sign:['돈 많이 벌었네 부럽다','밥값 해라','내 연봉은 왜 안 오르냐','도장 찍었으면 됐다'],hit:['와 이걸 맞히네 ㅋㅋㅋ','다음 로또 번호 좀','인정 한다'],miss:['ㅋㅋㅋ 구라였네','글삭 안 하고 버티는 거 봐']}
  };
  // [게시판, 제목, 본문]
  var POSTS={
    ownMove:[['sns','{n} {t} 오피셜 떴다','알림 보고 잠 깼다. {from} 유니폼 더는 못 본다니 이상함.'],['forum','[오피셜] {n}, {t} 이적 확정','{how} 형식입니다. 연봉은 {pay}. 직전 시즌은 {s}였습니다.\n라인업 어떻게 바뀔지 의견 부탁합니다.'],['fan','{t}) {n} 온다!!!!','드디어 오피셜 떴어ㅠㅠ 등번호 뭐 달지 궁금해.'],['gall','{n} {t} 확정 ㅋㅋㅋ','{from} 애들 지금 표정 궁금하다']],
    ownStay:[['forum','[오피셜] {n} FA 잔류','{t:과/와} 계약했습니다. 연봉은 {pay}입니다.'],['fan','{t}) {n} 남는대ㅠㅠㅠ','오피셜 봤어? 나 진짜 울 뻔했잖아.'],['gall','{n} 잔류 떴다','집 떠날 것처럼 하더니 결국 남네 ㅋㅋ']],
    ownDraft:[['forum','[오피셜] {t} 신인 {n} 입단','계약 마쳤고 연봉은 {pay}입니다. 고교 때 보신 분들 평가 궁금합니다.'],['fan','{t}) 신인 {n} 환영해','애기 왔다ㅠㅠ 천천히 커도 되니까 아프지만 마.'],['gall','{t} 신인 {n} 어떰?','고교야구 보는 놈들 와서 설명 좀']],
    ownPay:[['forum','[오피셜] {n} 연봉 {pay} 계약','종전 {old}에서 {pct}% {dir}. 직전 시즌 성적은 {s}.'],['sns','{n} 연봉 {pay} 계약 완료','작년 성적 생각하면 {feel}'],['gall','{n} 연봉 {pay} 떴다','종전 {old}. {feel}']],
    honor:[['sns','{n} {aw} 축하합니다','시상식 보다가 소리 질렀다.'],['forum','[오피셜] {n}, {aw}','{y} 성적 {s}. 받을 만했다고 봅니다.'],['fan','{t}) {n} {aw}!!!','수상 소감 듣다가 같이 울었어ㅠㅠ'],['gall','{n} {aw} 이견 있냐','없으면 개념글']],
    champ:[['fan','{t}) 우리 우승했다ㅠㅠㅠ','{n} 안고 우는 거 보고 나도 울었어. 내년에도 가자.'],['gall','{t} 우승 ㅋㅋㅋㅋ','{n} 반지 하나 추가요'],['sns','{t} 우승!!!!','목이 다 쉬었다. 이 맛에 야구 본다.']],
    move:[['forum','[오피셜] {p}, {to} 이적','{fromtext}{d}입니다. 자리 경쟁이 어떻게 될까요?'],['sns','{p} {to} 간다','{to} 이번 겨울에 바쁘네.'],['gall','{p} {to} 오피셜','{to} 전력 어떻게 되는 거임?'],['fan','{to}) {p} 환영합니다','우리 팀 와서 좋은 기억만 만들자.']],
    rumorMine:[['sns','{n} {d}설 도는데 아는 사람?','지인이 구단 쪽 얘기를 들었다고 함. 나도 확인은 못 했음.'],['forum','[찌라시] {n}, {d}에서 관심','단체 채팅방에서 돈 내용입니다. 확인된 건 없으니 재미로만 보세요.\n직전 시즌 {s:이면/면} 관심 가질 만하긴 합니다.'],['gall','{n} {d} 간다는데 진짜냐','야구장 앞 국밥집 사장님이 그러더라'],['fan','{t}) {n} {d} 얘기 뭐야?','어디서 나온 말인지 아는 사람ㅠㅠ 아니라고 해 줘.']],
    rumorAbroad:[['forum','[찌라시] {n}, 해외 구단이 영상 요청','스카우트가 경기장에 왔다는 목격담이 있습니다. 사실이면 내년 겨울이 바쁘겠네요.'],['sns','{n} 보러 해외 스카우트 왔다던데','포수 뒤 자리에 스피드건 든 사람 여러 명 봤다는 얘기.'],['gall','{n} 해외 나간다 vs 남는다','난 간다에 한 표']],
    rumorTrue:[['forum','[찌라시] {n}, {t}행 거의 마무리 단계','도장만 남았다고 들었습니다. 이번 주 안에 발표 난답니다.'],['gall','{n} {t} 간다 캡처해 둬라','틀리면 닉 바꾼다'],['sns','{n} {t} 얘기 들은 사람 나만 있나','확실한 건 아닌데 두 군데서 같은 말을 함.']],
    rumorOther:[['forum','[찌라시] {p}, {to:으로/로} 간다는 말','비시즌 초부터 돌던 얘기입니다. 마침 그 자리가 비긴 했습니다.'],['gall','{p} {to} 썰 푼다','믿든 말든 알아서 해라'],['sns','{p} {to} 간다는 소문 봤음?','아직 기사는 없던데.']],
    great:[['forum','[평가] {n} {y} 성적 정리','{line}.\n리그 평균보다 확실히 위에 있는 선수입니다. 이 성적을 몇 년 더 이어 가느냐가 관건이겠네요.'],['gall','{n} 이제 리그 톱 아니냐','{s} 찍었는데 반박 받는다'],['sns','{n} {s}','숫자만 봐도 배부르다.'],['fan','{t}) {n} 진짜 자랑스러워','{s:이/가} 말이 돼? 우리 팀에 있어 줘서 고마워.']],
    good:[['forum','[평가] {n} 정도면 믿고 쓰는 선수 아닌가요','{line}. 눈에 확 띄지는 않아도 빠지면 바로 티 나는 유형이라고 봅니다.'],['gall','{n} 은근 잘함','{s:이면/면} 어느 팀 가도 주전이지'],['fan','{t}) {n} 올해 칭찬 좀 해 주자','{s}. 묵묵히 제 할 일 다 했어.']],
    mid:[['forum','[평가] {n}, 기대치에 비하면 어떤가요','{line}. 나쁘지는 않은데 한 단계 더 올라갈 줄 알았습니다.'],['gall','{n} 평가 갈리네','{s} 난 그냥 평범하다고 봄'],['sns','{n} 응원하는데 올해는 좀 아쉽다','{s}. 내년엔 다를 거라 믿음.']],
    bad:[['forum','[평가] {n} 부진 원인이 뭘까요','{line}. 몸 상태 문제인지 상대가 분석을 끝낸 건지 궁금합니다.'],['gall','{n} 계속 써야 되냐','{s} 이거 맞음?'],['fan','{t}) {n} 힘내','요즘 악플이 많던데 여기서라도 응원하자. 다시 잘할 거야.']],
    few:[['forum','[평가] {n} 기회를 더 줘야 할까요','{g}경기 {s}. 이걸로 판단하기엔 표본이 작습니다.'],['fan','{t}) {n} 더 보고 싶다','{g}경기는 너무 적잖아ㅠㅠ'],['gall','{n} 왜 안 씀?','감독 생각이 궁금하네']],
    payHigh:[['gall','{n} 연봉 {pay} 맞냐','직전 시즌 {s:인데/인데} 계산기 두드려 봐라'],['forum','[평가] {n} 연봉 {pay}, 적정한가요','직전 시즌 {line}. 이름값이 많이 들어간 금액으로 보입니다.']],
    payLow:[['gall','{n} 연봉 {pay} 실화냐 ㅋㅋ','{s} 찍은 선수를 저 값에 쓰네. 단장 절해라'],['forum','[평가] 리그에서 제일 남는 장사, {n}','직전 시즌 {line}. 연봉은 {pay}입니다. 구단이 웃고 있을 듯합니다.']],
    vet:[['forum','[평가] {age}세 {n}, 언제까지 볼 수 있을까','프로 {yrs}번째 시즌입니다. 통산 {career}. 이 나이에 이만큼 뛰는 선수는 많지 않습니다.'],['fan','{t}) {n} 오래오래 뛰어 줘','벌써 {yrs}년 차래. 통산 {career}까지 왔어ㅠㅠ'],['gall','{n} 은퇴하면 영구 결번 줘야 됨?','통산 {career}. 투표 ㄱㄱ']],
    watch:[['forum','[평가] {ly} {p} 어떻게 보셨나요','{to} {p}, {line}. 다른 팀 팬들 의견도 궁금합니다.'],['fan','{to}) {p} 한 해 기록 모아 봤어','{tx}. 내년에도 건강하게만 뛰자.'],['sns','{p} {ly} {tx}','직접 본 경기마다 기억에 남는 선수.']],
    lead:[['forum','[평가] {ly} {lb} 1위 {p}','{to} {p}, {tx}로 {lb} 1위 했습니다. 기록 보고 놀랐네요.'],['gall','{p} {lb} {tx} ㄷㄷ','{ly} 1위 인정한다'],['sns','{p} {lb} 1위','{tx}. 다른 팀 선수지만 박수.']]
  };
  function community(o){
    var f=facts(o),out=[],teams=o.clubs.filter(function(c){return c.id!==f.teamId;});
    var next=(o.state.player.history||[]).filter(function(h){return h&&h.season===f.no+1;})[0],settled=!o.latest;
    // 게시판에서는 구단을 줄여 부른다(두산 베어스 → 두산). 해외 구단은 도시 이름이 겹쳐 그대로 둔다.
    var told=new Set(),home={};o.clubs.forEach(function(c){home[c.name]=String(c.name).split(' ')[0];});
    function nickTeam(t){return Object.prototype.hasOwnProperty.call(home,t)?home[t]:t;}
    var base={n:f.name,t:f.team||'우리 팀',from:f.from||'전 소속팀'};
    function add(id,type,kind,mood,v,extra){
      var r=o.rng([o.cid,'post',f.no,id].join('|')),fresh=POSTS[kind].filter(function(x){return !told.has(x);}),tpl=r.pick(fresh.length?fresh:POSTS[kind]),b=tpl[0],vals=Object.assign({},base,v),used=new Set(),names=new Set(),post;
      told.add(tpl);
      ['t','from','to','d'].forEach(function(k){if(vals[k])vals[k]=nickTeam(vals[k]);});
      post=Object.assign({id:id,type:type,board:b,boardName:BOARDS[b],
        author:nick(b,r,1),title:fill(tpl[1],vals),body:fill(tpl[2],vals),comments:[]},extra||{});
      var main=SAY[b][mood[0]],side=SAY[b][mood[1]||mood[0]],c=r.int(3,6);
      for(var i=0;i<c;i++){
        var pool=(r.chance(.72)?main:side).filter(function(x){return !used.has(x);});if(!pool.length)break;
        var line=r.pick(pool);if(line.indexOf('{s')>=0&&!vals.s)continue;used.add(line);
        if(line[0]==='~'){if(vals.nofrom)continue;line=line.slice(1);}
        for(var who=nick(b,r,i+2),z=0;z<6&&names.has(who);z++)who=nick(b,r,i+2);
        names.add(who);
        post.comments.push({author:who,text:fill(line,vals),up:r.int(0,b==='fan'?0:90),reply:i>0&&r.chance(.25)});
      }
      if(post.verdict==='hit'||post.verdict==='miss')post.comments.push({author:nick(b,r,post.comments.length+2),text:r.pick(SAY[b][post.verdict]),up:r.int(3,60),late:true});
      post.views=r.int(900,48000);post.up=b==='fan'?0:r.int(8,Math.max(20,Math.round(post.views/60)));out.push(post);
    }
    function nick(b,r,i){
      if(b==='fan')return i===1?'무명의 팬':(i-1)+'. 무명의 팬';
      var x=r.pick(NICKS[b]);return b==='gall'&&x==='ㅇㅇ'?'ㅇㅇ(10.'+r.int(2,250)+')':b==='sns'?'@'+x:x;
    }
    var how={fa:'FA',trade:'트레이드',return:'국내 복귀',abroad:'해외 진출'}[f.how],pay=n0(f.salary)>0?o.money(f.salary):'비공개',ps=f.prev?f.prev.short:'첫 시즌';
    var moved=how&&f.team&&f.from!==f.team;
    if(moved)add('own-move','official','ownMove',['off','up'],{how:how,pay:pay,s:ps},{own:true});
    else if(how&&f.team)add('own-stay','official','ownStay',['sign','up'],{pay:pay},{own:true});
    else if(f.how==='draft'&&f.team)add('own-draft','official','ownDraft',['off','meh'],{pay:pay,nofrom:true},{own:true});
    else if(n0(f.salary)>0&&n0(f.lastPay)>0){
      var pct=Math.round(Math.abs(f.salary/f.lastPay-1)*100),up=f.salary>f.lastPay;
      if(pct>=5)add('own-pay','official','ownPay',['sign'],{pay:pay,old:o.money(f.lastPay),pct:pct,dir:up?'인상':'삭감',s:ps,feel:up?'오를 만했지':'좀 짠데'},{own:true});
    }
    if(f.wrap){
      var y=f.wrapYear==null?'지난 시즌':f.wrapYear+'시즌',aw=f.titles.concat(f.honors)[0];
      if(aw)add('own-honor','official','honor',['up'],{aw:aw.replace(/ · .*$/,''),y:y,s:f.sum.short,t:f.wrapTeam},{own:true});
      if(f.wrap.champ)add('own-champ','official','champ',['up'],{t:f.wrapTeam},{own:true});
    }
    // 찌라시: 내 선수 소문은 세이브 정보만으로 정한 가짜일 수도 있다. 다음 시즌이 되면 맞았는지 표시한다.
    if(moved)add('rumor-true','rumor','rumorTrue',['rumor'],{},{own:true,verdict:'hit'});
    var rr=o.rng([o.cid,'rumor',f.no].join('|')),target=teams.length?rr.pick(teams):null,strong=f.prev&&(f.prev.tier==='great'||f.prev.tier==='good');
    if(target&&f.no>1)add('rumor-team','rumor','rumorMine',['rumor'],{d:target.name,s:ps},{own:true,verdict:!settled?'open':next&&next.team===target.id?'hit':'miss'});
    if(strong&&!f.league)add('rumor-abroad','rumor','rumorAbroad',['rumor','up'],{},{own:true,verdict:!settled?'open':next&&next.how==='abroad'?'hit':'miss'});
    var star=function(n){return o.follow&&o.follow(n.playerId);},moves=o.notices.filter(function(n){return n.category==='move'&&n.playerName&&n.teamIds.length&&o.teamName(n.teamIds[n.teamIds.length-1]);}).sort(function(a,b){return star(b)-star(a)||b.priority-a.priority;});
    moves.slice(0,4).forEach(function(n,i){
      var fr=n.teamIds.length>1?o.teamName(n.teamIds[0]):'',v={p:n.playerName,to:o.teamName(n.teamIds[n.teamIds.length-1]),fromtext:fr?nickTeam(fr)+' 출신 ':'',d:n.body?n.body.split(' · ').pop():'선수'};
      v.t=v.to;v.n=n.playerName;v.nofrom=!fr;
      add('move-'+n.id,'official','move',['off'],v,{ids:[n.playerId]});
      if(i<2)add('rumor-'+n.id,'rumor','rumorOther',['rumor'],Object.assign({},v,{t:fr||v.to}),{ids:[n.playerId],verdict:'hit'});
    });
    // 선수 평가: 내 선수 위주
    var now=f.live||f.sum;
    if(now){
      var mood={great:['up','meh'],good:['up','meh'],mid:['meh','up'],bad:['down','meh'],few:['meh','up']}[now.tier],ny=f.live?(o.year==null?'올 시즌':o.year+'시즌'):f.wrapYear==null?'지난 시즌':f.wrapYear+'시즌';
      var val={s:now.short,line:now.line,y:ny,g:now.games,t:f.live?base.t:f.wrapTeam};
      add('rate-a-'+(f.live?'live':'wrap'),'review',now.tier,mood,val,{own:true});
      add('rate-b-'+(f.live?'live':'wrap'),'review',now.tier,mood,val,{own:true});
      if(f.live&&f.sum)add('rate-last','review',f.sum.tier,{great:['up'],good:['up','meh'],mid:['meh'],bad:['down','up'],few:['meh']}[f.sum.tier],{s:f.sum.short,line:f.sum.line,y:f.wrapYear==null?'지난 시즌':f.wrapYear+'시즌',g:f.sum.games,t:f.wrapTeam},{own:true});
    }
    if(f.prev&&n0(f.salary)>0&&f.prev.tier!=='few'){
      if(f.salary>=50000&&(f.prev.tier==='mid'||f.prev.tier==='bad'))add('pay-high','review','payHigh',['down','meh'],{pay:pay,s:ps,line:f.prev.line},{own:true});
      if(f.salary<=30000&&strong)add('pay-low','review','payLow',['up'],{pay:pay,s:ps,line:f.prev.line},{own:true});
    }
    var rows=(o.state.records||[]).filter(function(r){return r.season<=f.no;});
    if(rows.length>=8){
      var a=rows[rows.length-1],pit=f.role==='P',sv=sum(rows,'pit','sv');
      add('vet','review','vet',['up','meh'],{age:n0(a.age)+(a.season<f.no?f.no-a.season:0),yrs:f.no,career:pit?sum(rows,'pit','w')+'승'+(sv>=30?' '+sv+'세이브':'')+' '+sum(rows,'pit','so')+'탈삼진':sum(rows,'bat','h')+'안타 '+sum(rows,'bat','hr')+'홈런'},{own:true});
    }
    var ld=o.leaders;
    if(ld)ld.items.filter(function(x){return !x.me;}).slice(0,2).forEach(function(x,i){add('lead-'+x.key,'review','lead',['up'],{p:x.name,to:x.team,t:x.team,n:x.name,lb:x.label,tx:x.text,s:x.text,ly:ld.year==null?'지난 시즌':ld.year+'시즌'},{ids:x.ids||[]});});
    (o.watch||[]).slice(0,3).forEach(function(x,i){
      add('watch-'+x.id,'review','watch',x.plus>=115?['up']:['meh','up'],{p:x.name,to:x.team,t:x.team,n:x.name,tx:x.short,s:x.short,line:x.line,ly:x.year==null?'지난 시즌':x.year+'시즌'},{ids:x.ids});
    });
    // 한 종류가 몰리지 않게 섞되, 내 선수 글과 관심 선수 글을 앞쪽에 둔다
    var mix=o.rng([o.cid,'order',f.no].join('|'));
    out.forEach(function(x){x.star=!!(o.follow&&(x.ids||[]).some(o.follow));x.order=mix.next()+(x.own||x.star?0:.55);});
    return out.sort(function(a,b){return a.order-b.order;});
  }
  return {articles:articles,community:community,season:season,josa:josa,BOARDS:BOARDS,build:build,clean:clean,interest:interest,readKey:readKey,select:select,choices:choices};
});

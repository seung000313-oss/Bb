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
  function baseArticles(o){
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
      add('own-wrap-'+f.wrap.season,'내 선수',400,d,fill(title,w),fill(f.titles.length||f.honors.length?f.titles.concat(f.honors).slice(0,3).join(', '):'{wt} '+(w.rank?w.rank+'위':'')+' · {g}경기 출전',w),[
        fill('{wt} {n:이/가} {y}을 {line}'+(josa(s.line,'으로/로'))+' 마쳤다. 정규시즌 {g}경기에 나섰다.',w),
        f.titles.length?fill('{n:은/는} ',w)+f.titles.join(', ')+' 타이틀을 가져갔다.'+(f.honors.length?' 시상식에서는 '+f.honors.join(', ')+josa(f.honors[f.honors.length-1],'을/를')+' 받았다.':''):f.honors.length?'시즌 뒤 시상식에서 '+f.honors.join(', ')+josa(f.honors[f.honors.length-1],'을/를')+' 받았다.':'',
        f.wrap.champ?fill('소속팀은 정상에 올랐다. {n:은/는} 우승 반지를 손에 넣었다.',w):w.rank?fill('소속팀 {wt:은/는} 정규시즌 {rank}위로 일정을 끝냈다.',w):'',
        '다음 시즌 준비 방향은 아직 확정되지 않았다. 이번 시즌 기록을 기준으로 평가할 수 있다.'],{own:true,table:{title:y+' 기록',rows:s.table}});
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
        '새 시즌 성적은 아직 정해지지 않았다.'],{own:true});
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
    sns:{up:['이 선수 진짜 잘한다','올해 직관 가면 이 선수만 봄','유니폼 마킹 정했다','기록 보고 두 번 확인함','{t} 팬들 부럽다'],down:['조금만 더 기다려 보자','기록이 아쉬워서 걱정','쉬게 해 줘야 하는 거 아닌가','내년엔 달라지겠지','응원은 계속함'],meh:['딱 이 정도가 평균 아닌가','무난무난','이 페이스면 나쁘지 않음','더 보여 줄 게 있을 듯'],
      rumor:['출처 있어?','이런 거 믿었다가 여러 번 당함','진짜면 난리 나겠다','구단 발표 나올 때까지 안 믿음'],off:['오늘 하루 종일 이 얘기만 함','새 유니폼 사진 기다리는 중','~잘 가고 잘 지내자','발표 뜨자마자 알림 폭탄'],sign:['도장 찍었구나','이제 야구만 하면 된다','금액 보고 고개 끄덕임','올해도 잘 부탁해'],hit:['이걸 맞히네','소름','성지순례 왔습니다'],miss:['역시 소문은 소문','그때 믿은 사람 나야']},
    forum:{up:['이 정도면 리그에서 손꼽히는 수준이죠','세부 지표 봐도 거품이 아님','연봉값 하고도 남습니다','기복이 적은 게 마음에 듭니다','꾸준한 게 제일 무섭다','{s:이면/면} 말 다 했지'],down:['지금 기록만 보면 반등 여부는 더 봐야겠네요','타격폼이든 투구폼이든 손볼 때가 된 듯','표본 더 봐야 하지만 지금은 별로네요','2군에서 조정하고 오는 게 낫지 않나','그래도 대안이 없잖음'],meh:['평균은 하는데 확 치고 나가는 맛이 없음','이 정도 선수도 막상 없으면 아쉽습니다','한 단계만 올라가면 되는데','연봉 생각하면 딱 맞는 듯'],
      rumor:['원문 링크 없으면 거르세요','조건만 보면 말은 되는데','~{t}에서 놔줄 리가 없음','~보상 선수까지 계산하면 안 맞음','작년에도 똑같은 글 봤습니다'],off:['드디어 떴네','{t} 입장에서는 필요한 포지션 채웠네요','조건 괜찮게 했다','이러면 라인업 다시 짜야겠네','~떠난 팀 팬인데 가서 잘했으면'],sign:['구단이랑 선수 둘 다 납득할 금액 같습니다','빨리 끝내서 다행이네요','옵션 내용도 궁금합니다','이제 성적으로 증명할 차례'],hit:['글쓴이 정체가 뭐냐','다음 것도 풀어 주세요','베스트 가야 할 글'],miss:['틀렸으면 글은 남겨 두세요','당시엔 그럴듯했음']},
    fan:{up:['우리 {n} 너무 잘해ㅠㅠ','오늘도 {n} 보고 힘냄','진짜 복덩이야','야구 잘하는 게 제일 멋있다','하 다치지만 마라','{n} 응원가 하루 종일 부름'],down:['나는 믿어 기다릴 수 있음','요즘 마음고생 심할 텐데ㅠㅠ','선수가 제일 답답하겠지','한 번만 터지면 될 것 같은데','아프면 쉬어 제발'],meh:['잔잔하게 잘하고 있음','난 이런 선수도 좋더라','후반기에 더 좋아질 듯','조용히 응원 중'],
      rumor:['아 이런 글 심장에 안 좋아','확실한 거 아니면 안 볼래','제발 남아 줘ㅠㅠ','오피셜 뜰 때까지 없는 일임'],off:['환영해!!','~가서도 아프지 말고','새 응원가 빨리 듣고 싶다','새 유니폼도 잘 어울리길','첫 경기 직관 갈래'],sign:['계약했다!! 고생했어','올해도 같이 가자','캠프 사진 빨리 보고 싶다','든든하다'],hit:['헐 진짜였어','이 글 저장해 둔 보람'],miss:['아니라서 다행이다','휴 놀랐잖아']},
    gall:{up:['ㄹㅇ 잘하긴 함','까던 애들 어디 갔냐','이건 인정','{s} ㄷㄷ','국대 가자','아무튼 우리 팀으로 와라'],down:['숨 막힌다 진짜','언제까지 봐줘야 되냐','내가 해도 저거보단... 아니다 미안','거품 빠지는 중','그래도 쟤 빼면 누구 쓰냐','내년에도 이러면 답 없음'],meh:['그냥 그럼','잘하는 날엔 잘함','딱 중간','뭐라 할 정도는 아님 ㅋㅋ'],
      rumor:['응 안 믿어','소설 잘 봤다','근데 진짜면 대박','인증 없으면 뭐다?','확인된 게임 기록 나오기 전엔 판단 보류'],off:['ㅊㅋㅊㅋ','떴다 떴어','단장 일하네','~보낸 팀은 뭐 하냐 ㅋㅋ','~가서 잘해라','즉전감이냐?'],sign:['돈 많이 벌었네 부럽다','밥값 해라','내 연봉은 왜 안 오르냐','도장 찍었으면 됐다'],hit:['와 이걸 맞히네 ㅋㅋㅋ','다음 로또 번호 좀','인정 한다'],miss:['ㅋㅋㅋ 구라였네','글삭 안 하고 버티는 거 봐']}
  };
  // [게시판, 제목, 본문]
  var POSTS={
    ownMove:[['sns','{n} {t} 오피셜 떴다','알림 보고 잠 깼다. {from} 유니폼 더는 못 본다니 이상함.'],['forum','[오피셜] {n}, {t} 이적 확정','{how} 형식입니다. 연봉은 {pay}. 직전 시즌은 {s}였습니다.\n라인업 어떻게 바뀔지 의견 부탁합니다.'],['fan','{t}) {n} 온다!!!!','드디어 오피셜 떴어ㅠㅠ 등번호 뭐 달지 궁금해.'],['gall','{n} {t} 확정 ㅋㅋㅋ','{from} 애들 지금 표정 궁금하다']],
    ownStay:[['forum','[오피셜] {n} FA 잔류','{t:과/와} 계약했습니다. 연봉은 {pay}입니다.'],['fan','{t}) {n} 남는대ㅠㅠㅠ','오피셜 봤어? 나 진짜 울 뻔했잖아.'],['gall','{n} 잔류 떴다','집 떠날 것처럼 하더니 결국 남네 ㅋㅋ']],
    ownDraft:[['forum','[오피셜] {t} 신인 {n} 입단','계약 마쳤고 연봉은 {pay}입니다. 고교 때 보신 분들 평가 궁금합니다.'],['fan','{t}) 신인 {n} 환영해','애기 왔다ㅠㅠ 천천히 커도 되니까 아프지만 마.'],['gall','{t} 신인 {n} 어떰?','고교야구 보는 놈들 와서 설명 좀']],
    ownPay:[['forum','[오피셜] {n} 연봉 {pay} 계약','종전 {old}에서 {pct}% {dir}. 직전 시즌 성적은 {s}.'],['sns','{n} 연봉 {pay} 계약 완료','작년 성적 생각하면 {feel}'],['gall','{n} 연봉 {pay} 떴다','종전 {old}. {feel}']],
    honor:[['sns','{n} {aw} 축하합니다','수상 기록 보고 소리 질렀다.'],['forum','[오피셜] {n}, {aw}','{y} 성적 {s}. 받을 만했다고 봅니다.'],['fan','{t}) {n} {aw}!!!','수상 기록 보니 기쁘다ㅠㅠ'],['gall','{n} {aw} 이견 있냐','없으면 개념글']],
    champ:[['fan','{t}) 우리 우승했다ㅠㅠㅠ','{n} 우승 기록을 보니 나도 기쁘다. 내년에도 가자.'],['gall','{t} 우승 ㅋㅋㅋㅋ','{n} 반지 하나 추가요'],['sns','{t} 우승!!!!','목이 다 쉬었다. 이 맛에 야구 본다.']],
    move:[['forum','[오피셜] {p}, {to} 이적','{fromtext}{d}입니다. 자리 경쟁이 어떻게 될까요?'],['sns','{p} {to} 간다','{to} 이번 겨울에 바쁘네.'],['gall','{p} {to} 오피셜','{to} 전력 어떻게 되는 거임?'],['fan','{to}) {p} 환영합니다','우리 팀 와서 좋은 기억만 만들자.']],
    rumorMine:[['sns','{n} {d}설 도는데 아는 사람?','가상 시나리오: 이 팀으로 옮긴다면 어떤 그림일지 상상해 봄. 실제 정보는 아님.'],['forum','[찌라시] {n}, {d}에서 관심','가상 시나리오로만 제시합니다. 실제 구단 발표나 외부 정보는 아닙니다.\n직전 시즌 {s:이면/면} 관심 가질 만하긴 합니다.'],['gall','{n} {d} 간다는데 진짜냐','이적한다면 어떨지 상상해 본 글. 근거는 없음.'],['fan','{t}) {n} {d} 얘기 뭐야?','어디서 나온 말인지 아는 사람ㅠㅠ 아니라고 해 줘.']],
    rumorAbroad:[['forum','[찌라시] {n}, 해외 진출 가능할까','해외 진출을 가정한 토론입니다. 스카우트 방문 등이 실제로 확인된 것은 아닙니다.'],['sns','{n} 해외 도전한다고 가정하면','실제 목격담 아님. 게임 성적을 바탕으로 한 상상.'],['gall','{n} 해외 나간다 vs 남는다','난 간다에 한 표']],
    rumorTrue:[['forum','[찌라시] {n}, {t}행 거의 마무리 단계','이 게임에서 확정된 이적을 뒤돌아본 가상 예상 글입니다. 외부 소식은 아닙니다.'],['gall','{n} {t} 간다 캡처해 둬라','이적 확정 기록을 바탕으로 다시 본 가상 예상.'],['sns','{n} {t} 얘기 들은 사람 나만 있나','게임 속 이적 결과를 재구성한 가상 예상 글.']],
    rumorOther:[['forum','[찌라시] {p}, {to:으로/로} 간다는 말','게임 속 이적 결과를 바탕으로 상상해 본 당시 토론입니다.'],['gall','{p} {to} 썰 푼다','게임 속 이적을 돌아보는 가상 토론.'],['sns','{p} {to} 간다는 소문 봤음?','실제 소문이 아니라 게임 속 이적에 대한 가상 토론.']],
    great:[['forum','[평가] {n} {y} 성적 정리','{line}.\n리그 평균보다 확실히 위에 있는 선수입니다. 이 성적을 몇 년 더 이어 가느냐가 관건이겠네요.'],['gall','{n} 이제 리그 톱 아니냐','{s} 찍었는데 반박 받는다'],['sns','{n} {s}','숫자만 봐도 배부르다.'],['fan','{t}) {n} 진짜 자랑스러워','{s:이/가} 말이 돼? 우리 팀에 있어 줘서 고마워.']],
    good:[['forum','[평가] {n} 정도면 믿고 쓰는 선수 아닌가요','{line}. 눈에 확 띄지는 않아도 빠지면 바로 티 나는 유형이라고 봅니다.'],['gall','{n} 은근 잘함','{s:이면/면} 어느 팀 가도 주전이지'],['fan','{t}) {n} 올해 칭찬 좀 해 주자','{s}. 묵묵히 제 할 일 다 했어.']],
    mid:[['forum','[평가] {n}, 기대치에 비하면 어떤가요','{line}. 나쁘지는 않은데 한 단계 더 올라갈 줄 알았습니다.'],['gall','{n} 평가 갈리네','{s} 난 그냥 평범하다고 봄'],['sns','{n} 응원하는데 올해는 좀 아쉽다','{s}. 내년엔 다를 거라 믿음.']],
    bad:[['forum','[평가] {n} 부진 원인이 뭘까요','{line}. 몸 상태 문제인지 상대가 분석을 끝낸 건지 궁금합니다.'],['gall','{n} 계속 써야 되냐','{s} 이거 맞음?'],['fan','{t}) {n} 힘내','기록만으로 단정 말고 여기서라도 응원하자. 다시 잘할 거야.']],
    few:[['forum','[평가] {n} 기회를 더 줘야 할까요','{g}경기 {s}. 이걸로 판단하기엔 표본이 작습니다.'],['fan','{t}) {n} 더 보고 싶다','{g}경기는 너무 적잖아ㅠㅠ'],['gall','{n} 왜 안 씀?','감독 생각이 궁금하네']],
    payHigh:[['gall','{n} 연봉 {pay} 맞냐','직전 시즌 {s:인데/인데} 계산기 두드려 봐라'],['forum','[평가] {n} 연봉 {pay}, 적정한가요','직전 시즌 {line}. 이름값이 많이 들어간 금액으로 보입니다.']],
    payLow:[['gall','{n} 연봉 {pay} 실화냐 ㅋㅋ','{s} 찍은 선수를 저 값에 쓰네. 단장 절해라'],['forum','[평가] 리그에서 제일 남는 장사, {n}','직전 시즌 {line}. 연봉은 {pay}입니다. 구단이 웃고 있을 듯합니다.']],
    vet:[['forum','[평가] {age}세 {n}, 언제까지 볼 수 있을까','프로 {yrs}번째 시즌입니다. 통산 {career}. 이 나이에 이만큼 뛰는 선수는 많지 않습니다.'],['fan','{t}) {n} 오래오래 뛰어 줘','벌써 {yrs}년 차래. 통산 {career}까지 왔어ㅠㅠ'],['gall','{n} 은퇴하면 영구 결번 줘야 됨?','통산 {career}. 투표 ㄱㄱ']],
    watch:[['forum','[평가] {ly} {p} 어떻게 보셨나요','{to} {p}, {line}. 다른 팀 팬들 의견도 궁금합니다.'],['fan','{to}) {p} 한 해 기록 모아 봤어','{tx}. 내년에도 건강하게만 뛰자.'],['sns','{p} {ly} {tx}','기록표에서 눈길 가는 선수.']],
    lead:[['forum','[평가] {ly} {lb} 1위 {p}','{to} {p}, {tx}로 {lb} 1위 했습니다. 기록 보고 놀랐네요.'],['gall','{p} {lb} {tx} ㄷㄷ','{ly} 1위 인정한다'],['sns','{p} {lb} 1위','{tx}. 다른 팀 선수지만 박수.']]
  };
  function baseCommunity(o){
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
      var x=r.pick(NICKS[b]);return b==='gall'&&x==='ㅇㅇ'?'ㅇㅇ(10.'+r.int(2,250)+')':b==='sns'?'가상·'+x:x;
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
  // The edition is composed only from saved game facts. Editorial angles never assert an
  // injury, statement, real-world event, rumor source, or precise outcome not in the record.
  var TOPICS={
    transfer:['이적 분석','이적 후 보직 경쟁은 어떻게 달라질까?','전 소속팀과 새 소속팀 모두에 필요한 점은?','이적 결과와 다음 시즌 기여는 분리해 볼 필요가 있다.','새 소속팀에서 기회가 늘어날지는 경기 기록으로 확인할 수 있다.'],
    foreign:['외국인 계약','외국인 구성에서 어느 역할을 맡을까?','남은 등록 자리와 보직의 조화가 관건이다.','계약 사실만으로 성적을 단정하기 어렵다.','같은 보직의 다른 선수들과 출전 기록을 비교해 볼 만하다.'],
    asia:['아시아쿼터','쿼터 구성이 선수단 운영에 어떤 선택지를 줄까?','등록 자원과 실제 경기 기여를 나눠 보는 것이 중요하다.','보직 경쟁 결과는 아직 확정되지 않았다.','후속 선수단 구성을 지켜볼 만하다.'],
    release:['계약 종료','선수단의 빈자리를 어떤 방식으로 채울까?','기록에 없는 계약 종료 사유는 추측하지 않는 편이 낫다.','다음 등록 명단에서 대체 선수 여부를 확인할 수 있다.','계약 종료 전후의 팀 구성을 나누어 볼 만하다.'],
    retire:['은퇴','한 선수의 마지막 시즌을 어떻게 기억할까?','통산 기록이 있다면 정규와 포스트시즌을 구분해 보자.','선수단 세대교체에 어떤 영향을 줄지 궁금하다.','은퇴 후 거취는 저장된 기록에 없으므로 단정하지 않는다.'],
    draft:['신인 지명','즉시전력과 장기 육성 중 어느 쪽에 가까울까?','지명 순위와 첫해 성적은 같지 않다는 점을 기억할 만하다.','등록 이후 출전 기회가 관건이다.','포지션별 기존 전력과 비교해 육성 방향을 생각해 보자.'],
    promotion:['1군 승격','승격 뒤 첫 출전 기회가 어떻게 주어질까?','1군 등록 자체와 기록상의 활약은 구별해야 한다.','수비 포지션 및 보직 경쟁이 관찰 포인트다.','첫 경기보다 여러 경기의 기록을 함께 보는 편이 좋다.'],
    club:['리그 구단 구성','참가 구단 변화를 반영하면 일정 해석이 어떻게 달라질까?','시즌마다 구단 수와 구성의 차이를 고려해야 한다.','과거 시즌과 순위를 직접 비교할 때 참가 범위를 먼저 확인하자.','후속 시즌 명단도 별도로 확인할 만하다.'],
    pitcher:['투수 명단','구종이나 구위 외에 보직 적합성은 어떻게 판단할까?','선발과 구원에서 요구되는 역할은 서로 다르다.','게임 설정 능력과 시즌 실제 성적은 같지 않다.','투구 이닝, 볼넷, 탈삼진 등 결과가 쌓이면 평가를 보완할 수 있다.'],
    hitter:['야수 명단','타격 능력과 수비 포지션의 조합을 어떻게 볼까?','라인업에서 어떤 타순이나 역할이 어울릴지 토론할 만하다.','게임 내 능력치만으로 시즌 기록을 예상하면 오차가 생길 수 있다.','출루와 장타, 수비 보직을 각각 확인해 보자.'],
    prospect:['육성 명단','첫해 기대보다 장기적인 경험 축적이 중요할까?','현재 육성 명단과 1군 등판 여부는 구분해야 한다.','강점 하나를 다듬을지 여러 약점을 보완할지 궁금하다.','승격 기록이 생기면 그때 평가를 갱신하는 편이 좋다.'],
    depth:['선수단 뎁스','등록 인원과 실제 포지션별 대체 자원은 다를 수 있다.','투수와 야수 배분을 보직 경쟁 관점에서 살펴볼 만하다.','특정 포지션이 부족하다는 판단에는 명단과 실제 기용을 함께 봐야 한다.','다음 이적과 승격으로 구성이 바뀔지 지켜보자.'],
    standings:['순위표','승패와 승률을 함께 보면 팀의 위치를 더 정확히 이해할 수 있다.','시즌 중 순위는 남은 일정에 따라 달라질 수 있다.','경기 수 차이를 고려하지 않은 단순 순위 비교는 주의할 만하다.','정규시즌 순위와 포스트시즌 결과는 서로 다르다.'],
    leader:['개인 타이틀','부문별 1위가 다른 지표에서도 우위인지 확인할 만하다.','이 기록의 가치와 팀 성적은 별도로 해석할 필요가 있다.','규정타석·이닝 조건이 지표 비교에 어떤 영향을 주는지 보자.','부문별 기록을 한 지표로 통합하지 말고 나누어 평가해 보자.'],
    statPitch:['투구 기록','평균자책점과 승패의 차이를 어떻게 평가할까?','이닝과 탈삼진의 관계를 함께 볼 만하다.','선발·구원 등 보직에 따라 같은 기록의 의미도 달라진다.','시즌 종료 전에는 현재 기록을 최종 성적으로 보지 않도록 하자.'],
    statBat:['타격 기록','타율과 OPS 중 어느 지표를 더 중요하게 볼까?','장타와 출루의 조합이 타선의 역할을 보여 줄 수 있다.','타점과 득점은 팀의 타선 구성에도 영향을 받는다.','규정타석과 경기 수에 따라 평가가 달라질 수 있다.'],
    ownSeason:['내 선수 시즌 결산','이번 시즌과 앞선 시즌에서 달라진 기록은 무엇일까?','팀 성적과 개인 성적을 구분해 볼 만하다.','다음 시즌에는 어떤 부분을 먼저 보완할까?','통산 기록과 한 시즌 기록을 나누어 바라보자.'],
    ownLive:['내 선수 시즌 중간 점검','현재 기록을 최종 성적처럼 보지 않는 것이 중요하다.','남은 경기에서 출전 기회가 늘어나면 어떤 지표가 달라질까?','직전 시즌과 비교할 때 아직 경기 수 차이가 있는지 살펴보자.','상승세와 일시적인 기복을 구분하려면 더 많은 경기가 필요하다.'],
    ownContract:['계약·연봉','연봉과 직전 성적을 함께 보자.','계약 기간이 저장된 경우에만 장기 약속을 판단할 수 있다.','연봉과 성적 기대를 동일한 기준으로 볼 필요가 있다.','향후 계약 여부나 보상 대상은 아직 확인되지 않았다.'],
    honor:['시즌 시상','후보 평가 기준과 실제 수상 기록을 구분해 보자.','개인 타이틀과 팀 성적을 묶어 평가하지 않는 것도 한 방법이다.','다음 시즌에도 같은 지표가 유지될지는 미지수다.','수상 기준이 다른 리그의 상은 직접 비교하기 어렵다.'],
    champion:['우승 결산','정규시즌 순위와 우승 결과가 같은 의미는 아니다.','포스트시즌 성적이 있다면 정규 기록과 나누어 살펴보자.','다음 시즌에도 같은 선수단이 유지될지는 단정할 수 없다.','우승 기록에서 개인 기여는 별도 경기 기록으로 확인해 보자.'],
    milestone:['통산 기록','장기 누적 기록과 한 시즌 최고치를 서로 구분하자.','같은 수치라도 출전 경기와 커리어 길이에 따라 의미가 달라질 수 있다.','앞선 시즌과 누적 기록을 대조해 실제 기준 통과를 확인할 만하다.','다음 기록까지 남은 경기나 기간은 추정일 수밖에 없다.'],
    ownMove:['내 선수 소속 변화','이적 직전 기록과 새 팀의 상황을 비교해 볼 만하다.','같은 보직이라도 타순과 기용 방식에 따라 기회가 달라질 수 있다.','이동 기록만으로 구단의 의도를 단정하지 않는 편이 좋다.','새 시즌이 진행되면 실제 출전 기록에서 변화를 확인할 수 있다.'],
    ownDraft:['프로 데뷔','신인이 시즌 초 얻을 수 있는 경험은 어떤 것일까?','능력치와 실제 1군 성적은 별개의 결과다.','포지션과 보직 선택에 따라 성장 기회가 달라질 수 있다.','첫 시즌은 기록이 충분히 쌓인 뒤 평가하는 편이 좋다.']
  };
  // Short fan-native formulations, preserving the same four substantive lenses.
  var POST_ANGLES={
    transfer:['새 팀에서 얼마나 기회 받으려나?','보낸 팀은 빈자리 누가 메울까','이적은 했고 이제 성적이 관건이지','같은 포지션 경쟁 어떻게 될지 궁금'],
    foreign:['이 선수 보직 어떻게 가져갈 것 같음?','외인 구성 전체로 보면 어때?','영입 자체보다 실전에서 봐야지','비슷한 보직 외인 기록도 비교해 보자'],
    asia:['아시아쿼터 카드 이렇게 쓰는 거 괜찮나?','등록이랑 실제 기용은 다를 수도 있음','자리 경쟁 누가 이길지 모르겠네','다음 명단까지 보고 싶음'],
    release:['빈자리 새로 채울까, 내부에서 메울까?','왜 나갔는지는 나온 게 없음','대체 선수 누가 될지 궁금','명단 전후 비교해 보면 어떨까'],
    retire:['마지막 시즌까지 기억해 두고 싶다','통산이랑 가을야구 기록도 따로 보고 싶음','다음 세대는 누가 자리 잡을까','은퇴 이후 거취는 아직 모르겠음'],
    draft:['바로 1군? 아니면 몇 년 키워야 할까','지명 순위만으로 알기는 어렵지','첫 1군 출전 언제 할지 궁금','같은 포지션 누가 있는지가 중요해 보임'],
    promotion:['첫 출전 언제 하려나','등록은 했으니 이제 경기만 남았네','같은 자리 경쟁 꽤 볼만할 듯','몇 경기 더 보면 감 올 듯'],
    club:['구단 구성 바뀌면 일정도 다를 텐데','팀 수부터 다르니 순위 비교 조심','이전 시즌이랑 같은 기준으로 볼 수 있을까','다음 시즌 명단도 궁금'],
    pitcher:['이 선수 구위랑 제구 중 뭐 더 좋아 보임?','선발로 쓸까 불펜으로 쓸까','능력치랑 경기 성적 일치할지 궁금','이닝이랑 삼진도 보고 싶음'],
    hitter:['타격보다 수비 자리부터 눈에 들어옴','몇 번 타순이 어울릴까?','스탯만큼 성적 나올지 궁금','출루형인지 장타형인지 보고 싶음'],
    prospect:['지금 당장보다 내년이 더 궁금','육성 명단인데 첫 승격 언제 할까','한 가지 강점부터 키우는 게 좋지 않을까','1군 올라오면 기록 다시 보려고'],
    depth:['등록은 많아도 실제 쓸 선수는 다를 수 있지','투수랑 야수 밸런스 어떻게 봄?','포지션별 백업도 궁금','이적 시장 끝나면 명단 다시 봐야지'],
    standings:['승패만 봐도 시즌 흐름 보이네','남은 경기 꽤 중요하겠다','경기 수 차이도 체크해야 함','순위랑 가을야구는 또 별개지'],
    leader:['이 부문 1위인데 다른 기록은 어때?','개인 기록이랑 팀 성적은 또 다르지','규정 충족한 순위인지 궁금','한 지표로 선수 전부 평가하기는 어렵지'],
    statPitch:['ERA랑 승패 중 뭐 더 중요하게 봄?','이닝 대비 삼진 괜찮아 보임?','선발이랑 불펜은 따로 봐야지','아직 시즌 안 끝났으면 더 두고 봐야 함'],
    statBat:['타율이냐 OPS냐 너네는 뭐 봄?','출루랑 장타 중 강점이 뭘까','타점은 타선 영향도 있지','규정타석 채웠는지도 보고 싶음'],
    ownSeason:['작년이랑 뭐가 제일 달라졌을까','팀 성적 빼고 개인만 평가하면 몇 점?','내년 보완할 거 하나 고르자면','통산 흐름도 한 번 보고 싶다'],
    ownLive:['지금 페이스 시즌 끝까지 갈까','남은 경기에서 제일 기대하는 지표는?','작년이랑 아직 경기 수가 다르니까','몇 경기 더 보고 판단하고 싶음'],
    ownContract:['직전 성적 생각하면 금액 어때?','계약 기간도 중요하다고 봄','연봉값 할 수 있을까','다음 계약은 성적 나오고 얘기하자'],
    honor:['이 상 받을 만했다고 봄?','팀 성적 빼고 보면 어떤 평가야','내년에도 이 부문 잘할까','다른 리그 상이랑 바로 비교하긴 어렵지'],
    champion:['정규 순위랑 우승은 묘하게 다르지','가을야구 기록도 따로 보고 싶다','내년에도 멤버 유지될까?','우승에 개인 기여가 어느 정도였나 궁금'],
    milestone:['통산 숫자 쌓이는 거 좋다','뛴 시즌 수 생각하면 어때?','기록 넘긴 시점 비교해 보고 싶음','다음 큰 기록까지 얼마나 걸릴까'],
    ownMove:['새 팀 가면 직전 성적이 이어질까','같은 포지션도 기용은 다르잖아','이적 이유까지는 모르지','새 시즌 출전 시간부터 보고 싶음'],
    ownDraft:['첫 시즌 뭐부터 기대해야 함?','스탯 좋아도 실전은 까봐야 알지','포지션 선택이 성장에 영향 줄까','첫해 성적은 시즌 끝에 보자']
  };
  // The forms alter editorial purpose and layout, not just adjective or emoji.
  var ARTICLE_FORMS=[
    ['기록 브리핑','{subject}, {topic} 한눈에 보기','게임 기록으로 확인된 내용부터 정리했다.','이번 기록의 관찰 포인트는 다음과 같다.'],
    ['선수 초점','{subject}에 주목하는 이유 · {topic}','시즌 자료에서 확인할 수 있는 지점은 다음과 같다.','이 기록을 선수 관점에서 해석하면 질문이 남는다.'],
    ['숫자 읽기','{subject} {topic}, 숫자와 의미 구분하기','먼저 현재 자료에서 확인되는 범위를 짚었다.','수치나 명단만으로 보이지 않는 부분은 별도 확인이 필요하다.'],
    ['전술 관점','{subject} {topic}, 경기 운영에 던지는 질문','기용과 역할을 판단하려면 현재 정보부터 살펴야 한다.','감독의 실제 결정은 기록에 나타난 뒤 평가할 수 있다.'],
    ['시즌 전망','{subject} {topic}, 다음 일정에서 볼 점','현재까지의 기록은 향후 결과를 보장하지 않는다.','앞으로 관찰할 지점을 정리했다.'],
    ['데이터 검증','{subject} {topic}: 기록 다시 보기','이 시즌 자료에 잡힌 기록이다.','기록을 해석할 때 살펴볼 지점이다.'],
    ['문답','{subject} {topic} 궁금증 정리','무엇이 확인됐나?','다음 기록을 볼 때 어떤 점이 중요할까?'],
    ['기록 해설','{subject} {topic} 해설','기록을 읽을 때 먼저 확인할 기준이다.','결과에 대한 판단은 이 질문과 함께 살펴볼 만하다.'],
    ['비교 메모','{subject} {topic}, 어떤 기준으로 비교할까','현재 확인 가능한 비교 기준을 모았다.','다른 시즌과 비교하기 전 고려할 점이다.'],
    ['체크포인트','{subject} {topic} 체크리스트','현재 데이터에 포함되는 내용이다.','다른 결과가 확인되면 이 항목을 다시 살펴볼 수 있다.'],
    ['요약과 쟁점','{subject} {topic}: 핵심과 쟁점','이 게임에서 확인된 핵심이다.','기록을 넘어서 추론하게 되는 부분은 질문으로 남겼다.'],
    ['팬 가이드','{subject} {topic} 팬이 볼 만한 포인트','이 시즌 데이터로 현재 상황부터 이해해 보자.','관전이나 기록 확인에서 참고할 만한 질문이다.']
  ];
  var LENS_END=[
    ['표본','한 경기 또는 적은 표본만으로 결과를 일반화하지 않는다.'],
    ['근거','추가 판단은 이후에 저장되는 실제 경기기록에 맡긴다.'],
    ['시점','다른 시즌에 읽을 때는 해당 시즌 자료와 나눠 본다.'],
    ['해석','이 문단은 기록 해석이며 확인된 경기 결과를 새로 추가한 것이 아니다.'],
    ['범위','현재 세이브가 제공하는 범위 밖의 정보는 다루지 않는다.'],
    ['비교','성격이 다른 지표는 같은 순위를 의미하지 않는다.'],
    ['조건','새로 확인되는 정보가 있다면 평가 기준도 달라질 수 있다.'],
    ['관찰','다음 경기나 명단 변화에서 실제로 드러나는 내용을 확인한다.']
  ];
  var THREAD_FORMS=[
    ['poll','{subject} {topic}, 어느 쪽 의견임?','둘 다 가능하다고 봄. {angle}','하나만 고른다면?'],
    ['question','{subject} 관련해서 궁금한 점','{angle}','다른 팬들은 어떻게 생각함?'],
    ['numbers','{subject} 기록표 같이 봅시다','확인한 게임 기록: {evidence}','{angle}'],
    ['counter','{subject} 평가 한쪽으로만 보는 건 아니지','{angle}','결론을 미리 정하는 건 아닌 것 같음.'],
    ['tactics','{subject} 운영 관점 토론','{angle}','실제 기용 기록 나오면 다시 보자.'],
    ['season','{subject} 이번 시즌 체크해 볼 점','{evidence}','{angle}'],
    ['compare','{subject} 비교할 때 뭘 봐야 함?','{angle}','다른 기록이 나오면 같이 대조하고 싶음.'],
    ['watch','{subject} 지켜볼 사람 모여','{evidence}','{angle}'],
    ['debate','[토론] {subject} {topic}','{angle}','다른 근거도 있으면 적어 주세요.'],
    ['note','{subject} 관심 목록에 추가','{evidence}','{angle}'],
    ['caution','{subject} 한쪽 평가만 하지 말고','{angle}','다른 생각도 궁금함.'],
    ['summary','{subject} 오늘의 기록 정리','{evidence}','{angle}'],
    ['short','{subject} 이거 어떻게 봄','{angle}',''],
    ['whatif','가정 토론: {subject} 어떻게 쓸까','{angle}','너라면 어떤 선택을 할 것 같아?'],
    ['fan','{subject} 응원하는 입장에서','{angle}','앞으로도 기록 살펴보려고 함.'],
    ['long','{subject} {topic} 짚고 가는 글','{evidence}','{angle} 다른 의견도 궁금합니다.']
  ];
  var VOICES={
    sns:['이건 저장해 둬야지.','다들 어땠는지 궁금','나중에 다시 보려고 메모.','짧게 의견 받음.'],
    forum:['관련 기록 있으면 댓글 부탁드립니다.','반대 의견도 환영합니다.','다른 팀 팬 의견도 궁금하네요.','다른 기준이 있으면 설명 부탁드립니다.'],
    fan:['좋은 쪽으로 봐 주고 싶음.','응원하면서 지켜보자!','다른 팬 의견도 궁금해.','올해도 같이 응원하자.'],
    gall:['기록창 한참 들여다봤네','너네는 어케 봄','반박 가능','시즌 끝나고 이 글 다시 보자 ㅋㅋ']
  };
  // Reactions represent genuinely different conversational jobs (verification, rebuttal,
  // comparison, coaching, empathy, arithmetic, humor...), with independent follow-up clauses.
  var REACTIONS={
    evidence:['기록표부터 확인해 봅시다','본문 근거는 어디까지임?','수치 모아 놓으니 보기 편하네','숫자부터 다시 확인해 봄'],
    agree:['난 비슷하게 생각함','이 관점은 설득력 있네요','이 부분은 나도 동의','오 그렇게 볼 수도 있겠다'],
    dissent:['그 해석에는 동의 못 함','반대로 보는 의견도 있을 것 같네요','다른 기준으로 보면 달라질 수 있음','너무 한쪽으로 보는 거 아님?'],
    nuance:['둘 중 하나로 단정하기 어렵지','장점과 한계가 같이 있는 듯','상황에 따라 다르게 볼 필요가 있음','기록이 조금 더 쌓여야 할 것 같아요'],
    sample:['표본부터 더 보자','몇 경기 뛴 건지도 봐야지','한 시즌만 보고 단정하지 말자','아직 기록이 충분한지 확인 필요'],
    timing:['다음 시즌까지 봐야죠','지금보다 나중에 비교하면 좋겠다','다음 기록 갱신 때 다시 오겠음','지금 결론 내리기엔 빠른 듯'],
    compare:['같은 조건에서 비교하고 싶다','다른 시즌 기록과 대조해 보자','비슷한 보직 선수끼리 보는 게 낫지','다른 측정 기준도 있으면 좋겠음'],
    tactics:['기용에 따라 달라질 수도 있죠','라인업이나 보직도 같이 봐야 함','이런 상황이면 전술 선택이 중요하지','감독 운영 관점으로 보는 것도 재밌겠음'],
    depth:['등록 인원 말고 실제 출전도 봐야 함','대체 자원이 있는지도 궁금하다','선수단 구성과 따로 볼 순 없지','그 자리 경쟁 꽤 치열하겠는데'],
    economics:['연봉 대비 성적도 별개 기준임','비용만 보고 결정할 문제는 아닌 듯','연봉은 연봉이고 성적은 성적이지','구단 예산까지 비교하면 흥미롭겠다'],
    arithmetic:['숫자 계산 확인하러 왔습니다','합계와 비율은 나눠 봐야지','누적 수치만 보면 착각할 수 있음','경기당 기준도 같이 써 주면 좋겠다'],
    context:['시즌마다 조건이 다르니까','가을야구는 또 다른 얘기지','같은 역할끼리 구분해서 봐야겠음','팀 사정도 같이 생각해야죠'],
    question:['이 부분 좀 더 설명 가능?','어느 기준을 먼저 보면 돼?','이외에 보는 지표가 있나요?','다음에 어떤 자료를 보지?'],
    clarification:['본문은 결과 확인과 의견을 나눈 거죠?','아직 시즌 끝난 건 아니잖아','이번 시즌 기준 맞지?','오 이건 보는 사람마다 다르겠다'],
    patience:['천천히 지켜보자','아직 기회는 남았잖아','기록 변화 나올 때까지 판단 보류','오래 봐야 알지'],
    encouragement:['건강하게 뛰고 좋은 기록 남기길','응원은 계속합니다','앞으로 좋은 결과 있었으면','내 팀 아니어도 박수 쳐 주고 싶다'],
    fanjoy:['기록 보는 재미가 있네','이 맛에 시즌 기록 확인함','괜히 내가 더 기분 좋아짐','야구 이야기 나누는 거 좋다'],
    concern:['조금 걱정은 되는데 아직 모름','기대가 크면 아쉬움도 크지','성급하게 비난은 말자','부담 없이 기회 잘 잡았으면'],
    memory:['나중에 비교하려고 이 글 저장','이 시점 기록 기억해 둬야겠다','시즌 끝나고 다시 읽고 싶네','계속 변화 기록 남겨 주세요'],
    correction:['기록표에 이 숫자 있네','그건 너무 멀리 간 해석 같음','그건 아직 모르지','일단 결과부터 기다려 보자'],
    curiosity:['이후 명단 업데이트 궁금하다','다른 팀 팬들은 어떻게 보는지 궁금','생각 못했던 관점인데 더 알고 싶음','다음 시즌 비교가 기대되네요'],
    disbelief:['어 잠깐 다시 읽어봄','처음엔 다르게 생각했음','숫자 보니까 의외네','생각보다 판단이 어렵네'],
    gratitude:['정리 고마워요','자료 잘 봤습니다','이런 글 좋다','기록 모아줘서 감사합니다'],
    humor:['나만 기록 구경하다가 시간 다 씀?','계산기 들고 왔다가 야구 얘기만 보는 중','기록 창 열어놓고 라면 불었다','팀 생각하다가 밥 식었네'],
    outsider:['다른 팀 팬인데 지나가다 봄','중립 입장에서 보면 양쪽 이해됨','타팀이라 조심스럽지만 흥미롭네','완전히 다른 팀인데 기록은 궁금했음'],
    reminder:['승패는 계속 달라질 수 있음','추가 자료 나오면 판단하자','기록만으로 인격 평가하지 말자','다음 경기 일단 기다리는 중'],
    status:['나중에 기록 다시 보러 올게','순위표 쭉 보는 재미가 있음','이 기록은 보관할 만하네요','현재 명단 기준이면 이해함'],
    vote:['나는 첫 번째 쪽','한 표 던지고 갑니다','둘 다 일리 있어 중립','아직 선택 유보'],
    weird:['오늘 냉장고에 귤 있나 확인하러 감','방금 키보드에서 과자 부스러기 나왔다','근데 다들 양말 짝 맞춰 신음?','책상 위 종이컵이 혼자 굴러갔음','나는 지금 고무오리 생각 중','갑자기 식물 물 줄 시간이네']
  };
  Object.assign(REACTIONS,{
    scouting:['능력치만 보고 판단하는 건 위험함','선수 특성을 경기에서 확인해 보고 싶다','강점과 약점을 따로 봐야죠','현재 명단에서 어떤 역할을 맡을지 궁금'],
    fielding:['수비 포지션도 중요한 기준이지','타격이랑 수비는 나눠 봐야 함','보직이 다른 야수를 한 기준으로 비교하기 어렵다','수비 기록도 확인할 수 있으면 좋겠네요'],
    pitching:['보직 따라 투구 결과 의미가 다름','선발과 불펜을 똑같이 보진 말자','제구나 구위는 실제 기록과 대조해야 함','이닝과 탈삼진도 같이 보고 싶다'],
    batting:['출루와 장타를 같이 보는 편','타율만 보고 평가하면 놓치는 부분 있죠','타점은 앞선 타자 영향도 크다고 봄','타순별 역할도 고려해야 한다고 생각'],
    youth:['신인한테 당장 완성형 기대할 필요는 없지','기회를 충분히 줄지도 궁금','육성 명단과 1군 출전은 구분하자','성장 기록이 쌓이면 다시 봐야겠네요'],
    rosterchange:['옮긴 뒤 두 팀 명단 변화를 보고 싶음','트레이드인지 FA인지도 중요하지','이적 후 라인업 짜 보는 중','비시즌 끝날 때 누구 남는지 확인하자'],
    careerlength:['누적이 긴 커리어일수록 기록 의미가 다르지','전성기 시즌과 통산 수치를 따로 보면 좋음','오래 뛰어 준 선수는 기억하고 싶다','장기 커리어는 몇 년치 기록 같이 봐야지'],
    eligibility:['규정 채웠는지가 중요하지','기준이 다른 기록끼리 비교하면 안 됨','규정 기준 궁금하네','적은 출전 기록은 인정하되 순위 해석은 별개'],
    postseason:['가을야구와 정규는 구분해서 적어야지','우승이 개인 모든 지표를 설명하진 않음','포스트시즌 기록 있으면 같이 보기 좋겠다','결승 결과와 시즌 전체 평가는 다르죠'],
    affordability:['연봉 총액만 보고 평가하기는 이른 듯','과거 성적과 앞으로의 기여를 나눠 생각해야죠','몇 년 계약인지도 궁금하네','선수 활용도나 보직 조건도 중요한 것 같음'],
    workload:['출전량에 따른 결과 차이가 궁금하네요','경기 수가 같을 때 비교하면 좋겠음','무리하지 않고 시즌 끝내길','몸 관리 잘하면서 시즌 끝내길'],
    leaguecontext:['리그 규모와 참가 팀 확인해야 함','다른 리그 기록은 환경 차이도 고려하자','정규 일정이 같지 않으면 경기 수 기준부터','순위표 한 줄만으로 팀 강약 단정하기 어려움'],
    ranking:['상위권 기록도 상세 지표로 나눠 보자','동률이나 규정 요건도 체크할 필요 있음','순위보다 실제 차이가 어느 정도인지 궁금','기록표가 갱신되면 다시 비교하는 게 좋겠다'],
    award:['수상 결과와 내 기준은 다를 수 있음','타이틀마다 평가 기준 다른 점 감안해야지','다른 부문 기록도 함께 살펴볼 만함','일단 수상은 축하하고 싶음'],
    development:['장기 성장 폭은 여러 시즌 비교가 필요','잠재력과 지금 성적은 다른 개념','한 기술부터 다듬는 방향도 괜찮지 않을까','어떤 포지션에서 기회가 생길지 관심 있음'],
    metaform:['기록실이랑 같이 열어 놓고 보는 중','다른 지표도 좀 찾아봐야겠네','아예 시즌별로 묶어서 정리해 줬으면','전후 기록 차이까지 보여주면 이해 잘 되겠다']
  });
  var REACTION_TOPIC={
    scouting:['pitcher','hitter','prospect','draft','promotion','ownDraft'],fielding:['hitter','statBat','depth','prospect','draft'],pitching:['pitcher','statPitch','depth','leader'],batting:['hitter','statBat','leader'],youth:['draft','prospect','promotion','ownDraft'],rosterchange:['transfer','ownMove','release','foreign','asia','club'],careerlength:['retire','milestone','ownSeason'],eligibility:['leader','statPitch','statBat','ownLive','ownSeason'],postseason:['champion','ownSeason','honor'],affordability:['ownContract','transfer','foreign','asia'],workload:['pitcher','hitter','statPitch','statBat','ownSeason','ownLive','leader'],leaguecontext:['club','standings','depth','leader','ownSeason'],ranking:['standings','leader','statPitch','statBat','ownSeason','ownLive'],award:['honor','champion','leader'],development:['draft','prospect','promotion','ownDraft','ownLive','pitcher','hitter'],metaform:null
  };
  var REPLY_END=['','｜다음 경기 기록도 봐야지.','｜기록실 열어 봤음.','｜다른 의견도 듣고 싶음.','｜난 이렇게 봄.','｜단정은 아직 어려움.','｜작년 기록도 궁금.','｜시즌 끝에 다시 보자.'];
  var EMOJI={agree:['👍','🙌','👏','👌','✅','💯','🤝'],dissent:['🤔','🧐','🙅','😕','❓','🫤'],joy:['⚾','🎉','🥳','😆','🔥','😍','💙','❤️','💚','💛','🧡','💜','🖤','🤍','⭐','🏆','🙌','👏','💪','🫶'],concern:['🥲','😮‍💨','😅','😬','🙏','😔','🫠','🤞','🫡'],data:['📊','📈','📉','📝','🔎','🧮','📌','👀','📚','💡','🗂️','⏳','📍'],humor:['🤣','😂','😹','🤭','🙃','🫨','🍜','🍿','🥤'],weird:['🦆','🪿','🦦','🐌','🦖','🦥','🦑','🦷','🗿','🧦','🪑','🧃','🥔','🍋','🧅','🫛','🪴','🧸','🪩','🫧','🛸','🚪','🧊','🦩','🧇','🛹']};
  var NICK_HEAD=['볼끝','덕아웃','기록표','파울라인','베이스','백넷','응원석','야구노트','글러브','우중전','전광판','마운드','데이터','연장','슬라이더','라인업','대기타석','풀카운트','외야잔디','원정석','빠른공','투구표','수비일지','시즌권','좌익폴대','주루선','경기일력','콜드브루'];
  var NICK_TAIL=['메모','연구중','구경꾼','관전러','정리반','새벽반','오후반','수집가','한표','기록실','산책자','일기','탐구자','분석중','보급반','노트','조용히','동호인','기다림','다시보기','돋보기','페이지','비교표','직관파'];
  function safe(s,limit){return typeof s==='string'?s.replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'').trim().slice(0,limit||200):'';}
  function uniq(xs){return Array.from(new Set((xs||[]).filter(Boolean)));}
  function topicFor(n){var l=n.label||'';return l.indexOf('아시아')>=0?'asia':l.indexOf('외국인')>=0?'foreign':l.indexOf('은퇴')>=0?'retire':l.indexOf('방출')>=0||l.indexOf('종료')>=0?'release':n.category==='draft'?'draft':l.indexOf('승격')>=0?'promotion':n.category==='own'?(l.indexOf('결산')>=0?'ownSeason':l.indexOf('입단')>=0?'ownDraft':'ownMove'):n.category==='move'?'transfer':'club';}
  function factCatalog(o){
    var f=facts(o),out=[],seen=new Set(),snap=o.snapshot||o.current||null,clubs=o.clubs||[],year=o.year==null?o.seasonNo+'번째 시즌':o.year+'시즌';
    function teamNames(ids,names){return uniq((ids||[]).map(function(id){return o.teamName(id)||id;}).concat(names||[]));}
    function put(k,topic,subject,evidence,ids,teamIds,extra){
      subject=safe(subject,100);evidence=safe(evidence,420);if(!subject||!evidence||!TOPICS[topic]||seen.has(k))return;
      seen.add(k);var x=Object.assign({key:k,topic:topic,subject:subject,evidence:evidence,ids:uniq(ids),teamIds:uniq(teamIds),teamNames:teamNames(teamIds),source:'이 세이브의 게임 기록',year:year,own:false,priority:20},extra||{});out.push(x);
    }
    (o.notices||[]).forEach(function(n){var topic=topicFor(n);put('notice-'+n.id,topic,n.playerName||n.title,[n.title,n.body].filter(Boolean).join(' · '),[n.playerId],n.teamIds,{source:n.source||'게임 명단',own:n.category==='own',priority:n.priority||40});});
    if(f.wrap){put('own-wrap','ownSeason',f.name,f.wrapTeam+' · '+f.sum.line,['me'],[f.wrap.team],{teamNames:[f.wrapTeam],own:true,priority:390,details:f.sum.table});if(f.wrap.champ)put('own-champ','champion',f.wrapTeam,f.wrapTeam+' 시즌 우승 · '+f.name+' '+f.sum.line,['me'],[f.wrap.team],{own:true,priority:400});f.titles.concat(f.honors).forEach(function(a,i){put('own-honor-'+i,'honor',f.name,a+' · '+f.sum.line,['me'],[f.wrap.team],{own:true,priority:380});});f.marks.forEach(function(m,i){put('own-mark-'+i,'milestone',f.name,'통산 '+m.n+' '+m.label+' 돌파 · 누적 '+m.total,['me'],[f.wrap.team],{own:true,priority:375});});}
    if(f.live)put('own-live','ownLive',f.name,f.team+' · '+f.live.games+'경기 · '+f.live.line,['me'],[f.teamId],{own:true,priority:410,details:f.live.table});
    if(n0(f.salary)>0)put('own-pay','ownContract',f.name,'연봉 '+o.money(f.salary)+(n0(f.lastPay)>0?' · 이전 '+o.money(f.lastPay):'')+(f.contract&&n0(f.contract.years)>0?' · 계약 '+f.contract.years+'년':''),['me'],[f.teamId],{own:true,priority:340});
    if(f.how&&f.team)put('own-move',f.how==='draft'?'ownDraft':'ownMove',f.name,[f.from,f.team].filter(Boolean).join(' → '),['me'],[f.teamId],{own:true,priority:360});
    var allStats=(o.leaguePlayers||[]).concat(o.watch||[]);allStats.forEach(function(x,i){if(!x||x.me||!x.name||!x.line)return;var teamId=x.teamId||(clubs.find(function(c){return c.name===x.team||c.id===x.team;})||{}).id;put('stats-'+(x.id||x.name)+'-'+(x.side||''),x.side==='P'||/^평균자책점/.test(x.line)?'statPitch':'statBat',x.name,x.line,x.ids||[x.id],[teamId],{teamNames:teamNames([teamId],[x.team]),priority:60+(o.follow&&(x.ids||[x.id]).some(o.follow)?100:0),details:x.table});});
    if(o.leaders)(o.leaders.items||[]).forEach(function(x){put('leader-'+x.key,'leader',x.name,x.team+' · '+x.label+' '+x.text+' · 1위',x.me?['me']:x.ids,[(clubs.find(function(c){return c.name===x.team;})||{}).id],{teamNames:[x.team],own:!!x.me,priority:160});});
    if(snap){
      var ps=(snap.players||[]),pros=(snap.prospects||[]),seenRoster=new Set(),posLabels={C:'포수', '1B':'1루수','2B':'2루수','3B':'3루수',SS:'유격수',LF:'좌익수',CF:'중견수',RF:'우익수',DH:'지명타자'};
      ps.concat(pros).forEach(function(q){if(!q||!validId(q.id)||seenRoster.has(q.id)||!name(q))return;seenRoster.add(q.id);var development=pros.indexOf(q)>=0&&ps.indexOf(q)<0,role=q.isP?(q.role==='SP'?'선발투수':q.role==='RP'?'구원투수':'투수'):(posLabels[q.pos]||'야수'),team=o.teamName(q.club)||q.club||'',e=[team,development?'육성 명단':'시즌 선수단 명단',role];if(Number.isFinite(q.age))e.push(q.age+'세');var stats=q.isP?[[q.control,'제구'],[q.stuff,'구위']]:[[q.contact,'컨택'],[q.power,'파워']];stats.forEach(function(s){if(Number.isFinite(s[0]))e.push('게임 능력치 '+s[1]+' '+Math.round(s[0]));});put('roster-'+q.id,development?'prospect':q.isP?'pitcher':'hitter',name(q),e.filter(Boolean).join(' · '),[q.id],[q.club],{source:'선택 시즌 게임 명단 · 능력치는 게임 설정',priority:q.club===f.teamId?85:30});});
      clubs.forEach(function(c){var mine=ps.filter(function(q){return q.club===c.id;}),young=pros.filter(function(q){return q.club===c.id;});if(!mine.length&&!young.length)return;var pitching=mine.filter(function(q){return q.isP;}).length;put('depth-'+c.id,'depth',c.name,'등록 명단 '+mine.length+'명 · 투수 '+pitching+'명 · 야수 '+(mine.length-pitching)+'명 · 육성 '+young.length+'명',[],[c.id],{source:'게임 선수단 명단',priority:c.id===f.teamId?180:65});});
    }
    (o.liveTeamRows||[]).forEach(function(t,i){var id=t.teamId||t.team||t.id,label=o.teamName(id)||t.name;if(!label||!Number.isFinite(t.w)||!Number.isFinite(t.l)||t.w+t.l<=0)return;put('standings-'+id,'standings',label,(Number.isInteger(t.rank)&&t.rank>0?t.rank+'위 · ':'')+t.w+'승 '+(n0(t.d)?t.d+'무 ':'')+t.l+'패',[],[id],{priority:id===f.teamId?200:90,source:'세이브 리그 순위표'});});
    return out;
  }
  function virtualNick(board,r,i){var suffix=String(r.int(1,999)).padStart(3,'0');return board==='fan'?'가상 팬 '+suffix+'-'+i:board==='gall'?'가상 ㅇㅇ('+suffix+'-'+i+')':'시뮬 '+r.pick(NICK_HEAD)+r.pick(NICK_TAIL)+' '+suffix;}
  function emojiFor(kind,r){var family=kind==='weird'?'weird':['agree','gratitude','status'].includes(kind)?'agree':['dissent','clarification','question','correction','vote'].includes(kind)?'dissent':['encouragement','fanjoy','patience'].includes(kind)?'joy':['concern','disbelief','nuance','timing'].includes(kind)?'concern':['humor','outsider'].includes(kind)?'humor':'data';return r.pick(EMOJI[family]);}
  var COMMENT_REGISTERS={sns:['','근데 ','이건 ','잠깐 ','나도 '],forum:['','제 생각에는 ','오히려 ','한편으로는 ','그래도 '],fan:['','난 ','그래도 ','우리 그냥 ','개인적으로 '],gall:['','근데 ','솔직히 ','아니 ','의외로 ']};
  var REPLY_INTRO=['','위 댓글 읽어 보니까 ','그 관점도 이해하지만 ','같은 질문인 듯. ','본문과 비교하면 '];
  function generatedComments(o,f,post,r){
    var family=Object.keys(REACTIONS).filter(function(k){return k!=='weird'&&(!REACTION_TOPIC[k]||REACTION_TOPIC[k].includes(f.topic))&&(k!=='economics'||f.topic==='ownContract'||f.topic==='foreign'||f.topic==='asia'||f.topic==='transfer')&&(k!=='depth'||['transfer','foreign','asia','release','draft','pitcher','hitter','promotion','depth','prospect'].includes(f.topic));}),used=new Set(),n=r.int(4,10),out=[];
    for(var i=0;i<n;i++){
      var parent=i>0&&out.length&&r.chance(.28)?r.pick(out.filter(function(c){return !c.replyTo;})):null,replyTo=parent?parent.id:null;
      var roleFamilies=parent?['agree','dissent','nuance','clarification','correction','question','gratitude','compare']:family;
      var open=roleFamilies.filter(function(k){return !used.has(k);});if(!open.length)open=family.filter(function(k){return !used.has(k);});
      var kind=i===0?r.pick(['evidence','question','agree','nuance']):r.chance(.035)?'weird':r.pick(open),phrase=r.int(0,REACTIONS[kind].length-1),line=REACTIONS[kind][phrase].trim(),emoji=r.chance(kind==='weird'?.7:.30)?emojiFor(kind,r):'';
      used.add(kind);var contextAngle=0,ending=0,contextKind='none',register=0,replyStyle=0,sequence=kind==='weird'?'offtopic':parent?kind==='correction'||kind==='clarification'?'correction':kind==='dissent'?'counter-reply':'reply':kind==='dissent'?'skeptic':kind==='humor'?'meme':'root';
      if(kind!=='weird'){
        if(r.chance(.38)){register=r.int(1,COMMENT_REGISTERS[post.board].length-1);line=COMMENT_REGISTERS[post.board][register]+line;}
        if(parent&&r.chance(.5)){replyStyle=r.int(1,REPLY_INTRO.length-1);line=REPLY_INTRO[replyStyle]+line;}
        if(r.chance(.58)){
          if(['evidence','status','arithmetic','clarification','memory'].includes(kind)&&r.chance(.42)){contextKind='fact';line+=' · '+safe(f.evidence,160);}
          else{contextKind='angle';contextAngle=r.int(1,4);line+=' · '+(post.board==='forum'?TOPICS[f.topic][contextAngle]:POST_ANGLES[f.topic][contextAngle-1]);}
        }
        if(r.chance(.35)){ending=r.int(1,REPLY_END.length-1);line+=REPLY_END[ending];}
      }
      if(emoji){if(r.chance(kind==='weird'?.55:.13)){line=emoji;contextKind='emoji';contextAngle=0;ending=0;register=0;replyStyle=0;}else line+=' '+emoji;}
      if(out.some(function(c){return c.text===line;}))continue;
      out.push({id:post.id+'-c'+i,author:virtualNick(post.board,r,i+1),text:line,up:post.board==='fan'?0:r.int(0,85),reaction:kind,phrase:phrase,contextKind:contextKind,contextAngle:contextAngle,ending:ending,register:register,sequence:sequence,replyStyle:replyStyle,emoji:emoji||null,reply:!!replyTo,replyTo:replyTo,virtual:true});
    }return out;
  }
  function titleKey(x){return [x.title,x.body||'',(x.paras||[]).join('\n')].join('\u001f');}
  function newArticles(o,list,catalog){
    var seen=new Set(list.map(titleKey)),ids=new Set(list.map(function(x){return x.id;}));
    catalog.forEach(function(f){
      var set=TOPICS[f.topic],major=f.own||f.key.indexOf('notice-')===0||f.topic==='leader'||f.topic==='depth'||f.topic==='standings',n=major?2:1,forms=new Set(),angles=new Set();
      for(var i=0;i<n;i++){
        var r=o.rng([o.cid,o.seasonNo,'new-article',f.key,i].join('|')),fi=r.pick(ARTICLE_FORMS.map(function(_,j){return j;}).filter(function(j){return !forms.has(j);})),ai=r.pick([1,2,3,4].filter(function(j){return !angles.has(j);})),li=r.int(0,LENS_END.length-1),form=ARTICLE_FORMS[fi],angle=set[ai],key='story-'+f.key+'-'+i;forms.add(fi);angles.add(ai);
        var data={subject:f.subject,topic:set[0]},title=fill(form[1],data),base=f.evidence,paras=[form[2]+' '+base+'.',form[3]+' '+angle,LENS_END[li][1]],structure=r.int(0,3);
        if(structure===1)paras=[base+'.',form[3]+' '+angle,form[2]+' '+LENS_END[li][1]];
        else if(structure===2)paras=[form[2]+' '+base+'.',angle+' '+LENS_END[li][1]];
        else if(structure===3)paras=[form[2],base+'.',form[3],angle,LENS_END[li][1]];
        var item={id:key,section:f.own?'내 선수':['transfer','foreign','asia','ownMove'].includes(f.topic)?'이적':['draft','ownDraft','prospect'].includes(f.topic)?'지명':'리그',priority:(f.priority||20)-i*3-30,date:f.year,title:title,sub:form[0]+' · '+set[0],paras:paras,own:!!f.own,ids:f.ids,teamIds:f.teamIds,teamNames:f.teamNames,subject:f.subject,source:f.source,templateType:f.topic,articleForm:form[0],angle:ai,lens:LENS_END[li][0],structure:structure,virtual:true};
        if(f.details&&Array.isArray(f.details)&&f.details.length)item.table={title:'게임 기록',rows:f.details.map(function(r){return r.slice();})};
        var signature=titleKey(item);if(!ids.has(key)&&!seen.has(signature)){ids.add(key);seen.add(signature);list.push(item);}
      }
    });
    return list.sort(function(a,b){return b.priority-a.priority||a.id.localeCompare(b.id);});
  }
  function newThreads(o,list,catalog){
    var seen=new Set(list.map(titleKey)),ids=new Set(list.map(function(x){return x.id;}));
    catalog.forEach(function(f){
      var set=TOPICS[f.topic],major=f.own||f.key.indexOf('notice-')===0||f.topic==='leader'||f.topic==='depth'||f.topic==='standings',n=major?3:2,forms=new Set(),angles=new Set();
      for(var i=0;i<n;i++){
        var r=o.rng([o.cid,o.seasonNo,'new-thread',f.key,i].join('|')),fi=r.pick(THREAD_FORMS.map(function(_,j){return j;}).filter(function(j){return !forms.has(j);})),ai=r.pick([1,2,3,4].filter(function(j){return !angles.has(j);})),form=THREAD_FORMS[fi],board=r.pick(Object.keys(BOARDS)),style=r.int(0,VOICES[board].length-1),key='talk-'+f.key+'-'+i;
        forms.add(fi);angles.add(ai);var vals={subject:f.subject,topic:set[0],evidence:f.evidence,angle:board==='forum'?set[ai]:POST_ANGLES[f.topic][ai-1]},title=fill(form[1],vals),parts=[fill(form[2],vals),fill(form[3],vals)].filter(Boolean);
        // Every discussion contains factual evidence, even when styled as a question.
        if(!parts.some(function(x){return x.indexOf(f.evidence)>=0;}))parts.splice(1,0,board==='forum'?'기록: '+f.evidence:f.evidence);
        var voiceApplied=r.chance(.38);if(voiceApplied)parts.push(VOICES[board][style]);if(r.chance(.16))title+=' '+emojiFor('curiosity',r);
        var body=parts.join(board==='sns'?' · ':'\n'),type=f.key.indexOf('notice-')===0?'official':'review';
        var post={id:key,category:type,type:type,board:board,boardName:BOARDS[board],author:virtualNick(board,r,0),title:title,body:body,comments:[],own:!!f.own,ids:f.ids,teamIds:f.teamIds,teamNames:f.teamNames,subject:f.subject,source:f.source,templateType:f.topic,threadType:form[0],angle:ai,voice:voiceApplied?style:-1,virtual:true,views:r.int(28,f.priority>140?22000:6200),up:0};
        post.comments=generatedComments(o,f,post,r);post.up=board==='fan'?0:r.int(0,Math.max(1,Math.round(post.views/25)));post.star=!!(o.follow&&f.ids.some(o.follow));post.order=r.next()+(post.own||post.star?0:major?.65:1.7);
        var signature=titleKey(post);if(!ids.has(key)&&!seen.has(signature)){ids.add(key);seen.add(signature);list.push(post);}
      }
    });return list.sort(function(a,b){return a.order-b.order||a.id.localeCompare(b.id);});
  }
  function normalized(s){return String(s==null?'':s).normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g,' ').trim();}
  function searchable(x){return normalized([x.title,x.sub,x.body,x.section,x.boardName,x.subject,x.source,x.templateType,x.articleForm,x.threadType,x.author,(x.ids||[]).join(' '),(x.teamIds||[]).join(' '),(x.teamNames||[]).join(' '),(x.paras||[]).join(' '),(x.table&&x.table.rows||[]).map(function(r){return r.join(' ');}).join(' '),(x.comments||[]).map(function(c){return [c.author,c.text,c.reaction,c.emoji].join(' ');}).join(' ')].join(' '));}
  function metadata(o,x){
    var ids=uniq((x.ids||[]).concat(x.own?['me']:[])),teamIds=uniq(x.teamIds||[]),teamNames=uniq(x.teamNames||[]),text=normalized([x.title,x.body,x.sub,(x.paras||[]).join(' ')].join(' '));
    if(x.templateType===undefined)(o.notices||[]).forEach(function(n){if((n.playerId&&ids.includes(n.playerId))||(n.playerName&&text.includes(normalized(n.playerName)))){ids=uniq(ids.concat(n.playerId?[n.playerId]:[]));teamIds=uniq(teamIds.concat(n.teamIds||[]));}});
    if(x.templateType===undefined)(o.clubs||[]).forEach(function(c){var name=normalized(c.name);if(name&&text.includes(name))teamIds.push(c.id);});
    if(x.own&&!teamIds.length){var h=(o.state.player.history||[]).filter(function(h){return h.season<=o.seasonNo;}).slice(-1)[0];if(h&&h.team)teamIds.push(h.team);}
    x.ids=uniq(ids);x.teamIds=uniq(teamIds);x.teamNames=uniq(teamNames.concat(x.teamIds.map(function(id){return o.teamName(id)||id;})));x.virtual=true;x.source=x.source||'게임 기록 기반 가상 기사·게시물';x.subject=x.subject||x.title;x.templateType=x.templateType||'legacy';x.author=x.author||'시뮬레이션 편집부';
    if(x.comments){x.comments=x.comments.map(function(c,i){return Object.assign({},c,{id:c.id||x.id+'-c'+i,replyTo:c.replyTo||(c.reply&&i>0?x.id+'-c'+(i-1):null),reaction:c.reaction||'legacy',virtual:true});});}
    x.searchText=searchable(x);return x;
  }
  function articles(o){var list=newArticles(o,baseArticles(o),factCatalog(o));return list.map(function(x){return metadata(o,x);});}
  function community(o){var list=newThreads(o,baseCommunity(o),factCatalog(o));return list.map(function(x){return metadata(o,x);});}
  function search(items,query){var tokens=normalized(safe(query,150)).split(' ').filter(Boolean);if(!tokens.length)return (items||[]).slice();return (items||[]).filter(function(x){var a=x.searchText||searchable(x),compact=a.replace(/\s/g,'');return tokens.every(function(t){return a.includes(t)||compact.includes(t);});});}
  function diversity(){return {legacy:{postTypes:Object.keys(POSTS).length,postTemplates:Object.keys(POSTS).reduce(function(n,k){return n+POSTS[k].length;},0),commentFamilies:Object.keys(SAY).reduce(function(n,k){return n+Object.keys(SAY[k]).length;},0),commentTemplates:Object.keys(SAY).reduce(function(n,k){return n+Object.keys(SAY[k]).reduce(function(a,j){return a+SAY[k][j].length;},0);},0)},topics:Object.keys(TOPICS).length,articleForms:ARTICLE_FORMS.length,articleAngles:4,articleLenses:LENS_END.length,articleStructures:4,threadForms:THREAD_FORMS.length,threadVoices:Object.keys(VOICES).reduce(function(n,k){return n+VOICES[k].length;},0),reactionFamilies:Object.keys(REACTIONS).length,reactionTemplates:Object.keys(REACTIONS).reduce(function(n,k){return n+REACTIONS[k].length;},0),emoji:uniq(Object.keys(EMOJI).reduce(function(a,k){return a.concat(EMOJI[k]);},[])).length,articlePotential:Object.keys(TOPICS).length*ARTICLE_FORMS.length*4*LENS_END.length*4,reactionContextOptions:4,reactionEndings:REPLY_END.length,threadPotential:Object.keys(TOPICS).length*THREAD_FORMS.length*4*Object.keys(VOICES).reduce(function(n,k){return n+VOICES[k].length+1;},0)};}

  return {search:search,diversity:diversity,articles:articles,community:community,season:season,josa:josa,BOARDS:BOARDS,build:build,clean:clean,interest:interest,readKey:readKey,select:select,choices:choices};
});

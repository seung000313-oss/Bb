/* Read-only career news derived from this save's roster snapshots and career records. */
(function (root, factory) {
  'use strict';
  var api=factory(typeof module==='object'&&module.exports?require('./match-news.js'):root.SignatureMatchNews);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else {root.CareerCore=root.CareerCore||{};root.CareerCore.news=api;}
})(typeof globalThis!=='undefined'?globalThis:this,function(matchNews){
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
          var q=newMap.get(m.id)||oldMap.get(m.id),n=name(q)||m.name,to=club(m.to),from=oldClub(m.from);
          if(!n||!to||m.from===m.to)return;
          var routeLabels={fa:'FA 이적',faCompensation:'보상선수',trade:'트레이드',secondDraft:'2차 드래프트'},label=routeLabels[m.route]||(m.from?'이적':'입단');
          var routeDetail=m.route==='fa'&&m.grade?'FA '+m.grade+'등급':m.route==='secondDraft'&&m.round?m.round+'라운드 지명':'';
          add('move-'+m.id,'move',label,n+' · '+(from?from+' → ':'')+to,[desc(q),routeDetail].filter(Boolean).join(' · '),m.fixed?260+quality(q):80+quality(q),m.fixed?'2027 확정 시나리오':src,subject(m.id,n,m.from,m.to));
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
        ''],{own:true,table:{title:y+' 기록',rows:s.table}});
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
        ''],{own:true});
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
  var BOARDS={sns:'한줄톡',forum:'야구포럼',fan:'응원방',gall:'야구갤',fm:'스포츠톡'};
  var NICKS={sns:['직관일기','외야석주민','야구보는고양이','볼배합연구소','퇴근후야구','연장전전문','3루응원단','비오면취소'],forum:['풀카운트','백투백','초구스윙','불펜포비아','희생번트','도루저지율','만루홈런','벤치클리어'],
    fan:['무명의 팬'],gall:['ㅇㅇ','야붕이','갤러','벤치멤버']};
  // 댓글: 게시판 말투 × 분위기
  var SAY={
    sns:{up:['이 선수 진짜 잘한다','올해 직관 가면 이 선수만 봄','유니폼 마킹 정했다','기록 보고 두 번 확인함','{t} 팬들 부럽다'],down:['조금만 더 기다려 보자','기록이 아쉬워서 걱정','쉬게 해 줘야 하는 거 아닌가','내년엔 달라지겠지','응원은 계속함'],meh:['딱 이 정도가 평균 아닌가','무난무난','이 페이스면 나쁘지 않음','더 보여 줄 게 있을 듯'],
      rumor:['출처 있어?','이런 거 믿었다가 여러 번 당함','진짜면 난리 나겠다','구단 발표 나올 때까지 안 믿음'],off:['이 얘기만 계속 보게 되네','새 유니폼 사진 기다리는 중','~잘 가고 잘 지내자','발표 뜨자마자 알림 폭탄'],sign:['도장 찍었구나','이제 야구만 하면 된다','금액 보고 고개 끄덕임','올해도 잘 부탁해'],hit:['결국 옮겼네','이적 결과가 나왔구나','새 팀에서 잘했으면'],miss:['역시 소문은 소문','그때 믿은 사람 나야']},
    forum:{up:['이 정도면 리그에서 손꼽히는 수준이죠','세부 지표 봐도 거품이 아님','연봉값 하고도 남습니다','기복이 적은 게 마음에 듭니다','꾸준한 게 제일 무섭다','{s:이면/면} 말 다 했지'],down:['지금 기록만 보면 반등 여부는 더 봐야겠네요','타격폼이든 투구폼이든 손볼 때가 된 듯','표본 더 봐야 하지만 지금은 별로네요','2군에서 조정하고 오는 게 낫지 않나','그래도 대안이 없잖음'],meh:['평균은 하는데 확 치고 나가는 맛이 없음','이 정도 선수도 막상 없으면 아쉽습니다','한 단계만 올라가면 되는데','연봉 생각하면 딱 맞는 듯'],
      rumor:['원문 링크 없으면 거르세요','조건만 보면 말은 되는데','~{t}에서 놔줄 리가 없음','~보상 선수까지 계산하면 안 맞음','작년에도 똑같은 글 봤습니다'],off:['드디어 떴네','{t} 입장에서는 필요한 포지션 채웠네요','조건 괜찮게 했다','이러면 라인업 다시 짜야겠네','~떠난 팀 팬인데 가서 잘했으면'],sign:['구단이랑 선수 둘 다 납득할 금액 같습니다','빨리 끝내서 다행이네요','옵션 내용도 궁금합니다','이제 성적으로 증명할 차례'],hit:['이적 결과가 나왔네요.','새 팀에서의 기용이 궁금합니다.','두 팀 라인업이 달라지겠네요.'],miss:['틀렸으면 글은 남겨 두세요','당시엔 그럴듯했음']},
    fan:{up:['우리 {n} 너무 잘해ㅠㅠ','오늘도 {n} 보고 힘냄','진짜 복덩이야','야구 잘하는 게 제일 멋있다','하 다치지만 마라','{n} 응원가 하루 종일 부름'],down:['나는 믿어 기다릴 수 있음','올해 좀 아쉽지만 응원해ㅠㅠ','다음 경기 기대할래','한 번만 터지면 될 것 같은데','아프면 쉬어 제발'],meh:['잔잔하게 잘하고 있음','난 이런 선수도 좋더라','후반기에 더 좋아질 듯','조용히 응원 중'],
      rumor:['아 이런 글 심장에 안 좋아','확실한 거 아니면 안 볼래','제발 남아 줘ㅠㅠ','오피셜 뜰 때까지 없는 일임'],off:['환영해!!','~가서도 아프지 말고','새 응원가 빨리 듣고 싶다','새 유니폼도 잘 어울리길','첫 경기 직관 갈래'],sign:['계약했다!! 고생했어','올해도 같이 가자','캠프 사진 빨리 보고 싶다','든든하다'],hit:['헐 진짜 옮겼어','새 팀에서도 잘하길'],miss:['아니라서 다행이다','휴 놀랐잖아']},
    gall:{up:['ㄹㅇ 잘하긴 함','까던 애들 어디 갔냐','이건 인정','{s} ㄷㄷ','국대 가자','이대로 꾸준하게 해주면 좋겠다'],down:['숨 막힌다 진짜','언제까지 봐줘야 되냐','다음 경기부터 뭐가 바뀌는지 보자','거품 빠지는 중','그래도 쟤 빼면 누구 쓰냐','내년에도 이러면 답 없음'],meh:['그냥 그럼','잘하는 날엔 잘함','딱 중간','뭐라 할 정도는 아님 ㅋㅋ'],
      rumor:['응 안 믿어','가정이니까 더 지켜봐야지','근데 진짜면 대박','이적이 확정된건 아니지','오피셜 나오기 전까진 모름'],off:['ㅊㅋㅊㅋ','떴다 떴어','단장 일하네','~보낸 팀은 뭐 하냐 ㅋㅋ','~가서 잘해라','즉전감이냐?'],sign:['연봉 올랐네 다음 시즌 잘하자','밥값 해라','다음 시즌 기대도 높아지겠네','도장 찍었으면 됐다'],hit:['결국 이적했네','다음시즌 어떻게 쓰려나','이적은 확정이구나'],miss:['결국 이적 안했네','다른 팀으로 갈 가능성도 있나']}
  };
  // [게시판, 제목, 본문]
  var POSTS={
    ownMove:[['sns','{n} {t} 오피셜 떴다','알림 보고 잠 깼다. {from} 유니폼 더는 못 본다니 이상함.'],['forum','[오피셜] {n}, {t} 이적 확정','{how} 형식입니다. 연봉은 {pay}. 직전 시즌은 {s}였습니다.\n라인업 어떻게 바뀔지 의견 부탁합니다.'],['fan','{t}) {n} 온다!!!!','드디어 오피셜 떴어ㅠㅠ 등번호 뭐 달지 궁금해.'],['gall','{n} {t} 확정 ㅋㅋㅋ','{from} 애들 지금 표정 궁금하다']],
    ownStay:[['forum','[오피셜] {n} FA 잔류','{t:과/와} 계약했습니다. 연봉은 {pay}입니다.'],['fan','{t}) {n} 남는대ㅠㅠㅠ','오피셜 봤어? 나 진짜 울 뻔했잖아.'],['gall','{n} 잔류 떴다','결국 남기로 했네 ㅋㅋ']],
    ownDraft:[['forum','[오피셜] {t} 신인 {n} 입단','계약 마쳤고 연봉은 {pay}입니다. 고교 때 보신 분들 평가 궁금합니다.'],['fan','{t}) 신인 {n} 환영해','애기 왔다ㅠㅠ 천천히 커도 되니까 아프지만 마.'],['gall','{t} 신인 {n} 어떰?','고교야구 보는 놈들 와서 설명 좀']],
    ownPay:[['forum','[오피셜] {n} 연봉 {pay} 계약','종전 {old}에서 {pct}% {dir}. 직전 시즌 성적은 {s}.'],['sns','{n} 연봉 {pay} 계약 완료','작년 성적 생각하면 {feel}'],['gall','{n} 연봉 {pay} 떴다','종전 {old}. {feel}']],
    honor:[['sns','{n} {aw} 축하합니다','수상 기록 보고 소리 질렀다.'],['forum','[오피셜] {n}, {aw}','{y} 성적 {s}. 받을 만했다고 봅니다.'],['fan','{t}) {n} {aw}!!!','수상 기록 보니 기쁘다ㅠㅠ'],['gall','{n} {aw} 이견 있냐','없으면 개념글']],
    champ:[['fan','{t}) 우리 우승했다ㅠㅠㅠ','{n} 우승 기록을 보니 나도 기쁘다. 내년에도 가자.'],['gall','{t} 우승 ㅋㅋㅋㅋ','{n} 반지 하나 추가요'],['sns','{t} 우승!!!!','이 맛에 야구 본다.']],
    move:[['forum','[오피셜] {p}, {to} 이적','{fromtext}{d}입니다. 자리 경쟁이 어떻게 될까요?'],['sns','{p} {to} 간다','{to} 이번 겨울에 바쁘네.'],['gall','{p} {to} 오피셜','{to} 전력 어떻게 되는 거임?'],['fan','{to}) {p} 환영합니다','우리 팀 와서 좋은 기억만 만들자.']],
    rumorMine:[['sns','{n} {d} 가면 어때?','{d} 가면 라인업 어떻게 되려나. 어디까지나 내 상상임.'],['forum','{n:이/가} {d}에 간다고 가정하면','{d}에서 뛰는 모습을 가정해 봤습니다.\n직전 시즌 {s:이면/면} 관심 가질 만하긴 합니다.'],['gall','{n} {d} 가면 어떨거같냐','만약 간다면 어떻게 될까. 내 생각임.'],['fan','{t}) {n} 다른 팀 가면 어떡하지','만약 {d} 가는 날이 오면 너무 아쉬울 듯ㅠㅠ']],
    rumorAbroad:[['forum','[찌라시] {n}, 해외 진출 가능할까','해외 진출을 가정하면 어느 리그가 어울릴까요?'],['sns','{n} 해외 도전한다고 가정하면','어느 팀에서 뛰는 게 어울릴까'],['gall','{n} 해외 나간다 vs 남는다','난 간다에 한 표']],
    rumorTrue:[['forum','{n}, {t}행 다시 돌아보면','이적 결과를 보니 그쪽이 필요했던 자리 같네요.'],['gall','{n} {t} 이적 다시 봐도 신기함','옮긴다더니 정말 갔네'],['sns','{n} 결국 {t} 유니폼 입네','결국 그 팀에서 뛰게 됐네']],
    rumorOther:[['forum','{p}, {to:으로/로} 옮긴 일','새 팀에서 기용하는 모습을 보고 싶네요.'],['gall','{p} {to} 간 거 어떰','옮긴 팀에서 잘할지 궁금함'],['sns','{p} {to} 가는 거 신기하지 않냐','이적했다니 다음 시즌 궁금해']],
    great:[['forum','[평가] {n} {y} 성적 정리','{line}.\n리그 평균보다 확실히 위에 있는 선수입니다. 이 성적을 몇 년 더 이어 가느냐가 관건이겠네요.'],['gall','{n} 이제 리그 톱 아니냐','{s} 찍었는데 반박 받는다'],['sns','{n} {s}','숫자만 봐도 배부르다.'],['fan','{t}) {n} 진짜 자랑스러워','{s:이/가} 말이 돼? 우리 팀에 있어 줘서 고마워.']],
    good:[['forum','[평가] {n} 정도면 믿고 쓰는 선수 아닌가요','{line}. 눈에 확 띄지는 않아도 빠지면 바로 티 나는 유형이라고 봅니다.'],['gall','{n} 은근 잘함','{s:이면/면} 어느 팀 가도 주전이지'],['fan','{t}) {n} 올해 칭찬 좀 해 주자','{s}. 묵묵히 제 할 일 다 했어.']],
    mid:[['forum','[평가] {n}, 기대치에 비하면 어떤가요','{line}. 나쁘지는 않은데 한 단계 더 올라갈 줄 알았습니다.'],['gall','{n} 평가 갈리네','{s} 난 그냥 평범하다고 봄'],['sns','{n} 응원하는데 올해는 좀 아쉽다','{s}. 내년엔 다를 거라 믿음.']],
    bad:[['forum','[평가] {n} 부진 원인이 뭘까요','{line}. 다음 시즌에는 반등할 수 있을지 궁금합니다.'],['gall','{n} 계속 써야 되냐','{s} 이거 맞음?'],['fan','{t}) {n} 힘내','기록만으로 단정 말고 여기서라도 응원하자. 다시 잘할 거야.']],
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
    var told=new Set(),home={};o.clubs.forEach(function(c){home[c.name]=String(c.name).startsWith('테스트 ')?String(c.name).slice(4):String(c.name).split(' ')[0];});
    function nickTeam(t){return Object.prototype.hasOwnProperty.call(home,t)?home[t]:t;}
    var base={n:f.name,t:f.team||'우리 팀',from:f.from||'전 소속팀'};
    function add(id,type,kind,mood,v,extra){
      var r=o.rng([o.cid,'post',f.no,id].join('|')),fresh=POSTS[kind].filter(function(x){return !told.has(x);}),tpl=r.pick(fresh.length?fresh:POSTS[kind]),b=tpl[0],vals=Object.assign({},base,v),used=new Set(),names=new Set(),post;
      told.add(tpl);
      ['t','from','to','d'].forEach(function(k){if(vals[k])vals[k]=nickTeam(vals[k]);});
      post=Object.assign({id:id,type:type,board:b,boardName:BOARDS[b],
        author:nick(b,r,1),title:fill(tpl[1],vals),body:fill(tpl[2],vals),feedTopic:({ownMove:'ownMove',ownStay:'ownMove',ownDraft:'ownDraft',ownPay:'ownContract',payHigh:'ownContract',payLow:'ownContract',honor:'honor',champ:'champion',great:'ownSeason',good:'ownSeason',mid:'ownSeason',bad:'ownSeason',few:'ownSeason',vet:'milestone',move:'transfer',lead:'leader',watch:'record'})[kind]||kind,feedSubject:vals.n||vals.p,comments:[]},extra||{});
      post.stance=({up:'celebrate',down:'concern',off:'support',sign:'analysis',rumor:'question',meh:'analysis'})[mood[0]]||inferStance(post.title+' '+post.body);var main=SAY[b][mood[0]],side=SAY[b][mood[1]||mood[0]],c=r.int(3,6);
      if(kind==='rumorTrue'||kind==='rumorOther'){post.stance='analysis';main=b==='forum'?['옮긴 건 확정이고 이후 기용만 보면 되겠네요.','두 팀 라인업 변화가 궁금합니다.','기존 팀이 빈자리를 어떻게 메울지가 중요하겠죠.']:['ㅇㅇ 옮겼더라','이제 새팀 라인업 어케될지 궁금','가서 잘해라','유니폼 바뀌면 실감나겠네'];side=main;}
      if(kind==='champ'||kind==='honor'){post.stance='celebrate';main=MOOD_GENERIC.celebrate[b]||main;side=main;}

      for(var i=0;i<c;i++){
        var pool=(r.chance(.72)?main:side).filter(function(x){return !used.has(x);});if(!pool.length)break;
        var line=r.pick(pool);if(line.indexOf('{s')>=0&&!vals.s)continue;used.add(line);
        if(line[0]==='~'){if(vals.nofrom)continue;line=line.slice(1);}
        for(var who=nick(b,r,i+2),z=0;z<6&&names.has(who);z++)who=nick(b,r,i+2);
        names.add(who);
        var replying=post.comments.length>0&&r.chance(.22),previous=replying?post.comments[post.comments.length-1]:null;post.comments.push({author:who,text:previous?(post.stance==='celebrate'?r.pick(MOOD_GENERIC.celebrate[b]):parentReply(previous,b,r)):fill(line,vals),up:r.int(0,b==='fan'?0:90),reply:replying});
      }
      if(post.verdict==='hit'||post.verdict==='miss')post.comments.push({author:nick(b,r,post.comments.length+2),text:r.pick(SAY[b][post.verdict]),up:r.int(3,60),late:true});
      post.comments=post.comments.map(function(c){return r.chance(b==='gall'?.19:b==='forum'?.055:.12)?Object.assign({},c,{text:'',sticker:sticker(r),reaction:'sticker'}):c;});post.views=r.int(900,48000);post.up=b==='fan'?0:r.int(8,Math.max(20,Math.round(post.views/60)));out.push(post);
    }
    function nick(b,r,i){
      if(b==='fan')return i===1?'무명의 팬':(i-1)+'. 무명의 팬';
      var x=r.pick(NICKS[b]);return b==='gall'&&x==='ㅇㅇ'?'ㅇㅇ':x;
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
  function safe(s,limit){return typeof s==='string'?s.replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'').trim().slice(0,limit||200):'';}
  function uniq(xs){return Array.from(new Set((xs||[]).filter(Boolean)));}
  function topicFor(n){var l=n.label||'';return l.indexOf('은퇴')>=0?'retire':l.indexOf('방출')>=0||l.indexOf('종료')>=0?'release':l.indexOf('아시아')>=0?'asia':l.indexOf('외국인')>=0?'foreign':n.category==='draft'?'draft':l.indexOf('승격')>=0?'promotion':n.category==='own'?(l.indexOf('결산')>=0?'ownSeason':l.indexOf('입단')>=0?'ownDraft':'ownMove'):n.category==='move'?'transfer':'club';}
  function factCatalog(o){
    var f=facts(o),out=[],seen=new Set(),snap=o.snapshot||o.current||null,clubs=o.clubs||[],year=o.year==null?o.seasonNo+'번째 시즌':o.year+'시즌';
    function teamNames(ids,names){return uniq((ids||[]).map(function(id){return o.teamName(id)||id;}).concat(names||[]));}
    function put(k,topic,subject,evidence,ids,teamIds,extra){
      subject=safe(subject,100);evidence=safe(evidence,420);if(!subject||!evidence||!TOPICS[topic]||seen.has(k))return;
      seen.add(k);var x=Object.assign({key:k,topic:topic,subject:subject,evidence:evidence,ids:uniq(ids),teamIds:uniq(teamIds),teamNames:teamNames(teamIds),source:'이 세이브의 게임 기록',year:year,own:false,priority:20},extra||{});out.push(x);
    }
    (o.notices||[]).forEach(function(n){var topic=topicFor(n),rivals=[],player=snap&&(snap.players||[]).find(function(p){return p.id===n.playerId;});
      if(player&&['transfer','foreign','asia','promotion','draft'].includes(topic)&&player.club===n.teamIds[n.teamIds.length-1])rivals=(snap.players||[]).filter(function(p){return p.id!==player.id&&p.club===player.club&&p.isP===player.isP&&(player.isP?player.role&&p.role===player.role:player.pos&&p.pos===player.pos)&&name(p);}).sort(function(a,b){return quality(b)-quality(a);}).slice(0,2).map(name);
      put('notice-'+n.id,topic,n.playerName||n.title,[n.title,n.body].filter(Boolean).join(' · '),[n.playerId],n.teamIds,{source:n.source||'게임 명단',own:n.category==='own',priority:n.priority||40,notice:n,rivals:rivals});});
    if(f.wrap){put('own-wrap','ownSeason',f.name,f.wrapTeam+' · '+f.sum.line,['me'],[f.wrap.team],{teamNames:[f.wrapTeam],own:true,priority:390,details:f.sum.table,recordLine:f.sum.line});if(f.wrap.champ)put('own-champ','champion',f.wrapTeam,f.wrapTeam+' 시즌 우승 · '+f.name+' '+f.sum.line,['me'],[f.wrap.team],{own:true,priority:400,playerName:f.name,recordLine:f.sum.line});f.titles.concat(f.honors).forEach(function(a,i){put('own-honor-'+i,'honor',f.name,a+' · '+f.sum.line,['me'],[f.wrap.team],{own:true,priority:380,honor:a,recordLine:f.sum.line});});f.marks.forEach(function(m,i){put('own-mark-'+i,'milestone',f.name,'통산 '+m.n+' '+m.label+' 돌파 · 누적 '+m.total,['me'],[f.wrap.team],{own:true,priority:375,mark:m});});}
    if(f.live)put('own-live','ownLive',f.name,f.team+' · '+f.live.games+'경기 · '+f.live.line,['me'],[f.teamId],{own:true,priority:410,details:f.live.table,recordLine:f.live.line,games:f.live.games});
    if(n0(f.salary)>0)put('own-pay','ownContract',f.name,'연봉 '+o.money(f.salary)+(n0(f.lastPay)>0?' · 이전 '+o.money(f.lastPay):'')+(f.contract&&n0(f.contract.years)>0?' · 계약 '+f.contract.years+'년':''),['me'],[f.teamId],{own:true,priority:340,pay:o.money(f.salary),lastPay:n0(f.lastPay)>0?o.money(f.lastPay):'',years:f.contract&&n0(f.contract.years)>0?f.contract.years:0,hasPrior:!!f.prev,contractRookie:f.how==='draft'&&!f.prev,priorLine:f.prev?f.prev.line:''});
    if(f.how&&f.team)put('own-move',f.how==='draft'?'ownDraft':'ownMove',f.name,[f.from,f.team].filter(Boolean).join(' → '),['me'],[f.teamId],{own:true,priority:360,from:f.from,to:f.team});
    var allStats=(o.leaguePlayers||[]).concat(o.watch||[]);allStats.forEach(function(x,i){if(!x||x.me||!x.name||!x.line)return;var teamId=x.teamId||(clubs.find(function(c){return c.name===x.team||c.id===x.team;})||{}).id;put('stats-'+(x.id||x.name)+'-'+(x.side||''),x.side==='P'||/^평균자책점/.test(x.line)?'statPitch':'statBat',x.name,x.line,x.ids||[x.id],[teamId],{teamNames:teamNames([teamId],[x.team]),priority:60+(o.follow&&(x.ids||[x.id]).some(o.follow)?100:0),details:x.table});});
    if(o.leaders)(o.leaders.items||[]).forEach(function(x){put('leader-'+x.key,'leader',x.name,x.team+' · '+x.label+' '+x.text+' · 1위',x.me?['me']:x.ids,[(clubs.find(function(c){return c.name===x.team;})||{}).id],{teamNames:[x.team],own:!!x.me,priority:160,leader:x});});
    if(snap){
      var ps=(snap.players||[]),pros=(snap.prospects||[]),seenRoster=new Set(),posLabels={C:'포수', '1B':'1루수','2B':'2루수','3B':'3루수',SS:'유격수',LF:'좌익수',CF:'중견수',RF:'우익수',DH:'지명타자'};
      ps.concat(pros).forEach(function(q){if(!q||!validId(q.id)||seenRoster.has(q.id)||!name(q))return;seenRoster.add(q.id);var development=pros.indexOf(q)>=0&&ps.indexOf(q)<0,role=q.isP?(q.role==='SP'?'선발투수':q.role==='RP'?'구원투수':'투수'):(posLabels[q.pos]||'야수'),team=o.teamName(q.club)||q.club||'',e=[team,development?'육성 명단':'시즌 선수단 명단',role];if(Number.isFinite(q.age))e.push(q.age+'세');var stats=[]; /* public fan knowledge excludes internal ratings */stats.forEach(function(s){if(Number.isFinite(s[0]))e.push('게임 능력치 '+s[1]+' '+Math.round(s[0]));});put('roster-'+q.id,development?'prospect':q.isP?'pitcher':'hitter',name(q),e.filter(Boolean).join(' · '),[q.id],[q.club],{source:'선택 시즌 게임 명단 · 능력치는 게임 설정',priority:q.club===f.teamId?85:30,roster:{team:team,role:role,age:q.age,stats:stats}});});
      clubs.forEach(function(c){var mine=ps.filter(function(q){return q.club===c.id;}),young=pros.filter(function(q){return q.club===c.id;});if(!mine.length&&!young.length)return;var pitching=mine.filter(function(q){return q.isP;}).length;put('depth-'+c.id,'depth',c.name,'등록 명단 '+mine.length+'명 · 투수 '+pitching+'명 · 야수 '+(mine.length-pitching)+'명 · 육성 '+young.length+'명',[],[c.id],{source:'게임 선수단 명단',priority:c.id===f.teamId?180:65,depth:{players:mine.length,pitchers:pitching,prospects:young.length}});});
    }
    (o.liveTeamRows||[]).forEach(function(t,i){var id=t.teamId||t.team||t.id,label=o.teamName(id)||t.name;if(!label||!Number.isFinite(t.w)||!Number.isFinite(t.l)||t.w+t.l<=0)return;put('standings-'+id,'standings',label,(Number.isInteger(t.rank)&&t.rank>0?t.rank+'위 · ':'')+t.w+'승 '+(n0(t.d)?t.d+'무 ':'')+t.l+'패',[],[id],{priority:id===f.teamId?200:90,source:'세이브 리그 순위표',standings:t});});
    return out;
  }
  // Short, independent utterances based on the public Korean sports-board register.
  // Each topic has its own questions and responses. Never concatenate keywords or suffix a reaction icon.
  var TALK={
    transfer:['{n} 이적했네','{n} 새 팀에서 어떻게 쓰려나','{n} 이적 어떻게 봄?','새 팀에서 자리 잡으면 좋겠다','보낸 팀 입장에서는 대체 선수 찾는 게 먼저겠네','이제 새 팀 라인업 짜는 재미가 있겠다','일단 한 시즌은 봐야지'],
    foreign:['{n} 외인으로 왔네','{n:은/는} 어떤 유형임?','{n} 영입 괜찮아 보임?','외인은 적응하는 게 중요해서','이제 외인 자리 다 찼나?','로테이션에 잘 맞으면 좋겠다','기대 반 걱정 반임'],
    asia:['{n} 아쿼로 들어오네','{n} 보직 어떻게 될까','{n} 아시아쿼터 영입 어때?','아쿼 한 자리도 꽤 중요하지','팀 사정에 맞게 잘 썼으면','기용하는 거 봐야 알 듯','이러면 남은 외인 구성 어떡하지'],
    release:['{n} 결국 계약 끝났구나','{n} 빠지면 다음은 누구 쓰지','{n} 자리 누가 메움?','아 다음 시즌엔 못 보겠네','다른 데서 기회 있으면 좋겠다','팀은 다시 선수 알아봐야겠구나','일단 사유는 모르니까'],
    retire:['{n} 은퇴했구나','{n}도 이제 은퇴네','{n} 마지막 시즌이라니','그동안 고생했네','은퇴라는 말은 항상 아쉽다','통산 성적 다시 찾아봐야지','이젠 다음 세대가 해줘야지'],
    draft:['{n} 지명됐네','{n} 올해 신인 어떰?','{n} 처음 보는 선수인데','일단 2군에서 차근차근 키우자','신인 때부터 기대 너무 높게 잡지 말고','경기 뛰는 거 빨리 보고 싶다','어린 선수는 몇 년 기다려야 알지'],
    promotion:['{n} 1군 올라왔다','{n} 콜업 됐구나','{n} 이번에 기회 좀 받을까','이왕 올렸으면 한 번 써 보자','첫 경기부터 부담 주지 말자','2군에서 하던 대로만 하면','이제 누가 빠질지 궁금함'],
    club:['{n} 리그 구성 봤냐','{n} 이번 시즌 팀 구성 어떰','{n} 일정 좀 달라지겠네','이러면 순위 경쟁도 달라지겠다','일정부터 봐야 할 듯','팀 수 다르면 경기 수도 다르지','새 시즌 빨리 시작했으면'],
    pitcher:['{n} 보직 어떻게 가져가려나','{n} 마운드에서 어떨 것 같음?','{n} 투구 궁금하다','선발이면 이닝 먹어주는 게 중요함','불펜이면 연투 관리 잘해야지','난 볼넷 적은 투수가 좋더라','결국 제구가 되느냐지'],
    hitter:['{n} 타순 어디가 좋을까','{n} 주전으로 쓸 만해 보임?','{n} 수비도 궁금함','출루해주는 타자가 앞에 있어야지','장타 하나 있으면 타선 숨통 트이긴 함','수비까지 생각하면 또 다르지','난 일단 몇 타석 더 보고 싶음'],
    prospect:['{n} 좀 키워볼 만하지 않냐','{n} 몇 년 뒤가 기대된다','{n} 육성 어떻게 했으면 좋겠음?','2군에서 꾸준히 경기 뛰는 게 먼저지','성장 한 번 붙으면 모르니까','급하게 올리지 않았으면','지켜볼 이름 하나 늘었네'],
    depth:['{n} 선수단 봤는데','{n} 뎁스 괜찮은 편임?','{n} 백업까지 보면 어떰','주전 하나 빠져도 버틸 수 있어야지','인원수 많다고 뎁스 좋은 건 아님','불펜 쪽은 특히 여유 있어야 함','포지션별로 보면 또 다를 걸'],
    standings:['{n} 지금 순위 봤어?','{n} 올해 어디까지 갈까','{n} 남은 일정이 관건이겠네','아직 경기 남았잖아','승률 차이부터 봐야지','연승 좀 하면 순위 금방 바뀜','가을야구 가려면 꾸준해야지'],
    leader:['{n} 이번 부문 1위네','{n} 기록 순위 ㄷㄷ','{n} 이 페이스면 대단한데','한 부문에서 1위 하는 게 쉬운 일이 아니지','그 선수 잘하는 건 인정','규정 채웠는지도 같이 보면 좋겠다','다른 지표도 좋은지 궁금함'],
    statPitch:['{n} 올해 투구 어땠음?','{n} 성적 놓고 보면','{n} 이 정도면 어떤 투수임?','승수보다 이닝이랑 방어율 보고 싶음','팀이 점수 못 내면 승수 안 나오잖아','삼진 잘 잡는 것도 중요하지','볼넷까지 같이 보면 좀 다를 듯'],
    statBat:['{n} 올해 타격 성적 보고 가라','{n} 성적 어떻게 평가함?','{n} 타율 말고 OPS도 봐야 하지 않냐','타율만 보면 좀 아쉬울 수도','출루랑 장타 둘 다 봐야지','타점은 앞에 주자 있는 것도 중요함','주전으로 얼마나 뛰었는지 궁금'],
    ownSeason:['{n} 시즌 끝났네','{n} 올해 성적 어땠어?','{n} 내년엔 어떨까','한 해 뛰느라 고생했다','올해 잘된 점은 내년에 유지했으면','다음 시즌도 잘 부탁한다','팀 성적이랑 개인 성적은 별개긴 해'],
    ownLive:['{n} 중간 성적 좀 보셈','{n} 올해 페이스 어떰','{n} 시즌 끝나면 성적 어느 정도일까','아직 시즌 안 끝났잖아','남은 경기 보자','지금 페이스 꾸준히 가면 좋겠다','여름 지나면 또 모르지'],
    ownContract:['{n} 연봉 나왔네','{n} 이 계약 어떻게 봄?','{n} 몸값이 이 정도구나','작년 성적 생각하면 이해됨','돈 받은 만큼 잘하자','몇 년 계약인지도 중요하지','연봉 협상 끝났으면 이제 야구만 하면 되네'],
    honor:['{n} 상 받았네','{n} 수상 축하한다','{n} 시상식에서 이름 불렸네','와 축하한다','받은 상만큼 다음 시즌도 잘했으면','잘했다 진짜','다른 후보도 아쉽지만 축하할 일이지'],
    champion:['{n} 우승했다','{n} 결국 정상까지 갔네','{n} 팬들 좋겠다','와 야구팬 하는 맛 나겠다','우승은 진짜 한번 할 때 즐겨야 함','내년 일은 내년에 걱정하자','선수들 고생했다'],
    milestone:['{n} 통산 기록 또 세웠네','{n} 꾸준히 뛰긴 했구나','{n} 이 기록 언제 채웠대','오래 뛰고 꾸준해야 가능한 거잖아','통산 기록은 볼 때마다 새삼 대단함','다치지 말고 더 뛰자','언젠가 은퇴해도 기록은 남지'],
    ownMove:['{n} 유니폼 바뀌겠네','{n} 새 소속팀 어떰','{n} 팀 바꼈구나','새 팀 가서 자리 잘 잡았으면','다음 시즌 라인업 궁금하다','전에 있던 팀 팬들은 아쉽겠네','가서 잘해라'],
    ownDraft:['{n:이/가} 프로에 왔네','{n} 이제 신인으로 시작하는구나','{n} 첫 시즌 좀 기대된다','천천히 키우자','첫 시즌부터 무리 안 했으면','프로는 또 다르니까','응원부터 하고 볼래']
  };
  var STICKERS=['shock','ok','laugh','sigh','cheer','cry','facepalm','hush','think','hmm','nope','clap','sleep','rage','shrug','awkward','watch','wait','question','salute','popcorn','bread','frog','duck','cat','fish','potato','rock','chair','plant','ufo','snail'];
  var GENERIC={
    gall:['ㅇㅇ','ㄹㅇ','글쎄','난 아닌거같음','ㅋㅋㅋㅋ','이게 맞지','일단 좀 보자','반박 못하겠네','뭐 그럴수도 있지','ㄴㄴ 그건 좀','애매하네','난 반대임'],
    fan:['나도 그렇게 생각해','맞아!!!','아 너무 궁금해ㅠㅠ','나만 그런 줄 알았어','일단 기다려 보려고','아닌 것 같기도 하고','진짜 잘됐으면 좋겠다','헐','ㅋㅋㅋㅋㅋ','그건 좀 다른 얘기 아냐?'],
    forum:['저도 비슷하게 봅니다.','조금 더 지켜보고 싶네요.','전 생각이 조금 다릅니다.','다른 의견도 일리는 있죠.','그 부분은 동감합니다.','일리가 있네요.','저라면 그렇게 생각하지는 않을 것 같습니다.','그렇군요.','그건 좀 아닌 것 같네요.','아직 판단이 이르긴 합니다.'],
    sns:['나도 이 생각했음','오 그렇구나','헐','ㄹㅇㅋㅋ','이건 좀 의외','난 잘 모르겠어','오히려 좋은데','ㅇㅇ','그렇긴 해','다시 보니까 이해됨'],
    fm:['ㅇㅇ 나도','ㄹㅇ','ㅋㅋㅋ','그건 모르지','난 괜찮다고 봄','다른 선수랑 비교해보면 또 다르지','이건 좀 다른데','글쎄요','이러면 좀 궁금하긴 함','그치 그건 맞음']
  };
  var REPLIES={gall:['ㄴㄴ','그래서 하는 말임','ㅇㅇ 그건 맞음','그 말이 아니지','뭐 그럴수도','ㅋㅋ'],fan:['맞아 나도!','헐 그렇구나','아 그 얘기였구나','나도 그런 생각 했어','그건 아니지 않아?'],forum:['그 점은 인정합니다.','저는 조금 다르게 생각합니다.','그렇게 볼 수도 있겠네요.','아, 그 말씀이군요.','그 부분이 핵심인 듯합니다.'],sns:['ㅇㅇ 그니까','그 얘기임','아 그렇네','나도 ㅋㅋ','아니 그건 좀'],fm:['ㅇㅇ 맞음','그게 문제지','아 그 얘기구나','난 조금 다르게 봄','ㅋㅋㅋㅋ']};
  function sentence(s){return safe(s,700).replace(/[·｜]/g,',').replace(/게임 능력치 /g,'').replace(/시즌 선수단 명단/g,'등록 선수').replace(/이 세이브의 게임 기록/g,'').replace(/\s+,/g,',').replace(/\s{2,}/g,' ').replace(/,\s*,/g,',').replace(/[,.\s]+$/,'');}
  function evidenceText(f){return sentence(f.evidence).replace(/\s*→\s*/g,'에서 ').replace(/, 이전 /g,' (종전 ').replace(/\(종전 ([^,]+)(,|$)/g,'(종전 $1)$2');}
  // Write whole utterances, not a formal sentence with a casual suffix. A board is
  // a distribution of styles, not a persona shared by every poster.
  var NATIVE={
    transfer:['입단하고 나면 그 포지션에서 누구랑 경쟁할지가 제일 궁금함','옮긴 다음에 어느 자리에 쓰는지 보면 얼추 팀 생각도 알 수 있겠지','저는 이번 이동 자체보다는 새 팀에서 어떤 경쟁을 할지가 더 궁금합니다.','아 다음 시즌 유니폼 바뀌는 거 아직 안 익숙할 것 같아'],
    foreign:['외인은 시즌 초까진 진짜 모르겠더라 작년에 좋았어도 적응 못하면 힘들고','남은 외인 자리까지 어떻게 채우는지 봐야 될 듯','외국인 선수 한 명이 차지하는 비중이 커서, 초반에는 성적보다 적응을 좀 더 여유 있게 봤으면 합니다.','제발 올해 외인은 중간에 바꾸는 일 없이 끝까지 갔으면'],
    asia:['아쿼로 메우려는 자리가 어딘지를 봐야지','용병이랑 아쿼는 별개라 남은 자리도 궁금함','아시아쿼터 선수에게 당장 외국인 에이스급 성적을 요구할 필요는 없다고 봅니다.','이번엔 아쿼까지 명단 같이 보니까 재밌네'],
    release:['빠진 자리에 또 누가 들어올지가 문제임','다른 팀에서 다시 뛸 기회가 있었으면 좋겠다','계약이 끝났으니 이제 다른 자원을 어떻게 활용하는지 봐야겠죠.','그래도 우리 팀에서 뛴 시간이 있으니까 그냥 아쉽네'],
    retire:['아직 뛰던 모습 기억나는데 벌써 은퇴라니','막상 최종 기록 보면 새삼 오래 뛰었네 싶을 것 같다','선수를 오래 보다 보면 성적과 관계없이 기억에 남는 순간들이 있죠. 은퇴에는 박수를 보내고 싶습니다.','이름 보니까 갑자기 예전 시즌 생각남ㅠㅠ'],
    draft:['첫해부터 주전 기대하면 안됨 2군에서 자리부터 잡아야지','지명은 축하하고 일단 경기 나오는 거 기다리는 중','신인은 한 해 성적보다는 기회를 얼마나 꾸준하게 얻는지가 중요해 보입니다.','신인 발표 볼때가 제일 설레 일단 모두 잘 크길'],
    promotion:['올려놓고 벤치에만 두는 것보단 타석이든 이닝이든 좀 줬으면','처음 올라온 날부터 너무 큰 거 기대는 하지 말자','승격 직후 몇 경기로 판단하기보다 가능한 범위에서 출전 기회를 계속 주면 좋겠습니다.','드디어 올라왔네 너무 긴장하지 말고 잘했으면ㅠ'],
    club:['팀 구성부터 달라지면 일정 짜는 것도 일이겠네','올해는 다른 팀이랑 하는 야구도 더 신경쓰일듯','구단 수가 달라지면 단순 경기 수 비교보다는 승률을 보는 편이 맞겠습니다.','개막 언제 오냐'],
    pitcher:['볼이 빠른 것만 갖고 선발시키면 안되고 볼넷이랑 이닝 봐야 함','구위만 받쳐주면 짧게 막는 역할도 생각해 볼 만하지','제구는 좋지만 이닝 소화가 안 되는 유형도 있고, 반대로 이닝은 먹어도 볼넷이 많은 유형도 있어서 보직은 조금 더 보고 싶네요.','투수는 제발 아프지만 말길'],
    hitter:['타선에 같은 스타일만 모아두면 답답한 날이 너무 많더라','수비에서 빠지는 날 지명으로 돌릴 수 있나도 궁금함','공격 성적만으로는 주전을 논하기 어렵고, 같은 포지션에 누가 있는지도 중요하죠.','타선에서 자기 역할만 잘해도 너무 좋지'],
    prospect:['저 나이엔 잘한다 못한다 바로 갈라치기 좀 안했으면','퓨처스에서 몇 시즌 꾸준히 볼 수 있는 선수였으면 함','지금 보여주는 능력보다 앞으로 부족한 부분을 얼마나 채울 수 있는지가 중요하다고 생각합니다.','쑥쑥 커라 진짜'],
    depth:['선수 수는 많은데 한 자리 백업이 없으면 막상 시즌 중에 빡셈','선발 5명만 갖고 시즌 못나가고 야수도 주전만 뛰는거 아니잖음','인원은 충분해 보여도 포지션마다 대체 선수가 고르게 있는지가 관건입니다.','올해는 부상 시즌만 아니었으면 좋겠다'],
    standings:['아직 위아래 다 움직일 수 있지 한 시리즈에 승패 몇 경기씩 바뀌는데','여기서 연패만 안하면 그래도 해볼만할듯','남은 경기에서 연속으로 위닝시리즈를 가져갈 수 있을지가 더 중요해 보입니다.','순위표 자꾸 들어가보는 사람 나밖에 없냐'],
    leader:['이런 기록은 다른 선수들 숫자 같이 놓고 보면 얼마나 잘한 건지 체감됨','1위 하나 찍는 게 당연한 게 아니잖음','해당 부문 선두라는 점은 인정하고, 종합적인 기여도는 다른 기록을 함께 보는 게 맞겠죠.','이름 또 제일 위에 있어 좋다'],
    statPitch:['승수는 진짜 팀빨도 있어서 못박고 평가하기 싫음. 이닝이랑 삼진 볼넷도 같이 보면 좋겠고','평자 낮다고 다 에이스는 아니고 던진 이닝이 몇이냐가 중요하지','선발이라면 이닝, 불펜이라면 기용 상황에 더 비중을 둡니다. 평균자책점이 비슷해도 의미가 다를 수 있어요.','이닝도 같이 보고싶다 볼넷 몇개나 됐는지도'],
    statBat:['똑같이 3할 쳐도 장타 출루 다르면 타선에서 하는 역할이 다르긴 해','타율도 중요한데 볼넷 얻어주는 거 무시 못함','타격 성적을 볼 때 저는 OPS와 출루율을 조금 더 우선합니다. 타점은 팀 상황도 영향을 많이 받으니까요.','타석 들어설때마다 기대되는 타자가 됐으면 좋겠어'],
    ownSeason:['올해도 길었다 기록 정리해놓고 비시즌엔 좀 쉬자','한 시즌 기준으로 잘된 부분이랑 아쉬운 부분은 나눠 봐야 됨','시즌 성적과 팀 순위가 반드시 같이 움직이는 건 아니라 개인의 활약은 별도로 봤으면 합니다.','아 야구 이제 끝났다는게 갑자기 실감남ㅠ'],
    ownLive:['지금 페이스 그대로 오래 갈지가 문제지 성적은 시즌 말에 봐야함','남은 경기에서 성적이 또 달라질 수 있으니까','현재 성적도 의미는 있지만 남은 타석 또는 이닝을 생각하면 조금 더 추이를 지켜보고 싶습니다.','요즘처럼 경기 기록 하나씩 모아가는거 보는게 좋다'],
    ownContract:['연봉 오르면 기대치도 높아져서 결국 야구로 보여줘야지','구단 입장에서도 총액보다 기간 따라 부담 차이 클텐데','연봉만 따로 보면 판단이 어렵습니다. 직전 성적과 남은 계약 기간을 같이 보고 싶네요.','협상 끝났다는 소식이 제일 반가워 이제 야구하자'],
    honor:['상이야 여러 기준이 있고 일단 받은 선수 축하하는 게 맞지','개인상 받은 건 충분히 기뻐해도 됨','다른 후보에 대한 의견과 실제 수상자에 대한 축하는 구분하고 싶습니다.','이름 불리는 거 상상만 해도 좋다'],
    champion:['이 시즌은 그냥 실컷 즐기는거다 내년 걱정은 나중에','진짜 우승 시즌 지나면 가끔 순위표만 다시 찾아보게 됨','정규시즌부터 가을야구까지 결과가 잘 이어졌네요. 선수들이 고생했습니다.','다시 봐도 우리팀이 우승이라니ㅠㅠ'],
    milestone:['잘하는 시즌 한두번으로 찍을 수 있는 기록이 아니잖음','이제 다음 기록은 어디까지 갈지 궁금하다','누적 기록은 재능뿐만 아니라 선수 생활을 오래 유지하는 능력도 반영한다고 봅니다.','오래 봐온 팬들은 더 기분 좋겠다'],
    ownMove:['새 팀에서 기존이랑 똑같은 역할일지는 모르겠는데 자리 잘 잡았으면','이적하고 나서 첫 시즌 라인업 짜는거 궁금함','이전 팀에서의 역할과 새 팀에서의 역할은 달라질 수 있어 적응 기간을 주는 게 좋겠습니다.','새 유니폼 볼때까지 뭔가 실감 안날 것 같아'],
    ownDraft:['이제 진짜 프로 시작이네 첫해만 보고 판단하진 말자','잘하는 신인도 처음엔 적응할 시간 필요한거지','프로 입단 자체가 시작점이니 올해는 출전 기회를 충분히 얻었으면 합니다.','첫 시즌 너무 기대돼ㅠ']
  };
  var FORMAL_TITLES={
    transfer:['이적 관련해서 의견 궁금합니다','새 소속팀에서의 기용'],foreign:['외국인 영입에 대한 생각','외국인 구성 어떻게 보세요?'],asia:['아시아쿼터 선택은 괜찮아 보이나요?','아시아쿼터 기용 방향'],release:['계약 종료 이후 선수단 구성','대체 자원은 어떻게 되나요?'],retire:['은퇴 소식이 아쉽네요','지금까지 성적이 궁금합니다'],draft:['신인 지명 어떻게 보셨나요?','육성 방향에 대한 생각'],promotion:['콜업 후 기회가 얼마나 있을까요?','1군에서 어떤 역할을 맡을지'],club:['올해 리그 구성은 어떤가요?','시즌 일정에 대한 생각'],pitcher:['보직에 대한 의견 궁금합니다','이 투수 기용 어떻게 보세요?'],hitter:['라인업에서 어디가 좋을까요?','타격 외에 수비는 어떻게 보시나요?'],prospect:['장기적으로 기대할 만할까요?','육성 방향이 궁금합니다'],depth:['주전과 백업 구성이 어떤가요?','선수단 구성에 대한 생각'],standings:['현재 순위 어떻게 보시나요?','남은 일정이 중요하겠네요'],leader:['부문별 1위 기록','다른 기록도 함께 보셨나요?'],statPitch:['투구 성적에 대한 의견','이닝과 승패를 어떻게 평가하시나요?'],statBat:['타격 성적 어떻게 보세요?','출루율도 궁금합니다'],ownSeason:['올해 성적 총평','다음 시즌의 기대치'],ownLive:['시즌 중간 기록에 대한 의견','올해 남은 경기 기대합니다'],ownContract:['연봉 적정한가요?','계약 조건에 대한 의견'],honor:['수상 축하합니다','수상 결과 어떻게 보셨나요?'],champion:['우승 정말 축하합니다','시즌을 마치며'],milestone:['통산 기록 축하합니다','꾸준함이 인상적이네요'],ownMove:['이적 후 기용이 궁금합니다','새 팀에서는 어떤 역할일까요?'],ownDraft:['프로 입단 축하합니다','신인의 첫 시즌 기대합니다']
  };
  function boardTitle(f,board,i,r){
    var n=f.subject,t=f.teamNames&&f.teamNames[0]||'',line=fill(TALK[f.topic][i],{n:n}),alt;
    var data=f.recordLine||f.evidence||'',hr=data.match(/(\d+)홈런/),ops=data.match(/OPS\s+(\.?\d+(?:\.\d+)?)/),avg=data.match(/타율\s+(\.?\d+(?:\.\d+)?)/),era=data.match(/평균자책점\s+(\d+(?:\.\d+)?)/);
    if(r.chance(.66)&&['statBat','statPitch','ownSeason','ownLive'].includes(f.topic)){
      if(hr&&ops){var h=hr[1],v=ops[1];alt=board==='forum'?[n+' '+h+'홈런에 OPS '+v+' 정도면 주전감 아닌가요?',n+' OPS '+v+' 기록이 눈에 띄네요',n+' 타율과 장타를 어떻게 보세요?'][i]:board==='fan'?[n+' 홈런이 벌써 '+h+'개였음?',n+' OPS '+v+'구나',n+' '+h+'홈런까지 왔네'][i]:[n+' '+h+'홈런에 OPS '+v+'인데 타순 더 올릴만하지 않냐',n+' 생각보다 홈런이 '+h+'개나 되네',n+' OPS '+v+'이면 쓸만하지않음?'][i];}
      else if(era){var e=era[1];alt=board==='forum'?[n+' 평균자책점 '+e+'인데 이닝은 얼마나 되나요?',n+' 방어율 '+e+' 기록을 어떻게 보십니까?',n+' 선발과 구원 중 보직이 궁금합니다'][i]:[n+' 평자 '+e+'면 어느정도로 봄?',n+' 방어율 '+e+'인데 이닝까지 보면 어떠려나',n+' 승수보다 방어율 '+e+'에 눈가는데'][i];}
      else if(avg)alt=n+' 타율 '+avg[1]+(board==='forum'?'이면 출루율도 궁금하네요':'인데 출루율도 보고싶음');
    }else if(f.roster&&r.chance(.65)){
      var g=f.roster,stats=g.stats.filter(function(x){return Number.isFinite(x[0]);}),st=stats[i%Math.max(1,stats.length)],v=st&&Math.round(st[0]);
      if(Number.isFinite(g.age)&&i===2)alt=n+' '+g.age+'살 '+g.role+(board==='forum'?'이면 어떤 역할이 좋을까요?':'인데 어떨거같냐');
      else if(st&&i===1)alt=n+' '+st[1]+' '+v+(board==='forum'?'이면 어느 정도로 보시나요?':v>=85?'이면 기대해도 되는거아님?':v<65?' 좀 더 키울 수 있으려나':'인데 어떻게 평가함?');
      else alt=n+' '+g.role+(board==='forum'?'로 쓰는 방향이 맞을까요?':' 자리 경쟁 할만함?');
    }
    if(board==='forum')return r.chance(.33)?conversationalTitle(f,board,r)||alt||n+' '+FORMAL_TITLES[f.topic][i%2]:alt||n+' '+FORMAL_TITLES[f.topic][i%2];
    if(alt)line=alt;
    if(f.honor&&r.chance(.50))line=n+' '+f.honor+(r.chance(.5)?' 받았다!!!':' 축하한다');
    else if(f.mark&&r.chance(.6))line=n+' 벌써 통산 '+f.mark.n+f.mark.label+'임?';
    else if(f.standings&&r.chance(.52))line=n+' 지금 '+f.standings.rank+'위네';
    else if(f.pay&&r.chance(.6))line=n+' 연봉 '+f.pay+(r.chance(.45)?' 나왔구나':' 이정도면 어떰');
    else if(f.leader&&r.chance(.5))line=n+' '+f.leader.label+' 1위 ㄷㄷ';
    else if(f.roster&&f.roster.age&&f.topic==='prospect'&&r.chance(.55))line=n+' 아직 '+f.roster.age+'살이구나';
    else if(['transfer','ownMove','ownDraft','draft','promotion'].includes(f.topic)&&r.chance(.24)){
      var dest=f.teamNames[f.teamNames.length-1]||f.to;if(dest)line=n+' '+dest+(f.topic==='promotion'?' 1군 왔다':f.topic==='ownDraft'||f.topic==='draft'?' 신인이라네':' 가는거네');
    }
    if(r.chance(.34)){var opened=conversationalTitle(f,board,r);if(opened)line=opened;}
    if(board==='fan'&&t){var tag=t.startsWith('테스트 ')?t.slice(4):t.split(' ')[0];return tag+') '+(n===t?line.replace(n,'우리팀'):line).replace(/어떰\??$/,'어때?').replace(/뭐임\??$/,'뭐야?').replace(/보셈$/,'봐봐');}
    if(board==='fm'&&r.chance(.16)&&/어떰\??$/.test(line))return line.replace(/어떰\??$/,'어케 봄?');
    return line;
  }
  function conversationalTitle(f,board,r){
    var n=f.subject,t=f.teamNames[f.teamNames.length-1]||'',g=f.roster,data=f.recordLine||f.evidence||'',b=data.match(/(\d+)홈런/),a=data.match(/타율\s+(\.?\d+(?:\.\d+)?)/),e=data.match(/평균자책점\s+(\d+(?:\.\d+)?)/),v=data.match(/OPS\s+(\.?\d+(?:\.\d+)?)/),form=board==='forum',fan=board==='fan';
    if(f.topic==='ownContract'&&f.pay){
      if(f.contractRookie)return form?'신인 '+n+' 연봉 '+f.pay+'으로 시작이네요':r.pick(['신인 첫 연봉 '+f.pay+'라네 '+n,'드디어 프로 연봉 받는 '+n,'첫해 '+f.pay+'이구나 '+n]);
      return form?'연봉 '+f.pay+'의 '+n+', 어떻게 보시나요?':r.pick(['아 '+n+' 연봉 떴네','연봉 '+f.pay+'이면 '+n+' 이정도는 괜찮지않나',fan?'연봉봤어? '+n+' 올해도 잘하자':'연봉 공개된 '+n+' 금액 이거 맞음?']);
    }
    if(f.standings&&Number.isInteger(f.standings.rank)&&f.standings.rank>0)return form?'순위표 보니 '+n+'은 '+f.standings.rank+'위군요':r.pick(['아니 '+n+' 지금 '+f.standings.rank+'위였음?','순위표 보다가 '+n+' 승패 다시봄',fan?'우리 '+f.standings.rank+'위구나 '+n:'아직 '+n+' 순위 어떻게될지 모르지']);
    if(f.topic==='statBat'||f.topic==='ownLive'||f.topic==='ownSeason'){
      if(b&&v)return form?'홈런 '+b[1]+'개에 OPS '+v[1]+', '+n+'은 타순 어디가 나을까요?':r.pick(['홈런 '+b[1]+'개였네 '+n+' 타선 어디가 맞냐',fan?'나 '+n+' 홈런이 이렇게 많은줄 몰랐어':'OPS '+v[1]+' 찍은 '+n+' 좀 괜찮지않냐','근데 '+n+' 타율만큼 장타도 봐야함']);
      if(e)return form?'방어율 '+e[1]+'인 '+n+', 이닝 소화는 어떤가요?':r.pick(['평자 '+e[1]+'이면 '+n+' 성적 이닝도 봐야지','승수 말고 '+n+' 방어율부터 보게 됨']);
    }
    if(f.topic==='statPitch'&&e)return form?'평균자책점 '+e[1]+'인 '+n+', 기용을 어떻게 보셨나요?':r.pick(['평자 '+e[1]+'이면 '+n+' 어느 정도임','근데 승수보다 '+n+'이 먹은 이닝이 궁금함']);
    if(f.topic==='transfer'||f.topic==='ownMove')return form?'새 팀에서 '+n+'의 역할이 궁금합니다':r.pick(['근데 '+n+' 가면 '+t+'에서 누구랑 경쟁함?',fan?'아 이제 '+n+' 새 유니폼 보게 되는구나':'새 팀에서 '+n+' 바로 주전 가능?']);
    if(f.topic==='draft'||f.topic==='ownDraft')return form?'새로 들어온 신인 '+n+'은 어디서 기회를 얻을까요?':r.pick(['신인 '+n+' 처음 들어왔는데 잘 크면 좋겠다','올해 '+n+' 얼마나 볼수있으려나']);
    if(f.topic==='promotion')return form?'이번 콜업에서 '+n+'에게 기회를 줬으면 합니다':r.pick(['이왕 1군 올린거 '+n+' 좀 써봤으면','콜업 명단에 '+n+' 있네']);
    if(f.topic==='pitcher'&&g)return form?g.role+' '+n+'의 기용에 대해':r.pick(['우리 팀 아니라도 '+n+' 보직은 궁금하네','근데 '+g.role+'이면 '+n+' 어떤 야구할까']);
    if(f.topic==='hitter'&&g)return form?g.role+' 자리의 '+n+', 어떻게 평가하십니까?':r.pick(['쟁쟁한 '+g.role+' 자리에서 '+n+' 얼마나 뛸까','수비 포지션 놓고 보면 '+n+' 어떰']);
    if(f.topic==='prospect'&&g&&Number.isFinite(g.age))return form?'유망주 '+n+'의 장기 육성에 대해':r.pick(['아직 '+g.age+'살인 '+n+' 기다리면 되는거 아니냐','몇 년 지켜보고 싶은 '+n]);
    if(f.honor)return form?f.honor+' 수상한 '+n+' 축하합니다':r.pick([f.honor+' '+n+' 받았구나','올해 '+f.honor+' 수상자가 '+n+josa(n,'이라니/라니')]);
    if(f.mark)return form?'통산 '+f.mark.n+f.mark.label+'을 쌓은 '+n+'의 기록':r.pick(['벌써 '+f.mark.n+f.mark.label+' 채운 '+n,'통산 기록 보다가 새삼 놀란 '+n]);
    if(f.topic==='retire')return form?'은퇴 선수 명단에서 '+n+' 이름을 보니 아쉽습니다':r.pick(['은퇴 명단에 '+n+' 있네...','아 '+n+' 은퇴라니']);
    if(f.topic==='release')return form?'계약 종료된 '+n+'의 빈자리는 어떻게 채울까요?':r.pick(['빠지는 '+n+' 자리 대체 누가하려나','이번에 계약 끝난 '+n+' 아쉽다']);
    return '';
  }
  function localOpinions(f){
    if(f.topic==='ownContract'&&f.contractRookie)return ['신인 첫 계약이니까 당장 연봉으로 왈가왈부할 때는 아닌듯','프로에서 자리잡으면 다음 협상 때 더 받을 수 있겠지','신인의 첫 연봉이군요. 앞으로 실전 경험을 쌓으면서 성장했으면 합니다.','처음 받는 프로 연봉이라니 내 일도 아닌데 괜히 좋네'];
    if(f.topic==='ownContract'&&!f.lastPay)return ['처음 보는 연봉 조건이라 일단 성적을 봐야할듯','금액 자체보다 기회가 얼마나 있느냐가 궁금함','이전 연봉을 모르니 단순히 이번 금액만으로 평가하기는 어렵겠습니다.','계약 마쳤으면 이제 야구하자'];
    if(f.topic==='pitcher'&&f.roster&&f.roster.role==='RP')return ['불펜이면 승수보다 등판할 때 주자 잘 묶어두는 게 먼저 아닌가','연투 얼마나 버티는지도 중요한 보직이라','구원투수는 선발과 달리 짧은 이닝에서 위기를 막는 능력도 중요하죠.','불펜 많이 쓰지말고 관리도 잘해줬으면'];
    return NATIVE[f.topic];
  }
  function bodyStyle(f,board,r,kind){
    var native=localOpinions(f),fact=factProse(f,false),formal=factProse(f,true),choice=r.next(),subject=f.subject;
    // For short/social posts the title already carries the fact, so a reaction alone is normal.
    if(board==='forum'){if(choice<.42)return formal+'\n\n'+native[2];if(choice<.75)return formal;return native[2];}
    if(choice<.10&&kind===0)return '';
    if(choice<.35)return board==='fan'?native[3]:native[r.int(0,1)];
    if(choice<.59)return fact;
    if(choice<.80)return fact+'\n'+(board==='fan'?native[3]:native[r.int(0,1)]);
    // A minority of posts are longer and opinion-led; do not mechanically add fact lines.
    return (board==='fan'?native[3]:native[0])+'\n'+native[1];
  }
  function parentReply(parent,board,r,f){
    var text=parent.text||'',formal=board==='forum',answers=null;
    // Respond to the point the preceding person actually made; questions are not a
    // catch-all branch for every sentence ending in '?'.
    if(/연봉|돈|금액|계약|총액/.test(text))answers=formal?['금액만으로 판단하기보다 계약 조건과 기회를 같이 보는 게 맞겠죠.','첫 시즌이라면 성적을 기다려야 한다고 생각합니다.','저는 계약 기간이 길수록 구단의 위험도 커진다고 봅니다.']:['돈은 돈이고 야구는 일단 해봐야지','그 금액에 기회까지 주면 선수한테는 괜찮지 않을까','가격 얘기도 좋은데 난 몇 년 계약인지가 더 중요하다고 봄'];
    else if(/구위|제구|볼넷/.test(text))answers=formal?['제구가 안 되면 주자 쌓이고 한꺼번에 실점할 수 있어서 저도 구위만 보고 평가하진 않습니다.','구위가 괜찮아도 볼넷 많으면 선발로 길게 쓰기 어려울 수 있죠.','반대로 구위가 떨어지면 제구만 좋아서는 버티기 어렵다고 생각합니다.']:['구위도 구윈데 제구 먼저 안잡히면 선발은 빡세지','ㄴㄴ 볼넷 줄이는것도 중요하지만 맞아나가는 공도 봐야됨','카운트 유리하게 잡는게 먼저라 제구는 무시 못함'];
    else if(/이닝|승수|평자|삼진|방어율|선발|불펜/.test(text))answers=formal?['선발이 6이닝을 막는 것과 불펜이 한 이닝 막는 건 다르게 평가해야 한다고 생각합니다.','승패에 타선 영향도 있으니 이닝과 실점까지 함께 비교해야죠.','불펜이라면 등판하는 점수 차이와 주자 상황도 중요하겠네요.']:['ㅇㅇ 선발은 이닝 몇개 막는지가 진짜 중요하지','근데 불펜이면 위기에서 막아내는게 먼저잖아','승수만 놓고 에이스 정하긴 좀 그렇지 타선도 봐야지'];
    else if(/타율|장타|출루|타점|홈런|OPS/.test(text))answers=formal?['타점은 앞선 타자들의 출루에도 영향을 받으니 개인 타격 능력과는 나눠 보는 편입니다.','OPS가 높으면 타순을 조정할 근거는 되지만, 볼넷과 삼진 비율도 함께 보고 싶네요.','저는 타율 비중을 아주 작게 보지는 않습니다. 같은 OPS라도 타선 안에서 역할이 달라질 수 있으니까요.']:['ㄹㅇ 출루도 중요한데 둘 다 안되면 쓸데가 없긴 함','홈런 하나로 경기 분위기 확 바뀌는데 장타 무시할 순 없지','타점은 앞타자가 얼마나 나가주냐 따라 다른거 아님?','타율만 보고는 답 안나온다는거지 타율 안중요하단건 아님'];
    else if(/자원|자리|백업|포지션|타순|명단|라인업|보직|경쟁/.test(text))answers=formal?['다른 포지션에서 교체할 자원까지 고려해야겠네요.','주전만이 아니라 백업까지 누가 있는지 봐야 판단할 수 있을 듯합니다.','경쟁 선수가 있다면 무조건 자리를 보장할 필요는 없다고 봅니다.']:['ㄹㅇ 근데 주전 하나 빠지면 백업 누가하냐가 문제지','기존 주전 두고 바로 자리주는건 좀 아닌듯 경기에서 보여줘야함','감독이 어떤 식으로 쓰느냐에 따라 다르긴 하지'];
    else if(/은퇴|마지막|오래 뛰|고생|아쉽/.test(text))answers=formal?['그동안 뛰어 준 것만으로도 고마울 일이죠.','이제 이름 보기 어려워진다고 생각하니 아쉽네요.']:['그러니까 시간 너무 빠름','아 은퇴가 실감 안나네','고생했어 진짜'];
    else if(/축하|ㅠ|좋겠다|기대|잘했으면/.test(text))answers=formal?['기대만큼 좋은 시즌 보내길 바랍니다.','같은 생각입니다. 선수는 건강한 게 제일 우선이죠.']:['제발ㅠㅠ','진짜 잘됐으면','나도 그렇게 생각해','ㅇㅇ 다치지나 말길'];
    else if(/아직|기다|봐야|모르|어렵/.test(text))answers=formal?['결론을 내리기에는 이른 것 같지만 지금까지 보여준 부분은 평가할 수 있겠죠.','조금 더 지켜보자는 의견에 동의합니다.']:['ㅇㅇ 기다렸다가 보자','지금아예 판단하지 말자는 건 좀 아니긴함','나는 나중 성적이랑 비교해볼래'];
    else if(/\?|궁금|누가|어느|왜|언제|어떰|어때/.test(text))answers=formal?['그 부분은 저도 궁금합니다.','지금으로서는 더 지켜봐야 할 것 같네요.']:['나도 이거 궁금했는데','ㅇㅇ 아직 모르지','그게 제일 궁금함'];
    else answers=REPLIES[board]||REPLIES.gall;
    if(f&&f.rivals&&f.rivals.length&&/누구|자리|경쟁/.test(text))answers=formal?[f.rivals.join(', ')+'도 같은 포지션인 만큼 경쟁할 가능성이 있다고 봅니다.']:[f.rivals.join(', ')+'도 같은 자리잖아 그 선수들이랑 경쟁할듯'];
    if(f&&f.contractRookie&&/연봉|돈|금액|계약/.test(text))answers=formal?['신인이라 연봉을 놓고 지난 시즌과 비교할 수는 없겠죠.','첫해에는 실제 기회부터 얻는 게 중요해 보입니다.']:['신인한테 금액으로 부담 줄 필요없지','ㄹㅇ 첫해는 뛰는게 먼저임','잘하면 다음 계약때 받으면 되는거고'];
    return r.pick(answers);
  }
  function virtualNick(board,r,i){if(board==='fan')return i?i+'. 무명':'무명';if(board==='gall')return r.chance(.72)?'ㅇㅇ':r.pick(NICKS.gall);var heads=board==='sns'?['야구봄','9회말_직관','공놀이일기','외야에서','경기끝나면','야구하는날','선수응원계','파울라인']:board==='forum'?['주말야구','외야계단','가을만기다림','직관기록','변화구','경기끝까지','야구한팬','노히트','봄가을']:['백넷','시즌권','불펜관리좀','오늘도야구','투수교체','공보러옴','만루잔루','외야석','삼진주세요','좋은공'];return r.pick(heads)+(r.chance(.42)?(board==='sns'?'_':'')+r.int(1,99):'');}
  function sticker(r){return r.pick(STICKERS);}

  function topicalReplies(f){
    var n=f.subject,g=f.roster, t=f.teamNames[f.teamNames.length-1]||'',q=f.notice,s=f.standings,w=f.depth,l=f.leader,a=[];
    if(g){
      if(Number.isFinite(g.age))a.push(g.age<24?g.age+'살이면 아직 더 클 수 있지':g.age+'살이면 경험도 좀 있다고 봐야겠다');
      var st=g.stats.filter(function(x){return Number.isFinite(x[0]);});
      st.forEach(function(x){var v=Math.round(x[0]);a.push(x[1]+' '+v+'이면 '+(v>=85?'기대해 볼 만하지 않나':v<65?'좀 더 키워야겠는데':'경기에서 실제로 어떨지 궁금함'));});
      if(g.role==='선발투수')a.push(n+' 선발로 몇 이닝 먹어줄지가 궁금하다');
      else if(g.role==='구원투수')a.push(n+'은 필승조 경쟁부터 봐야겠네');
      else a.push(n+josa(n,'이/가')+' '+g.role+' 들어가면 백업을 누구로 쓸지 궁금하다');
    }
    if(q&&t&&['transfer','foreign','asia','promotion','draft','ownDraft'].includes(f.topic)){if(f.rivals&&f.rivals.length){var list=f.rivals.join(', ');a.push('같은 자리엔 '+list+'도 있으니 바로 주전 준다는 보장은 없지','기존에 '+list+'도 있는 자리라 '+n+josa(n,'이/가')+' 들어오면 경쟁 붙을 것 같은데');}else a.push(t+'에서 '+n+josa(n,'이/가')+' 얼마나 뛸지는 실제 기용하는 걸 봐야 알겠네');}
    if(q&&q.teamIds.length>1&&f.teamNames[0]!==t)a.push(f.teamNames[0]+' 입장에선 누가 그 자리 들어가냐가 중요할 듯');
    if(s){var diff=s.w-s.l;a.push(diff===0?'딱 5할이네':diff>0?'승패 마진 +'+diff+'이면 남은 일정도 중요하겠네':'승패 차이 '+Math.abs(diff)+'경기부터 줄여야겠다');if(s.rank)a.push(s.rank+'위면 아직 순위 변동 가능하겠지');}
    if(w)a.push('투수 '+w.pitchers+'명 중에서 실제 필승조 몇 명일까','육성 '+w.prospects+'명이면 그중 1군에 얼마나 올라오려나');
    if(l)a.push(l.label+' '+l.text+'는 다른 시즌이랑 비교해 보고 싶네');
    if(f.honor)a.push(f.honor+' 받은 건 축하할 일이지');
    if(f.mark)a.push('벌써 '+f.mark.total+f.mark.label+'까지 갔구나');
    if(f.pay){if(f.contractRookie)a.push('첫 연봉 '+f.pay+'이라고 성적부터 재촉할 필요는 없지');else if(f.lastPay)a.push('종전 '+f.lastPay+'에서 '+f.pay+'면 기대치도 같이 달라질 듯');else a.push('이번 연봉 '+f.pay+'인 건 알겠는데 앞으로 기회가 얼마나 있을까');}
    if(f.games)a.push('아직 '+f.games+'경기니까 끝까지 두고 봐야지');
    if(f.topic==='statBat'||f.topic==='statPitch'||f.recordLine){
      var data=f.recordLine||f.evidence, m=data.match(/타율\s+(\.?\d+(?:\.\d+)?)/), z=data.match(/(\d+)홈런/), e=data.match(/평균자책점\s+(\d+(?:\.\d+)?)/);
      if(m)a.push('타율 '+m[1]+'만 갖고 타격 괜찮다 별로다 단정하기는 그렇고 볼넷이랑 장타도 봐야할듯');
      if(z)a.push(Number(z[1])>=20?z[1]+'홈런이면 장타는 한 번 봐줄만 하지 않음? 타순 좀 다르게 줘봤으면 좋겠는데':'홈런 '+z[1]+'개인데 타석 수까지 같이 보고 평가하면 좋을 듯');
      if(e)a.push('평자 '+e[1]+'라고 다 같은 투수가 아니라 얼마나 많은 이닝을 저 정도로 막았는지까지 봐야 된다고 봄');
      var ops=data.match(/OPS\s+(\.?\d+(?:\.\d+)?)/);if(ops)a.push('OPS '+ops[1]+'네. 난 타율보단 출루랑 장타를 같이 보고 타순을 올릴지 정하는 쪽이 좋더라');
    }
    return a;
  }

  function inferStance(text,topic){
    text=String(text||'');
    if(/축하|우승했|우승함|받았네|받았다|달성|돌파|넘었|고생|성공|잘했다|기쁘|정상까지|꾸준함이/.test(text)||['honor','champion','milestone'].includes(topic))return 'celebrate';
    if(/은퇴|아쉽|계약 끝|계약 종료|부진|별로|어려울|무리|부담|불안|걱정|방출/.test(text)||['retire','release'].includes(topic))return 'concern';
    if(/[?？]|궁금|어떰|어때|어케|어떻게|어느|누가|하냐|맞냐|할까|나을까|인지/.test(text))return 'question';
    if(/기대|응원|좋겠|잘했으면|잘 크|잘됐|다치지|반갑/.test(text)||['ownDraft','draft','promotion'].includes(topic))return 'support';
    return 'analysis';
  }
  var MOOD_GENERIC={
    celebrate:{gall:['ㅊㅋ','와 ㄷㄷ','잘했다','크으','ㅇㅈ','고생했네','와 이건 인정'],fan:['너무 좋다ㅠㅠ','축하해!!!','고생했어 진짜','우리 진짜 잘했다','행복하다','와 너무 좋네'],fm:['오 ㄷㄷ','축하함','이건 인정','대단하다 진짜','고생했음','ㅋㅋ 잘했네'],forum:['축하드립니다.','정말 잘했습니다.','좋은 기록이네요.','꾸준히 잘해줘서 고맙네요.','박수 보냅니다.'],sns:['와','ㅊㅋㅊㅋ','진짜 멋있다','기쁜 소식ㅠ','ㄷㄷ','고생했어']},
    concern:{gall:['아쉽네','하...','좀 더 봐야지','걱정되네','이건 아깝지','그동안 고생했다'],fan:['아 너무 아쉽다','제발 잘 해결됐으면','ㅠㅠ','우리팀 어떡하냐','잘 됐으면 좋겠어','아이고ㅠ'],fm:['아쉽긴하다','흠','그래도 좀 보자','그건 아쉽지','아 이건 좀','다음이 중요하겠네'],forum:['아쉽네요.','걱정되는 부분도 있습니다.','다음 시즌을 조금 더 지켜보겠습니다.','그 점은 공감합니다.','다른 대안도 봐야겠네요.'],sns:['아쉽다ㅠ','아...','잘 풀렸으면','좀 기다려볼래','하','그동안 고생했어']},
    question:{gall:['ㅇㅇ 나도 궁금','글쎄','아직 모름','어떻게 될려나','더 봐야되지않냐','난 좀 다르게 봄'],fan:['나도 궁금했어','헐 그러게','어떻게 될까','나도 같이 볼래','그건 좀 다른 것 같아'],fm:['ㅇㅇ 궁금했음','그건 모르지','어케 되려나','글쎄','난 좀 다르게 봄'],forum:['저도 그 부분이 궁금합니다.','기존 상황을 같이 봐야겠네요.','저는 조금 다르게 생각합니다.','지켜봐야 알 듯합니다.'],sns:['나도 궁금했음','어케 될지 궁금','잘 모르겠어','더 봐야 할듯','오 그건 그렇네']},
    support:{gall:['잘해라','기대한다','일단 응원함','천천히 크자','ㅇㅇ 좀 보자'],fan:['잘했으면 좋겠어','파이팅ㅠㅠ','응원해','건강하자','천천히 크면 되지','나도 기대중'],fm:['응원한다','파이팅','기대된다','좋다','조금씩 기회 주자'],forum:['응원합니다.','좋은 시즌 되기를 바랍니다.','차근차근 성장했으면 합니다.','기회가 많이 주어졌으면 좋겠네요.'],sns:['응원함','잘하자','파이팅','건강하기만','기대중!']},
    analysis:GENERIC
  };
  function stancePool(pool,stance){
    function accepts(s){var tone=inferStance(s);if(stance==='celebrate')return tone==='celebrate'||tone==='support';if(stance==='concern')return tone==='concern'||tone==='analysis'||tone==='support';if(stance==='support')return ['support','celebrate','question','analysis'].includes(tone);if(stance==='question')return tone!=='celebrate';return true;}
    var preferred=pool.filter(accepts);return preferred.length||stance==='celebrate'?preferred:pool;
  }
  function generatedComments(o,f,post,r){
    var board=post.board,stance=post.stance||inferStance(post.title+' '+post.body,f.topic),factsPool=topicalReplies(f),rawPool=TALK[f.topic].slice(3).filter(function(x){return !(f.topic==='ownContract'&&(!f.lastPay||f.contractRookie)&&/작년|올랐|인상|깎/.test(x));}).concat(factsPool,localOpinions(f).filter(function(_,j){return board==='forum'?j===2:j!==2;})),generic=f.topic==='retire'?(board==='forum'?['그동안 고생하셨습니다.','시간 참 빠르네요.','오래 뛰어 주셔서 감사합니다.']:['아쉽다 진짜','고생했어','벌써 은퇴라니','그동안 수고했어','ㅠㅠ']):MOOD_GENERIC[stance][board]||GENERIC[board]||GENERIC.gall,pool=stancePool(rawPool,stance).concat(generic),n=r.chance(.12)?r.int(1,2):r.chance(.58)?r.int(3,7):r.int(8,13),out=[],used=new Set(String(post.body||'').split('\n'));post.stance=stance;
    for(var i=0;i<n;i++){
      var roots=out.filter(function(c){return !c.replyTo&&!c.sticker;}),parent=roots.length&&r.chance(.23)?r.pick(roots):null,replyTo=parent?parent.id:null,isSticker=i>0||stance==='celebrate'||stance==='support'?r.chance(board==='forum'?.055:board==='gall'?.19:.12):false, text='',icon=null,phrase=0,kind;
      if(isSticker){icon=sticker(r);kind='sticker';}
      else {
        var options=parent?uniq(stance==='celebrate'&&!/\?|궁금|아쉽/.test(parent.text||'')?generic:[parentReply(parent,board,r,f),parentReply(parent,board,r,f),parentReply(parent,board,r,f)]):(i===0&&['question','analysis','concern'].includes(stance)?(factsPool.length&&r.chance(.55)?stancePool(factsPool,stance):stancePool(rawPool,stance)):r.chance(.77)?(factsPool.length&&stance!=='celebrate'&&r.chance(.29)?stancePool(factsPool,stance):pool):generic);if(i===0&&f.rivals&&f.rivals.length&&/누구|경쟁/.test(post.title))options=[f.rivals.join(', ')+'도 같은 자리라 같이 경쟁할듯'].concat(options);var choices=options.filter(function(s){return !used.has(s)&&!(board==='forum'&&String(post.body).includes(s.slice(0,-1)))&&!String(post.body).includes(s)&&!String(post.title).includes(s);});if(!choices.length&&!parent)choices=generic.filter(function(s){return !used.has(s);});if(!choices.length)continue;
        text=r.pick(choices);used.add(text);phrase=options.indexOf(text);kind=parent?'reply':rawPool.includes(text)?'topic':'reaction';
        if(board==='forum'&&kind==='topic'){text=text.replace(/임$/,'입니다.').replace(/함$/,'하죠.').replace(/지$/,'죠.').replace(/네$/,'네요.').replace(/잖아$/,'잖아요.').replace(/듯$/,'듯합니다.').replace(/봐야지$/,'봐야죠.');}
      }
      out.push({id:post.id+'-c'+i,author:virtualNick(board,r,i+1),text:text,sticker:icon,up:board==='fan'?0:r.int(0,85),reaction:kind,stance:icon?'sticker':generic.includes(text)?stance:inferStance(text),phrase:phrase,contextKind:icon?'sticker':kind==='topic'?'topic':'none',reply:!!replyTo,replyTo:replyTo,virtual:true});
    }return out;
  }
  function titleKey(x){return [x.title,x.body||'',(x.paras||[]).join('\n')].join('\u001f');}
  function headline(f,i){var n=f.subject, e=evidenceText(f);if(f.honor)return i?n+', '+f.honor+'에 이름 올려':n+', '+f.honor+' 수상';if(f.mark)return i?n+', 통산 '+f.mark.n+f.mark.label+' 달성':n+', 통산 '+f.mark.n+f.mark.label+' 돌파';var map={transfer:[n+' 이적 확정',n+', 새 소속팀에서 출발'],foreign:[n+' 외국인 선수 계약',n+', 새 시즌 외인 구성에 합류'],asia:[n+' 아시아쿼터 합류',n+', 아시아쿼터로 새 출발'],release:[n+' 계약 종료',n+', 소속팀과 결별'],retire:[n+' 은퇴',n+', 선수 생활 마무리'],draft:[n+' 신인 지명',n+', 프로 무대 도전'],promotion:[n+' 1군 승격',n+', 1군 명단 합류'],club:[n+' 시즌 구단 구성',n+', 새 시즌 준비'],pitcher:[n+' 투수 명단 합류',n+' 시즌 투수진 구성'],hitter:[n+' 시즌 등록',n+' 새 시즌 야수진'],prospect:[n+' 육성 명단 등록',n+' 성장 계획'],depth:[n+' 새 시즌 선수단',n+' 선수단 구성 살펴보니'],standings:[n+' 시즌 순위',n+' 현재 승패 현황'],leader:[n+' 부문 선두',n+', 개인 기록에서 두각'],statPitch:[n+' 시즌 투구 성적',n+' 마운드 성적표'],statBat:[n+' 시즌 타격 성적',n+' 한 해 타격 기록'],ownSeason:[n+' 시즌 마무리',n+' 한 해 성적표'],ownLive:[n+' 시즌 중간 성적',n+' 현재까지 성적은'],ownContract:[n+' 연봉 공개',n+' 새 시즌 계약 조건'],honor:[n+' 시즌 시상 결과',n+', 수상의 영예'],champion:[n+' 정상에 올랐다',n+' 우승의 기쁨'],milestone:[n+' 통산 기록 경신',n+', 통산 기록 새 이정표'],ownMove:[n+' 소속팀 변경',n+', 새 팀 출발'],ownDraft:[n+' 프로 입단',n+', 프로 무대 첫발']};return map[f.topic][i%2];}

  function factProse(f,formal){
    var n=f.subject,t=f.teamNames[0]||'',to=f.teamNames[f.teamNames.length-1]||'',line=sentence(f.evidence),q=f.notice,g=f.roster, s=f.standings, w=f.depth, l=f.leader;
    function stmt(a,b){return formal?n+josa(n,'은/는')+' '+a+'.':b||a;}
    if(q){
      if(f.topic==='transfer'||f.topic==='foreign'||f.topic==='asia'){
        var cat=f.topic==='foreign'?'외국인 선수 ':f.topic==='asia'?'아시아쿼터 ':'';
        if(q.teamIds.length>1)return formal?n+josa(n,'이/가')+' '+t+'에서 '+to+josa(to,'으로/로')+' 옮긴다.':to+' 간대'+(q.body?' ('+sentence(q.body)+')':'');
        return formal?to+josa(to,'이/가')+' '+cat+n+josa(n,'을/를')+' 영입했다.':to+' 영입 명단에 있네'+(q.body?' ('+sentence(q.body)+')':'');
      }
      if(f.topic==='ownDraft')return formal?n+josa(n,'이/가')+' '+to+'에 입단했다.':to+'에 신인 들어왔네';
      if(f.topic==='ownMove')return formal?n+josa(n,'이/가')+' '+(t!==to?t+'에서 ':'')+to+(t===to?'에 남는다.':josa(to,'으로/로')+' 옮긴다.'):(t!==to?t+'에서 '+to+'로 옮겼네':to+'에 남는구나');
      if(f.topic==='ownSeason')return formal?n+'의 시즌 수상 및 기록: '+sentence(q.body)+'.':sentence(q.body);
      if(f.topic==='promotion')return formal?to+josa(to,'이/가')+' '+n+josa(n,'을/를')+' 1군에 등록했다.':to+' 1군에 올라왔네';
      if(f.topic==='draft')return formal?to+josa(to,'이/가')+' 신인 '+n+josa(n,'을/를')+' 지명했다.':to+'에서 지명했네';
      if(f.topic==='retire')return stmt((t?t+' 소속으로 ':'')+'선수 생활을 마쳤다','은퇴했네');
      if(f.topic==='release')return stmt((t?t+'에서 ':'')+'계약이 종료됐다',(t?t+'에서 ':'')+'계약 끝났대');
      if(f.topic==='club')return formal?sentence(q.title)+'.':sentence(q.title);
      // Actual own notice has award or debut facts in title and body; retain both as clean facts.
      return formal?sentence(q.title)+'. '+sentence(q.body)+'.':sentence(q.title)+'\n'+sentence(q.body);
    }
    if(g){
      var age=Number.isFinite(g.age)?g.age+'세 ':'',st=g.stats.filter(function(a){return Number.isFinite(a[0]);}).map(function(a){return a[1]+' '+Math.round(a[0]);}).join(', ');
      return formal?n+josa(n,'은/는')+' '+g.team+'의 '+age+g.role+josa(g.role,'이다/다')+'.'+(st?' 능력치는 '+st+josa(st,'이다/다')+'.':''):g.team+' '+age+g.role+(st?'인데 '+st:'');
    }
    if(s){var record=s.w+'승 '+(s.d?s.d+'무 ':'')+s.l+'패', rank=Number.isInteger(s.rank)&&s.rank>0?s.rank+'위':'';return formal?n+josa(n,'은/는')+' '+record+'로 '+(rank?rank+'에 올라 있다.':'시즌을 치르고 있다.'):'지금 '+record+(rank?'로 '+rank:'');}
    if(w)return formal?n+' 등록 선수는 '+w.players+'명이다. 투수 '+w.pitchers+'명, 야수 '+(w.players-w.pitchers)+'명이며 육성 명단에는 '+w.prospects+'명이 있다.':'명단에 투수 '+w.pitchers+'명 야수 '+(w.players-w.pitchers)+'명이고 육성 '+w.prospects+'명 있네';
    if(l)return formal?n+josa(n,'이/가')+' '+l.label+' '+l.text+'로 해당 부문 선두에 올랐다.':l.label+' '+l.text+'로 1위함';
    if(f.mark)return formal?n+josa(n,'이/가')+' 통산 '+f.mark.n+f.mark.label+josa(f.mark.label,'을/를')+' 돌파했다. 현재 누적 기록은 '+f.mark.total+f.mark.label+josa(f.mark.label,'이다/다')+'.':'통산 '+f.mark.n+f.mark.label+' 넘었고 지금 '+f.mark.total+f.mark.label+'임';
    if(f.honor)return formal?n+josa(n,'이/가')+' '+f.honor+josa(f.honor,'을/를')+' 수상했다. 시즌 성적은 '+f.recordLine+josa(f.recordLine,'이다/다')+'.':f.honor+' 받았네\n'+f.recordLine;
    if(f.pay)return formal?n+'의 이번 시즌 연봉은 '+f.pay+josa(f.pay,'이다/다')+'.'+(f.lastPay?' 종전 연봉은 '+f.lastPay+'였다.':'')+(f.years?' 계약 기간은 '+f.years+'년이다.':''):'연봉 '+f.pay+(f.lastPay?' (작년 '+f.lastPay+')':'')+(f.years?', '+f.years+'년 계약':'');
    if(f.to)return formal?n+josa(n,'이/가')+' '+(f.from&&f.from!==f.to?f.from+'에서 ':'')+f.to+(f.topic==='ownDraft'?'에 입단했다.':f.from===f.to?'에 남는다.':josa(f.to,'으로/로')+' 옮긴다.'):(f.from&&f.from!==f.to?f.from+'에서 ':'')+f.to+(f.topic==='ownDraft'?'에서 프로 생활 시작이네':f.from===f.to?'에 남는구나':'로 옮겼네');
    if(f.topic==='champion')return formal?n+josa(n,'이/가')+' 시즌 우승을 차지했다.'+(f.playerName?' '+f.playerName+'의 정규시즌 성적은 '+f.recordLine+josa(f.recordLine,'이다/다')+'.':''):'우승함'+(f.playerName?'\n'+f.playerName+' 성적 '+f.recordLine:'');
    if(f.recordLine)return formal?n+josa(n,'은/는')+' '+t+'에서 '+(f.games?f.games+'경기에 나서 ':'')+f.recordLine+josa(f.recordLine,'을/를')+' 기록했다.':(f.games?f.games+'경기 ':'')+f.recordLine;
    if(f.topic==='statBat'||f.topic==='statPitch')return formal?n+josa(n,'은/는')+' '+line+josa(line,'을/를')+' 기록했다.':line;
    return line;
  }

  function newArticles(o,list,catalog){
    var seen=new Set(list.map(titleKey)),ids=new Set(list.map(function(x){return x.id;}));
    catalog.forEach(function(f){
      var major=f.own||f.key.indexOf('notice-')===0||['leader','depth','standings'].includes(f.topic),n=major?2:1;
      for(var i=0;i<n;i++){
        var key='story-'+f.key+'-'+i, paras=[factProse(f,true)];
        if(i&&f.details&&f.details.length)paras.push('주요 세부 성적은 아래 기록표에서 볼 수 있다.');
        var item={id:key,section:f.own?'내 선수':['transfer','foreign','asia','ownMove'].includes(f.topic)?'이적':['draft','ownDraft','prospect'].includes(f.topic)?'지명':'리그',priority:(f.priority||20)-i*3-30,date:f.year,title:headline(f,i),sub:f.teamNames.join(', '),paras:paras,own:!!f.own,ids:f.ids,teamIds:f.teamIds,teamNames:f.teamNames,subject:f.subject,source:f.source,evidence:f.evidence,templateType:f.topic,articleForm:i?'후속':'단신',angle:i+1,lens:'topic',structure:i,virtual:true};
        if(f.details&&f.details.length)item.table={title:'시즌 기록',rows:f.details.map(function(r){return r.slice();})};
        var signature=titleKey(item);if(!ids.has(key)&&!seen.has(signature)){ids.add(key);seen.add(signature);list.push(item);}
      }
    });return list.sort(function(a,b){return b.priority-a.priority||a.id.localeCompare(b.id);});
  }
  // Fictional fan opinions are derived from public baseball facts, not ratings.
  function fanVoice(o,f,post,r){
    var n=f.subject, team=f.teamNames[0]||'', role=f.roster&&f.roster.role, data=f.recordLine||f.evidence||'',
      fact=o.playerFacts&&o.playerFacts[f.ids[0]], raw=(o.leaguePlayers||[]).find(function(x){return (x.id&&f.ids.includes(x.id))||x.name===n&&x.team===team;}),
      isP=f.topic==='statPitch'||role==='선발투수'||role==='구원투수'||fact&&fact.side==='P'||f.topic==='ownLive'&&/평균자책점/.test(data),
      age=fact&&fact.age||f.roster&&f.roster.age,
      roster=(o.snapshot&&o.snapshot.players)||[], q=roster.find(function(p){return f.ids.includes(p.id);})||roster.find(function(p){return name(p)===n&&f.teamIds.includes(p.club);}),
      N=function(re){var m=String(data).match(re);return m?Number(m[1]):null;},
      avg=N(/타율\s*(\.?\d+(?:\.\d+)?)/),ops=N(/OPS\s*(\.?\d+(?:\.\d+)?)/i),
      era=N(/평균자책점\s*(\d+(?:\.\d+)?)/),win=N(/(\d+)승/),hr=N(/(\d+)홈런/),
      games=fact&&fact.games||raw&&raw.games||f.games||0,
      sample=fact?fact.sample:games>=15||!!(raw&&raw.table&&raw.table.some(function(x){return /^(경기|출장)$/.test(x[0])&&Number(x[1])>=15;})),
      positive=isP?era!==null&&era<=3.4:ops!==null&&ops>=.83,negative=isP?era!==null&&era>=5:ops!==null&&ops<.66,
      table=o.liveTeamRows||[], day=Math.max(o.managerDay||0,...table.map(function(t){return (+t.w||0)+(+t.l||0)+(+t.d||0);}),0),
      late=day>=110&&table.length===10, topic=f.topic, angle='', picks, replies, dissent, body;
    var pair=function(a,b,c){picks=a;replies=b;dissent=c||[];};
    if(['statBat','statPitch','ownLive','ownSeason'].includes(topic)){
      if(sample&&positive){
        angle='support';
        if(!isP&&avg!==null&&avg<.265&&ops>=.83&&r.chance(.6)){
          pair([n+' 타율만 보고 빼라는건 뭐냐',n+' 출루장타 다 되는 애한테 왜 그럼?',n+' 저 타율에 저 OPS면 오히려 귀한 거 아님?'],['볼넷 장타가 있는데 단타 하나 더 친다고 그게 더 좋은건 아님','타율만 보는 사람들 많네','타선에 저런 유형 필요함'],['그래도 득점권에서 어떤지는 봐야지','타율이 아쉬운 건 맞는데']);
          body='안타 몇 개 못 쳐도 출루하고 장타 치는 게 더 무섭지 않냐';
          if(raw&&Number.isFinite(raw.wrcPlus)&&raw.wrcPlus>=120&&r.chance(.20))body='wRC+ '+Math.round(raw.wrcPlus)+'인데 타율만 가지고 평가하는 건 좀 그렇지 않냐';
        }else{
          pair(isP?[n+' 없었으면 마운드 진짜 어쩔뻔',n+' 이게 선발이지',n+' 이 선수 없으면 큰일나는 거 아니냐']:[n+'한테 절하고 야구 봐라',n+' 그냥 타선에서 빼면 안되는 선수임',n+' 진짜 잘한다 다음에도 믿고 간다',n+' 얘는 꾸준히 써야 함',n+' 좀 더 주목 받았으면',n+' 요즘 잘한다는 말이 부족함'],isP?['이런 투수 하나가 팀을 살리지','요즘 믿고 볼 수 있는 몇 안되는 선수','저 정도면 밥값 제대로 하는중']:['이 선수한테는 뭐라 못하겠더라','저런 타자가 타선에 더 있어야지','그냥 믿고 쓰자'],['너무 의존하는 것도 문제임','시즌 끝까지 컨디션 관리했으면']);
          body=r.pick(['ㅇㅅㅇㅌㅅ','요즘 야구 보면서 이 선수 때문에 그나마 웃는다','일단 라인업에 이 선수 있는 것부터 마음 편함','내일도 잘 부탁합니다']);
        }
      }else if(sample&&negative){
        angle='concern';
        pair(isP?[n+' 계속 저러면 마운드 답 없는데',n+' 때문에 투수 운영 꼬이는 거 아닌가',n+' 보직 좀 바꾸면 안되냐']:[n+' 타선에서 흐름 끊기는거 너무 답답함',n+' 이정도면 자리 경쟁 붙여야지',n+' 계속 기회 주는게 맞냐',n+' 다른 조합 좀 써보면 안되냐',n+' 타순은 한번 내려보자',n+' 올 시즌 반등 가능한 거냐'],isP?['불펜만 갈아넣는 야구는 이제 그만 보고싶다','투수 운영 좀 과감하게 바꿔봤으면','다른 투수 기회도 줘야지']:['한 선수 자리 때문에 다른 애들 기회도 막히는 느낌','타순 조정이라도 해봐라','대체 자원 누군지부터 봐야 됨'],['선수 하나한테 모든 책임을 돌리는건 아니지',age&&age<=23?'아직 어린 선수인데 경험 더 주자':age&&age>=35?'베테랑도 쉬어야지. 휴식부터 주자':'반등할 수도 있으니 역할 바꿔보는 게 낫겠음']);
        body=r.pick(['이 선수 한명 탓으로 끝낼 문제가 아니긴 한데 답답하다','계속 같은 조합 돌리면 뭐가 달라지냐','일단 다른 선택지도 보여줬으면']);
      }else{
        angle='question';
        pair([n+' 좀 더 볼 생각 있는 사람?',n+' 기용 어떻게 해야 된다고 봄',n+' 지금 판단하기는 애매하지 않나',n+' 얘기만 나오면 의견 갈리네',n+' 아직은 기다리는 쪽임',n+' 다음 시리즈까지 보고 말하자',n+'한테 기회를 얼마나 줄 것 같냐',n+' 지금 벌써 빼라는 사람 있음?',n+' 올 시즌 역할이 궁금함',n+' 요즘 야구 보면서 생각났는데'],['한 경기 보고 내려치지는 말자','대체 누구 쓸 건데','자리 경쟁은 시켜야지'],['그렇다고 계속 기다리는 것도 답은 아니지','감독 선택이 궁금함']);
        body=!sample?'표본 얼마 안되는데 벌써 결론 내는 거 너무 빠름':age&&age>=35?'체력 안배부터 했으면 좋겠다':age&&age<=23?'어린 선수 기회 좀 제대로 줘보자':'한쪽 말만 맞다고 하기는 어려운듯';
      }
      // Compare foreign players only when both roster identities and season results exist.
      var foreign=fact&&fact.foreign||q&&q.foreignCategory;
      if(foreign&&sample&&r.chance(.25)){
        var comparables=(o.leaguePlayers||[]).filter(function(x){var rp=roster.find(function(p){return p.id===x.id||name(p)===x.name&&o.teamName(p.club)===x.team;});return x.id!==f.ids[0]&&x.team!==team&&x.side===(isP?'P':'B')&&(x.foreign||rp&&rp.foreignCategory)&&(x.sample||x.games>=15);});
        if(comparables.length){var other=r.pick(comparables),field=isP?/평균자책점\s*(\d+(?:\.\d+)?)/:/OPS\s*(\.?\d+(?:\.\d+)?)/i, mm=String(other.line).match(field), ownValue=isP?era:ops, otherValue=mm?Number(mm[1]):null;
          if(ownValue!==null&&otherValue!==null&&Math.abs(ownValue-otherValue)>(isP?.65:.08)){
            var better=isP?ownValue<otherValue:ownValue>otherValue;
            angle=better?'support':'concern';
            pair(better?[team+' 외인 '+n+' 잘 데려온 거 맞네',n+' 요즘 '+other.team+' '+other.name+'보다 더 괜찮지 않냐']:['다른 팀 외인 '+other.name+' 보니까 부럽네',n+'이랑 '+other.name+' 비교하면 좀 아쉽다'],better?['성적으로 보여주는 중이긴 함','외인 자리는 이 정도 해줘야지','이 페이스 오래 갔으면']:['외인 한 자리 차이가 크긴 하지','그 자리에서 더 해줘야 팀도 편한데','계약 끝나기 전에 성적 더 봐야됨'],['다른 구장과 상대도 달라서 단순 비교는 조심해야지']);
            body=better?'지금 시즌 기록만 놓고 보면 우리 쪽이 앞서는 듯':'적어도 올해 지금까지 기록 기준으로는 아쉽긴 하다';
            post.ids=uniq(post.ids.concat(other.id));post.teamIds=uniq(post.teamIds.concat(other.teamId));post.teamNames=uniq(post.teamNames.concat(other.team));
          }
        }
      }
      // Numeric records are discussion prompts only when notable, never projections.
      if(sample&&r.chance(.14)&&((isP&&win>=10)||(isP&&era>=2&&era<3)||(!isP&&hr>=30))){
        angle='support';pair([n+(isP&&win>=10?' 두자릿수 승수 채웠네':isP?' 2점대 ERA 실화냐':' 30홈런 넘겼다')],['꾸준하게 해주는 게 진짜 대단','이 기록은 인정해야지','시즌 끝까지 부상 없이 가자'],['개인 기록도 좋지만 팀도 같이 잘했으면']);
        body=isP&&win>=10?win+'승은 진짜 쉽지 않은데':isP?'평균자책점 '+era.toFixed(2):hr+'홈런. 이정도면 박수 쳐야지';
      }
    }else if(f.roster&&['hitter','pitcher','prospect'].includes(topic)){
      var peers=q?roster.filter(function(p){return p.id!==q.id&&p.club===q.club&&p.isP===q.isP&&(q.isP?p.role===q.role:p.pos===q.pos);}).map(name).filter(Boolean):[];
      angle='question';
      pair(role==='선발투수'?[n+' 선발 한 자리 줘보면 어떨까',n+' 로테 들어가면 어떻게 될까',n+'은 몇 선발로 나올 거 같음',n+' 선발 경쟁 붙여볼 만하지 않냐',n+' 롱릴리프로 먼저 써보는건 어떰']:role==='구원투수'?[n+' 불펜에서 어느 역할이 맞냐',n+' 필승조로 한번 써보면 어떰',n+' 구원투수 기회 좀 더 줬으면',n+' 불펜 승부처에 나오는거 기대중']:[n+' 주전 경쟁 한번 보고싶다',n+' 자리 경쟁 좀 붙였으면 좋겠음',n+'은 백업으로 계속 둘건가',n+' 보고 싶다는 팬들 꽤 있네',n+' 수비 자리 어디로 가려나',n+' 라인업 후보에 넣어봤으면'],['기존 선수랑 경쟁시켜보자','한 시즌 낼 수 있는 역할이 궁금함','명단만 보고 판단은 못하지'],['기회 줘야 확인할 수 있는거 아님?','섣불리 주전 확정은 하지말자']);
      body=peers.length?r.pick([peers[0]+'랑 같은 자리인데 둘 중 누구 먼저 쓸 거 같음?',peers[0]+'도 있고 경쟁 시켜봤으면']):age&&age>=35?'무리시키지 말고 경험 활용할 수 있는 역할이 좋지 않을까':age&&age<=23?'올해 좀 경험 쌓게 해줬으면':'경기 들어가면 어떤 모습일지 궁금하네';
    }else if(topic==='depth'){
      var mine=roster.filter(function(p){return f.teamIds.includes(p.club);}), sp=mine.filter(function(p){return p.isP&&p.role==='SP';}),rp=mine.filter(function(p){return p.isP&&p.role==='RP';}), positions=['C','1B','2B','3B','SS','LF','CF','RF'],thin=positions.find(function(pos){return mine.filter(function(p){return !p.isP&&p.pos===pos;}).length<2;});
      angle='question';
      if(sp.length<5&&mine.length){pair([n+' 선발 뎁스 이대로 괜찮냐',n+' 로테 한두 자리 더 필요하지 않나'],['불펜으로 메꾸면 시즌 길어서 힘들지','선발 후보 좀 더 만들어야지','부상 변수도 있는데'],['아직 시즌 중에 어떻게 굴릴지 모르잖아']);body=r.pick([n+' 선발진 보면 대체 선발 누가 들어올지 걱정됨',n+' 로테에서 한 자리 비면 누가 메꾸냐',sp.length?name(sp[0])+' 다음 로테 대안도 생각해야 하는데':'일단 선발 후보부터 찾았으면']);}
      else if(rp.length<7&&mine.length){pair([n+' 불펜 뎁스 좀 채워라',n+' 이 멤버로 불펜 운영 어케함'],['예비 자원이 있어야 쉬게 하지','필승조만 계속 쓰면 곤란함','선발만 가지고 야구하는거 아니잖아'],['명단보다 실제 보직도 봐야지']);body=r.pick([n+' 필승조 쉬게 해줄 투수가 필요해 보임',n+' 불펜 운영할 때 대체 자원 누구 있지?',rp.length?name(rp[0])+' 말고도 불펜 자원 꾸준히 발굴했으면':'불펜 후보 먼저 확보하자']);}
      else if(thin&&mine.length){var label={C:'포수','1B':'1루','2B':'2루','3B':'3루',SS:'유격수',LF:'좌익수',CF:'중견수',RF:'우익수'}[thin];pair([n+' '+label+' 백업 누가 있음?',n+' '+label+' 뎁스 좀 불안하지 않냐'],['주전 빠지면 누가 나오냐는 거지','그 자리는 백업 꼭 있어야 됨','이래서 멀티포지션이 중요한듯'],['훈련으로 다른 선수도 기용할 수 있지']);var at=mine.find(function(p){return !p.isP&&p.pos===thin;});body=r.pick([n+' '+label+'은 주전 빠지면 누가 들어갈거임',at?name(at)+' 쉬는 날 '+label+' 대체로 누가 나옴?':n+' '+label+' 누굴 주로 쓸지 궁금한데',n+' '+label+' 쪽은 등록 명단만 보면 백업이 더 필요해 보임']);}
      else{pair([n+' 올해 뎁스 좀 괜찮아 보임?',n+' 대체 자원까지 보니까 궁금한데'],['주전이랑 백업 격차가 문제지','실제로 기용을 해야 알겠지','체력 관리 좀 해줬으면'],['일단 명단은 나쁘지 않아보임']);body=r.pick([n+' 주전만 계속 쓰지 말고 백업도 봤으면',n+' 긴 시즌 생각해서 골고루 기용해봤으면',n+'은 선수층을 실제 경기에서 어떻게 활용하나 궁금함']);}
    }else if(f.standings){
      var s=f.standings,d=s.w-s.l,rank=s.rank;
      angle=d>0?'support':d<0?'concern':'question';
      pair(d>0?[n+' 이대로만 가자 제발',n+' 요즘 순위표 볼 맛 나네',n+' 이 맛에 야구 본다',n+' 지금 너무 행복한데',n+' 올해 느낌 좀 다르다',n+' 이 기세 안 꺾였으면',n+' 팬들 요즘 웃는날 많네',n+' 순위 볼때마다 기분 좋아짐',n+' 아직 설레발은 금지다']:d<0?[n+' 야구 보는게 왜 이렇게 힘드냐',n+' 이러다 시즌 말에 후회한다',n+' 반등할 타이밍 놓치지 말자',n+' 경기 좀 편하게 보고 싶다',n+' 다음 시리즈가 진짜 중요함',n+' 뭔가 바꿔야 하지 않냐']:[n+' 제발 연패만 하지말자',n+' 이 팀 반등 가능하냐',n+' 제자리에서 계속 맴도네',n+' 이제 치고 올라갈때 됐는데',n+' 순위표 볼때마다 복잡함'],d>0?['이 분위기 쭉 가보자','좋다 좋다','지금부터가 더 중요함']:d<0?['하 답답하다','타선이든 마운드든 뭔가 바꿔야됨','다음 시리즈는 꼭 잡자']:['시리즈 하나만 잡아도 달라질 수 있음','일단 더 지켜보자'],['순위는 시즌 끝까지 봐야지']);
      var near=table.filter(function(t){return t!==s&&Number.isInteger(t.rank)&&Number.isInteger(rank)&&Math.abs(t.rank-rank)===1;}), rival=near.length?o.teamName(near[0].teamId||near[0].team||near[0].id)||'':'', early=day<35;
      if(d>0) body=r.pick([
        n+' 승패 마진 플러스인 거 보기 좋네 이대로만 가자',
        rival?n+' 요즘 순위표 보면서 '+rival+' 결과까지 챙겨보게 되네':n+' 이 흐름 오래 가면 좋겠다',
        early?n+' 초반에 점수 벌어두면 시즌 중에 좀 편하지 않을까':n+' 지금 순위에서 더 내려가지만 않았으면 좋겠다',
        rank===1?n+' 선두 지키는 게 진짜 중요하다':n+' 더 올라갈 여지 있을 때 잡아야지',
        '설레발은 금지인데 '+n+' 야구 보는 맛은 확실히 살아남'
      ]);
      else if(d<0)body=r.pick([
        n+' 지금 승패 마진부터 줄여야 함',
        rival?n+' '+rival+'이랑 경쟁하려면 다음 시리즈 잡아야지':n+' 다음 시리즈에서 분위기 좀 바꿔라',
        early?n+' 초반이라고 안심하다 계속 밀릴까봐 걱정임':n+' 남은 경기라도 좀 살아나자',
        n+' 결과 볼 때마다 마음이 복잡하다 그래도 다음 경기 봐야지',
        '제발 '+n+' 이번에는 반등하는 거 보고싶다'
      ]);
      else body=r.pick([n+' 이제부터 어디까지 올라갈지 궁금함',rival?n+' '+rival+'이랑 엎치락뒤치락하는 구간인가':n+' 승패 균형 깨고 올라가보자',n+' 가끔 이기는 걸로는 부족해 꾸준히 가야지']);
      if(day>=20&&Number.isFinite(s.rs)&&Number.isFinite(s.ra)&&r.chance(.36)){
        var rate=function(t,k){return (+t[k]||0)/Math.max(1,t.w+t.l+(t.d||0));}, valid=table.filter(function(t){return Number.isFinite(t.rs)&&Number.isFinite(t.ra)&&t.w+t.l>=20;}), low=valid.length>=4&&valid.filter(function(t){return rate(t,'rs')>rate(s,'rs');}).length>=valid.length-2, high=valid.length>=4&&valid.filter(function(t){return rate(t,'ra')<rate(s,'ra');}).length>=valid.length-2;
        if(low||high){angle='concern';pair(low?[n+' 타선 좀 살아나야 하는거 아니냐',n+' 점수내는 게 너무 힘들다',n+' 타선 약점 어떻게 메꾸냐']:[n+' 마운드부터 정리해야 할 듯',n+' 실점 좀 줄여보자 진짜',n+' 투수진 안정이 먼저 아닌가'],low?['타선 살아야 투수들도 숨통 트이지','출루라도 좀 늘렸으면','장타 있는 타자 더 필요한가']:['선발 불펜 같이 봐야지','투수 한두명으로 해결 안됨','기용도 같이 바꿔야지'],['한쪽만 탓할 문제는 아니고 팀 전체 문제임']);body=low?r.pick([n+' 리그 다른 팀이랑 경기당 득점 비교하면 타선 쪽이 아쉬움',n+' 한 경기당 내는 점수가 리그에서 적은 편이면 타순부터 봐야지']):r.pick([n+' 경기당 실점이 리그에서 많은 편인데 마운드부터 보자',n+' 다른 팀보다 실점이 많으니까 투수진 정비가 우선 아닌가']);}
      }
      if(late&&rank>=4&&rank<=7&&r.chance(.7)){
        var fifth=table.find(function(t){return t.rank===5;}),remaining=Math.max(0,144-s.w-s.l-(s.d||0));
        if(fifth&&rank!==5){var gap=((fifth.w-s.w)+(s.l-fifth.l))/2;angle='question';pair([n+' 가을야구 경우의 수 슬슬 보냐',n+' 5위 경쟁 이제 한 경기 한 경기 중요하네'],['직접 맞대결 잡는게 중요하지','다른 팀 결과도 이제 신경 쓰임','연패만은 진짜 막아야 함'],['잔여 일정 변수 많아서 확정 얘기는 아직']);body='남은 '+remaining+'경기, 5위와 '+(gap===0?'동률':Math.abs(gap)+'경기 '+(gap>0?'차이':'앞서 있음'))+'. 이제부터 결과에 따라 달라질듯';}
      }
    }else return false;
    if(['statBat','statPitch','ownLive','ownSeason'].includes(topic)&&body&&!body.includes(n)&&!/\d|ㅇㅅㅇㅌㅅ/.test(body)){body=r.pick([n+' '+body,team&&(body+' '+team+'에서 어떤 식으로 써야할지 고민됨')||n+' '+body,body+' '+n+'은 어떻게 봄?']);}
    post.title=r.pick(picks);post.body=body;post.stance=angle;post.fanVoice=true;
    if(post.board==='sns'&&angle==='support'&&r.chance(.35))post.title=n+' 오늘도 응원합니다';
    if(post.board==='sns'&&r.chance(.16))post.body='';
    if(post.board==='forum'&&r.chance(.45))post.title=post.title.replace(/냐$/,'나요?').replace(/어떰$/,'어떨까요?').replace(/임$/,'입니다').replace(/없는데$/,'없어 보이네요');
    // Preserve factual source and search details; never display hidden player scores.
    if(f.roster)post.evidence=[team,role].filter(Boolean).join(' / ');
    var comments=[], pool=replies.concat(dissent), remaining=pool.slice(), count=r.int(4,7);
    for(var i=0;i<count;i++){
      var icon=i>1&&r.chance(.16)?sticker(r):null, txt='', disagree=false;
      if(!icon){var opts=remaining.length?remaining:['ㄹㅇ','ㅇㅈ','ㅋㅋ','그러게'];txt=r.pick(opts);remaining=remaining.filter(function(v){return v!==txt;});disagree=dissent.includes(txt);if(comments.some(function(c){return c.text===txt;}))continue;}
      comments.push({id:post.id+'-fan'+i,author:virtualNick(post.board,r,i),text:txt,sticker:icon,up:r.int(0,50),reaction:icon?'sticker':'topic',stance:icon?'sticker':disagree?'analysis':angle,virtual:true,reply:false,replyTo:null});
    }
    if(comments.length>2&&r.chance(.5)&&!comments[1].sticker){comments[2].reply=true;comments[2].replyTo=comments[1].id;}
    post.comments=comments;
    return true;
  }

  function newThreads(o,list,catalog){
    var seen=new Set(list.map(titleKey)),ids=new Set(list.map(function(x){return x.id;}));
    catalog.forEach(function(f){
      var major=f.own||f.key.indexOf('notice-')===0||['leader','depth','standings'].includes(f.topic),n=major?3:2,forms=[0,1,2];
      for(var i=0;i<n;i++){
        var r=o.rng([o.cid,o.seasonNo,'new-thread',f.key,i].join('|')),fi=r.pick(forms),board=r.pick(Object.keys(BOARDS)),key='talk-'+f.key+'-'+i;forms=forms.filter(function(x){return x!==fi;});
        var title=boardTitle(f,board,fi,r),body=bodyStyle(f,board,r,fi),angle=r.int(0,3);
        var type=f.key.indexOf('notice-')===0?'official':'review',post={id:key,category:type,type:type,board:board,boardName:BOARDS[board],author:virtualNick(board,r,0),title:title,body:body,comments:[],own:!!f.own,ids:f.ids,teamIds:f.teamIds,teamNames:f.teamNames,subject:f.subject,source:f.source,evidence:f.evidence,templateType:f.topic,factKey:f.key,threadType:'topic-'+fi,angle:angle+1,voice:-1,virtual:true,views:r.int(28,f.priority>140?22000:6200),up:0};
        post.comments=generatedComments(o,f,post,r);if(r.chance(.82))fanVoice(o,f,post,r);post.up=board==='fan'?0:r.int(0,Math.max(1,Math.round(post.views/25)));post.star=!!(o.follow&&f.ids.some(o.follow));post.order=r.next()+(post.own||post.star?0:major?.65:1.7)-(post.fanVoice?1.2:0);
        var signature=titleKey(post);if(!ids.has(key)&&!seen.has(signature)){ids.add(key);seen.add(signature);list.push(post);}
      }
    });return variedFeed(list);
  }
  function variedFeed(list){
    function shape(x){var s=x.title||'';if(x.subject&&x.subject!==x.title)s=s.split(x.subject).join('{선수}');return s.replace(/^[^)]{1,12}\)\s*/,'').replace(/[\d.]+/g,'#').replace(/\s+/g,' ').trim();}
    var pending=list.slice().sort(function(a,b){return a.order-b.order||a.id.localeCompare(b.id);}).map(function(x){
      var topic=x.feedTopic||x.templateType||x.type,subject=x.own?'me':x.subject||x.feedSubject||(x.ids||[]).join('|')||x.title;
      return {item:x,shape:shape(x),body:String(x.body||'').trim(),topic:topic,fact:subject+'|'+topic,exact:x.factKey||null};
    }),out=[],recent=[],shapes=new Map(),topics=new Map(),facts=new Map(),bodies=new Map();
    function incr(map,k,n){var v=(map.get(k)||0)+n;if(v)map.set(k,v);else map.delete(k);}
    while(pending.length){
      var pick=0,score=-Infinity,first=pending[0].item,window=Math.min(pending.length,40),maxOrder=first.order+.8,last=recent[recent.length-1];
      for(var i=0;i<window;i++){var x=pending[i];if(x.item.order>maxOrder)break;
        // Same fact (even another title/board) is more distracting than a similar title.
        var sameFact=last&&(x.fact===last.fact||(x.exact&&x.exact===last.exact)),v=(sameFact?-100:0)+(facts.has(x.fact)?-8:0)+(last&&x.topic===last.topic?-5:0)+(shapes.has(x.shape)?-9:0)+(x.body&&bodies.has(x.body)?-15:0)+((topics.get(x.topic)||0)>=3?-1:0);
        if(v>score){pick=i;score=v;}if(v===0)break;
      }
      var chosen=pending.splice(pick,1)[0];out.push(chosen.item);recent.push(chosen);incr(shapes,chosen.shape,1);if(chosen.body)incr(bodies,chosen.body,1);incr(topics,chosen.topic,1);incr(facts,chosen.fact,1);
      if(recent.length>20){var old=recent.shift();incr(shapes,old.shape,-1);if(old.body)incr(bodies,old.body,-1);incr(topics,old.topic,-1);incr(facts,old.fact,-1);}
    }return out;
  }
  function normalized(s){return String(s==null?'':s).normalize('NFKC').toLocaleLowerCase('ko').replace(/\s+/g,' ').trim();}
  function searchable(x){return normalized([x.title,x.sub,x.body,x.evidence,x.section,x.boardName,x.subject,x.source,x.templateType,x.articleForm,x.threadType,x.author,(x.ids||[]).join(' '),(x.teamIds||[]).join(' '),(x.teamNames||[]).join(' '),(x.paras||[]).join(' '),(x.table&&x.table.rows||[]).map(function(r){return r.join(' ');}).join(' '),(x.comments||[]).map(function(c){return [c.author,c.text,c.reaction,c.emoji].join(' ');}).join(' ')].join(' '));}
  function metadata(o,x){
    var ids=uniq((x.ids||[]).concat(x.own?['me']:[])),teamIds=uniq(x.teamIds||[]),teamNames=uniq(x.teamNames||[]),text=normalized([x.title,x.body,x.sub,(x.paras||[]).join(' ')].join(' '));
    if(x.templateType===undefined)(o.notices||[]).forEach(function(n){if((n.playerId&&ids.includes(n.playerId))||(n.playerName&&text.includes(normalized(n.playerName)))){ids=uniq(ids.concat(n.playerId?[n.playerId]:[]));teamIds=uniq(teamIds.concat(n.teamIds||[]));}});
    if(x.templateType===undefined)(o.clubs||[]).forEach(function(c){var name=normalized(c.name);if(name&&text.includes(name))teamIds.push(c.id);});
    if(x.own&&!teamIds.length){var h=(o.state.player.history||[]).filter(function(h){return h.season<=o.seasonNo;}).slice(-1)[0];if(h&&h.team)teamIds.push(h.team);}
    x.ids=uniq(ids);x.teamIds=uniq(teamIds);x.teamNames=uniq(teamNames.concat(x.teamIds.map(function(id){return o.teamName(id)||id;})));x.virtual=true;x.source=x.source||'게임 기록 기반 가상 기사·게시물';x.subject=x.subject||x.title;x.templateType=x.templateType||'legacy';x.author=x.author||'스포츠 데스크';
    if(x.comments){x.comments=x.comments.map(function(c,i){return Object.assign({},c,{id:c.id||x.id+'-c'+i,replyTo:c.replyTo||(c.reply&&i>0?x.id+'-c'+(i-1):null),reaction:c.reaction||'legacy',stance:c.sticker?'sticker':c.stance||inferStance(c.text),virtual:true});});}
    ['title','body','sub','author'].forEach(function(k){if(typeof x[k]==='string')x[k]=x[k].replace(/[·｜]/g,',').replace(/ +,/g,',');});if(x.paras)x.paras=x.paras.map(function(p){return p.replace(/[·｜]/g,',').replace(/ +,/g,',');});if(x.comments)x.comments=x.comments.map(function(c){return Object.assign({},c,{text:c.sticker?'':String(c.text||'').replace(/[·｜]/g,',').replace(/ +,/g,','),emoji:undefined});});if(x.comments){
      // Compare rendered strings, after register conversion and punctuation cleanup.
      // Keep first occurrence, preserve IDs and redirect a reply to the surviving parent.
      var longKey=function(t){return String(t||'').trim().replace(/[.!?]+$/,'');},seenLong=new Map(),aliases=new Map(),postLines=new Set(String((x.title||'')+'\n'+(x.body||'')).split('\n').map(longKey));
      x.comments=x.comments.filter(function(c){if(c.sticker)return true;var k=longKey(c.text);if(k.length<12)return true;if(postLines.has(k)){aliases.set(c.id,null);return false;}if(seenLong.has(k)){aliases.set(c.id,seenLong.get(k));return false;}seenLong.set(k,c.id);return true;});
      var kept=new Set(x.comments.map(function(c){return c.id;}));x.comments.forEach(function(c){if(c.replyTo&&aliases.has(c.replyTo))c.replyTo=aliases.get(c.replyTo);if(!c.replyTo||c.replyTo===c.id||!kept.has(c.replyTo)){c.replyTo=null;c.reply=false;}});
    }x.searchText=searchable(x);return x;
  }
  function matchStories(o,talk){
    if(!matchNews)return [];
    return matchNews.build(o.matchResults,'nine',o.cid,o.matchTeam,24).map(function(r,i){
      var x={id:'match-'+r.id,title:talk?r.talkTitle:r.headline,subject:r.home,teamIds:[r.homeId,r.awayId],teamNames:[r.home,r.away],date:r.date||o.year+'시즌',source:'게임 경기 기록',evidence:r.score,virtual:true,templateType:'recentResult',section:'경기 결과',priority:290,order:-10-i};
      if(talk){x.type='result';x.threadType='watch';x.board=r.verdict==='loss'?'gall':'fan';x.boardName=BOARDS[x.board];x.author='ㅇㅇ';x.body=r.body;x.views=r.views;x.up=r.likes;x.comments=r.comments.flatMap(function(c){return [Object.assign({},c,{replies:undefined})].concat((c.replies||[]).map(function(q){return Object.assign({},q,{replyTo:c.id});}));});}else{x.paras=[r.lead,r.detail];}
      return metadata(o,x);
    });
  }
  function articles(o){var list=newArticles(o,baseArticles(o),factCatalog(o));return matchStories(o,false).concat(list.map(function(x){return metadata(o,x);}));}
  function community(o){var list=newThreads(o,baseCommunity(o),factCatalog(o)).map(function(x){return metadata(o,x);}),recent=matchStories(o,true),out=[];while(recent.length||list.length){if(recent.length)out.push(recent.shift());out.push.apply(out,list.splice(0,5));}return out;}
  function search(items,query){var tokens=normalized(safe(query,150)).split(' ').filter(Boolean);if(!tokens.length)return (items||[]).slice();return (items||[]).filter(function(x){var a=x.searchText||searchable(x),compact=a.replace(/\s/g,'');return tokens.every(function(t){return a.includes(t)||compact.includes(t);});});}
  // Manager mode reuses the exact board register, per-topic comments and image-only stickers.
  // Its facts come from its own save, not an invented career player.
  function managerFeed(o,talk){
    var catalog=factCatalog(o).filter(function(f){return !f.own&&f.topic.indexOf('own')!==0;});
    return (talk?newThreads(o,[],catalog):newArticles(o,[],catalog)).map(function(x){return metadata(o,x);});
  }
  function diversity(){return {topics:Object.keys(TALK).length,boards:Object.keys(BOARDS).length,threadForms:3,articleForms:2,topicUtterances:Object.values(TALK).reduce(function(n,x){return n+x.length;},0),stickers:STICKERS.length,replyTemplates:Object.values(REPLIES).reduce(function(n,x){return n+x.length;},0)};}

  return {matchStories:matchStories,managerFeed:managerFeed,search:search,diversity:diversity,articles:articles,community:community,season:season,josa:josa,BOARDS:BOARDS,build:build,clean:clean,interest:interest,readKey:readKey,select:select,choices:choices};
});

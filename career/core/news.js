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
  return {build:build,clean:clean,interest:interest,readKey:readKey,select:select,choices:choices};
});

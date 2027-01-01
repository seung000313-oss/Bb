/* Shared read-only, original baseball scouting profile. No network, no save mutation. */
(function(root,factory){
  'use strict';
  var api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ManagerPlayerProfile=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  var NS='http://www.w3.org/2000/svg';
  var POS={P:'투수',SP:'선발투수',RP:'구원투수',C:'포수','1B':'1루수','2B':'2루수','3B':'3루수',SS:'유격수',LF:'좌익수',CF:'중견수',RF:'우익수',DH:'지명타자',TW:'투타 겸업'};
  var PITCH={ff:'포심',ft:'투심',si:'싱커',fc:'커터',sl:'슬라이더',cu:'커브',ch:'체인지업',fs:'스플리터',fk:'포크',kn:'너클볼',sw:'스위퍼',sc:'스크루볼'};
  var COLORS=['#d3a351','#6ac6bd','#95aef4','#ed8d88','#ac92e4','#d2ca79','#729cce','#b4c68f','#efb06f'];
  var num=function(v){return typeof v==='number'&&Number.isFinite(v);}, clamp=function(v,a,b){return Math.max(a,Math.min(b,v));};
  function round(v){return num(v)?Math.round(v*10)/10:null;}
  function value(p,k){
    if(!p)return null;
    if(k==='speed'&&num(p.speed)&&p.runningModel&&globalThis.SignatureStatProfile?.movementSpeed)return globalThis.SignatureStatProfile.movementSpeed(p,p.speed);
    if(p.stats&&num(p.stats[k]))return p.stats[k];
    if(num(p[k]))return p[k];
    if(!['acceleration','fieldReaction','catching','throwPower','fieldRange','tempo','pickoff','mental'].includes(k))return null;
    if(num(p.statProfile?.stats?.[k]))return p.statProfile.stats[k];
    return typeof window!=='undefined'&&window.SignatureStatProfile?window.SignatureStatProfile.value(p,k):70;
  }
  function statGrade(v){return v>=90?'#76e4c9':v>=80?'#80d27b':v>=70?'#f0d26a':v>=60?'#f3a064':'#ff7777';}
  function scoreFor(k,v){return k==='velo'?Math.max(20,Math.min(99,Math.round(20+(Math.round(v)-130)*79/30))):v;}
  function side(p){return p&&p.role==='TW'?'TW':p&&(p.isP||p.role==='P'||p.role==='SP'||p.role==='RP')?'P':'B';}
  function nameOf(k){return globalThis.N9PitchGrade?.label(k)||PITCH[k]||k;}
  // Midrank (tie-neutral): 100*(count strictly greater + half count tied including self)/N.
  // Stars use fixed 10-percentile bands; rank stays comparable across different roster sizes.
  function rank(v,peers){
    if(!num(v)||!Array.isArray(peers))return null;
    var arr=peers.filter(num), n=arr.length;
    var greater=arr.filter(function(x){return x>v+1e-7;}).length;
    var tied=arr.filter(function(x){return Math.abs(x-v)<=1e-7;}).length;
    if(!tied){arr.push(v);n++;tied=1;}
    if(n<2)return null;
    var top=100*(greater+tied/2)/n;
    return {rank:greater+1,n:n,top:round(top),stars:clamp(Math.ceil((100-top)/10)/2,.5,5),ties:tied};
  }
  // Career own PA uses a stored growth multiplier, not an OVR cap. Existing growth curve
  // and upper-rating damping give a deterministic neutral-performance peak estimate.
  function projectedPeak(current,age,coef,tuning,ageBase,p){
    if(!num(current)||!num(age)||age<14||age>60||!num(coef)||!tuning||typeof ageBase!=='function')return null;
    var v=current,peak=current,d=tuning.growth&&tuning.growth.topDamp,limit=tuning.overall&&tuning.overall.max;
    for(var a=age;a<=44;a++){
      var base=ageBase(a,tuning,p);if(!num(base)||base<=0)break;
      var points=base*coef;if(d&&v>=d.from)points*=Math.max(d.min,1-(v-d.from)*d.perPoint);
      v+=points;if(num(limit)&&limit>0)v=Math.min(limit,v);peak=Math.max(peak,v);
    }
    return round(peak);
  }
  function potential(p,config,current){
    if(num(p.pot))return {value:round(p.pot),kind:'stored',label:'저장 잠재 능력'};
    if(num(p.potential)&&p.potential>2)return {value:round(p.potential),kind:'stored',label:'저장 잠재 능력'};
    if(config.project){var q=config.project(p,current);if(q&&num(q.value))return q;}
    return {value:null,kind:'unknown',label:'잠재 데이터 없음'};
  }
  function analyze(config){
    var p=config.player||{}, group=side(p), team=Array.isArray(config.team)?config.team:[], ovr=config.ovr||function(x){return x.ovr;}, current=num(config.current)?config.current:ovr(p), pa=num(config.potential)?{value:round(config.potential),kind:'stored',label:'저장 잠재 능력'}:potential(p,config,current);
    var list=team.filter(function(x){return x&&side(x)===group;});
    // Compare only the same club and same baseball type (P, B or TW), include the target once.
    if(config.teamComparable!==false&&p.id&&!list.some(function(x){return x===p||x.id===p.id;}))list.push(p);
    var curValues=[],potValues=[],estimates=0;
    list.forEach(function(q){var same=q===p||p.id&&q.id===p.id,v=same?current:ovr(q),u=same?pa:potential(q,config,v);if(num(v))curValues.push(v);if(num(u.value)){potValues.push(u.value);if(u.kind!=='stored')estimates++;}});
    var stats=(group==='P'?['control','stuff','velo','stamina','fieldReaction','tempo','pickoff','mental']:group==='TW'?['contact','power','speed','acceleration','fieldReaction','catching','throwPower','fieldRange','control','stuff','velo','stamina','tempo','pickoff','mental']:['contact','power','speed','acceleration','fieldReaction','catching','throwPower','fieldRange']).map(function(k){var v=value(p,k);return {id:k,value:v,rank:config.teamComparable!==false?rank(v,list.map(function(q){return value(q,k);})):null};}).filter(function(r){return num(r.value);});
    return {group:group,current:round(current),potential:pa,rank:config.teamComparable!==false?rank(current,curValues):null,potentialRank:config.teamComparable!==false?rank(pa.value,potValues):null,potentialEstimated:estimates,stats:stats,population:list.length};
  }
  // Without tracked zone outcomes, this is an ability-based *index*, not batting average.
  // Central zones have lower reach penalties, no handedness preference is fabricated.
  function zoneData(p){
    var c=value(p,'contact'),pow=value(p,'power');if(!num(c)||!num(pow))return null;
    return [[-14,-7,-14],[-7,8,-7],[-14,-7,-14]].map(function(row){return row.map(function(d){return Math.round(clamp(c*.78+pow*.22+d,0,100));});});
  }
  // Grading and usage are shared with the match engine. Historical measured
  // mix is kept distinguishable from estimated, trained and season-recorded mix.
  function sourceText(src){
    if(/^(?:(?:db-|verified-|sportsnavi-)?measured(?:-normalized)?)$/.test(src||''))return '실측 기반';
    if(/historical-proxy|other-season|cross-season/.test(src||''))return '타시즌 추정';
    if(/train|learn|develop/i.test(src||''))return '게임 육성값';
    if(/recorded-season/.test(src||''))return '시즌 게임 기록';
    if(/game-estimate|model|simulation|game-card/.test(src||''))return '게임 추정';
    if(/db-|existing-db/.test(src||''))return '기존 DB / 미검증';
    return '게임 추정';
  }
  function pitchPlanState(p){
    var plans=[p?.pitchTrain,p?.pitchTraining,p?.train,p?.positionTrain];
    if(Array.isArray(p?.pitchPlans))plans=plans.concat(p.pitchPlans);
    return plans.filter(function(x){return x&&typeof x==='object'&&/pitch|arsenal/i.test(String(x.kind||x.type||''))&&!x.done;});
  }
  function pitchData(p,observed,firstShare){
    var PG=globalThis.N9PitchGrade;
    if(PG){
      var all=PG.chips(p), legacy=Array.isArray(p.pitches)?p.pitches:[], known=Array.isArray(p.pitchRepertoire)?p.pitchRepertoire:[];
      var inactive=new Set(legacy.concat(known).filter(function(x){return x&&x.off;}).map(function(x){return PG.id(x.n||x.id);}));if(p.pitchInjury&&p.pitchInjury.n&&p.pitchInjury.d>0)inactive.add(PG.id(p.pitchInjury.n));
      var marked=all.map(function(q){return Object.assign({},q,{off:q.off||inactive.has(q.id)});}),active=PG.normalize(marked.filter(function(x){return !x.off;}));
      var mix=Array.isArray(observed)?observed.filter(function(x){return x&&num(x.n)&&x.n>0&&PG.id(x.id);}):[],recorded=mix.length>0,total=mix.reduce(function(a,b){return a+b.n;},0);
      // Include an injured/retired pitch in recorded-season totals even if its current repertoire changed.
      if(recorded)mix.forEach(function(q){if(!marked.some(function(x){return x.id===PG.id(q.id);}))marked.push({id:PG.id(q.id),n:PG.label(q.id),v:q.velo,g:null,grade:null,source:'recorded-season',off:true});});
      if(marked.length){
        var result=marked.map(function(x){var obs=mix.find(function(q){return PG.id(q.id)===x.id;}),a=active.find(function(q){return q.id===x.id;}),plan=pitchPlanState(p).find(function(t){return PG.id(t.target||t.pitch||t.id)===x.id;});
          return {id:x.id,name:PG.label(x.n||x.id),share:recorded?(obs?round(obs.n/total*100):0):a?round(a.u):null,plannedShare:round(x.u),velo:obs&&num(obs.velo)?round(obs.velo):num(x.v)?round(clamp(x.v+(num(p.pitchBaseVelo)&&num(p.velo)?p.velo-p.pitchBaseVelo:0),60,180)):null,level:round(x.lv),grade:x.grade||null,base:x.base||x.g||null,color:x.color||null,locked:!!x.locked,boosted:!!x.boosted,off:!!x.off,source:x.source,training:plan?String(plan.kind||plan.type):null};});
        return {kind:recorded?'recorded':active.length&&active.every(function(q){return sourceText(q.source)==='실측 기반';})?'card':'planned',rows:result.sort(function(a,b){return Number(a.off)-Number(b.off)||(b.share||0)-(a.share||0);})};
      }
    }
    if(Array.isArray(observed)&&observed.some(function(x){return x&&num(x.n)&&x.n>0;})){
      var total=observed.reduce(function(s,x){return s+(num(x.n)&&x.n>0?x.n:0);},0);
      return {kind:'recorded',rows:observed.filter(function(x){return num(x.n)&&x.n>0;}).map(function(x){return {name:nameOf(x.id),n:x.n,share:round(x.n/total*100),velo:num(x.velo)?round(x.velo):null};}).sort(function(a,b){return b.share-a.share;})};
    }
    var ars=Array.isArray(p.arsenal)?p.arsenal:[], typed=ars.filter(function(x){return x&&typeof x.n==='string';});
    if(typed.length){var has=typed.every(function(x){return num(x.u)&&x.u>=0;}),total2=typed.reduce(function(s,x){return s+(num(x.u)?x.u:0);},0);return {kind:has&&total2>0?'card':'known',rows:typed.map(function(x){return{name:x.n,share:has&&total2>0?round(x.u/total2*100):null,velo:round(x.v)};}).sort(function(a,b){return (b.share||0)-(a.share||0);})};}
    var list=Array.isArray(p.pitches)?p.pitches.filter(function(x){return x&&typeof x.id==='string'&&!x.off;}).map(function(x){return {id:x.id,name:nameOf(x.id),share:null,level:round(x.lv)};}):Array.isArray(p.ars)?p.ars.filter(function(x){return typeof x==='string';}).map(function(x){return {id:x,name:nameOf(x),share:null,level:round(value(p,'stuff'))};}):[];
    // career/engine/sim.js selectPitch, at zero strikes. This is a planned AI selection
    // probability, NOT historical or measured usage. Manager uses identical stuff for all pitch levels.
    if(list.length&&num(firstShare)&&firstShare>0&&list.every(function(x){return num(x.level);})){var weights=list.map(function(x){return (x.id==='ff'?firstShare:1)*Math.pow(Math.max(20,x.level)/60,2);}),sum=weights.reduce(function(a,b){return a+b;},0);list=list.map(function(x,i){return Object.assign({},x,{share:round(weights[i]/sum*100)});}).sort(function(a,b){return b.share-a.share;});return {kind:'planned',rows:list};}
    return {kind:'known',rows:list};
  }
  function disclosureLevel(level){return ['partial','mostly','hidden'].indexOf(level)>=0?level:'full';}
  function stableHash(key){var h=2166136261;for(var i=0;i<key.length;i++)h=Math.imul(h^key.charCodeAt(i),16777619);return h>>>0;}
  // Bands have a fixed width and are anchored to the ability scale. No noise reveals a
  // different interval by repeatedly opening the same profile. Preserve exceptional ratings.
  function scoutRange(k,v,width){if(!num(v))return null;var cap=k==='velo'?Math.max(170,Math.ceil(v)):k==='potential'?99:Math.max(99,Math.ceil(v)),x=clamp(v,0,cap),lo=Math.floor(x/width)*width,hi=Math.min(cap,lo+width);return {low:lo,high:hi,text:lo+'~'+hi+(k==='velo'?' km/h':'')};}
  function scoutView(config,a){
    a=a||analyze(config);var level=disclosureLevel(config.scoutLevel),show=config.displayRating||function(v){return v;},p=config.player||{},cur=show(num(config.current)?config.current:a.current),pa=show(num(config.potential)?config.potential:a.potential.value);
    var exactKeys=a.group==='P'?['control','stuff']:a.group==='TW'?['contact','control']:['contact','power'];
    var rows=a.stats.map(function(x){return {id:x.id,value:x.value};});
    if(num(pa))rows.push({id:'potential',value:pa});
    if(level==='mostly')rows=rows.filter(function(x){return x.id!=='potential';});
    if(level==='hidden'){var key=String(p.id||p.name||'player');rows.sort(function(x,y){return stableHash(key+':'+x.id)-stableHash(key+':'+y.id)||x.id.localeCompare(y.id);});rows=rows.slice(0,1+stableHash('count:'+key)%3);}
    var width=level==='partial'?5:10;
    return {level:level,current:cur,rows:rows.map(function(x){
      var exact=level==='full'||level==='partial'&&exactKeys.indexOf(x.id)>=0;
      var range=exact?null:scoutRange(x.id,x.value,width);
      return {id:x.id,text:exact?Math.round(x.value)+(x.id==='velo'?' km/h':''):range.text,color:level==='hidden'?null:statGrade(scoreFor(x.id,x.value)),exact:exact};
    })};
  }
  var CSS='.sig-profile{--sp-bg:#172436;--sp-line:#405066;--sp-ink:#f2f5f8;--sp-muted:#c1ccdb;--sp-gold:#e6b85f;color:var(--sp-ink);background:var(--sp-bg);border:1px solid var(--sp-line);border-radius:11px;padding:13px;margin:12px 0;min-width:0;overflow:hidden;font-family:system-ui,sans-serif}.sig-profile *{box-sizing:border-box}.sig-profile h2,.sig-profile h3{color:var(--sp-ink);margin:0 0 8px;line-height:1.35;font-size:17px;font-weight:750}.sig-profile p{margin:5px 0;line-height:1.45}.sig-profile .sp-kicker{font-weight:800;letter-spacing:.12em;font-size:10px;color:#92c9bd;margin-bottom:6px}.sig-profile .sp-head{display:flex;align-items:flex-end;justify-content:space-between;gap:8px;margin-bottom:12px}.sig-profile .sp-team{color:var(--sp-muted);font-size:12px}.sig-profile .sp-ratings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.sig-profile .sp-rating{background:#21334a;border-top:2px solid #e6b85f;border-radius:6px;padding:9px;min-width:0}.sig-profile .sp-rating.potential{border-top-color:#72cdbc}.sig-profile .sp-label{color:var(--sp-muted);font-size:12px;font-weight:700;display:block}.sig-profile .sp-score{font:800 32px/1.16 system-ui,sans-serif;color:#fff;display:block;font-variant-numeric:tabular-nums}.sig-profile .sp-note{color:var(--sp-muted);font-size:11px;line-height:1.45}.sig-profile .sp-stars{display:inline-block;white-space:nowrap;letter-spacing:2px;position:relative;font-size:17px;line-height:1.3;color:#586d86;margin-top:3px}.sig-profile .sp-stars i{position:absolute;left:0;top:0;white-space:nowrap;overflow:hidden;color:var(--sp-gold);font-style:normal}.sig-profile .sp-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 12px;margin:12px 0}.sig-profile .sp-stat{border-bottom:1px solid var(--sp-line);min-width:0;padding:4px 0;font-size:12px;color:var(--sp-muted)}.sig-profile .sp-stat b{float:right;color:var(--sp-ink);font-variant-numeric:tabular-nums}.sig-profile .sp-stat small{display:block;font-size:10px;clear:both}.sig-profile details{margin:8px 0;font-size:11px;color:var(--sp-muted)}.sig-profile summary{cursor:pointer;min-height:25px}.sig-profile .sp-viz{margin:15px 0 0;border-top:1px solid var(--sp-line);padding-top:12px}.sig-profile svg{display:block;width:100%;max-width:380px;height:auto;margin:0 auto;overflow:visible}.sig-profile svg text{font-family:system-ui,sans-serif;fill:#e8eef6;text-shadow:none}.sig-profile .sp-legend{display:flex;flex-wrap:wrap;gap:7px 12px;color:var(--sp-muted);font-size:11px;justify-content:center}.sig-profile .sp-key{display:inline-flex;align-items:center;gap:5px}.sig-profile .sp-dot{width:9px;height:9px;border-radius:2px;display:inline-block}.sig-profile .sp-pitchrow{display:grid;grid-template-columns:minmax(70px,1.3fr) minmax(35px,.55fr) minmax(49px,.75fr) minmax(58px,.85fr);gap:5px;align-items:center;padding:8px 1px;border-bottom:1px solid var(--sp-line);font-size:12px;color:#e8eef6;min-width:0}.sig-profile .sp-pitchrow>span:nth-child(2){text-align:center}.sig-profile .sp-pitchrow>span:nth-child(3),.sig-profile .sp-pitchrow>span:last-child{text-align:right;font-variant-numeric:tabular-nums}.sig-profile .sp-pitchrow.head{font-size:10px;color:var(--sp-muted);padding-top:7px}.sig-profile .sp-pitch-name{min-width:0;overflow-wrap:anywhere}.sig-profile .sp-pitch-name b{display:block;font-weight:650}.sig-profile .sp-pitch-name small,.sig-profile .sp-pitch-gradecell small{display:block;font-size:10px;line-height:1.3;color:var(--sp-muted);margin-top:2px}.sig-profile .sp-pitch-grade{display:inline-flex;width:27px;height:27px;justify-content:center;align-items:center;border:1px solid var(--sp-line);background:#08171955;font-size:15px;font-weight:850;border-radius:2px}.sig-profile .sp-pitch-off{background:#9ca5ae0a}.sig-profile .sp-pitch-name .sp-pitch-offtext{color:#f1aaaa}.sig-profile .sp-pitch-name .sp-pitch-trainee{color:#9de7c8}@media(max-width:480px){.sig-profile .sp-pitchrow{grid-template-columns:minmax(58px,1.15fr) 34px minmax(40px,.75fr) minmax(53px,.8fr);font-size:11px;gap:3px}.sig-profile .sp-pitchrow.head{font-size:9px}.sig-profile .sp-pitch-grade{width:24px;height:24px;font-size:14px}}@media(max-width:360px){.sig-profile{padding:10px}.sig-profile .sp-score{font-size:27px}.sig-profile .sp-head{align-items:flex-start;flex-direction:column}.sig-profile .sp-stats{gap:4px 8px}}';
  CSS+=':host(:not([data-theme=excel])) .sig-profile{--sp-bg:#102824;--sp-line:#29423c;--sp-ink:#fff5d7;--sp-muted:#bacbc3;--sp-gold:#f6cf68;--sp-chart-track:#29423c} :host(:not([data-theme=excel])) .sig-profile .sp-rating{background:#18352d;border-top-color:#f6cf68} :host(:not([data-theme=excel])) .sig-profile .sp-rating.potential{border-top-color:#72cdbc} :host(:not([data-theme=excel])) .sig-profile .sp-score,:host(:not([data-theme=excel])) .sig-profile .sp-pitchrow{color:var(--sp-ink)} :host(:not([data-theme=excel])) .sig-profile .sp-pitchrow.head{color:var(--sp-muted)} :host(:not([data-theme=excel])) .sig-profile svg text{fill:var(--sp-ink)} :host(:not([data-theme=excel])) .sig-profile .sp-stars{color:#45645a} :host(:not([data-theme=excel])) .sig-profile .sp-track{background:#29423c!important}';
  function render(parent,config){
    config=config||{};var doc=config.doc||parent.ownerDocument,p=config.player||{},a=analyze(config);
    function e(tag,text,cls){var x=doc.createElement(tag);if(text!=null)x.textContent=String(text);if(cls)x.className=cls;return x;}
    function add(q,x){q.appendChild(x);return x;}
    function node(q,tag,text,cls){return add(q,e(tag,text,cls));}
    function svgEl(q,tag,props){var x=doc.createElementNS(NS,tag);Object.keys(props||{}).forEach(function(k){x.setAttribute(k,String(props[k]));});q.appendChild(x);return x;}
    function textSvg(q,x,y,t,props){var a=svgEl(q,'text',Object.assign({x:x,y:y,'font-size':10,'text-anchor':'middle'},props));a.textContent=String(t);return a;}
    var card=node(parent,'section',null,'sig-profile');card.setAttribute('data-act','player-profile-card');card.setAttribute('aria-label',(p.name||'선수')+' 스카우팅 프로필');
    node(card,'style',CSS+' .sp-stat{position:relative;min-width:0}.sp-track{height:5px;border-radius:2px;background:#ffffff24;overflow:hidden;width:100%;grid-column:1/-1}.sp-track i{height:100%;display:block}.sp-stat b{font-variant-numeric:tabular-nums}');var head=node(card,'header',null,'sp-head'),l=node(head,'div');node(l,'div','선수 분석','sp-kicker');node(l,'h2',p.name||'선수');
    node(l,'p',(config.teamName||'소속 없음')+(num(p.age)?'  '+p.age+'세':'')+(p.fullName&&p.fullName!==p.name?'  '+p.fullName:''),'sp-team');
    node(head,'div',POS[a.group==='TW'?'TW':a.group==='P'?(p.prole||p.role||'P'):(p.position||p.pos)]||(a.group==='P'?'투수':'야수'),'sp-team');
    var ratings=node(card,'div',null,'sp-ratings');
    function showRating(label,v,r,kind,desc){var q=node(ratings,'div',null,'sp-rating '+kind);node(q,'span',label,'sp-label');var score=node(q,'strong',num(v)?v.toFixed(v%1?1:0):'–','sp-score');score.setAttribute('data-value',num(v)?v:'');if(num(v))score.style.color=statGrade(v);if(r){var stars=node(q,'span','★★★★★','sp-stars');stars.setAttribute('role','img');stars.setAttribute('aria-label',r.stars+' / 5별');var fill=node(stars,'i','★★★★★');fill.style.width=(r.stars*20)+'%';fill.setAttribute('aria-hidden','true');node(q,'div','팀 내 상위 '+r.top+'% ('+r.rank+'/'+r.n+'명'+(r.ties>1?', 공동':'')+')','sp-note');}else node(q,'div','팀 내 비교자료 없음','sp-note');if(desc)node(q,'div',desc,'sp-note');}
    var show=config.displayRating||function(v){return v;};
    var rawCurrent=config.displayRating?(num(config.current)?config.current:(config.ovr||function(x){return x.ovr;})(p)):a.current;
    var rawPotential=config.displayRating&&num(config.potential)?config.potential:a.potential.value;
    var labels={contact:'컨택',power:'파워',speed:'주력',control:'제구',stuff:'구위',velo:'구속',stamina:'체력',acceleration:'순발력',fieldReaction:'수비 반응',catching:'포구력',throwPower:'송구력',fieldRange:'수비 범위',tempo:'완급조절',pickoff:'견제',mental:'멘탈',potential:'잠재 능력'};
    if(disclosureLevel(config.scoutLevel)!=='full'){
      var view=scoutView(config,a);card.setAttribute('data-scout-level',view.level);
      showRating('현재 능력',view.current,null,'current','게임 종합 능력치');
      var potRow=view.rows.find(function(x){return x.id==='potential';});
      var masked=node(ratings,'div',null,'sp-rating potential');node(masked,'span','잠재 능력','sp-label');
      var pv=node(masked,'strong',potRow?potRow.text:'–','sp-score');if(potRow&&potRow.color)pv.style.color=potRow.color;
      var maskedStats=node(card,'div',null,'sp-stats');
      view.rows.filter(function(x){return x.id!=='potential';}).forEach(function(x){var q=node(maskedStats,'div',null,'sp-stat');q.setAttribute('data-stat',x.id);node(q,'span',labels[x.id]);var val=node(q,'b',x.text);if(x.color)val.style.color=x.color;});
      node(card,'p',view.level==='partial'?'일부 공개: 주요 능력치 2개와 추정 범위':view.level==='mostly'?'대부분 비공개: 세부 능력치는 추정 범위':'전면 비공개: 제한된 추정 범위만 공개','sp-note');
      return card;
    }
    showRating('현재 능력',show(rawCurrent),a.rank,'current','게임 종합 능력치');showRating('잠재 능력',show(rawPotential),a.potentialRank,'potential',a.potential.label);
    var stats=node(card,'div',null,'sp-stats'),labels={contact:'컨택',power:'파워',speed:'주력',control:'제구',stuff:'구위',velo:'구속',stamina:'체력',acceleration:'순발력',fieldReaction:'수비 반응',catching:'포구력',throwPower:'송구력',fieldRange:'수비 범위',tempo:'완급조절',pickoff:'견제',mental:'멘탈'};
    a.stats.forEach(function(x){var q=node(stats,'div',null,'sp-stat');node(q,'span',labels[x.id]);q.setAttribute('data-stat',x.id);var val=node(q,'b',Math.round(x.value)+(x.id==='velo'?' km/h':'')),grade=scoreFor(x.id,x.value);val.style.color=statGrade(grade);var track=node(q,'div',null,'sp-track'),fill=node(track,'i');fill.style.width=Math.max(0,Math.min(100,grade))+'%';fill.style.backgroundColor=statGrade(grade);if(x.rank)node(q,'small','상위 '+x.rank.top+'%  '+('★'.repeat(Math.floor(x.rank.stars)))+(x.rank.stars%1?'½':''));});
    var methods=node(card,'details');node(methods,'summary','등급 산정 기준');if(config.displayRating)node(methods,'p','현재와 잠재 종합 수치는 감독모드 표시 척도입니다. 훈련, 계약, 경기 계산과 팀 내 순위는 원래 능력치를 기준으로 합니다. 세부 능력치에는 적용하지 않습니다.');if(p.runningModel&&num(p.speed))node(methods,'p','주력은 실제 시즌 도루 기록을 반영한 경기 능력 추정치입니다. 종합 능력과 훈련은 기존 기본값 '+p.speed+'를 유지하며 경기에서는 피로도와 훈련 변화도 반영합니다.');node(methods,'p','신규 세부 능력치는 기존 능력치와 포지션별 기초값 또는 게임 훈련에 따른 추정치이며 실제 측정 수치가 아닙니다.');node(methods,'p','동일 구단의 '+(a.group==='P'?'투수':a.group==='TW'?'투타 겸업 선수':'야수')+' 비교. 동점은 중간 석차(상위 비율 = [상위 인원 + 동점 인원/2] ÷ 유효 인원 × 100). 상위 10% 이하는 5별, 10%마다 0.5별씩 하락.');if(a.potentialEstimated)node(methods,'p','잠재 비교 대상 중 '+a.potentialEstimated+'명은 성장 곡선 기반 추정치. 원래 수치가 있는 선수는 저장된 잠재력을 그대로 사용.');if(config.potentialNote)node(methods,'p',config.potentialNote);
    function legend(viz,items){var lg=node(viz,'div',null,'sp-legend');items.forEach(function(x){var a=node(lg,'span',null,'sp-key'),dot=node(a,'i',null,'sp-dot');dot.style.backgroundColor=x[1];node(a,'span',x[0]);});}
    if(a.group!=='P'){
      var z=node(card,'div',null,'sp-viz');node(z,'h3','핫 / 콜드 존');var zs=zoneData(p);
      if(!zs)node(z,'p','타격 구역 데이터를 표시할 수 없어요.','sp-note');else{
        node(z,'p','능력 기반 예상 지수 (실측 코스별 타율 아님)','sp-note');
        if(typeof doc.createElementNS==='function'){
          var sv=svgEl(z,'svg',{viewBox:'0 0 320 226',role:'img','aria-label':'타격 존 9개 예상 컨택 지수 '+zs.map(function(r){return r.join(', ');}).join('; ')});
          svgEl(sv,'path',{d:'M35 175 L160 110 L285 175 L160 219 Z',fill:'#243f4f',stroke:'#557887','stroke-width':1});
          for(var j=0;j<3;j++)for(var i=0;i<3;i++){
            var qv=zs[j][i],cx=79+i*53+(2-j)*12,cy=48+j*46,dy=9,h=43,w=47,col=qv>=72?'#d96b55':qv>=55?'#d3ac59':'#4a8cc7';
            svgEl(sv,'path',{d:'M'+cx+' '+(cy+h)+' l'+w+' -1 10 '+dy+' -'+w+' 1 Z',fill:col,opacity:'.54'});
            svgEl(sv,'path',{d:'M'+(cx+w)+' '+cy+' l10 '+dy+' 0 '+h+' -10 -'+dy+' Z',fill:col,opacity:'.38'});
            var q=svgEl(sv,'rect',{x:cx,y:cy,width:w,height:h,rx:2,fill:col,stroke:'#172436','stroke-width':1.3});
            var title=svgEl(q,'title',{});title.textContent=['상','중','하'][j]+['왼쪽','가운데','오른쪽'][i]+' 예상 지수 '+qv;
            textSvg(sv,cx+w/2,cy+25,qv,{'font-size':16,'font-weight':700,fill:'#fff'});
          }
          textSvg(sv,18,71,'높음',{'text-anchor':'start'});textSvg(sv,18,118,'중앙',{'text-anchor':'start'});textSvg(sv,18,164,'낮음',{'text-anchor':'start'});
          svgEl(sv,'path',{d:'M145 200 h30 l9 7 -24 13 -24 -13 Z',fill:'#e6e2d6',stroke:'#8fa0b0','stroke-width':1});
        }
        legend(z,[['높음 72+', '#d96b55'],['보통 55–71','#d3ac59'],['낮음 0–54','#4a8cc7']]);node(z,'p','컨택 78% + 파워 22%에 중심·가장자리 난도를 적용한 지수. 위치별 타석 추적값이 없으므로 실제 핫존은 확정할 수 없습니다.','sp-note');
      }
    }
    if(a.group!=='B'){
      var v=node(card,'div',null,'sp-viz');node(v,'h3','구종 분포 / 등급');
      // The calling scouting view may redact pitch details independently of OVR.
      // Do not compute or render hidden rows, legends, raw values, or title attributes.
      var hidden=config.pitchVisibility===false||config.pitchVisibility==='hidden'||config.showPitchDetails===false||config.hidePitchDetails===true;
      if(hidden){node(v,'p','스카우팅 정보 공개 설정에 따라 구종 정보가 숨겨져 있습니다.','sp-note');return card;}
      var pd=pitchData(p,config.pitchObserved,config.firstShare),gradeColors=globalThis.N9PitchGrade?.colors||{S:'#b884fa',A:'#ff6269',B:'#f7cd57',C:'#9ca5ae'};
      node(v,'p',pd.kind==='recorded'?'현재 시즌 게임 투구 기록 (등급은 현재 값)':pd.kind==='card'?'선수 카드에 등록된 실측 기반 구사율 (현재 시즌 실측 아님)':pd.kind==='planned'?'예상 구사율 / 선택 확률 (게임 모델, 실제 구사율 아님)':'보유 구종. 구종별 투구 기록이 없어 구사율 미산정.','sp-note');
      if(pd.rows.some(function(x){return x.grade;}))legend(v,['S','A','B','C'].map(function(g){return [g+'등급',gradeColors[g]];}));
      pitchPlanState(p).forEach(function(t){var n=nameOf(t.target||t.pitch||t.id);if(!n)return;var days=num(t.days)&&num(t.goal)&&t.goal>0?' ('+Math.min(t.goal,t.days)+' / '+t.goal+'일)':'';node(v,'p',(t.kind==='pitch-add'?'구종 추가 훈련: ':'구종 강화 훈련: ')+n+days,'sp-note sp-pitch-training');});
      if(p.pitchInjury&&p.pitchInjury.n&&num(p.pitchInjury.d)&&p.pitchInjury.d>0)node(v,'p',nameOf(p.pitchInjury.n)+' 부상 / '+p.pitchInjury.d+'일 사용 불가','sp-note sp-pitch-offtext');
      if(pd.rows.length&&typeof doc.createElementNS==='function'){
        var chartH=Math.min(380,75+pd.rows.length*31),svg=svgEl(v,'svg',{viewBox:'0 0 320 '+chartH,role:'img','aria-label':pd.rows.map(function(r){return r.name+(r.grade?' '+r.grade+'등급':'')+(num(r.share)?' '+r.share+'%':' 구사율 미기록')+(r.off?' 사용 불가':'');}).join(', ')});
        var barX=120,maxBar=158;
        pd.rows.forEach(function(r,i){var y=28+i*31,c=r.off?'#77838a':gradeColors[r.grade]||COLORS[i%COLORS.length],w=num(r.share)?Math.max(0,maxBar*r.share/100):0;
          var yy=y+13;textSvg(svg,8,yy,r.name,{'text-anchor':'start','font-size':10});if(r.grade)textSvg(svg,105,yy,r.grade,{'font-size':12,'font-weight':850,style:'fill:'+c});
          if(num(r.share))svgEl(svg,'rect',{x:barX,y:y,width:maxBar,height:12,fill:'var(--sp-chart-track,#293e54)',rx:1});
          svgEl(svg,'path',{d:'M'+barX+' '+y+' h'+w+' l7 -5 h-'+w+' Z',fill:c,opacity:'.62'});
          svgEl(svg,'path',{d:'M'+(barX+w)+' '+y+' l7 -5 v12 l-7 5 Z',fill:c,opacity:'.44'});
          svgEl(svg,'rect',{x:barX,y:y,width:w,height:12,fill:c,rx:1});
          textSvg(svg,310,yy,num(r.share)?r.share+'%':'–',{'text-anchor':'end','font-size':11});
        });
        if(pd.kind!=='known'){[0,50,100].forEach(function(x){textSvg(svg,barX+maxBar*x/100,chartH-8,x+'%',{'font-size':9});});}
      }
      if(!pd.rows.length)node(v,'p','등록된 구종 데이터 없음','sp-note');else{
        var h=node(v,'div',null,'sp-pitchrow head');['구종','등급',pd.kind==='planned'?'예상 구사율':'구사율',pd.kind==='recorded'?'평균 구속':'현재 구속'].forEach(function(t){node(h,'span',t);});
        pd.rows.forEach(function(x){var r=node(v,'div',null,'sp-pitchrow'+(x.off?' sp-pitch-off':''));
          var n=node(r,'span',null,'sp-pitch-name');node(n,'b',x.name);if(x.off)node(n,'small','부상 / 사용 불가','sp-pitch-offtext');else if(x.training)node(n,'small','구종 훈련 중','sp-pitch-trainee');if(x.source)node(n,'small',x.source==='recorded-season'?'시즌 게임 기록':sourceText(x.source),'sp-pitch-source');
          var cell=node(r,'span',null,'sp-pitch-gradecell'), badge=node(cell,'b',x.grade||'–','sp-pitch-grade');if(x.grade){badge.setAttribute('data-pitch-grade',x.grade);badge.setAttribute('aria-label',x.grade+'등급'+(x.locked?', 특성 고정':x.boosted?', 선택 특성 강화':''));badge.style.color=gradeColors[x.grade];badge.style.borderColor=gradeColors[x.grade];}
          if(x.locked)node(cell,'small','고정');else if(x.boosted)node(cell,'small','특성 +1');
          node(r,'span',num(x.share)?x.share+'%':x.off?'사용 불가':'–','sp-pitch-share');node(r,'span',num(x.velo)?x.velo+' km/h':num(x.level)?'Lv '+x.level:'–','sp-pitch-velocity');});
        if(pd.rows.some(function(x){return x.grade;}))node(v,'p','등급은 구종별 게임 평가입니다. S / A 구위·제구 강화, B 기본, C 소폭 약화. 보유 특성·고유 구종은 S 고정, 선택 특성은 한 단계 강화됩니다.','sp-note');
      }
    }
    return card;
  }
  return {render:render,rank:rank,analyze:analyze,projectedPeak:projectedPeak,zoneData:zoneData,pitchData:pitchData,side:side,disclosureLevel:disclosureLevel,scoutRange:scoutRange,scoutView:scoutView};
});

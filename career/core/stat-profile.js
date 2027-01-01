/* Career stat extension, independent of legacy OVR and trait calculations. */
(function(root){
  var keys=['acceleration','fieldReaction','catching','throwPower','fieldRange','tempo','pickoff','mental'];
  var hab=['contact','power','speed','acceleration','fieldReaction','catching','throwPower','fieldRange'];
  var pit=['control','stuff','velo','stamina','fieldReaction','tempo','pickoff','mental'];
  var labels={contact:'컨택',power:'파워',speed:'주력',acceleration:'순발력',fieldReaction:'수비 반응',catching:'포구력',throwPower:'송구력',fieldRange:'수비 범위',control:'제구',stuff:'구위',velo:'구속',stamina:'체력',tempo:'완급조절',pickoff:'견제',mental:'멘탈'};
  function finite(n){return Number.isFinite(n);}
  function cap(n){return Math.round(Math.min(99,Math.max(0,n))*10)/10;}
  function flat(p){return Object.assign({},p,p&&p.stats||{},{pos:p&&(p.position||p.pos),isP:p&&(p.isP===true||p.role==='P'||p.role==='SP'||p.role==='RP')});}
  function derive(p){
    var q=flat(p), api=root.SignatureStatProfile, v=api&&api.profile?api.profile(q):{};
    if(p.role==='TW'&&api&&api.profile&&!p.statProfile){var pv=api.profile(Object.assign({},q,{isP:true,role:'P'}));v=Object.assign({},v,{tempo:pv.tempo,pickoff:pv.pickoff,mental:pv.mental,fieldReaction:((v.fieldReaction||70)+(pv.fieldReaction||70))/2});}
    if(v&&v.stats)v=v.stats;
    var o={};keys.forEach(function(k){o[k]=cap(v&&finite(v[k])?v[k]:70);});
    // Career-generated players have no historic scouting measurements: initialize from
    // their actual current legacy ratings rather than giving a high school player veteran stats.
    if(p.stats&&!p.dbId&&!p.statProfile&&['P','B','TW'].includes(p.role)){
      function blend(k,legacy,w){return cap(o[k]*(1-w)+(finite(q[legacy])?q[legacy]:70)*w);}
      if(p.role!=='P'){o.acceleration=blend('acceleration','speed',.75);o.fieldReaction=blend('fieldReaction','contact',.6);o.catching=blend('catching','contact',.6);o.throwPower=blend('throwPower','power',.6);o.fieldRange=blend('fieldRange','speed',.65);}
      if(p.role!=='B'){if(p.role==='P')o.fieldReaction=blend('fieldReaction','control',.6);o.tempo=blend('tempo','control',.6);o.pickoff=blend('pickoff','control',.6);o.mental=blend('mental','stuff',.6);}
    }
    return o;
  }
  function ensure(p,saved){
    var old=saved&&saved.v===1&&saved.stats?saved.stats:null, v=derive(p),api=root.SignatureStatProfile, q=flat(p), normalized=api&&api.normalize?api.normalize(q):null, source={};
    keys.forEach(function(k){if(old&&finite(old[k]))v[k]=cap(old[k]);source[k]=old&&saved.source&&['neutral','generated','trained','position-prior','existing-rating','kbo-season-proxy','manual'].includes(saved.source[k])?saved.source[k]:(p.stats&&!p.dbId?'generated':normalized&&normalized.source[k]||'neutral');});
    p.statProfile={v:1,stats:v,source:source};
    if(p.role!=='B'&&p.isP!==false){var x=p.stamina; p.stamina=finite(x)?cap(x):70;}
    return p;
  }
  function value(p,k){
    if(!p)return null;
    if(keys.indexOf(k)>=0){
      if(p.statProfile&&p.statProfile.v===1&&finite(p.statProfile.stats&&p.statProfile.stats[k]))return cap(p.statProfile.stats[k]);
      return derive(p)[k];
    }
    if(p.stats&&finite(p.stats[k]))return p.stats[k];
    if(finite(p[k]))return p[k];
    return k==='stamina'&&(p.role==='P'||p.role==='TW')?70:null;
  }
  function advance(before,after){
    var prev=ensure(Object.assign({},before),before.statProfile), v=Object.assign({},prev.statProfile.stats), b=before.stats||{},a=after.stats||{};
    function d(k){return finite(a[k])&&finite(b[k])?a[k]-b[k]:0;}
    var speed=d('speed'), contact=d('contact'), power=d('power'), control=d('control'), stuff=d('stuff');
    var changes={acceleration:speed*.8,fieldReaction:(before.role==='P'?control*.45:contact*.3+speed*.3),catching:contact*.55,throwPower:power*.55,fieldRange:speed*.45+contact*.2,tempo:control*.35+stuff*.25,pickoff:control*.5,mental:control*.35+stuff*.25};
    keys.forEach(function(k){v[k]=cap(v[k]+changes[k]);});
    after.statProfile={v:1,stats:v,source:Object.fromEntries(keys.map(function(k){return [k,v[k]!==prev.statProfile.stats[k]?'trained':prev.statProfile.source[k]];}))};
    if(after.role!=='B')after.stamina=cap((finite(prev.stamina)?prev.stamina:70)+control*.12+stuff*.22);
    return after;
  }
  function score(k,v){return k==='velo'?Math.max(20,Math.min(99,Math.round(20+(Math.round(v)-130)*79/30))):v;}
  function color(v){return v>=90?'#76e4c9':v>=80?'#80d27b':v>=70?'#f0d26a':v>=60?'#f3a064':'#ff7777';}
  function role(p){return p.role==='TW'?'TW':p.isP||['P','SP','RP'].includes(p.role)?'P':'B';}
  function list(p,side){return side==='P'?pit:hab;}
  function bars(parent,p,lookup){
    var doc=parent.ownerDocument, ui=root.N9StatUI, group=role(p), active=group==='P'?'P':'B';
    if(ui&&ui.mount)ui.mount(parent);
    var wrap=doc.createElement('div');wrap.className='n9-career-stat-wrap';parent.appendChild(wrap);
    var area=doc.createElement('div');area.className='n9-stat-grid';area.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px 15px';
    var tabs=null;
    function draw(side){
      active=side;if(area.replaceChildren)area.replaceChildren();else while(area.firstChild)area.removeChild(area.firstChild);
      list(p,side).forEach(function(k){
        var v=lookup?lookup(k):value(p,k),sc=finite(v)?score(k,v):null;
        if(ui&&ui.appendRow){ui.appendRow(area,labels[k],finite(v)?Math.round(v):null,{unit:k==='velo'?'km/h':'',score:sc});return;}
        var cell=doc.createElement('div');cell.style.cssText='min-width:0';cell.setAttribute('data-stat',k);
        var row=doc.createElement('div');row.style.cssText='display:flex;justify-content:space-between;gap:5px;font-size:12px;align-items:center';
        var label=doc.createElement('span');label.textContent=labels[k];row.appendChild(label);
        var n=doc.createElement('b');n.textContent=finite(v)?Math.round(v)+(k==='velo'?' km/h':''):'—';if(finite(sc))n.style.color=color(sc);row.appendChild(n);cell.appendChild(row);
        var rail=doc.createElement('div');rail.style.cssText='height:5px;background:#6f7e8c58;border-radius:5px;margin-top:4px;overflow:hidden';var fill=doc.createElement('div');fill.style.cssText='height:100%;width:'+(finite(sc)?Math.max(0,Math.min(100,sc)):0)+'%;background:'+color(sc)+';border-radius:5px';rail.appendChild(fill);cell.appendChild(rail);area.appendChild(cell);
      });
      if(tabs)Array.from(tabs.children).forEach(function(x){x.setAttribute('aria-selected',String(x.getAttribute('data-side')===side));if(x.classList)x.classList.toggle('on',x.getAttribute('data-side')===side);});
    }
    if(group==='TW'){tabs=doc.createElement('div');tabs.className='row';tabs.setAttribute('role','tablist');[['B','야수'],['P','투수']].forEach(function(t){var b=doc.createElement('button');b.type='button';b.className='btn ghost';b.setAttribute('data-side',t[0]);b.textContent=t[1];b.setAttribute('role','tab');b.addEventListener('click',function(){draw(t[0]);});tabs.appendChild(b);});wrap.appendChild(tabs);}
    wrap.appendChild(area);draw(active);return wrap;
  }
  root.N9CareerStat={derive:derive,keys:keys,labels:labels,list:list,flat:flat,value:value,ensure:ensure,advance:advance,score:score,color:color,bars:bars,role:role};
})(globalThis);

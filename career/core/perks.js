/* Career earned-salary ledger, cosmetic inventory and unique choices. No network or payments. */
(function (root, factory) {
  var a = factory();
  if (typeof module === 'object' && module.exports) module.exports = a;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.perks = a; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var items = [
    ['house','주택',35000,'현재 소속팀 홈구장의 선수키우기 경기에서 외야 배경에 보여요. 이적해도 따라가요.'],
    ['tower','빌딩',180000,'고른 구장의 선수키우기 경기에서 외야 배경에 빌딩이 보여요.'],
    ['car','스포츠카',12000,'챔필 우측 외야에서 전시해요. 선수 키우기에서 우측 전시대를 홈런 타구로 직격하면 무료로 받을 수 있어요.'],
    ['gt','그랜드투어러',27000,'선택한 구장의 선수키우기 경기에 전시해요. 챔필은 기존 스포츠카 전용이에요.'],
    ['yacht','요트',80000,'오라클 파크의 선수키우기 경기에서 우측 담장 너머 매코비 코브에 보여요.'],
    ['kit','안티에이징 키트',45000,'노화에 따른 시즌 성장 감점만 35% 줄여요. 한 번 구입하면 은퇴까지 적용돼요.']
  ].map(function (x) { return Object.freeze({id:x[0], label:x[1], cost:x[2], text:x[3]}); });
  Object.freeze(items);
  var byId = Object.create(null);
  items.forEach(function (i) { byId[i.id] = i; });
  function natural(x, max) { return Number.isSafeInteger(x) && x > 0 && x <= max; }
  var propertyIds=['house','tower'];
  function isProperty(id) { return propertyIds.indexOf(id)!==-1; }
  function isPlaceable(id) { return isProperty(id)||id==='gt'; }
  function parkId(x) { return typeof x==='string' && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(x) ? x : null; }
  function clean(raw) {
    var a=raw && Array.isArray(raw.owned) ? raw.owned : [];
    var owned=items.filter(function(x){return a.indexOf(x.id)!==-1;}).map(function(x){return x.id;});
    var locations={}, src=raw && raw.locations;
    propertyIds.concat('gt').forEach(function(id){
      var p=parkId(src && src[id]); if(p && (id!=='gt'||p!=='gwangju') && owned.indexOf(id)!==-1) locations[id]=p;
    });
    return {owned:owned,locations:locations,carPrize:owned.indexOf('car')!==-1&&raw&&raw.carPrize===true};
  }
  function merge(a,b) {
    a=clean(a);b=clean(b);
    var locations={};
    propertyIds.concat('gt').forEach(function(id){
      var x=a.locations[id], y=b.locations[id]; // explicit beats unassigned; stable tie-break for concurrent snapshots.
      if(x || y) locations[id]=x && y ? (x<y?x:y) : x||y;
    });
    return clean({owned:a.owned.concat(b.owned),locations:locations,carPrize:a.carPrize||b.carPrize});
  }
  function location(raw,id) {
    var p=clean(raw);
    if(p.owned.indexOf(id)===-1) return null;
    return id==='yacht' ? 'oracle' : id==='car' ? 'gwangju' : (p.locations[id]||null);
  }
  function availablePark(id,list) { return !!parkId(id)&&Array.isArray(list)&&list.indexOf(id)!==-1; }
  function assign(s,id,at,list) {
    if(!s || ['pro','retired'].indexOf(s.stage)===-1 || !isPlaceable(id) || !availablePark(at,list) || (id==='gt'&&at==='gwangju')) return false;
    var p=clean(s.perks);
    if(p.owned.indexOf(id)===-1 || p.locations[id]) return false;
    p.locations[id]=at;s.perks=p;return true;
  }
  function wallet(s) {
    var earned = 0, seen = Object.create(null);
    (s.records || []).forEach(function (r) {
      if (!r || !natural(r.season,999) || !natural(r.salary,100000000) || seen[r.season]) return;
      earned += r.salary; seen[r.season] = true;
    });
    var perks=clean(s.perks), owned=perks.owned;
    var spent=owned.reduce(function (n,id) { return n+(id==='car'&&perks.carPrize?0:byId[id].cost); },0);
    return {earned:earned, spent:spent, balance:Math.max(0,earned-spent), owned:owned};
  }
  function purchase(s,id,at,available) {
    if (!s || s.stage !== 'pro' || typeof id !== 'string' || !byId[id]) return false;
    if (isPlaceable(id) && (!availablePark(at,available)||(id==='gt'&&at==='gwangju'))) return false;
    var w=wallet(s);
    if(w.balance<byId[id].cost || w.owned.indexOf(id)!==-1) return false;
    s.perks=merge(s.perks,{owned:[id],locations:isPlaceable(id)?{[id]:at}:{}});
    return true;
  }
  function grantCar(s) {
    if(!s||s.stage!=='pro')return false;
    var p=clean(s.perks);if(p.owned.indexOf('car')!==-1)return false;
    s.perks=merge(p,{owned:['car'],carPrize:true});return true;
  }
  function ageRelief(s) { return clean(s && s.perks).owned.indexOf('kit')!==-1 ? .35 : 0; }
  function backdrop(s,at,homeAt) {
    if(!s || s.stage!=='pro' || !parkId(at)) return [];
    return clean(s.perks).owned.filter(function(id){
      if(id==='house'&&homeAt!==undefined)return parkId(homeAt)===at;
      return (isPlaceable(id)||id==='yacht'||id==='car') && location(s.perks,id)===at;
    });
  }
  function find(cat,id) { return (cat||[]).filter(function (x) { return x && x.unique===true && x.id===id; })[0]; }
  function active(skill,p) {
    if (!skill || skill.disabled || !p) return false;
    var r=skill.fit && skill.fit.role, needs=skill.requires || {}, mods=(skill.effect||{}).mods||{};
    if (r && p.role!=='TW' && p.role!==r) return false;
    if (Array.isArray(needs.positions) && needs.positions.indexOf(p.position)===-1) return false;
    if (Array.isArray(needs.roles) && needs.roles.indexOf(p.prole)===-1) return false;
    if (Array.isArray(needs.pitches) && !(p.pitches||[]).some(function (q) { return q && !q.off && needs.pitches.indexOf(q.id)!==-1; })) return false;
    return Object.keys(mods).some(function(k){return Number.isFinite(mods[k]) && mods[k]!==0 && Number.isFinite((p.stats||{})[k]);});
  }
  function cleanChoice(raw,cat) {
    if (!raw || !Array.isArray(raw.ids)) return null;
    var ids=raw.ids.filter(function(id,i,a){return a.indexOf(id)===i && find(cat,id);}).slice(0,3);
    return ids.length ? {ids:ids, replace:typeof raw.replace==='string' && /^sk[0-9]{2,6}$/.test(raw.replace)?raw.replace:null} : null;
  }
  function offer(s,cat,S,T,ctx,rng) {
    var p=s.player, known=(p.skills||[]).filter(function(id){return find(cat,id);}), old=known[0] || s.obsoleteSkill || null;
    var obsolete=!!old && !active(find(cat,old),p);
    if (old && !obsolete) return null;
    if (!obsolete && !S.canGrant(ctx.ovr,ctx.award,T,ctx)) return null;
    var prev=cleanChoice(s.skillChoice,cat);
    if(prev && prev.replace===(obsolete?old:null) && prev.ids.every(function(id){return active(find(cat,id),p);})) return prev;
    var list=(cat||[]).filter(function(x){return x && x.unique && x.id!==old && active(x,p);});
    var preferred=list.filter(function(x){
      var side=x.fit && x.fit.role;
      return S.fits(x,p.role==='TW'&&side?Object.assign({},p,{role:side,type:side==='P'?p.ptype:p.type}):p,false);
    });
    var other=list.filter(function(x){return preferred.indexOf(x)===-1;});
    var ids=[];
    [preferred,other].forEach(function(a){
      while(a.length && ids.length<3) ids.push(a.splice(Math.floor(rng.next()*a.length),1)[0].id);
    });
    return ids.length?{ids:ids,replace:obsolete?old:null}:null;
  }
  function choose(s,id,cat) {
    var c=cleanChoice(s.skillChoice,cat);
    if(s.stage!=='pro'||!c||c.ids.indexOf(id)===-1||!active(find(cat,id),s.player)) return false;
    var old=(s.player.skills||[]).filter(function(k){return find(cat,k);})[0] || s.obsoleteSkill || null;
    if(old!==c.replace || old && active(find(cat,old),s.player)) return false;
    s.player.skills=(s.player.skills||[]).filter(function(x){return !find(cat,x)&&x!==old;}).concat([id]);
    s.skillChoice=null;
    delete s.obsoleteSkill;
    return true;
  }
  function modsText(skill,p) {
    var labels={contact:'컨택',power:'파워',speed:'주력',control:'제구',stuff:'구위',velo:'구속',stamina:'체력',field:'수비',bunt:'번트',eye:'선구안'};
    var m=skill && skill.effect && skill.effect.mods || {};
    return Object.keys(m).filter(function(k){return Number.isFinite(m[k])&&m[k]!==0&&Number.isFinite((p.stats||{})[k]);})
      .map(function(k){return (labels[k]||k)+(m[k]>0?' +':' ')+m[k];}).join(' · ');
  }
  return {items:items,clean:clean,merge:merge,wallet:wallet,purchase:purchase,assign:assign,grantCar:grantCar,isProperty:isProperty,isPlaceable:isPlaceable,location:location,ageRelief:ageRelief,backdrop:backdrop,find:find,active:active,cleanChoice:cleanChoice,offer:offer,choose:choose,modsText:modsText};
});

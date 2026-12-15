/* Career earned-salary ledger, cosmetic inventory and unique choices. No network or payments. */
(function (root, factory) {
  var a = factory();
  if (typeof module === 'object' && module.exports) module.exports = a;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.perks = a; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var items = [
    ['house','주택',35000,'현재 소속팀 홈구장의 선수키우기 경기에서 외야 배경에 보여요. 이적해도 따라가요.'],
    ['house_villa','정원형 주택',52000,'넓은 정원과 녹색 지붕. 현재 홈구장 외야 배경에 표시돼요.'],
    ['house_modern','모던 주택',68000,'넓은 창과 평지붕. 현재 홈구장 외야 배경에 표시돼요.'],
    ['tower','빌딩',180000,'현재 소속팀 홈구장 외야 배경에 표시돼요. 이적해도 따라가요.'],
    ['tower_brick','벽돌 상가',115000,'현재 소속팀 홈구장 외야 배경에 표시돼요. 이적해도 따라가요.'],
    ['tower_glass','유리 타워',245000,'현재 소속팀 홈구장 외야 배경에 표시돼요. 이적해도 따라가요.'],
    ['car','스포츠카',12000,'챔필 우측 외야에서 전시해요. 선수 키우기에서 우측 전시대를 홈런 타구로 직격하면 무료로 받을 수 있어요.'],
    ['gt','그랜드투어러',27000,'선택한 구장의 선수키우기 경기에 전시해요. 챔필은 기존 스포츠카 전용이에요.'],
    ['yacht','요트',80000,'오라클 파크의 선수키우기 경기에서 우측 담장 너머 매코비 코브에 보여요.'],
    ['kit','안티에이징 키트',45000,'노화에 따른 시즌 성장 감점만 35% 줄여요. 한 번 구입하면 은퇴까지 적용돼요.']
  ].map(function (x) { return Object.freeze({id:x[0], label:x[1], cost:x[2], text:x[3]}); });
  Object.freeze(items);
  var byId = Object.create(null);
  items.forEach(function (i) { byId[i.id] = i; });
  function natural(x, max) { return Number.isSafeInteger(x) && x > 0 && x <= max; }
  var houseIds=['house','house_villa','house_modern'];
  var towerIds=['tower','tower_brick','tower_glass'];
  var propertyIds=houseIds.concat(towerIds);
  function isHouse(id){return houseIds.indexOf(id)!==-1;}
  var gear = [
    ['bat-balance','밸런스 배트',2400,'contact',2],['bat-weight','웨이트 배트',2400,'power',2],
    ['bat-grip','미끄럼 방지 그립',1200,'contact',1],['bat-bands','타격 훈련 밴드',1200,'power',1],
    ['bat-gel','충격 흡수 장갑',1800,'contact',1],['bat-core','코어 훈련 도구',1800,'power',1],
    ['pit-seam','제구 훈련공',2400,'control',2],['pit-grip','피칭 그립 키트',2400,'stuff',2],
    ['pit-towel','릴리스 훈련 타월',1200,'control',1],['pit-band','피칭 저항 밴드',1200,'stuff',1],
    ['pit-velo','투구 동작 훈련구',2400,'velo',1],['pit-recovery','휴대용 회복 롤러',1800,'stamina',2]
  ].map(function(x){return {id:x[0],label:x[1],cost:x[2],stat:x[3],delta:x[4]};});
  var sponsors=[
    {id:'sport',label:'스포츠용품 캠페인',pay:3200},
    {id:'local',label:'지역 생활 캠페인',pay:2600},
    {id:'base',label:'야구교실 홍보 캠페인',pay:2900}
  ];
  var gearById=Object.create(null);
  gear.forEach(function(g){gearById[g.id]=g;});
  var statusNames={contact:'컨택',power:'파워',control:'제구',stuff:'구위',velo:'구속',stamina:'체력'};
  function history(raw,catalog) {
    var out={};
    Object.keys(raw||{}).forEach(function(k){
      var n=Number(k), id=raw[k];
      if(String(n)===k && natural(n,999) && typeof id==='string' && catalog.some(function(v){return v.id===id;})) out[k]=id;
    });
    return out;
  }
  function keyHash(key) {
    var h=2166136261;
    for(var i=0;i<key.length;i++)h=Math.imul(h^key.charCodeAt(i),16777619);
    return h>>>0;
  }
  function careerKey(s) {return String(s.cid||s.player.name||'career');}
  function offers(s) {
    if(!s || s.stage!=='pro' || !s.player || !natural(s.seasonNo,999))return [];
    var side=s.player.role==='B'?'bat-':s.player.role==='P'?'pit-':null, key=careerKey(s), p=clean(s.perks);
    var list=gear.filter(function(x){return !side||x.id.indexOf(side)===0;}).sort(function(a,b){return keyHash(key+a.id)-keyHash(key+b.id)||a.id.localeCompare(b.id);});
    var featured=list[(keyHash(key+':featured')+s.seasonNo)%2];
    var rollKey=key+':gear:'+s.seasonNo+':';
    var rows=[featured].concat(list.slice(2).sort(function(a,b){return keyHash(rollKey+a.id)-keyHash(rollKey+b.id)||a.id.localeCompare(b.id);}).slice(0,3));
    var bought=gearById[(p.gear||{})[s.seasonNo]];
    if(bought && !rows.some(function(g){return g.id===bought.id;})) rows[3]=bought;
    return rows;
  }
  function buyGear(s,id) {
    var item=offers(s).filter(function(g){return g.id===id;})[0], w=item&&wallet(s);
    if(!item||w.balance<item.cost || w.gearNow)return false;
    var p=clean(s.perks); p.gear=Object.assign({},p.gear);p.gear[s.seasonNo]=id;s.perks=p;return true;
  }
  function gearLabel(x) {return statusNames[x.stat]+' +'+x.delta+(x.stat==='velo'?' km/h':'');}
  function playerWithGear(s) {
    var pl=s.player, id=(clean(s.perks).gear||{})[s.seasonNo], g=gearById[id];
    if(s.stage!=='pro'||!g||!pl||!pl.stats||!Number.isFinite(pl.stats[g.stat]))return pl;
    var stats=Object.assign({},pl.stats);
    stats[g.stat]+=g.delta;
    return Object.assign({},pl,{stats:stats});
  }
  function sponsorOffer(s) {
    if(!s || s.stage!=='pro'||!s.status||!s.player||!natural(s.seasonNo,999))return null;
    var ads=clean(s.perks).ads||{}, current=ads[s.seasonNo], prior=ads[s.seasonNo-1];
    if(current)return null;
    var canRenew=prior&&s.status.opinion>=62;
    if(!canRenew && (prior || !(s.status.fame>=55)))return null;
    var found=canRenew?sponsors.filter(function(a){return a.id===prior;})[0]:sponsors[keyHash(careerKey(s)+':ad:'+s.seasonNo)%sponsors.length];
    return Object.assign({},found,{renew:!!canRenew});
  }
  function signSponsor(s,id) {
    var a=sponsorOffer(s);
    if(!a||a.id!==id)return false;
    var p=clean(s.perks);p.ads=Object.assign({},p.ads);p.ads[s.seasonNo]=id;s.perks=p;return true;
  }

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
    var p={owned:owned,locations:locations,carPrize:owned.indexOf('car')!==-1&&raw&&raw.carPrize===true};
    var g=history(raw&&raw.gear,gear), ads=history(raw&&raw.ads,sponsors);
    if(Object.keys(g).length)p.gear=g;
    if(Object.keys(ads).length)p.ads=ads;
    return p;
  }
  function merge(a,b) {
    a=clean(a);b=clean(b);
    var locations={};
    propertyIds.concat('gt').forEach(function(id){
      var x=a.locations[id], y=b.locations[id]; // explicit beats unassigned; stable tie-break for concurrent snapshots.
      if(x || y) locations[id]=x && y ? (x<y?x:y) : x||y;
    });
    function join(x,y){var out=Object.assign({},x);Object.keys(y||{}).forEach(function(k){if(!out[k]||y[k]<out[k])out[k]=y[k];});return out;}
    return clean({owned:a.owned.concat(b.owned),locations:locations,carPrize:a.carPrize||b.carPrize,gear:join(a.gear,b.gear),ads:join(a.ads,b.ads)});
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
    var g=perks.gear||{}, ads=perks.ads||{};
    var revenue=Object.keys(ads).reduce(function(sum,k){return sum+sponsors.filter(function(a){return a.id===ads[k];})[0].pay;},0);
    spent+=Object.keys(g).reduce(function(sum,k){return sum+gearById[g[k]].cost;},0);
    return {earned:earned, ads:revenue, adNow:ads[s.seasonNo]||null, gearNow:g[s.seasonNo]||null, spent:spent, balance:Math.max(0,earned+revenue-spent), owned:owned};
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
      if(isProperty(id)&&homeAt!==undefined)return parkId(homeAt)===at;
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
  return {items:items,clean:clean,merge:merge,wallet:wallet,purchase:purchase,assign:assign,grantCar:grantCar,isProperty:isProperty,isHouse:isHouse,isPlaceable:isPlaceable,offers:offers,buyGear:buyGear,gearLabel:gearLabel,playerWithGear:playerWithGear,sponsorOffer:sponsorOffer,signSponsor:signSponsor,location:location,ageRelief:ageRelief,backdrop:backdrop,find:find,active:active,cleanChoice:cleanChoice,offer:offer,choose:choose,modsText:modsText};
});

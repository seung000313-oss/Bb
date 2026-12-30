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
    ['car','스포츠카',12000,'챔필 우측 외야에서 전시해요. 선수 키우기에서 챔필 우중간 홈런존 쪽으로 홈런을 치면 무료로 받을 수 있어요.'],
    ['gt','그랜드투어러',27000,'현재 소속팀 홈구장의 선수키우기 경기에 전시해요. 이적해도 따라가요. 챔필은 기존 스포츠카 전용이라 보이지 않아요. 잠실·쿠어스 필드·코메리카 파크·체이스 필드 홈런존에 홈런을 치면 무료로 받아요(이미 있으면 스포츠카).'],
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
  var storableIds=propertyIds.concat('gt');
  function isStorable(id){return storableIds.indexOf(id)!==-1;}
  var gear = [
    ['bat-balance','밸런스 배트',2400,'contact',2],['bat-weight','웨이트 배트',2400,'power',2],
    ['bat-grip','미끄럼 방지 그립',1200,'contact',1],['bat-bands','타격 훈련 밴드',1200,'power',1],
    ['bat-gel','충격 흡수 장갑',1800,'contact',1],['bat-core','코어 훈련 도구',1800,'power',1],
    ['pit-seam','제구 훈련공',2400,'control',2],['pit-grip','피칭 그립 키트',2400,'stuff',2],
    ['pit-towel','릴리스 훈련 타월',1200,'control',1],['pit-band','피칭 저항 밴드',1200,'stuff',1],
    ['pit-velo','투구 동작 훈련구',2400,'velo',1],['pit-recovery','휴대용 회복 롤러',1800,'stamina',2]
  ].map(function(x){return {id:x[0],label:x[1],cost:x[2],stat:x[3],delta:x[4],kind:'basic',stats:{[x[3]]:x[4]}};}).concat([
    ['bat-soft-mitt','소프트 포구 글러브',1950,'judgment',{}, {catchError:.30}],
    ['bat-throw-grip','정밀 송구 그립',1950,'judgment',{}, {throwError:.35}],
    ['bat-steal-spikes','스타트 스파이크',2050,'judgment',{}, {steal:.06}],
    ['bat-sprint-spikes','가속 스파이크',2150,'judgment',{}, {steal:.08}],
    ['bat-endloaded','헤드웨이트 배트',3000,'trade',{contact:-1,power:4}],
    ['bat-short-barrel','숏배럴 배트',2900,'trade',{contact:4,power:-2}],
    ['bat-anchor-mitt','딥 포켓 글러브',2850,'trade',{speed:-2},{catchError:.45,throwError:.12}],
    ['bat-track-spikes','경량 트랙 스파이크',2950,'trade',{power:-2,speed:3},{steal:.08}],
    ['pit-field-mitt','마운드 수비 글러브',1900,'judgment',{}, {catchError:.30}],
    ['pit-throw-grip','견제 송구 그립',1900,'judgment',{}, {throwError:.35}],
    ['pit-command-kit','정밀 릴리스 키트',3000,'trade',{stuff:-2,control:4}],
    ['pit-fast-grip','강속구 그립',3000,'trade',{control:-2,velo:3}],
    ['pit-spin-seam','회전 보강 훈련구',2950,'trade',{velo:-2,stuff:4}],
    ['pit-pickoff-mitt','빠른 견제 글러브',2850,'trade',{stamina:-2},{throwError:.45,catchError:.12}]
  ].map(function(x){return {id:x[0],label:x[1],cost:x[2],kind:x[3],stats:x[4],judgment:x[5]||{}};}));
  // 1 = 1만원(게임 머니). 공개 리그 연봉 규모와 광고 사례를 참고한 밸런스 범위이며 실계약 단가가 아니다.
  var sponsorMarkets={
    kbo:{label:'KBO', ranges:[[300,900],[1000,2500],[3000,8000],[9000,20000]]},
    jp:{label:'NPB', ranges:[[600,1600],[1800,5000],[6000,18000],[20000,45000]]},
    us:{label:'MLB', ranges:[[1500,5000],[6000,16000],[20000,70000],[90000,300000]]}
  };
  var sponsorTiers=[
    {min:55,label:'지역 스폰서', rows:[
      ['local-shop','동네 스포츠 매장','SNS 홍보'],
      ['local-academy','지역 야구 아카데미','야구교실·팬 행사'],
      ['local-food','지역 외식 브랜드','매장 홍보']
    ]},
    {min:70,label:'중견 스폰서', rows:[
      ['regional-gear','야구 장비 전문 브랜드','장비 협찬·제품 촬영'],
      ['regional-sports','중견 스포츠웨어 브랜드','온라인 모델'],
      ['regional-retail','광역 유통 체인','지역 캠페인']
    ]},
    {min:85,label:'전국 대형 스폰서', rows:[
      ['national-sport','대형 스포츠 브랜드','시즌 전속 모델'],
      ['national-food','전국 식음료 기업','TV·디지털 광고'],
      ['national-auto','대표 자동차 브랜드','전국 캠페인']
    ]},
    {min:95,label:'최상위 스폰서', rows:[
      ['headline-signature','대형 스포츠용품 기업','시그니처 제품 캠페인'],
      ['headline-brand','대형 소비재 기업','대표 브랜드 캠페인'],
      ['headline-auto','대형 자동차 기업','프리미엄 앰배서더']
    ]}
  ];
  var legacyAds={
    sport:{id:'sport',label:'스포츠용품 캠페인',pay:3200},
    local:{id:'local',label:'지역 생활 캠페인',pay:2600},
    base:{id:'base',label:'야구교실 홍보 캠페인',pay:2900}
  };
  var sponsors=Object.create(null);
  sponsorTiers.forEach(function(t,i){
    t.rows=t.rows.map(function(r){
      var offer={id:r[0],sponsor:r[1],label:r[2],tier:i};
      sponsors[offer.id]=offer; return offer;
    });
  });
  function sponsorLeague(s) {
    var key=s.player.abroad&&s.player.abroad.league;
    return key==='jp'||key==='us'?key:'kbo';
  }
  function adHistory(raw) {
    var out={};
    Object.keys(raw||{}).forEach(function(k){
      var n=Number(k), a=raw[k];
      if(String(n)!==k || !natural(n,999))return;
      if(typeof a==='string'){
        if(Object.prototype.hasOwnProperty.call(legacyAds,a))out[k]=a;
        return;
      }
      if(!a || typeof a!=='object' || typeof a.id!=='string' || !sponsors[a.id] ||
        !Object.prototype.hasOwnProperty.call(sponsorMarkets,a.league))return;
      var r=sponsorMarkets[a.league].ranges[sponsors[a.id].tier];
      if(Number.isSafeInteger(a.pay)&&a.pay>=r[0]&&a.pay<=r[1]&&a.pay%10===0)
        out[k]={id:a.id,league:a.league,pay:a.pay};
    });
    return out;
  }
  function adReceipt(entry) {
    if(!entry)return null;
    if(typeof entry==='string')return legacyAds[entry];
    var def=sponsors[entry.id], market=sponsorMarkets[entry.league];
    return Object.assign({},def,entry,{size:entry.league==='us'&&def.tier===3?'글로벌 대형 스폰서':sponsorTiers[def.tier].label,market:market.label});
  }
  function joinAds(x,y) {
    var out=Object.assign({},x);
    Object.keys(y||{}).forEach(function(k){
      var a=out[k], b=y[k];
      if(!a || (typeof a!=='string' && (typeof b==='string' ||
        (b.pay<a.pay || (b.pay===a.pay && b.id+':'+b.league<a.id+':'+a.league)))))out[k]=b;
      else if(typeof a==='string'&&typeof b==='string'&&b<a)out[k]=b;
    });
    return out;
  }
  var gearById=Object.create(null);
  gear.forEach(function(g){gearById[g.id]=g;});
  var statusNames={contact:'컨택',power:'파워',speed:'주력',control:'제구',stuff:'구위',velo:'구속',stamina:'체력'};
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
    if(!s||s.stage!=='pro'||!s.player||!natural(s.seasonNo,999))return [];
    var role=s.player.role, side=role==='B'?'bat-':role==='P'?'pit-':null;
    if(!side&&role!=='TW')return [];
    var key=careerKey(s)+':gear:v2:'+s.seasonNo+':';
    // Mix all bits before ranking so adjacent season seeds do not preserve the same order.
    function rank(g) {
      var h=keyHash(key+g.id);
      h=Math.imul(h^(h>>>16),0x85ebca6b);
      return (h^(h>>>13))>>>0;
    }
    var list=gear.filter(function(g){return !side||g.id.indexOf(side)===0;})
      .sort(function(a,b){return rank(a)-rank(b)||a.id.localeCompare(b.id);});
    var rows=['basic','judgment','trade'].map(function(k){return list.find(function(g){return g.kind===k;});});
    rows.push(list.find(function(g){return rows.indexOf(g)===-1;}));
    var bought=gearById[(clean(s.perks).gear||{})[s.seasonNo]];
    if(bought&&rows.indexOf(bought)===-1)rows[3]=bought;
    return rows;
  }
  function buyGear(s,id) {
    var item=offers(s).filter(function(g){return g.id===id;})[0], w=item&&wallet(s);
    if(!item||w.balance<item.cost || w.gearNow)return false;
    var p=clean(s.perks); p.gear=Object.assign({},p.gear);p.gear[s.seasonNo]=id;s.perks=p;return true;
  }
  function activeGear(s) {
    if(!s||s.stage!=='pro'||!s.player||!natural(s.seasonNo,999))return null;
    var g=gearById[(clean(s.perks).gear||{})[s.seasonNo]];
    var role=s.player.role;
    return g&&(role==='TW'||(role==='B'&&g.id.indexOf('bat-')===0)||(role==='P'&&g.id.indexOf('pit-')===0))?g:null;
  }
  function gearJudgment(s, side) {
    var g=activeGear(s);
    if(!g||!g.judgment||(side&&g.id.indexOf(side==='P'?'pit-':'bat-')!==0))return {};
    return Object.assign({},g.judgment);
  }
  function gearLabel(g) {
    var stats=Object.keys(g.stats||{}).sort(function(a,b){return g.stats[a]-g.stats[b];}).map(function(k){
      var n=g.stats[k];return statusNames[k]+(n<0?' −':' +')+Math.abs(n)+(k==='velo'?' km/h':'');
    });
    var j=g.judgment||{};
    if(j.catchError)stats.push('내 포구 실책 확률 −'+Math.round(j.catchError*100)+'%');
    if(j.throwError)stats.push('내 악송구 확률 −'+Math.round(j.throwError*100)+'%');
    if(j.steal)stats.push('내 2·3루 도루 성공률 +'+Math.round(j.steal*100)+'%p');
    return stats.join(' · ');
  }
  function playerWithGear(s) {
    if(!s||!s.player)return null;
    var pl=s.player, g=activeGear(s);
    if(!g||!pl.stats)return pl;
    var stats=Object.assign({},pl.stats);
    if(pl.role!=='B'&&!Number.isFinite(stats.stamina))stats.stamina=Number.isFinite(pl.stamina)?pl.stamina:70;
    Object.keys(g.stats).forEach(function(k){
      if(Number.isFinite(stats[k]))stats[k]=Math.max(k==='velo'?100:1,stats[k]+g.stats[k]);
    });
    return Object.assign({},pl,{stats:stats,careerGear:gearJudgment(s),careerGearSpeed:stats.speed-pl.stats.speed||0});
  }
  function sponsorOffers(s) {
    if(!s||s.stage!=='pro'||!s.status||!s.player||!natural(s.seasonNo,999)||!Number.isFinite(s.status.fame))return [];
    var ads=clean(s.perks).ads||{}, prior=ads[s.seasonNo-1];
    if(ads[s.seasonNo])return [];
    var tier=-1;
    for(var i=0;i<sponsorTiers.length;i++)if(s.status.fame>=sponsorTiers[i].min)tier=i;
    if(tier<0)return [];
    var lg=sponsorLeague(s), range=sponsorMarkets[lg].ranges[tier], t=sponsorTiers[tier];
    var seed=careerKey(s)+':ad:'+s.seasonNo+':'+lg+':';
    var oldId=prior&&typeof prior==='object'&&prior.league===lg?prior.id:null;
    var renew=oldId&&sponsors[oldId].tier===tier&&s.status.opinion>=62;
    var fresh=t.rows.filter(function(x){return x.id!==oldId;}).sort(function(a,b){
      return keyHash(a.id+seed)-keyHash(b.id+seed)||a.id.localeCompare(b.id);
    });
    var choices=renew?[sponsors[oldId],fresh[0]]:fresh.slice(0,2);
    return choices.map(function(x){
      var isRenew=!!renew&&x.id===oldId;
      var roll=(keyHash(x.id+':fee:'+seed)%1001)/1000;
      var demand=(Math.min(s.status.fame,100)-t.min)/((sponsorTiers[tier+1]||{min:101}).min-t.min);
      var pay=Math.round((range[0]+(range[1]-range[0])*(.65*roll+.35*demand))/10)*10;
      if(isRenew)pay=Math.max(pay,prior.pay);
      return Object.assign(adReceipt({id:x.id,league:lg,pay:pay}),{renew:isRenew});
    });
  }
  function sponsorOffer(s) {return sponsorOffers(s)[0]||null;}
  function signSponsor(s,id) {
    var a=sponsorOffers(s).filter(function(x){return x.id===id;})[0];
    if(!a)return false;
    var p=clean(s.perks);p.ads=Object.assign({},p.ads);
    p.ads[s.seasonNo]={id:a.id,league:a.league,pay:a.pay};
    s.perks=p;return true;
  }

  function isProperty(id) { return propertyIds.indexOf(id)!==-1; }
  function isPlaceable(id) { return isProperty(id)||id==='gt'; }
  function parkId(x) { return typeof x==='string' && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(x) ? x : null; }
  // Stock-event ticks move the quote; completed seasons also move it in Quick.
  // Separate deterministic stream: no changes to the stock or match RNG.
  function propertyPrice(s,id) {
    var item=byId[id];
    if(!item)return 0;
    if(!isProperty(id))return item.cost;
    var season=natural(s&&s.seasonNo,999)?s.seasonNo:1;
    var t=s&&s.stocks&&s.stocks.tick, tick=(season-1)*6+(Number.isSafeInteger(t)?Math.max(0,Math.min(4000,t)):0);
    function anchor(k){
      if(!k)return 0;
      var str=String(s&&s.cid||'career')+'|estate|'+id+'|'+k,h=2166136261;
      for(var j=0;j<str.length;j++)h=Math.imul(h^str.charCodeAt(j),16777619);
      h=Math.imul(h^(h>>>16),0x45d9f3b);h=Math.imul(h^(h>>>16),0x45d9f3b);
      return ((h^(h>>>16))>>>0)/4294967295*2-1;
    }
    var k=Math.floor(tick/12), f=(tick%12)/12;
    var x=anchor(k)*(1-f)+anchor(k+1)*f, limit=isHouse(id)?.16:.21;
    return Math.round(item.cost*(1+x*limit));
  }
  function settleRent(s,season) {
    if(!s||s.stage!=='pro'||season!==s.seasonNo||!natural(season,999))return 0;
    var p=clean(s.perks), ledger=p.rents||{};
    if(Object.hasOwn(ledger,season))return 0;
    var paid=towerIds.reduce(function(total,id){
      if(p.owned.indexOf(id)===-1)return total;
      var lot=(p.lots||{})[id];
      return total+(!lot||lot.season<season?Math.floor(propertyPrice(s,id)*.03):0);
    },0);
    if(paid){p.rents=Object.assign({},ledger,{[season]:paid});s.perks=p;}
    return paid;
  }
  function totalAssets(s,stocks) {
    var w=wallet(s), v=stocks&&stocks.ready()?stocks.summary(s).value:0;
    return Math.floor((w.cashWon+v)/10000)+w.property;
  }
  function clean(raw) {
    var a=raw && Array.isArray(raw.owned) ? raw.owned : [];
    var owned=items.filter(function(x){return a.indexOf(x.id)!==-1;}).map(function(x){return x.id;});
    var locations={}, src=raw && raw.locations;
    propertyIds.concat('gt').forEach(function(id){
      var p=parkId(src && src[id]); if(p && (id!=='gt'||p!=='gwangju') && owned.indexOf(id)!==-1) locations[id]=p;
    });
    var p={owned:owned,locations:locations,carPrize:owned.indexOf('car')!==-1&&raw&&raw.carPrize===true};
    if(owned.indexOf('gt')!==-1&&raw&&raw.gtPrize===true)p.gtPrize=true;
    var hidden=raw&&Array.isArray(raw.storedHouses)?raw.storedHouses:[];
    var stored=storableIds.filter(function(id){return owned.indexOf(id)!==-1&&hidden.indexOf(id)!==-1;});
    if(stored.length)p.storedHouses=stored;
    var g=history(raw&&raw.gear,gear), ads=adHistory(raw&&raw.ads);
    if(Object.keys(g).length)p.gear=g;
    if(Object.keys(ads).length)p.ads=ads;
    var lots={}, rents={};
    propertyIds.forEach(function(id){
      var x=raw&&raw.lots&&raw.lots[id];
      if(owned.indexOf(id)!==-1&&x&&natural(x.season,999)&&natural(x.cost,Math.ceil(byId[id].cost*1.22))&&x.cost>=Math.floor(byId[id].cost*.78))lots[id]={season:x.season,cost:x.cost};
    });
    Object.keys(raw&&raw.rents||{}).forEach(function(k){
      var n=Number(k), pay=raw.rents[k];
      if(String(n)===k&&natural(n,999)&&natural(pay,20000)&&towerIds.some(function(id){return owned.indexOf(id)!==-1;}))rents[k]=pay;
    });
    if(Object.keys(lots).length)p.lots=lots;
    if(Object.keys(rents).length)p.rents=rents;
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
    var lots={};
    propertyIds.forEach(function(id){
      var x=(a.lots||{})[id], y=(b.lots||{})[id];
      if(x||y)lots[id]=!y||x&&(x.season<y.season||x.season===y.season&&x.cost<=y.cost)?x:y;
    });
    return clean({lots:lots,rents:join(a.rents,b.rents),owned:a.owned.concat(b.owned),locations:locations,carPrize:a.carPrize||b.carPrize,gtPrize:a.gtPrize||b.gtPrize,storedHouses:(a.storedHouses||[]).concat(b.storedHouses||[]),gear:join(a.gear,b.gear),ads:joinAds(a.ads,b.ads)});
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
    var earned = 0, seen = Object.create(null), completed = Object.create(null);
    (s.records || []).forEach(function (r) {
      if(r && natural(r.season,999))completed[r.season]=true;
      if (!r || !natural(r.season,999) || !natural(r.salary,100000000) || seen[r.season]) return;
      earned += r.salary; seen[r.season] = true;
    });
    var signing=0, incentive=0;
    Object.keys(s.contractBonusReceipts||{}).slice(0,400).forEach(function(k){
      var a=s.contractBonusReceipts[k];
      if(!natural(a,800000000))return;
      if(/^S[1-9][0-9]{0,2}$/.test(k))signing+=a;
      if(/^I[1-9][0-9]{0,2}-(?:avg|hr|w|sv|hld)$/.test(k))incentive+=a;
    });
    var perks=clean(s.perks), owned=perks.owned;
    var spent=owned.reduce(function (n,id) { return n+((id==='car'&&perks.carPrize)||(id==='gt'&&perks.gtPrize)?0:((perks.lots||{})[id]||byId[id]).cost); },0);
    var g=perks.gear||{}, ads=perks.ads||{};
    var revenue=Object.keys(ads).reduce(function(sum,k){return sum+adReceipt(ads[k]).pay;},0);
    spent+=Object.keys(g).reduce(function(sum,k){return sum+gearById[g[k]].cost;},0);
    var rents=perks.rents||{}, rental=Object.keys(rents).reduce(function(n,k){return n+(completed[k]?rents[k]:0);},0);
    var property=owned.reduce(function(n,id){return n+(isProperty(id)?propertyPrice(s,id):0);},0);
    // 주식 매매 현금 흐름(원 단위, 산 돈은 빼고 판 돈은 더함). 잔액은 만원 단위로 내림.
    var flow=s.stocks&&Number.isSafeInteger(s.stocks.flow)?s.stocks.flow:0, cashWon=Math.max(0,(earned+signing+incentive+revenue+rental-spent)*10000+flow);
    return {earned:earned, signing:signing, incentive:incentive, rental:rental, property:property, ads:revenue, adNow:adReceipt(ads[s.seasonNo]), gearNow:g[s.seasonNo]||null, spent:spent, stockFlow:flow, cashWon:cashWon, balance:Math.floor(cashWon/10000), owned:owned};
  }
  function purchase(s,id,at,available) {
    if (!s || s.stage !== 'pro' || typeof id !== 'string' || !byId[id]) return false;
    if (isPlaceable(id) && id!=='gt' && !availablePark(at,available)) return false;
    var place=isPlaceable(id) && availablePark(at,available) && !(id==='gt'&&at==='gwangju');
    var w=wallet(s);
    var cost=propertyPrice(s,id);
    if(w.balance<cost || w.owned.indexOf(id)!==-1) return false;
    s.perks=merge(s.perks,{owned:[id],locations:place?{[id]:at}:{},lots:isProperty(id)?{[id]:{season:natural(s.seasonNo,999)?s.seasonNo:1,cost:cost}}:{}});
    return true;
  }
  function grantCar(s) {
    if(!s||s.stage!=='pro')return false;
    var p=clean(s.perks);if(p.owned.indexOf('car')!==-1)return false;
    s.perks=merge(p,{owned:['car'],carPrize:true});return true;
  }
  // 홈런존 경품. 챔필(gwangju)은 스포츠카, 외야 넓은 구장은 그랜드투어러를 그 구장에 전시(이미 있으면 스포츠카). 받은 차 id 또는 false.
  var prizeParks=['jamsil','coors','comerica','chase'];
  function grantPrize(s,at) {
    if(!s||s.stage!=='pro')return false;
    if(at==null||at==='gwangju')return grantCar(s)?'car':false;
    if(prizeParks.indexOf(at)===-1)return false;
    var p=clean(s.perks);
    if(p.owned.indexOf('gt')===-1){s.perks=merge(p,{owned:['gt'],locations:{gt:at},gtPrize:true});return 'gt';}
    return grantCar(s)?'car':false;
  }
  function ageRelief(s) { return clean(s && s.perks).owned.indexOf('kit')!==-1 ? .35 : 0; }
  function storeHouse(s,id,stored) {
    if(!s || ['pro','retired'].indexOf(s.stage)===-1 || !isStorable(id) || typeof stored!=='boolean')return false;
    var p=clean(s.perks);
    if(p.owned.indexOf(id)===-1)return false;
    var hidden=(p.storedHouses||[]).filter(function(x){return x!==id;});
    if(stored)hidden.push(id);
    if(hidden.length)p.storedHouses=hidden;
    else delete p.storedHouses;
    s.perks=p;
    return true;
  }
  function backdrop(s,at,homeAt) {
    if(!s || s.stage!=='pro' || !parkId(at)) return [];
    var p=clean(s.perks), hidden=p.storedHouses||[];
    return p.owned.filter(function(id){
      if(hidden.indexOf(id)!==-1)return false;
      if(isProperty(id)&&homeAt!==undefined)return parkId(homeAt)===at;
      if(id==='gt'&&homeAt!==undefined)return parkId(homeAt)===at&&at!=='gwangju';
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
  return {items:items,clean:clean,merge:merge,wallet:wallet,propertyPrice:propertyPrice,settleRent:settleRent,totalAssets:totalAssets,purchase:purchase,assign:assign,grantCar:grantCar,grantPrize:grantPrize,prizeParks:prizeParks.slice(),isProperty:isProperty,isHouse:isHouse,isStorable:isStorable,isPlaceable:isPlaceable,offers:offers,buyGear:buyGear,gearLabel:gearLabel,gearJudgment:gearJudgment,playerWithGear:playerWithGear,sponsorOffer:sponsorOffer,sponsorOffers:sponsorOffers,signSponsor:signSponsor,location:location,ageRelief:ageRelief,storeHouse:storeHouse,backdrop:backdrop,find:find,active:active,cleanChoice:cleanChoice,offer:offer,choose:choose,modsText:modsText};
});

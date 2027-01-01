/* Career calendar: deterministic future league snapshots, independent of match RNG. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.timeline = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var BASE = 2026, LAST = 2051;
  // The amounts are USD. No claim that simulated contracts equal actual contracts.
  var KBO_2026=Object.freeze({ordinary:3,ordinaryMaxSameRole:2,asia:1,ordinaryNewMax:1000000,
    ordinaryTeamCap:4000000,renewalCapIncrease:100000,asiaNewMax:200000,asiaMonthlyMax:20000,
    asiaChanges:1,temporaryMinWeeks:6,ordinaryTemporaryMonthlyMax:100000,registered:29,
    faYears:8,collegeFaYears:7,repeatFaYears:4,faProtectA:20,faProtectB:25,
    secondDraftProtect:35,secondDraftFirstDays:50,secondDraftSecondDays:30});

  var FIELD = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
  var DEFENSIVE = FIELD.slice(0, -1);
  var DEPTH = DEFENSIVE.concat(['SP', 'RP']);
  var NAMES = [
    ['김','이','박','최','정','강','윤','장','임','한','오','서','신','권','황','안','송','전','홍','류','고','문','양','손','배','유','백','남','심','노','하','곽','성','차','주','우','구','진','맹','편','목','표','라','여','석','길','설','변','명','함'],
    ['서','윤','준','재','현','성','우','도','한','지','유','민','찬','승','건','영','태','주','연','시','이','예','정','동','세','용','기','원','호','하','온','규','선','두','의','강','인','해','은','하','정','환','산','광','문','관','나','다','소','신'],
    ['호','윤','성','민','우','진','현','규','운','준','석','한','재','혁','영','빈','완','수','혁','훈','휘','찬','하','연','국','겸','영','경','찬','원','기','동','안','언','연','용','원','헌','범','일','명','섭','중','서','유','율','원','결','오','강']
  ];

  // Names and skill profiles for projected recruits are fictional, not scraped
  // real athletes. Asia quota can be a pitcher or hitter, independently of
  // the ordinary 3-player quota (BFA nations or Australia per KBO's 2026 rule).
  var FOREIGN_NAMES = {
    US:[['브랜든','타일러','코너','카슨','케빈','조던','로스','제럴드','앤디','메이슨','딜런','콜린','네이선','그레이슨','라이언','애런','애덤','에릭','루크','로건','조셉','알렉스','데릭'],
      ['로웰','켈러','코너스','워드','워너','헨슨','파커','도슨','데커','브래들리','케인','브룩셔','마셜','스타인','웨슬리','웰러','브레너','워커','하틀리','리처드','모건','데니스','힐턴','클레이','맥린','맥웰','던바','블레어']],
    DO:[['미겔','알렉시스','루벤','라몬','마누엘','후안','로베르토','에르난','마르코','프란시스코','카를로스','오스카','마리오','루이스','안드레스','에드가르','헥토르','빅토르','라파엘','에밀리오'],
      ['몬테로','아길라르','마테오','아리아스','델가도','피게로아','오르테가','에스피노사','솔라노','발데스','레온','페라스','벨라스케스','메디나','피네다','세라노','마르테스','바스케스','마티아스','코르테스']],
    JP:[['아사노','오가와','이노우에','마츠모리','히라노','후지타','미우라','나카타','이토','오카자키','시바타','노무라','마키노','호리이','나가시마','오쿠다','이시바시','후쿠모토','모리야마','야기'],
      ['료타','쇼','유키히로','카즈마','케이스케','타쿠야','유타로','히로아키','코다이','신타로','슌','하루토','유이치','켄스케','소타','토모야','키요시','요시토','타츠키','아키라']],
    TW:[['린','천','쑨','장','허','예','루','황','류','우','쉬','차이','왕','양','뤄'],
      ['웨이룽','즈청','이쥔','준하오','천위','밍제','즈양','위샹','유룽','즈웨이','이항','밍쉰','루이안','진웨이','루이헝']],
    AU:[['리엄','노아','잭슨','올리버','제이미','잭','휴','라일리','맥스','네이트','해리슨','대니','루이스','코비','벤','앨런','제이든','에이든'],
      ['호프먼','버클리','베넷','콜먼','스펜서','프레이저','버틀러','이스트먼','호킨스','모리슨','플래처','리드','램지','월리스','에드먼즈','브리스톨','펠튼','캠벨']]
  };

  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  function rng(seed) {
    var state = hash(String(seed));
    function next() {
      state = (state + 0x6d2b79f5) | 0;
      var x = Math.imul(state ^ state >>> 15, state | 1);
      x ^= x + Math.imul(x ^ x >>> 7, x | 61);
      return ((x ^ x >>> 14) >>> 0) / 4294967296;
    }
    return {next:next, int:function(a,b){return a + Math.floor(next() * (b - a + 1));}};
  }
  function nameOf(s) { return String(s || '').replace(/^'?\d{2,4}\s+/, '').trim(); }
  function seasonName(s, y) { return "'" + String(y).slice(-2) + ' ' + nameOf(s); }
  function posOf(p) { return p.isP ? (p.role === 'SP' ? 'SP' : 'RP') : (FIELD.includes(p.pos) ? p.pos : 'DH'); }
  function quality(p) {
    return p.isP ? (+p.control * .48 + +p.stuff * .52 || 48) :
      ((+p.contact || 45) * .49 + (+p.power || 45) * .39 + (+p.speed || 50) * .12);
  }
  function copy(p) {
    var n = Object.assign({}, p);
    if (Array.isArray(p.arsenal)) n.arsenal = p.arsenal.map(function (a) { return Object.assign({}, a); });
    if(Array.isArray(p.pitchRepertoire))n.pitchRepertoire=p.pitchRepertoire.map(function(a){return Object.assign({},a);});
    return n;
  }
  function laterAge(p, y) { return y - p.birthYear; }
  function teamFor(v, clubs) {
    var m = clubs.filter(function (c) { return v === c.id || v === c.key || v === c.short; });
    if (typeof v !== 'string' || !v || m.length !== 1) throw new RangeError('career timeline: invalid club ' + String(v));
    return m[0].id;
  }
  function stableSort(a,b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }
  function count(players, pos) { return players.reduce(function (n,p) { return n + Number(posOf(p) === pos); }, 0); }
  function bats(players) { return players.filter(function(p){return !p.isP;}).length; }
  function distinctName(r, seen) {
    for (var i = 0; i < 400; i++) {
      var n = NAMES.map(function (list) { return list[r.int(0,list.length - 1)]; }).join('');
      if (!seen.has(n)) { seen.add(n); return n; }
    }
    throw new Error('career timeline: generated names exhausted');
  }
  function foreignName(category,r,seen) {
    var region=category==='asia' ? (r.next()<.72?'JP':r.next()<.55?'TW':'AU') : (r.next()<.58?'US':'DO');
    var names=FOREIGN_NAMES[region];
    for(var i=0;i<400;i++){
      var first=names[0][r.int(0,names[0].length-1)],last=names[1][r.int(0,names[1].length-1)],n=first+' '+last;
      // JP/TW are written family-name first. Western/Latin names use the last component.
      var surname=region==='JP'||region==='TW'?first:last;
      if(!seen.has(n)){seen.add(n);return {name:surname,fullName:n,nation:region};}
    }
    throw new Error('career timeline: generated foreign names exhausted');
  }
  function foreign(p){return p.foreignCategory==='ordinary'||p.foreignCategory==='asia';}
  function ordinary(p){return p.foreignCategory==='ordinary';}
  function normalizedPos(raw, r) {
    var p = String(raw || '').trim().toUpperCase();
    if (p === 'P' || p === '투수' || p === 'TW' || p === '투타') return r.next() < .45 ? 'SP' : 'RP';
    if (p === 'IF' || p === '내야수') return FIELD[r.int(1,4)];
    if (p === 'OF' || p === '외야수') return FIELD[r.int(5,7)];
    if (p === '포수') return 'C';
    if (DEPTH.includes(p) || p === 'DH') return p;
    throw new TypeError('career timeline: invalid rookie position ' + p);
  }
  var PITCH_POOL=[['슬라이더',-11],['커브',-20],['체인지업',-14],['투심',-4],['싱커',-5],['커터',-7],['스플리터',-12],['포크',-15],['서클체인지',-14],['스위퍼',-13],['너클커브',-18],['슬러브',-16]];
  function normalizeArsenal(rows) {
    var sum=rows.reduce(function(a,q){return a+q.u;},0)||1;
    var remain=1000, raw=rows.map(function(q){return q.u*1000/sum;});
    rows.forEach(function(q,i){q.u=Math.floor(raw[i]);remain-=q.u;});
    var order=rows.map(function(q,i){return i;}).sort(function(a,b){return (raw[b]%1)-(raw[a]%1)||a-b;});
    for(var j=0;j<remain;j++)rows[order[j%rows.length]].u++;
    rows.forEach(function(q){q.u/=10;});return rows;
  }
  function gradeModel(q,usage) {
    var value=.6*q.stuff+.4*q.control+(usage>=35?8:usage>=20?4:usage>=10?0:-7);
    return value>=96?'S':value>=85?'A':value>=69?'B':'C';
  }
  function modelArsenal(q) {
    // A separate per-identity stream prevents changed repertoire from changing
    // transfer/draft/season RNG. All fictional profiles are labeled estimates.
    var r=rng('pitch-profile|'+q.id), strong=q.role==='SP'&&quality(q)>=78;
    var count=strong?r.int(4,6):q.role==='SP'?r.int(3,4):r.int(2,4);
    var pool=PITCH_POOL.slice(), rows=[{n:'포심',v:q.velo,u:r.int(32,48),source:'game-estimate'}];
    while(rows.length<count){var def=pool.splice(r.int(0,pool.length-1),1)[0];rows.push({n:def[0],v:q.velo+def[1]+r.int(-2,2),u:r.int(6,22),source:'game-estimate'});}
    normalizeArsenal(rows);rows.forEach(function(a){a.g=gradeModel(q,a.u);});return rows;
  }
  function modelPlayer(data, y, r) {
    var p = normalizedPos(data.position, r), rnd = r.int(0,100);
    var rookie = data.source === 'draft2027' || data.source === 'fictionalDraft';
    var bias = rookie ? clamp(9 - (data.round || 7), -4, 8) : 0;
    var base = 46 + bias + r.int(-5,6);
    var q = {id:data.id,personId:data.id,name:data.name,club:data.club,order:data.order || 0,hand:rnd < 25 ? 'L' : 'R',
      isP:p === 'SP' || p === 'RP',birthYear:y - (data.age || (rookie ? r.int(18,21) : r.int(23,27))),
      source:data.source, enteredYear:y, draftRound:data.round || null, draftPick:data.pick || null,
      potential:clamp(base + r.int(11,27) + (bias > 4 ? r.int(0,6) : 0),55,96), onFarm:rookie};
    if (data.school) q.school = data.school;
    if (q.isP) {
      q.role=p; q.cl=false; q.arm=rnd < 16 ? 'side' : 'over'; q.velo=r.int(136,151)+(bias > 4 ? 1 : 0);
      q.stuff=clamp(base+r.int(-5,6),34,80); q.control=clamp(base+r.int(-5,6),34,80); q.stamina=p === 'SP' ? r.int(66,82) : r.int(42,60);
      q.arsenal=modelArsenal(q);q.pitchRepertoire=q.arsenal;
    } else {
      q.pos=p; q.contact=clamp(base+r.int(-5,6),34,80); q.power=clamp(base+r.int(-8,9),31,82);
      q.speed=clamp(54 + (['SS','CF','2B'].includes(p) ? 9 : 0) + r.int(-12,15),32,90);
    }
    return q;
  }

  // 예정된 홈구장 이전: moves = { 구단 id: [[시작 시즌, 구장 id], ...] }. 그 시즌까지 시작한 마지막 이전만 적용한다.
  // future()가 만든 구단 사본에만 쓴다(2026 이전 명단은 그대로).
  function moveHomes(league, moves, parks) {
    if (!league || league.season <= BASE || !moves) return league;
    league.clubs.forEach(function (c) {
      (moves[c.id] || []).forEach(function (m) {
        if (league.season >= m[0] && parks[m[1]]) { c.parkId = m[1]; c.park = parks[m[1]]; }
      });
    });
    return league;
  }

  function future(baseLeague, year, seed, rookieData, config) {
    if (!Number.isInteger(year) || year < BASE || year > LAST) throw new RangeError('career timeline: year');
    if (!baseLeague || !Array.isArray(baseLeague.clubs) || !baseLeague.clubs.length || !Array.isArray(baseLeague.players)) throw new TypeError('career timeline: base league');
    if (year === BASE) return baseLeague;
    config = config || {};
    var clubs = baseLeague.clubs.map(function(c){return Object.assign({},c);}).sort(stableSort);
    var clubIds = new Set(clubs.map(function(c){return c.id;}));
    var knownNames = new Set((config.reservedNames || []).map(nameOf)), knownIds = new Set(), people = new Set();
    var league = Object.assign({},baseLeague,{season:year,clubs:clubs});
    var stream = String(seed == null ? 0 : seed);
    var active = [], farm = [], moves = [], retired = [], promoted = [], drafted = [], styles = {};
    var foreignTransactions=[], foreignContracts=[], domesticTransactions=[], secondDraftLists=[], foreignAnchorExcluded=[], people27=[], noted=new Set();
    function admit(input) {
      var p = copy(input);
      p.name = nameOf(p.name);
      if (!p.name || typeof p.id !== 'string' || !clubIds.has(p.club)) throw new TypeError('career timeline: player row');
      var person = p.personId || p.id;
      if (knownIds.has(p.id) || people.has(person)) return null;
      knownIds.add(p.id); people.add(person); knownNames.add(p.fullName||p.name);
      p.personId = person;
      if(p.isP&&Array.isArray(p.arsenal)&&p.arsenal.length)p.pitchRepertoire=p.arsenal;
      var guessed = BASE - (22 + hash(String(person)) % 14);
      p.birthYear = Number.isInteger(p.birthYear) && p.birthYear <= BASE - 16 && p.birthYear >= BASE - 50 ? p.birthYear :
        (Number.isInteger(p.age) && p.age >= 16 && p.age <= 50 ? BASE - p.age : guessed);
      if(!foreign(p)){
        // Historical annual cards establish seasons of appearance, not 145-day registration.
        p.enteredYear=Number.isInteger(p.enteredYear)&&p.enteredYear<=BASE?p.enteredYear:Math.min(BASE,p.birthYear+19);
        p.serviceSeasons=Number.isInteger(p.serviceSeasons)?Math.max(0,p.serviceSeasons):Math.max(1,Math.min(BASE-p.enteredYear+1,18));
        p.serviceSource=p.serviceSource||'estimated-age';
        p.faCount=Math.max(0,+p.faCount||0);
      }
      return p;
    }
    baseLeague.players.slice().sort(stableSort).forEach(function(p){
      var q=admit(p);if(!q)return;
      if(config.foreignQuota&&foreign(q)&&q.foreignStatus&&q.foreignStatus!=='active'){
        // Annual stats cards remain in years[2026], but an expired replacement
        // or already released player is not an incumbent under the 2027 quota.
        foreignAnchorExcluded.push({id:q.id,name:q.name,club:q.club,category:q.foreignCategory,status:q.foreignStatus});
        return;
      }
      if(config.foreignQuota&&foreign(q)){
        q.foreignStatus='active';
        if(!Number.isInteger(q.foreignStartYear)||q.foreignStartYear>BASE)q.foreignStartYear=BASE;
      }
      active.push(q);
    });
    var openingProtected = new Set();
    (config.fixedMoves || []).forEach(function(m) {
      var dest = teamFor(m.team,clubs), src = m.from == null ? null : teamFor(m.from,clubs);
      var candidates = active.filter(function(p){return (m.id ? p.id === m.id : p.name === nameOf(m.name)) && (!src || p.club === src) && (typeof m.isP !== 'boolean' || m.isP === p.isP);});
      if (candidates.length > 1) throw new Error('career timeline: ambiguous fixed transfer ' + m.name);
      var p = candidates[0], from = p ? p.club : src;
      if (!p && m.fallback) {
        if (m.id && m.fallback.id !== m.id || m.name && nameOf(m.name) !== nameOf(m.fallback.name)) throw new Error('career timeline: fallback identity mismatch');
        p = admit(Object.assign({},m.fallback,{club:dest}));
        if (p) active.push(p);
      }
      if (!p) throw new Error('career timeline: missing fixed transfer ' + m.name);
      p.club = dest; openingProtected.add(p.id);
      moves.push({id:p.id,name:p.name,from:from,to:dest,year:2027,fixed:true,route:'fixed'});
    });
    (config.fixedAdds || []).forEach(function(m,i) {
      var dest = teamFor(m.team,clubs);
      var matches = active.filter(function(p){return m.id ? p.id === m.id : p.name === nameOf(m.name);});
      if (matches.length > 1) throw new Error('career timeline: ambiguous fixed addition ' + m.name);
      var p = matches[0], from = p ? p.club : null;
      if (p) p.club = dest;
      else if (m.fallback) {
        if (m.id && m.fallback.id !== m.id || nameOf(m.name) !== nameOf(m.fallback.name)) throw new Error('career timeline: fallback identity mismatch');
        p = admit(Object.assign({},m.fallback,{club:dest}));
        if (p) active.push(p);
      } else {
        p = modelPlayer({id:m.id || 'fixed27-' + (i+1),name:nameOf(m.name),club:dest,position:m.position,age:m.age,source:'scenarioAddition'},2027,rng(stream+'|fixed|'+i));
        if (!p.name || knownIds.has(p.id) || people.has(p.personId)) throw new Error('career timeline: duplicate fixed addition');
        knownIds.add(p.id); people.add(p.personId); knownNames.add(p.name); active.push(p);
      }
      if (!p) throw new Error('career timeline: missing fixed addition ' + m.name);
      openingProtected.add(p.id); moves.push({id:p.id,name:p.name,from:from,to:dest,year:2027,fixed:true,route:'fixed'});
    });

    var picks = new Set();
    (rookieData || []).slice().sort(function(a,b){return a.pick-b.pick;}).forEach(function(row){
      var club=teamFor(row.team,clubs), n=nameOf(row.name);
      if (!n || !Number.isInteger(row.pick) || row.pick < 1 || row.pick > 200 || picks.has(row.pick) || !Number.isInteger(row.round) || row.round < 1 || row.round > 20) {
        throw new TypeError('career timeline: invalid official draft row');
      }
      var id='draft27-'+row.pick;
      if (knownIds.has(id) || people.has(id)) throw new TypeError('career timeline: duplicate official draft id');
      var isVet=row.returningPro===true, age=Number.isInteger(row.age)?clamp(row.age,18,45):null;
      var p=modelPlayer({id:id,name:n,club:club,position:row.position,round:row.round,pick:row.pick,school:row.school,age:age,source:'draft2027'},2027,rng(stream+'|official-draft|'+row.pick));
      picks.add(row.pick); knownNames.add(n); knownIds.add(id); people.add(id);
      var star=!isVet&&row.star&&typeof row.star==='object'?row.star:null;
      if(star) {
        // 특급 신인: 첫해부터 1군에서 뛰고 25세까지 해마다 꾸준히 오른다(사용자 요청 2026-12-23). 능력치는 추정값.
        p=modelPlayer({id:id,name:n,club:club,position:star.position||row.position,round:row.round,pick:row.pick,school:row.school,age:19,source:'draft2027'},2027,rng(stream+'|official-draft|'+row.pick));
        p.star=true;p.onFarm=false;p.firstTeamYear=2027;p.potential=clamp(star.potential||90,60,97);
        if(star.hand==='L'||star.hand==='R')p.hand=star.hand;
        var old=p.velo;
        (p.isP?['control','stuff','stamina','velo']:['contact','power','speed']).forEach(function(k){
          var v=(star.ratings||{})[k];if(Number.isFinite(v))p[k]=clamp(Math.round(v),20,k==='velo'?160:95);
        });
        if(p.isP)p.arsenal.forEach(function(a){a.v+=p.velo-old;});
        active.push(p);openingProtected.add(id);
      } else if(isVet) {
        p.returningPro=true; p.onFarm=false; p.firstTeamYear=2027;
        // A former professional enters as an experienced player, not a youth prospect.
        if(p.isP) {p.control=Math.max(62,p.control+12);p.stuff=Math.max(62,p.stuff+12);}
        else {p.contact=Math.max(63,p.contact+12);p.power=Math.max(67,p.power+15);}
        if (row.ratings && typeof row.ratings==='object') {
          (p.isP?['control','stuff','stamina']:['contact','power','speed']).forEach(function(k){
            if(Number.isFinite(row.ratings[k]))p[k]=clamp(Math.round(row.ratings[k]),20,99);
          });
        }
        active.push(p);openingProtected.add(id);
      } else farm.push(p);
      drafted.push({id:id,team:club,name:n,round:row.round,pick:row.pick,returningPro:isVet});
    });

    function generated(y,c,j,p,r,source) {
      var id=(source === 'replacement' ? 'depth-' : 'gen-')+y+'-'+c+'-'+j;
      var row=modelPlayer({id:id,name:distinctName(r,knownNames),club:c,position:p,round:source==='replacement'?null:j+1,source:source},y,r);
      if (knownIds.has(id) || people.has(id)) throw new Error('career timeline: duplicate generated id');
      knownIds.add(id); people.add(id);
      return row;
    }
    function generateForeign(club,y,seq,category,isP,r) {
      var id='foreign-'+y+'-'+club+'-'+category+'-'+seq, info=foreignName(category,r,knownNames);
      var pos=isP?(category==='ordinary'||r.next()<.42?'SP':'RP'):['1B','LF','RF','CF','DH','3B','2B','SS'][r.int(0,7)];
      var p=modelPlayer({id:id,name:info.name,club:club,position:pos,source:'foreignSigning',age:r.int(24,33)},y,r);
      var q=category==='ordinary'?r.int(67,85):r.int(56,76);
      if(category==='ordinary'&&r.next()<.10)q=r.int(86,94);
      if(p.isP){
        p.control=clamp(q+r.int(-6,5),45,96);p.stuff=clamp(q+r.int(-4,8),45,97);
        p.velo=category==='ordinary'?r.int(145,157):r.int(139,152);
        p.stamina=p.role==='SP'?r.int(75,92):r.int(45,65);
        p.arsenal=modelArsenal(p);p.pitchRepertoire=p.arsenal;
      }else{
        p.contact=clamp(q+r.int(-7,5),45,96);p.power=clamp(q+r.int(-2,10),45,98);
      }
      p.potential=Math.max(p.potential,clamp(q+r.int(3,11),55,96));p.onFarm=false;
      p.foreignCategory=category;p.foreignStatus='active';p.foreignStartYear=y;
      p.fullName=info.fullName;p.foreignNation=info.nation;p.firstTeamYear=y;
      if(category==='asia'){p.priorAsianLeague=info.nation==='JP'?'일본 리그':info.nation==='TW'?'대만 리그':'호주 리그';p.foreignEligibility='simulated-asia';}
      if(knownIds.has(id)||people.has(id))throw new Error('career timeline: duplicate foreign player');
      knownIds.add(id);people.add(id);
      return p;
    }
    function foreignMarket(y) {
      if(!config.foreignQuota)return;
      // A separate stream avoids coupling foreign-player choices to the main
      // in-season match RNG. The same save seed and year always yield this market.
      var r=rng(stream+'|kbo-foreign-market|'+y), market=[], previous=new Map();
      clubs.forEach(function(c){previous.set(c.id,active.filter(function(p){return p.club===c.id&&ordinary(p);}));});
      active=active.filter(function(p){
        if(!foreign(p))return true;
        var years=Math.max(1,y-p.foreignStartYear), q=quality(p);
        // Most stints last 1–3 seasons; unusually strong players occasionally
        // stick around longer. Avoid treating a foreign-player release as a
        // domestic retirement or storing the released player in the farm pool.
        var hazard=years===1?.32:years===2?.50:years===3?.78:years===4?.88:1;
        if(years<5)hazard=clamp(hazard+(q<66?.12:q>=83?-.12:0),.10,.98);
        if(r.next()>=hazard)return true;
        market.push({p:p,from:p.club});return false;
      });
      // Fail closed on historical source data that accidentally retained extra
      // ordinary/Asian cards: keep the strongest eligible mix, release the rest.
      clubs.forEach(function(c){
        var own=active.filter(function(p){return p.club===c.id&&foreign(p);});
        var sorted=own.slice().sort(function(a,b){return quality(b)-quality(a)||stableSort(a,b);});
        var kept=[], fp=0, fb=0, asia=0;
        sorted.forEach(function(p){
          if(p.foreignCategory==='asia'){
            if(asia<1){asia++;kept.push(p);}
          }else if(fp+fb<3&&(p.isP?fp<2:fb<2)){
            if(p.isP)fp++;else fb++;kept.push(p);
          }
        });
        own.filter(function(p){return !kept.includes(p);}).forEach(function(p){
          active.splice(active.indexOf(p),1);
          market.push({p:p,from:p.club,reason:'rosterRefresh'});
        });
      });
      // Fill vacancies by quota and P/H role. Some expiring veterans are signed
      // by another club with the required vacant slot; the rest leave the league.
      // Asia quota is not counted against ordinary pitcher/hitter role limits.
      clubs.forEach(function(c){
        var own=active.filter(function(p){return p.club===c.id&&foreign(p);});
        var seq=0, old=previous.get(c.id), oldPitch=old.filter(function(p){return p.isP;}).length;
        var ordinaryOwn=own.filter(ordinary), np=ordinaryOwn.filter(function(p){return p.isP;}).length, nb=ordinaryOwn.length-np;
        var wantedPitch=np===2?2:nb===2?1:(oldPitch===1||oldPitch===2)?oldPitch:(r.next()<.8?2:1);
        // A switch of ordinary lineup construction is plausible when at least
        // two slots open and no retained role contradicts the new plan.
        if(np+nb<=1&&r.next()<.18)wantedPitch=3-wantedPitch;
        function fill(category,isP) {
          var candidates=market.filter(function(m){
            return m.from!==c.id&&m.reason!=='rosterRefresh'&&m.p.foreignCategory===category&&m.p.isP===isP&&quality(m.p)>=64&&laterAge(m.p,y)<39;
          }).sort(function(a,b){return quality(b.p)-quality(a.p)||stableSort(a.p,b.p);});
          if(candidates.length&&r.next()<.23){
            var m=candidates[r.int(0,Math.min(candidates.length-1,2))], p=m.p;
            market.splice(market.indexOf(m),1);p.club=c.id;p.foreignStartYear=y;p.foreignStatus='active';p.firstTeamYear=y;delete p.foreignContract;
            active.push(p);own.push(p);
            moves.push({id:p.id,name:p.name,from:m.from,to:c.id,year:y,fixed:false,foreign:true});
            foreignTransactions.push({id:p.id,name:p.name,category:category,year:y,kind:'transferred',from:m.from,to:c.id,reason:'contractExpired'});
          }else{
            var p=generateForeign(c.id,y,++seq,category,isP,r);
            active.push(p);own.push(p);
            foreignTransactions.push({id:p.id,name:p.name,category:category,year:y,kind:'signed',from:null,to:c.id,reason:'vacancy'});
          }
        }
        while(np<wantedPitch){fill('ordinary',true);np++;}
        while(nb<3-wantedPitch){fill('ordinary',false);nb++;}
        if(!own.some(function(p){return p.foreignCategory==='asia';}))fill('asia',r.next()<.85);
        // Simulated annual offers, fixed at the 2026 rule amounts. All option/fee
        // components are included in total; budgets are separate from domestic salary.
        // Same-club renewal is the only contract that receives a tenure increment.
        var ordinaryCap=KBO_2026.ordinaryTeamCap+own.filter(ordinary).reduce(function(n,p){return n+Math.max(0,y-p.foreignStartYear)*KBO_2026.renewalCapIncrease;},0);
        var spent=0, normal=own.filter(ordinary);
        normal.sort(function(a,b){return quality(b)-quality(a)||stableSort(a,b);});
        normal.concat(own.filter(function(p){return !ordinary(p);})).forEach(function(p,i){
          var renewal=Math.max(0,y-p.foreignStartYear), asia=!ordinary(p), prev=p.foreignContract&&p.foreignContract.totalUSD;
          var max=asia?(renewal?Math.min(KBO_2026.asiaNewMax+renewal*KBO_2026.renewalCapIncrease,(prev||KBO_2026.asiaNewMax+(renewal-1)*100000)+100000):KBO_2026.asiaNewMax):
            renewal?Math.max(0,ordinaryCap-spent-(normal.length-i-1)*320000):KBO_2026.ordinaryNewMax;
          if(!asia)max=Math.min(max,ordinaryCap-spent-(normal.length-i-1)*320000);
          var target=asia?Math.round((100000+(quality(p)-50)*3500+renewal*65000)/10000)*10000:
            Math.round((350000+(quality(p)-60)*18000+renewal*170000)/10000)*10000;
          var total=clamp(target,asia?80000:320000,max), bonus=Math.round(total*.12/1000)*1000, option=Math.round(total*.16/1000)*1000;
          p.foreignContract={year:y,renewalYears:renewal,salaryUSD:total-bonus-option,signingBonusUSD:bonus,optionUSD:option,transferFeeUSD:0,totalUSD:total,expected:true};
          if(!asia)spent+=total;
          foreignContracts.push(Object.assign({id:p.id,name:p.name,fullName:p.fullName||p.name,club:c.id,category:p.foreignCategory,teamCapUSD:asia?KBO_2026.asiaNewMax+renewal*100000:ordinaryCap},p.foreignContract));
        });
      });
      market.forEach(function(m){
        foreignTransactions.push({id:m.p.id,name:m.p.name,category:m.p.foreignCategory,year:y,kind:'released',from:m.from,to:null,reason:m.reason||'contractExpired'});
      });
    }
    function retireChance(p,y) {
      var a=laterAge(p,y);
      if (a<27) return 0;
      if (a>43) return 1;
      if (a>=40) return .48;
      if (a>=37) return .24;
      if (a>=34) return .1;
      return quality(p)<43 ? .06 : .01;
    }
    function train(p,y,r) {
      var a=laterAge(p,y), current=quality(p);
      var limit=p.potential || 84;
      var d=p.star&&a<=25 ? (current<limit?r.int(2,5):0) : a<=25 && current<limit ? r.int(0,p.onFarm?6:4) : a>=34 ? -r.int(0,a>=39?5:3) : r.int(-1,2);
      var keys=p.isP ? ['control','stuff'] : ['contact','power','speed'];
      keys.forEach(function(k) {
        if (typeof p[k]==='number') p[k]=clamp(p[k]+d-(k==='speed'&&a>=31?1:0),20,99);
      });
      // Arm speed and endurance decline gradually with age, not by rewriting historical cards.
      if(p.isP&&Array.isArray(p.arsenal)&&p.arsenal.length){
        var pr=rng(stream+'|pitch-growth|'+p.id+'|'+y);
        if(a<29&&p.role==='SP'&&limit>=85&&p.arsenal.length<6&&pr.next()<.12){
          var extra=PITCH_POOL.filter(function(x){return !p.arsenal.some(function(q){return q.n===x[0];});});
          if(extra.length){var def=extra[pr.int(0,extra.length-1)];p.arsenal.push({n:def[0],v:p.velo+def[1],u:7,g:'C',source:'game-estimate'});normalizeArsenal(p.arsenal);}
        }
        if(d>0&&pr.next()<.15){var upgrade=p.arsenal[pr.int(0,p.arsenal.length-1)],g=gradeModel(p,upgrade.u);if('CBAS'.indexOf(g)>'CBAS'.indexOf(upgrade.g||'B'))upgrade.g=g;}
        p.pitchRepertoire=p.arsenal;
      }
      if(p.isP&&a>=34){
        var loss=Math.max(0,Math.round(-d*.4+(a>=39?.5:0)));
        if(typeof p.velo==='number')p.velo=clamp(p.velo-loss,110,170);
        if(typeof p.veloAvg==='number')p.veloAvg=clamp(p.veloAvg-loss,100,170);
        if(Array.isArray(p.arsenal))p.arsenal.forEach(function(q){if(typeof q.v==='number')q.v=clamp(q.v-loss,60,170);});
        if(typeof p.stamina==='number')p.stamina=clamp(p.stamina-Math.max(0,-d),10,100);
      }
    }
    function score(row,y,style,pools) {
      var age=laterAge(row,y), q=quality(row);
      var availability=(style==='youth' ? Math.max(0,28-age)*1.5 : 0) + (style==='winNow' && age>=25 && age<=33 ? 6 : 0);
      if (row.onFarm && pools) availability+=(pools[posOf(row)] || 0)===0?8:0;
      return q + availability;
    }
    function promote(p,y,list) {
      p.onFarm=false; p.firstTeamYear=p.firstTeamYear || y; list.push(p);
      promoted.push({id:p.id,team:p.club,year:y});
    }
    function rebalance(club,y,r) {
      var own=active.filter(function(p){return p.club===club;});
      // Meet defensive and pitching coverage independently of age, trades and cuts.
      var pool=farm.filter(function(p){return p.club===club && p.enteredYear<y;});
      if (y===2027) pool=[]; // official names begin in development, not as instant starters
      var style=styles[club], opening=y===2027;
      var want=Object.create(null);
      DEPTH.forEach(function(p){want[p]=p==='SP'?5:p==='RP'?7:p==='C'?2:1;});
      var promotedCount=0, replacementCount=0;
      function promoteBest(pos, force) {
        if (!force && promotedCount>=(style==='youth'?5:style==='winNow'?2:3)) return false;
        var picks=pool.filter(function(p){return p.onFarm && (!pos || posOf(p)===pos);}).sort(function(a,b){return score(b,y,style)-score(a,y,style)||stableSort(a,b);});
        if (!picks.length) return false;
        promote(picks[0],y,own); promotedCount++;return true;
      }
      function emergency(pos) {
        var p=generated(y,club,++replacementCount,pos,r,'replacement'); own.push(p);
      }
      DEPTH.forEach(function(p) {while(count(own,p)<want[p]) if(!promoteBest(p,true)) emergency(p);});
      while (bats(own)<15) {
        var pos=FIELD[r.int(0,FIELD.length-1)];
        if(!promoteBest(pos,true)) emergency(pos);
      }
      // From 2028, competitive prospects earn selective spots beyond filling holes.
      if (!opening) {
        pool.filter(function(p){return p.onFarm;}).sort(function(a,b){return score(b,y,style)-score(a,y,style)||stableSort(a,b);}).forEach(function(p){
          if (!p.onFarm || promotedCount>=(style==='youth'?5:style==='winNow'?2:3)) return;
          var age=laterAge(p,y), delay=y-p.enteredYear;
          var rivals=own.filter(function(q){return posOf(q)===posOf(p);}).sort(function(a,b){return score(a,y,style)-score(b,y,style)||stableSort(a,b);});
          var last=rivals[0], margin=style==='youth'?-3:style==='winNow'?5:1;
          if ((delay>=2 || quality(p)>=54 || age>=21) && (!last || score(p,y,style)>=score(last,y,style)+margin || (delay>=4&&age>=23&&quality(p)>=53))) {
            promote(p,y,own);promotedCount++;
          }
        });
      }
      function select(isP,limit) {
        var items=own.filter(function(p){return p.isP===isP;}).sort(function(a,b){return score(b,y,style)-score(a,y,style)||stableSort(a,b);});
        var held=items.filter(function(p){return (config.foreignQuota&&foreign(p))||(opening&&openingProtected.has(p.id));});
        if (!opening) {
          items.filter(function(p){return p.firstTeamYear===y||(p.secondDraft&&p.secondDraft.year===y);}).forEach(function(p){if(!held.includes(p))held.push(p);});
        }
        DEPTH.forEach(function(pos){
          if ((pos==='SP'||pos==='RP')!==isP) return;
          var need=want[pos]-count(held,pos);
          if (need>0) held.push.apply(held,items.filter(function(p){return posOf(p)===pos&&!held.includes(p);}).slice(0,need));
        });
        items.forEach(function(p){if(held.length<limit&&!held.includes(p))held.push(p);});
        items.forEach(function(p){
          if(held.includes(p))return;
          if(laterAge(p,y)<31){p.onFarm=true;farm.push(p);}
          else retired.push({id:p.id,year:y,reason:'released'});
        });
        return held;
      }
      return select(false,18).concat(select(true,15));
    }

    // 2027 is the explicitly supplied opening scenario, not a randomized
    // replay of historical transactions. Following years are fictional.
    function domesticMarket(y){
      if(y===2027)return;
      var r=rng(stream+'|domestic-market-v2|'+y), moved=new Set(), offered=new Set(), incoming=new Map(), outCount=new Map(), all=active.concat(farm).filter(function(p){return !foreign(p);});
      function eligible(p){return !foreign(p)&&!moved.has(p.id)&&!offered.has(p.id)&&(!p.enteredYear||p.enteredYear<y);}
      function rankOf(p){return quality(p)+Math.max(0,(+p.potential||quality(p))-quality(p))*.20+(p.onFarm?-3:0);}
      function rank(a,b){return rankOf(b)-rankOf(a)||stableSort(a,b);}
      function own(c){return all.filter(function(p){return p.club===c;});}
      function salaryProxy(p){return Math.max(3300,Math.round((3300+Math.pow(Math.max(0,quality(p)-45),2)*35)/100)*100);}
      function salaryRank(a,b){return salaryProxy(b)-salaryProxy(a)||stableSort(a,b);}
      function move(p,dest,route,meta){
        var from=p.club;if(from===dest||moved.has(p.id))throw new Error('career timeline: duplicate domestic move');
        p.club=dest;moved.add(p.id);
        var m=Object.assign({id:p.id,name:p.name,from:from,to:dest,year:y,fixed:false,route:route,simulated:true},meta||{});
        moves.push(m);domesticTransactions.push(m);return m;
      }
      function samePos(c,p){return own(c).filter(function(q){return posOf(q)===posOf(p)&&q.id!==p.id;}).sort(rank);}
      function rosterGap(c,p){
        var pos=posOf(p),need=pos==='SP'?4:pos==='RP'?6:pos==='C'?2:1;
        var q=samePos(c,p).filter(function(v){return !v.onFarm;});
        return q.length<need?25:quality(p)-quality(q[Math.min(need-1,q.length-1)]);
      }
      function holdList(c,n,except){
        return new Set(own(c).filter(function(p){return except.indexOf(p.id)<0&&eligible(p);}).sort(rank).slice(0,n).map(function(p){return p.id;}));
      }
      // 145-day registration is not directly available; active seasons and
      // historical card history are an explicitly labeled simulation proxy.
      // After the first modeled FA, at least four additional service years are needed.
      var faMoved=0,pool=active.filter(function(p){
        if(!eligible(p)||laterAge(p,y)<25)return false;
        var service=+p.serviceSeasons||0,min=/대학|대학교|college/i.test(p.school||'')?KBO_2026.collegeFaYears:KBO_2026.faYears;
        if(p.faLastService!==undefined)return service-p.faLastService>=KBO_2026.repeatFaYears;
        return service>=min&&((service-min+hash(p.id)%4)%4===0);
      }).sort(salaryRank);
      // Cap the modeled applicant group close to official recent annual market volume.
      pool=pool.filter(function(p){return r.next()<(p.faCount?0.52:0.62);}).slice(0,25);
      pool.forEach(function(p){offered.add(p.id);});
      var leagueSalary=all.filter(function(p){return !p.faCount&&!p.onFarm;}).sort(salaryRank);
      var preFaClubRanks=new Map(clubs.map(function(c){return [c.id,own(c.id).filter(function(p){return !p.onFarm&&!p.faCount;}).sort(salaryRank)];}));
      pool.forEach(function(p,seq){
        var from=p.club, age=laterAge(p,y),o=preFaClubRanks.get(from),inClub=o.findIndex(function(v){return v.id===p.id;})+1,overall=leagueSalary.findIndex(function(v){return v.id===p.id;})+1;
        var grade=p.faCount>=2||p.faLastGrade==='C'||(!p.faCount&&age>=35)?'C':p.faCount===1?'B':inClub>0&&inClub<=3&&overall>0&&overall<=30?'A':inClub>0&&inClub<=10&&overall>0&&overall<=60?'B':'C';
        p.faCount=(p.faCount||0)+1;p.faLastGrade=grade;p.faLastService=p.serviceSeasons;p.faLastYear=y;
        var dests=clubs.filter(function(c){return c.id!==from&&(incoming.get(c.id)||0)<3;}).map(function(c){return {id:c.id,gap:rosterGap(c.id,p)};}).filter(function(d){return d.gap>=-6;}).sort(function(a,b){return b.gap-a.gap||a.id.localeCompare(b.id);});
        var moveChance=grade==='A'?.09:grade==='B'?.12:.15;
        if(faMoved>=2||!dests.length||r.next()>=moveChance)return; // most FA re-sign
        faMoved++;
        var dest=dests[r.int(0,Math.min(2,dests.length-1))].id;
        incoming.set(dest,(incoming.get(dest)||0)+1);
        var oldPay=salaryProxy(p),protect=grade==='A'?20:grade==='B'?25:0,tx='fa-'+y+'-'+seq;
        var comp=null,protectedIds=protect?holdList(dest,protect,[p.id]):new Set();
        if(protect&&r.next()>.23){
          var candidates=own(dest).filter(function(v){return eligible(v)&&!protectedIds.has(v.id)&&v.enteredYear!==y&&laterAge(v,y)<=34;}).sort(function(a,b){return rosterGap(from,b)-rosterGap(from,a)||rank(a,b);});
          if(candidates.length)comp=candidates[0];
        }
        var pct=grade==='A'?(comp?200:300):grade==='B'?(comp?100:200):150;
        move(p,dest,'fa',{transactionId:tx,grade:grade,serviceSeasons:p.serviceSeasons,serviceSource:p.serviceSource,compensationPlayerId:comp?comp.id:null,protectedCount:protect,protectedPlayerIds:Array.from(protectedIds),compensationPct:pct,compensationWon10k:Math.round(oldPay*pct/100),salaryProxy:true});
        if(comp)move(comp,from,'faCompensation',{transactionId:tx,faPlayerId:p.id,grade:grade,protectedCount:protect});
      });
      // A rare mutually useful swap, never a random annual swap per club.
      if(r.next()<.24){
        var tradable=active.filter(function(p){return eligible(p)&&laterAge(p,y)>=23&&laterAge(p,y)<=35&&samePos(p.club,p).filter(function(q){return !q.onFarm;}).length>1;});
        for(var ii=0;ii<Math.min(40,tradable.length);ii++){
          var a=tradable[r.int(0,tradable.length-1)];
          if(!eligible(a))continue;
          var partners=tradable.filter(function(b){return eligible(b)&&b.club!==a.club&&posOf(a)!==posOf(b)&&Math.abs(quality(a)-quality(b))<=12&&rosterGap(b.club,a)>=0&&rosterGap(a.club,b)>=0;});
          if(!partners.length)continue;
          partners.sort(rank);var b=partners[r.int(0,Math.min(2,partners.length-1))],ca=a.club,cb=b.club,tid='trade-'+y;
          move(a,cb,'trade',{transactionId:tid,counterpartId:b.id});move(b,ca,'trade',{transactionId:tid,counterpartId:a.id});break;
        }
      }
      // 2025 winter draft affects 2026; future winter drafts occur in odd years,
      // so their new-squad effects first appear in 2028, 2030, etc.
      if(y%2!==0)return;
      // Game snapshots don't store full standings for all potential histories.
      // Use modeled squad strength only as an explicitly simulated order proxy.
      var order=clubs.slice().sort(function(a,b){return own(a.id).filter(function(p){return !p.onFarm;}).reduce(function(n,p){return n+quality(p);},0)-own(b.id).filter(function(p){return !p.onFarm;}).reduce(function(n,p){return n+quality(p);},0)||stableSort(a,b);});
      var excluded=new Set();
      clubs.forEach(function(c){
        var ids=own(c.id).filter(function(p){return eligible(p)&&p.enteredYear<=y-4;}).sort(rank).slice(0,KBO_2026.secondDraftProtect).map(function(p){return p.id;});
        ids.forEach(function(id){excluded.add(id);});
        secondDraftLists.push({year:y,club:c.id,protectedPlayerIds:ids});
      });
      var total=0;
      for(var round=1;round<=3;round++){
        order.forEach(function(c){
          // The game has a reduced annual roster, so calibrate to at most seven
          // selections league-wide, with a pass increasingly likely each round.
          if(total>=7||r.next()>(round===1?.45:round===2?.23:.12))return;
          var candidates=all.filter(function(p){return eligible(p)&&p.club!==c.id&&!excluded.has(p.id)&&p.enteredYear<=y-4&&laterAge(p,y)<=36&&(p.onFarm||samePos(p.club,p).some(function(q){return !q.onFarm&&quality(q)>quality(p)+3;}))&&(outCount.get(p.club)||0)<4;})
            .map(function(p){return {p:p,fit:rosterGap(c.id,p)};}).filter(function(x){return x.fit>=-10&&quality(x.p)>=46;}).sort(function(a,b){return b.fit-a.fit||rank(a.p,b.p);});
          if(!candidates.length)return;
          var p=candidates[r.int(0,Math.min(3,candidates.length-1))].p,from=p.club,wasFarm=!!p.onFarm,days=round===1?50:round===2?30:0;
          if(p.onFarm){p.onFarm=false;active.push(p);farm=farm.filter(function(q){return q.id!==p.id;});}
          p.firstTeamYear=p.firstTeamYear||y;p.secondDraft={year:y,round:round,requiredRegistrationDays:days,registrationModel:'opening-active-roster'};
          move(p,c.id,'secondDraft',{transactionId:'second-draft-'+y+'-'+c.id+'-'+round,round:round,protectedCount:KBO_2026.secondDraftProtect,requiredRegistrationDays:days,feeWon10k:round===1?40000:round===2?30000:20000,sourceWasFarm:wasFarm,entryYear:p.enteredYear});
          outCount.set(from,(outCount.get(from)||0)+1);total++;
        });
      }
    }

    for (var y = 2027; y <= year; y++) {
      var r=rng(stream+'|calendar-season|'+y), modes=['youth','winNow','balanced'];
      clubs.forEach(function(c,i){styles[c.id]=modes[(i+r.int(0,2)+(y-2027))%3];});
      foreignMarket(y);
      active=active.filter(function (p) {
        if (config.foreignQuota&&foreign(p)) return true;
        if (y===2027&&openingProtected.has(p.id)) return true;
        if (r.next()>=retireChance(p,y)) return true;
        retired.push({id:p.id,year:y,reason:'retired'});return false;
      });
      active.forEach(function(p){if(!(config.foreignQuota&&foreign(p)&&p.foreignStartYear===y))train(p,y,r);});
      farm=farm.filter(function(p){
        if(laterAge(p,y)<=27 || (p.firstTeamYear&&laterAge(p,y)<=30))return true;
        retired.push({id:p.id,year:y,reason:'developmentRelease'});return false;
      });
      farm.forEach(function(p){if(p.enteredYear<y)train(p,y,r);});
      if(y>=2028) clubs.forEach(function(c,i){
        var offset=(y-2028+i)%DEPTH.length;
        for(var j=0;j<7;j++) farm.push(generated(y,c.id,j,DEPTH[(offset+j)%DEPTH.length],r,'fictionalDraft'));
      });
      domesticMarket(y);
      // Keep the player pools stable while computing this year's club snapshots.
      var built=[];
      clubs.forEach(function(c){built.push.apply(built,rebalance(c.id,y,r));});
      active=built;
      active.forEach(function(p){if(!foreign(p)){p.serviceSeasons=(+p.serviceSeasons||0)+1;p.serviceSource=p.serviceSource||'simulated-active-seasons';}});
      active.forEach(function(p){if(!noted.has(p.id)){noted.add(p.id);people27.push(p);}});   // 은퇴 뒤에도 지난 시즌 이름을 찾게
      farm=Array.from(new Map(farm.filter(function(p){return p.onFarm;}).map(function(p){return [p.id,p];})).values());
    }
    function present(p, order, games) {
      return Object.assign(copy(p),{displayName:seasonName(p.name,year),age:laterAge(p,year),status:p.onFarm?'development':'active',order:order,games:games});
    }
    function displayClub(c) {
      var roster=active.filter(function(p){return p.club===c.id;});
      var compare=function(a,b){return quality(b)-quality(a)||stableSort(a,b);};
      var hitters=roster.filter(function(p){return !p.isP;}).sort(compare);
      var starters=roster.filter(function(p){return p.isP&&p.role==='SP';}).sort(compare);
      var relievers=roster.filter(function(p){return p.isP&&p.role!=='SP';}).sort(compare);
      var field=DEFENSIVE.map(function(pos){return hitters.find(function(p){return posOf(p)===pos;});}).filter(Boolean);
      var remaining=hitters.filter(function(p){return !field.includes(p);});
      var lineup=field.concat(remaining.slice(0,Math.max(0,9-field.length))).sort(compare);
      var reserve=hitters.filter(function(p){return !lineup.includes(p);});
      var gamesFor=function(p,i,kind) {
        var spread=hash(p.id+'|'+year)%9;
        if(kind==='regular')return clamp(140-i*2-spread,100,143);
        if(kind==='bench')return clamp(81-i*4-spread,12,85);
        if(kind==='starter')return clamp(30-i-spread%4,14,32);
        return clamp(63-i*3-spread,16,70);
      };
      var out=[];
      [[lineup,'regular'],[reserve,'bench'],[starters,'starter'],[relievers,'reliever']].forEach(function(pair){
        pair[0].forEach(function(p,i){out.push(present(p,out.length,gamesFor(p,i,pair[1])));});
      });
      return out;
    }
    return Object.assign(league,{players:clubs.flatMap(displayClub),prospects:farm.map(function(p,i){return present(p,i,0);}),
      timeline:{year:year,moves:moves,retirements:retired,promotions:promoted,officialDraft:drafted,clubStyles:styles,foreignTransactions:foreignTransactions,foreignContracts:foreignContracts,domesticTransactions:domesticTransactions,secondDraftLists:secondDraftLists,marketRules:'KBO-2026',foreignAnchorExcluded:foreignAnchorExcluded,
        people:people27.map(function(p){return {id:p.id,name:p.name,isP:p.isP,officialPlayerId:p.officialPlayerId,playerId:p.playerId};})}});
  }
  return {future:future,moveHomes:moveHomes,seasonName:seasonName,MAX_YEAR:LAST,KBO_2026:KBO_2026};
});

/* Career calendar: deterministic future league snapshots, independent of match RNG. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CareerCore = root.CareerCore || {}; root.CareerCore.timeline = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var BASE = 2026, LAST = 2051;
  var FIELD = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
  var DEFENSIVE = FIELD.slice(0, -1);
  var DEPTH = DEFENSIVE.concat(['SP', 'RP']);
  var NAMES = [
    ['김','이','박','최','정','강','윤','장','임','한','오','서','신','권','황','안','송','전','홍','류','고','문','양','손','배','유','백','남','심','노','하','곽','성','차','주','우','구','진','맹','편','목','표','라','여','석','길','설','변','명','함'],
    ['서','윤','준','재','현','성','우','도','한','지','유','민','찬','승','건','영','태','주','연','시','이','예','정','동','세','용','기','원','호','하','온','규','선','두','의','강','인','해','은','하','정','환','산','광','문','관','나','다','소','신'],
    ['호','윤','성','민','우','진','현','규','운','준','석','한','재','혁','영','빈','완','수','혁','훈','휘','찬','하','연','국','겸','영','경','찬','원','기','동','안','언','연','용','원','헌','범','일','명','섭','중','서','유','율','원','결','오','강']
  ];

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
  function normalizedPos(raw, r) {
    var p = String(raw || '').trim().toUpperCase();
    if (p === 'P' || p === '투수' || p === 'TW' || p === '투타') return r.next() < .45 ? 'SP' : 'RP';
    if (p === 'IF' || p === '내야수') return FIELD[r.int(1,4)];
    if (p === 'OF' || p === '외야수') return FIELD[r.int(5,7)];
    if (p === '포수') return 'C';
    if (DEPTH.includes(p) || p === 'DH') return p;
    throw new TypeError('career timeline: invalid rookie position ' + p);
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
      q.arsenal=[{n:'포심',v:q.velo,u:53},{n:'슬라이더',v:q.velo-11,u:27},{n:'체인지업',v:q.velo-13,u:20}];
    } else {
      q.pos=p; q.contact=clamp(base+r.int(-5,6),34,80); q.power=clamp(base+r.int(-8,9),31,82);
      q.speed=clamp(54 + (['SS','CF','2B'].includes(p) ? 9 : 0) + r.int(-12,15),32,90);
    }
    return q;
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
    function admit(input) {
      var p = copy(input);
      p.name = nameOf(p.name);
      if (!p.name || typeof p.id !== 'string' || !clubIds.has(p.club)) throw new TypeError('career timeline: player row');
      var person = p.personId || p.id;
      if (knownIds.has(p.id) || people.has(person)) return null;
      knownIds.add(p.id); people.add(person); knownNames.add(p.name);
      p.personId = person;
      var guessed = BASE - (22 + hash(String(person)) % 14);
      p.birthYear = Number.isInteger(p.birthYear) && p.birthYear <= BASE - 16 && p.birthYear >= BASE - 50 ? p.birthYear :
        (Number.isInteger(p.age) && p.age >= 16 && p.age <= 50 ? BASE - p.age : guessed);
      return p;
    }
    baseLeague.players.slice().sort(stableSort).forEach(function(p){var q=admit(p);if(q)active.push(q);});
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
      moves.push({id:p.id,from:from,to:dest,year:2027,fixed:true});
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
      openingProtected.add(p.id); moves.push({id:p.id,from:from,to:dest,year:2027,fixed:true});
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
      if(isVet) {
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
      var d=a<=25 && current<limit ? r.int(0,p.onFarm?6:4) : a>=34 ? -r.int(0,a>=39?5:3) : r.int(-1,2);
      var keys=p.isP ? ['control','stuff'] : ['contact','power','speed'];
      keys.forEach(function(k) {
        if (typeof p[k]==='number') p[k]=clamp(p[k]+d-(k==='speed'&&a>=31?1:0),20,99);
      });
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
        var held=items.filter(function(p){return opening&&openingProtected.has(p.id);});
        if (!opening) {
          items.filter(function(p){return p.firstTeamYear===y;}).forEach(function(p){if(!held.includes(p))held.push(p);});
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

    for (var y = 2027; y <= year; y++) {
      var r=rng(stream+'|calendar-season|'+y), modes=['youth','winNow','balanced'];
      clubs.forEach(function(c,i){styles[c.id]=modes[(i+r.int(0,2)+(y-2027))%3];});
      active=active.filter(function (p) {
        if (y===2027&&openingProtected.has(p.id)) return true;
        if (r.next()>=retireChance(p,y)) return true;
        retired.push({id:p.id,year:y,reason:'retired'});return false;
      });
      active.forEach(function(p){train(p,y,r);});
      farm=farm.filter(function(p){
        if(laterAge(p,y)<=27 || (p.firstTeamYear&&laterAge(p,y)<=30))return true;
        retired.push({id:p.id,year:y,reason:'developmentRelease'});return false;
      });
      farm.forEach(function(p){if(p.enteredYear<y)train(p,y,r);});
      if(y>=2028) clubs.forEach(function(c,i){
        var offset=(y-2028+i)%DEPTH.length;
        for(var j=0;j<7;j++) farm.push(generated(y,c.id,j,DEPTH[(offset+j)%DEPTH.length],r,'fictionalDraft'));
      });
      var moved=new Set();
      clubs.forEach(function(c){
        if(r.next()>(styles[c.id]==='winNow'?.55:.26))return;
        var from=active.filter(function(p){return p.club===c.id&&!moved.has(p.id)&&!(y===2027&&openingProtected.has(p.id))&&laterAge(p,y)>=23;});
        if(!from.length)return;
        var a=from[r.int(0,from.length-1)];
        var to=active.filter(function(p){return p.club!==c.id&&posOf(p)===posOf(a)&&!moved.has(p.id)&&!(y===2027&&openingProtected.has(p.id))&&Math.abs(quality(p)-quality(a))<=17;});
        if(!to.length)return;
        to.sort(function(p,q){return score(q,y,styles[c.id])-score(p,y,styles[c.id])||stableSort(p,q);});
        var b=to[r.int(0,Math.min(to.length-1,4))], old=b.club;
        b.club=a.club;a.club=old;moved.add(a.id);moved.add(b.id);
        moves.push({id:a.id,from:c.id,to:old,year:y,fixed:false},{id:b.id,from:old,to:c.id,year:y,fixed:false});
      });
      // Keep the player pools stable while computing this year's club snapshots.
      var built=[];
      clubs.forEach(function(c){built.push.apply(built,rebalance(c.id,y,r));});
      active=built; farm=Array.from(new Map(farm.filter(function(p){return p.onFarm;}).map(function(p){return [p.id,p];})).values());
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
      timeline:{year:year,moves:moves,retirements:retired,promotions:promoted,officialDraft:drafted,clubStyles:styles}});
  }
  return {future:future,seasonName:seasonName,MAX_YEAR:LAST};
});

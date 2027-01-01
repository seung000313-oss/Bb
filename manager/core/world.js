/* 감독모드 core — 리그 진행, 이적시장, 신인 지명, 구단 신뢰. 상태(w)는 JSON 그대로 저장한다. DOM·실명 참조 없음.
   난수는 동작마다 seed와 순번으로 새로 만든다. 저장 뒤 다시 열어 같은 동작을 하면 같은 결과가 나온다. */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports, C = node ? null : root.ManagerCore;
  const api = node ? factory(require('./players.js'), require('./squad.js'), require('./match.js')) : factory(C.players, C.squad, C.match);
  if (node) module.exports = api; else C.world = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (P, S, M) {
  'use strict';
  const { clamp, interp, ovr, value } = P;
  const DAY = 86400000, STAGE = { WC: '와일드카드', SPO: '준플레이오프', PO: '플레이오프', KS: '한국시리즈' };
  const GROUP = { P: null, C: 'C', '1B': 'IF', '2B': 'IF', '3B': 'IF', SS: 'IF', LF: 'OF', CF: 'OF', RF: 'OF', DH: 'OF' }, DEPTH = { C: 2, IF: 6, OF: 5, SP: 6, RP: 8 };
  const groupOf = (p) => (p.isP ? p.role : GROUP[p.pos] || 'IF');


  // 2027 KBO schedule structure (official notice 12278): opening 2, 43 three-game
  // series, one 4-game series after the six-day All-Star break, then 9 makeup
  // games. This is a generated fictional fixture list, not the published matchups.
  const SERIES_FORMAT = 1, JAMSIL = ['c01','c02'], HOME_2027 = ['c02','c06','c07','c08','c10'];
  function seriesOpenDay(y) {
    if(y===2027)return Date.UTC(y,2,20);
    const d=new Date(Date.UTC(y,2,28));while(d.getUTCDay()!==6)d.setUTCDate(d.getUTCDate()-1);return d.getTime();
  }
  function nextSeriesDay(t){return t+DAY*(new Date(t).getUTCDay()===1?1:0);}
  function seriesCalendar(y){
    const slots=[],dates=[],meta=[];let t=seriesOpenDay(y),breakIndex=-1;
    for(let s=0;s<45;s++){
      const d=new Date(t);let n=s===0?2:3;
      // The first Friday in the July 7-13 window naturally follows a Thursday.
      if(s&&breakIndex<0&&d.getUTCMonth()===6&&d.getUTCDate()>=7&&d.getUTCDate()<=13&&d.getUTCDay()===5){breakIndex=s;t+=6*DAY;n=4;}
      slots.push(n);
      for(let j=0;j<n;j++){dates.push(t+j*DAY);meta.push({length:n,game:j+1,makeup:false});}
      t=nextSeriesDay(t+n*DAY);
    }
    for(let j=0;j<9;j++){dates.push(t);meta.push({length:1,game:1,makeup:true});t=nextSeriesDay(t+DAY);}
    if(breakIndex<0||dates.length!==144)throw Error('invalid series calendar');
    return {slots,breakIndex,dates,meta,next:t};
  }
  // Exactly nine perfect matchings of the 45 distinct opponent pairs.
  function matchupRounds(rng,ids){
    const a=rng.shuffle(ids),rounds=[];
    for(let r=0;r<9;r++){rounds.push(Array.from({length:5},(_,i)=>[a[i],a[9-i]]));a.splice(1,0,a.pop());}
    return rounds;
  }
  // Each team holds the better home split (9-7) against 4 or 5 opponents.
  // One Jamsil host per slate; fix complementary LG/Doosan orientations first,
  // then match the remaining edges to exact per-team home-majority quotas.
  function majorityHomes(rng,ids,rounds,y){
    const high=new Set(HOME_2027.every(id=>ids.includes(id))?HOME_2027:ids.slice(0,5));
    const quota=new Map(ids.map(id=>[id,4+Number(high.has(id)===(y%2===1))]));
    const shares=JAMSIL.every(id=>ids.includes(id)),cross=shares?rounds.map((r,i)=>({i,a:r.findIndex(p=>p.includes(JAMSIL[0])),b:r.findIndex(p=>p.includes(JAMSIL[1]))})).filter(q=>q.a!==q.b):[];
    const patterns=shares?rng.shuffle(Array.from({length:1<<cross.length},(_,i)=>i).filter(n=>{let k=0;for(;n;n>>=1)k+=n&1;return k===4;})):[0];
    for(const mask of patterns){
      const left=new Map(quota),oriented=rounds.map(r=>r.map(()=>null)),edges=[];
      const set=(r,i,h)=>{oriented[r][i]=h;left.set(h,left.get(h)-1);};
      if(shares){
        rounds.forEach((r,i)=>{const j=r.findIndex(p=>p.includes(JAMSIL[0])&&p.includes(JAMSIL[1]));if(j>=0)set(i,j,quota.get(JAMSIL[0])===5?JAMSIL[0]:JAMSIL[1]);});
        cross.forEach((q,j)=>{const homeA=!!(mask&(1<<j)),a=rounds[q.i][q.a],b=rounds[q.i][q.b];set(q.i,q.a,homeA?JAMSIL[0]:a.find(x=>x!==JAMSIL[0]));set(q.i,q.b,homeA?b.find(x=>x!==JAMSIL[1]):JAMSIL[1]);});
      }
      if([...left.values()].some(n=>n<0))continue;
      rounds.forEach((r,ri)=>r.forEach((p,pi)=>{if(oriented[ri][pi]===null)edges.push({ri,pi,p});}));
      const slots=[];for(const [id,n] of left)for(let i=0;i<n;i++)slots.push(id);
      if(slots.length!==edges.length)continue;
      const used=slots.map(()=>-1);
      function assign(e,seen){
        for(let i=0;i<slots.length;i++){if(seen.has(i)||!edges[e].p.includes(slots[i]))continue;seen.add(i);
          if(used[i]<0||assign(used[i],seen)){used[i]=e;return true;}
        }return false;
      }
      if(edges.every((_,i)=>assign(i,new Set()))){used.forEach((e,i)=>{const x=edges[e];oriented[x.ri][x.pi]=slots[i];});return oriented;}
    }
    throw Error('unbalanced series home schedule');
  }
  function makeSeriesSchedule(rng,ids,y){
    if(ids.length!==10)throw RangeError('series schedule requires 10 clubs');
    const cal=seriesCalendar(y),rounds=matchupRounds(rng,ids),major=majorityHomes(rng,ids,rounds,y),breakCycle=Math.floor(cal.breakIndex/9),breakSlot=cal.breakIndex%9;
    const pairDay=(r,flip)=>rounds[r].map((p,i)=>{const home=flip?p.find(x=>x!==major[r][i]):major[r][i];return [home,p.find(x=>x!==home)];});
    function draw(){
      const sequence=[],fullCycles=Array.from({length:9},(_,r)=>{
        if(r===0)return new Set([0,breakCycle,rng.pick([1,2,3,4].filter(c=>c!==breakCycle))]);
        return new Set(rng.shuffle([0,1,2,3,4]).slice(0,3));
      });
      for(let c=0;c<5;c++){
        const pinned=c===0?0:c===breakCycle?breakSlot:-1,prev=sequence.at(-1)?.round;
        let list=rng.shuffle(Array.from({length:9},(_,i)=>i));if(pinned>=0){const p=list.indexOf(0);[list[p],list[pinned]]=[list[pinned],list[p]];}
        if(list[0]===prev){const p=list.findIndex((_,i)=>i>0&&i!==pinned);[list[0],list[p]]=[list[p],list[0]];}
        list.forEach(r=>sequence.push({round:r,flip:!fullCycles[r].has(c)}));
      }
      let remain=rng.shuffle(Array.from({length:9},(_,i)=>i));if(remain[0]===sequence.at(-1).round)[remain[0],remain[1]]=[remain[1],remain[0]];
      remain.forEach(r=>sequence.push({round:r,flip:true}));
      return sequence;
    }
    const pack=rounds.map((_,r)=>[pairDay(r,false),pairDay(r,true)]),teamIndex=new Map(ids.map((id,i)=>[id,i]));
    const numeric=pack.map(r=>r.map(d=>d.map(([h,a])=>[teamIndex.get(h),teamIndex.get(a)])));
    function cost(sequence){
      let total=0;const streak=new Int16Array(10);
      for(let i=0;i<sequence.length;i++){const s=sequence[i],n=cal.slots[i]||1;
        for(const [h,a] of numeric[s.round][Number(s.flip)]){
          let H=Math.max(0,streak[h]),A=Math.max(0,-streak[a]);
          for(let j=1;j<=n;j++){const x=H+j,z=A+j;total+=Math.max(0,x-6)**2+Math.max(0,z-6)**2+5*(Math.max(0,x-9)**3+Math.max(0,z-9)**3);}
          streak[h]=H+n;streak[a]=-(A+n);
        }
      }
      return total;
    }
    const dupAt=(q,i)=>i>0&&q[i-1].round===q[i].round||i+1<q.length&&q[i+1].round===q[i].round;
    let best=null,bestCost=Infinity,current=null,currentCost=Infinity;
    for(let n=0;n<12;n++){const q=draw(),c=cost(q);if(c<bestCost){best=q;bestCost=c;}if(c===0)break;}
    current=best.map(s=>({...s}));currentCost=bestCost;
    // Search only reversible fixture-order/venue changes, not gameplay. Each
    // move preserves an intact series, its matching, and season totals.
    for(let n=0;n<640&&bestCost>0;n++){
      let i,j,flipMove=rng.chance(.3);
      if(flipMove){
        i=rng.int(0,44);if(i===0||i===cal.breakIndex)continue;
        const options=current.map((s,k)=>k).filter(k=>k<45&&k!==0&&k!==cal.breakIndex&&current[k].round===current[i].round&&current[k].flip!==current[i].flip);
        if(!options.length)continue;j=rng.pick(options);
        current[i].flip=!current[i].flip;current[j].flip=!current[j].flip;
      }else{
        const x=rng.int(0,5),low=x*9;i=rng.int(low,low+8);j=rng.int(low,low+8);
        if(i===j||i===0||j===0||i===cal.breakIndex||j===cal.breakIndex)continue;
        [current[i],current[j]]=[current[j],current[i]];
        if(dupAt(current,i)||dupAt(current,j)){[current[i],current[j]]=[current[j],current[i]];continue;}
      }
      const c=cost(current),temp=60*(1-n/640)+.5;
      if(c<=currentCost||rng.chance(Math.exp((currentCost-c)/temp))){
        currentCost=c;if(c<bestCost){best=current.map(s=>({...s}));bestCost=c;}
      }else if(flipMove){current[i].flip=!current[i].flip;current[j].flip=!current[j].flip;}else [current[i],current[j]]=[current[j],current[i]];
    }
    const days=best.flatMap((s,i)=>Array.from({length:cal.slots[i]||1},()=>pack[s.round][Number(s.flip)].map(p=>p.slice())));
    return {days,dates:cal.dates,meta:cal.meta};
  }

  // o: { tuning, league(순위·일정·가을야구 규칙), rng(createRng), engine, park(clubId), data:{clubs,players}, pitches }
  function make(o) {
    const T = o.tuning, L = o.league, mk = o.rng, ids = o.data.clubs.map((c) => c.id);
    let W = null; const schedCache = {};
    const rngOf = (w, tag) => mk(w.seed + '|' + tag + '|' + (w.n = (w.n || 0) + 1));
    const get = (id) => W.players[id];
    const engine = { plateAppearance: o.engine.plateAppearance, advance: o.engine.advance, park: o.park || (() => {}) };
    const mx = M.make({ T, get, engine, rng: mk, pitches: o.pitches });
    const enriched = new WeakSet(), originals = new Map(o.data.players.map((p) => [p.id, p]));
    const use = (w) => {
      W = w;
      for (const p of Object.values(w.players)) {
        const d0 = originals.get(p.id);
        // Stable original manager ID + card identity. A trade changes club,
        // not its source. An old save without rankCardKey can be matched only
        // against the exact same ID/name/role, never a player-name lookup.
        const d = d0&&d0.name===p.name&&d0.isP===p.isP&&(!p.rankCardKey||p.rankCardKey===d0.rankCardKey)&&!p.foreignGenerated&&!p.generatedReserve?d0:null;
        if(d?.rankCardKey)p.rankCardKey=d.rankCardKey;
        if(p.isP){if(Array.isArray(d?.pitchOwnedTraits))p.pitchOwnedTraits=d.pitchOwnedTraits.slice();else delete p.pitchOwnedTraits;P.ensurePitch(p,d);}
        P.statProfile.ensure(p,d);
        if(d?.runningModel&&!p.isP)p.runningModel={...d.runningModel};
        else if(p.runningModel)delete p.runningModel;
        if(d && d.foreignCategory && !p.foreignCategory) { p.foreignCategory=d.foreignCategory;p.foreignStatus=d.foreignStatus;p.foreignStartYear=d.foreignStartYear;p.foreignYears=Math.max(1,w.year-d.foreignStartYear);p.foreignUSD=Math.round(clamp(ovr(T,p)*14000-300000,100000,d.foreignCategory==='asia'?200000:1500000)/10000)*10000;delete p.fa; }
        if(!p.foreignCategory&&!Number.isFinite(p.service))p.service=Math.max(0,p.age-21);
        if (!enriched.has(p) && !p.isP) {
          // 실측 출전 기록과 훈련으로 익힌 자리는 출처를 구분한다. 저장 후 다시 열어도 함께 유지한다.
          const trained = (p.trainedPositions || []).filter((x) => P.FIELD.includes(x) && x !== p.pos);
          p.positions = [...new Set([p.pos].concat(d && !d.isP && d.name === p.name ? d.positions || [] : [], trained))];
          if (d && !d.isP && d.name === p.name && d.fieldGames) p.fieldGames = JSON.parse(JSON.stringify(d.fieldGames));
          p.positionSources = Object.assign({}, d && !d.isP && d.name === p.name ? d.positionSources : {});
          trained.forEach((x) => { if (!p.positionSources[x]) p.positionSources[x] = '감독모드 포지션 훈련'; });
          enriched.add(p);
        }
      }
      if(!w.foreignRules&&w.phase==='market'&&Object.keys(w.clubs).length===ids.length){
        // Existing saves treated overseas cards as domestic FA. Remove only
        // those stale offers, preserving legitimate domestic negotiations.
        if(w.fa){for(const id of Object.keys(w.fa.mine||{}))if(isForeign(w.players[id]))delete w.fa.mine[id];for(const id of Object.keys(w.fa.bids||{}))if(isForeign(w.players[id]))delete w.fa.bids[id];}
        foreignMarketOpen(w);
      }
      if(w.phase==='market'&&w.fa)for(const p of Object.values(w.players))if(p.fa&&!p.club&&!isForeign(p)&&p.from){if(!['A','B','C'].includes(p.faGrade))p.faGrade=faGrade(w,p);if(!Number.isFinite(p.faOldSalary))p.faOldSalary=p.sal;}
      return w;
    };
    const list = (w, c) => Object.values(w.players).filter((p) => p.club === c);
    const isGone = (w, id) => !w.players[id];

    // ---- 돈 ----
    const cap = (y) => { const c = T.money.cap; let v = c[y]; if (v) return v; const last = Math.max(...Object.keys(c).map(Number)); v = c[last]; for (let i = last; i < y; i++) v *= T.money.capGrow; return Math.round(y < last ? c[Math.min(...Object.keys(c).map(Number))] : v); };
    // KBO competition-balance payroll: 40 highest domestic non-rookie salaries.
    // The game models annual salary only, not individual real bonuses/signing amounts.
    const rookieThisYear=(w,p)=>!p.returningPro&&(p.draftYear===w.year||new RegExp('^n'+w.year+'_').test(p.id||''));
    const capRows=(w,rows)=>rows.filter(p=>!isForeign(p)&&!rookieThisYear(w,p)).sort((a,b)=>b.sal-a.sal||String(a.id).localeCompare(String(b.id))).slice(0,40);
    const capSum=(w,rows)=>capRows(w,rows).reduce((n,p)=>n+p.sal,0);
    const payroll=(w,c)=>capSum(w,list(w,c));
    const limit=(w,c)=>Math.min(w.clubs[c].budget,cap(w.year));
    const reserved=(w)=>(w.fa?Object.values(w.fa.mine).reduce((s,b)=>s+b.s,0):0);
    const proposals=(w,c,except)=>c===w.me&&w.fa?Object.entries(w.fa.mine).filter(([id])=>id!==except).map(([id,b])=>({...w.players[id],sal:b.s})):[];
    const projected=(w,c,extra=[],removed=[],except=null,withBids=true)=>capSum(w,list(w,c).filter(p=>!removed.includes(p.id)).concat(extra,withBids?proposals(w,c,except):[]));
    const room=(w,c)=>limit(w,c)-projected(w,c);
    const fits=(w,c,p,s,withBids=false)=>projected(w,c,[{...p,sal:s}],[],p.id,withBids)<=limit(w,c);
    const bidDelta=(w,p,s)=>projected(w,w.me,[{...p,sal:s}],[],p.id,true)-projected(w,w.me,[],[],p.id,true);
    const bidFits=(w,p,s)=>fits(w,w.me,p,s,true);
    const capInfo=(w,c)=>({count:capRows(w,list(w,c)).length,players:capRows(w,list(w,c)).map(p=>p.id),total:payroll(w,c),domestic:list(w,c).filter(p=>!isForeign(p)).reduce((n,p)=>n+p.sal,0),dead:w.clubs[c].dead||0,budget:limit(w,c),leagueCap:cap(w.year),projected:projected(w,c),room:room(w,c)});

    const power = (w, c) => {
      const all = list(w, c).filter((p) => !p.inj || p.inj.d < 40), by = (f) => all.filter(f).map((p) => ovr(T, p)).sort((a, b) => b - a), avg = (a, n) => { const x = a.slice(0, n); return x.length ? x.reduce((s, v) => s + v, 0) / x.length : 30; };
      return avg(by((p) => !p.isP), 9) * 0.5 + avg(by((p) => p.isP && p.role === 'SP'), 5) * 0.32 + avg(by((p) => p.isP && p.role !== 'SP'), 6) * 0.18;
    };
    const powerRank = (w) => ids.slice().sort((a, b) => power(w, b) - power(w, a));

    // ---- 새 게임 ----
    function create(me, seed) {
      const w = { v: 1, seed: String(seed), n: 0, year: T.startYear, phase: 'market', day: 0, seriesSchedule: SERIES_FORMAT, me, clubs: {}, players: {}, mail: [], trust: T.board.start, hist: [], champs: [], nid: 1, offers: [], talks: {}, auto: { line: true, roster: true }, moves: [] };
      w.scoutLevel='full';w.foreignRefreshLimit=false;
      use(w); const rng = rngOf(w, 'new');
      o.data.players.forEach((d) => {
        if(d.scenarioOnly&&w.year<d.scenarioOnly)return;
        const p = JSON.parse(JSON.stringify(d)), h = P.hash(d.id + ':' + seed), cur = ovr(T, p);
        P.statProfile.ensure(p,d);
        if(p.isP)P.ensurePitch(p,d);
        p.pot = Math.round(clamp(cur + (p.age <= 28 ? Math.max(1, (29 - p.age) * (0.7 + h * 1.5)) : 0), cur, 95));
        p.lv = 1; p.fat = 0; p.yr = 1 + Math.floor(P.hash('yr' + d.id + seed) * 3.2);
        p.sal = P.round(T, P.yearly(T, p) * (0.8 + P.hash('sal' + d.id) * 0.35));
        if(p.openingClub&&w.year>=2027){p.club=p.openingClub;p.openingFixed=1;delete p.openingClub;}
        if(isForeign(p)){p.foreignUSD=Math.round(clamp(cur*14000-300000,100000,p.foreignCategory==='asia'?200000:1500000)/10000)*10000;p.foreignYears=Math.max(1,w.year-p.foreignStartYear);p.yr=0;p.sal=Math.round(p.foreignUSD*.14/100)*100;}
        else p.service=Math.max(0,p.age-21);
        delete p.scenarioOnly;w.players[p.id] = p;
      });
      ids.forEach((id) => { w.clubs[id] = { id, w: 0, l: 0, d: 0, rs: 0, ra: 0, ri: 0, rot: [], cl: null, su: [], line: [], form: [], dead: 0, budget: 0, bump: 1 }; });
      // The start screen is the 2027 offseason, so the completed real draft is already assigned.
      // Do not retroactively alter existing career saves; later drafts continue using generated players.
      if(w.year===2027)for(const row of (o.data.draft2027||[])){
        const p=P.officialRookie(T,mk(w.seed+'|official-draft-2027|'+row.pick),row);
        if(w.players[p.id]||!ids.includes(p.club))throw new Error('2027 draft identity');
        w.players[p.id]=p;
      }
      // The source DB contains major-league cards only. In the fictional
      // 2027+ career add a modest farm/reserve group, never label them real
      // 2026 registrations. This gives the actual 35-man protection rule a
      // viable pool, instead of lowering the legal protection count.
      if(w.year>=2027)seedReserves(w,rng,true);
      ids.forEach((id) => { const k = cap(w.year) * T.money.startMax / payroll(w, id); if (k < 1) list(w, id).filter(p=>!isForeign(p)).forEach((p) => { p.sal = P.round(T, p.sal * k); }); });   // 상한에 걸린 구단도 첫 해에 움직일 돈이 있게 한다
      ids.forEach((id) => { const s = payroll(w, id); w.clubs[id].budget = Math.min(cap(w.year),Math.round(clamp(s * T.money.budgetOver, T.money.budgetMin, cap(w.year)) / 1000) * 1000); });
      const openingGrades=faGrades(w,false);
      ids.forEach((id) => list(w, id).filter((p) => P.freeAgent(T, p) && !p.openingFixed && p.yr === 1 && ovr(T, p) >= T.fa.marketMin && P.hash('fa' + p.id + seed) < 0.32).slice(0, 2).forEach((p) => leave(w, p,openingGrades.get(p.id))));
      openMarket(w, rng);
      ids.forEach((id) => { arrange(w, id); staff(w, id); w.clubs[id].line = autoLine(w, id); });
      if(w.year===2027&&(o.data.draft2027||[]).length){const signed=list(w,w.me).filter(p=>p.draftYear===2027);note(w,'rookie','2027 신인 지명 명단',signed.map(p=>p.name+'('+p.draftRound+'R)').join(', '));}
      note(w, 'goal', '감독 취임', '스토브리그 5일 동안 FA, 외국인 계약, 트레이드로 전력을 보강하세요. 협상이 끝나면 시즌이 열려요.');
      return w;
    }
    function note(w, k, t, b, x) { w.mail.unshift(Object.assign({ id: w.nid++, y: w.year, d: dateText(w), k, t, b }, x || {})); if (w.mail.length > 40) w.mail.length = 40; }
    const push = (w, text) => { w.moves.unshift({ y: w.year, d: dateText(w), t: text }); if (w.moves.length > 60) w.moves.length = 60; };

    // ---- 달력 ----
    // A missing format marker is deliberately legacy: even a day-0 live match
    // may already have been saved against the old deterministic schedule.
    function fixture(w) {
      const oldKey=w.seed+':'+w.year,series=w.seriesSchedule===SERIES_FORMAT&&ids.length===10&&T.season.games===144,key=oldKey+(series?':series1':':legacy');
      if(!schedCache[key])schedCache[key]=series?makeSeriesSchedule(mk('sched'+oldKey+':series1'),ids,w.year):{days:L.makeSchedule(mk('sched'+oldKey),ids,T.season.games).map(d=>d.map(g=>[g.home,g.away]))};
      return schedCache[key];
    }
    function sched(w){return fixture(w).days;}
    function seasonDateAt(w,i){const f=fixture(w);return f.dates?f.dates[i]??dateAt(w.year,i,SERIES_FORMAT):dateAt(w.year,i);}
    function seriesInfo(w,i=w.day){const m=fixture(w).meta?.[i];return m?{seriesLength:m.length,seriesGame:m.game,seriesMakeup:m.makeup}:{};}
    function openDay(y) { const d = new Date(Date.UTC(y, 2, 28)); while (d.getUTCDay() !== 6) d.setUTCDate(d.getUTCDate() - 1); return d.getTime(); }
    // 경기일 i의 날짜: 화~일 6연전, 월요일 휴식, 7월 중순 올스타 휴식기 5일
    function dateAt(y, i, format) { if(format===SERIES_FORMAT){const c=seriesCalendar(y);if(i<c.dates.length)return c.dates[i];let t=c.next;for(let j=c.dates.length;j<i;j++)t=nextSeriesDay(t+DAY);return t;} let t = openDay(y), k = 0; for (; k < i; k++) { t += DAY; if (new Date(t).getUTCDay() === 1) t += DAY; const d = new Date(t); if (d.getUTCMonth() === 6 && d.getUTCDate() >= 10 && d.getUTCDate() <= 14) t += DAY * (15 - d.getUTCDate()); if (new Date(t).getUTCDay() === 1) t += DAY; } return t; }
    function dateText(w) { if (w.phase === 'market') return '스토브리그'; if (w.phase === 'draft') return '신인 지명'; if (w.phase === 'post') return '가을야구'; if (w.phase !== 'season') return '시즌 종료'; const d = new Date(seasonDateAt(w, Math.min(w.day, sched(w).length - 1))); return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일'; }
    const mmdd = (t) => { const d = new Date(t); return String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };
    const canTrade = (w) => w.phase === 'market' || w.phase === 'season' && mmdd(seasonDateAt(w, w.day)) <= T.season.deadline;
    const games = (w) => (w.phase === 'season' ? sched(w)[w.day] || [] : []);
    function mine(w) {
      if (w.phase === 'season') { const g = games(w).find((x) => x.includes(w.me)); return g ? { h: g[0], a: g[1], opp: g[0] === w.me ? g[1] : g[0], home: g[0] === w.me, ...seriesInfo(w) } : null; }
      if (w.phase === 'post') { const g = L.postseasonNext(w.post); return g && (g.home === w.me || g.away === w.me) ? { h: g.home, a: g.away, opp: g.home === w.me ? g.away : g.home, home: g.home === w.me, k: g.k, n: g.n } : null; }
      return null;
    }

    // ---- 편성 ----
    const bats = (w, c) => list(w, c).filter((p) => !p.isP && S.ready(p)), arms = (w, c) => list(w, c).filter((p) => p.isP && S.ready(p));
    const autoLine = (w, c) => S.autoLine(T, bats(w, c), true);
    function arrange(w, c) { const on = S.pickActive(T, list(w, c)); list(w, c).forEach((p) => { p.lv = on.has(p) ? 1 : 2; }); }
    function staff(w, c) { Object.assign(w.clubs[c], S.autoStaff(T, arms(w, c))); }
    function fill(w, c) {   // 1군에 빠진 자리가 있으면 2군에서 채운다. 올린 선수를 돌려준다.
      const up = [], R = T.roster, all = list(w, c), on = () => all.filter(S.ready), need = () => { const a = on(); return a.filter((p) => p.isP).length < R.arms - 1 ? (p) => p.isP : !a.some((p) => P.familiar(p, 'C')) ? (p) => P.familiar(p, 'C') : a.filter((p) => !p.isP).length < 14 ? (p) => !p.isP : null; };
      for (let i = 0; i < 12; i++) { const f = need(); if (!f || all.filter((p) => p.lv === 1).length >= R.active) break; const pool = all.filter((p) => p.lv === 2 && !p.inj && !p.foreignReturnDay && f(p)).sort((a, b) => (a.lock > 0) - (b.lock > 0) || ovr(T, b) - ovr(T, a)); if (!pool.length) break; pool[0].lv = 1; pool[0].lock = 0; up.push(pool[0]); }
      const a = on();   // 등록 인원이 꽉 차 필요한 자리를 못 올리는 경우: 남는 쪽을 내린다
      if (!a.some((p) => P.familiar(p, 'C')) || a.filter((p) => p.isP).length < R.minArms || a.filter((p) => !p.isP).length < R.minBats) { arrange(w, c); }
      return up;
    }
    function fixStaff(w, c) {
      const k = w.clubs[c], A = arms(w, c), ok = new Set(A.map((p) => p.id)), au = S.autoStaff(T, A), rot = k.rot.filter((id, i, a) => ok.has(id) && a.indexOf(id) === i);
      A.filter((p) => p.role === 'SP').concat(A.filter((p) => p.role !== 'SP').sort((a, b) => b.stamina - a.stamina)).sort((a, b) => (b.role === 'SP') - (a.role === 'SP') || (b.role === 'SP' ? ovr(T, b) - ovr(T, a) : 0)).forEach((p) => { if (rot.length < 5 && !rot.includes(p.id) && p.id !== k.cl && !k.su.includes(p.id)) rot.push(p.id); });
      k.rot = rot; if (!ok.has(k.cl) || rot.includes(k.cl)) k.cl = [au.cl, ...au.su].find((id) => id && !rot.includes(id)) || null;
      k.su = k.su.filter((id) => ok.has(id) && id !== k.cl && !rot.includes(id)); A.filter((p) => !rot.includes(p.id) && p.id !== k.cl).sort((a, b) => ovr(T, b) - ovr(T, a)).forEach((p) => { if (k.su.length < 2 && !k.su.includes(p.id)) k.su.push(p.id); });
    }
    function starter(w, c) {
      const k = w.clubs[c], rot = k.rot.map((id) => w.players[id]).filter((p) => p && S.ready(p)), F = T.fatigue.pit;
      const pick = k.next && w.players[k.next]; if (pick && pick.club === c && pick.isP && S.ready(pick)) return pick.id;
      if (w.phase === 'post') { const r = rot.filter((p) => p.fat < F.ready && !p.pain).sort((a, b) => ovr(T, b) - ovr(T, a)); if (r.length) return r[0].id; }
      for (let i = 0; i < rot.length; i++) { const p = rot[(k.ri + i) % rot.length]; if (p.fat < F.ready && !p.pain) return p.id; }
      const spare = arms(w, c).filter((p) => p.fat < F.ready && !p.pain && p.id !== k.cl && !k.su.includes(p.id)).sort((a, b) => b.stamina - a.stamina || ovr(T, b) - ovr(T, a))[0];
      return (spare || rot.slice().sort((a, b) => a.fat - b.fat)[0] || arms(w, c).sort((a, b) => a.fat - b.fat)[0]).id;
    }
    function lineFor(w, c) { return c !== w.me || w.auto.line ? autoLine(w, c) : S.patchLine(T, w.clubs[c].line, bats(w, c), false); }
    function team(w, c) {
      const up = fill(w, c); if (c === w.me && up.length && w.phase !== 'market') note(w, 'up', '코치가 1군을 채웠어요', up.map((p) => p.name).join(', ') + ' 콜업');
      fixStaff(w, c); const k = w.clubs[c], sp = starter(w, c), line = lineFor(w, c); if (c === w.me) k.line = line.map((x) => ({ id: x.id, pos: x.pos })); else k.line = line;
      const inLine = new Set(line.map((x) => x.id)), pen = arms(w, c).filter((p) => p.id !== sp && !k.rot.includes(p.id)).map((p) => p.id);
      return { club: c, line, sp, cl: k.cl, su: k.su, bench: bats(w, c).filter((p) => !inLine.has(p.id)).map((p) => p.id), pen };
    }
    const matchSeed = (w, h, post) => w.seed + ':g' + w.year + ':' + w.phase + ':' + w.day + ':' + h + (post ? ':' + w.pn : '');
    function startMatch(w, h, a, post) { use(w); return M.create({ seed: matchSeed(w, h, post), post, teams: [team(w, a), team(w, h)] }); }
    function openMatch(w) { const g = mine(w); return g ? startMatch(w, g.h, g.a, w.phase === 'post') : null; }

    // ---- 시즌 중 개별 훈련 ----
    const TRAIN_STATS = { contact: ['컨택', 99, 1], power: ['파워', 99, 1], speed: ['주력', 99, 1], control: ['제구', 99, 1], stuff: ['구위', 99, 1], velo: ['구속', 163, 0.5], stamina: ['체력', 100, 1], acceleration:['순발력',99,1], fieldReaction:['수비 반응',99,1], catching:['포구력',99,1], throwPower:['송구력',99,1], fieldRange:['수비 범위',99,1], tempo:['완급조절',99,1],pickoff:['견제',99,1],mental:['멘탈',99,1] };
    const TRAIN_POS = { C: '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수', SS: '유격수', LF: '좌익수', CF: '중견수', RF: '우익수' };
    const statKeys = (p) => (p.isP ? ['control', 'stuff', 'velo', 'stamina'] : ['contact', 'power', 'speed']).concat(P.statProfile.keys(p));
    const statValue=(p,k)=>P.statProfile.legal(p,k)?P.statProfile.value(p,k):p[k];
    const devNow = (w,p) => p.dev && p.dev.y === w.year ? p.dev : { y: w.year, gain: 0, passive: 0, xp: 0, last: '' };
    const devFor = (w,p) => p.dev = devNow(w,p);
    const currentPlans = (w,p) => p && p.club===w.me ? [p.train,p.positionTrain,p.pitchTrain].filter((t)=> t && t.club===w.me) : [];
    const currentPlan = (w,p,kind) => currentPlans(w,p).find(t=>!kind||t.kind===kind)||null;
    const paused = (p) => !!(p.inj || p.pain || p.soft || p.fat >= (p.isP ? T.training.fat.pit : T.training.fat.bat));
    function targetValue(p, key) { // 단일 능력치 증가도 현재 잠재력을 뚫지 못한다.
      if (!statKeys(p).includes(key)) return null;
      const spec = TRAIN_STATS[key], v=statValue(p,key), n = Math.round(Math.min(spec[1], v + spec[2]) * 10) / 10;
      if (n <= v) return null;
      if (P.statProfile.legal(p,key)) return n;
      const cur = ovr(T, p), next = ovr(T, Object.assign({}, p, { [key]: n }));
      if (key !== 'stamina' && (cur + 1e-6 >= p.pot || next > p.pot + 1e-6)) return null;
      return n;
    }
    function positionDays(p,target) {
      const D = T.training.position;
      return Math.min(65, Math.ceil(D.base + D.perPenalty * P.misfit(T,p,target) + (target === 'C' ? D.catcher : 0) + Math.max(0,p.age - D.oldAge) * D.oldPerYear));
    }
    function trainingOptions(w,id) {
      use(w); const p = w.players[id], owned = p && p.club === w.me, allowed = !!owned && w.phase === 'season';
      const reason = !owned ? '우리 팀 선수만 훈련시킬 수 있어요' : w.phase !== 'season' ? '정규시즌에 개별 훈련을 진행할 수 있어요' : '';
      if (!owned) return { stats: [], positions: [], pitchAdd:[], pitchUpgrade:[], allowed, reason };
      const d = devNow(w,p);
      const G=P.pitchGrade(), pitchAdd=p.isP?P.pitchCandidates(T,p).map(id=>({id,label:G.label(id),days:T.pitchDevelopment.addDays})):[],pitchUpgrade=p.isP?P.pitchRows(p).map(x=>({id:G.id(x.n),label:x.n+' '+x.g+' → '+G.up(x.g),days:T.pitchDevelopment.upgradeDays[x.g],available:P.pitchCanUpgrade(T,p,G.id(x.n))})).filter(x=>x.available):[];
      return { allowed, reason, stats: statKeys(p).map((k) => ({ id: k, label: TRAIN_STATS[k][0], available: d.gain < T.training.maxGain && targetValue(p,k) !== null })), positions: p.isP ? [] : P.FIELD.filter((k) => !P.familiar(p,k)).map((k) => ({ id: k, label: TRAIN_POS[k], days: positionDays(p,k) })),pitchAdd,pitchUpgrade,capacity:p.isP?P.pitchCapacity(T,p):0 };
    }
    const pitchPlan=t=>t&&['pitch-add','pitch-up'].includes(t.kind);
    function trainingComplete(p,t,d){
      if(t.done)return true;
      if(t.kind==='position')return P.familiar(p,t.target);
      if(t.kind==='pitch-add')return P.pitchRows(p).some(x=>P.pitchGrade().id(x.n)===t.target);
      if(t.kind==='pitch-up')return P.pitchRows(p).some(x=>P.pitchGrade().id(x.n)===t.target&&x.g==='S');
      return d.gain>=T.training.maxGain||targetValue(p,t.target)===null;
    }
    function pitchPlanPaused(p,t){return t.kind==='pitch-add'?!P.pitchCandidates(T,p).includes(t.target):t.kind==='pitch-up'&&!P.pitchCanUpgrade(T,p,t.target);}
    const planLabel=t=>t.kind==='stat'?TRAIN_STATS[t.target][0]+' 훈련':t.kind==='position'?TRAIN_POS[t.target]+' 포지션 훈련':P.pitchGrade().label(t.target)+(t.kind==='pitch-add'?' 구종 추가':' 구종 강화');
    function trainingInfo(w,id) {
      const p=w.players[id],d=p?devNow(w,p):{gain:0,last:''},learned=p?(p.trainedPositions||[]).slice():[];
      function info(t) {
        if(!t)return null;
        const goal=t.goal||1, complete=trainingComplete(p,t,d), restricted=pitchPlanPaused(p,t);
        const status=complete?'complete':paused(p)||restricted||w.phase!=='season'?'paused':'active';
        const label=planLabel(t);
        const reason=status==='paused'?(restricted?(p.pitchInjury&&P.pitchGrade().id(p.pitchInjury.n)===t.target?'해당 구종 재활':'성장 조건 미충족'):p.inj?'부상':p.pain?'통증':p.soft?'조기 복귀 회복':w.phase!=='season'?'시즌 외':'피로'):'';
        return {kind:t.kind,target:t.target,progress:complete?100:clamp(Math.floor(t.days/goal*100),0,100),due:complete?0:Math.max(0,goal-t.days),status,label,reason,sessions:Math.max(t.days||0,t.sessions||0),cycles:t.cycles||0,leader:t.leader===true};
      }
      const stat=info(currentPlan(w,p,'stat')),position=info(currentPlan(w,p,'position')),pitch=info(currentPlans(w,p).find(pitchPlan));
      return Object.assign({},stat||position||pitch||{kind:'none',target:null,progress:0,due:0,status:'idle',label:'개별 훈련 미설정'}, {stat,position,pitch,seasonGain:d.gain,learned,last:d.last||null,pitchInjury:p?.pitchInjury||null});
    }
    function setTraining(w,id,kind,target) {
      const opts=trainingOptions(w,id),p=w.players[id];
      if(!opts.allowed)return opts.reason;
      if(kind==='none'){delete p.train;delete p.positionTrain;delete p.pitchTrain;return '';}
      if(!['stat','position','pitch-add','pitch-up'].includes(kind))return '훈련 종류를 확인해 주세요';
      const old=currentPlan(w,p,kind);
      if(target===null){if(p.train&&p.train.kind===kind)delete p.train;if(p.positionTrain&&p.positionTrain.kind===kind)delete p.positionTrain;if(p.pitchTrain?.kind===kind)delete p.pitchTrain;return '';}
      if(old&&old.target===target&&!old.done)return '';
      const row=(kind==='stat'?opts.stats:kind==='position'?opts.positions:kind==='pitch-add'?opts.pitchAdd:opts.pitchUpgrade).find(x=>x.id===target);
      if(!row||row.available===false)return kind==='stat'?'이 능력은 더 올릴 수 없어요(잠재력 / 시즌 훈련 한도)':kind==='position'?'훈련할 수 있는 수비 포지션을 선택해 주세요':'습득 여유와 잠재력 또는 구종의 현재 등급을 확인해 주세요';
      if(p.train&&p.train.kind==='position'){p.positionTrain=p.train;delete p.train;}
      p[kind==='stat'?'train':kind==='position'?'positionTrain':'pitchTrain']={club:w.me,kind,target,days:0,sessions:0,cycles:0,goal:kind==='stat'?T.training.statDays:row.days};
      return '';
    }
    function trainingGroups(w) {
      const group=(key,kind,target,label)=>{
        const members=list(w,w.me).filter(p=>currentPlan(w,p,kind)?.target===target);
        return {id:key,kind,target,label,members:members.map(p=>p.id),leader:members.find(p=>currentPlan(w,p,kind).leader)?.id||null};
      };
      return Object.keys(TRAIN_STATS).map(k=>group(k,'stat',k,TRAIN_STATS[k][0])).concat(['pitch-add','pitch-up'].flatMap(kind=>(kind==='pitch-add'?P.learnPitches:Object.keys(P.pitchGrade().names).filter(k=>!P.pitchGrade().signature.test(P.pitchGrade().label(k)))).map(k=>group(kind+':'+k,kind,k,P.pitchGrade().label(k)+(kind==='pitch-add'?' 추가':' 강화')))));
    }
    function setTrainingGroup(w,key,ids,leader) {
      if(w.phase!=='season')return '정규시즌에 훈련반을 편성할 수 있어요';
      const g=trainingGroups(w).find(x=>x.id===key);
      if(!g||!Array.isArray(ids)||new Set(ids).size!==ids.length||leader&&!ids.includes(leader))return '훈련반 대상과 반장을 확인해 주세요';
      const {kind,target}=g, optsKey=kind==='stat'?'stats':kind==='pitch-add'?'pitchAdd':'pitchUpgrade';
      for(const id of ids){const p=w.players[id],old=currentPlan(w,p,kind);if(!p||p.club!==w.me||old?.target!==target&&!trainingOptions(w,id)[optsKey].some(x=>x.id===target&&x.available!==false))return '훈련 가능한 우리 팀 선수만 선택해 주세요';}
      for(const p of list(w,w.me)){const t=currentPlan(w,p,kind);if(t?.target===target&&!ids.includes(p.id))setTraining(w,p.id,kind,null);}
      for(const id of ids){setTraining(w,id,kind,target);const t=currentPlan(w,w.players[id],kind);if(t){if(id===leader)t.leader=true;else delete t.leader;}}
      return '';
    }
    function trainGain(w,p,key,passive) {
      const d = devFor(w,p), n = targetValue(p,key), before = statValue(p,key);
      if (d.gain >= T.training.maxGain || passive && d.passive >= T.training.maxPassive || n === null) return false;
      if(P.statProfile.legal(p,key))P.statProfile.set(p,key,n);else p[key] = n; d.gain++; if (passive) d.passive++;
      d.last = (passive ? '실전 성장: ' : '개별 훈련 성공: ') + TRAIN_STATS[key][0] + ' +' + Math.round((n-before)*10)/10;
      if (p.club === w.me) note(w,'train',p.name + ' ' + (passive?'실전 성장':'개별 훈련 결과'),d.last,{p:p.id});
      return true;
    }
    function playExperience(w,p,g) {
      if (!g || p.inj || p.pain || p.soft || p.age > T.training.passiveAge || p.pot - ovr(T,p) < T.training.passiveGap) return;
      const d = devFor(w,p), D = T.training;
      if (d.gain >= D.maxGain || d.passive >= D.maxPassive) return;
      // 출전 기회만으로도 경험을 쌓되 좋은 결과(안타·출루·장타 / 낮은 실점·삼진)는 진척도가 더 높다.
      const n = p.isP ? g.tbf || 0 : g.pa || 0;
      if (!n) return;
      const quality = p.isP ? clamp((g.outs || 0)/n - (g.er || 0)*2/n + (g.so || 0)*0.25/n,0,1) : clamp(((g.h || 0) + (g.bb || 0)*0.65 + (g.hbp || 0)*0.65 + (g.hr || 0)*0.6 + (g.d2 || 0)*0.3 + (g.d3 || 0)*0.4)/n,0,1);
      const opportunity = p.isP ? Math.min(n/7,1.6) : Math.min(n/4,1.25);
      d.xp = Math.round((d.xp + opportunity*(0.5 + quality*1.25))*100)/100;
      if (d.xp < D.passiveXP) return;
      d.xp = Math.max(0,Math.round((d.xp-D.passiveXP)*100)/100);
      const rng = mk(w.seed+'|growth|'+w.year+'|'+w.day+'|'+p.id), chance = clamp((0.34+Math.min(20,p.pot-ovr(T,p))*0.012)*interp(D.age,p.age)+quality*0.15,0.12,0.78);
      if (rng.chance(chance)) {
        const pool = (p.isP ? ['control','stuff','velo'].concat(P.statProfile.keys(p)) : statKeys(p)).filter((key) => targetValue(p,key) !== null);
        if (pool.length) trainGain(w,p,rng.pick(pool),true);
      }
    }
    function trainingDay(w) {
      const D=T.training;let sessions=0,cycles=0,gains=0,blocked=0;
      list(w,w.me).forEach(p=>{
        if(!currentPlans(w,p).length)return;
        const d=devFor(w,p),eligible=currentPlans(w,p).filter(t=>!trainingComplete(p,t,d));
        if(paused(p)){blocked+=eligible.length;return;}
        const plans=eligible.filter(t=>!pitchPlanPaused(p,t));blocked+=eligible.length-plans.length;
        // 일반 능력치/포지션과 구종 훈련은 각각 진행하며 피로만 합산한다.
        p.fat=clamp(Math.round((p.fat+plans.reduce((n,t)=>n+(pitchPlan(t)?T.pitchDevelopment.fat:D.fat[t.kind]),0))*10)/10,0,100);
        for(const t of plans){
          t.sessions=Math.max(t.days||0,t.sessions||0)+1;sessions++;
          if(++t.days<t.goal)continue;
          if(t.kind==='position'){
            p.trainedPositions=[...new Set((p.trainedPositions||[]).concat(t.target))];
            p.positions=[...new Set((p.positions||[p.pos]).concat(t.target))];
            p.positionSources=Object.assign({},p.positionSources,{[t.target]:'감독모드 포지션 훈련'});t.done=1;
            d.last=TRAIN_POS[t.target]+' 수비 가능 포지션 추가';note(w,'train',p.name+' 포지션 훈련 완료',d.last,{p:p.id});
          }else if(pitchPlan(t)){
            const rng=mk(w.seed+'|pitch-training|'+w.year+'|'+w.day+'|'+p.id+'|'+t.target),gap=Math.max(0,p.pot-ovr(T,p)), chance=clamp((.50+gap*.012)*interp(D.age,p.age)+(t.leader?.05:0),.14,.88);
            t.cycles=(t.cycles||0)+1;cycles++;
            const success=rng.chance(chance)||(t.cycles>=3); // long study guarantees completion
            if(success&&(t.kind==='pitch-add'?P.addPitch(T,p,t.target):P.upgradePitch(T,p,t.target))){
              t.done=1;t.days=t.goal;gains++;d.last=planLabel(t)+' 완료 (가상 성장)';note(w,'train',p.name+' '+planLabel(t),d.last,{p:p.id});
            }else{
              t.days=0;d.last=planLabel(t)+' 재도전';
            }
          }else{
            t.days=0;t.cycles=(t.cycles||0)+1;cycles++;
            const rng=mk(w.seed+'|training|'+w.year+'|'+w.day+'|'+p.id),chance=clamp((0.30+Math.min(24,Math.max(0,p.pot-ovr(T,p)))*0.011)*interp(D.age,p.age)*(p.lv===2?1.1:1),0.08,0.75),boost=t.leader===true?0.05:0;
            if(!rng.chance(Math.min(.80,chance+boost))||!trainGain(w,p,t.target,false))d.last='개별 훈련: 이번에는 성장하지 않았어요';else gains++;
          }
        }
      });return {sessions,cycles,gains,blocked};
    }

    // ---- 경기 반영 ----
    function apply(w, m, rng, stats) {
      const hurt = [], add = (dst, src) => { Object.keys(src).forEach((k) => { dst[k] = (dst[k] || 0) + src[k]; }); return dst; };
      m.t.forEach((t, s) => {
        const c = w.clubs[t.club], seen = t.line.map((x) => [x.id, x.pos, 1]).concat(t.out.map((x) => [x[0], x[1], 0.6]));
        seen.forEach(([id, pos, k]) => { const p = w.players[id]; if (!p) return; if (stats) { p.b = add(p.b || {}, Object.assign({ g: 1 }, m.b[id])); playExperience(w,p,m.b[id]); } const old = p.fat; S.tire(T, p, pos); p.fat = Math.round((old + (p.fat - old) * k) * 10) / 10; roll(p, false, t.club); });
        t.arms.forEach((a) => { const p = w.players[a.id]; if (!p) return; if (stats) { p.q = add(p.q || {}, Object.assign({ pc: t.pc[a.id] || 0 }, m.q[a.id])); playExperience(w,p,m.q[a.id]); } S.tire(T, p, 'P', t.pc[a.id] || 0, a.id === t.sp); roll(p, a.id === t.sp, t.club); });
        const i = c.rot.indexOf(t.sp); if (i >= 0) c.ri = (i + 1) % c.rot.length; delete c.next;
        if (stats) { const d = m.score[s] - m.score[1 - s]; c[d > 0 ? 'w' : d < 0 ? 'l' : 'd']++; c.rs += m.score[s]; c.ra += m.score[1 - s]; c.form.push(d > 0 ? 'W' : d < 0 ? 'L' : 'D'); if (c.form.length > 10) c.form.shift(); }
      });
      function roll(p, sp, club) {
        const h = S.hazard(T, p, sp);
        if (rng.chance(h)) { const j = S.hurt(T, rng, p); hurt.push(p.id); if (club === w.me) {note(w, 'hurt', p.name + ' 부상', j.n + ', 복귀까지 약 ' + j.d + '일. 선수단 화면의 부상 탭에서 관리하세요.', { p: p.id });if(p.pitchInjury)note(w,'hurt',p.name+' 구종 제한',p.pitchInjury.n+' 사용 불가 약 '+p.pitchInjury.d+'일 (가상 재활 이벤트)',{p:p.id});} }
        else if (!p.pain && rng.chance(h * T.injury.pain)) { p.pain = T.injury.painDays; if (club === w.me) note(w, 'pain', p.name + ' 통증 호소', '무리하면 크게 다칠 수 있어요. ' + T.injury.painDays + '일 정도 쉬게 하면 가라앉아요.', { p: p.id }); }
      }
      return hurt;
    }
    function rest(w, n, off) { Object.values(w.players).forEach((p) => { const pitch=p.pitchInjury?.n;if (S.recover(T, p, off, n) && p.club === w.me) note(w, 'back', p.name + ' 복귀 가능', '부상에서 나았어요. 1군으로 올릴 수 있어요.', { p: p.id });if(pitch&&!p.pitchInjury&&p.club===w.me)note(w,'back',p.name+' 구종 재활 완료',pitch+' 사용 가능',{p:p.id}); }); }
    function recall(w) {   // 나은 선수와 2군 유망주를 반영한 1군 정리(컴퓨터 구단은 매주, 내 구단은 자동일 때)
      ids.forEach((c) => { if (c === w.me && !w.auto.roster) return; const before = c === w.me ? new Set(list(w, c).filter((p) => p.lv === 1).map((p) => p.id)) : null; arrange(w, c); if (c !== w.me) staff(w, c); else { const up = list(w, c).filter((p) => p.lv === 1 && !before.has(p.id)); if (up.length) note(w, 'up', '코치가 1군을 바꿨어요', up.map((p) => p.name).join(', ') + ' 등록'); fixStaff(w, c); } });
    }

    // 하루 진행. m은 직접 지휘해서 끝낸 경기(없으면 모두 위임)
    function playDay(w, m) {
      use(w); const rng = rngOf(w, 'day'), out = { games: [], mine: null };
      if (w.phase === 'season') {
        const day = games(w), i = w.day;
        day.forEach(([h, a]) => { const g = m && m.t[1].club === h && m.t[0].club === a ? m : mx.auto(startMatch(w, h, a)); const hurt = apply(w, g, rng, true); out.games.push({ h, a, hs: g.score[1], as: g.score[0], inn: g.inn }); if (h === w.me || a === w.me) { out.mine = g; out.hurt = hurt; } });
        w.res = out.games; w.day++;
        const gap = w.day < sched(w).length ? Math.round((seasonDateAt(w, w.day) - seasonDateAt(w, i)) / DAY) : 3;
        rest(w, 1, gap > 1); if (gap > 1) rest(w, gap - 1, true);
        out.training=trainingDay(w); foreignRest(w); secondRegistration(w);
        needCatcher(w, rng); if (w.day % 6 === 0) recall(w);
        if (canTrade(w)) { rivalTrades(w, rng); if (w.day % T.trade.offerEvery === 9 && rng.chance(.4)) offer(w, rng); }
        else if (w.offers.length) w.offers = [];
        w.offers = w.offers.filter((x) => x.until > w.day && x.get.concat(x.give).every((id) => w.players[id])); Object.keys(w.talks).forEach((c) => { const t = w.talks[c]; if (t.until && t.until <= w.day) delete w.talks[c]; else if (!t.until) t.n = 0; });
        if (!w.warned && w.phase === 'season' && canTrade(w) && w.day + 6 < sched(w).length && mmdd(seasonDateAt(w, w.day + 6)) > T.season.deadline) { w.warned = 1; note(w, 'dead', '트레이드 마감이 다가와요', '7월 31일이 지나면 시즌이 끝날 때까지 트레이드를 할 수 없어요.'); }
        if (w.day >= sched(w).length) startPost(w);
      } else if (w.phase === 'post') {
        const g = L.postseasonNext(w.post), mt = m || mx.auto(startMatch(w, g.home, g.away, true)); w.pn++;
        const hurt = apply(w, mt, rng, false), k = L.postseasonCurrent(w.post); L.postseasonRecord(w.post, { hs: mt.score[1], as: mt.score[0] });
        out.games.push({ h: g.home, a: g.away, hs: mt.score[1], as: mt.score[0], inn: mt.inn, k: g.k, n: g.n }); if (g.home === w.me || g.away === w.me) { out.mine = mt; out.hurt = hurt; }
        w.res = out.games; rest(w, k.done ? 2 : 1, true); needCatcher(w, rng); ids.forEach((c) => { if (c !== w.me || w.auto.roster) fill(w, c); });
        if (w.post.champ) finish(w);
      }
      return out;
    }
    const pct = (c) => (c.w + c.l ? c.w / (c.w + c.l) : 0);
    function table(w) { const r = ids.map((id) => w.clubs[id]).sort((a, b) => pct(b) - pct(a) || b.w - a.w || (b.rs - b.ra) - (a.rs - a.ra)); return r.map((c, i) => ({ id: c.id, rank: i + 1, w: c.w, l: c.l, d: c.d, pct: pct(c), gb: ((r[0].w - c.w) + (c.l - r[0].l)) / 2, rs: c.rs, ra: c.ra, form: c.form })); }
    function startPost(w) { const tb = table(w); w.final = tb.map((r) => r.id); w.phase = 'post'; w.pn = 0; w.offers = []; w.post = L.postseasonBuild(w.final.slice(0, 5)); recall(w); rest(w, 3, true); const r = tb.find((x) => x.id === w.me).rank; note(w, 'post', '정규시즌 ' + r + '위로 마감', r <= 5 ? '가을야구에 나가요.' : '가을야구에는 나가지 못했어요. 우승팀이 정해지면 결산으로 넘어가요.'); }

    // ---- 시즌 결산 ----
    const ERA = (q) => q.er ? q.er * 27 / Math.max(1, q.outs) : 0, AVG = (b) => (b.h || 0) / Math.max(1, b.ab || 0);
    const OPS = (b) => { const tb = (b.h || 0) + (b.d2 || 0) + 2 * (b.d3 || 0) + 3 * (b.hr || 0), on = (b.h || 0) + (b.bb || 0) + (b.hbp || 0); return on / Math.max(1, (b.ab || 0) + (b.bb || 0) + (b.hbp || 0) + (b.sf || 0)) + tb / Math.max(1, b.ab || 0); };
    function leaders(w, k, n) {
      const all = Object.values(w.players), G = Math.max(1, Math.max(...ids.map((c) => w.clubs[c].w + w.clubs[c].l + w.clubs[c].d))), D = { avg: ['b', AVG, 1, 1], ops: ['b', OPS, 1, 1], hr: ['b', (b) => b.hr || 0], rbi: ['b', (b) => b.rbi || 0], sb: ['b', (b) => b.sb || 0], h: ['b', (b) => b.h || 0], era: ['q', ERA, 1, -1], w: ['q', (q) => q.w || 0], so: ['q', (q) => q.so || 0], sv: ['q', (q) => q.sv || 0], hld: ['q', (q) => q.hld || 0], ip: ['q', (q) => (q.outs || 0) / 3] }[k];
      return all.filter((p) => p[D[0]] && (!D[2] || (D[0] === 'b' ? (p.b.pa || 0) >= G * 3.1 : (p.q.outs || 0) >= G * 3))).map((p) => ({ id: p.id, v: D[1](p[D[0]]) })).filter((x) => D[2] || x.v > 0).sort((a, b) => (D[3] || 1) * (b.v - a.v)).slice(0, n || 10);
    }
    const GOALS = [2, 2, 3, 4, 5, 5, 6, 7, 8, 9];
    function finish(w) {
      const rank = w.final.indexOf(w.me) + 1, champ = w.post.champ, B = T.board, ks = w.post.series[w.post.series.length - 1], inKS = [ks.hi, ks.lo].some((i) => w.post.seeds[i] === w.me), goal = w.goal || 5;
      let d = clamp((goal - rank) * B.perRank, -34, 20); if (rank <= 5) d += B.post; else if (goal <= 5) d += B.miss; if (champ === w.me) d += B.champ; else if (inKS) d += B.final;
      const last = w.post.series.filter((s) => [s.hi, s.lo].some((i) => i != null && w.post.seeds[i] === w.me)).pop();
      const res = champ === w.me ? '우승' : last ? STAGE[last.k] + (last.k === 'KS' ? ' 준우승' : ' 탈락') : '가을야구 실패', c = w.clubs[w.me], was = w.trust; w.trust = clamp(Math.round(w.trust + d), 0, B.max);
      const titles = [['avg', '타율'], ['hr', '홈런'], ['rbi', '타점'], ['sb', '도루'], ['era', '평균자책'], ['w', '다승'], ['so', '탈삼진'], ['sv', '세이브']].map(([k, t]) => { const x = leaders(w, k, 1)[0]; return x ? { t, k, id: x.id, n: w.players[x.id].name, c: w.players[x.id].club, v: x.v } : null; }).filter(Boolean);
      w.champs.push({ y: w.year, c: champ }); w.hist.push({ y: w.year, c: w.me, rank, w: c.w, l: c.l, d: c.d, res, goal });
      w.review = { rank, goal, res, champ, trust: w.trust, was, titles, mine: list(w, w.me).filter((p) => p.b && p.b.pa >= 100 || p.q && p.q.outs >= 90).map((p) => p.id) }; w.phase = 'review';
    }
    // 결산을 확인하면 나이·성장·은퇴·계약 만료를 처리하고 신인 지명으로 간다
    function seedReserves(w,rng,initial) {
      if(w.reserveSeeded||w.year<2027)return;
      ids.forEach(c=>{const roles=['RP','IF','OF','SP','IF','RP','OF','C'];let i=0;
        while(list(w,c).length<54&&(initial||payroll(w,c)+T.money.min<w.clubs[c].budget)){
          const q=trainee(w,c,rng,roles[i++%roles.length]);q.age=rng.int(25,31);q.service=rng.int(3,Math.max(3,q.age-20));q.generatedReserve=true;q.pot=Math.max(Math.round(ovr(T,q))+1,Math.min(q.pot,61));q.yr=1+rng.int(0,1);
        }
      });w.reserveSeeded=1;
    }
    function closeYear(w) {
      if (w.phase !== 'review') return w; use(w); const rng = rngOf(w, 'close'), gone = [], up = [];
      Object.values(w.players).forEach((p) => {
        const line = p.isP ? p.q : p.b; if (line) { p.hist = (p.hist || []).concat([Object.assign({ y: w.year, c: p.club, o: Math.round(ovr(T, p)) }, slim(p, line))]).slice(-8); }
        if(!isForeign(p)&&p.club&&line&&((p.isP?(line.outs||0)>=150:(line.pa||0)>=150)||p.lv===1))p.service=P.service(p)+1;
        const played = p.isP ? clamp(((p.q || {}).outs || 0) / (p.role === 'SP' ? 360 : 150), 0, 1) : clamp(((p.b || {}).pa || 0) / 420, 0, 1), d = P.grow(T, rng, p, played);
        if (p.club === w.me && Math.abs(d) >= 3) up.push([p.name, d]);
        const learned=P.yearlyPitch(T,p,played,w.seed+'|'+w.year);if(learned&&p.club===w.me)note(w,'grow',p.name+' 새 구종 습득',learned+'를 배웠어요 (비시즌 가상 성장)',{p:p.id});
        const recovered=P.recoverPitch(p,140);if(recovered&&p.club===w.me)note(w,'back',p.name+' 구종 재활 완료',recovered+' 사용 가능',{p:p.id});
        p.salaryHistory=(p.salaryHistory||[]).concat(p.sal).slice(-3);delete p.openingFixed;delete p.faSignedYear; delete p.b; delete p.q; delete p.dev; if (p.train && p.train.done) delete p.train; if(p.positionTrain&&p.positionTrain.done)delete p.positionTrain;if(p.pitchTrain&&p.pitchTrain.done)delete p.pitchTrain; delete p.soft; delete p.pain; p.fat = 0; p.lock = 0; if (p.inj) { p.inj.d -= 140; if (p.inj.d <= 0) delete p.inj; }
        if (P.retires(T, rng, p) || !p.club && (p.out = (p.out || 0) + 1) >= 2) { if (p.club === w.me || ovr(T, p) >= 68) gone.push(p.name); delete w.players[p.id]; }
      });
      const lastRank = {}; w.final.forEach((c, i) => { lastRank[c] = i; });
      ids.forEach((c) => { const k = w.clubs[c]; k.dead = 0; k.budget = Math.round(clamp(k.budget * T.money.rank[lastRank[c]], T.money.budgetMin, cap(w.year + 1)) / 1000) * 1000; });
      const closingGrades=faGrades(w,true);
      w.year++; w.day = 0; w.seriesSchedule=SERIES_FORMAT;
      Object.values(w.players).forEach((p) => { if (!p.club) return; p.yr--; if (p.yr > 0) return; if(isForeign(p)){p.yr=0;return;} if (!P.freeAgent(T, p)) { p.yr = 1; p.sal = P.yearly(T, p); return; }
        if (p.club !== w.me && (rng.chance(Math.max(T.fa.retain,.88)) && payroll(w, p.club) < w.clubs[p.club].budget * T.fa.retainUnder || ovr(T, p) < T.fa.marketMin) || p.club === w.me && ovr(T, p) < T.fa.marketMin) { p.yr = 1; p.sal = P.round(T, P.market(T, p) * 0.95); return; } leave(w,p,closingGrades.get(p.id)); });
      w.prev = w.final; delete w.post; delete w.review; w.res = [];
      if (w.trust <= T.board.fire) { w.phase = 'fired'; note(w, 'fire', '감독 해임', '구단이 신뢰를 거뒀어요. 새 구단을 맡아 다시 시작할 수 있어요.'); } else startDraft(w);
      if (up.length) { up.sort((a, b) => b[1] - a[1]); note(w, 'grow', '겨울 훈련 결과', up.map(([n, d]) => n + ' ' + (d > 0 ? '+' : '') + Math.round(d)).join(', ')); }
      if (gone.length) note(w, 'retire', '은퇴 선수', gone.slice(0, 12).join(', ')); return w;
    }
    function slim(p, l) { return p.isP ? { g: l.g || 0, outs: l.outs || 0, w: l.w || 0, l: l.l || 0, sv: l.sv || 0, hld: l.hld || 0, so: l.so || 0, er: l.er || 0 } : { g: l.g || 0, avg: +AVG(l).toFixed(3), ops: +OPS(l).toFixed(3), hr: l.hr || 0, rbi: l.rbi || 0, sb: l.sb || 0 }; }
    function jobs(w) { return (w.prev || w.final || ids).slice().reverse().filter((c) => c !== w.me).slice(0, 3); }
    function takeJob(w, c) { if (w.phase !== 'fired' || !jobs(w).includes(c)) return false; Object.values(w.players).forEach((p) => { delete p.train;delete p.positionTrain;delete p.pitchTrain; }); w.me = c; w.trust = T.board.start; w.auto = { line: true, roster: true }; w.offers = []; w.talks = {}; startDraft(w); note(w, 'goal', '새 구단 부임', '신인 지명부터 팀을 다시 만들어 보세요.'); return true; }

    // ---- 신인 지명 ----
    function startDraft(w) {
      const rng = rngOf(w, 'draft'), used = new Set(Object.values(w.players).map((p) => p.name)), ord = (w.prev || ids).slice().reverse(), D = T.draft, pool = [];
      for (let i = 0; i < D.pool; i++) { const p = P.rookie(T, rng, 'n' + w.year + '_' + i, used); pool.push(p); }
      w.phase = 'draft'; w.draft = { pool, at: 0, order: Array.from({ length: D.rounds }, () => ord).flat(), picks: [] }; draftRun(w);
    }
    const scout = (w, p, who) => { const b = T.draft.blur; return p.pot + (P.hash(w.seed + who + p.id) * 2 - 1) * b + (P.hash(who + p.id + 'x') * 2 - 1) * b * 0.4; };
    function board(w) { return w.draft.pool.map((p) => { const e = scout(w, p, w.me), b = T.draft.blur; return { p, lo: Math.round(Math.max(ovr(T, p), e - b * 0.8)), hi: Math.round(Math.min(T.draft.potMax, Math.max(ovr(T, p) + 1, e + b * 0.8))), s: e + ovr(T, p) * 0.35 }; }).sort((a, b) => b.s - a.s); }
    function take(w, id) { const D = w.draft, i = D.pool.findIndex((p) => p.id === id); if (i < 0) return null; const p = D.pool.splice(i, 1)[0], c = D.order[D.at++]; p.club = c; w.players[p.id] = p; D.picks.push({ c, n: p.name, id: p.id }); return p; }
    function draftRun(w) { const D = w.draft; while (D.at < D.order.length && D.order[D.at] !== w.me) { const c = D.order[D.at], b = D.pool.slice().sort((x, y) => scout(w, y, c) + ovr(T, y) * 0.35 - scout(w, x, c) - ovr(T, x) * 0.35)[0]; take(w, b.id); } if (D.at >= D.order.length) endDraft(w); }
    function draftPick(w, id) { if (w.phase !== 'draft' || !take(w, id)) return false; draftRun(w); return true; }
    function draftAuto(w) { let g = 0; while (w.phase === 'draft' && g++ < 10) draftPick(w, board(w)[0].p.id); }
    function endDraft(w) { const got = w.draft.picks.filter((x) => x.c === w.me).map((x) => x.n); delete w.draft; ids.forEach((c) => { if (c !== w.me) trim(w, c); }); w.phase = 'market'; if (got.length) { note(w, 'rookie', '신인 입단', got.join(', ')); push(w, '신인 지명: ' + got.join(', ')); } openMarket(w, rngOf(w, 'open')); seedReserves(w,rngOf(w,'reserves'),false); secondDraft(w,rngOf(w,'second')); }

    // ---- 외국인 시장: KBO 2026 규칙 (USD, 국내 샐러리캡과 별도) ----
    const isForeign = (p) => !!(p && ['ordinary','asia'].includes(p.foreignCategory));
    const foreignList = (w,c) => list(w,c).filter(isForeign);
    const FOREIGN_LIMIT = {ordinary:3, asia:1}, FOREIGN_REPLACE = {ordinary:2, asia:1};
    // Candidate-list scouting attempts are distinct from contractual replacement limits.
    const FOREIGN_REFRESH_MAX = 5, FOREIGN_SERIAL_MAX = 1e8;
    const refreshKey=category=>category==='ordinary'?'foreignOrdinarySerial':'foreignAsiaSerial';
    function refreshCount(k,category){
      const n=k?.[refreshKey(category)]??k?.foreignSerial??0; // legacy shared refresh counter
      return Number.isFinite(n)?Math.min(FOREIGN_SERIAL_MAX,Math.max(0,Math.floor(n))):0;
    }
    function foreignRefreshInfo(w,c,category){
      const valid=!!w?.clubs?.[c]&&c===w.me&&['ordinary','asia'].includes(category);
      const used=valid?refreshCount(w.clubs[c],category):0, limited=w?.foreignRefreshLimit===true;
      return {used,limited,max:FOREIGN_REFRESH_MAX,remaining:limited?Math.max(0,FOREIGN_REFRESH_MAX-used):null,
        allowed:valid&&['market','season'].includes(w.phase)&&used<FOREIGN_SERIAL_MAX&&(!limited||used<FOREIGN_REFRESH_MAX)};
    }
    function setForeignRefreshLimit(w,value){if(typeof value!=='boolean')return false;w.foreignRefreshLimit=value;return true;}
    function foreignQuota(w,c) {
      const rows=foreignList(w,c), regular=rows.filter(p=>!p.foreignTempFor), O=regular.filter(p=>p.foreignCategory==='ordinary'), A=regular.filter(p=>p.foreignCategory==='asia');
      const used=O.reduce((n,p)=>n+(p.foreignUSD||0),0), bonus=O.reduce((n,p)=>n+100000*Math.max(0,(p.foreignYears||1)-1),0);
      const k=w.clubs[c];
      return {ordinary:O.length,asia:A.length,pitchers:O.filter(p=>p.isP).length,batters:O.filter(p=>!p.isP).length,
        used:used+(k.foreignSpent||0)+rows.filter(p=>p.foreignTempFor&&p.foreignCategory==='ordinary').reduce((n,p)=>n+(p.foreignUSD||0),0),cap:4000000+bonus+(k.foreignBonus||0),asiaUSD:A.reduce((n,p)=>n+(p.foreignUSD||0),0),
        ordinaryChanges:k.foreignOrdinary||0,asiaChanges:k.foreignAsia||0,temporary:rows.filter(p=>p.foreignTempFor).length};
    }
    function foreignCandidates(w,c) {
      const k=w.clubs[c], rows=[], ordinarySerial=refreshCount(k,'ordinary');
      let rng=mk(w.seed+'|foreign-market|'+w.year+'|'+c+'|'+ordinarySerial);
      for(const category of ['ordinary','asia']){
        const serial=refreshCount(k,category), base='f'+w.year+'_'+c+'_'+serial+'_';
        if(category==='asia'&&serial!==ordinarySerial){
          rng=mk(w.seed+'|foreign-market|'+w.year+'|'+c+'|'+serial);
          // Legacy RNG sequence placed Asia after 12 ordinary slots. Replay those
          // draws so old candidate identities stay identical on migration.
          for(let i=0;i<12;i++)P.foreignCandidate(T,rng,base+'o'+i,'ordinary',i%3!==2,w.year);
        }
        for(let i=0;i<(category==='ordinary'?12:8);i++){
          const id=base+category[0]+i;
          // Consume each slot even when signed so remaining IDs stay stable.
          const candidate=P.foreignCandidate(T,rng,id,category,i%3!==2,w.year);
          if(!w.players[id])rows.push(candidate);
        }
      }
      return rows;
    }
    function foreignCostLimit(p,renew,temporary,months) {
      if(temporary)return (p.foreignCategory==='asia'?20000:100000)*months;
      if(p.foreignCategory==='asia')return 200000+100000*(renew?Math.max(1,p.foreignYears||1):0);
      return renew?5000000:1000000;
    }
    function retireForeign(w,p,reason) {
      const from=p.club;
      if(from)drop(w,from,p.id);
      delete p.train;delete p.positionTrain;delete p.pitchTrain; p.club='';p.lv=2;p.yr=0;p.foreignStatus=reason||'released';delete p.fa;delete p.from;delete p.foreignTempFor;delete p.foreignReturnDay;
    }
    function foreignRenew(w,c,id,usd) {
      const p=w.players[id],k=w.clubs[c];
      if(w.phase!=='market'||!p||p.club!==c||!isForeign(p)||p.foreignTempFor)return '지금은 재계약할 수 없어요';
      if(p.yr>0)return '이미 이번 시즌 계약을 완료했어요';
      if(!Number.isInteger(usd)||usd<10000||usd>foreignCostLimit(p,true,false,0))return '재계약 총액 한도를 확인해 주세요';
      const q=foreignQuota(w,c);
      if(p.foreignCategory==='ordinary'&&q.used-(p.foreignUSD||0)+usd>q.cap+100000)return '외국인선수 총액 한도를 넘어요';
      p.yr=1;p.foreignUSD=usd;p.foreignYears=(p.foreignYears||1)+1;p.sal=Math.round(usd*.14/100)*100;p.foreignStatus='active';
      push(w,'외국인 재계약: '+p.name+' ($'+usd.toLocaleString('en-US')+')');return '';
    }
    function foreignCut(w,c,id) {
      const p=w.players[id],k=w.clubs[c];
      if(!['market','season'].includes(w.phase)||!p||p.club!==c||!isForeign(p)||p.foreignTempFor||p.foreignReturnDay)return '지금은 계약 해지할 수 없어요';
      if(w.phase==='season'&&p.foreignCategory==='ordinary'){k.foreignSpent=(k.foreignSpent||0)+(p.foreignUSD||0);k.foreignBonus=(k.foreignBonus||0)+100000*Math.max(0,(p.foreignYears||1)-1);}
      retireForeign(w,p,'released');push(w,'외국인 계약 해지: '+p.name);return '';
    }
    function foreignSign(w,c,id,usd,replaceId,temp) {
      if(!['market','season'].includes(w.phase)||!w.clubs[c])return '지금은 외국인 계약을 할 수 없어요';
      const p=foreignCandidates(w,c).find(x=>x.id===id), old=replaceId&&w.players[replaceId], k=w.clubs[c];
      if(!p||old&&(!isForeign(old)||old.club!==c||old.foreignCategory!==p.foreignCategory||old.foreignTempFor||old.foreignReturnDay))return '후보 및 교체 대상을 확인해 주세요';
      if(temp&&(!old||w.phase!=='season'||old.foreignCategory!=='ordinary'||!old.inj||old.inj.d<42||old.isP!==p.isP))return '재활 6주 이상 동일 유형 외국인만 임시 대체 가능해요';
      if(p.foreignCategory==='asia'&&!p.asiaLeague)return '아시아 리그 경력이 필요해요';
      const rows=foreignList(w,c).filter(q=>q!==old&&!q.foreignTempFor), same=rows.filter(q=>q.foreignCategory===p.foreignCategory);
      if(!temp&&same.length>=FOREIGN_LIMIT[p.foreignCategory])return '외국인 보유 한도를 넘어요';
      if(!temp&&p.foreignCategory==='ordinary'&&same.filter(q=>q.isP===p.isP).length>=2)return '일반 외국인은 투수와 타자 각각 최대 2명이에요';
      const change=w.phase==='season'&&!temp, ck=p.foreignCategory==='asia'?'foreignAsia':'foreignOrdinary';
      if(change&&(k[ck]||0)>=FOREIGN_REPLACE[p.foreignCategory])return '시즌 중 교체 한도를 모두 사용했어요';
      if(!old&&list(w,c).length>=T.roster.max)return '보유 인원을 확인해 주세요';
      if(temp&&list(w,c).length>=T.roster.max)return '대체 외국인 등록 자리를 먼저 비워 주세요';
      const months = w.phase==='season' ? Math.max(1,Math.ceil((T.season.games-w.day)/14)) : 10;
      const cap=foreignCostLimit(p,false,temp||change,months);
      if(!Number.isInteger(usd)||usd<10000||usd>cap)return '신규 계약 총액 한도 $'+cap.toLocaleString('en-US')+' 를 확인해 주세요';
      const q=foreignQuota(w,c), removed=old&&w.phase==='market'?old.foreignUSD||0:0, lostBonus=old&&w.phase==='market'?100000*Math.max(0,(old.foreignYears||1)-1):0;
      if(p.foreignCategory==='ordinary'&&q.used-removed+usd>q.cap-lostBonus)return '외국인선수 총액 한도를 넘어요';
      if(old&&!temp){const why=foreignCut(w,c,old.id);if(why)return why;}
      if(temp){old.foreignReturnDay=w.day+42;old.lv=2;p.foreignTempFor=old.id;p.foreignStatus='temporary';}
      else p.foreignStatus='active';
      p.club=c;p.yr=1;p.foreignUSD=usd;p.foreignYears=1;p.sal=Math.round(usd*.14/100)*100;p.lv=2;
      w.players[p.id]=p;if(change)k[ck]=(k[ck]||0)+1;
      if(w.phase==='season'){if(c!==w.me||w.auto.roster)arrange(w,c);fill(w,c);fixStaff(w,c);}
      push(w,(temp?'부상 대체 외국인':'외국인 계약')+': '+p.name+' ('+p.fullName+', '+c+', $'+usd.toLocaleString('en-US')+')');return '';
    }
    function foreignRefresh(w,c,category) {
      const counter=foreignRefreshInfo(w,c,category);
      if(!counter.allowed)return counter.limited&&counter.remaining===0?'이번 시즌 후보군 새로고침 5회를 모두 사용했어요':'지금은 후보군을 새로고침할 수 없어요';
      const k=w.clubs[c];k[refreshKey(category)]=counter.used+1;return '';
    }
    function foreignCoach(w,c,rng) {
      if(w.phase!=='market')return [];
      const got=[];
      for(const p of foreignList(w,c).slice())if(p.yr<=0){
        const usd=Math.round(Math.min(foreignCostLimit(p,true,false,0),(p.foreignUSD||100000)*(1.02+rng.next()*.10))/10000)*10000;
        if(ovr(T,p)>=62&&p.age<38&&rng.chance(ovr(T,p)>=76?.90:.70)&&!foreignRenew(w,c,p.id,usd))continue;
        foreignCut(w,c,p.id);
      }
      for(let i=0;i<5;i++){
        const q=foreignQuota(w,c),category=q.ordinary<3?'ordinary':q.asia<1?'asia':'';
        if(!category)break;
        // 2P/1B is usual, but retaining a 1P/2B roster is valid.
        const wantP=category==='ordinary'?q.pitchers<2&&(q.batters>=1||q.ordinary<2):rng.chance(.78);
        const pool=foreignCandidates(w,c).filter(p=>p.foreignCategory===category&&p.isP===wantP).sort((a,b)=>ovr(T,b)-ovr(T,a));
        let done=false;
        for(const p of pool){const reason=foreignSign(w,c,p.id,p.foreignUSD);if(!reason){got.push(p.name);done=true;break;}}
        if(!done)break;
      }
      return got;
    }
    function foreignMarketOpen(w) {
      // old saves may contain multiple 2026 season cards for one quota: keep roster IDs,
      // put previous releases and temporary contracts into the overseas inactive pool.
      const rng=mk(w.seed+'|foreign-ai|'+w.year);w.foreignRules=1;
      ids.forEach(c=>{
        const k=w.clubs[c];k.foreignOrdinary=0;k.foreignAsia=0;k.foreignSpent=0;k.foreignBonus=0;k.foreignSerial=0;k.foreignOrdinarySerial=0;k.foreignAsiaSerial=0;
        const rows=foreignList(w,c).sort((a,b)=>(b.foreignStatus==='active')-(a.foreignStatus==='active')||ovr(T,b)-ovr(T,a)), kept=[];
        for(const p of rows){
          if(p.foreignTempFor||['priorRelease','temporaryExpired','released'].includes(p.foreignStatus)||kept.filter(x=>x.foreignCategory===p.foreignCategory).length>=FOREIGN_LIMIT[p.foreignCategory]||p.foreignCategory==='ordinary'&&kept.filter(x=>x.foreignCategory==='ordinary'&&x.isP===p.isP).length>=2)retireForeign(w,p,p.foreignStatus==='priorRelease'?'priorRelease':'released');
          else kept.push(p);
        }
        if(c!==w.me)foreignCoach(w,c,rng);
      });
    }
    function foreignRest(w){
      const all=Object.values(w.players);
      for(const p of all)if(p.foreignTempFor&&p.club){
        const old=w.players[p.foreignTempFor];if(!old||old.club!==p.club||!old.inj&&w.day>=(old.foreignReturnDay||0)){
          const c=p.club;if(old)delete old.foreignReturnDay;w.clubs[c].foreignSpent=(w.clubs[c].foreignSpent||0)+(p.foreignUSD||0);retireForeign(w,p,'temporaryExpired');if(c!==w.me||w.auto.roster)arrange(w,c);fill(w,c);fixStaff(w,c);
          push(w,'부상 대체 계약 종료: '+p.name);
        }
      }
    }

    // 2025 2차 드래프트를 기준으로 다음 짝수 시즌 직전(홀수 해 겨울) 시행.
    function reserveBenefit(w,c,p){
      const g=groupOf(p),have=list(w,c).filter(q=>groupOf(q)===g).map(q=>ovr(T,q)).sort((a,b)=>b-a),threshold=have[Math.min(have.length-1,DEPTH[g]+1)];
      return ovr(T,p)-(Number.isFinite(threshold)?threshold:40) + (p.age<=29?Math.max(0,p.pot-ovr(T,p))*.15:0);
    }
    function secondDraft(w,rng) {
      if(w.year%2!==0||w.secondDraftYear===w.year)return [];
      w.secondDraftYear=w.year;
      const ord=(w.prev||ids).slice().reverse(), exposed=new Map(), out=[];
      ids.forEach(c=>{
        // 전체 소속선수 중 35인을 보호. 자동 제외 대상은 별도로 제외한다.
        const eligible=list(w,c).filter(p=>!isForeign(p)&&!p.fa&&!p.faSignedYear&&P.service(p)>=3&&!p.openingFixed);
        const protectedIds=new Set(eligible.slice().sort((a,b)=>value(T,b)-value(T,a)).slice(0,35).map(p=>p.id));
        exposed.set(c,eligible.filter(p=>!protectedIds.has(p.id)&&p.lv===2&&p.lastDomesticMove!==w.year));
      });
      for(let round=1;round<=5;round++)for(let i=0;i<ord.length;i++){
        const c=ord[i];if(round>3&&i>=3||!rng.chance(round===1?.75:round===2?.60:round===3?.42:.25)||list(w,c).length>=T.roster.max)continue;
        const fee=round===1?40000:round===2?30000:round===3?20000:10000;if(marketFunds(w,c)<fee)continue;
        const opts=ids.filter(k=>k!==c).flatMap(k=>exposed.get(k).filter(p=>p.club===k&&p.lastDomesticMove!==w.year&&list(w,k).length>T.roster.min&&!S.shortage(T,list(w,k).filter(q=>q!==p))&&reserveBenefit(w,c,p)>.5&&fits(w,c,p,p.sal,true))).sort((a,b)=>reserveBenefit(w,c,b)-reserveBenefit(w,c,a));
        if(!opts.length)continue;
        const p=opts[0],from=p.club;drop(w,from,p.id);delete p.train;delete p.positionTrain;delete p.pitchTrain;p.club=c;p.lv=2;p.lastDomesticMove=w.year;
        p.secondDraftSignedYear=w.year;
        if(round<=2)p.secondDuty={year:w.year,days:round===1?50:30,registered:0};
        w.clubs[c].marketPaid=(w.clubs[c].marketPaid||0)+fee;w.clubs[from].marketReceived=(w.clubs[from].marketReceived||0)+fee;
        out.push({id:p.id,from,to:c,round});push(w,'2차 드래프트 '+round+'R: '+p.name+' '+from+' → '+c+' ('+fee.toLocaleString('ko-KR')+'만원)');
      }
      if(out.length)note(w,'second','2차 드래프트 '+out.length+'명',out.filter(x=>x.from===w.me||x.to===w.me).map(x=>w.players[x.id].name).join(', ')||'구단 간 유휴 선수 이동');
      return out;
    }
    function secondRegistration(w) {
      for(const p of Object.values(w.players))if(p.secondDuty&&p.club){
        const d=p.secondDuty;if(w.year>d.year+1||d.registered>=d.days){delete p.secondDuty;continue;}
        if(p.inj){if(p.inj.d>=30||p.inj.m>=30)delete p.secondDuty;continue;}
        if(p.lv===1){d.registered++;continue;}
        if(p.club!==w.me||w.auto.roster){
          const list0=list(w,p.club),swap0=list0.filter(q=>q.lv===1&&!q.secondDuty&&!q.inj&&q.isP===p.isP&&(q.isP||q.pos!=='C')).sort((a,b)=>ovr(T,a)-ovr(T,b))[0];
          if(list0.filter(q=>q.lv===1).length<T.roster.active)p.lv=1;else if(swap0){swap0.lv=2;p.lv=1;}
        }
      }
    }
    // ---- 이적: FA ----
    function faGrades(w,historyRecorded=false) {
      const score=q=>{const hist=q.salaryHistory||[],a=(historyRecorded&&hist.length?hist:hist.concat(q.sal)).slice(-3);return a.reduce((n,v)=>n+v,0)/Math.max(1,a.length);};
      const all=Object.values(w.players),eligible=all.filter(q=>!isForeign(q)&&!q.faCount&&(q.club||q.fa&&q.from)&&!q.nonFaMulti).sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id)),out=new Map(),rank=new Map(),clubRank={};
      eligible.forEach((p,i)=>{const c=p.club||p.from;clubRank[c]=(clubRank[c]||0)+1;rank.set(p.id,{league:i+1,club:clubRank[c]});});
      for(const p of all){const r=rank.get(p.id);out.set(p.id,(p.faCount||0)>=2||p.faFirstGrade==='C'||!p.faCount&&p.age>=35?'C':p.faCount===1?'B':r?.club<=3&&r?.league<=30?'A':r?.club<=10&&r?.league<=60?'B':'C');}
      return out;
    }
    const faGrade=(w,p)=>faGrades(w).get(p.id)||'C';
    function leave(w,p,grade) { delete p.train;delete p.positionTrain;delete p.pitchTrain; p.faGrade=grade||faGrade(w,p);p.faOldSalary=p.sal;p.from=p.club; p.club='';p.fa=1;p.lv=2;p.yr=0;delete p.out; }
    const marketFunds=(w,c)=>Math.max(0,Math.round(w.clubs[c].budget*.8)+(w.clubs[c].marketReceived||0)-(w.clubs[c].marketPaid||0));
    function faTerms(w,p,c) {
      if(!p?.fa||!p.from)return null;
      const grade=p.faGrade||faGrade(w,p),salary=p.faOldSalary??p.sal,external=p.from!==c,count=grade==='A'?20:grade==='B'?25:0,
        cash=external?Math.round(salary*(grade==='A'?3:grade==='B'?2:1.5)):0,withPlayer=external&&count?Math.round(salary*(grade==='A'?2:1)):null,
        used=w.clubs[c].faExternal||0,quota=w.fa?.limit||w.clubs[c].faLimit||3;
      return {grade,salary,count:external?count:0,cash,withPlayer,external,used,quota,funds:marketFunds(w,c),source:p.from,number:(p.faCount||0)+1};
    }
    const faExternalReason=(w,p,c)=>{const f=faTerms(w,p,c);return !f||!f.external?'':f.used>=f.quota?'타 구단 FA 영입 한도를 모두 사용했어요':f.funds<f.cash?'FA 보상금 예산이 모자라요':'';};
    const faExternalAllowed=(w,p,c)=>!faExternalReason(w,p,c);
    // Coach recommendation is used by default. User may designate their own protected list.
    function faProtection(w,c,grade) {
      const count=grade==='A'?20:grade==='B'?25:0;
      const eligible=list(w,c).filter(q=>!isForeign(q)&&!rookieThisYear(w,q)&&q.faSignedYear!==w.year&&q.faCompYear!==w.year&&q.secondDraftSignedYear!==w.year&&q.secondDuty?.year!==w.year&&P.service(q)>0).sort((a,b)=>value(T,b)-value(T,a)||a.id.localeCompare(b.id));
      const preferred=c===w.me&&w.fa?.protected?.[grade]||[],valid=new Set(eligible.map(q=>q.id));
      const selected=[...new Set(preferred.filter(id=>valid.has(id)).concat(eligible.map(q=>q.id)))].slice(0,count);
      return {count,eligible,selected};
    }
    function setFaProtection(w,grade,chosen){
      if(w.phase!=='market'||!['A','B'].includes(grade)||!Array.isArray(chosen))return '지금 보호명단을 정할 수 없어요';
      const {count,eligible}=faProtection(w,w.me,grade),ids0=new Set(eligible.map(p=>p.id));
      if(chosen.length!==Math.min(count,eligible.length)||new Set(chosen).size!==chosen.length||chosen.some(id=>!ids0.has(id)))return '보호 인원과 명단을 확인해 주세요';
      (w.fa.protected||(w.fa.protected={}))[grade]=chosen.slice();return '';
    }
    function compensation(w,p,c) {
      const f=faTerms(w,p,c);if(!f||!f.external)return null;
      const from=p.from,grade=f.grade,count=f.count,kin=w.clubs[c],kin0=w.clubs[from];
      const {eligible:ranked,selected}=faProtection(w,c,grade),protectedIds=new Set(selected);
      const cand=count&&ranked.filter(q=>!protectedIds.has(q.id)&&!q.inj&&!S.shortage(T,list(w,c).filter(x=>x!==q))&&list(w,from).length<T.roster.max&&projected(w,from,[q],[],null,false)<=limit(w,from)).sort((a,b)=>(value(T,b)*needMul(w,from,b,[]))-(value(T,a)*needMul(w,from,a,[])))[0];
      const cash=cand?f.withPlayer:f.cash;
      kin.marketPaid=(kin.marketPaid||0)+cash;kin0.marketReceived=(kin0.marketReceived||0)+cash;kin.faExternal=(kin.faExternal||0)+1;
      if(cand){drop(w,c,cand.id);delete cand.train;delete cand.positionTrain;delete cand.pitchTrain;cand.club=from;cand.lv=2;cand.lock=0;cand.lastDomesticMove=w.year;cand.faCompYear=w.year;push(w,'FA 보상선수: '+cand.name+' '+c+' → '+from+' / '+grade+'등급 / '+cash+'만원');}
      else push(w,'FA 보상금: '+p.name+' '+grade+'등급 / '+cash+'만원');
      note(w,'faComp','FA '+grade+'등급 보상',p.name+' 영입: '+(cand?cand.name+' 및 ':'')+cash.toLocaleString('ko-KR')+'만원');
      return {cash,player:cand?.id||null};
    }
    function signFA(w,p,c,y,s){const from=p.from,grade=p.faGrade||faGrade(w,p);compensation(w,p,c);join(w,p,c,y,s);p.faCount=(p.faCount||0)+1;p.lastFAService=P.service(p);if(!p.faFirstGrade)p.faFirstGrade=grade;p.faSignedYear=w.year;if(from!==c)p.lastDomesticMove=w.year;delete p.faGrade;delete p.faOldSalary;}
    function openMarket(w,rng) {
      w.phase='market';const n=Object.values(w.players).filter(p=>p.fa&&!isForeign(p)).length;
      w.fa={d:0,mine:{},bids:{},limit:Math.max(1,Math.min(4,Math.ceil(n/10)))};
      ids.forEach(c=>{w.clubs[c].faExternal=0;w.clubs[c].faLimit=w.fa.limit;w.clubs[c].marketPaid=0;w.clubs[c].marketReceived=0;});
      foreignMarketOpen(w);ids.forEach(c=>{if(c!==w.me)trim(w,c);});bidding(w,rng);
    }
    const pool = (w) => Object.values(w.players).filter((p) => !p.club&&!isForeign(p)).sort((a, b) => ovr(T, b) - ovr(T, a));
    const strength = (w, c) => { const r = powerRank(w).indexOf(c); return (4.5 - r) / 9; };
    function wants(w, c, p) { const g = groupOf(p), have = list(w, c).filter((x) => groupOf(x) === g).map((x) => ovr(T, x)).sort((a, b) => b - a), n = DEPTH[g]; return ovr(T, p) - (have[Math.min(n - 1, have.length - 1)] === undefined || have.length < n ? 40 : have[Math.max(0, Math.floor(n / 2) - (g === 'C' ? 1 : 0))]); }
    // 제안의 매력: 금액 비율 + 기간 + 원소속 + 구단 전력
    function appeal(w, p, c, b, pw) { return b.s / P.market(T, p) + 0.035 * (Math.min(b.y, P.maxYears(T, p)) - 1) + (p.from === c ? T.fa.loyal : 0) + T.fa.win * (pw === undefined ? strength(w, c) : pw); }
    function bidding(w, rng) {
      const F = T.fa, held = {}; const pr = powerRank(w);
      Object.entries(w.fa.bids).forEach(([id,bids])=>bids.forEach(b=>{(held[b.c]||(held[b.c]=[])).push({...w.players[id],sal:b.s});}));
      pool(w).filter((p) => p.fa).forEach((p) => {
        const mk0 = P.market(T, p), row = w.fa.bids[p.id] || (w.fa.bids[p.id] = []);
        rng.shuffle(ids).forEach((c) => {
          if (c === w.me || !faExternalAllowed(w,p,c) || row.length >= 4 || row.some((b) => b.c === c)) return; const need = wants(w, c, p); if (need < -1 && p.from !== c) return;
          const s = P.round(T, mk0 * (F.bidLo + rng.next() * (F.bidHi - F.bidLo) + (p.from === c ? 0.03 : 0))), y = Math.max(1, P.maxYears(T, p) - rng.int(0, 1));
          if (projected(w,c,[...(held[c]||[]),{...p,sal:s}],[],null,false)>limit(w,c) || list(w, c).length >= T.roster.max - 1 || !rng.chance(F.aiBid * (need > 4 ? 1.2 : 0.7))) return; (held[c]||(held[c]=[])).push({...p,sal:s}); row.push({ c, y, s });
        });
      });
    }
    function rivals(w, p) { const b = (w.fa && w.fa.bids[p.id]) || []; if (!b.length) return { n: 0 }; const mx0 = Math.max(...b.map((x) => x.s)), h = P.hash(w.seed + p.id + w.fa.d) * 0.08; return { n: b.length, lo: P.round(T, mx0 * (0.92 + h)), hi: P.round(T, mx0 * (1.04 + h)) }; }
    function bid(w, id, y, s) {   // 내 제안. 같은 선수에게 다시 내면 바뀐다
      const p = w.players[id]; if (w.phase !== 'market' || !p || p.club || isForeign(p)) return '지금은 제안할 수 없어요';
      if(!p.fa&&p.from&&p.from!==w.me)return '원소속 구단만 재계약할 수 있어요';
      const reason=faExternalReason(w,p,w.me);if(reason)return reason;
      if (!Number.isInteger(y) || y < 1 || y > P.maxYears(T, p) || !Number.isFinite(s) || s < T.money.min) return '계약 조건을 확인해 주세요';
      s = P.round(T, s); if (!bidFits(w,p,s)) return '국내 연봉 상위 40인 상한을 초과해요';
      if (list(w, w.me).length + Object.keys(w.fa.mine).filter((k) => k !== id).length >= T.roster.max) return '보유 선수가 ' + T.roster.max + '명을 넘어요'; w.fa.mine[id] = { y, s }; return '';
    }
    const unbid = (w, id) => { if (w.fa) delete w.fa.mine[id]; };
    // 수락 가능성(0~1): 경쟁 제안과 오늘의 기준으로 어림한 값. 화면에는 말로 보여 준다
    function chance(w, id, y, s) { const p = w.players[id], u = appeal(w, p, w.me, { y, s }), need = T.fa.accept[Math.min(w.fa.d, T.fa.days - 1)], pr = powerRank(w), best = Math.max(0, ...((w.fa.bids[id] || []).map((b) => appeal(w, p, b.c, b, (4.5 - pr.indexOf(b.c)) / 9)))); return clamp(0.5 + (u - Math.max(need, best + 0.03)) * 5, 0, 1); }
    function join(w, p, c, y, s) { delete p.train;delete p.positionTrain;delete p.pitchTrain; p.club = c; p.yr = y; p.sal = s; p.lv = 2; p.lock = 0; delete p.fa; delete p.from; delete p.out; }
    function marketDay(w) {
      if (w.phase !== 'market') return []; use(w); const rng = rngOf(w, 'fa'), F = T.fa, need = F.accept[Math.min(w.fa.d, F.days - 1)], pr = powerRank(w), pw = (c) => (4.5 - pr.indexOf(c)) / 9, out = [];
      Object.keys(w.fa.bids).forEach((id) => w.fa.bids[id].forEach((b) => { if (rng.chance(0.35)) { const s = P.round(T, b.s * (1.03 + rng.next() * 0.09)); if (fits(w,b.c,w.players[id],s)) b.s = s; } }));
      pool(w).forEach((p) => {
        const all = (w.fa.bids[p.id] || []).filter((b) => fits(w,b.c,p,b.s)&&faExternalAllowed(w,p,b.c) && list(w, b.c).length < T.roster.max).map((b) => ({ c: b.c, y: b.y, s: b.s, u: appeal(w, p, b.c, b, pw(b.c)) })), my = w.fa.mine[p.id]; if (my&&fits(w,w.me,p,my.s)&&faExternalAllowed(w,p,w.me)) all.push({ c: w.me, y: my.y, s: my.s, u: appeal(w, p, w.me, my, pw(w.me)) });
        if (!all.length) return; const b = all.sort((x, y) => y.u - x.u)[0]; if (b.u < need) { if (my) out.push({ p: p.id, n: p.name, wait: 1 }); return; }
        const from=p.from,grade=p.faGrade,wasFA=!!p.fa;
        if(!faExternalAllowed(w,p,b.c)||!fits(w,b.c,p,b.s)||list(w,b.c).length>=T.roster.max)return;
        if(wasFA)signFA(w,p,b.c,b.y,b.s);else join(w,p,b.c,b.y,b.s); delete w.fa.bids[p.id]; delete w.fa.mine[p.id]; out.push({ p: p.id, n: p.name, c: b.c, y: b.y, s: b.s, from, lost: !!my && b.c !== w.me });
        if (b.c !== from) push(w, (wasFA?'FA '+grade+'등급 ':'미계약 ') + p.name + (b.c === w.me ? ' 영입' : ' 이적')); if (b.c === w.me) w.auto.roster && arrange(w, w.me);
      });
      const big = out.filter((x) => x.c); if (big.length) note(w, 'fa', 'FA 계약 ' + big.length + '건', big.slice(0, 8).map((x) => x.n + ' ' + x.y + '년').join(', '), { fa: big.slice(0, 12).map((x) => ({ n: x.n, c: x.c, y: x.y, s: x.s })) });
      w.fa.d++; if (w.fa.d < F.days) bidding(w, rng); return out;
    }
    // 스토브리그를 끝내고 개막. 막히면 이유를 돌려준다
    function openSeason(w) {
      if (w.phase !== 'market') return '스토브리그가 아니에요'; use(w); const m = list(w, w.me); if (m.length > T.roster.max) return '보유 선수를 ' + T.roster.max + '명 이하로 줄여 주세요';
      const short = S.shortage(T, m); if (short) return short.replace('적어져요', '적어요').replace('없어져요', '없어요') + '. 이적시장에서 선수를 데려오거나 육성선수로 채워 주세요';
      while (w.fa.d < T.fa.days) marketDay(w); const rng = rngOf(w, 'season'); foreignCoach(w,w.me,rng); ids.forEach((c) => { if (c !== w.me) stock(w, c, rng); });
      pool(w).forEach((p,i)=>{if(p.fa&&p.from){const c=p.from;if(list(w,c).length<T.roster.max&&fits(w,c,p,P.yearly(T,p))){signFA(w,p,c,1,P.yearly(T,p));}else{p.club='';p.lv=2;}}else if(i>=40)delete w.players[p.id];}); delete w.fa; w.phase = 'season'; w.day = 0; w.seriesSchedule=SERIES_FORMAT; w.aiTradeCount=0; w.warned = 0; w.offers = []; w.talks = {};
      ids.forEach((c) => { Object.assign(w.clubs[c], { w: 0, l: 0, d: 0, rs: 0, ra: 0, ri: 0, form: [] }); list(w, c).forEach((p) => { p.lock = 0; p.fat = 0; }); if (c !== w.me || w.auto.roster) arrange(w, c); if (c !== w.me) staff(w, c); else { fill(w, c); fixStaff(w, c); } });
      if (w.auto.line) w.clubs[w.me].line = autoLine(w, w.me); w.goal = GOALS[powerRank(w).indexOf(w.me)]; w.res = [];
      note(w, 'goal', w.year + ' 시즌 구단 목표', (w.goal <= 2 ? '정규시즌 2위 이상' : w.goal <= 5 ? '가을야구 진출(' + w.goal + '위 이상)' : w.goal + '위 이상') + '. 시즌이 끝나면 구단 신뢰에 반영돼요.'); return '';
    }
    // 컴퓨터 구단: 예산·인원 초과 정리와 부족한 자리 채우기
    function trim(w, c) { let l = list(w, c).sort((a, b) => worth(a) - worth(b)); const G = {}; l.forEach((p) => { G[groupOf(p)] = (G[groupOf(p)] || 0) + 1; }); for (const p of l.slice()) { const g = groupOf(p); if (list(w, c).length <= 55 && payroll(w, c) <= w.clubs[c].budget) break; if (isForeign(p) || p.openingFixed || G[g] <= DEPTH[g] || p.inj && p.inj.d > 60) continue; if (list(w, c).length <= 33) break; G[g]--; p.from=p.club; p.club = ''; p.lv = 2; p.yr = 0; } }
    const worth = (p) => value(T, p) - p.sal / 40000;
    // 내 구단이 최소 인원을 못 채워 개막이 막히지 않게, 부족한 자리만 최저 연봉 육성선수로 채운다
    function emergency(w) { if (w.phase !== 'market') return []; use(w); const rng = rngOf(w, 'em'), got = [], R = T.roster, need = () => { const ok = list(w, w.me).filter((p) => !p.inj&&!p.foreignReturnDay); return !ok.some((p) => P.familiar(p, 'C')) ? 'C' : ok.filter((p) => p.isP && p.role === 'SP').length < 5 ? 'SP' : ok.filter((p) => p.isP).length < R.arms ? 'RP' : ok.filter((p) => !p.isP).length < 14 ? ['IF', 'OF'][got.length % 2] : list(w, w.me).length < R.min ? 'RP' : ''; };
      for (let i = 0, g; i < 30 && list(w, w.me).length < R.max && (g = need()); i++) { const p = trainee(w, w.me, rng, g); got.push(p.name); } if (got.length) push(w, '육성선수 등록: ' + got.join(', ')); return got; }
    // 시즌 중 포수가 모두 다치면 육성선수 포수를 바로 올린다. 자리가 없으면 컴퓨터 구단은 한 명을 내보내고, 내 구단은 알리기만 한다
    function needCatcher(w, rng) {
      ids.forEach((c) => {
        const l = list(w, c); if (l.some((p) => P.familiar(p, 'C') && !p.isP && !p.inj)) return;
        if (l.length >= T.roster.max) { if (c === w.me) { if (!w.mail.length || w.mail[0].t !== '뛸 포수가 없어요') note(w, 'hurt', '뛸 포수가 없어요', '보유 인원이 가득 찼어요. 한 명을 방출하면 육성선수 포수를 올려요.'); return; } const out = l.filter((p) => !p.inj && p.lv === 2).sort((a, b) => worth(a) - worth(b))[0]; if (!out) return; drop(w, c, out.id); out.from=out.club; out.club = ''; out.lv = 2; out.yr = 0; }
        const q = trainee(w, c, rng, 'C'); if (c === w.me) note(w, 'up', '육성선수 포수 등록', q.name + ' 선수를 급히 올렸어요. 뛸 수 있는 포수가 모두 다쳤어요.', { p: q.id });
        if (c !== w.me || w.auto.roster) fill(w, c); else if (l.filter((p) => p.lv === 1).length < T.roster.active) q.lv = 1;
      });
    }
    function trainee(w, c, rng, g) {
      const q = P.rookie(T, rng, 'd' + w.year + '_' + (w.nid++), new Set(Object.values(w.players).map((x) => x.name))), arm = g === 'SP' || g === 'RP';
      if (arm !== q.isP) { q.isP = arm; if (arm) { delete q.contact; delete q.power; delete q.speed; Object.assign(q, { control: 58, stuff: 58, velo: 142, ars: ['ff', 'sl'] }); } else { ['control', 'stuff', 'velo', 'stamina', 'ars', 'role'].forEach((k) => delete q[k]); Object.assign(q, { contact: 44, power: 42, speed: 50 }); } }
      if (arm) Object.assign(q, { pos: 'P', role: g, stamina: g === 'SP' ? 80 : 45 }); else q.pos = g === 'C' ? 'C' : g === 'IF' ? rng.pick(['2B', 'SS', '3B']) : rng.pick(['CF', 'LF', 'RF']);
      q.club = c; q.yr = 1; q.pot = Math.max(q.pot || 0, Math.round(ovr(T, q)) + 1); w.players[q.id] = q; return q;
    }
    // 코치에게 스토브리그 하루 맡기기: 필요한 자리에 입찰하고, 협상이 끝나면 빈자리를 미계약 선수와 육성선수로 채운다
    function coachMarket(w) {
      if (w.phase !== 'market') return []; use(w); foreignCoach(w,w.me,mk(w.seed+'|foreign-coach|'+w.year+'|'+w.fa.d)); const F = T.fa, need = F.accept[Math.min(w.fa.d, F.days - 1)];
      for (let i = 0; i < 20 && list(w, w.me).length > T.roster.max - (w.fa.d < F.days ? 2 : 0); i++) { const x = list(w, w.me).sort((a, b) => worth(a) - worth(b)).find((p) => !release(w, p.id)); if (!x) break; }
      if (w.fa.d < F.days) {
        pool(w).filter((p) => p.fa && !w.fa.mine[p.id]).map((p) => ({ p, k: wants(w, w.me, p) + (p.from === w.me ? 4 : 0) })).filter((x) => x.k > 0).sort((a, b) => b.k - a.k).forEach(({ p }) => { const best = Math.max(0, ...(w.fa.bids[p.id] || []).map((b) => b.s)), s = Math.min(P.market(T, p) * 1.2, Math.max(P.market(T, p) * (need - (p.from === w.me ? F.loyal : 0)), best * 1.03)); bid(w, p.id, P.maxYears(T, p), Math.max(T.money.min, P.round(T, s))); });
        return marketDay(w);
      }
      const G = {}; list(w, w.me).forEach((p) => { G[groupOf(p)] = (G[groupOf(p)] || 0) + 1; });
      pool(w).forEach((p) => { const g = groupOf(p); if ((G[g] || 0) < DEPTH[g] + 1 && !sign(w, p.id)) G[g] = (G[g] || 0) + 1; }); emergency(w); return [];
    }
    function stock(w, c, rng) {
      for (let i = 0; i < 20; i++) { const l = list(w, c), G = {}; l.forEach((p) => { G[groupOf(p)] = (G[groupOf(p)] || 0) + 1; }); const g = Object.keys(DEPTH).find((k) => (G[k] || 0) < DEPTH[k]); if (!g && (l.length >= 53 || payroll(w,c)+T.money.min>w.clubs[c].budget)) break;
        const p = pool(w).find((x) => !x.fa && (!x.from || x.from===c) && (!g || groupOf(x) === g)); if (p) { join(w, p, c, 1, Math.min(P.market(T, p), Math.max(T.money.min, Math.round((w.clubs[c].budget - payroll(w, c)) / 100) * 100))); continue; }
        trainee(w, c, rng, g || 'RP'); }
    }
    function sign(w, id) {   // 시즌 중 미계약 선수 영입: 올해 끝까지 1년
      const p=w.players[id]; if(!canSign(w)||!p||p.club||isForeign(p)||!p.fa&&p.from&&p.from!==w.me)return '지금은 영입할 수 없어요';const reason=faExternalReason(w,p,w.me);if(reason)return reason; const s=signCost(w,p);if(!fits(w,w.me,p,s))return '국내 연봉 상위 40인 상한을 초과해요';if(list(w,w.me).length>=T.roster.max)return '보유 선수가 '+T.roster.max+'명이에요. 한 명을 먼저 정리해 주세요'; const grade=p.faGrade; if(p.fa){signFA(w,p,w.me,1,s);push(w,'FA '+grade+'등급 '+p.name+' 영입');}else{join(w,p,w.me,1,s);push(w,p.name+' 영입(미계약)');}return '';
    }
    const canSign = (w) => w.phase === 'season' || w.phase === 'market' && w.fa.d >= T.fa.days;
    const signCost = (w,p) => P.round(T,P.market(T,p)*(p.fa?1:T.fa.waiverMul));
    function release(w, id) {
      const p = w.players[id]; if (!p || p.club !== w.me || !['season', 'market'].includes(w.phase)) return '지금은 방출할 수 없어요'; if(isForeign(p))return foreignCut(w,w.me,id); const why = S.shortage(T, list(w, w.me).filter((x) => x !== p)); if (why) return why;
      w.clubs[w.me].dead += p.sal; delete p.train;delete p.positionTrain;delete p.pitchTrain; p.from=p.club; p.club = ''; p.lv = 2; p.yr = 0; delete p.fa; drop(w, w.me, id); push(w, p.name + ' 방출'); return '';
    }
    function drop(w, c, id) { const k = w.clubs[c]; k.rot = k.rot.filter((x) => x !== id); k.su = k.su.filter((x) => x !== id); if (k.cl === id) k.cl = null; if (k.next === id) delete k.next; k.line = k.line.filter((x) => x.id !== id); }
    function level(w, id, lv) {   // 1·2군 이동
      const p = w.players[id]; if (!p || p.club !== w.me) return '우리 선수가 아니에요'; if (p.lv === lv) return '';
      if (lv === 1) { if(p.foreignReturnDay)return '외국인 재활 등록 최소 6주가 지나야 해요'; if (p.inj) return '부상이 낫지 않았어요'; if (p.lock > 0) return '2군으로 내려간 지 10일이 지나야 올릴 수 있어요 (' + p.lock + '일 남음)'; if (list(w, w.me).filter((x) => x.lv === 1).length >= T.roster.active) return '1군은 ' + T.roster.active + '명까지예요. 먼저 한 명을 내려 주세요'; p.lv = 1; }
      else { p.lv = 2; if (S.shortage(T, list(w, w.me).filter((x) => x.lv === 1).concat(Array(30).fill({ inj: 1 })))) { p.lv = 1; return '1군에 필요한 최소 인원이 모자라요'; } if (w.phase === 'season') p.lock = T.roster.recall; drop(w, w.me, id); }
      w.auto.roster = false; return '';
    }
    function early(w, id) { const p = w.players[id]; if (!p || p.club !== w.me || !S.canEarly(T, p)) return '아직 복귀시킬 수 없어요'; p.soft = p.inj.d + 5; delete p.inj; p.fat = 0; p.lock = 0; push(w, p.name + ' 조기 복귀'); return ''; }

    // ---- 이적: 트레이드 ----
    function needMul(w, c, p, without) { const g = groupOf(p), have = list(w, c).filter((x) => groupOf(x) === g && !without.includes(x.id)).map((x) => ovr(T, x)).sort((a, b) => b - a), n = DEPTH[g], o1 = ovr(T, p); return have.length < n || o1 > have[Math.floor(n / 2)] ? T.value.need : o1 > have[n - 1] ? 1 : T.value.glut; }
    function tradeCheck(w, c, give, get0) {   // 규칙 검사(가치와 상관없이 불가능한 이유)
      if (!canTrade(w)) return '트레이드 기간이 아니에요'; if (!w.clubs[c] || c === w.me) return '상대 구단을 골라 주세요'; if (!give.length || !get0.length) return '주고받을 선수를 골라 주세요'; if (give.length > T.trade.max || get0.length > T.trade.max) return '한 번에 ' + T.trade.max + '명까지예요';
      const A = give.map((id) => w.players[id]), B = get0.map((id) => w.players[id]); if (new Set(give.concat(get0)).size !== give.length + get0.length || A.some((p) => !p || p.club !== w.me) || B.some((p) => !p || p.club !== c)) return '선수 명단이 바뀌었어요';
      if(A.concat(B).some(isForeign))return '외국인 계약은 별도 시장에서 처리해 주세요';
      const sum = (l) => l.reduce((s, p) => s + p.sal, 0), mineAfter = list(w, w.me).filter((p) => !A.includes(p)).concat(B), their = list(w, c).filter((p) => !B.includes(p)).concat(A);
      if (mineAfter.length > T.roster.max) return '보유 선수가 ' + T.roster.max + '명을 넘어요'; const why = S.shortage(T, mineAfter); if (why) return why; if (capSum(w,mineAfter.concat(proposals(w,w.me)))>Math.max(limit(w,w.me),projected(w,w.me))) return '국내 연봉 상위 40인 상한을 초과해요';
      if (their.length > T.roster.max || S.shortage(T, their)) return '상대 구단의 선수단 구성이 맞지 않아요'; if (capSum(w,their)>Math.max(limit(w,c),payroll(w,c))) return '상대 구단의 국내 연봉 상위 40인 상한을 초과해요'; return '';
    }
    function tradeValue(w, c, give, get0) { const v = (l, other, k) => P.bundle(T, l.map((id) => value(T, w.players[id]) * (k ? needMul(w, c, w.players[id], other) : 1))), own = (l) => l.map((id) => value(T, w.players[id])).reduce((a, b) => a + b, 0); return { in: v(give, get0, true), out: own(get0) * T.value.margin }; }
    function propose(w, c, give, get0) {
      const why = tradeCheck(w, c, give, get0), t = w.talks[c] || (w.talks[c] = { n: 0 }); if (t.until && t.until > w.day) return { ok: false, msg: '상대 구단이 협상을 멈췄어요. ' + (t.until - w.day) + '일 뒤에 다시 연락할 수 있어요', stop: 1 }; if (why) return { ok: false, msg: why, rule: 1 };
      const v = tradeValue(w, c, give, get0), r = v.in / v.out; if (r >= 1) { swap(w, c, give, get0); return { ok: true, msg: '트레이드가 성사됐어요' }; }
      t.n++; if (t.n >= T.trade.patience) { t.n = 0; if (w.phase === 'season') t.until = w.day + T.trade.freeze; }
      if (r >= 0.72 && give.length < T.trade.max) { const add = list(w, w.me).filter((p) => !give.includes(p.id)).map((p) => ({ p, r: tradeValue(w, c, give.concat(p.id), get0).in / v.out })).filter((x) => x.r >= 1).sort((a, b) => a.r - b.r).find((x) => !tradeCheck(w, c, give.concat(x.p.id), get0)); if (add) return { ok: false, msg: add.p.name + ' 선수를 더 주면 받아들이겠대요', add: add.p.id, r }; }
      return { ok: false, r, msg: r >= 0.85 ? '조금 모자란다는 답이 왔어요' : r >= 0.5 ? '우리가 내준 선수로는 부족하대요' : '협상할 생각이 없다고 해요', stop: t.until > w.day ? 1 : 0 };
    }
    function swap(w, c, give, get0) {
      const A = give.map((id) => w.players[id]), B = get0.map((id) => w.players[id]); A.forEach((p) => { p.lastDomesticMove=w.year;delete p.train;delete p.positionTrain;delete p.pitchTrain; drop(w, w.me, p.id); p.club = c; p.lv = p.inj ? 2 : 1; p.lock = 0; }); B.forEach((p) => { p.lastDomesticMove=w.year;delete p.train;delete p.positionTrain;delete p.pitchTrain; drop(w, c, p.id); p.club = w.me; p.lv = 2; p.lock = 0; });
      arrange(w, c); staff(w, c); if (w.auto.roster) arrange(w, w.me); else B.forEach((p) => { if (!p.inj && list(w, w.me).filter((x) => x.lv === 1).length < T.roster.active) p.lv = 1; }); fill(w, w.me); fixStaff(w, w.me); if (w.auto.line) w.clubs[w.me].line = autoLine(w, w.me);
      w.offers = w.offers.filter((x) => !x.get.concat(x.give).some((id) => give.includes(id) || get0.includes(id))); if (w.fa) Object.keys(w.fa.mine).forEach((id) => { if (w.players[id].club) delete w.fa.mine[id]; });
      push(w, '트레이드: ' + A.map((p) => p.name).join(', ') + ' ↔ ' + B.map((p) => p.name).join(', ')); note(w, 'trade', '트레이드 성사', B.map((p) => p.name).join(', ') + ' 합류, ' + A.map((p) => p.name).join(', ') + ' 이적');
    }
    function offer(w, rng) {   // 상대 구단이 먼저 내는 제안: 우리 주전급 한 명을 원하고 비슷한 가치의 선수를 내민다
      const c = rng.pick(ids.filter((x) => x !== w.me)), want = list(w, w.me).filter((p) => !isForeign(p) && !p.inj && ovr(T, p) >= 52 && needMul(w, c, p, []) >= T.value.need); if (!want.length) return; const p = rng.pick(want), v = value(T, p) * T.value.need;
      const cand = list(w, c).filter((x) => !x.inj && !tradeCheck(w, c, [p.id], [x.id])).map((x) => ({ x, r: value(T, x) / v })).filter((x) => x.r >= 0.82 && x.r <= 1.06).sort((a, b) => needMul(w, w.me, b.x, [p.id]) - needMul(w, w.me, a.x, [p.id]) || b.r - a.r)[0]; if (!cand) return;
      w.offers.push({ id: w.nid++, c, give: [cand.x.id], get: [p.id], until: w.day + 7 }); note(w, 'offer', '트레이드 제안 도착', p.name + ' 선수를 원하는 구단이 있어요. 이적시장의 제안함에서 확인하세요.', { c });
    }
    function answer(w, id, yes) { const i = w.offers.findIndex((x) => x.id === id); if (i < 0) return '이미 끝난 제안이에요'; const x = w.offers[i]; if (yes) { const why = tradeCheck(w, x.c, x.get, x.give); if (why) return why; swap(w, x.c, x.get, x.give); } w.offers = w.offers.filter((y) => y.id !== id); return ''; }
    function rivalTrades(w, rng) {   // 다른 구단끼리의 트레이드
      if((w.aiTradeCount||0)>=3||!rng.chance(T.trade.aiPerSeason/100/4))return; const [a, b] = rng.shuffle(ids.filter((c) => c !== w.me)), A = list(w, a).filter((p) => !isForeign(p) && !p.inj && ovr(T, p) > 50 && needMul(w, b, p, []) >= 1.1), B = list(w, b).filter((p) => !isForeign(p) && !p.inj && ovr(T, p) > 50 && needMul(w, a, p, []) >= 1.1);
      for (const p of rng.shuffle(A)) { const q = B.find((x) => Math.abs(value(T, x) / value(T, p) - 1) < 0.12 && groupOf(x) !== groupOf(p)); if (!q) continue; const la = list(w, a).filter((x) => x !== p).concat(q), lb = list(w, b).filter((x) => x !== q).concat(p); if (S.shortage(T, la) || S.shortage(T, lb)||capSum(w,la)>Math.max(limit(w,a),payroll(w,a))||capSum(w,lb)>Math.max(limit(w,b),payroll(w,b))) return; delete p.train;delete p.positionTrain;delete p.pitchTrain; delete q.train;delete q.positionTrain;delete q.pitchTrain; drop(w, a, p.id); drop(w, b, q.id); p.club = b; q.club = a; [p, q].forEach((x) => { x.lv = 1; }); [a, b].forEach((c) => { arrange(w, c); staff(w, c); }); w.aiTradeCount=(w.aiTradeCount||0)+1;p.lastDomesticMove=w.year;q.lastDomesticMove=w.year;push(w,'트레이드: '+p.name+' ↔ '+q.name);note(w, 'rival', '타 구단 트레이드', p.name + ' ↔ ' + q.name, { a, b2: b }); return; }
    }

    return { T, ids, STAGE, use, create, list, payroll, room, reserved, cap, power, powerRank, value: (p) => value(T, p), ovr: (p) => ovr(T, p), market: (p) => P.market(T, p), maxYears: (p) => P.maxYears(T, p), dateText, dateAt, seasonDateAt, seriesInfo, canTrade, games, mine, sched, bats, arms, autoLine, arrange, staff, fixStaff, fill, starter, lineFor, team, startMatch, openMatch, matchSeed, playDay, table, leaders, closeYear, jobs, takeJob, board, draftPick, draftAuto, pool, rivals, bid, unbid, chance, marketDay, openSeason, sign, signCost, canSign, emergency, coachMarket, release, level, early, tradeCheck, tradeValue, propose, answer, offer, groupOf, trainingInfo, trainingOptions, setTraining, trainingGroups, setTrainingGroup, match: mx, OPS, ERA, AVG, S, P, isGone, isForeign, foreignQuota, foreignCandidates, foreignRenew, foreignCut, foreignSign, foreignRefresh, foreignRefreshInfo, setForeignRefreshLimit, foreignCoach, secondDraft, faGrade, faTerms, faExternalReason, faProtection, setFaProtection, capInfo, bidFits, bidDelta, marketFunds };
  }
  return { make, STAGE, makeSeriesSchedule, seriesCalendar };
});

/* 감독모드 core — 저장값 검증. 크기·깊이·금지 키는 career/core/save.js의 clean이 막고, 여기서는 아는 필드만 새 객체로 옮긴다. */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('../../career/core/save.js') : root.CareerCore.save, node ? require('./players.js') : root.ManagerCore.players);
  if (node) module.exports = api; else root.ManagerCore.save = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Base, P) {
  'use strict';
  const PHASES = ['market', 'season', 'post', 'review', 'draft', 'fired'], BAT = ['g', 'pa', 'ab', 'h', 'd2', 'd3', 'hr', 'rbi', 'r', 'sb', 'cs', 'bb', 'hbp', 'sf', 'sh', 'so', 'gidp'], PIT = ['g', 'gs', 'outs', 'w', 'l', 'sv', 'hld', 'er', 'so', 'bb', 'hbp', 'h', 'hr', 'pc', 'tbf'];
  const fail = (m) => { throw new Error(m); };
  const num = (v, a, b, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d === undefined ? fail('number') : d);
  const int = (v, a, b, d) => Math.round(num(v, a, b, d));
  const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const pick = (o, keys) => { const r = {}; if (o && typeof o === 'object') keys.forEach((k) => { if (typeof o[k] === 'number' && o[k] > 0) r[k] = Math.min(20000, Math.round(o[k])); }); return r; };
  const arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);

  function player(x, id, clubs, T) {
    const isP = x.isP === true, p = { id, name: text(x.name, 20) || fail('name'), club: clubs.has(x.club) ? x.club : '', isP, hand: ['L', 'R', 'S'].includes(x.hand) ? x.hand : 'R', age: int(x.age, 16, 50), pot: int(x.pot, 1, 99), sal: int(x.sal, 0, 1e6), yr: int(x.yr, 0, 9), lv: x.lv === 1 ? 1 : 2, fat: num(x.fat, 0, 100, 0) };
    if(['ordinary','asia'].includes(x.foreignCategory)){p.foreignCategory=x.foreignCategory;p.foreignStatus=['active','candidate','released','priorRelease','temporaryExpired','temporary'].includes(x.foreignStatus)?x.foreignStatus:'active';p.foreignStartYear=int(x.foreignStartYear,1980,2300,2026);p.foreignYears=int(x.foreignYears,0,30,1);p.foreignUSD=int(x.foreignUSD,0,6000000,0);if(x.foreignGenerated===true){p.foreignGenerated=true;p.fullName=text(x.fullName,40);p.foreignNation=['US','DO','JP','TW','AU'].includes(x.foreignNation)?x.foreignNation:'';if(['NPB','CPBL','ABL'].includes(x.asiaLeague))p.asiaLeague=x.asiaLeague;}if(typeof x.foreignTempFor==='string'&&/^[a-z0-9_]{1,24}$/i.test(x.foreignTempFor))p.foreignTempFor=x.foreignTempFor;if(x.foreignReturnDay)p.foreignReturnDay=int(x.foreignReturnDay,0,300);}
    if(Number.isFinite(x.service))p.service=int(x.service,0,35);if(x.college===true)p.college=true;if(x.generatedReserve===true)p.generatedReserve=true;if(x.openingFixed)p.openingFixed=1;
    if(x.draftYear===2027&&Number.isInteger(x.draftPick)&&x.draftPick>=1&&x.draftPick<=110&&id==='draft27_'+x.draftPick&&clubs.has(x.draftClub)){
      p.draftYear=2027;p.draftPick=x.draftPick;p.draftRound=int(x.draftRound,1,11);p.draftClub=x.draftClub;p.draftSchool=text(x.draftSchool,60);if(x.returningPro===true)p.returningPro=true;
    }
    ['faFirstGrade','faGrade'].forEach(k=>{if(['A','B','C'].includes(x[k]))p[k]=x[k];});
    ['faCount','lastFAService'].forEach(k=>{if(Number.isFinite(x[k]))p[k]=int(x[k],0,35);});if(Number.isFinite(x.faOldSalary))p.faOldSalary=int(x.faOldSalary,0,1e6);['faSignedYear','faCompYear','secondDraftSignedYear','lastDomesticMove'].forEach(k=>{if(x[k])p[k]=int(x[k],2000,2300);});
    if(Array.isArray(x.salaryHistory))p.salaryHistory=arr(x.salaryHistory,3).filter(Number.isFinite).map(v=>int(v,0,1e6));
    if(x.secondDuty&&typeof x.secondDuty==='object'&&[30,50].includes(x.secondDuty.days))p.secondDuty={year:int(x.secondDuty.year,2000,2300),days:x.secondDuty.days,registered:int(x.secondDuty.registered,0,50,0)};
    if (isP) Object.assign(p, { pos: 'P', role: x.role === 'SP' ? 'SP' : 'RP', control: num(x.control, 1, 99), stuff: num(x.stuff, 1, 99), velo: num(x.velo, 110, 170), stamina: num(x.stamina, 1, 100), ars: arr(x.ars, 8).filter((a) => /^[a-z]{2}$/.test(a)) });
    else Object.assign(p, { pos: P.FIELD.includes(x.pos) ? x.pos : fail('pos'), contact: num(x.contact, 1, 99), power: num(x.power, 1, 99), speed: num(x.speed, 1, 99) });
    if(isP&&Number.isFinite(x.pitchBaseVelo))p.pitchBaseVelo=num(x.pitchBaseVelo,110,170);
    if(isP&&Array.isArray(x.pitchRepertoire)){
      const rows=P.safePitchRows(x.pitchRepertoire);
      if(rows.length){
        p.pitchRepertoire=rows;
        const j=x.pitchInjury;
        if(j&&typeof j==='object'&&typeof j.n==='string'&&rows.length>1&&rows.some(r=>r.n===j.n)&&Number.isFinite(j.d)&&j.d>0&&Number.isFinite(j.m)&&j.m>=j.d){
          p.pitchInjury={n:j.n,d:int(j.d,1,400),m:int(j.m,1,400)};
        }
        P.syncPitch(p);
      }
    }
    if (!isP) { const a = [...new Set(arr(x.trainedPositions, 8).filter((pos) => P.FIELD.includes(pos) && pos !== p.pos))]; if (a.length) { p.trainedPositions = a; p.positions = [p.pos].concat(a); } }
    // The source-card link is optional for legacy saves; it is validated
    // again against the stable source map by world.use. Never trust a
    // serialized runningModel supplied by local/imported save data.
    if(typeof x.rankCardKey==='string'&&x.rankCardKey.length<=200){
      try{const key=JSON.parse(x.rankCardKey);if(Array.isArray(key)&&key.length===3&&key.every(v=>typeof v==='string')&&key[2]===(isP?'P':'B'))p.rankCardKey=x.rankCardKey;}catch{}
    }
    P.statProfile.save(x.statProfile,p);
    const validStats=(isP?['control','stuff','velo','stamina']:['contact','power','speed']).concat(P.statProfile.keys(p));
    function readPlan(tr){
      if(!tr||typeof tr!=='object'||tr.club!==p.club||!clubs.has(tr.club)||!(tr.kind==='stat'&&validStats.includes(tr.target)||tr.kind==='position'&&!isP&&P.FIELD.includes(tr.target)&&tr.target!==p.pos))return null;
      const goal=tr.kind==='stat'?T.training.statDays:int(tr.goal,T.training.position.base,65,T.training.position.base),done=tr.kind==='position'&&(p.trainedPositions||[]).includes(tr.target);
      const out={club:tr.club,kind:tr.kind,target:tr.target,goal,days:done?goal:int(tr.days,0,goal-1,0)};
      if(done)out.done=1;if(tr.kind==='stat'&&tr.leader===true)out.leader=true;out.sessions=int(tr.sessions,out.days,100000,out.days);out.cycles=tr.kind==='stat'?int(tr.cycles,0,100000,0):0;return out;
    }
    const tr=readPlan(x.train),pt=readPlan(x.positionTrain);
    if(tr)p.train=tr;
    if(pt&&pt.kind==='position'&&(!tr||tr.kind!=='position'))p.positionTrain=pt;
    if(isP&&x.pitchTrain&&typeof x.pitchTrain==='object'){
      const t=x.pitchTrain,G=P.pitchGrade(),kind=t.kind,target=G.id(t.target),D=T.pitchDevelopment;
      if(t.club===p.club&&clubs.has(t.club)&&['pitch-add','pitch-up'].includes(kind)&&target&&target===t.target&&D&&!(kind==='pitch-add'&&!P.learnPitches.includes(target))){
        const row=(p.pitchRepertoire||[]).find(r=>G.id(r.n)===target),valid=kind==='pitch-add'?!row||t.done===1:!!row;
        if(valid){
          const goal=kind==='pitch-add'?D.addDays:int(t.goal,Math.min(...Object.values(D.upgradeDays)),Math.max(...Object.values(D.upgradeDays)),D.upgradeDays[row?.g]||D.upgradeDays.C),done=t.done===1&&!!row;
          p.pitchTrain={club:t.club,kind,target,goal,days:done?goal:int(t.days,0,goal-1,0),sessions:int(t.sessions,0,100000,0),cycles:int(t.cycles,0,100000,0)};
          if(done)p.pitchTrain.done=1;if(t.leader===true)p.pitchTrain.leader=true;
        }
      }
    }
    if (x.dev && typeof x.dev === 'object') { const d=x.dev, gain=int(d.gain,0,T.training.maxGain,0); p.dev = { y:int(d.y,2000,2300,2000), gain, passive:int(d.passive,0,Math.min(gain,T.training.maxPassive),0), xp:num(d.xp,0,T.training.passiveXP,0), last:text(d.last,100) }; }
    if (x.inj && typeof x.inj === 'object') p.inj = { n: text(x.inj.n, 30), d: int(x.inj.d, 1, 400), m: int(x.inj.m, 1, 400) };
    ['pain', 'soft', 'lock', 'out', 'fa'].forEach((k) => { if (typeof x[k] === 'number' && x[k] > 0) p[k] = int(x[k], 0, 60); });
    if (clubs.has(x.from)) p.from = x.from;
    if (x.b && !isP) p.b = pick(x.b, BAT); if (x.q && isP) p.q = pick(x.q, PIT);
    const h = arr(x.hist, 8).filter((l) => l && typeof l === 'object').map((l) => { const r = { y: int(l.y, 1980, 2300), c: clubs.has(l.c) ? l.c : '', o: int(l.o, 0, 120, 0) }; (isP ? ['g', 'outs', 'w', 'l', 'sv', 'hld', 'so', 'er'] : ['g', 'avg', 'ops', 'hr', 'rbi', 'sb']).forEach((k) => { r[k] = num(l[k], 0, 5000, 0); }); return r; });
    if (h.length) p.hist = h; return p;
  }
  function world(x, api) {
    const T = api.T, clubs = new Set(api.ids), idOk = (s) => typeof s === 'string' && /^[a-z0-9_]{1,24}$/i.test(s);
    if (x.v !== 1 || !clubs.has(x.me) || !PHASES.includes(x.phase)) fail('shape');
    const w = { v: 1, seed: text(x.seed, 40), n: int(x.n, 0, 1e9), year: int(x.year, 2000, 2300), phase: x.phase, day: int(x.day, 0, 200), me: x.me, clubs: {}, players: {}, trust: int(x.trust, 0, 100), nid: int(x.nid, 1, 1e9), pn: int(x.pn, 0, 99, 0), warned: x.warned ? 1 : 0, goal: int(x.goal, 1, 10, 5), auto: { line: !x.auto || x.auto.line !== false, roster: !x.auto || x.auto.roster !== false } };
    w.scoutLevel=['full','partial','mostly','hidden'].includes(x.scoutLevel)?x.scoutLevel:'full';w.foreignRefreshLimit=x.foreignRefreshLimit===true;
    if(x.seriesSchedule===1)w.seriesSchedule=1; // absent means the original in-progress schedule
    if (!x.players || typeof x.players !== 'object') fail('players');
    Object.keys(x.players).forEach((id) => { if (!idOk(id)) fail('id'); w.players[id] = player(x.players[id], id, clubs, T); });
    const leaders=new Set();
    Object.values(w.players).forEach(p=>{for(const t of [p.train,p.pitchTrain])if(t?.leader){const key=p.club+'|'+t.kind+'|'+t.target;if(!['stat','pitch-add','pitch-up'].includes(t.kind)||p.club!==w.me||leaders.has(key))delete t.leader;else leaders.add(key);}});
    const has = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(w.players, id), of = (c, isP) => (id) => has(id) && w.players[id].club === c && w.players[id].isP === isP, uniq = (l) => l.filter((v, i) => l.indexOf(v) === i);
    api.ids.forEach((c) => {
      const k = x.clubs && x.clubs[c] || fail('club'), arm = of(c, true), bat = of(c, false), pos = new Set(), seen = new Set();
      const line = arr(k.line, 9).filter((l) => l && bat(l.id) && P.POS.includes(l.pos) && !pos.has(l.pos) && !seen.has(l.id) && (pos.add(l.pos), seen.add(l.id))).map((l) => ({ id: l.id, pos: l.pos }));
      w.clubs[c] = { id: c, w: int(k.w, 0, 200), l: int(k.l, 0, 200), d: int(k.d, 0, 200), rs: int(k.rs, 0, 9999), ra: int(k.ra, 0, 9999), ri: int(k.ri, 0, 9, 0), rot: uniq(arr(k.rot, 6).filter(arm)), cl: arm(k.cl) ? k.cl : null, su: uniq(arr(k.su, 2).filter(arm)), line, form: arr(k.form, 10).filter((f) => ['W', 'L', 'D'].includes(f)), dead: int(k.dead, 0, 1e7, 0), budget: int(k.budget, 0, 1e8) };
      if (arm(k.next)) w.clubs[c].next = k.next;
      ['foreignOrdinary','foreignAsia','foreignSerial','foreignSpent','foreignBonus','faExternal','faLimit','marketPaid','marketReceived'].forEach(v=>{if(Number.isFinite(k[v]))w.clubs[c][v]=int(k[v],0,v==='foreignOrdinary'?2:v==='foreignAsia'?1:['faExternal','faLimit'].includes(v)?4:1e8);});
      // Save each list's actual refresh ordinal. Legacy saves shared one ordinal.
      ['foreignOrdinarySerial','foreignAsiaSerial'].forEach(v=>{w.clubs[c][v]=int(k[v],0,1e8,w.clubs[c].foreignSerial||0);});
      const n = Object.values(w.players).filter((p) => p.club === c).length; if (n < 15 || n > T.roster.max) fail('roster');
    });
    if(x.foreignRules)w.foreignRules=1;if(x.reserveSeeded)w.reserveSeeded=1;if(Number.isFinite(x.aiTradeCount))w.aiTradeCount=int(x.aiTradeCount,0,3);if(x.secondDraftYear)w.secondDraftYear=int(x.secondDraftYear,2000,2300);
    w.mail = arr(x.mail, 40).filter((m) => m && typeof m === 'object').map((m) => { const r = { id: int(m.id, 0, 1e9), y: int(m.y, 2000, 2300), d: text(m.d, 20), k: text(m.k, 10), t: text(m.t, 60), b: text(m.b, 400) }; if (m.r) r.r = 1; if (has(m.p)) r.p = m.p; ['a', 'b2', 'c'].forEach((q) => { if (clubs.has(m[q])) r[q] = m[q]; }); if (Array.isArray(m.fa)) r.fa = m.fa.slice(0, 12).filter((f) => f && clubs.has(f.c)).map((f) => ({ n: text(f.n, 20), c: f.c, y: int(f.y, 1, 9), s: int(f.s, 0, 1e6) })); return r; });
    w.moves = arr(x.moves, 60).filter((m) => m && typeof m === 'object').map((m) => ({ y: int(m.y, 2000, 2300), d: text(m.d, 20), t: text(m.t, 160) }));
    w.hist = arr(x.hist, 100).filter((h) => h && clubs.has(h.c)).map((h) => ({ y: int(h.y, 2000, 2300), c: h.c, rank: int(h.rank, 1, 10), w: int(h.w, 0, 200), l: int(h.l, 0, 200), d: int(h.d, 0, 200), res: text(h.res, 30), goal: int(h.goal, 1, 10, 5) }));
    w.champs = arr(x.champs, 100).filter((h) => h && clubs.has(h.c)).map((h) => ({ y: int(h.y, 2000, 2300), c: h.c }));
    w.offers = arr(x.offers, 10).filter((f) => f && clubs.has(f.c) && arr(f.give, 3).length && arr(f.get, 3).length && arr(f.give, 3).concat(arr(f.get, 3)).every(has)).map((f) => ({ id: int(f.id, 0, 1e9), c: f.c, give: arr(f.give, 3), get: arr(f.get, 3), until: int(f.until, 0, 400) }));
    w.talks = {}; api.ids.forEach((c) => { const t = x.talks && x.talks[c]; if (t && typeof t === 'object') { w.talks[c] = { n: int(t.n, 0, 9, 0) }; if (t.until) w.talks[c].until = int(t.until, 0, 400); } });
    w.res = arr(x.res, 5).filter((g) => g && clubs.has(g.h) && clubs.has(g.a)).map((g) => Object.assign({ h: g.h, a: g.a, hs: int(g.hs, 0, 99), as: int(g.as, 0, 99), inn: int(g.inn, 1, 40, 9) }, g.k && api.STAGE[g.k] ? { k: g.k, n: int(g.n, 1, 9) } : {}));
    ['prev', 'final'].forEach((k) => { if (Array.isArray(x[k])) { const l = uniq(x[k].filter((c) => clubs.has(c))); if (l.length === 10) w[k] = l; } });
    if (w.phase === 'market') { const f = x.fa || fail('fa'); w.fa = { d: int(f.d, 0, 9), mine: {}, bids: {}, limit:int(f.limit,1,4,3) }; Object.keys(f.mine || {}).forEach((id) => { if (has(id) && !w.players[id].club) w.fa.mine[id] = { y: int(f.mine[id].y, 1, 6), s: int(f.mine[id].s, T.money.min, 1e6) }; }); Object.keys(f.bids || {}).forEach((id) => { if (has(id) && !w.players[id].club) w.fa.bids[id] = arr(f.bids[id], 5).filter((b) => b && clubs.has(b.c)).map((b) => ({ c: b.c, y: int(b.y, 1, 6), s: int(b.s, T.money.min, 1e6) })); }); if(f.protected&&typeof f.protected==='object'){w.fa.protected={};['A','B'].forEach(g=>{if(Array.isArray(f.protected[g]))w.fa.protected[g]=uniq(arr(f.protected[g],g==='A'?20:25).filter(id=>has(id)&&w.players[id].club===w.me));});} }
    if (w.phase === 'draft') { const d = x.draft || fail('draft'); w.draft = { at: int(d.at, 0, 39), order: arr(d.order, 40).filter((c) => clubs.has(c)), pool: arr(d.pool, 60).map((p) => (idOk(p && p.id) ? player(p, p.id, clubs, T) : fail('pool'))), picks: arr(d.picks, 40).filter((p) => p && clubs.has(p.c)).map((p) => ({ c: p.c, n: text(p.n, 20), id: text(p.id, 24) })) }; if (w.draft.order.length !== T.draft.rounds * 10 || w.draft.order[w.draft.at] !== w.me || w.draft.pool.length < 40 - w.draft.at) fail('draft'); }
    if (['post', 'review'].includes(w.phase)) {
      const s = x.post || fail('post'); if (!w.final) fail('final');
      const idx = (v) => (v === null ? null : int(v, 0, 4)); w.post = { seeds: arr(s.seeds, 5).filter((c) => clubs.has(c)), champ: clubs.has(s.champ) ? s.champ : null, series: arr(s.series, 4).map((r, i) => ({ k: r && ['WC', 'SPO', 'PO', 'KS'][i] === r.k ? r.k : fail('series'), hi: idx(r.hi), lo: idx(r.lo), w: [int(r.w[0], 0, 4), int(r.w[1], 0, 4)], games: arr(r.games, 7).map((g) => ({ n: int(g.n, 1, 7), home: clubs.has(g.home) ? g.home : fail('g'), away: clubs.has(g.away) ? g.away : fail('g'), hs: int(g.hs, 0, 99), as: int(g.as, 0, 99) })), done: r.done === true, winner: idx(r.winner) })) };
      if (w.post.seeds.length !== 5 || w.post.series.length !== 4 || w.phase === 'post' && w.post.champ || w.phase === 'review' && !w.post.champ) fail('post');
    }
    if (w.phase === 'review') { const r = x.review || fail('review'); w.review = { rank: int(r.rank, 1, 10), goal: int(r.goal, 1, 10), res: text(r.res, 30), champ: clubs.has(r.champ) ? r.champ : fail('champ'), trust: int(r.trust, 0, 100), was: int(r.was, 0, 100), titles: arr(r.titles, 10).filter((t) => t && clubs.has(t.c)).map((t) => ({ t: text(t.t, 10), k: text(t.k, 5), id: text(t.id, 24), n: text(t.n, 20), c: t.c, v: num(t.v, 0, 5000) })), mine: arr(r.mine, 60).filter(has) }; }
    if (w.phase === 'season' && w.day >= 144) fail('day');
    return w;
  }
  // 진행 중인 경기: 두 팀 선수와 기록만 확인하고 옮긴다
  function match(x, w, api) {
    const has = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(w.players, id), id = (v) => (has(v) ? v : fail('mid')), g = api.mine(w); if (!g || x.v !== 1 || arr(x.t, 2).length !== 2) fail('match');
    const m = { v: 1, seed: text(x.seed, 80), n: int(x.n, 0, 5000), post: x.post === true, inn: int(x.inn, 1, 40), half: x.half ? 1 : 0, outs: int(x.outs, 0, 2), score: [int(x.score[0], 0, 99), int(x.score[1], 0, 99)], hits: [int(x.hits[0], 0, 99), int(x.hits[1], 0, 99)], err: [0, 1].map((s) => int((x.err || [])[s], 0, 99, 0)), eo: int(x.eo, 0, 30, 0), runs: [0, 1].map((s) => arr(x.runs[s], 40).map((v) => int(v, 0, 60, 0))), done: x.done === true, last: x.last && has(x.last.charge) ? { charge: x.last.charge } : null, b: {}, q: {}, log: [] };
    m.bases = [0, 1, 2].map((i) => { const b = x.bases[i]; if (!b) return null; const r = { id: id(b.id), speed: num(b.speed, 1, 120), pid: id(b.pid) }; if (b.ue === true) r.ue = true; return r; }); ['wc', 'lc'].forEach((k) => { m[k] = x[k] && has(x[k].id) ? { s: x[k].s ? 1 : 0, id: x[k].id } : null; });
    m.t = x.t.map((t, s) => { if (t.club !== (s ? g.h : g.a)) fail('club'); const line = arr(t.line, 9).map((l) => ({ id: id(l.id), pos: P.POS.includes(l.pos) ? l.pos : fail('pos'), ...(s === m.half && l.offField === true ? {offField:true} : {}) })); if (line.length !== 9 || new Set(line.map((l) => l.id)).size !== 9 || new Set(line.map((l) => l.pos)).size !== 9) fail('line'); const pc = {}; Object.keys(t.pc || {}).forEach((k) => { pc[id(k)] = int(t.pc[k], 0, 400); });
      return { club: t.club, line, i: int(t.i, 0, 400), p: id(t.p), sp: id(t.sp), cl: has(t.cl) ? t.cl : null, su: arr(t.su, 2).filter(has), bench: arr(t.bench, 30).map(id), out: arr(t.out, 30).map((o) => [id(o[0]), P.POS.includes(o[1]) ? o[1] : 'DH']), pen: arr(t.pen, 30).map(id), arms: arr(t.arms, 30).map((a) => ({ id: id(a.id), lead: int(a.lead, -99, 99), inn: int(a.inn, 1, 40), on: int(a.on, 0, 3, 0) })), pc, spR: int(t.spR, 0, 99), tired: null }; });
    if (m.t.some((t) => t.arms.some((a) => !w.players[a.id].isP) || !w.players[t.p].isP || t.line.some((l) => w.players[l.id].isP))) fail('type');
    Object.keys(x.b || {}).forEach((k) => { m.b[id(k)] = pick(x.b[k], BAT); }); Object.keys(x.q || {}).forEach((k) => { m.q[id(k)] = pick(x.q[k], PIT); });
    m.log = arr(x.log, 60).filter((e) => e && has(e.id)).map((e) => { const r = { i: int(e.i, 1, 40), h: e.h ? 1 : 0, k: e.k === 'sub' ? 'sub' : 'pa', id: e.id }; if (r.k === 'sub') { r.s = e.s ? 1 : 0; r.x = ['P', 'R', 'H', 'F'].includes(e.x) ? e.x : 'F'; if (has(e.o)) r.o = e.o; } else { r.p = has(e.p) ? e.p : e.id; ['res', 'how', 'f', 'type'].forEach((k) => { r[k] = text(e[k], 8); }); ['runs', 'dist', 'outs0'].forEach((k) => { r[k] = int(e[k], 0, 300, 0); }); ['dp', 'tp', 'sf', 'ibb', 'end', 'walk', 'done', 'great'].forEach((k) => { r[k] = e[k] === true; }); r.hl = ['crit', 'key'].includes(e.hl) ? e.hl : ''; r.by = arr(e.by, 4).filter(has); r.on = [0, 1, 2].map((i) => (has((e.on || [])[i]) ? e.on[i] : null)); if (Array.isArray(e.sc)) r.sc = [int(e.sc[0], 0, 99, 0), int(e.sc[1], 0, 99, 0)]; if (e.looking === true) r.looking = true; if (Number.isFinite(e.so)) r.so = int(e.so,0,100,0); if (e.steal && has(e.steal.id)) { r.steal = { id: e.steal.id, ok: e.steal.ok === true }; if(e.steal.double && has(e.steal.homeId))Object.assign(r.steal,{double:true,homeId:e.steal.homeId,homeOk:e.steal.homeOk===true}); } } return r; });
    // 구버전 세이브는 현재 공격 이닝의 교체 기록으로 대타/대주자 면제를 복구한다.
    if (!m.done) for (const e of m.log) if (e.k === 'sub' && e.s === m.half && e.i === m.inn && e.h === m.half && e.x !== 'P') { const l = m.t[m.half].line.find(v => v.id === e.id); if (l) l.offField = true; }
    if (m.done) { const d = x.dec || {}; m.dec = d.tie ? { tie: true } : { w: id(d.w), l: id(d.l), hld: arr(d.hld, 10).filter(has) }; if (has(d.sv)) m.dec.sv = d.sv; } return m;
  }
  function raw(str, T) {
    if (typeof str !== 'string' || str.length > T.save.maxBytes) fail('too large');
    return Base.clean(JSON.parse(str, (k, v) => { if (Base.BAD_KEYS.includes(k)) fail('forbidden key'); return v; }), T.save, 0);
  }
  function load(str, api) { try { return { ok: true, value: world(raw(str, api.T), api) }; } catch (e) { return { ok: false, error: String(e && e.message || e) }; } }
  function loadMatch(str, w, api) { try { return { ok: true, value: match(raw(str, api.T), w, api) }; } catch (e) { return { ok: false, error: String(e && e.message || e) }; } }
  return { load, loadMatch };
});

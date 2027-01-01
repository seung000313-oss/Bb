// 커리어의 상태 전이. 모든 변화는 act(c, action, pack) 하나로 일어나고, 받은 상태는 바꾸지 않는다.
import { makeRng } from '../rng.mjs';
import { clamp, createPlayer, round1, seasonGrowth, train, ensureProspect, prospectBreakout } from './player.mjs';
import { averages, awardsOf, endSeries, finalRound, leagueNow, minutesOf, myLine, myOvr, newSeason, playBlock, playSeries, seedRank, startPlayoffs, teamPower } from './season.mjs';
import { choose, pickEvent } from './events.mjs';
import { draftOf, legacyOf, offersOf, traitChoices } from './deals.mjs';
import { winChance } from './league.mjs';
import { achievedIncentive, ageAssets, bonusTerms, credit, signContract, walletMove } from './assets.mjs';

export const CAREER_VERSION = 1;
export function newCareer(seed, form, pack) {
  const rng = makeRng(seed), c = {
    v: CAREER_VERSION, sport: pack.id, seed: seed >>> 0, rng: 0, p: createPlayer(rng, form, pack), s: { ...pack.career.status }, stage: 'am', pro: 0, team: -1,
    amTeam: Math.floor(rng.next() * pack.amTeams.length), con: null, season: null, phase: 'block', card: null, queue: [], hist: [], seen: {}, earn: 0, peak: 0, last: null, tier: 0,
  };
  c.peak = round1(myOvr(c, pack)); newSeason(c, pack, rng); c.rng = rng.state;
  return c;
}

const bump = (c, eff) => { for (const k in eff) c.s[k] = clamp(c.s[k] + eff[k], 0, 100); };
function afterBlock(c, pack, rng) { // 구간이 끝난 뒤 갈 곳
  c.card = null;
  if (c.season.block < c.season.plan.length) { c.phase = 'block'; return; }
  if (c.stage === 'pro' && !c.season.post && startPlayoffs(c, pack)) { c.phase = 'playoff'; return; }
  summarize(c, pack, rng);
}
function openClutch(c, pack, rng, playoff) {
  const opp = playoff ? c.season.post.opp : c.stage === 'am' ? Math.floor(rng.next() * pack.amTeams.length) : (c.team + 1 + Math.floor(rng.next() * (pack.teams.length - 1))) % pack.teams.length;
  const same = c.stage === 'am' && opp === c.amTeam ? (opp + 1) % pack.amTeams.length : opp;
  const breakout=!playoff&&c.stage==='am'&&c.p.age===16&&c.p.prospect?.hs==='pending';
  c.card = { opp: same, playoff, game: pack.clutch.create(rng, playoff,c.p.pos), res: null,...(breakout?{breakout:true}:{}) }; c.phase = 'clutch';
}
function closeClutch(c, pack, rng, v) {
  if(c.card.breakout&&c.p.prospect?.hs==='pending')c.p.prospect.hs='missed';
  const C = pack.career.clutch, box = pack.clutch.box(c.card.game), P = c.season.post, po = c.card.playoff;
  const even = c.stage === 'am' ? 0.5 : winChance(teamPower(c, pack), leagueNow(c, pack)[c.card.opp].power, 0, pack);
  const win = v === 'tie' ? rng.chance(even) : v === 'win';
  if (!(v === 'tie' && !po && pack.sport.season.draw)) bump(c, win ? C.win : C.loss); const star = win && !(v === 'tie' && !po && pack.sport.season.draw) && pack.clutch.star(box); if (star) bump(c, C.star);
  if (v === 'tie' && !po && pack.sport.season.draw) { // 무승부가 있는 종목은 그대로 남긴다
    c.season.d++; const l = myLine(c, pack); for (const k in l) c.season.sum[k] += l[k] * 0.85 + (box[k] || 0); c.season.gp++; c.card = { ...c.card, res: { win: false, star: false, box, tie: true, draw: true } }; c.phase = 'clutchEnd'; return;
  }
  if (po) { win ? P.w++ : P.l++; win ? P.cw++ : P.cl++; } else {
    win ? c.season.w++ : c.season.l++; win ? c.season.cw++ : c.season.cl++;
    const l = myLine(c, pack); for (const k in l) c.season.sum[k] += l[k] * 0.85 + (box[k] || 0); c.season.gp++;
  }
  c.card = { ...c.card, res: { win, star, box, tie: v === 'tie' } }; c.phase = 'clutchEnd';
}
function summarize(c, pack, rng) {
  const S = c.season, P = S.post, pro = c.stage === 'pro', avg = averages(c, pack), min = minutesOf(c, pack), aw = pro ? awardsOf(c, pack) : [];
  if (P?.done === 'champion') { aw.unshift({ id: 'ring', label: pack.ringLabel || '우승' }); if (P.cw >= (pack.fmvpWins || 3) || (P.cw >= 2 && S.mvpRank <= 12)) aw.splice(1, 0, { id: 'fmvp', label: pack.finalMvp || '파이널 MVP' }); }
  const perf = clamp(0.5 + (S.cw - S.cl) * (pro ? 0.08 : 0.2) + (min / pack.sport.minutesByRank[0] - 0.72) * 0.43 + (P?.done === 'champion' ? 0.12 : 0), 0, 1);
  if(c.p.prospect?.hs==='pending'&&c.p.age===16)c.p.prospect.hs='skipped';
  const g = seasonGrowth(rng,c.p,perf,S.focus,pack,{seed:c.seed,proSeason:pro?c.pro:0}), ovr0 = round1(myOvr(c, pack));
  bump(c, { fame: aw.reduce((n, a) => n + (a.id === 'mvp' ? 14 : a.id === 'ring' ? 8 : a.id === 'star' ? 6 : 3), pro ? -2 : 1), coach: Math.round((perf - 0.5) * 12), cond: 40 });
  const pay = c.con?.pay || 0, incentive = achievedIncentive(c); if (pay || incentive) credit(c, pay + incentive);
  // Finance is lazily added, so old careers remain valid without a migration rewrite.
  const rent = c.wallet ? ageAssets(c, rng) : 0;
  const row = { no: S.no, age: c.p.age, pro, team: c.team, am: c.stage === 'am' ? c.amTeam : -1, gp: S.gp, w: S.w, l: S.l, ...(S.d == null ? {} : { d: S.d }), rank: pro ? S.rank || seedRank(c, pack) : 0, avg, min, ovr: ovr0, aw, post: P ? (P.done === 'champion' ? finalRound(pack) + 1 : P.round) : -1, pay, ...(incentive ? {incentive} : {}), ...(rent ? {rent} : {}), cw: S.cw + (P?.cw || 0), cl: S.cl + (P?.cl || 0) };
  c.hist.push(row);
  const was = c.p.age; c.p = g.player; const ovr1 = round1(myOvr(c, pack)); c.peak = Math.max(c.peak, ovr1);
  c.card = { row, delta: g.delta, from: ovr0, to: ovr1, board: S.board || null, sup: c.p.sup && was === 18,...(g.breakout?{breakout:g.breakout}:{}) };
  c.phase = 'summary'; c.queue = [];
  const T = pack.career.traits;
  while (c.tier < T.at.length && c.peak >= T.at[c.tier]) { c.tier++; c.queue.push('trait'); }
  if (!c.p.sig && (c.peak >= T.sigAt || (c.peak >= T.sigChamp && c.hist.some((h) => h.aw.some((a) => a.id === 'ring'))))) c.queue.push('sig');
  if (!pro && c.p.age >= pack.career.pro.age) { c.queue.push('draft'); c.draftPerf = perf; }
  if (pro) {
    const R = pack.career.pro; c.con.years--;
    if (c.p.age >= R.retireAge) c.queue.push('retire');
    if (c.con.years <= 0) c.queue.push('offers');
  }
}
export function mustRetire(c, pack) { const R = pack.career.pro; const last=c.p.sup?(pack.id==='eleven'&&c.p.pos==='GK'?R.superKeeperLastAge:R.superLastAge):null;return c.p.age >= (Number.isInteger(last)?last+1:R.forceAge) || (c.p.age >= R.fadeAge && myOvr(c, pack) < R.fadeOvr); }
function advance(c, pack, rng) { // 결산 뒤 남은 일을 하나씩 꺼낸다
  const q = c.queue.shift(); c.card = null;
  if (!q) { if (c.stage === 'pro') c.pro++; newSeason(c, pack, rng); c.phase = 'block'; return; }
  c.phase = q;
  if (q === 'trait' || q === 'sig') { const ids = traitChoices(c, pack, rng, q === 'sig'); if (!ids.length) return advance(c, pack, rng); c.card = { ids }; }
  if (q === 'draft') { c.card = draftOf(c, pack, rng, c.draftPerf ?? 0.5); Object.assign(c.card, bonusTerms(c.card.pay, pack)); }
  if (q === 'offers') c.card = { list: offersOf(c, pack, rng) };
  if (q === 'retire') c.card = { must: mustRetire(c, pack) };
}
function endClutch(c, pack, rng) {
  if (!c.card.playoff) return afterBlock(c, pack, rng);
  const r = playSeries(c, pack, rng, false); endSeries(c, pack, r === 'win'); c.card = null;
  if (c.season.post.done) summarize(c, pack, rng); else c.phase = 'playoff';
}

/** 지금 단계에서 할 수 없는 행동은 무시하고 원래 상태를 그대로 돌려준다. 그래서 두 번 눌러도 한 번만 적용된다. */
export function act(c0, a, pack) {
  if (a.type === 'quickSeason') return quickSeason(c0, pack, a.focus);
  if (a.type === 'buyAsset' || a.type === 'sellAsset') {
    if (!['block','summary'].includes(c0.phase) || c0.stage !== 'pro') return c0;
    const c = structuredClone(c0); return walletMove(c,a.id,a.type === 'buyAsset') ? c : c0;
  }
  const c=structuredClone(c0);
  if(c.p.sup&&!c.p.prospect){const eligible=c.stage==='am'&&c.p.age===16&&((c.phase==='block'&&c.season.block===0)||(c.phase==='clutch'&&c.season.block===1&&c.card.game.log.length===0));c.p=ensureProspect(c.p,eligible);if(eligible&&c.phase==='clutch')c.card.breakout=true;}
  const rng = makeRng(c.rng), key = `${c.phase}:${a.type}`;
  const B = pack.career.block, done = () => { c.rng = rng.state; return c; };
  switch (key) {
    case 'block:train': {
      if (a.id === 'rest') c.s.cond = clamp(c.s.cond + B.rest, 0, 100);
      else if (pack.sport.groups.some((g) => g.id === a.id)) { c.p = train(c.p, a.id, c.s.cond, pack); c.season.focus[a.id] = (c.season.focus[a.id] || 0) + 1; c.s.cond = clamp(c.s.cond + B.cond, 0, 100); } else return c0;
      const clutch = playBlock(c, pack, rng); c.s.cond = clamp(c.s.cond + B.gameCond, 0, 100);
      if (clutch) openClutch(c, pack, rng, false);
      else { const id = pickEvent(c, pack, rng); if (!id) afterBlock(c, pack, rng); else { c.card = { id }; c.phase = 'event'; c.season.used.push(id); c.seen[id] = (c.seen[id] || 0) + 1; } }
      return done();
    }
    case 'event:choose': return c.card.pick == null && choose(c, a.i, pack, rng) ? done() : c0;
    case 'event:next': if (c.card.pick == null) return c0; afterBlock(c, pack, rng); return done();
    case 'clutch:possession': {
      const out=a.out;
      if(c.card.breakout&&c.p.prospect?.hs==='pending'){
        const success=pack.id==='five'?out.objectiveSuccess===true:out.taskSuccess===true&&(out.assist||out.stop||(out.mine&&out.pts>0)||(out.shotsTaken>0&&['goal','corner','penalty'].includes(out.kind)));
        if(success){const r=prospectBreakout(c.p,pack,c.seed,'hs');if(r)c.p=r.player;c.peak=Math.max(c.peak,round1(myOvr(c,pack)));}
      }
      c.card.game = pack.clutch.commit(c.card.game, out); const v = pack.clutch.verdict(c.card.game); if (v) closeClutch(c, pack, rng, v); return done();
    }
    case 'clutch:auto': { if(c.card.breakout&&c.p.prospect?.hs==='pending')c.p.prospect.hs='skipped';c.card.game = pack.clutch.auto(c, pack); closeClutch(c, pack, rng, pack.clutch.verdict(c.card.game)); return done(); }
    case 'clutchEnd:next': endClutch(c, pack, rng); return done();
    case 'playoff:next': playSeries(c, pack, rng, true); openClutch(c, pack, rng, true); return done();
    case 'summary:next': advance(c, pack, rng); return done();
    case 'trait:pick': case 'sig:pick': {
      if (!c.card.ids.includes(a.id)) return c0;
      if (c.phase === 'sig') c.p.sig = a.id; else c.p.traits.push(a.id);
      advance(c, pack, rng); return done();
    }
    case 'draft:next': { const d = c.card; c.stage = 'pro'; c.team = d.team; signContract(c, d, pack); c.pick = d.pick; c.pro = 0; c.s.coach = 45; advance(c, pack, rng); return done(); }
    case 'offers:pick': { const o = c.card.list[a.i]; if (!o) return c0; if (o.team !== c.team) { c.s.coach = 50; c.s.chem = 45; } c.team = o.team; signContract(c, o, pack); advance(c, pack, rng); return done(); }
    case 'retire:decide': {
      if (!a.yes && c.card.must) return c0;
      if (a.yes) { c.queue = []; c.phase = 'done'; c.card = legacyOf(c, pack); } else advance(c, pack, rng);
      return done();
    }
    default: return c0;
  }
}

// Quick mode removes normal-season narrative/clutch interruptions, preserving generated games, injuries, growth and final playoff event.
export function quickSeason(c0, pack, focus) {
  if(c0.phase !== 'block') return c0;
  let c=c0;
  for(let i=0;i<90;i++) {
    if(c.phase==='block') {const group=pack.sport.groups.some(g=>g.id===focus)?focus:pack.sport.groups[0].id;c=act(c,{type:'train',id:c.s.cond<45||focus==='rest'?'rest':group},pack);}
    else if(c.phase==='event') {const n=structuredClone(c),r=makeRng(n.rng),id=n.card?.id;if(id){n.season.used=n.season.used.filter(x=>x!==id);if(n.seen[id]>1)n.seen[id]--;else delete n.seen[id];}afterBlock(n,pack,r);n.rng=r.state;c=n;}
    else if(c.phase==='playoff') {const final=c.season.post.round===finalRound(pack);c=act(c,{type:'next'},pack);if(final)return c;}
    else if(c.phase==='clutch') c=act(c,{type:'auto'},pack);
    else if(c.phase==='clutchEnd') c=act(c,{type:'next'},pack);
    else return c;
  }
  return c;
}

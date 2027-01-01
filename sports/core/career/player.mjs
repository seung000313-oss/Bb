import { makeRng } from '../rng.mjs';
import { keeperRatings } from '../eleven/keeper.mjs';
// 선수 만들기와 성장. 종목을 모른다. 능력치 이름과 비중은 pack(종목 묶음)에서 받는다.
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const round1 = (v) => Math.round(v * 10) / 10;
const posOf = (pack, id) => pack.sport.positions.find((p) => p.id === id);
export const typeOf = (pack, id) => pack.sport.types.find((t) => t.id === id);

/** 자리별 비중으로 구한 종합. stretch는 한 자리 특화 선수도 90대에 닿게 펴는 배율이다. */
export const keeperOverall=(stats,gk)=>{const r=keeperRatings(stats,gk);const n=clamp(.38*r.reflex+.30*r.catch+.18*r.clear+.14*r.buildUp,20,99);return n>99-1e-10?99:n;};
export function overall(stats, pos, pack, gk) {
  if(pack.id==='eleven'&&pos==='GK')return keeperOverall(stats,gk);
  const w = posOf(pack, pos).w, { pivot, stretch } = pack.sport.overall;
  let v = 0;
  for (const k in w) v += w[k] * stats[k];
  return clamp(pivot + (v - pivot) * stretch, 20, 99);
}

export function createPlayer(rng, form, pack) {
  const S = pack.career.start, pos = posOf(pack, form.pos), type = typeOf(pack, form.type), stats = {};
  const mean = Object.values(type.grow).reduce((a, b) => a + b, 0) / pack.sport.stats.length;
  for (const { id } of pack.sport.stats) {
    const fit = (pos.w[id] * pack.sport.stats.length - 1) * S.posSpread + (type.grow[id] - mean) * S.typeSpread;
    stats[id] = round1(clamp(S.mean + fit + rng.normal(0, S.sd), S.min, S.max));
  }
  const sup = rng.chance(S.superRate);
  return {
    name: form.name, no: form.no, pos: form.pos, type: form.type, look: { ...form.look }, h: form.h, age: S.age, st: stats,
    ...(pack.id==='eleven'&&form.pos==='GK'?{gk:keeperRatings(stats)}:{}),
    pot: round1(clamp(rng.normal(S.potMean, S.potSd) + (sup ? S.superPot : 0), sup?Math.max(S.potMin,1.05):S.potMin, S.potMax) * 10) / 10, sup, ...(sup?{prospect:{v:1,hs:'pending',pro:[]}}:{}),traits: [], sig: null,
  };
}

/** near부터 느려지고 99에서 min배가 되는 성장 */
function slow(v, d, G) {
  if (d <= 0) return v + d;
  for (let left = d; left > 1e-6;) {
    const step = Math.min(0.25, left), rate = v < G.near ? 1 : Math.max(G.nearMin, 1 - ((v - G.near) / (99 - G.near)) * (1 - G.nearMin));
    v += step * rate; left -= step;
  }
  return v;
}

/** 종합 기준 points만큼 키운다. weights 비율로 능력치에 나눈다. */
export function grow(player, points, weights, pack) {
  const baseG=pack.career.growth,sp=baseG.superProspect,G=player.sup&&sp?{...baseG,nearMin:sp.nearMin}:baseG,w=posOf(pack,player.pos).w,st={...player.st};
  if(points>0&&player.sup&&sp){const o=overall(player.st,player.pos,pack,player.gk);if(o>=sp.topFrom)points*=Math.max(sp.topMin,1-(o-sp.topFrom)*sp.topPer);}
  let slope = 0;
  for (const k in weights) slope += weights[k] * Math.max(G.slopeMin, w[k]);
  if (slope > 0) for (const k in weights) {
    const d = clamp((points * weights[k]) / (slope * pack.sport.overall.stretch), -G.maxStep, G.maxStep);
    st[k] = round1(clamp(slow(st[k], d, G), 20, 99));
  }
  const next={...player,st};if(pack.id==='eleven'&&player.pos==='GK'){const old=keeperRatings(player.st,player.gk),d0=keeperRatings(player.st),d1=keeperRatings(st);next.gk=Object.fromEntries(Object.keys(old).map(k=>[k,round1(clamp(old[k]+d1[k]-d0[k],20,99))]));}return next;
}

const ageBase=(age,G,player)=>{const curve=player.sup?G.superProspect?.curve:null;return (curve?.find(c=>age<=c[0])||G.ageCurve.find(c=>age<=c[0]))[1];};
// Save-compatible metadata is added lazily for pre-patch super prospects only.
export function ensureProspect(player,eligible=false){return player.sup&&!player.prospect?{...player,prospect:{v:1,hs:eligible?'pending':'skipped',pro:[]}}:player;}
const GK_GROW={reflex:.38,catch:.30,clear:.18,buildUp:.14};
export function prospectBreakout(player,pack,seed,phase,season=0,basePlayer=player){
  const sp=pack.career.growth.superProspect;
  if(!player.sup||!sp)return null;
  const p=ensureProspect(player,phase==='hs'),meta=p.prospect;
  if(phase==='hs'&&(meta.hs!=='pending'||player.age!==16))return null;
  if(phase==='pro'&&(season<1||season>sp.maxProSeason||basePlayer.age>sp.maxAge||meta.pro.some(x=>x.season===season)))return null;
  const rng=makeRng((seed^Math.imul(season+1,0x7c15b8d9)^(phase==='hs'?0x3a18241b:0x66f0d215))>>>0);
  if(phase==='pro'&&!rng.chance(sp.chance))return null;
  const gk=pack.id==='eleven'&&player.pos==='GK',stats=gk?keeperRatings(p.st,p.gk):p.st,before=gk?keeperRatings(basePlayer.st,basePlayer.gk):basePlayer.st;
  const weights=gk?GK_GROW:posOf(pack,p.pos).w,types=typeOf(pack,p.type).grow;
  const opts=Object.keys(weights).filter(k=>weights[k]>0&&Number.isFinite(before[k])&&before[k]<=99-sp.minGain&&(stats[k]-before[k])<sp.minGain);
  if(!opts.length)return null;
  const weight=k=>weights[k]*(gk?1:Math.max(.5,types[k]||0)),total=opts.reduce((n,k)=>n+weight(k),0);let roll=rng.next()*total;
  const stat=opts.find(k=>(roll-=weight(k))<=0)??opts.at(-1);
  const target=Math.min(99,before[stat]+Math.floor(rng.range(sp.minGain,sp.maxGain+1))),gain=round1(target-before[stat]);
  const award={stat,gain};const next={...p,[gk?'gk':'st']:{...stats,[stat]:round1(target)},prospect:{...meta,...(phase==='hs'?{hs:'earned',hsAward:award}:{pro:[...meta.pro,{season,...award}]})}};
  return {player:next,award};
}
/** 시즌 끝 성장. perf 0~1은 성적, focus는 이번 시즌 훈련 횟수(그룹별). */
export function seasonGrowth(rng, player, perf, focus, pack,opt={}) {
  const G = pack.career.growth, base = ageBase(player.age, G,player), before = player.st;
  const up = base > 0 ? base * player.pot : base * (1.35 - player.pot * 0.4);
  const pts = up + rng.normal(0, G.sd) + (clamp(perf, 0, 1) - 0.5) * 2 * G.perf;
  const grown = typeOf(pack, player.type).grow, sum = Object.values(grown).reduce((a, b) => a + b, 0), weights = {};
  const total = Object.values(focus).reduce((a, b) => a + b, 0);
  for (const k in grown) weights[k] = (grown[k] / sum) * (total ? 1 - G.focusShare : 1);
  if (total) for (const g of pack.sport.groups) for (const k of g.stats) weights[k] += ((focus[g.id] || 0) / total / g.stats.length) * G.focusShare;
  if (pts < 0) for (const k of G.body[pack.id] ?? []) weights[k] *= G.bodyLoss; // 나이가 들면 몸으로 하는 능력부터 떨어진다
  let next=grow(player,pts,weights,pack);let breakout=null;
  if(pts>0&&opt.proSeason&&Number.isInteger(opt.seed)){const burst=prospectBreakout(next,pack,opt.seed,'pro',opt.proSeason,player);if(burst){next=burst.player;breakout=burst.award;}}
  next.age++;
  const delta = {};
  for (const k in before) delta[k] = round1(next.st[k] - before[k]);
  return { player: next, delta, pts: round1(pts),...(breakout?{breakout}:{}) };
}

/** 훈련 한 번. 체력이 낮으면 효과가 준다. */
export function train(player, groupId, cond, pack) {
  const g = pack.sport.groups.find((x) => x.id === groupId), G = pack.career.growth;
  if (!g) return player;
  const young = player.age <= 21 ? 1.4 : player.age <= 27 ? 1 : 0.6;
  return grow(player, G.train * young * player.pot * clamp(cond / 60, 0.3, 1), Object.fromEntries(g.stats.map((k) => [k, 1])), pack);
}

/** 특성 효과를 하나로 합친다. 같은 키는 더한다. */
export function effects(player, pack) {
  const out = {};
  for (const id of [...player.traits, player.sig]) {
    const t = pack.traits.find((x) => x.id === id);
    if (t) for (const k in t.eff) out[k] = (out[k] || 0) + t.eff[k];
  }
  return out;
}

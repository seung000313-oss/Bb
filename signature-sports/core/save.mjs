// 저장값은 사용자가 고칠 수 있는 입력이다. 아래 형식과 다르면 커리어를 받지 않고, 맞는 값만 새 객체로 옮긴다.
import { legacyOf } from './career/deals.mjs';
import { cleanCup, rivalOf } from './play/cup.mjs';
import { ASSET_IDS } from './career/assets.mjs';
import { cleanManagerLive, GK_TRAINING, managerSchedule } from './manager/season.mjs';
import { depthPack } from './manager/world.mjs';
import { migrateFiveStockRatings } from './five/star-ratings-migration.mjs';
import { fixturesOf, participants, calendarEligible, validCalendarDate } from './manager/schedule.mjs';

export const SAVE_VERSION = 1;
export const MAX_SAVE_BYTES = 900000;
export const MAX_HALL = 30;
export const SAVE_KIND = 'signature-sports';
const bad = (why) => { throw Error(why); };
const own = (o, k) => (o && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined);
const num = (lo, hi) => (v) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : bad(`숫자 ${lo}~${hi}`));
const int = (lo, hi) => (v) => (Number.isInteger(v) && v >= lo && v <= hi ? v : bad(`정수 ${lo}~${hi}`));
const bool = (v) => (typeof v === 'boolean' ? v : bad('참거짓'));
const text = (max) => (v) => (typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v) ? v : bad('글자'));
const one = (list) => (v) => (list.includes(v) ? v : bad('목록 밖 값'));
const list = (f, max, min = 0) => (v) => (Array.isArray(v) && v.length <= max && v.length >= min ? v.map((x) => f(x)) : bad('목록'));
const row = (...fs) => (v) => (Array.isArray(v) && v.length === fs.length ? fs.map((f, i) => f(v[i])) : bad('묶음'));
const maybe = (f) => (v) => (v === null ? null : f(v));
const opt = (f) => Object.assign((v) => f(v), { opt: true });
const obj = (shape) => (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) bad('객체');
  const out = {};
  for (const k in shape) { const x = own(v, k); if (x === undefined) { if (!shape[k].opt) bad(`${k} 없음`); } else out[k] = shape[k](x); }
  return out;
};
const map = (keys, f) => (v) => { // 아는 이름만 옮긴다
  if (!v || typeof v !== 'object' || Array.isArray(v)) bad('객체');
  const out = {};
  for (const k of keys) { const x = own(v, k); if (x !== undefined) out[k] = f(x); }
  return out;
};
const full = (keys, f) => obj(Object.fromEntries(keys.map((k) => [k, f])));

export const LOOK = { skin: 5, hair: 7, color: 5, beard: 4, band: 4 };
const gkStats=full(['reflex','catch','clear','buildUp'],num(20,99));
const look = obj(Object.fromEntries(Object.entries(LOOK).map(([k, n]) => [k, int(0, n - 1)])));
export const NAME_MAX = 10;
export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

function schema(pack) {
  const S = pack.sport, stats = S.stats.map((s) => s.id), T = pack.teams.length - 1, keys = pack.lineLabels.map((l) => l[0]), ev = pack.events.map((e) => e.id);
  const burstStat=one([...stats,...(pack.id==='eleven'?['reflex','catch','clear','buildUp']:[])]),burst=obj({stat:burstStat,gain:num(10,14)}),prospect=obj({v:int(1,1),hs:one(['pending','earned','missed','skipped']),hsAward:opt(burst),pro:list(obj({season:int(1,3),stat:burstStat,gain:num(10,14)}),3)});
  const team = int(0, T), opp = int(0, Math.max(T, pack.amTeams.length - 1)), n = num(-1e6, 1e6), st = full(stats, num(0, 99)), traits = pack.traits.map((t) => t.id);
  const award = obj({ id: text(12), label: text(20), key: opt(one(keys)) });
  const incentive = obj({key: one(keys),target:num(0,9999),amount:num(0,500),total:bool}), terms={bonus:opt(num(0,500)),incentive:opt(incentive)};
  const rowOf = obj({
    no: int(1, 60), age: int(15, 60), pro: bool, team: int(-1, T), am: int(-1, 99), gp: int(0, 200), w: int(0, 200), l: int(0, 200), d: opt(int(0, 200)), rank: int(0, 60), avg: full(keys, num(0, 200)), min: num(0, 120),
    ovr: num(0, 99), aw: list(award, 20), post: int(-1, 6), pay: num(0, 500), incentive:opt(num(0,500)), rent:opt(num(0,1e5)), cw: int(0, 60), cl: int(0, 60),
  });
  const post = obj({
    round: int(0, 5), mine: list(team, 8, 1), other: list(team, 8), w: int(0, 4), l: int(0, 4), opp: team, results: list(row(team, int(0, 4), int(0, 4)), 4), cw: int(0, 9), cl: int(0, 9),
    nextMine: list(team, 8, 1), nextOther: list(team, 8), done: opt(one(['out', 'champion'])),
  });
  const board = map(keys, list(row(text(40), int(-1, T), num(0, 200), bool), 5));
  const cards = {
    event: obj({ id: one(ev), pick: opt(int(0, 5)), good: opt(bool), text: opt(text(200)), delta: opt(list(row(text(12), n), 8)) }),
    clutch: obj({ opp, playoff: bool, game: pack.clutch.clean,breakout:opt(bool), res: maybe(() => null) }),
    clutchEnd: obj({ opp, playoff: bool, game: pack.clutch.clean,breakout:opt(bool), res: obj({ win: bool, star: bool, tie: bool, draw: opt(bool), box: map(pack.clutch.boxKeys, int(0, 99)) }) }),
    summary: obj({ row: rowOf, delta: full(stats, num(-99, 99)), from: num(0, 99), to: num(0, 99), board: maybe(board), sup: bool,breakout:opt(burst) }),
    trait: obj({ ids: list(one(traits), 5, 1) }), sig: obj({ ids: list(one(traits), 5, 1) }),
    draft: obj({ pick: maybe(int(1, 60)), team, years: int(1, 6), pay: num(0, 500), ...terms }),
    offers: obj({ list: list(obj({ team, pay: num(0, 500), years: int(1, 6), note: text(40), rank: int(1, 20), power: num(0, 99), ...terms }), 5, 1) }),
    retire: obj({ must: bool }), block: maybe(() => null), playoff: maybe(() => null), done: () => null,
  };
  const base = obj({
    v: int(1, 1), sport: one([pack.id]), seed: int(0, 0xffffffff), rng: int(0, 0xffffffff),
    p: obj({ name: text(NAME_MAX), no: int(0, 99), pos: one(S.positions.map((p) => p.id)), type: one(S.types.map((t) => t.id)), look, h: int(140, 240), age: int(16, 60), st, gk:opt(gkStats), pot: num(0.3, 1.6), sup: bool,prospect:opt(prospect), traits: list(one(traits), 6), sig: maybe(one(traits)) }),
    s: full(['coach', 'fame', 'chem', 'cond'], num(0, 100)), stage: one(['am', 'pro']), pro: int(0, 40), team: int(-1, T), amTeam: int(0, pack.amTeams.length - 1), con: maybe(obj({ years: int(0, 6), pay: num(0, 500), ...terms })),
    wallet: opt(obj({cash:num(0,1e6),assets:map(ASSET_IDS,num(0,1e6)),income:num(0,1e6)})),
    season: obj({
      no: int(1, 60), block: int(0, 12), plan: list(one(['clutch', 'event']), 12, 1), w: int(0, 200), l: int(0, 200), d: opt(int(0, 200)), gp: int(0, 200), sum: full(keys, num(0, 20000)), focus: map(S.groups.map((g) => g.id), int(0, 12)),
      cw: int(0, 30), cl: int(0, 30), out: int(0, 99), post: maybe(post), used: list(one(ev), 12), start: st, rank: opt(int(0, 60)), board: opt(board), mvpRank: opt(int(0, 999)),
    }),
    phase: one(Object.keys(cards)), queue: list(one(['trait', 'sig', 'draft', 'offers', 'retire']), 8), hist: list(rowOf, 40), seen: map(ev, int(0, 200)), earn: num(0, 1e5), peak: num(0, 99),
    last: maybe(obj({ games: int(0, 99), w: int(0, 99), l: int(0, 99), d: opt(int(0, 99)), miss: int(0, 99), hurt: int(0, 99), clutch: bool })), tier: int(0, 9), draftPerf: opt(num(0, 1)), pick: opt(maybe(int(1, 60))),
  });
  return { base, cards };
}
/** 형식과 앞뒤가 모두 맞으면 새 커리어 객체를, 아니면 null을 준다. */
export function cleanCareer(raw, pack) {
  try {
    const { base, cards } = schema(pack), c = base(raw), S = c.season;
    c.card = cards[c.phase](own(raw, 'card'));
    if(c.p.prospect){const p=c.p.prospect,allowed=pack.id==='eleven'&&c.p.pos==='GK'?['reflex','catch','clear','buildUp']:pack.sport.stats.map(x=>x.id);
      if(!c.p.sup||(p.hs==='earned')!==!!p.hsAward||p.hsAward&&!allowed.includes(p.hsAward.stat)||p.pro.some((x,i)=>!allowed.includes(x.stat)||(i&&x.season<=p.pro[i-1].season)))bad('유망주 기록');}
    if (c.stage === 'pro' && (c.team < 0 || !c.con)) bad('소속 없음');
    if (S.block > S.plan.length || (c.phase === 'block' && S.block >= S.plan.length)) bad('구간');
    if (!pack.sport.typesByPos[c.p.pos].includes(c.p.type) || (c.p.sig && !pack.traits.find((t) => t.id === c.p.sig).sig)) bad('유형');
    if (c.phase === 'event') { const e = pack.events.find((x) => x.id === c.card.id); if (c.card.pick != null && (!e.choices[c.card.pick] || !c.card.text)) bad('선택'); }
    if (c.phase === 'clutch' && pack.clutch.verdict(c.card.game)) bad('끝난 승부');
    const live = S.post && !S.post.done;
    if (c.phase === 'playoff' && !live) bad('플레이오프');
    if ((c.phase === 'clutch' || c.phase === 'clutchEnd') && c.card.playoff !== !!live) bad('플레이오프 승부');
    if ((c.phase === 'clutch' || c.phase === 'clutchEnd') && c.card.opp >= (c.stage === 'am' ? pack.amTeams : pack.teams).length) bad('상대');
    if (live && (!S.post.mine.includes(c.team) || c.stage !== 'pro')) bad('대진');
    if (c.phase === 'done') c.card = legacyOf(c, pack); // 평가는 저장값을 믿지 않고 다시 계산한다
    return c;
  } catch { return null; }
}


/** Manager saves are parsed into explicitly known keys. No untrusted object or executable markup crosses the boundary. */
export function cleanManager(raw,pack){
  const S=pack.sport,T=pack.teams.length,keys=pack.lineLabels.map(l=>l[0]),stats=full(keys,int(0,1e7)),st=full(S.stats.map(s=>s.id),num(0,99)),pos=one(S.positions.map(p=>p.id)),team=int(0,T-1),id=v=>typeof v==='string'&&/^(?:[0-9]{1,3}-[0-9]{1,3}-[0-9]{1,3}|[ay]-[0-9]{1,3}-[0-9]{1,3}-[0-9]{1,3})$/.test(v)?v:bad('선수 ID'),g=int(0,300),points=int(0,1e7),money=num(0,1e6);
  const lineCount=pack.id==='five'?5:11,cap=pack.id==='five'?15:25;
  const player=obj({id,name:text(60),pos,age:int(16,60),h:int(130,250),st,gk:opt(gkStats),ovr:num(0,99),rookie:bool,no:int(0,999),energy:num(0,100),injury:int(0,99),years:int(0,7),pay:money,pot:num(0,99),training:maybe(one([...S.groups.map(g=>g.id),...(pack.id==='eleven'?GK_TRAINING:[])])),stats,minutes:num(0,1e7),gp:g});
  const record=obj({w:g,d:g,l:g});const standing=obj({i:team,w:g,d:g,l:g,pf:points,pa:points,points});
  const award=obj({label:text(50),id,name:text(60),team});const perPlayer=obj({id:opt(id),name:text(60),team,pos,age:int(16,60),gp:g,minutes:num(0,1e7),stats});
  const cupIds=['playin','playoff','nba-cup','league-cup','champions'];const hist=obj({cups:opt(list(obj({id:one(cupIds),champion:team,awards:list(award,20)}),3)),year:int(0,29),rank:int(1,T),w:g,d:g,l:g,pf:points,pa:points,champion:maybe(team),awards:list(award,40),budget:money,players:list(perPlayer,cap*3)});
  const series=row(team,team,int(0,4),int(0,4));const post=obj({stage:int(0,11),pairs:list(series,8,1),format:opt(one(['nba-modern','football-cups'])),kind:opt(one(['league-cup','champions'])),seeds:opt(list(list(team,16,8),2,1)),qualified:opt(list(team,16)),archive:opt(list(obj({stage:int(0,11),label:opt(text(60)),pairs:list(series,8,1)}),12))});
  const cleanStats=v=>{if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length>1200)bad('기록 목록');const out={};for(const [k,a] of Object.entries(v))out[id(k)]=row(g,num(0,1e7),...keys.map(()=>points))(a);return out;};
  const footballGame=row(team,int(0,999),int(0,999),team,int(0,11),int(-1,T-1));const footballCups=obj({league:obj({champion:maybe(team),games:list(footballGame,23)}),champions:obj({champion:maybe(team),games:list(footballGame,75),ids:list(team,16,16)})});
  const nbaCup=obj({groups:list(list(team,5,5),6,6),games:list(row(team,int(0,999),int(0,999),team,one(['group','quarter','semi','final','placement1','placement2']),int(0,999),int(0,999)),91),champion:maybe(team)});
  const compRow=row(id,int(0,29),int(0,29),int(0,30),int(0,1e5),num(0,1e7),...keys.map(()=>points));const compList=list(compRow,3500);const competitionCareer=obj(Object.fromEntries((pack.id==='five'?['playin','playoff','nba-cup']:['league-cup','champions']).map(k=>[k,compList])));
  const m=obj({v:int(1,1),sport:one([pack.id]),seed:int(0,0xffffffff),rng:int(0,0xffffffff),team,year:int(0,29),calendar:opt(one(['official'])),depth:opt(bool),competitionV:opt(int(1,1)),competitionCareer:opt(competitionCareer),competitionIdentity:opt(list(row(id,text(60),pos,team),1000)),nbaCup:opt(nbaCup),footballCups:opt(footballCups),leagueCupStats:opt(cleanStats),championsStats:opt(cleanStats),cupStats:opt(cleanStats),playinStats:opt(cleanStats),worldStart:opt(int(1,30)),attempt:opt(int(0,1e7)),leagueCareer:opt(list(row(id,text(60),pos,int(0,29),int(0,29),team,int(0,30),int(0,1e5),num(0,1e7),...keys.map(()=>points)),3500)),round:int(0,400),phase:one(['season','post','summary']),budget:money,roster:list(player,cap,lineCount),outgoing:opt(list(player,cap*2)),lineup:list(id,lineCount,lineCount),tactic:obj({style:one(['balanced','attack','defense']),tempo:one(['normal','fast','slow']),rotation:one(['normal','deep','short']),...(pack.id==='five'?{offense:opt(one(['adaptive','five-out','four-out'])),defense:opt(one(['man','zone-23','zone-32']))}:{})}),table:list(standing,T,T),stats:cleanStats,postStats:opt(cleanStats),finalStats:opt(cleanStats),history:list(hist,30),news:list(obj({year:int(0,29),round:int(0,400),text:text(160)}),40),results:list(obj({round:int(1,401),home:team,away:team,score:row(int(0,999),int(0,999)),post:bool,played:opt(bool),winner:opt(int(-1,T-1)),abandoned:opt(team),date:opt(v=>validCalendarDate(v)?v:bad('날짜')),source:opt(one(['official','simulated-cup','simulated-cup-final','generated'])),neutral:opt(bool),competition:opt(one(['regular','playin','playoff','league-cup','nba-cup','champions'])),label:opt(text(60)),game:opt(int(1,7)),cupStage:opt(one(['group','quarter','semi','final','placement1','placement2']))}),125),departed:list(id,600),awards:list(award,40),champion:maybe(team),post:maybe(post),record,serial:int(0,99999)})(raw);
  const schedule=managerSchedule(m,pack),active=participants(pack,m.calendar);if(m.competitionCareer&&Object.values(m.competitionCareer).some(rows=>new Set(rows.map(r=>r[0])).size!==rows.length||rows.some(r=>r[1]>r[2]||r[2]>m.year)))bad('대회 통산 기록');if(m.nbaCup){const C=m.nbaCup,flat=C.groups.flat();if(pack.id!=='five'||!m.competitionV||new Set(flat).size!==30||C.groups.some(a=>a.some(i=>pack.teams[i].east!==pack.teams[a[0]].east))||C.games.some(g=>g[0]===g[3]||g[1]===g[2]||g[5]>g[1]||g[6]>g[2])||C.games.filter(g=>g[4]==='group').length>60||C.games.filter(g=>g[4]==='quarter').length>4||C.games.filter(g=>g[4]==='semi').length>2||C.games.filter(g=>g[4]==='final').length>1||C.games.filter(g=>g[4]==='placement1').length>11||C.games.filter(g=>g[4]==='placement2').length>13||(C.champion!==null&&!C.games.some(g=>g[4]==='final'&&C.champion===(g[1]>g[2]?g[0]:g[3]))))bad('NBA 컵 기록');}if(m.depth&&!depthPack(pack))bad('확장 명단 없음');if(m.leagueCareer&&(new Set(m.leagueCareer.map(r=>r[0])).size!==m.leagueCareer.length||m.leagueCareer.some(r=>r[3]>r[4]||r[4]>m.year||!active.includes(r[5]))))bad('통산 기록');if(m.calendar==='official'&&!calendarEligible(pack,m.team))bad('공식 참가 구단');if(m.table.some(r=>!active.includes(r.i)&&(r.w||r.d||r.l||r.pf||r.pa||r.points)))bad('비참가팀 기록');if(m.round>schedule.length||(m.phase==='season'&&m.round>=schedule.length)||((m.phase==='post'||m.phase==='summary')&&m.round!==schedule.length)||m.history.length!==(m.phase==='summary'?m.year+1:m.year))bad('시즌 단계');
  if(m.roster.some(p=>p.pos!=='GK'&&(p.gk||GK_TRAINING.includes(p.training))))bad('골키퍼 훈련');
  if(new Set(m.roster.map(p=>p.id)).size!==m.roster.length||new Set(m.lineup).size!==lineCount||!m.lineup.every((v,i)=>{const p=m.roster.find(p=>p.id===v);return p&&(pack.id!=='eleven'||(p.pos==='GK')===(i===0));}))bad('선발 명단');
  if(!m.table.every((r,i)=>r.i===i&&r.points===(pack.id==='five'?r.w:r.w*3+r.d))||m.table.reduce((n,r)=>n+r.w,0)!==m.table.reduce((n,r)=>n+r.l,0)||m.table.reduce((n,r)=>n+r.pf-r.pa,0)!==0)bad('리그 합계');
  if(m.footballCups){const C=m.footballCups;if(pack.id!=='eleven'||!m.competitionV||!m.post||m.post.format!=='football-cups'||new Set(C.champions.ids).size!==16||C.champions.ids.some(i=>!active.includes(i))||[...C.league.games,...C.champions.games].some(g=>g[0]===g[3]||!active.includes(g[0])||!active.includes(g[3])||g[5]!==-1&&g[5]!==g[0]&&g[5]!==g[3]))bad('축구 컵 기록');}if(m.post?.format==='nba-modern'){const P=m.post;if(pack.id!=='five'||P.stage>5||!m.competitionV||!P.seeds||P.seeds.length!==2||!P.archive||!P.qualified||P.seeds.some(a=>new Set(a).size!==a.length)||new Set(P.pairs.flatMap(p=>p.slice(0,2))).size!==P.pairs.length*2||P.archive.some((a,i)=>a.stage!==i))bad('플레이인 대진');}if(m.phase==='post'&&!m.post)bad('대진 없음');if(m.phase==='summary'&&m.champion===null)bad('우승 없음');if(m.calendar==='official'){if(m.post?.pairs.some(p=>p[0]===p[1]||!active.includes(p[0])||!active.includes(p[1]))||m.champion!==null&&!active.includes(m.champion)||m.awards.some(a=>!active.includes(a.team))||m.history.some(h=>h.rank>active.length||h.champion!==null&&!active.includes(h.champion)))bad('비참가팀 대진');for(const r of m.results)if(!r.post){const fixture=schedule[r.round-1]?.find(f=>f[0]===r.home&&f[1]===r.away);if(!fixture||r.source!==(fixture[3]||'generated')||r.date!==fixture[2]||!!r.neutral!==!!fixture[4])bad('공식 경기 일정');}}if(m.results.some(r=>!active.includes(r.home)||!active.includes(r.away)||r.home===r.away||(r.home!==m.team&&r.away!==m.team)))bad('경기 상대');
  const live=own(raw,'live');if(live!==undefined){const cleaned=cleanManagerLive(m,live,pack);if(!cleaned)bad('진행 경기 형식');m.live=cleaned;}
  return migrateFiveStockRatings(m,pack);
}

const TOGGLES = ['sound', 'calm', 'left'];
export const emptySave = () => ({ v: SAVE_VERSION, settings: { sound: true, calm: false, left: false }, taught: {}, careers: {}, play: {}, hall: [] });
export const emptyPlay = () => ({ w: 0, d: 0, l: 0, cups: 0, last: null, live: null, cup: null, cupLive: null });
/** 일반 경기 기록. 진행 중인 경기와 토너먼트는 규칙에 맞을 때만 받는다. 맞지 않으면 던진다. */
export function cleanPlay(v, pack) {
  const T = int(0, pack.teams.length - 1), S = pack.sport, n = int(0, 99999), out = obj({ w: n, d: n, l: n, cups: n, last: maybe(obj({ us: T, them: T, level: one(Object.keys(S.levels).filter((k) => k !== 'mate')), len: one(S.match.lengths), ...(pack.id==='five'?{offense:opt(one(['adaptive','five-out','four-out'])),defense:opt(one(['man','zone-23','zone-32']))}:{}) })) })(v);
  const live = own(v, 'live'), cup = own(v, 'cup'), cl = own(v, 'cupLive'); out.live = live ? pack.match.clean(live) : null; out.cup = cup ? cleanCup(cup, pack, S.match.lengths) : null; out.cupLive = cl ? pack.match.clean(cl) : null;
  if (out.live?.cup || (out.cupLive && (!out.cupLive.cup || !out.cup || out.cup.us !== out.cupLive.us || rivalOf(out.cup) !== out.cupLive.them))) bad('경기와 대진이 다름');
  return out;
}
const hallRow = (packs) => (v) => {
  const pack = packs[own(v, 'sport')] || bad('종목');
  return obj({ sport: one([pack.id]), name: text(NAME_MAX), no: int(0, 99), pos: one(pack.sport.positions.map((p) => p.id)), type: one(pack.sport.types.map((t) => t.id)), look, team: int(-1, pack.teams.length - 1), score: int(0, 5000), grade: text(20), hall: bool, peak: num(0, 99), seasons: int(0, 40), rings: int(0, 40), mvp: int(0, 40), pts: int(0, 999999), seed: int(0, 0xffffffff) })(v);
};
export function cleanSave(raw, packs) {
  const out = emptySave(), set = own(raw, 'settings');
  for (const k of [...TOGGLES,'guide','minimap','hud']) if (typeof own(set, k) === 'boolean') out.settings[k] = set[k];
  for (const [key,values] of Object.entries({theme:['classic','arena','pitch'],quality:['low','normal','high'],fps:[30,60,120],sensitivity:['steady','normal','quick']})) if(values.includes(own(set,key)))out.settings[key]=set[key];
  for (const id in packs) if (own(raw, 'taught') === true ? id === 'five' : own(own(raw, 'taught'), id) === true) out.taught[id] = true; // 처음 판은 농구 하나만 있던 때라 참거짓이었다
  for (const id in packs) { const r = own(own(raw, 'careers'), id); if (r) { const c = cleanCareer(r, packs[id]); if (c) out.careers[id] = c; } }
  for (const id in packs) { const r = own(own(raw, 'play'), id); if (r && packs[id].match) { try { out.play[id] = cleanPlay(r, packs[id].exhibition || packs[id]); } catch { /* 형식이 다르면 버리고 parseSave가 원본을 남긴다 */ } } }
  const managers=own(raw,'managers');if(managers&&typeof managers==='object'){out.managers={};for(const id in packs){const m=own(managers,id);if(m){try{out.managers[id]=cleanManager(m,packs[id]);}catch{/* invalid save retained as backup by parseSave */}}}}
  const hall = own(raw, 'hall');
  if (Array.isArray(hall)) for (const h of hall.slice(0, MAX_HALL)) { try { out.hall.push(hallRow(packs)(h)); } catch { /* 형식이 다른 줄은 버린다 */ } }
  return out;
}
/** broken이 참이면 읽지 못한 커리어가 있다는 뜻이라 원본을 따로 보관해야 한다. */
export function parseSave(str, packs) {
  if (str == null || str === '') return { save: emptySave(), broken: false };
  if (typeof str !== 'string' || str.length > MAX_SAVE_BYTES) return { save: emptySave(), broken: true };
  try {
    const raw = JSON.parse(str), save = cleanSave(raw, packs), had = own(raw, 'careers'), games = own(raw, 'play'), rows = own(raw, 'hall');
    const lost = !raw || typeof raw !== 'object' || (had && typeof had === 'object' && Object.keys(had).some((k) => had[k] && !save.careers[k])) || (games && typeof games === 'object' && Object.keys(games).some((k) => games[k] && !save.play[k])) || (Array.isArray(rows) && rows.length > save.hall.length) || (own(raw,'managers')&&typeof own(raw,'managers')==='object'&&Object.keys(raw.managers).some(k=>raw.managers[k]&&!save.managers?.[k]));
    return { save, broken: !!lost };
  } catch { return { save: emptySave(), broken: true }; }
}
export const exportSave = (save) => JSON.stringify({ kind: SAVE_KIND, ...save });
/** 내보낸 파일만 받는다. 하나라도 읽지 못하면 null이라 지금 기록을 덮지 않는다. */
export function importSave(str, packs) {
  const { save, broken } = parseSave(str, packs);
  if (broken) return null;
  try { return own(JSON.parse(str), 'kind') === SAVE_KIND ? save : null; } catch { return null; }
}
/** 은퇴한 커리어를 명예의 전당에 남기고 자리를 비운다. 같은 커리어를 두 번 넣지 않는다. */
export function retireTo(save, id, pack) {
  const c = save.careers[id]; if (!c || c.phase !== 'done') return save;
  const l = legacyOf(c, pack), careers = { ...save.careers }; delete careers[id];
  const entry = { sport: id, name: c.p.name, no: c.p.no, pos: c.p.pos, type: c.p.type, look: { ...c.p.look }, team: c.team, score: l.score, grade: l.grade, hall: l.hall, peak: l.peak, seasons: l.seasons, rings: l.count.ring || 0, mvp: l.count.mvp || 0, pts: Math.max(0, l.tot[pack.lineLabels[0][0]] || 0), seed: c.seed };
  return { ...save, careers, hall: [entry, ...save.hall].sort((a, b) => b.score - a.score).slice(0, MAX_HALL) };
}

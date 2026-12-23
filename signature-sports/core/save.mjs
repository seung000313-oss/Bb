// 저장값은 사용자가 고칠 수 있는 입력이다. 아래 형식과 다르면 커리어를 받지 않고, 맞는 값만 새 객체로 옮긴다.
import { legacyOf } from './career/deals.mjs';
import { cleanCup, rivalOf } from './play/cup.mjs';

export const SAVE_VERSION = 1;
export const MAX_SAVE_BYTES = 300000;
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
const look = obj(Object.fromEntries(Object.entries(LOOK).map(([k, n]) => [k, int(0, n - 1)])));
export const NAME_MAX = 10;
export const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);

function schema(pack) {
  const S = pack.sport, stats = S.stats.map((s) => s.id), T = pack.teams.length - 1, keys = pack.lineLabels.map((l) => l[0]), ev = pack.events.map((e) => e.id);
  const team = int(0, T), opp = int(0, Math.max(T, pack.amTeams.length - 1)), n = num(-1e6, 1e6), st = full(stats, num(0, 99)), traits = pack.traits.map((t) => t.id);
  const award = obj({ id: text(12), label: text(20), key: opt(one(keys)) });
  const rowOf = obj({
    no: int(1, 60), age: int(15, 60), pro: bool, team: int(-1, T), am: int(-1, 99), gp: int(0, 200), w: int(0, 200), l: int(0, 200), d: opt(int(0, 200)), rank: int(0, 60), avg: full(keys, num(0, 200)), min: num(0, 120),
    ovr: num(0, 99), aw: list(award, 20), post: int(-1, 6), pay: num(0, 500), cw: int(0, 60), cl: int(0, 60),
  });
  const post = obj({
    round: int(0, 5), mine: list(team, 8, 1), other: list(team, 8), w: int(0, 4), l: int(0, 4), opp: team, results: list(row(team, int(0, 4), int(0, 4)), 4), cw: int(0, 9), cl: int(0, 9),
    nextMine: list(team, 8, 1), nextOther: list(team, 8), done: opt(one(['out', 'champion'])),
  });
  const board = map(keys, list(row(text(40), int(-1, T), num(0, 200), bool), 5));
  const cards = {
    event: obj({ id: one(ev), pick: opt(int(0, 5)), good: opt(bool), text: opt(text(200)), delta: opt(list(row(text(12), n), 8)) }),
    clutch: obj({ opp, playoff: bool, game: pack.clutch.clean, res: maybe(() => null) }),
    clutchEnd: obj({ opp, playoff: bool, game: pack.clutch.clean, res: obj({ win: bool, star: bool, tie: bool, draw: opt(bool), box: map(pack.clutch.boxKeys, int(0, 99)) }) }),
    summary: obj({ row: rowOf, delta: full(stats, num(-99, 99)), from: num(0, 99), to: num(0, 99), board: maybe(board), sup: bool }),
    trait: obj({ ids: list(one(traits), 5, 1) }), sig: obj({ ids: list(one(traits), 5, 1) }),
    draft: obj({ pick: maybe(int(1, 60)), team, years: int(1, 6), pay: num(0, 500) }),
    offers: obj({ list: list(obj({ team, pay: num(0, 500), years: int(1, 6), note: text(40), rank: int(1, 20), power: num(0, 99) }), 5, 1) }),
    retire: obj({ must: bool }), block: maybe(() => null), playoff: maybe(() => null), done: () => null,
  };
  const base = obj({
    v: int(1, 1), sport: one([pack.id]), seed: int(0, 0xffffffff), rng: int(0, 0xffffffff),
    p: obj({ name: text(NAME_MAX), no: int(0, 99), pos: one(S.positions.map((p) => p.id)), type: one(S.types.map((t) => t.id)), look, h: int(140, 240), age: int(16, 60), st, pot: num(0.3, 1.6), sup: bool, traits: list(one(traits), 6), sig: maybe(one(traits)) }),
    s: full(['coach', 'fame', 'chem', 'cond'], num(0, 100)), stage: one(['am', 'pro']), pro: int(0, 40), team: int(-1, T), amTeam: int(0, pack.amTeams.length - 1), con: maybe(obj({ years: int(0, 6), pay: num(0, 500) })),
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

const TOGGLES = ['sound', 'calm', 'left'];
export const emptySave = () => ({ v: SAVE_VERSION, settings: { sound: true, calm: false, left: false }, taught: {}, careers: {}, play: {}, hall: [] });
export const emptyPlay = () => ({ w: 0, d: 0, l: 0, cups: 0, last: null, live: null, cup: null, cupLive: null });
/** 일반 경기 기록. 진행 중인 경기와 토너먼트는 규칙에 맞을 때만 받는다. 맞지 않으면 던진다. */
export function cleanPlay(v, pack) {
  const T = int(0, pack.teams.length - 1), S = pack.sport, n = int(0, 99999), out = obj({ w: n, d: n, l: n, cups: n, last: maybe(obj({ us: T, them: T, level: one(Object.keys(S.levels).filter((k) => k !== 'mate')), len: one(S.match.lengths) })) })(v);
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
  for (const k of TOGGLES) if (typeof own(set, k) === 'boolean') out.settings[k] = set[k];
  for (const id in packs) if (own(raw, 'taught') === true ? id === 'five' : own(own(raw, 'taught'), id) === true) out.taught[id] = true; // 처음 판은 농구 하나만 있던 때라 참거짓이었다
  for (const id in packs) { const r = own(own(raw, 'careers'), id); if (r) { const c = cleanCareer(r, packs[id]); if (c) out.careers[id] = c; } }
  for (const id in packs) { const r = own(own(raw, 'play'), id); if (r && packs[id].match) { try { out.play[id] = cleanPlay(r, packs[id]); } catch { /* 형식이 다르면 버리고 parseSave가 원본을 남긴다 */ } } }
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
    const lost = !raw || typeof raw !== 'object' || (had && typeof had === 'object' && Object.keys(had).some((k) => had[k] && !save.careers[k])) || (games && typeof games === 'object' && Object.keys(games).some((k) => games[k] && !save.play[k])) || (Array.isArray(rows) && rows.length > save.hall.length);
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

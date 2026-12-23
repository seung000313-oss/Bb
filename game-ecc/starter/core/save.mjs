// 저장값은 사용자가 고칠 수 있는 입력이다. 아는 필드만 골라 새 객체로 옮긴다.
export const SAVE_VERSION = 1;
export const MAX_SAVE_BYTES = 20000;
const OUTCOMES = new Set(['goal', 'save', 'post', 'miss']);
const int = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
const own = (o, k) => (o && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined);

export const emptySave = () => ({
  v: SAVE_VERSION, wins: 0, losses: 0, draws: 0, streak: 0, best: 0, unlocked: 0,
  settings: { sound: true, calm: false }, match: null,
});

function cleanMatch(m, limits) {
  const seed = own(m, 'seed'), rng = own(m, 'rng'), opp = own(m, 'opp'), me = own(m, 'me'), cpu = own(m, 'cpu');
  const u32 = (v) => Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
  const log = (a) => Array.isArray(a) && a.length <= limits.maxRounds && a.every((o) => OUTCOMES.has(o));
  if (!u32(seed) || !u32(rng) || !Number.isInteger(opp) || opp < 0 || opp >= limits.opponents) return null;
  if (!log(me) || !log(cpu) || (me.length !== cpu.length && me.length !== cpu.length + 1)) return null;
  return { seed, rng, opp, me: [...me], cpu: [...cpu] };
}

export function cleanSave(raw, limits) {
  const out = emptySave();
  for (const k of ['wins', 'losses', 'draws', 'streak', 'best']) out[k] = int(own(raw, k), 999999);
  out.unlocked = Math.min(int(own(raw, 'unlocked'), 999), limits.opponents - 1);
  const set = own(raw, 'settings');
  if (typeof own(set, 'sound') === 'boolean') out.settings.sound = set.sound;
  if (typeof own(set, 'calm') === 'boolean') out.settings.calm = set.calm;
  out.match = cleanMatch(own(raw, 'match'), limits);
  return out;
}

export function parseSave(text, limits) {
  if (typeof text !== 'string' || text.length > MAX_SAVE_BYTES) return emptySave();
  try { return cleanSave(JSON.parse(text), limits); } catch { return emptySave(); }
}

/** 끝난 경기를 전적에 넣는다. 경기를 비우므로 같은 결과로 두 번 불러도 한 번만 는다. */
export function applyResult(save, winner, limits) {
  if (!save.match) return save;
  const s = { ...save, match: null };
  if (winner === 'me') {
    s.wins++; s.streak++; s.best = Math.max(s.best, s.streak);
    if (save.match && save.match.opp === s.unlocked) s.unlocked = Math.min(s.unlocked + 1, limits.opponents - 1);
  } else if (winner === 'cpu') { s.losses++; s.streak = 0; } else s.draws++;
  return s;
}

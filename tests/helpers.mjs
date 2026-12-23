import fs from 'node:fs';
import { fivePack } from '../core/five/pack.mjs';
import { elevenPack } from '../core/eleven/pack.mjs';
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), 'utf8'));
export const fiveData = () => ({ tuning: read('five/tuning.json'), moments: read('five/moments.json') });
export const loadPack = () => fivePack({ ...fiveData(), league: read('five/league.json'), traits: read('five/traits.json'), names: read('names.json'), career: read('career.json'), events: read('events.json') });
export const FORM = { name: '한도윤', no: 7, pos: 'SG', type: 'shooter', h: 196, look: { skin: 1, hair: 1, color: 0, beard: 0, band: 0 } };
export const flat = (v, h = 198) => ({ r: Object.fromEntries(['three', 'mid', 'finish', 'pass', 'handle', 'speed', 'defense', 'rebound'].map((k) => [k, v])), h, name: 'x' });
export const squad = (me, others = 76, eff = {}) => ({ me: flat(me), mates: Array(4).fill(flat(others)), foes: Array(5).fill(flat(others)), eff });
export const elevenData = () => ({ tuning: read('eleven/tuning.json'), moments: read('eleven/moments.json') });
export const side11 = (v) => Array.from({ length: 11 }, (_, i) => ({ name: `p${i}`, no: i + 1, h: 182, r: { shot: v, pass: v, dribble: v, speed: v, defend: v, power: v } }));
export const flat11 = side11;
export const squad11 = (me, others = 78, slot = 9) => ({ me: side11(me)[slot], slot, mates: side11(others).filter((_, i) => i !== slot), foes: side11(others), eff: {} });
/** 커리어 없이 경기만 돌릴 때 쓰는 축구 묶음 */
export const elevenPackLite = () => ({ id: 'eleven', sport: elevenData().tuning, data: elevenData(), teams: read('eleven/league.json').teams });
export const loadEleven = () => elevenPack({ ...elevenData(), league: read('eleven/league.json'), traits: read('eleven/traits.json'), names: read('names.json'), career: read('career.json'), own: read('eleven/career.json'), events: [...read('events.json'), ...read('eleven/events.json')] });
export const FORM11 = { ...FORM, pos: 'ST', type: 'finisher', h: 183 };

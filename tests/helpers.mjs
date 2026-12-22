import fs from 'node:fs';
import { fivePack } from '../core/five/pack.mjs';
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), 'utf8'));
export const fiveData = () => ({ tuning: read('five/tuning.json'), moments: read('five/moments.json') });
export const loadPack = () => fivePack({ ...fiveData(), league: read('five/league.json'), traits: read('five/traits.json'), names: read('names.json'), career: read('career.json'), events: read('events.json') });
export const FORM = { name: '한도윤', no: 7, pos: 'SG', type: 'shooter', h: 196, look: { skin: 1, hair: 1, color: 0, beard: 0, band: 0 } };
export const flat = (v, h = 198) => ({ r: Object.fromEntries(['three', 'mid', 'finish', 'pass', 'handle', 'speed', 'defense', 'rebound'].map((k) => [k, v])), h, name: 'x' });
export const squad = (me, others = 76, eff = {}) => ({ me: flat(me), mates: Array(4).fill(flat(others)), foes: Array(5).fill(flat(others)), eff });

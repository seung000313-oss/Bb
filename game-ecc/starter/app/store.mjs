import { cleanSave, emptySave, parseSave } from '../core/save.mjs';
import { GAME_ID } from './config.mjs';

// 같은 도메인에 다른 게임이 있어도 섞이지 않게 게임 ID를 키에 넣는다.
const KEY = `${GAME_ID}:save`;
export function load(limits) {
  try { return parseSave(localStorage.getItem(KEY) ?? '{}', limits); } catch { return emptySave(); }
}
export function store(save, limits) {
  try { localStorage.setItem(KEY, JSON.stringify(cleanSave(save, limits))); return true; } catch { return false; }
}

import { emptySave, exportSave, importSave, parseSave } from '../core/save.mjs';
import { GAME_ID } from './config.mjs';

// 같은 도메인에 다른 게임이 있어도 섞이지 않게 게임 ID를 키에 넣는다.
export const KEY = `${GAME_ID}:save`, BROKEN = `${GAME_ID}:broken`;
/** 읽지 못한 저장값은 덮어쓰기 전에 원본을 따로 남긴다. */
export function load(packs) {
  try {
    const str = localStorage.getItem(KEY), r = parseSave(str, packs);
    if (r.broken) { try { localStorage.setItem(BROKEN, str); } catch { /* 자리가 없으면 원본 보관만 포기한다 */ } }
    return r;
  } catch { return { save: emptySave(), broken: false }; }
}
export function store(save, packs) {
  try { const checked = parseSave(JSON.stringify(save), packs); if (checked.broken) return false; localStorage.setItem(KEY, JSON.stringify(checked.save)); return true; } catch { return false; }
}
export function download(save) {
  const url = URL.createObjectURL(new Blob([exportSave(save)], { type: 'application/json' })), a = document.createElement('a');
  a.href = url; a.download = `${GAME_ID}-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
export async function upload(file, packs) { return file && file.size < 1500000 && /\.json$/i.test(file.name) && (!file.type || file.type === 'application/json' || file.type === 'text/json') ? importSave(await file.text(), packs) : null; }

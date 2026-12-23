// 일반 경기 기록을 저장값에 반영한다. 끝난 경기는 전적에 한 번만 더한다.
import { advance, champion } from './cup.mjs';
/** play: 저장된 기록, m: 경기, w: 이긴 쪽(0 우리, 1 상대, -1 무승부) */
export function record(play, m, w, pack) {
  const key = m.cup ? 'cupLive' : 'live'; if (m.phase === 'over' && !play[key]) return play; // 이미 더한 경기다
  const p = { ...play };
  if (m.phase !== 'over') { p[key] = m; return p; }
  p[key] = null; p[w === 0 ? 'w' : w === 1 ? 'l' : 'd']++;
  if (m.cup) { p.cup = advance(p.cup, w === 0, pack); if (champion(p.cup) === m.us) p.cups++; }
  return p;
}

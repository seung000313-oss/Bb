// 두 팀이 입을 색과 선수마다의 몸 색. 색이 비슷하면 상대는 흰색이나 어두운 색을 입는다.
import { BAND, HAIR, SKIN } from '../face.mjs';
import { kitOf } from '../court/people.mjs';
import { farHex } from '../ui.mjs';
/** teamOf(p)는 0(우리) 또는 1(상대) */
export function dress(us, them, teamOf, extra = () => ({})) {
  const a = us.kit[0]; let b = them.kit[0], bt = them.kit[1]; if (farHex(a, b) < 130) { b = farHex(a, '#f4f5f7') > 130 ? '#f4f5f7' : '#20262e'; bt = them.kit[0]; }
  const skin = (p) => SKIN[1 + ((p.name.length * 7 + (p.no || 0)) % 3)], memo = new Map(), at = us.kit[1];
  const make = (p) => { const t = teamOf(p), k = kitOf(t ? b : a, t ? bt : at, p.look ? SKIN[p.look.skin] : skin(p), p.look, BAND, HAIR); return { ...k, ...extra(p, k) }; };
  const of = (p) => { if (!memo.has(p)) memo.set(p, make(p)); return memo.get(p); }; of.colors = [a, b]; return of;
}

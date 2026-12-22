// 능력치 → 한 경기 평균 기록. 내 선수와 리그 선수에게 같은 식을 쓰므로 순위를 공정하게 비교할 수 있다.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const curve = ([lo, hi, pow], r) => lo + (hi - lo) * clamp((r - 45) / 52, 0, 1.05) ** pow;
export function lineOf(st, ovr, min, h, T) {
  const tall = clamp(0.55 + (h - 185) / 45, 0.5, 1.12); // 리바운드와 블록은 키가 함께 정한다
  const L = T.line, m = min / 36, use = 0.86 + clamp((ovr - 70) / 100, -0.15, 0.25);
  const shot = Math.max(st.three * 0.45 + st.mid * 0.3 + st.finish * 0.25, st.finish * 0.6 + st.mid * 0.25 + st.handle * 0.15, st.three * 0.3 + st.finish * 0.4 + st.speed * 0.3);
  return {
    pts: curve(L.pts, shot * 0.8 + ovr * 0.2) * m * use, reb: curve(L.reb, st.rebound) * m * tall, ast: curve(L.ast, st.pass * 0.7 + st.handle * 0.3) * m,
    stl: curve(L.stl, st.defense * 0.6 + st.speed * 0.4) * m, blk: curve(L.blk, st.defense * 0.45 + st.rebound * 0.55) * m * tall ** 2, tpm: curve(L.tpm, st.three) * m,
  };
}
export const LINE = [['pts', '득점'], ['reb', '리바운드'], ['ast', '어시스트'], ['stl', '스틸'], ['blk', '블록'], ['tpm', '3점 성공']];
export const valueOf = (l) => l.pts + l.reb * 1.1 + l.ast * 1.5 + l.stl * 2.2 + l.blk * 2;
export const guardOf = (l, st) => l.stl * 6 + l.blk * 5 + st.defense * 0.35;

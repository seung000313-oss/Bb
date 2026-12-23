// 능력치 → 한 경기 평균 기록. 내 선수와 리그 선수에게 같은 식을 쓴다.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const curve = ([lo, hi, pow], r) => lo + (hi - lo) * clamp((r - 45) / 50, 0, 1.05) ** pow;
export function lineOf(st, ovr, min, pos, T) {
  const L = T.line, m = min / 90, use = 0.86 + clamp((ovr - 70) / 100, -0.15, 0.25);
  const [at, by, cut] = L.role[pos] || [1, 1, 1]; // 자리마다 골문 앞에 서는 시간, 마지막 패스를 할 기회, 뺏을 기회가 다르다
  return {
    goal: curve(L.goal, st.shot * 0.7 + st.speed * 0.15 + st.dribble * 0.15) * m * use * at, assist: curve(L.assist, st.pass * 0.65 + st.dribble * 0.35) * m * use * by,
    key: curve(L.key, st.pass * 0.8 + st.dribble * 0.2) * m, win: curve(L.win, st.defend * 0.75 + st.power * 0.25) * m * cut,
  };
}
export const LINE = [['goal', '득점'], ['assist', '도움'], ['key', '기회 창출'], ['win', '공 뺏기']];
export const valueOf = (l) => l.goal * 34 + l.assist * 27 + l.key * 2.4 + l.win * 6.5;
export const guardOf = (l, st) => l.win * 6 + st.defend * 0.5;

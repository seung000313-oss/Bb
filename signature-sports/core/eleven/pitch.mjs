// 경기장 좌표와 대형. 가로 x는 -34~34, 세로 y는 0~105. 0번 팀은 항상 y=0 쪽 골문을, 1번 팀은 y=105 쪽을 공격한다.
export const hyp = (x, y) => Math.sqrt(x * x + y * y);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, k) => a + (b - a) * k;
export const far = (a, b) => hyp(a.x - b.x, a.y - b.y);
export const LEN = 105, WID = 34;
/** 상대 골문까지 남은 세로 거리 */
export const ahead = (team, y) => (team ? LEN - y : y);
/** 팀 기준 깊이를 경기장 y로 */
export const toY = (team, d) => (team ? LEN - d : d);
export const goalOf = (team) => ({ x: 0, y: team ? LEN : 0 }); // team이 공격하는 골문
export const maxSpeed = (p, T) => T.move.base + T.move.perSpeed * p.r.speed;

// 4-3-3. [가로, 줄(0 수비선 ~ 1 최전방)]. 순서는 data/eleven/league.json의 선발과 같다.
export const SHAPE = [[0, -1], [-23, 0.13], [-8, 0], [8, 0], [23, 0.13], [0, 0.3], [-12, 0.52], [12, 0.52], [-23, 0.88], [0, 1], [23, 0.88]];
export const SLOT_POS = ['GK', 'FB', 'CB', 'CB', 'FB', 'CM', 'CM', 'CM', 'WG', 'ST', 'WG'];
/** 공 위치에 맞춘 i번 자리. have는 우리가 공을 가졌는지. */
export function slotAt(team, i, ball, have) {
  const [bx, lane] = SHAPE[i], d = ahead(team, ball.y), m = team ? -1 : 1;
  const back = have ? clamp(d + 21, 44, 86) : clamp(d + 11, 52, 96), front = have ? clamp(d - 22, 9, 62) : back - 36;
  const x = bx * m * (have ? 1 : 0.66) + ball.x * (have ? 0.16 : 0.42);
  return { x: clamp(x, -31, 31), y: toY(team, lerp(back, front, lane)) };
}
/** 오프사이드 줄: 상대의 뒤에서 두 번째 선수(또는 공)의 깊이 */
export function offsideLine(s, team) {
  let a = 999, b = 999; // 가장 뒤, 그다음
  for (const p of s.p) if (!p.dismissed&&p.team !== team) { const d = ahead(team, p.y); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
  return Math.min(b, ahead(team, s.ball.y), LEN / 2);
}
/** 점 p에서 선분 a→b까지의 거리와, 선분 위의 비율 */
export function lane(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1e-6, k = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l, 0, 1);
  return { d: hyp(p.x - a.x - dx * k, p.y - a.y - dy * k), k };
}

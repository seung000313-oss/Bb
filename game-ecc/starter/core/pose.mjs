// 사람의 관절 위치를 여기서만 계산한다. 2D, 3D, 다시보기, 편집 도구가 모두 이 함수를 쓴다.
// 손 위치(hand)가 판정 기준이다. 몸은 손에서 거꾸로 정한다.
export const REACT = 0.12; // 준비 자세에서 뛰는 자세로 넘어가는 시간(초)

/** since: 몸을 날린 뒤 지난 시간(초). 아직이면 음수. idle: 준비 자세의 흔들림에 쓰는 시계(초) */
export function keeperPose(hand, since, idle = 0) {
  const k = Math.min(1, Math.max(0, since / REACT)), go = k * k * (3 - 2 * k);
  const reach = Math.min(1, Math.abs(hand.x) / 1.6), dir = Math.sign(hand.x) || 1;
  const bob = Math.sin(idle * 5) * 0.03 * (1 - go);
  const hip = { x: hand.x - dir * reach * 0.95, y: 0.85 + bob - reach * 0.15 + Math.max(0, hand.y - 1.2) * 0.5 * reach };
  const neck = { x: hip.x + (hand.x - hip.x) * 0.55 * reach, y: hip.y + 0.58 * (1 - reach * 0.55) };
  const mix = (a, b) => a + (b - a) * go;
  return {
    hip, neck,
    head: { x: neck.x + (hand.x - hip.x) * 0.12, y: neck.y + 0.42 - reach * 0.1 },
    feet: [-1, 1].map((s) => ({ x: hip.x - dir * reach * 0.75 + s * 0.24, y: 0.05 + reach * (s > 0 ? 0.5 : 0.1) })),
    hands: [-1, 1].map((s) => ({ x: mix(s * 0.62, hand.x), y: mix(1.0 + bob, hand.y + s * 0.13) })),
  };
}

// 슛 성공 확률과 공의 위치. 화면(app/five/scene.mjs)은 여기서 준 위치를 그대로 그린다.
export const hyp = (x, y) => Math.sqrt(x * x + y * y); // Math.hypot보다 훨씬 빠르다
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const hoopDist = (p, C) => hyp(p.x, p.y - C.hoopY);
export const isThree = (p, C) => (p.y <= C.cornerY ? Math.abs(p.x) >= C.corner : hoopDist(p, C) >= C.arc);
export function zoneOf(p, T) {
  if (isThree(p, T.court)) return 'three';
  return hoopDist(p, T.court) <= T.shot.rimRange ? 'rim' : 'mid';
}
export const SKILL = { three: 'three', mid: 'mid', rim: 'finish' };

/** 손을 떼야 하는 시각과 초록 구간의 절반 폭(초) */
export function meter(zone, skill, contest, eff, T) {
  const S = T.shot;
  return { ideal: zone === 'rim' ? S.idealRim : S.ideal, half: (S.winBase + S.winPer * skill) * (1 - contest * 0.35) * (1 + (eff.green || 0)), end: S.end };
}
export function gradeOf(err, half, T) {
  const e = Math.abs(err);
  return e <= half ? 'perfect' : e <= half * T.shot.good ? 'good' : e <= half * T.shot.ok ? 'ok' : 'bad';
}
/** 수비 방해 0~1. 거리와 점프로 정한다. */
export function contestOf(dist, up, defense, T) {
  const S = T.shot;
  return clamp((S.contestFar - dist) / S.contestSpan, 0, 1) * (up ? 1 : S.stand) * (0.72 + defense * 0.004);
}
export function makeChance({ zone, dist, skill, contest, grade, moving = 0, eff = {} }, T) {
  const S = T.shot, [a, b] = S[zone];
  let p = a + b * skill + (eff[zone] || 0);
  if (zone === 'three' && dist > S.deepFrom) p -= (dist - S.deepFrom) * S.deepLoss * (1 - (eff.deep || 0));
  p *= 1 - contest * S.cut[zone] * (1 - (eff.tough || 0));
  p *= S.timing[grade] * (1 - moving * S.moveLoss);
  return clamp(p + (eff.any || 0), S.min, S.max);
}

const G = 9.8;
/** 공 궤적. t는 손을 떠난 뒤의 시간. 들어간 공은 그물 아래로, 빗나간 공은 림에서 튄다. */
export function makeFlight(from, h0, made, rng, C) {
  const d = hoopDist(from, C), T = 0.42 + 0.108 * d, a = rng.range(0, Math.PI * 2);
  const off = made ? 0 : 0.27;
  const to = { x: Math.cos(a) * off, y: C.hoopY + Math.sin(a) * off, z: C.rimH + (made ? 0 : 0.06) };
  const vz = (to.z - h0) / T + (G * T) / 2;
  return { from: { x: from.x, y: from.y, z: h0 }, to, T, vz, made, out: { x: Math.cos(a) * 2.2, y: Math.sin(a) * 1.6 + 1, z: 2.6 } };
}
export function flightAt(f, t) {
  if (t <= f.T) {
    const k = t / f.T;
    return { x: f.from.x + (f.to.x - f.from.x) * k, y: f.from.y + (f.to.y - f.from.y) * k, z: f.from.z + f.vz * t - (G * t * t) / 2 };
  }
  const s = t - f.T;
  if (f.made) return { x: f.to.x, y: f.to.y, z: Math.max(0.12, f.to.z - 1.2 * s - (G * s * s) / 2) };
  return { x: f.to.x + f.out.x * s, y: Math.max(0.2, f.to.y + f.out.y * s), z: Math.max(0.12, f.to.z + f.out.z * s - (G * s * s) / 2) };
}
export const passTime = (p) => hyp(p.to.x - p.from.x, p.to.y - p.from.y) / p.speed;
export function passAt(p, t) {
  const k = clamp(t / passTime(p), 0, 1);
  const z=p.style==='lob'?1.35+Math.sin(k*Math.PI)*1.9:p.style==='bounce'?0.15+1.2*Math.abs(2*k-1):1.35+Math.sin(k*Math.PI)*.35;
  return { x: p.from.x + (p.to.x - p.from.x) * k, y: p.from.y + (p.to.y - p.from.y) * k, z };
}

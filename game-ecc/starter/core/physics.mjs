// 공과 골키퍼의 위치를 시간의 함수로만 정한다.
// 판정(resolve)과 화면(app/render.mjs)이 같은 함수를 쓰므로 보이는 것과 결과가 어긋나지 않는다.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const flightTime = (kick, B) => B.field.distance / kick.speed;

export function ballAt(kick, t, B) {
  const T = flightTime(kick, B);
  const g = B.field.gravity;
  const vy = (kick.y - B.ball.radius + 0.5 * g * T * T) / T;
  return {
    x: kick.x * (t / T),
    y: Math.max(B.ball.radius, B.ball.radius + vy * t - 0.5 * g * t * t),
    z: B.field.distance * (t / T),
  };
}

export function keeperAt(dive, t, B) {
  const home = { x: 0, y: B.keeper.homeY };
  if (!dive) return home;
  const dx = dive.x - home.x, dy = dive.y - home.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return home;
  const k = clamp(((t - dive.t) * B.keeper.speed) / len, 0, 1);
  return { x: home.x + dx * k, y: home.y + dy * k };
}

export function resolve(kick, dive, B) {
  const T = flightTime(kick, B);
  const b = ballAt(kick, T, B), k = keeperAt(dive, T, B);
  const { halfWidth: w, height: h } = B.goal, r = B.ball.radius;
  if (Math.hypot(b.x - k.x, b.y - k.y) < B.keeper.reach) return 'save';
  if (Math.abs(b.x) > w + r || b.y > h + r) return 'miss';
  if (Math.abs(b.x) > w - r || b.y > h - r) return 'post';
  return 'goal';
}

// 조준점과 게이지 값으로 실제 공을 만든다. 플레이어와 컴퓨터가 같은 함수를 쓴다.
export function makeKick({ x, y, gauge }, rng, B) {
  const p = clamp(gauge, 0, 1);
  const [lo, hi] = B.kick.sweet;
  const off = p < lo ? (lo - p) * B.kick.underSpread : p > hi ? (p - hi) * B.kick.overSpread : 0;
  const sd = B.kick.baseSpread + off;
  return {
    x: x + rng.normal(0, sd),
    y: Math.max(B.ball.radius, y + rng.normal(p > hi ? off * 0.8 : 0, sd * 0.7)),
    speed: B.kick.minSpeed + (B.kick.maxSpeed - B.kick.minSpeed) * p,
  };
}

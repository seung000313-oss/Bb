// 경기 규칙. 화면, 저장소, 시계를 모른다. 입력 상태를 바꾸지 않고 새 상태를 돌려준다.
import { makeRng } from './rng.mjs';
import { makeKick, resolve } from './physics.mjs';

export const createMatch = ({ seed, opp }) => ({ seed: seed >>> 0, rng: seed >>> 0, opp, me: [], cpu: [] });
export const goals = (log) => log.filter((o) => o === 'goal').length;
export const turnOf = (s) => (s.me.length > s.cpu.length ? 'cpu' : 'me');

export function winnerOf(s, rules) {
  const a = goals(s.me), b = goals(s.cpu), R = rules.rounds;
  if (s.me.length <= R && s.cpu.length <= R) {
    if (a > b + (R - s.cpu.length)) return 'me';
    if (b > a + (R - s.me.length)) return 'cpu';
  }
  if (s.me.length >= R && s.me.length === s.cpu.length) {
    if (a !== b) return a > b ? 'me' : 'cpu';
    if (s.me.length >= rules.maxRounds) return 'draw';
  }
  return null;
}

export function shootTurn(s, input, data) {
  const { balance: B } = data, opp = data.opponents[s.opp], rng = makeRng(s.rng);
  const kick = makeKick(input, rng, B);
  const read = rng.chance(opp.read);
  const side = rng.chance(0.5) ? 1 : -1;
  const W = B.goal.halfWidth;
  const dive = {
    x: read ? kick.x + rng.normal(0, opp.readError) : side * rng.range(0.8, W),
    y: read ? kick.y + rng.normal(0, opp.readError) : rng.range(0.3, 2),
    t: Math.max(0, rng.normal(opp.reaction, 0.03)),
  };
  const outcome = resolve(kick, dive, B);
  return { state: { ...s, rng: rng.state, me: [...s.me, outcome] }, kick, dive, outcome };
}

function cpuKick(s, data) {
  const { balance: B } = data, opp = data.opponents[s.opp], rng = makeRng(s.rng);
  const side = rng.chance(0.5) ? 1 : -1;
  const [lo, hi] = B.kick.sweet;
  const kick = makeKick({
    x: side * rng.range(1.2, opp.corner), y: rng.range(0.2, 1.9),
    gauge: rng.normal((lo + hi) / 2, opp.gaugeError),
  }, rng, B);
  return { kick, rng };
}

// 화면이 공을 먼저 보여 줘야 하므로 상태를 바꾸지 않고 미리 본다. saveTurn이 같은 공을 다시 만든다.
export const peekCpuKick = (s, data) => cpuKick(s, data).kick;

export function saveTurn(s, dive, data) {
  const { kick, rng } = cpuKick(s, data);
  const outcome = resolve(kick, dive, data.balance);
  return { state: { ...s, rng: rng.state, cpu: [...s.cpu, outcome] }, kick, dive, outcome };
}

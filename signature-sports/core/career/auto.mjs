// 자동 진행. '빠른 시즌'과 밸런스 측정이 같이 쓴다.
import { act } from './flow.mjs';
import { makeRng } from '../rng.mjs';

export function autoAction(c, pack, rng, policy = 'sane') {
  switch (c.phase) {
    case 'block': {
      const g = pack.sport.groups; if (policy === 'rest') return { type: 'train', id: 'rest' };
      if (c.s.cond < (policy === 'grind' ? 0 : 52)) return { type: 'train', id: 'rest' };
      if (g.some((x) => x.id === policy)) return { type: 'train', id: policy }; // 고른 훈련을 이어 간다
      return { type: 'train', id: g[Math.floor(rng.next() * g.length)].id };
    }
    case 'event': {
      if (c.card.pick != null) return { type: 'next' };
      const ch = pack.events.find((e) => e.id === c.card.id).choices;
      return { type: 'choose', i: Math.floor(rng.next() * ch.length) };
    }
    case 'clutch': return { type: 'auto' };
    case 'trait': case 'sig': return { type: 'pick', id: c.card.ids[0] };
    case 'offers': return { type: 'pick', i: 0 };
    case 'retire': return { type: 'decide', yes: c.card.must || c.p.age >= 38 };
    default: return { type: 'next' };
  }
}
/** until(c)가 참이 될 때까지 진행한다. */
export function autoRun(c, pack, until, policy, rng = makeRng(c.seed ^ 0xa5a5)) {
  for (let i = 0; i < 4000 && !until(c); i++) {
    let n = act(c, autoAction(c, pack, rng, policy), pack);
    if (n === c && c.phase === 'event') n = act(c, { type: 'choose', i: 0 }, pack);
    if (n === c) throw Error(`멈춤: ${c.phase}`);
    c = n;
  }
  return c;
}

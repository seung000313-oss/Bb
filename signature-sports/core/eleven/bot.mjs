// 사람 대신 조작하는 봇. 밸런스 측정과 '맡기기'가 쓴다. 실력은 타이밍·판단·반응의 오차로만 나눈다(추정값).
import { ahead, far, goalOf, hyp } from './pitch.mjs';
import { decide } from './ai.mjs';
import { keeperTarget } from './tactics.mjs';

export const BOTS = {
  novice: { timing: 0.19, think: 1.6, noise: 2.6, react: 0.45, tackle: 0.5 },
  normal: { timing: 0.085, think: 1, noise: 1.1, react: 0.28, tackle: 0.75 },
  expert: { timing: 0.035, think: 0.6, noise: 0.2, react: 0.16, tackle: 1 },
};
export const newMind = () => ({ t: 0, plan: null, err: null, wait: 0 });
export function botInput(s, bot, rng, m, dt, only = null) {
  const inp = { mx: 0, my: 0, a: false, b: false, c: false, to: -1, sw: false }, p = s.p[s.me], h = s.ball.owner >= 0 ? s.p[s.ball.owner] : null;
  if (s.phase !== 'live'||p.dismissed) return inp;
  if (h === p) {
    if (s.charge) { m.err ??= rng.normal(0, bot.timing); inp.a = s.charge.t < s.charge.ideal + m.err; return inp; }
    if ((m.t -= dt) <= 0) {
      m.t = 0.3 * bot.think * rng.range(0.7, 1.4); m.plan = decide(s, p, bot, rng, only); m.err = null;
      if (m.plan.kind === 'shoot') { inp.a = true; return inp; }
      if (m.plan.kind === 'pass' || m.plan.kind === 'cross') {
        inp.to=m.plan.to;
        if(s.mode==='clutch'&&s.task==='pass'&&s.stat[0].pass===0&&p.id===s.star){
          inp.to=s.taskTarget??inp.to;
          inp.passStyle=['wing','left'].includes(s.scene.id)?'cross':s.scene.id==='through'?'through':s.scene.id==='keeper-build'?'lob':'ground';
        }else if(m.plan.kind==='cross')inp.passStyle='cross';
        m.plan=null;return inp;
      }
      if (m.plan.skill) { inp.c = true; inp.mx = m.plan.x; inp.my = m.plan.y; return inp; }
    }
    if (m.plan?.kind === 'run') { inp.mx = m.plan.x; inp.my = m.plan.y; } return inp;
  }
  m.plan = null; m.t = Math.min(m.t, 0.22 * bot.think);
  if (!h || h.team === p.team) { const q = p.go, d = far(p, q) || 1; inp.mx = ((q.x - p.x) / d) * Math.min(1, d); inp.my = ((q.y - p.y) / d) * Math.min(1, d); return inp; }
  if(p.slot===0){const q=keeperTarget(s,p,h),d=far(p,q)||1;inp.mx=(q.x-p.x)/d*Math.min(1,d);inp.my=(q.y-p.y)/d*Math.min(1,d);
    if(s.mode==='clutch'&&s.side==='def'&&s.star===p.id){inp.cHeld=d<1.4||!!s.charge||h.y>79;if(d<.6){inp.mx=0;inp.my=0;}}
    return inp;}
  if(p.go?.role==='set-piece-distance'||(far(p,h)>4.5&&['back-line','mark','recover','cover','compact'].includes(p.go?.role))){const q=p.go,d=far(p,q)||1;inp.mx=(q.x-p.x)/d*Math.min(1,d);inp.my=(q.y-p.y)/d*Math.min(1,d);m.wait=0;return inp;}
  const g = goalOf(1 - p.team), l = far(h, g) || 1, gap = ahead(h.team, h.y) < 25 ? 1 : 1.3, x = h.x + h.vx * (0.25 - bot.react) + ((g.x - h.x) / l) * gap - p.x, y = h.y + h.vy * (0.25 - bot.react) + ((g.y - h.y) / l) * gap - p.y, n = Math.max(0.6, hyp(x, y));
  inp.mx = x / n; inp.my = y / n;
  if (!(s.set&&s.set.by===h.id) && far(p, h) < s.T.tackle.lunge - 0.25 && p.reach <= 0 && p.stun <= 0) { if ((m.wait += dt) > bot.react) { m.wait = 0; inp.a = rng.chance(bot.tackle); } } else m.wait = 0;
  return inp;
}

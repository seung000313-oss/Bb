#!/usr/bin/env node
// 자동 플레이로 밸런스 목표를 잰다. 사용: npm run sim [-- 경기수]
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeRng } from '../core/rng.mjs';
import { createMatch, winnerOf, turnOf, shootTurn, saveTurn, peekCpuKick } from '../core/match.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, ROOT), 'utf8'));
export const loadData = () => ({ balance: read('data/balance.json'), opponents: read('data/opponents.json') });

// 사람 대신 치는 봇. 실력은 조준, 게이지, 반응의 오차로만 나눈다.
// 값은 추정이다. 실제 플레이 기록이 생기면 그 오차에 맞춘다.
export const BOTS = {
  novice: { aim: 0.7, gauge: 0.16, corner: 1.9, react: 0.24, readErr: 1.1, read: 0.55 },
  normal: { aim: 0.4, gauge: 0.09, corner: 2.6, react: 0.19, readErr: 0.8, read: 0.7 },
  expert: { aim: 0.27, gauge: 0.06, corner: 2.9, react: 0.16, readErr: 0.62, read: 0.78 },
};

export function playMatch(seed, opp, bot, data) {
  const { rules, kick: K } = data.balance;
  const r = makeRng(seed ^ 0x9e3779b9);
  let s = createMatch({ seed, opp });
  while (!winnerOf(s, rules)) {
    if (turnOf(s) === 'me') {
      const side = r.chance(0.5) ? 1 : -1;
      s = shootTurn(s, {
        x: side * bot.corner + r.normal(0, bot.aim), y: Math.max(0.2, 1 + r.normal(0, bot.aim)),
        gauge: r.normal((K.sweet[0] + K.sweet[1]) / 2, bot.gauge),
      }, data).state;
    } else {
      const k = peekCpuKick(s, data), ok = r.chance(bot.read);
      s = saveTurn(s, {
        x: (ok ? k.x : -k.x) + r.normal(0, bot.readErr), y: k.y + r.normal(0, bot.readErr * 0.6),
        t: Math.max(0, r.normal(bot.react, 0.03)),
      }, data).state;
    }
  }
  return { winner: winnerOf(s, rules), state: s };
}

export function measure(data, n) {
  const m = {}; let draws = 0, total = 0;
  for (const [name, bot] of Object.entries(BOTS)) {
    let shots = 0, scored = 0;
    data.opponents.forEach((_, opp) => {
      let win = 0;
      for (let i = 0; i < n; i++) {
        const { winner, state } = playMatch(1000 + i * 7919 + opp * 31, opp, bot, data);
        if (winner === 'me') win++;
        if (winner === 'draw') draws++;
        total++; shots += state.me.length; scored += state.me.filter((o) => o === 'goal').length;
      }
      m[`win.${name}.${opp}`] = win / n;
    });
    m[`goalRate.${name}`] = scored / shots;
  }
  m.drawRate = draws / total;
  return m;
}

export function judge(m, targets) {
  const fails = [];
  const rows = targets.metrics.map((t) => {
    const v = m[t.id], ok = v >= t.min && v <= t.max; // 없는 지표는 undefined라 실패한다
    if (!ok) fails.push(t.id);
    return { 지표: t.id, 값: v === undefined ? '없음' : +v.toFixed(3), 목표: `${t.min}~${t.max}`, 판정: ok ? '통과' : '벗어남' };
  });
  const seq = (targets.decreasing || []).map((id) => m[id]);
  if (seq.some((v, i) => i && !(v < seq[i - 1]))) fails.push('난이도 순서(decreasing)');
  return { rows, fails };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const targets = read('data/targets.json');
  const n = Number(process.argv[2]) || targets.matches;
  const m = measure(loadData(), n);
  const { rows, fails } = judge(m, targets);
  console.table(rows);
  console.log('상대별 승률', Object.fromEntries(Object.entries(m).filter(([k]) => k.startsWith('win.')).map(([k, v]) => [k, +v.toFixed(3)])));
  if (fails.length) { console.error('목표 벗어남: ' + fails.join(', ')); process.exit(1); }
  console.log(`조합마다 ${n}경기, 모든 목표 통과`);
}

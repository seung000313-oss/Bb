// 공용 육성 규칙이 농구에만 맞지 않는지 보려고 만든 가짜 축구 종목. 실제 일레븐 데이터가 아니다.
import fs from 'node:fs';
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../data/${p}`, import.meta.url), 'utf8'));
const STATS = ['shot', 'pass', 'dribble', 'pace', 'tackle'];
const even = (o) => ({ shot: 0.2, pass: 0.2, dribble: 0.2, pace: 0.2, tackle: 0.2, ...o });
export function fakePack() {
  const positions = [
    { id: 'FW', label: '공격수', height: 182, w: even({ shot: 0.4, tackle: 0.05, pass: 0.15 }) },
    { id: 'MF', label: '미드필더', height: 178, w: even({ pass: 0.35, shot: 0.1, dribble: 0.2, pace: 0.15 }) },
    { id: 'DF', label: '수비수', height: 185, w: even({ tackle: 0.45, shot: 0.05, dribble: 0.1 }) },
  ];
  const teams = Array.from({ length: 16 }, (_, t) => ({ id: `T${t}`, name: `팀${t}`, east: t % 2 === 0, kit: ['#fff', '#000'], players: Array.from({ length: 14 }, (_, i) => [`선수${t}-${i}`, i % 3, 20 + ((t + i * 3) % 14), 180, ...STATS.map((_, k) => 62 + ((t * 7 + i * 5 + k * 11) % 25))]) }));
  return {
    id: 'eleven', name: '가짜 축구', teams, amTeams: ['가', '나', '다'], names: { rookie: [68, 6], first: ['A'], last: ['B'], kr: ['김'] }, career: read('career.json'), events: read('events.json'),
    traits: Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, label: `특성${i}`, desc: '', eff: { stat_goal: 0.05 }, sig: i > 4 })),
    sport: {
      stats: STATS.map((id) => ({ id, label: id })), positions, types: [{ id: 'a', label: 'a', desc: '', grow: { shot: 4, pass: 2, dribble: 3, pace: 3, tackle: 1 } }, { id: 'b', label: 'b', desc: '', grow: { shot: 1, pass: 4, dribble: 1, pace: 2, tackle: 4 } }],
      typesByPos: { FW: ['a'], MF: ['a', 'b'], DF: ['b'] }, groups: [{ id: 'atk', label: '공격', stats: ['shot', 'dribble'] }, { id: 'def', label: '수비', stats: ['tackle', 'pace', 'pass'] }],
      overall: { pivot: 72, stretch: 1.2 }, minutesByRank: [90, 90, 88, 85, 82, 78, 74, 68, 60, 45, 30, 20], minuteWeight: Array(11).fill(90), season: { games: 38, blocks: 5, clutches: 2, amGames: 20, amBlocks: 3, amClutches: 1, slots: 11, playoffTeams: 4, seriesWins: 2, winK: 0.15, home: 0.2, playoffTough: 0.5 },
    },
    lineLabels: [['goal', '득점'], ['assist', '도움']], noise: 0.2, line: (st, ovr, min) => ({ goal: (st.shot / 200) * (min / 90), assist: (st.pass / 250) * (min / 90) }), value: (l) => l.goal * 20 + l.assist * 12, guard: (l, st) => st.tackle, milestones: [['goal', 200, 10]], rookieBar: 2, amBase: 70, amLevel: () => 50,
    clutch: {
      star: (b) => b.pts > 0, boxKeys: ['pts'], box: (g) => ({ pts: g.r }), clean: (g) => ({ r: g.r ? 1 : 0, done: !!g.done }), commit: (g, o) => ({ r: o.pts, done: true }), verdict: (g) => (g.done ? (g.r ? 'win' : 'loss') : null),
      create: () => ({ r: 0, done: false }), auto: (c) => ({ r: c.seed % 2, done: true }),
    },
  };
}

// 일반 경기 흐름: 준비 → 선발 → 경기 → 결과. 저장은 commit 한 곳에서만 한다.
import * as five from '../core/five/game.mjs';
import * as eleven from '../core/eleven/game.mjs';
import { SHAPE } from '../core/eleven/pitch.mjs';
import { newCup, rivalOf } from '../core/play/cup.mjs';
import { record } from '../core/play/record.mjs';
import { emptyPlay } from '../core/save.mjs';
import { clockText } from './court/game.mjs';
import { cup, lineup, pause, result, setup } from './screens/match.mjs';

const sum = (m, t, i) => Object.entries(m.pl).reduce((v, [k, x]) => v + (Number(k[0]) === t ? x[i] : 0), 0);
/** 화면이 종목을 몰라도 되게 같은 이름으로 맞춘다 */
const KIT = {
  five: {
    ...five, partText: (m) => (m.phase === 'break' ? `${five.partName(m)} 시작 전` : `${five.partName(m)} ${clockText(m.left)}`), breakText: (m) => (m.part === 2 ? '하프타임' : `${five.partName({ part: m.part - 1 })} 끝`), after: (m) => (m.part > 3 ? `연장 ${m.part - 3}번 끝에` : ''),
    teamRows: (m) => { const s = (i) => [sum(m, 0, i), sum(m, 1, i)], rate = (a, b) => [0, 1].map((t) => (sum(m, t, b) ? Math.round((sum(m, t, a) / sum(m, t, b)) * 100) : 0)), p = (v) => `${v}%`; return [['야투 성공률', ...rate(5, 6), p], ['3점 성공률', ...rate(7, 8), p], ['리바운드', ...s(1)], ['도움', ...s(2)], ['가로채기', ...s(3)], ['블록', ...s(4)]]; },
    weight: (v) => v[0] + v[1] + v[2] * 1.5, cols: [['득점', (v) => v[0]], ['리바운드', (v) => v[1]], ['도움', (v) => v[2]], ['야투', (v) => `${v[5]}/${v[6]}`], ['3점', (v) => `${v[7]}/${v[8]}`]], bestText: ({ v }) => `${v[0]}점, 리바운드 ${v[1]}, 도움 ${v[2]}`,
  },
  eleven: {
    ...eleven, SHAPE, goals: true, partText: (m) => (m.phase === 'break' ? '하프타임' : m.phase === 'pens' ? '승부차기' : `${m.part ? '후반' : '전반'} ${eleven.minute(m, m.left)}분`), breakText: () => '하프타임', after: (m) => { if (!m.pens) return ''; const { s } = eleven.penScore(m); return `승부차기 ${s[0]} : ${s[1]}`; },
    teamRows: (m) => { const [a, b] = m.stat, p = (v) => `${v}%`, all = a.hold + b.hold || 1, r = (x) => Math.round((x.passOk / (x.pass || 1)) * 100); return [['점유율', Math.round((a.hold / all) * 100), 100 - Math.round((a.hold / all) * 100), p], ['슛', a.shots, b.shots], ['골문으로 간 슛', a.on, b.on], ['패스 성공률', r(a), r(b), p], ['뺏은 공', a.won, b.won], ['코너킥', a.corner, b.corner]]; },
    weight: (v) => v[0] * 9 + v[1] * 6 + v[2] + v[3] * 0.6 + v[4] * 2, cols: [['골', (v) => v[0]], ['도움', (v) => v[1]], ['슛', (v) => v[2]], ['뺏기', (v) => v[3]], ['선방', (v) => v[4]]], bestText: ({ v, rate }) => `평점 ${rate.toFixed(1)}. ${[['골', 0], ['도움', 1], ['슛', 2], ['뺏기', 3], ['선방', 4]].filter(([, i]) => v[i]).map(([l, i]) => `${l} ${v[i]}`).join(', ')}`,
  },
};
export function addGames(app, { seed, courts }) {
  const forms = {}, put = (p) => { app.save = { ...app.save, play: { ...app.save.play, [app.sport]: p } }; app.persist(); };
  Object.defineProperties(app, { G: { get: () => KIT[app.sport] }, play: { get: () => app.save.play[app.sport] ?? emptyPlay() } });
  const form = () => (forms[app.sport] ??= app.play.last ? { ...app.play.last } : { us: app.sport === 'five' ? 26 : 0, them: app.sport === 'five' ? 0 : 1, level: 'normal', len: app.pack.sport.match.lengths[app.sport === 'five' ? 0 : 1] });
  /** 경기 기록을 저장한다. 끝난 경기는 그 순간 한 번만 전적에 더한다. */
  function commit(m) {
    put(record(app.play, m, m.phase === 'over' ? app.G.winnerOf(m) : -1, app.pack)); return m;
  }
  const show = (m) => (m.phase === 'over' ? result(app, m) : m.phase === 'break' ? pause(app, m) : run(m));
  function run(m) { let now = m; app.hide(); const T = app.pack.teams, know = app.save.taught[app.sport]; courts[app.sport].open({ mode: 'match', game: m, pack: app.pack, us: T[m.us], them: T[m.them], taught: know, settings: app.save.settings, exit: m.cup ? () => cup(app) : app.hub, commit(...a) { if (!know) app.teach(); now = app.sport === 'five' ? five.commit(now, a[0], a[1], app.pack) : a[0]; return commit(now); }, done: show }); }
  Object.assign(app, {
    setup: () => setup(app, form()), openSport(id) { app.sport = id; app.setup(); },
    prepare(f) { const p = app.play, m = app.G.newGame({ ...f, seed: seed() }, app.pack); put({ ...p, last: { us: f.us, them: f.them, level: f.level, len: f.len } }); lineup(app, m); },
    startGame(m) { if (app.early()) return; commit(m); run(m); }, keepGame: commit,
    resumeGame(m, now = false) { if (app.early()) return; if (m.phase === 'break' && !now) return pause(app, m); const n = app.G.resume(m); if (n !== m) commit(n); run(n); },
    openCup(f) { const p = app.play; if (!p.cup || rivalOf(p.cup) < 0) put({ ...p, last: { us: f.us, them: f.them, level: f.level, len: f.len }, cup: newCup({ us: f.us, level: f.level, len: f.len, seed: seed() }, app.pack), cupLive: null }); cup(app); },
    prepareCup() { const c = app.play.cup; lineup(app, app.G.newGame({ us: c.us, them: rivalOf(c), level: c.level, len: c.len, seed: seed(), cup: true }, app.pack)); },
    dropCup() { put({ ...app.play, cup: null, cupLive: null }); },
  });
}

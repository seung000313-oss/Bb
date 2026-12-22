import { act, newCareer } from '../core/career/flow.mjs';
import { autoRun } from '../core/career/auto.mjs';
import { makeRng } from '../core/rng.mjs';
import { fivePack, squadOf } from '../core/five/pack.mjs';
import { retireTo } from '../core/save.mjs';
import { boxOf, commit, diffOf, verdict } from '../core/five/clutch.mjs';
import { setSound, sfx } from './audio.mjs';
import { createCourt } from './court/game.mjs';
import { CARDS, clutchResult } from './screens/cards.mjs';
import { money, teamOf } from './screens/common.mjs';
import { home, resetChoice } from './screens/home.mjs';
import { hub } from './screens/hub.mjs';
import { settings } from './screens/settings.mjs';
import { KEY, load, store } from './store.mjs';
import { button, h, hideScreen, mount, toast } from './ui.mjs';

const json = (p) => fetch(p).then((r) => { if (!r.ok) throw Error(`${p} ${r.status}`); return r.json(); });
const failed = () => { mount('failed', h('div', { class: 'boot' }, h('p', null, '게임 파일을 받지 못했습니다. 연결을 확인해 주세요.'), button('retry', '다시 시도', () => location.reload(), { main: true }))); return new Promise(() => {}); }; // 여기서 멈추고 다시 받기를 기다린다
const [tuning, league, moments, traits, names, career, events] = await Promise.all(['data/five/tuning.json', 'data/five/league.json', 'data/five/moments.json', 'data/five/traits.json', 'data/names.json', 'data/career.json', 'data/events.json'].map(json)).catch(failed);
const pack = fivePack({ tuning, league, moments, traits, names, career, events }), packs = { five: pack };
const query = new URLSearchParams(location.search), pace = Math.min(8, Math.max(1, Number(query.get('pace')) || 1)); // 자동 검사용 배속
const randomSeed = () => (Number(query.get('seed')) || crypto.getRandomValues(new Uint32Array(1))[0]) >>> 0;
const loaded = load(packs);

let shownAt = 0;
const early = () => performance.now() - shownAt < 280 / pace; // 화면이 바뀌자마자 온 두 번째 누름은 앞 화면을 누른 것이다
const app = {
  packs, pack, save: loaded.save, money, say: toast,
  get c() { return this.save.careers.five; }, set c(v) { this.save = { ...this.save, careers: { ...this.save.careers, five: v } }; },
  persist() { if (stale) return; if (!store(app.save, packs)) toast('이 기기에 저장할 수 없습니다. 창을 닫으면 기록이 사라집니다.', 5000); },
  hub: () => hub(app), settings: (back) => settings(app, back),
  start(form) { app.c = newCareer(randomSeed(), form, pack); resetChoice(); app.persist(); app.career(); },
  career() {
    shownAt = performance.now(); const c = app.c; if (!c) return hub(app);
    if (c.phase === 'block') return home(app);
    if (c.phase === 'clutchEnd') return clutchResult(app, { game: c.card.game, res: c.card.res, us: teamOf(pack, c), them: teamOf(pack, c, c.card.opp), base: baseOf(c.card.game, c.stage === 'am'), next: () => app.act({ type: 'next' }) });
    return CARDS[c.phase](app);
  },
  act(a) { if (early()) return; const c = act(app.c, a, pack); if (c === app.c) return; app.c = c; app.persist(); if (c.phase === 'summary' || c.phase === 'trait' || c.phase === 'sig') sfx('up'); app.career(); },
  /** 이번 시즌의 남은 구간을 자동으로 끝낸다. 결정이 필요한 곳에서 멈춘다. */
  skip(focus) { if (early()) return; app.c = autoRun(app.c, pack, (c) => !['block', 'event', 'clutch', 'clutchEnd', 'playoff'].includes(c.phase), focus, makeRng(app.c.rng ^ 0x5bd1e995)); app.persist(); app.career(); },
  rival() { const f = squadOf(app.c, pack).foes[0]; return `맞붙을 상대: ${f.name} ${f.no}번, ${f.h}cm`; },
  playClutch() {
    const c = app.c; if (c.phase !== 'clutch' || early()) return; hideScreen();
    court.open({ exit: app.career, game: c.card.game, squad: squadOf(c, pack), us: teamOf(pack, c), them: teamOf(pack, c, c.card.opp), base: baseOf(c.card.game, c.stage === 'am'), taught: app.save.taught, settings: app.save.settings,
      commit(out) { app.c = act(app.c, { type: 'possession', out }, pack); app.save.taught = true; app.persist(); return app.c.card.game; }, done: () => app.career() });
  },
  /** 저장과 상관없는 연습 한 판. 리그 주전 한 명으로 뛴다. */
  quick() {
    const r = makeRng(randomSeed()), team = Math.floor(r.next() * pack.teams.length), opp = (team + 1 + Math.floor(r.next() * (pack.teams.length - 1))) % pack.teams.length, p = newCareer(1, { name: '연습', no: 0, pos: 'SG', type: 'shooter', h: 196, look: { skin: 1, hair: 1, color: 0, beard: 0, band: 0 } }, pack);
    const row = pack.teams[team].players[Math.floor(r.next() * 3)], ids = pack.sport.stats.map((s) => s.id), pos = pack.sport.positions[row[1]].id, game = pack.clutch.create(r, false);
    const c = { ...p, stage: 'pro', team, card: { opp }, p: { ...p.p, name: row[0], pos, h: row[3], age: 16, st: Object.fromEntries(ids.map((k, i) => [k, row[4 + i]])), look: null } }, us = pack.teams[team], them = pack.teams[opp], base = baseOf(game, false);
    hideScreen(); 
    court.open({ exit: app.hub, who: row[0], game, squad: squadOf(c, pack), us, them, base, taught: app.save.taught, settings: app.save.settings, commit(out) { this.game = commit(this.game, out); if (!app.save.taught) { app.save.taught = true; app.persist(); } return this.game; },
      done(g) { const v = verdict(g, tuning.play), box = boxOf(g); clutchResult(app, { game: g, res: { win: v === 'win', tie: v === 'tie', star: v === 'win' && pack.clutch.star(box), box }, us, them, base, next: app.hub, label: '첫 화면으로' }); } });
  },
  finish() { if (early()) return; app.save = retireTo(app.save, 'five', pack); app.persist(); app.hub(); toast('명예의 전당에 이름을 남겼습니다.'); },
};
const baseOf = (g, am) => (am ? 44 : 92) + (g.seed % 17);
const court = createCourt({ data: pack.data, pace });
let stale = false;
setSound(app.save.settings.sound);
// 같은 저장을 두 창에서 쓰면 서로 덮어쓴다. 다른 창이 저장하면 이 창은 쓰기를 멈춘다.
addEventListener('storage', (e) => { if (e.key === KEY && !stale) { stale = true; toast('다른 창에서 이어서 하고 있습니다. 이 창은 새로고침해야 저장됩니다.', 60000); } });
await document.fonts.load('20px BHS').catch(() => {});
hub(app);
if (loaded.broken) toast('저장된 기록을 읽지 못했습니다. 원본은 이 기기에 따로 남겨 두었습니다.', 6000);
if (query.has('debug')) window.__game = { app, court, diffOf };

// 서비스 워커는 빌드본에서만 켠다. 개발 중에 옛 파일이 남지 않는다.
if (document.documentElement.dataset.build && 'serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller, first = () => document.body.dataset.phase === 'hub';
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && first()) location.reload(); });
  const reg = await navigator.serviceWorker.register('sw.js').catch(() => null); // 등록이 막힌 브라우저에서도 게임은 된다
  // 새 버전은 첫 화면에서만 바꾼다. 경기 중에 파일이 섞이지 않는다.
  if (reg) setInterval(() => { if (reg.waiting && first()) reg.waiting.postMessage('activate'); }, 1000);
}

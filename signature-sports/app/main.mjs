import { act, newCareer } from '../core/career/flow.mjs';
import { autoRun } from '../core/career/auto.mjs';
import { makeRng } from '../core/rng.mjs';
import { fivePack, squadOf as fiveSquad } from '../core/five/pack.mjs';
import { elevenPack, squadOf as elevenSquad } from '../core/eleven/pack.mjs';
import { withLegends, withDepth } from '../core/eleven/legends.mjs';
import { openManager } from './screens/manager.mjs';
import { retireTo } from '../core/save.mjs';
import { setSound, sfx } from './audio.mjs';
import { createCourt } from './court/game.mjs';
import { addGames } from './games.mjs';
import { createPitch } from './pitch/game.mjs';
import { createStage } from './play/stage.mjs';
import { CARDS, clutchResult } from './screens/cards.mjs';
import { teamOf } from './screens/common.mjs';
import { home, resetChoice } from './screens/home.mjs';
import { hub, create } from './screens/hub.mjs';
import { settings } from './screens/settings.mjs';
import { KEY, load, store } from './store.mjs';
import { button, h, hideScreen, mount, shown, toast } from './ui.mjs';
import { WORDS } from './words.mjs';
import { applyShellTheme } from './shell-theme.mjs';
import { attachAccount } from './screens/account.mjs';
import { STANDALONE_KEYS } from './sport-status.mjs';

const json = (p) => fetch(new URL('../'+p,import.meta.url)).then((r) => { if (!r.ok) throw Error(`${p} ${r.status}`); return r.json(); });
const failed = () => { mount('failed', h('div', { class: 'boot' }, h('p', null, '게임 파일을 받지 못했습니다. 연결을 확인해 주세요.'), button('retry', '다시 시도', () => location.reload(), { main: true }))); return new Promise(() => {}); }; // 여기서 멈추고 다시 받기를 기다린다
const files = ['data/five/tuning.json', 'data/five/league.json', 'data/five/moments.json', 'data/five/traits.json', 'data/names.json', 'data/career.json', 'data/events.json', ...['tuning', 'league', 'moments', 'traits', 'career', 'events'].map((f) => `data/eleven/${f}.json`), 'data/eleven/legends.json', 'data/five/depth.json', 'data/five/legends.json', 'data/eleven/pl-fixtures.json', 'data/five/nba-fixtures.json','data/five/historical-seasons.json'];
const [tuning, league, moments, traits, names, career, events, ...E] = await Promise.all(files.map(json)).catch(failed);
const packs = { five: withDepth({...fivePack({ tuning, league, moments, traits, names, career, events }), calendar:E[10]}, E[7], {teams:[...E[8].teams,...E[11].playableTeams]}), eleven: withLegends({...elevenPack({ tuning: E[0], league: E[1], moments: E[2], traits: E[3], names, career, own: E[4], events: [...events, ...E[5]] }),calendar:E[9]}, E[6]) }, squads = { five: fiveSquad, eleven: elevenSquad };
const query = new URLSearchParams(location.search), pace = Math.min(8, Math.max(1, Number(query.get('pace')) || 1)); // 자동 검사용 배속
const randomSeed = () => (Number(query.get('seed')) || crypto.getRandomValues(new Uint32Array(1))[0]) >>> 0;
const loaded = load(packs);

const early = () => performance.now() - shown.at < 280 / pace; // 화면이 바뀌자마자 온 두 번째 누름은 앞 화면을 누른 것이다
const app = {
  packs, sport: 'five', save: loaded.save, say: toast, early, hide: hideScreen, get pack() { return packs[this.sport]; }, get matchPack() { return this.pack.exhibition ?? this.pack; }, get w() { return WORDS[this.sport]; }, money: (v) => app.w.money(v),
  get c() { return this.save.careers[this.sport]; }, set c(v) { this.save = { ...this.save, careers: { ...this.save.careers, [this.sport]: v } }; },
  teach() { if (!app.save.taught[app.sport]) app.save = { ...app.save, taught: { ...app.save.taught, [app.sport]: true } }; },
  persist() { if (stale) return; if (!(app.account?.active?app.account.persist(app.save):store(app.save, packs))) toast('이 기기에 저장할 수 없습니다. 창을 닫으면 기록이 사라집니다.', 5000); },
  hub: () => hub(app), manager(id) { app.sport = id; openManager(app, randomSeed); }, settings: (back) => settings(app, back),
  rerollProspect(){const c=app.c;if(!c||c.phase!=='block'||c.stage!=='am'||c.p.age!==16||c.hist.length||c.season.block!==0)return;
    const {name,no,pos,type,h,look}=c.p;app.start({name,no,pos,type,h,look},(crypto.getRandomValues(new Uint32Array(1))[0]>>>0));},
  start(form,seed=randomSeed()) { app.c = newCareer(seed, form, app.pack); resetChoice(); app.persist(); app.career(); },
  career() {
    shown.at = performance.now(); const { c, pack } = app; if (!c) return hub(app);
    if (c.phase === 'block') return home(app);
    if (c.phase === 'clutchEnd') return clutchResult(app, { game: c.card.game, res: c.card.res, us: teamOf(pack, c), them: teamOf(pack, c, c.card.opp), base: app.w.base(c.card.game, c.stage === 'am'), next: () => app.act({ type: 'next' }) });
    return CARDS[c.phase](app);
  },
  act(a, next) { if (early()) return; const c = act(app.c, a, app.pack); if (c === app.c) return; app.c = c; app.persist(); if (c.phase === 'summary' || c.phase === 'trait' || c.phase === 'sig') sfx('up'); if (next) next(); else app.career(); },
  /** 이번 시즌의 남은 구간을 자동으로 끝낸다. 결정이 필요한 곳에서 멈춘다. */
  skip(focus) { if (early()) return; app.c = autoRun(app.c, app.pack, (c) => !['block', 'event', 'clutch', 'clutchEnd', 'playoff'].includes(c.phase), focus, makeRng(app.c.rng ^ 0x5bd1e995)); app.persist(); app.career(); },
  rival() { return app.w.rival([...squads[app.sport](app.c, app.pack).foes].slice(0, app.sport === 'five' ? 1 : 11).sort((a, b) => threat(b) - threat(a))[0]); },
  playClutch() {
    const { c, pack } = app; if (c.phase !== 'clutch' || early()) return; hideScreen();
    courts[app.sport].open({ mode: 'clutch', exit: app.career, game: c.card.game, squad: squads[app.sport](c, pack), us: teamOf(pack, c), them: teamOf(pack, c, c.card.opp), base: app.w.base(c.card.game, c.stage === 'am'), taught: app.save.taught[app.sport], settings: app.save.settings,
      commit(out) {const prev=app.c.p.prospect?.hs;app.c=act(app.c,{type:'possession',out},app.pack);app.teach();app.persist();if(prev!=='earned'&&app.c.p.prospect?.hs==='earned'){const a=app.c.p.prospect.hsAward,label=app.pack.sport.stats.find(s=>s.id===a.stat)?.label??({reflex:'반사신경',catch:'캐치',clear:'걷어내기',buildUp:'빌드업'}[a.stat]);app.say('슈퍼 유망주 급성장: '+label+' +'+a.gain,2600,'prospect');}return app.c.card.game; }, done: () => app.career() });
  },
  /** 저장과 상관없는 연습 한 판. 리그 주전 한 명으로 뛴다. */
  quick() {
    const { pack, sport, w } = app, r = makeRng(randomSeed()), n = pack.teams.length, team = Math.floor(r.next() * n), opp = (team + 1 + Math.floor(r.next() * (n - 1))) % n, look = { skin: 1, hair: 1, color: 0, beard: 0, band: 0 }, p = newCareer(1, { name: '연습', no: 0, ...w.defaults, look }, pack);
    const row = pack.teams[team].players[sport === 'five' ? Math.floor(r.next() * 3) : 8 + Math.floor(r.next() * 3)], ids = pack.sport.stats.map((s) => s.id), pos = pack.sport.positions[row[1]].id, game = pack.clutch.create(r, false,pos);
    const c = { ...p, stage: 'pro', team, card: { opp }, p: { ...p.p, name: row[0], no: row.at(-1), pos, h: row[3], age: 16, st: Object.fromEntries(ids.map((k, i) => [k, row[4 + i]])), look: null } }, us = pack.teams[team], them = pack.teams[opp], base = w.base(game, false); let now = game;
    hideScreen(); courts[sport].open({ mode: 'clutch', exit: app.hub, who: row[0], game, squad: squads[sport](c, pack), us, them, base, taught: app.save.taught[sport], settings: app.save.settings, commit(out) { now = pack.clutch.commit(now, out); if (!app.save.taught[sport]) { app.teach(); app.persist(); } return now; },
      done(g) { const v = pack.clutch.verdict(g), box = pack.clutch.box(g), draw = v === 'tie' && sport === 'eleven'; clutchResult(app, { game: g, res: { win: v === 'win', tie: v === 'tie', draw, star: v === 'win' && pack.clutch.star(box), box }, us, them, base, next: app.hub, label: '첫 화면으로', who: row[0] }); } });
  },
  finish() { if (early()) return; app.save = retireTo(app.save, app.sport, app.pack); app.persist(); app.hub(); toast('명예의 전당에 이름을 남겼습니다.'); },
};
const threat = (f) => Object.values(f.r).reduce((a, b) => a + b, 0);
const stage = createStage(pace,settings=>{app.save={...app.save,settings};app.persist();}), courts = { five: createCourt(stage, packs.five.data), eleven: createPitch(stage, packs.eleven.data) };
app.replay = stage.replay;
addGames(app, { seed: randomSeed, courts });
let stale = false;
app.account=document.documentElement.dataset.accountSync==='on'?attachAccount(app,{freeze:()=>{stale=true;toast('계정이 변경되어 안전을 위해 기록 저장을 중지했습니다. 새로고침해 주세요.',60000);}}):null;
document.body.dataset.theme = app.save.settings.theme ?? 'classic';
setSound(app.save.settings.sound);
// 같은 저장을 두 창에서 쓰면 서로 덮어쓴다. 다른 창이 저장하면 이 창은 쓰기를 멈춘다.
addEventListener('storage', (e) => { if (!app.account?.active && !document.documentElement.dataset.sport && document.body.dataset.phase==='hub' && (e.key===KEY || STANDALONE_KEYS.includes(e.key))) { app.save=load(packs).save; hub(app); return; } if (((e.key === KEY && !app.account?.active)||(app.account?.active&&e.key===app.account.storageKey)) && !stale) { stale = true; toast('다른 창에서 이어서 하고 있습니다. 이 창은 새로고침해야 저장됩니다.', 60000); } });
await app.account?.restore();
await document.fonts.load('20px BHS').catch(() => {});
const dedicated = document.documentElement.dataset.sport;
if (['five','eleven'].includes(dedicated)) {
  app.sport=dedicated;applyShellTheme(dedicated);
  const mode=query.get('mode');
  if(mode==='manager') app.manager(dedicated);
  else if(mode==='career') app.c?app.career():create(app);
  else if(mode==='play') app.openSport(dedicated);
  else if(mode==='quick') app.quick();
  else hub(app);
} else { hub(app); addEventListener('pageshow',e=>{if(e.persisted&&document.body.dataset.phase==='hub'){if(!app.account?.active)app.save=load(packs).save;hub(app);}}); }
if (loaded.broken) toast('저장된 기록을 읽지 못했습니다. 원본은 이 기기에 따로 남겨 두었습니다.', 6000);
if (query.has('debug')) window.__game = { app, stage, courts };

// 서비스 워커는 빌드본에서만 켠다. 개발 중에 옛 파일이 남지 않는다.
if (document.documentElement.dataset.build && 'serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller, first = () => document.body.dataset.phase === 'hub';
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && first()) location.reload(); });
  const reg = await navigator.serviceWorker.register('sw.js').catch(() => null); // 등록이 막힌 브라우저에서도 게임은 된다
  // 새 버전은 첫 화면에서만 바꾼다. 경기 중에 파일이 섞이지 않는다.
  if (reg) setInterval(() => { if (reg.waiting && first()) reg.waiting.postMessage('activate'); }, 1000);
}

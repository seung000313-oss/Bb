// 일반 경기 흐름: 준비 → 선발 → 경기 → 결과. 저장은 commit 한 곳에서만 한다.
import * as five from '../core/five/game.mjs';
import * as eleven from '../core/eleven/game.mjs';
import { managerMatchContext, managerAct } from '../core/manager/season.mjs';
import { button, h, mount } from './ui.mjs';
import { SHAPE } from '../core/eleven/pitch.mjs';
import { newCup, rivalOf } from '../core/play/cup.mjs';
import { record } from '../core/play/record.mjs';
import { emptyPlay } from '../core/save.mjs';
import { openSpectator } from './court/spectator.mjs';
import { clockText } from './court/game.mjs';
import { cup, lineup, pause, result, setup, managerTactics } from './screens/match.mjs';

const sum = (m, t, i) => Object.entries(m.pl).reduce((v, [k, x]) => v + (Number(k[0]) === t ? (x[i] || 0) : 0), 0);
/** 화면이 종목을 몰라도 되게 같은 이름으로 맞춘다 */
const KIT = {
  five: {
    ...five, partText: (m) => (m.phase === 'break' ? `${five.partName(m)} 시작 전` : `${five.partName(m)} ${clockText(m.left)}`), breakText: (m) => (m.part === 2 ? '하프타임' : `${five.partName({ part: m.part - 1 })} 끝`), after: (m) => (m.part > 3 ? `연장 ${m.part - 3}번 끝에` : ''),
    teamRows: (m) => { const s = (i) => [sum(m, 0, i), sum(m, 1, i)], rate = (a, b) => [0, 1].map((t) => (sum(m, t, b) ? Math.round((sum(m, t, a) / sum(m, t, b)) * 100) : 0)), p = (v) => `${v}%`; return [['야투 성공률', ...rate(5, 6), p], ['3점 성공률', ...rate(7, 8), p], ['자유투 성공률', ...rate(9, 10), p], ['파울', ...s(11)], ['리바운드', ...s(1)], ['도움', ...s(2)], ['가로채기', ...s(3)], ['블록', ...s(4)]]; },
    weight: (v) => v[0] + v[1] + v[2] * 1.5, cols: [['득점', (v) => v[0]], ['리바운드', (v) => v[1]], ['도움', (v) => v[2]], ['야투', (v) => `${v[5]}/${v[6]}`], ['3점', (v) => `${v[7]}/${v[8]}`], ['자유투', (v) => `${v[9]??0}/${v[10]??0}`], ['파울', (v) => v[11]??0]], bestText: ({ v }) => `${v[0]}점, 리바운드 ${v[1]}, 도움 ${v[2]}`,
  },
  eleven: {
    ...eleven, SHAPE, goals: true, partText: (m) => (m.phase === 'break' ? '하프타임' : m.phase === 'pens' ? '승부차기' : `${m.part ? '후반' : '전반'} ${eleven.minute(m, m.left)}분`), breakText: () => '하프타임', after: (m) => { if (!m.pens) return ''; const { s } = eleven.penScore(m); return `승부차기 ${s[0]} : ${s[1]}`; },
    teamRows: (m) => { const [a, b] = m.stat, p = (v) => `${v}%`, all = a.hold + b.hold || 1, r = (x) => Math.round((x.passOk / (x.pass || 1)) * 100); return [['점유율', Math.round((a.hold / all) * 100), 100 - Math.round((a.hold / all) * 100), p], ['슛', a.shots, b.shots], ['골문으로 간 슛', a.on, b.on], ['패스 성공률', r(a), r(b), p], ['뺏은 공', a.won, b.won], ['코너킥', a.corner, b.corner], ['파울',a.foul??0,b.foul??0], ['페널티킥',a.penalty??0,b.penalty??0]]; },
    weight: (v) => v[0] * 9 + v[1] * 6 + v[2] + v[3] * 0.6 + v[4] * 2, cols: [['골', (v) => v[0]], ['도움', (v) => v[1]], ['슛', (v) => v[2]], ['뺏기', (v) => v[3]], ['선방', (v) => v[4]]], bestText: ({ v, rate }) => `평점 ${rate.toFixed(1)}. ${[['골', 0], ['도움', 1], ['슛', 2], ['뺏기', 3], ['선방', 4]].filter(([, i]) => v[i]).map(([l, i]) => `${l} ${v[i]}`).join(', ')}`,
  },
};
export function addGames(app, { seed, courts }) {
  const forms = {}, put = (p) => { app.save = { ...app.save, play: { ...app.save.play, [app.sport]: p } }; app.persist(); };
  Object.defineProperties(app, { G: { get: () => KIT[app.sport] }, play: { get: () => app.save.play[app.sport] ?? emptyPlay() } });
  const form = () => (forms[app.sport] ??= app.play.last ? { ...app.play.last } : { us: app.sport === 'five' ? 26 : 0, them: app.sport === 'five' ? 0 : 1, level: 'normal', len: app.matchPack.sport.match.lengths[app.sport === 'five' ? 0 : 1] });
  /** 경기 기록을 저장한다. 끝난 경기는 그 순간 한 번만 전적에 더한다. */
  function commit(m) {
    put(record(app.play, m, m.phase === 'over' ? app.G.winnerOf(m) : -1, app.matchPack)); return m;
  }
  const show = (m) => (m.phase === 'over' ? result(app, m) : m.phase === 'break' ? pause(app, m) : run(m));
  function run(m) { let now = m; app.hide(); const T = app.matchPack.teams, know = app.save.taught[app.sport]; courts[app.sport].open({ mode: 'match', game: m, pack: app.matchPack, us: T[m.us], them: T[m.them], taught: know, settings: app.save.settings, exit: m.cup ? () => cup(app) : app.hub, commit(...a) { if (!know) app.teach(); now = app.sport === 'five' ? five.commit(now, a[0], a[1], app.matchPack) : a[0]; return commit(now); }, done: show }); }
  function playManagerMatch(view='direct') {
    const sport=app.sport, original=app.pack,G=KIT[sport];
    let current=app.save.managers?.[sport];
    if(!current||app.early())return;
    let watch=sport==='five'&&view==='spectator';
    function saveState(action){
      const prev=app.save.managers?.[sport],next=managerAct(prev,action,original);
      if(!next||next===prev)return false;
      app.save={...app.save,managers:{...app.save.managers,[sport]:next}};app.persist();return true;
    }
    if(!current.live&&!saveState({type:'startMatch'})){app.say('직접 뛸 수 있는 경기가 없습니다.');return;}
    let ctx=managerMatchContext(app.save.managers[sport],original);
    if(!ctx?.live){app.say('저장된 경기를 열 수 없습니다.');return;}
    const expected=ctx.expected;let now=ctx.game,pack=ctx.pack,complete=false,opened=false,warned=false;
    function refresh(){const n=managerMatchContext(app.save.managers[sport],original);if(!n?.live)return false;ctx=n;pack=n.pack;now=n.game;return true;}
    function checkpoint(m){
      now=m;
      if(!saveState({type:'saveMatch',expected,game:m})&&!warned){warned=true;app.say('이 장면은 마지막 안전 저장 지점부터 복구됩니다.');}
      return now;
    }
    function leave(){app.manager(sport);app.say(complete?'시즌 기록에 반영했습니다.':'경기를 저장했습니다.');}
    function finish(m){
      now=m;
      if(m.phase==='over'){
        if(complete)return;
        if(!saveState({type:'played',expected,game:m})){app.manager(sport);app.say('경기 결과를 반영할 수 없습니다.');return;}
        complete=true;
        const [a,b]=G.scoreOf(m);mount('manager-match-result',h('header',{class:'plain'},h('h1',null,'감독 경기 결과'),h('p',null,'시즌 기록 반영 완료')),h('section',null,h('h2',null,`${pack.teams[m.us].name} ${a} : ${b} ${pack.teams[m.them].name}`),h('p',{class:'say'},G.after(m)),h('p',{class:'say'},m.minutes && Object.keys(m.minutes).length ? '실제 출전시간 및 개인기록 반영' : '이전 저장의 출전시간은 추정치입니다.')),app.replay?.available&&h('section',null,button('manager-match-replay','경기 리플레이',()=>app.replay.open())),h('footer',{class:'foot'},button('manager-match-return','감독 화면으로',leave,{main:true})));return;
      }
      if(m.phase==='break'){showEditor(m);return;}
      runManager(now);
    }
    function showEditor(snapshot){
      // Commit only the completed safe boundary. UI edits themselves never alter the live checkpoint.
      if(snapshot)checkpoint(snapshot);
      if(!refresh()){app.manager(sport);app.say('저장 상태를 읽지 못했습니다.');return;}
      if(now.phase==='over'){finish(now);return;}
      if(now.phase==='pens'){runManager(now);return;}
      const base=now;
      managerTactics(app,base,pack,ctx.tactic,{subs:ctx.subs,exit:leave,
        cancel:()=>runManager(G.resume(base)),
        apply:(line,tactic)=>{
          if(!saveState({type:'matchTactics',expected,line,tactic})){app.say('교체 규정 또는 전술을 확인해 주세요.');return;}
          if(!refresh()){app.manager(sport);return;}
          runManager(G.resume(now));
        }});
    }
    function runManager(m){
      now=m;
      if(watch){openSpectator({game:m,pack,commit:(out,used)=>checkpoint(five.commit(now,out,used,pack)),done:finish,onTactics:showEditor,onDirect:next=>{watch=false;if(next.phase==='break')showEditor(next);else runManager(next);},exit:leave});return;}
      app.hide();courts[sport].open({mode:'match',game:m,pack,us:pack.teams[m.us],them:pack.teams[m.them],taught:app.save.taught[sport],settings:app.save.settings,keepReplay:opened,
        note:sport==='five'?'자동 저장 · 중단한 공격권은 안전 지점부터 재개합니다.':'자동 저장 · 중단한 장면은 안전 지점부터 재개합니다.',
        onTactics:showEditor,exit:leave,commit(...a){return checkpoint(sport==='five'?five.commit(now,a[0],a[1],pack):a[0]);},done:finish});
      opened=true;
    }
    if(now.phase==='over')finish(now);else if(now.phase==='break')showEditor();else runManager(now);
  }
  Object.assign(app, {
    playManagerMatch,
    setup: () => setup(app, form()), openSport(id) { app.sport = id; app.setup(); },
    prepare(f) { const p = app.play, scheme=app.sport==='five'?{offense:f.offense??'adaptive',defense:f.defense??'man'}:{}, m = app.G.newGame({ ...f, ...(app.sport==='five'?{tactic:scheme}:{}), seed: seed() }, app.matchPack); put({ ...p, last: { us: f.us, them: f.them, level: f.level, len: f.len,...scheme } }); lineup(app, m); },
    startGame(m) { if (app.early()) return; commit(m); run(m); }, keepGame: commit,
    resumeGame(m, now = false) { if (app.early()) return; if (m.phase === 'break' && !now) return pause(app, m); const n = app.G.resume(m); if (n !== m) commit(n); run(n); },
    openCup(f) { const p = app.play; if (!p.cup || rivalOf(p.cup) < 0) put({ ...p, last: { us: f.us, them: f.them, level: f.level, len: f.len,...(app.sport==='five'?{offense:f.offense??'adaptive',defense:f.defense??'man'}:{}) }, cup: newCup({ us: f.us, level: f.level, len: f.len, seed: seed() }, app.matchPack), cupLive: null }); cup(app); },
    prepareCup() { const c = app.play.cup; lineup(app, app.G.newGame({ us: c.us, them: rivalOf(c), level: c.level, len: c.len, seed: seed(), cup: true,...(app.sport==='five'?{tactic:{offense:app.play.last?.offense??'adaptive',defense:app.play.last?.defense??'man'}}:{}) }, app.matchPack)); },
    dropCup() { put({ ...app.play, cup: null, cupLive: null }); },
  });
}

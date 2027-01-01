// 농구 코트 진행: 공격권을 차례로 열고, 끝난 결과를 넘기고, 다음을 연다. 승부처와 일반 경기가 같은 고리를 쓴다.
import { DT, step, bestPassTarget } from '../../core/five/play.mjs';
import { dribbleCycle } from '../../core/five/shot.mjs';
import { diffOf, makePlay, verdict } from '../../core/five/clutch.mjs';
import { commit as commitGame, open as openGame, partName } from '../../core/five/game.mjs';
import { sfx } from '../audio.mjs';
import { worldAim } from '../play/input.mjs';
import { dress } from '../play/kits.mjs';
import { createCamera } from './camera.mjs';
import { createScene, fiveWorld } from './scene.mjs';

export const clockText = (sec) => { const v = Math.ceil(Math.max(0, sec)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
const violations={backcourt:['백코트','bad'],eightSeconds:['8초 초과','bad'],inboundClock:['5초 초과','bad']};
const CALL = { off: {...violations,tip:['점프볼','small'],charge:['공격자 파울','bad'],foul: ['슈팅 파울 · 자유투', 'good'], steal: ['뺏겼다', 'bad'], make: ['성공', 'good'], miss: ['빗나갔다', 'bad'], block: ['막혔다', 'bad'], strip: ['뺏겼다', 'bad'], intercept: ['끊겼다', 'bad'], clock: ['시간 끝', 'bad'] }, def: {...Object.fromEntries(Object.entries(violations).map(([k,v])=>[k,[v[0],'good']])),tip:['점프볼','small'],charge:['공격자 파울','good'],foul: ['슈팅 파울 · 자유투', 'bad'], make: ['실점', 'bad'], miss: ['막아 냈다', 'good'], block: ['블록!', 'good'], steal: ['가로챘다', 'good'], clock: ['시간 끝', 'good'], strip: ['뺏었다', 'good'], intercept: ['끊었다', 'good'] } };

export function createCourt(stage, data) {
  const { g, input, pace } = stage, cam = createCamera(), T = data.tuning; let run = null, scene = null, bounce = null;
  const driver = {
    resize(w,h,dpr){cam.c.fullCourt=!!run?.team;const wide = w > h; cam.fit(w, h, wide ? 58 : 104, wide ? 14 : Math.min(190, h * 0.23)); cam.c.quality=stage.quality;scene?.arena.buildStands(w,h,dpr); },
    redraw() { if (run?.s) scene.draw(g, run.s, 0, { calm: true, showMeter:true,tag:run.team,map:stage.showMap }); },
    takes:()=>run&&run.state!=='after',
    snapshot:()=>run?.game||null,
    leave(stay){
      const r=run;if(!r||!r.team||r.state==='after')return;
      if(['flight','rebound','freeThrow','ftSetup','ftAim'].includes(r.s.phase)){for(let i=0;i<1200&&!r.s.out;i++)step(r.s,{},DT);if(r.s.out&&r.state!=='after')ended(r.s);}
    },
    tap(x, y) {
      if(run?.state!=='play'||!['live','inbound'].includes(run.s.phase)) return; let best = null, bd = 54;
      if(run.s.side==='def'){
        if(!run.team)return;
        for(const a of run.s.def){const p=fiveWorld(run.s,a),q=cam.at(p.x,p.y,.92);if(q[2]<=0)continue;const d=Math.hypot(q[0]-x,q[1]-y);if(d<bd){bd=d;best=a;}}
        if(best)run.pendingSwitch=best.id;
        return;
      }
      for (const t of scene.targets(run.s)) { const d = Math.min(Math.hypot(t.x - x, t.y - y), Math.hypot(t.bx - x, t.by - y)); if (d < bd) { bd = d; best = t; } } if (best) input.st.pass = best.i;
    },
    frame,
  };
  /** o: { game, us, them, taught, settings, exit(), done(game), commit(out, used) → 다음 game, squad·base(승부처) 또는 pack(일반 경기) } */
  function open(o) {
    run = { ...o, team: !!o.pack, state: 'intro', s: null, wait: 0, teach: !o.taught, first: true }; cam.c.fullCourt=run.team;scene=createScene(cam,run.team?{...T.court,length:28,full:true}:T.court,o.us.kit[0]);
    stage.open(driver, { ...o, sport: 'five', note:o.note??'마지막 완료된 플레이부터 이어집니다.' }); next();
  }
  function next() {
    const r = run, s = r.s = r.team ? openGame(r.game, r.pack,{manualFreeThrows:true}) : makePlay(r.game, r.squad, data), off = s.side === 'off'; Object.assign(r,{state:r.team&&!r.first?'play':'intro',wait:0,acc:0,slow:1,after:null}); input.clear(); r.pendingSwitch=undefined; r.buttonPhase=null; bounce=null; input.st.touched = false; input.live = true;
    scene.reset(s, { kits: dress(r.us, r.them, (p) => (off === (p.team === 0) ? 0 : 1)) }); stage.begin(); cam.c.quality=stage.quality; scene.draw(g, s, 0, {calm:true,tag:r.team,map:stage.showMap}); document.body.dataset.phase = 'court'; document.body.dataset.play = s.side; hud();
    buttons(s);stage.call('');
    if(r.team){stage.banner(r.first&&partName(r.game),r.first&&(s.phase==='tip'?'점프볼':off?'우리 공격':'상대 공격'),'');if(!r.first&&s.phase==='inbound')stage.call('인바운드','small',.6);} else {
      const n = r.game.log.length, P = T.play; stage.banner((n >= P.possessions ? '연장' : `${off ? '공격' : '수비'} ${Math.floor(n / 2) + 1} / ${P.possessions / 2}`) + (r.who ? ` · ${r.who}` : ''), s.scene.label|| (off?'공격':'수비'),'');
    }
  }
  function buttons(s){
    const off=s.side==='off',special=['tip','ftAim'].includes(s.phase),inbound=s.phase==='inbound',key=[s.side,special?s.phase:inbound?'inbound':'normal',run.team].join(':');
    if(run.buttonPhase===key)return;run.buttonPhase=key;
    stage.pads(s.phase==='ftAim'?'자유투':s.phase==='tip'?'점프':inbound&&off?'패스':inbound?'':off?'슛':'블록',special||inbound?'':off?'개인기':'스틸',special||inbound?'':off?'패스':'밀착',!off&&run.team&&!special&&!inbound?'전환':'',off&&!special&&!inbound?'스크린':'',off&&!special&&!inbound?'드라이브':'');
  }
  function hud() {
    const r = run, m = r.game, P = T.play; if (r.team) { stage.score(...m.score); stage.pips([],partName(m)+' · 파울 '+(m.teamFouls||[0,0]).join(':')); clock(); return; }
    const log = m.log, f = (side) => log.filter((x) => x.side === side).reduce((v, x) => v + x.pts, 0); stage.score(r.base + Math.max(0, m.diff) + f('off'), r.base + Math.max(0, -m.diff) + f('def')); clock();
    // 연장에서는 이번 연장의 두 번만 보여 준다
    const n = log.length, over = n >= P.possessions && !(n === P.possessions && r.state === 'after'), from = over ? P.possessions + Math.floor((n - P.possessions - (r.state === 'after' ? 1 : 0)) / P.overtime) * P.overtime : 0;
    stage.pips(Array.from({ length: over ? P.overtime : P.possessions }, (_, k) => { const i = from + k, x = log[i]; return `${i % 2 ? 'def' : 'off'} ${x ? ((x.objectiveSuccess??((x.pts > 0) === (x.side === 'off'))) ? 'good' : 'bad') : i === n ? 'now' : ''}`; }));
  }
  function clock() { const r = run, s = r.s; if (!r.team) return stage.clock(Math.ceil(s.clock), s.clock < 3); const left = r.state === 'after' ? r.game.phase === 'play' ? r.game.left : 0 : r.game.left-(s.fullCourt?s.gameUsed:Math.min(s.t,s.ft?.length?s.releaseTime:(s.finishTime??Infinity))); stage.clock(`${clockText(left)} · ${Math.ceil(s.clock)}`, left < 10 || s.clock<4); }
  const used=s=>s.fullCourt?s.gameUsed:s.ft?.length ? s.releaseTime+(s.rebound?.afterFree?s.rebound.after:0) : (s.finishTime ?? s.t);
  function events(s, calm) {
    const r = run, ours = s.side === 'off';
    for (const e of s.events) {
      scene.on(e.type, s, calm);
      if(e.type==='inboundReset'){stage.call('인바운드 재정렬','small',.7);} else if (e.type === 'cross') {sfx('cross'); if(ours) stage.call(({cross:'크로스오버',spin:'스핀무브',stepback:'스텝백'})[e.motion]||'개인기','small',0.5);} else if (e.type === 'pass') {sfx('pass');if(ours&&e.style!=='chest')stage.call(e.style==='lob'?'로브 패스':'바운드 패스','small',.6);} else if (e.type === 'catch') sfx('catch'); else if (e.type === 'gather') { sfx('squeak'); }
      else if(e.type==='charge'){sfx('whistle');stage.call('공격자 파울','small',1);} else if(e.type==='tipTap'){stage.call('점프볼','small',.6);} else if(e.type==='foul'){sfx('whistle');stage.call(e.bonus?'보너스 자유투':'파울','small',1);} else if(e.type==='ftReady'){stage.call('자유투','small',1.0);} else if(e.type==='freeThrow') {stage.call(`자유투 ${e.n}/${e.total}`,'small',1);} else if(e.type==='rebound'){stage.call('리바운드','small',0.8);} else if (e.type === 'release') { sfx(e.grade === 'perfect' && ours && s.shot.by === 0 ? 'perfect' : 'release'); if(!s.fullCourt){r.after=r.commit(s.result,used(s));if(!calm&&s.shot.made&&!s.ft?.length&&last(r))r.slow=.6;} } else if (e.type === 'end') ended(s);
    }
    if(s.phase==='live'&&s.holder>=0){const h=s.off[s.holder],c=dribbleCycle(h);if(bounce?.key===h.key&&c.bounce>bounce.n)sfx('dribble');bounce={key:h.key,n:c.bounce};}else bounce=null;
  }
  const last = (r) => (r.team ? r.after.phase !== 'play' : r.game.log.length >= T.play.possessions - 2); // 마지막 슛은 천천히 본다
  function ended(s) { // 슛은 손을 떠난 순간 이미 저장했다. 연출 중에 꺼도 이어지고, 결과를 보고 되돌릴 수 없다.
    const r = run, o = s.out, off = s.side === 'off', [t, c] = CALL[s.side][o.kind] || ['공수 전환','small']; r.state = 'after'; input.live = false; r.slow = 1;
    if(o.kind!=='tip')sfx(o.kind === 'make' ? (off ? 'make' : 'foeMake') : o.kind === 'miss' ? (off ? 'miss' : 'stop') : o.kind === 'block' ? 'block' : o.kind === 'clock' ? 'buzzer' : off ? 'lost' : 'steal');
    r.game = r.after || r.commit(o, used(s)); hud(); stage.call(o.objective==='pass'?(o.objectiveSuccess?(o.pts?'패스 성공 · '+o.pts+'점':'패스 성공 · 슛 실패'):'패스 실패'):o.kind === 'make' ? (off ? (s.shot?.motion==='dunk'?'덩크!':`${o.pts}점!`) : `${o.pts}점 실점`) : o.kind==='tip'?(o.tipTeam===0?'우리 공':'상대 공'):o.kind==='foul' ? (o.fta?'자유투':'파울') : t, o.objective==='pass'?(o.objectiveSuccess?'good':'bad'):c, 9); stage.banner(); r.first = false;
    if (r.team && r.game.phase !== 'play') { sfx('buzzer'); } r.wait=r.team ? (o.kind==='charge'?.50:.16) : pace>1 ? .4 : T.play.dead;
  }
  function frame(dt) {
    const r = run, s = r.s, calm = stage.calm; if (r.state === 'intro') { input.aim();r.wait += dt; const quick = r.team && !r.first; if (r.wait > (quick ? 0.25 : 0.35) && (quick || input.st.touched || (r.wait > 2.2 && !r.teach))) { r.state = 'play'; stage.banner(); } } // 최초 조작/기존 자동 시작 기준 유지.
    if (r.state === 'play' || r.state === 'after') {
      r.acc = Math.min(r.acc + dt * r.slow, 0.25);
      while (r.acc >= DT) { r.acc -= DT; const i=r.state==='play'?input.take():{},{mx,my}=worldAim(cam,i.mx||0,i.my||0,!!s.fullCourt&&s.attackTeam===1);const pass=i.pass||(i.c&&s.side==='off'&&s.phase==='live'?bestPassTarget(s):0),switchTo=r.pendingSwitch??i.switchTo;r.pendingSwitch=undefined;
      step(s,s.phase==='ftAim'?{ft:i.a}:s.phase==='tip'?{tip:i.a}:s.side==='off'?{mx,my, shoot:i.a, move:i.b, moveType:i.moveType, shootType:i.shotStyle||i.shootType, screen:i.screen,drive:i.drive,pass,passStyle:i.passStyle}:{mx,my,jump:i.a,steal:i.b,guard:i.cHeld||i.sprint,switch:i.switch,switchTo});events(s,calm); }
    }
    buttons(s);
    clock(); document.body.dataset.play = r.state === 'after' ? 'after' : `${s.side}-${s.phase}`;
    stage.begin(); cam.c.quality=stage.quality; scene.draw(g, s, r.state === 'intro' ? 0 : dt * r.slow, {calm,showMeter:true,tag:r.team,map:stage.showMap}); if (r.state === 'intro') s.events.length = 0; stage.stick();
    if (r.state === 'after' && (r.wait -= dt) <= 0) {
      const over = r.team ? r.game.phase !== 'play' : verdict(r.game, T.play); if (!over) { r.teach = r.teach && (r.team ? r.game.turn : r.game.log.length) < 4; return next(); }
      const { done, game } = r; run = null; scene = null; stage.close(); if (game.phase !== 'break') sfx((game.score ? game.score[0] - game.score[1] : diffOf(game)) > 0 ? 'win' : 'loss'); done(game);
    }
  }
  return { open, cam, state: () => run };
}

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMatch, DT, place, step, tackleOdds } from '../core/eleven/match.mjs';
import { chance, doPass, passOutlook, shoot } from '../core/eleven/ball.mjs';
import { autoClutch, boxOf, cleanClutch, commit, createClutch, makePlay, stepPlay, verdict } from '../core/eleven/clutch.mjs';
import { LEN, offsideLine } from '../core/eleven/pitch.mjs';
import { elevenData, side11 } from './helpers.mjs';

const data = elevenData(), T = data.tuning, lv = T.levels.normal;
const game = (o = {}) => createMatch({ squads: [side11(78), side11(78)], levels: [lv, lv], clock: 60, seed: 5, ...o }, T);
const run = (s, n, inp = null) => { for (let i = 0; i < n && s.phase !== 'over'; i++) step(s, inp); return s; };

test('같은 시드면 경기가 똑같이 흘러간다', () => {
  const a = run(game(), 2000), b = run(game(), 2000); assert.deepEqual([a.ball, a.stat, a.p.map((p) => p.x)], [b.ball, b.stat, b.p.map((p) => p.x)]);
});
test('시간이 끝나면 끝나고, 선수와 공이 경기장을 벗어나지 않는다', () => {
  for (const seed of [1, 2, 3]) { const s = game({ seed, clock: 45 }); let n = 0; while (s.phase !== 'over') { step(s, null); assert(++n < 9000, '끝나지 않는다'); for (const p of s.p) assert(Math.abs(p.x) < 37 && p.y > -3 && p.y < LEN + 3); assert(Number.isFinite(s.ball.x) && Math.abs(s.ball.x) < 60); } }
});
test('골은 공이 골문 안으로 줄을 넘었을 때만 인정하며 반사신경은 선방률을 높인다', () => {
  // Same 120 independently spaced seeds for each keeper rating; only reflex is varied.
  // Original 60 adjacent seeds yielded too few goals with the upgraded keeper, hiding geometry coverage.
  const bins=[];
  for(const reflex of [45,78,95]){
    let goals=0,saves=0;
    for(let i=0;i<120;i++){
      const seed=(i*7919+177)>>>0,s=game({seed});
      place(s,{kind:'free',team:0,x:0,y:12});
      for(const p of s.p)if(p.team===1&&p.slot)p.y=60;
      s.p[11].gk={...s.p[11].gk,reflex};
      shoot(s,s.p[s.ball.owner],'perfect');
      const initial=s.shot;
      for(let tick=0;tick<200&&s.shot===initial&&!initial.done&&s.phase==='live';tick++){
        step(s,null);
        if(s.events.some(e=>e.type==='goal')){
          assert(s.ball.y<0.05&&Math.abs(s.ball.x)<3.66&&s.ball.z<2.44);
          assert.equal(initial.goal,true);
        }
        if(s.events.some(e=>e.type==='save'))saves++;
      }
      if(initial.goal){goals++;assert.equal(s.stat[0].goals,1);}
    }
    bins.push({goals,saves});
  }
  // Retain substantial goal coverage, plus a stronger comparative assertion.
  assert(bins[1].goals>10&&bins[1].goals<116,JSON.stringify(bins));
  assert(bins[0].goals>bins[1].goals&&bins[1].goals>bins[2].goals,JSON.stringify(bins));
  assert(bins[0].saves<bins[1].saves&&bins[1].saves<bins[2].saves,JSON.stringify(bins));
});
test('골이 된 공은 그물을 뚫고 나가지 않는다', () => {
  let seen = 0;
  for (let seed = 0; seed < 60; seed++) {
    const s = game({ seed }), P = s.T.pitch; place(s, { kind: 'free', team: 0, x: 9, y: 12 }); for (const p of s.p) if (p.team === 1 && p.slot) p.y = 60; shoot(s, s.p[s.ball.owner], 'perfect');
    for (let i = 0; i < 260 && s.phase !== 'over'; i++) { step(s, null); if (s.phase === 'dead' && s.stat[0].goals) { seen++; assert(Math.abs(s.ball.x) <= P.goalHalf && s.ball.z <= P.goalH && s.ball.y >= -1.8, `x ${s.ball.x} y ${s.ball.y} z ${s.ball.z}`); } }
  }
  assert(seen > 100);
});
test('오프사이드 자리의 동료가 받으면 상대 공이 된다', () => {
  const s = game(); place(s, { kind: 'free', team: 0, x: 0, y: 45 }); s.fresh = false; const a = s.p[s.ball.owner], b = s.p[10]; for (const p of s.p) if (p.team === 1 && p.slot) { p.y = 42; p.x = -30 + p.slot * 2; } if (a === b) return;
  b.x = 6; b.y = 28; s.line[0] = offsideLine(s, 0); doPass(s, a, b, { to: { x: 6, y: 28 }, d: 18, v: 20, lob: false }); assert(s.ball.off.includes(b.id));
  for (let i = 0; i < 150 && s.phase === 'live'; i++) step(s, null); assert.equal(s.next?.kind, 'free'); assert.equal(s.next.team, 1);
});
test('스로인, 골킥, 코너킥의 팀이 맞다', () => {
  const out = (last, x, y) => { const s = game(); s.ball.owner = -1; Object.assign(s.ball, { last, x, y, vx: x > 30 ? 20 : 0, vy: y < 5 ? -20 : 0, kind: 'loose' }); for (const p of s.p) p.y = 60; s.ball.owner = -1; run(s, 20); return s.next; };
  assert.deepEqual([out(5, 33.8, 50).kind, out(5, 33.8, 50).team], ['throw', 1]); assert.deepEqual([out(5, 20, 0.5).kind, out(5, 20, 0.5).team], ['goalkick', 1]); assert.deepEqual([out(13, 20, 0.5).kind, out(13, 20, 0.5).team], ['corner', 0]);
});
test('가까울수록, 압박이 없을수록 골 확률이 높다', () => {
  const at = (y, foe) => { const s = game(); place(s, { kind: 'free', team: 0, x: 0, y }); const p = s.p[s.ball.owner]; for (const q of s.p) if (q.team === 1 && q.slot) { q.x = 30; q.y = 90; } if (foe) { const f = s.p[12]; f.x = 0.8; f.y = y + 0.8; } return chance(s, p); };
  assert(at(8) > at(16) && at(16) > at(28)); assert(at(14) > at(14, true));
});
test('길목이 비면 패스 확률이 오르고, 수비가 좋으면 잘 뺏긴다', () => {
  const s = game(); place(s, { kind: 'free', team: 0, x: 0, y: 50 }); const a = s.p[s.ball.owner], b = s.p.find((p) => p.team === 0 && p !== a && p.slot); b.x = 14; b.y = 50; b.vx = b.vy = 0; for (const q of s.p) if (q.team === 1) { q.x = -30; q.y = 20; }
  const free = passOutlook(s, a, b).p; s.p[12].x = 8; s.p[12].y = 50; assert(free > 0.8 && passOutlook(s, a, b).p < free - 0.2);
  const d = s.p[12]; d.r = { ...d.r, defend: 90 }; const hi = tackleOdds(s, d, a); d.r = { ...d.r, defend: 60 }; assert(hi > tackleOdds(s, d, a));
});
test('입력으로 슛, 패스, 선수 바꾸기를 할 수 있다', () => {
  const s = game(); place(s, { kind: 'free', team: 0, x: 0, y: 22 }); const me = s.me, on = { mx: 0, my: 0, a: true, b: false, c: false, to: -1 }; step(s, on); assert(s.charge); run(s, 20, on); step(s, { ...on, a: false }); assert.equal(s.ball.kind, 'shot'); assert.equal(s.ball.last, me);
  const q = game(); place(q, { kind: 'free', team: 0, x: 0, y: 60 }); step(q, { ...on, a: false, b: true, my: -1 }); assert(['pass', 'lob'].includes(q.ball.kind)); assert(q.p[q.ball.to].team === 0);
  const r = game(); place(r, { kind: 'free', team: 1, x: 0, y: 60 }); run(r, 10, { ...on, a: false }); const was = r.me; step(r, { ...on, a: false, sw: true }); assert.notEqual(r.me, was);
});
test('승부처: 모든 상황이 끝나고 기록이 규칙에 맞는다', () => {
  const squad = { me: side11(80)[9], slot: 9, mates: side11(76).filter((_, i) => i !== 9), foes: side11(76), eff: {} };
  for (const sc of data.moments.scenes) { const g = { ...createClutch({ seed: 9, diff: 0, scenes: [sc.id] }), log: sc.side === 'def' ? [{ side: 'off', pts: 0, kind: 'clock' }] : [] }, s = makePlay(g, squad, data); assert.equal(s.scene.id, sc.id); assert.equal(s.me, 9); for (let i = 0; i < 2000 && !s.out; i++) stepPlay(s, { mx: 0, my: 0, a: false }); assert(s.out, sc.id); }
  for (let seed = 1; seed < 6; seed++) { const g = autoClutch(createClutch({ seed, diff: 0, scenes: [] }), squad, data); assert(verdict(g, T.play)); assert.deepEqual(cleanClutch(JSON.parse(JSON.stringify(g)), data), g); boxOf(g); }
  const g = createClutch({ seed: 1, diff: 0, scenes: [] }); assert.throws(() => cleanClutch({ ...g, log: [{ side: 'off', pts: 5, kind: 'goal' }] }, data)); const w = commit(g, { pts: 1, kind: 'goal', mine: true }); assert.equal(boxOf(w).goal, 1);
});

test('12m 중앙 무압박 perfect 슛은 골키퍼 반응 시간과 측면 코스를 실제로 활용한다',()=>{
 const count=(grade,depth)=>{
  let goals=0;
  for(let seed=0;seed<60;seed++){
   const s=game({seed});place(s,{kind:'free',team:0,x:0,y:depth});for(const p of s.p)if(p.team===1&&p.slot)p.y=60;
   shoot(s,s.p[s.ball.owner],grade);const shot=s.shot;
   for(let i=0;i<200&&s.shot===shot&&!shot.done&&s.phase==='live';i++)step(s,null);
   if(shot.goal){goals++;assert(s.ball.y<.05&&Math.abs(s.ball.x)<3.66&&s.ball.z<2.44);}
  }return goals;
 };
 const perfect=count('perfect',12),ordinary=count('good',12),long=count('perfect',20);
 assert(perfect>=18&&perfect<=35,JSON.stringify({perfect,ordinary,long}));assert(perfect>ordinary&&perfect>long);
});

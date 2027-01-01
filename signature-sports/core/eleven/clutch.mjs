// 축구 승부처. 포지션별 장면을 배정하고 팀 공격·수비의 끝난 결과만 저장한다. 농구 clutch.mjs와 같은 모양의 함수를 준다.
import { makeRng } from '../rng.mjs';
import { clamp, far } from './pitch.mjs';
import { createMatch, DT, place, step } from './match.mjs';
import { BOTS, botInput, newMind } from './bot.mjs';

// Old saves without a schedule retain the original alternating order.
const roles={GK:[1,5],CB:[2,4],FB:[3,3],CM:[3,3],WG:[4,2],ST:[5,1]};
const SHOTS=new Set(['edge','alone','long','combination','rebound']);
const PASS=new Set(['counter','wing','left','build','through','cutback','keeper-build']);
export const sideAt=(c,i)=>c.sides?.[i]??(i%2?'def':'off');
export const createClutch = ({ seed, diff, scenes, playoff = false, sides }) => ({ seed: seed >>> 0, diff, scenes: [...scenes], playoff, ...(sides?{sides:[...sides]}:{}), log: [] });
export const sideOf = c=>sideAt(c,c.log.length);
export const diffOf = c=>c.log.reduce((v,r)=>v+(r.side==='off'?r.pts:-r.pts),c.diff);
export function roleScenes(position,seed,data){
  const rng=makeRng(seed>>>0),P=data.tuning.play,[offN,defN]=roles[position]??roles.CM;
  const sides=Array(offN).fill('off').concat(Array(defN).fill('def'));
  for(let i=sides.length-1;i>0;i--){const j=Math.floor(rng.next()*(i+1));[sides[i],sides[j]]=[sides[j],sides[i]];}
  // Overtime retains a paired attack and defense for each round.
  for(let i=0;i<P.overtime*P.maxOvertimes;i++)sides.push(i%2?'def':'off');
  const pool=side=>data.moments.scenes.filter(x=>x.side===side&&(
    position==='GK'?(side==='off'?x.id==='keeper-build':!['press','chase'].includes(x.id)):!x.id.startsWith('keeper-')));
  const weights=(x)=>x.side==='off'?(position==='ST'?(SHOTS.has(x.id)?4:1):position==='WG'?(['wing','left','cutback','counter'].includes(x.id)?4:2):position==='CM'?(['build','through','long','combination'].includes(x.id)?4:2):SHOTS.has(x.id)?1:4):(position==='CB'||position==='GK'?(['guard','duel','box-cross','keeper-one'].includes(x.id)?4:2):position==='FB'||position==='WG'?(['flank','box-cross','chase'].includes(x.id)?4:2):(['press','screen','chase'].includes(x.id)?4:2));
  const used={off:new Set(),def:new Set()};
  const scenes=sides.map(side=>{const all=pool(side);let l=all.filter(x=>!used[side].has(x.id));if(!l.length){used[side].clear();l=all;}let w=rng.next()*l.reduce((n,x)=>n+weights(x),0),x=l.find(y=>(w-=weights(y))<=0)??l.at(-1);used[side].add(x.id);return x.id;});
  return {sides,scenes};
}
export function backgroundDiff(sides,seed,P){
  const initial=sides.slice(0,P.possessions),off=initial.filter(x=>x==='off').length,def=initial.length-off;
  const rng=makeRng((seed^0x71ff953b)>>>0);let diff=0;
  // Roles show different portions of the match. Equalize the number of underlying
  // scoring opportunities by simulating the unshown chances, with equal neutral odds.
  for(let i=0;i<Math.max(0,def-off);i++)if(rng.chance(.32))diff++;
  for(let i=0;i<Math.max(0,off-def);i++)if(rng.chance(.32))diff--;
  return diff;
}
export function verdict(c,P) {
  const n=c.log.length,d=diffOf(c);
  if(n<P.possessions){let ours=0,theirs=0;for(let i=n;i<P.possessions;i++)sideAt(c,i)==='off'?ours++:theirs++;return d>theirs*P.best?'win':-d>ours*P.best?'loss':null;}
  if((n-P.possessions)%P.overtime){
    let ours=0,theirs=0;const end=n+P.overtime-(n-P.possessions)%P.overtime;
    for(let i=n;i<end;i++)sideAt(c,i)==='off'?ours++:theirs++;
    return d>theirs*P.best?'win':-d>ours*P.best?'loss':null;
  }
  if(d)return d>0?'win':'loss';
  return n>=P.possessions+P.overtime*P.maxOvertimes?'tie':null;
}
/** squad: { me, slot, mates[10], foes[11], eff }. 내 선수는 자기 자리(slot)에 선다. */
export function makePlay(c, squad, data) {
  const n = c.log.length, side = sideOf(c), T = data.tuning, list = data.moments.scenes.filter((x) => x.side === side), scene = list.find((x) => x.id === c.scenes[n % c.scenes.length]) || list[(c.seed + n * 7) % list.length];
  const us = [...squad.mates]; us.splice(squad.slot, 0, squad.me); const lv = T.levels.mate;
  const s = createMatch({ squads: [us, squad.foes], mode: 'clutch', levels: [lv, lv], kickoff: side === 'off' ? 0 : 1, clock: scene.clock ?? T.play.clock, seed: makeRng((c.seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0).next() * 2 ** 32, star: squad.slot, eff: squad.eff, energy: 0.6 }, T);
  s.scene = scene; s.side = side; s.out = null; s.lost = 0; setScene(s, scene, side); return s;
}
function setScene(s,scene,side){
  const [x,y]=scene.ball,me=s.p[s.star],lane=x<0?-1:1;
  const put=(p,q)=>Object.assign(p,{x:clamp(q[0],-32,32),y:clamp(q[1],1,104),vx:0,vy:0});
  place(s,{kind:'free',team:side==='off'?0:1,x,y});
  s.fresh=false;
  for(const p of s.p)if(p.id!==s.ball.owner)put(p,[p.go.x,p.go.y]);
  for(const [i,a,b] of scene.put||[])if(i!==s.star)put(s.p[i],[a,b]);
  const h=side==='off'?me:s.p[s.ball.owner].slot?s.p[s.ball.owner]:s.p[20];
  const mates=s.p.filter(q=>q.team===0&&q!==me&&q.slot);
  const foes=s.p.filter(q=>q.team===1&&q.slot);
  const target=(pos,prefer=9)=>{const q=mates.find(p=>p.slot===prefer)||mates.slice().sort((a,b)=>far(a,{x:pos[0],y:pos[1]})-far(b,{x:pos[0],y:pos[1]}))[0];put(q,pos);s.taskTarget=q.id;return q;};
  const avoid=(p,at,gap)=>{const d=far(p,at);if(d>=gap)return;const dx=p.x-at.x||lane,dy=p.y-at.y||1,l=Math.hypot(dx,dy);put(p,[at.x+dx/l*gap,at.y+dy/l*gap]);};
  s.task=side==='def'?'defend':me.slot===0||PASS.has(scene.id)?'pass':'shoot';
  if(s.task==='shoot'){
    // Real shot types retain depth/angle instead of becoming one identical six-second tap-in.
    const spots={edge:[lane*3,19],alone:[lane*5,12],long:[lane*3,28],combination:[lane*8,19],rebound:[lane*7,10]};
    put(me,spots[scene.id]||[x,y]);
    for(const p of foes){
      if(scene.id==='alone'||scene.id==='rebound'){if(p.y<me.y+5)put(p,[p.x,me.y+5+Math.abs(p.x)*.09]);}
      else if(scene.id==='long'){if(Math.abs(p.x-me.x)<4&&p.y<me.y+4&&p.y>8)put(p,[p.x+(p.x<me.x?-5:5),p.y]);}
      else if(Math.abs(p.x-me.x)<4&&p.y<me.y+3&&p.y>6)put(p,[p.x+(p.x<me.x?-5:5),p.y]);
      avoid(p,me,scene.id==='long'?4.5:4);
    }
    for(const p of mates)avoid(p,me,5);
    put(s.p[11],[scene.id==='rebound'?-lane*3.4:-lane*1.2,scene.id==='alone'?4:1.3]);
    s.clock=scene.clock??9;
  } else if(s.task==='pass'){
    const id=me.slot===0?'keeper-build':scene.id,spots={
      counter:{me:[lane*7,42],to:[-lane*5,26],time:16},
      wing:{me:[23,18],to:[0,9],time:15},left:{me:[-23,20],to:[0,10],time:15},
      build:{me:[0,32],to:[lane*3,19],time:15},through:{me:[lane*5,47],to:[-lane*5,35],time:18},
      cutback:{me:[lane*22,7],to:[lane*2,13],time:14},
      'keeper-build':{me:[0,98],to:[lane*9,71],time:24}};
    const q=spots[id]||spots.build;put(me,q.me);const receiver=target(q.to,9);
    const support=mates.filter(p=>p!==receiver).sort((a,b)=>far(a,receiver)-far(b,receiver))[0];
    if(support)put(support,[receiver.x+(receiver.x>0?-10:10),receiver.y+6]);
    // Clear a realistic passing corridor but keep defenders in front/behind the receiver.
    const dx=receiver.x-me.x,dy=receiver.y-me.y,len=Math.hypot(dx,dy)||1;
    for(const p of foes){
      const t=((p.x-me.x)*dx+(p.y-me.y)*dy)/(len*len);
      const px=me.x+dx*t,py=me.y+dy*t;
      if(t>0&&t<1&&Math.hypot(p.x-px,p.y-py)<4.8){
        const sign=p.x<px?-1:1;put(p,[px-dy/len*sign*6,py+dx/len*sign*6]);
      }
      avoid(p,me,4);avoid(p,receiver,4.8);
    }
    // Keep the receiver onside at the pass instant. Move two defenders goal-side if needed.
    const goalSide=foes.slice().sort((a,b)=>a.y-b.y);
    for(const [i,p] of goalSide.slice(0,2).entries()){
      if(id==='through')put(p,[i===0?-23:23,receiver.y-3]);
      else if(p.y>receiver.y-2)put(p,[p.x>0?12:-12,Math.max(2,receiver.y-3)]);
    }
    if(id==='through')for(const p of foes)if(!goalSide.slice(0,2).includes(p)&&p.y<receiver.y+2&&Math.abs(p.x-receiver.x)<13)put(p,[p.x<receiver.x?-20:20,receiver.y+3]);
    s.clock=q.time;
  }else{
    if(me.slot===0){
      const spots={'keeper-one':[lane*3,91.5],guard:[lane*3,86],duel:[lane*8,87],flank:[lane*20,88],'box-cross':[lane*21,94],screen:[lane*5,77]};
      const start=spots[scene.id]||[lane*4,86];put(h,start);put(me,[clamp(start[0]*.13,-2,2),101.5]);
      if(scene.id!=='keeper-one'){
        const guards=s.p.filter(p=>p.team===0&&[2,3,5].includes(p.slot));
        guards.forEach((p,i)=>put(p,[clamp(start[0]+(i-1)*2.8,-30,30),Math.min(99,start[1]+2.9+i*.6)]));
      }
    }
    else{
      put(h,[x,y]);put(me,[x+lane*(scene.id==='flank'||scene.id==='box-cross'?1.1:.3),y+({chase:3.2,press:2.8,duel:2.3,screen:3.4,guard:2.4,flank:2.7,'box-cross':2.8}[scene.id]??2.5)]);
      me.dir={x:0,y:-1};
    }
    h.dir={x:0,y:1};
    for(const p of s.p)if(me.slot!==0&&p.team===0&&p!==me&&p.slot&&far(p,h)<7)put(p,[clamp(h.x+lane*9,-32,32),h.y-5]);
    s.clock=scene.clock??9;
  }
  if(side==='off')h.dir={x:0,y:-1};
  s.ball.x=h.x;s.ball.y=h.y;s.ball.owner=s.ball.last=h.id;s.ball.kind='held';s.ball.z=0;
  s.startClock=s.clock;s.duration=s.clock;s.set=null;s.tick=0;s.mind={t:me.slot===0&&side==='def'?1.12:.8,plan:null};s.me=s.star;s.start=s.stat.map(()=>0);
}
/** 한 간격. 장면이 끝나는 조건을 함께 본다. */
export function stepPlay(s, inp, dt = DT) {
  if (s.out) { if (s.phase === 'dead') { s.dead = 9; step(s, inp, dt); } else { s.ending = (s.ending || 0) + dt; if (s.phase === 'live' && s.ball.owner < 0) step(s, null, dt); else s.events.length = 0; } return s; }
  const atk = s.side === 'off' ? 0 : 1; if (s.shot && !s.shot.done) s.lastShot = s.shot; step(s, inp, dt); if (s.shot) s.lastShot = s.shot;
  const g = s.log[0], b = s.ball, h = b.owner >= 0 ? s.p[b.owner] : null; s.lost = h && h.team !== atk ? s.lost + dt : 0;
  const S=s.lastShot;
  // Individual involvement is tracked separately from the team's eventual result.
  const end=(kind,pts=0,by=S?.by??s.star,success=null)=>{
    s.out={pts,kind,by:by%11,mine:by===s.star,assist:!!g&&g.help===s.star,xg:S?+S.xg.toFixed(3):0,grade:S?.grade||null,early:!!S?.early,press:S?+S.press.toFixed(2):0,stop:s.stopBy===s.star,shotsTaken:s.p[s.star].sh||0,taskSuccess:success??(atk===0?['goal','corner','penalty'].includes(kind):['lost','save','clear'].includes(kind))};
    s.events.push({type:'over',kind});
  };
  for(const e of s.events)if(['win','tackle','block','clear','save','gkCatch','gkPunch'].includes(e.type)&&s.p[e.by]?.team!==atk)if(s.stopBy!==s.star||e.by===s.star)s.stopBy=e.by;
  if(g)end('goal',1,g.by);
  else if(s.phase==='dead'){
    const restart=s.next,our=restart?.team===0;
    if(atk===0&&our&&['corner','penalty'].includes(restart?.kind))end(restart.kind,0,S?.by??s.star,true);
    else if(atk===1&&our)end(S?.save?'save':S?'wide':'clear',0,S?.by??s.star,true);
    else end(restart?.kind==='penalty'?'penalty':S?.blocked?'block':S?.save?'save':S?'wide':restart?.kind==='free'?'offside':'out',0,S?.by??s.star,false);
  }
  else if(h&&h.team!==atk&&!h.slot&&S)end('save',0,S?.by??s.star,atk===1);
  else if(s.lost>s.T.play.lost||(h&&h.team!==atk&&!h.slot))end(s.lostKind||(S?.blocked?'block':S?.save?'save':'lost'),0,S?.by??s.star,atk===1);
  else if(s.phase==='over'||(s.clock<=0&&b.kind!=='shot'))end('clock',0,S?.by??s.star,atk===1&&h?.team===0);
  return s;
}
export function commit(c, out, side = sideOf(c)) { const { pts, kind, mine, assist, stop, taskSuccess,shotsTaken } = out; return { ...c, log: [...c.log, { side, pts, kind, mine: !!mine, assist: !!assist, stop: !!stop,...(typeof taskSuccess==='boolean'?{taskSuccess}:{}),...(Number.isInteger(shotsTaken)?{shotsTaken}:{}), shot: ['goal', 'wide', 'save', 'block'].includes(kind) }] }; }
export function autoPossession(c, squad, data, bot, rng, only = null) { const s = makePlay(c, squad, data), m = newMind(); for (let i = 0; i < 2400 && !s.out; i++) stepPlay(s, botInput(s, bot, rng, m, DT, only??(s.task==='pass'&&s.stat[0].pass===0?'pass':s.task==='shoot'&&s.stat[0].shots===0?'shoot':null))); return s.out ?? { pts: 0, kind: 'clock' }; }
export function autoClutch(c, squad, data, skill = 'normal', rng = makeRng(c.seed ^ 0x51f15e), only = null) { while (!verdict(c, data.tuning.play)) c = commit(c, autoPossession(c, squad, data, BOTS[skill] ?? skill, rng, only)); return c; }
export const KINDS = ['pass','goal','corner','penalty','clear', 'wide', 'save', 'block', 'lost', 'out', 'offside', 'clock'];
export function cleanClutch(v, data) {
  const ids = data.moments.scenes.map((s) => s.id), int = (x, a, b) => Number.isInteger(x) && x >= a && x <= b, need = (ok) => { if (!ok) throw Error('승부처 형식'); }, P = data.tuning.play;
  need(v && int(v.seed, 0, 0xffffffff) && int(v.diff, -5, 5) && typeof v.playoff === 'boolean' && Array.isArray(v.scenes) && v.scenes.length <= 24 && v.scenes.every((s) => ids.includes(s)) && Array.isArray(v.log) && v.log.length <= P.possessions + P.overtime * P.maxOvertimes);
  if(v.sides!=null)need(Array.isArray(v.sides)&&v.sides.length===P.possessions+P.overtime*P.maxOvertimes&&v.sides.every(x=>x==='off'||x==='def')&&v.scenes.length===v.sides.length&&v.scenes.every((id,i)=>data.moments.scenes.find(x=>x.id===id)?.side===v.sides[i])&&v.sides.slice(P.possessions).every((x,i)=>x===(i%2?'def':'off'))&&v.sides.slice(0,P.possessions).includes('off')&&v.sides.slice(0,P.possessions).includes('def'));
  const log = v.log.map((r, i) => { need(r && r.side === sideAt(v,i) && KINDS.includes(r.kind) && ['mine', 'assist', 'stop', 'shot'].every((k) => typeof r[k] === 'boolean') && r.pts === (r.kind === 'goal' ? 1 : 0)); return { side: r.side, pts: r.pts, kind: r.kind, mine: r.mine, assist: r.assist, stop: r.stop,...(typeof r.taskSuccess==='boolean'?{taskSuccess:r.taskSuccess}:{}),...(int(r.shotsTaken,0,20)?{shotsTaken:r.shotsTaken}:{}), shot: ['goal', 'wide', 'save', 'block'].includes(r.kind) }; });
  return { seed: v.seed, diff: v.diff, scenes: [...v.scenes], playoff: v.playoff,...(v.sides?{sides:[...v.sides]}:{}), log };
}
export function boxOf(c) {
  const b = { goal: 0, assist: 0, shots: 0, stops: 0, win: 0 };
  for (const r of c.log) if (r.side === 'off') { b.shots+=r.shotsTaken??Number(r.mine&&r.shot); if (r.mine && r.pts) b.goal++; if (r.assist) b.assist++; } else { if (!r.pts) b.stops++; if (r.stop) b.win++; }
  return b;
}

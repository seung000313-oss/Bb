// 축구 한 장면을 그린다. 위치는 모두 판정 상태(core/eleven/match.mjs)에서 읽는다.
import { passTarget } from '../../core/eleven/match.mjs';
import { far, hyp } from '../../core/eleven/pitch.mjs';
import { drawPerson, movePose, newPose, shadow } from '../court/people.mjs';
import { name } from '../court/scene.mjs';
import { motionDebug } from '../play/locomotion.mjs';
import { actionPose } from '../play/action-pose.mjs';
import { createGpuWorld } from '../play/gpu-world.mjs';
import { drawMark, drawMeter } from '../play/stage.mjs';
import { VIEW } from './camera.mjs';
import { cameraDebug,onScreen } from '../play/camera-motion.mjs';
import { createField, drawBall } from './field.mjs';
const keeper=p=>p?.slot===0||p?.emergencyKeeper===true;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const TAU = Math.PI * 2, ACCENT = '#f2641e', LEN = 105;

export function createScene(cam, T, kits) {
  const field = createField(cam, T.pitch, kits.colors),gpu=createGpuWorld('eleven',T.pitch,kits.colors); let poses = new Map(), spin = 0, hype = 0, time = 0, kicks = new Map(), pops = [], bulge = 0, target = null, recoil=0, diveOrigins=new Map();
  const reset = (s) => { poses = new Map(s.p.map((p) => [p, newPose(p,'eleven')])); kicks = new Map(); pops = []; bulge = 0; diveOrigins.clear(); recoil=0; spin=0; const f=focus(s,false);cam.follow(f.x,f.y,0,{...f,instant:true}); for(const p of s.p)if(!p.dismissed)movePose(poses.get(p),p,pose(s,p),.2); };
  /** 카메라가 볼 곳: 공보다 조금 앞 */
  function focus(s,calm=false) {
    const b=s.ball,C=cam.c,holder=b.owner>=0?s.p[b.owner]:null,mine=s.p[s.me],team=holder?holder.team:s.p[b.last]?.team||0;
    const tall=C.tall,base=tall?16.6:Math.min(33,Math.max(27,C.w/C.h*13.8));
    if(s.mode==='pen')return{x:0,y:s.p[s.pen.by].team?97:8,view:tall?16:29,angle:tall?23:17,calm};
    const v=holder??b,sp=Math.hypot(v.vx||0,v.vy||0),flight=!holder&&['shot','pass','clear','cross','loose'].includes(b.kind),high=clamp((b.z||0)/4,0,1);
    let lead=holder?.28:.22;if(calm)lead*=.7;
    const dx=clamp((v.vx||0)*lead,-4.4,4.4),dy=clamp((v.vy||0)*lead,-6.0,6.0);
    const toward=team?1:-1,danger=Math.min(b.y,LEN-b.y)<20,closeGoal=danger&&(b.kind==='shot'||holder&&Math.abs(b.x)<20);
    const close=mine&&!mine.dismissed?Math.hypot(mine.x-b.x,mine.y-b.y):999,assist=close<14&&holder!==mine&&!flight?.16:0;
    const speedWiden=clamp(sp/(holder?9:24),0,1)*(tall?2.3:4.2),airWiden=flight?(tall?1.8:3.8)*(.5+high*.5):0;
    const view=base+speedWiden+airWiden+(calm?(tall?2.0:4):0)-(closeGoal&&!flight?(tall?1.1:2):0);
    const x=b.x+dx+(mine?.x-b.x||0)*assist-(flight?Math.min(3.1,(b.z||0)*.65):0),y=b.y+dy+toward*(flight?1.3:2.3)+(mine?.y-b.y||0)*assist;
    return {x,y,view,angle:tall?(calm?23:closeGoal?21:23+high*2):(calm?17:closeGoal?14:15+high*2),calm};
  }
  function pose(s, p) {
    const b = s.ball, v = hyp(p.vx, p.vy), w = { ang: v > 0.9 ? Math.atan2(p.vy, p.vx) : b.owner === p.id ? Math.atan2(p.dir.y, p.dir.x) : Math.atan2(b.y - p.y, b.x - p.x), low: 0.12, fast:b.owner===p.id,phase:s.phase};
    const k = kicks.get(p.id); if (k != null) { w.kick=Math.max(0,1-k/.32);w.followThrough=Math.max(0,1-k/.32); w.fast = true; w.ang = Math.atan2(p.dir.y, p.dir.x); } if (s.charge?.by === p.id) { w.kick=-.75;w.anticipation=1;w.plantSide=-1;w.kickSide=1;w.weightShift=-.6;w.low=.4; w.ang = Math.atan2(p.dir.y, p.dir.x); }
    if (p.action?.slide) { w.fast=true; } else if (p.stun > 0.25) w.low = 1.4; else if (p.burst > 0) w.low = 0.8;
    if(keeper(p)&&!p.dive){const close=far(p,b)<23;w.low=close?.82:.24;w.spread=close?.76:.25;w.lean=close?.54:.1;if(p.keeperPrepared>0){const ready=clamp(p.keeperPrepared,0,1);w.low+=.35*ready;w.spread=Math.min(1.05,w.spread+.20*ready);w.lean+=.12*ready;}if(b.owner===p.id&&b.handHeld){w.up=.23;w.low=.22;w.spread=.1;w.lean=0;}}
    if(!p.dive)diveOrigins.delete(p.id);else if(!diveOrigins.has(p.id))diveOrigins.set(p.id,p.x);
    if(p.dive){
      // UEFA Raya/Safonov observed phases: low wide set, push with one foot, reach,
      // lateral landing, then stand. Core timing/target remains unchanged.
      const d=p.dive,o=diveOrigins.get(p.id),delta=d.x-o,side=Math.sign(delta||1),z=clamp(d.z||0,0,2.2);
      w.ang=p.team?Math.PI/2:-Math.PI/2;const R=-Math.sin(w.ang);
      if(d.t<=d.wait){const k=clamp(d.t/Math.max(.01,d.wait),0,1);w.low=.88+.2*k;w.spread=.92;w.lean=.62;w.kickSide=-side;w.kick=-.35*k;w.fast=true;}
      else{const flight=clamp((d.t-d.wait)/Math.max(.05,d.end-d.wait),0,1),land=clamp((d.t-d.end)/.55,0,1),reach=1-land,spread=clamp(Math.abs(delta)/1.4,.25,1),tilt=Math.sin(TAU*flight*.25);
        w.roll=side*Math.sign(R||1)*(z<.7?1.4:1.15)*spread*tilt*reach;w.lift=(z<.7?.12:.30+z*.12)*Math.sin(Math.PI*flight)*reach;
        w.up=reach;w.armSide=Math.abs(delta)>1.25?1:0;w.low=.25+.5*land;w.spread=.7*reach;w.kickSide=-side;w.kick=-.42*Math.sin(Math.PI*flight);w.fast=true;
      }
    }
    const g = s.phase === 'dead' && s.log.length && s.next?.kind === 'kickoff' ? s.log.at(-1) : s.out?.goal ? { team: s.shot?.team ?? 0, by: s.pen?.by } : null; if (g && p.team === g.team && (p.id === g.by || p.id % 3 === 0)) w.joy = 1; return actionPose(p,'eleven',w);
  }
  function on(e, s, calm) {
    if (['pass', 'shot', 'clear'].includes(e.type)) kicks.set(e.by, 0); if (e.type === 'goal') { bulge = 1; hype = 1; pops.push({ x: s.ball.x, y: s.ball.y, z: 1.2, t: 0, life: 0.8 }); if (!calm) recoil = 7; }
    if (e.type === 'save' || e.type === 'block') { if (!calm) recoil = 5; pops.push({ x: s.ball.x, y: s.ball.y, z: 1, t: 0, life: 0.4 }); } if (e.type === 'shot' && e.grade === 'perfect') pops.push({ x: s.p[e.by].x, y: s.p[e.by].y, z: 0.4, t: 0, life: 0.5, ok: true });
  }
  function update(s, dt, calm) {
    time += dt; const b = s.ball, sp = b.owner >= 0 ? hyp(s.p[b.owner].vx, s.p[b.owner].vy) : hyp(b.vx, b.vy); spin += dt*(Number.isFinite(b.spin)?b.spin:sp*2.4); for(const p of s.p)if(!p.dismissed){if(!poses.has(p))poses.set(p,newPose(p,'eleven'));movePose(poses.get(p),p,pose(s,p),dt);}
    for (const [k, v] of kicks) v + dt > 0.32 ? kicks.delete(k) : kicks.set(k, v + dt); pops = pops.filter((p) => (p.t += dt) < p.life); bulge *= Math.exp(-dt * 2); const near = s.ball.kind === 'shot' ? 0.4 : 0; hype += ((s.phase === 'dead' && s.next?.kind === 'kickoff' ? 1 : near) - hype) * (1 - Math.exp(-dt * 4));
    const f=focus(s,calm);cam.follow(f.x,f.y,dt,f); recoil*=Math.exp(-dt*10);cam.c.shake=calm?0:Math.sin(time*40)*recoil;
  }
  const targets = (s) => { const me = s.p[s.me]; return s.ball.owner !== me.id ? [] : s.p.filter((q) => q.team === 0 && q !== me && q.slot && !q.dismissed).map((q) => { const f = cam.at(q.x, q.y, 0.9); return {i:q.id,x:f[0],y:f[1],u:f[2]};}).filter(q=>q.u>0&&q.x>=0&&q.x<=cam.c.w&&q.y>=75&&q.y<cam.c.h-40);};
  /** o: { calm, aim:[mx,my], tag 이름 표시, map 전체 지도 자리 } */
  function draw(g, s, dt, o) {
    const pen = s.mode === 'pen', C = cam.c; update(s,dt,o.calm); const raw=s.ball,b=raw.handHeld?{...raw,z:raw.z*cam.c.size}:raw, me=s.p[s.me]?.dismissed?s.p.find(p=>p.team===0&&!p.dismissed):s.p[s.me],size=C.size;

    target=!pen&&b.owner===me.id&&s.phase==='live'&&!s.charge?passTarget(s,me,o.aim[0],o.aim[1]):null;if(target?.q?.dismissed)target=null;
    const [t, bot] = cam.span(), show = s.p.filter((p) => !p.dismissed && p.y > t - 3 && p.y < bot + 3 && (() => { const q = cam.at(p.x, p.y); return q[0] > -60 && q[0] < C.w + 60; })());
    cameraDebug(g,C,cam.at(raw.x,raw.y,raw.z||0),show.filter(p=>onScreen(C,cam.at(p.x,p.y,p.h/100*C.size*.5),0)).length);
    const players=show.map(p=>{
      const K=keeper(p),d=Math.hypot(p.x-b.x,p.y-b.y),hold=K&&b.owner===p.id&&raw.handHeld,nearDive=K&&d<1.25*size&&b.z<2.6&&(p.dive||['gkCatch','gkPunch'].includes(p.action?.kind)),foot=!hold&&(b.owner===p.id||b.last===p.id&&b.t<.09&&d<1.1)&&b.z<.45;
      let kit=kits(p);if(p.emergencyKeeper)kit={...kit,main:p.team?'#ead040':'#394e88',short:p.team?'#b09b22':'#24345c',sock:p.team?'#ead040':'#394e88',ink:p.team?'#24231e':'#f2f2e4',glove:'#f6f3df'};
      return {a:p,o:poses.get(p),kit,opts:{hold:(hold||nearDive)?[b.x,b.y,b.z+.11]:null,both:hold||p.action?.kind==='gkCatch',keeper:K,contactFoot:foot?[b.x,b.y,b.z+.11,b.owner===p.id?.80:1]:null,sport:'eleven'}};
    });
    const gpuOn=gpu.render(g,cam,players,b,spin);
    if(!gpuOn){field.ground(g);field.stands(g,o.calm?0:hype,time);for(const {a:p,o} of players)shadow(g,cam,p.x,p.y,.34*size,o.lift);}
    if(onScreen(C,cam.at(me.x,me.y),45))ring(g, me, ACCENT, 0.12); if (target) { const q = target.q, a = cam.at(me.x, me.y), z = cam.at(target.o.to.x, target.o.to.y); ring(g, q, '#ffffff', 0.1); g.setLineDash([7, 7]); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(a[0], a[1]); if(z[2]>0){g.lineTo(z[0],z[1]);g.stroke();} g.setLineDash([]); }
    if(!gpuOn){
      shadow(g,cam,b.x,b.y,.13*size,b.z);const list=players.map(({a,o,kit,opts})=>({y:a.x,f:()=>drawPerson(g,cam,a,o,kit,opts)}));
      list.push({y:-.2,f:()=>field.goal(g,true,s.p[b.last].team===0?bulge:0)},{y:-.2,f:()=>field.goal(g,false,s.p[b.last].team?bulge:0)},{y:b.x+(b.owner>=0?(s.p[b.owner].dir.x>0?.25:-.25):0),f:()=>drawBall(g,cam,b,spin)});
      if(field.seen(0,1)||field.seen(LEN,1))list.push({y:-.1,f:()=>field.flags(g)});list.sort((p,q)=>p.y-q.y).forEach(p=>p.f());
    }
    for (const p of pops) { const q = cam.at(p.x, p.y, p.z), k = p.t / p.life; g.strokeStyle = p.ok ? '#8ff0b4' : '#fff'; g.globalAlpha = 1 - k; g.lineWidth = 3; g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU, r0 = q[2] * (0.5 + k), r1 = r0 + q[2] * 0.5 * (1 - k); g.moveTo(q[0] + Math.cos(a) * r0, q[1] + Math.sin(a) * r0); g.lineTo(q[0] + Math.cos(a) * r1, q[1] + Math.sin(a) * r1); } g.stroke(); g.globalAlpha = 1; }
    const poseMe=poses.get(me),headHeight=(me.h/100)*size*((1-(poseMe?.slideBlend||0))+(poseMe?.slideBlend||0)*.49);
    const top = cam.at(me.x, me.y,headHeight+0.35), marked = s.phase === 'live' && !s.out && !(pen && b.kind !== 'spot') && !outside(top); if (marked) { drawMark(g, top[0], top[1]); if (o.tag) name(g, me.name, top[0], top[1] - 14); }
    const c = s.charge; if (c?.by === me.id) { drawMeter(g, cam, cam.at(me.x, me.y, 1.1), c, T.shot.good); if (Math.abs(o.aim[0]) > 0.3) aim(g, Math.sign(o.aim[0]) * T.pitch.goalHalf * T.shot.corner); }
    if (pen && s.p[s.pen.by].team && b.kind === 'spot' && Math.abs(o.aim[0]) > 0.3) { const q = cam.at(me.x + Math.sign(o.aim[0]) * 2.4, me.y, 1); arrow(g, q[0], q[1], Math.sign(o.aim[0])); }
    motionDebug(g,poses.get(me));if(o.map)map(g,s,o.map);
    // Rare restart/long-clear transition can move the core ball instantly; camera still pans.
    // Keep an unmistakable ball edge cue rather than snapping world or camera state.
    const B=cam.at(b.x,b.y,b.z+.11);if(!onScreen(C,B,0)){let x=B[0],y=B[1];if(B[2]<=0){x=C.w*.5+(b.y-C.ty)*10;y=C.h*.5+(b.x-C.tx)*10;}const X=clamp(x,75,C.w-75),Y=clamp(y,C.tall?135:90,C.h-(C.tall?170:107));g.save();g.translate(X,Y);g.rotate(Math.atan2(y-Y,x-X));arrow(g,0,0,1,'#ffdc65');g.restore();}
    if(!pen&&!marked)edge(g,me); if (target) edge(g, target.q, '#ffffff');
  }
  const arrow = (g, x, y, d, c = ACCENT) => { g.fillStyle = c; g.strokeStyle = c === ACCENT ? '#fff' : '#12161b'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - d * 9, y - 11); g.lineTo(x + d * 10, y); g.lineTo(x - d * 9, y + 11); g.closePath(); g.fill(); g.stroke(); };
  const ring = (g, p, c, w) => { const q=cam.at(p.x,p.y);if(!onScreen(cam.c,q,40))return;const r=.55*cam.c.size*q[2]; g.strokeStyle = c; g.lineWidth = Math.max(2, w * q[2]); g.beginPath(); g.ellipse(q[0], q[1], r, r * cam.c.sin * 0.8, 0, 0, TAU); g.stroke(); };
  const aim = (g, x) => { const q=cam.at(x,0,1);if(q[2]<=0||q[1]<60) return; g.strokeStyle = ACCENT; g.lineWidth = 3; g.beginPath(); g.arc(q[0], q[1], Math.max(8, q[2] * 0.5), 0, TAU); g.moveTo(q[0] - 4, q[1]); g.lineTo(q[0] + 4, q[1]); g.moveTo(q[0], q[1] - 4); g.lineTo(q[0], q[1] + 4); g.stroke(); };
  const outside=q=>q[2]<=0||q[0]<=18||q[0]>=cam.c.w-18||q[1]<=78||q[1]>=cam.c.h-38;
  function edge(g, p, c) { let q=cam.at(p.x,p.y,1);const C=cam.c;if(!outside(q))return;if(q[2]<=0)q=[C.w*.5+(p.y-C.ty)*10,C.h*.5+(p.x-C.tx)*10,1]; const x = Math.min(C.w-54,Math.max(54,q[0])),y=Math.min(C.h-(C.tall?155:98),Math.max(96,q[1])), a = Math.atan2(q[1] - y, q[0] - x); g.save(); g.translate(x, y); g.rotate(a); arrow(g, 0, 0, 1, c); g.restore(); name(g, p.name, x + (x < C.w / 2 ? 12 : -12), y < 110 ? y + 30 : y - 18); } // 내 선수나 패스 받을 동료가 화면 밖이면 가장자리에 방향을 그린다
  function map(g,s,[x,y,short]){
    const k=short/68,w=LEN*k,h=short;g.fillStyle='rgba(18,22,27,.72)';g.fillRect(x-3,y-3,w+6,h+6);g.strokeStyle='rgba(255,255,255,.5)';g.lineWidth=1;g.strokeRect(x,y,w,h);
    g.beginPath();g.moveTo(x+w/2,y);g.lineTo(x+w/2,y+h);g.stroke();
    for(const side of [0,1])g.strokeRect(side?x+w-16.5*k:x,y+h/2-20*k,16.5*k,40*k);
    for(const p of s.p){if(p.dismissed)continue;g.fillStyle=p.id===s.me?ACCENT:p.team?'#fff':kits.colors[0];g.strokeStyle=p.id===s.me||!p.team?'#fff':'#14181d';g.beginPath();g.arc(x+p.y*k,y+(p.x+34)*k,p.id===s.me?3.4:2.4,0,TAU);g.fill();g.stroke();}
    g.fillStyle='#ffe14a';g.beginPath();g.arc(x+s.ball.y*k,y+(s.ball.x+34)*k,2.2,0,TAU);g.fill();
  }
  return { reset, draw, on, targets };
}

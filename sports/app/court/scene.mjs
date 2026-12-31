// 한 장면을 그린다. 위치는 모두 판정 상태(core/five/play.mjs)에서 읽는다.
import { ballPos, jumpHeight, me, passOutlook } from '../../core/five/play.mjs';
import { specialtyShotPose, specialtyShotProfile,dribbleFacing } from '../../core/five/shot.mjs';
import { drawBall, createArena } from './arena.mjs';
import { motionDebug } from '../play/locomotion.mjs';
import { actionPose,fiveScreenPose } from '../play/action-pose.mjs';
import { peekTacticalState } from '../../core/five/tactics.mjs';
import { createGpuWorld } from '../play/gpu-world.mjs';
import { approach,cameraDebug,onScreen } from '../play/camera-motion.mjs';
import { drawMark, drawMeter } from '../play/stage.mjs';
import { drawPerson, movePose, newPose, shadow } from './people.mjs';
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ACCENT = '#f2641e';

/** 인물을 키워 그린 만큼 손에 든 공도 들어 올린다. 림에 닿는 순간에는 판정 위치와 같다. */
function handBall(s,size){
 const b=ballPos(s),S=s.shot;
 if(s.phase==='live'||s.phase==='caught'||s.phase==='inbound'||s.phase==='ftAim'){
   // Keep the dribble at floor radius and scale its upper reach with the screen-sized skeleton.
   if(s.holder>=0 || ['inbound','ftAim'].includes(s.phase))return {...b,z:.13+(Math.max(.13,b.z)-.13)*size};
 }
 if(!S||!['gather','flight'].includes(s.phase)||S.blocked)return b;
 const k=s.phase==='gather'?1:1-clamp(S.t/S.flight.T,0,1);
 return {...b,z:b.z+(size-1)*Math.max(0,b.z-.13)*k};
}
export function fiveWorld(s,p){const flip=!!s.fullCourt&&s.attackTeam===1;return flip?{...p,y:(s.T.court.length||28)-p.y,vy:Number.isFinite(p.vy)?-p.vy:p.vy,dir:p.dir?{x:p.dir.x,y:-p.dir.y}:undefined}:p;}
function poseKey(s,a){return s.fullCourt?`${a.team?1-s.attackTeam:s.attackTeam}:${a.key??a.id}`:a;}
function worldWant(s,w){if(!s.fullCourt||s.attackTeam!==1)return w;return {...w,ang:-w.ang,twist:-(w.twist||0),roll:-(w.roll||0),cross:-(w.cross||0),kickSide:-(w.kickSide||0),plantSide:-(w.plantSide||0),weightShift:-(w.weightShift||0)};}
// Ground-level tracking is authoritative for a held/dribbled ball; the
// hand-to-hand oscillation belongs to rendering alone. In flight the real ball
// trajectory remains the camera target, including the basket and rebound.
export function fiveTrackingPoint(s,b){
  const live=['live','caught','gather','ftAim','inbound'].includes(s.phase),slot=s.phase==='inbound'?s.restart?.by:s.holder;
  const h=live&&slot>=0?s.off[slot]:null;
  return h?fiveWorld(s,{x:h.x,y:h.y,z:0,vx:h.vx||0,vy:h.vy||0}):fiveWorld(s,b);
}
export function createScene(cam, court, ourColor) {
  const arena=createArena(cam,court,ourColor);let gpu=null;
  let poses = new Map(), spin = 0, swish = 0, hype = 0, time = 0, pops = [], ready = null, last = null, recoil=0,wasFull=false,swishEnd=0;
  const reset=(s,kits)=>{
    const keep=wasFull&&!!s.fullCourt,previous=poses,next=new Map();
    if(!keep){swish=0;pops=[];recoil=0;spin=0;cam.c.zoom=1;}
    const b=ballPos(s),world=fiveWorld(s,b);
    if(s.fullCourt){cam.full(true,s.T.court.length);if(!keep){const f=focusCourt(s,world,0,0,false);cam.follow(f.x,f.y,0,{...f,instant:true});}}
    else cam.full(false);
    for(const a of [...s.off,...s.def]){const k=poseKey(s,a),w=fiveWorld(s,a),o=keep&&previous.get(k)||newPose(w,'five');if(!keep||!previous.has(k))movePose(o,w,worldWant(s,pose(s,a,b)),.2);next.set(k,o);}
    poses=next;last=kits;last.ball=world;last.track=fiveTrackingPoint(s,b);wasFull=!!s.fullCourt;if(!gpu)gpu=createGpuWorld('five',court,kits.kits.colors??[ourColor,'#dce4e9']);
  };
  const getPose=(s,a)=>poses.get(poseKey(s,a));
  const holderOf=s=>s.phase==='inbound'&&['ready','walk'].includes(s.restart?.phase)?s.off[s.restart.by]:s.holder>=0?s.off[s.holder]:s.shot&&s.phase!=='live'?s.off[s.shot.by]:null;

  function pose(s, a, ball) { // 지금 해야 할 자세
    const T = s.T, h = holderOf(s), offence = a.team === 0, gather = s.phase === 'gather' && s.shot?.by === a.id && offence, shooter = s.phase === 'flight' && s.shot?.by === a.id && offence;
    const face = (x, y) => Math.atan2(y - a.y, x - a.x), w = { ang: 0, lift: 0, up: 0, low: 0, lean: 0, joy: 0, fast:false,phase:s.phase},v = Math.hypot(a.vx, a.vy), over = s.phase === 'dead' ? s.out : null;
    if (offence) {
      w.ang = a === h && s.phase === 'live' ? dribbleFacing(a,T.court) : a === h || shooter ? face(0, T.court.hoopY) : v > 1 ? Math.atan2(a.vy, a.vx) : face(ball.x, ball.y);
      if (gather) { const k = clamp(s.shot.t / s.shot.ideal, 0, 1.6); w.anticipation=k<.35?1-k/.35:0;w.low=k<.35?.9:0; w.lift = k < 0.35 ? 0 : 0.34 * Math.sin(Math.min(1, (k - 0.35) / 0.65) * Math.PI * 0.5); w.fast = true; }
      if(shooter){w.followThrough=clamp(1-s.shot.t/.48,0,1);w.lift = Math.max(0, 0.34 - s.shot.t * 1.1); w.up = s.shot.t < 0.45 ? 1 : 0; w.fast = true; }
      if (a === h && s.phase === 'live') {w.low=a.burst>0?1:.45;w.lean=Math.min(.85,v*.13);w.armWide=v>3?.17:.07;}
      // The screener's body braces only if the core actually reached its
      // stationary screen phase. No motion-only collision or fake pick.
      const q=peekTacticalState(s);
      if(q?.kind==='pick'&&q.screen===a.key&&q.phase==='set'&&v<1.05&&s.phase==='live'){
        Object.assign(w,fiveScreenPose('set'),{ang:face(s.def[0].x,s.def[0].y)});
      }
    } else {
      const man = a.id === 0 || s.helper === a.id ? s.off[0] : s.off[a.id];
      w.ang = v > 3.2 && s.phase !== 'gather' ? Math.atan2(a.vy, a.vx) : man === h ? face(man.x, man.y) : face((man.x + ball.x) / 2, (man.y + ball.y) / 2);
      w.low = man === h && s.phase !== 'flight' ? 0.9 : 0.35; if (a.stun > 0.15) { w.low = 1.3; }
      if (a.jump >= 0) { w.lift = jumpHeight(a, T); w.up = 1; w.low = 0; w.fast = true; }
    }
    if (over && s.deadT > 0.12) { const won = over.pts > 0 === offence; w.joy = won && (over.by === a.id || a.id % 2 === 0 || !offence) ? 1 : 0; if (!won) w.low = 0.3; }
    if(s.phase==='tip'){const jump=a.action?.kind==='tipJump'||a.action?.kind==='tipTap';w.ang=face(ball.x,ball.y);w.low=jump?.55:.2;if(jump&&a.jump>=0){w.lift=jumpHeight(a,T);w.up=1;w.fast=true;}}
    const visual=actionPose(a,'five',w);
    if((gather||shooter)&&s.shot){const special=specialtyShotPose(s.shot.motion,s.phase,gather?s.shot.t/s.shot.ideal:s.shot.t/.65,s.shot.releaseK??1);if(special)Object.assign(visual,special);}
    return visual;
  }

  function focusCourt(s,b,vx,vy,calm){
    const C=cam.c,tall=C.h/C.w>1.1,toward=s.attackTeam?1:-1,hoop=s.attackTeam?s.T.court.length-s.T.court.hoopY:s.T.court.hoopY;
    const speed=Math.hypot(vx,vy),close=Math.abs(b.y-hoop)<7,flight=['pass','flight','rebound','freeThrow'].includes(s.phase),tip=s.phase==='tip',ft=s.phase==='ftAim'||s.phase==='ftSetup'||s.phase==='freeThrow';
    const base=tall?10.3:17.1,widen=clamp(speed/12,0,1)*(tall?1.35:3.0)+(flight?(tall?1.8:3.4):0)+(calm?(tall?2.0:3.2):0);
    let x=b.x+(calm?.12:.23)*clamp(vx,-10,10),y=b.y+(calm?.12:.23)*clamp(vy,-12,12)+toward*(flight?.85:1.25);
    let view=base+widen+(close&&!flight?-.45:0),angle=tall?25:20;
    if(close&&!flight){angle-=2;}
    if(tip){x=0;y=14;view=tall?10.8:17.0;angle=tall?25:21;}
    if(ft){
      const shooter=fiveWorld(s,s.off[s.shot?.by??0]);x=shooter.x*.45;y=(shooter.y+hoop)*.5;view=tall?12:19.5;angle=tall?25:20;
      if(s.phase==='ftSetup'){x=x*.65+b.x*.35;y=y*.65+b.y*.35;}
    }
    if(s.phase==='flight'&&s.shot&&close){x=b.x*.65-Math.min(1.5,(b.z||0)*.42);y=b.y*.64+hoop*.36;angle=tall?25:20;}
    if(calm){angle=tall?25:22;}
    // Keep the actual controlled athlete and ball in the interactive frame, not all ten players.
    // Defensive gather can occur far from the handler; wider framing is temporary there.
    const active=ft?fiveWorld(s,s.off[s.shot?.by??0]):fiveWorld(s,me(s)),d=Math.hypot(active.x-b.x,active.y-b.y),
      live=['live','inbound','caught'].includes(s.phase),anticipated=live&&s.side==='def'&&close&&d>6,interactive=s.phase==='gather'||s.phase==='ftAim'||anticipated,blend=interactive?(anticipated?.36:.48):live&&d<12?clamp((d-3)/13,.0,.30):0;
    if(blend){
      x=x*(1-blend)+active.x*blend;y=y*(1-blend)+active.y*blend;
      const aspect=C.w/Math.max(100,C.h-C.top-C.bottom),sin=Math.sin(angle*Math.PI/180),
        need=Math.max(Math.abs(active.y-b.y)*1.32+(tall?2.6:3.6),Math.abs(active.x-b.x)*aspect*sin*1.35+(tall?2.8:4.8));
      view=Math.max(view,Math.min(need,interactive?(tall?15.6:30.8):(tall?11.9:23.6)));
    }
    return{x,y,view,angle,calm,interactive};
  }
  function update(s,dt,calm){
    time+=dt;const b=ballPos(s),world=fiveWorld(s,b),prev=last?.ball||world,v=Math.hypot(world.x-prev.x,world.y-prev.y),track=fiveTrackingPoint(s,b),priorTrack=last?.track||track;
    const trackedRoot=track.z===0&&Number.isFinite(track.vx),vx=trackedRoot?track.vx:dt?clamp((track.x-priorTrack.x)/dt,-26,26):0,vy=trackedRoot?track.vy:dt?clamp((track.y-priorTrack.y)/dt,-32,32):0;last={...last,ball:world,track};
    spin+=s.phase==='flight'?dt*-9:v*2.2;
    for(const a of [...s.off,...s.def])movePose(getPose(s,a),fiveWorld(s,a),worldWant(s,pose(s,a,b)),dt);
    swish=Math.max(0,swish-dt*2.6);hype+=((s.phase==='dead'&&s.out.pts>0===(s.side==='off')?1:s.phase==='flight'?.25:0)-hype)*(1-Math.exp(-dt*5));pops=pops.filter(p=>(p.t+=dt)<p.life);
    const C=cam.c,close=['gather','flight','rebound'].includes(s.phase),who=holderOf(s)||me(s);
    if(s.fullCourt){const f=focusCourt(s,track,vx,vy,calm);cam.follow(f.x,f.y,dt,f);}
    else{
      // Cached half-court background is transformed with the same zoom pivot as all players.
      // Do not change its world projection, preserving Canvas and touch hit alignment.
      const q=cam.at(who.x,who.y,1),goal=calm?1.04:close?1.38:1.24;
      C.zx=approach(C.zx||C.w*.5,clamp(q[0],C.w*.28,C.w*.72),dt,3.0,Math.max(100,C.w*.6));
      C.zy=approach(C.zy||C.h*.47,clamp(q[1],C.h*.34,C.h*.64),dt,3.0,Math.max(100,C.h*.55));
      C.zoom=approach(C.zoom,goal,dt,3.2,.85);
    }
    recoil*=Math.exp(-dt*10);C.shake=calm?0:Math.sin(time*40)*Math.min(recoil,2.5);if(recoil<.3)recoil=0;
  }
  const pop = (x, y, z, kind) => pops.push({ x, y, z, kind, t: 0, life: 0.7 });
  function on(type, s, calm) {
    if (type === 'make') { swish = 1;swishEnd=s.fullCourt?s.attackTeam:0;const q=fiveWorld(s,{x:0,y:s.T.court.hoopY,z:2.7});pop(q.x,q.y,q.z,'make'); if (!calm) recoil = 5; }
    if (type === 'block' && !calm) recoil = 9;
    if(type==='release'&&s.shot?.grade==='perfect'){const a=fiveWorld(s,s.off[s.shot.by]);pop(a.x,a.y,2.6,'spark');}
  }

  function targets(s){
    if(s.side!=='off'||!['live','inbound'].includes(s.phase))return[];
    const C=cam.c,tall=C.h>C.w,top=tall?112:83,bot=C.h-(tall?166:103),edgeX=tall?31:64,used=[];
    return [1,2,3,4].map(i=>{
      const a=fiveWorld(s,s.off[i]),q=cam.at(a.x,a.y,(a.h/100)*C.size+.35),f=cam.at(a.x,a.y,1),visible=q[2]>0&&q[0]>edgeX&&q[0]<C.w-edgeX&&q[1]>top&&q[1]<bot;
      if(visible)return{i,x:q[0],y:q[1],bx:f[0],by:f[1],u:q[2],open:s.objective==='pass'?s.goalMate===i&&passOutlook(s,i).open:passOutlook(s,i).open,edge:false};
      // Off-screen teammate marker is also the original pass target hit region.
      let x=clamp(q[0],edgeX,C.w-edgeX),y=clamp(q[1],top,Math.max(top+12,bot)),dir=Math.atan2(q[1]-y,q[0]-x);
      for(let l=0;l<4&&used.some(p=>Math.hypot(p.x-x,p.y-y)<27);l++){if(y+30<bot)y+=30;else if(y-30>top)y-=30;else x=clamp(x+32,edgeX,C.w-edgeX);}
      used.push({x,y});return{i,x,y,bx:x,by:y,u:24,open:s.objective==='pass'?s.goalMate===i&&passOutlook(s,i).open:passOutlook(s,i).open,edge:true,dir,no:s.off[i].no};
    });
  }
  function minimap(g,s,mine,b){
    const C=cam.c;if(!s.fullCourt)return;const h=C.h>C.w?37:34,w=h*28/15,x=13,y=C.h>C.w?111:69,scale=h/15;
    g.fillStyle='rgba(16,24,31,.70)';g.fillRect(x-3,y-3,w+6,h+6);g.strokeStyle='rgba(245,245,245,.6)';g.lineWidth=1;g.strokeRect(x,y,w,h);
    g.beginPath();g.moveTo(x+w/2,y);g.lineTo(x+w/2,y+h);g.stroke();
    for(const a of [...s.off,...s.def]){const p=fiveWorld(s,a),mineKey=mine.key===p.key&&mine.team===p.team;g.fillStyle=mineKey?ACCENT:a.team?'#e5ecef':last.kits(a).main;g.beginPath();g.arc(x+p.y*scale,y+(p.x+7.5)*scale,mineKey?2.8:2,0,TAU);g.fill();}
    g.fillStyle='#ffdc65';g.beginPath();g.arc(x+b.y*scale,y+(b.x+7.5)*scale,2,0,TAU);g.fill();
  }

  function draw(g,s,dt,{calm,showMeter,tag,map=true}) {
    update(s, dt, calm);
    const b=fiveWorld(s,handBall(s,cam.c.size)),mineA=s.phase==='tip'&&s.tip?(s.tip.userSide?s.def:s.off)[s.tip.jumpers[s.tip.userSide]]:s.phase==='ftAim'?s.off[s.shot.by]:me(s),mine=fiveWorld(s,mineA),h=holderOf(s),T=s.T,clock=s.clock,end=s.fullCourt?s.attackTeam:0;
    const allPlayers=[...s.off,...s.def].map(a=>{const has=a===h&&['live','gather','caught','inbound','ftAim'].includes(s.phase),fake=has&&s.ai?.fakeT>0,w=fiveWorld(s,a),catching=s.phase==='pass'&&a.team===0&&s.pass?.to===a.id&&Math.hypot(w.x-b.x,w.y-b.y)<.5&&b.z>.65*cam.c.size;
      const tapping=s.phase==='tip'&&a.action?.kind==='tipTap'&&Math.hypot(w.x-b.x,w.y-b.y)<.85&&b.z>2.0;
      const releasing=s.phase==='flight'&&!s.shot?.blocked&&a.team===0&&s.shot?.by===a.id&&specialtyShotProfile(s.shot.motion)&&s.shot.t<.08?Math.max(0,1-s.shot.t/.08):0;
      let hold=(has||catching||tapping)?[b.x,b.y,b.z]:null;
      if(releasing){const q=fiveWorld(s,s.shot.flight.from);hold=[q.x,q.y,.13+Math.max(0,q.z-.13)*cam.c.size];}
      return{a:w,o:getPose(s,a),kit:last.kits(a),opts:{shotRelease:releasing,hold,both:catching||has&&(s.phase!=='live'||fake),dribble:has&&s.phase==='live'&&!fake,guard:a.team===1,sport:'five'}};});
    const players=s.fullCourt?allPlayers.filter(({a,o})=>onScreen(cam.c,cam.at(a.x,a.y,0),100)||onScreen(cam.c,cam.at(a.x,a.y,a.h/100*cam.c.size+o.lift),100)):allPlayers;
    cameraDebug(g,cam.c,cam.at(b.x,b.y,b.z),allPlayers.filter(({a})=>onScreen(cam.c,cam.at(a.x,a.y,a.h/100*cam.c.size*.5),0)).length);
    const gpuOn=gpu.render(g,cam,players,b,spin,clock,end);
    if(!gpuOn){
      arena.crowd(g,time,calm?0:hype);arena.floor(g);
      for(const {a,o} of players)shadow(g,cam,a.x,a.y,.36*cam.c.size,o.lift);shadow(g,cam,b.x,b.y,.14*cam.c.size,b.z);
    }
    if(onScreen(cam.c,cam.at(mine.x,mine.y),30))arena.path(g,arena.ring(mine.x,mine.y,.52*cam.c.size),.1,ACCENT);
    if(!gpuOn){
      const list=[{y:-.35,f:()=>arena.hoopBack(g,end===0?clock:null,0)},{y:.35,f:()=>arena.hoopFront(g,swishEnd===0?swish:0,0)}];
      if(s.fullCourt)list.push({y:.35,f:()=>arena.hoopFront(g,swishEnd===1?swish:0,1)},{y:-.35,f:()=>arena.hoopBack(g,end===1?clock:null,1)});
      for(const {a,o,kit,opts} of players)list.push({y:a.x,f:()=>drawPerson(g,cam,a,o,kit,opts)});
      const ballY=h&&['live','gather','caught'].includes(s.phase)?fiveWorld(s,h).x+(Math.cos(getPose(s,h).ang)>0?.05:-.02):b.x;
      list.push({y:ballY,f:()=>drawBall(g,cam,b,spin)});list.sort((p,q)=>p.y-q.y).forEach(p=>p.f());
    }
    for (const p of pops) { // 짧은 반응
      const q = cam.at(p.x, p.y, p.z), k = p.t / p.life, n = p.kind === 'make' ? 12 : 8; g.strokeStyle = p.kind === 'make' ? '#fff' : '#58d08a'; g.globalAlpha = 1 - k; g.lineWidth = 3; g.beginPath();
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU, r0 = q[2] * (0.35 + k * 0.7), r1 = r0 + q[2] * 0.3 * (1 - k); g.moveTo(q[0] + Math.cos(a) * r0, q[1] + Math.sin(a) * r0); g.lineTo(q[0] + Math.cos(a) * r1, q[1] + Math.sin(a) * r1); } g.stroke(); g.globalAlpha = 1;
    }
    for (const t of targets(s)) { // 빈 동료는 꽉 찬 화살표, 막힌 동료는 빈 고리
      if(t.edge){g.save();g.translate(t.x,t.y);g.rotate(t.dir);g.fillStyle=t.open?'#1e9e5a':'#687782';g.strokeStyle='#fff';g.lineWidth=1.5;g.beginPath();g.moveTo(9,0);g.lineTo(-6,-6);g.lineTo(-6,6);g.closePath();g.fill();g.stroke();g.restore();continue;}
      const r = Math.max(7, t.u * 0.27), y = t.y - r - 2 + (t.open && !calm ? Math.sin(time * 8) * 2 : 0);
      if (t.open) { g.fillStyle = '#1e9e5a'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(t.x - r, y - r * 0.9); g.lineTo(t.x + r, y - r * 0.9); g.lineTo(t.x, y + r * 0.8); g.closePath(); g.fill(); g.stroke(); } else { g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.beginPath(); g.arc(t.x, y - 1, r * 0.42, 0, TAU); g.stroke(); }
    }
    const top = cam.at(mine.x, mine.y, (mine.h / 100) * cam.c.size + 0.3 + getPose(s,mineA).lift);
    if(!['gather','flight','dead'].includes(s.phase)){
      const C=cam.c,tall=C.h>C.w,visible=top[2]>0&&top[0]>18&&top[0]<C.w-18&&top[1]>(tall?106:73)&&top[1]<C.h-44;
      if(visible){drawMark(g,top[0],top[1]-3);if(tag)name(g,mine.name,top[0],top[1]-18);}
      else{const x=clamp(top[0],76,C.w-76),y=clamp(top[1],tall?126:94,C.h-(tall?170:105));g.save();g.translate(x,y);g.rotate(Math.atan2(top[1]-y,top[0]-x));g.fillStyle=ACCENT;g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.moveTo(10,0);g.lineTo(-7,-8);g.lineTo(-7,8);g.closePath();g.fill();g.stroke();g.restore();}
    }
    motionDebug(g,getPose(s,mineA));if(map)minimap(g,s,mine,b);
    const B=cam.at(b.x,b.y,b.z);if(!onScreen(cam.c,B,0)){
      const C=cam.c,tall=C.h>C.w,x=clamp(B[0],76,C.w-76),y=clamp(B[1],tall?126:94,C.h-(tall?170:105));
      g.save();g.translate(x,y);g.rotate(Math.atan2(B[1]-y,B[0]-x));g.fillStyle='#ffdc65';g.strokeStyle='#26333a';g.lineWidth=1.5;g.beginPath();g.moveTo(9,0);g.lineTo(-6,-6);g.lineTo(-6,6);g.closePath();g.fill();g.stroke();g.restore();
    }
    if(s.phase==='ftAim'&&s.ftAim&&showMeter){const a=fiveWorld(s,s.off[s.shot.by]);drawMeter(g,cam,cam.at(a.x,a.y,1.3),{t:s.ftAim.hold,ideal:s.ftAim.ideal,half:s.ftAim.half,end:1.15},T.shot.good);}
    if (showMeter && s.phase === 'gather' && s.shot.by === 0 && s.side === 'off') drawMeter(g, cam, cam.at(mine.x, mine.y, 1.3), s.shot, T.shot.good);
  }
  return { reset, draw, on, targets, arena };
}
/** 지금 움직이는 선수 이름 */
export function name(g, t, x, y) { g.font = '700 14px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; const w = innerWidth, half = g.measureText(t).width / 2 + 4, q = Math.min(w - half, Math.max(half, x)); g.lineWidth = 4; g.strokeStyle = '#12161b'; g.lineJoin = 'round'; g.strokeText(t, q, y); g.fillStyle = '#fff'; g.fillText(t, q, y); }

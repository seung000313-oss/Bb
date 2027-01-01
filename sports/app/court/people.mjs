// 관절이 있는 인물. 관절 위치를 코트 좌표(m)로 구한 뒤 카메라로 옮겨 그린다. 공을 든 손은 판정이 준 공 위치에 닿는다.
import { applySlideRig } from '../play/slide-rig.mjs';
import { newLocomotion,updateLocomotion,gaitFoot } from '../play/locomotion.mjs';
import { armPose } from '../../core/eleven/contact.mjs';
import { inkOn } from '../ui.mjs';
import { ellipse, cylinder, tube, loft, shade } from '../play/mesh.mjs';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k, TAU = Math.PI * 2;
export const newPose=(a,sport=a.slot!=null?'eleven':'five')=>{
 const loc=newLocomotion(a,sport);loc.phase=(a.id||0)*1.7;
 return {ang:Math.atan2(a.dir?.y??0,a.dir?.x??1),step:loc.phase,run:0,lift:0,up:0,low:0,lean:0,joy:0,kick:0,roll:0,slip:0,twist:0,cross:0,armSide:0,spread:0,armSpread:0,armTuck:0,armWide:0,screenBrace:0,weightShift:0,supportSide:0,supportBlend:0,plant:[{},{}],lastX:a.x,lastY:a.y,lastV:0,accel:0,kickSide:1,loc};
};
/** Rendering-only state. Repeated zero-dt draw cannot advance gait or plant anchors. */
export function movePose(o,a,want,dt){
 if(!(dt>0))return;
 const delta=clamp(dt,1/240,.075),v=Math.hypot(a.vx||0,a.vy||0),k=r=>1-Math.exp(-delta*r);
 const d=Math.atan2(Math.sin(want.ang-o.ang),Math.cos(want.ang-o.ang));
 // Shortest angular path, unless the action itself explicitly supplies a spin progression.
 o.ang+=d*k(want.fast?16:9);
 const moved=Math.hypot(a.x-o.lastX,a.y-o.lastY),teleport=moved>2.5;
 if(teleport){for(const p of o.plant){p.on=false;p.epoch=-1;}}
 o.accel+=(clamp((v-o.lastV)/Math.max(.016,delta),-10,10)-o.accel)*k(9);
 o.lastV=v;o.lastX=a.x;o.lastY=a.y;
 updateLocomotion(o.loc,a,want,delta,teleport?0:moved,o.ang);
 o.run+=(clamp(v/5,0,1)-o.run)*k(v>.15?12:22);o.step=o.loc.phase;
 if(want.kickSide)o.kickSide=want.kickSide<0?-1:1;
 if(want.plantSide)o.supportSide=want.plantSide<0?-1:1;
 o.supportBlend+=((want.plantSide?1:0)-o.supportBlend)*k(19);
 // Dedicated ground-level football rig blend; basketball's pose path is unchanged.
 if(want.slideBlend!=null)o.slideLead=want.slideLead<0?-1:1;
 if(want.slideBlend||o.slideBlend)o.slideBlend=(o.slideBlend||0)+((want.slideBlend||0)-(o.slideBlend||0))*k(29);
 if(o.slideBlend>.08)for(const anchor of o.plant)anchor.on=false;
 for(const n of ['lift','up','low','lean','joy','kick','roll','slip','twist','cross','armSide','spread','armSpread','armTuck','armWide','screenBrace','weightShift'])
  o[n]+=((want[n]||0)-o[n])*k(n==='lift'||n==='kick'||n==='twist'||n==='cross'?26:n==='joy'?7:14);
}

export function bend(a, b, len, pole) { // solve equal limb lengths with perpendicular pole
  const v=b.map((n,i)=>n-a[i]), d=Math.hypot(...v)||1e-6, dir=v.map(n=>n/d), along=pole.reduce((sum,n,i)=>sum+n*dir[i],0);
  let perp=pole.map((n,i)=>n-along*dir[i]), pl=Math.hypot(...perp);
  if(pl<1e-4){const fallback=Math.abs(dir[2])>.8?[0,1,0]:[0,0,1], u=fallback.reduce((sum,n,i)=>sum+n*dir[i],0);perp=fallback.map((n,i)=>n-u*dir[i]);pl=Math.hypot(...perp)||1;}
  const q=Math.sqrt(Math.max(0,len*len-d*d/4));
  return a.map((n,i)=>(n+b[i])/2+perp[i]/pl*q);
}
const reach = (a, b, max) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (d <= max) return b; const k = max / d; return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; };

/** hold: 손이 닿을 공 위치 [x,y,z] 또는 null, both: 두 손으로 잡는지 */
export function buildRig(a,o,size,{hold=null,both=false,guard=false,sport='five',dribble=false,contactFoot=null,keeper=false,width=null,shotRelease=0}={}) {
  const H=(a.h/100)*size,L=o.loc||newLocomotion(a,sport),F=[Math.cos(o.ang+o.twist),Math.sin(o.ang+o.twist)],R=[-F[1],F[0]],low=(o.low*.09+L.crouch*.43+L.anticipation*.025)*H,z0=o.lift;
  // roll은 옆으로 쓰러지는 각, slip은 뒤로 누우며 미끄러지는 각
  const cr = Math.cos(o.roll), sr = Math.sin(o.roll), cs = Math.cos(o.slip), ss = Math.sin(o.slip), flat = o.roll || o.slip;
  const at=(r,f,z)=>{r+=(L.shift*.038+o.weightShift*.052)*H*clamp(z/(.6*H),0,1);if(flat) { [r, z] = [r * cr + z * sr, Math.max(0.08, z * cr - r * sr)]; [f, z] = [f * cs - z * ss, Math.max(0.08, z * cs + f * ss)]; } return [a.x + R[0] * r + F[0] * f, a.y + R[1] * r + F[1] * f, z + z0]; };
  const bob=Math.abs(Math.sin(o.step))*L.bob*H*clamp(o.run*1.5,0,1),hipZ=.485*H-low+bob,
   lean=(.025+L.lean+o.low*.065+o.lean*.07+L.load*.032+L.follow*.036)*H,sh=.82*H-low*1.25+bob,W=guard?1.15:1;
  const legs = [-1, 1].map((s,i) => {
    const G=gaitFoot(L,s),hip=at(s*.05*H,0,hipZ),wide=(.06+L.wide*.45+o.low*.05+o.spread*.038)*W;
    const swing=s===(o.kickSide||1)?o.kick:0,gaitAmount=clamp(o.run*1.5,0,1)*(1-Math.abs(swing)),step=G.path*L.stride*.26*H*gaitAmount;
    const f=step*L.forward+swing*.36*H,z=G.lift*H*gaitAmount+Math.max(0,swing)*.18*H+(z0>.08?.025*H:0);
    const target=at(s*wide*H+step*L.lateral,f,.035*H+z),ballSide=contactFoot?Math.sign((contactFoot[0]-a.x)*R[0]+(contactFoot[1]-a.y)*R[1]||o.kickSide||1):0;
    // The foot follows the actual contact point, not a separately drawn ball. Reach is
    // still constrained by both bone lengths; an unreachable ball never stretches a limb.
    const touch=!!contactFoot&&s===ballSide&&Math.hypot(contactFoot[0]-a.x,contactFoot[1]-a.y)<H*.52&&contactFoot[2]<H*.30;
    if(touch){const w=clamp(contactFoot[3]??1,0,1),r=.11*size;target[0]=lerp(target[0],contactFoot[0]-F[0]*(.085*H+r*.66),w);target[1]=lerp(target[1],contactFoot[1]-F[1]*(.085*H+r*.66),w);target[2]=lerp(target[2],Math.max(.026*H,contactFoot[2]-.038*H),w);}

    const anchor=o.plant[i],ground=.035*H,maxR=.485*H,
      support=o.supportBlend>.35&&s===o.supportSide,
      stableIdle=L.speed<.23&&o.run<.20,
      contact=!touch&&z0<.025&&!flat&&!(sport==='eleven'&&o.slideBlend>.08)&&(support||Math.abs(o.kick)<.07&&(G.stance||stableIdle))&&(Math.abs(o.twist)<.55||support);
    // Each visual tick admits/retires a world-space foot anchor once. Drawing the same
    // state with GPU, Canvas fallback, replay, or camera resize never advances anchors.
    const epoch=L.tick,room=Math.sqrt(Math.max(0,maxR*maxR-(hip[2]-ground)**2));
    function reachableGround(p){const d=Math.hypot(p[0]-hip[0],p[1]-hip[1]),k=d>room?room/Math.max(d,1e-6):1;return[hip[0]+(p[0]-hip[0])*k,hip[1]+(p[1]-hip[1])*k,ground];}
    const fresh=anchor.epoch!==epoch,old=anchor.renderFoot,compatible=Math.abs((anchor.size??size)-size)<=.06,drawKey=sport+'|'+(touch?contactFoot.slice(0,4).join(','):'')+'|'+contact;
    const smooth=(p)=>{
      if(!old||!compatible)return p;
      const dx=p[0]-old[0],dy=p[1]-old[1],d=Math.hypot(dx,dy),max=(4.3+Math.min(9,L.speed)*1.25)*(L.dt||1/60)+.026*H,lim=touch?max*1.5:max,k=d>lim?lim/Math.max(d,1e-6):1;
      return[old[0]+dx*k,old[1]+dy*k,old[2]+clamp(p[2]-old[2],-.10*H,.10*H)];
    };
    let foot;
    if(!fresh&&anchor.renderFoot&&compatible&&anchor.drawKey===drawKey)foot=[...anchor.renderFoot];
    else if(!fresh){foot=contact?reachableGround(target):reach(hip,target,maxR);}
    else{
      if(contact){
        const valid=anchor.on&&compatible&&Math.hypot(anchor.x-hip[0],anchor.y-hip[1])<=room+.008*H;
        if(!valid){
          const q=reachableGround(smooth(reachableGround(target)));
          anchor.x=q[0];anchor.y=q[1];anchor.plants=(anchor.plants||0)+1;
        }
        target[0]=anchor.x;target[1]=anchor.y;target[2]=ground;
        foot=reachableGround(target);
      }else foot=reach(hip,smooth(target),maxR);
      if(fresh){anchor.on=contact;anchor.epoch=epoch;anchor.size=size;anchor.drawKey=drawKey;anchor.renderFoot=[...foot];}
    }
    const toe=[foot[0]+F[0]*.085*H,foot[1]+F[1]*.085*H,Math.max(.012*H,foot[2]-.012*H)];
    return {hip,knee:bend(hip,foot,.245*H,[F[0],F[1],.1]),foot,toe,planted:contact&&anchor.on};
  });
  const arms = [-1, 1].map((s) => {
    const S = at(s * 0.105 * H, lean, sh); let t;
    const swing=Math.sin(o.step+(s>0?0:Math.PI))*L.arm*clamp(o.run*1.5,0,1);
    t = at(s * lerp(0.17, guard ? 0.32 : 0.2, o.low) * H, lean + (0.05 + swing + o.low * 0.12) * H, lerp(0.5, 0.6, Math.max(o.run, o.low)) * H - low);
    if (o.up > 0.02) { const unilateral=o.armSide>0.1; const u = at(s * (unilateral&&s<0?.24:.09) * H, lean + 0.1 * H, (unilateral&&s<0?.89:1.14) * H); t = t.map((v, i) => lerp(v, u[i], o.up)); }
    if (o.cross) {t=t.map((v,i)=>lerp(v,at(s*.12*H-o.cross*.17*H,lean+.22*H,.53*H)[i],Math.min(1,Math.abs(o.cross))));}
    if(o.armWide||o.armSpread&&s===Math.sign(o.armSpread)){const u=at(s*.43*H,lean+.015*H,.72*H-low);t=t.map((v,i)=>lerp(v,u[i],Math.max(Math.abs(o.armSpread),o.armWide||0)));}
    if(o.armTuck){const u=at(s*.055*H,lean+.13*H,.49*H-low);t=t.map((v,i)=>lerp(v,u[i],o.armTuck));}
    if(sport==='five'&&o.screenBrace){const u=at(s*.037*H,lean+.045*H,.56*H-low);t=t.map((v,i)=>lerp(v,u[i],o.screenBrace));}
    // Football wall/extension hand target uses the core's actual collision capsule pose.
    // The live drawing is stylized at camera.size, so scale relative points about root;
    // reach remains constrained for the visual two-bone skeleton.
    if(sport==='eleven'&&['armBlock','armSpread','wallGuard','wallJump'].includes(a.action?.kind)){
      const q=armPose(a,s).wrist,k=a.action.kind.startsWith('wall')?1:s===a.action.side||a.action.kind==='armSpread'?1:.15;
      const u=[a.x+(q.x-a.x)*size,a.y+(q.y-a.y)*size,q.z*size];
      t=t.map((v,i)=>lerp(v,u[i],k));
    }
    if (o.joy > 0.02) { const u = at(s * 0.17 * H, 0.02 * H, 1.12 * H); t = t.map((v, i) => lerp(v, u[i], o.joy)); }
    if(hold){
      const radius=(sport==='five'?.13:.11)*size,side=R[0]*(hold[0]-a.x)+R[1]*(hold[1]-a.y)>=0?1:-1;
      if(shotRelease>0){
        const q=[hold[0]+R[0]*.014*H,hold[1]+R[1]*.014*H,hold[2]-radius*.72-.022*H];
        if(s===1)t=t.map((v,i)=>lerp(v,q[i],shotRelease));
      }else if(both){
        const q=[hold[0]+R[0]*s*(radius*.82+.024*H),hold[1]+R[1]*s*(radius*.82+.024*H),hold[2]-.02*H];t=q;
      }else if(s===side||keeper){
        const q=[hold[0],hold[1],hold[2]+radius+.017*H];
        // Dribble hand contacts only near the top of the bounce, follows the release and recovers naturally.
        const w=dribble?clamp((hold[2]/H-.23)*5,0,1):1;
        t=t.map((v,i)=>lerp(v,q[i],w));
      }
    }
    t = reach(S, t, 0.345 * H);
    return { S, elbow: bend(S, t, 0.175 * H, [R[0] * s * 0.7 - F[0] * 0.5, R[1] * s * 0.7 - F[1] * 0.5, -0.5]), t };
  });
  const football=sport==='eleven',build=clamp((a.h-176)/42,0,1),strength=clamp(((football?a.r?.power:a.r?.rebound)??70)/100,.3,1),broad=(football?.88:1.08)*(0.88+build*.09+strength*.14)*(Number.isFinite(width)?width:1);
  const headAt=at(0,lean+.02*H,.945*H-low*1.3+bob);
  const rig={H,F,R,at,legs,arms,hipZ,lean,sh,headAt,football,broad};
  return football&&o.slideBlend>1e-5?applySlideRig(a,o,rig,bend):rig;
}
export function drawPerson(g,cam,a,o,kit,opts={}) {
  const rig=buildRig(a,o,cam.c.size,{...opts,width:kit.width}),{H,F,at,legs,arms,hipZ,lean,sh,headAt,football,broad}=rig,P=p=>cam.at(...p);
  const px = P(at(0, 0, hipZ))[2], detail=H*px>42, high=H*px>(cam.c.quality==='high'?64:105) && cam.c.quality!=='low';
  const cap = (p,rx,ry,c)=>{const q=P(p);ellipse(g,q[0],q[1],rx*q[2],ry*q[2],c);};
  const seg=(a,b,ra,rb,c)=>(high?cylinder:tube)(g,cam,a,b,ra*H,rb*H,c,8);
  const lin=(a,b,k)=>a.map((n,i)=>lerp(n,b[i],k));
  const leg = l => {
    const hem=lin(l.hip,l.knee,football?.54:.68), sock=lin(l.knee,l.foot,football?.045:.68);
    seg(l.hip,hem,(football?.063:.060)*broad,(football?.055:.053)*broad,kit.short);seg(hem,l.knee,football?.048:.043,.036,kit.skin);cap(l.knee,.028*H,.028*H,kit.skin);
    seg(l.knee,sock,.035,.032,kit.skin);
    if(football){
      const calf=lin(l.knee,l.foot,.32),ankle=lin(l.knee,l.foot,.83);
      seg(sock,calf,.035,.042,kit.sock||'#e8eced');seg(calf,ankle,.042,.031,kit.sock||'#e8eced');seg(ankle,l.foot,.031,.025,kit.sock||'#e8eced');
      if(detail){seg(lin(l.knee,l.foot,.06),lin(l.knee,l.foot,.115),.040,.040,kit.trim);seg(lin(l.knee,l.foot,.15),lin(l.knee,l.foot,.175),.039,.040,kit.trim);}
      seg(l.foot,l.toe,.033,.026,kit.shoe);cap(l.toe,.027*H,.016*H,kit.shoe);
      if(detail){const sole=shade(kit.shoe,-.65),bottom=p=>p.map((n,i)=>i===2?n-.014*H:n);seg(bottom(lin(l.foot,l.toe,.10)),bottom(lin(l.foot,l.toe,.94)),.025,.022,sole);for(const k of [.20,.72,.91]){const pt=bottom(lin(l.foot,l.toe,k));cap(pt,.012*H,.012*H,sole);} }
    }else{
      seg(sock,l.foot,.039,.026,kit.sock||'#e8eced');
      seg(l.foot,l.toe,.039,.034,kit.shoe);cap(l.toe,.035*H,.025*H,kit.shoe);
      if(detail){let z=l.toe.map((n,i)=>i===2?n-.013*H:n);seg(lin(l.foot,l.toe,.28),z,.037,.029,shade(kit.shoe,-.65));}
    }
  };
  const arm = m => {
    const sleeve=lin(m.S,m.elbow,football?.51:.05);
    if(football){seg(m.S,sleeve,.045*broad,.04*broad,kit.main);}else{cap(m.S,.035*H*broad,.035*H*broad,kit.skin);}if(football)seg(lin(m.S,m.elbow,.45),sleeve,.044,.04,kit.trim);
    seg(sleeve,m.elbow,.039*broad,.03,kit.skin);cap(m.elbow,.023*H,.023*H,kit.skin);seg(m.elbow,m.t,.03,.024,kit.skin);cap(m.t,(kit.glove?.035:.025)*H,(kit.glove?.037:.030)*H,kit.glove||kit.skin);
  };
  const ax=cam.c.side?0:1,fx=F[ax],screenFace=F[1-ax],mean=m=>(m.S[ax]+m.t[ax])/2-(ax===0?a.x:a.y),back=fx<0;
  const torso = () => {
    const proportions=football?[[.074,.048,0,hipZ],[.084,.053,lean*.48,hipZ+(sh-hipZ)*.30],[.107,.061,lean*.78,hipZ+(sh-hipZ)*.72],[.101,.050,lean,sh]]:[[.078,.047,0,hipZ],[.091,.057,lean*.48,hipZ+(sh-hipZ)*.30],[.115,.066,lean*.78,hipZ+(sh-hipZ)*.72],[.105,.051,lean,sh]];
    const rings=proportions.map(([r,f,c,z])=>Array.from({length:8},(_,i)=>at(Math.cos(i*TAU/8)*r*H*broad,c+Math.sin(i*TAU/8)*f*H,z)));
    // at() reverses x/y orientation, so reverse every ring for outward faces.
    if(high)loft(g,cam,rings.map(row=>row.reverse()),kit.main);else {
      const p0=at(0,0,hipZ),p1=at(0,lean,sh);tube(g,cam,p0,p1,(football?.080:.095)*H*broad,(football?.105:.116)*H*broad,kit.main);
    }
    const waist=at(0,0,hipZ), near=back?-1:1;
    if(detail) {
      for (const ss of [-1,1]){const pts=[at(ss*.082*H*broad,.006*H+near*.027*H,hipZ),at(ss*.104*H*broad,lean*.80+near*.034*H,sh-.055*H)].map(P);g.strokeStyle=kit.trim;g.lineWidth=Math.max(.7,H*px*.016);g.beginPath();g.moveTo(...pts[0].slice(0,2));g.lineTo(...pts[1].slice(0,2));g.stroke();}
      const collar=at(0,lean+near*.036*H,sh+.004*H);cap(collar,.045*H,.019*H,kit.trim);
    }
    const n=at(0,lean*.63+near*.064*H,hipZ+(sh-hipZ)*.54), q=P(n);
    if(football&&fx>.45&&detail){const crest=P(at(-.045*H*broad,lean*.88+.055*H,sh-.07*H));g.fillStyle=kit.trim;g.beginPath();g.moveTo(crest[0]-H*px*.014,crest[1]-H*px*.017);g.lineTo(crest[0]+H*px*.014,crest[1]-H*px*.017);g.lineTo(crest[0]+H*px*.012,crest[1]+H*px*.01);g.lineTo(crest[0],crest[1]+H*px*.021);g.lineTo(crest[0]-H*px*.012,crest[1]+H*px*.01);g.closePath();g.fill();}
    if(Math.abs(fx)>.45 && H*px>26){g.fillStyle=kit.ink;g.font=`700 ${Math.max(7,.13*H*px)}px BHS, sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillText(a.no,q[0],q[1]);}
  };
  const q = P(headAt), r = (football?.063:.069) * H * q[2];
  const head = () => {
    seg(at(0, lean, sh),headAt,.037,.045,kit.skin);
    ellipse(g,q[0],q[1],r*.93,r*1.08,kit.skin,.70);
    if(detail){for(const ss of [-1,1])ellipse(g,q[0]+ss*r*.86,q[1]+r*.07,r*.18,r*.27,shade(kit.skin,-.25));}
    const kind=kit.style||'unknown',hair=kit.hair;
    if(kind!=='shaved'){
      const tall=['afro','curl'].includes(kind)?1.12:['buzz','fade'].includes(kind)?.59:kind==='unknown'?.76:.86;
      g.fillStyle=hair;g.beginPath();g.ellipse(q[0],q[1]-r*.49,r*(kind==='afro'?1.10:.94),r*tall*.56,0,Math.PI,TAU);g.fill();
      if(['curl','afro'].includes(kind))for(let i=0;i<5;i++){g.beginPath();g.arc(q[0]+(i-2)*r*.37,q[1]-r*.68+Math.abs(i-2)*r*.07,r*(kind==='afro'?.36:.27),0,TAU);g.fill();}
      if(['loc','braid','long','tie'].includes(kind)){
        for(const sign of [-1,1]){g.lineWidth=Math.max(1,r*.24);g.strokeStyle=hair;g.lineCap='round';for(let j=0;j<(kind==='braid'?3:2);j++){g.beginPath();g.moveTo(q[0]+sign*r*(.55+j*.10),q[1]-r*.58);g.lineTo(q[0]+sign*r*(.90+j*.08),q[1]+r*(kind==='long'?.75:.33));g.stroke();}}
        if(kind==='tie'){g.beginPath();g.arc(q[0]-screenFace*r*.65,q[1]-r*.83,r*.34,0,TAU);g.fill();}
      }
      if(kind==='sweep'){g.beginPath();g.ellipse(q[0]+r*.19,q[1]-r*.81,r*.73,r*.34,-.26,0,TAU);g.fill();}
    }
    if (kit.band) { g.strokeStyle = kit.band; g.lineWidth = r * 0.34; g.beginPath(); g.moveTo(q[0] - r * 0.92, q[1] - r * 0.22); g.lineTo(q[0] + r * 0.92, q[1] - r * 0.22); g.stroke(); }
    if (fx > .25 && detail && kit.beard&&!['none','unknown'].includes(kit.beard)) {g.fillStyle=kit.beardInk||kit.hair;g.beginPath();g.ellipse(q[0],q[1]+r*.63,r*(kit.beard==='full'?.68:.47),r*(kit.beard==='mustache'?.12:kit.beard==='shadow'?.18:.27),0,0,TAU);g.fill();}
    if (fx > 0.25 && detail) { g.fillStyle = '#1b1410'; for (const s of [-1, 1]) { g.beginPath(); g.arc(q[0] + (s * 0.36 + screenFace * 0.3) * r, q[1] + r * 0.18, Math.max(.55,r*.085),0,TAU);g.fill();}g.strokeStyle=shade(kit.skin,-.45);g.lineWidth=Math.max(.65,r*.07);g.beginPath();g.moveTo(q[0]+screenFace*r*.25,q[1]+r*.23);g.lineTo(q[0]+screenFace*r*.25-r*.08,q[1]+r*.44);g.stroke();}
  };
  const far = arms.filter((m) => mean(m) < 0.02), near = arms.filter((m) => !far.includes(m));
  far.forEach(arm); [...legs].sort((m, n) => m.foot[ax]-n.foot[ax]).forEach(leg); torso();
  if (back) { head(); near.forEach(arm); } else { near.forEach(arm); head(); }
}
export function shadow(g, cam, x, y, r, lift = 0) {
  const q = cam.at(x, y, 0.01), k = 1 / (1 + lift * 0.7);
  const rx=r*q[2]*(1+lift*.14),ry=rx*.44, sx=q[0]+lift*q[2]*.16, sy=q[1]+lift*q[2]*.09;
  if(rx<=0||!Number.isFinite(rx+sx+sy))return;if(rx<9||cam.c.quality==='low'){g.fillStyle=`rgba(16,21,23,${.23*k})`;g.beginPath();g.ellipse(sx,sy,rx,ry,0,0,TAU);g.fill();return;}g.save();g.translate(sx,sy);g.scale(1,ry/Math.max(1,rx));const gr=g.createRadialGradient(0,0,0,0,0,Math.max(1,rx));gr.addColorStop(0,`rgba(16,21,23,${.48*k})`);gr.addColorStop(.6,`rgba(16,21,23,${.23*k})`);gr.addColorStop(1,'rgba(16,21,23,0)');g.fillStyle=gr;g.fillRect(-rx,-rx,rx*2,rx*2);g.restore();
}
/** 두 팀이 입을 색. 색이 비슷하면 상대는 흰색이나 어두운 색을 입는다. */
export function kitOf(main, trim, skin, look, bands, hairs) {
  return { main, short: main, ink: inkOn(main), trim, skin, hair: look ? hairs[look.color] : '#1d1511', shoe: '#f4f6f8', band: look?.band ? bands[look.band] : null };
}

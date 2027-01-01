// 슛 성공 확률과 공의 위치. 화면(app/five/scene.mjs)은 여기서 준 위치를 그대로 그린다.
export const hyp = (x, y) => Math.sqrt(x * x + y * y); // Math.hypot보다 훨씬 빠르다
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const hoopDist = (p, C) => hyp(p.x, p.y - C.hoopY);
export const isThree = (p, C) => (p.y <= C.cornerY ? Math.abs(p.x) >= C.corner : hoopDist(p, C) >= C.arc);
export function zoneOf(p, T) {
  if (isThree(p, T.court)) return 'three';
  return hoopDist(p, T.court) <= T.shot.rimRange ? 'rim' : 'mid';
}
export const SKILL = { three: 'three', mid: 'mid', rim: 'finish' };

// Two-point jump-shot archetypes. Keep open jumpers the higher percentage choice;
// these shots address a moving gather or a closely contested release respectively.
const SPECIALTY=Object.freeze({
  pullup:Object.freeze({drift:.10,driftTime:.28,idealOffset:-.035,window:.92,contestScale:.97,openScale:.97,movingScale:.40,lift:.35}),
  fadeaway:Object.freeze({drift:-.45,driftTime:.40,idealOffset:.08,window:.80,contestScale:.80,openScale:.87,movingScale:.80,lift:.39})
});
export const specialtyShotProfile=motion=>SPECIALTY[motion]??null;
export const selectMidShotMotion=(requested,zone)=>zone==='mid'&&specialtyShotProfile(requested)?requested:'jumper';
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export function specialtyShotRelease(a,motion,C,progress=1){
  const p=specialtyShotProfile(motion);if(!p)return null;
  const H=clamp((a.h||192)/100,1.65,2.30),k=clamp(progress,0,1),dist=Math.max(.05,hoopDist(a,C)),fx=-a.x/dist,fy=(C.hoopY-a.y)/dist;
  const f=lerp(.21,motion==='fadeaway'?.075:.16,smooth(k)),s=lerp(.13,0,smooth(k));
  return {x:a.x+fx*f-fy*s,y:a.y+fy*f+fx*s,z:lerp(H*.56,H*1.10+p.lift,smooth(k))};
}
const lerp=(a,b,k)=>a+(b-a)*k;
// Phase-normalized actual shot state is the authority. Landing eases into grounded rig;
// only the core moves the athlete's root, thus no duplicate visual translation.
export function specialtyShotPose(motion,phase,progress,releaseK=1){
  const p=specialtyShotProfile(motion);if(!p)return null;
  const k=clamp(progress,0,1),fade=motion==='fadeaway';
  const gather=phase==='gather',rise=smooth((k-.28)/.72),wind=Math.sin(Math.PI*clamp(k/.54,0,1));
  if(gather)return {low:(fade?1.05:1.30)*wind,lift:p.lift*rise,lean:(fade?-.95:.42)*rise,
    anticipation:wind,weightShift:(fade?-.30:.48)*wind,spread:(fade?.34:.48)*wind,up:rise,armSide:.65,kick:fade?-.19*rise:0,fast:true};
  const land=smooth(k),high=smooth((releaseK-.28)/.72),lean=fade?-.95:.42;
  return {low:k>.64?.68*Math.sin(Math.PI*clamp((k-.64)/.36,0,1)):0,lift:p.lift*high*(1-land),lean:lean*high*(1-land),
    up:1-smooth((k-.44)/.56),armSide:.65,followThrough:1-land,spread:.30*land*(1-land),kick:fade?-.19*high*(1-land):0,fast:true};
}

/** 손을 떼야 하는 시각과 초록 구간의 절반 폭(초) */
export function meter(zone, skill, contest, eff, T, motion) {
  const S = T.shot,p=zone==='mid'?specialtyShotProfile(motion):null;
  return { ideal: (zone === 'rim' ? S.idealRim : S.ideal)+(p?.idealOffset||0), half: (S.winBase + S.winPer * skill) * (1 - contest * 0.35) * (1 + (eff.green || 0))*(p?.window||1), end: S.end+Math.max(0,p?.idealOffset||0) };
}
export function gradeOf(err, half, T) {
  const e = Math.abs(err);
  return e <= half ? 'perfect' : e <= half * T.shot.good ? 'good' : e <= half * T.shot.ok ? 'ok' : 'bad';
}
/** 수비 방해 0~1. 거리와 점프로 정한다. */
export function contestOf(dist, up, defense, T) {
  const S = T.shot;
  return clamp((S.contestFar - dist) / S.contestSpan, 0, 1) * (up ? 1 : S.stand) * (0.72 + defense * 0.004);
}
export function makeChance({ zone, dist, skill, contest, grade, moving = 0, eff = {}, motion }, T) {
  const S = T.shot, [a, b] = S[zone], spec=zone==='mid'?specialtyShotProfile(motion):null;
  let p = (a + b * skill + (eff[zone] || 0))*(spec?.openScale||1);
  if(spec){contest*=spec.contestScale;moving*=spec.movingScale;}
  if (zone === 'three' && dist > S.deepFrom) p -= (dist - S.deepFrom) * S.deepLoss * (1 - (eff.deep || 0));
  p *= 1 - contest * S.cut[zone] * (1 - (eff.tough || 0));
  p *= S.timing[grade] * (1 - moving * S.moveLoss);
  return clamp(p + (eff.any || 0), S.min, S.max);
}

const G = 9.8;
/** 공 궤적. t는 손을 떠난 뒤의 시간. 들어간 공은 그물 아래로, 빗나간 공은 림에서 튄다. */
export function makeFlight(from, h0, made, rng, C) {
  const d = hoopDist(from, C), T = 0.42 + 0.108 * d, a = rng.range(0, Math.PI * 2);
  const off = made ? 0 : 0.27;
  const to = { x: Math.cos(a) * off, y: C.hoopY + Math.sin(a) * off, z: C.rimH + (made ? 0 : 0.06) };
  const vz = (to.z - h0) / T + (G * T) / 2;
  return { from: { x: from.x, y: from.y, z: h0 }, to, T, vz, made, out: { x: Math.cos(a) * 2.2, y: Math.sin(a) * 1.6 + 1, z: 2.6 } };
}
export function flightAt(f, t) {
  if (t <= f.T) {
    const k = t / f.T;
    return { x: f.from.x + (f.to.x - f.from.x) * k, y: f.from.y + (f.to.y - f.from.y) * k, z: f.from.z + f.vz * t - (G * t * t) / 2 };
  }
  const s = t - f.T;
  if (f.made) return { x: f.to.x, y: f.to.y, z: Math.max(0.12, f.to.z - 1.2 * s - (G * s * s) / 2) };
  return { x: f.to.x + f.out.x * s, y: Math.max(0.2, f.to.y + f.out.y * s), z: Math.max(0.12, f.to.z + f.out.z * s - (G * s * s) / 2) };
}
export const passTime = (p) => hyp(p.to.x - p.from.x, p.to.y - p.from.y) / p.speed;
export function passAt(p, t) {
  const k = clamp(t / passTime(p), 0, 1);
  const z=p.style==='lob'?1.35+Math.sin(k*Math.PI)*1.9:p.style==='bounce'?0.15+1.2*Math.abs(2*k-1):1.35+Math.sin(k*Math.PI)*.35;
  return { x: p.from.x + (p.to.x - p.from.x) * k, y: p.from.y + (p.to.y - p.from.y) * k, z };
}

// Live dribble contact is expressed in the player's local body basis; a spin
// carries the same basis as the rendered athlete. The bounce uses a fixed
// gravity parabola instead of a changing speed-dependent cosine phase.
export function dribbleFacing(a,C){
  const v=hyp(a.vx||0,a.vy||0);
  return v>1.2?Math.atan2(a.vy,a.vx):Math.atan2(C.hoopY-a.y,-a.x);
}
export function dribbleCycle(a){
  const H=clamp((a.h||192)/100,1.65,2.30),floor=.125,handHeight=H*.51;
  const period=Math.sqrt(8*(handHeight-floor)/9.8);
  const bounce=(a.dribbleT||0)/period,cycle=(bounce%1+1)%1;
  return {period,cycle,bounce:Math.floor(bounce),z:floor+4*(handHeight-floor)*cycle*(1-cycle)};
}
export function dribbleBallPosition(a,C){
  const action=a.action, t=clamp((action?.t||0)/Math.max(.001,action?.duration||1),0,1);
  let ang=dribbleFacing(a,C),right=a.dribbleHand??Math.sign(a.bx||1),forward=.24,lateral=.39;
  if(action?.kind==='cross'){
    const to=action.side<0?-1:1,from=action.fromHand??-to;
    right=lerp(from,to,smooth(clamp((t-.10)/.66,0,1)));forward=.24+.12*Math.sin(Math.PI*t);
  } else if(action?.kind==='spin'){
    ang+= (action.side<0?-1:1)*smooth(t)*Math.PI*2;
    // Protect the ball against the hip while turning, returning to the normal
    // carrying radius at the end of the same animation.
    lateral-=.11*Math.sin(Math.PI*t);forward-=.18*Math.sin(Math.PI*t);
  } else if(action?.kind==='stepback'){
    forward+=.10*Math.sin(Math.PI*t);
  }
  const H=clamp((a.h||192)/100,1.65,2.30),{z}=dribbleCycle(a);
  // The apex height gives the cycle period under g=9.8. A bounce at t=0,
  // parabola to the palm and back, then continuous bounce with no floor clip.
  const ux=Math.cos(ang),uy=Math.sin(ang),bias=lateral*H/1.92*right;
  return{x:a.x+ux*forward-uy*bias,y:a.y+uy*forward+ux*bias,z};
}

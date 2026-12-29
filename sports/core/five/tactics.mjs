// Half-court action coordination. Tactical memory is ephemeral, so no save schema changes.
// All movement and shot/pass outcomes still run through play.mjs's same physics.
import { hoopDist, hyp } from './shot.mjs';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a,b) => hyp(a.x-b.x,a.y-b.y);
const norm = (x,y) => { const n=hyp(x,y)||1; return {x:x/n,y:y/n}; };
const mix = (a,b,k) => ({x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k});
const book = new WeakMap();
const slot = (s,key) => s.off.findIndex((p,i)=> i>0 && p.key===key);
const bound = (s,p,v=4.4) => ({x:clamp(p.x,-s.T.court.halfWidth+.65,s.T.court.halfWidth-.65),y:clamp(p.y,.8,s.T.court.length-2.05),v});
const hoop = (s) => ({x:0,y:s.T.court.hoopY});
const spaceSide=(s,h)=> { // nearest defender and the other four players determine the usable side
  const score = (dir) => s.off.slice(1).reduce((v,p)=>v+(Math.sign(p.x-h.x)===dir && Math.abs(p.y-h.y)<4 ? 1:0),0)+s.def.slice(1).reduce((v,p)=>v+(Math.sign(p.x-h.x)===dir && Math.abs(p.y-h.y)<4 ? .5:0),0);
  return score(1)===score(-1) ? (h.x>0?-1:1) : score(1)<score(-1)?1:-1;
};
function pickAction(s) {
  const h=s.off[0], d=s.def[0], rim=hoop(s), best=s.off.slice(1).filter(p=>dist(p,h)>1.3).sort((a,b)=>(b.h*.11+b.r.rebound*.12-dist(b,h)*1.15)-(a.h*.11+a.r.rebound*.12-dist(a,h)*1.15))[0] || s.off[4];
  const isolation=h.r.handle-d.r.defense>=9&&h.r.finish>=82&&hoopDist(h,s.T.court)>3.6;
  const rollFirst=(h.r.handle+h.r.pass)/2 >= 65 && hoopDist(h,s.T.court)>4.4 && dist(h,d)<3.2;
  return {holder:h.key,screen:best.key,side:spaceSide(s,h),kind:s.scene.transition&&s.t<3?'transition':isolation?'isolation':rollFirst?'pick':'cut',phase:'approach',at:s.t,screenSpot:null,stamp:-1,cut:s.off.slice(1).filter(p=>p!==best).sort((a,b)=>b.r.finish+b.r.speed-a.r.finish-a.r.speed)[0]?.key,rotation:-1,tag:-1};
}
export function tacticalState(s) {
  if (!s.team || s.phase==='dead' || s.phase==='flight') return null;
  let q=book.get(s);
  if (!q || q.holder!==s.off[0].key || (q.phase==='space' && s.t-q.at>3.8)) { q=pickAction(s); book.set(s,q); }
  if(q.stamp===s.t) return q;
  q.stamp=s.t;
  const h=s.off[0],d=s.def[0],rim=hoop(s),screen=s.off[slot(s,q.screen)];
  if(q.kind==='transition') { if(s.t-q.at>2.5 || hoopDist(h,s.T.court)<4.7){q.kind='cut';q.at=s.t;} return q; }
  if(q.kind!=='pick'||!screen) return q;
  const f=norm(h.x-rim.x,h.y-rim.y); // set to one side, nearer the basket than the handler, with enough clearance
  if(q.phase==='approach'){
    const target = {x:h.x-f.x*.55+q.side*f.y*1.3,y:h.y-f.y*.55-q.side*f.x*1.3};
    q.screenSpot=bound(s,target,4.9);
    if(dist(screen,q.screenSpot)<.37 && hyp(screen.vx,screen.vy)<1.05){q.phase='set';q.at=s.t;q.screenSpot={x:screen.x,y:screen.y};}
    else if(s.t-q.at>1.85||hoopDist(h,s.T.court)<3.5){q.phase='roll';q.at=s.t;}
  } else if(q.phase==='set' && (dist(h,screen)>2.45 || (hoopDist(h,s.T.court)<hoopDist(screen,s.T.court)-.3) || s.t-q.at>.95)) {q.phase='roll';q.at=s.t;}
  else if(q.phase==='roll'&&(s.t-q.at>1.55||dist(screen,{x:q.side*.7,y:rim.y+1.25})<.65)){q.phase='space';q.at=s.t;}
  // Screen or drive creates a help assignment and a separate low-man rotation target.
  q.rotation=-1;q.tag=-1;
  const i=slot(s,q.screen);
  if (q.phase==='roll' && i>0 && s.helper>0) {
    let cost=Infinity; for(let j=1;j<5;j++){if(j===s.helper||j===i)continue;const z=dist(s.def[j],screen)+(Math.sign(s.def[j].x)===Math.sign(h.x)?2.2:0);if(z<cost){cost=z;q.tag=j;}}
  }
  if (s.helper>0){const uncovered=s.off[s.helper];let v=1e9;for(let j=1;j<5;j++){if(j===s.helper||j===q.tag) continue; const own=s.off[j], def=s.def[j]; const value=dist(def,uncovered)+Math.max(0,7-hoopDist(own,s.T.court))*1.3-(Math.sign(own.x)!==Math.sign(h.x)?1:0);if(value<v){v=value;q.rotation=j;}}}
  return q;
}
export function tacticalOffense(s,i,fallback){
  const q=tacticalState(s),h=s.off[0],a=s.off[i],rim=hoop(s);
  if(!q||!a||s.phase==='pass'||s.phase==='gather')return fallback;
  if(q.kind==='transition'){
    const k=i%2?1:-1, width=i<3?4.8:3.1;
    return bound(s,{x:k*width,y:i<3?rim.y+3.0:Math.min(10,h.y+2.3)},i<3?5.6:5.1);
  }
  if(q.kind==='pick' && a.key===q.screen){
    if(q.phase==='approach')return q.screenSpot;
    if(q.phase==='set')return bound(s,q.screenSpot,0); // a legal stationary screen, not a moving collision boost
    if(q.phase==='roll')return bound(s,{x:-q.side*.9,y:rim.y+1.15},5.35);
  }
  if((q.kind==='cut'||q.phase==='space')&&a.key===q.cut&&s.t-q.at<1.35&&hoopDist(h,s.T.court)>3.4){
    return bound(s,{x:Math.sign(a.x||q.side)*.8,y:rim.y+1.45},5.2);
  }
  // Space away from handler; keep same-side corner as kick-out, don't collapse two players into the lane.
  const f={x:fallback.x,y:fallback.y};
  if(dist(f,h)<2.8){const d=norm(f.x-h.x||((i%2)?1:-1),f.y-h.y);f.x=h.x+d.x*3.4;f.y=h.y+d.y*3.4;}
  if((q.phase==='roll'||q.kind==='isolation')&&Math.abs(f.x)<2.5)f.x=(a.x||((i%2)?1:-1))>0?4.8:-4.8;
  return bound(s,f,4.45);
}
export function tacticalDefense(s,i,fallback){
  const q=tacticalState(s);if(!q||s.helper<1||i===s.helper||s.holder!==0||s.phase==='pass')return fallback;
  if(q.tag===i&&q.phase==='roll'){
    const roller=s.off[slot(s,q.screen)], rim=hoop(s);if(!roller)return fallback;return mix(roller,rim,.3); // protect inside roll first, not ball chase
  }
  if(q.rotation===i){const a=s.off[s.helper],rim=hoop(s);return mix(fallback,mix(a,rim,.17),.78);}
  return fallback;
}
export function tacticalScreen(s,d){
  const q=tacticalState(s);if(!q||q.phase!=='set'||q.kind!=='pick')return 1;
  const a=s.off[slot(s,q.screen)],h=s.off[0];if(!a||hyp(a.vx,a.vy)>.9||dist(a,h)>2.5||dist(a,d)>.94)return 1;
  // Only a physically close, stationary body slows the defender. Existing contact logic still applies.
  return .42;
}
export function tacticalRoute(s){
  const q=tacticalState(s),a=s.off[0];if(!q||s.phase!=='live')return null;
  if(q.kind==='transition'){const n=norm(-a.x,hoop(s).y-a.y);return {mx:n.x,my:n.y};}
  if(q.kind!=='pick'||(q.phase!=='approach'&&q.phase!=='set'))return null;
  const target=q.screenSpot;if(!target)return null;
  const n=norm(target.x+q.side*.65-a.x,target.y-.45-a.y);
  return {mx:n.x*(q.phase==='approach'?.58:1),my:n.y*(q.phase==='approach'?.58:1)};
}

export function tacticalFoeRoute(s) { return !s.ai||s.ai.want==='three'||s.ai.fakeT>0?null:tacticalRoute(s); }

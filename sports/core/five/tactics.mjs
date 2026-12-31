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
  const h=s.off[0], d=s.def[0], rim=hoop(s), best=s.off.slice(1).filter(p=>dist(p,h)>1.3).sort((a,b)=>(b.h*.11+b.r.rebound*.12-dist(b,h)*1.15)-(a.h*.11+a.r.rebound*.12-dist(a,h)*1.15))[0] || s.off.at(-1);
  const isolation=h.r.handle-d.r.defense>=9&&h.r.finish>=82&&hoopDist(h,s.T.court)>3.6;
  const rollFirst=(h.r.handle+h.r.pass)/2 >= 65 && hoopDist(h,s.T.court)>4.4 && dist(h,d)<3.2;
  return {holder:h.key,screen:best.key,side:spaceSide(s,h),kind:s.scene.transition&&s.t<3?'transition':isolation?'isolation':rollFirst?'pick':'cut',phase:'approach',at:s.t,screenSpot:null,stamp:-1,cut:s.off.slice(1).filter(p=>p!==best).sort((a,b)=>b.r.finish+b.r.speed-a.r.finish-a.r.speed)[0]?.key,rotation:-1,tag:-1};
}
export function peekTacticalState(s){
  const q=book.get(s),c=commandBook.get(s);
  if(!s.off?.[0]||q?.holder!==s.off[0].key||s.phase==='dead'||s.phase==='flight'||(!s.team&&!(c?.holder===s.off[0].key&&(s.t<c.screenUntil||s.t<c.driveUntil))))return null;
  return q;
}
export function tacticalState(s) {
  if (s.phase==='dead'||s.phase==='flight')return null;
  const cmd=commandBook.get(s);
  if(!s.team&&!(cmd?.holder===s.off[0].key&&(s.t<cmd.screenUntil||s.t<cmd.driveUntil)))return null;
  let q=book.get(s);
  if (!q || q.holder!==s.off[0].key || (q.phase==='space' && s.t-q.at>3.8)) { q=pickAction(s); book.set(s,q); }
  if(q.stamp===s.t) return q;
  q.stamp=s.t;
  const h=s.off[0],d=s.def[0],rim=hoop(s),screen=s.off[slot(s,q.screen)];
  if(q.kind==='transition') { if(s.t-q.at>2.5 || hoopDist(h,s.T.court)<4.7){q.kind='cut';q.at=s.t;} return q; }
  if(q.kind!=='pick'||!screen) {
    if(q.phase==='approach'&&s.t-q.at>2.25){q.phase='space';q.at=s.t;}
    updateRotation(s,q); return q;
  }
  const f=norm(h.x-rim.x,h.y-rim.y); // set to one side, nearer the basket than the handler, with enough clearance
  if(q.phase==='approach'){
    // A screener travels toward a committed spot, not the handler's changing
    // coordinates. Re-anchor only when the handler abandons that side.
    if(!q.screenSpot||(!q.requested&&dist(h,q.screenSpot)>3.1&&dist(screen,q.screenSpot)>1.15)){
      q.screenSpot=bound(s,{x:h.x-f.x*.50+q.side*f.y*1.15,y:h.y-f.y*.50-q.side*f.x*1.15},4.9);
      q.approachFrom={x:h.x,y:h.y};
    }
    if(dist(screen,q.screenSpot)<.42&&hyp(screen.vx,screen.vy)<1.05){
      q.phase='set';q.at=s.t;q.screenSpot={x:screen.x,y:screen.y};q.setFrom={x:h.x,y:h.y};q.everSet=true;
    } else if(s.t-q.at>(q.requested?3.45:2.8)||hoopDist(h,s.T.court)<2.65){
      // No planted screen, no automatic roll or resistance bonus.
      q.phase='space';q.at=s.t;q.failedScreen=true;
    }
  } else if(q.phase==='set' && ((s.t-q.at>.28&&q.setFrom&&dist(h,q.setFrom)>1.3&&hoopDist(h,s.T.court)<hoopDist(q.setFrom,s.T.court)-.35)||dist(h,screen)>2.8||s.t-q.at>1.05)){
    q.phase='roll';q.at=s.t;
  } else if(q.phase==='roll'&&(s.t-q.at>1.65||dist(screen,{x:-q.side*.9,y:rim.y+1.15})<.55)){q.phase='space';q.at=s.t;}
  updateRotation(s,q);
  return q;
}
function updateRotation(s,q){
  q.rotation=-1;q.tag=-1;
  const i=slot(s,q.screen),h=s.off[0],screen=s.off[i];
  if(q.kind==='pick'&&q.phase==='roll'&&i>0&&s.helper>0&&screen){
    let cost=Infinity;
    for(let j=1;j<s.def.length;j++){if(j===s.helper||j===i)continue;const z=dist(s.def[j],screen)+(Math.sign(s.def[j].x)===Math.sign(h.x)?2.2:0);if(z<cost){cost=z;q.tag=j;}}
  }
  if(s.helper>0&&s.off[s.helper]){
    const uncovered=s.off[s.helper];let v=1e9;
    for(let j=1;j<s.def.length;j++){if(j===s.helper||j===q.tag)continue;const own=s.off[j],def=s.def[j];const value=dist(def,uncovered)+Math.max(0,7-hoopDist(own,s.T.court))*1.3-(Math.sign(own.x)!==Math.sign(h.x)?1:0);if(value<v){v=value;q.rotation=j;}}
  }
}
// Minimum-cost one-to-one assignment: each player gets a distinct slot. A
// small continuity bonus prevents players crossing each other on every tick.
function assign(players,spots,previous){
  let best=Infinity,result=[];
  function visit(i,used,cost,list){
    if(cost>=best)return;
    if(i===players.length){best=cost;result=list.slice();return;}
    for(let j=0;j<spots.length;j++)if(!used.has(j)){
      used.add(j);list.push(j);
      const prev=previous?.[players[i].key];
      visit(i+1,used,cost+dist(players[i],spots[j])+(prev!=null&&prev!==j?1.4:0),list);
      list.pop();used.delete(j);
    }
  }
  visit(0,new Set(),0,[]);
  return result;
}
const formationBook=new WeakMap(), zoneBook=new WeakMap(), commandBook=new WeakMap();
export function defenseScheme(s){return ['zone-23','zone-32'].includes(s.defTactic?.defense)?s.defTactic.defense:'man';}
function formation(s){
  const n=s.off.length, h=s.off[0], r=hoop(s), chosen=s.tactic?.offense;
  if(n<2||(!s.fullCourt&&!chosen))return null;
  const scheme=chosen==='five-out'?'five-out':['four-out','four-out-one-in'].includes(chosen)?'four-out':'four-out';
  let prev=formationBook.get(s);
  if(prev&&prev.holder===h.key&&prev.scheme===scheme)return prev;
  const y=r.y, side=h.x>=0?-1:1;
  let spots=n===3?[{x:-5.35,y:y+3.6},{x:5.35,y:y+3.6}]:
    [{x:-6.15,y:y+1.85},{x:6.15,y:y+1.85},{x:-4.25,y:y+6.15},{x:4.25,y:y+6.15}].slice(0,n-1);
  const players=s.off.slice(1);
  if(scheme==='four-out'&&spots.length>=3) {
    const big=players.reduce((a,b)=>(b.h+b.r.rebound*.32)>(a.h+a.r.rebound*.32)?b:a);
    const i=spots.findIndex(p=>Math.sign(p.x)===side);
    const anchor={x:side*1.55,y:y+1.25};
    spots[i]=anchor;
    const wings=players.filter(p=>p!==big), others=spots.filter((_,j)=>j!==i), slots=assign(wings,others,null);
    const map={[big.key]:anchor};wings.forEach((p,j)=>map[p.key]=others[slots[j]]);
    prev={scheme,holder:h.key,map};formationBook.set(s,prev);return prev;
  }
  const slots=assign(players,spots,null),map={};players.forEach((p,j)=>map[p.key]=spots[slots[j]]);
  prev={scheme,holder:h.key,map};formationBook.set(s,prev);return prev;
}
function zoneTargets(s){
  const scheme=defenseScheme(s),h=s.off[0],n=s.def.length,r=hoop(s);
  if(scheme==='man'||!s.team||n<2||h.y>r.y+12)return null;
  const stamp=Math.floor(s.t*4), old=zoneBook.get(s);
  if(old&&old.stamp===stamp&&old.holder===h.key&&old.scheme===scheme&&old.keys===s.def.map(d=>d.key).join(','))return old.targets;
  let raw=n===3?(scheme==='zone-23'?[[-2.8,4.3],[2.8,4.3],[0,1.7]]:[[0,5.6],[-3.2,2.4],[3.2,2.4]]):
    scheme==='zone-23'?[[-2.7,5.7],[2.7,5.7],[-4.25,2.35],[0,1.6],[4.25,2.35]]:
    [[-4.1,5],[0,6.3],[4.1,5],[-2.35,2.1],[2.35,2.1]];
  raw=raw.slice(0,n);
  const shift=clamp(h.x*.22,-1.4,1.4), dy=clamp((hoopDist(h,s.T.court)-5)*.11,-.55,.55);
  const spots=raw.map(([x,y])=>bound(s,{x:x+shift,y:r.y+y+dy}));
  // The engine keeps its primary matched guard at index zero after a pass.
  // Give that guard the nearest zone (with hysteresis) and leave other zones
  // occupied, rather than moving all five bodies toward the ball.
  let primary=0,cost=Infinity;
  for(let j=0;j<spots.length;j++){const c=dist(h,spots[j])+(old?.primary!=null&&old.primary!==j?.65:0);if(c<cost){cost=c;primary=j;}}
  const z=spots[primary], towards=norm(h.x-r.x,h.y-r.y), close={x:h.x-towards.x*.9,y:h.y-towards.y*.9};
  const f=clamp(1.5/Math.max(1,dist(z,close)),0,1);
  const targets=[bound(s,mix(z,close,f))], rest=spots.filter((_,j)=>j!==primary);
  const ids=assign(s.def.slice(1),rest,old?.assign),m={};
  s.def.slice(1).forEach((d,i)=>{targets.push(rest[ids[i]]);m[d.key]=ids[i];});
  zoneBook.set(s,{stamp,holder:h.key,scheme,keys:s.def.map(d=>d.key).join(','),primary,targets,assign:m});return targets;
}
export function tacticalHelp(s){
  if(defenseScheme(s)!=='man')return -1;
  const h=s.off[0],r=hoop(s);
  let id=-1,cost=Infinity;
  for(let j=1;j<s.def.length;j++){
    const d=s.def[j],a=s.off[j];
    if(s.side==='def'&&s.userDefKey===d.key)continue;
    const v=dist(d,{x:h.x*.45,y:r.y+1.5})+(hoopDist(a,s.T.court)>5.8&&a.r.three>=80?1.5:0);
    if(v<cost){cost=v;id=j;}
  }
  return id;
}
export function tacticalCommand(s,input={}){
  if(s.phase!=='live'||(!s.team&&s.side!=='off'))return;
  let cmd=commandBook.get(s)||{screen:false,drive:false,at:-99,driveUntil:-1};
  if(cmd.holder!==s.off[0].key){cmd={screen:false,drive:false,at:cmd.at,driveUntil:-1,holder:s.off[0].key};}
  if(input.screen&&!cmd.screen&&s.t-cmd.at>=1.35&&hoopDist(s.off[0],s.T.court)>3){
    const q=pickAction(s);q.kind='pick';q.stamp=-1;q.requested=true;book.set(s,q);cmd.at=s.t;cmd.screenUntil=s.t+4.6;
  }
  if(input.drive&&!cmd.drive){cmd.driveUntil=s.t+1.1;cmd.driveSide=spaceSide(s,s.off[0]);if(!s.team&&!(s.t<cmd.screenUntil)){const q=pickAction(s);q.kind='isolation';q.cut=-1;book.set(s,q);}}
  cmd.screen=!!input.screen;cmd.drive=!!input.drive;commandBook.set(s,cmd);
}
export function tacticalDrive(s){
  const c=commandBook.get(s),h=s.off[0],r=hoop(s);
  if(s.phase!=='live'||!c||c.holder!==h.key||s.t>c.driveUntil||hoopDist(h,s.T.court)<1.05)return null;
  const x=hoopDist(h,s.T.court)>3?c.driveSide*1.25:0;
  const n=norm(x-h.x,r.y+.65-h.y);return {mx:n.x,my:n.y};
}
export function tacticalOffense(s,i,fallback){
  const q=tacticalState(s),h=s.off[0],a=s.off[i],rim=hoop(s);
  if(!q||!a)return fallback;
  // Keep shape during passes and gathers; freezing at a stale starting spot
  // caused the other four players to converge while the ball was airborne.
  if((s.phase==='pass'||s.phase==='gather')&&!s.team)return fallback;
  if(s.phase==='pass'||s.phase==='gather'){
    const base=formation(s)?.map[a.key]||fallback;
    return bound(s,base,3.4);
  }
  if(q.kind==='transition'){
    const k=i%2?1:-1, width=i<3?4.8:3.1;
    return bound(s,{x:k*width,y:i<3?rim.y+3.0:Math.min(10,h.y+2.3)},i<3?5.6:5.1);
  }
  if(q.kind==='pick' && a.key===q.screen && (!tacticalDrive(s)||q.requested)){
    if(q.phase==='approach')return q.screenSpot;
    if(q.phase==='set')return bound(s,q.screenSpot,0); // a legal stationary screen, not a moving collision boost
    if(q.phase==='roll')return bound(s,{x:-q.side*.9,y:rim.y+1.15},5.35);
  }
  if(!tacticalDrive(s)&&(q.kind==='cut'||q.phase==='space')&&a.key===q.cut&&s.t-q.at<1.35&&hoopDist(h,s.T.court)>3.4){
    return bound(s,{x:Math.sign(a.x||q.side)*.8,y:rim.y+1.45},5.2);
  }
  // Space away from handler; keep same-side corner as kick-out, don't collapse two players into the lane.
  const base=formation(s)?.map[a.key]||fallback;
  const f={x:base.x,y:base.y};
  // During a drive the corner and opposite wing stay open; do not send
  // another cutter into the driver's lane.
  if(tacticalDrive(s)&&Math.abs(f.x)<2.5){f.x=(f.x||a.x||q.side)>0?4.65:-4.65;f.y=rim.y+3.3;}
  if(dist(f,h)<2.8){const d=norm(f.x-h.x||((i%2)?1:-1),f.y-h.y);f.x=h.x+d.x*3.4;f.y=h.y+d.y*3.4;}
  if((q.phase==='roll'||q.kind==='isolation')&&Math.abs(f.x)<2.5)f.x=(f.x||a.x||((i%2)?1:-1))>0?4.8:-4.8;
  return bound(s,f,4.45);
}
export function tacticalDefense(s,i,fallback){
  const z=zoneTargets(s);if(z&&z[i])return z[i];
  const q=tacticalState(s);if(i===0||!q||s.helper<1||i===s.helper||s.holder!==0||s.phase==='pass')return fallback;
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
  if(q.kind!=='pick'||(q.phase!=='approach'&&q.phase!=='set'&&q.phase!=='roll'))return null;
  const target=q.screenSpot;if(!target)return null;
  const r=hoop(s);
  if(q.phase==='roll'){const n=norm(-a.x*.65,r.y+.8-a.y);return {mx:n.x,my:n.y};}
  const v=norm(target.x-r.x,target.y-r.y), lateral={x:q.side*v.y,y:-q.side*v.x};
  // Before set, hold outside the screener's path; after set, curl around
  // his outside shoulder and take the lane toward the basket.
  const point=q.phase==='approach'?{x:target.x-lateral.x*.6+v.x*.9,y:target.y-lateral.y*.6+v.y*.9}:{x:target.x+lateral.x*.75-v.x*.85,y:target.y+lateral.y*.75-v.y*.85};
  const n=norm(point.x-a.x,point.y-a.y),speed=clamp(dist(a,point)/.8,0,q.phase==='approach'?.53:1);
  return {mx:n.x*speed,my:n.y*speed};
}

export function tacticalFoeRoute(s) { return !s.ai||s.ai.want==='three'||s.ai.fakeT>0?null:tacticalRoute(s); }

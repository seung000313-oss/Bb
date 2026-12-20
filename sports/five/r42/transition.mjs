const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const mix=(a,b,t)=>a+(b-a)*t;
const elapsed=(t,at,ramp)=>clamp((t-at)/ramp,0,1);
export const INBOUND_READY=.28;
const forward=(g,x)=>g.dir(g.t)>0?x:960-x;
const fromBaseline=(g,p)=>forward(g,p.x);
const stable=(a,b)=>a.i-b.i;

/** Dead-ball lineup: one outlet, a wing up the floor, two separated lanes.
 * Ready players keep their existing positions and velocity, as do defenders. */
export function inboundFormation(g){
 const incoming=g.team(g.t),outgoing=g.team(1-g.t),ordered=(ps,cost)=>ps.slice().sort((a,b)=>cost(a)-cost(b)||stable(a,b));
 const passer=ordered(incoming,p=>fromBaseline(g,p)+Math.abs(p.y-270)*.30)[0];
 const courtSide=passer.y>270?1:-1;
 const home=g.project(g.t,38,270+courtSide*43);
 const shortSpot=g.project(g.t,135,270+courtSide*97),longSpot=g.project(g.t,336,270-courtSide*124);
 const rest=incoming.filter(p=>p!==passer);
 const outlet=ordered(rest,p=>distance(p,shortSpot)-(p.rating.handle-70)*.47)[0];
 const wing=ordered(rest.filter(p=>p!==outlet),p=>distance(p,longSpot)-(p.rating.speed-70)*.47)[0];
 const fill=rest.filter(p=>p!==outlet&&p!==wing);
 const targets=new Map([[passer,home],[outlet,shortSpot],[wing,longSpot],
   [fill[0],g.project(g.t,239,270-courtSide*52)],[fill[1],g.project(g.t,398,270+courtSide*141)]]);
 const retreat=ordered(outgoing,p=>fromBaseline(g,p));
 const press=!retreat[0].t&&g.coverage==='press';
 const recover=[[press?180:272,244],[425,420],[401,143],[599,335],[662,212]];
 retreat.forEach((p,i)=>targets.set(p,g.project(g.t,recover[i][0],recover[i][1])));
 return {passer,outlet,wing,targets,time:0,released:null};
}

export function inletChoice(g,{x=0,y=0,manual=false}={}){
 const a=g.inbound;
 const advance=p=>fromBaseline(g,p)-fromBaseline(g,a.passer);
 const guard=p=>Math.min(...g.team(1-g.t).map(d=>distance(d,p)));
 const clearLane=p=>g.team(1-g.t).filter(d=>{const [at,side]=g.lane(a.passer,p,d);return at>.06&&at<.94&&side<33;}).length===0;
 const wantsLong=x*g.dir(g.t)>.48||(Math.abs(y)>.44&&Math.sign(y)===Math.sign(a.targets.get(a.wing).y-a.passer.y));
 const wingOpen=advance(a.wing)>173&&guard(a.wing)>58&&clearLane(a.wing);
 const outletShort=advance(a.outlet)>47&&advance(a.outlet)<174&&guard(a.outlet)>30&&clearLane(a.outlet);
 if(wingOpen&&(manual?wantsLong:!outletShort))return a.wing;
 if(outletShort)return a.outlet;
 if(wingOpen&&a.time>1.14)return a.wing;
 if(a.time<1.52)return null;
 // Late release: still use the best actual passing lane, not a teleport.
 return [...g.team(g.t)].filter(p=>p!==a.passer).sort((p,q)=>
   (Number(clearLane(q))*120+Math.min(92,guard(q))-.26*distance(q,a.passer))
  -(Number(clearLane(p))*120+Math.min(92,guard(p))-.26*distance(p,a.passer))||stable(p,q))[0];
}

export function inboundGoal(g,p){
 const a=g.inbound;
 if(a.released===p)return [g.flight?.b||a.targets.get(p),203];
 const elapsed=a.time, isOff=p.t===g.t;
 if(p===a.passer&&!a.released)return [a.targets.get(p),0];
 if(p===a.passer)return [g.project(g.t,157,270+(p.y<270?-18:18)),129];
 const wait=(p.i%3)*(isOff?.09:.077);
 return [a.targets.get(p),elapsed<wait?38:p===a.outlet?141:p===a.wing?170:131+(p.i%3)*11];
}

/** Ball-side defender, weak-side low helper, then higher nail help.
 * Stable role selection changes on the existing defensive assessment cadence. */
export function pickHelpers(g,h,marks,prev){
 const rim=g.hoop(g.t),ballGap=distance(h,rim);
 const help=new Map();
 if(ballGap>=222)return help;
 const eligible=[...marks].filter(([p,m])=>m!==h&&!p.screened&&!p.whiff);
 const rank=(p,m,spot,bonus)=>distance(p,spot)+distance(m,spot)*.24+Math.max(0,m.rating.three-67)*2.65-bonus;
 const lo=g.project(g.t,812,h.y>270?218:322),hi=g.project(g.t,736,270);
 for(const [role,spot] of [['low',lo],['nail',hi]]){
    const candidates=eligible.filter(([p,m])=>!help.has(p)&&(m.rating.three<85||ballGap<108))
      .map(([p,m])=>[p,rank(p,m,spot,prev?.get(p)?.role===role?27:0)])
      .sort((a,b)=>a[1]-b[1]||stable(a[0],b[0]));
    if(candidates.length)help.set(candidates[0][0],{role,spot,at:prev?.get(candidates[0][0])?.role===role?prev.get(candidates[0][0]).at:g.tx});
 }
 return help;
}

export function defendOffBall(g,p,m,h,aim,speed,coverage,dt){
 const rim=g.hoop(g.t),gap=distance(rim,h),marked=distance(rim,m),tilt=clamp((265-gap)/265,0,1);
 const got=g.helpers?.get(p), strong=Math.sign(m.y-270)===Math.sign(h.y-270);
 // One pass away denies the lane; weak side watches ball and man instead of shadowing.
 const shade=strong?.045:.11;
 aim.x+=clamp((h.x-m.x)*shade,-28,28)*tilt;
 aim.y+=clamp((h.y-m.y)*shade,-30,30)*tilt;
 const role=got?.role||'home';
 const release=got?got.at+(.04+p.i*.031+(role==='nail'?.146:0)):Infinity;
 const threat=role==='low'?clamp((205-gap)/98,0,1):clamp((178-gap)/91,0,1);
 let target=g.tx>=release?threat:0;
 if(m.rating.three>=82)target*=.56;
 if(marked>175&&coverage==='paint')target*=1.12;
 // Different rates cross-fade a real passing window rather than switch on one frame.
 p.helpBlend=mix(p.helpBlend||0,target,-Math.expm1(-dt*(g.tx>=release?5.4:9.5)));
 if(got)p.helpSpot=got.spot;
 if(p.helpSpot&&p.helpBlend>.014){
   const k=Math.min(.64,p.helpBlend*(role==='nail'?.51:.66));
   aim.x=mix(aim.x,p.helpSpot.x,k);aim.y=mix(aim.y,p.helpSpot.y,k);
 }
 p.helpRole=role;
 if(target<.03&&p.helpBlend>.03)speed*=1.10;
 return [aim,speed];
}

// Rebound roles begin at rim/contact, never from the hidden shot result.
// One player each side attacks the ball. The nearest defender takes the inside
// lane against the offensive chaser; others keep outlet or safety spacing.
export function planBoards(g,f){
 const rank=(p,q)=>distance(p,f.b)-distance(q,f.b)-(p.rating.rebound-q.rating.rebound)*.19||stable(p,q);
 const offense=g.team(f.t).slice().sort(rank),defense=g.team(1-f.t).slice().sort(rank);
 const [crash]=offense,[board]=defense;
 const box=defense.find(p=>p!==board&&distance(p,crash)<104&&distance(p,f.b)<145);
 return {crash,board,box};
}
export function boardGoal(g,p,f){
 const {crash,board,box}=f.board;
 const airborne=!f.loose&&f.at<.12;
 if(airborne&&p!==box)return [{x:p.x,y:p.y},0];
 if(f.loose){
   const q=g.nearest(g.players,f.b);
   const own=g.nearest(g.team(p.t),f.b);
   // A human-controlled player must not prevent the AI from pursuing a loose ball.
   const next=!g.autoplay&&q===g.sel()?g.nearest(g.players.filter(v=>v!==q),f.b):q;
   if(p===next||p===own&&p!==q)return [f.b,155];
 }
 if(p===crash||p===board)return [f.b,154+(p.rating.rebound-70)*.31];
 const incoming=1-f.t,s=g.dir(incoming),d=p.y<f.a.y?-1:1;
 if(p===box&&!f.loose&&distance(crash,f.b)>28&&distance(board,f.b)<132){
   const k=29/(distance(crash,f.b)||1);
   return [g.targetInBounds({x:crash.x+(f.b.x-crash.x)*k,y:crash.y+(f.b.y-crash.y)*k}),119];
 }
 const x=f.a.x+s*(p.t===incoming?124+(p.i%3)*31:151+(p.i%3)*38);
 const y=f.a.y+d*(p.t===incoming?106+(p.i%3)*24:76+(p.i%3)*20);
 return [g.targetInBounds({x,y}),p.t===incoming?119:110];
}

export function outletChoice(g,h){
 const defenders=g.team(1-h.t),s=g.dir(h.t);
 let best=null,value=-Infinity;
 for(const q of g.team(h.t)){
   const length=distance(h,q),advance=(q.x-h.x)*s;
   if(q===h||length<48||length>315||advance<32)continue;
   const clear=distance(q,g.nearest(defenders,q));
   if(clear<28||defenders.some(d=>{const [along,gap]=g.lane(h,q,d);return along>.08&&along<.94&&gap<24;}))continue;
   const v=Math.min(150,advance)*.2+Math.min(clear,105)*.35-(length-100)*.1+(q.rating.handle-70)*.3;
   if(v>value){best=q;value=v;}
 }
 return best;
}

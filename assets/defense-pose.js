/* Defensive posing is render-only. No clocks, trajectory, route, result or game state writes. */
(function(root){
'use strict';
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x)), mix=(a,b,t)=>a+(b-a)*t;
const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
const blend=(a,b,t)=>{
 const J={};for(const k of Object.keys(a)){const u=a[k],v=b[k]??u;J[k]=Array.isArray(u)?u.map((p,i)=>mix(p,v[i],t)):mix(u,v,t)}return J;
};
const rise=(t,a,b)=>ease((t-a)/(b-a));
const bump=(t,a,b,c,d)=>rise(t,a,b)*(1-rise(t,c,d));
const arm=(shoulder,target,l1,l2)=>{
 let dx=target[0]-shoulder[0],dy=target[1]-shoulder[1],d=Math.hypot(dx,dy);
 if(d<1e-5){dx=-.72;dy=-.69;d=Math.hypot(dx,dy)}
 const q=clamp(d,.060,l1+l2-.003),ux=dx/d,uy=dy/d;
 const x=(l1*l1-l2*l2+q*q)/(q*2),y=Math.sqrt(Math.max(0,l1*l1-x*x));
 // Fixed signed bend. Switching signs at shoulder height flips the elbow across the arm.
 return{el:[shoulder[0]+ux*x-uy*y,shoulder[1]+uy*x+ux*y],hand:[shoulder[0]+ux*q,shoulder[1]+uy*q]};
};
function catcher(base,target,track,impact){
 const J=blend(base,base,0),H=base.haG;
 const wants=[mix(H[0],target[0],track),mix(H[1],target[1],track)];
 const high=rise(wants[1],.51,.94),low=rise(.41-wants[1],0,.34);
 const wide=rise(Math.abs(wants[0]),.33,.79), side=Math.sign(wants[0]);
 const bodyX=clamp((wants[0]-.045)*.66,-.43,.43);
 const hipRise=high*.165-low*.07, upper=hipRise+high*.075-low*.055;
 const b=base.shG, raw=[b[0]+bodyX,b[1]+upper];
 let dx=wants[0]-raw[0],dy=wants[1]-raw[1],d=Math.hypot(dx,dy);
 // The upper body helps reach before the arm extends; compensate only within
 // body limits. On the outside edge the feet visibly widen rather than teleport.
 let leanX=0,leanY=0;
 if(d>.297){const q=(d-.297)/d;leanX=clamp(dx*q,-.145,.145);leanY=clamp(dy*q,-.125,.13)}
 else if(d<.090){
  // Keep the shoulder slightly out of the wrist target's singularity. Use a
  // fixed outward escape direction so crossing it cannot snap the elbow.
  const x=1-rise(d,.046,.090);
  leanX=.096*x;leanY=.037*x;
 }
 const shiftX=bodyX+leanX,shiftY=upper+leanY;
 J.hip=[bodyX*.69+leanX*.44,base.hip[1]+hipRise+leanY*.55];
 const wideStep=side*wide*.15;
 if(side<0)J.ftT[0]+=wideStep;else J.ftG[0]+=wideStep;
 J.knT=[base.knT[0]+bodyX*.36+high*.035+(side<0?wideStep*.75:0),base.knT[1]+high*.063-low*.048+leanY*.28];
 J.knG=[base.knG[0]+bodyX*.36-high*.035+(side>0?wideStep*.75:0),base.knG[1]+high*.063-low*.048+leanY*.28];
 for(const k of ['neck','head','shT','shG','elT','haT'])J[k]=[base[k][0]+shiftX,base[k][1]+shiftY];
 J.head[0]+=clamp(wants[0]-shiftX,-.12,.12)*.14;
 // Recoil travels toward the chest, keeping the glove on the forearm.
 wants[0]=mix(wants[0],J.neck[0],impact*.12);wants[1]=mix(wants[1],J.neck[1]-.06,impact*.15);
 const g=arm(J.shG,wants,.16,.16);J.elG=g.el;J.haG=g.hand;
 return J;
}

const SET={ftT:[-.19,0],ftG:[.222,0],knT:[-.137,.229],knG:[.197,.224],hip:[.018,.45],neck:[.052,.73],head:[.076,.835],shT:[-.062,.7],shG:[.155,.709],elT:[-.146,.761],elG:[.272,.655],haT:[-.213,.802],haG:[.182,.557]};
const THROW={...SET,knT:[-.096,.242],knG:[.202,.24],hip:[.111,.461],neck:[.206,.728],head:[.226,.83],shT:[.124,.727],shG:[.282,.666],elT:[.256,.841],elG:[.267,.516],haT:[.428,.852],haG:[.198,.515]};
const FOLLOW={...THROW,hip:[.14,.45],neck:[.257,.677],head:[.29,.786],shT:[.186,.686],shG:[.318,.632],elT:[.303,.607],elG:[.228,.487],haT:[.402,.534],haG:[.148,.473]};
function shortstop(initial,ready,low,now,pick,release){
 if(now<pick-.10||now>release+.47)return null;
 const d=now-release,t=Math.max(.10,release-pick),plant=pick+Math.min(.08,t*.32);
 const gather=bump(now,pick-.10,pick+.018,plant,release-.045);
 let J=blend(initial,low,gather);
 J=blend(J,SET,rise(now,pick+.025,plant+.05));
 J=blend(J,THROW,rise(d,-.103,.005));J=blend(J,FOLLOW,rise(d,.005,.16));
 J=blend(J,ready,rise(d,.18,.47));
 // Front cleat retains the same ground point while the torso rotates over it.
 if(now>=plant+.05&&d<=.18){J.ftT=SET.ftT.slice();J.ftG=SET.ftG.slice()}
 return J;
}
const BAG={ftT:[0,0],ftG:[.39,0],knT:[.08,.19],knG:[.32,.215],hip:[.168,.397],neck:[.29,.638],head:[.32,.743],shT:[.186,.623],shG:[.394,.616],elT:[.13,.506],elG:[.477,.64],haT:[.244,.462],haG:[.598,.66]};
const BAGSET={...BAG,ftG:[.26,0],knT:[.065,.21],knG:[.226,.224],hip:[.11,.436],neck:[.146,.712],head:[.166,.82],shT:[.046,.692],shG:[.246,.694],elT:[.016,.55],elG:[.335,.538],haT:[.111,.502],haG:[.302,.441]};
function first(initial,now,arrived,catchAt,target){
 if(now<arrived-.12||now>catchAt+.58)return null;
 const ready=rise(now,arrived-.12,arrived+.02);
 const stretch=bump(now,Math.max(arrived-.08,catchAt-.32),Math.max(arrived+.04,catchAt-.045),catchAt+.09,catchAt+.38);
 const J=blend(blend(initial,BAGSET,ready),BAG,stretch);
 J.ftT=[mix(initial.ftT[0],0,ready),mix(initial.ftT[1],0,ready)];
 if(now>=arrived)J.ftT=[0,0];
 // The endpoint remains the engine's ball position. Move only the torso and mitt
 // to put the pocket there during receipt, then draw the hands in to recover.
 if(target){
  const touch=bump(now,Math.max(arrived-.04,catchAt-.15),catchAt,catchAt+.055,catchAt+.25);
  const lean=clamp(target[0]-J.shG[0],-.24,.24)*touch;
  for(const k of ['hip','neck','head','shT','shG','elT','haT'])J[k][0]+=lean*(k==='hip'?.6:1);
  const aim=[mix(J.haG[0],target[0],touch),mix(J.haG[1],target[1],touch)], g=arm(J.shG,aim,.155,.155);
  J.elG=g.el;J.haG=g.hand;
 }
 return blend(J,initial,rise(now,catchAt+.41,catchAt+.58));
}
function outfield(initial,ready,reach,now,eventAt,releaseAt,fly){
 if(now<eventAt-.27||now>Math.max(eventAt+.45,(releaseAt??eventAt)+.33))return null;
 let J=blend(initial,ready,bump(now,eventAt-.27,eventAt-.1,eventAt+.03,eventAt+.25)*.68);
 J=blend(J,reach,bump(now,eventAt-.17,eventAt+.015,eventAt+.06,eventAt+.28));
 if(releaseAt!=null){
  J=blend(J,SET,bump(now,eventAt+.07,releaseAt-.07,releaseAt-.06,releaseAt+.02));
  J=blend(J,THROW,bump(now,releaseAt-.06,releaseAt+.005,releaseAt+.015,releaseAt+.21));
 }
 // Do not synthesize a throw when the engine has none.
 return J;
}
// Timed relay: gather over the planted cleats, separate the hands and rotate,
 // then decelerate after release. The ball and runner rules remain unchanged.
function relay(initial,t){
 if(!Number.isFinite(t)||t<-.34||t>.5)return null;
 let J=blend(initial,SET,rise(t,-.34,-.145));
 J=blend(J,THROW,rise(t,-.145,0));
 J=blend(J,FOLLOW,rise(t,0,.17));
 J=blend(J,initial,rise(t,.19,.5));
 return J;
}
root.DefensePose=Object.freeze({catcher,shortstop,first,outfield,relay});
})(globalThis);

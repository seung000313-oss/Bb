// Opening/OT jump ball in attack-local coordinates. World coordinates are unchanged until a legal catch.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const choose=(list,fn)=>list.reduce((a,b)=>fn(a)>=fn(b)?a:b);
const jumpScore=p=>p.h+(p.r.rebound-75)*.45+(p.pos===4?5:0);
const put=(p,x,y,dy)=>{Object.assign(p,{x,y,vx:0,vy:0,dir:{x:0,y:dy},jump:-1,action:null});};
export function centerSpacing(s,jump=false){
 const groups=[s.off,s.def],jumpers=[];
 groups.forEach((list,k)=>{
   const p=choose(list,jumpScore), sign=k?-1:1; jumpers.push(p.id);
   put(p,0,14-sign*.52,sign);
   const rest=list.filter(q=>q!==p), spots=[[3.4,14+sign*2.6],[-3.4,14+sign*2.6],[5.6,14+sign*.8],[-5.6,14+sign*.8]];
   rest.forEach((q,i)=>put(q,...spots[i],-sign));
 });
 if(!jump){ // legacy/post-quarter live play: keep the actual holder free of the nearest defender.
   const a=s.off[0];if(a.id===jumpers[0])put(a,-1.3,13.3,-1);else put(a,0,16.0,-1);
   return;
 }
 s.phase='tip';s.holder=-1;
 const userSide=s.side==='off'?0:1;
 s.tip={t:0,stage:'ready',ball:{x:0,y:14,z:1.72},jumpers,winnerTeam:null,receiver:null,starts:[null,null],userSide,cpuAt:.77+s.rng.range(-.09,.09),tapped:false,from:null};
}
const mark=(s,type,extra={})=>s.events.push({type,t:s.t,...extra});
function leap(s,k,t){const R=s.tip,p=(k?s.def:s.off)[R.jumpers[k]];if(R.starts[k]!=null)return;R.starts[k]=t;p.jump=0;p.action={kind:'tipJump',t:0,duration:.72,side:k?-1:1};mark(s,'tipJump',{team:k,id:p.id});}
export function stepTip(s,inp,dt,finish,advanceTime){
 const R=s.tip;R.t+=dt;
 const user=R.userSide,cpu=1-user,t=R.t;
 if(inp.tip&&t>=.48&&t<=1.1)leap(s,user,t);
 if(t>=R.cpuAt)leap(s,cpu,t);
 if(t>=.88)leap(s,user,t); // assisted late jump if user does not press; deliberately less competitive
 if(t<.48){R.stage='ready';return;}
 if(!R.tapped&&t<1.08){R.stage='rise';const x=clamp((t-.48)/.60,0,1);R.ball.z=1.72+1.72*(2*x-x*x);if(x<.04)mark(s,'tipToss');return;}
 if(!R.tapped){
   R.tapped=true;R.stage='tap';
   const jumpers=[s.off[R.jumpers[0]],s.def[R.jumpers[1]]],reach=jumpers.map((p,k)=>p.h*.0095+.76+Math.max(0,.7*Math.sin(Math.PI*clamp((t-R.starts[k])/.64,0,1)))+(p.r.rebound-75)*.003+s.rng.range(-.10,.10));
   const k=reach[0]>=reach[1]?0:1,p=jumpers[k],list=k?s.def:s.off;
   // Backcourt outlet is already set outside the circle. Favor a nearby guard/playmaker.
   const rec=choose(list.filter(q=>q!==p&&Math.abs(q.y-14)>2),q=>q.r.pass+q.r.handle+q.r.speed*.25);
   R.winnerTeam=k?1-s.attackTeam:s.attackTeam;R.receiver=rec.key;R.recv={x:rec.x,y:rec.y,z:1.38};R.from={...R.ball};R.tapAt=t;
   p.action={kind:'tipTap',t:0,duration:.45,side:k?-1:1};mark(s,'tipTap',{team:k,key:p.key,winner:R.winnerTeam});
 }
 // Game clock starts on legal touch; shot clock starts with subsequent team control.
 advanceTime(s,dt);const q=clamp((t-R.tapAt)/.42,0,1);R.ball={x:R.from.x+(R.recv.x-R.from.x)*q,y:R.from.y+(R.recv.y-R.from.y)*q,z:R.from.z+(R.recv.z-R.from.z)*q+.22*Math.sin(Math.PI*q)};
 if(q>=1){R.stage='catch';mark(s,'tipCatch',{team:R.winnerTeam,key:R.receiver});finish(s,{pts:0,kind:'tip',key:R.receiver,help:-1,stop:-1,tipTeam:R.winnerTeam,tipKey:R.receiver},R.ball);}
}

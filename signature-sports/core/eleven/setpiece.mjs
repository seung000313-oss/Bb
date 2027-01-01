// Direct free-kick wall is positioned by law distance and goal angle, not teleporting in live play.
import {ahead,clamp,far,goalOf,hyp,WID,LEN} from './pitch.mjs';
import {isKeeper,keeperFor} from './keeper.mjs';
export function makeWall(s,n){
 if(s.mode!=='match'||n.kind!=='free'||n.direct===false)return null;
 const g=goalOf(n.team),d=far(n,g);
 if(d<17.8||d>33||Math.abs(n.x)>20)return null;
 const dx=(g.x-n.x)/d,dy=(g.y-n.y)/d,count=d<24?4:d<29?3:2;
 const center={x:n.x+dx*9.15,y:n.y+dy*9.15},R={x:-dy,y:dx};
 const candidates=s.p.filter(p=>p.team!==n.team&&!p.dismissed&&!isKeeper(p)).sort((a,b)=>far(a,center)-far(b,center)).slice(0,count);
 const points=candidates.map((p,i)=>{const side=(i-(candidates.length-1)/2)*.62,scale=Math.sqrt(Math.max(0,9.15**2-side**2));return {id:p.id,x:clamp(n.x+dx*scale+R.x*side,-WID+.3,WID-.3),y:clamp(n.y+dy*scale+R.y*side,.3,LEN-.3),dir:{x:-dx,y:-dy}};});
 return points.length?{ids:points.map(p=>p.id),points,flight:null,release:null}:null;
}
export function holdWall(s){
 if(!s.wall||!s.set||s.set.kind!=='free'||s.ball.owner!==s.set.by)return;
 for(const pos of s.wall.points){const p=s.p[pos.id];if(!p||p.dismissed)continue;Object.assign(p,{x:pos.x,y:pos.y,vx:0,vy:0,dir:pos.dir,action:{kind:'wallGuard',t:0,duration:1,side:1}});}
 // A scheduled wall of >=3 defenders has the mandatory one-metre attacking clearance.
 if(s.wall.ids.length>=3)for(const p of s.p){if(p.dismissed||p.team!==s.set.team||p.id===s.set.by)continue;
  for(const pos of s.wall.points){const d=far(p,pos);if(d<1.05){const dx=p.x-pos.x,dy=p.y-pos.y,l=hyp(dx,dy)||1;p.x=clamp(pos.x+(dx||(!dy?1:0))/l*1.08,-WID+.3,WID-.3);p.y=clamp(pos.y+dy/l*1.08,.3,LEN-.3);p.vx=p.vy=0;}}
 }
}
export function releaseWall(s,kind){
 if(!s.wall)return;
 if(kind!=='shot'){s.wall=null;return;}
 s.wall.flight=s.ball.flight;s.wall.release=s.t;
 for(const id of s.wall.ids){const p=s.p[id];if(!p||p.dismissed)continue;p.action={kind:'wallJump',t:0,duration:.7,side:1};}
}

export function holdPenaltyGuard(s){if(s.set?.kind!=='penalty'||s.ball.owner!==s.set.by)return;const p=keeperFor(s,1-s.set.team);if(!p)return;const g=goalOf(s.set.team);Object.assign(p,{x:clamp(p.x,-s.T.pitch.goalHalf+.2,s.T.pitch.goalHalf-.2),y:g.y,vx:0,vy:0,dir:{x:0,y:s.set.team?-1:1}});}

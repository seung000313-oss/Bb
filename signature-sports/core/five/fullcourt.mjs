import { centerSpacing } from './tip.mjs';
// Full court world is fixed: home attacks y=0 and away attacks y=28.
// Possession solver is attack-local, so only its coordinate view changes on a turnover.
export const FULL_LENGTH=28;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const hyp=(x,y)=>Math.hypot(x,y);
const zero=v=>v===0?0:v;
export const worldY=(team,y)=>team?FULL_LENGTH-y:y;
export const worldPoint=(team,p)=>({x:p.x,y:worldY(team,p.y),z:p.z??0});
export const localPoint=(team,p)=>worldPoint(team,p);
const absTeam=(s,p)=>p.team?1-s.attackTeam:s.attackTeam;
export const isLate=(m)=>m.left<=lateWindow(m);
export function lateWindow(m){
  const overtime=m.part>=4;
  return overtime?(m.len===12?300:m.len*30)*2/5:m.len*60/6;
}
export function bonusAt(s) {
  const c=s.foulContext;if(!c)return false;
  const d=1-s.attackTeam;
  return c.teamFouls[d]>=(c.part>=4?3:4) || (c.gameLeft-s.gameUsed<=c.lateWindow&&c.lateFouls[d]>=1);
}
export function advanceTime(s,dt){
  if(!s.fullCourt)return;
  s.gameUsed=Math.min(s.gameLeft,s.gameUsed+dt);
}
export function fullcourtInit(s,full){
  s.fullCourt=true;s.manualFreeThrows=!!full.manualFreeThrows;s.regulation=!!full.regulation;s.attackTeam=full.attackTeam;s.gameLeft=full.gameLeft;s.gameUsed=0;
  s.foulContext=full.foulContext;s.tactic=full.tactic||null;s.defTactic=full.defTactic||null;
  s.backcourt=8;s.frontEstablished=false;s.restart=null;s.receive=null;s.inboundPass=false;
  const court=full.court;
  if(court){
    for(const p of [...s.off,...s.def]){
      const team=absTeam(s,p), old=court.teams[team].find(a=>a.key===p.key)||court.teams[team].find(a=>a.slot===p.slot);
      if(!old)continue;
      p.x=old.x;p.y=worldY(s.attackTeam,old.y);p.vx=old.vx;p.vy=s.attackTeam?-old.vy:old.vy;
      p.dir={x:old.dx,y:s.attackTeam?-old.dy:old.dy};
    }
    const b=localPoint(s.attackTeam,court.ball);
    if(court.restart==='inbound'){
      const p=s.off[0],at=localPoint(s.attackTeam,court.at);
      p.inbound=true;s.holder=-1;s.phase='inbound';
      s.restart={phase:'retrieve',by:0,ball:b,at,t:0,ready:0};
    }else{
      s.holder=0;s.receive={from:b,t:0,duration:0.25};
      s.frontEstablished=s.off[0].y<=13.85;
    }
  }else{
    centerSpacing(s,!!full.tipPending);
    s.frontEstablished=s.off[0].y<=13.85;
  }
  if(s.scene.halfSpots)s.scene.off=s.scene.halfSpots.map(q=>[...q]);
}
export function buildSnapshot(s,result,ball){
  if(!s.fullCourt)return undefined;
  const teams=[[],[]];
  for(const p of [...s.off,...s.def]){
    const team=absTeam(s,p);
    teams[team].push({key:p.key,slot:p.slot??p.id,x:zero(p.x),y:zero(worldY(s.attackTeam,p.y)),vx:zero(clamp(p.vx,-15,15)),vy:zero(clamp(s.attackTeam?-p.vy:p.vy,-15,15)),dx:zero(p.dir.x),dy:zero(s.attackTeam?-p.dir.y:p.dir.y)});
  }
  let team=1-s.attackTeam, key=-1,restart='inbound',at;
  if(result.kind==='tip'){team=result.tipTeam;key=result.tipKey;restart='live';}
  else if([0,1].includes(result.reboundTeam)&&Number.isInteger(result.reboundKey)){
    team=result.reboundTeam?1-s.attackTeam:s.attackTeam;key=result.reboundKey;restart='live';
  }else if(['steal','strip','intercept'].includes(result.kind)&&Number.isInteger(result.stop)&&result.stop>=0){
    team=1-s.attackTeam;key=result.stop;restart='live';
  }else if(result.retain){team=s.attackTeam;}
  const wb=worldPoint(s.attackTeam,ball);
  if(restart==='inbound'){
    const made=result.fgm>0||result.lastFtMade===true||result.fta>0&&result.ftm===result.fta;
    if(made&&!result.retain)at={x:zero(clamp(wb.x,-3,3)),y:team?-.35:FULL_LENGTH+.35,z:0};
    else at={x:(wb.x>=0?1:-1)*7.82,y:clamp(wb.y,result.kind==='charge'?5.83:.85,FULL_LENGTH-(result.kind==='charge'?5.83:.85)),z:0};
  }
  return {teams,ball:{x:zero(clamp(wb.x,-9,9)),y:clamp(wb.y,-2,FULL_LENGTH+2),z:clamp(wb.z,0,10)},restart,team,key,at:at||null,shotClock:result.retain?clamp(result.shotClockAfter??s.clock,0,24):null};
}
// Start of Q2/3/4: new period is a deliberate stoppage; lineups may change,
// but the next action is a baseline throw-in rather than live center possession.
export function periodInbound(line,team){
 const teams=line.map((l,t)=>l.map((key,slot)=>{
   const off=t===team,sp=off?[[0,27.35],[-4.8,23.8],[4.8,23.8],[-3.2,20.8],[3.2,20.8]]:[[0,24.8],[-4.8,21.6],[4.8,21.6],[-2.8,18.4],[2.8,18.4]],p=sp[slot];
   return{key,slot,x:p[0],y:worldY(team,p[1]),vx:0,vy:0,dx:0,dy:team?1:-1};
 }));
 return{teams,ball:{x:0,y:worldY(team,27.8),z:.15},restart:'inbound',team,key:-1,at:{x:0,y:worldY(team,28.35),z:0},shotClock:null};
}
export function cleanCourt(v,line,size,need){
  if(v==null)return null;
  const num=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b,int=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b;
  need(v&&['inbound','live'].includes(v.restart)&&int(v.team,0,1)&&int(v.key,-1,size(v.team)-1)&&Array.isArray(v.teams)&&v.teams.length===2);
  const teams=v.teams.map((l,t)=>{
    need(Array.isArray(l)&&l.length===5&&new Set(l.map(p=>p.key)).size===5&&new Set(l.map(p=>p.slot)).size===5);
    return l.map(p=>{need(p&&int(p.key,0,size(t)-1)&&int(p.slot,0,4)&&num(p.x,-8.3,8.3)&&num(p.y,-.8,FULL_LENGTH+.8)&&num(p.vx,-15,15)&&num(p.vy,-15,15)&&num(p.dx,-1.01,1.01)&&num(p.dy,-1.01,1.01));return{key:p.key,slot:p.slot,x:p.x,y:p.y,vx:p.vx,vy:p.vy,dx:p.dx,dy:p.dy};});
  });
  const ball=v.ball;need(ball&&num(ball.x,-9,9)&&num(ball.y,-2,FULL_LENGTH+2)&&num(ball.z,0,10));
  let at=null;if(v.restart==='inbound'){need(v.at&&num(v.at.x,-8.3,8.3)&&num(v.at.y,-.5,FULL_LENGTH+.5));at={x:v.at.x,y:v.at.y,z:0};}
  if(v.restart==='live')need(v.key>=0);
  need(v.shotClock===null||num(v.shotClock,0,24));
  return {teams,ball:{x:ball.x,y:ball.y,z:ball.z},restart:v.restart,team:v.team,key:v.key,at,shotClock:v.shotClock};
}
// Inbounder should be the player who can reach the dead ball/line without warping.
export function inboundSlot(court,team,seats){
  const target=court.at||court.ball,at=court.teams[team];
  const cost=(p)=>{const q=at.find(a=>a.key===p.key)||at.find(a=>a.slot===p.slot);return q?hyp(q.x-court.ball.x,q.y-court.ball.y)+.45*hyp(q.x-target.x,q.y-target.y)-p.r.pass*.012:100;};
  return seats.reduce((best,p,i)=>cost(p)<cost(seats[best])?i:best,0);
}

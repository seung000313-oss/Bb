// Presentation-only pose envelopes. The engine result, reach and clock are
// not read back from these curves. Both court angles and WebGL use the same cue.
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const smooth=x=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const idle=Object.freeze({kind:'',weight:0,lift:0});
const cue=(kind,weight,lift=0)=>weight>.001?{kind,weight,lift}:idle;
export function ballAction(g,p,ball){
 const f=g.flight,t=g.tx;
 if(g.gather?.kind&&!f&&p===g.own()){
   const u=(t-g.gather.at)/.16;
   return cue('secure',1-smooth((u-.58)/.42));
 }
 if(f?.kind==='rebound'&&f.board){
   const {box,board,crash}=f.board;
   if(p===box&&!f.loose&&dist(p,crash)<54&&dist(crash,f.b)>28){
     const k=(1-smooth((dist(p,crash)-23)/31))*smooth(f.at/.23);
     return cue('boxout',k);
   }
   const jumper=p===board||p===crash||p.boardUntil>t;
   if(jumper&&!f.loose&&f.at>=.14&&ball.z>23){
     const reach=1-smooth((dist(p,ball)-14)/24);
     const ready=smooth((f.at-.14)/.16)*smooth((59-ball.z)/22)*reach;
     return cue('boardReach',ready,ready*.41);
   }
 }
 if(f?.kind==='pass'&&f.outlet&&p.t===f.t){
   if(p.i===f.i)return cue('outlet',1-smooth(f.at/.23));
   if(p.i===f.to)return cue('receive',smooth((f.at/f.d-.45)/.55)*(1-smooth((dist(p,ball)-21)/42)));
 }
 return idle;
}

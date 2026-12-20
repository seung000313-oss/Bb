// Capture the *actual* pose, not commands or a second RNG-driven simulation.
// Only immutable roster records and immutable camera-independent kit data are shared.
export function freezeFrame(g){
 const copy=Object.create(Object.getPrototypeOf(g));
 for(const k of ['lab','greens','spot','front','possessionAge','career','trait','autoplay','rules','t','idx','selected','tx','charge','timer','period','time','otCount','overtime','streetCleared','clubs','tags','strip','msg'])copy[k]=g[k];
 for(const k of ['net','shotFeedback','cut','screen','ft'])copy[k]=g[k]?{...g[k]}:null;
 const f=g.flight;
 copy.flight=f?{...f,a:{...f.a},b:{...f.b},seen:null}:null;
 copy.score=[...g.score];copy.periodFouls=[...g.periodFouls];copy.flow=[...g.flow];
 copy.teams=g.teams.map(team=>team.map(p=>({...p,line:{...p.line}})));
 copy.players=copy.teams.flat();copy.over=false;
 if(g.gather)copy.gather={...g.gather,ball:{...g.gather.ball}};
 if(f?.board){
   const ref=p=>p?copy.teams[p.t][p.i]:null;
   copy.flight.board={board:ref(f.board.board),crash:ref(f.board.crash),box:ref(f.board.box)};
 }
 return copy;
}
export class GameTape{
 constructor(){this.clear();}
 clear(){this.frames=[];this.lastBasket=null;this.nextAt=0;this.netKey=-1;}
 record(g){
   const made=g.net&&g.net.at!==this.netKey;
   if(g.tx+1e-6<this.nextAt&&!made&&!g.over)return;
   this.nextAt=g.tx+1/30;this.frames.push(freezeFrame(g));
   if(this.frames.length>154)this.frames.shift();
   if(made){
     this.netKey=g.net.at;
     this.lastBasket={frames:this.frames.slice(-104),label:g.net.actor+' +'+g.net.points};
   }else if(this.lastBasket&&g.tx-this.netKey<.254)this.lastBasket.frames.push(this.frames.at(-1));
 }
 clip(recent=false){
   const p=!recent&&this.lastBasket?this.lastBasket:{frames:this.frames.slice(-122),label:'최근 플레이'};
   return p.frames.length>2?{frames:p.frames.slice(),label:p.label}:null;
 }
}

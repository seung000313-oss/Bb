import {loadPack,flat,fiveData} from '../tests/helpers.mjs';
import {newGame,open,commit,resume} from '../core/five/game.mjs';
import {createPlay,step,DT,ballPos} from '../core/five/play.mjs';
import {botInput,newMind,BOTS} from '../core/five/bot.mjs';
import {tacticalState,tacticalRoute} from '../core/five/tactics.mjs';
import {makeRng} from '../core/rng.mjs';
const T=fiveData().tuning, n=Number(process.argv[2]||80);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
let attempts=0,sets=0,rolls=0,contacts=0,cut=0,cutcycles=0,close=0,samples=0,spacing=0,may=0,passes=0,pts=0,complete=0;
for(let seed=1;seed<=n;seed++){
 const off=Array.from({length:5},(_,k)=>({...flat(72+(seed+k*3)%18,186+k*6),key:k})),def=Array.from({length:5},(_,k)=>({...flat(75+(seed+k)%10),key:k}));
 const s=createPlay({side:'off',scene:{off:[[0,7],[-5,7],[5,7],[-3,4],[3,4]],moves:[],clock:24},off,def,team:true,seed},T);
 s.tactic={offense:seed%2?'five-out':'four-out'};s.defTactic={defense:seed%3===0?'zone-23':'man'};
 let previous=null,oldPhase='',rng=makeRng(seed^123),mind=newMind(),hasCut=false,elapsed=0;
 while(!s.out&&elapsed++<1800){
  const q=tacticalState(s);
  if(q!==previous){if(q?.kind==='pick')attempts++;if(q?.kind==='cut'){cut++;if(hasCut)cutcycles++;hasCut=true;}previous=q;oldPhase='';}
  if(q?.phase!==oldPhase){if(q?.kind==='pick'&&q.phase==='set')sets++;if(q?.kind==='pick'&&q.phase==='roll')rolls++;oldPhase=q?.phase;}
  if(q?.phase==='set'&&s.def[0]&&s.off.find(a=>a.key===q.screen)&&dist(s.def[0],s.off.find(a=>a.key===q.screen))<1)contacts++;
  const inp=botInput(s,BOTS.normal,rng,mind,DT);
  step(s,inp,DT);if(s.events.some(e=>e.type==='pass'))passes++;
  if(elapsed%15===0&&s.phase==='live'){
   const h=s.off[0],n=s.off.slice(1).filter(a=>dist(a,h)<2.2).length;
   samples++;close+=n;let p=0;for(let i=1;i<5;i++)for(let j=i+1;j<5;j++)p+=(dist(s.off[i],s.off[j])<1.8);spacing+=p;may+=+(q?.kind==='pick'); 
  }
 }
 if(s.out){complete++;pts+=s.out.pts;}
}
console.log(JSON.stringify({n,complete,attempts,sets,rolls,contacts,cut,cutcycles,passes,pts,samples,nearOffball:close/samples,offballClustering:spacing/samples,screenFrameRate:may/samples},null,2));

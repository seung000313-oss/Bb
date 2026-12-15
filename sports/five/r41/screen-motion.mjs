// One bounded Canvas snapshot per deliberate change; no timeout scheduler or
// second continuously rendered court. Space, controls and game clocks aren't animated.
const SETTINGS=Object.freeze({
 view:[236,.83],fallback:[216,.79],replay:[228,.78],moment:[216,.82],rotate:[154,.45],reset:[208,.78]
});
export function dissolveAlpha(elapsed,duration,opacity){
 if(!Number.isFinite(elapsed))return 0;
 const t=Math.min(1,Math.max(0,elapsed/Math.max(1,duration)));
 return opacity*(1-t)*(1-t);
}
export function isCourtReset(prev,next){
 if(!prev||!next)return false;
 const jump=Math.hypot(next.x-prev.x,next.y-prev.y);
 return (next.period!==prev.period&&jump>60)||(next.ft&&!prev.ft&&jump>55)||
   (next.side!==prev.side&&jump>94)||(prev.kind==='net'&&!next.kind&&jump>90)||
   (!prev.kind&&!next.kind&&jump>138);
}
export class SceneDissolve {
 constructor(frame,snapshot){
   this.frame=frame;this.snapshot=snapshot;this.sequence=0;this.started=0;this.painted=false;this.current=null;
 }
 begin(kind,now,reduced=false){
   if(!this.painted||!this.snapshot)return false;
   const k=SETTINGS[kind]?kind:'view',matte=k==='rotate';
   const [duration,opacity]=SETTINGS[k];
   const layer=this.snapshot,src=this.frame;
   try{
     if(matte){
       layer.width=16;layer.height=16;
       const h=layer.getContext('2d');if(!h)return false;h.fillStyle='#142333';h.fillRect(0,0,16,16);
     }else{
       const s=Math.min(1,672/(src.width||1),448/(src.height||1));
       layer.width=Math.max(1,Math.round(src.width*s));layer.height=Math.max(1,Math.round(src.height*s));
       const c=layer.getContext('2d');if(!c)return false;
       c.drawImage(src,0,0,layer.width,layer.height);
     }
   }catch{return false;}
   this.current={k,duration:reduced?112:duration,opacity:reduced?Math.min(.42,opacity):opacity};
   this.started=now;layer.hidden=false;layer.style.opacity=String(this.current.opacity);
   layer.dataset.kind=k;layer.dataset.seq=String(++this.sequence);
   this.frame.dataset.cameraBlend=k;
   return true;
 }
 paint(now){
   this.painted=true;
   const item=this.current;
   if(!item)return;
   const a=dissolveAlpha(now-this.started,item.duration,item.opacity);
   if(a<=.008)this.finish();
   else this.snapshot.style.opacity=a.toFixed(3);
 }
 finish(){
   this.current=null;
   if(this.snapshot){this.snapshot.hidden=true;this.snapshot.style.opacity='0';}
   this.frame.dataset.cameraBlend='';
 }
 reset(){this.finish();this.painted=false;}
}


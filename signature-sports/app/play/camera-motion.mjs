// Pure camera interpolation. Simulation metres and the rig stay read-only.
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function approach(value,target,dt,rate,maxRate){
  if(!Number.isFinite(target))return value;
  const d=clamp(Number.isFinite(dt)?dt:0,0,.065);
  if(!d)return value;
  const step=(target-value)*(1-Math.exp(-d*rate));
  return value+clamp(step,-maxRate*d,maxRate*d);
}
export function cameraDebug(g,c,focus=null,players=null){
  if(typeof location==='undefined'||!location.search.includes('debug')||!g.canvas?.dataset)return;
  const d=g.canvas.dataset;d.cameraX=Number(c.trackX??c.tx??c.ex).toFixed(3);d.cameraY=Number(c.trackY??c.ty).toFixed(3);d.cameraView=Number(c.view??c.w/Math.max(1,c.f)).toFixed(3);d.cameraAngle=Number(Math.atan2(c.sin,c.cos)*180/Math.PI).toFixed(2);d.cameraZoom=Number(c.zoom??1).toFixed(3);
  if(focus)d.cameraBall=focus.map(v=>Number(v).toFixed(2)).join(',');
  if(players!=null)d.cameraVisible=String(players);
}
export function onScreen(c,p,pad=18){
 return p[2]>0&&p[0]>=-pad&&p[0]<=c.w+pad&&p[1]>=-pad&&p[1]<=c.h+pad;
}

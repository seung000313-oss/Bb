// Broadcast follow camera on the original world axes: screen directions remain the same.
import { clamp,approach } from '../play/camera-motion.mjs';
export const VIEW = 15;
export function createCamera() {
  const c={w:1,h:1,cx:0,cy:0,f:1,sin:0,cos:1,ex:0,ey:0,ez:0,size:1.5,tx:0,ty:52,view:28,angle:22,side:true,dist:96,tall:true,shake:0,calm:false};
  function fit(w,h) {
    const tall=h>w,angle=tall?23:15,view=tall?VIEW:Math.min(34,Math.max(28,w/h*14));
    Object.assign(c,{w,h,tall,size:tall?1.55:1.50,view,angle,cx:w/2,cy:tall?h*.43:h*.56});place(c.tx,c.ty);
  }
  function place(x,y,view=c.view) {
    c.tx=x;c.ty=y;c.view=view;const a=c.angle*Math.PI/180;c.sin=Math.sin(a);c.cos=Math.cos(a);
    c.f=c.w*c.dist/view;c.ex=x+c.cos*c.dist;c.ey=y;c.ez=c.sin*c.dist;
  }
  function at(x,y,z=0){const dx=c.ex-x,dz=c.ez-z,d=dx*c.cos+dz*c.sin,k=c.f/d;return[c.cx+(y-c.ey)*k,c.cy-(dx*c.sin-dz*c.cos)*k+c.shake,k];}
  const span=()=>{const max=(c.ex+46)*c.cos+c.ez*c.sin,half=c.w*.5/c.f*max+4;return[Math.max(-15,c.ty-half),Math.min(120,c.ty+half)];};
  const screenDir=(mx,my)=>({x:my,y:mx});
  function ground(sx,sy){const u=(sx-c.cx)/c.f,v=(sy-c.shake-c.cy)/c.f,den=c.sin+v*c.cos;if(den<=.05)return null;const dx=c.ez*(c.cos-v*c.sin)/den,d=dx*c.cos+c.ez*c.sin;return{x:c.ex-dx,y:c.ey+u*d};}
  // Explicit instant is only for a newly opened action/half, never a zero-dt redraw.
  function follow(x,y,dt,viewOrOpts){
    const o=typeof viewOrOpts==='number'?{view:viewOrOpts}:viewOrOpts||{},calm=!!o.calm;
    const targetView=clamp(o.view??c.view,c.tall?15:27,c.tall?25:46),targetAngle=clamp(o.angle??c.angle,12,27),snap=!!o.instant;
    c.calm=calm;const rate=calm?3.2:5.6,zoomRate=calm?1.7:3.4;
    c.view=snap?targetView:approach(c.view,targetView,dt,zoomRate,c.tall?7:12);
    c.angle=snap?targetAngle:approach(c.angle,targetAngle,dt,calm?1.8:3.0,calm?7:13);
    const nx=clamp(x,-35,35),ny=clamp(y,3,102);
    place(snap?nx:approach(c.tx,nx,dt,rate,calm?28:38),snap?ny:approach(c.ty,ny,dt,rate,calm?28:38));
  }
  return{c,fit,at,place,follow,span,ground,screenDir};
}

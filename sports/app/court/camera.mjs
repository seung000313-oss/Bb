import { clamp,approach } from '../play/camera-motion.mjs';
// 낮은 사이드라인 방송 카메라. 화면 오른쪽은 +월드 y, 화면 아래는 +월드 x.
const LOOK = { x: 0, y: 6.4, z: 0.6 };
export function createCamera() {
  const c = { w: 1, h: 1, cx: 0, cy: 0, f: 1, sin: 0, cos: 1, ex: 0, ey: 0, ez: 0, zoom: 1, zx: 0, zy: 0, shake: 0, size: 1.2, full:false, trackY:7,trackX:0,view:22,angle:22,side:true,length:28,calm:false };
  const raw = (x, y, z) => { const dx=c.ex-x,dz=c.ez-z,d=dx*c.cos+dz*c.sin;return[(y-c.ey)/d,-(dx*c.sin-dz*c.cos)/d,d]; };
  function fit(w, h, top, bottom) {
    const hadFull=c.full,oldY=c.trackY,oldX=c.trackX;
    const tall=h/w,deg=tall>1.2?25:20,DIST=55,a=deg*Math.PI/180;
    Object.assign(c, { w, h, size: tall > 1.2 ? 1.42 : 1.22, sin: Math.sin(a), cos: Math.cos(a), ex:LOOK.x+Math.cos(a)*DIST,ey:LOOK.y, ez: LOOK.z + Math.sin(a) * DIST });
    const room=h-top-bottom;c.f=w*DIST/(tall>1.2?10.8:18.0);c.cx=w/2;c.cy=top+room*(tall>1.2?.60:.49);
    c.half={sin:c.sin,cos:c.cos,ex:c.ex,ey:c.ey,ez:c.ez,f:c.f,cx:c.cx,cy:c.cy};
    c.top=top;c.bottom=bottom;if(hadFull){c.trackY=oldY;c.trackX=oldX;c.full=false;full(true,c.length);}

  }
  function projectFull(){
    const tall=c.h/c.w>1.1,a=c.angle*Math.PI/180,dist=tall?55:54,room=c.h-c.top-c.bottom;
    c.sin=Math.sin(a);c.cos=Math.cos(a);c.ex=c.trackX+Math.cos(a)*dist;c.ez=Math.sin(a)*dist+.35;c.ey=c.trackY;
    c.cx=c.w/2;c.cy=c.top+room*(tall?.60:.49);c.f=c.w*dist/c.view;c.zoom=1;
  }
  function full(enabled,length=28){
    const already=c.full;c.full=!!enabled;c.length=length;
    if(!enabled){if(c.half)Object.assign(c,c.half);return;}
    if(!already){const tall=c.h/c.w>1.1;c.angle=tall?25:20;c.view=tall?10.8:18.6;c.trackX=clamp(c.trackX,-5,5);c.trackY=clamp(c.trackY,2,length-2);c.zoom=1;}
    projectFull();
  }
  function follow(x,y,dt,instantOrOpts=false){
    if(!c.full)return;
    const o=typeof instantOrOpts==='boolean'?{instant:instantOrOpts}:instantOrOpts||{},snap=!!o.instant,calm=!!o.calm,tall=c.h/c.w>1.1;
    c.calm=calm;const view=clamp(o.view??c.view,tall?8.5:14,tall?(o.interactive?18:15.6):(o.interactive?31:25.0)),angle=clamp(o.angle??c.angle,16,29),rate=calm?3.4:6.0;
    c.view=snap?view:approach(c.view,view,dt,calm?1.8:3.8,tall?5.5:8.5);
    c.angle=snap?angle:approach(c.angle,angle,dt,calm?1.8:3.2,calm?7:14);
    const nx=clamp(x,-6.7,6.7),ny=clamp(y,2.1,c.length-2.1);
    c.trackX=snap?nx:approach(c.trackX,nx,dt,rate,calm?15:20);
    c.trackY=snap?ny:approach(c.trackY,ny,dt,rate,calm?19:24);
    projectFull();
  }
  /** [화면x, 화면y, 1m가 차지하는 px] */
  function at(x, y, z = 0) {
    const [u, v, d] = raw(x, y, z), k = c.zoom;
    return [(c.cx + u * c.f - c.zx) * k + c.zx, (c.cy + v * c.f - c.zy) * k + c.zy + c.shake, (c.f / d) * k];
  }
  /** 화면 점이 가리키는 바닥 좌표 */
  function ground(sx, sy) {
    const u = ((sx - c.zx) / c.zoom + c.zx - c.cx) / c.f, v = ((sy - c.shake - c.zy) / c.zoom + c.zy - c.cy) / c.f;
    const den = c.sin + v * c.cos; if (den <= 0.05) return null; // 관중석 위쪽
    const dx=c.ez*(c.cos-v*c.sin)/den,d=dx*c.cos+c.ez*c.sin;return{x:c.ex-dx,y:c.ey+u*d};
  }
  const screenDir=(mx,my)=>({x:my,y:mx});return{c,fit,at,ground,full,follow,screenDir};
}

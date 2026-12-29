// CPU-projected faceted mesh helpers, using the game's existing perspective camera.
// Geometry lives in court/pitch metres. No runtime assets, WebGL dependency, or simulation writes.
import { mixHex } from '../ui.mjs';
const TAU = Math.PI * 2;
const vsub=(a,b)=>a.map((n,i)=>n-b[i]);
const add=(a,b)=>a.map((n,i)=>n+b[i]);
const mul=(a,k)=>a.map(n=>n*k);
const dot=(a,b)=>a.reduce((v,n,i)=>v+n*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=(a)=>mul(a,1/(Math.hypot(...a)||1));
const light=unit([-0.5,0.35,1]);
const shadeCache=new Map();
export function shade(hex,n) {
 const level=Math.max(-10,Math.min(10,Math.round(n*10))), key=hex+':'+level;
 if(!shadeCache.has(key)){ if(shadeCache.size>1000)shadeCache.clear(); shadeCache.set(key,mixHex(hex,level>0?'#fff5df':'#142030',Math.abs(level)*0.027));}
 return shadeCache.get(key);
}
function poly(g,pts,c,overlap=.35) {
 // Slight subpixel face extension closes raster gaps without a dark wireframe.
 let cx=0,cy=0;for(const p of pts){cx+=p[0];cy+=p[1];}cx/=pts.length;cy/=pts.length;
 g.fillStyle=c;g.beginPath();for(let i=0;i<pts.length;i++){const p=pts[i],dx=p[0]-cx,dy=p[1]-cy,k=1+overlap/(Math.hypot(dx,dy)||1);i?g.lineTo(cx+dx*k,cy+dy*k):g.moveTo(cx+dx*k,cy+dy*k);}g.closePath();g.fill();
}
function depth(cam,p){return (cam.c.side?cam.c.ex-p[0]:cam.c.ey-p[1])*cam.c.cos+(cam.c.ez-p[2])*cam.c.sin;}
export function meshFaces(g,cam,faces,color){
 // Faces on each convex primitive have already been wound. Project accepted faces once.
 const rows=[],c=cam.c;
 for(const f of faces){
  let x=0,y=0,z=0;for(const p of f){x+=p[0];y+=p[1];z+=p[2];}x/=f.length;y/=f.length;z/=f.length;
  const d=depth(cam,[x,y,z]);if(d<=.2)continue;
  const a=f[0],b=f[1],e=f[2],ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=e[0]-a[0],vy=e[1]-a[1],vz=e[2]-a[2];
  let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  if(nx*(c.ex-x)+ny*(c.ey-y)+nz*(c.ez-z)<=0)continue;
  const n=Math.hypot(nx,ny,nz)||1;nx/=n;ny/=n;nz/=n;
  const p=f.map(a=>cam.at(...a));if(p.some(a=>!Number.isFinite(a[0]+a[1])||a[2]<=0))continue;
  rows.push({d,p,c:shade(color,(nx*light[0]+ny*light[1]+nz*light[2])*.85+.12)});
 }
 for(const r of rows.sort((a,b)=>b.d-a.d))poly(g,r.p,r.c);
}
export function cylinder(g,cam,a,b,ra,rb,color,n=6){
 const d=unit(vsub(b,a)); if(Math.hypot(...d)<.1)return;
 const e=unit(cross(d,Math.abs(d[2])>.85?[0,1,0]:[0,0,1])), f=cross(d,e);
 const r=(p,w)=>Array.from({length:n},(_,i)=>add(p,add(mul(e,Math.cos(i*TAU/n)*w),mul(f,Math.sin(i*TAU/n)*w))));
 const ar=r(a,ra),br=r(b,rb),faces=[];
 for(let i=0;i<n;i++){let j=(i+1)%n;faces.push([ar[i],ar[j],br[j],br[i]]);}
 faces.push([...ar].reverse(),br);
 meshFaces(g,cam,faces,color);
}
// Far-camera LOD: projected tapered silhouette with a broad and a narrow facet.
export function tube(g,cam,a,b,ra,rb,color){
 const A=cam.at(...a),B=cam.at(...b);if(A[2]<=0||B[2]<=0)return;
 const dx=B[0]-A[0],dy=B[1]-A[1],l=Math.hypot(dx,dy);
 const va=Math.max(.6,ra*A[2]),vb=Math.max(.6,rb*B[2]);
 if(l<.5){ellipse(g,A[0],A[1],va,va,color,.3);return;}
 const nx=-dy/l,ny=dx/l,pa=[A[0]+nx*va,A[1]+ny*va],pb=[A[0]-nx*va,A[1]-ny*va],qa=[B[0]+nx*vb,B[1]+ny*vb],qb=[B[0]-nx*vb,B[1]-ny*vb];
 // Across-limb lighting instead of a hard two-tone stripe; far silhouettes remain a single polygon.
 let fill=color;if(Math.max(va,vb)>2.8){const x=(A[0]+B[0])*.5,y=(A[1]+B[1])*.5,r=(va+vb)*.5,gr=g.createLinearGradient(x+nx*r,y+ny*r,x-nx*r,y-ny*r);gr.addColorStop(0,shade(color,-.28));gr.addColorStop(.30,shade(color,.27));gr.addColorStop(.64,color);gr.addColorStop(1,shade(color,-.52));fill=gr;}
 poly(g,[pa,pb,qb,qa],fill);
}
export function loft(g,cam,rings,color){
 const faces=[],n=rings[0].length;
 for(let i=0;i<rings.length-1;i++)for(let j=0;j<n;j++){let k=(j+1)%n;faces.push([rings[i][j],rings[i][k],rings[i+1][k],rings[i+1][j]]);}
 faces.push([...rings[0]].reverse(),rings.at(-1));
 meshFaces(g,cam,faces,color);
}
export function ellipse(g, x,y,rx,ry,base,contrast=.6){
 if(!Number.isFinite(x+y+rx+ry)||rx<=0||ry<=0)return;
 let fill=base;if(rx>2.5){const gr=g.createRadialGradient(x-rx*.3,y-ry*.4,Math.min(rx,ry)*.07,x,y,Math.max(rx,ry));gr.addColorStop(0,shade(base,contrast));gr.addColorStop(.55,base);gr.addColorStop(1,shade(base,-contrast));fill=gr;}
 g.fillStyle=fill;g.beginPath();g.ellipse(x,y,rx,ry,0,0,TAU);g.fill();
}

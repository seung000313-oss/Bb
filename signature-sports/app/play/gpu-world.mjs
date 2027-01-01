// Optional high-quality live WebGL2 world renderer. Actual game metres and shared rigs;
// WebGL2 matrices, depth buffer, per-fragment lighting and procedural world-space materials.
// The Canvas renderer remains available on unsupported devices; no external dependencies.
import { sharedThree } from './nine-three-adapter.mjs';
import { buildRig } from '../court/people.mjs';
const TAU=Math.PI*2, PI=Math.PI;
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k],mix=(a,b,k)=>a.map((n,i)=>n+(b[i]-n)*k);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=a=>mul(a,1/(Math.hypot(...a)||1));
const colorCache=new Map();
function color(s){if(Array.isArray(s))return s;if(colorCache.has(s))return colorCache.get(s);let h=String(s||'#777777').replace('#','');if(h.length===3)h=[...h].map(c=>c+c).join('');const n=parseInt(h,16);const c=Number.isFinite(n)?[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255]:[.45,.45,.45];if(colorCache.size>2000)colorCache.clear(); colorCache.set(s,c);return c;}
const C=(s,k)=>color(s).map(n=>Math.min(1,n*k));
export class Mesh{
 constructor(){this.a=new Float32Array(32768);this.n=0;this.groups=[];}
 group(bounds,fn){const first=this.n/10;fn();const count=this.n/10-first;if(count)this.groups.push({first,count,bounds});}
 clear(){this.n=0;}
 vertex(p,n,c,m){let i=this.n;if(i+10>this.a.length){let a=new Float32Array(this.a.length*2);a.set(this.a);this.a=a;}const a=this.a;a[i++]=p[0];a[i++]=p[1];a[i++]=p[2];a[i++]=n[0];a[i++]=n[1];a[i++]=n[2];a[i++]=c[0];a[i++]=c[1];a[i++]=c[2];a[i++]=m;this.n=i;}
 tri(a,b,c,co,mat=0,na,nb,nc){const n=norm(cross(sub(b,a),sub(c,a))),cl=color(co);this.vertex(a,na||n,cl,mat);this.vertex(b,nb||n,cl,mat);this.vertex(c,nc||n,cl,mat);}
 quad(a,b,c,d,col,mat=0){this.tri(a,b,c,col,mat);this.tri(a,c,d,col,mat);}
 floor(x,y,w,l,z,col,mat=0){this.quad([x,y,z],[x+w,y,z],[x+w,y+l,z],[x,y+l,z],col,mat);}
 box(x,y,z,w,l,h,col,mat=0){
 const a=[x,y,z],b=[x+w,y,z],c=[x+w,y+l,z],d=[x,y+l,z],e=[x,y,z+h],f=[x+w,y,z+h],g=[x+w,y+l,z+h],q=[x,y+l,z+h];
 this.quad(e,f,g,q,col,mat);this.quad(a,d,c,b,col,mat);this.quad(a,b,f,e,col,mat);this.quad(b,c,g,f,col,mat);this.quad(c,d,q,g,col,mat);this.quad(d,a,e,q,col,mat);
 }
 line(a,b,w,col,z=.018){const dx=b[0]-a[0],dy=b[1]-a[1],n=Math.hypot(dx,dy)||1,x=-dy/n*w*.5,y=dx/n*w*.5;this.quad([a[0]+x,a[1]+y,z],[a[0]-x,a[1]-y,z],[b[0]-x,b[1]-y,z],[b[0]+x,b[1]+y,z],col);}
 arc(x,y,r,a,b,w,col,z=.018,n=48){for(let i=0;i<n;i++){let t=a+(b-a)*i/n,u=a+(b-a)*(i+1)/n;this.line([x+Math.cos(t)*r,y+Math.sin(t)*r],[x+Math.cos(u)*r,y+Math.sin(u)*r],w,col,z);}}
 ring(x,y,rx,ry,z,col,n=24,mat=0){for(let i=0;i<n;i++){let a=i*TAU/n,b=(i+1)*TAU/n;this.tri([x,y,z],[x+Math.cos(a)*rx,y+Math.sin(a)*ry,z],[x+Math.cos(b)*rx,y+Math.sin(b)*ry,z],col,mat,...(mat===4?[[0,0,1],[0,0,0],[0,0,0]]:[]));}}
 tube(a,b,ra,rb,col,n=7,mat=0){
 const d=norm(sub(b,a));if(Math.hypot(...d)<.1)return;const e=norm(cross(d,Math.abs(d[2])>.85?[0,1,0]:[0,0,1])),f=cross(d,e);
 let aa=[],bb=[],nn=[];const slope=(ra-rb)/(Math.hypot(...sub(b,a))||1);for(let i=0;i<n;i++){const v=add(mul(e,Math.cos(i*TAU/n)),mul(f,Math.sin(i*TAU/n)));aa.push(add(a,mul(v,ra)));bb.push(add(b,mul(v,rb)));nn.push(norm(add(v,mul(d,slope))));}
 for(let i=0;i<n;i++){const j=(i+1)%n;this.tri(aa[i],aa[j],bb[j],col,mat,nn[i],nn[j],nn[j]);this.tri(aa[i],bb[j],bb[i],col,mat,nn[i],nn[j],nn[i]);}
 for(let i=0;i<n;i++){const j=(i+1)%n;this.tri(a,aa[j],aa[i],col,mat,mul(d,-1),mul(d,-1),mul(d,-1));this.tri(b,bb[i],bb[j],col,mat,d,d,d);}
 }
 sphere(p,rx,ry,rz,col,lat=5,lon=9,mat=0,w=null){
 // Smooth world-space ellipsoid normals; w transforms local sphere axes for custom posture.
 const point=(i,j)=>{const a=-PI*.5+i*PI/lat,b=j*TAU/lon,u=[Math.cos(a)*Math.cos(b),Math.cos(a)*Math.sin(b),Math.sin(a)],q=[u[0]*rx,u[1]*ry,u[2]*rz];return [w?w(q):add(p,q),norm([u[0]/rx,u[1]/ry,u[2]/rz])];};
 for(let i=0;i<lat;i++)for(let j=0;j<lon;j++){let a=point(i,j),b=point(i,j+1),c=point(i+1,j+1),d=point(i+1,j);if(i!==0)this.tri(a[0],b[0],c[0],col,mat,a[1],b[1],c[1]);if(i!==lat-1)this.tri(a[0],c[0],d[0],col,mat,a[1],c[1],d[1]);}
 }
 loft(rings,col,mat=0,spans=null){
  // Shared vertex normals across every joint/rim, generated from both tangents.
  // This removes the independent flat cap seams between taper segments.
  const centers=rings.map(r=>mul(r.reduce((a,b)=>add(a,b),[0,0,0]),1/r.length));
  const radial=rings.map((r,k)=>r.map((v,i)=>{
   const n=r.length,around=sub(r[(i+1)%n],r[(i+n-1)%n]),along=sub(rings[Math.min(k+1,rings.length-1)][i],rings[Math.max(0,k-1)][i]),out=sub(v,centers[k]);
   let normal=norm(cross(around,along));if(normal.reduce((d,x,j)=>d+x*out[j],0)<0)normal=mul(normal,-1);
   return Math.hypot(...normal)>.1?normal:norm(out);
  }));
  for(let k=0;k<rings.length-1;k++)for(let i=0;i<rings[k].length;i++){
   const j=(i+1)%rings[k].length,a=rings[k][i],b=rings[k][j],c=rings[k+1][j],d=rings[k+1][i],na=radial[k][i],nb=radial[k][j],nc=radial[k+1][j],nd=radial[k+1][i],sp=spans?.[k]||[col,mat];
   this.tri(a,b,c,sp[0],sp[1],na,nb,nc);this.tri(a,c,d,sp[0],sp[1],na,nc,nd);
  }
  for(const k of [0,rings.length-1]){const ring=rings[k],sp=spans?.[k===0?0:k-1]||[col,mat],dir=norm(sub(centers[k===0?0:k],centers[k===0?1:k-1]));for(let i=1;i<ring.length-1;i++)this.tri(ring[0],ring[i],ring[i+1],sp[0],sp[1],dir,dir,dir);}
 }
 limb(points,radii,spans,n){
  // Parallel-transport the cross section along the joint chain; one outer surface, no hidden caps.
  const rings=[];let previous=null;
  for(let k=0;k<points.length;k++){
   const a=points[Math.max(0,k-1)],b=points[Math.min(points.length-1,k+1)],p=points[k],incoming=norm(sub(p,a)),outgoing=norm(sub(b,p));let d=norm(add(incoming,outgoing));
   if(Math.hypot(...d)<.1)d=Math.hypot(...outgoing)>.1?outgoing:incoming;
   let e=previous?sub(previous,mul(d,previous.reduce((v,x,i)=>v+x*d[i],0))):cross(d,Math.abs(d[2])>.85?[0,1,0]:[0,0,1]);
   if(Math.hypot(...e)<.1)e=cross(d,Math.abs(d[2])>.85?[0,1,0]:[0,0,1]);e=norm(e);previous=e;const f=cross(d,e);
   rings.push(Array.from({length:n},(_,i)=>add(p,add(mul(e,Math.cos(i*TAU/n)*radii[k]),mul(f,Math.sin(i*TAU/n)*radii[k])))));
  }
  this.loft(rings,spans[0][0],spans[0][1],spans);
 }
 view(){return this.a.subarray(0,this.n);}
}
const VERT=`#version 300 es
precision highp float;
layout(location=0) in vec3 pos;layout(location=1) in vec3 normal;layout(location=2) in vec3 rgb;layout(location=3) in float mat;
uniform vec3 eye;uniform vec4 opt;uniform vec4 screen;uniform vec4 shift;uniform float sideline;
out vec3 p;out vec3 n;out vec3 c;flat out float m;
void main(){
 float dy=mix(eye.y-pos.y,eye.x-pos.x,sideline),dz=eye.z-pos.z;float depth=dy*opt.x+dz*opt.y;
 float px=screen.x*depth+mix(pos.x-eye.x,pos.y-eye.y,sideline)*opt.z;
 float py=screen.y*depth-(dy*opt.y-dz*opt.x)*opt.z;
 px=(px-shift.x*depth)*opt.w+shift.x*depth;
 py=(py-shift.y*depth)*opt.w+(shift.y+shift.z)*depth;
 gl_Position=vec4(2.*px/screen.z-depth,depth-2.*py/screen.w,1.00125*depth-.200125,depth);
 p=pos;n=normal;c=rgb;m=mat;
}`;
const FRAG=`#version 300 es
precision highp float;
in vec3 p;in vec3 n;in vec3 c;flat in float m;uniform vec3 eye;
out vec4 outColor;
float h(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
void main(){
 if(m>3.5&&m<4.5){outColor=vec4(c,.48*smoothstep(0.,.8,n.z));return;}
 vec3 base=c;vec3 N=normalize(n),L=normalize(vec3(-.48,.38,1.)),V=normalize(eye-p);
 float rough=0.28, diffuse=max(dot(N,L),0.);float fill=max(dot(N,normalize(vec3(.56,-.44,.72))),0.);
 if(m>0.5&&m<1.5){float row=floor(p.x/.30),x=fract(p.x/.30),y=fract((p.y+row*.71)/2.15);float aa=max(.02,fwidth(p.x)/.3),ab=max(.008,fwidth(p.y)/2.15);float seam=smoothstep(0.,aa,min(x,1.-x))*smoothstep(0.,ab,min(y,1.-y));float grain=.018*sin(p.x*82.+sin(p.y*8.))*clamp(1.-fwidth(p.x)*25.,0.,1.);base*=.86+.18*h(vec2(row,floor((p.y+row*.71)/2.15)))+grain;base*=.88+.12*mix(seam,1.,clamp(aa*.65,0.,1.));rough=.19;}
 if(m>1.5&&m<2.5){float stripe=mod(floor(p.y/7.),2.);float tread=.025*sin(p.x*4.+.55*sin(p.y*2.));base*=.91+.16*stripe+tread+.09*(h(floor(p.xy*6.))-.5)*clamp(1.-length(fwidth(p.xy))*5.,0.,1.);rough=.82;}
 if(m>2.5&&m<3.5){base*=.82+.18*clamp(dot(N,V),0.,1.);rough=.36;}
 if(m>6.5&&m<7.5)rough=.82;else if(m>7.5&&m<8.5)rough=.65;else if(m>8.5)rough=.72;
 float spec=pow(max(dot(normalize(L+V),N),0.),mix(54.,7.,rough))*(1.-rough)*.15;
 vec3 lit=base*(.43+.47*diffuse+.13*fill)+vec3(spec);
 if(m>3.5&&m<4.5)lit=base;
 if(m>4.5&&m<5.5)lit=base*(.95+.05*diffuse);
 if(m>5.5&&m<6.5)lit=base*1.18+vec3(.035);
 float fog=clamp(length(eye-p)/190.,0.,.20);outColor=vec4(mix(lit,vec3(.15,.19,.22),fog*.4),1.);
}`;
function visible(cam,b){
 let loX=Infinity,loY=Infinity,hiX=-Infinity,hiY=-Infinity,front=0,behind=0;
 for(const x of [b[0],b[3]])for(const y of [b[1],b[4]])for(const z of [b[2],b[5]]){const q=cam.at(x,y,z);if(q[2]<=0){behind++;continue;}front++;loX=Math.min(loX,q[0]);hiX=Math.max(hiX,q[0]);loY=Math.min(loY,q[1]);hiY=Math.max(hiY,q[1]);}
 if(!front)return false;if(behind)return true;const c=cam.c;return hiX>=-12&&hiY>=-12&&loX<=c.w+12&&loY<=c.h+12;
}
let renderer=null,unavailable=false,activeLayer=null,threeFailed=false;
function makeRenderer(){
 const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2',{alpha:false,antialias:true,depth:true,preserveDrawingBuffer:false,powerPreference:'high-performance'});
 if(!gl||typeof gl.createVertexArray!=='function')throw Error('WebGL2 unavailable');
 const shader=(kind,src)=>{const s=gl.createShader(kind);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
 const program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,VERT));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,FRAG));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 const U=Object.fromEntries(['eye','opt','screen','shift','sideline'].map(s=>[s,gl.getUniformLocation(program,s)]));
 const make=()=>{const vao=gl.createVertexArray(),buffer=gl.createBuffer();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);for(const [i,n,o] of [[0,3,0],[1,3,12],[2,3,24],[3,1,36]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,40,o);}return{vao,buffer};};
 const stat=make(),dyn=make();let key='',staticN=0,capacity=0,lost=false;
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;canvas.hidden=true;canvas.remove();renderer=null;});canvas.addEventListener('webglcontextrestored',()=>{renderer=null;});
 function draw(cam,staticKey,staticMesh,dynamic,dpr){
  if(lost||gl.isContextLost())throw Error('context lost');
  const c=cam.c,w=Math.max(1,Math.round(c.w*dpr)),h=Math.max(1,Math.round(c.h*dpr));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  gl.viewport(0,0,w,h);gl.clearColor(.11,.14,.17,1);gl.clearDepth(1);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.disable(gl.CULL_FACE);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.useProgram(program);gl.uniform3f(U.eye,c.ex,c.ey,c.ez);gl.uniform1f(U.sideline,c.side?1:0);gl.uniform4f(U.opt,c.cos,c.sin,c.f,c.zoom??1);gl.uniform4f(U.screen,c.cx,c.cy,c.w,c.h);gl.uniform4f(U.shift,c.zx??0,c.zy??0,c.shake??0,0);
  gl.bindVertexArray(stat.vao);if(key!==staticKey){gl.bindBuffer(gl.ARRAY_BUFFER,stat.buffer);gl.bufferData(gl.ARRAY_BUFFER,staticMesh.view(),gl.STATIC_DRAW);staticN=staticMesh.n/10;key=staticKey;}let prev=0,drawn=0;for(const gr of staticMesh.groups){if(gr.first>prev){gl.drawArrays(gl.TRIANGLES,prev,gr.first-prev);drawn+=gr.first-prev;}if(visible(cam,gr.bounds)){gl.drawArrays(gl.TRIANGLES,gr.first,gr.count);drawn+=gr.count;}prev=gr.first+gr.count;}if(prev<staticN){gl.drawArrays(gl.TRIANGLES,prev,staticN-prev);drawn+=staticN-prev;}
  gl.bindVertexArray(dyn.vao);gl.bindBuffer(gl.ARRAY_BUFFER,dyn.buffer);const bytes=dynamic.n*4;if(bytes>capacity){capacity=Math.max(bytes*2,65536);gl.bufferData(gl.ARRAY_BUFFER,capacity,gl.DYNAMIC_DRAW);}gl.bufferSubData(gl.ARRAY_BUFFER,0,dynamic.view());gl.drawArrays(gl.TRIANGLES,0,dynamic.n/10);return {canvas,triangles:(drawn+dynamic.n/10)/3};
 }
 return {draw,canvas};
}
const getRenderer=()=>{if(unavailable)return null;if(!renderer){try{renderer=makeRenderer();}catch{unavailable=true;return null;}}return renderer;};
function courtStatic(M,T,cols){
 const W=T.halfWidth,L=14,A=T.length>14?T.length:L+7,full=T.length>14,white='#fdf9ed',dark=C(cols[0],.55);
 M.floor(-45,-35,90,A+70,-.10,'#1a2330');M.floor(W+1.5,-2,10.5,A+4,-.085,'#303d4a');M.line([W+3,-2],[W+3,A+2],.085,'#586979',-.07);M.line([W+6,-2],[W+6,A+2],.035,'#465665',-.07);M.floor(-W-1.6,-1.6,2*W+3.2,A+3.2,-.04,dark);M.floor(-W,0,2*W,A,0,'#d9ad71',1);
 for(const x of [-W,W]){M.line([x,0],[x,A],.07,white);M.floor(x<0?x-1.5:x+.10,-.8,1.4,A+1.6,.001,C(cols[0],.60));for(let y=3;y<A;y+=7)M.line([x+(x<0?-.65:.65),y],[x+(x<0?-.22:.22),y],.055,white);}M.line([-W,0],[W,0],.08,white);if(full)M.line([-W,A],[W,A],.08,white);
 M.line([-W,L],[W,L],.07,white);M.arc(0,L,1.8,0,TAU,.07,white);
 const paintEnd=end=>{
   const Y=y=>end?A-y:y,P=p=>[p[0],Y(p[1]),p[2]||0],line=(a,b,w=.06)=>M.line(P(a),P(b),w,white),
    tube=(a,b,r,rr,col,n)=>M.tube(P(a),P(b),r,rr,col,n),box=(x,y,z,w,l,h,col,mat)=>M.box(x,end?A-y-l:y,z,w,l,h,col,mat),
    arc=(x,y,r,a,b,w)=>{for(let i=0;i<48;i++){let q=a+(b-a)*i/48,v=a+(b-a)*(i+1)/48;line([x+Math.cos(q)*r,y+Math.sin(q)*r],[x+Math.cos(v)*r,y+Math.sin(v)*r],w);}};
   M.floor(-2.45,end?A-5.8:0,4.9,5.8,.009,cols[0]);for(const x of [-2.45,2.45])line([x,0],[x,5.8]);line([-2.45,5.8],[2.45,5.8]);arc(0,5.8,1.8,0,PI,.06);
   arc(0,T.hoopY,1.25,0,PI,.05);const from=Math.asin(Math.sqrt(T.arc**2-T.corner**2)/T.arc),a=T.hoopY+Math.sin(from)*T.arc;line([T.corner,0],[T.corner,a],.08);line([-T.corner,0],[-T.corner,a],.08);arc(0,T.hoopY,T.arc,from,PI-from,.08);
   box(-.64,-1.65,0,1.28,1.5,.35,'#131b25');box(-.35,-1.25,.24,.70,.67,1.55,cols[end]||cols[0]);box(-.25,-1.15,1.79,.50,.47,.55,'#9ba7b0');box(-.36,-1.27,.48,.72,.69,.10,'#e6eaee');tube([0,-1.05,2.35],[0,T.hoopY-.38,3.48],.11,.09,'#75879a');
   const B=T.hoopY-.38;
   if(end&&full){ // rear view: keep clear glass transparent so the near basket cannot hide the ball/runners.
     for(const x of [-.92,.88])box(x,B-.04,2.9,.04,.06,1.07,'#bed3dc');
     for(const z of [2.9,3.93])box(-.92,B-.04,z,1.84,.06,.04,'#bed3dc');
   }else box(-.92,B-.04,2.9,1.84,.06,1.07,'#a9c4ce',3);

   for(const x of [-.3,.3])tube([x,B+.01,3.08],[x,B+.01,3.53],.018,.018,'#dd461e');for(const z of [3.08,3.53])tube([-.3,B+.01,z],[.3,B+.01,z],.018,.018,'#dd461e');
   for(let i=0;i<24;i++){let a=i*TAU/24,b=(i+1)*TAU/24;tube([Math.cos(a)*.23,T.hoopY+Math.sin(a)*.23,T.rimH],[Math.cos(b)*.23,T.hoopY+Math.sin(b)*.23,T.rimH],.016,.016,'#ec5721',5);}
   for(let i=0;i<12;i++){let a=i*TAU/12,b=a+TAU/12,mid=a+TAU/24;for(const dir of [-1,1]){let v=a+dir*TAU/24;tube([Math.cos(a)*.23,T.hoopY+Math.sin(a)*.23,T.rimH],[Math.cos(v)*.18,T.hoopY+Math.sin(v)*.18,T.rimH-.22],.008,.008,'#e8ece9',4);tube([Math.cos(v)*.18,T.hoopY+Math.sin(v)*.18,T.rimH-.22],[Math.cos(a+dir*TAU/12)*.135,T.hoopY+Math.sin(a+dir*TAU/12)*.135,T.rimH-.44],.007,.007,'#e8ece9',4);}tube([Math.cos(mid)*.18,T.hoopY+Math.sin(mid)*.18,T.rimH-.22],[Math.cos(mid+TAU/12)*.18,T.hoopY+Math.sin(mid+TAU/12)*.18,T.rimH-.22],.005,.005,'#f1f3ed',3);tube([Math.cos(a)*.135,T.hoopY+Math.sin(a)*.135,T.rimH-.44],[Math.cos(b)*.135,T.hoopY+Math.sin(b)*.135,T.rimH-.44],.007,.007,'#eee',3);}
   box(-.43,B,4.04,.86,.1,.55,'#111720');
   for(let i=-5;i<=4;i++)box(i*6.4,-2.65,0,6.1,.18,.86,i%2?(cols[end]||cols[0]):dark,5);
   crowdEnd(M,Y(-3.5),end?1:-1,cols,8,69);
   // Mid-bowl suite fascia and second seating tier beyond the lower terraces.
   const sy=Y(-11.2),sign=end?1:-1;
   M.box(-38,Math.min(sy,sy+sign*1.4),4.32,76,1.4,1.05,'#1f2a37');
   M.box(-38,sy-.09,5.10,76,.18,.13,'#7591a5',6);
   for(let j=-9;j<9;j++){M.box(j*4.15,sy-.2,4.62,3.8,.38,.26,j%4===0?cols[end]||cols[0]:'#263f55',6);M.box(j*4.15+.1,sy-.16,5.35,3.55,.30,.36,'#657d8b',3);}
   for(let r=0;r<4;r++){const y=sy+sign*(2.1+r*1.0),z=5.75+r*.66;M.box(-38,y-.48,0,76,.97,z,'#33414d');M.box(-38,y-.45,z,76,.085,.06,'#90a0ae');}
   for(let j=-8;j<=8;j++){M.box(j*4.4,sy-.18,7.8,.13,.36,1.2,'#556a7d');M.box(j*4.4-.55,sy-.2,8.8,1.10,.40,.18,'#e3f1f4',6);}
 };
 paintEnd(0);if(full)paintEnd(1);for(const side of [-1])for(let r=0;r<6;r++){
    const x=side*(9.1+r*.86),z=.55+r*.62;M.box(x-.43,-2,0,.86,A+4,z,'#263747');M.box(x-.43,-2,z,.11,A+4,.055,'#738296');
    for(let t=0;t<A+3;t+=5){const y0=t-1.5;M.group([x-.5,y0-.5,z,x+.5,y0+5,z+.9],()=>{for(let j=0;j<5;j++){const y=y0+j*.94;const c=[cols[0],cols[1]||cols[0],'#586674','#b9b4a8','#788691'][((Math.floor(y*3)+r*2+j)%5+5)%5];M.box(x-.30,y-.31,z,.12,.62,.62,'#536375');M.sphere([x,y,z+.30],.24,.25,.32,c,3,6);M.sphere([x,y,z+.64],.12,.13,.15,['#be9c86','#a97e60','#845d49'][(j+r)%3],3,6);}});}
 }
}
function crowdEnd(M,start,sign,cols,rows,people){
 const palette=['#e4e5e8','#4b5868','#b3a291','#414e60','#77808f',cols[0],cols[1]||cols[0]];
 for(let r=0;r<rows;r++){const y=start+sign*r*.9,z=.5+r*.53;M.box(-38,y-.45,0,76,.94,z,'#313d49');M.box(-38,y-.45,z,76,.10,.05,'#748293');
 for(let j=0;j<people;j+=9){const x0=-35+j*70/(people-1)-.5,x1=-35+Math.min(people-1,j+8)*70/(people-1)+1;M.group([x0,y-.5,z,x1,y+.45,z+.85],()=>{for(let i=j;i<Math.min(people,j+9);i++){const x=-35+i*70/(people-1)+(r%2)*.25;if(i%12===11||(i*11+r*7)%19===0)continue;const c=palette[(i*17+r*13)%palette.length];if(r<3){M.box(x-.28,y-.30,z,.56,.12,.6,'#455562');M.sphere([x,y,z+.25],.24,.18,.28,c,3,6);}else M.box(x-.24,y-.16,z,.48,.25,.38,c);M.sphere([x,y,z+.53],.14,.12,.15,['#d6aa89','#b08262','#805837'][(i+r)%3],r<3?3:2,5);}});}}
}
function footballStatic(M,P,cols){
 const W=P.halfWidth,L=105,white='#f4f6ed';M.floor(-60,-15,120,135,-.12,'#26362c');M.floor(-W-4,-5,2*W+8,L+10,0,'#47844b',2);
 const line=(a,b)=>M.line(a,b,.115,white);
 line([-W,0],[W,0]);line([-W,L],[W,L]);line([-W,0],[-W,L]);line([W,0],[W,L]);line([-W,L/2],[W,L/2]);M.arc(0,L/2,P.circle,0,TAU,.11,white);M.ring(0,L/2,.12,.12,.02,white);
 for(const t of [0,1]){const y=d=>t?L-d:d;
 for(const [w,d] of [[P.boxHalf,P.boxDepth],[P.sixHalf,P.sixDepth]]){line([-w,y(0)],[-w,y(d)]);line([w,y(0)],[w,y(d)]);line([-w,y(d)],[w,y(d)]);}M.ring(0,y(P.spot),.12,.12,.02,white);
 const a=Math.asin((P.boxDepth-P.spot)/P.circle);M.arc(0,y(P.spot),P.circle,t?-PI+a:a,t?-a:PI-a,.11,white);
 const back=(t?1:-1)*1.9,G=P.goalHalf,H=P.goalH,z=y(0);
 M.tube([-G,z,0],[-G,z,H],.065,.065,white);M.tube([G,z,0],[G,z,H],.065,.065,white);M.tube([-G,z,H],[G,z,H],.065,.065,white);
 for(let i=0;i<=18;i++){let x=-G+2*G*i/18;M.tube([x,z,H],[x,z+back*.55,H],.012,.012,white,3);M.tube([x,z+back*.55,H],[x,z+back,0],.012,.012,white,3);}
 for(let i=1;i<=9;i++){let k=i/9,d=back*(.55+.45*k);M.tube([-G,z+d,H*(1-k)],[G,z+d,H*(1-k)],.008,.008,white,3);for(const x of [-G,G])M.tube([x,z,H*(1-k)],[x,z+d,H*(1-k)],.008,.008,white,3);}
 for(let i=1;i<5;i++){const d=back*.55*i/5;M.tube([-G,z+d,H],[G,z+d,H],.009,.009,white,3);}
 for(const x of [-G,G]){M.tube([x,z,0],[x,z+back,0],.035,.035,'#e2e8df',5);M.tube([x,z+back,0],[x,z+back*.55,H],.035,.035,'#c4d5cf',5);for(let k=1;k<5;k++){const d=back*.55*k/5;M.tube([x,z+d,0],[x,z+d,H],.008,.008,white,3);}}
 M.tube([-G,z+back,0],[G,z+back,0],.025,.025,'#e2e8df',5);
 for(const x of [-W,W]){M.tube([x,z,0],[x,z,1.45],.032,.032,white,5);M.tri([x,z,1.45],[x-Math.sign(x)*.5,z,1.22],[x,z,.99],'#ee6222',5);}
 const sy=z+back*3.7,sg=t?1:-1;crowdEnd(M,sy,sg,cols,9,52);
 const wall=sy+sg*8.6;M.box(-40,wall-.35,5.2,80,.7,1.3,'#303d46');M.box(-40,wall-.42,5.75,80,.12,.38,C(cols[t],.82),6);
 for(let i=-7;i<=7;i++){const x=i*5.45;M.box(x-.12,wall-.45,6.5,.24,.8,3.5,'#788c95');M.box(x-2,wall-.36,9.8,4,.68,.32,'#344752');M.box(x-1.72,wall-.55,9.65,3.44,.3,.22,'#e5f3ee',6);}
 for(let r=0;r<4;r++){const y=wall+sg*(1.1+r*.95),zz=6.7+r*.66;M.box(-40,y-.44,0,80,.91,zz,'#3a4852');M.box(-40,y-.44,zz,80,.09,.09,'#7c929d');}
 }
 for(const x of [-1]){M.floor(Math.min(x*(W+4),x*(W+5.4)),-5,1.4,L+10,0,'#717d6f');for(let y=-5;y<L+5;y+=8)M.box(x>0?W+5.6:-W-5.85,y,.02,.24,7.8,.94,y%2?cols[0]:cols[1],5);
  for(const yy of [L/2-13,L/2+3]){let xx=x>0?W+2.6:-W-4.2;M.box(xx,yy,0,1.55,10,.28,'#25363e');M.box(xx,yy,1.8,1.55,10,.15,'#708c99',3);M.box(xx,yy,.28,.10,10,1.52,'#657d84',3);for(let z=0;z<10;z+=2)M.box(xx,yy+z,.28,1.15,.08,1.52,'#5c737f');}
  for(let r=0;r<8;r++){const xx=x*(W+6.5+r*.9),z=.6+r*.58;M.box(xx-.48,-7,0,.96,L+14,z,'#293642');for(let j=0;j<80;j+=10){M.group([xx-.5,-5+j*1.4-.5,z,xx+.5,-5+Math.min(79,j+9)*1.4+.5,z+.8],()=>{for(let i=j;i<Math.min(80,j+10);i++){if((i+r*3)%17===0)continue;let y=-5+i*1.4;M.box(xx-.18,y-.25,z,.33,.5,.38,(i+r)%4?cols[0]:cols[1]);M.sphere([xx,y,z+.54],.13,.12,.15,(i+r)%3===0?'#bf926e':'#a77756',2,5);}});}}
 }
}
const digitMask=[0x3f,0x06,0x5b,0x4f,0x66,0x6d,0x7d,0x07,0x7f,0x6f];
const digitSeg=[[-.026,.061,.026,.061],[.026,.061,.026,0],[.026,0,.026,-.061],[-.026,-.061,.026,-.061],[-.026,0,-.026,-.061],[-.026,.061,-.026,0],[-.026,0,.026,0]];
function jerseyNo(M,a,R,kit){
 const n=String(a.no);if(!/^\d{1,2}$/.test(n))return;
 const {H,at,lean,hipZ,sh}=R,center=hipZ+(sh-hipZ)*.53;
 for(const face of [-1,1])for(let i=0;i<n.length;i++){const dx=(i-(n.length-1)/2)*.067;
  for(let j=0;j<7;j++)if(digitMask[+n[i]]&(1<<j)){const [x0,z0,x1,z1]=digitSeg[j],dx2=x1-x0,dz=z1-z0,l=Math.hypot(dx2,dz),w=.0055,ox=-dz/l*w,oz=dx2/l*w;
    const q=(x,z)=>at(-(dx+x)*face*H,lean*.65+face*.073*H,center+z*H);
    M.quad(q(x0+ox,z0+oz),q(x0-ox,z0-oz),q(x1-ox,z1-oz),q(x1+ox,z1+oz),kit.ink,5);
  }
 }
}
export function rigGeometry(M,cam,a,o,kit,opts){
 const R=buildRig(a,o,cam.c.size,{...opts,width:kit.width}),{H,at,legs,arms,hipZ,lean,sh,headAt,football,broad}=R;
 const visible=cam.at(a.x,a.y,0),big=H*visible[2]>65,n=H*visible[2]>190?12:big?10:6;
 const cloth=(c)=>[c,7],skin=[kit.skin,8],shoe=[kit.shoe,9],sock=cloth(kit.sock||'#eeeeec');
 const tube=(a,b,r,s,c,m=7)=>M.tube(a,b,r*H,s*H,c,n,m),scale=x=>x.map(r=>r*H);
 for(const l of legs){
  if(football){
    const hem=mix(l.hip,l.knee,.54),skinStart=mix(l.hip,l.knee,.59),sockStart=mix(l.knee,l.foot,.045),sockLip=mix(l.knee,l.foot,.11),calf=mix(l.knee,l.foot,.32);
    M.limb([l.hip,hem,skinStart,l.knee,sockStart,sockLip,calf,l.foot],scale([.061*broad,.055*broad,.047,.035,.035,.040,.042,.025]),[cloth(kit.short),skin,skin,skin,cloth(kit.trim||kit.sock||'#eee'),sock,sock],n);
    M.limb([l.foot,mix(l.foot,l.toe,.28),mix(l.foot,l.toe,.86),l.toe],scale([.024,.033,.027,.016]),[shoe,shoe,[C(kit.shoe,.72),9]],n);
    // Low profile football boots have a thin dark outsole; studs are tiny geometry only at near LOD.
    const sole=p=>add(p,[0,0,-.012*H]),ink=C(kit.shoe,.40);
    if(H*visible[2]>225){M.tube(sole(mix(l.foot,l.toe,.08)),sole(mix(l.foot,l.toe,.92)),.022*H,.018*H,ink,6,9);
    for(const f of [.18,.64,.86]){const p=sole(mix(l.foot,l.toe,f));M.sphere(add(p,[0,0,-.009*H]),.008*H,.008*H,.009*H,ink,2,4,9);}}
  }else{
    const hem=mix(l.hip,l.knee,.68),skinStart=mix(l.hip,l.knee,.73),sockT=.68,sockStart=mix(l.knee,l.foot,sockT),sockLip=mix(l.knee,l.foot,Math.min(.94,sockT+.055));
    M.limb([l.hip,mix(l.hip,l.knee,.62),hem,skinStart,l.knee,sockStart,sockLip,l.foot],scale([.058*broad,.054*broad,.052*broad,.043,.036,.033,.036,.026]),[cloth(kit.short),cloth(C(kit.short,.97)),skin,skin,skin,cloth(C(kit.sock||'#eeeeec',.96)),sock],n);
    M.limb([l.foot,mix(l.foot,l.toe,.30),mix(l.foot,l.toe,.86),l.toe],scale([.027,.043,.035,.023]),[shoe,shoe,[C(kit.shoe,.94),9]],n);
  }
 }
 for(const arm of arms){
  const e=mix(arm.S,arm.elbow,football?.51:.08),sleeveEnd=mix(arm.S,arm.elbow,football?.56:.14),root=mix(arm.S,at(0,lean,sh-.024*H),.27);
  if(football)M.limb([root,arm.S,mix(arm.S,arm.elbow,.43),e,sleeveEnd,arm.elbow,arm.t],scale([.043*broad,.047*broad,.044*broad,.040*broad,.038,.029,.023]),[cloth(kit.main),cloth(kit.main),cloth(C(kit.main,.96)),cloth(kit.trim||kit.main),skin,skin],n);
  else M.limb([root,arm.S,e,sleeveEnd,arm.elbow,arm.t],scale([.039*broad,.042*broad,.047*broad,.044*broad,.029,.023]),[skin,skin,skin,skin,skin],n);
  const hr=(kit.glove?.036:.026)*H;M.sphere(arm.t,hr*.92,hr*.86,hr*1.10,kit.glove||kit.skin,big?4:3,n,kit.glove?9:8);
 }
 const proportions=football?[[.074,.048,0,hipZ],[.084,.053,lean*.48,hipZ+(sh-hipZ)*.30],[.107,.061,lean*.78,hipZ+(sh-hipZ)*.72],[.101,.054,lean*.93,sh-.024*H],[.084,.042,lean,sh],[.056,.035,lean,sh+.008*H]]:[[.078,.047,0,hipZ],[.091,.057,lean*.48,hipZ+(sh-hipZ)*.30],[.115,.066,lean*.78,hipZ+(sh-hipZ)*.72],[.108,.057,lean*.93,sh-.024*H],[.088,.044,lean,sh],[.058,.035,lean,sh+.008*H]];
 const rings=proportions.map(([r,f,c,z])=>Array.from({length:n},(_,i)=>at(Math.cos(i*TAU/n)*r*H*broad,c+Math.sin(i*TAU/n)*f*H,z)).reverse());M.loft(rings,kit.main,7);if(H*visible[2]>31)jerseyNo(M,a,R,kit);
 if(football&&big){const z=sh-.065*H,crest=(x,y)=>at((-0.043+x)*H*broad,lean*.88+.061*H,z+y*H);M.quad(crest(-.015,.015),crest(.015,.015),crest(.013,-.009),crest(-.013,-.009),kit.trim||kit.ink,7);M.tri(crest(-.013,-.009),crest(.013,-.009),crest(0,-.025),kit.trim||kit.ink,7);}
 tube(at(0,lean,sh),at(0,lean,sh+.016*H),.058,.05,kit.trim||kit.main);tube(at(0,lean,sh),headAt,.037,.043,kit.skin,8);M.sphere(headAt,(football?.061:.067)*H,(football?.059:.061)*H,.082*H,kit.skin,big?7:4,n,8);
 const hair=kit.style||'unknown';
 if(hair!=='shaved'){
   const tall=['afro','curl'].includes(hair)?.066:['buzz','fade'].includes(hair)?.027:.041;
   M.sphere(add(headAt,[0,0,.045*H]),(hair==='afro'?.085:.071)*H,.064*H,tall*H,kit.hair,4,n);
   const {F,R:side}=R;const offset=(r,f,z)=>add(headAt,[side[0]*r*H+F[0]*f*H,side[1]*r*H+F[1]*f*H,z*H]);
   if(['afro','curl'].includes(hair)&&big)for(let i=0;i<5;i++)M.sphere(offset(Math.cos(i*TAU/5)*.043,Math.sin(i*TAU/5)*.039,.072),.024*H,.025*H,.025*H,kit.hair,3,5);
   if(['loc','braid','long','tie'].includes(hair)){for(const sign of [-1,1])for(let j=0;j<(hair==='braid'?3:2);j++)M.tube(offset(sign*(.05+j*.008),-.026,.048),offset(sign*(.071+j*.008),-.041,hair==='long'?-.065:-.015),.009*H,.007*H,kit.hair,5);if(hair==='tie')M.sphere(offset(0,-.07,.052),.026*H,.03*H,.029*H,kit.hair,3,6);}
   if(hair==='sweep')M.sphere(offset(.022,.006,.073),.054*H,.045*H,.025*H,kit.hair,4,n);
 }
 if(big&&kit.beard&&!['none','unknown'].includes(kit.beard)){const F=R.F;M.sphere(add(headAt,[F[0]*.048*H,F[1]*.048*H,-.050*H]),(kit.beard==='full'?.047:.032)*H,.025*H,(kit.beard==='mustache'?.009:.021)*H,kit.beardInk||kit.hair,3,6);}

 if(big){const {F,R:side}=R;for(const sign of [-1,1]){const eye=add(headAt,[F[0]*.057*H+side[0]*sign*.024*H,F[1]*.057*H+side[1]*sign*.024*H,.013*H]);M.sphere(eye,.0065*H,.0065*H,.0065*H,'#201c19',2,4);}const nose=add(headAt,[F[0]*.064*H,F[1]*.064*H,-.005*H]);M.sphere(nose,.011*H,.011*H,.016*H,kit.skin,2,4);}
 if(kit.band)M.tube(at(0,lean+.02*H,.938*H),at(0,lean+.02*H,.962*H),.069*H,.069*H,kit.band,n);
 // Visible neck collar and colored side seam; true geometry and consistent with team kit.
 for(const ss of [-1,1])tube(at(ss*.078*H*broad,-.044*H,hipZ),at(ss*.10*H*broad,lean-.047*H,sh-.055*H),.0055,.0055,kit.trim||kit.main);
 return R;
}
function shadow(M,a,r,lift=0){const k=1+lift*.2;M.ring(a.x+lift*.09,a.y-lift*.08,r*k,r*.55*k,.025,'#181a1e',16,4);}
export function renderBudget(state,ms,gap,diagnostic=false){
 let {scale,slow,failed}=state;slow=(ms>36||(gap>60&&gap<250))?slow+1:Math.max(0,slow-1);
 if(slow>=8){if(scale>.66){scale=Math.max(.66,scale*.82);slow=0;}else if(!diagnostic){failed=true;slow=0;}else slow=0;}
 return {scale,slow,failed};
}
export function createGpuWorld(sport,T,colors){
 let stat=null, key=sport+JSON.stringify([T,colors]),dyn=new Mesh(),failed=false,preferCustom=false,scale=1,slow=0,lastAt=0;const q=typeof location==='undefined'?null:new URLSearchParams(location.search),debugKeep=q?.has('debug')&&q.get('gpu')==='keep';
 function render(g,cam,players,ball,ballSpin,clock,arenaEnd=0){
  if(cam.c.quality!=='high'||failed){if(g.canvas?.dataset){g.canvas.dataset.renderer='canvas2d';if(cam.c.quality==='high'&&failed)g.canvas.dataset.rendererFallback=g.canvas.dataset.rendererFallback||'unavailable';else delete g.canvas.dataset.rendererFallback;delete g.canvas.dataset.renderTriangles;}if(renderer?.canvas)renderer.canvas.hidden=true;if(activeLayer)activeLayer.hidden=true;if(g.canvas?.dataset){delete g.canvas.dataset.renderBackend;delete g.canvas.dataset.threeRevision;}return false;}
  try{
    const start=performance.now(),gap=lastAt?start-lastAt:0;lastAt=start;let R=!threeFailed&&!preferCustom?sharedThree():null;if(!R)R=getRenderer();if(!R)throw Error('WebGL2 unavailable');
    if(!stat){stat=new Mesh();if(sport==='five')courtStatic(stat,T,colors);else footballStatic(stat,T,colors);}
    dyn.clear();
    for(const e of players){const {a,o,kit,opts}=e;shadow(dyn,a,.29*cam.c.size,o.lift);rigGeometry(dyn,cam,a,o,kit,opts);}
    shadow(dyn,ball,.11*cam.c.size,ball.z||0);
    const z=ball.z+(sport==='eleven'?.11:0),r=(sport==='five'?.13:.11)*cam.c.size;dyn.sphere([ball.x,ball.y,z],r,r,r,sport==='five'?'#e87b28':'#f7f9f8',7,14,3);
    // Real ball seam / soccer panels on sphere surface.
    for(let i=0;i<16;i++){let a=i*TAU/16+ballSpin,b=(i+1)*TAU/16+ballSpin;if(sport==='five'){dyn.tube([ball.x+r*Math.cos(a),ball.y+r*Math.sin(a),z],[ball.x+r*Math.cos(b),ball.y+r*Math.sin(b),z],r*.035,r*.035,'#63351f',3);dyn.tube([ball.x+r*Math.cos(a),ball.y,z+r*Math.sin(a)],[ball.x+r*Math.cos(b),ball.y,z+r*Math.sin(b)],r*.032,r*.032,'#63351f',3);}else if(i%4===0){const x=ball.x+Math.cos(a)*r*.82,y=ball.y+Math.sin(a)*r*.82;dyn.sphere([x,y,z+r*.34],r*.23,r*.23,r*.13,'#283039',3,5);}}
    const c=cam.c,dpr=Math.min(1.5,(g.canvas?.width||c.w)/c.w||1)*scale;let res;try{res=R.draw(cam,key,stat,dyn,dpr);}catch(e){if(R===renderer)throw e;threeFailed=true;R.canvas.remove();R=getRenderer();if(!R)throw e;res=R.draw(cam,key,stat,dyn,dpr);}
    if(g.canvas?.before){
      // DOM compositing: avoid a GPU->CPU readback on every frame. Replay takes the real two layers
      // together only on its scheduled 8 fps capture.
      const screen=res.canvas;if(activeLayer!==screen){activeLayer?.remove();activeLayer=screen;}if(!screen.isConnected){screen.id='live3d';screen.setAttribute('aria-hidden','true');screen.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';g.canvas.before(screen);}
      screen.hidden=false;g.clearRect(0,0,c.w,c.h);
    }else g.drawImage(res.canvas,0,0,c.w,c.h);
    if(g.canvas?.dataset){g.canvas.dataset.renderer='webgl2';g.canvas.dataset.renderBackend=res.backend||'custom-webgl2';if(res.revision)g.canvas.dataset.threeRevision=res.revision;else delete g.canvas.dataset.threeRevision;g.canvas.dataset.renderTriangles=String(Math.round(res.triangles));g.canvas.dataset.renderScale=String(scale);delete g.canvas.dataset.rendererFallback;}
    // The shot clock's live numeral remains a 2D overlay on its physical box.
    if(sport==='five'&&clock!=null){const q=cam.at(0,arenaEnd?T.length-(T.hoopY-.38):T.hoopY-.38,4.33);g.fillStyle=clock<3?'#ff7749':'#ffd27a';g.font=`${q[2]*.48}px BHS,sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillText(Math.ceil(clock),q[0],q[1]);}
    // High is optional; lower just this 3D layer's raster resolution if the software
    // renderer is consistently missing the budget. The debug flag keeps 3D active for diagnostic captures.
    const ms=performance.now()-start;
    ({scale,slow,failed}=renderBudget({scale,slow,failed},ms,gap,debugKeep));if(failed&&res.revision){preferCustom=true;failed=false;scale=.82;slow=0;if(g.canvas?.dataset)g.canvas.dataset.rendererFallback='three-performance';}
    else if(failed&&g.canvas?.dataset)g.canvas.dataset.rendererFallback='performance';
    return true;
  }catch(e){failed=true;if(renderer?.canvas)renderer.canvas.hidden=true;if(activeLayer)activeLayer.hidden=true;if(g.canvas?.dataset){delete g.canvas.dataset.renderBackend;delete g.canvas.dataset.threeRevision;g.canvas.dataset.renderer='canvas2d';g.canvas.dataset.rendererFallback='yes';delete g.canvas.dataset.renderTriangles;}return false;}
 }
 return {render};
}

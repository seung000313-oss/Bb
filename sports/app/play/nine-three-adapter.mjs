// Sports bridge to the same local Three.js runtime as Signature Nine.
// No baseball simulation, external CDN, copied library, or state mutation.
let T,loading,failed=false,instance=null;
export function sharedThree(){
  if(typeof document==='undefined'||failed)return null;
  if(!loading){loading=import('../../../engine/vendor/three.module.js').then(m=>{T=m;}).catch(()=>{failed=true;});}
  if(!T)return null;
  if(!instance)try{instance=make(T);}catch{failed=true;return null;}
  return instance;
}
const gamma=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const colorLut=new Float32Array(256).map((_,i)=>gamma(i/255));
const linear=x=>colorLut[Math.max(0,Math.min(255,Math.round(x*255)))];
export function projection(c){
  // Preserve the established left-handed world projection exactly: x right, z up.
  // The reflected view matrix is deliberate; geometry materials use DoubleSide.
  const k=c.zoom??1,zx=c.zx??0,zy=c.zy??0,dx=((c.cx-zx)*k+zx)*2/c.w-1,dy=1-((c.cy-zy)*k+zy+(c.shake??0))*2/c.h;
  return {
    view:c.side?[0,1,0,-c.ey,-c.sin,0,c.cos,c.ex*c.sin-c.ez*c.cos,c.cos,0,c.sin,-c.ex*c.cos-c.ez*c.sin,0,0,0,1]:[1,0,0,-c.ex,0,-c.sin,c.cos,c.ey*c.sin-c.ez*c.cos,0,c.cos,c.sin,-c.ey*c.cos-c.ez*c.sin,0,0,0,1],
    proj:[2*c.f*k/c.w,0,-dx,0,0,2*c.f*k/c.h,-dy,0,0,0,-1.00125,-.200125,0,0,-1,0]
  };
}
function make(THREE){
  const canvas=document.createElement('canvas'),renderer=new THREE.WebGLRenderer({canvas,alpha:false,antialias:true,powerPreference:'high-performance'});
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  const scene=new THREE.Scene();scene.background=new THREE.Color('#1b2430');
  const cam=new THREE.Camera();cam.matrixAutoUpdate=false;cam.matrixWorldAutoUpdate=false;
  const sun=new THREE.DirectionalLight(0xfff3e4,2.4),sky=new THREE.HemisphereLight(0xcfe9ff,0x7e776c,1.75),fill=new THREE.DirectionalLight(0xe5f2ff,.65);
  sun.castShadow=true;sun.shadow.mapSize.set(512,512);sun.shadow.camera.near=.25;sun.shadow.camera.far=100;sun.shadow.bias=-.0003;sun.shadow.normalBias=.020;sun.shadow.radius=2;
  fill.position.set(20,-17,24);scene.add(sun,sun.target,sky,fill);
  const fixNormals=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0','1.0'));};
  const material=({roughness=.72,metalness=.015}={})=>{const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness,metalness,side:THREE.DoubleSide});m.onBeforeCompile=fixNormals;m.customProgramCacheKey=()=> 'sports-world-explicit-normal-r187';return m;};
  const mats=[material(),material({roughness:.32}),material({roughness:.9,metalness:0}),material({roughness:.48,metalness:.03}),new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.22,depthWrite:false,side:THREE.DoubleSide}),material({roughness:.68}),new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}),material({roughness:.88,metalness:0}),material({roughness:.64,metalness:0}),material({roughness:.74,metalness:.015})];
  function surface(mat,grass){
    mat.onBeforeCompile=shader=>{
      fixNormals(shader);shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vSportPos;').replace('#include <begin_vertex>','#include <begin_vertex>\nvSportPos = position;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vSportPos;\nfloat nsport(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}')
        .replace('#include <color_fragment>','#include <color_fragment>\n'+(grass?`
          float stripe=mod(floor(vSportPos.y/7.),2.);
          float tex=nsport(floor(vSportPos.xy*5.));
          diffuseColor.rgb*=.84+.19*stripe+.075*(tex-.5)*clamp(1.-length(fwidth(vSportPos.xy))*5.,0.,1.);
        `:`
          float row=floor(vSportPos.x/.30),x=fract(vSportPos.x/.30),y=fract((vSportPos.y+row*.71)/2.15);
          float aa=max(.012,fwidth(vSportPos.x)/.3),ab=max(.008,fwidth(vSportPos.y)/2.15);
          float seam=smoothstep(0.,aa,min(x,1.-x))*smoothstep(0.,ab,min(y,1.-y));
          diffuseColor.rgb*=(.84+.20*nsport(vec2(row,floor((vSportPos.y+row*.71)/2.15))))*(.88+.12*mix(seam,1.,clamp(aa*.65,0.,1.)));
        `));
    };mat.customProgramCacheKey=()=>grass?'sports-grass-r187':'sports-wood-r187';
  }
  surface(mats[1],false);surface(mats[2],true);
  let worldKey=null,world=[],dyn=null,lost=false,renderW=0,renderH=0;
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;canvas.hidden=true;canvas.remove();failed=true;});
  function geometry(src,first,count,old=null){
    const A=src.a,end=first+count,counts=new Int32Array(10);for(let i=first;i<end;i++)counts[Math.max(0,Math.min(9,A[i*10+9]|0))]++;
    const starts=new Int32Array(10),at=new Int32Array(10);for(let j=1;j<10;j++)starts[j]=starts[j-1]+counts[j-1];at.set(starts);
    let G=old,b=G?.getAttribute('position')?.data;
    if(!b||b.array.length<count*9){if(G)G.dispose();G=new THREE.BufferGeometry();b=new THREE.InterleavedBuffer(new Float32Array(Math.max(count*9,old?Math.ceil(count*1.4)*9:count*9)),9);if(old)b.setUsage(THREE.DynamicDrawUsage);for(const [name,offset] of [['position',0],['normal',3],['color',6]])G.setAttribute(name,new THREE.InterleavedBufferAttribute(b,3,offset));}
    const q=b.array;for(let i=first;i<end;i++){const a=i*10,j=at[Math.max(0,Math.min(9,A[a+9]|0))]++*9;for(let k=0;k<6;k++)q[j+k]=A[a+k];q[j+6]=linear(A[a+6]);q[j+7]=linear(A[a+7]);q[j+8]=linear(A[a+8]);}
    if(old)b.needsUpdate=true;G.clearGroups();for(let j=0;j<10;j++)if(counts[j])G.addGroup(starts[j],counts[j],j);G.setDrawRange(0,count);return G;
  }
  function meshOf(src,first,count,dynamic=false){
    const m=new THREE.Mesh(geometry(src,first,count),mats);m.frustumCulled=false;m.receiveShadow=true;m.castShadow=dynamic;scene.add(m);return m;
  }
  function uploadWorld(src,key){
    for(const e of world){scene.remove(e.m);e.m.geometry.dispose();}world=[];let prev=0;
    const put=(first,count,bounds)=>{if(count)world.push({m:meshOf(src,first,count),count,bounds});};
    for(const g of src.groups){put(prev,g.first-prev,null);put(g.first,g.count,g.bounds);prev=g.first+g.count;}
    put(prev,src.n/10-prev,null);worldKey=key;
  }
  function draw(scam,key,stat,dynamic,dpr){
    if(lost||renderer.getContext().isContextLost())throw Error('Three WebGL context lost');
    const c=scam.c,w=Math.max(1,Math.round(c.w*dpr)),h=Math.max(1,Math.round(c.h*dpr));
    if(w!==renderW||h!==renderH){renderer.setSize(w,h,false);renderW=w;renderH=h;}
    if(worldKey!==key)uploadWorld(stat,key);
    const {view,proj}=projection(c);cam.matrixWorldInverse.set(...view);cam.matrixWorld.copy(cam.matrixWorldInverse).invert();cam.matrix.copy(cam.matrixWorld);cam.projectionMatrix.set(...proj);cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();cam.position.set(c.ex,c.ey,c.ez);
    let n=dynamic.n/10;
    // Use source renderer's exact geometry bounds culling, independent of reflected camera.
    for(const e of world){
      let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,front=0,behind=0;
      if(e.bounds){const b=e.bounds;for(const x of [b[0],b[3]])for(const y of [b[1],b[4]])for(const z of [b[2],b[5]]){const q=scam.at(x,y,z);if(q[2]<=0){behind++;continue;}front++;minX=Math.min(minX,q[0]);maxX=Math.max(maxX,q[0]);minY=Math.min(minY,q[1]);maxY=Math.max(maxY,q[1]);}}
      e.m.visible=!e.bounds||!!front&&(!!behind||maxX>=-12&&maxY>=-12&&minX<=c.w+12&&minY<=c.h+12);if(e.m.visible)n+=e.count;
    }
    if(!dyn){dyn=meshOf(dynamic,0,dynamic.n/10,true);dyn.geometry.getAttribute('position').data.setUsage(THREE.DynamicDrawUsage);}else dyn.geometry=geometry(dynamic,0,dynamic.n/10,dyn.geometry);
    // Track the actual visible play, not a detached baseball scene. The existing contact
    // decals remain for fallback; Three adds actual shadow-map lighting where budget permits.
    const cy=c.trackY??c.ty??14,cx=c.tx??0,r=key.startsWith('five')?15:26;
    const indoor=key.startsWith('five');sun.position.set(cx-(indoor?5:22),cy+(indoor?4:16),38);
    sun.intensity=indoor?2.05:2.4;sky.intensity=indoor?2.0:1.75;sun.shadow.radius=indoor?3:2;sun.target.position.set(cx,cy,0);Object.assign(sun.shadow.camera,{left:-r,right:r,top:r,bottom:-r});sun.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.enabled=dpr>=.77;sun.castShadow=renderer.shadowMap.enabled;renderer.render(scene,cam);
    return {canvas,triangles:Math.round(n/3),revision:THREE.REVISION,backend:'three-r'+THREE.REVISION};
  }
  return {canvas,draw};
}

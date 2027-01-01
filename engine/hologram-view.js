// Opt-in rendering adapter for the same-origin Portfolio hologram, never ordinary Nine.
import * as THREE from './vendor/three.module.js';
export function isHologramContext(url,referrer,parentOrigin,framed){
  try{
    const u=new URL(url),r=new URL(referrer);
    return !!framed&&u.searchParams.get('hologram')==='1'&&u.origin===parentOrigin&&r.origin===u.origin&&/\/Bb\/(?:index\.html)?$/.test(u.pathname)&&/\/(?:portfolio\/)?hologram\/(?:index\.html)?$/.test(r.pathname);
  }catch{return false}
}
export function localHologramContext(){
  try{return isHologramContext(location.href,document.referrer,window.parent.location.origin,window.parent!==window)}catch{return false}
}
// Keep the actual animated silhouette opaque in the exact background color.
// Only cyan contour and surface lattice are visible; no scenery leaks through.
function playerNet(cells){
  const m=new THREE.MeshBasicMaterial({color:0x91eaff,transparent:false,opacity:1,depthWrite:true,toneMapped:false,fog:false});
  m.onBeforeCompile=s=>{
    s.uniforms.holoFill={value:holoBackground};s.uniforms.holoCells={value:cells};
    s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
varying vec3 vHoloWorld;
varying vec2 vHoloSurface;`)
      .replace('#include <project_vertex>',`
vec4 holoPosition=vec4(transformed,1.0);
#ifdef USE_INSTANCING
  holoPosition=instanceMatrix*holoPosition;
#endif
vHoloWorld=(modelMatrix*holoPosition).xyz;
// Original surface coordinates remain attached as the rig bends and moves.
vHoloSurface=uv;
#include <project_vertex>`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 vHoloWorld;
varying vec2 vHoloSurface;
uniform vec3 holoFill;
uniform float holoCells;
float holoNetPlane(vec2 q){
  vec2 w=max(fwidth(q),vec2(0.0001));
  vec2 d=abs(fract(q-0.5)-0.5);
  vec2 e=1.0-smoothstep(vec2(0.012),vec2(0.012)+min(w*0.62,vec2(0.20)),d);
  return max(e.x,e.y)*(1.0-smoothstep(0.55,1.5,max(w.x,w.y)));
}
`).replace('#include <color_fragment>',`#include <color_fragment>
vec3 hn=normalize(cross(dFdx(vHoloWorld),dFdy(vHoloWorld)));
vec3 ha=abs(hn);
float grid;
vec2 du=dFdx(vHoloSurface),dv=dFdy(vHoloSurface);
float uvArea=abs(du.x*dv.y-du.y*dv.x);
if(uvArea>1e-10&&holoCells>0.0) grid=holoNetPlane(vHoloSurface*holoCells);
else if(ha.x>=ha.y&&ha.x>=ha.z) grid=holoNetPlane(vHoloWorld.yz/0.095);
else if(ha.y>=ha.z) grid=holoNetPlane(vHoloWorld.xz/0.095);
else grid=holoNetPlane(vHoloWorld.xy/0.095);
float rim=1.0-smoothstep(0.10,0.32,abs(dot(hn,normalize(cameraPosition-vHoloWorld))));
diffuseColor.rgb=mix(holoFill,diffuseColor.rgb,max(grid,rim));
diffuseColor.a=1.0;
`);
  };
  m.customProgramCacheKey=()=> 'nine-hologram-player-surface-lattice-v3';
  return m;
}
let mats;const holoBackground=new THREE.Color(0x030c16);
function materials(){
  return mats??={
    park:new THREE.MeshBasicMaterial({color:0x348bb1,wireframe:true,transparent:true,opacity:.35,depthWrite:true,toneMapped:false,fog:false}),
    player:playerNet(12),
    playerSkin:playerNet(38),
    playerNoUV:playerNet(0),
    boundary:new THREE.LineBasicMaterial({color:0x348bb1,transparent:true,opacity:.65,depthWrite:false,toneMapped:false,fog:false}),
    chalk:new THREE.LineBasicMaterial({color:0x7dd9ff,transparent:true,opacity:.95,depthWrite:false,toneMapped:false,fog:false}),
    crowd:new THREE.MeshBasicMaterial({color:0x174359,toneMapped:false,fog:false})
  };
}
const edges=new WeakMap(),lines=new WeakMap();
function outline(o,material){
  let l=edges.get(o.geometry);
  if(!l){l=new THREE.EdgesGeometry(o.geometry,1);edges.set(o.geometry,l);o.geometry.addEventListener('dispose',()=>{l.dispose();edges.delete(o.geometry)})}
  let line=lines.get(o);if(!line||line.geometry!==l){line=new THREE.LineSegments(l,material);line.matrixAutoUpdate=false;lines.set(o,line)}
  if(o.matrixAutoUpdate)o.updateMatrix();line.matrix.copy(o.matrix);line.matrixWorldNeedsUpdate=true;line.renderOrder=o.renderOrder;line.material=material;return line;
}
const within=(o,root)=>{if(!root)return false;for(let p=o;p;p=p.parent)if(p===root)return true;return false;};
export function renderHologram(renderer,scene,camera,{sky,stadium,field,balls=[],trail}={}){
  const m=materials(),restore=[],outlines=[],hidden=[],bg=scene.background,skyVisible=sky?.visible,shadow=renderer.shadowMap.enabled;
  const ballSet=new Set(balls);
  try{
    scene.background=holoBackground;
    if(sky)sky.visible=false;
    renderer.shadowMap.enabled=false;
    scene.traverseVisible(o=>{
      if(!o.isMesh||o===trail||ballSet.has(o)||ballSet.has(o.parent))return;
      if(o===sky||within(o,sky))return;
      const park=within(o,stadium),ground=within(o,field)&&o.renderOrder<=-7;
      if(ground){
        // Suppress all flat paint, including the broad white-textured infield.
        // Keep only the actual perimeter edges; no triangle diagonals or filled faces.
        hidden.push(o);o.visible=false;
        if(o.renderOrder> -9.5&&o.geometry){const c=o.material?.color,mark=!o.material?.map&&c&&c.r>.7&&c.g>.7&&c.b>.7;outlines.push([o.parent,outline(o,mark?m.chalk:m.boundary)])}
        return;
      }
      restore.push([o,o.material]);
      if(park&&o.isInstancedMesh&&o.count>1000)o.material=m.crowd;
      else o.material=park?m.park:!o.geometry?.attributes?.uv?m.playerNoUV:o.isSkinnedMesh||o.geometry.attributes.position.count>3000?m.playerSkin:m.player;
    });
    for(const [p,l] of outlines)p.add(l);
    renderer.render(scene,camera);
  }finally{
    for(const [p,l] of outlines)p.remove(l);for(const o of hidden)o.visible=true;
    for(let i=restore.length-1;i>=0;i--){const [o,mat]=restore[i];o.material=mat}
    scene.background=bg;if(sky)sky.visible=skyVisible;renderer.shadowMap.enabled=shadow;
  }
}

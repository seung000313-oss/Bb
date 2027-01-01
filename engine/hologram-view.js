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
let mats;const holoBackground=new THREE.Color(0x030c16);
function materials(){
  return mats??={
    park:new THREE.MeshBasicMaterial({color:0x348bb1,wireframe:true,transparent:true,opacity:.35,depthWrite:true,toneMapped:false,fog:false}),
    field:new THREE.MeshBasicMaterial({color:0x246179,wireframe:true,transparent:true,opacity:.58,depthWrite:true,toneMapped:false,fog:false}),
    player:new THREE.MeshBasicMaterial({color:0x91eaff,wireframe:true,transparent:true,opacity:.76,depthWrite:true,toneMapped:false,fog:false}),
    ground:new THREE.MeshBasicMaterial({color:0x061724,toneMapped:false,fog:false,side:THREE.DoubleSide}),
    chalk:new THREE.MeshBasicMaterial({color:0x7dd9ff,toneMapped:false,fog:false,side:THREE.DoubleSide}),
    crowd:new THREE.MeshBasicMaterial({color:0x174359,toneMapped:false,fog:false})
  };
}
const within=(o,root)=>{if(!root)return false;for(let p=o;p;p=p.parent)if(p===root)return true;return false;};
export function renderHologram(renderer,scene,camera,{sky,stadium,field,balls=[],trail}={}){
  const m=materials(),restore=[],bg=scene.background,skyVisible=sky?.visible,shadow=renderer.shadowMap.enabled;
  const ballSet=new Set(balls);
  try{
    scene.background=holoBackground;
    if(sky)sky.visible=false;
    renderer.shadowMap.enabled=false;
    scene.traverseVisible(o=>{
      if(!o.isMesh||o===trail||ballSet.has(o)||ballSet.has(o.parent))return;
      if(o===sky||within(o,sky))return;
      const park=within(o,stadium),ground=within(o,field)&&o.renderOrder<=-8.1,count=o.geometry?.attributes?.position?.count||0;
      restore.push([o,o.material]);
      // Large fields stay dark rather than producing a single obtrusive diagonal.
      if(ground&&count<=6){const c=o.material?.color;o.material=c&&c.r>.7&&c.g>.7&&c.b>.7?m.chalk:m.ground;}
      else if(park&&o.isInstancedMesh&&o.count>1000)o.material=m.crowd;
      else o.material=ground?m.field:park?m.park:m.player;
    });
    renderer.render(scene,camera);
  }finally{
    for(let i=restore.length-1;i>=0;i--){const [o,mat]=restore[i];o.material=mat}
    scene.background=bg;if(sky)sky.visible=skyVisible;renderer.shadowMap.enabled=shadow;
  }
}

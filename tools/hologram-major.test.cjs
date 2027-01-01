const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const code=fs.readFileSync(require('node:path').join(__dirname,'../assets/hologram-bridge.js'),'utf8');
function fixture({mode='game',ref='/portfolio/hologram/',origin='https://test.local',same=true,holo='1',minor=false,manager=false,draft=false,player='pitch'}={}){
  const x={G:{over:false,halt:false,draft,manager},MINOR:minor,MODE:mode,NET:{on:false},NOW:10,N9_PAUSE:null,
    st:{mode:'ready',swung:false,pitch:{D:1},fs:9,selP:'포심'},humanPitch:()=>player==='pitch',humanBat:()=>player==='bat',anyOpen:()=>false,cutOn:()=>false,
    fieldTeam:()=>({pitcher:{name:'Pitcher',hand:'L'}}),curBatter:()=>({name:'Batter',curHand:'R'}),URL,URLSearchParams,Math,Number,String,Object,console,
    calls:[],document:{referrer:origin+ref,getElementById:()=>({getBoundingClientRect:()=>({left:0,top:0,width:110,height:110})}),querySelectorAll:()=>['포심','커브'].map(n=>({dataset:{n},click:()=>x.calls.push(['select',n])}))},
    location:{href:origin+'/Bb/?hologram='+holo,origin,search:'?hologram='+holo,pathname:'/Bb/'},parent:{location:{origin:same?origin:'https://other.local'}},N9Engine3D:{enabled:()=>true},
    doPitch:()=>x.calls.push(['pitch']),doSwing:(force,dt)=>x.calls.push(['swing',force,dt]),joyAt:e=>x.calls.push(['aim',e.clientX,e.clientY])};
  x.window=x;vm.createContext(x);vm.runInContext(code,x);return x;
}
test('bridge is available only in the same-origin explicit hologram parent',()=>{
  assert.ok(fixture().N9Hologram);assert.equal(fixture({same:false}).N9Hologram,undefined);assert.equal(fixture({ref:'/wrong/'}).N9Hologram,undefined);assert.equal(fixture({holo:'0'}).N9Hologram,undefined)
});
test('native Major input controls preserve pitcher identity and call existing actions',()=>{
  const x=fixture(),b=x.N9Hologram;assert.equal(b.state().name,'Pitcher');assert.equal(b.state().phase,'pitch');assert.equal(b.act('pitch'),true);assert.equal(b.cycle(1),true);assert.equal(b.select('커브'),true);assert.equal(b.aim(8,-8),true);assert.equal(b.aim(NaN,0),false);assert.equal(b.act('swing'),false);assert.equal(b.pause(true),true);assert.equal(b.act('pitch'),false);assert.equal(b.pause(false),true);assert.equal(x.N9_PAUSE,null);assert.deepEqual(x.calls.slice(0,3),[['pitch'],['select','커브'],['select','커브']])
});
test('PV P, minor, draft, manager and hidden actions cannot be triggered',()=>{
  for(const c of [{mode:'pvp'},{minor:true},{draft:true},{manager:true}]){const x=fixture(c),b=x.N9Hologram;assert.equal(b.state().phase,'setup');assert.equal(b.act('pitch'),false);assert.equal(b.aim(0,0),false);assert.equal(b.pause(true),false);assert.equal(x.calls.length,0)}
});
test('batter ready and latency correction call original game, not a separate scoring algorithm',()=>{
  const x=fixture({player:'bat'}),b=x.N9Hologram;assert.equal(b.state().phase,'bat-ready');assert.equal(b.act('ready'),true);x.st.mode='flight';assert.equal(b.state().phase,'swing');assert.equal(b.act('swing',9999),true);assert.deepEqual(x.calls[1],['swing',false,-.18]);x.st.swung=true;assert.equal(b.act('swing',50),false)
});
test('render adapter only swaps scene materials during the hologram render, restoring ball, model, environment',async()=>{
  const THREE=await import('../engine/vendor/three.module.js'),{renderHologram,isHologramContext}=await import('../engine/hologram-view.js');const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),material=new THREE.MeshBasicMaterial({color:0xff0000}),sky=new THREE.Mesh(new THREE.BoxGeometry(),material),stadium=new THREE.Group(),field=new THREE.Group(),p=new THREE.Mesh(new THREE.BoxGeometry(),material),park=new THREE.Mesh(new THREE.BoxGeometry(),material),ball=new THREE.Mesh(new THREE.SphereGeometry(),material);
  scene.add(sky,field,p,ball);field.add(stadium);stadium.add(park);const bg=new THREE.Color(0xffffff);scene.background=bg;
  const renderer={shadowMap:{enabled:true},render(){assert.equal(sky.visible,false);assert.equal(p.material.wireframe,false);assert.equal(p.material.transparent,false);assert.equal(p.material.depthWrite,true);assert.equal(p.material.customProgramCacheKey(),'nine-hologram-player-surface-lattice-v3');const shader={uniforms:{},vertexShader:'#include <common>\n#include <project_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>'};p.material.onBeforeCompile(shader);assert.match(shader.vertexShader,/instanceMatrix\*holoPosition/);assert.match(shader.fragmentShader,/holoNetPlane/);assert.match(shader.vertexShader,/vHoloSurface=uv/);assert.match(shader.fragmentShader,/vHoloSurface\*holoCells/);assert.equal(shader.uniforms.holoCells.value,12);assert.match(shader.fragmentShader,/diffuseColor.rgb=mix\(holoFill/);assert.doesNotMatch(shader.fragmentShader,/discard/);assert.equal(shader.uniforms.holoFill.value.getHex(),scene.background.getHex());assert.equal(park.material.wireframe,true);assert.equal(ball.material,material);assert.equal(this.shadowMap.enabled,false)}};
  renderHologram(renderer,scene,camera,{sky,stadium,field,balls:[ball]});
  assert.equal(p.material,material);assert.equal(park.material,material);assert.equal(ball.material,material);assert.equal(scene.background,bg);assert.equal(sky.visible,true);assert.equal(renderer.shadowMap.enabled,true);
  assert.equal(isHologramContext('https://x/Bb/?hologram=1','https://x/portfolio/hologram/','https://x',true),true);assert.equal(isHologramContext('https://x/Bb/?hologram=1','https://x/portfolio/hologram/','https://x',false),false)
});

test('hologram field removes broad white textured fills and triangulation while restoring ordinary render',async()=>{
  const THREE=await import('../engine/vendor/three.module.js'),{renderHologram}=await import('../engine/hologram-view.js');
  const scene=new THREE.Scene(),field=new THREE.Group(),stadium=new THREE.Group(),camera=new THREE.PerspectiveCamera();scene.add(field);field.add(stadium);
  const turf=new THREE.MeshBasicMaterial({color:0xffffff,map:new THREE.Texture()}),chalk=new THREE.MeshBasicMaterial({color:0xffffff}),square=new THREE.PlaneGeometry(38,38),quad=new THREE.Mesh(square,turf),line=new THREE.Mesh(new THREE.PlaneGeometry(.08,40),chalk),outer=new THREE.Mesh(new THREE.PlaneGeometry(1800,1800),turf);
  quad.renderOrder=-8.5;line.renderOrder=-7.5;outer.renderOrder=-9.5;stadium.add(quad,line,outer);
  const renderer={shadowMap:{enabled:true},render(){assert.equal(quad.visible,false);assert.equal(line.visible,false);assert.equal(outer.visible,false);const ls=stadium.children.filter(x=>x.isLineSegments);assert.equal(ls.length,2);assert.equal(ls[0].geometry.attributes.position.count,8);assert.equal(ls[1].geometry.attributes.position.count,8);assert.notEqual(ls[0].material.color.getHex(),ls[1].material.color.getHex());}}
  renderHologram(renderer,scene,camera,{field,stadium});assert.equal(quad.visible,true);assert.equal(line.visible,true);assert.equal(outer.visible,true);assert.equal(quad.material,turf);assert.equal(line.material,chalk);assert.equal(stadium.children.length,3);
});

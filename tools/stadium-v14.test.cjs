const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const base=path.resolve(__dirname,'..'), read=f=>fs.readFileSync(path.join(base,f),'utf8');
const engine=read('engine/pc-three.js'), html=read('index.html'), castle=read('assets/stadium-concept-infinity-castle.js');
test('terrain shader is world-space, derivative-filtered and budgeted by quality',()=>{
 const src=engine.slice(engine.indexOf('const GROUND_NOISE'),engine.indexOf('function crowdTex'));
 const box=vm.createContext({quality:'high',LITE:true});vm.runInContext(src,box);
 const mk=(quality,turf,track)=>{box.quality=quality;const mat=vm.runInContext('worn({},'+turf+','+track+')',box);
 const sh={vertexShader:'#include <begin_vertex>',fragmentShader:'#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>'};mat.onBeforeCompile(sh);return {sh,key:mat.customProgramCacheKey()}};
 const g=mk('high',true,false),d=mk('high',false,false),w=mk('high',false,true),l=mk('low',true,false);
 assert.match(g.sh.vertexShader,/modelMatrix/);assert.match(g.sh.fragmentShader,/dFdx/);assert.match(g.sh.fragmentShader,/vec2\(25\.,42\.\)/);assert.match(d.sh.fragmentShader,/vec2\(38\.,38\.\)/);assert.match(w.sh.fragmentShader,/detailFade\*\.25/);assert.doesNotMatch(l.sh.fragmentShader,/detailFade/);assert.equal(new Set([g.key,d.key,w.key,l.key]).size,4);
});
test('actual 3D mound profile preserves maximum game height and width; finer high mesh',async()=>{
 const THREE=await import(require('node:url').pathToFileURL(path.join(base,'engine/vendor/three.core.js')).href);
 const src=engine.match(/const moundGeo = ([^\n]+);/)[1];
 let old=0;for(const quality of ['low','normal','high']){
 const geo=vm.runInNewContext(src,{THREE,turf:null,station:false,quality});
 geo.computeBoundingBox();let b=geo.boundingBox;assert.ok(Math.abs(b.min.y+.125)<1e-6);assert.ok(Math.abs(b.max.y-.125)<1e-6);assert.ok(Math.abs(b.max.x-2.74)<1e-6);
 assert.ok(geo.attributes.position.count>old);old=geo.attributes.position.count;
 for(const x of geo.attributes.normal.array)assert.ok(Number.isFinite(x));
 }
});
test('real materials remain separated; station and castle have single floor palette',()=>{
 assert.match(engine,/if \(!station\).*우주정거장/);assert.match(engine,/field\(flatMesh\(inf, dirt/);assert.match(engine,/field\(flatMesh\(fair, grass/);
 assert.match(engine,/trackDirt = paint\(worn/);assert.match(castle,/grass:'#9a7a42',dirt:'#9a7a42',inner:'#9a7a42'/);
 const floor=castle.slice(castle.indexOf('function paintGround'),castle.indexOf('function walls'));
 assert.equal((floor.match(/mats\(g,/g)||[]).length,1);
 for(const name of ['grass','dirt','inner','mound'])assert.match(html,new RegExp(name+":neon\\?\\(black\\?'#090a0c':'#323942'\\)"));
});

'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const src=read('engine/pc-three.js'), html=read('index.html');
const init=src.slice(src.indexOf('const KEY ='),src.indexOf('let composer,'));
const tail=src.slice(src.lastIndexOf('E.on = wanted();'));
function fixture({search='',saved=null,desktop=true,fail=false}={}){
 const media={matches:desktop,addEventListener(_event,fn){this.change=fn}};
 let opens=0, hides=0;
 const c={location:{search},document:{title:'시그니처 나인'},window:{matchMedia:()=>media,dispatchEvent:()=>{}},URLSearchParams,Event,console:{warn(){}},
 localStorage:{getItem:()=>saved,setItem:(key,v)=>{assert.equal(key,'n9_render_3d');saved=v}},
 init:()=>{opens++;return !fail},begin(){},rig(){},ball(){},end(){},hide:()=>{hides++}};
 vm.runInNewContext(init+tail,c);
 return {e:c.window.N9Engine3D,media,opens:()=>opens,hides:()=>hides,saved:()=>saved};
}
test('desktop rendering is lazy, persisted and can be disabled without recreating WebGL',()=>{
 const f=fixture();assert.equal(f.e.enabled(),false);assert.equal(f.opens(),0);
 assert.equal(f.e.setEnabled(true),true);assert.equal(f.saved(),'1');
 assert.equal(f.e.setEnabled(false),false);assert.equal(f.saved(),'0');assert.equal(f.hides(),1);
 assert.equal(f.e.setEnabled(true),true);assert.equal(f.opens(),1);
});
test('PC and legacy links retain defaults unless a preference exists',()=>{
 for(const search of ['?pc=1','?engine=three']){
   assert.equal(fixture({search}).e.enabled(),true);
   assert.equal(fixture({search,saved:'0'}).e.enabled(),false);
 }
 assert.equal(fixture({saved:'1'}).e.enabled(),true);
 assert.equal(fixture({search:'?pc=1&engine=2d'}).e.enabled(),false);
});
test('touch devices never initialize WebGL, and unsupported hardware remains 2D',()=>{
 const phone=fixture({desktop:false,search:'?pc=1'});
 assert.equal(phone.e.setEnabled(true),false);assert.equal(phone.opens(),0);assert.equal(phone.saved(),null);
 phone.media.matches=true;phone.media.change();assert.equal(phone.e.enabled(),true);
 phone.media.matches=false;phone.media.change();assert.equal(phone.hides(),1);
 const fail=fixture({fail:true});assert.equal(fail.e.setEnabled(true),false);assert.equal(fail.e.failed,true);assert.equal(fail.saved(),'0');
});
test('both settings screens register the rendering switch, including the hosted archive',()=>{
 for(const id of ['viewRender3D','settingsRender3D']){
  assert.ok(html.includes("n9RenderToggle('"+id+"'"));assert.ok(html.includes("n9BindRenderToggle(el.querySelector('#"+id+"'))"));
 }
 assert.match(read('versions/next.html'),/src="\.\.\/engine\/pc-three\.js\?v=6"/);
});
test('the 3D engine is requested only when the desktop condition matches, once',()=>{
 const tag=html.match(/<template id="n9Engine"><script type="module" src="engine\/pc-three\.js\?v=\d+"><\/script><\/template>/);
 assert.ok(tag,'inert until needed');assert.equal(html.split('src="engine/pc-three.js').length,2);
 const code=html.slice(html.indexOf('function n9LoadEngine'),html.indexOf('/* n9LoadEngine end */'));
 let added=0;const media={matches:false,addEventListener(_e,fn){this.change=fn}},tpl={content:{},remove(){tpl.gone=true}};
 const c={WIDE:media,document:{getElementById:()=>tpl.gone?null:tpl,importNode:()=>({}),body:{appendChild(){added++}}}};
 vm.runInNewContext(code,c);assert.equal(added,0);
 media.matches=true;media.change();media.change();assert.equal(added,1);
});

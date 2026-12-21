'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function fixture(value){
 const row=()=>{const attr={},small={};return {small,attr,querySelector:()=>small,setAttribute:(k,v)=>{attr[k]=v}}};
 const controls=[row(),row()],save={};let sync=0;
 const st={mode:'inplay',hit:{},hitT0:4,until:10};
 const ctx=vm.createContext({LS:{get:()=>value,set:(k,v)=>{save[k]=v}},document:{querySelectorAll:()=>controls},
   st, NET:{on:false},NOW:5,spd2Sync:()=>sync++});
 vm.runInContext(src.slice(src.indexOf('let SPD2='),src.indexOf('function spd2Sync(){')),ctx);
 return {controls,save,st,ctx,run:js=>vm.runInContext(js,ctx),sync:()=>sync};
}
test('both settings toggle the same saved at-bat speed and update the live switch',()=>{
 const f=fixture(false);
 f.ctx.a=f.controls[0];f.ctx.b=f.controls[1];
 f.run('n9BindHitSpeed(a);n9BindHitSpeed(b);a.onclick();');
 assert.equal(f.save.dny_spd2,true);assert.equal(f.sync(),1);
 assert.ok(f.controls.every(x=>x.attr['aria-checked']==='true'&&x.small.textContent==='켜짐'));
 f.run('n9SetHitSpeed(false)');
 assert.ok(f.controls.every(x=>x.attr['aria-checked']==='false'&&x.small.textContent==='꺼짐'));
 assert.match(src,/\$\('#spd2'\)\.addEventListener\([^\n]+n9SetHitSpeed\(!SPD2\)/);
 for(const id of ['viewHitSpeed','settingsHitSpeed'])assert.ok(src.includes("n9HitSpeedItem('"+id+"'"));
 assert.equal(fixture(true).run('SPD2'),true);
});
test('setting changes only the existing batted-ball presentation clock, not pitches or network games',()=>{
 const f=fixture(true);f.run('warpInplay();NOW+=.04;warpInplay()');assert.ok(Math.abs(f.st.hitT0-3.96)<1e-8);
 for(const expr of ['NET.on=true','st.mode="flight"','st.hit=null']){
   const a=fixture(true);a.run('warpInplay();'+expr+';NOW+=.04;warpInplay()');
   assert.equal(a.st.hitT0,4);assert.equal(a.st.until,10);
 }
});

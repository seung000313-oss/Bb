'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'manager/ui/app.js'), 'utf8');
const bundle = fs.readFileSync(path.join(root, 'assets/manager.js'), 'utf8');
// Execute the production UI functions against a small DOM/Watch double. The engine
// has already resolved the PA before replay; post.half can differ from was.half.
function harness(side, half, postHalf, bases = [null,null,null], outs = 0) {
  const calls = []; let done;
  const bar = {children:[], get firstChild(){return this.children[0]}, removeChild(x){this.children.splice(this.children.indexOf(x),1)}, querySelectorAll(){return []}};
  const Watch = {ready:()=>true, enter(){}, speed(){}, pause(){}, on:()=>true, bar:()=>bar, play(_, cb){done=cb}, skip(){done()}, leave(){}};
  const m = {half:postHalf, bases, outs:0, done:false,t:[{club:'a',bench:['x'],i:0},{club:'b',bench:['y'],i:0}]};
  const w = {me:side?'b':'a',players:{}};
  const V = {auto:true,scene:false,sceneWas:null};
  const context = {Watch,m,w,V,VW:{mode:'full',speed:1},T:{watch:{last:{}}},club:{},doc:{activeElement:null},want:'',order:'',note:'',sheet:null,held:false,timer:0,clearTimeout(){},over(){},idle:()=>false,after(){},word:()=>'',name:()=>'',console,
    mySide:()=>side, empty(b){b.children=[]},el(tag,text){return {tag,text,setAttribute(){}}},add(p,x){p.children.push(x);return x},box(p){const x={children:[]};p.children.push(x);return x},btn(p,label,act,fn){const x={label,act,fn,disabled:false,setAttribute(){}};p.children.push(x);return x},
    penSheet(){calls.push('tp')},defSheet(){calls.push('def')},benchSheet(){calls.push('ph')},runSheet(){calls.push('pr')},viewSheet(){calls.push('view')},play(){},speedUp(){},quiet(){},render(){},loop(){}};
  vm.createContext(context);
  function take(a,b){const start=source.indexOf('  function '+a+'('), end=source.indexOf('  function '+b+'(',start+1);assert.ok(start>=0&&end>start);return source.slice(start,end)}
  vm.runInContext(take('scene','resume')+take('hud','runSheet'),context);
  assert.ok(context.scene({half},{was:{half,inn:1,outs,bases}},{res:'OUT',id:'x',runs:0}));
  const buttons=()=>Object.fromEntries(bar.children.flatMap(c=>c.children||[]).filter(c=>c.act).map(c=>[c.act,c]));
  return {context,buttons,finish:()=>done(),calls};
}
test('generated bundle contains exact updated UI source',()=>assert.ok(bundle.includes(source.trimEnd()+';')));
for(const side of [0,1]) for(const half of [0,1]) for(const postHalf of [0,1]) test(`side ${side}, replay ${half}, next ${postHalf}`,()=>{
  const h=harness(side,half,postHalf,[{id:'runner'},null,null]); const b=h.buttons();
  assert.equal(!!b['w:ph'], side===half);assert.equal(!!b['w:tp'],side!==half);
  const action=side===half?'ph':'tp';b['w:'+action].fn();assert.deepEqual(h.calls,[]);
  h.finish();const after=h.buttons();assert.equal(!!after['w:ph'],side===postHalf);assert.equal(!!after['w:tp'],side!==postHalf);
  assert.deepEqual(h.calls,half===postHalf?[action]:[]);assert.equal(h.context.V.sceneWas,null);
});
test('without runners and with two outs, unavailable offense actions are disabled',()=>{
  let h=harness(0,0,0);assert.ok(h.buttons()['w:pr'].disabled);assert.ok(h.buttons()['w:bunt'].disabled);
  h=harness(0,0,0,[{id:'runner'},null,null],2);assert.equal(h.buttons()['w:pr'].disabled,false);assert.ok(h.buttons()['w:bunt'].disabled);
});
test('manager hotfix remains network-first without changing cache version',()=>{
  const sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');assert.match(sw,/assets\\\/manager\\\.js\$/);assert.match(sw,/network\.catch\(\(\)=>lookup\(\)\)/);
});

test('explicitly paused defense replay opens tactics at the resolved PA boundary, without resuming',()=>{
 const h=harness(0,1,1,[{id:'runner'},null,null]);h.context.V.auto=false;
 h.buttons()['w:def'].fn();assert.deepEqual(h.calls,['def']);assert.equal(h.context.V.scene,false);assert.equal(h.context.held,false);assert.equal(h.context.V.auto,false);
});
test('explicitly paused defense replay cannot change pitcher after half switches',()=>{
 const h=harness(0,1,0,[{id:'runner'},null,null]);h.context.V.auto=false;
 h.buttons()['w:tp'].fn();assert.deepEqual(h.calls,[]);assert.equal(h.context.V.auto,false);assert.ok(h.buttons()['w:ph']);
});

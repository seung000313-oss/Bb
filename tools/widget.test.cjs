const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const api=require('../assets/nine-career-widget.js');
const source=fs.readFileSync('widget/시그니처 나인.js','utf8');
const script=source.replace('await main();Script.complete();','globalThis.Widget={valid,decodeSnapshot,render,load,performance,demo,face,main};');
let store={}, pixels=[], outputs=[], queued=[], board='';
class Node {
  constructor(){this.children=[];this.styles={};}
  addStack(){const t=new Node();this.children.push(t);return t}
  addText(v){const t=new Node();t.value=v;this.children.push(t);return t;}
  addImage(){return new Node()}
  addSpacer(){} setPadding(){} layoutHorizontally(){} layoutVertically(){} centerAlignContent(){}
  presentLarge(){outputs.push(this);}
  flat(){return [this.value||'',...this.children.flatMap(c=>c.flat())]}
}
class Color{constructor(hex){this.hex=hex}}
const ctx=vm.createContext({
  FileManager:{local:()=>({libraryDirectory:()=>'/local',joinPath:(a,b)=>a+'/'+b,fileExists:p=>p in store,fileSize:p=>store[p].length,readString:p=>store[p],writeString:(p,s)=>{store[p]=s},remove:p=>delete store[p]})},
  ListWidget:Node,Font:{boldSystemFont:n=>n,systemFont:n=>n}, Color,
  DrawContext:class {setFillColor(c){this.current=c.hex;} fillRect(r){pixels.push([r.x,r.y,r.w,r.h,this.current]);}getImage(){return {};}},
  Rect:class{constructor(x,y,w,h){Object.assign(this,{x,y,w,h})}},Size:class{},
  config:{runsInWidget:false},Script:{setWidget:w=>outputs.push(w)},Pasteboard:{pasteString:()=>board},
  Alert:class{addAction(){} addCancelAction(){} addDestructiveAction(){} presentSheet(){return queued.shift()} presentAlert(){return queued.shift()}}
});
vm.runInContext(script,ctx);
const W=ctx.Widget;
test('수익률 부호: 평가수익률 / 0.00% / 미보유',()=>{
  for(const [rate,mood,pct] of [[.086,'happy','+8.60%'],[-.086,'widget-sad','−8.60%'],[0,'widget-neutral','0.00%'],[null,'widget-neutral','보유 종목 없음'],[-.000001,'widget-neutral','0.00%']]) {
    assert.equal(api.mood(rate),mood);assert.equal(api.pct(rate),pct);
    assert.equal(W.performance({...W.demo(rate),rate})[0],rate==null?'미보유':pct);
  }
});
test('시각 검증용 도트 데이터: 스냅샷 안전 범위와 웃는 얼굴/찡그린 얼굴 좌표가 다름',()=>{
  let s=W.demo(.086);
  s.face=[[12,2,2,'#ffffff'],[31,0,2,'#ffffff'],[4,3,2,'url(x)']];
  assert.equal(W.valid(s).face.length,1);
  for(const rate of [.086,-.086]){
    pixels=[];W.face(W.demo(rate));
    assert.ok(pixels.some(([x,y])=>x===26&&y===(rate>0?40:44)));
  }
  const pixel=vm.createContext({console});vm.runInContext(fs.readFileSync('assets/pixface.js','utf8'),pixel);
  const [smile,frown]=vm.runInContext(`['smile','frown'].map(mouth=>pfDraw('','',{skin:'y',hair:'black',beard:'none',mouth,face:'std',eye:'dot'}))`,pixel);
  assert.equal(smile[19][14],'#8a4b3a');assert.equal(frown[21][14],'#8a4b3a');assert.notEqual(frown[19][14],smile[19][14]);
});
test('직접 선수키우기 주소, 위젯 3크기, 최신 기록만 로컬 저장',async()=>{
  for(const size of ['small','medium','large']){
    const w=W.render(W.demo(.086),size);
    assert.equal(new URL(w.url).searchParams.get('mode'),'career');assert.ok(w.flat().includes('예시 선수'));
    if(size==='large')assert.ok(w.flat().includes('wRC+'));
  }
  let s=W.demo(.086);s.face=[];s.token='do-not-import';
  store={};queued=[0];board=api.prefix+JSON.stringify(s);await W.main();
  assert.equal(W.load().rate,.086);assert.ok(!Object.values(store)[0].includes('do-not-import'));
  queued=[0,0];board=api.prefix+JSON.stringify({...s,at:s.at-5000,rate:-.2});await W.main();assert.equal(W.load().rate,.086);
  queued=[4,0];await W.main();assert.equal(W.load(),null);
});

test('원터치 전송: 경량 로컬 스킴, 도트 보존, 예시는 실제 기록과 분리',async()=>{
  const demo=W.demo(-.086);demo.face=[[12,2,2,'#ffffff'],[18,3,1,'#1e2d4c']];
  const make=(s,d)=>new URL(api.link(s,d));
  const url=make(demo,false);
  assert.equal(url.protocol,'scriptable:');assert.equal(url.hostname,'');
  assert.equal(url.pathname,'/run/'+encodeURIComponent('시그니처 나인'));
  assert.ok(url.href.length<4000);
  const result=W.decodeSnapshot(url.searchParams.get('snapshot'));
  assert.equal(JSON.stringify(result.face),JSON.stringify(demo.face));
  assert.equal(result.rate,-.086);
  assert.throws(()=>W.decodeSnapshot(JSON.stringify({...demo,p:'ffffff',r:'ghB_'})));
  store={};ctx.args={queryParameters:Object.fromEntries(url.searchParams)};await W.main();
  assert.equal(W.load().rate,-.086);
  const save=Object.values(store)[0];ctx.args={queryParameters:Object.fromEntries(make({...demo,rate:.9,at:demo.at+1},true).searchParams)};await W.main();
  assert.equal(Object.values(store)[0],save);
  delete ctx.args;
});

const { test }=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
for(const file of ['career/index.html','career/mobile/index.html']){
 const html=fs.readFileSync(path.join(__dirname,'../defense-preview',file),'utf8');
 const functions=html.slice(html.indexOf('function sendCareerResult()'),html.indexOf('function start()'));
 test(file+' only posts one result after finish+650 ms',()=>{
  const pending=new Map(), posted=[];
  const c=vm.createContext({setTimeout:(fn,ms)=>{assert.equal(ms,650);pending.set(pending.size+1,fn);return pending.size},clearTimeout:i=>pending.delete(i),window:{parent:{postMessage:(v,o)=>posted.push([v.result,o])}}});
  vm.runInContext("let S={phase:'throw'},mode='if',careerLink={run:'test-run',origin:'https://local.test'},careerResult=null,careerResultTimer=null;function phase(p){S.phase=p}",c);
  vm.runInContext(functions,c);
  assert.equal(vm.runInContext('sendCareerResult()',c),false);
  vm.runInContext("finish('병살 성공','연출 완료','defense_success')",c);
  assert.equal(posted.length,0);
  [...pending.values()][0]();[...pending.values()][0]();
  assert.deepEqual(posted,[['defense_success','https://local.test']]);
 });
 test(file+' standalone finish requires no parent or timer; stale play is ignored',()=>{
  const c=vm.createContext({setTimeout:fn=>{c.tick=fn;return 1},window:{parent:{postMessage(){assert.fail('unexpected result')}}}});
  vm.runInContext("let S={phase:'throw'},mode='if',careerLink=null,careerResult=null,careerResultTimer=null;function phase(p){S.phase=p}",c);
  vm.runInContext(functions+"\nfinish('훈련 완료','종료');",c);
  assert.equal(c.tick,undefined);
  vm.runInContext("careerLink={origin:'https://local.test'};finish('병살 성공','완료');S={phase:'ready'};",c);
  c.tick();
 });
 test(file+' scoreboard uses the same board, B/S/O and base IDs as the game',()=>{
  const main=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  const hud=x=>x.match(/<section class="board"[^>]*>([\s\S]*?)<\/section>/)[1].replace(/<output[^>]*><\/output>/,'')// Action buttons exist only in a live match; compare the shared status display.
    .replace(/<div id="n9RunnerActions"[^>]*>[\s\S]*?<\/div>/,'')
    .replace(/<div class="bases"[^>]*>/,'<div class="bases">').replace(/\s+/g,'');
  assert.equal(hud(main),hud(html));
 });
}

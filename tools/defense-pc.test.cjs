const vm=require('node:vm'), fs=require('node:fs'),assert=require('node:assert/strict');
const el=()=>({style:{},dataset:{},setAttribute(){},append(){},getContext(){return{}},});
const cache={};const doc={querySelector:s=>cache[s]??=el(),querySelectorAll:()=>[],createElement:el,addEventListener(){}};
const code=Array.from(fs.readFileSync(require('node:path').join(__dirname,'../defense-preview/index.html'),'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
assert.equal(code.length,2);
const window={addEventListener(){}};
const context=vm.createContext({window,document:doc,ResizeObserver:class{observe(){}},requestAnimationFrame(){},location:{search:'?qa'},URLSearchParams});
vm.runInContext(code[0],context);window.DefenseMath=context.DefenseMath;vm.runInContext(code[1],context);
const q=window.labQA,S=()=>q.state;
function step(t){for(let i=0;i<Math.round(t*120);i++)q.step(1/120)}
function move(k,t){q.setActiveDir(k);step(t);q.setActiveDir()}
function finish(){step(2.6)}
function fly(){q.reset('of',0);q.action();move('right',.55);move('up',1.1);step(1.00);q.action();step(.35);assert.equal(S().phase,'decision');assert(S().caughtAt>2.6);assert(S().r.z<=41&&S().r.z>36);}
fly();q.send('a');finish();console.log(S().message);assert.match(S().message,/아웃.*아웃 추가/);
fly();q.send('b');finish();assert.match(S().message,/태그업 허용/);
q.reset('of',1);q.action();step(3.6);assert.match(S().message,/실패/);
function ground(){q.reset('if',0);q.action();move('right',.22);move('up',.37);step(1);assert.equal(S().phase,'decision')}
ground();q.send('a');step(1.07);assert.equal(S().phase,'relay');q.send('a');finish();console.log(S().message);assert.match(S().message,/병살 성공/);
ground();q.send('b');finish();assert.match(S().message,/타자 아웃/);
q.reset('if',0);q.action();move('down',1);step(1.2);assert.match(S().message,/통과/);
q.setShakeRandom(()=>.99);   // 투수의 사인 거부(20%)를 끄고 확인
q.reset('c',0);q.action();step(.82);assert.equal(S().phase,'decision');assert(S().clean);q.send('a');finish();console.log(S().message);assert.match(S().message,/태그 아웃/);
q.reset('c',0);S().zone=6;S().pitch=2;q.action();step(1.15);assert.equal(S().phase,'decision');step(.4);q.send('a');finish();console.log(S().message);assert.match(S().message,/세이프/);
console.log('PASS eight defensive scenarios');

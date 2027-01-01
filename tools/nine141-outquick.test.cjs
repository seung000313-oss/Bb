'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),cut=(x,y)=>html.slice(html.indexOf(x),html.indexOf(y,html.indexOf(x)));
const c=vm.createContext({});
vm.runInContext(`
const BL=27.44,BASES=[[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4]],HOME=[0,0,0],bagDistance=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),lerp=(a,b,t)=>a+(b-a)*t;
const NET={on:false},POSK={};const planOK=()=>true;
let NOW=0,G={outs:0,inning:1,half:0,innings:9,bases:[null,null,null]},st={mode:'inplay',hit:null,hitT0:100,until:100};
const inn={textContent:''},events=[],dots=Array.from({length:3},()=>({classList:{toggle(){}}}));
const document={getElementById:()=>inn,querySelectorAll:()=>dots};
function showBanner(t,c,s){events.push({t,c,s})}
`+cut('function kfAt(K,t)','function buildPlay(')+cut('function n9GroundOutLabel(', 'function applyGroundPlay(')+cut('function n9ResultCaption(', 'function finishPitch(')+cut('function n9TagContactAt(', '/* 선수 교체 실행')+`
globalThis.api={calls:n9TimedOutCalls,deadline:n9OutPresentationDeadline,hud:n9PlayOutHUD,configure:(h,o,until=100)=>{G.outs=o;st.hit=h;st.until=until;NOW=100;events.length=0;inn.textContent='';},
 now:t=>NOW=100+t,observed:()=>({outs:G.outs,text:inn.textContent,banners:events.slice(),until:st.until}),st};
`,c);
const q=c.api,arr=x=>JSON.parse(JSON.stringify(x));
test('ordinary ground and caught fly display the exact out without advancing G.outs or repeating the call',()=>{
 for(const h of [{res:'OUT',how:'GO',T:1,force:{legs:[{base:0,out:true,t1:2.4}]}},{res:'OUT',how:'FO',T:4}]){
  q.configure(h,0);const t=q.calls(h,0)[0].at;
  q.now(t-.01);q.hud();a.equal(q.observed().banners.length,0);
  q.now(t+.01);q.hud();a.equal(q.observed().banners.length,1);a.equal(q.observed().banners[0].t,h.how==='GO'?'땅볼 아웃':'뜬공 아웃');a.match(q.observed().text,/1아웃/);a.equal(q.observed().outs,0);
  q.hud();a.equal(q.observed().banners.length,1);q.deadline(h);a.ok(q.observed().until>=100+t+.72-1e-8);
 }
});
test('force and appeal preserve intermediate calls and skip erroneous or unresolved throws',()=>{
 const dp={res:'OUT',how:'GO',T:1,force:{legs:[{base:1,out:true,t1:2.2},{base:0,out:true,t1:3.4}]}};
 a.deepEqual(arr(q.calls(dp,0).map(x=>x.at)),[2.2,3.4]);
 a.deepEqual(arr(q.calls({...dp,te:{i:1}},0).map(x=>x.at)),[2.2]);
 a.equal(q.calls({...dp,err:true},0).length,0);
 a.equal(q.calls({force:{legs:[{base:3,out:true,t1:2.2,callAt:null}]}},0).length,0);
 const appeal={res:'OUT',how:'LO',T:1.1,n9Retouch:{legs:[{base:0,out:true,t1:2.7,callAt:2.7}]}};
 a.deepEqual(arr(q.calls(appeal,0).map(x=>x.at)),[1.1,2.7]);
});
test('tag call at runner arrival; third out clears trailing choreography but active tag-up never stops after the earlier catch',()=>{
 const h={res:'OUT',how:'FO',T:3.5,plan:{kind:'fo',out:{i:2,d:3}},play:{legs:[{b:[0,1,0],t1:6}],R:[null,null,{out:true,K:[[3.5,3*27.44],[6.3,4*27.44],[6.9,4*27.44]]}]}};
 a.deepEqual(arr(q.calls(h,0).map(x=>x.at)),[3.5,6.3]);
 q.configure(h,0,107.25);q.deadline(h);a.equal(q.observed().until,107.25);
 q.configure(h,2,114);q.deadline(h);a.equal(q.observed().until,104.22);
 a.equal(q.calls({...h,err:true},0).length,0);
 a.equal(q.calls({res:'OUT',how:'IF',T:2,err:true,iff:true},0).length,1);
});
test('retirement motion remains available but no complete dugout run or dead-ball chase camera delays the next pitch',()=>{
 a.match(cut('function n9InitRetiredRunner(', 'function n9DrawRetiredRunner'),/n9RetireRoute=route/);
 a.doesNotMatch(cut('function n9InitRetiredRunner(', 'function n9DrawRetiredRunner'),/route\.end/);
 a.doesNotMatch(cut('function n9BattedBallCamera(', '// Career steal:'),/retired-batter/);
});

test('double play draws the distinct final label, not a generic OUT on the first leg',()=>{const h={res:'OUT',how:'GO',T:1,force:{legs:[{base:1,out:true,t1:2.2},{base:0,out:true,t1:3.4}]}};q.configure(h,0);q.now(2.3);q.hud();a.equal(q.observed().banners.length,0);a.match(q.observed().text,/1아웃/);q.now(3.4);q.hud();a.equal(q.observed().banners.length,1);a.equal(q.observed().banners[0].t,'병살타');a.doesNotMatch(q.observed().banners[0].s,/병살/);q.hud();a.equal(q.observed().banners.length,1);});
test('commit does not reanimate a result already presented and unresolved results retain normal path',()=>{const x=cut('function finishPitch(', '/* 렌더링 품질');a.match(x,/early.text===txt&&early.cls===cls/);a.match(x,/if\(quietOut\).*else showBanner\(txt,cls,sub\)/s);a.doesNotMatch(cut('function n9PlayOutHUD(', '/* 선수 교체 실행'),/['"]아웃!['"]/);});

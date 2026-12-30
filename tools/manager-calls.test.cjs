'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const html=read('index.html'),app=read('manager/ui/app.js'),bundle=read('assets/manager.js');
for(const f of ['manager/core/match.js','manager/core/save.js','manager/ui/watch.js','manager/ui/app.js'])test('built manager uses exact '+f,()=>assert.ok(bundle.includes(read(f).trimEnd()+';')));
const ctx={};vm.createContext(ctx);vm.runInContext(app.slice(app.indexOf('  function word('),app.indexOf('  function evText(')),ctx);
test('approved manager result vocabulary and walkoff prefix',()=>{
 const examples=[
  [{res:'1B'},'안타'],[{res:'1B',how:'IFH'},'내야안타'],[{res:'1B',how:'BUNT'},'내야안타'],[{res:'2B'},'2루타'],[{res:'3B'},'3루타'],
  [{res:'K',looking:true},'루킹 삼진'],[{res:'K'},'헛스윙 삼진'],[{res:'OUT',type:'gb',dp:true},'병살타'],[{res:'OUT',type:'gb',dp:true,tp:true},'삼중살'],[{res:'OUT',type:'ld',tp:true},'삼중살'],[{res:'OUT',type:'gb',dp:false,tp:false},'땅볼 아웃'],[{res:'1B',dp:true},'안타'],[{res:'OUT',how:'LO'},'뜬공 아웃'],[{res:'OUT',how:'FO'},'뜬공 아웃'],
  [{res:'E'},'실책 출루'],[{res:'BB',ibb:true},'볼넷'],[{res:'HBP'},'몸에 맞는 공'],[{res:'WP'},'폭투 득점'],[{res:'SB'},'도루 성공'],[{res:'CS'},'도루 아웃'],
  ...['솔로 홈런','투런 홈런','쓰리런 홈런','그랜드슬램'].map((t,i)=>[{res:'HR',runs:i+1},t]),[{res:'HR',ipr:true},'그라운드 홈런'],
  [{res:'OUT',sf:true},'희생타'],[{res:'SH'},'희생번트 성공'],[{res:'OUT',how:'BUNTX'},'희생번트 실패'],
  [{res:'HS'},'홈스틸 성공'],[{res:'CS',steal:{double:true}},'홈스틸 실패'],[{res:'DS'},'더블스틸 성공'],[{res:'RUNDOWN'},'런다운 아웃']
 ];for(const [e,t] of examples){assert.equal(ctx.word(e),t);assert.equal(ctx.word({...e,walk:true}),'끝내기 '+t)}
});
for(const caption of ['희생타','병살타','삼중살'])test('one authoritative manager out banner for '+caption+' at final confirmed catch, then commit stays silent even after a cut',()=>{
 const calls=[],banner={t:'',s:''};const inn={textContent:''},count=caption==='삼중살'?3:caption==='병살타'?2:1, timeline=Array.from({length:count},(_,i)=>({at:1.2+i*.4}));
 const h={n9ManagerResult:{text:caption,sub:'+1점'},how:'FO'};
 const c={NOW:0,G:{manager:true,outs:0,half:0,inning:1},st:{mode:'inplay',hit:h,hitT0:0},n9TimedOutCalls:()=>timeline,showBanner(t,cls,sub){calls.push({t,cls,sub});banner.t=t;banner.s=sub},document:{getElementById:()=>inn,querySelectorAll:()=>[]},POSK:{},console,paLogPush(){},cutOn:()=>false,$:()=>({querySelector:s=>s==='.t'?{textContent:banner.t}:{set textContent(x){banner.s=x}}}),sndBanner(){},showPinfo(){},updateHUD(){}};
 vm.createContext(c);
 vm.runInContext(html.slice(html.indexOf('function n9PlayOutHUD('),html.indexOf('/* 선수 교체 실행',html.indexOf('function n9PlayOutHUD(')))+html.slice(html.indexOf('function finishPitch('),html.indexOf('/* 렌더링 품질',html.indexOf('function finishPitch('))),c);
 c.NOW=1.19;c.n9PlayOutHUD();assert.equal(calls.length,0);
 for(let i=0;i<count-1;i++){c.NOW=timeline[i].at;c.n9PlayOutHUD();assert.equal(calls.length,0);assert.equal(inn.textContent,'▲1회 '+(i+1)+'아웃');}
 c.NOW=timeline.at(-1).at;c.n9PlayOutHUD();c.n9PlayOutHUD();assert.equal(calls.length,1);assert.equal(calls[0].t,caption);assert.equal(inn.textContent,'▲1회 '+count+'아웃');
 c.st.n9ManagerEarlyResult=c.st.hit.n9EarlyResult;c.st.hit=null;c.G.outs=count;c.NOW=3;c.finishPitch(caption,'out',true,'+1점');assert.equal(calls.length,1);
});
test('1st/3rd command is separate from ordinary 1st/2nd and requires both runners',()=>{
 const src=html.slice(html.indexOf('function stealPick('),html.indexOf('function baseTap('));
 const c={G:{bases:[{},null,{}],stealReq:13},NET:{on:false},hasTrait:()=>false,stlOK:()=>false,canStealThird:()=>true};
 vm.createContext(c);vm.runInContext(src,c);
 assert.equal(c.stealPick(),13);assert.equal(c.G.stealReq,0);
 c.G.stealReq=13;c.G.bases=[{}, {}, {}];assert.equal(c.stealPick(),0);
 c.G.stealReq=13;c.G.bases=[{},null,{}];c.NET.on=true;assert.equal(c.stealPick(),13); // all modes, including PvP; host validates runner occupancy
 c.NET.on=false;c.G.stealReq=12;c.G.bases=[{},{b:{}},null];assert.equal(c.stealPick(),12);
});

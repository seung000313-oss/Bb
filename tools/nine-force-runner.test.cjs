'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const a=src.indexOf('function n9ForcedRunnerFrame('),b=src.indexOf('function n9DrawForceFrame(');
assert(a>=0&&b>a);
const ns={BASES:[[19.4,0,19.4],[0,0,38.8],[-19.4,0,19.4]],HOME:[0,0,0],BL:27.44,clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),ease:x=>x*x*(3-2*x),bagDistance:(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2])};
vm.runInNewContext(src.slice(a,b),ns);
const F=ns.n9ForcedRunnerFrame,dist=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
test('6-4-3: retired runner continues moving after the 2B force call, without changing the out timestamp',()=> {
 const reach=4.15,call=2.55,prior=F(0,1,reach,call-.01,call),at=F(0,1,reach,call,call),after=F(0,1,reach,call+.2,call);
 assert(dist(prior.p,at.p)<.1);assert(dist(at.p,after.p)>1);assert(after.speed>5);
 const bag=F(0,1,reach,reach,call),ending=F(0,1,reach,reach+1.05,call),later=F(0,1,reach,reach+1.4,call);
 assert(dist(bag.p,ns.BASES[1])>.75,'peel out from cover player');assert(ending.speed<1e-8);
 assert(dist(bag.p,ending.p)>2);assert(dist(ending.p,later.p)<.01);
});
test('2B runner advancing to third keeps running on force out; safe runner never overruns',()=>{
 const reach=4.2,call=3.4,p=F(1,2,reach,call,call),after=F(1,2,reach,call+.25,call);
 assert(dist(p.p,after.p)>1.4);
 const safeAt=F(1,2,reach,reach+.35,null);assert(dist(safeAt.p,ns.BASES[2])<1e-6);assert.equal(safeAt.speed,0);
});
test('all force-run visuals preserve timing and do not extend the play; queued third out or throw errors stay separate',()=>{
 assert(src.includes('const validOut=leg?.out===true&&(!st.hit.te||ground.legs.indexOf(leg)<st.hit.te.i)'));
 assert(src.includes('if(forceMotion){const frame=n9ForcedRunnerFrame'));
 assert(src.includes('const elapsed=r.out?tt:Math.min(tt,r.stop??tt)'));
 assert(src.includes('if(G.outs+calls.length>=3){st.until=st.hitT0+last+.72;return}'));
 assert(!src.slice(a,b).includes('st.until'));
});
test('single normal gameplay caption vocabulary and walk-off labels',()=>{
 const x=src.indexOf('function n9ResultCaption('),y=src.indexOf('function finishPitch(',x), c={};
 vm.runInNewContext(src.slice(x,y),c);
 const caption=(t,cls,o={})=>c.n9ResultCaption(t,cls,o).text;
 for(const [text,cls,want] of [
 ['병살타!','out','땅볼 아웃'],['직선타 병살!','out','뜬공 아웃'],['내야 플라이','out','뜬공 아웃'],['플라이 아웃','out','뜬공 아웃'],
 ['루킹 삼진!','k','루킹 삼진'],['삼진!','k','헛스윙 삼진'],['번트 헛스윙 삼진!','k','헛스윙 삼진'],['고의사구','ball','볼넷'],['몸에 맞는 공!','k','몸에 맞는 공'],
 ['끝내기 안타!','hit','끝내기 안타'],['내야안타!','hit','내야안타'],['2루타!!','hit','2루타'],['3루타!','hit','3루타'],['그랜드슬램!!','hr','그랜드슬램'],['투런 홈런!!','hr','투런 홈런'],['그라운드 홈런!!','hr','그라운드 홈런'],
 ['견제 악송구!','hit','실책 출루'],['2B 실책 출루 · 2루 진루','hit','실책 출루'],['희생플라이!','out','희생타'],['희생번트 성공','hit','희생번트 성공'],['번트 아웃','out','희생번트 실패'],
 ['도루사!','out','도루 아웃'],['홈스틸 실패!','out','홈스틸 실패'],['런다운 아웃!','out','런다운 아웃'],['BALL','ball','볼'],['STRIKE','strike','스트라이크'],['헛스윙!','strike','헛스윙'],['번트 파울','foul','파울']]){
  assert.equal(caption(text,cls),want,text);
 }
 assert.equal(caption('BALL','ball',{wp:'👟 더블스틸 홈인',paEnd:false,walkoff:true}),'끝내기 더블스틸 성공');
 assert.equal(caption('STRIKE','strike',{wp:'폭투 +1점',paEnd:false}),'폭투 득점');
 assert.equal(caption('BALL','ball',{wp:'도루사',paEnd:false}),'도루 아웃');
 assert.equal(caption('안타!','hit',{walkoff:true}),'끝내기 안타');
 assert.equal(caption('병살타!','out'),caption('땅볼 병살 · 2루→1루','out'));
 assert(src.includes("h.n9EarlyResult={text:result.text,cls:'out'}"));
 assert(src.includes("const quietOut=!!early&&early.text===txt&&early.cls===cls"));
 assert(src.includes("sub=k+'K'+"));
 assert(src.includes("v===13&&B[0]&&!B[1]&&B[2]"));
});

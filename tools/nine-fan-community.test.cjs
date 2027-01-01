'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const N=require('../career/core/news.js'), R=require('../career/core/records.js'),{createRng}=require('../career/core/rng.js');
const clubs=Array.from({length:10},(_,i)=>({id:'c'+i,name:'구단'+i}));
function ctx(seed,late){
 const day=late?130:12,players=[],facts={};
 for(let i=0;i<10;i++)for(let j=0;j<17;j++){
  const id=i+'-'+j, isP=j<7, role=isP?(j<4?'SP':'RP'):null, club='c'+i;
  const name='선수'+i+'_'+j, good=j%2===0,foreign=j===2||j===8;
  const p={id,name,club,isP,role,pos:isP?null:['C','CF','LF','RF','SS','2B','3B','1B','DH'][j%9],age:23+j%12,foreignCategory:foreign?'ordinary':undefined};
  players.push(p);facts[id]={id,name,teamId:club,team:'구단'+i,side:isP?'P':'B',foreign,age:p.age,has:true,sample:late,form:good?'good':'poor',games:day,line:isP?'평균자책점 '+(good?'2.25':'5.40')+', '+(late?good?'12':'5':'1')+'승 1패':('타율 '+(good?'.240':'.210')+', '+(late?good?'32':'7':'1')+'홈런, OPS '+(good?'.900':'.550')),wrcPlus:good?145:62};
 }
 return {state:{player:{name:'구단0',history:[{season:1,team:'c0'}]},records:[]},seasonNo:1,year:2027,cid:'fan'+seed,rng:createRng,latest:true,teamName:id=>clubs.find(c=>c.id===id)?.name||'',clubs,notices:[],snapshot:{players,prospects:[]},playerFacts:facts,leaguePlayers:Object.values(facts),managerDay:day,liveTeamRows:clubs.map((c,i)=>({team:c.id,rank:i+1,w:Math.floor(day/2)+5-i,l:Math.ceil(day/2)-5+i,d:0})),follow:()=>false};
}
test('Early season actual sample size prevents blame, playoff math and fabricated milestones',()=>{
 const c=ctx(1,false),p=N.managerFeed(c,true).filter(x=>x.fanVoice);
 assert.ok(p.length>100);
 assert.ok(!p.some(x=>/30홈런 넘겼다|두자릿수 승수 채웠네|가을야구 경우의 수|5위와 \d/.test(x.title+' '+x.body)));
 assert.ok(p.filter(x=>['statBat','statPitch'].includes(x.templateType)).every(x=>x.stance==='question'));
});
test('Late season fandom, split opinions, evidence-gated numbers and depth variety',()=>{
 let total=0,fan=0,nums=0,playoffs=0,debate=0,milestones=0,backups=0,maxBodyRepeat=0;
 for(let seed=0;seed<12;seed++){
  const p=N.managerFeed(ctx(seed,true),true);
  assert.deepEqual(p,N.managerFeed(ctx(seed,true),true));
  const firstBodies=new Map();for(const x of p.slice(0,20)){if(x.body)firstBodies.set(x.body,(firstBodies.get(x.body)||0)+1);}maxBodyRepeat=Math.max(maxBodyRepeat,...firstBodies.values());
  for(const x of p.slice(0,50)){
   total++;if(x.fanVoice)fan++;
   if(/(?:타율|OPS|평균자책점)\s+\.?\d|\d+홈런|\d+승/.test(x.title+' '+x.body))nums++;
  }
  for(const x of p.filter(x=>x.fanVoice)){
   if(/남은 14경기/.test(x.body))playoffs++;
   if(/타율만|OPS면/.test(x.title))debate++;
   if(/32홈런|12승|2점대 ERA/.test(x.title+' '+x.body))milestones++;
   if(/뎁스|백업|선발 후보/.test(x.title+' '+x.body))backups++;
   assert(!/[·•]|เกม 능력치/.test(x.title+x.body));
   assert(x.comments.some(c=>c.stance===x.stance||c.sticker));
  }
 }
 console.log({total,fan,nums,playoffs,debate,milestones,backups,maxBodyRepeat});assert(maxBodyRepeat<3);
 assert(fan/total>.65);assert(nums/total<.2);assert(playoffs>0&&debate>0&&milestones>0&&backups>0);
});

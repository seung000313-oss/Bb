import {Five} from './engine.mjs';
import {recordCareerMatch} from '../r41/basketball.mjs';

const digest=s=>{let h=2166136261;for(const ch of String(s))h=Math.imul(h^ch.codePointAt(0),16777619)>>>0;return h;};
const seeded=n=>()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
const point=(p,x,y,heading)=>Object.assign(p,{x,y,heading,vx:0,vy:0});
const plans=[
 {label:'윙 공격',side:0,time:26,clock:8,idea:'외곽에서 시작합니다. 열린 슛이나 패스를 찾으세요.'},
 {label:'한 번의 수비',side:1,time:16,clock:8,idea:'상대의 골밑 진입을 막거나 스틸로 공격권을 빼앗으세요.'},
 {label:'마지막 공격',side:0,time:6.5,clock:6.5,idea:'남은 시간 안에 슛을 올리세요. 결과가 그대로 최종 점수에 반영됩니다.'}
];
// Deterministic start, not fabricated player statistics from the omitted time.
// All possessions after the set-up are the original basketball engine.
export function momentOpening(fixture,identity=''){
 const h=digest(fixture.id+'|'+identity+'|FB4');
 return {seed:h,flip:h%2?1:-1,score:[24+(h%8),25+(h%8)+((h>>>6)%3)]};
}
export class CareerMoments extends Five{
 constructor(rosters,options={}){
   const {fixture,identity}=options;
   if(!fixture?.id||!Number.isInteger(options.career)||options.career<0||options.career>4)throw Error('커리어 경기 또는 선수가 없습니다.');
   const start=momentOpening(fixture,identity);
   super(rosters,{...options,rng:options.rng||seeded(start.seed),mode:'nba',autoplay:false});
   this.moments=true;this.opening=start.score.slice();this.score=start.score.slice();
   this.flip=start.flip;this.scenes=plans;this.report=[];this.completed=false;
   this.loadMoment(0);
 }
 get scene(){return this.scenes[this.index];}
 loadMoment(i){
   this.index=i;const sc=this.scene;
   this.restart(sc.side);
   this.period=4;this.time=sc.time;this.timer=sc.clock;
   this.done=false;this.over=false;this.ft=null;this.net=null;this.shotFeedback=null;
   this.front=true;this.waiting=true;this.started=false;
   this.beforeScore=[...this.score];this.beforeStats={...this.careerStats};
   const me=this.team(0)[this.career],enemy=this.team(1),away=sc.side===1,dir=away?-1:1,s=this.flip;
   const spots=i===0?[[686,270-156*s],[681,270+150*s],[745,270-74*s],[755,270+85*s],[824,270+8*s]]:
     i===1?[[228,270+66*s],[250,270-185*s],[202,275+121*s],[170,256-104*s],[128,276-30*s]]:
     [[714,270+53*s],[712,270-150*s],[742,270+171*s],[777,270-81*s],[813,270+5*s]];
   const own=away?enemy:this.team(0),def=away?this.team(0):enemy;
   const ix=away?0:this.career;
   const attack=[own[ix],...own.filter(p=>p.i!==ix)],guards=[away?me:def[0],...def.filter(p=>p!==(away?me:def[0]))];
   const nudge=away?[[36,-17],[-35,13],[-23,-28],[-23,24],[-15,14]]:
     i===0?[[62,-15],[51,16],[38,-15],[36,19],[18,-29]]:[[46,-10],[39,18],[29,-20],[35,8],[19,-22]];
   for(let j=0;j<5;j++){
     const [x,y]=spots[j],[dx,dy]=nudge[j];
     point(attack[j],x,y,dir*Math.PI/2);
     // The player defender is between the opponent and the rim, facing the ball.
     point(guards[j],x+dx,y+dy*s,-dir*Math.PI/2);
   }
   if(away)point(me,attack[0].x-24,attack[0].y+9*s,Math.PI/2);
   this.setOwner(sc.side,ix);this.selected=this.career;this.timer=sc.clock;
   this.msg=sc.label;
 }
 startScene(){
   if(!this.waiting||this.over)return false;
   if(this.report.length>this.index)this.loadMoment(this.index+1);
   this.waiting=false;this.started=true;this.msg=this.scene.label+' · 시작';
   return true;
 }
 finishScene(why){
   if(this.waiting||!this.started||this.over||this.report.length!==this.index)return false;
   const gained=[this.score[0]-this.beforeScore[0],this.score[1]-this.beforeScore[1]];
   const side=this.scene.side;
   const result={label:this.scene.label,side,points:gained,
     won:side===0?gained[0]>0:gained[1]===0,why,
     own:{pts:this.careerStats.pts-this.beforeStats.pts,ast:this.careerStats.ast-this.beforeStats.ast,
       stl:this.careerStats.stl-this.beforeStats.stl,blk:this.careerStats.blk-this.beforeStats.blk}};
   this.report.push(result);this.charge=null;
   if(this.index+1===this.scenes.length){
     this.completed=true;this.over=true;this.done=true;this.waiting=false;
     this.msg='승부 장면 완료';
   }else{
     this.waiting=true;
     this.msg=side===0?(gained[0]+'득점'):(gained[1]?'상대 '+gained[1]+'득점':'수비 성공');
   }
   return true;
 }
 endPeriod(){this.finishScene('종료 버저');}
 afterPossession(){
   if(this.ft||this.flight?.kind==='shot'||this.flight?.kind==='net'||this.flight?.kind==='rebound')return false;
   if(this.t!==this.scene.side)return this.finishScene('공격권 전환');
   if(this.time<=0&&!this.flight)return this.finishScene('종료 버저');
   return false;
 }
 tick(dt,input){
   if(this.waiting||this.over||this.afterPossession())return;
   super.tick(dt,input);
   if(!this.waiting&&!this.over)this.afterPossession();
 }
}

export function settleMoments(p,g,{club,opponent,teams}){
 if(!p||!g?.moments||!g.completed||!g.over||g.report.length!==g.scenes.length||!g.profile?.fixture?.id)return p;
 return recordCareerMatch(p,g.profile.fixture.id,{club,opponent,
  margin:g.score[0]-g.score[1],stats:g.careerStats,teams});
}

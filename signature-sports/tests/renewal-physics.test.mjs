import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPack,loadEleven,elevenData,side11 } from './helpers.mjs';
import * as G11 from '../core/eleven/game.mjs';
import * as G5 from '../core/five/game.mjs';
import { dribbleKind, shotMotion, step as step5 } from '../core/five/play.mjs';
import { createMatch, place, skillName, step as step11 } from '../core/eleven/match.mjs';
import { kick, shoot, doPass } from '../core/eleven/ball.mjs';
const C=loadPack(), T=elevenData().tuning, lv=T.levels.normal, idle={mx:0,my:0,a:false,b:false,c:false,to:-1};
const new5=(seed=1)=>({...G5.newGame({us:0,them:1,seed},C),tipPending:false});
const new11=(seed=1)=>createMatch({squads:[side11(80),side11(80)],levels:[lv,lv],clock:60,seed},T);
test('Five 24초 / 공격 리바운드 14초 / 종료 직전 실제 남은 시간',()=>{
 const m=new5();assert.equal(G5.open(m,C).clock,24);assert.equal(G5.open({...m,again:1},C).clock,14);assert.equal(G5.open({...m,left:0.1},C).clock,0.1);
});
test('Five 크로스오버/스핀/스텝백과 슛 모션이 구별된다',()=>{
 assert.equal(dribbleKind(1,0),'cross');assert.equal(dribbleKind(0,-1),'spin');assert.equal(dribbleKind(0,1),'stepback');
 const s=G5.open({...new5(),poss:0},C), a=s.off[0];a.h=200;a.r={...a.r,finish:88};a.vx=3;
 assert.equal(shotMotion(a,{zone:'rim',dist:1.5,contest:0.1}),'dunk');
 assert.equal(shotMotion(a,{zone:'rim',dist:1.5,contest:0.9}),'layup');
 assert.equal(shotMotion(a,{zone:'mid',dist:4,contest:0.1}),'jumper');
 step5(s,{mx:0,my:1,move:true});assert.equal(a.action.kind,'stepback');assert(a.by>0);
});
function prepared5(seed=1, foul=false){
 const m={...new5(seed),poss:0},s=G5.open(m,C),a=s.off[0],d=s.def[0];
 a.x=0;a.y=6;d.x=0.3;d.y=6; step5(s,{mx:0,my:0,shoot:true}); s.shot.t=s.shot.ideal; d.x=a.x+0.45;d.y=a.y; d.jump=0.2;
 s.rng.chance=()=>foul;
 step5(s,{mx:0,my:0,shoot:false});return {s,m};
}
test('Five 슈팅파울 자유투 시퀀스와 득점·FG·FT·PF 기록이 일치',()=>{
 const {s,m}=prepared5(1,true); assert.equal(s.result.kind,'foul');assert(s.result.fta>=2);assert.equal(s.result.fga,0);let free=false;
 for(let i=0;i<500&&!s.out;i++){step5(s,{});free ||= s.phase==='freeThrow';}
 assert(free&&s.out);const n=G5.commit(m,s.out,s.releaseTime,C),row=n.pl[`0-${s.out.key}`],d=n.pl[`1-${s.out.foulBy}`];
 assert.equal(row[0],row[5]*2+row[7]+row[9]);assert.equal(row[9],s.out.ftm);assert.equal(row[10],s.out.fta);assert.equal(d[11],1);
});
test('Five 빗나간 공은 공간·능력으로 리바운드 선수를 선택하고 같은 선수에게 기록',()=>{
 const {s,m}=prepared5(4,false);assert.equal(s.result.kind,'miss');assert([0,1].includes(s.result.reboundTeam));assert(Number.isInteger(s.result.reboundKey));let seen=false;
 for(let i=0;i<500&&!s.out;i++){step5(s,{});seen ||= s.phase==='rebound';}
 assert(seen&&s.out); const n=G5.commit(m,s.out,s.finishTime,C),t=s.out.reboundTeam;assert.equal(n.pl[`${t}-${s.out.reboundKey}`][1],1);assert.equal(n.poss,t);assert.equal(n.again,t===0?1:0);
});
test('Five 구버전 9열 기록 보존 및 신규 기록 기본값',()=>{
 const m=new5();m.pl['0-0']=[2,0,0,0,0,1,1,0,0];const n=G5.cleanGame(m,C);assert.deepEqual(n.pl['0-0'],[2,0,0,0,0,1,1,0,0,0,0,0]);
});
test('Eleven 코너킥 재개 전 공 소유권·위치·시간이 보호된다',()=>{
 const s=new11();place(s,{kind:'corner',team:0,x:33.6,y:0.4});const h=s.ball.owner;
 for(let i=0;i<180;i++){Object.assign(s.p[12],{x:33.6,y:0.5,reach:0});step11(s,idle);assert.equal(s.ball.owner,h);assert(s.set);}
 assert.equal(s.clock,60);assert.equal(s.ball.x,33.6);assert.equal(s.ball.y,0.4);
 let target=s.p.find(p=>p.team===0&&p.slot&&p.id!==h);
 step11(s,{...idle,to:target.id});assert.equal(s.set,null);assert(s.ball.owner<0);assert.equal(s.ball.restartBy,h);
});
test('Eleven 실제 방향별 기술과 역사 선수 시그니처 기술이 구별된다',()=>{
 const s=new11(),p=s.p[9];p.dir={x:0,y:-1};p.r={...p.r,dribble:90};
 assert.equal(skillName(p,0,-1),'knockon');assert.equal(skillName(p,0,1),'cruyff');assert.equal(skillName(p,1,0),'marseille');
 p.signatureSkill='scissors';assert.equal(skillName(p,0,0),'scissors');assert.equal(skillName(p,1,0,'phantom'),'phantom');
 s.me=p.id;s.set=null;s.tick=10;Object.assign(s.ball,{owner:p.id,last:p.id});Object.assign(p,{x:0,y:50,cool:0});
 step11(s,{...idle,c:true,skill:'marseille',mx:1});assert.equal(p.action?.kind,'marseille');assert(p.burst>0);
});
test('Eleven 파울과 페널티킥: 박스 안 뒤쪽 접촉 시 페널티킥, 실제 표시 위치',()=>{
 const s=new11();s.set=null;s.tick=99;s.me=2;const a=s.p[20],d=s.p[2];Object.assign(a,{x:0,y:100,dir:{x:0,y:1}});Object.assign(d,{x:0,y:99.3,reach:0,stun:0});Object.assign(s.ball,{owner:a.id,last:a.id,x:a.x,y:a.y,kind:'held'});
 s.rng.chance=()=>true;step11(s,{...idle,a:true});assert.equal(s.phase,'dead');assert.equal(s.next.kind,'penalty');assert.equal(s.next.team,1);assert.equal(s.stat[0].foul,1);assert.equal(s.stat[1].penalty,1);
 place(s,s.next);assert.equal(s.ball.y,94);assert.equal(s.p[0].y,105);assert.equal(s.ball.owner,20);
});
test('Eleven 실제 골이 예상 유효슛과 불일치하면 실제 골과 일치하도록 기록',()=>{
 const s=new11();s.set=null;s.tick=100;for(const p of s.p){p.x=30;p.y=60;p.again=1;p.vx=p.vy=0;}
 s.stat[0].shots=1;s.shot={by:9,team:0,on:false,save:false,t:2,t0:0};Object.assign(s.ball,{owner:-1,last:9,kind:'shot',x:0,y:0.03,z:1,vx:0,vy:-15,vz:0,indirect:false,spin:0});step11(s,null);assert.equal(s.stat[0].goals,1);assert.equal(s.stat[0].on,1);
});
test('Eleven 감아차기는 독립 공 회전 및 킥 상태를 사용',()=>{
 const s=new11();place(s,{kind:'free',team:0,x:4,y:17,direct:true}); const a=s.p[s.ball.owner];shoot(s,a,'perfect',1,false,'finesse');
 assert.equal(s.shot.style,'finesse');assert(Math.abs(s.ball.spin)>0.1);assert.equal(a.action.kind,'kick');assert.equal(s.ball.restartBy,a.id);
});

test('Eleven 실제 프레임에서 예측 유효슈팅이 넓게 빗나가면 유효슈팅 취소',()=>{
 const s=new11();s.set=null;s.tick=100;for(const p of s.p){p.x=30;p.y=60;p.again=1;p.vx=p.vy=0;}
 s.stat[0].shots=1;s.stat[0].on=1;s.shot={by:9,team:0,on:true,save:false,t:2,t0:0};Object.assign(s.ball,{owner:-1,last:9,kind:'shot',x:9,y:0.03,z:1,vx:0,vy:-15,vz:0,indirect:false,spin:0});step11(s,null);assert.equal(s.stat[0].goals,0);assert.equal(s.stat[0].on,0);assert.equal(s.stat[0].shots,1);
});
test('Eleven 2/3분 기존 전술 유지, 5분 경기 재개해도 장시간 빌드업 유지·직접 조작 속도 보존',()=>{
 const pack=loadEleven(),m=G11.newGame({us:0,them:1,len:5,seed:123},pack);
 assert.equal(G11.open({...m,left:45},pack).longBuild,1);
 for(const len of [2,3])assert.equal(G11.open({...m,len,left:45},pack).longBuild,0);
 const make=duration=>{const s=createMatch({squads:[side11(80),side11(80)],levels:[lv,lv],clock:60,duration,seed:5},T);s.set=null;s.tick=9999;s.me=9;for(const p of s.p){Object.assign(p,{x:25+p.id%3,y:78+p.id,vx:0,vy:0,go:{x:30,y:90,v:0}});}const p=s.p[9];Object.assign(p,{x:0,y:50,dir:{x:0,y:-1}});Object.assign(s.ball,{owner:p.id,last:p.id,x:0,y:49.5,kind:'held'});for(let i=0;i<25;i++)step11(s,{...idle,my:-1,sprint:true});return [p.x,p.y,p.vx,p.vy];};assert.deepEqual(make(180),make(300));
});

test('Eleven 긴 경기 CPU 피로 조정은 직접 입력 슛·패스 궤적을 그대로 유지',()=>{
 const make=(duration)=>{const s=createMatch({squads:[side11(80),side11(80)],levels:[lv,lv],clock:60,duration,seed:9},T);place(s,{kind:'free',team:0,x:4,y:18,direct:true});s.longFatigue=1;s.human=s.ball.owner;return s;};
 const shot=(duration)=>{const s=make(duration),p=s.p[s.ball.owner];shoot(s,p,'perfect',1,false,'finesse');return [s.ball.vx,s.ball.vy,s.ball.vz,s.ball.spin,s.shot.xg];};
 const pass=(duration)=>{const s=make(duration),p=s.p[s.ball.owner],q=s.p.find(x=>x.team===0&&x.slot!==0&&x.id!==p.id);doPass(s,p,q,{to:{x:6,y:11},d:8,v:12,lob:false});return [s.ball.vx,s.ball.vy,s.ball.vz];};
 assert.deepEqual(shot(180),shot(300));assert.deepEqual(pass(180),pass(300));
});

import {RULES,CLOSEOUT,stealChance} from '../r41/basketball.mjs';
import {neutral,lastName} from '../r41/selection.mjs';
import {INBOUND_READY,inboundFormation,inletChoice,inboundGoal,pickHelpers,defendOffBall,planBoards,boardGoal,outletChoice} from './transition.mjs';
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export const norm=(x,y)=>{const d=Math.hypot(x,y)||1;return [x/d,y/d];};
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const OPP=t=>1-t,xy=p=>({x:p.x,y:p.y}),PI=Math.PI;
// Court coordinates: 888 × 466 world units for a 94′ × 50′ floor.
// 5′3″ baseline offset, 19′ foul line, 22′ corner, 23′9″ arc (±1.2%).
// Vertical projection is stylized to the sprites.
export const ARC=223,CORNER=206,RIM_Z=63,RIM_X=875,STRIPE=745;
const TACTICS=['auto','arc','pick','drive'];
const COVERAGE=['switch','paint','press'];
export const behindArc=(p,h)=>Math.abs(p.y-h.y)>=CORNER||dist(p,h)>=ARC;
const ledger=()=>({pts:0,fg:0,fga:0,three:0,threeA:0,ast:0,stl:0,blk:0,reb:0,orb:0,to:0,ft:0,fta:0,drive:0,fouls:0});
const waitDown=(p,k,dt)=>p[k]=Math.max(0,p[k]-dt);
const startPose=(card,t,i)=>{
 const raw=typeof card==='string'?{name:card}:card;
 return {
   ...raw, rating:{...neutral,...raw.rating},line:ledger(),t,i,x:0,y:0,vx:0,vy:0,
   boost:0,guard:0,stamina:1,reach:0,whiff:0,protect:0,screened:0,react:0,
   heading:t?-PI/2:PI/2,caughtAt:-100,hand:i%2?1:-1,turnAt:0,aiReady:0,
   phase:i*1.2,shotAt:-100,landing:0,passedAt:-100,action:'',actionEnd:0
 };
};
export class Five {
 constructor(rosters,{rng=Math.random,career=null,duration=null,mode='nba',trait='',autoplay=false,difficulty='normal',offense='auto',defense='switch'}={}){
   this.rng=rng;this.career=career;this.trait=trait;this.autoplay=autoplay;
   this.difficulty=difficulty;this.bias=difficulty==='pro'?1:difficulty==='easy'?-1:0;
   this.rules=RULES[mode]||RULES.nba;duration??=this.rules.duration;
   this.period=1;this.reachAttempts=0;
   this.fouls=[0,0];this.periodFouls=[0,0];this.ft=null;this.ftMakes=[0,0];this.ftAtt=[0,0];
   this.box=[ledger(),ledger()];this.streetCleared=true;this.score=[0,0];
   this.time=duration;this.duration=duration;
   this.careerStats={pts:0,ast:0,stl:0,blk:0,reb:0,three:0,drive:0};
   this.t=0;this.done=false;this.over=false;this.flight=null;this.tx=0;
   this.msg='팁오프';this.charge=null;this.flow=[0,0];this.lastAssist=null;
   this.shotFeedback=null;this.net=null;this.freeze=0;this.overtime=false;this.otCount=0;
   this.analytics={passes:[0,0],screens:[0,0],drives:[0,0],plans:{},types:{},trace:[]};
   this.teams=rosters.map((r,t)=>r.slice(0,this.rules.size).map((card,i)=>startPose(card,t,i)));
   if(this.teams.length!==2||this.teams.some(r=>r.length!==this.rules.size))throw Error('팀별 선수가 부족합니다.');
   this.players=this.teams.flat();this.shotLog=[];this.defend=false;
   this.reserve=[[],[]];this.queue=[];this.changes=[];this.setPlaybook(offense,defense);
   this.restart(0);
 }
 setPlaybook(offense,defense){
   this.offense=TACTICS.includes(offense)?offense:'auto';
   this.coverage=COVERAGE.includes(defense)?defense:'switch';
   this.plan=null;this.marks=null;this.helpers=null;this.markTimer=0;
 }
 registerBench(club,t=0,excluded=null){
   if(this.tx>0||this.rules.street)return false;
   const used=new Set(this.team(t).map(p=>p.id));
   this.reserve[t]=club.players.filter(p=>!used.has(p.id)&&p.id!==excluded).map(p=>startPose(p,t,-1));
   return true;
 }
 boxPlayers(t){return [...this.team(t),...this.reserve[t].filter(p=>p.played)];}
 queueChange(slot,id,t=0){
   if(this.rules.street||this.over||!this.team(t)[slot]||!t&&slot===this.career)return false;
   const target=this.reserve[t].find(p=>String(p.id)===String(id));
   if(!target||this.queue.some(v=>v.t===t&&v.target===target&&v.slot!==slot))return false;
   this.queue=this.queue.filter(v=>v.t!==t||v.slot!==slot);
   this.queue.push({slot,t,target});return true;
 }
 swapBench(){
   if(!this.queue.length)return;
   for(const {slot,t,target} of this.queue){
     const old=this.team(t)[slot],idx=this.reserve[t].indexOf(target);
     if(idx<0||!old||!t&&slot===this.career)continue;
     old.played=true;old.i=-1;target.i=slot;target.played=true;
     this.reserve[t][idx]=old;this.team(t)[slot]=target;
     this.changes.push({t,slot,out:old.id,in:target.id,when:this.tx});
   }
   this.players=this.teams.flat();this.queue=[];

 }
 team(t){return this.teams[t];}
 sel(){return this.teams[0][this.career===null?this.selected:this.career];}
 own(){return this.teams[this.t][this.idx];}
 hoop(t){return {x:t&&!this.rules.street?960-RIM_X:RIM_X,y:270};}
 dir(t){return t&&!this.rules.street?-1:1;}
 project(t,x,y){return {x:this.dir(t)>0?x:960-x,y};}
 targetInBounds(p){p.x=clamp(p.x,this.rules.street?504:38,922);p.y=clamp(p.y,38,502);return p;}
 nearest(list,p){let q=null,d=Infinity;for(const x of list){const r=dist(p,x);if(r<d){q=x;d=r;}}return q;}
 has(p,k){return p.t===0&&this.career===p.i&&this.trait===k;}
 credit(p,k,n=1){
   this.box[p.t][k]+=n;p.line[k]+=n;
   if(!p.t&&p.i===this.career&&k in this.careerStats)this.careerStats[k]+=n;
 }
 resetClock(orb=false){
   this.outlet=null;this.gather=null;
   this.timer=orb?this.rules.orb:this.rules.clock;
   this.pending=0;this.screen=null;this.cut=null;this.defend=false;this.since=0;this.possessionAge=0;
   this.lastAssist=null;this.marks=null;this.helpers=null;this.markTimer=0;this.passCount=0;
   for(const p of this.players){p.helpBlend=0;p.helpSpot=null;p.helpRole='home';}
   this.front=false;this.outTime=0;this.calledAuto=false;this.plan=null;this.nextThink=.24;this.cpuAim=null;this.lastPlanChange=0;
 }
 restart(t,{inbound=false}={}){
   this.swapBench();
   this.t=t;this.idx=0;this.streetCleared=true;this.flight=null;this.charge=null;
   this.resetClock();this.freeze=0;this.inbound=null;
   if(inbound&&!this.rules.street&&!this.done&&!this.moments&&!this.lab){
     const setup=this.inbound=inboundFormation(this);
     this.idx=setup.passer.i;
     this.selected=t?this.nearest(this.team(0),setup.passer).i:this.idx;
     for(const p of this.players)
       Object.assign(p,{boost:0,reach:0,whiff:0,protect:0,guard:0,screened:0,landing:0,action:'',actionEnd:0,aiReady:this.tx+.65});
     Object.assign(setup.passer,setup.targets.get(setup.passer),{vx:0,vy:0,heading:this.dir(t)*PI/2});
     this.msg='베이스라인 인바운드 · 패스 준비';return;
   }
   for(let i=0;i<this.rules.size;i++)for(let k=0;k<2;k++){
     const p=this.teams[k][i];
     let a=(k===t?[[200,270],[364,110],[358,430],[486,184],[540,355]]:
                      [[309,270],[476,125],[479,411],[596,213],[630,348]])[i];
     if(this.rules.street)a=(k===t?[[637,270],[736,101],[780,379]]:
                                      [[711,270],[798,149],[831,346]])[i];
     Object.assign(p,this.project(t,...a),{vx:0,vy:0,boost:0,reach:0,whiff:0,protect:0,
       guard:0,screened:0,landing:0,aiReady:this.tx+.35,action:'',actionEnd:0,
       heading:this.dir(t)*(k===t?1:-1)*PI/2,caughtAt:-100,shotAt:-100,passedAt:-100});
   }
   this.selected=0;this.own().caughtAt=this.tx;
 }
 setOwner(t,i,{reset=false,orb=false}={}){
   const prior=this.t;this.t=t;this.idx=i;this.flight=null;this.charge=null;this.inbound=null;this.outlet=null;this.gather=null;
   if(prior!==t||reset){
     this.resetClock(orb);
     if(this.rules.street)this.streetCleared=prior===t;
     if(t)this.selected=this.nearest(this.teams[0],this.own()).i;
   }
   if(!t)this.selected=i;
   this.own().caughtAt=this.tx;this.since=0;this.cpuAim=null;this.nextThink=this.possessionAge+.115;
 }
 get ready(){return !this.over&&!this.done&&!this.freeze;}
 ignite(p){
   if(p.stamina<.24||p.whiff>0||p.boost>0||p.landing>.15)return false;
   p.stamina-=.24;p.boost=(this.has(p,'burst')?.52:.37)+(p.rating.handle-70)*.0017;
   p.hand*=-1;p.turnAt=this.tx;
   if(!this.flight&&p===this.own()){this.credit(p,'drive');this.analytics.drives[p.t]++;}
   else if(p.t!==this.t)p.guard=.24;
   return true;
 }
 drive(){if(this.ready&&!this.ft&&!this.inbound&&this.ignite(this.sel()))this.msg=this.t?'수비 가속':'크로스오버';}
 protect(){
   if(!this.ready||this.ft||this.inbound||this.t||this.flight||this.sel()!==this.own())return;
   const p=this.sel();if(p.stamina<.13||p.protect>0)return;
   p.protect=.66;p.stamina-=.13;this.msg='어깨로 볼 보호';
 }
 pressShot(){
   if(!this.ready||this.inbound)return;
   if(this.ft){if(!this.ft.t&&this.sel()===this.own()&&this.ft.wait<=0)this.charge=0;return;}
   const s=this.sel();
   if(!this.t&&!this.flight&&s===this.own()){this.charge=0;return;}
   if(this.t&&s.guard<=0&&s.landing<=0){
     s.guard=.53;s.landing=.72;this.msg='점프 견제';
     const f=this.flight;
     if(f?.kind==='shot'&&!f.blocked&&f.at<.137&&dist(s,f.a)<(this.has(s,'rim')?43:32)+(s.rating.block-70)*.14){
       f.made=false;f.blocked=true;
       if(f.key&&this.shotLog.at(-1)?.key===f.key){this.shotLog.at(-1).made=false;this.shotLog.at(-1).blocked=true;}
       const impact=this.fpos();
       const deflect=this.targetInBounds({x:impact.x-this.dir(f.t)*39,y:impact.y+(this.rng()-.5)*63});
       Object.assign(f,{a:impact,b:deflect,z0:impact.z,z1:15,at:0,d:.31,arc:10});
       this.credit(s,'blk');this.msg='블록 · '+lastName(s);
     }
   }
 }
 release(){
   if(!this.ready){this.charge=null;return;}
   if(this.ft){if(this.charge!==null)this.freeThrow(this.charge);return;}
   if(this.charge!==null&&!this.flight&&!this.t&&this.sel()===this.own())this.shoot(this.charge);
   this.charge=null;
 }
 attemptReach(){
   if(!this.ready||this.ft||this.inbound||!this.t)return;
   const p=this.sel();if(p.reach>0||p.whiff>0||p.stamina<.22)return;
   p.reach=.23;p.stamina-=.11;this.reachAttempts++;this.msg='스틸 시도';
 }
 contactFoul(defender,shooter,shots=0){
   if(this.rules.street||this.ft)return false;
   this.fouls[defender.t]++;this.periodFouls[defender.t]++;this.credit(defender,'fouls');
   if(shots&&this.flight?.kind==='shot'){
     this.credit(shooter,'fga',-1);
     if(this.flight.key&&this.shotLog.at(-1)?.key===this.flight.key)this.shotLog.pop();
     if(shots===3)this.credit(shooter,'threeA',-1);
   }
   const count=shots||(this.periodFouls[defender.t]>=3?2:0);
   this.lastAssist=null;this.screen=null;this.cut=null;this.pending=0;this.setOwner(shooter.t,shooter.i);
   if(!count){this.timer=Math.max(this.timer,14);this.msg='리치인 파울 · 공격권 유지';return true;}
   this.ft={t:shooter.t,i:shooter.i,left:count,total:count,wait:.52};
   Object.assign(shooter,this.project(shooter.t,STRIPE,270),{vx:0,vy:0,heading:this.dir(shooter.t)*PI/2});
   for(let k=0;k<2;k++)this.teams[k].filter(p=>p!==shooter).forEach((p,j)=>
     Object.assign(p,this.project(shooter.t,777+j*24,270+(k===shooter.t?-1:1)*(47+j%2*23)),{vx:0,vy:0}));
   this.msg=(shots?'슈팅 파울':'팀 파울 보너스')+' · 자유투 '+count+'개';return true;
 }
 freeThrow(timing){
   const f=this.ft;if(!f||f.wait>0)return;
   const p=this.own(),delta=Math.abs(timing-.49),w=this.shotWindow(p).width;
   const human=!this.autoplay&&!f.t&&this.sel()===p;
   const made=(human&&delta<=w)||(delta<.29&&this.rng()<clamp(p.rating.ft/100+(human?.035:0)-Math.max(0,delta-w)*.91,.20,.96));
   this.ftAtt[f.t]++;this.credit(p,'fta');
   if(made){this.score[f.t]++;this.ftMakes[f.t]++;this.credit(p,'pts');this.credit(p,'ft');}
   f.left--;this.charge=null;this.msg=(made?'자유투 성공':'자유투 실패')+(f.left?' · '+f.left+'개 남음':'');
   if(f.left){f.wait=.56;return;}
   this.ft=null;
   if(made){this.restart(1-f.t,{inbound:true});if(!this.inbound)this.msg='자유투 성공 · 공격권 전환';}
   else this.rebound({t:f.t,a:xy(p),b:this.hoop(f.t),points:1});
 }
 resolveReach(p,h){
   const facing=Math.sin(p.heading)*(h.x-p.x)+Math.cos(p.heading)*(h.y-p.y),distance=dist(p,h);
   if(this.flight?.kind==='shot'&&!this.flight.blocked&&this.flight.t===h.t&&this.flight.at<.19&&distance<30)
     return this.contactFoul(p,h,this.flight.points);
   if(this.flight)return false;
   const nearestHand=dist(p,this.fpos())<distance+2;
   const r=stealChance({distance,facing:facing/(distance||1),protectedBall:h.protect>0,boosting:h.boost>0,
      stamina:p.stamina,trait:this.has(p,'pickpocket'),defenderHand:nearestHand});
   const cpu=this.autoplay||p.t!==0||p!==this.sel();
   const chance=r.chance*clamp(1+(p.rating.steal-h.rating.handle)*.011,.52,1.35)*(cpu?.397:1);
   if(this.rng()<chance){
     this.credit(p,'stl');this.credit(h,'to');this.setOwner(p.t,p.i);
     this.msg='스틸 · '+lastName(p);return true;
   }
   p.whiff=.61;
   if(distance<27&&!this.rules.street&&this.rng()<(h.protect>0||facing/(distance||1)<.22?.42:.17))return this.contactFoul(p,h);
   this.msg='스틸 실패 · '+r.reason;return false;
 }
 lane(p,q,v){
   const x=q.x-p.x,y=q.y-p.y,u=clamp(((v.x-p.x)*x+(v.y-p.y)*y)/(x*x+y*y||1),0,1);
   return [u,Math.hypot(v.x-p.x-u*x,v.y-p.y-u*y)];
 }
 receiver(p,x=0,y=0){
   if(this.inbound)return inletChoice(this,{x,y,manual:true});
   const d=this.teams[1-p.t],h=this.hoop(p.t),a=Math.hypot(x,y),[ux,uy]=norm(x,y);
   let best=null,top=-Infinity;
   for(const q of this.teams[p.t]){
     if(q===p)continue;
     const far=dist(p,q),[dx,dy]=norm(q.x-p.x,q.y-p.y),open=dist(this.nearest(d,q),q);
     const lane=Math.min(70,...d.map(v=>this.lane(p,q,v)).filter(z=>z[0]>.09&&z[0]<.91).map(z=>z[1]));
     const reach=dist(q,h),rating=behindArc(q,h)?q.rating.three:reach<115?q.rating.finish:q.rating.mid;
     const play=this.cut?.i===q.i&&this.cut.t===q.t||this.screen?.i===q.i&&this.screen.phase==='roll';
     const value=Math.min(open,90)*.82+lane*.43-far*.104-reach*.103+(a>.2?(ux*dx+uy*dy)*165:0)
             +(play?44:0)+rating*.44+(q.rating.use-72)*.37+(reach<100?20:0);
     if(value>top){top=value;best=q;}
   }
   return best;
 }
 // Direct recipient input is a request, not a teleport. It goes through the
 // same trajectory, turnover, recovery and career-owner checks as a lead pass.
 direct(slot){
   if(!this.ready||this.ft||this.lab||this.autoplay||
      !Number.isInteger(slot)||slot<0||slot>=this.teams[0].length)return false;
   const candidate=this.teams[0][slot];
   if(this.t){
     if(this.career!==null)return false;
     this.selected=slot;this.msg='수비 전환 · '+lastName(candidate);return true;
   }
   if(this.flight||this.charge!==null)return false;
   const from=this.own();
   if(candidate===from||this.career!==null&&from!==this.sel()&&candidate!==this.sel())return false;
   this.pass(from,candidate);return this.flight?.to===slot;
 }


 commandPass(x=0,y=0){
   if(!this.ready||this.ft)return;
   if(this.t){
     if(this.career===null){
       const target=this.flight?.kind==='pass'?this.flight.b:this.own();
       const q=this.nearest(this.teams[0].filter(p=>p!==this.sel()),target);
       if(q)return this.direct(q.i);
     }
     return false;
   }
   if(this.flight){if(!this.inbound&&this.flight.kind==='pass')this.pending=this.tx+.16;return;}
   const p=this.own();
   if(this.inbound){
     if(this.career!==null&&p!==this.sel()&&dist(p,this.sel())>48)this.pass(p,this.sel());
     else this.pass(p,inletChoice(this,{x,y,manual:true}));
     return;
   }
   if(this.career!==null&&p!==this.sel()){if(dist(p,this.sel())<560)this.pass(p,this.sel());return;}
   this.pass(p,Math.hypot(x,y)<.2&&this.outlet?outletChoice(this,p)||this.receiver(p):this.receiver(p,x,y));
 }
 pass(p,q){
   if(!q||p.t!==q.t||this.flight||this.done||this.freeze||p!==this.own()||p===q)return;
   const inbound=this.inbound;
   if(inbound&&inbound.time<INBOUND_READY)return;
   const a=this.fpos(),d=clamp(dist(p,q)/(837+(p.rating.pass-67)*5.6+(this.has(p,'thread')?120:0)),.13,.74);
   const b=this.targetInBounds({x:q.x+q.vx*d*.62,y:q.y+q.vy*d*.62});
   const outlet=!!this.outlet;this.outlet=null;this.gather=null;
   this.flight={kind:'pass',t:p.t,i:p.i,to:q.i,a,b,at:0,d,seen:new Set(),z0:a.z,z1:28,arc:8+dist(p,q)*.028,outlet};
   p.passedAt=this.tx;p.heading=Math.atan2(b.x-p.x,b.y-p.y);
   this.charge=null;this.msg=lastName(p)+' → '+lastName(q);this.analytics.passes[p.t]++;
   if(outlet)this.msg='아웃렛 패스 · '+lastName(q);
   if(inbound){
     this.flight.inbound=dist(a,b)>=168?'long':'short';
     this.flight.arc+=this.flight.inbound==='long'?7:1;
     inbound.released=q;
     this.msg=(this.flight.inbound==='long'?'롱 인바운드':'짧은 인바운드')+' · '+lastName(q);
   }
 }
 signal(){
   if(!this.ready||this.ft||this.inbound||this.t||this.cut||this.flight)return;
   const p=this.own(),h=this.hoop(0),q=this.teams[0].filter(v=>v!==p).sort((a,b)=>
     dist(b,this.nearest(this.teams[1],b))-dist(a,this.nearest(this.teams[1],a)))[0];
   this.cut={i:q.i,x:h.x-58,y:270+(q.y<270?-24:24),until:this.tx+2.55,t:0};
   this.screen=null;this.msg='백도어 컷 · '+lastName(q);
 }
 board(){
   const f=this.flight;
   if(!this.ready||f?.kind!=='rebound'||this.autoplay)return;
   const p=this.sel();if(p.boardUntil>this.tx||p.stamina<.12)return;
   p.stamina-=.12;p.boardUntil=this.tx+.54;
   p.boardPower=dist(p,f.b)<50&&f.d-f.at<=.255?21:dist(p,f.b)<70?6:0;
   p.action='board';p.shotAt=this.tx;p.actionEnd=this.tx+.25;
   this.msg=p.boardPower===21?'리바운드 타이밍 성공':p.boardPower?'점프가 빠릅니다':'낙하지점으로 이동하세요';
 }
 pick(t=0){
   if(!this.ready||this.ft||this.inbound||this.flight||this.t!==t||this.screen)return;
   const h=this.own(),rim=this.hoop(t),[a,b]=norm(rim.x-h.x,rim.y-h.y);
   const screener=this.teams[t].filter(p=>p!==h&&!(t===0&&this.career===p.i)).sort((p,q)=>
      q.rating.strength-p.rating.strength+(dist(h,p)-dist(h,q))*.075)[0];
   const side=h.y>270?-1:1;
   this.screen=this.targetInBounds({i:screener.i,t,phase:'go',until:this.tx+3.3,
     x:h.x+45*a-14*side*b,y:h.y+45*b+14*side*a,side});
   this.cut=null;this.analytics.screens[t]++;this.msg=lastName(screener)+' · 스크린 요청';
 }
 screenMove(){
   const a=this.screen;if(!a)return;
   const p=this.teams[a.t][a.i];
   if(a.until<=this.tx||a.t!==this.t||this.own()===p){this.screen=null;return;}
   if(a.phase==='go'&&dist(p,a)<17){
     a.phase='set';a.release=this.tx+.62;this.msg=lastName(p)+' · 스크린';
   }
   if(a.phase==='set'&&this.tx>=a.release){
     a.phase='roll';a.until=this.tx+1.72;
     Object.assign(a,this.project(a.t,832,270+a.side*23));this.msg='롤인 · '+lastName(p);
   }
 }
 shotType(p=this.own()){
   const rim=this.hoop(p.t),r=dist(p,rim),triple=behindArc(p,rim);
   const lay=!triple&&r<101;
   const dunk=lay&&r<53&&p.rating.inches>=77&&p.rating.finish>=77&&(p.boost>0||Math.hypot(p.vx,p.vy)>96);
   const kind=dunk?'dunk':lay?'layup':triple?'outside':'pullup';
   const ability=lay?p.rating.finish:triple?p.rating.three:p.rating.mid;
   const points=(triple?3:2)-(this.rules.street?1:0);
   return {r,lay,triple,dunk,kind,ability,points};
 }
 shotWindow(p=this.own()){
   if(this.ft)return {target:.49,width:.085+(p.rating.ft-76)*.00073};
   const {dunk,lay,ability,triple}=this.shotType(p);
   const settled=this.has(p,'steady')&&this.tx-p.caughtAt<1.4&&Math.hypot(p.vx,p.vy)<55;
   const timing=(dunk?.26:lay?.36:triple?.55:.5)+(1-p.stamina)*.046;
   const width=clamp((lay?.123:.085)+.00084*(ability-70)+(settled?.042:0)
                 -.023*(1-p.stamina)-(!lay&&Math.hypot(p.vx,p.vy)>118?.014:0),.037,.18);
   return {target:timing,width};
 }
 pressure(p){
   let best=0,near=null;
   const rim=this.hoop(p.t),[dx,dy]=norm(rim.x-p.x,rim.y-p.y);
   for(const v of this.teams[1-p.t]){
     const d=dist(v,p),front=((v.x-p.x)*dx+(v.y-p.y)*dy)/(d||1);
     const size=(v.rating.inches-p.rating.inches)*.54;
     const radius=61+size+(v.guard>0?18:0)+(v.rating.defense-70)*.22;
     const weight=clamp((radius-d)/39,0,1)*clamp(.78+.33*front,.42,1.05)
          *(v.guard>0?1.45:v.whiff>0||v.screened>0?.45:1);
     if(weight>best){best=weight;near=v;}
   }
   return {value:best,near};
 }
 shotOdds(p,timing,human=true){
   const s=this.shotType(p),w=this.shotWindow(p),def=this.pressure(p);
   const gap=Math.abs(timing-w.target),green=gap<=w.width;
   const set=Math.hypot(p.vx,p.vy)<66,catchShot=this.tx-p.caughtAt<1.3&&!s.lay&&set;
   const execution=green?(human?.181:.069):Math.max(human?-.415:-.25,-(gap-w.width)*1.04-(human?.014:0));
   const base=s.dunk?.867:s.lay?.710:s.triple?.439:.490;
   const aim=(s.ability-70)*(s.triple?.00405:.00485);
   const difficult=s.triple?Math.max(0,s.r-256)*.00235:s.lay?Math.max(0,s.r-62)*.00185:0;
   const tax=def.value*(s.lay?.193:s.triple?.109:.132);
   const bonus=(this.flow[p.t]>=2?.09:0)+(catchShot?.025:0);
   const fatigue=(1-p.stamina)*.11;
   const motion=!set&&!s.lay?.028:0;
   const pct=clamp(base+aim+execution+bonus-tax-fatigue-difficult-motion,.008,.97);
   return {...s,...w,gap,green,pct,contest:def.value,near:def.near};
 }
 shoot(timing,cpu=false){
   if(this.flight||this.done||this.ft||this.freeze||this.inbound)return false;
   if(this.rules.street&&!this.streetCleared){this.msg='아크 밖으로 먼저 클리어';return false;}
   const p=this.own(),rim=this.hoop(p.t),s=this.shotOdds(p,timing,!cpu),def=s.near;
   const bonus=this.flow[p.t]>=2;
   if(bonus)this.flow[p.t]=0;
   const grade=s.green?'그린':timing<s.target?'빠름':'늦음';
   const label=s.dunk?'덩크':s.lay?'레이업':s.triple?s.points+'점슛':'점프슛';
   const contest=s.contest>.86?'밀착':s.contest>.23?'견제':'오픈';
   const jumping=def&&def.guard>0;
   const block=def&&s.contest>.35&&dist(p,def)<(jumping?40:29)+.15*(def.rating.block-70);
   const blocked=!!(block&&this.rng()<clamp((jumping?.33:s.lay?.171:.083)
        +(def.rating.block-66)*.0037+(def.rating.inches-p.rating.inches)*.0065,.02,.68));
   const made=!blocked&&this.rng()<s.pct;
   if(blocked)this.credit(def,'blk');
   this.credit(p,'fga');if(s.triple)this.credit(p,'threeA');
   p.shotAt=this.tx;p.landing=.44;p.action=s.kind;p.actionEnd=this.tx+.56;
   p.heading=Math.atan2(rim.x-p.x,rim.y-p.y);
   const side=Math.sign(rim.x-p.x)||this.dir(p.t);
   const a={x:p.x+6*side,y:p.y,z:s.dunk?58:s.lay?52:53};
   const d=s.dunk?.27:s.lay?.44:clamp(.52+s.r/770,.62,1.17);
   const z1=blocked?15:RIM_Z,arc=blocked?18:s.dunk?9:s.lay?21:clamp(21+s.r*.138,33,82);
   // An early release grazes the near rim; a late one carries beyond it.
   const [vx,vy]=norm(rim.x-p.x,rim.y-p.y);
   const error=made?0:timing<s.target?-8.1:8.1;
   const b=blocked?this.targetInBounds({x:p.x-side*(23+this.rng()*47),y:p.y+(this.rng()-.5)*82}):
      {x:rim.x+vx*error,y:rim.y+vy*error};
   this.flight={kind:'shot',type:s.kind,t:p.t,i:p.i,a,b,at:0,d:blocked?.32:d,made,points:s.points,blocked,
     grade,z0:a.z,z1,arc,quality:s.pct,contest:s.contest};
   this.charge=null;
   this.flight.key=this.tx+'.'+this.shotLog.length;
   this.shotLog.push({key:this.flight.key,t:p.t,i:p.i,id:p.id,x:p.x,y:p.y,kind:s.kind,made,points:s.points,
     blocked,clock:this.time,period:this.period,quality:s.pct,grade,contest:s.contest});
   this.analytics.types[s.kind]=(this.analytics.types[s.kind]||0)+1;
   this.shotFeedback={t:p.t,grade:cpu?'':grade,label,contest,accuracy:s.green,until:this.tx+1.75};
   this.msg=blocked?'블록 · '+lastName(def):[!cpu&&grade,contest,label,bonus&&'연결 보너스'].filter(Boolean).join(' · ');
   if(!blocked&&!made&&def&&s.contest>.78&&dist(p,def)<31&&!this.rules.street&&
       this.rng()<(jumping?.28:s.lay?.158:.065))this.contactFoul(def,p,s.points);
   return true;
 }
 // Heights are in projected world units. Same parabola feeds both cameras,
 // the ball shadow, replay markers and the rebound trajectory.
 fpos(advance=0){
   const f=this.flight;
   if(!f){
     const p=this.own(),side=p.hand*(p.protect>0?14:10);
     const held=this.charge!==null,up=held?clamp(this.charge*3,0,1):0;
     const stride=held?6:8;
     const x=Math.cos(p.heading)*side*(1-up*.81)+Math.sin(p.heading)*stride;
     const y=-Math.sin(p.heading)*side*(1-up*.81)+Math.cos(p.heading)*stride;
     const t=this.tx*(p.boost>0?16:10)+p.i;
     const bounce=6+23*Math.abs(Math.sin(t));
     const z=held?29+up*18:p.protect>0||this.ft||this.inbound?28:bounce;
     if(this.gather){
       const u=clamp((this.tx+advance-this.gather.at)/.16,0,1),k=u*u*(3-2*u),b=this.gather.ball;
       return {x:b.x+(p.x+x-b.x)*k,y:b.y+(p.y+y-b.y)*k,z:b.z+(z-b.z)*k};
     }
     return {x:p.x+x,y:p.y+y,z};
   }
   const u=clamp((f.at+advance)/f.d,0,1);
   const z0=f.z0??(f.kind==='shot'?48:27),z1=f.z1??(f.kind==='shot'?RIM_Z:23),arc=f.arc??25;
   return{x:f.a.x+(f.b.x-f.a.x)*u,y:f.a.y+(f.b.y-f.a.y)*u,z:z0+(z1-z0)*u+4*u*(1-u)*arc};
 }
 rebound(f){
   const p=f.b,range=dist(f.a,p);
   const [ex,ey]=norm(f.a.x-p.x,f.a.y-p.y),angle=Math.atan2(ey,ex)+(this.rng()-.5)*3.2;
   const radius=(f.blocked?12:25)+(f.blocked?8:Math.min(96,range*.235+21))*this.rng();
   const b=this.targetInBounds({x:p.x+radius*Math.cos(angle),y:p.y+radius*Math.sin(angle)});
   this.flight={kind:'rebound',t:f.t,i:f.i,a:p,b,at:0,d:f.blocked?.20:.36+radius*.0021,
      z0:f.z1??RIM_Z,z1:27,arc:f.blocked?6:10+this.rng()*9};
   if(!this.lab)this.flight.board=planBoards(this,this.flight);
   this.msg=f.blocked?'루즈 볼':'림 아웃 · 리바운드';
 }
 claimBoard(f){
   const ball=this.fpos(),ground=f.loose&&f.at>=f.d;
   if(ball.z>43||(!f.loose&&f.at<f.d*.57))return false;
   let best=-Infinity,q=null;
   for(const p of this.players){
     const away=dist(p,ball),jump=p.boardUntil>this.tx&&(p.boardPower||0)>0;
     const reach=(ground?21:17)+clamp((p.rating.inches-77)*.37,-2,4)+(jump?3:0);
     if(away>reach||(!ground&&p.landing>.22))continue;
     const inside=dist(p,f.a)<dist(f.a,f.b)+10;
     const score=-away+(jump?4:0)+(p.rating.rebound-70)*.065+(inside?2:0)+
       (p.t!==f.t?2:0)-(1-p.stamina)*4;
     if(score>best){best=score;q=p;}
   }
   if(!q)return false;
   this.credit(q,'reb');if(q.t===f.t)this.credit(q,'orb');
   q.action='board';q.shotAt=this.tx;q.actionEnd=this.tx+.25;
   this.setOwner(q.t,q.i,{reset:true,orb:q.t===f.t});this.gather={ball,at:this.tx,kind:'board'};
   if(q.t!==f.t&&!this.rules.street&&!this.moments)this.outlet={at:this.tx};
   this.msg=(q.t===f.t?'공격':'수비')+' 리바운드 · '+lastName(q);
   return true;
 }
 looseBoard(f){
   if(this.claimBoard(f)||f.at<f.d||f.loose)return;
   const at=this.fpos(),[x,y]=norm(f.b.x-f.a.x,f.b.y-f.a.y);
   f.a=at;f.b=this.targetInBounds({x:at.x+x*33,y:at.y+y*33});
   f.at=0;f.d=.39;f.arc=.9;f.z0=at.z;f.z1=6;f.loose=true;
   // A ball that escaped both jumpers bounces then rolls to a stop.
   this.msg='루즈 볼';
 }
 passRisk(sender,q,length=dist(sender,q)){
   // A fast short pass in clear space never fails the catch check.
   const near=this.nearest(this.teams[1-q.t],q);
   const space=near?dist(near,q):Infinity;
   const long=clamp((length-123)/150,0,1.45);
   const pressure=clamp((49-space)/24,0,1.2);
   if(!long&&!pressure)return 0;
   const burden=.058*long+.056*pressure+.035*long*pressure+(sender.boost>0?.018:0);
   const skill=clamp(1+(76-sender.rating.pass)*.019+(71-q.rating.handle)*.009-.41*this.has(sender,'thread'),.36,1.47);
   return clamp(burden*skill,0,.187);
 }
 finishPass(f){
   const sender=this.teams[f.t][f.i],q=this.teams[f.t][f.to];
   const long=dist(f.a,f.b);
   const risk=this.passRisk(sender,q,long);
   const mishandled=risk>0&&this.rng()<risk;
   if(mishandled||dist(q,f.b)>48){
     const v=this.nearest(this.teams[1-f.t],f.b);
     this.credit(sender,'to');
     const b={x:f.b.x+(v.x-f.b.x)*.77,y:f.b.y+(v.y-f.b.y)*.77};
     this.flight={kind:'loose',a:f.b,b,z0:28,z1:5,at:0,d:.32,arc:8,t:f.t,i:f.i,recover:v.i};
     this.freeze=.32;this.pending=0;
     this.msg=mishandled?'캐치 실수 · 소유권 전환':'캐치 지점 이탈';return;
   }
   const play=(this.cut?.i===q.i&&this.cut?.t===q.t)||(this.screen?.i===q.i&&this.screen.phase==='roll');
   const open=dist(this.nearest(this.teams[1-f.t],q),q)>40;
   if(play&&open)this.flow[q.t]=Math.min(2,this.flow[q.t]+1);
   this.setOwner(f.t,f.to);this.passCount++;
   if(f.outlet)this.gather={ball:{x:f.b.x,y:f.b.y,z:f.z1},at:this.tx,kind:'outlet'};
   this.lastAssist=f.inbound?null:{t:f.t,i:f.i,to:f.to,until:this.tx+3};this.cut=null;
   if(f.inbound){this.msg='인바운드 캐치 · '+lastName(q);return;}
   if(play)this.screen=null;
   this.msg=f.outlet?'아웃렛 캐치 · '+lastName(q):play&&open?'노마크 연결 '+this.flow[q.t]+'/2':lastName(q)+' · 캐치';
 }
 finishShot(f){
   if(!f.made){this.rebound(f);return;}
   const p=this.teams[f.t][f.i];
   this.credit(p,'fg');this.credit(p,'pts',f.points);
   if(f.points===(this.rules.street?2:3))this.credit(p,'three');
   this.score[f.t]+=f.points;
   const a=this.lastAssist;
   if(a?.t===f.t&&a.to===f.i&&a.until>=this.tx)this.credit(this.teams[f.t][a.i],'ast');
   this.net={...f.b,at:this.tx,t:f.t,points:f.points,actor:lastName(p)};
   this.msg=lastName(p)+' · +'+f.points;
   if(this.rules.street&&this.score[f.t]>=this.rules.target){
     this.over=true;this.done=true;this.flight=null;return;
   }
   this.flight=null;this.lastAssist=null;
   if(this.done)return;
   if(this.rules.street){
     const next=1-f.t,q=this.nearest(this.teams[next],f.b);
     this.setOwner(next,q.i);this.streetCleared=false;
   }else{
     // A brief, clock-stopped swish follows the ball through the hoop.
     this.flight={kind:'net',t:f.t,i:f.i,a:f.b,b:f.b,at:0,d:.275,z0:RIM_Z,z1:9,arc:4};
     this.freeze=.275;
   }
 }
 advance(dt){
   const f=this.flight;if(!f)return;
   f.at+=dt;
   if(f.kind==='pass'&&f.at>=.04&&f.at<f.d*.88){
     const b=this.fpos(),p=this.teams[f.t][f.i];
     for(const v of this.teams[1-f.t]){
       if(f.seen.has(v.i)||dist(v,b)>16.2+(v.guard>0?11:0))continue;
       f.seen.add(v.i);
       const def=v.guard>0||v.reach>0;
       const c=clamp((def?.55:.256)+(v.rating.steal-p.rating.pass)*.0033
          -(this.has(p,'thread')?.08:0)-(b.z>39?.101:0),.025,.76);
       if(this.rng()<c){
         this.credit(v,'stl');this.credit(p,'to');this.setOwner(v.t,v.i);this.msg='패스 차단 · '+lastName(v);return;
       }
     }
   }
   if(f.kind==='rebound')return this.looseBoard(f);
   if(f.at<f.d)return;
   if(f.kind==='pass')return this.finishPass(f);
   if(f.kind==='shot')return this.finishShot(f);
   if(f.kind==='loose')return this.setOwner(1-f.t,f.recover);
   if(f.kind==='net'){
     const ball=this.fpos();this.restart(1-f.t,{inbound:true});
     if(this.inbound)this.gather={ball,at:this.tx};
   }
 }
 newPlan(h){
   const n=this.rng(),r=h.rating;
   const bomb=clamp(.125+r.arc*.45+(r.three-70)*.004,.08,.58);
   const plan=!h.t&&this.offense!=='auto'?this.offense:n<bomb?'arc':n<bomb+.215?'pick':n<bomb+.40?'drive':'swing';
   this.plan={kind:plan,side:this.rng()<.5?1:-1,gate:1.78+this.rng()*1.47,tryAt:3.7+this.rng()*2.2};
   this.analytics.plans[plan]=(this.analytics.plans[plan]||0)+1;
   this.analytics.trace.push(plan[0]);
 }
 think(h){
   if(this.outlet){
     const since=this.tx-this.outlet.at;
     const q=outletChoice(this,h);
     if(since<.24)return;
     if(q){this.pass(h,q);return;}
     if(since<.53)return;
     this.outlet=null;
   }
   if(!this.plan)this.newPlan(h);
   const attack=this.plan;
   const rim=this.hoop(h.t),r=dist(h,rim),nearest=this.nearest(this.teams[1-h.t],h),room=dist(h,nearest);
   const workable=!this.rules.street||this.streetCleared;
   if(!workable){
     this.cpuAim=this.project(h.t,620,h.y<270?190:350);return;
   }
   const outside=behindArc(h,rim),t=this.possessionAge;
   const late=this.timer<1.1||(this.time<.72&&this.duration>3);
   const live=t>attack.gate&&this.since>.32;
   const open=this.pressure(h).value<.52;
   const deep=outside&&r<=270&&h.rating.three>=65;
   const take=r<85&&this.since>.19||live&&(
     deep&&((attack.kind==='arc'&&room>=23)||(open&&this.rng()<h.rating.arc+.13))||
     (r<200&&open&&this.passCount>0&&this.rng()<.39)||
     (t>attack.tryAt&&(r<185||deep)&&this.rng()<.58)||
     (t>attack.tryAt+1.85&&r<287));
   if(late||take){
     const w=this.shotWindow(h);
     const width=.332-(h.t?this.bias*.039:0)+(1-h.stamina)*.12;
     this.shoot(w.target+(this.rng()-.5)*width,true);
     return;
   }
   const early=t<attack.tryAt+1.15;
   if(attack.kind==='pick'&&r<345&&r>135&&t>1.2&&!attack.picked){
     this.pick(h.t);attack.picked=true;
   }
   if(early&&this.since>(this.passCount?.83:1.19)&&this.passCount<4&&r>93&&r<535){
     const target=this.receiver(h);
     const advantage=dist(this.nearest(this.teams[1-h.t],target),target)-room;
     const odds=(attack.kind==='swing'?.5:attack.kind==='arc'?.12:.16)+(room<34?.14:0)
        +((target.rating.use-h.rating.use)*.009)+(advantage>20?.23:0)+(this.screen?.phase==='roll'?.50:0);
     if(this.rng()<odds){
       this.pass(h,target);
       if(!h.t&&this.offense!=='auto')attack.kind=this.offense;
       else if(target.rating.arc>.40&&target.rating.three>70&&this.rng()<.65)attack.kind='arc';
       else if(this.passCount||this.rng()<.4)attack.kind='drive';
       return;
     }
   }
   if(h.boost<=0&&h.stamina>.41&&r<288&&room<51&&this.since>.35&&attack.kind!=='arc'&&
       (!attack.lastBurst||t-attack.lastBurst>1.64)&&this.rng()<.46){
     this.ignite(h);attack.lastBurst=t;
     attack.side=h.y<nearest.y?-1:1;
   }
   const slanted=attack.side,arc=attack.kind==='arc'&&early&&h.rating.three>58;
   let x=arc?658:r>295?673:r>163?779:854;
   let y=arc?270+slanted*117:r>295?270+slanted*112:r>163?270+slanted*75:270+slanted*14;
   if(this.screen?.phase==='set'){x=809;y=270+this.screen.side*47;}
   if(r>135&&room<41&&h.stamina>.25&&!arc)y=clamp(y+slanted*43,66,474);
   if(this.screen?.phase==='go'&&r<277&&t<4){x=655;y=270+slanted*105;}
   if(this.rules.street&&this.passCount===0&&t<1.18&&!arc){x=730;y=270+slanted*78;}
   this.cpuAim=this.project(h.t,x,y);
 }
 markDefense(h,dt){
   this.markTimer-=dt;if(this.marks&&this.markTimer>0)return;
   const off=this.teams[this.t],free=this.teams[1-this.t].slice(),marks=new Map();
   for(const p of [h,...off.filter(p=>p!==h)]){
     let cost=Infinity,best=-1;
     for(let i=0;i<free.length;i++){
       const d=free[i],same=this.marks?.get(d)===p;
       const v=dist(d,p)+(Math.abs(d.rating.inches-p.rating.inches)*1.33)
            -(same?17:0)+(d.screened>0?55:0)+(d.whiff>0?17:0);
       if(v<cost){cost=v;best=i;}
     }
     const q=free.splice(best,1)[0];
     marks.set(q,p);
     if(this.marks?.get(q)!==p)q.react=(p===h?CLOSEOUT.reactBase:CLOSEOUT.reactHelp)
       *clamp(1-(q.rating.defense-70)*.012,.60,1.36);
   }
   this.marks=marks;this.markTimer=.32;
   if(!this.rules.street&&!this.moments)this.helpers=pickHelpers(this,h,marks,this.helpers);
 }
 aiGoal(p,h,f,adv,dt=1/120){
   if(this.inbound)return inboundGoal(this,p);
   const rim=this.hoop(this.t);
   if(f?.kind==='pass'&&p.t===f.t&&p.i===f.to)return [f.b,251];
   if(f?.kind==='rebound')return boardGoal(this,p,f);
   if(p===h)return [f?xy(h):this.cpuAim||this.project(p.t,730,270),166];
   if(p.t===this.t){
     if(this.cut?.i===p.i&&this.cut.t===p.t)return [this.cut,225];
     if(this.screen?.i===p.i)return [this.screen,this.screen.phase==='set'?75:211];
     const fixed=p.t?'auto':this.offense;
     const pattern=this.rules.street?[[630,270],[797,57],[788,395]]:
       fixed==='arc'?[[624,270],[826,53],[826,487],[686,116],[686,424]]:
       fixed==='drive'?[[617,270],[827,52],[816,486],[689,147],[851,359]]:
       fixed==='pick'?[[629,270],[780,52],[789,488],[757,419],[718,209]]:
       [[636,272],[785,57],[785,483],[679,139],[812,353]];
     let [x,y]=pattern[p.i];
     if(fixed==='auto'&&p.rating.arc<.17&&p.i>0){x=804;y=p.i%2?189:360;}
     if(fixed==='auto'&&p.i===4&&p.rating.arc>.38){x=668;y=396;}
     if(fixed==='drive'&&p.i===4)y=h.y<270?367:172;
     if(this.plan?.side<0)y=540-y;
     const wing=p.i===1||p.i===2;
     if(Math.abs(y-h.y)<59&&Math.abs(x-adv)<153){y+=y<270?74:-74;x-=wing?118:66;}
     if(!this.rules.street)x=clamp(x-Math.max(0,702-adv)*.67,200,880);
     return [this.project(p.t,x,clamp(y,54,486)),151];
   }
   const m=this.marks.get(p);
   if(!m)return [xy(p),1];
   const front=m===h,[dx,dy]=norm(rim.x-m.x,rim.y-m.y);
   const coverage=!p.t?this.coverage:'switch';
   let gap=front?32:29;
   if(coverage==='press')gap-=front?7:11;
   if(coverage==='paint')gap+=front?6:24;
   gap+=(73-p.rating.defense)*.19;
   if(m.rating.three<60&&dist(m,rim)>190)gap+=12;
   if(m.rating.three>84&&dist(m,rim)>178)gap-=6;
   const lead=.078+(p.rating.defense-65)*.00165;
   let aim={x:m.x+dx*gap+m.vx*lead,y:m.y+dy*gap+m.vy*lead};
   if(coverage==='paint'&&!front){
     const help=clamp((dist(aim,rim)-98)/233,0,.43);
     aim.x+=(rim.x-aim.x)*help;aim.y+=(rim.y-aim.y)*help;
   }
   if(!front&&(this.rules.street||this.moments)&&dist(h,rim)<159&&dist(p,rim)<193&&m.rating.three<83){
     const k=clamp((159-dist(h,rim))/170,0,.56);
     aim.x+=(h.x-aim.x)*k;aim.y+=(h.y-aim.y)*k;
   }
   let speed=p.react>0?57:front?CLOSEOUT.assigned:CLOSEOUT.help;
   if(dist(p,aim)>116)speed=179;
   if(dist(p,aim)<CLOSEOUT.brake)speed*=.88;
   if(p.t===1)speed*=1+.059*this.bias;
   if(coverage==='press')speed*=1.05;
   if(front&&!f&&dist(p,h)<126){
     const a=Math.atan2(h.x-p.x,h.y-p.y);
     if(dist(aim,p)<32)p.heading+=Math.atan2(Math.sin(a-p.heading),Math.cos(a-p.heading))*.165;
   }
   if(!front&&!this.rules.street&&!this.moments)return defendOffBall(this,p,m,h,aim,speed,coverage,dt);
   return [aim,speed];
 }
 move(dt,input,h,ctrl,f){
   const adv=this.dir(this.t)>0?h.x:960-h.x;
   for(const p of this.players){
     let vx=0,vy=0,sp=p===h?199:192;
     if(p===ctrl){
       vx=input.x||0;vy=input.y||0;
       if(this.defend&&this.t&&!f){
         const rim=this.hoop(this.t),[ux,uy]=norm(rim.x-h.x,rim.y-h.y);
         const dx=h.x+ux*26-p.x,dy=h.y+uy*26-p.y,[ax,ay]=norm(dx,dy);
         const a=clamp(Math.hypot(dx,dy)/33,0,.92);
         vx=.62*vx+ax*a;vy=.62*vy+ay*a;sp=176;
       }
       const len=Math.hypot(vx,vy);if(len>1){vx/=len;vy/=len;}
     }else{
       const [goal,spd]=this.aiGoal(p,h,f,adv,dt);sp=spd;
       [vx,vy]=norm(goal.x-p.x,goal.y-p.y);
       sp*=Math.min(1,dist(p,goal)/19);
     }
     if(p.boost>0)sp=Math.max(sp,p===ctrl?314:247);
     sp*=clamp(1+(p.rating.speed-70)*.0049+(p===h?(p.rating.handle-70)*.00225:0),.68,1.18);
     sp*=.81+.19*p.stamina;
     if(p===h&&this.charge!==null)sp*=.36;
     if(p.protect>0)sp*=.65;
     if(p.whiff>0)sp*=.47;
     if(p.reach>0)sp*=.69;
     if(p.screened>0)sp*=.22;
     if(p.landing>.19)sp*=.37;
     const accel=(p===ctrl?23:15)+(p.rating.speed-70)*.085;
     const blend=-Math.expm1(-accel*dt);
     p.vx+=(vx*sp-p.vx)*blend;p.vy+=(vy*sp-p.vy)*blend;
     const v=Math.hypot(p.vx,p.vy);
     if(v>20){
       p.phase+=dt*v*.072;
       const target=Math.atan2(p.vx,p.vy);
       if(!p.reach&&!(this.defend&&p===ctrl&&this.t)&&p.actionEnd<this.tx&&p.passedAt<this.tx-.19)
         p.heading+=Math.atan2(Math.sin(target-p.heading),Math.cos(target-p.heading))*Math.min(1,dt*16);
     }
     if(f?.board?.box===p&&dist(p,f.board.crash)<45){
       const other=f.board.crash,face=Math.atan2(other.x-p.x,other.y-p.y);
       p.heading+=Math.atan2(Math.sin(face-p.heading),Math.cos(face-p.heading))*Math.min(1,dt*11);
     }
     if(this.defend&&p===ctrl&&this.t)p.heading=Math.atan2(h.x-p.x,h.y-p.y);
     p.x+=p.vx*dt;p.y+=p.vy*dt;
     this.targetInBounds(p);
     const cons=(p.boost>0?.15:v>153?.051:v>70?.008:0)+(!p.t&&this.t&&this.coverage==='press'?.052:0);
     const regen=p.boost>0?0:v<62?.142:.067;
     p.stamina=clamp(p.stamina+dt*(regen*(.66+p.rating.motor/205)-cons),0,1);
   }
   this.collide();
 }
 collide(){
   const a=this.players;
   for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){
     const p=a[i],q=a[j],distance=dist(p,q);
     const gap=20+(p.rating.strength+q.rating.strength-140)*.035;
     if(distance>=gap)continue;
     const [nx,ny]=distance>.0001?norm(p.x-q.x,p.y-q.y):[1,0];
     const active=v=>this.screen?.phase==='set'&&this.screen.t===v.t&&this.screen.i===v.i;
     const setP=active(p),setQ=active(q);
     if(p.t!==q.t){
       if(setP)q.screened=.31;
       if(setQ)p.screened=.31;
     }
     const mass=v=>.67+v.rating.strength*.0065+(v.protect>0?.35:0);
     const aMass=mass(p)*(setP?7:1),bMass=mass(q)*(setQ?7:1);
     const split=bMass/(aMass+bMass),delta=(gap-distance)*.66;
     const impulse=Math.max(0,(q.vx-p.vx)*nx+(q.vy-p.vy)*ny)*.62;
     p.x+=nx*delta*split;p.y+=ny*delta*split;
     q.x-=nx*delta*(1-split);q.y-=ny*delta*(1-split);
     p.vx+=nx*impulse*split;p.vy+=ny*impulse*split;
     q.vx-=nx*impulse*(1-split);q.vy-=ny*impulse*(1-split);
     this.targetInBounds(p);this.targetInBounds(q);
   }
 }
 endPeriod(){
   const normal=!this.overtime&&this.period<this.rules.periods;
   if(normal||this.score[0]===this.score[1]&&this.otCount<2){
     if(normal){this.period++;this.time=this.duration;}
     else{this.otCount++;this.overtime=true;this.time=Math.min(this.duration,this.rules.street?30:20);}
     this.done=false;this.periodFouls=[0,0];
     for(const p of this.players)p.stamina=clamp(p.stamina+.45,0,1);
     this.restart(normal?(this.period===2||this.period===3?1:0):this.otCount%2);
     this.msg=(normal?this.period+'쿼터':'연장 '+this.otCount)+' 시작';
   }else{this.over=true;this.charge=null;}
 }
 tick(dt,input={}){
   if(this.over||!Number.isFinite(dt)||dt<=0)return;
   dt=Math.min(dt,1/30);this.tx+=dt;
   if(this.gather&&this.tx-this.gather.at>=.16)this.gather=null;
   if(this.freeze>0){this.freeze=Math.max(0,this.freeze-dt);this.advance(dt);return;}
   if(this.ft){
     this.ft.wait=Math.max(0,this.ft.wait-dt);
     if(this.charge!==null)this.charge+=dt;
     if(!this.ft.wait&&(this.autoplay||this.ft.t||this.sel()!==this.own()))
       this.freeThrow(.49+(this.rng()-.5)*.24);
     return;
   }
   if(this.inbound){
     this.inbound.time+=dt;
     // No game clock or 8-second count until the first inbounds touch. Player
     // motion still runs, so receivers and defenders fan out at different speeds.
     if(!this.flight&&this.inbound.time>=(this.t||this.autoplay?.67:1.12)){
       this.pass(this.own(),inletChoice(this));
     }
     this.move(dt,{},this.own(),null,this.flight);
     this.advance(dt);return;
   }
   if(!this.done){
     this.since+=dt;this.possessionAge+=dt;
     this.time=Math.max(0,this.time-dt);this.timer=Math.max(0,this.timer-dt);
     if(this.time===0)this.done=true;
   }
   if(this.done){
     if(this.flight?.kind==='shot'){this.advance(dt);return;}
     this.flight=null;this.endPeriod();return;
   }
   if(this.timer===0&&(!this.flight||this.flight.kind==='pass')){
     this.credit(this.own(),'to');this.restart(1-this.t);this.msg=this.rules.clock+'초 바이얼레이션';return;
   }
   if(this.charge!==null)this.charge+=dt;
   if(this.cut&&this.cut.until<this.tx)this.cut=null;
   if(this.pending&&this.pending<this.tx)this.pending=0;
   this.defend=!!(input.guard&&this.t&&!this.autoplay);this.screenMove();
   const h=this.own(),ctrl=this.autoplay?null:this.sel();
   for(const p of this.players){
     for(const k of ['whiff','protect','boost','guard','react','screened','landing'])if(p[k]>0)waitDown(p,k,dt);
     if(p.reach>0){
       const before=p.reach;waitDown(p,'reach',dt);
       if(before>.12&&p.reach<=.12&&p.t!==this.t&&this.resolveReach(p,h))return;
     }
   }
   if(this.rules.street&&!this.flight&&!this.streetCleared&&behindArc(h,this.hoop(h.t))){
     this.streetCleared=true;this.msg='클리어 완료';
   }
   if(!this.flight&&!this.rules.street){
     const front=this.dir(this.t)*(h.x-480);
     if(front>=8)this.front=true;
     if(this.front&&front<-12||!this.front&&this.possessionAge>=8){
       const label=this.front?'백코트 바이얼레이션':'8초 바이얼레이션';
       this.credit(h,'to');this.restart(1-this.t);this.msg=label;return;
     }
   }
   if(!this.flight&&h===ctrl){
     // Only deliberate movement through the sideline counts; collisions alone never turn the ball over.
     const out=h.y<=38.1&&input.y<-.48||h.y>=501.9&&input.y>.48||h.x>=921.9&&input.x>.48||h.x<=(this.rules.street?504.1:38.1)&&input.x<-.48;
     this.outTime=out?this.outTime+dt:0;
     if(this.outTime>=.235){this.credit(h,'to');this.restart(1-this.t);this.msg='라인 아웃 · 공격권 전환';return;}
   }
   if(!this.flight){
     if(!this.t&&h===ctrl&&this.offense==='pick'&&this.possessionAge>1.35&&!this.screen&&!this.cut&&!this.calledAuto&&dist(h,this.hoop(0))<333){
       this.pick();this.calledAuto=true;
     }
     const q=this.nearest(this.teams[1-this.t],h),gap=dist(h,q);
     if(h!==ctrl&&gap<42&&h.protect<=0&&q.reach>0&&h.aiReady<this.tx){
       if(this.rng()<.32){h.protect=.29;h.aiReady=this.tx+1.6;}
     }
     if(q!==ctrl&&gap<31&&q.aiReady<this.tx&&!q.reach&&!q.whiff){
       q.aiReady=this.tx+1.45;
       if(this.rng()<.36+(q.rating.steal-70)*.004){
         q.reach=.23;if(!this.t)this.msg='상대 스틸 시도 · 보호 또는 돌파';
       }
     }
     if(this.pending&&!this.t){this.pending=0;this.commandPass(input.x,input.y);}
     if(!this.flight&&h!==ctrl&&this.possessionAge>=this.nextThink){
       this.nextThink=this.possessionAge+.185;this.think(h);if(this.ft)return;
     }
   }
   this.markDefense(h,dt);
   const f=this.flight;
   if(f?.kind==='shot'&&f.at<.013){
     const v=this.nearest(this.teams[1-this.t],h);
     if(v!==ctrl&&v.landing<=0&&dist(v,h)<49&&this.rng()<(v.rating.defense-31)/100){
       v.guard=.47;v.landing=.62;
     }
   }
   this.move(dt,input,h,ctrl,f);
   if(f)this.advance(dt);
 }
}


// A pressure-free practice court. Reuse the match release, spin, rim,
// foot placement and shot window, rather than giving practice separate odds.
export const DRILLS=Object.freeze([
 ['좌측 코너',823,52],['왼쪽 엘보',743,194],['레이업',815,284],['오른쪽 윙',701,439],['탑 3점',634,270]
]);
export class ShotLab extends Five {
 constructor(card,options={}){
   const roster=Array(5).fill(card);
   super([roster,roster],{rng:options.rng});
   this.teams=[[this.own()],[]];this.players=this.teams[0];this.lab=true;
   this.card=card;this.greens=0;this.best=0;this.timer=24;this.attempt=0;this.rack();
 }
 rack(){
   const [title,x,y]=DRILLS[Math.floor(this.attempt/3)];
   this.spot=title;
   const p=this.own();Object.assign(p,{x,y,shotAt:-100,landing:0,action:'',actionEnd:0,
     heading:Math.atan2(RIM_X-x,270-y),caughtAt:this.tx});
   this.shotFeedback=null;this.net=null;this.flight=null;this.freeze=0;this.charge=null;
   this.msg=title+' · '+(this.attempt%3+1)+'/3 · 초록 구간에서 슛 떼기';
 }
 shoot(timing){
   if(!super.shoot(timing))return false;
   const f=this.flight,a=this.shotLog.at(-1);
   a.location=this.spot;a.offset=Math.round((timing-this.shotWindow().target)*1000);
   a.grade==='그린'&&this.greens++;
   const sign=a.offset>0?'+':'';
   this.shotFeedback.contest=sign+a.offset+' ms';
   this.msg=this.spot+' · '+a.grade+' '+sign+a.offset+' ms';
   return true;
 }
 finishShot(f){
   if(f.made)super.finishShot(f);
   else this.rebound(f);
   this.freeze=this.flight.d;
   this.msg=(f.made?'성공':'실패')+' · '+this.shotFeedback.grade+' '+this.shotFeedback.contest;
 }
 tick(dt){
   if(this.over||!Number.isFinite(dt)||dt<=0)return;
   dt=Math.min(dt,1/30);this.tx+=dt;
   if(this.charge!==null)this.charge+=dt;
   if(this.flight){
     if(this.flight.kind==='shot')this.advance(dt);
     else if((this.flight.at+=dt)>=this.flight.d){
       this.flight=null;this.freeze=.305;
     }
   }else if(this.freeze>0){
     this.freeze=Math.max(0,this.freeze-dt);
     if(!this.freeze){
       this.attempt++;
       if(this.attempt<15)this.rack();
       else{this.over=this.done=true;this.msg='그린 '+this.greens+'/15 · 야투 '+this.box[0].fg+'/15';}
     }
   }
 }
}

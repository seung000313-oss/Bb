// Presentation only. No rules, team data or save schemas are evaluated here.
export const NORMAL=.76,STEP=1/120,RESULT_SECONDS=1.02;
const rates=Object.freeze([NORMAL,.88,1]);
const watches=Object.freeze([NORMAL,NORMAL*2,NORMAL*4]);
export const nextPace=(value,watch)=>{const a=watch?watches:rates;return a[(a.indexOf(value)+1)%a.length];};
export const paceText=value=>Number((value/NORMAL).toFixed(2))+'×';

export function handset(width,height,touch) {
 const a=Number(width),b=Number(height);
 return !!touch&&a>0&&b>0&&Math.min(a,b)<=600;
}
export function layout(width,height,touch,verticalAllowed=false) {
 const mobile=handset(width,height,touch);
 const tall=mobile&&height>width;
 return {mobile,vertical:tall&&verticalAllowed,rotate:tall&&!verticalAllowed};
}

const card=p=>p?.name?.trim().split(/\s+/).at(-1)||'';
export class MatchPresentation {
 constructor(){this.reset();}
 reset(g){
   this.points=[...(g?.score||[0,0])];this.attempts=[...(g?.ftAtt||[0,0])];this.frees=[...(g?.ftMakes||[0,0])];
   this.thrower=null;this.notice=null;this.acc=0;this.netAcc=0;this.count=0;
 }
 clearStep(){this.acc=0;this.netAcc=0;}
 observe(g){
   if(g.lab)return null;
   const freeSide=g.ftAtt?.findIndex((n,t)=>n>this.attempts[t])??-1;
   const fieldSide=g.score.findIndex((n,t)=>n>this.points[t]);
   let item=null;
   if(freeSide>=0) {
     const made=g.ftMakes[freeSide]>this.frees[freeSide],name=this.thrower||'';
     item={kind:'ft',side:freeSide,made,points:+made,name,title:made?'자유투 성공':'자유투 실패',
       after:g.ft?.left?'자유투 '+g.ft.left+'개 남음':made?(g.inbound?'베이스라인 인바운드':'공격권 전환'):'리바운드'};
   } else if(fieldSide>=0) {
     const points=g.score[fieldSide]-this.points[fieldSide];
     item={kind:'fg',side:fieldSide,made:true,points,name:g.net?.actor||'',
       title:points+'점 성공',after:g.over?'경기 종료':g.rules.street?'공격권 전환 · 클리어':g.moments||g.done?'공격권 전환':'베이스라인 인바운드'};
   }
   for(let t=0;t<2;t++){this.points[t]=g.score[t];this.attempts[t]=g.ftAtt?.[t]||0;this.frees[t]=g.ftMakes?.[t]||0;}
   this.thrower=g.ft?card(g.own()):null;
   if(item){this.clearStep();this.notice={...item,id:++this.count,left:RESULT_SECONDS};}
   return item;
 }
 // The net may finish falling, but the normal restart must remain behind the
 // card. Everything else (timeouts, possession, free throws) stays on its
 // original engine ticks. No timers run in the background.
 advance(g,seconds,pace,input,afterTick=()=>{}){
   if(!Number.isFinite(seconds)||seconds<0)seconds=0;
   if(this.notice){
     const remaining=this.notice.left;
     this.notice.left-=seconds;
     if(remaining>0&&g.flight?.kind==='net'&&g.freeze>0){
       this.netAcc+=Math.min(remaining,seconds,.12);
       while(this.netAcc+1e-9>=STEP&&g.flight?.kind==='net'&&
         g.freeze>STEP+1e-9&&g.flight.at+STEP<g.flight.d-1e-9){
         g.tick(STEP,{});afterTick(g);this.netAcc-=STEP;
       }
     }
     if(this.notice.left>1e-9)return;
     this.notice=null;this.clearStep();
     seconds=Math.max(0,seconds-remaining);
   }
   if(g.over||g.waiting){this.clearStep();return;}
   this.acc+=Math.min(.105,seconds)*pace;
   while(this.acc+1e-9>=STEP&&!g.over&&!g.waiting){
     this.acc-=STEP;g.tick(STEP,input);afterTick(g);
     if(this.observe(g))break;
   }
 }
}

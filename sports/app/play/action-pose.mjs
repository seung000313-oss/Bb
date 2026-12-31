import { slideAmount } from '../../core/eleven/slide.mjs';
import { specialtyShotPose } from '../../core/five/shot.mjs';
// Read-only translation from action state into rig targets. Progress is phase-normalized;
// movement/ball contact decisions remain exclusively in the playing core.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const ease=x=>x*x*(3-2*x);
export function fiveScreenPose(phase){
  if(phase!=='set')return null;
  // Broad, grounded base. Hands are tucked at the abdomen and elbows inside
  // the body cylinder (a stationary legal screen, not an arms-out block).
  return {low:.90,spread:.86,screenBrace:1,armTuck:.94,armWide:0,lean:.02,anticipation:.15,fast:false};
}
export function actionPose(a,sport,w,baseAngle=w.ang){
 const A=a.action;
 if(!A||!Number.isFinite(A.t)||!(A.duration>0))return w;
 const t=clamp(A.t/A.duration,0,1),side=A.side<0?-1:1,pulse=Math.sin(Math.PI*t),wind=Math.sin(Math.PI*clamp(t/.43,0,1)),follow=Math.sin(Math.PI*clamp((t-.42)/.58,0,1));w.kickSide=side;
 const support=()=>{w.plantSide=-side;w.weightShift=-side*.65*clamp(pulse+.25,0,1);};
 const windThrough=()=>{w.anticipation=Math.max(w.anticipation||0,wind*.8);w.followThrough=Math.max(w.followThrough||0,follow);};
 if(sport==='five'){
  switch(A.kind){
   case 'tipJump':case 'tipTap': {
     w.low=t<.22?1.15*Math.sin(Math.PI*t/.44):t>.82?.55*Math.sin(Math.PI*(t-.82)/.18):0;w.fast=true;w.lift=Math.max(w.lift||0,.62*Math.sin(Math.PI*clamp((t-.16)/.8,0,1)));w.up=Math.max(w.up||0,Math.sin(Math.PI*clamp((t-.09)/.86,0,1)));w.armSide=A.kind==='tipTap'?1:.55;w.spread=.22;break;
   }
   case 'ftAim':w.low=.20+.6*pulse;w.up=.30*pulse;w.spread=.16;w.armSide=0;break;
   case 'charge':w.low=.8*pulse;w.lean=.5*pulse;w.spread=.5;break;
   case 'chargeFall':w.slip=.93*pulse;w.low=.7*pulse;w.spread=.70*pulse;break;
   case 'cross':support();windThrough();w.low=Math.max(w.low,.4+.78*pulse);
    // Load the outside foot and transfer toward the new dribble hand as the
    // ball crosses in its low phase. Support is released before the exit stride.
    w.plantSide=t<.57?-side:0;w.weightShift=side*(ease(t)*2-1)*pulse*.9;
    w.cross=side*pulse;w.twist=side*.28*pulse;w.spread=.58*pulse;w.lean=.25*pulse;break;
   case 'spin':w.anticipation=wind*.5;w.followThrough=follow*.7;w.ang=baseAngle+side*ease(t)*Math.PI*2;w.low=.65;w.cross=side*.4*pulse;w.fast=true;break;
   case 'stepback':support();windThrough();w.low=.55+.78*pulse;w.lean=-.92*pulse;w.spread=.70*pulse;
    w.plantSide=t<.40?-side:0;w.weightShift=-side*.48*Math.sin(Math.PI*clamp(t/.64,0,1));w.followThrough=follow;break;
   case 'layup':w.followThrough=w.phase==='flight'?1-t:follow;w.up=Math.max(w.up||0,pulse);w.lift=Math.max(w.lift||0,.42*pulse);w.kick=.4*pulse;w.armSide=1;w.low=.2*(1-pulse);break;
   case 'dunk':w.followThrough=w.phase==='flight'?1-t:follow;w.up=Math.max(w.up||0,pulse);w.lift=Math.max(w.lift||0,.65*pulse);w.low=.25*(1-pulse);w.kick=-.35*pulse;break;
   case 'pullup':case 'fadeaway':Object.assign(w,specialtyShotPose(A.kind,w.phase,t));break;
   case 'jumper':case 'freeThrow':
    if(w.phase==='flight'||w.phase==='freeThrow'){w.up=Math.max(w.up||0,Math.max(0,1-t*.92));w.followThrough=1-t;w.low=Math.max(w.low||0,t>.66?.5*Math.sin(Math.PI*(t-.66)/.34):0);}
    else {windThrough();w.up=Math.max(w.up||0,t>.35?Math.sin(Math.PI*(t-.35)/.65):0);w.low=Math.max(w.low||0,t<.35?.8*Math.sin(Math.PI*t/.35):0);}
    w.armSide=.6;break;
   case 'block':case 'rebound': w.up=Math.max(w.up||0,pulse);w.lift=Math.max(w.lift||0,.36*pulse);break;
   case 'steal': w.cross=side*.7*pulse;w.low=Math.max(w.low||0,.8);w.lean=.55*pulse;break;
  }
 }else{
  switch(A.kind){
   case 'stepover':support();windThrough();w.kick=.35*pulse;w.cross=side*.45*pulse;w.spread=.9*pulse;w.twist=side*.32*pulse;break;
   case 'marseille': w.ang=baseAngle+side*ease(t)*Math.PI*2;w.kick=.28*Math.sin(t*2*Math.PI);w.fast=true;w.low=.45;break;
   case 'cruyff':support();windThrough();w.twist=side*1.3*pulse;w.kick=-.65*pulse;w.low=.45;break;
   case 'scissors':support();windThrough();w.kick=.48*Math.sin(t*Math.PI*2);w.cross=side*Math.sin(t*Math.PI*2)*.45;w.twist=side*.28*Math.sin(t*Math.PI*2);w.spread=.7*pulse;w.low=.5;break;
   case 'flickLob':w.kick=.85*pulse;w.lift=Math.max(w.lift||0,.15*pulse);w.lean=-.45*pulse;w.fast=true;break;
   case 'phantom':support();windThrough();w.spread=.75*pulse;w.twist=side*.5*pulse;w.kick=.4*pulse;break;
   case 'knockon':support();windThrough();w.lean=.8*pulse;w.kick=.6*pulse;break;
   case 'kick':
    // Core kick action begins at actual release: extension already occurs; do not replay a
    // wind-up after the ball has left. Shoot-charge supplies the preceding wind-up.
    support();w.followThrough=1-t;w.kick=.94*Math.pow(1-t,.75);w.twist=side*.40*(1-t);w.spread=.48*(1-t);w.lean=.33*(1-t);break;
   case 'tackle':
     if(A.slide){w.slideBlend=slideAmount(t);w.slideLead=side;w.ang=Number.isFinite(A.heading)?A.heading:baseAngle;w.fast=true;w.low=.22*pulse;w.kick=0;}
     else{support();w.low=.20+.26*pulse;w.kick=.28*pulse;w.spread=.25*pulse;}
     break;
   case 'armSpread':w.armWide=pulse;w.spread=.55*pulse;break;
   case 'armBlock':w.armSpread=side*pulse;w.spread=.55*pulse;w.lean=.20*pulse;break;
   case 'wallGuard':w.armTuck=1;w.low=.45;w.spread=.18;break;
   case 'wallJump':w.armTuck=1;w.lift=.42*pulse;w.low=.3*(1-pulse);w.fast=true;break;
   case 'gkCatch':w.up=.70*pulse;w.low=.55*(1-pulse);w.spread=.60;w.lean=.60;w.fast=true;break;
   case 'gkPunch':w.up=Math.max(w.up||0,pulse);w.armSide=1;w.lift=Math.max(w.lift||0,.20*pulse);w.lean=.55*pulse;w.spread=.35;w.fast=true;break;
   case 'gkRoll':w.low=.9*pulse;w.lean=.8*pulse;w.cross=side*.36*pulse;w.armSide=1;w.spread=.42;break;
   case 'gkThrow':w.up=t<.35?.8*pulse:1.0*pulse;w.armSide=1;w.twist=side*.46*pulse;w.lean=.35*pulse;w.spread=.35;break;
   case 'header':w.lift=Math.max(w.lift||0,.35*pulse);w.lean=.4*pulse;w.up=.4*pulse;break;
  }
 }
 return w;
}

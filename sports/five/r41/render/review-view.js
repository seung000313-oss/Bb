/* Adapter for the rebuilt games. Physics remains independent of the view. */
(()=>{'use strict';
 const cm=(d,l,h)=>Math.max(l,Math.min(h,d));
 function make({canvas,button,sport,W,H,onFallback}){
  const ctx=canvas.getContext('2d'),surface=document.createElement('canvas');
  const modes=sport==='five'?['ball','side','flat','wide','follow']:['flat','wide','follow'];let k=0,draw=null,last=0,rafTime=0,outliers=0,smooth=null,bitmap=null,quality=1,slow=0,scene=null;
  const labels={side:'3D 사이드라인',ball:'사이드라인 추적',flat:'전체 코트',wide:'3D 중계',follow:'3D 추적'};
  if(sport!=='five')labels.flat='전술 시점';
  const is3D=()=>modes[k]==='wide'||modes[k]==='follow'||modes[k]==='side';
  const sync=()=>{button.textContent=labels[modes[k]];button.dataset.view=modes[k];button.setAttribute('aria-label','카메라 변경, 현재 '+labels[modes[k]]);};sync();
  const fallback=()=>{if(sport==='five')onFallback?.();k=sport==='five'?modes.indexOf('ball'):0;sync();canvas.dataset.render=modes[k];return false;};
  const toX=x=>(x-W/2)*.1,toZ=y=>(y-H/2)*.1;
  const project=(x,y,z=0)=>draw?.project([toX(x),z,toZ(y)]);
  const render=(input,now)=>{
   if(!is3D())return false;
   if(sport==='five'&&rafTime){const gap=now-rafTime;if(gap>=180)outliers+=2;else if(gap>=70)outliers+=.5;else outliers=Math.max(0,outliers-.10);if(outliers>=4){canvas.dataset.fallback='slow-3d';outliers=0;rafTime=0;return fallback();}}rafTime=now;
   const aspect=cm((canvas.width||W)/(canvas.height||H),1.5,2.846),stretch=aspect*H/W;
   const cw=Math.max(400,Math.min(1144,Math.round(Math.max(1,canvas.clientWidth)*Math.min(1.3,devicePixelRatio||1)*quality/32)*32)),ch=Math.round(cw/aspect);
   if(!draw){surface.width=cw;surface.height=ch;try{draw=Signature3D.create(surface,{sport,W,H})}catch{}}
   if(!draw){return fallback();}
   const dt=cm((now-last)/1000,0,.12), tgt=input.focus??{x:W/2,y:H/2};
   const roomGoal=1.72+cm((input.framing?.near||0)/230,0,1)*5.3+(input.framing?.shot?2.5:0);
   if(!smooth)smooth={...tgt,room:roomGoal};
   if(last===0||now-last>(draw.backend==='software'?32:15)||scene!==k){
    if(surface.width!==cw||surface.height!==ch){surface.width=cw;surface.height=ch;}
    const reduced=!!input.framing?.reduced,sd=input.framing?.freeze?0:dt;
    const a=-Math.expm1(-sd/(reduced?.30:.20));
    if(sport==='five'){
     smooth.x+=cm((tgt.x-smooth.x)*a,-620*sd,620*sd);smooth.y+=cm((tgt.y-smooth.y)*a,-515*sd,515*sd);
     smooth.room+=cm((roomGoal-smooth.room)*-Math.expm1(-sd/(reduced?.33:.23)),-8.5*sd,8.5*sd);
    }else{smooth.x+=(tgt.x-smooth.x)*a;smooth.y+=(tgt.y-smooth.y)*a;}
    const t=performance.now(),framing=sport==='five'?{...input.framing,room:smooth.room}:input.framing;
    try{const f=draw.render({theme:input.theme,street:input.street,clock:input.clock,camera:modes[k],framing,focus:{x:toX(smooth.x),z:toZ(smooth.y)},ball:input.ball&&{x:toX(input.ball.x),z:toZ(input.ball.y),y:input.ball.z*.1},time:now,players:input.players.map(p=>({...p,x:toX(p.x),z:toZ(p.y)}))},surface);
     if(!f){return fallback();}bitmap=f===true?surface:f;
    }catch{return fallback();}
    if(performance.now()-t>17&&++slow>45){quality=.74;slow=0;}
    last=now;scene=k;
   }
   if(!bitmap)return false;
   ctx.setTransform((canvas.width||W)/W,0,0,(canvas.height||H)/H,0,0);ctx.drawImage(bitmap,0,0,W,H);
   ctx.textAlign='center';ctx.font='bold 15px system-ui';
   const labels=[];
   for(const p of [...input.players].sort((a,b)=>Number(b.active)-Number(a.active))){const slot=input.guide&&!p.t?1+p.i:null;if(!p.active&&!p.target&&!slot)continue;
    const q=project(p.x,p.y,5);if(!q||q.x<10||q.x>W-10||q.y<10||q.y>H-10)continue;
    for(const a of labels)if(Math.abs(q.x-a.x)<74&&Math.abs(q.y-a.y)<18)q.y=a.y+(a.y<40?21:-21);
    labels.push({...q});
    if(ctx.save&&ctx.scale){ctx.save();ctx.scale(1/stretch,1);q.x*=stretch;}
    ctx.lineWidth=4;ctx.strokeStyle='#131a24';const title=slot?slot+' · '+p.label:p.label;ctx.strokeText(title,q.x,q.y-9);ctx.fillStyle=p.active?'#fff3a4':'#fff';ctx.fillText(title,q.x,q.y-9);
    if(ctx.save&&ctx.scale)ctx.restore();
   }
   canvas.dataset.render='3d-'+modes[k];canvas.dataset.backend=draw.backend;
   return true
  };
  function world(v,x,y,sx=1,sy=1){
   if(!is3D()||!draw||(!v.x&&!v.y))return v;
   const base=project(x,y),a=project(x+sx,y),b=project(x,y+sy);
   if(!base||!a||!b)return v;
   const stretch=cm((canvas.width||W)/(canvas.height||H),1.5,2.846)*H/W;
   const ax=(a.x-base.x)*stretch,ay=a.y-base.y,bx=(b.x-base.x)*stretch,by=b.y-base.y,det=ax*by-ay*bx;
   if(Math.abs(det)<.00001)return v;
   const u=(v.x*by-v.y*bx)/det,w=(ax*v.y-ay*v.x)/det,m=Math.hypot(u,w),mag=Math.min(1,Math.hypot(v.x,v.y));
   return m>.00001?{x:u/m*mag,y:w/m*mag}:v;
  }
  button.onclick=()=>{k=(k+1)%modes.length;last=0;rafTime=0;outliers=0;smooth=null;delete canvas.dataset.fallback;sync();if(!is3D())canvas.dataset.render=modes[k];};
  const rebase=(reset=false)=>{last=0;rafTime=0;outliers=0;if(reset)smooth=null;};
  return {render,world,project,rebase,get mode(){return modes[k]},get is3D(){return is3D()}};
 }
 globalThis.SignatureReviewView={make};
})();

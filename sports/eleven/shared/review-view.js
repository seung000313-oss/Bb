/* Adapter for the rebuilt games. Physics remains independent of the view. */
(()=>{'use strict';
 const cm=(d,l,h)=>Math.max(l,Math.min(h,d));
 function make({canvas,button,sport,W,H}){
  const ctx=canvas.getContext('2d'),surface=document.createElement('canvas');
  const modes=sport==='five'?['ball','flat','wide','follow']:['flat','wide','follow'];let k=0,draw=null,last=0,smooth=null,bitmap=null,quality=1,slow=0,scene=null;
  const labels={ball:'공 추적',flat:'전체 코트',wide:'3D 중계',follow:'3D 추적'};
  if(sport!=='five')labels.flat='중계 카메라';
  const is3D=()=>modes[k]==='wide'||modes[k]==='follow';
  const sync=()=>{button.textContent=labels[modes[k]];button.dataset.view=modes[k];button.setAttribute('aria-label','카메라 변경, 현재 '+labels[modes[k]]);};sync();
  const fallback=()=>{k=sport==='five'?1:0;sync();canvas.dataset.render=modes[k];return false;};
  const toX=x=>(x-W/2)*.1,toZ=y=>(y-H/2)*.1;
  const project=(x,y,z=0)=>draw?.project([toX(x),z,toZ(y)]);
  const render=(input,now)=>{
   if(!is3D())return false;
   const cw=Math.max(400,Math.min(1168,Math.round(Math.max(1,canvas.clientWidth)*Math.min(1.3,devicePixelRatio||1)*quality/32)*32)),ch=Math.round(cw*canvas.height/canvas.width);
   if(!draw){surface.width=cw;surface.height=ch;try{draw=Signature3D.create(surface,{sport,W,H})}catch{}}
   if(!draw){return fallback();}
   const dt=cm((now-last)/1000,0,.12), tgt=input.focus??{x:W/2,y:H/2};
   if(!smooth)smooth={...tgt};
   if(last===0||now-last>(draw.backend==='software'?32:15)||scene!==k){
    if(surface.width!==cw||surface.height!==ch){surface.width=cw;surface.height=ch;}
    const a=-Math.expm1(-dt/.116);smooth.x+=(tgt.x-smooth.x)*a;smooth.y+=(tgt.y-smooth.y)*a;
    if(input.ball&&sport==='eleven'){
     const gutter=Math.min(75,43*cw/ch);
     smooth.x=cm(smooth.x,input.ball.x-gutter,input.ball.x+gutter);
     smooth.y=cm(smooth.y,input.ball.y-50,input.ball.y+50)
    }
    const t=performance.now();
    try{const f=draw.render({camera:modes[k],focus:{x:toX(smooth.x),z:toZ(smooth.y)},ball:input.ball&&{x:toX(input.ball.x),z:toZ(input.ball.y),y:input.ball.z*.1},time:now,players:input.players.map(p=>({...p,x:toX(p.x),z:toZ(p.y)}))},surface);
     if(!f){return fallback();}bitmap=f===true?surface:f;
    }catch{return fallback();}
    if(performance.now()-t>17&&++slow>45){quality=.74;slow=0;}
    last=now;scene=k;
   }
   if(!bitmap)return false;
   ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   ctx.textAlign='center';ctx.font='bold '+(canvas.clientWidth<900?16:14)+'px system-ui';
   for(const p of input.players){if(!p.active&&!p.target)continue;
    const q=project(p.x,p.y,sport==='five'?5:3.65);if(!q)continue;
    q.x=q.x*canvas.width/W;q.y=q.y*canvas.height/H;if(q.x<10||q.x>canvas.width-10||q.y<10||q.y>canvas.height-10)continue;
    ctx.lineWidth=4;ctx.strokeStyle='#131a24';ctx.strokeText(p.label,q.x,q.y-9);ctx.fillStyle=p.active?'#fff3a4':'#fff';ctx.fillText(p.label,q.x,q.y-9);
   }
   canvas.dataset.render='3d-'+modes[k];canvas.dataset.backend=draw.backend;
   return true
  };
  function world(v,x,y,sx=1,sy=1){
   if(!is3D()||!draw||(!v.x&&!v.y))return v;
   const base=project(x,y),a=project(x+sx,y),b=project(x,y+sy);
   if(!base||!a||!b)return v;
   const ax=(a.x-base.x)*canvas.width/W,ay=(a.y-base.y)*canvas.height/H,bx=(b.x-base.x)*canvas.width/W,by=(b.y-base.y)*canvas.height/H,det=ax*by-ay*bx;
   if(Math.abs(det)<.00001)return v;
   const u=(v.x*by-v.y*bx)/det,w=(ax*v.y-ay*v.x)/det,m=Math.hypot(u,w),mag=Math.min(1,Math.hypot(v.x,v.y));
   return m>.00001?{x:u/m*mag,y:w/m*mag}:v;
  }
  button.onclick=()=>{k=(k+1)%modes.length;last=0;smooth=null;sync();if(!is3D())canvas.dataset.render=modes[k];};
  return {render,world,project,get mode(){return modes[k]},get is3D(){return is3D()}};
 }
 globalThis.SignatureReviewView={make};
})();


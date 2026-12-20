import {ballAction} from './ball-action.mjs';
import {look as appearance} from '../r41/appearance.mjs';
import {sidelineMatrix,edgeMarker,endlineMatrix} from '../r41/camera.mjs';
import {clamp,dist,ARC,CORNER,RIM_Z,RIM_X,STRIPE} from './engine.mjs';
import {lastName} from '../r41/selection.mjs';
const TAU=2*Math.PI,PI=Math.PI, CREAM='#fff2d8',MINT='#4bf8c8',INK='#0f192b';
const path=(c,list,f,s,w=1)=>{
  c.beginPath();c.moveTo(...list[0]);for(let i=1;i<list.length;i++)c.lineTo(...list[i]);
  if(f){c.closePath();c.fillStyle=f;c.fill();}
  if(s){c.strokeStyle=s;c.lineWidth=w;c.stroke();}
};
const line=(c,pts,col,w=1)=>path(c,pts,null,col,w);
function oval(c,x,y,rx,ry,fill,stroke,width=1,rot=0){
 c.beginPath();c.ellipse(x,y,rx,ry,rot,0,TAU);
 if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
}
function box(c,x,y,w,h,fill,r=0){
 c.fillStyle=fill;
 if(!r){c.fillRect(x,y,w,h);return;}
 c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
}
function word(c,s,x,y,px,col,align='center',weight=900,face='Arial, system-ui, sans-serif'){
 c.fillStyle=col;c.textAlign=align;c.textBaseline='middle';c.font=weight+' '+px+'px '+face;
 c.fillText(s,x,y);
}
function arc(c,x,y,r,a,b,col,w=1.3){
 c.beginPath();c.arc(x,y,r,a,b);c.strokeStyle=col;c.lineWidth=w;c.stroke();
}
function fade(c,x1,y1,x2,y2,colors){
 const g=c.createLinearGradient(x1,y1,x2,y2);
 for(const [i,x] of colors.entries())g.addColorStop(i/(colors.length-1),x);return g;
}
function tint(col,k){
 const v=parseInt(col.slice(1),16);
 const rgb=[v>>16,(v>>8)&255,v&255].map(x=>Math.round(k>0?x+(255-x)*k:x*(1+k)));
 return 'rgb('+rgb.join(',')+')';
}
const lum=hex=>{const n=parseInt(hex.slice(1),16);return ((n>>16)*.29+((n>>8)&255)*.61+(n&255)*.1);};
export function kits(clubs){
 const [home,away]=clubs;
 const colors=home?.kit||['#18488c','#ffc427'],other=away?.kit||['#034834','#ead6af'];
 // Reserve a light strip for away so same-colour matchups always remain readable.
 return [
   {body:colors[0],edge:colors[1],text:'#fff8ee',shade:tint(colors[0],-.32),ink:colors[0]},
   {body:'#f3f1e8',edge:other[1],text:other[0],shade:'#bbc2c8',ink:other[0]}
 ];
}
function arch(c,side,lineColor,outer){
 const hx=side>0?RIM_X:960-RIM_X,turn=side>0?PI:0;
 const a=Math.asin(CORNER/ARC),dx=Math.sqrt(ARC**2-CORNER**2),x=hx-side*dx;
 const bx=side>0?924:36;
 arc(c,hx,270,ARC,turn-a,turn+a,lineColor,1.8);
 for(const k of [-1,1])line(c,[[x,270+k*CORNER],[bx,270+k*CORNER]],lineColor,1.8);
 const stripe=side>0?STRIPE:960-STRIPE;
 const left=Math.min(stripe,bx);
 box(c,left,196,179,148,outer);
 c.strokeStyle=lineColor;c.lineWidth=1.6;c.strokeRect(left,196,179,148);
 arc(c,stripe,270,56,turn-PI/2,turn+PI/2,lineColor,1.6);
 c.setLineDash([7.5,6]);arc(c,stripe,270,56,turn+PI/2,turn+PI*1.5,lineColor,1.35);c.setLineDash([]);
 arc(c,hx,270,38,turn-PI/2,turn+PI/2,lineColor,1.45);
 for(const k of [-1,1]){
   line(c,[[hx,270+k*38],[bx,270+k*38]],lineColor,1.5);
   for(const m of [70,100,130])line(c,[[bx-side*m,270+k*74],[bx-side*m,270+k*80]],lineColor,1.7);
   line(c,[[bx-side*133,270+k*74],[bx-side*133,270+k*80]],lineColor,1.7);
   line(c,[[480+side*112,270+k*233],[480+side*112,270+k*224]],lineColor,1.75);
 }
}
function crest(c,x,y,code,home){
 c.save();c.translate(x,y);c.rotate(-.115);
 oval(c,0,0,65,65,tint(home,-.13),CREAM,2.3);
 oval(c,0,0,59,59,null,'#fff8da83',.95);
 for(const k of [-1,1]){
   arc(c,0,0,45,k>0?.15:PI+.15,k>0?PI-.15:2*PI-.15,'#ffffff26',2.25);
   line(c,[[-44,k*6],[44,k*6]],'#ffffff27',1.8);
 }
 for(const dy of [-17,-10,-3,4,11,18])line(c,[[Math.abs(dy)-85,dy],[84-Math.abs(dy),dy]],CREAM,2.45);
 path(c,[[-72,-22],[80,-22],[72,22],[-80,22]],home);
 c.transform(1,0,-.16,1,0,0);word(c,code,0,1,42,CREAM);
 word(c,'F I V E',0,40,8.4,CREAM);word(c,'H O M E',0,-39,8.4,CREAM);
 c.restore();
}
function courtSurface(club,street){
 const c0=document.createElement('canvas'),res=1.75;
 c0.width=1512*res;c0.height=960*res;
 const c=c0.getContext('2d',{alpha:false});
 c.setTransform(res,0,0,res,276*res,210*res);
 const home=club?.kit?.[0]||'#164389',trim=club?.kit?.[1]||'#fed12a';
 const ab=club?.abbr||'FIVE';
 let state=+club?.id||5713;
 const rng=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/2**32);
 const pick=a=>a[Math.floor(rng()*a.length)];
 box(c,-276,-210,1512,960,'#0f1627');
 function fan(x,y,d,side,face){
   const skin=pick(['#cc9163','#7e5843','#e3b482','#774636','#9b6951']),shirt=pick([home,trim,'#344054','#74899b','#d7d7d2','#293043',home,'#141c2b','#536979']);
   c.save();c.translate(x,y);c.scale(d,d);c.lineCap='round';
   if(face)c.rotate(.095*side);
   oval(c,0,5.6,5.4,2.55,'#040e1d');
   path(c,[[-5,6],[-4.7,-1.8],[-2,-3.5],[2,-3.5],[5,-1.6],[4.5,6]],shirt,'#0c1a2c',.74);
   const cheer=rng();
   for(const j of [-1,1]){
     const high=cheer<.08||(cheer<.16&&j===1);
     const end=high?[-j*5.5,-8]:[-j*.55,4.5];
     line(c,[[j*4.13,-.7],[j*5.2,high?-4:2.7],end],skin,1.54);
     oval(c,end[0],end[1],1,1,skin);
   }
   if(cheer>.83)line(c,[[-2,1],[2,1]],'#d3ffffb9',.96);
   if(cheer>.93)box(c,-1.3,.6,2.6,2.8,'#c4deff',.3);
   oval(c,side*.51,-5.4,2.96,3.73,skin);
   oval(c,side*.44,-7.25,3.1,2.12,pick(['#211e28','#39222a','#161621','#503838']));
   if(cheer<.11)line(c,[[-2.2,-7.5],[3.4,-7.5]],trim,1.69);
   if(face)line(c,[[side*1.65,-5.7],[side*2.36,-5.7]],'#171827',.66);
   c.restore();
 }
 // North + south crowd decks; aisle marks are world-anchored, not screen noise.
 for(const side of [-1,1]){
   for(let i=0;i<12;i++){
     const yy=270+side*(287+i*14);
     box(c,-190,yy-7,1380,14,i%2?'#172333':'#111b2d');
     for(let x=-160;x<=1120;x+=12.5){
       if(Math.abs((x+173)%212-10)<13){box(c,x-6,yy-4,12,6,'#394357');continue;}
       const dx=x+rng()*2.6,dy=yy+rng()*3.3;
       box(c,dx-5.5,dy-7,11,13,'#0b121f',2.7);
       if(rng()<.12)continue;
       fan(dx,dy,.84,side,false);
     }
   }
   box(c,-170,270+side*363-90,1300,180,'#11172869');
   const by=side<0?-9:522;
   box(c,-136,by,1260,24,'#050b14');
   for(let i=-1;i<7;i++){
     const xx=i*166;
     box(c,xx+1,by+1,164,22,i%2?tint(home,-.16):'#122133');
     word(c,i%2?'SIGNATURE   /   FIVE':ab+'   •   COURTSIDE',xx+83,by+12,10.5,i%2?'#fffdf2':MINT);
     for(let k=3;k<22;k+=2)box(c,xx+2,by+k,162,.5,'#0b142b66');
   }
 }
 for(const s of [-1,1])for(let i=0;i<10;i++){
   const xx=480+(493+i*17)*s;
   box(c,xx-8,3,16,514,'#131e30');
   for(let j=0;j<33;j++){
     const y=15+j*15;
     if(Math.abs(y-270)<62)continue;
     if(rng()<.084)continue;
     fan(xx,y,1.04,-s,true);
   }
 }
 for(const side of [-1,1]){
   const x=side<0?-4:964;
   box(c,x-166*(side<0),0,166,540,'#05152d43');
   for(const k of [-1,1]){
     c.save();c.translate(x,270+k*143);c.rotate(side*PI/2);
     box(c,-74,-9,148,18,'#081523',1.7);
     word(c,k>0?ab+'   /   HOME':'SIGNATURE   5',0,1,10,k>0?CREAM:MINT);
     c.restore();
   }
   for(let i=0;i<3;i++){
     const lx=x+side*(38+i*22),ly=225+i*25;
     box(c,lx-9,ly-4,19,14,'#121d2a',4);
     line(c,[[lx-side*3,ly],[lx-side*12,ly-4]],'#253447',4.3);
     line(c,[[lx-side*8,ly-2],[lx-side*11,ly-3]],'#91a5b4',2.2);
     oval(c,lx+side*4,ly-7,5.4,5.1,'#7d5041');
     oval(c,lx+side*4.1,ly-10,5.8,3.2,'#101725');
   }
 }
 // A full hardwood parquet field plus the distinct asphalt half-court.
 const edge=street?'#112d36':tint(home,-.24),paint=street?'#164c54':tint(home,-.08);
 box(c,2,17,956,505,edge);box(c,4,18,952,2,street?MINT:trim);
 box(c,4,519,952,2,street?MINT:trim);
 c.save();c.beginPath();c.rect(36,37,888,466);c.clip();
 if(street){
   box(c,36,37,888,466,'#38464f');
   for(let j=0;j<22000;j++)box(c,36+rng()*888,37+rng()*466,1+rng()*2,.57,rng()>.48?'#f2e8cb22':'#00000025');
   for(let j=-8;j<35;j++)line(c,[[36+36*j,37],[36+36*j-185,503]],'#e4ffff06',16);
   box(c,36,37,444,466,'#1e2f38dd');
 }else{
   for(let j=0;j<47;j++){
     const yy=37+j*10;
     for(let x=36-rng()*86;x<924;){
       const w=80+rng()*58;
       box(c,x,yy,w+.1,10.3,pick(['#d9a56d','#e2b47e','#d7a66b','#eabf89','#e8bb81','#e3b578','#dfaa6e','#e6b880']));
       box(c,x,yy,w,.5,'#71402455');box(c,x,yy,.55,10,'#6b3b213f');
       for(let k=0;k<6;k++)box(c,x+rng()*9,yy+1+rng()*8,w*(.33+rng()*.52),.25,pick(['#754c2b48','#fff9d731']));
       x+=w;
     }
   }
   for(const sx of [228,480,732]){
     const g=c.createRadialGradient(sx,226,11,sx,226,250);
     g.addColorStop(0,'#fffbe951');g.addColorStop(1,'#fff3b900');box(c,sx-250,-18,500,500,g);
   }
 }
 const lineCol=street?'#e7f4e9':tint(home,-.39);
 for(const k of (street?[1]:[-1,1])){
   const hx=k>0?RIM_X:960-RIM_X;
   c.save();c.beginPath();c.arc(hx,270,ARC,0,TAU);c.clip();
   box(c,hx-ARC,270-CORNER,ARC*2,2*CORNER,street?'#4b6875':'#ffe9af43');
   c.restore();
   arch(c,k,lineCol,paint);
   const bx=k>0?STRIPE:36;
   c.save();c.beginPath();c.rect(bx,196,179,148);c.clip();
   for(let j=0;j<15;j++)box(c,bx,197+j*10,179,.5,'#ffecca1f');
   arch(c,k,CREAM,'#00000000');c.restore();
 }
 line(c,[[480,37],[480,503]],street?MINT:lineCol,2);
 if(street){
   c.save();c.translate(531,270);c.rotate(-PI/2);
   word(c,'3 × 3',0,0,60,'#83f2ce');word(c,'F I R S T   T O   2 1',0,39,11,'#c1f1e1');
   c.restore();
 }else crest(c,480,270,ab,home);
 for(const dy of [-1,1]){
   word(c,street?'C I T Y    /    S E R I E S':'S I G N A T U R E    F I V E',street?655:362,270+dy*199,8.6,street?'#adf4dc':lineCol);
   if(!street)word(c,'2 0 2 6    •    2 7',594,270+dy*199,8.6,lineCol);
 }
 const shine=fade(c,0,37,0,503,['#0c0e1819','#fffdf317','#ffffff02','#f3dbad13','#27120f1f']);
 box(c,36,37,888,466,shine);
 for(const x of [103,283,471,716,823]){
   const glow=fade(c,x-25,0,x+30,0,['#fff9eb00','#fff9eb19','#fff9eb00']);box(c,x-25,37,55,466,glow);
 }
 c.restore();
 c.strokeStyle=CREAM;c.lineWidth=2.1;c.strokeRect(36,37,888,466);
 for(const k of [-1,1]){
   c.save();c.translate(480+k*459,270);c.rotate(k*PI/2);
   word(c,street?'S T R E E T   /   F I V E':(club?.name||ab).toUpperCase(),0,0,15.5,CREAM);
   c.restore();
 }
 return c0;
}
function hoop(c,side,point,z,g){
 const rim=g.hoop(side>0?0:1),target=point(rim),x=target.x,y=target.y;
 const bounce=g.net?.x===rim.x?clamp((g.tx-g.net.at)*3,0,1):1;
 const sway=Math.sin(bounce*PI),clock=Math.ceil(g.timer);
 c.save();c.translate(x,y);c.scale(z*side,z);
 // Off-court support; a transparently shaded board keeps the low block legible.
 oval(c,72,6,17,8,'#24172d79');
 path(c,[[56,0],[80,4],[88,-6],[74,-7]],'#253042','#101727',1.4);
 line(c,[[70,-4],[77,-67],[14,-64]],'#121929',6);
 line(c,[[72,-6],[79,-65],[14,-63]],'#536377',2);
 line(c,[[76,-48],[31,-67]],'#243040',2.7);
 path(c,[[64,-5],[74,-1],[79,-35],[67,-39]],'#0d273d','#1c2638',1);
 path(c,[[74,-1],[83,-8],[87,-41],[79,-35]],'#35445b');
 const panel=[[16,-88],[7,-75],[7,-51],[16,-64]];
 path(c,panel,'#dff7ff69','#0a2232',2.4);path(c,panel,null,'#f7f8e9',1.34);line(c,[panel[3],panel[0]],CREAM,1.34);
 path(c,[[14,-75],[10,-69],[10,-59],[14,-65]],'#ffffff12',CREAM,1.1);
 c.save();c.translate(12,-90);c.scale(side,1);box(c,-9,-7,18,12,'#0f1a23',2);
 word(c,String(clock).padStart(2,'0'),0,-.5,10,'#ff7653','center',900,'monospace');c.restore();
 const ty=-RIM_Z;
 line(c,[[0,ty],[11,ty]],'#9b391e',2);
 for(let j=0;j<11;j++){
   const a=j/11*TAU,top=[Math.cos(a)*9,ty+Math.sin(a)*4.1];
   for(const k of [-1,1]){
     const b=a+.33*k;
     line(c,[top,[Math.cos(b)*6.25+sway*2,ty+9+Math.sin(b)*3],
        [Math.cos(a+.59*k)*(4.2+2*sway)+sway*5,ty+17+sway*5+Math.sin(a)*1.9]],'#fffcefde',.73);
   }
 }
 oval(c,0,ty,9.7,4.4,null,'#7a2f26',2.9);
 oval(c,0,ty-.62,9.7,4.4,null,'#ff652e',1.94);
 c.restore();
}
function endHoop(c,side,point,z,g){
 const rim=g.hoop(side>0?0:1),at=point(rim),ty=-RIM_Z;
 const live=g.net?.x===rim.x?clamp((g.tx-g.net.at)*3,0,1):1,sway=Math.sin(live*PI);
 c.save();c.translate(at.x,at.y);c.scale(z,z);
 // Seen along the lane instead of from the sideline: clean square on glass,
 // front edge of the net and a visible base behind each baseline.
 oval(c,0,-45*side,24,9,'#171c2b54');
 path(c,[[-13,-35*side],[13,-35*side],[11,-50*side],[-11,-50*side]],'#1d263c','#171d2b',1.5);
 line(c,[[0,-43*side],[0,ty-13*side]],'#152236',7.8);
 line(c,[[0,-45*side],[0,ty-16*side]],'#596675',2.8);
 const bend=-8*side;
 box(c,-28,ty-27+bend,56,27,'#264758a0',1.7);
 c.strokeStyle='#f4f4e8';c.lineWidth=1.5;c.strokeRect(-28,ty-27+bend,56,27);
 c.lineWidth=.9;c.strokeRect(-8.6,ty-15+bend,17.2,10.4);
 box(c,-10,ty-40+bend,20,9.5,'#101a2c',2);
 word(c,String(Math.ceil(g.timer)).padStart(2,'0'),0,ty-35+bend,7,'#ff8d70');
 for(let j=0;j<11;j++){
   const a=j/11*TAU,top=[Math.cos(a)*11,ty+Math.sin(a)*4.3];
   for(const shift of [-.55,.55])line(c,[top,[Math.cos(a+shift)*7+sway,ty+8+Math.sin(a+shift)*2.1],[Math.cos(a+2*shift)*5+sway*3,ty+14+sway*3]],'#fff5e3db',.73);
 }
 oval(c,0,ty,11.5,4.8,null,'#743820',3.5);
 oval(c,0,ty-.4,11.5,4.8,null,'#ff762e',2.2);
 c.restore();
}

function headArt(c,app,fx,head,face=1,front=1){
 const skin=app.skin,light=tint(skin,.25),hair=app.hair,kind=app.kind,ink='#17212c';
 const dark=tint(hair,-.14),beardInk=app.beardInk||dark,gloss=tint(hair,.21);
 // Longer silhouettes behind the jaw and above the neckline.
 if(kind==='braid'||kind==='loc'||kind==='long'){
   const count=kind==='long'?2:5;
   for(let i=0;i<count;i++){
     const u=count===2?i*2-1:(i-2)*.5,x=fx+u*4.85;
     const length=(kind==='braid'?7.4:kind==='long'?10:9.65)+(i%3)*1.02;
     line(c,[[x,head-3],[x+u*2.2-face*1.25,head+1.8],[x+u*2.48-face*2.5,head+length]],dark,kind==='long'?4.7:kind==='braid'?1.84:2.43);
     if(count>2)line(c,[[x+u*.8,head-2.2],[x+u*1.78-face,head+5]],gloss,.48);
     if(app.hairColor==='mixed')line(c,[[x+u*2.16-face*1.92,head+length-3.2],[x+u*2.48-face*2.5,head+length]],'#b18c56',kind==='long'?2.86:1.31);
   }
 }
 if(kind==='tie')oval(c,fx-face*4.8,head-6.18,3.1,3.8,hair,ink,.46);
 oval(c,fx,head,5.75,6.48,skin,ink,1.05);
 oval(c,fx-face*1.05,head+.3,3.86,5.66,'#4e24191f');
 oval(c,fx+face*2.68,head-1.6,1.45,2.65,light);
 oval(c,fx-face*4.97,head+1.03,1.23,1.7,skin,ink,.49);
 if(front>-.65){
   oval(c,fx+face*3.24,head-.16,.68,.71,'#191c2a');
   if(front>.4)oval(c,fx-face*2.3,head-.24,.61,.60,'#191c2a');
   line(c,[[fx+face*1.5,head-1.9],[fx+face*4.6,head-1.52]],'#2f242a',.75);
   if(front>.4)line(c,[[fx-face*1.3,head-1.9],[fx-face*3.6,head-1.52]],'#2f242a',.69);
   const dx=fx+face*(front>.4?.3:2.5);
   if(app.beard==='short'||app.beard==='full'||app.beard==='shadow'){
     const thick=app.beard==='full'?2.35:app.beard==='short'?1.42:1.12;
     c.save();if(app.beard==='shadow')c.globalAlpha=.43;
     line(c,[[fx-face*4.46,head+1.55],[fx-face*3.45,head+4.57],[dx,head+6.05],[fx+face*3.39,head+4.67],[fx+face*4.6,head+2.22]],beardInk,thick);
     if(app.beard==='full')oval(c,dx,head+5.32,2.5,1.74,beardInk);
     c.restore();
   }
   if(app.beard==='goatee')oval(c,dx,head+5.16,1.78,1.63,beardInk);
   if(app.beard&&app.beard!=='none'&&app.beard!=='shadow')line(c,[[dx-1.38,head+2.87],[dx,head+2.43],[dx+1.35,head+2.83]],beardInk,.68);
   line(c,[[dx-.84,head+3.58],[dx+1.31,head+3.28]],'#583932',.58);
 }
 if(kind!=='shaved'){
   const tall=kind==='afro'?3.73:kind==='curl'?2.81:kind==='loc'?3.28:kind==='sweep'?3.1:kind==='fade'?2.18:kind==='buzz'?1.34:kind==='waves'?1.65:2.25;
   const roof=head-4.55-(kind==='afro'?1.55:kind==='loc'?.46:0);
   oval(c,fx-face*.43,roof,5.63,tall,hair,ink,.38);
   if(kind==='sweep'){
      const B=roof-tall;
      path(c,[[fx-5.7,roof-.53],[fx-3.4,B-.36],[fx+3.56,B-1.18],[fx+5.7,roof+.56],[fx+1.64,roof-1.48],[fx-2,roof-.19]],hair,ink,.42);
      line(c,[[fx-4.8,roof+.28],[fx,roof-2.82],[fx+4,roof-3.03]],gloss,.76);
   }else if(kind==='curl'||kind==='afro'||kind==='loc'){
      for(let i=-2;i<=2;i++)oval(c,fx+i*2.05,roof-tall*.75+Math.abs(i)*.58,1.83+(kind==='afro'?.5:0),1.38+(kind==='loc'?.6:0),i===1&&app.hairColor==='mixed'?'#ae8b5a':i===1?gloss:hair,ink,.24);
      if(kind==='loc'){for(let i=-1;i<=2;i++)line(c,[[fx+i*2.04,roof-.3],[fx+i*2.37+.4,roof-3.75],[fx+i*2.77-.42,roof-4.89]],i===1?gloss:hair,1.68);}
   }else if(kind==='braid'||kind==='waves'){
      for(let i=-2;i<=2;i++)line(c,[[fx+i*1.9,roof+.82],[fx+i*1.75+.2,roof-.66],[fx+i*1.35,roof-1.84]],gloss,.52);
   }
   if(front<-.65&&kind!=='buzz')oval(c,fx,head-.5,5.05,4.88,hair);
 }
 if(app.headband)line(c,[[fx-5.65,head-2.41],[fx,head-2.63],[fx+5.62,head-2.39]],app.headband==='light'?'#f4f1ea':'#273347',1.45);
}
export function portrait(canvas,p){
 const c=canvas.getContext('2d');if(!c)return;
 const app=appearance(p);
 canvas.width=142;canvas.height=142;
 c.fillStyle='#131b24';c.fillRect(0,0,142,142);
 c.save();c.translate(71,83);c.scale(6.18,6.18);
 const w=7.6*app.modelWidth;
 path(c,[[-w,10],[-w*.82,5],[-2.8,3.2],[0,4.65],[2.8,3.2],[w*.82,5],[w,10]],'#294962','#142638',.58);
 headArt(c,app,0,-1.3,1,1);c.restore();
}
// FB-4.2: one procedural player rig for sideline, full court, endline and tape.
// No wall clock, RNG, per-player history or engine writes: scrubbing a recorded
// position produces the same pose. One phase turn is 2π / .072 court units.
const uniforms=new WeakMap(), complexion=new Map(), footlights=new WeakMap();
function playerShadow(c,x,y,z){
 let halo=footlights.get(c);
 if(!halo){
   halo=c.createRadialGradient(0,0,0,0,0,1);
   halo.addColorStop(0,"#180f1fa8");halo.addColorStop(.50,"#23142953");halo.addColorStop(1,"#20112d00");
   footlights.set(c,halo);
 }
 c.save();c.translate(x+3*z,y+.7*z);c.scale(18*z,8.3*z);c.fillStyle=halo;c.fillRect(-1,-1,2,2);c.restore();
}
const sat=x=>clamp(x,0,1), smooth=x=>{const a=sat(x);return a*a*(3-2*a);};
function fabric(c,k){
 let cloth=uniforms.get(k);
 if(!cloth){
   cloth={shirt:fade(c,-7,-3,7,4,[tint(k.body,-.29),tint(k.body,.16),k.body,k.shade]),
     pants:fade(c,-4,0,4,1,[k.shade,k.body,tint(k.body,.06),k.shade])};
   uniforms.set(k,cloth);
 }
 return cloth;
}
function skinSwatch(skin){
 let s=complexion.get(skin);
 if(!s){
   s={color:skin,shadow:tint(skin,-.27),rim:tint(skin,.27),ink:tint(skin,-.6)};
   complexion.set(skin,s);
 }
 return s;
}
// Each foot travels backwards at the speed of the floor during contact.
// Only the free foot lifts; the return arc has zero lift/slope at both ends.
function stride(theta,amp){
 const t=(theta/TAU)%1, plant=.27, h=plant*PI/.072;
 if(t<plant)return [h-t*TAU/.072,0,0];
 const u=(t-plant)/(1-plant),wave=Math.sin(PI*u);
 return [(smooth(u)*2-1)*h, wave*wave*(7.6-3.7*u)*amp, Math.sin(TAU*u)*wave*amp];
}
// Curved taper rather than a uniform-width stick. Flat highlight keeps the
// muscle ridge legible under mobile antialiasing without GPU filter passes.
function muscle(c,x,y,X,Y,a,b,s,far){
 const dx=X-x,dy=Y-y,d=Math.hypot(dx,dy);
 if(d<.05)return;
 const nx=-dy/d,ny=dx/d,mx=x+dx*.44,my=y+dy*.44,w=a*1.28;
 c.beginPath();
 c.moveTo(x+nx*a,y+ny*a);
 c.quadraticCurveTo(mx+nx*w,my+ny*w,X+nx*b,Y+ny*b);
 c.quadraticCurveTo(X+dx*b*1.33/d,Y+dy*b*1.33/d,X-nx*b,Y-ny*b);
 c.quadraticCurveTo(mx-nx*a,my-ny*a,x-nx*a,y-ny*a);
 c.quadraticCurveTo(x-dx*a*1.55/d,y-dy*a*1.55/d,x+nx*a,y+ny*a);
 c.fillStyle=far?s.shadow:s.color;c.fill();
 c.strokeStyle=s.ink;c.lineWidth=.55;c.stroke();
 if(!far){
   const edge=nx+ny<0?1:-1;
   c.beginPath();c.moveTo(x+nx*a*.55*edge,y+ny*a*.55*edge);
   c.quadraticCurveTo(mx+nx*w*.69*edge,my+ny*w*.69*edge,X+nx*b*.37*edge,Y+ny*b*.37*edge);
   c.strokeStyle=s.rim;c.lineWidth=a*.45;c.stroke();
 }
}
function avatar(c,p,k,g,z,at,on,heldBall,action,vertical=false,flat=false){
 const app=appearance(p),str=app.modelWidth,tall=app.modelHeight;
 const s=skinSwatch(app.skin),cloth=fabric(c,k);
 const key=Number(p.id)||p.i*17+p.t*7+5;
 const speed=Math.hypot(p.vx,p.vy),run=smooth((speed-10)/151),plant=smooth((speed-8)/74);
 const fx=vertical?Math.cos(p.heading):Math.sin(p.heading),fy=vertical?-Math.sin(p.heading):Math.cos(p.heading);
 const len=Math.max(1,speed),dx=(vertical?p.vy:p.vx-(flat?0:.184*p.vy))/len;
 const dy=(vertical?-.694*p.vx:flat?p.vy:.609*p.vy)/len/tall;
 const face=fx<0?-1:1, near=-face;
 const shooting=p.actionEnd>g.tx&&p.action!=='board',boarding=p.actionEnd>g.tx&&p.action==='board';
 const def=p.t!==g.t,block=p.guard>0,reach=p.reach>0;
 const boxing=action.kind==='boxout'?action.weight:0,legBend=3.9*boxing;
 const catching=action.kind==='secure'||action.kind==='receive'||action.kind==='boardReach';
 const pass=sat(1-(g.tx-p.passedAt)/.23);
 const charging=on&&g.charge!==null,charge=charging?sat(g.charge*3):0;
 const flight=shooting?Math.sin(PI*sat((g.tx-p.shotAt+.08)/.64)):
   boarding?(action.kind==='secure'?0:Math.sin(PI*sat((p.actionEnd-g.tx)/.25))):block?Math.sin(PI*sat(p.guard/.53)):0;
 const jump=action.lift*11+flight*(shooting?(p.action==='dunk'?14:7.8):boarding?6:9.5);
 const guard=def&&!block?(1-.77*run):0;
 const protect=on&&p.protect>0,carry=on&&!charging;
 const depth=guard*3.9+legBend+(protect?3.3:carry?1.5:0)+(charging?3.7*(1-charge):0);
 const effort=run*(1-flight),step=p.phase,drive=Math.sin(.27*PI-step)*effort;
 const sway=(1-effort)*Math.sin(g.tx*2.7+key%7)*.40;
 const lean=dx*effort*4.25+fx*(1.0+depth*.59+(reach?2.2:0))+sway;
 const bob=1.06*Math.sin(2*step-.2)*effort+sway*.65;
 const hipY=-24.8+depth*.84+bob,hipX=-fx*depth*.52-.7*drive;
 const shoulderY=hipY+depth*.25-16.3+run*.8,shoulderX=hipX+lean;
 const spread=(fy+.25*drive)*str,shoulderSpread=(fy-.25*drive)*str;
 const lateral=fy*.78+fx*.45;
 const groundWidth=(1.4+3.1*Math.abs(fy)+guard*3.5+boxing*5.0+(carry?1:0))*(1-.68*plant);
 const baseWidth=fy*groundWidth+fx*(2.5+guard*4.8+boxing*3.4+(carry?1.5:0))*(1-.74*plant);
 const swing=plant*(1-flight);
 const arcA=stride(step,effort),arcB=stride(step+PI,effort);
 const foot=(side,arc)=>{
   const strideX=dx*arc[0]*swing;
   const x=baseWidth*side+strideX+(shooting&&p.action==='layup'?side*5*flight:0);
   const y=-2.1+dy*arc[0]*swing-side*fx*(1.7+guard*.95)-arc[1]-flight*(2.2+side*.78);
   const hx=hipX+side*2.72*spread,hy=hipY+side*drive*.62;
   const bend=2.8+depth*.85+arc[1]*.71+flight*1.9;
   const kx=hx+(x-hx)*.43+fx*bend+side*lateral*(.67+guard);
   const ky=hy+(y-hy)*.49+fy*bend*.40-arc[1]*.35;
   return {x,y,kx,ky,hx,hy,lift:arc[1],roll:arc[2]*.87+flight*.31};
 };
 const farLeg=foot(-near,near>0?arcB:arcA),nearLeg=foot(near,near>0?arcA:arcB);
 c.save();c.translate(at.x,at.y);c.scale(z,z*tall);
 c.lineCap='round';c.lineJoin='round';
 if(!flight){
   for(const l of [farLeg,nearLeg]){
     oval(c,l.x+fx*1.7,l.y+2.1+l.lift,4.5-l.lift*.45,1.13-l.lift*.11,'#100d213d');
   }
 }
 c.translate(0,-jump);
 function leg(l,side,far){
   const {x,y,kx,ky,hx,hy,roll}=l;
   muscle(c,hx,hy,kx,ky,2.95*str,1.96*str,s,far);
   muscle(c,kx,ky,x,y,2.0*str,1.14*str,s,far);
   oval(c,kx,ky,1.8*str,1.25,far?s.shadow:s.color);
   const calfX=x+(kx-x)*.4,calfY=y+(ky-y)*.4;
   line(c,[[calfX,calfY],[x,y]],far?'#c5cdd0':'#fdfbf4',3.0*str);
   line(c,[[calfX-1.2,calfY+.65],[calfX+1.2,calfY+.65]],k.ink,.64);
   // High-top, sole and coloured heel follow the toe through the push-off.
   const toe=Math.abs(fx)<.44?(fy<0?-side:side):face;
   c.save();c.translate(x,y);c.scale(toe*(.70+.30*Math.abs(fx)),1);c.rotate(roll);
   const leather=key%3===1?k.edge:far?'#bdcada':'#fffef9';
   path(c,[[-1.85,-1.7],[1.35,-1.36],[3,-.4],[5.1,.1],[5.48,1.43],[-2.1,1.49]],leather,INK,.62);
   line(c,[[-1.85,1.68],[3.8,1.78],[5.3,1.4]],k.ink,1.02);
   path(c,[[-1.82,-.8],[.72,.6],[2.7,.24],[-1.48,1.04]],k.ink);
   c.restore();
 }
 function shorts(l,far){
   const {kx,ky,hx,hy}=l;
   const angle=clamp(Math.atan2(hx-kx,ky-hy),-.96,.96);
   c.save();c.translate(hx,hy);c.rotate(angle);c.scale(str,1);
   c.beginPath();c.moveTo(-3.1,-3.2);c.quadraticCurveTo(-3.5,.4,-3.94,6);
   c.quadraticCurveTo(-.4,7.3,3.95,6.1);c.lineTo(2.8,-3.4);c.closePath();
   c.fillStyle=far?k.shade:cloth.pants;c.fill();c.strokeStyle=INK;c.lineWidth=.63;c.stroke();
   line(c,[[-3.5,4.92],[-.2,5.43],[3.51,4.99]],k.edge,.85);
   if(!far)path(c,[[-3,-2],[-2.1,4.96],[-3.44,4.75]],k.edge);
   c.restore();
 }
 leg(farLeg,-near,true);leg(nearLeg,near,false);
 shorts(farLeg,true);shorts(nearLeg,false);
 const arm=(side,far)=>{
   const ax=shoulderX+side*5.65*shoulderSpread+fx*(far?1.25:-2.55)*(1-Math.abs(fy));
   const ay=shoulderY+1.42-side*fx*1.07+side*drive*.75;
   const handSide=side*(fy+.32*fx),swingArm=-side*drive;
   let ex=ax+handSide*2.34+dx*swingArm*6.5-fx*1.85,
     ey=ay+8.4-2.7*effort+dy*swingArm*3,
     wx=ex+handSide*1.64+fx*(4.9+1.62*effort)+dx*swingArm*2.8,
     wy=ey+4.8-5.1*effort-swingArm*4.6+dy*swingArm*2;
   if(guard){
     const handDir=side*(fy+.5*fx);
     ex+=(ax+handDir*5.2+fx*2.4-ex)*guard;
     ey+=(ay+4.6+(far?-2.5:1.4)-ey)*guard;
     wx+=(ax+handDir*9.5+fx*6.4-wx)*guard;
     wy+=(ay+(far?-1.5:6.4)+sway*1.7-wy)*guard;
   }
   if(carry&&side===p.hand){
     wx=clamp((heldBall.x-at.x)/z,ax-16,ax+16);
     wy=clamp((heldBall.y-at.y)/(z*tall)-4,ay+1,ay+17);
     ex=ax+(wx-ax)*.37-fx*1.68+2.32*handSide;
     ey=ay+(wy-ay)*.52+Math.max(0,6-(wy-ay)*.31);
   }else if(protect){
     ex=ax+handSide*4.7;ey=ay+6.4;wx=ex+fx*7.9;wy=ey-2.4;
   }
   if(reach||pass){
     const through=reach?1:smooth(pass*2);
     ex+=(ax+fx*8+handSide*3-ex)*through;ey+=(ay+2-ey)*through;
     wx+=(ax+fx*15+handSide*2-wx)*through;wy+=(ay+side*1.52+fy*4.8-wy)*through;
   }
   if(charging){
     const bx=(heldBall.x-at.x)/z,by=(heldBall.y-at.y)/(z*tall);
     wx=bx+side*3.3;wy=by+2.42;
     ex=ax+fx*(3.3+charge*4.1)+side*2;ey=ay+7.2-charge*6.6;
   }
   if(shooting||boarding&&!catching||block){
     const weight=shooting?smooth((p.actionEnd-g.tx)/.225):smooth(flight*2.35);
     const oneHand=shooting&&(p.action==='layup'||p.action==='dunk');
     const extend=oneHand&&side!==p.hand;
     ex+=(ax+fx*(shooting?4.9:1.4)+side*2.7-ex)*weight;
     ey+=(ay+(extend?5:-6.4)-ey)*weight;
     wx+=(shoulderX+side*(block?10:boarding?6:extend?12:2.4)+fx*(shooting?7:0)-wx)*weight;
     wy+=(ay+(extend?9:shooting?-13.6:-15.3)-wy)*weight;
   }
   if(boxing){
     const sideOut=handSide*.77+side*.38;
     ex+=(ax+sideOut*4.6-ex)*boxing;ey+=(ay+5.2-ey)*boxing;
     wx+=(ax+sideOut*7.1+fx*2.1-wx)*boxing;wy+=(ay+10.2-wy)*boxing;
   }else if(catching||action.kind==='outlet'){
     const push=action.kind==='outlet',k=action.weight;
     const bx=push?fx*13:clamp((heldBall.x-at.x)/z,-21,21);
     const by=push?shoulderY+3:clamp((heldBall.y-at.y)/(z*tall)+jump,shoulderY-17,shoulderY+19);
     const x=bx+side*2.75,y=by+1.9;
     wx+=(x-wx)*k;wy+=(y-wy)*k;
     ex+=(ax+(x-ax)*.52+side*2.1-ex)*k;ey+=(ay+(y-ay)*.52+4.5-ey)*k;
   }
   // Cap the reach even if an extremely foreshortened hand target sits
   // on the other side of the player in the endline projection.
   const reachLen=Math.hypot(wx-ax,wy-ay);
   if(reachLen>18.8){
     wx=ax+(wx-ax)*18.8/reachLen;wy=ay+(wy-ay)*18.8/reachLen;
   }
   // Keep upper arm / forearm inside their projected radius, without
   // forcing a 2D elbow flip as the athlete turns to face the camera.
   const offsetX=ex-(ax+wx)*.5,offsetY=ey-(ay+wy)*.5;
   const bend=Math.min(1,Math.sqrt(Math.max(0,97-.25*reachLen*reachLen))/(Math.hypot(offsetX,offsetY)||1));
   ex=(ax+wx)*.5+offsetX*bend;ey=(ay+wy)*.5+offsetY*bend;
   muscle(c,ax,ay,ex,ey,2.31*str,1.49*str,s,far);
   muscle(c,ex,ey,wx,wy,1.67*str,.94*str,s,far);
   oval(c,ex,ey,1.37*str,1.17,far?s.shadow:s.color);
   if((key+side)%3===0)
     line(c,[[ex*.41+wx*.59,ey*.41+wy*.59],[ex*.26+wx*.74,ey*.26+wy*.74]],k.edge,2.8);
   const palm=reach||block||shooting||boarding||catching||pass>.2||(carry&&side===p.hand);
   const turn=palm?(carry&&side===p.hand?1.44:Math.atan2(ex-wx,wy-ey)):fx*.55;
   oval(c,wx,wy,palm?1.36:1.6,palm?2.35:1.8,far?s.shadow:s.color,s.ink,.51,turn);
 };
 arm(-near,true);
 const tilt=Math.atan2(lean,hipY-shoulderY);
 const width=str*(.80+.20*Math.abs(fy)),bodyHeight=Math.hypot(hipY-shoulderY,lean);
 c.save();c.translate(shoulderX,shoulderY);c.rotate(tilt);c.scale(width,bodyHeight/16);
 // Neck, curved armholes, V-neck, waist folds and piping move together.
 path(c,[[-2.45,-4],[2.4,-4],[2.9,1.8],[-2.75,1.8]],s.shadow,s.ink,.6);
 c.beginPath();c.moveTo(-2.45,-1.17);c.quadraticCurveTo(-5.1,-.83,-6.61,.92);
 c.quadraticCurveTo(-6.31,5.85,-5.2,9.35);c.lineTo(-5.96,15.7);
 c.quadraticCurveTo(0,17.05,6,15.7);c.lineTo(5.26,9.47);
 c.quadraticCurveTo(6.7,4.84,6.61,.92);c.quadraticCurveTo(5.23,-.86,2.45,-1.17);
 c.quadraticCurveTo(.1,3.17,-2.45,-1.17);c.closePath();c.fillStyle=cloth.shirt;c.fill();
 c.strokeStyle=INK;c.lineWidth=.75;c.stroke();
 const seam=face;
 path(c,[[-6.5*seam,1.4],[-3.84*seam,7.52],[-3.27*seam,15.6],[-5.95*seam,15.24],[-5.14*seam,9.42]],k.shade);
 line(c,[[-6.25*seam,1.62],[-4.32*seam,7.61],[-4.91*seam,15.21]],k.edge,1.11);
 line(c,[[5.92*seam,1.96],[5.07*seam,5.8]],k.edge,.9);
 line(c,[[-2.5,-.81],[0,1.16],[2.58,-.81]],k.edge,.94);
 path(c,[[-5.6,12.4],[3.78,14.35],[-5.03,14.12]],'#06102541');
 line(c,[[-5.4,15.31],[0,15.85],[5.42,15.38]],k.text,.6);
 word(c,p.number??(p.i+1),fx*.77,8.21,7.42,k.text,'center',900,'Arial,sans-serif');
 c.restore();
 c.save();c.translate(shoulderX+fx*1.33,shoulderY-5.67);
 c.rotate(tilt*.25);c.scale(.665,.68);
 headArt(c,app,0,0,face,fy);c.restore();
 arm(near,false);
 c.restore();
}
function ball(c,p,z,t){
 c.save();c.translate(p.x,p.y);c.scale(.835*z,.835*z);c.rotate(t*4.7);
 oval(c,0,0,6.46,6.46,'#b83b17','#341d1b',1.19);
 oval(c,-.65,-.85,5.39,5.27,'#ff842a');
 oval(c,-2.14,-2.54,2.55,1.93,'#ffb64a');
 arc(c,-8.5,0,6.55,-.85,.85,'#542219',.86);
 arc(c,8.5,0,6.55,PI-.85,PI+.85,'#542219',.86);
 line(c,[[-6,0],[6,0]],'#5f271d',.83);
 line(c,[[0,-6],[0,6]],'#5f271d',.83);
 c.restore();
}
// Painter's order: varnish, shadows, call marks, articulated sprites, rim / ball, UI.
export class Arena {
 constructor(canvas,ctx){this.canvas=canvas;this.ctx=ctx;this.trail=[];this.key='';}
 draw(g,camera,flat=false,narrow=false,overlay=null){
   const c=this.ctx,focus=g.sel(),owner=g.own(),flight=g.flight;
   const z=flat?1:camera.z;
   const vertical=!!overlay?.portrait;
   const [sx,b,k,d,ox,oy]=flat?[1,0,0,1,0,0]:vertical?endlineMatrix(camera):sidelineMatrix(camera);
   const point=p=>({x:p.x*sx+p.y*k+ox,y:p.x*b+p.y*d+oy-(p.z||0)*z});
   const ab=g.tags.join('+')+(g.rules.street?'-3':'-5');
   if(this.key!==ab){
     this.key=ab;this.floor=courtSurface(g.clubs[0],g.rules.street);
     this.strip=kits(g.clubs);this.trail=[];
   }
   const ratio=this.canvas.height/540,w=this.canvas.width/ratio,bleed=vertical?(w-960)*.5:Math.max(0,(w-960)*.5);
   c.setTransform(ratio,0,0,ratio,bleed*ratio,0);box(c,-bleed,0,960+2*bleed,540,'#0b1623');
   c.save();c.transform(sx,b,k,d,ox,oy);c.drawImage(this.floor,-276,-210,1512,960);c.restore();
   c.lineCap='round';c.lineJoin='round';
   const sorted=[...g.players].sort((a,b)=>vertical?b.x-a.x||a.y-b.y:a.y-b.y||a.x-b.x);
   const bp=g.fpos(),ballAt=point(bp),floor=point({...bp,z:0});
   const pins=[],areas=[];
   const actionFor=p=>ballAction(g,p,bp);
   this.canvas.dataset.zoom=z.toFixed(3);
   this.canvas.dataset.actors=String(sorted.filter(p=>{const q=point(p);return q.x>=-bleed&&q.x<=960+bleed&&q.y>0&&q.y<540;}).length);
   const risk=p=>p&&p!==owner&&!g.flight&&owner.t===p.t&&g.passRisk?.(owner,p)>.052;
   for(const p of sorted){
     const at=point(p),x=at.x,y=at.y,focused=p===focus,on=p===owner&&!flight;
     if(x<-70-bleed||x>1030+bleed||y<-25||y>665)continue;
     if(p.t===0)areas.push({i:p.i,x:(x+bleed)*ratio,y:(y-24*z)*ratio,rx:16*z*ratio,ry:29*z*ratio});
     playerShadow(c,x,y,z);
     if(focused||on){
       const vc=focused?MINT:'#ff723f';
       oval(c,x,y+1.2*z,15.1*z,7.91*z,'#11152235',INK,3.5*z);
       oval(c,x,y+1.2*z,15.1*z,7.91*z,null,vc,1.77*z);
       if(focused){
         const f=p.heading,tip=point({x:p.x+24*Math.sin(f),y:p.y+24*Math.cos(f)});
         const a=Math.atan2(tip.y-y,tip.x-x);
         c.save();c.translate(x,y);c.rotate(a);c.scale(z,z);
         path(c,[[20.4,0],[14,-3.9],[14,3.9]],MINT,INK,.9);c.restore();
       }
     }
     const passTarget=g.t===0&&((flight?.kind==='pass'&&flight.to===p.i&&p.t===0)||
       (!flight&&overlay?.target===p));
     if(passTarget&&!focused){
       oval(c,x,y,14*z,7*z,null,'#16332a',2.4*z);
       oval(c,x,y,14*z,7*z,null,risk(p)?'#ff995b':'#ffee96',1.37*z);
     }
     if((focused||on||passTarget)&&x>9-bleed&&x<951+bleed&&y>=12&&y<553)pins.push({p,x,y,focused,on,passTarget});
   }
   for(const mark of [g.cut,g.screen]){
     if(!mark||mark.t)continue;
     const target=point(mark),from=point(g.teams[mark.t][mark.i]);
     c.setLineDash([7,8]);c.lineDashOffset=-g.tx*28;
     line(c,[[from.x,from.y],[target.x,target.y]],'#142436a8',3.52);
     line(c,[[from.x,from.y],[target.x,target.y]],'#fdffce',1.8);
     c.setLineDash([]);c.lineDashOffset=0;
     oval(c,target.x,target.y,12*z,7*z,'#2eab895e',MINT,2);
   }
   if(flight?.kind==='rebound'&&!g.lab){
     const floorSpot=flight.loose?{...bp,z:0}:flight.b,{x,y}=point(floorSpot);
     const radius=flight.loose?8:11,ink=flight.loose?'#ffdfacb9':'#fff1c6a1';
     oval(c,x,y,radius*z,radius*.53*z,'#2416122e','#312f2c80',2.0);
     oval(c,x,y,radius*z,radius*.53*z,null,ink,1.15);
   }
   oval(c,floor.x,floor.y,6.4*z,3.1*z,'#0f173356');
   const rims=g.rules.street?[1]:[-1,1];
   const drawn=p=>{const q=point(p);return q.x>-43*z-bleed&&q.x<960+43*z+bleed&&q.y>-29*z&&q.y<540+66*z;};
   const bodyList=sorted.filter(drawn);
   if(vertical){
     endHoop(c,1,point,z,g);
     for(const p of bodyList){
       avatar(c,p,this.strip[p.t],g,z,point(p),p===owner&&!flight,ballAt,actionFor(p),true);
     }
     if(!g.rules.street)endHoop(c,-1,point,z,g);
   }else{
     for(const p of bodyList)if(p.y<270)avatar(c,p,this.strip[p.t],g,z,point(p),p===owner&&!flight,ballAt,actionFor(p),false,flat);
     for(const side of rims)hoop(c,side,point,z,g);
     for(const p of bodyList)if(p.y>=270)avatar(c,p,this.strip[p.t],g,z,point(p),p===owner&&!flight,ballAt,actionFor(p),false,flat);
   }
   if(!overlay?.reduced&&(flight?.kind==='shot'||flight?.kind==='pass')){
     for(let j=5;j>0;j--){
       if(flight.at<j*.021)continue;
       const q=point(g.fpos(-j*.021));
       oval(c,q.x,q.y,(5.5-j*.62)*z,(5.5-j*.62)*z,'rgba(253,166,62,'+(.35-j*.055)+')');
     }
   }
   ball(c,ballAt,z,g.tx);
   if(g.charge!==null&&owner===focus){
     const at=point(focus);
     const near=g.pressure(focus).near;
     const offset=near&&point(near).x>at.x?-1:1;
     const x=clamp(at.x+offset*27*z,30-bleed,925+bleed),y=clamp(at.y-97,82,485),len=110;
     const {target,width}=g.shotWindow();
     box(c,x-6.5,y-len*.5-3,13,len+6,'#0c142bf1',6);
     box(c,x-3.8,y-len*.5,7.6,len,'#37435a',4);
     box(c,x-3.8,y+len*(.5-target-width),7.6,len*width*2,MINT,2);
     box(c,x-9,y+len*(.5-clamp(g.charge,0,1))-1.35,18,2.7,'#fff7d4',1);
   }
   const taken=[];
   for(const mark of pins.sort((a,b)=>Number(b.focused)-Number(a.focused))){
     const {p,focused,passTarget}=mark,label=lastName(p);
     let size=flat?14:narrow?18:15;
     c.font='bold '+size+'px Arial, sans-serif';
     const w=Math.min(211,c.measureText(label).width+22);
     const x=clamp(mark.x,w/2+3-bleed,957-w/2+bleed);
     const ys=[mark.y+z*14+8,mark.y-z*56-8,mark.y+z*14+37,mark.y-z*56-37].filter(y=>y>15&&y<522);
     const overlaps=y=>taken.some(t=>Math.abs(t.x-x)<(t.w+w)/2&&Math.abs(t.y-y)<29);
     const obstructs=y=>sorted.some(t=>{
       if(t===p)return false;
       const q=point(t);
       return Math.abs(x-q.x)<w/2+10*z&&Math.abs(y-q.y+z*39)<12+z*11;
     })||(Math.abs(x-ballAt.x)<w/2+7*z&&Math.abs(y-ballAt.y)<12+7*z);
     const y=ys.find(y=>!overlaps(y)&&!obstructs(y))??ys.find(y=>!overlaps(y))??ys[0]??510;
     taken.push({x,y,w});
     const color=focused?MINT:passTarget?(risk(p)?'#ff995b':'#ffea9a'):'#ff9c7d';
     box(c,x-w/2,y-12,w,24,'#111725ec',5);
     word(c,label,x,y+.3,size,color,'center',800);
     if(focused){
       box(c,x-w/2+3,y+10,w-6,3.3,'#233548',1.5);
       box(c,x-w/2+3,y+10,Math.max(.2,(w-6)*p.stamina),3.3,p.stamina<.24?'#ff724c':MINT,1.5);
     }
   }
   if(overlay?.guide){
     for(const a of areas){
       const x=a.x/ratio-bleed,y=clamp(a.y/ratio-32*z-13,17,511);
       oval(c,x,y,13,13,INK,MINT,1.8);
       word(c,String(a.i+1),x,y,16,CREAM);
     }
   }
   for(const p of [focus,...(overlay?.target?[overlay.target]:[])]){
     const q=point(p),m=edgeMarker({x:(q.x+bleed)*960/(960+2*bleed),y:q.y},46);
     if(!m||flat||pins.some(a=>a.p===p)||q.x>=25-bleed&&q.x<=935+bleed&&q.y>32&&q.y<507)continue;
     m.x=m.x*(960+2*bleed)/960-bleed;m.y=clamp(m.y,75,narrow?386:468);
     c.save();c.translate(m.x,m.y);c.rotate(m.angle);
     path(c,[[13,0],[-8,-7],[-8,7]],p===focus?MINT:'#ffefae',INK,2);c.restore();
     const name=p===focus?'나':'패스 · '+lastName(p);
     const x9=clamp(m.x-45*Math.cos(m.angle),63-bleed,897+bleed),y9=m.y-24*Math.sin(m.angle);
     box(c,x9-57,y9-10,114,20,'#17212df0',4);word(c,name,x9,y9,12.5,CREAM);
     if(p!==focus&&p.t===0)areas.push({i:p.i,x:(x9+bleed)*ratio,y:y9*ratio,rx:56*ratio,ry:20*ratio});
   }
   if(g.net&&g.tx-g.net.at<.8){
     const elapsed=g.tx-g.net.at,at=point({...g.net,z:RIM_Z+12});
     c.save();c.globalAlpha=clamp((.8-elapsed)*3.4,0,1);
     const y=clamp(at.y-54*elapsed-12,35,510);
     box(c,at.x-29,y-17,58,34,INK,6);
     word(c,'+'+g.net.points,at.x,y,24,g.net.t?'#ff947c':MINT);c.restore();
   }
   if(!flat&&g.rules.street&&!g.streetCleared&&!g.flight&&!g.over){
     box(c,340,69,280,34,'#111c2ce8',6);word(c,'아크 밖으로 이동 · 클리어',480,86,17,'#fff1be');
   }
   if(!g.lab&&!g.rules.street&&!g.ft&&!g.front&&!g.over&&g.possessionAge>4&&g.t===0&&!flight){
     const left=Math.max(0,8-g.possessionAge).toFixed(1);
     box(c,393,67,174,31,'#341720ed',6);word(c,'하프라인까지 '+left+'초',480,83,16.5,'#ffc384');
   }
   const s=g.shotFeedback;
   if(s&&s.until>g.tx&&!g.ft&&!g.over){
     const msg=[s.grade,s.label,s.contest].filter(Boolean).join('  /  '),x=480;
     box(c,x-125,13,250,34,'#101725ec',5);
     word(c,msg,x,30,16.7,s.accuracy&&s.grade?MINT:CREAM);
   }
   // The court an attack actually targets, including the shared street rim.
   if(!g.over&&!g.ft&&!flat){
     const side=g.dir(g.t),rim=point(g.hoop(g.t));
     if(rim.x<16-bleed||rim.x>944+bleed||rim.y<25||rim.y>527){
       const right=rim.x>480,vertical=rim.x>=16-bleed&&rim.x<=944+bleed;
       const x=vertical?clamp(rim.x,90-bleed,870+bleed):right?893+bleed:67-bleed;
       const y=vertical?(rim.y<30?52:overlay?.portrait?493:narrow?405:490):29;
       box(c,x-55,y-12,110,24,'#1a2531ef',5);
       word(c,vertical?(rim.y<30?'↑ 골대':'↓ 골대'):right?'골대  ▶':'◀  골대',x,y,13.5,g.t?'#ffb093':'#e9c46a');
     }
   }
   if(!flat&&!vertical&&!g.lab&&!g.over&&!overlay?.paused&&!overlay?.replay&&!g.ft){
     const right=false,px=15-bleed,py=14,w=narrow?122:136,h=w*466/888;
     c.save();c.translate(px-(right?w:0),py);
     const alpha=ballAt.y<h+20&&(right?ballAt.x>px-w-25:ballAt.x<px+w+25)?.23:.89;
     c.globalAlpha=alpha;
     box(c,-4,-4,w+8,h+8,'#081325e9',6);
     c.strokeStyle='#8a9cad';c.lineWidth=1;c.strokeRect(1,1,w-2,h-2);
     line(c,[[w*.5,1],[w*.5,h]],'#7e91a5',.88);
     if(g.rules.street)box(c,1,1,w*.5,h-2,'#101a2bc7');
     for(const k of (g.rules.street?[1]:[-1,1])){
       const hx=k===1?w*.944:w*.056;
       arc(c,hx,h/2,w*.25,k===1?PI/2:-PI/2,k===1?PI*1.5:PI/2,'#516176',.92);
       c.strokeRect(hx+(k===1?-1:0)*w*.143,h*.351,w*.143,h*.298);
     }
     const x=q=>(q.x-36)*w/888,y=q=>(q.y-37)*h/466;
     for(const q of sorted){
       const own=q===focus||q===overlay?.target;
       oval(c,x(q),y(q),own?4.2:3.25,own?4.2:3.25,q===overlay?.target?'#ffe07e':q.t?'#ff936d':MINT,own?CREAM:INK,own?1.48:.66);
     }
     oval(c,x(bp),y(bp),2.96,2.96,'#ffb669','#101421',1.05);
     c.restore();
   }
   if(overlay?.paused||g.over){
     box(c,-bleed,0,960+2*bleed,540,'#06111c8e');
     const result=g.score[0]===g.score[1]?'무승부':g.score[0]>g.score[1]?'승리':'패배';
     const title=g.over?(g.lab?'훈련 완료':g.autoplay?'경기 종료':result):'일시정지';
     word(c,g.over?'F I N A L':'T I M E   O U T',480,210,17,MINT);
     word(c,title,480,257,46,'white');
     word(c,g.lab?'그린 '+g.greens+'/15   ·   성공 '+g.box[0].fg+'/15':g.tags[0]+'  '+g.score[0]+'  :  '+g.score[1]+'  '+g.tags[1],480,310,24,'white');
   }
   return areas;
 }
}

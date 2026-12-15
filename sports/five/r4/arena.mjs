import {look as appearance} from './appearance.mjs';
import {sidelineMatrix,edgeMarker,endlineMatrix} from './camera.mjs';
import {clamp,dist,ARC,CORNER,RIM_Z,RIM_X,STRIPE} from './engine.mjs';
import {lastName} from './selection.mjs';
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
function avatar(c,p,k,g,z,at,on,heldBall){
 const app=appearance(p);
 const moving=clamp(Math.hypot(p.vx,p.vy)/161,0,1),str=app.modelWidth,tall=app.modelHeight;
 const key=Number(p.id)||p.i*17+p.t*7+5;
 const skin=app.skin,shadow=tint(skin,-.29),light=tint(skin,.26);
 const gait=Math.sin(p.phase)*moving;
 const shooting=p.actionEnd>g.tx&&p.action!=='board',boarding=p.actionEnd>g.tx&&p.action==='board';
 const def=p.t!==g.t,block=p.guard>0,reach=p.reach>0;
 const charge=on&&g.charge!==null?clamp(g.charge*2.75,0,1):0;
 const f=Math.sin(p.heading),front=Math.cos(p.heading),face=f<-.055?-1:1;
 const jump=shooting?Math.sin(PI*clamp((g.tx-p.shotAt+.08)/.64,0,1))*(p.action==='dunk'?16:8.6):
   boarding?Math.sin(PI*clamp((p.actionEnd-g.tx)/.25,0,1))*6:
   block?Math.sin(PI*clamp(p.guard/.53,0,1))*9.5:0;
 const lean=clamp(p.vx/84,-3,3)+(reach?face*3.5:0);
 const crouch=(def&&!block?2.7:0)+(p.protect?3:0)+(charge?3*(1-charge):0);
 const bob=(1-Math.abs(Math.cos(p.phase)))*1.3*moving;
 const shoulders=-35+crouch+bob,ham=-19+crouch*.49+bob,head=shoulders-7.2;
 const step=p.phase,sep=(def?6.7:4.3)+(p.boost>0?1.6:0);
 const limb=(pts,base,w,hi,outline='#162035')=>{
   line(c,pts,outline,w+1.25);line(c,pts,base,w);
   if(hi)line(c,pts.map(([x,y])=>[x-.62,y-.7]),hi,w*.36);
 };
 c.save();c.translate(at.x,at.y);c.scale(z,z*tall);c.translate(0,-jump);
 c.lineCap='round';c.lineJoin='round';
 function leg(sign){
   const knee=[sign*sep+gait*sign*4*f+face*1.1,ham*.51-Math.abs(gait)*1.6];
   const lift=jump>0?1.4:Math.max(0,Math.cos(step)*sign)*5*moving;
   const ankle=[sign*sep-gait*sign*8*f,-2.1+sign*gait*2.8*front-lift];
   const hip=[sign*3.4*str,ham+1];
   limb([hip,knee,ankle],sign<0?shadow:skin,4.65,sign<0?skin:light);
   line(c,[[knee[0]*.4+ankle[0]*.6,knee[1]*.4+ankle[1]*.6],ankle],CREAM,4.6);
   const toe=[ankle[0]+face*3.9,ankle[1]+.76];
   limb([[ankle[0]-face,ankle[1]],toe],key%3===1?k.edge:'#f6f4ee',3.4,'#ffffff');
   line(c,[[ankle[0]-face*1.4,ankle[1]+1.42],[toe[0]+face*.91,toe[1]+1.33]],k.ink,1.34);
 }
 leg(-face);leg(face);
 const arm=(sign,far)=>{
   const start=[lean+sign*6.27*str,shoulders+1.9];
   let elbow=[start[0]+sign*3.5,start[1]+7],hand=[elbow[0]+sign*1.4+sign*gait*5*f,elbow[1]+5.5];
   if(def&&!block){elbow=[start[0]+sign*5.25,start[1]+2];hand=[elbow[0]+sign*6.2,start[1]+.65+gait*2];}
   if(on&&!charge&&sign===p.hand){
     const x=clamp((heldBall.x-at.x)/z,-14,14),y=clamp((heldBall.y-at.y)/(z*tall)-4,-32,-16);
     elbow=[start[0]*.61+x*.4+sign*2,shoulders+7.6];hand=[x,y];
   }
   if(p.protect&&on){
     const carry=sign===p.hand;
     elbow=[start[0]+sign*4,shoulders+6];hand=carry?[lean+sign*7,shoulders+5.6]:[lean+sign*15,shoulders+3];
   }
   if(reach||p.passedAt>g.tx-.2){elbow=[lean+face*8,shoulders+3];hand=[lean+face*15,shoulders+2+sign*2];}
   if(charge){
     elbow=[lean+sign*7.9,shoulders+7-10*charge];hand=[lean+face*5+sign*3.2,shoulders+5-16*charge];
   }
   if(shooting||boarding||block){
     elbow=[lean+sign*8,shoulders-4.8];
     hand=[lean+sign*(block?12:4)+face*(shooting?6.5:0),shoulders-(p.action==='dunk'?14.9:12.5)];
     if(shooting&&p.action==='layup'&&sign!==face)hand=[lean+sign*12,shoulders+3.8];
   }
   limb([start,elbow,hand],far?shadow:skin,4.17,far?skin:light);
   if((key+sign)%3===0)line(c,[[elbow[0]*.34+hand[0]*.66,elbow[1]*.34+hand[1]*.66],
      [elbow[0]*.21+hand[0]*.79,elbow[1]*.21+hand[1]*.79]],k.edge,4.56);
   oval(c,hand[0],hand[1],2.12,2.3,far?shadow:skin);
 };
 arm(-face,true);
 // Shorts, edge tape, jersey side panel and collar are separate pieces.
 path(c,[[-6.8,ham-4],[6.8,ham-4],[8.1,ham+4],[1.1,ham+4],[0,ham+1],[-1.4,ham+4],[-8.1,ham+4]].map(([x,y])=>[x*str,y]),k.shade,INK,1);
 line(c,[[-7.3,ham+2.5],[-2.1,ham+2.5]],k.edge,1.04);
 line(c,[[2.1,ham+2.5],[7.3,ham+2.5]],k.edge,1.04);
 c.save();c.translate(lean,shoulders);c.scale(str,1);
 oval(c,0,-1,3.4,3.75,skin);
 path(c,[[-7.8,-.3],[-3,-1.2],[0,.7],[3,-1.2],[7.8,-.3],[6.2,14],[-6.2,14]],k.body,INK,1.05);
 path(c,[[6.2*face,1],[7.4*face,2],[6.1*face,14],[3.3*face,14]],k.shade);
 line(c,[[-6.8,1.3],[-5.6,13.4]],k.edge,1.35);
 line(c,[[-3.5,-.3],[0,1.4],[3.5,-.3]],k.edge,1.1);
 line(c,[[-5.8,13.9],[5.8,13.9]],k.text,.66);
 word(c,p.number??(p.i+1),0,8.12,7.2,k.text,'center',900,'Arial,sans-serif');
 c.restore();
 const fx=lean+face*1.17;
 headArt(c,app,fx,head,face,front);
 arm(face,false);
 c.restore();
}
function ball(c,p,z,t){
 c.save();c.translate(p.x,p.y);c.scale(z,z);c.rotate(t*4.7);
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
   this.canvas.dataset.zoom=z.toFixed(3);
   this.canvas.dataset.actors=String(sorted.filter(p=>{const q=point(p);return q.x>=-bleed&&q.x<=960+bleed&&q.y>0&&q.y<540;}).length);
   const risk=p=>p&&p!==owner&&!g.flight&&owner.t===p.t&&g.passRisk?.(owner,p)>.052;
   for(const p of sorted){
     const at=point(p),x=at.x,y=at.y,focused=p===focus,on=p===owner&&!flight;
     if(x<-70-bleed||x>1030+bleed||y<-25||y>665)continue;
     if(p.t===0)areas.push({i:p.i,x:(x+bleed)*ratio,y:(y-24*z)*ratio,rx:16*z*ratio,ry:29*z*ratio});
     oval(c,x+3.5*z,y+1*z,14.5*z,6.74*z,'#19121f45');
     oval(c,x+4*z,y-.3*z,9*z,4.3*z,'#201a2d30');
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
     const {x,y}=point(flight.b),u=clamp(1-flight.at/flight.d,0,1);
     oval(c,x,y,19*z,10*z,'#f9c04036','#593916',2.5);
     oval(c,x,y,(12+u*11)*z,(7+u*6)*z,null,'#ffe384',2.1);
     line(c,[[x-7*z,y],[x+7*z,y]],'#fff3a9',1.5);
     line(c,[[x,y-4*z],[x,y+4*z]],'#fff3a9',1.5);
   }
   oval(c,floor.x,floor.y,6.4*z,3.1*z,'#0f173356');
   const rims=g.rules.street?[1]:[-1,1];
   const drawn=p=>{const q=point(p);return q.x>-43*z-bleed&&q.x<960+43*z+bleed&&q.y>-29*z&&q.y<540+66*z;};
   const bodyList=sorted.filter(drawn);
   if(vertical){
     endHoop(c,1,point,z,g);
     for(const p of bodyList){
       const model={...p,heading:Math.atan2(Math.cos(p.heading),-Math.sin(p.heading)),vx:p.vy};
       avatar(c,model,this.strip[p.t],g,z,point(p),p===owner&&!flight,ballAt);
     }
     if(!g.rules.street)endHoop(c,-1,point,z,g);
   }else{
     for(const p of bodyList)if(p.y<270)avatar(c,p,this.strip[p.t],g,z,point(p),p===owner&&!flight,ballAt);
     for(const side of rims)hoop(c,side,point,z,g);
     for(const p of bodyList)if(p.y>=270)avatar(c,p,this.strip[p.t],g,z,point(p),p===owner&&!flight,ballAt);
   }
   if(flight?.kind==='shot'||flight?.kind==='pass'){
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
     const right=g.dir(g.t)<0,px=right?945+bleed:15-bleed,py=14,w=narrow?122:136,h=w*466/888;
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

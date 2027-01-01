// 코트 바닥, 림, 관중. 선 위치는 판정 숫자(tuning.court)에서 가져온다.
import { mixHex } from '../ui.mjs';
import { ellipse, shade } from '../play/mesh.mjs';
const TAU = Math.PI * 2, WOOD = '#d9b27f', WOOD2 = '#cba16f', LINE = '#fffbf1';
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));

export function createArena(cam, C, color) {
  const dark = mixHex(color, '#14181d', 0.35);
  const poly = (g, pts, fill) => { g.fillStyle = fill; g.beginPath(); pts.forEach((p, i) => { const q = cam.at(p[0], p[1], p[2] || 0); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.closePath(); g.fill(); };
  const path = (g, pts, w, c) => { g.strokeStyle = c; g.lineCap = 'butt'; g.lineJoin = 'round'; g.lineWidth = Math.max(1.2, w * Math.max(.1,cam.at(0,cam.c.full?cam.c.trackY:5)[2])); g.beginPath(); pts.forEach((p, i) => { const q = cam.at(p[0], p[1], p[2] || 0); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke(); };
  const W = C.halfWidth, L = 14, fullLength=C.length>14?C.length:28, side = Math.sqrt(C.arc ** 2 - C.corner ** 2), from = Math.asin(side / C.arc);
  const arc = seq(40, (k) => { const a = from + (Math.PI - 2 * from) * k; return [Math.cos(a) * C.arc, C.hoopY + Math.sin(a) * C.arc]; });
  const three = [[C.corner, 0], ...arc, [-C.corner, 0]], ring = (x, y, r, a = 0, b = TAU, z = 0) => seq(28, (k) => [x + Math.cos(a + (b - a) * k) * r, y + Math.sin(a + (b - a) * k) * r, z]);
  // Hardwood layout: narrow alternating boards and staggered joints, in world space.
  const plankW=.30, planks=Math.ceil(2*W/plankW), joints=[];
  for(let i=0;i<planks;i++)for(let y=.7+((i*37)%19)/10;y<=L+7;y+=2.3)joints.push([-W+i*plankW,y]);
  const woodPal=['#d5ae78','#d9b680','#d1a672','#e0bb86','#d7b07a','#daa975'];
  function paintFloor(g) {
    poly(g,[[-30,-2.6],[30,-2.6],[30,24],[-30,24]],'#242932');poly(g,[[W+1.5,-2],[W+12,-2],[W+12,L+8],[W+1.5,L+8]],'#303d4a');path(g,[[W+3,-2],[W+3,L+8]],.08,'#566778');
    poly(g, [[-W-1.55,-1.5],[W+1.55,-1.5],[W+1.55,L+7],[-W-1.55,L+7]], '#303844');
    poly(g, [[-W - 1.5, -1.5], [W + 1.5, -1.5], [W + 1.5, L + 7], [-W - 1.5, L + 7]], dark);
    // Edge of painted apron with double inlay.
    path(g,[[-W-1.17,L+7],[-W-1.17,-1.14],[W+1.17,-1.14],[W+1.17,L+7]],.04,mixHex(color,'#e6e4dc',.25));
    poly(g,[[-W,0],[W,0],[W,L+7],[-W,L+7]],WOOD);
    for(let i=0;i<planks;i++){const x=-W+i*plankW,b=Math.min(W,x+plankW);poly(g,[[x,0],[b,0],[b,L+7],[x,L+7]],woodPal[((i*17)%woodPal.length)]);}
    g.beginPath();g.lineWidth=.65;g.strokeStyle='rgba(88,58,28,.22)';
    for(let i=1;i<planks;i++){const a=cam.at(-W+i*plankW,0),b=cam.at(-W+i*plankW,L+7);g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);}
    for(const [x,y] of joints){const a=cam.at(x,y),b=cam.at(Math.min(W,x+plankW),y);g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);}g.stroke();
    // Paint and controlled broad specular sheen remain below all court markings.
    poly(g, [[-2.45, 0], [2.45, 0], [2.45, 5.8], [-2.45, 5.8]], color);
    const far=cam.at(0,0)[1],near=cam.at(0,L+7)[1],shine=g.createLinearGradient(0,far,0,near);shine.addColorStop(0,'rgba(255,255,245,.17)');shine.addColorStop(.35,'rgba(255,255,245,.025)');shine.addColorStop(.67,'rgba(255,247,220,.12)');shine.addColorStop(1,'rgba(15,22,30,.08)');
    poly(g,[[-W,0],[W,0],[W,L+7],[-W,L+7]],shine);
    const logo=cam.at(0,L,.01);g.save();g.translate(logo[0],logo[1]);g.scale(1,Math.max(.2,cam.c.sin));g.font=`700 ${Math.max(14,logo[2]*.7)}px BHS, sans-serif`;g.textAlign='center';g.textBaseline='middle';g.globalAlpha=.6;g.fillStyle=dark;g.fillText('SIGNATURE FIVE',0,0);g.restore();
    path(g, [[-W, L + 7], [-W, 0], [W, 0], [W, L + 7]], 0.07, LINE);
    path(g, [[-2.45, 0], [-2.45, 5.8], [2.45, 5.8], [2.45, 0]], 0.06, LINE); path(g, ring(0, 5.8, 1.8, 0, Math.PI), 0.06, LINE); path(g, ring(0, C.hoopY, 1.25, 0, Math.PI), 0.05, LINE);
    path(g, three, 0.08, LINE); path(g, [[-W, L], [W, L]], 0.07, LINE); path(g, ring(0, L, 1.8), 0.07, LINE);
  }
  // Moving full-court camera cannot reuse a screen-space floor bitmap.
  function paintFull(g){
    const A=fullLength,rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
    poly(g,rect(W+1.5,-2,10.5,A+4),'#303d4a');path(g,[[W+3,-2],[W+3,A+2]],.085,'#586979');path(g,[[W+6,-2],[W+6,A+2]],.035,'#465665');poly(g,rect(-W-2,-2,2*W+4,A+4),dark);poly(g,rect(-W,0,2*W,A),WOOD);for(const q of [-1,1]){path(g,[[q*(W+1.15),0],[q*(W+1.15),A]],.065,mixHex(color,'#f1f1ed',.45));for(let y=3;y<A;y+=7)path(g,[[q*(W+.26),y],[q*(W+.8),y]],.05,'#d9dedc');}
    for(let i=0;i<planks;i++){const x=-W+i*plankW;poly(g,rect(x,0,Math.min(W,x+plankW)-x,A),woodPal[(i*17)%woodPal.length]);}
    g.beginPath();g.lineWidth=.55;g.strokeStyle='rgba(76,48,24,.19)';
    const y0=Math.max(0,cam.c.trackY-13),y1=Math.min(A,cam.c.trackY+13);
    for(let i=0;i<planks;i++){const x=-W+i*plankW,from=.7+((i*37)%19)/10;for(let y=from+Math.max(0,Math.floor((y0-from)/2.3))*2.3;y<=y1;y+=2.3){const a=cam.at(x,y),b=cam.at(Math.min(W,x+plankW),y);g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);}}
    g.stroke();for(const end of [0,1]){const mirror=pts=>pts.map(p=>[p[0],end?A-p[1]:p[1],p[2]||0]);
      poly(g,mirror([[-2.45,0],[2.45,0],[2.45,5.8],[-2.45,5.8]]),color);
      path(g,mirror([[-2.45,0],[-2.45,5.8],[2.45,5.8],[2.45,0]]),.06,LINE);
      path(g,mirror(ring(0,5.8,1.8,0,Math.PI)),.06,LINE);path(g,mirror(ring(0,C.hoopY,1.25,0,Math.PI)),.05,LINE);path(g,mirror(three),.08,LINE);
    }
    path(g,[[-W,0],[W,0],[W,A],[-W,A],[-W,0]],.07,LINE);path(g,[[-W,A/2],[W,A/2]],.07,LINE);path(g,ring(0,A/2,1.8),.07,LINE);
    const q=cam.at(0,A/2,.01);g.save();g.translate(q[0],q[1]);g.scale(1,cam.c.sin);g.font=`700 ${Math.max(11,q[2]*.56)}px BHS,sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillStyle='rgba(30,38,46,.85)';g.fillText('SIGNATURE FIVE',0,0);g.restore();
  }
  function fullCrowd(g,time,hype){
    const c=cam.c;g.fillStyle='#1b222e';g.fillRect(0,0,c.w,c.h);const A=c.full?fullLength:L+7,pal=[color,'#657080','#d7d3ca','#a6a3a0','#313c51'];
    // World-space tiers and seats (not a fixed background as the camera travels).
    const visible=(p,u)=>p[2]>0&&p[0]>-u&&p[0]<c.w+u&&p[1]>-u&&p[1]<c.h+u;
    for(const end of [0,1]){const sy=end?A+10:-10,sg=end?1:-1;
      for(let r=3;r>=0;r--){const y=sy+sg*(1.8+r*.92),z=5.5+r*.64;poly(g,[[-26,y,z],[26,y,z],[26,y+sg*.92,z],[-26,y+sg*.92,z]],'#33404e');path(g,[[-26,y,z],[26,y,z]],.045,'#6f8495');}
      poly(g,[[-26,sy,4.3],[26,sy,4.3],[26,sy,5.4],[-26,sy,5.4]],'#223040');path(g,[[-26,sy,5.1],[26,sy,5.1]],.10,mixHex(color,'#d8f0fc',.65));for(let x=-24;x<25;x+=4){poly(g,[[x,sy,5.45],[x+3.5,sy,5.45],[x+3.5,sy,5.82],[x,sy,5.82]],'#647a8b');}
    }
    for(let r=5;r>=0;r--){
      const z=.62+r*.58,w=9+r*.8;
      for(const x of [-1]){const y0=Math.max(-2,c.trackY-14),y1=Math.min(A+2,c.trackY+14),xx=x*w;
        poly(g,[[xx,y0,z],[xx+x*.8,y0,z],[xx+x*.8,y1,z],[xx,y1,z]],r%2?'#354252':'#293443');path(g,[[xx,y0,z],[xx,y1,z]],.045,'#7c8794');
        for(let y=Math.floor(y0/.94)*.94;y<=y1;y+=.94){const p=cam.at(xx+x*.35,y,z+.32),u=p[2]*.8;if(visible(p,u)&&u>2)body(g,[p[0],p[1],u,pal[((Math.floor(y/.94)+r)%5+5)%5],'#ae8a73',0],hype*u*.08);}
      }
      for(const end of [0,1]){const y=(end?A+3:-3)+(end?1:-1)*r*.88;
        poly(g,[[-13,y,z],[13,y,z],[13,y+(end?1:-1)*.88,z],[-13,y+(end?1:-1)*.88,z]],r%2?'#354252':'#293443');
        for(let x=-12;x<=12;x+=.86){const p=cam.at(x,y,z+.32),u=p[2]*.8;if(visible(p,u)&&u>2)body(g,[p[0],p[1],u,pal[((Math.floor(x/.86)+r)%5+5)%5],'#ae8a73',0],hype*u*.08);}
      }
    }
    for(const x of [-1])for(let y=Math.floor(Math.max(0,c.trackY-13)/4)*4;y<Math.min(A,c.trackY+13);y+=4)poly(g,[[x*9,y,0],[x*9,y+3.8,0],[x*9,y+3.8,.7],[x*9,y,.7]],Math.round(y/4)%2?color:dark);
  }
  // 관중석은 한 번 그려 두고 옮겨 쓴다
  let stands = null, floorLayer=null;
  function floor(g){const c=cam.c;if(c.full)return paintFull(g);if(!floorLayer)return paintFloor(g);g.save();g.translate(c.zx,c.zy+c.shake);g.scale(c.zoom,c.zoom);g.translate(-c.zx,-c.zy);g.drawImage(floorLayer,0,0,c.w,c.h);g.restore();}
  function buildStands(w, h, dpr) {
    const cv = document.createElement('canvas'); cv.width = w * dpr; cv.height = h * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr);
    floorLayer=document.createElement('canvas');floorLayer.width=w*dpr;floorLayer.height=h*dpr;const fg=floorLayer.getContext('2d');fg.scale(dpr,dpr);
    const c=cam.c, zoom=c.zoom, shake=c.shake;c.zoom=1;c.shake=0;paintFloor(fg);if(c.side){c.zoom=zoom;c.shake=shake;return;}
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const back=g.createLinearGradient(0,0,0,h);back.addColorStop(0,'#0b1017');back.addColorStop(.45,'#232c39');back.addColorStop(1,'#10141a');g.fillStyle=back;g.fillRect(0,0,w,h);
    // Upper arena lamps and suspended catwalk; cached once on resize.
    g.fillStyle='#313b49';g.fillRect(0,h*.06,w,h*.022);for(let i=0;i<=w;i+=Math.max(24,w/24)){const glow=g.createRadialGradient(i,h*.075,1,i,h*.075,14);glow.addColorStop(0,'rgba(236,247,255,.7)');glow.addColorStop(1,'rgba(236,247,255,0)');g.fillStyle=glow;g.fillRect(i-14,h*.075-14,28,28);}
    const people = [], rows = 26;
    for (let r = rows - 1; r >= 0; r--) {
      const y = -3.6 - r * 0.95, z = 0.5 + r * 0.72, a = cam.at(-40, y, z), b = cam.at(40, y, z), u = a[2];
      if (a[1] < -40) continue;
      g.fillStyle=r%2?'#242a33':'#29303a';g.fillRect(0,a[1],w,u*1.4);
      g.fillStyle='rgba(185,195,208,.17)';g.fillRect(0,a[1],w,Math.max(1,u*.055));
      if(r%7===0){g.fillStyle='#141b26';g.fillRect(0,a[1]+u*.35,w,u*.34);g.fillStyle=mixHex(color,'#d7e2f2',.38);g.fillRect(0,a[1]+u*.36,w,u*.075);}
      for (let x = a[0] + (r % 2) * u * 0.35; x < b[0]; x += u * 0.74) {
        if (x < -10 || x > w + 10 || rnd() < 0.12 || Math.abs(((x - w / 2) / u) % 13) > 12.2) continue;
        const near = 1 - r / rows, c = rnd() < 0.42 ? color : ['#e8e2d6', '#5b6675', '#c5b49a', '#39424f', '#8b96a5'][Math.floor(rnd() * 5)];
        people.push([x, a[1] - u * 0.05, u, mixHex(c, '#1d2229', 0.62 - near * 0.34), mixHex(['#d9a984', '#b07a52', '#74482f'][Math.floor(rnd() * 3)], '#1d2229', 0.5 - near * 0.3), rnd() * TAU]);
      }
    }
    // 앉아 있을 때는 관중까지 그려 둔 그림 한 장만 쓴다
    const full = document.createElement('canvas'); full.width = cv.width; full.height = cv.height; const q = full.getContext('2d'); q.drawImage(cv, 0, 0); q.scale(dpr, dpr); for (const p of people) body(q, p, 0);
    stands = { cv, full, people, w, h };c.zoom=zoom;c.shake=shake;
  }
  const body = (g, [x, y, u, c, s], up) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y - up, u * 0.27, u * 0.36, 0, Math.PI, TAU); g.fill(); g.fillRect(x - u * 0.27, y - up - 0.5, u * 0.54, u * 0.4 + up); g.fillStyle = s; g.beginPath(); g.arc(x, y - u * 0.46 - up, u * 0.17, 0, TAU); g.fill(); };
  function crowd(g, time, hype) {
    const c = cam.c;if(c.full||c.side)return fullCrowd(g,time,hype); g.save(); g.translate(c.zx, c.zy + c.shake); g.scale(c.zoom, c.zoom); g.translate(-c.zx, -c.zy);
    g.drawImage(hype > 0.02 ? stands.cv : stands.full, 0, 0, stands.w, stands.h);
    if (hype > 0.02) for (const p of stands.people) body(g, p, Math.max(0, Math.sin(time * 9 + p[5])) * p[2] * 0.4 * hype);
    g.restore();
    // 광고판
    const board = (x0, x1, c0) => { poly(g, [[x0, -2.6, 0], [x1, -2.6, 0], [x1, -2.6, 0.85], [x0, -2.6, 0.85]], c0); };
    board(-30,30,'#0c1015');for(let i=-4;i<5;i++){const x=i*6.4;board(x-2.9,x+2.9,i%2?dark:color);const q=cam.at(x,-2.6,.44);g.fillStyle='rgba(255,255,255,.87)';g.font=`600 ${Math.max(6,q[2]*.27)}px system-ui`;g.textAlign='center';g.textBaseline='middle';g.fillText(i%2?'BASKETBALL':'SIGNATURE',q[0],q[1]);}
    path(g,[[-30,-2.6,.85],[30,-2.6,.85]],.035,'#89939d');
  }
  const B = C.hoopY - 0.38, rim = 0.23;
  function hoopBack(g, clock,end=0) {
    const mirror=pts=>end?pts.map(p=>[p[0],fullLength-p[1],p[2]||0]):pts,
      face=(g,pts,fill)=>poly(g,mirror(pts),fill),line=(g,pts,w,c)=>path(g,mirror(pts),w,c);
    face(g,[[-.62,-1.55,0],[.62,-1.55,0],[.62,-.36,0],[-.62,-.36,0]],'#15191d');
    face(g,[[-.25,-1.1,0],[.25,-1.1,0],[.22,-1.1,2.35],[-.22,-1.1,2.35]],dark);
    face(g,[[-.16,-1.1,2.35],[.16,-1.1,2.35],[.16,-1.1,3.2],[-.16,-1.1,3.2]],'#717e8b'); line(g, [[0, -1.1, 3.1], [0, B - 0.05, 3.35]], 0.16, '#3b434e');
    face(g, [[-0.92, B, 2.9], [0.92, B, 2.9], [0.92, B, 3.97], [-0.92, B, 3.97]], 'rgba(215,231,238,.50)'); line(g, [[-0.92, B, 2.9], [0.92, B, 2.9], [0.92, B, 3.97], [-0.92, B, 3.97], [-0.92, B, 2.9]], 0.07, color);
    line(g, [[-0.3, B, 3.08], [0.3, B, 3.08], [0.3, B, 3.53], [-0.3, B, 3.53], [-0.3, B, 3.08]], 0.045, '#d8442f');
    if (clock != null) { // 공격 시간은 백보드 위 시계에 뜬다
      face(g, [[-0.42, B, 4.05], [0.42, B, 4.05], [0.42, B, 4.62], [-0.42, B, 4.62]], '#12161b'); const q = cam.at(0,end?fullLength-B:B,4.32);
      g.fillStyle = clock < 3 ? '#ff6a4a' : '#ffd27a'; g.font = `${0.5 * q[2]}px BHS, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(Math.ceil(clock), q[0], q[1] + 1);
    }
    line(g, ring(0, C.hoopY, rim, Math.PI, TAU, C.rimH), 0.05, '#c9471d');
  }
  function hoopFront(g, swish,end=0) {
    const line=(g,pts,w,c)=>path(g,end?pts.map(p=>[p[0],fullLength-p[1],p[2]||0]):pts,w,c);
    const n = 13, bot = seq(n, (k) => { const a = k * Math.PI; return [Math.cos(a) * rim * (0.55 + swish * 0.35), C.hoopY + Math.sin(a) * rim * 0.55, C.rimH - 0.46 + swish * 0.14]; }), top = seq(n, (k) => [Math.cos(k * Math.PI) * rim, C.hoopY + Math.sin(k * Math.PI) * rim, C.rimH]);
    for (let i = 0; i < n; i++) { line(g, [top[i], bot[Math.min(n - 1, i + 1)]], 0.012, 'rgba(255,255,255,.85)'); line(g, [top[i], bot[Math.max(0, i - 1)]], 0.012, 'rgba(255,255,255,.85)'); }
    line(g,bot,0.014,'rgba(255,255,255,.85)');line(g,top.map((p,i)=>p.map((v,k)=>(v+bot[i][k])*.5)),.008,'rgba(244,250,255,.67)'); line(g, ring(0, C.hoopY, rim, 0, Math.PI, C.rimH), 0.055, '#f2641e');
  }
  return { floor, buildStands, crowd, hoopBack, hoopFront, ring, path, hoopY: C.hoopY };
}
export function drawBall(g, cam, b, spin) {
  const q = cam.at(b.x, b.y, b.z), r = Math.max(4, 0.13 * cam.c.size * q[2]);
  ellipse(g,q[0],q[1],r,r,'#e8792d',.94);
  g.strokeStyle = '#653916'; g.lineWidth = Math.max(0.55, r * 0.09); g.stroke();
  g.save(); g.translate(q[0], q[1]); g.rotate(spin); g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.moveTo(r * 0.35, -r * 0.93); g.quadraticCurveTo(-r * 0.25, 0, r * 0.35, r * 0.93); g.stroke(); g.restore();
}

/* 명예의 전당 전용 금속 부조. 밝기를 높이로 그린 뒤 표면의 기울기로 빛을 계산한다. */
(function (ui) {
  'use strict';
  const thumbnails = new Map(), enlarged = new Map();

  function sculpt(g, t) {
    const gray = v => 'rgb(' + v + ',' + v + ',' + v + ')';
    function ramp(gradient, values) {
      values.forEach((v, i) => gradient.addColorStop(i / (values.length - 1), gray(v)));
      return gradient;
    }
    function vertical(y, end, ...levels) {
      return ramp(g.createLinearGradient(0, y, 0, end), levels);
    }
    function dome(x, y, r, ...levels) {
      return ramp(g.createRadialGradient(x,y,0,x,y,r), levels);
    }
    function draw(path, value, width) {
      const p = new Path2D(path), ink = typeof value === 'number' ? gray(value) : value;
      if (width) { g.lineWidth=width; g.strokeStyle=ink; g.stroke(p); }
      else { g.fillStyle=ink; g.fill(p); }
    }
    function mirror(fn) {
      fn(); g.save(); g.translate(256,0); g.scale(-1,1); fn(); g.restore();
    }
    g.lineCap=g.lineJoin='round';
    g.fillStyle='#000'; g.fillRect(0,0,256,256);

    // Laurel stems and the base of the bust.
    mirror(() => {
      draw('M52 198 Q15 150 34 90', 54, 2);
      for (let i=0; i<8; i++) {
        const a=i/8, x=52-74*a+56*a*a, y=198-96*a-12*a*a;
        g.save(); g.translate(x,y); g.rotate(Math.atan2(-74+112*a,96+24*a));
        draw('M0 0Q-13 -3 -14 -19Q-2 -14 0 0M1 -4Q0 -16 11 -24Q13 -12 1 -4',76);
        draw('M-1 -2L-10 -13M2 -6L8 -18',38,1.4);
        g.restore();
      }
    });
    draw('M21 235 Q25 211 47 201 L94 179 H162 L209 201 Q231 211 235 235 Q128 263 21 235',dome(128,244,112,146,126,59));
    mirror(() => {
      draw('M24 234 Q32 214 51 207 L82 193 Q57 215 57 242',vertical(196,244,123,102,70));
      draw('M61 199 Q44 213 42 228 M75 193 Q65 204 63 216',78,2);
      draw('M83 188 Q83 208 128 240 L128 247 Q73 212 74 192Z',133);
      draw('M78 191 Q82 213 127 244',94,2.4);
    });
    draw('M85 181 L95 162 H161 L171 181 Q164 209 128 234 Q92 209 85 181',59);
    draw('M97 144 H159 L163 189 Q154 207 128 222 Q102 207 93 189Z',vertical(165,222,53,91,138));
    mirror(()=>draw('M95 181 Q105 196 121 208 Q109 187 106 169Z',96));
    // Cheek and jaw proportions follow the saved face selection.
    g.save();
    g.translate(128,0); g.scale(t.face==='wide'?1.09:t.face==='narrow' ? 0.9 : 1,1); g.translate(-128,0);
    const hair={black:66,dark:72,brown:80,light:90,blond:102,red:78,gray:95}[t.hair];
    const tone={y:0,w:4,h:-6,b:-12}[t.skin];
    const long=t.hairLen==='long';
    mirror(()=>{
      if(long) {
        draw('M76 79 Q60 116 66 137 Q70 159 54 182 Q70 197 98 177 L94 86Z',hair);
        for(let x=63;x<91;x+=6) draw('M'+x+' 182 q13 -18 6 -42',hair+14,2);
      }
      draw('M80 110 C56 87 54 118 65 143 Q69 154 83 148Z',dome(72,127,24,71,112,85));
      draw('M67 125 Q59 101 74 117 L76 135 Q68 141 70 129',66,3);
    });
    const jaw=t.face==='narrow'?1:t.face==='wide'?-1:0;
    const face='M74 78 Q128 50 182 78 L179 126 Q175 155 '+(169-4*jaw)+' 161 Q145 187 137 187 H119 Q111 187 '+(87+4*jaw)+' 161 Q81 155 77 126Z';
    draw(face,dome(128,118,69,187+tone,171+tone,140+tone,98+tone));
    g.save(); g.clip(new Path2D(face));
    function model(x,y,rx,ry,level) {
      g.save();g.translate(x,y);g.scale(rx,ry);
      const grad=g.createRadialGradient(0,0,0,0,0,1);
      grad.addColorStop(0,gray(level));grad.addColorStop(1,'transparent');
      g.fillStyle=grad;g.fillRect(-1,-1,2,2);g.restore();
    }
    mirror(()=>{
      model(101,110,23,16,108+tone);
      model(100,129,23,19,179+tone);
      model(90,147,17,19,134+tone);
      model(103,96,22,11,187+tone);
      draw('M108 135 Q100 142 104 153 Q104 143 112 136Z',144+tone);
      draw('M76 82 H86 L82 99 L81 '+(t.hairLen==='short'?109:130)+' L75 136Z',hair);
    });
    model(128,173,24,15,180+tone);
    model(128,161,15,5,135+tone);
    if(['full','short','stubble'].includes(t.beard)){
      const full=t.beard==='full', shade=t.beard==='stubble'?142:hair+30;
      mirror(()=>{
        draw(full ? 'M76 112 Q88 145 108 142 L113 158 Q119 162 128 161 V191 H75Z'
          : 'M76 120 Q92 166 115 166 L128 168 V191 H75Z',shade);
        for(let x=84;x<129;x+=4){
          const y=186-(128-x)*.67, len=(full?14:7)+x%5;
          draw('M'+x+' '+y+' q-2 -4 -3 -'+len,shade-18,1.5);
        }
      });
    }
    g.restore();
    mirror(()=>{
      const thick=t.brow==='thick', line=t.eye==='line';
      draw('M88 103 Q96 91 117 101 L119 '+(thick?107:104)+' Q98 97 88 103Z',hair+19);
      draw('M90 111 Q102 101 115 112 Q102 121 90 111',102);
      draw('M91 111 Q103 104 114 111',57,line?3.5:2);
      if(line){
        draw('M92 111 Q102 109 113 111 Q101 116 92 111',48);
        draw('M98 111 Q102 110 106 111',25,3);
      }else{
        draw('M94 111 Q103 105 112 112 Q102 117 94 111',184+tone);
        draw('M99 108 Q102 106 106 108 Q107 116 102 115 Q98 114 99 108Z',36);
        if(t.eye==='spark') draw('M101 109h1',214,2);
      }
      draw('M93 116 Q103 122 114 116',151+tone,1.6);
    });
    // Nose bridge, nostrils, lips and facial hair.
    const nose=t.nose==='long'?140:135, wide=t.nose==='wide'?16:12;
    draw('M121 104 Q128 99 135 104 L138 '+nose+' Q128 '+(nose+8)+' 118 '+nose+'Z',vertical(104,nose,174+tone,198+tone,227+tone));
    mirror(()=>{
      draw('M120 '+(nose-9)+'q-12 11 3 10',175+tone,5);
      draw('M'+(128-wide)+' '+nose+' Q120 '+(nose-3)+' 124 '+(nose+2),112,2.7);
    });
    const smile=t.mouth==='smile', left=t.mouth==='wide'?106:111;
    draw('M'+left+' 151 Q128 166 '+(256-left)+' 151 Q128 155 '+left+' 151',179+tone);
    draw('M'+left+' '+(smile?146:151)+' Q128 '+(smile?157:152)+' '+(256-left)+' '+(smile?146:151),86,2.7);
    if(!['none','stubble'].includes(t.beard))mirror(()=>{
      draw('M128 143 Q114 137 105 154 Q115 148 128 149Z',hair+23);
      draw('M124 143l-8 4M116 143l-6 5',hair+44,1.5);
    });
    g.restore();

    // Paneled cap, raised star and stitched brim.
    draw('M121 19 Q120 10 128 10 Q136 10 135 19Z',120);
    draw('M65 87 L68 53 C70 34 94 16 128 16 C162 16 186 34 188 53 L191 87Z',dome(128,82,72,174,155,109,75));
    mirror(()=>{
      draw('M127 17 Q90 23 93 74 M71 48 L69 81',87,1.6);
      draw('M81 46h1',57,4);
    });
    draw('M128 28 L133 41 L147 42 L136 51 L140 65 L128 57 L116 65 L120 51 L109 42 L123 41Z',192);
    draw('M128 29V48L110 42L123 41Z M128 48L147 42L136 51L140 65Z M128 48L116 65L128 57Z',171);
    draw('M65 82 Q128 54 191 82 L185 101 Q128 81 71 101Z',87);
    draw('M65 82 Q128 50 191 82 Q196 86 186 96 Q128 74 70 96 Q60 86 65 82Z',dome(128,103,69,227,194,152,111));
    draw('M66 88 Q128 62 190 88',150,1.6);
    draw('M70 95 Q128 73 186 95',196,3);
  }

  // Smooth the steps in the casting before taking the surface normals.
  function blur(a,n,r) {
    const tmp = new Float32Array(a.length);
    function pass(src,dst) {
      for(let y=0;y<n;y++){
        let sum=0, row=y*n;
        for(let i=0;i<r;i++)sum+=src[row+i];
        for(let x=0;x<n;x++){
          if(x+r<n)sum+=src[row+x+r];
          if(x>r)sum-=src[row+x-r-1];
          dst[x*n+y]=sum/(2*r+1);
        }
      }
    }
    pass(a,tmp); pass(tmp,a);
  }

  function cast(ctx, n, traits) {
    ctx.scale(n/256,n/256);
    sculpt(ctx,traits);
    const image=ctx.getImageData(0,0,n,n), rgba=image.data;
    const height=new Float32Array(n*n);
    for(let i=0;i<height.length;i++)height[i]=rgba[4*i];
    blur(height,n,Math.max(1,Math.round(n/320)));
    // Blend the fine bevels with the broader curvature of the portrait.
    const broad=height.slice();
    blur(broad,n,Math.round(n/46));
    blur(broad,n,Math.round(n/60));
    const gold=[[31,15,8],[78,40,14],[145,82,29],[195,132,52],[237,184,87],[255,224,144],[255,249,212]];
    let seed=9;
    const scale=n/9100;
    rgba.fill(0);
    for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
      const i=y*n+x, h=height[i], k=4*i;
      if(h<1)continue;
      const dx=(height[i-1]-height[i+1]+2.8*(broad[i-1]-broad[i+1]))*scale;
      const dy=(height[i-n]-height[i+n]+2.8*(broad[i-n]-broad[i+n]))*scale;
      const inv=1/Math.sqrt(1+dx*dx+dy*dy);
      const light=(.63-.5*dx-.59*dy)*inv;
      const shine=Math.max(0,(.91-.27*dx-.31*dy)*inv);
      const edge=Math.max(0,(.47+.84*dx-.25*dy)*inv);
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const grain=(seed/4294967296-.5)*.34;
      const value=.32+2.45*light+.009*h+2.2*Math.pow(shine,18)+3.1*edge**6+.029*(h-broad[i])+grain;
      const v=Math.max(0,Math.min(5.999,value)), j=Math.floor(v);
      for(let c=0;c<3;c++)rgba[k+c]=gold[j][c]+(gold[j+1][c]-gold[j][c])*(v-j);
      rgba[k+3]=Math.min(255,h*14);
    }
    return image;
  }

  ui.hallRelief = function (doc, look, size) {
    const canvas=doc.createElement('canvas');
    if(!canvas.getContext || typeof Path2D==='undefined')return null;
    const zoom=size>160, n=zoom?512:224;
    canvas.width=canvas.height=n;
    const ctx=canvas.getContext('2d');
    if(!ctx)return null;
    const traits=ui.realArt.traitsOf(look), key=JSON.stringify(traits);
    const cache=zoom?enlarged:thumbnails;
    let image=cache.get(key);
    if(!image){
      try { image=cast(ctx,n,traits); }
      catch (err) {
        // Canvas readback may be disabled by browser privacy settings.
        if(err.name==='SecurityError')return null;
        throw err;
      }
      if(cache.size>=(zoom?2:50))cache.delete(cache.keys().next().value);
      cache.set(key,image);
    }
    ctx.putImageData(image,0,0);
    canvas.className='hall-relief';
    canvas.setAttribute('aria-hidden','true');
    return canvas;
  };
})(window.CareerUI);

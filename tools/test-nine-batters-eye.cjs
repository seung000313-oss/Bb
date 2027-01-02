'use strict';
// Run locally with the repository harness, e.g. node tools/test-nine-batters-eye.cjs 3d
// Render the actual stadium layer alone, so a sleeve, HUD or bat cannot bias the measurement.
const assert = require('node:assert/strict');
const {browser,site} = require('./browser-harness.cjs');

function sample(id,three){
  const oldCtx=ctx, oldEye=n9BatterEye;
  const target=document.createElement('canvas');
  target.width=W;target.height=H;
  ctx=target.getContext('2d',{willReadFrequently:true});
  try{
    setPark(id);setPitchCam();
    const eye=oldEye();
    if(!eye||!Number.isFinite(eye.w+eye.h+eye.z)||eye.z<25)throw Error(id+' invalid screen');
    const spec=three?{W,H,DPR:1,now:1,day:0,cam,park:n9BuildEnginePark(''),board:{t:parkBoardTitle(),s:''}}:null;
    const l=pt([-.88,2.18,16.75]),r=pt([.88,1.38,16.75]);
    const x=Math.floor(l.x),y=Math.floor(l.y),w=Math.ceil(r.x)-x,h=Math.ceil(r.y)-y;
    const linear=u=>u<11?u/3294.6:((u/255+.055)/1.055)**2.4;
    function measure(enabled){
      if(three){
        if(!N9Engine3D.renderInto({...spec,fieldCamera:!enabled},ctx,()=>{}))throw Error(id+' renderer');
      }else{
        n9BatterEye=enabled?oldEye:()=>null;
        drawScene();
      }
      const pixels=ctx.getImageData(x,y,w,h).data,lum=[];
      for(let i=0;i<pixels.length;i+=4)lum.push(.2126*linear(pixels[i])+.7152*linear(pixels[i+1])+.0722*linear(pixels[i+2]));
      lum.sort((a,b)=>a-b);
      const p95=lum[Math.floor(lum.length*.95)];
      return {p95:+p95.toFixed(4),whiteContrast:+(1.05/(.05+p95)).toFixed(2)};
    }
    const result={id,w,h,without:measure(false),with:measure(true)};
    const grid=window.eyeGrid;
    if(grid){
      const c=grid.canvas.getContext('2d'),tx=grid.i%4*280,ty=Math.floor(grid.i/4)*103;
      c.drawImage(target,x+w/2-138,y+h/2-36,276,72,tx+2,ty+2,276,72);
      c.fillStyle='#d7e3ed';c.font='13px sans-serif';c.fillText(PARK.name,tx+6,ty+93,205);
      c.fillStyle='#70e4c1';c.fillText(result.with.whiteContrast+':1',tx+215,ty+93);
      grid.i++;
    }
    return result;
  }finally{ctx=oldCtx;n9BatterEye=oldEye}
}

async function run(){
  const three=process.argv[2]==='3d',selected=process.argv.slice(3);
  const c=await browser();
  try{
    const p=await c.newPage();
    await p.open(await site(three?'?pc=1&engine=three':'?engine=2d'),1100,700);
    await p.send('Emulation.setDeviceMetricsOverride',{width:1100,height:700,deviceScaleFactor:1,mobile:false});
    if(three)await p.wait('window.N9Engine3D?.enabled()','3D renderer',20000);
    const ids=await p.eval('PARKS.map(v=>v.id)');
    const parks=selected.length?selected:ids;
    const rows=[];
    if(process.env.EYE_DIR)await p.eval(`(()=>{
      const canvas=document.createElement('canvas');canvas.width=1120;canvas.height=103*${Math.ceil(parks.length/4)};
      const c=canvas.getContext('2d');c.fillStyle='#0d1e28';c.fillRect(0,0,canvas.width,canvas.height);
      window.eyeGrid={canvas,i:0};
    })()`);
    for(const id of parks){
      assert.ok(ids.includes(id),id);
      const row=await p.eval('('+sample.toString()+')('+JSON.stringify(id)+','+three+')');
      console.log(JSON.stringify(row)); rows.push(row);
    }
    if(process.env.EYE_DIR){
      const fs=require('node:fs'),prefix=require('node:path').join(process.env.EYE_DIR,three?'eye-3d':'eye-2d');
      fs.writeFileSync(prefix+'.json',JSON.stringify(rows,null,2));
      fs.writeFileSync(prefix+'.png',Buffer.from(await p.eval('eyeGrid.canvas.toDataURL().split(",")[1]'),'base64'));
    }
    assert.deepEqual(p.errors,[]);
    assert.equal(new Set(parks).size,parks.length);
    const failures=rows.filter(r=>r.with.whiteContrast<4.5||r.w<10||r.h<5);
    console.log(JSON.stringify({mode:three?'3d':'2d',count:rows.length,minContrast:Math.min(...rows.map(r=>r.with.whiteContrast)),failures}));
    assert.equal(failures.length,0);
  }finally{c.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});

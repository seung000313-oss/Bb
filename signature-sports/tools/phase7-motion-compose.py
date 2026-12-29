#!/usr/bin/env python3
"""Compare actual Canvas JPEG captures on common elapsed timestamp axis. No interpolation or fabricated frame."""
import sys,pathlib,json,bisect,subprocess,math
from PIL import Image,ImageDraw,ImageFont
before,after,out=map(pathlib.Path,sys.argv[1:4]);out.mkdir(parents=True,exist_ok=True)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',20);small=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',14)
def source(root,sport):
 p=root/sport;frames=json.load(open(p/'manifest.json'))['frames'];t0=frames[0]['t'];times=[f['t']-t0 for f in frames];return p,frames,times
for sport in ['five','eleven']:
 b,bf,bt=source(before,sport);a,af,at=source(after,sport);end=min(bt[-1],at[-1]);assert end>2 and len(bf)>10 and len(af)>10
 # union captured timestamps; last-known source image is held only until next actual sampled frame.
 # Collapse time points closer than one video timebase tick; preserve recorded elapsed time.
 times=sorted(set(round(t,3) for t in bt+at if 0<=t<=end));ts=[]
 for t in times:
  if not ts or t-ts[-1]>=.016:ts.append(t)
 if ts[-1]<end-.005:ts.append(end)
 d=out/(sport+'-actual-frames');d.mkdir(exist_ok=True);lines=[];frames=[];w,h=Image.open(b/bf[0]['file']).size
 for i,t in enumerate(ts):
  ib=max(0,bisect.bisect_right(bt,t+1e-6)-1);ia=max(0,bisect.bisect_right(at,t+1e-6)-1);f0=bf[ib];f1=af[ia]
  im=Image.new('RGB',(w,2*h+102),(20,27,36));dr=ImageDraw.Draw(im)
  dr.text((10,5),f'{sport.upper()} / BEFORE  |  {bt[ib]:.2f}s  |  actual game canvas',font=font,fill='white');im.paste(Image.open(b/f0['file']).convert('RGB'),(0,32));dr.text((10,h+38),f'AFTER  |  {at[ia]:.2f}s  |  actual game canvas',font=font,fill='white');im.paste(Image.open(a/f1['file']).convert('RGB'),(0,h+66));
  label=f'Seed 7 / same keys / original timestamps / no frame interpolation / HUD DOM omitted'
  dr.text((10,2*h+72),label,font=small,fill='#dde8ed');dr.text((10,2*h+89),f"Core actions: {f0.get('action') or '-'} → {f1.get('action') or '-'} | active motion: {f1.get('motion',{}).get('motionMode','-')}",font=small,fill='#a3c3e5')
  p=d/f'{i:04d}.jpg';im.save(p,quality=87);dur=max(.016,(ts[i+1]-t) if i+1<len(ts) else .08);lines.extend([f"file '{p.resolve()}'",f'duration {dur:.3f}']);frames.append({'file':str(p),'elapsed':t,'baseline':f0['file'],'candidate':f1['file'],'duration':dur})
 lines.append(f"file '{(d/f'{len(ts)-1:04d}.jpg').resolve()}'");manifest=d/'concat.txt';manifest.write_text('\n'.join(lines)+'\n');video=out/f'{sport}-actual-motion-comparison.mp4';subprocess.run(['ffmpeg','-y','-hide_banner','-loglevel','error','-f','concat','-safe','0','-i',str(manifest),'-vsync','vfr','-c:v','libx264','-crf','24','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart',str(video)],check=True)
 # Three genuine frames spaced across the recorded input sequence, useful as standalone contact sheet.
 take=[0,len(ts)//3,2*len(ts)//3,len(ts)-1];sample=Image.new('RGB',(w*2,(2*h+102)*2),(20,27,36))
 for j,idx in enumerate(take):sample.paste(Image.open(d/f'{idx:04d}.jpg'),((j%2)*w,(j//2)*(2*h+102)))
 sample.save(out/f'{sport}-actual-motion-contact-sheet.jpg',quality=88);(d/'source-index.json').write_text(json.dumps(frames,indent=2));print(sport,len(bf),len(af),len(ts),end,video.stat().st_size)

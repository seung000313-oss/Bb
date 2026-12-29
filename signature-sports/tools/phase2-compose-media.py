#!/usr/bin/env python3
"""Compose timestamp-sampled comparison of actual CDP frames (no generated content)."""
from pathlib import Path
import argparse,json, subprocess
from PIL import Image,ImageDraw,ImageFont
a=argparse.ArgumentParser();a.add_argument('before',type=Path);a.add_argument('after',type=Path);a.add_argument('out',type=Path);a.add_argument('hash');a.add_argument('--pace',type=int,default=4);p=a.parse_args()
p.out.mkdir(exist_ok=True,parents=True)
font=ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',20,index=1)
small=ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',16,index=1)
for sport in ['five','eleven']:
 d=p.out/sport;d.mkdir(exist_ok=True);seq=[]
 for origin in [p.before,p.after]:
  folder=origin/sport;m=json.loads((folder/'manifest.json').read_text());seq.append((folder,m['frames'],m['events'][0][0],m.get('states',[])))
 ims=[]
 end=min(10,min(x[1][-1]['t']-x[2] for x in seq))
 for i in range(int(end*10)):
  im=Image.new('RGB',(844,870),'#141922');draw=ImageDraw.Draw(im)
  for j,(folder,frames,start,_) in enumerate(seq):
   frame=min(frames,key=lambda f:abs(f['t']-start-i/10));pic=Image.open(folder/frame['file']).convert('RGB')
   assert pic.size==(844,390),pic.size
   y=j*420;draw.text((14,y+4),['1차 검토본 · cc08dbfd38','2차 검토본 · '+p.hash][j],font=font,fill='#e4e7ed');draw.text((500,y+6),'실제 일반 경기 / 동일 시드·입력',font=small,fill='#c3dbab');im.paste(pic,(0,y+30))
  draw.text((14,844),f'일반 경기 조작 비교  |  재생 {i/10:.1f}s  |  {p.pace}배속 · 모바일 가로 에뮬레이션',font=small,fill='#e4e7ed')
  im.save(d/f'{i:03}.jpg',quality=88);ims.append(i)
 # A compact GIF excerpt; the MP4 contains all recorded comparison frames.
 chosen=[Image.open(d/f'{i:03}.jpg').resize((520,536),Image.Resampling.BILINEAR).quantize(colors=64,method=Image.Quantize.FASTOCTREE) for i in ims[15:55:2]]
 if not chosen:chosen=[Image.open(d/'000.jpg').quantize(colors=64,method=Image.Quantize.FASTOCTREE)]
 chosen[0].save(p.out/f'{sport}-comparison.gif',save_all=True,append_images=chosen[1:],duration=200,loop=0,optimize=False)
 Image.open(d/f'{min(21,len(ims)-1):03}.jpg').save(p.out/f'{sport}-comparison.png')
 subprocess.run(['ffmpeg','-loglevel','error','-y','-framerate','10','-i',str(d/'%03d.jpg'),'-c:v','libx264','-crf','23','-pix_fmt','yuv420p','-movflags','+faststart',str(p.out/f'{sport}-comparison.mp4')],check=True)
 print(sport,len(ims),len(chosen),flush=True)

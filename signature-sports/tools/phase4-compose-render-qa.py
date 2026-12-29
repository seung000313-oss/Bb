#!/usr/bin/env python3
import argparse,pathlib
from PIL import Image,ImageDraw,ImageFont
p=argparse.ArgumentParser();p.add_argument('before',type=pathlib.Path);p.add_argument('after',type=pathlib.Path);p.add_argument('out',type=pathlib.Path);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',22);small=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',16)
for sport in ['five','eleven']:
 for size in ['1280x720','844x390']:
  fn=f'{sport}-{size}-high-court.png';b=Image.open(a.before/fn).convert('RGB');c=Image.open(a.after/fn).convert('RGB');w,h=b.size;assert c.size==b.size
  out=Image.new('RGB',(w,2*h+122),(19,27,37));d=ImageDraw.Draw(out);d.text((16,9),f'{sport.title()} / {size} / Phase 3 custom WebGL2',font=font,fill='white');out.paste(b,(0,40));d.text((16,h+49),'Phase 4 shared Three.js r187 (Nine vendor)',font=font,fill='white');out.paste(c,(0,h+80));d.text((16,2*h+89),'Actual gameplay | Same seed 7 and input sequence | SwiftShader diagnostic high mode',font=small,fill=(205,214,225));out.save(a.out/f'{sport}-{size}-shared-renderer-comparison.png',optimize=True)

#!/usr/bin/env python3
"""배너 올리기/내리기: python3 tools/banner_toggle.py <배너ID> <올리기|내리기>  (GitHub Actions에서 실행)"""
import json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bid, act = sys.argv[1].split(' · ')[0].strip(), sys.argv[2].strip()   # 선택지는 'ID · 제목'
if not re.match(r'^[a-z0-9_-]+$', bid): raise SystemExit('잘못된 배너 ID')
if act not in ('올리기', '내리기'): raise SystemExit('할 일은 올리기 또는 내리기')
p = os.path.join(ROOT, 'Banner/index.json'); idx = json.load(open(p, encoding='utf-8'))
hit = [b for b in idx['banners'] if b['id'] == bid]
if not hit: raise SystemExit(f'목록에 없는 배너: {bid}')
if not os.path.exists(os.path.join(ROOT, 'Banner', bid, 'banner.json')): raise SystemExit(f'Banner/{bid}/banner.json 없음')
hit[0]['live'] = act == '올리기'
json.dump(idx, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f"{bid}: {'올림' if hit[0]['live'] else '내림'}")

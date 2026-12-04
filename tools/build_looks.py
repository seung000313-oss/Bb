#!/usr/bin/env python3
"""data/looks.json(외형 표)을 assets/pixface.js의 PF_LOOKS 구간에 넣는다."""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[1]
KEYS = ('n', 't', 's', 'b', 'h', 'l')


def main():
    looks = json.loads((ROOT / 'data/looks.json').read_text(encoding='utf-8'))['looks']
    rows = [{k: e[k] for k in KEYS if e.get(k)} for e in looks]
    payload = json.dumps(rows, ensure_ascii=False, separators=(',', ':'))
    js_path = ROOT / 'assets/pixface.js'
    js = js_path.read_text(encoding='utf-8')
    pat = re.compile(r'/\*PF_LOOKS_BEGIN\*/.*?/\*PF_LOOKS_END\*/', re.S)
    assert pat.search(js), 'PF_LOOKS 구간 표시가 없음'
    js = pat.sub(lambda _: f'/*PF_LOOKS_BEGIN*/const PF_LOOKS={payload};/*PF_LOOKS_END*/', js)
    js_path.write_text(js, encoding='utf-8', newline='\n')
    unverified = sum(1 for e in looks if 's' in e.get('u', []))
    print(f'외형 {len(rows)}명 반영 (피부 추정 {unverified}명)')


if __name__ == '__main__':
    main()

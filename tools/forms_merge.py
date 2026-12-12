#!/usr/bin/env python3
"""고유 폼 합치기: data/forms-inbox/*.json(고유 폼 스튜디오의 '게임에 보내기'로 만든 파일)을 data/forms.json에 합치고 지운다.
GitHub Actions(.github/workflows/forms.yml)가 실행한다. 로컬: python3 tools/forms_merge.py
받은 값은 믿지 않는다: 아는 키·숫자만, index.html FM_SPEC 범위로 자른다. 잘못된 파일은 합치지 않고 지운다."""
import glob, json, math, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INBOX = os.path.join(ROOT, 'data', 'forms-inbox')
OUT = os.path.join(ROOT, 'data', 'forms.json')
html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
m = re.search(r'const FM_SPEC=(\{.*?\});\n', html)
if not m: raise SystemExit('index.html에서 FM_SPEC을 찾지 못함')
SPEC = json.loads(m.group(1))
BAD = {'__proto__', 'constructor', 'prototype'}


def num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def clean(o, typ):
    """index.html fmClean과 같은 규칙. 바뀐 값이 하나도 없으면 None"""
    S = SPEC.get(typ)
    if not S or not isinstance(o, dict): return None
    out, anyv = {}, False
    for k, r in S.items():
        if k not in o: continue
        v = o[k]
        if len(r) == 1:
            if not num(v): continue
            out[k] = round(min(r[0][1], max(r[0][0], v)), 4)
            anyv = anyv or out[k] != 0
        else:
            if not isinstance(v, list) or len(v) != len(r) or not all(num(x) for x in v): continue
            out[k] = [round(min(r[i][1], max(r[i][0], x)), 4) for i, x in enumerate(v)]
            anyv = anyv or out[k][0] != 0
    return out if anyv else None


def key_ok(scope, key):
    if not isinstance(key, str) or not key or key in BAD or re.search(r'[\x00-\x1f]', key): return False
    if scope == 'name': return len(key) <= 40
    if key.startswith('sp:'): return len(key) <= 64
    return len(key) <= 120 and key.startswith('["')   # player-db dbId(예: ["2019 두산","70425","P"], 드물게 뒤에 #1)


def main():
    data = json.load(open(OUT, encoding='utf-8')) if os.path.exists(OUT) else {}
    forms = {'v': 1, 'card': dict(data.get('card') or {}), 'name': dict(data.get('name') or {})}
    files = sorted(glob.glob(os.path.join(INBOX, '*.json')))
    done = []
    for f in files:
        msg = ''
        try:
            if os.path.getsize(f) > 8192: raise ValueError('8KB 초과')
            j = json.load(open(f, encoding='utf-8'))
            scope, key, typ = j.get('scope'), j.get('key'), j.get('type')
            if scope not in ('card', 'name') or typ not in ('p', 'b') or not key_ok(scope, key): raise ValueError('범위·키·종류 오류')
            entry = dict(forms[scope].get(key) or {})
            form = None if j.get('form') is None else clean(j.get('form'), typ)
            if form: entry[typ] = form
            else: entry.pop(typ, None)
            if entry: forms[scope][key] = entry
            else: forms[scope].pop(key, None)
            label = str(j.get('label') or key)[:40]
            msg = f"{label} {'투구' if typ == 'p' else '타격'}폼 {'반영' if form else '삭제'}({'해당 연도만' if scope == 'card' else '같은 이름 전체'})"
        except (ValueError, TypeError, AttributeError) as e:
            msg = f'{os.path.basename(f)} 건너뜀: {e}'
        done.append(msg)
        os.remove(f)
    if len(forms['card']) + len(forms['name']) > 3000: raise SystemExit('고유 폼이 3000개를 넘음')
    forms['card'] = dict(sorted(forms['card'].items()))
    forms['name'] = dict(sorted(forms['name'].items()))
    with open(OUT, 'w', encoding='utf-8') as fp:
        json.dump(forms, fp, ensure_ascii=False, indent=1)
        fp.write('\n')
    print('\n'.join(done) if done else '받은 파일 없음')


if __name__ == '__main__':
    main()

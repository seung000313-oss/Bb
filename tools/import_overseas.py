#!/usr/bin/env python3
"""해외 구단(MLB 30·NPB 12) CSV를 data/player-db.json에 넣는다.

사용: python3 tools/import_overseas.py            (data/overseas/*.csv 전부 반영)
      python3 tools/import_overseas.py --check    (검사만, 파일은 안 바꿈)
      python3 tools/import_overseas.py --paste 붙여넣은.txt
          (채팅에 붙인 ```csv 블록 여러 개가 든 글을 팀별 CSV로 나눠 data/overseas/에 저장한 뒤 반영)

CSV 헤더: team_id,name,type,pos,pos2,bats,throws,g,avg,hr,ops,sb,era,ip,so,sv,hld,velo,pitches,est
- 팀당 타자 18(C·1B·2B·3B·SS·LF·CF·RF·DH 각 2) + 투수 12(SP 5·CL 1·RP 6)
- 기록이 비면 같은 리그 평균값을 쓴다. est 칸은 추정 표시(화면 메모로 남김).
- 능력치 환산은 2026 KBO 선수 기록→능력치 회귀식에 리그 보정을 더한 값(추정).
"""
import csv
import io
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
DIR = ROOT / 'data' / 'overseas'
DB = ROOT / 'data' / 'player-db.json'
HEADER = 'team_id,name,type,pos,pos2,bats,throws,g,avg,hr,ops,sb,era,ip,so,sv,hld,velo,pitches,est'.split(',')
BAT_POS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH']
REG = {'C': '포수', '1B': '1루수', '2B': '2루수', '3B': '3루수', 'SS': '유격수', 'LF': '좌익수', 'CF': '중견수', 'RF': '우익수', 'DH': '지명타자'}
PITCHES = {'포심', '투심', '커터', '싱커', '슬라이더', '스위퍼', '커브', '너클커브', '체인지업', '스플리터', '포크', '서클체인지', '슬러브', '너클볼', '팜볼', '스크루볼', '슈트'}
NAME_RE = re.compile(r'^[가-힣A-Za-z0-9 .\-]{2,30}$')
# 리그 보정(추정): KBO 기록 기준 회귀식에 더하는 값
LG = {
    'MLB': {'avg': 0.028, 'hr': 1.25, 'era': 0.9, 'velo': 151, 'avgDef': 0.245, 'hrDef': 16, 'eraDef': 4.1},
    'NPB': {'avg': 0.020, 'hr': 1.35, 'era': 0.1, 'velo': 147, 'avgDef': 0.245, 'hrDef': 9, 'eraDef': 3.2},
}
MAX_BYTES = 200_000


def clamp(v, a, b):
    return max(a, min(b, v))


def num(s, kind=float):
    s = (s or '').strip()
    if not s:
        return None
    try:
        v = kind(float(s))
    except ValueError:
        raise ValueError(f'숫자가 아님: {s!r}')
    if v != v or v in (float('inf'), float('-inf')):
        raise ValueError(f'숫자가 아님: {s!r}')
    return v


def ip_val(s):
    v = num(s)
    if v is None:
        return None
    whole = int(v)
    frac = round((v - whole) * 10)
    return whole + clamp(frac, 0, 2) / 3


def load_teams():
    meta = json.loads((DIR / 'teams.json').read_text(encoding='utf-8'))
    return meta, {t['id']: t for t in meta['teams']}


def read_csv(text, where):
    if len(text.encode('utf-8')) > MAX_BYTES:
        raise ValueError(f'{where}: 파일이 너무 큼')
    rows = list(csv.reader(io.StringIO(text.lstrip('﻿'))))
    rows = [r for r in rows if any(c.strip() for c in r)]
    if not rows or [c.strip() for c in rows[0]] != HEADER:
        raise ValueError(f'{where}: 헤더가 다름')
    out = []
    for i, r in enumerate(rows[1:], 2):
        if len(r) != len(HEADER):
            raise ValueError(f'{where}:{i}: 칸 수 {len(r)}개(필요 {len(HEADER)}개)')
        out.append(dict(zip(HEADER, [c.strip() for c in r])))
    return out


def validate_team(tid, rows, where):
    errs = []
    bats = [r for r in rows if r['type'] == 'B']
    pits = [r for r in rows if r['type'] == 'P']
    if len(bats) != 18:
        errs.append(f'타자 {len(bats)}명(18명 필요)')
    if len(pits) != 12:
        errs.append(f'투수 {len(pits)}명(12명 필요)')
    for p in BAT_POS:
        n = sum(1 for r in bats if r['pos'] == p)
        if n != 2:
            errs.append(f'{p} {n}명(2명 필요)')
    for role, need in (('SP', 5), ('CL', 1), ('RP', 6)):
        n = sum(1 for r in pits if r['pos'] == role)
        if n != need:
            errs.append(f'{role} {n}명({need}명 필요)')
    seen = set()
    for r in rows:
        if r['team_id'] != tid:
            errs.append(f"팀 ID 불일치 {r['team_id']}")
        if not NAME_RE.match(r['name']):
            errs.append(f"이름 형식 {r['name']!r}")
        if r['type'] not in ('B', 'P'):
            errs.append(f"type {r['type']!r}")
        key = (r['name'], r['type'])
        if key in seen:
            errs.append(f"중복 {r['name']}")
        seen.add(key)
        if r['type'] == 'B' and r['pos'] not in BAT_POS:
            errs.append(f"포지션 {r['pos']!r}")
        if r['pos2'] and r['pos2'] not in (BAT_POS if r['type'] == 'B' else ('SP', 'RP', 'CL')):   # 투수 보조 보직(SP·RP)은 허용
            errs.append(f"보조 포지션 {r['pos2']!r}")
        if r['bats'] and r['bats'] not in ('R', 'L', 'S'):
            errs.append(f"bats {r['bats']!r}")
        if r['throws'] and r['throws'] not in ('R', 'L'):
            errs.append(f"throws {r['throws']!r}")
        for pc in filter(None, r['pitches'].split('|')):
            if pc not in PITCHES:
                errs.append(f'구종 {pc!r}')
        try:
            for k, lo, hi in (('g', 0, 200), ('avg', 0, 1), ('hr', 0, 80), ('ops', 0, 2.5), ('sb', 0, 150), ('era', 0, 99), ('so', 0, 400), ('sv', 0, 80), ('hld', 0, 80), ('velo', 120, 175)):
                v = num(r[k])
                if v is not None and not lo <= v <= hi:
                    errs.append(f"{r['name']} {k}={v} 범위 밖")
            v = ip_val(r['ip'])
            if v is not None and not 0 <= v <= 300:
                errs.append(f"{r['name']} ip 범위 밖")
        except ValueError as e:
            errs.append(f"{r['name']}: {e}")
    if errs:
        raise ValueError(f'{where}: ' + '; '.join(errs[:12]))


def to_rows(team, rows, lg):
    L = LG[lg]
    club = team['full']
    out = []
    order = 0
    for r in rows:
        est = r['est']
        note = '추정 포함(' + est.replace('|', '·') + ')' if est else ''
        name = "'26 " + r['name']
        g = int(num(r['g']) or (150 if r['type'] == 'B' else 0))
        if r['type'] == 'B':
            avg = num(r['avg'])
            hr = num(r['hr'], int)
            a = avg if avg is not None else L['avgDef']
            h = hr if hr is not None else L['hrDef']
            hr144 = h * 144 / max(g, 60) * L['hr']
            contact = clamp(round(307.5 * (a + L['avg']) - 24.5), 30, 95)
            power = clamp(round(1.256 * hr144 + 37.7), 30, 99)
            sb = num(r['sb'], int)
            row = {'team': club, 'name': name, 'isP': False, 'order': order, 'games': g,
                   'regPos': REG[r['pos']], 'hand': r['bats'] or 'R', 'pos': r['pos'],
                   'avg': round(a, 3), 'hr': h, 'contact': contact, 'power': power}
            if sb is not None:
                row['speed'] = clamp(round(55 + sb * 1.1), 40, 95)
            if r['pos2']:
                row['nat'] = [r['pos'], r['pos2']]
        else:
            era = num(r['era'])
            e = era if era is not None else L['eraDef']
            ea = e - L['era']
            role = r['pos']
            velo = int(num(r['velo']) or L['velo'])
            pitches = [p for p in r['pitches'].split('|') if p][:5] or ['포심', '슬라이더']
            us = [round(100 * w / sum(range(len(pitches), 0, -1)), 1) for w in range(len(pitches), 0, -1)]
            slow = {'포심': 0, '투심': 2, '싱커': 2, '커터': 6, '슈트': 4, '슬라이더': 12, '스위퍼': 15, '체인지업': 15, '서클체인지': 15, '스플리터': 10, '포크': 12, '커브': 24, '너클커브': 20, '슬러브': 18, '너클볼': 40, '팜볼': 25, '스크루볼': 18}
            arsenal = [{'n': p, 'v': velo - slow.get(p, 10), 'u': u} for p, u in zip(pitches, us)]
            row = {'team': club, 'name': name, 'isP': True, 'order': order, 'games': g or (30 if role == 'SP' else 60),
                   'regPos': '투수', 'hand': r['throws'] or 'R', 'role': 'RP' if role == 'CL' else role, 'cl': role == 'CL',
                   'era': round(e, 2), 'arsenal': arsenal, 'velo': velo, 'veloAvg': True, 'arm': 'over',
                   'stuff': clamp(round(99.5 - 4.99 * ea), 50, 97), 'control': clamp(round(94.8 - 4.51 * ea), 50, 95),
                   'stamina': 85 if role == 'SP' else 50 if role == 'CL' else 45}
        row['note'] = note
        row['dbId'] = json.dumps([club, name, 'P' if row['isP'] else 'B'], ensure_ascii=False)
        row['dbTraits'] = []
        row['dbTraitsExact'] = False
        row['overseas'] = team['id']
        out.append(row)
        order += 1
    return out


def split_paste(text):
    """채팅에 붙인 글에서 ```csv 블록(또는 헤더로 시작하는 덩어리)을 팀별로 모은다."""
    blocks = re.findall(r'```(?:csv)?\s*\n(.*?)```', text, re.S) or [text]
    by = {}
    for b in blocks:
        rows = read_csv(b, '붙여넣기')
        for r in rows:
            by.setdefault(r['team_id'], []).append(r)
    return by


def write_team_csv(tid, rows):
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator='\n')
    w.writerow(HEADER)
    for r in rows:
        w.writerow([r[k] for k in HEADER])
    (DIR / f'{tid}.csv').write_text(buf.getvalue(), encoding='utf-8')


def main(argv):
    meta, teams = load_teams()
    check = '--check' in argv
    if '--paste' in argv:
        src = pathlib.Path(argv[argv.index('--paste') + 1]).read_text(encoding='utf-8')
        by = split_paste(src)
        for tid, rows in by.items():
            if tid not in teams:
                raise SystemExit(f'모르는 팀 ID: {tid}')
            validate_team(tid, rows, tid)
            if not check:
                write_team_csv(tid, rows)
        print('붙여넣기 반영 팀:', ', '.join(sorted(by)))
    new_rows, names = [], {}
    for tid, t in teams.items():
        p = DIR / f'{tid}.csv'
        if not p.exists():
            raise SystemExit(f'없음: {p.relative_to(ROOT)}')
        rows = read_csv(p.read_text(encoding='utf-8'), p.name)
        validate_team(tid, rows, p.name)
        lg = 'MLB' if t['league'] in ('AL', 'NL') else 'NPB'
        for r in rows:
            key = (r['name'], r['type'])
            if key in names and '육성' not in r['name']:
                print(f"주의: {r['name']} 이름이 {names[key]}와 {tid}에 모두 있음(동명이인인지 확인)")
            names[key] = tid
        new_rows += to_rows(t, rows, lg)
    db = json.loads(DB.read_text(encoding='utf-8'))
    clubs = {t['full'] for t in teams.values()}
    old = len(db['players'])
    db['players'] = [p for p in db['players'] if p.get('team') not in clubs] + new_rows
    for t in teams.values():
        db['teams'][t['full']] = {'group': meta['groups'][t['league']], 'season': meta['season'], 'overseas': t['id']}
    est = sum(1 for r in new_rows if r['note'])
    print(f'해외 {len(teams)}팀 {len(new_rows)}명(추정 포함 {est}명), 전체 선수 {old}→{len(db["players"])}')
    if check:
        return
    db['revision'] = int(db.get('revision', 0)) + 1
    DB.write_text(json.dumps(db, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main(sys.argv[1:])

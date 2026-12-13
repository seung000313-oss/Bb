#!/usr/bin/env python3
"""가명 리그 데이터 생성: python3 tools/make_alias_db.py [--check]

선수 키우기 배포판(alias)용 가상 10구단 데이터를 시드 고정으로 만든다.
- 입력: data/player-db.json 의 가장 최근 1군 10개 구단 로스터, index.html 의 구장 크기(읽기만 함)
- 출력: career/data/alias-league.json (가명·가상 구단·가상 구장만 들어 있다)
- 선수 이름은 시드 고정 가명(한국 이름: 성+이름 음절표, 외국인: 외국식 이름)으로 바꾸고,
  능력치는 시드 고정으로 ±3 흔든다. 실제 시즌 기록(경기·타율·홈런·ERA)·특성·고유 기술은 넣지 않는다.
- 실명→가명 대응표는 파일로 남기지 않는다(출력에 원래 이름·원래 구단·dbId가 없다).
- 구단 배정과 구장 크기 배정은 시드 섞기로 정해서 원래 구단과 짝을 지은 표가 코드에도 없다.
--check: 파일을 쓰지 않고, 다시 만든 결과가 저장된 파일과 같은지만 확인한다.
--selftest: 파일을 쓰지 않고, 능력치가 원본 ±3 안에서 흔들렸는지 메모리에서 확인한다.
"""
import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'career' / 'data' / 'alias-league.json'
SEED = 'sig-alias-v1.0'
JITTER = 3

# 가상 10구단(실제 구단·도시와 무관한 이름). 색은 화면 표시용.
CLUBS = [
    ('한강 크레인즈', '크레인즈', '#2b6cb0'),
    ('백두 울브스', '울브스', '#374151'),
    ('태백 호크스', '호크스', '#b45309'),
    ('노을 피닉스', '피닉스', '#dc2626'),
    ('은하 코메츠', '코메츠', '#6d28d9'),
    ('푸른솔 레인저스', '레인저스', '#15803d'),
    ('별빛 나이츠', '나이츠', '#0e7490'),
    ('단풍 세일러스', '세일러스', '#ea580c'),
    ('청운 스톰', '스톰', '#1d4ed8'),
    ('해오름 썬더스', '썬더스', '#ca8a04'),
]
PARK_SUFFIX = '볼파크'

SURNAMES = [('김', 21), ('이', 15), ('박', 8), ('최', 5), ('정', 4), ('강', 2.3), ('조', 2.1), ('윤', 2.1),
            ('장', 2), ('임', 1.7), ('한', 1.5), ('오', 1.5), ('서', 1.5), ('신', 1.5), ('권', 1.4), ('황', 1.4),
            ('안', 1.3), ('송', 1.3), ('전', 1.1), ('홍', 1.1), ('유', 1.1), ('고', 0.9), ('문', 0.9), ('양', 0.9),
            ('손', 0.9), ('배', 0.8), ('백', 0.7), ('허', 0.6), ('노', 0.6), ('남', 0.5), ('하', 0.5), ('곽', 0.4),
            ('성', 0.4), ('차', 0.4), ('주', 0.4), ('우', 0.4), ('구', 0.4), ('민', 0.3), ('진', 0.3), ('나', 0.3),
            ('지', 0.3), ('엄', 0.3), ('채', 0.3), ('원', 0.3), ('천', 0.2), ('방', 0.2), ('공', 0.2), ('현', 0.2),
            ('함', 0.2), ('변', 0.2), ('염', 0.2), ('여', 0.2), ('추', 0.1), ('도', 0.1), ('소', 0.1), ('석', 0.1),
            ('선', 0.1), ('설', 0.1), ('마', 0.1), ('길', 0.1), ('연', 0.1), ('위', 0.1), ('표', 0.1), ('명', 0.1),
            ('류', 0.3), ('심', 0.4), ('어', 0.05), ('육', 0.05), ('탁', 0.05), ('편', 0.05), ('옥', 0.05),
            ('국', 0.05), ('봉', 0.05), ('경', 0.05)]
DOUBLE_SURNAMES = ['남궁', '황보', '제갈', '선우', '독고', '사공', '서문']
GIVEN1 = list('민서도하지준현우윤시은태승재성정수동영상진경건규기범석원주형혁호환훈희찬창대명병세선용인한철광남덕봉')
GIVEN2 = list('준우현민호석수혁진훈영빈성재원규형환찬율결겸균근기범섭식엽완욱웅익일종철태표하후휘흠')
FOREIGN_A = ['라', '레', '로', '마', '미', '바', '베', '브', '카', '케', '코', '다', '데', '도', '파', '페', '하', '헤',
             '가', '그', '트', '에', '아', '오', '이', '제', '조', '세', '소', '필', '윌', '칼', '엘', '앨', '몬', '벤',
             '딘', '랜', '론', '노', '루', '마르', '크리', '알', '테']
FOREIGN_B = ['르', '로', '란', '레', '니', '디', '빈', '토', '텔', '몬', '바', '셀', '리', '윈', '드', '런', '켄',
             '스', '마', '네', '시', '라']
FOREIGN_C = ['스', '즈', '든', '튼', '슨', '로', '노', '먼', '리', '니', '넬', '건', '턴', '비', '스턴', '데스',
             '리오', '레스', '토', '드', '키']


def load_db():
    return json.loads((ROOT / 'data' / 'player-db.json').read_text(encoding='utf-8'))


def banned_terms(db):
    """tools/test-career-clean.cjs 와 같은 금지어: 선수 이름·구단명·고정 목록·고유 기술 이름."""
    terms = set()
    src = (ROOT / 'tools' / 'test-career-clean.cjs').read_text(encoding='utf-8')
    m = re.search(r"const FIXED = \[(.*?)\];", src, re.S)
    if not m:
        sys.exit('test-career-clean.cjs 의 FIXED 목록을 찾지 못했습니다')
    terms.update(re.findall(r"'([^']+)'", m.group(1)))
    for p in db.get('players', []):
        base = re.sub(r"\s*\([^)]*\)\s*$", '', re.sub(r"^'\d{2}\s*", '', str(p.get('name', '')))).strip()
        if len(base) >= 2:
            terms.add(base)
    for t in db.get('teams', {}):
        base = re.sub(r"^\d{4}\s+", '', t).strip()
        if len(base) >= 2:
            terms.add(base)
    html = (ROOT / 'index.html').read_text(encoding='utf-8')
    for pat in (r"const OWNER_SKILLS=\{([^}]*)\}", r"const UNIQUE_T=\[([^\]]*)\]"):
        mm = re.search(pat, html)
        if mm:
            terms.update(re.findall(r"'([^'\\]{2,30})'", mm.group(1)))
    return terms


def kbo_parks():
    """index.html 의 PARKS에서 미터 단위 국내 구장의 펜스 거리·높이만 읽는다(이름은 쓰지 않는다)."""
    html = (ROOT / 'index.html').read_text(encoding='utf-8')
    i = html.find('const PARKS=[')
    seg = html[i:i + 40000]
    parks = []
    for chunk in seg.split("{id:'")[1:]:
        m = re.match(r"(\w+)',name:'[^']+',city:'([^']+)',shape:'\w+',unit:'m',knots:(\[\[.*?\]\])", chunk)
        if not m:
            continue
        city = m.group(2)
        if not re.fullmatch(r'[가-힣]+', city) or m.group(1) == 'tokyo':
            continue
        sky = re.search(r"sky:'(\w+)'", chunk)
        parks.append({'knots': json.loads(m.group(3)), 'roof': bool(sky and sky.group(1) in ('dome', 'roof'))})
    if len(parks) < 5:
        sys.exit('구장 크기를 충분히 읽지 못했습니다')
    return parks


def interp(knots, ang):
    pts = sorted((k[0], k[1]) for k in knots)
    if ang <= pts[0][0]:
        return pts[0][1]
    for (a0, d0), (a1, d1) in zip(pts, pts[1:]):
        if a0 <= ang <= a1:
            return d0 + (d1 - d0) * (ang - a0) / (a1 - a0 or 1)
    return pts[-1][1]


def make_park(rng, base, name):
    jit = rng.uniform(-2, 2)
    dims = {k: round(interp(base['knots'], a) + jit + rng.uniform(-1, 1), 1)
            for k, a in (('lf', -45), ('lcf', -22.5), ('cf', 0), ('rcf', 22.5), ('rf', 45))}
    wall = round(max(k[2] for k in base['knots']) + rng.uniform(-0.4, 0.4), 1)
    return {'name': name, 'dims': dims, 'wall': wall, 'roof': base['roof']}


def strip_name(name):
    return re.sub(r"\s*\([^)]*\)\s*$", '', re.sub(r"^'\d{2}\s*", '', name)).strip()


KO_SUR = {s for s, _ in SURNAMES}


def is_korean_name(p):
    n = strip_name(p['name'])
    if not re.fullmatch(r'[가-힣]+', n):
        return False
    if len(n) == 4:
        return n[:2] in DOUBLE_SURNAMES
    return len(n) in (2, 3) and n[0] in KO_SUR


def gen_korean(rng):
    sur = rng.choices([s for s, _ in SURNAMES], weights=[w for _, w in SURNAMES])[0]
    return sur + rng.choice(GIVEN1) + rng.choice(GIVEN2)


def gen_foreign(rng):
    parts = [rng.choice(FOREIGN_A)]
    if rng.random() < 0.6:
        parts.append(rng.choice(FOREIGN_B))
    parts.append(rng.choice(FOREIGN_C))
    return ''.join(parts)


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def jit(rng):
    return rng.randint(-JITTER, JITTER)


def build():
    db = load_db()
    banned = banned_terms(db)
    rng = random.Random(SEED)
    # 가장 최근 시즌의 1군 10개 구단(그룹 이름에 연도가 들어 있다)
    groups = {}
    for team, meta in db['teams'].items():
        if isinstance(meta, dict) and isinstance(meta.get('season'), int):
            groups.setdefault((meta['season'], meta.get('group', '')), []).append(team)
    cands = sorted((k for k, v in groups.items() if len(v) == 10), reverse=True)
    if not cands:
        sys.exit('10개 구단 시즌을 찾지 못했습니다')
    teams = sorted(groups[cands[0]])
    rng.shuffle(teams)  # 구단 배정은 시드 섞기로만 정한다

    parks = kbo_parks()
    park_pool = parks[:]
    rng.shuffle(park_pool)
    while len(park_pool) < len(CLUBS):
        park_pool.append(rng.choice(parks))

    clubs = []
    for i, (name, short, color) in enumerate(CLUBS):
        cid = 'c%02d' % (i + 1)
        clubs.append({'id': cid, 'name': name, 'short': short, 'color': color,
                      'park': make_park(rng, park_pool[i], name.split()[0] + ' ' + PARK_SUFFIX)})

    used = set()
    players = []
    pairs = []  # (원본, 가명) — 메모리에서 자체 검사에만 쓰고 파일로 쓰지 않는다
    seq = 0
    for i, team in enumerate(teams):
        cid = clubs[i]['id']
        roster = sorted((p for p in db['players'] if p.get('team') == team), key=lambda p: (p.get('order', 0), p['name']))
        for p in roster:
            korean = is_korean_name(p)
            for _ in range(1000):
                n = gen_korean(rng) if korean else gen_foreign(rng)
                if n not in banned and n not in used:
                    break
            else:
                sys.exit('가명을 만들지 못했습니다')
            used.add(n)
            seq += 1
            q = {'id': 'a%04d' % seq, 'name': n, 'club': cid, 'isP': bool(p.get('isP')),
                 'hand': p.get('hand') if p.get('hand') in ('L', 'R', 'S') else 'R', 'order': int(p.get('order') or 0)}
            if not korean:
                q['foreign'] = True
            if q['isP']:
                dv = jit(rng)
                q.update({
                    'role': p.get('role') if p.get('role') in ('SP', 'RP') else 'RP',
                    'cl': bool(p.get('cl')),
                    'arm': p.get('arm') if isinstance(p.get('arm'), str) and re.fullmatch(r'[a-z]{2,8}', p['arm']) else 'over',
                    'velo': clamp(int(p.get('velo') or 140) + dv, 120, 165),
                    'stuff': clamp(int(p.get('stuff') or 50) + jit(rng), 20, 99),
                    'control': clamp(int(p.get('control') or 50) + jit(rng), 20, 99),
                    'stamina': clamp(int(p.get('stamina') or 50) + jit(rng), 10, 100),
                    'arsenal': [{'n': a['n'], 'v': clamp(int(a.get('v') or 140) + dv, 60, 165), 'u': round(float(a.get('u') or 0), 1)}
                                for a in (p.get('arsenal') or []) if isinstance(a, dict) and isinstance(a.get('n'), str)],
                })
            else:
                q.update({
                    'pos': p.get('pos') if isinstance(p.get('pos'), str) and re.fullmatch(r'[A-Z0-9]{1,3}', p['pos']) else 'DH',
                    'contact': clamp(int(p.get('contact') or 50) + jit(rng), 20, 99),
                    'power': clamp(int(p.get('power') or 50) + jit(rng), 20, 99),
                })
                if isinstance(p.get('speed'), (int, float)):
                    q['speed'] = clamp(int(p['speed']) + jit(rng), 20, 99)
            players.append(q)
            pairs.append((p, q))

    out = {
        'schema': 'sig-alias-league',
        'version': 1,
        'seed': SEED,
        '_note': '가명 배포판 리그 데이터. tools/make_alias_db.py 가 시드 고정으로 만든다. 가명·가상 구단·가상 구장만 들어 있고 원래 이름과의 대응표는 없다. 능력치는 ±3 흔든 값이다.',
        'clubs': clubs,
        'players': players,
    }
    return out, banned, pairs


def dump(obj):
    return json.dumps(obj, indent=2, ensure_ascii=False) + '\n'


def main():
    out, banned, pairs = build()
    text = dump(out)
    # 자체 확인: 원래 이름·대응표 흔적이 없어야 한다
    for bad in ('dbId', 'dbTraits', "'2", '"team"'):
        if bad in text:
            sys.exit('출력에 원래 데이터 흔적이 있습니다: ' + bad)
    names = [p['name'] for p in out['players']]
    if len(set(names)) != len(names) or any(n in banned for n in names):
        sys.exit('가명 중복 또는 실명 충돌')
    if '--selftest' in sys.argv:
        # 흔들기 폭 확인: 모든 능력치가 원본 ±JITTER 안이고, 실제로 바뀐 값이 있어야 한다
        keys = ('contact', 'power', 'speed', 'stuff', 'control', 'stamina', 'velo')
        changed = total = 0
        for p, q in pairs:
            for k in keys:
                if k in q and isinstance(p.get(k), (int, float)):
                    d = q[k] - int(p[k])
                    lo, hi = {'velo': (120, 165), 'stamina': (10, 100)}.get(k, (20, 99))
                    if abs(d) > JITTER and lo < q[k] < hi:
                        sys.exit('흔들기 폭 초과')
                    total += 1
                    changed += d != 0
        if total == 0 or changed < total * 0.6:
            sys.exit('흔들린 능력치가 너무 적습니다')
        print('자체 검사 통과: 능력치 %d개 중 %d개 변경, 모두 ±%d 이내' % (total, changed, JITTER))
        return
    if '--check' in sys.argv:
        cur = OUT.read_text(encoding='utf-8') if OUT.exists() else ''
        if cur != text:
            sys.exit('alias-league.json 이 생성 결과와 다릅니다(python3 tools/make_alias_db.py 로 다시 만드세요)')
        print('alias-league.json 일치')
        return
    OUT.write_text(text, encoding='utf-8')
    print('구단 %d개, 선수 %d명(외국인 %d명) → %s' % (len(out['clubs']), len(out['players']),
          sum(1 for p in out['players'] if p.get('foreign')), OUT.relative_to(ROOT)))


if __name__ == '__main__':
    main()

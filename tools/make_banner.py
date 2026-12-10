#!/usr/bin/env python3
"""배너 만들기: 스펙(JSON) → Banner/<id>/banner.json + Banner/index.json 맨 아래에 '대기(live=false)'로 추가
사용: python3 tools/make_banner.py Banner/<id>/spec.json   (카드 이미지는 Banner/<id>/card.jpg)

spec 예시는 Prompt/배너 제작 프롬프트.md 부록 A 참고. normal 그룹은 위에서부터 차례로 채운다.
  teams        : 팀 이름 목록. 현재 시즌(2026)은 DB 이름 그대로('SSG') 또는 '2026 SSG'
  all          : true면 해당 팀 선수 전원
  count        : 무작위로 n명
  fill         : true면 size까지 남은 칸을 채움
  only         : "타자" / "투수"
  unique_player: true면 이미 들어간 선수(연도 접두 'YY 제외 이름 기준)는 건너뜀
  exclude      : 뺄 선수 이름 목록('YY 이름 또는 이름만 — 이름만 쓰면 그 선수의 모든 시즌)
"""
import json, os, random, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
base = lambda n: re.sub(r"^'\d{2}\s*", "", n)

def load_db():
    d = json.load(open(os.path.join(ROOT, 'data/player-db.json'), encoding='utf-8'))
    return d['players'], d['teams']

def team_key(t, teams):
    if t in teams: return t
    m = re.match(r'^(\d{4})\s+(.+)$', t)
    if m and m.group(2) in teams and teams[m.group(2)].get('season') == int(m.group(1)): return m.group(2)
    raise SystemExit(f'팀을 찾을 수 없음: {t}')

def build(spec):
    P, T = load_db()
    bid = spec['id']
    if not re.match(r'^[a-z0-9_-]+$', bid): raise SystemExit('id는 영문 소문자·숫자·_-만')
    size = int(spec.get('size', 100)); rng = random.Random(spec.get('seed', 1))
    cards, seen_ids, seen_base = [], set(), set()
    for s in spec.get('special', []):
        c = {"id": "sp:" + s['name'], "name": s['name'], "team": s.get('team', ''), "pos": s.get('pos_label', ''), "special": True,
             "img": s.get('img', 'card.jpg'), "ovr": s['player'].get('ovr'), "player": s['player']}
        if s.get('labels'): c['labels'] = list(s['labels'])   # 프로모션 화면에서 이 카드 위에 세로로 쌓을 특성 이름표(없으면 player.traits)
        cards.append(c); seen_ids.add(c['id']); seen_base.add(base(s['name']))
    for g in spec.get('normal', []):
        keys = [team_key(t, T) for t in g['teams']]
        pool = [x for x in P if x['team'] in keys]
        if g.get('only') == '타자': pool = [x for x in pool if not x.get('isP')]
        if g.get('only') == '투수': pool = [x for x in pool if x.get('isP')]
        ex = set(g.get('exclude', [])) | {s['name'] for s in spec.get('special', [])}   # 스페셜과 이름이 같은 일반 카드는 넣지 않음(게임에서 스페셜로 보임)
        pool = [x for x in pool if x['name'] not in ex and base(x['name']) not in ex]   # 'YY 붙인 이름·뗀 이름 모두 받음
        pool.sort(key=lambda x: (x['team'], x['name']))
        if g.get('unique_player'):   # 선수당 한 장(시즌은 무작위)
            byb = {}
            for x in pool:
                if base(x['name']) not in seen_base: byb.setdefault(base(x['name']), []).append(x)
            ks = sorted(byb); rng.shuffle(ks); pool = [rng.choice(byb[k]) for k in ks]
        else:
            rng.shuffle(pool)
        need = len(pool) if g.get('all') else size - len(cards) if g.get('fill') else int(g.get('count', 0))
        for x in pool:
            if need <= 0 or len(cards) >= size: break
            cid = f"n:{x['team']}|{x['name']}"
            if cid in seen_ids: continue
            cards.append({"id": cid, "name": x['name'], "team": (f"{T[x['team']].get('season')} {x['team']}" if not re.match(r'^\d{4}', x['team']) else x['team']),
                          "pos": "투수" if x.get('isP') else (x.get('regPos') or '')})
            seen_ids.add(cid); seen_base.add(base(x['name'])); need -= 1
    if len(cards) != size: raise SystemExit(f'카드 수 {len(cards)}장 ≠ {size}장. 조건을 조정하세요.')
    sp = [c for c in cards if c.get('special')]
    banner = {"id": bid, "title": spec['title'], "sub": spec.get('sub', ''), "start": spec.get('start'), "end": spec.get('end'),
              "featured": sp[0]['id'] if sp else cards[0]['id'], "labels": spec.get('labels', []), "img": spec.get('img', 'card.jpg'),
              "created": spec.get('start'), "cards": cards}
    os.makedirs(os.path.join(ROOT, 'Banner', bid), exist_ok=True)
    json.dump(banner, open(os.path.join(ROOT, 'Banner', bid, 'banner.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    ip = os.path.join(ROOT, 'Banner/index.json'); idx = json.load(open(ip, encoding='utf-8'))
    if not any(b['id'] == bid for b in idx['banners']):   # 새 배너는 맨 아래, 대기 상태
        idx['banners'].append({"id": bid, "title": spec['title'], "live": False, "created": spec.get('start')})
    json.dump(idx, open(ip, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    sync_workflow(idx)
    print(f"{bid}: {len(cards)}장 (스페셜 {len(sp)}) → Banner/{bid}/banner.json, 목록 {len(idx['banners'])}개")

def sync_workflow(idx=None):
    idx = idx or json.load(open(os.path.join(ROOT, 'Banner/index.json'), encoding='utf-8'))
    """Actions '배너 올리기·내리기'의 선택지를 배너 목록과 맞춤"""
    p = os.path.join(ROOT, '.github/workflows/banner.yml')
    if not os.path.exists(p): return
    s = open(p, encoding='utf-8').read()
    opts = ''.join('          - ' + json.dumps(f"{b['id']} · {b.get('title', '')}", ensure_ascii=False) + '\n' for b in idx['banners'])
    s = re.sub(r"(# BANNER_OPTIONS_BEGIN\n)(.*?)(\s*# BANNER_OPTIONS_END)", lambda m: m.group(1) + opts.rstrip('\n') + m.group(3), s, flags=re.S)
    open(p, 'w', encoding='utf-8').write(s)

if __name__ == '__main__':
    if sys.argv[1:] == ['--sync']: sync_workflow(); raise SystemExit
    build(json.load(open(sys.argv[1], encoding='utf-8')))

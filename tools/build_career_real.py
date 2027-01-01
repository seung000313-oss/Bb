#!/usr/bin/env python3
"""본게임 세 번째 모드 '선수키우기' 묶음 빌드: python3 tools/build_career_real.py [--check]

assets/career.js 하나를 만든다. 본게임 index.html이 <script src="assets/career.js?v=..."> 로 불러오고,
시작 화면의 '선수키우기 모드' 버튼이 window.CareerReal.open() 을 부른다.
- career/core·career/engine·career/adapters(alias.js + real.js)·career/ui 를 묶는다(가명판과 같은 코드).
  실명판에서만 다른 점: 얼굴은 본게임 노멀카드 도트 얼굴(career/ui/real-art.js, assets/pixface.js),
  직접 플레이는 본게임 경기 화면 그대로(career/ui/real-play.js). 공용 파일은 PATCHES로 이 묶음 안에서만 고친다.
- 경기 엔진 함수는 가명판처럼 tools/alias_engine.py가 index.html에서 이름으로 꺼낸다.
- 리그 데이터: data/player-db.json 의 최신 시즌 1군 10개 구단(실명·실제 구단)과 index.html 구장 크기(홈구장).
  능력치는 흔들지 않는다. 실제 시즌 기록·특성·dbId는 넣지 않는다.
- 화면은 Shadow DOM 안에 띄워 본게임 스타일과 섞이지 않게 한다. 본게임 스타일 규칙은
  build_alias_release.py 와 같은 방법(main_css)으로 꺼내 넣는다.
- 저장 키는 dny-career:career(본게임 dny_* 키·가명판 sig-alias:* 키와 따로).
--check: 파일을 쓰지 않고 다시 만든 결과가 저장된 assets/career.js 와 같은지만 확인한다.
"""
import json
from functools import lru_cache
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import alias_engine  # noqa: E402
import build_career_kbo  # noqa: E402
import build_alias_release as BA  # noqa: E402
from make_alias_db import interp, strip_name  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets' / 'career.js'
CORE = BA.CORE

# 구단 키(player-db의 team) → (표시 이름, 약칭, 색, 홈구장 id). 색은 화면 표시용 근사값.
CLUBS = {
    'LG': ('LG 트윈스', 'LG', '#c30452', 'jamsil'),
    '두산': ('두산 베어스', '두산', '#131230', 'jamsil'),
    '삼성': ('삼성 라이온즈', '삼성', '#074ca1', 'daegu'),
    'KIA': ('KIA 타이거즈', 'KIA', '#ea0029', 'gwangju'),
    '키움': ('키움 히어로즈', '키움', '#820024', 'gocheok'),
    '한화': ('한화 이글스', '한화', '#fc4e00', 'daejeon'),
    '롯데': ('롯데 자이언츠', '롯데', '#041e42', 'sajik'),
    'SSG': ('SSG 랜더스', 'SSG', '#ce0e2d', 'ssg'),
    'NC': ('NC 다이노스', 'NC', '#315288', 'nc'),
    'KT': ('KT 위즈', 'KT', '#231f20', 'kt'),
}


def read(rel):
    return (ROOT / rel).read_text(encoding='utf-8')


def parks():
    """index.html PARKS에서 구장의 이름·펜스 거리·높이·지붕을 읽는다(미터. 피트 구장은 *FT를 미터로 바꿈)."""
    html = read('index.html')
    i = html.find('const PARKS=[')
    seg = html[i:i + 40000]
    out = {}
    for chunk in seg.split("{id:'")[1:]:
        m = re.match(r"(\w+)'(?:,carry:[\d.]+)?,name:'([^']+)',city:'[^']+',shape:'\w+',unit:'(?:m|ft)',knots:(\[\[.*?\]\])", chunk)
        if not m:
            continue
        raw = re.sub(r'(\d+(?:\.\d+)?)\*FT', lambda x: repr(round(float(x.group(1)) * FT, 2)), m.group(3))
        knots = json.loads(raw)
        sky = re.search(r"sky:'(\w+)'", chunk)
        dims = {k: round(interp(knots, a), 1) for k, a in (('lf', -45), ('lcf', -22.5), ('cf', 0), ('rcf', 22.5), ('rf', 45))}
        out[m.group(1)] = {'name': m.group(2), 'dims': dims, 'wall': round(max(k[2] for k in knots), 1),
                           'roof': bool(sky and sky.group(1) in ('dome', 'roof'))}
    # Add and refine visual/game park records from the same declarative sources as index.html.
    stadium = ROOT / 'assets/stadium-2026.js'
    detail = ROOT / 'assets/stadium-detail.js'
    if stadium.exists():
        added = json.loads(re.search(r'^const added=(\[.*\]);$', stadium.read_text(encoding='utf-8'), re.M).group(1))
        detail_rows = json.loads(re.search(r'^const records=(\{.*\});$', detail.read_text(encoding='utf-8'), re.M).group(1)) if detail.exists() else {}
        def built(rec, exact):
            knots = exact.get('knots', rec['knots'])
            return {'name': rec['name'], 'dims': {k: round(interp(knots, a), 1) for k, a in (('lf', -45), ('lcf', -22.5), ('cf', 0), ('rcf', 22.5), ('rf', 45))},
                    'wall': round(max(k[2] for k in knots), 1), 'roof': rec.get('th', {}).get('sky') in ('dome', 'roof')}
        for rec in added:
            out[rec['id']] = built(rec, detail_rows.get(rec['id'], {}))
    return out


FT = 0.3048
# v10 해외 구단 홈구장(본게임 PARKS에 있는 곳만). 일본 구단은 모두 도쿄돔(사용자 결정).
# 구장이 없는 미국 구단은 MLB_HOME_POOL(본게임 'MLB' 구장 묶음, 클래식 구장 제외) 중 하나를 실행 중에 정한다(real-play.homePark).
ABROAD_PARKS = {'redsox': 'fenway', 'yankees': 'yankee', 'padres': 'petco', 'astros': 'minute', 'rockies': 'coors',
                'giants': 'oracle', 'npb-giants': 'tokyo'}
JP_HOME = 'tokyo'
# 국내 구단 홈구장 이전 일정(사용자 지정 12-22): 구단 → [(시작 시즌, 본게임 구장 id)]
KBO_HOME_MOVES = {'LG': [(2027, 'baker'), (2032, 'neon-hangar')], '두산': [(2027, 'polo'), (2032, 'neon-hangar')],
                  'SSG': [(2028, 'cheongna-review')]}
# 콘셉트 구장은 스크립트로 등록돼 parks()에서 읽히지 않는다. 값은 본게임 nineCareerParkInfo와 같다.
CONCEPT_PARKS = {
    'cheongna-review': {'name': '청라돔', 'dims': {'lf': 95, 'lcf': 112, 'cf': 120, 'rcf': 112, 'rf': 95}, 'wall': 3, 'roof': True},
    'neon-hangar': {'name': '우주정거장', 'dims': {'lf': 95, 'lcf': 107.1, 'cf': 120, 'rcf': 107.1, 'rf': 95}, 'wall': 4, 'roof': True},
}
MLB_HOME_POOL = ('fenway', 'petco', 'yankee', 'minute', 'coors', 'oracle')
ABROAD_LEAGUES = (('us', 'u', ('AL', 'NL')), ('jp', 'j', ('CL', 'PL')))


def kbo_homes(park_map):
    """홈구장 이전 일정과 그 구장의 엔진용 크기. 베이커 볼처럼 한쪽만 높은 담장은 방향별 높이(walls)로 넘긴다."""
    ids = {t: 'c%02d' % (i + 1) for i, t in enumerate(CLUBS)}
    moves = {ids[t]: [list(m) for m in rows] for t, rows in KBO_HOME_MOVES.items()}
    out = {}
    for pid in sorted({m[1] for rows in moves.values() for m in rows}):
        out[pid] = dict(CONCEPT_PARKS[pid] if pid in CONCEPT_PARKS else park_map[pid])
    out['baker'].update(wall=3.5, walls=[3.5, 3.5, 3.5, 18.3, 18.3])
    return {'moves': moves, 'parks': out}


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def num(v, d):
    return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else d


@lru_cache(maxsize=1)
def pitch_registry():
    path = ROOT / 'data/pitch-grade-profiles.json'
    return json.loads(path.read_text(encoding='utf-8'))['players'] if path.exists() else {}


def pitcher_rows(p):
    known = pitch_registry().get(p.get('dbId'))
    if known:
        return [{k: a[k] for k in ('n','v','u','g','source') if k in a} for a in known]
    return [dict(n=a['n'], v=a.get('v'), u=a.get('u'), g='B', source='game-card') for a in (p.get('arsenal') or []) if isinstance(a, dict) and isinstance(a.get('n'), str)][:6]


def player_row(p, pid, cid):
    q = {'id': pid, 'name': strip_name(str(p['name']))[:20], 'club': cid, 'isP': bool(p.get('isP')),
         'hand': p.get('hand') if p.get('hand') in ('L', 'R', 'S') else 'R', 'order': num(p.get('order'), 0)}
    if q['isP']:
        q.update({
            'role': p.get('role') if p.get('role') in ('SP', 'RP') else 'RP',
            'cl': bool(p.get('cl')),
            'arm': p.get('arm') if isinstance(p.get('arm'), str) and re.fullmatch(r'[a-z]{2,8}', p['arm']) else 'over',
            'velo': clamp(num(p.get('velo'), 140), 120, 165),
            'stuff': clamp(num(p.get('stuff'), 50), 20, 99),
            'control': clamp(num(p.get('control'), 50), 20, 99),
            'stamina': clamp(num(p.get('stamina'), 50), 10, 100),
            'arsenal': pitcher_rows(p),
            'pitchOwnedTraits': p.get('dbTraits') or [],
        })
    else:
        q.update({
            'pos': p.get('pos') if isinstance(p.get('pos'), str) and re.fullmatch(r'[A-Z0-9]{1,3}', p['pos']) else 'DH',
            'contact': clamp(num(p.get('contact'), 50), 20, 99),
            'power': clamp(num(p.get('power'), 50), 20, 99),
        })
        if isinstance(p.get('speed'), (int, float)):
            q['speed'] = clamp(int(p['speed']), 20, 99)
    return q


def league():
    db = json.loads(read('data/player-db.json'))
    groups = {}
    for team, meta in db['teams'].items():
        if isinstance(meta, dict) and isinstance(meta.get('season'), int) and team in CLUBS:
            groups.setdefault((meta['season'], meta.get('group', '')), []).append(team)
    cands = sorted((k for k, v in groups.items() if len(v) == 10), reverse=True)
    if not cands:
        sys.exit('연도 없는 최신 1군 10개 구단을 찾지 못했습니다')
    season = cands[0][0]
    pk = parks()
    clubs, players, seq = [], [], 0
    for i, team in enumerate(sorted(CLUBS, key=lambda t: list(CLUBS).index(t))):
        name, short, color, park_id = CLUBS[team]
        if park_id not in pk:
            sys.exit('구장을 찾지 못했습니다: ' + park_id)
        cid = 'c%02d' % (i + 1)
        clubs.append({'id': cid, 'name': name, 'short': short, 'color': color, 'park': pk[park_id]})
        roster = sorted((p for p in db['players'] if p.get('team') == team), key=lambda p: (p.get('order', 0), p['name']))
        if not roster:
            sys.exit('선수가 없는 구단: ' + team)
        for p in roster:
            seq += 1
            players.append(dict(player_row(p, 'r%04d' % seq, cid), rankCardKey=p.get('dbId') or ''))
    return {'schema': 'sig-alias-league', 'version': 1, 'season': season, 'clubs': clubs, 'players': players}


def abroad():
    """v10 해외 리그(미국 30·일본 12): data/overseas/teams.json 순서대로 구단 id u01·j01.., 선수는 player-db의 그 구단 선수.
    구단 키(key)는 본게임 구단 이름(player-db team)이라 직접 플레이 때 본게임 로스터를 그대로 쓴다. 자료가 모자라면 빌드를 멈춘다."""
    meta = json.loads(read('data/overseas/teams.json'))
    db = json.loads(read('data/player-db.json'))
    pk = parks()
    by_team = {}
    for p in db['players']:
        by_team.setdefault(p.get('team'), []).append(p)
    out, park_ids = {}, {}
    stadium = ROOT / 'assets/stadium-2026.js'
    park_map = json.loads(re.search(r'^const mapping=(\{.*\});$', stadium.read_text(encoding='utf-8'), re.M).group(1)) if stadium.exists() else {}
    for lg, prefix, groups in ABROAD_LEAGUES:
        teams = [t for t in meta['teams'] if t['league'] in groups]
        clubs, players, seq = [], [], 0
        for i, t in enumerate(teams):
            cid = '%s%02d' % (prefix, i + 1)
            roster = sorted(by_team.get(t['full'], []), key=lambda p: (p.get('order', 0), p['name']))
            if len(roster) < 20:
                sys.exit('해외 구단 선수가 모자랍니다: ' + t['id'])
            park = park_map.get(cid) or (JP_HOME if lg == 'jp' else ABROAD_PARKS.get(t['id']))
            if park_map and (cid not in park_map or park not in pk):
                sys.exit('해외 구단 홈구장 검증 실패: ' + t['id'])
            club = {'id': cid, 'name': t['full'], 'short': t['short'], 'color': t['color'], 'league': t['league'], 'div': t['div'],
                    'logo': t['logo'], 'key': t['full'], 'park': pk[park] if park in pk else None}
            if park in pk:
                park_ids[cid] = park
            clubs.append(club)
            for p in roster:
                seq += 1
                players.append(dict(player_row(p, '%s%04d' % (prefix, seq), cid), rankCardKey=p.get('dbId') or ''))
        out[lg] = {'schema': 'sig-alias-league', 'version': 1, 'season': meta['season'], 'clubs': clubs, 'players': players}
    if JP_HOME not in pk:
        sys.exit('일본 구단 홈구장(도쿄돔)을 찾지 못했습니다')
    pool = [k for k in dict.fromkeys([*MLB_HOME_POOL, *(park for cid, park in park_ids.items() if cid.startswith("u"))]) if k in pk]
    if not pool:
        sys.exit('미국 구장을 찾지 못했습니다')
    return out, park_ids, {'ids': pool, 'dims': {k: pk[k] for k in dict.fromkeys([*pool, *park_ids.values()])}}


# 본게임 테마(설정 > 화면 테마: classic·v4·mc·night·excel). 화면에 붙는 Shadow DOM 호스트에 data-theme를 달고
# 본게임 테마 스타일(thV4·thMC·thNight)에서 공용 부품 규칙만 :host([data-theme=..]) 아래로 옮긴다.
# classic은 기본 규칙(main_css)과 CAREER_CSS의 --k-* 기본값 그대로.
THEME_BLOCKS = (('thV4', 'v4'), ('thMC', 'mc'), ('thNight', 'night'), ('thExcel', 'excel'))
THEME_PARTS = ('.btn', '#btnPitch', '#btnSwing', '.seg', '.card', '.title', 'h3', 'h4', 'input', 'select', 'textarea',
               ':is(input', '.board', '.dot', '.bases', '.big', ':focus-visible')
# 선수키우기 전용 색(--k-*)과 본게임 테마에 없는 부품. 테마마다 본게임 배경·글자·강조색을 그대로 따른다.
THEME_CAREER = {
    'v4': (':host([data-theme=v4]){--k-bg:#0f151c;--k-fg:#e6edf3;--k-app:linear-gradient(#17212c,#10171f);--k-title:#f4ecd8;'
           '--k-stroke:transparent;--k-muted:#93a8bb;--k-panel:#1a2430;--k-tbl:#0f151c;--k-line:#1e2a36;--k-th:#93a8bb;--k-hi:#e9c46a;'
           '--k-input:#0f151c;--k-bar:#1a2531;--k-pick:rgba(233,196,106,.12);--k-ver:#6c7f90;--k-same:#93a8bb}\n'
           ':host([data-theme=v4]) h2{color:#e9c46a}'
           ':host([data-theme=v4]) table,:host([data-theme=v4]) .stats li,:host([data-theme=v4]) .status li{border:1px solid #2c3a48}'
           ':host([data-theme=v4]) .career-bar{border-bottom:1px solid #2c3a48}'
           ':host([data-theme=v4]) .btn.primary{background:#3b6ea5}:host([data-theme=v4]) .btn.danger{background:#a83232}'
           ':host([data-theme=v4]) .btn.ghost{background:#3d4a57}'),
    'mc': (':host([data-theme=mc]){--k-bg:#2b1d0e;--k-fg:#fff;'
           '--k-app:repeating-linear-gradient(0deg,rgba(0,0,0,.08) 0 4px,transparent 4px 8px),repeating-linear-gradient(90deg,rgba(0,0,0,.06) 0 4px,transparent 4px 8px),linear-gradient(#866043,#6b4a30);'
           '--k-title:#ffff55;--k-stroke:#3f3f15;--k-muted:#ece3d0;--k-panel:#8b8b8b;--k-tbl:#8b8b8b;--k-line:#6b6b6b;--k-th:#fff;'
           '--k-hi:#ffff55;--k-input:#000;--k-bar:linear-gradient(#5d9b3a 0 6px,#866043 6px);--k-pick:rgba(255,255,85,.2);--k-ver:#d8c8a8;--k-same:#e0e0e0}\n'
           ':host([data-theme=mc]) .card{--k-fg:#2b2b2b;--k-muted:#404040;--k-title:#3f3f3f;--k-stroke:transparent;--k-hi:#7a5c00;--k-same:#555;color:var(--k-fg)}'
           ':host([data-theme=mc]) table,:host([data-theme=mc]) .stats li,:host([data-theme=mc]) .status li{--k-fg:#fff;--k-muted:#f0f0f0;--k-hi:#ffff55;--k-same:#e0e0e0;'
           'color:#fff;text-shadow:1px 1px 0 #3f3f3f;border:2px solid #000;border-radius:0}'
           ':host([data-theme=mc]) th{background:#5a5a5a}:host([data-theme=mc]) tr:nth-child(even) td{background:#7f7f7f}'
           ':host([data-theme=mc]) .portrait,:host([data-theme=mc]) .scene,:host([data-theme=mc]) .live-board,:host([data-theme=mc]) .chip{border-radius:0}'
           ':host([data-theme=mc]) .career-bar{border-bottom:4px solid #3b2a18}:host([data-theme=mc]) .career-bar b{color:#fff;text-shadow:3px 3px 0 #3f3f3f}'
           ':host([data-theme=mc]) .btn.primary{background:#3d6eaa!important}:host([data-theme=mc]) .btn.danger{background:#aa2a2a!important}'
           ':host([data-theme=mc]) .field input{border-radius:0}'),
    'night': (':host([data-theme=night]){--k-bg:#080e1c;--k-fg:#ecf4ff;--k-app:linear-gradient(160deg,#14182e 0%,#080f1c 65%);--k-title:#abefef;'
              '--k-stroke:transparent;--k-muted:#b7c6df;--k-panel:#10172b;--k-tbl:#0c1326;--k-line:#26344f;--k-th:#b7c6df;--k-hi:#ffac6e;'
              '--k-input:#111b32;--k-bar:#10162b;--k-pick:rgba(147,237,242,.12);--k-ver:#7d8aa3;--k-same:#9fb0c9}\n'
              ':host([data-theme=night]) h2{color:#ffac6e}'
              ':host([data-theme=night]) table,:host([data-theme=night]) .stats li,:host([data-theme=night]) .status li{border:1px solid #364765}'
              ':host([data-theme=night]) .career-bar{border-bottom:1px solid #344665}'
              ':host([data-theme=night]) .btn.primary{background:#1d3a5c}:host([data-theme=night]) .btn.danger{background:#51233e;color:#ffcae2}'),
    # 엑셀: 흰 셀 격자 위 표처럼. 제목 줄은 초록 리본, 강조는 엑셀 초록.
    'excel': (':host([data-theme=excel]){--k-bg:#fff;--k-fg:#1f1f1f;'
              '--k-app:linear-gradient(#e1e1e1 1px,transparent 1px) 0 0/64px 20px,linear-gradient(90deg,#e1e1e1 1px,transparent 1px) 0 0/64px 20px,#fff;'
              '--k-title:#107c41;--k-stroke:transparent;--k-muted:#5f6368;--k-panel:#fff;--k-tbl:#fff;--k-line:#d4d4d4;--k-th:#444;--k-hi:#107c41;'
              '--k-input:#fff;--k-bar:#107c41;--k-pick:#e9f3ec;--k-ver:#e6f2ea;--k-same:#777}\n'
              ':host([data-theme=excel]) *{font-family:"Malgun Gothic","Apple SD Gothic Neo","Segoe UI",Calibri,sans-serif!important;text-shadow:none!important}'
              ':host([data-theme=excel]) h2{color:#107c41;font-weight:600}'
              ':host([data-theme=excel]) table,:host([data-theme=excel]) .stats li,:host([data-theme=excel]) .status li{border:1px solid #bfbfbf;border-radius:0}'
              ':host([data-theme=excel]) th{background:#f3f3f3;color:#444;font-weight:400}:host([data-theme=excel]) td{border-right:1px solid #e1e1e1}'
              ':host([data-theme=excel]) .career-bar{border-bottom:1px solid #0b5a2f;color:#fff}:host([data-theme=excel]) .career-bar b{color:#fff}'
              ':host([data-theme=excel]) .portrait,:host([data-theme=excel]) .scene,:host([data-theme=excel]) .live-board{filter:grayscale(.9) contrast(.85) brightness(1.1);border-radius:0}'
              ':host([data-theme=excel]) .chip{border-radius:0;background:#f3f3f3;color:#1f1f1f;border:1px solid #d4d4d4}'
              ':host([data-theme=excel]) .btn.primary{background:#107c41;color:#fff;border-color:#0b5a2f}:host([data-theme=excel]) .btn.danger{background:#fff;color:#c42b1c;border-color:#c42b1c}'
              ':host([data-theme=excel]) .btn.ghost{background:#f3f3f3;color:#444}'
              ':host([data-theme=excel]) .stk-up{color:#c42b1c}:host([data-theme=excel]) .stk-down{color:#2b579a}'
              ':host([data-theme=excel]) .btn.stk-buy{background:#fff;color:#c42b1c;border:1px solid #c42b1c}:host([data-theme=excel]) .btn.stk-sell{background:#fff;color:#2b579a;border:1px solid #2b579a}'),
}


def split_sel(sel):
    """쉼표로 선택자 나누기(:is(...) 안의 쉼표는 그대로)."""
    out, depth, buf = [], 0, ''
    for ch in sel:
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        if ch == ',' and depth == 0:
            out.append(buf.strip())
            buf = ''
        else:
            buf += ch
    out.append(buf.strip())
    return [x for x in out if x]


def theme_css():
    src = read('index.html')
    css = []
    for sid, theme in THEME_BLOCKS:
        tag = '<style id="%s"' % sid
        if src.count(tag) != 1:
            sys.exit('본게임 테마 스타일을 못 찾음: ' + sid)
        a = src.index('>', src.index(tag)) + 1
        block = re.sub(r'/\*.*?\*/', '', src[a:src.index('</style>', a)], flags=re.S)
        host = ':host([data-theme=%s])' % theme
        kept = 0
        for sel, rule in BA.css_rules(block):
            if sel.startswith('@'):
                continue
            body = rule[rule.index('{'):]
            if sel == ':root' or sel in ('[data-theme="night"] body', '[data-theme="excel"] body'):   # 테마 색 변수(--gold 등)
                css.append(host + body)
                continue
            parts = []
            for one in split_sel(sel):
                one = re.sub(r'^\[data-theme="(?:night|excel)"\]\s+', '', one)
                if one.startswith('html') or one.startswith('[data-theme'):
                    continue
                if any(one == t or one.startswith(t + c) for t in THEME_PARTS for c in ('', ' ', '.', ':', '[', ',')) and not one.startswith('.board ') :
                    parts.append(host + ' ' + one)
            if parts:
                kept += 1
                css.append(','.join(parts) + body)
        if not kept:
            sys.exit('본게임 테마에서 옮길 규칙이 없음: ' + sid)
        css.append(THEME_CAREER[theme])
    return '\n'.join(css)


def shadow_css():
    """본게임 스타일 규칙 + 선수키우기 스타일 + 본게임 테마를 Shadow DOM 안에서 쓰게 고친다."""
    main = BA.main_css().replace(':root{', ':host{', 1)
    career = BA.CAREER_CSS.replace("html,body{margin:0;", '.career-shell{margin:0;min-height:100%;', 1)
    career = career.replace('#app{', '.career-app{', 1)
    if 'html,body' in career or '#app{' in career:
        sys.exit('선수키우기 스타일 변환 실패')
    host = (':host{all:initial;display:block;background:var(--k-bg)}\n'
            '.career-bar{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:8px;max-width:520px;margin:0 auto;'
            'padding:8px 10px;background:var(--k-bar);border-bottom:2px solid #000}\n'
            '.career-bar b{font-family:\'Black Han Sans\',sans-serif;font-weight:normal;font-size:18px;color:var(--k-title);flex:1}\n'
            '.career-bar .btn{font-size:14px;padding:6px 12px}\n'
            # 키보드 안내(마우스·키보드 기기만): 스페이스바 = 다음, 숫자 = 선택지
            '@media (hover:hover) and (pointer:fine){.btn[data-kbd]::after{content:attr(data-kbd);margin-left:6px;padding:0 5px;'
            'border:1px solid currentColor;border-radius:4px;font:600 11px/1.5 system-ui,sans-serif;opacity:.7;vertical-align:middle}}')
    return main + '\n' + career + '\n' + host + '\n' + theme_css()


# 실명판에서만 바꾸는 곳(가명판 파일은 그대로). 각 문구가 정확히 한 번 있어야 한다.
PATCHES = {
    'career/core/create.js': [(
        "    return { skin: idx(l.skin, L.skin.length), hair: idx(l.hair, L.hair.length), hairColor: idx(l.hairColor, L.hairColor.length), beard: idx(l.beard, L.beard.length), eyes: idx(l.eyes, L.eyes.length) };",
        "    var out = {}; Object.keys(L).forEach(function (k) { if (Array.isArray(L[k])) out[k] = idx(l[k], L[k].length); }); return out;   // 실명판: 본게임 노멀카드 얼굴 부위",
    )],
    'career/ui/app.js': [(
        "  var LOOK = [['skin', '피부색'], ['hair', '머리 모양'], ['hairColor', '머리색'], ['beard', '수염'], ['eyes', '눈']];",
        "  var LOOK = root.CareerUI && root.CareerUI.realArt ? root.CareerUI.realArt.lookParts() : [['skin', '피부색'], ['hair', '머리 모양'], ['hairColor', '머리색'], ['beard', '수염'], ['eyes', '눈']];",
    ), (
        "          persist();return got;\n        },",
        "          persist();return got;\n        }, state: state, event: ev,",
    )],
}


def patched(rel):
    text = read(rel)
    patches = list(PATCHES.get(rel, []))
    if rel == 'career/ui/app.js':
        patches.extend(json.loads(read('career/ui/real-first-theme-patches.json')))
    for old, new in patches:
        if text.count(old) != 1:
            sys.exit('실명판 고침 위치를 찾지 못했습니다: ' + rel)
        text = text.replace(old, new)
    return text


def json_js(obj):
    text = json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
    return text.replace('<', '\\u003c').replace('>', '\\u003e').replace('&', '\\u0026').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')


OPEN = r"""
  var host = null, app = null, mounted = false;
  function versionText() {
    var v = document.querySelector('.ver');
    var m = v && /v([\d.]+)/.exec(v.textContent || '');
    return (m ? m[1] : '') + ' 선수키우기';
  }
  // 본게임과 잇는 함수 묶음(직접 플레이를 본게임 경기 화면으로). 본게임 전역 이름은 부를 때 찾는다.
  var HOST = {
    ready: function () { return typeof startGame === 'function' && typeof rosterFromClub === 'function' && typeof genRoster === 'function' && typeof CLUB_ROWS !== 'undefined'; },
    getG: function () { return G; },
    carReward: function (g,eligible) {
      if(!eligible)N9_CAR_REWARD.delete(g);else N9_CAR_REWARD.set(g,eligible);
    },
    getMode: function () { return MODE; },
    setMode: function (m) { if (typeof m === 'string') MODE = m; try { updateModeTag(); } catch (e) { } },
    tot: function (t) { return tot(t); },
    roster: function (short) { var rows = CLUB_ROWS.get(short); return rows && rows.length ? rosterFromClub(short) : null; },
    gen: function (seed) { return genRoster(seed); },
    startGame: function (d, post, cycle) { return startGame(d, { careerPostseason: post === true, careerCycle: cycle === true, careerEvent: true }); },
    closeModal: function () { closeModal(); },
    decideHand: function (b) { return decideHand(b); },
    refresh: function () { resetPitchSelection(); renderPList(); updateHUD(); syncButtons(); try { updateModeTag(); } catch (e) { } },
    clearLive: function () { try { localStorage.removeItem(LIVE_KEY); } catch (e) { } },
    looks: function (row, on, isAway) {
      if(on&&row&&typeof standardKit==='function')row.u=standardKit(row.t,row.t,isAway?'away':'home');
      if (!row || typeof PF_LOOKS === 'undefined') return;
      var i = PF_LOOKS.indexOf(row);
      if (on && i < 0) PF_LOOKS.unshift(row);
      if (!on && i >= 0) PF_LOOKS.splice(i, 1);
      try { PF_CACHE.clear(); } catch (e) { }
      try { LOOKC.clear(); } catch (e) { }
    },
    hook: function (name, make) { if (typeof window[name] === 'function') window[name] = make(window[name]); },
    showStart: function () { showStart(); },
    later: function (fn, ms) { setTimeout(fn, ms); },
    runnerDelay: function () { return Math.max(1800, Math.min(n9RunnerViewScenes.get(G)?.extra ? 14000 : 8000, ((Number.isFinite(st.until) ? st.until : NOW) - NOW + 0.25) * 1000)); },
    showCareer: function (on) { if (host) host.style.display = on ? 'block' : 'none'; },
    clearBars: function (keep) {
      if (!document.querySelectorAll) return;
      Array.prototype.forEach.call(document.querySelectorAll('[id="careerPlayBar"]'), function (b) {
        if (b !== keep && b.parentNode) b.parentNode.removeChild(b);
      });
    },
    bar: function (title, onAuto) {
      HOST.clearBars();
      var b = document.createElement('div');
      b.id = 'careerPlayBar';
      var t = document.createElement('span'); t.textContent = '선수키우기 · ' + title;
      var k = document.createElement('button'); k.className = 'btn gray'; k.setAttribute('type', 'button'); k.textContent = '자동으로 끝내기';
      k.addEventListener('click', onAuto);
      b.appendChild(t); b.appendChild(k);
      (document.querySelector('#app > .ctrl') || document.body).appendChild(b);
      return b;
    }
  };
  // 특성 슬롯: 본게임 일반 특성(시너지·고유 기술 제외, 포지션·보직·구종 조건 맞는 것)만 후보로
  var TRAITS = {
    rename: function (name) { return typeof n9RunTrait === 'function' ? n9RunTrait(name) : name; },
    pool: function (player) {
      if (typeof TRAIT_ENGINE === 'undefined' || typeof TRAIT_DATA === 'undefined' || !player) return [];
      var UI = window.CareerUI, tw = player.role === 'TW', rows = [];
      try {
        if (player.role !== 'P') rows.push(UI.realPlay.rowOf({ player: player }, 'B', DATA.tuning));
        if (player.role !== 'B') rows.push(UI.realPlay.rowOf({ player: player }, 'P', DATA.tuning));
      } catch (e) { return []; }
      var out = [];
      TRAIT_DATA.forEach(function (t) {
        var n = t && t.name;
        if (typeof n !== 'string' || !TRAIT_ENGINE[n] || NO_PICK.indexOf(n) >= 0 || UNIQUE_T.indexOf(n) >= 0 || SYN_T.indexOf(n) >= 0) return;
        var pit = P_TRAITS.indexOf(n) >= 0, both = BOTH_T.indexOf(n) >= 0;
        var ok = rows.some(function (r, i) {
          var isP = player.role === 'P' || (tw && i === 1);
          if (!both && pit !== isP) return false;   // 투수 특성은 투수 쪽, 타자 특성은 타자 쪽
          return pitchOK(r, n) && restrictOK(r, n);
        });
        if (ok) out.push({ name: n, desc: TDESC(n) });
      });
      return out;
    },
    uniqueNames: function () {
      if(typeof TRAIT_DATA==='undefined'||typeof UNIQUE_T==='undefined')return [];
      return TRAIT_DATA.filter(function(t){return t&&UNIQUE_T.includes(t.name)&&Array.isArray(t.holders)&&t.holders.length&&TRAIT_ENGINE[t.name]&&t.name!=='투타겸업';}).map(function(t){return t.name;});
    },
    uniquePool: function (player) {
      if(!player)return [];
      var sides=player.role==='TW'?['B','P']:[player.role];
      var rows=sides.map(function(side){return window.CareerUI.realPlay.rowOf({player:player},side,DATA.tuning);});
      return this.uniqueNames().filter(function(n){return rows.some(function(r){return roleFit(r,n)&&pitchOK(r,n)&&restrictOK(r,n);});});
    },
    uniqueMods: function (name) {
      return window.CareerCore.skills.traitMods(TDESC(name), P_TRAITS.indexOf(name)>=0?'P':'B');
    },
    mods: function (name) {
      var C = window.CareerCore;
      return C.skills.traitMods(TDESC(name), P_TRAITS.indexOf(name) >= 0 ? 'P' : 'B');
    },
    icon: function (name, size) {
      if (typeof hexIcon !== 'function' || typeof TRAIT_ENGINE === 'undefined' || !TRAIT_ENGINE[name]) return null;
      var tpl = document.createElement('template');
      tpl.innerHTML = hexIcon(name, Math.max(12, Math.min(64, size | 0)), true);
      return tpl.content.firstElementChild;
    }
  };
  function build(shell) {
    var C = window.CareerCore, D = DATA, UI = window.CareerUI;
    if (C.stocks && D.stocks) C.stocks.load(D.stocks);
    D.tuning.look = UI.realArt.lookTuning();
    var errs = C.events.validateTable(D.events);
    if (errs.length) throw new Error('이벤트 표 오류 ' + errs.length);
    var engine = window.CareerEngine.create({ real: ENGINE_REAL, tuning: D.tuning, league: D.league });
    var adapter = window.CareerAdapters.real.create({ league: D.league, skills: D.skills, tuning: D.tuning, core: C, engine: engine, traits: TRAITS });
    // v10 해외 리그(미국·일본): 리그마다 엔진·어댑터. 자료가 잘못되면 그 리그는 빼고(간이 기록) 계속한다.
    var abroad = {}, clubs = D.league.clubs.slice();
    Object.keys(D.abroad || {}).forEach(function (lg) {
      var L = D.abroad[lg], byId = {};
      L.clubs.forEach(function (c) { byId[c.id] = Object.assign({}, c, { lg: lg }); });
      // v10 구장이 없는 미국 구단: 내 선수가 그 구단에 있을 때만 직접 플레이와 같은 구장(homePark)으로 시뮬레이션한다
      var parkFor = function (id, pl) {
        if (!pl || !pl.abroad || pl.abroad.team !== id) return null;
        var k = UI.realPlay.homePark(byId[id], pl, D.parkIds, D.usHome.ids);
        return k && D.usHome.dims[k] ? D.usHome.dims[k] : null;
      };
      try {
        var eng = window.CareerEngine.create({ real: ENGINE_REAL, tuning: D.tuning, league: L, parkFor: parkFor });
        abroad[lg] = window.CareerAdapters.real.create({ league: L, skills: D.skills, tuning: D.tuning, core: C, engine: eng, traits: TRAITS, teamCount: L.clubs.length });
        L.clubs.forEach(function (c) { clubs.push(Object.assign({}, c, { lg: lg })); });
      } catch (e) { delete abroad[lg]; }
    });
    // Keep one immutable roster snapshot per save/year. The associated engine owns
    // season state; the player is injected by the existing career flow, never by the DB.
    var seasonCache = new Map();
    function calendarBundle(year, seed) {
      if (!Number.isInteger(year) || year < 2008 || year > 2051) return null;
      var k = year + '|' + seed;
      if (seasonCache.has(k)) return seasonCache.get(k);
      var league = year <= 2026 ? D.kbo.years[year] : C.timeline.future(D.kbo.years[2026],year,seed,D.kbo.rookies,D.kbo.future);
      if (!league) throw new Error('KBO season unavailable: ' + year);
      C.timeline.moveHomes(league, D.kboHomes.moves, D.kboHomes.parks);
      var e = window.CareerEngine.create({ real: ENGINE_REAL, tuning: D.tuning, league: league });
      var a = window.CareerAdapters.real.create({ league: league, skills: D.skills, tuning: D.tuning, core: C, engine: e, traits: TRAITS, teamCount: league.clubs.length });
      var item = { engine:e, adapter:a, league:league, native:new Map() };
      seasonCache.set(k,item);
      // The oldest entries belong to closed seasons; all active state is compactly saved by flow.
      if(seasonCache.size>6)seasonCache.delete(seasonCache.keys().next().value);
      return item;
    }
    var timeline = {
      adapterFor:function(y,seed){return calendarBundle(y,seed)?.adapter||null;},
      gamesFor:function(y){return y===2008?126:y<=2012?133:y<=2014?128:144;}
    };
    function historyIdentity(st,id,side) {
      var season=seasonBundle(st), lg=flow.leagueOf(st), rows=(season?season.league:lg==='kbo'?D.league:D.abroad[lg])?.players||[];
      var p=rows.find(function(r){return r.id===id&&!!r.isP===(side==='P');});
      if(!p)return 'local:'+lg+':'+String(id);
      if(lg!=='kbo'||!season)return 'local:'+lg+':'+p.id;
      var suffix=side==='P'?'-p':'-b';
      if(p.officialPlayerId&&/^\d+$/.test(p.officialPlayerId))return 'k'+p.officialPlayerId+suffix;
      if(p.enteredYear&&p.source)return 'future:'+p.id;
      var key=p.playerId&&/^\d+$/.test(p.playerId)?'k'+p.playerId+suffix:null;
      var years=key&&D.history.players[key];
      if(years){
        var year=Math.min(flow.yearOf(st),2026), norm=function(x){return String(x||'').replace(/^'?\d{2,4}\s*/,'').replace(/\s*\([^)]*\)\s*$/,'').trim();};
        var bucket=function(t){t=String(t||'').replace(/^\d{4}\s+/,'');return {SK:'SSG',OB:'두산',해태:'KIA',빙그레:'한화',넥센:'키움',우리:'키움',히어로즈:'키움'}[t]||t;};
        var numericCard=null;try{numericCard=String(JSON.parse(p.dbId)[1]);}catch(e){}
        var exact=years.some(function(r){return r[0]===year&&norm(r[2])===norm(p.name)&&(numericCard===String(p.playerId)||bucket(r[1])===bucket(p.sourceTeam));});
        if(exact)return key;
      }
      return 'local:kbo:'+p.id;
    }
    // 저장된 순위 기록의 선수 번호 → 이름. 지난 시즌 명단(실제 연도·가상 시즌·해외)을 훑어 만든다.
    function historyNames(st) {
      var map=new Map(),keys=new Map();
      function put(id,name){if(!map.has(id))map.set(id,name);}
      function key(id,to){if(!keys.has(id))keys.set(id,[]);if(!keys.get(id).includes(to))keys.get(id).push(to);}
      function kbo(p){
        var x=p.isP?'-p':'-b';
        key('local:kbo:'+p.id,p.id);key('future:'+p.id,p.id);[p.officialPlayerId,p.playerId].forEach(function(n){if(n&&/^\d+$/.test(n))key('k'+n+x,p.id);});
        put('local:kbo:'+p.id,p.name);put('future:'+p.id,p.name);
        [p.officialPlayerId,p.playerId].forEach(function(n){if(n&&/^\d+$/.test(n))put('k'+n+x,p.name);});
      }
      D.league.players.forEach(kbo);
      Object.keys(D.abroad||{}).forEach(function(lg){D.abroad[lg].players.forEach(function(p){put('local:'+lg+':'+p.id,p.name);});});
      if(Number.isInteger(st.debutYear)){
        var last=Math.min(2051,st.debutYear+(st.records||[]).length-1);
        for(var y=last;y>=st.debutYear;y--)if(D.kbo.years[y])D.kbo.years[y].players.forEach(kbo);
        if(last>2026)C.timeline.future(D.kbo.years[2026],last,st.timelineSeed||st.cid,D.kbo.rookies,D.kbo.future).timeline.people.forEach(kbo);
      }
      var nameOf=function(id){return map.get(id)||null;};
      // 순위표의 선수 번호 → 뉴스·관심 선수에서 쓰는 번호(없으면 그대로)
      nameOf.keys=function(id){return keys.get(id)||[id];};
      return nameOf;
    }
    var flow = window.CareerUI.flow.create({ core: C, adapter: adapter, tuning: D.tuning, events: D.events, defenseEvents: true, traits: TRAITS, retireAny: true, abroad: abroad, timeline:timeline, historyIdentity:historyIdentity });
    function seasonBundle(st) {
      var y=flow.yearOf(st);
      return y&&!st.player.abroad ? calendarBundle(y,st.timelineSeed||st.cid) : null;
    }
    function seasonClubs(st) { return seasonBundle(st)?.league.clubs||null; }
    function seasonRoster(st, id) {
      var s=seasonBundle(st);
      if(!s||!s.league.clubs.some(function(c){return c.id===id;}))return null;
      if(s.native.has(id))return s.native.get(id);
      var rows=s.league.players.filter(function(p){return p.club===id;}).map(function(p){
        var historical=s.league.season<=2026;
        return Object.assign({},p,{name:p.displayName||("'"+String(s.league.season).slice(2)+' '+p.name),
          dbId:p.dbId||'career-season:'+p.id,dbTeam:p.sourceTeam,
          // Historical ranks use recorded appearances. Future roles use the seeded
          // depth chart when no per-season appearances are assigned yet.
          games:historical ? p.games||0 : Number.isFinite(p.games) ? p.games : 100-Math.min(90,p.order||0)});
      });
      if(rows.filter(function(p){return !p.isP;}).length<10||rows.filter(function(p){return p.isP;}).length<5)return null;
      var r = rosterFromRows(rows,true,function(pool){return pool.slice().sort(function(a,b){return b.games-a.games||b.stuff+b.control-a.stuff-a.control;})[0];});
      s.native.set(id,r);
      return r;
    }
    var storage = null;
    try { storage = LEGENDS.store(window.localStorage); } catch (e) { storage = null; }
    var root = shell.querySelector('.career-app');
    var art = UI.realArt.create({base:UI.art,clubs:clubs,kit:function(c){return standardKit(c.name,c.key||c.short,'home',c.color);}});
    // 직접 플레이 선수 행: 고유 기술 효과(능력치 보정)와 상시 표시용 이름·설명. 특성 보정은 본게임 특성 효과로 따로 들어가므로 여기서 더하지 않는다.
    var skillById = {}; (D.skills.skills || []).forEach(function (k) { if (k && typeof k.id === 'string') skillById[k.id] = k; });
    var extra = {
      native: function(s,side) {
        var n=flow.nativeUnique(s);if(!n)return null;
        var row=UI.realPlay.rowOf({player:s.player},side,D.tuning);
        return roleFit(row,n)&&pitchOK(row,n)&&restrictOK(row,n)?n:null;
      },
      backdrop: C.perks.backdrop,
      withGear: C.perks.playerWithGear,
      gearJudgment: C.perks.gearJudgment,
      stats: function (p) {
        var s = Object.assign({}, p.stats);
        (p.skills || []).forEach(function (id) { var k0=skillById[id]; var m=k0 && k0.effect && k0.effect.mods; if(m && (!k0.unique || C.perks.active(k0,p))) Object.keys(m).forEach(function (k) { if (typeof s[k] === 'number' && typeof m[k] === 'number') s[k] += m[k]; }); });
        return s;
      },
      skill: function (p) {
        var id = (p.skills || []).filter(function (x) { return C.perks.active(C.perks.find(D.skills.skills,x),p); })[0];
        if (!id) return null;
        return { label: adapter.skillLabel(id, p.name), tip: C.perks.modsText(skillById[id],p), icon: 0 };
      }
    };
    // Capture the same completed-game statistics used by the career rankings at event entry.
    // Native match records (today) are simulated separately and never added twice here.
    function decorateSeasonCards(st, myId, myR, oppId, opR, meRow, side) {
      var board=flow.seasonRanks(st);
      if(!board)return;
      var bundle=seasonBundle(st);
      var league=bundle?bundle.league:st.player.abroad?(D.abroad||{})[st.player.abroad.league]:D.league;
      if(!league)return;
      var stats={bat:new Map(board.bat.map(function(r){return [r.id,r.stats];})),
        pit:new Map(board.pit.map(function(r){return [r.id,r.stats];}))};
      function clean(raw,isP){
        return isP?C.records.pitBlock(raw||{}):C.records.batBlock(raw||{});
      }
      function norm(n){return String(n||'').replace(/^'?\d{2,4}\s*/,'').replace(/\s*\([^)]*\)\s*$/,'').trim();}
      function annotate(roster,team){
        var pool=league.players.filter(function(p){return p.club===team;});
        function put(row,isP) {
          var candidates=pool.filter(function(p){
            return !!p.isP===isP&&row.dbId&&(p.dbId===row.dbId||p.rankCardKey===row.dbId||'career-season:'+p.id===row.dbId);
          });
          if(candidates.length!==1) candidates=pool.filter(function(p){return !!p.isP===isP&&norm(p.name)===norm(row.name);});
          // Do not join homonyms or fallback synthetic players by an arbitrary guess.
          if(candidates.length!==1)return;
          row.careerSeasonStats=clean(stats[isP?'pit':'bat'].get(candidates[0].id),isP);
        }
        roster.lineup.concat(roster.bench).forEach(function(p){put(p,false);});
        roster.pitchers.forEach(function(p){put(p,true);});
      }
      annotate(myR,myId);annotate(opR,oppId);
      meRow.careerSeasonStats=clean(stats[side==='P'?'pit':'bat'].get('me'),side==='P');
    }
    function historyRng(st, ev, part) {
      var s = st.season || st.hs || {}, p = st.player;
      return C.rng.createRng(['event-history',part||'scene',s.seed,s.no,s.day,s.idx,p.teamId,ev&&ev.id].join('|'));
    }
    var play = UI.realPlay.create({ host: HOST, clubs: clubs, parkIds: D.parkIds, homePool: D.usHome.ids, lookRow: UI.realArt.lookRow, base: UI.play, extra: extra, oppOf: flow.psOpponent, fixtureOf: flow.eventFixture,
      seasonClubs:seasonClubs, seasonRoster:seasonRoster, decorateSeasonCards:decorateSeasonCards, historyRng: historyRng, history: function (x) {
        var park = typeof PARK !== 'undefined' && PARK && typeof parkRealAt === 'function' ? PARK : null;
        if (park) { var at = [-45,-22.5,0,22.5,45].map(function (th) { return parkRealAt(park,th); });
          var tall = at.some(function (v) { return v.h > 15; });
          ENGINE_REAL.enginePark({ walls: tall ? at.map(function (v) { return v.h; }) : null, dims: { lf:at[0].d,lcf:at[1].d,cf:at[2].d,rcf:at[3].d,rf:at[4].d }, wall: Math.max.apply(null,at.map(function (v) { return v.h; })) }); }
        return (seasonBundle(x.state)?.engine||engine).eventHistory(historyRng(x.state,x.event,'play'), x.teams, x);
      } });
    // Read snapshots for news without creating/evicting live season engines.
    function newsSnapshots(st, year) {
      var today=flow.yearOf(st), seed=st.timelineSeed||st.cid;
      if(!Number.isInteger(today)||!Number.isInteger(year)||year<2008||year>today)return null;
      function roster(y) {
        if(y<2008)return null;
        if(y<=2026)return D.kbo.years[y];
        var cached=seasonCache.get(y+'|'+seed);
        return cached?cached.league:C.timeline.future(D.kbo.years[2026],y,seed,D.kbo.rookies,D.kbo.future);
      }
      return {current:roster(year),previous:roster(year-1)};
    }
    app = UI.app.mount(root, { core: C, adapter: adapter, tuning: D.tuning, events: D.events, flow: flow, storage: storage, version: versionText(), cloudNote: LEGENDS.note, art: art, play: play, traits: TRAITS, savePrompt: true, v10: true, leagueNames: { kbo: 'KBO', jp: 'NPB', us: 'MLB' },
      newsSnapshots: newsSnapshots, playerHistoryIdentity:historyIdentity, playerHistoryNames:historyNames, rankAdvanced:engine.rankAdvanced, actualPlayerHistory:D.history,
      nativeSkillDesc: function(n){return TDESC(n);},
      nativeSkillIcon: function(size){return TRAITS.icon('슈퍼스타',size);},
      perkHomePark: function (s) {
        var id=flow.myTeam(s), club=(seasonClubs(s)||clubs).find(function(c){return c.id===id;});
        return UI.realPlay.homePark(club,s.player,D.parkIds,D.usHome.ids);
      },
      perkParks: function (s) {
        var ids=Object.keys(D.parkIds).map(function(k){return D.parkIds[k];}).concat(D.usHome.ids);
        ((s&&seasonClubs(s))||[]).forEach(function(c){if(c.parkId)ids.push(c.parkId);});   // 이전한 홈구장
        return typeof window.nineCareerPropertyParks==='function' ? window.nineCareerPropertyParks(ids) : [];
      },
      defenseUniforms: function (st) {
        var sc=seasonClubs(st), poolClubs=sc||clubs;
        var mine=poolClubs.find(function(c){return c.id===flow.myTeam(st);});
        if(!mine)return {field:standardKit('','','home','#1d3557'),bat:{...standardKit('','','away','#a22b39'),jersey:'#ac3644',sleeve:'#ac3644'}};
        var event=flow.eventFixture(st), road=event?.away===mine.id;
        var oppId=event?.opponent||flow.psOpponent(st), rival=poolClubs.find(function(c){return c.id===oppId;});
        var peers=poolClubs.filter(function(c){return c.id!==mine.id&&c.lg===mine.lg;});
        if(!rival&&peers.length)rival=peers[Math.max(0,(Number(st.season?.evIdx)||0))%peers.length];
        var pl=st.player, own={name:pl.name,team:mine.name,hand:pl.throws,pos:pl.position,
          heightBand:pl.heightBand,buildBand:pl.buildBand,look:UI.realArt.traitsOf(pl.look)};
        function native(club) { return club && (sc ? seasonRoster(st,club.id) : HOST.roster(club.key || club.short)); }
        var fieldR=native(mine), batR=native(rival);
        var models=sc&&(!fieldR||!batR) ? null : window.n9DefenseModels?.(mine.key||mine.short,rival?.key||rival?.short,own,sc?{field:fieldR,bat:batR}:null);
        var history = null;
        var simulTeams = (road ? [fieldR,batR] : [batR,fieldR]).map(function (raw, i) {
          if (!raw || raw.lineup.length !== 9 || !raw.pitchers.length) return null;
          var pitchers=raw.pitchers.map(function (p,j) { return Object.assign({},p,{id:i+'p'+j}); });
          return { lineup:raw.lineup.map(function (b,j) { return Object.assign({},b,{id:i+'b'+j}); }),pitcher:pitchers[0],bullpen:pitchers.slice(1) };
        });
        if (simulTeams.every(Boolean)) {
          var h0=(seasonBundle(st)?.engine||engine).eventHistory(historyRng(st,null,'defense'),simulTeams,{ inning:9, half:road?1:0,mine:road?0:1,side:'D',outs:0,bases:[false,false,false] });
          history=h0&&h0.frames;
        }
        return {models:models,history:history,field:standardKit(mine.name,mine.key||mine.short,road?'away':'home','#1d3557'),
          bat:standardKit(rival?.name,rival?.key||rival?.short,road?'home':'away','#a22b39'),
          fieldAway:road, home:road?rival?.name:mine.name, away:road?mine.name:rival?.name};
      },
      defenseVenue: function (st) {
        var match=flow.eventFixture(st), home=match?.home||flow.myTeam(st);
        return UI.realPlay.homePark((seasonClubs(st)||clubs).find(function(c){return c.id===home;}),st.player,D.parkIds,match?[]:D.usHome.ids);
      },
      defensePractice: function () { return (/\/versions\//.test(location.pathname)?'../':'./')+(typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches?'defense-preview/career/mobile/':'defense-preview/career/'); },
      forms: function () { try { return typeof window.careerFormList === 'function' ? window.careerFormList() : []; } catch (e) { return []; } } });   // 고유 폼 커스터마이징(본게임 data/forms.json)
    window.CareerReal.play = play;
    window.CareerReal.adapter = adapter;
    window.CareerReal.flow = flow;
    window.CareerReal.historyNames = historyNames;
    window.CareerReal.rankAdvanced = engine.rankAdvanced;
    window.CareerReal.app = app;
    root.setAttribute('data-ready', 'ok');
  }
  function open() {
    if (!host) {
      host = document.createElement('div');
      host.id = 'careerHost';
      host.setAttribute('style', 'position:fixed;left:0;top:0;right:0;bottom:var(--sn-android-nav-bottom, 0px);z-index:9500;overflow-y:auto;-webkit-overflow-scrolling:touch');
      var sr = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
      var style = document.createElement('style');
      style.textContent = CSS;
      sr.appendChild(style);
      var shell = document.createElement('div');
      shell.className = 'career-shell';
      var bar = document.createElement('div');
      bar.className = 'career-bar';
      var back = document.createElement('button');
      back.className = 'btn gray';
      back.setAttribute('type', 'button');
      back.setAttribute('data-act', 'career-exit');
      back.textContent = '← 시작 화면';
      back.addEventListener('click', close);
      var title = document.createElement('b');
      title.textContent = '선수키우기 모드';
      bar.appendChild(back);
      bar.appendChild(title);
      var main = document.createElement('main');
      main.className = 'career-app';
      shell.appendChild(bar);
      shell.appendChild(main);
      sr.appendChild(shell);
      document.body.appendChild(host);
      window.CareerReal.shell = shell;
    }
    syncTheme();
    if (mounted && window.CareerReal.play && window.CareerReal.play.active()) { host.style.display = 'none'; return host; }
    host.style.display = 'block';
    if (!mounted) {
      mounted = true;
      try { build(window.CareerReal.shell); } catch (e) {
        var p = document.createElement('p');
        p.textContent = '선수키우기를 불러오지 못했어요: ' + (e && e.message || e);
        var r = window.CareerReal.shell.querySelector('.career-app');
        r.appendChild(p);
        r.setAttribute('data-ready', 'error');
      }
    }
    return host;
  }
  function close() { if (host) host.style.display = 'none'; }
  // 본게임 테마(html data-theme)를 화면 호스트에 옮긴다. 설정에서 테마를 바꾸면 바로 따라간다.
  var themeWatch = null;
  function syncTheme() {
    var de = document.documentElement;
    if (!host || !host.setAttribute || !de || !de.getAttribute) return;
    var t = de.getAttribute('data-theme');
    host.setAttribute('data-theme', /^(classic|v4|mc|night|excel)$/.test(t || '') ? t : 'v4');
    if (!themeWatch && typeof MutationObserver === 'function') {
      themeWatch = new MutationObserver(syncTheme);
      themeWatch.observe(de, { attributes: true, attributeFilter: ['data-theme'] });
    }
  }
  // 역대 선수(명예의 전당 포함)·시즌별 기록 계정 저장. 본게임(index.html)이 구글 로그인 때 setUid·merge·pack을 부른다.
  //  이 기기: 게스트는 LEG, 로그인 계정은 LEG@uid. 계정 문서에는 누적 기록실(careerZ) 안의 grow = { list, rec: { cid: 문자열 } }로 함께 저장된다.
  var LEGENDS = (function () {
    var LEG = 'dny-career:career:legends', UID_RE = /^[A-Za-z0-9_-]{1,128}$/, CID_RE = /^[a-z0-9-]{1,32}$/;
    var uid = null, ready = false, RANK_KEEP = DATA.tuning.legacy.maxRankBooks, RANK_CLOUD = DATA.tuning.legacy.cloudRankBooks;
    function raw() { try { return window.localStorage; } catch (e) { return null; } }
    function base(u) { return u ? LEG + '@' + u : LEG; }
    function mapKey(k) { return uid && typeof k === 'string' && k.indexOf(LEG) === 0 ? base(uid) + k.slice(LEG.length) : k; }
    function touched(k) { if (typeof k === 'string' && k.indexOf(LEG) === 0 && uid && typeof window.careerLegendsChanged === 'function') { try { window.careerLegendsChanged(); } catch (e) { } } }
    function validDeleted(v){return [...new Set((Array.isArray(v)?v:[]).filter(function(c){return typeof c==='string'&&CID_RE.test(c);} ))].slice(-1024);}
    function goneKey(u){return base(u)+':deleted';}
    function goneRead(r,u){try{return validDeleted(JSON.parse(r.getItem(goneKey(u))||'[]'));}catch(e){return [];}}
    function goneWrite(r,u,list){r.setItem(goneKey(u),JSON.stringify(validDeleted(list)));}
    function store(r) {
      if (!r) return null;
      return {
        getItem: function (k) { return r.getItem(mapKey(k)); },
        setItem: function (k, v) { r.setItem(mapKey(k), v); touched(k); },
        removeItem: function (k) { r.removeItem(mapKey(k)); touched(k); },
        isLegendDeleted: function (c) { return goneRead(r,uid).includes(c); },
        markLegendDeleted: function (c) {
          if(typeof c!=='string'||!CID_RE.test(c))return;
          var gone=goneRead(r,uid);
          if(!gone.includes(c)){gone.push(c);goneWrite(r,uid,gone);}
          touched(LEG);
        }
      };
    }
    function parse(str) {
      if (typeof str !== 'string' || !str) return null;
      try { var r = window.CareerCore.save.parse(str, DATA.tuning); return r.ok ? r.value : null; } catch (e) { return null; }
    }
    function listOf(str) { var v = parse(str); return v && Array.isArray(v.list) ? v.list.filter(function (x) { return x && typeof x === 'object'; }) : []; }
    function sig(x) { return typeof x.cid === 'string' && CID_RE.test(x.cid) ? 'c:' + x.cid : 'j:' + JSON.stringify(x); }
    function local(u) {
      var r = raw(), list = r ? listOf(r.getItem(base(u))) : [], rec = {}, rank = {};
      list.forEach(function (x) { if (typeof x.cid === 'string' && CID_RE.test(x.cid)) { var t = r.getItem(base(u) + ':rec:' + x.cid); if (t && parse(t)) rec[x.cid] = t; var k = r.getItem(base(u) + ':rank:' + x.cid); if (k && parse(k)) rank[x.cid] = k; } });
      return { list: list, rec: rec, rank: rank, deleted:r?goneRead(r,u):[] };
    }
    function fromRemote(g) {
      var out = { list: [], rec: {}, rank: {}, deleted:[] };
      if (!g || typeof g !== 'object') return out;
      out.list = listOf(g.list);out.deleted=validDeleted(g.deleted);
      if (g.rec && typeof g.rec === 'object') Object.keys(g.rec).forEach(function (c) { if (CID_RE.test(c) && typeof g.rec[c] === 'string' && parse(g.rec[c])) out.rec[c] = g.rec[c]; });
      if (g.rank && typeof g.rank === 'object') Object.keys(g.rank).slice(0, RANK_KEEP).forEach(function (c) { if (CID_RE.test(c) && typeof g.rank[c] === 'string' && parse(g.rank[c])) out.rank[c] = g.rank[c]; });
      return out;
    }
    // 계정 기록 + 이 기기의 계정 기록 + 게스트 기록을 합친다(같은 선수는 한 번). 게스트에서 새로 옮긴 선수 수를 돌려준다.
    function merge(u, remote) {
      var r = raw();
      if (!r || !UID_RE.test(u || '')) return 0;
      var parts = [fromRemote(remote), local(u), local(null)], seen = {}, list = [], rec = {}, rank = {}, moved = 0;
      var gone=validDeleted(parts.flatMap(function(pt){return pt.deleted||[]})),blocked=new Set(gone);
      if(gone.length)goneWrite(r,u,gone);
      gone.forEach(function(c){r.removeItem(base(u)+':rec:'+c);r.removeItem(base(u)+':rank:'+c);});
      parts.forEach(function (pt, i) {
        pt.list.forEach(function (x) { var k = sig(x); if(blocked.has(x.cid))return; if(seen[k]!=null){var at=seen[k]; var P=window.CareerCore.perks;if(P&&(list[at].perks||x.perks))list[at]=Object.assign({},list[at],{perks:P.merge(list[at].perks,x.perks)});return;} seen[k]=list.length; list.push(x); if (i === 2) moved++; });
        Object.keys(pt.rec).forEach(function (c) { rec[c] = pt.rec[c]; });   // 나중(이 기기) 것이 이긴다
        Object.keys(pt.rank).forEach(function (c) { rank[c] = pt.rank[c]; });
      });
      list = list.slice(-DATA.tuning.legacy.maxLegends);
      if (!list.length&&!gone.length) return 0;
      r.setItem(base(u), window.CareerCore.save.serialize({ v: 2, list: list }, DATA.tuning));
      list.forEach(function (x) { if (typeof x.cid === 'string' && rec[x.cid]) r.setItem(base(u) + ':rec:' + x.cid, rec[x.cid]); });
      // 순위표는 크다: 최근 선수부터 정한 수만큼만 두고, 저장 공간이 모자라면 거기서 멈춘다(다른 기록 합치기는 그대로)
      var ranked = list.map(function (x) { return x.cid; }).filter(function (c) { return typeof c === 'string' && rank[c]; });
      ranked.slice(0, -RANK_KEEP).forEach(function (c) { r.removeItem(base(u) + ':rank:' + c); });
      try { ranked.slice(-RANK_KEEP).reverse().forEach(function (c) { r.setItem(base(u) + ':rank:' + c, rank[c]); }); } catch (e) { }
      return moved;
    }
    // 계정에 올릴 묶음. maxRecs: 시즌별 기록을 남길 최근 선수 수, maxRanks: 순위표를 함께 올릴 최근 선수 수(용량이 넘치면 줄인다)
    function pack(u, maxRecs, maxRanks) {
      var r = raw();
      if(!r||!UID_RE.test(u||''))return null;
      var s=r.getItem(base(u)),removed=goneRead(r,u);
      if(!s&&!removed.length)return null;
      if(!s)s=window.CareerCore.save.serialize({v:2,list:[]},DATA.tuning);
      var cids = listOf(s).map(function (x) { return x.cid; }).filter(function (c) { return typeof c === 'string' && CID_RE.test(c); });
      var rec = {}, n = maxRecs == null ? cids.length : Math.max(0, maxRecs | 0);
      cids.slice(cids.length - n).forEach(function (c) { if (n > 0) { var t = r.getItem(base(u) + ':rec:' + c); if (t) rec[c] = t; } });
      var packed={list:s,rec:rec},rank={},left=maxRanks==null?RANK_CLOUD:Math.max(0,maxRanks|0);
      for(var i=cids.length-1;i>=0&&left>0;i--){var k=r.getItem(base(u)+':rank:'+cids[i]);if(k){rank[cids[i]]=k;left--;}}
      if(Object.keys(rank).length)packed.rank=rank;if(removed.length)packed.deleted=removed;return packed;
    }
    // 게스트 기록은 계정으로 옮긴 뒤 비운다(백업 하나 남김)
    function clearGuest() {
      var r = raw(), s = r && r.getItem(LEG);
      if (!s) return;
      r.setItem(LEG + '_bak', s);
      listOf(s).forEach(function (x) { if (typeof x.cid === 'string' && CID_RE.test(x.cid)) { r.removeItem(LEG + ':rec:' + x.cid); r.removeItem(LEG + ':rank:' + x.cid); } });
      r.removeItem(LEG);
    }
    function refresh() { try { if (app && app.render) app.render(); } catch (e) { } }
    return {
      store: store, merge: merge, pack: pack, clearGuest: clearGuest, refresh: refresh,
      setUid: function (u) { uid = u && UID_RE.test(u) ? u : null; ready = false; refresh(); },
      setReady: function (v) { ready = !!v; refresh(); },
      count: function (u) { var r = raw(); return r ? listOf(r.getItem(base(u))).length : 0; },
      note: function () { return uid ? (ready ? '☁ 구글 계정에 저장돼요. 다른 기기에서 로그인해도 이어져요.' : '☁ 계정 기록을 불러오는 중이에요.') : '📱 이 기기에만 저장돼요. 구글 로그인하면 계정으로 옮겨져요.'; }
    };
  })();
  window.CareerReal = { open: open, close: close, season: DATA.league.season, legends: LEGENDS };
  try { if (typeof window.careerLegendsLate === 'function') window.careerLegendsLate(); } catch (e) { }
"""


def build_bundle():
    parts = ['/* 시그니처 나인 선수키우기 모드 묶음 — 자동 생성(tools/build_career_real.py). 직접 고치지 말고 career/ 를 고친 뒤 다시 빌드한다. */',
             '(function () {',
             'if (window.CareerReal) return;']
    parts.append(read('career/core/stat-profile.js').rstrip())
    parts.append(read('career/core/match-news.js').rstrip())
    for name in (*CORE, 'perks', 'stocks', 'timeline', 'news', 'player-history'):
        parts.append(BA.js_for_script(patched('career/core/%s.js' % name), name).rstrip() + ';')
    # Vendored fflate (MIT): bounded history-packet compression, isolated from game globals.
    ff = read('engine/vendor/addons/libs/fflate.module.js')
    ff = re.sub(r"^export \{[^\n]+\n", "", ff, flags=re.M)
    ff = re.sub(r"^export\s+", "", ff, flags=re.M)
    parts.append('(function(){\n'+ff+'\nwindow.CareerCore.playerHistory.configure({encode:strToU8,decode:strFromU8,deflate:deflateSync,inflate:function(data,limit){return inflateSync(data,{out:new Uint8Array(limit)});}});})();')
    parts.append('var ENGINE_REAL = ' + BA.js_for_script(alias_engine.engine_source(), 'engine-real') + ';')
    parts.append(BA.js_for_script(read('signature-sports/app/reaction-stickers.js'), 'reaction-stickers').rstrip() + ';')
    for rel in ('career/engine/sim.js', 'career/adapters/alias.js', 'career/adapters/real.js', 'career/ui/flow.js',
                'career/ui/art.js', 'career/ui/play.js', 'career/ui/real-art.js', 'career/ui/hall-relief.js', 'career/ui/real-play.js', 'career/ui/profile.js', 'career/ui/app.js'):
        parts.append(BA.js_for_script(patched(rel), rel).rstrip() + ';')
    ab, ab_parks, us_pool = abroad()
    park_ids = {'c%02d' % (i + 1): CLUBS[t][3] for i, t in enumerate(CLUBS)}
    park_ids.update(ab_parks)
    base = league()
    kbo = build_career_kbo.make(json.loads(read('data/player-db.json')),base,parks(),park_ids,strip_name,player_row,json.loads(read('career/data/kbo-draft-2027.json')))
    data = {
        'kbo': kbo,
        'history': json.loads(read('career/data/kbo-player-history.json')),
        'tuning': json.loads(read('career/data/tuning.json')),
        'events': json.loads(read('career/data/events.json')),
        'skills': BA.alias_skills(),
        'league': base,
        'abroad': ab,
        'parkIds': park_ids,
        'usHome': us_pool,
        'kboHomes': kbo_homes(parks()),
        'stocks': json.loads(read('career/data/stocks.json')),
    }
    parts.append('var DATA = ' + json_js(data) + ';')
    property_css = '.listing-heading{display:grid;grid-template-columns:96px minmax(0,1fr);gap:12px;align-items:center}.listing-thumb{height:85px;position:relative;overflow:hidden;border-radius:8px;background:linear-gradient(#8fa8aa 0 66%,#748177 66% 100%)}.listing-thumb:before{content:"";position:absolute;width:52px;height:35px;left:23px;bottom:13px;background:#b7a693;border:1px solid #716a61;box-shadow:10px 5px 0 -3px #6e7770}.listing-thumb:after{content:"";position:absolute;width:62px;height:26px;left:18px;bottom:45px;clip-path:polygon(50% 0,100% 100%,0 100%);background:#5f5955}.listing-tower:before{width:37px;height:58px;left:30px;background:repeating-linear-gradient(90deg,#718389 0 6px,#b2bdb9 7px 11px);box-shadow:none}.listing-tower:after{display:none}.listing-info h3,.listing-info p{margin:0 0 3px}.listing-tag{color:#a3bec6;font-size:11px}.listing-price{font-family:system-ui,sans-serif;color:#ffe39a;font-size:17px}.listing-title{margin-top:14px}.listing-details{margin:8px 0 2px}.listing-toggle{font-size:13px}.listing-card select{color:var(--k-fg);background:var(--k-input);min-height:37px;padding:5px 7px;border:1px solid var(--k-line);border-radius:6px}.listing-card select option{color:#f8fafc;background:#192632}'
    stock_css = '.stk-tabs,.stk-seg,.stk-quick{display:flex;gap:6px;margin:6px 0}.stk-tabs .btn,.stk-seg .btn,.stk-quick .btn{flex:1;min-width:0;padding:6px 4px;font-size:13px}.stk-top .stk-big,.stk-head .stk-big{display:block;font-family:system-ui,sans-serif;font-size:26px;font-weight:700;margin:2px 0}.stk-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 12px;margin-top:8px}.stk-grid div{display:flex;flex-direction:column;gap:1px}.stk-grid b{font-family:system-ui,sans-serif;font-size:14px}.stk-up,.stk-chg.stk-up{color:#ff5a5f}.stk-down,.stk-chg.stk-down{color:#4d8dff}.stk-list{padding:4px 8px}.stk-row{display:flex;width:100%;justify-content:space-between;align-items:center;gap:8px;padding:10px 4px;background:none;border:0;border-bottom:1px solid var(--k-line);color:inherit;text-align:left;font:inherit}.stk-row:last-child{border-bottom:0}.stk-name,.stk-px{display:flex;flex-direction:column;min-width:0}.stk-name small,.stk-px small{font-size:11px;opacity:.85}.stk-px{text-align:right;font-family:system-ui,sans-serif}.stk-name strong{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.stk-chart{width:100%;height:auto;display:block;margin-top:8px}.stk-axis{display:flex;justify-content:space-between;font-size:11px;opacity:.8}.stk-step{display:flex;align-items:center;gap:6px;margin:6px 0}.stk-step input{width:110px;text-align:center;color:var(--k-fg);background:var(--k-input);border:1px solid var(--k-line);border-radius:6px;padding:6px}.btn.stk-buy{background:#e0464b;color:#fff;border-color:#8c1d21}.btn.stk-sell{background:#2f6fe0;color:#fff;border-color:#163d86}.stk-order .btn.stk-buy,.stk-order .btn.stk-sell{width:100%}'
    hall_css = ".legacy-menu .btn{flex:1 1 40%}.asset-back{margin:0 0 6px}" + read('career/ui/hall.css') + ".legend-stocks{margin:6px 0 0}.legend-stocks summary{cursor:pointer;padding:4px 0}.legend-stocks summary b{font-weight:700}.legend-stock-table td:first-child{text-align:left;white-space:nowrap}"
    parts.append('var CSS = ' + json_js(shadow_css()+property_css+stock_css+hall_css+read('assets/pitch-grade-chips.css')) + ';')
    first_theme = json.dumps(read('career/ui/real-first-theme.css'), ensure_ascii=False)
    parts.append(OPEN.strip('\n').replace('style.textContent = CSS;', 'style.textContent = CSS + ' + first_theme + ';'))
    parts.append('})();')
    return '\n'.join(parts) + '\n'


def main():
    text = build_bundle()
    if '--check' in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding='utf-8') != text:
            sys.exit('assets/career.js 가 빌드 결과와 다릅니다')
        print('assets/career.js 일치')
        return
    OUT.write_text(text, encoding='utf-8', newline='\n')
    print('assets/career.js 빌드 (%d바이트)' % len(text.encode('utf-8')))


if __name__ == '__main__':
    main()

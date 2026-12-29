"""Derive career year rosters from the existing game DB without changing global cards."""
import collections
import json
import re
from pathlib import Path

FRANCHISE = {'SK':'SSG', '우리':'키움', '히어로즈':'키움', '넥센':'키움'}
HISTORIC_NAMES = {'SK':'SK 와이번스', '우리':'우리 히어로즈', '히어로즈':'히어로즈', '넥센':'넥센 히어로즈'}
BOARD = {'포수':'C','1루수':'1B','2루수':'2B','3루수':'3B','유격수':'SS','좌익수':'LF',
         '중견수':'CF','우익수':'RF','지명타자':'DH'}
FIXED = (
    ('구자욱','삼성','SSG',False), ('박시후','SSG','삼성',True),
    ('홍창기','LG','KIA',False), ('박민','KIA','LG',False),
    ('박동원','LG','두산',False), ('배정대','KT','두산',False),
    ('김기연','두산','KT',False), ('김호령','KIA','키움',False),
    ('고종욱','KIA','키움',False), ('함덕주','LG','키움',True),
)

# 2026 annual cards record players who appeared at *any* point in the season.
# A season-end foreign-registration ledger is separate from the historical cards.
# Exact team + registered card name + role, not a surname/nationality heuristic.
# (name, is_pitcher, quota, status, first_year_of_current_club_stint)
FOREIGN_2026 = {
    '삼성': [('페덱',True,'ordinary','active',2026), ('후라도',True,'ordinary','active',2025),
           ('디아즈',False,'ordinary','active',2024), ('사토시',True,'asia','active',2026),
           ('오러클린',True,'ordinary','temporaryExpired',2026), ('보스',True,'ordinary','temporaryExpired',2026),
           ('미야지',True,'asia','priorRelease',2026)],
    'KT': [('로건',True,'ordinary','active',2026), ('대니엘',True,'ordinary','active',2026),
           ('힐리어드',False,'ordinary','active',2026), ('스기모토',True,'asia','active',2026),
           ('보쉴리',True,'ordinary','priorRelease',2026), ('사우어',True,'ordinary','priorRelease',2026)],
    'KIA': [('네일',True,'ordinary','active',2024), ('올러',True,'ordinary','active',2024),
            ('카스트로',False,'ordinary','active',2026), ('시라카와',True,'asia','active',2026),
            ('아데를린',False,'ordinary','temporaryExpired',2026), ('데일',False,'asia','priorRelease',2026)],
    'LG': [('톨허스트',True,'ordinary','active',2025), ('카라스코',True,'ordinary','active',2026),
           ('오스틴',False,'ordinary','active',2023), ('케네디',True,'asia','active',2026),
           ('치리노스',True,'ordinary','priorRelease',2025), ('웰스',True,'asia','priorRelease',2026)],
    '두산': [('잭로그',True,'ordinary','active',2025), ('벤자민',True,'ordinary','active',2026),
           ('세베리노',False,'ordinary','active',2026), ('타카다',True,'asia','active',2026),
           ('카메론',False,'ordinary','priorRelease',2026), ('타무라',True,'asia','priorRelease',2026)],
    'SSG': [('아빌라',True,'ordinary','active',2026), ('해치',True,'ordinary','active',2026),
            ('에레디아',False,'ordinary','active',2023), ('타케다',True,'asia','active',2026),
            ('화이트',True,'ordinary','priorRelease',2025), ('베니지아노',True,'ordinary','priorRelease',2026),
            ('마드리스',False,'ordinary','temporaryExpired',2026)],
    '롯데': [('로드리게스',True,'ordinary','active',2026), ('비슬리',True,'ordinary','active',2026),
           ('레이예스',False,'ordinary','active',2024), ('이이무라',True,'asia','active',2026)],
    'NC': [('라일리',True,'ordinary','active',2025), ('테일러',True,'ordinary','active',2026),
           ('블레인',False,'ordinary','active',2026), ('토다',True,'asia','active',2026)],
    # Zimmermann was signed after Hernandez was released but is absent from the
    # game's 2026 card pool. Leave that opening slot for a fictional signing.
    '한화': [('화이트',True,'ordinary','active',2026), ('페라자',False,'ordinary','active',2026),
           ('왕옌청',True,'asia','active',2026), ('에르난데스',True,'ordinary','priorRelease',2026),
           ('쿠싱',True,'ordinary','temporaryExpired',2026)],
    '키움': [('알칸타라',True,'ordinary','active',2025), ('데이비슨',False,'ordinary','active',2026),
           ('히우라',False,'ordinary','active',2026), ('유토',True,'asia','active',2026),
           ('로젠버그',True,'ordinary','temporaryExpired',2026)],
}
FOREIGN_BY_CARD = {(team,name,is_p): (quota,status,since)
                   for team, rows in FOREIGN_2026.items()
                   for name,is_p,quota,status,since in rows}

def calendar_games(year):
    return 126 if year == 2008 else 133 if year <= 2012 else 128 if year <= 2014 else 144

def make(db, current, parks, park_ids, strip_name, player_row, draft):
    # Exact stable card ID from the existing DB; no name-only birth-year matching.
    # This leaves historical cards and the normal game roster untouched.
    age_path = Path(__file__).resolve().parents[1] / 'career/data/kbo-birthyears-2026.json'
    age_doc = json.loads(age_path.read_text(encoding='utf-8'))
    if age_doc.get('schema') != 'sig-kbo-career-birthyears-v1' or age_doc.get('baseYear') != 2026:
        raise ValueError('Invalid KBO birth-year data schema')
    birth_by_card = age_doc['byCard']

    def apply_base_age(out, raw, official):
        known = birth_by_card.get(raw.get('dbId'))
        if known:
            birth = known.get('birthYear')
            kid = known.get('playerId')
            if type(birth) != int or not 1976 <= birth <= 2010 or not isinstance(kid,str) or not kid.isdigit():
                raise ValueError('Invalid birth-year row: ' + str(raw.get('dbId')))
            # Keep existing career roster IDs stable for resume; the verified
            # official ID is a separate provenance field.
            out.update(birthYear=birth, age=2026-birth, ageSource='kbo-profile',
                       officialPlayerId=kid)
        else:
            # No biographical claim when a future data update has no verified birth year.
            out.update(age=min(43,20 + 2026 - first_by_id[official]) if official in first_by_id else 28,
                       ageSource='estimated-career')
        return out

    years = {}
    base_clubs = {c['short']: c for c in current['clubs']}
    year_teams = {}
    for key, meta in db['teams'].items():
        y = meta.get('season')
        if type(y) != int or not 2008 <= y <= 2026:
            continue
        short = key.removeprefix(f'{y} ')
        if (y != 2026 and key == short) or (y == 2026 and key != short):
            continue
        if FRANCHISE.get(short,short) in base_clubs:
            year_teams[key] = (y,short)

    def plain(p):
        return strip_name(p['name'])

    name_keys = collections.defaultdict(set)
    first_by_id = {}
    raw_by_team = collections.defaultdict(list)
    def numeric_id(p):
        # Official KBO IDs distinguish two different 2026 pitchers with the
        # same registration name (Mitch White / Owen White).
        white_id = {('SSG', '화이트', True): '55855',
                    ('한화', '화이트', True): '56724'}
        override = white_id.get((p.get('team'),plain(p),p['isP']))
        if override and year_teams.get(p.get('team'), (0,))[0] == 2026:
            return override
        val = str(p.get('playerId') or '')
        if not val.isdigit():
            try:
                val = str(json.loads(p.get('dbId','[]'))[1])
            except (ValueError, IndexError, TypeError):
                val = ''
        return val if val.isdigit() else None

    for p in db['players']:
        rec = year_teams.get(p.get('team'))
        if not rec:
            continue
        y, short = rec
        raw_by_team[p['team']].append(p)
        n = numeric_id(p)
        if n:
            name_keys[(plain(p),p['isP'])].add(n)
            first_by_id[n] = min(y,first_by_id.get(n,y))

    def identity(p):
        cand = name_keys[(plain(p),p['isP'])]
        n = numeric_id(p) or (next(iter(cand)) if len(cand) == 1 else None)
        role = 'p' if p['isP'] else 'b'
        return (f'k{n}-{role}' if n else f'kn:{plain(p)}:{p["team"] if len(cand)>1 else ""}:{role}'), n

    def player(p, cid):
        y = year_teams[p['team']][0]
        k, official = identity(p)
        out = player_row(p,k,cid)
        out.update(displayName=p['name'], games=max(0,int(p.get('games') or 0)),
                   regPos=p.get('regPos') or '', sourceTeam=p['team'])
        if not p['isP']:
            actual = p.get('pos') or BOARD.get(out['regPos'])
            if actual:
                out['pos'] = actual
            if isinstance(p.get('nat'),list):
                out['nat'] = p['nat']
        for fld in ('dbId','dbTraits','dbTraitsExact','veloAvg','veloModel','ratingCurve','avg','hr','era','verified'):
            if fld in p:
                out[fld] = p[fld]
        if official:
            out['playerId'] = official
        if y == 2026:
            apply_base_age(out,p,official)
            foreign = FOREIGN_BY_CARD.get((p['team'],plain(p),p['isP']))
            if foreign:
                quota,status,since = foreign
                out.update(foreignCategory=quota,foreignStatus=status,foreignStartYear=since)

        return out

    for y in range(2008,2027):
        yr_clubs, choices = [], collections.defaultdict(list)
        for key,(year,short) in year_teams.items():
            if year != y: continue
            modern = FRANCHISE.get(short,short)
            c = base_clubs[modern]
            # Use the existing franchise park model if no historical park exists.
            # This chooses a game venue; it does not claim a historical stadium reconstruction.
            park_id = park_ids[c['id']]
            yr_clubs.append({**c,'name':HISTORIC_NAMES.get(short,c['name']),'short':short,
                             'key':key,'parkId':park_id,'park':parks[park_id]})
            for q in raw_by_team[key]:
                row = player(q,c['id'])
                choices[row['id']].append(row)
        yr_clubs.sort(key=lambda c:c['id'])
        count = 8 if y <= 2012 else 9 if y <= 2014 else 10
        assert len(yr_clubs)==count, (y, [c['short'] for c in yr_clubs])
        # Midseason transfer: one identity per season, prefer the club where they appeared most.
        players = [max(s,key=lambda p:(p['games'],-p['order'],p['club'])) for s in choices.values()]
        for c in yr_clubs:
            group = [p for p in players if p['club']==c['id']]
            assert sum(not p['isP'] for p in group)>=10 and sum(p['isP'] for p in group)>=5, (y,c['short'],len(group))
        years[y] = {'schema':'sig-alias-league','version':1,'season':y,'clubs':yr_clubs,'players':players}

    players_26 = years[2026]['players']
    # Card presence by stable identity is a lower-bound appearance-season proxy,
    # not the KBO's official 145-day service record. Future engine increments it
    # only for modeled active seasons; old historical cards themselves stay intact.
    seasons_by_player = collections.defaultdict(list)
    for sy, yr in years.items():
        for row in yr['players']:
            if row.get('games', 0) > 0:
                seasons_by_player[row['id']].append(sy)
    for row in players_26:
        if not row.get('foreignCategory'):
            observed = seasons_by_player.get(row['id'], [])
            row['enteredYear'] = min(observed) if observed else 2026
            row['serviceSeasons'] = len(observed)
            row['serviceSource'] = 'estimated-card-appearances'
    # Stale card IDs or ambiguous identities should stop the release build rather
    # than silently making a foreign player exempt from the quota.
    detected = {(p['sourceTeam'],p['name'],p['isP']) for p in players_26 if p.get('foreignCategory')}
    assert detected == set(FOREIGN_BY_CARD), ('2026 foreign ledger mismatch',
              sorted(set(FOREIGN_BY_CARD)-detected), sorted(detected-set(FOREIGN_BY_CARD)))

    def find_source(name,is_p,team=None):
        pool = [q for key,rows in raw_by_team.items() for q in rows
                if q['isP']==is_p and plain(q)==name and
                (not team or FRANCHISE.get(year_teams[key][1],year_teams[key][1])==team)]
        if not pool: raise ValueError((name,team,is_p))
        return max(pool,key=lambda p:(year_teams[p['team']][0],p.get('games') or 0))

    fixed_moves = []
    for name,src,dst,is_p in FIXED:
        p = find_source(name,is_p,src)
        cid = base_clubs[src]['id']
        row = player(p,cid)
        if 'age' not in row:
            apply_base_age(row,p,numeric_id(p))
        fixed = dict(name=name,fromTeam=src,team=dst,id=row['id'],isP=is_p)
        # "from" is the core API key; include an exact role to disambiguate same-name players.
        fixed['from'] = src
        if not any(z['id']==row['id'] for z in players_26):
            fixed['fallback'] = row
        fixed_moves.append(fixed)
    p = find_source('박성웅',True,'한화')
    row = player(p,base_clubs['KT']['id'])
    apply_base_age(row,p,numeric_id(p))
    fixed_adds = [{'id':row['id'],'name':'박성웅','team':'KT','position':'P','fallback':row}]
    return {'years':years,'rookies':draft['players'],'future':{'fixedMoves':fixed_moves,'fixedAdds':fixed_adds,'foreignQuota':True}}

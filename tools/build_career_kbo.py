"""Derive career year rosters from the existing game DB without changing global cards."""
import collections
import json
import re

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

def calendar_games(year):
    return 126 if year == 2008 else 133 if year <= 2012 else 128 if year <= 2014 else 144

def make(db, current, parks, park_ids, strip_name, player_row, draft):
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
            # Approximate game age only (19-year debut plus observed career length);
            # unknown histories receive an ordinary veteran starting age, not a stated biography.
            out['age'] = min(43,20 + 2026 - first_by_id[official]) if official in first_by_id else 28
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
        row.setdefault('age',min(43,20 + 2026-first_by_id.get(numeric_id(p),2018)))
        fixed = dict(name=name,fromTeam=src,team=dst,id=row['id'],isP=is_p)
        # "from" is the core API key; include an exact role to disambiguate same-name players.
        fixed['from'] = src
        if not any(z['id']==row['id'] for z in players_26):
            fixed['fallback'] = row
        fixed_moves.append(fixed)
    p = find_source('박성웅',True,'한화')
    row = player(p,base_clubs['KT']['id'])
    row['age'] = min(43,20 + 2026-first_by_id.get(numeric_id(p),2018))
    fixed_adds = [{'id':row['id'],'name':'박성웅','team':'KT','position':'P','fallback':row}]
    return {'years':years,'rookies':draft['players'],'future':{'fixedMoves':fixed_moves,'fixedAdds':fixed_adds}}

#!/usr/bin/env python3
"""감독모드 묶음 빌드: python3 tools/build_manager.py [--check]

manager/data/league.json(10개 구단·선수, data/player-db.json 최신 시즌)과 assets/manager.js를 만든다.
리그 자료·구장·테마·엔진 추출은 선수키우기 빌드(tools/build_career_real.py)의 함수를 그대로 쓴다.
나이는 career/data/kbo-birthyears-2026.json(출생연도), 없으면 28세. 연봉·계약·잠재력은 실제 값이 아니라 게임이 만든다.
--check: 파일을 쓰지 않고 저장된 결과와 같은지 확인한다.
"""
import json
import sys
import zlib

import alias_engine
import build_alias_release as BA
import build_career_real as BC
from build_career_kbo import FOREIGN_BY_CARD, FIXED
from build_running_profiles import build_running

ROOT = BC.ROOT
LEAGUE = ROOT / 'manager/data/league.json'
OUT = ROOT / 'assets/manager.js'
PITCH = {'포심':'ff','투심':'ft','싱커':'si','커터':'fc','슬라이더':'sl','스위퍼':'sw','커브':'cu','너클커브':'kc','체인지업':'ch','스플리터':'fs','포크':'fk','서클체인지':'cc','슬러브':'sv','너클볼':'kn','팜볼':'pa','스크루볼':'sc','슈트':'sh','자이로볼':'gy','종슬라이더':'vs','킥체인지업':'ki','프리즈비 슬라이더':'fz','업슛':'up','CS싱커':'cs','CS슬라이더':'cl','YP체인지업':'yp','MS투심':'mt','MS스위퍼':'ms'}
SPEED = {'C': 38, '1B': 40, 'DH': 38, '3B': 48, '2B': 58, 'SS': 62, 'LF': 54, 'RF': 54, 'CF': 68}


def spread(text, n):
    return zlib.crc32(text.encode('utf-8')) % n


def league():
    base = BC.league()
    births = json.loads(BC.read('career/data/kbo-birthyears-2026.json'))['byCard']
    raw_db = json.loads(BC.read('data/player-db.json'))
    raw_players = raw_db['players']
    db = {p.get('dbId'): p for p in raw_players}
    running = build_running(raw_db)
    profiles = json.loads(BC.read('data/pitch-grade-profiles.json'))['players']
    fielding = json.loads(BC.read('manager/data/fielding-2026.json'))['byPlayerId']
    overrides = json.loads(BC.read('data/kbo-field-positions.json'))
    # Candidate history must match the official KBO player ID; never guess by a name.
    history = {}
    for card in raw_players:
        pid = card.get('playerId')
        if not pid or card.get('isP') or card.get('verified') is not True or not card.get('games'):
            continue
        try: year = 2000 + int(card['name'][1:3])
        except (ValueError, KeyError, TypeError): continue
        if base['season'] - 5 <= year <= base['season'] and card.get('pos') in SPEED and card.get('pos') != 'DH':
            history.setdefault(str(pid), {}).setdefault(card['pos'], []).append(year)
    for key, positions in overrides.items():
        year, pid = key.split(':', 1)
        if base['season'] - 5 <= int(year) <= base['season']:
            for field in positions:
                if field in SPEED and field != 'DH':
                    history.setdefault(pid, {}).setdefault(field, []).append(int(year))
    def attach_profile(q, raw, key):
        # Source identity is the actual BC rankCardKey, never display-name
        # guessing or the player's current (possibly traded) club.
        if not key or raw.get('dbId') != key or bool(raw.get('isP')) != q['isP']:
            raise ValueError('manager source identity mismatch: ' + q['id'])
        q['rankCardKey'] = key
        if raw.get('statProfile'):
            q['statProfile'] = raw['statProfile']
        if q['isP']:
            profile=profiles.get(key, [])
            if profile:
                q['ars']=[PITCH[a['n']] for a in profile if a['n'] in PITCH] or q['ars']
                q['pitchRepertoire']=[{k:a[k] for k in ('n','v','u','g','source') if k in a} for a in profile if a['n'] in PITCH]
            q['pitchOwnedTraits']=list(raw.get('dbTraits') or [])

        model = running.get(key)
        if model and not q['isP']:
            # Retain the legacy speed/OVR; supplement movement only. The raw
            # speed may be absent in the card and estimated in BC, so record
            # the manager's exact initial value for training/aging deltas.
            q['runningModel'] = dict(floor=model[0] or 0, bonus=model[1] or 0,
                                     attempt=model[2] or 1, baseSpeed=q['speed'])
    players, no_age = [], 0
    for p in base['players']:
        raw = db.get(p['rankCardKey'], {})
        birth = births.get(p['rankCardKey'])
        no_age += not birth
        q = {'id': p['id'], 'name': p['name'], 'club': p['club'], 'isP': p['isP'], 'hand': p['hand'],
             'age': base['season'] + 1 - birth['birthYear'] if birth else 28}
        f = FOREIGN_BY_CARD.get((next(c['short'] for c in base['clubs'] if c['id'] == p['club']), p['name'], p['isP']))
        if f:
            q.update(foreignCategory=f[0], foreignStatus=f[1], foreignStartYear=f[2])
        if p['isP']:
            ars = list(dict.fromkeys(PITCH.get(a['n']) for a in p['arsenal']))
            q.update(pos='P', role=p['role'], control=p['control'], stuff=p['stuff'], velo=p['velo'], stamina=p['stamina'],
                     ars=[a for a in ars if a] or ['ff', 'sl'])
        else:
            pos = p['pos'] if p['pos'] in SPEED and raw.get('pos') else ''
            reg = raw.get('regPos') or ''
            if not pos or pos == 'DH':
                pick = ['C'] if reg == '포수' else ['LF', 'CF', 'RF'] if '외야' in reg else ['2B', '3B', 'SS', '1B'] if '내야' in reg else ['LF']
                pos = pick[spread(p['name'] + p['club'], len(pick))]
            pid = str((birth or {}).get('playerId') or raw.get('playerId') or '')
            known = fielding.get(pid, {})
            hist = history.get(pid, {})
            source = {pos: '기존 주포지션'}
            source.update({k: '과거 확인 카드/포지션 ' + ','.join(map(str, sorted(set(years)))) for k, years in hist.items()})
            source.update({k: '2026 수비 출전 기록' for k in known})
            q.update(positions=[pos] + [k for k in SPEED if k != pos and k in source and k != 'DH'],
                     fieldGames=known, positionSources=source)
            q.update(pos=pos, contact=p['contact'], power=p['power'],
                     speed=p.get('speed') or max(25, min(90, SPEED[pos] + spread('spd' + p['name'], 19) - 9)))
        attach_profile(q, raw, p['rankCardKey'])
        players.append(q)
    shorts = {c['short']: c['id'] for c in base['clubs']}
    for name, src, dst, is_p in FIXED:
        hits = [q for q in players if q['name'] == name and q['club'] == shorts[src] and q['isP'] == is_p]
        if len(hits) == 1:
            hits[0]['openingClub'] = shorts[dst]
    # The two requested future scenario moves have no 2026 card. Retain the
    # last available game card as a fictional 2027 scenario rather than
    # invent a historical 2026 registration.
    for name,src,dst,is_p in [('고종욱','KIA','키움',False),('박성웅','한화','KT',True)]:
        if any(q['name']==name and q['isP']==is_p for q in players): continue
        rows = [q for q in raw_players if q.get('isP')==is_p and q.get('name','').endswith(' '+name) and q.get('team','').endswith(src)]
        if not rows: continue
        raw = max(rows,key=lambda x:int(x['name'][1:3]))
        y = 2000 + int(raw['name'][1:3])
        x = BC.player_row(raw,'fix_'+str(raw.get('playerId') or spread(name,99999)),shorts[src])
        q = {k:x[k] for k in ('id','name','club','isP','hand')}
        q.update(age=min(43,28+base['season']-y),openingClub=shorts[dst],scenarioOnly=2027)
        if is_p:
            q.update(pos='P',role=x['role'],control=x['control'],stuff=x['stuff'],velo=x['velo'],stamina=x['stamina'],ars=list(dict.fromkeys(PITCH.get(a['n']) for a in x['arsenal'] if PITCH.get(a['n']))) or ['ff','sl'])
        else:
            pos=x.get('pos') if x.get('pos') in SPEED else 'LF'
            q.update(pos=pos,positions=[pos],contact=x['contact'],power=x['power'],speed=x.get('speed') or SPEED[pos])
        attach_profile(q, raw, raw.get('dbId'))
        players.append(q)
    if no_age > 20:
        sys.exit('나이를 모르는 선수가 너무 많습니다: %d' % no_age)
    pids = {'c%02d' % (i + 1): BC.CLUBS[t][3] for i, t in enumerate(BC.CLUBS)}   # 본게임 경기 화면의 구장 id
    clubs = [dict({k: c[k] for k in ('id', 'name', 'short', 'color', 'park')}, pid=pids[c['id']]) for c in base['clubs']]
    # 2027 지명은 선수키우기와 같은 검증 원본을 사용한다. 구단·순번은 실제, 능력치는 런타임 게임 추정.
    official = json.loads(BC.read('career/data/kbo-draft-2027.json'))['players']
    if len(official) != 110 or sorted(row['pick'] for row in official) != list(range(1, 111)):
        sys.exit('2027 지명 명단은 순번 1~110이 모두 있어야 합니다.')
    draft = []
    for row in official:
        if row['team'] not in shorts or row['position'] not in ('P','IF','OF','C','1B','2B','3B','SS','LF','CF','RF'):
            sys.exit('2027 지명 자료의 구단 또는 포지션 오류: %s' % row['pick'])
        draft.append(dict(row, club=shorts[row['team']]))
    return {'schema': 'sig-manager-league', 'version': 1, 'season': base['season'], 'clubs': clubs, 'players': players, 'draft2027': draft}


def bundle(data):
    js = lambda rel: BA.js_for_script(BC.read(rel), rel).rstrip() + ';'
    tuning = json.loads(BC.read('career/data/tuning.json'))
    engine = {k: tuning[k] for k in ('engine', 'adapter', 'pitches')}
    parts = ['/* 시그니처 나인 감독모드 묶음 — 자동 생성(tools/build_manager.py). 직접 고치지 말고 manager/ 를 고친 뒤 다시 빌드한다. */',
             '(function (window) {', 'if (window.ManagerMode) return;',
             'var page = window, globalThis = {};   // 선수키우기 묶음의 전역 이름과 겹치지 않게 이 안에서만 쓴다',
             'globalThis.SignatureStatProfile = window.SignatureStatProfile;',
             'globalThis.N9PitchGrade = window.N9PitchGrade;']
    for rel in ('career/core/rng.js', 'career/core/league.js', 'career/core/save.js', 'career/core/match-news.js', 'career/core/news.js', 'career/core/stat-profile.js', 'career/engine/sim.js',
                'manager/core/players.js', 'manager/core/squad.js', 'manager/core/match.js', 'manager/core/world.js',
                'manager/core/save.js'):
        parts.append(js(rel))
    parts.append('var ENGINE_REAL = ' + BA.js_for_script(alias_engine.engine_source(), 'engine-real') + ';')
    parts.append('var DATA = ' + BC.json_js({'tuning': json.loads(BC.read('manager/data/tuning.json')), 'engine': engine, 'league': data}) + ';')
    parts.append('var CSS = ' + BC.json_js(BC.shadow_css() + BC.read('manager/ui/style.css') + BC.read('assets/pitch-grade-chips.css')) + ';')
    parts.append('var WATCH_CSS = ' + BC.json_js(BC.read('manager/ui/watch.css')) + ';')
    parts.append(js('manager/ui/watch.js'))
    parts.append(js('manager/ui/profile.js'))
    parts.append(js('manager/ui/app.js'))
    parts.append('})(window);')
    return '\n'.join(parts) + '\n'


def main():
    data = league()
    text = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('},{"id"', '},\n{"id"') + '\n'
    out = {LEAGUE: text}
    if '--data' not in sys.argv:
        out[OUT] = bundle(data)
    for path, body in out.items():
        if '--check' in sys.argv:
            if not path.exists() or path.read_text(encoding='utf-8') != body:
                sys.exit('%s 가 빌드 결과와 다릅니다' % path.relative_to(ROOT))
            print(path.relative_to(ROOT), '일치')
        else:
            path.write_text(body, encoding='utf-8', newline='\n')
            print('%s 빌드 (%d바이트)' % (path.relative_to(ROOT), len(body.encode('utf-8'))))


if __name__ == '__main__':
    main()

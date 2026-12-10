#!/usr/bin/env python3
"""카드·배너 스튜디오(studio/)가 쓰는 데이터를 게임 파일에서 뽑아 studio/studio-data.json으로 저장한다.

특성을 추가하거나 배너를 등록한 뒤 다시 실행한다:  python3 tools/build_studio_data.py
"""
import json, re, subprocess, collections, datetime, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
html = (ROOT / 'index.html').read_text(encoding='utf-8')

# 1) 특성 아이콘(HEX_SYM) — const INK 부터 hexIcon 함수 앞까지를 그대로 넘긴다(스튜디오에서 실행)
a = html.index("const INK='#2b2110';")
b = html.index('function hexIcon(')
icons_js = html[a:b]

# 2) 특성 엔진: 이름 → 아이콘 기호, 투수 특성 여부
e0 = html.index('const TRAIT_ENGINE={')
e1 = html.index('\nconst ', e0)
engine = {}
for m in re.finditer(r"^\s*'([^']+)':\{sym:'([^']+)'(.*)$", html[e0:e1], re.M):
    engine[m.group(1)] = {'sym': m.group(2), 'p': "role:'P'" in m.group(3)}

def str_list(src):
    return re.findall(r"'([^']+)'", src)

m = re.search(r"const OWNER_SKILLS=\{([^}]*)\}", html)
owner = re.findall(r"'([^']+)':", m.group(1)) if m else []
m = re.search(r"const UNIQUE_T=\[([^\]]*)\]", html)
unique = owner + str_list(m.group(1)) if m else owner
m = re.search(r"const SYN_T=\[([^\]]*)\]", html)
syn = str_list(m.group(1)) if m else []   # 시너지 특성(카드당 1개)
m = re.search(r"const P_TRAITS=\[([^\]]*)\],BOTH_T=\[([^\]]*)\]", html)
p_traits, both_t = (str_list(m.group(1)), str_list(m.group(2))) if m else ([], [])

# 3) 특성 설명(TRAIT_DATA) — traits.js를 node로 읽는다
js = "const vm=require('vm');const fs=require('fs');const c={};vm.createContext(c);" \
     "vm.runInContext(fs.readFileSync(process.argv[1],'utf8')+';this.__T=TRAIT_DATA',c);" \
     "process.stdout.write(JSON.stringify(c.__T.map(t=>({name:t.name,desc:t.desc}))))"
tdata = json.loads(subprocess.check_output(['node', '-e', js, str(ROOT / 'assets/traits.js')]).decode('utf-8'))
desc = {t['name']: t['desc'] for t in tdata}

traits = []
for name in sorted(set(engine) | set(desc)):
    if name not in engine:
        continue  # 엔진에 없는 이름은 게임에서 효과가 없으므로 고를 수 없게 한다
    role = 'B' if name in both_t else ('P' if engine[name]['p'] or name in p_traits else 'H')
    traits.append({'name': name, 'sym': engine[name]['sym'], 'role': role,
                   'unique': name in unique, 'syn': name in syn, 'desc': desc.get(name, '')})

# 4) 팀 목록(make_banner.py의 teams 이름) — 시즌별로 묶음
db = json.loads((ROOT / 'data/player-db.json').read_text(encoding='utf-8'))
cnt = collections.Counter(p.get('team') for p in db['players'])
# 구성팩 점검용: 선수 이름('YY 뗀 이름)을 한 번만 적고 팀마다 타자(h)·투수(p) 번호 목록을 둔다
base_nm = lambda n: re.sub(r"^'\d{2}\s*", '', n or '')
names, nidx = [], {}
roster = collections.defaultdict(lambda: {'h': [], 'p': []})
for pl in db['players']:
    b = base_nm(pl.get('name'))
    if b not in nidx: nidx[b] = len(names); names.append(b)
    roster[pl.get('team')]['p' if pl.get('isP') else 'h'].append(nidx[b])
teams = []
for key, info in db['teams'].items():
    teams.append({'key': key, 'season': info.get('season'), 'group': info.get('group'), 'n': cnt.get(key, 0), 'h': roster[key]['h'], 'p': roster[key]['p']})
teams.sort(key=lambda t: (-(t['season'] or 0), t['key']))

# 5) 기존 배너·스페셜 이름(ID·카드명 중복 검사용)
idx = json.loads((ROOT / 'Banner/index.json').read_text(encoding='utf-8'))
banners = [{'id': x['id'], 'title': x.get('title', ''), 'live': x.get('live', False)} for x in idx.get('banners', [])]
specials = set(re.findall(r"name:'([^']+)'", html[html.index('const DEFAULT_SPECIALS=['):html.index('];', html.index('const DEFAULT_SPECIALS=['))]))
for x in banners:
    f = ROOT / 'Banner' / x['id'] / 'banner.json'
    if f.exists():
        for c in json.loads(f.read_text(encoding='utf-8')).get('cards', []):
            if c.get('special'):
                specials.add(c['name'])

try:
    commit = subprocess.check_output(['git', '-C', str(ROOT), 'rev-parse', '--short', 'HEAD']).decode().strip()
except Exception:
    commit = ''
out = {'built': datetime.date.today().isoformat(), 'commit': commit, 'iconsJs': icons_js,
       'traits': traits, 'teams': teams, 'names': names, 'banners': banners, 'specials': sorted(specials)}
dst = ROOT / 'studio/studio-data.json'
dst.parent.mkdir(exist_ok=True)
dst.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(f'{dst.relative_to(ROOT)}: 특성 {len(traits)}개(고유 {sum(t["unique"] for t in traits)}), 팀 {len(teams)}개, 배너 {len(banners)}개, 스페셜 {len(specials)}명, {dst.stat().st_size // 1024}KB')

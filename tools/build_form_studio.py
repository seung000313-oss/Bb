#!/usr/bin/env python3
"""고유 폼 스튜디오 빌드: studio/forms/template.html + 게임 코드(모션·모형·FORM_ENGINE) → studio/forms/index.html, cards.json, forms.json
게임과 같은 식을 쓰도록 index.html의 해당 구간을 그대로 복사한다. 게임 코드를 바꾸면 다시 돌리고 아티팩트를 다시 게시한다.
python3 tools/build_form_studio.py"""
import glob, json, os, re, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'studio', 'forms')
html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()


def cut(a, b, keep_b=False):
    i = html.index(a)
    j = html.index(b, i)
    return html[i:j + (len(b) if keep_b else 0)]


motion = open(os.path.join(ROOT, 'assets', 'motion.js'), encoding='utf-8').read().strip()
mot = cut('/* MOTD: assets/motion.js */', 'const PM_L=')                      # 디코딩·스리쿼터 합성·motJ·lerpPJ
pm = cut('const PM=(()=>{', 'return{buildPlayer,V,UNIS}})();', keep_b=True)   # 로우폴리 선수 모형
# Same mobile close-up renderer, body sizing and team uniform selection as the game.
close = open(os.path.join(ROOT, 'assets', 'close-mesh.js'), encoding='utf-8').read().strip()
draw = cut('const PM_L=', 'const PM_S=')
body = cut('const N9_BUILD_LABEL=', 'function n9Draw(')
kits = cut('const UNIS=[', '/* ===== 2D 리그:')
swing = cut('function n9SwingStyle(', 'function batterPM(')
eng = cut('/* FORM_ENGINE_BEGIN', '/* FORM_ENGINE_END */', keep_b=True)       # 고유 폼 엔진(게임과 같은 식)
jb = re.search(r"const JB_P=(\{[^;]*\});", html).group(1)                      # 장발에이스 확정값(참고 표시용)

# 카드 목록: [팀, 이름, P|H, 손, 투구 방식, dbId(팀·이름·역할로 만들 수 있으면 0)] — 스페셜은 키가 'sp:이름'
def art(p, traits=()):
    # Stable public ratings and shape only. No fabricated appearance or personal information.
    values = [p.get('power'), p.get('contact'), p.get('heightBand'), p.get('buildBand'),
              True if '장발에이스' in (traits or ()) else None]
    while values and values[-1] is None:
        values.pop()
    return [values] if values else []


db = json.load(open(os.path.join(ROOT, 'data', 'player-db.json'), encoding='utf-8'))
rows = []
for p in db['players']:
    t = 'P' if p.get('isP') else 'H'
    std = json.dumps([p['team'], p['name'], 'P' if t == 'P' else 'B'], ensure_ascii=False, separators=(',', ':'))
    rows.append([p['team'], p['name'], t, p.get('hand') or 'R', p.get('arm') or '', 0 if p['dbId'] == std else p['dbId']] + art(p, p.get('dbTraits')))
seen = set()
for f in sorted(glob.glob(os.path.join(ROOT, 'Banner', '*', 'spec.json'))):
    for sp in json.load(open(f, encoding='utf-8')).get('special') or []:
        pl = sp.get('player') or {}
        kinds = ['P', 'H'] if pl.get('twoWay') or sp['name'].endswith('오타니') else [pl.get('type') or 'H']
        for k in kinds:
            if (sp['name'], k) in seen: continue
            seen.add((sp['name'], k))
            rows.append([sp.get('team') or '스페셜', sp['name'], k, pl.get('hand') or 'R', pl.get('arm') or '', 'sp:' + sp['name']] + art(pl, pl.get('traits')))
m = re.search(r"const DEFAULT_SPECIALS=\[(.*?)\];", html, re.S)
for nm, typ, hand in re.findall(r"name:\"([^\"]+)\"[^}]*?type:'([PH])',hand:'([LRS])'", m.group(1)):
    if (nm, typ) not in seen:
        seen.add((nm, typ))
        rows.append(['스페셜', nm, typ, hand, '', 'sp:' + nm])
os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT, 'cards.json'), 'w', encoding='utf-8') as fp:
    fp.write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]\n')
forms = open(os.path.join(ROOT, 'data', 'forms.json'), encoding='utf-8').read()
with open(os.path.join(OUT, 'forms.json'), 'w', encoding='utf-8') as fp:
    fp.write(forms)

commit = subprocess.run(['git', '-C', ROOT, 'rev-parse', '--short', 'HEAD'], capture_output=True, text=True).stdout.strip()
tpl = open(os.path.join(OUT, 'template.html'), encoding='utf-8').read()
game = '\n'.join(['/* 아래는 게임(index.html·assets/motion.js)에서 그대로 복사한 코드 — tools/build_form_studio.py */',
                  'const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));', motion, mot, pm, close, draw, body,
                  'const SEASON_META=new Map(), CLUB_LOGO=Object.create(null); let ctx; const PM_CULL=1;',
                  kits, eng, swing, 'const JB_P=' + jb + ';'])
out = tpl.replace('/*@GAME@*/', game).replace('@COMMIT@', commit or 'local')
with open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8') as fp:
    fp.write(out)
print(f'studio/forms: 카드 {len(rows)}장(스페셜 {sum(1 for r in rows if str(r[5]).startswith("sp:"))}), index.html {len(out.encode()) // 1024}KB, cards.json {os.path.getsize(os.path.join(OUT, "cards.json")) // 1024}KB')

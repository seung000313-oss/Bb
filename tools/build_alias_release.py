#!/usr/bin/env python3
"""배포판(실명 없는 가명판) 빌드: python3 tools/build_alias_release.py [--check]

alias/ 아래에 GitHub Pages /Bb/alias/ 로 열리는 독립 배포판을 만든다. 실명판 빌드·버전과 따로 간다.
- alias/index.html : career/core·career/engine·career/adapters/alias.js·career/ui·career/data(tuning·events·skills·alias-league)를 한 파일에 묶는다.
- 경기 엔진: 실명판 index.html에서 타구 판정·물리·기록 계산 함수만 tools/alias_engine.py로 꺼내 넣는다(저장소에 복사본을 두지 않음).
- alias/sw.js      : 캐시 꼬리표 sig-alias-v<버전>, 범위는 alias/ 안쪽만.
- alias/manifest.webmanifest, alias/icon.svg
- skills.json은 id·unique·tooltip·effect·fit만 넣는다(기술 이름 없음, 화면 표시는 '[선수명] 고유 기술').
- 화면은 career/ui(flow.js 진행 흐름 + app.js 화면). 빌드 결과에 실명 단어가 있으면 멈춘다(tools/test-career-clean.cjs 금칙어).
--check: 파일을 쓰지 않고 다시 만든 결과가 저장된 alias/ 와 같은지만 확인한다.
"""
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import alias_engine  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'alias'
VERSION = '1.3'
CACHE = 'sig-alias-v' + VERSION
CORE = ['rng', 'create', 'growth', 'league', 'events', 'records', 'skills', 'save']
TITLE = '시그니처 나인 배포판'


def read(rel):
    return (ROOT / rel).read_text(encoding='utf-8')


def json_for_script(obj):
    """<script type="application/json"> 안에 넣어도 태그가 닫히지 않게 < > & 를 이스케이프한다."""
    text = json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
    return text.replace('<', '\\u003c').replace('>', '\\u003e').replace('&', '\\u0026')


def js_for_script(src, name):
    if '</script' in src.lower():
        sys.exit(name + ': </script 문자열이 있어 인라인할 수 없습니다')
    return src


def alias_skills():
    doc = json.loads(read('career/data/skills.json'))
    out = []
    for s in doc['skills']:
        if 'label' in s or 'name' in s:
            sys.exit('skills.json: 기술 이름 키가 있음 ' + str(s.get('id')))
        out.append({'id': s['id'], 'unique': bool(s.get('unique')),
                    'tooltip': s.get('tooltip', ''), 'effect': s.get('effect', {}), 'fit': s.get('fit', {})})
    return {'version': doc.get('version', 1), 'skills': out}


BOOT = r"""
(function () {
  'use strict';
  var root = document.getElementById('app');
  function data(id) { return JSON.parse(document.getElementById(id).textContent); }
  try {
    var C = window.CareerCore, tuning = data('career-tuning'), league = data('career-league');
    var events = data('career-events'), errs = C.events.validateTable(events);
    if (errs.length) throw new Error('이벤트 표 오류 ' + errs.length);
    var engine = window.CareerEngine.create({ real: window.CareerEngineReal, tuning: tuning, league: league });
    var adapter = window.CareerAdapters.alias.create({ league: league, skills: data('career-skills'), tuning: tuning, core: C, engine: engine });
    var flow = window.CareerUI.flow.create({ core: C, adapter: adapter, tuning: tuning, events: events });
    var storage = null;
    try { storage = window.localStorage; } catch (e) { storage = null; }
    var app = window.CareerUI.app.mount(root, { core: C, adapter: adapter, tuning: tuning, events: events, flow: flow, storage: storage, version: '__VERSION__' });
    window.SigAlias = { version: '__VERSION__', adapter: adapter, tuning: tuning, events: events, flow: flow, app: app };
    root.setAttribute('data-ready', 'ok');
  } catch (e) {
    var p = document.createElement('p');
    p.textContent = '불러오지 못했어요: ' + (e && e.message || e);
    root.appendChild(p);
    root.setAttribute('data-ready', 'error');
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () {});
})();
"""

SW = r"""/* 시그니처 나인 배포판 서비스 워커: 범위는 alias/ 안쪽만, 실명판 캐시와 따로 둔다 */
const CACHE='__CACHE__';
const PREFIX='sig-alias-';
const CORE=['./','index.html','manifest.webmanifest','icon.svg'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;
  if(r.headers.has('Authorization')||r.cache==='no-store')return;
  const u=new URL(r.url),scope=new URL(self.registration.scope);
  if(u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
  const put=res=>{if(res&&res.ok){const cp=res.clone();caches.open(CACHE).then(c=>c.put(r,cp))}return res};
  if(r.mode==='navigate'||/\.html?$|\/$/.test(u.pathname)){
    e.respondWith(fetch(r).then(put).catch(()=>caches.match(r).then(m=>m||caches.match('index.html'))));return}
  e.respondWith(caches.match(r).then(m=>{const net=fetch(r).then(put).catch(()=>m);return m||net}))});
"""

ICON = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1d4ed8"/><circle cx="32" cy="32" r="18" fill="#fff"/><path d="M20 22c6 5 6 15 0 20M44 22c-6 5-6 15 0 20" fill="none" stroke="#dc2626" stroke-width="2.5"/></svg>
"""

CSS = """*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;background:#0f172a;color:#e2e8f0}
#app{max-width:640px;margin:0 auto;padding:24px 16px}h1{font-size:22px;margin:0 0 8px}h2{font-size:18px;margin:4px 0 8px}.muted{color:#94a3b8;font-size:14px}.small{font-size:12px}
.big{font-size:18px;font-weight:700}.warn{color:#fbbf24}.head{display:flex;gap:8px;align-items:center}.dot{width:14px;height:14px;border-radius:50%;display:inline-block}
.row{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.row.col{flex-direction:column}
.btn{font:inherit;padding:10px 14px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;cursor:pointer}
.btn.primary{background:#1d4ed8;border-color:#1d4ed8}.btn.danger{background:#b91c1c;border-color:#b91c1c}.btn.ghost{background:none}
.field{display:flex;flex-direction:column;gap:6px;margin:12px 0}.field input{font:inherit;padding:10px;border-radius:10px;border:1px solid #334155;background:#0b1220;color:#e2e8f0}
.stats,.status,.log{list-style:none;padding:0;margin:12px 0;display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.stats li,.status li{background:#111c33;border-radius:10px;padding:8px;display:flex;flex-direction:column}.status{grid-template-columns:repeat(4,1fr)}
.log{display:block}.log li{padding:4px 0}.card{background:#111c33;border:1px solid #1e293b;border-radius:14px;padding:16px;margin:12px 0}.notice{border-color:#eab308}
.chip{display:inline-block;background:#eab308;color:#111;border-radius:999px;padding:4px 10px;font-weight:700;font-size:13px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px;margin:8px 0}th,td{padding:6px 4px;text-align:center;border-bottom:1px solid #1e293b;white-space:nowrap}
tr.me td{color:#fde047;font-weight:700}.ver{color:#64748b;font-size:12px;margin-top:24px}"""


def build_files():
    scripts = []
    for name in CORE:
        scripts.append(js_for_script(read('career/core/%s.js' % name), name))
    scripts.append('window.CareerEngineReal = ' + js_for_script(alias_engine.engine_source(), 'engine-real') + ';')
    scripts.append(js_for_script(read('career/engine/sim.js'), 'engine'))
    scripts.append(js_for_script(read('career/adapters/alias.js'), 'alias'))
    scripts.append(js_for_script(read('career/ui/flow.js'), 'flow'))
    scripts.append(js_for_script(read('career/ui/art.js'), 'art'))
    scripts.append(js_for_script(read('career/ui/app.js'), 'app'))
    blobs = {
        'career-tuning': json.loads(read('career/data/tuning.json')),
        'career-events': json.loads(read('career/data/events.json')),
        'career-skills': alias_skills(),
        'career-league': json.loads(read('career/data/alias-league.json')),
    }
    csp = ("default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
           "img-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; "
           "object-src 'none'; base-uri 'none'; form-action 'none'")
    parts = [
        '<!DOCTYPE html>',
        '<html lang="ko">',
        '<head>',
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
        '<meta http-equiv="Content-Security-Policy" content="%s">' % csp,
        '<meta name="referrer" content="no-referrer">',
        '<meta name="theme-color" content="#0f172a">',
        '<title>%s</title>' % TITLE,
        '<link rel="manifest" href="manifest.webmanifest">',
        '<link rel="icon" href="icon.svg" type="image/svg+xml">',
        '<style>%s</style>' % CSS,
        '</head>',
        '<body>',
        '<main id="app" data-version="%s"></main>' % VERSION,
    ]
    for bid, obj in blobs.items():
        parts.append('<script type="application/json" id="%s">%s</script>' % (bid, json_for_script(obj)))
    for src in scripts:
        parts.append('<script>\n%s\n</script>' % src.rstrip())
    parts.append('<script>%s</script>' % BOOT.replace('__VERSION__', VERSION).replace('__TITLE__', TITLE).strip())
    parts += ['</body>', '</html>', '']
    html = '\n'.join(parts)
    manifest = {'name': TITLE, 'short_name': '배포판', 'start_url': './', 'scope': './', 'display': 'standalone',
                'background_color': '#0f172a', 'theme_color': '#0f172a', 'lang': 'ko',
                'icons': [{'src': 'icon.svg', 'sizes': 'any', 'type': 'image/svg+xml'}]}
    files = {
        'index.html': html,
        'sw.js': SW.replace('__CACHE__', CACHE).lstrip(),
        'manifest.webmanifest': json.dumps(manifest, indent=2, ensure_ascii=False) + '\n',
        'icon.svg': ICON,
    }
    # 실명판 원래 이름 키가 섞이지 않았는지 확인
    if '"real":' in html:
        sys.exit('배포판에 실명 라벨 키가 들어갔습니다')
    clean_check(html)
    return files


def clean_check(html):
    """빌드 결과에 실명 단어(선수·구단·특성·기술 이름 등)가 없는지 금칙어 검사기로 확인한다."""
    r = subprocess.run(['node', str(ROOT / 'tools' / 'test-career-clean.cjs'), '--stdin'], input=html,
                       capture_output=True, text=True, encoding='utf-8')
    if r.returncode != 0:
        sys.exit('배포판 실명 검사 실패:\n' + (r.stdout + r.stderr)[-2000:])


def main():
    files = build_files()
    if '--check' in sys.argv:
        bad = [n for n, t in files.items() if not (OUT / n).exists() or (OUT / n).read_text(encoding='utf-8') != t]
        if bad:
            sys.exit('alias/ 가 빌드 결과와 다릅니다: ' + ', '.join(bad))
        print('alias/ 일치 (v%s)' % VERSION)
        return
    OUT.mkdir(exist_ok=True)
    for name, text in files.items():
        (OUT / name).write_text(text, encoding='utf-8')
    print('alias/ v%s 빌드: %s (index.html %d바이트, 캐시 %s)' % (VERSION, ', '.join(files), len(files['index.html'].encode('utf-8')), CACHE))


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""배포판(실명 없는 가명판) 빌드: python3 tools/build_alias_release.py [--check]

alias/ 아래에 GitHub Pages /Bb/alias/ 로 열리는 독립 배포판을 만든다. 실명판 빌드·버전과 따로 간다.
- alias/index.html : career/core·career/adapters/alias.js·career/data(tuning·events·skills·alias-league)를 한 파일에 묶는다.
- alias/sw.js      : 캐시 꼬리표 sig-alias-v<버전>, 범위는 alias/ 안쪽만.
- alias/manifest.webmanifest, alias/icon.svg
- skills.json의 label.real(실명판 원래 이름)은 빼고 넣는다. 원래 이름 대응표는 넣지 않는다.
- 2단계에서는 화면 대신 데이터·어댑터 연결을 확인하는 임시 첫 화면만 넣는다(3단계에서 career/ui로 교체).
--check: 파일을 쓰지 않고 다시 만든 결과가 저장된 alias/ 와 같은지만 확인한다.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'alias'
VERSION = '1.0'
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
        label = s.get('label') or {}
        if not isinstance(label.get('alias'), str) or not label['alias']:
            sys.exit('skills.json: alias 라벨 없음 ' + str(s.get('id')))
        out.append({'id': s['id'], 'unique': bool(s.get('unique')), 'label': {'alias': label['alias']},
                    'tooltip': s.get('tooltip', ''), 'effect': s.get('effect', {}), 'fit': s.get('fit', {})})
    return {'version': doc.get('version', 1), 'skills': out}


BOOT = r"""
(function () {
  'use strict';
  function data(id) { return JSON.parse(document.getElementById(id).textContent); }
  var C = window.CareerCore, tuning = data('career-tuning');
  var adapter = window.CareerAdapters.alias.create({
    league: data('career-league'), skills: data('career-skills'), tuning: tuning, core: C
  });
  var events = data('career-events'), errs = C.events.validateTable(events);
  window.SigAlias = { version: '__VERSION__', adapter: adapter, tuning: tuning, events: events };
  var root = document.getElementById('app');
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  root.appendChild(el('h1', '__TITLE__'));
  root.appendChild(el('p', '선수 키우기 모드 준비 중입니다. 화면은 다음 단계에서 붙습니다.', 'muted'));
  var ul = el('ul', null, 'teams');
  adapter.teams().forEach(function (t) {
    var li = el('li'), dot = el('span', null, 'dot');
    dot.style.background = t.color;
    li.appendChild(dot); li.appendChild(el('span', t.name));
    li.appendChild(el('span', ' 선수 ' + adapter.roster(t.id).length + '명', 'muted'));
    ul.appendChild(li);
  });
  root.appendChild(ul);
  root.appendChild(el('p', '기술 ' + adapter.skillCatalog().length + '개 · 이벤트 ' + events.events.length + '개' + (errs.length ? ' · 이벤트 표 오류 ' + errs.length : ''), 'muted'));
  root.appendChild(el('p', 'v__VERSION__', 'ver'));
  root.setAttribute('data-ready', errs.length ? 'error' : 'ok');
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
#app{max-width:640px;margin:0 auto;padding:24px 16px}h1{font-size:22px;margin:0 0 8px}.muted{color:#94a3b8;font-size:14px}
.teams{list-style:none;padding:0;margin:16px 0}.teams li{display:flex;gap:8px;align-items:center;padding:8px 0;border-bottom:1px solid #1e293b}
.dot{width:12px;height:12px;border-radius:50%;display:inline-block}.ver{color:#64748b;font-size:12px;margin-top:24px}"""


def build_files():
    scripts = []
    for name in CORE:
        scripts.append(js_for_script(read('career/core/%s.js' % name), name))
    scripts.append(js_for_script(read('career/adapters/alias.js'), 'alias'))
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
    return files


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

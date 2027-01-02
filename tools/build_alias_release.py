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
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import alias_engine  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'alias'
VERSION = '2.3'
CACHE = 'sig-alias-v' + VERSION + '-stat-r4-run-r1'
CORE = ['rng', 'create', 'growth', 'league', 'events', 'records', 'skills', 'save', 'legacy', 'salary', 'perks']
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

# 본게임 화면 스타일은 빌드 때 실명판 index.html 첫 <style>에서 아래 선택자 규칙만 꺼내 쓴다(복사본을 저장소에 두지 않음).
# 폰트 이름(Black Han Sans·Do Hyeon)은 그대로 두되 외부 폰트는 불러오지 않는다(CSP 'self'). 기기에 없으면 기본 글꼴로 보인다.
MAIN_CSS = [
    ':root', 'button', '.btn', '.btn:active', '.btn:disabled', '#btnPitch', '#btnPitch.ready', '@keyframes pulse', '#btnSwing',
    '.btn.gray', '.btn.red', '.btn.gold', '.btn.sm', '.title', '.title small', 'h3', 'h4',
    '.seg', '.seg button', '.seg button.on', '.board', '.count', '.dot', '.dot.b.on', '.dot.s.on', '.dot.o.on', '.bases', '.bases i', '.bases i.on', '.ctrl',
    '.pbtns', '.pbtns button', '.pbtns button small', '.pbtns button.on', '.big', '@keyframes pop',
]
MAIN_CARD = '.card{background:linear-gradient(#174a50,#0f3438)'


def css_rules(text):
    """최상위 CSS 규칙을 (선택자, 규칙 전체) 목록으로 나눈다. @keyframes 같은 중첩 블록은 통째로 하나."""
    out, depth, buf = [], 0, ''
    for ch in text:
        buf += ch
        if ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                sel = buf[:buf.index('{')].strip()
                out.append((sel, buf.strip()))
                buf = ''
    return out


def main_css():
    src = read('index.html')
    a = src.index('<style>', src.index('fonts.googleapis.com')) + len('<style>')
    block = src[a:src.index('</style>', a)]
    rules = css_rules(block)
    found, picked = {}, []
    for sel, rule in rules:
        if sel in MAIN_CSS and sel not in found:
            found[sel] = True
            picked.append(rule)
        elif rule.startswith(MAIN_CARD) and '.card' not in found:
            found['.card'] = True
            picked.append(rule)
    miss = [x for x in MAIN_CSS + ['.card'] if x not in found]
    if miss:
        sys.exit('본게임 스타일에서 못 찾은 선택자: ' + ', '.join(miss))
    return '\n'.join(picked)


# 선수 키우기 전용(본게임 규칙 위에 덧씌움): 스크롤 되는 세로 화면, 표·목록, 직접 플레이 존
CAREER_CSS = """:root,:host{--k-bg:#061517;--k-fg:#fff;--k-app:linear-gradient(#0f3b40,#082427);--k-title:#ffe066;--k-stroke:#5a2a00;--k-muted:#9fd0d5;--k-panel:#0a2629;--k-tbl:#061719;--k-line:#143a40;--k-th:#8fc3c9;--k-hi:#ffd23f;--k-input:#06222a;--k-bar:#082427;--k-pick:rgba(255,224,102,.14);--k-ver:#6f8f93;--k-same:#8aa6aa}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;background:var(--k-bg);color:var(--k-fg);font-family:'Do Hyeon',system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif}
#app{max-width:520px;margin:0 auto;min-height:100vh;min-height:100dvh;padding:14px 10px 28px;background:var(--k-app)}
h1{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:30px;margin:4px 0 10px;color:var(--k-title);-webkit-text-stroke:1px var(--k-stroke);text-shadow:0 3px 0 var(--k-stroke)}
h2{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:20px;margin:4px 0 8px;color:var(--k-title);-webkit-text-stroke:.6px var(--k-stroke)}
.card{padding:12px 12px;margin:10px 0}.muted{color:var(--k-muted);font-size:14px}.small{font-size:12px}.warn{color:var(--k-hi)}
.btn.primary{background:linear-gradient(#4a96ff,#1f5fd0)}.btn.danger{background:linear-gradient(#ff6b5b,#c92a2a)}.btn.ghost{background:linear-gradient(#64777c,#36464a)}
.btn.on{outline:3px solid #ffd23f;outline-offset:-1px}
.profile-head{min-width:0}.profile-head h1,.profile-head .muted{overflow-wrap:anywhere}
.profile-rating{display:flex;align-items:center;justify-content:center;gap:clamp(12px,5vw,24px);margin:8px 0 12px}
.profile-rating>.portrait{box-sizing:border-box;width:clamp(72px,23vw,96px);height:clamp(72px,23vw,96px);flex:none}
.profile-rating>.big{margin:0;min-width:0;font-size:clamp(26px,8vw,40px);white-space:nowrap;font-family:'Black Han Sans',system-ui,sans-serif;font-weight:800;-webkit-text-stroke:0;text-shadow:0 2px 0 #000}
.head{display:flex;gap:10px;align-items:center}.row{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}.row.col{flex-direction:column}
.row.career-actions{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}
.row.career-actions .btn{width:100%;min-width:0;min-height:44px;margin:0;padding:8px;white-space:normal;word-break:keep-all;overflow-wrap:anywhere}
.row.career-actions .btn:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.row.career-actions .btn{min-height:62px}
.row.career-actions .career-asset-action{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px}
.career-asset-amount{display:block;max-width:100%;font-family:system-ui,sans-serif;font-size:clamp(11px,3.55vw,16px);line-height:1.25;white-space:nowrap;font-variant-numeric:tabular-nums}
.career-asset-amount.compact{font-size:clamp(9px,2.85vw,13px)}
.career-season-panel{padding:10px 12px}
.career-season-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px 10px}
.career-season-head h3,.career-season-snapshot h4,.career-season-snapshot h5{margin:0;color:inherit}
.career-season-toggles{display:flex;gap:6px;align-items:center}
.career-season-toggle.btn{display:inline-flex;justify-content:center;align-items:center;gap:6px;padding:3px 8px;margin:0;font-size:14px;min-height:44px;min-width:56px}
.career-check{font-family:system-ui,sans-serif;line-height:1;color:var(--k-muted)}
.career-check.yes{color:var(--k-hi)}
.career-season-snapshot{margin-top:10px;border-top:1px solid var(--k-line);padding-top:10px}
.career-season-snapshot p{margin:3px 0 7px}
.career-season-snapshot h5{margin:7px 0 3px}
.career-season-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px 10px;margin:7px 0 0}
.career-season-metrics div{min-width:0;display:grid;gap:1px;border-top:1px solid var(--k-line);padding:4px 0}
.career-season-metrics dt{font-size:12px;color:var(--k-muted)}
.career-season-metrics dd{margin:0;font:650 15px/1.25 system-ui,sans-serif;font-variant-numeric:tabular-nums}
.career-home-links{display:flex;flex-wrap:wrap;gap:0 16px;margin:8px 0}
.career-quiet,.career-bottom-tab{margin:0;border:0;background:none;box-shadow:none;color:var(--k-muted);font:inherit;cursor:pointer}
.career-quiet{font-size:13px;min-height:36px;padding:3px 0;text-align:left}
.career-quiet:hover{text-decoration:underline}
.career-bottom-nav{position:fixed;left:50%;transform:translateX(-50%);bottom:var(--sn-android-nav-bottom,0px);width:min(100%,520px);z-index:6;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);background:var(--k-bar);border-top:1px solid var(--k-line);padding:0 0 env(safe-area-inset-bottom,0px)}
.career-bottom-tab{position:relative;min-width:0;min-height:48px;line-height:1.2;font-size:15px;word-break:keep-all}
.career-news-tabs{margin:8px 0 10px}
.career-news-tabs button{min-height:44px}
.career-story{display:block;width:100%;padding:14px 2px;border:0;border-bottom:1px solid var(--k-line);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;overflow-wrap:anywhere}
.career-story strong{display:block;margin:5px 0 4px;font-size:16px;line-height:1.45;word-break:keep-all}
.career-story.lead strong{font-size:21px;line-height:1.35}
.career-story:focus-visible{outline:2px solid var(--k-accent);outline-offset:-2px}
.career-story-sub{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;color:var(--k-muted);font-size:13px;line-height:1.5}
.career-story-meta{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center;margin:0;color:var(--k-muted);font-size:12px}
.career-story-star,.career-verdict.hit{color:var(--k-hi)}
.career-verdict{padding:1px 6px;border:1px solid currentColor;border-radius:4px}
.career-story-page{padding:12px 2px 24px;overflow-wrap:anywhere}
.career-story-page h2{margin:6px 0 8px;font-size:23px;line-height:1.35;word-break:keep-all}
.career-story-page h3{margin:22px 0 8px;font-size:15px}
.career-story-page>p{margin:0 0 14px;font-size:16px;line-height:1.7;word-break:keep-all}
.career-story-page>p.career-news-tag{margin:0;font-size:12px}
.career-story-page>p.career-story-deck{color:var(--k-muted);font-size:15px}
.career-story-page>p.career-story-by{padding-bottom:12px;border-bottom:1px solid var(--k-line);font-size:12px}
.career-story-table{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:0 16px;margin:0}
.career-story-table div{display:flex;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid var(--k-line);font-size:14px}
.career-story-table dt{color:var(--k-muted)}
.career-story-table dd{margin:0;font-variant-numeric:tabular-nums}
.career-comments{margin:0;padding:0;list-style:none;border-top:1px solid var(--k-line)}
.career-comments li{padding:10px 2px;border-bottom:1px solid var(--k-line)}
.career-comments li.reply{padding-left:22px}
.career-comments li>p:last-child{margin:4px 0 0;font-size:15px;line-height:1.55}

/* News and community use a compact editorial/board treatment within each existing theme. */
.career-feed-panel{min-width:0;font-family:system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif}
.career-feed-mast{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 0;border-block:1px solid var(--k-line);margin:12px 0 8px}
.career-feed-mast h2{font:750 18px/1.2 system-ui,sans-serif;margin:0;color:var(--k-fg);-webkit-text-stroke:0;text-shadow:none}
.career-fiction-tag{display:inline-block;flex:none;align-self:center;padding:3px 6px;background:var(--k-panel);color:var(--k-muted);border:1px solid var(--k-line);font:600 10px/1.2 system-ui,sans-serif;white-space:nowrap}
.career-feed-search-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center}
.career-feed-search-row .career-news-search{margin:0;border-radius:4px;background:var(--k-input);font-size:16px;min-height:44px}
.career-feed-search-row .btn{min-height:44px;margin:0;padding:3px 12px;font-size:13px}
.career-feed-tools{display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));align-items:end;gap:6px;margin:8px 0 4px}
.career-feed-select{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1 1 96px;font-size:11px;color:var(--k-muted)}
.career-feed-select select{box-sizing:border-box;width:100%;min-height:44px;background:var(--k-input);color:var(--k-fg);border:1px solid var(--k-line);border-radius:4px;padding:4px 6px;font:600 13px/1.25 system-ui,sans-serif}
.career-feed-layout{display:flex;gap:2px;align-items:center;flex:none}
.career-feed-layout .btn{min-height:44px;padding:5px 8px;margin:0;font:650 13px system-ui,sans-serif;white-space:nowrap}
.career-feed-layout .btn[aria-pressed=true]{border-color:var(--k-hi);color:var(--k-hi);background:var(--k-pick)}
.career-feed-count-row{display:flex;justify-content:space-between;align-items:center;gap:6px;margin:4px 0 6px}.career-feed-count{margin:0;color:var(--k-muted);font:600 12px/1.3 system-ui,sans-serif}
.career-feed-empty{padding:26px 8px;text-align:center;color:var(--k-muted);font-size:14px}
.career-feed-panel .career-story{box-sizing:border-box;padding:11px 4px;min-height:66px;line-height:1.45;font-family:inherit;box-shadow:none;border-radius:0}
.career-feed-panel .career-story strong{font:700 15px/1.45 system-ui,sans-serif;letter-spacing:-.015em;margin:4px 0 3px}
.career-feed-panel .career-story.lead{padding:15px 8px;background:var(--k-panel);border-left:3px solid var(--k-hi)}
.career-feed-panel .career-story.lead strong{font-size:19px;line-height:1.35}
.career-feed-panel .career-story .career-story-meta{font:500 11px/1.3 system-ui,sans-serif;gap:4px 8px}
.career-feed-panel .career-story .career-news-tag{font-size:11px}
.career-story-deck-short,.career-post-preview{display:block;line-height:1.5;color:var(--k-fg);font-size:13px;opacity:.92;white-space:pre-line}
.career-story-deck-short{font-weight:600;margin-bottom:2px}
.career-feed-panel .career-story-sub{font-size:12px;line-height:1.55}
.career-community-list{border-top:1px solid var(--k-line)}
.career-feed-panel .career-post-feed{background:var(--k-panel);padding:12px 10px;border-bottom:4px solid var(--k-bg)}
.career-feed-panel .career-post-row{padding:9px 4px;min-height:62px}
.career-post-preview{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;line-height:1.55;overflow-wrap:anywhere}
.career-post-author{margin-left:auto;white-space:nowrap;max-width:34%;overflow:hidden;text-overflow:ellipsis}
.career-post-foot{display:flex;justify-content:space-between;gap:6px;align-items:center;color:var(--k-muted);font-size:11px;margin-top:6px;font-variant-numeric:tabular-nums}
.career-post-foot>span:last-child{margin-left:auto}
.career-post-comment-preview{display:flex;gap:6px;border-left:2px solid var(--k-line);padding-left:7px;color:var(--k-muted);font-size:12px;margin:7px 0 2px;align-items:baseline}
.career-post-comment-preview b{font-size:11px;flex:none;max-width:32%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.career-post-comment-preview span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.career-feed-pages{display:flex;gap:6px;margin:10px 0 14px}
.career-feed-pages .btn{flex:1 1 auto;min-height:44px;margin:0;font-size:14px}
.career-story-page{font-family:system-ui,'Apple SD Gothic Neo','Malgun Gothic',sans-serif}
.career-story-page h2{font:750 23px/1.35 system-ui,sans-serif;color:var(--k-fg);-webkit-text-stroke:0;text-shadow:none;letter-spacing:-.02em;margin:10px 0}
.career-story-page h3{font-size:15px}
.career-story-back{min-height:44px}
.career-comments li.reply{margin-left:8px;padding-left:14px;border-left:2px solid var(--k-line)}
.career-reply-label{font-size:11px;color:var(--k-muted)}
.career-comment-sticker{display:block;width:96px;height:96px;object-fit:contain;margin:4px 0;background:transparent;flex:none}.career-comment-sticker.preview{width:48px;height:48px;margin:0}.career-post-comment-preview:has(img){align-items:center}.career-story-by{display:flex;gap:8px;flex-wrap:wrap;white-space:pre-wrap}.career-post-foot{white-space:pre-wrap}
.career-story-page .career-comments li>p{overflow-wrap:anywhere;word-break:break-word}
@media(max-width:360px){.career-feed-layout{flex:1 1 100%;justify-content:stretch}.career-feed-layout .btn{flex:1}.career-post-foot{flex-wrap:wrap}}
@media(min-width:900px){#app[data-view=news],.career-app[data-view=news],.career-shell:has(>.career-app[data-view=news])>.career-bar{max-width:740px}#app[data-view=news]>.career-bottom-nav,.career-app[data-view=news]>.career-bottom-nav{width:min(100%,740px)}.career-feed-panel .career-story strong{font-size:17px}.career-feed-panel .career-post-row{padding:10px 8px}.career-feed-panel .career-post-feed{padding:13px 14px}.career-feed-panel .career-post-preview{font-size:14px}}
.career-news-year{display:grid;grid-template-columns:56px minmax(0,1fr) 56px;gap:8px;align-items:center;text-align:center;margin:9px 0}
.career-news-year .btn{margin:0;min-height:44px;padding:4px;font-size:14px}
.career-news-heading{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.career-news-heading h1{margin:0}
.career-news-heading .btn,.career-news-modes .btn{min-height:44px;margin:0;font-size:13px;padding:6px 9px}
.career-news-modes{display:flex;gap:5px;flex-wrap:wrap;margin:10px 0}
.career-news-modes .btn[aria-pressed="true"]{color:var(--k-hi);border-color:var(--k-hi);font-weight:700}
.career-news-settings{margin:10px 0;padding:12px}
.career-news-settings h2,.career-news-settings h3{margin:12px 0 5px}
.career-news-search{box-sizing:border-box;width:100%;min-height:44px;padding:8px;margin:4px 0;font:inherit;color:inherit;background:transparent;border:1px solid var(--k-line);border-radius:6px}
.career-news-search-results{display:grid;gap:5px;margin:5px 0}
.career-news-search-results .btn{margin:0;min-height:44px;text-align:left;white-space:normal}
.career-news-search-results .btn[aria-pressed="true"]{color:var(--k-hi)}
.career-news-unread{color:var(--k-hi);font-size:10px;font-weight:800}
.career-news-actions{display:flex;gap:14px;flex-wrap:wrap}
.career-news-actions button{min-height:44px}
.career-news-actions button[aria-pressed="true"]{color:var(--k-hi)}
.career-news-list{border-top:1px solid var(--k-line)}
.career-news-item{padding:14px 2px;border-bottom:1px solid var(--k-line);min-width:0;overflow-wrap:anywhere}
.career-news-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px}
.career-news-tag{color:var(--k-hi);font-size:12px;font-weight:650}
.career-news-item h3{margin:5px 0 3px;font-size:16px;line-height:1.4;word-break:keep-all}
.career-news-item p{margin:4px 0 0;line-height:1.45}
.career-bottom-tab+.career-bottom-tab{border-left:1px solid var(--k-line)}
.career-bottom-tab[aria-current="page"]{color:var(--k-hi);box-shadow:inset 0 2px 0 var(--k-hi)}
.career-quiet:focus-visible,.career-bottom-tab:focus-visible{outline:2px solid currentColor;outline-offset:-3px}
[data-career-nav="on"]{padding-bottom:calc(64px + env(safe-area-inset-bottom,0px))}
.career-rank-filters{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
.career-rank-filters .btn{min-height:44px;margin:0;padding:4px 9px;font-size:14px}
.career-rank-filters .btn[aria-pressed="true"]{border-color:var(--k-hi);color:var(--k-hi)}
.career-leader-side{margin:8px 0}
.career-leader-side button{min-height:44px;cursor:pointer}
.career-leader-scroll{overflow-x:auto;overscroll-behavior-x:contain;margin:6px 0 12px;scroll-margin-top:54px}
.career-leader-ledger.pt{min-width:100%;width:auto;margin:0}
.career-leader-ledger.pt td,.career-leader-ledger.pt th{padding:4px;vertical-align:middle}
.career-leader-ledger.pt .l{min-width:108px;max-width:142px}
.career-leader-ledger .career-leader-rank{min-width:2.4em;color:var(--k-hi);font-variant-numeric:tabular-nums}
.career-leader-ledger tr.me td{color:var(--k-hi);background:var(--k-pick)}
.career-leader-sort{color:inherit;background:none;border:0;box-shadow:none;font:inherit;cursor:pointer;min-width:36px;min-height:34px;padding:3px 2px;word-break:keep-all}
.career-leader-side button:focus-visible,.career-leader-sort:focus-visible{outline:2px solid currentColor;outline-offset:-2px}
.career-leader-team{display:block;color:var(--k-muted);font-size:10px;line-height:1.25;margin-top:2px}
.career-leader-pages{display:flex;align-items:center;justify-content:space-between;gap:4px 10px;flex-wrap:wrap;margin-bottom:8px}
.career-leader-pages .row{gap:4px;margin:0}
.career-leader-pages button{min-height:40px;margin:0}
.career-leader-search{display:flex;gap:8px;align-items:center;margin:10px 0}
.career-leader-search input{min-width:0;flex:1;height:44px;box-sizing:border-box;padding:8px 12px;color:var(--k-fg);background:var(--k-input);border:1px solid var(--k-line);border-radius:7px;font:inherit;font-size:16px}
.career-leader-search button{min-height:44px;margin:0;white-space:nowrap}
.career-leader-search input:focus-visible{outline:2px solid var(--k-hi);outline-offset:1px}
.career-player-link{display:block;max-width:100%;min-height:34px;border:0;background:transparent;color:inherit;padding:3px 0;text-align:left;font:inherit;font-weight:700;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.career-star{display:block;width:34px;min-height:44px;margin:-4px auto -8px;padding:0;border:0;background:transparent;color:var(--k-muted);font-size:18px;line-height:1;cursor:pointer}
.career-star[aria-pressed="true"]{color:var(--k-hi)}
.career-star:focus-visible{outline:2px solid var(--k-accent);outline-offset:-4px}
.career-player-link:focus-visible{outline:2px solid var(--k-accent);outline-offset:2px}
.career-leader-ledger.srt .career-leader-rank{box-sizing:border-box;width:34px;min-width:34px;max-width:34px}
.career-leader-ledger,.stick>table{border-collapse:separate;border-spacing:0}
.career-leader-ledger.srt :is(.career-leader-rank,.l),.stick :is(th,td):first-child{position:sticky;left:0;z-index:1}
.career-leader-ledger.srt .l{left:34px;box-shadow:1px 0 0 var(--k-line)}.stick :is(th,td):first-child{box-shadow:1px 0 0 var(--k-line)}
.career-leader-ledger.srt td:is(.career-leader-rank,.l),.stick td:first-child,:where(.career-leader-ledger,.stick) th{background-color:var(--k-tbl)}
.career-leader-ledger tr.me td:is(.career-leader-rank,.l),.career-history-ledger.pt tr.me td:first-child,.stick table.records tr.pick:hover td:first-child{background:linear-gradient(var(--k-pick),var(--k-pick)) var(--k-tbl)}
.career-history-ledger td:nth-child(2),.career-history-ledger th:nth-child(2){min-width:95px}
.career-leader-filter{display:flex;align-items:center;gap:10px;margin:0 0 10px;font-size:13px;color:var(--k-muted)}
.career-leader-filter select{flex:1;min-width:0;height:44px;max-width:100%;padding:5px 8px;font:inherit;font-size:16px;border:1px solid var(--k-line);border-radius:7px;background:var(--k-input);color:var(--k-fg)}


.career-rank-table{margin-bottom:12px}
.career-rank-table table{margin:0;table-layout:auto}
.career-rank-table td:nth-child(2){text-align:left;white-space:normal;word-break:keep-all;overflow-wrap:anywhere}
.career-rank-table th:first-child,.career-rank-table td:first-child{min-width:2.25em}

.field{display:flex;flex-direction:column;gap:6px;margin:10px 0}.field input{font:inherit;font-size:16px;padding:8px 10px;border-radius:8px;border:2px solid #000;background:var(--k-input);color:var(--k-fg)}
.stats,.status,.log{list-style:none;padding:0;margin:10px 0;display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.stats li,.status li{background:var(--k-panel);border:2px solid #000;border-radius:9px;padding:6px 8px;display:flex;flex-direction:column}.stats b,.status b{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:18px}
.status{grid-template-columns:repeat(4,1fr)}.log{display:block}.log li{padding:3px 0}.notice{border-color:#ffd23f}
.chip{display:inline-block;background:linear-gradient(#ffe066,#ff9f1c);color:#3a1a00;border:2px solid #000;border-radius:999px;padding:2px 10px;font-family:'Black Han Sans',sans-serif;font-size:13px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px;margin:8px 0;background:var(--k-tbl);border:2px solid #000}
th,td{padding:5px 4px;text-align:center;border-bottom:1px solid var(--k-line);white-space:nowrap}th{color:var(--k-th);font-weight:normal;font-size:12px}
tr.me td{color:var(--k-hi)}.ver{color:var(--k-ver);font-size:12px;margin-top:24px}.portrait{display:block;image-rendering:pixelated;border:2px solid #000;border-radius:10px;background:var(--k-panel)}
.big{font-size:40px}.big-result{font-family:'Black Han Sans',sans-serif;font-size:36px;text-align:center;color:#ffe066;-webkit-text-stroke:1.5px #000;text-shadow:0 4px 0 #000;margin:8px 0}
.live-board{border:2px solid #000;border-radius:10px;margin-bottom:8px}.live-info{flex:1;text-align:right;font-size:14px}.live-info b{font-family:'Black Han Sans',sans-serif;font-weight:normal;color:var(--k-hi);margin-right:4px}
.live-zone{max-width:300px;margin:0 auto;border:2px solid #000;border-radius:10px;overflow:hidden}.zone-svg{display:block}.zone-svg rect[data-act]{cursor:pointer}
.live-msg{text-align:center;min-height:2.6em;margin:8px 0;font-size:15px}.live .ctrl{padding:6px 0;align-items:flex-end}.live .pbtns{grid-template-columns:repeat(3,46px)}
.live .pbtns button{background:rgba(10,20,30,.7)}.live .pbtns button.on{background:#ffd23f;color:#1a1a1a}.live #btnPitch{flex:1}.live-ball{width:12px;height:12px;border-radius:50%;background:#fff;position:relative}
.hero{display:flex;gap:12px;align-items:center}.hero .portrait{width:128px;height:128px;flex:none}.hero-info{flex:1;min-width:0}.hero-info h2{margin:0 0 2px}
.ovr-big{display:flex;align-items:baseline;gap:8px;margin-top:6px}.ovr-big b{font-family:'Black Han Sans',sans-serif;font-weight:normal;font-size:52px;line-height:1;color:var(--k-title);-webkit-text-stroke:1px var(--k-stroke);text-shadow:0 3px 0 var(--k-stroke)}.ovr-label{color:var(--k-muted);font-size:14px}.ovr-big small{font-size:18px}
.good{color:#ff5a5a}.bad{color:#5aa9ff}.same{color:var(--k-same)}.stats li small{font-size:13px}
.cut{text-align:center;overflow:hidden}.cut .scene{display:block;width:100%;height:auto;aspect-ratio:2/1;image-rendering:pixelated;border:2px solid #000;border-radius:9px;margin-bottom:8px;background:var(--k-panel)}.cut p{margin:6px 0 0}
.fall-banner,.champ-banner{text-align:center;font-family:'Black Han Sans',sans-serif;font-size:30px;margin:12px 0;padding:10px 6px;border:3px solid #000;border-radius:12px;animation:bannerIn .6s ease-out both}
@keyframes bannerIn{0%{transform:scale(.3);opacity:0}60%{transform:scale(1.12);opacity:1}100%{transform:scale(1);opacity:1}}
.event .scene,.event-result .scene{display:block;width:100%;height:auto;aspect-ratio:2/1;image-rendering:pixelated;border:2px solid #000;border-radius:9px;margin:4px 0 8px;background:var(--k-panel)}.event .row .btn{flex:1 1 40%}.big-text{font-size:17px;font-weight:700;margin:8px 0}
.fa-offer{align-items:center;justify-content:space-between;gap:8px;margin:6px 0;padding:6px 8px;border-radius:10px;background:rgba(0,0,0,.05)}.fa-offer p{flex:1;margin:0}.fa-over{box-shadow:inset 4px 0 0 #f08c00}.fa-low{box-shadow:inset 4px 0 0 #868e96}.fa-fair{box-shadow:inset 4px 0 0 #2f9e44}
.move-banner{text-align:center;font-family:'Black Han Sans',sans-serif;font-size:24px;margin:12px 0;padding:10px 6px;border:3px solid #000;border-radius:12px;color:#fff;background:linear-gradient(#4dabf7,#1864ab);animation:bannerIn .6s ease-out both}
.trophies{margin:6px 0;line-height:1.4}.trophy-row{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;margin:2px 0}.trophy-row .cup{font-size:18px}.trophy-row .cnt{font-weight:700;white-space:nowrap}.trophy-row .yrs{margin-left:auto;text-align:right}.badges{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}.chip.red{background:linear-gradient(#ff8787,#e03131);color:#fff}.chip.gold{background:linear-gradient(#fff3bf,#fab005)}.legend.hof{border-color:#f2b705;box-shadow:0 0 0 3px #f2b705 inset}
.trait-slots{display:flex;align-items:flex-start;gap:4px;margin:6px 0 2px}.trait-slot{background:none;border:0;padding:0;display:flex;flex-direction:column;align-items:center;gap:1px;color:#ffe08a;font:inherit;font-size:10px;line-height:1.2;cursor:pointer;width:46px}.trait-slot span{max-width:46px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.trait-slot svg{display:block}.trait-gap{width:8px;flex:none}.trait-tip{min-height:1em;margin:0 0 4px}.trait-opt{display:flex;gap:10px;align-items:center;width:100%;text-align:left;margin-top:6px;padding:8px;border-radius:10px;border:1.5px solid #3c5a5e;background:linear-gradient(#22343a,#16252a);color:#fff;font:inherit;cursor:pointer}.trait-opt svg{flex:none}.trait-opt span{display:flex;flex-direction:column;gap:2px}.trait-opt small{color:#cfe3e6;font-size:12px}
.tabs{gap:6px;margin:6px 0}table.records tr.pick{cursor:pointer}table.records tr.pick:hover td{background:var(--k-pick)}td.key{font-weight:700;-webkit-text-stroke:.4px currentColor}
.fall-banner{color:#fff;background:linear-gradient(#ff8a3d,#d9480f);text-shadow:0 2px 0 #5a2a00}.champ-banner{color:#5a2a00;background:linear-gradient(#ffe066,#f2b705)}
.stats.grow{grid-template-columns:repeat(3,1fr)}
.title-banner{text-align:center;font-family:'Black Han Sans',sans-serif;font-size:22px;margin:10px 0;padding:8px 6px;border:3px solid #000;border-radius:12px;color:#fff;background:linear-gradient(#7c4dff,#4527a0);text-shadow:0 2px 0 #1a0a4a;animation:bannerIn .6s ease-out both}
table.records td.note{white-space:nowrap;text-align:left;font-size:.6875rem;font-weight:500;line-height:1.35;-webkit-text-size-adjust:100%;text-size-adjust:100%}"""


# 본게임과 함께 쓰는 소스의 실명 문구를 배포판에서만 바꾼다. 원본 문구가 바뀌면 빌드를 멈춰 알린다.
WORDING = {
    'career/core/records.js': [('(KBO는 버림', '(국내는 버림'), ("kbo: 'KBO'", "kbo: '국내'")],
    'career/core/perks.js': [('잠실·쿠어스 필드·코메리카 파크·체이스 필드 홈런존', '정해진 구장의 홈런존'), ("label:'KBO'", "label:'국내'")],
    'career/ui/flow.js': [('// 우리 팀이', '// 내 팀이')],
    'career/ui/app.js': [('실제 기록: KBO 공개 기록 기반', '실제 기록: 공개 기록 기반'), ("'KBO 가상 시나리오", "'가상 시나리오"),
                         ("'KBO 본게임 연도별", "'본게임 연도별")],
}


def read_alias(rel):
    text = read(rel)
    for old, new in WORDING.get(rel, []):
        if text.count(old) != 1:
            sys.exit('배포판 문구 바꾸기 실패(%s): %s' % (rel, old))
        text = text.replace(old, new)
    return text


def build_files():
    scripts = [js_for_script(read('career/core/stat-profile.js'), 'stat-profile')]
    for name in CORE:
        scripts.append(js_for_script(read_alias('career/core/%s.js' % name), name))
    scripts.append('window.CareerEngineReal = ' + js_for_script(alias_engine.engine_source(), 'engine-real') + ';')
    # Standalone alias never imports the real-name database from its parent.
    sim = read('career/engine/sim.js').replace("if (typeof module === 'object' && module.exports && !globalThis.SignatureStatProfile) { require('../../assets/stat-profile.js'); require('../../assets/stat-profile-registry.js'); }\n", "")
    # The browser bundle already includes the alias stat profile and uses the local grade table.
    sim = '\n'.join(line for line in sim.split('\n') if not (
        line.startswith("if (typeof module === 'object' && module.exports && !globalThis.")
        and "require('../" in line))
    scripts.append(js_for_script(sim, 'engine'))
    scripts.append(js_for_script(read('career/adapters/alias.js'), 'alias'))
    flow = read_alias('career/ui/flow.js').replace(" || (typeof module === 'object' && module.exports ? require('../core/perks.js') : null)", "")
    scripts.append(js_for_script(flow, 'flow'))
    scripts.append(js_for_script(read('career/ui/art.js'), 'art'))
    scripts.append(js_for_script(read('career/ui/play.js'), 'play'))
    scripts.append(js_for_script(read('signature-sports/app/reaction-stickers.js'), 'reaction-stickers'))
    scripts.append(js_for_script(read('career/ui/profile.js'), 'profile'))
    scripts.append(js_for_script(read_alias('career/ui/app.js'), 'app'))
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
        '<meta name="robots" content="noindex">',
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
        '<meta http-equiv="Content-Security-Policy" content="%s">' % csp,
        '<meta name="referrer" content="no-referrer">',
        '<meta name="theme-color" content="#0f3b40">',
        '<title>%s</title>' % TITLE,
        '<link rel="manifest" href="manifest.webmanifest">',
        '<link rel="icon" href="icon.svg" type="image/svg+xml">',
        '<style>%s\n%s</style>' % (main_css(), CAREER_CSS),
        '</head>',
        '<body>',
        '<main id="app" data-version="%s"></main>' % VERSION,
    ]
    for bid, obj in blobs.items():
        parts.append('<script type="application/json" id="%s">%s</script>' % (bid, json_for_script(obj)))
    for src in scripts:
        # The helper is already embedded; omit Node-only source import guards in the standalone alias.
        src=re.sub(r"(?m)^if \(typeof module === 'object' && module\.exports && !globalThis\.N9CareerStat\) require\([^\n]+\);\n?", '', src)
        parts.append('<script>\n%s\n</script>' % src.rstrip())
    parts.append('<script>%s</script>' % BOOT.replace('__VERSION__', VERSION).replace('__TITLE__', TITLE).strip())
    parts += ['</body>', '</html>', '']
    html = '\n'.join(parts)
    manifest = {'name': TITLE, 'short_name': '배포판', 'start_url': './', 'scope': './', 'display': 'standalone',
                'background_color': '#082427', 'theme_color': '#0f3b40', 'lang': 'ko',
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

#!/usr/bin/env python3
"""Refresh v7 trait data and build the self-contained release pages."""
import base64
import csv
import gzip
import io
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "traits"))
from build_traits import build

def read(path):
    return (ROOT / path).read_text(encoding="utf-8")

def write(path, text):
    (ROOT / path).write_text(text, encoding="utf-8", newline="\n")

def compile_traits():
    trait_csv = "traits/traits.csv"
    desc = {
        "닥터K": "2스트라이크에서 특성으로 강화되는 결정구를 고르면 제구는 95(기존 유효 제구가 더 높으면 유지), 구위는 유효값 +7. 파이어볼러의 직구 계열과 경화수월의 체인지업 계열도 결정구 조건에 포함됩니다.",
        "머갈툴순": "라인업 보유자 1/2/3/4명에 따라 컨택·파워 +2/4/6/20, 홈런 확률 +1/2/3/10%p. 이 특성의 능력치 상승은 95까지 적용되며 이미 더 높은 능력치는 유지됩니다.",
        "슈퍼스타": "주자가 0/1/2/3명이면 파워 +0/3/5/10. 2·3루타가 홈런으로 바뀔 확률 0/3/5/15%. 타석에 들어서면 고유 기술명과 선수명이 전광판에 표시됩니다.",
    }
    rows = list(csv.reader(io.StringIO(read(trait_csv).lstrip("\ufeff"))))
    for row in rows:
        if row and row[0] in desc:
            row[1] = desc[row[0]]
    result = io.StringIO()
    csv.writer(result, lineterminator="\n").writerows(rows)
    write(trait_csv, "\ufeff" + result.getvalue())

    name_path = "traits/game_names.json"
    names = json.loads(read(name_path))
    season_rows = list(csv.DictReader(io.StringIO(read("data/kbo-seasons.csv"))))
    expanded = list(dict.fromkeys(names + [r["name"] for r in season_rows]))
    write(name_path, json.dumps(expanded, ensure_ascii=False) + "\n")

    overrides = json.loads(read("traits/trait_overrides.json"))
    _, report = build(ROOT / trait_csv, expanded, overrides)
    existing = read("assets/traits.js")
    pattern = re.compile(r"(?<=const TRAIT_DATA=)\[.*?\](?=;/\*TRAIT_DATA_END\*/)", re.S)
    compiled = json.loads(pattern.search(existing).group())
    previous = set(names)
    by_trait = {}
    for match in report:
        if match["how"] == "exact":
            by_trait.setdefault(match["trait"], []).extend(x for x in match["match"] if x not in previous)
    for trait in compiled:
        if trait["name"] in desc:
            trait["desc"] = desc[trait["name"]]
        trait["holders"] = list(dict.fromkeys(trait["holders"] + by_trait.get(trait["name"], [])))
    payload = json.dumps(compiled, ensure_ascii=False, separators=(",", ":"))
    write("assets/traits.js", pattern.sub(lambda _: payload, existing))

def compact_release_script(data, getter, snapshot_id=None):
    """Losslessly embed large scripts and JSON snapshots in offline pages."""
    module = getter("engine/vendor/addons/libs/fflate.module.js")
    decoder = re.sub(r"^export \{[^\n]+\n", "", module, flags=re.M)
    decoder = re.sub(r"^export\s+", "", decoder, flags=re.M)
    decoder = re.sub(r"</script", r"<\\/script", decoder, flags=re.I)
    payload = base64.b64encode(gzip.compress(data.encode("utf-8"), compresslevel=9, mtime=0)).decode("ascii")
    setup = "const el=document.createElement('script');"
    if snapshot_id is not None:
        setup += "el.type='application/json';el.id=" + json.dumps(snapshot_id) + ";"
    return ("<script>\n(()=>{\n" + decoder + "\n" + setup +
            "el.textContent=strFromU8(gunzipSync(Uint8Array.from(atob(" + json.dumps(payload) +
            "),ch=>ch.charCodeAt(0))));document.currentScript.after(el);"
            "\n})();\n</script>")


def standalone(html, getter):
    def inline_asset(match):
        path = match.group(1)
        data = getter(path)
        if len(data.encode("utf-8")) > 750*1024:
            return compact_release_script(data, getter)
        return "<script>\n" + re.sub(r"</script", r"<\\/script", data, flags=re.I) + "\n</script>"
    html = re.sub(r'<link rel="stylesheet" href="(assets/[^"?]+\.css)\?v=[^"]+">',
                  lambda m: "<style>\n" + getter(m.group(1)) + "\n</style>", html)
    html = re.sub(r'<script src="(assets/[^"?]+)\?v=[^"]+"></script>', inline_asset, html)
    # Embed the same catalog for a standalone release opened from disk.
    blocks = []
    for name in ("player-db", "player-db-schema"):
        payload = getter("data/" + name + ".json").replace("<", r"\u003c")
        if len(payload.encode("utf-8")) > 750*1024:
            blocks.append(compact_release_script(payload, getter, name + "-snapshot"))
        else:
            blocks.append(f'<script type="application/json" id="{name}-snapshot">{payload}</script>')
    html = html.replace('<datalist id="clubs">', "\n".join(blocks) + '<datalist id="clubs">', 1)
    html = html.replace('src="engine/', 'src="../engine/')
    return re.sub(r'(href=")(?=manifest\.json|icons/)', r"\1../", html)

def pages():
    html = read("index.html")
    release = standalone(html, read)
    write("versions/next.html", release)
    version = re.search(r'class="ver">(v[\d.]+)<', html)[1]
    write(f"versions/{version}.html", release)
    source = html.replace('src="assets/', 'src="../assets/').replace('data/kbo-seasons.csv', '../data/kbo-seasons.csv')
    source = source.replace('href="assets/', 'href="../assets/').replace('src="engine/', 'src="../engine/')
    source = source.replace('href="manifest.json"', 'href="../manifest.json"').replace('href="icons/', 'href="../icons/')
    write(f"versions/{version}.src.html", source)

if __name__ == "__main__":
    if "traits" in sys.argv:
        compile_traits()
    if "pages" in sys.argv:
        pages()

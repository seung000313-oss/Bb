#!/usr/bin/env python3
"""Offline deployment gate: verify generated artifacts and /verx pins against a known Git base."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import re
import subprocess
from urllib.request import urlopen

import build_career_real as career
import build_v7_release as release

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("base", help="exact known base commit already present in the checkout")
parser.add_argument("--live", action="store_true", help="also compare the public GitHub Pages runtime files")
args = parser.parse_args()
root = release.ROOT
rev = subprocess.check_output(["git", "rev-parse", "--verify", args.base + "^{commit}"], cwd=root, text=True).strip()

def git(*cmd):
    return subprocess.check_output(["git", *cmd], cwd=root)

def baseline(path):
    return git("show", rev + ":" + path)

def actual(path):
    return (root / path).read_bytes()

def pins(html):
    return re.findall(rb'class="ver">[^<]+|(?:src|href)="[^"\n]+\?[^"\n]+"', html)

if pins(baseline("index.html")) != pins(actual("index.html")):
    parser.exit(1, "/verx: version label or versioned asset URLs changed\n")
for p in ("sw.js", "manifest.json", "versions/VERSIONS.md"):
    if baseline(p) != actual(p):
        parser.exit(1, "/verx: " + p + " changed\n")

generated = {}
release.write = lambda path, value: generated.__setitem__(path, value.encode("utf-8"))
release.pages()
generated["assets/career.js"] = career.build_bundle().encode("utf-8")
for path, expected in generated.items():
    if actual(path) != expected:
        parser.exit(1, "rebuild required: " + path + "\n")
for path in ["index.html", "assets/gacha.js", "assets/gacha.css", *generated]:
    print(hashlib.sha256(actual(path)).hexdigest(), path)
print("/verx pins and generated artifacts verified against " + rev[:12])

if args.live:
    live_root = "https://seung000313-oss.github.io/Bb/"
    runtime = ("index.html", "assets/career.js", "assets/manager.js", "assets/gacha.js", "assets/gacha.css",
               "defense-preview/career/index.html", "defense-preview/career/mobile/index.html")

    def verify_public(path):
        expected = actual(path)
        digest = hashlib.sha256(expected).hexdigest()
        try:
            with urlopen(live_root + path + "?verx-proof=" + digest[:12], timeout=15) as response:
                observed = response.read(len(expected) + 1)
        except OSError as e:
            return False, path + ": " + str(e)
        return (observed == expected, path)

    with ThreadPoolExecutor(max_workers=4) as pool:
        checked = list(pool.map(verify_public, runtime))
    for ok, name in checked:
        print(("live OK " if ok else "live NOT verified ") + name)
    if not all(ok for ok, _ in checked):
        parser.exit(1, "Public Pages has not been verified for this build.\n")

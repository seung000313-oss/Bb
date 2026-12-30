#!/usr/bin/env python3
"""Build offline Nine stat registry from the additive player-db profiles.

Usage: python tools/build_stat_profiles.py [--check]
Does not reassign skills, ratings or traits. If import/edit changed a profile, rebuild
the registry before publishing. Existing player saves keep their own trained ratings.
"""
import argparse, collections, json, pathlib, re, sys
from build_running_profiles import build_running
ROOT=pathlib.Path(__file__).resolve().parent.parent
CODES=['neutral','position-prior','existing-rating','kbo-season-proxy','manual','generated','trained']
KEYS={'B':['acceleration','fieldReaction','catching','throwPower','fieldRange'],'P':['fieldReaction','tempo','pickoff','mental']}
def compact(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'))
def build(db):
    by_db={}; candidates=collections.defaultdict(list)
    for row in db['players']:
        role='P' if row['isP'] else 'B'; ks=KEYS[role]; sp=row.get('statProfile')
        if not sp:continue # old imports may use runtime neutral/position defaults
        if sp.get('v')!=1 or set(sp['stats'])!=set(ks) or set(sp['source'])!=set(ks):raise ValueError(row['dbId'])
        if row['dbId'] in by_db:raise ValueError('duplicate '+row['dbId'])
        if any(not isinstance(sp['stats'][k],int) or not 20<=sp['stats'][k]<=99 for k in ks):raise ValueError(row['dbId'])
        by_db[row['dbId']]=[[sp['stats'][k] for k in ks],[CODES.index(sp['source'][k]) for k in ks],sp.get('seasonRef')]
        if sp.get('seasonRef'):
            pid,year,team=sp['seasonRef']
            name=re.sub(r"^'\d{2}\s+",'',row['name']).strip()
            candidates[(year,team,role,name)].append(row['dbId'])
        elif row['team'] in ('삼성','LG','두산','KT','SSG','NC','한화','롯데','KIA','키움') and row['name'].startswith("'26 "):
            candidates[(2026,row['team'],role,row['name'][4:].strip())].append(row['dbId'])
    by_identity={compact(k):v[0] for k,v in candidates.items() if len(v)==1}
    return '/* Generated from approved additive stat profiles; do not edit. */\nSignatureStatProfile.register('+compact(by_db)+','+compact(by_identity)+','+compact(build_running(db))+');\n'
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--check',action='store_true');args=ap.parse_args()
    db=json.loads((ROOT/'data/player-db.json').read_text())
    out=ROOT/'assets/stat-profile-registry.js';generated=build(db)
    if args.check:
        if not out.exists() or out.read_text()!=generated:sys.exit('stat registry outdated')
        print('stat registry current')
    else:out.write_text(generated)
if __name__=='__main__':main()

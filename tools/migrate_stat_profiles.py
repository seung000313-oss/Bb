#!/usr/bin/env python3
"""Deterministic model estimates; never claim unobserved fielding/pitching skills were measured."""
import argparse,json,re,collections,math,pathlib
ROOT=pathlib.Path(__file__).resolve().parent.parent
DB_FILE=ROOT/'data/player-db.json'
db=json.loads(DB_FILE.read_text()); hist=json.loads((ROOT/'career/data/kbo-player-history.json').read_text())
byid=collections.defaultdict(list);byname=collections.defaultdict(list)
for key,rows in hist['players'].items():
 role=key[-1].upper()
 for row in rows:
  year,team,name,*values=row
  record=(key,year,team,name,dict(zip(hist['columns'][role],values)))
  byid[(key,year,team)].append(record); byname[(role,year,team,name)].append(record)
def match(p):
 team=p['team']; tm=re.fullmatch(r'(\d{4})\s+(.+)',team)
 nm=re.match(r"^'(\d{2})\s+(.+)$",p['name'])
 if tm: year=int(tm[1]); team=tm[2]
 elif nm: year=int(nm[1])+2000 if int(nm[1])<50 else int(nm[1])+1900
 else: return None
 name=nm[2] if nm else p['name']; role='P' if p['isP'] else 'B'
 if nm and year%100!=int(nm[1]): return None
 pid=str(p.get('playerId',''))
 if pid.isdigit():
  records=byid.get((f'k{pid}-{role.lower()}',year,team),[])
  if len(records)==1:return records[0]
  if len(records)>1:return None
 records=byname.get((role,year,team,name),[])
 return records[0] if len(records)==1 and (not pid.isdigit() or records[0][0].startswith('k'+pid+'-')) else None
def r(v):return max(20,min(99,round(v)))
def num(value,default):
 return value if isinstance(value,(int,float)) and math.isfinite(value) else default
def make(p):
 h=match(p); stats={}; source={}
 def put(k,v,s):stats[k]=r(v);source[k]=s
 if p['isP']:
  # Pitch selection and velocity separation are model proxies for changing pace,
  # not observed delivery time. Pickoff and reaction have no reliable source.
  put('fieldReaction',70,'neutral')
  pitches=[a.get('v') for a in (p.get('arsenal') or []) if isinstance(a.get('v'),(int,float)) and 60<=a['v']<=175]
  if len(pitches)>=2:
   gap=max(pitches)-min(pitches)
   tempo=max(58,min(84,70+(gap-15)*.55+(min(5,len(pitches))-3)*1.2))
   put('tempo',tempo,'existing-rating')
  else:put('tempo',70,'neutral')
  put('pickoff',70,'neutral')
  # Saves/holds indicate high-pressure role experience, not measured psychological
  # ability or clutch success. Only a small positive prior with shrinkage.
  if h and num(h[4].get('g'),0)>=15:
   q=h[4]; games=q['g']; exposure=num(q.get('sv'),0)+num(q.get('hld'),0)
   put('mental',70+min(7,12*exposure/(games+20)),'kbo-season-proxy' if exposure else 'neutral')
  else:put('mental',70,'neutral')
 else:
  pos=p.get('pos') or next(iter(p.get('nat') or []),'')
  # Position priors model expected movement role, not individually observed fielding performance.
  role={'C':(65,72,72,70,58),'1B':(65,70,72,67,65),'2B':(72,74,70,68,74),'3B':(68,74,70,74,69),'SS':(74,75,70,74,76),'LF':(71,70,70,72,73),'CF':(75,72,70,73,77),'RF':(70,70,70,76,72)}
  a,f,c,t,g=role.get(pos,(70,70,70,70,70))
  s='position-prior' if pos in role else 'neutral'
  if isinstance(p.get('speed'),(int,float)):
   put('acceleration',a+(p['speed']-65)*.40,'existing-rating')
  elif h and num(h[4].get('pa'),0)>=100:
   q=h[4]; pa=q['pa']; # rate shrink to league-independent conservative neutral prior
   # stolen base attempts indicate movement propensity, not measured sprint speed
   attempts=num(q.get('sb'),0)+num(q.get('cs'),0)
   delta=max(-7,min(9,(attempts/pa-.025)*140))*pa/(pa+250)
   put('acceleration',a+delta,'kbo-season-proxy')
  else:put('acceleration',a,s)
  put('fieldReaction',f,s);put('catching',c,s);put('throwPower',t,s);put('fieldRange',g,s)
 out=dict(p); out['statProfile']={'v':1,'stats':stats,'source':source}
 if h: out['statProfile']['seasonRef']=[h[0],h[1],h[2]]
 return out

def main():
 ap=argparse.ArgumentParser(description='Add missing game-model profiles, never overwrite existing edited or trained ratings.')
 ap.add_argument('--apply',action='store_true',help='Write only missing profiles and rebuild registry; default is a read-only check.')
 a=ap.parse_args()
 missing=[p for p in db['players'] if 'statProfile' not in p]
 print(f'{len(db["players"])} cards, {len(missing)} missing stat profiles')
 if not a.apply:
  return 1 if missing else 0
 if not missing:return 0
 result={**db,'players':[make(p) if 'statProfile' not in p else p for p in db['players']]}
 # Use the usual version-controlled data inputs, preserving all unrelated fields.
 tmp=DB_FILE.with_suffix('.stat-profile.tmp')
 tmp.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')))
 tmp.replace(DB_FILE)
 from build_stat_profiles import build
 (ROOT/'assets/stat-profile-registry.js').write_text(build(result))
 return 0
if __name__=='__main__':raise SystemExit(main())

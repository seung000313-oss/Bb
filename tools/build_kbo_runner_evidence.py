#!/usr/bin/env python3
"""Build KBO-only supplementary runner evidence from the already-documented kbo-compare dataset.
Usage: python build_kbo_runner_evidence.py <source HTML> <player-db.json> <existing runner-evidence.json> <output JSON>
Output is a mergeable fragment (sources and byCard), never mutates player DB.
"""
import json,re,sys,hashlib,collections,pathlib
source=pathlib.Path(sys.argv[1]).read_bytes()
hist=json.load(open(pathlib.Path(sys.argv[2]).parent.parent/'career/data/kbo-player-history.json'))
current_refs={(pid,y,t) for pid,records in hist['players'].items() if pid.endswith('-b') for y,t,*_ in records}
db=json.load(open(sys.argv[2])); old=json.load(open(sys.argv[3]))
obj=json.loads(re.search(r'<script[^>]+id=["\']kbo-data["\'][^>]*>(.*?)</script>',source.decode(),re.S)[1])['bat']
rows=[dict(zip(obj['cols'],r)) for r in obj['rows']]
def name(n):
 return re.sub(r'[\s.]','',re.sub(r'\(타(?:자)?\)$','',str(n)).strip())
def team(t):
 t=re.sub(r'^\d{4}\s+','',t).strip()
 # Historical franchises changed labels; only same-season equivalent names.
 return {'SK':'SSG','OB':'두산','해태':'KIA','우리':'키움','넥센':'키움','히어로즈':'키움','서울':'키움'}.get(t,t)
def year(p):
 m=re.match(r"^'(\d{2})\s+(.+)$",p['name'])
 if not m:return None,None
 return int(m[1])+(2000 if int(m[1])<50 else 1900),name(m[2])
def is_kbo(p):
 return not p.get('isP') and not p.get('overseas') and not p['team'].startswith(('MLB','NPB')) and p['team'] not in ('09 WBC 일본','09 WBC 대한민국','08 베이징 대한민국')
byid=collections.defaultdict(list); byname=collections.defaultdict(list); byref={}
for r in rows:
 byid[(str(r['Id']),r['Season'])].append(r)
 byname[(name(r['Player']),r['Season'])].append(r)
 byref[(f"k{r['Id']}-b",r['Season'],r['Team'])]=r
def consistent(p,r):
 # game records are strongly distinguishing; allow .001 difference from rounding
 g=p.get('games'); hr=p.get('hr'); avg=p.get('avg')
 return g==r['G'] and hr==r['HR'] and (avg is not None and abs(avg-r['H']/max(1,r['AB']))<=.0011)
def match(p):
 y,n=year(p); ref=p.get('statProfile',{}).get('seasonRef')
 if ref and tuple(ref) in byref:
  return byref[tuple(ref)],'existing-seasonRef'
 if y is None:return None,'undated'
 if p.get('playerId') is not None:
  rr=byid[(str(p['playerId']),y)]
  rr=[r for r in rr if name(r['Player'])==n and (team(r['Team'])==team(p['team']) or ('올스타' in p['team'] and consistent(p,r)))]
  if len(rr)==1:return rr[0],'playerId-season'
 rr=[r for r in byname[(n,y)] if team(r['Team'])==team(p['team']) and consistent(p,r)]
 if len(rr)==1:return rr[0],'validated-season-team-name-stats'
 if '올스타' in p['team']:
  rr=[r for r in byname[(n,y)] if consistent(p,r)]
  if len(rr)==1:return rr[0],'validated-allstar-season-name-stats'
  rr=byname[(n,y)]
  if len(rr)==1:return rr[0],'unique-allstar-season-name'
 return None,'unmatched'
e={'sources':{'KBO_All_Seasons':'https://github.com/hnb0229/kbo-compare/blob/main/docs/index.html'},'sourceSha256':hashlib.sha256(source).hexdigest(),'byCard':{}}
methods=collections.Counter(); missing=[]; small=0
for p in db['players']:
 if not is_kbo(p):continue
 r,m=match(p);methods[m]+=1
 if not r:missing.append((p['name'],p['team'],p.get('playerId'),p.get('games'),p.get('avg'),p.get('hr')));continue
 if r['G']<8:small+=1
 val={'season':r['Season'],'sb':r['SB'],'cs':r['CS'],'g':r['G'],'pa':r['PA'],'playerId':str(r['Id']),'team':r['Team'],'source':'KBO_All_Seasons','match':m}
 if p['dbId'] in old['byCard']:
  # do not overwrite existing explicitly validated evidence
  continue
 # direct exact existing refs already consumed by existing history; supplement only when the ref is new
 if r['G']>=8 and not (ref:=p.get('statProfile',{}).get('seasonRef') and tuple(p['statProfile']['seasonRef']) in current_refs):
  e['byCard'][p['dbId']]=val
print('match methods',methods,'g<8',small,'new evidence',len(e['byCard']))
print('unmatched',missing[:100])
pathlib.Path(sys.argv[4]).write_text(json.dumps(e,ensure_ascii=False,indent=2)+'\n')

"""Build supplementary game-model baserunning floors from matched season evidence.
All legacy speed and OVR inputs are preserved, including authored >99 cards.
"""
import csv, json, pathlib, math, re, collections
ROOT=pathlib.Path(__file__).resolve().parent.parent
def normal(n):return re.sub(r'[\s.\-]', '', re.sub(r"^'\d{2}\s+",'',n)).lower().removesuffix('(타)').replace('크로우암스트롱','크로암스트롱').replace('주니오르카미네로','주니어카미네로').replace('데라크루즈','데라크루즈')
def bound(v,a,b):return min(b,max(a,v))
def number(v):
 try:return float(v)
 except (ValueError,TypeError):return None
def build_running(db):
 hist=json.loads((ROOT/'career/data/kbo-player-history.json').read_text())
 records={(pid,y,t):dict(zip(hist['columns']['B'],data)) for pid,rows in hist['players'].items() if pid.endswith('-b') for y,t,n,*data in rows}
 overseas={}
 for f in (ROOT/'data/overseas').glob('*.csv'):
  with f.open() as out:
   for r in csv.DictReader(out):
    if r['type']=='B':overseas[(r['team_id'],normal(r['name']))]=r
 ev=json.loads((ROOT/'data/runner-evidence.json').read_text()) if (ROOT/'data/runner-evidence.json').exists() else {}
 verified=ev.get('byCard',{})
 result={}; candidates=collections.defaultdict(list)
 for p in db['players']:
  if p['isP']:continue
  ref=p.get('statProfile',{}).get('seasonRef')
  q=records.get(tuple(ref)) if ref else None
  row=overseas.get((p.get('overseas'),normal(p['name'])))
  record=verified.get(p['dbId'])
  if q:sb,cs,g,pa=q.get('sb'),q.get('cs'),q.get('g'),q.get('pa')
  elif row:sb,cs,g,pa=number(row['sb']),None,number(row['g']),None
  elif record:sb,cs,g,pa=record['sb'],record.get('cs'),record.get('g'),record.get('pa')
  else:continue
  if record:sb,cs,g,pa=record['sb'],record.get('cs'),record.get('g'),record.get('pa')
  if not isinstance(sb,(int,float)) or not isinstance(g,(int,float)) or g<8 or sb<0:continue
  # Steals per 144 games with 25-game shrinkage for small samples.
  pace=144*sb/(g+25)
  floor=round(bound(66+32*(1-math.exp(-pace/19)),45,99)) if sb>=7 and pace>=10 else 0
  if sb>=40:floor=max(floor,94)
  if sb>=60:floor=max(floor,97)
  if record and isinstance(record.get('floor'),int):floor=max(floor,record['floor'])
  actual_pace=pace
  # Attempt frequency and success rate are separate. Unknown CS never creates a success bonus.
  skill=0
  if isinstance(cs,(int,float)) and sb+cs>=8:
   success=(sb+12*.74)/(sb+cs+12)
   skill=round(bound((success-.74)*.22,-.045,.045),4)
  attempt=round(bound(.92+(pace/42)*.35,.90,1.35),3) if sb>=7 else 1
  result[p['dbId']]=[floor,skill,attempt,p.get('speed')]
  if row and p.get('speed') is not None and p.get('games') is not None:
   candidates[(normal(p['name']),p.get('games'),p.get('avg'),p.get('hr'))].append((p,result[p['dbId']]))
   # same season club card floor also used by its teamless all-star duplicate.
 for p in db['players']:
  if p['isP'] or p['dbId'] in result or p.get('overseas'):continue
  if p['team'] not in ('MLB All Star','NPB All Star'):continue
  matches=candidates.get((normal(p['name']),p.get('games'),p.get('avg'),p.get('hr')),[])
  if len(matches)==1:
   q,r=matches[0];result[p['dbId']]=[max(r[0],min(99,round(q['speed']+10))),r[1],r[2],p.get('speed')]
 return result

#!/usr/bin/env python3
"""Deterministic model estimates; never claim unobserved fielding/pitching skills were measured."""
import argparse,json,re,collections,math,pathlib,hashlib
ROOT=pathlib.Path(__file__).resolve().parent.parent
DB_FILE=ROOT/'data/player-db.json'
db=json.loads(DB_FILE.read_text()); hist=json.loads((ROOT/'career/data/kbo-player-history.json').read_text())
field_file=ROOT/'manager/data/fielding-2026.json'
field2026=json.loads(field_file.read_text()).get('byPlayerId',{}) if field_file.exists() else {}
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
# Game-model estimates, not measured real-world reaction, acceleration or mentality.
# Stable individual offsets are deliberately secondary to role, ratings, observed
# season exposure and existing card traits. A player's identity is reused across seasons.
PRIORS={'C':(53,75,82,77,51),'1B':(58,69,79,61,57),'2B':(75,79,73,65,78),'3B':(65,78,72,81,66),'SS':(78,82,73,80,81),'LF':(74,70,68,72,73),'CF':(82,76,73,77,85),'RF':(71,70,69,83,74),'DH':(55,58,58,59,52),'PR':(88,66,65,65,77),'IF':(69,74,72,72,73),'OF':(74,70,70,76,76)}
POS_ALIAS={'포수':'C','내야수':'IF','외야수':'OF','지명타자':'DH','1루수':'1B','2루수':'2B','3루수':'3B','유격수':'SS','중견수':'CF','좌익수':'LF','우익수':'RF'}
def clip(x,a,b):return min(b,max(a,x))
def offset(identity,key,scale=8):
 # Triangular bounded residual, not measured scouting data.
 u=hashlib.sha256((identity+'|'+key).encode()).digest()
 return ((u[0]+u[1])/255-1)*scale
def boost(traits,mapping):
 return max((v for k,v in mapping.items() if k in traits),default=0)
def make(p):
 old=p.get('statProfile',{});h=match(p); q=h[4] if h else {}; stats={}; source={}
 ident=(h[0] if h else str(p.get('playerId') or re.sub(r"^'\d{2}\s+",'',p['name']))+('P' if p['isP'] else 'B'))
 traits=set(p.get('dbTraits') or [])
 def put(k,v,s):
  # Explicitly authored and trained stats stay untouched.
  if old.get('source',{}).get(k) in ('manual','trained','generated'):stats[k]=old['stats'][k];source[k]=old['source'][k];return
  if p['isP']:
   if k=='tempo':v-=4
  else:
   if k=='acceleration':v=70+(v-64)*.86
   elif k=='fieldRange':v=70+(v-67)*.78
   elif k=='fieldReaction':v-=2
   elif k=='catching':v-=2
   elif k=='throwPower':v-=1
  stats[k]=r(v);source[k]=s
 def j(k,n=10):return offset(ident,k,n)
 if p['isP']:
  ctl=num(p.get('control'),65);stuff=num(p.get('stuff'),65);stamina=num(p.get('stamina'),60)
  g=max(0,num(q.get('g'),num(p.get('games'),0))); outs=max(0,num(q.get('outs'),0))
  # Workload and relief role are exposure proxies, not direct fielding or mental measurements.
  exp=clip((math.log1p(g)-3.2)*3,-7,6)
  repeat=clip((math.log1p(outs)-4.8)*2,-5,5) if outs else 0
  press=clip(20*(num(q.get('sv'),0)+num(q.get('hld'),0))/(g+15),0,12)
  pitches=[a.get('v') for a in (p.get('arsenal') or []) if isinstance(a.get('v'),(int,float)) and 60<=a['v']<=175]
  gap=(max(pitches)-min(pitches)) if len(pitches)>=2 else 15
  variety=min(5,len(pitches));ground=any('싱커' in str(a.get('n','')) or '투심' in str(a.get('n','')) for a in p.get('arsenal') or [])
  put('fieldReaction',69+(ctl-65)*.28+(stuff-65)*.12+exp*.5+(3 if ground else 0)+j('fieldReaction',14),'existing-rating')
  put('tempo',70+(ctl-65)*.30+(gap-15)*.65+(variety-3)*2.2+repeat*.4+boost(traits,{'변칙 템포':13,'팔색조':9,'매덕스':6,'칼제구':8,'완투 본능':5})+j('tempo',11),'existing-rating')
  put('pickoff',68+(ctl-65)*.42+(4 if p.get('hand')=='L' else 0)+exp*.28+boost(traits,{'매덕스':4,'칼제구':6,'변칙 템포':3})+j('pickoff',15),'existing-rating')
  put('mental',67+(ctl-65)*.17+(stuff-65)*.31+exp*.5+repeat*.45+press+boost(traits,{'파이널보스':9,'돌부처':13,'가을사나이':10,'완투 본능':6,'불사조':9,'괴물':6})+j('mental',10),'kbo-season-proxy' if h else 'existing-rating')
 else:
  pos=p.get('pos') or next(iter(p.get('nat') or []),'') or POS_ALIAS.get(p.get('regPos'),'')
  if pos not in PRIORS:pos=POS_ALIAS.get(p.get('regPos'),'')
  a,f,c,t,g=PRIORS.get(pos,(68,68,68,68,68))
  contact=num(p.get('contact'),55);power=num(p.get('power'),50);speed=p.get('speed')
  games=max(0,num(q.get('g'),num(p.get('games'),0)));pa=max(0,num(q.get('pa'),0))
  exp=clip((math.log1p(games)-3.8)*4,-9,6)
  # Speed is already authored for some cards; otherwise baserunning attempts per
  # game/PA have a shrinkage prior. Triples provide a small secondary movement signal.
  attempts=num(q.get('sb'),0)+num(q.get('cs'),0)
  run=clip((attempts/(pa+90)-.025)*260,-7,15) if pa else 0
  run+=clip((num(q.get('d3'),0)/(pa+80)-.003)*300,-1,4) if pa else 0
  explicit= isinstance(speed,(int,float)) and math.isfinite(speed)
  move=(speed-65)*.78 if explicit else run
  if explicit:move+=run*.18
  # Role/trait fit is meaningful; offensive power is only a weak arm-strength proxy.
  base_move=boost(traits,{'대도':10,'스틸러':11,'대주자':14,'슈퍼소닉':18,'전문대주자':18,'원조 대도':18,'바람의아들':18})
  # Position experience is not fielding percentage; do not invent catches/errors.
  fieldexp=0
  if h and h[1]==2026:
   rec=field2026.get(h[0][1:].split('-')[0],{})
   inn=sum(num(v.get('outs'),0) for v in rec.values())
   if inn:fieldexp=clip((inn-900)/600,0,5)
  multi=min(3,len(set(p.get('nat') or [])-{'DH','PR','IF','OF'}))
  reactbonus=boost(traits,{'수비왕':13,'내야 사령관':11,'센터라인 지배자':10,'코너 날개':8,'철통 보안':8,'지명수비':12})
  catchbonus=boost(traits,{'수비왕':13,'내야 사령관':8,'센터라인 지배자':8,'코너 날개':8,'철통 보안':12,'지명수비':11})
  armbonus=boost(traits,{'철통 보안':13,'내야 사령관':9,'수비왕':10,'코너 날개':6,'지명수비':7})
  rangebonus=boost(traits,{'수비왕':13,'센터라인 지배자':12,'내야 사령관':11,'코너 날개':9,'지명수비':11})
  put('acceleration',a+move+base_move+exp*.2+j('acceleration',10),'existing-rating' if explicit or base_move else 'kbo-season-proxy' if h and pa else 'position-prior')
  put('fieldReaction',f+(contact-55)*.22+exp*.45+fieldexp+multi*.8+reactbonus+j('fieldReaction',13),'existing-rating' if reactbonus else 'position-prior')
  put('catching',c+(contact-55)*.16+exp*.6+fieldexp+multi*.65+catchbonus+j('catching',14),'existing-rating' if catchbonus else 'position-prior')
  put('throwPower',t+(power-50)*.19+exp*.32+fieldexp*.2+armbonus+j('throwPower',15),'existing-rating' if armbonus else 'position-prior')
  put('fieldRange',g+move*.58+exp*.42+fieldexp+multi*1.0+base_move*.35+rangebonus+j('fieldRange',12),'existing-rating' if explicit or rangebonus or base_move else 'position-prior')
 out=dict(p);out['statProfile']={'v':1,'stats':stats,'source':source}
 if h:out['statProfile']['seasonRef']=[h[0],h[1],h[2]]
 elif old.get('seasonRef'):out['statProfile']['seasonRef']=old['seasonRef']
 return out

def main():
 ap=argparse.ArgumentParser(description='Add missing game-model profiles, never overwrite existing edited or trained ratings.')
 ap.add_argument('--apply',action='store_true',help='Write only missing profiles and rebuild registry; default is a read-only check.')
 ap.add_argument('--rebalance',action='store_true',help='Recalculate model-estimated stats; preserve manual and trained values. Requires --apply to write.')
 a=ap.parse_args()
 missing=[p for p in db['players'] if 'statProfile' not in p]
 print(f'{len(db["players"])} cards, {len(missing)} missing stat profiles')
 if not a.apply:
  return 1 if missing else 0
 if not missing and not a.rebalance:return 0
 result={**db,'players':[make(p) if a.rebalance or 'statProfile' not in p else p for p in db['players']]}
 # Use the usual version-controlled data inputs, preserving all unrelated fields.
 tmp=DB_FILE.with_suffix('.stat-profile.tmp')
 tmp.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')))
 tmp.replace(DB_FILE)
 from build_stat_profiles import build
 (ROOT/'assets/stat-profile-registry.js').write_text(build(result))
 return 0
if __name__=='__main__':raise SystemExit(main())

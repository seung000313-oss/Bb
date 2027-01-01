"""Calibrate named NBA stars only; preserve identity/roster order and raw archived records.
Ratings are gameplay estimates, not official NBA or external video-game ratings.
Source: NBA official 2023-24/2024-25/2025-26 All-NBA and 2026 All-Star
selection; MVP finalists, existing SportsDataverse NBA Stats mirror season aggregates.
Currents use 2025-26 plus recent honors; no unsupported 2026-27 season forecast.
Run on imported datasets; --check checks idempotency.
"""
import argparse, json, math, unicodedata
from pathlib import Path
from collections import Counter
P=Path(__file__).resolve().parents[1]/'data'/'five'
N=lambda x: ''.join(c.lower() for c in unicodedata.normalize('NFKD',x) if c.isalnum())
def read(p):return json.loads((P/p).read_text())
def parse(s):return {N(n):i for i,line in enumerate(s.splitlines(),1) for n in line.split('|')}
ALL={
'2023-24':parse('''Giannis Antetokounmpo|Luka Dončić|Shai Gilgeous-Alexander|Nikola Jokić|Jayson Tatum
Jalen Brunson|Anthony Davis|Kevin Durant|Anthony Edwards|Kawhi Leonard
Devin Booker|Stephen Curry|Tyrese Haliburton|LeBron James|Domantas Sabonis'''),
'2024-25':parse('''Giannis Antetokounmpo|Shai Gilgeous-Alexander|Nikola Jokić|Donovan Mitchell|Jayson Tatum
Jalen Brunson|Stephen Curry|Anthony Edwards|LeBron James|Evan Mobley
Cade Cunningham|Tyrese Haliburton|James Harden|Karl-Anthony Towns|Jalen Williams'''),
'2025-26':parse('''Shai Gilgeous-Alexander|Nikola Jokić|Victor Wembanyama|Luka Dončić|Cade Cunningham
Jaylen Brown|Kawhi Leonard|Donovan Mitchell|Kevin Durant|Jalen Brunson
Tyrese Maxey|Jamal Murray|Jalen Johnson|Jalen Duren|Chet Holmgren''')}
MVP={
'2023-24':{N('Nikola Jokić'):97,N('Shai Gilgeous-Alexander'):96,N('Luka Dončić'):96},
'2024-25':{N('Shai Gilgeous-Alexander'):97,N('Nikola Jokić'):96,N('Giannis Antetokounmpo'):96},
'2025-26':{N('Shai Gilgeous-Alexander'):98,N('Nikola Jokić'):97,N('Victor Wembanyama'):97}}
ALLSTAR26={N(n) for n in '''Giannis Antetokounmpo|Jaylen Brown|Jalen Brunson|Cade Cunningham|Tyrese Maxey|Scottie Barnes|Jalen Duren|Jalen Johnson|Donovan Mitchell|Norman Powell|Pascal Siakam|Karl-Anthony Towns|Stephen Curry|Luka Dončić|Shai Gilgeous-Alexander|Nikola Jokić|Victor Wembanyama|Deni Avdija|Devin Booker|Kevin Durant|Anthony Edwards|Chet Holmgren|LeBron James|Jamal Murray|Alperen Sengun|Brandon Ingram|De’Aaron Fox'''.split('|')}
# Role references are editorial gameplay estimates, not independently measured
# attributes. The target is reached via interpolation rather than copying every
# value into every player. Preserve weaker traits and the current position.
ROLE_REFERENCE={
'Shai Gilgeous-Alexander': [86,99,98,92,99,94,88,69],
'Nikola Jokić':[87,96,99,99,87,67,85,99],
'Victor Wembanyama':[83,91,98,82,81,84,99,99],
'Luka Dončić':[91,96,95,99,98,84,78,87],
'Cade Cunningham':[84,93,92,98,95,86,84,76],
'Giannis Antetokounmpo':[64,88,99,90,92,95,99,99],
'Jaylen Brown':[87,92,94,86,90,92,89,78],
'Kawhi Leonard':[87,96,93,83,90,81,96,82],
'Donovan Mitchell':[91,94,93,90,95,91,82,65],
'Kevin Durant':[93,99,95,87,93,77,84,82],
'Jalen Brunson':[91,95,92,93,98,87,75,57],
'Tyrese Maxey':[88,91,92,91,95,96,77,58],
'Jamal Murray':[93,93,89,91,95,88,78,65],
'Jalen Johnson':[78,84,94,94,89,87,87,92],
'Jalen Duren':[42,75,98,76,73,80,91,98],
'Chet Holmgren':[83,86,93,79,81,78,98,94],
'Stephen Curry':[99,98,90,91,99,86,75,59],
'Anthony Edwards':[91,91,98,83,92,96,86,72],
'Jayson Tatum':[91,94,96,90,91,85,90,86],
'LeBron James':[86,91,94,97,90,79,84,86],
'Evan Mobley':[77,82,93,81,80,82,97,93],
'Tyrese Haliburton':[94,87,85,99,96,86,73,61],
'James Harden':[89,87,82,98,97,79,72,73],
'Karl-Anthony Towns':[94,91,93,79,78,68,77,99],
'Jalen Williams':[84,88,93,88,91,87,90,75],
'Anthony Davis':[66,89,97,77,76,77,97,97],
'Devin Booker':[91,97,90,92,93,86,77,60],
'Scottie Barnes':[77,84,90,92,88,83,93,88],
'Deni Avdija':[80,84,90,88,87,85,82,79],
'Pascal Siakam':[84,91,94,84,86,85,85,84],
'Alperen Sengun':[71,91,96,92,86,71,82,91],
'Norman Powell':[91,86,84,73,84,84,72,58],
'Brandon Ingram':[86,91,85,85,86,78,78,74],
'De’Aaron Fox':[83,90,89,91,95,98,80,56],
'Paolo Banchero':[77,86,91,87,86,81,80,88],
'Joel Embiid':[79,94,96,82,81,65,92,93],
'Bam Adebayo':[65,85,90,85,80,78,94,90],
'Domantas Sabonis':[67,84,93,93,83,69,80,99],
'Ja Morant':[72,89,94,93,96,98,72,59],
'Kyrie Irving':[92,96,94,89,99,87,75,59],
'Trae Young':[90,88,81,99,98,89,63,50],
'LaMelo Ball':[88,83,84,96,93,87,76,76],
'Zion Williamson':[69,83,98,81,86,91,79,81],
'Franz Wagner':[77,86,90,88,87,84,86,80],
'Lauri Markkanen':[92,87,89,75,77,76,75,85],
'Damian Lillard':[93,90,85,91,95,83,64,56],
'Jimmy Butler III':[75,90,90,90,88,76,90,75],
'Rudy Gobert':[39,62,94,66,61,66,97,98],
}
# Current game targets: same-season honors, three recent seasons, and stats;
# injuries/age lower the targets for some former award winners. This is a game
# roster calibrated to 2025-26 completed season, not a new scouting database.
# Keep all other rows intact except independently qualifying high-impact seasons.
TARGET={
'Shai Gilgeous-Alexander':98,'Nikola Jokić':97,'Victor Wembanyama':97,'Luka Dončić':96,'Cade Cunningham':94,
'Giannis Antetokounmpo':95,'Jaylen Brown':93,'Kawhi Leonard':92,'Donovan Mitchell':93,'Kevin Durant':92,'Jalen Brunson':93,
'Tyrese Maxey':91,'Jamal Murray':90,'Jalen Johnson':89,'Jalen Duren':88,'Chet Holmgren':90,
'Stephen Curry':93,'Anthony Edwards':93,'Jayson Tatum':92,'LeBron James':90,'Evan Mobley':90,'Tyrese Haliburton':89,
'James Harden':89,'Karl-Anthony Towns':89,'Jalen Williams':88,'Anthony Davis':90,'Devin Booker':91,
'Scottie Barnes':87,'Deni Avdija':86,'Pascal Siakam':89,'Alperen Sengun':89,'Norman Powell':84,
'Brandon Ingram':86,'De’Aaron Fox':87,'Paolo Banchero':87,'Joel Embiid':90,'Bam Adebayo':88,
'Domantas Sabonis':88,'Ja Morant':86,'Kyrie Irving':87,'Trae Young':88,'LaMelo Ball':86,'Zion Williamson':86,
'Franz Wagner':86,'Lauri Markkanen':86,'Damian Lillard':86,'Jimmy Butler III':85,'Rudy Gobert':86}
PREF={N(k):v for k,v in ROLE_REFERENCE.items()}
# Curated era cards represent peak forms. Add targeted corrections where
# interior specialists or early-era guards were dragged down by shooting
# weights. Their historically weak long-range shooting remains unchanged.
LEGENDS={
'Bob Cousy':(90,[65,90,86,99,97,91,79,56]),
'Elgin Baylor':(92,[65,97,99,85,93,94,86,96]),
'Bob Pettit':(90,[48,97,98,81,78,86,93,99]),
'Wilt Chamberlain':(97,[30,86,99,92,78,93,99,99]),
'Oscar Robertson':(96,[77,96,98,99,98,91,88,87]),
'Bill Russell':(94,[28,72,95,91,72,90,99,99]),
'Julius Erving':(95,[76,94,99,88,95,97,96,89]),
'Kareem Abdul-Jabbar':(98,[30,99,99,91,79,83,99,99]),
'Magic Johnson':(97,[77,95,97,99,99,91,91,95]),
'Larry Bird':(98,[98,99,96,99,94,75,92,96]),
'Charles Barkley':(95,[74,93,99,90,91,92,89,99]),
'Moses Malone':(93,[29,87,99,73,69,82,94,99]),
'Michael Jordan':(99,[88,99,99,94,99,99,99,82]),
'Karl Malone':(93,[42,99,99,88,82,87,96,99]),
'Hakeem Olajuwon':(98,[36,98,99,87,85,88,99,99]),
'Kobe Bryant':(98,[92,99,99,88,98,93,97,75]),
'Tim Duncan':(93,[45,97,99,88,80,82,99,99]),
'Shaquille O’Neal':(94,[20,76,99,82,72,85,99,99]),
'Dirk Nowitzki':(95,[98,99,96,83,85,75,85,94]),
'LeBron James':(99,[89,97,99,99,97,95,97,92]),
'Dwight Howard':(93,[27,73,99,67,67,91,99,99]),
'Giannis Antetokounmpo':(97,[68,88,99,92,94,96,99,99]),
'Nikola Jokić':(97,[90,98,99,99,89,65,87,99])
}
LEGENDS={N(k):v for k,v in LEGENDS.items()}
TARGET={N(k):v for k,v in TARGET.items()}
# Explicit skill reference without changing positions or demographic fields.
def ov(v,pos,tuning):
 w=tuning['positions'][pos]['w']
 weights=[w[s['id']] for s in tuning['stats']]
 return min(99,tuning['overall']['pivot']+(sum(a*b for a,b in zip(v,weights))-tuning['overall']['pivot'])*tuning['overall']['stretch'])
def season_records(history):
 out={}
 for season in history['seasons']:
  rows={}
  for team in season['teams']:
   for r in team['rows']:
    if r[6] is not None:
     key=N(r[1]); prior=rows.get(key)
     # same player may appear in two end-season roster snapshots, stats are
     # aggregate, so choose maximum minutes; avoid inventing any record.
     if prior is None or (r[6][1]*r[6][2]>prior[1]*prior[2]):rows[key]=r[6]
  out[season['season']]=rows
 return out
def production(record):
 if not record:return 0
 _,gp,mpg,pts,reb,ast,*_=record
 if gp is None or mpg is None or min(gp,mpg)<0 or gp<25 or mpg<26:return 0
 score=pts+.65*reb+1.35*ast
 # 25-34 appearances: require a clearly stronger per-game sample.
 if gp<35:score-=3
 return 92 if score>=44 else 89 if score>=39 else 86 if score>=34 else 83 if score>=31 else 0
def historical_target(name,season,record):
 tier=ALL.get(season,{}).get(name)
 award={1:94,2:91,3:88}.get(tier,0)
 prior={'2024-25':'2023-24','2025-26':'2024-25'}.get(season)
 prior_tier=ALL.get(prior,{}).get(name)
 retained={1:92,2:89,3:86}.get(prior_tier,0) if record and record[1]>=25 and production(record)>=83 else 0
 special={('2024-25',N('Victor Wembanyama')):90,('2025-26',N('Stephen Curry')):91,('2025-26',N('Giannis Antetokounmpo')):93}.get((season,name),0)
 return max(award,MVP.get(season,{}).get(name,0),85 if season=='2025-26' and name in ALLSTAR26 else 0,production(record),retained,special)
def fit(row,target,tuning,record=None,historical=False,reference=None):
 old=list(row[4:12]);pos=row[1];key=N(row[0]);cur=ov(old,pos,tuning)
 if not target or cur>=target-.499:return row
 # Preserve specialties but correct the compression in importer's scoring
 # formula. Reference profile guides actual star identity. Other high-volume
 # players use their own source-derived profile and observed production.
 named=reference if reference is not None else PREF.get(key)
 ref=list(named) if named else [min(98,x+(5 if x<55 else 18 if x<65 else 24)) for x in old]
 if historical:
  # The historical file uses exact season FG/3P and basic rates. Keep
  # clearly weak three-point profiles weak instead of copying present day.
  pct3=(record or [None]*8)[7]
  if old[0]<55:ref[0]=min(ref[0],old[0]+6)
  elif pct3 is not None and pct3<.28:ref[0]=min(ref[0],old[0]+7)
  if named and row[2]>=34:ref[5]=min(ref[5],max(old[5]+4,82))
 # Don't invent an unrelated new strength for a role. Use existing stats as
 # floors (so older/imported card strengths are never removed).
 hi=[max(a,b) for a,b in zip(old,ref)]
 # Increase core strengths only when the reference ceiling is insufficient.
 # Restrict speed/weak shooting/weak rebounding; allow best role stats to
 # reach 99 first. Never push the overall above 98 merely to fill the cap.
 order=sorted(range(8),key=lambda i:(hi[i],tuning['positions'][pos]['w'][tuning['stats'][i]['id']]),reverse=True)
 for i in order:
  if ov(hi,pos,tuning)>=target:break
  if hi[i]<73 or (i==0 and (old[i]<55 or historical and (record or [None]*8)[7] is not None and record[7]<.28)):continue
  ceiling=99 if i!=5 else min(99,max(hi[i]+3,old[i]+7))
  while hi[i]<ceiling and ov(hi,pos,tuning)<target-.10:hi[i]+=1
 # Interpolate all selected stats by common proportion; a target hit is
 # within rounding tolerance, and a second run won't perturb it.
 lo,upper=0.,1.
 for _ in range(24):
  mid=(lo+upper)/2
  if ov([a+(b-a)*mid for a,b in zip(old,hi)],pos,tuning)<target:lo=mid
  else:upper=mid
 vals=[round(a+(b-a)*upper) for a,b in zip(old,hi)]
 # Correct integer rounding if target remains reachable. Favor important,
 # already strong attributes rather than flooring weak ones.
 for i in order:
  if ov(vals,pos,tuning)>=target-.499:break
  while vals[i]<hi[i] and ov(vals,pos,tuning)<target-.499:vals[i]+=1
 return row[:4]+vals+row[12:]
def main():
 parser=argparse.ArgumentParser();parser.add_argument('--check',action='store_true');args=parser.parse_args()
 tuning=read('tuning.json'); history=read('historical-seasons.json')
 seasons=season_records(history); latest=seasons.get('2025-26',{})
 def modern(row):
  key=N(row[0]); rec=latest.get(key)
  # Author-reviewed overrides; nonnamed players can qualify only by recent
  # substantial season production. No blanket transform or random numbers.
  return fit(row,TARGET.get(key,historical_target(key,'2025-26',rec)),tuning,rec)
 def archive(row,season):
  key=N(row[0]);rec=seasons.get(season,{}).get(key)
  return fit(row,historical_target(key,season,rec),tuning,rec,True)
 changed=Counter()
 for f in ('league.json','depth.json','historical-seasons.json','legends.json'):
  data=history if f.startswith('historical') else read(f)
  for team in data['playableTeams'] if f.startswith('historical') else data['teams']:
   new=[]
   for row in team['players']:
    if f=='legends.json':
     spec=LEGENDS.get(N(row[0]))
     r=fit(row,spec[0],tuning,reference=spec[1]) if spec else row
    else:r=archive(row,team['era']) if f.startswith('historical') else modern(row)
    if r!=row:changed[f]+=1
    new.append(r)
   team['players']=new
  if not args.check:
   if f=='league.json':
    (P/f).write_text('{"_note":'+json.dumps(data['_note'],ensure_ascii=False)+',"teams":[\n'+',\n'.join(json.dumps(t,ensure_ascii=False,separators=(',',':')) for t in data['teams'])+'\n]}\n')
   elif f=='legends.json':
    (P/f).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
   else:(P/f).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
 print(dict(changed))
 if args.check and changed:raise SystemExit('non-idempotent calculation')
if __name__=='__main__':main()

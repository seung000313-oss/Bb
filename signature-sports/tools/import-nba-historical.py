"""Import public, versioned NBA Stats mirror CSVs from local, verified downloads.
No code or package from the external repository is executed. Never overwrite modern roster.
Usage: python3 tools/import-nba-historical.py /path/to/csv-dir
"""
from pathlib import Path
from collections import defaultdict
import csv, hashlib, json, math, re, sys
src=Path(sys.argv[1]); out=Path(__file__).resolve().parent.parent/'data'/'five'
def read(p): return list(csv.DictReader(p.open(encoding='utf-8')))
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def val(x,k,default=None):
    try:
        v=float(x.get(k,''))
        return v if math.isfinite(v) else default
    except (ValueError,TypeError): return default
def rate(v,low=35,high=97): return int(round(max(low,min(high,v))))
def num(x):
    try: return int(x)
    except (ValueError,TypeError): return None
def roster_pos(p,h):
    # NBA G/F/C and hybrid order is actual; PG/SG/SF/PF assignment is game categorization.
    c=p.split('-')[0]
    return 0 if c=='G' and h<=191 else 1 if c=='G' else 2 if c=='F' and h<=202 else 3 if c=='F' else 4
def height(text):
    m=re.fullmatch(r'(\d+)-(\d+)',text)
    assert m,text
    return round((int(m[1])*12+int(m[2]))*2.54)
def game_row(r,s):
    h=height(r['height']); age=val(r,'age',None)
    pos=roster_pos(r['position'],h)
    assert age is not None and 17<=age<=50
    # Season-aggregate real counting stats (not team splits), modest shrink for tiny samples.
    mpg=val(s,'min',0);gp=val(s,'gp',0); trust=min(1,max(0,mpg*gp/1100));k=36/max(12,mpg)
    reb=val(s,'reb',0)*k;ast=val(s,'ast',0)*k;stl=val(s,'stl',0)*k;blk=val(s,'blk',0)*k;tov=val(s,'tov',0)*k
    fg3a=val(s,'fg3a',0)*k;fg3=val(s,'fg3_pct',.33);fga=val(s,'fga',0);fgm=val(s,'fgm',0);two_a=max(0,fga-val(s,'fg3a',0));two_m=max(0,fgm-val(s,'fg3m',0))
    two=two_m/two_a if two_a>=.5 else .50;trust2=min(1,two_a*gp/200)
    three=68+((fg3-.34)*100+min(8,fg3a)*1.8-4)*min(1,trust*max(.2,min(1,fg3a/3)))
    if fg3a<.5: three=47+pos*0
    mid=69+(two-.49)*32*trust2
    finish=71+((two-.50)*65+min(12,two_a*k)*.65-2)*trust2
    passing=64+(ast*2.3-5)*trust
    handle=67+((ast-.75*tov)*1.8+(1.5-pos)*2)*trust
    speed=75+(1.8-pos)*2-max(0,age-28)*.38 # neutral position/age prior, not measured sprint.
    defense=67+(stl*5+blk*3-5)*trust # activity proxy, not official defense metric.
    rebound=61+(reb*2.35-5)*trust
    return [r['player'],pos,int(round(age)),h,*[rate(v) for v in (three,mid,finish,passing,handle,speed,defense,rebound)],num(r['num']) or 0]
def stats_rows(yr):
    p=src/f'nba{yr%100:02}-stat.csv'
    if not p.exists():return {},None
    rows=[r for r in read(p) if (r['season_type'],r['measure_type'],r['per_mode'])==('regular-season','base','pergame')]
    d={r['player_id']:r for r in rows};assert len(d)==len(rows)
    return d,sha(p)
teams={t['id']:t for t in json.loads((out/'league.json').read_text())['teams']}
latest,_=stats_rows(2026)
ids={r['team_id']:r['team_abbreviation'] for r in latest.values()};assert set(ids.values())==set(teams)
seasons=[];playable=[]
base='https://github.com/sportsdataverse/sportsdataverse-data/releases/download/'
for yr in range(2017,2027):
    p=src/f'nba{yr%100:02}-roster.csv'; rows=read(p); stats,sh=stats_rows(yr); by=defaultdict(list)
    for r in rows:
        assert r['season']==str(yr) and r['team_id'] in ids and r['player_id'].isdigit()
        t=ids[r['team_id']];s=stats.get(r['player_id'])
        # Source fields unmodified except numeric typing; omit DOB/school/transaction text.
        item=[int(r['player_id']),r['player'],r['position'],num(r['num']),val(r,'age'),height(r['height']),None if not s else [s['team_abbreviation'],int(s['gp']),val(s,'min'),val(s,'pts'),val(s,'reb'),val(s,'ast'),val(s,'fg_pct'),val(s,'fg3_pct')]]
        by[t].append((item,r,s))
    meta={'season':f'{yr-1}-{str(yr)[-2:]}','sourceRoster':base+f'nba_stats_rosters/rosters_{yr}.csv','rosterSha256':sha(p),'sourceStats':base+f'nba_stats_player_season_stats/player_season_stats_{yr}.csv' if stats else None,'statsSha256':sh,'teams':[],'missingTeams':sorted(set(teams)-set(by))}
    for t in sorted(by):
        rr=by[t];assert len({x[0][0] for x in rr})==len(rr)
        meta['teams'].append({'id':t,'name':teams[t]['name'],'rows':[x[0] for x in rr]})
        # Matches use end-season roster only where source gave enough player-season stats.
        pp=[(r,s) for _,r,s in rr if s is not None and val(r,'age') is not None]
        if len(pp)>=10:
            pp.sort(key=lambda z:-(val(z[1],'min',0)*val(z[1],'gp',0)))
            playable.append({'id':f'NBA{yr}-{t}','name':f'{yr-1}/{str(yr)[-2:]} {teams[t]["name"]}','east':teams[t]['east'],'kit':teams[t]['kit'],'legend':True,'kind':'season','era':meta['season'],'league':'NBA 시즌 스쿼드','players':[game_row(r,s) for r,s in pp]})
    seasons.append(meta)
d={'note':'NBA Stats source mirrored by SportsDataverse. Roster snapshots, not all season participants; missing teams listed. Per-game season aggregate may include multiple teams; source team column is label in season dashboard. Playable estimates are game approximations, not actual ratings. Speed, midrange, handle, defense partly role/box proxy.','columns':['nbaPlayerId','name','recordedPosition','numberOrNull','age','heightCm','seasonPerGameOrNull'],'statsColumns':['statsTeam','GP','MPG','PPG','RPG','APG','FG%fraction','3P%fraction'],'seasons':seasons,'playableTeams':playable}
(out/'historical-seasons.json').write_text(json.dumps(d,ensure_ascii=False,separators=(',',':'))+'\n')
print('seasons:',[(s['season'],len(s['teams']),sum(len(t['rows']) for t in s['teams']),s['missingTeams']) for s in seasons]);print('playable:',len(playable),sum(len(t['players']) for t in playable))

#!/usr/bin/env python3
"""Derive public KBO actual seasonal counts from documented career data source."""
import json, re, hashlib, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
MAPS={
 'B': [('g','G'),('pa','PA'),('ab','AB'),('h','H'),('d2','2B'),('d3','3B'),('hr','HR'),('rbi','RBI'),('r','R'),('sb','SB'),('cs','CS'),('bb','BB'),('hbp','HBP'),('sf','SF'),('sh','SH'),('so','SO'),('gidp','GDP'),('war','WAR')],
 'P': [('g','G'),('outs','OUTS'),('w','W'),('l','L'),('sv','SV'),('hld','HLD'),('er','ER'),('r','R'),('so','SO'),('bb','BB'),('hbp','HBP'),('h','H'),('hr','HR'),('tbf','TBF'),('cg','CG'),('sho','SHO'),('war','WAR')]
}
def build(raw):
    obj=json.loads(re.search(r'<script[^>]+id=["\']kbo-data["\'][^>]*>(.*?)</script>',raw.decode(),re.S)[1])
    out={'schema':'sig-kbo-career-history-v1','source':'https://github.com/hnb0229/kbo-compare/blob/main/docs/index.html','sourceSha256':hashlib.sha256(raw).hexdigest(),'columns':{s:[k for k,v in m] for s,m in MAPS.items()},'players':{}}
    # All IDs with records since 2008 are potentially selectable in the 2008–2027 timeline.
    for side, key in [('B','bat'),('P','pit')]:
        part=obj[key]; ix={n:i for i,n in enumerate(part['cols'])}; active={r[ix['Id']] for r in part['rows'] if 2008<=r[ix['Season']]<=2026}
        for r in part['rows']:
            pid=r[ix['Id']]; y=r[ix['Season']]
            if pid not in active or not 1982<=y<=2026:continue
            ident='k'+str(pid)+'-'+side.lower()
            p=out['players'].setdefault(ident,[])
            if any(row[0]==y for row in p):raise ValueError('duplicate '+ident+'/'+str(y))
            fields=[r[ix[v]] for k,v in MAPS[side]]
            if not all(type(n) in (int,float) and (k=='war' or n>=0) for (k,v),n in zip(MAPS[side],fields)):raise ValueError('bad record')
            p.append([y,r[ix['Team']],r[ix['Player']],*fields])
    for p in out['players'].values():p.sort(key=lambda a:a[0])
    return out
if __name__=='__main__':
    data=build(Path(sys.argv[1]).read_bytes())
    p=ROOT/'career/data/kbo-player-history.json';p.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
    print(len(data['players']),sum(map(len,data['players'].values())),p.stat().st_size)

#!/usr/bin/env python3
"""Merge six independent source-backed card reports. Keep player-db unchanged."""
import argparse, collections, json, pathlib, subprocess
ROOT=pathlib.Path(__file__).resolve().parents[1]
def merge(folder):
    base=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
    catalog=json.loads((ROOT/'data/player-db.json').read_text())
    cards=[x for x in catalog['players'] if x['isP']]
    by_id={x['dbId']:x for x in cards}
    data={}; sources=collections.Counter();grades=collections.Counter();counts=collections.Counter();unknown=[]
    for i in range(6):
        shard=json.loads((folder/f'shard-{i}.json').read_text())
        assert shard['shard']==i and base.startswith(shard['base']), (i,shard['base'],base)
        rows=shard['rows']; expected={x['dbId'] for x in cards[i::6]}
        assert len(rows)==len(expected) and {x['dbId'] for x in rows}==expected
        for row in rows:
            key=row['dbId'];assert key not in data
            pitches=row['pitches'];assert len(pitches)<=6 and len({x['n'] for x in pitches})==len(pitches)
            if pitches:assert abs(sum(x['u'] for x in pitches)-100)<.001,(key,pitches)
            else:unknown.append(key)
            for x in pitches:
                assert x['g'] in ['S','A','B','C'] and isinstance(x['u'],(int,float)) and 0<=x['u']<=100
                assert x.get('v') is None or 55<=x['v']<=180,(key,x)
                assert isinstance(x['source'],str)
                raw=by_id[key]; group=catalog['teams'].get(raw['team'],{}).get('group','')
                note=str(raw.get('note') or '')
                original=x['source']
                # Six reviewers used different source labels. Normalize the
                # label, without changing gameplay values or original audit.
                direct=original.startswith(('verified-measured','sportsnavi-measured'))
                prior=original in ('measured','db-measured','db-measured-normalized','db-recorded','existing-db-record','db-selected-usage','db-existing-unverified','db-usage-unverified')
                explicit=(raw.get('pitchRecordStatus')=='measured' or '실측' in note or '야구나라' in note or group=='2026 KBO' and raw.get('veloAvg') is True and raw.get('veloModel') is not True or group.endswith(' KBO') and raw.get('verified') is True and raw.get('veloModel') is False and raw.get('veloAvg') is True)
                # Provenance of registered value, not proof that every source
                # was re-fetched for this audit. A qualitative grade source
                # never converts a modeled pitch share into measured usage.
                if direct: canonical=original
                elif 'cross-season' in original or 'other-season' in original or 'historical-proxy' in original: canonical='historical-proxy'
                elif 'estimate' in original: canonical=original
                elif 'unconfirmed' in original: canonical='db-usage-unverified'
                elif prior: canonical='db-measured' if explicit and x.get('observedU',x.get('rawU')) is not None and not raw.get('veloModel') else 'db-usage-unverified'
                else: canonical=original
                if canonical!=original:x['originalSource']=original;x['source']=canonical
                grades[x['g']]+=1;sources[x['source']]+=1
            counts[len(pitches)]+=1;data[key]=row
    assert len(data)==len(cards)
    ordered={x['dbId']:data[x['dbId']]['pitches'] for x in cards}
    report={'version':1,'base':base,'cards':len(cards),'pitches':sum(grades.values()),'grades':dict(grades),'sources':dict(sources),'repertoireCounts':dict(sorted(counts.items())),'unknown':unknown}
    return ordered,report,{x['dbId']:{k:v for k,v in data[x['dbId']].items() if k!='dbId'} for x in cards}
def save_json(p,data):
    p.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
def main():
    ap=argparse.ArgumentParser();ap.add_argument('shard_dir',type=pathlib.Path);a=ap.parse_args()
    rows,report,evidence=merge(a.shard_dir)
    save_json(ROOT/'data/pitch-grade-profiles.json',{'version':1,'players':rows})
    # Full citations and audits are kept separate from runtime compact data.
    save_json(ROOT/'docs/pitch-grade-evidence.json',{'report':report,'cards':evidence})
    compact={k:[{j:x[j] for j in ('n','v','u','g','source') if j in x} for x in v] for k,v in rows.items()}
    (ROOT/'assets/pitch-grade-registry.js').write_text('/* generated card-identity pitch data; grades are game evaluations */\n(function(root){root.N9PitchGradeRegistry=Object.freeze('+json.dumps(compact,ensure_ascii=False,separators=(',',':'))+');})(typeof globalThis!=="undefined"?globalThis:this);\n')
    print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=='__main__':main()

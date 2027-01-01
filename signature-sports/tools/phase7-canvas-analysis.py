#!/usr/bin/env python3
import json,sys,pathlib,statistics,math,collections
for root in map(pathlib.Path,sys.argv[1:]):
 print(root)
 for sport in ['five','eleven']:
  m=json.load(open(root/sport/'manifest.json'));fr=m['frames'];actions=collections.Counter(f['action'] for f in fr if f['action']);modes=collections.Counter(f['motion'].get('motionMode') for f in fr if 'motionMode' in f['motion']);vel=[math.hypot(f['vx'],f['vy']) for f in fr];timestamps=[f['t'] for f in fr];interval=[b-a for a,b in zip(timestamps,timestamps[1:])];weighted=[list(map(float,f['motion']['motionWeight'].split(','))) for f in fr if 'motionWeight' in f['motion']];weights_ok=all(len(w)==10 and abs(sum(w)-1)<.006 and all(math.isfinite(v) and 0<=v<=1 for v in w) for w in weighted);plants=collections.Counter(f['motion'].get('motionPlant') for f in fr if 'motionPlant' in f['motion']);
  print(json.dumps({'sport':sport,'samples':len(fr),'duration':timestamps[-1]-timestamps[0],'median_interval_ms':statistics.median(interval)*1000,'max_gap_ms':max(interval)*1000,'distinct_core_actions':actions,'motionModes':modes,'max_velocity':max(vel),'plant_patterns':plants,'motion_weight_samples':len(weighted),'weights_normalized':weights_ok},ensure_ascii=False))

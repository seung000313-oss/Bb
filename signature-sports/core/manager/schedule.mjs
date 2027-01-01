// Calendar can use audited opening-season fixture data. All later seasons and the existing virtual mode are generated.
function roundRobin(ids, oddBalanced = false) {
  const list = [...ids]; if (list.length % 2) list.push(-1);
  const result = [], n = ids.length;
  for (let r = 0; r < list.length - 1; r++) {
    const fixtures = [];
    for (let i = 0; i < list.length / 2; i++) {
      const a = list[i], b = list[list.length - 1 - i]; if (a < 0 || b < 0) continue;
      if (oddBalanced) { const j = ids.indexOf(a), k = ids.indexOf(b); fixtures.push((k - j + n) % n <= n / 2 ? [a, b] : [b, a]); }
      else fixtures.push((r + i) % 2 ? [a, b] : [b, a]);
    }
    result.push(fixtures); list.splice(1, 0, list.pop());
  }
  return result;
}
const combine = (groups) => Array.from({length: Math.max(...groups.map(g => g.length))}, (_, i) => groups.flatMap(g => g[i] || []));
const reverse = (rounds) => rounds.map(r => r.map(([a,b]) => [b,a]));
const cache=new WeakMap();
export function validCalendarDate(date){if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;const [year,month,day]=date.split('-').map(Number),leap=year%4===0&&(year%100!==0||year%400===0),days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];return year>=1900&&year<=2200&&month>=1&&month<=12&&day>=1&&day<=days[month-1];}
/** Treat source data as data. Do not accept a wrong club/date/count as an official calendar. */
export function officialCalendar(pack){
  if(cache.has(pack))return cache.get(pack);
  let value=null;try{
    const raw=pack.calendar,nba=pack.id==='five',count=nba?1200:380,per=nba?40:19,teams=nba?30:20;
    if(!raw||typeof raw.season!=='string'||typeof raw.source!=='string'||!Array.isArray(raw.fixtures)||raw.fixtures.length!==count)throw Error('calendar missing');
    const index=new Map(pack.teams.map((t,i)=>[t.id,i])),by=new Map(),hh=new Map(),aa=new Map(),seen=new Set(),pairs=new Set();
    for(const [date,h,a,neutral=false] of raw.fixtures){
      if(!validCalendarDate(date)||!index.has(h)||!index.has(a)||h===a)throw Error('invalid fixture');
      const x=index.get(h),y=index.get(a),key=date+':'+x+':'+y,pair=x+':'+y;if(seen.has(key)||(!nba&&pairs.has(pair)))throw Error('duplicate fixture');seen.add(key);pairs.add(pair);
      hh.set(x,(hh.get(x)||0)+1);aa.set(y,(aa.get(y)||0)+1);if(!by.has(date))by.set(date,[]);by.get(date).push([x,y,date,'official',!!neutral]);
    }
    const ids=[...new Set([...hh.keys(),...aa.keys()])].sort((a,b)=>a-b);if(ids.length!==teams||ids.some(i=>hh.get(i)!==per||aa.get(i)!==per))throw Error('schedule totals');
    if(nba){ // two team-balanced, explicitly simulated NBA Cup placement games; real pairings are not claimed
      const seasonYear=Number(raw.fixtures[0][0].slice(0,4));
      const dates=[`${seasonYear}-12-06`,`${seasonYear}-12-09`];
      for(let k=0;k<2;k++){
        const d=dates[k];if(by.has(d))throw Error('cup placeholder collision');const rows=[];for(let i=0;i<ids.length;i+=2){const a=ids[(i+k)%ids.length],b=ids[(i+k+1)%ids.length];rows.push([a,b,d,'simulated-cup',false]);}by.set(d,rows);
      }
    }
    const rounds=[...by.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,rows])=>rows);
    for(const rows of rounds){const club=rows.flatMap(r=>r.slice(0,2));if(new Set(club).size!==club.length)throw Error('team scheduled twice in one date');}
    value={ids,rounds,season:raw.season,source:raw.source,officialCount:count,simulatedCount:nba?30:0};
  }catch {value=null;}
  cache.set(pack,value);return value;
}
export function calendarEligible(pack,team){return officialCalendar(pack)?.ids.includes(team)===true;}
export function participants(pack,mode='virtual'){return mode==='official'?(officialCalendar(pack)?.ids||[]):pack.teams.map((_,i)=>i);}
export function fixturesOf(pack,year=0,mode='virtual') {
  const ids=participants(pack,mode);if(mode==='official'&&year===0)return officialCalendar(pack)?.rounds||[];
  const first = roundRobin(ids), rounds = [...first, ...reverse(first)];
  if (pack.id !== 'five' || ids.length !== 30) return rounds;
  const conferences = [ids.filter(i => pack.teams[i].east), ids.filter(i => !pack.teams[i].east)];
  if (conferences.some(c => c.length !== 15)) return rounds;
  // Team array follows three divisions of five clubs per conference. All clubs: 16 division,
  // 36 other conference and 30 opposite-conference games; 41 home, 41 away.
  const divisions = conferences.map(c => [c.slice(0,5),c.slice(5,10),c.slice(10,15)]);
  rounds.push(...combine(conferences.map(c => roundRobin(c, true))));
  rounds.push(...combine(divisions.flatMap(d => d.map(g => roundRobin(g, true)))));
  for (let d=0;d<3;d++) for (let offset=0;offset<3;offset++) {
    rounds.push(divisions.flatMap(groups => groups[d].map((a,i)=>[a,groups[(d+1)%3][(i+offset+year)%5]])));
  }
  return rounds;
}

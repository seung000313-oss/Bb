// Exact untouched roster rows from the prior Five database. No generic uplift.
import { overall } from '../career/player.mjs';
const BASELINE=new Map([
  ["0-0-0",["BOS",["Jayson Tatum",2,29,203,79,80,79,87,80,76,69,72,0],["Jayson Tatum",2,29,203,88,91,92,89,89,83,86,83,0]]],
  ["1-0-0",["BKN",["Julius Randle",3,32,206,71,81,82,77,71,70,68,71,30],["Julius Randle",3,32,206,78,86,87,83,78,77,75,78,30]]],
  ["2-0-0",["NYK",["Karl-Anthony Towns",4,31,213,71,80,88,76,69,66,78,99,32],["Karl-Anthony Towns",4,31,213,82,85,90,77,73,67,78,99,32]]],
  ["2-1-0",["NYK",["Jalen Brunson",0,28,188,77,76,71,87,95,86,63,53,11],["Jalen Brunson",0,28,188,88,91,88,92,97,87,73,56,11]]],
  ["3-0-0",["PHI",["Tyrese Maxey",0,26,188,71,85,79,84,93,85,69,54,0],["Tyrese Maxey",0,26,188,83,89,88,89,94,93,75,57,0]]],
  ["3-1-0",["PHI",["Jaylen Brown",1,30,198,73,75,76,76,82,77,73,66,7],["Jaylen Brown",1,30,198,87,92,94,86,90,92,89,78,7]]],
  ["3-2-0",["PHI",["LeBron James",3,38,206,73,75,77,86,77,71,71,71,23],["LeBron James",3,38,206,84,89,92,96,88,78,82,84,23]]],
  ["3-3-0",["PHI",["Joel Embiid",4,30,213,49,73,77,78,70,64,78,86,21],["Joel Embiid",4,30,213,72,89,91,81,78,65,89,91,21]]],
  ["4-0-0",["TOR",["Scottie Barnes",2,25,203,65,80,82,82,80,75,79,71,4],["Scottie Barnes",2,25,203,75,83,89,90,87,82,91,85,4]]],
  ["4-1-0",["TOR",["Kawhi Leonard",2,35,201,77,82,80,70,74,76,81,71,2],["Kawhi Leonard",2,35,201,86,95,92,82,89,81,95,81,2]]],
  ["5-0-0",["CHI",["Norman Powell",0,31,193,78,78,79,72,83,80,70,56,24],["Norman Powell",0,31,193,90,86,84,73,84,84,72,58,24]]],
  ["5-2-0",["CHI",["Josh Giddey",1,25,203,65,66,68,99,87,76,66,72,3],["Josh Giddey",1,25,203,78,79,81,99,93,88,79,85,3]]],
  ["6-0-0",["CLE",["Donovan Mitchell",0,29,188,78,83,81,83,91,84,74,59,45],["Donovan Mitchell",0,29,188,88,92,91,89,94,90,80,64,45]]],
  ["6-1-0",["CLE",["James Harden",0,37,193,80,74,68,87,87,80,67,60,1],["James Harden",0,37,193,86,83,78,95,94,80,70,69,1]]],
  ["6-3-0",["CLE",["Evan Mobley",4,25,211,69,69,81,73,70,67,72,81,4],["Evan Mobley",4,25,211,75,79,90,79,78,79,92,90,4]]],
  ["7-0-0",["DET",["Cade Cunningham",1,25,198,71,80,78,94,91,80,75,62,2],["Cade Cunningham",1,25,198,84,94,92,99,99,86,84,76,2]]],
  ["7-3-0",["DET",["Jalen Duren",4,24,208,42,78,88,66,67,67,76,93,0],["Jalen Duren",4,24,208,42,78,94,72,71,75,86,96,0]]],
  ["8-0-0",["IND",["Tyrese Haliburton",1,26,196,81,79,76,98,95,85,71,59,0],["Tyrese Haliburton",1,26,196,88,83,81,99,96,86,72,60,0]]],
  ["8-2-0",["IND",["Pascal Siakam",3,30,206,76,79,81,75,76,71,68,70,43],["Pascal Siakam",3,30,206,83,90,93,83,85,83,83,82,43]]],
  ["10-0-0",["ATL",["Jalen Johnson",2,25,203,60,78,79,84,76,75,68,79,1],["Jalen Johnson",2,25,203,77,84,93,93,88,86,86,91,1]]],
  ["12-0-0",["MIA",["Giannis Antetokounmpo",3,33,211,61,81,97,83,76,70,79,95,7],["Giannis Antetokounmpo",3,33,211,64,88,99,90,91,93,98,99,7]]],
  ["12-2-0",["MIA",["Bam Adebayo",4,29,206,59,79,85,75,75,69,83,82,13],["Bam Adebayo",4,29,206,63,83,88,82,78,75,91,87,13]]],
  ["13-0-0",["ORL",["Franz Wagner",3,25,208,61,82,81,90,78,73,70,71,22],["Franz Wagner",3,25,208,75,85,89,90,86,82,84,79,22]]],
  ["13-5-0",["ORL",["Paolo Banchero",3,24,208,68,74,81,77,71,68,66,75,5],["Paolo Banchero",3,24,208,77,85,90,86,85,80,79,87,5]]],
  ["14-0-0",["WAS",["Trae Young",0,28,185,76,72,67,99,97,91,66,52,3],["Trae Young",0,28,185,79,75,70,99,97,91,66,52,3]]],
  ["14-1-0",["WAS",["Anthony Davis",4,34,208,64,81,82,70,72,68,80,86,23],["Anthony Davis",4,34,208,65,86,91,74,75,74,91,93,23]]],
  ["15-0-0",["DEN",["Nikola Jokić",4,31,211,63,84,84,95,80,67,82,86,15],["Nikola Jokić",4,31,211,86,95,98,99,87,67,85,98,15]]],
  ["15-1-0",["DEN",["Jamal Murray",0,30,193,85,85,78,83,90,81,74,59,27],["Jamal Murray",0,30,193,89,89,84,87,93,85,76,62,27]]],
  ["16-0-0",["MIN",["Anthony Edwards",0,26,193,84,80,79,76,85,81,75,60,5],["Anthony Edwards",0,26,193,90,90,96,82,91,95,85,71,5]]],
  ["16-2-0",["MIN",["LaMelo Ball",1,26,201,86,73,70,88,83,82,79,63,1],["LaMelo Ball",1,26,201,87,78,77,92,88,85,79,70,1]]],
  ["16-11-0",["MIN",["Rudy Gobert",4,33,216,38,52,76,66,62,60,75,93,27],["Rudy Gobert",4,33,216,39,61,92,66,62,65,95,97,27]]],
  ["17-0-0",["OKC",["Shai Gilgeous-Alexander",1,28,198,78,85,82,85,92,82,68,60,2],["Shai Gilgeous-Alexander",1,28,198,86,99,99,96,99,97,88,69,2]]],
  ["17-1-0",["OKC",["Chet Holmgren",4,23,216,62,73,82,64,63,66,79,89,7],["Chet Holmgren",4,23,216,77,82,90,74,76,74,92,92,7]]],
  ["17-3-0",["OKC",["Jalen Williams",1,24,196,65,72,70,83,85,80,72,63,8],["Jalen Williams",1,24,196,81,85,89,87,90,86,87,73,8]]],
  ["18-0-0",["POR",["Deni Avdija",2,26,203,78,77,84,85,77,76,72,74,8],["Deni Avdija",2,26,203,80,83,89,88,85,84,80,78,8]]],
  ["18-1-0",["POR",["Damian Lillard",0,34,188,81,79,73,81,89,85,63,56,0],["Damian Lillard",0,34,188,86,83,78,85,91,85,63,56,0]]],
  ["18-2-0",["POR",["Ja Morant",0,27,188,70,76,70,87,88,88,66,55,1],["Ja Morant",0,27,188,71,83,82,90,92,93,69,57,1]]],
  ["19-0-0",["UTA",["Keyonte George",1,23,196,76,79,76,89,87,83,66,58,3],["Keyonte George",1,23,196,82,84,82,91,90,87,73,63,3]]],
  ["19-3-0",["UTA",["Lauri Markkanen",4,29,216,81,73,77,66,66,64,69,74,23],["Lauri Markkanen",4,29,216,99,87,90,75,77,76,75,85,23]]],
  ["20-0-0",["GSW",["Stephen Curry",0,37,188,99,93,85,81,94,86,66,58,30],["Stephen Curry",0,37,188,99,95,87,84,96,86,69,58,30]]],
  ["20-1-0",["GSW",["Jimmy Butler III",2,35,198,67,80,80,80,80,75,72,67,10],["Jimmy Butler III",2,35,198,73,88,88,88,86,76,86,73,10]]],
  ["21-1-0",["LAC",["Brandon Ingram",2,30,203,69,75,73,76,72,76,68,68,7],["Brandon Ingram",2,30,203,85,90,84,85,85,78,78,74,7]]],
  ["22-0-0",["LAL",["Luka Dončić",2,28,203,88,91,89,91,82,79,80,69,77],["Luka Dončić",2,28,203,91,96,95,99,99,84,80,87,77]]],
  ["23-0-0",["PHX",["Devin Booker",1,31,196,73,84,79,82,88,81,66,54,15],["Devin Booker",1,31,196,88,95,88,90,92,85,75,59,15]]],
  ["24-2-0",["SAC",["Domantas Sabonis",4,30,208,62,75,81,79,69,68,67,97,11],["Domantas Sabonis",4,30,208,66,81,89,89,79,69,76,98,11]]],
  ["25-0-0",["DAL",["Cooper Flagg",3,21,208,68,84,84,89,80,77,86,71,32],["Cooper Flagg",3,21,208,70,85,85,90,81,79,87,73,32]]],
  ["25-1-0",["DAL",["Kyrie Irving",0,35,188,77,79,72,84,93,85,69,57,11],["Kyrie Irving",0,35,188,82,84,79,86,95,86,71,58,11]]],
  ["26-0-0",["HOU",["Alperen Sengun",4,25,211,65,77,86,91,79,67,73,85,28],["Alperen Sengun",4,25,211,69,87,93,92,84,70,79,89,28]]],
  ["26-2-0",["HOU",["Kevin Durant",3,38,211,76,81,82,76,72,68,64,67,7],["Kevin Durant",3,38,211,92,98,94,86,92,76,83,81,7]]],
  ["28-0-0",["NOP",["Zion Williamson",2,27,198,70,82,86,72,76,72,78,68,1],["Zion Williamson",2,27,198,70,83,98,81,86,91,79,81,1]]],
  ["28-1-0",["NOP",["Michael Porter Jr.",3,27,208,84,77,80,66,68,69,71,72,17],["Michael Porter Jr.",3,27,208,88,83,85,73,75,76,78,79,17]]],
  ["29-0-0",["SAS",["Victor Wembanyama",4,23,224,77,84,98,75,72,65,99,97,1],["Victor Wembanyama",4,23,224,80,87,98,78,76,74,99,98,1]]],
  ["29-3-0",["SAS",["De'Aaron Fox",0,29,191,62,76,74,87,87,84,68,60,4],["De'Aaron Fox",0,29,191,74,84,83,89,92,92,75,60,4]]],
]);
const R=x=>Math.round(x*100)/100;
/**
 * Conservative one-time-by-content migration for previous manager saves.
 * Only year zero, no in-progress fixture, exact old stock identity and stats.
 * Any changed/trained/custom or aged player is retained unchanged. Existing
 * contracts, news, results, lineup and player box scores are never rewritten.
 * The updated row no longer matches the old vector, so reruns do nothing.
 */
export function migrateFiveStockRatings(manager,pack){
 if(pack.id!=='five'||manager.year!==0||manager.live)return manager;
 const keys=pack.sport.stats.map(s=>s.id),teams=pack.exhibition?.teams??pack.teams;
 let changed=false;
 const roster=manager.roster.map(p=>{
  const ref=BASELINE.get(p.id);if(!ref)return p;
  const [team,old,next]=ref,[i,j]=p.id.split('-').map(Number),current=teams[i]?.players[j];
  if(teams[i]?.id!==team||!current||JSON.stringify(current)!==JSON.stringify(next))return p;
  if(p.name!==old[0]||p.pos!==pack.sport.positions[old[1]]?.id||p.age!==old[2]||p.h!==old[3]||p.no!==old[12])return p;
  if(!keys.every((k,z)=>p.st[k]===old[4+z]))return p;
  const oldOvr=overall(p.st,p.pos,pack);if(Math.abs(p.ovr-oldOvr)>.011)return p;
  const st=Object.fromEntries(keys.map((k,z)=>[k,next[4+z]])),ovr=R(overall(st,p.pos,pack));
  // Leave the saved potential margin intact, with the game's normal 99 cap.
  const pot=R(Math.min(99,Math.max(p.pot,p.pot+ovr-p.ovr)));
  changed=true;return {...p,st,ovr,pot};
 });
 return changed?{...manager,roster}:manager;
}

// A live match's stored box-score keys refer to numeric lineup row indices.
// Reconstruct the exact earlier roster base for pre-calibration live matches;
// otherwise the new OVR ranking could assign a scored basket to another AI.
const legacyCache=new WeakMap();
export function hasCalibratedFiveRatings(pack){
 if(pack.id!=='five')return false;
 const [team,,next]=BASELINE.values().next().value;
 const match=pack.teams.find(t=>t.id===team)?.players.find(r=>r[0]===next[0]);
 return !!match&&JSON.stringify(match)===JSON.stringify(next);
}
export function legacyFiveStockPack(pack){
 if(pack.id!=='five'||!hasCalibratedFiveRatings(pack))return pack;
 if(legacyCache.has(pack))return legacyCache.get(pack);
 const restore=teams=>teams.map((team,i)=>{
  let changed=false;
  const players=team.players.map((row,j)=>{
   const ref=BASELINE.get(`${i}-${j}-0`);
   if(!ref||ref[0]!==team.id||JSON.stringify(row)!==JSON.stringify(ref[2]))return row;
   changed=true;return [...ref[1]];
  });
  return changed?{...team,players}:team;
 });
 const old={...pack,teams:restore(pack.teams)};
 if(pack.exhibition)old.exhibition={...pack.exhibition,teams:restore(pack.exhibition.teams)};
 legacyCache.set(pack,old);return old;
}

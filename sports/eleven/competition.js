globalThis.SF11Competition=(()=>{
const KEY='signature-eleven:competition:v1',DEFAULT={version:1,leagues:{},careers:{},settings:{}};
const CLUBS=new Set(['bournemouth','afc bournemouth','arsenal','aston villa','brentford','brighton','brighton & hove albion','chelsea','coventry','coventry city','crystal palace','everton','fulham','hull','hull city','ipswich','ipswich town','leeds','leeds united','liverpool','man city','manchester city','man utd','manchester united','newcastle','newcastle united','nottingham forest','sunderland','tottenham','tottenham hotspur','spurs','본머스','아스널','아스날','아스톤 빌라','애스턴 빌라','브렌트퍼드','브라이턴','브라이튼','첼시','코번트리 시티','코벤트리 시티','크리스털 팰리스','크리스탈 팰리스','에버턴','풀럼','헐 시티','입스위치 타운','리즈 유나이티드','리버풀','맨체스터 시티','맨체스터 유나이티드','맨시티','맨유','뉴캐슬 유나이티드','노팅엄 포레스트','노팅엄 포리스트','선덜랜드','토트넘','토트넘 홋스퍼']);
const mods={street:{id:'street',label:'스트리트 5대5',duration:84,width:44,height:28,roster:5,goal:4.6,wall:true,offside:false},league:{id:'league',label:'프리미어리그 11대11',duration:150,width:105,height:68,roster:11,goal:7.32,wall:false,offside:true},friendly:{id:'friendly',label:'친선 11대11',duration:120,width:105,height:68,roster:11,goal:7.32,wall:false,offside:true},career:{id:'career',label:'선수 커리어',duration:120,width:105,height:68,roster:11,goal:7.32,wall:false,offside:true}};
const TRAITS={
 firstTouch:{name:'발밑 자석',who:['GK','LB','CB','RB','DM','CM','LW','ST','RW'],unlock:{passes:45},detail:'패스 접촉 가능 속도와 첫 터치 여유를 조금 늘림'},
 slideProof:{name:'체크백',who:['LB','CB','RB','DM'],unlock:{tackles:18},detail:'정면에서 태클할 때만 공을 깨끗하게 빼앗을 가능성을 높임'},
 pivot:{name:'턴 반 박자',who:['DM','CM','LW','ST','RW'],unlock:{recoveries:15,passes:35},detail:'공을 지키고 꺾는 구간에만 방향 전환이 조금 선명해짐'},
 place:{name:'한 칸의 골문',who:['LW','ST','RW','CM'],unlock:{shotsOn:16,goals:5},detail:'정면 안쪽에서 침착하게 감아 찰 때만 슈팅 편차를 낮춤'},
 link:{name:'세 번째 길',who:['DM','CM','LW','ST','RW'],unlock:{links:8},detail:'서로 다른 3명의 패스 연결로 만든 오프볼 침투 시간이 조금 늘어남'}
};
const metrics=['goals','assists','shotsOn','passes','tackles','recoveries','links','appearances','saves'];
const clean=n=>typeof n==='string'?n.normalize('NFKC').toLowerCase().replace(/[.\-_]+/g,' ').replace(/\s+/g,' ').trim():'';
const key=t=>String(t.id??t.slug??t.abbr??t.name);
const safeJson=str=>{try{const o=JSON.parse(str);return o&&typeof o==='object'&&!Array.isArray(o)?o:null}catch{return null}};
function load(store){let z=null;try{if(store===undefined)store=globalThis.localStorage;z=safeJson(store?.getItem(KEY))}catch{};if(z?.version===1){const fresh=JSON.parse(JSON.stringify(DEFAULT));for(const k of ['leagues','careers','settings'])if(z[k]&&typeof z[k]==='object'&&!Array.isArray(z[k]))fresh[k]=z[k];return fresh};return JSON.parse(JSON.stringify(DEFAULT))}
function save(state,store){try{if(store===undefined)store=globalThis.localStorage;if(!store||typeof store.setItem!=='function')return false;store.setItem(KEY,JSON.stringify(state));return true}catch{return false}}
function isPL(t){return CLUBS.has(clean(t.name))||CLUBS.has(clean(t.shortName))||CLUBS.has(clean(t.nameEn))}
function schedule(teams){const ids=[...new Set(teams.map((t)=>typeof t==='string'?t:key(t)))];if(ids.length<2)throw new Error('need two clubs');if(ids.length%2)ids.push(null);let a=ids.slice();const legs=[];for(let k=0;k<a.length-1;k++){const results=[];for(let j=0;j<a.length/2;j++){const x=a[j],y=a[a.length-1-j];if(x!==null&&y!==null)results.push(k%2===0?[x,y]:[y,x])}legs.push(results);a=[a[0],a[a.length-1],...a.slice(1,-1)]}return legs.concat(legs.map(r=>r.map(([a,b])=>[b,a])))}
function openLeague(state,t,teams,season='2026/27 개인 시즌 1'){const ids=teams.filter(isPL).map(key);if(ids.length!==20||!ids.includes(String(t)))return null;const id=String(t)+'@'+season;return state.leagues[id]??(state.leagues[id]={id,name:season,club:String(t),round:0,rounds:schedule(ids),results:[],seen:{}})}
function leagueFixture(l){if(!l||l.round>=l.rounds.length)return null;const f=l.rounds[l.round].find(p=>p.includes(l.club));return f?{round:l.round+1,home:f[0],away:f[1],foe:f[0]===l.club?f[1]:f[0],played:l.results.length}:null}
function drawScore(tag,home,away){let h=2166136261;for(const c of tag)h=Math.imul(h^c.charCodeAt(0),16777619);h>>>=0;const rng=()=>((h=(Math.imul(1664525,h)+1013904223)>>>0)/4294967296);
const r=globalThis.SF11Season?.teams||[],rating=id=>r.find(t=>key(t)===id)?.overall||75;
const diff=Math.min(10,Math.max(-10,rating(home)-rating(away)));
function goal(mean){let left=Math.exp(-mean),draw=1,i=0;do{draw*=rng();i++}while(draw>left&&i<10);return i-1}
return[goal(1.52+diff*.08),goal(1.26-diff*.074)]}
function leagueResult(l,matchId,user,opponent){const f=leagueFixture(l);if(!f||l.seen[matchId]||!Number.isSafeInteger(user)||!Number.isSafeInteger(opponent)||user<0||opponent<0)return false;let row=l.rounds[l.round].map(([h,a])=>{let official=h===l.club||a===l.club;let [hg,ag]=official?h===l.club?[user,opponent]:[opponent,user]:drawScore(l.id+'@'+l.round+h+a,h,a);return{h,a,hg,ag,simulated:!official}});l.results.push(...row);l.round++;l.seen[matchId]=1;return true;}
function standings(l,names={}){let rows=new Map();for(const r of l.rounds.flat()){for(const k of r)if(!rows.has(k))rows.set(k,{id:k,name:names[k]||k,p:0,w:0,d:0,l:0,gf:0,ga:0,gd:0,pts:0})}for(const m of l.results){let a=rows.get(m.h),b=rows.get(m.a);for(const [x,y,z] of [[a,m.hg,m.ag],[b,m.ag,m.hg]]){x.p++;x.gf+=y;x.ga+=z;x.gd=x.gf-x.ga;x[y>z?'w':y<z?'l':'d']++;x.pts+=y>z?3:y===z?1:0;}}return [...rows.values()].sort((a,b)=>b.pts-a.pts||b.gd-a.gd||b.gf-a.gf||a.name.localeCompare(b.name))}
function career(state,{club,role,id,name}){const k=[club,id||role].join(':');return state.careers[k]??(state.careers[k]={key:k,club:String(club),role,name,level:1,xp:0,sp:0,data:Object.fromEntries(metrics.map(k=>[k,0])),log:[],traits:[],selected:[],upgrades:{},seen:{}})}
function mission(role,tally={}){
 const options=role==='GK'?['선방',2,'saves']:['CB','LB','RB','DM'].includes(role)?['공 되찾기',2,'recoveries']:role==='CM'?['패스 성공',5,'passes']:['유효슈팅',1,'shotsOn'];
 const [label,target,key]=options,current=tally[key]||0;return{label,target,current,success:current>=target}
}
function result(c,matchId,tally={},outcome='draw'){if(c.seen[matchId])return null;c.seen[matchId]=true;const prior=c.level;for(const k of metrics){let d=k==='appearances'?1:Math.max(0,Math.min(300,Math.floor(+tally[k]||0)));c.data[k]=(Number(c.data[k])||0)+d;}
 const g=12+(mission(c.role,tally).success?8:0)+(outcome==='win'?8:outcome==='draw'?5:2)+Math.min(27,(tally.goals||0)*7+(tally.assists||0)*5+(tally.tackles||0)*2+(tally.saves||0)*2+(tally.links||0)*3)+Math.min(12,Math.floor((tally.passes||0)/4));
 c.xp+=g;c.level=1+Math.floor((Math.sqrt(1+c.xp/26)-1)*1.5);c.sp+=Math.max(0,c.level-prior);
 const won=Object.entries(TRAITS).filter(([k,v])=>v.who.includes(c.role)&&!c.traits.includes(k)&&Object.entries(v.unlock).every(([m,n])=>c.data[m]>=n)).map(([k])=>k);
 c.traits.push(...won);c.log.unshift({id:matchId,xp:g,outcome,won,tally:Object.fromEntries(metrics.map(k=>[k,+tally[k]||0]))});if(c.log.length>12)c.log.length=12;return{xp:g,won,level:c.level};}
function upgrade(c,what,base={}){if(attributes(c,base)[what]>=97||c.sp<1||!['speed','pass','shot','def','control','fitness'].includes(what)||(c.upgrades[what]||0)>=4)return false;c.sp--;c.upgrades[what]=(c.upgrades[what]||0)+1;return true}
function equip(c,k){if(!c.traits.includes(k))return false;let j=c.selected.indexOf(k);if(j>=0)c.selected.splice(j,1);else{if(c.selected.length>=2)return false;c.selected.push(k)}return true}
function attributes(c,a={}){let q={...a};for(const [k,v] of Object.entries(c.upgrades)){q[k]=Math.max(45,Math.min(97,(+q[k]||(k==='control'?73:75))+v*2))}return{...q,traits:[...c.selected],name:c.name||q.name}}
return{load,save,mission,isPL,schedule,openLeague,leagueFixture,leagueResult,standings,career,result,upgrade,equip,attributes,mods,TRAITS};
})();


// Read-only summary of Nine's existing same-origin saves. Never changes or exports a save.
import { h } from './ui.mjs';
export const NINE_KEYS = ['dny-career:career', 'dny-manager:save', 'dny-manager:live'];
const CLUBS = Object.freeze({c01:'LG 트윈스',c02:'두산 베어스',c03:'삼성 라이온즈',c04:'KIA 타이거즈',c05:'키움 히어로즈',c06:'한화 이글스',c07:'롯데 자이언츠',c08:'SSG 랜더스',c09:'NC 다이노스',c10:'KT 위즈'});
const ROLE = {B:'타자',P:'투수',TW:'투타 겸업'};
const STAGE = {market:'스토브리그',season:'정규시즌',post:'가을야구',review:'시즌 결산',draft:'신인 지명',fired:'감독 커리어 종료'};
const own = (o,k) => o != null && Object.hasOwn(o,k) ? o[k] : undefined;
const integer = (v,lo,hi) => Number.isInteger(v) && v>=lo && v<=hi;
const str = (v,n=30) => typeof v==='string' ? v.trim().slice(0,n) : '';
const num = v => Number.isFinite(v)&&v>=0&&v<=1e6 ? v : 0;
function parse(storage,key,max) {
  try {
    const s=storage.getItem(key);
    if(typeof s!=='string'||s.length>max)return null;
    const d=JSON.parse(s,(k,v)=>{if(['__proto__','constructor','prototype'].includes(k))throw Error('invalid key');return v;});
    return d && typeof d==='object'&&!Array.isArray(d)?d:null;
  } catch {return null;}
}
function team(id,year) {
  if(id==='c08'&&year!=null&&year<=2020)return 'SK 와이번스';
  if(id==='c05'&&year!=null&&year<=2018)return year===2008?'우리 히어로즈':year===2009?'히어로즈':'넥센 히어로즈';
  return own(CLUBS,id)||own(OVERSEAS,id)||'';
}
function ovr(p) {
  const s=p.stats;
  const keys=p.role==='P'?['control','stuff','velo']:p.role==='B'?['contact','power','speed']:['control','stuff','velo','contact','power','speed'];
  if(!s||!keys.every(k=>Number.isFinite(own(s,k))&&s[k]>0&&s[k]<=1000))return null;
  const rate=(k)=>s[k]<=99?s[k]:99+(k==='power'?18:12)*Math.log1p((s[k]-99)/(k==='power'?18:12));
  const b=()=>.42*rate('contact')+.42*rate('power')+.16*rate('speed');
  const a=()=>.45*rate('control')+.45*rate('stuff')+.1*Math.max(20,Math.min(99,20+(s.velo-130)*79/30));
  const n=p.role==='B'?b():p.role==='P'?a():Math.max(a(),b())+.08*Math.min(a(),b());
  return Math.round(n);
}
function career(storage) {
  const s=parse(storage,NINE_KEYS[0],420000),p=s?.player;
  if(s?.v!==2||!p||!own(ROLE,p.role)||!str(p.name)||!integer(p.age,15,55)||!['hs','draft','pro','retired'].includes(s.stage))return null;
  const year=integer(s.debutYear,2008,2027)&&integer(s.seasonNo,1,44)&&s.debutYear+s.seasonNo-1<=2051?s.debutYear+s.seasonNo-1:null;
  const phase=s.stage==='hs'?`고교 ${integer(s.hs?.grade,1,3)?s.hs.grade:''}학년`:s.stage==='draft'?'신인 드래프트':s.stage==='retired'?'은퇴':s.season?.phase==='post'?'가을야구':s.season?.phase==='end'?'시즌 결산':'시즌 진행';
  const label=s.stage==='pro'?(team(p.abroad?.team||p.teamId,year)||({us:'MLB',jp:'NPB'}[p.abroad?.league]||'프로')):'';
  const headline=[str(p.name),label||null,`${p.age}세`,ROLE[p.role]].filter(Boolean).join(' · ');
  const r=ovr(p), detail=[s.stage==='pro'?(year?`${year} 시즌`:`${num(s.seasonNo)}년차`):null,phase,r==null?null:`OVR ${r}`,s.stage==='pro'&&s.season&&integer(s.season.day,0,200)?`${s.season.day}경기 진행`:null].filter(Boolean).join(' · ');
  const parts=Array.isArray(s.season?.eng?.parts)?s.season.eng.parts.slice(0,300):[];
  const post=s.season?.phase==='post'&&s.season?.eng?.post;
  const line=post?[post]:parts;
  const sum=(side,key)=>line.reduce((n,x)=>n+num(x?.[side]?.[key]),0);
  const ab=sum('bat','ab'), pa=sum('bat','pa'), out=sum('pit','outs'), metrics=[];
  if(p.role!=='P'&&(ab||pa)) metrics.push(`타율 ${ab?(sum('bat','h')/ab).toFixed(3):'—'} · ${sum('bat','hr')}홈런`);
  if(p.role!=='B'&&out) metrics.push(`ERA ${(sum('pit','er')*27/out).toFixed(2)} · ${sum('pit','w')}승`);
  return {headline,detail,extra:metrics.join(' / ')};
}
function manager(storage) {
  const w=parse(storage,NINE_KEYS[1],1600000),c=own(w?.clubs,w?.me);
  if(w?.v!==1||!own(CLUBS,w.me)||!own(STAGE,w.phase)||!integer(w.year,2000,2300)||!integer(w.day,0,200)||!c)return null;
  const valid=x=>x&&['w','l','d','rs','ra'].every(k=>integer(x[k],0,100000));
  if(!valid(c))return null;
  const pct=x=>x.w+x.l?x.w/(x.w+x.l):0, ids=Object.keys(CLUBS);
  const rows=ids.map(id=>({id,...own(w.clubs,id)}));
  const ranked=rows.every(valid)?rows.sort((a,b)=>pct(b)-pct(a)||b.w-a.w||(b.rs-b.ra)-(a.rs-a.ra)):null;
  const games=c.w+c.l+c.d;
  const headline=CLUBS[w.me], detail=[`${w.year} 시즌`,STAGE[w.phase],w.phase==='season'?`${games}/144경기`:null].filter(Boolean).join(' · ');
  const rec=`${c.w}승 ${c.l}패 ${c.d}무`,rank=games&&ranked?`${ranked.findIndex(x=>x.id===w.me)+1}위 · `:'';
  const m=parse(storage,NINE_KEYS[2],1600000);
  const home=m?.t?.[1]?.club, away=m?.t?.[0]?.club;
  const seed=`${w.seed}:g${w.year}:${w.phase}:${w.day}:${home}${w.phase==='post'?':'+w.pn:''}`;
  const active=['season','post'].includes(w.phase)&&m?.v===1&&!m.done&&m.seed===seed&&[home,away].includes(w.me)&&own(CLUBS,home)&&own(CLUBS,away)&&integer(m.inn,1,30)&&integer(m.half,0,1)&&integer(m.outs,0,2)&&Array.isArray(m.score)&&m.score.length===2&&m.score.every(x=>integer(x,0,99));
  return {headline,detail,extra:active?`${CLUBS[away]} ${m.score[0]} : ${m.score[1]} ${CLUBS[home]} · ${m.inn}회${m.half?'말':'초'} ${m.outs}아웃`:rank+rec,active};
}
export function readNineStatus(storage) {
  return {career:career(storage),manager:manager(storage)};
}
export function nineStatusPanel(){
  let state;
  try{state=readNineStatus(globalThis.localStorage);}catch{state={career:null,manager:null};}
  return h('div',{class:'nine-saves','data-nine-saves':true},...[
    ['career','선수키우기','../?mode=career'],['manager','감독모드','../?mode=manager']
  ].map(([id,label,href])=>{
    const s=state[id];
    return h('a',{class:'nine-save',href,'data-act':`nine-${id}`},h('span',{class:'nine-save-label'},label,h('span',{class:'nine-save-state'},s?.active?'경기 중':s?'이어서':'시작하기')),
      h('strong',null,s?.headline||'진행 중인 기록 없음'),s&&h('span',{class:'nine-save-detail'},s.detail),s?.extra&&h('span',{class:'nine-save-extra'},s.extra));
  }));
}
const OVERSEAS = Object.freeze(
{"u01": "볼티모어 오리올스", "u02": "보스턴 레드삭스", "u03": "뉴욕 양키스", "u04": "탬파베이 레이스", "u05": "토론토 블루제이스", "u06": "시카고 화이트삭스", "u07": "클리블랜드 가디언스", "u08": "디트로이트 타이거스", "u09": "캔자스시티 로열스", "u10": "미네소타 트윈스", "u11": "휴스턴 애스트로스", "u12": "로스앤젤레스 에인절스", "u13": "애슬레틱스", "u14": "시애틀 매리너스", "u15": "텍사스 레인저스", "u16": "애틀랜타 브레이브스", "u17": "마이애미 말린스", "u18": "뉴욕 메츠", "u19": "필라델피아 필리스", "u20": "워싱턴 내셔널스", "u21": "시카고 컵스", "u22": "신시내티 레즈", "u23": "밀워키 브루어스", "u24": "피츠버그 파이리츠", "u25": "세인트루이스 카디널스", "u26": "애리조나 다이아몬드백스", "u27": "콜로라도 로키스", "u28": "로스앤젤레스 다저스", "u29": "샌디에이고 파드리스", "u30": "샌프란시스코 자이언츠", "j01": "요미우리 자이언츠", "j02": "한신 타이거스", "j03": "요코하마 DeNA 베이스타즈", "j04": "히로시마 도요 카프", "j05": "도쿄 야쿠르트 스왈로즈", "j06": "주니치 드래곤즈", "j07": "후쿠오카 소프트뱅크 호크스", "j08": "홋카이도 닛폰햄 파이터스", "j09": "오릭스 버팔로즈", "j10": "도호쿠 라쿠텐 골든이글스", "j11": "사이타마 세이부 라이온즈", "j12": "치바 롯데 마린즈"});

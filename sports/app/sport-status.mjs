// The caller supplies the unified game's validated saved state (never writes state here).
import { averages, played, myOvr } from '../core/career/season.mjs';
import { managerFixture, managerTable } from '../core/manager/season.mjs';
import * as five from '../core/five/game.mjs';
import * as eleven from '../core/eleven/game.mjs';
import { teamOf, stageName, posOf } from './screens/common.mjs';
import { WORDS } from './words.mjs';

const phases={block:'시즌 진행',event:'시즌 이벤트',clutch:'승부처',clutchEnd:'경기 결과',playoff:'포스트시즌',summary:'시즌 결산',trait:'특성 선택',sig:'고유 특성 선택',draft:'신인 지명',offers:'계약 협상',retire:'은퇴 결정',retired:'은퇴'};
const scoreLine=(a,b,x,y)=>`${a} ${x} : ${y} ${b}`;
const clockText=(s)=>{const n=Math.max(0,Math.ceil(s));return `${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`;};
function careerSummary(c,pack){
  if(!c)return null;
  const w=WORDS[pack.id],t=teamOf(pack,c),p=c.p,S=c.season,game=['clutch','clutchEnd'].includes(c.phase)?c.card?.game:null;
  const headline=[p.name,t?.name,`${p.age}세`,posOf(pack,p.pos)?.label].filter(Boolean).join(' · ');
  const detail=[stageName(c),phases[c.phase]||'시즌 진행',`OVR ${Math.round(myOvr(c,pack))}`,played(c)?`${played(c)}경기`:null].filter(Boolean).join(' · ');
  let extra=S.gp>0?w.line(pack,averages(c,pack),S.gp):w.record(S);
  if(game){
    const base=w.base(game,c.stage==='am'),sum=side=>game.log.filter(x=>x.side===side).reduce((n,x)=>n+x.pts,0);
    const opp=teamOf(pack,c,c.card.opp);
    const score=scoreLine(t?.name||'우리 팀',opp?.name||'상대',base+Math.max(0,game.diff)+sum('off'),base+Math.max(0,-game.diff)+sum('def'));
    extra=`${score} · ${game.log.length}장면 완료`;
  }
  return {headline,detail,extra,active:c.phase==='clutch',state:c.phase==='clutchEnd'?'결과 확인':undefined};
}
function managerSummary(m,pack){
  if(!m)return null;
  const sport=pack.id,G=sport==='five'?five:eleven,team=pack.teams[m.team],r=m.table[m.team],n=r.w+r.d+r.l,
    phase=m.phase==='season'?'정규시즌':m.phase==='post'?'포스트시즌':'시즌 결산';
  const detail=[m.calendar==='official'&&m.year===0?'2026/27 시즌':`시즌 ${m.year+1}`,phase,`${n}경기`].join(' · ');
  const rank=n?managerTable(m,pack).findIndex(x=>x.i===m.team)+1:0;
  const record=`${rank?rank+'위 · ':''}${r.w}승 ${sport==='eleven'?r.d+'무 ':''}${r.l}패`;
  const g=m.live?.game;
  if(g){
    const [a,b]=G.scoreOf(g);
    const part=g.phase==='over'?'결과 확인':g.phase==='break'?'경기 휴식':g.phase==='pens'?'승부차기':sport==='five'?`${G.partName(g)} ${clockText(g.left)}`:`${g.part?'후반':'전반'} ${G.minute(g,g.left)}분`;
    return {headline:team.name,detail,extra:`${scoreLine(pack.teams[g.us].name,pack.teams[g.them].name,a,b)} · ${part}`,active:g.phase!=='over',state:g.phase==='over'?'결과 확인':undefined};
  }
  const f=m.phase==='summary'?null:managerFixture(m,pack);
  return {headline:team.name,detail,extra:record,next:f?`다음 경기 · ${pack.teams[f.home===m.team?f.away:f.home]?.name||'상대 미정'}`:null};
}
export function sportStatus(save,pack){
  return {career:careerSummary(save.careers?.[pack.id],pack),manager:managerSummary(save.managers?.[pack.id],pack)};
}

// Standalone career records use distinct existing storage keys; read-only summary.
export const STANDALONE_KEYS=['signature-five-halfspace-career-v3','signature-five-halfspace-career-v2','signature-eleven:journeys:v1'];
export function standaloneCareerStatus(id,storage){
  try{
    storage=storage??globalThis.localStorage;
    const read=k=>{const raw=storage.getItem(k);return raw&&raw.length<2000000?JSON.parse(raw):null};
    if(id==='eleven'){
      const q=read(STANDALONE_KEYS[2]);
      if(q?.v!==1||!Array.isArray(q.profiles))return null;
      const p=q.profiles.find(x=>x?.id===q.preferred)||q.profiles[0];
      if(!p||typeof p.name!=='string')return null;
      return {headline:p.name.slice(0,30),detail:`${17+(Number.isInteger(p.year)?p.year:0)}세 / ${Array.isArray(p.ledger)?p.ledger.length:0}경기`};
    }
    if(id==='five'){
      const q=read(STANDALONE_KEYS[0])||read(STANDALONE_KEYS[1]);
      if(!q||typeof q!=='object'||Array.isArray(q))return null;
      const rows=Object.entries(q).filter(([k,v])=>v&&typeof v==='object'&&Number.isFinite(v.games));
      if(!rows.length)return null;
      rows.sort((a,b)=>b[1].games-a[1].games);
      const [k,p]=rows[0];
      const label=typeof p.bio?.name==='string'?p.bio.name:k.startsWith('mypath:')?k.slice(7):/^\d+$/.test(k)?'저장된 선수':k;
      return {headline:label.slice(0,30),detail:`${rows.length}명 / ${Math.max(0,p.games)}경기`};
    }
  }catch{}
  return null;
}

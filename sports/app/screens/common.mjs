import { averages, half, minutesOf, myOvr, played, seedRank, table, teamPower } from './rules.mjs';
import { button, h, homeKit, inkOn, mixHex, signed } from '../ui.mjs';
import { keeperOverall } from '../../core/career/player.mjs';
import { keeperRatings } from '../../core/eleven/keeper.mjs';
import { face } from '../face.mjs';
export { averages, half, minutesOf, myOvr, played, seedRank, table, teamPower };

const AM_KITS = [['#1f5fa8', '#ffffff'], ['#a3262a', '#ffd36b'], ['#1c6b4a', '#ffffff'], ['#5a2d82', '#f3d35c'], ['#24303c', '#f28c28'], ['#b5541c', '#ffffff'], ['#0f6f7c', '#ffffff'], ['#7a1f3d', '#ffffff']];
/** 아마추어 학교도 프로 팀과 같은 모양으로 돌려준다 */
export const teamOf = (pack, c, i = c.stage === 'am' ? c.amTeam : c.team, am = c.stage === 'am') => (am ? { name: pack.amTeams[i], id: pack.amTeams[i], kit: AM_KITS[i % AM_KITS.length] } : pack.teams[i]);
export const posOf = (pack, id) => pack.sport.positions.find((p) => p.id === id);
export const typeName = (pack, id) => pack.sport.types.find((t) => t.id === id).label;
export const statName = (pack, id) => ({ coach: '감독 신뢰', fame: '인기', chem: '호흡', cond: '체력', out: '결장 경기' }[id] || pack.sport.stats.find((s) => s.id === id)?.label || id);
export const stageName = (c) => (c.stage === 'pro' ? `프로 ${c.pro}년차` : c.p.age < 18 ? `고교 ${c.p.age - 14}학년` : '대학 1학년');
export const band = (kit) => ({ '--team': kit[0], '--trim': kit[1], '--on': inkOn(kit[0]), '--deep': mixHex(kit[0], '#0d1014', 0.3) });
/** 팀 색 머리띠: 등번호가 크게 깔리고 얼굴과 이름이 얹힌다 */
export function topBand(pack, c, right) {
  const t = teamOf(pack, c), n = c.p;
  return h('header', { class: 'band', style: band(t.kit) }, h('span', { class: 'bigno', 'aria-hidden': 'true' }, n.no), face(n.look,homeKit(t.kit),n.no,{sport:pack.id,pos:n.pos,height:n.h}),
    h('div', { class: 'who' }, h('h1', null, n.name), h('p', null, `${t.name} · ${posOf(pack, n.pos).label}`), h('p', null, `${stageName(c)} · ${n.age}세`)), right);
}
export const chip = (kit, label) => h('span', { class: 'teamchip', style: { '--team': kit[0], '--trim': kit[1] } }, label);
export const deltas = (pack, list) => (list?.length ? h('ul', { class: 'deltas' }, list.map(([k, v]) => h('li', { class: (k === 'out' ? -Math.abs(v) : v) > 0 ? 'up' : 'down' }, `${statName(pack, k)} ${k === 'out' ? Math.abs(v) : signed(v)}`))) : null);
export const lastLine = (c) => (c.last && c.last.games ? h('p', { class: 'lastline' }, `지난 구간 ${c.last.w}승 ${c.last.d ? `${c.last.d}무 ` : ''}${c.last.l}패`, c.last.hurt ? `, 부상으로 ${c.last.miss}경기 결장` : '') : null);
// Exact Signature Nine stat-profile.js palette. Use the displayed rounded integer
// so a displayed 90 never receives the 80–89 color. Only Five opts in.
export function ratingTier(v){const n=Math.round(v);return n>=90?90:n>=80?80:n>=70?70:n>=60?60:0;}
export const ratingColor=v=>({90:'#76e4c9',80:'#80d27b',70:'#f0d26a',60:'#f3a064',0:'#ff7777'})[ratingTier(v)];
export function ratingProps(pack,v,style={}){return pack?.id==='five'?{'data-rating-tier':ratingTier(v),style:{...style,'--rating-color':ratingColor(v)}}:{style};}
export function ratingNumber(pack,v){return pack?.id==='five'?h('span',{class:'rating-number',...ratingProps(pack,v)},Math.round(v)):Math.round(v);}
export const statBar = (label, v, from = v, pack=null) => h('div', { class: 'stat',...ratingProps(pack,v) }, h('span', null, label), h('i', { class: 'bar' }, h('i', { style: { width: `${Math.max(2, ((v - 20) / 79) * 100)}%` } })), h('b', null, Math.round(v)), from !== v && h('em', { class: v > from ? 'up' : 'down' }, signed(Math.round((v - from) * 10) / 10)));
export const foot = (...b) => h('footer', { class: 'foot' }, b);
export { button };

// Keeper values use explicit game ratings when present, otherwise the engine's same estimate.
export const GK_LABELS={reflex:'반사신경',catch:'캐치',clear:'걷어내기',buildUp:'빌드업'};
export function keeperOfRow(pack,team,rowIndex){const row=team.players[rowIndex];if(pack.id!=='eleven'||!row||pack.sport.positions[row[1]]?.id!=='GK')return null;const r=Object.fromEntries(pack.sport.stats.map((s,i)=>[s.id,row[4+i]]));return keeperRatings(r,team.identities?.[rowIndex]?.gk);}
export const keeperOfPlayer=(pack,p)=>pack.id==='eleven'&&p.pos==='GK'?keeperRatings(p.st,p.gk):null;
export const keeperBars=gk=>gk?Object.entries(GK_LABELS).map(([k,label])=>statBar(label,gk[k])):null;

export const keeperScoreOfRow=(pack,team,i)=>{const gk=keeperOfRow(pack,team,i);return gk?Math.round(keeperOverall({},gk)):null;};

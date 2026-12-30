import { cleanName, LOOK } from '../../core/save.mjs';
import { BANDS, BEARDS, HAIR, HAIRS, SKIN, face } from '../face.mjs';
import { sportStatus } from '../sport-status.mjs';
import { nineStatusPanel, NINE_KEYS } from '../nine-status.mjs';
import { LINKS } from '../config.mjs';
import { button, h, mount } from '../ui.mjs';
import { WORDS } from '../words.mjs';
import { foot, myOvr, posOf, stageName, teamOf, typeName } from './common.mjs';
import { villageMap } from './village.mjs';

/** Existing mode handlers are preserved; the same compact save cards as Nine replace duplicate buttons. */
function sport(app, id) {
  const { save, packs } = app, w = WORDS[id], pack = packs[id], c = save.careers[id], p = save.play[id], live = p?.live || p?.cupLive;
  const state=sportStatus(save,pack);
  const card=(mode,label,run)=>{
    const s=state[mode];
    return button(`${mode}-${id}`,[
      h('span',{class:'nine-save-label'},label,h('span',{class:'nine-save-state'},s?.state||(s?.active?'경기 중':s?'이어서':'시작하기'))),
      h('strong',null,s?.headline||'진행 중인 기록 없음'),
      s&&h('span',{class:'nine-save-detail'},s.detail),
      s?.extra&&h('span',{class:'nine-save-extra'},s.extra),
      s?.next&&h('span',{class:'nine-save-detail'},s.next)
    ],run,{class:'nine-save sport-save'});
  };
  return h('section', { class: `sport ${id}` },
    h('div',{class:'nine-main-head'},h('div',null,h('h2',null,w.name),h('p',null,w.pitch)),h('a',{href:LINKS[id],class:'enter','data-act':`enter-${id}`,'aria-label':`${w.game} 최신 본판 들어가기`},'들어가기')),
    h('div',{class:'nine-saves','data-sport-saves':id},card('career','통합 선수키우기',()=>{app.sport=id;c?app.career():create(app);}),card('manager','통합 감독모드',()=>app.manager(id))),
    h('div',{class:'sport-quick'},button(`play-${id}`,'통합 경기',()=>app.openSport(id),{class:'text',note:live?'이어하기':null}),button(`quick-${id}`,'통합 '+w.clutch,()=>{app.sport=id;app.quick();},{class:'text'})));
}
const nine = (props, ...kids) => h('a', { href: LINKS.nine, ...props }, ...kids);
/** 첫 화면은 스포츠 마을이다. 경기장을 누르면 바로 경기로 가고, 나머지 모드는 카드에 있다. */
export function hub(app) {
  const { save } = app, tag = (id, label, aria, run) => button(`go-${id}`, h('span', null, label), run, { class: 'tag', aria });
  mount('hub', h('header', { class: 'title' }, h('h1', null, '시그니처 스포츠'), h('nav', null, button('hall', '명예의 전당', () => hall(app), { class: 'text', note: save.hall.length ? String(save.hall.length) : null }), button('settings', '설정', () => app.settings(hubBack(app)), { class: 'text' }))),
    villageMap({ nine: nine({ class: 'btn tag', 'data-act': 'go-nine', 'aria-label': '야구장, 나인 들어가기' }, h('span', null, '야구장')), eleven: h('a',{href:LINKS.eleven,class:'btn tag','data-act':'go-eleven','aria-label':'축구장, 일레븐 최신 본판 들어가기'},h('span',null,'축구장')), five: h('a',{href:LINKS.five,class:'btn tag','data-act':'go-five','aria-label':'농구장, 파이브 최신 본판 들어가기'},h('span',null,'농구장')), hall: tag('hall', '전당', '명예의 전당 보기', () => hall(app)) }),
    h('div', { class: 'sports' }, h('p', { class: 'say' }, '경기장을 누르면 최신 본판으로 이동합니다. 통합 모드 기록은 여기서 이어갈 수 있습니다.'), h('section',{class:'sport nine'},h('div',{class:'nine-main-head'},h('div',null,h('h2',null,'나인'),h('p',null,'야구. 3D 경기')),nine({class:'enter','data-act':'nine'},'들어가기')),nineStatusPanel()), sport(app, 'eleven'), sport(app, 'five')));
}
function refreshNine(){const panel=document.querySelector('[data-nine-saves]');if(panel)panel.replaceWith(nineStatusPanel());}
if(typeof window!=='undefined'){
  window.addEventListener('storage',e=>{if(e.key===null||NINE_KEYS.includes(e.key))refreshNine();});
  window.addEventListener('pageshow',refreshNine);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshNine();});
}
const hubBack = (app) => () => hub(app);

export function hall(app) {
  const { save, packs } = app;
  mount('hall', h('header', { class: 'plain' }, h('h1', null, '명예의 전당'), h('p', null, save.hall.length ? '은퇴한 선수가 평가 점수 순서로 남습니다.' : '아직 은퇴한 선수가 없습니다. 첫 커리어를 끝까지 가 보세요.')),
    h('ol', { class: 'halllist' }, save.hall.map((e) => { const p = packs[e.sport], t = p.teams[e.team]; return h('li', null, face(e.look,t?.kit,e.no,{sport:e.sport,pos:e.pos}), h('div', null, h('b', null, e.name), h('span', null, `${WORDS[e.sport].game} ${posOf(p, e.pos).label} · ${typeName(p, e.type)}`), h('span', null, `${e.seasons}시즌 · 최고 ${Math.round(e.peak)} · 우승 ${e.rings} · MVP ${e.mvp}`)), h('div', { class: 'grade' }, h('b', null, e.score), h('span', null, e.grade))); })),
    foot(button('back', '돌아가기', hubBack(app), { main: true })));
}

const NAMES = ['한도윤', '서강민', '이지호', '박시우', '최하람', '정유찬', '강태오', '윤재하', '임서준', '오세진', '문가온', '배주원'];
const pickOf = (n) => Math.floor(Math.random() * n), randomLook = sport => Object.fromEntries(Object.entries(LOOK).map(([k, n]) => [k, k === 'beard' ? 0 : k === 'color' ? pickOf(3) : sport==='eleven'&&k==='band'?0:pickOf(n)]));
let form = null;
export function create(app) {
  const { pack } = app, S = pack.sport;
  if (form?.sport !== app.sport) form = { sport: app.sport, name: NAMES[pickOf(NAMES.length)], no: 1 + pickOf(app.sport === 'five' ? 45 : 30), ...app.w.defaults, look: randomLook(app.sport) };
  const draw = () => create(app), set = (o) => () => { form = { ...form, ...o }; draw(); }, pos = posOf(pack, form.pos);
  const input = h('input', { id: 'pname', value: form.name, maxlength: 10, autocomplete: 'off', enterkeyhint: 'done', on: { input: (e) => { form.name = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') e.target.blur(); } } });
  const no = h('input', { id: 'pno', type: 'text', inputmode: 'numeric', value: form.no, maxlength: 2, on: { input: (e) => { const v = Number(e.target.value.replace(/\D/g, '')); form.no = Math.min(99, v || 0); }, change: () => draw() } });
  const step = (k, names, label) => h('div', { class: 'stepper' }, h('span', null, label), button(`${k}-`, '‹', () => { form.look = { ...form.look, [k]: (form.look[k] + LOOK[k] - 1) % LOOK[k] }; draw(); }, { aria: `${label} 이전` }), h('b', null, typeof names === 'function' ? names(form.look[k]) : names[form.look[k]]), button(`${k}+`, '›', () => { form.look = { ...form.look, [k]: (form.look[k] + 1) % LOOK[k] }; draw(); }, { aria: `${label} 다음` }));
  const dot = (list) => (i) => h('i', { class: 'swatch', style: { background: list[i] } });
  const portraitFace=()=>face(form.look,app.sport==='eleven'?['#21634c','#f1eee3']:['#f2641e','#ffffff'],form.no,{sport:app.sport,full:true,height:form.h,pos:form.pos});
  const high = h('input', { id: 'ph', type: 'range', min: pos.height - 12, max: pos.height + 12, value: form.h, on: { input: (e) => { form.h = Number(e.target.value); document.getElementById('phv').textContent = `${form.h}cm`;if(app.sport==='eleven')document.querySelector('.portrait .face')?.replaceWith(portraitFace()); } } });
  mount('create', h('header', { class: 'plain' }, h('h1', null, `${app.w.game} 선수 만들기`)),
    h('section', { class: 'looks' }, h('div', { class: 'portrait' }, portraitFace(), button('dice', '무작위', () => { form = { ...form, name: NAMES[pickOf(NAMES.length)], look: randomLook(app.sport) }; draw(); }, { class: 'line' })),
      h('div', { class: 'steppers' }, step('skin', dot(SKIN), '피부'), step('hair', HAIRS, '머리'), step('color', dot(HAIR), '머리색'), step('beard', BEARDS, '수염'), step('band', BANDS, '머리띠'))),
    h('section', { class: 'fields' }, h('label', { for: 'pname' }, '이름', input), h('label', { for: 'pno' }, '등번호', no), h('label', { for: 'ph', class: 'wide' }, h('span', null, '키 ', h('b', { id: 'phv' }, `${form.h}cm`)), high)),
    h('section', null, h('h2', null, '포지션'), h('div', { class: 'seg' }, S.positions.filter((p) => !p.hidden).map((p) => button(`pos-${p.id}`, p.id, set({ pos: p.id, h: p.height, type: S.typesByPos[p.id].includes(form.type) ? form.type : S.typesByPos[p.id][0] }), { on: p.id === form.pos, aria: p.label }))), h('p', { class: 'say' }, pos.label)),
    h('section', null, h('h2', null, '플레이 유형'), h('div', { class: 'rows' }, S.typesByPos[form.pos].map((id) => { const t = S.types.find((x) => x.id === id); return button(`type-${id}`, h('span', null, t.label), set({ type: id }), { on: id === form.type, note: t.desc }); }))),
    foot(button('back', '취소', hubBack(app)), button('start', '입학하기', () => { const name = cleanName(form.name); if (!name) { input.focus(); app.say('이름을 한 글자 이상 적어 주세요.'); return; } const { sport: _, ...rest } = form; app.start({ ...rest, name }); form = null; }, { main: true })));
}

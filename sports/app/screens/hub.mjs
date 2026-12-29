import { cleanName, LOOK } from '../../core/save.mjs';
import { BANDS, BEARDS, HAIR, HAIRS, SKIN, face } from '../face.mjs';
import { LINKS } from '../config.mjs';
import { button, h, mount } from '../ui.mjs';
import { WORDS } from '../words.mjs';
import { foot, myOvr, posOf, stageName, teamOf, typeName } from './common.mjs';

const lines = { // 종목마다 자기 경기장 선을 배경으로 쓴다
  five: ['M200 0v44a60 60 0 0 1-120 0V0', 'M20 0v30a122 122 0 0 0 240 0V0', 'M116 10h48', 'M140 104a24 24 0 1 0 .1 0'],
  nine: ['M140 118L44 22a136 136 0 0 1 192 0z', 'M140 118l-40-40 40-40 40 40z', 'M140 84a7 7 0 1 0 .1 0'],
  eleven: ['M0 60h280', 'M140 28a32 32 0 1 0 .1 0', 'M70 0v26h140V0', 'M70 120V94h140v26'],
};
const field = (id) => h('svg', { viewBox: '0 0 280 120', class: 'lines', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid slice' }, lines[id].map((d) => h('path', { d })));

/** 직접 만든 종목 카드. 경기와 선수 키우기가 나란히 있다. */
function sport(app, id) {
  const { save, packs } = app, w = WORDS[id], pack = packs[id], c = save.careers[id], t = c && teamOf(pack, c), p = save.play[id], live = p?.live || p?.cupLive;
  return h('section', { class: `sport ${id}` }, field(id), h('div', { class: 'sportbody' },
    c ? h('div', { class: 'mine' }, face(c.p.look, t.kit, c.p.no), h('div', null, h('h2', null, w.name), h('p', null, h('b', null, c.p.name), ` · ${t.name} ${posOf(pack, c.p.pos).label}`), h('p', null, `${stageName(c)} · 종합 ${Math.round(myOvr(c, pack))}`))) : h('div', null, h('h2', null, w.name), h('p', null, w.pitch)),
    h('div', { class: 'two' }, button(`play-${id}`, '경기하기', () => app.openSport(id), { main: true, note: live ? '하던 경기 있음' : null }), button(`career-${id}`, c ? '키우기 이어서' : '선수 키우기', () => { app.sport = id; c ? app.career() : create(app); }, { main: true, class: 'alt' })),
    h('div',{class:'sport-secondary'},button(`manager-${id}`,save.managers?.[id]?'감독 모드 이어서':'감독 모드',()=>app.manager(id),{class:'text'}),button(`quick-${id}`,w.clutch,()=>{app.sport=id;app.quick();},{class:'text'}))));
}
export function hub(app) {
  const { save } = app;
  mount('hub', h('header', { class: 'title' }, h('h1', null, '시그니처 스포츠'), h('nav', null, button('hall', '명예의 전당', () => hall(app), { class: 'text', note: save.hall.length ? String(save.hall.length) : null }), button('settings', '설정', () => app.settings(hubBack(app)), { class: 'text' }))),
    h('div', { class: 'sports' }, h('a', { class: 'sport nine', href: LINKS.nine, 'data-act': 'nine' }, field('nine'), h('div', { class: 'sportbody' }, h('h2', null, '나인'), h('p', null, '야구. 3D 경기, 선수 키우기, 감독모드'), h('b', { class: 'enter' }, '들어가기'))), sport(app, 'eleven'), sport(app, 'five')));
}
const hubBack = (app) => () => hub(app);

export function hall(app) {
  const { save, packs } = app;
  mount('hall', h('header', { class: 'plain' }, h('h1', null, '명예의 전당'), h('p', null, save.hall.length ? '은퇴한 선수가 평가 점수 순서로 남습니다.' : '아직 은퇴한 선수가 없습니다. 첫 커리어를 끝까지 가 보세요.')),
    h('ol', { class: 'halllist' }, save.hall.map((e) => { const p = packs[e.sport], t = p.teams[e.team]; return h('li', null, face(e.look, t?.kit, e.no), h('div', null, h('b', null, e.name), h('span', null, `${WORDS[e.sport].game} ${posOf(p, e.pos).label} · ${typeName(p, e.type)}`), h('span', null, `${e.seasons}시즌 · 최고 ${Math.round(e.peak)} · 우승 ${e.rings} · MVP ${e.mvp}`)), h('div', { class: 'grade' }, h('b', null, e.score), h('span', null, e.grade))); })),
    foot(button('back', '돌아가기', hubBack(app), { main: true })));
}

const NAMES = ['한도윤', '서강민', '이지호', '박시우', '최하람', '정유찬', '강태오', '윤재하', '임서준', '오세진', '문가온', '배주원'];
const pickOf = (n) => Math.floor(Math.random() * n), randomLook = () => Object.fromEntries(Object.entries(LOOK).map(([k, n]) => [k, k === 'beard' ? 0 : k === 'color' ? pickOf(3) : pickOf(n)]));
let form = null;
export function create(app) {
  const { pack } = app, S = pack.sport;
  if (form?.sport !== app.sport) form = { sport: app.sport, name: NAMES[pickOf(NAMES.length)], no: 1 + pickOf(app.sport === 'five' ? 45 : 30), ...app.w.defaults, look: randomLook() };
  const draw = () => create(app), set = (o) => () => { form = { ...form, ...o }; draw(); }, pos = posOf(pack, form.pos);
  const input = h('input', { id: 'pname', value: form.name, maxlength: 10, autocomplete: 'off', enterkeyhint: 'done', on: { input: (e) => { form.name = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') e.target.blur(); } } });
  const no = h('input', { id: 'pno', type: 'text', inputmode: 'numeric', value: form.no, maxlength: 2, on: { input: (e) => { const v = Number(e.target.value.replace(/\D/g, '')); form.no = Math.min(99, v || 0); }, change: () => draw() } });
  const step = (k, names, label) => h('div', { class: 'stepper' }, h('span', null, label), button(`${k}-`, '‹', () => { form.look = { ...form.look, [k]: (form.look[k] + LOOK[k] - 1) % LOOK[k] }; draw(); }, { aria: `${label} 이전` }), h('b', null, typeof names === 'function' ? names(form.look[k]) : names[form.look[k]]), button(`${k}+`, '›', () => { form.look = { ...form.look, [k]: (form.look[k] + 1) % LOOK[k] }; draw(); }, { aria: `${label} 다음` }));
  const dot = (list) => (i) => h('i', { class: 'swatch', style: { background: list[i] } });
  const high = h('input', { id: 'ph', type: 'range', min: pos.height - 12, max: pos.height + 12, value: form.h, on: { input: (e) => { form.h = Number(e.target.value); document.getElementById('phv').textContent = `${form.h}cm`; } } });
  mount('create', h('header', { class: 'plain' }, h('h1', null, `${app.w.game} 선수 만들기`)),
    h('section', { class: 'looks' }, h('div', { class: 'portrait' }, face(form.look, ['#f2641e', '#ffffff'], form.no), button('dice', '무작위', () => { form = { ...form, name: NAMES[pickOf(NAMES.length)], look: randomLook() }; draw(); }, { class: 'line' })),
      h('div', { class: 'steppers' }, step('skin', dot(SKIN), '피부'), step('hair', HAIRS, '머리'), step('color', dot(HAIR), '머리색'), step('beard', BEARDS, '수염'), step('band', BANDS, '머리띠'))),
    h('section', { class: 'fields' }, h('label', { for: 'pname' }, '이름', input), h('label', { for: 'pno' }, '등번호', no), h('label', { for: 'ph', class: 'wide' }, h('span', null, '키 ', h('b', { id: 'phv' }, `${form.h}cm`)), high)),
    h('section', null, h('h2', null, '포지션'), h('div', { class: 'seg' }, S.positions.filter((p) => !p.hidden).map((p) => button(`pos-${p.id}`, p.id, set({ pos: p.id, h: p.height, type: S.typesByPos[p.id].includes(form.type) ? form.type : S.typesByPos[p.id][0] }), { on: p.id === form.pos, aria: p.label }))), h('p', { class: 'say' }, pos.label)),
    h('section', null, h('h2', null, '플레이 유형'), h('div', { class: 'rows' }, S.typesByPos[form.pos].map((id) => { const t = S.types.find((x) => x.id === id); return button(`type-${id}`, h('span', null, t.label), set({ type: id }), { on: id === form.type, note: t.desc }); }))),
    foot(button('back', '취소', hubBack(app)), button('start', '입학하기', () => { const name = cleanName(form.name); if (!name) { input.focus(); app.say('이름을 한 글자 이상 적어 주세요.'); return; } const { sport: _, ...rest } = form; app.start({ ...rest, name }); form = null; }, { main: true })));
}

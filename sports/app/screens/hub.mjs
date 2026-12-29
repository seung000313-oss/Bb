import { cleanName, LOOK } from '../../core/save.mjs';
import { BANDS, BEARDS, HAIR, HAIRS, SKIN, face } from '../face.mjs';
import { LINKS } from '../config.mjs';
import { button, h, mount } from '../ui.mjs';
import { WORDS } from '../words.mjs';
import { foot, myOvr, posOf, stageName, teamOf, typeName } from './common.mjs';
import { villageMap } from './village.mjs';

/** 종목 카드. 경기와 선수 키우기가 나란히 있다. */
function sport(app, id) {
  const { save, packs } = app, w = WORDS[id], pack = packs[id], c = save.careers[id], t = c && teamOf(pack, c), p = save.play[id], live = p?.live || p?.cupLive;
  return h('section', { class: `sport ${id}` },
    c ? h('div', { class: 'mine' }, face(c.p.look, t.kit, c.p.no), h('div', null, h('h2', null, w.name), h('p', null, h('b', null, c.p.name), ` · ${t.name} ${posOf(pack, c.p.pos).label}`), h('p', null, `${stageName(c)} · 종합 ${Math.round(myOvr(c, pack))}`))) : h('div', null, h('h2', null, w.name), h('p', null, w.pitch)),
    h('div', { class: 'two' }, button(`play-${id}`, '경기하기', () => app.openSport(id), { main: true, note: live ? '하던 경기 있음' : null }), button(`career-${id}`, c ? '키우기 이어서' : '선수 키우기', () => { app.sport = id; c ? app.career() : create(app); }, { main: true, class: 'alt' })),
    h('div',{class:'sport-secondary'},button(`manager-${id}`,save.managers?.[id]?'감독 모드 이어서':'감독 모드',()=>app.manager(id),{class:'text'}),button(`quick-${id}`,w.clutch,()=>{app.sport=id;app.quick();},{class:'text'})));
}
const nine = (props, ...kids) => h('a', { href: LINKS.nine, ...props }, ...kids);
/** 첫 화면은 스포츠 마을이다. 경기장을 누르면 바로 경기로 가고, 나머지 모드는 카드에 있다. */
export function hub(app) {
  const { save } = app, tag = (id, label, aria, run) => button(`go-${id}`, h('span', null, label), run, { class: 'tag', aria });
  mount('hub', h('header', { class: 'title' }, h('h1', null, '시그니처 스포츠'), h('nav', null, button('hall', '명예의 전당', () => hall(app), { class: 'text', note: save.hall.length ? String(save.hall.length) : null }), button('settings', '설정', () => app.settings(hubBack(app)), { class: 'text' }))),
    villageMap({ nine: nine({ class: 'btn tag', 'data-act': 'go-nine', 'aria-label': '야구장, 나인 들어가기' }, h('span', null, '야구장')), eleven: tag('eleven', '축구장', '축구장, 일레븐 경기하기', () => app.openSport('eleven')), five: tag('five', '농구장', '농구장, 파이브 경기하기', () => app.openSport('five')), hall: tag('hall', '전당', '명예의 전당 보기', () => hall(app)) }),
    h('div', { class: 'sports' }, h('p', { class: 'say' }, '경기장을 누르면 바로 들어가요.'), nine({ class: 'sport nine', 'data-act': 'nine' }, h('div', null, h('h2', null, '나인'), h('p', null, '야구. 3D 경기, 선수 키우기, 감독모드')), h('b', { class: 'enter' }, '들어가기')), sport(app, 'eleven'), sport(app, 'five')));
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

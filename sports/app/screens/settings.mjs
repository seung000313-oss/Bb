import { muteFor, setSound, unlock } from '../audio.mjs';
import { download, upload } from '../store.mjs';
import { shellThemes, applyShellTheme } from '../shell-theme.mjs';
import { LINKS } from '../config.mjs';
import { button, h, mount } from '../ui.mjs';
import { WORDS } from '../words.mjs';
import { foot } from './common.mjs';

export function settings(app, back, ask = null) {
  const asked = performance.now(); // 지우기를 연타해도 확인까지 눌리지 않는다
  const keyboardKey='signature-eleven:keyboard-layout:v1';
  const keyboard=()=>{try{const v=localStorage.getItem(keyboardKey);return ['fifa-basic','fifa-strategic','classic'].includes(v)?v:'fifa-basic';}catch{return 'fifa-basic';}};
  const s = app.save.settings, again = (a = null) => settings(app, back, a);
  const flip = (id, label, k, on, off) => button(id, label, () => { app.save = { ...app.save, settings: { ...s, [k]: !s[k] } }; setSound(app.save.settings.sound); unlock(); app.persist(); again(); }, { note: s[k] ? on : off, on: s[k] });
  const choose = (id, label, key, option, fallback) => h('div', { class: 'settingrow' },
    h('h3', null, label), h('div', { class: 'seg settingseg' }, option.map(([v, t]) => button(`${id}-${v}`, t, () => {
      app.save = { ...app.save, settings: { ...app.save.settings, [key]: v } };
      document.body.dataset.theme = app.save.settings.theme ?? 'classic'; app.persist(); again();
    }, { on: (s[key] ?? fallback) === v }))));
  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, id: 'file', on: { change: async (e) => { const r = await upload(e.target.files[0], app.packs).catch(() => null); if (document.body.dataset.phase!=='settings' || !file.isConnected) return; if (!r) { app.say('이 게임에서 내보낸 파일이 아니거나 내용이 손상됐습니다.'); return; } again({ text: '지금 기록을 파일의 기록으로 바꿉니다. 지금 기록은 사라집니다.', label: '바꾸기', run: () => { app.save = r; document.body.dataset.theme = r.settings.theme ?? 'classic'; setSound(r.settings.sound); app.persist(); app.say('기록을 불러왔습니다.'); again(); } }); } } });
  mount('settings', h('header', { class: 'plain' }, h('h1', null, '설정')),
    h('section', null, h('div', { class: 'rows' }, flip('sound', '소리', 'sound', '켜짐', '꺼짐'), flip('calm', '흔들림과 확대', 'calm', '꺼짐', '켜짐'), flip('left', '조작 버튼 위치', 'left', '왼쪽', '오른쪽'))),
    h('section', null, h('h2', null, '화면 설정'),
      choose('hud','상황 표시','hud',[[true,'켜기'],[false,'숨기기']],true),
      choose('minimap','축구 미니맵','minimap',[[true,'켜기'],[false,'숨기기']],true),
      choose('quality','렌더링 화질','quality',[['low','저화질'],['normal','일반화질'],['high','고화질']],'normal'),
      h('p',{class:'say'}, '고화질은 WebGL2 지원 기기에서 3D, 미지원 기기에서는 기본 렌더러를 사용합니다.'),
      choose('fps','목표 프레임','fps',[[30,'30 FPS'],[60,'60 FPS'],[120,'120 FPS']],60),
      h('p',{class:'say'}, '기기 주사율에 따라 목표 FPS가 제한됩니다.'),
      choose('sensitivity','이동 감도','sensitivity',[['steady','정교'],['normal','기본'],['quick','민감']],'normal')),
    h('section', null, h('h2', null, '화면 테마'), document.documentElement.dataset.sport&&h('div',{class:'settingrow'},h('h3',null,'게임 디자인'),h('div',{class:'seg settingseg'},shellThemes.map(([v,l])=>button('shell-'+v,l,()=>{applyShellTheme(app.sport,v);again();},{on:document.documentElement.dataset.shellTheme===v})))), choose('theme','테마','theme',[['classic','기본'],['arena','코트 나이트'],['pitch','피치 라이트']],'classic'),
      h('div',{class:'theme-swatches', 'aria-hidden':'true'}, ['classic','arena','pitch'].map(v=>h('div',{class:`swatch-${v}`},h('i'),h('i'),h('i')))),
      button('restore-screen','화면 기본값 복원',()=>{app.save={...app.save,settings:{...s,theme:'classic',quality:'normal',fps:60,calm:false,left:false,sensitivity:'normal',hud:true,guide:true,minimap:true}};document.body.dataset.theme='classic';app.persist();again();},{class:'text'})),
    h('section', null, h('h2', null, '기록'), h('p', { class: 'say' }, app.account?.active?'계정 동기화가 켜져 있어도 기록 파일을 별도로 백업할 수 있습니다.':'로그인하지 않으면 기록은 이 기기에만 저장됩니다. 계정 연결 또는 파일 백업을 사용하세요.'),
      ask ? h('div', { class: 'ask' }, h('p', null, ask.text), h('div', { class: 'pair' }, button('no', '그만두기', () => again()), button('yes', ask.label, () => { if (performance.now() - asked > 400) ask.run(); }, { class: 'danger' })))
        : h('div', { class: 'rows' }, button('export', '파일로 내보내기', () => { download(app.save); app.say('파일을 저장했습니다.'); }), button('import', '파일에서 불러오기', () => file.click()), Object.entries(app.save.careers).map(([id, c]) => button(id === 'five' ? 'drop' : `drop-${id}`, `${WORDS[id].game} 커리어 지우기`, () => again({ text: `${c.p.name}의 커리어를 지웁니다. 되돌릴 수 없습니다.`, label: '지우기', run: () => { const careers = { ...app.save.careers }; delete careers[id]; app.save = { ...app.save, careers }; app.persist(); app.say('지웠습니다.'); again(); } }), { note: c.p.name })),Object.entries(app.save.managers??{}).map(([id,m])=>button(`drop-manager-${id}`,`${WORDS[id].game} 감독 기록 지우기`,()=>again({text:'감독 시즌 기록을 지웁니다. 되돌릴 수 없습니다.',label:'지우기',run:()=>{const managers={...app.save.managers};delete managers[id];app.save={...app.save,managers};app.persist();again();}}),{note:app.packs[id]?.teams[m.team]?.name??''}))), file),
    h('section', null, h('h2', null, '조작'), app.sport==='eleven'&&document.documentElement.dataset.sport==='eleven'&&h('div',{class:'settingrow'},h('h3',null,'키보드 설정'),h('div',{class:'seg settingseg'},[['fifa-basic','피파 기본'],['fifa-strategic','피파 전략'],['classic','기존 조작']].map(([v,l])=>button('keyboard-'+v,l,()=>{try{localStorage.setItem(keyboardKey,v);}catch{}again();},{on:keyboard()===v})))), (document.documentElement.dataset.sport?[WORDS[app.sport]]:Object.values(WORDS)).map((w) => [h('h3', null, w.game), h('p', { class: 'say' }, w.help), h('p', { class: 'say' }, `키보드: ${w.keys}`)])),
    h('section', null, h('h2', null, '개별 게임과 출처'), h('p', { class: 'say' }, '기존 경기와 시즌 기록은 그대로 유지됩니다.'), h('div', { class: 'rows' }, [['eleven', '일레븐 본판'], ['five', '파이브 본판'], ['sources', '자료 출처']].map(([k, t]) => h('a', { class: 'btn', href: LINKS[k], 'data-act': k }, h('span', null, t))))),
    foot(button('back', '돌아가기', back, { main: true })));
}
export { muteFor };

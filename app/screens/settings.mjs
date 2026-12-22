import { muteFor, setSound, unlock } from '../audio.mjs';
import { download, upload } from '../store.mjs';
import { button, h, mount } from '../ui.mjs';
import { foot } from './common.mjs';

export function settings(app, back, ask = null) {
  const asked = performance.now(); // 지우기를 연타해도 확인까지 눌리지 않는다
  const s = app.save.settings, again = (a = null) => settings(app, back, a);
  const flip = (id, label, k, on, off) => button(id, label, () => { app.save = { ...app.save, settings: { ...s, [k]: !s[k] } }; setSound(app.save.settings.sound); unlock(); app.persist(); again(); }, { note: s[k] ? on : off, on: s[k] });
  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, id: 'file', on: { change: async (e) => { const r = await upload(e.target.files[0], app.packs).catch(() => null); if (!r) { app.say('이 게임에서 내보낸 파일이 아니거나 내용이 손상됐습니다.'); return; } again({ text: '지금 기록을 파일의 기록으로 바꿉니다. 지금 기록은 사라집니다.', label: '바꾸기', run: () => { app.save = r; setSound(r.settings.sound); app.persist(); app.say('기록을 불러왔습니다.'); again(); } }); } } });
  mount('settings', h('header', { class: 'plain' }, h('h1', null, '설정')),
    h('section', null, h('div', { class: 'rows' }, flip('sound', '소리', 'sound', '켜짐', '꺼짐'), flip('calm', '흔들림과 확대', 'calm', '꺼짐', '켜짐'), flip('left', '조작 버튼 위치', 'left', '왼쪽', '오른쪽'))),
    h('section', null, h('h2', null, '기록'), h('p', { class: 'say' }, '기록은 이 기기의 브라우저에만 있습니다. 기기를 바꾸거나 방문 기록을 지우기 전에 파일로 내보내세요.'),
      ask ? h('div', { class: 'ask' }, h('p', null, ask.text), h('div', { class: 'pair' }, button('no', '그만두기', () => again()), button('yes', ask.label, () => { if (performance.now() - asked > 400) ask.run(); }, { class: 'danger' })))
        : h('div', { class: 'rows' }, button('export', '파일로 내보내기', () => { download(app.save); app.say('파일을 저장했습니다.'); }), button('import', '파일에서 불러오기', () => file.click()), app.c && button('drop', '지금 커리어 지우기', () => again({ text: `${app.c.p.name}의 커리어를 지웁니다. 되돌릴 수 없습니다.`, label: '지우기', run: () => { const careers = { ...app.save.careers }; delete careers.five; app.save = { ...app.save, careers }; app.persist(); app.say('지웠습니다.'); again(); } }))), file),
    h('section', null, h('h2', null, '조작'), h('p', { class: 'say' }, '화면을 끌면 움직이고, 동료를 누르면 패스합니다. 슛은 누르고 있다가 막대가 초록일 때 뗍니다. 짧게 누르면 속임 동작입니다.'), h('p', { class: 'say' }, '키보드: 방향키 이동, 스페이스 슛·점프, X 제치기·뺏기, 1~4 패스, Esc 멈춤')),
    foot(button('back', '돌아가기', back, { main: true })));
}
export { muteFor };

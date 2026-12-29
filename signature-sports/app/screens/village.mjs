import { h } from '../ui.mjs';
import { village } from '../village-art.mjs';

const map = village(), PW = 440, PH = Math.round(PW / map.ratio);
/** SVG를 작은 캔버스에 옮긴 뒤 CSS로 키워 픽셀처럼 보이게 한다. */
const paint = (canvas) => { const im = new Image(); im.onload = () => { const g = canvas.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(im, 0, 0, PW, PH); }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(map.svg(PW, PH)); };

/** 마을 지도. tags는 건물 id마다 이름표로 쓸 버튼이나 링크다. 건물 그림을 눌러도 이름표를 누른 것과 같다. */
export function villageMap(tags) {
  const canvas = h('canvas', { width: PW, height: PH, 'aria-hidden': 'true' }), pc = (v) => `${(v * 100).toFixed(2)}%`; paint(canvas);
  const hits = h('svg', { viewBox: '0 0 1000 1000', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, map.lots.map(({ id, hit }) => h('polygon', { points: hit.map(([x, y]) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`).join(' '), on: { click: () => tags[id].click(), pointerenter: () => tags[id].classList.add('hov'), pointerleave: () => tags[id].classList.remove('hov') } })));
  for (const { id, tag: [x, y] } of map.lots) { tags[id].style.left = pc(x); tags[id].style.top = pc(y); }
  return h('section', { class: 'land', 'aria-label': '스포츠 마을 지도' }, h('div', { class: 'clouds', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('div', { class: 'mapw', style: { '--r': map.ratio.toFixed(3) } }, canvas, hits, ['nine', 'eleven', 'five', 'hall'].map((id) => tags[id])));
}

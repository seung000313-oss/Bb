import { sfx, unlock } from './audio.mjs';

/** 글자는 모두 textContent로 넣는다. 저장값이나 이름이 태그로 해석되지 않는다. */
export function h(tag, props, ...kids) {
  const svg = ['svg', 'path', 'circle', 'ellipse', 'rect', 'g', 'line', 'text', 'polygon', 'clipPath', 'defs'].includes(tag);
  const el = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const k in props || {}) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'on') { for (const e in v) el.addEventListener(e, v[e]); } else if (k === 'style') { for (const s in v) el.style.setProperty(s, v[s]); } else if (k === 'class') el.setAttribute('class', v); else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x != null && x !== false).map((x) => (typeof x === 'number' ? String(x) : x)));
  return el;
}
export function button(act, label, run, o = {}) {
  return h('button', { type: 'button', class: ['btn', o.main && 'main', o.class].filter(Boolean).join(' '), 'data-act': act, disabled: o.off, 'aria-pressed': o.on == null ? null : String(o.on), 'aria-label': o.aria, on: { click: () => { unlock(); sfx('tap'); run(); } } }, label, o.note && h('small', null, o.note));
}
/** 화면이 바뀐 시각. 바뀌자마자 온 두 번째 누름을 거르는 데 쓴다. */
export const shown = { at: 0 };
const root = () => document.getElementById('screen');
/** 화면은 이 함수로만 바꾼다. body[data-phase]가 지금 단계다. */
export function mount(phase, ...nodes) {
  const r = root(), same = document.body.dataset.phase === phase, top = r.scrollTop;
  document.body.dataset.phase = phase; r.className = `s-${phase}`; r.replaceChildren(...nodes.flat(2).filter(Boolean)); r.hidden = false;
  r.scrollTop = same ? top : 0;
  if (!same) { shown.at = performance.now(); const t = r.querySelector('h1'); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); } }
}
export const hideScreen = () => { root().hidden = true; root().replaceChildren(); };
let timer = 0;
export function toast(text, ms = 2600, tone = '') { const t = document.getElementById('toast');if(tone==='prospect')t.dataset.toastTone=tone;else delete t.dataset.toastTone;t.textContent = text; t.hidden = false; clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, ms); }
export const signed = (v) => (v > 0 ? `+${v}` : `${v}`.replace('-', '−'));
/** 바닥색 위에 놓을 글자색 */
export function inkOn(hex) { const n = parseInt(hex.slice(1), 16), l = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); return l > 150 ? '#14181d' : '#ffffff'; }
/** 팀 색 바탕 위에 설 때는 흰 쪽 유니폼을 입혀 몸이 묻히지 않게 한다 */
export const homeKit = (k) => (farHex(k[0], k[1]) > 110 ? [k[1], k[0]] : ['#f4f5f7', k[0]]);
export const mixHex = (a, b, k) => { const p = (x, s) => (parseInt(x.slice(1), 16) >> s) & 255; return '#' + [16, 8, 0].map((s) => Math.round(p(a, s) + (p(b, s) - p(a, s)) * k).toString(16).padStart(2, '0')).join(''); };
export const farHex = (a, b) => { const p = (x, s) => (parseInt(x.slice(1), 16) >> s) & 255; return Math.hypot(...[16, 8, 0].map((s) => p(a, s) - p(b, s))); };

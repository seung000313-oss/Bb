// 선수 얼굴. 고른 값으로 그리는 도형 그림이며 실제 인물을 닮게 만들지 않는다.
import { h, inkOn, mixHex } from './ui.mjs';
export const SKIN = ['#f3cfb0', '#e0ac82', '#c1845a', '#8f5a3a', '#5f3b28'], HAIR = ['#17130f', '#3b2417', '#6d4526', '#c08a3e', '#8d8f94'];
export const HAIRS = ['민머리', '짧게', '각진 머리', '둥근 머리', '땋은 머리', '옆 가르마', '묶은 머리'], BEARDS = ['없음', '콧수염', '턱수염', '짧은 수염'], BANDS = ['없음', '흰 띠', '주황 띠', '검은 띠'];
export const BAND = [null, '#f7f8fa', '#f2641e', '#14181d'];
const p = (d, fill, o) => h('path', { d, fill, ...o });
export function face(look, kit = ['#2b3a4a', '#ffffff'], no = null) {
  const s = SKIN[look.skin], sh = mixHex(s, '#3a1c14', 0.22), c = HAIR[look.color], hair = {
    1: [p('M31 48C29 24 45 15 60 15s31 9 29 33c-3-9-7-14-11-17-11 4-25 4-36 0-4 3-8 8-11 17z', c)],
    2: [p('M31 46V20c0-6 5-9 11-9h36c6 0 11 3 11 9v26c-2-7-4-11-7-14H38c-3 3-5 7-7 14z', c)],
    3: [p('M27 47c-9-9-7-22 2-28C36 7 49 4 60 4s24 3 31 15c9 6 11 19 2 28-2-8-6-13-11-15H38c-5 2-9 7-11 15z', c)],
    4: [p('M31 46C28 22 44 13 60 13s32 9 29 33c-4-9-9-13-14-15H45c-5 2-10 6-14 15z', c), ...[26, 32, 86, 92].map((x, i) => h('line', { x1: x + 1, y1: 36, x2: x + (i < 2 ? -1 : 3), y2: 76, stroke: c, 'stroke-width': 5.5, 'stroke-linecap': 'round' }))],
    5: [p('M30 48C26 22 44 12 63 13c18 1 28 11 26 33-3-8-7-12-11-14-14 1-27-3-33-9-1 8-9 14-15 25z', c)],
    6: [h('circle', { cx: 60, cy: 9, r: 9, fill: c }), p('M31 47C29 24 45 15 60 15s31 9 29 32c-4-8-8-12-13-15H44c-5 3-9 7-13 15z', c)],
  }[look.hair] || [];
  const beard = { 1: [p('M49 71c4-4 18-4 22 0-5 2-17 2-22 0z', c)], 2: [p('M46 77c4 13 24 13 28 0-3 5-7 6-14 6s-11-1-14-6z', c), p('M50 70c4-3 16-3 20 0-5 2-15 2-20 0z', c)], 3: [p('M32 57c1 22 14 35 28 35s27-13 28-35c-4 10-9 13-14 12-6-3-22-3-28 0-5 1-10-2-14-12z', c, { opacity: 0.72 }), p('M52 74h16c-3 5-13 5-16 0z', s)] }[look.beard] || [];
  return h('svg', { viewBox: '0 0 120 140', class: 'face', role: 'img', 'aria-label': '선수 얼굴' },
    p('M4 140c0-30 14-39 38-43h36c24 4 38 13 38 43z', kit[0]), p('M42 97c4 13 32 13 36 0l-4-3H46z', s), p('M40 97c5 18 35 18 40 0', 'none', { stroke: kit[1], 'stroke-width': 3.5 }),
    no != null && h('text', { x: 60, y: 136, 'text-anchor': 'middle', 'font-size': 19, 'font-family': 'BHS', fill: inkOn(kit[0]) }, no),
    p('M47 80h26v18c-6 8-20 8-26 0z', sh), h('ellipse', { cx: 30, cy: 56, rx: 5.5, ry: 8, fill: sh }), h('ellipse', { cx: 90, cy: 56, rx: 5.5, ry: 8, fill: sh }),
    p('M32 44c0-17 13-24 28-24s28 7 28 24c0 27-10 47-28 47S32 71 32 44z', s), beard,
    p('M40 48q7-5 14-1', 'none', { stroke: look.skin > 3 ? '#1a100b' : c, 'stroke-width': 3, 'stroke-linecap': 'round' }), p('M66 47q7-4 14 1', 'none', { stroke: look.skin > 3 ? '#1a100b' : c, 'stroke-width': 3, 'stroke-linecap': 'round' }),
    ...[47, 73].flatMap((x) => [h('ellipse', { cx: x, cy: 55, rx: 4.6, ry: 3.4, fill: '#fff' }), h('circle', { cx: x, cy: 55, r: 2.7, fill: '#1b1410' })]),
    p('M60 56c-1 6-5 9-4 11 2 2 6 2 8 0', 'none', { stroke: sh, 'stroke-width': 2.6, 'stroke-linecap': 'round' }), p('M52 77q8 5 16-1', 'none', { stroke: '#6e2f27', 'stroke-width': 2.8, 'stroke-linecap': 'round' }),
    hair, look.band > 0 && p('M31 41c10-7 48-7 58 0v-8c-12-7-46-7-58 0z', BAND[look.band]));
}

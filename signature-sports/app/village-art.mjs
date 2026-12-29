// 스포츠 마을 지도 그림. 학습 게임 마을과 같은 규칙으로 등각 SVG를 그린다. 화면과 저장은 모른다.
const U = 7, V = 4.1, G = 11.6;
const pt = (x, y, z = 0) => [Math.round((x - y) * U * 10) / 10, Math.round(((x + y) * V - z * U) * 10) / 10];
const poly = (p, f, o = '') => `<polygon points="${p.map((q) => q.join(',')).join(' ')}" fill="${f}" ${o}/>`;
const mix = (c, t, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - k) + t * k).toString(16).padStart(2, '0')).join('');
const lit = (c, k = 0.35) => mix(c, 255, k), dim = (c, k = 0.28) => mix(c, 20, k);
const edge = (c, w = 1.2) => `stroke="${dim(c, 0.5)}" stroke-width="${w}" stroke-linejoin="round"`;
const path = (ps, c, w = 1.4, end = '') => `<path d="M${ps.map((p) => pt(...p).join(' ')).join('L')}${end}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const flat = (ps, f, o) => poly(ps.map((p) => pt(...p)), f, o);
const rect = (x, y, w, d, f, z = 0, o = '') => flat([[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]], f, o);
const ring = (cx, cy, r, a = 0, b = Math.PI * 2, n = 20, z = 0) => Array.from({ length: n + 1 }, (_, i) => { const t = a + (b - a) * i / n; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r, z]; });

function box(x, y, z, w, d, h, c, win = 0) {
  const s = edge(c); let o = flat([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], c, s) + flat([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], dim(c), s) + rect(x, y, w, d, lit(c), z + h, s);
  const a = z + h * 0.3, b = z + h * 0.75;
  if (win) { for (let m = x + 0.4; m + 0.8 < x + w; m += 1.3) o += flat([[m, y + d, a], [m + 0.8, y + d, a], [m + 0.8, y + d, b], [m, y + d, b]], '#dff3f7'); for (let m = y + 0.4; m + 0.8 < y + d; m += 1.3) o += flat([[x + w, m, a], [x + w, m + 0.8, a], [x + w, m + 0.8, b], [x + w, m, b]], '#a9cdd8'); }
  return o;
}
const tree = (x, y, c = '#5f9a5a') => { const [a, b] = pt(x, y); return `<path d="M${a} ${b}v-5" stroke="#7a5b3e" stroke-width="1.6"/><circle cx="${a}" cy="${b - 9}" r="5" fill="${c}"/><circle cx="${a - 1.5}" cy="${b - 10.5}" r="2.6" fill="${lit(c, 0.3)}"/>`; };
/** 조명탑. 전구판은 왼쪽 앞을 본다. */
const lamp = (x, y, h) => path([[x, y, 0], [x, y, h]], '#52606d', 1.8) + flat([[x - 0.9, y, h], [x + 0.9, y, h], [x + 0.9, y, h + 1.4], [x - 0.9, y, h + 1.4]], '#fff3b0', edge('#8a7a30'));
const flag = (x, y, h, c) => path([[x, y, 0], [x, y, h]], '#52606d', 1.3) + flat([[x, y, h], [x + 1.6, y, h - 0.5], [x, y, h - 1.1]], c);
/** 층진 관중석: 뒤쪽 두 면을 ㄱ자로 감싼다. */
function stands(x, y, w, d, n, top, a, b) {
  let o = '';
  for (let i = 0; i < n; i++) { const h = top * (n - i) / n, k = i * 0.75, c = i % 2 ? b : a; o += box(x + k, y + k, 0, w - k, 0.75, h, c) + box(x + k, y + k, 0, 0.75, d - k, h, c); }
  return o;
}

const BUILD = {
  nine() { // 야구장: 홈은 뒤쪽 모서리, 부채꼴 외야가 앞으로 열린다
    const h = [2.9, 2.9], at = (r, a) => [h[0] + Math.cos(a) * r, h[1] + Math.sin(a) * r, 0], Q = Math.PI / 2, base = 2.5;
    let o = lamp(1, 0.4, 8) + lamp(0.4, 9.4, 7) + stands(0.4, 0.4, 9.2, 9.2, 3, 3, '#c4573f', '#e9dcc4');
    o += flat([[...h, 0], ...ring(...h, 6.7, 0, Q)], '#b98352', edge('#8a5a34')) + flat([[...h, 0], ...ring(...h, 6.1, 0, Q)], '#5fa653');
    for (const r of [5.2, 3.9]) o += flat([...ring(...h, r + 0.45, 0, Q), ...ring(...h, r - 0.2, 0, Q).reverse()], '#6fb562');
    o += flat([[...h, 0], ...ring(...h, 3.7, 0, Q)], '#c98f5c') + flat([[h[0] + 0.45, h[1] + 0.45, 0], [h[0] + base, h[1] + 0.45, 0], [h[0] + base, h[1] + base, 0], [h[0] + 0.45, h[1] + base, 0]], '#6fb562');
    o += path([at(6.1, 0), [...h, 0], at(6.1, Q)], '#ffffff', 1.4) + flat(ring(h[0] + 1.4, h[1] + 1.4, 0.42, 0, 6.28, 10), '#c98f5c');
    for (const [a, b] of [[0, 0], [base, 0], [base, base], [0, base]]) o += rect(h[0] + a - 0.2, h[1] + b - 0.2, 0.45, 0.45, '#ffffff', 0.05);
    const arc = ring(...h, 6.7, 0, Q, 14), wall = arc.map((p) => [p[0], p[1], 0.8]);
    o += poly([...arc, ...wall.reverse()].map((p) => pt(...p)), '#2c5f8a', edge('#2c5f8a')) + path(wall, '#ffd400', 1.6);
    return o + path([[8.7, 2.2, 0], [8.7, 2.2, 5]], '#52606d', 1.8) + flat([[7.2, 2.2, 3.6], [9.9, 2.2, 3.6], [9.9, 2.2, 5.9], [7.2, 2.2, 5.9]], '#1b2a3a', edge('#52606d')) + [0, 1, 2].map((i) => flat([[7.6 + i * 0.75, 2.2, 4.3], [8.05 + i * 0.75, 2.2, 4.3], [8.05 + i * 0.75, 2.2, 5.2], [7.6 + i * 0.75, 2.2, 5.2]], '#ffd86b')).join('');
  },
  eleven() { // 축구장: 네 면 관중석, 줄무늬 잔디
    const x = 2.7, y = 2.7, w = 6, d = 6; let o = lamp(0.6, 0.6, 8.5) + lamp(9.6, 0.5, 7.5) + [[3.4, '#ffd400'], [5.4, '#ffffff'], [7.4, '#ffd400']].map(([a, c]) => flag(a, 0.5, 6, c)).join('') + stands(0.4, 0.4, 9.2, 9.2, 3, 3.6, '#2f6fa8', '#e8eef4');
    for (let i = 0; i < 6; i++) o += rect(x + i, y, 1, d, i % 2 ? '#4f9e4c' : '#62b05a');
    const L = (...p) => path(p, '#ffffff', 1.3), g = 0.35;
    o += L([x + g, y + g], [x + w - g, y + g], [x + w - g, y + d - g], [x + g, y + d - g], [x + g, y + g]) + L([x + w / 2, y + g], [x + w / 2, y + d - g]) + L(...ring(x + w / 2, y + d / 2, 0.95));
    o += L([x + g, y + 1.7], [x + 1.4, y + 1.7], [x + 1.4, y + d - 1.7], [x + g, y + d - 1.7]) + L([x + w - g, y + 1.7], [x + w - 1.4, y + 1.7], [x + w - 1.4, y + d - 1.7], [x + w - g, y + d - 1.7]);
    for (const [a, z] of [[x + g, 0.9], [x + w - g, 0.9]]) o += path([[a, y + 2.3, 0], [a, y + 2.3, z], [a, y + 3.7, z], [a, y + 3.7, 0]], '#ffffff', 2);
    o += box(9, 0.4, 0, 0.7, 9.3, 1.1, '#2f6fa8') + box(0.4, 9, 0, 9.3, 0.7, 1.1, '#2f6fa8');
    return o;
  },
  five() { // 농구장: 유리 체육관 위에 큰 농구공 지붕, 앞마당 골대
    let o = box(0.6, 0.6, 0, 7.6, 7.6, 2.6, '#8d5a3c', 1) + box(0.4, 0.4, 2.6, 8, 8, 0.5, '#f0e2cb');
    const [a, b] = pt(4.4, 4.4, 3.1), R = 33, r = 19, c = '#f2641e', s = `stroke="#3a1a0a" stroke-width="2" fill="none"`;
    o += `<path d="M${a - R} ${b}a${R} ${R} 0 0 1 ${R * 2} 0a${R} ${r} 0 0 1 ${-R * 2} 0z" fill="${c}" stroke="#3a1a0a" stroke-width="2"/><path d="M${a - R * 0.72} ${b - R * 0.52}q${R * 0.2} ${-R * 0.35} ${R * 0.62} ${-R * 0.36}" stroke="${lit(c, 0.45)}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
    o += `<path d="M${a} ${b - R}v${R + r}M${a - R * 0.97} ${b - 8}q${R} ${r * 0.9} ${R * 1.94} 0M${a - 21} ${b - 25}q17 20 6 42M${a + 21} ${b - 25}q-17 20 -6 42" ${s}/>`;
    o += flat([[3.4, 8.2, 0], [5.2, 8.2, 0], [5.2, 8.2, 1.7], [3.4, 8.2, 1.7]], '#3a2417') + rect(2.8, 8.4, 3, 1.5, '#dcd6c6');
    o += rect(8.5, 5.6, 1.4, 4.3, '#c98f5c', 0, edge('#8a5a34')) + path([[9.2, 6, 0], [9.2, 6, 3]], '#52606d', 1.8) + flat([[8.5, 6, 2.6], [9.9, 6, 2.6], [9.9, 6, 3.9], [8.5, 6, 3.9]], '#ffffff', edge('#52606d')) + path(ring(9.2, 6.5, 0.4, 0, 6.28, 10, 2.7), '#d3331f', 1.8);
    return o + flag(0.8, 9.4, 3.6, '#f2641e') + tree(6.6, 9.4);
  },
  hall() { // 명예의 전당: 기둥과 박공지붕, 옆마당 금빛 트로피
    const c = '#e6dfd0'; let o = box(1, 1, 0, 7.6, 6.6, 0.8, '#cfc7b5') + box(1.8, 1.6, 0.8, 6, 4.8, 3.6, c);
    o += [2, 3.4, 4.8, 6.2, 7.6].map((x) => path([[x, 7, 0.8], [x, 7, 4.4]], '#ffffff', 3.4) + path([[x + 0.22, 7, 0.8], [x + 0.22, 7, 4.4]], '#b9b1a0', 1)).join('');
    const r = '#8c3b34', s = edge(r), z = 4.4; // 용마루는 앞뒤로 놓이고 삼각 박공이 앞을 본다
    o += flat([[1.3, 1.2, z], [4.8, 1.2, z + 2.4], [4.8, 7.4, z + 2.4], [1.3, 7.4, z]], lit(r, 0.3), s) + flat([[8.3, 1.2, z], [4.8, 1.2, z + 2.4], [4.8, 7.4, z + 2.4], [8.3, 7.4, z]], r, s) + flat([[1.3, 7.4, z], [8.3, 7.4, z], [4.8, 7.4, z + 2.4]], '#f6f1e4', edge('#b9b1a0'));
    const [sx, sy] = pt(4.8, 7.4, z + 0.85); o += `<path d="M${sx} ${sy - 5}l1.6 3.4 3.6 .4-2.7 2.5.8 3.7-3.3-1.9-3.3 1.9.8-3.7-2.7-2.5 3.6-.4z" fill="#e0a91c"/>`;
    const [tx, ty] = pt(9.3, 4.6, 0.9); o += box(8.7, 4, 0, 1.2, 1.2, 0.9, '#6b5a50') + `<path d="M${tx - 6} ${ty - 17}h12q0 10 -4.4 11v3h2.6v3h-8.4v-3h2.6v-3q-4.4 -1 -4.4 -11zM${tx - 6} ${ty - 15}q-5 1 1 6M${tx + 6} ${ty - 15}q5 1 -1 6" fill="#ffcf33" stroke="#8a6a00" stroke-width="1.4"/>`;
    return o + tree(0.8, 9.2) + tree(9.6, 1.4) + tree(3.6, 9.4, '#86b06a');
  },
};
// 뒤, 왼쪽, 오른쪽, 앞 차례로 놓아 앞 건물이 뒤 건물을 가린다
const LOTS = [['hall', 0, 0, '#d9d2bd'], ['nine', 0, 1, '#dcc7a6'], ['eleven', 1, 0, '#b9d3bb'], ['five', 1, 1, '#ead0b0']];

function ground() {
  const W = 2 * G - 1.2, road = '#cfd8d3', slab = (x, w, z, h, top, side) => flat([[x, x + w, z - h], [x + w, x + w, z - h], [x + w, x + w, z], [x, x + w, z]], side, edge(side)) + flat([[x + w, x, z - h], [x + w, x + w, z - h], [x + w, x + w, z], [x + w, x, z]], dim(side), edge(side)) + rect(x, x, w, w, top, z, edge(side));
  let o = slab(-2.4, W + 4.8, -0.8, 1, '#5f9fc4', '#3f7fa6') + [[W + 1.5, 5], [W + 1.6, W - 5], [6, W + 1.8], [W - 6, W + 1.8]].map(([x, y]) => path([[x, y, -0.8], [x + 1.4, y, -0.8]], '#d7ecf6', 1.4)).join('');
  o += slab(-1.2, W + 2.4, 0, 1.6, '#93b3a4', '#7b9a8b') + rect(10.4, -1.2, 1.2, W + 2.4, road) + rect(-1.2, 10.4, W + 2.4, 1.2, road);
  for (let i = -0.6; i < W + 0.8; i += 1.6) if (i < 9.6 || i > 11.8) o += path([[11, i], [11, i + 0.7]], '#ffffff', 1) + path([[i, 11], [i + 0.7, 11]], '#ffffff', 1);
  return o;
}
const X = 27.3 * U, TOP = -6.6 * U, BOTTOM = (2 * G + 1.2) * 2 * V + 2.1 * U;
/** 지도 한 장: 그림 SVG, 비율, 건물마다 누를 자리(0~1)와 이름표 자리 */
export function village() {
  const w = X * 2, h = BOTTOM - TOP, rel = ([x, y]) => [(x + X) / w, (y - TOP) / h];
  const art = ground() + LOTS.map(([id, i, j, c]) => `<g transform="translate(${pt(i * G, j * G).join(' ')})">${rect(0, 0, 10, 10, c)}${BUILD[id]()}</g>`).join('');
  const lots = LOTS.map(([id, i, j]) => { const at = (x, y, z) => pt(i * G + x, j * G + y, z); return { id, hit: [at(0, 10), at(10, 10), at(10, 0), at(10, 0, 7), at(0, 0, 8), at(0, 10, 7)].map(rel), tag: rel(id === 'hall' ? at(8, 8) : at(9.4, 9.4)) }; });
  return { ratio: w / h, lots, svg: (pw, ph) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-X} ${TOP} ${w} ${h}" width="${pw}" height="${ph}" shape-rendering="crispEdges">${art}</svg>` };
}

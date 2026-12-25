// 구조 규칙 검사. 편집 훅(game-ecc 플러그인)과 관문(gate.mjs)이 같이 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const IMPURE = /\b(document|window|localStorage|sessionStorage|navigator|fetch|setTimeout|setInterval|requestAnimationFrame|performance)\b|\bMath\.random\b|\bDate\b/;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/.*$/gm, '$1');

export function syntax(text) { // 문법이 틀리면 그 이유를 돌려준다. 실행하지 않고 읽기만 한다
  const r = spawnSync(process.execPath, ['--check', '--input-type=module'], { input: text, encoding: 'utf8' });
  return r.status === 0 ? '' : r.stderr?.match(/SyntaxError.*/)?.[0] ?? `검사 실패 ${r.error?.message ?? ''}`;
}
// 막 시작해 아직 그려지지 않은 움직임을 멈추면 다시 켜도 첫 장면에 굳는다. 멈칫하는 연출은 pending이 아닌 것만 멈춘다
export const freezes = (text) => { const s = strip(text); return /\bgetAnimations\(/.test(s) && /\.pause\(/.test(s) && !/\.pending\b/.test(s); };
export function checkFile(root, file, cfg) {
  const rel = path.relative(root, file).split(path.sep).join('/'), out = [];
  if (rel.startsWith('..') || /^(dist|node_modules|\.shots)\//.test(rel) || !fs.existsSync(file)) return out;
  if (/^(core|app|tools)\/.*\.m?js$/.test(rel)) {
    const text = fs.readFileSync(file, 'utf8'), lines = text.split('\n').length, max = cfg.budget?.maxFileLines ?? 500;
    if (lines > max) out.push(`${rel}: ${lines}줄. ${max}줄을 넘으면 기능별로 파일을 나눈다`);
    const wrong = syntax(text); if (wrong) out.push(`${rel}: 문법 오류 ${wrong}`);
    if (rel.startsWith('app/') && freezes(text)) out.push(`${rel}: getAnimations로 찾은 움직임을 멈출 때 a.pending인 것은 뺀다`);
    if (rel.startsWith('core/')) {
      strip(text).split('\n').forEach((l, i) => {
        const m = IMPURE.exec(l);
        if (m) out.push(`${rel}:${i + 1}: core에서 ${m[0]} 사용. 난수는 rng.mjs, 시간과 저장은 app에서 인자로 넘긴다`);
        if (/\bfrom\s+['"]\.\.\/app\//.test(l)) out.push(`${rel}:${i + 1}: core가 app을 불러온다`);
      });
    }
  }
  if (/^data\/.*\.json$/.test(rel)) { try { JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { out.push(`${rel}: JSON 오류 ${e.message}`); } }
  if (cfg.banned?.length && /^(index\.html|manifest\.json|(app|core|data)\/)/.test(rel) && /\.(m?js|json|html|css)$/.test(rel)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const w of cfg.banned) if (w && text.includes(w)) out.push(`${rel}: 쓰지 않기로 한 이름 '${w}'`);
  }
  return out;
}
// 한 화면에 같이 실리는 CSS 파일들이 같은 이름을 따로 정의하면, 나중에 더한 화면이 먼저 있던 화면의 모양을 물려받는다
export function cssClash(files) { // files: [이름, 내용]. '.이름 {'처럼 이름 하나만으로 모양을 정한 것을 센다. 쉼표로 묶은 공통 모양과 @media 안의 조정은 뺀다
  const own = new Map();
  for (const [name, text] of files) {
    const flat = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@[\w-]+[^{;]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
    for (const m of flat.matchAll(/([^{}]+)\{[^{}]*\}/g)) { const c = /^\.([\w-]+)$/.exec(m[1].trim())?.[1]; if (c) (own.get(c) ?? own.set(c, new Set()).get(c)).add(name); }
  }
  return [...own].filter(([, f]) => f.size > 1).map(([c, f]) => `.${c}를 ${[...f].join(', ')}에서 따로 정의한다. 한쪽 이름을 바꾼다`);
}
function sheets(root) { // index.html이 불러오는 이 게임의 CSS
  const html = path.join(root, 'index.html'); if (!fs.existsSync(html)) return [];
  const list = [...fs.readFileSync(html, 'utf8').matchAll(/href="((?!https?:)[^"]+\.css)"/g)].map((m) => path.join(root, m[1])).filter((f) => fs.existsSync(f));
  return cssClash(list.map((f) => [path.relative(root, f), fs.readFileSync(f, 'utf8')]));
}
export function checkAll(root) {
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'game.config.json'), 'utf8'));
  const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
  return [...['core', 'app', 'data', 'tools'].flatMap((d) => walk(path.join(root, d))), path.join(root, 'index.html'), path.join(root, 'manifest.json')].flatMap((f) => checkFile(root, f, cfg)).concat(sheets(root));
}

// 구조 규칙 검사. 편집 훅(game-ecc 플러그인)과 관문(gate.mjs)이 같이 쓴다.
import fs from 'node:fs';
import path from 'node:path';

const IMPURE = /\b(document|window|localStorage|sessionStorage|navigator|fetch|setTimeout|setInterval|requestAnimationFrame|performance)\b|\bMath\.random\b|\bDate\b/;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/.*$/gm, '$1');

export function checkFile(root, file, cfg) {
  const rel = path.relative(root, file).split(path.sep).join('/'), out = [];
  if (rel.startsWith('..') || /^(dist|node_modules|\.shots)\//.test(rel) || !fs.existsSync(file)) return out;
  if (/^(core|app|tools)\/.*\.m?js$/.test(rel)) {
    const text = fs.readFileSync(file, 'utf8'), lines = text.split('\n').length, max = cfg.budget?.maxFileLines ?? 500;
    if (lines > max) out.push(`${rel}: ${lines}줄. ${max}줄을 넘으면 기능별로 파일을 나눈다`);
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
export function checkAll(root) {
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'game.config.json'), 'utf8'));
  const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
  return [...['core', 'app', 'data', 'tools'].flatMap((d) => walk(path.join(root, d))), path.join(root, 'index.html'), path.join(root, 'manifest.json')].flatMap((f) => checkFile(root, f, cfg));
}

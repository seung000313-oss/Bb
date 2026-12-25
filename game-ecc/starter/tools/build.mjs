#!/usr/bin/env node
// dist/를 만든다. 파일 내용의 해시가 버전이라서 캐시 꼬리표를 손으로 올릴 일이 없다.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { syntax } from './guard.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), DIST = path.join(ROOT, 'dist');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'game.config.json'), 'utf8'));
const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
const files = ['index.html', 'manifest.json', 'icon.svg', ...['app', 'core', 'data', 'assets'].filter((d) => fs.existsSync(path.join(ROOT, d))).flatMap(walk)]
  .filter((f) => !['app/sw.template.js', 'data/targets.json'].includes(f) && !path.basename(f).startsWith('.')).sort();

for (const f of [...files, 'app/sw.template.js'].filter((v) => /\.m?js$/.test(v))) { const wrong = syntax(fs.readFileSync(path.join(ROOT, f), 'utf8')); if (wrong) { console.error(`${f}: 문법 오류 ${wrong}`); process.exit(1); } } // 틀린 파일이 있으면 앞서 만든 dist를 그대로 둔다

const tpl = fs.readFileSync(path.join(ROOT, 'app/sw.template.js'), 'utf8');
const h = createHash('sha256').update(tpl);
for (const f of files) h.update(f).update('\0').update(fs.readFileSync(path.join(ROOT, f)));
const hash = h.digest('hex').slice(0, 10);

fs.rmSync(DIST, { recursive: true, force: true });
let bytes = 0;
for (const f of files) {
  let body = fs.readFileSync(path.join(ROOT, f));
  if (f === 'index.html') {
    const html = body.toString();
    if (!html.includes('data-build=""')) throw Error('index.html에 data-build=""가 없습니다');
    body = Buffer.from(html.replace('data-build=""', `data-build="${hash}"`));
  }
  bytes += body.length;
  fs.mkdirSync(path.dirname(path.join(DIST, f)), { recursive: true });
  fs.writeFileSync(path.join(DIST, f), body);
}
fs.writeFileSync(path.join(DIST, 'sw.js'), tpl.replace('__ID__', cfg.id).replace('__HASH__', hash).replace('__FILES__', JSON.stringify(files)));
const kb = Math.round(bytes / 1024);
console.log(`dist ${hash} · 파일 ${files.length}개 · ${kb}KB`);
if (kb > cfg.budget.maxBuildKB) { console.error(`용량 예산 ${cfg.budget.maxBuildKB}KB 초과`); process.exit(1); }

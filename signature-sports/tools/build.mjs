#!/usr/bin/env node
// dist/를 만든다. 파일 내용의 해시가 버전이라서 캐시 꼬리표를 손으로 올릴 일이 없다.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), DIST = path.join(ROOT, 'dist');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'game.config.json'), 'utf8'));
const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
// 글 파일은 줄바꿈을 LF로 맞춘다. 윈도와 GitHub에서 같은 결과가 나와야 --check가 통과한다.
const read = (f) => { const b = fs.readFileSync(path.join(ROOT, f)); return /\.(html|json|svg|css|m?js|txt)$/.test(f) ? Buffer.from(b.toString('utf8').replaceAll('\r\n', '\n')) : b; };
const files = ['index.html', 'manifest.json', 'icon.svg', 'sources.html', ...['app', 'core', 'data', 'assets'].filter((d) => fs.existsSync(path.join(ROOT, d))).flatMap(walk)]
  .filter((f) => !['app/sw.template.js', 'data/targets.json', 'data/eleven/targets.json', 'data/match-targets.json'].includes(f) && !path.basename(f).startsWith('.')).sort();

const tpl = read('app/sw.template.js').toString();
const h = createHash('sha256').update(tpl);
for (const f of files) h.update(f).update('\0').update(read(f));
const hash = h.digest('hex').slice(0, 10);

fs.rmSync(DIST, { recursive: true, force: true });
let bytes = 0;
for (const f of files) {
  let body = read(f);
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

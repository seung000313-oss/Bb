#!/usr/bin/env node
// dist/를 배포 폴더인 Bb/sports/로 옮긴다. --check는 옮기지 않고 같은지만 본다.
// sports/의 옛 게임(eleven, five, shared)은 건드리지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url)), DIST = path.join(ROOT, 'dist'), OUT = path.join(ROOT, '../sports');
const OWN = ['app', 'core', 'data', 'assets', 'index.html', 'manifest.json', 'icon.svg', 'sources.html', 'sw.js'];
if (!fs.existsSync(path.join(OUT, 'eleven'))) { console.error('Bb 저장소 안에서만 실행한다'); process.exit(1); }
const list = (base, p) => (!fs.existsSync(path.join(base, p)) ? [] : fs.statSync(path.join(base, p)).isDirectory() ? fs.readdirSync(path.join(base, p)).flatMap((n) => list(base, `${p}/${n}`)) : [p]);
const extra = fs.readdirSync(DIST).filter((n) => !OWN.includes(n));
if (extra.length) { console.error(`release.mjs의 OWN에 없는 항목: ${extra.join(', ')}`); process.exit(1); }
if (!process.argv.includes('--check')) {
  for (const n of OWN) { fs.rmSync(path.join(OUT, n), { recursive: true, force: true }); fs.cpSync(path.join(DIST, n), path.join(OUT, n), { recursive: true }); }
}
const text = (f) => { const b = fs.readFileSync(f); return b.includes(0) ? b : Buffer.from(b.toString('utf8').replaceAll('\r\n', '\n')); };
const a = OWN.flatMap((n) => list(DIST, n)), b = OWN.flatMap((n) => list(OUT, n));
const bad = [...new Set([...a, ...b])].filter((f) => !a.includes(f) || !b.includes(f) || !text(path.join(DIST, f)).equals(text(path.join(OUT, f))));
if (bad.length) { console.error(`sports/가 빌드와 다르다. npm run release를 실행한다:\n  ${bad.slice(0, 10).join('\n  ')}`); process.exit(1); }
console.log(`sports/ 파일 ${a.length}개가 빌드와 같다`);

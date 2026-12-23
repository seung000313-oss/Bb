#!/usr/bin/env node
// 출발 코드를 새 폴더에 복사한다. 사용: node new-game.mjs <폴더> --id space-run --name "우주 달리기"
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: v, positionals: [dir] } = parseArgs({ allowPositionals: true, options: { id: { type: 'string' }, name: { type: 'string' } } });
const stop = (m) => { console.error(m); process.exit(1); };
if (!dir || !v.id || !v.name) stop('사용: node new-game.mjs <폴더> --id <영문-소문자> --name "<이름>"');
if (!/^[a-z][a-z0-9-]{1,30}$/.test(v.id)) stop('id는 영문 소문자, 숫자, 하이픈 2~31자');
if (!v.name.trim() || v.name.length > 40 || /[<>&"'\\`\n]/.test(v.name)) stop('이름은 40자 이내, 따옴표와 꺾쇠 제외');
const src = fileURLToPath(new URL('../starter/', import.meta.url)), dst = path.resolve(dir);
if (fs.existsSync(dst) && fs.readdirSync(dst).some((f) => f !== '.git')) stop(`비어 있지 않은 폴더: ${dst}`);

let n = 0;
(function copy(rel) {
  for (const e of fs.readdirSync(path.join(src, rel), { withFileTypes: true })) {
    const p = path.join(rel, e.name);
    if (['node_modules', 'dist', '.shots'].includes(e.name)) continue;
    if (e.isDirectory()) { copy(p); continue; }
    fs.mkdirSync(path.dirname(path.join(dst, p)), { recursive: true });
    fs.writeFileSync(path.join(dst, p), fs.readFileSync(path.join(src, p), 'utf8').replaceAll('__GAME_ID__', v.id).replaceAll('__GAME_NAME__', v.name));
    n++;
  }
})('.');
console.log(`${dst}에 파일 ${n}개를 만들었습니다. 다음: docs/GAME.md를 채우고 npm run gate -- 0`);

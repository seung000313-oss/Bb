#!/usr/bin/env node
// 편집 직후 구조 규칙을 검사한다. game.config.json이 없는 프로젝트에서는 아무것도 하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { checkFile } from '../starter/tools/guard.mjs';

try {
  const e = JSON.parse(fs.readFileSync(0, 'utf8'));
  const file = path.resolve(e.cwd || '.', e.tool_input?.file_path || '');
  let root = path.dirname(file);
  while (!fs.existsSync(path.join(root, 'game.config.json'))) { const up = path.dirname(root); if (up === root) process.exit(0); root = up; }
  const bad = checkFile(root, file, JSON.parse(fs.readFileSync(path.join(root, 'game.config.json'), 'utf8')));
  if (bad.length) { console.error('game-ecc 구조 규칙:\n' + bad.slice(0, 10).join('\n')); process.exitCode = 2; }
} catch { /* 검사기 문제로 작업을 막지 않는다 */ }

#!/usr/bin/env node
// 관문 판정. 사용: npm run gate -- 3  (0번부터 3번까지 차례로 검사)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkAll } from './guard.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const run = (cmd, ...args) => () => {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });
  return r.status === 0 ? [] : [(r.stdout + r.stderr).trim().split('\n').slice(-25).join('\n') || `${cmd} 실행 실패: ${r.error?.message}`];
};
const node = (...a) => run(process.execPath, ...a);
const doc = (file, need) => () => {
  const p = path.join(ROOT, 'docs', file);
  if (!fs.existsSync(p)) return [`docs/${file} 없음`];
  const s = fs.readFileSync(p, 'utf8'), left = s.split('\n').flatMap((l, i) => (l.includes('[채우기') ? [`docs/${file}:${i + 1}: 빈칸 ${l.trim()}`] : []));
  return [...left, ...need.filter((h) => !s.includes(`## ${h}`)).map((h) => `docs/${file}: '## ${h}' 항목 없음`)];
};
const tests = fs.existsSync(path.join(ROOT, 'tests')) ? fs.readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('.test.mjs')).map((f) => `tests/${f}`) : [];
const passed = (file, head) => () => {
  const p = path.join(ROOT, 'docs', file), s = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
  const line = s.split('\n').find((l) => l.startsWith(`${head}:`));
  return line && line.slice(head.length + 1).trim().startsWith('통과') ? [] : [`docs/${file}에 '${head}: 통과' 기록이 없음`];
};

const GATES = [
  ['기획', [['게임 문서', doc('GAME.md', ['한 줄 소개', '기둥', '핵심 반복', '상태와 규칙', '밸런스 목표', '화면 목록', '위험', '하지 않을 것', '콘텐츠 분량'])]]],
  ['규칙', [['구조', () => checkAll(ROOT)], ['단위 검사', node('--test', ...tests)]]],
  ['세로 조각', [['빌드', node('tools/build.mjs')], ['브라우저', node('tools/smoke.mjs')], ['화면 검수 기록', passed('REVIEW.md', '화면')], ['일레븐·일반 경기 기록', passed('REVIEW.md', '일레븐·일반 경기 화면')]]],
  ['밸런스', [['시뮬레이션', node('tools/sim.mjs')]]],
  ['콘텐츠', [['분량 기록', passed('REVIEW.md', '콘텐츠')], ['일레븐·일반 경기 기록', passed('REVIEW.md', '일레븐·일반 경기 콘텐츠')]]],
  ['깨뜨리기', [['QA 기록', passed('REVIEW.md', 'QA')], ['일레븐·일반 경기 기록', passed('REVIEW.md', '일레븐·일반 경기 QA')]]],
  ['출시', [['권리와 보안 기록', passed('REVIEW.md', '출시')], ['일레븐·일반 경기 기록', passed('REVIEW.md', '일레븐·일반 경기 출시')]]],
];
const to = Number(process.argv[2] ?? 6);
if (!Number.isInteger(to) || to < 0 || to >= GATES.length) { console.error(`관문은 0~${GATES.length - 1}`); process.exit(2); }
let bad = false;
for (let i = 0; i <= to && !bad; i++) {
  for (const [name, fn] of GATES[i][1]) {
    const f = fn();
    console.log(`${f.length ? '막힘' : '통과'}  관문 ${i} ${GATES[i][0]} · ${name}`);
    if (f.length) { bad = true; console.log(f.map((x) => '      ' + x.replaceAll('\n', '\n      ')).join('\n')); }
  }
}
console.log(bad ? '여기서 멈춤. 막힌 항목을 고친 뒤 다시 실행한다.' : `관문 ${to}까지 통과`);
process.exit(bad ? 1 : 0);

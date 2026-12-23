#!/usr/bin/env node
// 커밋 이력에서 재작업이 몰린 곳을 찾는다. 사용: node rework.mjs [저장소] [--ref main] [--days 3]
// 제목과 본문으로 짐작하는 통계다. 원인은 git show로 직접 확인한다.
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values: v, positionals: [repo = '.'] } = parseArgs({ allowPositionals: true, options: { ref: { type: 'string', default: 'HEAD' }, days: { type: 'string', default: '3' } } });
const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
if (git('rev-parse', '--is-shallow-repository').trim() === 'true') console.log('주의: 얕은 복제라 이력 일부만 보인다. git fetch --unshallow 후 다시 실행한다.\n');
const log = [];
for (const l of git('-c', 'core.quotePath=false', 'log', '--reverse', '--no-merges', '--format=%x01%h%x02%at%x02%s%x02%b%x03', '--name-only', '--end-of-options', v.ref, '--').split('\x01').slice(1)) {
  const [head, files] = l.split('\x03'), [h, t, s, body] = head.split('\x02');
  log.push({ n: log.length + 1, h, t: +t, s, body: body.replace(/^[\w-]+: .*$/gm, ''), files: files.split('\n').filter(Boolean) });
}
const N = log.length, pct = (n) => `${n} (${Math.round((n / N) * 100)}%)`;
const FIX = /수정|고친|고쳤|고침|버그|오류|복구|되돌|롤백|바로잡|안 되|\bfix|\bbug|revert|restore|prevent|hotfix/i, UNDO = /되돌|롤백|revert|제거|\bremove/i;
const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);
console.log(`커밋 ${N}개, ${day(log[0].t)} ~ ${day(log.at(-1).t)}`);
console.log(`고침 ${pct(log.filter((c) => FIX.test(c.s)).length)}, 되돌림·제거 ${pct(log.filter((c) => UNDO.test(c.s)).length)}`);

const mixed = log.filter((c) => !FIX.test(c.s) && FIX.test(c.body));
if (mixed.length) {
  console.log(`\n제목에는 없고 본문에만 고침이 적힌 커밋 ${pct(mixed.length)}. 큰 변경에 묻힌 고침일 수 있으니 직접 읽는다`);
  for (const c of mixed.slice(-8)) console.log(`  ${c.h} ${c.s.slice(0, 40)}: ${c.body.split('\n').find((x) => FIX.test(x)).trim().slice(0, 80)}`);
}

const byFile = new Map();
for (const c of log) for (const f of c.files) (byFile.get(f) ?? byFile.set(f, []).get(f)).push(c);
console.log('\n자주 바뀐 파일');
for (const [f, cs] of [...byFile].sort((a, b) => b[1].length - a[1].length).slice(0, 8)) console.log(`  ${pct(cs.length).padEnd(11)} ${f}`);

const first = (name, re) => { const c = log.find((x) => x.files.some((f) => re.test(f))); console.log(`  ${name}: ${c ? `${c.n}번째 커밋(${day(c.t)}, ${c.h})` : '없음'}`); };
console.log('\n안전장치를 처음 넣은 때');
first('자동 테스트', /(^|\/)(tests?\/|test[-_.])|\.(test|spec)\./i); first('시뮬레이션', /(^|\/)sim(ulat\w*)?[\/.-]|balance[-_]?sim/i); first('CI', /^\.github\/workflows\//);

const words = new Map();
for (const c of log.filter((x) => FIX.test(x.s))) for (const w of new Set(c.s.replace(/\([^)]*\)/g, ' ').match(/[가-힣]{2,}|[A-Za-z]{3,}/g) ?? [])) if (!FIX.test(w) && !/^(버전|유지|그대로|추가|release|the|and|for|with|문제|반영|갱신)$/i.test(w)) (words.get(w) ?? words.set(w, []).get(w)).push(c);
console.log('\n고침 커밋에 되풀이된 말');
for (const [w, cs] of [...words].filter(([, c]) => c.length > 1).sort((a, b) => b[1].length - a[1].length).slice(0, 12)) console.log(`  ${cs.length}회 ${w}: ${cs.slice(0, 6).map((c) => c.h).join(' ')}`);

console.log(`\n큰 변경 뒤 ${v.days}일 안에 이어진 고침(같은 파일)`);
const chain = log.filter((c) => !FIX.test(c.s) && c.files.length < 200).map((c) => ({ c, after: log.slice(c.n).filter((x) => x.t - c.t < v.days * 86400 && FIX.test(x.s) && x.files.some((f) => c.files.includes(f) && byFile.get(f).length < N * 0.3)) }));
for (const { c, after } of chain.sort((a, b) => b.after.length - a.after.length).filter((x) => x.after.length > 1).slice(0, 8)) console.log(`  ${after.length}회 ${c.h} ${c.s.slice(0, 60)} → ${after.slice(0, 5).map((x) => x.h).join(' ')}`);

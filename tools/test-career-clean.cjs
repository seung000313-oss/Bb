#!/usr/bin/env node
'use strict';
/* 선수 키우기 실명 0건 검사: node tools/test-career-clean.cjs
   - 배포판에만 쓰는 소스(alias 어댑터, 경기 엔진, skills·events·tuning·alias-league 자료) 안에 실제 선수 이름·구단명·구장명·고유 기술 이름이 없어야 한다.
   - 본게임과 함께 쓰는 소스(career/core, career/ui)는 실명 문구가 있을 수 있다. tools/build_alias_release.py가 바꿔 넣고, 저장 전에 빌드 결과 전체를 --stdin으로 검사한다.
     (고유 기술은 이름 없이 툴팁만 두고 화면에는 '[선수명] 고유 기술'로 보인다.)
   - alias/ (가명 배포판 산출물)이 있으면 같은 목록으로 검사한다.
   금지어 목록은 data/player-db.json(선수·구단), index.html의 고유 기술 이름(읽기만 함), 아래 고정 목록에서 만든다.
   검사 결과에는 파일·줄·금지어만 출력한다.
   --stdin: 표준 입력 글 하나만 검사한다(배포판 빌드가 저장 전에 결과를 넘긴다). */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const TARGETS = [
  { dir: 'career/adapters/alias.js', required: true },
  { dir: 'career/engine', required: true },
  { dir: 'career/data/skills.json', required: true },
  { dir: 'career/data/events.json', required: true },
  { dir: 'career/data/tuning.json', required: true },
  { dir: 'career/data/alias-league.json', required: true },
  { dir: 'alias', required: true }
];
const EXT = new Set(['.js', '.cjs', '.mjs', '.json', '.html', '.css', '.md', '.txt', '.svg', '.webmanifest']);

// 구단(현재·과거)·애칭·구장·리그명. 도시 이름만으로는 넣지 않는다.
const FIXED = [
  'KBO', '삼성', '두산', '롯데', '한화', '키움', '해태', '현대', '빙그레', '태평양', '쌍방울', '청보', '삼미', '넥센', '히어로즈',
  'LG', 'KT', 'NC', 'SSG', 'KIA', 'SK', 'OB', 'MBC',
  '라이온즈', '베어스', '자이언츠', '이글스', '타이거즈', '트윈스', '위즈', '다이노스', '랜더스', '와이번스', '유니콘스', '돌핀스', '레이더스', '핀토스', '슈퍼스타즈', '블루윙스', '청룡',
  '잠실야구장', '잠실', '고척', '스카이돔', '문학', '사직', '라이온즈파크', '챔피언스필드', '이글스파크', '위즈파크', '랜더스필드', 'NC파크', '마산야구장', '무등', '목동', '한밭'
];

function loadBanned() {
  const terms = new Set(FIXED);
  const db = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'player-db.json'), 'utf8'));
  for (const p of db.players || []) {
    const base = String(p.name || '').replace(/^'\d{2}\s*/, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    if (base.length >= 2) terms.add(base);
  }
  for (const team of Object.keys(db.teams || {})) {
    const base = team.replace(/^\d{4}\s+/, '').trim();
    if (base.length >= 2) terms.add(base);
  }
  // 고유 기술 실명 라벨(별명 포함): 실명판 index.html에서 읽기만 한다
  try {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    let found = 0;
    for (const re of [/const OWNER_SKILLS=\{([^}]*)\}/, /const UNIQUE_T=\[([^\]]*)\]/]) {
      const m = html.match(re);
      if (!m) continue;
      for (const q of m[1].matchAll(/'([^'\\]{2,30})'/g)) { terms.add(q[1]); found++; }
    }
    if (!found) console.warn('경고: index.html에서 고유 기술 이름을 찾지 못했습니다(선수·구단 목록만 검사).');
  } catch (e) {
    console.warn('경고: index.html을 읽지 못했습니다(선수·구단 목록만 검사).');
  }
  return [...terms];
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 한글 금지어는 앞뒤가 한글이 아닐 때만, 영문·숫자 금지어는 단어 경계에서만 잡는다.
function buildMatchers(terms) {
  return terms.map((t) => {
    const hasHangul = /[가-힣]/.test(t);
    const pre = /^[가-힣]/.test(t) ? '(?<![가-힣])' : /^[A-Za-z0-9]/.test(t) ? '(?<![A-Za-z0-9_])' : '';
    const post = /[가-힣]$/.test(t) ? '(?![가-힣])' : /[A-Za-z0-9]$/.test(t) ? '(?![A-Za-z0-9_])' : '';
    return { term: t, re: new RegExp(pre + esc(t) + post, hasHangul ? 'u' : '') };
  });
}

function walk(dir, out) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else if (EXT.has(path.extname(ent.name).toLowerCase())) out.push(p);
  }
  return out;
}

function scanText(text, matchers) {
  const hits = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const m of matchers) if (m.re.test(line)) hits.push({ line: i + 1, term: m.term });
  });
  return hits;
}

function main() {
  const terms = loadBanned();
  const matchers = buildMatchers(terms);
  // 검출기 자체 확인: 금지어가 실제로 잡히는지, 비슷한 일반 낱말은 통과하는지
  const probe = scanText('const x = "LG"; // 잠실 경기', matchers).map((h) => h.term);
  if (!probe.includes('LG') || !probe.includes('잠실')) { console.error('검출기 자체 검사 실패'); process.exit(2); }
  if (scanText('const KTX = 1; // 잠실하다', buildMatchers(['KT', '잠실'])).length) { console.error('경계 검사 실패'); process.exit(2); }

  if (process.argv.includes('--stdin')) {
    const hits = scanText(fs.readFileSync(0, 'utf8'), matchers);
    for (const h of hits) console.log(`  stdin:${h.line}  ${h.term}`);
    console.log(`금지어 ${terms.length}개로 입력 검사, 실명 ${hits.length}건`);
    process.exit(hits.length ? 1 : 0);
  }

  let total = 0, files = 0;
  for (const t of TARGETS) {
    const abs = path.join(ROOT, t.dir);
    if (!fs.existsSync(abs)) {
      if (t.required) { console.error(`${t.dir}: 폴더가 없습니다`); process.exit(1); }
      console.log(`${t.dir}: 아직 없음(건너뜀)`);
      continue;
    }
    const list = fs.statSync(abs).isDirectory() ? walk(abs, []) : [abs];
    let n = 0;
    for (const f of list) {
      const hits = scanText(fs.readFileSync(f, 'utf8'), matchers);
      for (const h of hits) console.log(`  ${path.relative(ROOT, f)}:${h.line}  ${h.term}`);
      n += hits.length;
    }
    files += list.length;
    total += n;
    console.log(`${t.dir}: 파일 ${list.length}개, 실명 ${n}건`);
  }
  console.log(`금지어 ${terms.length}개로 파일 ${files}개 검사, 실명 ${total}건`);
  process.exit(total ? 1 : 0);
}

if (require.main === module) main();
module.exports = { loadBanned, buildMatchers, scanText };

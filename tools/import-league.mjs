#!/usr/bin/env node
// 기존 파이브 명단(rosters.js)에서 팀당 10명과 능력치 8개만 옮긴다. 로고·사진·기록 원문은 가져오지 않는다.
// 사용: node tools/import-league.mjs <Bb/sports/five/r41/rosters.js>
import fs from 'node:fs';
import vm from 'node:vm';
const box = {}; box.globalThis = box;
vm.runInNewContext(fs.readFileSync(process.argv[2], 'utf8'), box);
const src = box.SF_ROSTERS, STATS = ['three', 'mid', 'finish', 'pass', 'handle', 'speed', 'defense', 'rebound'];
const posOf = (p) => { // 자료에는 G/F/C만 있어서 키로 다섯 자리를 나눈다
  const cm = Math.round(p.rating.inches * 2.54), a = p.position[0]; // 211cm 이상을 모두 센터로 보면 듀랜트 같은 장신 포워드가 센터가 된다
  if (a === 'C' || (p.position.includes('C') && cm >= 208)) return 4;
  if (a === 'F') return cm >= 204 ? 3 : 2;
  return cm >= 196 ? 1 : 0;
};
const teams = src.teams.map((t) => ({
  id: t.abbr, name: t.ko, east: t.conference === 'East', kit: t.kit,
  // 경력 0년차를 20세로 본 추정 나이. 자료에 생년이 없다.
  players: [...t.players].sort((a, b) => b.rating.ovr - a.rating.ovr).slice(0, 10)
    .map((p) => [p.name, posOf(p), Math.min(38, 20 + (parseInt(p.experience, 10) || 0)), Math.round(p.rating.inches * 2.54), ...STATS.map((k) => p.rating[k]), Number(p.number) || 0]),
}));
fs.writeFileSync(new URL('../data/five/league.json', import.meta.url), `{"_note":"2026-12-13 명단 기준. [이름, 자리, 추정 나이, 키cm, ${STATS.join(', ')}, 등번호]. 능력치는 공개 기록에서 계산한 게임 수치다. 출처는 docs/CREDITS.md","teams":[\n${teams.map((t) => JSON.stringify(t)).join(',\n')}\n]}\n`);
console.log(teams.length, '팀');

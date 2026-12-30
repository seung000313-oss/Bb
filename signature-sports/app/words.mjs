// 종목마다 다른 말. 육성 화면(home, cards, hub)은 여기서만 종목 문구를 가져온다.
import { finalRound } from './screens/rules.mjs';
import { diffOf as fiveDiff } from '../core/five/clutch.mjs';
import { diffOf as elevenDiff } from '../core/eleven/clutch.mjs';

const five = {
  name: '파이브', game: '농구', pitch: '30개 팀 · 4쿼터 · 선수키우기', field: '코트', post: '플레이오프', goBack: '은퇴할 시기다',
  parts: '한 쿼터', lens: (n) => `${n}분`, partCount: 4, lineTitle: '주전 다섯',
  conf: (pack, c) => (pack.teams[c.team].east ? '동부' : '서부'), rank: (pack, c, r) => `지구 ${r}위`, open: (pack, c) => `${five.conf(pack, c)} 지구`, table: (pack, c) => `${five.conf(pack, c)} 순위`, cut: (n) => `${n}위까지 플레이오프에 나갑니다.`, beforePro: '프로 리그 진출 후 순위 제공',
  round: (pack, r) => { const n = finalRound(pack); return r === n ? '파이널' : r === n - 1 ? '지구 결승' : r === n - 2 ? '2라운드' : '1라운드'; },
  postRule: '7전 4선승 · 4차전 승부처', series: (S) => `시리즈 ${S.w} 대 ${S.l}`, startPost: '시리즈 시작', champion: '우승했다', noPost: '플레이오프에 나가지 못했다', postRow: (t, r) => `${t} ${r[1]} 대 ${r[2]}`,
  draft: { head: '드래프트', big: (d) => (d.pick ? `전체 ${d.pick}순위` : '지명되지 않았다'), text: (d, t) => (d.pick && d.pick <= 14 ? '상위 지명' : d.pick ? '드래프트 지명' : `미지명 · ${t.name} 1년 계약`) },
  money: (v) => (v >= 100 ? `${(v / 100).toFixed(v >= 1000 ? 0 : 1)}억 달러` : `${Math.round(v * 100).toLocaleString('ko-KR')}만 달러`),
  kinds: { off: { make: '득점', miss: '실패', block: '막힘', strip: '턴오버', intercept: '턴오버', clock: '시간 끝' }, def: { make: '실점', miss: '방어', block: '블록', steal: '가로채기', clock: '방어', strip: '가로채기', intercept: '가로채기' } },
  pts: (n) => `${n}점`, side: ['공격', '수비'], tie: '연장 후 팀 전력 판정', diff: fiveDiff, base: (g, am) => (am ? 44 : 92) + (g.seed % 17),
  rival: (f) => `상대: ${f.name} ${f.no}번, ${f.h}cm`, box: (x) => `${x.pts}점(야투 ${x.fga}개 중 ${x.fgm}개), 도움 ${x.ast}, 막아 낸 수비 ${x.stops}번`,
  logNote: (r, me) => (r.side === 'off' ? (r.by ? '동료가 던졌다' : r.zone ? `${me ?? '내'} ${{ three: '3점', mid: '중거리', rim: '골밑' }[r.zone]}` : '') : r.zone ? { three: '3점 시도', mid: '중거리 시도', rim: '골밑 시도' }[r.zone] : ''),
  line: (pack, avg) => pack.lineLabels.slice(0, 3).map(([k, l]) => `${l} ${avg[k].toFixed(1)}`).join(' · '), stat: (k, avg) => avg[k].toFixed(1), total: (k) => `통산 ${k}`, record: (S) => `${S.w}승 ${S.l}패`, lookLast: '머리띠',
  clutch: '승부처 한 판', help: '드래그 이동 · 패스 ↑로빙 ↓바운드 · 방향별 개인기 · 블록/스틸/밀착', keys: '방향키 이동, 스페이스 슛·블록, X 개인기·스틸, C 패스·밀착, 1~4 패스, Esc 멈춤',
  defaults: { pos: 'SG', type: 'shooter', h: 196 },
};
const eleven = {
  ...five, name: '일레븐', game: '축구', pitch: '24개 팀 · 전후반 · 선수키우기', field: '경기장', post: '챔피언스컵', goBack: '은퇴할 시기다',
  parts: '전반과 후반 각각', partCount: 2, lineTitle: '선발 열한 명',
  rank: (pack, c, r) => `리그 ${r}위`, open: () => '새 시즌', table: () => '리그 순위', cut: (n) => `${n}위까지 챔피언스컵에 나갑니다.`, beforePro: '프로 리그 진출 후 순위 제공',
  round: (pack, r) => { const n = finalRound(pack); return r === n ? '결승' : `${2 ** (n - r + 1)}강`; },
  postRule: '단판 · 승부처', series: () => '단판', startPost: '경기 시작', noPost: '챔피언스컵에 나가지 못했다', postRow: (t, r) => `${t} ${r[1] > r[2] ? '승' : '패'}`,
  draft: { head: '첫 프로 계약', big: (d, t) => t.name, text: () => '입단 테스트 통과' },
  money: (v) => (v >= 100 ? `${(v / 100).toFixed(v >= 1000 ? 0 : 1)}억 유로` : `${Math.round(v * 100).toLocaleString('ko-KR')}만 유로`),
  kinds: { off: { corner:'코너킥 획득',penalty:'페널티킥 획득',clear:'공격 종료',pass:'패스 성공', goal: '골', wide: '빗나감', save: '막힘', block: '걸림', lost: '뺏김', out: '아웃', offside: '오프사이드', clock: '시간 끝' }, def: { corner:'상대 코너킥',penalty:'페널티킥 허용',clear:'걷어 냄',goal: '실점', wide: '방어', save: '선방', block: '막음', lost: '뺏음', out: '걷어 냄', offside: '오프사이드', clock: '방어' } },
  pts: () => '', tie: '연장 후 팀 전력 판정', diff: elevenDiff, base: (g) => g.seed % 2, rival: (f) => `상대: ${f.name} ${f.no}번`, box: (x) => `슛 ${x.shots}번, 골 ${x.goal}, 도움 ${x.assist}, 직접 끊은 공격 ${x.win}번`,
  logNote: (r, me) => (r.side === 'off' ? (r.kind==='pass' ? '패스 연결' : r.mine && r.shot ? `${me ?? '내'} 슛` : r.assist ? `${me ?? '내'} 도움` : r.shot ? '동료의 슛' : '') : r.stop ? '직접 끊었다' : ''),
  line: (pack, avg, gp) => `${gp}경기 · ${pack.lineLabels.slice(0, 3).map(([k, l]) => `${l} ${Math.round(avg[k] * gp)}`).join(' · ')}`, stat: (k, avg, gp) => String(Math.round(avg[k] * gp)), record: (S) => `${S.w}승 ${S.d || 0}무 ${S.l}패`,
  help: '드래그 이동 · 패스 ↑로빙 ↓스루 ↔크로스 · 초록 영역에서 슛 해제/↓감아차기 · 질주·방향별 개인기', keys: 'FC 온라인 기본형: 방향키 이동, E 질주, S 패스, W 스루패스, A 크로스, D 슛, Z+D 감아차기, Q+W 로빙 스루패스. Shift+방향 개인기/선수 전환, Ctrl+방향 치고 달리기. 수비 S 전환, D 압박, A 슬라이딩, Q 협력 수비, W 골키퍼 전진, C 견제. 전략형은 Q 전환/S 압박/D 태클/Z 협력 수비. 기존형 Space/X/C/Shift 선택 가능. 골키퍼 승부처는 D(전략형 S) 또는 C 선방 준비, W 전진. Esc 일시정지.',
  defaults: { pos: 'ST', type: 'finisher', h: 183 },
};
export const WORDS = { five, eleven };

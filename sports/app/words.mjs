// 종목마다 다른 말. 육성 화면(home, cards, hub)은 여기서만 종목 문구를 가져온다.
import { finalRound } from './screens/rules.mjs';
import { diffOf as fiveDiff } from '../core/five/clutch.mjs';
import { diffOf as elevenDiff } from '../core/eleven/clutch.mjs';

const five = {
  name: '파이브', game: '농구', pitch: '농구. 30개 팀의 실제 선수로 4쿼터를 뛰거나, 신인 한 명을 은퇴까지 키운다.', field: '코트', post: '플레이오프', goBack: '코트를 떠날 때다',
  parts: '한 쿼터', lens: (n) => `${n}분`, partCount: 4, lineTitle: '주전 다섯',
  conf: (pack, c) => (pack.teams[c.team].east ? '동부' : '서부'), rank: (pack, c, r) => `지구 ${r}위`, open: (pack, c) => `${five.conf(pack, c)} 지구`, table: (pack, c) => `${five.conf(pack, c)} 순위`, cut: (n) => `${n}위까지 플레이오프에 나갑니다.`, beforePro: '프로에 가면 30개 팀의 순위가 보입니다.',
  round: (pack, r) => { const n = finalRound(pack); return r === n ? '파이널' : r === n - 1 ? '지구 결승' : r === n - 2 ? '2라운드' : '1라운드'; },
  postRule: '7전 4선승. 세 경기를 치른 뒤 네 번째 경기의 승부처를 직접 뛴다.', series: (S) => `시리즈 ${S.w} 대 ${S.l}`, startPost: '시리즈 시작', champion: '우승했다', noPost: '플레이오프에 나가지 못했다', postRow: (t, r) => `${t} ${r[1]} 대 ${r[2]}`,
  draft: { head: '드래프트', big: (d) => (d.pick ? `전체 ${d.pick}순위` : '지명되지 않았다'), text: (d, t) => (d.pick && d.pick <= 14 ? '구단이 오래 지켜본 이름이다. 첫해부터 기회가 온다.' : d.pick ? '이름이 불렸다. 이제 자리를 빼앗을 차례다.' : `이름은 불리지 않았지만 ${t.name}에서 1년 계약을 내밀었다. 보여 주면 된다.`) },
  money: (v) => (v >= 100 ? `${(v / 100).toFixed(v >= 1000 ? 0 : 1)}억 달러` : `${Math.round(v * 100).toLocaleString('ko-KR')}만 달러`),
  kinds: { off: { make: '득점', miss: '실패', block: '막힘', strip: '턴오버', intercept: '턴오버', clock: '시간 끝' }, def: { make: '실점', miss: '방어', block: '블록', steal: '가로채기', clock: '방어', strip: '가로채기', intercept: '가로채기' } },
  pts: (n) => `${n}점`, side: ['공격', '수비'], tie: '세 번의 연장에도 승부가 나지 않아 팀 전력으로 갈렸다', diff: fiveDiff, base: (g, am) => (am ? 44 : 92) + (g.seed % 17),
  rival: (f) => `맞붙을 상대: ${f.name} ${f.no}번, ${f.h}cm`, box: (x) => `${x.pts}점(야투 ${x.fga}개 중 ${x.fgm}개), 도움 ${x.ast}, 막아 낸 수비 ${x.stops}번`,
  logNote: (r, me) => (r.side === 'off' ? (r.by ? '동료가 던졌다' : r.zone ? `${me ?? '내'} ${{ three: '3점', mid: '중거리', rim: '골밑' }[r.zone]}` : '') : r.zone ? { three: '3점 시도', mid: '중거리 시도', rim: '골밑 시도' }[r.zone] : ''),
  line: (pack, avg) => pack.lineLabels.slice(0, 3).map(([k, l]) => `${l} ${avg[k].toFixed(1)}`).join(' · '), stat: (k, avg) => avg[k].toFixed(1), total: (k) => `통산 ${k}`, record: (S) => `${S.w}승 ${S.l}패`, lookLast: '머리띠',
  clutch: '승부처 한 판', help: '화면을 끌면 움직이고, 동료를 누르면 패스합니다. 슛은 누르고 있다가 막대가 초록일 때 뗍니다. 짧게 누르면 속임 동작입니다. 수비 때는 점프와 뺏기로 바뀝니다.', keys: '방향키 이동, 스페이스 슛·점프, X 제치기·뺏기, 1~4 패스, Esc 멈춤',
  defaults: { pos: 'SG', type: 'shooter', h: 196 },
};
const eleven = {
  ...five, name: '일레븐', game: '축구', pitch: '축구. 24개 팀의 실제 선수로 전후반을 뛰거나, 신인 한 명을 은퇴까지 키운다.', field: '경기장', post: '챔피언스컵', goBack: '잔디를 떠날 때다',
  parts: '전반과 후반 각각', partCount: 2, lineTitle: '선발 열한 명',
  rank: (pack, c, r) => `리그 ${r}위`, open: () => '새 시즌', table: () => '리그 순위', cut: (n) => `${n}위까지 챔피언스컵에 나갑니다.`, beforePro: '프로에 가면 24개 팀의 순위가 보입니다.',
  round: (pack, r) => { const n = finalRound(pack); return r === n ? '결승' : `${2 ** (n - r + 1)}강`; },
  postRule: '한 경기로 정한다. 승부처를 직접 뛴다.', series: () => '단판', startPost: '경기 시작', noPost: '챔피언스컵에 나가지 못했다', postRow: (t, r) => `${t} ${r[1] > r[2] ? '승' : '패'}`,
  draft: { head: '첫 프로 계약', big: (d, t) => t.name, text: () => '입단 테스트를 지켜본 구단이 계약서를 내밀었다. 이제 자리를 빼앗을 차례다.' },
  money: (v) => (v >= 100 ? `${(v / 100).toFixed(v >= 1000 ? 0 : 1)}억 유로` : `${Math.round(v * 100).toLocaleString('ko-KR')}만 유로`),
  kinds: { off: { goal: '골', wide: '빗나감', save: '막힘', block: '걸림', lost: '뺏김', out: '아웃', offside: '오프사이드', clock: '시간 끝' }, def: { goal: '실점', wide: '방어', save: '선방', block: '막음', lost: '뺏음', out: '걷어 냄', offside: '오프사이드', clock: '방어' } },
  pts: () => '', tie: '연장에도 승부가 나지 않아 팀 전력으로 갈렸다', diff: elevenDiff, base: (g) => g.seed % 2, rival: (f) => `가장 조심할 상대: ${f.name} ${f.no}번`, box: (x) => `슛 ${x.shots}번, 골 ${x.goal}, 도움 ${x.assist}, 직접 끊은 공격 ${x.win}번`,
  logNote: (r, me) => (r.side === 'off' ? (r.mine && r.shot ? `${me ?? '내'} 슛` : r.assist ? `${me ?? '내'} 도움` : r.shot ? '동료의 슛' : '') : r.stop ? '직접 끊었다' : ''),
  line: (pack, avg, gp) => `${gp}경기 · ${pack.lineLabels.slice(0, 3).map(([k, l]) => `${l} ${Math.round(avg[k] * gp)}`).join(' · ')}`, stat: (k, avg, gp) => String(Math.round(avg[k] * gp)), record: (S) => `${S.w}승 ${S.d || 0}무 ${S.l}패`,
  help: '화면을 끌면 움직입니다. 흰 고리가 있는 동료에게 패스가 가고, 동료를 직접 눌러도 됩니다. 슛은 누르고 있다가 막대가 초록일 때 떼고, 좌우로 끌면 그쪽을 노립니다. 수비 때는 뺏기와 바꾸기로 바뀝니다.', keys: '방향키 이동, 스페이스 슛·뺏기, X 패스·바꾸기, C 제치기, Esc 멈춤',
  defaults: { pos: 'ST', type: 'finisher', h: 183 },
};
export const WORDS = { five, eleven };

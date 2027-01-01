# 3차 리뉴얼: 감독 모드 대회 및 통산

본판과 2차 검토본은 수정·푸시하지 않음. 3차 검토 소스에서 신규 감독 생성 시 UI가 `{competitions:true}`를 전달한다. 기존 세이브는 기존 일정을 유지하고, 과거의 플레이인·컵 이력을 허위로 생성하지 않는다.

## NBA
- 양대 콘퍼런스 정규 순위 1–6 자동 진출, 7/8위 승자 7번 시드, 9/10위 승자와 7/8위 패자가 8번 시드 결정. 1–8, 4–5, 3–6, 2–7 고정 대진 및 다음 라운드 유지. 7전 4승제, 상위 시드 홈 1/2/5/7차, 상대 홈 3/4/6차. 파이널 홈코트는 정규 순위로 정한다.
- NBA Cup 2026 공식 그룹 6개와 7개 지정 경기 날짜를 실제 1200개 공식 fixture에서 대조. 같은 조의 지정 경기 정확히 60개, 30팀 모든 팀 홈2/원정2. 경기 결과는 사용자 경기/게임 시뮬레이션으로 생성. 각 조 1위 및 콘퍼런스별 최상위 2위 선발. 준준결/준결승 4+2경기, 최종 결승 1경기. 플레이오프와 별개. NBA Cup 조별 및 8강·준결승은 정규시즌 경기로 한 번만 집계, 결승만 정규 밖. 비진출 및 탈락 구단의 2경기 추가 편성 포함. 총 80개 지정+2개 편성 = 모든 팀 82개 정규 경기를 보장.
- 미래 연도는 현재 리그 대진에서 동일 조 경기 4개씩 지정하여 80개 기본+2개 동적 편성을 유지. 공식 2026의 미확정 경기 배정 날짜는 기존 자료의 가상 슬롯(12월 6/9일), 결승 12월 11일. 실제 QF/SF 날짜(12월 4–5/8–9)와는 다르므로 가상 라벨을 유지한다. 조별 승/패·승자승(두 팀 동률)·득실·득점, 연장분 제외한 승점차/득점 사용(수동 경기 실제 쿼터 기록). 다자 동률의 실제 복합 기준과 공식 travel constraints/모든 홈 경기 수 조정은 축약. NBA 자체 동률 판정·시드 기준의 복잡한 공식 순위 결정 규칙을 완전히 복제하지 않았다.
- `regular`, `playin`, `playoff`, `nba-cup`, `final` 선수 기록 분리. MVP 및 파이널 MVP와 별개 NBA Cup MVP. 컵 MVP는 게임 기록 가치 기반, 실제 미디어 투표의 재현 아님.

공식 출처:
- https://www.nba.com/news/nba-play-in-tournament
- https://www.nba.com/news/faq
- https://pr.nba.com/nba-finals-format-change-2014/
- https://www.nba.com/news/nba-cup-101
- https://www.nba.com/news/emirates-nba-cup-2026-groups-announced
- https://www.nba.com/news/2026-nba-cup-group-play-schedule-announced

## Eleven 축소 대회
- 공식 개막 영국 20구단 또는 가상 24구단 모드 전부 국내 컵 참가. 4/8개 예선으로 16강을 만들고 단판 토너먼트 진행. 총 19/23경기. UEFA형 가상 대회는 해당 리그 상위 16팀이 8경기(홈/원정 각4, 8개 서로 다른 상대). 상위 4팀은 바로 8강, 5–12위는 4개의 진출전, 8강~중립 결승. 총 64+11=75경기.
- 원본 EFL는 EFL+PL 전체 참가 및 준결승 2차전, UEFA 36팀/상위8팀 16강/9–24 진출전 및 2차전 합산 스코어가 기준이다. 현재 데이터에는 전 구단/국가리그가 없어 단판 결선의 16팀 축소형으로 구현. 정규 리그 이후 순차 진행하므로 실제 실시간 컵 일정이 아님. 우승·시상·기록은 정규와 분리. 실제 UEFA/EFL의 모든 규정을 구현했다고 주장하지 않는다.
- 리그 페이즈 무승부 허용; 결선 경기만 승부 결정. 선수와 팀 정규 기록에 모든 컵 경기 미포함.
- 대회 MVP, 현재·통산 기록, 이전 시즌 우승 및 시상 열람.

공식 출처:
- https://www.efl.com/competitions/carabao-cup/about-the-carabao-cup/
- https://www.efl.com/documents/efl-cup-rules/
- https://documents.uefa.com/r/Regulations-of-the-UEFA-Champions-League-2026/27/Article-17-Match-system-league-phase-Online
- https://documents.uefa.com/r/Regulations-of-the-UEFA-Champions-League-2026/27/Article-20-Match-system-knockout-phase-Online

## API·저장
- `managerCompetitions(m,pack)` 대회별 표, 현 대진, 단계별 archive, 결과, 시상 및 history.
- `managerLeaders(m,pack,key,competition)`, `managerLeagueCareer(m,pack,key,competition)` 대회별 구분.
- `managerFixture` 대회 ID, label, 홈/원정, post, neutral, cupStage, game. `managerSchedule` 현재 대회 편성까지 반영하며 대진 미정 슬롯은 null.
- `startMatch/saveMatch/matchTactics/played` 기존 인터페이스 유지. 기존 저장 형식은 opt-in 필드를 요구하지 않는다. 신규 대회 내 경기 재접속 토큰을 대진 데이터의 키 순서와 무관하게 고정.

## 결과
- `node --test tests/phase3-competitions.test.mjs`: 8/8. 공식/가상 양 모드 시즌 완주 및 매 라운드 cleanManager, 실제 Five Cup 조별 경기 및 Eleven 챔피언스 리그 페이즈 경기 live 저장·재접속·한 번만 집계 포함.
- 기존 `tests/renewal-content.test.mjs`, `tests/phase2-content.test.mjs`: 18/18. 기존 호환·실제 인게임 기록·기존 공식 일정·전술 교체 검사.
- `node tools/guard.mjs`: 통과.
- 30시즌씩 양 종목 official 새 감독을 시뮬레이션하여 cleanManager 전부 통과. Five 273,762 chars, Eleven 269,779 chars. 결합 내보내기 UTF-8 552,524 bytes, import 성공(상한 900,000 bytes).
- 실기기 브라우저 및 본판 배포는 이 담당 작업에서 검증하지 않았다.

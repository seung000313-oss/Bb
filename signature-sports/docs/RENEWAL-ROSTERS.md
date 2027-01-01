# 리뉴얼: 보존 및 전시 경기 명단
- 원본: 동일 저장소의 기존 `sports/eleven/legends-rosters.js` 및 `legends.js`, `sports/five/r41/rosters.js`. 새 사이트에서 이름이나 기록을 추측해 만들지 않았다.
- 일레븐: 기존 24개 현재 팀의 인덱스 및 선수 행 보존. 기존 23개 월드컵 팀 + 36개 연대/리그 팀, 각 30명(선발 11·후보 19), 총 1,770자리 전시 경기로 재연결. 경기용 나이 27세 및 역할별 신장은 추정값이며 실제 역사 신체정보로 표시하지 않는다. 이름은 원본 표기를 유지하며 고유기술 배정은 기존 편집 데이터이다. 원본 역사 신원 및 출처를 병렬 메타데이터로 보존.
- 월드컵 1930–2022: Joshua C. Fjelstul, The Fjelstul World Cup Database v1.2.0, 19 July 2023, https://github.com/jfjelstul/worldcup/tree/master/data-csv — CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). 이 파생 명단에도 같은 라이선스가 적용된다. 기존 파생 편성에 추가로 행 구조·역할별 신장·나이 추정·스탯 필드 매핑을 적용했다.
- 2026 및 리그 자료: 원본 상세 출처와 선정 기준 `../sports/eleven/legend-data.md` 참조 (배포 주소: https://seung000313-oss.github.io/Bb/sports/eleven/legend-data.md). 실제 대회 공식 XI가 아님.
- NBA: 같은 12/13 보존 자료에서 상위 10명 밖의 등록 선수를 전시 경기 후보로 복구. 이미 있던 10개 행의 인덱스와 수치는 유지. NBA 공식 명단 및 기존 자료: https://stats.nba.com/stats/commonteamroster , https://basketball-data.billmill.org/nba/raw/stats/2027/team_rosters/2026-12-13.json.gz . 능력치와 경험연차 환산 나이는 게임 추정.
- 모드 분리: 전시 경기 pack만 확장, 기존 선수키우기/감독 기본 pack의 팀·선수 데이터 변경 없음. 기존 저장 인덱스와 재현성 유지. 신규 레전드 팀의 실제 플레이/저장 및 전시 대회 테스트 필요.
- 생성: 저장소 루트에서 `cd signature-sports && node tools/restore-roster-depth.mjs`.

## 공식 일정 데이터
- 프리미어리그 공식 2026/27 380경기: https://www.premierleague.com/en/news/4675097/all-380-fixtures-2026-27 (2026-12-29 열람). 팀당 홈/원정 19경기, 20개 실제 참가 팀, 중복 없음. Liverpool–Brighton의 원문 10/24 및 TV 변경 10/25 중 후자를 사용. 변경 공지에 따라 실제 날짜는 달라질 수 있음.
- NBA 공식 2026/27 8/13 배정 PDF https://cdn.nba.com/manage/2026/08/2026-27-NBA-Regular-Season-Schedule-By-Date-1.pdf, 1,200경기(30개 팀, 홈/원정 표기 각각 40회, 중립 표기 3경기). 각 팀의 추가 2경기는 NBA Cup 성적을 반영해 게임에서 따로 배치하는 시뮬레이션 슬롯이며 공식 일정 원문으로 표시하지 않는다. 실제 경기 결과는 가져오지 않았다.
- `tools/import-real-fixtures.py` 재현 입력: 해당 PDF에 `pdftotext -layout` 적용한 텍스트, PL 공고 HTML.

## 파이브 스타 능력치 보정 (2026-12-31)

기존 경기 화면 및 선수키우기/감독의 종합 계산식을 그대로 두고, 실제 선수별 8개 능력치 기반값만 수정했다. NBA 공식 종합 평점이 아니라 게임 밸런스를 위한 추정값이다.

근거:
- [NBA All-NBA 시즌별 명단](https://www.nba.com/news/history-all-nba-teams): 2023-24~2025-26 티어.
- [NBA 2025-26 MVP 발표](https://pr.nba.com/shai-gilgeous-alexander-2025-26-kia-nba-most-valuable-player) 및 [역대 MVP](https://www.nba.com/news/history-mvp-award-winners): 최고 선수와 시대별 피크 카드의 기준.
- [2026 NBA 올스타 명단](https://www.nba.com/news/2026-all-star-teams-announcement): All-NBA 미선정 당해 시즌 주요 선수.
- [2024-25 웸반야마 경기당 기록](https://www.nba.com/stats/leaders?Season=2024-25&SeasonType=Regular+Season&StatCategory=BLK), [2025-26 수비상](https://pr.nba.com/victor-wembanyama-2025-26-kia-nba-defensive-player-of-the-year): 역사 시즌 카드의 차이 및 수비 강점.
- 기존 `data/five/historical-seasons.json`의 NBA Stats/SportsDataverse 시즌당 실제 평균 기록: 출전 25경기 이상, 26분 이상인 경우에만 고생산 시즌 판단에 사용. 기록 자체는 변경하지 않았다.

현대 명단 300명 중 52명, 뎁스 225명 중 1명, 실제 시즌 경기용 1,487장 중 114장 및 시대별 전성기 카드 60장 중 23장만 변경. 나머지 모든 선수, 팀/선수 배열과 인덱스, 명단, 등번호, 기존 기록, 일레븐 데이터는 유지했다. 역사 DB의 2016-17~2022-23는 당시 레코드만 있는 원본 아카이브라 신규 경기용 스탯을 만들지 않았다.

`python3 tools/calibrate-five-stars.py`는 동일한 원본에 결정적으로 적용하며 `--check`는 결과가 다시 변경되지 않는지 검사한다. `core/five/star-ratings-migration.mjs`는 이전 감독 세이브 중 첫 시즌, 진행 중인 경기가 없고 실제 선수 ID와 원래 능력치 전체가 정확히 맞는 선수만 보정한다. 계약, 기록, 훈련 지정, 선발, 체력은 유지한다. 훈련으로 능력치가 바뀌었거나 이미 다음 시즌에 돌입한 기록은 그대로 보존한다.

호환성: 기존 진행 중 감독 경기는 기존 능력치와 기존 선발 로직으로 끝까지 재개하므로 저장한 선수별 행 인덱스와 득점을 유지한다. 보정판에서 시작하는 경기는 라이브 저장값에 `ratingSet:1`을 기록하고 새로운 전력을 사용한다. AI 이적 순열을 결정하는 이전 시드/기존 OVR 조건은 동일하게 유지해 지난 시즌 선수별 통산 기록과 팀 귀속을 갑자기 변경하지 않으며, 실제 경기용 선수 능력치만 보정값을 사용한다. 신규 파이브 자동 선발은 고유 포지션에 우선 점수를 부여하고, 부족할 때 인접 포지션을 이용하며, 체력/부상을 감안해 다섯 자리의 전체 합이 높은 중복 없는 라인업을 배정한다.

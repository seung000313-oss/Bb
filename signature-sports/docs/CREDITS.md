# 출처와 이용 조건

게임 안에서 보이는 출처는 `sources.html`이다. 이 표를 고치면 함께 고친다.

| 항목 | 출처 | 조건과 주의 |
|---|---|---|
| 팀과 선수 이름, 등번호, 키, 기록 | 2026-12-13 명단. stats.nba.com `commonteamroster`(basketball-data.billmill.org 보관본). 기존 시그니처 파이브의 `rosters.js`를 `data/five/league.json`으로 간추림 | 능력치는 공개 기록에서 계산한 게임 수치이고 공식 평점이 아니다. 공식 게임이 아니며 리그·구단·선수와 제휴하지 않았다 |
| 나이 | 데뷔 연차로 추정 | 실제 나이와 다를 수 있다 |
| 축구 팀과 선수 이름, 등번호, 키, 능력치의 바탕 기록 | 2026-12-15 명단. 기존 시그니처 일레븐의 자료를 `data/eleven/league.json`으로 간추림. 바탕은 Fantasy Premier League 공개 자료, UEFA 챔피언스리그 선수 자료, Wikipedia(CC BY-SA 4.0), Wikidata(CC0). 한글 이름은 여러 한국어 매체 표기 대조 | 능력치는 게임 수치이고 공식 평점이 아니다. FPL·UEFA 자료는 자유 이용 조건이 확인되지 않았으니 공개 전에 확인한다. 리그·구단·선수와 제휴하지 않았다 |
| 축구 선수 나이 | 자료가 없어 지어낸 값 | 실제 나이가 아니다 |
| 제목 글꼴 Black Han Sans | The Black Han Sans Project Authors | SIL OFL 1.1, `assets/fonts/blackhansans-OFL.txt` |
| 그림, 소리, 아이콘 | 이 저장소에서 코드로 그리고 합성 | 외부 파일 없음 |
| playwright-core | npm, Apache-2.0 | 검사에만 쓰고 빌드에 들어가지 않는다 |

**실명 권리는 해결된 것이 아니다.** 사용자가 실명 유지를 결정했고(2026-12-22), 로고·사진·실존 인물의 얼굴은 쓰지 않는다. 공개하거나 돈을 벌기 전에 선수 이름과 초상, 구단 이름의 이용 권리를 따로 확인해야 한다. 바꿔야 하면 `data/five/league.json`과 `data/eleven/league.json`만 고치면 된다.

## 리뉴얼 추가 명단 및 자료

[RENEWAL-ROSTERS.md](RENEWAL-ROSTERS.md) 참고. 기존 로스터 데이터를 보존하며 전시 경기 모드에 복원했다.

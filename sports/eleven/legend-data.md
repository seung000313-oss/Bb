# 월드컵 올스타 명단 출처 및 재현
이 명단은 게임 편성입니다. FIFA 공식 역대 베스트 XI나 공식 능력치가 아닙니다.

- 1930–2022: Joshua C. Fjelstul, **The Fjelstul World Cup Database v1.2.0**, July 19, 2023, [원본 CSV 및 문서](https://github.com/jfjelstul/worldcup/tree/master/data-csv). [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)에 따라 이 파생 명단에도 같은 조건을 적용합니다. 수정 사항: 남자 본선만 선택, 참가/득점/수상/순위 자료 조인, 선발·후보 편성, 게임용 역할 추정.
- 1930–1966 선발 대조: [amynic/world_cup](https://github.com/amynic/world_cup), CC0, 정리된 경기·선수 출전표. 당시 데이터에는 포지션이 없는 경우가 많아 등록 포지션은 Fjelstul을 사용했습니다. 출전은 팀·이름의 보수적 일치로 확인한 하한치이며, 벤치 표기만으로 출전을 세지 않았습니다. 1958 펠레(4경기), 1966 에우제비우(6경기)는 선수명 별칭 때문에 누락되기 쉬워 FIFA의 명시 값을 별도로 사용합니다. 알 수 없는 선발수·분은 채우지 않습니다.
- 2026: [mominullptr/FIFA-World-Cup-2026-Dataset](https://github.com/mominullptr/FIFA-World-Cup-2026-Dataset/tree/main/data/csv), CC0, 104경기 및 7월 19일까지 정리한 선수 기록. [FIFA 대회 총결산](https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/overall-tournament-review-spain-argentina)과 [FIFA 개인상 발표](https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/award-winners)로 결승 및 개인상 교차 확인. FIFA 전체 1,248명 개별 통계와 원문을 모두 대조한 것은 아닙니다.
- 예외 선발: FIFA 공식 자료 또는 대회 수상 데이터에서 해당 대회 성과가 명확한 사례를 소수 보호합니다. (예: 1930 스타빌레, 1958 퐁텐·펠레, 1966 에우제비우, 1974 크루이프.) 개별 카드는 `editorialSource`로 근거를 남깁니다. 역사적 선수 포지션의 세부 역할을 확인할 수 없으면 `slot`은 4-3-3 안의 게임 배치 가정입니다. 당시의 포메이션을 재현한 것이 아닙니다.
- 일반 선발: 본선 선발·출전, 진출 단계, 포지션별 득점·도움, 수상으로 점수화합니다. 국가별 출전 기회 차이를 완화하기 위해 선수의 출전을 팀 경기수로도 나눕니다. 비슷한 기여에서는 같은 국가와 이전 대회 반복을 약하게 감점합니다. 각 에디션 동일 국가 최대 5명, 실제 본선 출전 확인 선수로만 편성하며 11명 선발 + 19명 후보(GK2/DF6/MF5/FW6)입니다. 과거 대회 도움과 분은 일괄 제공하지 않습니다.
- 신원: 역사 ID가 같은 선수는 여러 대회에서 동일 인물입니다. 2026 선수는 국가 코드 정규화와 고유한 정규화 이름으로 과거 ID를 일치시키며 확실한 별칭(스페인 Rodri)만 예외 처리했습니다. 애매하면 새 ID를 사용합니다. 현재 클럽을 국가대표 명단으로 유추하지 않습니다.

재현: 같은 폴더의 `raw/*.csv`를 `source-checksums.sha256`로 대조 후 `python generate.py`. 원본 CSV는 제품에 넣지 않고 파생 `world-cup.json`과 출처 문서를 함께 사용합니다. `verification.txt`에 대회별 검증 결과가 있습니다.

## 움직임·리그 구분 원본

- 크루이프 턴: [FIFA 1974년 네덜란드–스웨덴 공식 장면](https://www.fifa.com/en/tournaments/mens/worldcup/articles/johan-cruyff-turn-netherlands-1974)과 [FIFA 하이라이트 원본](https://www.fifa.com/es/watch/2u9lWGIHADMF7XJno7RNk7). 킥 페인트 뒤 디딤발 안쪽으로 공을 당기고 돌아섭니다.
- 마르세유 턴: [UEFA Futsal EURO 2016 프로그램 p.28](https://www.uefa.com/MultimediaFiles/Download/Publications/uefaorg/General/02/32/57/27/2325727_DOWNLOAD.pdf#page=28)의 룰렛 동작 기준을 참고했습니다. 양발 발바닥으로 이어 끌며 한 바퀴 돕니다.
- 영상이나 그림을 추출해 넣지 않았습니다. 게임 속 기술은 편성용 배정이며 공식 선수 능력치·기술 판정이 아닙니다.
- 잉글랜드는 [프리미어리그 공식 연혁](https://www.premierleague.com/en/history)상 1992년 출범 전의 잉글랜드 1부를 별도 표기합니다. 독일은 [분데스리가 공식 연혁](https://www.bundesliga.com/en/bundesliga/news/60-years-anniversary-fans-goals-stars-24240)상 1963년 출범 전의 기록을 분데스리가 출전으로 계산하지 않습니다.
# Signature Eleven league selections

- Scope: 4 competitions × 9 eras × 30 distinct players (11 starters ordered GK, LB, CB, CB, RB, DM, CM, AM, LW, ST, RW, then 19 reserves). A season belongs to the decade when it started. The 1990s England edition includes First Division and Premier League activity. German selections before 1950 and in the 1950s use German championship finals; the 1960s Bundesliga selection means seasons after the Bundesliga's 1963 launch.
- These are original Signature Eleven selections, not official league best teams or a statistically exhaustive ranking. A URL attached to every player verifies a real top-flight club or national-final-round appearance in the relevant era. No third-party photographs, prose, tables, or raw statistics are shipped.
- BDFutbol: [historical database](https://www.bdfutbol.com/en/), [attribution terms](https://www.bdfutbol.com/en/c/api3.html). Representative seasons across each decade, checked for top-flight appearances. Actual appearances, starts, minutes, broad position and club used privately; only roster and role selections shipped. Modern 4-3-3 role assignments are game design where the archive only identifies a broad position.
- England before 1960: Association of Football Statisticians match records, club archives, National Football Museum and targeted player records.
- Germany before 1960: [DFB Data Center](https://datencenter.dfb.de/) German championship final-round match lineups.
- The new key skill evidence is FIFA's account of Johan Cruyff’s 1974 Cruyff Turn and UEFA’s report on Zinédine Zidane’s roulette. No copyrighted source videos or images are shipped.
- Run python verify.py to verify structural integrity. When preparing release, include only league-rosters.json via game build and this attribution (or equivalent) in app documentation. Do not ship cached page mirrors or raw candidate rows.

### 대표 시즌별 검증 범위

```text
sha256 0efaece49e29112f5f3bd9646ff72ff7feb6bd35c9ee83ebdee2c7c759bf5c97 teams 36 players 1080 bytes 405370
eng-pre1950 30 clubs 8 seasons 1906-07, 1907-08, 1913-14, 1925-26, 1933-34, 1934-35, 1936-37, 1937-38, 1948-49
eng-1950 30 clubs 10 seasons 1950-51, 1954-55, 1955-56, 1957-58, 1959-60
eng-1960 30 clubs 7 seasons 1960/61, 1963/64
eng-1970 30 clubs 6 seasons 1971/72, 1974/75, 1978/79
eng-1980 30 clubs 5 seasons 1984/85, 1988/89
eng-1990 30 clubs 5 seasons 1994/95, 1998/99
eng-2000 30 clubs 5 seasons 2001/02
eng-2010 30 clubs 5 seasons 2011/12
eng-2020 30 clubs 5 seasons 2021/22
ita-pre1950 30 clubs 5 seasons 1935/36
ita-1950 30 clubs 7 seasons 1951/52, 1954/55
ita-1960 30 clubs 6 seasons 1961/62, 1964/65
ita-1970 30 clubs 8 seasons 1971/72, 1974/75
ita-1980 30 clubs 5 seasons 1984/85, 1988/89
ita-1990 30 clubs 6 seasons 1991/92, 1994/95
ita-2000 30 clubs 6 seasons 2001/02, 2004/05
ita-2010 30 clubs 6 seasons 2011/12, 2014/15
ita-2020 30 clubs 5 seasons 2021/22
esp-pre1950 30 clubs 10 seasons 1934/35, 1935/36, 1941/42, 1947/48, 1949/50
esp-1950 30 clubs 6 seasons 1953/54, 1956/57, 1958/59
esp-1960 30 clubs 8 seasons 1961/62, 1964/65, 1968/69
esp-1970 30 clubs 8 seasons 1971/72, 1974/75, 1978/79
esp-1980 30 clubs 7 seasons 1981/82, 1984/85, 1988/89
esp-1990 30 clubs 8 seasons 1991/92, 1994/95, 1998/99
esp-2000 30 clubs 9 seasons 2001/02, 2004/05, 2008/09
esp-2010 30 clubs 5 seasons 2011/12, 2014/15, 2018/19
esp-2020 30 clubs 6 seasons 2021/22, 2024/25, 2025/26
ger-pre1950 30 clubs 10 seasons DFB archive
ger-1950 30 clubs 12 seasons DFB archive
ger-1960 30 clubs 6 seasons 1963/64, 1966/67
ger-1970 30 clubs 6 seasons 1971/72, 1974/75
ger-1980 30 clubs 5 seasons 1981/82, 1984/85
ger-1990 30 clubs 3 seasons 1994/95, 1998/99
ger-2000 30 clubs 5 seasons 2001/02
ger-2010 30 clubs 5 seasons 2011/12
ger-2020 30 clubs 5 seasons 2021/22

```

# 파이브 시대별 올스타 데이터
- 1950년대·1960년대 통합, 1970년대, 1980년대, 1990년대, 2000년대, 2010년대 각각 10명(선발·후보 5포지션 × 2명), 총 60명. 기존 현대 30개 구단 파일에는 손대지 않았다. 시대별 팀 간 중복 선수 0; 현대 로스터의 현역 선수와 전성기 버전은 서로 다른 경기 팀에서 선택할 수 있는 전시구성이다.
- [NBA 공식 75주년 명단](https://www.nba.com/nba-75-anniversary-team)에서 55명, 그 외 [NBA 공식 연도별 All-NBA 팀](https://www.nba.com/news/history-all-nba-teams)에서 5명(Sidney Moncrief, Grant Hill, Yao Ming, Dwight Howard, Nikola Jokić)을 확인했다. 이 5명을 NBA75로 표시하지 않는다.
- 모든 선수의 NBA 공식 All-NBA 명단을 대조해 시대 배정의 근거가 되는 정확한 선정 시즌과 1·2·3팀 및 공식 포지션 대분류(G/F/C)를 개별 메타데이터에 기록했다. NBA All-NBA 페이지에서 Nate Archibald는 Tiny Archibald로 표기하여 동일인 별칭을 함께 저장했다. [NBA Legends 프로필 인덱스](https://www.nba.com/news/history-nba-legends), [NBA 2010s All-Decade](https://www.nba.com/all-decade-team-best-players-2010s)는 추가 공식 참고 자료다.
- 선발 5자리·후보 선수를 배치하기 위한 PG/SG/SF/PF/C는 역사상 공식 수상 포지션의 세부값이 아니라 게임용 대표 보직이다. All-NBA 공식 선정팀 원본을 그대로 복제한 것이 아니며 시대별 올스타 팀 자체도 게임 기획이다.
- 게임 내 나이·키·번호·8가지 플레이 스탯은 모두 표기한 추정치/게임 밸런스 값이다(일부 번호는 같은 팀 내 중복 방지용 전시 번호). 실제 전성기 기록이나 NBA 공식 평가로 해석하면 안 된다. 특히 NBA에 3점제가 없었던 시대 선수의 3점 스탯은 현대 규칙 플레이에 필요한 가상값이다. 해당 사실은 `data/five/legends.json`의 팀·선수별 메타데이터와 note에도 기록했다.
- 외부 선수 사진·팀 공식 로고·영상 파일 미사용. NBA 상표/선수 공식 연계 또는 상업적 사용 허가를 주장하지 않는다. 팀 색 조합은 개별 전시 팔레트.
- `node --test tests/five-legends.test.mjs` : 2/2 통과(팀/슬롯 수, 60명 중복 없음, 기존 현대 팀 30 유지, 열·값 범위, 출처 및 추정치 표시 검증). 원문 대조는 수동; 자동 테스트는 데이터 형식과 내부 증거 링크만 확인한다.

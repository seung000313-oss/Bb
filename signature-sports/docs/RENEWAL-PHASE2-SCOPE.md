# 2차 리뉴얼: 합격 조건
본판 배포 보류(2026-12-29 10:37 KST). 1차 검토본 cc08dbfd38 보존. 기존 본판 GitHub main 199e2c99b5f68bac13e665d3e5b9801370bdb4ac. 선수·저장·기존 콘텐츠 및 나인 유지.
## 2차 우선순위
- Five: 연속 풀코트 공수 전환, 득점·스틸·리바운드 이후 좌표 연속성, 양쪽 골대, 백코트, 비슈팅 파울·팀 보너스·자유투 실제 판정. 기존 반코트 승부처는 별도 호환.
- Eleven: 경고·퇴장, 교체 횟수/기회 및 세트피스, 어드밴티지. GK 반사신경·캐치·걷어내기·빌드업 별도 능력치로 선발 및 판정. 포지션 전용 GK 스탯은 기존 원본 필드 스탯과 분리하되 실측이 없는 값은 게임용 추정. 자기 박스에서 캐치/펀칭/손 배급이 가능하되 박스 바깥, 백패스, 홀드 규칙을 적용.
- 공통: 라이브 감독 전술 및 교체, 현재 경기 저장/복구, 선수 기록과 실제 시즌 상태의 연동. 모바일 가로·터치 우선. Nine 화면설정의 테마/렌더러/화질/FPS/기본값과 같이 주요 조작만 노출. 설명 최소화, 규칙·키 가이드는 설정에 보존.
- 그래픽: 고화질 실제 WebGL, 저·일반 호환, 선수별 체형 및 재질/동작 차별, 공 접촉·발 고정·동작 연결, 풀코트/GK 손 포즈 및 카메라.
- 검증: 실제 게임 진입점과 100경기씩, 동일 시드 전후 대조, 저장 왕복, 모바일/PC, 새 규칙의 강제 반례. 미완/미검증 별도. 실제 기기나 물리 GPU가 없으면 명시.
## 원본 기준 확인
- [NBA Rule 10](https://official.nba.com/rule-no-10-violations-and-penalties): 인바운드 및 백코트 8초 규칙 참고.
- [NBA Rule 12](https://official.nba.com/rule-no-12-fouls-and-penalties): 팀파울 보너스, 슈팅/비슈팅 파울과 샷클록 규칙 참고.
- [IFAB Law 12](https://www.theifab.com/laws/2025-26/fouls-and-misconduct/): GK 8초 초과 상대 코너킥, 손으로 제어 시 도전 방지, 백패스/재접촉 제한.
- [IFAB Law 3](https://www.theifab.com/laws/latest/the-players/): 최대 5명/3회 교체, 하프타임 제외, 최소 인원.
- [NBA Finals Film Study Game 5](https://www.nba.com/news/finals-film-study-thunder-pacers-game-5): 공수 전환의 트레일러 및 수비 미정렬, 레인 분리와 높은 스크린. 본문 분석 참고, 영상 프레임 직접 검증과 구분.
- [UEFA GK Performance Insights](https://www.uefa.com/uefachampionsleague/news/02a4-20613d6ced6c-05ab6c30bf3f-1000--champions-league-performance-insights-why-goalkeepers-can/): 다이빙 전 팔과 발 추진, 굴절 대응, 높은 라인 뒤 위치. 본문 분석 참고.
- 최신 Nine 원본 index.html의 n9GraphicsRows/viewModal 확인: 저화질/일반화질/고화질, 30/60/120 목표 FPS, 가로/3D, HUD·기록 항목별 설정, 기본값 및 닫기.
- [UEFA 2026.05.24 Raya vs Safonov](https://www.uefa.com/uefachampionsleague/video/saves/02a5-20a981bedc58-b7ac1e5b611e-1000--great-saves-david-raya-vs-matvei-safonov/) 실제 무음 재생 화면의 일부 연속 프레임 관찰: Raya의 양발 넓힌 준비자세, 무릎 굽힘/전경사, 낮은 세이브 후 측면 착지. Safonov의 크로스 진행 시 골문 근처 위치 조정 및 가까운 공격에 낮은 몸 던지기. 그래픽 담당자에게 준비→한 발 추진→손 접촉→착지→회복의 관찰 근거 전달. 전체 경기 시청·정밀 모션캡처 아님.
- FIBA 2025 France–Slovenia [공식 전체 경기 페이지](https://www.fiba.basketball/en/events/fiba-eurobasket-2025/games/122983-FRA-SLO)에서 원본 풀경기 플레이어 열기를 시도했으나 YouTube 쿠키 동의가 필요해 재생하지 않음. 2025 NBA 공식 Film Study 본문은 적용했으나 NBA 경기 영상 프레임 직접 관찰은 아직 미검증.

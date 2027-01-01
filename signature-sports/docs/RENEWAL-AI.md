# 파이브·일레븐 전술 AI 리뉴얼
기준: Bb main 199e2c99b5f68bac13e665d3e5b9801370bdb4ac / canonical signature-sports.
외부 SDK·영상 파일 다운로드·새 과금 도구 없음. 모든 새 판단은 기존 엔진의 목표 좌표/입력 값으로 연결하며 경기의 난수, 공 궤적·판정, 저장 규칙은 엔진이 맡는다. 전술 임시 데이터는 경기별 WeakMap에 한정되어 저장 자료 구조에 추가되지 않는다.

## 실제 경기 자료 → 구현
직접 열람 가능한 공식 전술 분석 **본문**에서 다음 원리를 추출했다. 원본 페이지의 영상 프레임/관절 데이터를 직접 측정한 것은 아니며 전문 경기 영상을 시청했다는 뜻이 아니다. 외부 영상·이미지·코드 재배포 없음.

| 자료 (공식) | 게임 영향 |
| --- | --- |
| [NBA Utah Jazz, Isaiah Collier 분석](https://www.nba.com/jazz/news/utah-jazz-film-study-isaiah-collier-shows-growth-in-year-two) — Indiana Pacers 상대 22어시스트·Lauri Markkanen과 2인 전술 사례 | 드라이브 중 도움수비 끌기, 핸들러와 스크리너 두 명의 연계, 롤 패스에 연결 |
| [NBA Denver Nuggets Film Friday 5](https://www.nba.com/nuggets/news/film-friday-vol-5-aaron-gordon-julian-strawthers-attention-to-detail-and-peyton-watsons-development) — Atlanta, Chicago 경기 사례 | 약한 쪽 도움·롤맨 태그와 도움수비의 비어 있는 선수를 커버 |
| [NBA 2022 Playoffs 전술 분석](https://www.nba.com/news/film-study-key-plays-actions-2022-playoffs) | 정지 스크린에서 롤, 빈 코너 유지 및 회전 수비 |
| [Premier League counter-pressing](https://www.premierleague.com/en/news/4244321) | 전환 후 가까운 한 명 압박, 두 번째 선수 커버, 나머지 역할 복귀 |
| [UEFA Champions League Bayern dual defending](https://www.uefa.com/uefachampionsleague/news/02ab-220189bca3ab-3e4f8ea9d65d-1000--champions-league-performance-insights-bayern-s-dual-defendin/) — Bayern vs Atleti 사례 | 압박 가능 거리와 위험도에 따라 전방 압박/수비 블록, 중앙 패스 차단, 커버 |
| [FIFA Qatar 2022 Number 9 분석](https://www.fifatrainingcentre.com/en/fwc2022/technical-and-tactical-analysis/the-role-of-the-number-9--more-goals-yet-fewer-attempts.php) — Giroud vs Poland, Kane/Sterling vs Iran | 한 번에 한 침투자, 수비 라인·공 위치에 맞춰 오프사이드 전 안전 여유, 패스 이후 선점 경쟁 |
| [FIFA movement to attack the space in behind](https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/sessions/movement-to-attack-the-space-in-behind.php) | 오프더볼 침투 타이밍, 빈 공간·지원 각 확보 |
| [FIFA goalkeeper positioning transitions](https://www.fifatrainingcentre.com/en/game/individual-qualities/goalkeeping/goalkeeper-positioning-in-transition-from-attack-to-defence.php) | 일반 골키퍼 각 좁히기·먼 세컨드볼 복귀, 가까운 루즈볼은 실제 선점 시간으로 판단 |
| [LALIGA Business School, football strategy](https://business-school.laliga.com/en/news/what-is-sports-strategy-in-football-s) | 압박·블록·공격 전환 구성 참고. 구체적인 라리가 경기 영상은 이번 확인 범위 밖 |

## 기능 연결
- Five `core/five/tactics.mjs`: 일반 경기 공격권의 상태에 따라 볼 스크린(접근 → 정지 → 롤 → 재배치), 컷인, 강한 핸들러의 아이솔레이션, 속공의 양쪽 진행 레인 선택. 정지하고 실제 접촉한 스크리너가 있을 때만 볼 수비수 목표 속도 감소. 도움/태그/커버는 동일 수비수가 두 역할을 맡지 않도록 별도 선택. 속공은 기존 반코트 엔진에서 공 전환 후 초기 배치를 수정하며 풀코트 이동을 재현하지 않는다. 승부처의 기존 scripted target은 보존한다.
- Five `core/five/bot.mjs`: 전술 경로와 롤 패스, 거리/능력/수비간격에 맞는 개인기·레이업/덩크/점퍼 선택. physics의 새 입력 필드 사용. 사용자 측 직접 조작엔 강제 경로를 부여하지 않는다.
- Eleven `core/eleven/tactics.mjs`: CB/수비형 MF의 잔류, FB 오버래핑, CM 언더랩·지원 삼각형, 윙어 폭, 시차를 둔 침투·공간 경쟁, 중앙 수비라인/맨마킹과 근처 압박·커버·복귀, 골키퍼 골문 복귀와 선점 가능한 공만 출격. 4-3-3 현재 엔진 슬롯 기반.
- Eleven `core/eleven/ai.mjs`, `bot.mjs`: 실제 물리 엔진 `plan`·`decide` 경로에 연결. 패스 예상 성공률, 전진·전환·공간·수신자 침투를 합산. 세트피스는 패스/크로스/허용되는 슛만 선택하며 6초 사용자 무입력 후 자동으로 재개하는 physics 경로에서도 드리블로 교착하지 않는다.
- `tests/renewal-tactics.test.mjs`: 실제 `createPlay/open/step`, `createMatch/place/step/plan/decide` 호출을 포함한 회귀·전술 테스트.

## 검증 (중간 통합, 12-seed 표본)
- 전술 테스트 8개. 통합 중 기존 경기/승부처 테스트 33개 + 이전 전술 테스트 7개가 한 번에 모두 통과했다. 이후 물리의 간접 프리킥 규칙 도입으로 구형 직접 프리킥 테스트의 direct:true fixture 보정이 필요했다(physics 담당자에게 전달).
- 12개 Five 일반 경기(1분 쿼터, normal 봇/normal 상대): 우리 10.08 대 상대10.00, possession당 득점 .938/.909, 우리 기준 턴오버 .15, 평균 possession 시간 10.3s.
- 12개 Eleven 일반 CPU 경기(180초씩 2개 하프): 경기당 골 3.00, 슛 10.42, 유효 5.33, 패스 137.92, 성공률 85.4%, 코너 1.33, 오프사이드 .08. 압축 시간과 단순 엔진 조건의 값이며 정규 경기 90분 기록과 직접 비교하지 않는다.
- 이 표본은 임시 통합 상태에서 수행했다. 최종 100경기, 실제 PC·모바일 프레임과 그래픽·저장 전체 검증은 통합 QA에서 별도로 수행해야 한다. 경기 압축 시간과 반코트 제약은 나인 수준의 볼륨 달성으로 볼 수 없다.

## 통합 후 추가 영상 근거 및 적용 (2026-12-29)
- [UEFA Tactical insights: Arsenal's runs in behind](https://www.uefa.com/uefachampionsleague/history/video/02a5-20996e989179-2d6b4b717dcc-1000--tactical-insights-arsenal-s-runs-in-behind/): 통합 담당자가 공식 Arsenal–Atlético 클립의 재생 중 연속 일부 프레임을 확인했다. 하이라이트 수비 라인은 하프라인 부근에서 재배치되었고, 공이 열리기 전 폭을 유지한 뒤 중앙에서 굽어 들어가는 주자와 반대쪽 주자가 서로 다른 레인으로 들어가고 후방에 지원 선수가 남는 장면을 확인했다. 전체 경기 시청이나 정확한 영상 모션캡처·거리 계측은 아니다.
- 이 장면을 바탕으로 높은 수비 라인(공격 방향 잔여 깊이≥27m), 공을 가진 선수의 근처 압박 낮음, 미드필더 지원 및 공 뒤에 2명 이상 잔류, 중앙과 반대편 측면 주자 모두 온사이드일 때만 한 명씩 별도의 레인으로 침투한다. 추가 주자의 목표는 주침투자보다 깊고 폭도 넓게 잡으며, 동시에 풀백의 추가 오버랩을 억제한다. 조건 실패 시 한 주자로 복귀한다.
- NBA 공식 영상은 재생 시 DRM_NO_KEY_SYSTEM으로 실재생되지 않아 본문 분석만 적용했다.
- 5분 하프 등 장시간 경기 모드(`s.longBuild>0`)는 압박이 적을 때 중거리에서 안정적인 재순환 패스를 선호하고, 불필요한 장거리 슛·무리한 크로스/드리블을 줄인다. 높은 성공 기대값의 슛은 유지한다. 장시간 수비 블록을 좁히고 후방 깊이와 미드필더 간격을 조정한다. 2·3분 하프에는 이 별도 장시간 계수의 변경이 없다. 시뮬 결과는 통합 검증에서 확인한다.
- 신규 전술 10개 테스트 통과: 두 주자 레인 및 오프사이드 여유, 압박/잔류 실패 시 두 번째 침투 억제, 장시간 경기에서 애매한 슛을 보류하되 높은 기대값 슛은 유지.

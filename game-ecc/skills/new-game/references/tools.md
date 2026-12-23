# 도구 고르기

## 엔진

| 조건 | 고를 것 |
|---|---|
| 링크로 바로 하는 2D, 한 화면 중심 | 출발 코드 그대로(Canvas) |
| 스프라이트·타일맵·충돌이 많은 2D 웹 | Phaser |
| 웹 3D | Three.js |
| 앱 스토어·Steam 출시, 큰 3D, 콘솔 | Godot 또는 Unity |

엔진을 섞지 않는다. 나중에 3D로 바꿀 가능성이 있으면 `core/`가 화면을 모르게 유지하고 `app/render`만 바꾼다. 시그니처 나인 PC판은 경기 상태를 그대로 두고 3D 화면을 붙여 하루 안에 합쳤다(`86a894b`~`88a220b`).

## 전문 도구와 이 과정의 대체물

| 분야 | 현업에서 쓰는 도구 | 처음에 쓸 것 | 바꿀 때 |
|---|---|---|---|
| 기획 문서 | Notion, Confluence | `docs/GAME.md` | 여러 사람이 동시에 고칠 때 |
| 작업 관리 | Jira, Linear | `docs/PROGRESS.md` | 맡은 사람이 둘 이상일 때 |
| 화면 시안 | Figma | 브라우저 사진 비교 | 디자이너가 있을 때 |
| 재화 설계 | Machinations, 스프레드시트 | `tools/sim.mjs` | 재화가 네 종류를 넘을 때 |
| 2D 그림 | Aseprite, Spine | 코드로 그린 도형, SVG | 인물 동작이 핵심일 때 |
| 3D | Blender, Mixamo | 단순 도형 | 세로 조각이 재미있다고 확인된 뒤 |
| 맵 | Tiled, LDtk | JSON | 맵을 세 장 넘게 만들 때 |
| 소리 | FMOD, Wwise | Web Audio | 상황에 따라 음악이 바뀔 때 |
| 버전 관리 | Git LFS, Perforce | Git | 그림·모델 파일이 커질 때 |
| 자동 검사 | 엔진 테스트 러너, CI | `npm run gate` | 처음부터 CI에 연결 |
| 플레이 분석 | GameAnalytics, Firebase | 사람이 지켜보기 | 공개 후. 수집 항목을 먼저 알린다 |

유료 도구와 새 계정은 사용자에게 묻고 쓴다. 외부 그림, 소리, 모델은 이용 조건과 출처를 `docs/CREDITS.md`에 적은 것만 넣는다.

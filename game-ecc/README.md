# game-ecc: 게임 제작용 ECC

한 줄 아이디어를 일곱 관문에 통과시켜 게임으로 만드는 Claude Code 플러그인이다. [ECC(Everything Claude Code)](https://github.com/affaan-m/ECC)의 스킬·에이전트·훅·규칙 구조를 게임 제작에 맞게 줄였다. 규칙은 시그니처 나인 커밋 397개에서 가져왔다.

## 쓰는 법

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/seung000313-oss/Bb.git
git -C Bb sparse-checkout set game-ecc
claude --plugin-dir Bb/game-ecc
```

```
/game-ecc:new-game 한 손으로 하는 1분짜리 양궁 대전 게임
```

처음에 최대 4개를 묻고, 그 뒤로는 관문 6까지 이어서 진행한다. 중단되면 게임 폴더에서 `/game-ecc:new-game 이어서`를 입력한다.

## 과정

| 관문 | 결과물 | 판정 |
|---|---|---|
| 0 기획 | 기둥, 핵심 반복, 상태표, 숫자로 된 목표 | 자동(빈칸) |
| 1 규칙 | 화면 없는 규칙과 테스트 | 자동 |
| 2 세로 조각 | 출시 품질의 한 바퀴 | 자동 플레이 + 사진 검수 |
| 3 밸런스 | 목표 안에 든 승률과 확률 | 자동 시뮬레이션 |
| 4 콘텐츠 | 데이터로 늘린 분량 | 기록 |
| 5 깨뜨리기 | 연타·저장·통신 시험 | 기록 |
| 6 출시 | 권리·보안·실제 기기 | 기록 |

`npm run gate -- <번호>`가 0번부터 그 번호까지 검사한다. 기록으로 판정하는 관문은 도구가 사실 여부를 알 수 없으므로 근거를 함께 적는다.

## 구성

| 위치 | 내용 |
|---|---|
| `skills/new-game` | 전체 과정. [커밋에서 옮긴 규칙](skills/new-game/references/lessons.md), [기획 방법](skills/new-game/references/design.md), [완성 기준](skills/new-game/references/quality-bar.md), [도구 고르기](skills/new-game/references/tools.md) |
| `skills/balance` `skills/verify` `skills/retro` | 밸런스, 출시 판정, 커밋 회고 |
| `agents/` | 기획 비판, QA. 만든 맥락을 모르는 상태에서 검토 |
| `hooks/` | 파일을 고칠 때 구조 규칙 검사. `game.config.json`이 있는 프로젝트에서만 동작 |
| `scripts/` | 새 게임 만들기, 커밋 재작업 분석 |
| `starter/` | 끝까지 할 수 있는 승부차기 예제. 테스트, 시뮬레이션, 브라우저 검사, 오프라인 빌드 포함 |

Node.js 22 이상이 필요하다. 브라우저 검사에는 Playwright가 필요하다.

## 한계

- 한 번에 만드는 목표는 완성도 높은 모드 하나다. 시그니처 나인 전체 분량은 모드를 더해 가며 채운다.
- 재미와 실제 기기의 느낌은 사람이 확인해야 한다.
- 봇의 실력 값은 추정이다. 사람의 플레이 기록으로 맞춰야 한다.

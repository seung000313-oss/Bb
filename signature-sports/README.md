# 시그니처 스포츠

나인, 일레븐, 파이브로 들어가는 첫 화면이면서 일레븐과 파이브 자체다. 나인은 이 저장소의 첫 주소에 따로 있다.

| 주소 | 내용 | 고치는 곳 |
|---|---|---|
| `/Bb/` | 시그니처 나인 | 저장소 맨 위 폴더 |
| `/Bb/sports/` | 시그니처 스포츠(일레븐, 파이브) | `signature-sports/` |
| `/Bb/sports/eleven/`, `/Bb/sports/five/` | 이전 버전. 옛 기록 때문에 남겨 둔다 | 고치지 않는다 |

`signature-sports/`에서 고친 뒤 `npm run release`로 `sports/`를 다시 만들고 둘을 함께 커밋한다. 둘이 다르면 GitHub 자동 검사(`test:sports`)가 실패한다. `main`에 합치면 1~2분 뒤 공개 주소에 반영된다.

| 명령 | 하는 일 |
|---|---|
| `npm start` | 로컬 실행 |
| `npm run phone` | 같은 와이파이의 휴대폰에서 열기(끝낼 때 Ctrl+C) |
| `npm test` | 규칙과 저장 검사 |
| `npm run sim` | 자동 플레이로 밸런스 측정 |
| `npm run smoke` | 빌드 후 브라우저로 끝까지 플레이(이 컴퓨터의 Chrome 또는 Edge 사용)과 깨뜨리기 검사 |
| `npm run gate -- 3` | 관문 0~3 판정 |

- `core/` 규칙. 화면, 시계, 저장소를 쓰지 않는다. `data/` 숫자와 콘텐츠. `app/` 화면, 소리, 저장.
- `dist/`와 `sports/`의 새 게임 파일은 직접 고치지 않는다.
- 주소에 `?seed=7`을 붙이면 같은 상대 난수로 재현한다.

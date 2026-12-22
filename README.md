# 시그니처 스포츠

| 명령 | 하는 일 |
|---|---|
| `npm start` | 로컬 실행 |
| `npm run phone` | 같은 와이파이의 휴대폰에서 열기(끝낼 때 Ctrl+C) |
| `npm test` | 규칙과 저장 검사 |
| `npm run sim` | 자동 플레이로 밸런스 측정 |
| `npm run smoke` | 빌드 후 브라우저로 끝까지 플레이(이 컴퓨터의 Chrome 또는 Edge 사용)과 깨뜨리기 검사 |
| `npm run gate -- 3` | 관문 0~3 판정 |

- `core/` 규칙. 화면, 시계, 저장소를 쓰지 않는다. `data/` 숫자와 콘텐츠. `app/` 화면, 소리, 저장.
- 배포는 `npm run build` 후 `dist/`를 올린다. `dist/`는 직접 고치지 않는다.
- 주소에 `?seed=7`을 붙이면 같은 상대 난수로 재현한다.

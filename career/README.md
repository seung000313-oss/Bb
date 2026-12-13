# 선수 키우기(career) 구조

실명판·배포판 어디에도 붙일 수 있게 로직·데이터·어댑터·화면을 나눈다. 진행 상황은 `Prompt/선수키우기 인계.md`의 '진행 기록'을 본다.

| 폴더 | 내용 | 규칙 |
|---|---|---|
| `core/` | 순수 로직: `rng` 시드 난수, `create` 선수 생성, `growth` 성장, `league` 일정·순위표·빠른 시뮬·가을야구, `events` 이벤트, `records` 시즌 결산, `skills` 기술 선택, `save` 저장값 검증 | DOM·선수 실명·구단명·구장명을 참조하지 않는다. 밸런스 숫자는 인자로 받은 `tuning`에서만 읽는다. |
| `data/` | `tuning.json`(밸런스 상수 한곳), `events.json`(이벤트 표), `skills.json`(기술 카탈로그, 2단계) | 이벤트 문구에 구단명·선수명을 쓰지 않는다. |
| `adapters/` | 리그 데이터·경기 엔진을 core에 넘기는 어댑터. `alias.js`(가명 리그) 먼저, `real.js`(실명판)는 나중 | 아래 인터페이스만 구현한다. |
| `ui/` | 시작·홈·순위표·이벤트 카드·기록실 화면(3단계) | 구단명·선수명은 어댑터에서 받는다. |

각 core 파일은 Node(`require`)와 브라우저(`window.CareerCore.<이름>`) 양쪽에서 쓸 수 있다. 서로 `require`하지 않으므로 순서 상관없이 넣으면 된다.

## CareerAdapter 인터페이스

```js
CareerAdapter = {
  teams(),                    // → [{ id, name, short, color }]  (화면 표시용 이름은 여기서만 나온다)
  roster(teamId),             // → 해당 구단 선수 목록(엔진 형식)
  strength(teamId),           // → { bat, pit }  league.quickSim에 넘길 팀 전력
  simGame(home, away, ctx),   // → { hs, as, line? }  내 선수가 나오는 경기(엔진 사용 가능)
  playMoment(ctx),            // → Promise<결과 키>  플레이 이벤트 한 상황(events.json의 outcomes 키)
  skillLabel(id),             // → 기술 표시 이름(alias/real 라벨 선택)
  storageKey                  // localStorage 키(어댑터별로 분리)
}
```

## 검사

```sh
node --test tools/career-core.test.cjs   # 단위 검사
node tools/test-career-clean.cjs         # core·ui·alias 산출물 실명 0건 검사
```

# 선수 키우기(career) 구조

실명판·배포판 어디에도 붙일 수 있게 로직·데이터·어댑터·화면을 나눈다. 진행 상황은 `Prompt/선수키우기 인계.md`의 '진행 기록'을 본다.

| 폴더 | 내용 | 규칙 |
|---|---|---|
| `core/` | 순수 로직: `rng` 시드 난수, `create` 선수 생성, `growth` 성장, `league` 일정·순위표·빠른 시뮬·가을야구, `events` 이벤트, `records` 시즌 결산, `skills` 고유 기술 랜덤 획득·표시 이름, `save` 저장값 검증 | DOM·선수 실명·구단명·구장명을 참조하지 않는다. 밸런스 숫자는 인자로 받은 `tuning`에서만 읽는다. |
| `data/` | `tuning.json`(밸런스 상수 한곳), `events.json`(이벤트 표), `skills.json`(고유 기술 카탈로그: 효과·툴팁·적합 조건, 이름 없음), `alias-league.json`(가명 10구단·선수, `tools/make_alias_db.py`가 생성) | 이벤트 문구에 구단명·선수명을 쓰지 않는다. 고유 기술에는 이름을 두지 않고 화면에는 '[선수명] 고유 기술'로만 보인다. |
| `adapters/` | 리그 데이터·경기 엔진을 core에 넘기는 어댑터. `alias.js`(가명 리그), `real.js`(본게임 실명판: 가명 어댑터를 감싸 실명 리그 데이터를 받고 저장 키 `dny-career:career`, 영구 결번 목록은 비움) | 아래 인터페이스만 구현한다. 엔진은 `create({ engine })`로 넘긴다. |
| `engine/` | `sim.js`: 실명판 엔진 함수(타구 판정 `bipJudge`·기록 계산 `bVals`/`pVals`/`lgOf`)에 투구·스윙·주자 진루·경기 진행을 이어 붙인다. 내 선수 팀 경기·이벤트 상황·시즌 성적(wRC+·WAR·ERA+) | 실명판 코드를 복사하지 않는다. 빌드 때 `tools/alias_engine.py`가 index.html에서 이름으로 꺼내 `real`로 넘긴다(주석 삭제, 한글이 남으면 빌드 실패). 특성 코드·구장 목록은 가져오지 않는다. 숫자는 `tuning.engine`. |
| `ui/` | `flow.js`: 진행 흐름(선수 생성 → 정규시즌·이벤트 → 가을야구 → 결산·성장·고유 기술 → 다음 시즌, 저장·복원 검증). `app.js`: 시작·홈·순위표·이벤트 카드·기록실·시즌 결산(고유 기술 안내 카드) 화면. 본게임 전용: `real-art.js`(노멀카드 도트 얼굴 부위 9개, 이벤트마다 핵심 소품 1~2개만 그린 장면), `real-play.js`(직접 플레이를 본게임 경기 화면에서 상황을 맞춰 진행하고 결과 키를 돌려줌) | 구단명·선수명은 어댑터에서 받는다. 화면 글자는 textContent로만 넣는다. 기술은 '[선수명] 고유 기술' + 툴팁만. |

각 core 파일은 Node(`require`)와 브라우저(`window.CareerCore.<이름>`) 양쪽에서 쓸 수 있다. 서로 `require`하지 않으므로 순서 상관없이 넣으면 된다.

## CareerAdapter 인터페이스

```js
CareerAdapter = {
  teams(),                    // → [{ id, name, short, color }]  (화면 표시용 이름은 여기서만 나온다)
  roster(teamId),             // → 해당 구단 선수 목록(엔진 형식)
  strength(teamId),           // → { bat, pit }  league.quickSim에 넘길 팀 전력
  simGame(home, away, ctx),   // → { hs, as, me? }  내 선수 팀 경기는 엔진이 끝까지, 나머지는 quickSim
  playMoment(ctx),            // → Promise<결과 키>  플레이 이벤트 한 상황(events.json의 outcomes 키)
  newSeason(), seasonLine(role), seasonState(), restoreSeason(obj),  // 엔진 시즌 누적·결산 성적·중간 저장
  skillLabel(id, ownerName),  // → '[선수명] 고유 기술'(기술 이름은 두지 않는다)
  skillTooltip(id), skillCatalog(), effectiveStats(player),
  storageKey                  // localStorage 키(어댑터별로 분리)
}
```

## 배포판(alias) 빌드

```sh
python3 tools/make_alias_db.py          # career/data/alias-league.json 다시 만들기(시드 고정, 대응표는 남기지 않음)
python3 tools/build_alias_release.py    # alias/index.html·sw.js·manifest 만들기(v1.2, 캐시 sig-alias-v1.2, 저장 키 sig-alias:career). 실명 단어가 섞이면 빌드 실패
python3 tools/alias_engine.py           # 빌드가 실명판에서 가져오는 엔진 코드를 표준 출력으로 보기
```

## 검사

```sh
node --test tools/career-core.test.cjs   # 단위 검사
node --test tools/career-alias.test.cjs  # 기술 카탈로그·가명 리그·어댑터·배포판 빌드
node --test tools/career-ui.test.cjs     # 엔진 가져오기·경기 엔진·진행 흐름·저장 검증·배포판 화면 흐름(간이 DOM)
node tools/test-career-clean.cjs         # core·adapters·engine·ui·가명 리그·alias 산출물 실명 0건 검사
```

## 본게임(실명판) 묶음

```sh
python3 tools/build_career_real.py          # assets/career.js 만들기(core·engine·adapters·ui를 한 파일로, 본게임 엔진은 index.html에서 꺼냄)
python3 tools/build_career_real.py --check  # 묶음이 소스와 같은지 확인
node --test tools/career-real.test.cjs      # 연결·리그 데이터·화면·진행·얼굴·장면·직접 플레이 검사
```

본게임 시작 화면의 세 번째 버튼 '선수키우기 모드'가 `CareerReal.open()`으로 Shadow DOM 화면을 연다. 공용 소스(app.js·create.js)는 고치지 않고 묶음에서만 얼굴 부위 목록과 직접 플레이 옵션을 바꾼다. 가명판(alias/)에는 들어가지 않는다.

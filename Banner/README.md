# Banner 폴더

게임 가챠 배너 데이터. 배너 하나가 `Banner/<배너ID>/` 폴더 하나다.

| 파일 | 내용 |
|---|---|
| `index.json` | 배너 목록·순서(위→아래)·상태(`live: true` 올림 / `false` 내림·대기) |
| `<ID>/card.jpg` | 스페셜 카드 이미지. `node tools/make_card_art.mjs <ID>`가 게임 3D 선수로 그린다 |
| `art.json` | 카드 그림 설정(배경·유니폼 구단·자세·보는 각도·구단 표시 글자) |
| `<ID>/spec.json` | 구성 조건 |
| `<ID>/banner.json` | 실제 상자 구성(`tools/make_banner.py`가 생성) |

- 선수 사진과 구단 로고는 저장소에 넣지 않는다. 카드에는 게임 3D 선수와 구단 색 표시만 쓴다. 이미지 생성 AI로 실제 선수를 닮게 그린 그림도 넣지 않는다.
- 새 스페셜 카드 그림: `banner.json`과 스튜디오 자료를 만든 뒤 `art.json`에 카드 이름으로 한 줄을 더하고 `node tools/make_card_art.mjs <ID>`를 실행한다(`signature-sports`에서 `npm install`한 뒤, 설치된 Chrome 사용).
- 만들기: [Prompt/배너 제작 프롬프트.md](<../Prompt/배너 제작 프롬프트.md>)
- 올리기·내리기(원터치): [Actions → 배너 올리기·내리기](https://github.com/seung000313-oss/Bb/actions/workflows/banner.yml) → Run workflow → 배너·할 일 선택

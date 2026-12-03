# Banner 폴더

게임 가챠 배너 데이터. 배너 하나가 `Banner/<배너ID>/` 폴더 하나다.

| 파일 | 내용 |
|---|---|
| `index.json` | 배너 목록·순서(위→아래)·상태(`live: true` 올림 / `false` 내림·대기) |
| `<ID>/card.jpg` | 스페셜 카드 이미지 |
| `<ID>/spec.json` | 구성 조건 |
| `<ID>/banner.json` | 실제 상자 구성(`tools/make_banner.py`가 생성) |

- 만들기: [Prompt/배너 제작 프롬프트.md](<../Prompt/배너 제작 프롬프트.md>)
- 올리기·내리기(원터치): [Actions → 배너 올리기·내리기](https://github.com/seung000313-oss/Bb/actions/workflows/banner.yml) → Run workflow → 배너·할 일 선택

# Prompt 폴더

시그니처 나인 제작에 쓰는 프롬프트 모음.

| 파일 | 용도 | 보내는 곳 |
|---|---|---|
| [데이터 보안 프롬프트](<데이터 보안 프롬프트.md>) | 사용자 데이터·Firebase 권한·키·계정 전환·검증 지침 | GitHub Copilot / Codex / Claude Code |
| [카드·배너 스튜디오](https://seung000313-oss.github.io/Bb/studio/) (`studio/`) | 사진+정보 → 스페셜 카드 즉시 제작, 배너 spec.json·등록 문장 | 브라우저(휴대폰 가능) → 자비스 |
| [배너 제작 프롬프트](<배너 제작 프롬프트.md>) | 배너 입력 양식 → 카드 이미지 → 배너 등록 → 원터치 올리기·내리기(단계별) | 단계마다 이미지 생성 AI / Claude Code / GitHub Actions |
| [스페셜 카드 생성 프롬프트](<스페셜 카드 생성 프롬프트.md>) | 스페셜 카드 이미지 1장(구자욱 카드 기준, efhub 디자인 A~D) | 이미지 생성 AI |
| [스탠다드 카드 생성 프롬프트](<스탠다드 카드 생성 프롬프트.md>) | 일반 카드 사진 칸에 넣을 얼굴 사진(솔롬바 카드 기준) | 이미지 생성 AI |

- 배너 데이터는 `Banner/`, 올리기·내리기는 [Actions → 배너 올리기·내리기](https://github.com/seung000313-oss/Bb/actions/workflows/banner.yml).
- 특성·배너를 바꾼 뒤에는 `python3 tools/build_studio_data.py`로 스튜디오 데이터를 갱신한다.
- 프롬프트를 고치면 claude.ai 프로젝트 '야구 게임'의 같은 이름 문서도 함께 맞춘다.

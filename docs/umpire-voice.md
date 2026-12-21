# 시그니처 나인 심판 콜

스트라이크·볼·파울·아웃·삼진·홈런 6개 음원을 오프라인 합성해 번들에 포함한다. 실제 심판의 방송이나 녹음은 사용하지 않았다. 짧은 영어 야구 콜(Strike, Ball, Foul, Out, Strike Out, Home Run)을 사용하며 배너 문구는 바꾸지 않는다.

- 합성: Piper 1.5.0, [joe (en_US, medium) 모델 카드](https://huggingface.co/rhasspy/piper-voices/blob/0ca208a/en/en_US/joe/medium/MODEL_CARD), CC0 음성 데이터. 모델과 실행 파일은 게임에 포함하지 않는다.
- 편집: 짧은 발음, 저역과 명료도 보강, 약한 경기장 반사음과 리미터. 24 kHz 모노 MP3.
- 재생: 일반 효과음과 별도 심판 버스에서 기존 전체 소리·음량·심판 설정을 따름. 백그라운드와 중복 콜은 끊는다.

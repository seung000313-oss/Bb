# 시그니처 나인 - 2026 실측 구종·구속 변경 근거

실측 통계와 원자료 라이선스를 구분합니다. MLB와 KBO 확인 자료만 기존 DB에 덧붙였으며, 확인되지 않은 NPB 구종·구속은 그대로입니다. ID, 이름, 구단, 능력치, 특성, 세이브 및 원격 서비스 설정은 변경하지 않았습니다.

- MLB: Yasunori Morishima, [MLB Pitcher Arsenal 2020–2026](https://www.kaggle.com/datasets/yasunorim/mlb-pitcher-arsenal-2020-2025), 포심이 확인된 경우 해당 평균 구속, 미달 시 주 구종 평균만 사용. 제공 페이지에는 CC0로 표시됩니다. 원 MLB 데이터에 대한 별도의 재배포 허가는 주장하지 않습니다.
- Contains information from the [Chadwick Baseball Bureau Register](https://github.com/chadwickbureau/register), made available under the [ODC Attribution License](https://opendatacommons.org/licenses/by/1-0/).
- The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at [www.retrosheet.org](https://www.retrosheet.org/).
- KBO: slothman3878, [KBO Play-by-Play v0](https://huggingface.co/datasets/slothman3878/kbo_playbyplay), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 투구별 자료를 정규시즌·선수·구종별로 선별·재집계한 다음 km/h로 반올림했습니다.
- 구장: [Baseball Savant 2026 펜스 거리·높이](https://baseballsavant.mlb.com/leaderboard/statcast-park-factors?type=dimensions&year=2026). 출처별 표기와 환산, 외야 시각 근사의 제한은 [MLB](./park-architecture-mlb.md)와 [NPB](./NPB-visual-sources.md)를 참조하세요.

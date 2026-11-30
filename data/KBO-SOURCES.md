# KBO 시즌 카드 자료

| 항목 | 근거 |
|---|---|
| 시즌별 소속·선수 ID·타율·홈런·평균자책점·투타 | Netsong, [KBO Player Stats 1982–2026](https://www.kaggle.com/datasets/netsong/kbo-player-stats-19822025). KBO 선수별 기록을 정리한 자료. |
| 역대 준우승팀 | KBO [간행물·연감](https://www.koreabaseball.com/Kbo/Board/Ebook/EbookPublication.aspx)의 한국시리즈 결과와 [2025 KBO 한국시리즈 결과](https://en.wikipedia.org/wiki/2025_Korean_Series). |
| 외야 세부 위치 | 기존 저장소의 기록 포지션과 확인된 보조 포지션을 재사용. 별도 확인한 시즌·선수 ID는 kbo-field-positions.json에 기록. [2016 넥센](https://www.xportsnews.com/article/778973) · [2016 한화](https://sports.news.nate.com/view/20160324n19861) · [2017 KT](https://kborandomdraft.com/season/2017/KT) · [2019 KT](https://www.sportschosun.com/baseball/2019-06-20/201906200100152030010413) · [2025 키움](https://v.daum.net/v/20250113134357211). |

같은 선수가 시즌 중 이적해 두 구단의 기록에 있으면 두 구단에서 뽑을 수 있습니다. 드래프트에서는 **시즌·투타 역할·선수 ID** 조합을 한 카드로 취급하므로 한 스쿼드에 그 카드를 두 번 넣을 수 없습니다. 다른 시즌의 카드는 별개입니다.

세부 외야 포지션을 확인하지 못한 타자는 DH로 등록합니다. 기존 카드의 투수 보직을 우선 사용하고, 추가 카드의 보직은 완투 기록과 경기당 이닝으로 분류합니다. 2020년대 올스타는 완료된 2020~2026년 시즌을 사용했습니다. 포지션을 갖춘 뒤 타석·출루율·장타율을 반영한 점수와 투수 이닝·평균자책점·세이브를 반영한 점수로 선정했습니다.

컨택·파워·제구·구위·체력은 경기용 환산치입니다. 기존 카드에 구종 자료가 있으면 그대로 사용합니다. 새 역사 카드의 144/146km/h 기준 구속과 4개 기본 구종은 게임 설정입니다.

kbo-seasons.csv는 Netsong 자료에서 필요한 열과 선수를 선별하고 능력치를 추가한 가공본입니다. 이 데이터의 라이선스는 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)입니다. CSV에 들어가는 변환은 tools/build_season_rosters.py에서 재현할 수 있습니다.

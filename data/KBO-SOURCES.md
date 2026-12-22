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

## v7.2 투수 구종·구속

- v7.0에서 새로 생긴 팀 ID 98개를 대상으로, 팀 경기 수만큼 이닝을 던진 투수 중 ERA 상위 2명과 구원 보직의 홀드·세이브 1위 각 1명을 추렸습니다. ERA 동률은 이닝, 홀드·세이브 동률은 ERA와 이닝으로 정렬했습니다. 기준 미달 선발 자리는 비우고 한 선수가 두 부문 1위면 한 카드로 셉니다. 시대별 올스타는 카드가 나타내는 원래 구단·시즌 기록을 비교합니다.
- [KBO Play-by-Play v0](https://huggingface.co/datasets/slothman3878/kbo_playbyplay) (slothman3878, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/))의 2023~2026 Naver/Daum 정규시즌 투구 로그를 사용했습니다. 시즌·수비 팀·선수 ID가 맞는 투구 중 구종과 유효 구속이 있는 행만 선택했습니다. 지원 구종에서 일반적으로 최소 5구·1% 이상인 구종을 최대 5개 남겼으며, 구속은 해당 구종의 평균을 km/h 정수로 반올림했습니다. 구사율은 채택한 구종끼리 100%로 환산했습니다. 원본의 직구는 게임의 포심에 대응합니다.
- 2022 키움 안우진은 [스포츠한국이 인용한 스탯티즈 시즌 집계](https://m.news.nate.com/view/20221012n03059)에 나온 네 구종을 같은 단위로 환산했습니다.
- 프로필이 없는 카드는 기존 게임용 설정을 사용합니다. 원본의 적용 범위는 시즌·팀·선수 ID가 일치하는 카드입니다. `tools/build_pitch_profiles.py`에 투수 시즌 CSV와 Parquet 파일을 넘기면 재현할 수 있습니다. 실행에는 DuckDB가 필요합니다.

## 2016~2025 비우승 시즌 투수 900장

각 시즌에 새로 추가된 비우승 9팀씩 총 90팀을 대상으로 삼았습니다. v7.2 선발·홀드·세이브 선정자 전체를 제외하고, 측정 구종이 2개 이상인 나머지 투수에서 정규시즌 소속팀 이닝 상위 10명씩 선정했습니다. 이닝 동률은 선수 ID 순으로 정했습니다.

구종과 평균 구속은 네이버 중계의 수비팀·시즌·투수 ID가 일치하는 투구만 집계했습니다. 60~175 km/h 측정값이 총 30구 이상인 카드에서 지원 구종 중 5구 이상이고 1% 이상인 구종을 빈도순으로 최대 5개 채택했습니다. 구속은 km/h 정수 반올림, 구사율은 채택 구종 합계 100.0%입니다. 기준 구속은 가장 빠른 구종의 평균입니다. [경기별 CSV와 수집기](https://github.com/NextPitchh/KBO_Crawler/tree/18a5810d188c81f989499844ef525dbb594a29d1/data/pbp_full)

경기 수와 ERA는 시즌 소속팀 기록을 사용합니다. 게임용 구위는 52 + 116 × 탈삼진/상대한 타자, 제구는 94 − 225 × 볼넷/상대한 타자, 체력은 36 + 8.8 × 이닝/출장으로 환산했습니다. 정수 반올림 후 구위·제구는 40~99, 체력은 35~99로 제한합니다. 특성 배정은 게임 밸런스 설정입니다. [시즌 투수 기록](https://www.kaggle.com/datasets/netsong/kbo-player-stats-19822025)

## v7.3 2008~2015 시즌 팀 52개

- **기록**: 2008~2015 정규시즌 타자·투수 기록은 같은 Kaggle 원본(Netsong)을 정리한 공개 저장소 [hnb0229/kbo-compare](https://github.com/hnb0229/kbo-compare)의 시즌 자료(`docs/index.html`에 들어 있는 kbo-data)를 사용했습니다. 원본 라이선스 CC BY-NC-SA 4.0. 우승·준우승·명팀으로 이미 있던 시즌 팀은 그대로 두고 나머지 52개 팀을 추가했습니다.
- **능력치**: 컨택·파워·제구·구위·체력은 tools/build_season_rosters.py와 같은 환산식입니다(타율·출루율·장타율은 안타·타수·루타 수에서 계산, 이닝 = 아웃/3).
- **투수 명단**: 팀당 최대 20명. 점수 = 이닝 × (1 + 0.1 × (4.5 − 평균자책점), 0.5~1.5로 제한) + 세이브×2 + 홀드 상위 20명.
- **포지션·투타**: ① 같은 선수 ID의 기존 시즌 카드 → ② 동명이인이 없는 선수의 기존 명단 포지션 → ③ [엔하위키 미러](https://github.com/forkwikiman/enha_monimarkup)의 선수 문서(생년으로 동명이인 구분) 순서. 위키에 '내야수/외야수'로만 적힌 선수는 그 팀 수비 공백 포지션에 배치하고 verified=false로 표시했습니다. 투타를 찾지 못한 선수는 우투·우타로 두었습니다(타자 133명·투수 89명, 대부분 출장이 적은 선수).
- **구종·구속**: 이 시기의 구종 추적 공개 자료는 찾지 못해, 같은 선수의 다른 시즌 카드(가까운 시즌 우선, 실측 자료 우선)에서 유추하고 note에 `'YY 시즌 기록 유추`로 표시했습니다. 다른 시즌 자료가 없는 투수는 기존 역사 카드와 같은 게임 기본 모델(veloModel)입니다.

## 선수키우기: 2027년 이후 외국인 계약·교체

- KBO [아시아쿼터 도입 공시](https://www.koreabaseball.com/MediaNews/Notice/View.aspx?bdSe=11353) 및 [2026 주요 규정](https://www.koreabaseball.com/Kbo/League/GameManage2026.aspx)에 맞춰 일반 외국인 3명(투수 최대 2명·타자 최대 2명)에 아시아쿼터 1명을 별도로 둔다. 아시아쿼터는 아시아야구연맹 소속 국가 또는 호주 출신, 포지션 제한 없음. 생성 선수는 경기용 가상 계약이며 실제 이적 전망이 아니다.
- 2026년 게임 DB의 연간 경기 기록은 실제로 해당 시즌에 뛴 기존·교체·임시 선수의 기록을 포함한다. [2026 등록 현황](https://www.koreabaseball.com/Player/RegisterAll.aspx), [2027 보류선수 공시](https://www.koreabaseball.com/MediaNews/Notice/View.aspx?bdSe=12258), 구단 발표를 게재한 KBO 기사 및 [2026 영입·교체 현황](https://namu.moe/w/2026%20%EC%8B%A0%ED%95%9C%20SOL%20KBO%20%EB%A6%AC%EA%B7%B8)과 대조하여 2026년 카드 중 56명을 정확한 소속팀·등록명·투타로 구분했다. 그중 시즌 종료 기준 계약 후보 39명, 기존 방출 11명, 임시 계약 종료 6명이다. 한화의 [짐머맨](https://www.koreabaseball.com/MediaNews/News/KboPhoto/View.aspx?bdSe=542846)은 기존 DB에 없어 미래 시뮬레이션의 빈 자리로 둔다. 이미 종료된 계약은 2027년 새 이적으로 기록하지 않는다. 시즌별 기존 카드·기록 자체는 수정하지 않는다.
- 동일 등록명인 [SSG 미치 화이트(id 55855)](https://www.koreabaseball.com/Record/Player/PitcherDetail/Basic.aspx?playerId=55855)와 [한화 오웬 화이트(id 56724)](https://www.koreabaseball.com/Record/Player/PitcherDetail/Basic.aspx?playerId=56724)는 서로 다른 공식 선수 ID로 처리한다.
- 교체 근거 예: [삼성 페덱/오러클린](https://www.koreabaseball.com/MediaNews/News/KboPhoto/View.aspx?bdSe=541052), [KT 로건/보쉴리](https://www.koreabaseball.com/MediaNews/News/BreakingNews/View.aspx?bdSe=62135), [키움 데이비슨 영입](https://www.koreabaseball.com/MediaNews/News/KboPhoto/View.aspx?bdSe=539742), [한화 쿠싱 임시 대체](https://www.koreabaseball.com/Record/Player/PitcherDetail/Basic.aspx?playerId=56760), [KIA 시라카와/데일](https://www.koreabaseball.com/MediaNews/News/KboPhoto/View.aspx?bdSe=532888), [SSG 아빌라/베니지아노](https://www.koreabaseball.com/MediaNews/News/BreakingNews/View.aspx?bdSe=61767). 실제 2027 이후 명단을 그대로 반영하는 것이 아니라 2026을 기반으로 저장 파일별 난수 시뮬레이션을 사용한다.
- 새로운 외국인 선수의 이름과 능력치는 경기용 가상 생성 자료다. 계약 종료·타 구단의 정식 영입·신규 영입은 시즌별 별도 사건으로 남긴다. 능력치에 따라 계약 종료 가능성에 차이를 주되 일반적으로 1~3년 내 교체되고 드물게 장기 계약이 발생한다. 일반 국내 선수 트레이드·2군 강등에서 외국인은 제외되며 외국인 별도 시장에서만 다른 팀으로 이동한다.

## 선수키우기 개인 순위표: 연도별 성적

- 기존에 기록 카드 작성에 사용한 [Netsong KBO Player Stats](https://www.kaggle.com/datasets/netsong/kbo-player-stats-19822025), CC BY-NC-SA 4.0 가공본 [hnb0229/kbo-compare 공개 기록](https://github.com/hnb0229/kbo-compare/blob/main/docs/index.html)의 `kbo-data`를 재사용했다. 앱 코드는 포함하지 않고 정규시즌 사실 기록의 선수 ID, 소속, 등록명, 누적 수치와 원자료 WAR만 변환했다. `tools/build_career_history.py`에 원본 HTML을 넣으면 재현된다. SHA-256은 생성 JSON의 `sourceSha256`에 있다.
- 2008~2026년에 출전한 선수의 해당 역할(투타)별 1982~2026 기록을 보존했다(2,276 ID·역할, 11,863시즌 기록). ID·연도·역할 중복은 변환 실패 조건이다. 커리어 시작 연도 이전 기록만 실제로 표시한다. 기록이 없는 시즌이나 항목을 임의로 채우지 않는다. 이적 시즌 소속은 원자료 기준이며, MLB·NPB는 이 자료의 범위 밖이다.
- 커리어에서 직접 진행한 시즌은 가상 기록이다. 시즌 종료 때 해당 개인 순위표를 ID와 함께 압축 저장한다. 기존 저장 파일의 과거 AI 기록은 재구성하지 않는다. 저장 용량 한도를 지키기 위해 오래된 시즌부터 구단별·선수 ID 차분 및 정수 압축으로 원자료 수치를 보존하며, 고급 통계 및 부차적인 항목은 필요할 때만 생략한다. 이 압축 위험 범위를 넘어서는 경우에만 오래된 AI 보드를 제거하며 확인되지 않는 기간은 표시하지 않고 누락 기간을 명시한다. 기존 내 선수 기록을 우선 보존한다.

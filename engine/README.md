# 3D 엔진 (시험판)

Three.js(r187, MIT)로 그리는 시험 엔진입니다. 2D판과 판정·스탯·카메라 계산은 그대로 함께 쓰고, 그리는 부분만 나눴습니다.

## 현재 상태(v13.6)
- 경기장과 선수를 모두 3D로 그린다. 끄려면 `pc-three.js`의 `figures`와 `index.html`의 `N9E3.figures`를 함께 `false`로 바꾼다. 그러면 모바일과 같은 2D 선수를 3D 경기장 위에 겹치고 모델도 내려받지 않는다.
- 체형: `pc-players.js`의 `FRAME`(관절 위치)과 `BUILD`(굵기)로 불러올 때 고친다. VRM 파일은 바꾸지 않는다.
- 동작: 투수·타자는 2D와 같은 관절(`index.html`의 `pitcherPose`·`batterPose` → `cur.pm`)을 `poseJoints`가 그대로 따른다. 팔 각도, 선수별 고유 폼, 번트, 공 놓기·맞히기 시점이 2D와 같다. 달리기는 자세 이름과 관계없이 실제로 움직인 속도와 방향(`moveOf`)으로 고른 `run_*` 자료를, 슬라이딩과 송구는 `slide*`·`throw` 자료를 쓴다. 모델 자리가 없는 먼 선수도 `jointsAt`으로 같은 자료의 관절을 쓴다.
- PC와 모바일을 나눈다(`pc-three.js`의 `LITE`, 마우스가 없거나 가로 900px 미만이면 모바일).
  - PC: 원본 모델(`models`, 약 50MB), 화면 효과, 실시간 그림자, 외곽선.
  - 모바일: 가벼운 모델(`mobile`, 약 2.6MB), 발밑 둥근 그림자, 먼 선수는 모양별로 모아 그리기, 해상도 1.5배에서 시작해 초당 30장보다 느리면 0.8배까지 자동으로 낮춤. 설정에서 켜야 하고 기본은 2D다.
  - 원본 모델을 바꾸면 `python3 tools/build_lite_models.py`로 모바일 모델을 다시 만든다.
- 외형: `paintSuit`가 모델 재질에 스타킹·옆줄·핀스트라이프·앞단추 줄·소매 단·언더셔츠·배팅장갑·머리·수염을 칠한다. 위치는 뼈를 움직이기 전 좌표로 정한다. 모자·헬멧은 `makeGear`, 글러브·포수 미트는 `makeGlove`에서 두개골과 손 크기에 맞춰 만든다. 고개 방향은 2D와 같은 `CloseMesh.gaze`를 쓴다.

## 켜고 끄기
- 시그니처 나인 PC판: `pc.html`로 들어오면 `index.html?pc=1`로 열리고 3D가 켜집니다(제목·배지에 'PC판').
- 일반 주소(`index.html`)는 2D로 시작합니다.
- 시험용: 주소 끝에 `?engine=three`를 붙여도 그 창에서만 켜집니다.
- 두 버전은 같은 게임 코드와 저장 기록을 씁니다. 다른 것은 그리는 부분뿐입니다.
- PC와 모바일 모두 설정의 '3D 렌더링'으로 켜고 끄며, 고른 값은 그 브라우저에 저장됩니다. WebGL2가 없으면 켜지지 않습니다.
- 3D가 실패하면 자동으로 2D로 돌아갑니다.

## 구조
- `pc-three.js`: 3D 캔버스(`#cv3d`)를 기존 캔버스 아래에 깔고, 구장·선수·공을 그립니다.
- `index.html` 연결부(`N9E3`): 기존 2D 카메라 값을 3D 카메라에 그대로 옮기고, `drawRig`·`ball`·`drawScene` 호출을 3D로 돌립니다.
- HUD·스트라이크존·버튼은 기존 2D 캔버스와 DOM이 위에서 그립니다.
- `vendor/`: Three.js 원본 파일과 라이선스. 빌드 과정 없이 GitHub Pages에서 바로 동작합니다.

## 브랜치에서 보는 법
GitHub Pages는 main만 배포하므로, 브랜치는 내려받아 로컬에서 봅니다.
1. GitHub에서 `pc-engine-three` 브랜치를 Code → Download ZIP
2. 압축을 푼 폴더에서 `python -m http.server 8000`
3. PC판은 `http://localhost:8000/pc.html`, 기존 버전은 `http://localhost:8000/index.html`

## 다음 단계
1. 구장 세부: 광고판, 관중 움직임 (구장별 관중석·지붕·전광판·건물은 v12.7부터 `index.html`의 `n9E3Capture`가 2D 구장 그림을 받아 적어 `buildStructures`로 옮긴다. 2D를 고치면 3D도 같이 바뀐다)
2. 선수: glTF 스킨 모델과 동작 섞기(지금은 원통·구 조합)
3. 화면 효과: 블룸·주변광 차폐, 중계 카메라 연출

## 원신풍 6단계(12-17 개편)

- 선수는 셀 셰이딩(three-vrm의 MToon, MIT)과 외곽선으로 그린다. 등이 카메라 쪽이면 등번호를 붙인다. 선수 자료에 번호가 없어서 지금은 이름으로 정한 임시 번호다.
- 화면 효과: 블룸, 색보정(채도·대비·비네트), 하늘 그라데이션, 부드러운 그림자(반지름 3, 4096 그림자 맵).
- 전용 바닥: `station`이 참인 구장(우주정거장·스페셜 구장)은 바닥·선·베이스도 2D에서 옮긴다. `th.turf`가 있으면 네모난 다다미 마운드를 쓴다. 표시 이름 `solid`는 겹친 면의 간격을 구장 파일이 직접 띄운 것이라 더 당기지 않는다.
- 구장 조각: 1·2층 사이 통로와 2층 앞면 광고 띠, 홈 뒤 2층 지붕(밤에는 아래 조명), 잔디 깎은 무늬.
- `pc-players.js`: VRM 선수 모델과 Mixamo 동작을 쓰는 구조. `models/players.json`의 `model`에 VRM 파일 이름을 적으면 카메라에서 34m 안의 선수 4명까지 그 모델로 그린다. 상의·하의 재질 이름에 Tops·Bottoms가 들어 있으면 팀 색으로 바꾼다.
- Mixamo FBX는 `motions`에 `{"pitch": {"file": "pitch.fbx", "release": 0.62}}`처럼 적는다. three-vrm 예제와 같은 방식으로 실행 중에 VRM 뼈대로 옮기므로 Blender 작업은 없다. 게임 타이밍(공 놓는 순간·맞는 순간) 연결은 파일을 받은 뒤 한다.
- VRM·FBX 경로는 실제 파일로 아직 확인하지 않았다.

### 체형별 모델(12-17 바뀜, 4구간)
- 남성 VRM 4개를 쓴다. 선수키우기의 buildBand 4구간을 그대로 따른다: 마름 `slim`(125명), 보통 `normal`(6,691명), 건장 `sturdy`(3,816명), 뚱뚱 `heavy`(458명). DB 11,090명 모두 이 값이 있다. 없으면 포수·지명타자는 건장, 나머지는 보통.
- 받을 파일 이름: body_slim.vrm, body_normal.vrm, body_sturdy.vrm, body_heavy.vrm.
- 키: 게임 판정과 같은 heightBand 배율(170 미만 0.93 ~ 200 이상 1.13)로 모델 전체 크기를 맞춘다. heightCm·weightKg는 1,007명만 있고 모두 180cm·80kg 기본값이라 쓰지 않는다.
- 굵기 보정: 스키닝 행렬에만 '뼈 축에 수직인 배율'을 곱해 팔·허벅지·몸통만 굵어지고 뼈 길이·관절 위치는 그대로다. 체형 파일이 없으면 가까운 모델(FALLBACK)에 SUB 배율을 곱해 대신 그린다. `players.json`의 `bulk`로 체형별 배율을 더할 수 있다(0.8~1.35로 제한).
- 동작: pitch, bat_idle, swing_contact(단타), swing_power(장타), run_jog, run_sprint, slide, catch, throw. Mixamo 원본 FBX는 공개 저장소에 올리지 않고 게임용 동작 자료로 바꿔 넣는다. catch·throw는 부정확할 수 있어 start·end로 구간을 자르고, 필요하면 팔만 2D 포즈를 따르게 보정한다.

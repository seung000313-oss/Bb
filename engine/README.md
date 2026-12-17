# PC 3D 엔진 (시험판)

PC판만 Three.js(r187, MIT)로 그리는 시험 엔진입니다. 모바일판과 판정·스탯·카메라 계산은 그대로 함께 쓰고, 그리는 부분만 나눴습니다.

## 켜고 끄기
- 켜기: 주소 끝에 `?engine=three` (브라우저에 기억됨)
- 끄기: `?engine=2d`
- PC 조건(`WIDE`: 가로 900px 이상, 마우스 사용)일 때만 켜집니다. 모바일은 늘 기존 2D 엔진입니다.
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
3. `http://localhost:8000/index.html?engine=three`

## 다음 단계
1. 구장 세부: 구장별 관중석 모양·지붕, 전광판, 광고판
2. 선수: glTF 스킨 모델과 동작 섞기(지금은 원통·구 조합)
3. 화면 효과: 블룸·주변광 차폐, 중계 카메라 연출

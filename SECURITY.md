# 사용자 데이터 보안

## 적용 범위

루트 앱과 최신 v7.7/next 배포본에는 계정별 비동기 요청 보호와 가져오기 검증을 적용한다. 과거 HTML에도 가져오기 검증과 포함된 계정 모듈의 보호를 반영한다. `AGENTS.md`와 `.github/copilot-instructions.md`는 AI 개발 지침이다. 프롬프트만으로 운영 데이터가 보호되지는 않는다.

**운영 Firestore 규칙, API 키 제한, App Check, 요금·침해 로그는 이 저장소 변경만으로 적용·확인되지 않는다. 운영 적용 완료 전에는 사용자 데이터 보호를 검증했다고 간주하지 않는다.**

## 운영자가 지금 할 일

1. Google Cloud Console의 프로젝트 `sig-nine` → API 및 서비스 → 사용자 인증 정보에서 경고의 키를 찾는다. 필요한 Firebase API만 허용하고 다른 유료 API는 별도 키로 분리한다. 웹 앱 제한 적용 후 배포 도메인에서 구글 로그인과 저장을 테스트한다.
2. 키가 서버 API에도 쓰이거나 도용이 확인되면 새 제한 키 적용 → 로그인·저장 검증 → 기존 키 폐기 순서로 교체한다. 실제 도용이 진행 중이면 우선 폐기한다. 노출 키를 코드에서만 삭제하거나 GitHub 경고만 닫는 것으로 끝내지 않는다.
3. Firebase Console → `sig-nine` → Firestore Database에서 데이터베이스 **`default`** 를 선택한다. `(default)`와 다르다. 현재 규칙을 비공개로 백업한 뒤 루트 `firestore.rules` 전체를 규칙 탭에 붙여넣고 게시한다. CLI 사용 시 아래 에뮬레이터 검증을 먼저 하고 `npx firebase-tools@14.27.0 deploy --only firestore:rules --project sig-nine`를 사용한다. 서비스 계정 키는 저장소에 넣지 않는다.
4. 본인 계정 로그인·재화 저장·기록 저장을 확인하고, 익명과 다른 UID의 읽기·쓰기가 거부되는지 확인한다. 기존 규칙과 앱이 별도 경로를 쓰면 기본 거부로 중단될 수 있으므로 배포 전에 실제 사용 경로를 비교한다.
5. Google Cloud 결제·API 사용량, Firebase Authentication의 알 수 없는 가입 증가, 접근 가능한 감사 로그를 조사한다. 예산 알림을 설정하되 알림 자체가 비용 상한은 아니라는 점에 유의한다.
6. Firebase Authentication의 승인된 도메인을 필요한 사이트로 정리한다. 사용하는 서비스에 App Check를 등록하고 관측·테스트 후 적용한다. 현재 REST 호출은 App Check 토큰을 보내지 않으므로, 토큰 통합 전 강제 적용하면 저장이 차단된다.
7. GitHub Settings → Code security에서 사용 가능한 Secret scanning·Push protection을 켜고 기본 브랜치에 Security checks를 필수로 설정한다. 이 설정은 이 커밋으로 활성화되지 않는다. 실제 키를 폐기한 경우에만 경고를 Revoked로 닫는다. Firebase 공개 키의 예외 사유는 제한·규칙을 검증한 뒤 기록한다.

## 규칙과 테스트

`firestore.rules`는 `users/{uid}` 본인 문서만 허용하며 목록 조회와 다른 경로·하위 문서는 거부한다. 현재 앱의 `json`, `at`, `career`, `careerZ`, `careerAt` 필드를 검증한다. 기존의 알 수 없는 필드는 보존하되 클라이언트가 변경할 수 없다. 크기 한도를 넘는 기존 문서는 백업·정리 후 적용해야 한다.

```sh
npm run security:scan
npm run test:security
npm test
# Node 22+, Java 21+, 네트워크 사용. 실제 프로젝트 자격증명 불필요.
npx --yes firebase-tools@14.27.0 emulators:exec --only firestore --project demo-bb-security 'npm run test:rules'
```

`demo-bb-security` 에뮬레이터만 사용한다. 규칙 테스트는 운영 프로젝트에 요청하지 않도록 호스트와 프로젝트를 고정한다. CI는 읽기 전용 토큰으로 실행하며 배포하지 않는다. `security:scan`은 현재 Git 파일의 일부 알려진 키 형식을 검사하며 완전한 비밀 탐지 도구를 대체하지 않는다. Firebase 웹 키 예외는 정확한 SHA-256과 파일 경로로만 관리하며 이 예외가 운영 키 제한을 확인했다는 뜻은 아니다.

## 남은 제약

- 재화·뽑기·보상과 기록을 브라우저가 계산하고 JSON 문자열로 저장한다. 본인 데이터 조작을 방지하지 못하므로 유료 결제·거래·검증된 랭킹에 쓰기 전 서버 권한 검증으로 이전해야 한다.
- 계정별 데이터는 localStorage에 오프라인 복구용으로 남고 Firebase Auth가 로그인을 유지할 수 있다. 공유 기기에서는 별도 브라우저 프로필을 쓰고 로그아웃 후 사이트 데이터를 지운다. 지우기 전 클라우드 저장을 확인한다.
- 과거 v7.3~v7.6 HTML에도 이번 가져오기 검증·계정 모듈 보호는 반영하지만, 나머지 이전 게임 코드를 전면 감사한 것은 아니다. 운영 Rules는 모든 버전에 공통으로 적용된다. 사용자에게 최신 앱을 안내한다.
- 공개 MQTT PvP는 인증된 비공개 통신이 아니다. 개인정보·토큰을 보내지 말고 신뢰가 필요한 결과 판정에 사용하지 않는다.
- 저장소에는 운영 DB·Auth·키 설정의 확인 권한이 없다. 실제 침해 여부는 미확인이다.

## 취약점 제보

실제 키, 사용자 데이터, 토큰 또는 악용 가능한 세부 정보를 공개 이슈에 올리지 않는다. 저장소의 Security → Advisories에서 비공개 제보가 활성화되어 있다면 사용하고, 없으면 저장소 관리자가 마련한 비공개 연락 경로를 이용한다.

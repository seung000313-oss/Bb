# 휴대폰에서 패치 적용하기

GitHub에 로그인한 휴대폰의 Safari 또는 Chrome에서 진행하세요. Codespaces는 GitHub가 제공하는 개발용 컴퓨터입니다. 휴대폰에는 Node.js나 npm을 설치할 필요가 없습니다.

1. 이 대화에서 패치 하나를 휴대폰에 다운로드합니다. 원본 v7.2면 `Bb-full.patch`, 이전 선수 DB 편집 패치를 적용했으면 `Bb-update.patch`입니다.
2. 브라우저에서 [저장소의 Codespaces 생성 화면](https://github.com/codespaces/new?hide_repo_select=true&repo=1462200213)을 엽니다. 브랜치 목록에서 패치를 적용할 브랜치를 선택하고 **Create codespace**를 누릅니다. 화면이 좁으면 브라우저의 ‘데스크톱 사이트’ 옵션을 켭니다.
3. 열린 편집기 왼쪽 **Explorer**(파일 두 장 모양)를 누릅니다. `index.html`이 보이는 최상위 폴더의 빈 공간을 길게 누르거나 메뉴를 열어 **Upload…**를 선택합니다. 다운로드한 패치를 여기에 올립니다. 메뉴가 안 보이면 **Add file → Upload files**로 GitHub 웹사이트에서 먼저 패치를 해당 브랜치에 올린 뒤 Codespace를 새로 열어도 됩니다.
4. 편집기의 **☰ → Terminal → New Terminal**을 누릅니다. 아래 명령을 붙여넣고 엔터를 누릅니다. 이전 패치를 적용했다면 파일명을 두 곳 모두 `Bb-update.patch`로 바꾸세요.

   ```sh
   git apply --check Bb-full.patch && git apply --index Bb-full.patch
   ```

   출력 없이 입력 줄이 돌아오면 성공입니다. 오류가 나오면 다음 단계로 넘어가지 말고 선택한 파일과 브랜치를 확인하세요.
5. 변경사항을 선택한 GitHub 브랜치에 저장합니다. 패치에 들어 있는 변경만 커밋하도록 위 단계에서 미리 선택해 놓았습니다.

   ```sh
   git commit -m "선수 DB와 시작 설정 업데이트"
   git push
   ```
6. 같은 터미널에서 `npm start`를 입력합니다. 이 명령으로 게임 서버가 켜집니다. 화면 아래 **Ports**에서 **3000** 옆 지구본(**Open in Browser**)을 누릅니다. 포트 공개 범위는 **Private** 그대로 사용하세요. 이 서버는 Codespace가 실행되는 동안 이용할 수 있습니다.
7. 게임 첫 화면에서 **설정 → 선수 DB 편집**을 누릅니다. 편집기의 파일 목록에서 `.player-db` 폴더의 `editor-key` 파일을 열고 그 내용을 게임의 **편집 키**에 붙여넣어 **잠금 해제**를 누릅니다. 이후 선수 값을 바꾸고 **저장**하면 이 Codespace의 `data/player-db.json`에 기록됩니다.
8. 편집한 DB도 GitHub 저장소에 남기려면 새 터미널을 열어 아래 명령을 실행합니다. 이후 GitHub Pages 빌드가 루트 앱을 배포하면 공개 게임도 그 데이터를 읽습니다.

   ```sh
   git add data/player-db.json
   git commit -m "선수 데이터 수정"
   git push
   ```

다음에 편집할 때는 [내 Codespaces 목록](https://github.com/codespaces)에서 같은 작업 공간을 열고 6단계부터 진행하세요. GitHub Pages 주소에서는 게임 실행과 DB 조회가 가능하며, DB 쓰기는 Codespaces의 게임 주소에서 가능합니다. Codespaces는 계정의 사용 한도를 사용하므로 작업을 마치면 Codespace 메뉴에서 **Stop codespace**를 선택할 수 있습니다.

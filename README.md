# Distance Between Us

둘이 그날 한 일을 기록하고 서로 응원하는 작은 웹페이지.

- **화면**: GitHub Pages (`index.html`, `app.js`, `style.css`, `config.js`)
- **DB**: Google Sheets (`entries`, `comments` 탭)
- **API**: Google Apps Script 웹앱 (`apps-script/Code.gs`)

기록 데이터는 GitHub에 올라가지 않고 스프레드시트에만 저장됩니다. 비밀 코드도 Apps Script 안에만 있어요.

## 기능
- 날짜 / 카테고리별 기록 작성, 수정, 삭제 (본인 기록만)
- 날짜별 타임라인: 둘의 기록이 나란히 표시됨
- 서로의 기록에 댓글(응원) 달기
- 달력: 기록한 날에 사람별 색 점 표시, 날짜를 누르면 그날만 보기
- 연속 기록일(streak), 총 기록일
- 사람 / 카테고리 / 검색 필터

## 설치

### 1. Apps Script (한 번만)
1. 스프레드시트에서 **확장 프로그램 → Apps Script** 열기
2. `Code.gs`의 기본 내용을 지우고 이 저장소의 `apps-script/Code.gs` 붙여넣기
3. 파일 위쪽 `SETUP_USERS`에 두 사람의 `code`(비밀 코드), `name`, `color`, `categories` 입력 후 저장
4. 상단 함수 목록에서 **`setup`** 선택 → **실행** → 권한 승인
   ("확인되지 않은 앱" 경고 → 고급 → 이동)
   - 시트에 `entries`, `comments` 탭이 생기면 성공
5. `SETUP_USERS`의 `code` 값을 다시 `''`로 지우고 저장 (코드는 이미 스크립트 속성에 저장됨)
6. **배포 → 새 배포 → 유형: 웹 앱**
   - 실행 사용자: **나**
   - 액세스 권한: **모든 사용자**
7. 나온 웹앱 URL(`https://script.google.com/macros/s/…/exec`) 복사

> 코드를 바꾸거나 이름을 바꾸려면: `SETUP_USERS` 수정 → `setup` 재실행.
> `Code.gs` 수정 후에는 **배포 관리 → 편집(연필) → 버전: 새 버전 → 배포**해야 반영됩니다. (URL은 그대로 유지)

### 2. 프론트엔드
1. `config.js`의 `API_URL`에 위 URL 붙여넣고 커밋/푸시
2. GitHub 저장소 **Settings → Pages → Source: Deploy from a branch → `main` / `(root)`**
3. 1~2분 뒤 `https://hkwak60.github.io/Distance_Between_Us/` 접속 → 비밀 코드 입력

## 보안 메모
- 페이지 URL과 Apps Script URL은 공개돼도 괜찮습니다. 비밀 코드 없이는 데이터를 읽거나 쓸 수 없어요.
- 비밀 코드는 브라우저(localStorage)에 기억됩니다. 공용 PC에서는 **나가기**를 누르세요.
- `noindex` 설정으로 검색엔진 노출을 막습니다.
- 스프레드시트 자체는 링크 공유를 끄고, 필요하면 둘만 편집자로 공유하세요.

# 고사실 Wi-Fi 점검
학교 무선 환경의 **관측 기록용** 웹앱입니다. 브라우저에서 무선 스캔을 직접 수행하지 않습니다. WiFi Analyzer의 채널 화면 내보내기 또는 스크린샷을 기록하며, 기본 대역 명칭은 **2.4 / 5 / 6 GHz**입니다.

## 오늘 미리 확인
```sh
python3 -m http.server 8000 --directory docs
```
- 브라우저에서 `http://localhost:8000/?demo=1`을 열면 시험실·교시·사진·수동 이상 징후·CSV를 실제로 눌러 볼 수 있습니다. **데모는 해당 브라우저 IndexedDB에만 저장**하고, 운영 데이터에 연결되거나 AI를 호출하지 않습니다. 실제 시험 데이터는 데모에 넣지 마세요.
- 일반 주소는 Firebase 미설정 상태에서 기록 화면을 열지 않습니다. 팀이 여러 휴대폰을 쓸 때는 아래의 운영 연결을 먼저 완료하세요.

## 운영 시작: Firebase와 GitHub Pages
1. **Firebase 프로젝트 및 웹 앱**을 만듭니다. Authentication → Sign-in method에서 **Google**을 켭니다. 회사/학교 Google 계정의 외부 앱 정책에 따라 관리자가 승인해야 할 수 있습니다. Cloud Firestore와 Cloud Storage를 생성하세요(가능하면 학교 정책에 맞는 리전).
2. Authentication → Settings → Authorized domains에 **`내계정.github.io`**를 추가합니다. 로컬에서 운영 계정을 테스트할 때만 `localhost`를 추가하세요. GitHub Pages 호스트 전체를 입력하고 저장소 경로는 넣지 않습니다.
3. Firestore 데이터 탭에서 `access` 컬렉션에 허용할 각 담당자 이메일 **그대로**를 문서 ID로 만들고 `enabled`를 **boolean true**로 저장합니다. 학교 계정 하나로 먼저 검증한 뒤 추가하세요. 허용을 철회하려면 필드를 false로 바꿉니다. Google 로그인만 했다고 누구나 접근할 수 있는 구조가 아닙니다. 담당자끼리는 학교 기록을 동일하게 공유하며, 접근 허용 목록은 클라이언트에서 수정할 수 없습니다.
4. `docs/config.mjs`의 `firebaseConfig=null`을 Firebase Console → 프로젝트 설정 → 내 앱에 표시된 웹 앱 설정 객체로 **교체**합니다. Firebase 웹 설정은 공개 식별자지만, 서비스 계정 JSON이나 AI 키는 이 파일에 절대 넣지 마세요. 나머지 설정값은 유지하세요.
5. Firebase CLI로 rules를 배포합니다. **Storage rules가 Firestore를 읽을 수 있도록 권한을 설정하라는 안내가 나오면** 연결된 프로젝트가 맞는지 확인하고 승인합니다.
   ```sh
   npm install -g firebase-tools
   firebase login
   firebase deploy --project 프로젝트ID --only firestore:rules,storage
   ```
6. 프라이빗 이미지 읽기에는 버킷 CORS가 필요합니다. `cors.example.json`에서 `YOUR_GITHUB_ACCOUNT`를 내 계정/조직명으로 바꾸고, 사용하지 않는 localhost를 제거한 다음 **실제 버킷 이름**으로 실행합니다.
   ```sh
   gcloud storage buckets update gs://프로젝트.firebasestorage.app --cors-file=cors.example.json
   ```
   브라우저는 만료 없는 공개 다운로드 URL을 화면이나 DB에 저장하지 않고 Firebase 인증으로 Blob을 받아 표시합니다. 필요하다면 재접속한 허용 계정과 허용되지 않은 Google 계정, 로그아웃 상태에서 실제로 모두 확인하세요.
7. [Settings → Pages](https://github.com/progh2/examwifi/settings/pages)에서 Source를 **Deploy from a branch**로 선택하고 **main / /docs → Save**를 누릅니다. 정적 사이트로 게시되는 것은 `docs/`뿐입니다. 공개 저장소에는 학교 실데이터나 비밀 키를 올리지 마세요. 기록과 사진 접근은 Firebase 규칙으로 제한됩니다. 학교 자료가 외부 서비스에 저장될 수 있는지도 먼저 확인하세요.

## 선택: OpenAI 또는 Claude 분석 연결
- AI 기능을 안 쓰면 여기까지 할 필요가 없습니다. Firebase의 현재 Storage 및 Functions 운영 요금제 요건과 학교 승인 여부를 확인하세요. 일반적으로 신규 Cloud Storage 버킷과 Functions 배포에는 **Blaze 결제 계정**이 필요합니다. 공급자 API 비용은 별도입니다.
- 함수는 서울 `asia-northeast3`로 설정했습니다. 다른 리전을 쓰면 `functions/index.cjs`와 `docs/config.mjs` 양쪽을 함께 바꾸세요.
  ```sh
  cd functions && npm ci && cd ..
  firebase deploy --project 프로젝트ID --only functions
  ```
  이후 `docs/config.mjs`의 `aiEnabled = true`를 푸시하세요.
- 로그인 후 **AI 설정**에서 제공사와 비전 모델 ID, API 키를 입력합니다. 키는 현재 탭 메모리에만 남고 새로고침·로그아웃·제공사 변경 시 지워집니다. 키를 GitHub, Firebase 데이터베이스, 브라우저 영구 저장소에 저장하지 않습니다. 분석 요청 시 인증된 Firebase 함수를 HTTPS로 거쳐 **선택된 제공사에만** 전달합니다. OpenAI/Anthropic 각 서비스의 이미지 처리·보관 정책은 각 서비스와 학교 지침을 따릅니다.
- 기록 먼저 저장 → **저장된 기록 AI 분석** → 외부 전송 확인 → 결과 기록. 함수는 허용된 계정인지 다시 검사하며, 선택한 기록의 저장된 이미지(최대 3장)만 보냅니다. 이미지, 등록 SSID와 측정값 및 직전 측정 텍스트를 전송하고, 교실 이름과 메모는 전송하지 않습니다. 사진에 이미 노출된 학교 공간명·주변 SSID·BSSID·기기 식별자·학생 정보가 있다면 업로드 전 가려 주세요.
- 기본 모델은 예시입니다. 계정에서 이용 가능한 비전 입력 모델 ID로 바꿀 수 있어요. 함수는 사용자당 분당 3회, UTC 하루 50회 요청으로 제한합니다. OpenAI `store:false`는 모든 저장이나 데이터 보관을 면제한다는 의미가 아닙니다.
- OpenAI·Claude의 실제 유료 호출은 하지 않고, 요청 구조 및 응답 파싱을 테스트했습니다. **Cloud Functions의 실제 호출과 OAuth 로그인은 운영 계정 연결 후 별도로 확인**하세요.

## 안드로이드에서 빠르게 기록
- 폰: 화면 아래 메뉴, 시험실 칸을 누른 뒤 대역 바로가기 → 사진 선택 → 화면 아래에서 저장. SSID·채널·dBm은 필요할 때만 펼칩니다. **저장 후 다음 실**로 같은 교시의 다음 시험실을 열 수 있습니다.
- 태블릿: 2.4/5/6 GHz 사진과 관측값을 세 열로 나란히 보여줍니다.
- 393px 휴대폰 화면과 800px 태블릿 화면을 Chromium으로 테스트했습니다. Android 실제 기기나 제조사 사진 선택 앱에서 실기기 테스트는 별도로 권장합니다.

## 시험 당일에 쓰는 순서
- **시험실·SSID → 시험실 추가**: 실 이름과 공통 SSID 입력. 대역별 칸에 다른 SSID가 필요하면 별도로 표시합니다. 공통 SSID가 있어도 특정 대역을 사용하지 않으면 그 칸에서 '해당 대역 미사용'을 고릅니다.
- **날짜·교시 → 여러 교시**: 아래처럼 붙여 넣거나 한 칸씩 추가합니다. 설정된 시간은 한국시간입니다.
  ```text
  1교시,09:00,09:50
  2교시,10:05,10:55
  3교시,11:10,12:00
  ```
- **점검표**에서 날짜를 고르고 교시 아래 시험실을 먼저 선택 → 대역별 사진 1장씩(최대 3장) → 저장. PNG/JPG/WebP를 받으며, 읽기 쉽게 최대 1,900px로 줄여 JPEG로 저장하고 원본 메타데이터를 제거합니다. 숫자는 화면에서 읽을 수 있을 때만 직접 입력하거나 AI 판독을 참고합니다. Chrome 최신 버전을 권장합니다.
- AI 없이도 기준 SSID 미검출(담당자가 선택), 약한 신호(≤ −75dBm), 동일 SSID 직전 대비 10dB 이상 하락, 채널 변경을 분리해 표시합니다. 채널 변경은 장애 확정이 아닙니다. 비교 시 되도록 **같은 기기·같은 자리·같은 방향**에서 측정하세요. 대역 미사용/미검출 기록도 점검 완료로 집계합니다. AI 판독은 스크린샷의 눈금과 상황에 따라 틀릴 수 있으며 시험망 라우팅·속도·실제 연결은 별도 확인이 필요합니다.
- CSV는 선택 날짜 텍스트 백업이고 사진 파일은 포함하지 않습니다. 이전 사진을 교체하거나 명시적으로 제거하면 기존 파일은 저장 성공 후 삭제합니다. 예전 시험 기록은 시험실/교시를 아카이브해도 유지됩니다. 데이터 보존 기간 및 일괄 정리는 학교 관리자가 정하세요.
- 여러 교시 입력은 개별 문서를 순서대로 저장합니다. 연결이 끊기면 이미 저장된 교시만 남을 수 있으니 새로고침으로 확인한 뒤 빠진 줄만 다시 추가하세요.

## 참고
- [Firebase Google 로그인](https://firebase.google.com/docs/auth/web/google-signin)
- [Firebase 보안 규칙의 인증 확인](https://firebase.google.com/docs/rules/rules-and-auth)
- [Firebase Storage 다운로드 및 CORS](https://firebase.google.com/docs/storage/web/download-files)
- [Firebase Callable Functions](https://firebase.google.com/docs/functions/callable)
- [GitHub Pages 게시 방식](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

테스트: `node --test tests/core.test.mjs tests/providers.test.cjs`. Chromium·Python Playwright가 있으면 로컬 데모 서버를 연 뒤 `DEMO_URL=http://localhost:8000/ CHROMIUM=실행파일경로 python3 tests/browser_demo.py`로 모바일 흐름을 확인할 수 있습니다. 보안 규칙 연동 테스트는 Firebase Emulators와 `@firebase/rules-unit-testing`, `firebase`가 설치된 환경에서 `firebase emulators:exec --project demo-exam-wifi --only firestore,storage "node tests/firebase-rules.test.cjs"`로 실행합니다.

### Firebase Auth에서 로그인 자체를 제한하려면

기록 열람 권한은 Firestore의 `access/{이메일}` 문서에서 관리합니다. Google 계정의 신규 가입·로그인 단계에서도 거절하려면, Firebase Authentication with Identity Platform과 Blaze를 사용하는 프로젝트에 아래 두 차단 함수를 배포하세요. 배포된 인증 차단 함수는 삭제하기 전에 Identity Platform에서 연결을 해제해야 합니다.

실제 허용 이메일은 공개 저장소가 아니라 로컬 `functions/.env.<프로젝트ID>`에 `EXAMWIFI_ALLOWED_GOOGLE_EMAILS` 변수로 쉼표로 구분해 설정하세요. 두 허용 목록은 함께 관리하세요.

```sh
firebase deploy --project PROJECT_ID --only functions:examwifiBeforeCreate,functions:examwifiBeforeSignIn
```

Identity Platform에서 두 트리거가 등록되었는지 확인한 후에 웹 앱을 연결하세요.

### 스크린샷 여러 장 등록
- 점검 기록에서 **사진 여러 장 선택**으로 최대 3장을 순서와 관계없이 고릅니다.
- AI 설정에 키를 적용한 경우 **AI로 대역 판독**을 눌러 선택 탭 기준으로 분류합니다. 중복되거나 확인이 어려우면 대역을 직접 지정할 수 있습니다.
- **확인한 사진 배치 → 기록 저장**으로 등록합니다. 대역 카드에는 모든 AI 판독값과 잘림 표시가 나오고, 비교에 쓸 기준 SSID는 자동으로 우선합니다. 직접 수정은 필요한 경우에만 펼쳐 쓰면 됩니다.
- **저장된 기록 AI 분석**은 요약·대역별 판독·비교·조치·한계를 저장합니다. 불완전한 새 응답은 기존 분석을 덮어쓰지 않습니다.

### 날짜별 교시와 시험 감독
- **날짜·교시**에는 고른 날짜의 교시만 표시되며, 날짜마다 시간을 다르게 정할 수 있습니다.
- 점검표에서 한 칸을 열어 **시험 과목 · 감독 배정**을 저장합니다. 이 정보는 Wi‑Fi 사진을 올리지 않아도 별도로 저장됩니다.
- **설정**에서 CSV·마크다운 양식을 받거나 같은 열 제목이 있는 엑셀 범위를 복사합니다. 붙여넣기 또는 파일 선택 → **반영 미리보기** → **이대로 반영** 순서입니다. 기존 과목·감독 칸이 비어 있으면 값을 유지하고, 기존 교시 시간 변경과 신규 시험실은 미리보기에 표시합니다. AI에는 전송하지 않습니다.

### AI 키 기억과 기기 SSID 설명
**설정 → AI 분석 설정**에서 **이 브라우저에서 키와 모델 기억**을 체크하면 현재 브라우저의 로컬 저장소에 로그인 계정·제공사별로 기억합니다. Firebase에 저장하거나 기기 간에 동기화하지 않습니다. 공유 브라우저나 같은 도메인에 신뢰하지 않는 앱이 있으면 쓰지 마세요. 분석에서는 잘 알려진 프린터 Wi-Fi Direct와 에어컨 등 가전·스마트홈 SSID의 가능한 용도를 별도로 설명하며, 이름만으로 제품이나 장애를 단정하지 않습니다.

### 스크린샷 크게 보기
스크린샷을 누르면 같은 화면에서 크게 보거나 원본 크기로 볼 수 있습니다. 이미 내려받은 사진은 같은 로그인 탭에서 다시 열 때 메모리 캐시를 사용합니다. 학교 사진은 기기에 영구 캐시하지 않으며, 로그아웃·새로고침·탭 종료 시 캐시가 비워집니다.

교시를 목록에서 빼려면 **날짜·교시 → 삭제**를 누릅니다. 영구 삭제하지 않고 휴지통으로 옮기므로, 같은 화면의 **휴지통 → 복원**에서 사진·AI 분석·감독 정보를 포함한 기존 기록을 그대로 되돌릴 수 있습니다.

시험이 없는 교실은 점검표 칸을 열고 **시험 과목 · 감독 배정 → 시험 없음**으로 표시합니다. CSV·엑셀 붙여넣기·마크다운 표에서도 과목명에 `시험없음` 또는 `시험 없음`을 넣으면 같은 상태로 들어갑니다. 시험 없음은 회색으로 표시되고 점검 대상 칸 수에서 제외됩니다. 그 외에는 학년과 관계없이 1~4반은 옅은 하늘색, 5~6반은 옅은 분홍색입니다.

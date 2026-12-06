# 내일 쓰려면
1. Firebase **Google 로그인 / Firestore / Storage**를 준비합니다.
2. Firestore `access` 컬렉션에 담당자 Google 이메일을 문서 ID로 추가하고 `enabled = true`(boolean)로 저장합니다.
3. Firebase 웹 앱 설정을 `docs/config.mjs`에 넣고 `firestore.rules`와 `storage.rules`를 배포합니다. Firebase Authorized domains와 Storage CORS에 GitHub Pages 호스트도 등록합니다.
4. [Settings → Pages](https://github.com/progh2/examwifi/settings/pages)에서 **Deploy from a branch → main → /docs → Save**를 선택합니다. 배포되면 [데모](https://progh2.github.io/examwifi/?demo=1)를 열 수 있습니다.
5. 사이트에서 시험실과 SSID를 넣고 **날짜·교시 → 여러 교시**에 시간표를 등록합니다. 시험실을 고른 후 2.4/5/6GHz 사진을 한 장씩 올립니다.

**우선 AI 없이 시작해도 됩니다.** 학교 정책이 허용하고 Firebase Function을 배포했다면 `aiEnabled = true`로 바꾸고, 사이트의 AI 설정에서 OpenAI 또는 Claude 키를 넣으세요. API 키를 깃허브나 채팅에 올리지 마세요.

자세한 명령과 CORS 예시는 `README.md`에 있습니다. 연결 전 데모로 볼 때는 압축을 푼 폴더에서 `python3 -m http.server 8000 --directory docs` 실행 후 `http://localhost:8000/?demo=1`을 여세요.

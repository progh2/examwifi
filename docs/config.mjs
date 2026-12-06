// Firebase 웹 앱 설정은 공개용 식별자입니다. OpenAI·Claude 키를 여기 넣지 마세요.
// 웹 앱 설정이 없으면 기본 화면은 미연결 상태로, ?demo=1에서만 데모가 실행됩니다.
export const firebaseConfig = null;
// 예시:
// export const firebaseConfig = {apiKey:"...",authDomain:"프로젝트.firebaseapp.com",projectId:"...",storageBucket:"프로젝트.firebasestorage.app",messagingSenderId:"...",appId:"..."};
export const functionsRegion = "asia-northeast3";
export const aiEnabled = false; // Cloud Function 배포 후 true
export const defaultModels = {openai:"gpt-4.1-mini",anthropic:"claude-haiku-4-5"};

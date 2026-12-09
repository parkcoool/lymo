<img width="1024" height="500" alt="graphic" src="https://github.com/user-attachments/assets/aa177568-e53d-4804-8de1-4645237a80cb" />

## ▶️ 사용하기

Lymo는 아직 Android 기기에서만 사용할 수 있어요.

<a href="https://play.google.com/store/apps/details?id=com.parkcool.lymoapp"><img src="https://github.com/user-attachments/assets/0f7502cb-51b0-494a-b4e4-6e71c1dbbc0e" width="200"></a>


## 📌 프로젝트 소개

<img width="1024" height="500" alt="detail-01" src="https://github.com/user-attachments/assets/ab722e15-ffd5-425d-b313-8e96287ec51c" />

<img width="1024" height="500" alt="detail-02" src="https://github.com/user-attachments/assets/760b1d59-9d72-44af-95fc-4c609ea8e995" />

<img width="1024" height="500" alt="detail-03" src="https://github.com/user-attachments/assets/86a3ffae-e5ca-442c-a570-6698c03fa2e4" />

## 👤 기여

| [![parkcoool](https://github.com/parkcoool.png)](https://github.com/parkcoool) | [![parkcoool](https://github.com/parkcoool.png)](https://github.com/parkcoool) | [![parkcoool](https://github.com/parkcoool.png)](https://github.com/parkcoool) | [![parkcoool](https://github.com/parkcoool.png)](https://github.com/parkcoool) |
|:-----------------------------------------------------------------------------------------------:|:-----------------------------------------------------------------------------------------------:|:-----------------------------------------------------------------------------------------------:|:-----------------------------------------------------------------------------------------------:|
| [박시원](https://github.com/parkcoool) |  [박시원](https://github.com/parkcoool) |  [박시원](https://github.com/parkcoool) |  [박시원](https://github.com/parkcoool) |
| 📱 Android | 🤖 백엔드 | 🎨 디자인 | 📄 기획 |

## 🛠️ 기술 스택

![React Native](https://img.shields.io/badge/react_native-%2320232a.svg?style=for-the-badge&logo=react&logoColor=%2361DAFB)
![Expo](https://img.shields.io/badge/expo-1C1E24?style=for-the-badge&logo=expo&logoColor=#D04A37)
![React Query](https://img.shields.io/badge/-React%20Query-FF4154?style=for-the-badge&logo=react%20query&logoColor=white)
![Firebase](https://img.shields.io/badge/firebase-a08021?style=for-the-badge&logo=firebase&logoColor=ffcd34)

## 로컬 개발

Node.js 22를 사용합니다. Android Studio에서 Android SDK 36과 프로젝트의 Gradle이 요구하는 NDK를 설치합니다. Expo 개발 빌드를 사용하며 Android Gradle에는 JDK 17이 필요합니다. Firebase 에뮬레이터에는 JDK 21을 사용합니다.

```sh
npm ci
npm run verify
npm run verify:load --workspace=@lymo/functions
```

루트의 `npm ci`가 Reanimated의 Android 빌드에 Worklets Prefab 연결을 적용합니다. 설치 스크립트를 생략한 경우에는 Android 빌드 전에 `npm run postinstall`을 실행합니다.

### Firebase와 Android 에뮬레이터

첫 터미널의 `JAVA_HOME`을 JDK 21 경로로 설정합니다. Functions를 빌드하고 로컬 에뮬레이터를 엽니다. 예시 데이터의 홈과 해석에는 실제 외부 서비스 키가 필요 없습니다.

`demo-*` 프로젝트의 Functions 에뮬레이터는 외부 호출 없이 예시 데이터로 동작합니다. 실제 Firebase 프로젝트로 로컬 에뮬레이터를 실행하고 해당 프로젝트를 사용할 수 있는 ADC를 설정하면 Vertex AI 연동을 별도로 실측할 수 있습니다.

```sh
if [ ! -e apps/functions/.secret.local ]; then
  printf '%s\n' SPOTIFY_CLIENT_SECRET=demo > apps/functions/.secret.local
fi
npm run build --workspace=@lymo/functions
npm run be:start -- --project demo-lymo --only auth,database,firestore,functions
```

두 번째 터미널에서 이 저장소의 루트로 이동합니다. 이 터미널의 `JAVA_HOME`을 JDK 17 경로로 설정합니다. Android Studio로 빌드할 때는 **Gradle JDK**에서도 17을 선택합니다. 테스트 데이터를 만들고 Android 에뮬레이터가 켜진 상태에서 앱을 설치합니다.

```sh
node apps/functions/scripts/seed-demo.mjs
export GOOGLE_SERVICES_JSON="$PWD/apps/frontend/config/google-services.demo.json"
export EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=10.0.2.2
npm run android:prebuild --workspace=@lymo/frontend
npm run android --workspace=@lymo/frontend
```

홈에서 **달빛 산책**을 열어 해석과 좋아요를 확인합니다. 재생 연동과 이모지를 확인하려면 Android 음악 앱에서 재생할 곡의 제목, 가수, 길이를 시드 명령의 인자로 줍니다. 길이는 초 단위 정수로 소수점을 버립니다. 알림 접근을 켜고 같은 곡을 재생한 뒤 홈의 **기기와 연동하기**를 누릅니다.

```sh
node apps/functions/scripts/seed-demo.mjs "곡 제목" "가수" 180
```

이전 버전에서 생성한 `apps/frontend/android`가 남아 있으면 `android:prebuild`에 `-- --clean`을 붙여 다시 생성합니다.

Android 기기에서 USB로 연결할 때는 `adb reverse`로 8081, 8080, 9099, 9000, 5001을 Mac에 연결하고 `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=127.0.0.1`을 사용합니다. 에뮬레이터 포트 설정은 `firebase.json`에 있습니다. 에뮬레이터 자동 테스트는 해당 포트에서 실행 중인 에뮬레이터를 종료한 뒤 실행합니다.

```sh
npm run build --workspace=@lymo/functions
npm run test:emulator
```

### AI 모델과 모의 검증

모델 ID와 프롬프트 버전은 [`aiModels.ts`](apps/functions/src/config/aiModels.ts)에서 관리합니다.

| 생성 작업 | 제공 경로 | 모델 |
|---|---|---|
| 가사 번역, 단어 해설 | Vertex AI Global | `gemini-3.8-flash` |
| 곡 개요, 문단 해설 | Vertex AI Global | `gemini-3.8-flash` |
| 문단 나누기, 인사이트 알림 | Vertex AI Global | `gemini-3.5-flash-lite` |

여섯 호출은 Genkit 1.45의 Vertex AI 플러그인에서 `global` 리전과 `v1beta1` Interactions API를 사용합니다. 프로젝트는 Firebase 런타임의 `GCLOUD_PROJECT`에서 가져오고, 인증에는 Functions 런타임 서비스 계정의 Application Default Credentials(ADC)를 사용합니다. 운영 프로젝트에서 Vertex AI API 및 결제를 켜고, 런타임 계정에 Interactions 생성 권한(`aiplatform.interactions.create`)과 요청의 쿼터 프로젝트 사용 권한(`serviceusage.services.use`)이 있는지 확인합니다. [Google Cloud ADC](https://docs.cloud.google.com/gemini/platform/models/start/gcp-auth)

곡 개요와 문단 해설은 검색과 구조화 응답으로 먼저 요청합니다. 실패 시 검색을 유지한 채 JSON을 요청하고 서버에서 검증합니다. 알림에서 외부 사실은 Android가 출처를 열 수 있고 문장 전체에 HTTPS 근거가 붙을 때만 표시합니다. 곡 개요, 문단 해설, 알림 모두 Google 검색 제안이 응답에 포함되면 외부 사실을 빼고 가사 해석만 남깁니다. 가사에서 뒷받침할 내용이 없으면 알림을 보내지 않습니다.

```sh
node --test tests/server/providerTransport.unit.test.cjs
```

모의 검증은 Genkit 1.45의 HTTP 전송을 가로채 Vertex AI Global Interactions 경로, OAuth 인증, `tools`, `response_format`을 확인합니다. 인용 정보는 텍스트 응답의 `annotations`에 있습니다. [Google 검색 근거 문서](https://aistudio.google.com/docs/google-search) · [구조화 응답과 도구](https://aistudio.google.com/docs/structured-output#tools) · [Vertex GenerateContent 응답](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/reference/rest/v1/GenerateContentResponse)

실제 모델을 검증할 때는 공급자별 요청 수락 여부, 응답 검증 통과율, 사실 문장 전체에 출처가 붙는 비율, 출처 확인에서 제외되는 비율을 기록합니다. 곡 길이와 언어별 지연 시간, 토큰 사용량, 검색 비용도 측정합니다. 모의 테스트는 공급자의 실측 결과를 포함하지 않습니다.

## Firebase 배포

운영 앱은 실제 Firebase 프로젝트의 Android 설정 파일을 `GOOGLE_SERVICES_JSON`으로 지정합니다. Firebase의 익명 로그인을 켭니다. App Check에 배포 앱 서명의 SHA-256을 등록하고 Play Integrity를 연결합니다. 운영 Firebase 설정으로 디버그 앱을 검증할 때는 로그에 출력되는 디버그 토큰을 Firebase 콘솔에 등록합니다. `demo-lymo` 디버그 빌드는 로컬 Firebase로 연결합니다.

함수는 프로젝트 설정에서 Realtime Database 주소를 읽습니다. 기본 지역은 `us-central1`입니다. 다른 위치는 `LYMO_DATABASE_REGION`이나 `LYMO_DATABASE_URL`로 지정합니다. Spotify Client ID는 `SPOTIFY_CLIENT_ID`에 설정합니다. Firebase Secret Manager에 `SPOTIFY_CLIENT_SECRET`을 등록합니다.

배포 워크플로의 GitHub 저장소 비밀값은 `FIREBASE_PROJECT_ID`와 `FIREBASE_SERVICE_ACCOUNT_KEY`입니다. 서비스 계정에는 Functions, Firestore 색인과 규칙, Realtime Database 규칙을 배포할 권한이 필요합니다.

### 기존 설치 앱이 있는 프로젝트의 첫 전환

1. 변경을 `main`에 합치기 전에 GitHub 저장소 변수 `FIREBASE_PAUSE_AUTO_DEPLOY=true`를 설정합니다. 합친 뒤 **Deploy Firebase**에서 `prepare-upgrade`를 수동으로 실행합니다. 새 곡 조회와 알림 함수, 홈 요약 함수, Firestore 색인이 배포됩니다. 인기 곡 색인은 기존 앱의 `tracks`와 새 앱의 `trackSummaries` 양쪽에 유지합니다. 기존 `retrieveTrack`, `retrieveTrackNoti`, `onStoryRequestCreate`와 데이터 규칙은 이 단계에서 유지됩니다.
2. 인기 곡 색인이 사용 가능해질 때까지 기다립니다. Admin 권한으로 Firestore의 `maintenance/trackSummariesV1` 문서에 `complete: true`가 표시되는지 확인합니다. `skippedCount`가 0보다 크면 Functions 로그에서 `Track cannot be included in summary backfill`을 찾아 빠진 곡 ID를 확인합니다. 새 Android 빌드에 필요한 Play Integrity 설정을 확인합니다. 기존 앱이 호출하는 Firebase 제품 전체의 App Check 적용 여부는 이 단계에서 바꾸지 않습니다.
3. 새 Android 빌드를 배포할 준비가 되면 **Deploy Firebase**의 `cutover-upgrade`를 실행합니다. 앱의 직접 쓰기를 차단하는 규칙이 먼저 적용됩니다. 이어서 새 함수만 이름을 지정해 배포합니다. 새 앱의 해석 요청은 `storyRequestsV2`로 분리됩니다. 이 단계부터 예전 앱의 해석 생성, 좋아요, 조회수, 반응처럼 클라이언트가 직접 쓰는 기능은 새 앱으로 업데이트해야 합니다. 전환 워크플로가 성공하면 새 Android 빌드를 출시합니다.
4. 출시한 앱으로 곡 조회, 해석 생성, 반응, 알림이 동작하는지 확인합니다. 기존 함수 호출이 끝난 뒤 운영자가 아래 절차로 기존 함수만 정리합니다. 이후 `FIREBASE_PAUSE_AUTO_DEPLOY`를 제거합니다. 다음 `main` 변경부터 다시 전체 자동 배포가 실행됩니다.

전환 전까지 예전 앱은 기존 함수와 규칙을 사용합니다. 예전 곡 조회와 알림 함수에는 정리 전까지 새 App Check와 호출 제한이 적용되지 않습니다. 예전 함수에 남아 있던 집계와 알림 동작도 이 기간에 이어집니다. 전환 후에도 예전 앱은 기존 곡과 공개된 해석을 읽을 수 있습니다. 예전 앱에서 보낸 새 해석 요청이나 저장 중이던 직접 쓰기는 새 규칙이 적용되면 이어지지 않습니다.

### 예전 함수 정리

아래 명령은 운영 프로젝트의 함수를 삭제합니다. `functions:list`에서 프로젝트 및 함수 이름과 지역을 확인한 뒤 삭제 대상을 승인합니다. 구버전 호출이 남아 있으면 해당 함수는 유지하고 자동 전체 배포는 일시 정지 상태로 둡니다.

```sh
: "${FIREBASE_PROJECT_ID:?운영 Firebase 프로젝트 ID를 설정하세요}"
npm exec -- firebase functions:list --project "$FIREBASE_PROJECT_ID"
npm exec -- firebase functions:delete default:onStoryRequestCreate --region us-central1 --project "$FIREBASE_PROJECT_ID"
npm exec -- firebase functions:delete default:retrieveTrack default:retrieveTrackNoti --region asia-northeast3 --project "$FIREBASE_PROJECT_ID"
```

전환 워크플로는 `functions:default:<함수 이름>`으로 대상을 지정합니다. 전체 `functions` 배포에서는 운영 프로젝트에만 남아 있는 함수도 삭제 대상으로 계산합니다. Firebase CLI는 비대화식 배포에서 이런 함수가 남아 있으면 실패합니다. 이전 함수를 정리한 뒤 전체 자동 배포를 재개합니다.

해석 요청이 5분 30초 이상 진행되지 않으면 같은 곡의 해석을 다시 시도할 수 있습니다.

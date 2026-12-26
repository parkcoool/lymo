# 개발 앱을 내 컴퓨터에서 실행하기

[문서 목록](README.md) · [재생 연동 테스트](../tests/android/README.md) · [배포 방법](operations.md)

목표는 **운영 키 없이 가상 곡 ‘달빛 산책’을 여는 것**입니다. 아래 명령은 `archive/v1` 저장소 루트에서 실행합니다. 이 앱에는 Android 네이티브 모듈이 있어 Expo 개발 빌드를 사용합니다.

## 준비

| 도구 | 확인한 환경 | 용도 |
| --- | --- | --- |
| Node.js와 npm | Node.js 22.24.0, npm 10.9.11 | TypeScript 파일을 직접 읽는 테스트가 있어 22.18 이상 22.x 사용 |
| JDK 21 | Firebase CLI는 저장소의 15.38.1 사용 | Firestore 등 에뮬레이터 |
| JDK 17 | Android Studio의 Gradle JDK도 같은 버전 | Android 빌드와 무음 세션 테스트 |
| Android SDK | SDK 36, Build Tools 36.0.0, NDK 27.1.12297006 | `adb`, `aapt2`, 네이티브 컴파일 |
| 전용 Android 가상 기기 | Android 13, Pixel 6에서 확인 | 개인 계정과 분리한 화면 검사 |
| Bash와 Python 3.9 이상 | 화면 검사를 실행할 경우 | 가상 기기 자동 조작 |

터미널마다 원하는 JDK를 `JAVA_HOME`으로 지정하고 `$JAVA_HOME/bin`을 `PATH` 앞에 둡니다. `java -version`으로 확인합니다. macOS에서 `ANDROID_HOME`은 보통 `$HOME/Library/Android/sdk`입니다. `$ANDROID_HOME/platform-tools`에 있는 `adb`도 경로에 추가합니다.

## 1. 먼저 자동 검사

```sh
node -v
npm -v
npm ci
export GOOGLE_SERVICES_JSON="$PWD/apps/frontend/config/google-services.demo.json"
npm run verify
npm run verify:load -w @lymo/functions
```

`npm run verify`는 린트, 앱과 서버의 타입 검사, Expo Android 번들, Functions 빌드와 단위 테스트를 실행합니다. APK 생성과 Firebase 통합 검사는 아래에서 따로 진행합니다. 서버 코드를 고친 뒤 단위 테스트만 돌릴 때도 `npm run build -w @lymo/functions`로 컴파일된 코드를 갱신합니다.

Android 13에서 큰 글씨로 가사를 스크롤하면 `ViewGroup.dispatchGetDisplayList`에서 앱이 종료되는 문제를 재현했습니다. Reanimated 4.2.3과 Worklets 0.7.4를 함께 고정해 [화면을 그리는 도중 레이아웃 변경을 미루는 수정](https://github.com/software-mansion/react-native-reanimated/pull/9072)을 적용했습니다. Android용 개발 클라이언트를 다시 빌드해야 합니다. Expo SDK 54가 추천하는 두 버전 범위만 `expo.install.exclude`에 등록했습니다. SDK를 올릴 때 [호환표](https://docs.swmansion.com/react-native-reanimated/docs/guides/compatibility)를 대조하고 이 예외를 다시 검토합니다. `npm ls react-native-reanimated react-native-worklets`로 각 패키지가 한 버전만 설치됐는지 확인합니다.

루트의 [설치 스크립트](../scripts/use-worklets-prefab.mjs)가 Reanimated의 CMake 설정에서 Worklets 라이브러리 경로를 맞춥니다. 설치 스크립트를 생략했다면 `npm run postinstall`을 실행합니다. 경로가 달라졌다는 오류가 나오면 설치한 버전의 CMake 설정과 Prefab 산출물을 먼저 살펴봅니다.

## 2. Firebase 검증과 실행

**첫 번째 터미널**에서 JDK 21을 사용합니다. 별도 테스트용 복제본이라면 로컬 비밀값 파일이 없는 경우에만 아래 예시 값을 만듭니다. 기존 파일을 덮어쓰지 않습니다.

```sh
if [ ! -e apps/functions/.secret.local ]; then
  printf '%s\n' SPOTIFY_CLIENT_SECRET=demo > apps/functions/.secret.local
fi
npm run build -w @lymo/functions
npm run test:emulator
npm run be:start -- --project demo-lymo --only auth,database,firestore,functions
```

마지막 명령이 실행된 터미널은 그대로 둡니다. `test:emulator`는 자체 에뮬레이터를 띄웠다가 종료합니다. 이미 서버를 실행했다면 같은 포트를 쓰므로 둘 중 하나만 실행합니다.

`demo-lymo`와 Functions 에뮬레이터 조건이 함께 맞을 때만 [데모 처리](../apps/functions/src/config/firebaseRuntime.ts)를 사용합니다. 이 모드에서는 외부 음악 검색과 실제 모델 호출을 생략합니다. 테스트에 쓸 데이터는 다음 단계에서 넣습니다. 운영 프로젝트의 관리자 키 파일은 필요 없습니다.

## 3. 가상 기기에 앱 설치

**두 번째 터미널**에서 JDK 17을 사용합니다. Android Studio에서 전용 가상 기기를 실행합니다. `adb devices`에서 확인한 가상 기기의 번호를 아래 `device` 값에 입력합니다.

```sh
adb devices
device=emulator-5554
node tests/android/seed.mjs
export GOOGLE_SERVICES_JSON="$PWD/apps/frontend/config/google-services.demo.json"
export EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=10.0.2.2
npm run android:prebuild -w @lymo/frontend
(
  cd apps/frontend/android
  ./gradlew :media-notification-listener:testDebugUnitTest :app:assembleDebug
)
apk=apps/frontend/android/app/build/outputs/apk/debug/app-debug.apk
adb -s "$device" install -r "$apk"
adb -s "$device" reverse tcp:8081 tcp:8081
npm run start -w @lymo/frontend -- --dev-client --localhost --port 8081
```

이미 사용 중인 Metro가 있다면 하나만 실행합니다.

## 4. 화면에서 확인

**세 번째 터미널**에서 같은 가상 기기를 지정합니다.

```sh
device=emulator-5554
adb -s "$device" shell am start -W -a android.intent.action.VIEW \
  -d 'lymoapp://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081' com.parkcool.lymoapp
```

Expo의 첫 개발 안내가 나타나면 **Continue**를 누른 뒤 개발 메뉴에서 **Close**를 누릅니다. 인기 곡이나 신규 등록 목록에서 **달빛 산책**을 누릅니다. 곡 설명, 가사, 번역이 보이면 앱과 로컬 데이터베이스가 연결된 상태입니다. [무음 세션 자동 검사](../tests/android/README.md)로 넘어가면 노래 파일 없이 연동, 탐색, 반응과 일시정지를 확인할 수 있습니다.

알림 표시와 탭 이동도 확인할 때는 [알림 전용 실행 순서](../tests/android/README.md)를 따릅니다. 첫 번째 터미널의 마지막 명령과 두 번째 터미널의 예시 데이터 명령만 바뀝니다.

## 공유할 포트폴리오 만들기

Node.js 22.18 이상 22.x만 있으면 됩니다. 모노레포 전체를 설치하지 않아도 다음 두 명령을 실행할 수 있습니다.

```sh
npm run docs:check
npm run docs:portfolio
```

1. `dist/lymo-portfolio.html`을 브라우저에서 엽니다. 화면, 글, 조작 코드와 무음 영상 두 편이 이 파일 안에 있습니다. Google Play와 GitHub 링크를 따라갈 때만 인터넷이 필요합니다.
2. 첫 장의 **40초 시연 보기**로 [예시 곡부터 복습까지](assets/v1.1/tour.mp4), 두 번째 장의 **음악 연동 30초**로 [재생 중 가사와 싱크](assets/v1.1/live.mp4)를 확인합니다. 영상마다 이동할 수 있는 장면이 여섯 개씩 있습니다. 재생할 수 없는 환경에서는 [화면별 사용법](reader.md)을 참고합니다.
3. 두 번째 장의 그림과 **가사 설정 보기**를 눌러 확대합니다. 영상과 그림은 **닫기**나 Esc로 닫습니다. 세 번째 장의 모의 재생 막대에서 좌우 방향키로 0.1초씩 이동합니다. 마지막 장에서 버전별 측정 결과의 제목을 누르거나 키보드로 선택하고 Enter를 누르면 그래프가 접히거나 펼쳐집니다.
4. PDF가 필요하면 Chromium에서 **인쇄 → PDF로 저장**을 선택합니다. A4, 배율 100%, 여백 없음, 배경 그래픽 켜기, 머리글과 바닥글 끄기를 사용합니다. 한글 글꼴이 설치된 환경에서 4쪽인지 확인합니다.
5. 내용을 고칠 때는 [원본 HTML](portfolio.html), [스타일](portfolio.css), [동작](portfolio.js)을 편집한 뒤 파일을 다시 만듭니다. 공개해도 되는 예시만 사용합니다. [이전 발표용 MP4](assets/presentation.mp4)는 1.0 시기의 화면을 담았습니다.
6. 1.1.0의 막대는 [갤럭시 기록](evidence/galaxy-1.1.json)의 새 요청에서 기기 프레임의 상한 `visibleMs[1]`을 `--first`에 밀리초 단위로 넣습니다. 전체 완료는 별도로 관측한 `observerMs.FINISHED`를 초 단위로 표시합니다. 두 값을 서로 빼지 않습니다. 예전 [연동 기록](evidence/first-visible.json)은 `visibleByMs`와 `savedMs`를 각각 `--first`와 `--saved`에 넣습니다. 두 그래프의 입력과 출발점은 [측정 표](verification.md)에서 확인합니다.

## 개별 도구

| 하고 싶은 일 | 저장소 루트에서 실행 |
| --- | --- |
| 소스 검사 | `npm run lint`와 `npm run typecheck` |
| 서버 컴파일 후 앱과 서버 테스트 | `npm run build -w @lymo/functions && npm run test:unit` |
| 서버 진입점 초기 로딩 측정 | `npm run measure:functions` |
| 생성 단계 모의 검증 | [모델 테스트 명령](generation.md) |
| 문서 연결 확인 | `npm run docs:check` |
| 오프라인 포트폴리오 만들기 | `npm run docs:portfolio` |

Genkit에서 등록된 흐름만 볼 때는 아래처럼 별도 개발 진입점을 사용합니다. 호출할 함수의 데이터베이스도 로컬로 지정합니다. 실제 모델 호출에는 별도 운영 환경과 비용 검토가 필요합니다.

```sh
FUNCTIONS_EMULATOR=true GCLOUD_PROJECT=demo-lymo \
  FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_DATABASE_EMULATOR_HOST=127.0.0.1:9000 \
  npm run genkit:start -w @lymo/functions
```

## 막혔을 때

| 증상 | 확인할 곳 |
| --- | --- |
| 개발 앱에 곡이 안 보임 | 명령에 `--project demo-lymo`를 넣었는지, `node tests/android/seed.mjs`가 네 곡을 출력했는지 봅니다. |
| Metro가 열리지 않음 | `adb -s "$device" reverse --list`와 8081 포트를 확인합니다. |
| 인증이나 데이터 연결 실패 | [에뮬레이터 주소](../apps/frontend/src/core/emulatorHost.ts)와 [포트 설정](../firebase.json)을 봅니다. 인증 9099, 데이터베이스 9000, Firestore 8080, Functions 5001입니다. |
| 서버 초기화 뒤 로그인이 풀리지 않고 요청이 실패함 | 기존 가상 기기의 익명 로그인 정보가 새 서버에 없을 수 있습니다. 별도 새 가상 기기를 사용하거나 같은 데모 환경의 Auth와 데이터베이스를 함께 내보내고 다시 불러옵니다. |
| 앱이 이전 Firebase 환경을 사용함 | 빌드 전 `GOOGLE_SERVICES_JSON`을 다시 확인합니다. 별도 복제본에서 네이티브 폴더를 새로 생성합니다. 직접 편집한 Android 코드가 있다면 먼저 보존합니다. |
| `libworklets.so` 연결 실패 | JDK와 NDK 버전, `postinstall` 적용 여부를 확인합니다. 오래된 네이티브 출력과 새 패키지를 섞지 않습니다. |
| 알림 접근이나 무음 테스트가 실패함 | `ANDROID_HOME`과 Build Tools 버전, 테스트용 가상 기기 번호, 설치한 APK 경로를 확인합니다. 테스트는 실제 휴대폰에서 실행되지 않습니다. |

실행을 마치면 Metro와 Firebase 터미널에서 각각 Ctrl+C를 누릅니다. 포트 전달도 정리하려면 테스트한 가상 기기에 한해 `adb -s "$device" reverse --remove tcp:8081`을 실행합니다.

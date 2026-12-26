# 안드로이드 재생 연동 테스트

실제 Lymo 개발 앱에 **무음 MediaSession**을 연결한다. 음악 파일, 실제 계정, 스트리밍 앱은 필요 없다. 로컬 Firebase와 통신하는 개발 빌드만 사용한다.

## 준비

- Node.js 22.18 이상 22.x, Python 3.9 이상, Bash, Android SDK 36과 Build Tools 36.0.0이 필요하다.
- 전용 Android 가상 기기를 실행한다. Pixel 6, Android 13, 한국어 앱 화면에서 확인했다.
- [개발 환경](../../docs/development.md) 순서에 따라 로컬 Firebase 에뮬레이터와 Metro를 켠다. 가상 기기에 `google-services.demo.json`으로 빌드한 개발 APK를 설치한다.
- Expo의 첫 안내에서 **Continue**를 누른 뒤 개발 메뉴에서 **Close**를 누른다. 한국어 해설, 기본 싱크, 문단 표시 켜짐, 좋아요를 누르지 않은 상태에서 시작한다. 실제 휴대폰과 운영 프로젝트에서는 실행할 수 없다.

## 실행

저장소 루트에서 JDK 17을 사용한다. `adb devices`에 표시된 가상 기기 번호로 바꾼다.

```sh
node tests/android/seed.mjs
device=emulator-5554
adb -s "$device" reverse tcp:8081 tcp:8081
python3 tests/android/smoke.py "$device" apps/frontend/android/app/build/outputs/apk/debug/app-debug.apk
```

`seed.mjs`는 `127.0.0.1:8080`의 `demo-lymo`에 가상 곡 네 개와 예시 해설을 만든다. 집계는 유지한다. **달빛 산책**의 표지, 문장, 번역과 해설은 화면 검사용으로 만들었다. 하단의 제공자 표시는 앱의 기존 표시 양식을 그대로 사용한다. 외부 가사 서비스나 모델에서 가져온 결과가 아니다. [표지 제작 기록](session/artwork.md)도 함께 둔다.

## 성공 기준

| 흐름 | 앱에서 확인 | 저장소에서 확인 |
| --- | --- | --- |
| 곡 선택 → 설정 → 싱크 | 0.1초 앞당긴 뒤 앱 강제 종료, 다시 열어 값 확인, 초기화 | Android 앱의 설정 복원 |
| 좋아요 → 취소 | 두 버튼 상태를 순서대로 확인 | Firestore의 해설 좋아요가 1 증가 후 원복 |
| 기기와 연동하기 → 알림 없이 연동 → 이모지 | 0초에는 첫 줄, 31초에는 다섯째 줄이 선택됨. 단어 풀이와 번역이 보이고 멈추면 반응 버튼이 사라짐 | 같은 해설의 불꽃 반응 합계가 1 증가 |

성공하면 세 줄의 `PASS`가 출력된다. 로컬 조회와 이모지 기록은 에뮬레이터에 남는다. 테스트는 지정된 개발 APK와 설치본의 해시가 같은지 먼저 확인한다. 임시 서명으로 만든 별도 테스트 앱을 설치한 뒤 Lymo에 필요한 알림 접근을 켠다. 종료 시 테스트 앱을 제거하고 직접 켠 권한만 해제한다. 개발 앱은 종료된 상태로 남는다.

중간에 프로세스를 강제로 종료했다면 테스트용 가상 기기의 설정에서 Lymo 알림 접근 상태를 확인한다. `test.lymo.session`이 남아 있으면 가상 기기에서 이 테스트 앱만 제거한다. 다음 실행 전에 테스트 중 바뀐 싱크와 좋아요도 원래 상태로 맞춘다.

## 선택 검사 1. 알림 요청이 겹쳤을 때

Android 기기 없이도 실행할 수 있다. 위의 Firebase 에뮬레이터를 종료한다. 저장소 루트에서 JDK 21로 실행한다.

```sh
npm run build -w @lymo/functions
bash tests/android/notification/start.sh --check
```

[실행기](notification/start.sh)는 컴파일된 파일과 규칙을 임시 폴더로 복사한다. `demo-lymo`와 로컬 에뮬레이터에서만 [고정된 모델 응답](notification/model.cjs)을 사용한다. 배포 코드와 운영 인증 파일을 수정하지 않는다. 이 모드에서는 예시 데이터를 넣고 검사를 마친 뒤 에뮬레이터와 임시 폴더를 정리한다.

[검사 코드](notification/burst.mjs)가 로컬 익명 계정 하나로 같은 요청을 0초, 0.66초, 1.05초에 보낸다. 모델은 최소 1.5초 기다린다. 같은 진행 중 문서에 구독 두 건이 붙어야 답한다. 15초 더 기다려도 확인되지 않으면 실패한다. 이렇게 해야 이미 끝난 결과의 재사용만으로는 통과할 수 없다. 세 응답이 모두 같은 곡과 문장을 가리키고, 임시 기록 파일에서 모델 진입이 한 번만 확인되면 통과한다. 다른 알림 요청이 섞이지 않도록 별도 서버를 사용한다.

## 선택 검사 2. 알림을 눌러 해석 열기

Android 13 이상 전용 가상 기기와 알림 이력이 없는 새 데모 설치가 필요하다. 처음에는 앱의 인사이트 알림이 꺼져 있어야 한다. 이전에 알림을 받았거나 표시하지 않기로 기록된 곡은 같은 조건에서 다시 나오지 않을 수 있다.

1. [개발 환경](../../docs/development.md)의 첫 번째 터미널에서 마지막 `npm run be:start …` 대신 아래 명령을 사용한다. JDK 21을 사용한다. `--check`는 붙이지 않는다.

   ```sh
   npm run build -w @lymo/functions
   bash tests/android/notification/start.sh
   ```

2. 에뮬레이터가 준비되면 두 번째 터미널의 데이터 입력 명령을 `node tests/android/seed.mjs --notification`으로 바꾼다. 알림 점수를 0으로 고정하는 일반 예시와 달리 테스트 모델을 호출할 수 있다. APK 설치와 Metro 실행 방법은 같다.
3. Expo 개발 안내를 닫는다. 세 번째 터미널에서 JDK 17, 같은 APK와 가상 기기를 지정한다.

   ```sh
   device=emulator-5554
   adb -s "$device" reverse tcp:8081 tcp:8081
   python3 tests/android/smoke.py "$device" apps/frontend/android/app/build/outputs/apk/debug/app-debug.apk --notification
   ```

앞의 세 검사 다음에 설정에서 **인사이트 알림 → 항상**을 누른다. 앱을 뒤로 보낸 뒤 무음 세션을 재생한다. [알림](../../docs/assets/notification.png)을 누르면 ‘달빛 산책’의 해석과 좋아요가 보여야 한다. 성공하면 총 네 줄의 `PASS`가 출력된다.

테스트가 켠 알림 게시 권한과 알림 접근은 끝날 때 해제한다. 도중에 수신이나 이동 검사가 실패해도 **없음**을 선택하고 앱의 동의 값이 꺼졌는지 확인한다. 프로세스를 강제 종료하거나 기기 연결이 끊기면 자동 복구가 끝나지 않을 수 있다. 수신 이력과 로컬 조회는 남는다. 다시 점검할 때는 전용 가상 기기의 검사 전 스냅샷을 사용한다.

## 선택 검사 3. 첫 해석과 가사 자동 이동

깨끗한 로컬 Firebase와 가상 기기 한 대를 사용한다. 익명 계정은 이 앱의 계정 한 개만 있어야 한다. 함수 빌드와 일반 예시 입력을 먼저 끝낸다. 위의 알림 검사와 따로 실행한다.

```sh
device=emulator-5554
adb -s "$device" reverse tcp:8081 tcp:8081
python3 tests/android/smoke.py "$device" apps/frontend/android/app/build/outputs/apk/debug/app-debug.apk --opening
```

처음 세 항목을 검사한 뒤 [로컬 시나리오](opening.mjs)가 ‘달빛 산책’의 저장 해석을 잠시 치운다. 0초에 멈춘 무음 세션을 연동하고 3초에 같은 한 문장을 보낸다. 두 번의 검사에서 전체 해석을 담당하는 작업의 시작 순서만 바꾼다.

| 순서 | 확인할 동작 |
| --- | --- |
| 작업이 시작된 뒤 첫 문장이 도착 | 현재 가사가 화면에 걸쳐 있어도 개요를 읽을 수 있다. |
| 첫 문장이 먼저 도착하고 9초에 작업 시작 | 작업 시작 전에도 개요를 읽을 수 있다. |

[화면 검사기](observer/OpeningCheck.java)는 애니메이션이 끝날 때까지 기다리지 않고 화면에 보이는 예시 문장과 위치를 확인한다. 검사 시각은 단추를 누른 직후부터 측정한 상한이다. 실제 AI 속도를 측정하지 않는다. 13초에 저장 해석을 복구한다. 두 검사 모두 기존 번역과 현재 가사가 보이면 총 다섯 줄의 `PASS`가 출력된다.

전용 검사 APK 두 개는 가상 기기에서만 쓰고 마지막에 제거한다. 중단되면 앱을 종료하고 로컬 Firebase를 초기화한 뒤 예시를 다시 입력한다. 모델 호출과 운영 데이터 접근은 없다.

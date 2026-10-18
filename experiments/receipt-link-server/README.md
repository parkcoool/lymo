# 기기 접수 연결 로컬 서버 실험

YouTube Music 기기 기록을 Firebase 로컬 인증·함수·저장소에 접수한다. 곡 상태는 `awaiting_resolution`이다. 가사나 실제 곡 정보는 제공하지 않는다. 클라우드 배포는 지원하지 않는다.

## 실행

```sh
cd experiments/receipt-link-server
npm ci
npm ci --prefix functions
npm test
npm run test:swift
npm start
```

Node 22 실행 파일과 Firebase CLI는 이 폴더의 의존성으로 설치한다. Java 21과 Xcode의 Swift 도구가 필요하다. Firebase CLI·Functions·ULID·Node 패키지는 MIT 라이선스이며 Admin SDK는 Apache-2.0이다. 정확한 버전은 두 `package-lock.json`에 고정한다. Swift 전송은 Foundation과 Security를 사용하며 앱에 Firebase SDK를 추가하지 않는다.

`npm test`는 새 에뮬레이터에서 가상 입력을 검사한다. `npm run test:swift`는 앱의 실제 Swift 전송 코드를 Mac에서 실행한다. 합성 입력 검사이며 음악 앱 공유나 실제 iPhone 검증은 아니다. 검사 실행 중 에뮬레이터 서버가 이미 실행 중이면 먼저 종료한다. 첫 실행에는 에뮬레이터 파일을 내려받는다.

`npm start`는 `.emulator-data/`를 불러오고 종료할 때 저장한다. 첫 실행에는 가져올 데이터가 없다는 안내가 나올 수 있다. 이 폴더와 디버그 로그는 Git에서 제외한다. Firebase 에뮬레이터는 루프백에만 열린다. 실제 기기는 아래 별도 연결 창구를 사용한다.

## HTTP 경계

기본 주소는 `http://localhost:5001/demo-lymo-receipt/us-central1/receipts`다. Firebase 익명 ID 토큰을 `Authorization: Bearer`로 받는다.

- `POST /v2/receipts`: [접수 연결 계약](../../docs/contracts/receipt-link.md)의 다섯 필드를 받는다. 이번 실험은 `youtube_music`만 허용한다.
- `GET /v2/imports/{importId}`: 같은 소유자의 곡 확인 상태만 반환한다.
- `DELETE /v2/personal-data`: 공유 기록과 요청을 삭제한다. 소유자 차단 표식과 익명 인증 계정은 남는다. 같은 계정의 지연 요청은 거부한다.

요청 본문 상한은 2KiB다. 새 접수는 계정당 서버의 분 단위 구간에서 60회까지 허용한다. 같은 요청의 재전송은 기록을 갱신하지 않는다. 소유자·리소스와 소유자·요청 번호의 중복은 Firestore 트랜잭션으로 처리한다. 클라이언트의 Firestore 직접 접근은 보안 규칙으로 차단한다. v1 조회는 제공하지 않으므로 v2 기록이 v1 경계에 노출되지 않는다.

로컬 HTTP와 에뮬레이터 인증은 제품에서 사용하지 않는다. 인터넷 공개, 클라우드 배포와 비용은 승인 범위에 없다. 제품의 계정 삭제·악용 방어·HTTPS 정책은 후속 결정이다.

## 실제 iPhone 연결

```sh
npm run prepare:device
npm run start:device
```

Mac과 iPhone을 같은 신뢰할 수 있는 네트워크에 둔다. 준비 명령은 사용 가능한 사설 IPv4 네트워크가 하나일 때만 실행한다. Mac의 로컬 이름과 연결 키를 `.device-settings.json`과 앱의 `Server.local.xcconfig`에 기록한다. 두 파일은 Git에서 제외한다. 주소와 연결 키는 출력하지 않는다.

기기 창구는 해당 사설 주소의 5443 포트에서 필요한 인증·접수 경로만 전달한다. Firebase 계정 관리와 Firestore 직접 접근은 공개하지 않는다. 인증 경로에서는 Authorization 헤더를 전달하지 않으며 익명 가입과 갱신에 필요한 필드만 허용한다. 연결 키가 없거나 틀린 요청은 거부한다. 원본 요청과 인증 정보를 로그에 남기지 않는다. 이 실험의 HTTP와 연결 키를 제품 인증으로 사용하지 않는다.

새 설정으로 앱과 확장을 함께 빌드·설치한다. 기기의 로컬 네트워크 접근을 허용한다. 네트워크를 바꾸면 실행 중인 창구를 종료하고 준비 명령을 다시 실행한다. 연결 키와 로컬 이름이 그대로라면 앱을 다시 설치할 필요는 없다. 네트워크를 초기화한 뒤 Mac의 로컬 이름을 찾지 못하면 실제 기기의 접근을 별도로 확인한다.

[첫 기기 결과](../../docs/validation/results/2026-10-09-ios-receipt-link-device.md)는 개인용 핫스팟에서 접수·재실행·재공유를 통과했다. 공용 Wi-Fi에서의 실패 원인은 네트워크 정책 자체를 확인하지 않아 확정하지 않는다.

## 접수 실패 실험

```sh
npm run fault -- transient
npm run fault -- normal
npm run fault -- drop_once
npm run fault -- delay_once
npm run test:fault
npm run test:fault:integration
```

오류 주입은 접수 POST에만 적용한다. 인증·조회·관리 경로는 원래 경계를 유지한다. `transient`는 503을 반복하고, `permanent`는 자동 재시도하지 않는 입력 오류를 만든다. `drop_once`는 실제 서버 저장 뒤 200 응답을 한 번 제거한다. `delay_once`는 실제 서버 저장 뒤 응답을 한 번 20초 늦춘다. 한 번 적용한 모드는 자동으로 normal로 바뀐다.

`.device-faults.json`은 로컬 설정과 추적이다. 원본 요청·토큰·계정·URL은 보관하지 않는다. 요청·서버 번호의 SHA-256 요약과 시각·HTTP 상태만 저장한다. Git에서 제외한다. 새 모드를 설정하면 이전 추적이 지워지므로 필요한 증거는 먼저 비공개 로컬 파일로 보존한다.

통합 검사는 실행 중인 로컬 인증·함수 서버가 필요하다. 별도 임시 창구·가상 계정을 사용한다. 실제 기기의 오류 모드와 기존 가져오기 기록을 바꾸지 않는다. 기본 `npm test`는 새 에뮬레이터에서 서버 검사와 이 통합 검사를 함께 실행한다.

실제 기기 검증 절차와 관찰은 [실패·복구 결과](../../docs/validation/results/2026-10-09-ios-receipt-failure.md)를 따른다. 인터넷 없는 상태를 서버 오류로 대신 검증했다고 표현하지 않는다.

### 에뮬레이터 재시작 후 인증

가져온 익명 계정의 기존 인증이 거부되면 앱은 대기한다. 앱은 자동으로 새 계정을 만들거나 다른 계정에 기록을 넘기지 않는다. 로컬 실험 관리자가 필요하면 기기의 검증 요약과 일치하는 demo 계정을 루프백에서 재인증할 수 있다.

```sh
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
node scripts/reauthenticate-demo-device.js /private/tmp/lymo-device-summary.json
```

이 도구는 같은 계정과 인증 만료 기준을 유지한다. 기기의 기존 서버 번호 요약과 정확히 일치하는 활성 익명 계정 하나만 선택한다. 개인 계정·정식 제공업체 계정·제품 환경은 대상으로 삼지 않는다. 제품의 계정 복구 기능이 아니며 기기 창구에서도 관리 API를 공개하지 않는다. 재인증 뒤 사용자가 앱의 ‘서버 연결 다시 확인’을 눌러야 전송한다.

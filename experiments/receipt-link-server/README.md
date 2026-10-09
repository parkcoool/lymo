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

`npm start`는 `.emulator-data/`를 불러오고 종료할 때 저장한다. 첫 실행에는 가져올 데이터가 없다는 안내가 나올 수 있다. 이 폴더와 디버그 로그는 Git에서 제외한다. 서버는 루프백에만 열린다. iPhone 연결을 위한 LAN 공개는 아직 수행하지 않았다.

## HTTP 경계

기본 주소는 `http://localhost:5001/demo-lymo-receipt/us-central1/receipts`다. Firebase 익명 ID 토큰을 `Authorization: Bearer`로 받는다.

- `POST /v2/receipts`: [접수 연결 계약](../../docs/contracts/receipt-link.md)의 다섯 필드를 받는다. 이번 실험은 `youtube_music`만 허용한다.
- `GET /v2/imports/{importId}`: 같은 소유자의 곡 확인 상태만 반환한다.
- `DELETE /v2/personal-data`: 공유 기록과 요청을 삭제한다. 소유자 차단 표식과 익명 인증 계정은 남는다. 같은 계정의 지연 요청은 거부한다.

요청 본문 상한은 2KiB다. 새 접수는 계정당 서버의 분 단위 구간에서 60회까지 허용한다. 같은 요청의 재전송은 기록을 갱신하지 않는다. 소유자·리소스와 소유자·요청 번호의 중복은 Firestore 트랜잭션으로 처리한다. 클라이언트의 Firestore 직접 접근은 보안 규칙으로 차단한다. v1 조회는 제공하지 않으므로 v2 기록이 v1 경계에 노출되지 않는다.

로컬 HTTP와 에뮬레이터 인증은 제품에서 사용하지 않는다. 인터넷 공개, 클라우드 배포와 비용은 승인 범위에 없다. 제품의 계정 삭제·악용 방어·HTTPS 정책은 후속 결정이다.

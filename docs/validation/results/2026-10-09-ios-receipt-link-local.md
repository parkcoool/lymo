# iOS 접수 연결의 Mac 로컬 검증 결과

- 일시: 2026-10-09, Asia/Seoul
- 상태: 로컬 구현·Mac 검사 통과. 실제 iPhone·클라우드 검증 미실행.
- 관련 Task: [Task 03](https://github.com/parkcoool/lymo/issues/27)
- 결정: [ADR 0007](../../decisions/0007-receipt-link-local-firebase-experiment.md)
- 계획: [서버 연결 실험](../plans/ios-receipt-link.md)

## 결과

기기 기록을 서버 번호에 연결하는 로컬 실험을 구현했다. 실제 Firebase 인증·함수·Firestore 에뮬레이터와 앱의 Swift 전송 코드가 Mac에서 접수·조회·인증 복구·삭제를 통과했다. 입력은 권리 문제가 없는 가상 리소스다. 실제 음악 앱 공유 결과가 아니다.

| 검사 | 실행 결과 |
| --- | --- |
| 기존 저장·복구·입력 검사 | Swift 검사 7개 통과 |
| 기기 큐와 저장소 전환 | 추가 Swift 검사 8개 통과 |
| Firebase 서버 통합 | 검사 5개 통과 |
| 앱의 실제 Swift HTTP 전송 | 익명 인증, 키체인 복구와 토큰 갱신, 접수, 상태 조회, 같은 요청 재전송과 삭제 통과 |
| iOS 앱·공유 확장 | 서명 없는 기기 대상 빌드 통과 |
| 로컬 시작 명령 | 루프백의 인증·함수·Firestore 실행 확인 |

## 환경과 재현

Mac의 Xcode Swift 도구, 프로젝트 내부 Node 22.23.3과 Java 21.0.10으로 실행했다. Firebase 도구와 SDK의 정확한 버전은 실험의 잠금 파일을 따른다. 기존 전역 Firebase 바이너리는 실행되지 않아 사용하지 않았다.

```sh
swift test --package-path experiments/ios-share-import/Core
npm --prefix experiments/receipt-link-server test
npm --prefix experiments/receipt-link-server run test:swift
xcodebuild -quiet -project experiments/ios-share-import/LymoSharePoC.xcodeproj \
  -scheme LymoSharePoC -destination 'generic/platform=iOS' \
  -derivedDataPath /private/tmp/lymo-receipt-derived CODE_SIGNING_ALLOWED=NO build
```

서버 검사는 Node 22로 다시 실행했다. Swift 검사는 사용자 캐시 접근 권한을 허용한 환경에서 실행했다. 최초 서버 검사는 Node 26으로 통과했으나 최종 근거는 Node 22 실행이다.

## 확인한 범위

- 같은 요청을 다시 보내도 같은 서버 번호를 받는다. 최근 시각을 다시 갱신하지 않는다.
- 동시에 같은 곡을 접수해도 서버 기록은 하나다.
- 같은 요청 번호의 다른 입력, 잘못된 리소스와 미지원 계약 버전을 거부한다.
- 다른 계정의 접수 번호 조회와 인증 없는 요청을 거부한다.
- 삭제와 접수의 동시 실행 뒤 지연 요청을 거부한다. 공유 기록과 요청이 되살아나지 않는다.
- 계정별 새 요청 상한과 서버 대기 시간을 확인했다.
- 기기 요청 번호와 소유자, 재시도 횟수는 저장소 재생성 뒤 유지된다.
- 자동 재시도 상한, 수동 재시도 번호 유지, 영구 오류 보존과 응답 검증을 확인했다.
- 기존 기기 번호와 원본 파일을 보존하며 전환한다. 반복 전환에서 새 요청 번호를 만들지 않는다.
- 손상된 v2 파일을 v1로 조용히 대체하거나 덮어쓰지 않는다.
- 오프라인 실패는 요청 대기로 돌아간다. 전송 전 인터넷 대기는 자동 재시도 횟수를 소비하지 않는다.

## 미검증과 한계

- 실제 iPhone의 새 빌드 설치, YouTube Music 공유, 앱 강제 종료, 오프라인에서 온라인 전환과 로컬 네트워크 권한은 확인하지 않았다.
- 응답을 실제 네트워크에서 끊는 오류 주입과 iOS 프로세스 종료는 실행하지 않았다. 서버의 동일 요청 재전송과 저장소의 sending 복구 검사로 각각의 규칙만 확인했다.
- 클라우드에 배포하지 않았다. 제품 환경의 인증·권한·악용 방어·비용·HTTPS·계정 완전 삭제를 검증한 결과가 아니다.
- 공유 기록 삭제 뒤 익명 인증 계정과 소유자 차단 표식은 로컬 환경에 남는다.
- v1 API는 제공하지 않는다. v1 조회 요청은 거부되는 것을 확인했다. 기존 v1 서비스와 공존하는 마이그레이션 결과는 아니다.
- YouTube Music의 정확한 곡·녹음 버전, 가사와 해석은 확인하지 않았다. 상태는 `awaiting_resolution`이다.
- Spotify·Apple Music의 실제 공유와 접수는 구현·검증하지 않았다.

Task 03 전체 완료나 Android 착수의 근거로 사용하지 않는다. 원본 URL, 가사, 토큰, 계정·기기 식별자와 원본 로그를 이 기록에 포함하지 않았다.

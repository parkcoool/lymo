# iOS 공유 저장·복구 실험

YouTube Music에서 공유한 개별 곡 입력을 App Group에 저장하고, 앱을 직접 열어 복구한다. 본체 앱에서 Mac의 Firebase 로컬 실험 서버에 접수한다. 곡 정보·가사와 알림은 연결하지 않는다. 제품 프로젝트 구조나 iOS 전체 지원을 확정하는 구현이 아니다.

## 구성

- `App`: 저장 공간 접근 상태와 접수 기록을 보여 주는 SwiftUI 앱.
- `ShareExtension`: URL 또는 일반 텍스트 입력을 메모리에서 읽고 확인 후 저장하는 공유 확장.
- `Core`: 후보 입력 검증, 기기 접수 기록과 파일 저장소. 기기 기록 전환, 영속 요청 큐와 재시도 상태를 포함한다. 외부 의존성이 없다.
- `Config`: 공통 App Group 설정. 개인 팀 번호는 무시되는 `Signing.local.xcconfig`에만 둔다.
- `LymoSharePoC.xcodeproj`: Xcode에서 바로 여는 실험 프로젝트. 별도 프로젝트 생성 도구 설치가 필요 없다.

실험 빌드의 최소 OS는 iOS 17이다. 제품 최소 지원 OS 결정은 아니다. 기본 앱 식별자는 `com.parkcoool.lymo.sharepoc`, 확장은 `.share`, App Group은 `group.com.parkcoool.lymo.sharepoc`이다. 다른 팀에서 충돌하면 로컬 설정의 `LYMO_BUNDLE_PREFIX`와 `LYMO_APP_GROUP`을 함께 변경한다.

## 입력 규칙과 확인 순서

2026-10-04 실제 YouTube Music의 `public.plain-text` 입력이 아래 후보 규칙을 통과해 저장·복구된 것을 사용자 UI 관찰로 확인했다. 이는 모든 공유 형식이나 곡 식별의 지원 보장이 아니다. 다른 형식은 실제 관찰 뒤 규칙과 검사를 수정한다.

- HTTPS의 정확한 `music.youtube.com` 호스트와 `/watch` 경로만 허용한다.
- `v`는 하나이며 영문, 숫자, 밑줄, 하이픈으로 된 11자여야 한다.
- 추적 및 재생목록 부가 값은 저장하지 않는다. `v`가 없는 재생목록 링크는 거부한다.
- 링크가 없는 부가 텍스트는 곡 식별에 사용하지 않는다. 전체 입력에 유효한 곡 링크가 하나 이상 있어야 한다. 다른 호스트, 사용자 정보, 명시된 포트, 지원하지 않는 첨부와 서로 다른 여러 곡은 거부한다.
- `public.url`을 우선 읽고, 없으면 `public.plain-text`를 읽는다. 실제 사용한 입력 종류만 화면에 표시한다.
- 화면에 링크 개수, 알려진 호스트, 경로 분류와 `v` 개수·길이를 표시한다. 원본 링크, 제목과 쿼리 값은 진단에 표시하지 않는다.
- 입력이 응답하지 않으면 10초 뒤 실패를 안내한다. 원본 URL과 제공자 오류를 로그에 남기지 않는다.

리소스가 있다는 사실만으로 곡 제목, 녹음 버전이나 가사 일치를 확정하지 않는다. 일반 YouTube URL과 짧은 링크는 실제 입력 확인 전까지 허용하지 않는다. 임의 링크를 네트워크로 따라가지 않는다.

## 저장 규칙

- 기기 접수 번호는 UUID이다. 서버 ULID `importId`와 다르다.
- 정규화한 제공업체·리소스 ID, 기기 기록, 공유 요청과 연결 상태를 저장한다. 시각은 UTC ISO 8601이다. 재시도 대기 시각은 소수 초를 보존한다.
- 동일 리소스의 기기 번호와 서버 번호는 유지한다. 새 공유 사건마다 별도 요청 번호를 저장한다. 원본 URL과 제목은 저장하지 않는다. 본체 앱이 인증 뒤 소유자를 기기 기록에 묶는다.
- 파일 잠금으로 앱·확장의 읽기, 중복 판정과 쓰기를 보호한다. 원자적 파일 교체와 파일 보호를 사용한다.
- 깨진 기록은 빈 기록으로 바꾸거나 덮어쓰지 않는다. 실패 안내 후 기존 파일을 보존한다.
- 자동 만료는 제공하지 않는다. 본체 앱의 공유 기록 삭제는 서버 삭제와 로컬 기록 삭제를 마무리할 때까지 새 공유를 막는다. 익명 인증 계정과 재생성 차단 표식이 남으므로 제품 계정의 완전 삭제 결과는 아니다.

## 설치

1. Xcode에서 `LymoSharePoC.xcodeproj`를 연다.
2. Apple Accounts에서 사용할 개인 계정으로 로그인한다. 비밀번호는 사용자가 직접 입력한다.
3. `Config/Signing.local.xcconfig`에 `DEVELOPMENT_TEAM = <개인 팀 번호>`를 적는다. 이 파일은 커밋하지 않는다.
4. 실제 iPhone을 연결하고 잠금을 푼다. 신뢰 안내와 개발자 모드는 사용자가 직접 처리한다.
5. `LymoSharePoC` 실행 대상을 실제 기기로 골라 빌드한다. 두 대상의 App Group이 같은지 확인한다.
6. 무료 계정의 실제 프로파일 발급, App Group과 설치 가능 여부는 결과로 기록한다. 실패를 시뮬레이터 결과로 대체하지 않는다.

## 실제 기기 절차

1. 앱을 한 번 열어 ‘공유 저장 공간 접근 가능’을 확인한다. YouTube Music 앱 버전도 확인한다.
2. YouTube Music의 개별 곡을 공유하고 ‘Lymo 공유 실험’을 선택한다. 공유 목록의 더보기에서 확장을 찾을 수 있다.
3. 저장 전에 입력 종류와 리소스 표시를 확인한다. 지원하지 않는다고 나오면 저장·복구 검사로 넘어가지 않고 입력 규칙을 먼저 확인한다. 원본 링크를 공개 기록이나 채팅에 붙이지 않는다.
4. ‘기기에 저장하기’를 누른다. 접수 번호를 기기에서 확인하고 공유 화면을 닫는다.
5. 앱을 직접 열어 같은 번호를 확인한다. 앱을 완전히 종료한 뒤 다시 열어도 같은 번호인지 확인한다.
6. 본체 앱을 종료한 상태에서 같은 곡을 부가 값이 다른 링크로 다시 공유한다. 기록 수가 늘지 않고 접수 번호가 같은지 확인한다.
7. 인터넷을 끈 상태에서 같은 흐름을 확인한다. YouTube Music이 공유 화면을 열지 못하면 해당 절차는 미검증으로 적는다. 알림 요청은 하지 않는다.
8. 다른 사이트 링크나 일반 텍스트를 공유한다. 실패 이유와 기록 수가 늘지 않는지 확인한다.

## 자동 검사

```sh
swift test --package-path experiments/ios-share-import/Core
xcodebuild -project experiments/ios-share-import/LymoSharePoC.xcodeproj -scheme LymoSharePoC -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build
```

자동 검사는 합성 입력 검증, 저장소 재생성 후 복구, 중복 번호 유지, 32개 동시 쓰기와 손상 파일 보존과 잘못된 내부 리소스의 저장 거부를 확인한다. Mac 파일 저장소 검사이며 App Group 권한, iOS 프로세스 종료와 실제 음악 앱 공유를 증명하지 않는다.

프로젝트 구성 변경이 필요하면 `scripts/generate_project.rb`를 수정하고 Ruby의 `xcodeproj` 라이브러리로 다시 생성한다. 생성기는 기존 프로젝트 파일을 다시 만든다. Xcode에서만 한 변경은 유지되지 않는다. 현재 환경의 기존 라이브러리를 사용했으며 새 의존성 설치는 하지 않았다.

관련 계획: [iOS 공유 실험 계획](../../docs/validation/plans/ios-share-import.md). 실제 결과는 [기기 검증 양식](../../docs/validation/device-poc-template.md)에 따라 별도로 기록한다.

## 서버 연결 실험

[로컬 서버 안내](../receipt-link-server/README.md)에 따라 Mac에서 에뮬레이터를 실행한다. 기본 앱 주소는 `localhost`다. Mac Swift 전송 검사와 시뮬레이터용 설정이다. 실제 iPhone에서 localhost는 iPhone 자신이므로 연결되지 않는다.

실제 iPhone은 [서버 안내](../receipt-link-server/README.md)의 `prepare:device`와 `start:device`를 사용한다. 준비 명령이 Mac의 `.local` 호스트와 기기 연결 키를 `Config/Server.local.xcconfig`에 기록한다. 이 파일은 커밋하지 않는다. Firebase 관리 기능은 루프백에 남기고 필요한 경로만 별도 창구에서 전달한다. 제품 HTTPS 연결 설정은 아니다.

기존 `receipts-v1.json`을 보존하고 원자적으로 `receipts-v2.json`을 만든다. 재실행에서 기존 UUID와 새 요청 번호를 유지한다. 앱과 확장을 같은 빌드로 함께 설치한다. 이전 확장만 따로 사용하는 환경은 지원하지 않는다. 손상 파일은 덮어쓰거나 빈 기록으로 바꾸지 않는다.

연결 실패에서 기록은 남는다. 일시 오류는 최초 전송 뒤 2초·4초·8초 간격으로 최대 3회 자동 재시도한다. 서버의 더 긴 대기 시간은 우선한다. 상한 뒤 수동 재시도도 같은 요청 번호를 쓴다. 앱이 열린 동안만 전송한다. 알 수 없는 오류와 잘못된 성공 응답은 자동 재시도하지 않는다.

Mac 검사 결과는 [2026-10-09 기록](../../docs/validation/results/2026-10-09-ios-receipt-link-local.md)을 따른다. [실제 iPhone 결과](../../docs/validation/results/2026-10-09-ios-receipt-link-device.md)는 첫 접수·재실행·재공유를 확인했다. 전송 중 강제 종료와 오프라인 전환은 후속 검증이다.

## 실패 검증과 기기 요약

앱은 `Library/Verification/receipt-summary.json`에 검증 요약을 쓴다. 원본 URL·곡·계정·토큰은 넣지 않는다. 기기·요청·서버 번호는 SHA-256 요약으로만 대조한다. 요약 저장 실패는 접수 성공이나 원본 기록의 보존 상태를 바꾸지 않는다.

```sh
python3 experiments/ios-share-import/scripts/read-device-summary.py --output /private/tmp/lymo-device-summary.json
```

요약 읽기는 USB로 연결된 실제 기기가 하나일 때만 동작한다. 원본 저장 파일을 devicectl로 우회해 읽지 않는다. 전송 중 실제 앱 강제 종료는 후속 검증으로 남는다.

pending / unauthenticated 요청이 있으면 자동 전송을 멈춘다. 같은 계정의 인증을 복구한 뒤 ‘서버 연결 다시 확인’으로 다시 시도한다. 기기 재실행만으로 인증 대기를 풀지 않는다. 검증 결과는 [실패·복구 기록](../../docs/validation/results/2026-10-09-ios-receipt-failure.md)을 따른다.

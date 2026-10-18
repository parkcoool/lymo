# Lymo 프로젝트 현황

- 상태: V2 초기 설계 및 선행 검증 준비
- 기준일: 2026-10-18
- 범위: 변경 가능한 기술 방향, 지원 범위, 검증 상태

이 문서는 현재 방향을 기록하며 제품 불변 조건이 아님. 구현 전에 코드, ADR, 공식 문서, 제공업체 정책과 일치하는지 확인할 것. 제품의 장기 정의는 [`../AGENTS.md`](../AGENTS.md)를 따를 것.

결정되지 않은 사항은 [`OPEN_QUESTIONS.md`](OPEN_QUESTIONS.md)에서 관리할 것.

## 문서화 위치

- 중요한 기술·제품 결정과 근거는 [`decisions/`](decisions/)의 ADR에 기록할 것.
- 사용자 기능, 화면, 상태와 사용자 관점 완료 조건은 [`product/V2_USER_SPEC.md`](product/V2_USER_SPEC.md)에서 관리할 것.
- 플랫폼 공통 인터페이스, 데이터 형식과 픽스처는 [`contracts/`](contracts/)에서 관리할 것.
- 실제 기기 PoC 계획과 증거는 [`validation/`](validation/)에서 관리하고 이 문서에는 현재 상태만 요약할 것.
- 구현에 밀접한 세부 구조는 해당 모듈 가까이 기록하고 여기에서 필요한 정본으로 연결할 것.

## 제품 명세와 시각 자료

- 사용자 기능, 화면, 상태와 동작은 [`V2 사용자 제품 명세`](product/V2_USER_SPEC.md)를 정본으로 사용할 것.
- [Figma 와이어프레임](https://www.figma.com/design/1d8RPYFi4mCdEDyfCny83q/%EC%99%80%EC%9D%B4%EC%96%B4%ED%94%84%EB%A0%88%EC%9E%84?node-id=0-1)은 저해상도 흐름과 화면 관계를 검토하는 시각 자료로 사용하고, 제품 동작의 결정은 저장소 명세에 반영할 것.
- 와이어프레임과 명세의 예시 콘텐츠에는 실제 가사를 쓰지 말고 권리 문제가 없는 가상의 곡을 사용할 것.

## 저장소 상태

- 현재 제품 구현 모듈은 없음. 첫 iOS 공유 실험 프로젝트는 [`experiments/ios-share-import/`](../experiments/ios-share-import/)에 별도로 두며 제품 모듈 구조로 간주하지 않을 것.
- Android, iOS, 서버, 공유 계약의 모듈 구조는 미확정 상태.
- 제품 모듈 구조는 곡 가져오기 계약과 PoC 결과를 바탕으로, 제품 구현 프로젝트를 생성하기 전에 ADR로 결정할 것.
- 선행 PoC에는 검증에 필요한 최소 실험 프로젝트를 사용할 수 있으나 이를 제품 모듈 구조로 간주하거나 기본 이식하지 않을 것.
- V1 구현은 제품 동작 참고용으로만 사용하고 구조나 코드를 기본 이식하지 않을 것.

## V2 기술 방향

- 플랫폼 구현 전략과 공유 범위의 근거는 [`ADR 0001`](decisions/0001-native-platform-strategy.md)을 따를 것.
- Android: **Kotlin + Jetpack Compose** 네이티브 앱.
- iOS: **Swift + SwiftUI** 네이티브 앱과 **App Group** 기반 **Share Extension**.
- 플랫폼 UI와 생명주기 코드는 공유하지 않고 API 계약, 픽스처, 도메인 용어, 디자인 토큰만 공유할 것.
- React Native, Expo, Kotlin Multiplatform 등 새 크로스플랫폼 계층은 ADR 승인 후 도입할 것.

## 공통 곡 가져오기 범위

공통 제품 경로: `음악 앱 → 개별 곡을 Lymo로 공유 → Lymo에서 읽기`

곡 가져오기와 재생 관찰의 경계는 [`ADR 0002`](decisions/0002-share-based-track-import.md)를 따를 것.

- 사용자에게는 두 플랫폼 모두 **공유로 곡 가져오기**로 표현하되, Android는 Share Target, iOS는 Share Extension으로 구현할 것.
- Spotify Track과 Apple Music Song URL부터 지원할 것.
- YouTube Music은 [ADR 0006](decisions/0006-local-receipt-server-link.md)에 따라 서버 접수와 곡 확인을 분리할 것. [계약 v2](contracts/track-import-v2.md)는 접수까지만 설계했으며 실제 서버 연결과 곡 확인은 미검증임.
- 앨범과 플레이리스트를 현재 곡으로 추측하지 말고, 지원 시 곡 선택기를 제공할 것.
- 허용된 제공업체 URL만 검증·정규화하고, 영속 저장한 `TrackImport`를 불투명한 `importId`로 처리할 것.
- 공유 입력만으로 재생 위치를 알 수 있다고 가정하지 말고, 모든 가져오기는 실시간 연동 없이도 완결된 읽기 경험을 제공할 것.
- 로그인, 외부 네트워크 요청과 AI 분석은 플랫폼의 공유 수신 컴포넌트가 아니라 앱 또는 서버에서 수행할 것.

## Android 초기 범위

- 기본 경로는 `ACTION_SEND`의 `text/plain`을 받는 Lymo Share Target으로 제공할 것.
- 공유로 가져오기는 알림 접근 권한 없이도 사용할 수 있는 독립적인 진입점으로 유지할 것.
- 사용자 권한 부여 후 지원 앱의 공개 MediaSession/알림 기능만 사용할 것.
- 자동 감지는 공유로 가져오기를 대체하지 않는, 소스 앱에 따라 달라지는 기회적 기능으로 취급할 것.
- 곡과 재생 시간을 신뢰할 수 있을 때만 실시간 가사 강조를 제공할 것.
- 신뢰할 수 없으면 실시간 연동 없는 읽기 방식으로 폴백할 것.

## iOS 초기 범위

기본 경로: `음악 앱 → 개별 곡 공유 → Lymo Share Extension → Lymo에서 읽기`

- Share Extension은 입력 검증·정규화와 App Group 저장까지만 수행할 것. 서버 importId 발급 전 기기 접수 기록은 [`ADR 0005`](decisions/0005-ios-share-poc-local-receipt.md)에 따라 임시 번호로 구분하고, 서버 번호 연결은 [접수 연결 계약](contracts/receipt-link.md)을 따를 것. 실제 iPhone의 접수·재실행·재공유와 [실패·복구 후속 검증](validation/results/2026-10-09-ios-receipt-failure.md)을 통과했다. 실제 오프라인·전송 중 강제 종료·일부 오류 표시와 클라우드 검증은 남아 있다. [Mac 복구 자동 검사](validation/results/2026-10-18-ios-receipt-recovery-mac.md)는 실제 기기 검증과 구분한다.
- 화면 이동은 컨테이너 앱에서 수행할 것.
- 컨테이너 앱 자동 실행을 가정하지 말고, 알림 없이도 최근 가져오기를 복구할 것.
- 화면/오디오 캡처와 Shazam 방식 인식은 승인 및 실제 기기 검증을 거친 실험으로만 다룰 것.

## 서버 접수 로컬 실험

- [ADR 0007](decisions/0007-receipt-link-local-firebase-experiment.md)에 따라 Firebase 익명 인증, Functions HTTP 경계와 Firestore를 로컬 에뮬레이터에서 검증한다. 클라우드 배포와 비용은 이후에 정한다.
- 실험 구현은 `experiments/receipt-link-server/`에 둔다. 제품 서버 기술이나 모듈 경계 확정은 아니다.
- 이번 서버 접수는 YouTube Music만 받는다. 정확한 곡 확인과 콘텐츠 연결은 하지 않는다.
- 실험의 삭제 기능은 공유 기록과 요청을 제거한다. 익명 인증 계정과 재생성 차단 표식이 남으므로 제품의 계정 완전 삭제 검증은 아니다.

## 개인 데이터와 계정 범위

개인 데이터 보관 방식은 [`ADR 0003`](decisions/0003-anonymous-personal-data-sync.md)을 따를 것.

- MVP에서는 가입과 로그인을 요구하지 않고 익명 인증을 사용할 것.
- 최근 가져온 곡과 읽던 위치를 기기에 먼저 저장하고 익명 계정에 연결해 서버에도 저장할 것.
- 서버에는 곡 내용이 아니라 사용자의 읽기 상태만 보관할 것.
- 익명 계정 식별자를 개인 식별 정보로 취급하고 클라이언트 로그와 소스 제어에 남기지 않을 것.
- 기기 변경이나 앱 삭제 후의 복구를 보장하지 말고 그 한계를 제품 화면에서 사실대로 알릴 것.

## 선행 검증

다음 실제 기기 PoC를 통과하고 기기, OS, 외부 앱 버전, 절차와 결과를 기록할 것.

1. Android 공유 가져오기: 지원 음악 앱이 공유한 개별 곡 URL을 Share Target에서 수신·정규화하고 프로세스 종료 후에도 복구할 것.
2. Android 재생 관찰: 곡 변경, 재생/일시정지, 탐색 위치를 관찰하고 신뢰할 수 없을 때 안전하게 폴백할 것.
3. iOS 공유 가져오기: 공유 URL을 Share Extension에서 App Group 큐에 저장하고 나중에 실행한 컨테이너 앱에서 복구할 것.

첫 iOS 공유 저장·복구 실험은 [`실행 기록`](validation/results/2026-10-04-ios-share-import.md)의 환경에서 다섯 조건을 통과함. iOS PoC 전체와 Android 검증은 아직 미완료임. 시뮬레이터나 목 테스트를 실제 기기 검증으로 표현하지 않을 것.

## 작업 운영

- 기간제 스프린트 대신 명확한 결과와 완료 조건을 가진 단일 `Task` 체계로 운영할 것.
- GitHub Issue 하나를 Task 하나로 사용하고 원칙적으로 한 번에 하나의 Task만 진행할 것.
- 별도 추적이 필요하지 않은 작은 단계는 Task Issue의 체크리스트로 관리할 것.
- 현재는 GitHub Milestone, Project 보드와 하위 Issue 계층을 도입하지 않을 것.
- GitHub Issue는 실행 상태를 관리하고, 현재 제품 사실과 결정은 제품 명세, 계약, ADR과 이 문서에 반영할 것.

## 다음 Task 순서

일정이나 완료 예정일을 두지 않고 다음 의존 순서로 진행할 것.

1. V2 사용자 제품 명세: 초안을 [`product/V2_USER_SPEC.md`](product/V2_USER_SPEC.md)와 저해상도 Figma 와이어프레임으로 확정함. 읽기 화면의 스트리밍 실패 표시와 재시도 규칙은 고해상도 와이어프레임과 실제 디자인 단계에서 정하기로 미룸.
2. 곡 가져오기 입력과 계약 v1: [`ADR 0004`](decisions/0004-track-import-contract-v1.md)와 [`계약: 곡 가져오기`](contracts/track-import.md)로 `TrackImport`, `CanonicalTrack`, `importId`, 상태, 오류, 중복, 보존, 재시도와 공통 픽스처 방향을 확정함. Spotify·Apple Music 실제 API 응답의 ISRC 형식·누락 빈도 확인은 남은 항목임.
3. iOS 공유 가져오기 PoC: [`실험 계획`](validation/plans/ios-share-import.md)에 따라 YouTube Music으로 공유 입력 수신, 기기 임시 번호 기반 App Group 저장과 앱 재실행 후 복구부터 검증할 것. 최소 실험 앱의 구현, 자동 검사 7개, Personal Team 서명 빌드와 실제 기기 설치를 완료함. 실제 입력 저장, 앱 종료 후 복구, 오프라인 저장·복구, 중복 방지와 실패 안내의 다섯 조건을 확인했으며 [`실행 기록`](validation/results/2026-10-04-ios-share-import.md)에 기록함. [ADR 0006](decisions/0006-local-receipt-server-link.md)과 [접수 연결 계약](contracts/receipt-link.md)으로 서버 접수·중복·재시도 설계를 확정함. [ADR 0007](decisions/0007-receipt-link-local-firebase-experiment.md)에 따라 Firebase 로컬 서버와 기기 요청 큐를 구현함. [로컬 결과](validation/results/2026-10-09-ios-receipt-link-local.md)는 Swift 검사 15개, 서버 통합 검사 5개, 실제 Swift 전송 코드의 Mac 연결과 iOS 서명 없는 빌드 통과를 기록함. [첫 실제 기기 연결](validation/results/2026-10-09-ios-receipt-link-device.md)은 iPhone 17에서 접수·앱 재실행·같은 곡 재공유를 통과함. [실패·복구 후속 검증](validation/results/2026-10-09-ios-receipt-failure.md)은 재시도 상한·재실행 보존·수동 복구·응답 유실을 확인함. 실제 오프라인·전송 중 SIGKILL·삭제 경쟁, 클라우드 접수, 곡 정보·가사 일치와 Spotify·Apple Music 검증은 후속으로 남음. 첫 실험 통과만으로 iOS PoC 전체 완료나 Android 착수를 판단하지 않을 것.
4. Android 공유 가져오기 PoC: iOS 결과와 필요한 방향 재검토를 반영한 뒤 동일한 제품 경험을 실제 기기에서 검증할 것.
5. 콘텐츠 권리와 신뢰 모델: 가사·번역·메타데이터의 이용 조건, 제공업체 후보, 출처·신뢰 수준과 저장·표시 범위를 결정할 것.
6. 모듈 경계와 데이터 소유권: PoC와 콘텐츠 결정을 근거로 Android, iOS, 서버와 공통 계약의 책임을 ADR로 결정할 것.
7. V2 제품 프로젝트 기반: 네이티브 프로젝트, 계약·픽스처 검증, 기본 테스트와 CI 기반을 만들 것.
8. 첫 Reader 세로 기능: 곡 공유부터 복구, 곡 확인과 권리 문제가 없는 픽스처 기반 Reader 진입까지 구현할 것.
9. 실제 콘텐츠와 분석 연결: 권리와 제공업체 검증 결과에 따라 실제 콘텐츠 및 서버 분석 경로를 연결할 것.
10. Android 재생 관찰 실험: 기본 Reader를 막지 않는 선택 기능으로 재생 상태·위치 신뢰도와 읽기 방식 폴백을 검증할 것.

iOS 공유 가져오기 PoC가 플랫폼 제약으로 통과하지 못하면 Android PoC로 바로 진행하지 않고 제품의 기본 가져오기 방향을 먼저 재검토할 것.

## 갱신 이력

- 2026-10-04: 첫 iOS 공유 실험의 범위와 계약 경계를 반영했다. 실험 계획을 확정했으며 실제 기기 결과는 없음.

- 2026-10-04: 첫 iOS 실험 앱, 자동 검사와 Personal Team 기기 설치 상태를 반영했다. 첫 실험의 다섯 조건을 통과했다. iOS PoC 전체 검증은 남아 있다.

- 2026-10-04: 서버 접수와 곡 확인을 분리하는 설계, 곡 가져오기 v2와 기기 접수 연결 계약을 확정했다. 서버 구현과 실제 연결 검증은 미실행이다.

- 2026-10-09: Firebase 로컬 서버 연결 실험을 선택하고 구현했다. Mac 검사와 iOS 빌드를 통과했다. 실제 iPhone 연결과 클라우드 검증, 제품의 완전 삭제 정책은 남아 있다.

- 2026-10-09: PR #29를 Squash Merge한 뒤 실제 iPhone에 빌드 4를 설치했다. 개인용 핫스팟에서 첫 서버 접수·재실행 복구·재공유 중복 방지를 확인했다. 전체 서버 연결 실험은 미완료다.

- 2026-10-09: PR #30을 Squash Merge한 뒤 [실패·복구 검증](validation/results/2026-10-09-ios-receipt-failure.md)을 진행했다. 실제 기기의 재시도 상한·재실행 보존·수동 복구·응답 유실을 확인했다. 인증 거부 뒤 반복 전송을 고쳐 Swift 검사 16개와 서버 검사 6개를 통과했다. 전송 중 SIGKILL 증거와 실제 오프라인 검증은 남아 있다.

- 2026-10-18: PR #31을 Squash Merge했다. iPhone 없이 [Mac 복구 자동 검사](validation/results/2026-10-18-ios-receipt-recovery-mac.md)를 추가했다. Swift 검사 21개가 통과했다. 실제 기기와 화면 검증은 남아 있다.

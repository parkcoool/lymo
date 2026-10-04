# 계약: 곡 가져오기 (TrackImport / CanonicalTrack) v1

- 버전: 1
- 기준일: 2026-09-20
- 관련 문서: [`ADR 0004`](../decisions/0004-track-import-contract-v1.md), [`ADR 0002`](../decisions/0002-share-based-track-import.md), [`PROJECT_CONTEXT.md`](../PROJECT_CONTEXT.md), [`AGENTS.md`](../../AGENTS.md)

이 문서는 Android, iOS와 서버가 공유하는 곡 가져오기 계약의 정본이다. 플랫폼별 구현 세부 사항은 각 플랫폼 모듈 가까이 관리하고 여기에는 공통 스키마와 상태만 둔다.

후속 서버 접수 설계는 [곡 가져오기 v2](track-import-v2.md)와 [접수 연결 계약](receipt-link.md)을 따른다. 이 문서는 v1의 기존 계약을 유지한다. v2의 추가 제공업체와 상태를 v1에서 해석하지 않는다.

## 범위

- 지원 provider: `spotify`, `apple_music`. 그 외 값은 `unsupported_provider` 오류로 거부한다.
- 원본 공유 URL은 저장하지 않는다. 검증하고 정규화한 provider와 providerResourceId만 저장한다.
- 이 계약은 곡을 식별하는 절차만 다룬다. 가사, 번역과 해석을 준비하는 AnalysisJob은 별도 계약으로 관리한다.

## TrackImport

| 필드 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `importId` | string (ULID) | 필수 | 서버가 발급하는 불투명한 식별자. 딥 링크와 알림에만 사용하고 원본 URL이나 provider 정보를 드러내지 않는다. |
| `provider` | enum(`spotify`, `apple_music`) | 필수 | 입력을 받은 제공업체. |
| `providerResourceId` | string | 필수 | 검증하고 정규화한 provider 리소스 ID. |
| `status` | enum | 필수 | 아래 상태 전이를 따른다. |
| `canonicalTrackId` | string | `resolved` 상태에서만 필수 | 연결된 CanonicalTrack 식별자. |
| `candidateCanonicalTrackIds` | array of string | `ambiguous` 상태에서만 필수 | 사용자가 고를 후보 목록. |
| `error` | object(`code`, `retryable`) | `failed` 상태에서만 필수 | 아래 오류 분류를 따른다. |
| `anonymousAccountId` | string | 필수 | 이 가져오기를 소유한 익명 계정 식별자. 개인 식별 정보로 취급하고 클라이언트 로그에 남기지 않는다. |
| `createdAt` | string (ISO 8601, 시간대 포함) | 필수 | 최초 접수 시각. |
| `updatedAt` | string (ISO 8601, 시간대 포함) | 필수 | 상태가 바뀌거나 갱신된 시각. |

### 상태 전이

1. `received`: 공유 입력을 접수했다. 아직 검증하지 않았다.
2. `resolving`: provider URL을 검증하고 정규화하는 중이다.
3. `resolved`: `canonicalTrackId`가 확정됐다.
4. `ambiguous`: 곡을 하나로 특정하지 못해 `candidateCanonicalTrackIds`를 사용자에게 보여줘야 한다.
5. `failed`: `error`에 원인이 담겨 있다.

전이 규칙은 다음과 같다.

- `received` → `resolving`
- `resolving` → `resolved` | `ambiguous` | `failed`
- `ambiguous` → (사용자가 후보를 고르면) `resolved`
- `failed` → (재시도 가능한 오류를 재시도하면) `resolving`

### 중복 처리

같은 `anonymousAccountId`가 같은 `provider`와 `providerResourceId` 조합을 다시 공유하면 새 TrackImport를 만들지 않는다. 기존 TrackImport의 `updatedAt`을 갱신하고 최근 가져온 곡 목록에서 맨 위로 옮긴다. 읽던 위치는 그대로 유지한다.

### 보존 정책

TrackImport와 최근 가져온 곡 기록은 기간 제한 없이 유지한다. 만료 정책이 필요해지면 이 문서를 갱신하고 버전을 올린다.

## CanonicalTrack

| 필드 | 타입 | 필수 | 설명 |
| --- | --- | --- | --- |
| `canonicalTrackId` | string | 필수 | 내부 정규화 식별자. |
| `title` | string | 필수 | 곡 제목. |
| `artistNames` | array of string | 필수 | 아티스트 이름. |
| `albumName` | string | 선택 | 앨범 이름. |
| `durationMs` | integer | 선택 | 곡 길이(밀리초). |
| `isrc` | string | 선택 | 국제 표준 녹음 코드. 대소문자와 구분자를 정규화해서 저장한다. 값이 없을 수 있다. |
| `providerRefs` | array of object(`provider`, `providerResourceId`) | 필수 | 이 CanonicalTrack에 연결된 제공업체별 리소스 목록. |
| `mergedIntoTrackId` | string | 선택 | 이 CanonicalTrack이 다른 CanonicalTrack으로 병합됐을 때 그 대상. 값이 있으면 클라이언트와 서버는 이 값을 따라가 최종 CanonicalTrack을 사용한다. |
| `createdAt` | string (ISO 8601, 시간대 포함) | 필수 | 생성 시각. |

### 제공업체 사이의 곡 매칭

- 서로 다른 provider가 같은 정규화된 `isrc`를 보고하면 하나의 CanonicalTrack으로 묶고 `providerRefs`에 두 provider를 모두 기록한다.
- `isrc`가 없거나 provider가 이 필드를 주지 않으면 해당 provider 리소스만으로 새 CanonicalTrack을 만든다.
- 제목이나 아티스트 문자열 비교를 이용한 추측성 매칭은 v1에서 쓰지 않는다.
- 나중에 확실한 매칭 정보로 두 CanonicalTrack을 합칠 때는 하나를 남기고 다른 하나의 `mergedIntoTrackId`를 채운다. 기존 TrackImport의 `canonicalTrackId`와 이미 생성된 AnalysisJob 결과를 남겨진 CanonicalTrack으로 옮기는 절차는 실제 병합이 필요해지는 시점에 별도로 설계한다.

## 오류 분류

| 코드 | 재시도 가능 | 설명 |
| --- | --- | --- |
| `network_timeout` | 예 | 요청이 시간 안에 끝나지 않았다. |
| `provider_unavailable` | 예 | 제공업체 서비스가 일시적으로 응답하지 않는다. |
| `provider_rate_limited` | 예 | 제공업체 API 호출 한도에 걸렸다. |
| `unsupported_provider` | 아니오 | 지원하지 않는 제공업체의 링크다. |
| `invalid_url` | 아니오 | 허용된 형식이 아닌 URL이다. |
| `resource_not_found` | 아니오 | 제공업체에서 해당 리소스를 찾지 못했다. |
| `resource_removed` | 아니오 | 제공업체에서 삭제되거나 내려간 리소스다. |

새 오류 코드가 필요하면 이 표에 추가하고 재시도 가능 여부를 함께 명시한다. 알 수 없는 오류를 임의로 재시도 가능 오류로 취급하지 않는다.

## 재시도 정책

- 재시도 가능한 오류는 서버가 최대 3회까지 지수 백오프로 자동 재시도한다.
- 자동 재시도를 모두 소진했거나 오류가 영구 오류면 TrackImport를 `failed` 상태로 두고 사용자가 수동으로 다시 시도할 수 있게 한다.
- 사용자의 수동 재시도는 새 TrackImport를 만들지 않고 같은 `importId`로 상태를 `resolving`으로 되돌린다.

## 픽스처

계약 테스트와 Reader 세로 기능 개발에는 권리 문제가 없는 가상의 곡만 사용한다. 다음 네 가지 경우를 각각 준비한다.

1. `resolved`: provider 하나로 곧바로 확인되는 경우.
2. `ambiguous`: 후보가 둘 이상 필요한 경우.
3. `failed` (재시도 가능): `network_timeout` 같은 재시도 가능 오류인 경우.
4. `failed` (영구): `invalid_url` 같은 영구 오류인 경우.

픽스처 파일 형식과 저장 위치는 Android/iOS 계약 테스트를 실제로 구성할 때 정한다.

## 미검증 및 위험

- Spotify와 Apple Music 실제 API 응답에서 `isrc` 값의 형식, 대소문자, 누락 빈도를 실제 호출로 확인하지 않았다. 구현을 시작할 때 확인해야 한다.
- CanonicalTrack 병합이 실제로 필요해졌을 때 기존 TrackImport와 AnalysisJob 결과를 옮기는 절차는 아직 설계하지 않았다.

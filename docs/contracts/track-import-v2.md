# 계약: 곡 가져오기 v2

- 버전: 2
- 기준일: 2026-10-04
- 상태: 설계 확정. YouTube Music 로컬 접수 실험 구현·Mac 검사 완료. 제품 구현과 클라우드 배포 미실행.
- 관련 결정: [ADR 0006](../decisions/0006-local-receipt-server-link.md)

v2는 서버 접수와 곡 확인을 분리한다. 이 문서에서 바꾸지 않은 TrackImport 필드, CanonicalTrack 필드, ISRC 매칭, 보존 정책과 오류 코드는 [v1](track-import.md)을 따른다. 가사·번역·해석은 AnalysisJob의 별도 책임이다.

## 제공업체와 입력

| provider | 정규화한 리소스 | 이번 설계 범위 |
| --- | --- | --- |
| `spotify` | 개별 Track ID | v1의 곡 확인 계약 유지. 실제 앱·API 검증은 남음. |
| `apple_music` | 국가 정보와 개별 Song ID를 구분할 수 있는 리소스 | v1의 곡 확인 계약 유지. 리소스 직렬화 형식과 실제 검증은 남음. |
| `youtube_music` | 개별 영상 ID | 서버 접수 설계만 확정. 곡 확인은 미검증. |

그 외 제공업체는 `unsupported_provider`로 거부한다. 원본 URL은 요청과 저장에 쓰지 않는다. 제공업체와 정규화한 리소스 ID만 받는다. 서버도 입력을 다시 검증한다.

YouTube Music의 현재 후보 입력은 HTTPS의 `music.youtube.com/watch`다. 사용자 정보와 포트를 허용하지 않는다. `v` 값은 정확히 하나여야 하며 11자의 영문자·숫자·`_`·`-`만 받는다. 여러 링크는 모두 같은 리소스일 때만 한 입력으로 받는다. 앨범과 플레이리스트에서 현재 곡을 추측하지 않는다. 이는 첫 실험의 입력 범위이며 모든 공유 형식의 지원 보장이 아니다.

## TrackImport 상태

v1의 `provider` 열거형에 `youtube_music`을 추가한다. 나머지 필드 타입은 유지한다. `importId`는 서버 ULID다. 외부 화면 진입 식별자로는 이 번호만 쓴다. 앱 내부의 기기 기록 연결에도 사용한다.

| 상태 | 의미 | 사용자에게 표시할 상태 |
| --- | --- | --- |
| `received` | 서버에 영속 접수했다. 외부 곡 확인은 시작하지 않았다. | 곡 확인 준비 중 |
| `awaiting_resolution` | 검증된 곡 확인 경로가 아직 없다. | 곡 확인 대기 |
| `resolving` | 제공업체의 곡 정보와 녹음 버전을 확인 중이다. | 곡 확인 중 |
| `resolved` | CanonicalTrack을 확정했다. | 곡 확인 완료 |
| `ambiguous` | 실제 후보가 있어 사용자 선택이 필요하다. | 곡 선택 필요 |
| `failed` | 시작한 곡 확인 작업이 실패했다. | 실패 이유와 가능한 행동 |

- `received` → `resolving` 또는 `awaiting_resolution`.
- `awaiting_resolution` → 검증된 곡 확인 경로가 준비되면 `resolving`.
- `resolving` → `resolved`, `ambiguous` 또는 `failed`.
- `ambiguous` → 서버가 사용자 선택과 후보 소속을 검증하면 `resolved`.
- `failed` → 재시도 가능한 오류의 재시도에서만 `resolving`.
- `canonicalTrackId`는 `resolved`에서만 필수다. `candidateCanonicalTrackIds`는 `ambiguous`에서만 필수다. `error`는 `failed`에서만 필수다. 다른 상태에서는 해당 필드를 넣지 않는다.

YouTube Music은 현재 `awaiting_resolution`까지만 허용한다. 이 상태에는 자동 곡 확인 재시도나 분석 작업을 만들지 않는다. 곡 확인 경로와 데이터 이용 조건을 검증한 후 상태 전이를 활성화한다. 동영상 제목이나 채널명을 곡명과 가수로 간주하지 않는다. ISRC가 없다는 이유만으로 미확인 영상을 CanonicalTrack으로 만들지 않는다.

## 중복과 재시도

[접수 연결 계약](receipt-link.md)의 요청 중복 처리와 서버 번호 연결을 따른다. 사용자 재공유는 곡 확인 상태를 초기화하거나 기존 분석·읽던 위치를 지우지 않는다.

서버의 곡 확인 재시도와 앱의 접수 요청 재시도는 별도 작업이다. 서버 곡 확인은 최초 시도 후 최대 3회 지수 백오프 재시도를 한다. 영구 오류는 자동·수동 곡 확인 재시도를 하지 않는다. 화면은 오류 이유와 재공유 등 가능한 행동을 안내한다. 재시도 가능한 오류의 수동 재시도는 기존 importId를 유지한다.

## 버전과 전환

- v1은 두 제공업체와 기존 상태만 해석한다. v1 요청에 YouTube Music이나 새 상태를 섞지 않는다.
- v2 수신 경계는 `contractVersion = 2`를 명시한 요청만 받는다. 미지원 버전은 서버 기록을 만들기 전에 거부한다. URL 경로, 인증 SDK와 배포 방식은 후속 구현에서 정한다.
- 기존 v1 TrackImport를 변환할 때 importId, 소유자, 기존 상태와 읽던 위치를 유지한다. 새 상태로 일괄 초기화하지 않는다.
- v1 클라이언트에 v2 전용 기록을 반환하지 않는다. 버전별 조회 경계를 실제 API 구현에서 검증한다.
- 제품 V2 서버와 배포 데이터는 없다. YouTube Music 로컬 접수 실험은 별도로 구현했다. 서비스 마이그레이션을 수행한 결과가 아니다.

## 예제와 미검증

[접수 연결 픽스처](fixtures/receipt-link-v1.json)는 가상의 식별자와 예상 결과다. 실제 제공업체 응답이나 실행 증거가 아니다. 기존 v1의 곡 확인 픽스처 네 경우도 후속 계약 테스트에서 유지한다.

Spotify·Apple Music의 입력 직렬화와 API 응답, YouTube Music의 정확한 곡 확인, 제공업체별 데이터 이용 조건, 클라우드 서버 수신과 실제 iPhone 연결은 아직 미검증이다. 로컬 접수 결과는 [실행 기록](../validation/results/2026-10-09-ios-receipt-link-local.md)을 따른다.

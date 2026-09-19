# ADR 0004: 곡 가져오기 입력과 계약 v1을 정의한다

- 상태: 승인
- 결정일: 2026-09-20
- 관련 문서: [`PROJECT_CONTEXT.md`](../PROJECT_CONTEXT.md), [`ADR 0002`](0002-share-based-track-import.md), [`AGENTS.md`](../../AGENTS.md), [`계약: 곡 가져오기`](../contracts/track-import.md), [`2026-09-20 곡 가져오기 입력과 계약 v1 회의`](../meetings/2026-09-20-track-import-contract-v1.md)

## 맥락

[`ADR 0002`](0002-share-based-track-import.md)는 TrackImport를 곡을 식별하기 위한 요청으로 정의하고 재생 관찰과 분리했지만, 구체적인 계약 필드와 상태 전이, 오류 분류, 중복과 만료 정책은 후속 결정으로 남겨 두었다. 이 결정 없이는 Android와 iOS가 같은 스키마를 같은 방식으로 구현할 수 없다.

동시에 `AGENTS.md`는 CanonicalTrack을 "제공업체에 종속되지 않도록 정규화된 곡 메타데이터"로 정의한다. 사용자가 스포티파이와 애플 뮤직으로 각각 공유한 같은 곡을 서로 다른 CanonicalTrack으로 두면 이 정의를 어기게 된다.

## 결정

- TrackImport와 최근 가져온 곡 기록은 기간 제한 없이 유지한다.
- 같은 provider와 providerResourceId 조합으로 다시 공유하면 새 TrackImport를 만들지 않고 기존 기록을 갱신해서 읽던 위치를 이어간다.
- 서로 다른 제공업체가 같은 ISRC(국제 표준 녹음 코드)를 보고하면 하나의 CanonicalTrack으로 묶는다.
- 제목이나 아티스트 문자열 비교 같은 추측성 매칭은 v1에서 쓰지 않는다.
- ISRC가 없거나 제공업체가 이 필드를 주지 않으면 해당 제공업체 리소스만으로 CanonicalTrack을 만들고, 나중에 확실한 매칭 정보가 생기면 병합할 수 있게 스키마에 병합 참조 필드를 둔다.
- importId는 서버가 발급하는 ULID 형식의 불투명한 문자열로 하고 딥 링크와 알림에만 사용한다.
- TrackImport 오류는 재시도 가능한 오류(`network_timeout`, `provider_unavailable`, `provider_rate_limited`)와 영구 오류(`unsupported_provider`, `invalid_url`, `resource_not_found`, `resource_removed`)로 나눈다.
- 자동 재시도는 최대 3회에 지수 백오프를 적용하고, 영구 오류거나 자동 재시도를 모두 소진하면 사용자가 수동으로 다시 시도할 수 있게 한다.
- 계약 픽스처는 권리 문제가 없는 가상의 곡으로 만들고 확인됨, 후보 필요, 재시도 가능한 실패, 영구 실패 케이스를 각각 준비한다.

구체적인 필드 이름, 타입과 상태 전이는 [`계약: 곡 가져오기`](../contracts/track-import.md)에서 관리한다.

## 검토한 대안

### 제공업체 사이의 곡 매칭을 시도하지 않고 provider별로 별도 CanonicalTrack을 둔다

매칭 오류의 위험이 없고 구현 범위가 작아진다. 그러나 CanonicalTrack의 정체성이 어느 제공업체로 가져왔는지에 따라 달라져 `AGENTS.md`의 정의를 어긴다. 채택하지 않았다.

### 제목과 아티스트 문자열 유사도로 자동 매칭한다

ISRC가 없는 곡도 매칭할 수 있다. 그러나 비슷한 제목이나 리메이크, 라이브 버전을 잘못 합쳐서 다른 곡의 가사나 해석을 보여줄 위험이 있다. v1에서는 채택하지 않았다.

### TrackImport와 최근 가져온 곡 기록에 고정된 만료 기간을 둔다

저장 용량을 예측하기 쉬워진다. 그러나 사용자가 오래전에 가져온 곡을 다시 찾을 때 기록이 사라져 있을 수 있다. 필요성이 확인되면 별도로 만료 정책을 정하기로 하고 v1에서는 채택하지 않았다.

## 결과

- CanonicalTrack은 ISRC가 일치하는 한 제공업체에 종속되지 않는 정체성을 유지한다.
- ISRC가 없는 곡은 제공업체별로 잠정 CanonicalTrack이 생기므로, 이후 병합 절차와 병합 시 기존 AnalysisJob 결과 및 읽던 위치를 다루는 방법을 별도로 설계해야 한다.
- Spotify와 Apple Music 실제 API 응답에서 ISRC 형식 차이와 누락 빈도는 아직 검증하지 않았다. 구현을 시작할 때 확인해야 한다.
- 최근 가져온 곡 기록에 만료가 없으므로 기기와 서버 저장 용량이 계속 늘어난다. 필요해지면 별도 결정으로 만료 정책을 추가한다.

## 검증 방법

- Spotify와 Apple Music 실제 API 호출로 ISRC 필드의 형식, 대소문자, 누락 빈도를 확인한다.
- [`계약: 곡 가져오기`](../contracts/track-import.md)의 픽스처로 Android와 iOS가 같은 스키마를 같은 방식으로 해석하는지 계약 테스트로 확인한다.
- 현재 저장소에는 제품 구현과 실제 API 호출 검증 결과가 없다.

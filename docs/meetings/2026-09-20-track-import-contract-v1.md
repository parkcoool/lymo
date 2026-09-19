# 곡 가져오기 입력과 계약 v1 회의

- 일시: 2026-09-20, Asia/Seoul
- 상태: 종결
- 참여: 사용자, Codex
- 관련 문서: [`ADR 0004`](../decisions/0004-track-import-contract-v1.md), [`계약: 곡 가져오기`](../contracts/track-import.md), [`ADR 0002`](../decisions/0002-share-based-track-import.md), [`PROJECT_CONTEXT.md`](../PROJECT_CONTEXT.md), [`OPEN_QUESTIONS.md`](../OPEN_QUESTIONS.md)

## 결론

TrackImport와 CanonicalTrack 계약 v1을 확정했다. 최근 가져온 곡 기록은 기간 제한 없이 유지하고, 같은 곡을 다시 공유하면 기존 기록을 갱신해서 읽던 위치를 이어간다. 서로 다른 제공업체의 같은 곡은 업계 표준 식별자인 ISRC가 일치할 때만 하나의 CanonicalTrack으로 묶고, 제목이나 아티스트 문자열 비교 같은 추측성 매칭은 쓰지 않는다. importId, 오류 분류, 재시도 정책과 픽스처 방향도 함께 정했다.

## 배경과 목표

[`PROJECT_CONTEXT.md`](../PROJECT_CONTEXT.md)의 다음 Task 순서 두 번째 항목인 곡 가져오기 입력과 계약 v1을 시작하기 위한 회의였다. [`ADR 0002`](../decisions/0002-share-based-track-import.md)는 TrackImport와 재생 관찰을 분리하기로 했지만 구체적인 계약 필드, 상태 전이, 오류, 중복과 만료 정책은 후속 결정으로 남겨 두었다. 이 회의의 목표는 그 후속 결정을 확정하는 것이었다.

## 논의 요약

### 확인된 사실

- Spotify Web API의 Get Track 응답에는 `external_ids.isrc` 필드가 있다. 인앱 브라우저로 [Spotify Web API Get Track 문서](https://developer.spotify.com/documentation/web-api/reference/get-track)를 열어 응답 스키마에서 직접 확인했다.
- Apple Music API의 Songs.Attributes에는 `isrc` 필드가 있다. 인앱 브라우저로 [Apple Music API Songs.Attributes 문서](https://developer.apple.com/documentation/applemusicapi/songs/attributes-data.dictionary)를 열어 확인했다.
- 두 문서 모두 `isrc`를 필수값으로 표시하지 않았다. 값이 없는 트랙이 있을 수 있다.

### 전제와 검증 필요 사항

- 회의 중간에 회의를 진행하던 에이전트가 웹 검색 도구를 시도하지 않고 사용량 제한이라고 잘못 설명한 적이 있다. 실제로는 이 세션에 웹 검색 도구 자체가 연결되어 있지 않았고, 대신 인앱 브라우저로 공식 문서를 직접 열어 확인했다.
- 처음에는 v1에서 제공업체 사이의 곡 매칭을 하지 않고 provider별로 별도 CanonicalTrack을 두는 안을 제안했다. 사용자가 이 안이 `AGENTS.md`의 CanonicalTrack 정의를 어긴다고 지적해 ISRC 기반 매칭으로 대체했다.
- Spotify와 Apple Music이 항상 같은 형식으로 ISRC를 반환하는지, 대소문자나 구분자 차이가 있는지는 실제 API 응답으로 아직 검증하지 않았다.

## 결정 사항

1. TrackImport와 최근 가져온 곡 기록은 기간 제한 없이 유지한다.
   - 근거: 사용자가 최근 목록을 신뢰하고 다시 찾아올 수 있어야 한다. 만료로 기록이 사라지면 다시 공유해야 하는 마찰이 생긴다.
   - 영향: 기기와 서버 저장 용량이 계속 늘어난다. 필요해지면 별도로 만료 정책을 정한다.
   - 반영: [`계약: 곡 가져오기`](../contracts/track-import.md)
2. 같은 provider와 providerResourceId 조합으로 다시 공유하면 새 TrackImport를 만들지 않고 기존 기록을 갱신해서 읽던 위치를 이어간다.
   - 근거: 사용자가 같은 곡을 다시 공유하는 흔한 이유는 이어서 읽으려는 것이지 새로 시작하려는 것이 아니다.
   - 영향: 최근 가져온 곡 목록에 같은 곡이 중복으로 쌓이지 않는다.
   - 반영: [`계약: 곡 가져오기`](../contracts/track-import.md)
3. 서로 다른 제공업체가 같은 ISRC를 보고하면 하나의 CanonicalTrack으로 묶는다. 제목이나 아티스트 문자열 비교 같은 추측성 매칭은 v1에서 쓰지 않는다.
   - 근거: ISRC는 업계 표준 녹음 식별자라서 확실한 근거로 매칭할 수 있다. 문자열 비교는 틀리면 다른 곡의 가사나 해석을 보여줄 위험이 있다.
   - 영향: CanonicalTrack이 `AGENTS.md`가 정의한 대로 제공업체에 종속되지 않는 정체성을 유지한다.
   - 반영: [`ADR 0004`](../decisions/0004-track-import-contract-v1.md), [`계약: 곡 가져오기`](../contracts/track-import.md)
4. ISRC가 없거나 제공업체가 이 필드를 주지 않으면 해당 제공업체 리소스만으로 CanonicalTrack을 만들고, 나중에 확실한 매칭 정보가 생기면 병합할 수 있게 스키마에 병합 참조 필드를 남겨 둔다.
   - 근거: ISRC가 없다고 곡 가져오기 자체를 막을 수는 없다. 다만 매칭을 포기한 상태를 스키마에서 구분할 수 있어야 나중에 안전하게 합칠 수 있다.
   - 영향: 같은 곡이 일시적으로 두 개의 CanonicalTrack으로 존재할 수 있다.
   - 반영: [`계약: 곡 가져오기`](../contracts/track-import.md)
5. importId는 서버가 발급하는 ULID 형식의 불투명한 문자열로 하고 딥 링크와 알림에만 사용한다.
   - 근거: `DEVELOPMENT_CONVENTIONS.md`는 딥 링크와 알림에 원본 URL이나 토큰 대신 불투명한 importId를 쓰도록 정한다. ULID는 정렬 가능하면서도 곡 정보를 드러내지 않는다.
   - 영향: 클라이언트는 importId만으로 원본 URL이나 제공업체 리소스 ID를 추론할 수 없다.
   - 반영: [`계약: 곡 가져오기`](../contracts/track-import.md)
6. TrackImport 오류는 재시도 가능한 오류와 영구 오류로 나눈다.
   - 근거: `DEVELOPMENT_CONVENTIONS.md`는 재시도 가능 오류와 영구 오류를 구분하도록 정한다. 두 오류는 사용자에게 보여줄 화면과 자동화 동작이 달라야 한다.
   - 영향: `network_timeout`, `provider_unavailable`, `provider_rate_limited`는 재시도 가능하고 `unsupported_provider`, `invalid_url`, `resource_not_found`, `resource_removed`는 영구 오류다.
   - 반영: [`계약: 곡 가져오기`](../contracts/track-import.md)
7. 자동 재시도는 최대 3회에 지수 백오프를 적용하고, 영구 오류거나 자동 재시도를 모두 소진하면 사용자가 수동으로 다시 시도할 수 있게 한다.
   - 근거: 일시적인 오류는 자동으로 회복될 여지를 주고, 회복되지 않으면 사용자가 스스로 다시 시도할 수 있어야 한다.
   - 영향: 실패와 재시도 화면에서 자동 재시도 중과 수동 재시도 가능 상태를 구분해서 보여줘야 한다.
   - 반영: [`계약: 곡 가져오기`](../contracts/track-import.md)
8. 계약 픽스처는 권리 문제가 없는 가상의 곡으로 만들고 확인됨, 후보 필요, 재시도 가능한 실패, 영구 실패 케이스를 각각 준비한다.
   - 근거: `AGENTS.md`는 예시 콘텐츠에 실제 가사를 쓰지 않도록 정한다. 네 가지 상태를 모두 픽스처로 준비해야 각 플랫폼이 같은 스키마를 같은 방식으로 해석하는지 검증할 수 있다.
   - 영향: Android와 iOS 구현을 시작하기 전에 공통 픽스처가 먼저 필요하다.
   - 반영: [`계약: 곡 가져오기`](../contracts/track-import.md)

## 기각하거나 보류한 대안

- v1에서 제공업체 사이의 곡 매칭을 시도하지 않고 provider별로 별도 CanonicalTrack을 둔다: `AGENTS.md`의 CanonicalTrack 정의를 어긴다는 지적을 받아들여 기각했다. ISRC 기반 매칭으로 대체했다.
- 제목과 아티스트 문자열 유사도로 제공업체 사이의 곡을 자동 매칭한다: 틀리면 다른 곡의 가사나 해석을 보여줄 위험이 있어 채택하지 않았다.

## 후속 액션

- [x] docs/decisions에 ADR로 TrackImport/CanonicalTrack 계약 v1을 기록한다 — 담당: Codex — 완료 조건: [`ADR 0004`](../decisions/0004-track-import-contract-v1.md)가 dev 대상 PR에 포함된다.
- [x] PROJECT_CONTEXT.md의 다음 Task 순서에서 1번과 2번 항목 상태를 갱신한다 — 담당: Codex — 완료 조건: 이번 PR에 `PROJECT_CONTEXT.md` 갱신이 포함된다.
- [ ] Spotify와 Apple Music 실제 API 응답에서 ISRC 형식 차이와 누락 빈도를 확인한다 — 담당: Codex — 완료 조건: 곡 가져오기 입력과 계약 v1 구현을 시작할 때 실제 API 호출로 확인하고 결과를 계약 문서에 반영한다.

## 미결 사항

- 없음. 회의 시작 시 있었던 미결 사항은 문서로 실시간 확인해 이 회의 안에서 해소했다.

## 검증 및 근거

- 회의 시작 시 `AGENTS.md`, `docs/DEVELOPMENT_CONVENTIONS.md`, `docs/PROJECT_CONTEXT.md`, `docs/OPEN_QUESTIONS.md`와 ADR 0001, ADR 0002, ADR 0003을 확인했다.
- ISRC 필드 존재 여부는 인앱 브라우저로 Spotify와 Apple Music의 공식 API 문서를 직접 열어 확인했다. 실제 API 호출로 값의 형식과 누락 빈도를 확인하지는 않았다.
- 미실행: 실제 기기나 실제 API 호출을 통한 검증. 곡 가져오기 입력과 계약 v1 구현 및 이후 PoC 단계에서 수행한다.

## 공개 범위 검토

- 공개 적합성: 확인함. 이 회의에서 다룬 내용은 모두 계약 설계와 공개된 제공업체 API 문서 내용이다.
- 제외한 민감정보 범주: 없음.
- 전체 공유 URL, 실제 가사, 계정 식별자, 비공개 협상 내용을 포함하지 않았다.

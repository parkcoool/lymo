# 재생 위치에서 해석 화면까지

[문서 목록](README.md) · [AI 생성 단계](generation.md) · [운영 대응](operations.md)

Lymo는 Android가 알려 주는 재생 위치와 서버가 보관한 가사의 시간 정보를 연결합니다. 음악 재생은 사용자가 쓰던 음악 앱이 맡습니다. Lymo가 읽는 것은 미디어 세션의 곡 정보와 재생 상태입니다.

## 어디서 어떤 일을 하나요?

```mermaid
flowchart LR
    Audio["Android 음악 앱"] -->|MediaSession| Native["Kotlin 모듈"]
    Native -->|곡 정보와 현재 위치| App["React Native · Expo"]
    Native -->|선택한 알림 기능| Noti["WorkManager"]
    App -->|요약, 곡, 해석 읽기| FS[("Firestore")]
    App -->|인증된 요청| API["Firebase Functions"]
    Noti -->|인사이트 요청| API
    API -->|곡 검색| Search["Spotify · LRCLIB"]
    API -->|조회와 트랜잭션| FS
    API -->|해석 접수| RT[("Realtime Database")]
    RT -->|새 시도| Worker["해석 작업자"]
    Worker -->|생성| AI["Genkit · Vertex AI"]
    Worker -->|단계 저장과 결과 확정| FS
    Worker -->|진행 상태 갱신| RT
    RT -->|내 요청 구독| App
```

| 경계 | 책임 | 구현 |
| --- | --- | --- |
| Android와 음악 앱 | 현재 미디어 세션 선택, 시간 보정, 알림 작업 예약 | [Kotlin 모듈](../apps/frontend/modules/media-notification-listener/android/src/main/java/expo/modules/medianotificationlistener/) |
| 앱 화면과 서버 상태 | 홈, 곡 선택, 가사 강조, 해석 표시와 캐시 | [화면](../apps/frontend/src/features/) · [도메인](../apps/frontend/src/entities/) |
| 앱과 서버 양쪽 | 요청, 응답, 문서와 진행 상태의 형식 | [공통 스키마](../packages/schemas/src/) |
| 사용자가 호출하는 작업 | 로그인과 App Check 확인, 입력 검사, 호출 제한 | [공통 처리](../apps/functions/src/shared/http/callable.ts) · [함수 목록](../apps/functions/src/index.ts) |
| 진행 상태와 결과 | 요청자별 진행 상황은 Realtime Database, 공유할 해석과 집계는 Firestore | [해석 작업자](../apps/functions/src/domains/story/triggers/onStoryRequestCreate/) |

## 곡을 여는 경로

**먼저 둘러볼 때**는 기기 음악 연동을 건너뛸 수 있습니다. [달빛 산책 예시](../apps/frontend/src/features/player/sample.ts)는 앱에 들어 있는 무음 콘텐츠입니다. [보관함](../apps/frontend/src/entities/library/ShelfProvider.tsx)은 익명 계정별로 기기에 저장됩니다. 최근에 읽은 곡은 60개까지, 가사와 표현은 합쳐서 240개까지 남깁니다. [감상 통계](../apps/frontend/src/entities/activity/activityStore.ts)는 사용자가 켜면 최근 7일을 기기에 기록합니다. 곡명과 원문은 통계에서 제외합니다.

**직접 곡을 고르면** [검색과 선택](../apps/functions/src/domains/track/catalog.ts)이 제목, 가수와 다른 버전을 구분합니다. ‘Lymo에 등록된 곡만’을 켜면 기존 목록만 조회합니다. 시간 정보가 없는 곡은 원하는 줄을 직접 고릅니다. [재생 화면](../apps/frontend/src/features/player/components/PlayerView/PlayerView.tsx)은 감상, 해석, 학습 모드에서 같은 줄 번호를 사용합니다. 표지를 누르면 긴 제목과 곡 이야기를 별도 창으로 열 수 있습니다.

**홈에서 곡을 누르면** [FromManual](../apps/frontend/src/features/player/components/PlayerPage/FromManual.tsx)이 곡 ID로 본문을 읽습니다. 해석은 곡 ID와 선택 언어로 찾습니다. 홈에서는 가사를 제외한 `trackSummaries`를 먼저 읽습니다. 요약을 읽지 못한 항목은 건너뜁니다. 새로고침에 실패해도 직전에 가져온 목록이 있으면 유지합니다.

**기기와 연동하면** [FromDevice](../apps/frontend/src/features/player/components/PlayerPage/FromDevice.tsx)가 곡명, 가수, 길이를 `retrieveTrackV2`에 보냅니다. [저장된 곡 조회](../apps/functions/src/shared/tools/getTrackDoc.ts)는 검색 키로 저장한 캐시와 과거 임의 ID 캐시를 차례로 확인합니다. 곡이 있으면 같은 표시 경로로 들어갑니다.

### 재생한 곡과 같은 녹음 찾기

1. [저장한 연결](../apps/functions/src/shared/tools/getTrackDoc.ts)에서도 제목, 버전, 가수와 길이를 대조합니다. 이전에 스튜디오 음원에 공연 버전이 붙었다면 다시 검색합니다. 사용자가 직접 연 곡의 ID와 보관함은 유지합니다.
2. [기존 곡](../apps/functions/src/shared/tools/resolveTrack.ts)을 찾습니다. 색인과 원본의 제목, 가수, 곡 길이를 사용합니다. 예전 자료는 홈 요약을 보조로 씁니다. 동점이면 자동 선택을 보류합니다.
3. 새 곡은 Spotify에서 곡 정보를 확인합니다. Spotify가 길이를 보정하면 그 정보로 기존 곡을 다시 찾습니다. 검색 결과가 없거나 접근이 거절되면 [LRCLIB 검색](../apps/functions/src/integrations/lrclib/tools/searchLRCLib.ts)에 재생 앱의 정보를 씁니다. 백그라운드 알림은 저장된 곡만 사용합니다.
4. [등록 처리](../apps/functions/src/shared/tools/createTrackDoc.ts)는 검색 서비스마다 다른 곡 번호를 받을 수 있습니다. 같은 녹음을 가리키는 요청은 [공통 키](../apps/functions/src/shared/tools/recordingIndex.ts)를 한 트랜잭션에서 읽고 갱신합니다. 제목과 가수가 같아도 길이가 다른 녹음은 구분합니다.

자동 연동은 [실시간 가사 검사](../apps/functions/src/shared/utils/lyricTiming.ts)를 통과한 자료만 재사용합니다. 빈 가사, 거꾸로 된 시간, 서로 겹치는 구간, 곡 길이를 넘는 구간은 건너뜁니다. 사용자가 직접 선택한 버전도 자동 선택에서 제외합니다. 외부 곡 번호에 이미 잘못된 자료가 있으면 새로 확인한 가사를 별도 번호로 저장합니다. 예전 링크와 좋아요, 해석은 기존 곡에 남습니다.

#### 시간 가사 고르기

- Spotify가 곡 정보를 돌려줄 때도 [같은 버전인지](../apps/functions/src/shared/utils/trackMatch.ts) 확인합니다. 긴 제목 뒤에 짧은 공연·커버·언어 표시가 붙으면 철자 차이로 넘기지 않습니다. 참여진 표기를 분리하고 공백, 문장 부호와 약칭을 정리합니다. 제목에 작은 오타가 있어도 부제와 버전 표시는 일치해야 합니다. 믹스 이름은 괄호 안팎에 나뉠 수 있어 표기를 정리한 뒤에도 철자가 다르면 자동으로 연결하지 않습니다.
- 재생 앱에서 직접 찾은 가사는 공급자의 원래 길이와 저장할 정수 초가 모두 기기와 2초 이내로 맞아야 합니다. [이름 표기](../apps/functions/src/integrations/lrclib/spellings.ts)를 바꿔 검색해도 제목, 참여 가수와 버전을 대조합니다. 한글과 영문을 함께 쓴 가수명은 [음절별 자음과 모음](../apps/functions/src/integrations/lrclib/pronunciation.ts)을 확인합니다. 양쪽에 적힌 영문명이 다르면 같은 한글 이름만으로 연결하지 않습니다.
- 같은 곡이 여러 앨범에 있으면 [시간대별 문구](../apps/functions/src/integrations/lrclib/timelineConsensus.ts)를 비교합니다. 같은 후렴이 반복될 때는 순서도 봅니다. 같은 시각대에 문구가 충분히 겹치는 후보가 과반일 때 가장 많이 일치하는 자료 한 건을 고릅니다. 시간과 원문을 이어 붙이지 않습니다.
- 두 후보의 모든 줄이 같고 시각만 다르면 다른 발매본으로 확인할 수 있습니다. 같은 이름과 가수, 같은 줄의 자료에서 모든 시각이 2초 안에 들고 90% 이상이 1초 안에 드는 후보가 하나여야 합니다. 다른 발매본 자체는 선택하지 않습니다.
- 같은 첫 구절로 시작하는 자료 중 하나만 뒷부분이 길게 끊기면 뒤까지 있는 자료를 우선합니다. 여러 앨범명이 충돌하면 앨범을 비워 재생 앱의 값을 표시합니다.
- [한글 가수명 확인](../apps/functions/src/integrations/lrclib/localizedArtists.ts)은 일반 검색이 실패했을 때만 씁니다. 제목, 곡 길이, 버전, 가수 수와 순서, 발음을 통과한 영문 표기가 한 가지여야 합니다. Vertex AI에는 두 표기의 가수명만 보냅니다. 이름이 맞는지만 확인합니다. 판정 오류는 재시도할 수 있습니다.

[비교 규칙](../apps/functions/src/shared/utils/trackMatch.ts)은 추정 방식입니다. 실제 음원을 비교하지 않습니다. LRCLIB에서만 확인한 곡은 서버에 표지와 발매일이 없습니다. 기기 연동 시 음악 앱의 표지를 쓸 수 있습니다.

## 해석이 없을 때

```mermaid
sequenceDiagram
    participant App as Android 앱
    participant API as requestStory
    participant DB as Realtime Database
    participant Job as processStoryRequest
    participant Store as Firestore
    App->>API: 곡 ID와 해석 언어
    API->>DB: 소유자와 시도 번호를 넣어 PENDING 등록
    par 전체 해석
        DB-->>Job: attempt 변경 이벤트
        Job->>DB: 현재 시도인지 확인하고 담당자 지정
        Job->>Store: 기존 결과와 같은 곡의 생성 작업 확인
    and 첫 문장
        opt 새 곡 ID 요청이고 같은 언어의 해석이 없을 때
            API->>Store: 곡과 언어별 최초 호출 권한 확인
            API->>DB: 확인된 한 문장만 요청자 상태에 반영
        end
        API-->>App: 첫 문장 또는 읽을 수 있는 결과가 오면 requestId
        App->>DB: 요청자 본인만 현재 상태와 이후 변경 구독
    end
    loop 새로 필요한 단계
        Job->>Store: 검증된 단계 저장
        Job->>DB: IN_PROGRESS 및 진행 번호 갱신
        DB-->>App: 준비된 항목 표시
    end
    alt 결과 저장 성공
        Job->>Store: 해석과 완료 기록 저장
        Job->>DB: FINISHED 및 해석 ID
        App->>Store: 최종 해석 조회
    else 필수 단계 실패
        Job->>DB: FAILED 및 오류 코드
        DB-->>App: 재시도 가능 상태
    end
```

요청은 사용자, 언어와 곡을 기준으로 구분합니다. 같은 곡과 언어의 생성 작업은 여러 사용자가 공유할 수 있습니다. [작업 소유권](../apps/functions/src/domains/story/triggers/onStoryRequestCreate/helpers.ts)을 얻은 작업자만 결과를 씁니다. 새 시도와 담당자 번호가 맞지 않으면 과거 응답으로 덮어쓰지 않습니다. 먼저 끝난 항목은 [구독 코드](../apps/frontend/src/entities/story/hooks/useRequestStoryQuery.ts)가 받아 화면에 보냅니다.

- **첫 문장**은 [별도 처리](../apps/functions/src/domains/story/triggers/onStoryRequestCreate/opening.ts)합니다. 작업자 지정 전에는 요청을 `PENDING`으로 유지합니다. 작업자가 맡으며 `IN_PROGRESS`로 바꾸거나, 이미 맡았다면 그 상태에서 즉시 공개합니다. 준비된 번역이나 문단 해설, 상세 개요가 먼저 오면 대기를 끝냅니다. 첫 문장을 확인하는 시간은 최대 3.5초입니다. 곡 조회, 인증, 작업자 시작, 통신과 화면 표시 시간은 별도로 걸립니다.
- **작업자가 늦게 시작해도** 1.0.2는 [수신 상태 검사](../apps/frontend/src/entities/story/apis/readStoryUpdate.ts)에서 요청자, 언어, 곡, 작성자와 문장 형식을 확인한 뒤 대기 중인 첫 문장을 표시합니다. 서버의 `PENDING` 상태는 바꾸지 않습니다. 조회 수는 저장된 해석을 열었을 때만 기록합니다.
- **현재 가사 자동 이동**은 [재생 화면](../apps/frontend/src/features/player/hooks/useTracking.ts)에서 제어합니다. 새로 만드는 해석은 첫 문장을 최대 10초 기다립니다. 그 안에 개요가 오면 읽을 시간 5초를 둡니다. 현재 가사로 바로 이동할 수 있으며, 스크롤을 시작하면 대기를 해제합니다. ‘자세히 보기’를 누르면 직접 움직일 때까지 본문을 유지합니다. 저장된 곡은 기존 동작을 따릅니다.
- **서버 작업**은 최대 300초입니다. 종료 전 정리 시간을 남깁니다.
- **진행이 끊긴 요청**은 시작 기준 330초 뒤 다시 접수할 수 있습니다. 5분마다 도는 정리 함수가 완료 기록을 보고 성공 또는 실패로 복구합니다.
- **앱의 상태 구독**은 6분 뒤 시간이 초과됩니다. 화면에서 벗어나면 구독과 타이머를 정리합니다. 화면 이탈로 서버의 작업까지 취소하진 않습니다.
- **문단 해설만 실패**하면 개요와 번역을 보존합니다. 해당 실패의 시도 번호로 문단 해설만 다시 요청할 수 있습니다.

## 재생과 반응은 어떤 시간을 쓰나요?

[usePlaybackFrame](../apps/frontend/src/features/player/hooks/usePlaybackFrame.ts)은 앱이 앞에 있고 연동한 세션이 일치할 때 위치를 읽습니다. [시간 계산](../apps/frontend/src/entities/player/utils/playbackFrame.ts)에서 두 시간을 나눕니다.

| 대상 | 기준 | 예시 |
| --- | --- | --- |
| 가사 줄 | 현재 위치에 곡별 표시 보정값을 더한 시간 | 재생 4.9초, 보정 +1.1초면 6.0초 줄 |
| 화면의 반응 구간 | 보정 전 재생 시간, 5초 단위 | 4.9초는 첫 구간 |
| 이모지 전송 | 누른 순간 기기에서 다시 읽은 시간 | 5.017초에 누르면 둘째 구간 |

곡마다 저장하는 보정값은 ±10초입니다. 재생을 멈추거나 세션이 바뀌면 이전 세션으로 반응을 보내지 않습니다. [기기 설정 복원](../apps/frontend/src/entities/setting/utils/parseSettingJSON.ts)은 유효한 항목만 읽습니다. 알림 동의와 빈도는 별도의 Android 저장소를 따릅니다.

## 데이터와 접근 범위

| 저장 위치 | 앱에서 읽을 수 있는 범위 | 변경 경로 |
| --- | --- | --- |
| `trackSummaries`, `tracks`, `stories` | 익명 로그인을 포함한 인증 사용자 | 서버 함수 |
| `stories/{id}/favorites/{uid}` | 본인 문서 한 건만 조회 | `setFavorite` |
| `stories/{id}/buckets` | 인증 사용자가 구간 합계를 읽음 | `createReaction` |
| 원본 `reactions`, 최근 조회, 호출 제한, 생성 작업과 완료 기록 | 클라이언트 접근 차단 | 서버 내부 처리 |
| `recordingKeys` | 클라이언트 접근 차단 | 곡을 새로 등록할 때 서버가 같은 녹음의 ID를 확인하고 길이별로 기록 |
| `storyOpeningClaims` | 앱에서 읽거나 쓰지 못함 | 곡과 언어별 첫 문장 호출을 중복 과금하지 않도록 생성 시각만 계속 보관 |
| `storyReports` | 앱의 직접 읽기와 쓰기 차단 | [신고 접수](../apps/functions/src/domains/social/reportStory.ts)와 만료 정리 |
| `notificationJobs` | 앱에서 읽거나 쓰지 못함 | `retrieveTrackNotiV2`와 `cleanExpiredServerData` |
| `storyRequestsV2/{requestId}` | 소유자 본인만 구독 | 요청 함수와 작업자 |
| `stage0_waitlist`, `stage0_events` | 읽기 차단 | 별도 랜딩 페이지가 형식에 맞는 새 항목만 작성 |

[Firestore 규칙](../firestore.rules) · [Realtime Database 규칙](../database.rules.json) · [접근 테스트](../tests/server/firebase.emulator.test.cjs) · [신청 폼 테스트](../tests/server/landing.emulator.test.cjs)

익명 로그인은 요청 사용자, App Check는 요청을 보낸 앱을 확인하는 데 씁니다. [인증 복구](../apps/frontend/src/core/callableRecovery.ts)는 동시에 발생한 인증 오류를 묶습니다. 같은 계정에 대해 30초 안에는 중복 갱신을 막고, 갱신 성공과 계정 일치 여부를 확인한 뒤 한 번만 다시 호출합니다. 운영에서 App Check를 끄지 않습니다.

## 같은 알림을 여러 번 요청하면 어떻게 되나요?

Android의 백그라운드 작업이 다시 시작되면 첫 요청이 처리되는 동안 새 요청이 다른 서버에 도착할 수 있습니다. [알림 진입점](../apps/functions/src/domains/notification/flows/retrieveTrackNoti/handler.ts)은 요청마다 앱과 사용자 인증, 입력과 호출 한도를 확인합니다. 그런 다음 [같은 작업을 찾습니다](../apps/functions/src/domains/notification/flows/retrieveTrackNoti/shareInsight.ts).

1. 사용자 ID, 검사한 입력 전체와 모델 설정을 조합해 문서 키를 만듭니다. 언어, 출처 지원 여부와 부가 정보도 구별합니다. 요청 원문과 계정 ID를 문서에 그대로 쓰지 않습니다.
2. 첫 요청이 60초 동안 작업을 맡습니다. 생성 호출은 재실행될 수 있는 Firestore 트랜잭션 밖에서 합니다. 다른 요청은 최대 45초, 또는 먼저 끝나는 작업 만료 시점까지 결과를 구독합니다.
3. 성공한 답은 10초 동안 다시 사용합니다. 표시할 내용이 없다는 성공 응답도 포함합니다. 문서에는 시도 번호, 만료 시각, 해당하는 경우 곡 ID와 안내 문장, 출처 등 응답이 남습니다.
4. 생성 실패 시 작업을 지웁니다. 서버가 종료되거나 저장에 실패해도 만료 뒤 새 요청이 작업을 맡을 수 있습니다. 늦게 돌아온 이전 작업은 새 결과를 덮어쓰지 못합니다.

재사용 가능 시간이 지나면 바로 무효입니다. 실제 문서는 아래의 주기적인 정리 작업이 삭제합니다. 처리 중인 요청이 없는 평소에도 문서 읽기와 쓰기가 추가됩니다.

## 중복 쓰기와 보관 기간

[반응과 집계 처리](../apps/functions/src/domains/social/callables.ts)는 관련 문서를 하나의 트랜잭션에서 읽고 씁니다. 좋아요는 원하는 상태가 이미 저장됐으면 개수를 바꾸지 않습니다. 같은 사용자의 같은 해석 조회는 30분 안에 한 번만 셉니다. 이모지 요청에는 작업 ID를 붙입니다. 동일한 요청을 재전송해도 구간 집계가 다시 증가하지 않습니다.

[좋아요 목록](../apps/functions/src/domains/social/listFavorites.ts)은 서버가 현재 계정의 문서만 최근 순으로 24개씩 반환합니다. [AI 해석 신고](../apps/functions/src/domains/social/reportStory.ts)는 첫 문장, 생성 중 결과와 저장된 해석을 구분합니다. 같은 해석과 버전, 위치, 사유의 신고는 한 건으로 합칩니다. 처음 접수한 시각에서 30일이 지나면 정리 대상입니다.

[정리 함수](../apps/functions/src/domains/maintenance/scheduled.ts)는 5분마다 만료 항목을 나눠 처리합니다. 완료된 요청은 마지막 갱신으로부터 24시간 뒤 정리 대상입니다. 생성 중간 저장도 24시간 만료 기준을 둡니다. 실제 삭제 시점은 처리량에 따라 더 늦을 수 있습니다. 곡과 공유 해석까지 24시간 뒤 삭제하는 구조는 아닙니다.

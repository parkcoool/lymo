# 가사 해석의 생성과 검증

[문서 목록](README.md) · [전체 요청 흐름](architecture.md) · [검증 기록](verification.md)

앱은 플레이어에서 **AI가 생성한 해석**임을 알립니다. 노래를 어떻게 읽을 수 있는지 설명하는 내용과, 실제 발매 배경처럼 근거가 필요한 사실을 구분합니다. 모델이 작성한 모든 설명을 사실로 보장할 수는 없습니다.

## 한 곡을 다섯 단계로 처리하는 이유

번역은 가사 줄 단위로 정렬돼야 합니다. 문단 해설에는 먼저 어디까지가 한 문단인지 정하는 결과가 필요합니다. [생성 함수](../apps/functions/src/domains/story/flows/generateStory/flow.ts)는 완료 순서를 강제할 필요가 없는 작업들을 함께 시작합니다.

```mermaid
flowchart LR
    Lines["시간이 붙은 가사"] --> Trans["줄별 번역"]
    Lines --> Words["단어 풀이"]
    Lines --> Intro["곡 개요"]
    Lines --> Parts["문단 경계"]
    Parts --> Sections["문단 해설"]
    Trans --> Save["단계별 검증과 저장"]
    Words --> Save
    Intro --> Save
    Parts --> Save
    Sections --> Save
    Save --> Preview["요청자에게 진행 상황 표시"]
    Save --> Story["공유 해석 확정"]
```

| 작업 | 모델 설정 | 앱에서 지킬 조건 |
| --- | --- | --- |
| 번역 | `gemini-3.8-flash` · `translation-2` | 가사 순서에 맞춰 표시합니다. 번역할 필요가 없는 위치는 비워 둘 수 있습니다. |
| 단어 풀이 | `gemini-3.8-flash` · `word-notes-2` | 줄 번호와 해당 줄의 표현을 연결합니다. |
| 곡 개요 | `gemini-3.8-flash` · `overview-2` | 가사 해석과 확인된 사실을 나눠 표시합니다. |
| 문단 경계 | `gemini-3.5-flash-lite` · `section-breaks-2` | 끝 줄의 위치를 순서대로 확인합니다. 가사가 한 줄뿐이면 모델 호출을 생략할 수 있습니다. |
| 문단 해설 | `gemini-3.8-flash` · `section-notes-2` | 확정된 문단과 풀이를 연결합니다. 실패한 문단 해설은 따로 재시도할 수 있습니다. |

모델을 바꿀 때는 [설정 원본](../apps/functions/src/config/aiModels.ts)과 이 표를 함께 갱신합니다. 작업 이름과 모델, 공급 경로, 프롬프트 버전은 결과의 `generation`에 기록합니다. 데이터베이스에 저장된 예전 해석이 설정 변경만으로 새로 생성되지는 않습니다.

## 외부 사실을 표시하는 조건

1. [곡 개요](../apps/functions/src/domains/track/flows/generateTrackOverview/flow.ts)와 [문단 해설](../apps/functions/src/domains/story/flows/generateSectionNotes/flow.ts)은 첫 시도에서 검색과 구조화된 JSON 응답을 요청합니다. 재시도에서는 검색을 유지하고 서버가 반환 형식을 검사합니다.
2. 모델이 적은 해석과 외부 사실 후보를 나눕니다. 링크는 공급자가 반환한 인용 정보에서 읽습니다. 문장 전체와 근거의 범위가 맞아야 합니다. 한글이나 이모지는 글자 수와 바이트 수가 다를 수 있습니다.
3. [근거 검사](../apps/functions/src/shared/utils/groundedClaims.ts)는 범위를 벗어나는 정보와 유효하지 않은 주소를 제외합니다. [표시 정책](../apps/functions/src/shared/utils/groundedDraft.ts)은 검색 제안이 따라온 응답의 외부 사실을 제외합니다. 근거가 없는 사실을 빼도 해석은 남길 수 있습니다.

출처가 붙었다는 것은 해당 문장에 대응하는 인용이 있다는 뜻입니다. 원문의 신뢰도, 해석의 취향이나 정확성은 사람이 따로 평가해야 합니다.

## 중간 실패가 최종 화면에 미치는 영향

- 모델 입력은 가사 300줄, 전체 텍스트 18,000자 이내로 제한합니다. 서버에서 한도를 검사한 후 생성 과정을 시작합니다.
- [중간 결과 저장](../apps/functions/src/domains/story/triggers/onStoryRequestCreate/helpers.ts)은 곡, 언어, 입력 내용, 모델 설정과 재시도 정보를 확인합니다. 같은 입력에서 성공한 단계는 다시 쓸 수 있습니다. 담당 작업자의 소유권이 끝나면 저장을 중단합니다.
- 문단 해설이 실패하면 해당 상태와 시도 번호를 기록합니다. 앱은 이미 생성된 개요와 번역을 읽을 수 있습니다. 재시도 때는 기존 해석의 나머지 항목을 재사용합니다.
- 최종 해석을 저장했는데 진행 상태 갱신만 실패했다면 [정리 함수](../apps/functions/src/domains/maintenance/scheduled.ts)가 완료 기록을 확인합니다. 호출 한 번이 반드시 모델 호출 한 번이라는 보장은 없습니다.

## 인사이트 알림은 별도 작업입니다

사용자가 알림을 선택한 경우에 [Android 작업](../apps/frontend/modules/media-notification-listener/android/src/main/java/expo/modules/medianotificationlistener/InsightWork.kt)이 현재 재생과 권한을 점검합니다. 서버는 `gemini-3.5-flash-lite`와 `notification-3` 설정을 씁니다. 외부 사실은 앱이 출처를 열 수 있고 근거 검사를 통과할 때만 사용합니다.

같은 사용자의 같은 입력이 겹치면 [진행 중인 요청](architecture.md)의 결과를 함께 씁니다. 이때도 각 요청은 인증과 호출 제한을 통과해야 합니다. 짧은 중복을 처리하는 문서와 곡에 저장되는 점수는 목적과 유효 기간이 다릅니다. [고정된 모델 응답으로 재현하기](../tests/android/README.md)

[알림 점수](../apps/functions/src/domains/track/flows/generateTrackInsight/scoring.ts)는 흥미 50%, 깊이 30%, 영향 20%를 합산합니다. 합계가 60점 미만이거나 적합한 문장이 없으면 알림 내용을 반환하지 않습니다. [저장한 점수](../apps/functions/src/domains/notification/flows/retrieveTrackNoti/scoreCache.ts)는 언어와 출처 지원 여부, 모델 설정을 구분합니다. 알림이 오지 않았다는 사실만으로 장애를 판단할 수 없습니다.

## 외부 호출 없이 검증하기

```sh
npm run build -w @lymo/functions
node --test tests/server/generation.unit.test.cjs tests/server/modelBoundary.unit.test.cjs \
  tests/server/groundedClaims.unit.test.cjs tests/server/providerTransport.unit.test.cjs
```

- [생성 테스트](../tests/server/generation.unit.test.cjs)는 부분 실패, 재시도와 중간 결과를 확인합니다.
- [모델 경계 테스트](../tests/server/modelBoundary.unit.test.cjs)와 [근거 테스트](../tests/server/groundedClaims.unit.test.cjs)는 잘못된 형식과 인용 누락을 검사합니다.
- [전송 테스트](../tests/server/providerTransport.unit.test.cjs)는 Genkit 1.45의 HTTP 전송을 모의 처리합니다. Vertex AI Global Interactions 경로, OAuth, 검색 설정, 응답 형식을 확인합니다.

실제 배포에서는 [Genkit 설정](../apps/functions/src/config/genkit.ts)이 `global` 리전과 `v1beta1` API, Functions 서비스 계정의 [Application Default Credentials](https://cloud.google.com/docs/authentication/application-default-credentials)를 사용합니다. 운영 측정에는 별도 비용이 생길 수 있습니다. [실제 확인 기록](verification.md)에는 테스트한 앱 버전, 생성 여부와 표본 범위를 남깁니다.

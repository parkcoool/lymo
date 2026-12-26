# 가사 해석의 생성과 검증

[문서 목록](README.md) · [전체 요청 흐름](architecture.md) · [검증 기록](verification.md)

앱은 플레이어에서 **AI가 생성한 해석**임을 알립니다. 노래를 어떻게 읽을 수 있는지 설명하는 내용과, 실제 발매 배경처럼 근거가 필요한 사실을 구분합니다. 모델이 작성한 모든 설명을 사실로 보장할 수는 없습니다.

## 먼저 읽는 한 문장

해석을 요청하면 기존 개요 영역에 한 문장부터 보여 주는 것이 목표입니다. [출시 앱의 표시 조건](../apps/frontend/src/entities/story/utils/storyPresentation.ts)은 진행 중인 상태라도 개요가 있으면 바로 읽을 수 있게 합니다. 전체 해석이 오면 같은 영역을 상세 개요로 바꿉니다. 완료 버튼이나 별도 화면은 추가하지 않았습니다.

1. 로그인, 앱 인증과 요청량 제한을 통과하고 새 요청을 등록하면 전체 해석 작업이 시작됩니다. 곡 번호로 접수한 새 해석에 한해 [첫 문장 생성](../apps/functions/src/domains/story/flows/generateOpening/flow.ts)을 병행합니다.
2. 같은 곡과 언어에 저장된 해석이 있으면 생략합니다. `storyOpeningClaims` 문서를 처음 만든 서버만 경량 모델을 한 번 호출할 수 있습니다. 응답이 끊기면 다시 결제될 위험이 있어 호출 권한을 돌려주지 않습니다. 같은 서버에 동시에 들어온 요청은 생성 중인 문장 하나를 공유합니다. 다른 서버로 간 요청은 전체 해석의 중간 결과를 기다릴 수 있습니다.
3. 가사에서 중복을 뺀 뒤 최대 10줄을 고릅니다. 긴 곡은 주어와 동작이 흩어지지 않도록 앞 4줄, 가운데 3줄, 끝 3줄을 묶어 고릅니다. 지시문과 발췌문의 합계를 UTF-8 960바이트 이내로 제한합니다. `gemini-3.5-flash-lite`를 검색 없이 호출합니다. 출력 상한은 256토큰입니다. [Vertex 요청 형식 검사](../tests/server/providerTransport.unit.test.cjs)는 설치된 Genkit 어댑터와 전송 형식을 비교합니다.
4. 요청 언어, 문장 끝, 길이, 링크, 가사 복사 여부 등을 검사합니다. 형식 검사만으로 해석의 정확성을 판단할 수는 없습니다. 결과가 불완전하거나 3.5초를 넘기면 첫 문장을 생략하고 기존 결과를 기다립니다. 이 구간의 추가 모델 호출은 재시도하지 않습니다.
5. 첫 문장은 개인 요청의 진행 상태에만 들어갑니다. 공유 해석, 재시도용 중간 저장, 조회 수, 최종 생성 기록에는 들어가지 않습니다. [동시 요청과 실패 검사](../tests/server/firebase.emulator.test.cjs)와 [화면 전환 검사](../tests/frontend/player.unit.test.cjs)가 두 경로를 확인합니다.

서버에 문장이 있어도 사용자가 못 볼 수 있습니다. 작업자 배정과 가사 자동 이동이 대표적인 경우입니다. 1.0.2는 작업자 지정 전에 도착한 문장을 먼저 읽습니다. [읽기 시간](../apps/frontend/src/features/player/hooks/useTracking.ts)은 다른 앱, Android 알림창이나 설정 창이 개요를 가리는 동안 멈춥니다. 해석이 실패하고 번역만 남으면 개요를 기다리지 않습니다.

시간은 첫 문장이 실제로 보일 때와 최종 저장을 마쳤을 때를 나눠 잽니다. [측정 결과와 범위](verification.md)를 참고하세요.

## 한 곡을 다섯 단계로 처리하는 이유

번역은 가사 줄 단위로 정렬돼야 합니다. 문단 해설에는 먼저 어디까지가 한 문단인지 정하는 결과가 필요합니다. [생성 함수](../apps/functions/src/domains/story/flows/generateStory/flow.ts)는 완료 순서를 강제할 필요가 없는 작업들을 함께 시작합니다.

```mermaid
flowchart LR
    Lines["순서가 정해진 가사"] --> Trans["줄별 번역"]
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
| 번역 | `gemini-3.8-flash` · `translation-5` | 가사 순서에 맞춰 표시합니다. 번역할 필요가 없는 위치는 비워 둘 수 있습니다. |
| 단어 풀이 | `gemini-3.8-flash` · `word-notes-4` | 줄 번호와 해당 줄의 표현을 연결합니다. |
| 곡 개요 | 첫 시도 `gemini-3.8-flash` → 재시도 `gemini-3.5-flash-lite` · `overview-4` | 가사 해석과 확인된 사실을 나눠 표시합니다. |
| 문단 경계 | `gemini-3.5-flash-lite` · `section-breaks-3` | 끝 줄의 위치를 순서대로 확인합니다. 가사가 한 줄뿐이면 모델 호출을 생략할 수 있습니다. |
| 문단 해설 | 첫 시도 `gemini-3.8-flash` → 재시도 `gemini-3.5-flash-lite` · `section-notes-4` | 확정된 문단과 풀이를 연결합니다. 실패한 문단 해설은 따로 재시도할 수 있습니다. |

모델을 바꿀 때는 [설정 원본](../apps/functions/src/config/aiModels.ts)과 이 표를 함께 갱신합니다. 작업 이름과 모델, 공급 경로, 프롬프트 버전은 결과의 `generation`에 기록합니다. 데이터베이스에 저장된 예전 해석이 설정 변경만으로 새로 생성되지는 않습니다.

일본어의 시간 표현을 옮길 때는 ‘어떤 시간 안에’와 ‘그 시간이 오기 전’을 구별합니다. 일본어 가나가 있는 곡에만 이 안내를 추가합니다. 긴 일본어·중국어 문장이 있는데 곡 전체의 번역이 비어 있으면 한 번 더 시도합니다. 한자 없이 쓴 문장도 확인합니다. 번역이 전부 비었을 때는 일부 일본어 추임새와 짧은 반복음만으로 재시도를 결정하지 않도록 합니다. 반복된 말이 문장의 일부면 그대로 셉니다. 모델에 넘기는 원문은 바꾸지 않습니다. [예문과 회귀 검사](../tests/server/modelBoundary.unit.test.cjs)의 범위 밖에서는 추임새를 단어로 오인하거나 짧은 번역 누락을 놓칠 수 있습니다.

## 외부 사실을 표시하는 조건

1. [곡 개요](../apps/functions/src/domains/track/flows/generateTrackOverview/flow.ts)는 첫 시도에서만 검색을 켭니다. [문단 해설](../apps/functions/src/domains/story/flows/generateSectionNotes/flow.ts)은 전체 가사와 문단을 바탕으로 설명합니다. 두 작업 모두 첫 시도와 재시도에 구조화된 JSON을 요청합니다. 검색 없이 경량 모델이 개요를 재시도할 때는 해설 본문을 필수로 받습니다. 서버는 매번 응답의 형식과 인용을 확인합니다.
2. 모델이 적은 해석과 외부 사실 후보를 나눕니다. 링크는 공급자가 반환한 인용 정보에서 읽습니다. 문장 전체와 근거의 범위가 맞아야 합니다. 한글이나 이모지는 글자 수와 바이트 수가 다를 수 있습니다.
3. [근거 검사](../apps/functions/src/shared/utils/groundedClaims.ts)는 범위를 벗어나는 정보와 유효하지 않은 주소를 제외합니다. [표시 정책](../apps/functions/src/shared/utils/groundedDraft.ts)은 검색 제안이 따라온 응답의 외부 사실을 제외합니다. 근거가 없는 사실을 빼도 해석은 남길 수 있습니다.

출처가 붙었다는 것은 해당 문장에 대응하는 인용이 있다는 뜻입니다. 원문의 신뢰도, 해석의 취향이나 정확성은 사람이 따로 평가해야 합니다.

## 중간 실패가 최종 화면에 미치는 영향

- 모델 입력은 가사 300줄, 전체 텍스트 18,000자 이내로 제한합니다. 서버에서 한도를 검사한 후 생성 과정을 시작합니다.
- [중간 결과 저장](../apps/functions/src/domains/story/triggers/onStoryRequestCreate/helpers.ts)은 곡, 언어, 입력 내용, 모델 설정과 재시도 정보를 확인합니다. 같은 입력에서 성공한 단계는 다시 쓸 수 있습니다. 담당 작업자의 소유권이 끝나면 저장을 중단합니다.
- 단어 풀이는 전체 22초 중 첫 11초를 넘겨 응답이 끊기면 남은 시간에 같은 모델로 한 번 더 시도합니다. 사용자가 취소했거나 제공자가 거절하면 이 재시도를 건너뜁니다. 생성이 실패하면 `skipped`를 남기고 번역과 개요를 저장합니다. 입력을 보관하는 중 생긴 오류와 요청 취소는 그대로 처리합니다.
- 문단 해설이 실패하면 해당 상태와 시도 번호를 기록합니다. 앱은 이미 생성된 개요와 번역을 읽을 수 있습니다. 재시도 때는 기존 해석의 나머지 항목을 재사용합니다.
- 최종 해석을 저장했는데 진행 상태 갱신만 실패했다면 [정리 함수](../apps/functions/src/domains/maintenance/scheduled.ts)가 완료 기록을 확인합니다. 호출 한 번이 반드시 모델 호출 한 번이라는 보장은 없습니다.

## 인사이트 알림은 별도 작업입니다

사용자가 알림을 선택한 경우에 [Android 작업](../apps/frontend/modules/media-notification-listener/android/src/main/java/expo/modules/medianotificationlistener/InsightWork.kt)이 현재 재생과 권한을 점검합니다. 서버는 `gemini-3.5-flash-lite`와 `notification-3` 설정을 씁니다. 외부 사실은 앱이 출처를 열 수 있고 근거 검사를 통과할 때만 사용합니다.

같은 사용자의 같은 입력이 겹치면 [진행 중인 요청](architecture.md)의 결과를 함께 씁니다. 이때도 각 요청은 인증과 호출 제한을 통과해야 합니다. 짧은 중복을 처리하는 문서와 곡에 저장되는 점수는 목적과 유효 기간이 다릅니다. [고정된 모델 응답으로 재현하기](../tests/android/README.md)

[알림 점수](../apps/functions/src/domains/track/flows/generateTrackInsight/scoring.ts)는 흥미 50%, 깊이 30%, 영향 20%를 합산합니다. 합계가 60점 미만이거나 적합한 문장이 없으면 알림 내용을 반환하지 않습니다. [저장한 점수](../apps/functions/src/domains/notification/flows/retrieveTrackNoti/scoreCache.ts)는 언어와 출처 지원 여부, 모델 설정을 구분합니다. 알림이 오지 않았다는 사실만으로 장애를 판단할 수 없습니다.

## 가사와 모델 입력 보호

운영 서버에서 Genkit의 개발 도구 연결과 입력·출력 전송을 끕니다. 기존 진단 도구가 실행 중이어도 Genkit의 입력과 답변, 예외 원문을 보내지 않습니다. [진입점 검사](../tests/server/entrypoint.unit.test.cjs)에서 수집기를 연결해 확인합니다. 앱이 요청한 생성과 검색에는 제공자에게 필요한 입력이 전달됩니다. [모델 호출 측정](../apps/functions/src/shared/utils/measureGeneration.ts)은 단계명과 실제 모델, 경과 시간, 응답 여부와 토큰 수를 기록합니다.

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

## 직접 쓴 예시로 실제 모델 평가하기

[평가 코드](../scripts/evaluate-stories.cjs)는 [예시 가사](../tests/quality/fixtures.cjs)만 사용합니다. 앱의 데이터베이스를 조회하거나 쓰지 않습니다. 실제 Vertex AI 요금이 발생합니다. 실행 계정에 프로젝트 접근 권한과 모델 호출 권한이 필요합니다.

```sh
npm run build -w @lymo/functions
report="$(mktemp)"
GCLOUD_PROJECT="${FIREBASE_PROJECT_ID:?프로젝트 ID를 설정하세요}" LYMO_VERTEX_EVALUATION=yes \
  LYMO_EVAL_OUTPUT="$report" node scripts/evaluate-stories.cjs
node scripts/summarize-stories.cjs "$report"
```

마지막에 `platform kitchen paper`처럼 예시 이름을 나열하면 해당 입력만 검사합니다. 첫 한 문장과 전체 작업을 따로 실행하므로 두 시간을 더하지 않습니다. 앱의 체감 시간에는 곡 조회, 서버 준비, 저장과 화면 갱신이 추가됩니다. 원문과 번역의 줄 수, 언어, 후렴구, 수량과 방향 등을 자동 검사합니다. 표현의 자연스러움과 감정에 대한 해석은 예시별 점검표로 따로 읽어 봅니다. 결과 파일에는 가상 입력에 대한 응답이 들어갑니다.

### 1.1.0 번역 평가

[2026년 12월 27일의 결과](evidence/story-v5.json)는 직접 쓴 10곡을 세 번씩 호출한 기록입니다. 한국어와 영어로 번역했습니다. 번역 프롬프트는 `translation-5`입니다. 휴대폰이나 데이터베이스를 통과하지 않은 Vertex AI 직접 호출입니다.

| 측정 항목 | 결과 |
| --- | --- |
| 번역·개요·문단 풀이 완성 | 30회 중 30회. 전체 작업 중앙값 13.14초, 최장 28.74초 |
| 별도로 부른 첫 문장 | 30회 중 27회가 표시 조건 통과. 통과한 문장의 응답 시간 중앙값 0.91초 |
| 전체 자동 검사 통과 | 30회 중 26회. 나머지 네 번은 선택 항목인 표현 풀이가 두 번 모두 늦어져 빠졌습니다. |
| 모델 사용량 | 본문 생성 179회 호출 중 146회에 사용량이 기록됐습니다. 기록된 합계는 108,359토큰입니다. 첫 문장과 사용량이 누락된 호출은 제외했습니다. |

세 번 모두 시간 표현이 중요한 두 곡에서 아침이 오기 전과 아침이 다 가기 전을 구분했습니다. 정오 직전과 직후의 순서도 확인했습니다. 자연스러움과 감정의 해석에는 여전히 차이가 있습니다. 원문에 없는 사건을 단정하지 않는지도 별도로 읽어야 합니다.

### 같은 가사로 비교한 처리 시간

각 곡을 처음 시험할 때는 `translation-2`로 한 번, 마지막에는 `translation-5`로 세 번 실행했습니다. 두 경우 모두 번역 모델은 `gemini-3.8-flash`였습니다. 아래 시간에는 번역과 다른 풀이를 함께 만드는 과정이 포함됩니다. 첫 문장 호출은 제외했습니다.

| 예시 | 처음 한 번 | 마지막 세 번 | 마지막 중앙값 |
| --- | ---: | --- | ---: |
| `platform` | 20.315초 | 10.893, 14.156, 17.357초 | 14.156초 |
| `kitchen` | 79.123초 | 8.581, 13.159, 8.011초 | 8.581초 |
| `paper` | 79.762초 | 4.658, 6.491, 13.120초 | 6.491초 |

초기 관측은 입력당 한 번입니다. 재시도 조건과 단계별 시간 제한도 바뀌었습니다. 모델의 응답 시간에도 편차가 있어 이 차이를 프롬프트 한 가지의 효과로 해석할 수 없습니다.

### 배포된 작업자 확인

12월 27일 08:21에 운영 Realtime Database의 대기열부터 최종 저장까지 확인했습니다. 가상 곡 세 곡에 서로 다른 시험 ID를 부여했습니다. 첫 문장 요청과 휴대폰의 왕복은 거치지 않았습니다. `cinder`를 먼저 실행하고 나머지 두 건은 동시에 실행했습니다.

| 예시와 출력 언어 | 번역한 줄 / 전체 | 표현 풀이 | 완료까지 |
| --- | ---: | ---: | ---: |
| `cinder` 영어 | 8 / 8 | 1개 | 15.858초 |
| `mixed` 한국어 | 5 / 8 | 3개 | 13.594초 |
| `raincoat` 한국어 | 15 / 16 | 3개 | 12.905초 |

세 곡 모두 저장 형식과 [언어별 검사](../tests/quality/checks.cjs)를 통과했습니다. 이미 출력 언어인 줄과 허밍에는 번역을 붙이지 않았습니다. 시간의 선후관계도 검사했습니다. 시험 문서와 요청을 지운 후 곡과 검색 요약이 각각 290건으로 돌아온 것을 확인했습니다. [갤럭시 실측값](verification.md)은 실행 경로가 다릅니다.

### 일본어의 반복어와 추임새를 구분하는지 확인하기

08:47에 [서버를 갱신](verification.md)한 직후 세 건을 함께 접수했습니다. 앞선 열 곡 평가와는 별개입니다. 같은 방식으로 대기열부터 저장까지 잰 값입니다.

| 직접 만든 입력 | 확인 결과 | 완료까지 |
| --- | --- | ---: |
| 끝을 늘인 문장과 반복되는 동사가 있는 일본어 8줄 | 여덟 줄 모두 번역했습니다. ‘どこにもいかないいい’가 두 번 모두 ‘어디에도 가지 않아’로 번역됐습니다. | 14.176초 |
| 한국어 네 줄과 가나로 표기한 추임새 네 줄 | 번역을 여덟 줄 모두 비워 두고 개요와 문단, 표현 한 개를 저장했습니다. | 17.728초 |
| `raincoat` 16줄 | 한국어 한 줄을 빼고 15줄을 번역했습니다. 시간의 선후와 전환점 검사도 통과했습니다. | 13.960초 |

세 건 모두 `FINISHED`와 문단 풀이 `READY`를 확인했습니다. 08:48에 시험 자료를 정리했습니다. 이 시험에서는 실제 모델의 응답을 확인했습니다. 모델이 의미 있는 문장의 번역을 전부 누락했을 때의 재시도는 [고정 응답 검사](../tests/server/modelBoundary.unit.test.cjs)로 재현합니다.

### 같은 결과 다시 검사하기

[집계 스크립트](../scripts/summarize-stories.cjs)에 모델 설정이 같은 결과 파일을 여러 개 넘길 수 있습니다. 저장된 결과에 [현재 기준](../tests/quality/checks.cjs)을 다시 적용합니다. 모델 호출은 없습니다. 개별 결과에는 가사와 생성 내용이 포함됩니다. 집계 파일에는 예시 이름, 시간, 검사 실패 항목과 사용량만 남습니다. 특정 검사에 실패해 평가 명령이 종료 코드 1을 반환한 경우에도 저장된 기록으로 원인을 확인할 수 있습니다.

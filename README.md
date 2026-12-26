<img src="docs/assets/icon.png" width="68" alt="Lymo 아이콘">

# Lymo

**노래를 따라가며 한 줄의 뜻을 읽고, 마음에 든 표현을 내 것으로 만듭니다.**

[Google Play](https://play.google.com/store/apps/details?id=com.parkcool.lymoapp) · [예시와 복습 40초](docs/assets/v1.1/tour.mp4) · [음악 연동 30초](docs/assets/v1.1/live.mp4) · [다섯 화면 전후 비교](docs/design.md) · [1.1.0 화면과 기능](docs/reader.md) · [실행 방법](docs/development.md) · [검증 기록](docs/verification.md)

<p>
<img src="docs/assets/v1.1/home.png" width="30%" alt="달빛 산책의 첫 화면과 권한 없이 볼 수 있는 예시">
<img src="docs/assets/v1.1/reader.png" width="30%" alt="감상, 해석, 학습 탭과 한 줄씩 읽는 번역과 해설">
<img src="docs/assets/v1.1/practice.png" width="30%" alt="보관함에 저장한 표현 lend를 복습하는 카드">
</p>

### Lymo 1.1.0

- **바로 읽기** — 음악이나 권한이 없어도 ‘달빛 산책’을 열 수 있습니다. 예시 곡은 소리 없이 한 줄씩 넘어갑니다.
- **듣던 노래 연결하기** — 재생 중인 곡을 찾아 현재 줄을 강조합니다. 직접 검색해서 같은 제목의 다른 녹음을 고를 수도 있습니다.
- **읽는 방식 바꾸기** — 감상에서는 가사에 집중합니다. 해석에서는 곡의 맥락을 읽고, 학습에서는 뜻을 먼저 떠올린 뒤 번역을 펼칩니다.
- **다시 찾기** — 최근에 읽던 위치, 좋아요, 가사와 표현을 보관함에서 엽니다. 모르는 표현만 골라 다시 풀 수 있습니다.

[안드로이드 시연](tests/android/README.md)에는 직접 쓴 가상 곡을 사용했습니다. [그림 제작 과정](tests/android/session/artwork.md)과 [운영 기기에서 측정한 결과](docs/verification.md)를 따로 남겼습니다.

## 어떤 문제를 풀었나요?

| 상황 | 설계와 확인 방법 |
| --- | --- |
| 노래가 재생되는 동안 같은 줄을 여러 번 그릴 수 있습니다. | 가사 경계와 재생 상태 변화를 기다립니다. [60초 모의 재생](tests/frontend/playback.unit.test.cjs)에서 기존 입력 600회와 새 입력 120회가 각각 같은 28개 화면 상태로 묶였습니다. |
| 서버에 좋아요가 저장된 직후 연결이 끊길 수 있습니다. | 같은 사용자와 해석의 요청을 순서대로 처리합니다. 서버 결과를 다시 확인한 뒤 실패 여부를 안내합니다. [복구 코드](apps/frontend/src/entities/player/ui/StoryInfo/favoriteMutation.ts) |
| 곡을 다시 열 때도 모델 도구를 준비하면 기다리는 시간이 생깁니다. | 저장된 곡은 Firestore에서 바로 읽습니다. 로컬에서 [서버 함수 11개의 초기 로딩](docs/verification.md)이 중앙값 333ms에서 74ms로 줄었습니다. |
| Android가 알림 작업을 다시 시작하면 중복 생성 요청이 들어올 수 있습니다. | 같은 계정의 요청이 겹치면 진행 중인 작업의 답을 기다립니다. [로컬 실험](tests/android/README.md)에서 요청 3건을 처리할 때 테스트 모델 호출이 3회에서 1회로 줄었습니다. |
| 외부 곡 검색이 거절되면 처음 듣는 곡에서 해석을 시작할 수 없었습니다. | 기존 곡을 먼저 찾고, 외부 검색 장애가 나면 제목과 가수, 길이와 시간 가사를 대조합니다. 일치하는 녹음만 등록합니다. [장애 재현 검사](tests/server/trackOutage.unit.test.cjs) |
| 전체 해석이 끝날 때까지 화면을 읽기 어렵습니다. | 기존 개요 영역에 첫 문장을 띄웁니다. 같은 곡과 언어의 첫 문장에는 경량 모델을 최대 한 번 호출합니다. [단계별 처리와 예외](docs/generation.md) |
| 긴 해석을 만들다가 문단 풀이 하나가 실패할 수 있습니다. | 끝난 단계는 저장하고 진행 상태를 먼저 보여 줍니다. 번역과 개요를 유지한 채 실패한 부분을 다시 요청할 수 있습니다. [생성 과정](docs/architecture.md) |

위 수치는 모의 재생과 로컬 Node.js 실험 결과입니다. 기기 화면의 실제 렌더 횟수와 운영 서버 응답 시간은 따로 측정해야 합니다.

## 프로젝트 범위

- **[박시원](https://github.com/parkcoool)** · 기획, 디자인, Android 앱과 백엔드 개발
- **앱** · React Native 0.81, Expo SDK 54, TypeScript, TanStack Query 5, Kotlin MediaSession
- **서버** · Firebase Functions 2세대, Node.js 22, Firestore, Realtime Database, Firebase Authentication, App Check
- **콘텐츠** · Spotify의 곡 정보, LRCLIB의 시간 가사와 일반 가사, Genkit과 Vertex AI
- **대상** · Google Play용 Android 앱을 관리하는 `archive/v1` 브랜치입니다. 설정과 문서는 이 브랜치에 맞췄습니다.

## 처음 실행할 때

Node.js 22.18 이상 22.x를 사용합니다. 저장소 루트에서 아래 명령으로 코드와 번들, 단위 테스트를 확인할 수 있습니다. 이 단계에는 운영 인증 파일이 필요 없습니다.

```sh
npm ci
export GOOGLE_SERVICES_JSON="$PWD/apps/frontend/config/google-services.demo.json"
npm run verify
```

| 다음에 하고 싶은 일 | 읽을 곳 |
| --- | --- |
| 실제 화면과 설계 결정을 짧게 소개하기 | [포트폴리오](docs/portfolio.md) |
| 키 없이 개발 앱에서 기기 연동과 가사 이동 확인하기 | [개발 환경](docs/development.md) → [무음 재생 테스트](tests/android/README.md) |
| 요청, 데이터 소유권과 실패 복구 이해하기 | [시스템 구조](docs/architecture.md) · [AI 생성과 검증](docs/generation.md) |
| 출시 판정과 문제 대응하기 | [검증 기록](docs/verification.md) · [배포와 복구](docs/operations.md) |

면접이나 발표에 쓸 때는 `npm run docs:portfolio`를 실행합니다. `dist/lymo-portfolio.html` 한 파일에 40초 무음 시연, 화면 확대와 재생 위치 실험이 함께 담깁니다. 브라우저에서 열면 인터넷 없이도 볼 수 있습니다. [제작 방법](docs/development.md) · [문서 전체 보기](docs/README.md)

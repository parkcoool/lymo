<img src="docs/assets/icon.png" width="68" alt="Lymo 아이콘">

# Lymo

**지금 듣는 노래의 가사를 따라가며, 한 줄의 뜻부터 곡의 배경까지 읽는 Android 앱입니다.**

음악 앱에서 재생을 시작하고 Lymo에서 **기기와 연동하기**를 누릅니다. 곡을 듣는 동안 해당 줄의 번역과 단어 풀이를 볼 수 있습니다. 지금 재생 중인 곡이 없어도 인기 곡과 새로 등록된 곡의 해석을 읽을 수 있습니다.

[Google Play에서 열기](https://play.google.com/store/apps/details?id=com.parkcool.lymoapp) · [34초 시연](docs/assets/presentation.mp4) · [프로젝트 이야기](docs/portfolio.md) · [구조와 설계](docs/architecture.md) · [직접 실행하기](docs/development.md) · [검증 기록](docs/verification.md)

<p>
<img src="docs/assets/home.png" width="30%" alt="홈의 현재 곡과 인기 곡 목록">
<img src="docs/assets/overview.png" width="30%" alt="곡 개요, AI 생성 안내와 좋아요">
<img src="docs/assets/reaction.png" width="30%" alt="재생 중인 가사 강조, 문단 해설과 이모지 반응">
</p>

> Android 개발 앱에 [직접 만든 예시 곡](tests/android/seed.mjs)을 넣어 촬영했습니다. 화면의 가사, 번역, 해설은 테스트용 문장입니다. [표지 제작 기록](tests/android/session/artwork.md)

**Android 1.0.2(72) · 2026년 12월 26일 Google Play 출시**

갤럭시 S25에서 스토어로 업데이트하고 YouTube Music의 새 곡 두 개를 연동했습니다. 한 곡은 첫 해석을 **8.169초 이내**에 읽었고 전체 해석은 44.062초에 저장됐습니다. 다른 한 곡은 일치하는 녹음을 찾지 못해 생성까지 가지 못했습니다. [출시 기록과 측정 조건](docs/verification.md)

## 어떤 문제를 풀었나요?

| 상황 | 설계와 확인 방법 |
| --- | --- |
| 재생 시간이 0.1초씩 바뀌어도 같은 가사 줄에 머물 때가 많습니다. | 위치를 읽는 주기는 유지했습니다. 강조할 줄이나 반응 구간이 바뀔 때 화면 상태를 갱신합니다. [60초 모의 재생](tests/frontend/playback.unit.test.cjs)에서 600번의 입력이 28개 상태로 묶였습니다. |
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
- **콘텐츠** · Spotify의 곡 정보, LRCLIB의 시간 정보가 있는 가사, Genkit과 Vertex AI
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

면접이나 발표에 쓸 때는 `npm run docs:portfolio`를 실행합니다. `dist/lymo-portfolio.html` 한 파일에 34초 무음 시연, 화면 확대와 재생 위치 실험이 함께 담깁니다. 브라우저에서 열면 인터넷 없이도 볼 수 있습니다. [제작 방법](docs/development.md) · [문서 전체 보기](docs/README.md)

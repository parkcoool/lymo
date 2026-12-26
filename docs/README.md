# Lymo 문서

[저장소 홈](../README.md) · [Google Play](https://play.google.com/store/apps/details?id=com.parkcool.lymoapp)

이 문서는 Android 출시 코드를 담은 `archive/v1`을 기준으로 합니다. 프로젝트를 소개할 때와 직접 고칠 때 필요한 정보를 나눴습니다.

## 목적에 맞춰 읽기

| 목적 | 먼저 읽기 | 다음에 볼 근거 |
| --- | --- | --- |
| 제품과 개발자의 역할 소개 | [다섯 화면 전후 비교](design.md) · [1.1.0 사용 흐름](reader.md) · [설계 과정](portfolio.md) | [예시와 복습 40초](assets/v1.1/tour.mp4) · [음악 연동 30초](assets/v1.1/live.mp4) · [앱 화면](assets/v1.1/) · [실험 기록](verification.md) |
| 기기 재생이 가사와 맞는 원리 이해 | [시스템 구조](architecture.md) | [재생 상태 계산](../apps/frontend/src/entities/player/utils/playbackFrame.ts) |
| 새 곡의 조회 실패와 중복 등록 재현 | [곡 검색과 복구](architecture.md) · [운영 대응](operations.md) | [외부 서비스 장애 테스트](../tests/server/trackOutage.unit.test.cjs) |
| 해석 생성과 출처 확인 | [AI 생성과 검증](generation.md) | [모델 응답 테스트](../tests/server/modelBoundary.unit.test.cjs) |
| 첫 문장이 늦거나 화면 위로 사라질 때 | [기기 측정과 재현](verification.md) | [읽기 시간과 대기 처리](../apps/frontend/src/features/player/hooks/useTracking.ts) · [첫 문장 재현](../tests/android/README.md) |
| 운영 키 없이 시작 | [개발 환경](development.md) | [Android 무음 연동 테스트](../tests/android/README.md) |
| 새 버전 출시와 문제 대응 | [배포와 복구](operations.md) | [출시 검증 기록](verification.md) |

## 문서를 고칠 때

- 화면이 바뀌면 [예시 데이터](../tests/android/seed.mjs)로 새로 촬영합니다. 기기 소유자의 알림, 계정, 실제 청취 기록은 넣지 않습니다.
- 앱과 서버의 약속을 바꾸면 [공통 스키마](../packages/schemas/src/), [구조 문서](architecture.md), 서버와 앱의 테스트를 같이 고칩니다.
- 모델이나 프롬프트가 바뀌면 [모델 설정](../apps/functions/src/config/aiModels.ts)과 [생성 문서](generation.md)를 맞춥니다. 모의 응답과 운영 호출 기록을 나눕니다.
- 성능 수치에는 실행 환경, 입력 크기, 반복 횟수와 비교 대상을 적습니다. 실험에 쓴 두 커밋과 [함수 로딩 측정](evidence/functions-load.json), [새 곡 조회 측정](evidence/track-load.json)을 남깁니다.
- 릴리스마다 앱의 버전 코드, 서버 배포 대상, 스토어 상태, 설치 확인, 남은 한계를 [검증 기록](verification.md)에 추가합니다.
- 저장소 루트에서 `npm run docs:check`로 연결과 자료를 확인합니다. `npm run docs:portfolio`로 공유용 파일을 다시 만들 수 있습니다.

## 이 문서에 사용한 자료

앱에 넣은 ‘달빛 산책’은 직접 쓴 무음 예시입니다. 문서의 화면은 별도 데모 환경에서 촬영했습니다. [그림 제작 과정](../tests/android/session/artwork.md)과 [무음 미디어 세션](../tests/android/session/SessionActivity.java)을 함께 보관합니다. 초기에 사용한 소개 이미지와 이전 배포 절차는 [변경 전 README](https://github.com/parkcoool/lymo/blob/2b7ebdf018c8bbee89223ee746f7ff8260d3b6d6/README.md)에서 볼 수 있습니다. 저장소 접근 권한이 필요합니다.

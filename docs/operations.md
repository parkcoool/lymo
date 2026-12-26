# Android와 Firebase 배포 및 복구

[문서 목록](README.md) · [개발 환경](development.md) · [실제 출시 기록](verification.md)

출시용 코드는 `archive/v1`에 있습니다. 코드 변경을 푸시하면 [검증 워크플로](../.github/workflows/verify.yml)가 실행됩니다. `docs/**` 또는 마크다운만 바뀌면 앱 빌드는 생략됩니다. [문서 검사](../.github/workflows/docs.yml)는 별도로 실행됩니다. [Firebase 배포 워크플로](../.github/workflows/deploy-functions.yml)의 배포 작업은 `main`에만 열려 있습니다. 현재 브랜치에서 서버를 갱신할 때는 아래의 대상 지정 명령을 사용합니다.

## 1. 배포 전 확인

- `git status --short --branch`와 `git rev-parse HEAD`로 검증할 소스를 정합니다. 앱과 서버의 커밋이 다르면 각각 기록합니다.
- [개발 환경](development.md) 순서로 `npm ci`, `npm run verify`, `npm run test:emulator`, Android 빌드와 [가상 기기 검사](../tests/android/README.md)를 실행합니다. 기존 설치 앱도 같은 함수와 규칙을 쓸 수 있는지 살펴봅니다.
- Firebase CLI 로그인과 `.firebaserc`의 프로젝트를 확인합니다. 아래 명령은 대상 프로젝트를 명시해야 실행됩니다. 이전 함수의 이름, 위치, 활성 리비전과 현재 규칙을 별도로 기록해 둡니다.
- 앱은 Firebase 익명 로그인을 씁니다. 운영 Android의 [Play Integrity 기반 App Check](https://firebase.google.com/docs/app-check/android/play-integrity-provider)에 **Play 앱 서명** 인증서를 등록합니다. EAS 업로드 키와 구분합니다.
- `SPOTIFY_CLIENT_SECRET`은 Firebase Secret Manager에서 관리합니다. 필요한 경우 `SPOTIFY_CLIENT_ID`를 환경 설정에 둡니다. `LYMO_DATABASE_REGION`은 실제 Realtime Database 위치와 맞춥니다. 기본값은 `us-central1`입니다. 별도 주소가 필요할 때만 `LYMO_DATABASE_URL`을 지정합니다.
- 모델 호출은 런타임 서비스 계정의 ADC를 사용합니다. Vertex AI API, 과금 설정과 런타임 계정의 `aiplatform.interactions.create`, `serviceusage.services.use` 권한을 확인합니다. 관리자 키와 앱 설정 파일의 실제 값은 저장소, 빌드 로그, 공유 자료에 넣지 않습니다.

## 2. 현재 서버만 갱신

저장소에 잠긴 Firebase CLI를 사용합니다. 프로젝트 ID는 배포할 환경에서 `FIREBASE_PROJECT_ID`에 설정합니다.

```sh
npm exec -- firebase functions:list --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}"
targets=$(node scripts/deploy-functions.mjs --list)
printf '%s\n' "$targets"
npm exec -- firebase deploy --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}" \
  --only "$targets" --non-interactive --dry-run
```

목록과 검사 결과를 확인한 뒤 같은 커밋에서 아래 명령을 실행합니다. 이 명령은 실제 서비스를 변경합니다.

```sh
npm run be:deploy -- --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}"
```

[배포 대상 코드](../scripts/deploy-functions.mjs)와 [함수 진입점 검사](../tests/server/entrypoint.unit.test.cjs)가 아래 11개를 대조합니다. 이전 앱용 `retrieveTrack`, `retrieveTrackNoti`, `onStoryRequestCreate`와 확장 기능은 대상에 넣지 않습니다.

| 용도 | 이름 | 위치 |
| --- | --- | --- |
| 곡과 알림 | `retrieveTrackV2`, `retrieveTrackNotiV2` | `asia-northeast3` |
| 해석 요청 | `requestStory` | `asia-northeast3` |
| 해석 생성 | `processStoryRequest` | Realtime Database와 같은 위치 |
| 사용자 동작 | `setFavorite`, `recordStoryView`, `createReaction` | `asia-northeast3` |
| 홈 요약 | `syncTrackSummary`, `backfillTrackSummaries` | `asia-northeast3` |
| 만료 처리 | `maintainStoryRequests`, `cleanExpiredServerData` | `asia-northeast3` |

**알림 중복 처리만 배포할 때**는 위의 전체 함수 명령 대신 아래 대상을 씁니다. `notificationJobs`를 쓰는 함수와 만료 문서를 정리하는 함수를 함께 갱신합니다. 실제 배포 뒤 5분 주기 작업의 다음 HTTP 응답과 새 리비전 이름을 대조합니다.

```sh
targets=functions:default:retrieveTrackNotiV2,functions:default:cleanExpiredServerData
npm exec -- firebase deploy --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}" --only "$targets" --non-interactive --dry-run
# 대상과 컴파일 결과를 확인한 뒤에만 실제 배포
npm exec -- firebase deploy --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}" --only "$targets" --non-interactive
```

**규칙과 색인은 별도로 배포합니다.** 예를 들어 Realtime Database 규칙만 바뀐 경우 운영 규칙과 이전 커밋의 차이를 먼저 확인합니다. 다른 사람이 변경한 규칙이 있으면 통합한 뒤 다시 테스트합니다.

```sh
npm exec -- firebase database:get /.settings/rules --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}"
npm exec -- firebase deploy --only database --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}" --non-interactive
npm exec -- firebase database:get /.settings/rules --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}"
```

배포 뒤 JSON을 파싱해 [규칙 파일](../database.rules.json)과 비교합니다. Firestore에는 `firestore:rules`와 `firestore:indexes`가 각각 있습니다. 전부 한 번에 배포하거나 삭제를 강제하면 운영에만 남은 리소스가 영향을 받을 수 있습니다.

## 3. Android 출시

[앱 설정](../apps/frontend/app.config.ts)과 [EAS 설정](../apps/frontend/eas.json)을 확인합니다. 버전 이름은 [앱 패키지](../apps/frontend/package.json)에 있습니다. 버전 코드는 EAS에서 자동 증가합니다. 운영용 `GOOGLE_SERVICES_JSON`은 EAS의 production 환경에 등록한 파일을 씁니다. 개발용 터미널 설정을 넘기지 않습니다.

```sh
cd apps/frontend
unset GOOGLE_SERVICES_JSON EXPO_PUBLIC_FIREBASE_EMULATOR_HOST
eas whoami
eas build --platform android --profile production --non-interactive
```

빌드에 기록된 소스 커밋, 패키지명 `com.parkcool.lymoapp`, 버전 코드, 서명, SDK와 ABI를 확인합니다. 내려받은 번들은 `jarsigner -verify`와 `bundletool validate`로 확인할 수 있습니다. 네 가지 ABI별로 `libreanimated.so`와 `libworklets.so`가 모두 있어야 합니다. 빌드가 여러 개라면 **검증한 빌드 ID**를 사용합니다.

**제출 경로는 한 번에 하나만 사용합니다.** 현재 Google Play 제출 계정의 권한이 확인되지 않았다면 Play Console에서 직접 업로드합니다. 제출 권한이 있는 EAS 계정에서는 아래 명령을 쓸 수 있습니다. 이 프로필은 프로덕션 전체 출시를 요청합니다.

```sh
: "${BUILD_ID:?검증한 EAS 빌드 ID를 설정하세요}"
eas submit --platform android --profile play-production --id "$BUILD_ID" --non-interactive
eas submit:list --platform android --limit 3 --json
```

직접 제출할 때는 Play Console의 **테스트 및 출시 → 프로덕션 → 새 버전 만들기**로 이동합니다. 기존 임시본과 이미 업로드한 번들이 있는지 확인합니다. 같은 버전 코드를 중복 업로드하지 않습니다. 한국어 출시 노트를 작성하고 기기 지원 범위, 경고, 제공 국가와 출시율을 검토합니다. 게시 개요에서 관련 변경만 선택된 상태로 심사를 요청합니다.

## 4. 출시 확인과 장애 대응

| 확인 지점 | 정상 기준 | 문제가 있다면 |
| --- | --- | --- |
| 서버 배포 | 대상 함수가 모두 `ACTIVE`, 위치와 런타임 일치 | 실패한 이름과 직전 리비전을 기록하고 해당 함수의 빌드 로그를 확인합니다. |
| 자동 실행 | 세 정리·요약 작업이 주기적으로 성공 | 스케줄러 호출 결과, 서비스 계정, 지역과 리비전을 봅니다. |
| Play Console | 새 버전이 프로덕션에서 사용자에게 제공됨 | 검토 중, 게시 대기, 반려를 구분합니다. 검토 중에는 같은 파일을 다시 올리지 않습니다. |
| 기기 | Play에서 업데이트한 버전 코드와 설치 출처 일치 | 계정과 대상 국가, 배포 비율, 기기 호환성을 확인합니다. |
| 인증 | 새 버전에서 보호된 호출 성공, App Check 유효 | 앱 서명, 프로젝트, 익명 로그인과 기기 시간을 확인합니다. 운영 검증을 해제하지 않습니다. |
| 플레이어 | 홈 → 곡 → 기존 해석이 열리고 좋아요가 갱신됨 | 클라이언트 오류 코드와 같은 시각의 호출 상태를 확인합니다. 테스트 좋아요는 원래대로 돌립니다. |
| 새 해석 | 진행 단계와 최종 해석이 일치 | [요청 시간과 복구](architecture.md), [모델 검증](generation.md), 작업 완료 기록을 확인합니다. |
| 알림 | 동의와 재생 상태에 맞게 동작 | 알림 접근, 알림 권한과 채널, 언어, 빈도, 서버의 표시 기준을 차례로 봅니다. |

기기의 앱 버전과 설치 출처만 확인할 때는 아래처럼 읽습니다. `DEVICE`에는 대상 기기 하나를 지정합니다.

```sh
adb -s "$DEVICE" shell dumpsys package com.parkcool.lymoapp | grep -E 'versionCode=|versionName='
adb -s "$DEVICE" shell pm list packages -i --user 0 com.parkcool.lymoapp
```

Cloud Logging은 시간, 서비스 이름, 상태, 지연과 검증 결과만 뽑습니다. 요청 원문, 가사, 사용자 식별자, 토큰은 공유 자료에서 제외합니다.

```sh
gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name=~"^(setfavorite|recordstoryview|retrievetrackv2|retrievetracknotiv2|requeststory|createreaction|processstoryrequest|cleanexpiredserverdata|maintainstoryrequests|backfilltracksummaries)$"' \
  --project="${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}" --freshness=30m --limit=50 \
  --format='table(timestamp,resource.labels.service_name,resource.labels.revision_name,severity,httpRequest.status,httpRequest.latency,jsonPayload.verifications.app,jsonPayload.code)'
```

## 5. 복구와 이전 설치 앱

**앱 회귀**가 확인되면 진행 중인 단계적 출시를 중단할 수 있는지 확인합니다. 이미 전체 출시된 경우에는 마지막 정상 코드에 더 높은 버전 코드를 부여한 수정 빌드를 만듭니다. 앱 데이터나 사용자 계정을 지우지 않습니다.

**서버 회귀**는 마지막 정상 커밋을 별도 작업 폴더에서 빌드해 실패한 함수만 이름으로 다시 배포합니다. 현재 앱이 기대하는 입력 형식과 응답 형식이 유지되는지 확인합니다. 규칙 복구는 보관한 이전 규칙과 현재 데이터를 비교하고 에뮬레이터 검증을 거친 뒤 해당 서비스만 배포합니다. 서버를 되돌려도 이미 기록한 조회나 새 해석은 자동으로 없어지지 않습니다.

**예전 구조에서 처음 전환할 때**는 다음 순서가 필요합니다. 현재 출시 환경에 매번 반복하는 과정은 아닙니다.

1. `main` 자동 배포를 쓰는 환경이라면 `FIREBASE_PAUSE_AUTO_DEPLOY=true`로 설정합니다. GitHub 배포에는 `FIREBASE_PROJECT_ID`와 `FIREBASE_SERVICE_ACCOUNT_KEY`가 필요합니다.
2. `prepare-upgrade`는 새 조회·알림 함수와 홈 요약 두 함수, 색인을 준비합니다. `maintenance/trackSummariesV1`에서 `complete`와 `skippedCount`를 확인합니다. 구버전의 `tracks` 색인도 유지합니다.
3. 새 앱과 서명이 준비되면 `cutover-upgrade`에서 규칙을 먼저 적용하고 이름이 지정된 함수들을 갱신합니다. 그때부터 직접 쓰기를 사용하던 구버전 사용자는 해석 생성과 반응 기능을 쓰려면 앱을 갱신해야 합니다.
4. 새 앱을 확인하고 과거 함수 사용량을 따로 점검합니다. 구버전 함수에는 최신 함수의 입력 검사와 호출 제한을 그대로 기대할 수 없습니다. 과거 함수 폐기는 별도의 운영 결정입니다.

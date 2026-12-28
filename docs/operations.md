# Android와 Firebase 배포 및 복구

[문서 목록](README.md) · [개발 환경](development.md) · [실제 출시 기록](verification.md)

출시 코드를 확인할 때는 원격 `dev`와 `main`의 커밋을 대조합니다. [Firebase 배포 워크플로](../.github/workflows/deploy-functions.yml)는 `main`에 배포 대상 파일이 바뀌면 [검증 워크플로](../.github/workflows/verify.yml)를 먼저 실행합니다. 검증 통과와 실제 배포 완료는 각각 확인합니다. `dev`에 직접 푸시할 때는 자동 검증이 실행되지 않습니다. [문서 검사](../.github/workflows/docs.yml)는 별도입니다. 필요한 서버 기능만 갱신할 때는 아래의 대상 지정 명령을 사용합니다.

## 1. 배포 전 확인

- `git status --short --branch`와 `git rev-parse HEAD`로 검증할 소스를 정합니다. 앱과 서버의 커밋이 다르면 각각 기록합니다.
- [개발 환경](development.md) 순서로 `npm ci`, `npm run verify`, `npm run test:emulator`, Android 빌드와 [가상 기기 검사](../tests/android/README.md)를 실행합니다. 기존 설치 앱도 같은 함수와 규칙을 쓸 수 있는지 살펴봅니다.
- Firebase CLI 로그인과 `.firebaserc`의 프로젝트를 확인합니다. 아래 명령은 대상 프로젝트를 명시해야 실행됩니다. 이전 함수의 이름, 위치, 활성 리비전과 현재 규칙을 별도로 기록해 둡니다.
- 앱은 Firebase 익명 로그인을 씁니다. 운영 Android의 [Play Integrity 기반 App Check](https://firebase.google.com/docs/app-check/android/play-integrity-provider)에 **Play 앱 서명** 인증서를 등록합니다. EAS 업로드 키와 구분합니다.
- `SPOTIFY_CLIENT_SECRET`은 Firebase Secret Manager에서 관리합니다. 필요한 경우 `SPOTIFY_CLIENT_ID`를 환경 설정에 둡니다. `LYMO_DATABASE_REGION`은 실제 Realtime Database 위치와 맞춥니다. 운영 기본값은 `us-central1`입니다. 배포 전 Firebase CLI가 트리거 위치를 읽을 수 있도록 `apps/functions/.env.<프로젝트 ID>`에 `LYMO_DATABASE_REGION=us-central1`처럼 실제 위치를 한 줄로 둡니다. 기존 파일의 나머지 항목은 유지합니다. GitHub 배포는 같은 이름의 저장소 변수를 읽습니다. 별도 주소가 필요할 때만 `LYMO_DATABASE_URL`을 지정합니다.
- 모델 호출은 런타임 서비스 계정의 ADC를 사용합니다. Vertex AI API, 과금 설정과 런타임 계정의 `aiplatform.interactions.create`, `serviceusage.services.use` 권한을 확인합니다. 관리자 키와 앱 설정 파일의 실제 값은 저장소, 빌드 로그, 공유 자료에 넣지 않습니다.

### GitHub 자동 배포 인증

`main`에 [배포 대상 경로](../.github/workflows/deploy-functions.yml)가 바뀌면 검증 세 개를 통과한 뒤에만 배포합니다. 배포 작업에서만 GitHub의 OIDC 토큰을 받아 [Workload Identity Federation](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines)으로 전용 서비스 계정을 사용합니다. JSON 키는 필요하지 않습니다.

1. GitHub의 **Settings → Secrets and variables → Actions**에서 `FIREBASE_PROJECT_ID`를 저장소 비밀로 지정합니다. 프로젝트는 [기본 프로젝트](../.firebaserc)와 같아야 합니다. 저장소 변수에는 `FIREBASE_WORKLOAD_IDENTITY_PROVIDER`에 제공자의 전체 경로(`projects/프로젝트번호/locations/global/workloadIdentityPools/풀/providers/제공자`), `FIREBASE_DEPLOY_SERVICE_ACCOUNT`에 배포 계정 이메일을 넣습니다.
2. Google Cloud에서 IAM, IAM Credentials, Resource Manager와 Security Token Service API를 확인합니다. 전용 풀의 GitHub 제공자는 `https://token.actions.githubusercontent.com`을 신뢰합니다. `google.subject=assertion.sub`, `attribute.repository_id=assertion.repository_id`를 연결합니다. 조건에서 소유자·저장소 숫자 ID, 저장소 이름, `refs/heads/main`, `parkcoool/lymo/.github/workflows/deploy-functions.yml@refs/heads/main`, GitHub 호스팅 실행기와 이벤트(`push` 또는 `workflow_dispatch`)를 모두 확인합니다.
3. 배포 계정에 이 풀의 해당 저장소 ID만 `roles/iam.workloadIdentityUser`로 연결합니다. 프로젝트에서는 [배포 역할 정의](../.github/iam/firebase-deploy.json)로 만든 `lymoFirebaseDeploy`를 배포 계정에 부여합니다. 함수 배포 전 설치 목록을 읽는 데는 [Firebase Extensions Viewer](https://docs.cloud.google.com/iam/docs/roles-permissions/firebaseextensions)인 `roles/firebaseextensions.viewer`를 씁니다. 확장 기능 설치·변경 권한은 주지 않습니다. 역할과 권한은 관리자가 적용합니다. 코드 변경만으로 권한이 바뀌지 않습니다.
4. [실행·빌드 서비스 계정](https://docs.cloud.google.com/functions/docs/reference/iam/roles) 각각에 배포 계정을 `roles/iam.serviceAccountUser`로 등록합니다. 현재는 둘 다 같은 Compute 기본 계정입니다. Firebase CLI 15.38.1은 App Engine 기본 계정(`프로젝트ID@appspot.gserviceaccount.com`)이 있는 환경에서 이 계정의 `iam.serviceAccounts.actAs`도 검사합니다. 해당 환경에서만 계정 단위로 같은 역할을 추가합니다. 현재 운영 프로젝트에는 이 계정이 없습니다.
5. `SPOTIFY_CLIENT_SECRET` 하나에만 배포 계정을 `roles/secretmanager.viewer`로 등록합니다. 배포 때는 비밀의 버전과 접근 설정을 확인합니다. 비밀 값은 실행 계정이 읽습니다.
6. **Actions → Deploy Firebase**에서 `push` 이벤트의 브랜치와 커밋을 확인합니다. 배포 뒤 전체 대상 15개 또는 준비 단계 대상 4개가 각각 지정한 지역에서 활성 상태이고 리비전이 있어야 합니다. 규칙만 배포할 때는 규칙 원문을 대조합니다.

현재 역할은 기존 운영 리소스 갱신 기준입니다. 자동 배포 계정에는 프로젝트 권한 정책을 바꾸는 권한이 없습니다. 새 리소스를 만들 때는 아래의 [최초 전환 절차](#5-복구와-이전-설치-앱)를 먼저 확인합니다.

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

[배포 대상 코드](../scripts/deploy-functions.mjs)와 [함수 진입점 검사](../tests/server/entrypoint.unit.test.cjs)가 아래 15개를 대조합니다. 이전 앱용 `retrieveTrack`, `retrieveTrackNoti`, `onStoryRequestCreate`와 확장 기능은 대상에 넣지 않습니다.

| 용도 | 이름 | 위치 |
| --- | --- | --- |
| 곡과 알림 | `retrieveTrackV2`, `retrieveTrackNotiV2` | `asia-northeast3` |
| 직접 검색과 보관함 | `searchCatalog`, `openCatalogTrack`, `listFavorites` | `asia-northeast3` |
| 해석 요청 | `requestStory` | `asia-northeast3` |
| 해석 생성 | `processStoryRequest` | Realtime Database와 같은 위치 |
| 사용자 동작 | `setFavorite`, `recordStoryView`, `createReaction`, `reportStory` | `asia-northeast3` |
| 홈 요약 | `syncTrackSummary`, `backfillTrackSummaries` | `asia-northeast3` |
| 만료 처리 | `maintainStoryRequests`, `cleanExpiredServerData` | `asia-northeast3` |

1.1.0의 좋아요 목록은 `favorites`의 사용자와 생성 시각 복합 색인이 필요합니다. [색인 정의](../firestore.indexes.json)와 운영 상태를 대조합니다. 기존 곡의 검색어, 줄 수와 첫 줄 시작 시각은 `backfillTrackSummaries`가 채웁니다. 완료 상태는 `maintenance/trackSummariesV8`에서 확인합니다. 이전 버전의 작업 상태는 유지합니다. V8은 일본어 장음 기호가 있는 단어도 다시 색인합니다.

검색은 정확히 일치하는 요약을 최대 20개 읽습니다. 한중일 문자 두 글자와 단어 앞부분은 한 번에 조회합니다. 같은 곡이 여러 조건에 맞아도 한 번만 셉니다. 결과는 정확히 맞는 곡, 가장 긴 검색어로 시작하는 곡, 중간에 검색어가 들어간 곡 순으로 나옵니다. 최대 160곡을 살펴봅니다. 한도까지 읽어도 앞부분이 맞는 곡이 부족하면 여러 단어 및 한중일 검색에서 가장 긴 단어의 앞부분으로 범위를 좁힙니다. 길이가 같은 최장 단어는 최대 네 묶음으로 나누어 추가 조회 한도를 배분합니다. 기호가 포함된 검색은 기호가 일치하는 후보에서만 순서를 정합니다. 마지막 후보 다음부터 최대 160곡을 더 확인합니다.

**알림 중복 처리만 배포할 때**는 위의 전체 함수 명령 대신 아래 대상을 씁니다. `notificationJobs`를 쓰는 함수와 만료 문서를 정리하는 함수를 함께 갱신합니다. 실제 배포 뒤 5분 주기 작업의 다음 HTTP 응답과 새 리비전 이름을 대조합니다.

```sh
targets=functions:default:retrieveTrackNotiV2,functions:default:cleanExpiredServerData
npm exec -- firebase deploy --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}" --only "$targets" --non-interactive --dry-run
# 대상과 컴파일 결과를 확인한 뒤에만 실제 배포
npm exec -- firebase deploy --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}" --only "$targets" --non-interactive
```

**첫 문장과 곡 검색을 함께 배포한 경우**에는 아래 곡 검색 대상에 `functions:default:requestStory`를 추가합니다. 첫 문장만 수정하면 `requestStory`와 `processStoryRequest`의 변경 여부를 확인합니다. 함수 2개가 서로 다른 시점에 바뀌는 동안에도 첫 문장 때문에 본문 작업이 생략되면 안 됩니다.

**곡 검색 코드만 바꾼 경우**에는 아래 세 개를 지정합니다. 앱의 수동 조회와 알림 조회가 같은 곡 검색 코드를 씁니다. 작업자도 곡 번호 없이 제목과 가수, 길이가 들어온 해석 요청을 받을 수 있습니다. `recordingKeys`는 함수만 접근하는 Firestore 문서입니다. 기존 접근 규칙은 유지합니다.

```sh
targets=functions:default:retrieveTrackV2,functions:default:retrieveTrackNotiV2,functions:default:processStoryRequest
npm exec -- firebase deploy --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}" --only "$targets" --non-interactive --dry-run
# 같은 소스와 대상으로 운영에 배포
npm exec -- firebase deploy --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}" --only "$targets" --non-interactive
```

**규칙과 색인은 별도로 배포합니다.** 예를 들어 Realtime Database 규칙만 바뀐 경우 운영 규칙과 이전 커밋의 차이를 먼저 확인합니다. 다른 사람이 변경한 규칙이 있으면 통합한 뒤 다시 테스트합니다.

```sh
npm exec -- firebase database:get /.settings/rules --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}"
npm exec -- firebase deploy --only database --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}" --non-interactive
npm exec -- firebase database:get /.settings/rules --project "${FIREBASE_PROJECT_ID:?대상 Firebase 프로젝트 ID를 설정하세요}"
```

배포 뒤 JSON을 파싱해 [규칙 파일](../database.rules.json)과 비교합니다. Firestore에는 `firestore:rules`와 `firestore:indexes`가 각각 있습니다. 전부 한 번에 배포하거나 삭제를 강제하면 운영에만 남은 리소스가 영향을 받을 수 있습니다.

### 검색, 보관함과 신고

함수에서 사용하는 고정 1시간 단위 한도입니다. 사용자별 한도는 익명 로그인 ID를 기준으로 계산합니다.

| 기능 | 사용자 한 명 | 서비스 전체 |
| --- | ---: | ---: |
| `retrieveTrackV2` 제목 검색 | 40회 | 1,500회 |
| `requestStory` 새 해석 접수 | 12회 | 240회 |
| `searchCatalog` | 90회 | 2,000회 |
| `openCatalogTrack` | 40회 | 1,200회 |
| `listFavorites` | 120회 | 별도 설정 없음 |
| `reportStory` | 20회 | 500회 |

- 같은 사용자가 같은 제목, 가수, 길이를 두 번 보내면 한 서버에서 같은 검색 결과를 한 번 공유할 수 있습니다. 첫 요청부터 4초, 응답부터 0.6초 중 더 짧은 범위입니다. `Shared duplicate track lookup`으로 확인합니다.
- 검색 누락은 제목과 가수, 버전, 길이, 외부 검색 응답을 나누어 확인합니다. 기존 곡은 V8 요약의 검색어도 확인합니다.
- 좋아요 목록은 한 페이지에 최대 24개입니다. 다른 사람의 문서를 읽을 수 없도록 서버에서 경로와 소유자를 함께 검증합니다.
- 신고는 권한이 있는 운영자가 Firestore의 `storyReports`에서 확인합니다. [저장 처리](../apps/functions/src/domains/social/reportStory.ts)가 최초 요약, 생성 중 또는 저장된 결과의 버전을 확인합니다. 같은 항목을 여러 번 신고해도 개별 신고자 수를 알 수 없습니다. 신고를 받는 것만으로 공개한 해석을 바꾸지 않습니다.
- 신고는 처음 접수한 시각부터 30일 후 정리 대상이 됩니다. 만료된 항목이 계속 남으면 5분 주기인 `cleanExpiredServerData`의 실행 상태와 읽기 오류를 확인합니다. 원문과 신고 결과는 외부 로그에 옮기지 않습니다.

## 3. Android 출시

[앱 설정](../apps/frontend/app.config.ts)과 [EAS 설정](../apps/frontend/eas.json)을 확인합니다. 버전 이름은 [앱 패키지](../apps/frontend/package.json)에 있습니다. 버전 코드는 EAS에서 자동 증가합니다. 운영용 `GOOGLE_SERVICES_JSON`은 EAS의 production 환경에 등록한 파일을 씁니다. 개발용 터미널 설정을 넘기지 않습니다.

```sh
cd apps/frontend
unset GOOGLE_SERVICES_JSON EXPO_PUBLIC_FIREBASE_EMULATOR_HOST
eas whoami
eas build --platform android --profile production --non-interactive
```

빌드에 기록된 소스 커밋, 패키지명 `com.parkcool.lymoapp`, 버전 코드, 서명, SDK와 ABI를 확인합니다. 내려받은 번들은 `jarsigner -verify`와 `bundletool validate`로 확인할 수 있습니다. 네 가지 ABI별로 `libreanimated.so`와 `libworklets.so`가 모두 있어야 합니다. 빌드가 여러 개라면 **검증한 빌드 ID**를 사용합니다.

**Mac에서 빌드할 때**는 [Expo 로컬 빌드](https://docs.expo.dev/build-reference/local-builds/)를 사용합니다. 클라우드 전용 비밀 파일을 자동으로 가져올 수 없으므로, 대상 앱의 Android SDK 설정을 저장소 밖의 비공개 임시 디렉터리에 준비합니다. 관리자 서비스 계정과 용도가 다릅니다. `GOOGLE_SERVICES_JSON`에 절대 경로를 지정합니다. 에뮬레이터 호스트 설정은 제거합니다.

```sh
# apps/frontend에서 실행합니다. 빌드 번호는 로컬 빌드도 증가합니다.
unset EXPO_PUBLIC_FIREBASE_EMULATOR_HOST
test -s "$GOOGLE_SERVICES_JSON" && eas build --platform android --profile production \
  --local --non-interactive --output "$HOME/lymo-release.aab"
```

운영용 파일, 서명 정보와 원본 로그는 공유하지 않습니다. 임시 파일은 검증 후 지웁니다. 실패하거나 제출하지 않은 빌드 번호가 생겨도 이미 사용된 번호를 재사용하지 않습니다.

**코드 최적화도 확인합니다.** [Expo 설정](../apps/frontend/plugins/withReleaseOptimization.js)에서 릴리스에 R8과 리소스 축소를 켭니다. [Expo 애너테이션 규칙](../apps/frontend/config/expo-records.pro)은 유지합니다. 이 규칙이 누락된 시험 빌드는 시작할 때 `ExpoSplashScreen.setOptions`에서 종료됐습니다. 저장소 루트에서 다음 검사를 실행합니다.

```sh
node scripts/check-release-optimization.mjs "$HOME/lymo-release.aab"
```

[Android의 DEX 기준](https://developer.android.com/topic/performance/vitals/code-optimization)에 맞춰 축소, 최적화, 난독화가 각각 25% 이상인지 봅니다. 이 앱의 압축 전 DEX는 10MB를 넘습니다. 검사기는 번들의 `r8.json`과 매핑을 읽습니다. 검사 후 실제 최적화 빌드에서 앱 시작, 익명 로그인, 이미지, 검색, 음악 알림과 가사 연동을 확인합니다.

**기기에 설치할 때는 Google Play에서 업데이트합니다.** Play에서 서명한 범용 APK도 직접 설치하면 설치 출처 확인 때문에 앱이 열리지 않을 수 있습니다. 번들 비교용 파일은 운영에 쓰는 휴대폰에 설치하지 않습니다. 이전 버전에서 업데이트한 뒤 기존 알림 접근과 저장한 항목을 확인합니다.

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
| 연동한 새 곡 | 저장된 곡이 없어도 시간 가사가 일치하면 해석 단계로 진행 | 아래 순서로 외부 검색, 저장 결과, 해석 접수 여부를 확인합니다. |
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

### 저장된 곡은 열리는데 연동한 새 곡에서 오류가 날 때

1. 같은 시각의 `retrieveTrackV2`와 `requestStory`를 차례로 봅니다. 곡 조회에서 끝났다면 생성 모델을 바꾸기 전에 앱 인증, 외부 검색 응답과 시간 가사 유무를 확인합니다. HTTP 200도 앱이 처리할 오류 코드를 담을 수 있습니다.
2. `Spotify catalog unavailable` 경고의 상태를 확인합니다. 토큰을 받아도 곡 검색은 거절될 수 있습니다. 403이면 [Spotify 접근 등급](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers)에서 개발자 앱의 사용 범위와 소유자 계정 조건을 확인합니다. 사용자의 음악 앱이나 구독을 변경할 필요가 없습니다. 403과 429에서는 같은 서버 인스턴스가 재시도 대기 시간을 지킵니다. 유효한 초 단위 안내가 없으면 5분간 해당 검색을 쉽니다.
3. `Matched recording using synchronized lyrics`는 가사 서비스에서 일치하는 후보를 확인했다는 뜻입니다. 저장 성공 여부는 별도로 봅니다. [곡 식별 방식](architecture.md)과 [장애 재현 검사](../tests/server/trackOutage.unit.test.cjs)를 참고합니다. 대체 경로에서 못 찾는 곡도 있으므로 공급자 복구를 별도로 확인합니다.
4. LRCLIB가 429를 반환하면 같은 서버에서 `Retry-After`까지 검색을 쉽니다. 0초 또는 지난 시각이면 다음 검색을 막지 않습니다. 대기 시간을 알 수 없으면 60초간 쉽니다. 가수명 대조에서 시간 초과나 일시적인 통신 장애가 발생하면 한 번만 다시 확인합니다. 계속 실패하면 `Artist spelling check unavailable`을 확인합니다.
5. 출시 앱에서 같은 곡을 한 번만 다시 시도합니다. 새 곡 등록, 해석 접수, 작업 완료, 문단 해설 상태와 화면 표시를 대조합니다. 기존 곡 ID로 직접 연 화면만으로 이 경로를 검증할 수 없습니다.

### 이전에 만든 한국어 해석에 빈 줄이 많을 때

[빈 줄 검사](../scripts/complete-story-gaps.cjs)는 지정한 공개 기본 해석만 확인합니다. 입력 파일은 저장소 밖에 둡니다. 각 항목에 `storyId`, `trackId`, `updatedAt`을 넣은 JSON 배열을 사용합니다. 한 번에 최대 100건입니다.

짧은 구절의 누락을 따로 검토했다면 `reviewedIndices`에 확인한 줄 번호만 넣습니다. 첫 줄은 0입니다. 이때 목록에 없는 줄은 바꾸지 않습니다. 지정한 줄이 없거나 이미 해석이 있으면 해당 곡 전체를 건너뜁니다. 한 줄만 지정했고 전체 번역에서 한국어가 나오지 않으면 그 줄만 한 번 더 요청합니다.

```sh
npm run build --workspace=@lymo/functions
node scripts/complete-story-gaps.cjs --project "${FIREBASE_PROJECT_ID:?}" --file "${TARGETS_FILE:?}"
```

- 번역이 필요한 문장이 비었을 때만 실제 번역 모델을 호출합니다. 기본 실행도 비용이 들 수 있습니다. 결과에는 순번과 개수만 표시합니다.
- 저장할 때만 같은 명령에 `--apply`를 붙입니다. 이때 모델을 다시 호출하므로 미리보기와 채워진 줄 수가 다를 수 있습니다.
- 값이 `null`이던 칸만 채웁니다. 곡이나 해석이 도중에 바뀌면 저장을 건너뜁니다. `lastTranslationFill`에 바뀐 줄 번호와 이전 버전 시각을 남깁니다.
- 새 번역을 저장할 때 기존 `previewVersion`을 지웁니다. 이미 접수한 미리보기 신고에는 당시 보였던 내용만 남습니다.

### 첫 해석이 늦을 때

1. 저장된 해석은 생성 시간을 재는 데 쓸 수 없습니다. 같은 곡과 언어에 완성본이 없는지 먼저 확인합니다. 새 요청을 여러 번 누르면 비용과 측정 조건이 달라집니다.
2. 안드로이드에서 곡을 여는 시점부터 개요의 본문과 ‘자세히 보기’가 보일 때까지 잽니다. ‘AI가 생성한 해석’ 제목만 있거나 로딩 막대만 보이는 상태는 제외합니다. 재생에 맞춰 화면이 다른 위치로 자동 이동했다면 측정을 별도로 표시합니다. 화면을 연 시점과 홈에서 버튼을 누른 시점도 구분합니다. 화면을 두 번 연속 확인하고 첫 표본을 읽기 시작한 시각과 마친 시각을 기록합니다. 원본 화면은 남길 필요가 없습니다.
3. 서버 로그에서 `retrieveTrackV2`와 `requestStory`의 응답 시간, `Story opening`의 `elapsedMs`, `processStoryRequest` 종료 순서를 대조합니다. 작업자와 첫 문장 생성은 동시에 진행되므로 각 시간을 단순히 합산하지 않습니다.
4. `published`는 요청자 상태에 첫 문장을 썼다는 뜻입니다. `queued`는 먼저 작성해 둔 문장을 작업자가 인수할 차례입니다. 이 경우 `Story opening activated`도 확인합니다. 1.0.2는 활성화 전에도 조건이 맞으면 첫 문장을 표시합니다. [로컬 재현](../tests/android/README.md)에서 `--opening`으로 개요가 가려지지 않는지 확인합니다. 실제 표시 시간은 기기에서 잽니다.
5. `skipped`는 기존 해석, 중복 호출 또는 입력 조건으로 생략한 경우입니다. `superseded`는 다른 결과가 먼저 도착했거나 시도가 바뀐 경우입니다. `timeout`, `unavailable`, `failed`면 상세 해석이 계속되는지 확인합니다. `storyOpeningClaims` 문서를 지우면 중복 결제가 생길 수 있습니다. 개요가 누락됐다는 이유로 이 문서를 삭제하지 않습니다.
6. [모델 호출 제한](generation.md)과 [통합 테스트](../tests/server/firebase.emulator.test.cjs)를 확인합니다. 대기 인스턴스나 상위 모델은 이 배포에 추가하지 않았습니다. 서버의 요청 처리, 문서 읽기와 쓰기, 저장 공간과 모델 사용량에는 각 서비스 요금이 적용될 수 있습니다.

## 5. 복구와 이전 설치 앱

**앱 회귀**가 확인되면 진행 중인 단계적 출시를 중단할 수 있는지 확인합니다. 이미 전체 출시된 경우에는 마지막 정상 코드에 더 높은 버전 코드를 부여한 수정 빌드를 만듭니다. 앱 데이터나 사용자 계정을 지우지 않습니다.

**서버 회귀**는 마지막 정상 커밋을 별도 작업 폴더에서 빌드해 실패한 함수만 이름으로 다시 배포합니다. 현재 앱이 기대하는 입력 형식과 응답 형식이 유지되는지 확인합니다. 규칙 복구는 보관한 이전 규칙과 현재 데이터를 비교하고 에뮬레이터 검증을 거친 뒤 해당 서비스만 배포합니다. 서버를 되돌려도 이미 기록한 조회나 새 해석은 자동으로 없어지지 않습니다.

**예전 구조에서 처음 전환할 때**는 다음 순서가 필요합니다. 현재 출시 환경에 매번 반복하는 과정은 아닙니다.

1. [GitHub 자동 배포 인증](#github-자동-배포-인증)을 확인하고 `FIREBASE_PAUSE_AUTO_DEPLOY=true`로 설정합니다. 새로 필요한 API와 트리거용 서비스 계정을 미리 준비합니다. 예약 작업을 새로 만들 때는 `cloudscheduler.jobs.create`가 필요합니다. 새 HTTP 함수의 호출 권한을 설정하려면 CLI 사전 검사에 `cloudfunctions.functions.setIamPolicy`, 2세대 서비스에 `run.services.setIamPolicy`가 필요합니다. 관리자가 최초 생성 작업을 별도로 수행하거나 전환 기간에만 필요한 권한을 부여합니다.
2. `prepare-upgrade`는 새 조회·알림 함수와 홈 요약 두 함수, 색인을 준비합니다. `maintenance/trackSummariesV8`에서 `complete`와 `skippedCount`를 확인합니다. 구버전의 `tracks` 색인도 유지합니다.
3. 새 앱과 서명이 준비되면 `cutover-upgrade`에서 규칙을 먼저 적용하고 이름이 지정된 함수들을 갱신합니다. 그때부터 직접 쓰기를 사용하던 구버전 사용자는 해석 생성과 반응 기능을 쓰려면 앱을 갱신해야 합니다.
4. 임시로 부여한 권한을 회수하고 자동 배포 일시 정지를 해제합니다. 새 앱을 확인하고 과거 함수 사용량을 따로 점검합니다. 구버전 함수에는 최신 함수의 입력 검사와 호출 제한을 그대로 기대할 수 없습니다. 과거 함수 폐기는 별도의 운영 결정입니다.

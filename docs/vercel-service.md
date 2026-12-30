# Vercel 회원과 상담·문의 운영

대상은 `mli-korea-van-team`입니다. 루트는 `frontend`, Node.js는 24.x입니다. GitHub의 PR이 Preview를 만들며 `main` 병합으로 Production을 배포합니다. 운영 전에는 Preview만 사용합니다. 정적 파일만 업로드하면 `api/index.js` 함수가 없어 가입과 접수를 처리할 수 없습니다. 기존 Worker용 로컬 데모를 운영에 연결하지 마세요.

## 환경과 초기화

`luden127s-projects` 팀의 Turso Starter(hnd1)에서 Preview는 `mli-korea-preview`, Production은 `mli-korea-production`을 사용합니다. 운영 데이터를 Preview로 복사하지 않습니다. Vercel 통합의 `TURSO_DATABASE_URL`과 `TURSO_AUTH_TOKEN`은 해당 환경의 DB에만 연결합니다. 서버 전용 `BETTER_AUTH_SECRET`은 Production과 PR #9 브랜치 Preview에 서로 다른 32바이트 이상 임의 값을 Sensitive로 지정합니다. `VITE_` 접두사, 파일 저장, 값 출력, 공유 링크 생성은 피합니다. 함수는 Vercel 시스템 변수 `VERCEL`과 `VERCEL_ENV`를 사용합니다.

저장소 루트에서 Node.js 24와 Vercel에 로그인한 계정으로 실행합니다. 아래 명령은 최초 설정 또는 승인된 스키마 갱신에만 사용합니다. 두 환경 모두 초기화된 후에는 배포마다 실행할 필요가 없습니다.

```sh
cd frontend
npm ci
vercel env run --scope luden127s-projects --project mli-korea-van-team --environment preview --git-branch SeobinChoi/mli-login-consultation -- npm run db:migrate -- preview
```

Preview 검증 후 승인된 운영 환경에만 다음 명령을 실행합니다. 작업 디렉터리는 계속 `frontend`입니다.

```sh
vercel env run --scope luden127s-projects --project mli-korea-van-team --environment production -- npm run db:migrate -- production
```

명령은 대상별 DB 이름 접두사를 검사하고 최초 초기화 시 `mli_deployment`에 환경을 기록합니다. 서버도 매번 배포 환경과 대조합니다. 불일치하면 DB 표시를 바꾸지 말고 연결을 확인합니다. 각 파일은 트랜잭션으로 적용되며 `mli_migrations`에 기록된 파일은 건너뜁니다. 빌드 중에는 DB를 변경하지 않습니다. 관리 콘솔에서 각 환경 표시, 완료 파일 5개, 단일 담당자 인덱스와 두 접수 트리거를 확인하세요. 신규 운영 DB는 환경·마이그레이션 표 외에 모든 표가 비어 있어야 합니다. 운영에서 가입이나 접수로 시험하지 않습니다.

## 회원과 담당자

- `/ko/login` → 회원가입에서 아이디, 비밀번호와 필수 동의를 받습니다. 아이디는 영문·숫자·밑줄 4~32자이며 대소문자를 구별하지 않습니다. 비밀번호는 12~128자입니다. Better Auth의 자격 증명 저장소에는 정규화한 아이디 뒤에 `@accounts.invalid`를 붙인 내부 키와 비밀번호 해시를 저장합니다. 이메일 인증·자동 발송·비밀번호 재설정은 제공하지 않습니다. 문의 이메일로 권한을 판정하지 않습니다.
- 운영 담당자는 소유자 한 명입니다. 일반 가입, 최초 가입, 닉네임, 이메일 주소로 권한이 생기지 않습니다. 활성 담당자가 없거나 해당 계정이 정지되면 운영 가입·로그인은 유지되고 상담 및 문의 폼과 제출 API는 503으로 닫힙니다. DB 트리거가 저장 시점에도 다시 검사합니다. Preview에는 합성 데이터만 사용합니다.

### 운영 활성화 순서

1. 승인된 배포 후 소유자가 본인 기기에서 공식 운영 도메인을 확인하고 직접 가입합니다. 로그아웃 후 다시 로그인해 화면 상단의 **내 계정**에서 **가입 아이디 (소문자)**와 **계정 확인용 UUID**를 확인합니다. 닉네임이나 Preview 계정과 구분합니다. **아이디와 UUID 복사**를 누르면 두 항목만 복사됩니다. 복사가 차단되면 각 값을 길게 누르거나 선택해 복사하세요. 공개 채널이나 화면 캡처로 공유하지 마세요. 두 값만으로 소유자 본인 확인을 대신할 수 없습니다.
2. 소유자가 직접 관리 콘솔에서 대조하거나, 이미 신원이 확인된 별도 경로에서 소유자와 함께 UUID 및 가입 아이디를 대조합니다. 비밀번호, 쿠키, CSRF 값, 응답 전체는 공유하지 않습니다. 아래 조회는 운영에서 활성 계정 한 건과 활성 담당자 0명이 확인되어야 합니다. 아이디는 소문자로 입력합니다. 불일치하면 중단합니다.

```sql
SELECT count(*) AS verified_account FROM users
WHERE id = '<본인이 확인한 UUID>' AND email = '<가입 아이디 소문자>@accounts.invalid'
  AND status = 'active' AND (SELECT environment FROM mli_deployment WHERE id = 1) = 'production';
SELECT count(*) AS active_staff FROM admin_memberships WHERE is_active = 1;
```

3. **본인 확인과 별도 권한 변경 승인 후에만** 권한 관리자가 운영 DB에서 아래 문장을 한 번 실행합니다. 성공하면 신규 접수가 즉시 열리므로 소유자가 접수함을 확인할 준비가 된 시점에 진행합니다. 초기화나 테스트에 포함하지 않습니다.

```sql
INSERT INTO admin_memberships (user_id, role, is_active)
SELECT id, 'consultant', 1 FROM users
WHERE id = '<본인이 확인한 UUID>' AND email = '<가입 아이디 소문자>@accounts.invalid'
  AND status = 'active' AND (SELECT environment FROM mli_deployment WHERE id = 1) = 'production'
  AND NOT EXISTS (SELECT 1 FROM admin_memberships WHERE is_active = 1);
```

4. 변경 행 1개와 활성 담당자 1명을 확인합니다. 소유자가 다시 로그인해 `/admin` 대시보드와 두 접수함을 열고 운영에서 폼이 표시되는지만 확인합니다. 테스트 건을 전송하지 않습니다. 관리 화면이 열리지 않으면 즉시 신규 접수를 중단하고 연결과 계정을 점검합니다.

- 담당자는 새로고침 후 운영 관리 → 상담 신청함(`/admin/consultations`) 또는 문의함(`/admin/contacts`)에서 접수번호로 검색하고 상세, 상태, 담당자, 일정과 내부 메모를 관리합니다. 회신과 예약 확정은 담당자가 별도 처리합니다. 메모에 추가 개인정보를 남기지 않습니다. 권한 회수는 승인된 절차로 해당 멤버십의 `is_active`를 0으로 설정합니다. 서버는 요청마다 확인합니다.
- 세션은 서버 DB에 두며 최대 8시간입니다. HTTPS에서 Secure, HttpOnly, SameSite=Lax 쿠키를 사용합니다. 로그아웃은 서버 세션 폐기까지 확인합니다. 변경 요청은 같은 출처로만 받고 로그인 후 변경과 접수함 검색에는 세션별 CSRF 검증도 적용합니다.
- 가입은 IP당 시간당 5회, 로그인은 IP 및 아이디별 10분당 10회, 접수는 IP당 10분에 20회 및 이메일당 시간당 5회까지입니다. 담당자 요청은 계정별 분당 120회입니다. 제한 키는 해시로 저장하며 원문 IP·비밀번호·요청 본문·쿠키·개인정보를 앱 로그에 남기지 않습니다. 운영 플랫폼 로그의 접근자와 보존 정책도 검토하세요.

## 개인정보와 장애 대응

접수 항목은 이름, 이메일, 유형, 내용, 회신 언어, 선택한 희망 일시입니다. 개인·조직 신청 모두 전화번호, 직장, 마케팅 동의를 받지 않습니다. 폼은 비회원도 사용할 수 있습니다. 회원 정보와 상담 원문은 연결하지 않습니다. 응답 유실 시 같은 폼에서 수정 없이 재시도하면 같은 접수번호를 돌려줍니다. 상태 변경은 버전이 맞는 경우에만 저장합니다. 감사 기록에는 변경 전후의 상태와 담당자, 메모 변경 여부 등 처리 정보만 남깁니다.

### 90일 만기 확인과 개별 파기

접수 시각부터 90일(90 × 24시간) 동안 보관하고 만료 후 소유자가 확인하여 파기합니다. 상담·문의 모두 동일하며 처리 상태 변경이나 회신으로 연장되지 않습니다. 동의 버전 `intake-v2`, 동의 시각, 만료 시각을 저장합니다. 계정 정보는 별도로 탈퇴 시까지 보관합니다.

1. 담당자가 매일 `/admin`에서 신규 상담과 문의를 확인하고 **보관 기한 만료** 목록을 새로고침합니다. 만료가 빠른 순서로 20건씩 보입니다. 자동 파기나 메일 발송은 없습니다.
2. 상세에서 접수번호, 종류, 접수일과 만료 시각(한국시간)을 대조합니다. **90일 보관 만료 · 개별 파기**를 열고 접수번호를 다시 입력한 후 확인란을 선택하여 한 건씩 파기합니다. 서버에서 담당자 자격과 세션, CSRF, 번호, 버전, 90일 경과와 만료 시각을 다시 검사합니다.
3. 성공하면 원문, 연락처, 내부 메모, 재시도 키 및 연결된 이력을 한 트랜잭션으로 제거합니다. 파기 기록에는 담당자, 종류, 시각 및 원문과 연결되지 않는 임의 식별자만 남습니다. 대시보드에서 사라진 것을 확인하고 만료 목록이 빌 때까지 반복합니다. 오류나 충돌이 나면 새로고침 후 잔존 여부와 대상을 다시 확인합니다.
4. 운영 DB에서의 파기는 별도 사본과 제공자 백업에 즉시 반영된다고 보장할 수 없습니다. 운영 개시 전에 백업 만료 및 복원 절차를 확인하고, 외부 사본은 만들지 않습니다. 복원 시 공개 전에 이미 파기했거나 만료된 건을 다시 확인·파기합니다.

장애 시 `PAUSE_INTAKE=true`를 설정하고 해당 환경을 재배포합니다. 비밀값을 출력하지 않고 설정 범위, DB 가용성, 마이그레이션 및 사용량을 점검합니다. 이상이 없을 때 Preview에서 합성 데이터로 재검증한 뒤 운영 변경을 승인받습니다. 이전 정적 빌드로 롤백하면 온라인 접수는 중단되고 저장소는 유지됩니다.

## 검증

```sh
npm --prefix frontend ci
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build:vercel
npm --prefix backend ci
npm --prefix backend test
npm --prefix backend run test:site
npm --prefix frontend run preview:service
```

마지막 명령을 실행한 뒤 [로컬 홈페이지](http://127.0.0.1:8795/)를 엽니다. 로컬 파일 `frontend/.mli-development.sqlite`를 사용하고 서버를 다시 시작해도 계정과 접수가 남습니다. 로컬 서명 키는 실행할 때마다 새로 만들어 다시 로그인해야 합니다. `preview:public`은 정적 레이아웃 전용입니다.

1. 합성 계정 두 개로 가입, 로그인, 프로필 변경, 새로고침, 다른 탭 동기화, 로그아웃을 확인합니다. 익명과 일반 회원으로 접수 목록·상세·수정을 요청하면 각각 401과 403이 나와야 합니다.
2. 비회원으로 `/ko/consultation`과 `/fr/contact`에서 `sample@example.invalid` 등 예시만 사용합니다. 동의 누락과 과거 일시에는 완료 화면이 없어야 합니다. 정상 접수 두 건의 번호를 기록합니다. 재연결 후 Preview 스크립트로 저장 여부를 확인하고 권한이 필요한 처리·파기 검사는 격리된 로컬 합성 DB에서만 수행합니다. 실제 메일은 보내지 않습니다.
3. Preview의 `/api/auth/config`와 `/api/intake/config`는 정상 구성 시 200입니다. DB 누락, 환경 불일치나 접수 중단 시 해당 화면에 오류가 나타나고 접수번호는 표시되지 않아야 합니다. 테스트는 별도 환경만 사용합니다.
4. 한국어, 영어, 중국어, 스페인어, 프랑스어, 일본어의 모바일과 데스크톱에서 AI 답변 준비 안내와 상담 버튼을 확인합니다. 질문 입력창과 AI 요청이 없어야 합니다. `/api/guide/ask`는 503입니다. 기존 가이드 단독 회귀 검사는 로컬 테스트 프로세스에서만 격리된 자료를 사용합니다.

### 실제 Preview DB 점검

프로젝트 구성원의 정상 Vercel 로그인으로 보호된 Preview를 확인합니다. 접근이 막히면 보호 설정과 키를 그대로 두고 동일 커밋의 `build:vercel`과 다음 검사를 사용합니다. 아래 명령은 실행할 때마다 Preview DB에 합성 계정 1개와 상담·문의 각 1건을 남깁니다. 자동 실행하지 않습니다.

```sh
cd frontend
vercel env run --scope luden127s-projects --project mli-korea-van-team --environment preview --git-branch SeobinChoi/mli-login-consultation -- node scripts/verify-preview.mjs --synthetic
```

DB 이름과 환경을 먼저 확인하고 실제 API 함수를 통해 가입, 로그인, 세션 폐기, 접근 차단, 동의 누락, 접수 및 중복 처리, 재연결과 90일 만기 저장을 검사합니다. Sensitive 변수는 CLI에 제공되지 않으므로 서명용 값만 검증 프로세스 메모리에서 일회성으로 사용합니다. 이 검사는 배포된 함수의 Secret 주입, HTTPS 쿠키 전달, 라우팅 검증을 대체하지 않습니다. 별도 권한 부여나 원격 파기는 하지 않습니다. `npm --prefix frontend test`는 임시 파일 DB에서 담당자 부재, 중복 담당자 차단, 만료 전 파기 거부, 만료 목록, 확인·버전 검증, 감사 기록 실패 시 롤백과 실제 합성 건 파기까지 검증합니다.

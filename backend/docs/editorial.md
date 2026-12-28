# MLI 백엔드 4단계 · 게시판, 댓글, 신고와 검수·발행

## 통합 홈페이지의 발행 절차

[통합 시연](../../README.md)에서는 공식 글을 미리 본 뒤 검수 요청, 원문 승인, 즉시 또는 예약 발행 순으로 진행합니다. 댓글 허용 기본값은 자유게시판에서 켜지고 공지사항·보도자료 등 공식 글에서는 꺼집니다. 이전 버전 복원은 선택한 언어의 내용을 초안으로 저장합니다. 공개 전에 다시 승인해야 합니다.

OPS에 `0010_publication_schedule.sql`을 적용합니다. 로컬 통합 서버와 Worker의 예약 작업이 1분 간격으로 최대 10건을 확인합니다. 예약한 글을 수정하거나 숨기면 예약을 취소합니다. 예약 시각에 원문 승인·운영자 계정 활성 상태·허용 목록·발행 권한을 다시 확인합니다. 검사를 통과하지 못하면 검수 상태를 유지하고 `post.schedule_blocked`를 기록합니다. 공개 시 해당 글과 하위 댓글을 우선 동기화합니다. 실패하거나 남은 작업은 발행 재시도 메뉴에서 처리합니다.

## 실행과 화면 확인

Node.js 24 이상에서 `backend` 폴더를 열고 실행합니다.

```powershell
npm.cmd ci
npm.cmd run demo
```

[커뮤니티·콘텐츠 운영](http://127.0.0.1:8788/stage4)에서 다음 흐름을 확인합니다.

1. **테스트 회원 → 나의 이야기 쓰기**에서 글을 작성하고 검수를 요청합니다.
2. **테스트 운영자 → 운영 관리 → 검수·발행**에서 글을 선택합니다.
3. 원문을 읽고 **이 언어 승인 → 공개 발행**을 누릅니다.
4. 커뮤니티에서 공개 글을 읽고 댓글·신고를 남깁니다.
5. 운영 관리에서 신고 처리, 댓글·게시글 숨김·복원·삭제, 수정 이력·감사를 확인합니다.
6. **발행 상태**에서 공개 DB 반영 상태와 실패 작업 재시도를 확인합니다.

시연은 기존 2·3단계와 같은 임시 로컬 D1을 사용합니다. 서버를 재시작하면 초기화됩니다. 화면의 회원·운영자 전환은 로컬 데모 서버에만 있으며 기본 Worker에는 테스트 계정 발급 기능이 없습니다. `npm.cmd run dev`는 실제 Google 로그인 설정과 로컬 영구 D1을 사용합니다.

## 게시물과 번역의 규칙

- 회원은 `community`에 자신의 글을 작성·수정·삭제합니다. 새 글의 기본 상태는 `review`이며 `draft`로 저장할 수도 있습니다.
- 공식 콘텐츠는 `content:write` 권한으로 작성합니다. 게시판은 `notice`, `press`, `insight`, `research`, `page`, `coverage`, `community`입니다.
- 게시글의 `boardType`, `slug`, 작성자와 원문 언어는 생성 후 변경하지 않습니다. slug는 미지정 시 서버가 생성하고 지정 시 영문 소문자·숫자·하이픈만 허용합니다.
- 제목 200자, 요약 1,000자, 본문 100,000자, 댓글 3,000자, 신고·운영 사유 1,000자로 제한합니다. 저장 형식은 **일반 텍스트**입니다. API의 `contentFormat`은 `plain_text`이고 웹 화면은 `textContent`로 출력합니다. HTML·Markdown 실행은 지원하지 않습니다.
- 6개 언어 `ko`, `en`, `zh-CN`, `es`, `fr`, `ja`를 지원합니다. 공개 조회는 승인된 요청 언어가 없으면 승인된 원문으로 대체합니다. 미승인 번역은 공개 DB에 복사하지 않습니다.
- 원문 번역이 승인되어야 발행할 수 있습니다. 번역 승인과 공개 발행은 각각 명시적으로 수행합니다. 단순 발행으로 AI 지식에 등록되지 않습니다.
- 공개 글을 수정하면 `review` 또는 명시적으로 요청한 `draft`로 전환하고 공개 복사본을 제거합니다. 수정한 언어의 승인을 해제합니다. 원문 내용을 수정하면 다른 언어의 승인도 해제합니다.
- 본문·제목·요약 수정 시 이전 번역을 `post_revisions`에 보관하고 번역 버전을 올립니다. 번역 승인·발행·댓글 허용 변경도 게시글 전체 버전을 올립니다.
- 숨김·삭제·보관 글은 편집을 거부합니다. 운영자가 숨김을 복원하면 `review`로 돌아가고 재발행이 필요합니다. 보관 글은 초안으로 되돌릴 수 있습니다. 삭제는 원본을 보존하는 논리 삭제이며 되돌리기 API는 제공하지 않습니다.

## 인증과 공통 응답

회원 요청은 기존 회원 세션과 회원 `X-CSRF-Token`을 사용합니다. 관리자 변경 요청은 **관리자 세션의 CSRF**를 사용합니다. 다른 Origin과 CSRF 누락을 거부하며 관리자 역할·허용 Google 계정·활성 세션을 매 요청 검사합니다.

| 권한 | 작업 |
| --- | --- |
| 회원 | 커뮤니티 글 작성·본인 수정·삭제·수정 이력, 공개 글 댓글, 신고 |
| `content:write` | 전체 게시글 조회, 콘텐츠·번역 작성·수정, 보관·초안 복원 |
| `content:publish` | 번역 승인·발행, 발행 상태·재시도 |
| `moderation:write` | 전체 게시글·댓글 조회, 신고 처리, 숨김·복원·삭제, 발행 상태·재시도 |
| `audit:read` | 게시판·댓글·신고 감사 조회 |

기존 역할에서 `admin`은 전부, `editor`는 콘텐츠 작성·발행, `moderator`는 조정·신고, `consultant`는 상담·문의 권한을 가집니다. 공개 응답에는 원본 작성자 ID, 이메일·Google subject, 검수자, 신고자, 세션, 내부 원문 이력을 포함하지 않습니다. 로그인한 댓글 작성자에게는 `isOwn`만 추가합니다.

수정·삭제·승인·발행·운영 조치·신고 상태 변경에는 현재 `version`이 필요합니다. 버전 충돌은 `409 VERSION_CONFLICT`이며 새 내용을 읽고 다시 수정합니다. 잘못된 입력 `400`, 미인증 `401`, 권한·Origin·CSRF `403`, 비공개·없는 항목 `404`, 메서드 `405`, 본문 크기 `413`, 형식 `415`, 과다 작성 `429`, 내부 장애 `503`입니다. 신규 글·댓글·신고는 `201`을 반환합니다.

## 공개·회원 API

| 메서드·경로 | 계약 |
| --- | --- |
| GET `/api/posts` | `boardType`, `locale`, `q`(제목·요약·본문), `limit`, `offset`. 공개 복사본만 조회 |
| GET `/api/posts/:id` | `locale` 선택. 공개 글 상세 |
| POST `/api/posts` | `{title, summary?, body, locale?, commentsEnabled?, status?}`. 기본 `review` |
| GET `/api/me/posts/:id` | 본인 글의 현재 내용·번역·버전. 삭제 글은 404 |
| GET `/api/me/posts/:id/revisions` | 본인 글의 최근 수정 이력 최대 100개 |
| PATCH `/api/posts/:id` | `{version, title?, summary?, body?, commentsEnabled?, status?}`. 본인 커뮤니티 글 |
| DELETE `/api/posts/:id` | `{version}`. 본인 커뮤니티 글 논리 삭제 |
| GET `/api/posts/:id/comments` | `limit`, `offset`. 공개·댓글 허용 글의 공개 댓글만 반환 |
| POST `/api/posts/:id/comments` | `{body, locale?}`. 공개·댓글 허용 글에 작성 |
| PATCH `/api/comments/:id` | `{version, body}`. 본인의 공개 댓글 수정 |
| DELETE `/api/comments/:id` | `{version}`. 본인 댓글 논리 삭제 |
| POST `/api/reports` | `{targetType: 'post'|'comment', targetId, reason}`. 공개 대상 신고 |

기존 `/api/me/posts`, `/api/me/comments` 목록도 `version`을 포함합니다. 한 회원은 대상 하나를 한 번 신고할 수 있습니다. 같은 사유로 재전송하면 기존 신고와 `replayed: true`, 다른 사유의 중복 신고는 409를 반환합니다. 회원의 글 작성은 10분당 20건, 댓글 60건, 신고 20건으로 제한합니다.

공개 목록은 `{items, nextOffset, limit, offset}`, 관리자 게시글·신고 목록은 `{items, total, limit, offset}`입니다. 기본 20건, 최대 100건, offset 최대 10,000입니다. 중복 쿼리 키와 알 수 없는 필드는 거부합니다. 공개 목록의 offset은 검사한 공개 복사본 기준입니다. 동기화 지연으로 오래된 복사본을 제외한 페이지는 `limit`보다 짧거나 비어 있어도 `nextOffset`이 존재할 수 있으므로 제공한 다음 값을 사용합니다.

## 관리자 API

| 메서드·경로 | 계약 |
| --- | --- |
| GET `/api/admin/posts` | `status`, `boardType`, `q`(제목·작성자), `from`, `to`, `reported`(최소 신고 수), `limit`, `offset` |
| POST `/api/admin/posts` | 회원 작성 필드 + `boardType?`, `slug?`, `isPinned?`. 기본 `draft` |
| GET `/api/admin/posts/:id` | 현재 원본과 모든 번역 상태 |
| PATCH `/api/admin/posts/:id` | 회원 수정 필드 + `locale?`, `isPinned?`. 새 번역에는 제목·본문 필수 |
| GET `/api/admin/posts/:id/revisions` | 최근 수정 이력 최대 100개 |
| POST `/api/admin/posts/:id/approve` | `{version, locale?}`. 선택 언어 승인 |
| POST `/api/admin/posts/:id/publish` | `{version}`. 승인된 원문이 있는 검수 대기 글 발행 |
| POST `/api/admin/posts/:id/schedule` | `{version, scheduledAt}`. 승인된 원문이 있는 검수 대기 글을 미래 Unix 초에 예약 |
| POST `/api/admin/posts/:id/unschedule` | `{version}`. 예약을 해제하고 검수 상태 유지 |
| POST `/api/admin/posts/:id/archive` | `{version}`. 공개 복사본 제거·보관 |
| POST `/api/admin/posts/:id/unarchive` | `{version}`. 보관에서 초안으로 복원 |
| GET `/api/admin/comments` | `postId`, `status`, `limit`, `offset` |
| GET `/api/admin/reports` | `status`, `limit`, `offset`. 대상의 현재 상태·버전도 제공 |
| PATCH `/api/admin/reports/:id` | `{version, status: 'reviewing'|'resolved'|'dismissed'}` |
| POST `/api/admin/moderation` | `{targetType, targetId, version, action: 'hide'|'restore'|'delete', reason}` |
| GET `/api/admin/publications` | `status`, `limit`, `offset`. 처리 상태·시도 횟수·공개용 오류 코드 |
| POST `/api/admin/publications/retry` | `{limit?: 1..50}`. 기본 20건, 오래된 버전은 재발행 없이 완료 |
| GET `/api/admin/editorial-audit-events` | `targetId`, `limit`, `offset`. 상태 변경 메타데이터 |

운영 조치에는 `Idempotency-Key`(16~128자의 영문·숫자·`_`·`-`, UUID 가능)가 필수입니다. 동일 운영자·대상·버전·작업·정규화 사유의 재전송은 기존 조치 결과를 반환합니다. 다른 요청이 같은 키를 사용하면 409입니다. 신고 종결과 대상 숨김은 별개 작업입니다. 감사에는 본문·신고 사유·운영 사유를 복제하지 않습니다.

## 공개 DB 반영과 실패 복구

`OPS_DB.batch()` 하나에 조건부 원본 변경, 감사, 이전 버전, 발행 작업을 저장합니다. 버전 경쟁에서 진 요청은 이력·감사·발행 작업을 추가하지 않습니다. 중간 단계가 실패하면 같은 배치를 롤백합니다.

공개 복사본은 별도의 `CONTENT_DB.batch()`에서 허용 필드만 기록합니다. `publication_versions`에 삭제 후에도 버전을 남겨 늦게 도착한 이전 발행 작업이 삭제 글·댓글을 되살리지 못하게 합니다. 모든 공개 조회는 원본의 현재 상태·버전과 일치하고 원문 승인이 유효한 복사본만 허용합니다. 댓글은 부모의 공개·댓글 허용 상태도 검사합니다. 공개 목록과 상세 응답은 캐시하지 않습니다.

원본 저장 후 공개 반영에 성공하면 200/201과 `publication.synchronized: true`를 반환합니다. 실패하거나 한 요청의 처리 한도를 넘으면 **202**와 `publication: {synchronized: false, pending, done, failed}`를 반환합니다. 이때 삭제·숨김의 공개 DB 제거가 끝났다고 표시하면 안 됩니다. 새 공개 요청에서는 원본 검사로 오래된 복사본을 차단합니다.

글의 공개 복사본 제거는 공개 댓글도 함께 제거합니다. 다시 발행하면 현재 댓글을 재동기화하며 한 요청당 최대 20건을 처리합니다. 남은 작업은 재시도 API로 마칩니다. 작업 오류는 `PUBLICATION_FAILED`만 저장하고 내부 SQL·내용은 노출하지 않습니다.

현재 재시도는 **명시적 관리자 API/화면**으로 실행합니다. 예약 트리거·큐 소비자, 검색 색인·CDN 캐시 연동은 없습니다. 향후 연결할 때도 숨김·삭제의 해당 복사본 제거까지 처리 완료를 확인해야 합니다.

## 기존 로컬 DB 업그레이드와 검증

```powershell
npm.cmd run db:migrate:local
npm.cmd test
npm.cmd run test:runtime
npm.cmd run test:demo
npm.cmd run check
```

4단계는 `migrations/ops/0007_editorial_workflow.sql`과 `migrations/content/0002_publication_versions.sql`을 적용합니다. 기존 회원·접수·게시글·신고를 보존하며 기존 원본의 공개 복사본 확인 작업을 큐에 추가합니다. 현재 [5단계 마이그레이션](guide.md)까지 적용하면 `/api/health`가 `{"status":"ok","stage":5}`를 반환합니다.

단위·통합 검증에는 소유권·권한·CSRF·입력 제한, 승인된 언어만 공개, 수정 이력, 동시 수정, 중복 신고·운영 조치, 감사·발행 작업 실패 롤백, 공개 반영 실패·재시도와 오래된 발행 방지를 포함합니다. 실제 로컬 D1 검증은 빌드한 기본 Worker로 같은 주요 흐름을 실행하고, HTTP 데모 검증은 로그인·쿠키 격리와 작성→검수→발행→댓글→숨김을 확인합니다.

기술 근거: [D1 batch와 트랜잭션](https://developers.cloudflare.com/d1/worker-api/d1-database/), [바인딩된 SQL과 JSON 배열 조회](https://developers.cloudflare.com/d1/worker-api/prepared-statements/).

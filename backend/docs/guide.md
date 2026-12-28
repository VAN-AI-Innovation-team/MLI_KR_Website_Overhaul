# MLI 백엔드 5단계 AI 가이드와 6개 언어

백엔드에서 승인 자료의 등록·검수·검색, 공개 경로 안내, 출처 확인 후 답변 스트리밍, 사용량 제한을 처리합니다. 공식 게시물에는 언어별 검색 제목·설명과 번역 여부를 추가했습니다.

## 로컬 실행

기존 2–4단계 데모와 별도의 포트에서 실행합니다. 필요한 의존성을 처음 설치할 때만 `npm.cmd ci`를 실행합니다.

```powershell
npm.cmd run demo:stage5
```

- [AI 가이드](http://127.0.0.1:8790/stage5)에서 “상담은 어디서 신청하나요?”를 보내면 공개된 상담 경로를 안내합니다. 경청 예시 질문으로 자료와 출처, 스트리밍 답변을 확인합니다.
- [운영 화면](http://127.0.0.1:8790/stage5/admin)에서 **테스트 운영자로 입장 → 새 자료 → 초안 저장 → 검수 요청 → 승인** 순서로 검색 공개를 확인합니다. 철회하면 바로 검색에서 제외됩니다.
- `/ko/`, `/en/`, `/zh-cn/`, `/es/`, `/fr/`, `/ja/`에서 가이드, 자료, FAQ, 상담, 문의, 게시판을 확인합니다. 언어 변경 시 화면의 질문·대화·작성 중인 양식을 유지하며, 게시물 번역이 준비되지 않았으면 원문 언어로 표시합니다.
- 데모 답변은 테스트 모델이 임시 D1의 예시 문서를 바탕으로 반환합니다. 상담·문의도 기존 API를 호출하고 임시 D1에만 저장합니다. 데모를 재시작하면 데이터가 초기화됩니다.

## 운영 데이터와 공개 기준

- 운영자가 등록한 문서는 `draft → review → approved` 순서로 검수합니다. 승인에는 발행 주체, HTTPS 출처, 원문 위치, 권리 확인, 승인 기록이 필요합니다.
- 번역 문서는 승인된 원본의 버전을 참조합니다. 원본을 수정하거나 철회하면 번역도 공개에서 제외되며, 최신 원본 기준으로 수정해 다시 검수합니다. 동일 원본과 번역이 검색 결과에 중복되지 않습니다.
- `OPS_DB`에 원본·감사·동기화 작업을 같은 배치로 저장합니다. `CONTENT_DB`에는 승인된 공개 필드와 기술적인 승인 식별자만 반영합니다. 운영자의 승인 기록 원문은 업무 DB에 남습니다.
- 공개 검색은 현재 승인·권리·유효기한·버전을 다시 확인합니다. 공개 DB 반영 장애 중에도 오래된 자료는 답변에 사용하지 않습니다. 반영 대기 시 응답의 `publication.synchronized`가 `false`이며 기존 발행 재시도 API에서 처리할 수 있습니다.
- 공개 경로는 관리자가 언어별로 등록합니다. 활성화 전에 Worker가 설정된 `APP_ORIGIN`에서 해당 로컬 경로에 HEAD 요청을 보내 HTML 응답을 확인합니다. 사이트에서 페이지를 내릴 때 등록된 경로도 비활성화합니다.

## API

| 메서드와 경로 | 요청과 응답 |
| --- | --- |
| GET `/api/guide/config?locale=ko` | 6개 언어, 현재 언어의 공개 경로, AI 활성 여부 |
| POST `/api/guide/ask` | `{question, locale?, history?, useAi?, stream?}` |
| GET `/api/knowledge?locale=ko&limit=20&offset=0` | 승인 자료의 명시된 언어 버전 목록 |
| POST `/api/knowledge/search` | `{question, locale?}`에 맞는 승인 자료 최대 5건 |
| GET·POST `/api/admin/knowledge` | 관리자 목록 또는 초안 생성 |
| GET·PATCH `/api/admin/knowledge/:id` | 자료 상세 또는 현재 버전의 초안 수정 |
| POST `/api/admin/knowledge/:id/submit` | `{version}`으로 검수 요청 |
| POST `/api/admin/knowledge/:id/approve` | `{version, rightsCleared: true, approvalReference}`로 검색 공개 |
| POST `/api/admin/knowledge/:id/withdraw` | `{version}`으로 철회 |
| GET `/api/admin/guide/routes?locale=ko` | 편집할 공개 경로와 현재 버전 |
| PUT `/api/admin/guide/routes/:key/:locale` | `{version, path, label, description, aliases?, isActive}`. 처음 등록할 때 버전 0 |
| GET `/api/admin/guide/usage` | 모델 호출 수, 예약·측정 사용량, 실패 및 실행 중 건수, 초기화 시각 |

초안 생성은 `{title, body, locale, sourceUrl, sourceType, publisher, sourceLocator, keywords?, allowedClaims?, validUntil?}`를 받습니다. 번역은 출처 입력 대신 `originalId`를 보냅니다. 수정은 바뀔 필드와 `version`을 보냅니다. `validUntil`은 UTC Unix 초이며 생략하거나 `null`이면 별도 자료 만료일을 두지 않습니다. 수정·검수·발행 관리 API는 기존 역할과 관리자 세션을 사용하며 변경에는 관리자 CSRF가 필요합니다.

질문은 최대 1,000자이고 선택적 `history`에는 직전 사용자 질문을 최대 2개까지 보냅니다. 사이트 안내와 기본 검색은 모델 호출 없이 처리합니다. AI 답변에는 승인된 자료 발췌문만 사용하며 모델이 반환한 자료 ID와 정확한 인용문을 검사합니다. 제목·원문 URL은 서버가 저장된 자료에서 반환합니다. 답변과 별도로 출처 및 실제 경로를 전달합니다.

`stream: false`나 생략 시 `{mode, locale, paragraphs, sources, links, reason?}` JSON을 반환합니다. `stream: true`이면 `POST` 응답에서 SSE의 `status → meta → delta → done`을 읽습니다. `meta`에는 답변 유형·언어·출처·링크가 있고, 각 `delta`에는 검증된 한 문단이 있습니다. 검증에 실패하거나 공급자·할당량 문제가 생기면 FAQ와 승인 자료로 전환합니다. 대화 원문은 DB에 쓰지 않으며, 모델 요청 전에 이메일·전화·URL 같은 패턴을 제거합니다.

공개 게시물 API는 `metaTitle`, `metaDescription`, `requestedLocale`, `isFallback`을 반환합니다. 기관 사이트는 실제로 승인된 페이지 주소와 번역본으로 canonical·hreflang 및 초기 HTML을 구성합니다. 로컬 데모는 검토용 예시를 사용합니다.

## 실제 Workers AI 연결

운영 환경의 Wrangler 설정에 `"ai": {"binding": "AI"}`를 추가하고, 기관 계정의 무료 플랜과 모델 사용 조건을 확인합니다. 모델을 활성화하기 전에는 승인 자료 검색과 길찾기가 동작합니다.

| 설정 | 값 |
| --- | --- |
| `MLI_AI_ENABLED` | 기본 `false`. Workers AI 연결 후 `true` |
| `MLI_AI_MODEL` | 기본 `@cf/google/gemma-4-26b-a4b-it` |
| `MLI_AI_RATE_SECRET` | 길이 32자 이상의 서버 비밀값 |
| `MLI_AI_DAILY_NEURONS` | 앱 내부 일일 예산. 기본 2,500, 설정 범위 1–8,000 |
| `ENABLE_PAID_APIS` | `false`일 때 모델 연결 허용 |

모델 호출은 요청 전에 D1에서 예산을 원자적으로 예약합니다. 현재 앱 기준 분당 방문자 2회, 일일 방문자 5회, 앱 일일 100회, 동시 3회, 출력 400토큰을 상한으로 사용합니다. 기준은 UTC 하루이며 한도 계산에는 보수적인 예약량을 사용합니다. 모델이 사용량을 돌려주면 관리자 통계에 측정값도 표시합니다. 방문자 키는 일별 HMAC만 저장합니다. 다른 앱과 계정을 공유하는 경우 Cloudflare 계정 전체 사용량도 운영자가 확인합니다.

Cloudflare [Workers AI 바인딩](https://developers.cloudflare.com/workers-ai/configuration/bindings/), [모델 사양](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/), [Neurons 단가와 무료 할당](https://developers.cloudflare.com/workers-ai/platform/pricing/)을 참고합니다.

## DB 업그레이드와 검사

```powershell
npm.cmd run db:migrate:local
npm.cmd run check
npm.cmd run test:runtime
npm.cmd run test:demo
npm.cmd run test:guide
```

추가 마이그레이션은 `ops/0008_guide.sql`과 `content/0003_guide.sql`입니다. 두 DB를 업그레이드하면 `/api/health`가 `{"status":"ok","stage":5}`를 반환합니다. 실제 운영용 승인 자료와 다국어 원고, 기관 홈페이지 연동, 실모델 품질 평가는 출시 준비에서 진행합니다.

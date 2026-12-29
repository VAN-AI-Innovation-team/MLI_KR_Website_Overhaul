# MLI 한국지부 홈페이지

## 공개 홈페이지

[홈페이지](https://mli-korea-van-team.vercel.app/) · [자료 가이드](https://mli-korea-van-team.vercel.app/ko) · [이론 자료](https://mli-korea-van-team.vercel.app/ko/theory) · [FAQ](https://mli-korea-van-team.vercel.app/ko/faq)

이전 주소인 `mli-korea-van.vercel.app`은 다른 Vercel 계정의 사이트입니다. 이 저장소의 최신 내용은 위 주소에서 확인하세요.

Vercel판은 회원 가입·로그인, 상담·문의 접수 및 담당자 전용 접수함을 지원합니다. [운영 설정과 검증 절차](docs/vercel-service.md)에 따라 DB, 서버 전용 환경 변수, 담당자 계정을 먼저 준비합니다. 미설정 상태에서는 접수할 수 없습니다. AI 답변은 준비 중이며 회원 글쓰기는 로컬 통합 서버에서만 시연합니다.

PC에서는 `npm --prefix frontend ci` 후 `npm --prefix frontend run preview:service`를 실행하고 [로컬 미리보기](http://127.0.0.1:8795/)를 엽니다. 합성 데이터만 입력하세요.

### 배포

Vercel 프로젝트 `mli-korea-van-team`이 이 GitHub 저장소에 연결되어 있습니다. `main`에 병합하면 공개판을 자동으로 빌드하고 배포합니다. 평소에는 직접 배포하지 않습니다.

빌드 명령, 출력 폴더, 하위 페이지 주소와 보안 헤더는 `frontend/vercel.json`에서 관리합니다. Vercel 프로젝트의 설정값은 다음과 같습니다.

| 설정 | 값 |
| --- | --- |
| Root Directory | `frontend` |
| Include files outside the root directory in the Build Step | 켜기 (화면이 `backend/demo/`의 문안을 함께 사용합니다) |
| Framework Preset | Other |
| Install Command · Build Command · Output Directory | 덮어쓰지 않음 (`vercel.json`의 `npm ci`, `npm run build:vercel`, `dist/mli-korea-van` 사용) |
| Node.js Version | 24.x |
| Production Branch | `main` |
| Environment Variables | [환경별 Turso DB 및 Better Auth 설정](docs/vercel-service.md) |

공개판을 PC에서 빌드하려면 저장소 루트에서 `npm.cmd --prefix frontend ci`와 `npm.cmd --prefix frontend run build:public`을 차례로 실행합니다. 결과는 `frontend/dist/mli-korea-van/`에 생깁니다. 이 폴더만으로는 API가 제공되지 않습니다. Vercel에서 Git 저장소의 함수를 함께 빌드합니다.

없는 주소는 상태 코드 404와 함께 안내 화면을 보여 줍니다. 새 페이지 주소를 추가할 때는 `frontend/src/site/routes.js`와 `frontend/vercel.json`의 `rewrites`를 함께 고치고 `npm --prefix frontend test`로 확인합니다. `preview:public` 미리보기는 같은 화면을 보여 주지만 상태 코드는 200입니다.

## 기존 Cloudflare 로컬 통합 서버

이하의 임시 계정, 코드와 초기화 방식은 로컬 데모 전용입니다. Vercel 운영과는 별개입니다.

회원 로그인, 상담·문의 접수, 게시판 검수와 발행, 다국어 가이드를 한 사이트에서 확인할 수 있습니다. React 화면과 Cloudflare Workers 백엔드가 같은 주소에서 동작합니다.

팀이 만든 [React 화면](frontend/)과 [1~5단계 백엔드](backend/)를 연결했습니다. 기획안 VAN-PL-2026-2-4를 기준으로 작업했습니다. 공개 사용권 확인이 필요한 프로필 사진은 제외했습니다.

이 통합본을 받으려면 다음 명령으로 `namuking1/mli-site` 브랜치를 내려받으세요.

```powershell
git clone --branch namuking1/mli-site --single-branch https://github.com/VAN-AI-Innovation-team/MLI_KR_Website_Overhaul.git mli-site
Set-Location mli-site
```

## 처음 실행하기

### macOS와 Linux

Node.js 24 이상을 설치하고 저장소 폴더에서 아래 명령을 실행합니다. macOS에서는 Finder에서 **MLI-Start.command**를 더블클릭해도 됩니다.

```bash
./MLI-Start.command
```

처음 실행하면 패키지를 설치하고, 이 컴퓨터에서만 쓸 회원 아이디와 비밀번호를 묻습니다. 로그인 기능이 필요 없으면 Enter로 건너뜁니다. 이어서 최신 코드로 빌드한 뒤 [홈페이지](http://127.0.0.1:8793/)를 엽니다. 이미 실행 중이면 데이터를 유지하고 기존 서버를 엽니다. 끝낼 때는 실행 창에서 Ctrl+C를 누릅니다.

- 회원 설정은 `~/.local/share/MLI-website/member-v1.json`에 저장합니다. 다시 등록하려면 이 파일을 옮긴 뒤 실행합니다.
- 관리자 비밀번호와 코드가 담긴 임시 파일 두 개의 위치가 실행 창에 표시됩니다. `cat <파일 경로>`로 내용을 확인합니다. 서버를 끄면 파일도 지워집니다.
- 이 문서의 다른 명령은 `npm.cmd`를 `npm`으로 바꿔 실행합니다.

### Windows

Windows에서 Node.js 24 이상을 설치하고 PowerShell 7로 저장소 폴더를 엽니다. 아래 명령으로 필요한 패키지를 설치합니다.

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix backend ci
```

처음 사용하는 PC에서는 [회원 로그인](#회원-로그인)의 계정 등록을 먼저 진행합니다. 폴더에서 **MLI-Start.cmd**를 실행하면 [홈페이지](http://127.0.0.1:8793/)가 열립니다. 비회원 기능은 계정 등록 없이도 확인할 수 있습니다. 직접 빌드하거나 자동 검사를 실행하려면 [실행과 재검증](#실행과-재검증)을 참고하세요.

**예시 정보만 입력하세요.** 글과 접수 내역은 이 PC의 임시 D1에 저장됩니다. 새로고침해도 남고 서버를 다시 시작하면 초기화됩니다. 회원 로그인은 이 PC에서 아이디와 비밀번호를 확인합니다. 실제 Google 인증·Turnstile·생성형 AI는 연결하지 않았습니다. 외부 메일이나 실제 예약은 발생하지 않습니다.

## 회원 로그인

[로그인](http://127.0.0.1:8793/ko/login)에서 아이디와 비밀번호를 입력합니다. [내 글](http://127.0.0.1:8793/ko/me/posts)을 바로 열어도 로그인할 수 있습니다. 15분 안에 5회 틀리면 1분 동안 로그인이 제한됩니다. 회원 계정으로는 관리자 코드를 알아도 관리 화면에 들어갈 수 없습니다.

회원 설정은 이 PC의 사용자 폴더에만 저장합니다. 다른 PC에서 처음 실행할 때는 아래 명령으로 회원을 한 번 등록한 뒤 서버를 시작합니다. PowerShell 7에서 비밀번호는 입력할 때 표시되지 않습니다.

```powershell
$id = Read-Host '아이디'
$pass = Read-Host '비밀번호' -MaskInput
try {
  @{username=$id; password=$pass} | ConvertTo-Json -Compress | node backend/scripts/site-login.mjs
} finally {
  Remove-Variable id,pass
}
```

`%LOCALAPPDATA%\MLI-website\member-v1.json`에는 무작위 솔트와 scrypt 해시만 저장합니다. 기존 파일은 자동으로 덮어쓰지 않습니다. 비밀번호를 바꿀 때는 서버를 종료하고 이 파일을 별도로 옮긴 후 다시 등록합니다. `admin`은 운영자 전용입니다. 통합 서버의 아이디 로그인은 127.0.0.1에서만 제공하며 배포용 Worker에는 포함되지 않습니다.

## 가장 먼저 확인할 상담 흐름

1. 비회원으로 [상담 신청](http://127.0.0.1:8793/ko/consultation)을 열고 이름·이메일·관심 주제를 입력합니다. 희망 일정 1·2순위는 선택 사항이며 한국시간으로 입력합니다. 회신 언어를 선택한 후 필수 저장 동의만 체크해도 됩니다.
2. **상담 신청 접수하기**를 누르고 접수번호를 기록합니다. 이 단계는 접수이며 운영자가 협의 후 확정합니다.
3. 창을 닫고 홈페이지 하단의 **관리자** 또는 [관리자 입구](http://127.0.0.1:8793/ko/admin-entry)를 엽니다. 회원으로 로그인한 상태라면 먼저 로그아웃합니다. 아이디에 `admin`, 비밀번호에 서버 시작 시 표시된 임시 파일 `operator-login.txt`의 내용을 입력합니다.
4. 서버 시작 때 표시된 임시 파일 `operator.txt`의 내용만 **관리자 코드**에 붙여 넣고 **인증하고 입장**을 누릅니다. 실행마다 바뀌는 코드입니다. 화면 녹화나 문서에 코드를 남기지 마세요. 인증에 5회 실패하면 15분 동안 제한됩니다.
5. [대시보드](http://127.0.0.1:8793/admin)에서 오늘 접수와 신규 건수, 최신 5건을 확인합니다. [상담 신청함](http://127.0.0.1:8793/admin/consultations)의 **검색·필터**에서 기록한 접수번호를 입력합니다. 이름과 이메일로도 검색할 수 있습니다.
6. 상세에서 원문·희망 일정·동의 기록을 확인합니다. 검토 중으로 변경하고 담당자·내부 메모·중요·연락 완료를 저장한 뒤 새로고침해 처리 내역을 확인합니다. 일정 제안 후 확정하려면 미래 일시를 입력합니다. 신청자에게 보낼 회신은 담당자가 수동으로 처리합니다.

## 기획서 항목별 확인 순서

| 기획서 | 시연할 동작 | 확인할 내용 |
| --- | --- | --- |
| 5~7장 · 첫 화면 | 처음 [홈](http://127.0.0.1:8793/)을 열고 인트로를 건너뛰거나 다시 봅니다. 언어를 바꿉니다. | 같은 탭에서 재방문하거나 하위 페이지를 직접 열면 대기 없이 해당 화면으로 이동합니다. 언어별 경로와 실제 번역 완료 범위는 구분합니다. |
| 11-6 · 회원과 내 활동 (1·2단계) | 상단 **로그인**에서 회원 아이디와 비밀번호를 입력한 후 [프로필](http://127.0.0.1:8793/ko/me/profile)에서 닉네임을 바꿉니다. [내 글](http://127.0.0.1:8793/ko/me/posts)과 [내 댓글](http://127.0.0.1:8793/ko/me/comments)을 확인합니다. | 새로고침 후 본인 정보가 유지됩니다. 다른 회원의 내 활동과 관리자 신청함은 열리지 않습니다. |
| 10장·11-7A · 접수 관리 (3단계) | 위 상담 흐름에 이어 [Contact](http://127.0.0.1:8793/ko/contact)를 접수하고 [문의함](http://127.0.0.1:8793/admin/contacts)을 엽니다. | 상담·문의가 분리됩니다. 상태·유형·담당자·기간·중요 여부를 조합해 최신순으로 20건씩 조회합니다. |
| 11장 · 게시판 (4단계) | 운영자는 **내 계정 → 로그아웃** 후 회원으로 로그인합니다. [자유게시판](http://127.0.0.1:8793/ko/community)에서 글을 쓰고 **검수 요청** 후 다시 운영자로 인증합니다. [게시판 관리](http://127.0.0.1:8793/admin/community)에서 **이 언어 승인 → 공개 발행**을 누릅니다. | 공개 글에 회원이 댓글·신고를 남기고 운영자가 숨김·복원과 사유를 확인합니다. 숨긴 글을 복원하면 다시 발행해야 합니다. |
| 11-2·11-3 · 공식 콘텐츠 (4단계) | [공지사항](http://127.0.0.1:8793/admin/notices) 또는 [보도자료](http://127.0.0.1:8793/admin/press)에서 **공식 콘텐츠 작성 → 미리보기 → 편집으로 돌아가기 → 검수 요청 → 이 언어 승인 → 예약 발행**을 진행합니다. | 서버가 1분마다 예약을 확인합니다. 공개 목록을 새로고침합니다. 수정·숨김 시 예약이 취소되고 권한이 사라지면 발행되지 않습니다. 이전 버전은 초안으로 복원하고 다시 승인합니다. |
| 9장 · AI 답변 | [홈](http://127.0.0.1:8793/#chat)과 모바일 하단을 확인합니다. | 준비 중 안내가 보이고 질문을 보내거나 답변을 생성할 수 없습니다. |

### 시연을 위해 정한 기준

- 기획서에 모든 자유게시판 글의 사전 검수 여부가 명시되지 않아 기존 검수 후 공개 절차를 유지했습니다. 회원의 즉시 공개 여부는 운영 정책으로 확정해야 합니다.
- 미처리는 신규·검토 중·추가 정보 요청을 합산하고, 이 중 연락 완료 표시가 없는 건을 회신 대기로 계산합니다. 조회 기간은 한 번에 최대 366일입니다.

## 실행과 재검증

이 PC의 Windows 탐색기에서 **MLI-Start.cmd**를 더블클릭하면 [홈페이지](http://127.0.0.1:8793/)가 열립니다. 홈페이지와 스타일, 자바스크립트, API가 모두 응답하는지 확인하고, 이미 실행 중이면 데이터 초기화 없이 기존 서버를 사용합니다. 새로 시작한 경우 시연 중에는 실행 창을 열어 두세요. PC를 다시 켠 뒤에도 이 파일로 실행할 수 있습니다. 주소는 실행 중인 이 PC에서만 작동합니다.

Node.js 24 이상을 사용합니다. 새 복사본에서는 먼저 이 문서가 있는 폴더에서 `npm.cmd --prefix frontend ci`와 `npm.cmd --prefix backend ci`를 실행합니다. 서버가 꺼져 있으면 다음 명령으로 빌드와 실행을 진행합니다. 직접 실행한 서버는 해당 터미널에서 Ctrl+C로 종료합니다.

```powershell
npm.cmd --prefix backend run demo:site
```

아래 검사는 테스트용 저장소를 별도로 사용하며 실제 사이트에 배포하지 않습니다.

```powershell
npm.cmd --prefix backend run check
npm.cmd --prefix backend run test:site
npm.cmd --prefix backend run test:runtime
npm.cmd --prefix backend run test:demo
npm.cmd --prefix backend run test:guide
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend test
```

[접수 API](backend/docs/intake.md)와 [게시·검수 API](backend/docs/editorial.md)에 변경 사항을 정리했습니다.

## 운영 전 남은 검수

- **계정·개인정보** — 실제 Google 로그인 방식과 팀 API 계약을 통일합니다. 기관 도메인에서 Turnstile·관리자 계정과 접근 권한을 검증하고 보유·파기 정책을 확정합니다.
- **발행·번역** — 원고와 번역의 사용 권한·승인, 미디어 출처·대체 텍스트·첨부파일 검증, 태그 번역을 마칩니다. 방문자와 회원 화면의 5개 언어 문안은 [기계 번역 초안](docs/translation-review.md)이며 사람이 검수해야 합니다. 운영 관리 화면은 한국어로만 제공합니다.
- **기관 정보** — 한국지부의 정식 명칭, 운영 법인, 주소, 대표 연락처, 조직을 확인해 [기관 정보 출처](docs/organization-info.md)와 화면에 추가합니다. 프로그램의 범위·일정·비용도 확정해 화면의 "확정 전" 표시를 바꿉니다.
- **AI** — 공식 지식 자료와 화면 경로를 승인하고 Workers AI를 연결합니다. 6개 언어 각각 20개 문항으로 출처·경로·답변과 오답 시 대체 안내를 평가합니다.
- **배포·복구** — 운영 DB와 암호화 백업·복원, Worker 장애 중 마지막 승인본을 보여 줄 정적 화면, 실제 서비스별 한도 감시와 배포 검증이 남아 있습니다.

### 사용량 수동 점검

운영 담당자가 Vercel 계정과 Cloudflare의 Workers·D1 읽기 및 쓰기·AI 사용량을 각 대시보드에서 별도로 확인합니다. 초기화 시점과 상담·관리 작업에 남겨 둘 용량을 기록합니다. 아래는 기획서의 제안 기준이며 시연 서버가 사용량을 자동 수집하지 않습니다.

| 사용량 | 대응 |
| --- | --- |
| 70% | 관리자에게 알리고 장식용 미디어 사용을 줄입니다. |
| 85% | 생성 답변·선택 번역 등 P4 신규 요청을 멈춥니다. `MLI_AI_ENABLED=false`로 설정하고 자료·FAQ 접근을 확인합니다. |
| 90% | `PAUSE_COMMUNITY_WRITES=true`를 적용하고 기존 글·공지를 읽을 수 있는지 확인합니다. 상담 접수와 관리자 처리를 우선 유지합니다. |

접수 저장을 보장할 수 없는 경우에만 `PAUSE_INTAKE=true`로 신규 접수를 중단합니다. 기존 신청함 조회를 확인합니다. 사용량 회복 후에는 제한을 한 가지씩 해제하면서 테스트용 접수 및 공개 화면을 재검증하고 조치 시각을 남깁니다.

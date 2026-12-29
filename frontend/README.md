# MLI 한국지부 프론트엔드

로그인·상담·Contact, 내 활동, 게시판, 운영 관리, 가이드가 하나의 React 앱에서 같은 서버의 API를 사용합니다. 저장소 루트에서 `npm.cmd --prefix backend run demo:site`를 실행하고 [통합 홈페이지](http://127.0.0.1:8793/)를 엽니다. [단계별 테스트](../README.md)를 참고하세요.

macOS와 Linux에서는 `npm.cmd` 대신 `npm`을 사용합니다.

## 주요 파일

- `src/components/home/`에서 첫 화면과 AI 답변 준비 안내를 구성합니다.
- `src/components/pages/`에 MLI 소개, 교육·상담, 문의 페이지가 있습니다.
- `src/i18n/messages/`에 언어별 화면 문안이 있습니다. 한국어를 고치면 나머지 언어도 함께 고칩니다. [번역 검수 안내](../docs/translation-review.md)를 참고하세요.
- `src/components/IntakeForm.jsx`에서 상담과 문의를 접수합니다.
- `src/site/`에서 로그인, 내 활동, 게시판, 관리자 메뉴와 API 호출을 관리합니다.
- `src/styles/`에서 공통 스타일과 화면별 반응형 레이아웃을 관리합니다.

`npm.cmd run build`는 이 폴더에서 실행하며 `dist/site/`에 결과를 생성합니다. 로그인과 접수 등을 확인할 때는 저장소 루트에서 통합 서버를 실행해 주세요.

## 검사

- `npm run lint`는 ESLint로 코드를 검사합니다.
- `npm test`는 공개판 동작, 페이지 주소, 언어별 문안 누락을 검사합니다.
- `npm run format -- <파일>`은 지정한 파일만 Prettier로 정리합니다. 기존 파일을 한꺼번에 정리하면 다른 작업과 충돌하므로 팀에서 시점을 정한 뒤 진행합니다.

색, 글자, 공통 컴포넌트는 [디자인 가이드](../docs/design-system.md)에 정리했습니다.

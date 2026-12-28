# MLI 한국지부 프론트엔드

로그인·상담·Contact, 내 활동, 게시판, 운영 관리, 가이드가 하나의 React 앱에서 같은 서버의 API를 사용합니다. 저장소 루트에서 `npm.cmd --prefix backend run demo:site`를 실행하고 [통합 홈페이지](http://127.0.0.1:8793/)를 엽니다. [단계별 테스트](../README.md)를 참고하세요.

## 주요 파일

- `src/components/home/`에서 첫 화면과 대화형 가이드를 구성합니다.
- `src/components/IntakeForm.jsx`에서 상담과 문의를 접수합니다.
- `src/site/`에서 로그인, 내 활동, 게시판, 관리자 메뉴와 API 호출을 관리합니다.
- `src/styles/`에서 공통 스타일과 화면별 반응형 레이아웃을 관리합니다.

`npm.cmd run build`는 이 폴더에서 실행하며 `dist/site/`에 결과를 생성합니다. 로그인과 접수 등을 확인할 때는 저장소 루트에서 통합 서버를 실행해 주세요.

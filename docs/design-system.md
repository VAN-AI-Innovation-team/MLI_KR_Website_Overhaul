# 디자인 가이드

현재 코드에 적용된 기준입니다. 값은 [tokens.css](../frontend/src/styles/tokens.css)에서 관리하며, 새 화면에서는 색상 코드 대신 역할 이름을 사용합니다.

## 색

| 역할 이름 | 값 | 쓰는 곳 |
| --- | --- | --- |
| `--surface-dark` | `#050a14` | 기본 바탕 |
| `--surface-dark-raised` | `#05234c` | 언어 띠 |
| `--surface-light` | `#f4f2ed` | 밝은 바탕, 어두운 바탕의 글자 |
| `--accent-highlight` | `#c8ae7d` | 주요 버튼, "확정 전" 표시 |
| `--accent-light`, `--focus-ring` | `#72d7f2` | 링크, 선택 상태, 키보드 초점 |
| `--color-action-teal` | `#086f73` | 밝은 바탕의 초점과 강조 |

본문 글자의 명암비는 4.5:1 이상으로 맞춥니다.

## 글자와 간격

- 글꼴은 설치된 Noto Sans·Noto Serif를 먼저 쓰고, 없으면 시스템 글꼴을 씁니다. 언어별 글꼴은 `:lang()`으로 정합니다.
- 본문은 14px 이상, 보조 표기는 12px 이상, 입력 칸은 16px 이상으로 합니다. 장식용 그림 안의 글자는 예외입니다.
- 간격은 `--space-1`(4px)부터 `--space-8`(64px)까지 사용합니다.
- 누를 수 있는 버튼의 높이는 44px 이상을 기준으로 합니다.

## 화면 폭

375, 768, 1440px에서 확인합니다. 1100px 이하에서는 메뉴 버튼과 하단 고정 버튼이 나타납니다. 메뉴 이름이 긴 언어를 고려한 값이며 `Header.jsx`와 `layout.css`에서 함께 관리합니다.

## 공통 컴포넌트

| 컴포넌트 | 역할 |
| --- | --- |
| `Layout` | 언어 띠, 헤더, 안내 띠, 본문, 푸터, 모바일 하단 버튼 |
| `InfoDialog` | 상담·문의 접수와 출처 안내 대화상자 |
| `IntakeForm` | 상담·문의 폼과 입력 검사 |
| `ExternalLink` | 새 창으로 여는 외부 링크 |
| `KoreanOriginal` | 번역 승인 전이라 한국어 원문을 보여 준다는 안내 |
| `Modal`, `Loaded`, `Pager`, `Tabs`, `Badge`, `Confirm` | 게시판과 관리 화면의 공통 요소 (`site/ui.jsx`) |

`.button`은 `button--primary`와 `button--outline`을 함께 씁니다. 확정하지 않은 정보에는 `.pending-tag`를 붙입니다.

## 화살표

`→`는 사이트 안에서 이동하거나 창을 여는 동작, `↗`는 외부 사이트를 뜻합니다.

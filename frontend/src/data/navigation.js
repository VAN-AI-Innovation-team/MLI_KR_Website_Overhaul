// 상단 메뉴 (기획 5-1). 이름은 src/i18n/messages 의 nav 에서 가져온다.
// pages 는 현재 메뉴로 표시할 화면 이름이다.
export const NAV_ITEMS = [
  { key: "about", href: "#pages/about", pages: ["pages/about"] },
  { key: "theory", href: "#theory", pages: ["materials"] },
  { key: "programs", href: "#pages/programs", pages: ["pages/programs"] },
  { key: "community", href: "#community", pages: ["community"] },
  { key: "newsroom", href: "#newsroom", pages: ["notices", "press", "coverage", "insights", "research", "all"] },
  { key: "contact", href: "#pages/contact", pages: ["pages/contact"] },
];

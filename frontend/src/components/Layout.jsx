import LanguageBar from "./LanguageBar.jsx";
import Header from "./Header.jsx";
import Footer from "./Footer.jsx";
import MobileActionBar from "./MobileActionBar.jsx";

// 모든 화면이 공유하는 틀: 언어 띠 → 헤더 → 본문 → 푸터 + 모바일 하단 버튼
// 본문(main)은 폭을 제한하지 않는다. 배경이 화면 끝까지 이어지는 섹션이 있어서,
// 폭 제한은 각 섹션이 스스로 한다.
export default function Layout({ children, language, onLanguageChange }) {
  return (
    <>
      <a className="skip-link" href="#content" onClick={event => {
        event.preventDefault();
        document.getElementById("content")?.focus();
      }}>
        본문으로 바로가기
      </a>
      <LanguageBar language={language} onChange={onLanguageChange} />
      <Header />
      <main id="content" className="page-main" tabIndex="-1">
        {children}
      </main>
      <Footer />
      <MobileActionBar />
    </>
  );
}

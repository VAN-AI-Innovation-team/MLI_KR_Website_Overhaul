import { useSite } from "../site/SiteProvider.jsx";
import { LANGUAGES, DEFAULT_LANGUAGE } from "../i18n/languages.js";

export default function LanguageBar({ language, onChange }) {
  const selected = LANGUAGES.find((item) => item.code === language);
  const { member, admin, openAccount, authBusy } = useSite();

  return (
    <div className="language-bar">
      <div className="container">
        <nav className="language-bar__inner" aria-label="언어 선택">
          <div className="session-links">
            <button type="button" disabled={authBusy} onClick={openAccount}>
              {member ? member.user.nickname + " · 계정" : "로그인"}
            </button>
            {member && <a href="#mine">내 활동</a>}
            {admin && <a href="#admin/dashboard">운영 관리</a>}
          </div>
          <ul className="language-bar__list">
            {LANGUAGES.map((item) => (
              <li key={item.code}>
                <button
                  type="button"
                  className="language-button"
                  lang={item.code}
                  aria-label={item.name}
                  aria-pressed={item.code === language}
                  onClick={() => onChange(item.code)}
                >
                  {item.short}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        {language !== DEFAULT_LANGUAGE && (
          <p className="language-note" role="status">
            가이드와 게시물의 선택 언어는 {selected.name}입니다.{" "}
            <a href="#chat">{selected.name} 가이드 보기</a>
          </p>
        )}
      </div>
    </div>
  );
}

import { useSite } from "../site/SiteProvider.jsx";
import { LANGUAGES } from "../i18n/languages.js";
import { useText } from "../i18n/index.js";

export default function LanguageBar({ language, onChange }) {
  const { nav } = useText();
  const { member, admin, openAccount, authBusy } = useSite();

  return (
    <div className="language-bar">
      <div className="container">
        <nav className="language-bar__inner" aria-label={nav.languages}>
          <div className="session-links">
            <button type="button" disabled={authBusy} onClick={openAccount}>
              {member ? member.user.nickname + " · " + nav.account : nav.login}
            </button>
            {member && <a href="#mine">{nav.activity}</a>}
            {admin && <a href="#admin/dashboard">{nav.manage}</a>}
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
      </div>
    </div>
  );
}

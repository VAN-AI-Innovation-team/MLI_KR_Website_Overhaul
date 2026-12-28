import { useInfoDialog } from "./InfoDialog.jsx";
import { useSite } from "../site/SiteProvider.jsx";
import { useText } from "../i18n/index.js";
import { NAV_ITEMS } from "../data/navigation.js";

// 푸터. 연락처·법인명 같은 미확정 정보는 넣지 않고 확정 전이라고 밝힌다 (frontend.md 9장).
export default function Footer() {
  const dialog = useInfoDialog();
  const { admin } = useSite();
  const { site, footer, nav, common } = useText();

  return (
    <footer className="site-footer">
      <div className="container site-footer__inner">
        <div>
          <p className="site-footer__brand">{site}</p>
          <p>{footer.about}</p>
        </div>
        <nav aria-label={footer.explore}>
          <h2>{footer.explore}</h2>
          <ul>
            {NAV_ITEMS.map(item => <li key={item.key}><a href={item.href}>{nav[item.key]}</a></li>)}
          </ul>
        </nav>
        <nav aria-label={footer.help}>
          <h2>{footer.help}</h2>
          <ul>
            <li><a href="#materials">{footer.library}</a></li>
            <li><a href="#faq">{footer.faq}</a></li>
            <li><button type="button" className="site-footer__link" onClick={() => dialog.open("sources")}>{footer.sources}</button></li>
            <li><a href={admin ? "#admin/dashboard" : "#admin/entry"}>{footer.admin}</a></li>
          </ul>
        </nav>
        <div>
          <h2>{footer.info}</h2>
          <p><span className="pending-tag">{common.pending}</span></p>
          <p>{footer.infoText}</p>
        </div>
      </div>
    </footer>
  );
}

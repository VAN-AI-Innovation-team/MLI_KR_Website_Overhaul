import { useInfoDialog } from "./InfoDialog.jsx";
import { useText } from "../i18n/index.js";
import { publicSite } from "../site/publicSite.js";

// 모바일 하단 고정 두 동작: 질문 / 상담 신청 (기획 5-1). 넓은 화면에서는 CSS로 숨긴다.
export default function MobileActionBar() {
  const dialog = useInfoDialog();
  const { nav } = useText();

  return (
    <nav className="mobile-action-bar" aria-label={nav.consultation}>
      <a className="button button--outline" href="#chat">{publicSite ? nav.find : nav.ask}</a>
      <button type="button" className="button button--primary" onClick={() => dialog.open("consultation")}>
        {nav.consultation}
      </button>
    </nav>
  );
}

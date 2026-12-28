import { useInfoDialog } from "./InfoDialog.jsx";
import { useSite } from "../site/SiteProvider.jsx";

// 푸터. 연락처·법인명 같은 미확정 정보는 넣지 않는다 (frontend.md 9장).
export default function Footer() {
  const dialog = useInfoDialog();
  const { admin } = useSite();

  return (
    <footer className="site-footer">
      <div className="container site-footer__inner">
        <p>MLI 한국지부 홈페이지</p>
        <p className="site-footer__links">
          <button type="button" className="site-footer__link" onClick={() => dialog.open("sources")}>
            원본 사이트·출처
          </button>
          <a href={admin ? "#admin/dashboard" : "#admin/entry"}>관리자</a>
        </p>
      </div>
    </footer>
  );
}

import { copy } from "../../../backend/demo/guide-copy.js";
import { useText } from "../i18n/index.js";
import { publicSite } from "../site/publicSite.js";

const localDemo = !publicSite && typeof location !== "undefined" && ["127.0.0.1", "localhost"].includes(location.hostname);

// 공개판에서 쓸 수 없는 기능과, 로컬 서버가 예시 자료를 쓴다는 사실을 모든 화면에서 알린다.
export default function SiteNotice({ language }) {
  const { notice } = useText();
  if (!publicSite && !localDemo && !notice.draft) return null;
  return <aside className="site-banner" aria-label="MLI">
    {(publicSite || localDemo) && <p className="container">
      {publicSite ? <>{notice.public} <a href="#faq">{notice.publicLink}</a></> : copy[language].demo}
    </p>}
    {notice.draft && <p className="container site-banner__draft">{notice.draft}</p>}
  </aside>;
}

import { copy } from "../../../backend/demo/guide-copy.js";
import { useText } from "../i18n/index.js";
import { publicSite } from "../site/publicSite.js";

const localDemo = !publicSite && typeof location !== "undefined" && ["127.0.0.1", "localhost"].includes(location.hostname);

export default function SiteNotice({ language }) {
  const { notice } = useText();
  return <aside className="site-banner" aria-label="MLI">
    <p className="container">{localDemo && <>{copy[language].demo} · </>}{notice.ai}</p>
    {notice.draft && <p className="container site-banner__draft">{notice.draft}</p>}
  </aside>;
}

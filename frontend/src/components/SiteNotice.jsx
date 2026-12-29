import { copy } from "../../../backend/demo/guide-copy.js";
import { useText } from "../i18n/index.js";
import { publicSite } from "../site/publicSite.js";

const localDemo = !publicSite && typeof location !== "undefined" && ["127.0.0.1", "localhost"].includes(location.hostname);

export default function SiteNotice({ language }) {
  const { notice } = useText();
  if (!localDemo && !notice.draft) return null;
  return <aside className="site-banner" aria-label="MLI">
    {localDemo && <p className="container">{copy[language].demo}</p>}
    {notice.draft && <p className="container site-banner__draft">{notice.draft}</p>}
  </aside>;
}

import { useText } from "../../i18n/index.js";
import { SOURCE_SITES } from "../../data/sources.js";
import ExternalLink from "../ExternalLink.jsx";
import { Principles } from "../home/About.jsx";

// 회사소개. 확인하지 못한 연혁·조직·비전은 지어내지 않고 "확정 전"으로 표시한다.
export default function AboutPage() {
  const { about, sources, pages: { about: page }, common } = useText();
  return <>
    <section className="page-section">
      <h2>{page.what}</h2>
      <div>
        <p className="page-large">{about.large.join(" ")}</p>
        <p>{about.text}</p>
        <ExternalLink className="page-link" href="https://maxwellleadership.institute/about-maxwell-leadership-institute-mli/">{about.source}</ExternalLink>
      </div>
    </section>
    <section className="page-section">
      <h2>{page.direction}</h2>
      <Principles />
    </section>
    <section className="page-section">
      <h2>{page.sources}</h2>
      <div>
        <p>{page.sourcesText}</p>
        <ul className="page-cards">
          {SOURCE_SITES.map((url, i) => <li key={url}>
            <h3>{sources.names[i]}</h3>
            <p>{sources.items[i]}</p>
            <ExternalLink className="page-link" href={url}>{new URL(url).hostname}</ExternalLink>
          </li>)}
        </ul>
      </div>
    </section>
    <section className="page-section">
      <h2>{page.person}</h2>
      <div>
        <p className="page-large" lang="en">Kenneth-Maxwell Nance</p>
        <a className="page-link" href="#profile">{page.personLink} <span aria-hidden="true">→</span></a>
      </div>
    </section>
    <section className="page-section">
      <h2>{page.pending}</h2>
      <div>
        <p>{page.pendingText}</p>
        <ul className="pending-list">
          {page.pendingItems.map(item => <li key={item}>{item}<span className="pending-tag">{common.pending}</span></li>)}
        </ul>
      </div>
    </section>
  </>;
}

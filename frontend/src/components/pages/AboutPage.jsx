import { useText } from "../../i18n/index.js";
import { HEADQUARTERS, SOURCE_SITES } from "../../data/sources.js";
import ExternalLink from "../ExternalLink.jsx";
import { Principles } from "../home/About.jsx";

// 회사소개. 기관 정보는 본부가 공개한 내용만 싣고, 공개 자료가 없는 한국지부 항목은 값을 만들지 않는다.
export default function AboutPage() {
  const { about, sources, pages: { about: page } } = useText();
  const { facts } = page;
  return <>
    <section className="page-section">
      <h2>{page.what}</h2>
      <div>
        <p className="page-large">{about.large.join(" ")}</p>
        <p>{about.text}</p>
        <ExternalLink className="page-link" href={HEADQUARTERS.about}>{about.source}</ExternalLink>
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
      <h2>{page.info}</h2>
      <div>
        <p>{page.infoText}</p>
        <dl className="fact-list">
          <div><dt>{facts.name}</dt><dd lang="en">{HEADQUARTERS.name}</dd></div>
          <div><dt>{facts.history}</dt><dd>{facts.historyText}</dd></div>
          <div><dt>{facts.mission}</dt><dd>
            <q lang="en">{HEADQUARTERS.mission}</q>
            {facts.missionText && <span className="fact-note">{facts.missionText}</span>}
          </dd></div>
          <div><dt>{facts.strategy}</dt><dd>{facts.strategyText}</dd></div>
          <div><dt>{facts.founder}</dt><dd>
            <span lang="en">{HEADQUARTERS.founder}</span>
            <ExternalLink className="page-link" href={HEADQUARTERS.founderSource}>{facts.founderSource}</ExternalLink>
          </dd></div>
          <div><dt>{facts.contact}</dt><dd><a className="page-link" href="#pages/contact">{facts.contactLink} <span aria-hidden="true">→</span></a></dd></div>
        </dl>
        <p className="page-callout">{page.branchNote}</p>
      </div>
    </section>
  </>;
}

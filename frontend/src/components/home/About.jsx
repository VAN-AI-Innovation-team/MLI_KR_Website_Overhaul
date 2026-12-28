import { useText } from "../../i18n/index.js";
import ExternalLink from "../ExternalLink.jsx";

// 01 / ABOUT MLI (시안 #about)
export default function About() {
  const { about } = useText();
  return (
    <section className="about light-section" id="about" aria-labelledby="about-title">
      <div className="wrap">
        <div className="section-kicker">
          <span>01 / ABOUT MLI</span>
          <span>THEORY → RESEARCH → PRACTICE</span>
        </div>
        <div className="about-grid">
          <div>
            <h2 id="about-title">
              {about.title[0]}
              <br />
              <span className="serif">{about.title[1]}</span>
            </h2>
            <div className="connection-art" aria-hidden="true">
              <span>{about.art[0]}</span>
              <i />
              <span>{about.art[1]}</span>
              <i />
              <span>{about.art[2]}</span>
            </div>
          </div>
          <div className="about-copy">
            <p className="large-copy">
              {about.large[0]}
              <br />
              {about.large[1]}
            </p>
            <p>{about.text}</p>
            <div className="link-row">
              <a className="text-link" href="#pages/about">{about.more} <span aria-hidden="true">→</span></a>
              <ExternalLink className="text-link" href="https://maxwellleadership.institute/about-maxwell-leadership-institute-mli/">{about.source}</ExternalLink>
            </div>
            <p className="source-note">{about.note}</p>
          </div>
        </div>
        <Principles />
      </div>
    </section>
  );
}

export function Principles() {
  const { about } = useText();
  return <div className="principles-line">
    {about.steps.map((step, i) => <div key={step}><span>{"0" + (i + 1)}</span><p>{step}</p></div>)}
  </div>;
}

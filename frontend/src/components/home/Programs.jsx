import { useInfoDialog } from "../InfoDialog.jsx";
import { useText } from "../../i18n/index.js";
import ExternalLink from "../ExternalLink.jsx";

// 04 / 교육·상담 세 가지 진입점 (시안 #programs). 제공 범위·일정·비용은 확정 전이라 "기획 중"으로 표시한다.
// messages 의 programs.items 와 같은 순서다.
export const PROGRAM_FORMS = ["consultation", "organization", "research"];

export default function Programs() {
  const dialog = useInfoDialog();
  const { programs } = useText();

  return (
    <section className="programs light-section" id="programs" aria-labelledby="programs-title">
      <div className="wrap">
        <div className="section-kicker">
          <span>04 / LEARN &amp; CONNECT</span>
          <span>FROM QUESTIONS TO ACTION</span>
        </div>
        <div className="section-heading">
          <h2 id="programs-title">
            {programs.title[0]}
            <br />
            <span className="serif">{programs.title[1]}</span>
          </h2>
          <p>
            {programs.lead}
            <br />
            {programs.status}
          </p>
        </div>
        <div className="program-list">
          {programs.items.map(([title, text, label], i) => (
            <article key={PROGRAM_FORMS[i]}>
              <span className="program-number">{"0" + (i + 1)}</span>
              <div>
                <span className="outline-tag">{programs.tag}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
              <button
                type="button"
                className="round-button"
                aria-label={label}
                onClick={() => dialog.open(PROGRAM_FORMS[i])}
              >
                →
              </button>
            </article>
          ))}
        </div>
        <div className="link-row">
          <a className="text-link academy-link" href="#pages/programs">{programs.more} <span aria-hidden="true">→</span></a>
          <ExternalLink className="text-link academy-link" href="https://lgt.academy/">{programs.academy}</ExternalLink>
        </div>
      </div>
    </section>
  );
}

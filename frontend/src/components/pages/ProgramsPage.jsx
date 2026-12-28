import { useText } from "../../i18n/index.js";
import { publicSite } from "../../site/publicSite.js";
import ExternalLink from "../ExternalLink.jsx";
import { useInfoDialog } from "../InfoDialog.jsx";
import { PROGRAM_FORMS } from "../home/Programs.jsx";

// 서비스 소개. 진행 순서는 접수 API의 처리 상태(신규 → 검토 → 일정 제안 → 확정)와 같다.
export default function ProgramsPage() {
  const dialog = useInfoDialog();
  const { programs, pages: { programs: page }, common } = useText();
  return <>
    {publicSite && <p className="page-callout" role="note">{page.closed}</p>}
    <ul className="page-cards page-cards--programs">
      {programs.items.map(([title, text, label], i) => <li key={PROGRAM_FORMS[i]}>
        <span className="pending-tag">{programs.tag}</span>
        <h2>{title}</h2>
        <p>{text}</p>
        <dl>
          <dt>{page.who}</dt><dd>{page.details[i][0]}</dd>
          <dt>{page.request}</dt><dd>{page.details[i][1]}</dd>
        </dl>
        <button type="button" className="button button--primary" aria-label={publicSite ? title + " · " + page.buttonClosed : undefined}
          onClick={() => dialog.open(PROGRAM_FORMS[i])}>{publicSite ? page.buttonClosed : label}</button>
      </li>)}
    </ul>
    <section className="page-section">
      <h2>{page.process}</h2>
      <ol className="page-steps">
        {page.steps.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}
      </ol>
    </section>
    <section className="page-section">
      <h2>{page.undecided}</h2>
      <div>
        <p>{programs.status}</p>
        <ul className="pending-list">
          {page.undecidedItems.map(item => <li key={item}>{item}<span className="pending-tag">{common.pending}</span></li>)}
        </ul>
        <ExternalLink className="page-link" href="https://lgt.academy/">{programs.academy}</ExternalLink>
      </div>
    </section>
  </>;
}

import { useState } from "react";
import { useText } from "../../i18n/index.js";
import { HEADQUARTERS, HEADQUARTERS_CONTACT } from "../../data/sources.js";
import ExternalLink from "../ExternalLink.jsx";
import { useInfoDialog } from "../InfoDialog.jsx";
import IntakeForm from "../IntakeForm.jsx";

// 문의하기. 접수 폼과 검증은 대화상자에서 쓰는 IntakeForm 을 그대로 사용한다.
export default function ContactPage() {
  const dialog = useInfoDialog();
  const { nav, footer, intake, pages: { contact: page } } = useText();
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  return <div className="contact-layout">
    <section className="panel" aria-labelledby="contact-form-title">
      <h2 id="contact-form-title">{page.form}</h2>
      <IntakeForm key={round} kind="inquiries" type="general" busy={busy} onBusy={setBusy} close={() => setRound(n => n + 1)} />
    </section>
    <aside className="contact-options" aria-labelledby="contact-other-title">
      <h2 id="contact-other-title">{page.other}</h2>
      <p>{page.consultation}</p>
      <button type="button" className="button button--outline" onClick={() => dialog.open("consultation")}>{nav.consultation}</button>
      <p>{page.headquarters}</p>
      <ExternalLink className="page-link" href={HEADQUARTERS_CONTACT}>{intake.headquarters}</ExternalLink>
      <dl className="fact-list">
        {HEADQUARTERS.emails.map((email, i) => <div key={email}><dt>{page.emails[i]}</dt><dd><a href={"mailto:" + email}>{email}</a></dd></div>)}
      </dl>
      <p>{page.emailsNote}</p>
      <p>{page.faq}</p>
      <a className="page-link" href="#faq">{footer.faq} <span aria-hidden="true">→</span></a>
    </aside>
  </div>;
}

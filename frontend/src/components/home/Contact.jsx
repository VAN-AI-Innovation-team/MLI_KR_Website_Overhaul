import { useInfoDialog } from "../InfoDialog.jsx";
import { useText } from "../../i18n/index.js";
import { HEADQUARTERS_CONTACT } from "../../data/sources.js";
import { publicSite } from "../../site/publicSite.js";
import ExternalLink from "../ExternalLink.jsx";

export default function Contact() {
  const dialog = useInfoDialog();
  const { contact } = useText();

  return (
    <section className="contact dark-section" id="contact" aria-labelledby="contact-title">
      <div className="wrap">
        <div className="section-kicker">
          <span>06 / START A CONVERSATION</span>
          <span>{contact.aside}</span>
        </div>
        <div className="contact-content">
          <h2 id="contact-title">
            {contact.title[0]}
            <br />
            <span className="serif">{contact.title[1]}</span>
          </h2>
          <div>
            <p>{publicSite ? contact.textClosed : contact.text}</p>
            <button type="button" className="primary-button" onClick={() => dialog.open("inquiry")}>
              {publicSite ? contact.buttonClosed : contact.button} <span aria-hidden="true">→</span>
            </button>
            <ExternalLink className="text-link" href={HEADQUARTERS_CONTACT}>{contact.headquarters}</ExternalLink>
          </div>
        </div>
      </div>
    </section>
  );
}

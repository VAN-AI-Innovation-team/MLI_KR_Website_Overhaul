import { copy } from "../../../../backend/demo/guide-copy.js";
import { useInfoDialog } from "../InfoDialog.jsx";
import { useText } from "../../i18n/index.js";
import Intro from "./Intro.jsx";

export default function Guide({ language, autoPlay }) {
  const { nav, notice, footer } = useText();
  const dialog = useInfoDialog();
  return (
    <section className="guide-hero" id="chat" aria-labelledby="guide-heading" lang={language}>
      <Intro language={language} autoPlay={autoPlay} />
      <div className="container guide-inner">
        <p className="guide-status">{notice.ai}</p>
        <h1 id="guide-heading" tabIndex="-1">{language === "ko" ? "어떤 선택 앞에 서 있나요?" : copy[language].heading}</h1>
        <p className="guide-lead">{copy[language].lead}</p>
        <div className="guide-controls">
          <button type="button" className="button button--primary" onClick={() => dialog.open("consultation")}>{nav.consultation}</button>
          <a className="button button--outline" href="#materials">{footer.library}</a>
          <a className="button button--outline" href="#faq">FAQ</a>
        </div>
      </div>
    </section>
  );
}

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { copy } from "../../../backend/demo/guide-copy.js";
import { useSite } from "./SiteProvider.jsx";
import { TextLanguage, useText } from "../i18n/index.js";
import { publicSite } from "./publicSite.js";
import ExternalLink from "../components/ExternalLink.jsx";
import Page from "../components/pages/Page.jsx";
import { NOT_FOUND, boardTypes, isId } from "./routes.js";
import { useData } from "./api.js";
import { Loaded, Pager } from "./ui.jsx";
import { Board, Mine } from "./Board.jsx";
import { useInfoDialog } from "../components/InfoDialog.jsx";

const Admin = lazy(() => import("./Admin.jsx"));

function Library({ faq }) {
  const { language, revision } = useSite();
  const words = copy[language];
  const { library, notice } = useText();
  const guide = publicSite ? notice.guide : words.pages.guide;
  const entries = publicSite ? [notice.publicFaq, notice.publicFaqIntake, ...words.faq] : words.faq;
  const [offset, setOffset] = useState(0);
  const resources = useData(faq ? null : "/api/knowledge?locale=" + language + "&limit=10&offset=" + offset, revision);
  const info = useInfoDialog();
  if (faq) return <section className="panel" lang={language}>
    {entries.map(([question, answer]) => <details key={question} className="faq-entry" open={publicSite && question === notice.publicFaq[0]}>
      <summary>{question}</summary><p>{answer}</p>
    </details>)}
    <div className="actions"><button className="solid" onClick={() => info.open("consultation")}>{words.pages.consultation}</button>
      <a href="#materials">{words.pages.theory}</a><a href="#chat">{guide}</a></div>
  </section>;
  return <Loaded query={resources}>{data => <div className="stack">
    {data.items.map(source => <article className="panel" key={source.id} lang={source.locale}>
      <h2>{source.title}</h2><p className="prose">{source.quote}</p>
      <p className="quiet">{source.publisher} · {source.sourceLocator} · {source.locale}</p>
      {source.locale !== language && <p className="quiet" lang={language}>{notice.koreanSource}</p>}
      {source.sourceUrl?.startsWith("https://") && <span lang={language}><ExternalLink className="text-action" href={source.sourceUrl}>{library.open}</ExternalLink></span>}
    </article>)}
    {!data.items.length && <p className="panel">{words.empty}</p>}
    <Pager data={data} offset={offset} onChange={setOffset} />
    <div className="actions"><a href="#chat">{guide}</a><a href="#faq">FAQ</a></div>
  </div>}</Loaded>;
}

function NotFound() {
  const { notFound, nav, boards } = useText();
  const { language } = useSite();
  return <section className="panel">
    <p>{notFound.lead}</p>
    <div className="actions">
      <a className="solid" href="#home">{notFound.home}</a>
      <a href="#pages/about">{nav.about}</a><a href="#materials">{copy[language].pages.theory}</a>
      <a href="#faq">{copy[language].pages.faq}</a><a href="#notices">{boards.notices}</a><a href="#pages/contact">{nav.contact}</a>
    </div>
  </section>;
}

export default function Workspace({ hash }) {
  const [section, sub, id] = hash.split("/");
  const { language } = useSite();
  const text = useText();
  const board = Object.hasOwn(boardTypes, section);
  const titles = { admin: "운영 관리", mine: text.mine.title, faq: copy[language].pages.faq, materials: copy[language].pages.theory, [NOT_FOUND]: text.notFound.title };
  const title = board ? text.boards[section] : section === "pages" ? text.pages[sub].title : titles[section];
  const heading = useRef(null);
  useEffect(() => {
    document.title = title + " · " + text.site;
    if (!document.querySelector("dialog[open]")) heading.current?.focus({ preventScroll: true });
  }, [hash, title, text.site]);
  return <section className="workspace site-ui">
    <div className="container">
      <div className="section-top">
        <p className="kicker">MLI KOREA &nbsp; / &nbsp; {board ? "NEWSROOM" : section === "admin" ? "ADMIN" : section === "mine" ? "MY MLI" : section === NOT_FOUND ? "404" : section === "pages" ? sub.toUpperCase() : "GUIDE"}</p>
        <a className="text-action" href="#home">{text.common.home}</a>
      </div>
      <h1 ref={heading} tabIndex="-1" lang={section === "admin" ? "ko" : undefined}>{title}</h1>
      {board && <Board key={section} tab={section} commentId={isId(id) ? id : ""} postId={isId(sub) ? sub : ""} />}
      {section === "mine" && <Mine tab={sub} />}
      {section === NOT_FOUND && <NotFound />}
      {section === "pages" && <Page name={sub} />}
      {section === "admin" && <TextLanguage value="ko"><div lang="ko">
        <Suspense fallback={<p role="status">불러오는 중…</p>}>
          <Admin tab={sub} filter={id} id={isId(id) ? id : ""} />
        </Suspense>
      </div></TextLanguage>}
      {(section === "faq" || section === "materials") && <Library key={language} faq={section === "faq"} />}
    </div>
  </section>;
}

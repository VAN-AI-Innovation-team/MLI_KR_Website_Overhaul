import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { copy } from "../../../backend/demo/guide-copy.js";
import { useSite } from "./SiteProvider.jsx";
import { boardTypes, boardLabels, isId } from "./routes.js";
import { useData } from "./api.js";
import { Loaded, Pager } from "./ui.jsx";
import { Board, Mine } from "./Board.jsx";
import { useInfoDialog } from "../components/InfoDialog.jsx";

const Admin = lazy(() => import("./Admin.jsx"));

function Library({ faq }) {
  const { language, revision } = useSite();
  const words = copy[language];
  const [offset, setOffset] = useState(0);
  const resources = useData(faq ? null : "/api/knowledge?locale=" + language + "&limit=10&offset=" + offset, revision);
  const info = useInfoDialog();
  if (faq) return <section className="panel" lang={language}>
    {words.faq.map(([question, answer]) => <details key={question} className="faq-entry">
      <summary>{question}</summary><p>{answer}</p>
    </details>)}
    <div className="actions"><button className="solid" onClick={() => info.open("consultation")}>{words.pages.consultation}</button>
      <a href="#materials">{words.pages.theory}</a><a href="#chat">{words.pages.guide}</a></div>
  </section>;
  return <Loaded query={resources}>{data => <div className="stack">
    {data.items.map(source => <article className="panel" key={source.id} lang={source.locale}>
      <h2>{source.title}</h2><p className="prose">{source.quote}</p>
      <p className="quiet">{source.publisher} · {source.sourceLocator} · {source.locale}</p>
      {source.sourceUrl?.startsWith("https://") && <a className="text-action" href={source.sourceUrl} target="_blank" rel="noopener noreferrer">외부 원문 열기 ↗</a>}
    </article>)}
    {!data.items.length && <p className="panel">{words.empty}</p>}
    <Pager data={data} offset={offset} onChange={setOffset} />
    <div className="actions"><a href="#chat">{words.pages.guide}</a><a href="#faq">FAQ</a></div>
  </div>}</Loaded>;
}

export default function Workspace({ hash }) {
  const [section, sub, id] = hash.split("/");
  const { language } = useSite();
  const board = Object.hasOwn(boardTypes, section);
  const titles = { admin: "운영 관리", mine: "내 활동", faq: copy[language].pages.faq, materials: copy[language].pages.theory };
  const title = board ? boardLabels[section] : titles[section];
  const heading = useRef(null);
  useEffect(() => {
    document.title = title + " · MLI 한국지부";
    if (!document.querySelector("dialog[open]")) heading.current?.focus({ preventScroll: true });
    return () => { document.title = "MLI 한국지부"; };
  }, [hash, title]);
  return <section className="workspace site-ui">
    <div className="container">
      <div className="section-top">
        <p className="kicker">MLI KOREA &nbsp; / &nbsp; {board ? "NEWSROOM" : section === "admin" ? "ADMIN" : section === "mine" ? "MY MLI" : "GUIDE"}</p>
        <a className="text-action" href="#home">← 홈으로</a>
      </div>
      <h1 ref={heading} tabIndex="-1">{title}</h1>
      {board && <Board key={section} tab={section} commentId={isId(id) ? id : ""} postId={isId(sub) ? sub : ""} />}
      {section === "mine" && <Mine tab={sub} />}
      {section === "admin" && <Suspense fallback={<p role="status">불러오는 중…</p>}>
        <Admin tab={sub} filter={id} id={isId(id) ? id : ""} />
      </Suspense>}
      {(section === "faq" || section === "materials") && <Library key={language} faq={section === "faq"} />}
    </div>
  </section>;
}

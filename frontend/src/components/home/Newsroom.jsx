import { useEffect, useState } from "react";
import { api } from "../../site/api.js";
import { boardTypes } from "../../site/routes.js";
import { useText } from "../../i18n/index.js";

const BOARDS = [
  { key: "notices", label: "NOTICES" },
  { key: "press", label: "PRESS RELEASES" },
  { key: "community", label: "COMMUNITY" },
  { key: "coverage", label: "MEDIA COVERAGE" },
  { key: "insights", label: "INSIGHTS" },
  { key: "research", label: "RESEARCH" },
];

function BoardPreview({ board, language, revision }) {
  const { boards, newsroom } = useText();
  const [item, setItem] = useState();
  const [failed, setFailed] = useState(false);
  const type = boardTypes[board.key];
  useEffect(() => {
    const controller = new AbortController();
    async function load(event) {
      if (event && !event.persisted) return;
      const query = new URLSearchParams({ boardType: type, locale: language, limit: "1" });
      try {
        const { items } = await api("/api/posts?" + query, { signal: controller.signal });
        setItem(items[0] ?? null);
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    load();
    window.addEventListener("pageshow", load);
    return () => {
      controller.abort();
      window.removeEventListener("pageshow", load);
    };
  }, [type, language, revision]);

  const preview = failed ? newsroom.failed : item === undefined ? newsroom.checking
    : item ? (item.isFallback ? newsroom.original + " · " : "") + item.title : newsroom.empty;
  return (
    <a className="board-entry" href={"#" + board.key}>
      <span className="board-label">{board.label}</span>
      <span className="board-title">{boards[board.key]} <span aria-hidden="true">→</span></span>
      <p>{newsroom.descriptions[board.key]}</p>
      <span className="board-status" lang={item?.locale}>{preview}</span>
    </a>
  );
}

export default function Newsroom({ language, revision }) {
  const { newsroom } = useText();
  return (
    <section className="newsroom light-section" id="newsroom" aria-labelledby="news-title">
      <div className="wrap">
        <div className="section-kicker">
          <span>05 / NEWSROOM &amp; COMMUNITY</span>
          <span>{newsroom.aside}</span>
        </div>
        <div className="news-heading">
          <h2 id="news-title">
            {newsroom.title[0]}
            <br />
            <span className="serif">{newsroom.title[1]}</span>
          </h2>
          <p>{newsroom.text}</p>
        </div>
        <div className="board-grid">
          {BOARDS.map((board) => (
            <BoardPreview key={board.key} board={board} language={language} revision={revision} />
          ))}
        </div>
      </div>
    </section>
  );
}

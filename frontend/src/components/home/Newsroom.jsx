import { useEffect, useState } from "react";

const BOARDS = [
  {
    href: "#notices",
    label: "NOTICES",
    title: "공지사항",
    text: "운영 안내와 행사·모집 공지",
    type: "notice",
  },
  {
    href: "#press",
    label: "PRESS RELEASES",
    title: "보도자료",
    text: "연구소가 배포하는 공식 발표",
    type: "press",
  },
  {
    href: "#community",
    label: "COMMUNITY",
    title: "자유게시판",
    text: "질문과 경험을 나누는 공간",
    type: "community",
  },
  { href: "#coverage", label: "MEDIA COVERAGE", title: "언론보도", text: "외부 매체 기사와 원문", type: "coverage" },
  { href: "#insights", label: "INSIGHTS", title: "인사이트", text: "리더십 해설과 칼럼", type: "insight" },
  { href: "#research", label: "RESEARCH", title: "연구자료", text: "논문과 연구 발표 자료", type: "research" },
];

function BoardPreview({ board, language, revision }) {
  const [preview, setPreview] = useState("공개 글을 확인하고 있습니다.");
  useEffect(() => {
    const controller = new AbortController();
    async function load(event) {
      if (event && !event.persisted) return;
      const query = new URLSearchParams({ boardType: board.type, locale: language, limit: "1" });
      try {
        const response = await fetch("/api/posts?" + query, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error();
        const { items } = await response.json();
        const item = items[0];
        setPreview(item ? (item.isFallback ? "원문 · " : "") + item.title : "아직 공개된 글이 없습니다.");
      } catch {
        if (!controller.signal.aborted) setPreview("목록에서 다시 확인해 주세요.");
      }
    }
    load();
    window.addEventListener("pageshow", load);
    return () => {
      controller.abort();
      window.removeEventListener("pageshow", load);
    };
  }, [board.type, language, revision]);

  return (
    <a className="board-entry" href={board.href}>
      <span className="board-label">{board.label}</span>
      <span className="board-title">{board.title} <span aria-hidden="true">↗</span></span>
      <p>{board.text}</p>
      <span className="board-status">{preview}</span>
    </a>
  );
}

export default function Newsroom({ language, revision }) {
  return (
    <section className="newsroom light-section" id="newsroom" aria-labelledby="news-title">
      <div className="wrap">
        <div className="section-kicker">
          <span>05 / NEWSROOM &amp; COMMUNITY</span>
          <span>읽고, 나누고, 연결하다</span>
        </div>
        <div className="news-heading">
          <h2 id="news-title">
            연구소의 소식,
            <br />
            <span className="serif">그리고 우리의 대화.</span>
          </h2>
          <p>
            공식 발표와 회원의 이야기를
            <br />
            각각의 공간에서 만나보세요.
          </p>
        </div>
        <div className="board-grid">
          {BOARDS.map((board) => (
            <BoardPreview key={board.type} board={board} language={language} revision={revision} />
          ))}
        </div>
      </div>
    </section>
  );
}

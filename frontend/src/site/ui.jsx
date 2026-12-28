import { useEffect, useRef, useState } from "react";
import { LANGUAGES } from "../i18n/languages.js";

export const labels = {
  community: "자유게시판", notice: "공지사항", press: "보도자료", insight: "인사이트", research: "연구",
  page: "안내", coverage: "언론 보도", draft: "초안", review: "검수 대기", published: "공개", hidden: "숨김",
  deleted: "삭제", archived: "보관", approved: "승인", new: "신규 접수", reviewing: "검토 중", resolved: "처리 완료",
  dismissed: "기각", pending: "대기", processing: "처리 중", failed: "반영 실패", done: "반영 완료",
  needs_info: "추가 정보 요청", proposed: "일정 제안", confirmed: "일정 확정", completed: "처리 완료", cancelled: "취소",
};
export const when = (time, full = false) => time ? new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium", ...(full && { timeStyle: "short" }), timeZone: "Asia/Seoul",
}).format(new Date(time * 1000)) : "";

export function Badge({ value }) {
  return <span className="tag" data-status={value}>{labels[value] ?? value}</span>;
}

export function Languages() {
  return LANGUAGES.map(({ code, name }) => <option key={code} value={code}>{name}</option>);
}

export function ErrorLine({ error }) {
  return error ? <p className="problem" role="alert">{error}</p> : null;
}

export function Loaded({ query, children }) {
  if (query.error) return <div className="actions"><ErrorLine error={query.error} />
    <button type="button" onClick={query.reload}>다시 시도</button></div>;
  if (!query.data) return <p className="quiet" role="status">불러오는 중…</p>;
  return children(query.data);
}

export function Modal({ title, children, close, busy = false, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={ref} className={"site-ui sheet" + (wide ? " sheet-wide" : "")}
    aria-label={title} onCancel={event => { event.preventDefault(); if (!busy) close(); }}
    onClick={event => {
      if (event.target !== ref.current || busy) return;
      const box = ref.current.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
    }}>
    <div className="section-top"><span className="kicker">MLI KOREA</span>
      <button type="button" className="ghost" aria-label="닫기" disabled={busy} onClick={close}>✕</button></div>
    <h2>{title}</h2>{children}
  </dialog>;
}

export function Confirm({ label, onConfirm, disabled = false }) {
  const [check, setCheck] = useState(false);
  if (!check) return <button type="button" className="danger" disabled={disabled} onClick={() => setCheck(true)}>{label}</button>;
  return <span className="actions"><button type="button" className="danger" disabled={disabled}
    onClick={() => { setCheck(false); onConfirm(); }}>정말 {label}</button>
    <button type="button" onClick={() => setCheck(false)}>취소</button></span>;
}

export function Pager({ offset, onChange, data, limit = 10 }) {
  const hasNext = "nextOffset" in data ? data.nextOffset != null
    : "total" in data ? offset + limit < data.total : data.items.length >= limit;
  if (!offset && !hasNext) return null;
  return <div className="actions pages">
    <button type="button" disabled={!offset} onClick={() => onChange(Math.max(0, offset - limit))}>← 이전</button>
    <span>{Math.floor(offset / limit) + 1} 페이지</span>
    <button type="button" disabled={!hasNext} onClick={() => onChange(data.nextOffset ?? offset + limit)}>다음 →</button>
  </div>;
}

export function Tabs({ items, current, label, onChange }) {
  return <nav className="tabs" aria-label={label}>
    {Object.entries(items).map(([value, name]) => onChange
      ? <button key={value} type="button" aria-pressed={current === value} onClick={() => onChange(value)}>{name}</button>
      : <a key={value} href={"#" + value} aria-current={current === value ? "page" : undefined}>{name}</a>)}
  </nav>;
}

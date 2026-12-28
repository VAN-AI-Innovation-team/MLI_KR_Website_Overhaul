import { useEffect, useRef, useState } from "react";
import { LANGUAGES } from "../i18n/languages.js";
import { MESSAGES, fill, useText } from "../i18n/index.js";

// Management screens are Korean only and read these names directly.
export const labels = MESSAGES.ko.labels;
export const when = (time, full = false, language = "ko-KR") => time ? new Intl.DateTimeFormat(language, {
  dateStyle: "medium", ...(full && { timeStyle: "short" }), timeZone: "Asia/Seoul",
}).format(new Date(time * 1000)) : "";

export function Badge({ value }) {
  const { labels } = useText();
  return <span className="tag" data-status={value}>{labels[value] ?? value}</span>;
}

export function Languages() {
  return LANGUAGES.map(({ code, name }) => <option key={code} value={code}>{name}</option>);
}

export function ErrorLine({ error }) {
  return error ? <p className="problem" role="alert">{error}</p> : null;
}

export function Loaded({ query, children }) {
  const { common } = useText();
  if (query.error) return <div className="actions"><ErrorLine error={query.error} />
    <button type="button" onClick={query.reload}>{common.retry}</button></div>;
  if (!query.data) return <p className="quiet" role="status">{common.loading}</p>;
  return children(query.data);
}

export function Modal({ title, children, close, busy = false, wide = false }) {
  const ref = useRef(null);
  const { common } = useText();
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
      <button type="button" className="ghost" aria-label={common.close} disabled={busy} onClick={close}>✕</button></div>
    <h2>{title}</h2>{children}
  </dialog>;
}

export function Confirm({ onConfirm, label, disabled = false }) {
  const { common } = useText();
  const [check, setCheck] = useState(false);
  if (!check) return <button type="button" className="danger" disabled={disabled} onClick={() => setCheck(true)}>{label ?? common.remove}</button>;
  return <span className="actions"><button type="button" className="danger" disabled={disabled}
    onClick={() => { setCheck(false); onConfirm(); }}>{label ? "정말 " + label : common.reallyRemove}</button>
    <button type="button" onClick={() => setCheck(false)}>{common.cancel}</button></span>;
}

export function Pager({ offset, onChange, data, limit = 10 }) {
  const { common } = useText();
  const hasNext = "nextOffset" in data ? data.nextOffset != null
    : "total" in data ? offset + limit < data.total : data.items.length >= limit;
  if (!offset && !hasNext) return null;
  return <div className="actions pages">
    <button type="button" disabled={!offset} onClick={() => onChange(Math.max(0, offset - limit))}>{common.previous}</button>
    <span>{fill(common.page, { n: Math.floor(offset / limit) + 1 })}</span>
    <button type="button" disabled={!hasNext} onClick={() => onChange(data.nextOffset ?? offset + limit)}>{common.next}</button>
  </div>;
}

export function Tabs({ items, current, label, onChange }) {
  return <nav className="tabs" aria-label={label}>
    {Object.entries(items).map(([value, name]) => onChange
      ? <button key={value} type="button" aria-pressed={current === value} onClick={() => onChange(value)}>{name}</button>
      : <a key={value} href={"#" + value} aria-current={current === value ? "page" : undefined}>{name}</a>)}
  </nav>;
}

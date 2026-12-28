import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import IntakeForm from "./IntakeForm.jsx";
import ExternalLink from "./ExternalLink.jsx";
import { SOURCE_SITES } from "../data/sources.js";
import { useText } from "../i18n/index.js";

// 출처 안내와 접수 폼은 공통 대화상자에서 연다.
// 기본 HTML <dialog> 의 modal 과 Esc 닫기를 쓴다 (docs/design-system.md).
const InfoDialogContext = createContext({ open: () => {} });

export function useInfoDialog() {
  return useContext(InfoDialogContext);
}

const MARKS = {
  consultation: { kind: "consultations", type: "individual" },
  organization: { kind: "consultations", type: "organization" },
  inquiry: { kind: "inquiries", type: "general" },
  issue: { kind: "inquiries", type: "site_issue" },
  research: { kind: "inquiries", type: "research" },
  sources: {},
};

function Sources() {
  const { sources } = useText();
  return <div className="dialog-body">
    <ul>
      {SOURCE_SITES.map((url, i) => <li key={url}>
        <strong>{sources.names[i]}</strong><br />
        <ExternalLink href={url}>{new URL(url).hostname}</ExternalLink><br />
        {sources.items[i]}
      </li>)}
    </ul>
    <p>{sources.text}</p>
  </div>;
}

export function InfoDialogProvider({ children, initial }) {
  const dialogRef = useRef(null);
  const [key, setKey] = useState("sources");
  const [busy, setBusy] = useState(false);
  const text = useText();

  const open = useCallback((key) => {
    if (!Object.hasOwn(MARKS, key)) return;
    setKey(key);
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const close = useCallback(() => {
    if (!busy) dialogRef.current?.close();
  }, [busy]);
  useEffect(() => {
    if (initial) open(initial);
  }, [initial, open]);

  // 창 바깥(배경)을 누르면 닫는다
  const onBackdropClick = (event) => {
    const dialog = dialogRef.current;
    if (!dialog || event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    const outside =
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom;
    if (outside) close();
  };

  const value = useMemo(() => ({ open }), [open]);
  const content = MARKS[key];

  return (
    <InfoDialogContext.Provider value={value}>
      {children}
      <div className="home-sections">
        <dialog ref={dialogRef} aria-labelledby="dialog-title" onClick={onBackdropClick}
          onCancel={(event) => { if (busy) event.preventDefault(); }} onClose={() => setKey("sources")}>
          <div className="dialog-top">
            <span className="eyebrow">MLI KOREA</span>
            <button type="button" aria-label={text.common.close} disabled={busy} onClick={close}>
              ✕
            </button>
          </div>
          <h2 id="dialog-title">{text.intake.titles[key] ?? text.sources.title}</h2>
          {content.kind ? (
            <IntakeForm key={key} kind={content.kind} type={content.type} busy={busy} onBusy={setBusy} close={close} />
          ) : (
            <Sources />
          )}
        </dialog>
      </div>
    </InfoDialogContext.Provider>
  );
}

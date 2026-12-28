import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import IntakeForm from "./IntakeForm.jsx";

// 출처 안내와 접수 폼은 공통 대화상자에서 연다.
// 기본 HTML <dialog> 의 modal 과 Esc 닫기를 쓴다 (docs/design-system.md).
const InfoDialogContext = createContext({ open: () => {} });

export function useInfoDialog() {
  return useContext(InfoDialogContext);
}

const MARKS = {
  consultation: { title: "리더십 상담 신청", kind: "consultations", type: "individual" },
  organization: { title: "팀·조직 교육 상담", kind: "consultations", type: "organization" },
  inquiry: { title: "Contact 문의", kind: "inquiries", type: "general" },
  issue: { title: "사이트 오류 신고", kind: "inquiries", type: "site_issue" },
  research: { title: "연구·기관 협업 문의", kind: "inquiries", type: "research" },
  sources: {
    title: "원본 사이트와 자료의 역할",
    body: (
      <>
        <ul>
          <li>
            <strong>MLI 기관 원본</strong>
            <br />
            <a href="https://maxwellleadership.institute/" target="_blank" rel="noopener noreferrer">
              maxwellleadership.institute ↗
            </a>
            <br />
            기관 소개·연구·공식 문의의 기준 자료입니다.
          </li>
          <li>
            <strong>Kenneth-Maxwell Nance 개인 사이트</strong>
            <br />
            <a href="https://kenneth-maxwell-nance.com/" target="_blank" rel="noopener noreferrer">
              kenneth-maxwell-nance.com ↗
            </a>
            <br />
            인물·LGT·SULT·글의 원천입니다.
          </li>
          <li>
            <strong>LGT Academy</strong>
            <br />
            <a href="https://lgt.academy/" target="_blank" rel="noopener noreferrer">
              lgt.academy ↗
            </a>
            <br />
            기존 교육 안내를 확인할 수 있습니다.
          </li>
        </ul>
        <p>
          기획안은 이 자료들을 한국어로 통합하는 새 사이트를 제안합니다. 원본의 전체 주장이나 댓글을 그대로 복제하지
          않습니다.
        </p>
      </>
    ),
  },
};

export function InfoDialogProvider({ children, initial }) {
  const dialogRef = useRef(null);
  const [key, setKey] = useState("sources");
  const [busy, setBusy] = useState(false);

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
            <button type="button" aria-label="닫기" disabled={busy} onClick={close}>
              ✕
            </button>
          </div>
          <h2 id="dialog-title">{content.title}</h2>
          {content.kind ? (
            <IntakeForm key={key} kind={content.kind} type={content.type} busy={busy} onBusy={setBusy} close={close} />
          ) : (
            <div className="dialog-body">{content.body}</div>
          )}
        </dialog>
      </div>
    </InfoDialogContext.Provider>
  );
}

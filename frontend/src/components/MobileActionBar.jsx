import { CHAT, CONSULTATION } from "../data/navigation.js";
import { useInfoDialog } from "./InfoDialog.jsx";

// 모바일 하단 고정 두 동작: AI 질문 / 상담 신청 (기획 5-1). 넓은 화면에서는 CSS로 숨긴다.
export default function MobileActionBar() {
  const dialog = useInfoDialog();

  return (
    <div className="mobile-action-bar">
      <a className="button button--outline" href={CHAT.href}>
        {CHAT.label}
      </a>
      <button type="button" className="button button--primary" onClick={() => dialog.open("consultation")}>
        {CONSULTATION.label}
      </button>
    </div>
  );
}

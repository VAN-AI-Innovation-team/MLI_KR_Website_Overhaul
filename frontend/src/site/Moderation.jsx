import { useState } from "react";
import { useSite } from "./SiteProvider.jsx";
import { useTask, write } from "./api.js";
import { Confirm, ErrorLine } from "./ui.jsx";

export default function Moderation({ type, item }) {
  const { admin, can, refresh } = useSite();
  const [reason, setReason] = useState("");
  const task = useTask();
  if (!can("moderation:write") || item.status === "deleted") return null;
  function apply(action) {
    task.run(async () => {
      if (!reason.trim()) throw new Error("처리 사유를 입력해 주세요.");
      const result = await write(admin, "/api/admin/moderation", {
        targetType: type, targetId: item.id, action, reason, version: item.version,
      }, "POST", crypto.randomUUID());
      setReason("");
      refresh("운영 조치를 저장했습니다.", result);
    });
  }
  return <details><summary>숨김·복원 및 삭제</summary>
    <label>처리 사유 (작성자에게 공개)<input value={reason} maxLength="1000" onChange={e => setReason(e.target.value)} /></label>
    <div className="actions">
      {item.status === "hidden" ? <button disabled={task.busy} onClick={() => apply("restore")}>복원</button>
        : <button disabled={task.busy} onClick={() => apply("hide")}>숨김 처리</button>}
      <Confirm label="삭제" disabled={task.busy} onConfirm={() => apply("delete")} />
    </div><ErrorLine error={task.error} />
  </details>;
}

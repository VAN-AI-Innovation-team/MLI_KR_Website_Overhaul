import { useState } from "react";
import { useData, useTask, write } from "./api.js";
import { Gate, useSite } from "./SiteProvider.jsx";
import { Badge, ErrorLine, Loaded, Pager, Tabs, labels, when } from "./ui.jsx";
import { go } from "./routes.js";
import Inbox, { Dashboard } from "./Inbox.jsx";
import { Editorial, ModerationList } from "./Editorial.jsx";
import { Knowledge, Routes } from "./Knowledge.jsx";

const events = {
  "post.schedule": "발행 예약", "post.unschedule": "발행 예약 취소",
  "post.scheduled_publish": "예약한 게시물 공개", "post.schedule_blocked": "발행 권한 또는 원문 승인 확인 필요",
  "intake.demo_seeded": "신청 등록", "intake.submitted": "신규 신청 접수", "intake.viewed": "신청 상세 조회",
  "intake.updated": "처리 정보 변경", "post.created": "게시글 작성", "post.updated": "게시글 수정",
  "post.deleted": "작성자 삭제", "post.approve": "번역 승인", "post.publish": "공개 발행",
  "post.archive": "보관", "post.unarchive": "초안 복원", "comment.created": "댓글 작성",
  "comment.updated": "댓글 수정", "comment.deleted": "댓글 삭제", "report.created": "신고 접수",
  "report.updated": "신고 처리", "moderation.hide": "숨김", "moderation.restore": "복원", "moderation.delete": "운영자 삭제",
};

function Records({ tab }) {
  const { admin, revision, refresh } = useSite();
  const task = useTask();
  const [offset, setOffset] = useState(0);
  const jobs = tab === "publications";
  const list = useData("/api/admin/" + tab + "?limit=20&offset=" + offset, revision);
  function retry() {
    task.run(async () => {
      const result = await write(admin, "/api/admin/publications/retry", { limit: 50 });
      refresh(result.synchronized ? "공개 반영을 완료했습니다." : "남은 반영 작업 " + result.pending + "건");
    });
  }
  return <div className="panel list">
    {jobs && <div className="actions"><button disabled={task.busy} onClick={retry}>대기 중인 반영 다시 시도</button><ErrorLine error={task.error} /></div>}
    <Loaded query={list}>{data => <>
      {data.items.map((row, index) => <div className="list-row" key={row.id ?? index}>
        {jobs ? <><div className="meta"><Badge value={row.status} /> {when(row.updatedAt, true)} · {row.attempts}회 시도</div>
          <strong>{({ post: "게시글", comment: "댓글", knowledge: "자료" })[row.targetType]} {row.targetId.slice(0, 8)} · v{row.targetVersion}
            {row.operation === "sync" ? " 동기화" : " 공개본 제거"}</strong></> :
          <><strong>{events[row.action] ?? row.action}</strong><p className="quiet">{when(row.createdAt, true)}
            {row.targetId && " · " + row.targetId.slice(0, 8)}
            {row.nextState && row.previousState !== row.nextState && " · " + (labels[row.previousState] ?? "시작") + " → " + (labels[row.nextState] ?? row.nextState)}
          </p></>}
      </div>)}
      {!data.items.length && <p className="empty">표시할 기록이 없습니다.</p>}
      <Pager data={data} offset={offset} onChange={setOffset} limit={20} />
    </>}</Loaded>
  </div>;
}

const menus = [
  ["dashboard", "대시보드", "consultations:read"],
  ["consultations", "상담 신청함", "consultations:read"], ["inquiries", "문의함", "consultations:read"],
  ["notices", "공지사항", "content:write"], ["press", "보도자료", "content:write"],
  ["community", "자유게시판", "moderation:write"],
  ["posts", "콘텐츠 관리", "content:write", "moderation:write"],
  ["reports", "신고", "moderation:write"], ["comments", "댓글", "moderation:write"],
  ["knowledge", "AI 자료 검수", "content:write"], ["routes", "가이드 경로", "content:publish"],
  ["publications", "발행 상태", "content:publish", "moderation:write"],
  ["audit-events", "접수 이력", "audit:read"], ["editorial-audit-events", "콘텐츠 이력", "audit:read"],
];

export default function Admin({ tab, id, filter }) {
  const { admin, can, member, openAccount } = useSite();
  if (!admin) return <Gate adminOnly />;
  const items = Object.fromEntries(menus.filter(([, , ...permissions]) => permissions.some(can))
    .map(([key, title]) => ["admin/" + key, title]));
  const active = Object.hasOwn(items, "admin/" + tab) ? "admin/" + tab : Object.keys(items)[0];
  if (!active) return <p>이 계정으로 열 수 있는 관리 메뉴가 없습니다.</p>;
  const page = active.split("/")[1];
  return <>
    <div className="tool-row account-row"><span>{member.user.nickname} · 관리자</span>
      <button onClick={openAccount}>내 계정</button></div>
    <div className="admin-nav"><Tabs items={items} current={active} label="관리 메뉴" /></div>
    <label className="mobile-admin-nav">관리 메뉴<select value={active} onChange={event => go(event.target.value)}>
      {Object.entries(items).map(([value,title]) => <option value={value} key={value}>{title}</option>)}
    </select></label>
    <h2 className="panel-title">{items[active]}</h2>
    {page === "dashboard" && <Dashboard />}
    {["consultations", "inquiries"].includes(page) && <Inbox key={page} kind={page} filter={filter} id={id} />}
    {["posts","notices","press","community"].includes(page) && <Editorial key={page} id={id} page={page} />}
    {["comments", "reports"].includes(page) && <ModerationList key={page} comments={page === "comments"} />}
    {page === "knowledge" && <Knowledge id={id} />}
    {page === "routes" && <Routes />}
    {["publications", "audit-events", "editorial-audit-events"].includes(page) && <Records key={page} tab={page} />}
  </>;
}

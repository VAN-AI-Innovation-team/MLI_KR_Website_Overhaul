import { useState } from "react";
import { useData, useTask, write } from "./api.js";
import { useSite } from "./SiteProvider.jsx";
import { Badge, Confirm, ErrorLine, Loaded, Pager, labels, when } from "./ui.jsx";
import { Composer } from "./Board.jsx";
import { go, boardFor, boardTypes } from "./routes.js";

import Moderation from "./Moderation.jsx";

function Review({ item }) {
  const { admin, can, revision, refresh } = useSite();
  const task = useTask();
  const [lang, setLang] = useState(item.originalLanguage);
  const [edit, setEdit] = useState(false);
  const path = "/api/admin/posts/" + item.id;
  const history = useData(path + "/revisions", revision);
  const current = item.translations.find(entry => entry.locale === lang) ?? item.translations[0];
  const writable = can("content:write") && ["draft", "review", "published"].includes(item.status);
  const publishable = item.status === "review" &&
    item.translations.some(t => t.locale === item.originalLanguage && t.status === "approved");
  function act(action, message, extra = {}) {
    task.run(async () => {
      const result = await write(admin, path + "/" + action, {
        version: item.version, ...extra, ...(action === "approve" && { locale: current.locale }),
      });
      refresh(message, result);
    });
  }
  function restore(r) {
    task.run(async () => {
      const { locale, title, summary, body, metaTitle, metaDescription } = r;
      const result = await write(admin, path, { locale, title, summary, body, metaTitle, metaDescription,
        status: "draft", version: item.version }, "PATCH");
      setLang(locale);
      refresh("이전 내용을 초안으로 복원했습니다. 승인 후 다시 발행할 수 있습니다.", result);
    });
  }
  if (!current) return <article className="panel"><Badge value={item.status} /><p>내용이 없는 게시글입니다.</p></article>;
  return <article className="panel">
    <div className="section-top">
      <div className="meta"><Badge value={item.status} />{labels[item.boardType]} · v{item.version}</div>
      <select aria-label="검수 언어" value={current.locale} onChange={e => setLang(e.target.value)}>
        {item.translations.map(t => <option value={t.locale} key={t.locale}>{t.locale} · {labels[t.status] ?? t.status}</option>)}
      </select>
    </div>
    <h2>{current.title}</h2>
    {current.summary && <p className="quiet">{current.summary}</p>}
    <p className="prose" lang={current.locale}>{current.body}</p>
    <div className="actions">
      {can("content:publish") && ["draft", "review"].includes(item.status) && <>
        <button disabled={task.busy || current.status === "approved"} onClick={() => act("approve", "해당 언어의 검수를 승인했습니다.")}>
          {current.status === "approved" ? "승인 완료" : "이 언어 승인"}
        </button>
        <button className="solid" disabled={task.busy || !publishable} onClick={() => act("publish", "게시글을 공개했습니다.")}>공개 발행</button>
      </>}
      {item.status === "published" && <a className="solid" href={"#" + boardFor(item.boardType) + "/" + item.id}>공개 글 보기</a>}
      {writable && <button onClick={() => setEdit(true)} disabled={task.busy}>내용·번역 수정</button>}
      {writable && <button disabled={task.busy} onClick={() => act("archive", "보관했습니다.")}>보관</button>}
      {can("content:write") && item.status === "archived" && <button disabled={task.busy}
        onClick={() => act("unarchive", "초안으로 되돌렸습니다.")}>초안으로 되돌리기</button>}
    </div>
    {item.status === "review" && !publishable && <p className="quiet">원문을 승인하면 공개 발행할 수 있습니다.</p>}
    {can("content:publish") && publishable && (item.scheduledAt ?
      <div className="actions"><span>예약 발행 · {when(item.scheduledAt,true)} (한국시간)</span>
        <button disabled={task.busy} onClick={() => act("unschedule","발행 예약을 취소했습니다.")}>예약 취소</button>
      </div> :
      <details><summary>예약 발행</summary>
        <form className="fields" onSubmit={event => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get("scheduledAt");
          act("schedule", "발행을 예약했습니다.", { scheduledAt: Date.parse(value + "+09:00") / 1000 });
        }}>
          <label>발행 일시 (한국시간)<input required type="datetime-local" name="scheduledAt" /></label>
          <p className="quiet">서버가 1분 간격으로 확인합니다. 수정하거나 숨기면 예약이 취소됩니다.</p>
          <button disabled={task.busy}>발행 예약하기</button>
        </form>
      </details>)}
    <ErrorLine error={task.error} />
    <Moderation type="post" item={item} />
    <details><summary>수정 이력</summary><Loaded query={history}>{data => <>
      {!data.items.length && <p className="quiet">수정 이력이 없습니다.</p>}
      {data.items.map(r => <div className="list-row" key={r.id ?? r.locale + r.version}>
        <span className="quiet">{r.locale} · v{r.version} · {when(r.createdAt, true)}</span>
        <strong>{r.title}</strong><p className="prose">{r.body}</p>
        {writable && <Confirm label="이 버전을 초안으로 복원" onConfirm={() => restore(r)} disabled={task.busy} />}
      </div>)}
    </>}</Loaded></details>
    {edit && <Composer item={item} official locale={current.locale} close={() => setEdit(false)} />}
  </article>;
}

export function Editorial({ id, page }) {
  const { can, revision, refresh } = useSite();
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [create, setCreate] = useState(false);
  const [filters, setFilters] = useState({});
  const board = boardTypes[page];
  const base = "admin/" + page;
  const list = useData("/api/admin/posts?" + new URLSearchParams({ ...filters, limit: 10, offset,
    ...(status && { status }), ...(board && { boardType: board }) }), revision);
  const selected = id || list.data?.items[0]?.id;
  const detail = useData(selected ? "/api/admin/posts/" + selected : null, revision);
  function clearSelection() { if (id) go(base); }
  return <>
    <div className="tool-row">
      <div className="actions">
        <select aria-label="발행 상태" value={status} onChange={e => { setStatus(e.target.value); setOffset(0); clearSelection(); }}>
          <option value="">모든 상태</option>
          {["draft", "review", "published", "archived", "hidden", "deleted"].map(s => <option key={s} value={s}>{labels[s]}</option>)}
        </select>
        <button onClick={() => refresh()}>새로고침</button>
      </div>
      {can("content:write") && page !== "community" && <button className="solid" onClick={() => setCreate(true)}>공식 콘텐츠 작성</button>}
    </div>
    <form className="case-filters" onSubmit={event => {
      event.preventDefault();
      setFilters(Object.fromEntries([...new FormData(event.currentTarget)].filter(([,v]) => v.trim())));
      setOffset(0); clearSelection();
    }}>
      <label>제목·작성자<input name="q" type="search" maxLength="100"/></label>
      <label>작성 시작일<input type="date" name="from"/></label><label>작성 종료일<input type="date" name="to"/></label>
      <label>최소 신고 수<input name="reported" min="0" max="99999" type="number"/></label>
      <button>검색</button>
    </form>
    <div className="split">
      <Loaded query={list}>{data => <div className="panel list">
        <div className="scroll-list">{data.items.map(row => <a href={"#" + base + "/" + row.id} className="entry" key={row.id}
          aria-current={row.id === selected ? "true" : undefined}>
          <span className="meta"><Badge value={row.status} /> {labels[row.boardType]} · {row.authorDisplayName} · {when(row.createdAt)} · 신고 {row.reportCount}건</span>
          <strong>{row.title || "제목 없음"}</strong>
          {row.scheduledAt && <span className="quiet">발행 예약 · {when(row.scheduledAt,true)}</span>}
        </a>)}</div>
        {!data.items.length && <p className="empty">해당하는 글이 없습니다.</p>}
        <Pager data={data} offset={offset} onChange={next => { setOffset(next); clearSelection(); }} />
      </div>}</Loaded>
      {selected && <Loaded query={detail}>{({ item }) => <Review key={item.id} item={item} />}</Loaded>}
    </div>
    {create && <Composer official board={board} close={() => setCreate(false)} saved={postId => {
      setStatus(""); setOffset(0); go(base + "/" + postId);
    }} />}
  </>;
}

function ReportRow({ report }) {
  const { admin, refresh } = useSite();
  const task = useTask();
  const states = { new: ["reviewing", "resolved", "dismissed"], reviewing: ["resolved", "dismissed"] };
  function update(status) {
    task.run(async () => {
      await write(admin, "/api/admin/reports/" + report.id, { version: report.version, status }, "PATCH");
      refresh("신고 처리 상태를 저장했습니다.");
    });
  }
  return <article className="list-row">
    <div className="meta"><Badge value={report.status} />{report.targetType === "post" ? "게시글" : "댓글"} · {report.reporterDisplayName} · {when(report.createdAt)}</div>
    <p className="prose">{report.reason}</p>
    <div className="actions">
      {report.targetType === "post" && <a href={"#admin/posts/" + report.targetId}>대상 글 확인</a>}
      {states[report.status]?.map(status => <button key={status} onClick={() => update(status)} disabled={task.busy}>{labels[status]}</button>)}
    </div>
    <ErrorLine error={task.error} />
    <Moderation type={report.targetType} item={{ id: report.targetId, version: report.targetVersion, status: report.targetStatus }} />
  </article>;
}

export function ModerationList({ comments = false }) {
  const { revision } = useSite();
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const path = comments ? "/api/admin/comments" : "/api/admin/reports";
  const options = comments ? ["published", "hidden", "deleted"] : ["new", "reviewing", "resolved", "dismissed"];
  const list = useData(path + "?limit=10&offset=" + offset + (status ? "&status=" + status : ""), revision);
  return <div className="panel list">
    <div className="actions"><select aria-label="상태 필터" value={status} onChange={e => { setStatus(e.target.value); setOffset(0); }}>
      <option value="">모든 상태</option>
      {options.map(s => <option key={s} value={s}>{labels[s]}</option>)}
    </select></div>
    <Loaded query={list}>{data => <>
      {!data.items.length && <p className="empty">해당하는 항목이 없습니다.</p>}
      {data.items.map(row => comments ? <article key={row.id} className="list-row">
        <div className="meta"><Badge value={row.status} /> {row.authorDisplayName} · {when(row.createdAt)}</div>
        <a className="text-action" href={"#admin/posts/" + row.postId}>{row.postTitle ?? "원글 확인"}</a>
        <p className="prose">{row.body}</p>
        <Moderation type="comment" item={row} />
      </article> : <ReportRow key={row.id} report={row} />)}
      <Pager data={data} offset={offset} onChange={setOffset} />
    </>}</Loaded>
  </div>;
}

import { publicSite } from "./publicSite.js";
import { go } from "./routes.js";
import { LANGUAGES } from "../i18n/languages.js";
import { useState } from "react";
import { useSite } from "./SiteProvider.jsx";
import { useData, useTask, write } from "./api.js";
import { Badge, ErrorLine, Loaded, Pager, labels, when } from "./ui.jsx";

const transitions = {
  consultations: {
    new: ["reviewing", "cancelled"], reviewing: ["needs_info", "proposed", "cancelled"],
    needs_info: ["reviewing", "cancelled"], proposed: ["reviewing", "needs_info", "confirmed", "cancelled"],
    confirmed: ["proposed", "completed", "cancelled"], completed: [], cancelled: [],
  },
  inquiries: {
    new: ["reviewing", "cancelled"], reviewing: ["needs_info", "completed", "cancelled"],
    needs_info: ["reviewing", "completed", "cancelled"], completed: [], cancelled: [],
  },
};
const types = {
  consultations: { individual: "개인 상담", organization: "조직·팀", other: "기타 상담" },
  inquiries: { general: "일반 문의", press: "언론·취재", research: "연구·자료", partnership: "협업·제휴", site_issue: "사이트 이용" },
};

function localTime(epoch) {
  if (!epoch) return "";
  return new Date((epoch + 9 * 3600) * 1000).toISOString().slice(0, 16);
}

const names = { assignedAdminId: "담당자", important: "중요", contactedAt: "연락 완료", status: "상태",
  internalNote: "내부 메모", confirmedTime: "확정 일시", followUpAt: "회신 예정일" };
const person = (team, id) => team.find(p => p.id === id)?.nickname ?? (id ? "기존 담당자" : "미배정");

function History({ history, people }) {
  function display(key, value) {
    if (key === "status") return labels[value];
    if (key === "important") return value ? "표시" : "해제";
    if (key === "assignedAdminId") return person(people, value);
    return when(value, true) || "없음";
  }
  return <details><summary>처리 이력 · 최근 {history.length}건</summary>
    {history.map((entry, i) => <div className="list-row" key={i}>
      <strong>{entry.actor ?? "접수 시스템"} · {when(entry.createdAt, true)}</strong>
      {entry.action !== "intake.updated" && <span>{labels[entry.nextState]}</span>}
      {entry.action === "intake.updated" && !entry.changes.status && entry.previousState !== entry.nextState &&
        <span>{labels[entry.previousState]} → {labels[entry.nextState]}</span>}
      {Object.entries(entry.changes).map(([key, change]) =>
        <span key={key}>{names[key]} {change.changed ? "변경" : display(key, change.before) + " → " + display(key, change.after)}</span>)}
    </div>)}
  </details>;
}

function Detail({ kind, item, people, reload, history }) {
  const { admin, can, refresh } = useSite();
  const task = useTask();
  const [status, setStatus] = useState(item.status);
  const consultation = kind === "consultations";
  function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { version: item.version };
    if (status !== item.status) body.status = status;
    if (form.has("important") !== Boolean(item.important)) body.important = form.has("important");
    if (form.has("contacted") !== Boolean(item.contactedAt)) body.contacted = form.has("contacted");
    const assignee = form.get("assignee") || null;
    if (assignee !== item.assignedAdminId) body.assignedAdminId = assignee;
    if (form.get("note") !== (item.internalNote ?? "")) body.internalNote = form.get("note");
    for (const field of ["confirmedTime", "followUpAt"]) {
      if (form.has(field) && form.get(field) !== localTime(item[field])) {
        body[field] = form.get(field) ? Date.parse(form.get(field) + "+09:00") / 1000 : null;
      }
    }
    task.run(async () => {
      if (Object.keys(body).length === 1) throw new Error("변경한 내용이 없습니다.");
      await write(admin, endpoint(kind) + "/" + item.id, body, "PATCH");
      refresh("변경 사항을 저장했습니다.");
    });
  }
  return <article className="panel">
    <div className="section-top"><Badge value={item.status} /><span className="quiet">{item.receiptNumber}</span></div>
    <h2>{item.name}</h2>
    <p className="quiet">{item.email} {item.phone && " · " + item.phone}<br />
      {types[kind][item.consultationType ?? item.inquiryType]} · {when(item.createdAt, true)} 접수</p>
    <p className="prose">{item.topic ?? item.message}</p>
    <dl className="case-facts">
      <dt>회신 언어</dt><dd>{LANGUAGES.find(l => l.code === item.preferredLanguage)?.name}</dd>
      {consultation && <>
        {item.organization && <><dt>소속</dt><dd>{item.organization}</dd></>}
        {item.jobTitle && <><dt>직무</dt><dd>{item.jobTitle}</dd></>}
        <dt>희망 1순위</dt><dd>{when(item.preferredTime1, true) || "미입력"}</dd>
        <dt>희망 2순위</dt><dd>{when(item.preferredTime2, true) || "미입력"}</dd>
        {item.preferredMode && <><dt>선호 방식</dt><dd>{item.preferredMode === "online" ? "온라인" : "오프라인"}</dd></>}
        {item.confirmedTime && <><dt>확정 일시</dt><dd>{when(item.confirmedTime, true)}</dd></>}
        <dt>소식 수신</dt><dd>{item.marketingOptIn ? "동의 · " + item.marketingConsentVersion + " · " + when(item.marketingConsentedAt,true) : "미동의"}</dd>
      </>}
      <dt>개인정보 동의</dt><dd>{item.privacyConsentVersion} · {when(item.privacyConsentedAt,true)}</dd>
      {publicSite && <><dt>보관 만료</dt><dd>{when(item.retentionUntil, true)}</dd></>}
      <dt>마지막 처리</dt><dd>{when(item.updatedAt,true)}</dd>
      <dt>실제 연락</dt><dd>{when(item.contactedAt,true) || "연락 전"}</dd>
    </dl>
    <History history={history} people={people} />
    {can("consultations:write") && <form className="fields" onSubmit={save}>
      <div className="columns">
        <label>처리 상태<select value={status} onChange={e => setStatus(e.target.value)}>
          {[item.status, ...transitions[kind][item.status]].map(s => <option key={s} value={s}>{labels[s]}</option>)}
        </select></label>
        <label>담당자<select name="assignee" defaultValue={item.assignedAdminId ?? ""}>
          <option value="">미배정</option>
          {people.map(p => <option key={p.id} value={p.id}>{p.nickname}</option>)}
          {item.assignedAdminId && !people.some(p => p.id === item.assignedAdminId) &&
            <option value={item.assignedAdminId}>기존 담당자</option>}
        </select></label>
      </div>
      <div className="actions">
        <label className="check"><input type="checkbox" name="important" defaultChecked={!!item.important} />중요</label>
        <label className="check"><input type="checkbox" name="contacted" defaultChecked={!!item.contactedAt} />연락 완료</label>
      </div>
      <label>회신 예정일 (한국시간)<input type="datetime-local" name="followUpAt" defaultValue={localTime(item.followUpAt)} /></label>
      {consultation && status === "confirmed" && <label>확정 일시<input type="datetime-local" required name="confirmedTime"
        defaultValue={localTime(item.confirmedTime)} /></label>}
      <label>내부 메모<textarea name="note" rows="4" maxLength="10000" defaultValue={item.internalNote ?? ""} /></label>
      <p className="quiet">메모는 운영자만 볼 수 있습니다. 일정은 한국시간으로 입력해 주세요.</p>
      <ErrorLine error={task.error} />
      <div className="actions"><button className="solid" disabled={task.busy}>변경 사항 저장</button>
        <button type="button" disabled={task.busy} onClick={reload}>다시 불러오기</button></div>
    </form>}
    {publicSite && can("consultations:write") && item.retentionUntil &&
      <Disposal kind={kind} item={item} />}
  </article>;
}

function Disposal({ kind, item }) {
  const { admin, refresh } = useSite();
  const task = useTask();
  const [receipt, setReceipt] = useState("");
  if (item.retentionUntil > Date.now() / 1000) return null;
  function dispose(event) {
    event.preventDefault();
    if (receipt !== item.receiptNumber) return;
    task.run(async () => {
      const result = await write(admin, endpoint(kind) + "/" + item.id,
        { version: item.version, receiptNumber: receipt, confirmed: true }, "DELETE");
      if (!result.disposed) throw new Error("파기 여부를 확인할 수 없습니다.");
      go("admin/dashboard");
      refresh("만료된 접수 건을 파기했습니다.");
    });
  }
  return <details className="panel">
    <summary>90일 보관 만료 · 개별 파기</summary>
    <form className="fields" onSubmit={dispose} autoComplete="off">
      <p>접수 원문, 연락처, 내부 메모와 처리 이력을 삭제합니다. 이 작업은 되돌릴 수 없습니다.</p>
      <label>확인한 접수번호 입력<input required value={receipt} onChange={event => setReceipt(event.target.value)} /></label>
      <label className="check"><input type="checkbox" required />대상과 만료 시각을 확인했습니다.</label>
      <button type="submit" className="danger" disabled={task.busy || receipt !== item.receiptNumber}>이 접수 건 영구 파기</button>
      <ErrorLine error={task.error} />
    </form>
  </details>;
}

function RetentionQueue() {
  const { revision } = useSite();
  const due = useData("/api/admin/retention", revision);
  return <section className="panel list">
    <h2>보관 기한 만료 · 접수 후 90일</h2>
    <Loaded query={due}>{({ items, more }) => <>
      {items.length === 0 && <p>기한이 지난 접수가 없습니다.</p>}
      {items.map(row => <a className="entry" key={row.id} href={"#admin/" + row.kind + "/" + row.id}>
        <strong>{row.kind === "consultations" ? "상담" : "문의"} · {row.receiptNumber}</strong>
        <span>접수 {when(row.createdAt, true)} · 만료 {when(row.retentionUntil, true)} (한국시간)</span>
      </a>)}
      {more && <p>만료 순으로 20건을 표시합니다. 파기한 뒤 다음 건을 확인하세요.</p>}
    </>}</Loaded>
  </section>;
}

const endpoint = kind => "/api/admin/" + (kind === "inquiries" ? "contacts" : kind);
const metrics = { today: "오늘 접수", new: "신규 상담 신청", unprocessed: "미처리 상담", waiting: "회신 대기", proposed: "일정 제안", confirmed: "확정" };

export function Dashboard() {
  const { revision, refresh } = useSite();
  const query = useData("/api/admin/dashboard", revision);
  return <Loaded query={query}>{({ counts, today, recent, paused }) => <div className="stack">
    <div className="section-top"><p className="quiet">{today} · 한국시간 기준</p><button onClick={() => refresh()}>새로고침</button></div>
    {Object.values(paused).some(Boolean) && <p role="status">서버 설정으로 일시 중지된 기능 · {[
      paused.intake && "신규 접수", paused.community && "회원 글·댓글 작성", paused.ai && "AI 생성"
    ].filter(Boolean).join(" · ")}</p>}
    {publicSite && <RetentionQueue />}
    <div className="metrics">
      {Object.entries(metrics).map(([key,label]) => <a key={key} href={"#admin/consultations/" + key}>
        <span>{label}</span><strong>{counts[key]}<small>건</small></strong>
      </a>)}
    </div>
    <p className="quiet">미처리는 신규·검토 중·추가 정보 요청을 합한 건수입니다. 그중 연락 전인 건을 회신 대기로 표시합니다.</p>
    <div className="actions"><a href="#admin/inquiries/new">일반 문의 · 신규 {counts.newContacts}건 →</a></div>
    <div className="section-top"><h2>최근 상담 신청</h2><a className="text-action" href="#admin/consultations">전체 보기 →</a></div>
    <div className="panel list">{recent.map(row => <a className="entry" key={row.id} href={"#admin/consultations/" + row.id}>
      <span className="meta"><Badge value={row.status} /> {row.important ? "★ 중요 · " : ""}{types.consultations[row.type]} · {when(row.createdAt,true)}</span>
      <strong>{row.name}</strong><span className="quiet">{row.receiptNumber}</span>
    </a>)}{!recent.length && <p className="empty">아직 접수된 상담이 없습니다.</p>}</div>
  </div>}</Loaded>;
}

function initialFilter(filter) {
  if (filter === "today") {
    const today = localTime(Math.floor(Date.now()/1000)).slice(0,10);
    return { from: today, to: today };
  }
  if (["waiting", "unprocessed"].includes(filter)) return { queue: filter };
  return ["proposed","confirmed","new"].includes(filter) ? { status: filter } : {};
}

export default function Inbox({ kind, filter, id }) {
  const { admin, revision, refresh } = useSite();
  const [filters, setFilters] = useState(() => initialFilter(filter));
  const [offset, setOffset] = useState(0);
  const [reset, setReset] = useState(0);
  const base = endpoint(kind);
  const people = useData("/api/admin/intake-assignees", revision);
  const { q, ...conditions } = filters;
  const params = new URLSearchParams({ ...conditions, offset, limit: 20 });
  const list = useData(id ? null : base + (q ? "/search" : "") + "?" + params, revision, q, admin.csrfToken);
  const detail = useData(id ? base + "/" + id : null, revision);
  function apply(next) {
    setFilters(next);
    setOffset(0);
    if (filter) history.replaceState(null, "", base.slice(4));
    list.reload();
  }
  const team = people.data?.items ?? [];
  if (id) return <div className="stack">
    <div className="actions"><button onClick={() => go("admin/" + kind)}>← 목록으로</button>
      <span className="quiet">접수 및 일정은 모두 한국시간 기준입니다.</span></div>
    <Loaded query={people}>{() => <Loaded query={detail}>{data =>
      <Detail key={data.item.id + data.item.version} kind={kind} {...data} people={team} reload={detail.reload} />}
    </Loaded>}</Loaded>
  </div>;
  return <div className="stack">
    <details className="panel inbox-search">
    <summary>검색·필터 {filters.queue ? " · " + metrics[filters.queue] : filters.status ? " · " + labels[filters.status] : Object.keys(filters).length ? " · 적용 중" : ""}</summary>
    <form className="fields" key={reset} onSubmit={e => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(e.currentTarget));
      apply(Object.fromEntries(Object.entries(values).map(([k,v]) => [k,v.trim()]).filter(([,v]) => v)));
    }} autoComplete="off">
      <div className="case-filters">
        <label>상태<select name="status" defaultValue={filters.status}>
          <option value="">모든 상태</option>
          {Object.keys(transitions[kind]).map(s => <option key={s} value={s}>{labels[s]}</option>)}
        </select></label>
        <label>유형<select name="type" defaultValue={filters.type}>
          <option value="">모든 유형</option>
          {Object.entries(types[kind]).map(([key,name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
        <label>담당자<select name="assignedAdminId" defaultValue={filters.assignedAdminId}>
          <option value="">모든 담당자</option><option value="unassigned">미배정</option>
          {team.map(p => <option key={p.id} value={p.id}>{p.nickname}</option>)}
        </select></label>
        {kind === "consultations" && <label>처리 구분<select name="queue" defaultValue={filters.queue}>
          <option value="">전체</option><option value="unprocessed">미처리 상담</option><option value="waiting">회신 대기</option>
        </select></label>}
        <label>접수 시작일<input type="date" name="from" defaultValue={filters.from}/></label>
        <label>접수 종료일<input type="date" name="to" defaultValue={filters.to}/></label>
        <label className="case-query">접수번호·이름·이메일<input type="search" name="q" maxLength={254} defaultValue={q} /></label>
      </div>
      <div className="actions">
        <label className="check"><input type="checkbox" name="important" value="1" defaultChecked={!!filters.important}/>중요만</label>
        <button className="solid">검색</button>
        <button type="button" onClick={() => { apply({}); setReset(v => v + 1); }}>초기화</button>
      </div>
      <ErrorLine error={people.error} />
    </form></details>
    <div className="section-top"><span className="quiet">{list.data && "총 " + list.data.total + "건 · "}최신순 · 한국시간 기준</span>
      <button onClick={() => refresh()}>새로고침</button></div>
    <Loaded query={list}>{data => <div className="panel list">
      {data.items.map(row => <a className="entry" key={row.id} href={"#admin/" + kind + "/" + row.id}>
        <span className="meta"><Badge value={row.status} /> {row.important ? "★ 중요 · " : ""}{types[kind][row.type]} · {when(row.createdAt,true)} 접수</span>
        <strong>{row.name} · {row.receiptNumber}</strong>
        {kind === "consultations" && <span className="quiet">희망 일정 · {[row.preferredTime1,row.preferredTime2].filter(Boolean).map(t => when(t,true)).join(" / ") || "협의 필요"}</span>}
        <span className="quiet">담당 {person(team,row.assignedAdminId)} · {row.contactedAt ? "연락 완료" : "연락 전"} · 마지막 처리 {when(row.updatedAt,true)}</span>
      </a>)}
      {!data.items.length && <p className="empty">조건에 맞는 신청이 없습니다.</p>}
      <Pager data={data} offset={offset} onChange={setOffset} limit={20}/>
    </div>}</Loaded>
  </div>;
}

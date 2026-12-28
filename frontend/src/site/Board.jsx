import Moderation from "./Moderation.jsx";
import { LANGUAGES } from "../i18n/languages.js";
import { useState } from "react";
import { useSite, Gate } from "./SiteProvider.jsx";
import { publicSite } from "./publicSite.js";
import { api, useData, useTask, write } from "./api.js";
import { boardTypes, boardLabels, boardFor, go } from "./routes.js";
import { Badge, Confirm, ErrorLine, Languages, Loaded, Modal, Pager, Tabs, labels, when } from "./ui.jsx";

function originLabel(item) {
  const name = LANGUAGES.find(l => l.code === item.originalLanguage)?.name;
  return item.boardType === "community" || item.isFallback ? " · 원문 " + name : "";
}

export function Composer({ item, board, official = false, locale, close, saved }) {
  const { member, admin, language, refresh } = useSite();
  const task = useTask();
  const [code, setCode] = useState(locale ?? item?.originalLanguage ?? language);
  const [preview, setPreview] = useState(null);
  const translation = item?.translations.find(t => t.locale === code);
  const title = item ? "글 수정" : official ? "공식 콘텐츠 작성" : "나의 이야기 쓰기";
  function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const status = event.nativeEvent.submitter?.value || "review";
    if (status === "preview") { setPreview(Object.fromEntries(form)); return; }
    const body = {
      status, title: form.get("title"), summary: form.get("summary"), body: form.get("body"),
      commentsEnabled: form.has("comments"),
    };
    if (item) body.version = item.version;
    if (!item || official) body.locale = code;
    if (official) {
      body.isPinned = form.has("pinned");
      body.metaTitle = form.get("metaTitle");
      body.metaDescription = form.get("metaDescription");
      if (!item) {
        body.boardType = board || form.get("boardType");
        if (form.get("slug")?.trim()) body.slug = form.get("slug").trim();
      }
    }
    const path = (official ? "/api/admin/posts" : "/api/posts") + (item ? "/" + item.id : "");
    task.run(async () => {
      const result = await write(official ? admin : member, path, body, item ? "PATCH" : "POST");
      refresh(status === "review" ? "검수를 요청했습니다. 승인 후 공개됩니다." : "초안을 저장했습니다.", result);
      close();
      if (saved) saved(result.item.id);
      else if (!official) go("mine");
    });
  }
  return <Modal wide title={title} close={close} busy={task.busy}>
    {preview && <article className="stack" lang={code}>
      <span className="quiet">미리보기 · {labels[item?.boardType ?? board ?? preview.boardType ?? "community"]}</span>
      <h2>{preview.title}</h2><p>{preview.summary}</p><p className="prose">{preview.body}</p>
      <button onClick={() => setPreview(null)}>편집으로 돌아가기</button>
    </article>}
    <div hidden={!!preview}><form className="fields" onSubmit={submit}>
      <div className="columns">
        {official && <label>게시판<select name="boardType" defaultValue={item?.boardType ?? board ?? "notice"} disabled={!!item || !!board}>
          {["notice", "press", ...(item?.boardType === "community" ? ["community"] : []), "insight", "research", "coverage", "page"].map(v => <option value={v} key={v}>{labels[v]}</option>)}
        </select></label>}
        <label>언어<select value={code} disabled={!!item && !official} onChange={event => setCode(event.target.value)}><Languages /></select></label>
      </div>
      {official && !item && <label>주소용 이름 (선택)<input name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength="180" placeholder="영문 소문자, 숫자, 하이픈" /></label>}
      <div key={item && official ? code : "original"} className="stack">
        <label>제목<input name="title" maxLength="200" defaultValue={translation?.title} required /></label>
        <label>짧은 소개 (선택)<input name="summary" maxLength="1000" defaultValue={translation?.summary} /></label>
        <label>본문<textarea rows="6" name="body" maxLength="100000" defaultValue={translation?.body} required /></label>
        {official && <details><summary>검색 결과에 표시할 내용</summary>
          <label>검색 제목<input name="metaTitle" maxLength="200" defaultValue={translation?.metaTitle} /></label>
          <label>검색 설명<input name="metaDescription" maxLength="320" defaultValue={translation?.metaDescription} /></label>
        </details>}
      </div>
      <div className="actions">
        <label className="check"><input name="comments" type="checkbox" defaultChecked={item?.commentsEnabled ?? !official} /> 댓글 허용</label>
        {official && <label className="check"><input name="pinned" type="checkbox" defaultChecked={item?.isPinned} /> 상단 고정</label>}
      </div>
      <p className="quiet">{item ? "공개된 글을 수정하면 다시 검수를 거쳐야 합니다." : "운영자가 검수하고 발행한 뒤 공개됩니다."}</p>
      <ErrorLine error={task.error} />
      <div className="actions">
        <button type="submit" value="draft" disabled={task.busy}>초안 저장</button>
        <button type="submit" value="preview" disabled={task.busy}>미리보기</button>
        <button type="submit" value="review" className="solid" disabled={task.busy}>검수 요청</button>
      </div>
    </form></div>
  </Modal>;
}

function Report({ type, id }) {
  const { member, notify } = useSite();
  const [open, setOpen] = useState(false);
  const task = useTask();
  function report(event) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get("reason");
    task.run(async () => {
      const result = await write(member, "/api/reports", { targetType: type, targetId: id, reason });
      setOpen(false);
      notify(result.replayed ? "이미 접수한 신고입니다." : "신고가 접수됐습니다.");
    });
  }
  if (!member) return null;
  return <><button className="ghost" onClick={() => setOpen(true)}>신고</button>
    {open && <Modal title={type === "post" ? "게시글 신고" : "댓글 신고"} close={() => setOpen(false)} busy={task.busy}>
      <form className="fields" onSubmit={report}>
        <label>신고 사유<textarea rows="4" name="reason" maxLength="1000" required /></label>
        <ErrorLine error={task.error} /><button className="solid" disabled={task.busy}>신고 접수</button>
      </form>
    </Modal>}
  </>;
}

function Comment({ item, mine = false, focus }) {
  const { member, refresh } = useSite();
  const [editing, setEditing] = useState(false);
  const task = useTask();
  const own = mine || item.isOwn;
  const visible = !mine || item.post_visibility === "public";
  const update = (text) => task.run(async () => {
    const remove = text === undefined;
    const result = await write(member, "/api/comments/" + item.id, { version: item.version, body: text }, remove ? "DELETE" : "PATCH");
    setEditing(false);
    refresh(remove ? "댓글을 삭제했습니다." : "댓글을 수정했습니다.", result);
  });
  return <article className="list-row" tabIndex={focus ? -1 : undefined} ref={focus ? node => {
    if (node) { node.focus({preventScroll:true}); node.scrollIntoView({ block: "center" }); }
  } : undefined}>
    {mine && <strong>{visible ? item.post_title : "원글 삭제/비공개"}</strong>}
    <div className="meta">
      {mine ? <Badge value={item.status} /> : <strong>{item.authorDisplayName}</strong>}
      <span>{when(item.createdAt ?? item.created_at)}</span>
    </div>
    {editing ? <form className="fields" onSubmit={event => { event.preventDefault(); update(new FormData(event.currentTarget).get("body")); }}>
      <label>수정할 댓글<textarea name="body" defaultValue={item.body} rows="3" maxLength="3000" required /></label>
      <div className="actions"><button className="solid" disabled={task.busy}>수정 저장</button>
        <button type="button" onClick={() => setEditing(false)}>취소</button></div>
    </form> : <p className="prose">{item.body ?? "삭제된 댓글"}</p>}
    {item.moderation_reason && <p className="quiet">{item.moderation_reason}</p>}
    <div className="actions">
      {mine && visible && <a href={"#" + boardFor(item.board_type) + "/" + item.post_id +
        (item.status === "published" ? "/" + item.id : "")}>원문 보기</a>}
      {own && !editing && visible && (!mine || item.status === "published") && <button onClick={() => setEditing(true)}>수정</button>}
      {own && item.status !== "deleted" && <Confirm label="삭제" onConfirm={() => update()} disabled={task.busy} />}
      {!own && <Report type="comment" id={item.id} />}
    </div>
    {!mine && <Moderation type="comment" item={item} />}
    <ErrorLine error={task.error} />
  </article>;
}

function Comments({ post, commentId }) {
  const { member, language, revision, refresh, openAccount } = useSite();
  const [offset, setOffset] = useState(0);
  const [body, setBody] = useState("");
  const task = useTask();
  const path = "/api/posts/" + post.id + "/comments";
  const [focused, setFocused] = useState(commentId);
  const list = useData(path + "?limit=10&offset=" + offset + (focused ? "&focus=" + focused : ""), revision);
  function submit(event) {
    event.preventDefault();
    task.run(async () => {
      const result = await write(member, path, { body, locale: language });
      setBody("");
      refresh("댓글을 등록했습니다.", result);
    });
  }
  return <section className="panel"><h2>댓글</h2>
    {member ? <form className="fields" onSubmit={submit}>
      <label>댓글 남기기<textarea value={body} onChange={e => setBody(e.target.value)} required rows="3" maxLength="3000" /></label>
      <ErrorLine error={task.error} /><div className="actions"><button disabled={task.busy || !body.trim()} className="solid">댓글 등록</button></div>
    </form> : <button onClick={openAccount}>로그인하고 댓글 남기기</button>}
    <Loaded query={list}>{data => <>
      {data.items.map(item => <Comment key={item.id} item={item} focus={focused === item.id} />)}
      {!data.items.length && <p className="quiet">아직 댓글이 없습니다.</p>}
      <Pager data={data} offset={data.offset} onChange={value => { setFocused(""); setOffset(value); }} />
    </>}</Loaded>
  </section>;
}

function Reader({ id, tab, commentId }) {
  const { language, revision } = useSite();
  const post = useData("/api/posts/" + id + "?locale=" + language, revision);
  return <div className="stack">
    <div className="actions"><a href={"#" + tab}>← 목록으로</a></div>
    <Loaded query={post}>{({ item }) => boardTypes[tab] && boardTypes[tab] !== item.boardType ? <p>해당 게시판에 없는 글입니다.</p> : <>
      <article className="panel">
        <div className="meta"><Badge value={item.boardType} />{item.authorDisplayName} · {when(item.publishedAt)}
          {originLabel(item)}{item.edited ? " · 수정됨" : ""}
          {item.boardType === "community" && <span>회원이 작성한 글입니다. 연구소의 공식 견해와 다를 수 있습니다.</span>}
        </div>
        <h2 lang={item.locale}>{item.title}</h2>
        <p className="prose" lang={item.locale}>{item.body}</p>
        <div className="actions"><Report type="post" id={id} /></div>
        <Moderation type="post" item={item} />
      </article>
      {item.commentsEnabled && <Comments key={commentId} post={item} commentId={commentId} />}
    </>}</Loaded>
  </div>;
}

export function Board({ tab, postId, commentId }) {
  const { member, language, revision, openAccount, writing, setWriting } = useSite();
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const params = new URLSearchParams({ locale: language, limit: "10", offset: String(offset) });
  if (boardTypes[tab]) params.set("boardType", boardTypes[tab]);
  if (search) params.set("q", search);
  const list = useData(postId ? null : "/api/posts?" + params, revision);
  if (postId) return <Reader key={postId} id={postId} tab={tab} commentId={commentId} />;
  return <>
    <Tabs items={boardLabels} current={tab} label="게시판 선택" />
    <div className="tool-row">
      <form className="actions search" onSubmit={event => {
        event.preventDefault(); setOffset(0); setSearch(new FormData(event.currentTarget).get("search").trim());
      }}>
        <input name="search" type="search" placeholder="게시글 검색" aria-label="게시글 검색" maxLength="100" defaultValue={search} />
        <button>검색</button>
      </form>
      {!publicSite && (tab === "community" || tab === "all") && <button className="solid" onClick={() => member ? setWriting(true) : openAccount("write")}>
        {member ? "나의 이야기 쓰기" : "로그인하고 글쓰기"}
      </button>}
    </div>
    <Loaded query={list}>{data => <section className="panel list">
      {data.items.map(item => <a className="entry" key={item.id} href={"#" + tab + "/" + item.id}>
        <span className="meta"><Badge value={item.boardType} />{item.isPinned && "상단 고정 · "}{item.authorDisplayName} · {when(item.createdAt)}{originLabel(item)}
          {item.commentsEnabled && " · 댓글 " + item.commentCount + "개"} · 공개</span>
        <strong lang={item.locale}>{item.title}</strong>
        {item.summary && <span className="quiet" lang={item.locale}>{item.summary}</span>}
      </a>)}
      {!data.items.length && <p className="empty">{search ? "검색된 글이 없습니다." : "아직 공개된 글이 없습니다."} <a className="text-action" href="#contact">Contact 문의 →</a></p>}
      <Pager data={data} offset={offset} onChange={setOffset} />
    </section>}</Loaded>
    {member && writing && <Composer close={() => setWriting(false)} />}
  </>;
}

function ActivityList({ comments }) {
  const { member, revision, refresh, can } = useSite();
  const [offset, setOffset] = useState(0);
  const [edit, setEdit] = useState(null);
  const task = useTask();
  const data = useData("/api/me/" + (comments ? "comments" : "posts") + "?limit=10&offset=" + offset, revision);
  const startEdit = item => task.run(async () => {
    const prefix = item.board_type === "community" ? "/api/me/posts/" : "/api/admin/posts/";
    const result = await api(prefix + item.id);
    setEdit(result.item);
  });
  function remove(item) {
    task.run(async () => {
      const result = await write(member, "/api/posts/" + item.id, { version: item.version }, "DELETE");
      refresh("게시글을 삭제했습니다.", result);
    });
  }
  return <section className="panel list">
    <ErrorLine error={task.error} />
    <Loaded query={data}>{page => <>
      {!page.items.length && <p className="empty">아직 작성한 {comments ? "댓글이" : "글이"} 없습니다.</p>}
      {page.items.map(item => comments ? <Comment key={item.id} item={item} mine /> : <article key={item.id} className="list-row">
        <div className="meta"><Badge value={item.status} />{labels[item.board_type]} · {when(item.updated_at)}</div>
        <h3>{item.title ?? "삭제된 게시글"}</h3>
        {item.moderation_reason && <p className="quiet">{item.moderation_reason}</p>}
        <div className="actions">
          {item.status === "published" && <a href={"#" + boardFor(item.board_type) + "/" + item.id}>공개 글 보기</a>}
          {["draft","review","published"].includes(item.status) && (item.board_type === "community" || can("content:write")) &&
            <button onClick={() => startEdit(item)} disabled={task.busy}>수정하기</button>}
          {item.board_type === "community" && item.status !== "deleted" &&
            <Confirm label="삭제" onConfirm={() => remove(item)} disabled={task.busy} />}
        </div>
      </article>)}
      <Pager data={page} offset={offset} onChange={setOffset} />
    </>}</Loaded>
    {edit && <Composer item={edit} official={edit.boardType !== "community"} close={() => setEdit(null)} />}
  </section>;
}

export function Mine({ tab }) {
  const { member, openAccount } = useSite();
  const view = ["profile","comments"].includes(tab) ? tab : "posts";
  const [compose, setCompose] = useState(false);
  if (!member) return <Gate />;
  return <>
    <Tabs label="내 활동 선택" items={{ "mine/posts": "내 글", "mine/comments": "내 댓글", "mine/profile": "프로필·계정" }} current={"mine/" + view} />
    <div className="tool-row"><a href="#community" className="text-action">자유게시판 →</a>
      <button className="solid" onClick={() => setCompose(true)}>나의 이야기 쓰기</button>
    </div>
    {view === "profile" ? <div className="panel">
      <h2>{member.user.nickname}</h2><p>선호 언어 · {member.user.preferredLanguage}</p>
      <button onClick={openAccount}>프로필 수정·로그아웃</button>
    </div> : <ActivityList key={view} comments={view === "comments"} />}
    {compose && <Composer close={() => setCompose(false)} saved={() => go("mine/posts")} />}
  </>;
}

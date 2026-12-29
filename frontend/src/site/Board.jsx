import Moderation from "./Moderation.jsx";
import { LANGUAGES } from "../i18n/languages.js";
import { useState } from "react";
import { useSite, Gate } from "./SiteProvider.jsx";
import { publicSite } from "./publicSite.js";
import { api, useData, useTask, write } from "./api.js";
import { TextLanguage, fill, useText } from "../i18n/index.js";
import { boardTypes, boardFor, go } from "./routes.js";
import { Badge, Confirm, ErrorLine, Languages, Loaded, Modal, Pager, Tabs, when } from "./ui.jsx";

function originLabel(item, original) {
  const name = LANGUAGES.find(l => l.code === item.originalLanguage)?.name;
  return item.boardType === "community" || item.isFallback ? " · " + original + " " + name : "";
}

export function Composer({ item, board, official = false, locale, close, saved }) {
  const { member, admin, language, refresh } = useSite();
  const { composer: text, labels } = useText();
  const task = useTask();
  const [code, setCode] = useState(locale ?? item?.originalLanguage ?? language);
  const [preview, setPreview] = useState(null);
  const translation = item?.translations.find(t => t.locale === code);
  const title = item ? text.edit : official ? text.official : text.create;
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
      refresh(status === "review" ? text.submitted : text.saved, result);
      close();
      if (saved) saved(result.item.id);
      else if (!official) go("mine");
    });
  }
  return <Modal wide title={title} close={close} busy={task.busy}>
    {preview && <article className="stack" lang={code}>
      <span className="quiet">{text.preview} · {labels[item?.boardType ?? board ?? preview.boardType ?? "community"]}</span>
      <h2>{preview.title}</h2><p>{preview.summary}</p><p className="prose">{preview.body}</p>
      <button onClick={() => setPreview(null)}>{text.back}</button>
    </article>}
    <div hidden={!!preview}><form className="fields" onSubmit={submit}>
      <div className="columns">
        {official && <label>{text.board}<select name="boardType" defaultValue={item?.boardType ?? board ?? "notice"} disabled={!!item || !!board}>
          {["notice", "press", ...(item?.boardType === "community" ? ["community"] : []), "insight", "research", "coverage", "page"].map(v => <option value={v} key={v}>{labels[v]}</option>)}
        </select></label>}
        <label>{text.language}<select value={code} disabled={!!item && !official} onChange={event => setCode(event.target.value)}><Languages /></select></label>
      </div>
      {official && !item && <label>주소용 이름 (선택)<input name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength="180" placeholder="영문 소문자, 숫자, 하이픈" /></label>}
      <div key={item && official ? code : "original"} className="stack">
        <label>{text.title}<input name="title" maxLength="200" defaultValue={translation?.title} required /></label>
        <label>{text.summary}<input name="summary" maxLength="1000" defaultValue={translation?.summary} /></label>
        <label>{text.body}<textarea rows="6" name="body" maxLength="100000" defaultValue={translation?.body} required /></label>
        {official && <details><summary>검색 결과에 표시할 내용</summary>
          <label>검색 제목<input name="metaTitle" maxLength="200" defaultValue={translation?.metaTitle} /></label>
          <label>검색 설명<input name="metaDescription" maxLength="320" defaultValue={translation?.metaDescription} /></label>
        </details>}
      </div>
      <div className="actions">
        <label className="check"><input name="comments" type="checkbox" defaultChecked={item?.commentsEnabled ?? !official} /> {text.allowComments}</label>
        {official && <label className="check"><input name="pinned" type="checkbox" defaultChecked={item?.isPinned} /> 상단 고정</label>}
      </div>
      <p className="quiet">{item ? text.noteEdit : text.noteNew}</p>
      <ErrorLine error={task.error} />
      <div className="actions">
        <button type="submit" value="draft" disabled={task.busy}>{text.saveDraft}</button>
        <button type="submit" value="preview" disabled={task.busy}>{text.preview}</button>
        <button type="submit" value="review" className="solid" disabled={task.busy}>{text.submit}</button>
      </div>
    </form></div>
  </Modal>;
}

function Report({ type, id }) {
  const { member, notify } = useSite();
  const { board: text } = useText();
  const [open, setOpen] = useState(false);
  const task = useTask();
  function report(event) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get("reason");
    task.run(async () => {
      const result = await write(member, "/api/reports", { targetType: type, targetId: id, reason });
      setOpen(false);
      notify(result.replayed ? text.alreadyReported : text.reported);
    });
  }
  if (!member) return null;
  return <><button className="ghost" onClick={() => setOpen(true)}>{text.report}</button>
    {open && <Modal title={type === "post" ? text.reportPost : text.reportComment} close={() => setOpen(false)} busy={task.busy}>
      <form className="fields" onSubmit={report}>
        <label>{text.reason}<textarea rows="4" name="reason" maxLength="1000" required /></label>
        <ErrorLine error={task.error} /><button className="solid" disabled={task.busy}>{text.submitReport}</button>
      </form>
    </Modal>}
  </>;
}

function Comment({ item, mine = false, focus }) {
  const { member, refresh, language } = useSite();
  const { board: text, common } = useText();
  const [editing, setEditing] = useState(false);
  const task = useTask();
  const own = mine || item.isOwn;
  const visible = !mine || item.post_visibility === "public";
  const update = (body) => task.run(async () => {
    const remove = body === undefined;
    const result = await write(member, "/api/comments/" + item.id, { version: item.version, body }, remove ? "DELETE" : "PATCH");
    setEditing(false);
    refresh(remove ? text.commentRemoved : text.commentEdited, result);
  });
  return <article className="list-row" tabIndex={focus ? -1 : undefined} ref={focus ? node => {
    if (node) { node.focus({preventScroll:true}); node.scrollIntoView({ block: "center" }); }
  } : undefined}>
    {mine && <strong>{visible ? item.post_title : text.removedPost}</strong>}
    <div className="meta">
      {mine ? <Badge value={item.status} /> : <strong>{item.authorDisplayName}</strong>}
      <span>{when(item.createdAt ?? item.created_at, false, language)}</span>
    </div>
    {editing ? <form className="fields" onSubmit={event => { event.preventDefault(); update(new FormData(event.currentTarget).get("body")); }}>
      <label>{text.editComment}<textarea name="body" defaultValue={item.body} rows="3" maxLength="3000" required /></label>
      <div className="actions"><button className="solid" disabled={task.busy}>{text.saveEdit}</button>
        <button type="button" onClick={() => setEditing(false)}>{common.cancel}</button></div>
    </form> : <p className="prose">{item.body ?? text.removedComment}</p>}
    {item.moderation_reason && <p className="quiet">{item.moderation_reason}</p>}
    <div className="actions">
      {mine && visible && <a href={"#" + boardFor(item.board_type) + "/" + item.post_id +
        (item.status === "published" ? "/" + item.id : "")}>{text.viewOriginal}</a>}
      {own && !editing && visible && (!mine || item.status === "published") && <button onClick={() => setEditing(true)}>{text.edit}</button>}
      {own && item.status !== "deleted" && <Confirm onConfirm={() => update()} disabled={task.busy} />}
      {!own && <Report type="comment" id={item.id} />}
    </div>
    {!mine && <TextLanguage value="ko"><div lang="ko"><Moderation type="comment" item={item} /></div></TextLanguage>}
    <ErrorLine error={task.error} />
  </article>;
}

function Comments({ post, commentId }) {
  const { member, language, revision, refresh, openAccount } = useSite();
  const { board: text } = useText();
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
      refresh(text.commentAdded, result);
    });
  }
  return <section className="panel"><h2>{text.commentsTitle}</h2>
    {member ? <form className="fields" onSubmit={submit}>
      <label>{text.leaveComment}<textarea value={body} onChange={e => setBody(e.target.value)} required rows="3" maxLength="3000" /></label>
      <ErrorLine error={task.error} /><div className="actions"><button disabled={task.busy || !body.trim()} className="solid">{text.submitComment}</button></div>
    </form> : <button onClick={openAccount}>{text.loginComment}</button>}
    <Loaded query={list}>{data => <>
      {data.items.map(item => <Comment key={item.id} item={item} focus={focused === item.id} />)}
      {!data.items.length && <p className="quiet">{text.noComments}</p>}
      <Pager data={data} offset={data.offset} onChange={value => { setFocused(""); setOffset(value); }} />
    </>}</Loaded>
  </section>;
}

function Reader({ id, tab, commentId }) {
  const { language, revision } = useSite();
  const { board: text } = useText();
  const post = useData("/api/posts/" + id + "?locale=" + language, revision);
  return <div className="stack">
    <div className="actions"><a href={"#" + tab}>{text.back}</a></div>
    <Loaded query={post}>{({ item }) => boardTypes[tab] && boardTypes[tab] !== item.boardType ? <p>{text.wrongBoard}</p> : <>
      <article className="panel">
        <div className="meta"><Badge value={item.boardType} />{item.authorDisplayName} · {when(item.publishedAt, false, language)}
          {originLabel(item, text.original)}{item.edited ? " · " + text.edited : ""}
          {item.boardType === "community" && <span>{text.disclaimer}</span>}
        </div>
        <h2 lang={item.locale}>{item.title}</h2>
        <p className="prose" lang={item.locale}>{item.body}</p>
        <div className="actions"><Report type="post" id={id} /></div>
        <TextLanguage value="ko"><div lang="ko"><Moderation type="post" item={item} /></div></TextLanguage>
      </article>
      {item.commentsEnabled && <Comments key={commentId} post={item} commentId={commentId} />}
    </>}</Loaded>
  </div>;
}

export function Board({ tab, postId, commentId }) {
  const { member, language, revision, openAccount, writing, setWriting } = useSite();
  const { board: text, boards } = useText();
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const params = new URLSearchParams({ locale: language, limit: "10", offset: String(offset) });
  if (boardTypes[tab]) params.set("boardType", boardTypes[tab]);
  if (search) params.set("q", search);
  const list = useData(postId ? null : "/api/posts?" + params, revision);
  if (postId) return <Reader key={postId} id={postId} tab={tab} commentId={commentId} />;
  return <>
    <Tabs items={boards} current={tab} label={text.select} />
    <div className="tool-row">
      <form className="actions search" onSubmit={event => {
        event.preventDefault(); setOffset(0); setSearch(new FormData(event.currentTarget).get("search").trim());
      }}>
        <input name="search" type="search" placeholder={text.search} aria-label={text.search} maxLength="100" defaultValue={search} />
        <button>{text.searchButton}</button>
      </form>
      {!publicSite && (tab === "community" || tab === "all") && <button className="solid" onClick={() => member ? setWriting(true) : openAccount("write")}>
        {member ? text.write : text.loginWrite}
      </button>}
      {publicSite && tab === "community" && <p className="quiet">{text.closed}</p>}
    </div>
    <Loaded query={list}>{data => <section className="panel list">
      {data.items.map(item => <a className="entry" key={item.id} href={"#" + tab + "/" + item.id}>
        <span className="meta"><Badge value={item.boardType} />{item.isPinned && text.pinned + " · "}{item.authorDisplayName} · {when(item.createdAt, false, language)}{originLabel(item, text.original)}
          {item.commentsEnabled && " · " + fill(text.comments, { n: item.commentCount })} · {text.public}</span>
        <strong lang={item.locale}>{item.title}</strong>
        {item.summary && <span className="quiet" lang={item.locale}>{item.summary}</span>}
      </a>)}
      {!data.items.length && <p className="empty">{search ? text.noResults : text.empty} <a className="text-action" href="#pages/contact">{text.contact}</a></p>}
      <Pager data={data} offset={offset} onChange={setOffset} />
    </section>}</Loaded>
    {member && writing && <Composer close={() => setWriting(false)} />}
  </>;
}

function ActivityList({ comments }) {
  const { member, revision, refresh, can, language } = useSite();
  const { mine: text, labels } = useText();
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
      refresh(text.postRemoved, result);
    });
  }
  return <section className="panel list">
    <ErrorLine error={task.error} />
    <Loaded query={data}>{page => <>
      {!page.items.length && <p className="empty">{comments ? text.noComments : text.noPosts}</p>}
      {page.items.map(item => comments ? <Comment key={item.id} item={item} mine /> : <article key={item.id} className="list-row">
        <div className="meta"><Badge value={item.status} />{labels[item.board_type]} · {when(item.updated_at, false, language)}</div>
        <h3>{item.title ?? text.removedPost}</h3>
        {item.moderation_reason && <p className="quiet">{item.moderation_reason}</p>}
        <div className="actions">
          {item.status === "published" && <a href={"#" + boardFor(item.board_type) + "/" + item.id}>{text.view}</a>}
          {["draft","review","published"].includes(item.status) && (item.board_type === "community" || can("content:write")) &&
            <button onClick={() => startEdit(item)} disabled={task.busy}>{text.edit}</button>}
          {item.board_type === "community" && item.status !== "deleted" &&
            <Confirm onConfirm={() => remove(item)} disabled={task.busy} />}
        </div>
      </article>)}
      <Pager data={page} offset={offset} onChange={setOffset} />
    </>}</Loaded>
    {edit && <Composer item={edit} official={edit.boardType !== "community"} close={() => setEdit(null)} />}
  </section>;
}

export function Mine({ tab }) {
  const { member, openAccount } = useSite();
  const { mine: text, account, composer } = useText();
  const view = ["profile","comments"].includes(tab) ? tab : "posts";
  const [compose, setCompose] = useState(false);
  if (!member) return <Gate />;
  if (publicSite) return <div className="panel">
    <h2>{member.user.nickname}</h2><p>{account.language} · {member.user.preferredLanguage}</p>
    <button onClick={openAccount}>{text.editProfile}</button>
  </div>;
  return <>
    <Tabs label={text.select} items={{ "mine/posts": text.posts, "mine/comments": text.comments, "mine/profile": text.profile }} current={"mine/" + view} />
    <div className="tool-row"><a href="#community" className="text-action">{text.community}</a>
      <button className="solid" onClick={() => setCompose(true)}>{composer.create}</button>
    </div>
    {view === "profile" ? <div className="panel">
      <h2>{member.user.nickname}</h2><p>{account.language} · {member.user.preferredLanguage}</p>
      <button onClick={openAccount}>{text.editProfile}</button>
    </div> : <ActivityList key={view} comments={view === "comments"} />}
    {compose && <Composer close={() => setCompose(false)} saved={() => go("mine/posts")} />}
  </>;
}

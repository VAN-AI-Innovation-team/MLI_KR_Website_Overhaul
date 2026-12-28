import { useState } from "react";
import { copy, previewPath, previewPaths } from "../../../backend/demo/guide-copy.js";
import { useSite } from "./SiteProvider.jsx";
import { useData, useTask, write } from "./api.js";
import { Badge, Confirm, ErrorLine, Languages, Loaded, Pager } from "./ui.jsx";
import { go } from "./routes.js";

function Card({ item, originals }) {
  const { admin, refresh, language, can } = useSite();
  const [original, setOriginal] = useState(item?.originalId ?? "");
  const path = "/api/admin/knowledge" + (item ? "/" + item.id : "");
  const task = useTask();
  function save(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    body.validUntil = body.validUntil ? Date.parse(body.validUntil + "Z") / 1000 : null;
    if (item) body.version = item.version;
    else if (!original) delete body.originalId;
    task.run(async () => {
      const result = await write(admin, path, body, item ? "PATCH" : "POST");
      refresh("자료 초안을 저장했습니다.", result);
      go("admin/knowledge/" + result.id);
    });
  }
  function transition(action, extra = {}) {
    task.run(async () => {
      const result = await write(admin, path + "/" + action, { version: item.version, ...extra });
      refresh({submit: "자료 검수를 요청했습니다.", approve: "자료를 승인했습니다.", withdraw: "자료를 철회했습니다."}[action], result);
    });
  }
  return <article className="panel">
    <div className="section-top"><h2>{item ? "자료 검수" : "새 자료"}</h2>{item && <Badge value={item.status} />}</div>
    <form onSubmit={save} className="fields">
      <label>자료 제목<input name="title" maxLength="300" defaultValue={item?.title} required /></label>
      <div className="columns">
        <label>언어<select name="locale" defaultValue={item?.locale ?? language} disabled={!!item}><Languages /></select></label>
        <label>번역의 원본<select name="originalId" disabled={!!item} value={original} onChange={e => setOriginal(e.target.value)}>
          <option value="">이 자료가 원본입니다</option>
          {originals.map(o => <option key={o.id} value={o.id}>{o.title} · {o.locale}</option>)}
          {original && !originals.some(o => o.id === original) && <option value={original}>연결된 원본</option>}
        </select></label>
      </div>
      {!original && <>
        <label>원문 주소 (HTTPS)<input name="sourceUrl" type="url" maxLength="1800" required defaultValue={item?.sourceUrl} /></label>
        <div className="columns">
          <label>발행 주체<input name="publisher" maxLength="200" required defaultValue={item?.publisher} /></label>
          <label>자료 유형<select name="sourceType" defaultValue={item?.sourceType ?? "official"}>
            {Object.entries({ official: "공식 자료", cv: "공식 이력", paper: "논문", patent: "공개 특허", press: "보도자료", other: "기타" })
              .map(([key, title]) => <option key={key} value={key}>{title}</option>)}
          </select></label>
        </div>
        <label>원문 위치<input name="sourceLocator" maxLength="300" defaultValue={item?.sourceLocator} required /></label>
      </>}
      <label>검수할 발췌문<textarea name="body" rows="5" maxLength="2400" required defaultValue={item?.body} /></label>
      <label>인용 가능한 주장<textarea name="allowedClaims" rows="2" maxLength="600" defaultValue={item?.allowedClaims} /></label>
      <label>검색어<input name="keywords" maxLength="300" defaultValue={item?.keywords} /></label>
      <label>유효기한 (UTC)<input name="validUntil" type="datetime-local"
        defaultValue={item?.validUntil ? new Date(item.validUntil * 1000).toISOString().slice(0, 16) : ""} /></label>
      {item?.status === "approved" && <p className="quiet">수정해 초안으로 저장하면 승인과 공개가 해제됩니다.</p>}
      <div className="actions">
        <button className="solid" disabled={task.busy}>초안 저장</button>
        {item?.status === "draft" && <button type="button" disabled={task.busy} onClick={() => transition("submit")}>검수 요청</button>}
        {item && item.status !== "archived" && can("content:publish") &&
          <Confirm label="공개 철회" disabled={task.busy} onConfirm={() => transition("withdraw")} />}
      </div>
    </form>
    {item?.status === "review" && can("content:publish") && <form className="fields" onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      transition("approve", { approvalReference: data.get("reference"), rightsCleared: data.has("rights") });
    }}>
      <label>승인 근거<input name="reference" maxLength="300" required /></label>
      <label className="check"><input type="checkbox" name="rights" required />자료 사용 권한을 확인했습니다.</label>
      <button className="solid" disabled={task.busy}>자료 승인</button>
    </form>}
    <ErrorLine error={task.error} />
  </article>;
}

export function Knowledge({ id }) {
  const { revision } = useSite();
  const [offset, setOffset] = useState(0);
  const cards = useData("/api/admin/knowledge?limit=100&offset=" + offset, revision);
  const usage = useData("/api/admin/guide/usage", revision);
  const detail = useData(id ? "/api/admin/knowledge/" + id : null, revision);
  return <>
    <div className="tool-row">
      <Loaded query={usage}>{data => <p className="quiet">{data.enabled ?
        "오늘 모델 요청 " + data.requests + "건 · " + data.reservedNeurons + " / " + data.budgetNeurons + " Neurons"
        : "승인된 자료를 검색합니다."}</p>}</Loaded>
      <div className="actions"><a href="#materials">공개 자료 보기</a><a href="#admin/knowledge" className="solid">새 자료</a></div>
    </div>
    <Loaded query={cards}>{data => {
      const originals = data.items.filter(row => !row.originalId && row.status === "approved");
      return <div className="split">
        <div className="panel list">
          <div className="scroll-list">
            {data.items.map(row => <a className="entry" href={"#admin/knowledge/" + row.id} key={row.id}
              aria-current={id === row.id ? "true" : undefined}>
              <span className="meta"><Badge value={row.status} />{row.locale}</span><strong>{row.title}</strong>
            </a>)}
          </div>
          <Pager data={data} offset={offset} onChange={setOffset} limit={100} />
        </div>
        {id ? <Loaded query={detail}>{({ item }) => <Card key={item.id + item.version} item={item} originals={originals} />}</Loaded>
          : <Card originals={originals} />}
      </div>;
    }}</Loaded>
  </>;
}

export function Routes() {
  const { admin, refresh, revision, language } = useSite();
  const [locale, setLocale] = useState(language);
  const [key, setKey] = useState("guide");
  const task = useTask();
  const routes = useData("/api/admin/guide/routes?locale=" + locale, revision);
  return <article className="panel">
    <h2>가이드가 안내할 페이지</h2>
    <div className="columns">
      <label>언어<select value={locale} onChange={e => setLocale(e.target.value)}><Languages /></select></label>
      <label>메뉴<select value={key} onChange={e => setKey(e.target.value)}>
        {Object.keys(previewPaths).map(k => <option key={k} value={k}>{copy.ko.pages[k]}</option>)}
      </select></label>
    </div>
    <Loaded query={routes}>{data => {
      const route = data.items.find(r => r.key === key);
      return <form className="fields" key={key + locale + route?.version} onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        task.run(async () => {
          await write(admin, "/api/admin/guide/routes/" + key + "/" + locale, {
            ...Object.fromEntries(form), version: route?.version ?? 0, isActive: form.has("isActive"),
          }, "PUT");
          refresh("가이드 안내 경로를 저장했습니다.");
        });
      }}>
        <label>경로<input name="path" defaultValue={route?.path ?? previewPath(locale, key)} required /></label>
        <label>링크 이름<input name="label" defaultValue={route?.label ?? copy[locale].pages[key]} required /></label>
        <label>설명<input name="description" defaultValue={route?.description ?? ""} required /></label>
        <label>관련 검색어<input name="aliases" defaultValue={route?.aliases ?? ""} /></label>
        <label className="check"><input name="isActive" type="checkbox" defaultChecked={route?.isActive} /> 안내에 사용</label>
        <ErrorLine error={task.error} />
        <button disabled={task.busy} className="solid">안내 경로 저장</button>
      </form>;
    }}</Loaded>
  </article>;
}

import { useRef, useState } from "react";
import { LANGUAGES } from "../i18n/languages.js";
import { useSite } from "../site/SiteProvider.jsx";
import { publicSite } from "../site/publicSite.js";

const categories = {
  consultations: { individual: "개인 리더십 상담", organization: "조직·팀 프로그램", other: "기타 상담" },
  inquiries: { general: "일반 문의", press: "언론·취재", research: "연구·자료", partnership: "협업·제휴", site_issue: "사이트 이용" },
};

export default function IntakeForm({ kind, type, busy, onBusy, close }) {
  const { language, refresh, changeLanguage } = useSite();
  const [category, setCategory] = useState(type);
  const consultation = kind === "consultations";
  const form = useRef(null);
  const attempt = useRef(null);
  const [receipt, setReceipt] = useState("");
  const [error, setError] = useState("");

  if (publicSite) return <div className="dialog-body">
    <p className="dialog-callout" role="status">한국지부에서는 현재 {consultation ? "온라인 상담 신청을" : "온라인 문의를"} 받지 않습니다.</p>
    <p>{consultation ? "상담은 신청 후 담당자와 일정을 조율해 확정됩니다." : "교육과 연구 협업에 관한 문의는 본부 연락처를 참고해 주세요."}</p>
    <p><a href="https://maxwellleadership.institute/contact/" target="_blank" rel="noopener noreferrer">MLI 본부 문의 페이지 ↗</a></p>
  </div>;

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(form.current);
    onBusy(true);
    setError("");
    try {
      const settings = await fetch("/api/intake/config", { cache: "no-store", signal: AbortSignal.timeout(8000) });
      const config = await settings.json();
      if (!settings.ok || !config.configured || config.siteKey !== "isolated-local-site-key") {
        setError("현재 접수할 수 없습니다. 잠시 후 다시 시도해 주세요.");
        return;
      }
      const body = {
        name: fields.get("name"),
        email: fields.get("email"),
        preferredLanguage: language,
        consent: { privacy: fields.has("privacy"), privacyVersion: config.privacyVersion },
        turnstileToken: config.actions[kind] + ":" + crypto.randomUUID(),
      };
      if (consultation) {
        body.consultationType = fields.get("type");
        body.topic = fields.get("message");
        body.phone = fields.get("phone") || null;
        body.organization = fields.get("organization") || null;
        body.jobTitle = fields.get("jobTitle") || null;
        body.preferredTimezone = "Asia/Seoul";
        for (const key of ["preferredTime1", "preferredTime2"]) {
          const value = fields.get(key);
          body[key] = value ? Date.parse(value + "+09:00") / 1000 : null;
        }
        if (fields.has("marketing")) {
          body.consent.marketing = true;
          body.consent.marketingVersion = config.marketingVersion;
        }
      } else {
        body.inquiryType = fields.get("type");
        body.message = fields.get("message");
      }
      // A lost response can be retried with the original key until the form changes.
      attempt.current ??= crypto.randomUUID();
      const response = await fetch(consultation ? "/api/consultations" : "/api/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": attempt.current },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
      const result = await response.json();
      if (response.ok && result.receiptNumber) {
        setReceipt(result.receiptNumber);
        refresh();
      } else if (result.error === "PREFERRED_TIME_IN_PAST") {
        setError("희망 일시는 지금보다 이후로 선택해 주세요.");
      } else if (result.error === "INVALID_PHONE") {
        setError("연락처 형식을 확인해 주세요.");
      } else if (response.status === 429) {
        setError("접수가 많아 잠시 후 다시 시도해 주세요.");
      } else if (response.status === 503) {
        setError("접수가 완료되지 않았습니다. 신규 접수를 일시 중단했습니다. 잠시 후 같은 내용으로 다시 시도해 주세요.");
      } else if (response.status === 400) {
        setError("이름과 이메일, 내용을 확인해 주세요.");
      } else {
        setError("접수 여부를 확인할 수 없습니다. 같은 내용으로 다시 시도해 주세요.");
      }
    } catch {
      setError("서버 응답을 확인할 수 없습니다. 같은 내용으로 다시 시도해 주세요.");
    } finally {
      onBusy(false);
    }
  }

  if (receipt) {
    return (
      <div className="site-receipt" role="status">
        <p>{consultation ? "상담 신청을 접수했습니다. 일정은 운영자가 확인한 후 확정됩니다." : "문의를 접수했습니다."}</p>
        <strong>접수번호 {receipt}</strong>
        <button className="button button--primary" type="button" onClick={close}>확인</button>
      </div>
    );
  }

  return (
    <form ref={form} className="site-intake" onSubmit={submit} onInput={() => { attempt.current = null; }}>
      <fieldset disabled={busy}>
        <div className="intake-person">
          <label>이름<input name="name" maxLength={100} autoComplete="off" required /></label>
          <label>이메일<input name="email" type="email" maxLength={254} autoComplete="off" required /></label>
        </div>
        <label>{consultation ? "상담 유형" : "문의 유형"}
          <select name="type" value={category} onChange={e => setCategory(e.target.value)}>
            {Object.entries(categories[kind]).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </label>
        <label>회신 언어<select value={language} onChange={event => changeLanguage(event.target.value)}>
          {LANGUAGES.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
        </select></label>
        <label>{consultation ? "관심 주제와 상황" : "문의 내용"}
          <textarea name="message" rows="3" maxLength={5000} required />
        </label>
        <p className="intake-tip">건강·금융 정보나 다른 사람의 개인정보는 적지 마세요.</p>
        {consultation && <>
          <div className="intake-person intake-dates">
            <label>희망 일정 1순위<input name="preferredTime1" type="datetime-local" /></label>
            <label>희망 일정 2순위<input name="preferredTime2" type="datetime-local" /></label>
          </div>
          <p className="intake-tip">희망 일정은 선택 사항입니다. 한국시간(Asia/Seoul)으로 입력해 주세요. 접수 후 협의하여 일정을 확정합니다.</p>
          {category === "organization" && <>
            <div className="intake-person">
              <label>소속 (선택)<input name="organization" maxLength="200" autoComplete="off" /></label>
              <label>직무 (선택)<input name="jobTitle" maxLength="100" autoComplete="off" /></label>
            </div>
            <label>연락처 (선택)<input type="tel" name="phone" maxLength="40" autoComplete="off" /></label>
          </>}
        </>}
        <label className="intake-privacy">
          <input type="checkbox" name="privacy" required />
          (필수) 접수와 회신을 위해 이름·이메일·유형·내용·회신 언어와 입력한 선택 항목을 서버 종료 시까지 저장하는 데 동의합니다. 거부하면 접수할 수 없습니다.
        </label>
        {consultation && <label className="intake-privacy">
          <input type="checkbox" name="marketing" />
          (선택) 이메일로 MLI 소식을 받는 데 동의합니다.
        </label>}
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="button button--primary">
          {busy ? "접수 중…" : consultation ? "상담 신청 접수하기" : "문의 접수하기"}
        </button>
      </fieldset>
    </form>
  );
}

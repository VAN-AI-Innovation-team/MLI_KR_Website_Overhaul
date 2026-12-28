import { useId, useRef, useState } from "react";
import { LANGUAGES } from "../i18n/languages.js";
import { useSite } from "../site/SiteProvider.jsx";
import { publicSite } from "../site/publicSite.js";
import { useText } from "../i18n/index.js";
import { HEADQUARTERS_CONTACT } from "../data/sources.js";
import ExternalLink from "./ExternalLink.jsx";

function problem(field, invalid) {
  if (field.type === "checkbox") return field.checked || !field.required ? "" : invalid.consent;
  if (field.required && !field.value.trim()) return invalid.required;
  if (field.validity.typeMismatch && field.type === "email") return invalid.email;
  return field.validity.valid ? "" : invalid.other;
}

function Problem({ id, message }) {
  return message ? <span className="field-error" id={id}>{message}</span> : null;
}

export default function IntakeForm({ kind, type, busy, onBusy, close }) {
  const { language, refresh } = useSite();
  const { intake: text, common } = useText();
  // The reply language starts from the page language but never changes the page itself.
  const [replyLanguage, setReplyLanguage] = useState(language);
  const [invalid, setInvalid] = useState({});
  const prefix = useId();
  const problemProps = name => ({ id: prefix + name, message: invalid[name] });
  const [category, setCategory] = useState(type);
  const consultation = kind === "consultations";
  const form = useRef(null);
  const attempt = useRef(null);
  const [receipt, setReceipt] = useState("");
  const [error, setError] = useState("");

  if (publicSite) return <div className="dialog-body">
    <p className="dialog-callout" role="status">{consultation ? text.closedConsultation : text.closedInquiry}</p>
    <p>{consultation ? text.closedConsultationText : text.closedInquiryText}</p>
    <p><ExternalLink href={HEADQUARTERS_CONTACT}>{text.headquarters}</ExternalLink></p>
  </div>;

  function described(name) {
    return invalid[name] ? { "aria-invalid": true, "aria-describedby": prefix + name } : {};
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const problems = {};
    for (const field of form.current.elements) {
      const message = field.name && problem(field, text.invalid);
      if (message) problems[field.name] = message;
    }
    setInvalid(problems);
    const first = Object.keys(problems)[0];
    if (first) {
      setError(text.invalid.summary);
      form.current.elements.namedItem(first).focus();
      return;
    }
    const fields = new FormData(form.current);
    onBusy(true);
    setError("");
    try {
      const settings = await fetch("/api/intake/config", { cache: "no-store", signal: AbortSignal.timeout(8000) });
      const config = await settings.json();
      if (!settings.ok || !config.configured || config.siteKey !== "isolated-local-site-key") {
        setError(text.errors.unavailable);
        return;
      }
      const body = {
        name: fields.get("name"),
        email: fields.get("email"),
        preferredLanguage: replyLanguage,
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
        setError(text.errors.past);
      } else if (result.error === "INVALID_PHONE") {
        setError(text.errors.phone);
      } else if (response.status === 429) {
        setError(text.errors.busy);
      } else if (response.status === 503) {
        setError(text.errors.paused);
      } else if (response.status === 400) {
        setError(text.errors.fields);
      } else {
        setError(text.errors.unknown);
      }
    } catch {
      setError(text.errors.network);
    } finally {
      onBusy(false);
    }
  }

  if (receipt) {
    return (
      <div className="site-receipt" role="status">
        <p>{consultation ? text.receivedConsultation : text.receivedInquiry}</p>
        <strong>{text.receipt} {receipt}</strong>
        <button className="button button--primary" type="button" onClick={close}>{common.confirm}</button>
      </div>
    );
  }

  return (
    <form ref={form} className="site-intake" noValidate onSubmit={submit} onInput={event => {
      attempt.current = null;
      const { name } = event.target;
      if (invalid[name]) setInvalid(({ [name]: _, ...rest }) => rest);
    }}>
      <fieldset disabled={busy}>
        <div className="intake-person">
          <label>{text.name}<input name="name" maxLength={100} autoComplete="name" required {...described("name")} /><Problem {...problemProps("name")} /></label>
          <label>{text.email}<input name="email" type="email" maxLength={254} autoComplete="email" required {...described("email")} /><Problem {...problemProps("email")} /></label>
        </div>
        <label>{consultation ? text.consultationType : text.inquiryType}
          <select name="type" value={category} onChange={e => setCategory(e.target.value)}>
            {Object.entries(consultation ? text.consultationTypes : text.inquiryTypes).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </label>
        <label>{text.replyLanguage}<select value={replyLanguage} onChange={event => setReplyLanguage(event.target.value)}>
          {LANGUAGES.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
        </select></label>
        <label>{consultation ? text.topic : text.message}
          <textarea name="message" rows="4" maxLength={5000} required {...described("message")} />
          <Problem {...problemProps("message")} />
        </label>
        <p className="intake-tip">{text.tip}</p>
        {consultation && <>
          <div className="intake-person intake-dates">
            <label>{text.time1}<input name="preferredTime1" type="datetime-local" /></label>
            <label>{text.time2}<input name="preferredTime2" type="datetime-local" /></label>
          </div>
          <p className="intake-tip">{text.timeTip}</p>
          {category === "organization" && <>
            <div className="intake-person">
              <label>{text.organization}<input name="organization" maxLength="200" autoComplete="off" /></label>
              <label>{text.jobTitle}<input name="jobTitle" maxLength="100" autoComplete="off" /></label>
            </div>
            <label>{text.phone}<input type="tel" name="phone" maxLength="40" autoComplete="off" /></label>
          </>}
        </>}
        <label className="intake-privacy">
          <input type="checkbox" name="privacy" required {...described("privacy")} />
          <span>{text.privacy} <Problem {...problemProps("privacy")} /></span>
        </label>
        {consultation && <label className="intake-privacy">
          <input type="checkbox" name="marketing" />
          {text.marketing}
        </label>}
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="button button--primary">
          {busy ? text.submitting : consultation ? text.submitConsultation : text.submitInquiry}
        </button>
      </fieldset>
    </form>
  );
}

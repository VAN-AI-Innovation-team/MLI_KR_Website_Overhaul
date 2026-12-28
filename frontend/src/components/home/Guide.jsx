import { useEffect, useRef, useState } from "react";
import { copy } from "../../../../backend/demo/guide-copy.js";
import { consumeEvents } from "../../../../backend/demo/guide-stream.js";
import { useInfoDialog } from "../InfoDialog.jsx";
import { guideTarget } from "../../site/routes.js";
import { publicAnswer, publicSite } from "../../site/publicSite.js";
import { useSite } from "../../site/SiteProvider.jsx";
import Intro from "./Intro.jsx";

const modes = ["auto", "reflection", "theory", "navigation"];
const controls = {
  ko: ["자동", "고민 상담", "이론 탐색", "사이트 안내", "새 대화", "오류 신고"],
  en: ["Auto", "Reflection", "Theory", "Site help", "New chat", "Report an issue"],
  "zh-CN": ["自动", "倾诉", "理论探索", "网站导航", "新对话", "报告问题"],
  es: ["Auto", "Reflexión", "Teoría", "Navegación", "Nuevo chat", "Informar de un error"],
  fr: ["Auto", "Réflexion", "Théorie", "Navigation", "Nouvelle discussion", "Signaler une erreur"],
  ja: ["自動", "悩み相談", "理論を探す", "サイト案内", "新しい会話", "不具合の報告"],
};

function GuideLink({ link }) {
  const dialog = useInfoDialog();
  const { changeLanguage, openAccount, member } = useSite();
  const target = guideTarget(link.path);
  if (!target) return null;
  const dest = new URLSearchParams(link.path.split("?")[1]).get("next");
  const mine = target.page === "login" && ["/me/posts","/me/comments"].includes(dest);
  return <a className="guide-route" href={mine ? "#mine/" + dest.split("/")[2] : "#" + target.hash} onClick={event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (target.language) changeLanguage(target.language);
    if (target.page === "login" && !mine) { event.preventDefault(); openAccount(); return; }
    if (target.page === "consultation" || target.page === "inquiry") {
      event.preventDefault();
      dialog.open(target.page);
    }
  }}>{mine && !member && link.label.startsWith("내 ") ? "로그인 후 " : ""}{link.label} →</a>;
}

function Result({ result }) {
  const words = copy[result.language];
  const meta = result.meta;
  return (
    <article className="guide-answer" lang={result.language}>
      <h2>{result.question}</h2>
      {result.pending && !meta && <p role="status">{words.working}</p>}
      {result.message && <p role="status">{result.message}</p>}
      {meta?.reason === "AI_LIMIT" && <p>{words.limit}</p>}
      {result.paragraphs.map((paragraph, index) => (
        <p key={index} lang={meta?.locale}>{paragraph}</p>
      ))}
      {meta?.sources.length > 0 && (
        <div className="guide-sources">
          <h3>{words.sources}</h3>
          {meta.sources.map((source) => (
            <details key={source.id} lang={source.locale}>
              <summary>{source.title}</summary>
              <blockquote>{source.quote}</blockquote>
              <small>{source.publisher} · {source.sourceLocator}</small>
              {source.sourceUrl?.startsWith("https://") && source.sourceUrl !== "https://example.com/" && (
                <a href={source.sourceUrl} target="_blank" rel="noopener noreferrer"> {new URL(source.sourceUrl).hostname} ↗</a>
              )}
            </details>
          ))}
        </div>
      )}
      {meta?.links.filter((link) => link.path.startsWith("/") && !link.path.startsWith("//")).map((link) => (
        <GuideLink key={link.path} link={link} />
      ))}
      {result.message && <a className="guide-route" href="#faq">FAQ →</a>}
    </article>
  );
}

export default function Guide({ question, onQuestion, language, autoPlay }) {
  const words = copy[language];
  const dialog = useInfoDialog();
  const [intent, setIntent] = useState("auto");
  const names = controls[language];
  const prompts = language === "ko" ? ["진로를 정할 때 무엇부터 살펴볼까요?", "팀 갈등을 어떻게 풀까요?", "LGT란 무엇인가요?", "상담은 어디서 신청하나요?"] : words.prompts;
  const input = useRef(null);
  const results = useRef(null);
  const request = useRef(null);
  const [answers, setAnswers] = useState([]);
  const waiting = answers.at(-1)?.pending;
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (waiting) results.current?.scrollIntoView({ block: "nearest" });
  }, [waiting]);

  function choose(prompt) {
    onQuestion(prompt);
    input.current?.focus();
  }

  async function ask(event) {
    event.preventDefault();
    const prompt = question.trim();
    if (!prompt || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const history = answers.filter((item) => !item.message).slice(-2)
      .map((item) => Array.from(item.question).slice(0, 200).join(""));
    const previous = answers.slice(-5);
    let current = { question: prompt, language, pending: true, paragraphs: [] };
    function update(changes) {
      current = { ...current, ...changes };
      setAnswers([...previous, current]);
    }
    update({});
    onQuestion("");
    try {
      if (publicSite) {
        update(publicAnswer(prompt, language, intent));
        requestAnimationFrame(() => results.current?.scrollIntoView({ block: "nearest" }));
        return;
      }
      const response = await fetch("/api/guide/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ question: prompt, locale: language, stream: true, history, intent }),
        signal: controller.signal,
      });
      await consumeEvents(response, (type, data) => {
        if (type === "meta") update({ meta: data });
        if (type === "delta") update({ paragraphs: [...current.paragraphs, data.text] });
      });
      update({ pending: false });
    } catch {
      update({ pending: false, message: controller.signal.aborted ? words.stopped : words.failure });
    } finally {
      request.current = null;
    }
  }

  return (
    <section className="guide-hero" id="chat" aria-labelledby="guide-heading" lang={language}>
      <Intro language={language} autoPlay={autoPlay} />
      <div className="container guide-inner">
        <h1 id="guide-heading">{language === "ko" ? "어떤 선택 앞에 서 있나요?" : words.heading}</h1>
        <p className="guide-lead">{words.lead}</p>
        <div className="guide-examples guide-modes">
          {modes.map((mode,i) => <button type="button" key={mode} onClick={() => setIntent(mode)}
            aria-pressed={mode === intent}>{names[i]}</button>)}
        </div>
        <form className="guide-form" onSubmit={ask}>
          <label className="sr-only" htmlFor="guide-question">{words.question}</label>
          <textarea ref={input} id="guide-question" rows="2" maxLength="1000" required
            value={question} placeholder={words.placeholder} onChange={(event) => onQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                event.preventDefault();
                event.currentTarget.form.requestSubmit();
              }
            }} />
          <div className="guide-controls">
            <a href="#materials">{words.pages.theory} →</a>
            <a href="#faq">FAQ →</a>
            {waiting ? (
              <button type="button" className="button button--outline" onClick={() => request.current?.abort()}>{words.stop}</button>
            ) : (
              <button type="submit" className="button button--primary" disabled={!question.trim()}>{words.send} <span aria-hidden="true">↑</span></button>
            )}
          </div>
        </form>
        <div className="guide-examples">
          {prompts.map((prompt) => <button type="button" key={prompt} onClick={() => choose(prompt)}>{prompt}</button>)}
        </div>
        <p className="guide-context">{publicSite
          ? (language === "ko" ? "MLI 자료 가이드 · 질문에 맞는 공개 자료와 메뉴를 찾아드려요." : "MLI · " + words.searchOnly)
          : (language === "ko" ? "MLI AI 가이드 · 승인된 자료를 바탕으로 안내합니다. Nance 본인의 답변이 아닙니다." : "MLI AI Guide")}
          <br/>{words.privacy}</p>
        {answers.length > 0 && (
          <div className="guide-results" ref={results}>
            <div aria-live="polite" aria-busy={Boolean(waiting)}>
              {answers.toReversed().map((answer, index) => <Result key={answers.length - index + answer.question} result={answer} />)}
            </div>
            {!waiting && (
              <div className="guide-tools">
                {answers.at(-1).message && <button type="button" onClick={() => choose(answers.at(-1).question)}>{words.retry}</button>}
                <button type="button" onClick={() => dialog.open("issue")}>{names[5]}</button>
                <button type="button" onClick={() => { setAnswers([]); setIntent("auto"); choose(""); }}>{names[4]} · {words.clear}</button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

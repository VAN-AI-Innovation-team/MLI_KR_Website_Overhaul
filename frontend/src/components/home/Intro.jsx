import { useEffect, useState } from "react";
import "../../styles/intro.css";

const wording = {
  ko: ["도덕성 · 지혜 · 이해 · 지식 · 목적", "인트로 건너뛰기", "인트로 다시 보기"],
  en: ["Morality · Wisdom · Understanding · Knowledge · Purpose", "Skip intro", "Replay intro"],
  "zh-CN": ["道德 · 智慧 · 理解 · 知识 · 目标", "跳过开场", "重播开场"],
  es: ["Moralidad · Sabiduría · Comprensión · Conocimiento · Propósito", "Saltar intro", "Repetir intro"],
  fr: ["Moralité · Sagesse · Compréhension · Connaissance · But", "Passer l’intro", "Revoir l’intro"],
  ja: ["道徳性 · 知恵 · 理解 · 知識 · 目的", "イントロをスキップ", "もう一度見る"],
};
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)");
const sessionKey = "mli-intro-seen";
const dots = Array.from({ length: 120 }, (_, i) => {
  const theta = Math.PI * (i % 24) / 12;
  const radius = 112 + (i % 5) * 24;
  return <circle key={i} cx={radius * Math.cos(theta)} cy={radius * Math.sin(theta)} r={i % 6 ? 1 : 2} />;
});

export default function Intro({ language, autoPlay }) {
  const [running, setRunning] = useState(() => {
    try { return autoPlay && !reduced().matches && !sessionStorage.getItem(sessionKey); }
    catch { return false; }
  });
  const [phrase, skip, replay] = wording[language];
  useEffect(() => {
    if (!running) return;
    try { sessionStorage.setItem(sessionKey, "1"); } catch { /* Storage is optional. */ }
    const motion = reduced();
    const finish = () => setRunning(false);
    const navigate = e => {
      if (e.target.closest("a, .main-nav button, .session-links button, .mobile-action-bar button, .guide-inner")) finish();
    };
    const events = ["wheel", "touchmove", "scroll", "hashchange", "popstate"];
    events.forEach(name => window.addEventListener(name, finish, { passive: true }));
    document.addEventListener("click", navigate);
    document.addEventListener("focusin", navigate);
    motion.addEventListener("change", finish);
    const timer = window.setTimeout(finish, 6500);
    return () => {
      clearTimeout(timer);
      motion.removeEventListener("change", finish);
      document.removeEventListener("click", navigate);
      document.removeEventListener("focusin", navigate);
      events.forEach(name => window.removeEventListener(name, finish));
    };
  }, [running]);
  return <>
    {running && <div className="intro-sequence" aria-hidden="true">
      <svg viewBox="-400 -250 800 500" focusable="false">
        <g className="intro-dots">{dots}</g>
        <g className="intro-orbits">
          {[0,36,72,108,144].map(angle =>
            <ellipse key={angle} rx="221" ry="109" transform={"rotate(" + angle + ")"} />)}
        </g>
        <path className="intro-thread" d="M-340 0H340" />
      </svg>
      <p className="intro-name">MLI</p>
      <p className="intro-ideas">{phrase}</p>
    </div>}
    <button type="button" className="intro-control" onClick={() => {
      if (!running && !reduced().matches) setRunning(true);
      else {
        setRunning(false);
        document.getElementById("guide-question")?.focus({ preventScroll: true });
      }
    }}>{running ? skip : replay} <span aria-hidden="true">{running ? "↘" : "↺"}</span></button>
  </>;
}

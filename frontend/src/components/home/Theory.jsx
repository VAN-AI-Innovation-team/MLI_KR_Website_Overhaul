import { useRef, useState } from "react";
import { PERSPECTIVES } from "../../data/perspectives.js";
import { fill, useText } from "../../i18n/index.js";
import ExternalLink from "../ExternalLink.jsx";
import KoreanOriginal from "../KoreanOriginal.jsx";

// 02 / LGT & SULT: 다섯 가지 관점 (시안 #theory 와 탭 동작을 옮김)
// 탭은 클릭·방향키·Home·End 로 움직인다.
export default function Theory({ onAsk }) {
  const { theory } = useText();
  const [index, setIndex] = useState(0);
  const tabRefs = useRef([]);
  const item = PERSPECTIVES[index];

  const select = (next, focus = false) => {
    setIndex(next);
    if (focus) tabRefs.current[next]?.focus();
  };

  const onKeyDown = (event) => {
    const count = PERSPECTIVES.length;
    let next;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % count;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + count) % count;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = count - 1;
    if (next !== undefined) {
      event.preventDefault();
      select(next, true);
    }
  };

  return (
    <section className="theory dark-section" id="theory" aria-labelledby="theory-title">
      <div className="wrap">
        <div className="section-kicker">
          <span>02 / LGT &amp; SULT</span>
          <ExternalLink href="https://kenneth-maxwell-nance.com/leadership-holy-grail-leaderships-grand-theory/">{theory.source}</ExternalLink>
        </div>
        <div className="section-heading">
          <h2 id="theory-title">
            {theory.title[0]}
            <br />
            <span className="serif">{theory.title[1]}</span>
          </h2>
          <div className="heading-copy">
            <p lang="ko">
              LGT는 Nance가 제안한 리더십의 일반 이론입니다.
              <br />
              SULT는 그와 관련된 지속 가능·불가능 리더십 모델입니다.
            </p>
            <p>{theory.note}</p>
            <KoreanOriginal />
            <a className="text-link" href="#materials">{theory.library} <span aria-hidden="true">→</span></a>
          </div>
        </div>
        <div className="theory-grid">
          <div className="theory-visual">
            <svg viewBox="0 0 480 410" role="img" aria-label={theory.diagram}>
              <defs>
                <radialGradient id="halo">
                  <stop stopColor="#72d7f2" stopOpacity=".16" />
                  <stop offset="1" stopColor="#72d7f2" stopOpacity="0" />
                </radialGradient>
              </defs>
              <circle cx="240" cy="205" r="190" fill="url(#halo)" />
              <circle className="diagram-orbit" cx="240" cy="205" r="150" />
              <circle className="inner-orbit" cx="240" cy="205" r="105" />
              <g className="diagram-links">
                <path d="M240 205 240 55M240 205 383 159M240 205 328 326M240 205 152 326M240 205 97 159" />
              </g>
              <path className="diagram-pentagon" d="M240 55 383 159 328 326 152 326 97 159Z" />
              <g className="diagram-center">
                <circle cx="240" cy="205" r="43" />
                <text x="240" y="202">LGT</text>
                <text className="diagram-sub" x="240" y="222">PERSPECTIVES</text>
              </g>
              <g className="diagram-nodes">
                {[
                  [240, 55],
                  [383, 159],
                  [328, 326],
                  [152, 326],
                  [97, 159],
                ].map(([cx, cy], i) => (
                  <circle key={i} className={i === index ? "selected" : undefined} cx={cx} cy={cy} r="7" />
                ))}
              </g>
              <g className="diagram-labels">
                <text x="240" y="30">MORALITY</text>
                <text x="420" y="145">WISDOM</text>
                <text x="350" y="358">UNDERSTANDING</text>
                <text x="120" y="358">KNOWLEDGE</text>
                <text x="57" y="145">PURPOSE</text>
              </g>
            </svg>
            <p>{theory.diagramNote}</p>
          </div>
          <div className="theory-explorer">
            <div className="theory-tabs" role="tablist" aria-label={theory.tabs} onKeyDown={onKeyDown}>
              {PERSPECTIVES.map((perspective, i) => (
                <button
                  key={perspective.en}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`perspective-${i}`}
                  aria-controls="perspective-panel"
                  aria-selected={i === index}
                  tabIndex={i === index ? 0 : -1}
                  onClick={() => select(i)}
                >
                  <span>{String(i + 1).padStart(2, "0")}</span>
                  {theory.names[i]}
                </button>
              ))}
            </div>
            {/* key 가 바뀌면 패널이 새로 만들어져 전환 애니메이션이 다시 재생된다 */}
            <div
              key={index}
              className="perspective-panel changing"
              id="perspective-panel"
              role="tabpanel"
              aria-labelledby={`perspective-${index}`}
            >
              <p className="eyebrow">{item.en}</p>
              <h3 lang="ko">
                {item.title[0]}
                <br />
                {item.title[1]}
              </h3>
              <p lang="ko">{item.question}</p>
              <button type="button" className="text-link" onClick={() => onAsk?.(theory.prompt ? fill(theory.prompt, { name: theory.names[index] }) : item.prompt)}>
                {theory.ask} <span aria-hidden="true">→</span>
              </button>
              <ExternalLink className="source-note source-anchor" href="https://patents.justia.com/patent/20240087069">{theory.reference}</ExternalLink>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

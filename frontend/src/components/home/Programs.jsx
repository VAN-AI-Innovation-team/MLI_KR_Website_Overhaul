import { useInfoDialog } from "../InfoDialog.jsx";

// 04 / 교육·상담 세 가지 진입점 (시안 #programs). 제공 범위·일정·비용은 확정 전이라 "기획 중"으로 표시한다.
const PROGRAMS = [
  {
    number: "01",
    title: "개인의 질문",
    text: "진로와 관계, 나의 리더십을 탐색하는 시간.",
    form: "consultation",
    label: "개인 진로·리더십 상담 신청",
  },
  {
    number: "02",
    title: "조직의 과제",
    text: "팀의 갈등과 조직의 방향을 함께 살펴봅니다.",
    form: "organization",
    label: "팀·조직 교육 상담 신청",
  },
  {
    number: "03",
    title: "연구와 협업",
    text: "리더십 연구와 교육의 연결 가능성을 찾습니다.",
    form: "research",
    label: "연구·기관 협업 문의",
  },
];

export default function Programs() {
  const dialog = useInfoDialog();

  return (
    <section className="programs light-section" id="programs" aria-labelledby="programs-title">
      <div className="wrap">
        <div className="section-kicker">
          <span>04 / LEARN &amp; CONNECT</span>
          <span>FROM QUESTIONS TO ACTION</span>
        </div>
        <div className="section-heading">
          <h2 id="programs-title">
            질문을 넘어,
            <br />
            <span className="serif">다음 단계로.</span>
          </h2>
          <p>
            개인·조직·연구 협업을 위한 세 가지 진입점입니다.
            <br />
            현재는 기획 분류이며, 제공 범위·일정·비용은 확정 전입니다.
          </p>
        </div>
        <div className="program-list">
          {PROGRAMS.map((program) => (
            <article key={program.number}>
              <span className="program-number">{program.number}</span>
              <div>
                <span className="outline-tag">기획 중</span>
                <h3>{program.title}</h3>
                <p>{program.text}</p>
              </div>
              <button
                type="button"
                className="round-button"
                aria-label={program.label}
                onClick={() => dialog.open(program.form)}
              >
                ↗
              </button>
            </article>
          ))}
        </div>
        <a
          className="text-link academy-link"
          href="https://lgt.academy/"
          target="_blank"
          rel="noopener noreferrer"
        >
          기존 LGT Academy 교육 사이트 살펴보기 <span aria-hidden="true">↗</span>
        </a>
      </div>
    </section>
  );
}

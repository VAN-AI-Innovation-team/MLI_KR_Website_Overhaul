// 01 / ABOUT MLI (시안 #about 를 그대로 옮김)
export default function About() {
  return (
    <section className="about light-section" id="about" aria-labelledby="about-title">
      <div className="wrap">
        <div className="section-kicker">
          <span>01 / ABOUT MLI</span>
          <span>THEORY → RESEARCH → PRACTICE</span>
        </div>
        <div className="about-grid">
          <div>
            <h2 id="about-title">
              이론과 삶 사이에,
              <br />
              <span className="serif">질문이라는 접점.</span>
            </h2>
            <div className="connection-art" aria-hidden="true">
              <span>사람</span>
              <i />
              <span>원칙</span>
              <i />
              <span>실천</span>
            </div>
          </div>
          <div className="about-copy">
            <p className="large-copy">
              리더십은 직책을 넘어,
              <br />
              사람에게 미치는 영향에서 시작됩니다.
            </p>
            <p>
              MLI 한국지부는 Maxwell Leadership Institute의 연구와 Kenneth-Maxwell Nance의 LGT·SULT 자료를
              한국어로 소개합니다. 연구 원문을 읽고 교육과 협업에 관한 정보를 찾아보세요.
            </p>
            <a
              className="text-link"
              href="https://maxwellleadership.institute/about-maxwell-leadership-institute-mli/"
              target="_blank"
              rel="noopener noreferrer"
            >
              MLI 기관 소개 원문 <span aria-hidden="true">↗</span>
            </a>
            <p className="source-note">한국지부 명칭·본부와의 관계·운영 정보는 최종 확인 전입니다.</p>
          </div>
        </div>
        <div className="principles-line">
          <div>
            <span>01</span>
            <p>사람을 이해하고</p>
          </div>
          <div>
            <span>02</span>
            <p>원칙을 탐색하고</p>
          </div>
          <div>
            <span>03</span>
            <p>다음 행동을 발견합니다</p>
          </div>
        </div>
      </div>
    </section>
  );
}

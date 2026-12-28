// 03 / 인물 소개
export default function Profile() {
  return (
    <section className="profile light-section" id="profile" aria-labelledby="profile-title">
      <div className="wrap">
        <div className="section-kicker">
          <span>03 / THE PERSON BEHIND THE THEORY</span>
          <span>RESEARCH &amp; PRACTICE</span>
        </div>
        <div className="profile-grid">
          <div>
            <p className="eyebrow">LEADERSHIP SCHOLAR–PRACTITIONER</p>
            <h2 id="profile-title">
              Kenneth-Maxwell
              <br />
              <span className="serif">Nance</span>
            </h2>
          </div>
          <div>
            <p className="profile-intro">LGT를 제안한 리더십 연구·실천가</p>
            <p className="body-copy">
              리더십의 실패와 지속 가능성을 연구하며, 이론을 개인과 조직의 실천에 연결하는 활동을 소개합니다. 상세 경력과
              학력은 최신 공개 프로필 및 승인 자료를 대조해 반영할 예정입니다.
            </p>
            <a
              className="text-link"
              href="https://kenneth-maxwell-nance.com/about-kenneth-maxwell/"
              target="_blank"
              rel="noopener noreferrer"
            >
              공개 프로필 원문 <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

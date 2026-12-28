import { useInfoDialog } from "../InfoDialog.jsx";

export default function Contact() {
  const dialog = useInfoDialog();

  return (
    <section className="contact dark-section" id="contact" aria-labelledby="contact-title">
      <div className="wrap">
        <div className="section-kicker">
          <span>06 / START A CONVERSATION</span>
          <span>함께 찾는 더 나은 방향</span>
        </div>
        <div className="contact-content">
          <h2 id="contact-title">
            당신의 질문에서,
            <br />
            <span className="serif">다음 가능성으로.</span>
          </h2>
          <div>
            <p>
              교육, 언론 취재, 연구 협업에 관한 문의를 남겨 주세요.
            </p>
            <button type="button" className="primary-button" onClick={() => dialog.open("inquiry")}>
              Contact 문의 <span aria-hidden="true">↗</span>
            </button>
            <a className="text-link" href="https://maxwellleadership.institute/contact/" target="_blank" rel="noopener noreferrer">
              MLI 본부 문의 (외부 사이트) <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

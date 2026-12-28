import { useText } from "../i18n/index.js";

// 외부 사이트 링크. 화면읽기 도구에는 새 창으로 열린다는 사실을 알린다.
export default function ExternalLink({ children, className, href }) {
  const text = useText();
  return <a className={className} href={href} target="_blank" rel="noopener noreferrer">
    {children} <span aria-hidden="true">↗</span><span className="sr-only"> ({text.common.newWindow})</span>
  </a>;
}

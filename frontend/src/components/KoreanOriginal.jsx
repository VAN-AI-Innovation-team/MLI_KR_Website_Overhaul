import { useText } from "../i18n/index.js";

// 이론·인물 문안은 번역 사용 승인 전이라 한국어 원문을 그대로 보여 준다.
export default function KoreanOriginal() {
  const { common } = useText();
  return common.original ? <p className="original-note">{common.original}</p> : null;
}

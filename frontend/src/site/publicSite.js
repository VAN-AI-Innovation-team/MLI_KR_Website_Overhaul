import { currentText } from "../i18n/index.js";
import { PERSPECTIVES } from "../data/perspectives.js";

// Only the resource library and read-only boards are static.
export const publicSite = import.meta.env?.MODE === "public-site";

// Keep the clipboard payload independent of profile fields and session data.
export function verificationText({ username, id }, labels) {
  if (typeof username !== "string" || !/^[a-z0-9_]{4,32}$/.test(username)
    || typeof id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) return null;
  return `${labels.loginName}: ${username}\n${labels.identifier}: ${id}`;
}

const theory = {
  id: "lgt-sult", title: "LGT와 SULT", locale: "ko",
  quote: "LGT는 Nance가 제안한 리더십의 일반 이론입니다. SULT는 그와 관련된 지속 가능·불가능 리더십 모델입니다.",
  publisher: "Kenneth-Maxwell Nance", sourceLocator: "이론 소개 · 한국어 요약",
  sourceUrl: "https://kenneth-maxwell-nance.com/leadership-holy-grail-leaderships-grand-theory/",
};
const material = [theory, ...PERSPECTIVES.map(item => ({
  id: item.en, locale: "ko", title: item.label + " · " + item.title.join(" "), quote: item.question,
  publisher: "MLI 한국지부", sourceLocator: "다섯 가지 관점 · 적용 질문",
}))];

// Keep public browsing independent of the Worker. Never fabricate members,
// applications, community activity or an acknowledgement for a write.
export function publicRead(path, method) {
  if (method === "GET") {
    const url = new URL(path, "https://site.invalid");
    if (url.pathname === "/api/knowledge") return { items: material, nextOffset: null };
    if (url.pathname === "/api/posts") return { items: [], nextOffset: null };
    if (url.pathname.startsWith("/api/posts/")) throw new Error(currentText().errors.publicPost);
  }
  throw new Error(currentText().errors.publicOnly);
}

import { copy, previewPath, previewPaths } from "../../../backend/demo/guide-copy.js";
import { GUIDE_MESSAGES, LOCALE_PATHS, normalize, ROUTE_TERMS } from "../../../backend/src/guide-locales.js";
import { PERSPECTIVES } from "../data/perspectives.js";

// The public build has no account, intake or database credentials.
export const publicSite = import.meta.env?.MODE === "public-site";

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
export function publicRead(path, method, optional) {
  if (method === "GET") {
    const url = new URL(path, "https://site.invalid");
    if (url.pathname === "/api/me" && optional) return null;
    if (url.pathname === "/api/knowledge") return { items: material, nextOffset: null };
    if (url.pathname === "/api/posts") return { items: [], nextOffset: null };
    if (url.pathname.startsWith("/api/posts/")) throw new Error("현재 공개된 글을 찾을 수 없습니다.");
  }
  throw new Error("지금은 공개된 자료만 열람할 수 있습니다.");
}

const extra = {
  ko: ["로그인", "관리자", "MLI 소개", "교육 프로그램"],
  en: ["Sign in", "Administrator", "About MLI", "Programs"],
  "zh-CN": ["登录", "管理员", "关于 MLI", "课程"],
  es: ["Iniciar sesión", "Administración", "Acerca de MLI", "Programas"],
  fr: ["Connexion", "Administration", "À propos de MLI", "Programmes"],
  ja: ["ログイン", "管理者", "MLI について", "プログラム"],
};
const topics = [/도덕성|정직|윤리/, /지혜|장기|단기/, /이해|갈등|팀원|회의|경청|관계/, /지식|역량/, /목적|진로|목표/];

export function publicAnswer(question, language, intent) {
  const messages = GUIDE_MESSAGES[language];
  const [login, admin, about, programs] = extra[language];
  const labels = { ...copy[language].pages, login, admin_entry: admin, about, programs };
  const value = normalize(question);
  const links = [];
  const paragraphs = [];
  const sources = [];
  const prefix = "/" + LOCALE_PATHS[language] + "/";
  function add(key, path, label) {
    path ??= Object.hasOwn(previewPaths, key) ? previewPath(language, key) : prefix + key.replace("_", "-");
    if (!links.some(link => link.path === path)) links.push({ label: label ?? labels[key], path });
  }
  if (/내가?\s*(?:쓴|작성한)?\s*(글|댓글)|my (posts|comments)/u.test(value)) {
    const comments = /댓글|comments/u.test(value);
    add("login", prefix + "login?next=/me/" + (comments ? "comments" : "posts"),
      language === "ko" ? (comments ? "내 댓글" : "내 글") : login);
  }
  for (const key of Object.keys(labels)) {
    if (ROUTE_TERMS[key]?.some(term => value.includes(normalize(term)))) add(key);
  }
  if (language === "ko" && /상담|예약|신청/.test(value)) {
    add("consultation");
    paragraphs.push("상담은 신청서를 접수하고 담당자와 일정을 조율한 뒤 확정돼요. 지금은 온라인 접수가 열려 있지 않습니다.");
  }
  if (intent !== "navigation") {
    const topic = topics.findIndex(re => re.test(value));
    if (topic >= 0 && language === "ko") {
      const card = material[topic + 1];
      paragraphs.push(PERSPECTIVES[topic].label + "의 관점에서 생각해 볼 질문입니다.", card.quote);
      sources.push(card);
      add("theory");
    } else if (/lgt|sult|리더십|이론/u.test(value) || intent === "theory") {
      if (language === "ko") { paragraphs.push(theory.quote); sources.push(theory); }
      add("theory");
    }
  }
  if (!paragraphs.length) paragraphs.push(links.length ? messages.navigation : messages.noEvidence);
  if (!links.length) { add("faq"); add("theory"); }
  return { paragraphs, pending: false, meta: { locale: language, links, sources } };
}

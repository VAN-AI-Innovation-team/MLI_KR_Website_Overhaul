import { previewPaths, previewPrefixes } from "../../../backend/demo/guide-copy.js";

export const boardTypes = { community: "community", notices: "notice", press: "press", coverage: "coverage", insights: "insight", research: "research", all: "" };
export const boardLabels = { community: "자유게시판", notices: "공지사항", press: "보도자료", coverage: "언론보도", insights: "인사이트", research: "연구자료", all: "전체 글" };

export const boardFor = (type) => Object.keys(boardTypes).find(key => boardTypes[key] === type) ?? "all";
export const isId = (value) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value ?? "");

const aliases = { "admin-entry": "admin/entry", admin: "admin/dashboard", "admin/contacts": "admin/inquiries",
  me: "mine/posts", "me/comments": "mine/comments", "me/posts": "mine/posts", "me/profile": "mine/profile",
  login: "login", about: "about", "kenneth-maxwell-nance": "profile", programs: "programs", newsroom: "newsroom",
  faq: "faq", theory: "materials", consultation: "consultation", contact: "inquiry" };
const management = ["dashboard","consultations","inquiries","posts","comments","reports","publications","routes",
  "knowledge","audit-events","editorial-audit-events","notices","press","community"];
const queues = ["today","new","unprocessed","waiting","proposed","confirmed"];
function splitPath(path) {
  const parts = path.split("/").filter(Boolean);
  const language = Object.keys(previewPrefixes).find(code => previewPrefixes[code] === parts[0]?.toLowerCase());
  if (language) parts.shift();
  return { language, parts };
}

// Only known document routes go to React. Requests for assets and APIs never fall through.
export function sitePage(pathname) {
  if (!/^\/(?!\/)[a-zA-Z0-9/-]*$/.test(pathname)) return null;
  const { parts, language } = splitPath(pathname);
  const path = parts.join("/");
  if (!path) return language ? "chat" : "home";
  if (Object.hasOwn(aliases, path)) return aliases[path];
  const [section, sub, id] = parts;
  if (Object.hasOwn(boardTypes, section) && (!sub || isId(sub)) && (parts.length <= 2 || (parts.length === 3 && isId(id)))) return path;
  if (section === "admin" && parts.length <= 3 &&
    (management.includes(sub) || sub === "contacts") && (!id || isId(id) || queues.includes(id))) {
    return path.replace("admin/contacts", "admin/inquiries");
  }
  return null;
}

export function publicPath(hash, language) {
  const slug = hash === "mine" ? "me/posts" : hash.replace(/^mine\//, "me/").replace(/^admin\/inquiries/, "admin/contacts")
    .replace(/^admin\/entry$/, "admin-entry").replace(/^admin\/dashboard$/, "admin").replace(/^materials$/, "theory");
  if (!sitePage("/" + slug)) return null;
  return (slug === "admin" || slug.startsWith("admin/") ? "/" : "/" + previewPrefixes[language] + "/") + slug;
}

export function guideTarget(path) {
  if (typeof path !== "string" || !/^\/(?!\/)[a-zA-Z0-9/-]*(?:\?.*)?$/.test(path)) return null;
  const [pathname, query] = path.split("?");
  const parts = pathname.split("/").filter(Boolean);
  let language;
  for (const [locale, prefix] of Object.entries(previewPrefixes)) {
    if (parts[0] === prefix) { language = locale; parts.shift(); break; }
  }
  if (parts.length > 1) return null;
  const key = parts[0] || "guide";
  if (!Object.hasOwn(previewPaths, key) && !["login","admin-entry","about","research","programs"].includes(key)) return null;
  const post = new URLSearchParams(query).get("post");
  const page = { guide: "chat", "admin-entry": "admin/entry", theory: "materials", consultation: "consultation", contact: "inquiry" }[key] ?? key;
  return { language, page, hash: page + (Object.hasOwn(boardTypes, page) && isId(post) ? "/" + post : "") };
}

// Canonical routes and legacy bookmarks all enter the same React document.
export function normalizeLocation(url) {
  const path = url.pathname.replace(/\/+$/, "");
  const fragment = url.hash.slice(1);
  const target = guideTarget(url.pathname + url.search);
  const requested = url.searchParams.get("locale");
  const language = splitPath(path).language ?? (Object.hasOwn(previewPrefixes, requested) ? requested : null);
  let page = fragment || (path && (target?.hash ?? sitePage(path))) || "";
  if (page === "login") {
    const next = url.searchParams.get("next");
    const dest = next && sitePage(next);
    if (dest && /^(mine\/|community(?:\/|$))/.test(dest)) return { language, modal: "login", hash: dest };
  }
  if (path === "/login") page = "login";
  if (path === "/stage3") {
    const inbox = url.searchParams.get("inbox") === "inquiries" ? "inquiries" : "consultations";
    page = fragment === "admin" ? "admin/" + inbox : fragment === "inquiry" ? "inquiry" : "consultation";
  }
  if (path === "/stage4" || (target && Object.hasOwn(boardTypes, target.page) && ["admin","mine"].includes(fragment))) {
    page = fragment === "admin" ? "admin/posts" : fragment === "mine" ? "mine" : target?.hash ?? "all";
  }
  if (path === "/stage5") page = "chat";
  if (path === "/stage5/admin") page = "admin/knowledge";
  const modal = ["login", "consultation", "inquiry"].includes(page) ? page : null;
  return { language, modal, hash: modal ? "" : page };
}

export function go(page) {
  if (location.hash === "#" + page) window.scrollTo({ top: 0, behavior: "instant" });
  else location.hash = page;
}

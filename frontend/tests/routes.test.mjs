import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NOT_FOUND, normalizeLocation, publicPath, sitePage } from "../src/site/routes.js";

const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const id = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";

// Covers only the syntax used in vercel.json: "/:name(pattern)" with an optional "?".
const rules = config.rewrites.map(({ source }) =>
  new RegExp("^" + source.replace(/\/:\w+\(([^()]*)\)(\??)/g, "(?:/(?:$1))$2") + "$"));
const served = (path) => rules.some((rule) => rule.test(path));
const page = (path) => normalizeLocation(new URL(path, "https://site.invalid")).hash;

const pages = ["about", "programs", "contact", "consultation", "faq", "theory", "newsroom", "kenneth-maxwell-nance", "login",
  "admin-entry", "admin", "me", "me/posts", "me/comments", "me/profile"];
const boards = ["community", "notices", "press", "coverage", "insights", "research", "all"];
const areas = ["dashboard", "consultations", "inquiries", "contacts", "posts", "comments", "reports", "publications", "routes",
  "knowledge", "audit-events", "editorial-audit-events", "notices", "press", "community"];
const queues = ["today", "new", "unprocessed", "waiting", "proposed", "confirmed", id];
const known = [...pages, ...boards.flatMap(board => [board, `${board}/${id}`, `${board}/${id}/${id}`]),
  ...areas.flatMap(area => [`admin/${area}`, ...queues.map(queue => `admin/${area}/${queue}`)])];
const prefixes = ["/ko", "/en", "/zh-cn", "/zh-CN", "/es", "/fr", "/ja"];

test("every page address reaches React on the public host", () => {
  const paths = [...prefixes, ...["", ...prefixes].flatMap(prefix => known.map(path => `${prefix}/${path}`))];
  for (const path of paths) {
    assert.ok(sitePage(path), path);
    assert.ok(served(path), path);
    assert.notEqual(page(path), NOT_FOUND, path);
  }
  for (const path of ["/stage3", "/stage4", "/stage5", "/stage5/admin"]) {
    assert.ok(served(path), path);
    assert.notEqual(page(path), NOT_FOUND, path);
  }
});

test("unknown addresses are left to 404.html and show the not-found page", () => {
  const paths = ["/nope", "/de", "/ko/guide", "/admin/nope", "/admin/today", "/me/nope", "/community/nope", `/community/${id}/nope`,
    `/community/${id}/${id}/${id}`, "/about/team", "/stage3/nope", "/404.html", "/ko/about.html",
    ...prefixes.flatMap(prefix => [`${prefix}/nope`, `${prefix}/about/nope`, `${prefix}/ko`])];
  for (const path of paths) {
    assert.equal(served(path), false, path);
    assert.equal(page(path), NOT_FOUND, path);
  }
  assert.equal(served("/assets/missing.js"), false);
  assert.equal(normalizeLocation(new URL("https://site.invalid/fr/nope")).language, "fr");
  assert.equal(page("/ko/nope#home"), "home");
  assert.equal(page("/"), "");
});

test("menu pages have an address without a fragment", () => {
  for (const hash of ["pages/about", "pages/programs", "pages/contact", "materials", "faq", "mine/posts", ...boards]) {
    const path = publicPath(hash, "ko");
    assert.match(path, /^\/ko\/[a-z/-]+$/);
    assert.equal(page(path), hash);
  }
});

test("the public host keeps search engines out and the security headers on", () => {
  assert.equal(config.headers[0].source, "/(.*)");
  const headers = Object.fromEntries(config.headers[0].headers.map(({ key, value }) => [key, value]));
  assert.equal(headers["X-Robots-Tag"], "noindex, nofollow");
  assert.match(headers["Content-Security-Policy"], /default-src 'self'/);
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
});

import assert from "node:assert/strict";
import test from "node:test";
import { publicAnswer, publicRead } from "../src/site/publicSite.js";
import { guideTarget } from "../src/site/routes.js";

test("public site exposes only material, routes and empty boards", () => {
  assert.equal(publicRead("/api/me", "GET", true), null);
  assert.equal(publicRead("/api/posts?boardType=notice", "GET").items.length, 0);
  assert.ok(publicRead("/api/knowledge?locale=ko", "GET").items.length);
  for (const endpoint of ["/api/auth/local", "/api/admin/session", "/api/consultations", "/api/inquiries"]) {
    assert.throws(() => publicRead(endpoint, "POST"));
  }
  assert.throws(() => publicRead("/api/admin/consultations", "GET"));
});

test("public guide links to known pages and never claims a reservation", () => {
  const answer = publicAnswer("팀 갈등을 상담받고 싶어요", "ko", "auto");
  assert.match(answer.paragraphs.join(" "), /접수가 열려 있지 않습니다/);
  assert.ok(answer.meta.links.some(link => guideTarget(link.path)?.page === "consultation"));
  assert.ok(answer.meta.sources.some(card => card.id === "UNDERSTANDING"));
  assert.equal(publicAnswer("LGT란 무엇인가요?", "ko", "theory").meta.sources[0].id, "lgt-sult");
  for (const language of ["ko","en","zh-CN","es","fr","ja"]) {
    const faq = publicAnswer("FAQ", language, "navigation");
    const target = guideTarget(faq.meta.links[0].path);
    assert.equal(target.language, language);
    assert.equal(target.page, "faq");
  }
});

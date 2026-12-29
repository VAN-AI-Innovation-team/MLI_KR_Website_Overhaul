import assert from "node:assert/strict";
import test from "node:test";
import { publicRead } from "../src/site/publicSite.js";
import { MESSAGES } from "../src/i18n/index.js";
import { readFileSync } from "node:fs";

test("public site exposes only material, routes and empty boards", () => {
  assert.equal(publicRead("/api/me", "GET", true), null);
  assert.equal(publicRead("/api/posts?boardType=notice", "GET").items.length, 0);
  assert.ok(publicRead("/api/knowledge?locale=ko", "GET").items.length);
  for (const endpoint of ["/api/auth/local", "/api/admin/session", "/api/consultations", "/api/inquiries"]) {
    assert.throws(() => publicRead(endpoint, "POST"));
  }
  assert.throws(() => publicRead("/api/admin/consultations", "GET"));
});

test("the home and mobile controls announce AI availability without sending questions", () => {
  assert.match(MESSAGES.ko.notice.ai, /준비 중/);
  for (const text of Object.values(MESSAGES)) assert.ok(text.notice.ai);
  for (const file of ["home/Guide", "MobileActionBar"]) {
    const source = readFileSync(new URL("../src/components/" + file + ".jsx", import.meta.url), "utf8");
    assert.match(source, /notice.ai/);
    assert.doesNotMatch(source, /publicAnswer|fetch\(|<textarea|<form/);
  }
});

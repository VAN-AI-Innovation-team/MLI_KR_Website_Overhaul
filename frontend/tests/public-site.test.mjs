import assert from "node:assert/strict";
import test from "node:test";
import { publicRead, verificationText } from "../src/site/publicSite.js";
import { MESSAGES } from "../src/i18n/index.js";
import { readFileSync } from "node:fs";

test("public site exposes only material, routes and empty boards", () => {
  assert.throws(() => publicRead("/api/me", "GET"));
  assert.equal(publicRead("/api/posts?boardType=notice", "GET").items.length, 0);
  assert.ok(publicRead("/api/knowledge?locale=ko", "GET").items.length);
  for (const endpoint of ["/api/auth/local", "/api/admin/session", "/api/consultations", "/api/inquiries"]) {
    assert.throws(() => publicRead(endpoint, "POST"));
  }
  assert.throws(() => publicRead("/api/admin/consultations", "GET"));
});

test("account verification copies only a valid login name and UUID in every language", () => {
  const user = { id: crypto.randomUUID(), username: "synthetic_1", nickname: "Other name",
    email: "synthetic_1@accounts.invalid", csrfToken: "excluded" };
  for (const { account } of Object.values(MESSAGES)) {
    assert.equal(verificationText(user, account), `${account.loginName}: synthetic_1\n${account.identifier}: ${user.id}`);
    assert.equal(verificationText({ ...user, username: null }, account), null);
    assert.equal(verificationText({ ...user, username: user.email }, account), null);
    assert.equal(verificationText({ ...user, id: "invalid" }, account), null);
  }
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

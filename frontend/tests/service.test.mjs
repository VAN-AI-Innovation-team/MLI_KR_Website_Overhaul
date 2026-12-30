import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { connect } from "../server/db.js";
import { migrate } from "../scripts/migrate.mjs";

const origin = "https://example.invalid";
const secret = crypto.randomUUID() + crypto.randomUUID();
const file = "file:" + join(mkdtempSync(join(tmpdir(), "mli-integration-")), "ops.sqlite");
process.env.TURSO_DATABASE_URL = file;
process.env.BETTER_AUTH_SECRET = secret;
process.env.NODE_ENV = "test";
delete process.env.VERCEL;
let { default: service } = await import("../api/index.js");

async function call(path, { method = "GET", body, cookie = "", key, csrf, from = origin } = {}) {
  const response = await service.fetch(new Request(origin + "/api/" + path, {
    method, headers: { origin: from, cookie, "content-type": "application/json",
      ...(key && { "idempotency-key": key }), ...(csrf && { "x-csrf-token": csrf }) },
    body: JSON.stringify(body),
  }));
  assert.equal(response.headers.get("cache-control"), "no-store");
  const cookies = response.headers.getSetCookie();
  return { status: response.status, data: await response.json(), cookies,
    cookie: cookies.map(c => c.split(";")[0]).join("; ") };
}
const post = (path, body, opts) => call(path, { method: "POST", body, ...opts });
const credentials = username => ({ username, password: crypto.randomUUID() });
const register = credentials => post("auth/register", { ...credentials, privacy: true, language: "fr" });

test("the guide is unavailable without any outbound requests", async t => {
  const outbound = t.mock.method(globalThis, "fetch", () => { throw new Error("offline"); });
  const response = await post("guide/ask", {});
  assert.equal(response.status, 503);
  assert.equal(response.data.error, "AI_UNAVAILABLE");
  assert.equal(outbound.mock.callCount(), 0);
});

test("credentials, revocation, durable receipts and staff-only processing", async () => {
  assert.throws(() => connect({ VERCEL: "1", TURSO_DATABASE_URL: file }));
  const db = connect(process.env);
  await migrate(db, "development");
  await migrate(db, "development");
  await assert.rejects(migrate(db, "preview"), /Wrong database environment/);
  assert.equal((await call("auth/config")).data.configured, true);
  process.env.PAUSE_INTAKE = "true";
  assert.equal((await call("intake/config")).status, 503);
  assert.equal((await post("contacts", {})).status, 503);
  delete process.env.PAUSE_INTAKE;
  // Simulate production on this test's isolated file only. No owner, no intake.
  await db.execute("UPDATE mli_deployment SET environment='production'");
  process.env.VERCEL = "1";
  process.env.VERCEL_ENV = "production";
  const first = credentials("Synthetic_1");
  const second = credentials("synthetic2");
  assert.equal((await register({ ...first, role: "consultant" })).status, 400);
  assert.equal((await post("auth/register", first)).status, 400);
  const member = await register(first);
  const operator = await register(second);
  assert.equal(member.status, 200);
  assert.equal(operator.status, 200);
  assert.equal((await register(first)).status, 409);
  assert.ok(member.cookies.every(cookie => /HttpOnly/i.test(cookie) && /Secure/i.test(cookie) && /SameSite=Lax/i.test(cookie)));
  assert.equal((await post("auth/login", first, { from: "https://elsewhere.invalid" })).status, 403);
  const account = await call("me", member);
  assert.deepEqual(account.data.user, { id: member.data.user.id, nickname: first.username,
    username: "synthetic_1", preferredLanguage: "fr" });
  assert.match(account.data.user.id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  const csrf = account.data.csrfToken;
  assert.equal((await post("auth/logout", {}, member)).status, 403);
  assert.equal((await post("auth/logout", {}, { cookie: member.cookie, csrf })).status, 200);
  assert.equal((await call("me", member)).status, 401);
  const logged = await post("auth/login", { ...first, username: account.data.user.username });
  assert.equal(logged.status, 200);
  assert.equal((await call("me", logged)).data.user.id, member.data.user.id);
  const profile = { nickname: "테스트", preferredLanguage: "ja" };
  const updated = await call("me", { cookie: logged.cookie, method: "PATCH", body: profile,
    csrf: (await call("me", logged)).data.csrfToken });
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.data.user, { ...account.data.user, ...profile });
  assert.equal((await call("me", operator)).data.user.nickname, second.username);
  assert.equal((await call("admin/dashboard", operator)).status, 403);
  const rewritten = await service.fetch(new Request(origin + "/api?__route=admin%2Fdashboard",
    { headers: { origin, cookie: operator.cookie } }));
  assert.equal(rewritten.status, 403);
  const consent = { privacy: true, privacyVersion: "intake-v2" };
  const body = { name: "예시", email: "sample@example.invalid", consultationType: "individual",
    preferredLanguage: "es", topic: "일정 문의", consent };
  const contactBody = { name: body.name, email: body.email, message: "테스트 문의",
    preferredLanguage: "zh-CN", inquiryType: "general", consent };
  const closed = await call("intake/config");
  assert.equal(closed.status, 503);
  assert.equal(closed.data.error, "INTAKE_PAUSED");
  for (const [path, payload] of [["consultations", body], ["contacts", contactBody]]) {
    for (const cookie of ["", logged.cookie]) {
      const result = await post(path, payload, { key: crypto.randomUUID(), cookie });
      assert.equal(result.status, 503);
      assert.equal(result.data.error, "INTAKE_PAUSED");
      assert.equal(result.data.receiptNumber, undefined);
    }
  }
  for (const table of ["consultations", "inquiries"]) {
    await assert.rejects(db.execute("INSERT INTO " + table + " DEFAULT VALUES"), /INTAKE_UNAVAILABLE/);
  }
  await db.execute({ sql: "INSERT INTO admin_memberships(user_id,role,is_active) VALUES (?, 'consultant', 1)",
    args: [operator.data.user.id] });
  await assert.rejects(db.execute({ sql: "INSERT INTO admin_memberships(user_id,role,is_active) VALUES (?, 'consultant', 1)",
    args: [member.data.user.id] }), /UNIQUE/);
  assert.equal((await call("intake/config")).status, 200);
  await db.execute("UPDATE users SET status='suspended' WHERE id IN (SELECT user_id FROM admin_memberships)");
  assert.equal((await call("intake/config")).status, 503);
  await db.execute("UPDATE users SET status='active'");
  assert.equal((await call("intake/config")).data.privacyVersion, consent.privacyVersion);
  const key = crypto.randomUUID();
  assert.equal((await post("consultations", body)).status, 400);
  assert.equal((await post("consultations", { ...body, consent: { ...consent, privacy: false } }, { key })).status, 428);
  assert.equal((await post("consultations", { ...body, preferredTime1: 1 }, { key })).status, 400);
  const saved = await post("consultations", body, { key });
  assert.equal(saved.status, 201);
  assert.match(saved.data.receiptNumber, /^C-/);
  assert.equal((await post("consultations", { ...body, name: "other" }, { key })).status, 409);
  const inquiry = await post("contacts", contactBody, { key: crypto.randomUUID() });
  assert.equal(inquiry.status, 201);
  assert.match(inquiry.data.receiptNumber, /^I-/);

  await db.execute("UPDATE mli_deployment SET environment='development'");
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;

  // A fresh module has no shared connection or in-memory identity.
  ({ default: service } = await import("../api/index.js?cold"));
  assert.equal((await post("consultations", body, { key })).data.receiptNumber, saved.data.receiptNumber);
  assert.deepEqual((await call("me", logged)).data.user, updated.data.user);
  const session = await call("admin/session", operator);
  assert.equal(session.data.user.username, undefined);
  const staff = { cookie: operator.cookie, csrf: session.data.csrfToken };
  const summary = await call("admin/dashboard", staff);
  assert.equal(summary.data.counts.newContacts, 1);
  assert.equal(summary.data.counts.new, 1);
  const list = await call("admin/consultations?limit=20&offset=0", staff);
  const detail = "admin/consultations/" + list.data.items[0].id;
  const contacts = await call("admin/contacts", staff);
  const contact = "admin/contacts/" + contacts.data.items[0].id;
  for (const path of [detail, contact, "admin/consultations", "admin/contacts", "admin/intake-assignees", "admin/dashboard"]) {
    assert.equal((await call(path)).status, 401);
    assert.equal((await call(path, logged)).status, 403);
  }
  assert.equal((await call(contact, staff)).data.item.receiptNumber, inquiry.data.receiptNumber);
  assert.equal((await call(detail, staff)).data.item.topic, body.topic);
  assert.equal((await call("admin/intake-assignees", staff)).data.items.length, 1);
  assert.equal((await post("admin/consultations/search", { q: saved.data.receiptNumber }, staff)).data.total, 1);
  const patch = { method: "PATCH", body: { version: 1, status: "reviewing",
    assignedAdminId: operator.data.user.id, internalNote: "비공개 메모" } };
  assert.equal((await call(detail, { ...patch, cookie: logged.cookie, csrf: (await call("me", logged)).data.csrfToken })).status, 403);
  assert.equal((await call(detail, { ...patch, ...staff })).status, 200);
  assert.equal((await call(detail, { ...patch, ...staff })).status, 409);
  assert.equal((await call(detail, staff)).data.item.status, "reviewing");
  const audit = JSON.stringify((await db.execute("SELECT * FROM audit_events")).rows);
  for (const value of [body.email, body.topic, "비공개 메모", first.password]) assert.equal(audit.includes(value), false);
  assert.equal((await db.execute("SELECT count(*) n FROM account WHERE password IS NOT NULL")).rows[0].n, 2);
  const queue = "admin/retention";
  assert.equal((await call(queue)).status, 401);
  assert.equal((await call(queue, logged)).status, 403);
  assert.deepEqual((await call(queue, staff)).data.items, []);
  const cases = [[detail, "consultations", saved, 2], [contact, "inquiries", inquiry, 1]];
  for (const [path, table, result, version] of cases) {
    const { item } = (await call(path, staff)).data;
    assert.equal(item.retentionUntil - item.createdAt, 90 * 86400);
    assert.equal(item.privacyConsentVersion, "intake-v2");
    const confirmation = { confirmed: true, receiptNumber: result.data.receiptNumber, version };
    const dispose = (changes, actor = staff) =>
      call(path, { ...actor, method: "DELETE", body: { ...confirmation, ...changes } });
    assert.equal((await dispose()).status, 409);
    await db.execute("UPDATE " + table + " SET retention_until=unixepoch()-1");
    assert.equal((await dispose()).status, 409);
    await db.execute("UPDATE " + table + " SET created_at=unixepoch()-7776001");
    const due = (await call(queue, staff)).data;
    assert.equal(due.items.length, 1);
    assert.equal(due.items[0].kind, table);
    assert.equal(due.items[0].id, item.id);
    assert.equal((await dispose({}, { cookie: staff.cookie })).status, 403);
    assert.equal((await dispose({}, { cookie: logged.cookie, csrf: (await call("me", logged)).data.csrfToken })).status, 403);
    assert.equal((await dispose({ confirmed: false })).status, 400);
    assert.equal((await dispose({ version: version + 1 })).status, 409);
    assert.equal((await dispose({ receiptNumber: "incorrect" })).status, 409);
    assert.equal((await call(path, staff)).status, 200);
    // A failed disposal audit must roll back both the record and its history.
    await db.executeMultiple(`CREATE TRIGGER fail_disposal BEFORE INSERT ON audit_events
      WHEN NEW.action='intake.disposed' BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END;`);
    assert.equal((await dispose()).status, 503);
    await db.execute("DROP TRIGGER fail_disposal");
    assert.equal((await call(path, staff)).data.item.receiptNumber, item.receiptNumber);
    assert.ok((await db.execute({ sql: "SELECT 1 FROM audit_events WHERE target_id=? AND action='intake.submitted'",
      args: [item.id] })).rows.length);
    assert.equal((await dispose()).data.disposed, true);
    assert.equal((await dispose()).status, 409);
    assert.equal((await call(path, staff)).status, 404);
    assert.equal((await db.execute({ sql: "SELECT 1 FROM audit_events WHERE target_id=?", args: [item.id] })).rows.length, 0);
  }
  assert.equal((await db.execute("SELECT 1 FROM audit_events WHERE action='intake.disposed'")).rows.length, 2);
  assert.deepEqual((await call(queue, staff)).data.items, []);
  for (let i = 0; i < 3; i++) await post("contacts", { name: body.name, email: body.email, message: "문의 " + i,
    inquiryType: "general", consent }, { key: crypto.randomUUID() });
  assert.equal((await post("consultations", body, { key: crypto.randomUUID() })).status, 429);
  for (let i = 0; i < 9; i++) {
    assert.equal((await post("auth/login", credentials(first.username))).status, 401);
  }
  assert.equal((await post("auth/login", first)).status, 429);
  process.env.VERCEL = "1";
  process.env.VERCEL_ENV = "production";
  assert.equal((await call("admin/dashboard", staff)).status, 503);
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  db.close();
});

test("missing configuration cannot acknowledge a submission", async () => {
  delete process.env.BETTER_AUTH_SECRET;
  assert.equal((await call("auth/config")).status, 503);
  assert.equal((await call("intake/config")).status, 503);
  const result = await post("contacts", {});
  assert.equal(result.status, 503);
  assert.equal(result.data.receiptNumber, undefined);
});

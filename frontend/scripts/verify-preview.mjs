// Explicitly opt in. Leaves one synthetic member and two receipts in Preview.
// Never prints credentials, DB responses, identifiers, or exception details.
import { connect } from "../server/db.js";

let stage = "preview environment";
const check = ok => { if (!ok) throw new Error(); };
async function verify() {
  check(process.argv[2] === "--synthetic" &&
    process.env.TURSO_DATABASE_URL?.startsWith("libsql://mli-korea-preview-"));
  const db = connect(process.env);
  try {
    check((await db.execute("SELECT environment FROM mli_deployment WHERE id=1")).rows[0]?.environment === "preview");
  } finally { db.close(); }

  process.env.VERCEL = "1";
  process.env.VERCEL_ENV = "preview";
  // Sensitive Vercel variables aren't exported by env run. This signature
  // exists only in this process and cannot mint sessions for a deployment.
  process.env.BETTER_AUTH_SECRET = crypto.randomUUID() + crypto.randomUUID();
  let { default: api } = await import("../api/index.js");
  const origin = "https://preview.example.invalid";
  async function call(path, expected, { body, cookie = "", key, csrf } = {}) {
    stage = path.split("/").slice(0, 2).join("/") + " expected " + expected;
    const response = await api.fetch(new Request(origin + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: { origin, cookie, "content-type": "application/json",
        ...(key && { "idempotency-key": key }), ...(csrf && { "x-csrf-token": csrf }) },
      body: JSON.stringify(body),
    }));
    stage += " got " + response.status;
    check(response.status === expected && response.headers.get("cache-control") === "no-store");
    const data = await response.json();
    if (expected >= 400) check(!data.receiptNumber && !data.items && !data.item);
    return { data, cookie: response.headers.getSetCookie().map(c => c.split(";")[0]).join("; ") };
  }

  await call("auth/config", 200);
  const { data: config } = await call("intake/config", 200);
  check(config.preview && config.privacyVersion === "intake-v2");
  const username = "synthetic_" + crypto.randomUUID().slice(0, 8);
  const credentials = { username, password: crypto.randomUUID() };
  const member = await call("auth/register", 200, { body: { ...credentials, language: "ko", privacy: true } });
  const { data: me } = await call("me", 200, member);
  check(me.user.id === member.data.user.id);
  await call("auth/logout", 403, { ...member, body: {} });
  await call("auth/logout", 200, { ...member, csrf: me.csrfToken, body: {} });
  await call("me", 401, member);
  const login = await call("auth/login", 200, { body: credentials });
  await call("admin/dashboard", 401);
  for (const path of ["session", "consultations", "contacts", "retention"]) {
    await call("admin/" + path, 403, login);
  }
  console.log("Preview registration, logout, sign-in and access checks passed.");
  const base = { name: "Synthetic", email: username + "@example.invalid", preferredLanguage: "ko",
    consent: { privacy: true, privacyVersion: config.privacyVersion } };
  const records = [
    ["consultations", "consultations", { ...base, consultationType: "individual", topic: "Synthetic test" }],
    ["contacts", "inquiries", { ...base, inquiryType: "general", message: "Synthetic test" }],
  ];
  const receipts = [];
  for (const [path, table, body] of records) {
    const key = crypto.randomUUID();
    await call(path, 428, { key, body: { ...body, consent: { ...base.consent, privacy: false } } });
    const { data } = await call(path, 201, { body, key });
    check(data.receiptNumber && !data.replayed);
    await call(path, 409, { body: { ...body, name: "Changed" }, key });
    receipts.push({ path, table, body, key, receipt: data.receiptNumber });
  }
  ({ default: api } = await import("../api/index.js?reconnect"));
  const account = await call("me", 200, login);
  check(account.data.user.id === me.user.id);
  const fresh = connect(process.env);
  try {
    for (const { path, table, body, key, receipt } of receipts) {
      const retry = await call(path, 200, { body, key });
      check(retry.data.replayed && retry.data.receiptNumber === receipt);
      stage = "reconnected receipt and deadline";
      const { rows } = await fresh.execute({
        sql: "SELECT id, retention_until-created_at AS ttl FROM " + table + " WHERE receipt_number=? AND email=?",
        args: [receipt, base.email],
      });
      check(rows.length === 1 && rows[0].ttl === 90 * 86400);
      await call("admin/" + path + "/" + rows[0].id, 403, login);
    }
    check(!(await fresh.execute({ sql: "SELECT 1 FROM admin_memberships WHERE user_id=?", args: [me.user.id] })).rows.length);
  } finally { fresh.close(); }
  await call("auth/logout", 200, { ...login, csrf: account.data.csrfToken, body: {} });
  await call("me", 401, login);
  console.log("Preview consultation, inquiry, retry, reconnect, deadline and detail access checks passed.");
}

try { await verify(); }
catch {
  console.error("Preview check failed at " + stage);
  process.exitCode = 1;
}

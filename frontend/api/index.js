import { createHmac } from "node:crypto";
import { checkOrigin, equalStrings, HttpError, json, LANGUAGES, readJson } from "../../backend/src/http.js";
import { onlyFields, receiveIntake, text } from "../../backend/src/intake.js";
import { dashboard, intakeAssignees, listIntake, readIntake, updateIntake } from "../../backend/src/intake-admin.js";
import { reserveAttempts } from "../../backend/src/rate.js";
import { authentication, authenticate, cookieHeaders, withCookies } from "../server/auth.js";
import { dueIntake, disposeIntake, intake } from "../server/retention.js";
import { connect, operations } from "../server/db.js";

const staff = {
  sql: `SELECT m.user_id AS id, u.nickname, m.role
    FROM admin_memberships m JOIN users u ON u.id = m.user_id
    WHERE m.is_active = 1 AND m.role = 'consultant' AND u.status = 'active'`,
  args: [],
};

const userInfo = user => ({ id: user.id, nickname: user.name, preferredLanguage: user.preferredLanguage });

function routeAdmin(request, path, env, admin, now, client) {
  const method = request.method;
  if (method === "GET") {
    if (path === "/api/admin/session") return json(admin);
    if (path === "/api/admin/retention") return dueIntake(env.OPS_DB, now);
    if (path === "/api/admin/dashboard") return dashboard(request, env, now);
    if (path === "/api/admin/intake-assignees") return intakeAssignees(request, env, staff);
  }
  const match = /^\/api\/admin\/(consultations|contacts)(?:\/(search|[a-f0-9-]{36}))?$/.exec(path);
  if (!match) throw new HttpError(404, "NOT_FOUND");
  const kind = match[1] === "contacts" ? "inquiries" : "consultations";
  const id = match[2];
  if (!id && method === "GET") return listIntake(request, env, kind);
  if (id === "search" && method === "POST") return readJson(request).then(body => listIntake(request, env, kind, body));
  if (id && id !== "search" && method === "DELETE") {
    return disposeIntake(request, client, kind, id, staff, admin.user.id, now);
  }
  const actor = { session: { user_id: admin.user.id } };
  if (id && method === "GET") return readIntake(request, env, kind, id, actor, now);
  if (id && method === "PATCH") return readJson(request, 48_000).then(body =>
    updateIntake(request, env, body, kind, id, actor, now, staff));
  throw new HttpError(405, "METHOD_NOT_ALLOWED");
}

async function route(request, client, secret, origin, environment) {
  const { pathname: path } = new URL(request.url);
  const write = request.method !== "GET";
  const post = request.method === "POST";
  const db = operations(client);
  const now = Math.floor(Date.now() / 1000);
  const ip = request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() || "shared";
  const digest = value => createHmac("sha256", secret).update(value).digest("hex");
  const rateKey = digest("ip:" + ip);

  if (path === "/api/auth/config" && !write) {
    await db.prepare("SELECT id FROM users UNION ALL SELECT id FROM account UNION ALL SELECT id FROM session LIMIT 0").all();
    return json({ configured: true });
  }
  const intakeConfig = path === "/api/intake/config" && !write;
  const submitting = post && ["/api/contacts", "/api/consultations"].includes(path);
  if (intakeConfig || submitting) {
    if (process.env.PAUSE_INTAKE === "true" ||
        (environment === "production" && !(await db.prepare(staff.sql).first()))) {
      throw new HttpError(503, "INTAKE_PAUSED");
    }
  }
  if (intakeConfig) {
    await db.prepare("SELECT id FROM consultations UNION ALL SELECT id FROM inquiries LIMIT 0").all();
    return json({ configured: true, privacyVersion: intake.privacyVersion, preview: environment === "preview" });
  }
  if (submitting) {
    const body = await readJson(request, 32_768);
    const kind = path.endsWith("contacts") ? "inquiries" : "consultations";
    onlyFields(body, ["name", "email", "preferredLanguage", "consent", ...(kind === "consultations"
      ? ["consultationType", "topic", "preferredTime1", "preferredTime2", "preferredTimezone"]
      : ["inquiryType", "message"])]);
    onlyFields(body.consent, ["privacy", "privacyVersion"]);
    return receiveIntake(request, db, body, kind, now, intake, rateKey);
  }
  const auth = authentication(client, origin, secret);
  if (post && ["/api/auth/login", "/api/auth/register"].includes(path)) {
    return authenticate(auth, db, await readJson(request, 4096), path.endsWith("register"), rateKey, now);
  }
  const headers = cookieHeaders(request);
  const session = await auth.getSession({ headers });
  if (!session || session.user.status !== "active") throw new HttpError(401, "UNAUTHORIZED");
  const csrfToken = digest("csrf:" + session.session.token);
  if (write && !equalStrings(csrfToken, request.headers.get("X-CSRF-Token"))) {
    throw new HttpError(403, "FORBIDDEN");
  }
  const user = userInfo(session.user);
  if (post && path === "/api/auth/logout") {
    const result = await auth.signOut({ headers, asResponse: true });
    if (!result.ok || await auth.getSession({ headers })) throw new HttpError(503, "UNAVAILABLE");
    return withCookies({ success: true }, result);
  }
  if (path === "/api/me") {
    // Only the account holder needs the canonical login name. Never return the internal email.
    user.username = /^([a-z0-9_]{4,32})@accounts\.invalid$/.exec(session.user.email)?.[1] ?? null;
    if (!write) return json({ user, csrfToken });
  }
  if (path === "/api/me" && request.method === "PATCH") {
    await reserveAttempts(db, ["profile:" + user.id], 20, 600, now);
    const body = await readJson(request, 2048);
    onlyFields(body, ["nickname", "preferredLanguage"]);
    const nickname = text(body.nickname, 40);
    if (!LANGUAGES.includes(body.preferredLanguage)) throw new HttpError(400, "INVALID_INPUT");
    await db.prepare("UPDATE users SET nickname=?, preferred_language=?, updatedAt=? WHERE id=?")
      .bind(nickname, body.preferredLanguage, Date.now(), user.id).all();
    return json({ user: { ...user, nickname, preferredLanguage: body.preferredLanguage } });
  }
  if (path.startsWith("/api/admin/")) {
    const membership = await db.prepare(staff.sql + " AND m.user_id = ?").bind(user.id).first();
    if (!membership) throw new HttpError(403, "FORBIDDEN");
    await reserveAttempts(db, ["inbox:" + user.id], 120, 60, now);
    return routeAdmin(request, path, { OPS_DB: db, PAUSE_COMMUNITY_WRITES: "true", PAUSE_INTAKE: process.env.PAUSE_INTAKE }, {
      user, csrfToken, role: membership.role, permissions: ["consultations:read", "consultations:write"],
    }, now, client);
  }
  throw new HttpError(404, "NOT_FOUND");
}

let client;
export default {
  async fetch(request) {
    try {
      // Vercel may pass the original URL or the rewritten function URL.
      // Remove the routing key before the intake handlers validate query fields.
      const url = new URL(request.url);
      const target = url.searchParams.get("__route");
      if (target) {
        if (url.pathname === "/api" || url.pathname === "/api/index") url.pathname = "/api/" + target;
        url.searchParams.delete("__route");
        request = new Request(url, request);
      }
      const { origin, pathname, hostname } = url;
      if (pathname.startsWith("/api/guide/")) return json({ error: "AI_UNAVAILABLE" }, 503);
      const local = !process.env.VERCEL && process.env.NODE_ENV !== "production"
        && ["localhost", "127.0.0.1"].includes(hostname);
      checkOrigin(request, { APP_ORIGIN: origin, ALLOW_INSECURE_LOCAL_COOKIES: String(local) }, request.method !== "GET");
      const secret = process.env.BETTER_AUTH_SECRET;
      if (!secret || secret.length < 32) throw new HttpError(503, "UNAVAILABLE");
      client ??= connect(process.env);
      const environment = process.env.VERCEL ? process.env.VERCEL_ENV : "development";
      const deployment = (await client.execute("SELECT environment FROM mli_deployment WHERE id = 1")).rows[0];
      if (!environment || environment !== deployment?.environment) throw new HttpError(503, "UNAVAILABLE");
      return await route(request, client, secret, origin, environment);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.code }, error.status, error.headers);
      // Never emit the request, a library exception, or database arguments to runtime logs.
      return json({ error: "UNAVAILABLE" }, 503);
    }
  },
};

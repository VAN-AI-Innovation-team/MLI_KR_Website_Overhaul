import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/libsql";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { HttpError, LANGUAGES, json } from "../../backend/src/http.js";
import { onlyFields } from "../../backend/src/intake.js";
import { reserveAttempts } from "../../backend/src/rate.js";

const date = () => integer({ mode: "timestamp_ms" });
const common = () => ({ id: text().primaryKey(), createdAt: date().notNull(), updatedAt: date().notNull() });
const schema = {
  user: sqliteTable("users", {
    ...common(), name: text("nickname").notNull(), email: text().unique().notNull(),
    emailVerified: integer({ mode: "boolean" }).notNull(), image: text(),
    preferredLanguage: text("preferred_language").notNull(), privacyVersion: text("privacy_version").notNull(),
    status: text().notNull().default("active"),
  }),
  account: sqliteTable("account", {
    ...common(), accountId: text().notNull(), providerId: text().notNull(), userId: text().notNull(),
    password: text(), accessToken: text(), refreshToken: text(), idToken: text(),
    accessTokenExpiresAt: date(), refreshTokenExpiresAt: date(), scope: text(),
  }),
  session: sqliteTable("session", {
    ...common(), token: text().unique().notNull(), expiresAt: date().notNull(),
    userId: text().notNull(), ipAddress: text(), userAgent: text(),
  }),
  verification: sqliteTable("verification", {
    ...common(), identifier: text().notNull(), value: text().notNull(), expiresAt: date().notNull(),
  }),
};

export function authentication(client, origin, secret) {
  const secure = origin.startsWith("https:");
  return betterAuth({
    baseURL: origin, secret,
    database: drizzleAdapter(drizzle(client, { schema }), { provider: "sqlite", schema, transaction: true }),
    emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 128 },
    user: { additionalFields: {
      preferredLanguage: { type: "string", required: true },
      privacyVersion: { type: "string", required: true },
      status: { type: "string", input: false, defaultValue: "active" },
    } },
    session: { expiresIn: 8 * 3600, disableSessionRefresh: true, cookieCache: { enabled: false } },
    advanced: {
      useSecureCookies: secure, ipAddress: { disableIpTracking: true },
      database: { generateId: "uuid" },
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure, path: "/" },
    },
    logger: { disabled: true }, telemetry: { enabled: false },
  }).api;
}

// Only forward the session cookie. Do not store IPs or browser fingerprints.
export const cookieHeaders = request => new Headers({ cookie: request.headers.get("cookie") ?? "" });

export function withCookies(data, result) {
  const response = json(data);
  for (const cookie of result.headers.getSetCookie()) response.headers.append("Set-Cookie", cookie);
  return response;
}

export async function authenticate(auth, db, body, register, ip, now) {
  onlyFields(body, register ? ["username", "password", "privacy", "language"] : ["username", "password"]);
  const { username, password, language, privacy } = body;
  if (typeof username !== "string" || !/^[a-zA-Z0-9_]{4,32}$/.test(username)
    || typeof password !== "string" || password.length < 12 || password.length > 128 || !password.trim()) {
    throw new HttpError(400, "INVALID_INPUT");
  }
  if (register && (!LANGUAGES.includes(language) || privacy !== true)) throw new HttpError(400, "INVALID_INPUT");
  const identifier = username.toLowerCase();
  if (register) await reserveAttempts(db, ["register:" + ip], 5, 3600, now);
  else await reserveAttempts(db, ["login:" + ip, "user:" + identifier], 10, 600, now);

  // Better Auth's credential provider indexes by email. Use an internal
  // non-deliverable key so no personal email or mail service is required.
  const credentials = { email: identifier + "@accounts.invalid", password, rememberMe: false };
  const result = register
    ? await auth.signUpEmail({ body: { ...credentials, name: username, preferredLanguage: language,
        privacyVersion: "account-v1" }, asResponse: true })
    : await auth.signInEmail({ body: credentials, asResponse: true });
  if (!result.ok) {
    if (result.status >= 500) throw new HttpError(503, "UNAVAILABLE");
    throw new HttpError(register ? 409 : 401, register ? "REGISTRATION_FAILED" : "INVALID_LOGIN");
  }
  const { user, token } = await result.json();
  if (!token || !user || user.status !== "active") throw new HttpError(401, "INVALID_LOGIN");
  return withCookies({ user: { id: user.id } }, result);
}

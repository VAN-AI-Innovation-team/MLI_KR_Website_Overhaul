import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createLocalAuthRuntime } from "./local-auth-runtime.mjs";
import { projectComment, projectPost } from '../src/publication.js';
import { runScheduledPublications } from '../src/editorial-admin.js';
import { demoGuideResponse, renderGuidePage, seedGuide } from './guide-demo.mjs';

export const DEMO_CODE = "MLI-DEMO-ADMIN-2026-LOCAL-ONLY-123456";
const ACCOUNTS = [
  {
    key: "member",
    subject: "demo-member",
    nickname: "test",
    label: "test",
    role: "member",
  },
  {
    key: "other",
    subject: "demo-other",
    nickname: "다른 회원",
    label: "다른 회원",
    role: "member",
  },
  {
    key: "operator",
    subject: "demo-operator",
    nickname: "MLI 운영자",
    label: "운영자",
    role: "admin",
  },
];
const FILES = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/stage3": ["stage3.html", "text/html; charset=utf-8"],
  "/stage3.css": ["stage3.css", "text/css; charset=utf-8"],
  "/stage3.js": ["stage3.js", "text/javascript; charset=utf-8"],
  "/stage4": ["stage4.html", "text/html; charset=utf-8"],
  "/stage4.css": ["stage4.css", "text/css; charset=utf-8"],
  "/stage4.js": ["stage4.js", "text/javascript; charset=utf-8"],
  '/stage5/admin': ['guide-admin.html', 'text/html; charset=utf-8'],
  '/guide-admin.js': ['guide-admin.js', 'text/javascript; charset=utf-8'],
  '/guide-preview.css': ['guide-preview.css', 'text/css; charset=utf-8'],
  '/guide-preview.js': ['guide-preview.js', 'text/javascript; charset=utf-8'],
  '/guide-stream.js': ['guide-stream.js', 'text/javascript; charset=utf-8'],
  '/guide-copy.js': ['guide-copy.js', 'text/javascript; charset=utf-8'],
};

async function seed(runtime, website) {
  const now = Math.floor(Date.now() / 1000);
  for (const account of ACCOUNTS) {
    const userId = crypto.randomUUID();
    const postId = crypto.randomUUID();
    await runtime.ops.batch([
      runtime.ops
        .prepare(
          `INSERT INTO users (id, nickname, terms_version, privacy_version, consented_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          userId,
          website ? ({ member: 'MLI 회원', other: '하늘', operator: 'MLI 운영자' })[account.key] : account.nickname,
          runtime.policies.termsVersion,
          runtime.policies.privacyVersion,
          now,
          now,
          now,
        ),
      runtime.ops
        .prepare(
          `INSERT INTO auth_identities (id, user_id, provider, subject, email)
        VALUES (?, ?, 'google', ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          userId,
          account.subject,
          `${account.key}@example.invalid`,
        ),
      runtime.ops
        .prepare(
          `INSERT INTO posts (id, board_type, author_id, slug, status, published_at, created_at, updated_at)
        VALUES (?, 'community', ?, ?, 'review', ?, ?, ?)`,
        )
        .bind(postId, userId, `demo-${account.key}`, now, now, now),
      runtime.ops
        .prepare(
          `INSERT INTO post_translations (post_id, locale, title, body)
        VALUES (?, 'ko', ?, ?)`,
        )
        .bind(postId, website ? '회의에서 모두의 의견을 듣는 방법' : `${account.label}의 리더십 탐색 기록`,
          website ? '이번 주에는 회의를 시작하기 전에 각자 생각을 정리할 시간을 가졌습니다. 평소보다 다양한 의견을 들을 수 있었어요.' : 'test'),
      runtime.ops
        .prepare(
          `INSERT INTO comments (id, post_id, author_id, body, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          postId,
          userId,
          account.key === "other" ? "저는 회의 전에 질문을 미리 공유해 봤어요." :
            website ? '다음에는 글로 의견을 나누는 시간도 가져보려고 합니다.' : `${account.label} test`,
          now,
          now,
        ),
    ]);
    if (account.role === "admin") {
      await runtime.ops
        .prepare(
          "INSERT INTO admin_memberships (user_id, role) VALUES (?, 'admin')",
        )
        .bind(userId)
        .run();
    }
  }
  const operator = await runtime.ops.prepare("SELECT user_id FROM auth_identities WHERE subject = 'demo-operator'").first();
  const publicId = crypto.randomUUID();
  await runtime.ops.batch([
    runtime.ops.prepare(`INSERT INTO posts
      (id, board_type, author_id, slug, status, is_pinned, comments_enabled, published_at, created_at, updated_at)
      VALUES (?, 'notice', ?, 'demo-welcome', 'published', 1, 0, ?, ?, ?)`)
      .bind(publicId, operator.user_id, now, now, now),
    runtime.ops.prepare(`INSERT INTO post_translations (post_id, locale, title, summary, body, status, reviewed_by, approved_at, updated_at)
      VALUES (?, 'ko', '함께 배우는 리더십, MLI 커뮤니티에 오신 것을 환영합니다',
      '작은 경험과 질문을 나누며 더 나은 리더십을 만들어 갑니다.',
      '나의 강점이 팀의 성장이 되는 곳, MLI 커뮤니티입니다.\n\n현장에서 만난 리더십의 질문과 경험을 자유롭게 나눠 주세요. 회원이 작성한 글은 운영자 검수 후 게시됩니다. 서로의 관점을 존중하며 함께 배워 갑니다.', 'approved', ?, ?, ?)`)
      .bind(publicId, operator.user_id, now, now),
    runtime.ops.prepare(`UPDATE posts SET status = 'published', comments_enabled = 1 WHERE author_id =
      (SELECT user_id FROM auth_identities WHERE subject = 'demo-other')`),
    runtime.ops.prepare(`UPDATE post_translations SET status = 'approved', reviewed_by = ?, approved_at = ?,
      title = '팀원의 강점을 발견하는 첫 번째 질문', summary = '일대일 대화에서 시작한 작은 변화의 기록',
      body = '팀원에게 가장 몰입했던 순간을 물었습니다.\n\n성과를 먼저 확인하던 대화에서, 즐겁게 일했던 경험을 듣는 대화로 바꾸니 서로의 강점이 조금씩 보이기 시작했습니다. 여러분은 어떤 질문으로 대화를 시작하시나요?'
      WHERE post_id IN (SELECT id FROM posts WHERE author_id = (SELECT user_id FROM auth_identities WHERE subject = 'demo-other'))`)
      .bind(operator.user_id, now),
  ]);
  const publicPosts = await runtime.ops.prepare("SELECT * FROM posts WHERE status = 'published'").all();
  for (const post of publicPosts.results) await projectPost({ OPS_DB: runtime.ops, CONTENT_DB: runtime.content }, post);
  const comments = await runtime.ops.prepare(`SELECT c.* FROM comments c JOIN posts p ON p.id = c.post_id
    WHERE p.status = 'published' AND p.comments_enabled = 1 AND c.status = 'published'`).all();
  for (const comment of comments.results) await projectComment({ OPS_DB: runtime.ops, CONTENT_DB: runtime.content }, comment);
  await seedGuide(runtime, operator.user_id, now);
  const receipt = (prefix, created) => {
    const date = new Date(created * 1000).toISOString().slice(0, 10).replaceAll('-', '');
    return `${prefix}-${date}-${crypto.randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`;
  };
  const samples = [
    { name: '김○지', type: 'individual', status: 'new', topic: '처음 팀장을 맡았습니다. 팀원의 강점을 발견하고 업무를 배분하는 방법을 상담하고 싶습니다.', organization: null, age: 600 },
    { name: '박○연', type: 'organization', status: 'reviewing', topic: '구성원 20명을 위한 강점 기반 리더십 워크숍을 준비하고 있습니다. 프로그램과 진행 방식을 논의하고 싶습니다.', organization: '함께성장 팀', age: 3600 },
    { name: '최○윤', type: 'organization', status: 'proposed', topic: '신임 리더 온보딩 프로그램에 강점 진단과 코칭을 도입하려고 합니다. 가능한 일정과 구성을 문의합니다.', organization: '내일교육', age: 86400 },
    { name: '이○호', type: 'other', status: 'confirmed', topic: '커리어 전환 과정에서 나의 강점을 정리하고, 앞으로의 리더십 방향을 함께 점검하고 싶습니다.', organization: null, age: 172800 },
  ];
  for (const [index, sample] of samples.entries()) {
    const id = crypto.randomUUID();
    await runtime.ops.batch([
      runtime.ops.prepare(`INSERT INTO consultations
        (id, receipt_number, idempotency_key, request_hash, name, email, phone, consultation_type, topic, organization,
        preferred_time_1, preferred_timezone, preferred_mode, privacy_consent_version, privacy_consented_at,
        status, assigned_admin_id, internal_note, confirmed_time, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, '010-0000-0000', ?, ?, ?, ?, 'Asia/Seoul', 'online', ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, receipt('C', now - sample.age), crypto.randomUUID(), 'a'.repeat(64), sample.name,
          `sample${index + 1}@example.invalid`, sample.type, sample.topic, sample.organization, now + (index + 2) * 86400,
          runtime.intakePrivacyVersion, now - sample.age, sample.status, index ? operator.user_id : null,
          index ? '신청 내용을 확인하고 다음 일정을 준비해 주세요.' : '',
          sample.status === 'confirmed' ? now + 5 * 86400 : null, now - sample.age, now - sample.age),
      runtime.ops.prepare(`INSERT INTO audit_events (id, actor_kind, action, target_type, target_id, next_state, request_id, created_at)
        VALUES (?, 'system', 'intake.demo_seeded', 'consultation', ?, ?, ?, ?)`)
        .bind(crypto.randomUUID(), id, sample.status, crypto.randomUUID(), now - sample.age),
    ]);
  }
  for (const [index, inquiry] of [
    { name: '정○늘', type: 'partnership', message: '청년 리더십 교육 프로그램의 공동 운영을 제안하고 싶습니다.', status: 'new' },
    { name: '윤○수', type: 'research', message: '강점 기반 리더십 관련 연구 자료와 협업 가능 여부를 문의합니다.', status: 'reviewing' },
  ].entries()) {
    const id = crypto.randomUUID();
    await runtime.ops.batch([
      runtime.ops.prepare(`INSERT INTO inquiries (id, receipt_number, idempotency_key, request_hash, inquiry_type, name, email,
        message, privacy_consent_version, privacy_consented_at, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, receipt('I', now - 1800 - index * 3600), crypto.randomUUID(), 'b'.repeat(64), inquiry.type,
          inquiry.name, `contact${index + 1}@example.invalid`, inquiry.message, runtime.intakePrivacyVersion,
          now - 1800 - index * 3600, inquiry.status, now - 1800 - index * 3600, now - 1800 - index * 3600),
      runtime.ops.prepare(`INSERT INTO audit_events (id, actor_kind, action, target_type, target_id, next_state, request_id, created_at)
        VALUES (?, 'system', 'intake.demo_seeded', 'inquiry', ?, ?, ?, ?)`)
        .bind(crypto.randomUUID(), id, inquiry.status, crypto.randomUUID(), now),
    ]);
  }
}

async function requestBody(request, maxSize = 512_000) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxSize)
      throw Object.assign(new Error("BODY_TOO_LARGE"), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function sendJson(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

export async function startDemoServer({
  port = 8788, guide = { generate: demoGuideResponse }, cookiePrefix = 'mli_demo_', siteFiles, siteLogin, adminCode = DEMO_CODE,
} = {}) {
  let runtime;
  let origin;
  const server = createServer(async (request, response) => {
    try {
      if (!runtime) return sendJson(response, 503, { error: "DEMO_STARTING" });
      if (request.headers.host !== new URL(origin).host)
        return sendJson(response, 421, { error: "HOST_FORBIDDEN" });
      const url = new URL(request.url, origin);
      if (url.origin !== origin)
        return sendJson(response, 421, { error: "HOST_FORBIDDEN" });
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.setHeader("Referrer-Policy", "no-referrer");
      response.setHeader("Cache-Control", "no-store");
      response.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      );
      if (request.method === 'GET' || request.method === 'HEAD') {
        const file = siteFiles ? await siteFiles.get(url.pathname)
          : Object.hasOwn(FILES, url.pathname) ? FILES[url.pathname] : undefined;
        if (file) {
          const [name, mimeType, status = 200] = file;
          const path = name instanceof URL ? name : new URL(`../demo/${name}`, import.meta.url);
          const content = request.method === 'HEAD' ? undefined : await readFile(path);
          response.writeHead(status, { 'Content-Type': mimeType });
          return response.end(content);
        }
        const page = siteFiles ? null : renderGuidePage(url.pathname, origin);
        if (page !== null) {
          response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          return response.end(request.method === 'HEAD' ? undefined : page);
        }
      }
      if (!siteFiles && url.pathname === "/demo/config" && request.method === "GET") {
        return sendJson(response, 200, {
          mode: "local-test",
          accounts: ACCOUNTS.map(({ key, label, role }) => ({
            key,
            label,
            role,
          })),
          demoAdminCode: adminCode,
          stage: 5,
        });
      }
      const localLogin = siteFiles && url.pathname === '/api/auth/local';
      let loginBody;
      if (siteFiles && url.pathname === '/api/auth/google') {
        return sendJson(response, 404, { error: 'NOT_FOUND' });
      }
      if (localLogin || (!siteFiles && url.pathname === "/demo/credential" && request.method === "POST")) {
        if (request.method !== 'POST') return sendJson(response, 405, { error: 'METHOD_NOT_ALLOWED' });
        if (url.search) return sendJson(response, 400, { error: 'INVALID_INPUT' });
        if (request.headers.origin !== origin)
          return sendJson(response, 403, { error: "ORIGIN_FORBIDDEN" });
        if (
          request.headers["content-type"]?.split(";")[0] !== "application/json"
        ) {
          return sendJson(response, 415, { error: "JSON_REQUIRED" });
        }
        let body;
        try {
          body = JSON.parse((await requestBody(request, 4096)).toString("utf8"));
        } catch (error) {
          if (error.status) throw error;
          return sendJson(response, 400, { error: "INVALID_JSON" });
        }
        const token = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
        if (!token(body?.nonce)) return sendJson(response, 400, { error: 'INVALID_INPUT' });
        let key = body.account;
        if (localLogin) {
          if (!token(body.csrfToken) || Object.keys(body).some(k => !['username','password','nonce','csrfToken'].includes(k))) {
            return sendJson(response, 400, { error: 'INVALID_INPUT' });
          }
          const result = await siteLogin(body);
          if (result.retry) {
            response.setHeader('Retry-After', String(result.retry));
            return sendJson(response, 429, { error: 'LOGIN_RATE_LIMITED' });
          }
          if (!result.key) return sendJson(response, 401, { error: 'INVALID_LOGIN' });
          key = result.key;
        }
        const account = ACCOUNTS.find(account => account.key === key);
        if (!account) return sendJson(response, 400, { error: 'DEMO_ACCOUNT_INVALID' });
        const credential = await runtime.issueCredential({
          subject: account.subject,
          email: `${account.key}@example.invalid`,
          nonce: body.nonce,
        });
        if (!localLogin) return sendJson(response, 200, { credential });
        // Only the internal identity proof reaches the Worker. It checks the nonce,
        // one-time challenge cookie and CSRF token before rotating the session.
        url.pathname = '/api/auth/google';
        loginBody = JSON.stringify({ credential, csrfToken: body.csrfToken });
      }
      if (!siteFiles && url.pathname === "/demo/state" && request.method === "GET") {
        const now = Math.floor(Date.now() / 1000);
        const [opsTables, publicTables, views, users, members, admins, audits] =
          await Promise.all([
            runtime.ops
              .prepare(
                "SELECT count(*) AS n FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
              )
              .first(),
            runtime.content
              .prepare(
                "SELECT count(*) AS n FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
              )
              .first(),
            runtime.content
              .prepare(
                "SELECT count(*) AS n FROM sqlite_schema WHERE type = 'view'",
              )
              .first(),
            runtime.ops.prepare("SELECT count(*) AS n FROM users").first(),
            runtime.ops
              .prepare(
                "SELECT count(*) AS n FROM sessions WHERE kind = 'member' AND revoked_at IS NULL AND expires_at > ?",
              )
              .bind(now)
              .first(),
            runtime.ops
              .prepare(
                "SELECT count(*) AS n FROM sessions WHERE kind = 'admin' AND revoked_at IS NULL AND expires_at > ? AND last_seen_at > ?",
              )
              .bind(now, now - 1800)
              .first(),
            runtime.ops
              .prepare("SELECT count(*) AS n FROM audit_events")
              .first(),
          ]);
        return sendJson(response, 200, {
          databases: 2,
          opsTables: opsTables.n,
          publicTables: publicTables.n,
          views: views.n,
          users: users.n,
          memberSessions: members.n,
          adminSessions: admins.n,
          auditEvents: audits.n,
        });
      }
      if (url.pathname.startsWith("/api/")) {
        const headers = new Headers();
        for (const name of [
          "origin",
          "content-type",
          "x-csrf-token",
          "sec-fetch-site",
          "idempotency-key",
        ]) {
          if (request.headers[name]) headers.set(name, request.headers[name]);
        }
        headers.set("CF-Connecting-IP", "127.0.0.1");
        // Cookies are scoped to a host rather than a port. Give the local demo
        // a separate namespace so it cannot replace the normal dev server's cookies.
        const cookies = (request.headers.cookie ?? "")
          .split(";")
          .map((value) => value.trim())
          .filter((value) => value.startsWith(cookiePrefix))
          .map((value) => 'mli_' + value.slice(cookiePrefix.length));
        if (cookies.length) headers.set("Cookie", cookies.join("; "));
        const body = ["GET", "HEAD"].includes(request.method)
          ? undefined
          : loginBody ?? await requestBody(request);
        const result = await runtime.simulator.dispatchFetch(url.href, {
          method: request.method,
          headers,
          body: body?.length ? body : undefined,
        });
        for (const [name, value] of result.headers) {
          if (name.toLowerCase() !== "set-cookie")
            response.setHeader(name, value);
        }
        const outgoingCookies = result.headers
          .getSetCookie()
          .map((value) => value.replace(/^mli_/, cookiePrefix));
        if (outgoingCookies.length)
          response.setHeader("Set-Cookie", outgoingCookies);
        response.writeHead(result.status);
        if (result.headers.get('content-type')?.startsWith('text/event-stream') && result.body) {
          response.flushHeaders();
          await pipeline(Readable.fromWeb(result.body), response);
          return;
        }
        return response.end(Buffer.from(await result.arrayBuffer()));
      }
      return sendJson(response, 404, { error: "NOT_FOUND" });
    } catch (error) {
      if (!response.headersSent)
        sendJson(response, error.status ?? 503, {
          error: error.status ? error.message : "DEMO_UNAVAILABLE",
        });
      else response.end();
    }
  });
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolveListen);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
  try {
    runtime = await createLocalAuthRuntime({
      origin,
      adminCode,
      adminSubjects: ["demo-operator"],
      intake: true,
      guide: guide ? { ...guide, hasPage: path => siteFiles ? siteFiles.has(path) : renderGuidePage(path, origin) !== null } : null,
    });
    await seed(runtime, Boolean(siteFiles));
    if (siteFiles) {
      const names = {
        ko: ['로그인', '관리자 입장'], en: ['Sign in', 'Administrator sign-in'], 'zh-CN': ['登录','管理员入口'],
        es: ['Iniciar sesión','Entrada de operador'], fr: ['Connexion','Accès administrateur'], ja: ['ログイン','管理者ログイン'],
      };
      await runtime.content.batch(Object.entries(names).flatMap(([locale, labels]) =>
        ['login','admin_entry'].map((key, index) => runtime.content.prepare(`INSERT INTO route_registry
          (id, route_key, locale, path, label, description, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)`)
          .bind(crypto.randomUUID(), key, locale, '/' + locale.toLowerCase() + '/' + key.replace('_', '-'), labels[index], labels[index]))));
    }
  } catch (error) {
    await new Promise((resolveClose) => server.close(resolveClose));
    await runtime?.dispose();
    throw error;
  }
  const timer = siteFiles && setInterval(() => {
    runScheduledPublications({ OPS_DB: runtime.ops, CONTENT_DB: runtime.content, ADMIN_GOOGLE_SUBJECTS: 'demo-operator' },
      Math.floor(Date.now()/1000)).catch(() => console.warn('Scheduled publication check failed'));
  }, 60000);
  return {
    origin,
    async close() {
      clearInterval(timer);
      server.closeAllConnections();
      await new Promise((resolveClose) => server.close(resolveClose));
      await runtime.dispose();
    },
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const portIndex = process.argv.indexOf("--port");
  const port = portIndex < 0 ? 8788 : Number(process.argv[portIndex + 1]);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid local demo port");
  const demo = await startDemoServer({ port, cookiePrefix: port === 8790 ? 'mli_guide_demo_' : 'mli_demo_' });
  console.log(`MLI backend demo ready at ${demo.origin}`);
  console.log(
    "Local test authentication with isolated D1 storage. Google account setup is required for real sign-in.",
  );
  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    await demo.close();
    process.exit(0);
  }
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
}

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createWorker } from '../src/worker.js';
import { csrfFor, randomToken, sha256 } from '../src/http.js';
import { projectPost, projectComment, flushPublications } from '../src/publication.js';

function database(t, kind, through = '9999') {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const directory = new URL(`../migrations/${kind}/`, import.meta.url);
  for (const name of readdirSync(directory).filter(name => name.endsWith('.sql') && name <= through).sort()) {
    db.exec(readFileSync(new URL(name, directory), 'utf8'));
  }
  t.after(() => db.close());
  return db;
}
function d1(db, state, content = false) {
  function prepare(sql, values = []) {
    return {
      bind: (...args) => prepare(sql, args),
      execute() {
        try {
          const results = db.prepare(sql).all(...values);
          return { results, success: true, meta: { changes: db.prepare('SELECT changes() AS n').get().n } };
        } catch (error) { state.error = error.message; throw error; }
      },
      async first() { return this.execute().results[0] ?? null; },
      async all() { return this.execute(); },
      async run() { return this.execute(); },
    };
  }
  return { prepare, async batch(statements) {
    if (content && state.failContent) throw new Error('private-content-database-error');
    db.exec('BEGIN');
    try {
      const result = statements.map(statement => statement.execute());
      db.exec('COMMIT'); return result;
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  } };
}
function insert(db, table, value) {
  const fields = Object.keys(value);
  db.prepare(`INSERT INTO ${table} (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`).run(...Object.values(value));
}
async function fixture(t) {
  const state = { now: 1800000000, failContent: false, error: null };
  const ops = database(t, 'ops');
  const content = database(t, 'content');
  const env = { OPS_DB: d1(ops, state), CONTENT_DB: d1(content, state, true), APP_ORIGIN: 'https://mli.example',
    GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com', TERMS_VERSION: 'v1', PRIVACY_VERSION: 'v1',
    ADMIN_GOOGLE_SUBJECTS: '', ADMIN_CODE_SHA256: await sha256('test-only-code-with-at-least-thirty-two-characters') };
  const worker = createWorker({ clock: () => state.now });
  const f = { state, ops, content, env };
  f.call = async (path, { method = 'GET', body, actor, csrf = actor?.csrf, origin = env.APP_ORIGIN, key, headers = {} } = {}) => {
    const h = new Headers(headers);
    if (origin !== null) h.set('Origin', origin);
    if (actor) h.set('Cookie', actor.cookies);
    if (csrf) h.set('X-CSRF-Token', csrf);
    if (body !== undefined) h.set('Content-Type', 'application/json');
    if (key) h.set('Idempotency-Key', key);
    const response = await worker.fetch(new Request(`${env.APP_ORIGIN}${path}`, { method, headers: h,
      body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: response.status, body: await response.json(), response };
  };
  f.actor = async role => {
    const id = crypto.randomUUID();
    const token = randomToken();
    const memberId = crypto.randomUUID();
    const subject = `subject-${id}`;
    insert(ops, 'users', { id, nickname: role ?? '회원', terms_version: 'v1', privacy_version: 'v1', consented_at: state.now });
    insert(ops, 'auth_identities', { id: crypto.randomUUID(), user_id: id, provider: 'google', subject, email: `${id}@private.invalid` });
    insert(ops, 'sessions', { id: memberId, user_id: id, kind: 'member', token_hash: await sha256(token),
      created_at: state.now, last_seen_at: state.now, expires_at: state.now + 86400 });
    const actor = { id, memberCsrf: await csrfFor(token), csrf: await csrfFor(token), cookies: `__Host-mli_session=${token}` };
    if (role) {
      insert(ops, 'admin_memberships', { user_id: id, role });
      const adminToken = randomToken();
      insert(ops, 'sessions', { id: crypto.randomUUID(), user_id: id, kind: 'admin', admin_user_id: id,
        token_hash: await sha256(adminToken), member_session_id: memberId, admin_code_fingerprint: await sha256(env.ADMIN_CODE_SHA256),
        created_at: state.now, last_seen_at: state.now, expires_at: state.now + 28800 });
      env.ADMIN_GOOGLE_SUBJECTS += `${env.ADMIN_GOOGLE_SUBJECTS ? ',' : ''}${subject}`;
      actor.cookies += `; __Host-mli_admin=${adminToken}`;
      actor.csrf = await csrfFor(adminToken);
    }
    return actor;
  };
  f.create = async (actor, extra = {}, admin = false) => {
    const result = await f.call(admin ? '/api/admin/posts' : '/api/posts', { method: 'POST', actor,
      body: { title: '리더십 이야기', summary: '함께 배우는 리더십', body: '내가 발견한 팀의 강점', ...extra } });
    assert.equal(result.status, 201, `${JSON.stringify(result.body)} ${state.error}`);
    return result.body.item;
  };
  f.publish = async (admin, id) => {
    const current = (await f.call(`/api/admin/posts/${id}`, { actor: admin })).body.item;
    const approval = await f.call(`/api/admin/posts/${id}/approve`, { method: 'POST', actor: admin,
      body: { version: current.version, locale: current.originalLanguage } });
    assert.equal(approval.status, 200, `${JSON.stringify(approval.body)} ${state.error}`);
    const published = await f.call(`/api/admin/posts/${id}/publish`, { method: 'POST', actor: admin,
      body: { version: approval.body.item.version } });
    assert.equal(published.status, 200, `${JSON.stringify(published.body)} ${state.error}`);
    return published.body.item;
  };
  return f;
}
const count = (db, table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;

test('pausing community writes keeps public posts and notices available', async t => {
  const f = await fixture(t);
  const member = await f.actor();
  const editor = await f.actor('editor');
  const post = await f.publish(editor, (await f.create(member)).id);
  await f.publish(editor, (await f.create(editor, { boardType: 'notice' }, true)).id);
  f.env.PAUSE_COMMUNITY_WRITES = 'true';
  for (const path of ['/api/posts','/api/posts/' + post.id + '/comments']) {
    assert.equal((await f.call(path,{ method:'POST',actor:member,body:{title:'새 글',body:'댓글'} })).status,503);
    assert.equal((await f.call(path)).status,200);
  }
  assert.equal((await f.call('/api/posts?boardType=notice')).body.items.length,1);
  assert.equal((await f.call('/api/posts?boardType=community')).body.items.length,1);
});

test('scheduled republication restores visible replies in the same run even with other work queued', async t => {
  const f = await fixture(t);
  const member = await f.actor();
  const editor = await f.actor('editor');
  const post = await f.publish(editor, (await f.create(member)).id);
  const path = '/api/admin/posts/' + post.id;
  const replies = '/api/posts/' + post.id + '/comments';
  assert.equal((await f.call(replies, { method: 'POST', actor: member, body: { body: '보존될 댓글' } })).status, 201);
  const edit = await f.call(path, { method: 'PATCH', actor: editor, body: { version: post.version, title: '수정한 제목' } });
  assert.equal(edit.status, 200);
  assert.equal(count(f.content, 'published_comments'), 0);
  const approve = await f.call(path + '/approve', { method: 'POST', actor: editor, body: { version: edit.body.item.version } });
  assert.equal(approve.status, 200);
  const scheduledAt = f.state.now + 90;
  assert.equal((await f.call(path + '/schedule', { method: 'POST', actor: editor,
    body: { version: approve.body.item.version, scheduledAt } })).status, 200);
  for (let i = 0; i < 10; i++) {
    insert(f.ops, 'publication_jobs', { id: crypto.randomUUID(), target_type: 'post', target_id: crypto.randomUUID(),
      target_version: 100, operation: 'sync', available_at: scheduledAt, created_at: f.state.now, updated_at: f.state.now });
  }
  f.state.now = scheduledAt;
  await createWorker({ clock: () => f.state.now }).scheduled({}, f.env);
  assert.equal((await f.call(replies)).body.items[0].body, '보존될 댓글');
  assert.equal(f.ops.prepare("SELECT count(*) n FROM publication_jobs WHERE status='pending'").get().n, 10);
});

test('scheduled posts are approved, version-bound, cancellable and recheck publisher rights at execution', async t => {
  const f = await fixture(t);
  const editor = await f.actor('editor');
  const worker = createWorker({clock: () => f.state.now});
  async function reserve() {
    const item = await f.create(editor, { boardType: 'press' }, true);
    const root = '/api/admin/posts/' + item.id;
    const act = (action, body) => f.call(root + '/' + action, { method: 'POST', actor: editor, body });
    const scheduledAt = f.state.now + 90;
    assert.equal((await act('schedule',{version:1,scheduledAt})).status,409);
    assert.equal((await act('approve',{version:1})).status,200);
    assert.equal((await act('schedule',{version:2,scheduledAt:f.state.now})).status,400);
    const reserved = await act('schedule',{version:2,scheduledAt});
    assert.equal(reserved.status,200);
    assert.equal(reserved.body.item.scheduledAt,scheduledAt);
    return { id:item.id, act, root };
  }
  const onTime = await reserve(), cancelled = await reserve(), edited = await reserve();
  assert.equal((await cancelled.act('unschedule',{version:3})).status,200);
  const update = await f.call(edited.root,{method:'PATCH', actor:editor, body:{version:3,title:'새로운 초안'}});
  assert.equal(update.body.item.scheduledAt,null);
  await worker.scheduled({},f.env);
  assert.equal((await f.call('/api/posts')).body.items.length,0);
  f.state.now += 90;
  await worker.scheduled({},f.env);
  await worker.scheduled({},f.env);
  assert.deepEqual((await f.call('/api/posts')).body.items.map(p=>p.id),[onTime.id]);
  const blocked = await reserve();
  f.env.ADMIN_GOOGLE_SUBJECTS = '';
  f.state.now += 91;
  await worker.scheduled({},f.env);
  assert.equal((await f.call('/api/posts/' + blocked.id)).status,404);
  assert.equal(f.ops.prepare("SELECT count(*) n FROM audit_events WHERE action='post.schedule_blocked'").get().n,1);
  assert.equal(f.ops.prepare("SELECT count(*) n FROM audit_events WHERE action='post.scheduled_publish'").get().n,1);
});

test('member posts require origin and CSRF, start in review, and enforce ownership and field allowlists', async t => {
  const f = await fixture(t);
  const member = await f.actor();
  const other = await f.actor();
  const item = await f.create(member);
  assert.equal(item.status, 'review');
  assert.equal((await f.call('/api/posts')).body.items.length, 0);
  assert.equal((await f.call(`/api/posts/${item.id}`)).status, 404);
  assert.equal((await f.call(`/api/me/posts/${item.id}`, { actor: other })).status, 404);
  assert.equal((await f.call(`/api/posts/${item.id}`, { method: 'PATCH', actor: other, body: { version: 1, title: '가로채기' } })).status, 404);
  assert.equal((await f.call(`/api/posts/${item.id}`, { method: 'DELETE', actor: other, body: { version: 1 } })).status, 404);
  for (const body of [{ status: 'published' }, { boardType: 'notice' }, { isPinned: true }, { authorId: other.id }]) {
    assert.equal((await f.call('/api/posts', { method: 'POST', actor: member,
      body: { title: '글', body: '내용', ...body } })).status, 400);
  }
  for (const options of [{ csrf: null }, { origin: null }, { origin: 'https://other.example' }]) {
    assert.equal((await f.call('/api/posts', { method: 'POST', actor: member, body: { title: '글', body: '내용' }, ...options })).status, 403);
  }
  assert.equal((await f.call('/api/posts', { method: 'POST', body: { title: '글', body: '내용' } })).status, 401);
  assert.equal(count(f.content, 'published_posts'), 0);
});

test('official publication requires approval, publishes only approved locales and excludes all private fields', async t => {
  const f = await fixture(t);
  const editor = await f.actor('editor');
  const draft = await f.create(editor, { boardType: 'notice', slug: 'official-notice', body: '<script>alert(1)</script>',
    metaTitle: '공식 공지 검색 제목', metaDescription: '한국어 원문 검색 설명' }, true);
  assert.equal((await f.call(`/api/admin/posts/${draft.id}/publish`, { method: 'POST', actor: editor, body: { version: 1 } })).status, 409);
  const withTranslation = await f.call(`/api/admin/posts/${draft.id}`, { method: 'PATCH', actor: editor,
    body: { version: 1, locale: 'en', title: 'Leadership', body: 'English draft' } });
  assert.equal(withTranslation.status, 200, `${JSON.stringify(withTranslation.body)} ${f.state.error}`);
  const published = await f.publish(editor, draft.id);
  assert.equal(published.status, 'published');
  const publicItem = (await f.call(`/api/posts/${draft.id}?locale=en`)).body.item;
  assert.equal(publicItem.locale, 'ko');
  assert.equal(publicItem.requestedLocale, 'en');
  assert.equal(publicItem.isFallback, true);
  assert.equal(publicItem.metaTitle, '공식 공지 검색 제목');
  assert.equal(publicItem.commentsEnabled, false);
  assert.equal((await f.call('/api/posts?boardType=notice&q=alert')).body.items.length, 1);
  assert.equal((await f.call('/api/admin/posts?q=리더십&reported=0', { actor: editor })).body.total, 1);
  assert.equal(publicItem.body, '<script>alert(1)</script>');
  assert.equal(publicItem.contentFormat, 'plain_text');
  for (const field of ['authorId', 'reviewedBy', 'approvedAt', 'email', 'subject', 'translations']) assert.ok(!(field in publicItem));
  assert.equal(count(f.content, 'published_post_translations'), 1);
  assert.equal((await f.call('/api/posts?boardType=notice&q=리더십')).body.items.length, 1);
  assert.equal((await f.call('/api/posts?boardType=community')).body.items.length, 0);
});

test('content, moderation, intake and audit roles remain separated and admin writes reject member CSRF', async t => {
  const f = await fixture(t);
  const editor = await f.actor('editor');
  const moderator = await f.actor('moderator');
  const consultant = await f.actor('consultant');
  const admin = await f.actor('admin');
  const post = await f.create(editor, {}, true);
  assert.equal((await f.call('/api/admin/posts', { actor: consultant })).status, 403);
  assert.equal((await f.call('/api/admin/reports', { actor: editor })).status, 403);
  assert.equal((await f.call(`/api/admin/posts/${post.id}/approve`, { method: 'POST', actor: moderator, body: { version: 1 } })).status, 403);
  assert.equal((await f.call('/api/admin/posts', { method: 'POST', actor: moderator, body: { title: '공지', body: '본문' } })).status, 403);
  assert.equal((await f.call('/api/admin/editorial-audit-events', { actor: editor })).status, 403);
  assert.equal((await f.call('/api/admin/editorial-audit-events', { actor: admin })).status, 200);
  assert.equal((await f.call(`/api/admin/posts/${post.id}/approve`, { method: 'POST', actor: editor, csrf: editor.memberCsrf, body: { version: 1 } })).status, 403);
  f.ops.prepare('UPDATE admin_memberships SET is_active = 0 WHERE user_id = ?').run(editor.id);
  assert.equal((await f.call('/api/admin/posts', { actor: editor })).status, 403);
});

test('editing a published post retracts its copy, keeps a revision, and needs fresh approval', async t => {
  const f = await fixture(t);
  const author = await f.actor();
  const editor = await f.actor('editor');
  const post = await f.publish(editor, (await f.create(author)).id);
  const edit = await f.call(`/api/posts/${post.id}`, { method: 'PATCH', actor: author,
    body: { version: post.version, title: '새로운 제목', body: '새 본문' } });
  assert.equal(edit.status, 200, `${JSON.stringify(edit.body)} ${f.state.error}`);
  assert.equal(edit.body.item.status, 'review');
  assert.equal((await f.call(`/api/posts/${post.id}`)).status, 404);
  assert.equal(count(f.content, 'published_posts'), 0);
  const history = await f.call(`/api/me/posts/${post.id}/revisions`, { actor: author });
  assert.equal(history.body.items.length, 1);
  assert.equal(history.body.items[0].title, '리더십 이야기');
  assert.equal((await f.call(`/api/admin/posts/${post.id}/publish`, { method: 'POST', actor: editor,
    body: { version: edit.body.item.version } })).body.error, 'APPROVAL_REQUIRED');
  await f.publish(editor, post.id);
  assert.equal((await f.call(`/api/posts/${post.id}`)).body.item.title, '새로운 제목');
});

test('comments enforce parent visibility, ownership and optimistic versions; reports deduplicate and resolve', async t => {
  const f = await fixture(t);
  const member = await f.actor();
  const other = await f.actor();
  const admin = await f.actor('admin');
  const post = await f.publish(admin, (await f.create(member)).id);
  const comment = await f.call(`/api/posts/${post.id}/comments`, { method: 'POST', actor: member, body: { body: '첫 댓글' } });
  assert.equal(comment.status, 201, `${JSON.stringify(comment.body)} ${f.state.error}`);
  const id = comment.body.id;
  assert.equal((await f.call('/api/posts')).body.items[0].commentCount, 1);
  assert.equal((await f.call('/api/me/comments', { actor: member })).body.items[0].post_title, '리더십 이야기');
  assert.equal((await f.call('/api/admin/comments', { actor: admin })).body.items[0].postTitle, '리더십 이야기');
  assert.equal((await f.call(`/api/posts/${post.id}/comments?focus=${id}`)).body.items[0].id, id);
  assert.equal((await f.call(`/api/comments/${id}`, { method: 'PATCH', actor: other, body: { version: 1, body: '다른 수정' } })).status, 404);
  assert.equal((await f.call(`/api/comments/${id}`, { method: 'PATCH', actor: member, body: { version: 1, body: '고친 댓글' } })).status, 200);
  assert.equal((await f.call(`/api/comments/${id}`, { method: 'DELETE', actor: member, body: { version: 1 } })).status, 409);
  const reportBody = { targetType: 'comment', targetId: id, reason: '확인이 필요한 내용' };
  const reports = await Promise.all([1, 2].map(() => f.call('/api/reports', { method: 'POST', actor: other, body: reportBody })));
  assert.deepEqual(reports.map(r => r.status).sort(), [200, 201]);
  assert.equal(count(f.ops, 'reports'), 1);
  assert.equal(f.ops.prepare("SELECT count(*) AS n FROM audit_events WHERE action = 'report.created'").get().n, 1);
  const list = (await f.call('/api/admin/reports', { actor: admin })).body.items;
  assert.equal(list[0].targetVersion, 2);
  const resolution = await f.call(`/api/admin/reports/${list[0].id}`, { method: 'PATCH', actor: admin, body: { version: 1, status: 'resolved' } });
  assert.equal(resolution.status, 200);
  assert.equal(f.ops.prepare('SELECT resolved_by FROM reports').get().resolved_by, admin.id);
  assert.equal((await f.call(`/api/admin/reports/${list[0].id}`, { method: 'PATCH', actor: admin, body: { version: 2, status: 'reviewing' } })).status, 409);
  const hidden = await f.call('/api/admin/moderation', { method: 'POST', actor: admin, key: crypto.randomUUID(),
    body: { targetType: 'comment', targetId: id, version: 2, action: 'hide', reason: '운영 정책 확인' } });
  assert.equal(hidden.status, 200);
  assert.equal((await f.call(`/api/posts/${post.id}/comments`)).body.items.length, 0);
  assert.equal((await f.call('/api/posts')).body.items[0].commentCount, 0);
  assert.equal((await f.call(`/api/comments/${id}`, { method: 'PATCH', actor: member, body: { version: 3, body: '숨김 우회' } })).status, 409);
});

test('post hide removes public descendants; restoration goes through review and rebuilds comments', async t => {
  const f = await fixture(t);
  const member = await f.actor();
  const admin = await f.actor('admin');
  const post = await f.publish(admin, (await f.create(member)).id);
  await f.call(`/api/posts/${post.id}/comments`, { method: 'POST', actor: member, body: { body: '보존될 댓글' } });
  const key = crypto.randomUUID();
  const body = { targetType: 'post', targetId: post.id, version: post.version, action: 'hide', reason: '내용 확인 중' };
  const parallel = await Promise.all([1, 2].map(() => f.call('/api/admin/moderation', { method: 'POST', actor: admin, key, body })));
  assert.deepEqual(parallel.map(r => r.status), [200, 200]);
  assert.equal(count(f.ops, 'moderation_actions'), 1);
  assert.equal(count(f.content, 'published_posts'), 0);
  assert.equal(count(f.content, 'published_comments'), 0);
  assert.equal((await f.call(`/api/posts/${post.id}/comments`)).status, 404);
  assert.equal((await f.call('/api/admin/moderation', { method: 'POST', actor: admin, key, body: { ...body, reason: '다른 이유' } })).status, 409);
  const restore = await f.call('/api/admin/moderation', { method: 'POST', actor: admin, key: crypto.randomUUID(),
    body: { ...body, version: post.version + 1, action: 'restore' } });
  assert.equal(restore.body.status, 'review');
  assert.equal((await f.call(`/api/posts/${post.id}`)).status, 404);
  await f.publish(admin, post.id);
  assert.equal((await f.call('/api/admin/publications/retry', { method: 'POST', actor: admin, body: {} })).status, 200);
  assert.equal((await f.call(`/api/posts/${post.id}/comments`)).body.items[0].body, '보존될 댓글');
});

test('delivery failures return 202, stale copies fail closed, and retry finishes removal', async t => {
  const f = await fixture(t);
  const member = await f.actor();
  const admin = await f.actor('admin');
  const post = await f.publish(admin, (await f.create(member)).id);
  f.state.failContent = true;
  const deleted = await f.call(`/api/posts/${post.id}`, { method: 'DELETE', actor: member, body: { version: post.version } });
  assert.equal(deleted.status, 202, `${JSON.stringify(deleted.body)} ${f.state.error}`);
  assert.equal(deleted.body.publication.synchronized, false);
  assert.equal(count(f.content, 'published_posts'), 1);
  assert.equal((await f.call(`/api/posts/${post.id}`)).status, 404);
  assert.deepEqual((await f.call('/api/posts')).body.items, []);
  const jobs = await f.call('/api/admin/publications?status=failed', { actor: admin });
  assert.equal(jobs.body.items[0].lastErrorCode, 'PUBLICATION_FAILED');
  assert.ok(!JSON.stringify(jobs.body).includes('private-content'));
  f.state.failContent = false;
  assert.equal((await f.call('/api/admin/publications/retry', { method: 'POST', actor: admin, body: {} })).status, 200);
  assert.equal(count(f.content, 'published_posts'), 0);
  assert.equal((await f.call(`/api/me/posts/${post.id}`, { actor: member })).status, 404);
});

test('monotonic tombstones prevent an old in-flight publication from resurrecting a deleted post or comment', async t => {
  const f = await fixture(t);
  const member = await f.actor();
  const admin = await f.actor('admin');
  const post = await f.publish(admin, (await f.create(member)).id);
  const oldPost = f.ops.prepare('SELECT * FROM posts WHERE id = ?').get(post.id);
  const comment = await f.call(`/api/posts/${post.id}/comments`, { method: 'POST', actor: member, body: { body: '옛 댓글' } });
  const oldComment = f.ops.prepare('SELECT * FROM comments WHERE id = ?').get(comment.body.id);
  await f.call(`/api/comments/${oldComment.id}`, { method: 'DELETE', actor: member, body: { version: 1 } });
  await projectComment(f.env, oldComment);
  assert.equal(count(f.content, 'published_comments'), 0);
  await f.call(`/api/posts/${post.id}`, { method: 'DELETE', actor: member, body: { version: post.version } });
  await projectPost(f.env, oldPost);
  assert.equal(count(f.content, 'published_posts'), 0);
  assert.equal((await flushPublications(f.env, f.state.now)).synchronized, true);
});

test('concurrent edits have one winner and failed audit or outbox insertion rolls back originals and revisions', async t => {
  const f = await fixture(t);
  const member = await f.actor();
  const post = await f.create(member);
  const edits = await Promise.all(['첫 변경', '동시 변경'].map(title => f.call(`/api/posts/${post.id}`,
    { method: 'PATCH', actor: member, body: { version: 1, title } })));
  assert.deepEqual(edits.map(r => r.status).sort(), [200, 409]);
  assert.equal(count(f.ops, 'post_revisions'), 1);
  assert.equal(f.ops.prepare("SELECT count(*) AS n FROM audit_events WHERE action = 'post.updated'").get().n, 1);
  for (const table of ['audit_events', 'publication_jobs']) {
    const before = f.ops.prepare('SELECT version FROM posts WHERE id = ?').get(post.id).version;
    f.ops.exec(`CREATE TRIGGER intentional_failure BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT, 'private-write-failure'); END`);
    const result = await f.call(`/api/posts/${post.id}`, { method: 'PATCH', actor: member, body: { version: before, title: '롤백할 글' } });
    assert.equal(result.status, 503);
    assert.equal(f.ops.prepare('SELECT version FROM posts WHERE id = ?').get(post.id).version, before);
    assert.equal(count(f.ops, 'post_revisions'), 1);
    assert.ok(!JSON.stringify(result.body).includes('private-write-failure'));
    f.ops.exec('DROP TRIGGER intentional_failure');
  }
});

test('validation bounds queries, fields and content, and closed comments reject new replies', async t => {
  const f = await fixture(t);
  const member = await f.actor();
  const admin = await f.actor('admin');
  for (const query of ['limit=0', 'offset=-1', 'locale=xx', 'limit=1&limit=2', 'q=', 'boardType=unknown']) {
    assert.equal((await f.call(`/api/posts?${query}`)).status, 400, query);
  }
  for (const extra of [{ title: '' }, { body: 'a\u0000b' }, { commentsEnabled: 'true' }, { body: 'a'.repeat(100001) }]) {
    assert.equal((await f.call('/api/posts', { method: 'POST', actor: member, body: { title: '글', body: '내용', ...extra } })).status, 400);
  }
  const post = await f.publish(admin, (await f.create(member, { commentsEnabled: false })).id);
  assert.equal((await f.call(`/api/posts/${post.id}/comments`, { method: 'POST', actor: member, body: { body: '댓글' } })).body.error, 'COMMENTS_CLOSED');
  assert.equal((await f.call('/api/posts/not-an-id')).status, 400);
  assert.equal((await f.call('/api/posts', { method: 'PUT', actor: member, body: {} })).status, 405);
});

test('stage 4 additive migrations preserve old content, queue reconciliation and detect either missing upgrade', async t => {
  const f = await fixture(t);
  const member = await f.actor();
  const admin = await f.actor('admin');
  const published = await f.publish(admin, (await f.create(member)).id);
  // Separately construct stage-3 schemas and upgrade actual existing rows.
  const oldOps = database(t, 'ops', '0006_intake_protection.sql');
  insert(oldOps, 'users', { id: member.id, nickname: '기존 회원', terms_version: 'v1', privacy_version: 'v1', consented_at: 1 });
  insert(oldOps, 'posts', { id: published.id, author_id: member.id, board_type: 'community', slug: 'old-post' });
  const oldContent = database(t, 'content', '0001_public_content.sql');
  insert(oldContent, 'published_posts', { id: published.id, board_type: 'community', slug: 'old-post', author_display_name: '기존 회원',
    original_language: 'ko', source_version: 1, published_at: 1, updated_at: 1 });
  f.env.OPS_DB = d1(oldOps, f.state); f.env.CONTENT_DB = d1(oldContent, f.state, true);
  assert.equal((await f.call('/api/health')).status, 503);
  oldOps.exec(readFileSync(new URL('../migrations/ops/0007_editorial_workflow.sql', import.meta.url), 'utf8'));
  assert.equal(oldOps.prepare('SELECT nickname FROM users').get().nickname, '기존 회원');
  assert.equal(count(oldOps, 'publication_jobs'), 1);
  assert.equal((await f.call('/api/health')).status, 503);
  oldContent.exec(readFileSync(new URL('../migrations/content/0002_publication_versions.sql', import.meta.url), 'utf8'));
  assert.equal((await f.call('/api/health')).status, 503);
  oldOps.exec(readFileSync(new URL('../migrations/ops/0008_guide.sql', import.meta.url), 'utf8'));
  assert.equal((await f.call('/api/health')).status, 503);
  oldOps.exec(readFileSync(new URL('../migrations/ops/0009_intake_management.sql', import.meta.url), 'utf8'));
  assert.equal((await f.call('/api/health')).status, 503);
  oldOps.exec(readFileSync(new URL('../migrations/ops/0010_publication_schedule.sql', import.meta.url), 'utf8'));
  assert.equal((await f.call('/api/health')).status, 503);
  oldContent.exec(readFileSync(new URL('../migrations/content/0003_guide.sql', import.meta.url), 'utf8'));
  assert.deepEqual((await f.call('/api/health')).body, { status: 'ok', stage: 5 });
  assert.equal(oldContent.prepare('SELECT version FROM publication_versions').get().version, 1);
  assert.deepEqual(oldOps.prepare('PRAGMA foreign_key_check').all(), []);
});

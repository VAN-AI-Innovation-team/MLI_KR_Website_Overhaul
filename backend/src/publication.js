import { HttpError, json } from './http.js';
import { onlyFields, query, page } from './editorial-common.js';
import { projectKnowledge } from './knowledge-index.js';

function stamp(db, type, id, value, operation) {
  return db.prepare(`INSERT INTO publication_versions (target_type, target_id, version, operation) VALUES (?, ?, ?, ?)
    ON CONFLICT(target_type, target_id) DO UPDATE SET version = excluded.version, operation = excluded.operation
    WHERE excluded.version >= publication_versions.version`).bind(type, id, value, operation);
}
const STAMP = 'EXISTS (SELECT 1 FROM publication_versions WHERE target_type = ? AND target_id = ? AND version = ? AND operation = ?)';

// No payload or reviewer identity is copied from OPS wholesale. Every published
// field is selected explicitly. Version stamps and canonical read gates together
// protect against delayed jobs crossing a hide/delete or a more recent edit.
export async function projectPost(env, p) {
  const translations = await env.OPS_DB.prepare(`SELECT locale, title, summary, body, meta_title, meta_description FROM post_translations
    WHERE post_id = ? AND status = 'approved'`).bind(p.id).all();
  const publishable = p.status === 'published' && translations.results.some(t => t.locale === p.original_language);
  const operation = publishable ? 'sync' : 'remove';
  const db = env.CONTENT_DB;
  const guard = ['post', p.id, p.version, operation];
  const statements = [stamp(db, ...guard)];
  if (!publishable) {
    statements.push(db.prepare(`DELETE FROM published_posts WHERE id = ? AND source_version <= ? AND ${STAMP}`)
      .bind(p.id, p.version, ...guard));
  } else {
    const author = await env.OPS_DB.prepare('SELECT nickname FROM users WHERE id = ?').bind(p.author_id).first();
    statements.push(db.prepare(`INSERT INTO published_posts
      (id, board_type, slug, author_display_name, original_language, comments_enabled, is_pinned, source_version, published_at, updated_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${STAMP}
      ON CONFLICT(id) DO UPDATE SET board_type = excluded.board_type, slug = excluded.slug,
        author_display_name = excluded.author_display_name, original_language = excluded.original_language,
        comments_enabled = excluded.comments_enabled, is_pinned = excluded.is_pinned, source_version = excluded.source_version,
        published_at = excluded.published_at, updated_at = excluded.updated_at
      WHERE excluded.source_version >= published_posts.source_version`)
      .bind(p.id, p.board_type, p.slug, author.nickname, p.original_language, p.comments_enabled, p.is_pinned,
        p.version, p.published_at, p.updated_at, ...guard));
    statements.push(db.prepare(`DELETE FROM published_post_translations WHERE post_id = ? AND ${STAMP}`)
      .bind(p.id, ...guard));
    for (const t of translations.results) statements.push(db.prepare(`INSERT INTO published_post_translations
      (post_id, locale, title, summary, body, source_version, meta_title, meta_description)
      SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${STAMP}`)
      .bind(p.id, t.locale, t.title, t.summary, t.body, p.version, t.meta_title, t.meta_description, ...guard));
    if (!p.comments_enabled) statements.push(db.prepare(`DELETE FROM published_comments WHERE post_id = ? AND ${STAMP}`)
      .bind(p.id, ...guard));
  }
  await db.batch(statements);
}

export async function projectComment(env, c) {
  const parent = await env.OPS_DB.prepare('SELECT id, version, status, comments_enabled FROM posts WHERE id = ?').bind(c.post_id).first();
  const publishable = c.status === 'published' && parent?.status === 'published' && parent.comments_enabled === 1;
  const operation = publishable ? 'sync' : 'remove';
  const guard = ['comment', c.id, c.version, operation];
  const db = env.CONTENT_DB;
  const statements = [stamp(db, ...guard)];
  if (!publishable) {
    statements.push(db.prepare(`DELETE FROM published_comments WHERE id = ? AND source_version <= ? AND ${STAMP}`)
      .bind(c.id, c.version, ...guard));
  } else {
    const author = await env.OPS_DB.prepare('SELECT nickname FROM users WHERE id = ?').bind(c.author_id).first();
    statements.push(db.prepare(`INSERT INTO published_comments
      (id, post_id, author_display_name, locale, body, source_version, created_at, updated_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${STAMP}
        AND EXISTS (SELECT 1 FROM published_posts WHERE id = ? AND source_version = ? AND comments_enabled = 1)
      ON CONFLICT(id) DO UPDATE SET author_display_name = excluded.author_display_name, body = excluded.body,
        source_version = excluded.source_version, updated_at = excluded.updated_at
      WHERE excluded.source_version >= published_comments.source_version`)
      .bind(c.id, c.post_id, author.nickname, c.locale, c.body, c.version, c.created_at, c.updated_at,
        ...guard, parent.id, parent.version));
  }
  const result = await db.batch(statements);
  if (publishable && result[1].meta.changes === 0) {
    const latest = await db.prepare("SELECT version FROM publication_versions WHERE target_type = 'comment' AND target_id = ?").bind(c.id).first();
    if (latest?.version > c.version) return;
    // The parent may still be awaiting delivery. Keep this job retryable.
    const copy = await db.prepare('SELECT source_version FROM published_comments WHERE id = ?').bind(c.id).first();
    if (!copy || copy.source_version < c.version) throw new Error('PARENT_NOT_SYNCHRONIZED');
  }
}

async function deliver(env, item, now) {
  const table = { post: 'posts', comment: 'comments', knowledge: 'knowledge_documents' }[item.target_type];
  const current = await env.OPS_DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(item.target_id).first();
  if (!current) throw new Error('ORIGINAL_MISSING');
  if (current.version === item.target_version) {
    if (item.target_type === 'post') await projectPost(env, current);
    else if (item.target_type === 'comment') await projectComment(env, current);
    else await projectKnowledge(env, current, now);
  }
  // Older jobs are superseded, never replayed as old snapshots.
  await env.OPS_DB.prepare(`UPDATE publication_jobs SET status = 'done', attempts = attempts + 1,
    last_error_code = NULL, updated_at = ? WHERE id = ?`).bind(now, item.id).run();
  if (item.target_type === 'post' && current.version === item.target_version && current.status === 'published') {
    // Rebuild comments after a post was removed/restored or comments re-enabled.
    await env.OPS_DB.prepare(`INSERT INTO publication_jobs
      (id, target_type, target_id, target_version, operation, available_at, created_at, updated_at)
      SELECT lower(hex(randomblob(16))), 'comment', id, version,
        CASE WHEN status = 'published' THEN 'sync' ELSE 'remove' END, ?, ?, ? FROM comments WHERE post_id = ?
      ON CONFLICT(target_type, target_id, target_version) DO UPDATE SET status = 'pending', available_at = excluded.available_at,
        updated_at = excluded.updated_at`).bind(now, now, now, current.id).run();
  }
}

export async function flushPublications(env, now, { type, id, postId, originalId, limit = 20 } = {}) {
  const condition = postId ? " AND target_type = 'comment' AND target_id IN (SELECT id FROM comments WHERE post_id = ?)"
    : originalId ? " AND target_type = 'knowledge' AND target_id IN (SELECT id FROM knowledge_documents WHERE original_id = ?)"
    : type ? ' AND target_type = ? AND target_id = ?' : '';
  const values = postId ? [postId] : originalId ? [originalId] : type ? [type, id] : [];
  const jobs = await env.OPS_DB.prepare(`SELECT id, target_type, target_id, target_version FROM publication_jobs
    WHERE target_type IN ('post', 'comment', 'knowledge') AND status IN ('pending', 'failed', 'processing') AND available_at <= ?${condition}
    ORDER BY CASE target_type WHEN 'post' THEN 0 ELSE 1 END, target_version DESC, created_at, id LIMIT ?`)
    .bind(now, ...values, limit).all();
  let done = 0;
  let failed = 0;
  for (const item of jobs.results) {
    try { await deliver(env, item, now); done++; }
    catch {
      failed++;
      await env.OPS_DB.prepare(`UPDATE publication_jobs SET status = 'failed', attempts = attempts + 1,
        last_error_code = 'PUBLICATION_FAILED', updated_at = ? WHERE id = ?`).bind(now, item.id).run();
    }
  }
  const pending = await env.OPS_DB.prepare(`SELECT count(*) AS n FROM publication_jobs
    WHERE target_type IN ('post', 'comment', 'knowledge') AND status <> 'done'${condition}`).bind(...values).first();
  return { synchronized: pending.n === 0, pending: pending.n, done, failed };
}

export async function syncPublication(env, type, id, now) {
  const publication = await flushPublications(env, now, { type, id });
  if (type === 'post') {
    const current = await env.OPS_DB.prepare('SELECT status FROM posts WHERE id = ?').bind(id).first();
    if (current?.status === 'published') {
      const children = await flushPublications(env, now, { postId: id });
      publication.pending += children.pending; publication.done += children.done; publication.failed += children.failed;
      publication.synchronized = publication.synchronized && children.synchronized;
    }
  }
  if (type === 'knowledge') {
    const translations = await flushPublications(env, now, { originalId: id });
    publication.pending += translations.pending;
    publication.done += translations.done;
    publication.failed += translations.failed;
    publication.synchronized = publication.synchronized && translations.synchronized;
  }
  return publication;
}

export async function publicationResult(env, type, id, now, payload, successStatus = 200) {
  const publication = await syncPublication(env, type, id, now);
  return json({ ...payload, publication }, publication.synchronized ? successStatus : 202);
}

export async function listPublications(request, env) {
  const params = query(request, ['limit', 'offset', 'status']);
  const { limit, offset } = page(params);
  const status = params.get('status');
  if (status && !['pending', 'failed', 'done', 'processing'].includes(status)) {
    throw new HttpError(400, 'INVALID_STATUS');
  }
  const result = await env.OPS_DB.prepare(`SELECT id, target_type AS targetType, target_id AS targetId,
    target_version AS targetVersion, operation, status, attempts, last_error_code AS lastErrorCode, updated_at AS updatedAt
    FROM publication_jobs WHERE target_type IN ('post', 'comment', 'knowledge')${status ? ' AND status = ?' : ''}
    ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?`).bind(...(status ? [status] : []), limit, offset).all();
  return json({ items: result.results, limit, offset });
}

export async function retryPublications(request, env, body, now) {
  query(request);
  onlyFields(body, ['limit']);
  if (body.limit !== undefined && (!Number.isSafeInteger(body.limit) || body.limit < 1 || body.limit > 50)) throw new HttpError(400, 'INVALID_LIMIT');
  const result = await flushPublications(env, now, { limit: body.limit ?? 20 });
  return json(result, result.synchronized ? 200 : 202);
}

import { HttpError, json, sha256 } from './http.js';
import { onlyFields, text, identifier, version, language, query, page, target, audit, postRecord, privatePost } from './editorial-common.js';
import { commitPost, commitComment, commentRecord, publicPost, postRevisions } from './editorial.js';
import { publicationResult } from './publication.js';

export async function adminReadPost(request, env, id, revisions = false) {
  query(request); await postRecord(env, id);
  return revisions ? postRevisions(env, id) : json({ item: await privatePost(env, id) });
}

export async function postAction(request, env, body, id, action, admin, now) {
  query(request); onlyFields(body, action === 'approve' ? ['version', 'locale'] : ['version']); version(body.version);
  const current = await postRecord(env, id);
  if (current.version !== body.version) throw new HttpError(409, 'VERSION_CONFLICT');
  if (['hidden', 'deleted'].includes(current.status)) throw new HttpError(409, 'POST_LOCKED');
  let changes;
  let extras = () => [];
  if (action === 'approve') {
    if (!['draft', 'review'].includes(current.status)) throw new HttpError(409, 'INVALID_STATUS_TRANSITION');
    const locale = language(body.locale ?? current.original_language);
    const translation = await env.OPS_DB.prepare('SELECT locale FROM post_translations WHERE post_id = ? AND locale = ?').bind(id, locale).first();
    if (!translation) throw new HttpError(404, 'TRANSLATION_NOT_FOUND');
    changes = { status: 'review' };
    extras = eventId => [env.OPS_DB.prepare(`UPDATE post_translations SET status = 'approved', reviewed_by = ?, approved_at = ?, updated_at = ?
      WHERE post_id = ? AND locale = ? AND EXISTS (SELECT 1 FROM audit_events WHERE id = ?)`)
      .bind(admin.session.user_id, now, now, id, locale, eventId)];
  } else if (action === 'publish') {
    if (current.status !== 'review') throw new HttpError(409, 'REVIEW_REQUIRED');
    const original = await env.OPS_DB.prepare(`SELECT locale FROM post_translations WHERE post_id = ? AND locale = ? AND status = 'approved'`)
      .bind(id, current.original_language).first();
    if (!original) throw new HttpError(409, 'APPROVAL_REQUIRED');
    changes = { status: 'published', published_at: current.published_at ?? now };
  } else if (action === 'archive') {
    if (!['draft', 'review', 'published'].includes(current.status)) throw new HttpError(409, 'INVALID_STATUS_TRANSITION');
    changes = { status: 'archived' };
  } else {
    if (current.status !== 'archived') throw new HttpError(409, 'INVALID_STATUS_TRANSITION');
    changes = { status: 'draft' };
  }
  await commitPost(env, current, admin, changes, `post.${action}`, now, extras);
  return publicationResult(env, 'post', id, now, { item: await privatePost(env, id) });
}

export async function moderate(request, env, body, admin, now) {
  query(request); onlyFields(body, ['targetType', 'targetId', 'version', 'action', 'reason']);
  target(body); version(body.version);
  if (!['hide', 'restore', 'delete'].includes(body.action)) throw new HttpError(400, 'INVALID_ACTION');
  const reason = text(body.reason, 1000, false, true);
  const key = request.headers.get('Idempotency-Key');
  if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(key)) throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED');
  const hash = await sha256(JSON.stringify([admin.session.user_id, body.targetType, body.targetId, body.version, body.action, reason]));
  const find = () => env.OPS_DB.prepare('SELECT * FROM moderation_actions WHERE idempotency_key = ?').bind(key).first();
  const replay = async previous => {
    if (previous.request_hash !== hash) throw new HttpError(409, 'IDEMPOTENCY_CONFLICT');
    return publicationResult(env, body.targetType, body.targetId, now,
      { id: previous.id, targetId: body.targetId, version: previous.result_version, status: previous.next_status, replayed: true });
  };
  const previous = await find();
  if (previous) return replay(previous);
  const current = body.targetType === 'post' ? await postRecord(env, body.targetId) : await commentRecord(env, body.targetId);
  if (current.version !== body.version) throw new HttpError(409, 'VERSION_CONFLICT');
  if (current.status === 'deleted' || (body.action === 'restore' ? current.status !== 'hidden' : current.status === 'hidden' && body.action === 'hide')) {
    throw new HttpError(409, 'INVALID_STATUS_TRANSITION');
  }
  if (body.action === 'restore' && body.targetType === 'comment') {
    const parent = await publicPost(env, current.post_id);
    if (!parent.commentsEnabled) throw new HttpError(409, 'COMMENTS_CLOSED');
  }
  const status = body.action === 'delete' ? 'deleted' : body.action === 'hide' ? 'hidden' : body.targetType === 'post' ? 'review' : 'published';
  const id = crypto.randomUUID();
  const commit = body.targetType === 'post' ? commitPost : commitComment;
  try {
    await commit(env, current, admin, { status, deleted_at: status === 'deleted' ? now : null,
      public_moderation_reason: reason }, `moderation.${body.action}`, now, (eventId, next) => [
      env.OPS_DB.prepare(`INSERT INTO moderation_actions
        (id, idempotency_key, moderator_id, post_id, comment_id, action, reason, previous_status, next_status, created_at, request_hash, result_version)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM audit_events WHERE id = ?)`)
        .bind(id, key, admin.session.user_id, body.targetType === 'post' ? current.id : null,
          body.targetType === 'comment' ? current.id : null, body.action, reason, current.status, status, now, hash, next.version, eventId),
    ]);
  } catch (error) {
    const winner = await find();
    if (winner) return replay(winner);
    throw error;
  }
  return publicationResult(env, body.targetType, body.targetId, now,
    { id, targetId: body.targetId, version: current.version + 1, status, replayed: false });
}

export async function listReports(request, env) {
  const params = query(request, ['status', 'limit', 'offset']);
  const { limit, offset } = page(params);
  const status = params.get('status');
  if (status !== null && !['new', 'reviewing', 'resolved', 'dismissed'].includes(status)) throw new HttpError(400, 'INVALID_STATUS');
  const where = status ? 'WHERE r.status = ?' : '';
  const values = status ? [status] : [];
  const [items, count] = await env.OPS_DB.batch([
    env.OPS_DB.prepare(`SELECT r.id, r.reason, r.status, r.version, r.created_at AS createdAt, r.updated_at AS updatedAt,
      CASE WHEN r.post_id IS NOT NULL THEN 'post' ELSE 'comment' END AS targetType, COALESCE(r.post_id, r.comment_id) AS targetId,
      COALESCE(p.version, c.version) AS targetVersion, COALESCE(p.status, c.status) AS targetStatus,
      r.resolved_by AS resolvedBy, r.resolved_at AS resolvedAt, u.nickname AS reporterDisplayName
      FROM reports r JOIN users u ON u.id = r.reporter_id LEFT JOIN posts p ON p.id = r.post_id
      LEFT JOIN comments c ON c.id = r.comment_id ${where} ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?`)
      .bind(...values, limit, offset),
    env.OPS_DB.prepare(`SELECT count(*) AS n FROM reports r ${where}`).bind(...values),
  ]);
  return json({ items: items.results, total: count.results[0].n, limit, offset });
}

export async function updateReport(request, env, body, id, admin, now) {
  query(request); identifier(id); onlyFields(body, ['version', 'status']); version(body.version);
  if (!['reviewing', 'resolved', 'dismissed'].includes(body.status)) throw new HttpError(400, 'INVALID_STATUS');
  const current = await env.OPS_DB.prepare('SELECT id, status, version FROM reports WHERE id = ?').bind(id).first();
  if (!current) throw new HttpError(404, 'REPORT_NOT_FOUND');
  if (current.version !== body.version) throw new HttpError(409, 'VERSION_CONFLICT');
  if (!['new', 'reviewing'].includes(current.status) || current.status === body.status) throw new HttpError(409, 'INVALID_STATUS_TRANSITION');
  const terminal = ['resolved', 'dismissed'].includes(body.status);
  const eventId = crypto.randomUUID();
  const [result] = await env.OPS_DB.batch([
    env.OPS_DB.prepare(`UPDATE reports SET status = ?, version = version + 1, updated_at = ?, resolved_by = ?, resolved_at = ?
      WHERE id = ? AND version = ? RETURNING id, status, version, resolved_at AS resolvedAt`)
      .bind(body.status, now, terminal ? admin.session.user_id : null, terminal ? now : null, id, current.version),
    audit(env.OPS_DB, eventId, admin.session.user_id, 'report.updated', 'report', id, current.status, body.status, now),
  ]);
  if (!result.results.length) throw new HttpError(409, 'VERSION_CONFLICT');
  return json({ item: result.results[0] });
}

export async function adminComments(request, env) {
  const params = query(request, ['postId', 'status', 'limit', 'offset']);
  const { limit, offset } = page(params);
  const clauses = [];
  const values = [];
  if (params.has('postId')) { identifier(params.get('postId')); clauses.push('c.post_id = ?'); values.push(params.get('postId')); }
  if (params.has('status')) {
    if (!['published', 'hidden', 'deleted'].includes(params.get('status'))) throw new HttpError(400, 'INVALID_STATUS');
    clauses.push('c.status = ?'); values.push(params.get('status'));
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const result = await env.OPS_DB.prepare(`SELECT c.id, c.post_id AS postId, c.body, c.status, c.version,
    c.public_moderation_reason AS moderationReason, u.nickname AS authorDisplayName, c.updated_at AS updatedAt
    FROM comments c JOIN users u ON u.id = c.author_id ${where} ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ?`)
    .bind(...values, limit, offset).all();
  return json({ items: result.results, limit, offset, contentFormat: 'plain_text' });
}

export async function editorialAudit(request, env) {
  const params = query(request, ['targetId', 'limit', 'offset']);
  const { limit, offset } = page(params);
  const id = params.get('targetId');
  if (id !== null) identifier(id);
  const result = await env.OPS_DB.prepare(`SELECT id, action, target_type AS targetType, target_id AS targetId,
    actor_user_id AS actorUserId, previous_state AS previousState, next_state AS nextState, created_at AS createdAt
    FROM audit_events WHERE target_type IN ('post', 'comment', 'report')${id ? ' AND target_id = ?' : ''}
    ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`).bind(...(id ? [id] : []), limit, offset).all();
  return json({ items: result.results, limit, offset });
}

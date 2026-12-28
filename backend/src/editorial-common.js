import { HttpError, LANGUAGES } from './http.js';
import { onlyFields, text } from './intake.js';

export { onlyFields, text };
export const BOARDS = ['community', 'notice', 'press', 'insight', 'research', 'page', 'coverage'];
export const POST_STATES = ['draft', 'review', 'published', 'archived', 'hidden', 'deleted'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function identifier(value) {
  if (typeof value !== 'string' || !UUID.test(value)) throw new HttpError(400, 'INVALID_ID');
  return value;
}
export function version(value) {
  if (!Number.isSafeInteger(value) || value < 1 || value >= Number.MAX_SAFE_INTEGER) throw new HttpError(400, 'INVALID_VERSION');
  return value;
}
export function language(value = 'ko') {
  if (!LANGUAGES.includes(value)) throw new HttpError(400, 'INVALID_LANGUAGE');
  return value;
}
export function boolean(value) {
  if (typeof value !== 'boolean') throw new HttpError(400, 'INVALID_BOOLEAN');
  return Number(value);
}
export function query(request, allowed = []) {
  const params = new URL(request.url).searchParams;
  if ([...params.keys()].some(key => !allowed.includes(key) || params.getAll(key).length !== 1)) throw new HttpError(400, 'INVALID_QUERY');
  return params;
}
export function page(params) {
  const number = (key, fallback, min, max) => {
    const raw = params.get(key);
    if (raw === null) return fallback;
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) < min || Number(raw) > max) throw new HttpError(400, 'INVALID_PAGINATION');
    return Number(raw);
  };
  return { limit: number('limit', 20, 1, 100), offset: number('offset', 0, 0, 10000) };
}
export function target(body) {
  if (!['post', 'comment'].includes(body.targetType)) throw new HttpError(400, 'INVALID_TARGET');
  identifier(body.targetId);
  return body.targetType === 'post' ? 'posts' : 'comments';
}
export function audit(db, eventId, actorId, action, type, id, before, after, now) {
  return db.prepare(`INSERT INTO audit_events
    (id, actor_user_id, actor_kind, action, target_type, target_id, previous_state, next_state, request_id, created_at)
    SELECT ?, ?, 'user', ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1`)
    .bind(eventId, actorId, action, type, id, before, after, eventId, now);
}
export function job(db, eventId, type, id, targetVersion, status, now) {
  const operation = status === 'published' || status === 'approved' ? 'sync' : 'remove';
  return db.prepare(`INSERT INTO publication_jobs
    (id, target_type, target_id, target_version, operation, available_at, created_at, updated_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM audit_events WHERE id = ?)
    ON CONFLICT(target_type, target_id, target_version) DO UPDATE SET status = 'pending', updated_at = excluded.updated_at`)
    .bind(crypto.randomUUID(), type, id, targetVersion, operation, now, now, now, eventId);
}
export async function postRecord(env, id) {
  identifier(id);
  const row = await env.OPS_DB.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(404, 'POST_NOT_FOUND');
  return row;
}
export async function privatePost(env, id) {
  const p = await postRecord(env, id);
  const translations = await env.OPS_DB.prepare(`SELECT locale, title, summary, body, status, version,
    meta_title AS metaTitle, meta_description AS metaDescription,
    reviewed_by AS reviewedBy, approved_at AS approvedAt FROM post_translations WHERE post_id = ? ORDER BY locale`).bind(id).all();
  return { id: p.id, boardType: p.board_type, authorId: p.author_id, slug: p.slug,
    originalLanguage: p.original_language, status: p.status, version: p.version, scheduledAt: p.scheduled_at,
    commentsEnabled: Boolean(p.comments_enabled), isPinned: Boolean(p.is_pinned),
    moderationReason: p.public_moderation_reason, createdAt: p.created_at, updatedAt: p.updated_at,
    translations: translations.results, contentFormat: 'plain_text' };
}

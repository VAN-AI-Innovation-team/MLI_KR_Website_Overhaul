import { HttpError, json } from './http.js';
import { dayStart } from './intake-admin.js';
import { reserveAttempts } from './auth.js';
import { BOARDS, POST_STATES, onlyFields, text, identifier, version, language, boolean,
  query, page, target, audit, job, postRecord, privatePost } from './editorial-common.js';
import { publicationResult } from './publication.js';

const PUBLIC_COLUMNS = `p.id, p.board_type AS boardType, p.slug, p.author_display_name AS authorDisplayName,
  p.original_language AS originalLanguage, p.comments_enabled AS commentsEnabled, p.is_pinned AS isPinned,
  p.source_version AS version, p.published_at AS publishedAt, p.updated_at AS updatedAt,
  COALESCE(t.locale, original.locale) AS locale, COALESCE(t.title, original.title) AS title,
  COALESCE(t.summary, original.summary) AS summary,
  COALESCE(NULLIF(t.meta_title, ''), t.title, NULLIF(original.meta_title, ''), original.title) AS metaTitle,
  COALESCE(NULLIF(t.meta_description, ''), t.summary, NULLIF(original.meta_description, ''), original.summary) AS metaDescription`;
const PUBLIC_FROM = `FROM published_posts p
  JOIN published_post_translations original ON original.post_id = p.id AND original.locale = p.original_language AND original.source_version = p.source_version
  LEFT JOIN published_post_translations t ON t.post_id = p.id AND t.locale = ? AND t.source_version = p.source_version`;

async function visiblePosts(env, items) {
  if (!items.length) return [];
  const allowed = await env.OPS_DB.prepare(`SELECT p.id, p.version, p.created_at AS createdAt,
    EXISTS(SELECT 1 FROM post_revisions r WHERE r.post_id = p.id AND r.locale = p.original_language) AS edited,
    CASE WHEN p.comments_enabled = 1 THEN (SELECT count(*) FROM comments c WHERE c.post_id = p.id AND c.status = 'published') ELSE 0 END AS commentCount
    FROM posts p WHERE p.status = 'published'
    AND p.id IN (SELECT value FROM json_each(?)) AND EXISTS (SELECT 1 FROM post_translations t
      WHERE t.post_id = p.id AND t.locale = p.original_language AND t.status = 'approved')`)
    .bind(JSON.stringify(items.map(item => item.id))).all();
  const versions = new Map(allowed.results.map(p => [p.id, p]));
  return items.filter(p => versions.get(p.id)?.version === p.version).map(p => ({ ...p, ...versions.get(p.id),
    commentsEnabled: Boolean(p.commentsEnabled), isPinned: Boolean(p.isPinned), contentFormat: 'plain_text' }));
}

export async function listPosts(request, env) {
  const params = query(request, ['locale', 'boardType', 'q', 'limit', 'offset']);
  const { limit, offset } = page(params);
  const locale = language(params.get('locale') ?? 'ko');
  const clauses = [];
  const values = [locale];
  if (params.has('boardType')) {
    if (!BOARDS.includes(params.get('boardType'))) throw new HttpError(400, 'INVALID_BOARD');
    clauses.push('p.board_type = ?'); values.push(params.get('boardType'));
  }
  if (params.has('q')) {
    const search = text(params.get('q'), 100).replace(/[\\%_]/g, '\\$&');
    clauses.push("(COALESCE(t.title, original.title) LIKE ? ESCAPE '\\' OR COALESCE(t.summary, original.summary) LIKE ? ESCAPE '\\' OR COALESCE(t.body, original.body) LIKE ? ESCAPE '\\')");
    values.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const candidates = await env.CONTENT_DB.prepare(`SELECT ${PUBLIC_COLUMNS} ${PUBLIC_FROM}
    ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''}
    ORDER BY p.is_pinned DESC, p.published_at DESC, p.id DESC LIMIT ? OFFSET ?`).bind(...values, limit + 1, offset).all();
  const items = (await visiblePosts(env, candidates.results.slice(0, limit)))
    .map(item => ({ ...item, requestedLocale: locale, isFallback: item.locale !== locale }));
  // Offset counts inspected public copies, including any suppressed stale copy.
  return json({ items, nextOffset: candidates.results.length > limit ? offset + limit : null, limit, offset });
}

export async function publicPost(env, id, locale = 'ko') {
  identifier(id); language(locale);
  const copy = await env.CONTENT_DB.prepare(`SELECT ${PUBLIC_COLUMNS}, COALESCE(t.body, original.body) AS body
    ${PUBLIC_FROM} WHERE p.id = ?`).bind(locale, id).first();
  const [item] = await visiblePosts(env, copy ? [copy] : []);
  if (!item) throw new HttpError(404, 'POST_NOT_FOUND');
  return { ...item, requestedLocale: locale, isFallback: item.locale !== locale };
}

export async function readPost(request, env, id) {
  const params = query(request, ['locale']);
  return json({ item: await publicPost(env, id, params.get('locale') ?? 'ko') });
}

export async function readOwnPost(request, env, id, member, revisions = false) {
  query(request);
  const current = await postRecord(env, id);
  if (current.author_id !== member.session.user_id || current.status === 'deleted') throw new HttpError(404, 'POST_NOT_FOUND');
  if (revisions) return postRevisions(env, id);
  return json({ item: await privatePost(env, id) });
}

export async function postRevisions(env, id) {
  const result = await env.OPS_DB.prepare(`SELECT id, locale, version, title, summary, body,
    meta_title AS metaTitle, meta_description AS metaDescription,
    editor_id AS editorId, created_at AS createdAt FROM post_revisions WHERE post_id = ?
    ORDER BY created_at DESC, version DESC LIMIT 100`).bind(id).all();
  return json({ items: result.results, contentFormat: 'plain_text' });
}

export async function commitPost(env, current, actor, changes, action, now, extras = () => []) {
  const eventId = crypto.randomUUID();
  // Scheduling applies to a single reviewed version. Editing, hiding, re-reviewing
  // or deleting a post invalidates the previous reservation in the same write.
  const values = { scheduled_at: null, scheduled_by: null, ...changes, version: current.version + 1, updated_at: now };
  const next = { ...current, ...values };
  const [result] = await env.OPS_DB.batch([
    env.OPS_DB.prepare(`UPDATE posts SET ${Object.keys(values).map(key => `${key} = ?`).join(', ')}
      WHERE id = ? AND version = ? RETURNING id, version`).bind(...Object.values(values), current.id, current.version),
    audit(env.OPS_DB, eventId, actor.session.user_id, action, 'post', current.id, current.status, next.status, now),
    ...extras(eventId, next),
    job(env.OPS_DB, eventId, 'post', current.id, next.version, next.status, now),
  ]);
  if (!result.results.length) throw new HttpError(409, 'VERSION_CONFLICT');
  return next;
}

export async function createPost(request, env, body, actor, now, admin = false) {
  query(request);
  onlyFields(body, ['title', 'summary', 'body', 'locale', 'commentsEnabled', 'status',
    ...(admin ? ['boardType', 'slug', 'isPinned', 'metaTitle', 'metaDescription'] : [])]);
  const board = admin ? body.boardType ?? 'notice' : 'community';
  if (!BOARDS.includes(board)) throw new HttpError(400, 'INVALID_BOARD');
  const locale = language(body.locale);
  const title = text(body.title, 200);
  const summary = text(body.summary ?? '', 1000, true, true) ?? '';
  const content = text(body.body, 100000, false, true);
  const metaTitle = text(body.metaTitle ?? '', 200, true) ?? '';
  const metaDescription = text(body.metaDescription ?? '', 320, true) ?? '';
  const status = body.status ?? (admin ? 'draft' : 'review');
  if (!['draft', 'review'].includes(status)) throw new HttpError(400, 'INVALID_STATUS');
  const comments = body.commentsEnabled === undefined ? Number(board === 'community') : boolean(body.commentsEnabled);
  const pinned = admin && body.isPinned !== undefined ? boolean(body.isPinned) : 0;
  const id = crypto.randomUUID();
  const slug = body.slug ?? `${board}-${id}`;
  if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 180) throw new HttpError(400, 'INVALID_SLUG');
  if (!admin) await reserveAttempts(env.OPS_DB, [`editorial:post:${actor.session.user_id}`], 20, 600, now);
  const eventId = crypto.randomUUID();
  try {
    await env.OPS_DB.batch([
      env.OPS_DB.prepare(`INSERT INTO posts
        (id, board_type, author_id, slug, original_language, status, comments_enabled, is_pinned, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, board, actor.session.user_id, slug, locale, status, comments, pinned, now, now),
      audit(env.OPS_DB, eventId, actor.session.user_id, 'post.created', 'post', id, null, status, now),
      env.OPS_DB.prepare(`INSERT INTO post_translations (post_id, locale, title, summary, body, status, updated_at, meta_title, meta_description)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, locale, title, summary, content, status === 'review' ? 'review' : 'draft', now, metaTitle, metaDescription),
      job(env.OPS_DB, eventId, 'post', id, 1, status, now),
    ]);
  } catch (error) {
    if (await env.OPS_DB.prepare('SELECT id FROM posts WHERE slug = ?').bind(slug).first()) throw new HttpError(409, 'SLUG_EXISTS');
    throw error;
  }
  return publicationResult(env, 'post', id, now, { item: await privatePost(env, id) }, 201);
}

export async function updatePost(request, env, body, id, actor, now, admin = false) {
  query(request);
  onlyFields(body, ['version', 'title', 'summary', 'body', 'commentsEnabled', 'status',
    ...(admin ? ['locale', 'isPinned', 'metaTitle', 'metaDescription'] : [])]);
  version(body.version);
  if (Object.keys(body).length < 2) throw new HttpError(400, 'EMPTY_UPDATE');
  const current = await postRecord(env, id);
  if (!admin && (current.author_id !== actor.session.user_id || current.board_type !== 'community')) throw new HttpError(404, 'POST_NOT_FOUND');
  if (current.version !== body.version) throw new HttpError(409, 'VERSION_CONFLICT');
  if (['hidden', 'deleted', 'archived'].includes(current.status)) throw new HttpError(409, 'POST_LOCKED');
  const locale = admin ? language(body.locale ?? current.original_language) : current.original_language;
  const status = body.status ?? (current.status === 'draft' ? 'draft' : 'review');
  if (!['draft', 'review'].includes(status)) throw new HttpError(400, 'INVALID_STATUS');
  const old = await env.OPS_DB.prepare('SELECT * FROM post_translations WHERE post_id = ? AND locale = ?').bind(id, locale).first();
  const changed = ['title', 'summary', 'body', 'metaTitle', 'metaDescription'].some(key => Object.hasOwn(body, key));
  if (!old && !changed) throw new HttpError(400, 'TRANSLATION_CONTENT_REQUIRED');
  const title = changed ? text(Object.hasOwn(body, 'title') ? body.title : old?.title, 200) : null;
  const summary = changed ? text(Object.hasOwn(body, 'summary') ? body.summary : old?.summary ?? '', 1000, true, true) ?? '' : null;
  const content = changed ? text(Object.hasOwn(body, 'body') ? body.body : old?.body, 100000, false, true) : null;
  const metaTitle = text(body.metaTitle ?? old?.meta_title ?? '', 200, true) ?? '';
  const metaDescription = text(body.metaDescription ?? old?.meta_description ?? '', 320, true) ?? '';
  const changes = { status };
  if (body.commentsEnabled !== undefined) changes.comments_enabled = boolean(body.commentsEnabled);
  if (admin && body.isPinned !== undefined) changes.is_pinned = boolean(body.isPinned);
  await commitPost(env, current, actor, changes, 'post.updated', now, eventId => {
    if (!changed) return [];
    const gate = 'EXISTS (SELECT 1 FROM audit_events WHERE id = ?)';
    const statements = [];
    if (old) statements.push(env.OPS_DB.prepare(`INSERT INTO post_revisions
      (id, post_id, locale, version, title, summary, body, editor_id, created_at, meta_title, meta_description)
      SELECT ?, post_id, locale, version, title, summary, body, ?, ?, meta_title, meta_description
      FROM post_translations WHERE post_id = ? AND locale = ? AND ${gate}`)
      .bind(crypto.randomUUID(), actor.session.user_id, now, id, locale, eventId));
    statements.push(env.OPS_DB.prepare(`INSERT INTO post_translations
      (post_id, locale, title, summary, body, status, version, updated_at, meta_title, meta_description)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${gate}
      ON CONFLICT(post_id, locale) DO UPDATE SET title = excluded.title, summary = excluded.summary, body = excluded.body,
        status = excluded.status, version = excluded.version, reviewed_by = NULL, approved_at = NULL, updated_at = excluded.updated_at,
        meta_title = excluded.meta_title, meta_description = excluded.meta_description`)
      .bind(id, locale, title, summary, content, status === 'review' ? 'review' : 'draft',
        old ? old.version + 1 : 1, now, metaTitle, metaDescription, eventId));
    if (locale === current.original_language) statements.push(env.OPS_DB.prepare(`UPDATE post_translations
      SET status = 'review', reviewed_by = NULL, approved_at = NULL, updated_at = ? WHERE post_id = ? AND locale <> ? AND ${gate}`)
      .bind(now, id, locale, eventId));
    return statements;
  });
  return publicationResult(env, 'post', id, now, { item: await privatePost(env, id) });
}

export async function deleteOwnPost(request, env, body, id, member, now) {
  query(request); onlyFields(body, ['version']); version(body.version);
  const current = await postRecord(env, id);
  if (current.author_id !== member.session.user_id || current.board_type !== 'community') throw new HttpError(404, 'POST_NOT_FOUND');
  if (current.version !== body.version) throw new HttpError(409, 'VERSION_CONFLICT');
  if (current.status === 'deleted') throw new HttpError(409, 'POST_DELETED');
  const next = await commitPost(env, current, member, { status: 'deleted', deleted_at: now }, 'post.deleted', now);
  return publicationResult(env, 'post', id, now, { id, version: next.version, status: 'deleted' });
}

export async function listComments(request, env, postId, member = null) {
  const params = query(request, ['limit', 'offset', 'focus']);
  let { limit, offset } = page(params);
  const parent = await publicPost(env, postId);
  if (!parent.commentsEnabled) return json({ items: [], nextOffset: null, limit, offset });
  if (params.has('focus')) {
    const focus = identifier(params.get('focus'));
    const position = await env.CONTENT_DB.prepare(`SELECT count(*) AS n FROM published_comments
      WHERE post_id = ? AND (created_at,id) < (SELECT created_at,id FROM published_comments WHERE post_id = ? AND id = ?)`)
      .bind(postId, postId, focus).first();
    offset = Math.floor(position.n / limit) * limit;
  }
  const copies = await env.CONTENT_DB.prepare(`SELECT id, post_id AS postId, author_display_name AS authorDisplayName,
    locale, body, source_version AS version, created_at AS createdAt, updated_at AS updatedAt FROM published_comments
    WHERE post_id = ? ORDER BY created_at, id LIMIT ? OFFSET ?`).bind(postId, limit + 1, offset).all();
  const visible = await env.OPS_DB.prepare(`SELECT c.id, c.version, c.author_id AS authorId FROM comments c JOIN posts p ON p.id = c.post_id
    WHERE c.post_id = ? AND c.status = 'published' AND p.status = 'published' AND p.comments_enabled = 1 AND p.version = ?
      AND c.id IN (SELECT value FROM json_each(?))`).bind(postId, parent.version, JSON.stringify(copies.results.map(c => c.id))).all();
  const originals = new Map(visible.results.map(c => [c.id, c]));
  return json({ items: copies.results.slice(0, limit).filter(c => originals.get(c.id)?.version === c.version)
    .map(c => ({ ...c, isOwn: originals.get(c.id).authorId === member?.session.user_id, contentFormat: 'plain_text' })),
    nextOffset: copies.results.length > limit ? offset + limit : null, limit, offset });
}

export async function createComment(request, env, body, postId, member, now) {
  query(request); onlyFields(body, ['body', 'locale']);
  const content = text(body.body, 3000, false, true);
  const locale = language(body.locale);
  const parent = await publicPost(env, postId);
  if (!parent.commentsEnabled) throw new HttpError(409, 'COMMENTS_CLOSED');
  await reserveAttempts(env.OPS_DB, [`editorial:comment:${member.session.user_id}`], 60, 600, now);
  const id = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const [result] = await env.OPS_DB.batch([
    env.OPS_DB.prepare(`INSERT INTO comments (id, post_id, author_id, locale, body, created_at, updated_at)
      SELECT ?, id, ?, ?, ?, ?, ? FROM posts WHERE id = ? AND status = 'published' AND comments_enabled = 1 AND version = ? RETURNING id`)
      .bind(id, member.session.user_id, locale, content, now, now, postId, parent.version),
    audit(env.OPS_DB, eventId, member.session.user_id, 'comment.created', 'comment', id, null, 'published', now),
    job(env.OPS_DB, eventId, 'comment', id, 1, 'published', now),
  ]);
  if (!result.results.length) throw new HttpError(409, 'POST_CHANGED');
  return publicationResult(env, 'comment', id, now, { id, postId, version: 1, status: 'published' }, 201);
}

export async function commentRecord(env, id) {
  identifier(id);
  const row = await env.OPS_DB.prepare('SELECT * FROM comments WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(404, 'COMMENT_NOT_FOUND');
  return row;
}

export async function commitComment(env, current, actor, changes, action, now, extras = () => []) {
  const eventId = crypto.randomUUID();
  const next = { ...current, ...changes, version: current.version + 1, updated_at: now };
  const values = { ...changes, version: next.version, updated_at: now };
  const [result] = await env.OPS_DB.batch([
    env.OPS_DB.prepare(`UPDATE comments SET ${Object.keys(values).map(key => `${key} = ?`).join(', ')}
      WHERE id = ? AND version = ? RETURNING id`).bind(...Object.values(values), current.id, current.version),
    audit(env.OPS_DB, eventId, actor.session.user_id, action, 'comment', current.id, current.status, next.status, now),
    ...extras(eventId, next),
    job(env.OPS_DB, eventId, 'comment', current.id, next.version, next.status, now),
  ]);
  if (!result.results.length) throw new HttpError(409, 'VERSION_CONFLICT');
  return next;
}

export async function updateComment(request, env, body, id, member, now, remove = false) {
  query(request); onlyFields(body, remove ? ['version'] : ['version', 'body']); version(body.version);
  const current = await commentRecord(env, id);
  if (current.author_id !== member.session.user_id) throw new HttpError(404, 'COMMENT_NOT_FOUND');
  if (current.version !== body.version) throw new HttpError(409, 'VERSION_CONFLICT');
  if (current.status === 'deleted' || (!remove && current.status !== 'published')) throw new HttpError(409, 'COMMENT_LOCKED');
  const changes = remove ? { status: 'deleted', deleted_at: now } : { body: text(body.body, 3000, false, true) };
  if (!remove) {
    const parent = await publicPost(env, current.post_id);
    if (!parent.commentsEnabled) throw new HttpError(409, 'COMMENTS_CLOSED');
  }
  const next = await commitComment(env, current, member, changes, remove ? 'comment.deleted' : 'comment.updated', now);
  return publicationResult(env, 'comment', id, now, { id, version: next.version, status: next.status });
}

export async function submitReport(request, env, body, member, now) {
  query(request); onlyFields(body, ['targetType', 'targetId', 'reason']);
  const table = target(body);
  const reason = text(body.reason, 1000, false, true);
  if (body.targetType === 'post') await publicPost(env, body.targetId);
  else {
    const c = await commentRecord(env, body.targetId);
    if (c.status !== 'published') throw new HttpError(404, 'COMMENT_NOT_FOUND');
    const parent = await publicPost(env, c.post_id);
    if (!parent.commentsEnabled) throw new HttpError(404, 'COMMENT_NOT_FOUND');
  }
  const column = table === 'posts' ? 'post_id' : 'comment_id';
  const find = () => env.OPS_DB.prepare(`SELECT id, reason, status, version FROM reports WHERE reporter_id = ? AND ${column} = ?`)
    .bind(member.session.user_id, body.targetId).first();
  const reply = existing => {
    if (existing.reason !== reason) throw new HttpError(409, 'REPORT_ALREADY_EXISTS');
    return json({ id: existing.id, status: existing.status, version: existing.version, replayed: true });
  };
  const existing = await find();
  if (existing) return reply(existing);
  await reserveAttempts(env.OPS_DB, [`editorial:report:${member.session.user_id}`], 20, 600, now);
  const id = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const [result] = await env.OPS_DB.batch([
    env.OPS_DB.prepare(`INSERT INTO reports (id, reporter_id, ${column}, reason, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`).bind(id, member.session.user_id, body.targetId, reason, now, now),
    audit(env.OPS_DB, eventId, member.session.user_id, 'report.created', 'report', id, null, 'new', now),
  ]);
  if (!result.results.length) return reply(await find());
  return json({ id, status: 'new', version: 1, replayed: false }, 201);
}

export async function adminPostList(request, env) {
  const params = query(request, ['status', 'boardType', 'limit', 'offset', 'q', 'from', 'to', 'reported']);
  const { limit, offset } = page(params);
  const clauses = [];
  const values = [];
  if (params.has('status')) {
    if (!POST_STATES.includes(params.get('status'))) throw new HttpError(400, 'INVALID_STATUS');
    clauses.push('p.status = ?'); values.push(params.get('status'));
  }
  if (params.has('boardType')) {
    if (!BOARDS.includes(params.get('boardType'))) throw new HttpError(400, 'INVALID_BOARD');
    clauses.push('p.board_type = ?'); values.push(params.get('boardType'));
  }
  if (params.has('q')) {
    const q = text(params.get('q'), 100);
    clauses.push('(instr(lower(t.title),lower(?)) > 0 OR instr(lower(u.nickname),lower(?)) > 0)');
    values.push(q,q);
  }
  if (params.has('from')) { clauses.push('p.created_at >= ?'); values.push(dayStart(params.get('from'))); }
  if (params.has('to')) { clauses.push('p.created_at < ?'); values.push(dayStart(params.get('to')) + 86400); }
  const reports = '(SELECT count(*) FROM reports r WHERE r.post_id = p.id)';
  if (params.has('reported')) {
    if (!/^\d{1,5}$/.test(params.get('reported'))) throw new HttpError(400, 'INVALID_QUERY');
    clauses.push(reports + ' >= ?'); values.push(Number(params.get('reported')));
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const source = `FROM posts p JOIN users u ON u.id = p.author_id LEFT JOIN post_translations t
      ON t.post_id = p.id AND t.locale = p.original_language ${where}`;
  const [items, count] = await env.OPS_DB.batch([
    env.OPS_DB.prepare(`SELECT p.id, p.board_type AS boardType, p.status, p.version, p.author_id AS authorId,
      u.nickname AS authorDisplayName, t.title, p.updated_at AS updatedAt, p.original_language AS originalLanguage, p.scheduled_at AS scheduledAt
      , p.created_at AS createdAt, ${reports} AS reportCount ${source} ORDER BY p.updated_at DESC, p.id DESC LIMIT ? OFFSET ?`)
      .bind(...values, limit, offset),
    env.OPS_DB.prepare(`SELECT count(*) AS n ${source}`).bind(...values),
  ]);
  return json({ items: items.results, total: count.results[0].n, limit, offset });
}

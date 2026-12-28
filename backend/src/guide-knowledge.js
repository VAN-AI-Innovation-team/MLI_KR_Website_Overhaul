import { HttpError, json } from './http.js';
import { audit, identifier, job, language, onlyFields, page, query, text, version } from './editorial-common.js';
import { hasApproval } from './knowledge-index.js';
import { publicationResult } from './publication.js';

const TYPES = ['official', 'paper', 'patent', 'cv', 'press', 'other'];
const STATES = ['draft', 'review', 'approved', 'archived'];
const SOURCE_FIELDS = ['sourceUrl', 'sourceType', 'sourceLocator', 'publisher'];
const CONTENT_FIELDS = ['title', 'body', 'allowedClaims', 'keywords', 'validUntil'];
const COLUMNS = `id, title, locale, source_url AS sourceUrl, source_type AS sourceType,
  source_locator AS sourceLocator, publisher, rights_status AS rightsStatus, status, version,
  original_id AS originalId, original_version AS originalVersion, approval_reference AS approvalReference,
  reviewed_by AS reviewedBy, approved_at AS approvedAt, valid_until AS validUntil, updated_at AS updatedAt`;

async function documentRecord(db, id) {
  identifier(id);
  const document = await db.prepare('SELECT * FROM knowledge_documents WHERE id = ?').bind(id).first();
  if (!document) throw new HttpError(404, 'KNOWLEDGE_NOT_FOUND');
  return document;
}

async function approvedOriginal(db, id, locale, now) {
  const original = await documentRecord(db, id);
  if (original.original_id || original.locale === locale || !hasApproval(original, now)) {
    throw new HttpError(409, 'APPROVED_ORIGINAL_REQUIRED');
  }
  return original;
}

function sourceUrl(input) {
  const value = text(input, 1800);
  try {
    const url = new URL(value);
    if (!value.startsWith('https://') || url.username || url.password || !url.hostname.includes('.')
      || /\s/.test(value) || /^(?:\d+\.){3}\d+$/.test(url.hostname)
      || /(?:^|\.)(?:localhost|local|internal)$/.test(url.hostname)) throw new Error();
    return url.href;
  } catch {
    throw new HttpError(400, 'INVALID_SOURCE_URL');
  }
}

function expires(value) {
  if (value === null || value === undefined) return null;
  if (!Number.isSafeInteger(value) || value < 1 || value > 253402300799) throw new HttpError(400, 'INVALID_EXPIRY');
  return value;
}

function fields(input, current, original) {
  if (original && SOURCE_FIELDS.some(field => Object.hasOwn(input, field))) throw new HttpError(400, 'SOURCE_INHERITED');
  const sourceType = input.sourceType ?? current?.source_type;
  if (!original && !TYPES.includes(sourceType)) throw new HttpError(400, 'INVALID_SOURCE_TYPE');
  return {
    title: text(input.title ?? current?.title, 300),
    body: text(input.body ?? current?.body, 2400, false, true),
    allowed_claims: text(input.allowedClaims ?? current?.allowed_claims ?? '', 600, true, true) ?? '',
    keywords: text(input.keywords ?? current?.keywords ?? '', 300, true) ?? '',
    valid_until: expires(Object.hasOwn(input, 'validUntil') ? input.validUntil : current?.valid_until),
    source_url: original?.source_url ?? sourceUrl(input.sourceUrl ?? current?.source_url),
    source_type: original?.source_type ?? sourceType,
    source_locator: original?.source_locator ?? text(input.sourceLocator ?? current?.source_locator, 300),
    publisher: original?.publisher ?? text(input.publisher ?? current?.publisher, 200),
    original_version: original?.version ?? null,
  };
}

export async function readKnowledge(request, env, id) {
  query(request);
  identifier(id);
  const item = await env.OPS_DB.prepare(`SELECT ${COLUMNS}, body, keywords, allowed_claims AS allowedClaims
    FROM knowledge_documents WHERE id = ?`).bind(id).first();
  if (!item) throw new HttpError(404, 'KNOWLEDGE_NOT_FOUND');
  return json({ item });
}

export async function listKnowledge(request, env) {
  const params = query(request, ['limit', 'offset', 'locale', 'status']);
  const { limit, offset } = page(params);
  const status = params.get('status');
  if (status !== null && !STATES.includes(status)) throw new HttpError(400, 'INVALID_STATUS');
  const locale = params.has('locale') ? language(params.get('locale')) : null;
  const result = await env.OPS_DB.prepare(`SELECT ${COLUMNS} FROM knowledge_documents
    WHERE (? IS NULL OR status = ?) AND (? IS NULL OR locale = ?)
    ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?`).bind(status, status, locale, locale, limit + 1, offset).all();
  return json({ items: result.results.slice(0, limit), nextOffset: result.results.length > limit ? offset + limit : null });
}

const CURRENT_ORIGINAL = `EXISTS (SELECT 1 FROM knowledge_documents
  WHERE id = ? AND version = ? AND status = 'approved' AND rights_status = 'cleared'
    AND length(trim(approval_reference)) > 0 AND approved_at <= ?
    AND (valid_until IS NULL OR valid_until > ?))`;

export async function createKnowledge(env, input, admin, now) {
  onlyFields(input, [...CONTENT_FIELDS, ...SOURCE_FIELDS, 'locale', 'originalId']);
  const locale = language(input.locale);
  const db = env.OPS_DB;
  const original = input.originalId === undefined || input.originalId === null
    ? null : await approvedOriginal(db, input.originalId, locale, now);
  const values = { id: crypto.randomUUID(), locale, original_id: original?.id ?? null, ...fields(input, null, original),
    created_at: now, updated_at: now };
  const eventId = crypto.randomUUID();
  const columns = Object.keys(values);
  try {
    const [result] = await db.batch([
      db.prepare(`INSERT INTO knowledge_documents (${columns.join(', ')})
        SELECT ${columns.map(() => '?').join(', ')} ${original ? `WHERE ${CURRENT_ORIGINAL}` : ''} RETURNING id`)
        .bind(...Object.values(values), ...(original ? [original.id, original.version, now, now] : [])),
      audit(db, eventId, admin.session.user_id, 'knowledge.created', 'knowledge', values.id, null, 'draft', now),
    ]);
    if (!result.results.length) throw new HttpError(409, 'ORIGINAL_CHANGED');
  } catch (error) {
    if (original && await db.prepare('SELECT id FROM knowledge_documents WHERE original_id = ? AND locale = ?')
      .bind(original.id, locale).first()) throw new HttpError(409, 'TRANSLATION_EXISTS');
    throw error;
  }
  return json({ id: values.id, version: 1, status: 'draft' }, 201);
}

async function commit(env, current, admin, now, changes, action, original) {
  const db = env.OPS_DB;
  const eventId = crypto.randomUUID();
  const values = { ...changes, version: current.version + 1, updated_at: now };
  const statements = [
    db.prepare(`UPDATE knowledge_documents SET ${Object.keys(values).map(key => `${key} = ?`).join(', ')}
      WHERE id = ? AND version = ? ${original ? `AND ${CURRENT_ORIGINAL}` : ''} RETURNING id`)
      .bind(...Object.values(values), current.id, current.version, ...(original ? [original.id, original.version, now, now] : [])),
    audit(db, eventId, admin.session.user_id, `knowledge.${action}`, 'knowledge', current.id, current.status, changes.status, now),
    job(db, eventId, 'knowledge', current.id, values.version, changes.status, now),
  ];
  if (!current.original_id && current.status === 'approved' && changes.status !== 'approved') {
    statements.push(db.prepare(`UPDATE knowledge_documents
      SET status = 'review', version = version + 1, updated_at = ?, approval_reference = NULL,
        approved_at = NULL, reviewed_by = NULL, rights_status = 'pending'
      WHERE original_id = ? AND status = 'approved' AND EXISTS (SELECT 1 FROM audit_events WHERE id = ?)`)
      .bind(now, current.id, eventId));
    statements.push(db.prepare(`INSERT OR IGNORE INTO publication_jobs
      (id, target_type, target_id, target_version, operation, available_at, created_at, updated_at)
      SELECT lower(hex(randomblob(16))), 'knowledge', id, version, 'remove', ?, ?, ?
      FROM knowledge_documents WHERE original_id = ? AND status = 'review'
        AND EXISTS (SELECT 1 FROM audit_events WHERE id = ?)`).bind(now, now, now, current.id, eventId));
  }
  const [result] = await db.batch(statements);
  if (!result.results.length) throw new HttpError(409, 'VERSION_CONFLICT');
  return publicationResult(env, 'knowledge', current.id, now,
    { id: current.id, version: values.version, status: changes.status });
}

const withoutApproval = { approval_reference: null, approved_at: null, reviewed_by: null, rights_status: 'pending' };

export async function editKnowledge(env, input, id, admin, now) {
  onlyFields(input, ['version', ...CONTENT_FIELDS, ...SOURCE_FIELDS]);
  version(input.version);
  if (Object.keys(input).length < 2) throw new HttpError(400, 'EMPTY_UPDATE');
  const current = await documentRecord(env.OPS_DB, id);
  if (current.version !== input.version) throw new HttpError(409, 'VERSION_CONFLICT');
  const original = current.original_id ? await approvedOriginal(env.OPS_DB, current.original_id, current.locale, now) : null;
  return commit(env, current, admin, now, { ...fields(input, current, original), ...withoutApproval, status: 'draft' }, 'edited', original);
}

export async function knowledgeAction(env, input, id, action, admin, now) {
  onlyFields(input, action === 'approve' ? ['version', 'approvalReference', 'rightsCleared'] : ['version']);
  version(input.version);
  const current = await documentRecord(env.OPS_DB, id);
  if (current.version !== input.version) throw new HttpError(409, 'VERSION_CONFLICT');
  if (action === 'withdraw') {
    if (current.status === 'archived') throw new HttpError(409, 'INVALID_STATUS_TRANSITION');
    return commit(env, current, admin, now, { ...withoutApproval, status: 'archived' }, 'withdrawn');
  }
  if (action === 'submit') {
    if (current.status !== 'draft') throw new HttpError(409, 'INVALID_STATUS_TRANSITION');
    return commit(env, current, admin, now, { status: 'review' }, 'submitted');
  }
  if (current.status !== 'review') throw new HttpError(409, 'REVIEW_REQUIRED');
  if (input.rightsCleared !== true) throw new HttpError(400, 'RIGHTS_CONFIRMATION_REQUIRED');
  const approval = text(input.approvalReference, 300);
  if (!current.publisher || !current.source_locator || (current.valid_until !== null && current.valid_until <= now)) {
    throw new HttpError(409, 'SOURCE_REVIEW_REQUIRED');
  }
  // Revalidate legacy rows that may have been entered before this API existed.
  sourceUrl(current.source_url);
  text(current.body, 2400, false, true);
  const original = current.original_id ? await approvedOriginal(env.OPS_DB, current.original_id, current.locale, now) : null;
  if (original && current.original_version !== original.version) throw new HttpError(409, 'TRANSLATION_OUTDATED');
  return commit(env, current, admin, now, { status: 'approved', approval_reference: approval, approved_at: now,
    reviewed_by: admin.session.user_id, rights_status: 'cleared' }, 'approved', original);
}

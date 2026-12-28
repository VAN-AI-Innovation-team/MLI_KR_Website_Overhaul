import { normalize } from './guide-locales.js';

const MATCH_CURRENT = `EXISTS (SELECT 1 FROM knowledge_projection_versions
  WHERE document_id = ? AND version = ? AND is_active = ?)`;

export const hasApproval = (document, now) => document?.status === 'approved'
  && document.rights_status === 'cleared' && Boolean(document.approval_reference?.trim())
  && Number.isSafeInteger(document.approved_at) && document.approved_at <= now
  && (document.valid_until === null || document.valid_until > now);

export async function projectKnowledge(env, document, now) {
  const original = document.original_id
    ? await env.OPS_DB.prepare('SELECT * FROM knowledge_documents WHERE id = ?').bind(document.original_id).first()
    : document;
  const active = hasApproval(document, now) && hasApproval(original, now)
    && (!document.original_id || document.original_version === original.version);
  const db = env.CONTENT_DB;
  const stamp = [document.id, document.version, Number(active)];
  const statements = [db.prepare(`INSERT INTO knowledge_projection_versions (document_id, version, is_active)
    VALUES (?, ?, ?) ON CONFLICT(document_id) DO UPDATE SET version = excluded.version, is_active = excluded.is_active
    WHERE excluded.version > knowledge_projection_versions.version
      OR (excluded.version = knowledge_projection_versions.version AND excluded.is_active <= knowledge_projection_versions.is_active)`)
    .bind(...stamp)];

  if (!active) {
    statements.push(db.prepare(`DELETE FROM sources WHERE id = ? AND version <= ? AND ${MATCH_CURRENT}`)
      .bind(document.id, document.version, ...stamp));
  } else {
    const expirations = [document.valid_until, original.valid_until].filter(Number.isSafeInteger);
    const validUntil = expirations.length ? Math.min(...expirations) : null;
    statements.push(db.prepare(`INSERT INTO sources
      (id, title, url, publisher, source_type, original_language, version, is_active, checked_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, 1, ? WHERE ${MATCH_CURRENT}
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, url = excluded.url, publisher = excluded.publisher,
        source_type = excluded.source_type, original_language = excluded.original_language,
        version = excluded.version, is_active = 1, checked_at = excluded.checked_at
      WHERE excluded.version >= sources.version`).bind(document.id, document.title, original.source_url,
      original.publisher, original.source_type, original.locale, document.version, document.approved_at, ...stamp));
    statements.push(db.prepare(`DELETE FROM knowledge_chunks WHERE source_id = ? AND source_version <= ? AND ${MATCH_CURRENT}`)
      .bind(document.id, document.version, ...stamp));
    statements.push(db.prepare(`INSERT INTO knowledge_chunks
      (id, source_id, source_version, locale, chunk_index, title, body, source_locator, allowed_claims,
       approval_reference, approved_at, valid_until, keywords, search_title, search_keywords, search_body)
      SELECT ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${MATCH_CURRENT}`)
      .bind(document.id, document.id, document.version, document.locale, document.title, document.body,
        original.source_locator, document.allowed_claims, `editorial:${document.id}:${document.version}`, document.approved_at,
        validUntil, document.keywords, normalize(document.title), normalize(document.keywords),
        normalize(document.body + ' ' + document.allowed_claims), ...stamp));
  }
  await db.batch(statements);
}

// Match a public candidate to the exact approved original and revision. This also
// suppresses a stale copy if a withdrawal was saved while CONTENT_DB was unavailable.
export async function verifiedCards(env, cards, now) {
  if (!cards.length) return [];
  const result = await env.OPS_DB.prepare(`SELECT k.id, k.version, COALESCE(k.original_id, k.id) AS contentId
    FROM knowledge_documents k
    LEFT JOIN knowledge_documents o ON o.id = k.original_id
    WHERE k.id IN (SELECT value FROM json_each(?))
      AND k.status = 'approved' AND k.rights_status = 'cleared'
      AND length(trim(k.approval_reference)) > 0 AND k.approved_at <= ?
      AND (k.valid_until IS NULL OR k.valid_until > ?)
      AND (k.original_id IS NULL OR (o.status = 'approved' AND o.rights_status = 'cleared'
        AND length(trim(o.approval_reference)) > 0 AND o.approved_at <= ?
        AND (o.valid_until IS NULL OR o.valid_until > ?) AND k.original_version = o.version))`)
    .bind(JSON.stringify(cards.map(card => card.id)), now, now, now, now).all();
  const byId = new Map(result.results.map(row => [row.id, row]));
  return cards.filter(card => byId.get(card.id)?.version === card.version)
    .map(card => ({ ...card, contentId: byId.get(card.id).contentId }));
}

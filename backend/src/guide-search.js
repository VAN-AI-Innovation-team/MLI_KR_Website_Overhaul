import { HttpError, json, originConfig } from './http.js';
import { language, onlyFields, page, query, text } from './editorial-common.js';
import { verifiedCards } from './knowledge-index.js';
import { LOCALE_PATHS, normalize, ROUTE_TERMS } from './guide-locales.js';

const STOP_WORDS = new Set(('about and are can could does from how have the this that was were what when where why will with would ' +
  'for you your some tell want please help improve answer explain describe que como cómo para con los las una unos por puedo ' +
  'les des une est dans avec pour sur cette quels quoi comment estce pouvez ja der また ある する には について ' +
  '관련 대한 대해 뭐야 어떻게 어디 어디서 좀 할 제가 제가 우리 요즘 있어 알려주세요 설명 질문 알려줘').split(' '));
const CARD_COLUMNS = `k.id, k.source_version AS version, k.locale, k.title, k.body, k.keywords,
  k.allowed_claims AS allowedClaims, k.source_locator AS sourceLocator, s.url AS sourceUrl, s.publisher`;
const ACTIVE_CARDS = `FROM knowledge_chunks k JOIN sources s ON s.id = k.source_id AND s.version = k.source_version
  JOIN knowledge_projection_versions v ON v.document_id = k.source_id AND v.version = k.source_version
  WHERE k.is_active = 1 AND s.is_active = 1 AND v.is_active = 1 AND k.approved_at <= ?
  AND (k.valid_until IS NULL OR k.valid_until > ?)`;

function terms(question, locale) {
  const segmenter = new Intl.Segmenter(locale, { granularity: 'word' });
  const words = Array.from(segmenter.segment(normalize(question))).filter(part => part.isWordLike).map(part => part.segment);
  const result = [];
  for (const word of words) {
    const token = /^[가-힣]{3,}$/.test(word) ? word.replace(/(?:에서|에는|으로|까지|이란|이랑|에게|[은는을를이가의에와과])$/u, '') : word;
    if (token.length >= 2 && !STOP_WORDS.has(token) && !result.includes(token)) result.push(token);
  }
  return result.slice(0, 20);
}

function safeQuote(body, max = 360) {
  const chars = Array.from(body);
  return chars.slice(0, max).join('');
}

export function publicCard(card, quote = safeQuote(card.body)) {
  return { id: card.id, contentId: card.contentId, title: card.title, locale: card.locale, quote,
    sourceUrl: card.sourceUrl, sourceLocator: card.sourceLocator, publisher: card.publisher };
}

export async function retrieveCards(env, question, locale, now, secondaryLocale = locale) {
  const tokens = terms(question, locale);
  if (!tokens.length) return [];
  const locales = [...new Set([locale, secondaryLocale, 'ko', 'en'])];
  const result = await env.CONTENT_DB.prepare(`WITH matches AS (
    SELECT ${CARD_COLUMNS}, k.approved_at,
      (SELECT sum(5 * (instr(k.search_title, value) > 0)
        + 4 * (instr(k.search_keywords, value) > 0) + 2 * (instr(k.search_body, value) > 0)) FROM json_each(?))
        * CASE WHEN k.locale = ? THEN 1.2 ELSE 1 END AS score
    ${ACTIVE_CARDS}
    AND k.locale IN (SELECT value FROM json_each(?))
  )
  SELECT * FROM matches WHERE score >= 2 ORDER BY score DESC, approved_at DESC, id LIMIT 24`)
    .bind(JSON.stringify(tokens), locale, now, now, JSON.stringify(locales)).all();
  const verified = await verifiedCards(env, result.results, now);
  const seen = new Set();
  return verified.filter(card => {
    if (seen.has(card.contentId)) return false;
    seen.add(card.contentId);
    return true;
  }).slice(0, 5);
}

export async function browseCards(request, env, now) {
  const params = query(request, ['locale', 'limit', 'offset']);
  const locale = language(params.get('locale') ?? 'ko');
  const { limit, offset } = page(params);
  const result = await env.CONTENT_DB.prepare(`SELECT ${CARD_COLUMNS} ${ACTIVE_CARDS}
    AND k.locale = ? ORDER BY k.approved_at DESC, k.id LIMIT ? OFFSET ?`).bind(now, now, locale, limit + 1, offset).all();
  const items = await verifiedCards(env, result.results.slice(0, limit), now);
  return json({ locale, items: items.map(card => publicCard(card, card.body)),
    nextOffset: result.results.length > limit ? offset + limit : null });
}

export function safeGuidePath(path, locale) {
  return typeof path === 'string' && path.length <= 200 && /^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*\/?$/.test(path)
    && path.split('/')[1] === LOCALE_PATHS[locale]
    && !path.split('/').slice(2).some(segment => ['api', 'admin', 'me'].includes(segment));
}

export async function publicGuideRoutes(env, locale) {
  const result = await env.CONTENT_DB.prepare(`SELECT route_key AS key, locale, path, label, description, aliases
    FROM route_registry WHERE locale = ? AND required_role = 'public' AND is_active = 1 ORDER BY route_key`).bind(locale).all();
  return result.results.filter(item => Object.hasOwn(ROUTE_TERMS, item.key) && safeGuidePath(item.path, locale));
}

function mentions(input, alias) {
  const term = normalize(alias);
  if (/^[a-z0-9 ]+$/u.test(term)) {
    const escaped = term.replace(/ +/g, '\\s+');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'u').test(input);
  }
  return input.includes(term);
}

export function routeMatches(question, routes) {
  const input = normalize(question);
  const restricted = /관리자|administrator|\badmin\b|管理員|管理员|administrador|administrateur|管理者/u.test(input);
  return routes.filter(route => {
    if (restricted && route.key !== 'admin_entry') return false;
    return [...ROUTE_TERMS[route.key], route.label, ...route.aliases.split(',').map(alias => alias.trim()).filter(Boolean)]
      .some(alias => mentions(input, alias));
  }).map(({ aliases, ...route }) => route).slice(0, 4);
}

export async function adminGuideRoutes(request, env) {
  const params = query(request, ['locale']);
  const locale = language(params.get('locale') ?? 'ko');
  const result = await env.CONTENT_DB.prepare(`SELECT route_key AS key, locale, path, label, description, aliases, version,
    is_active AS isActive FROM route_registry WHERE required_role = 'public' AND locale = ? ORDER BY route_key`).bind(locale).all();
  return json({ items: result.results });
}

export async function saveGuideRoute(env, body, key, locale) {
  onlyFields(body, ['version', 'path', 'label', 'description', 'aliases', 'isActive']);
  if (!Object.hasOwn(ROUTE_TERMS, key)) throw new HttpError(400, 'INVALID_ROUTE_KEY');
  language(locale);
  if (!Number.isSafeInteger(body.version) || body.version < 0 || body.version >= Number.MAX_SAFE_INTEGER) throw new HttpError(400, 'INVALID_VERSION');
  if (!safeGuidePath(body.path, locale) || typeof body.isActive !== 'boolean') throw new HttpError(400, 'INVALID_ROUTE');
  const label = text(body.label, 100);
  const description = text(body.description, 350);
  const aliases = text(body.aliases ?? '', 350, true) ?? '';
  if (body.isActive) {
    const url = new URL(body.path, originConfig(env).origin);
    try {
      const response = await fetch(url, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(4000) });
      if (!response.ok || !response.headers.get('Content-Type')?.startsWith('text/html')) throw new Error();
    } catch {
      throw new HttpError(409, 'PUBLIC_PAGE_NOT_VERIFIED');
    }
  }
  const db = env.CONTENT_DB;
  let item;
  try {
    if (body.version === 0) {
      item = await db.prepare(`INSERT INTO route_registry
        (id, route_key, locale, path, label, description, aliases, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(route_key, locale) DO NOTHING RETURNING version`)
        .bind(crypto.randomUUID(), key, locale, body.path, label, description, aliases, Number(body.isActive)).first();
    } else {
      item = await db.prepare(`UPDATE route_registry SET path = ?, label = ?, description = ?, aliases = ?,
        is_active = ?, version = version + 1 WHERE route_key = ? AND locale = ? AND required_role = 'public' AND version = ?
        RETURNING version`).bind(body.path, label, description, aliases, Number(body.isActive), key, locale, body.version).first();
    }
  } catch (error) {
    if (await db.prepare('SELECT id FROM route_registry WHERE path = ? AND (route_key <> ? OR locale <> ?)')
      .bind(body.path, key, locale).first()) throw new HttpError(409, 'ROUTE_PATH_EXISTS');
    throw error;
  }
  if (!item) throw new HttpError(409, 'VERSION_CONFLICT');
  return json({ key, locale, ...item }, body.version === 0 ? 201 : 200);
}

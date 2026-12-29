import { requireAdmin } from './auth.js';
import { checkCsrf, json, readJson } from './http.js';
import { query } from './editorial-common.js';
import { guideAnswer, guideConfig, searchKnowledge } from './guide.js';
import { createKnowledge, editKnowledge, knowledgeAction, listKnowledge, readKnowledge } from './guide-knowledge.js';
import { adminGuideRoutes, browseCards, saveGuideRoute } from './guide-search.js';
import { inferenceUsage } from './guide-model.js';

const ROUTES = {
  '/api/guide/config': ['config', ['GET']],
  '/api/guide/ask': ['ask', ['POST']],
  '/api/knowledge': ['browse', ['GET']],
  '/api/knowledge/search': ['search', ['POST']],
  '/api/admin/knowledge': ['knowledge', ['GET', 'POST']],
  '/api/admin/guide/routes': ['routes', ['GET']],
  '/api/admin/guide/usage': ['usage', ['GET']],
};

export function guideRoute(path) {
  if (Object.hasOwn(ROUTES, path)) {
    const [type, methods] = ROUTES[path];
    return { type, methods };
  }
  const document = /^\/api\/admin\/knowledge\/([^/]+)(?:\/(submit|approve|withdraw))?$/.exec(path);
  if (document) return { type: 'document', id: document[1], action: document[2], methods: document[2] ? ['POST'] : ['GET', 'PATCH'] };
  const route = /^\/api\/admin\/guide\/routes\/([^/]+)\/([^/]+)$/.exec(path);
  if (route) return { type: 'route', key: route[1], locale: route[2], methods: ['PUT'] };
  return null;
}

export async function handleGuide(request, env, route, clock) {
  const now = clock();
  const method = request.method;
  // The archived guide smoke suite is the only caller with a local fixture.
  // Production, previews and the integrated site must never generate answers.
  if (['ask', 'config'].includes(route.type) && !(env.GUIDE_FIXTURE && env.GUIDE_SMOKE === '1'
    && new URL(request.url).hostname === '127.0.0.1')) {
    return json({ error: 'AI_UNAVAILABLE', inferenceEnabled: false }, 503);
  }
  if (route.type === 'config') return guideConfig(request, env);
  if (route.type === 'browse') return browseCards(request, env, now);
  if (route.type === 'ask') return guideAnswer(request, env, await readJson(request, 12288), clock);
  if (route.type === 'search') return searchKnowledge(request, env, await readJson(request, 8192), now);

  const publishing = ['route', 'routes'].includes(route.type) || ['approve', 'withdraw'].includes(route.action);
  const admin = await requireAdmin(request, env, now, publishing ? 'content:publish' : 'content:write');
  if (method !== 'GET') {
    await checkCsrf(request, admin.token);
    query(request);
  }
  if (route.type === 'routes') return adminGuideRoutes(request, env);
  if (route.type === 'route') return saveGuideRoute(env, await readJson(request), route.key, route.locale);
  if (route.type === 'usage') {
    query(request);
    return json(await inferenceUsage(env, now));
  }
  if (route.type === 'knowledge') {
    return method === 'GET' ? listKnowledge(request, env) : createKnowledge(env, await readJson(request, 24576), admin, now);
  }
  if (method === 'GET') return readKnowledge(request, env, route.id);
  const body = await readJson(request, 24576);
  return route.action ? knowledgeAction(env, body, route.id, route.action, admin, now) : editKnowledge(env, body, route.id, admin, now);
}

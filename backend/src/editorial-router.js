import { requireMember, requireAdmin } from './auth.js';
import { HttpError, checkCsrf, readJson } from './http.js';
import { listPosts, readPost, readOwnPost, createPost, updatePost, deleteOwnPost, listComments,
  createComment, updateComment, submitReport, adminPostList } from './editorial.js';
import { adminReadPost, postAction, moderate, listReports, updateReport, adminComments, editorialAudit } from './editorial-admin.js';
import { listPublications, retryPublications } from './publication.js';

const STATIC = {
  '/api/posts': ['posts', ['GET', 'POST']],
  '/api/reports': ['reports', ['POST']],
  '/api/admin/posts': ['adminPosts', ['GET', 'POST']],
  '/api/admin/comments': ['adminComments', ['GET']],
  '/api/admin/reports': ['adminReports', ['GET']],
  '/api/admin/moderation': ['moderation', ['POST']],
  '/api/admin/publications': ['publications', ['GET']],
  '/api/admin/publications/retry': ['retry', ['POST']],
  '/api/admin/editorial-audit-events': ['audit', ['GET']],
};
const DYNAMIC = [
  [/^\/api\/posts\/([^/]+)\/comments$/, 'comments', ['GET', 'POST']],
  [/^\/api\/posts\/([^/]+)$/, 'post', ['GET', 'PATCH', 'DELETE']],
  [/^\/api\/comments\/([^/]+)$/, 'comment', ['PATCH', 'DELETE']],
  [/^\/api\/me\/posts\/([^/]+)(\/revisions)?$/, 'ownPost', ['GET']],
  [/^\/api\/admin\/posts\/([^/]+)\/(approve|publish|schedule|unschedule|archive|unarchive)$/, 'action', ['POST']],
  [/^\/api\/admin\/posts\/([^/]+)(\/revisions)?$/, 'adminPost', ['GET', 'PATCH']],
  [/^\/api\/admin\/reports\/([^/]+)$/, 'adminReport', ['PATCH']],
];
export function editorialRoute(path) {
  if (STATIC[path]) return { type: STATIC[path][0], methods: STATIC[path][1] };
  for (const [pattern, type, methods] of DYNAMIC) {
    const match = path.match(pattern);
    if (match) return { type, methods: match[2] === '/revisions' ? ['GET'] : methods, id: match[1], extra: match[2] };
  }
  return null;
}

export async function handleEditorial(request, env, now, route) {
  const { type, id, extra } = route;
  const method = request.method;
  if (method === 'GET') {
    if (type === 'posts') return listPosts(request, env);
    if (type === 'post') return readPost(request, env, id);
    if (type === 'comments') {
      let member = null;
      if (request.headers.get('Cookie')) {
        try { member = await requireMember(request, env, now); }
        catch (error) { if (!(error instanceof HttpError) || ![401, 403].includes(error.status)) throw error; }
      }
      return listComments(request, env, id, member);
    }
  }
  const isAdmin = ['adminPosts', 'adminPost', 'adminComments', 'adminReports', 'adminReport',
    'moderation', 'action', 'publications', 'retry', 'audit'].includes(type);
  let actor;
  if (isAdmin) {
    actor = await requireAdmin(request, env, now);
    const permissions = type === 'audit' ? ['audit:read']
      : ['adminComments', 'adminReports', 'adminReport', 'moderation'].includes(type) ? ['moderation:write']
      : ['publications', 'retry'].includes(type) ? ['content:publish', 'moderation:write']
      : type === 'action' && ['approve', 'publish', 'schedule', 'unschedule'].includes(extra) ? ['content:publish']
      : method === 'GET' ? ['content:write', 'moderation:write'] : ['content:write'];
    if (!permissions.some(permission => actor.permissions.includes(permission))) throw new HttpError(403, 'ADMIN_FORBIDDEN');
  } else actor = await requireMember(request, env, now);
  const write = method !== 'GET';
  if (write) await checkCsrf(request, actor.token);
  const body = write ? await readJson(request, ['posts', 'post', 'adminPosts', 'adminPost'].includes(type) ? 512000 : 16384) : undefined;
  switch (type) {
    case 'posts': return createPost(request, env, body, actor, now);
    case 'post': return method === 'PATCH' ? updatePost(request, env, body, id, actor, now) : deleteOwnPost(request, env, body, id, actor, now);
    case 'ownPost': return readOwnPost(request, env, id, actor, Boolean(extra));
    case 'comments': return createComment(request, env, body, id, actor, now);
    case 'comment': return updateComment(request, env, body, id, actor, now, method === 'DELETE');
    case 'reports': return submitReport(request, env, body, actor, now);
    case 'adminPosts': return method === 'GET' ? adminPostList(request, env) : createPost(request, env, body, actor, now, true);
    case 'adminPost': return method === 'GET' ? adminReadPost(request, env, id, Boolean(extra)) : updatePost(request, env, body, id, actor, now, true);
    case 'action': return postAction(request, env, body, id, extra, actor, now);
    case 'adminComments': return adminComments(request, env);
    case 'adminReports': return listReports(request, env);
    case 'adminReport': return updateReport(request, env, body, id, actor, now);
    case 'moderation': return moderate(request, env, body, actor, now);
    case 'publications': return listPublications(request, env);
    case 'retry': return retryPublications(request, env, body, now);
    case 'audit': return editorialAudit(request, env);
    default: throw new HttpError(404, 'NOT_FOUND');
  }
}

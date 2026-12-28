import { createAdminSession, createChallenge, googleLogin, logout, requireAdmin, requireMember } from './auth.js';
import { LANGUAGES, HttpError, checkCsrf, checkOrigin, config, csrfFor, json, publicUser, readJson } from './http.js';
import { ownActivity, updateProfile } from './profile.js';
import { intakeConfig, submitIntake } from './intake.js';
import { dashboard, intakeAssignees, intakeAudit, listIntake, readIntake, updateIntake } from './intake-admin.js';
import { editorialRoute, handleEditorial } from './editorial-router.js';
import { runScheduledPublications } from './editorial-admin.js';
import { guideRoute, handleGuide } from './guide-router.js';

const METHODS = {
  '/api/health': ['GET'],
  '/api/auth/config': ['GET'],
  '/api/auth/challenge': ['POST'],
  '/api/auth/google': ['POST'],
  '/api/auth/logout': ['POST'],
  '/api/me': ['GET', 'PATCH'],
  '/api/me/posts': ['GET'],
  '/api/me/comments': ['GET'],
  '/api/admin/session': ['GET', 'POST'],
  '/api/intake/config': ['GET'],
  '/api/consultations': ['POST'],
  '/api/inquiries': ['POST'],
  '/api/admin/dashboard': ['GET'],
  '/api/admin/consultations': ['GET'],
  '/api/admin/inquiries': ['GET'],
  '/api/admin/intake-assignees': ['GET'],
  '/api/admin/audit-events': ['GET'],
};

function isSessionProbe(request) {
  const { pathname, searchParams } = new URL(request.url);
  return request.method === 'GET' && ['/api/me', '/api/admin/session'].includes(pathname) && searchParams.get('optional') === '1';
}

// Only imported tests can supply dependencies. Runtime variables cannot enable
// mock login or replace Google's verification keys in the deployed Worker.
export function createWorker({ googleKeys, turnstileFetch, clock = () => Math.floor(Date.now() / 1000) } = {}) {
  return {
    async scheduled(_event, env) {
      await runScheduledPublications(env, clock());
    },
    async fetch(request, env) {
      try {
        const path = new URL(request.url).pathname.replace(/^\/api\/(admin\/)?contacts(?=\/|$)/, '/api/$1inquiries');
        const editorial = editorialRoute(path);
        const guide = guideRoute(path);
        const search = path.match(/^\/api\/admin\/(consultations|inquiries)\/search$/);
        const intakeDetail = !search && path.match(/^\/api\/admin\/(consultations|inquiries)\/([^/]+)$/);
        const methods = METHODS[path] ?? (search ? ['POST'] : intakeDetail ? ['GET', 'PATCH'] : editorial?.methods ?? guide?.methods);
        if (!methods) throw new HttpError(404, 'NOT_FOUND');
        if (!methods.includes(request.method)) throw new HttpError(405, 'METHOD_NOT_ALLOWED', { Allow: methods.join(', ') });
        const now = clock();
        if (path === '/api/health') {
          await Promise.all([
            env.CONTENT_DB.prepare('SELECT id FROM published_posts LIMIT 0').all(),
            env.OPS_DB.prepare('SELECT id, admin_code_fingerprint, member_session_id FROM sessions LIMIT 0').all(),
            env.OPS_DB.prepare('SELECT token_hash FROM auth_challenges LIMIT 0').all(),
            env.OPS_DB.prepare('SELECT key_hash FROM auth_rate_limits LIMIT 0').all(),
            env.OPS_DB.prepare('SELECT token_hash, expires_at FROM intake_token_redemptions LIMIT 0').all(),
            env.OPS_DB.prepare('SELECT id, version, confirmed_time, is_important, contacted_at FROM consultations LIMIT 0').all(),
            env.OPS_DB.prepare('SELECT id, version, is_important, contacted_at FROM inquiries LIMIT 0').all(),
            env.OPS_DB.prepare('SELECT intake_changes FROM audit_events LIMIT 0').all(),
            env.OPS_DB.prepare('SELECT scheduled_at, scheduled_by FROM posts LIMIT 0').all(),
            env.OPS_DB.prepare('SELECT id, version FROM reports LIMIT 0').all(),
            env.OPS_DB.prepare('SELECT request_hash, result_version FROM moderation_actions LIMIT 0').all(),
            env.CONTENT_DB.prepare('SELECT target_type, target_id, version FROM publication_versions LIMIT 0').all(),
            env.OPS_DB.prepare('SELECT id, approval_reference, original_version FROM knowledge_documents LIMIT 0').all(),
            env.OPS_DB.prepare('SELECT id, reserved_neurons FROM guide_inference_usage LIMIT 0').all(),
            env.CONTENT_DB.prepare('SELECT document_id, version FROM knowledge_projection_versions LIMIT 0').all(),
            env.CONTENT_DB.prepare('SELECT version, aliases FROM route_registry LIMIT 0').all(),
          ]);
          return json({ status: 'ok', stage: 5 });
        }
        if (path === '/api/auth/config') {
          try {
            const settings = config(env);
            return json({ configured: true, clientId: settings.clientId,
              termsVersion: settings.termsVersion, privacyVersion: settings.privacyVersion, languages: LANGUAGES });
          } catch (error) {
            if (!(error instanceof HttpError)) throw error;
            return json({ configured: false, error: 'AUTH_NOT_CONFIGURED' }, 503);
          }
        }
        checkOrigin(request, env, !['GET', 'HEAD'].includes(request.method));
        if (editorial) {
          if (env.PAUSE_COMMUNITY_WRITES === 'true' && ['POST', 'PATCH'].includes(request.method) &&
            ['posts', 'post', 'comments', 'comment'].includes(editorial.type)) throw new HttpError(503, 'COMMUNITY_PAUSED');
          return await handleEditorial(request, env, now, editorial);
        }
        if (guide) return await handleGuide(request, env, guide, clock);
        if (path === '/api/intake/config') return intakeConfig(env);
        if (path === '/api/consultations' || path === '/api/inquiries') {
          if (env.PAUSE_INTAKE === 'true') throw new HttpError(503, 'INTAKE_PAUSED');
          return await submitIntake(request, env, await readJson(request, 65_536), path.slice('/api/'.length), now, turnstileFetch);
        }
        if (search || intakeDetail || ['/api/admin/dashboard', '/api/admin/consultations', '/api/admin/inquiries', '/api/admin/intake-assignees', '/api/admin/audit-events'].includes(path)) {
          const permission = path === '/api/admin/audit-events' ? 'audit:read'
            : request.method === 'PATCH' ? 'consultations:write' : 'consultations:read';
          const admin = await requireAdmin(request, env, now, permission);
          if (path === '/api/admin/dashboard') return await dashboard(request, env, now);
          if (search) {
            await checkCsrf(request, admin.token);
            return await listIntake(request, env, search[1], await readJson(request, 2048));
          }
          if (path === '/api/admin/audit-events') return await intakeAudit(request, env);
          if (path === '/api/admin/intake-assignees') return await intakeAssignees(request, env);
          const kind = intakeDetail ? intakeDetail[1] : path.slice('/api/admin/'.length);
          if (!intakeDetail) return await listIntake(request, env, kind);
          if (request.method === 'GET') return await readIntake(request, env, kind, intakeDetail[2], admin, now);
          await checkCsrf(request, admin.token);
          return await updateIntake(request, env, await readJson(request, 65_536), kind, intakeDetail[2], admin, now);
        }
        if (path === '/api/auth/challenge') return await createChallenge(request, env, now);
        if (path === '/api/auth/google') return await googleLogin(request, env, await readJson(request), now, googleKeys);
        if (path === '/api/auth/logout') return await logout(request, env, now);
        if (path === '/api/admin/session') {
          if (request.method === 'POST') {
            const member = await requireMember(request, env, now);
            return await createAdminSession(request, env, await readJson(request), member, now);
          }
          const admin = await requireAdmin(request, env, now);
          return json({ user: publicUser(admin.session), role: admin.role, permissions: admin.permissions,
            csrfToken: await csrfFor(admin.token), expiresAt: admin.session.expires_at });
        }
        const member = await requireMember(request, env, now);
        if (path === '/api/me') {
          if (request.method === 'PATCH') {
            await checkCsrf(request, member.token);
            return await updateProfile(env, await readJson(request), member, now);
          }
          return json({ user: publicUser(member.session), csrfToken: await csrfFor(member.token), expiresAt: member.session.expires_at });
        }
        return await ownActivity(request, env, member, path.endsWith('/posts') ? 'posts' : 'comments');
      } catch (error) {
        // The website asks for an existing session on every load. A signed-out visitor is a normal answer, not a failed request.
        if (error instanceof HttpError && [401, 403].includes(error.status) && isSessionProbe(request)) return json(null, 200, error.headers);
        if (error instanceof HttpError) return json({ error: error.code }, error.status, error.headers);
        return json({ status: 'unavailable' }, 503);
      }
    },
  };
}

export default createWorker();

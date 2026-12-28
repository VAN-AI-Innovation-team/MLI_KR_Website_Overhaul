import assert from 'node:assert/strict';
import { writeFile, unlink } from 'node:fs/promises';
import { startWebsite } from './website-demo.mjs';
import { memberRecord } from './site-login.mjs';
import { normalizeLocation, guideTarget } from '../../frontend/src/site/routes.js';
import { previewPaths, previewPath, previewPrefixes } from '../demo/guide-copy.js';

const operatorCode = crypto.randomUUID();
const member = { username: '0012', password: '0056' };
const operator = { username: 'admin', password: crypto.randomUUID() };
const server = await startWebsite(0, operatorCode, {
  member: await memberRecord(member.username, member.password), operatorPassword: operator.password,
});
function client(origin = server.origin) {
  const cookies = new Map();
  return async (path, options = {}) => {
    const { body, csrf, method = 'GET', raw = false, headers: customHeaders } = options;
    const headers = new Headers({ Origin: origin, ...customHeaders });
    if (body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    if (csrf) headers.set('X-CSRF-Token', csrf);
    if (cookies.size) headers.set('Cookie', [...cookies.entries()].map(entry => entry.join('=')).join('; '));
    const response = await fetch(origin + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(9500),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [name, value] = cookie.split(';')[0].split('=');
      if (cookie.includes('Max-Age=0')) cookies.delete(name);
      else cookies.set(name, value);
    }
    return raw ? response : { status: response.status, body: await response.json() };
  };
}

async function challengeFor(call) {
  const challenge = await call('/api/auth/challenge', { method: 'POST' });
  assert.equal(challenge.status, 200);
  const { nonce, csrfToken } = challenge.body;
  return { nonce, csrfToken };
}
const login = (call, body, headers) => call('/api/auth/local', { method: 'POST', body, headers });
async function signIn(call, account) {
  const body = { ...await challengeFor(call), ...account };
  const session = await login(call, body);
  assert.equal(session.status, 200);
  assert.ok(!('credential' in session.body) && !('password' in session.body));
  assert.equal((await login(call, body)).status, 403);
  return session.body.csrfToken;
}
const url = path => new URL(path, server.origin);
const get = path => fetch(url(path));
const example = '9559c55a-be38-435e-a9f2-66d4b20b4840';
try {
  const shell = await (await get('/')).text();
  assert.match(shell, /id="root"/);
  let css = '';
  for (const [, file] of shell.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) {
    const response = await get(file);
    assert.equal(response.status, 200, file);
    if (file.endsWith('.css')) {
      assert.match(response.headers.get('content-type'), /^text\/css\b/);
      css += await response.text();
    }
  }
  for (const marker of ['--color-navy', '.language-bar', '.guide-hero', '.site-ui']) assert.ok(css.includes(marker), marker);
  const latePath = '/assets/index-' + crypto.randomUUID() + '.css';
  const lateFile = new URL('../../frontend/dist/site' + latePath, import.meta.url);
  assert.equal((await get(latePath)).status, 404);
  await writeFile(lateFile, 'body{margin:0}', { flag: 'wx' });
  try {
    const sheet = await get(latePath);
    assert.equal(sheet.status, 200);
    assert.equal(await sheet.text(), 'body{margin:0}');
    assert.equal((await fetch(url(latePath), { method: 'HEAD' })).status, 200);
  } finally { await unlink(lateFile); }
  assert.equal((await get(latePath)).status, 404);
  for (const path of ['/assets/nothing.txt', '/assets/%2findex.js', '/assets/bad%zz.css', '/assets/a%5Cb.css']) {
    assert.equal((await get(path)).status, 404);
  }
  console.log('PASS: homepage styles, CSS media type and assets added or removed during preview');
  const routes = [
    ['/admin-entry', 'admin/entry'], ['/admin', 'admin/dashboard'], ['/admin/contacts', 'admin/inquiries'],
    ['/admin/consultations/' + example, 'admin/consultations/' + example],
    ['/ko/me/comments', 'mine/comments'], ['/ja/me/posts', 'mine/posts'], ['/en/coverage', 'coverage'],
    ['/ko/community/' + example, 'community/' + example], ['/ko/login?next=/me/comments','mine/comments','login'],
    ['/ko/login?next=//other.invalid','', 'login'], ['/ko/login?next=/admin', '', 'login'],
    ['/login', '', 'login'], ['/stage3', '', 'consultation'], ['/stage3#inquiry', '', 'inquiry'],
    ['/stage3#admin', 'admin/consultations'], ['/stage3?inbox=inquiries#admin', 'admin/inquiries'],
    ['/stage4#admin', 'admin/posts'], ['/stage4#mine', 'mine'], ['/stage5/admin', 'admin/knowledge'],
    ['/stage5', 'chat'], ['/community/?post=' + example, 'community/' + example],
    ['/press/', 'press'], ['/notices/', 'notices'], ['/#contact', 'contact'],
  ];
  for (const [path, hash, modal = null] of routes) {
    assert.equal(await (await get(path)).text(), shell, path);
    const route = normalizeLocation(url(path));
    assert.equal(route.hash, hash, path);
    assert.equal(route.modal, modal, path);
  }
  for (const locale of Object.keys(previewPrefixes)) {
    for (const page of Object.keys(previewPaths)) {
      const path = previewPath(locale, page);
      assert.equal(await (await get(path)).text(), shell, path);
      assert.equal(normalizeLocation(url(path)).language, locale);
    }
  }
  // Unknown addresses get the same React document, which shows the not-found page, with status 404.
  for (const path of ['/nope', '/ko/nope', '/ja/community/nope']) {
    const missing = await get(path);
    assert.equal(missing.status, 404, path);
    assert.equal(await missing.text(), shell, path);
    assert.equal(normalizeLocation(url(path)).hash, 'not-found', path);
  }
  assert.match((await get('/demo/nope')).headers.get('content-type'), /json/);
  assert.equal(guideTarget('/fr/consultation/').page, 'consultation');
  assert.equal(guideTarget('/ko/theory/').hash, 'materials');
  assert.equal(guideTarget('//example.invalid/ko/'), null);
  assert.equal((await get('/api/me')).status, 401);
  for (const path of ['/api/me', '/api/admin/session']) {
    const probe = await get(path + '?optional=1');
    assert.equal(probe.status, 200);
    assert.equal(await probe.json(), null);
  }
  assert.equal((await get('/api/me/posts?optional=1')).status, 401);
  assert.equal((await get('/api/admin/consultations')).status, 401);
  assert.equal((await (await get('/api/health')).json()).stage, 5);
  assert.ok((await (await get('/api/posts?boardType=community&locale=ko')).json()).items.length);
  assert.ok((await (await get('/api/knowledge?locale=ko')).json()).items.length);
  const call = client();
  const post = (await call('/api/posts?boardType=community')).body.items[0];
  assert.equal(post.commentCount, 1);
  assert.equal((await call('/api/posts/' + post.id + '/comments')).body.items.length, post.commentCount);
  assert.equal((await call('/api/posts?boardType=notice')).body.items[0].commentsEnabled, false);
  assert.equal((await call('/demo/config')).status, 404);
  assert.equal((await get('/demo/state')).status, 404);
  const visitor = client();
  const testLogin = { ...await challengeFor(visitor), ...member };
  assert.equal((await visitor('/demo/credential', { method: 'POST', body: { account: 'operator', nonce: testLogin.nonce } })).status, 404);
  assert.equal((await visitor('/api/auth/google', { method: 'POST', body: {} })).status, 404);
  assert.equal((await login(visitor, testLogin, { Origin: 'https://other.invalid' })).status, 403);
  assert.equal((await login(visitor, testLogin, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await login(visitor, { ...testLogin, account: 'operator' })).status, 400);
  assert.equal((await login(visitor, { ...testLogin, password: Number(member.password) })).status, 401);
  assert.equal((await login(client(), testLogin)).status, 403);
  const badPassword = await login(visitor, { ...testLogin, password: '56' });
  assert.equal(badPassword.status, 401);
  assert.deepEqual(await login(visitor, { ...testLogin, username: '12' }), badPassword);
  assert.equal((await visitor('/api/me')).status, 401);
  console.log('PASS: no direct identity selection, typed login, same-origin, one-time cookie and generic errors');
  const ask = (question, intent = 'auto') => call('/api/guide/ask', { method: 'POST', body: { question, locale: 'ko', intent } });
  assert.equal((await ask('관리자는 어디로 들어가요?')).body.links[0].path, '/ko/admin-entry');
  assert.equal((await ask('전에 내가 쓴 댓글 어디서 봐?')).body.links[0].path, '/ko/login?next=/me/comments');
  assert.match((await ask('팀 갈등을 상담받고 싶은데 지금 예약된 건가요?')).body.paragraphs[0], /접수되지/);
  assert.equal((await ask('상담', 'navigation')).body.mode, 'navigation');
  assert.equal((await ask('팀 경청', 'theory')).body.mode, 'faq');
  assert.equal((await ask('질문', 'admin')).status, 400);
  const regular = client();
  const memberCsrf = await signIn(regular, member);
  const verify = (agent, csrf, code) => agent('/api/admin/session', { method: 'POST', csrf, body: { code } });
  assert.equal((await verify(regular, memberCsrf, operatorCode)).status, 403);
  assert.equal((await regular('/api/admin/dashboard')).status, 401);
  const privacy = (await call('/api/intake/config')).body;
  const time = Math.floor(Date.now() / 1000) + 86400;
  const receipt = await call('/api/consultations', { method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() },
    body: { name: '검수용 신청자', email: 'example@example.invalid', organization: '예시', jobTitle: '팀장', consultationType: 'organization',
      preferredLanguage: 'fr', preferredTime1: time, preferredTime2: time + 86400, topic: '비공개 신청서',
      consent: { privacy: true, privacyVersion: privacy.privacyVersion, marketing: true, marketingVersion: privacy.marketingVersion },
      turnstileToken: 'consultation:' + crypto.randomUUID() } });
  assert.equal(receipt.status, 201);
  const memberToken = await signIn(call, operator);
  assert.equal((await verify(call, memberToken, crypto.randomUUID())).status, 403);
  assert.equal((await call('/api/admin/dashboard')).status, 401);
  const session = await verify(call, memberToken, operatorCode);
  assert.equal(session.status, 200);
  const csrf = session.body.csrfToken;
  const stats = await call('/api/admin/dashboard');
  assert.equal(stats.body.recent.length, 5);
  assert.equal(stats.body.counts.new, 2);
  const search = await call('/api/admin/consultations/search?status=new', { method: 'POST', csrf, body: { q: receipt.body.receiptNumber } });
  assert.equal(search.body.total, 1);
  const path = '/api/admin/consultations/' + search.body.items[0].id;
  assert.equal((await regular(path)).status, 401);
  const saved = await call(path, { method: 'PATCH', csrf, body: { version: 1, status: 'reviewing', contacted: true, important: true, internalNote: '검수용 메모' } });
  assert.equal(saved.status, 200);
  const { item, history } = (await call(path)).body;
  assert.equal(item.preferredLanguage, 'fr');
  assert.equal(item.preferredTime2, time + 86400);
  assert.equal(item.marketingOptIn, 1);
  assert.equal(item.jobTitle, '팀장');
  assert.equal(item.internalNote, '검수용 메모');
  assert.ok(item.important && item.contactedAt);
  assert.equal(history[0].nextState, 'reviewing');
  assert.ok(!JSON.stringify(history).includes(item.internalNote));
  assert.equal((await call('/api/admin/dashboard')).body.counts.new, 1);
  assert.equal((await call('/api/admin/contacts')).status, 200);
  assert.equal((await call('/api/admin/posts?boardType=community&reported=0&q=시연')).status, 200);
  assert.equal((await regular('/api/auth/logout', { method: 'POST' })).status, 403);
  assert.ok([200,204].includes((await regular('/api/auth/logout', { method: 'POST', csrf: memberCsrf, raw: true })).status));
  assert.equal((await regular('/api/me')).status, 401);
  const attempt = { ...await challengeFor(visitor), ...member };
  for (let i = 0; i < 5; i++) {
    const failed = await login(visitor, { ...attempt, password: 'incorrect' });
    assert.equal(failed.status, i === 4 ? 429 : 401);
  }
  const limited = await visitor('/api/auth/local', { method: 'POST', body: attempt, raw: true });
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  assert.equal((await visitor('/api/me')).status, 401);
  console.log('PASS: member logout, CSRF and temporary lock after five failed sign-ins');
  console.log('PASS: plan 9–11, guide links, additional verification, two schedules, protected inbox and history');
  console.log("PASS: one React entry, legacy bookmarks, six languages, API routing, guest access and public data");
} finally {
  await server.close();
}

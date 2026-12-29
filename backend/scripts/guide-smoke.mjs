import assert from 'node:assert/strict';
import { DEMO_CODE, startDemoServer } from './demo.mjs';
import { demoGuideResponse } from './guide-demo.mjs';
import { copy, previewPath, previewPaths } from '../demo/guide-copy.js';

const calls = [];
let generate = demoGuideResponse;
const server = await startDemoServer({
  port: 0,
  guide: { smoke: true, generate(payload) { calls.push(payload); return generate(payload); } },
});

function client(origin = server.origin) {
  const cookies = new Map();
  return async (path, options = {}) => {
    const { body, csrf, method = 'GET', raw = false, headers: customHeaders } = options;
    const headers = new Headers({ Origin: origin, ...customHeaders });
    if (body !== undefined) headers.set('Content-Type', 'application/json');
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

async function signIn(call, account) {
  const challenge = await call('/api/auth/challenge', { method: 'POST' });
  const credential = await call('/demo/credential', { method: 'POST', body: { account, nonce: challenge.body.nonce } });
  const session = await call('/api/auth/google', { method: 'POST',
    body: { credential: credential.body.credential, csrfToken: challenge.body.csrfToken } });
  assert.equal(session.status, 200);
  return session.body.csrfToken;
}

const adminCall = client();
const publicCall = client();
const ask = (question, locale = 'ko', other = {}) =>
  publicCall('/api/guide/ask', { method: 'POST', body: { question, locale, ...other } });

try {
  assert.deepEqual((await publicCall('/api/health')).body, { status: 'ok', stage: 5 });
  for (const locale of Object.keys(copy)) {
    const { body } = await publicCall('/api/guide/config?locale=' + locale);
    assert.equal(body.languages.length, 6);
    assert.equal(body.routes.length, Object.keys(previewPaths).length);
    for (const route of body.routes) {
      const page = await fetch(server.origin + route.path);
      assert.equal(page.status, 200);
      const html = await page.text();
      assert.ok(html.includes('<html lang="' + locale + '"'));
      assert.ok(html.includes(server.origin + route.path));
      assert.equal((html.match(/hreflang=/g) ?? []).length, 7);
    }
    const navigation = await ask(copy[locale].prompts[1], locale);
    assert.equal(navigation.body.mode, 'navigation', JSON.stringify(navigation.body));
    assert.equal(navigation.body.links[0].path, previewPath(locale, 'consultation'));
    const cards = (await publicCall('/api/knowledge?locale=' + locale)).body.items;
    assert.equal(cards.length, 1);
    assert.equal(cards[0].locale, locale);
    assert.ok(!Object.hasOwn(cards[0], 'approvalReference'));
  }
  assert.equal(calls.length, 0, 'navigation and public card browsing should not consume AI budget');
  const consultationConfig = (await publicCall('/api/intake/config')).body;
  const intake = await publicCall('/api/consultations', { method: 'POST',
    headers: { 'Idempotency-Key': crypto.randomUUID() }, body: {
      name: 'Test consultation', email: 'sample@example.invalid', preferredLanguage: 'ja', consultationType: 'individual',
      topic: 'Local stage 5 translation smoke', consent: { privacy: true, privacyVersion: consultationConfig.privacyVersion },
      turnstileToken: 'consultation:' + crypto.randomUUID(),
    } });
  assert.equal(intake.status, 201);
  assert.match(intake.body.receiptNumber, /^C-/u);
  assert.equal((await ask('zxqvxy unknown subject')).body.reason, 'NO_APPROVED_SOURCE');
  assert.equal((await ask('My team is quiet. How can listening help?', 'en', { useAi: false })).body.reason, 'APPROVED_KNOWLEDGE');
  assert.equal((await ask('What next?', 'en', {
    useAi: false, history: ['My team is quiet. How can listening help?'],
  })).body.reason, 'APPROVED_KNOWLEDGE');
  assert.equal((await ask('How do I improve my team?', 'xx')).status, 400);
  assert.equal((await ask('a'.repeat(1001))).status, 400);
  assert.equal((await fetch(server.origin + '/api/guide/ask', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://other.example' },
    body: '{"question":"test"}' })).status, 403);

  const memberCsrf = await signIn(adminCall, 'operator');
  const admin = await adminCall('/api/admin/session', { method: 'POST', body: { code: DEMO_CODE }, csrf: memberCsrf });
  assert.equal(admin.status, 200);
  const csrf = admin.body.csrfToken;
  const write = (path, body, method = 'POST') => adminCall(path, { method, csrf, body });
  const root = '/api/admin/knowledge';
  const draft = {
    title: 'Fixture alpha leadership', body: 'Example approved material for listening to leadership concerns in a group.',
    locale: 'en', sourceUrl: 'https://example.com/', sourceLocator: 'Example source · §1', publisher: 'Sample publisher',
    sourceType: 'paper', keywords: 'alphacard,leadership',
  };
  assert.equal((await publicCall(root)).status, 401);
  assert.equal((await adminCall(root, { method: 'POST', body: draft, csrf: memberCsrf })).status, 403);
  assert.equal((await write(root, { ...draft, sourceUrl: 'https://localhost/secret' })).status, 400);
  const created = await write(root, draft);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.id;
  const doc = root + '/' + id;
  assert.equal((await ask('alphacard', 'en')).body.reason, 'NO_APPROVED_SOURCE');
  assert.equal((await write(doc + '/approve', { version: 1, rightsCleared: true, approvalReference: 'Test approval' })).status, 409);
  assert.equal((await write(doc + '/submit', { version: 1 })).status, 200);
  assert.equal((await write(doc + '/approve', { version: 2, approvalReference: 'Test approval' })).status, 400);
  const approved = await write(doc + '/approve', { version: 2, rightsCleared: true, approvalReference: 'Test approval' });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const approvedSearch = await publicCall('/api/knowledge/search', { method: 'POST', body: { question: 'alphacard', locale: 'en' } });
  assert.equal(approvedSearch.body.items[0].id, id);
  assert.equal(approvedSearch.body.items[0].sourceLocator, draft.sourceLocator);

  const translation = await write(root, { originalId: id, locale: 'ja', title: '承認済み資料', body: 'チームの意見を聴く場合の承認資料です。', keywords: 'alphacard' });
  assert.equal(translation.status, 201, JSON.stringify(translation.body));
  const tx = root + '/' + translation.body.id;
  assert.equal((await write(tx + '/submit', { version: 1 })).status, 200);
  assert.equal((await write(tx + '/approve', { version: 2, rightsCleared: true, approvalReference: 'Test translation' })).status, 200);
  const translatedSearch = await publicCall('/api/knowledge/search', { method: 'POST', body: { question: 'alphacard', locale: 'ja' } });
  assert.equal(translatedSearch.body.items.length, 1, 'do not count one source twice');
  assert.equal(translatedSearch.body.items[0].locale, 'ja');
  assert.equal(translatedSearch.body.items[0].contentId, id);
  const edited = await write(doc, { version: 3, body: 'A new draft instead of the previous approved material.' }, 'PATCH');
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal((await adminCall(tx)).body.item.status, 'review');
  assert.equal((await ask('alphacard', 'ja')).body.reason, 'NO_APPROVED_SOURCE');

  const validRoute = '/api/admin/guide/routes/consultation/en';
  const route = { version: 1, path: '/en/consultation/', label: 'Request a consultation', description: 'Speak with the team', isActive: true };
  assert.equal((await write(validRoute, { ...route, path: '/en/not-a-page/' }, 'PUT')).body.error, 'PUBLIC_PAGE_NOT_VERIFIED');
  assert.equal((await write(validRoute, { ...route, path: '/en/%2fadmin' }, 'PUT')).status, 400);
  assert.equal((await write(validRoute, route, 'PUT')).status, 200);
  assert.equal((await write(validRoute, { ...route, version: 2, isActive: false }, 'PUT')).status, 200);
  assert.deepEqual((await ask('Where can I book a consultation?', 'en')).body.links, []);
  assert.equal((await write(validRoute, { ...route, version: 3 }, 'PUT')).status, 200);

  let release;
  const waitForRelease = new Promise(resolve => { release = resolve; });
  generate = async envelope => { await waitForRelease; return demoGuideResponse(envelope); };
  let transcript;
  try {
    const response = await publicCall('/api/guide/ask', { method: 'POST', raw: true, body: {
      question: 'My team is quiet. Can listening help? Email private@example.invalid or 010-1234-5678.',
      locale: 'en', history: ['An earlier team question.'], stream: true,
    } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/event-stream/u);
    const reader = response.body.getReader();
    const readerFirst = await reader.read();
    const first = new TextDecoder().decode(readerFirst.value);
    assert.match(first, /event: status/u, 'stream progress precedes provider completion');
    release();
    const rest = await new Response(new ReadableStream({
      async pull(controller) {
        const part = await reader.read();
        if (part.done) controller.close();
        else controller.enqueue(part.value);
      },
    })).text();
    transcript = first + rest;
  } finally { release(); }
  assert.match(transcript, /"mode":"model"/u);
  assert.ok((transcript.match(/event: delta/g) ?? []).length >= 2);
  assert.match(transcript, /event: done/u);
  assert.equal(calls.length, 1);
  const sent = calls[0].input.messages[1].content;
  assert.ok(!sent.includes('private@example.invalid') && !sent.includes('010-1234-5678'));
  assert.ok(!sent.includes('A new draft') && !sent.includes('Test approval'));

  generate = () => ({ response: '{"paragraphs":["A fabricated claim."],"citations":[{"id":"C99","quote":"An invented passage"}]}' });
  const invalidCitations = await ask('My team is quiet. How can listening help?', 'en');
  assert.equal(invalidCitations.body.reason, 'AI_UNVERIFIED');
  assert.ok(!JSON.stringify(invalidCitations.body).includes('fabricated'));
  const limited = await ask('My team is quiet. How can listening help?', 'en');
  assert.equal(limited.body.reason, 'AI_LIMIT');
  assert.ok(limited.body.links.some(link => link.key === 'faq'));
  assert.equal(calls.length, 2, '2 per visitor per minute');
  const usage = (await adminCall('/api/admin/guide/usage')).body;
  assert.equal(usage.requests, 2);
  assert.equal(usage.failed, 1);
  assert.ok(usage.reservedNeurons > 0 && usage.measuredRequests === 1);
  assert.ok(!Object.hasOwn(usage, 'visitorKey'));
  assert.equal((await ask('Where can I book a consultation?', 'en')).body.mode, 'navigation');
  console.log('PASS: stage 5 locale pages, approved source workflow, translation invalidation, verified links, early SSE status, citations, privacy, limits and FAQ');
} finally {
  await server.close();
}

const unavailable = await startDemoServer({ port: 0, guide: { smoke: true, generate: () => new Response(null, { status: 503 }) } });
try {
  const call = client(unavailable.origin);
  const fallback = await call('/api/guide/ask', { method: 'POST',
    body: { question: 'My team is quiet. How can listening help?', locale: 'en' } });
  assert.equal(fallback.body.reason, 'AI_UNAVAILABLE');
  assert.equal(fallback.body.mode, 'faq');
  assert.ok(fallback.body.links.some(link => link.key === 'faq'));
  assert.ok(fallback.body.sources.length > 0);
  console.log('PASS: provider failure keeps approved material and FAQ available');
} finally {
  await unavailable.close();
}

const exhausted = await startDemoServer({ port: 0, guide: { smoke: true,
  budget: 1, generate() { throw new Error('A call must not start without budget'); },
} });
try {
  const call = client(exhausted.origin);
  const result = await call('/api/guide/ask', { method: 'POST',
    body: { question: 'My team is quiet. How can listening help?', locale: 'en' } });
  assert.equal(result.body.reason, 'AI_LIMIT');
  assert.ok(result.body.sources.length > 0);
  console.log('PASS: daily Neuron budget stops inference before provider invocation');
} finally {
  await exhausted.close();
}

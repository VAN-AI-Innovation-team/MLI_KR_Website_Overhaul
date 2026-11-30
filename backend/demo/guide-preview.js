import { copy, previewPath, previewPrefixes } from './guide-copy.js';

const page = document.body.dataset.previewPage;
const state = { locale: document.documentElement.lang, controller: null, history: [], lastQuestion: '', intakeKey: null };
const $ = id => document.getElementById(id);
const words = () => copy[state.locale];
const boardType = { community: 'community', notices: 'notice', press: 'press' }[page];

function element(tag, value, css) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (css) node.className = css;
  return node;
}

function feedback(text = '', error = false) {
  const node = $('guide-feedback');
  node.textContent = text;
  node.classList.toggle('error', error);
  node.hidden = !text;
}

function link(label, destination, source = false) {
  let url;
  try { url = new URL(destination, location.origin); } catch { return element('span', label); }
  const safe = source ? url.protocol === 'https:' && !url.username && !url.password : url.origin === location.origin;
  if (!safe) return element('span', label);
  const anchor = element('a', label);
  anchor.href = url.href;
  if (source) anchor.rel = 'noopener noreferrer';
  return anchor;
}

async function json(path, options = {}) {
  const { body, headers, ...settings } = options;
  const response = await fetch(path, {
    ...settings,
    headers: { ...headers, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Request failed');
  return response.json();
}

function sourceItem(source) {
  const card = element('div', undefined, 'entry');
  const title = element('h3');
  title.append(link(source.title, source.sourceUrl, true));
  if (source.locale) title.lang = source.locale;
  const quote = element('blockquote', source.quote);
  if (source.locale) quote.lang = source.locale;
  card.append(title, quote, element('p', `${source.publisher} · ${source.sourceLocator} · ${source.locale}`, 'muted'));
  return card;
}

async function consumeEvents(response, handle) {
  if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) throw new Error('Invalid stream');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let completed = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let boundary;
      while ((boundary = buffer.indexOf('\n\n')) !== -1) {
        const packet = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const type = packet.match(/^event: ([a-z]+)$/m)?.[1];
        const data = packet.match(/^data: (.+)$/m)?.[1];
        if (!type || !data) continue;
        if (type === 'error') throw new Error('Guide error');
        if (type === 'done') completed = true;
        handle(type, JSON.parse(data));
      }
      if (done) break;
    }
    if (!completed) throw new Error('Incomplete stream');
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function ask(question, retry = false) {
  if (!question || state.controller) return;
  const controller = new AbortController();
  state.controller = controller;
  state.lastQuestion = question;
  $('guide-send').disabled = true;
  $('guide-stop').hidden = false;
  $('guide-retry').hidden = true;
  $('guide-clear').hidden = true;
  feedback();
  if (!retry) $('question').value = '';
  const article = element('article', undefined, 'result');
  const answer = element('div');
  const details = element('div');
  const waiting = element('p', words().working, 'muted');
  article.append(element('p', question, 'prompt'), waiting, answer, details);
  $('conversation').append(article);
  while ($('conversation').children.length > 12) $('conversation').firstElementChild.remove();
  try {
    const response = await fetch('/api/guide/ask', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
      body: JSON.stringify({ question, locale: state.locale, stream: true, useAi: !$('search-only').checked, history: state.history }),
    });
    await consumeEvents(response, (type, data) => {
      if (type === 'meta') {
        waiting.remove();
        answer.lang = data.locale;
        article.dataset.mode = data.mode;
        const label = { model: words().model, navigation: words().navigation, faq: words().fallback }[data.mode];
        if (label) answer.append(element('h3', label));
        if (data.reason === 'AI_LIMIT') answer.append(element('p', words().limit, 'muted'));
        if (data.sources.length) details.append(element('h3', words().sources), ...data.sources.map(sourceItem));
        if (data.links.length) {
          const links = element('div', undefined, 'links');
          links.append(...data.links.map(item => link(item.label, item.path)));
          details.append(element('h3', words().links), links);
        }
      }
      if (type === 'delta') answer.append(element('p', data.text));
    });
    state.history.push(Array.from(question).slice(0, 200).join(''));
    state.history = state.history.slice(-2);
  } catch {
    waiting.remove();
    feedback(controller.signal.aborted ? words().stopped : words().failure, !controller.signal.aborted);
    $('guide-retry').hidden = false;
  } finally {
    state.controller = null;
    $('guide-stop').hidden = true;
    $('guide-send').disabled = false;
    $('guide-clear').hidden = false;
  }
}

function renderSuggestions() {
  const buttons = words().prompts.map(question => {
    const button = element('button', question);
    button.type = 'button';
    button.addEventListener('click', () => {
      $('question').value = question;
      $('question').focus();
    });
    return button;
  });
  $('suggestions').replaceChildren(...buttons);
  $('question').placeholder = words().placeholder;
}

function renderFaq() {
  const nodes = words().faq.map(([question, answer]) => {
    const article = element('article', undefined, 'entry');
    article.append(element('h2', question), element('p', answer));
    return article;
  });
  $('guide-faq').replaceChildren(...nodes);
}

async function renderData() {
  const host = $('guide-content');
  if (!host) return;
  const locale = state.locale;
  host.setAttribute('aria-busy', 'true');
  try {
    if (page === 'theory') {
      const { items } = await json('/api/knowledge?locale=' + encodeURIComponent(locale));
      if (locale !== state.locale) return;
      host.replaceChildren(...(items.length ? items.map(sourceItem) : [element('p', words().empty)]));
      return;
    }
    const postId = new URL(location.href).searchParams.get('post');
    const articleView = postId && /^[0-9a-f-]{36}$/i.test(postId);
    const result = articleView ? await json('/api/posts/' + postId + '?locale=' + encodeURIComponent(locale))
      : await json('/api/posts?' + new URLSearchParams({ locale, boardType }));
    if (locale !== state.locale) return;
    const articles = (result.item ? [result.item] : result.items).map(item => {
      const entry = element('article', undefined, 'entry');
      const title = element('h2');
      title.lang = item.locale;
      title.append(articleView ? item.title : link(item.title, previewPath(locale, page) + '?post=' + encodeURIComponent(item.id)));
      const body = element('p', articleView ? item.body : item.summary);
      body.lang = item.locale;
      entry.append(title, body);
      if (item.isFallback) {
        entry.append(link(words().original, previewPath(item.locale, page) + '?post=' + encodeURIComponent(item.id)));
      } else if (articleView) {
        document.title = item.metaTitle + ' | MLI Korea';
        document.querySelector('meta[name=description]').content = item.metaDescription;
      }
      return entry;
    });
    host.replaceChildren(...(articles.length ? articles : [element('p', words().empty)]));
  } catch {
    if (locale === state.locale) host.replaceChildren(element('p', words().failure));
  } finally {
    if (locale === state.locale) host.setAttribute('aria-busy', 'false');
  }
}

async function submitIntake(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.checkValidity() || !form.elements.name.value.trim() || !form.elements.message.value.trim()) {
    feedback(words().invalid, true);
    form.querySelector(':invalid')?.focus();
    return;
  }
  const submit = event.submitter ?? form.querySelector('[type=submit]');
  if (submit.disabled) return;
  submit.disabled = true;
  const values = new FormData(form);
  const locale = state.locale;
  const key = state.intakeKey ??= crypto.randomUUID();
  feedback();
  try {
    const [, config] = await Promise.all([json('/demo/config'), json('/api/intake/config')]);
    const consultation = page === 'consultation';
    const body = {
      name: values.get('name'), email: values.get('email'), preferredLanguage: locale,
      consent: { privacy: true, privacyVersion: config.privacyVersion },
      turnstileToken: (consultation ? 'consultation:' : 'inquiry:') + crypto.randomUUID(),
      ...(consultation ? { consultationType: 'individual', topic: values.get('message') }
        : { inquiryType: 'general', message: values.get('message') }),
    };
    const result = await json(consultation ? '/api/consultations' : '/api/inquiries', {
      method: 'POST', headers: { 'Idempotency-Key': key }, body,
    });
    feedback(words().receipt + ' · ' + result.receiptNumber);
    if (state.intakeKey === key) {
      form.reset();
      state.intakeKey = null;
    }
  } catch {
    feedback(words().intakeError, true);
  } finally {
    submit.disabled = false;
  }
}

function applyLocale(locale) {
  state.locale = locale;
  const ui = words();
  document.documentElement.lang = locale;
  document.title = ui.pages[page] + ' | MLI Korea';
  document.querySelector('meta[name=description]').content = ui.lead;
  document.querySelector('link[rel=canonical]').href = previewPath(locale, page);
  $('page-title').textContent = page === 'guide' ? ui.heading : ui.pages[page];
  document.querySelector('[data-brand]').href = previewPath(locale);
  for (const node of document.querySelectorAll('[data-copy]')) node.textContent = ui[node.dataset.copy];
  for (const node of document.querySelectorAll('[data-page-link]')) {
    node.textContent = ui.pages[node.dataset.pageLink];
    node.href = previewPath(locale, node.dataset.pageLink);
  }
  for (const node of document.querySelectorAll('[data-locale]')) {
    if (node.dataset.locale === locale) node.setAttribute('aria-current', 'page');
    else node.removeAttribute('aria-current');
  }
  if (page === 'guide') renderSuggestions();
  if (page === 'faq') renderFaq();
  renderData();
}

for (const node of document.querySelectorAll('[data-locale]')) {
  node.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || state.controller) return;
    event.preventDefault();
    const locale = node.dataset.locale;
    if (locale === state.locale) return;
    const url = previewPath(locale, page) + location.search;
    window.history.pushState(null, '', url);
    state.intakeKey = null;
    applyLocale(locale);
  });
}
window.addEventListener('popstate', () => {
  const prefix = location.pathname.split('/')[1];
  const locale = Object.keys(previewPrefixes).find(key => previewPrefixes[key] === prefix) ?? 'ko';
  state.intakeKey = null;
  applyLocale(locale);
});
if (page === 'guide') {
  $('guide-form').addEventListener('submit', event => {
    event.preventDefault();
    ask($('question').value.trim());
  });
  $('guide-stop').addEventListener('click', () => state.controller?.abort());
  $('guide-retry').addEventListener('click', () => ask(state.lastQuestion, true));
  $('guide-clear').addEventListener('click', () => {
    $('conversation').replaceChildren();
    state.history = [];
    state.lastQuestion = '';
    $('guide-clear').hidden = true;
    $('guide-retry').hidden = true;
    feedback();
  });
}
$('guide-intake')?.addEventListener('submit', submitIntake);
$('guide-intake')?.addEventListener('input', () => { state.intakeKey = null; });
applyLocale(state.locale);

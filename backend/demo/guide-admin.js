import { copy, languageNames, previewPath, previewPaths } from './guide-copy.js';

const $ = id => document.getElementById(id);
const form = $('admin-card-form');
const routeForm = $('admin-route-form');
const state = { admin: null, item: null, cards: [], route: null };
const statuses = { draft: '초안', review: '검수 대기', approved: '승인', archived: '철회' };
const errors = {
  VERSION_CONFLICT: '자료가 변경됐어요. 다시 열어 최신 버전을 확인해 주세요.',
  PUBLIC_PAGE_NOT_VERIFIED: '해당 주소에서 공개 페이지를 열 수 없어요. 경로를 다시 확인해 주세요.',
  ROUTE_PATH_EXISTS: '다른 메뉴가 이미 사용 중인 경로예요.',
  TRANSLATION_EXISTS: '원본에 이 언어 번역이 이미 있어요.',
  TRANSLATION_OUTDATED: '원본이 변경됐어요. 번역 초안을 최신 원본 기준으로 저장해 주세요.',
  APPROVED_ORIGINAL_REQUIRED: '먼저 승인 상태인 원본을 선택해 주세요.',
  RIGHTS_CONFIRMATION_REQUIRED: '발행 전 자료의 사용 권리를 확인해 주세요.',
};

function message(value, error = false) {
  const node = $('admin-feedback');
  node.textContent = value;
  node.hidden = false;
  node.classList.toggle('error', error);
}

async function request(path, method = 'GET', body, csrf) {
  const headers = {};
  if (csrf) headers['X-CSRF-Token'] = csrf;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' });
  const result = await response.json();
  if (!response.ok) throw new Error(errors[result.error] ?? '요청을 처리하지 못했어요. 입력이나 운영자 세션을 확인해 주세요.');
  return result;
}

async function run(button, action) {
  if (button.disabled) return;
  button.disabled = true;
  try { await action(); }
  catch (error) { message(error.message, true); }
  finally { button.disabled = false; }
}

function input(name) {
  return form.elements.namedItem(name);
}

function updateSourceFields() {
  const hasOriginal = Boolean(input('originalId').value);
  $('admin-source').hidden = hasOriginal;
  $('admin-source').disabled = hasOriginal;
}

function updateEditor(item = null) {
  state.item = item;
  form.reset();
  input('locale').disabled = Boolean(item);
  input('originalId').disabled = Boolean(item);
  const originalOptions = state.cards.filter(entry => !entry.originalId && entry.status === 'approved')
    .map(entry => new Option(entry.title + ' · ' + entry.locale, entry.id));
  if (item?.originalId && !originalOptions.some(option => option.value === item.originalId)) {
    originalOptions.push(new Option('현재 연결된 원본', item.originalId));
  }
  input('originalId').replaceChildren(new Option('이 자료가 원본입니다', ''), ...originalOptions);
  if (item) {
    for (const key of ['title', 'locale', 'originalId', 'sourceUrl', 'publisher', 'sourceLocator', 'sourceType', 'body', 'allowedClaims', 'keywords']) {
      input(key).value = item[key] ?? '';
    }
    input('validUntil').value = item.validUntil ? new Date(item.validUntil * 1000).toISOString().slice(0, 16) : '';
  }
  updateSourceFields();
  $('approve-card').reset();
  $('approve-card').hidden = item?.status !== 'review';
  $('submit-card').hidden = item?.status !== 'draft';
  $('withdraw-card').hidden = !item || item.status === 'archived';
}

async function selectCard(id) {
  const result = await request('/api/admin/knowledge/' + id);
  updateEditor(result.item);
}

async function refresh(id = state.item?.id) {
  const [documents, usage] = await Promise.all([request('/api/admin/knowledge?limit=100'), request('/api/admin/guide/usage')]);
  state.cards = documents.items;
  $('admin-usage').textContent = usage.enabled
    ? `오늘 모델 요청 ${usage.requests}건 · 예약 사용량 ${usage.reservedNeurons}/${usage.budgetNeurons} Neurons`
    : '지금은 승인 자료 검색을 사용할 수 있어요.';
  const buttons = state.cards.map(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = item.title + ' · ' + item.locale + ' · ' + statuses[item.status];
    button.addEventListener('click', () => run(button, () => selectCard(item.id)));
    return button;
  });
  $('admin-cards').replaceChildren(...buttons);
  if (id) await selectCard(id);
  else updateEditor();
}

async function enter() {
  const config = await request('/demo/config');
  const challenge = await request('/api/auth/challenge', 'POST');
  const credential = await request('/demo/credential', 'POST', { account: 'operator', nonce: challenge.nonce });
  const member = await request('/api/auth/google', 'POST', { credential: credential.credential, csrfToken: challenge.csrfToken });
  state.admin = await request('/api/admin/session', 'POST', { code: config.demoAdminCode }, member.csrfToken);
  $('admin-workspace').hidden = false;
  $('admin-enter').hidden = true;
  await Promise.all([refresh(), loadRoute()]);
  message('테스트 운영자로 입장했어요.');
}

function saved(result, text) {
  message(result.publication?.synchronized === false ? text + ' 공개 반영은 대기 중이에요.' : text);
}

async function transition(action, extra = {}) {
  const { id, version } = state.item;
  const result = await request('/api/admin/knowledge/' + id + '/' + action, 'POST', { version, ...extra }, state.admin.csrfToken);
  await refresh(id);
  saved(result, { submit: '검수를 요청했어요.', approve: '자료를 승인했어요.', withdraw: '공개를 철회했어요.' }[action]);
}

async function loadRoute() {
  const { locale, key } = routeForm.elements;
  const data = await request('/api/admin/guide/routes?locale=' + encodeURIComponent(locale.value));
  const route = data.items.find(entry => entry.key === key.value);
  state.route = route ?? null;
  routeForm.elements.path.value = route?.path ?? previewPath(locale.value, key.value);
  routeForm.elements.label.value = route?.label ?? copy[locale.value].pages[key.value];
  routeForm.elements.description.value = route?.description ?? '';
  routeForm.elements.aliases.value = route?.aliases ?? '';
  routeForm.elements.isActive.checked = Boolean(route?.isActive);
}

for (const select of [input('locale'), routeForm.elements.locale]) {
  select.replaceChildren(...Object.entries(languageNames).map(([key, label]) => new Option(label, key)));
}
routeForm.elements.key.replaceChildren(...Object.keys(previewPaths).map(key => new Option(copy.ko.pages[key], key)));
$('admin-enter').addEventListener('click', event => run(event.currentTarget, enter));
$('new-card').addEventListener('click', () => { updateEditor(); input('title').focus(); });
input('originalId').addEventListener('change', updateSourceFields);
form.addEventListener('submit', event => {
  event.preventDefault();
  run(event.submitter ?? form.querySelector('[type=submit]'), async () => {
    const current = state.item;
    const originalId = input('originalId').value;
    const date = input('validUntil').value;
    const body = {
      title: input('title').value, body: input('body').value, allowedClaims: input('allowedClaims').value,
      keywords: input('keywords').value, validUntil: date ? Date.parse(date + 'Z') / 1000 : null,
    };
    if (!originalId) for (const key of ['sourceUrl', 'sourceType', 'sourceLocator', 'publisher']) body[key] = input(key).value;
    if (current) body.version = current.version;
    else {
      body.locale = input('locale').value;
      if (originalId) body.originalId = originalId;
    }
    const path = '/api/admin/knowledge' + (current ? '/' + current.id : '');
    const result = await request(path, current ? 'PATCH' : 'POST', body, state.admin.csrfToken);
    await refresh(result.id);
    saved(result, '초안을 저장했어요.');
  });
});
$('submit-card').addEventListener('click', event => run(event.currentTarget, () => transition('submit')));
$('withdraw-card').addEventListener('click', event => run(event.currentTarget, () => transition('withdraw')));
$('approve-card').addEventListener('submit', event => {
  event.preventDefault();
  const approval = event.currentTarget;
  const record = approval.elements.approvalReference.value;
  const cleared = approval.elements.rightsCleared.checked;
  run(event.submitter ?? approval.querySelector('[type=submit]'), () => transition('approve', { approvalReference: record, rightsCleared: cleared }));
});
$('retry-index').addEventListener('click', event => run(event.currentTarget, async () => {
  const result = await request('/api/admin/publications/retry', 'POST', { limit: 20 }, state.admin.csrfToken);
  message(result.synchronized ? '공개 반영을 완료했어요.' : `대기 중인 작업이 ${result.pending}건 있어요.`);
}));
for (const select of [routeForm.elements.key, routeForm.elements.locale]) {
  select.addEventListener('change', event => run(event.currentTarget, loadRoute));
}
routeForm.addEventListener('submit', event => {
  event.preventDefault();
  run(event.submitter ?? routeForm.querySelector('[type=submit]'), async () => {
    const { key, locale, path, label, description, aliases, isActive } = routeForm.elements;
    await request('/api/admin/guide/routes/' + key.value + '/' + locale.value, 'PUT', {
      version: state.route?.version ?? 0, path: path.value, label: label.value, description: description.value,
      aliases: aliases.value, isActive: isActive.checked,
    }, state.admin.csrfToken);
    await loadRoute();
    message('공개 경로를 저장했어요.');
  });
});

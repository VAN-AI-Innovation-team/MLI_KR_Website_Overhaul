const $ = id => document.getElementById(id);
const boardPages = new Map([['community', '/community/'], ['notice', '/notices/'], ['press', '/press/']]);
const websiteBoard = [...boardPages].find(([, path]) => location.pathname.replace(/\/?$/, '/') === path)?.[0];
const state = { demo: null, member: null, admin: null, board: '', q: '', locale: 'ko', offset: 0, history: [], next: null,
  mineOffset: 0, commentsOffset: 0, adminOffset: 0, reportsOffset: 0, jobsOffset: 0, auditOffset: 0, adminCommentsOffset: 0,
  selected: null, reviewLocale: 'ko', reader: null, commentOffset: null, editing: null, report: null, pane: 'editorial', stage: 4 };
const names = { community: '이야기', notice: '공지', press: '보도자료', insight: '인사이트', research: '연구', page: '안내', coverage: '언론 보도',
  draft: '초안', review: '검수 대기', published: '공개', hidden: '숨김', deleted: '삭제', archived: '보관', approved: '승인',
  new: '새 신고', reviewing: '확인 중', resolved: '처리 완료', dismissed: '기각', pending: '대기', failed: '반영 실패', done: '반영 완료', processing: '처리 중' };
const errors = { SESSION_REQUIRED: '로그인 후 이용해 주세요.', SESSION_EXPIRED: '로그인 시간이 만료됐습니다. 다시 입장해 주세요.',
  ADMIN_FORBIDDEN: '이 작업을 수행할 운영자 권한이 없습니다.', VERSION_CONFLICT: '다른 변경 사항이 있습니다. 새로고침한 뒤 다시 시도해 주세요.',
  POST_NOT_FOUND: '현재 공개되지 않았거나 찾을 수 없는 글입니다.', COMMENT_NOT_FOUND: '현재 확인할 수 없는 댓글입니다.',
  COMMENTS_CLOSED: '댓글을 받지 않는 글입니다.', POST_LOCKED: '숨김·삭제·보관 상태에서는 글을 수정할 수 없습니다.', COMMENT_LOCKED: '현재 상태에서는 댓글을 수정할 수 없습니다.',
  APPROVAL_REQUIRED: '원문을 먼저 검수하고 승인해 주세요.', REVIEW_REQUIRED: '검수 대기 상태에서 발행할 수 있습니다.',
  TOO_MANY_ATTEMPTS: '요청이 많습니다. 잠시 후 다시 시도해 주세요.', REPORT_ALREADY_EXISTS: '이미 신고한 내용입니다.',
  INVALID_STATUS_TRANSITION: '현재 상태에서 진행할 수 없는 작업입니다.', INVALID_INPUT: '입력 내용과 길이를 확인해 주세요.',
  BODY_TOO_LARGE: '입력 가능한 글의 길이를 초과했습니다.', POST_CHANGED: '게시글이 변경됐습니다. 다시 열어 주세요.' };
function el(tag, text, className) { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; }
function empty(node, text) { node.replaceChildren(el('p', text, 'empty')); }
function badge(value) { const n = el('span', names[value] ?? value, 'badge'); n.dataset.status = value; return n; }
function when(value) { return value ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value * 1000)) : ''; }
function can(permission) { return state.admin?.permissions.includes(permission) ?? false; }
function message(text, error = false) {
  $('notice').textContent = text; $('notice').classList.toggle('error', error); $('notice').hidden = false;
  const dialog = document.querySelector('dialog[open]');
  if (dialog) { let n = dialog.querySelector('.dialog-message'); if (!n) { n = el('p', '', 'dialog-message'); n.setAttribute('role', 'status'); dialog.prepend(n); } n.textContent = text; n.classList.toggle('error', error); }
  clearTimeout(state.timer); state.timer = setTimeout(() => { $('notice').hidden = true; }, 6500);
}
async function api(path, { method = 'GET', body, csrf, key } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (csrf) headers['X-CSRF-Token'] = csrf;
  if (key) headers['Idempotency-Key'] = key;
  let response;
  try { response = await fetch(path, { method, headers, credentials: 'same-origin', cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error('서버에 연결하지 못했습니다. 실행 상태를 확인해 주세요.'); }
  const data = await response.json();
  if (!response.ok) { const error = new Error(errors[data.error] ?? `요청을 처리하지 못했습니다. (${data.error ?? response.status})`); error.code = data.error; error.status = response.status; throw error; }
  return data;
}
async function run(button, action) {
  if (button?.disabled) return;
  if (button) button.disabled = true;
  try { await action(); }
  catch (error) { message(error.message, true); if (error.code === 'VERSION_CONFLICT') { await loadAdmin().catch(() => {}); if (state.selected) await selectPost(state.selected.id).catch(() => {}); } }
  finally { if (button) button.disabled = false; }
}
function button(label, action, kind = 'secondary', confirm = false) {
  const n = el('button', label, kind); n.type = 'button';
  n.addEventListener('click', () => { if (confirm && n.dataset.confirm !== 'yes') { n.dataset.confirm = 'yes'; n.textContent = '정말 삭제하기'; setTimeout(() => { n.dataset.confirm = ''; n.textContent = label; }, 5000); return; } run(n, action); });
  return n;
}
function feedback(result, text) {
  if (result.publication && !result.publication.synchronized) message('변경을 저장했습니다. 공개 화면 반영은 대기 중입니다. 발행 상태에서 다시 처리해 주세요.');
  else message(text);
}
function closeDialog(id) { $(id).close(); $(id).querySelector('.dialog-message')?.remove(); }
function route() {
  const view = ['community', 'mine', 'admin'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'community';
  for (const v of ['community', 'mine', 'admin']) $(`${v}-view`).hidden = v !== view;
  document.querySelectorAll('[data-view]').forEach(n => { const active = n.dataset.view === view; n.classList.toggle('active', active); if (active) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current'); });
}
function renderAccount() {
  $('account-label').textContent = state.admin ? `${state.member.user.nickname} · 운영자` : state.member?.user.nickname ?? '방문자';
  $('logout').hidden = !state.member;
  $('member-login').classList.toggle('selected', Boolean(state.member && !state.admin));
  $('operator-login').classList.toggle('selected', Boolean(state.admin));
  $('mine-gate').hidden = Boolean(state.member); $('mine-workspace').hidden = !state.member;
  const authorized = can('content:write') || can('moderation:write');
  $('admin-gate').hidden = authorized; $('admin-workspace').hidden = !authorized;
  $('official-write').hidden = !can('content:write');
  document.querySelector('[data-pane=reports]').hidden = !can('moderation:write');
  document.querySelector('[data-pane=audit]').hidden = !can('audit:read');
  if ((state.pane === 'reports' && !can('moderation:write')) || (state.pane === 'audit' && !can('audit:read'))) state.pane = 'editorial';
  showPane(state.pane);
}
async function session() {
  state.member = await api('/api/me').catch(error => { if (![401, 403].includes(error.status)) throw error; return null; });
  state.admin = state.member ? await api('/api/admin/session').catch(error => { if (![401, 403, 503].includes(error.status)) throw error; return null; }) : null;
  renderAccount();
}
async function login(account) {
  if (!state.demo) { location.href = '/'; return; }
  if (state.member) await api('/api/auth/logout', { method: 'POST', csrf: state.member.csrfToken }).catch(() => {});
  state.member = null; state.admin = null; state.selected = null; $('review-content').hidden = true; $('review-empty').hidden = false;
  const challenge = await api('/api/auth/challenge', { method: 'POST' });
  const credential = await api('/demo/credential', { method: 'POST', body: { account, nonce: challenge.nonce } });
  state.member = await api('/api/auth/google', { method: 'POST', body: { credential: credential.credential, csrfToken: challenge.csrfToken } });
  if (account === 'operator') state.admin = await api('/api/admin/session', { method: 'POST', csrf: state.member.csrfToken, body: { code: state.demo.demoAdminCode } });
  renderAccount(); await refresh(); message(account === 'operator' ? '테스트 운영자로 입장했습니다.' : '테스트 회원으로 입장했습니다.');
}
async function loadPosts() {
  const params = new URLSearchParams({ locale: state.locale, limit: '8', offset: String(state.offset) });
  if (state.board) params.set('boardType', state.board); if (state.q) params.set('q', state.q);
  const data = await api(`/api/posts?${params}`); state.next = data.nextOffset;
  $('post-list').replaceChildren();
  for (const item of data.items) {
    const row = el('button', undefined, 'post-row'); row.type = 'button'; row.append(badge(item.boardType));
    if (item.isPinned) row.append(el('span', ' · 상단 고정', 'small muted'));
    row.append(el('h2', item.title, 'post-title'));
    if (item.summary) row.append(el('p', item.summary, 'post-summary'));
    const meta = el('div', undefined, 'post-meta'); meta.append(el('span', item.authorDisplayName), el('span', when(item.publishedAt))); row.append(meta);
    row.addEventListener('click', () => run(null, () => openPost(item.id))); $('post-list').append(row);
  }
  if (!data.items.length) empty($('post-list'), state.q ? '검색된 이야기가 없습니다.' : '공개된 이야기가 없습니다. 첫 번째 이야기를 준비해 보세요.');
  $('board-previous').disabled = !state.history.length; $('board-next').disabled = data.nextOffset === null;
  $('page-label').textContent = `${state.history.length + 1} 페이지`;
  $('board-caption').textContent = state.q ? `“${state.q}” 검색 결과` : state.board ? `${names[state.board]} 모아보기` : '함께 나누는 이야기';
}
async function loadMine() {
  if (!state.member) { $('my-posts').replaceChildren(); $('my-comments').replaceChildren(); return; }
  const [posts, comments] = await Promise.all([api(`/api/me/posts?limit=8&offset=${state.mineOffset}`), api(`/api/me/comments?limit=8&offset=${state.commentsOffset}`)]);
  $('my-posts').replaceChildren();
  for (const p of posts.items) {
    const row = el('article', undefined, 'activity-row'); row.append(badge(p.status), el('h3', p.title ?? '삭제된 게시글', 'activity-title'), el('p', `${names[p.board_type]} · ${when(p.updated_at)}`, 'small muted'));
    if (p.moderation_reason) row.append(el('p', `운영 안내: ${p.moderation_reason}`, 'small muted'));
    const actions = el('div', undefined, 'button-row');
    if (p.status === 'published') actions.append(button('공개 글 보기', () => openPost(p.id)));
    if (['draft', 'review', 'published'].includes(p.status) && (p.board_type === 'community' || can('content:write')))
      actions.append(button('수정하기', () => editPost(p.id, p.board_type !== 'community')));
    if (p.status !== 'deleted' && p.board_type === 'community') actions.append(button('삭제', async () => {
      const result = await api(`/api/posts/${p.id}`, { method: 'DELETE', csrf: state.member.csrfToken, body: { version: p.version } });
      await refresh(); feedback(result, '게시글을 삭제했습니다.');
    }, 'danger', true));
    row.append(actions); $('my-posts').append(row);
  }
  if (!posts.items.length) empty($('my-posts'), '아직 작성한 이야기가 없습니다.');
  $('mine-previous').disabled = state.mineOffset === 0; $('mine-next').disabled = posts.nextOffset === null;
  $('my-comments').replaceChildren();
  for (const c of comments.items) {
    const row = el('article', undefined, 'comment-row'); row.append(badge(c.status), el('p', c.body ?? '삭제된 댓글'), el('span', when(c.updated_at), 'small muted'));
    const actions = el('div', undefined, 'button-row');
    if (c.post_visibility === 'public') actions.append(button('원문 보기', () => openPost(c.post_id)));
    if (c.status === 'published' && c.post_visibility === 'public') actions.append(button('수정', async () => inlineCommentEditor(row, { ...c, postId: c.post_id })));
    if (c.status !== 'deleted') actions.append(button('삭제', () => removeComment(c), 'danger', true));
    if (c.moderation_reason) row.append(el('p', `운영 안내: ${c.moderation_reason}`, 'small muted'));
    row.append(actions); $('my-comments').append(row);
  }
  if (!comments.items.length) empty($('my-comments'), '아직 남긴 댓글이 없습니다.');
  $('comments-previous').disabled = state.commentsOffset === 0; $('comments-next').disabled = comments.nextOffset === null;
}
async function openPost(id) {
  const { item } = await api(`/api/posts/${id}?locale=${encodeURIComponent(state.locale)}`); state.reader = item;
  if (websiteBoard && !location.hash) {
    const path = boardPages.get(item.boardType);
    if (path && path !== boardPages.get(websiteBoard)) {
      location.replace(path + '?' + new URLSearchParams({ locale: state.locale, post: item.id }));
      return;
    }
    const url = new URL(location.href);
    url.searchParams.set('post', item.id);
    url.searchParams.set('locale', state.locale);
    history.replaceState(null, '', url);
  }
  $('reader-category').textContent = names[item.boardType]; $('reader-title').textContent = item.title;
  $('reader-meta').textContent = `${item.authorDisplayName} · ${when(item.publishedAt)} · ${item.locale}`; $('reader-body').textContent = item.body;
  $('comment-form').hidden = !item.commentsEnabled; $('report-post').hidden = !state.member;
  $('comment-submit').disabled = !state.member; $('comment-body').disabled = !state.member;
  $('comment-note').textContent = state.member ? '댓글은 바로 공개됩니다.' : '로그인하면 댓글을 남길 수 있습니다.';
  if (!$('reader').open) $('reader').showModal();
  await loadReaderComments(false);
}
async function loadReaderComments(append = false) {
  if (!state.reader) return;
  if (!append) { $('reader-comments').replaceChildren(); state.commentOffset = 0; }
  const data = await api(`/api/posts/${state.reader.id}/comments?limit=10&offset=${state.commentOffset ?? 0}`);
  for (const c of data.items) {
    const row = el('article', undefined, 'comment-row'); row.append(el('strong', c.authorDisplayName, 'small'), el('p', c.body));
    const actions = el('div', undefined, 'button-row'); actions.append(el('span', when(c.createdAt), 'small muted'));
    if (c.isOwn) { actions.append(button('수정', async () => inlineCommentEditor(row, c), 'text-button')); actions.append(button('삭제', () => removeComment(c), 'text-button', true)); }
    if (state.member && !c.isOwn) actions.append(button('신고', async () => openReport('comment', c.id), 'text-button'));
    row.append(actions); $('reader-comments').append(row);
  }
  if (!append && !data.items.length) empty($('reader-comments'), state.reader.commentsEnabled ? '첫 번째 생각을 나눠 주세요.' : '댓글을 받지 않는 글입니다.');
  state.commentOffset = data.nextOffset; $('more-comments').hidden = data.nextOffset === null;
}
async function removeComment(c) {
  const result = await api(`/api/comments/${c.id}`, { method: 'DELETE', csrf: state.member.csrfToken, body: { version: c.version } });
  if ($('reader').open) await loadReaderComments(); await loadMine(); feedback(result, '댓글을 삭제했습니다.');
}
function inlineCommentEditor(row, c) {
  if (row.querySelector('form')) return;
  const form = el('form'); const textarea = el('textarea'); textarea.value = c.body; textarea.maxLength = 3000; textarea.rows = 3; textarea.required = true;
  textarea.setAttribute('aria-label', '수정할 댓글'); const submit = el('button', '수정 저장', 'primary'); submit.type = 'submit';
  form.append(textarea, submit, button('취소', async () => form.remove(), 'text-button'));
  form.addEventListener('submit', event => { event.preventDefault(); run(submit, async () => {
    const result = await api(`/api/comments/${c.id}`, { method: 'PATCH', csrf: state.member.csrfToken, body: { version: c.version, body: textarea.value } });
    if ($('reader').open) await loadReaderComments(); await loadMine(); feedback(result, '댓글을 수정했습니다.');
  }); }); row.append(form); textarea.focus();
}
function composer(item = null, admin = false, locale) {
  state.editing = { item, admin }; $('post-form').reset();
  $('composer-heading').textContent = item ? '이야기 수정하기' : admin ? '공식 콘텐츠 작성' : '나의 이야기 쓰기';
  $('board-type-label').hidden = !admin; $('write-board').disabled = Boolean(item); $('write-board').value = item?.boardType ?? 'notice';
  $('write-locale').disabled = Boolean(item && !admin); $('write-locale').value = locale ?? item?.originalLanguage ?? 'ko';
  $('pinned-label').hidden = !admin; $('write-comments').checked = item?.commentsEnabled ?? true; $('write-pinned').checked = item?.isPinned ?? false;
  $('write-seo').hidden = !admin || state.stage < 5;
  fillTranslation(); $('edit-note').textContent = item ? '공개된 글을 수정하면 검수 후 다시 공개됩니다. 이전 내용은 수정 이력에 남습니다.' : '본문은 일반 텍스트로 저장됩니다.';
  $('composer').showModal();
}
function fillTranslation() {
  const t = state.editing?.item?.translations.find(t => t.locale === $('write-locale').value);
  $('write-title').value = t?.title ?? ''; $('write-summary').value = t?.summary ?? ''; $('write-body').value = t?.body ?? '';
  $('write-meta-title').value = t?.metaTitle ?? '';
  $('write-meta-description').value = t?.metaDescription ?? '';
}
function newPost(admin = false) {
  if (!state.member) return message('상단의 테스트 회원으로 입장한 뒤 이야기를 작성해 주세요.', true);
  composer(null, admin);
}
async function editPost(id, admin) {
  const { item } = await api(`${admin ? '/api/admin/posts' : '/api/me/posts'}/${id}`);
  composer(item, admin, admin ? state.reviewLocale : item.originalLanguage);
}
function openReport(type, id) { state.report = { targetType: type, targetId: id }; $('report-form').reset(); $('report-dialog').showModal(); }

async function loadAdmin() {
  if (!can('content:write') && !can('moderation:write')) return;
  const params = new URLSearchParams({ limit: '8', offset: String(state.adminOffset) });
  if ($('admin-status').value) params.set('status', $('admin-status').value);
  const data = await api(`/api/admin/posts?${params}`); $('admin-posts').replaceChildren();
  for (const p of data.items) {
    const row = el('article', undefined, 'admin-row'); row.dataset.id = p.id; row.classList.toggle('selected', state.selected?.id === p.id);
    const select = el('button', undefined, 'admin-select'); select.type = 'button'; select.append(badge(p.status), el('h3', p.title ?? '제목 없음', 'activity-title'), el('p', `${names[p.boardType]} · ${p.authorDisplayName} · v${p.version}`, 'small muted'));
    select.addEventListener('click', () => run(null, () => selectPost(p.id))); row.append(select); $('admin-posts').append(row);
  }
  if (!data.items.length) empty($('admin-posts'), '해당 상태의 게시글이 없습니다.');
  $('admin-previous').disabled = state.adminOffset === 0; $('admin-next').disabled = state.adminOffset + 8 >= data.total; $('admin-count').textContent = `전체 ${data.total}건`;
  if (state.pane === 'reports' && can('moderation:write')) await loadReports();
  if (state.pane === 'jobs') await loadJobs(); if (state.pane === 'audit' && can('audit:read')) await loadAudit();
}
async function selectPost(id) {
  const { item } = await api(`/api/admin/posts/${id}`); state.selected = item;
  if (!item.translations.some(t => t.locale === state.reviewLocale)) state.reviewLocale = item.originalLanguage;
  $('review-locale').replaceChildren(...item.translations.map(t => { const option = el('option', `${t.locale} · ${names[t.status]}`); option.value = t.locale; return option; }));
  $('review-locale').value = state.reviewLocale; $('review-locale').hidden = false; renderReview();
  const history = await api(`/api/admin/posts/${id}/revisions`); $('revision-list').replaceChildren();
  for (const r of history.items) { const row = el('article', undefined, 'activity-row'); row.append(el('p', `${r.locale} · v${r.version} · ${when(r.createdAt)}`, 'small muted'), el('strong', r.title), el('p', r.body, 'article-body')); $('revision-list').append(row); }
  if (!history.items.length) $('revision-list').append(el('p', '저장된 수정 이력이 없습니다.', 'muted small'));
  document.querySelectorAll('.admin-row').forEach(n => n.classList.toggle('selected', n.dataset.id === item.id));
}
function renderReview() {
  const item = state.selected; if (!item) return;
  const t = item.translations.find(t => t.locale === state.reviewLocale);
  $('review-empty').hidden = true; $('review-content').hidden = false; $('review-badges').replaceChildren(badge(item.boardType), badge(item.status), badge(t.status));
  $('review-title').textContent = t.title; $('review-summary').textContent = t.summary; $('review-body').textContent = t.body;
  $('review-meta').textContent = `${t.locale} · 게시글 v${item.version} / 번역 v${t.version} · ${when(item.updatedAt)}`;
  const actions = $('review-actions'); actions.replaceChildren();
  if (can('content:write') && ['draft', 'review', 'published'].includes(item.status)) actions.append(button('내용·번역 수정', () => editPost(item.id, true)));
  if (can('content:publish') && ['draft', 'review'].includes(item.status)) {
    const approve = button('이 언어 승인', () => actionPost('approve', { locale: t.locale }), 'secondary'); approve.disabled = t.status === 'approved'; actions.append(approve);
    const publish = button('공개 발행', () => actionPost('publish'), 'primary'); publish.disabled = !item.translations.some(t => t.locale === item.originalLanguage && t.status === 'approved') || item.status !== 'review'; actions.append(publish);
  }
  if (can('content:write') && ['draft', 'review', 'published'].includes(item.status)) actions.append(button('보관', () => actionPost('archive')));
  if (can('content:write') && item.status === 'archived') actions.append(button('초안으로 되돌리기', () => actionPost('unarchive')));
  $('post-moderation').hidden = !can('moderation:write') || item.status === 'deleted'; $('moderation-actions').replaceChildren();
  if (can('moderation:write') && item.status !== 'deleted') {
    if (item.status === 'hidden') $('moderation-actions').append(button('검수 대기로 복원', () => moderatePost('restore')));
    else $('moderation-actions').append(button('숨김 처리', () => moderatePost('hide')));
    $('moderation-actions').append(button('삭제 처리', () => moderatePost('delete'), 'danger', true));
  }
}
async function actionPost(action, extra = {}) {
  const id = state.selected.id;
  const result = await api(`/api/admin/posts/${id}/${action}`, { method: 'POST', csrf: state.admin.csrfToken, body: { version: state.selected.version, ...extra } });
  await selectPost(id); await refresh(); feedback(result, { approve: '해당 언어의 검수를 승인했습니다.', publish: '게시글을 공개했습니다.', archive: '게시글을 보관했습니다.', unarchive: '초안으로 되돌렸습니다.' }[action]);
}
async function moderatePost(action) {
  if (!$('post-reason').value.trim()) return message('운영 조치 사유를 입력해 주세요.', true);
  const id = state.selected.id;
  const result = await api('/api/admin/moderation', { method: 'POST', csrf: state.admin.csrfToken, key: crypto.randomUUID(),
    body: { targetType: 'post', targetId: id, version: state.selected.version, action, reason: $('post-reason').value } });
  await selectPost(id); await refresh(); feedback(result, action === 'restore' ? '검수 대기로 복원했습니다. 확인 후 다시 발행해 주세요.' : '운영 조치를 반영했습니다.');
}
function showPane(pane) {
  state.pane = pane; for (const p of ['editorial', 'reports', 'jobs', 'audit']) $(`${p}-pane`).hidden = p !== pane;
  document.querySelectorAll('[data-pane]').forEach(n => n.classList.toggle('active', n.dataset.pane === pane));
}
async function loadReports() {
  const params = new URLSearchParams({ limit: '8', offset: String(state.reportsOffset) }); if ($('report-status').value) params.set('status', $('report-status').value);
  const data = await api(`/api/admin/reports?${params}`); $('reports-list').replaceChildren();
  for (const r of data.items) {
    const row = el('article', undefined, 'report-row'); row.append(badge(r.status), el('p', r.reason, 'article-body'), el('p', `${r.targetType === 'post' ? '게시글' : '댓글'} · ${r.reporterDisplayName} · ${when(r.createdAt)}`, 'small muted'));
    const actions = el('div', undefined, 'button-row');
    if (r.targetType === 'post') actions.append(button('대상 글 확인', async () => { showPane('editorial'); await selectPost(r.targetId); }));
    if (['new', 'reviewing'].includes(r.status)) for (const status of r.status === 'new' ? ['reviewing', 'resolved', 'dismissed'] : ['resolved', 'dismissed']) actions.append(button(names[status], async () => {
      await api(`/api/admin/reports/${r.id}`, { method: 'PATCH', csrf: state.admin.csrfToken, body: { version: r.version, status } }); await loadReports(); message('신고 처리 상태를 저장했습니다.');
    }));
    if (!['hidden', 'deleted'].includes(r.targetStatus)) actions.append(button('대상 숨김', async () => {
      const result = await api('/api/admin/moderation', { method: 'POST', csrf: state.admin.csrfToken, key: crypto.randomUUID(),
        body: { targetType: r.targetType, targetId: r.targetId, version: r.targetVersion, action: 'hide', reason: '운영 정책에 따라 내용을 확인하고 있습니다.' } });
      await loadReports(); await loadPosts(); feedback(result, '신고 대상을 숨겼습니다.');
    }));
    row.append(actions); $('reports-list').append(row);
  }
  if (!data.items.length) empty($('reports-list'), '접수된 신고가 없습니다.');
  $('reports-count').textContent = `전체 ${data.total}건`; $('reports-previous').disabled = state.reportsOffset === 0; $('reports-next').disabled = state.reportsOffset + 8 >= data.total;
  await loadAdminComments();
}
async function loadAdminComments() {
  const params = new URLSearchParams({ limit: '8', offset: String(state.adminCommentsOffset) }); if ($('comment-status').value) params.set('status', $('comment-status').value);
  const data = await api(`/api/admin/comments?${params}`); $('admin-comments').replaceChildren();
  for (const c of data.items) {
    const row = el('article', undefined, 'comment-row'); row.append(badge(c.status), el('strong', ` ${c.authorDisplayName}`, 'small'), el('p', c.body));
    if (c.status !== 'deleted') {
      const reason = el('input'); reason.maxLength = 1000; reason.placeholder = '운영 조치 사유'; reason.setAttribute('aria-label', '댓글 운영 조치 사유'); row.append(reason);
      const actions = el('div', undefined, 'button-row');
      for (const action of c.status === 'hidden' ? ['restore', 'delete'] : ['hide', 'delete']) actions.append(button({ hide: '숨김', restore: '복원', delete: '삭제' }[action], async () => {
        if (!reason.value.trim()) return message('운영 조치 사유를 입력해 주세요.', true);
        const result = await api('/api/admin/moderation', { method: 'POST', csrf: state.admin.csrfToken, key: crypto.randomUUID(),
          body: { targetType: 'comment', targetId: c.id, version: c.version, action, reason: reason.value } });
        await loadAdminComments(); feedback(result, '댓글 운영 조치를 저장했습니다.');
      }, action === 'delete' ? 'danger' : 'secondary', action === 'delete'));
      row.append(actions);
    }
    $('admin-comments').append(row);
  }
  if (!data.items.length) empty($('admin-comments'), '해당 상태의 댓글이 없습니다.');
  $('admin-comments-previous').disabled = state.adminCommentsOffset === 0; $('admin-comments-next').disabled = data.items.length < 8;
}
async function loadJobs() {
  const data = await api(`/api/admin/publications?limit=12&offset=${state.jobsOffset}`); const table = el('table');
  const head = el('thead'); const tr = el('tr'); ['대상', '버전', '작업', '반영 상태', '시도', '처리일'].forEach(title => tr.append(el('th', title))); head.append(tr); table.append(head);
  const body = el('tbody'); for (const j of data.items) { const row = el('tr'); row.append(el('td', `${j.targetType === 'post' ? '게시글' : '댓글'} ${j.targetId.slice(0, 8)}`), el('td', `v${j.targetVersion}`), el('td', j.operation === 'sync' ? '동기화' : '공개본 제거')); const status = el('td'); status.append(badge(j.status)); row.append(status, el('td', j.attempts), el('td', when(j.updatedAt))); body.append(row); } table.append(body); $('jobs-list').replaceChildren(table);
  if (!data.items.length) empty($('jobs-list'), '발행 작업이 없습니다.');
  $('jobs-previous').disabled = state.jobsOffset === 0; $('jobs-next').disabled = data.items.length < 12;
}
async function loadAudit() {
  const data = await api(`/api/admin/editorial-audit-events?limit=20&offset=${state.auditOffset}`); $('audit-list').replaceChildren();
  const actions = { 'post.created': '게시글 작성', 'post.updated': '게시글 수정', 'post.deleted': '작성자 삭제', 'post.approve': '번역 승인', 'post.publish': '공개 발행', 'post.archive': '보관', 'post.unarchive': '초안 복원', 'comment.created': '댓글 작성', 'comment.updated': '댓글 수정', 'comment.deleted': '댓글 삭제', 'report.created': '신고 접수', 'report.updated': '신고 처리', 'moderation.hide': '숨김', 'moderation.restore': '복원', 'moderation.delete': '운영자 삭제' };
  for (const item of data.items) { const row = el('div', undefined, 'audit-row'); row.append(el('strong', actions[item.action] ?? item.action), el('p', `${item.targetId.slice(0, 8)} · ${names[item.previousState] ?? '시작'} → ${names[item.nextState] ?? item.nextState} · ${when(item.createdAt)}`, 'small muted')); $('audit-list').append(row); }
  if (!data.items.length) empty($('audit-list'), '기록된 작업이 없습니다.');
  $('audit-previous').disabled = state.auditOffset === 0; $('audit-next').disabled = data.items.length < 20;
}
async function refresh() { await Promise.all([loadPosts(), loadMine(), loadAdmin()]); }

document.querySelectorAll('[data-close]').forEach(n => n.addEventListener('click', () => closeDialog(n.dataset.close)));
$('reader').addEventListener('close', () => {
  state.reader = null;
  if (websiteBoard) {
    const url = new URL(location.href);
    url.searchParams.delete('post');
    history.replaceState(null, '', url);
  }
});
$('member-login').addEventListener('click', () => run($('member-login'), () => login('member')));
$('operator-login').addEventListener('click', () => run($('operator-login'), () => login('operator')));
$('logout').addEventListener('click', () => run($('logout'), async () => { await api('/api/auth/logout', { method: 'POST', csrf: state.member.csrfToken }); state.member = null; state.admin = null; state.selected = null; renderAccount(); await refresh(); message('로그아웃했습니다.'); }));
for (const id of ['write-post', 'mine-write']) $(id).addEventListener('click', () => newPost(false));
$('official-write').addEventListener('click', () => newPost(true));
$('write-locale').addEventListener('change', fillTranslation);
$('post-form').addEventListener('submit', event => { event.preventDefault(); const submit = event.submitter ?? $('submit-review'); run(submit, async () => {
  const { item, admin } = state.editing;
  const body = { title: $('write-title').value, summary: $('write-summary').value, body: $('write-body').value,
    commentsEnabled: $('write-comments').checked, status: submit.value || 'review' };
  if (admin || !item) body.locale = $('write-locale').value;
  if (admin) {
    body.isPinned = $('write-pinned').checked;
    if (state.stage >= 5) {
      body.metaTitle = $('write-meta-title').value;
      body.metaDescription = $('write-meta-description').value;
    }
    if (!item) body.boardType = $('write-board').value;
  }
  if (item) body.version = item.version;
  const result = await api(`${admin ? '/api/admin/posts' : '/api/posts'}${item ? `/${item.id}` : ''}`, { method: item ? 'PATCH' : 'POST',
    csrf: admin ? state.admin.csrfToken : state.member.csrfToken, body });
  closeDialog('composer'); if (admin) { location.hash = 'admin'; showPane('editorial'); await selectPost(result.item.id); } else location.hash = 'mine';
  await refresh(); feedback(result, body.status === 'draft' ? '초안을 저장했습니다.' : '검수를 요청했습니다. 운영자 확인 후 공개됩니다.');
}); });
$('comment-form').addEventListener('submit', event => { event.preventDefault(); run($('comment-submit'), async () => {
  const result = await api(`/api/posts/${state.reader.id}/comments`, { method: 'POST', csrf: state.member.csrfToken, body: { body: $('comment-body').value, locale: state.locale } });
  $('comment-form').reset(); await loadReaderComments(); await loadMine(); feedback(result, '댓글을 등록했습니다.');
}); });
$('more-comments').addEventListener('click', () => run($('more-comments'), () => loadReaderComments(true)));
$('report-post').addEventListener('click', () => openReport('post', state.reader.id));
$('report-form').addEventListener('submit', event => { event.preventDefault(); const submit = event.submitter; run(submit, async () => {
  const result = await api('/api/reports', { method: 'POST', csrf: state.member.csrfToken, body: { ...state.report, reason: $('report-reason').value } });
  closeDialog('report-dialog'); message(result.replayed ? '이미 접수한 신고입니다.' : '신고를 접수했습니다. 운영자가 확인하겠습니다.');
}); });
$('board-filters').addEventListener('click', event => {
  const button = event.target.closest('[data-board]');
  if (!button) return;
  const board = button.dataset.board;
  if (websiteBoard) {
    const path = boardPages.get(board) ?? '/stage4';
    location.href = path + '?' + new URLSearchParams({ locale: state.locale, board });
    return;
  }
  state.board = board;
  state.offset = 0;
  state.history = [];
  document.querySelectorAll('[data-board]').forEach(item => item.classList.toggle('active', item === button));
  run(null, loadPosts);
});
$('search-form').addEventListener('submit', event => { event.preventDefault(); state.q = $('search').value.trim(); state.offset = 0; state.history = []; run(null, loadPosts); });
$('public-locale').addEventListener('change', () => { state.locale = $('public-locale').value; state.offset = 0; state.history = []; run(null, loadPosts); });
$('board-next').addEventListener('click', () => { if (state.next === null) return; state.history.push(state.offset); state.offset = state.next; run(null, loadPosts); });
$('board-previous').addEventListener('click', () => { if (!state.history.length) return; state.offset = state.history.pop(); run(null, loadPosts); });
$('mine-refresh').addEventListener('click', () => run($('mine-refresh'), loadMine));
$('admin-status').addEventListener('change', () => { state.adminOffset = 0; run(null, loadAdmin); });
$('report-status').addEventListener('change', () => { state.reportsOffset = 0; run(null, loadReports); });
$('comment-status').addEventListener('change', () => { state.adminCommentsOffset = 0; run(null, loadAdminComments); });
$('review-locale').addEventListener('change', () => { state.reviewLocale = $('review-locale').value; renderReview(); });
$('admin-tabs').addEventListener('click', event => { const n = event.target.closest('[data-pane]'); if (!n) return; showPane(n.dataset.pane); run(null, loadAdmin); });
$('retry-jobs').addEventListener('click', () => run($('retry-jobs'), async () => { const result = await api('/api/admin/publications/retry', { method: 'POST', csrf: state.admin.csrfToken, body: { limit: 50 } }); await refresh(); message(result.synchronized ? '공개 화면 반영을 완료했습니다.' : `${result.done}건을 처리했습니다. ${result.pending}건이 남아 있습니다. 다시 처리해 주세요.`); }));
$('audit-refresh').addEventListener('click', () => run($('audit-refresh'), loadAudit));
for (const [prefix, key, load, size] of [['mine', 'mineOffset', loadMine, 8], ['comments', 'commentsOffset', loadMine, 8], ['admin', 'adminOffset', loadAdmin, 8],
  ['reports', 'reportsOffset', loadReports, 8], ['jobs', 'jobsOffset', loadJobs, 12], ['audit', 'auditOffset', loadAudit, 20], ['admin-comments', 'adminCommentsOffset', loadAdminComments, 8]]) {
  for (const [suffix, direction] of [['previous', -1], ['next', 1]]) $(`${prefix}-${suffix}`).addEventListener('click', () => { state[key] = Math.max(0, state[key] + size * direction); run(null, load); });
}
window.addEventListener('hashchange', route);
(async () => {
  try {
    const [demo, health] = await Promise.all([api('/demo/config').catch(() => null), api('/api/health').catch(() => null)]);
    state.demo = demo;
    state.stage = health?.stage ?? demo?.stage ?? 4;
    $('demo-banner').hidden = !state.demo;
    const params = new URLSearchParams(location.search);
    const locale = params.get('locale');
    if ([...$('public-locale').options].some(option => option.value === locale)) {
      state.locale = locale;
      $('public-locale').value = locale;
    }
    const filters = [...document.querySelectorAll('[data-board]')];
    const board = websiteBoard ?? params.get('board');
    if (filters.some(button => button.dataset.board === board)) {
      state.board = board;
      filters.forEach(button => button.classList.toggle('active', button.dataset.board === board));
    }
    if (websiteBoard) {
      const title = { community: '자유게시판', notice: '공지사항', press: '보도자료' }[websiteBoard];
      document.title = title + ' · MLI 한국지부';
      $('community-title').textContent = title;
      if (websiteBoard !== 'community') {
        $('write-post').hidden = true;
        $('community-title').nextElementSibling.textContent = websiteBoard === 'notice'
          ? '운영 안내와 행사 소식을 확인하세요.' : '연구소가 배포한 공식 발표를 확인하세요.';
      }
    }
    await session();
    route();
    await refresh();
    const initialPost = params.get('post');
    if (websiteBoard && !location.hash && /^[a-f0-9-]{36}$/i.test(initialPost)) {
      await run(null, () => openPost(initialPost));
    }
  }
  catch (error) { message(error.message, true); empty($('post-list'), '서버 연결을 확인한 뒤 새로고침해 주세요.'); }
})();

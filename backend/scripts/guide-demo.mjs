import { projectKnowledge } from '../src/knowledge-index.js';
import { copy, languageNames, previewPath, previewPaths, previewPrefixes } from '../demo/guide-copy.js';

// These translations and approvals live only in isolated demo databases.
const SAMPLE = {
  ko: ['말이 적은 팀에서 의견을 듣는 법', '팀원의 생각을 듣고 싶다면 회의 전에 구체적인 질문 하나를 공유해 보세요. 회의에서는 각자가 생각할 시간을 준 뒤, 말하기와 글로 답하기 중 편한 방법을 고르게 할 수 있어요.', '리더십,경청,팀,의견,팀원,회의,LGT,SULT'],
  en: ['Listening to a quiet team', 'Share one specific question before the meeting. Then give people time to think and offer a choice between speaking up and writing down their thoughts.', 'leadership,listening,team,decisions,meeting,LGT,SULT'],
  'zh-CN': ['如何倾听不常发言的团队', '开会前先分享一个具体的问题。给团队成员留出思考时间，然后让他们选择口头表达或书面回答。', '领导力,团队,成员,倾听,发言,会议,LGT,SULT'],
  es: ['Escuchar a un equipo que participa poco', 'Comparte una pregunta concreta antes de la reunión. Da tiempo para pensar y ofrece la opción de responder en voz alta o por escrito.', 'liderazgo,escuchar,equipo,reunión,participa,LGT,SULT'],
  fr: ['Écouter une équipe qui s’exprime peu', 'Partagez une question précise avant la réunion. Laissez un temps de réflexion et proposez de répondre à l’oral ou par écrit.', 'leadership,écouter,équipe,réunion,parle,LGT,SULT'],
  ja: ['発言が少ないチームの声を聞く', '会議の前に具体的な質問を一つ共有します。考える時間を取り、口頭と書面のどちらで答えるかを選べるようにします。', 'リーダーシップ,チーム,発言,意見,会議,聞く,LGT,SULT'],
};

export function demoGuideResponse({ input }) {
  const { locale, excerpts } = JSON.parse(input.messages[1].content);
  const evidence = excerpts[0];
  if (!evidence) return { response: JSON.stringify({ paragraphs: [], citations: [] }) };
  const excerpt = Array.from(evidence.excerpt).slice(0, 155).join('');
  return {
    choices: [{ message: { content: JSON.stringify({
      paragraphs: [copy[locale].model, excerpt],
      citations: [{ id: evidence.id, quote: excerpt }],
    }) } }],
    usage: { prompt_tokens: 350, completion_tokens: 90 },
  };
}

export async function seedGuide(runtime, operatorId, now) {
  const originalId = crypto.randomUUID();
  for (const [locale, [title, body, keywords]] of Object.entries(SAMPLE)) {
    const id = locale === 'ko' ? originalId : crypto.randomUUID();
    await runtime.ops.prepare(`INSERT INTO knowledge_documents
      (id, title, source_url, source_type, locale, source_locator, body, publisher, keywords, rights_status, status,
       reviewed_by, approved_at, approval_reference, original_id, original_version, created_at, updated_at)
      VALUES (?, ?, 'https://example.com/', 'other', ?, 'Demo material', ?, 'MLI demo', ?, 'cleared', 'approved',
        ?, ?, 'local-demo-fixture', ?, ?, ?, ?)`)
      .bind(id, title, locale, body, keywords, operatorId, now, locale === 'ko' ? null : originalId,
        locale === 'ko' ? null : 1, now, now).run();
    const document = await runtime.ops.prepare('SELECT * FROM knowledge_documents WHERE id = ?').bind(id).first();
    await projectKnowledge({ OPS_DB: runtime.ops, CONTENT_DB: runtime.content }, document, now);
  }
  const routes = Object.entries(copy).flatMap(([locale, ui]) => Object.keys(previewPaths).map(page =>
    runtime.content.prepare(`INSERT INTO route_registry (id, route_key, locale, path, label, description, is_active)
      VALUES (?, ?, ?, ?, ?, ?, 1)`).bind(crypto.randomUUID(), page, locale, previewPath(locale, page), ui.pages[page], ui.pages[page])));
  await runtime.content.batch(routes);
}

function html(value) {
  return String(value).replace(/[&<>"']/gu, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function pageBody(ui, page) {
  if (page === 'guide') {
    return `<div id="conversation" aria-live="polite"></div>
    <div class="suggestions" id="suggestions"></div>
    <form id="guide-form">
      <label for="question" data-copy="question">${html(ui.question)}</label>
      <textarea id="question" name="question" rows="3" maxlength="1000" required placeholder="${html(ui.placeholder)}"></textarea>
      <div class="actions"><label class="check"><input type="checkbox" id="search-only"> <span data-copy="searchOnly">${html(ui.searchOnly)}</span></label>
        <button type="button" id="guide-stop" data-copy="stop" hidden>${html(ui.stop)}</button>
        <button class="primary" type="submit" id="guide-send" data-copy="send">${html(ui.send)}</button>
      </div>
    </form>
    <p class="muted" data-copy="privacy">${html(ui.privacy)}</p>
    <div class="actions secondary-actions">
      <button type="button" id="guide-clear" data-copy="clear" hidden>${html(ui.clear)}</button>
      <button type="button" id="guide-retry" data-copy="retry" hidden>${html(ui.retry)}</button>
    </div>`;
  }
  if (page === 'consultation' || page === 'contact') {
    return `<p data-copy="formHelp">${html(ui.formHelp)}</p><form id="guide-intake" novalidate>
      <label><span data-copy="name">${html(ui.name)}</span><input name="name" maxlength="100" required></label>
      <label><span data-copy="email">${html(ui.email)}</span><input type="email" name="email" maxlength="254" required></label>
      <label><span data-copy="message">${html(ui.message)}</span><textarea name="message" rows="5" maxlength="5000" required></textarea></label>
      <label class="check"><input type="checkbox" name="consent" required><span data-copy="consent">${html(ui.consent)}</span></label>
      <button class="primary" type="submit" data-copy="first">${html(ui.first)}</button></form>`;
  }
  if (page === 'faq') return '<div id="guide-faq"></div>';
  return '<div id="guide-content" aria-live="polite"></div>';
}

export function renderGuidePage(path, origin) {
  const parts = path.split('/').filter(Boolean);
  const locale = path === '/stage5' ? 'ko' : Object.keys(previewPrefixes).find(code => previewPrefixes[code] === parts[0]);
  if (!locale || (path !== '/stage5' && parts.length > 2)) return null;
  const page = path === '/stage5' || parts.length === 1 ? 'guide'
    : Object.keys(previewPaths).find(key => previewPaths[key] === parts[1]);
  if (!page) return null;
  const ui = copy[locale];
  const languages = Object.keys(copy).map(code => {
    const current = code === locale ? ' aria-current="page"' : '';
    return `<a data-locale="${code}" href="${previewPath(code, page)}" lang="${code}"${current}>${html(languageNames[code])}</a>`;
  }).join('');
  const alternatives = Object.keys(copy).map(code =>
    `<link rel="alternate" hreflang="${code}" href="${html(origin + previewPath(code, page))}">`).join('\n');
  const nav = ['guide', 'theory', 'faq', 'consultation'].map(key =>
    `<a data-page-link="${key}" href="${previewPath(locale, key)}"${key === page ? ' aria-current="page"' : ''}>${html(ui.pages[key])}</a>`).join('');
  const footer = ['community', 'notices', 'press', 'contact'].map(key =>
    `<a data-page-link="${key}" href="${previewPath(locale, key)}">${html(ui.pages[key])}</a>`).join('');
  return `<!doctype html>
  <html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${html(ui.pages[page])} | MLI Korea</title><meta name="description" content="${html(ui.lead)}">
  <meta name="robots" content="noindex"><link rel="canonical" href="${html(origin + previewPath(locale, page))}">
  ${alternatives}<link rel="alternate" hreflang="x-default" href="${html(origin + previewPath('ko', page))}">
  <link rel="stylesheet" href="/guide-preview.css"><script type="module" src="/guide-preview.js"></script></head>
  <body data-preview-page="${page}"><header><div class="frame top"><a class="brand" data-brand href="${previewPath(locale)}">MLI<span>.</span></a>
  <nav class="menu">${nav}</nav></div><nav class="frame languages">${languages}</nav></header>
  <main class="frame"><div class="lead"><p class="demo" data-copy="demo">${html(ui.demo)}</p>
  <h1 id="page-title">${html(page === 'guide' ? ui.heading : ui.pages[page])}</h1>
  ${page === 'guide' ? `<p data-copy="lead">${html(ui.lead)}</p>` : ''}</div>
  <section class="surface">${pageBody(ui, page)}<p id="guide-feedback" class="feedback" role="status" hidden></p></section>
  </main><footer class="frame links">${footer}<a href="/stage5/admin" lang="ko">운영 테스트</a></footer>
  </body></html>`;
}

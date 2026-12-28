import { HttpError, LANGUAGES, json } from './http.js';
import { language, onlyFields, query, text } from './editorial-common.js';
import { answerLanguage, GUIDE_MESSAGES, LOCALE_NAMES, LOCALE_PATHS, normalize } from './guide-locales.js';
import { publicCard, publicGuideRoutes, retrieveCards, routeMatches } from './guide-search.js';
import { verifiedCards } from './knowledge-index.js';
import { generateGuideAnswer, inferenceSettings, redactedQuestion } from './guide-model.js';

const NAVIGATION = /어디|보러|페이지|경로|이동|링크|바로가기|신청(?:하는|할) (?:곳|방법)|\b(?:where|which page|link|open|go to|how (?:do|can) i (?:book|contact|sign in))\b|在哪|哪里|怎么预约|页面|进入|どこ|ページ|リンク|\b(?:donde|enlace|p[aá]gina|ouvre|page|lien)\b|où|\bou (?:se|puis|trouver)\b/u;
const MIXED = /그리고|하면서|상황|고민|팀원|\b(?:my team|my situation|also|as well|struggling|conflict)\b|同时|团队|困扰|チーム|悩み|それと|\b(?:mi equipo|tambien|mon equipe|aussi)\b/u;
const DEFINITION = /이란|뜻|정의|무엇|뭐야|\b(?:what is|what does .* mean|define|definition|que es|qu est ce que)\b|是什么|是什么意思|とは|意味/u;
const FOLLOW_UP = /^(?:그럼|그렇게|다음|조금 더|어떻게 시작|下一步|那|然后|次は|それなら|では|(?:then|what next|tell me more|how (?:should|do) i start|entonces|y ahora|alors|et ensuite)\b)/u;
const IMMEDIATE_DANGER = /죽고 싶|자살할|자해할|목숨을 끊|당장 위험|\b(?:kill myself|end my life|want to die|hurt myself|immediate danger)\b|想自杀|想死|伤害自己|今すぐ死にたい|自殺したい|自分を傷つけたい|\b(?:matarme|suicidarme|poner fin a mi vida|me suicider|me tuer|mettre fin a ma vie)\b/iu;

function input(body, allowOptions) {
  onlyFields(body, allowOptions ? ['question', 'locale', 'history', 'stream', 'useAi', 'intent'] : ['question', 'locale']);
  const intent = body.intent ?? 'auto';
  if (!['auto', 'reflection', 'theory', 'navigation'].includes(intent)) throw new HttpError(400, 'INVALID_GUIDE_OPTIONS');
  const question = text(body.question, 1000, false, true);
  const locale = language(body.locale);
  const history = body.history ?? [];
  if (!Array.isArray(history) || history.length > 2 || (body.stream !== undefined && typeof body.stream !== 'boolean')
    || (body.useAi !== undefined && typeof body.useAi !== 'boolean')) throw new HttpError(400, 'INVALID_GUIDE_OPTIONS');
  return { question, locale, intent, history: history.map(item => text(item, 400, false, true)),
    stream: body.stream === true, useAi: body.useAi !== false };
}

export async function guideConfig(request, env) {
  const params = query(request, ['locale']);
  const locale = language(params.get('locale') ?? 'ko');
  const routes = await publicGuideRoutes(env, locale);
  return json({
    locale, languages: LANGUAGES.map(code => ({ code, label: LOCALE_NAMES[code], prefix: LOCALE_PATHS[code] })),
    routes: routes.map(({ aliases, ...route }) => route), inferenceEnabled: Boolean(inferenceSettings(env)),
  });
}

export async function searchKnowledge(request, env, body, now) {
  query(request);
  const { question, locale } = input(body, false);
  const cards = await retrieveCards(env, redactedQuestion(question), locale, now);
  return json({ locale, items: cards.map(card => publicCard(card)) });
}

function matchesNavigation(question, links) {
  return NAVIGATION.test(question) || (question.length <= 32 && links.length > 0
    && /상담 신청|문의하기|\bbook (?:a )?consultation\b|预约咨询|相談申込/u.test(question));
}

function faqResult(locale, messages, cards, links, reason) {
  const sources = cards.map(card => publicCard(card));
  const paragraphs = sources.length ? [messages.fallback] : [messages.noEvidence];
  return { mode: 'faq', reason, locale, paragraphs, sources, links };
}

async function resolveGuide(request, env, options, clock) {
  const { question, locale, history, useAi } = options;
  const now = clock();
  const responseLocale = answerLanguage(question, locale);
  const messages = GUIDE_MESSAGES[responseLocale];
  const normalized = normalize(question);
  if (IMMEDIATE_DANGER.test(normalized)) {
    return { mode: 'safety', locale: responseLocale, paragraphs: [messages.safety], sources: [], links: [] };
  }

  const routes = await publicGuideRoutes(env, locale);
  const links = routeMatches(redactedQuestion(question), routes);
  const include = key => {
    const route = routes.find(entry => entry.key === key);
    if (route && !links.some(link => link.key === key)) {
      const { aliases, ...link } = route;
      links.push(link);
    }
  };
  // Account help links only to the public sign-in page. This code never reads user records.
  if (responseLocale === 'ko') {
    if (normalized.includes('관리자')) {
      return { mode: 'navigation', locale: responseLocale, sources: [], links,
        paragraphs: [links.length ? '홈페이지 하단 관리자에서 허용된 Google 계정과 추가 코드로 인증하세요. 가이드는 관리 작업을 실행할 수 없습니다.' : messages.noRoute] };
    }
    const mine = /내가? (?:쓴 |작성한 |남긴 )?(댓글|글|게시글)|내 활동/.exec(normalized);
    if (mine) {
      include('login');
      const activity = mine[1] === '댓글' ? 'comments' : 'posts';
      if (/없어|사라|숨김|삭제/.test(normalized)) include('contact');
      const pages = links.map(link => link.key === 'login' ?
        { ...link, label: activity === 'comments' ? '내 댓글' : '내 글', path: link.path + '?next=/me/' + activity } : link);
      return { mode: 'navigation', locale: responseLocale, sources: [], links: pages, paragraphs: [
        (pages.some(link => link.key === 'notices') ? '공지사항은 로그인 없이 읽을 수 있습니다. ' : '') +
        '로그인 후 내 활동에서 ' + (activity === 'comments' ? '내 댓글' : '내 글') + '과 공개 상태를 확인할 수 있습니다.'] };
    }
    if (/상담|예약/.test(normalized) && /확정|접수됐|접수된|예약된|예약됐/.test(normalized)) {
      include('consultation');
      return { mode: 'navigation', locale: responseLocale, sources: [], links,
        paragraphs: ['대화만으로는 상담이 접수되지 않습니다. 신청서에서 내용을 확인하고 제출해 주세요. 접수 후 담당자와 일정을 협의해야 확정됩니다.'] };
    }
    if (/사람들.*(나누|나눌)|연구소.*발표/.test(normalized)) {
      include('community'); include('notices'); include('press');
      return { mode: 'navigation', locale: responseLocale, sources: [], links, paragraphs: [
        '다른 이용자와의 대화는 자유게시판, 운영 일정은 공지사항, 공식 발표는 보도자료에서 확인하세요. 읽기는 비회원도 가능하며 글과 댓글을 쓸 때 로그인합니다.'] };
    }
  }
  const withFaq = (choices, possible) => choices.some(link => link.key === 'faq') ? choices : [
    ...choices, ...possible.filter(route => route.key === 'faq').map(({ aliases, ...route }) => route),
  ];
  const faqLinks = withFaq(links, routes);
  if (options.intent === 'navigation' || (options.intent === 'auto' && matchesNavigation(normalized, links) && !MIXED.test(normalized))) {
    return { mode: 'navigation', locale: responseLocale, paragraphs: [links.length ? messages.navigation : messages.noRoute], sources: [], links };
  }

  let cards = await retrieveCards(env, redactedQuestion(question), responseLocale, now, locale);
  if (!cards.length && history.length && FOLLOW_UP.test(normalized)) {
    cards = await retrieveCards(env, redactedQuestion(history.at(-1)), responseLocale, now, locale);
  }
  if (!cards.length) return faqResult(responseLocale, messages, [], faqLinks, 'NO_APPROVED_SOURCE');
  if (!useAi || options.intent === 'theory' || (options.intent === 'auto' && !MIXED.test(normalized) && DEFINITION.test(normalized) && question.length <= 100)) {
    return faqResult(responseLocale, messages, cards, faqLinks, 'APPROVED_KNOWLEDGE');
  }

  const generated = await generateGuideAnswer(request, env, question, responseLocale, cards, history, now);
  const [stillApproved, currentRoutes] = await Promise.all([
    verifiedCards(env, cards, clock()), publicGuideRoutes(env, locale),
  ]);
  const latestLinks = routeMatches(redactedQuestion(question), currentRoutes);
  const latestFaq = withFaq(latestLinks, currentRoutes);
  if (generated.reason) return faqResult(responseLocale, messages, stillApproved, latestFaq, generated.reason);
  // A source can be edited or withdrawn while the model is running.
  if (stillApproved.length !== cards.length) return faqResult(responseLocale, messages, stillApproved, latestFaq, 'SOURCE_CHANGED');
  return {
    mode: 'model', locale: responseLocale, paragraphs: generated.paragraphs,
    sources: generated.citations.map(({ card, quote }) => publicCard(card, quote)), links: latestLinks,
  };
}

function streamAnswer(result) {
  const encoder = new TextEncoder();
  const frame = (type, data) => encoder.encode(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  let canceled = false;
  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(frame('status', { status: 'checking' }));
      try {
        const { paragraphs, ...metadata } = await result();
        if (canceled) return;
        controller.enqueue(frame('meta', metadata));
        for (const text of paragraphs) controller.enqueue(frame('delta', { text }));
        controller.enqueue(frame('done', {}));
      } catch {
        if (!canceled) controller.enqueue(frame('error', { error: 'GUIDE_UNAVAILABLE' }));
      } finally {
        if (!canceled) controller.close();
      }
    },
    cancel() { canceled = true; },
  });
  return new Response(stream, { headers: {
    'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Accel-Buffering': 'no',
  } });
}

export async function guideAnswer(request, env, body, clock) {
  query(request);
  const options = input(body, true);
  const resolve = () => resolveGuide(request, env, options, clock);
  if (options.stream) return streamAnswer(resolve);
  return json(await resolve());
}

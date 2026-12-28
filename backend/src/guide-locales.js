export const LOCALE_PATHS = { ko: 'ko', en: 'en', 'zh-CN': 'zh-cn', es: 'es', fr: 'fr', ja: 'ja' };
export const LOCALE_NAMES = { ko: '한국어', en: 'English', 'zh-CN': '简体中文', es: 'Español', fr: 'Français', ja: '日本語' };

export function normalize(value) {
  return value.normalize('NFKC').toLowerCase().normalize('NFD')
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC');
}

export const GUIDE_MESSAGES = {
  ko: {
    noEvidence: '이 질문에 답할 수 있는 승인 자료를 찾지 못했어요. 질문을 구체적으로 적거나 FAQ에서 관련 내용을 확인해 주세요.',
    noRoute: '현재 안내할 수 있는 공개 페이지를 찾지 못했어요.', navigation: '아래 페이지에서 확인할 수 있어요.',
    fallback: '지금은 AI 답변 대신 확인된 자료를 보여드려요.',
    safety: '지금 바로 위험하다면 현지 응급 서비스에 연락하고 가까운 사람에게 함께 있어 달라고 요청하세요.',
  },
  en: {
    noEvidence: 'I could not find approved material for this question. Try a more specific question or check the FAQ.',
    noRoute: 'I could not find a public page for that request.', navigation: 'You can find it on the page below.',
    fallback: 'Here is the approved material available for your question.',
    safety: 'If there is immediate danger, contact local emergency services and ask someone you trust to stay with you.',
  },
  'zh-CN': {
    noEvidence: '没有找到能回答此问题的已审核资料。请尝试更具体的问题，或查看常见问题。',
    noRoute: '没有找到可公开访问的相关页面。', navigation: '您可以在下方页面查看。',
    fallback: '以下是与您的问题有关的已审核资料。',
    safety: '如果眼下有危险，请联系当地紧急服务，并请一位您信任的人陪伴您。',
  },
  es: {
    noEvidence: 'No encontré material aprobado sobre esta pregunta. Prueba con una pregunta más concreta o consulta las preguntas frecuentes.',
    noRoute: 'No encontré una página pública para esa solicitud.', navigation: 'Puedes consultarlo en la página indicada abajo.',
    fallback: 'Este es el material aprobado disponible para tu pregunta.',
    safety: 'Si existe un peligro inmediato, contacta con los servicios de emergencia locales y pide a alguien de confianza que se quede contigo.',
  },
  fr: {
    noEvidence: 'Je n’ai trouvé aucune ressource approuvée pour cette question. Précisez-la ou consultez la FAQ.',
    noRoute: 'Je n’ai trouvé aucune page publique correspondante.', navigation: 'Vous trouverez les informations sur la page ci-dessous.',
    fallback: 'Voici les ressources approuvées disponibles pour votre question.',
    safety: 'En cas de danger immédiat, contactez les services d’urgence locaux et demandez à une personne de confiance de rester avec vous.',
  },
  ja: {
    noEvidence: 'この質問に答えられる承認済み資料が見つかりませんでした。質問を具体的にするか、よくある質問をご覧ください。',
    noRoute: '案内できる公開ページが見つかりませんでした。', navigation: '下のページで確認できます。',
    fallback: '質問に関連する承認済み資料を表示します。',
    safety: '今すぐ危険がある場合は、地域の緊急サービスに連絡し、信頼できる人にそばにいてもらってください。',
  },
};

export const ROUTE_TERMS = {
  home: ['홈', '첫 화면', 'home', '首页', 'inicio', 'accueil', 'ホーム'],
  guide: ['챗봇', 'ai 가이드', 'ai guide', '助手', 'asistente', 'guide ia', 'aiガイド'],
  about: ['기관 소개', '인물 소개', 'about', 'profile', '简介', 'perfil', 'présentation', '紹介', 'プロフィール'],
  theory: ['이론', 'theory', '理论', 'teoría', 'théorie', '理論'],
  research: ['자료실', '논문', 'research', 'library', '研究资料', 'recursos', 'recherche', 'ressources', '研究資料'],
  programs: ['프로그램', 'programs', '课程', 'programas', 'programmes', 'プログラム'],
  consultation: ['상담', 'consultation', 'coaching', '预约', '咨询', 'consulta', '相談'],
  contact: ['문의', '연락처', 'contact', '联系', 'contacto', 'お問い合わせ', '連絡'],
  community: ['자유게시판', '커뮤니티', 'community', '社区', 'comunidad', 'communauté', 'コミュニティ'],
  notices: ['공지', '소식', 'notices', 'announcements', '公告', 'avisos', 'annonces', 'お知らせ'],
  press: ['보도자료', 'press', '新闻稿', 'prensa', 'communiqués', 'プレスリリース'],
  faq: ['faq', '자주 묻는', 'frequently asked', '常见问题', 'preguntas frecuentes', 'questions fréquentes', 'よくある質問'],
  login: ['로그인', 'sign in', 'login', '登录', 'iniciar sesión', 'connexion', 'ログイン'],
  admin_entry: ['관리자', 'admin', 'administrator', 'operator sign in', '管理员入口', 'entrada de operador', 'accès administrateur', '管理者ログイン'],
};

const LANGUAGE_REQUESTS = {
  ko: /한국어로|(?:answer|reply|respond) in korean|用韩语|韓国語で|en coréen|en coreano/iu,
  en: /영어로|(?:answer|reply|respond) in english|用英语|英語で|en anglais|en inglés/iu,
  'zh-CN': /중국어로|(?:answer|reply|respond) in (?:simplified )?chinese|用中文|中国語で|en chinois|en chino/iu,
  es: /스페인어로|(?:answer|reply|respond) in spanish|用西班牙语|スペイン語で|en espagnol|en español/iu,
  fr: /프랑스어로|(?:answer|reply|respond) in french|用法语|フランス語で|en français|en francés/iu,
  ja: /일본어로|(?:answer|reply|respond) in japanese|用日语|日本語で|en japonais|en japonés/iu,
};

export function answerLanguage(question, locale) {
  return Object.keys(LANGUAGE_REQUESTS).find(candidate => LANGUAGE_REQUESTS[candidate].test(question)) ?? locale;
}

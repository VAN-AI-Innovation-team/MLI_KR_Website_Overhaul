// 지원 언어 6개 (기획 6-1). 중국어는 간체(zh-CN)가 기본안이다.
// short = 언어 띠에 보이는 짧은 표기, name = 화면읽기 도구용 전체 언어명 (국기만으로 표현하지 않는다)
export const LANGUAGES = [
  { code: "ko", short: "KO", name: "한국어" },
  { code: "en", short: "EN", name: "English" },
  { code: "zh-CN", short: "中文", name: "简体中文" },
  { code: "es", short: "ES", name: "Español" },
  { code: "fr", short: "FR", name: "Français" },
  { code: "ja", short: "日本語", name: "日本語" },
];

export const DEFAULT_LANGUAGE = "ko";

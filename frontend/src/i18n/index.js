import { createContext, useContext } from "react";
import ko from "./messages/ko.js";
import en from "./messages/en.js";
import zh from "./messages/zh-CN.js";
import es from "./messages/es.js";
import fr from "./messages/fr.js";
import ja from "./messages/ja.js";

// 한국어가 기준 문안이다. 나머지 언어는 기계 초안이며 사람의 검수를 받지 않았다 (docs/translation-review.md).
export const MESSAGES = { ko, en, "zh-CN": zh, es, fr, ja };

// 운영 관리 화면은 한국어로만 제공한다. 그 안에서는 이 값을 "ko"로 덮어쓴다.
export const TextLanguage = createContext("ko");
export const useText = () => MESSAGES[useContext(TextLanguage)];

// For code outside React (API errors). App keeps <html lang> in step with the selected language.
export function currentText() {
  const language = typeof document === "undefined" ? "ko" : document.documentElement.lang;
  return MESSAGES[language] ?? ko;
}

export const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);

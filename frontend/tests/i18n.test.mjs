import assert from "node:assert/strict";
import test from "node:test";
import { MESSAGES } from "../src/i18n/index.js";
import { LANGUAGES } from "../src/i18n/languages.js";
import { guideTarget, normalizeLocation, publicPath, sitePage } from "../src/site/routes.js";

function flatten(value, path = "", out = new Map()) {
  if (typeof value === "string") out.set(path, value);
  else for (const [key, item] of Object.entries(value)) flatten(item, path ? path + "." + key : key, out);
  return out;
}
const korean = flatten(MESSAGES.ko);
// Korean needs no translation notice, so these are empty there and required everywhere else.
const draftOnly = ["common.original", "notice.draft", "theory.prompt"];

test("every offered language has the same interface text", () => {
  assert.deepEqual(Object.keys(MESSAGES).sort(), LANGUAGES.map(item => item.code).sort());
  for (const { code } of LANGUAGES) {
    const text = flatten(MESSAGES[code]);
    assert.deepEqual([...text.keys()], [...korean.keys()], code);
    for (const [key, value] of text) {
      if (code === "ko" && draftOnly.includes(key)) continue;
      assert.ok(value.trim(), code + " " + key);
      if (code !== "ko") assert.doesNotMatch(value, /\p{Script=Hangul}/u, code + " " + key);
      const slots = source => (source.match(/\{\w+\}/g) ?? []).sort();
      if (!draftOnly.includes(key)) assert.deepEqual(slots(value), slots(korean.get(key)), code + " " + key);
    }
  }
});

test("about, programs and contact are pages with their own address in every language", () => {
  for (const [code, prefix] of [["ko", "ko"], ["zh-CN", "zh-cn"], ["fr", "fr"]]) {
    for (const name of ["about", "programs", "contact"]) {
      const path = "/" + prefix + "/" + name;
      assert.equal(sitePage(path), "pages/" + name);
      assert.equal(publicPath("pages/" + name, code), path);
      assert.equal(guideTarget(path).hash, "pages/" + name);
      const route = normalizeLocation(new URL(path, "https://site.invalid"));
      assert.deepEqual(route, { language: code, modal: null, hash: "pages/" + name });
    }
  }
  assert.equal(publicPath("pages/unknown", "ko"), null);
});

test("all public forms explain the 90-day period and staff disposal", () => {
  const terms = {
    ko: ["접수일", "담당자", "파기"], en: ["receipt", "responsible", "delete"],
    "zh-CN": ["收到申请", "负责人", "销毁"], ja: ["受付日", "担当者", "破棄"],
    es: ["recepción", "responsable", "eliminará"], fr: ["réception", "responsable", "supprimera"],
  };
  for (const { code } of LANGUAGES) {
    const { intake } = MESSAGES[code];
    for (const word of ["90", ...terms[code]]) assert.ok(intake.storage.includes(word), code);
  }
});
